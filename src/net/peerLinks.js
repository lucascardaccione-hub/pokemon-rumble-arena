// Enlace rápido (WebRTC) entre quien hostea el combate y cada invitado, solo mientras dura la pelea.
// Modo 'relay': pasa por un puente que oculta las IP. Modo 'direct': de equipo a equipo, y cada uno puede ver
// la IP del otro; por eso solo se usa si los dos lo activaron.
// El servidor solo presenta a los jugadores; si el enlace no se logra o se corta, todo sigue yendo por él.

// Le dice a cada equipo cuál es su dirección en internet; solo se consulta en modo directo. No recibe datos del juego
const STUN = [{ urls: 'stun:stun.cloudflare.com:3478' }];
const BEAT_MS = 250;
const SILENCE_MS = 1000; // sin noticias en este tiempo, el enlace se da por caído
const MAX_BUFFERED = 64 * 1024;
const MAX_TRIES = 3;

export class PeerLinks {
  // signal(clientId, data): mensaje de presentación por el servidor
  constructor({ signal, onMessage, onChange }) {
    this.signal = signal;
    this.onMessage = onMessage;
    this.onChange = onChange;
    this.links = new Map(); // clientId -> enlace
    this.modes = new Map(); // clientId -> 'relay' | 'direct', lo decide el servidor
    this.ice = null;
    this.beat = null;
  }

  get supported() {
    return typeof RTCPeerConnection !== 'undefined';
  }

  // Con quién se puede conectar este equipo en esta pelea
  allow(peers, ice, isCaller) {
    this.closeAll();
    this.ice = ice;
    for (const p of peers) this.modes.set(p.id, p.mode);
    if (isCaller) for (const p of peers) this.call(p.id);
  }

  modeOf(id) {
    return this.modes.get(id) || null;
  }

  isUp(id) {
    const l = this.links.get(id);
    return Boolean(
      l && l.channel?.readyState === 'open' && performance.now() - l.seenAt < SILENCE_MS && l.channel.bufferedAmount < MAX_BUFFERED
    );
  }

  rtt(id) {
    return this.isUp(id) ? this.links.get(id).rtt : null;
  }

  send(id, json) {
    if (!this.isUp(id)) return false;
    try {
      this.links.get(id).channel.send(json);
      return true;
    } catch {
      return false;
    }
  }

  // Quien ya no está en la sala se desconecta
  keepOnly(ids) {
    for (const id of [...this.modes.keys()]) {
      if (ids.includes(id)) continue;
      this.modes.delete(id);
      this.close(id);
    }
  }

  create(id, sid, tries = 0) {
    this.close(id);
    const relay = this.modes.get(id) !== 'direct';
    const pc = new RTCPeerConnection({
      iceServers: relay ? this.ice || [] : STUN,
      iceTransportPolicy: relay ? 'relay' : 'all',
    });
    const link = { id, sid, tries, pc, channel: null, seenAt: 0, rtt: null, early: [] };
    this.links.set(id, link);
    pc.onicecandidate = (e) => {
      if (e.candidate) this.signal(id, { sid, candidate: e.candidate.toJSON() });
    };
    if (!this.beat) this.beat = setInterval(() => this.heartbeat(), BEAT_MS);
    return link;
  }

  async call(id, tries = 0) {
    if (!this.modes.has(id) || !this.supported) return;
    const link = this.create(id, Math.random().toString(36).slice(2, 10), tries);
    this.attach(link, link.pc.createDataChannel('game'));
    link.pc.onconnectionstatechange = () => {
      if (link.pc.connectionState !== 'failed' || this.links.get(id) !== link) return;
      if (link.tries + 1 < MAX_TRIES) this.call(id, link.tries + 1);
    };
    try {
      await link.pc.setLocalDescription();
      this.signal(id, { sid: link.sid, sdp: link.pc.localDescription.toJSON() });
    } catch {
      if (this.links.get(id) === link) this.close(id);
    }
  }

  async receive(id, data) {
    if (!data || !this.modes.has(id) || !this.supported) return;
    let link = this.links.get(id);
    try {
      if (data.sdp?.type === 'offer') {
        link = this.create(id, data.sid);
        link.pc.ondatachannel = (e) => this.attach(link, e.channel);
        await link.pc.setRemoteDescription(data.sdp);
        await link.pc.setLocalDescription();
        this.signal(id, { sid: link.sid, sdp: link.pc.localDescription.toJSON() });
      } else if (!link || link.sid !== data.sid) {
        return; // resto de un intento anterior
      } else if (data.sdp) {
        await link.pc.setRemoteDescription(data.sdp);
      } else if (data.candidate) {
        if (link.pc.remoteDescription) await link.pc.addIceCandidate(data.candidate);
        else link.early.push(data.candidate);
        return;
      }
      for (const c of link.early.splice(0)) await link.pc.addIceCandidate(c);
    } catch {
      // Presentación inválida o enlace reemplazado: se sigue por el servidor
    }
  }

  attach(link, channel) {
    link.channel = channel;
    channel.onopen = () => {
      link.seenAt = performance.now();
      link.tries = 0;
      this.heartbeat();
      this.onChange();
    };
    channel.onclose = () => this.onChange();
    channel.onmessage = (e) => {
      if (this.links.get(link.id) !== link) return;
      link.seenAt = performance.now();
      let msg;
      try {
        msg = JSON.parse(e.data);
      } catch {
        return;
      }
      if (msg.beat !== undefined) {
        if (channel.readyState === 'open') channel.send(JSON.stringify({ echo: msg.beat }));
      } else if (msg.echo !== undefined) {
        const ms = performance.now() - msg.echo;
        link.rtt = link.rtt === null ? ms : link.rtt * 0.7 + ms * 0.3;
        this.onChange();
      } else {
        this.onMessage(link.id, msg);
      }
    };
  }

  heartbeat() {
    for (const link of this.links.values()) {
      if (link.channel?.readyState !== 'open') continue;
      const up = this.isUp(link.id);
      if (link.wasUp && !up) this.onChange();
      link.wasUp = up;
      if (link.channel.bufferedAmount < MAX_BUFFERED) link.channel.send(JSON.stringify({ beat: performance.now() }));
    }
  }

  close(id) {
    const link = this.links.get(id);
    if (!link) return;
    this.links.delete(id);
    link.pc.close();
    if (!this.links.size) {
      clearInterval(this.beat);
      this.beat = null;
    }
    this.onChange();
  }

  closeAll() {
    this.modes.clear();
    this.ice = null;
    for (const id of [...this.links.keys()]) this.close(id);
  }
}

// Ordena los estados del anfitrión: al cambiar de camino, uno enviado antes puede llegar después.
// Si falta alguno demasiado tiempo, continúa desde el siguiente estado completo.
export class StateSequencer {
  constructor() {
    this.next = 0;
    this.held = new Map();
    this.waitingSince = 0;
  }

  push(n, pkt, now) {
    if (n < this.next) return [];
    if (!this.held.size) this.waitingSince = now;
    this.held.set(n, pkt);
    if (!this.held.has(this.next) && now - this.waitingSince > 250) {
      const full = [...this.held.keys()].filter((k) => this.held.get(k).kf).sort((a, b) => a - b)[0];
      if (full !== undefined) {
        for (const k of [...this.held.keys()]) if (k < full) this.held.delete(k);
        this.next = full;
      }
    }
    const ready = [];
    while (this.held.has(this.next)) {
      ready.push(this.held.get(this.next));
      this.held.delete(this.next++);
    }
    if (ready.length) this.waitingSince = now;
    return ready;
  }
}

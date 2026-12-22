// Cliente WebSocket para Salas Online (1v1, 2v2, 3v3) con reconexión automática e invitaciones por código/URL.

import { PeerLinks, StateSequencer } from './peerLinks.js';

export class RoomClient {
  constructor(handlers = {}) {
    this.handlers = handlers;
    this.ws = null;
    this.clientId = null;
    this.room = null;
    this.connected = false;
    this.pendingQueue = [];
    this.shareIp = false;

    this.links = new PeerLinks({
      signal: (to, data) => this.send({ type: 'rtc', to, data }),
      onMessage: (from, msg) => this.receiveGame(from, msg, true),
      onChange: () => this.handlers.onLinksChange?.(),
    });
    this.early = [];
    this.beginMatch(0);
  }

  beginMatch(matchId) {
    this.matchId = matchId;
    this.sent = 0;
    this.inputSeen = new Map(); // clientId -> último control recibido
    this.sequencer = new StateSequencer();
    this.viaDirect = null;
    this.directIds = new Set();
    this.away = false; // volvió al lobby con la pelea en curso
  }

  // Estados y controles llegan igual por el servidor o por la conexión directa
  receiveGame(from, msg, direct) {
    if (msg.type === 'guest_input') {
      if (!this.isSim() || msg.m !== this.matchId || msg.n <= (this.inputSeen.get(from) ?? -1)) return;
      this.inputSeen.set(from, msg.n);
      this.handlers.onGuestInput?.(from, msg.pkt);
    } else if (msg.type === 'host_state') {
      // Por el camino directo el combate puede empezar a llegar antes que el aviso de inicio
      if (msg.m > this.matchId) this.early.push([from, msg, direct]);
      if (msg.m !== this.matchId || this.away || this.isSim() || (direct && from !== this.room?.simId)) return;
      if (this.viaDirect !== null && this.viaDirect !== direct) this.handlers.onPathChange?.();
      this.viaDirect = direct;
      for (const pkt of this.sequencer.push(msg.n, msg.pkt, performance.now())) this.handlers.onHostState?.(pkt);
    }
  }

  otherIds() {
    return (this.room?.members || []).map((m) => m.clientId).filter((id) => id !== this.clientId);
  }

  // Estado de este equipo, para que el servidor elija al anfitrión del combate
  report(device) {
    if (!this.room || this.room.started || !this.connected) return;
    this.send({ type: 'net_report', direct: this.shareIp, ...device });
  }

  // Al terminar la pelea no queda ningún enlace abierto (un instante después, para que llegue el último cuadro)
  dropLinks() {
    const match = this.matchId;
    setTimeout(() => {
      if (this.matchId === match && !this.room?.started) this.links.closeAll();
    }, 1500);
  }

  // Permiso del jugador para la conexión directa. Se usa solo con quien también lo haya dado
  setDirect(on) {
    this.shareIp = Boolean(on);
    if (!on) for (const id of this.otherIds()) if (this.links.modeOf(id) === 'direct') this.links.keepOnly([]);
  }

  receiveSignal(from, data) {
    if (!data || !this.room?.started || this.away) return;
    // Llama siempre quien hostea: un invitado solo acepta su llamada
    if (this.isSim() ? data.sdp?.type !== 'offer' : from === this.room.simId) this.links.receive(from, data);
  }

  connect() {
    if (this.ws && (this.ws.readyState === WebSocket.OPEN || this.ws.readyState === WebSocket.CONNECTING)) {
      return;
    }
    const proto = location.protocol === 'https:' ? 'wss:' : 'ws:';
    const url = `${proto}//${location.host}`;
    this.ws = new WebSocket(url);

    this.ws.onopen = () => {
      this.connected = true;
      while (this.pendingQueue.length > 0) {
        this.ws.send(JSON.stringify(this.pendingQueue.shift()));
      }
      if (this.handlers.onConnectionChange) this.handlers.onConnectionChange(true);
    };

    this.ws.onclose = () => {
      this.connected = false;
      if (this.handlers.onConnectionChange) this.handlers.onConnectionChange(false);
    };

    this.ws.onerror = () => {
      this.connected = false;
    };

    this.ws.onmessage = (event) => {
      let msg;
      try {
        msg = JSON.parse(event.data);
      } catch {
        return;
      }

      if (msg.type === 'probe') {
        this.ws.send(event.data);
      } else if (msg.type === 'welcome') {
        this.clientId = msg.clientId;
      } else if (msg.type === 'room_state') {
        if (this.room?.code !== msg.room.code) {
          this.early = [];
          this.beginMatch(0);
        }
        this.room = msg.room;
        this.links.keepOnly(this.otherIds());
        if (this.handlers.onRoomState) this.handlers.onRoomState(msg.room);
      } else if (msg.type === 'room_error') {
        if (this.handlers.onRoomError) this.handlers.onRoomError(msg.message);
      } else if (msg.type === 'match_started') {
        this.room = msg.room;
        this.beginMatch(msg.matchId);
        if (this.handlers.onMatchStarted) this.handlers.onMatchStarted(msg.room, msg.lineup, msg.settings);
        this.links.allow(msg.peers || [], msg.ice, this.isSim());
        for (const args of this.early.splice(0)) this.receiveGame(...args);
      } else if (msg.type === 'guest_input') {
        this.receiveGame(msg.clientId, msg, false);
      } else if (msg.type === 'host_state') {
        this.receiveGame(null, msg, false);
      } else if (msg.type === 'rtc') {
        this.receiveSignal(msg.from, msg.data);
      } else if (msg.type === 'host_pick') {
        if (!this.room || this.room.started) return;
        this.room.simId = msg.simId;
        this.handlers.onLinksChange?.();
      } else if (msg.type === 'match_end') {
        if (this.room) this.room.started = false;
        this.dropLinks();
        if (this.handlers.onMatchEnd && !this.away) this.handlers.onMatchEnd(msg.result);
      } else if (msg.type === 'player_left') {
        if (this.handlers.onPlayerLeft) this.handlers.onPlayerLeft(msg.clientId);
      } else if (msg.type === 'match_aborted') {
        this.links.closeAll();
        this.handlers.onMatchAborted?.(msg.name, this.away);
      }
    };
  }

  send(payload) {
    if (!this.ws || this.ws.readyState === WebSocket.CLOSED || this.ws.readyState === WebSocket.CLOSING) {
      this.connect();
    }
    if (this.ws && this.ws.readyState === WebSocket.OPEN) {
      this.ws.send(JSON.stringify(payload));
    } else {
      this.pendingQueue.push(payload);
    }
  }

  isHost() {
    return Boolean(this.room && this.clientId && this.room.hostId === this.clientId);
  }

  // ¿El combate corre en este equipo? No depende de quién creó la sala
  isSim() {
    return Boolean(this.room && this.clientId && this.room.simId === this.clientId);
  }

  // Ataques y ultimate equipados viajan con el Pokémon elegido (main.js indica cómo leerlos)
  withLoadout(data) {
    return data?.pokeId && this.loadoutFor ? { ...data, ...this.loadoutFor(data.pokeId) } : data;
  }

  createRoom(opts) {
    this.send({ type: 'create_room', ...this.withLoadout(opts) });
  }

  joinRoom(code, opts = {}) {
    this.send({ type: 'join_room', code, ...this.withLoadout(opts) });
  }

  leaveRoom() {
    this.room = null;
    this.links.closeAll();
    if (this.ws && this.ws.readyState === WebSocket.OPEN) {
      this.ws.send(JSON.stringify({ type: 'leave_room' }));
    }
  }

  updateFighter(data) {
    if (this.room) this.send({ type: 'update_fighter', ...this.withLoadout(data) });
  }

  setTeam(team) {
    if (this.room) this.send({ type: 'set_team', team });
  }

  updateRoomConfig(cfg) {
    if (this.room && this.isHost()) this.send({ type: 'update_room_config', ...cfg });
  }

  startMatch(lineup, settings) {
    if (this.room && this.isHost()) this.send({ type: 'start_match', lineup, settings });
  }

  // Vuelve al lobby sin salir de la sala
  leaveMatch() {
    if (!this.room?.started) return;
    this.away = true;
    this.links.closeAll();
    this.send({ type: 'leave_match' });
  }

  returnToLobby() {
    if (this.room && this.isHost()) this.send({ type: 'return_to_lobby' });
  }

  sendGuestInput(pkt) {
    const msg = { type: 'guest_input', m: this.matchId, n: this.sent++, pkt };
    if (this.room && this.links.send(this.room.simId, JSON.stringify(msg))) return;
    this.send(msg);
  }

  sendHostState(pkt) {
    const msg = { type: 'host_state', m: this.matchId, n: this.sent++, pkt };
    const json = JSON.stringify(msg);
    const guests = this.otherIds();
    const direct = guests.filter((id) => this.links.send(id, json));
    // Si un enlace cayó pudo perderse algo en el camino: el próximo estado va completo
    if ([...this.directIds].some((id) => guests.includes(id) && !direct.includes(id))) this.handlers.onNeedKeyframe?.();
    this.directIds = new Set(direct);
    if (direct.length < guests.length) this.send({ ...msg, skip: direct });
  }

  sendMatchEnd(result) {
    if (this.room) this.room.started = false;
    this.dropLinks();
    this.send({ type: 'match_end', result });
  }
}

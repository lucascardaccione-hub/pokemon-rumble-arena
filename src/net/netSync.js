// Sincronización del combate online.
// El anfitrión manda 60 estados por segundo con solo lo que cambió; el invitado los reproduce con un
// retraso mínimo que se adapta a su conexión, para que las variaciones de la red no se vean como tirones.

const KEYFRAME_EVERY = 120; // un estado completo cada 2 s

export class StateEncoder {
  constructor() {
    this.count = 0;
    this.top = {};
    this.fighters = [];
  }

  encode(state, now) {
    const full = this.count++ % KEYFRAME_EVERY === 0;
    const out = { ts: Math.round(now), et: state.et };
    if (full) out.kf = 1;
    if (state.ev.length) out.ev = state.ev;

    for (const key of Object.keys(state)) {
      if (key === 'ev' || key === 'et' || key === 'f') continue;
      const json = JSON.stringify(state[key]);
      if (full || this.top[key] !== json) out[key] = state[key];
      this.top[key] = json;
    }

    out.f = state.f.map((cur, i) => {
      const prev = full ? {} : this.fighters[i] || {};
      const diff = {};
      for (const key of Object.keys(cur)) if (cur[key] !== prev[key]) diff[key] = cur[key];
      return diff;
    });
    this.fighters = state.f;
    return out;
  }
}

export class StateTimeline {
  constructor() {
    this.full = null; // último estado recibido, ya completo
    this.queue = []; // estados que todavía no toca mostrar
    this.current = null;
    this.previous = null;
    this.latencies = [];
    this.interval = 17;
    this.offset = null; // reloj local − reloj del anfitrión, con el retraso de reproducción incluido
  }

  // Cambió el camino de los datos: las demoras medidas antes ya no sirven
  resetTiming() {
    this.latencies = [];
  }

  push(pkt, now) {
    if (!pkt || pkt.ts === undefined) return;
    if (!this.full && !pkt.kf) return;
    const base = pkt.kf ? {} : this.full;
    const state = { ...base, ...pkt, ev: pkt.ev || [] };
    state.f = pkt.f.map((diff, i) => ({ ...(base.f?.[i] || {}), ...diff }));
    this.full = state;
    this.queue.push(state);

    this.latencies.push(now - pkt.ts);
    if (this.latencies.length > 240) this.latencies.shift();
    // Separación real entre estados: un anfitrión con pocos cuadros por segundo manda menos
    if (this.lastTs !== undefined) this.interval += (Math.min(120, pkt.ts - this.lastTs) - this.interval) * 0.1;
    this.lastTs = pkt.ts;
    const sorted = [...this.latencies].sort((a, b) => a - b);
    const best = sorted[0];
    const jitter = sorted[Math.floor((sorted.length - 1) * 0.92)] - best;
    const target = best + Math.min(220, Math.max(24, jitter + this.interval + 6));
    if (this.offset === null || Math.abs(target - this.offset) > 600) this.offset = target;
    else this.offset += (target - this.offset) * 0.04; // se ajusta de a poco, sin saltos
  }

  // Devuelve los estados que ya corresponde aplicar, en orden
  advance(now) {
    const due = [];
    if (this.offset === null) return due;
    this.playhead = now - this.offset;
    while (this.queue.length && this.queue[0].ts <= this.playhead) {
      const s = this.queue.shift();
      this.previous = this.current;
      this.current = s;
      due.push(s);
    }
    // Al volver de otra pestaña se acumulan segundos: solo importan los efectos más recientes
    for (let i = 0; i < due.length - 24; i++) due[i] = { ...due[i], ev: [] };
    return due;
  }

  // Interpola entre el estado mostrado y el siguiente; si la red se corta, prolonga el movimiento un instante
  blend(pick) {
    const a = this.current;
    if (!a) return null;
    const va = pick(a);
    if (!va) return null;
    const b = this.queue[0];
    if (b) {
      const vb = pick(b);
      if (!vb || Math.hypot(vb.x - va.x, vb.y - va.y) > 180) return va;
      return mix(va, vb, (this.playhead - a.ts) / Math.max(1, b.ts - a.ts));
    }
    const vp = this.previous && pick(this.previous);
    if (!vp || Math.hypot(va.x - vp.x, va.y - vp.y) > 60) return va;
    const span = Math.max(16, a.ts - this.previous.ts);
    return mix(va, { x: 2 * va.x - vp.x, y: 2 * va.y - vp.y }, Math.min(70, this.playhead - a.ts) / span);
  }

  blendNumber(pick) {
    const a = this.current;
    const b = this.queue[0];
    if (!a) return null;
    if (!b) return pick(a);
    const k = Math.min(1, Math.max(0, (this.playhead - a.ts) / Math.max(1, b.ts - a.ts)));
    return pick(b) < pick(a) ? pick(a) : pick(a) + (pick(b) - pick(a)) * k;
  }
}

function mix(a, b, k) {
  const t = Math.max(0, k);
  return { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t };
}

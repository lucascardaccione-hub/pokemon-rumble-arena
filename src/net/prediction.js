// Predicción del Pokémon propio en la pantalla del invitado.
// Se mueve en el momento con las mismas reglas que usa el anfitrión, sin esperar la ida y vuelta de la red.
// Cada estado recibido dice qué orden alcanzó a aplicar el anfitrión: si las posiciones difieren, se corrige suave.

const PACE = 0.78; // mismo ritmo que RumbleGame.update
const HISTORY_MS = 2500;
const ME = '__me';
const noop = () => {};

// Datos que manda el anfitrión (vida, forma, pasiva) y que la simulación necesita al día
const FROM_HOST = [
  'data', 'width', 'height', 'activeSpriteId', 'transformedMode', 'visualScaleMult', 'maxHp', 'hp', 'passiveActive',
];
// Lo que la simulación decide y se ve en pantalla
const TO_SCREEN = [
  'vx', 'vy', 'facing', 'onGround', 'isFlying', 'crouching', 'guarding', 'chargeKind', 'chargeRatio', 'state', 'afterimages',
  'jumpSquashTimer', 'landSquashTimer', 'airFlipTimer', 'airFlipDir', 'comboSpinTimer', 'lungeTimer', 'lungeMax', 'lungeStyle',
  'specialCooldown',
];

export class Prediction {
  constructor(game, slot) {
    this.game = game;
    this.slot = slot;
    this.sim = null;
    this.seq = 0;
    this.sent = []; // { q, t }: cuándo salió cada orden
    this.history = []; // { t, x, y }: por dónde pasó la simulación
    this.offset = { x: 0, y: 0 }; // corrección que todavía se está disimulando
    this.ping = null;
    this.lastFull = null;
    this.farSince = 0;
    this.shown = null; // última posición dibujada
    this.slashAt = -Infinity;
    this.hostAnimUntil = 0;

    const g = game;
    const vfx = new Proxy({}, {
      get: (_, name) => {
        if (name === 'spawnSlash') {
          return (...args) => {
            this.slashAt = performance.now();
            g.vfx.spawnSlash(...args);
          };
        }
        if (name === 'spawnDustPuff' || name === 'spawnAirRing') return (...args) => g.vfx[name]?.(...args);
        return noop;
      },
    });
    // El anfitrión decide golpes, daño y proyectiles: acá solo hay movimiento y animación
    this.world = {
      get stage() { return g.stage; },
      get platforms() { return g.platforms; },
      get hazardState() { return g.hazardState; },
      get combatSettings() { return g.combatSettings; },
      get roundNumber() { return g.roundNumber; },
      netRole: 'guest',
      phase: 'fight',
      canControl: true,
      activeCutscene: null,
      vfx,
      getOpponent: () => g.getOpponent(g.fighters[slot]),
      getEnemiesOf: () => [],
      isGroundBrokenAt: (x) => g.isGroundBrokenAt(x),
      checkMeleeHitbox: () => false,
      hitStageObjects: () => false,
      applyAttackHit: () => false,
      isFormArtReady: () => false,
      spawnProjectile: noop,
      triggerHitstop: noop,
      triggerUltReadyCutscene: noop,
      triggerUltHitCutscene: noop,
      triggerTransformationCutscene: noop,
      triggerBattleEvolutionCutscene: noop,
    };
  }

  // Marca cada orden antes de enviarla
  stamp(pkt) {
    pkt.q = ++this.seq;
    pkt.vt = Math.round(this.game.netTimeline.playhead || 0); // qué instante del anfitrión estoy viendo
    const now = performance.now();
    this.sent.push({ q: pkt.q, t: now });
    while (this.sent.length && now - this.sent[0].t > HISTORY_MS) this.sent.shift();
  }

  reset() {
    this.sim = null;
    this.history = [];
  }

  // Golpeado, agarrado, en cinemática o fuera de la pelea manda siempre el anfitrión
  isLocked(full) {
    const g = this.game;
    const shown = g.netTimeline.current?.f[this.slot];
    return g.phase !== 'fight' || full.ph !== 'fight' || Boolean(full.f[this.slot].lk || shown?.lk);
  }

  start(auth) {
    const f = this.game.fighters[this.slot];
    const sim = Object.assign(Object.create(Object.getPrototypeOf(f)), f);
    Object.assign(sim, {
      x: auth.x, y: auth.y, vx: auth.vx, vy: auth.vy, facing: auth.fc,
      onGround: Boolean(auth.og), isFlying: Boolean(auth.fly), jumpsLeft: auth.jl ?? 1,
      grabbingTarget: null, grabbedBy: null, afterimages: [], activeMeleeSwing: null, isFainted: false,
      hitstunTimer: 0, paralyzeTimer: 0, reviveDownTimer: 0, attackAnimTimer: 0, visualAnimTimer: 0, dashTimer: 0,
      physicalCooldown: 0, chargeKind: null, chargeTime: 0, chargeRatio: 0, burnTimer: 0, dropThroughTimer: 0,
      checkPassiveActivation: noop, checkUltimateAwakening: noop, checkBattleEvolution: noop, syncUltimateBar: noop,
      takeEnvironmentalDamage: noop, triggerFaint: noop,
      tryPerformTransformation: () => false, tryStartGrab: () => false,
    });
    this.sim = sim;
    this.history = [];
    this.startedAt = performance.now();
    // Arranca donde se lo ve y se acomoda sin salto
    this.blendFrom(sim);
  }

  // Cambia quién manda la posición sin que se note: la distancia hasta lo último mostrado se disimula de a poco
  blendFrom(pos) {
    const from = this.shown || pos;
    this.offset = { x: from.x - pos.x, y: from.y - pos.y };
    if (Math.hypot(this.offset.x, this.offset.y) > 220) this.offset = { x: 0, y: 0 };
  }

  positionAt(t) {
    const h = this.history;
    for (let i = h.length - 1; i > 0; i--) {
      const a = h[i - 1];
      const b = h[i];
      if (a.t <= t && b.t >= t) {
        if (Math.abs(b.x - a.x) > 220) return b; // cruzó un portal: no hay punto intermedio
        const k = (t - a.t) / Math.max(0.01, b.t - a.t);
        return { x: a.x + (b.x - a.x) * k, y: a.y + (b.y - a.y) * k };
      }
    }
    return null;
  }

  // Compara el estado del anfitrión con lo que se predijo para ese mismo momento
  reconcile(auth) {
    const order = this.sent.find((s) => s.q === auth.aq);
    if (!order) return;
    const t = order.t + (auth.aa || 0);
    const trip = performance.now() - t;
    this.ping = this.ping === null ? trip : this.ping * 0.92 + trip * 0.08;
    if (!this.sim || t < this.startedAt) return;
    const then = this.positionAt(t);
    if (!then) return;

    let ex = auth.x - then.x;
    let ey = auth.y - then.y;
    if (Math.abs(ex) < 4) ex = 0;
    // De pie en los dos lados, la diferencia es solo la plataforma que sube o baja
    if (Math.abs(ey) < 16 || (auth.og && this.sim.onGround && Math.abs(ey) < 60)) ey = 0;
    // En un portal los dos cruzan con milisegundos de diferencia: solo cuenta si la distancia se sostiene
    const far = Math.hypot(ex, ey) > 220;
    if (!far) this.farSince = 0;
    else if (!this.farSince) this.farSince = performance.now();
    if (far && performance.now() - this.farSince < 220) return;
    this.farSince = 0;
    if (!ex && !ey) return;

    this.sim.x += ex;
    this.sim.y += ey;
    if (ey) this.sim.onGround = false;
    for (const h of this.history) {
      h.x += ex;
      h.y += ey;
    }
    // Un portal o un teletransporte se muestra tal cual; el resto se disimula
    if (far) return;
    this.offset.x -= ex;
    this.offset.y -= ey;
  }

  pushApart() {
    const { sim } = this;
    for (const foe of this.game.fighters) {
      if (foe.team === sim.team || foe.isFainted || foe.hp <= 0) continue;
      const minDist = (sim.width + foe.width) * 0.56;
      const dx = foe.x - sim.x;
      if (Math.abs(dx) >= minDist || Math.abs(foe.centerY - sim.centerY) >= 48) continue;
      const sign = dx >= 0 ? 1 : -1;
      const wA = sim.data.weight || 1;
      const wB = foe.data.weight || 1;
      sim.x -= sign * (minDist - Math.abs(dx)) * (wB / (wA + wB));
      sim.pushResistance = 0.08;
      if (sim.vx * sign > 0) sim.vx *= 0.45;
    }
  }

  // Un cuadro. Devuelve false cuando corresponde mostrar lo que dice el anfitrión
  update(rawDt, order) {
    const g = this.game;
    const full = g.netTimeline.full;
    if (!full) return false;
    const auth = full.f[this.slot];
    const f = g.fighters[this.slot];
    if (!auth || !f) return false;

    // Las acciones que resuelve el anfitrión muestran su animación cuando llega
    if (order.sg || order.gb || order.tf || order.ul) this.hostAnimUntil = performance.now() + (this.ping || 100) + 650;
    g.receiveRemoteGuestInput(ME, { ...order, sg: 0, gb: 0, tf: 0, ul: 0, bd: 0 });

    const fresh = full !== this.lastFull;
    this.lastFull = full;
    if (this.isLocked(full)) {
      if (fresh) this.reconcile(auth);
      if (this.sim) this.blendFrom(f);
      this.reset();
      const k = Math.exp(-rawDt * 14);
      this.offset.x *= k;
      this.offset.y *= k;
      f.x += this.offset.x;
      f.y += this.offset.y;
      this.shown = { x: f.x, y: f.y };
      return false;
    }
    if (!this.sim) this.start(auth);
    if (fresh) this.reconcile(auth);

    const { sim } = this;
    for (const key of FROM_HOST) sim[key] = f[key];
    const input = g.getRemoteInputForSlot(ME, rawDt);
    sim.update(rawDt * PACE, input, this.world);
    this.pushApart();

    const now = performance.now();
    this.history.push({ t: now, x: sim.x, y: sim.y });
    while (now - this.history[0].t > HISTORY_MS) this.history.shift();

    const k = Math.exp(-rawDt * 9);
    this.offset.x *= k;
    this.offset.y *= k;
    f.x = sim.x + this.offset.x;
    f.y = sim.y + this.offset.y;
    this.shown = { x: f.x, y: f.y };
    for (const key of TO_SCREEN) f[key] = sim[key];
    if (now > this.hostAnimUntil) {
      f.actionAnim = sim.actionAnim;
      f.actionAnimTime = sim.actionAnimTime;
    }
    return true;
  }

  // El corte propio ya se dibujó al apretar el botón: el que llega del anfitrión sería un eco
  isEcho(ev) {
    return ev.t === 'slash' && ev.o === this.slot && performance.now() - this.slashAt < 1500;
  }
}

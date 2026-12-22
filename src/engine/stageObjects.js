// Objetos interactivos: cada estadio tiene algo que se golpea y se vuelve contra el rival.
// Viven en coordenadas de juego (px). El dibujo está en render/scenery.js.

import { ITEM_TYPES } from '../data/stages.js';

const REACH = 1.0; // margen extra al comprobar golpes
const HANG_FALL = 1500;
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

export function createStageObjects(stage) {
  return (stage.objects || []).map((d, id) => ({
    ...d,
    id,
    homeX: d.x,
    homeY: d.y,
    max: d.hits || 1,
    hp: d.hits || 1,
    ready: true,
    cd: 0,
    flash: 0,
    phase: 'idle',
    timer: 0,
    targets: null,
    hot: false,
    vx: 0,
    vy: 0,
    owner: null,
  }));
}

const rivalsOf = (match, o) =>
  o.owner ? match.getEnemiesOf(o.owner).filter((f) => !f.isFainted && f.hp > 0) : [];

function strike(match, o, target, info) {
  return match.applyAttackHit(o.owner, target, {
    category: 'special',
    hitstun: 0.34,
    heavy: true,
    poiseDamage: 4,
    ...info,
  });
}

function rest(o, seconds) {
  o.phase = 'idle';
  o.ready = false;
  o.cd = seconds;
  o.hp = o.max;
  o.targets = null;
}

// ---------------------------------------------------------------- qué pasa al recibir un golpe

const ON_HIT = {
  ball(o, match, dir, power) {
    o.vx = dir * (560 + power * 260);
    o.vy = -170 - power * 120;
    o.hot = true;
    match.stageSfx('ballKick');
  },

  geode(o, match) {
    if (--o.hp > 0) return;
    match.stageSfx('fire');
    match.vfx.addShake(9, 0.24);
    match.vfx.spawnShockwave(o.x, o.y, 130, '#fb923c', 6, 0.32);
    match.vfx.spawnBurst(o.x, o.y, 20, { color: '#ff8a2f', speedMax: 360 });
    const rivals = rivalsOf(match, o);
    for (let i = 0; i < 4; i++) {
      const to = rivals[i % Math.max(1, rivals.length)];
      const side = to ? Math.sign(to.x - o.x) || 1 : i % 2 ? 1 : -1;
      match.spawnProjectile(o.owner, {
        kind: 'fireball',
        elemType: 'fire',
        x: o.x,
        y: o.y - 24,
        vx: side * (150 + i * 95),
        vy: -430 + i * 40,
        gravity: 900,
        radius: 17,
        damage: 58,
        burn: 1.6,
        color: '#f97316',
        coreColor: '#fff3c4',
        knockX: side * 260,
        knockY: -240,
        maxDistance: 1500,
        life: 2.4,
        ignoreObjects: true,
      });
    }
    if (match.itemsEnabled) {
      match.items.push({ idNum: ++match.itemCounter, x: o.x, y: o.y, type: ITEM_TYPES[Math.random() < 0.6 ? 0 : 1], life: 12 });
    }
    rest(o, 14);
  },

  generator(o, match) {
    if (--o.hp > 0) {
      match.stageSfx('electric');
      return;
    }
    o.phase = 'fire';
    o.ready = false;
    o.timer = 1.15;
    o.targets = rivalsOf(match, o).slice(0, 3).map((f) => f.x);
    match.stageSfx('overload');
    match.vfx.spawnText(o.x, o.y - 70, '⚡ ¡SOBRECARGA!', '#fde047', 1.2);
  },

  hangrock(o, match) {
    o.phase = 'fall';
    o.ready = false;
    o.vy = 60;
    o.hitSlots = new Set();
    match.stageSfx('rockSnap');
    match.vfx.spawnText(o.x, o.y + 40, '¡CUIDADO ABAJO!', '#fbbf24', 1.1);
  },

  bell(o, match, dir) {
    o.phase = 'gust';
    o.ready = false;
    o.timer = 1.7;
    o.dir = dir;
    match.stageSfx('bell');
    match.stageSfx('gust');
    match.vfx.spawnText(o.x, o.y + 60, '🔔 ¡RÁFAGA SAGRADA!', '#a7f3d0', 1.2);
    for (const f of rivalsOf(match, o)) strike(match, o, f, { damage: 60, knockX: dir * 420, knockY: -220, hitstun: 0.28, type: 'flying' });
  },

  gravity(o, match) {
    o.phase = 'well';
    o.ready = false;
    o.timer = 1.5;
    match.stageSfx('gravityWell');
    match.vfx.spawnText(o.x, o.y - 70, '🌀 ¡POZO GRAVITATORIO!', '#e879f9', 1.2);
  },
};

// ---------------------------------------------------------------- comportamiento por cuadro

const ON_TICK = {
  ball(o, match, dt) {
    const { wallLeft, wallRight, groundY, jumpPads } = match.stage;
    o.vy += 1300 * dt;
    o.x += o.vx * dt;
    o.y += o.vy * dt;
    if (o.x < wallLeft + o.r || o.x > wallRight - o.r) {
      o.x = clamp(o.x, wallLeft + o.r, wallRight - o.r);
      o.vx *= -0.8;
      if (o.hot) match.stageSfx('wallBounce');
    }
    const floor = groundY - o.r;
    if (o.y >= floor && !match.isGroundBrokenAt(o.x)) {
      const pad = jumpPads?.some((p) => o.x > p.x && o.x < p.x + p.w);
      o.y = floor;
      o.vy = pad && Math.abs(o.vx) > 60 ? -760 : o.vy > 160 ? -o.vy * 0.45 : 0;
      o.vx *= Math.pow(0.5, dt);
      if (Math.abs(o.vx) < 14) o.vx = 0;
    } else if (o.y > 800) {
      Object.assign(o, { x: o.homeX, y: -60, vx: 0, vy: 0, hot: false });
    }
    if (o.hot && Math.abs(o.vx) < 190) o.hot = false;
    o.ready = !o.hot;
    if (!o.hot || o.cd > 0) return;
    for (const f of rivalsOf(match, o)) {
      if (Math.hypot(f.x - o.x, f.centerY - o.y) > o.r + f.width * 0.5) continue;
      const dir = Math.sign(o.vx) || 1;
      strike(match, o, f, { category: 'physical', damage: 100, knockX: dir * 460, knockY: -300 });
      o.vx *= -0.35;
      o.vy = -260;
      o.cd = 0.4;
      break;
    }
  },

  generator(o, match) {
    if (o.phase !== 'fire') return;
    const rivals = rivalsOf(match, o).slice(0, 3);
    // Persigue al rival y se fija medio segundo antes: hay tiempo para esquivar
    if (o.timer > 0.5) o.targets = rivals.map((f) => f.x);
    if (o.timer <= 0.22 && !o.struck) {
      o.struck = true;
      match.stageSfx('thunder');
      match.vfx.addShake(10, 0.22);
      for (const tx of o.targets) {
        match.vfx.spawnShockwave(tx, match.stage.groundY, 95, '#fde047', 5, 0.26);
        for (const f of rivals) {
          if (Math.abs(f.x - tx) < 52) strike(match, o, f, { damage: 130, knockX: 0, knockY: -260, paralyze: 0.55, type: 'electric' });
        }
      }
    }
    if (o.timer <= 0) {
      o.struck = false;
      rest(o, 13);
    }
  },

  hangrock(o, match, dt) {
    if (o.phase !== 'fall') return;
    o.vy += HANG_FALL * dt;
    o.y += o.vy * dt;
    for (const f of rivalsOf(match, o)) {
      if (o.hitSlots.has(f.slot) || Math.hypot(f.x - o.x, f.centerY - o.y) > o.r + f.width * 0.5) continue;
      o.hitSlots.add(f.slot);
      strike(match, o, f, { damage: 150, knockX: (Math.sign(f.x - o.x) || 1) * 300, knockY: -340, type: 'rock' });
    }
    if (o.y < match.stage.groundY - o.r) return;
    match.stageSfx('rockCrash');
    match.vfx.addShake(11, 0.26);
    match.vfx.spawnShockwave(o.x, match.stage.groundY, 150, '#d97706', 6, 0.3);
    match.vfx.spawnBurst(o.x, match.stage.groundY - 20, 20, { color: '#b8744a', speedMax: 340 });
    for (const f of rivalsOf(match, o)) {
      if (o.hitSlots.has(f.slot) || !f.onGround || Math.abs(f.x - o.x) > 130 || f.y < match.stage.groundY - 20) continue;
      strike(match, o, f, { damage: 60, knockX: (Math.sign(f.x - o.x) || 1) * 260, knockY: -260, type: 'rock' });
    }
    o.y = o.homeY;
    o.vy = 0;
    rest(o, 11);
  },

  bell(o, match, dt) {
    if (o.phase !== 'gust') return;
    for (const f of rivalsOf(match, o)) f.x += o.dir * (f.onGround ? 190 : 300) * dt;
    if (o.timer <= 0) rest(o, 12);
  },

  gravity(o, match, dt) {
    if (o.phase !== 'well') return;
    const rivals = rivalsOf(match, o);
    for (const f of rivals) {
      const dx = o.x - f.x;
      const dy = o.y - f.centerY;
      const d = Math.hypot(dx, dy) || 1;
      if (d < 24) continue;
      f.x += (dx / d) * 250 * dt;
      // Lleva la velocidad vertical hacia el pozo aunque la gravedad tire para abajo
      f.vy += ((dy / d) * 430 - f.vy) * Math.min(1, 9 * dt);
      if (dy < -20) f.onGround = false;
    }
    if (o.timer > 0) return;
    match.stageSfx('gravityBlast');
    match.vfx.addShake(10, 0.24);
    match.vfx.spawnShockwave(o.x, o.y, 210, '#e879f9', 7, 0.36);
    for (const f of rivals) {
      const dx = f.x - o.x;
      if (Math.hypot(dx, f.centerY - o.y) > 175) continue;
      strike(match, o, f, { damage: 135, knockX: (Math.sign(dx) || 1) * 480, knockY: -300, type: 'psychic' });
    }
    rest(o, 13);
  },
};

export function updateStageObjects(match, dt) {
  for (const o of match.stageObjects) {
    o.flash = Math.max(0, o.flash - dt * 4);
    o.timer = Math.max(0, o.timer - dt);
    if (o.cd > 0) {
      o.cd = Math.max(0, o.cd - dt);
      if (o.cd === 0 && o.kind !== 'ball') o.ready = true;
    }
    ON_TICK[o.kind]?.(o, match, dt);
  }
}

// Devuelve true si el golpe alcanzó algún objeto
export function hitStageObjects(match, attacker, hit) {
  if (match.phase !== 'fight') return false;
  let any = false;
  for (const o of match.stageObjects) {
    // La Pokébola en movimiento solo la puede devolver el equipo contrario
    const returning = o.kind === 'ball' && o.hot && o.owner?.team !== attacker.team;
    if ((!o.ready && !returning) || o.flash > 0.25) continue;
    if (hit.slots?.has(`obj${o.id}`)) continue;
    if (Math.hypot(hit.x - o.x, hit.y - o.y) > hit.radius + o.r * REACH) continue;
    hit.slots?.add(`obj${o.id}`);
    o.owner = attacker;
    o.flash = 1;
    any = true;
    const dir = hit.dir || attacker.facing || 1;
    match.stageSfx('hitHeavy');
    match.vfx.spawnHitSpark(o.x - dir * o.r * 0.5, o.y, match.stage.accent, true, dir);
    ON_HIT[o.kind](o, match, dir, clamp(((hit.damage || 40) - 30) / 80, 0, 1));
  }
  return any;
}

// ---------------------------------------------------------------- red

export const packObjects = (list) =>
  list.map((o) => [
    Math.round(o.x), Math.round(o.y), o.ready ? 1 : 0, Math.round(o.cd * 10) / 10, Math.round(o.flash * 10) / 10,
    o.hp, o.phase, Math.round(o.timer * 100) / 100, o.targets?.map(Math.round) || 0, o.hot ? 1 : 0, Math.round(o.vx),
  ]);

export function unpackObjects(list, data) {
  data.forEach((d, i) => {
    const o = list[i];
    if (!o) return;
    [o.x, o.y] = d;
    o.ready = Boolean(d[2]);
    [, , , o.cd, o.flash, o.hp, o.phase, o.timer] = d;
    o.targets = d[8] || null;
    o.hot = Boolean(d[9]);
    o.vx = d[10];
  });
}

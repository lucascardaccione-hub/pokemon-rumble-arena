// Duelo de poderes: dos ataques a distancia rivales se trancan en el aire y sus dueños pulsan sin parar
// el botón con el que lanzaron. Al terminar el tiempo, el que más pulsó hace que su ataque impacte.

import { audio } from './audio.js';

export const DUEL_TIME = 3;

export function canDuel(match, p, q) {
  const free = (s) => s.owner && !s.owner.duel && !s.owner.isFainted && s.owner.hp > 0 && !s.duelWinner && !s.dueling;
  // Solo chocan dos luchadores ya transformados (Mega, Primigenio, Gigamax o Dinamax); si no, los ataques se cancelan
  if (match.fighters.length !== 2) return false; // solo en combates 1 contra 1
  return free(p) && free(q) && Boolean(p.owner.transformedMode) && Boolean(q.owner.transformedMode) && p.owner !== q.owner && p.owner.team !== q.owner.team && Boolean(p.isUltimateShot) === Boolean(q.isUltimateShot);
}

// Pulsaciones por segundo de la CPU: según las ganas de atacar de su dificultad (el muñeco inmóvil no pulsa)
function cpuRate(match, fighter) {
  const ctrl = match.slotControls[fighter.slot];
  if (!ctrl?.ai || (ctrl.type === 'remote' && !match.remoteDisconnected.has(ctrl.clientId)) || ctrl.type.startsWith('local')) return 0;
  const aggression = ctrl.ai.aggression || 0;
  return aggression ? (2.6 + Math.min(1.7, aggression) * 4.2) * (0.8 + Math.random() * 0.4) : 0;
}

export function startDuel(match, p, q) {
  const duel = {
    t: DUEL_TIME,
    fx: 0,
    x: (p.x + q.x) / 2,
    y: (p.y + q.y) / 2,
    sides: [p, q].map((shot) => ({ shot, owner: shot.owner, presses: 0, rate: cpuRate(match, shot.owner), radius: shot.radius })),
  };
  match.duels.push(duel);
  for (const [i, side] of duel.sides.entries()) {
    const { owner, shot } = side;
    shot.dueling = true;
    owner.duel = duel;
    owner.releaseAllGrabs();
    owner.chargeKind = null;
    owner.facing = duel.sides[1 - i].owner.x >= owner.x ? 1 : -1;
  }
  match.vfx.spawnShockwave(duel.x, duel.y, 90, '#fde047', 7, 0.3);
  match.vfx.addShake(9, 0.25);
  audio.play('poiseBreak');
  match.triggerHitstop(0.12);
}

// Mientras dura el duelo, lo único que hace cada dueño es contar pulsaciones de su botón
export function duelInput(fighter, input) {
  const side = fighter.duel.sides.find((s) => s.owner === fighter);
  const button = side?.shot.button;
  if (button && input[`${button}Buffered`]) {
    input.consume(button);
    side.presses += 1;
  }
}

export function updateDuels(match, dt) {
  for (let i = match.duels.length - 1; i >= 0; i--) {
    const duel = match.duels[i];
    const [a, b] = duel.sides;
    const down = (s) => s.owner.isFainted || s.owner.hp <= 0 || s.owner.duel !== duel;
    if (down(a) || down(b) || match.phase !== 'fight') {
      endDuel(match, duel, down(a) === down(b) ? null : down(a) ? b : a);
      continue;
    }
    duel.t -= dt;
    a.presses += a.rate * dt;
    b.presses += b.rate * dt;

    // El choque se va corriendo hacia el que va perdiendo
    const lead = (a.presses - b.presses) / (a.presses + b.presses + 6);
    const towards = lead >= 0 ? b.owner : a.owner;
    const push = Math.min(0.75, Math.abs(lead) * 1.6);
    const cx = duel.x + (towards.x - duel.x) * push;
    const cy = duel.y + (towards.centerY - duel.y) * push;
    for (const [n, side] of duel.sides.entries()) {
      const from = n === 0 ? -1 : 1;
      const dir = Math.sign(duel.sides[1].owner.x - duel.sides[0].owner.x) || 1;
      side.shot.x = cx + from * dir * side.radius * 0.7 + (Math.random() - 0.5) * 7;
      side.shot.y = cy + (Math.random() - 0.5) * 7;
      side.shot.radius = side.radius * (1.45 + 0.2 * Math.sin(duel.t * 22 + n * 3));
    }
    duel.fx -= dt;
    if (duel.fx <= 0) {
      duel.fx = 0.09;
      match.vfx.spawnBurst(cx, cy, 5, { color: Math.random() < 0.5 ? a.shot.color : b.shot.color, speedMax: 240 });
      match.vfx.spawnShockwave(cx, cy, 34, '#ffffff', 3, 0.14);
      match.vfx.addShake(3, 0.09);
    }
    if (duel.t <= 0) {
      const na = Math.floor(a.presses);
      const nb = Math.floor(b.presses);
      endDuel(match, duel, na === nb ? null : na > nb ? a : b);
    }
  }
}

// winner null = empate: los dos ataques estallan sin dañar a nadie
function endDuel(match, duel, winner) {
  match.duels.splice(match.duels.indexOf(duel), 1);
  for (const side of duel.sides) {
    if (side.owner.duel === duel) side.owner.duel = null;
    side.shot.dueling = false;
    side.shot.radius = side.radius;
  }
  const at = duel.sides[0].shot;
  match.vfx.spawnShockwave(at.x, at.y, 130, winner ? winner.shot.color : '#e2e8f0', 8, 0.35);
  match.vfx.spawnBurst(at.x, at.y, 26, { color: winner ? winner.shot.color : '#fde047', speedMax: 320 });
  match.vfx.addShake(11, 0.3);
  audio.play('hitHeavy');
  const drop = (shot) => {
    const index = match.projectiles.indexOf(shot);
    if (index >= 0) match.projectiles.splice(index, 1);
  };
  if (!winner) {
    for (const side of duel.sides) drop(side.shot);
    return;
  }
  const loser = duel.sides.find((s) => s !== winner);
  drop(loser.shot);
  if (loser.owner.isFainted || loser.owner.hp <= 0) return;
  // El ataque ganador va derecho al perdedor, que queda aturdido y sin escapatoria
  const shot = winner.shot;
  Object.assign(shot, {
    duelWinner: true,
    duelTarget: loser.owner,
    speed: Math.max(720, Math.hypot(shot.vx, shot.vy)),
    life: 2.5,
    maxDistance: 0,
    distanceTraveled: 0,
    gravity: 0,
    waveSign: 0,
    homing: 0,
    ignoreObjects: true,
  });
  loser.owner.invulnTimer = 0;
  loser.owner.guarding = false;
  loser.owner.hitstunTimer = 0.8;
}

export function clearDuels(match) {
  for (const duel of match.duels) for (const side of duel.sides) side.owner.duel = null;
  match.duels = [];
}

// Lo que muestran el marcador en pantalla y los invitados online
export function duelSnapshot(match) {
  return match.duels.map((duel) => ({
    t: Math.max(0, duel.t),
    sides: duel.sides.map(({ owner, shot, presses }) => {
      const ctrl = match.slotControls[owner.slot];
      return {
        label: owner.tagLabel,
        name: owner.name,
        team: owner.team,
        button: shot.button,
        presses: Math.floor(presses),
        control: ctrl?.type || 'cpu',
        clientId: ctrl?.clientId || null,
      };
    }),
  }));
}

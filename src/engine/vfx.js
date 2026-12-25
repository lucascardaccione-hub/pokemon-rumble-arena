// Motor de Efectos Visuales (VFX) 2.5D de alta calidad para Poke-BattleArena:
// - Aura luminosa elemental continua cuando se activa la Pasiva (50% HP)
// - Destellos de impacto direccionales, escudo de Tolerancia de 3 Golpes (Poise) y ruptura
// - Indicador visual de Agarre + Flecha de puntería para Revoleo (B) y medidor de escape (← → ← →)
// - Proyectiles elementales detallados con estelas luminosas y Alma Fantasmita en K.O. / Resurrección.

import { N3_CHARACTERS, N3_MANY, N3_NO_MIRROR } from '../data/n3.js';
import * as THREE from 'three';
import { to3DX, to3DY } from '../render/threeArena.js';
import { MEGA_FORMS_BY_ID, PRIMAL_FORMS_BY_ID, GIGAMAX_FORMS_BY_ID, getSpriteFit } from '../data/movesCatalog.js';
import { preloadSprites } from '../render/spriteAnimator.js';
import { drawAtmosphere } from './atmosphere.js';
import { assetUrl } from '../assetUrl.js';

function hexToRgba(hex, alpha = 1) {
  const clean = String(hex || '#38bdf8').replace('#', '');
  const num = parseInt(clean.length === 3 ? clean.split('').map((c) => c + c).join('') : clean, 16) || 0x38bdf8;
  const r = (num >> 16) & 255;
  const g = (num >> 8) & 255;
  const b = num & 255;
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
}

// Llamas negras (Amaterasu) sobre un punto del suelo
function drawBlackFlames(ctx, x, footY, width, height, t) {
  ctx.save();
  for (let i = 0; i < 7; i++) {
    const fx = x + (i / 6 - 0.5) * width;
    const h = height * (0.55 + 0.45 * Math.abs(Math.sin(t * 9 + i * 1.7)));
    const w = width / 7;
    ctx.fillStyle = 'rgba(9, 9, 11, 0.88)';
    ctx.strokeStyle = '#6d28d9';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(fx - w, footY);
    ctx.quadraticCurveTo(fx - w, footY - h * 0.6, fx + Math.sin(t * 12 + i) * w, footY - h);
    ctx.quadraticCurveTo(fx + w, footY - h * 0.5, fx + w, footY);
    ctx.fill();
    ctx.stroke();
  }
  ctx.restore();
}

// Poder máximo: columna de llamas doradas y descargas alrededor del guerrero
function drawMaxPower(ctx, x, footY, size, t) {
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  const height = size * 1.05;
  for (const [color, scale] of [['rgba(245, 158, 11, 0.22)', 1], ['rgba(253, 224, 71, 0.2)', 0.72], ['rgba(254, 249, 195, 0.14)', 0.46]]) {
    const half = size * 0.36 * scale;
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.moveTo(x - half, footY);
    for (let i = 0; i <= 10; i++) {
      const k = i / 10;
      const spike = i % 2 ? 0.34 + 0.2 * Math.sin(t * 15 + i) : 0;
      ctx.lineTo(x - half * (1 - 2 * k), footY - height * scale * (Math.sin(Math.PI * k) * 0.8 + spike * 0.6 + 0.12));
    }
    ctx.lineTo(x + half, footY);
    ctx.fill();
  }
  ctx.strokeStyle = 'rgba(186, 230, 253, 0.9)';
  ctx.lineWidth = 1.6;
  for (let b = 0; b < 3; b++) {
    const a = Math.floor(t * 11) * 2.1 + b * 2.4;
    let px = x + Math.cos(a) * size * 0.3;
    let py = footY - size * (0.25 + 0.2 * b);
    ctx.beginPath();
    ctx.moveTo(px, py);
    for (let i = 0; i < 4; i++) {
      px += Math.sin(a + i * 3) * 9;
      py -= 9;
      ctx.lineTo(px, py);
    }
    ctx.stroke();
  }
  ctx.strokeStyle = 'rgba(253, 224, 71, 0.8)';
  ctx.lineWidth = 2.5;
  ctx.beginPath();
  ctx.ellipse(x, footY, size * (0.36 + 0.04 * Math.sin(t * 8)), size * 0.08, 0, 0, Math.PI * 2);
  ctx.stroke();
  ctx.restore();
}

// Aura del Dragón Definitivo: halo y llamas celestes que lo envuelven, rayos y destellos que suben
function drawDragonAura(ctx, x, footY, size, t) {
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  const cy = footY - size * 0.45;
  const pulse = 1 + Math.sin(t * 5) * 0.05;
  const halo = ctx.createRadialGradient(x, cy, size * 0.1, x, cy, size * 0.8 * pulse);
  halo.addColorStop(0, 'rgba(125, 211, 252, 0.26)');
  halo.addColorStop(0.6, 'rgba(56, 189, 248, 0.16)');
  halo.addColorStop(1, 'rgba(56, 189, 248, 0)');
  ctx.fillStyle = halo;
  ctx.beginPath();
  ctx.arc(x, cy, size * 0.8 * pulse, 0, Math.PI * 2);
  ctx.fill();
  for (const [color, scale] of [['rgba(14, 165, 233, 0.22)', 1], ['rgba(56, 189, 248, 0.16)', 0.84], ['rgba(186, 230, 253, 0.08)', 0.64]]) {
    const half = size * 0.62 * scale;
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.moveTo(x - half * 0.7, footY);
    for (let i = 0; i <= 16; i++) {
      const k = i / 16;
      const tip = i % 2 ? 0.2 + 0.1 * Math.sin(t * 12 + i * 1.7) : 0;
      const arc = Math.sin(Math.PI * k);
      ctx.lineTo(x - half * Math.cos(Math.PI * k) * (1 + tip * 0.8), footY - size * scale * (arc * (0.95 + tip) + 0.05));
    }
    ctx.lineTo(x + half * 0.7, footY);
    ctx.fill();
  }
  ctx.strokeStyle = 'rgba(224, 242, 254, 0.9)';
  ctx.lineWidth = 1.8;
  for (let b = 0; b < 4; b++) {
    const a = Math.floor(t * 10) * 2.1 + b * 1.7;
    let px = x + Math.cos(a) * size * 0.55;
    let py = footY - size * (0.2 + 0.2 * b);
    ctx.beginPath();
    ctx.moveTo(px, py);
    for (let i = 0; i < 4; i++) {
      px += Math.sin(a + i * 3) * 10;
      py -= 8;
      ctx.lineTo(px, py);
    }
    ctx.stroke();
  }
  ctx.strokeStyle = 'rgba(125, 211, 252, 0.85)';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.ellipse(x, footY, size * 0.55 * pulse, size * 0.1 * pulse, 0, 0, Math.PI * 2);
  ctx.stroke();
  ctx.fillStyle = '#e0f2fe';
  for (let k = 0; k < 12; k++) {
    const rise = (t * 0.8 + k / 12) % 1;
    const s = 3.5 * (1 - rise) + 1;
    ctx.globalAlpha = 1 - rise;
    ctx.fillRect(x + Math.sin(k * 2.4 + t * 2) * size * 0.55 - s / 2, footY - rise * size * 1.1, s, s * 2);
  }
  ctx.restore();
}

// Resplandor de Ditto: halo violeta que late, anillo en el piso y destellos que suben
function drawMimicGlow(ctx, x, footY, size, t) {
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  const pulse = 1 + Math.sin(t * 5) * 0.08;
  const cy = footY - size * 0.38;
  const halo = ctx.createRadialGradient(x, cy, 2, x, cy, size * 0.66 * pulse);
  halo.addColorStop(0, 'rgba(244, 114, 182, 0.42)');
  halo.addColorStop(0.55, 'rgba(192, 132, 252, 0.3)');
  halo.addColorStop(1, 'rgba(192, 132, 252, 0)');
  ctx.fillStyle = halo;
  ctx.beginPath();
  ctx.arc(x, cy, size * 0.66 * pulse, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = 'rgba(233, 213, 255, 0.85)';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.ellipse(x, footY, size * 0.36 * pulse, size * 0.09 * pulse, 0, 0, Math.PI * 2);
  ctx.stroke();
  ctx.fillStyle = '#fbcfe8';
  for (let k = 0; k < 8; k++) {
    const rise = (t * 0.7 + k / 8) % 1;
    const s = 3.5 * (1 - rise) + 1;
    ctx.globalAlpha = 1 - rise;
    ctx.fillRect(x + Math.sin(k * 2.4 + t * 2) * size * 0.32 - s / 2, footY - rise * size * 0.85, s, s);
  }
  ctx.restore();
}

// Poder supremo de Doom: llamas verdes, anillos que aplastan el suelo y descargas
function drawDoomAura(ctx, x, footY, size, t) {
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  for (const [color, scale] of [['rgba(22, 163, 74, 0.3)', 1.25], ['rgba(74, 222, 128, 0.22)', 0.9], ['rgba(187, 247, 208, 0.14)', 0.55]]) {
    const half = size * 0.42 * scale;
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.moveTo(x - half, footY);
    for (let i = 0; i <= 12; i++) {
      const k = i / 12;
      const spike = i % 2 ? 0.3 + 0.18 * Math.sin(t * 13 + i) : 0;
      ctx.lineTo(x - half * (1 - 2 * k), footY - size * 1.2 * scale * (Math.sin(Math.PI * k) * 0.8 + spike * 0.6 + 0.1));
    }
    ctx.lineTo(x + half, footY);
    ctx.fill();
  }
  ctx.strokeStyle = '#4ade80';
  for (let r = 0; r < 3; r++) {
    const k = (t * 0.9 + r / 3) % 1;
    ctx.globalAlpha = 1 - k;
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.ellipse(x, footY, size * (0.3 + k * 0.9), size * (0.07 + k * 0.2), 0, 0, Math.PI * 2);
    ctx.stroke();
  }
  ctx.restore();
}

// Aviso en el suelo y después el rayo verde que baja desde arriba
function drawDoomStrike(ctx, x, footY, t, now) {
  ctx.save();
  if (t > 0) {
    ctx.strokeStyle = 'rgba(74, 222, 128, 0.95)';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.ellipse(x, footY, 24 + t * 40, 7 + t * 11, 0, 0, Math.PI * 2);
    ctx.stroke();
  } else {
    ctx.globalCompositeOperation = 'lighter';
    ctx.globalAlpha = Math.max(0, 1 + t / 0.3);
    for (const [color, width] of [['rgba(22, 163, 74, 0.55)', 22], ['#4ade80', 9], ['#f0fdf4', 3]]) {
      ctx.strokeStyle = color;
      ctx.lineWidth = width;
      ctx.beginPath();
      ctx.moveTo(x, 0);
      for (let i = 1; i <= 9; i++) ctx.lineTo(x + (i === 9 ? 0 : Math.sin(i * 7.3 + Math.floor(now * 30)) * 18), (footY * i) / 9);
      ctx.stroke();
    }
    ctx.fillStyle = 'rgba(134, 239, 172, 0.6)';
    ctx.beginPath();
    ctx.ellipse(x, footY, 55, 15, 0, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}

// Dónde empieza la figura dentro de su cuadro (0 = arriba); se mide una vez por cuadro
const figureTops = new Map();
function figureTop({ image, sx, sy, sw, sh }) {
  const key = `${image.src}:${sx}:${sy}`;
  if (!figureTops.has(key)) {
    const probe = document.createElement('canvas');
    probe.width = sw;
    probe.height = sh;
    const g = probe.getContext('2d', { willReadFrequently: true });
    g.drawImage(image, sx, sy, sw, sh, 0, 0, sw, sh);
    const { data } = g.getImageData(0, 0, sw, sh);
    let i = 3;
    while (i < data.length && !data[i]) i += 4;
    figureTops.set(key, i < data.length ? Math.floor(i / 4 / sw) / sh : 0);
  }
  return figureTops.get(key);
}

// Tsunami: una pared de agua con cresta enrollada que avanza apoyada en el piso
// Bife de costilla: carne, grasa en el borde y el hueso
// El grito de Genio: la palabra sale volando entre ondas de sonido (nunca espejada)
// Color de cada bando: azul y rojo por equipos; J1 a J4 en Todos contra todos
export const TEAM_COLORS = ['#38bdf8', '#fb7185', '#4ade80', '#fde047'];

// Proyectiles del código N3: el dibujo recortado de la hoja de cada uno
const fxImages = {};
const fxImage = (name) => (fxImages[name] ||= Object.assign(new Image(), { src: `assets/fx/${name}.png` }));

// Los dibujos de cada uno se piden al entrar a la arena, para que estén en el primer disparo
function preloadFx(fighters) {
  for (const f of fighters) {
    if (f.data.id === 'gustavo' || f.data.id === 'sakura') fxImage(f.data.id);
    if (f.data.id === 'naruto') ['naruto', 'naruto_mega', 'kyubi'].forEach(fxImage);
    if (f.data.id === 'sasuke') fxImage('susanoo');
    if (f.data.id === 'blueeyes') ['blueeyes', 'blueeyes_mega'].forEach(fxImage);
    if (f.data.id === 'toon') ['toon', 'toon_mega'].forEach(fxImage);
    const c = !f.fxLoaded && N3_CHARACTERS.find((x) => x.id === f.data.id);
    if (!c) continue;
    f.fxLoaded = true;
    for (const name of [c.special, c.special_t, c.ult]) if (name && name !== 'gas' && name !== 'hours') fxImage(name);
  }
}

function drawFx(ctx, name, r, dir, t, big) {
  if (name === 'gas' || name === 'hours') return name === 'gas' ? drawGas(ctx, r, dir, t) : drawHours(ctx, r, dir, t);
  const img = fxImage(name);
  if (!img.complete || !img.width) return;
  const size = r * (big ? 4.6 : 4.4);
  const k = size / Math.max(img.width, img.height);
  const w = img.width * k;
  const h = img.height * k;
  const copies = big && N3_MANY.has(name) ? [[0, 0, 1], [-w * 0.55, -h * 0.55, 0.65], [-w * 0.6, h * 0.5, 0.65]] : [[0, 0, 1]];
  ctx.save();
  ctx.imageSmoothingEnabled = true;
  for (const [x, y, s] of copies) {
    ctx.save();
    ctx.translate(x * dir, y + Math.sin(t * 18 + y) * 3);
    if (dir < 0 && !N3_NO_MIRROR.has(name)) ctx.scale(-1, 1);
    ctx.drawImage(img, (-w * s) / 2, (-h * s) / 2, w * s, h * s);
    ctx.restore();
  }
  ctx.restore();
}

// Nube verde que avanza
function drawGas(ctx, r, dir, t) {
  ctx.save();
  for (let k = 0; k < 9; k++) {
    const a = k * 2.4 + t * 3;
    ctx.fillStyle = k % 3 ? 'rgba(132, 204, 22, 0.55)' : 'rgba(77, 124, 15, 0.6)';
    ctx.beginPath();
    ctx.arc(-dir * k * r * 0.2 + Math.cos(a) * r * 0.5, Math.sin(a) * r * 0.55, r * (0.9 - k * 0.04), 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.font = `900 ${Math.round(r * 0.8)}px "Segoe UI", system-ui, sans-serif`;
  ctx.textAlign = 'center';
  ctx.lineWidth = 6;
  ctx.strokeStyle = '#1a2e05';
  ctx.strokeText('¡PRRRT!', 0, 0);
  ctx.fillStyle = '#ecfccb';
  ctx.fillText('¡PRRRT!', 0, 0);
  ctx.restore();
}

// Un reloj que gira con el cartel de horas extra
function drawHours(ctx, r, dir, t) {
  ctx.save();
  ctx.fillStyle = '#f8fafc';
  ctx.strokeStyle = '#1e293b';
  ctx.lineWidth = 6;
  ctx.beginPath();
  ctx.arc(0, -r * 0.2, r * 1.1, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
  for (const [speed, len] of [[9, 0.85], [1.5, 0.55]]) {
    ctx.beginPath();
    ctx.moveTo(0, -r * 0.2);
    ctx.lineTo(Math.cos(t * speed) * r * len * dir, -r * 0.2 + Math.sin(t * speed) * r * len);
    ctx.stroke();
  }
  ctx.font = `italic 900 ${Math.round(r * 0.75)}px "Segoe UI", system-ui, sans-serif`;
  ctx.textAlign = 'center';
  ctx.lineWidth = 7;
  ctx.strokeStyle = '#450a0a';
  ctx.strokeText('¡HORAS EXTRAS!', 0, r * 1.5);
  ctx.fillStyle = '#fca5a5';
  ctx.fillText('¡HORAS EXTRAS!', 0, r * 1.5);
  ctx.restore();
}

function drawShout(ctx, r, dir, t, big) {
  const size = r * (big ? 0.8 : 1.15);
  ctx.save();
  ctx.lineCap = 'round';
  for (let k = 0; k < 3; k++) {
    const phase = (t * 3 + k / 3) % 1;
    ctx.globalAlpha = 1 - phase;
    ctx.strokeStyle = k % 2 ? '#7dd3fc' : '#fde047';
    ctx.lineWidth = big ? 7 : 4;
    ctx.beginPath();
    const reach = size * (1.3 + phase * 1.6);
    ctx.arc(-dir * size * 1.2, 0, reach, dir > 0 ? -0.75 : Math.PI - 0.75, dir > 0 ? 0.75 : Math.PI + 0.75);
    ctx.stroke();
  }
  ctx.globalAlpha = 1;
  ctx.translate(0, Math.sin(t * 34) * (big ? 4 : 2));
  ctx.rotate(Math.sin(t * 26) * 0.05);
  ctx.font = `italic 900 ${Math.round(size * 1.25)}px "Segoe UI", system-ui, sans-serif`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.lineJoin = 'round';
  const word = big ? '¡GENIOOOOO!' : '¡GENIO!';
  ctx.strokeStyle = '#0c2a4a';
  ctx.lineWidth = size * 0.28;
  ctx.strokeText(word, 0, 0);
  const fill = ctx.createLinearGradient(0, -size * 0.6, 0, size * 0.6);
  fill.addColorStop(0, '#fef9c3');
  fill.addColorStop(1, '#f59e0b');
  ctx.fillStyle = fill;
  ctx.fillText(word, 0, 0);
  ctx.restore();
}

function drawSteak(ctx, s) {
  ctx.lineJoin = 'round';
  ctx.fillStyle = '#fde8d0';
  ctx.strokeStyle = '#431407';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.ellipse(0, 0, s * 1.2, s * 0.88, -0.25, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = '#b91c1c';
  ctx.beginPath();
  ctx.ellipse(s * 0.08, s * 0.04, s * 0.92, s * 0.62, -0.25, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = '#fecaca';
  ctx.lineWidth = 2;
  for (const [x, y] of [[-0.45, 0.1], [0, -0.25], [0.35, 0.2]]) {
    ctx.beginPath();
    ctx.moveTo(s * x, s * y);
    ctx.quadraticCurveTo(s * (x + 0.18), s * (y - 0.2), s * (x + 0.36), s * y);
    ctx.stroke();
  }
  ctx.fillStyle = '#fffbeb';
  ctx.strokeStyle = '#78350f';
  ctx.lineWidth = 2.5;
  ctx.beginPath();
  ctx.roundRect(-s * 1.55, -s * 0.2, s * 0.75, s * 0.4, s * 0.2);
  ctx.fill();
  ctx.stroke();
}

// Parrillada: brasas, humo y varios cortes girando alrededor del principal
function drawAsado(ctx, r, dir, t) {
  for (let k = 0; k < 10; k++) {
    const back = k / 10;
    ctx.fillStyle = k % 3 ? hexToRgba('#f97316', 0.75 - back * 0.6) : hexToRgba('#71717a', 0.55 - back * 0.4);
    ctx.beginPath();
    ctx.arc(-dir * r * (0.8 + back * 3.6), Math.sin(t * 14 + k * 1.9) * r * 0.9 - (k % 3 ? 0 : r * back), r * (0.9 - back * 0.45), 0, Math.PI * 2);
    ctx.fill();
  }
  for (let k = 0; k < 4; k++) {
    const a = t * 7 * dir + (k * Math.PI) / 2;
    ctx.save();
    ctx.translate(Math.cos(a) * r * 1.9, Math.sin(a) * r * 1.5);
    ctx.rotate(a * 2);
    if (k % 2) drawSteak(ctx, r * 0.55);
    else {
      // Chorizo
      ctx.fillStyle = '#9a3412';
      ctx.strokeStyle = '#431407';
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.roundRect(-r * 0.75, -r * 0.24, r * 1.5, r * 0.48, r * 0.24);
      ctx.fill();
      ctx.stroke();
    }
    ctx.restore();
  }
  ctx.save();
  ctx.rotate(t * 9 * dir);
  drawSteak(ctx, r * 1.45);
  ctx.restore();
}

// Rayo de la tele: haz celeste con bordes dentados, anillos y destello en la punta
function drawTvRay(ctx, r, dir, t, big) {
  ctx.scale(dir, 1);
  const len = r * (big ? 9 : 5.5);
  for (const [color, h] of [['rgba(14, 165, 233, 0.6)', 1.15], ['#7dd3fc', 0.72], ['#ffffff', 0.32]]) {
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.moveTo(r * 1.3, 0);
    const n = 12;
    for (let k = 1; k <= n; k++) ctx.lineTo(r * 1.3 - (k / n) * len, -r * h * (k % 2 ? 1.25 : 0.7) * (1 - (k / n) * 0.55) + Math.sin(t * 40 + k) * 2);
    for (let k = n; k >= 1; k--) ctx.lineTo(r * 1.3 - (k / n) * len, r * h * (k % 2 ? 1.25 : 0.7) * (1 - (k / n) * 0.55) + Math.cos(t * 37 + k) * 2);
    ctx.closePath();
    ctx.fill();
  }
  ctx.strokeStyle = '#e0f2fe';
  ctx.lineWidth = big ? 4 : 2.5;
  for (let k = 0; k < (big ? 4 : 2); k++) {
    const x = r * 0.4 - ((t * 5 + k / (big ? 4 : 2)) % 1) * len * 0.8;
    ctx.beginPath();
    ctx.ellipse(x, 0, r * 0.35, r * (big ? 1.7 : 1.35), 0, 0, Math.PI * 2);
    ctx.stroke();
  }
  ctx.fillStyle = '#ffffff';
  ctx.beginPath();
  for (let k = 0; k < 14; k++) {
    const a = (k / 14) * Math.PI * 2 + t * 8;
    const d = k % 2 ? r * 0.5 : r * (1.25 + Math.sin(t * 30 + k) * 0.25);
    ctx.lineTo(r + Math.cos(a) * d, Math.sin(a) * d);
  }
  ctx.closePath();
  ctx.fill();
}

function drawTsunami(ctx, base, dir, t) {
  ctx.save();
  ctx.translate(base.x, base.y);
  ctx.scale(dir, 1);
  const layers = [['rgba(3, 105, 161, 0.92)', 1.12, -46], ['rgba(14, 165, 233, 0.9)', 0.96, -14], ['rgba(125, 211, 252, 0.85)', 0.7, 14]];
  layers.forEach(([color, k, shift], i) => {
    const sway = Math.sin(t * 9 + i * 1.7) * 9;
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.moveTo(shift - 330 * k, 6);
    ctx.bezierCurveTo(shift - 210 * k, -20, shift - 120 * k, -250 * k - sway, shift + 30 * k, -270 * k - sway);
    ctx.bezierCurveTo(shift + 150 * k, -282 * k, shift + 175 * k, -190 * k + sway, shift + 100 * k, -165 * k);
    ctx.bezierCurveTo(shift + 112 * k, -215 * k, shift + 45 * k, -205 * k, shift + 40 * k, -150 * k);
    ctx.bezierCurveTo(shift + 40 * k, -80 * k, shift + 100 * k, -40, shift + 135 * k, 6);
    ctx.closePath();
    ctx.fill();
  });
  ctx.fillStyle = '#f0f9ff';
  for (let k = 0; k < 34; k++) {
    const a = (k / 34) * 2.6 - 2.3;
    const jitter = (t * 3 + k * 0.37) % 1;
    ctx.beginPath();
    ctx.arc(30 + Math.cos(a) * (125 + jitter * 34), -180 + Math.sin(a) * (95 + jitter * 30), 8 - jitter * 5, 0, Math.PI * 2);
    ctx.fill();
  }
  for (let k = 0; k < 22; k++) {
    ctx.beginPath();
    ctx.arc(-300 + ((k * 47 + t * 260) % 440), -6 - Math.abs(Math.sin(t * 7 + k)) * 16, 5 + (k % 4), 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}

// Armadura del trueno: resplandor y chispas (el martillo y el escudo vienen en el sprite)
function drawThunderArms(ctx, x, footY, size, t, dir) {
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  const glow = ctx.createRadialGradient(x, footY - size * 0.5, 4, x, footY - size * 0.5, size * 0.75);
  glow.addColorStop(0, 'rgba(255, 255, 255, 0.45)');
  glow.addColorStop(1, 'rgba(147, 197, 253, 0)');
  ctx.fillStyle = glow;
  ctx.fillRect(x - size, footY - size * 1.4, size * 2, size * 1.5);
  ctx.globalCompositeOperation = 'source-over';

  // Martillo a la espalda y escudo al frente

  // Chispas eléctricas
  ctx.strokeStyle = '#bae6fd';
  ctx.lineWidth = 1.8;
  for (let b = 0; b < 3; b++) {
    const a = Math.floor(t * 12) * 1.7 + b * 2.2;
    let px = x + Math.cos(a) * size * 0.32;
    let py = footY - size * (0.3 + 0.22 * b);
    ctx.beginPath();
    ctx.moveTo(px, py);
    for (let i = 0; i < 4; i++) {
      px += Math.sin(a + i * 2.7) * 10;
      py += 7;
      ctx.lineTo(px, py);
    }
    ctx.stroke();
  }
  ctx.restore();
}

// ---------- Espíritus gigantes (Susanoo y zorro de nueve colas) ----------
// De cada dibujo solo se toma la forma: el relleno, los trazos, las llamas y las chispas se arman acá
const SPIRITS = {
  susanoo: { dark: [76, 29, 149], light: [216, 180, 254], line: [243, 232, 255], flame: '#7c3aed', spark: '#e9d5ff', size: 1.3, anchor: 0.55, flip: 1, blade: true },
  kyubi: { dark: [185, 28, 28], light: [253, 186, 36], line: [255, 243, 196], flame: '#ea580c', spark: '#fde68a', size: 1.25, anchor: 0.45, flip: -1, inner: [69, 10, 10], solid: 0.1, range: [105, 100], punch: 0.6, dark: [153, 27, 27], light: [255, 232, 120] },
};
const spiritCache = {};

function buildSpirit(name) {
  if (spiritCache[name]) return spiritCache[name];
  const img = fxImage(name);
  if (!img.complete || !img.width) return null;
  const s = SPIRITS[name];
  const H = 480;
  const W = Math.round((img.width * H) / img.height);
  const canvas = () => Object.assign(document.createElement('canvas'), { width: W, height: H });
  const source = canvas().getContext('2d', { willReadFrequently: true });
  source.drawImage(img, 0, 0, W, H);
  const src = source.getImageData(0, 0, W, H).data;
  const light = new Float32Array(W * H);
  for (let i = 0; i < W * H; i++) light[i] = ((src[i * 4] * 0.3 + src[i * 4 + 1] * 0.59 + src[i * 4 + 2] * 0.11) * src[i * 4 + 3]) / 255;

  const body = canvas();
  const lines = canvas();
  const flame = canvas();
  const bodyData = body.getContext('2d').createImageData(W, H);
  const lineData = lines.getContext('2d').createImageData(W, H);
  const points = [];
  for (let y = 2; y < H - 2; y++) {
    for (let x = 2; x < W - 2; x++) {
      const i = y * W + x;
      const alpha = src[i * 4 + 3];
      if (alpha < 40) continue;
      // La espada del Susanoo es de energía celeste, no violeta
      const cyan = s.blade && src[i * 4 + 2] > 190 && src[i * 4] < 140;
      const [low, span] = s.range || [60, 170];
      const k = Math.min(1, Math.max(0, (light[i] - low) / span));
      const rim = src[(i - 2) * 4 + 3] < 40 || src[(i + 2) * 4 + 3] < 40 || src[(i - 2 * W) * 4 + 3] < 40 || src[(i + 2 * W) * 4 + 3] < 40;
      // Más transparente en el centro y en los pies: se lee como energía y no como una figura pegada
      const feet = Math.min(1, (H - y) / (H * 0.22));
      const color = cyan ? [56, 189, 248] : s.dark.map((v, c) => v + (s.light[c] - v) * k);
      bodyData.data.set([color[0], color[1], color[2], alpha * (cyan ? 0.95 : 0.3 + (s.solid || 0) + (s.punch || 0.35) * k) * feet], i * 4);
      // Trazos: el contorno y los bordes internos de la forma
      const edge = Math.abs(light[i + 2] - light[i - 2]) + Math.abs(light[i + 2 * W] - light[i - 2 * W]);
      const ink = rim ? 1 : Math.min(1, Math.max(0, (edge - 45) / 90));
      if (ink > 0) lineData.data.set([...(cyan ? [224, 242, 254] : (!rim && s.inner) || s.line), 255 * ink * feet], i * 4);
      if (rim && (x + y * 7) % 11 === 0) points.push([x, y]);
    }
  }
  body.getContext('2d').putImageData(bodyData, 0, 0);
  lines.getContext('2d').putImageData(lineData, 0, 0);
  const f = flame.getContext('2d');
  f.filter = 'blur(7px)';
  f.drawImage(img, 0, 0, W, H);
  f.filter = 'none';
  f.globalCompositeOperation = 'source-in';
  f.fillStyle = s.flame;
  f.fillRect(0, 0, W, H);
  return (spiritCache[name] = { body, lines, flame, points, W, H });
}

// Dibuja una capa ondeando: las tiras se arman enteras (sin solaparse) en un lienzo aparte y se pegan de una vez,
// así no quedan rayas. Arriba se mueven más, como fuego
const WAVE_PAD = 24;
let waveLayer;
function drawWavy(ctx, layer, left, top, w, h, t, amp) {
  waveLayer ||= document.createElement('canvas');
  if (waveLayer.width !== layer.width + WAVE_PAD * 2 || waveLayer.height !== layer.height) {
    waveLayer.width = layer.width + WAVE_PAD * 2;
    waveLayer.height = layer.height;
  }
  const c = waveLayer.getContext('2d');
  c.clearRect(0, 0, waveLayer.width, waveLayer.height);
  for (let y = 0; y < layer.height; y += 4) {
    const k = y / layer.height;
    const dx = Math.sin(t * 6 + k * 17) * amp * (1 - k * 0.85);
    const sh = Math.min(4, layer.height - y);
    c.drawImage(layer, 0, y, layer.width, sh, WAVE_PAD + dx, y, layer.width, sh);
  }
  const pad = (WAVE_PAD * w) / layer.width;
  ctx.drawImage(waveLayer, left - pad, top, w + pad * 2, h);
}

function drawSpirit(ctx, name, x, footY, size, t, dir) {
  const sp = buildSpirit(name);
  if (!sp) return;
  const s = SPIRITS[name];
  const h = size * s.size * (1 + Math.sin(t * 2.4) * 0.02);
  const w = (h * sp.W) / sp.H;
  const left = -w * s.anchor;
  ctx.save();
  ctx.translate(x, footY + size * 0.06);
  ctx.scale(dir * s.flip, 1);
  ctx.imageSmoothingEnabled = true;

  // Llamaradas: copias difusas de la forma que suben, crecen y se apagan
  ctx.globalCompositeOperation = 'lighter';
  for (let j = 0; j < 3; j++) {
    const rise = (t * 0.8 + j / 3) % 1;
    ctx.globalAlpha = 0.2 * Math.sin(Math.PI * rise);
    const grow = 1 + rise * 0.14;
    drawWavy(ctx, sp.flame, left * grow, -h * grow - rise * size * 0.18, w * grow, h * grow, t + j * 2, 6 + rise * 16);
  }
  // Cuerpo de energía y trazos que laten
  ctx.globalCompositeOperation = 'source-over';
  ctx.globalAlpha = 0.92;
  drawWavy(ctx, sp.body, left, -h, w, h, t, 2.5);
  ctx.globalAlpha = 0.75 + Math.sin(t * 7) * 0.15;
  drawWavy(ctx, sp.lines, left, -h, w, h, t, 2.5);
  ctx.globalCompositeOperation = 'lighter';
  // Chispas que se desprenden del contorno
  ctx.fillStyle = s.spark;
  for (let i = 0; i < 26 && sp.points.length; i++) {
    const [px, py] = sp.points[(i * 7919) % sp.points.length];
    const phase = (t * 0.7 + i * 0.137) % 1;
    const r = 2.6 * (1 - phase);
    ctx.globalAlpha = 1 - phase;
    ctx.fillRect(left + (px * w) / sp.W + Math.sin(phase * 9 + i) * 5 - r / 2, -h + (py * h) / sp.H - phase * size * 0.4, r, r * 2.2);
  }
  ctx.restore();
}

export class VFXManager {
  constructor() {
    this.renderer3D = null;
    this.floatingTexts = [];
    this.slashes2D = [];
    this.hitSparks2D = [];
    this.dustPuffs2D = [];
    this.airRings2D = [];
    this.muzzleFlashes2D = [];
    this.vineLashes2D = [];
    this.souls = []; // { mode: 'out' | 'in', fighter, startX, startY, age, duration }
    this.shakeTime = 0;
    this.shakeIntensity = 0;
    this.onNetEvent = null;
    this.hdImageCache = new Map();
  }

  getHdSprite(poke, isShiny = false, overrideApiId = null) {
    if (!poke) return null;
    const apiKey = overrideApiId || poke.id;
    const key = `${apiKey}_${isShiny ? 's' : 'n'}`;
    if (this.hdImageCache.has(key)) {
      const entry = this.hdImageCache.get(key);
      return entry.img && entry.img.complete && entry.img.naturalWidth > 0 ? entry.img : null;
    }

    const dexNum = overrideApiId || Number(String(poke.dex || '').replace(/\D/g, '')) || 0;
    const img = new Image();
    img.crossOrigin = 'anonymous';
    const primaryUrl = poke.exclusive
      ? `./assets/pmd/${poke.id}_idle.png`
      : dexNum
      ? `./media/art/${isShiny ? 'shiny/' : ''}${dexNum}.png`
      : `./assets/pokemon/${poke.id}_3d.png`;
    img.onerror = () => {
      if (!overrideApiId && !img.dataset.fallbackTried) {
        img.dataset.fallbackTried = '1';
        const baseDex = Number(String(poke.dex || '').replace(/\D/g, '')) || 0;
        img.src = baseDex
          ? `./media/art/${baseDex}.png`
          : `./assets/pokemon/${poke.id}_3d.png`;
      }
    };
    img.src = primaryUrl;
    this.hdImageCache.set(key, { img });
    return null;
  }

  preloadHdSprites(fighters = []) {
    for (const f of fighters) {
      if (f && f.data) {
        const sh = Boolean(f.isShiny);
        this.getHdSprite(f.data, sh);
        const fid = f.data.id;
        const mSpec = MEGA_FORMS_BY_ID[fid] || PRIMAL_FORMS_BY_ID[fid];
        const gSpec = GIGAMAX_FORMS_BY_ID[fid];
        if (mSpec?.pokeApiId) this.getHdSprite(f.data, sh, mSpec.pokeApiId);
        if (gSpec?.pokeApiId) this.getHdSprite(f.data, sh, gSpec.pokeApiId);
        preloadSprites([fid, mSpec?.spriteId, gSpec?.spriteId, f.data.nextEvoId], sh);
      }
    }
  }

  // Franja diagonal con el luchador en primer plano, siempre con el sprite de su forma ACTUAL
  drawUltimateCutIn(ctx, width, height, f, node, dir, prog, nowT) {
    const T = 0.3;
    if (prog >= T || !node?.animator) return;
    const frame = node.animator.getFrameRect('shoot', nowT * 0.9) || node.animator.getFrameRect('idle', nowT);
    if (!frame) return;
    const p = prog / T;
    const enter = 1 - Math.pow(1 - Math.min(1, p / 0.28), 3);
    const exit = p > 0.78 ? (p - 0.78) / 0.22 : 0;
    const col = f.data?.color || '#fde047';
    const bandH = 190 * enter * (1 - exit);
    if (bandH < 2) return;
    const cy = height * 0.5;
    const skew = 34 * dir;

    ctx.save();
    ctx.globalAlpha = 1;
    ctx.fillStyle = `rgba(2, 4, 12, ${0.5 * enter * (1 - exit)})`;
    ctx.fillRect(0, 0, width, height);
    ctx.beginPath();
    ctx.moveTo(0, cy - bandH / 2 + skew);
    ctx.lineTo(width, cy - bandH / 2 - skew);
    ctx.lineTo(width, cy + bandH / 2 - skew);
    ctx.lineTo(0, cy + bandH / 2 + skew);
    ctx.closePath();
    ctx.save();
    ctx.clip();
    const g = ctx.createLinearGradient(dir > 0 ? 0 : width, 0, dir > 0 ? width : 0, 0);
    g.addColorStop(0, col);
    g.addColorStop(0.55, '#0b1226');
    g.addColorStop(1, '#050811');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, width, height);
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.3)';
    for (let i = 0; i < 26; i++) {
      const ly = cy - 120 + ((i * 61) % 240);
      const lx = width - ((nowT * (1500 + (i % 5) * 320) + i * 173) % (width + 320));
      const x = dir > 0 ? lx : width - lx;
      ctx.lineWidth = 1 + (i % 3);
      ctx.beginPath();
      ctx.moveTo(x, ly);
      ctx.lineTo(x + 170 * dir, ly - skew * 0.28);
      ctx.stroke();
    }
    const size = 700;
    const px = width * (dir > 0 ? 0.3 : 0.7) - dir * (1 - enter) * 420 + dir * p * 26;
    ctx.translate(px, cy + 26);
    ctx.scale(dir, 1);
    ctx.imageSmoothingEnabled = false;
    const filter = f.getVisualFilter ? f.getVisualFilter() : 'none';
    if (filter && filter !== 'none') ctx.filter = filter;
    // Los secretos llenan casi todo su cuadro: se ajustan a la franja para que no se corte la cabeza
    const top = f.data?.exclusive ? figureTop(frame) : null;
    const box = top === null ? size : 176 / Math.max(0.2, 0.875 - top);
    const boxY = top === null ? -size * 0.71 : -26 - 78 - top * box;
    ctx.drawImage(frame.image, frame.sx, frame.sy, frame.sw, frame.sh, -box / 2, boxY, box, box);
    ctx.restore();
    ctx.strokeStyle = '#fef9c3';
    ctx.lineWidth = 4;
    for (const side of [-1, 1]) {
      ctx.beginPath();
      ctx.moveTo(0, cy + (side * bandH) / 2 + skew);
      ctx.lineTo(width, cy + (side * bandH) / 2 - skew);
      ctx.stroke();
    }
    ctx.restore();
  }

  drawFormCutInBadge(ctx, f, node, cx, cy, radius = 26, preferredAction = 'attack1', nowT = 0) {
    if (!f || !node || !node.animator) return;
    const frame =
      node.animator.getFrameRect(preferredAction, nowT * 1.8) ||
      node.animator.getFrameRect('idle', nowT * 1.4);
    if (!frame) return;
    const vFilter = f.getVisualFilter ? f.getVisualFilter() : f.altSkinMeta?.filter || 'none';

    ctx.save();
    ctx.beginPath();
    ctx.arc(cx, cy, radius, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(8, 15, 34, 0.96)';
    ctx.fill();
    ctx.lineWidth = 2.5;
    ctx.strokeStyle = f.data?.color || '#fde047';
    ctx.stroke();

    ctx.save();
    ctx.beginPath();
    ctx.arc(cx, cy, radius - 2, 0, Math.PI * 2);
    ctx.clip();
    ctx.imageSmoothingEnabled = false;
    if (vFilter && vFilter !== 'none') {
      ctx.filter = vFilter;
    }
    const drawS = radius * 2.55;
    ctx.drawImage(
      frame.image,
      frame.sx,
      frame.sy,
      frame.sw,
      frame.sh,
      cx - drawS * 0.5,
      cy - drawS * 0.56,
      drawS,
      drawS
    );
    ctx.filter = 'none';
    ctx.restore();
    ctx.restore();
  }

  attachRenderer3D(r3d) {
    this.renderer3D = r3d;
  }

  clear() {
    this.floatingTexts = [];
    this.slashes2D = [];
    this.hitSparks2D = [];
    this.dustPuffs2D = [];
    this.airRings2D = [];
    this.muzzleFlashes2D = [];
    this.vineLashes2D = [];
    this.souls = [];
    this.shakeTime = 0;
    this.shakeIntensity = 0;
    if (this.renderer3D) this.renderer3D.clearCombatVfx();
  }

  spawnDustPuff(x, y, dir = 0, scale = 1) {
    if (dir === 0) {
      for (const side of [-1, 1]) {
        for (let i = 0; i < 3; i++) {
          this.dustPuffs2D.push({
            x: x + side * (6 + i * 5),
            y: y - 2,
            vx: side * (55 + i * 38) * scale,
            vy: -(18 + i * 14) * scale,
            r: (7 + (2 - i) * 3.5) * scale,
            life: 0.24 + i * 0.04,
            maxLife: 0.24 + i * 0.04,
          });
        }
      }
    } else {
      for (let i = 0; i < 3; i++) {
        this.dustPuffs2D.push({
          x: x + dir * (4 + i * 4),
          y: y - 2 - i * 2,
          vx: dir * (48 + i * 34) * scale,
          vy: -(16 + i * 15) * scale,
          r: (6.5 + i * 2.5) * scale,
          life: 0.22 + i * 0.04,
          maxLife: 0.22 + i * 0.04,
        });
      }
    }
  }

  spawnAirRing(x, y, color = '#38bdf8') {
    this.airRings2D.push({
      x,
      y,
      color,
      life: 0.28,
      maxLife: 0.28,
    });
  }

  spawnMuzzleFlash(x, y, dir = 1, color = '#38bdf8', elemType = 'normal', scale = 1) {
    this.muzzleFlashes2D.push({
      x,
      y,
      dir: dir || 1,
      color,
      elemType,
      scale,
      life: 0.18,
      maxLife: 0.18,
    });
  }

  spawnSoulOut(fighter, fromNet = false) {
    this.souls.push({
      mode: 'out',
      fighter,
      startX: fighter.x,
      startY: fighter.y - fighter.height * 0.45,
      age: 0,
      duration: 2.3,
    });
    if (!fromNet && this.onNetEvent) {
      this.onNetEvent({ t: 'soulOut', slot: fighter.slot });
    }
  }

  spawnSoulReturn(fighter, duration = 0.92, fromNet = false) {
    this.souls.push({
      mode: 'in',
      fighter,
      startX: fighter.x,
      startY: fighter.y - 195,
      age: 0,
      duration,
    });
    if (!fromNet && this.onNetEvent) {
      this.onNetEvent({ t: 'soulIn', slot: fighter.slot, d: duration });
    }
  }

  addShake(intensity = 6, duration = 0.14) {
    this.shakeIntensity = Math.max(this.shakeIntensity, intensity);
    this.shakeTime = Math.max(this.shakeTime, duration);
  }

  spawnText(x, y, text, color = '#ffe066', scale = 1, fromNet = false) {
    if (this.floatingTexts.length >= 7) {
      this.floatingTexts.shift();
    }
    this.floatingTexts.push({
      x: x + (Math.random() - 0.5) * 18,
      y,
      vx: (Math.random() - 0.5) * 24,
      vy: -68 - Math.random() * 18,
      text,
      color,
      scale,
      life: 0.52,
      maxLife: 0.52,
    });
    if (!fromNet && this.onNetEvent) {
      this.onNetEvent({ t: 'txt', x: Math.round(x), y: Math.round(y), text, color, scale });
    }
  }

  spawnBurst(x, y, count = 10, options = {}, fromNet = false) {
    if (this.renderer3D) {
      this.renderer3D.spawnBurst3D(x, y, count, options.color || '#facc15', (options.speedMax || 240) / 240);
    }
    if (!fromNet && this.onNetEvent) {
      this.onNetEvent({ t: 'burst', x: Math.round(x), y: Math.round(y), c: count, col: options.color || '#facc15' });
    }
  }

  spawnShockwave(x, y, maxRadius = 80, color = '#ffffff', _lineWidth = 4, duration = 0.24, fromNet = false) {
    if (this.renderer3D) {
      this.renderer3D.spawnShockwave3D(x, y, maxRadius, color, duration);
    }
    if (!fromNet && this.onNetEvent) {
      this.onNetEvent({ t: 'wave', x: Math.round(x), y: Math.round(y), r: maxRadius, col: color, d: duration });
    }
  }

  spawnHitSpark(x, y, color = '#fde047', isBreak = true, dir = 1, poiseHits = 0, fromNet = false, elem = 'normal') {
    this.hitSparks2D.push({
      x,
      y,
      color,
      isBreak,
      dir: dir || 1,
      poiseHits,
      elem,
      seed: Math.random() * Math.PI * 2,
      life: isBreak ? 0.32 : 0.24,
      maxLife: isBreak ? 0.32 : 0.24,
    });
    if (isBreak && this.renderer3D) {
      this.renderer3D.spawnShockwave3D(x, y, 64, color, 0.2);
    }
    if (!fromNet && this.onNetEvent) {
      this.onNetEvent({
        t: 'spark',
        x: Math.round(x),
        y: Math.round(y),
        col: color,
        b: isBreak ? 1 : 0,
        dir: dir || 1,
        ph: poiseHits,
        el: elem,
      });
    }
  }

  spawnSlash(x, y, dir = 1, radius = 52, color = '#ffffff', tilt = 0, fromNet = false, extra = {}) {
    this.slashes2D.push({
      x,
      y,
      dir,
      radius,
      color,
      tilt,
      isFinisher: Boolean(extra.isFinisher),
      isCharged: Boolean(extra.isCharged),
      isDoubleSlash: Boolean(extra.isDoubleSlash),
      elemType: extra.elemType || 'normal',
      comboStep: extra.comboStep || 1,
      seed: Math.random() * Math.PI * 2,
      life: extra.isFinisher || extra.isCharged ? 0.23 : 0.19,
      maxLife: extra.isFinisher || extra.isCharged ? 0.23 : 0.19,
    });
    if (this.renderer3D) {
      this.renderer3D.spawnBurst3D(x, y, extra.isFinisher ? 11 : 7, color, 0.92);
    }
    if (!fromNet && this.onNetEvent) {
      this.onNetEvent({ t: 'slash', x: Math.round(x), y: Math.round(y), dir, r: Math.round(radius), col: color, tilt });
    }
  }

  spawnVineLash(x1, y1, x2, y2, color = '#22c55e', fromNet = false) {
    this.vineLashes2D.push({
      x1,
      y1,
      x2,
      y2,
      color,
      life: 0.44,
      maxLife: 0.44,
    });
    if (!fromNet && this.onNetEvent) {
      this.onNetEvent({
        t: 'vine',
        x1: Math.round(x1),
        y1: Math.round(y1),
        x2: Math.round(x2),
        y2: Math.round(y2),
        col: color,
      });
    }
  }

  spawnBeam(x1, y1, x2, y2, width = 44, color = '#38bdf8', _coreColor = '#ffffff', duration = 0.45, fromNet = false) {
    if (this.renderer3D) {
      this.renderer3D.spawnBeam3D(x1, y1, x2, y2, width, color, duration);
    }
    if (!fromNet && this.onNetEvent) {
      this.onNetEvent({
        t: 'beam',
        x1: Math.round(x1),
        y1: Math.round(y1),
        x2: Math.round(x2),
        y2: Math.round(y2),
        w: width,
        col: color,
        d: duration,
      });
    }
  }

  update(dt) {
    if (this.shakeTime > 0) {
      this.shakeTime = Math.max(0, this.shakeTime - dt);
      if (this.shakeTime === 0) this.shakeIntensity = 0;
    }

    for (let i = this.slashes2D.length - 1; i >= 0; i--) {
      this.slashes2D[i].life -= dt;
      if (this.slashes2D[i].life <= 0) this.slashes2D.splice(i, 1);
    }

    for (let i = this.hitSparks2D.length - 1; i >= 0; i--) {
      this.hitSparks2D[i].life -= dt;
      if (this.hitSparks2D[i].life <= 0) this.hitSparks2D.splice(i, 1);
    }

    for (let i = this.dustPuffs2D.length - 1; i >= 0; i--) {
      const dp = this.dustPuffs2D[i];
      dp.life -= dt;
      if (dp.life <= 0) {
        this.dustPuffs2D.splice(i, 1);
        continue;
      }
      dp.x += dp.vx * dt;
      dp.y += dp.vy * dt;
      dp.vx *= Math.pow(0.08, dt);
      dp.r += 18 * dt;
    }

    for (let i = this.airRings2D.length - 1; i >= 0; i--) {
      this.airRings2D[i].life -= dt;
      if (this.airRings2D[i].life <= 0) this.airRings2D.splice(i, 1);
    }

    for (let i = this.muzzleFlashes2D.length - 1; i >= 0; i--) {
      this.muzzleFlashes2D[i].life -= dt;
      if (this.muzzleFlashes2D[i].life <= 0) this.muzzleFlashes2D.splice(i, 1);
    }

    for (let i = this.vineLashes2D.length - 1; i >= 0; i--) {
      this.vineLashes2D[i].life -= dt;
      if (this.vineLashes2D[i].life <= 0) this.vineLashes2D.splice(i, 1);
    }

    for (let i = this.souls.length - 1; i >= 0; i--) {
      this.souls[i].age += dt;
      if (this.souls[i].age >= this.souls[i].duration) {
        this.souls.splice(i, 1);
      }
    }

    for (let i = this.floatingTexts.length - 1; i >= 0; i--) {
      const ft = this.floatingTexts[i];
      ft.life -= dt;
      if (ft.life <= 0) {
        this.floatingTexts.splice(i, 1);
        continue;
      }
      ft.x += ft.vx * dt;
      ft.y += ft.vy * dt;
      ft.vy += 120 * dt;
    }
  }

  getShakeOffset() {
    if (this.shakeTime <= 0) return { x: 0, y: 0 };
    const amount = this.shakeIntensity * (Number(localStorage.getItem('pokearena_shake') ?? 100) / 100);
    return {
      x: (Math.random() - 0.5) * 2 * amount,
      y: (Math.random() - 0.5) * 2 * amount,
    };
  }

  projectToScreen(px, py, z3d = 0, width = 1280, height = 720) {
    if (!this.renderer3D) return { x: px, y: py };
    const v = new THREE.Vector3(to3DX(px), to3DY(py), z3d);
    v.project(this.renderer3D.camera);
    return {
      x: (v.x * 0.5 + 0.5) * width,
      y: (-v.y * 0.5 + 0.5) * height,
    };
  }

  drawLittleGhostSoul(ctx, sx, sy, scale = 1, alpha = 0.9, goingDown = false, time = 0) {
    ctx.save();
    ctx.translate(sx, sy);
    ctx.scale(scale, scale);
    ctx.globalAlpha = alpha;

    const halo = ctx.createRadialGradient(0, -2, 3, 0, -2, 30);
    halo.addColorStop(0, 'rgba(224, 242, 254, 0.85)');
    halo.addColorStop(0.55, 'rgba(125, 211, 252, 0.36)');
    halo.addColorStop(1, 'rgba(56, 189, 248, 0)');
    ctx.fillStyle = halo;
    ctx.beginPath();
    ctx.arc(0, -2, 30, 0, Math.PI * 2);
    ctx.fill();

    const wag = Math.sin(time * 14) * 3.5;
    ctx.fillStyle = '#f0f9ff';
    ctx.strokeStyle = '#38bdf8';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(0, -7, 12, Math.PI, 0);
    ctx.quadraticCurveTo(13, 6, 9 + wag * 0.5, 14);
    ctx.lineTo(4 + wag * 0.4, 9);
    ctx.lineTo(wag * 0.5, 15);
    ctx.lineTo(-4 + wag * 0.4, 9);
    ctx.lineTo(-9 + wag * 0.5, 14);
    ctx.quadraticCurveTo(-13, 6, -12, -7);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    ctx.beginPath();
    ctx.ellipse(-13, -3, 4, 2.5, -0.4, 0, Math.PI * 2);
    ctx.ellipse(13, -3, 4, 2.5, 0.4, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = '#0f172a';
    if (goingDown) {
      ctx.beginPath();
      ctx.arc(-4.2, -7, 2.1, 0, Math.PI * 2);
      ctx.arc(4.2, -7, 2.1, 0, Math.PI * 2);
      ctx.fill();
    } else {
      ctx.strokeStyle = '#1e293b';
      ctx.lineWidth = 1.8;
      ctx.beginPath();
      ctx.arc(-4.2, -6.5, 2.4, Math.PI * 1.1, Math.PI * 1.9);
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(4.2, -6.5, 2.4, Math.PI * 1.1, Math.PI * 1.9);
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(0, -2, 2.0, 0, Math.PI * 2);
      ctx.stroke();
    }

    ctx.restore();
  }

  drawElementalMote(ctx, type, x, y, size, color, rot = 0) {
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(rot);
    if (type === 'poison') {
      // Burbuja tóxica
      ctx.fillStyle = '#a855f7';
      ctx.strokeStyle = '#e9d5ff';
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.arc(0, 0, size * 0.85, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(-size * 0.4, -size * 0.4, size * 0.3, size * 0.3);
    } else if (type === 'dragon') {
      // Llama dracónica violeta
      ctx.fillStyle = '#6d28d9';
      ctx.beginPath();
      ctx.moveTo(0, -size * 1.5);
      ctx.quadraticCurveTo(size * 1.1, 0, 0, size);
      ctx.quadraticCurveTo(-size * 1.1, 0, 0, -size * 1.5);
      ctx.fill();
      ctx.fillStyle = '#5eead4';
      ctx.beginPath();
      ctx.arc(0, size * 0.15, size * 0.42, 0, Math.PI * 2);
      ctx.fill();
    } else if (type === 'steel' || type === 'fighting') {
      // Destello metálico de cuatro puntas (naranja para los golpes de lucha)
      ctx.fillStyle = type === 'steel' ? '#e2e8f0' : '#fb923c';
      ctx.strokeStyle = type === 'steel' ? '#64748b' : '#7c2d12';
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      for (let k = 0; k < 8; k++) {
        const a = (k * Math.PI) / 4;
        const d = k % 2 ? size * 0.35 : size * 1.35;
        ctx.lineTo(Math.cos(a) * d, Math.sin(a) * d);
      }
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
    } else if (type === 'electric') {
      // Rayo quebrado gráfico real
      ctx.strokeStyle = '#ffffff';
      ctx.fillStyle = '#facc15';
      ctx.lineWidth = Math.max(2, size * 0.35);
      ctx.beginPath();
      ctx.moveTo(-size * 1.1, -size * 0.6);
      ctx.lineTo(-size * 0.1, -size * 0.1);
      ctx.lineTo(-size * 0.35, size * 0.35);
      ctx.lineTo(size * 1.1, size * 0.85);
      ctx.stroke();
    } else if (type === 'fire') {
      // Lengua de fuego real con núcleo incandescente
      ctx.fillStyle = '#ef4444';
      ctx.beginPath();
      ctx.moveTo(0, -size * 1.45);
      ctx.quadraticCurveTo(size * 1.05, -size * 0.1, 0, size * 1.05);
      ctx.quadraticCurveTo(-size * 1.05, -size * 0.1, 0, -size * 1.45);
      ctx.fill();
      ctx.fillStyle = '#f97316';
      ctx.beginPath();
      ctx.arc(0, size * 0.05, size * 0.58, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#fef08a';
      ctx.beginPath();
      ctx.arc(0, size * 0.2, size * 0.32, 0, Math.PI * 2);
      ctx.fill();
    } else if (type === 'rock' || type === 'ground') {
      // Fragmento de roca facetado 3D
      ctx.fillStyle = '#78350f';
      ctx.strokeStyle = '#d97706';
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.moveTo(-size * 0.9, -size * 0.3);
      ctx.lineTo(-size * 0.2, -size * 0.95);
      ctx.lineTo(size * 0.85, -size * 0.45);
      ctx.lineTo(size * 0.95, size * 0.5);
      ctx.lineTo(-size * 0.1, size * 0.9);
      ctx.lineTo(-size * 0.95, size * 0.4);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#fcd34d';
      ctx.beginPath();
      ctx.moveTo(-size * 0.2, -size * 0.85);
      ctx.lineTo(size * 0.7, -size * 0.4);
      ctx.lineTo(0, 0);
      ctx.closePath();
      ctx.fill();
    } else if (type === 'ice') {
      // Cristal de hielo hexagonal
      ctx.strokeStyle = '#e0f2fe';
      ctx.lineWidth = 1.8;
      for (let k = 0; k < 3; k++) {
        const a = (k * Math.PI) / 3;
        ctx.beginPath();
        ctx.moveTo(Math.cos(a) * -size, Math.sin(a) * -size);
        ctx.lineTo(Math.cos(a) * size, Math.sin(a) * size);
        ctx.stroke();
      }
    } else if (type === 'grass') {
      // Hoja botánica con nervadura central
      ctx.fillStyle = '#22c55e';
      ctx.strokeStyle = '#bbf7d0';
      ctx.lineWidth = 1.3;
      ctx.beginPath();
      ctx.moveTo(-size * 1.2, 0);
      ctx.quadraticCurveTo(0, -size * 0.85, size * 1.2, 0);
      ctx.quadraticCurveTo(0, size * 0.85, -size * 1.2, 0);
      ctx.fill();
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(-size * 0.9, 0);
      ctx.lineTo(size * 0.9, 0);
      ctx.stroke();
    } else if (type === 'water') {
      // Gota de agua brillante con reflejo blanco
      ctx.fillStyle = '#0ea5e9';
      ctx.strokeStyle = '#e0f2fe';
      ctx.lineWidth = 1.3;
      ctx.beginPath();
      ctx.moveTo(0, -size * 1.2);
      ctx.quadraticCurveTo(size * 0.95, size * 0.2, 0, size * 0.95);
      ctx.quadraticCurveTo(-size * 0.95, size * 0.2, 0, -size * 1.2);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.arc(-size * 0.2, size * 0.2, size * 0.22, 0, Math.PI * 2);
      ctx.fill();
    } else if (type === 'psychic' || type === 'fairy' || type === 'ghost') {
      ctx.strokeStyle = color || '#d946ef';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.ellipse(0, 0, size * 1.1, size * 0.55, 0, 0, Math.PI * 2);
      ctx.stroke();
      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.arc(0, 0, size * 0.32, 0, Math.PI * 2);
      ctx.fill();
    } else {
      ctx.fillStyle = color || '#fde047';
      ctx.beginPath();
      ctx.moveTo(0, -size * 1.15);
      ctx.lineTo(size * 0.75, 0);
      ctx.lineTo(0, size * 1.15);
      ctx.lineTo(-size * 0.75, 0);
      ctx.closePath();
      ctx.fill();
    }
    ctx.restore();
  }

  renderOverlay2D(
    ctx,
    width,
    height,
    fighters = [],
    fighterNodes = [],
    projectiles = [],
    activeCutscene = null,
    introFighter = null,
    clearFirst = true
  ) {
    if (clearFirst) ctx.clearRect(0, 0, width, height);
    const nowT = performance.now() / 1000;

    drawAtmosphere(ctx, width, height, this.stageId, nowT);

    // Mientras vuela una ulti, el estadio se oscurece y la luz la sigue
    const ultShot = projectiles.find((p) => p.isUltimateShot);
    if (ultShot) {
      const at = this.projectToScreen(ultShot.x, ultShot.y, 0.18, width, height);
      const dark = ctx.createRadialGradient(at.x, at.y, 40, at.x, at.y, width * 0.6);
      dark.addColorStop(0, hexToRgba(ultShot.color || '#38bdf8', 0.32));
      dark.addColorStop(0.3, 'rgba(3, 5, 18, 0.45)');
      dark.addColorStop(1, 'rgba(3, 5, 18, 0.78)');
      ctx.fillStyle = dark;
      ctx.fillRect(0, 0, width, height);
    }

    preloadFx(fighters);

    // Sombra de contacto y aro del color del equipo, para ubicar a cada uno de un vistazo
    fighters.forEach((f) => {
      if (f.isFainted || !f.onGround) return;
      const at = this.projectToScreen(f.x, f.y, 0, width, height);
      const rx = (f.transformSpec?.bodyScale ? f.data.width : f.width) * 0.72 * (f.visualScaleMult || 1);
      const team = TEAM_COLORS[f.team] || TEAM_COLORS[1];
      ctx.save();
      ctx.fillStyle = 'rgba(2, 4, 12, 0.45)';
      ctx.beginPath();
      ctx.ellipse(at.x, at.y + 2, rx, rx * 0.24, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = hexToRgba(team, 0.85);
      ctx.lineWidth = 2.5;
      ctx.stroke();
      ctx.restore();
    });

    // 1. Sprites Pixel-Art GBA + Brillo de Pasiva activa + Poder Ultimate Disponible + Carga + Resurrección
    fighters.forEach((f, idx) => {
      // Por puesto del peleador, no por orden en la lista: en el festejo solo llegan los ganadores
      const node = fighterNodes[f.slot ?? idx];
      if (!node || !node.animator) return;
      const frame = node.animator.getFrameRect(f.actionAnim, f.actionAnimTime);
      if (!frame) return;

      const zOff = ((idx % 3) - 1) * 0.08 + (f.team === 0 ? 0.03 : -0.03);
      const footPt = this.projectToScreen(f.x, f.y, zOff, width, height);
      const transformScale = f.visualScaleMult || 1.0;
      const cellPx = (f.transformSpec?.bodyScale ? f.data.height : f.height) * 2.85 * (f.isBoss ? 1.15 : 1.0) * transformScale;
      const topPt = this.projectToScreen(f.x, f.y - cellPx, zOff, width, height);
      const drawSize = Math.max(48, Math.abs(footPt.y - topPt.y));

      // Cinemática física expresiva del Sprite: Squash & Stretch, inclinación de carrera, salto mortal, lunge de ataque y vibración
      let squashX = f.crouching || f.state === 'crouch' ? 1.12 : 1.0;
      let squashY = f.crouching || f.state === 'crouch' ? 0.82 : 1.0;
      let bodyTilt = 0;
      let offsetX = 0;
      let offsetY = 0;

      if (f.jumpSquashTimer > 0) {
        const jt = f.jumpSquashTimer / 0.16;
        squashX *= 1 - 0.15 * jt;
        squashY *= 1 + 0.22 * jt;
      } else if (f.landSquashTimer > 0) {
        const lt = Math.sin((f.landSquashTimer / 0.18) * Math.PI);
        squashX *= 1 + 0.22 * lt;
        squashY *= 1 - 0.2 * lt;
      } else if (!f.onGround && !f.isFainted) {
        const airStretch = Math.min(0.14, Math.abs(f.vy || 0) / 4800);
        squashY *= 1 + airStretch;
        squashX *= 1 - airStretch * 0.55;
        bodyTilt += ((f.vx || 0) / 900) * 0.14;
      } else if (f.state === 'walk' && f.onGround) {
        const spdFrac = Math.min(1.2, Math.abs(f.vx || 0) / 240);
        const stride = Math.abs(Math.sin(f.actionAnimTime * 8.5));
        offsetY -= stride * 4.5 * spdFrac;
        squashY *= 1 + (stride - 0.5) * 0.06 * spdFrac;
        squashX *= 1 - (stride - 0.5) * 0.05 * spdFrac;
        bodyTilt += (f.facing || 1) * 0.08 * spdFrac;
      }

      if (f.lungeTimer > 0 && f.lungeMax > 0) {
        const lp = 1 - f.lungeTimer / f.lungeMax;
        if (f.lungeStyle === 'shoot') {
          const kick = Math.sin(lp * Math.PI);
          offsetX -= (f.facing || 1) * 10 * kick;
          bodyTilt -= (f.facing || 1) * 0.11 * kick;
          squashX *= 1 + 0.08 * kick;
          squashY *= 1 - 0.06 * kick;
        } else {
          // Fase de anticipación (0..0.18) -> Lunge explosivo hacia adelante (0.18..1.0)
          const curve = lp < 0.18 ? -(lp / 0.18) * 0.35 : Math.sin(((lp - 0.18) / 0.82) * Math.PI);
          const amp = f.lungeStyle === 'finisher' ? 24 : 15;
          offsetX += (f.facing || 1) * amp * curve;
          if (f.lungeStyle === 'uppercut') {
            offsetY -= 12 * Math.max(0, curve);
            bodyTilt -= (f.facing || 1) * 0.26 * curve;
            squashY *= 1 + 0.12 * Math.max(0, curve);
          } else if (f.lungeStyle === 'meteor') {
            offsetY += 10 * Math.max(0, curve);
            bodyTilt += (f.facing || 1) * 0.32 * curve;
          } else if (f.lungeStyle === 'cross') {
            offsetY -= 7 * Math.max(0, curve);
            bodyTilt -= (f.facing || 1) * 0.18 * curve;
            squashY *= 1 + 0.08 * Math.max(0, curve);
          } else if (f.lungeStyle === 'flurry') {
            offsetY -= 5 * Math.max(0, curve);
            squashX *= 1 + 0.14 * Math.max(0, curve);
          } else {
            bodyTilt += (f.facing || 1) * (f.lungeStyle === 'finisher' ? 0.22 : 0.13) * curve;
            squashX *= 1 + 0.1 * Math.max(0, curve);
          }
        }
      }

      if (f.hitstunTimer > 0 && !f.isFainted) {
        offsetX += Math.sin(nowT * 75 + idx) * 4.5;
        bodyTilt -= (f.facing || 1) * 0.18;
      }

      const dw = drawSize * squashX;
      const dh = drawSize * squashY;
      // Tamaño del dibujo: las formas con otro encuadre se ajustan a la talla de su Pokémon base
      const fit = (node.animator.meta?.fit || getSpriteFit(node.animator.atlasKey));
      const artW = dw * fit;
      const artH = dh * fit;
      const aiSize = drawSize * fit;
      const bodyCy = footPt.y + offsetY - dh * 0.36;
      const activeVisualFilter = f.getVisualFilter ? f.getVisualFilter() : f.altSkinMeta?.filter || 'none';

      // 1a. BRILLO CONTINUO DE PASIVA ACTIVA (<= 50% HP): halo elemental + chispas ascendentes
      if (f.passiveActive && !f.isFainted) {
        const pulse = 0.78 + Math.sin(nowT * 8 + idx * 1.7) * 0.22;
        const auraR = Math.max(36, dw * 0.56) * pulse;
        ctx.save();
        ctx.globalCompositeOperation = 'lighter';
        const pGrad = ctx.createRadialGradient(footPt.x, bodyCy, 4, footPt.x, bodyCy, auraR);
        pGrad.addColorStop(0, hexToRgba('#ffffff', 0.42));
        pGrad.addColorStop(0.45, hexToRgba(f.data.color, 0.44));
        pGrad.addColorStop(1, hexToRgba(f.data.color, 0));
        ctx.fillStyle = pGrad;
        ctx.beginPath();
        ctx.arc(footPt.x, bodyCy, auraR, 0, Math.PI * 2);
        ctx.fill();

        // Anillo energético vivo alrededor del cuerpo
        ctx.strokeStyle = hexToRgba(f.data.color, 0.65);
        ctx.lineWidth = 2.2;
        ctx.beginPath();
        ctx.ellipse(
          footPt.x,
          footPt.y - 4,
          dw * 0.34 * pulse,
          8 * pulse,
          0,
          0,
          Math.PI * 2
        );
        ctx.stroke();

        // 5 partículas elementales orbitando y subiendo alrededor del Pokémon
        for (let m = 0; m < 5; m++) {
          const phase = (nowT * 1.9 + m * 0.2) % 1;
          const ang = nowT * 3.8 + m * 1.26;
          const mx = footPt.x + Math.cos(ang) * (dw * 0.28);
          const my = footPt.y - 6 - phase * dh * 0.72;
          const mr = (1 - phase) * 4.2 + 1.2;
          ctx.fillStyle = m % 2 === 0 ? '#ffffff' : f.data.color;
          ctx.globalAlpha = (1 - phase) * 0.85;
          ctx.beginPath();
          ctx.arc(mx, my, mr, 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.restore();
      }

      // 1a-bis. ENERGÍA ELEMENTAL DE ULTIMATE DISPONIBLE (<= 25% HP y sin usar):
      // El Pokémon rebosa poder de su tipo alrededor suyo hasta que lanza la Ultimate
      if (f.ultimateUnlocked && !f.ultimateUsed && !f.isFainted) {
        ctx.save();
        ctx.globalCompositeOperation = 'lighter';
        const ultPulse = 0.86 + Math.sin(nowT * 13 + idx) * 0.16;
        ctx.strokeStyle = hexToRgba('#fde047', 0.75);
        ctx.lineWidth = 2.2;
        ctx.beginPath();
        ctx.ellipse(footPt.x, footPt.y - 3, dw * 0.42 * ultPulse, 10 * ultPulse, 0, 0, Math.PI * 2);
        ctx.stroke();

        for (let k = 0; k < 4; k++) {
          const ang = nowT * 4.8 + (k * Math.PI) / 2;
          const lift = ((nowT * 2.2 + k * 0.25) % 1) * dh * 0.68;
          const ex = footPt.x + Math.cos(ang) * (dw * 0.34);
          const ey = footPt.y - 6 - lift;
          ctx.globalAlpha = 0.82;
          this.drawElementalMote(ctx, f.data.type, ex, ey, 5.5, f.data.color, ang);
        }
        ctx.restore();
      }

      // 1a-ter. AURA DE MEGA EVOLUCIÓN / PRIMIGENIA O NUBES CARMESÍ DE DINAMAX / GIGAMAX
      if (f.transformedMode && !f.isFainted) {
        const coreY = footPt.y + offsetY - dh * 0.14; // centro del cuerpo visible
        ctx.save();
        if (f.transformedMode === 'mega' || f.transformedMode === 'primal') {
          // Brillo suave que respira detrás del cuerpo
          const pulse = 0.5 + 0.5 * Math.sin(nowT * 3.2);
          const inner = f.transformedMode === 'primal' ? '#fb923c' : '#f5d0fe';
          const outer = f.transformedMode === 'primal' ? '#38bdf8' : f.data.color;
          ctx.globalCompositeOperation = 'lighter';
          const glow = ctx.createRadialGradient(footPt.x, coreY, 4, footPt.x, coreY, dw * 0.27);
          glow.addColorStop(0, hexToRgba(inner, 0.3 + pulse * 0.14));
          glow.addColorStop(0.55, hexToRgba(outer, 0.16 + pulse * 0.08));
          glow.addColorStop(1, 'rgba(0, 0, 0, 0)');
          ctx.fillStyle = glow;
          ctx.beginPath();
          ctx.arc(footPt.x, coreY, dw * 0.27, 0, Math.PI * 2);
          ctx.fill();
        } else if (f.transformedMode === 'gigamax' || f.transformedMode === 'dynamax') {
          // 3 Nubes Dinamax carmesí orbitando sobre la cabeza del Pokémon gigante
          const cloudBaseY = footPt.y - dh * 0.4;
          ctx.globalCompositeOperation = 'lighter';
          const dAura = ctx.createRadialGradient(footPt.x, coreY, 10, footPt.x, coreY, dw * 0.32);
          dAura.addColorStop(0, 'rgba(244, 63, 94, 0.36)');
          dAura.addColorStop(1, 'rgba(159, 18, 57, 0)');
          ctx.fillStyle = dAura;
          ctx.beginPath();
          ctx.arc(footPt.x, coreY, dw * 0.32, 0, Math.PI * 2);
          ctx.fill();
          ctx.globalCompositeOperation = 'source-over';

          for (let c = 0; c < 3; c++) {
            const ca = nowT * 2.8 + (c * Math.PI * 2) / 3;
            const cx = footPt.x + Math.cos(ca) * (dw * 0.2);
            const cy = cloudBaseY + Math.sin(ca) * 5;
            ctx.fillStyle = 'rgba(225, 29, 72, 0.9)';
            ctx.strokeStyle = '#fda4af';
            ctx.lineWidth = 1.6;
            ctx.beginPath();
            ctx.ellipse(cx, cy, 9, 4, 0, 0, Math.PI * 2);
            ctx.fill();
            ctx.stroke();
          }
        }
        ctx.restore();
      }

      if (!f.isFainted && f.isMimic) drawMimicGlow(ctx, footPt.x, footPt.y + offsetY, dh, nowT);
      if (!f.isFainted && f.transformedMode && f.data.id === 'gotenks') drawMaxPower(ctx, footPt.x, footPt.y + offsetY, dh, nowT);
      if (!f.isFainted && f.transformedMode && f.data.id === 'sasuke') drawSpirit(ctx, 'susanoo', footPt.x, footPt.y + offsetY, dh, nowT, f.facing || 1);
      if (!f.isFainted && f.transformedMode && f.data.id === 'naruto') drawSpirit(ctx, 'kyubi', footPt.x, footPt.y + offsetY, dh, nowT, f.facing || 1);
      if (!f.isFainted && f.transformedMode && (f.data.id === 'blueeyes' || f.data.id === 'toon')) drawDragonAura(ctx, footPt.x, footPt.y + offsetY, dh * 0.64, nowT);
      if (!f.isFainted && f.transformedMode && f.data.id === 'spiderman') {
        ctx.save();
        const halo = ctx.createRadialGradient(footPt.x, footPt.y + offsetY - dh * 0.4, 3, footPt.x, footPt.y + offsetY - dh * 0.4, dh * 0.6);
        halo.addColorStop(0, 'rgba(167, 139, 250, 0.4)');
        halo.addColorStop(1, 'rgba(167, 139, 250, 0)');
        ctx.globalCompositeOperation = 'lighter';
        ctx.fillStyle = halo;
        ctx.fillRect(footPt.x - dh, footPt.y + offsetY - dh * 1.2, dh * 2, dh * 1.4);
        ctx.restore();
      }
      if (!f.isFainted && f.transformedMode && f.data.id === 'doom') drawDoomAura(ctx, footPt.x, footPt.y + offsetY, dh, nowT);
      if (!f.isFainted && f.transformedMode && f.data.id === 'ironman') drawThunderArms(ctx, footPt.x, footPt.y + offsetY, dh * 0.4, nowT, f.facing || 1);
      for (const s of f.doomStrikes || []) {
        const ground = this.projectToScreen(s.x, s.y, zOff, width, height);
        if (f.data.id !== 'kevin') drawDoomStrike(ctx, ground.x, ground.y, s.t, nowT);
        else if (s.t < 0.8) {
          // Sombra de aviso y el poste que cae de punta
          ctx.save();
          ctx.fillStyle = 'rgba(0, 0, 0, 0.35)';
          ctx.beginPath();
          ctx.ellipse(ground.x, ground.y, 34, 9, 0, 0, Math.PI * 2);
          ctx.fill();
          ctx.translate(ground.x, ground.y - 60 - Math.max(0, s.t) * 520);
          ctx.rotate(0.9);
          drawFx(ctx, 'kevin', 24, 1, 0, false);
          ctx.restore();
        }
      }
      if (!f.isFainted && f.blackFlame && f.burnTimer > 0) drawBlackFlames(ctx, footPt.x, footPt.y + offsetY, dh * 0.34, dh * 0.5, nowT);

      // 1b. Pilar y halo de luz brillante cuando el alma vuelve al iniciar el siguiente round
      if (f.reviveGlowTimer > 0) {
        const gRatio = f.reviveGlowTimer / 0.75;
        ctx.save();
        const beamGrad = ctx.createLinearGradient(footPt.x - 42, 0, footPt.x + 42, 0);
        beamGrad.addColorStop(0, 'rgba(254, 240, 138, 0)');
        beamGrad.addColorStop(0.5, `rgba(254, 249, 195, ${0.72 * gRatio})`);
        beamGrad.addColorStop(1, 'rgba(254, 240, 138, 0)');
        ctx.fillStyle = beamGrad;
        ctx.fillRect(footPt.x - 42, footPt.y - 280, 84, 290);

        const auraGrad = ctx.createRadialGradient(footPt.x, bodyCy, 6, footPt.x, bodyCy, 68);
        auraGrad.addColorStop(0, `rgba(255, 255, 255, ${0.9 * gRatio})`);
        auraGrad.addColorStop(0.5, `rgba(56, 189, 248, ${0.45 * gRatio})`);
        auraGrad.addColorStop(1, 'rgba(56, 189, 248, 0)');
        ctx.fillStyle = auraGrad;
        ctx.beginPath();
        ctx.arc(footPt.x, bodyCy, 68, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }

      // 1c. Aura y barra de carga al mantener X (Físico) o Z (Especial)
      if (f.chargeKind && f.chargeRatio > 0.05) {
        const ratio = Math.min(1, f.chargeRatio);
        const isMax = ratio >= 0.96;
        const chargeCol = isMax ? '#fde047' : f.chargeKind === 'physical' ? '#fb923c' : '#38bdf8';

        ctx.save();
        ctx.globalCompositeOperation = 'lighter';
        const rad = 28 + ratio * 34;
        const cg = ctx.createRadialGradient(footPt.x, bodyCy, 4, footPt.x, bodyCy, rad);
        cg.addColorStop(0, isMax ? 'rgba(254, 240, 138, 0.8)' : 'rgba(255, 255, 255, 0.52)');
        cg.addColorStop(0.6, hexToRgba(chargeCol, 0.42));
        cg.addColorStop(1, 'rgba(0, 0, 0, 0)');
        ctx.fillStyle = cg;
        ctx.beginPath();
        ctx.arc(footPt.x, bodyCy, rad, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();

        ctx.save();
        const barW = 46;
        const barX = footPt.x - barW / 2;
        const barY = footPt.y - dh * 0.85 - 12;
        ctx.fillStyle = 'rgba(5, 8, 17, 0.88)';
        ctx.fillRect(barX - 1, barY - 1, barW + 2, 7);
        ctx.fillStyle = chargeCol;
        ctx.fillRect(barX, barY, barW * ratio, 5);
        ctx.restore();
      }

      // 1d-pre. Estelas de movimiento (Afterimages) respetando el sprite y filtro de la forma alternativa actual
      if (Array.isArray(f.afterimages) && f.afterimages.length > 0) {
        for (const ai of f.afterimages) {
          const aiFrame = node.animator.getFrameRect(ai.anim, ai.animTime) || frame;
          const aiPt = this.projectToScreen(ai.x, ai.y, zOff, width, height);
          const aiAlpha = (ai.life / ai.maxLife) * 0.38;
          ctx.save();
          ctx.imageSmoothingEnabled = fit < 0.7;
          ctx.globalAlpha = aiAlpha;
          ctx.translate(aiPt.x, aiPt.y + aiSize * aiFrame.anchorYRatio);
          ctx.scale(ai.facing, 1);
          if (activeVisualFilter && activeVisualFilter !== 'none') {
            ctx.filter = activeVisualFilter;
          }
          ctx.drawImage(aiFrame.image, aiFrame.sx, aiFrame.sy, aiFrame.sw, aiFrame.sh, -aiSize / 2, -aiSize, aiSize, aiSize);
          ctx.globalCompositeOperation = 'lighter';
          ctx.globalAlpha = aiAlpha * 0.65;
          ctx.drawImage(aiFrame.image, aiFrame.sx, aiFrame.sy, aiFrame.sw, aiFrame.sh, -aiSize / 2, -aiSize, aiSize, aiSize);
          ctx.filter = 'none';
          ctx.restore();
        }
      }

      // 1d. Sprite Pixel-Art GBA con rotación dinámica, salto mortal aéreo, Squash & Stretch y filtro de forma alternativa
      ctx.save();
      // Un dibujo grande que se achica necesita suavizado; el pixel-art que se agranda, no
      ctx.imageSmoothingEnabled = fit < 0.7;
      ctx.imageSmoothingQuality = 'high';
      const anchorY = footPt.y + offsetY + artH * frame.anchorYRatio;
      const pivotOffsetY = artH * 0.44;
      ctx.translate(footPt.x + offsetX, anchorY - pivotOffsetY);

      if (f.airFlipTimer > 0) {
        const flipProg = 1 - f.airFlipTimer / 0.34;
        ctx.rotate((f.airFlipDir || f.facing || 1) * flipProg * Math.PI * 2);
      } else if (bodyTilt !== 0) {
        ctx.rotate(bodyTilt);
      }

      const spinScaleX =
        f.comboSpinTimer > 0 ? Math.cos((1 - f.comboSpinTimer / 0.24) * Math.PI * 2) : 1;
      ctx.scale(f.facing * (Math.abs(spinScaleX) < 0.22 ? Math.sign(spinScaleX || 1) * 0.22 : spinScaleX), 1);

      if (f.isFainted || f.reviveDownTimer > 0) {
        ctx.globalAlpha = 0.72;
      } else if (f.invulnTimer > 0 && Math.floor(f.actionAnimTime * 26) % 2 === 0) {
        ctx.globalAlpha = 0.55;
      }

      if (activeVisualFilter && activeVisualFilter !== 'none') {
        ctx.filter = activeVisualFilter;
      }
      ctx.scale(1.12, 1.12);
      // Halo oscuro que despega al personaje del fondo
      ctx.shadowColor = 'rgba(1, 3, 10, 0.95)';
      ctx.shadowBlur = 9;
      ctx.drawImage(frame.image, frame.sx, frame.sy, frame.sw, frame.sh, -artW / 2, -artH + pivotOffsetY, artW, artH);
      ctx.shadowBlur = 0;
      ctx.filter = 'none';

      const flashIntensity = Math.max(
        f.hitFlash,
        (f.poiseFlash || 0) * 0.65,
        f.reviveGlowTimer > 0 ? f.reviveGlowTimer * 1.15 : 0
      );
      if (flashIntensity > 0.14) {
        ctx.globalAlpha = Math.min(0.88, flashIntensity * 0.85);
        ctx.globalCompositeOperation = 'lighter';
        ctx.drawImage(frame.image, frame.sx, frame.sy, frame.sw, frame.sh, -artW / 2, -artH + pivotOffsetY, artW, artH);
      }
      ctx.restore();

      // 1d-post. Efecto visual de Parálisis / Enredaderas / Prisión Astral cuando el rival está inmovilizado
      if (f.paralyzeTimer > 0 && !f.isFainted) {
        ctx.save();
        if (f.paralyzeStyle === 'vines') {
          for (let v = 0; v < 3; v++) {
            const vy = bodyCy - dh * 0.22 + v * (dh * 0.2);
            ctx.strokeStyle = v % 2 === 0 ? '#15803d' : '#22c55e';
            ctx.lineWidth = 4.2;
            ctx.beginPath();
            ctx.ellipse(footPt.x, vy, dw * 0.34, 8, (v - 1) * 0.18, 0, Math.PI * 2);
            ctx.stroke();

            const lx = footPt.x + (v % 2 === 0 ? 1 : -1) * dw * 0.3;
            ctx.fillStyle = '#4ade80';
            ctx.beginPath();
            ctx.ellipse(lx, vy - 3, 7, 3.5, v * 0.7, 0, Math.PI * 2);
            ctx.fill();
          }
        } else if (f.paralyzeStyle === 'electric') {
          ctx.strokeStyle = '#fde047';
          ctx.lineWidth = 2.6;
          for (let b = 0; b < 3; b++) {
            const ay = bodyCy - dh * 0.2 + b * 14;
            ctx.beginPath();
            ctx.moveTo(footPt.x - dw * 0.32, ay);
            ctx.lineTo(footPt.x - dw * 0.1, ay + Math.sin(nowT * 45 + b) * 8);
            ctx.lineTo(footPt.x + dw * 0.12, ay - Math.cos(nowT * 45 + b) * 8);
            ctx.lineTo(footPt.x + dw * 0.32, ay);
            ctx.stroke();
          }
        } else {
          ctx.strokeStyle = '#e879f9';
          ctx.lineWidth = 3;
          ctx.beginPath();
          ctx.ellipse(footPt.x, bodyCy, dw * 0.38, dh * 0.36, nowT * 4, 0, Math.PI * 2);
          ctx.stroke();
        }
        ctx.restore();
      }

      // 1e. Flecha de puntería al sostener un Agarre con B y medidor de liberación (← → ← →)
      if (f.grabbingTarget) {
        const tgt = f.grabbingTarget;
        const tgtPt = this.projectToScreen(tgt.x, tgt.centerY, zOff, width, height);
        const ax = f.grabAimX === 0 && f.grabAimY === 0 ? f.facing : f.grabAimX;
        const ay = f.grabAimX === 0 && f.grabAimY === 0 ? -0.45 : f.grabAimY;
        const ang = Math.atan2(ay, ax || f.facing * 0.35);

        ctx.save();
        ctx.translate(tgtPt.x, tgtPt.y);
        // Aro de captura
        ctx.strokeStyle = '#fde047';
        ctx.lineWidth = 2.5;
        ctx.setLineDash([6, 4]);
        ctx.beginPath();
        ctx.arc(0, 0, 26, 0, Math.PI * 2);
        ctx.stroke();
        ctx.setLineDash([]);

        // Flecha direccional indicando hacia dónde lo vas a revolear al soltar B
        ctx.rotate(ang);
        ctx.fillStyle = '#fde047';
        ctx.strokeStyle = '#050811';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(30, -5);
        ctx.lineTo(44, -5);
        ctx.lineTo(44, -11);
        ctx.lineTo(58, 0);
        ctx.lineTo(44, 11);
        ctx.lineTo(44, 5);
        ctx.lineTo(30, 5);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
        ctx.restore();

        // Indicador compacto: bonus de daño por tiempo de agarre + medidor de escape (← → ← →)
        const wiggles = Math.min(4, tgt.escapeWiggleCount || 0);
        const holdBonusPct = Math.min(225, Math.round((f.grabHoldTimer || 0) * 85));
        ctx.save();
        ctx.font = '900 11px "Segoe UI", system-ui, sans-serif';
        ctx.textAlign = 'center';
        ctx.lineWidth = 3;
        ctx.strokeStyle = '#050811';
        const dmgTxt = `AGARRE +${holdBonusPct}% DAÑO`;
        ctx.strokeText(dmgTxt, tgtPt.x, tgtPt.y - 50);
        ctx.fillStyle = '#fde047';
        ctx.fillText(dmgTxt, tgtPt.x, tgtPt.y - 50);

        const escTxt = `← → LIBERAR (${wiggles}/4)`;
        ctx.strokeText(escTxt, tgtPt.x, tgtPt.y - 36);
        ctx.fillStyle = '#f8fafc';
        ctx.fillText(escTxt, tgtPt.x, tgtPt.y - 36);
        ctx.restore();
      }
    });

    // 2. Animación del Alma Fantasmita
    for (const s of this.souls) {
      const prog = Math.min(1, s.age / s.duration);
      let wx, wy, alpha, scale;
      if (s.mode === 'out') {
        wx = s.fighter.x + Math.sin(s.age * 6.5) * 16;
        wy = s.startY - prog * 165;
        alpha = prog < 0.15 ? prog / 0.15 : Math.max(0, 1 - Math.pow(prog, 2.2));
        scale = 0.95 + Math.sin(s.age * 5) * 0.08;
      } else {
        const targetY = s.fighter.y - s.fighter.height * 0.45;
        const ease = 1 - Math.pow(1 - prog, 2.2);
        wx = s.fighter.x + Math.sin((1 - prog) * 9) * 18 * (1 - prog);
        wy = s.startY + (targetY - s.startY) * ease;
        alpha = Math.min(0.95, prog * 2.5);
        scale = 1.05 - prog * 0.2;
      }
      const pt = this.projectToScreen(wx, wy, 0.2, width, height);
      this.drawLittleGhostSoul(ctx, pt.x, pt.y, scale, alpha, s.mode === 'in', s.age);
    }

    // 2b. Nubes de polvo de anime en saltos, aterrizajes, carreras y dashes + Anillos de Doble Salto + Muzzle Flashes
    for (const dp of this.dustPuffs2D) {
      const pt = this.projectToScreen(dp.x, dp.y, 0.12, width, height);
      const ratio = Math.max(0, dp.life / dp.maxLife);
      ctx.save();
      ctx.globalAlpha = ratio * 0.62;
      const g = ctx.createRadialGradient(pt.x, pt.y - 3, 1, pt.x, pt.y, dp.r);
      g.addColorStop(0, 'rgba(248, 250, 252, 0.92)');
      g.addColorStop(0.55, 'rgba(203, 213, 225, 0.55)');
      g.addColorStop(1, 'rgba(148, 163, 184, 0)');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.ellipse(pt.x, pt.y, dp.r * 1.25, dp.r * 0.78, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    for (const ar of this.airRings2D) {
      const pt = this.projectToScreen(ar.x, ar.y, 0.15, width, height);
      const ratio = Math.max(0, ar.life / ar.maxLife);
      const prog = 1 - ratio;
      const rx = 18 + prog * 44;
      const ry = 6 + prog * 14;
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      ctx.globalAlpha = ratio * 0.92;
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 3.2 * ratio;
      ctx.beginPath();
      ctx.ellipse(pt.x, pt.y, rx, ry, 0, 0, Math.PI * 2);
      ctx.stroke();

      ctx.strokeStyle = ar.color || '#38bdf8';
      ctx.lineWidth = 6 * ratio;
      ctx.beginPath();
      ctx.ellipse(pt.x, pt.y + 3, rx * 0.78, ry * 0.75, 0, 0, Math.PI * 2);
      ctx.stroke();

      for (let k = 0; k < 6; k++) {
        const ang = (k / 6) * Math.PI * 2 + prog * 4.2;
        ctx.fillStyle = k % 2 === 0 ? '#ffffff' : ar.color;
        ctx.beginPath();
        ctx.arc(pt.x + Math.cos(ang) * rx, pt.y + Math.sin(ang) * ry, 2.8 * ratio, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    }

    for (const mf of this.muzzleFlashes2D) {
      const pt = this.projectToScreen(mf.x, mf.y, 0.2, width, height);
      const ratio = Math.max(0, mf.life / mf.maxLife);
      const prog = 1 - ratio;
      const s = mf.scale || 1;
      ctx.save();
      ctx.translate(pt.x, pt.y);
      ctx.globalCompositeOperation = 'lighter';
      ctx.globalAlpha = ratio;

      // Anillo elíptico de onda de choque frente al disparo
      ctx.save();
      ctx.scale(mf.dir, 1);
      ctx.strokeStyle = mf.color;
      ctx.lineWidth = 4 * ratio;
      ctx.beginPath();
      ctx.ellipse(6 + prog * 14, 0, (7 + prog * 8) * s, (18 + prog * 20) * s, 0, 0, Math.PI * 2);
      ctx.stroke();

      // Destello estrella direccional de anime
      for (let i = 0; i < 6; i++) {
        const ang = ((i - 2.5) / 5) * 1.15;
        const len = (i === 2 || i === 3 ? 38 : 24) * s * (0.5 + prog * 0.7);
        ctx.strokeStyle = i % 2 === 0 ? '#ffffff' : mf.color;
        ctx.lineWidth = (i === 2 || i === 3 ? 4.2 : 2.6) * ratio;
        ctx.beginPath();
        ctx.moveTo(0, 0);
        ctx.lineTo(Math.cos(ang) * len, Math.sin(ang) * len);
        ctx.stroke();
      }
      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.arc(0, 0, 10 * s * ratio, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
      ctx.restore();
    }

    // 2c. Látigos / Enredaderas vivas extendidas (Habilidad Característica de Bulbasaur / Venusaur / Sceptile)
    for (const vl of this.vineLashes2D) {
      const p1 = this.projectToScreen(vl.x1, vl.y1, 0.2, width, height);
      const p2 = this.projectToScreen(vl.x2, vl.y2, 0.2, width, height);
      const ratio = Math.max(0, vl.life / vl.maxLife);
      const reach = Math.min(1, (1 - ratio) * 4.2);
      const ex = p1.x + (p2.x - p1.x) * reach;
      const ey = p1.y + (p2.y - p1.y) * reach;

      ctx.save();
      ctx.globalAlpha = Math.min(1, ratio * 1.5);
      for (const strand of [-1, 1]) {
        ctx.strokeStyle = strand > 0 ? '#22c55e' : '#15803d';
        ctx.lineWidth = strand > 0 ? 5.5 : 4;
        ctx.lineCap = 'round';
        ctx.beginPath();
        for (let s = 0; s <= 16; s++) {
          const f = s / 16;
          const vx = p1.x + (ex - p1.x) * f;
          const vy = p1.y + (ey - p1.y) * f + Math.sin(f * 10 + nowT * 26) * 11 * strand * Math.sin(f * Math.PI);
          if (s === 0) ctx.moveTo(vx, vy);
          else ctx.lineTo(vx, vy);
        }
        ctx.stroke();
      }
      ctx.fillStyle = '#86efac';
      for (let l = 1; l <= 5; l++) {
        const f = l / 6;
        const lx = p1.x + (ex - p1.x) * f;
        const ly = p1.y + (ey - p1.y) * f + Math.sin(f * 10 + nowT * 26) * 8;
        ctx.beginPath();
        ctx.ellipse(lx, ly, 7, 3.5, f * 2, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    }

    // 3. Cortes melee estilo Anime: medias lunas afiladas multicapa + ondas de viento + chispas elementales
    const drawCrescentBlade = (rad, thickness, sweep, fillCol, alphaVal) => {
      const tipX = Math.cos(sweep) * rad;
      const tipY = Math.sin(sweep) * rad;
      ctx.globalAlpha = alphaVal;
      ctx.fillStyle = fillCol;
      ctx.beginPath();
      ctx.moveTo(tipX, -tipY);
      ctx.quadraticCurveTo(rad + thickness, 0, tipX, tipY);
      ctx.quadraticCurveTo(rad - thickness * 0.35, 0, tipX, -tipY);
      ctx.closePath();
      ctx.fill();
    };

    for (const sl of this.slashes2D) {
      const pt = this.projectToScreen(sl.x, sl.y, 0.15, width, height);
      const alpha = Math.max(0, sl.life / sl.maxLife);
      const prog = 1 - alpha;
      const r = sl.radius * (0.94 + prog * 0.28);

      ctx.save();
      ctx.translate(pt.x, pt.y);
      ctx.scale(sl.dir, 1);
      ctx.rotate(sl.tilt + prog * 0.16);
      ctx.globalCompositeOperation = 'lighter';

      // Hoja de media luna afilada en 3 capas (halo elemental, filo intenso y núcleo blanco incandescente)
      drawCrescentBlade(r, 24 * alpha, Math.PI * 0.52, hexToRgba(sl.color, 0.48), alpha);
      drawCrescentBlade(r * 1.02, 14 * alpha, Math.PI * 0.48, sl.color, alpha);
      drawCrescentBlade(r * 1.03, 6.5 * alpha, Math.PI * 0.4, '#ffffff', alpha);

      // Segundo tajo en tijera (Golpe 3 Giro Doble) o Triple Tajo Dorado en Remate (Golpe 4 Finisher / Cargado)
      if (sl.isDoubleSlash) {
        ctx.save();
        ctx.rotate(0.82);
        drawCrescentBlade(r * 0.96, 12 * alpha, Math.PI * 0.46, sl.color, alpha * 0.92);
        drawCrescentBlade(r * 0.97, 5 * alpha, Math.PI * 0.38, '#ffffff', alpha * 0.95);
        ctx.restore();
      } else if (sl.isFinisher || sl.isCharged) {
        for (const rotAng of [-0.72, 0.72]) {
          ctx.save();
          ctx.rotate(rotAng);
          drawCrescentBlade(r * 0.95, 14 * alpha, Math.PI * 0.48, '#fde047', alpha * 0.9);
          drawCrescentBlade(r * 0.96, 5.5 * alpha, Math.PI * 0.4, '#ffffff', alpha * 0.96);
          ctx.restore();
        }
      }

      // Líneas de velocidad cortantes acompañando el golpe
      for (let w = -1; w <= 1; w++) {
        ctx.strokeStyle = w === 0 ? '#ffffff' : sl.color;
        ctx.globalAlpha = alpha * 0.78;
        ctx.lineWidth = (w === 0 ? 3 : 2) * alpha;
        ctx.beginPath();
        ctx.moveTo(r * 0.25, w * 14);
        ctx.lineTo(r * (1.18 + prog * 0.25), w * 18);
        ctx.stroke();
      }

      // Chispas elementales desprendiéndose a lo largo del arco del golpe
      for (let m = 0; m < 5; m++) {
        const ang = ((m / 4) - 0.5) * Math.PI * 0.82;
        const dist = r * (0.95 + prog * 0.26) + (m % 2) * 6;
        ctx.globalAlpha = alpha * 0.92;
        this.drawElementalMote(
          ctx,
          sl.elemType || 'normal',
          Math.cos(ang) * dist,
          Math.sin(ang) * dist,
          5.5 * alpha + 2,
          m % 2 === 0 ? '#fde047' : sl.color,
          ang + prog * 3
        );
      }
      ctx.restore();
    }

    // 3b. Destellos de impacto estilo Anime (escudo hexagonal de tolerancia 1..3 vs estrella explosiva de ruptura)
    for (const sp of this.hitSparks2D) {
      const pt = this.projectToScreen(sp.x, sp.y, 0.2, width, height);
      const ratio = Math.max(0, sp.life / sp.maxLife);
      const prog = 1 - ratio;

      ctx.save();
      ctx.translate(pt.x, pt.y);
      if (!sp.isBreak) {
        const rad = 20 + prog * 18;
        ctx.strokeStyle = `rgba(226, 232, 240, ${ratio * 0.9})`;
        ctx.lineWidth = 3 * ratio;
        ctx.beginPath();
        for (let k = 0; k < 6; k++) {
          const a = (k * Math.PI) / 3 + sp.seed * 0.2;
          const px = Math.cos(a) * rad;
          const py = Math.sin(a) * rad;
          if (k === 0) ctx.moveTo(px, py);
          else ctx.lineTo(px, py);
        }
        ctx.closePath();
        ctx.stroke();

        for (let p = 0; p < 3; p++) {
          ctx.fillStyle = p < sp.poiseHits ? '#fde047' : 'rgba(148, 163, 184, 0.35)';
          ctx.globalAlpha = ratio;
          ctx.beginPath();
          ctx.arc((p - 1) * 9, -rad - 7, 3, 0, Math.PI * 2);
          ctx.fill();
        }
      } else {
        ctx.globalCompositeOperation = 'lighter';
        ctx.globalAlpha = ratio;

        // Esquirlas del elemento del atacante volando desde el golpe
        ctx.globalCompositeOperation = 'source-over';
        for (let k = 0; k < 11; k++) {
          const a = (k / 11) * Math.PI * 2 + sp.seed;
          const d = 16 + prog * (58 + (k % 3) * 22);
          this.drawElementalMote(ctx, sp.elem, Math.cos(a) * d + sp.dir * prog * 26, Math.sin(a) * d * 0.8 + prog * prog * 30, 10 - prog * 4, sp.color, a + prog * 5);
        }
        ctx.globalCompositeOperation = 'lighter';

        // Anillo de choque expansivo instantáneo
        const ringR = 14 + prog * 48;
        ctx.strokeStyle = sp.color;
        ctx.lineWidth = 4.5 * ratio;
        ctx.beginPath();
        ctx.arc(0, 0, ringR, 0, Math.PI * 2);
        ctx.stroke();

        // 4 puntas de cruz anime afiladas
        for (let c = 0; c < 4; c++) {
          const ca = (c * Math.PI) / 2 + sp.seed * 0.35 + 0.35;
          const spikeLen = (38 + prog * 28) * (c % 2 === 0 ? 1.15 : 0.85);
          ctx.save();
          ctx.rotate(ca);
          ctx.fillStyle = c % 2 === 0 ? '#ffffff' : '#fde047';
          ctx.beginPath();
          ctx.moveTo(0, -4.5 * ratio);
          ctx.lineTo(spikeLen, 0);
          ctx.lineTo(0, 4.5 * ratio);
          ctx.closePath();
          ctx.fill();
          ctx.restore();
        }

        // 8 rayos direccionales de energía
        for (let k = 0; k < 8; k++) {
          const baseAng = (k / 8) * Math.PI * 2 + sp.seed;
          const biasX = Math.cos(baseAng) + sp.dir * 0.5;
          const biasY = Math.sin(baseAng);
          const len = (26 + (k % 2) * 20) * (0.45 + prog * 0.9);
          ctx.strokeStyle = k % 2 === 0 ? '#ffffff' : sp.color;
          ctx.lineWidth = (k % 2 === 0 ? 3.8 : 2.6) * ratio;
          ctx.beginPath();
          ctx.moveTo(biasX * 6, biasY * 6);
          ctx.lineTo(biasX * len, biasY * len);
          ctx.stroke();
        }
        ctx.fillStyle = '#ffffff';
        ctx.beginPath();
        ctx.arc(0, 0, 14 * ratio, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    }

    // 3c. Proyectiles elementales animados multicapa + doble estela helicoidal
    for (const p of projectiles) {
      const pt = this.projectToScreen(p.x, p.y, 0.18, width, height);
      const dir = p.vx >= 0 ? 1 : -1;
      const r = Math.max(18, (p.radius || 16) * 1.38);

      // La ola es su propio dibujo, sin estela ni halo
      if (p.kind === 'tsunami') {
        drawTsunami(ctx, this.projectToScreen(p.x, p.y + 90, 0.18, width, height), dir, nowT);
        continue;
      }

      const elem = p.elemType || p.kind;

      // Estela luminosa doble (núcleo + cinta energética helicoidal)
      if (Array.isArray(p.trail) && p.trail.length > 1) {
        ctx.save();
        ctx.globalCompositeOperation = 'lighter';
        for (let i = 0; i < p.trail.length - 1; i++) {
          const t0 = this.projectToScreen(p.trail[i].x, p.trail[i].y, 0.18, width, height);
          const t1 = this.projectToScreen(p.trail[i + 1].x, p.trail[i + 1].y, 0.18, width, height);
          const frac = (i + 1) / p.trail.length;
          ctx.strokeStyle = hexToRgba(p.color || '#38bdf8', frac * 0.62);
          ctx.lineWidth = Math.max(2.5, r * 1.05 * frac);
          ctx.lineCap = 'round';
          ctx.beginPath();
          ctx.moveTo(t0.x, t0.y);
          ctx.lineTo(t1.x, t1.y);
          ctx.stroke();

          ctx.strokeStyle = hexToRgba('#ffffff', frac * 0.5);
          ctx.lineWidth = Math.max(1.2, r * 0.36 * frac);
          const wave0 = Math.sin(nowT * 24 + i * 0.9) * 5 * frac;
          const wave1 = Math.sin(nowT * 24 + (i + 1) * 0.9) * 5 * frac;
          ctx.beginPath();
          ctx.moveTo(t0.x, t0.y + wave0);
          ctx.lineTo(t1.x, t1.y + wave1);
          ctx.stroke();
        }
        ctx.restore();
      }

      // Partículas propias del elemento que se desprenden del proyectil
      const big = p.isUltimateShot;
      for (let k = 0; k < (big ? 16 : 7); k++) {
        const phase = (nowT * (big ? 1.7 : 2.3) + k * 0.618) % 1;
        const spread = Math.sin(k * 2.4 + nowT * 5) * r * (big ? 2.2 : 1.15) * (0.35 + phase);
        ctx.globalAlpha = 1 - phase;
        this.drawElementalMote(ctx, elem, pt.x - dir * r * (0.7 + phase * (big ? 6 : 4)), pt.y + spread, r * (big ? 0.48 : 0.36) * (1 - phase * 0.5), p.color, nowT * 6 + k);
      }
      ctx.globalAlpha = 1;

      ctx.save();
      ctx.translate(pt.x, pt.y);

      // Las definitivas llevan además una corona del elemento y anillos que se abren
      if (big) {
        for (let k = 0; k < 10; k++) {
          const a = nowT * 4 * dir + (k / 10) * Math.PI * 2;
          this.drawElementalMote(ctx, elem, Math.cos(a) * r * 2.5, Math.sin(a) * r * 2.5, r * 0.55, p.color, a + Math.PI / 2);
        }
        for (let k = 0; k < 2; k++) {
          const wave = (nowT * 2.2 + k / 2) % 1;
          ctx.strokeStyle = hexToRgba(p.color || '#38bdf8', (1 - wave) * 0.8);
          ctx.lineWidth = 5 * (1 - wave) + 1;
          ctx.beginPath();
          ctx.ellipse(0, 0, r * (1.6 + wave * 2.6), r * (2 + wave * 3), 0, 0, Math.PI * 2);
          ctx.stroke();
        }
      }

      const glow = ctx.createRadialGradient(0, 0, r * 0.15, 0, 0, r * (p.isUltimateShot ? 2.6 : 2.05));
      glow.addColorStop(0, hexToRgba('#ffffff', p.isUltimateShot ? 0.9 : 0.65));
      glow.addColorStop(0.45, hexToRgba(p.isUltimateShot ? '#fde047' : p.color || '#38bdf8', 0.65));
      glow.addColorStop(1, hexToRgba(p.color || '#38bdf8', 0));
      ctx.fillStyle = glow;
      ctx.beginPath();
      ctx.arc(0, 0, r * (p.isUltimateShot ? 2.6 : 2.05), 0, Math.PI * 2);
      ctx.fill();

      if (p.isUltimateShot) {
        ctx.save();
        ctx.rotate(nowT * 15 * dir);
        ctx.strokeStyle = '#fde047';
        ctx.lineWidth = 3;
        ctx.setLineDash([9, 5]);
        ctx.beginPath();
        ctx.arc(0, 0, r * 1.45, 0, Math.PI * 2);
        ctx.stroke();
        ctx.restore();
      }

      // Resplandor sumado y chispas en órbita: el ataque se lee aunque el fondo sea claro
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      ctx.fillStyle = hexToRgba(p.color || '#38bdf8', 0.22);
      ctx.beginPath();
      ctx.arc(0, 0, r * (p.isUltimateShot ? 3.4 : 2.3) * (1 + Math.sin(nowT * 30) * 0.06), 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#ffffff';
      for (let k = 0; k < (p.isUltimateShot ? 10 : 5); k++) {
        const a = nowT * 9 + k * 2.4;
        const d = r * (1.25 + 0.6 * Math.abs(Math.sin(nowT * 13 + k)));
        ctx.fillRect(Math.cos(a) * d - dir * r * 0.5 - 2, Math.sin(a) * d * 0.7 - 2, 4, 4);
      }
      ctx.restore();

      if (p.kind === 'superghost') {
        // Fantasmas de energía: uno grande y dos que lo escoltan
        for (const [gx, gy, gs] of [[0, 0, 1.25], [-r * 2.1, -r * 1.5, 0.85], [-r * 2.7, r * 1.3, 0.85]]) {
          const y = gy + Math.sin(nowT * 14 + gx) * 4;
          const s = r * gs;
          ctx.fillStyle = 'rgba(255, 251, 235, 0.95)';
          ctx.strokeStyle = '#f59e0b';
          ctx.lineWidth = 2.5;
          ctx.beginPath();
          ctx.arc(gx, y - s * 0.15, s * 0.8, Math.PI, 0);
          ctx.lineTo(gx + s * 0.8, y + s * 0.6);
          for (let k = 0; k < 4; k++) ctx.quadraticCurveTo(gx + s * (0.6 - k * 0.4), y + s * 1.1, gx + s * (0.4 - k * 0.4), y + s * 0.6);
          ctx.closePath();
          ctx.fill();
          ctx.stroke();
          ctx.fillStyle = '#451a03';
          ctx.beginPath();
          ctx.arc(gx - s * 0.28, y - s * 0.2, s * 0.13, 0, Math.PI * 2);
          ctx.arc(gx + s * 0.28, y - s * 0.2, s * 0.13, 0, Math.PI * 2);
          ctx.fill();
        }
      } else if (p.kind === 'kirin') {
        // Trueno colosal que baja del cielo hasta la descarga
        ctx.lineCap = 'round';
        for (const [color, w] of [['rgba(56, 189, 248, 0.55)', 22], ['#bae6fd', 9], ['#ffffff', 3]]) {
          ctx.strokeStyle = color;
          ctx.lineWidth = w;
          ctx.beginPath();
          ctx.moveTo(-dir * 120, -pt.y - 20);
          for (let k = 1; k < 9; k++) ctx.lineTo(-dir * 120 * (1 - k / 9) + Math.sin(nowT * 40 + k * 2.3) * 22, (-pt.y - 20) * (1 - k / 9));
          ctx.lineTo(0, 0);
          ctx.stroke();
        }
        ctx.fillStyle = '#e0f2fe';
        ctx.beginPath();
        for (let k = 0; k < 16; k++) {
          const a = (k / 16) * Math.PI * 2 + nowT * 9;
          const d = k % 2 ? r * 0.8 : r * (1.7 + Math.sin(nowT * 30 + k) * 0.3);
          ctx.lineTo(Math.cos(a) * d, Math.sin(a) * d);
        }
        ctx.closePath();
        ctx.fill();
      } else if (p.kind === 'amaterasu') {
        drawBlackFlames(ctx, 0, r * 0.9, r * 2.4, r * 2.6, nowT);
      } else if (p.kind === 'web_shot' || p.kind === 'webult') {
        // Red: radios y anillos blancos
        const s = r * (p.kind === 'webult' ? 2.1 : 1.3);
        ctx.strokeStyle = '#f8fafc';
        ctx.lineCap = 'round';
        ctx.lineWidth = 2.4;
        ctx.beginPath();
        for (let k = 0; k < 8; k++) {
          const a = (k / 8) * Math.PI * 2 + nowT * 3;
          ctx.moveTo(0, 0);
          ctx.lineTo(Math.cos(a) * s, Math.sin(a) * s);
        }
        for (const ring of [0.4, 0.68, 0.95]) {
          for (let k = 0; k <= 8; k++) {
            const a = (k / 8) * Math.PI * 2 + nowT * 3;
            ctx[k ? 'lineTo' : 'moveTo'](Math.cos(a) * s * ring, Math.sin(a) * s * ring);
          }
        }
        ctx.moveTo(-dir * s, 0);
        ctx.lineTo(-dir * s * 3.4, 0);
        ctx.stroke();
      } else if (p.kind === 'bat_rock' || p.kind === 'sahur_fire') {
        const fire = p.kind === 'sahur_fire';
        const s = r * (fire ? 1.25 : 0.95);
        if (fire) {
          // Llamas que quedan atrás
          for (let k = 0; k < 9; k++) {
            const back = k / 9;
            ctx.fillStyle = hexToRgba(k % 3 ? '#f97316' : '#fde047', 0.85 - back * 0.7);
            ctx.beginPath();
            ctx.arc(-dir * s * (0.5 + back * 3), Math.sin(nowT * 28 + k * 2) * s * 0.5 * back, s * (1.05 - back * 0.7), 0, Math.PI * 2);
            ctx.fill();
          }
        }
        ctx.rotate(nowT * 11 * dir);
        ctx.fillStyle = fire ? '#7c2d12' : '#8d857c';
        ctx.strokeStyle = fire ? '#fbbf24' : '#3f3a36';
        ctx.lineWidth = 3;
        ctx.beginPath();
        [1, 0.82, 1.06, 0.78, 0.98, 0.86, 1.02].forEach((d, k) => {
          const a = (k / 7) * Math.PI * 2;
          ctx[k ? 'lineTo' : 'moveTo'](Math.cos(a) * s * d, Math.sin(a) * s * d);
        });
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
        ctx.beginPath();
        ctx.moveTo(-s * 0.5, -s * 0.2);
        ctx.lineTo(0, s * 0.1);
        ctx.lineTo(s * 0.35, -s * 0.35);
        ctx.stroke();
      } else if (p.kind === 'tv_ray' || p.kind === 'tv_ult') {
        drawTvRay(ctx, r * (p.kind === 'tv_ult' ? 1.25 : 0.95), dir, nowT, p.kind === 'tv_ult');
      } else if (p.kind?.startsWith('fx:')) {
        drawFx(ctx, p.kind.slice(3), r, dir, nowT, p.isUltimateShot);
      } else if (p.kind === 'genio_shout' || p.kind === 'genio_ult') {
        drawShout(ctx, r, dir, nowT, p.kind === 'genio_ult');
      } else if (p.kind === 'steak') {
        ctx.rotate(nowT * 12 * dir);
        drawSteak(ctx, r * 1.05);
      } else if (p.kind === 'asado') {
        drawAsado(ctx, r, dir, nowT);
      } else if (p.kind === 'water_cannon') {
        ctx.scale(dir, 1);
        ctx.fillStyle = 'rgba(14, 165, 233, 0.75)';
        ctx.beginPath();
        ctx.moveTo(r * 1.1, 0);
        ctx.quadraticCurveTo(r * 0.6, -r, -r * 2.8, -r * 0.35);
        ctx.quadraticCurveTo(-r * 1.6, 0, -r * 2.8, r * 0.35);
        ctx.quadraticCurveTo(r * 0.6, r, r * 1.1, 0);
        ctx.fill();
        ctx.fillStyle = '#e0f2fe';
        ctx.beginPath();
        ctx.ellipse(r * 0.35, 0, r * 0.6, r * 0.42, 0, 0, Math.PI * 2);
        ctx.fill();
        for (let k = 0; k < 6; k++) {
          ctx.beginPath();
          ctx.arc(-r * (0.6 + ((nowT * 6 + k * 0.45) % 2.4)), Math.sin(k * 2.4) * r * 0.9, 3 + (k % 3), 0, Math.PI * 2);
          ctx.fill();
        }
      } else if (p.kind === 'doom_bolt' || p.kind === 'doomult') {
        const s = r * (p.kind === 'doomult' ? 1.7 : 1.05);
        ctx.fillStyle = '#052e16';
        ctx.strokeStyle = '#4ade80';
        ctx.lineWidth = 4;
        ctx.beginPath();
        ctx.arc(0, 0, s, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
        ctx.strokeStyle = '#bbf7d0';
        ctx.lineWidth = 2.5;
        for (let k = 0; k < 6; k++) {
          const a = nowT * 7 + k * 1.05;
          ctx.beginPath();
          ctx.moveTo(0, 0);
          ctx.lineTo(Math.cos(a) * s * 0.9 + Math.sin(nowT * 40 + k) * 6, Math.sin(a) * s * 0.9);
          ctx.lineTo(Math.cos(a + 0.2) * s * 1.9, Math.sin(a + 0.2) * s * 1.9);
          ctx.stroke();
        }
      } else if (p.kind === 'energy_ray' || p.kind === 'tide_shot' || p.kind === 'repulsor' || p.kind === 'unibeam') {
        const thick = p.kind === 'unibeam' ? 1.5 : p.kind === 'repulsor' ? 0.75 : 1;
        for (const [color, h] of [[hexToRgba(p.color || '#fde047', 0.55), 1.25 * thick], [p.color || '#fde047', 0.8 * thick], ['#ffffff', 0.38 * thick]]) {
          ctx.fillStyle = color;
          ctx.beginPath();
          ctx.ellipse(-dir * r * 3.2, 0, r * 4.4, r * h * (1 + Math.sin(nowT * 36) * 0.08), 0, 0, Math.PI * 2);
          ctx.fill();
        }
      } else if (p.kind === 'fist') {
        // 👊 PUÑO MARCIAL GRÁFICO: pulgar + 4 nudillos definidos + ondas de impacto sónicas
        ctx.scale(dir, 1);
        for (let m = 0; m < 2; m++) {
          ctx.strokeStyle = m === 0 ? '#ffffff' : 'rgba(254, 240, 138, 0.88)';
          ctx.lineWidth = 3 - m;
          ctx.beginPath();
          ctx.ellipse(-r * 0.45 - m * 8, 0, r * 0.34, r * (1.05 + m * 0.22), 0, 0, Math.PI * 2);
          ctx.stroke();
        }
        // Brazalete energético
        ctx.fillStyle = '#991b1b';
        ctx.fillRect(-r * 1.15, -r * 0.48, r * 0.45, r * 0.96);
        // Dorso del puño
        ctx.fillStyle = p.color || '#ef4444';
        ctx.strokeStyle = '#fef08a';
        ctx.lineWidth = 2.4;
        ctx.beginPath();
        ctx.roundRect(-r * 0.78, -r * 0.74, r * 1.45, r * 1.48, 8);
        ctx.fill();
        ctx.stroke();
        // 4 nudillos frontales redondeados + pulgar cruzado
        ctx.fillStyle = '#fde68a';
        for (let k = 0; k < 4; k++) {
          const ky = -r * 0.54 + k * (r * 0.36);
          ctx.beginPath();
          ctx.roundRect(r * 0.38, ky - r * 0.16, r * 0.48, r * 0.32, 4);
          ctx.fill();
          ctx.stroke();
        }
        ctx.fillStyle = '#fb923c';
        ctx.beginPath();
        ctx.roundRect(-r * 0.15, r * 0.36, r * 0.65, r * 0.34, 5);
        ctx.fill();
        ctx.stroke();
      } else if (p.kind === 'rock') {
        // 🪨 PEÑASCO DE ROCA / TIERRA 3D FACETADO: caras sombreadas, grietas y guijarros orbitando
        ctx.save();
        ctx.rotate(nowT * 8 * dir);
        // Base rocosa oscura
        ctx.fillStyle = '#57361a';
        ctx.strokeStyle = '#291809';
        ctx.lineWidth = 2.6;
        const pts = [
          [-r * 1.05, -r * 0.35],
          [-r * 0.45, -r * 1.08],
          [r * 0.42, -r * 0.98],
          [r * 1.12, -r * 0.32],
          [r * 0.96, r * 0.58],
          [r * 0.25, r * 1.06],
          [-r * 0.65, r * 0.88],
          [-r * 1.12, r * 0.28],
        ];
        ctx.beginPath();
        pts.forEach(([px, py], i) => (i === 0 ? ctx.moveTo(px, py) : ctx.lineTo(px, py)));
        ctx.closePath();
        ctx.fill();
        ctx.stroke();

        // Faceta media cálida ocre
        ctx.fillStyle = '#b45309';
        ctx.beginPath();
        ctx.moveTo(-r * 0.85, -r * 0.25);
        ctx.lineTo(-r * 0.35, -r * 0.88);
        ctx.lineTo(r * 0.88, -r * 0.24);
        ctx.lineTo(r * 0.35, r * 0.45);
        ctx.lineTo(-r * 0.55, r * 0.32);
        ctx.closePath();
        ctx.fill();

        // Cresta iluminada superior arenisca
        ctx.fillStyle = '#fbbf24';
        ctx.beginPath();
        ctx.moveTo(-r * 0.35, -r * 0.88);
        ctx.lineTo(r * 0.38, -r * 0.82);
        ctx.lineTo(r * 0.72, -r * 0.22);
        ctx.lineTo(0, -r * 0.18);
        ctx.closePath();
        ctx.fill();

        // Grieta de fractura en la piedra
        ctx.strokeStyle = '#1c1008';
        ctx.lineWidth = 2.2;
        ctx.beginPath();
        ctx.moveTo(-r * 0.4, -r * 0.2);
        ctx.lineTo(0, r * 0.12);
        ctx.lineTo(r * 0.45, -r * 0.05);
        ctx.moveTo(0, r * 0.12);
        ctx.lineTo(-r * 0.15, r * 0.55);
        ctx.stroke();
        ctx.restore();

        // 3 escombros/guijarros pequeños girando alrededor
        for (let g = 0; g < 3; g++) {
          const ga = nowT * 11 + (g * Math.PI * 2) / 3;
          ctx.fillStyle = g === 0 ? '#fbbf24' : '#92400e';
          ctx.beginPath();
          ctx.rect(Math.cos(ga) * r * 1.32 - 3, Math.sin(ga) * r * 1.05 - 3, 6, 5);
          ctx.fill();
        }
      } else if (p.kind === 'ice') {
        // ❄️ LANZA GLACIAL Y CRISTAL DE HIELO DE 6 PUNTAS
        ctx.scale(dir, 1);
        // Lanza de hielo translúcida
        ctx.fillStyle = 'rgba(103, 232, 249, 0.88)';
        ctx.strokeStyle = '#ffffff';
        ctx.lineWidth = 2.4;
        ctx.beginPath();
        ctx.moveTo(r * 1.55, 0);
        ctx.lineTo(r * 0.15, -r * 0.68);
        ctx.lineTo(-r * 1.35, -r * 0.28);
        ctx.lineTo(-r * 0.85, 0);
        ctx.lineTo(-r * 1.35, r * 0.28);
        ctx.lineTo(r * 0.15, r * 0.68);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();

        // Brillo especular central
        ctx.fillStyle = '#ffffff';
        ctx.beginPath();
        ctx.moveTo(r * 1.3, 0);
        ctx.lineTo(0, -r * 0.25);
        ctx.lineTo(-r * 0.6, 0);
        ctx.lineTo(0, r * 0.25);
        ctx.closePath();
        ctx.fill();

        // Copo cristalino giratorio en la cola
        ctx.save();
        ctx.translate(-r * 0.4, 0);
        ctx.rotate(nowT * 8);
        ctx.strokeStyle = '#e0f2fe';
        ctx.lineWidth = 2;
        for (let k = 0; k < 3; k++) {
          const a = (k * Math.PI) / 3;
          ctx.beginPath();
          ctx.moveTo(Math.cos(a) * -r * 0.72, Math.sin(a) * -r * 0.72);
          ctx.lineTo(Math.cos(a) * r * 0.72, Math.sin(a) * r * 0.72);
          ctx.stroke();
        }
        ctx.restore();
      } else if (p.kind === 'electric') {
        // ⚡ RELÁMPAGO RAMIFICADO REAL DE ALTO VOLTAJE (zigzag vivo con arcos secundarios)
        ctx.scale(dir, 1);
        const jA = Math.sin(nowT * 68) * r * 0.32;
        const jB = Math.cos(nowT * 58) * r * 0.34;
        const boltPts = [
          [-r * 1.85, jA * 0.4],
          [-r * 1.05, -r * 0.58 + jB * 0.5],
          [-r * 0.35, r * 0.38 - jA * 0.4],
          [r * 0.42, -r * 0.66 + jA * 0.5],
          [r * 0.95, r * 0.22 + jB * 0.3],
          [r * 1.75, 0],
        ];
        // Halo amarillo exterior del rayo
        ctx.lineCap = 'round';
        ctx.lineJoin = 'miter';
        ctx.strokeStyle = '#facc15';
        ctx.lineWidth = r * 0.68;
        ctx.beginPath();
        boltPts.forEach(([bx, by], i) => (i === 0 ? ctx.moveTo(bx, by) : ctx.lineTo(bx, by)));
        ctx.stroke();

        // Núcleo blanco puro incandescente del relámpago
        ctx.strokeStyle = '#ffffff';
        ctx.lineWidth = r * 0.28;
        ctx.stroke();

        // 3 Ramificaciones eléctricas laterales bifurcándose como un rayo real
        ctx.lineWidth = 2.4;
        ctx.strokeStyle = '#fef08a';
        [1, 2, 3].forEach((idx) => {
          const [ox, oy] = boltPts[idx];
          const side = idx % 2 === 0 ? 1 : -1;
          ctx.beginPath();
          ctx.moveTo(ox, oy);
          ctx.lineTo(ox + r * 0.45, oy + side * r * 0.65);
          ctx.lineTo(ox + r * 0.85, oy + side * r * 0.45);
          ctx.stroke();
        });
      } else if (p.kind === 'leaf' || (p.shuriken && p.color === '#22c55e')) {
        // 🌿 HOJA BOTÁNICA ASERRADA + ZARCILLOS DE LÁTIGO CEPA
        ctx.save();
        ctx.scale(dir, 1);
        ctx.strokeStyle = '#16a34a';
        ctx.lineWidth = 3;
        for (const s of [-1, 1]) {
          ctx.beginPath();
          ctx.moveTo(0, 0);
          ctx.quadraticCurveTo(-r * 0.9, s * (r * 0.65 + Math.sin(nowT * 24) * 5), -r * 1.75, -s * r * 0.25);
          ctx.stroke();
        }
        ctx.restore();

        ctx.rotate(nowT * 15 * dir);
        ctx.fillStyle = '#22c55e';
        ctx.strokeStyle = '#bbf7d0';
        ctx.lineWidth = 2.4;
        ctx.beginPath();
        ctx.moveTo(-r * 1.32, 0);
        ctx.quadraticCurveTo(-r * 0.3, -r * 0.95, r * 1.32, 0);
        ctx.quadraticCurveTo(-r * 0.3, r * 0.95, -r * 1.32, 0);
        ctx.fill();
        ctx.stroke();
        // Nervadura central y venas laterales de hoja real
        ctx.strokeStyle = '#dcfce7';
        ctx.lineWidth = 1.8;
        ctx.beginPath();
        ctx.moveTo(-r * 1.1, 0);
        ctx.lineTo(r * 1.1, 0);
        [-0.45, 0, 0.45].forEach((vx) => {
          ctx.moveTo(r * vx, 0);
          ctx.lineTo(r * (vx + 0.28), -r * 0.42);
          ctx.moveTo(r * vx, 0);
          ctx.lineTo(r * (vx + 0.28), r * 0.42);
        });
        ctx.stroke();
      } else if (p.kind === 'water') {
        // 💧 CHORRO / OLA DE AGUA REAL CON CRESTA DE ESPUMA Y BURBUJAS
        ctx.scale(dir, 1);
        const wGrad = ctx.createLinearGradient(-r * 1.6, 0, r * 1.3, 0);
        wGrad.addColorStop(0, 'rgba(2, 132, 199, 0.15)');
        wGrad.addColorStop(0.5, 'rgba(14, 165, 233, 0.92)');
        wGrad.addColorStop(1, '#e0f2fe');
        ctx.fillStyle = wGrad;
        ctx.beginPath();
        ctx.moveTo(r * 1.32, 0);
        ctx.quadraticCurveTo(r * 0.4, -r * 1.08, -r * 1.65, -r * 0.45);
        ctx.quadraticCurveTo(-r * 1.0, 0, -r * 1.65, r * 0.45);
        ctx.quadraticCurveTo(r * 0.4, r * 1.08, r * 1.32, 0);
        ctx.fill();

        // Cresta blanca espumosa frontal
        ctx.strokeStyle = '#ffffff';
        ctx.lineWidth = 3.2;
        ctx.beginPath();
        ctx.arc(r * 0.3, 0, r * 0.78, -Math.PI * 0.42, Math.PI * 0.42);
        ctx.stroke();

        // Burbujas y gotas de agua salpicando
        for (let b = 0; b < 4; b++) {
          const bx = -r * (0.2 + b * 0.34);
          const by = Math.sin(nowT * 22 + b * 1.8) * r * 0.42;
          ctx.strokeStyle = '#e0f2fe';
          ctx.lineWidth = 1.6;
          ctx.beginPath();
          ctx.arc(bx, by, r * (0.24 - b * 0.03), 0, Math.PI * 2);
          ctx.stroke();
        }
      } else if (p.kind === 'dragon') {
        // 🐉 COMETA / COLMILLO DRACÓNICO ENVUELTO EN LLAMAS AZULES Y VIOLETAS
        ctx.scale(dir, 1);
        ctx.fillStyle = '#4f46e5';
        ctx.beginPath();
        ctx.moveTo(r * 1.45, 0);
        ctx.quadraticCurveTo(0, -r * 1.25, -r * 1.8, -r * 0.55);
        ctx.lineTo(-r * 1.1, 0);
        ctx.lineTo(-r * 1.8, r * 0.55);
        ctx.quadraticCurveTo(0, r * 1.25, r * 1.45, 0);
        ctx.fill();

        ctx.fillStyle = '#38bdf8';
        ctx.beginPath();
        ctx.moveTo(r * 1.25, 0);
        ctx.lineTo(-r * 0.45, -r * 0.52);
        ctx.lineTo(-r * 0.1, 0);
        ctx.lineTo(-r * 0.45, r * 0.52);
        ctx.closePath();
        ctx.fill();
        ctx.fillStyle = '#ffffff';
        ctx.beginPath();
        ctx.arc(r * 0.45, -r * 0.15, r * 0.22, 0, Math.PI * 2);
        ctx.fill();
      } else if (p.kind === 'shuriken' || p.kind === 'steel') {
        ctx.save();
        ctx.rotate(-nowT * 12 * dir);
        ctx.strokeStyle = hexToRgba('#e0f2fe', 0.72);
        ctx.lineWidth = 2;
        ctx.setLineDash([7, 5]);
        ctx.beginPath();
        ctx.arc(0, 0, r * 1.18, 0, Math.PI * 2);
        ctx.stroke();
        ctx.restore();

        ctx.rotate(nowT * 22 * dir);
        ctx.fillStyle = p.color || '#94a3b8';
        ctx.strokeStyle = '#ffffff';
        ctx.lineWidth = 2.4;
        ctx.beginPath();
        for (let b = 0; b < 4; b++) {
          const a = (b * Math.PI) / 2;
          const aMid = a + Math.PI / 4;
          ctx.lineTo(Math.cos(a) * r * 1.35, Math.sin(a) * r * 1.35);
          ctx.lineTo(Math.cos(aMid) * r * 0.36, Math.sin(aMid) * r * 0.36);
        }
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = '#ffffff';
        ctx.beginPath();
        ctx.arc(0, 0, r * 0.24, 0, Math.PI * 2);
        ctx.fill();
      } else if (p.kind === 'psychic') {
        ctx.save();
        ctx.rotate(nowT * 7.5);
        ctx.strokeStyle = p.color || '#d946ef';
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.ellipse(0, 0, r * 1.25, r * 0.62, 0, 0, Math.PI * 2);
        ctx.stroke();
        ctx.restore();

        ctx.save();
        ctx.rotate(-nowT * 6.5);
        ctx.strokeStyle = '#fde047';
        ctx.lineWidth = 2.4;
        ctx.beginPath();
        ctx.ellipse(0, 0, r * 0.62, r * 1.25, 0, 0, Math.PI * 2);
        ctx.stroke();
        ctx.restore();

        ctx.fillStyle = '#ffffff';
        ctx.beginPath();
        ctx.arc(0, 0, r * (0.45 + Math.sin(nowT * 24) * 0.08), 0, Math.PI * 2);
        ctx.fill();
      } else if (p.kind === 'shadow' || p.kind === 'ghost') {
        // 👻 FUEGO FATUO / BOLA SOMBRA ESPECTRAL CON ESTELAS DE HUMO OSCURO Y OJOS ROJOS
        ctx.save();
        ctx.scale(dir, 1);
        for (let w = -1; w <= 1; w++) {
          ctx.fillStyle = 'rgba(88, 28, 135, 0.72)';
          ctx.beginPath();
          ctx.ellipse(
            -r * (0.85 + Math.abs(w) * 0.3),
            w * r * 0.38 + Math.sin(nowT * 28 + w) * 3,
            r * 0.65,
            r * 0.28,
            0,
            0,
            Math.PI * 2
          );
          ctx.fill();
        }
        ctx.restore();

        ctx.fillStyle = '#1e1b4b';
        ctx.strokeStyle = p.color || '#a855f7';
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.arc(0, 0, r * 0.92, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = '#f43f5e';
        ctx.beginPath();
        ctx.arc(-4.5, -2, 3, 0, Math.PI * 2);
        ctx.arc(4.5, -2, 3, 0, Math.PI * 2);
        ctx.fill();
      } else if (p.kind === 'fireball' || p.kind === 'fire') {
        // 🔥 LLAMARADA / FUEGO REAL: 3 capas de lenguas de fuego ondulantes + brasas y humo cálido
        ctx.scale(dir, 1);
        const f1 = Math.sin(nowT * 48) * r * 0.24;
        const f2 = Math.cos(nowT * 54) * r * 0.22;

        // Humo incandescente posterior
        ctx.fillStyle = 'rgba(124, 45, 18, 0.45)';
        ctx.beginPath();
        ctx.arc(-r * 1.45, f2 * 0.5, r * 0.55, 0, Math.PI * 2);
        ctx.fill();

        // Capa exterior carmesí-roja con lenguas de llama vivas
        ctx.fillStyle = '#dc2626';
        ctx.beginPath();
        ctx.moveTo(r * 1.38, 0);
        ctx.quadraticCurveTo(r * 0.35, -r * 1.25, -r * 1.2, -r * 0.82 + f1);
        ctx.lineTo(-r * 0.78, -r * 0.3);
        ctx.lineTo(-r * 1.95 - f2, -r * 0.12);
        ctx.lineTo(-r * 1.05, r * 0.18);
        ctx.lineTo(-r * 1.72 + f1, r * 0.72);
        ctx.quadraticCurveTo(r * 0.35, r * 1.25, r * 1.38, 0);
        ctx.fill();

        // Capa media naranja brillante
        ctx.fillStyle = '#f97316';
        ctx.beginPath();
        ctx.moveTo(r * 1.18, 0);
        ctx.quadraticCurveTo(r * 0.2, -r * 0.88, -r * 1.15 - f1 * 0.6, -r * 0.42);
        ctx.lineTo(-r * 0.7, 0);
        ctx.lineTo(-r * 1.25 + f2 * 0.6, r * 0.42);
        ctx.quadraticCurveTo(r * 0.2, r * 0.88, r * 1.18, 0);
        ctx.fill();

        // Núcleo amarillo-blanco ardiente + chispas de brasa
        ctx.fillStyle = '#fde047';
        ctx.beginPath();
        ctx.ellipse(r * 0.25, 0, r * 0.68, r * 0.48, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#ffffff';
        ctx.beginPath();
        ctx.arc(r * 0.42, 0, r * 0.28, 0, Math.PI * 2);
        ctx.fill();

        for (let e = 0; e < 3; e++) {
          const ex = -r * (0.9 + ((nowT * 4 + e * 0.33) % 1) * 1.1);
          const ey = Math.sin(nowT * 30 + e * 2.2) * r * 0.55;
          ctx.fillStyle = '#fef08a';
          ctx.beginPath();
          ctx.arc(ex, ey, 2.6, 0, Math.PI * 2);
          ctx.fill();
        }
      } else {
        // 💧/✨ Esfera Aural / Agua a presión con remolinos claros
        ctx.fillStyle = hexToRgba(p.color || '#38bdf8', 0.88);
        ctx.strokeStyle = '#ffffff';
        ctx.lineWidth = 2.4;
        ctx.beginPath();
        ctx.arc(0, 0, r * 0.88, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();

        ctx.rotate(nowT * 14 * dir);
        ctx.strokeStyle = '#e0f2fe';
        ctx.lineWidth = 2.2;
        for (let c = 0; c < 2; c++) {
          ctx.beginPath();
          ctx.arc(0, 0, r * 0.55, c * Math.PI, c * Math.PI + 1.35);
          ctx.stroke();
        }
        ctx.fillStyle = '#ffffff';
        ctx.beginPath();
        ctx.arc(0, 0, r * 0.28, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    }

    // 4. Marcadores por Equipo (Azul vs Rojo)
    for (const f of this.hideTags ? [] : fighters) {
      const topPt = this.projectToScreen(f.x, f.y - f.height * 1.95, 0, width, height);
      const tagCol = f.isLocalPlayer && !this.ffa ? '#fde047' : TEAM_COLORS[f.team] || TEAM_COLORS[1];
      const baseLbl = f.tagLabel || (f.isBoss ? 'JEFE' : f.isCpuTag ? 'CPU' : `J${f.slot + 1}`);
      const label = f.isLocalPlayer && fighters.length > 2 ? `★ ${baseLbl}` : baseLbl;

      ctx.save();
      ctx.font = '900 12px "Segoe UI", system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.lineWidth = 3;
      ctx.strokeStyle = '#050811';
      ctx.strokeText(`${label} ▼`, topPt.x, topPt.y);
      ctx.fillStyle = tagCol;
      ctx.fillText(`${label} ▼`, topPt.x, topPt.y);

      if (f.ultimateUnlocked && !f.ultimateUsed && !f.isFainted) {
        ctx.fillStyle = '#fde047';
        ctx.strokeText('★ ULTIMATE ★', topPt.x, topPt.y - 14);
        ctx.fillText('★ ULTIMATE ★', topPt.x, topPt.y - 14);
      }
      ctx.restore();
    }

    this.impacts = (this.impacts || []).filter((h) => nowT - h.t < 0.22);
    for (const f of fighters) {
      if (f.hitFlash > (f.seenFlash || 0) + 0.3) this.impacts.push({ f, t: nowT, turn: Math.random() * 6 });
      f.seenFlash = f.hitFlash;
    }
    for (const h of this.impacts) {
      const k = (nowT - h.t) / 0.22;
      const at = this.projectToScreen(h.f.x, h.f.centerY, 0.2, width, height);
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      ctx.globalAlpha = 1 - k;
      ctx.strokeStyle = '#fff7d6';
      ctx.lineCap = 'round';
      for (let s = 0; s < 9; s++) {
        const a = h.turn + (s / 9) * Math.PI * 2;
        const from = 12 + k * 42;
        const to = from + (s % 2 ? 16 : 34) * (1 - k);
        ctx.lineWidth = 5 * (1 - k) + 1;
        ctx.beginPath();
        ctx.moveTo(at.x + Math.cos(a) * from, at.y + Math.sin(a) * from);
        ctx.lineTo(at.x + Math.cos(a) * to, at.y + Math.sin(a) * to);
        ctx.stroke();
      }
      ctx.restore();
    }

    // 5. Números de daño compactos y discretos (sin invadir la pelea)
    for (const ft of this.floatingTexts) {
      const pt = this.projectToScreen(ft.x, ft.y, 0.25, width, height);
      const alpha = Math.min(0.92, (ft.life / ft.maxLife) * 1.45);
      ctx.save();
      ctx.globalAlpha = alpha;
      ctx.font = `800 ${Math.max(11, Math.round(16 * ft.scale))}px "Segoe UI", system-ui, sans-serif`;
      ctx.textAlign = 'center';
      ctx.lineWidth = 2.8;
      ctx.strokeStyle = 'rgba(5, 8, 17, 0.9)';
      ctx.strokeText(ft.text, pt.x, pt.y);
      ctx.fillStyle = ft.color;
      ctx.fillText(ft.text, pt.x, pt.y);
      ctx.restore();
    }

    // 6. Cinemática de presentación previa al combate
    if (introFighter && !activeCutscene) {
      const zOff = ((introFighter.slot % 3) - 1) * 0.08 + (introFighter.team === 0 ? 0.03 : -0.03);
      const pt = this.projectToScreen(introFighter.x, introFighter.y, zOff, width, height);
      const col = introFighter.data.color || '#38bdf8';

      ctx.save();
      const beam = ctx.createLinearGradient(pt.x - 68, 0, pt.x + 68, 0);
      beam.addColorStop(0, hexToRgba(col, 0));
      beam.addColorStop(0.5, hexToRgba(col, 0.28));
      beam.addColorStop(1, hexToRgba(col, 0));
      ctx.fillStyle = beam;
      ctx.fillRect(pt.x - 68, 0, 136, pt.y + 12);

      // Cartel estilo DBZ / Liga Pokémon presentando al Pokémon
      const boxW = 240;
      const boxH = 44;
      const bx = Math.max(20, Math.min(width - boxW - 20, pt.x - boxW * 0.5));
      const by = Math.min(height - 95, pt.y + 14);
      ctx.fillStyle = 'rgba(5, 9, 20, 0.88)';
      ctx.strokeStyle = col;
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.roundRect(bx, by, boxW, boxH, 10);
      ctx.fill();
      ctx.stroke();

      ctx.textAlign = 'center';
      ctx.font = '900 11px "Segoe UI", system-ui, sans-serif';
      ctx.fillStyle = '#fde047';
      ctx.fillText(introFighter.tagLabel || `J${introFighter.slot + 1}`, bx + boxW * 0.5, by + 16);

      ctx.font = 'italic 900 16px "Segoe UI", system-ui, sans-serif';
      ctx.fillStyle = '#ffffff';
      ctx.fillText(
        `${introFighter.name.toUpperCase()} • ${introFighter.data.typeLabel}`,
        bx + boxW * 0.5,
        by + 35
      );
      ctx.restore();
    }

    // 7. Micro-cinemáticas con pausa breve:
    //    - 'ultReady' (~0.42s): El Pokémon se llena de poder elemental al desbloquear su Ultimate
    //    - 'ultHit'   (~0.78s): El Pokémon en Primer Plano desatando todo su poder al embocar la Ultimate
    if (activeCutscene) {
      this.renderCutscene2D(ctx, width, height, activeCutscene, fighterNodes);
    }
  }

  renderCutscene2D(ctx, width, height, cs, fighterNodes = []) {
    const prog = Math.max(0, Math.min(1, 1 - cs.timer / Math.max(0.01, cs.maxTimer)));
    const nowT = performance.now() / 1000;

    if (cs.kind === 'transform' && cs.fighter) {
      // Cinemática en Primer Plano 3D para MEGA EVOLUCIÓN, PRIMIGENIA, GIGAMAX y DINAMAX
      const f = cs.fighter;
      const tKind = cs.transformKind || f.transformedMode || 'mega';
      const isColossal = tKind === 'gigamax' || tKind === 'dynamax';
      const zOff = ((f.slot % 3) - 1) * 0.08 + (f.team === 0 ? 0.03 : -0.03);
      const footPt = this.projectToScreen(f.x, f.y, zOff, width, height);
      const topPt = this.projectToScreen(f.x, f.y - (f.transformSpec?.bodyScale ? f.data.height : f.height) * 2.85 * (f.visualScaleMult || 1.2), zOff, width, height);
      const dh = Math.max(76, Math.abs(footPt.y - topPt.y));
      const cx = footPt.x;
      const cy = footPt.y - dh * 0.48;
      const env = prog < 0.14 ? prog / 0.14 : prog > 0.85 ? (1 - prog) / 0.15 : 1;

      const hdFormImg = this.getHdSprite(f.data, f.isShiny, cs.spec?.pokeApiId || f.transformSpec?.pokeApiId || null);

      ctx.save();
      const vigCol = isColossal ? '#e11d48' : '#ec4899';
      const vig = ctx.createRadialGradient(cx, cy, 40, cx, cy, 520);
      vig.addColorStop(0, 'rgba(0,0,0,0)');
      vig.addColorStop(0.5, hexToRgba(vigCol, 0.25 * env));
      vig.addColorStop(1, `rgba(4, 6, 18, ${0.7 * env})`);
      ctx.fillStyle = vig;
      ctx.fillRect(0, 0, width, height);

      if (hdFormImg && prog > 0.22) {
        const tFilter = f.getVisualFilter ? f.getVisualFilter() : f.altSkinMeta?.filter || 'none';
        ctx.save();
        ctx.globalAlpha = env * 0.38;
        if (tFilter && tFilter !== 'none') {
          ctx.filter = tFilter;
        }
        const artS = 255 + prog * 35;
        ctx.drawImage(hdFormImg, cx - artS * 0.5, cy - artS * 0.55, artS, artS);
        ctx.filter = 'none';
        ctx.restore();
      }

      ctx.globalCompositeOperation = 'lighter';
      if (!isColossal) {
        const cocoonAlpha = prog < 0.58 ? env : env * Math.max(0, 1 - (prog - 0.58) / 0.28);
        for (let r = 0; r < 10; r++) {
          const ang = (r / 10) * Math.PI * 2 + nowT * 4;
          const hue = tKind === 'primal' ? (r % 2 === 0 ? 18 : 200) : (r * 36 + nowT * 200) % 360;
          ctx.strokeStyle = `hsla(${hue}, 95%, 68%, ${0.75 * env})`;
          ctx.lineWidth = 5;
          ctx.beginPath();
          ctx.moveTo(cx, cy);
          ctx.lineTo(cx + Math.cos(ang) * (95 + prog * 180), cy + Math.sin(ang) * (95 + prog * 180));
          ctx.stroke();
        }
        if (cocoonAlpha > 0.05) {
          const cGrad = ctx.createRadialGradient(cx, cy, 8, cx, cy, dh * 0.72);
          cGrad.addColorStop(0, `rgba(255,255,255,${0.9 * cocoonAlpha})`);
          cGrad.addColorStop(0.5, `rgba(244,114,182,${0.65 * cocoonAlpha})`);
          cGrad.addColorStop(1, 'rgba(56,189,248,0)');
          ctx.fillStyle = cGrad;
          ctx.beginPath();
          ctx.arc(cx, cy, dh * 0.72, 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.save();
        ctx.translate(cx, cy - dh * 0.65);
        ctx.scale(0.9 + Math.sin(prog * Math.PI) * 0.35, 0.9 + Math.sin(prog * Math.PI) * 0.35);
        for (let s = -1; s <= 1; s += 2) {
          ctx.strokeStyle = s > 0 ? '#38bdf8' : '#f472b6';
          ctx.lineWidth = 4;
          ctx.beginPath();
          for (let y = -28; y <= 28; y += 4) {
            const x = Math.sin(y * 0.14 + nowT * 10) * 16 * s;
            if (y === -28) ctx.moveTo(x, y);
            else ctx.lineTo(x, y);
          }
          ctx.stroke();
        }
        ctx.restore();
      } else {
        const beamGrad = ctx.createLinearGradient(cx - 95, 0, cx + 95, 0);
        beamGrad.addColorStop(0, 'rgba(225, 29, 72, 0)');
        beamGrad.addColorStop(0.5, `rgba(244, 63, 94, ${0.72 * env})`);
        beamGrad.addColorStop(1, 'rgba(225, 29, 72, 0)');
        ctx.fillStyle = beamGrad;
        ctx.fillRect(cx - 95, 0, 190, footPt.y + 18);

        for (let c = 0; c < 3; c++) {
          const ca = nowT * 5 + (c * Math.PI * 2) / 3;
          const clX = cx + Math.cos(ca) * 58;
          const clY = cy - dh * 0.64 + Math.sin(ca) * 12;
          ctx.fillStyle = `rgba(244, 63, 94, ${0.9 * env})`;
          ctx.beginPath();
          ctx.ellipse(clX, clY, 26, 10, 0, 0, Math.PI * 2);
          ctx.fill();
        }
      }
      ctx.restore();

      const headerLabel =
        (cs.spec || MEGA_FORMS_BY_ID[f.data.id])?.banner ||
        (tKind === 'primal'
          ? '🌋 ¡REGRESIÓN PRIMIGENIA ACTIVADA!'
          : tKind === 'gigamax'
            ? '🌩️ ¡FORMA GIGAMAX ACTIVADA!'
            : tKind === 'dynamax'
              ? '🌩️ ¡FENÓMENO DINAMAX ACTIVADO!'
              : '🧬 ¡MEGA EVOLUCIÓN ACTIVADA!');

      ctx.save();
      ctx.globalAlpha = env;
      const boxW = 368;
      const boxH = 56;
      const bx = Math.max(20, Math.min(width - boxW - 20, cx - boxW * 0.5));
      const by = Math.min(height - 92, footPt.y + 14);
      ctx.fillStyle = 'rgba(5, 9, 20, 0.92)';
      ctx.strokeStyle = isColossal ? '#f43f5e' : '#fde047';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.roundRect(bx, by, boxW, boxH, 12);
      ctx.fill();
      ctx.stroke();

      const tNode = fighterNodes[f.slot];
      if (tNode) {
        this.drawFormCutInBadge(ctx, f, tNode, bx + 30, by + boxH * 0.5, 22, 'attack2', nowT);
      }

      ctx.textAlign = 'center';
      ctx.font = '900 12px "Segoe UI", system-ui, sans-serif';
      ctx.fillStyle = isColossal ? '#fda4af' : '#fde047';
      ctx.fillText(headerLabel, bx + boxW * 0.5 + 14, by + 19);

      ctx.font = 'italic 900 18px "Segoe UI", system-ui, sans-serif';
      ctx.fillStyle = '#ffffff';
      ctx.fillText(f.name.toUpperCase(), bx + boxW * 0.5 + 14, by + 42);
      ctx.restore();
      return;
    }

    if (cs.kind === 'ultReady' && cs.fighter) {
      const f = cs.fighter;
      const zOff = ((f.slot % 3) - 1) * 0.08 + (f.team === 0 ? 0.03 : -0.03);
      const footPt = this.projectToScreen(f.x, f.y, zOff, width, height);
      const topPt = this.projectToScreen(f.x, f.y - f.height * 2.85, zOff, width, height);
      const dh = Math.max(54, Math.abs(footPt.y - topPt.y));
      const cx = footPt.x;
      const cy = footPt.y - dh * 0.42;
      const env = prog < 0.2 ? prog / 0.2 : prog > 0.82 ? (1 - prog) / 0.18 : 1;

      ctx.save();
      // Viñeta focalizada dejando un reflector luminoso sobre el Pokémon que despierta su Ultimate
      const vig = ctx.createRadialGradient(cx, cy, 45, cx, cy, 440);
      vig.addColorStop(0, 'rgba(0, 0, 0, 0)');
      vig.addColorStop(0.45, hexToRgba(f.data.color, 0.14 * env));
      vig.addColorStop(1, `rgba(3, 6, 16, ${0.46 * env})`);
      ctx.fillStyle = vig;
      ctx.fillRect(0, 0, width, height);

      ctx.globalCompositeOperation = 'lighter';
      // Pilar / vórtice elemental convergente hacia el cuerpo del Pokémon
      const inRad = 135 * (1 - prog * 0.72);
      ctx.strokeStyle = hexToRgba(f.data.color, 0.88 * env);
      ctx.lineWidth = 4 * env;
      ctx.beginPath();
      ctx.arc(cx, cy, Math.max(16, inRad), 0, Math.PI * 2);
      ctx.stroke();

      ctx.strokeStyle = hexToRgba('#fde047', 0.9 * env);
      ctx.lineWidth = 2.5 * env;
      ctx.beginPath();
      ctx.arc(cx, cy, 24 + prog * 78, 0, Math.PI * 2);
      ctx.stroke();

      // 14 partículas del elemento del Pokémon absorbiéndose hacia su núcleo
      for (let i = 0; i < 14; i++) {
        const ang = (i / 14) * Math.PI * 2 + prog * 3.4;
        const dist = (1 - prog) * (115 + (i % 3) * 24) + 14;
        const mx = cx + Math.cos(ang) * dist;
        const my = cy + Math.sin(ang) * dist * 0.82;
        ctx.globalAlpha = env * 0.95;
        this.drawElementalMote(ctx, f.data.type, mx, my, 8.5, i % 2 === 0 ? f.data.color : '#fde047', ang);
      }

      // Resplandor nuclear sobre el Pokémon
      const core = ctx.createRadialGradient(cx, cy, 4, cx, cy, 78);
      core.addColorStop(0, `rgba(255, 255, 255, ${0.72 * env})`);
      core.addColorStop(0.45, hexToRgba(f.data.color, 0.55 * env));
      core.addColorStop(1, hexToRgba(f.data.color, 0));
      ctx.fillStyle = core;
      ctx.beginPath();
      ctx.arc(cx, cy, 78, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();

      // Etiqueta compacta sobre el Pokémon sin tapar la arena
      ctx.save();
      ctx.globalAlpha = env;
      ctx.font = 'italic 900 16px "Segoe UI", system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.lineWidth = 4;
      ctx.strokeStyle = '#050811';
      const txt = `⚡ ¡${f.name.toUpperCase()} LLENO DE PODER! ⚡`;
      ctx.strokeText(txt, cx, cy - dh * 0.65 - 10);
      ctx.fillStyle = '#fde047';
      ctx.fillText(txt, cx, cy - dh * 0.65 - 10);
      ctx.restore();
      return;
    }

    if (cs.kind === 'battleEvo' && cs.fighter) {
      // Evolución en Combate (+1 Fase Evolutiva para Pokémon Básicos) directamente sobre su sprite en el estadio
      const f = cs.fighter;
      const zOff = ((f.slot % 3) - 1) * 0.08 + (f.team === 0 ? 0.03 : -0.03);
      const footPt = this.projectToScreen(f.x, f.y, zOff, width, height);
      const topPt = this.projectToScreen(f.x, f.y - f.height * 2.85, zOff, width, height);
      const dh = Math.max(68, Math.abs(footPt.y - topPt.y));
      const cx = footPt.x;
      const cy = footPt.y - dh * 0.45;
      const env = prog < 0.12 ? prog / 0.12 : prog > 0.85 ? (1 - prog) / 0.15 : 1;

      ctx.save();
      const vig = ctx.createRadialGradient(cx, cy, 45, cx, cy, 520);
      vig.addColorStop(0, 'rgba(0, 0, 0, 0)');
      vig.addColorStop(0.55, `rgba(14, 165, 233, ${0.18 * env})`);
      vig.addColorStop(1, `rgba(4, 8, 20, ${0.52 * env})`);
      ctx.fillStyle = vig;
      ctx.fillRect(0, 0, width, height);

      // Resplandor evolutivo clásico estilo GBA/Nintendo envolviendo al sprite real
      const flashCurve = prog < 0.55 ? Math.sin((prog / 0.55) * Math.PI * 0.5) : Math.max(0, 1 - (prog - 0.55) / 0.35);
      if (flashCurve > 0.04) {
        const evoGlow = ctx.createRadialGradient(cx, cy, 6, cx, cy, dh * 0.85);
        evoGlow.addColorStop(0, `rgba(255, 255, 255, ${0.92 * flashCurve * env})`);
        evoGlow.addColorStop(0.45, `rgba(125, 211, 252, ${0.68 * flashCurve * env})`);
        evoGlow.addColorStop(1, 'rgba(56, 189, 248, 0)');
        ctx.fillStyle = evoGlow;
        ctx.beginPath();
        ctx.arc(cx, cy, dh * 0.85, 0, Math.PI * 2);
        ctx.fill();
      }

      // Anillos ascendentes de energía evolutiva alrededor del cuerpo
      for (let r = 0; r < 4; r++) {
        const rPhase = (prog * 2.2 + r * 0.25) % 1;
        const ry = footPt.y - 6 - rPhase * dh * 0.92;
        const rx = (dwOr(dh) * 0.48) * (1 - rPhase * 0.28);
        ctx.strokeStyle = r % 2 === 0 ? `rgba(254, 240, 138, ${(1 - rPhase) * 0.9 * env})` : `rgba(56, 189, 248, ${(1 - rPhase) * 0.9 * env})`;
        ctx.lineWidth = 3.2;
        ctx.beginPath();
        ctx.ellipse(cx, ry, rx, rx * 0.28, 0, 0, Math.PI * 2);
        ctx.stroke();
      }
      function dwOr(v) {
        return Math.max(64, v);
      }

      // 12 esferas de luz evolutiva elevándose desde la base
      for (let i = 0; i < 12; i++) {
        const ang = (i / 12) * Math.PI * 2 + prog * 5.2;
        const rad = (prog < 0.5 ? (1 - prog * 1.4) * 95 + 18 : (prog - 0.5) * 190 + 18);
        const mx = cx + Math.cos(ang) * rad;
        const my = cy + Math.sin(ang) * rad * 0.72;
        ctx.fillStyle = i % 2 === 0 ? '#ffffff' : '#fde047';
        ctx.globalAlpha = env * 0.9;
        ctx.beginPath();
        ctx.arc(mx, my, 4.5, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();

      // Cartel limpio bajo el Pokémon indicando el salto de Fase Básica a Fase 1
      ctx.save();
      ctx.globalAlpha = env;
      const boxW = 350;
      const boxH = 54;
      const bx = Math.max(20, Math.min(width - boxW - 20, cx - boxW * 0.5));
      const by = Math.min(height - 92, footPt.y + 14);
      ctx.fillStyle = 'rgba(5, 9, 20, 0.92)';
      ctx.strokeStyle = '#38bdf8';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.roundRect(bx, by, boxW, boxH, 12);
      ctx.fill();
      ctx.stroke();

      ctx.textAlign = 'center';
      ctx.font = '900 12px "Segoe UI", system-ui, sans-serif';
      ctx.fillStyle = '#7dd3fc';
      ctx.fillText('🧬 ¡EVOLUCIÓN EN COMBATE (+1 FASE)!', bx + boxW * 0.5, by + 18);

      ctx.font = 'italic 900 17px "Segoe UI", system-ui, sans-serif';
      ctx.fillStyle = '#fde047';
      ctx.fillText(
        `${(cs.prevName || '').toUpperCase()}  ➜  ${(cs.newName || f.name).toUpperCase()}`,
        bx + boxW * 0.5,
        by + 41
      );
      ctx.restore();
      return;
    }

    if (cs.kind === 'ultHit' && cs.attacker) {
      // ULTIMATE 100% GRÁFICA Y LEGIBLE EN EL ESTADIO:
      // Sin pantalla negra ni duplicados gigantes — el Pokémon ejecuta el ataque directamente desde su sprite original en la arena.
      const atk = cs.attacker;
      const def = cs.defender;
      const dir = cs.dir || atk.facing || 1;
      const col = atk.data.color || '#f97316';
      const lineId = atk.data.lineId || atk.data.id;
      const effType = atk.data.isDelta ? atk.data.type : atk.data.type || 'normal';
      const isMelee =
        cs.isMelee !== undefined
          ? cs.isMelee
          : atk.data.moves?.ultimate?.style === 'melee' ||
            ['machamp', 'blaziken', 'scizor', 'garchomp', 'metagross', 'groudon', 'rayquaza'].includes(lineId);
      const moveName = (atk.data.moves?.ultimate?.name || 'ULTIMATE').toUpperCase();

      const fadeIn = Math.min(1, prog / 0.08);
      const fadeOut = prog > 0.9 ? Math.max(0, (1 - prog) / 0.1) : 1;
      const alpha = fadeIn * fadeOut;

      const zAtk = ((atk.slot % 3) - 1) * 0.08 + (atk.team === 0 ? 0.03 : -0.03);
      const zDef = def ? ((def.slot % 3) - 1) * 0.08 + (def.team === 0 ? 0.03 : -0.03) : zAtk;

      const atkFoot = this.projectToScreen(atk.x, atk.y, zAtk, width, height);
      const atkCenter = this.projectToScreen(atk.x, atk.centerY, zAtk, width, height);
      const atkMuzzle = this.projectToScreen(
        atk.x + (atk.facing || dir) * (atk.width * 0.56),
        atk.y - (atk.data.muzzleY || atk.height * 0.58),
        zAtk,
        width,
        height
      );

      const defFoot = def
        ? this.projectToScreen(def.x, def.y, zDef, width, height)
        : { x: atkFoot.x + dir * 240, y: atkFoot.y };
      const defCenter = def
        ? this.projectToScreen(def.x, def.centerY, zDef, width, height)
        : { x: atkCenter.x + dir * 240, y: atkCenter.y };

      const chargePhase = prog < 0.22;
      const chargeFrac = chargePhase ? prog / 0.22 : 1;
      const fireProg = chargePhase ? 0 : Math.min(1, (prog - 0.22) / 0.62);

      ctx.save();
      ctx.globalAlpha = alpha;

      // 1. Viñeta periférica transparente en el centro para que el estadio 3D y ambos sprites originales se vean con nitidez total
      const midScreenX = (atkCenter.x + defCenter.x) * 0.5;
      const midScreenY = (atkCenter.y + defCenter.y) * 0.5;
      const vig = ctx.createRadialGradient(midScreenX, midScreenY, Math.min(width, height) * 0.34, midScreenX, midScreenY, width * 0.78);
      vig.addColorStop(0, 'rgba(0, 0, 0, 0)');
      vig.addColorStop(0.65, 'rgba(4, 8, 20, 0.14)');
      vig.addColorStop(1, 'rgba(3, 6, 16, 0.44)');
      ctx.fillStyle = vig;
      ctx.fillRect(0, 0, width, height);

      // 2. Anillo elemental en el suelo bajo el sprite original del atacante (sin tapar su cuerpo)
      ctx.save();
      ctx.translate(atkFoot.x, atkFoot.y - 3);
      ctx.scale(1, 0.3);
      ctx.rotate(nowT * 5 * dir);
      ctx.strokeStyle = '#fde047';
      ctx.lineWidth = 3.5;
      ctx.setLineDash([14, 8]);
      ctx.beginPath();
      ctx.arc(0, 0, 56 + chargeFrac * 16, 0, Math.PI * 2);
      ctx.stroke();
      ctx.strokeStyle = col;
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.arc(0, 0, 40 + chargeFrac * 10, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();

      // Durante los primeros 0.22s el sprite original concentra energía elemental visible en sus manos/boca
      if (chargePhase) {
        const focusPt = isMelee ? atkCenter : atkMuzzle;
        for (let i = 0; i < 10; i++) {
          const ang = (i / 10) * Math.PI * 2 + prog * 8;
          const dist = (1 - chargeFrac) * 76 + 10;
          const mx = focusPt.x + Math.cos(ang) * dist;
          const my = focusPt.y + Math.sin(ang) * dist * 0.8;
          this.drawElementalMote(ctx, effType, mx, my, 7.5, i % 2 === 0 ? '#fde047' : col, ang);
        }
        ctx.strokeStyle = '#fde047';
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.arc(focusPt.x, focusPt.y, Math.max(8, 54 * (1 - chargeFrac * 0.7)), 0, Math.PI * 2);
        ctx.stroke();
      }

      // 3. EJECUCIÓN GRÁFICA Y EXPLÍCITA DEL ATAQUE DESDE EL SPRITE ORIGINAL HASTA EL RIVAL
      if (!chargePhase) {
        const sx = atkMuzzle.x;
        const sy = atkMuzzle.y;
        const tx = defCenter.x;
        const ty = defCenter.y;
        const dx = tx - sx;
        const dy = ty - sy;
        const angToDef = Math.atan2(dy, dx);
        const reach = Math.min(1, fireProg * 2.3);
        const curX = sx + dx * reach;
        const curY = sy + dy * reach;

        const useCustomDelta = Boolean(atk.data.isDelta);

        if ((!useCustomDelta && lineId === 'charizard') || (!isMelee && effType === 'fire')) {
          // 🔥 CHORRO DE FUEGO REAL DESDE LA BOCA DEL POKÉMON + 3 COLUMNAS VOLCÁNICAS DE FUEGO BAJO EL RIVAL
          const tongues = 18;
          for (let i = 0; i <= tongues; i++) {
            const f = (i / tongues) * reach;
            const px = sx + dx * f;
            const py = sy + dy * f + Math.sin(f * 13 - nowT * 28) * (6 + f * 14);
            const rOuter = 12 + f * 36;
            ctx.fillStyle = i % 3 === 0 ? '#b91c1c' : '#dc2626';
            ctx.beginPath();
            ctx.arc(px, py, rOuter, 0, Math.PI * 2);
            ctx.fill();
          }
          for (let i = 0; i <= tongues; i++) {
            const f = (i / tongues) * reach;
            const px = sx + dx * f;
            const py = sy + dy * f + Math.sin(f * 13 - nowT * 28) * (4 + f * 9);
            const rMid = 8 + f * 24;
            ctx.fillStyle = '#f97316';
            ctx.beginPath();
            ctx.arc(px, py, rMid, 0, Math.PI * 2);
            ctx.fill();
            ctx.fillStyle = '#fef08a';
            ctx.beginPath();
            ctx.arc(px, py, rMid * 0.48, 0, Math.PI * 2);
            ctx.fill();
          }

          if (reach >= 0.85) {
            const pilProg = Math.min(1, (fireProg - 0.3) * 1.8);
            [-46, 0, 46].forEach((ox, idx) => {
              const pH = (idx === 1 ? 185 : 135) * Math.max(0.15, pilProg);
              const pW = idx === 1 ? 34 : 24;
              const bx = defFoot.x + ox;
              const by = defFoot.y + 4;
              const sway = Math.sin(nowT * 26 + idx * 2) * 10;

              ctx.fillStyle = '#dc2626';
              ctx.beginPath();
              ctx.moveTo(bx - pW, by);
              ctx.quadraticCurveTo(bx - pW * 0.8 + sway, by - pH * 0.55, bx + sway * 1.2, by - pH);
              ctx.quadraticCurveTo(bx + pW * 0.8 + sway, by - pH * 0.55, bx + pW, by);
              ctx.closePath();
              ctx.fill();

              ctx.fillStyle = '#f97316';
              ctx.beginPath();
              ctx.moveTo(bx - pW * 0.65, by);
              ctx.quadraticCurveTo(bx + sway * 0.7, by - pH * 0.5, bx + sway, by - pH * 0.82);
              ctx.quadraticCurveTo(bx + pW * 0.5 + sway * 0.7, by - pH * 0.5, bx + pW * 0.65, by);
              ctx.closePath();
              ctx.fill();

              ctx.fillStyle = '#fef08a';
              ctx.beginPath();
              ctx.ellipse(bx, by - pH * 0.25, pW * 0.36, pH * 0.26, 0, 0, Math.PI * 2);
              ctx.fill();
            });
          }
        } else if ((!useCustomDelta && lineId === 'blaziken') || (isMelee && effType === 'fire')) {
          // 🔥 PATADAS ÍGNEAS Y RUEDA DE LLAMAS ENVOLVIENDO AL SPRITE ORIGINAL EN PLENO ASALTO
          for (let k = 0; k < 3; k++) {
            const rot = nowT * 16 * dir + k * 2.1;
            ctx.save();
            ctx.translate(tx, ty);
            ctx.rotate(rot);
            ctx.strokeStyle = '#dc2626';
            ctx.lineWidth = 18;
            ctx.lineCap = 'round';
            ctx.beginPath();
            ctx.arc(0, 0, 58 + k * 12, -0.3, Math.PI * 0.85);
            ctx.stroke();
            ctx.strokeStyle = '#f97316';
            ctx.lineWidth = 11;
            ctx.stroke();
            ctx.strokeStyle = '#fef08a';
            ctx.lineWidth = 4.5;
            ctx.stroke();
            ctx.restore();
          }
          for (let e = 0; e < 10; e++) {
            const ea = (e / 10) * Math.PI * 2 + nowT * 9;
            const er = 30 + ((nowT * 140 + e * 19) % 68);
            this.drawElementalMote(ctx, 'fire', tx + Math.cos(ea) * er, ty + Math.sin(ea) * er, 10, '#f97316', ea);
          }
        } else if (!useCustomDelta && lineId === 'greninja') {
          // 💧 SHURIKEN DE AGUA GIGANTE NÍTIDO DE 4 ASPAS LANZADO DESDE EL SPRITE ORIGINAL
          const shProg = Math.min(1, fireProg * 1.65);
          const shX = sx + dx * shProg;
          const shY = sy + dy * shProg;
          const drawCrispWaterShuriken = (cx, cy, rad, rot) => {
            ctx.save();
            ctx.translate(cx, cy);
            ctx.rotate(rot);
            ctx.fillStyle = 'rgba(2, 132, 199, 0.92)';
            ctx.strokeStyle = '#e0f2fe';
            ctx.lineWidth = 3.5;
            ctx.beginPath();
            for (let b = 0; b < 4; b++) {
              const a = (b * Math.PI) / 2;
              const aMid = a + Math.PI / 4;
              if (b === 0) ctx.moveTo(Math.cos(a) * rad, Math.sin(a) * rad);
              else ctx.lineTo(Math.cos(a) * rad, Math.sin(a) * rad);
              ctx.lineTo(Math.cos(aMid) * rad * 0.28, Math.sin(aMid) * rad * 0.28);
            }
            ctx.closePath();
            ctx.fill();
            ctx.stroke();

            ctx.fillStyle = '#38bdf8';
            ctx.beginPath();
            for (let b = 0; b < 4; b++) {
              const a = (b * Math.PI) / 2;
              const aMid = a + Math.PI / 4;
              if (b === 0) ctx.moveTo(Math.cos(a) * rad * 0.72, Math.sin(a) * rad * 0.72);
              else ctx.lineTo(Math.cos(a) * rad * 0.72, Math.sin(a) * rad * 0.72);
              ctx.lineTo(Math.cos(aMid) * rad * 0.18, Math.sin(aMid) * rad * 0.18);
            }
            ctx.closePath();
            ctx.fill();

            ctx.fillStyle = '#ffffff';
            ctx.beginPath();
            ctx.arc(0, 0, rad * 0.16, 0, Math.PI * 2);
            ctx.fill();
            ctx.restore();
          };
          // Estela de agua cortante detrás del shuriken
          ctx.strokeStyle = 'rgba(56, 189, 248, 0.65)';
          ctx.lineWidth = 14;
          ctx.lineCap = 'round';
          ctx.beginPath();
          ctx.moveTo(sx, sy);
          ctx.lineTo(shX, shY);
          ctx.stroke();

          drawCrispWaterShuriken(shX, shY, 74, nowT * 24 * dir);
          if (shProg >= 0.85) {
            for (const ang of [-0.65, 0.65]) {
              ctx.save();
              ctx.translate(tx, ty);
              ctx.rotate(ang);
              ctx.strokeStyle = '#e0f2fe';
              ctx.lineWidth = 6;
              ctx.beginPath();
              ctx.moveTo(-88, 0);
              ctx.lineTo(88, 0);
              ctx.stroke();
              ctx.restore();
            }
          }
        } else if ((!useCustomDelta && (lineId === 'blastoise' || lineId === 'kyogre')) || effType === 'water') {
          // 💧 HIDROCAÑÓN A PRESIÓN Y OLA DE MAREA CON ESPUMA BLANCA Y GOTAS DE AGUA
          for (const streamSign of [-1, 1]) {
            const offY = lineId === 'blastoise' ? streamSign * 11 : streamSign * 6;
            ctx.lineCap = 'round';
            ctx.strokeStyle = '#0369a1';
            ctx.lineWidth = 26;
            ctx.beginPath();
            for (let s = 0; s <= 16; s++) {
              const f = s / 16;
              const wx = sx + (curX - sx) * f;
              const wy = sy + offY + (curY - (sy + offY)) * f + Math.sin(f * 9 - nowT * 24) * 9 * streamSign;
              if (s === 0) ctx.moveTo(wx, wy);
              else ctx.lineTo(wx, wy);
            }
            ctx.stroke();

            ctx.strokeStyle = '#38bdf8';
            ctx.lineWidth = 15;
            ctx.stroke();

            ctx.strokeStyle = '#e0f2fe';
            ctx.lineWidth = 6;
            ctx.stroke();
          }

          if (reach >= 0.85) {
            // Cresta de ola y salpicaduras de agua real al impactar al rival
            const splashR = 46 + Math.sin(fireProg * Math.PI) * 32;
            ctx.fillStyle = 'rgba(14, 165, 233, 0.45)';
            ctx.strokeStyle = '#e0f2fe';
            ctx.lineWidth = 5;
            ctx.beginPath();
            ctx.arc(tx, ty, splashR, 0, Math.PI * 2);
            ctx.fill();
            ctx.stroke();

            for (let d = 0; d < 12; d++) {
              const da = (d / 12) * Math.PI * 2 + nowT * 5;
              const dr = splashR + ((nowT * 150 + d * 17) % 45);
              const wx = tx + Math.cos(da) * dr;
              const wy = ty + Math.sin(da) * dr * 0.75;
              ctx.fillStyle = d % 2 === 0 ? '#e0f2fe' : '#38bdf8';
              ctx.beginPath();
              ctx.arc(wx, wy, 5.5, 0, Math.PI * 2);
              ctx.fill();
            }
          }
        } else if ((!useCustomDelta && (lineId === 'venusaur' || lineId === 'sceptile')) || effType === 'grass') {
          // 🌿 RAYO SOLAR NÍTIDO + LIANAS CON HOJAS Y ESPINAS EMERGIENDO DEL SUELO ALREDEDOR DEL RIVAL
          ctx.lineCap = 'round';
          ctx.strokeStyle = '#15803d';
          ctx.lineWidth = 34;
          ctx.beginPath();
          ctx.moveTo(sx, sy);
          ctx.lineTo(curX, curY);
          ctx.stroke();

          ctx.strokeStyle = '#4ade80';
          ctx.lineWidth = 22;
          ctx.stroke();

          ctx.strokeStyle = '#fef08a';
          ctx.lineWidth = 10;
          ctx.stroke();

          // Hojas giratorias viajando por el rayo solar
          for (let l = 0; l < 8; l++) {
            const lf = ((l / 8 + nowT * 2.4) % 1) * reach;
            const lx = sx + dx * lf;
            const ly = sy + dy * lf + Math.sin(lf * 14 + nowT * 20 + l) * 18;
            this.drawElementalMote(ctx, 'grass', lx, ly, 10, '#22c55e', nowT * 12 + l);
          }

          if (reach >= 0.75) {
            const vGrow = Math.min(1, (fireProg - 0.2) * 1.9);
            [-48, -18, 18, 48].forEach((vxOff, idx) => {
              const baseVx = defFoot.x + vxOff;
              const baseVy = defFoot.y + 6;
              const topVy = baseVy - (125 + (idx % 2) * 28) * vGrow;
              const curveX = tx + (idx < 2 ? 26 : -26);
              ctx.strokeStyle = idx % 2 === 0 ? '#15803d' : '#22c55e';
              ctx.lineWidth = 8;
              ctx.lineCap = 'round';
              ctx.beginPath();
              ctx.moveTo(baseVx, baseVy);
              ctx.quadraticCurveTo(curveX, (baseVy + topVy) * 0.5, tx + (idx - 1.5) * 18, topVy);
              ctx.stroke();

              // Hojas brotando de cada liana
              ctx.fillStyle = '#86efac';
              ctx.beginPath();
              ctx.ellipse(
                (baseVx + curveX) * 0.5,
                (baseVy + topVy) * 0.55,
                10,
                5,
                idx % 2 === 0 ? 0.5 : -0.5,
                0,
                Math.PI * 2
              );
              ctx.fill();
            });
          }
        } else if ((!useCustomDelta && (lineId === 'pikachu' || lineId === 'rotom')) || effType === 'electric') {
          // ⚡ RELÁMPAGO DIRECTO DESDE EL POKÉMON + 3 TRUENOS CELESTES CAYENDO DEL CIELO SOBRE EL RIVAL
          const drawCrispBolt = (x1, y1, x2, y2, segs, wOuter, seed) => {
            const pts = [];
            for (let s = 0; s <= segs; s++) {
              const f = s / segs;
              const j = s === 0 || s === segs ? 0 : Math.sin(nowT * 62 + s * 2.7 + seed) * 18;
              const perpX = -Math.sin(Math.atan2(y2 - y1, x2 - x1)) * j;
              const perpY = Math.cos(Math.atan2(y2 - y1, x2 - x1)) * j;
              pts.push([x1 + (x2 - x1) * f + perpX, y1 + (y2 - y1) * f + perpY]);
            }
            ctx.lineCap = 'round';
            ctx.lineJoin = 'miter';
            ctx.strokeStyle = '#eab308';
            ctx.lineWidth = wOuter;
            ctx.beginPath();
            pts.forEach(([px, py], idx) => (idx === 0 ? ctx.moveTo(px, py) : ctx.lineTo(px, py)));
            ctx.stroke();

            ctx.strokeStyle = '#fef08a';
            ctx.lineWidth = wOuter * 0.62;
            ctx.stroke();

            ctx.strokeStyle = '#ffffff';
            ctx.lineWidth = wOuter * 0.28;
            ctx.stroke();
          };

          drawCrispBolt(sx, sy, curX, curY, 8, 16, 0);

          if (reach >= 0.8) {
            [-36, 0, 36].forEach((bxOff, bIdx) => {
              drawCrispBolt(tx + bxOff * 1.3, 44, tx + bxOff * 0.35, defFoot.y - 8, 7, bIdx === 1 ? 20 : 12, bIdx * 3.1);
            });
            ctx.strokeStyle = '#fde047';
            ctx.lineWidth = 4;
            ctx.beginPath();
            ctx.ellipse(defFoot.x, defFoot.y - 3, 66, 18, 0, 0, Math.PI * 2);
            ctx.stroke();
          }
        } else if ((!useCustomDelta && lineId === 'machamp') || (isMelee && effType === 'fighting')) {
          // 👊 RÁFAGA DE PUÑOS MARCIALES GRÁFICOS GOLPEANDO AL RIVAL A BOCAJARRO + ONDA SÍSMICA
          const drawGraphicPunch = (px, py, pScale, pDir, colFill) => {
            ctx.save();
            ctx.translate(px, py);
            ctx.scale(pDir * pScale, pScale);
            // Estela de velocidad detrás del puño
            ctx.strokeStyle = 'rgba(254, 240, 138, 0.8)';
            ctx.lineWidth = 4;
            ctx.beginPath();
            ctx.moveTo(-38, -6);
            ctx.lineTo(-14, -6);
            ctx.moveTo(-44, 4);
            ctx.lineTo(-14, 4);
            ctx.stroke();

            ctx.fillStyle = colFill;
            ctx.strokeStyle = '#1c1917';
            ctx.lineWidth = 2.6;
            ctx.beginPath();
            ctx.roundRect(-14, -13, 26, 26, 7);
            ctx.fill();
            ctx.stroke();

            ctx.fillStyle = '#fde68a';
            for (let n = 0; n < 4; n++) {
              ctx.beginPath();
              ctx.roundRect(7, -11 + n * 5.8, 9, 5.2, 2.5);
              ctx.fill();
              ctx.stroke();
            }
            ctx.restore();
          };

          for (let p = 0; p < 6; p++) {
            const pPhase = (fireProg * 3.4 + p * 0.17) % 1;
            const side = p % 2 === 0 ? dir : -dir;
            const startPx = tx - side * 72;
            const punchX = startPx + side * 66 * pPhase;
            const punchY = ty + ((p % 3) - 1) * 22;
            drawGraphicPunch(punchX, punchY, 1.12, side, p % 2 === 0 ? '#f59e0b' : '#ef4444');
          }
          ctx.strokeStyle = '#fde047';
          ctx.lineWidth = 4.5;
          ctx.beginPath();
          ctx.ellipse(defFoot.x, defFoot.y - 2, 54 + fireProg * 42, 14 + fireProg * 10, 0, 0, Math.PI * 2);
          ctx.stroke();
        } else if (!useCustomDelta && (lineId === 'scizor' || (isMelee && effType === 'bug'))) {
          // ✂️ TIJERA X CARMESÍ Y ACERO CORTANDO EN CRUZ SOBRE EL RIVAL
          for (const slashAng of [-0.62, 0.62]) {
            ctx.save();
            ctx.translate(tx, ty);
            ctx.rotate(slashAng);
            const bladeLen = 108 * Math.min(1, fireProg * 2.2);
            ctx.fillStyle = '#991b1b';
            ctx.beginPath();
            ctx.moveTo(-bladeLen, 0);
            ctx.quadraticCurveTo(0, -18, bladeLen, 0);
            ctx.quadraticCurveTo(0, 18, -bladeLen, 0);
            ctx.fill();

            ctx.fillStyle = '#ef4444';
            ctx.beginPath();
            ctx.moveTo(-bladeLen * 0.9, 0);
            ctx.quadraticCurveTo(0, -10, bladeLen * 0.9, 0);
            ctx.quadraticCurveTo(0, 10, -bladeLen * 0.9, 0);
            ctx.fill();

            ctx.strokeStyle = '#ffffff';
            ctx.lineWidth = 3.5;
            ctx.beginPath();
            ctx.moveTo(-bladeLen * 0.85, 0);
            ctx.lineTo(bladeLen * 0.85, 0);
            ctx.stroke();
            ctx.restore();
          }
        } else if ((!useCustomDelta && lineId === 'metagross') || (isMelee && effType === 'steel')) {
          // ⚙️ PUÑO METEORO DE ACERO CROMADO EN X + ESQUIRLAS METÁLICAS
          for (const ang of [-0.75, 0.75, 0, Math.PI * 0.5]) {
            ctx.save();
            ctx.translate(tx, ty);
            ctx.rotate(ang);
            const len = (ang === 0 || ang > 1 ? 68 : 96) * Math.min(1, fireProg * 2);
            ctx.strokeStyle = '#334155';
            ctx.lineWidth = 14;
            ctx.lineCap = 'round';
            ctx.beginPath();
            ctx.moveTo(-len, 0);
            ctx.lineTo(len, 0);
            ctx.stroke();

            ctx.strokeStyle = '#cbd5e1';
            ctx.lineWidth = 7;
            ctx.stroke();

            ctx.strokeStyle = '#ffffff';
            ctx.lineWidth = 2.5;
            ctx.stroke();
            ctx.restore();
          }
        } else if (
          (!useCustomDelta && (lineId === 'garchomp' || lineId === 'groudon')) ||
          effType === 'ground' ||
          effType === 'rock'
        ) {
          // 🪨 TERREMOTO TECTÓNICO: HILERA DE ESTALAGMITAS DE ROCA 3D EMERGIENDO DEL SUELO HASTA EL RIVAL
          const spikeOriginX = isMelee ? tx - dir * 135 : atkFoot.x + dir * 24;
          const spikeSpan = defFoot.x + dir * 32 - spikeOriginX;
          const totalSpikes = 6;
          for (let s = 0; s < totalSpikes; s++) {
            const sThreshold = (s / totalSpikes) * 0.65;
            if (fireProg < sThreshold) continue;
            const localGrow = Math.min(1, (fireProg - sThreshold) * 3.2);
            const frac = (s + 1) / totalSpikes;
            const rx = spikeOriginX + spikeSpan * frac;
            const ry = defFoot.y + 6;
            const rW = (16 + frac * 18) * localGrow;
            const rH = (48 + frac * 88) * localGrow;
            const tiltX = dir * (8 + frac * 14);

            // Cara sombreada de piedra
            ctx.fillStyle = '#451a03';
            ctx.strokeStyle = '#1c1008';
            ctx.lineWidth = 2.5;
            ctx.beginPath();
            ctx.moveTo(rx - rW, ry);
            ctx.lineTo(rx + tiltX, ry - rH);
            ctx.lineTo(rx + rW, ry);
            ctx.closePath();
            ctx.fill();
            ctx.stroke();

            // Faceta iluminada ocre/lava
            ctx.fillStyle = lineId === 'groudon' ? '#ea580c' : '#b45309';
            ctx.beginPath();
            ctx.moveTo(rx - rW * 0.25, ry);
            ctx.lineTo(rx + tiltX, ry - rH);
            ctx.lineTo(rx + rW, ry);
            ctx.closePath();
            ctx.fill();

            ctx.fillStyle = '#fbbf24';
            ctx.beginPath();
            ctx.moveTo(rx + tiltX * 0.35, ry - rH * 0.45);
            ctx.lineTo(rx + tiltX, ry - rH);
            ctx.lineTo(rx + rW * 0.55, ry - rH * 0.3);
            ctx.closePath();
            ctx.fill();
          }
        } else if ((!useCustomDelta && lineId === 'gengar') || effType === 'ghost' || effType === 'dark') {
          // 👻 SOMBRA QUE REPTA POR EL PISO DESDE EL POKÉMON + GARRAS Y FAUCES ESPECTRALES MORDIENDO AL RIVAL
          const shadowEndX = atkFoot.x + (defFoot.x - atkFoot.x) * reach;
          ctx.strokeStyle = 'rgba(88, 28, 135, 0.85)';
          ctx.lineWidth = 18;
          ctx.lineCap = 'round';
          ctx.beginPath();
          ctx.moveTo(atkFoot.x, atkFoot.y - 2);
          ctx.quadraticCurveTo((atkFoot.x + shadowEndX) * 0.5, defFoot.y + 12, shadowEndX, defFoot.y - 2);
          ctx.stroke();

          if (reach >= 0.75) {
            const bite = Math.sin(Math.min(1, (fireProg - 0.2) * 1.8) * Math.PI * 0.5);
            // Garras espectrales izquierda y derecha cerrándose sobre el rival
            for (const side of [-1, 1]) {
              const clawX = tx + side * (78 - bite * 36);
              ctx.fillStyle = 'rgba(59, 7, 100, 0.92)';
              ctx.strokeStyle = '#c084fc';
              ctx.lineWidth = 2.8;
              ctx.beginPath();
              ctx.moveTo(clawX + side * 26, ty + 38);
              ctx.quadraticCurveTo(clawX + side * 34, ty - 18, clawX - side * 12, ty - 46);
              ctx.lineTo(clawX - side * 4, ty - 16);
              ctx.lineTo(clawX - side * 18, ty - 6);
              ctx.lineTo(clawX - side * 4, ty + 10);
              ctx.lineTo(clawX - side * 16, ty + 24);
              ctx.closePath();
              ctx.fill();
              ctx.stroke();
            }
            // Ojos carmesí brillantes sobre la sombra del rival
            ctx.fillStyle = '#f43f5e';
            for (const side of [-1, 1]) {
              ctx.beginPath();
              ctx.moveTo(tx + side * 12, ty - 34);
              ctx.lineTo(tx + side * 36, ty - 46);
              ctx.lineTo(tx + side * 28, ty - 26);
              ctx.closePath();
              ctx.fill();
            }
          }
        } else if (
          (!useCustomDelta && (lineId === 'alakazam' || lineId === 'mewtwo' || lineId === 'gardevoir' || lineId === 'lugia')) ||
          effType === 'psychic' ||
          effType === 'fairy'
        ) {
          // 🔮 ONDAS TELEQUINÉTICAS DESDE EL POKÉMON + CAMPO DE GRAVEDAD Y 6 LANZAS PSÍQUICAS CLAVÁNDOSE EN EL RIVAL
          const ringCount = 5;
          for (let r = 1; r <= ringCount; r++) {
            const rf = (r / ringCount) * reach;
            const rx = sx + dx * rf;
            const ry = sy + dy * rf;
            ctx.save();
            ctx.translate(rx, ry);
            ctx.rotate(angToDef);
            ctx.strokeStyle = r % 2 === 0 ? '#fde047' : col;
            ctx.lineWidth = 3.5;
            ctx.beginPath();
            ctx.ellipse(0, 0, 8, 22 + r * 5, 0, 0, Math.PI * 2);
            ctx.stroke();
            ctx.restore();
          }

          if (reach >= 0.75) {
            ctx.fillStyle = hexToRgba(col, 0.22);
            ctx.strokeStyle = col;
            ctx.lineWidth = 3.5;
            ctx.beginPath();
            ctx.arc(tx, ty, 54, 0, Math.PI * 2);
            ctx.fill();
            ctx.stroke();

            const collapse = Math.min(0.78, Math.max(0, (fireProg - 0.22) * 1.35));
            for (let l = 0; l < 6; l++) {
              const la = (l / 6) * Math.PI * 2 + nowT * 2.6;
              const tipDist = 96 * (1 - collapse);
              const tailDist = tipDist + 52;
              const xTip = tx + Math.cos(la) * tipDist;
              const yTip = ty + Math.sin(la) * tipDist;
              const xTail = tx + Math.cos(la) * tailDist;
              const yTail = ty + Math.sin(la) * tailDist;

              ctx.strokeStyle = l % 2 === 0 ? col : '#f472b6';
              ctx.lineWidth = 8;
              ctx.lineCap = 'round';
              ctx.beginPath();
              ctx.moveTo(xTail, yTail);
              ctx.lineTo(xTip, yTip);
              ctx.stroke();

              ctx.strokeStyle = '#ffffff';
              ctx.lineWidth = 3;
              ctx.stroke();
            }
          }
        } else if ((!useCustomDelta && (lineId === 'dragonite' || lineId === 'rayquaza')) || effType === 'dragon') {
          // 🐉 PULSO DRACÓNICO + METEOROS ARDIENTES CAYENDO DEL CIELO SOBRE EL RIVAL
          if (!isMelee) {
            ctx.lineCap = 'round';
            ctx.strokeStyle = '#4338ca';
            ctx.lineWidth = 28;
            ctx.beginPath();
            ctx.moveTo(sx, sy);
            ctx.lineTo(curX, curY);
            ctx.stroke();
            ctx.strokeStyle = '#38bdf8';
            ctx.lineWidth = 14;
            ctx.stroke();
          }
          for (let m = 0; m < 5; m++) {
            const mp = (fireProg * 1.7 + m * 0.2) % 1;
            const mx = tx - dir * 130 + dir * mp * 145 + (m - 2) * 26;
            const my = 48 + mp * (ty - 36);
            ctx.lineCap = 'round';
            ctx.strokeStyle = '#f97316';
            ctx.lineWidth = 16;
            ctx.beginPath();
            ctx.moveTo(mx - dir * 68, my - 78);
            ctx.lineTo(mx, my);
            ctx.stroke();

            ctx.fillStyle = '#78350f';
            ctx.strokeStyle = '#fef08a';
            ctx.lineWidth = 2.5;
            ctx.beginPath();
            ctx.arc(mx, my, 12, 0, Math.PI * 2);
            ctx.fill();
            ctx.stroke();
          }
        } else {
          // ✨ ESFERA Y CAÑÓN AURAL (Lucario y demás movimientos especiales de energía)
          // Esfera Aural concentrada en las palmas del sprite original
          ctx.fillStyle = '#0284c7';
          ctx.strokeStyle = '#e0f2fe';
          ctx.lineWidth = 3;
          ctx.beginPath();
          ctx.arc(sx, sy, 22, 0, Math.PI * 2);
          ctx.fill();
          ctx.stroke();

          ctx.lineCap = 'round';
          ctx.strokeStyle = hexToRgba(col, 0.9);
          ctx.lineWidth = 32;
          ctx.beginPath();
          ctx.moveTo(sx, sy);
          ctx.lineTo(curX, curY);
          ctx.stroke();

          ctx.strokeStyle = '#7dd3fc';
          ctx.lineWidth = 18;
          ctx.stroke();

          ctx.strokeStyle = '#ffffff';
          ctx.lineWidth = 8;
          ctx.stroke();

          // Anillos espirales nítidos recorriendo el cañón aural
          for (let r = 1; r <= 4; r++) {
            const rf = ((r / 4 + nowT * 3) % 1) * reach;
            const rx = sx + dx * rf;
            const ry = sy + dy * rf;
            ctx.save();
            ctx.translate(rx, ry);
            ctx.rotate(angToDef);
            ctx.strokeStyle = '#fde047';
            ctx.lineWidth = 2.6;
            ctx.beginPath();
            ctx.ellipse(0, 0, 6, 22, 0, 0, Math.PI * 2);
            ctx.stroke();
            ctx.restore();
          }
        }

        // Anillo limpio de impacto sobre el rival en el clímax (sin tapar la pantalla con blanco)
        if (prog >= 0.72) {
          const impFrac = Math.min(1, (prog - 0.72) / 0.26);
          const ringR = 28 + impFrac * 105;
          ctx.strokeStyle = `rgba(254, 240, 138, ${1 - impFrac})`;
          ctx.lineWidth = Math.max(2, 7 * (1 - impFrac));
          ctx.beginPath();
          ctx.arc(tx, ty, ringR, 0, Math.PI * 2);
          ctx.stroke();
        }
      }

      // 4. Cartel compacto estilo anime en la zona superior central con Medallón Animado de la Forma Actual del Pokémon
      const moveDesc = atk.data.moves?.ultimate?.desc || '';
      const rangeBadge = isMelee ? '⚔️ ULTIMATE MELEE' : '✨ ULTIMATE DE RANGO';
      const badgeColor = isMelee ? '#fb923c' : '#38bdf8';
      const pillW = 486;
      const pillH = moveDesc ? 64 : 52;
      const pillX = (width - pillW) * 0.5;
      const pillY = 90;

      ctx.fillStyle = 'rgba(4, 8, 20, 0.92)';
      ctx.strokeStyle = '#fde047';
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.roundRect(pillX, pillY, pillW, pillH, 14);
      ctx.fill();
      ctx.stroke();

      const atkNode = fighterNodes[atk.slot];
      if (atkNode) {
        this.drawFormCutInBadge(
          ctx,
          atk,
          atkNode,
          pillX + 34,
          pillY + pillH * 0.5,
          24,
          isMelee ? 'attack2' : 'shoot',
          nowT
        );
      }

      const textCenterX = width * 0.5 + 18;
      ctx.textAlign = 'center';
      ctx.font = 'italic 900 11px "Segoe UI", system-ui, sans-serif';
      ctx.fillStyle = badgeColor;
      ctx.fillText(`${atk.name.toUpperCase()}  •  ${rangeBadge}`, textCenterX, pillY + 17);

      ctx.font = 'italic 900 21px "Segoe UI", system-ui, sans-serif';
      ctx.lineWidth = 4.5;
      ctx.strokeStyle = '#050811';
      ctx.strokeText(`★ ¡${moveName}! ★`, textCenterX, pillY + 39);
      ctx.fillStyle = '#fde047';
      ctx.fillText(`★ ¡${moveName}! ★`, textCenterX, pillY + 39);

      if (moveDesc) {
        ctx.font = '700 11px "Segoe UI", system-ui, sans-serif';
        ctx.fillStyle = '#cbd5e1';
        ctx.fillText(moveDesc, textCenterX, pillY + 55);
      }
      ctx.globalAlpha = 1;
      this.drawUltimateCutIn(ctx, width, height, atk, atkNode, dir, prog, nowT);

      ctx.restore();
    }
  }
}

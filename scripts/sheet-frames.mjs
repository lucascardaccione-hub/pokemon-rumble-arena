// Pega un arma girada y reducida: `from` es su punto de agarre en la imagen, `to` dónde va en el lienzo
function stamp(canvas, art, from, to, turn, scale, ink) {
  const cos = Math.cos(turn);
  const sin = Math.sin(turn);
  const reach = Math.ceil(Math.hypot(art.width, art.height) * scale);
  for (let y = to[1] - reach; y <= to[1] + reach; y++) {
    for (let x = to[0] - reach; x <= to[0] + reach; x++) {
      const sum = [0, 0, 0, 0];
      for (let n = 0; n < 16; n++) {
        const dx = (x + ((n % 4) + 0.5) / 4 - to[0] - 0.5) / scale;
        const dy = (y + (Math.floor(n / 4) + 0.5) / 4 - to[1] - 0.5) / scale;
        const u = Math.floor(from[0] + dx * cos + dy * sin);
        const v = Math.floor(from[1] - dx * sin + dy * cos);
        if (u < 0 || v < 0 || u >= art.width || v >= art.height) continue;
        const i = (v * art.width + u) * 4;
        if (art.data[i + 3] < 128) continue;
        for (let c = 0; c < 3; c++) sum[c] += art.data[i + c];
        sum[3]++;
      }
      if (sum[3] < 8 || x < 0 || y < 0 || x >= canvas.width || y >= canvas.height) continue;
      const j = y * canvas.width + x;
      canvas.data.set([sum[0] / sum[3], sum[1] / sum[3], sum[2] / sum[3], 255], j * 4);
      ink.add(j);
    }
  }
}

// Vuelve a armar cada cuadro en su propio lugar, con las armas en las manos
export function armFrames(root, id, sheet, frames, anchors) {
  const { rows, props } = JSON.parse(fs.readFileSync(path.join(root, 'art-src/frames.json'), 'utf8'))[id];
  if (!props) return { sheet, frames, anchors };
  const art = (name) => PNG.sync.read(fs.readFileSync(path.join(root, 'art-src', `thunder_${name}.png`)));
  const hammer = art('hammer');
  const shield = art('shield');
  const M = 48; // aire alrededor para las armas
  const SW = 200;
  const SH = 200;
  const list = Object.entries(frames).flatMap(([row, all]) => all.map((f, i) => ({ row, i, f })));
  const canvas = new PNG({ width: SW * 8, height: SH * Math.ceil(list.length / 8) });
  const armed = {};
  const moved = {};
  list.forEach(({ row, i, f }, n) => {
    const [bx, by] = rows[row][i];
    const ox = (n % 8) * SW + M - bx;
    const oy = Math.floor(n / 8) * SH + M - by;
    const ink = new Set();
    const copy = (j) => {
      const at = (Math.floor(j / sheet.W) + oy) * canvas.width + (j % sheet.W) + ox;
      canvas.data.set(sheet.img.data.subarray(j * 4, j * 4 + 4), at * 4);
      ink.add(at);
    };
    f.list.forEach(copy);
    const { h, s } = props[`${bx},${by}`];
    const hand = [bx + h[0], by + h[1]];
    // En la imagen, la cabeza del martillo queda a 322 grados del mango
    stamp(canvas, hammer, [18, 62], [hand[0] + ox, hand[1] + oy], ((h[2] - 322) * Math.PI) / 180, 0.3, ink);
    // El puño queda por encima del mango
    f.list.filter((j) => Math.hypot((j % sheet.W) - hand[0], Math.floor(j / sheet.W) - hand[1]) < 4).forEach(copy);
    stamp(canvas, shield, [shield.width / 2, shield.height / 2], [bx + s[0] + ox, by + s[1] + oy], 0, 0.24, ink);
    const all = [...ink];
    const xs = all.map((j) => j % canvas.width);
    const ys = all.map((j) => Math.floor(j / canvas.width));
    (armed[row] ||= [])[i] = { list: all, x0: Math.min(...xs), x1: Math.max(...xs) + 1, y0: Math.min(...ys), y1: Math.max(...ys) + 1 };
    (moved[row] ||= [])[i] = { ...anchors[row][i], ax: anchors[row][i].ax + ox, ay: anchors[row][i].ay + oy };
  });
  return { sheet: { img: canvas, W: canvas.width, H: canvas.height }, frames: armed, anchors: moved };
}

// Cuadros sueltos de una hoja de sprites con fondo liso; art-src/frames.json dice qué recuadro va en cada acción
import fs from 'node:fs';
import path from 'node:path';
import { PNG } from 'pngjs';

export function sheetFrames(root, id) {
  const { bg, rows, tint, sheet, fringe, flood, erase, alpha } = JSON.parse(fs.readFileSync(path.join(root, 'art-src/frames.json'), 'utf8'))[id];
  const img = PNG.sync.read(fs.readFileSync(path.join(root, 'art-src', `${sheet || id}.png`)));
  const { width: W, height: H, data: d } = img;
  const far = (i) => Math.abs(d[i * 4] - bg[0]) + Math.abs(d[i * 4 + 1] - bg[1]) + Math.abs(d[i * 4 + 2] - bg[2]);
  // Con transparencia real no hay que adivinar qué es fondo
  const solid = alpha ? (i) => d[i * 4 + 3] >= 128 : (i) => far(i) > 90;

  const darkened = new Set(); // los cuadros repetidos no se oscurecen dos veces
  function cut([x0, y0, x1, y1]) {
    const left = new Set();
    for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) if (solid(y * W + x)) left.add(y * W + x);
    // Hojas comprimidas: se pela el borde que quedó mezclado con el color del fondo
    for (let pass = 0; fringe && pass < 2; pass++) {
      const halo = [...left].filter((i) => far(i) < fringe && [-1, 1, -W, W].some((step) => !left.has(i + step)));
      halo.forEach((i) => left.delete(i));
    }
    // Lo morado que sobra en el contorno pasa a ser línea oscura
    if (fringe && bg[0] < 200) {
      const rim = [...left].filter((i) => d[i * 4 + 2] > 50 && d[i * 4 + 2] > d[i * 4] * 0.7 && d[i * 4] < 200 && [-1, 1, -W, W].some((step) => !left.has(i + step)));
      for (const i of rim) if (!darkened.has(i)) { darkened.add(i); d.set([d[i * 4] * 0.35, d[i * 4 + 1] * 0.35, d[i * 4 + 2] * 0.35], i * 4); }
    }
    // Fondo blanco con personajes que también tienen blanco: se quita solo lo conectado con el borde del recuadro
    if (flood) {
      const out = [];
      const seen = new Set();
      const visit = (x, y) => {
        const i = y * W + x;
        if (x >= x0 && x < x1 && y >= y0 && y < y1 && !seen.has(i) && far(i) < flood) { seen.add(i); out.push(i); }
      };
      for (let x = x0; x < x1; x++) { visit(x, y0); visit(x, y1 - 1); }
      for (let y = y0; y < y1; y++) { visit(x0, y); visit(x1 - 1, y); }
      for (let n = 0; n < out.length; n++) {
        const x = out[n] % W;
        const y = (out[n] - x) / W;
        visit(x - 1, y); visit(x + 1, y); visit(x, y - 1); visit(x, y + 1);
      }
      left.clear();
      for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) if (!seen.has(y * W + x)) left.add(y * W + x);
      // Huecos de fondo encerrados (entre el bate y las piernas): se señalan uno por uno en frames.json
      for (const [sx, sy] of erase || []) {
        const hole = left.has(sy * W + sx) ? [sy * W + sx] : [];
        left.delete(sy * W + sx);
        for (let n = 0; n < hole.length; n++) for (const step of [-1, 1, -W, W]) if (far(hole[n] + step) < 40 && left.delete(hole[n] + step)) hole.push(hole[n] + step);
      }
    }
    const blobs = [];
    for (const start of left) {
      left.delete(start);
      const list = [start];
      const b = { list, x0: W, x1: 0, y0: H, y1: 0 };
      for (let n = 0; n < list.length; n++) {
        const x = list[n] % W;
        const y = (list[n] - x) / W;
        b.x0 = Math.min(b.x0, x); b.x1 = Math.max(b.x1, x + 1); b.y0 = Math.min(b.y0, y); b.y1 = Math.max(b.y1, y + 1);
        for (const step of [-1, 1, -W, W, -W - 1, -W + 1, W - 1, W + 1]) if (left.delete(list[n] + step)) list.push(list[n] + step);
      }
      blobs.push(b);
    }
    // El cuerpo y lo que lo toca de cerca; los proyectiles dibujados aparte los pone el juego
    const body = blobs.reduce((a, b) => (b.list.length > a.list.length ? b : a));
    const keep = blobs.filter((b) => b === body || (b.list.length >= 12 && b.x0 <= body.x1 + 2 && b.x1 >= body.x0 - 2 && b.y0 <= body.y1 && b.y1 >= body.y0));
    return {
      list: keep.flatMap((b) => b.list),
      x0: Math.min(...keep.map((b) => b.x0)), x1: Math.max(...keep.map((b) => b.x1)),
      y0: Math.min(...keep.map((b) => b.y0)), y1: Math.max(...keep.map((b) => b.y1)),
    };
  }

  const frames = Object.fromEntries(Object.entries(rows).map(([row, boxes]) => [row, boxes.map(cut)]));
  // Recolorea los efectos dibujados; la claridad de cada píxel se conserva
  const tinted = new Set((tint?.rows || []).flatMap((row) => frames[row].flatMap((f) => f.list)));
  {
    for (const i of tinted) {
      const c = d.subarray(i * 4, i * 4 + 3);
      const rule = tint.rules.find((r) => r.min.every((v, k) => c[k] >= v && c[k] <= r.max[k]));
      if (!rule) continue;
      const light = (c[0] + c[1] + c[2]) / 3;
      if (rule.floor) {
        const k = Math.min(1, (light * (rule.gain || 1)) / 160);
        c.set(rule.floor.map((v, j) => v + rule.to[j] * k));
      } else c.set(rule.to.map((v) => (light > 200 ? v + (255 - v) * ((light - 200) / 55) : (v * light) / 200)));
    }
  }
  return { sheet: { img, W, H }, frames };
}

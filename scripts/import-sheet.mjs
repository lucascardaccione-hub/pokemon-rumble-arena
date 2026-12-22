// Arma las hojas de juego de una forma a partir de una lámina de cuadros dibujados (fondo blanco).
// Uso: node scripts/import-sheet.mjs art-src/<id>.json
// El JSON dice dónde está cada cuadro en la lámina: [x0, y0, x1, y1, centro del cuerpo, línea del piso]
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { PNG } from 'pngjs';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const pmd = path.join(root, 'assets/pmd');
const spec = JSON.parse(fs.readFileSync(process.argv[2], 'utf8'));
const src = PNG.sync.read(fs.readFileSync(path.join(root, spec.sheet)));
const manifestPath = path.join(pmd, 'manifest.json');
const manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8').replace(/^\uFEFF/, ''));

// ---------- Fondo blanco a transparente ----------
const W = src.width;
const H = src.height;
const white = (i, min) => Math.min(src.data[i * 4], src.data[i * 4 + 1], src.data[i * 4 + 2]) >= min;
const seen = new Uint8Array(W * H);
function region(start, min) {
  const list = [start];
  seen[start] = 1;
  for (let n = 0; n < list.length; n++) {
    const i = list[n];
    const x = i % W;
    for (const j of [x > 0 ? i - 1 : -1, x < W - 1 ? i + 1 : -1, i - W, i + W]) {
      if (j >= 0 && j < W * H && !seen[j] && white(j, min)) {
        seen[j] = 1;
        list.push(j);
      }
    }
  }
  return list;
}
const clear = (list) => list.forEach((i) => (src.data[i * 4 + 3] = 0));
for (let i = 0; i < W * H; i++) {
  const x = i % W;
  const y = Math.floor(i / W);
  if ((x === 0 || y === 0 || x === W - 1 || y === H - 1) && !seen[i] && white(i, 232)) clear(region(i, 232));
}
// Huecos cerrados grandes (entre una liana y el cuerpo); los dientes y garras son más chicos
for (let i = 0; i < W * H; i++) {
  if (!seen[i] && white(i, 250)) {
    const list = region(i, 250);
    if (list.length > 140) clear(list);
  }
}

// ---------- Paleta corta, como la de los demás ----------
const solid = [];
for (let i = 0; i < W * H; i += 3) {
  if (src.data[i * 4 + 3] > 200) solid.push([src.data[i * 4], src.data[i * 4 + 1], src.data[i * 4 + 2]]);
}
const dist = (a, b) => 3 * (a[0] - b[0]) ** 2 + 4 * (a[1] - b[1]) ** 2 + 2 * (a[2] - b[2]) ** 2;
const nearest = (list, c) => list.reduce((best, p) => (dist(p, c) < dist(best, c) ? p : best));
let palette = [solid[0]];
while (palette.length < 48) {
  let far = solid[0];
  let max = -1;
  for (let i = 0; i < solid.length; i += 7) {
    const d = dist(solid[i], nearest(palette, solid[i]));
    if (d > max) {
      max = d;
      far = solid[i];
    }
  }
  palette.push(far);
}
for (let pass = 0; pass < 8; pass++) {
  const sums = new Map(palette.map((p) => [p, [0, 0, 0, 0]]));
  for (const c of solid) {
    const s = sums.get(nearest(palette, c));
    s[0] += c[0];
    s[1] += c[1];
    s[2] += c[2];
    s[3]++;
  }
  palette = [...sums].map(([p, s]) => (s[3] ? [s[0] / s[3], s[1] / s[3], s[2] / s[3]].map(Math.round) : p));
}

// ---------- Cuadros al tamaño de píxel del juego ----------
const dark = (c) => c[0] * 0.3 + c[1] * 0.59 + c[2] * 0.11 < 72;
const CELL = spec.cell;
const k = spec.scale;
function frame([x0, y0, x1, y1, ax, ay]) {
  const small = new Map();
  for (let y = 0; y < CELL; y++) {
    for (let x = 0; x < CELL; x++) {
      const fx = (x - CELL / 2) / k + ax;
      const fy = (y - CELL * 0.875) / k + ay;
      const all = [0, 0, 0, 0];
      const ink = [0, 0, 0, 0];
      for (let sy = Math.floor(fy); sy < fy + 1 / k; sy++) {
        for (let sx = Math.floor(fx); sx < fx + 1 / k; sx++) {
          if (sx < x0 || sy < y0 || sx >= x1 || sy >= y1 || src.data[(sy * W + sx) * 4 + 3] < 40) continue;
          const w = (Math.min(sy + 1, fy + 1 / k) - Math.max(sy, fy)) * (Math.min(sx + 1, fx + 1 / k) - Math.max(sx, fx));
          const c = src.data.subarray((sy * W + sx) * 4, (sy * W + sx) * 4 + 3);
          for (const sum of dark(c) ? [all, ink] : [all]) {
            sum[0] += c[0] * w;
            sum[1] += c[1] * w;
            sum[2] += c[2] * w;
            sum[3] += w;
          }
        }
      }
      if (all[3] < 0.45 / (k * k)) continue;
      const sum = ink[3] > all[3] * 0.36 ? ink : all;
      small.set(y * CELL + x, nearest(palette, [sum[0] / sum[3], sum[1] / sum[3], sum[2] / sum[3]]));
    }
  }
  const out = new Uint8Array(CELL * CELL * 4);
  for (const [at, rgb] of small) {
    const x = at % CELL;
    const y = Math.floor(at / CELL);
    const edge = [[1, 0], [-1, 0], [0, 1], [0, -1]].some(([dx, dy]) => !small.has((y + dy) * CELL + x + dx));
    const f = edge && !dark(rgb) ? 0.55 : 1;
    out.set([rgb[0] * f, rgb[1] * f, rgb[2] * f, 255], at * 4);
  }
  return out;
}

// Variante shiny: cambia los tonos indicados en el JSON
function recolor(cell) {
  const out = Uint8Array.from(cell);
  for (let i = 0; i < out.length; i += 4) {
    if (!out[i + 3]) continue;
    const [r, g, b] = [out[i] / 255, out[i + 1] / 255, out[i + 2] / 255];
    const max = Math.max(r, g, b);
    const d = max - Math.min(r, g, b);
    if (d < 0.12) continue;
    let h = max === r ? ((g - b) / d + 6) % 6 : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
    h *= 60;
    const rule = spec.shiny.find(([from, to]) => (from <= to ? h >= from && h <= to : h >= from || h <= to));
    if (!rule) continue;
    h = (((h + rule[2]) % 360) + 360) % 360;
    const f = (n) => {
      const t = (n + h / 60) % 6;
      return Math.round((max - d * Math.max(0, Math.min(t, 4 - t, 1))) * 255);
    };
    out.set([f(5), f(3), f(1)], i);
  }
  return out;
}

// ---------- Hoja y manifiesto, en el formato de build-atlases ----------
const ORDER = ['idle', 'walk', 'attack1', 'attack2', 'shoot', 'jump', 'hurt', 'guard', 'faint'];
const cut = Object.fromEntries(Object.entries(spec.frames).map(([name, list]) => [name, list.map(frame)]));
for (const [suffix, paint] of [['', (c) => c], ['_shiny', recolor]]) {
  const cells = [];
  const used = new Map();
  const meta = ORDER.map((action) => {
    const [from, picks, ms, hit, loop] = spec.actions[action];
    const ids = picks.map((i) => {
      const name = `${from}/${i}`;
      if (!used.has(name)) {
        used.set(name, cells.length);
        cells.push(paint(cut[from][i]));
      }
      return used.get(name);
    });
    return [ids, picks.map(() => ms), hit, loop];
  });
  const cols = Math.ceil(Math.sqrt(cells.length));
  const sheet = new PNG({ width: cols * CELL, height: Math.ceil(cells.length / cols) * CELL });
  cells.forEach((c, n) => {
    for (let y = 0; y < CELL; y++) {
      sheet.data.set(c.subarray(y * CELL * 4, (y + 1) * CELL * 4), ((Math.floor(n / cols) * CELL + y) * sheet.width + (n % cols) * CELL) * 4);
    }
  });
  const still = new PNG({ width: CELL, height: CELL });
  still.data.set(cells[meta[0][0][0]]);
  fs.writeFileSync(path.join(pmd, `${spec.id}${suffix}_atlas.png`), PNG.sync.write(sheet, { deflateLevel: 9 }));
  fs.writeFileSync(path.join(pmd, `${spec.id}${suffix}_idle.png`), PNG.sync.write(still, { deflateLevel: 9 }));
  manifest[spec.id + suffix] = [CELL, cols, meta, spec.fit];
}
fs.writeFileSync(manifestPath, JSON.stringify(manifest));
console.log(`${spec.id} importada`);

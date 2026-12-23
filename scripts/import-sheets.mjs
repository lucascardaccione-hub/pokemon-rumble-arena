// Arma las hojas de juego a partir de láminas de cuadros dibujados (fondo blanco) listadas en art-src/sheets.json.
// Uso: node scripts/import-sheets.mjs [id ...]
// Cada lámina trae 5 filas: reposo (2), caminar (4), ataque (3), disparo (3) y daño (1).
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { PNG } from 'pngjs';
import { sheetFrames, armFrames } from './sheet-frames.mjs';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const pmd = path.join(root, 'assets/pmd');
const config = JSON.parse(fs.readFileSync(path.join(root, 'art-src/sheets.json'), 'utf8'));
const manifestPath = path.join(pmd, 'manifest.json');
const manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8').replace(/^\uFEFF/, ''));

const ROWS = ['reposo', 'caminar', 'ataque', 'disparo', 'dano'];
const ACTIONS = {
  idle: ['reposo', [0, 1], 420, 1, 1],
  walk: ['caminar', [0, 1, 2, 3], 130, 1, 1],
  attack1: ['ataque', [0, 1, 2], 110, 1, 0],
  attack2: ['ataque', [0, 1, 2], 120, 1, 0],
  shoot: ['disparo', [0, 1, 2], 140, 1, 0],
  jump: ['caminar', [1, 3], 160, 1, 0],
  hurt: ['dano', [0], 220, 0, 0],
  guard: ['reposo', [1], 160, 0, 1],
  faint: ['dano', [0], 440, 0, 0],
};
// Cuánto más grande que su Pokémon base se ve la forma (ya contando la escala de la transformación)
const SIZE = 1.18;
const MAX_HEIGHT = 1.3;
const TRANSFORM_SCALE = 1.14;
const DETAIL = 1.5; // píxeles de dibujo por cada píxel del Pokémon base

const read = (file) => {
  const b = fs.readFileSync(file);
  return PNG.sync.read(b.subarray(0, b.lastIndexOf('IEND') + 8));
};

// ---------- Lámina: fondo transparente y manchas sueltas ----------
const cache = new Map();
function loadSheet(name) {
  if (cache.has(name)) return cache.get(name);
  const img = read(path.join(root, 'art-src', `${name}.png`));
  const W = img.width;
  const H = img.height;
  const d = img.data;
  const min = config.whiteness[name] || 232;
  const white = (i, level) => Math.min(d[i * 4], d[i * 4 + 1], d[i * 4 + 2]) >= level;
  const seen = new Uint8Array(W * H);
  const flood = (start, test, mark, diagonal) => {
    const list = [start];
    mark[start] = 1;
    for (let n = 0; n < list.length; n++) {
      const x = list[n] % W;
      const y = (list[n] - x) / W;
      for (let dy = -1; dy <= 1; dy++) {
        for (let dx = -1; dx <= 1; dx++) {
          if ((!dx && !dy) || (!diagonal && dx && dy)) continue;
          const nx = x + dx;
          const ny = y + dy;
          const j = ny * W + nx;
          if (nx >= 0 && ny >= 0 && nx < W && ny < H && !mark[j] && test(j)) {
            mark[j] = 1;
            list.push(j);
          }
        }
      }
    }
    return list;
  };
  const clear = (list) => list.forEach((i) => (d[i * 4 + 3] = 0));
  for (let i = 0; i < W * H; i++) {
    const x = i % W;
    const y = (i - x) / W;
    if ((x === 0 || y === 0 || x === W - 1 || y === H - 1) && !seen[i] && white(i, min)) clear(flood(i, (j) => white(j, min), seen, false));
  }
  // Huecos cerrados grandes; los dientes y garras son más chicos
  for (let i = 0; i < W * H; i++) {
    if (!seen[i] && white(i, 251)) {
      const list = flood(i, (j) => white(j, 251), seen, false);
      if (list.length > (min > 232 ? 60 : 160)) clear(list);
    }
  }
  const done = new Uint8Array(W * H);
  const parts = [];
  for (let i = 0; i < W * H; i++) {
    if (done[i] || !d[i * 4 + 3]) continue;
    const list = flood(i, (j) => d[j * 4 + 3] > 0, done, true);
    const p = { list, x0: W, x1: 0, y0: H, y1: 0 };
    for (const j of list) {
      const x = j % W;
      const y = (j - x) / W;
      p.x0 = Math.min(p.x0, x);
      p.x1 = Math.max(p.x1, x + 1);
      p.y0 = Math.min(p.y0, y);
      p.y1 = Math.max(p.y1, y + 1);
    }
    parts.push(p);
  }
  const sheet = { img, W, H, parts };
  cache.set(name, sheet);
  return sheet;
}

// Trozos conectados de un cuadro, del más grande al más chico
function blobs(list, W) {
  const left = new Set(list);
  const out = [];
  for (const start of list) {
    if (!left.delete(start)) continue;
    const blob = [start];
    for (let n = 0; n < blob.length; n++) {
      for (const step of [-1, 1, -W, W, -W - 1, -W + 1, W - 1, W + 1]) {
        if (left.delete(blob[n] + step)) blob.push(blob[n] + step);
      }
    }
    out.push(blob);
  }
  return out.sort((a, b) => b.length - a.length);
}

// ---------- Recorte: cada mancha va a la fila y al cuadro que le toca ----------
function cutFrames({ sheet: name, layout, panel = 0 }) {
  const sheet = loadSheet(name);
  const shape = config.layouts[layout];
  const sx = sheet.W / shape.size[0];
  const sy = sheet.H / shape.size[1];
  const [ox, oy] = shape.panels[panel];
  const out = {};
  ROWS.forEach((row, r) => {
    const top = (oy + shape.rows[r]) * sy;
    const bottom = (oy + shape.rows[r + 1]) * sy;
    const cuts = shape.cuts[row].map((c) => Math.round((ox + c) * sx));
    // En la lámina de dibujos chicos las manchas se tocan entre sí: ahí se reparte píxel por píxel
    const pool = shape.perPixel
      ? sheet.parts.flatMap((p) => p.list.map((j) => {
          const x = j % sheet.W;
          const y = (j - x) / sheet.W;
          return { list: [j], x0: x, x1: x + 1, y0: y, y1: y + 1 };
        }))
      : sheet.parts;
    const parts = pool.filter((p) => {
      const cy = (p.y0 + p.y1) / 2;
      const cx = (p.x0 + p.x1) / 2;
      return cy >= top && cy < bottom && cx >= cuts[0] - 4 && cx < cuts[cuts.length - 1] + shape.slack && (shape.perPixel || p.list.length > 3);
    });
    // Cada corte se corre a la columna más vacía cercana
    const columns = new Uint16Array(sheet.W + 64);
    for (const p of parts) for (const j of p.list) columns[j % sheet.W]++;
    const reach = Math.round(shape.slack * sx);
    for (let i = 1; i < cuts.length - 1; i++) {
      let best = cuts[i];
      for (let x = cuts[i] - reach; x <= cuts[i] + reach; x++) {
        if (columns[x] < columns[best] || (columns[x] === columns[best] && Math.abs(x - cuts[i]) < Math.abs(best - cuts[i]))) best = x;
      }
      cuts[i] = best;
    }
    const frames = cuts.slice(0, -1).map(() => []);
    const last = frames.length - 1;
    const frameOf = (x) => {
      let i = 0;
      while (i < last && x >= cuts[i + 1]) i++;
      return i;
    };
    for (const p of parts) {
      const i = frameOf(p.x0 + 2);
      // Una mancha que une dos dibujos se parte en el corte
      const merged = i < last && p.x1 - cuts[i + 1] > (cuts[i + 2] - cuts[i + 1]) * 0.45;
      for (const j of p.list) frames[merged ? frameOf(j % sheet.W) : i].push(j);
    }
    out[row] = frames.map((all, i) => {
      const list = blobs(all, sheet.W).filter((b) => b.length >= 12).flat();
      if (!list.length) throw new Error(`${name}/${panel}: cuadro vacío en ${row} ${i}`);
      const f = { list, x0: sheet.W, x1: 0, y0: sheet.H, y1: 0 };
      for (const j of list) {
        const x = j % sheet.W;
        const y = (j - x) / sheet.W;
        f.x0 = Math.min(f.x0, x);
        f.x1 = Math.max(f.x1, x + 1);
        f.y0 = Math.min(f.y0, y);
        f.y1 = Math.max(f.y1, y + 1);
      }
      return f;
    });
  });
  return { sheet, frames: out };
}

// El cuerpo de cada cuadro se alinea con el de reposo, así los efectos no lo corren de lugar
function align(sheet, frame, ref) {
  const step = Math.max(1, Math.round(ref.size / 60));
  const color = (j) => sheet.img.data.subarray(j * 4, j * 4 + 3);
  const mine = new Map(frame.list.map((j) => [j, 1]));
  let best = { score: -1, ax: (frame.x0 + frame.x1) / 2, ay: frame.y1 };
  const baseX = frame.x0 - ref.x0;
  const baseY = frame.y1 - ref.y1;
  const range = Math.round(ref.size * 0.45);
  const sample = ref.list.filter((j) => j % sheet.W % step === 0 && Math.floor(j / sheet.W) % step === 0);
  for (let dy = baseY - step * 4; dy <= baseY + step * 4; dy += step) {
    for (let dx = baseX - range; dx <= baseX + range; dx += step) {
      let score = 0;
      for (const j of sample) {
        const k = j + dy * sheet.W + dx;
        if (!mine.has(k)) continue;
        const a = color(j);
        const b = color(k);
        score += Math.abs(a[0] - b[0]) + Math.abs(a[1] - b[1]) + Math.abs(a[2] - b[2]) < 90 ? 2 : 0.3;
      }
      if (score > best.score) best = { score, ax: ref.ax + dx, ay: ref.ay + dy };
    }
  }
  return best;
}

// ---------- Color ----------
const dist = (a, b) => 3 * (a[0] - b[0]) ** 2 + 4 * (a[1] - b[1]) ** 2 + 2 * (a[2] - b[2]) ** 2;
const nearest = (list, c) => {
  let best = list[0];
  let min = Infinity;
  for (const p of list) {
    const d = dist(p, c);
    if (d < min) {
      min = d;
      best = p;
    }
  }
  return best;
};
const dark = (c) => c[0] * 0.3 + c[1] * 0.59 + c[2] * 0.11 < 72;

function paletteOf(sheet, lists, count) {
  const solid = [];
  for (const list of lists) for (let i = 0; i < list.length; i += 5) solid.push(sheet.img.data.subarray(list[i] * 4, list[i] * 4 + 3));
  let palette = [[...solid[0]]];
  const gap = solid.map((c) => dist(c, palette[0]));
  while (palette.length < count) {
    let far = 0;
    for (let i = 0; i < solid.length; i += 3) if (gap[i] > gap[far]) far = i;
    const next = [...solid[far]];
    palette.push(next);
    for (let i = 0; i < solid.length; i += 3) gap[i] = Math.min(gap[i], dist(solid[i], next));
  }
  for (let pass = 0; pass < 6; pass++) {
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
  return palette;
}

function toHsv(r, g, b) {
  const max = Math.max(r, g, b);
  const d = max - Math.min(r, g, b);
  let h = 0;
  if (d) h = max === r ? ((g - b) / d + 6) % 6 : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
  return [h * 60, max ? d / max : 0, max / 255];
}
function toRgb(h, s, v) {
  const f = (n) => {
    const t = (n + h / 60) % 6;
    return Math.round((v - v * s * Math.max(0, Math.min(t, 4 - t, 1))) * 255);
  };
  return [f(5), f(3), f(1)];
}

// Los colores shiny se aprenden de las hojas que la forma ya tenía (mismo dibujo en normal y shiny)
function shinyRules(id) {
  const files = ['', '_shiny'].map((s) => path.join(pmd, `${id}${s}_idle.png`));
  if (!files.every((f) => fs.existsSync(f))) return null;
  const [a, b] = files.map(read);
  if (a.width !== b.width) return null;
  const bins = Array.from({ length: 24 }, () => []);
  for (let i = 0; i < a.data.length; i += 4) {
    if (!a.data[i + 3] || !b.data[i + 3]) continue;
    const from = toHsv(a.data[i], a.data[i + 1], a.data[i + 2]);
    if (from[1] < 0.18 || from[2] < 0.28) continue;
    const to = toHsv(b.data[i], b.data[i + 1], b.data[i + 2]);
    bins[Math.floor(from[0] / 15) % 24].push({ shift: ((to[0] - from[0] + 540) % 360) - 180, sat: to[1] / from[1], val: to[2] / from[2] });
  }
  const mid = (list, key) => list.map((x) => x[key]).sort((x, y) => x - y)[list.length >> 1];
  const rules = bins.map((l) => (l.length < 6 ? null : { shift: mid(l, 'shift'), sat: mid(l, 'sat'), val: mid(l, 'val') }));
  return rules.some((r) => r && (Math.abs(r.shift) > 12 || Math.abs(r.sat - 1) > 0.2)) ? rules : null;
}

function recolor(cell, rules) {
  const out = Uint8Array.from(cell);
  if (!rules) return out;
  for (let i = 0; i < out.length; i += 4) {
    if (!out[i + 3]) continue;
    const [h, s, v] = toHsv(out[i], out[i + 1], out[i + 2]);
    if (s < 0.18 || v < 0.2) continue;
    const bin = Math.floor(h / 15) % 24;
    const rule = rules[bin] || rules[(bin + 1) % 24] || rules[(bin + 23) % 24];
    if (rule) out.set(toRgb((h + rule.shift + 360) % 360, Math.min(1, s * rule.sat), Math.min(1, v * rule.val)), i);
  }
  return out;
}

// ---------- Cuadro al tamaño de píxel del juego ----------
function paint(sheet, frame, anchor, CELL, k, palette, tall = 1) {
  const ky = k * tall; // tall > 1 estira la figura hacia arriba
  const mine = new Set(frame.list);
  const src = sheet.img.data;
  const W = sheet.W;
  const small = new Map();
  for (let y = 0; y < CELL; y++) {
    for (let x = 0; x < CELL; x++) {
      const fx = (x - CELL / 2) / k + anchor.ax;
      const fy = (y - CELL * 0.875) / ky + anchor.ay;
      const all = [0, 0, 0, 0];
      const ink = [0, 0, 0, 0];
      for (let py = Math.floor(fy); py < fy + 1 / ky; py++) {
        for (let px = Math.floor(fx); px < fx + 1 / k; px++) {
          const j = py * W + px;
          if (px < 0 || px >= W || !mine.has(j)) continue;
          const w = (Math.min(py + 1, fy + 1 / ky) - Math.max(py, fy)) * (Math.min(px + 1, fx + 1 / k) - Math.max(px, fx));
          const c = src.subarray(j * 4, j * 4 + 3);
          for (const sum of dark(c) ? [all, ink] : [all]) {
            sum[0] += c[0] * w;
            sum[1] += c[1] * w;
            sum[2] += c[2] * w;
            sum[3] += w;
          }
        }
      }
      if (all[3] < 0.45 / (k * ky)) continue;
      const sum = ink[3] > all[3] * 0.36 ? ink : all;
      small.set(y * CELL + x, nearest(palette, [sum[0] / sum[3], sum[1] / sum[3], sum[2] / sum[3]]));
    }
  }
  // Motas sueltas que quedan del fondo
  for (const blob of blobs([...small.keys()], CELL)) if (blob.length < 14) blob.forEach((at) => small.delete(at));
  const out = new Uint8Array(CELL * CELL * 4);
  for (const [at, rgb] of small) {
    const x = at % CELL;
    const y = Math.floor(at / CELL);
    const edge = [[1, 0], [-1, 0], [0, 1], [0, -1]].some(([dx, dy]) => !small.has((y + dy) * CELL + x + dx));
    const f = edge && !dark(rgb) ? 0.5 : 1;
    out.set([rgb[0] * f, rgb[1] * f, rgb[2] * f, 255], at * 4);
  }
  return out;
}

// Alto y "tamaño" (raíz del área) del cuerpo en el primer cuadro de reposo del Pokémon base, en pantalla
function baseSize(id) {
  const [cell, , , fit = 1] = manifest[id];
  const img = read(path.join(pmd, `${id}_idle.png`));
  let area = 0;
  let top = cell;
  let bottom = 0;
  for (let y = 0; y < cell; y++) {
    for (let x = 0; x < cell; x++) {
      if (img.data[(y * cell + x) * 4 + 3] < 40) continue;
      area++;
      top = Math.min(top, y);
      bottom = Math.max(bottom, y + 1);
    }
  }
  return { size: (Math.sqrt(area) * fit) / cell, height: ((bottom - top) * fit) / cell, pixels: Math.sqrt(area) };
}

// Las hojas de sprites traen acciones con distinta cantidad de cuadros: [fila, ms, cuadro de impacto (0 a 1), se repite]
const SHEET_ACTIONS = {
  idle: ['reposo', 170, 0.3, 1],
  walk: ['caminar', 100, 0.3, 1],
  attack1: ['ataque', 85, 0.5, 0],
  attack2: ['ataque2', 90, 0.5, 0],
  shoot: ['disparo', 90, 0.5, 0],
  jump: ['salto', 160, 0.3, 0],
  hurt: ['dano', 220, 0, 0],
  guard: ['guardia', 160, 0, 1],
  faint: ['caido', 440, 0, 0],
};
const sheetActions = (frames) =>
  Object.values(SHEET_ACTIONS).map(([row, ms, hit, loop]) => [row, frames[row].map((_, i) => i), ms, Math.floor(frames[row].length * hit), loop]);

function importForm(entry) {
  const { id, base } = entry;
  let { sheet, frames } = entry.frames ? sheetFrames(root, id) : cutFrames(entry);
  const still = frames.reposo[0];
  const body = blobs(still.list, sheet.W)[0];
  const xs = body.map((j) => j % sheet.W);
  const ref = {
    ...still,
    ax: (xs.reduce((a, b) => Math.min(a, b)) + xs.reduce((a, b) => Math.max(a, b))) / 2,
    ay: body.reduce((a, j) => Math.max(a, Math.floor(j / sheet.W)), 0) + 1,
    size: Math.sqrt(body.length),
  };
  let anchors = Object.fromEntries(
    Object.entries(frames).map(([row, list]) => [
      row,
      list.map((f) => (f === still ? ref : row === 'dano' || row === 'caido' ? { ax: (f.x0 + f.x1) / 2, ay: f.y1 } : align(sheet, f, ref))),
    ])
  );

  // La altura se sigue midiendo por el cuerpo, sin las armas
  const headTop = still.y0;
  if (entry.frames) ({ sheet, frames, anchors } = armFrames(root, id, sheet, frames, anchors));

  const target = baseSize(base);
  let k = Math.min(1, (target.pixels * (entry.detail || DETAIL)) / ref.size);
  // Lo que ocupa el cuadro más grande alrededor del punto de apoyo
  let half = 0;
  let above = 0;
  for (const [row, list] of Object.entries(frames)) {
    list.forEach((f, i) => {
      const a = anchors[row][i];
      half = Math.max(half, a.ax - f.x0, f.x1 - a.ax);
      above = Math.max(above, a.ay - f.y0);
    });
  }
  const tall = entry.tall || 1;
  const need = Math.max(2 * half, (above * tall) / 0.875);
  let CELL = Math.max(96, Math.ceil((need * k + 4) / 16) * 16);
  if (CELL > 192) {
    CELL = 192;
    k = (CELL - 4) / need;
  }

  const palette = paletteOf(sheet, Object.values(frames).flatMap((l) => l.map((f) => f.list)), 40);
  const cut = Object.fromEntries(Object.entries(frames).map(([row, list]) => [row, list.map((f, i) => paint(sheet, f, anchors[row][i], CELL, k, palette, tall))]));

  let area = 0;
  for (let i = 3; i < cut.reposo[0].length; i += 4) if (cut.reposo[0][i]) area++;
  const fitBySize = (SIZE * target.size * CELL) / (Math.sqrt(area) * TRANSFORM_SCALE);
  const fitByHeight = (MAX_HEIGHT * target.height * CELL) / ((ref.ay - headTop) * k * TRANSFORM_SCALE);
  // Las figuras de capa ancha se miden solo por el alto
  const fit = +(entry.byHeight ? fitByHeight * 0.92 : Math.min(fitBySize, fitByHeight)).toFixed(2);

  const rules = shinyRules(id);
  for (const [suffix, tint] of [['', null], ['_shiny', rules]]) {
    const cells = [];
    const used = new Map();
    const meta = (entry.frames ? sheetActions(frames) : Object.values(ACTIONS)).map(([row, picks, ms, hit, loop]) => {
      const ids = picks.map((i) => {
        const name = `${row}/${i}`;
        if (!used.has(name)) {
          used.set(name, cells.length);
          cells.push(recolor(cut[row][i], tint));
        }
        return used.get(name);
      });
      return [ids, picks.map(() => ms), hit, loop];
    });
    const cols = Math.ceil(Math.sqrt(cells.length));
    const atlas = new PNG({ width: cols * CELL, height: Math.ceil(cells.length / cols) * CELL });
    cells.forEach((c, n) => {
      for (let y = 0; y < CELL; y++) {
        atlas.data.set(c.subarray(y * CELL * 4, (y + 1) * CELL * 4), ((Math.floor(n / cols) * CELL + y) * atlas.width + (n % cols) * CELL) * 4);
      }
    });
    const idle = new PNG({ width: CELL, height: CELL });
    idle.data.set(cells[meta[0][0][0]]);
    fs.writeFileSync(path.join(pmd, `${id}${suffix}_atlas.png`), PNG.sync.write(atlas, { deflateLevel: 9 }));
    fs.writeFileSync(path.join(pmd, `${id}${suffix}_idle.png`), PNG.sync.write(idle, { deflateLevel: 9 }));
    manifest[id + suffix] = [CELL, cols, meta, fit];
  }
  console.log(`${id} celda ${CELL} ajuste ${fit}${rules ? '' : ' (shiny igual)'}`);
}

const only = process.argv.slice(2);
for (const entry of config.forms) {
  if (only.length && !only.includes(entry.id)) continue;
  try {
    importForm(entry);
  } catch (e) {
    console.log(`FALLÓ ${entry.id}: ${e.message}`);
  }
}
fs.writeFileSync(manifestPath, JSON.stringify(manifest));

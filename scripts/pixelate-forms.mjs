// Lleva las Mega / Gigamax sin arte animado propio al mismo tamaño de píxel que el resto:
// reduce cada cuadro, conserva sus colores y le marca el contorno. Se puede correr más de una vez.
// Uso: node scripts/pixelate-forms.mjs
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { PNG } from 'pngjs';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const pmd = path.join(root, 'assets/pmd');
const manifestPath = path.join(pmd, 'manifest.json');
const manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8').replace(/^\uFEFF/, ''));
const { getSpriteFit } = await import('../src/data/movesCatalog.js');
const art = JSON.parse(fs.readFileSync(path.join(root, 'scripts/transform-art.json'), 'utf8'));

// Dibujadas aparte (sin SpriteCollab) más las generadas a partir de un dibujo quieto
const HAND = ['blastoise_mega', 'scizor_mega', 'blaziken_mega', 'metagross_mega', 'garchomp_mega',
  'greninja_ash', 'swampert_mega', 'salamence_mega', 'gyarados_mega', 'ampharos_mega', 'aggron_mega', 'pikachu_gmax',
  'charizard_gmax', 'venusaur_gmax', 'blastoise_gmax', 'machamp_gmax', 'gengar_gmax'];
// Las importadas desde láminas de cuadros ya tienen su propio tamaño de píxel
const sheets = JSON.parse(fs.readFileSync(path.join(root, 'art-src/sheets.json'), 'utf8'));
const imported = new Set(sheets.forms.map((f) => f.id));
const ids = [...HAND, ...art.filter((a) => !a.folder).map((a) => a.id)].filter((id) => !imported.has(id));

// DETAIL: cuánto píxel de más conserva cada forma. GROW: cuánto más grande se ve que su arte original.
const DETAIL = 1.65;
const GROW = 1.3;
// Ajuste que tenía cada dibujo hecho aparte (los generados lo traen en el manifiesto)
const HAND_FIT = {
  venusaur_mega: 0.37, blastoise_mega: 0.35, scizor_mega: 0.33, blaziken_mega: 0.36, metagross_mega: 0.44,
  garchomp_mega: 0.46, greninja_ash: 0.34, swampert_mega: 0.42, salamence_mega: 0.6, ampharos_mega: 0.38,
  aggron_mega: 0.43, pikachu_gmax: 0.37, charizard_gmax: 0.35, venusaur_gmax: 0.35, blastoise_gmax: 0.35,
  machamp_gmax: 0.3, gengar_gmax: 0.34,
};

const read = (file) => {
  const b = fs.readFileSync(file);
  return PNG.sync.read(b.subarray(0, b.lastIndexOf('IEND') + 8));
};

const dark = (r, g, b) => r * 0.3 + g * 0.59 + b * 0.11 < 62;

function shrink(img, cell, f) {
  const out = Buffer.alloc(img.width * img.height * 4);
  const palette = new Map();
  for (let i = 0; i < img.data.length; i += 4) {
    if (img.data[i + 3] >= 40) palette.set((img.data[i] << 16) | (img.data[i + 1] << 8) | img.data[i + 2], [img.data[i], img.data[i + 1], img.data[i + 2]]);
  }
  const colors = [...palette.values()];
  const nearest = (r, g, b) => {
    let best = null;
    let min = Infinity;
    for (const c of colors) {
      const d = 3 * (c[0] - r) ** 2 + 4 * (c[1] - g) ** 2 + 2 * (c[2] - b) ** 2;
      if (d < min) {
        min = d;
        best = c;
      }
    }
    return best;
  };

  for (let cy = 0; cy + cell <= img.height; cy += cell) {
    for (let cx = 0; cx + cell <= img.width; cx += cell) {
      const small = new Map();
      for (let y = 0; y < cell; y++) {
        for (let x = 0; x < cell; x++) {
          // Se escala alrededor del punto de apoyo (centro, 7/8 de alto) para que no se despegue del piso
          const x0 = (x - cell / 2) / f + cell / 2;
          const y0 = (y - cell * 0.875) / f + cell * 0.875;
          const all = [0, 0, 0, 0];
          const ink = [0, 0, 0, 0];
          for (let sy = Math.floor(y0); sy < y0 + 1 / f; sy++) {
            const wy = Math.min(sy + 1, y0 + 1 / f) - Math.max(sy, y0);
            for (let sx = Math.floor(x0); sx < x0 + 1 / f; sx++) {
              if (sx < 0 || sy < 0 || sx >= cell || sy >= cell) continue;
              const s = ((cy + sy) * img.width + cx + sx) * 4;
              if (img.data[s + 3] < 40) continue;
              // Cada píxel pesa según cuánto de él cae dentro del nuevo
              const w = wy * (Math.min(sx + 1, x0 + 1 / f) - Math.max(sx, x0));
              const rgb = img.data.subarray(s, s + 3);
              for (const sum of dark(rgb[0], rgb[1], rgb[2]) ? [all, ink] : [all]) {
                sum[0] += rgb[0] * w;
                sum[1] += rgb[1] * w;
                sum[2] += rgb[2] * w;
                sum[3] += w;
              }
            }
          }
          if (all[3] < 0.45 / (f * f)) continue;
          // Las líneas finas (ojos, bordes) se conservan en vez de diluirse en el color de al lado
          const sum = ink[3] > all[3] * 0.4 ? ink : all;
          small.set(y * cell + x, nearest(sum[0] / sum[3], sum[1] / sum[3], sum[2] / sum[3]));
        }
      }
      for (const [at, rgb] of small) {
        const x = at % cell;
        const y = Math.floor(at / cell);
        const edge = [[1, 0], [-1, 0], [0, 1], [0, -1]].some(([dx, dy]) => !small.has((y + dy) * cell + x + dx));
        const k = edge && !dark(...rgb) ? 0.55 : 1;
        out.set([rgb[0] * k, rgb[1] * k, rgb[2] * k, 255], ((cy + y) * img.width + cx + x) * 4);
      }
    }
  }
  return out;
}

let done = 0;
for (const id of ids) {
  const meta = manifest[id];
  if (!meta) continue;
  const fit = meta[3] || HAND_FIT[id] || getSpriteFit(id);
  if (fit >= 0.75) continue;
  for (const key of [id, `${id}_shiny`]) {
    const cell = meta[0];
    for (const kind of ['atlas', 'idle']) {
      const file = path.join(pmd, `${key}_${kind}.png`);
      if (!fs.existsSync(file)) continue;
      const img = read(file);
      const next = new PNG({ width: img.width, height: img.height });
      next.data = shrink(img, cell, Math.min(1, fit * DETAIL));
      fs.writeFileSync(file, PNG.sync.write(next, { deflateLevel: 9 }));
    }
    if (Array.isArray(manifest[key])) manifest[key][3] = +(GROW / DETAIL).toFixed(2);
  }
  done++;
}
fs.writeFileSync(manifestPath, JSON.stringify(manifest));
console.log(`${done} formas convertidas`);

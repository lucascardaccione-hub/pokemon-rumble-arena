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
const HAND = ['venusaur_mega', 'blastoise_mega', 'scizor_mega', 'blaziken_mega', 'metagross_mega', 'garchomp_mega',
  'greninja_ash', 'swampert_mega', 'salamence_mega', 'gyarados_mega', 'ampharos_mega', 'aggron_mega', 'pikachu_gmax',
  'charizard_gmax', 'venusaur_gmax', 'blastoise_gmax', 'machamp_gmax', 'gengar_gmax'];
const ids = [...HAND, ...art.filter((a) => !a.folder).map((a) => a.id)];

const read = (file) => {
  const b = fs.readFileSync(file);
  return PNG.sync.read(b.subarray(0, b.lastIndexOf('IEND') + 8));
};

function shrink(img, cell, f) {
  const out = Buffer.alloc(img.width * img.height * 4);
  for (let cy = 0; cy + cell <= img.height; cy += cell) {
    for (let cx = 0; cx + cell <= img.width; cx += cell) {
      const small = new Map();
      for (let y = 0; y < cell; y++) {
        for (let x = 0; x < cell; x++) {
          // Se escala alrededor del punto de apoyo (centro, 7/8 de alto) para que no se despegue del piso
          const x0 = (x - cell / 2) / f + cell / 2;
          const y0 = (y - cell * 0.875) / f + cell * 0.875;
          const colors = new Map();
          let total = 0;
          let solid = 0;
          for (let sy = Math.floor(y0); sy < y0 + 1 / f; sy++) {
            for (let sx = Math.floor(x0); sx < x0 + 1 / f; sx++) {
              total++;
              if (sx < 0 || sy < 0 || sx >= cell || sy >= cell) continue;
              const s = ((cy + sy) * img.width + cx + sx) * 4;
              if (img.data[s + 3] < 40) continue;
              solid++;
              const rgb = img.data.subarray(s, s + 3);
              const key = ((rgb[0] >> 4) << 8) | ((rgb[1] >> 4) << 4) | (rgb[2] >> 4);
              const c = colors.get(key) || { n: 0, rgb };
              c.n++;
              colors.set(key, c);
            }
          }
          if (solid < total * 0.42) continue;
          const best = [...colors.values()].sort((a, b) => b.n - a.n)[0];
          small.set(y * cell + x, best.rgb);
        }
      }
      for (const [at, rgb] of small) {
        const x = at % cell;
        const y = Math.floor(at / cell);
        const edge = [[1, 0], [-1, 0], [0, 1], [0, -1]].some(([dx, dy]) => !small.has((y + dy) * cell + x + dx));
        const k = edge ? 0.45 : 1;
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
  const fit = meta[3] || getSpriteFit(id);
  if (fit >= 0.75) continue;
  for (const key of [id, `${id}_shiny`]) {
    const cell = meta[0];
    for (const kind of ['atlas', 'idle']) {
      const file = path.join(pmd, `${key}_${kind}.png`);
      if (!fs.existsSync(file)) continue;
      const img = read(file);
      const next = new PNG({ width: img.width, height: img.height });
      next.data = shrink(img, cell, fit);
      fs.writeFileSync(file, PNG.sync.write(next, { deflateLevel: 9 }));
    }
    if (Array.isArray(manifest[key])) manifest[key].length = 3; // ya no necesita ajuste de tamaño
  }
  done++;
}
fs.writeFileSync(manifestPath, JSON.stringify(manifest));
console.log(`${done} formas convertidas`);

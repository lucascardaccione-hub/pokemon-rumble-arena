// Dibujo provisorio ORIGINAL (un espíritu de energía dorada) para el personaje secreto,
// hasta que exista su hoja de cuadros. Uso: node scripts/make-secret-placeholder.mjs
import fs from 'node:fs';
import zlib from 'node:zlib';

const ID = 'gotenks';
const CELL = 96;
const SMALL = 48; // se dibuja a la mitad y se amplía x2 (píxel grande)
const COLS = 5;

const COLORS = {
  normal: { line: [110, 60, 10], body: [250, 190, 40], light: [255, 236, 130], eye: [40, 20, 60], aura: [120, 230, 255] },
  shiny: { line: [30, 50, 110], body: [80, 170, 250], light: [190, 235, 255], eye: [30, 20, 50], aura: [255, 200, 90] },
};

// bob: sube y baja; lean: inclinación; fist: alcance del puño; orb: disparo; squash: aplastado
const FRAMES = [
  { bob: 0 }, { bob: -1 }, // reposo
  { bob: -1, lean: 2 }, { bob: 0, lean: 3 }, // caminar
  { lean: -2, fist: -3 }, { lean: 4, fist: 11 }, // golpe
  { lean: 1, fist: 5, orb: true },
  { lean: -5, hurt: true },
  { guard: true },
  { squash: 0.45, hurt: true },
];

function draw(frame, c) {
  const px = Array.from({ length: SMALL * SMALL }, () => null);
  const set = (x, y, color) => {
    x = Math.round(x);
    y = Math.round(y);
    if (x >= 0 && y >= 0 && x < SMALL && y < SMALL) px[y * SMALL + x] = color;
  };
  const disc = (cx, cy, rx, ry, color) => {
    for (let y = -ry; y <= ry; y++)
      for (let x = -rx; x <= rx; x++) if ((x / rx) ** 2 + (y / ry) ** 2 <= 1) set(cx + x, cy + y, color);
  };
  const squash = frame.squash || 1;
  const feet = 42; // 87,5 % de la celda, como el resto de las hojas
  const cy = feet - 11 * squash + (frame.bob || 0);
  const cx = 23 + (frame.lean || 0) * 0.5;
  const lean = frame.lean || 0;

  // llama de energía sobre la cabeza
  if (squash === 1) {
    for (let i = 0; i < 12; i++) {
      const w = Math.max(1, Math.round(7 - i * 0.55));
      disc(cx - lean * (i / 6) + Math.sin(i * 0.9 + (frame.bob || 0)) * 1.5, cy - 8 - i, w, 1, i < 6 ? c.body : c.light);
    }
  }
  disc(cx, cy, 10, Math.round(11 * squash), c.body);
  disc(cx - 2, cy - 3 * squash, 6, Math.round(5 * squash), c.light);
  // ojos
  for (const dx of [1, 6]) {
    if (frame.hurt) {
      set(cx + dx - 1, cy - 1 * squash, c.eye);
      set(cx + dx, cy - 1 * squash, c.eye);
      set(cx + dx + 1, cy - 1 * squash, c.eye);
    } else {
      disc(cx + dx, cy - 2, 1, 2, c.eye);
      set(cx + dx, cy - 3, c.light);
    }
  }
  // puños flotantes
  const reach = frame.fist || 0;
  if (frame.guard) {
    disc(cx + 10, cy - 2, 4, 4, c.body);
    disc(cx + 9, cy + 6, 4, 4, c.body);
  } else {
    disc(cx - 12, cy + 4, 3, 3, c.body);
    disc(cx + 12 + reach, cy + 3, 3, 3, c.light);
  }
  if (frame.orb) disc(cx + 20, cy + 2, 4, 4, c.aura);

  // contorno oscuro
  const out = px.slice();
  for (let y = 0; y < SMALL; y++)
    for (let x = 0; x < SMALL; x++) {
      if (px[y * SMALL + x]) continue;
      const near = [[1, 0], [-1, 0], [0, 1], [0, -1]].some(([dx, dy]) => px[(y + dy) * SMALL + x + dx] && x + dx >= 0 && x + dx < SMALL);
      if (near) out[y * SMALL + x] = c.line;
    }
  return out;
}

const CRC = new Uint32Array(256).map((_, n) => {
  for (let k = 0; k < 8; k++) n = n & 1 ? 0xedb88320 ^ (n >>> 1) : n >>> 1;
  return n >>> 0;
});
function crc(buf) {
  let c = 0xffffffff;
  for (const b of buf) c = CRC[(c ^ b) & 255] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}
function png(width, height, rgba) {
  const chunk = (type, data) => {
    const body = Buffer.concat([Buffer.from(type), data]);
    const out = Buffer.alloc(body.length + 8);
    out.writeUInt32BE(data.length, 0);
    body.copy(out, 4);
    out.writeUInt32BE(crc(body), body.length + 4);
    return out;
  };
  const head = Buffer.alloc(13);
  head.writeUInt32BE(width, 0);
  head.writeUInt32BE(height, 4);
  head.set([8, 6, 0, 0, 0], 8);
  const rows = Buffer.alloc(height * (width * 4 + 1));
  for (let y = 0; y < height; y++) rgba.copy(rows, y * (width * 4 + 1) + 1, y * width * 4, (y + 1) * width * 4);
  return Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    chunk('IHDR', head),
    chunk('IDAT', zlib.deflateSync(rows, { level: 9 })),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

function sheet(frames, cols, colors) {
  const width = CELL * cols;
  const height = CELL * Math.ceil(frames.length / cols);
  const rgba = Buffer.alloc(width * height * 4);
  frames.forEach((frame, i) => {
    const px = draw(frame, colors);
    const ox = (i % cols) * CELL;
    const oy = Math.floor(i / cols) * CELL;
    for (let y = 0; y < CELL; y++)
      for (let x = 0; x < CELL; x++) {
        const color = px[Math.floor(y / 2) * SMALL + Math.floor(x / 2)];
        if (color) rgba.set([...color, 255], ((oy + y) * width + ox + x) * 4);
      }
  });
  return png(width, height, rgba);
}

const root = new URL('../assets/', import.meta.url);
for (const [name, colors] of Object.entries(COLORS)) {
  const key = name === 'shiny' ? `${ID}_shiny` : ID;
  fs.writeFileSync(new URL(`pmd/${key}_atlas.png`, root), sheet(FRAMES, COLS, colors));
  fs.writeFileSync(new URL(`pmd/${key}_idle.png`, root), sheet([FRAMES[0]], 1, colors));
  fs.writeFileSync(new URL(`pixel/${key}_icon.png`, root), sheet([FRAMES[0]], 1, colors));
}

// idle, walk, attack1, attack2, shoot, jump, hurt, guard, faint
const anim = (ids, ms, hit, loop) => [ids, ids.map(() => ms), hit, loop];
const manifestUrl = new URL('pmd/manifest.json', root);
const manifest = JSON.parse(fs.readFileSync(manifestUrl, 'utf8'));
manifest[ID] = [
  CELL,
  COLS,
  [
    anim([0, 1], 320, 0, 1),
    anim([2, 3], 150, 0, 1),
    anim([4, 5, 5], 90, 1, 0),
    anim([4, 5, 0], 100, 1, 0),
    anim([4, 6, 6], 110, 1, 0),
    anim([1], 200, 0, 1),
    anim([7], 220, 0, 0),
    anim([8], 200, 0, 1),
    anim([7, 9], 260, 0, 0),
  ],
  0.62, // tamaño en pantalla
];
fs.writeFileSync(manifestUrl, JSON.stringify(manifest));
console.log('listo: dibujo provisorio de', ID);

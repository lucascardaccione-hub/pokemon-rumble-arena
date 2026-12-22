// Arma las hojas de animación, miniaturas e íconos de las especies de src/data/species.js.
// Paleta indexada y cuadros repetidos guardados una sola vez: una hoja ocupa unos 10 KB en vez de 80.
// Uso: node scripts/build-atlases.mjs <SpriteCollab/sprite> <íconos PokéAPI (n/ y s/)> <parte> <partes>
//      node scripts/build-atlases.mjs transforms <SpriteCollab/sprite> <íconos> <parte> <partes>   (Mega, Primigenias, Gigamax)
//      node scripts/build-atlases.mjs front <SpriteCollab/sprite> <id> ...   (público de los estadios, mirando al frente)
//      node scripts/build-atlases.mjs merge            (une los manifiestos parciales)
//      node scripts/build-atlases.mjs recompress       (recomprime sin pérdida lo que ya existía)

import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { fileURLToPath } from 'node:url';
import { PNG } from 'pngjs';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const pmdDir = path.join(root, 'assets/pmd');
const iconDir = path.join(root, 'assets/pixel');
const manifestPath = path.join(pmdDir, 'manifest.json');
const partPath = (n) => path.join(pmdDir, `manifest.part${n}.json`);

const ROW_FRONT = 0;
const ROW_EAST = 2;
const ACTIONS = {
  idle: ['Idle', 'Walk'],
  walk: ['Walk'],
  attack1: ['QuickStrike', 'Punch', 'Attack', 'Strike'],
  attack2: ['Kick', 'Strike', 'Attack', 'Swing'],
  shoot: ['Shoot', 'SpAttack', 'RearUp', 'Appeal', 'Charge'],
  jump: ['Hop', 'Float', 'Walk'],
  hurt: ['Hurt', 'Pain'],
  guard: ['Charge', 'Idle'],
  faint: ['Faint', 'Laying', 'Sleep', 'Hurt'],
};

// ---------- PNG con paleta ----------
const CRC = new Uint32Array(256).map((_, n) => {
  for (let k = 0; k < 8; k++) n = n & 1 ? 0xedb88320 ^ (n >>> 1) : n >>> 1;
  return n >>> 0;
});
function chunk(type, data) {
  const out = Buffer.alloc(12 + data.length);
  out.writeUInt32BE(data.length, 0);
  out.write(type, 4, 'latin1');
  data.copy(out, 8);
  let c = 0xffffffff;
  for (let i = 4; i < 8 + data.length; i++) c = CRC[(c ^ out[i]) & 255] ^ (c >>> 8);
  out.writeUInt32BE((c ^ 0xffffffff) >>> 0, 8 + data.length);
  return out;
}

function encodePng(rgba, w, h) {
  const px = new Uint32Array(w * h);
  const palette = new Map([[0, 0]]);
  for (let i = 0; i < px.length; i++) {
    const a = rgba[i * 4 + 3];
    const v = a === 0 ? 0 : ((a << 24) | (rgba[i * 4 + 2] << 16) | (rgba[i * 4 + 1] << 8) | rgba[i * 4]) >>> 0;
    px[i] = v;
    if (!palette.has(v)) palette.set(v, palette.size);
  }
  if (palette.size > 256) {
    const png = new PNG({ width: w, height: h });
    png.data.set(rgba);
    return PNG.sync.write(png, { deflateLevel: 9 });
  }
  const bits = palette.size <= 2 ? 1 : palette.size <= 4 ? 2 : palette.size <= 16 ? 4 : 8;
  const stride = Math.ceil((w * bits) / 8);
  const raw = Buffer.alloc((stride + 1) * h);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const bit = x * bits;
      raw[y * (stride + 1) + 1 + (bit >> 3)] |= palette.get(px[y * w + x]) << (8 - bits - (bit & 7));
    }
  }
  const plte = Buffer.alloc(palette.size * 3);
  const trns = Buffer.alloc(palette.size);
  for (const [v, i] of palette) {
    plte[i * 3] = v & 255;
    plte[i * 3 + 1] = (v >>> 8) & 255;
    plte[i * 3 + 2] = (v >>> 16) & 255;
    trns[i] = v >>> 24;
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(w, 0);
  ihdr.writeUInt32BE(h, 4);
  ihdr[8] = bits;
  ihdr[9] = 3;
  return Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    chunk('IHDR', ihdr), chunk('PLTE', plte), chunk('tRNS', trns),
    chunk('IDAT', zlib.deflateSync(raw, { level: 9, memLevel: 9 })), chunk('IEND', Buffer.alloc(0)),
  ]);
}

function readPng(file) {
  if (!fs.existsSync(file)) return null;
  const buf = fs.readFileSync(file);
  return PNG.sync.read(buf.subarray(0, buf.lastIndexOf('IEND') + 8)); // algunos traen bytes sueltos al final
}

function bounds(img, x0 = 0, y0 = 0, w = img.width, h = img.height) {
  let l = w, r = -1, t = h, b = -1;
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      if (img.data[((y0 + y) * img.width + x0 + x) * 4 + 3] > 16) {
        if (x < l) l = x;
        if (x > r) r = x;
        if (y < t) t = y;
        if (y > b) b = y;
      }
    }
  }
  return r < 0 ? null : { l, r, t, b };
}

// ---------- Hoja animada desde SpriteCollab ----------
function readAnimData(dir) {
  const map = new Map();
  for (const [, body] of fs.readFileSync(path.join(dir, 'AnimData.xml'), 'utf8').matchAll(/<Anim>([\s\S]*?)<\/Anim>/g)) {
    const get = (tag) => body.match(new RegExp(`<${tag}>([^<]+)</${tag}>`))?.[1];
    map.set(get('Name'), {
      name: get('Name'), copyOf: get('CopyOf'), fw: +get('FrameWidth'), fh: +get('FrameHeight'),
      hit: get('HitFrame') === undefined ? null : +get('HitFrame'),
      durations: [...body.matchAll(/<Duration>(\d+)<\/Duration>/g)].map((m) => +m[1]),
    });
  }
  for (const [name, a] of map) {
    let t = a;
    for (let i = 0; t?.copyOf && i < 4; i++) t = map.get(t.copyOf);
    if (t) map.set(name, { ...t, name, file: t.name });
  }
  return map;
}

function shadowAnchor(shadow, anim, c, row, fw, fh) {
  if (shadow) {
    for (let y = 0; y < fh; y++) {
      for (let x = 0; x < fw; x++) {
        const i = ((row * fh + y) * shadow.width + c * fw + x) * 4;
        const d = shadow.data;
        if (d[i] === 255 && d[i + 1] === 255 && d[i + 2] === 255 && d[i + 3] > 200) return { ax: x, ay: y + 1 };
      }
    }
  }
  const b = bounds(anim, c * fw, row * fh, fw, fh);
  return b ? { ax: (b.l + b.r) >> 1, ay: b.b } : { ax: fw >> 1, ay: Math.floor(fh * 0.75) };
}

function collectAnimated(dir, fallbackDir, dirRow = ROW_EAST) {
  const from = (file) => [dir, fallbackDir].map((d) => path.join(d, file)).find((f) => fs.existsSync(f));
  const xmlDir = fs.existsSync(path.join(dir, 'AnimData.xml')) ? dir : fallbackDir;
  const data = readAnimData(xmlDir);
  const cache = new Map();
  const has = (a) => a?.fw && from(`${a.file}-Anim.png`);
  const actions = {};
  for (const [key, options] of Object.entries(ACTIONS)) {
    const a = data.get(options.find((o) => has(data.get(o)))) || (has(data.get('Walk')) ? data.get('Walk') : [...data.values()].find(has));
    if (!a) return null;
    if (!cache.has(a.file)) {
      const anim = readPng(from(`${a.file}-Anim.png`));
      const shadowFile = from(`${a.file}-Shadow.png`);
      const shadow = shadowFile && readPng(shadowFile);
      const row = Math.floor(anim.height / a.fh) >= 3 ? dirRow : 0;
      const frames = [];
      for (let c = 0; c < Math.floor(anim.width / a.fw); c++) {
        const b = bounds(anim, c * a.fw, row * a.fh, a.fw, a.fh);
        const { ax, ay } = shadowAnchor(shadow, anim, c, row, a.fw, a.fh);
        frames.push({ img: anim, ox: c * a.fw, oy: row * a.fh, b, ax, ay });
      }
      cache.set(a.file, frames);
    }
    const frames = cache.get(a.file);
    const tick = key.startsWith('attack') || key === 'shoot' ? 0.016 : 0.022;
    actions[key] = {
      frames,
      hit: a.hit === null ? Math.floor(frames.length * 0.45) : Math.min(frames.length - 1, a.hit),
      durations: frames.map((_, i) => Math.round(Math.max(0.025, (a.durations[i] || 4) * tick) * 1000)),
      loop: key === 'idle' || key === 'walk' || key === 'guard' || (key === 'faint' && a.name === 'Sleep'),
    };
  }
  return actions;
}

// Celda que contiene todos los cuadros sin cortar nada (el piso queda siempre a 7/8 de la altura)
function cellFor(actions) {
  let cell = 96;
  for (const { frames } of Object.values(actions)) {
    for (const { b, ax, ay } of frames) {
      if (!b) continue;
      cell = Math.max(cell, 2 * (ax - b.l), 2 * (b.r + 1 - ax), (ay - b.t) / 0.875, (b.b + 1 - ay) / 0.125);
    }
  }
  return Math.min(192, Math.ceil(cell / 16) * 16);
}

function paint(frame, cell) {
  const out = new Uint8Array(cell * cell * 4);
  const { img, ox, oy, b, ax, ay } = frame;
  if (!b) return out;
  for (let y = b.t; y <= b.b; y++) {
    const dy = cell * 0.875 - ay + y;
    if (dy < 0 || dy >= cell) continue;
    for (let x = b.l; x <= b.r; x++) {
      const dx = cell / 2 - ax + x;
      if (dx < 0 || dx >= cell) continue;
      const s = ((oy + y) * img.width + ox + x) * 4;
      if (img.data[s + 3] > 10) out.set(img.data.subarray(s, s + 4), (dy * cell + dx) * 4);
    }
  }
  return out;
}

// ---------- Hoja con poses a partir de un dibujo quieto ----------
const POSES = {
  idle: [1, 160, [[0, 0, 1, 1, 0], [0, -1, 0.98, 1.03, 1], [0, -2, 0.97, 1.04, 1], [0, 0, 1.02, 0.98, 0]]],
  walk: [1, 110, [[1, -2, 1.02, 0.99, 3], [2, 0, 1.04, 0.97, 4], [1, -3, 0.99, 1.03, 2], [0, 0, 1.02, 0.98, 3]]],
  attack1: [0, 80, [[-4, 0, 0.95, 1.04, -4], [7, -2, 1.08, 0.96, 7], [9, -1, 1.1, 0.95, 8], [3, 0, 1.02, 0.99, 2]]],
  attack2: [0, 85, [[-5, 1, 1.04, 0.94, -5], [6, -6, 0.96, 1.09, 6], [10, -3, 1.1, 0.96, 9], [2, 0, 1.01, 1, 2]]],
  shoot: [0, 90, [[-4, 0, 0.96, 1.05, -3], [5, -1, 1.07, 0.97, 6], [3, -1, 1.05, 0.98, 4], [0, 0, 1, 1, 0]]],
  jump: [0, 160, [[0, -5, 0.95, 1.07, 2], [1, -7, 0.98, 1.04, 3]]],
  hurt: [0, 125, [[-6, -2, 0.96, 1.04, -7], [-4, 0, 1.03, 0.96, -5]]],
  guard: [1, 160, [[-2, 1, 1.06, 0.92, -2], [-2, 1, 1.05, 0.93, -2]]],
  faint: [0, 220, [[-5, 2, 1.08, 0.84, -8], [-7, 4, 1.16, 0.72, -12]]],
};

function posedCell(img, box, [dx, dy, sx, sy, shear]) {
  const cell = 96;
  const w0 = box.r - box.l + 1;
  const h0 = box.b - box.t + 1;
  const k = Math.min(1, 74 / Math.max(w0, h0));
  const w = Math.round(w0 * k * sx);
  const h = Math.round(h0 * k * sy);
  const out = new Uint8Array(cell * cell * 4);
  for (let y = 0; y < h; y++) {
    const v = y / Math.max(1, h - 1);
    const py = 84 + dy - h + y;
    if (py < 0 || py >= cell) continue;
    for (let x = 0; x < w; x++) {
      const px = 48 + dx - (w >> 1) + x + Math.round((1 - v) * shear);
      if (px < 0 || px >= cell) continue;
      // El dibujo mira a la izquierda; en el juego todos miran a la derecha
      const s = ((box.t + Math.min(h0 - 1, Math.floor(v * h0))) * img.width + box.l + Math.min(w0 - 1, Math.floor((1 - x / Math.max(1, w - 1)) * w0))) * 4;
      if (img.data[s + 3] > 12) out.set(img.data.subarray(s, s + 4), (py * cell + px) * 4);
    }
  }
  return out;
}

// ---------- Escritura ----------
// Manifiesto por hoja: [celda, columnas, [[cuadros], [duraciones ms], cuadro de impacto, ¿repite?] x 9, ajuste de tamaño]
function writeSheet(key, cell, actions) {
  const cells = [];
  const index = new Map();
  const meta = Object.keys(ACTIONS).map((name) => {
    const a = actions[name];
    const ids = a.cells.map((c) => {
      const k = Buffer.from(c).toString('latin1');
      if (!index.has(k)) {
        index.set(k, cells.length);
        cells.push(c);
      }
      return index.get(k);
    });
    return [ids, a.durations, a.hit, a.loop ? 1 : 0];
  });
  const cols = Math.ceil(Math.sqrt(cells.length));
  const rows = Math.ceil(cells.length / cols);
  const sheet = new Uint8Array(cols * rows * cell * cell * 4);
  cells.forEach((c, i) => {
    for (let y = 0; y < cell; y++) {
      sheet.set(c.subarray(y * cell * 4, (y + 1) * cell * 4), ((Math.floor(i / cols) * cell + y) * cols * cell + (i % cols) * cell) * 4);
    }
  });
  fs.writeFileSync(path.join(pmdDir, `${key}_atlas.png`), encodePng(sheet, cols * cell, rows * cell));
  const still = cells[meta[0][0][0]];
  fs.writeFileSync(path.join(pmdDir, `${key}_idle.png`), encodePng(still, cell, cell));
  return { meta: [cell, cols, meta], still };
}

function writeIcon(key, img) {
  const b = bounds(img);
  const w = b.r - b.l + 1;
  const h = b.b - b.t + 1;
  // Los dibujos grandes se reducen: el ícono se muestra a 96 px como mucho
  const k = Math.min(1, 96 / Math.max(w, h));
  const ow = Math.round(w * k);
  const oh = Math.round(h * k);
  const out = new Uint8Array(ow * oh * 4);
  for (let y = 0; y < oh; y++) {
    for (let x = 0; x < ow; x++) {
      const s = ((b.t + Math.floor(y / k)) * img.width + b.l + Math.floor(x / k)) * 4;
      out.set(img.data.subarray(s, s + 4), (y * ow + x) * 4);
    }
  }
  fs.writeFileSync(path.join(iconDir, `${key}_icon.png`), encodePng(out, ow, oh));
}

// En pantalla la celda mide 2.85 veces la altura del Pokémon: `fit` acomoda los dibujos fuera de escala
function fitFor(still, cell, stage, isStatic) {
  const b = bounds({ data: still, width: cell, height: cell });
  if (!b) return 0;
  const screen = ((px) => (px / cell) * 2.85 * stage.height);
  const h = screen(b.b - b.t + 1);
  const w = screen(b.r - b.l + 1);
  const wanted = 22 + 11 * Math.log2(1 + stage.meters * 1.5);
  if (isStatic) return +(wanted / Math.max(h, w * 0.8)).toFixed(2);
  const k = Math.min(1, 112 / h, 124 / w, (wanted * 1.7) / h);
  return k < 0.97 ? +k.toFixed(2) : h < 17 ? +(17 / h).toFixed(2) : 0;
}

const FORM_ART = { lycanroc_night: ['0745/0001', 10126], lycanroc_dusk: ['0745/0002', 10152] };

async function build(spriteDir, iconSrc, part, parts, transforms = false) {
  const { ALL_POKEMON_FORMS } = await import(`file:///${path.join(root, 'src/data/pokemon.js').replace(/\\/g, '/')}`);
  // Cada forma lleva su carpeta de arte; las Mega y Gigamax usan el tamaño de su Pokémon base
  const art4 = (n) => String(n).padStart(4, '0');
  const todo = (transforms
    ? JSON.parse(fs.readFileSync(path.join(root, 'scripts/transform-art.json'), 'utf8')).map((t) => {
        const base = ALL_POKEMON_FORMS.find((f) => f.id === t.baseId);
        return { id: t.id, height: base.height, meters: base.meters || 1, folderPath: t.folder ? `${art4(t.dex)}/${t.folder}` : null, artId: t.api };
      })
    : ALL_POKEMON_FORMS.filter((f) => f.generated)
  ).filter((_, i) => i % parts === part);
  const manifest = {};
  const statics = [];
  for (const form of todo) {
    const dex = transforms ? 0 : Number(form.dex.slice(1));
    const [folder, artId] = transforms ? [form.folderPath || 'sin-animacion', form.artId] : FORM_ART[form.id] || [String(dex).padStart(4, '0'), dex];
    const normalDir = path.join(spriteDir, folder);
    const shinyDir = path.join(normalDir, FORM_ART[form.id] || transforms ? (transforms ? '0000/0001' : '0001') : '0000/0001');
    const art = { n: readPng(path.join(iconSrc, 'n', `${artId}.png`)), s: readPng(path.join(iconSrc, 's', `${artId}.png`)) };
    art.s ||= art.n;
    const animated = fs.existsSync(path.join(normalDir, 'AnimData.xml')) && collectAnimated(normalDir, normalDir);
    for (const [suffix, v] of [['', 'n'], ['_shiny', 's']]) {
      const key = form.id + suffix;
      let cell = 96;
      let actions;
      if (animated) {
        const own = v === 's' && fs.existsSync(path.join(shinyDir, 'AnimData.xml')) && collectAnimated(shinyDir, normalDir);
        cell = cellFor(animated);
        actions = Object.fromEntries(Object.entries(own || animated).map(([k, a]) => [k, { ...a, cells: a.frames.map((f) => paint(f, cell)) }]));
      } else {
        const box = bounds(art[v]);
        actions = Object.fromEntries(
          Object.entries(POSES).map(([k, [loop, ms, poses]]) => [
            k, { cells: poses.map((p) => posedCell(art[v], box, p)), durations: poses.map(() => ms), hit: 1, loop },
          ])
        );
        if (v === 'n') statics.push(form.id);
      }
      const { meta, still } = writeSheet(key, cell, actions);
      const fit = fitFor(still, cell, form, !animated);
      if (fit) meta.push(fit);
      if (v === 's' && JSON.stringify(meta) === JSON.stringify(manifest[form.id])) manifest[key] = 0;
      else manifest[key] = meta;
      if (art[v]) writeIcon(key, art[v]);
    }
  }
  fs.writeFileSync(partPath(part), JSON.stringify(manifest));
  console.log(`parte ${part}: ${todo.length} formas; con dibujo quieto: ${statics.join(' ')}`);
}

function compactOld(m) {
  if (Array.isArray(m) || m === 0) return m;
  return [
    m.cellSize, m.cols,
    Object.keys(ACTIONS).map((k) => {
      const a = m.actions[k];
      return [Array.from({ length: a.count }, (_, i) => a.start + i), a.durations.map((d) => Math.round(d * 1000)), a.hitFrame, a.loop ? 1 : 0];
    }),
  ];
}

const [mode, ...rest] = process.argv.slice(2);
if (mode === 'merge') {
  const all = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));
  for (const k of Object.keys(all)) all[k] = compactOld(all[k]);
  for (const f of fs.readdirSync(pmdDir).filter((n) => /^manifest\.part\d+\.json$/.test(n))) {
    Object.assign(all, JSON.parse(fs.readFileSync(path.join(pmdDir, f), 'utf8')));
    fs.unlinkSync(path.join(pmdDir, f));
  }
  fs.writeFileSync(manifestPath, JSON.stringify(all));
  console.log(`${Object.keys(all).length} hojas, ${fs.statSync(manifestPath).size} bytes`);
} else if (mode === 'front') {
  const { getPokemonById } = await import('../src/data/pokemon.js');
  for (const id of rest.slice(1)) {
    const dir = path.join(rest[0], getPokemonById(id).dex.slice(1).padStart(4, '0'));
    const cell = paint(collectAnimated(dir, dir, ROW_FRONT).idle.frames[0], 96);
    fs.writeFileSync(path.join(pmdDir, `${id}_front.png`), encodePng(cell, 96, 96));
    console.log(id, JSON.stringify(bounds({ data: cell, width: 96, height: 96 })));
  }
} else if (mode === 'recompress') {
  let before = 0;
  let after = 0;
  for (const dir of [pmdDir, iconDir]) {
    for (const f of fs.readdirSync(dir).filter((n) => n.endsWith('.png'))) {
      const file = path.join(dir, f);
      const old = fs.readFileSync(file);
      const img = PNG.sync.read(old);
      const next = encodePng(img.data, img.width, img.height);
      const check = PNG.sync.read(next);
      for (let i = 0; i < img.data.length; i += 4) {
        const same = img.data[i + 3] === check.data[i + 3] && (img.data[i + 3] === 0 || (img.data[i] === check.data[i] && img.data[i + 1] === check.data[i + 1] && img.data[i + 2] === check.data[i + 2]));
        if (!same) throw new Error(`${f} cambió al recomprimir`);
      }
      before += old.length;
      if (next.length < old.length) fs.writeFileSync(file, next);
      after += Math.min(old.length, next.length);
    }
  }
  console.log(`recomprimido: ${(before / 1e6).toFixed(1)} MB -> ${(after / 1e6).toFixed(1)} MB`);
} else {
  await build(mode === 'transforms' ? rest[0] : mode, mode === 'transforms' ? rest[1] : rest[0], +(mode === 'transforms' ? rest[2] : rest[1]) || 0, +(mode === 'transforms' ? rest[3] : rest[2]) || 1, mode === 'transforms');
}

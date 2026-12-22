// Materiales procedurales: color, relieve (normal map), rugosidad y emisión calculados a partir de ruido.
// Todo es repetible (tileable) y se guarda en caché por estadio y calidad.

import * as THREE from 'three';

export const clamp01 = (v) => (v < 0 ? 0 : v > 1 ? 1 : v);
export const smooth = (a, b, v) => {
  const t = clamp01((v - a) / (b - a));
  return t * t * (3 - 2 * t);
};
const mix = (a, b, t) => a + (b - a) * t;

export function hash(x, y, seed = 0) {
  let h = Math.imul(x, 374761393) + Math.imul(y, 668265263) + Math.imul(seed + 1, 1442695041);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967295;
}

function valueNoise(x, y, period, seed) {
  const xi = Math.floor(x);
  const yi = Math.floor(y);
  const fx = x - xi;
  const fy = y - yi;
  const x0 = ((xi % period) + period) % period;
  const y0 = ((yi % period) + period) % period;
  const x1 = (x0 + 1) % period;
  const y1 = (y0 + 1) % period;
  const sx = fx * fx * (3 - 2 * fx);
  const sy = fy * fy * (3 - 2 * fy);
  return mix(
    mix(hash(x0, y0, seed), hash(x1, y0, seed), sx),
    mix(hash(x0, y1, seed), hash(x1, y1, seed), sx),
    sy
  );
}

// u, v en 0..1 (repetible); freq entero
export function fbm(u, v, freq, octaves = 4, seed = 0) {
  let sum = 0;
  let amp = 0.5;
  let norm = 0;
  let f = freq;
  for (let i = 0; i < octaves; i++) {
    sum += valueNoise(u * f, v * f, f, seed + i * 17) * amp;
    norm += amp;
    amp *= 0.5;
    f *= 2;
  }
  return sum / norm;
}

// Celdas de Voronoi: devuelve distancia al borde e identificador de la celda más cercana
const cell = { edge: 0, id: 0, f1: 0 };
function worley(u, v, freq, seed = 0) {
  const x = u * freq;
  const y = v * freq;
  const xi = Math.floor(x);
  const yi = Math.floor(y);
  let f1 = 9;
  let f2 = 9;
  let id = 0;
  for (let j = -1; j <= 1; j++) {
    for (let i = -1; i <= 1; i++) {
      const cx = (((xi + i) % freq) + freq) % freq;
      const cy = (((yi + j) % freq) + freq) % freq;
      const r = hash(cx, cy, seed);
      const dx = xi + i + 0.15 + r * 0.7 - x;
      const dy = yi + j + 0.15 + hash(cx, cy, seed + 5) * 0.7 - y;
      const d = Math.sqrt(dx * dx + dy * dy);
      if (d < f1) {
        f2 = f1;
        f1 = d;
        id = r;
      } else if (d < f2) f2 = d;
    }
  }
  cell.edge = f2 - f1;
  cell.id = id;
  cell.f1 = f1;
  return cell;
}

function canvasTexture(data, size, srgb) {
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  c.getContext('2d').putImageData(new ImageData(data, size, size), 0, 0);
  const tex = new THREE.CanvasTexture(c);
  if (srgb) tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.anisotropy = 8;
  return tex;
}

// shade(u, v, o) escribe en o: r g b (0..255), h (altura), rough, metal, er eg eb (emisión)
function bakeSurface(size, shade, relief) {
  const n = size * size;
  const col = new Uint8ClampedArray(n * 4);
  const orm = new Uint8ClampedArray(n * 4);
  const emi = new Uint8ClampedArray(n * 4);
  const height = new Float32Array(n);
  const o = {};
  let glows = false;
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      o.r = o.g = o.b = 128;
      o.h = 0;
      o.rough = 0.8;
      o.metal = 0;
      o.er = o.eg = o.eb = 0;
      shade(x / size, y / size, o);
      const i = y * size + x;
      const k = i * 4;
      height[i] = o.h;
      col[k] = o.r;
      col[k + 1] = o.g;
      col[k + 2] = o.b;
      orm[k] = 255;
      orm[k + 1] = o.rough * 255;
      orm[k + 2] = o.metal * 255;
      emi[k] = o.er;
      emi[k + 1] = o.eg;
      emi[k + 2] = o.eb;
      if (o.er + o.eg + o.eb > 0) glows = true;
      col[k + 3] = orm[k + 3] = emi[k + 3] = 255;
    }
  }
  const nor = new Uint8ClampedArray(n * 4);
  const s = (relief * size) / 256;
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const dx = (height[y * size + ((x + 1) % size)] - height[y * size + ((x + size - 1) % size)]) * s;
      const dy = (height[((y + 1) % size) * size + x] - height[((y + size - 1) % size) * size + x]) * s;
      const inv = 1 / Math.sqrt(dx * dx + dy * dy + 1);
      const k = (y * size + x) * 4;
      nor[k] = (-dx * inv * 0.5 + 0.5) * 255;
      nor[k + 1] = (dy * inv * 0.5 + 0.5) * 255;
      nor[k + 2] = (inv * 0.5 + 0.5) * 255;
      nor[k + 3] = 255;
    }
  }
  return {
    map: canvasTexture(col, size, true),
    normalMap: canvasTexture(nor, size, false),
    ormMap: canvasTexture(orm, size, false),
    emissiveMap: glows ? canvasTexture(emi, size, true) : null,
  };
}

const paint = (o, r, g, b, k = 1) => {
  o.r = r * k;
  o.g = g * k;
  o.b = b * k;
};

const RECIPES = {
  // Pista sintética pulida del estadio de Liga
  court: {
    relief: 1.6,
    shade(u, v, o) {
      const gx = Math.abs(((u * 4) % 1) - 0.5);
      const gy = Math.abs(((v * 4) % 1) - 0.5);
      const seam = smooth(0.488, 0.497, Math.max(gx, gy));
      const grain = fbm(u, v, 64, 2, 3);
      const wear = fbm(u, v, 5, 4, 9);
      const scuff = smooth(0.62, 0.78, fbm(u, v * 5 % 1, 8, 4, 21));
      const tone = 0.86 + (hash(Math.floor(u * 4), Math.floor(v * 4), 2) - 0.5) * 0.1 + (wear - 0.5) * 0.3 + (grain - 0.5) * 0.14;
      paint(o, 38, 66, 112, tone * (1 - seam * 0.55));
      o.h = grain * 0.12 - seam * 0.9;
      o.rough = 0.26 + wear * 0.24 + scuff * 0.25 + seam * 0.3;
      o.metal = 0.05;
    },
  },
  concrete: {
    relief: 1.4,
    shade(u, v, o) {
      const n = fbm(u, v, 6, 5, 4);
      const pit = smooth(0.7, 0.85, fbm(u, v, 48, 2, 8));
      const stain = fbm(u, 0.5, 14, 3, 12) * smooth(0.2, 0.9, fbm(u, v, 3, 3, 30));
      paint(o, 112, 120, 134, 0.62 + n * 0.5 - pit * 0.18 - stain * 0.22);
      o.h = n * 0.5 - pit * 0.6;
      o.rough = 0.82;
    },
  },
  // Basalto agrietado con magma asomando entre las placas
  basalt: {
    relief: 3.4,
    shade(u, v, o) {
      const wu = u + (fbm(u, v, 5, 3, 2) - 0.5) * 0.09;
      const wv = v + (fbm(u, v, 5, 3, 7) - 0.5) * 0.09;
      const c = worley(wu, wv, 5, 3);
      const crack = 1 - smooth(0.02, 0.13, c.edge);
      const n = fbm(u, v, 9, 5, 5);
      const heat = smooth(0.46, 0.68, fbm(u, v, 3, 3, 40));
      paint(o, 74, 66, 64, 0.5 + n * 0.75 + (c.id - 0.5) * 0.22 - crack * 0.35);
      o.h = Math.min(c.edge * 2.6, 0.8) + n * 0.55;
      o.rough = 0.72 + n * 0.25;
      const e = crack * heat;
      o.er = 255 * e;
      o.eg = 96 * e * e;
      o.eb = 18 * e * e;
    },
  },
  // Chapa antideslizante de la central
  plate: {
    relief: 2.6,
    shade(u, v, o) {
      const cx = u * 20;
      const cy = v * 20;
      const odd = (Math.floor(cx) + Math.floor(cy)) % 2 === 0;
      const lx = (cx % 1) - 0.5;
      const ly = (cy % 1) - 0.5;
      const a = odd ? lx + ly : lx - ly;
      const b = odd ? lx - ly : lx + ly;
      const tread = 1 - smooth(0.55, 1, (a * a) / 0.2 + (b * b) / 0.012);
      const gx = Math.abs(((u * 2) % 1) - 0.5);
      const gy = Math.abs(((v * 2) % 1) - 0.5);
      const seam = smooth(0.488, 0.495, Math.max(gx, gy));
      const bolt = 1 - smooth(0.014, 0.02, Math.hypot(gx - 0.465, gy - 0.465));
      const grime = fbm(u, v, 5, 5, 11);
      const rust = smooth(0.6, 0.78, fbm(u, v, 7, 4, 19));
      const tone = 0.7 + tread * 0.35 + (grime - 0.5) * 0.7 - seam * 0.6 + bolt * 0.25;
      paint(o, mix(112, 128, rust), mix(122, 84, rust), mix(136, 58, rust), tone);
      o.h = tread * 0.7 - seam * 1.2 + bolt * 0.9;
      o.rough = 0.3 + grime * 0.32 + rust * 0.4;
      o.metal = 0.85 - rust * 0.6;
    },
  },
  panel: {
    relief: 2,
    shade(u, v, o) {
      const rib = Math.abs(((u * 14) % 1) - 0.5) * 2;
      const gy = Math.abs(((v * 2) % 1) - 0.5);
      const seam = smooth(0.485, 0.495, gy);
      const grime = fbm(u, v, 4, 5, 6);
      const drip = fbm(u, 0.3, 24, 3, 15) * (v % 0.5) * 2;
      paint(o, 78, 92, 112, 0.65 + grime * 0.45 - seam * 0.4 - drip * 0.3);
      o.h = smooth(0.3, 0.7, rib) * 0.8 - seam;
      o.rough = 0.45 + grime * 0.3;
      o.metal = 0.6;
    },
  },
  // Tierra seca y arenisca
  sand: {
    relief: 2.6,
    shade(u, v, o) {
      const wu = u + (fbm(u, v, 6, 3, 1) - 0.5) * 0.07;
      const c = worley(wu, v + (fbm(u, v, 6, 3, 8) - 0.5) * 0.07, 6, 9);
      const crack = 1 - smooth(0.015, 0.09, c.edge);
      const n = fbm(u, v, 7, 5, 3);
      const grit = fbm(u, v, 80, 2, 13);
      paint(o, 178, 124, 80, 0.62 + n * 0.5 + (grit - 0.5) * 0.24 + (c.id - 0.5) * 0.12 - crack * 0.42);
      o.h = Math.min(c.edge * 2, 0.55) + n * 0.5 + grit * 0.12;
      o.rough = 0.94;
    },
  },
  cliff: {
    relief: 3.6,
    shade(u, v, o) {
      const warp = fbm(u, v, 4, 4, 5);
      const strata = fbm(0.5, v + warp * 0.06, 22, 3, 7);
      const n = fbm(u, v, 8, 5, 2);
      const vert = Math.abs(fbm(u, v * 0.5, 12, 4, 17) - 0.5) * 2;
      paint(o, 196, 188, 180, 0.45 + strata * 0.4 + n * 0.35 - (1 - smooth(0.02, 0.2, vert)) * 0.25);
      o.h = strata * 0.9 + n * 0.8 + smooth(0, 0.3, vert) * 0.4;
      o.rough = 0.95;
    },
  },
  // Losas antiguas con musgo en las juntas
  flagstone: {
    relief: 3,
    shade(u, v, o) {
      const rows = 5;
      const row = Math.floor(v * rows);
      const off = (row % 2) * 0.5 + hash(0, row, 4) * 0.2;
      const bu = (((u * 4 + off) % 4) + 4) % 4;
      const col = Math.floor(bu);
      const ex = Math.min(bu % 1, 1 - (bu % 1)) / 4;
      const ey = Math.min((v * rows) % 1, 1 - ((v * rows) % 1)) / rows;
      const wob = (fbm(u, v, 14, 3, 6) - 0.5) * 0.02;
      const joint = 1 - smooth(0.004, 0.017, Math.min(ex, ey) + wob);
      const n = fbm(u, v, 9, 5, 12);
      const moss = clamp01(joint * 1.1 * smooth(0.3, 0.6, fbm(u, v, 5, 3, 33)) + smooth(0.6, 0.74, fbm(u, v, 5, 5, 22)));
      const tone = 0.62 + n * 0.46 + (hash(col, row, 8) - 0.5) * 0.2 - joint * 0.35;
      paint(o, mix(206, 74, moss), mix(200, 124, moss), mix(182, 48, moss), tone);
      o.h = (1 - joint) * 0.8 + n * 0.35 + moss * fbm(u, v, 60, 2, 3) * 0.5;
      o.rough = mix(0.62, 0.97, moss);
    },
  },
  // Obsidiana pulida con vetas astrales
  obsidian: {
    relief: 2.2,
    shade(u, v, o) {
      const wu = u + (fbm(u, v, 3, 3, 3) - 0.5) * 0.12;
      const wv = v + (fbm(u, v, 3, 3, 4) - 0.5) * 0.12;
      const c = worley(wu, wv, 4, 14);
      const vein = 1 - smooth(0.0, 0.035, c.edge);
      const n = fbm(u, v, 6, 5, 9);
      const live = smooth(0.42, 0.64, fbm(u, v, 3, 3, 51));
      paint(o, 58, 42, 92, 0.5 + n * 0.5 + (c.id - 0.5) * 0.4);
      o.h = c.id * 0.5 + n * 0.18 - vein * 0.6;
      o.rough = 0.1 + n * 0.16 + vein * 0.2;
      o.metal = 0.25;
      const e = vein * live;
      o.er = 214 * e;
      o.eg = 70 * e;
      o.eb = 255 * e;
    },
  },
  // Lava viva: costra oscura sobre magma
  lava: {
    relief: 2,
    shade(u, v, o) {
      const wu = u + (fbm(u, v, 4, 4, 1) - 0.5) * 0.24;
      const wv = v + (fbm(u, v, 4, 4, 2) - 0.5) * 0.24;
      const c = worley(wu, wv, 4, 6);
      const n = fbm(u, v, 8, 5, 3);
      const hot = clamp01(1 - smooth(0, 0.36, c.edge + (n - 0.42) * 0.5));
      paint(o, 255 * Math.min(1, 0.2 + hot * 1.15), 14 + 176 * hot * hot, 4 + 60 * hot ** 4);
      o.h = 1 - hot + n * 0.4;
    },
  },
  bark: {
    relief: 3,
    shade(u, v, o) {
      const f = fbm(u, v * 0.25, 16, 4, 5);
      paint(o, 120, 82, 50, 0.5 + f * 0.7);
      o.h = f;
      o.rough = 0.95;
    },
  },
};

const cache = new Map();

export function getSurface(name, size) {
  const key = `${name}_${size}`;
  if (!cache.has(key)) cache.set(key, bakeSurface(size, RECIPES[name].shade, RECIPES[name].relief));
  return cache.get(key);
}

export function surfaceMaterial(name, size, opts = {}) {
  const s = getSurface(name, size);
  const { emissiveIntensity = 1.6, normal = 1, ...rest } = opts;
  const mat = new THREE.MeshStandardMaterial({
    map: s.map,
    normalMap: s.normalMap,
    roughnessMap: s.ormMap,
    metalnessMap: s.ormMap,
    roughness: 1,
    metalness: 1,
    ...rest,
  });
  mat.normalScale.set(normal, normal);
  if (s.emissiveMap) {
    mat.emissiveMap = s.emissiveMap;
    mat.emissive.set(0xffffff);
    mat.emissiveIntensity = emissiveIntensity;
  }
  return mat;
}

// UV en unidades del mundo: las texturas no se estiran y los bloques vecinos encajan sin costuras
export function worldUV(geo, ox, oy, oz, scale) {
  const pos = geo.attributes.position;
  const nor = geo.attributes.normal;
  const uv = geo.attributes.uv;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i) + ox;
    const y = pos.getY(i) + oy;
    const z = pos.getZ(i) + oz;
    const ax = Math.abs(nor.getX(i));
    const ay = Math.abs(nor.getY(i));
    const az = Math.abs(nor.getZ(i));
    if (ay >= ax && ay >= az) uv.setXY(i, x / scale, -z / scale);
    else if (az >= ax) uv.setXY(i, x / scale, y / scale);
    else uv.setXY(i, z / scale, y / scale);
  }
  uv.needsUpdate = true;
  return geo;
}

// ---------------------------------------------------------------- texturas sueltas

export function cachedCanvas(key, w, h, draw, { repeat = false } = {}) {
  if (cache.has(key)) return cache.get(key);
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  draw(c.getContext('2d'), w, h);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  if (repeat) {
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
  }
  cache.set(key, tex);
  return tex;
}

export function glowTexture() {
  return cachedCanvas('glow', 128, 128, (ctx) => {
    const g = ctx.createRadialGradient(64, 64, 0, 64, 64, 64);
    g.addColorStop(0, 'rgba(255,255,255,1)');
    g.addColorStop(0.18, 'rgba(255,255,255,0.55)');
    g.addColorStop(0.5, 'rgba(255,255,255,0.13)');
    g.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 128, 128);
  });
}

function pixelCanvas(key, w, h, fn) {
  return cachedCanvas(key, w, h, (ctx) => {
    const img = ctx.createImageData(w, h);
    const px = [0, 0, 0, 255];
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        px[3] = 255;
        fn(x / w, y / h, px);
        img.data.set(px, (y * w + x) * 4);
      }
    }
    ctx.putImageData(img, 0, 0);
  });
}

export function puffTexture() {
  return pixelCanvas('puff', 256, 256, (u, v, p) => {
    const d = Math.hypot(u - 0.5, (v - 0.5) * 1.35) * 2;
    const n = fbm(u, v, 4, 5, 3);
    const a = smooth(1, 0.15, d + (0.55 - n) * 1.1);
    const shade = 200 + 55 * smooth(0.75, 0.2, v + (n - 0.5) * 0.4);
    p[0] = p[1] = p[2] = shade;
    p[3] = a * 235;
  });
}

const lerp3 = (a, b, t) => [mix(a[0], b[0], t), mix(a[1], b[1], t), mix(a[2], b[2], t)];

// Cielos: gradiente atmosférico con nubes de ruido. El horizonte queda en v = 0.66
const SKIES = {
  indigo: { top: [4, 9, 26], mid: [16, 34, 82], low: [52, 74, 140], cloud: [40, 58, 110], amount: 0.45, stars: true },
  volcano: { top: [14, 7, 9], mid: [62, 20, 14], low: [232, 92, 30], cloud: [30, 14, 13], amount: 0.95 },
  powerplant: { top: [6, 11, 22], mid: [18, 32, 54], low: [54, 80, 104], cloud: [16, 26, 44], amount: 0.9 },
  rockcanyon: { top: [52, 98, 164], mid: [136, 166, 196], low: [255, 206, 146], cloud: [255, 226, 192], amount: 0.42 },
  skypillar: { top: [40, 110, 190], mid: [122, 184, 226], low: [255, 238, 206], cloud: [255, 255, 255], amount: 0.6 },
  seafoam: { top: [28, 80, 140], mid: [110, 180, 220], low: [224, 246, 255], cloud: [255, 255, 255], amount: 0.7 },
  moonlight: { top: [3, 4, 18], mid: [22, 22, 62], low: [92, 70, 130], cloud: [130, 110, 190], amount: 0.35, stars: true },
  safari: { top: [50, 120, 170], mid: [150, 205, 190], low: [240, 248, 200], cloud: [255, 255, 240], amount: 0.5 },
  beach: { top: [46, 36, 96], mid: [214, 92, 96], low: [255, 190, 92], cloud: [255, 140, 110], amount: 0.55 },
  distortion: { top: [7, 4, 20], mid: [44, 14, 86], low: [104, 34, 132], cloud: [190, 60, 210], amount: 0.55, stars: true, nebula: true },
};

export function skyTexture(stageId, low) {
  const s = SKIES[stageId] || SKIES.indigo;
  const w = low ? 512 : 1024;
  return pixelCanvas(`sky_${stageId}_${w}`, w, w / 2, (u, v, p) => {
    const h = clamp01(v / 0.66);
    let c = h < 0.6 ? lerp3(s.top, s.mid, h / 0.6) : lerp3(s.mid, s.low, (h - 0.6) / 0.4);
    if (v > 0.66) c = lerp3(s.low, s.mid, smooth(0.66, 0.85, v));
    if (s.stars) {
      const sx = Math.round(u * w);
      const sy = Math.round((v * w) / 2);
      const r = hash(sx, sy, 77);
      if (r > 0.9988) c = lerp3(c, [255, 255, 255], 0.35 + hash(sx, sy, 3) * 0.6);
    }
    const stretch = s.nebula ? 1 : 2.6;
    const n = fbm(u, (v * stretch) % 1, 5, 6, 8) * 0.75 + fbm(u, v, 3, 3, 19) * 0.25;
    let k = smooth(0.7 - s.amount * 0.3, 0.86 - s.amount * 0.14, n) * smooth(0.75, 0.5, v);
    if (s.nebula) {
      const n2 = fbm(u, v, 4, 5, 61);
      c = lerp3(c, [36, 120, 200], smooth(0.52, 0.8, n2) * 0.55);
      k *= 0.7;
    }
    const lit = lerp3(s.cloud, s.low, smooth(0.35, 0.95, h) * 0.45);
    c = lerp3(c, lit, k * 0.85);
    p[0] = c[0];
    p[1] = c[1];
    p[2] = c[2];
  });
}

// Mapa de reflejos: cielo, horizonte y suelo más dos focos para que el metal tenga brillo creíble
export function environmentCanvas(stageId) {
  const s = SKIES[stageId] || SKIES.indigo;
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 128;
  const ctx = c.getContext('2d');
  const css = (a, k = 1) => `rgb(${a.map((v) => Math.min(255, Math.round(v * k))).join(',')})`;
  const g = ctx.createLinearGradient(0, 0, 0, 128);
  g.addColorStop(0, css(s.top, 1.5));
  g.addColorStop(0.35, css(s.mid, 1.3));
  g.addColorStop(0.5, css(s.low, 1.1));
  g.addColorStop(0.54, css(s.mid, 0.5));
  g.addColorStop(1, css(s.top, 0.5));
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 256, 128);
  ctx.fillStyle = 'rgba(255,255,255,0.95)';
  for (const [x, y, w] of [[40, 20, 26], [110, 14, 34], [190, 22, 26]]) ctx.fillRect(x, y, w, 7);
  return c;
}

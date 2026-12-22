// Animador de Atlas Multi-Acción GBA (PMDCollab) con soporte para Skins Normales y Shiny oficiales.

import { assetUrl } from '../assetUrl.js';

let manifestPromise = null;
let manifestData = null;
const atlasImageCache = new Map(); // atlasKey -> promesa en curso o resuelta
const readyImages = new Map(); // atlasKey -> imagen ya cargada

const wait = (ms) => new Promise((r) => setTimeout(r, ms));

// Reintenta con espera creciente: un corte breve de red no puede dejar un sprite roto para siempre
async function withRetry(task, tries = 4) {
  for (let i = 0; ; i++) {
    try {
      return await task();
    } catch (err) {
      if (i >= tries - 1) throw err;
      await wait(400 * 2 ** i);
    }
  }
}

// manifest.json viene compacto: [celda, columnas, [[cuadros], [ms], cuadro de impacto, ¿repite?] por acción, ajuste de tamaño]
// y 0 cuando la versión Shiny usa los mismos cuadros que la normal
const ACTION_KEYS = ['idle', 'walk', 'attack1', 'attack2', 'shoot', 'jump', 'hurt', 'guard', 'faint'];
const metaCache = new Map();

function getSheetMeta(key) {
  if (metaCache.has(key)) return metaCache.get(key);
  const row = manifestData[key] || manifestData[key.replace(/_shiny$/, '')];
  if (!row) return null;
  const [cellSize, cols, list, fit] = row;
  const actions = {};
  list.forEach(([frames, ms, hitFrame, loop], i) => {
    const durations = ms.map((d) => d / 1000);
    actions[ACTION_KEYS[i]] = {
      frames, durations, hitFrame, loop: Boolean(loop), count: frames.length, totalDuration: durations.reduce((a, b) => a + b, 0),
    };
  });
  const meta = { cellSize, cols, anchorYRatio: 0.125, fit: fit || 0, actions };
  metaCache.set(key, meta);
  return meta;
}

export function getSpriteManifest() {
  if (!manifestPromise) {
    manifestPromise = withRetry(() =>
      fetch(assetUrl('pmd/manifest.json')).then((r) => (r.ok ? r.json() : Promise.reject(new Error(String(r.status)))))
    ).then((m) => (manifestData = m));
    manifestPromise.catch(() => {
      manifestPromise = null;
    });
  }
  return manifestPromise;
}

function loadAtlasImage(atlasKey) {
  if (atlasImageCache.has(atlasKey)) {
    return atlasImageCache.get(atlasKey);
  }
  const p = withRetry(
    () =>
      new Promise((resolve, reject) => {
        const img = new Image();
        img.decoding = 'async';
        img.onload = () => resolve(img);
        img.onerror = () => reject(new Error(`No cargó ${atlasKey}`));
        img.src = assetUrl(`pmd/${atlasKey}_atlas.png`);
      })
  );
  atlasImageCache.set(atlasKey, p);
  p.then(
    (img) => readyImages.set(atlasKey, img),
    () => atlasImageCache.delete(atlasKey) // el próximo pedido vuelve a intentarlo
  );
  return p;
}

// Miniatura quieta de 1,5 KB: se ve al instante mientras llega la hoja de animación completa (~78 KB)
const stills = new Map();
export function getStillFrame(key) {
  let img = stills.get(key);
  if (!img) {
    img = new Image();
    img.onerror = () => stills.delete(key);
    img.src = assetUrl(`pmd/${key}_idle.png`);
    stills.set(key, img);
  }
  if (!img.complete || !img.naturalWidth) return null;
  return { image: img, sx: 0, sy: 0, sw: img.naturalWidth, sh: img.naturalHeight, anchorYRatio: 0.125 };
}

// Cuánto agrandar la celda para que el Pokémon llene un recuadro, según lo que ocupa su dibujo
const framings = new Map();
export function getFraming(key) {
  if (framings.has(key)) return framings.get(key);
  const still = getStillFrame(key);
  if (!still) return null;
  const { sw: w, sh: h } = still;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  ctx.drawImage(still.image, 0, 0);
  const { data } = ctx.getImageData(0, 0, w, h);
  let top = h;
  let side = 1;
  for (let i = 3; i < data.length; i += 4) {
    if (data[i] < 20) continue;
    const x = (i >> 2) % w;
    top = Math.min(top, Math.floor((i >> 2) / w));
    side = Math.max(side, Math.abs(x + 0.5 - w / 2));
  }
  const foot = h * 0.875;
  const zoom = Math.min(3.4, (0.72 * h) / Math.max(1, foot - top), (0.47 * w) / side);
  framings.set(key, zoom);
  return zoom;
}

// ¿Ya se puede dibujar esta forma? Si no, la pide para que esté lista cuanto antes
export function isSpriteReady(pokemonId, isShiny = false) {
  const key = isShiny ? `${pokemonId}_shiny` : pokemonId;
  if (readyImages.has(key) && manifestData) return true;
  getSpriteManifest().catch(() => {});
  loadAtlasImage(key).catch(() => {});
  return false;
}

// Precarga formas concretas para que el cambio de sprite sea inmediato en plena cinemática
export function preloadSprites(spriteIds, isShiny = false) {
  getSpriteManifest().catch(() => {});
  for (const id of spriteIds) {
    if (id) loadAtlasImage(isShiny ? `${id}_shiny` : id).catch(() => {});
  }
}

export class FighterSpriteAnimator {
  constructor() {
    this.atlasKey = null;
    this.meta = null;
    this.image = null;
  }

  async loadPokemon(pokemonId, isShiny = false) {
    const key = isShiny ? `${pokemonId}_shiny` : pokemonId;
    if (this.atlasKey === key && (this.image || this.loading)) return;
    this.atlasKey = key;
    // Ya cargado: el cambio se ve en este mismo cuadro
    if (readyImages.has(key) && manifestData) {
      this.meta = getSheetMeta(key);
      this.image = readyImages.get(key);
      this.loading = false;
      return;
    }
    this.loading = true;
    try {
      const [, img] = await Promise.all([getSpriteManifest(), loadAtlasImage(key)]);
      if (this.atlasKey === key) {
        this.meta = getSheetMeta(key);
        this.image = img;
        this.loading = false;
      }
    } catch {
      if (this.atlasKey === key) {
        this.atlasKey = null; // permite que el próximo cuadro lo vuelva a pedir
        this.loading = false;
      }
    }
  }

  getFrameRect(actionKey, actionElapsed) {
    if (!this.meta || !this.image) return null;
    const anim = this.meta.actions[actionKey] || this.meta.actions.idle;
    if (!anim) return null;

    let localIdx = 0;
    if (anim.count > 1 && anim.totalDuration > 0) {
      let t = anim.loop
        ? actionElapsed % anim.totalDuration
        : Math.min(actionElapsed, anim.totalDuration - 0.001);

      for (let i = 0; i < anim.durations.length; i++) {
        if (t <= anim.durations[i]) {
          localIdx = i;
          break;
        }
        t -= anim.durations[i];
        localIdx = i;
      }
    }

    const globalCell = anim.frames[localIdx];
    const col = globalCell % this.meta.cols;
    const row = Math.floor(globalCell / this.meta.cols);
    const cell = this.meta.cellSize || 96;

    return {
      image: this.image,
      sx: col * cell,
      sy: row * cell,
      sw: cell,
      sh: cell,
      anchorYRatio: this.meta.anchorYRatio || 0.125,
    };
  }
}

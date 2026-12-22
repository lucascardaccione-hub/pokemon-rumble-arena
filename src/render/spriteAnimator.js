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

export function preloadAllRosterSprites(roster) {
  preloadSprites(roster.map((p) => p.id));
  preloadSprites(roster.map((p) => p.id), true);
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
      this.meta = manifestData[key] || manifestData[pokemonId];
      this.image = readyImages.get(key);
      this.loading = false;
      return;
    }
    this.loading = true;
    try {
      const [manifest, img] = await Promise.all([getSpriteManifest(), loadAtlasImage(key)]);
      if (this.atlasKey === key) {
        this.meta = manifest[key] || manifest[pokemonId];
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

    const globalCell = anim.start + localIdx;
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

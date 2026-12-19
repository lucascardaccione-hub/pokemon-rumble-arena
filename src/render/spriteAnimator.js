// Animador de Atlas Multi-Acción GBA (PMDCollab) con soporte para Skins Normales y Shiny oficiales.

let manifestPromise = null;
const atlasImageCache = new Map();

export function getSpriteManifest() {
  if (!manifestPromise) {
    manifestPromise = fetch('./assets/pmd/manifest.json').then((r) => r.json());
  }
  return manifestPromise;
}

function loadAtlasImage(atlasKey) {
  if (atlasImageCache.has(atlasKey)) {
    return atlasImageCache.get(atlasKey);
  }
  const p = new Promise((resolve, reject) => {
    const img = new Image();
    img.decoding = 'async';
    img.onload = () => resolve(img);
    img.onerror = reject;
    img.src = `./assets/pmd/${atlasKey}_atlas.png`;
  });
  atlasImageCache.set(atlasKey, p);
  return p;
}

export function preloadAllRosterSprites(roster) {
  getSpriteManifest();
  for (const p of roster) {
    loadAtlasImage(p.id);
    loadAtlasImage(`${p.id}_shiny`);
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
    if (this.atlasKey === key && this.image) return;
    this.atlasKey = key;
    const [manifest, img] = await Promise.all([
      getSpriteManifest(),
      loadAtlasImage(key),
    ]);
    if (this.atlasKey === key) {
      this.meta = manifest[key] || manifest[pokemonId];
      this.image = img;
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

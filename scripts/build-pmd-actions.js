// Construye los 44 Atlas Multi-Acción GBA normales + 44 Atlas Shiny oficiales (`<id>_shiny_atlas.png`)
// cubriendo todas las fases evolutivas (Básica -> Media -> Final) de las 16 líneas Pokémon,
// incluyendo animación de derrota (`faint`) e íconos normales y Shiny.

import fs from 'node:fs';
import path from 'node:path';
import https from 'node:https';
import { fileURLToPath } from 'node:url';
import { PNG } from 'pngjs';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const outDir = path.join(__dirname, '..', 'assets', 'pmd');
const iconDir = path.join(__dirname, '..', 'assets', 'pixel');
fs.mkdirSync(outDir, { recursive: true });
fs.mkdirSync(iconDir, { recursive: true });

const CELL = 96;
const ANCHOR_X = 48;
const ANCHOR_Y = 84;
const ROW_EAST = 2;

const BASE_ACTIONS = {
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

function makePmd(key, dexNum) {
  const dexPath = String(dexNum).padStart(4, '0');
  return { key, dexNum, dexPath, shinyPath: `${dexPath}/0000/0001` };
}

function makeFormPmd(key, dexPath, shinyPath, pokeApiId) {
  return { key, dexNum: pokeApiId, dexPath, shinyPath };
}

const POKEMON_PMD = [
  // 1. Línea Bulbasaur
  makePmd('bulbasaur', 1),
  makePmd('ivysaur', 2),
  makePmd('venusaur', 3),
  // 2. Línea Charmander
  makePmd('charmander', 4),
  makePmd('charmeleon', 5),
  makePmd('charizard', 6),
  // 3. Línea Squirtle
  makePmd('squirtle', 7),
  makePmd('wartortle', 8),
  makePmd('blastoise', 9),
  // 4. Línea Pichu / Pikachu / Raichu
  makePmd('pichu', 172),
  makePmd('pikachu', 25),
  makePmd('raichu', 26),
  // 5. Línea Abra
  makePmd('abra', 63),
  makePmd('kadabra', 64),
  makePmd('alakazam', 65),
  // 6. Línea Machop
  makePmd('machop', 66),
  makePmd('machoke', 67),
  makePmd('machamp', 68),
  // 7. Línea Gastly
  makePmd('gastly', 92),
  makePmd('haunter', 93),
  makePmd('gengar', 94),
  // 8. Línea Dratini
  makePmd('dratini', 147),
  makePmd('dragonair', 148),
  makePmd('dragonite', 149),
  // 9. Mewtwo (Legendario)
  makePmd('mewtwo', 150),
  // 10. Línea Scyther
  makePmd('scyther', 123),
  makePmd('scizor', 212),
  // 11. Línea Treecko
  makePmd('treecko', 252),
  makePmd('grovyle', 253),
  makePmd('sceptile', 254),
  // 12. Línea Torchic
  makePmd('torchic', 255),
  makePmd('combusken', 256),
  makePmd('blaziken', 257),
  // 13. Línea Ralts
  makePmd('ralts', 280),
  makePmd('kirlia', 281),
  makePmd('gardevoir', 282),
  // 14. Línea Gible
  makePmd('gible', 443),
  makePmd('gabite', 444),
  makePmd('garchomp', 445),
  // 15. Línea Riolu
  makePmd('riolu', 447),
  makePmd('lucario', 448),
  // 16. Línea Froakie
  makePmd('froakie', 656),
  makePmd('frogadier', 657),
  makePmd('greninja', 658),
  // 17. Línea Beldum / Metang / Metagross (Jugable no legendario)
  makePmd('beldum', 374),
  makePmd('metang', 375),
  makePmd('metagross', 376),
  // Jefes Legendarios (Arcade & Modo Run Raid) + Rotom Secret
  makePmd('lugia', 249),
  makePmd('kyogre', 382),
  makePmd('groudon', 383),
  makePmd('rayquaza', 384),
  makePmd('rotom', 479),
  // Sprites GBA reales de Mega Evoluciones, Primigenios y Gigamax disponibles en PMDCollab
  makeFormPmd('charizard_mega', '0006/0001', '0006/0001/0001', 10034),
  makeFormPmd('charizard_gmax', '0006/0003', '0006/0003/0001', 10196),
  makeFormPmd('alakazam_mega', '0065/0001', '0065/0001/0001', 10037),
  makeFormPmd('gengar_mega', '0094/0001', '0094/0001/0001', 10038),
  makeFormPmd('mewtwo_mega', '0150/0002', '0150/0002/0001', 10044),
  makeFormPmd('sceptile_mega', '0254/0001', '0254/0001/0001', 10065),
  makeFormPmd('gardevoir_mega', '0282/0001', '0282/0001/0001', 10051),
  makeFormPmd('kyogre_primal', '0382/0001', '0382/0001/0001', 10077),
  makeFormPmd('groudon_primal', '0383/0001', '0383/0001/0001', 10078),
  makeFormPmd('rayquaza_mega', '0384/0001', '0384/0001/0001', 10079),
  makeFormPmd('lucario_mega', '0448/0001', '0448/0001/0001', 10059),
];

function downloadBuffer(url, redirects = 3) {
  return new Promise((resolve, reject) => {
    https
      .get(url, { headers: { 'User-Agent': 'PokemonRumbleGBA/6.0' } }, (res) => {
        if (res.statusCode >= 300 && res.statusCode < 400 && res.headers.location && redirects > 0) {
          resolve(downloadBuffer(res.headers.location, redirects - 1));
          return;
        }
        if (res.statusCode !== 200) {
          res.resume();
          reject(new Error(`HTTP ${res.statusCode} for ${url}`));
          return;
        }
        const chunks = [];
        res.on('data', (c) => chunks.push(c));
        res.on('end', () => resolve(Buffer.concat(chunks)));
      })
      .on('error', reject);
  });
}

function cropIconPng(buf) {
  const src = PNG.sync.read(buf);
  const w = src.width;
  const h = src.height;
  let minX = w, minY = h, maxX = 0, maxY = 0, found = false;
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      if (src.data[(y * w + x) * 4 + 3] > 16) {
        if (x < minX) minX = x;
        if (x > maxX) maxX = x;
        if (y < minY) minY = y;
        if (y > maxY) maxY = y;
        found = true;
      }
    }
  }
  if (!found) return buf;
  const cw = Math.min(w - minX, maxX - minX + 1);
  const ch = Math.min(h - minY, maxY - minY + 1);
  const out = new PNG({ width: cw, height: ch });
  PNG.bitblt(src, out, minX, minY, cw, ch, 0, 0);
  return PNG.sync.write(out);
}

function parseAnimDataXml(xmlText) {
  const animMap = new Map();
  const blocks = [...xmlText.matchAll(/<Anim>([\s\S]*?)<\/Anim>/g)];

  for (const b of blocks) {
    const content = b[1];
    const name = content.match(/<Name>([^<]+)<\/Name>/)?.[1];
    if (!name) continue;
    const copyOf = content.match(/<CopyOf>([^<]+)<\/CopyOf>/)?.[1] || null;
    const fw = Number(content.match(/<FrameWidth>(\d+)<\/FrameWidth>/)?.[1] || 0);
    const fh = Number(content.match(/<FrameHeight>(\d+)<\/FrameHeight>/)?.[1] || 0);
    const hitFrame = content.match(/<HitFrame>(\d+)<\/HitFrame>/)
      ? Number(content.match(/<HitFrame>(\d+)<\/HitFrame>/)[1])
      : null;
    const durations = [...content.matchAll(/<Duration>(\d+)<\/Duration>/g)].map((m) => Number(m[1]));

    animMap.set(name, { name, copyOf, fw, fh, hitFrame, durations });
  }

  for (const [name, entry] of animMap.entries()) {
    if (entry.copyOf && animMap.has(entry.copyOf)) {
      const target = animMap.get(entry.copyOf);
      animMap.set(name, {
        ...target,
        name,
        resolvedFile: target.resolvedFile || target.name,
      });
    } else {
      entry.resolvedFile = entry.name;
    }
  }
  return animMap;
}

function findShadowAnchor(shadowPng, frameIdx, rowIdx, fw, fh, animPng) {
  const ox = frameIdx * fw;
  const oy = rowIdx * fh;

  if (shadowPng) {
    for (let y = 0; y < fh; y++) {
      for (let x = 0; x < fw; x++) {
        const idx = ((oy + y) * shadowPng.width + (ox + x)) * 4;
        if (
          shadowPng.data[idx] === 255 &&
          shadowPng.data[idx + 1] === 255 &&
          shadowPng.data[idx + 2] === 255 &&
          shadowPng.data[idx + 3] > 200
        ) {
          return { ax: x, ay: y + 1 };
        }
      }
    }
  }

  let minX = fw, maxX = 0, maxY = 0, found = false;
  for (let y = 0; y < fh; y++) {
    for (let x = 0; x < fw; x++) {
      const idx = ((oy + y) * animPng.width + (ox + x)) * 4;
      if (animPng.data[idx + 3] > 20) {
        if (x < minX) minX = x;
        if (x > maxX) maxX = x;
        if (y > maxY) maxY = y;
        found = true;
      }
    }
  }
  if (!found) return { ax: Math.floor(fw / 2), ay: Math.floor(fh * 0.75) };
  return { ax: Math.floor((minX + maxX) / 2), ay: maxY };
}

async function buildVariantAtlas(saveKey, repoSubPath, fallbackRepoSubPath, actionsConfig) {
  const baseUrl = `https://raw.githubusercontent.com/PMDCollab/SpriteCollab/master/sprite/${repoSubPath}`;
  const fallbackUrl = `https://raw.githubusercontent.com/PMDCollab/SpriteCollab/master/sprite/${fallbackRepoSubPath}`;

  let xmlText;
  try {
    xmlText = (await downloadBuffer(`${baseUrl}/AnimData.xml`)).toString('utf8');
  } catch {
    xmlText = (await downloadBuffer(`${fallbackUrl}/AnimData.xml`)).toString('utf8');
  }
  const animMap = parseAnimDataXml(xmlText);

  const fileCache = new Map();
  async function loadAnimFiles(resolvedName) {
    if (fileCache.has(resolvedName)) return fileCache.get(resolvedName);
    let animBuf;
    try {
      animBuf = await downloadBuffer(`${baseUrl}/${resolvedName}-Anim.png`);
    } catch {
      animBuf = await downloadBuffer(`${fallbackUrl}/${resolvedName}-Anim.png`);
    }
    const animPng = PNG.sync.read(animBuf);

    let shadowPng = null;
    try {
      const shdBuf = await downloadBuffer(`${baseUrl}/${resolvedName}-Shadow.png`);
      shadowPng = PNG.sync.read(shdBuf);
    } catch {
      try {
        const shdBuf = await downloadBuffer(`${fallbackUrl}/${resolvedName}-Shadow.png`);
        shadowPng = PNG.sync.read(shdBuf);
      } catch {
        shadowPng = null;
      }
    }

    const res = { animPng, shadowPng };
    fileCache.set(resolvedName, res);
    return res;
  }

  const allCells = [];
  const actionsMeta = {};

  for (const [actionKey, candidates] of Object.entries(actionsConfig)) {
    let chosen = null;
    for (const cand of candidates) {
      if (animMap.has(cand)) {
        chosen = animMap.get(cand);
        break;
      }
    }
    if (!chosen) {
      chosen = animMap.get('Walk') || [...animMap.values()][0];
    }

    const { animPng, shadowPng } = await loadAnimFiles(chosen.resolvedFile);
    const fw = chosen.fw;
    const fh = chosen.fh;
    const numCols = Math.floor(animPng.width / fw);
    const numRows = Math.floor(animPng.height / fh);
    const rowIdx = numRows >= 3 ? ROW_EAST : 0;

    const startFrame = allCells.length;
    const frameDurations = [];

    for (let c = 0; c < numCols; c++) {
      const cell = new Uint8Array(CELL * CELL * 4);
      const { ax, ay } = findShadowAnchor(shadowPng, c, rowIdx, fw, fh, animPng);

      const destStartX = ANCHOR_X - ax;
      const destStartY = ANCHOR_Y - ay;
      const srcOx = c * fw;
      const srcOy = rowIdx * fh;

      for (let y = 0; y < fh; y++) {
        const dy = destStartY + y;
        if (dy < 0 || dy >= CELL) continue;
        for (let x = 0; x < fw; x++) {
          const dx = destStartX + x;
          if (dx < 0 || dx >= CELL) continue;
          const sIdx = ((srcOy + y) * animPng.width + (srcOx + x)) * 4;
          const a = animPng.data[sIdx + 3];
          if (a > 10) {
            const dIdx = (dy * CELL + dx) * 4;
            cell[dIdx] = animPng.data[sIdx];
            cell[dIdx + 1] = animPng.data[sIdx + 1];
            cell[dIdx + 2] = animPng.data[sIdx + 2];
            cell[dIdx + 3] = a;
          }
        }
      }

      allCells.push(cell);
      const rawTicks = chosen.durations[c] || 4;
      const speedMult = actionKey.startsWith('attack') || actionKey === 'shoot' ? 0.016 : 0.022;
      frameDurations.push(Number(Math.max(0.025, rawTicks * speedMult).toFixed(3)));
    }

    actionsMeta[actionKey] = {
      sourceAnim: chosen.name,
      start: startFrame,
      count: numCols,
      hitFrame: chosen.hitFrame !== null ? Math.min(numCols - 1, chosen.hitFrame) : Math.floor(numCols * 0.45),
      durations: frameDurations,
      totalDuration: Number(frameDurations.reduce((a, b) => a + b, 0).toFixed(3)),
      loop:
        actionKey === 'idle' ||
        actionKey === 'walk' ||
        actionKey === 'guard' ||
        (actionKey === 'faint' && chosen.name === 'Sleep'),
    };
  }

  const totalCells = allCells.length;
  const cols = Math.ceil(Math.sqrt(totalCells));
  const rows = Math.ceil(totalCells / cols);
  const atlasPng = new PNG({ width: cols * CELL, height: rows * CELL });

  allCells.forEach((cellBytes, idx) => {
    const col = idx % cols;
    const row = Math.floor(idx / cols);
    for (let y = 0; y < CELL; y++) {
      for (let x = 0; x < CELL; x++) {
        const sIdx = (y * CELL + x) * 4;
        const dIdx = ((row * CELL + y) * atlasPng.width + (col * CELL + x)) * 4;
        atlasPng.data[dIdx] = cellBytes[sIdx];
        atlasPng.data[dIdx + 1] = cellBytes[sIdx + 1];
        atlasPng.data[dIdx + 2] = cellBytes[sIdx + 2];
        atlasPng.data[dIdx + 3] = cellBytes[sIdx + 3];
      }
    }
  });

  const outBuf = PNG.sync.write(atlasPng);
  fs.writeFileSync(path.join(outDir, `${saveKey}_atlas.png`), outBuf);

  const idleCell = allCells[actionsMeta.idle.start];
  const idlePng = new PNG({ width: CELL, height: CELL });
  idlePng.data.set(idleCell);
  fs.writeFileSync(path.join(outDir, `${saveKey}_idle.png`), PNG.sync.write(idlePng));

  return {
    cellSize: CELL,
    anchorYRatio: (CELL - ANCHOR_Y) / CELL,
    cols,
    rows,
    totalCells,
    actions: actionsMeta,
  };
}

async function processEntry(p, manifest, existingManifest) {
  const hasNormal =
    existingManifest[p.key]?.actions?.faint &&
    fs.existsSync(path.join(outDir, `${p.key}_atlas.png`)) &&
    fs.existsSync(path.join(outDir, `${p.key}_idle.png`));
  const hasShiny =
    existingManifest[`${p.key}_shiny`]?.actions?.faint &&
    fs.existsSync(path.join(outDir, `${p.key}_shiny_atlas.png`)) &&
    fs.existsSync(path.join(outDir, `${p.key}_shiny_idle.png`));

  manifest[p.key] = hasNormal
    ? existingManifest[p.key]
    : await buildVariantAtlas(p.key, p.dexPath, p.dexPath, BASE_ACTIONS);

  manifest[`${p.key}_shiny`] = hasShiny
    ? existingManifest[`${p.key}_shiny`]
    : await buildVariantAtlas(`${p.key}_shiny`, p.shinyPath, p.dexPath, BASE_ACTIONS);

  const normalIconPath = path.join(iconDir, `${p.key}_icon.png`);
  if (!fs.existsSync(normalIconPath)) {
    const nIcon = await downloadBuffer(
      `https://raw.githubusercontent.com/PokeAPI/sprites/master/sprites/pokemon/${p.dexNum}.png`
    );
    fs.writeFileSync(normalIconPath, cropIconPng(nIcon));
  }

  const shinyIconPath = path.join(iconDir, `${p.key}_shiny_icon.png`);
  if (!fs.existsSync(shinyIconPath)) {
    const sIcon = await downloadBuffer(
      `https://raw.githubusercontent.com/PokeAPI/sprites/master/sprites/pokemon/shiny/${p.dexNum}.png`
    );
    fs.writeFileSync(shinyIconPath, cropIconPng(sIcon));
  }

  console.log(`✔ ${p.key} ${hasNormal && hasShiny ? '(cache)' : '(generado)'}`);
}

async function main() {
  const manifestPath = path.join(outDir, 'manifest.json');
  let existingManifest = {};
  if (fs.existsSync(manifestPath)) {
    try {
      existingManifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));
    } catch {
      existingManifest = {};
    }
  }

  const manifest = {};
  for (let i = 0; i < POKEMON_PMD.length; i += 6) {
    const batch = POKEMON_PMD.slice(i, i + 6);
    await Promise.all(batch.map((p) => processEntry(p, manifest, existingManifest)));
  }
  fs.writeFileSync(manifestPath, JSON.stringify(manifest, null, 2));
  console.log(`✅ ${POKEMON_PMD.length} fases Pokémon (88 Atlas Normal/Shiny) listos.`);
}

main();

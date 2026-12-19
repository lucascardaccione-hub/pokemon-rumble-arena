import fs from 'node:fs';
import path from 'node:path';
import https from 'node:https';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const outDir = path.join(__dirname, '..', 'assets', 'pokemon');
fs.mkdirSync(outDir, { recursive: true });

const POKEMON_ASSETS = [
  { key: 'pikachu', id: 25, aniSlug: 'pikachu', megaId: 10199, megaSlug: 'pikachu-gmax' },
  { key: 'charizard', id: 6, aniSlug: 'charizard', megaId: 10034, megaSlug: 'charizard-megax' },
  { key: 'lucario', id: 448, aniSlug: 'lucario', megaId: 10059, megaSlug: 'lucario-mega' },
  { key: 'greninja', id: 658, aniSlug: 'greninja', megaId: 10117, megaSlug: 'greninja-ash' },
  { key: 'gengar', id: 94, aniSlug: 'gengar', megaId: 10038, megaSlug: 'gengar-mega' },
  { key: 'mewtwo', id: 150, aniSlug: 'mewtwo', megaId: 10044, megaSlug: 'mewtwo-megay' },
  { key: 'blaziken', id: 257, aniSlug: 'blaziken', megaId: 10050, megaSlug: 'blaziken-mega' },
  { key: 'gardevoir', id: 282, aniSlug: 'gardevoir', megaId: 10051, megaSlug: 'gardevoir-mega' },
];

function downloadBuffer(url, redirects = 3) {
  return new Promise((resolve, reject) => {
    https
      .get(url, { headers: { 'User-Agent': 'PokemonRumbleArena/2.0' } }, (res) => {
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

async function downloadWithFallback(destFile, urls) {
  for (const url of urls) {
    try {
      const buf = await downloadBuffer(url);
      if (buf.length > 200) {
        fs.writeFileSync(destFile, buf);
        console.log(`✔ ${path.basename(destFile)} (${(buf.length / 1024).toFixed(1)} KB) <- ${url}`);
        return true;
      }
    } catch (err) {
      console.warn(`  ✗ Falló ${url}: ${err.message}`);
    }
  }
  console.error(`❌ No se pudo descargar ${path.basename(destFile)}`);
  return false;
}

async function main() {
  for (const p of POKEMON_ASSETS) {
    // 1. Sprite 3D animado base (.gif)
    await downloadWithFallback(path.join(outDir, `${p.key}.gif`), [
      `https://play.pokemonshowdown.com/sprites/ani/${p.aniSlug}.gif`,
      `https://raw.githubusercontent.com/PokeAPI/sprites/master/sprites/pokemon/other/showdown/${p.id}.gif`,
    ]);

    // 2. Sprite 3D animado Mega (.gif)
    await downloadWithFallback(path.join(outDir, `${p.key}_mega.gif`), [
      `https://play.pokemonshowdown.com/sprites/ani/${p.megaSlug}.gif`,
      `https://raw.githubusercontent.com/PokeAPI/sprites/master/sprites/pokemon/other/showdown/${p.megaId}.gif`,
      `https://play.pokemonshowdown.com/sprites/ani/${p.aniSlug}.gif`,
    ]);

    // 3. Render 3D HD Pokémon HOME base (.png)
    await downloadWithFallback(path.join(outDir, `${p.key}_3d.png`), [
      `https://raw.githubusercontent.com/PokeAPI/sprites/master/sprites/pokemon/other/home/${p.id}.png`,
      `https://raw.githubusercontent.com/PokeAPI/sprites/master/sprites/pokemon/other/official-artwork/${p.id}.png`,
    ]);

    // 4. Render 3D HD Pokémon HOME Mega (.png)
    await downloadWithFallback(path.join(outDir, `${p.key}_mega_3d.png`), [
      `https://raw.githubusercontent.com/PokeAPI/sprites/master/sprites/pokemon/other/home/${p.megaId}.png`,
      `https://raw.githubusercontent.com/PokeAPI/sprites/master/sprites/pokemon/other/official-artwork/${p.megaId}.png`,
      `https://raw.githubusercontent.com/PokeAPI/sprites/master/sprites/pokemon/other/home/${p.id}.png`,
    ]);
  }
  console.log('✅ Todos los recursos de Pokémon descargados localmente.');
}

main();

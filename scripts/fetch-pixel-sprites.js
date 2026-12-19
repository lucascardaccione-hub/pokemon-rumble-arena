import fs from 'node:fs';
import path from 'node:path';
import https from 'node:https';
import { fileURLToPath } from 'node:url';
import omggif from 'omggif';
import { PNG } from 'pngjs';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const outDir = path.join(__dirname, '..', 'assets', 'pixel');
fs.mkdirSync(outDir, { recursive: true });

const ROSTER = [
  { key: 'pikachu', id: 25, slug: 'pikachu', megaSlug: 'pikachu-gmax', megaFallback: 'pikachu' },
  { key: 'charizard', id: 6, slug: 'charizard', megaSlug: 'charizard-megax', megaFallback: 'charizard' },
  { key: 'lucario', id: 448, slug: 'lucario', megaSlug: 'lucario-mega', megaFallback: 'lucario' },
  { key: 'greninja', id: 658, slug: 'greninja', megaSlug: 'greninja-ash', megaFallback: 'greninja' },
  { key: 'gengar', id: 94, slug: 'gengar', megaSlug: 'gengar-mega', megaFallback: 'gengar' },
  { key: 'mewtwo', id: 150, slug: 'mewtwo', megaSlug: 'mewtwo-megay', megaFallback: 'mewtwo' },
  { key: 'blaziken', id: 257, slug: 'blaziken', megaSlug: 'blaziken-mega', megaFallback: 'blaziken' },
  { key: 'gardevoir', id: 282, slug: 'gardevoir', megaSlug: 'gardevoir-mega', megaFallback: 'gardevoir' },
];

function downloadBuffer(url, redirects = 3) {
  return new Promise((resolve, reject) => {
    https
      .get(url, { headers: { 'User-Agent': 'PokemonRumble25D/3.0' } }, (res) => {
        if (res.statusCode >= 300 && res.statusCode < 400 && res.headers.location && redirects > 0) {
          resolve(downloadBuffer(res.headers.location, redirects - 1));
          return;
        }
        if (res.statusCode !== 200) {
          res.resume();
          reject(new Error(`HTTP ${res.statusCode}`));
          return;
        }
        const chunks = [];
        res.on('data', (c) => chunks.push(c));
        res.on('end', () => resolve(Buffer.concat(chunks)));
      })
      .on('error', reject);
  });
}

function buildSheetFromGif(gifBuf) {
  const reader = new omggif.GifReader(gifBuf);
  const w = reader.width;
  const h = reader.height;
  const totalFrames = reader.numFrames();

  const canvas = new Uint8Array(w * h * 4);
  const prevBackup = new Uint8Array(w * h * 4);
  const frames = [];

  let minX = w, minY = h, maxX = 0, maxY = 0;

  for (let i = 0; i < totalFrames; i++) {
    const info = reader.frameInfo(i);
    if (info.disposal === 3) prevBackup.set(canvas);

    const framePixels = new Uint8Array(w * h * 4);
    reader.decodeAndBlitFrameRGBA(i, framePixels);

    const x0 = info.x, y0 = info.y;
    const x1 = Math.min(w, info.x + info.width);
    const y1 = Math.min(h, info.y + info.height);

    for (let y = y0; y < y1; y++) {
      for (let x = x0; x < x1; x++) {
        const idx = (y * w + x) * 4;
        if (framePixels[idx + 3] > 0) {
          canvas[idx] = framePixels[idx];
          canvas[idx + 1] = framePixels[idx + 1];
          canvas[idx + 2] = framePixels[idx + 2];
          canvas[idx + 3] = framePixels[idx + 3];
        }
      }
    }

    const snap = new Uint8Array(canvas);
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        if (snap[(y * w + x) * 4 + 3] > 20) {
          if (x < minX) minX = x;
          if (x > maxX) maxX = x;
          if (y < minY) minY = y;
          if (y > maxY) maxY = y;
        }
      }
    }

    frames.push({ pixels: snap, duration: Math.max(0.04, (info.delay || 8) * 0.01) });

    if (info.disposal === 2) {
      for (let y = y0; y < y1; y++) {
        for (let x = x0; x < x1; x++) {
          const idx = (y * w + x) * 4;
          canvas[idx] = canvas[idx + 1] = canvas[idx + 2] = canvas[idx + 3] = 0;
        }
      }
    } else if (info.disposal === 3) {
      canvas.set(prevBackup);
    }
  }

  const pad = 1;
  const cropX = Math.max(0, minX - pad);
  const cropY = Math.max(0, minY - pad);
  const cropW = Math.min(w - cropX, maxX - minX + 1 + pad * 2);
  const cropH = Math.min(h - cropY, maxY - minY + 1 + pad * 2);

  const count = frames.length;
  const cols = Math.ceil(Math.sqrt(count));
  const rows = Math.ceil(count / cols);
  const sheet = new PNG({ width: cols * cropW, height: rows * cropH });

  frames.forEach((f, idx) => {
    const col = idx % cols;
    const row = Math.floor(idx / cols);
    for (let cy = 0; cy < cropH; cy++) {
      for (let cx = 0; cx < cropW; cx++) {
        const sIdx = ((cropY + cy) * w + (cropX + cx)) * 4;
        const dIdx = ((row * cropH + cy) * sheet.width + (col * cropW + cx)) * 4;
        sheet.data[dIdx] = f.pixels[sIdx];
        sheet.data[dIdx + 1] = f.pixels[sIdx + 1];
        sheet.data[dIdx + 2] = f.pixels[sIdx + 2];
        sheet.data[dIdx + 3] = f.pixels[sIdx + 3];
      }
    }
  });

  // También extraer frame 0 recortado como icono pixel-art estático
  const thumb = new PNG({ width: cropW, height: cropH });
  for (let cy = 0; cy < cropH; cy++) {
    for (let cx = 0; cx < cropW; cx++) {
      const sIdx = ((cropY + cy) * w + (cropX + cx)) * 4;
      const dIdx = (cy * cropW + cx) * 4;
      thumb.data[dIdx] = frames[0].pixels[sIdx];
      thumb.data[dIdx + 1] = frames[0].pixels[sIdx + 1];
      thumb.data[dIdx + 2] = frames[0].pixels[sIdx + 2];
      thumb.data[dIdx + 3] = frames[0].pixels[sIdx + 3];
    }
  }

  return {
    sheetBuf: PNG.sync.write(sheet),
    thumbBuf: PNG.sync.write(thumb),
    meta: {
      cols,
      rows,
      count,
      frameW: cropW,
      frameH: cropH,
      aspect: Number((cropW / cropH).toFixed(4)),
      durations: frames.map((f) => Number(f.duration.toFixed(3))),
      totalDuration: Number(frames.reduce((a, b) => a + b.duration, 0).toFixed(3)),
    },
  };
}

function buildSheetFromPng(pngBuf) {
  const src = PNG.sync.read(pngBuf);
  const w = src.width;
  const h = src.height;
  let minX = w, minY = h, maxX = 0, maxY = 0;
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      if (src.data[(y * w + x) * 4 + 3] > 20) {
        if (x < minX) minX = x;
        if (x > maxX) maxX = x;
        if (y < minY) minY = y;
        if (y > maxY) maxY = y;
      }
    }
  }
  const pad = 1;
  const cropX = Math.max(0, minX - pad);
  const cropY = Math.max(0, minY - pad);
  const cropW = Math.min(w - cropX, maxX - minX + 1 + pad * 2);
  const cropH = Math.min(h - cropY, maxY - minY + 1 + pad * 2);

  const out = new PNG({ width: cropW, height: cropH });
  for (let cy = 0; cy < cropH; cy++) {
    for (let cx = 0; cx < cropW; cx++) {
      const sIdx = ((cropY + cy) * w + (cropX + cx)) * 4;
      const dIdx = (cy * cropW + cx) * 4;
      out.data[dIdx] = src.data[sIdx];
      out.data[dIdx + 1] = src.data[sIdx + 1];
      out.data[dIdx + 2] = src.data[sIdx + 2];
      out.data[dIdx + 3] = src.data[sIdx + 3];
    }
  }
  const buf = PNG.sync.write(out);
  return {
    sheetBuf: buf,
    thumbBuf: buf,
    meta: {
      cols: 1,
      rows: 1,
      count: 1,
      frameW: cropW,
      frameH: cropH,
      aspect: Number((cropW / cropH).toFixed(4)),
      durations: [1.0],
      totalDuration: 1.0,
    },
  };
}

async function fetchVariant(saveKey, candidates) {
  for (const c of candidates) {
    try {
      const buf = await downloadBuffer(c.url);
      if (buf.length > 150) {
        if (c.type === 'gif') {
          fs.writeFileSync(path.join(outDir, `${saveKey}.gif`), buf);
          const { sheetBuf, thumbBuf, meta } = buildSheetFromGif(buf);
          fs.writeFileSync(path.join(outDir, `${saveKey}_sheet.png`), sheetBuf);
          fs.writeFileSync(path.join(outDir, `${saveKey}_icon.png`), thumbBuf);
          console.log(`✔ [PIXEL GIF] ${saveKey}: ${meta.count} frames (${meta.frameW}x${meta.frameH}) <- ${c.url}`);
          return { ...meta, hasGif: true };
        } else {
          const { sheetBuf, thumbBuf, meta } = buildSheetFromPng(buf);
          fs.writeFileSync(path.join(outDir, `${saveKey}_sheet.png`), sheetBuf);
          fs.writeFileSync(path.join(outDir, `${saveKey}_icon.png`), thumbBuf);
          console.log(`✔ [PIXEL PNG] ${saveKey}: static (${meta.frameW}x${meta.frameH}) <- ${c.url}`);
          return { ...meta, hasGif: false };
        }
      }
    } catch {
      // probar siguiente candidato
    }
  }
  throw new Error(`No se encontró sprite pixel-art para ${saveKey}`);
}

async function main() {
  const manifest = {};
  for (const p of ROSTER) {
    manifest[p.key] = await fetchVariant(p.key, [
      { type: 'gif', url: `https://play.pokemonshowdown.com/sprites/gen5ani/${p.slug}.gif` },
      { type: 'gif', url: `https://raw.githubusercontent.com/PokeAPI/sprites/master/sprites/pokemon/versions/generation-v/black-white/animated/${p.id}.gif` },
      { type: 'png', url: `https://play.pokemonshowdown.com/sprites/gen5/${p.slug}.png` },
    ]);

    manifest[`${p.key}_mega`] = await fetchVariant(`${p.key}_mega`, [
      { type: 'gif', url: `https://play.pokemonshowdown.com/sprites/gen5ani/${p.megaSlug}.gif` },
      { type: 'png', url: `https://play.pokemonshowdown.com/sprites/gen5/${p.megaSlug}.png` },
      { type: 'gif', url: `https://play.pokemonshowdown.com/sprites/gen5ani/${p.megaFallback}.gif` },
      { type: 'png', url: `https://play.pokemonshowdown.com/sprites/gen5/${p.megaFallback}.png` },
    ]);
  }

  fs.writeFileSync(path.join(outDir, 'manifest.json'), JSON.stringify(manifest, null, 2));
  console.log('✅ Sprites pixel-art 2D estilo GBA/DS listos.');
}

main();

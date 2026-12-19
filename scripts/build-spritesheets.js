import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import omggif from 'omggif';
import { PNG } from 'pngjs';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const assetsDir = path.join(__dirname, '..', 'assets', 'pokemon');

const KEYS = [
  'pikachu',
  'pikachu_mega',
  'charizard',
  'charizard_mega',
  'lucario',
  'lucario_mega',
  'greninja',
  'greninja_mega',
  'gengar',
  'gengar_mega',
  'mewtwo',
  'mewtwo_mega',
  'blaziken',
  'blaziken_mega',
  'gardevoir',
  'gardevoir_mega',
];

function decodeGifComposited(gifBuffer) {
  const reader = new omggif.GifReader(gifBuffer);
  const w = reader.width;
  const h = reader.height;
  const totalFrames = reader.numFrames();

  // Limitar a máx 48 frames muestreados uniformemente para texturas WebGL ligeras (< 2048px) y fluidas
  const maxFrames = 48;
  const step = totalFrames > maxFrames ? totalFrames / maxFrames : 1;
  const selectedIndices = new Set();
  for (let k = 0; k < Math.min(totalFrames, maxFrames); k++) {
    selectedIndices.add(Math.min(totalFrames - 1, Math.floor(k * step)));
  }

  const canvas = new Uint8Array(w * h * 4);
  const prevBackup = new Uint8Array(w * h * 4);
  const compositedFrames = [];

  let unionMinX = w;
  let unionMinY = h;
  let unionMaxX = 0;
  let unionMaxY = 0;
  let accumDelay = 0;

  for (let i = 0; i < totalFrames; i++) {
    const info = reader.frameInfo(i);
    if (info.disposal === 3) {
      prevBackup.set(canvas);
    }

    // Decodificar frame i sobre buffer temporal para mezclar sólo píxeles no transparentes
    const framePixels = new Uint8Array(w * h * 4);
    reader.decodeAndBlitFrameRGBA(i, framePixels);

    const x0 = info.x;
    const y0 = info.y;
    const x1 = Math.min(w, info.x + info.width);
    const y1 = Math.min(h, info.y + info.height);

    for (let y = y0; y < y1; y++) {
      for (let x = x0; x < x1; x++) {
        const idx = (y * w + x) * 4;
        const a = framePixels[idx + 3];
        if (a > 0) {
          canvas[idx] = framePixels[idx];
          canvas[idx + 1] = framePixels[idx + 1];
          canvas[idx + 2] = framePixels[idx + 2];
          canvas[idx + 3] = a;
        }
      }
    }

    const frameDur = Math.max(0.03, (info.delay || 6) * 0.01);
    accumDelay += frameDur;

    if (selectedIndices.has(i)) {
      const snap = new Uint8Array(canvas);
      // Actualizar union bounding box
      for (let y = 0; y < h; y++) {
        for (let x = 0; x < w; x++) {
          if (snap[(y * w + x) * 4 + 3] > 20) {
            if (x < unionMinX) unionMinX = x;
            if (x > unionMaxX) unionMaxX = x;
            if (y < unionMinY) unionMinY = y;
            if (y > unionMaxY) unionMaxY = y;
          }
        }
      }
      compositedFrames.push({ pixels: snap, duration: accumDelay });
      accumDelay = 0;
    }

    // Aplicar regla de disposal de GIF después de mostrar el frame
    if (info.disposal === 2) {
      for (let y = y0; y < y1; y++) {
        for (let x = x0; x < x1; x++) {
          const idx = (y * w + x) * 4;
          canvas[idx] = 0;
          canvas[idx + 1] = 0;
          canvas[idx + 2] = 0;
          canvas[idx + 3] = 0;
        }
      }
    } else if (info.disposal === 3) {
      canvas.set(prevBackup);
    }
  }

  if (unionMaxX < unionMinX) {
    unionMinX = 0;
    unionMinY = 0;
    unionMaxX = w - 1;
    unionMaxY = h - 1;
  }

  const pad = 2;
  const cropX = Math.max(0, unionMinX - pad);
  const cropY = Math.max(0, unionMinY - pad);
  const cropW = Math.min(w - cropX, unionMaxX - unionMinX + 1 + pad * 2);
  const cropH = Math.min(h - cropY, unionMaxY - unionMinY + 1 + pad * 2);

  const count = compositedFrames.length;
  const cols = Math.ceil(Math.sqrt(count));
  const rows = Math.ceil(count / cols);

  const sheetW = cols * cropW;
  const sheetH = rows * cropH;
  const png = new PNG({ width: sheetW, height: sheetH });

  compositedFrames.forEach((cf, idx) => {
    const col = idx % cols;
    const row = Math.floor(idx / cols);
    const destOffsetX = col * cropW;
    const destOffsetY = row * cropH;

    for (let cy = 0; cy < cropH; cy++) {
      for (let cx = 0; cx < cropW; cx++) {
        const srcIdx = ((cropY + cy) * w + (cropX + cx)) * 4;
        const dstIdx = ((destOffsetY + cy) * sheetW + (destOffsetX + cx)) * 4;
        png.data[dstIdx] = cf.pixels[srcIdx];
        png.data[dstIdx + 1] = cf.pixels[srcIdx + 1];
        png.data[dstIdx + 2] = cf.pixels[srcIdx + 2];
        png.data[dstIdx + 3] = cf.pixels[srcIdx + 3];
      }
    }
  });

  return {
    pngBuffer: PNG.sync.write(png),
    meta: {
      cols,
      rows,
      count,
      frameW: cropW,
      frameH: cropH,
      aspect: Number((cropW / cropH).toFixed(4)),
      durations: compositedFrames.map((f) => Number(f.duration.toFixed(3))),
      totalDuration: Number(compositedFrames.reduce((a, b) => a + b.duration, 0).toFixed(3)),
    },
  };
}

function main() {
  const manifest = {};
  for (const key of KEYS) {
    const gifPath = path.join(assetsDir, `${key}.gif`);
    const buf = fs.readFileSync(gifPath);
    const { pngBuffer, meta } = decodeGifComposited(buf);
    const outPath = path.join(assetsDir, `${key}_sheet.png`);
    fs.writeFileSync(outPath, pngBuffer);
    manifest[key] = meta;
    console.log(
      `✔ ${key}_sheet.png -> ${meta.count} frames (${meta.cols}x${meta.rows}), frame=${meta.frameW}x${meta.frameH}, ${(
        pngBuffer.length / 1024
      ).toFixed(1)} KB`
    );
  }

  fs.writeFileSync(path.join(assetsDir, 'manifest.json'), JSON.stringify(manifest, null, 2));
  console.log('✅ Manifest y 16 spritesheets PNG generados con éxito.');
}

main();

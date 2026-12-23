// Cuadros sueltos de una hoja de sprites con fondo liso; art-src/frames.json dice qué recuadro va en cada acción
import fs from 'node:fs';
import path from 'node:path';
import { PNG } from 'pngjs';

export function sheetFrames(root, id) {
  const { bg, rows, tint, sheet } = JSON.parse(fs.readFileSync(path.join(root, 'art-src/frames.json'), 'utf8'))[id];
  const img = PNG.sync.read(fs.readFileSync(path.join(root, 'art-src', `${sheet || id}.png`)));
  const { width: W, height: H, data: d } = img;
  const solid = (i) => Math.abs(d[i * 4] - bg[0]) + Math.abs(d[i * 4 + 1] - bg[1]) + Math.abs(d[i * 4 + 2] - bg[2]) > 90;

  function cut([x0, y0, x1, y1]) {
    const left = new Set();
    for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) if (solid(y * W + x)) left.add(y * W + x);
    const blobs = [];
    for (const start of left) {
      left.delete(start);
      const list = [start];
      const b = { list, x0: W, x1: 0, y0: H, y1: 0 };
      for (let n = 0; n < list.length; n++) {
        const x = list[n] % W;
        const y = (list[n] - x) / W;
        b.x0 = Math.min(b.x0, x); b.x1 = Math.max(b.x1, x + 1); b.y0 = Math.min(b.y0, y); b.y1 = Math.max(b.y1, y + 1);
        for (const step of [-1, 1, -W, W, -W - 1, -W + 1, W - 1, W + 1]) if (left.delete(list[n] + step)) list.push(list[n] + step);
      }
      blobs.push(b);
    }
    // El cuerpo y lo que lo toca de cerca; los proyectiles dibujados aparte los pone el juego
    const body = blobs.reduce((a, b) => (b.list.length > a.list.length ? b : a));
    const keep = blobs.filter((b) => b === body || (b.list.length >= 12 && b.x0 <= body.x1 + 2 && b.x1 >= body.x0 - 2 && b.y0 <= body.y1 && b.y1 >= body.y0));
    return {
      list: keep.flatMap((b) => b.list),
      x0: Math.min(...keep.map((b) => b.x0)), x1: Math.max(...keep.map((b) => b.x1)),
      y0: Math.min(...keep.map((b) => b.y0)), y1: Math.max(...keep.map((b) => b.y1)),
    };
  }

  const frames = Object.fromEntries(Object.entries(rows).map(([row, boxes]) => [row, boxes.map(cut)]));
  // Recolorea los efectos dibujados; la claridad de cada píxel se conserva
  const tinted = new Set((tint?.rows || []).flatMap((row) => frames[row].flatMap((f) => f.list)));
  {
    for (const i of tinted) {
      const c = d.subarray(i * 4, i * 4 + 3);
      const rule = tint.rules.find((r) => r.min.every((v, k) => c[k] >= v && c[k] <= r.max[k]));
      if (!rule) continue;
      const light = (c[0] + c[1] + c[2]) / 3;
      if (rule.floor) {
        const k = Math.min(1, (light * (rule.gain || 1)) / 160);
        c.set(rule.floor.map((v, j) => v + rule.to[j] * k));
      } else c.set(rule.to.map((v) => (light > 200 ? v + (255 - v) * ((light - 200) / 55) : (v * light) / 200)));
    }
  }
  return { sheet: { img, W, H }, frames };
}

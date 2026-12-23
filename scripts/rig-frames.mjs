// Animación por piezas ("marioneta"): corta una sola imagen en partes, las articula y arma los cuadros de cada acción.
// Las piezas, articulaciones y poses de cada personaje están en art-src/rigs.json
import fs from 'node:fs';
import path from 'node:path';
import { PNG } from 'pngjs';

const inPoly = (poly, x, y) => poly.reduce((odd, [x1, y1], i) => {
  const [x2, y2] = poly[(i + 1) % poly.length];
  return (y1 > y) !== (y2 > y) && x < ((x2 - x1) * (y - y1)) / (y2 - y1) + x1 ? !odd : odd;
}, false);

// Matrices afines [a, b, c, d, e, f]: x' = a·x + c·y + e ; y' = b·x + d·y + f
const mul = (m, n) => [
  m[0] * n[0] + m[2] * n[1], m[1] * n[0] + m[3] * n[1],
  m[0] * n[2] + m[2] * n[3], m[1] * n[2] + m[3] * n[3],
  m[0] * n[4] + m[2] * n[5] + m[4], m[1] * n[4] + m[3] * n[5] + m[5],
];
// Giro (grados, positivo = horario), estirado a lo largo de "axis" y corrimiento, alrededor del pivote
function local([px, py], [deg = 0, dx = 0, dy = 0, stretch = 1] = [], axis = 90) {
  const turn = (a) => [Math.cos(a), Math.sin(a), -Math.sin(a), Math.cos(a), 0, 0];
  const along = (axis * Math.PI) / 180;
  let m = [1, 0, 0, 1, px + dx, py + dy];
  for (const n of [turn((deg * Math.PI) / 180), turn(along), [stretch, 0, 0, 1, 0, 0], turn(-along), [1, 0, 0, 1, -px, -py]]) m = mul(m, n);
  return m;
}

export function rigFrames(root, id) {
  const rig = JSON.parse(fs.readFileSync(path.join(root, 'art-src/rigs.json'), 'utf8'))[id];
  const src = PNG.sync.read(fs.readFileSync(path.join(root, 'art-src', `${id}.png`)));
  const { width: W, height: H, data } = src;
  const unit = (rig.ground - rig.top) / 100; // los corrimientos de las poses van en centésimos del alto

  // Cada píxel va a la primera pieza cuyo contorno lo contiene; el resto es la base
  const parts = rig.parts.map((p) => ({ ...p, mask: new Uint8Array(W * H) }));
  const base = parts.find((p) => !p.poly);
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const i = y * W + x;
      if (data[i * 4 + 3] < 128) continue;
      (parts.find((p) => p.poly && inPoly(p.poly, x + 0.5, y + 0.5)) || base).mask[i] = 1;
    }
  }
  // En cada articulación las dos piezas comparten un redondel, así al girar no se abre un hueco
  for (const p of parts) {
    if (!p.joint) continue;
    const other = parts.find((q) => q.name === p.parent);
    const [cx, cy] = p.pivot;
    for (let y = Math.max(0, cy - p.joint); y < Math.min(H, cy + p.joint); y++) {
      for (let x = Math.max(0, cx - p.joint); x < Math.min(W, cx + p.joint); x++) {
        const i = y * W + x;
        if ((x - cx) ** 2 + (y - cy) ** 2 > p.joint ** 2 || data[i * 4 + 3] < 128) continue;
        if (p.mask[i] || other.mask[i]) p.mask[i] = other.mask[i] = 1;
      }
    }
  }
  // Lo que una pieza tapaba del cuerpo (se ve al moverla) se rellena con el color indicado
  const fills = parts.filter((p) => p.fill).map((p) => ({ p, over: p.fill }));

  const padX = Math.round(W * 0.45);
  const padY = Math.round(H * 0.25);
  const FW = W + padX * 2;
  const FH = H + padY * 2;

  function render(pose) {
    const out = new Uint8Array(FW * FH * 4);
    const world = new Map();
    const matrix = (p) => {
      if (!world.has(p.name)) {
        const parent = p.parent ? matrix(parts.find((q) => q.name === p.parent)) : [1, 0, 0, 1, padX, padY];
        const [deg, dx = 0, dy = 0, stretch] = pose[p.name] || [];
        world.set(p.name, mul(parent, local(p.pivot, [deg, dx * unit, dy * unit, stretch], p.axis)));
      }
      return world.get(p.name);
    };
    for (const p of [...parts].sort((a, b) => a.z - b.z)) {
      const m = matrix(p);
      const det = m[0] * m[3] - m[1] * m[2];
      const wave = p.wave ? (pose.wave || 0) * unit : 0;
      for (let y = 0; y < FH; y++) {
        for (let x = 0; x < FW; x++) {
          const rx = x + 0.5 - m[4];
          const ry = y + 0.5 - m[5];
          let u = (m[3] * rx - m[2] * ry) / det;
          const v = (m[0] * ry - m[1] * rx) / det;
          // La capa ondea: cuanto más abajo, más se corre
          if (wave) u -= wave * Math.max(0, (v - p.pivot[1]) / (rig.ground - p.pivot[1])) * Math.sin(v / (unit * 9) + (pose.phase || 0));
          if (u < 0 || v < 0 || u >= W || v >= H) continue;
          const i = (v | 0) * W + (u | 0);
          let color = null;
          if (p.mask[i]) color = data.subarray(i * 4, i * 4 + 3);
          else if (p.name === base.name) color = fills.find((f) => inPoly(f.over.poly, u, v))?.over.color;
          if (color) out.set([color[0], color[1], color[2], 255], (y * FW + x) * 4);
        }
      }
    }
    return out;
  }

  const rows = Object.entries(rig.poses);
  const count = rows.reduce((n, [, list]) => n + list.length, 0);
  const img = { width: FW * count, height: FH, data: new Uint8Array(FW * count * FH * 4) };
  const frames = {};
  const anchors = {};
  let n = 0;
  for (const [row, list] of rows) {
    frames[row] = [];
    anchors[row] = [];
    for (const pose of list) {
      const cell = render(pose);
      const f = { list: [], x0: img.width, x1: 0, y0: FH, y1: 0 };
      for (let y = 0; y < FH; y++) {
        img.data.set(cell.subarray(y * FW * 4, (y + 1) * FW * 4), (y * img.width + n * FW) * 4);
        for (let x = 0; x < FW; x++) {
          if (!cell[(y * FW + x) * 4 + 3]) continue;
          const gx = n * FW + x;
          f.list.push(y * img.width + gx);
          f.x0 = Math.min(f.x0, gx);
          f.x1 = Math.max(f.x1, gx + 1);
          f.y0 = Math.min(f.y0, y);
          f.y1 = Math.max(f.y1, y + 1);
        }
      }
      frames[row].push(f);
      anchors[row].push({ ax: n * FW + padX + rig.center, ay: padY + rig.ground });
      n++;
    }
  }
  return { sheet: { img, W: img.width, H: FH }, frames, anchors };
}

// Masteriza las frases del narrador: recorta silencios, realza consonantes, comprime y empareja el volumen.
import fs from 'node:fs';
import path from 'node:path';

const [, , from, to] = process.argv;

const readWav = (file) => {
  const b = fs.readFileSync(file);
  let at = 12;
  let rate = 0;
  while (at + 8 <= b.length) {
    const id = b.toString('ascii', at, at + 4);
    const size = b.readUInt32LE(at + 4);
    if (id === 'fmt ') rate = b.readUInt32LE(at + 12);
    if (id === 'data') {
      const n = Math.floor(Math.min(size, b.length - at - 8) / 2);
      return { rate, data: Float32Array.from({ length: n }, (_, i) => b.readInt16LE(at + 8 + i * 2) / 32768) };
    }
    at += 8 + size + (size % 2);
  }
  throw new Error(`Sin audio: ${file}`);
};

const writeWav = (file, rate, data) => {
  const b = Buffer.alloc(44 + data.length * 2);
  b.write('RIFF', 0);
  b.writeUInt32LE(36 + data.length * 2, 4);
  b.write('WAVEfmt ', 8);
  [16, 0x10001, rate, rate * 2, 0x100002].forEach((v, i) => b.writeUInt32LE(v, 16 + i * 4));
  b.write('data', 36);
  b.writeUInt32LE(data.length * 2, 40);
  data.forEach((v, i) => b.writeInt16LE(Math.round(Math.max(-1, Math.min(1, v)) * 32767), 44 + i * 2));
  fs.writeFileSync(file, b);
};

const peakOf = (data) => data.reduce((m, v) => Math.max(m, Math.abs(v)), 0) || 1;

for (const name of fs.readdirSync(from).filter((f) => f.endsWith('.wav'))) {
  const { rate, data } = readWav(path.join(from, name));
  const first = data.findIndex((v) => Math.abs(v) > 0.012);
  let last = data.length - 1;
  while (last > first && Math.abs(data[last]) < 0.012) last--;
  const cut = data.slice(Math.max(0, first - rate * 0.01), Math.min(data.length, last + rate * 0.08));

  const peak = peakOf(cut);
  let prev = 0;
  let env = 0;
  const out = cut.map((v) => {
    const x = v / peak;
    const bright = x + (x - prev) * 0.35; // consonantes más nítidas
    prev = x;
    env = Math.max(Math.abs(bright), env * 0.9992);
    const squeezed = env > 0.28 ? bright * Math.pow(env / 0.28, -0.5) : bright; // compresor
    return Math.tanh(squeezed * 2.1); // saturación suave: suena gritado sin romperse
  });
  const top = peakOf(out);
  writeWav(path.join(to, name), rate, out.map((v) => (v / top) * 0.94));
  console.log(name, (out.length / rate).toFixed(2), 's', rate, 'Hz');
}

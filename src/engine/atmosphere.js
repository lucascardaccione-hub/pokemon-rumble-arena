// Ambiente de cada escenario, dibujado detrás de los personajes: partículas y viñeta.
// Las partículas salen de su índice y del reloj, así no guardan estado ni piden memoria.

const THEMES = {
  indigo: { n: 46, colors: ['#fde047', '#38bdf8', '#f472b6', '#ffffff'], shape: 'confetti', vx: 0.008, vy: 0.055, size: 5 },
  volcano: { n: 60, colors: ['#fb923c', '#f97316', '#fde047'], shape: 'glow', vx: 0.012, vy: -0.085, size: 3.2 },
  powerplant: { n: 34, colors: ['#7dd3fc', '#fde047'], shape: 'spark', vx: 0.02, vy: -0.03, size: 3 },
  rockcanyon: { n: 55, colors: ['#fcd9a8', '#e7b77c'], shape: 'dust', vx: 0.09, vy: 0.006, size: 2.6 },
  skypillar: { n: 30, colors: ['#ffffff', '#d9f99d'], shape: 'leaf', vx: 0.05, vy: 0.022, size: 5 },
  distortion: { n: 44, colors: ['#c084fc', '#f0abfc', '#818cf8'], shape: 'glow', vx: -0.008, vy: -0.035, size: 4 },
  seafoam: { n: 42, colors: ['#e0f2fe', '#a5f3fc'], shape: 'bubble', vx: 0.006, vy: -0.05, size: 5 },
  moonlight: { n: 55, colors: ['#fef9c3', '#bef264'], shape: 'firefly', vx: 0.01, vy: -0.006, size: 2.4 },
  safari: { n: 34, colors: ['#86efac', '#4ade80', '#facc15'], shape: 'leaf', vx: 0.035, vy: 0.045, size: 6 },
  beach: { n: 40, colors: ['#fef3c7', '#fdba74'], shape: 'firefly', vx: 0.018, vy: -0.012, size: 2.8 },
};

const seed = (i, k) => {
  const v = Math.sin(i * 127.1 + k * 311.7) * 43758.5453;
  return v - Math.floor(v);
};
const wrap = (v) => v - Math.floor(v);

let vignette = null;

export function drawAtmosphere(ctx, width, height, stageId, t) {
  const theme = THEMES[stageId] || THEMES.indigo;
  ctx.save();
  for (let i = 0; i < theme.n; i++) {
    const depth = 0.45 + seed(i, 3) * 0.9; // las más cercanas son más grandes y rápidas
    const x = wrap(seed(i, 1) + t * theme.vx * depth) * width + Math.sin(t * (0.7 + seed(i, 4)) + i) * 14;
    const y = wrap(seed(i, 2) + t * theme.vy * depth) * height;
    const s = theme.size * depth;
    const color = theme.colors[i % theme.colors.length];
    ctx.globalAlpha = 0.28 + seed(i, 5) * 0.4;
    ctx.fillStyle = color;
    ctx.strokeStyle = color;
    ctx.beginPath();
    if (theme.shape === 'confetti' || theme.shape === 'leaf') {
      const spin = t * (1.5 + seed(i, 6) * 2) + i;
      ctx.ellipse(x, y, s, s * 0.45 * Math.abs(Math.cos(spin)) + 0.6, spin * 0.4, 0, Math.PI * 2);
      ctx.fill();
    } else if (theme.shape === 'bubble') {
      ctx.lineWidth = 1.3;
      ctx.arc(x, y, s, 0, Math.PI * 2);
      ctx.stroke();
    } else if (theme.shape === 'spark') {
      if (seed(i, Math.floor(t * 8)) < 0.6) continue;
      ctx.lineWidth = 1.5;
      ctx.moveTo(x - s * 2, y + s);
      ctx.lineTo(x, y - s * 0.6);
      ctx.lineTo(x + s * 0.5, y + s * 0.8);
      ctx.lineTo(x + s * 2.2, y - s);
      ctx.stroke();
    } else {
      // brillo redondo: un halo suave y el centro
      const twinkle = theme.shape === 'firefly' ? 0.5 + 0.5 * Math.sin(t * 3 + i * 2.1) : 1;
      if (theme.shape !== 'dust') {
        ctx.globalAlpha *= 0.3 * twinkle;
        ctx.arc(x, y, s * 2.6, 0, Math.PI * 2);
        ctx.fill();
        ctx.beginPath();
        ctx.globalAlpha = Math.min(0.85, ctx.globalAlpha * 3.3);
      }
      ctx.arc(x, y, s * 0.8, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  ctx.globalAlpha = 1;
  if (!vignette) {
    vignette = ctx.createRadialGradient(width / 2, height * 0.55, height * 0.4, width / 2, height * 0.55, width * 0.66);
    vignette.addColorStop(0, 'rgba(2, 6, 20, 0)');
    vignette.addColorStop(1, 'rgba(2, 6, 20, 0.5)');
  }
  ctx.fillStyle = vignette;
  ctx.fillRect(0, 0, width, height);
  ctx.restore();
}

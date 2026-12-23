// Cinemática del ganador: el Pokémon o el equipo entra en grande antes de mostrar el resultado.
import { FighterSpriteAnimator, getFraming } from './spriteAnimator.js';

const DURATION = 4.6;
const SKIP_AFTER = 0.7; // para que el último golpe del combate no la saltee sin querer

const clamp = (v) => Math.max(0, Math.min(1, v));
const easeOutBack = (k) => 1 + 2.7 * (k - 1) ** 3 + 1.7 * (k - 1) ** 2;

export function playVictoryCinematic({ winners, title, color = '#fde047' }) {
  const list = winners.slice(0, 3);
  if (!list.length) return Promise.resolve();
  const canvas = document.createElement('canvas');
  canvas.width = 1280;
  canvas.height = 720;
  canvas.setAttribute('role', 'img');
  canvas.setAttribute('aria-label', title);
  canvas.style.cssText = 'position:fixed;inset:0;width:100%;height:100%;object-fit:cover;z-index:100000;cursor:pointer;background:#04060f';
  document.body.appendChild(canvas);
  const ctx = canvas.getContext('2d');

  const actors = list.map((f) => {
    const id = f.activeSpriteId || f.data.id;
    const animator = new FighterSpriteAnimator();
    animator.loadPokemon(id, Boolean(f.isShiny));
    return { f, animator, key: f.isShiny ? `${id}_shiny` : id, filter: f.getVisualFilter?.() || 'none' };
  });

  return new Promise((resolve) => {
    let start = null;
    let done = false;
    const finish = () => {
      if (done) return;
      done = true;
      window.removeEventListener('keydown', onKey, true);
      clearTimeout(safety);
      canvas.remove();
      resolve();
    };
    const elapsed = () => (start === null ? 0 : (performance.now() - start) / 1000);
    const onKey = (e) => {
      e.stopPropagation();
      e.preventDefault();
      if (elapsed() > SKIP_AFTER) finish();
    };
    window.addEventListener('keydown', onKey, true);
    // En 'click' y no al apoyar el dedo: así el toque no cae en los botones del cartel
    canvas.addEventListener('click', () => elapsed() > SKIP_AFTER && finish());
    // Con la pestaña oculta no corren los cuadros: igual hay que llegar al resultado
    const safety = setTimeout(finish, (DURATION + 0.5) * 1000);

    const frame = (now) => {
      if (done) return;
      start ??= now;
      const t = (now - start) / 1000;
      if (t >= DURATION) return finish();
      if (elapsed() > SKIP_AFTER && [...(navigator.getGamepads?.() || [])].some((p) => p?.buttons[0]?.pressed || p?.buttons[9]?.pressed)) return finish();
      draw(ctx, actors, title, color, t);
      requestAnimationFrame(frame);
    };
    requestAnimationFrame(frame);
  });
}

function draw(ctx, actors, title, color, t) {
  const W = 1280;
  const H = 720;
  ctx.fillStyle = '#04060f';
  ctx.fillRect(0, 0, W, H);

  // Rayos que giran detrás del ganador
  ctx.save();
  ctx.translate(W / 2, H * 0.52);
  ctx.rotate(t * 0.22);
  ctx.fillStyle = color;
  ctx.globalAlpha = 0.13;
  for (let i = 0; i < 16; i++) {
    ctx.rotate(Math.PI / 8);
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(900, -75);
    ctx.lineTo(900, 75);
    ctx.fill();
  }
  ctx.restore();
  const halo = ctx.createRadialGradient(W / 2, H * 0.52, 20, W / 2, H * 0.52, 520);
  halo.addColorStop(0, 'rgba(255, 255, 255, 0.3)');
  halo.addColorStop(1, 'rgba(4, 6, 15, 0)');
  ctx.fillStyle = halo;
  ctx.fillRect(0, 0, W, H);

  // Los ganadores: entran de a uno, el primero al centro
  const slots = actors.length === 1 ? [0] : actors.length === 2 ? [-0.55, 0.55] : [0, -1, 1];
  const zoom = 1 + 0.06 * clamp(t / DURATION);
  const floor = H * 0.76;
  const box = actors.length === 1 ? 420 : 310;
  actors.forEach((a, i) => {
    const k = clamp((t - 0.15 - i * 0.22) / 0.5);
    if (!k) return;
    const x = W / 2 + slots[i] * 340;
    ctx.save();
    ctx.translate(x, floor);
    ctx.scale(zoom, zoom);
    ctx.fillStyle = 'rgba(0, 0, 0, 0.5)';
    ctx.beginPath();
    ctx.ellipse(0, 4, box * 0.3, box * 0.055, 0, 0, Math.PI * 2);
    ctx.fill();
    const attacking = t > 1.4 + i * 0.2 && t < 2.3 + i * 0.2;
    const sprite = a.animator.getFrameRect(attacking ? 'attack2' : 'idle', attacking ? t - 1.4 - i * 0.2 : t);
    const framing = getFraming(a.key);
    if (sprite && framing) {
      const size = box * framing * easeOutBack(k);
      const hop = t > 2.4 ? Math.abs(Math.sin((t - 2.4) * 5 + i)) * 26 : 0;
      ctx.imageSmoothingEnabled = false;
      ctx.shadowColor = color;
      ctx.shadowBlur = 24;
      if (a.filter && a.filter !== 'none') ctx.filter = a.filter;
      ctx.drawImage(sprite.image, sprite.sx, sprite.sy, sprite.sw, sprite.sh, -size / 2, -size * 0.875 - hop, size, size);
    }
    ctx.restore();
  });

  // Papelitos
  const colors = ['#fde047', '#38bdf8', '#f472b6', '#4ade80', '#ffffff'];
  for (let i = 0; i < 140; i++) {
    const r = (n) => Math.abs(Math.sin(i * 91.7 + n * 47.3) * 43758.5453) % 1;
    const y = ((r(1) + t * (0.12 + r(2) * 0.22)) % 1) * H;
    const x = r(3) * W + Math.sin(t * 2 + i) * 22;
    ctx.fillStyle = colors[i % colors.length];
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(t * (2 + r(4) * 4) + i);
    ctx.fillRect(-5, -3, 10, 6 * Math.abs(Math.cos(t * 4 + i)) + 1);
    ctx.restore();
  }

  // Franjas de cine y carteles
  const bar = 82 * clamp(t / 0.35);
  ctx.fillStyle = '#000';
  ctx.fillRect(0, 0, W, bar);
  ctx.fillRect(0, H - bar, W, bar);

  const k = easeOutBack(clamp((t - 0.6) / 0.45));
  if (t > 0.6) {
    ctx.save();
    ctx.textAlign = 'center';
    ctx.lineJoin = 'round';
    ctx.translate(W / 2, 170);
    ctx.scale(k, k);
    ctx.font = 'italic 900 84px "Segoe UI", system-ui, sans-serif';
    ctx.lineWidth = 12;
    ctx.strokeStyle = '#050811';
    ctx.strokeText('¡VICTORIA!', 0, 0);
    ctx.fillStyle = '#fde047';
    ctx.fillText('¡VICTORIA!', 0, 0);
    ctx.restore();

    ctx.textAlign = 'center';
    ctx.lineJoin = 'round';
    ctx.font = '900 36px "Segoe UI", system-ui, sans-serif';
    ctx.lineWidth = 8;
    ctx.strokeStyle = '#050811';
    ctx.strokeText(title, W / 2, H - 102, W - 80);
    ctx.fillStyle = '#ffffff';
    ctx.fillText(title, W / 2, H - 102, W - 80);
  }
  if (t > SKIP_AFTER) {
    ctx.textAlign = 'right';
    ctx.font = '600 18px "Segoe UI", system-ui, sans-serif';
    ctx.fillStyle = 'rgba(255, 255, 255, 0.6)';
    ctx.fillText('Tocá o apretá una tecla para saltar', W - 28, H - 32);
  }

  // Fogonazo de entrada
  if (t < 0.35) {
    ctx.fillStyle = `rgba(255, 255, 255, ${1 - t / 0.35})`;
    ctx.fillRect(0, 0, W, H);
  }
}

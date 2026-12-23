// Carteles de la victoria. Los ganadores festejan en el estadio (game.startVictoryScene); acá va lo que se superpone.
const DURATION = 4.6;
const SKIP_AFTER = 0.7; // para que el último golpe del combate no la saltee sin querer

const clamp = (v) => Math.max(0, Math.min(1, v));
const easeOutBack = (k) => 1 + 2.7 * (k - 1) ** 3 + 1.7 * (k - 1) ** 2;

export function playVictoryCinematic({ title, color = '#fde047' }) {
  const canvas = document.createElement('canvas');
  canvas.width = 1280;
  canvas.height = 720;
  canvas.setAttribute('role', 'img');
  canvas.setAttribute('aria-label', title);
  canvas.style.cssText = 'position:fixed;inset:0;width:100%;height:100%;object-fit:contain;z-index:100000;cursor:pointer';
  document.body.appendChild(canvas);
  const ctx = canvas.getContext('2d');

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
      if (t > SKIP_AFTER && [...(navigator.getGamepads?.() || [])].some((p) => p?.buttons[0]?.pressed || p?.buttons[9]?.pressed)) return finish();
      draw(ctx, title, color, t);
      requestAnimationFrame(frame);
    };
    requestAnimationFrame(frame);
  });
}

function draw(ctx, title, color, t) {
  const W = 1280;
  const H = 720;
  ctx.clearRect(0, 0, W, H);

  // Papelitos
  const colors = ['#fde047', '#38bdf8', '#f472b6', '#4ade80', '#ffffff'];
  for (let i = 0; i < 70; i++) {
    const r = (n) => Math.abs(Math.sin(i * 91.7 + n * 47.3) * 43758.5453) % 1;
    const y = ((r(1) + t * (0.12 + r(2) * 0.22)) % 1) * H;
    const x = r(3) * W + Math.sin(t * 2 + i) * 22;
    ctx.fillStyle = colors[i % colors.length];
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(t * (2 + r(4) * 4) + i);
    ctx.fillRect(-4, -2, 8, 5 * Math.abs(Math.cos(t * 4 + i)) + 1);
    ctx.restore();
  }

  // Franja inferior, como el cartel de la presentación
  const k = easeOutBack(clamp((t - 0.4) / 0.45));
  if (t > 0.4) {
    ctx.save();
    ctx.translate(W / 2, H - 112);
    ctx.scale(k, k);
    ctx.fillStyle = 'rgba(5, 8, 17, 0.85)';
    ctx.strokeStyle = color;
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.roundRect(-330, -48, 660, 100, 14);
    ctx.fill();
    ctx.stroke();
    ctx.textAlign = 'center';
    ctx.font = 'italic 900 46px "Segoe UI", system-ui, sans-serif';
    ctx.fillStyle = '#fde047';
    ctx.fillText('¡VICTORIA!', 0, -4);
    ctx.font = '800 24px "Segoe UI", system-ui, sans-serif';
    ctx.fillStyle = '#ffffff';
    ctx.fillText(title, 0, 34, 620);
    ctx.restore();
  }
  if (t > SKIP_AFTER) {
    ctx.textAlign = 'right';
    ctx.font = '600 16px "Segoe UI", system-ui, sans-serif';
    ctx.fillStyle = 'rgba(255, 255, 255, 0.75)';
    ctx.fillText('Tocá o apretá una tecla para saltar', W - 24, H - 20);
  }
}

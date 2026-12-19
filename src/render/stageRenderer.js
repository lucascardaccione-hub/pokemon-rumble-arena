// Renderizador visual detallado de los 5 estadios, plataformas móviles, peligros ambientales e ítems

import { ARENA_WIDTH, ARENA_HEIGHT } from '../data/stages.js';

export function renderStageBackground(ctx, stage, time, matchState = {}) {
  const { fighters = [], hazardState = {} } = matchState;

  switch (stage.id) {
    case 'volcano':
      drawVolcanoBg(ctx, time);
      break;
    case 'powerplant':
      drawPowerPlantBg(ctx, time, hazardState);
      break;
    case 'skypillar':
      drawSkyPillarBg(ctx, time, hazardState);
      break;
    case 'distortion':
      drawDistortionBg(ctx, time);
      break;
    case 'indigo':
    default:
      drawIndigoBg(ctx, time, fighters);
      break;
  }

  // Barreras laterales de energía (rebotan en golpes fuertes)
  drawEnergyWalls(ctx, stage, time, hazardState);

  // Suelo principal y zonas especiales
  drawMainGround(ctx, stage, time);

  // Plataformas flotantes
  drawPlatforms(ctx, stage, matchState.platforms || stage.platforms, time);

  // Peligros dinámicos activos (avisos y erupciones/rayos/portales)
  drawStageHazards(ctx, stage, time, hazardState);
}

function drawIndigoBg(ctx, time, fighters) {
  const sky = ctx.createLinearGradient(0, 0, 0, ARENA_HEIGHT);
  sky.addColorStop(0, '#091224');
  sky.addColorStop(0.55, '#13284c');
  sky.addColorStop(1, '#1e293b');
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, ARENA_WIDTH, ARENA_HEIGHT);

  // Haces de reflectores de estadio
  for (let i = 0; i < 4; i++) {
    const bx = 180 + i * 305;
    const angle = Math.sin(time * 0.9 + i * 1.4) * 0.16;
    ctx.save();
    ctx.translate(bx, 40);
    ctx.rotate(angle);
    const beam = ctx.createLinearGradient(0, 0, 0, 520);
    beam.addColorStop(0, 'rgba(56, 189, 248, 0.22)');
    beam.addColorStop(1, 'rgba(56, 189, 248, 0)');
    ctx.fillStyle = beam;
    ctx.beginPath();
    ctx.moveTo(-25, 0);
    ctx.lineTo(-130, 520);
    ctx.lineTo(130, 520);
    ctx.lineTo(25, 0);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }

  // Gradas con luces del público parpadeando
  ctx.fillStyle = '#0f172a';
  ctx.beginPath();
  ctx.moveTo(0, 420);
  ctx.quadraticCurveTo(ARENA_WIDTH / 2, 360, ARENA_WIDTH, 420);
  ctx.lineTo(ARENA_WIDTH, 620);
  ctx.lineTo(0, 620);
  ctx.closePath();
  ctx.fill();

  for (let row = 0; row < 4; row++) {
    for (let col = 0; col < 32; col++) {
      const cx = 30 + col * 39 + (row % 2) * 18;
      const cy = 440 + row * 34;
      const pulse = Math.sin(time * 6 + col * 1.7 + row * 2.3);
      ctx.fillStyle = pulse > 0.65 ? '#fde047' : pulse > 0 ? '#38bdf8' : 'rgba(148,163,184,0.28)';
      ctx.fillRect(cx, cy, 5, 5);
    }
  }

  // Pantalla Jumbotron gigante en vivo en el centro del fondo
  const jx = 430;
  const jy = 128;
  const jw = 420;
  const jh = 148;
  ctx.save();
  ctx.fillStyle = 'rgba(15, 23, 42, 0.9)';
  ctx.strokeStyle = '#38bdf8';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.roundRect(jx, jy, jw, jh, 14);
  ctx.fill();
  ctx.stroke();

  // Emblema Pokébola sutil en el Jumbotron
  ctx.strokeStyle = 'rgba(56, 189, 248, 0.2)';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.arc(jx + jw / 2, jy + jh / 2, 42, 0, Math.PI * 2);
  ctx.stroke();

  if (fighters.length >= 2) {
    const [f1, f2] = fighters;
    ctx.font = '800 15px "Segoe UI", sans-serif';
    ctx.fillStyle = '#e2e8f0';
    ctx.textAlign = 'left';
    ctx.fillText(f1.name.toUpperCase(), jx + 22, jy + 36);
    ctx.textAlign = 'right';
    ctx.fillText(f2.name.toUpperCase(), jx + jw - 22, jy + 36);

    const p1Ratio = Math.max(0, f1.hp / f1.maxHp);
    const p2Ratio = Math.max(0, f2.hp / f2.maxHp);

    ctx.fillStyle = '#1e293b';
    ctx.fillRect(jx + 22, jy + 48, 150, 14);
    ctx.fillRect(jx + jw - 172, jy + 48, 150, 14);

    ctx.fillStyle = f1.data.color;
    ctx.fillRect(jx + 22, jy + 48, 150 * p1Ratio, 14);
    ctx.fillStyle = f2.data.color;
    ctx.fillRect(jx + jw - 22 - 150 * p2Ratio, jy + 48, 150 * p2Ratio, 14);

    ctx.textAlign = 'center';
    ctx.font = '900 22px "Segoe UI", sans-serif';
    ctx.fillStyle = '#38bdf8';
    ctx.fillText('VS', jx + jw / 2, jy + 62);

    ctx.font = '700 12px "Segoe UI", sans-serif';
    ctx.fillStyle = '#94a3b8';
    ctx.fillText('LIGA POKÉMON • TRANSMISIÓN EN VIVO', jx + jw / 2, jy + 124);
  }
  ctx.restore();
}

function drawVolcanoBg(ctx, time) {
  const grad = ctx.createLinearGradient(0, 0, 0, ARENA_HEIGHT);
  grad.addColorStop(0, '#1c0808');
  grad.addColorStop(0.55, '#45120b');
  grad.addColorStop(1, '#9a3412');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, ARENA_WIDTH, ARENA_HEIGHT);

  // Siluetas de picos volcánicos
  ctx.fillStyle = '#2a0c09';
  ctx.beginPath();
  ctx.moveTo(0, 560);
  ctx.lineTo(240, 250);
  ctx.lineTo(420, 460);
  ctx.lineTo(640, 210);
  ctx.lineTo(860, 450);
  ctx.lineTo(1060, 240);
  ctx.lineTo(ARENA_WIDTH, 550);
  ctx.lineTo(ARENA_WIDTH, ARENA_HEIGHT);
  ctx.lineTo(0, ARENA_HEIGHT);
  ctx.closePath();
  ctx.fill();

  // Ríos de lava luminosos en la montaña central
  ctx.strokeStyle = 'rgba(251, 146, 60, 0.55)';
  ctx.lineWidth = 6;
  ctx.beginPath();
  ctx.moveTo(640, 215);
  ctx.quadraticCurveTo(615, 340, 650, 480);
  ctx.stroke();

  // Brasas ascendentes
  for (let i = 0; i < 26; i++) {
    const ex = ((i * 113 + time * 35 * ((i % 3) + 1)) % ARENA_WIDTH);
    const ey = ARENA_HEIGHT - ((i * 77 + time * 85) % ARENA_HEIGHT);
    ctx.fillStyle = i % 2 === 0 ? '#fde047' : '#fb923c';
    ctx.beginPath();
    ctx.arc(ex, ey, 2 + (i % 3), 0, Math.PI * 2);
    ctx.fill();
  }
}

function drawPowerPlantBg(ctx, time, hazardState) {
  const grad = ctx.createLinearGradient(0, 0, 0, ARENA_HEIGHT);
  grad.addColorStop(0, '#070b19');
  grad.addColorStop(0.6, '#0f1c36');
  grad.addColorStop(1, '#111827');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, ARENA_WIDTH, ARENA_HEIGHT);

  // Rejilla cyberpunk
  ctx.strokeStyle = 'rgba(56, 189, 248, 0.08)';
  ctx.lineWidth = 1;
  for (let x = 0; x < ARENA_WIDTH; x += 64) {
    ctx.beginPath();
    ctx.moveTo(x, 0);
    ctx.lineTo(x, ARENA_HEIGHT);
    ctx.stroke();
  }
  for (let y = 0; y < ARENA_HEIGHT; y += 64) {
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(ARENA_WIDTH, y);
    ctx.stroke();
  }

  // Dos grandes bobinas de Tesla en el fondo lateral
  const charging = hazardState.teslaPhase === 'warn' || hazardState.teslaPhase === 'active';
  [180, 1100].forEach((tx) => {
    ctx.fillStyle = '#1e293b';
    ctx.strokeStyle = '#475569';
    ctx.lineWidth = 2;
    ctx.fillRect(tx - 28, 220, 56, 395);
    ctx.strokeRect(tx - 28, 220, 56, 395);

    for (let r = 0; r < 5; r++) {
      ctx.fillStyle = charging ? '#fde047' : '#38bdf8';
      ctx.fillRect(tx - 38, 245 + r * 36, 76, 10);
    }

    ctx.save();
    ctx.fillStyle = charging ? '#facc15' : '#0ea5e9';
    ctx.shadowColor = charging ? '#fde047' : '#38bdf8';
    ctx.shadowBlur = charging ? 26 : 12;
    ctx.beginPath();
    ctx.arc(tx, 196, 26 + (charging ? Math.sin(time * 30) * 3 : 0), 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  });
}

function drawSkyPillarBg(ctx, time, hazardState) {
  const grad = ctx.createLinearGradient(0, 0, 0, ARENA_HEIGHT);
  grad.addColorStop(0, '#062c30');
  grad.addColorStop(0.5, '#0f5257');
  grad.addColorStop(1, '#fde68a');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, ARENA_WIDTH, ARENA_HEIGHT);

  // Sol / halo celestial
  ctx.save();
  ctx.fillStyle = 'rgba(254, 240, 138, 0.25)';
  ctx.beginPath();
  ctx.arc(640, 230, 145 + Math.sin(time * 2) * 8, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();

  // Columnas antiguas en ruinas en el fondo
  ctx.fillStyle = 'rgba(15, 41, 46, 0.55)';
  [160, 380, 900, 1120].forEach((px, i) => {
    const h = 250 + (i % 2) * 80;
    ctx.fillRect(px - 26, 615 - h, 52, h);
    ctx.fillRect(px - 36, 615 - h, 72, 18);
  });

  // Nubes pasando
  for (let i = 0; i < 7; i++) {
    const speed = 22 + (i % 3) * 14 + (hazardState.windActive ? hazardState.windDir * 140 : 0);
    const cx = (((i * 220 + time * speed) % (ARENA_WIDTH + 260)) + (ARENA_WIDTH + 260)) % (ARENA_WIDTH + 260) - 130;
    const cy = 140 + (i % 4) * 105;
    ctx.fillStyle = 'rgba(255, 255, 255, 0.22)';
    ctx.beginPath();
    ctx.ellipse(cx, cy, 85, 26, 0, 0, Math.PI * 2);
    ctx.fill();
  }
}

function drawDistortionBg(ctx, time) {
  const grad = ctx.createRadialGradient(640, 340, 40, 640, 340, 740);
  grad.addColorStop(0, '#3b0764');
  grad.addColorStop(0.55, '#1e1b4b');
  grad.addColorStop(1, '#090617');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, ARENA_WIDTH, ARENA_HEIGHT);

  // Anillos gravitacionales giratorios
  ctx.save();
  ctx.translate(640, 330);
  for (let r = 1; r <= 3; r++) {
    ctx.save();
    ctx.rotate(time * 0.25 * (r % 2 === 0 ? -1 : 1));
    ctx.strokeStyle = `rgba(217, 70, 239, ${0.22 - r * 0.04})`;
    ctx.lineWidth = 2;
    ctx.setLineDash([18, 14]);
    ctx.beginPath();
    ctx.arc(0, 0, r * 115, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
  }
  ctx.restore();

  // Cristales flotantes invertidos
  for (let i = 0; i < 9; i++) {
    const cx = 110 + i * 132;
    const cy = 130 + Math.sin(time * 1.8 + i) * 24 + (i % 3) * 65;
    ctx.fillStyle = i % 2 === 0 ? 'rgba(192, 132, 252, 0.28)' : 'rgba(56, 189, 248, 0.22)';
    ctx.beginPath();
    ctx.moveTo(cx, cy - 26);
    ctx.lineTo(cx + 16, cy);
    ctx.lineTo(cx, cy + 28);
    ctx.lineTo(cx - 16, cy);
    ctx.closePath();
    ctx.fill();
  }
}

function drawEnergyWalls(ctx, stage, time) {
  [stage.wallLeft, stage.wallRight].forEach((wx, idx) => {
    const grad = ctx.createLinearGradient(wx - 10, 0, wx + 10, 0);
    grad.addColorStop(0, 'rgba(0,0,0,0)');
    grad.addColorStop(0.5, stage.accent + '66');
    grad.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = grad;
    ctx.fillRect(wx - 10, 60, 20, stage.groundY - 60);

    ctx.strokeStyle = stage.accent;
    ctx.globalAlpha = 0.45 + Math.sin(time * 5 + idx) * 0.15;
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.moveTo(wx, 75);
    ctx.lineTo(wx, stage.groundY);
    ctx.stroke();
    ctx.globalAlpha = 1;
  });
}

function drawMainGround(ctx, stage, time) {
  const gy = stage.groundY;

  // Base sólida del escenario
  const floorGrad = ctx.createLinearGradient(0, gy, 0, ARENA_HEIGHT);
  if (stage.id === 'volcano') {
    floorGrad.addColorStop(0, '#44403c');
    floorGrad.addColorStop(1, '#1c1917');
  } else if (stage.id === 'skypillar') {
    floorGrad.addColorStop(0, '#0f766e');
    floorGrad.addColorStop(1, '#042f2e');
  } else if (stage.id === 'distortion') {
    floorGrad.addColorStop(0, '#4c1d95');
    floorGrad.addColorStop(1, '#1e1b4b');
  } else {
    floorGrad.addColorStop(0, '#334155');
    floorGrad.addColorStop(1, '#0f172a');
  }

  ctx.fillStyle = floorGrad;
  ctx.fillRect(stage.wallLeft - 20, gy, stage.wallRight - stage.wallLeft + 40, ARENA_HEIGHT - gy);

  // Borde superior luminoso del suelo
  ctx.fillStyle = stage.accent;
  ctx.fillRect(stage.wallLeft - 8, gy, stage.wallRight - stage.wallLeft + 16, 5);

  // Cinta energética central en Central Cyber-Kanto
  if (stage.conveyorSpeed) {
    const cx = 420;
    const cw = 440;
    ctx.fillStyle = '#1e293b';
    ctx.fillRect(cx, gy, cw, 14);
    ctx.strokeStyle = '#facc15';
    ctx.lineWidth = 2;
    const offset = (time * 65) % 28;
    for (let x = cx + offset; x < cx + cw - 12; x += 28) {
      ctx.beginPath();
      ctx.moveTo(x, gy + 3);
      ctx.lineTo(x + 8, gy + 7);
      ctx.lineTo(x, gy + 11);
      ctx.stroke();
    }
  }

  // Fosas de lava hirviente en Monte Ceniza
  if (stage.lavaZones) {
    for (const lz of stage.lavaZones) {
      const lavaGrad = ctx.createLinearGradient(0, gy, 0, gy + 45);
      lavaGrad.addColorStop(0, '#fde047');
      lavaGrad.addColorStop(0.35, '#f97316');
      lavaGrad.addColorStop(1, '#b91c1c');
      ctx.fillStyle = lavaGrad;
      ctx.fillRect(lz.x, gy - 2, lz.w, 45);

      // Burbujas de lava
      for (let b = 0; b < 5; b++) {
        const bx = lz.x + 20 + ((b * 37 + time * 24) % (lz.w - 30));
        const by = gy + 2 + Math.sin(time * 9 + b) * 4;
        ctx.fillStyle = '#fef08a';
        ctx.beginPath();
        ctx.arc(bx, by, 4.5, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  }
}

function drawPlatforms(ctx, stage, platforms, time) {
  for (const p of platforms) {
    ctx.save();
    const grad = ctx.createLinearGradient(p.x, p.y, p.x, p.y + p.h);
    if (p.bouncy) {
      grad.addColorStop(0, '#f472b6');
      grad.addColorStop(1, '#7e22ce');
    } else {
      grad.addColorStop(0, '#475569');
      grad.addColorStop(1, '#1e293b');
    }

    ctx.fillStyle = grad;
    ctx.strokeStyle = p.bouncy ? '#fbcfe8' : stage.accent;
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.roundRect(p.x, p.y, p.w, p.h, 7);
    ctx.fill();
    ctx.stroke();

    if (p.bouncy) {
      ctx.fillStyle = '#fdf2f8';
      ctx.font = '800 10px "Segoe UI", sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('▲ IMPULSO ▲', p.x + p.w / 2, p.y + 13);
    }
    ctx.restore();
  }
}

function drawStageHazards(ctx, stage, time, hazardState) {
  // 1. Géiseres volcánicos
  if (stage.hazardType === 'geysers' && hazardState.geysers) {
    for (const g of hazardState.geysers) {
      if (g.phase === 'warn') {
        const pulse = 0.45 + Math.sin(time * 24) * 0.35;
        ctx.save();
        ctx.fillStyle = `rgba(250, 204, 21, ${pulse})`;
        ctx.fillRect(g.x - 38, stage.groundY - 8, 76, 12);
        ctx.strokeStyle = '#ef4444';
        ctx.lineWidth = 2;
        ctx.setLineDash([6, 6]);
        ctx.strokeRect(g.x - 36, stage.groundY - 260, 72, 260);
        ctx.font = '900 14px "Segoe UI", sans-serif';
        ctx.fillStyle = '#fde047';
        ctx.textAlign = 'center';
        ctx.fillText('¡ERUPCIÓN!', g.x, stage.groundY - 22);
        ctx.restore();
      } else if (g.phase === 'active') {
        ctx.save();
        const colGrad = ctx.createLinearGradient(g.x - 36, 0, g.x + 36, 0);
        colGrad.addColorStop(0, 'rgba(239, 68, 68, 0.85)');
        colGrad.addColorStop(0.5, 'rgba(254, 240, 138, 0.98)');
        colGrad.addColorStop(1, 'rgba(239, 68, 68, 0.85)');
        ctx.fillStyle = colGrad;
        ctx.shadowColor = '#f97316';
        ctx.shadowBlur = 24;
        ctx.beginPath();
        ctx.roundRect(g.x - 36, stage.groundY - 290, 72, 294, 24);
        ctx.fill();
        ctx.restore();
      }
    }
  }

  // 2. Descarga Bobinas Tesla
  if (stage.hazardType === 'tesla') {
    if (hazardState.teslaPhase === 'warn') {
      ctx.save();
      ctx.strokeStyle = 'rgba(250, 204, 21, 0.75)';
      ctx.lineWidth = 3;
      ctx.setLineDash([10, 8]);
      ctx.beginPath();
      ctx.moveTo(180, 445);
      ctx.lineTo(430, 445);
      ctx.moveTo(850, 445);
      ctx.lineTo(1100, 445);
      ctx.stroke();
      ctx.fillStyle = '#fde047';
      ctx.font = '900 13px "Segoe UI", sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('⚡ SOBRECARGA ⚡', 305, 432);
      ctx.fillText('⚡ SOBRECARGA ⚡', 975, 432);
      ctx.restore();
    } else if (hazardState.teslaPhase === 'active') {
      [[180, 440], [840, 1100]].forEach(([x1, x2]) => {
        ctx.save();
        ctx.strokeStyle = '#fef08a';
        ctx.shadowColor = '#38bdf8';
        ctx.shadowBlur = 20;
        ctx.lineWidth = 6;
        ctx.beginPath();
        ctx.moveTo(x1, 445);
        for (let sx = x1 + 22; sx < x2; sx += 22) {
          ctx.lineTo(sx, 445 + (Math.random() - 0.5) * 32);
        }
        ctx.lineTo(x2, 445);
        ctx.stroke();
        ctx.restore();
      });
    }
  }

  // 3. Vendaval en Pilar Celeste
  if (stage.hazardType === 'wind' && hazardState.windActive) {
    ctx.save();
    ctx.strokeStyle = 'rgba(167, 243, 208, 0.42)';
    ctx.lineWidth = 2.5;
    for (let i = 0; i < 14; i++) {
      const wy = 110 + i * 38;
      const rawX = (time * 720 * hazardState.windDir + i * 190) % ARENA_WIDTH;
      const wx = (rawX + ARENA_WIDTH) % ARENA_WIDTH;
      ctx.beginPath();
      ctx.moveTo(wx, wy);
      ctx.lineTo(wx + hazardState.windDir * 75, wy);
      ctx.stroke();
    }
    ctx.restore();
  }

  // 4. Portales Dimensionales en Mundo Distorsión
  if (stage.hasPortals) {
    [
      { x: stage.wallLeft + 26, y: 535, col: '#d946ef' },
      { x: stage.wallRight - 26, y: 535, col: '#38bdf8' },
    ].forEach((pt, idx) => {
      ctx.save();
      ctx.translate(pt.x, pt.y);
      ctx.strokeStyle = pt.col;
      ctx.shadowColor = pt.col;
      ctx.shadowBlur = 18;
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.ellipse(0, 0, 18, 48, 0, 0, Math.PI * 2);
      ctx.stroke();

      ctx.fillStyle = idx === 0 ? 'rgba(217, 70, 239, 0.28)' : 'rgba(56, 189, 248, 0.28)';
      ctx.beginPath();
      ctx.ellipse(0, 0, 14, 42, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    });
  }
}

export function renderArenaItems(ctx, items, time) {
  for (const item of items) {
    const bob = Math.sin(time * 5 + item.idNum) * 5;
    ctx.save();
    ctx.translate(item.x, item.y + bob);

    // Resplandor
    ctx.shadowColor = item.type.glow;
    ctx.shadowBlur = 16;

    if (item.type.id === 'pokeball') {
      // Pokébola clásica brillante
      ctx.fillStyle = '#ef4444';
      ctx.beginPath();
      ctx.arc(0, 0, 15, Math.PI, 0);
      ctx.fill();
      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.arc(0, 0, 15, 0, Math.PI);
      ctx.fill();
      ctx.strokeStyle = '#0f172a';
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.arc(0, 0, 15, 0, Math.PI * 2);
      ctx.moveTo(-15, 0);
      ctx.lineTo(15, 0);
      ctx.stroke();
      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.arc(0, 0, 5, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    } else if (item.type.id === 'sitrus') {
      // Baya Zidra dorada
      ctx.fillStyle = '#facc15';
      ctx.strokeStyle = '#854d0e';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.ellipse(0, 2, 12, 14, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#22c55e';
      ctx.beginPath();
      ctx.ellipse(0, -13, 6, 3.5, -0.3, 0, Math.PI * 2);
      ctx.fill();
    } else if (item.type.id === 'megaorb') {
      // Orbe Mega ADN
      const orbGrad = ctx.createRadialGradient(-3, -3, 2, 0, 0, 15);
      orbGrad.addColorStop(0, '#ffffff');
      orbGrad.addColorStop(0.45, '#38bdf8');
      orbGrad.addColorStop(1, '#a855f7');
      ctx.fillStyle = orbGrad;
      ctx.beginPath();
      ctx.arc(0, 0, 15, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#fde047';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(0, 0, 9, time * 4, time * 4 + Math.PI * 1.3);
      ctx.stroke();
    } else {
      // Cápsula Ataque X
      ctx.fillStyle = '#ef4444';
      ctx.strokeStyle = '#fecaca';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.roundRect(-14, -10, 28, 20, 9);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#ffffff';
      ctx.font = '900 12px "Segoe UI", sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('ATK', 0, 4);
    }

    ctx.restore();
  }
}

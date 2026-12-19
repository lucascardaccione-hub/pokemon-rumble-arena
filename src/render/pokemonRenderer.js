// Renderizador procedural 2D de alta expresividad para los 8 Pokémon y sus Mega Evoluciones
// Funciona tanto en combate (con squash & stretch, poses de ataque, daño y aura) como en retratos UI.

export function drawPokemonCharacter(ctx, id, state = {}) {
  const {
    time = 0,
    facing = 1,
    isMega = false,
    anim = 'idle', // 'idle' | 'run' | 'jump' | 'attack' | 'hit' | 'block'
    attackProgress = 0,
    hitFlash = 0,
    scale = 1,
  } = state;

  ctx.save();
  ctx.scale(facing * scale, scale);

  // Squash & stretch dinámico según animación
  const bob = anim === 'run' ? Math.sin(time * 18) * 3.5 : Math.sin(time * 4.5) * 2.2;
  const lean =
    anim === 'run'
      ? 0.14
      : anim === 'attack'
        ? 0.24 * Math.sin(attackProgress * Math.PI)
        : anim === 'hit'
          ? -0.22
          : 0;

  ctx.translate(0, bob);
  ctx.rotate(lean);

  // Aura de Mega Evolución
  if (isMega) {
    const pulse = 1 + Math.sin(time * 12) * 0.08;
    ctx.save();
    ctx.scale(pulse, pulse);
    const grad = ctx.createRadialGradient(0, -28, 6, 0, -28, 46);
    grad.addColorStop(0, 'rgba(255,255,255,0.55)');
    grad.addColorStop(0.55, getAuraColor(id, 0.38));
    grad.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.arc(0, -28, 46, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  switch (id) {
    case 'pikachu':
      drawPikachu(ctx, time, anim, isMega);
      break;
    case 'charizard':
      drawCharizard(ctx, time, anim, isMega);
      break;
    case 'lucario':
      drawLucario(ctx, time, anim, isMega);
      break;
    case 'greninja':
      drawGreninja(ctx, time, anim, isMega);
      break;
    case 'gengar':
      drawGengar(ctx, time, anim, isMega);
      break;
    case 'mewtwo':
      drawMewtwo(ctx, time, anim, isMega);
      break;
    case 'blaziken':
      drawBlaziken(ctx, time, anim, isMega);
      break;
    case 'gardevoir':
      drawGardevoir(ctx, time, anim, isMega);
      break;
    default:
      drawPikachu(ctx, time, anim, isMega);
  }

  // Flash blanco al recibir impacto
  if (hitFlash > 0) {
    ctx.save();
    ctx.globalCompositeOperation = 'source-atop';
    ctx.fillStyle = `rgba(255, 255, 255, ${Math.min(0.85, hitFlash)})`;
    ctx.fillRect(-60, -90, 120, 110);
    ctx.restore();
  }

  ctx.restore();
}

function getAuraColor(id, alpha) {
  const map = {
    pikachu: `rgba(250, 204, 21, ${alpha})`,
    charizard: `rgba(56, 189, 248, ${alpha})`,
    lucario: `rgba(239, 68, 68, ${alpha})`,
    greninja: `rgba(14, 165, 233, ${alpha})`,
    gengar: `rgba(217, 70, 239, ${alpha})`,
    mewtwo: `rgba(232, 121, 249, ${alpha})`,
    blaziken: `rgba(251, 146, 60, ${alpha})`,
    gardevoir: `rgba(244, 114, 182, ${alpha})`,
  };
  return map[id] || `rgba(255, 220, 100, ${alpha})`;
}

function drawEye(ctx, x, y, r, color = '#111827', angry = false, glow = null) {
  ctx.save();
  if (glow) {
    ctx.shadowColor = glow;
    ctx.shadowBlur = 8;
  }
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.arc(x, y, r, 0, Math.PI * 2);
  ctx.fill();

  // Brillo pupila
  ctx.fillStyle = '#ffffff';
  ctx.beginPath();
  ctx.arc(x + r * 0.28, y - r * 0.28, r * 0.36, 0, Math.PI * 2);
  ctx.fill();

  if (angry) {
    ctx.strokeStyle = '#111827';
    ctx.lineWidth = 2.2;
    ctx.beginPath();
    ctx.moveTo(x - r * 1.1, y - r * 1.1);
    ctx.lineTo(x + r * 1.1, y - r * 0.35);
    ctx.stroke();
  }
  ctx.restore();
}

// 1. PIKACHU
function drawPikachu(ctx, t, anim, isMega) {
  const stride = anim === 'run' ? Math.sin(t * 20) * 7 : 0;
  const yellow = isMega ? '#fef08a' : '#facc15';
  const cheek = isMega ? '#fb7185' : '#ef4444';

  // Cola en forma de rayo
  ctx.save();
  ctx.translate(-14, -18);
  ctx.rotate(Math.sin(t * 9) * 0.14);
  ctx.fillStyle = '#92400e';
  ctx.fillRect(-4, -4, 8, 6);
  ctx.fillStyle = yellow;
  ctx.strokeStyle = '#78350f';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(0, 0);
  ctx.lineTo(-12, -10);
  ctx.lineTo(-5, -13);
  ctx.lineTo(-19, -26);
  ctx.lineTo(-8, -28);
  ctx.lineTo(-22, -43);
  ctx.lineTo(-4, -38);
  ctx.lineTo(-8, -25);
  ctx.lineTo(0, -23);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
  ctx.restore();

  // Patitas
  ctx.fillStyle = '#eab308';
  ctx.beginPath();
  ctx.ellipse(-8 - stride * 0.6, -4, 7, 4.5, 0, 0, Math.PI * 2);
  ctx.ellipse(9 + stride * 0.6, -4, 7, 4.5, 0, 0, Math.PI * 2);
  ctx.fill();

  // Cuerpo rechoncho
  ctx.fillStyle = yellow;
  ctx.strokeStyle = '#854d0e';
  ctx.lineWidth = 2.2;
  ctx.beginPath();
  ctx.ellipse(0, -19, 17, 17, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();

  // Cabeza
  ctx.beginPath();
  ctx.arc(2, -37, 15.5, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();

  // Orejas largas con puntas negras
  const earWiggle = Math.sin(t * 8) * 0.08;
  [-1, 1].forEach((side) => {
    ctx.save();
    ctx.translate(2 + side * 9, -48);
    ctx.rotate(side * 0.42 + earWiggle * side);
    ctx.fillStyle = yellow;
    ctx.beginPath();
    ctx.ellipse(0, -11, 4.5, 13, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#18181b';
    ctx.beginPath();
    ctx.ellipse(0, -19, 3.6, 5.2, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  });

  // Mejillas eléctricas
  ctx.save();
  if (isMega || anim === 'attack') {
    ctx.shadowColor = '#facc15';
    ctx.shadowBlur = 12;
  }
  ctx.fillStyle = cheek;
  ctx.beginPath();
  ctx.arc(11, -33, 4.3, 0, Math.PI * 2);
  ctx.arc(-3, -33, 3.6, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();

  // Ojos y boca
  drawEye(ctx, 8, -39, 3.3, isMega ? '#f59e0b' : '#111827', anim === 'attack', isMega ? '#fde047' : null);
  drawEye(ctx, -1, -39, 2.9, isMega ? '#f59e0b' : '#111827', anim === 'attack');

  ctx.strokeStyle = '#713f12';
  ctx.lineWidth = 1.8;
  ctx.beginPath();
  ctx.arc(5, -34, 2.8, 0.1, Math.PI - 0.1);
  ctx.stroke();

  // Bracito delantero
  ctx.fillStyle = yellow;
  ctx.beginPath();
  ctx.ellipse(12, -21, 6, 4, anim === 'attack' ? -0.5 : 0.2, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
}

// 2. CHARIZARD / MEGA CHARIZARD X
function drawCharizard(ctx, t, anim, isMega) {
  const stride = anim === 'run' ? Math.sin(t * 17) * 7 : 0;
  const bodyCol = isMega ? '#27272a' : '#f97316';
  const bellyCol = isMega ? '#7dd3fc' : '#fde68a';
  const wingInner = isMega ? '#0284c7' : '#0d9488';
  const flameOuter = isMega ? '#0ea5e9' : '#ef4444';
  const flameInner = isMega ? '#e0f2fe' : '#fde047';

  // Alas batientes
  const flap = Math.sin(t * 9) * 0.18 + (anim === 'jump' ? -0.25 : 0);
  ctx.save();
  ctx.translate(-8, -42);
  ctx.rotate(-0.25 + flap);
  ctx.fillStyle = bodyCol;
  ctx.strokeStyle = '#18181b';
  ctx.lineWidth = 2.2;
  ctx.beginPath();
  ctx.moveTo(0, 0);
  ctx.quadraticCurveTo(-24, -26, -34, -10);
  ctx.quadraticCurveTo(-28, 10, -4, 12);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = wingInner;
  ctx.beginPath();
  ctx.moveTo(-3, 2);
  ctx.quadraticCurveTo(-20, -16, -28, -6);
  ctx.quadraticCurveTo(-22, 8, -4, 9);
  ctx.closePath();
  ctx.fill();
  ctx.restore();

  // Cola con llama viva
  ctx.save();
  ctx.translate(-14, -14);
  ctx.strokeStyle = bodyCol;
  ctx.lineWidth = 8;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(0, 0);
  ctx.quadraticCurveTo(-20, 2, -26, -14);
  ctx.stroke();

  const flicker = 1 + Math.sin(t * 25) * 0.2;
  ctx.fillStyle = flameOuter;
  ctx.shadowColor = flameOuter;
  ctx.shadowBlur = 12;
  ctx.beginPath();
  ctx.arc(-28, -19, 7.5 * flicker, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = flameInner;
  ctx.beginPath();
  ctx.arc(-28, -18, 4 * flicker, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();

  // Piernas fuertes
  ctx.fillStyle = bodyCol;
  ctx.strokeStyle = '#18181b';
  ctx.lineWidth = 2.2;
  ctx.beginPath();
  ctx.ellipse(-9 - stride * 0.5, -8, 8, 9, 0, 0, Math.PI * 2);
  ctx.ellipse(10 + stride * 0.5, -8, 8, 9, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();

  // Torso y panza
  ctx.fillStyle = bodyCol;
  ctx.beginPath();
  ctx.ellipse(0, -26, 20, 21, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();

  ctx.fillStyle = bellyCol;
  ctx.beginPath();
  ctx.ellipse(4, -24, 12, 15, 0, 0, Math.PI * 2);
  ctx.fill();

  // Cabeza dracónica y cuernos
  ctx.fillStyle = bodyCol;
  ctx.beginPath();
  ctx.ellipse(8, -51, 14, 11.5, 0.1, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();

  // Cuernos traseros
  ctx.beginPath();
  ctx.moveTo(-1, -58);
  ctx.lineTo(-12, -68);
  ctx.lineTo(-4, -53);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  // Llamas azules en la boca de Mega Charizard X
  if (isMega) {
    ctx.save();
    ctx.fillStyle = '#38bdf8';
    ctx.shadowColor = '#38bdf8';
    ctx.shadowBlur = 10;
    ctx.beginPath();
    ctx.ellipse(21, -47, 7, 3.5, -0.3, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  drawEye(ctx, 13, -53, 3.2, isMega ? '#ef4444' : '#0f172a', true, isMega ? '#ef4444' : null);

  // Brazo con garras
  ctx.fillStyle = bodyCol;
  ctx.beginPath();
  ctx.ellipse(14, -31, 9, 5, anim === 'attack' ? -0.45 : 0.2, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
}

// 3. LUCARIO / MEGA LUCARIO
function drawLucario(ctx, t, anim, isMega) {
  const stride = anim === 'run' ? Math.sin(t * 19) * 8 : 0;
  const blue = '#2563eb';
  const torsoCol = isMega ? '#fef08a' : '#fde68a';

  // Cola
  ctx.fillStyle = blue;
  ctx.strokeStyle = '#0f172a';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.ellipse(-15, -20, 11, 4.5, -0.35 + Math.sin(t * 8) * 0.1, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();

  // Piernas
  ctx.fillStyle = '#1e293b';
  ctx.beginPath();
  ctx.ellipse(-6 - stride * 0.6, -12, 5.5, 11, 0, 0, Math.PI * 2);
  ctx.ellipse(7 + stride * 0.6, -12, 5.5, 11, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = isMega ? '#dc2626' : blue;
  ctx.beginPath();
  ctx.ellipse(-6 - stride * 0.6, -3, 6, 3.5, 0, 0, Math.PI * 2);
  ctx.ellipse(8 + stride * 0.6, -3, 6, 3.5, 0, 0, Math.PI * 2);
  ctx.fill();

  // Torso crema con punta de acero en el pecho
  ctx.fillStyle = torsoCol;
  ctx.beginPath();
  ctx.ellipse(0, -30, 12, 14, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();

  ctx.fillStyle = '#e2e8f0';
  ctx.beginPath();
  ctx.moveTo(11, -33);
  ctx.lineTo(18, -30);
  ctx.lineTo(11, -27);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  // Sensores de aura traseros (rojos y largos en Mega Lucario)
  const dreadLen = isMega ? 20 : 12;
  ctx.save();
  ctx.translate(-6, -48);
  ctx.rotate(-0.3 + Math.sin(t * 10) * 0.12);
  ctx.fillStyle = isMega ? '#dc2626' : '#1e293b';
  ctx.beginPath();
  ctx.ellipse(-dreadLen * 0.5, 4, dreadLen * 0.6, 4.2, -0.2, 0, Math.PI * 2);
  ctx.ellipse(-dreadLen * 0.45, -2, dreadLen * 0.55, 3.8, 0.15, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();

  // Cabeza chacal con máscara negra
  ctx.fillStyle = blue;
  ctx.beginPath();
  ctx.arc(2, -49, 11.5, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();

  // Hocico
  ctx.beginPath();
  ctx.moveTo(10, -51);
  ctx.lineTo(20, -47);
  ctx.lineTo(10, -43);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  // Orejas puntiagudas
  ctx.beginPath();
  ctx.moveTo(-3, -58);
  ctx.lineTo(-1, -72);
  ctx.lineTo(6, -59);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  // Antifaz negro y ojo carmesí
  ctx.fillStyle = '#090d16';
  ctx.fillRect(-3, -53, 15, 5);
  drawEye(ctx, 8, -50, 2.8, '#ef4444', true, '#ef4444');

  // Brazo con esfera aural si ataca
  ctx.fillStyle = isMega ? '#dc2626' : blue;
  ctx.beginPath();
  ctx.ellipse(11, -31, 8, 4.5, anim === 'attack' ? -0.3 : 0.25, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();

  if (anim === 'attack' || isMega) {
    ctx.save();
    ctx.fillStyle = '#38bdf8';
    ctx.shadowColor = '#38bdf8';
    ctx.shadowBlur = 12;
    ctx.beginPath();
    ctx.arc(20, -32, 4.5 + Math.sin(t * 20), 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }
}

// 4. GRENINJA / ASH-GRENINJA
function drawGreninja(ctx, t, anim, isMega) {
  const stride = anim === 'run' ? Math.sin(t * 22) * 9 : 0;
  const darkBlue = '#1d4ed8';
  const lightBlue = '#38bdf8';

  // Gran Shuriken de Agua en la espalda en modo Ash-Greninja
  if (isMega) {
    ctx.save();
    ctx.translate(-12, -34);
    ctx.rotate(t * 7);
    ctx.fillStyle = 'rgba(56, 189, 248, 0.88)';
    ctx.shadowColor = '#38bdf8';
    ctx.shadowBlur = 14;
    for (let i = 0; i < 4; i++) {
      ctx.rotate(Math.PI / 2);
      ctx.beginPath();
      ctx.moveTo(0, -4);
      ctx.lineTo(24, 0);
      ctx.lineTo(0, 4);
      ctx.closePath();
      ctx.fill();
    }
    ctx.restore();
  }

  // Bufanda-lengua rosa ondeando al viento
  ctx.save();
  ctx.translate(-4, -40);
  ctx.rotate(Math.sin(t * 14) * 0.16);
  ctx.fillStyle = '#f43f5e';
  ctx.strokeStyle = '#881337';
  ctx.lineWidth = 1.8;
  ctx.beginPath();
  ctx.moveTo(0, 0);
  ctx.quadraticCurveTo(-22, -6, -34, 4);
  ctx.quadraticCurveTo(-20, 12, -2, 6);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
  ctx.restore();

  // Piernas ninja flexionadas
  ctx.fillStyle = darkBlue;
  ctx.strokeStyle = '#0f172a';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.ellipse(-8 - stride * 0.7, -9, 6, 10, 0.25, 0, Math.PI * 2);
  ctx.ellipse(9 + stride * 0.7, -9, 6, 10, -0.25, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();

  // Torso inclinado ágil
  ctx.fillStyle = darkBlue;
  ctx.beginPath();
  ctx.ellipse(2, -26, 13, 14, 0.2, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();

  ctx.fillStyle = '#fef08a';
  ctx.beginPath();
  ctx.ellipse(6, -24, 7, 10, 0.2, 0, Math.PI * 2);
  ctx.fill();

  // Cabeza puntiaguda aerodinámica
  ctx.fillStyle = darkBlue;
  ctx.beginPath();
  ctx.moveTo(-12, -45);
  ctx.lineTo(8, -58);
  ctx.lineTo(20, -43);
  ctx.lineTo(6, -37);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  // Cresta roja y negra de Ash-Greninja
  if (isMega) {
    ctx.fillStyle = '#ef4444';
    ctx.beginPath();
    ctx.moveTo(2, -54);
    ctx.lineTo(9, -65);
    ctx.lineTo(13, -51);
    ctx.closePath();
    ctx.fill();
  }

  // Bufanda alrededor del cuello
  ctx.fillStyle = '#f43f5e';
  ctx.beginPath();
  ctx.ellipse(5, -38, 12, 5, 0, 0, Math.PI * 2);
  ctx.fill();

  drawEye(ctx, 11, -46, 3.1, '#ef4444', true, lightBlue);

  // Brazo con hoja de agua
  ctx.fillStyle = lightBlue;
  ctx.beginPath();
  ctx.ellipse(13, -27, 8, 4, anim === 'attack' ? -0.5 : 0.2, 0, Math.PI * 2);
  ctx.fill();
}

// 5. GENGAR / MEGA GENGAR
function drawGengar(ctx, t, anim, isMega) {
  const mainCol = isMega ? '#a21caf' : '#6d28d9';
  const bottomCol = isMega ? '#f43f5e' : '#5b21b6';

  // Cuerpo redondo fantasmal con púas superiores
  const grad = ctx.createLinearGradient(0, -56, 0, 0);
  grad.addColorStop(0, mainCol);
  grad.addColorStop(1, bottomCol);

  ctx.fillStyle = grad;
  ctx.strokeStyle = '#1e1b4b';
  ctx.lineWidth = 2.4;

  // Orejas y púas
  ctx.beginPath();
  ctx.moveTo(-21, -20);
  ctx.quadraticCurveTo(-25, -42, -18, -56);
  ctx.lineTo(-9, -47);
  ctx.lineTo(-4, -56);
  ctx.lineTo(2, -48);
  ctx.lineTo(8, -57);
  ctx.lineTo(13, -47);
  ctx.lineTo(21, -55);
  ctx.quadraticCurveTo(26, -38, 22, -16);
  ctx.quadraticCurveTo(18, -2, 0, -2);
  ctx.quadraticCurveTo(-18, -2, -21, -20);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  // Brazos puntiagudos
  const armLift = anim === 'attack' ? -8 : Math.sin(t * 7) * 3;
  ctx.beginPath();
  ctx.ellipse(22, -23 + armLift * 0.4, 8, 5.5, 0.3, 0, Math.PI * 2);
  ctx.ellipse(-20, -23, 7, 5, -0.3, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();

  // Tercer ojo dorado en la frente (Mega Gengar)
  if (isMega) {
    ctx.save();
    ctx.fillStyle = '#facc15';
    ctx.shadowColor = '#facc15';
    ctx.shadowBlur = 10;
    ctx.beginPath();
    ctx.ellipse(4, -43, 5.5, 3, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#18181b';
    ctx.fillRect(3.2, -45.5, 1.6, 5);
    ctx.restore();
  }

  // Ojos rojos siniestros
  ctx.save();
  ctx.fillStyle = '#ef4444';
  ctx.shadowColor = '#ef4444';
  ctx.shadowBlur = 8;
  ctx.beginPath();
  ctx.arc(-4, -33, 4.2, 0, Math.PI, false);
  ctx.fill();
  ctx.beginPath();
  ctx.arc(11, -33, 4.5, 0, Math.PI, false);
  ctx.fill();
  ctx.restore();

  // Sonrisa blanca traviesa característica
  ctx.fillStyle = '#ffffff';
  ctx.strokeStyle = '#1e1b4b';
  ctx.lineWidth = 1.6;
  ctx.beginPath();
  ctx.arc(4, -23, 12, 0.12, Math.PI - 0.12);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  // Líneas de los dientes
  ctx.beginPath();
  [-3, 1, 5, 9].forEach((tx) => {
    ctx.moveTo(tx, -21);
    ctx.lineTo(tx, -12);
  });
  ctx.stroke();
}

// 6. MEWTWO / MEGA MEWTWO Y
function drawMewtwo(ctx, t, anim, isMega) {
  const hover = Math.sin(t * 5.5) * 4;
  ctx.translate(0, hover - 3);

  const bodyCol = '#f3e8ff';
  const tailCol = '#a855f7';

  // Cola psíquica larga (en Mega Mewtwo Y nace de la cabeza como cinta mental)
  ctx.save();
  ctx.strokeStyle = tailCol;
  ctx.lineWidth = 6.5;
  ctx.lineCap = 'round';
  ctx.beginPath();
  if (isMega) {
    ctx.moveTo(-2, -55);
    ctx.bezierCurveTo(-24, -66, -34, -34, -18, -22);
  } else {
    ctx.moveTo(-4, -18);
    ctx.bezierCurveTo(-28, -14, -30, -44, -14, -50);
  }
  ctx.stroke();
  ctx.restore();

  // Piernas flotantes
  ctx.fillStyle = bodyCol;
  ctx.strokeStyle = '#3b0764';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.ellipse(-6, -11, 5.5, 10, 0.15, 0, Math.PI * 2);
  ctx.ellipse(7, -13, 5.5, 10, -0.25, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();

  // Abdomen púrpura y pecho estilizado
  ctx.fillStyle = tailCol;
  ctx.beginPath();
  ctx.ellipse(0, -23, 9, 8, 0, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = bodyCol;
  ctx.beginPath();
  ctx.ellipse(1, -34, 11, 10, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();

  // Cabeza felina psíquica con cuernos cuadrados
  ctx.beginPath();
  ctx.arc(2, -50, 11, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();

  ctx.beginPath();
  ctx.rect(-7, -64, 4.5, 7);
  ctx.rect(5, -64, 4.5, 7);
  ctx.fill();
  ctx.stroke();

  drawEye(ctx, 7, -50, 3.2, isMega ? '#ef4444' : '#9333ea', true, '#d946ef');

  // Mano extendida con brillo telequinético
  ctx.fillStyle = bodyCol;
  ctx.beginPath();
  ctx.ellipse(13, -34, 7.5, 3.8, -0.2, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();

  ctx.save();
  ctx.fillStyle = '#e879f9';
  ctx.shadowColor = '#e879f9';
  ctx.shadowBlur = 12;
  ctx.beginPath();
  ctx.arc(21, -35, 3.8 + Math.sin(t * 14) * 1.2, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

// 7. BLAZIKEN / MEGA BLAZIKEN
function drawBlaziken(ctx, t, anim, isMega) {
  const stride = anim === 'run' ? Math.sin(t * 20) * 8 : 0;
  const red = isMega ? '#dc2626' : '#ef4444';
  const feathers = '#fef08a';

  // Piernas emplumadas anchas de peleador
  ctx.fillStyle = feathers;
  ctx.strokeStyle = '#450a0a';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(-14 - stride * 0.5, -2);
  ctx.lineTo(-4 - stride * 0.5, -24);
  ctx.lineTo(2 - stride * 0.5, -2);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  ctx.beginPath();
  ctx.moveTo(2 + stride * 0.5, -2);
  ctx.lineTo(7 + stride * 0.5, -24);
  ctx.lineTo(16 + stride * 0.5, -2);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  // Torso rojo atlético
  ctx.fillStyle = red;
  ctx.beginPath();
  ctx.ellipse(1, -33, 12, 15, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();

  // Melena crema en V sobre el pecho y cabello hacia atrás
  ctx.fillStyle = isMega ? '#e2e8f0' : feathers;
  ctx.beginPath();
  ctx.moveTo(-10, -45);
  ctx.lineTo(2, -26);
  ctx.lineTo(12, -45);
  ctx.lineTo(0, -52);
  ctx.closePath();
  ctx.fill();

  // Cintas de fuego en las muñecas (especialmente intensas en Mega)
  ctx.save();
  ctx.strokeStyle = '#f97316';
  ctx.shadowColor = '#f97316';
  ctx.shadowBlur = 10;
  ctx.lineWidth = isMega ? 4.5 : 3;
  ctx.beginPath();
  ctx.moveTo(14, -32);
  ctx.quadraticCurveTo(24, -40 + Math.sin(t * 20) * 5, 19, -50);
  ctx.stroke();
  ctx.restore();

  // Cabeza y cresta en V
  ctx.fillStyle = red;
  ctx.beginPath();
  ctx.arc(3, -52, 10, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();

  // Cresta dorada/fuego
  ctx.fillStyle = isMega ? '#f97316' : '#facc15';
  ctx.beginPath();
  ctx.moveTo(1, -59);
  ctx.lineTo(-8, -73);
  ctx.lineTo(4, -62);
  ctx.lineTo(11, -74);
  ctx.lineTo(8, -58);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  drawEye(ctx, 8, -53, 2.8, '#facc15', true, '#f97316');
}

// 8. GARDEVOIR / MEGA GARDEVOIR
function drawGardevoir(ctx, t, anim, isMega) {
  const sway = Math.sin(t * 6) * 3;
  const hairCol = '#10b981';
  const dressCol = '#ffffff';

  // Vestido fluido elegante (mucho más amplio en Mega Gardevoir)
  ctx.fillStyle = dressCol;
  ctx.strokeStyle = '#064e3b';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(-5, -34);
  ctx.quadraticCurveTo(-18 - (isMega ? 8 : 0), -12, -16 - (isMega ? 9 : 0) + sway, -2);
  ctx.quadraticCurveTo(0, -6, 17 + (isMega ? 9 : 0) + sway, -2);
  ctx.quadraticCurveTo(16 + (isMega ? 7 : 0), -14, 6, -34);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  // Interior verde esmeralda del vestido (o rosa estelar en Mega)
  ctx.fillStyle = isMega ? '#fbcfe8' : '#34d399';
  ctx.beginPath();
  ctx.moveTo(-2, -18);
  ctx.lineTo(-9 + sway, -3);
  ctx.lineTo(9 + sway, -3);
  ctx.closePath();
  ctx.fill();

  // Torso fino y cristal rojo corazón en el pecho
  ctx.fillStyle = isMega ? '#ffffff' : hairCol;
  ctx.beginPath();
  ctx.ellipse(0, -37, 7, 9, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();

  ctx.fillStyle = '#f43f5e';
  ctx.beginPath();
  ctx.moveTo(5, -41);
  ctx.lineTo(14, -37);
  ctx.lineTo(5, -33);
  ctx.closePath();
  ctx.fill();

  // Cabeza blanca y casco/cabello esmeralda
  ctx.fillStyle = '#ffffff';
  ctx.beginPath();
  ctx.arc(1, -52, 10, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();

  ctx.fillStyle = hairCol;
  ctx.beginPath();
  ctx.arc(0, -54, 10.6, Math.PI * 0.85, Math.PI * 2.15);
  ctx.quadraticCurveTo(10, -45, 2, -46);
  ctx.quadraticCurveTo(-8, -44, -10, -49);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  drawEye(ctx, 6, -51, 3.0, '#f43f5e', anim === 'attack', '#f472b6');

  // Esfera feérica flotante cerca de su mano
  ctx.save();
  ctx.fillStyle = '#f472b6';
  ctx.shadowColor = '#f472b6';
  ctx.shadowBlur = 11;
  ctx.beginPath();
  ctx.arc(17, -36 + Math.sin(t * 10) * 2, 4, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

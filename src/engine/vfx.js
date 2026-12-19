// Efectos visuales 2.5D incluyendo la animación del Alma Fantasmita al caer derrotado (K.O.)
// y el regreso del alma iluminando al Pokémon al iniciar el siguiente round.

import * as THREE from 'three';
import { to3DX, to3DY } from '../render/threeArena.js';

export class VFXManager {
  constructor() {
    this.renderer3D = null;
    this.floatingTexts = [];
    this.slashes2D = [];
    this.souls = []; // { mode: 'out' | 'in', fighter, startX, startY, age, duration }
    this.shakeTime = 0;
    this.shakeIntensity = 0;
    this.onNetEvent = null;
  }

  attachRenderer3D(r3d) {
    this.renderer3D = r3d;
  }

  clear() {
    this.floatingTexts = [];
    this.slashes2D = [];
    this.souls = [];
    this.shakeTime = 0;
    this.shakeIntensity = 0;
    if (this.renderer3D) this.renderer3D.clearCombatVfx();
  }

  // Cuando un Pokémon pierde, sale un alma tipo fantasmita flotando desde su cuerpo hacia arriba
  spawnSoulOut(fighter, fromNet = false) {
    this.souls.push({
      mode: 'out',
      fighter,
      startX: fighter.x,
      startY: fighter.y - fighter.height * 0.45,
      age: 0,
      duration: 2.3,
    });
    if (!fromNet && this.onNetEvent) {
      this.onNetEvent({ t: 'soulOut', slot: fighter.slot });
    }
  }

  // Al iniciar el siguiente round, el alma fantasmita desciende del cielo y entra al cuerpo iluminándolo
  spawnSoulReturn(fighter, duration = 0.92, fromNet = false) {
    this.souls.push({
      mode: 'in',
      fighter,
      startX: fighter.x,
      startY: fighter.y - 195,
      age: 0,
      duration,
    });
    if (!fromNet && this.onNetEvent) {
      this.onNetEvent({ t: 'soulIn', slot: fighter.slot, d: duration });
    }
  }

  addShake(intensity = 6, duration = 0.14) {
    this.shakeIntensity = Math.max(this.shakeIntensity, intensity);
    this.shakeTime = Math.max(this.shakeTime, duration);
  }

  spawnText(x, y, text, color = '#ffe066', scale = 1, fromNet = false) {
    this.floatingTexts.push({
      x: x + (Math.random() - 0.5) * 16,
      y,
      vx: (Math.random() - 0.5) * 28,
      vy: -95 - Math.random() * 25,
      text,
      color,
      scale,
      life: 0.75,
      maxLife: 0.75,
    });
    if (!fromNet && this.onNetEvent) {
      this.onNetEvent({ t: 'txt', x: Math.round(x), y: Math.round(y), text, color, scale });
    }
  }

  spawnBurst(x, y, count = 10, options = {}, fromNet = false) {
    if (this.renderer3D) {
      this.renderer3D.spawnBurst3D(x, y, count, options.color || '#facc15', (options.speedMax || 240) / 240);
    }
    if (!fromNet && this.onNetEvent) {
      this.onNetEvent({ t: 'burst', x: Math.round(x), y: Math.round(y), c: count, col: options.color || '#facc15' });
    }
  }

  spawnShockwave(x, y, maxRadius = 80, color = '#ffffff', _lineWidth = 4, duration = 0.24, fromNet = false) {
    if (this.renderer3D) {
      this.renderer3D.spawnShockwave3D(x, y, maxRadius, color, duration);
    }
    if (!fromNet && this.onNetEvent) {
      this.onNetEvent({ t: 'wave', x: Math.round(x), y: Math.round(y), r: maxRadius, col: color, d: duration });
    }
  }

  spawnSlash(x, y, dir = 1, radius = 52, color = '#ffffff', tilt = 0, fromNet = false) {
    this.slashes2D.push({
      x,
      y,
      dir,
      radius,
      color,
      tilt,
      life: 0.14,
      maxLife: 0.14,
    });
    if (this.renderer3D) {
      this.renderer3D.spawnBurst3D(x, y, 5, color, 0.75);
    }
    if (!fromNet && this.onNetEvent) {
      this.onNetEvent({ t: 'slash', x: Math.round(x), y: Math.round(y), dir, r: radius, col: color, tilt });
    }
  }

  spawnBeam(x1, y1, x2, y2, width = 44, color = '#38bdf8', _coreColor = '#ffffff', duration = 0.45, fromNet = false) {
    if (this.renderer3D) {
      this.renderer3D.spawnBeam3D(x1, y1, x2, y2, width, color, duration);
    }
    if (!fromNet && this.onNetEvent) {
      this.onNetEvent({
        t: 'beam',
        x1: Math.round(x1),
        y1: Math.round(y1),
        x2: Math.round(x2),
        y2: Math.round(y2),
        w: width,
        col: color,
        d: duration,
      });
    }
  }

  update(dt) {
    if (this.shakeTime > 0) {
      this.shakeTime = Math.max(0, this.shakeTime - dt);
      if (this.shakeTime === 0) this.shakeIntensity = 0;
    }

    for (let i = this.slashes2D.length - 1; i >= 0; i--) {
      this.slashes2D[i].life -= dt;
      if (this.slashes2D[i].life <= 0) this.slashes2D.splice(i, 1);
    }

    for (let i = this.souls.length - 1; i >= 0; i--) {
      this.souls[i].age += dt;
      if (this.souls[i].age >= this.souls[i].duration) {
        this.souls.splice(i, 1);
      }
    }

    for (let i = this.floatingTexts.length - 1; i >= 0; i--) {
      const ft = this.floatingTexts[i];
      ft.life -= dt;
      if (ft.life <= 0) {
        this.floatingTexts.splice(i, 1);
        continue;
      }
      ft.x += ft.vx * dt;
      ft.y += ft.vy * dt;
      ft.vy += 120 * dt;
    }
  }

  getShakeOffset() {
    if (this.shakeTime <= 0) return { x: 0, y: 0 };
    return {
      x: (Math.random() - 0.5) * 2 * this.shakeIntensity,
      y: (Math.random() - 0.5) * 2 * this.shakeIntensity,
    };
  }

  projectToScreen(px, py, z3d = 0, width = 1280, height = 720) {
    if (!this.renderer3D) return { x: px, y: py };
    const v = new THREE.Vector3(to3DX(px), to3DY(py), z3d);
    v.project(this.renderer3D.camera);
    return {
      x: (v.x * 0.5 + 0.5) * width,
      y: (-v.y * 0.5 + 0.5) * height,
    };
  }

  // Dibuja un fantasmita/alma luminosa con ojitos, halo celeste y colita ondulante
  drawLittleGhostSoul(ctx, sx, sy, scale = 1, alpha = 0.9, goingDown = false, time = 0) {
    ctx.save();
    ctx.translate(sx, sy);
    ctx.scale(scale, scale);
    ctx.globalAlpha = alpha;

    // Resplandor espiritual
    const halo = ctx.createRadialGradient(0, -2, 3, 0, -2, 30);
    halo.addColorStop(0, 'rgba(224, 242, 254, 0.85)');
    halo.addColorStop(0.55, 'rgba(125, 211, 252, 0.36)');
    halo.addColorStop(1, 'rgba(56, 189, 248, 0)');
    ctx.fillStyle = halo;
    ctx.beginPath();
    ctx.arc(0, -2, 30, 0, Math.PI * 2);
    ctx.fill();

    // Silueta del fantasmita
    const wag = Math.sin(time * 14) * 3.5;
    ctx.fillStyle = '#f0f9ff';
    ctx.strokeStyle = '#38bdf8';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(0, -7, 12, Math.PI, 0);
    ctx.quadraticCurveTo(13, 6, 9 + wag * 0.5, 14);
    ctx.lineTo(4 + wag * 0.4, 9);
    ctx.lineTo(wag * 0.5, 15);
    ctx.lineTo(-4 + wag * 0.4, 9);
    ctx.lineTo(-9 + wag * 0.5, 14);
    ctx.quadraticCurveTo(-13, 6, -12, -7);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // Bracitos
    ctx.beginPath();
    ctx.ellipse(-13, -3, 4, 2.5, -0.4, 0, Math.PI * 2);
    ctx.ellipse(13, -3, 4, 2.5, 0.4, 0, Math.PI * 2);
    ctx.fill();

    // Ojitos expresivos (cerrados en X/curva al subir, determinados al bajar a revivir)
    ctx.fillStyle = '#0f172a';
    if (goingDown) {
      ctx.beginPath();
      ctx.arc(-4.2, -7, 2.1, 0, Math.PI * 2);
      ctx.arc(4.2, -7, 2.1, 0, Math.PI * 2);
      ctx.fill();
    } else {
      ctx.strokeStyle = '#1e293b';
      ctx.lineWidth = 1.8;
      ctx.beginPath();
      ctx.arc(-4.2, -6.5, 2.4, Math.PI * 1.1, Math.PI * 1.9);
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(4.2, -6.5, 2.4, Math.PI * 1.1, Math.PI * 1.9);
      ctx.stroke();
      // Boquita abierta sorprendida "o"
      ctx.beginPath();
      ctx.arc(0, -2, 2.0, 0, Math.PI * 2);
      ctx.stroke();
    }

    ctx.restore();
  }

  renderOverlay2D(ctx, width, height, fighters = [], fighterNodes = [], projectiles = []) {
    ctx.clearRect(0, 0, width, height);

    // 1. Sprites Pixel-Art GBA multi-acción + Iluminación divina al volver el alma
    fighters.forEach((f, idx) => {
      const node = fighterNodes[idx];
      if (!node || !node.animator) return;
      const frame = node.animator.getFrameRect(f.actionAnim, f.actionAnimTime);
      if (!frame) return;

      const zOff = ((idx % 3) - 1) * 0.08 + (f.team === 0 ? 0.03 : -0.03);
      const footPt = this.projectToScreen(f.x, f.y, zOff, width, height);
      const cellPx = f.height * 2.85 * (f.isBoss ? 1.15 : 1.0);
      const topPt = this.projectToScreen(f.x, f.y - cellPx, zOff, width, height);
      const drawSize = Math.max(48, Math.abs(footPt.y - topPt.y));

      const squashY = f.state === 'crouch' ? 0.84 : 1.0;
      const squashX = f.state === 'crouch' ? 1.08 : 1.0;
      const dw = drawSize * squashX;
      const dh = drawSize * squashY;

      // Pilar y halo de luz brillante cuando el alma vuelve al iniciar el siguiente round
      if (f.reviveGlowTimer > 0) {
        const gRatio = f.reviveGlowTimer / 0.75;
        ctx.save();
        const beamGrad = ctx.createLinearGradient(footPt.x - 42, 0, footPt.x + 42, 0);
        beamGrad.addColorStop(0, 'rgba(254, 240, 138, 0)');
        beamGrad.addColorStop(0.5, `rgba(254, 249, 195, ${0.72 * gRatio})`);
        beamGrad.addColorStop(1, 'rgba(254, 240, 138, 0)');
        ctx.fillStyle = beamGrad;
        ctx.fillRect(footPt.x - 42, footPt.y - 280, 84, 290);

        const auraGrad = ctx.createRadialGradient(
          footPt.x,
          footPt.y - dh * 0.35,
          6,
          footPt.x,
          footPt.y - dh * 0.35,
          68
        );
        auraGrad.addColorStop(0, `rgba(255, 255, 255, ${0.9 * gRatio})`);
        auraGrad.addColorStop(0.5, `rgba(56, 189, 248, ${0.45 * gRatio})`);
        auraGrad.addColorStop(1, 'rgba(56, 189, 248, 0)');
        ctx.fillStyle = auraGrad;
        ctx.beginPath();
        ctx.arc(footPt.x, footPt.y - dh * 0.35, 68, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }

      // Aura y barra de carga al mantener X (Físico) o Z (Especial)
      if (f.chargeKind && f.chargeRatio > 0.05) {
        const ratio = Math.min(1, f.chargeRatio);
        const isMax = ratio >= 0.96;
        const chargeCol = isMax ? '#fde047' : f.chargeKind === 'physical' ? '#fb923c' : '#38bdf8';
        const cy = footPt.y - dh * 0.36;

        ctx.save();
        const rad = 26 + ratio * 30;
        const cg = ctx.createRadialGradient(footPt.x, cy, 4, footPt.x, cy, rad);
        cg.addColorStop(0, isMax ? 'rgba(254, 240, 138, 0.72)' : 'rgba(255, 255, 255, 0.45)');
        cg.addColorStop(0.6, isMax ? 'rgba(250, 204, 21, 0.36)' : 'rgba(56, 189, 248, 0.25)');
        cg.addColorStop(1, 'rgba(0, 0, 0, 0)');
        ctx.fillStyle = cg;
        ctx.beginPath();
        ctx.arc(footPt.x, cy, rad, 0, Math.PI * 2);
        ctx.fill();

        // Barra compacta de carga sobre el Pokémon
        const barW = 46;
        const barX = footPt.x - barW / 2;
        const barY = footPt.y - dh * 0.85 - 12;
        ctx.fillStyle = 'rgba(5, 8, 17, 0.88)';
        ctx.fillRect(barX - 1, barY - 1, barW + 2, 7);
        ctx.fillStyle = chargeCol;
        ctx.fillRect(barX, barY, barW * ratio, 5);
        ctx.restore();
      }

      ctx.save();
      ctx.imageSmoothingEnabled = false;
      ctx.translate(footPt.x, footPt.y + dh * frame.anchorYRatio);
      ctx.scale(f.facing, 1);

      if (f.isFainted || f.reviveDownTimer > 0) {
        ctx.globalAlpha = 0.72;
      } else if (f.invulnTimer > 0 && Math.floor(f.actionAnimTime * 26) % 2 === 0) {
        ctx.globalAlpha = 0.55;
      }

      ctx.drawImage(frame.image, frame.sx, frame.sy, frame.sw, frame.sh, -dw / 2, -dh, dw, dh);

      const flashIntensity = Math.max(f.hitFlash, f.reviveGlowTimer > 0 ? f.reviveGlowTimer * 1.15 : 0);
      if (flashIntensity > 0.15) {
        ctx.globalAlpha = Math.min(0.88, flashIntensity * 0.85);
        ctx.globalCompositeOperation = 'lighter';
        ctx.drawImage(frame.image, frame.sx, frame.sy, frame.sw, frame.sh, -dw / 2, -dh, dw, dh);
      }
      ctx.restore();
    });

    // 2. Animación del Alma Fantasmita (subiendo al morir o bajando al revivir en el siguiente round)
    for (const s of this.souls) {
      const prog = Math.min(1, s.age / s.duration);
      let wx, wy, alpha, scale;
      if (s.mode === 'out') {
        wx = s.fighter.x + Math.sin(s.age * 6.5) * 16;
        wy = s.startY - prog * 165;
        alpha = prog < 0.15 ? prog / 0.15 : Math.max(0, 1 - Math.pow(prog, 2.2));
        scale = 0.95 + Math.sin(s.age * 5) * 0.08;
      } else {
        const targetY = s.fighter.y - s.fighter.height * 0.45;
        const ease = 1 - Math.pow(1 - prog, 2.2);
        wx = s.fighter.x + Math.sin((1 - prog) * 9) * 18 * (1 - prog);
        wy = s.startY + (targetY - s.startY) * ease;
        alpha = Math.min(0.95, prog * 2.5);
        scale = 1.05 - prog * 0.2;
      }
      const pt = this.projectToScreen(wx, wy, 0.2, width, height);
      this.drawLittleGhostSoul(ctx, pt.x, pt.y, scale, alpha, s.mode === 'in', s.age);
    }

    // 3. Cortes melee y estelas personalizadas por tipo
    for (const sl of this.slashes2D) {
      const pt = this.projectToScreen(sl.x, sl.y, 0.15, width, height);
      const alpha = sl.life / sl.maxLife;
      ctx.save();
      ctx.translate(pt.x, pt.y);
      ctx.scale(sl.dir, 1);
      ctx.rotate(sl.tilt);
      ctx.globalAlpha = alpha;
      ctx.strokeStyle = sl.color;
      ctx.lineWidth = 10 * alpha;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.arc(0, 0, sl.radius * 1.15, -Math.PI * 0.42, Math.PI * 0.42);
      ctx.stroke();

      // Detalle interno brillante para que cada golpe tenga personalidad
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 3.5 * alpha;
      ctx.beginPath();
      ctx.arc(2, 0, sl.radius * 0.92, -Math.PI * 0.3, Math.PI * 0.3);
      ctx.stroke();
      ctx.restore();
    }

    // 3b. Proyectiles personalizados (Puño de poder de Machop/Machamp, Rayos, Hojas, Fantasmas, Aura...)
    const nowT = performance.now() / 1000;
    for (const p of projectiles) {
      const pt = this.projectToScreen(p.x, p.y, 0.18, width, height);
      const dir = p.vx >= 0 ? 1 : -1;
      const r = Math.max(12, (p.radius || 16) * 0.95);
      ctx.save();
      ctx.translate(pt.x, pt.y);

      if (p.kind === 'fist') {
        ctx.scale(dir, 1);
        ctx.fillStyle = p.color || '#f59e0b';
        ctx.strokeStyle = '#fef3c7';
        ctx.lineWidth = 2.5;
        // Puño de energía con nudillos definidos
        ctx.beginPath();
        ctx.roundRect(-r * 0.9, -r * 0.72, r * 1.55, r * 1.44, 6);
        ctx.fill();
        ctx.stroke();
        // Nudillos frontales
        ctx.fillStyle = '#ffffff';
        for (let k = -1; k <= 1; k++) {
          ctx.beginPath();
          ctx.arc(r * 0.7, k * r * 0.42, r * 0.28, 0, Math.PI * 2);
          ctx.fill();
        }
        // Estela de viento detrás del puño
        ctx.strokeStyle = 'rgba(253, 224, 71, 0.75)';
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.moveTo(-r * 1.1, -r * 0.4);
        ctx.lineTo(-r * 1.85, -r * 0.4);
        ctx.moveTo(-r * 1.1, r * 0.4);
        ctx.lineTo(-r * 1.85, r * 0.4);
        ctx.stroke();
      } else if (p.kind === 'electric') {
        ctx.scale(dir, 1);
        ctx.strokeStyle = '#fef08a';
        ctx.fillStyle = '#facc15';
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.moveTo(-r * 1.3, -4);
        ctx.lineTo(-r * 0.2, -r * 0.55);
        ctx.lineTo(0, -1);
        ctx.lineTo(r * 1.35, -r * 0.4);
        ctx.lineTo(r * 0.25, r * 0.55);
        ctx.lineTo(0, 2);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
      } else if (p.kind === 'leaf' || (p.shuriken && p.color === '#22c55e')) {
        ctx.rotate(nowT * 14 * dir);
        ctx.fillStyle = '#4ade80';
        ctx.strokeStyle = '#dcfce7';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(-r, 0);
        ctx.quadraticCurveTo(0, -r * 0.75, r, 0);
        ctx.quadraticCurveTo(0, r * 0.75, -r, 0);
        ctx.fill();
        ctx.stroke();
      } else if (p.kind === 'psychic') {
        ctx.strokeStyle = p.color || '#d946ef';
        ctx.lineWidth = 2.6;
        ctx.beginPath();
        ctx.arc(0, 0, r * 0.95, 0, Math.PI * 2);
        ctx.stroke();
        ctx.strokeStyle = '#ffffff';
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        ctx.arc(0, 0, r * 0.52, 0, Math.PI * 2);
        ctx.stroke();
      } else if (p.kind === 'shadow') {
        ctx.fillStyle = '#1e1b4b';
        ctx.strokeStyle = p.color || '#a855f7';
        ctx.lineWidth = 2.5;
        ctx.beginPath();
        ctx.arc(0, 0, r * 0.8, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
        // Ojitos espectrales
        ctx.fillStyle = '#f43f5e';
        ctx.beginPath();
        ctx.arc(-4, -2, 2.2, 0, Math.PI * 2);
        ctx.arc(4, -2, 2.2, 0, Math.PI * 2);
        ctx.fill();
      } else if (p.kind === 'fireball') {
        ctx.scale(dir, 1);
        ctx.fillStyle = p.color || '#f97316';
        ctx.beginPath();
        ctx.moveTo(r * 1.1, 0);
        ctx.quadraticCurveTo(0, -r * 0.9, -r * 1.25, -r * 0.35);
        ctx.lineTo(-r * 0.8, 0);
        ctx.lineTo(-r * 1.25, r * 0.35);
        ctx.quadraticCurveTo(0, r * 0.9, r * 1.1, 0);
        ctx.fill();
        ctx.fillStyle = '#fef08a';
        ctx.beginPath();
        ctx.arc(r * 0.25, 0, r * 0.42, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    }

    // 4. Marcadores por Equipo (Azul vs Rojo) + indicador claro del jugador local en 2v2 y 3v3
    for (const f of fighters) {
      const topPt = this.projectToScreen(f.x, f.y - f.height * 1.95, 0, width, height);
      const tagCol = f.isLocalPlayer ? '#fde047' : f.team === 0 ? '#38bdf8' : '#fb7185';
      const baseLbl = f.tagLabel || (f.isBoss ? 'JEFE' : f.isCpuTag ? 'CPU' : `J${f.slot + 1}`);
      const label = f.isLocalPlayer && fighters.length > 2 ? `★ ${baseLbl}` : baseLbl;

      ctx.save();
      ctx.font = '900 12px "Segoe UI", system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.lineWidth = 3;
      ctx.strokeStyle = '#050811';
      ctx.strokeText(`${label} ▼`, topPt.x, topPt.y);
      ctx.fillStyle = tagCol;
      ctx.fillText(`${label} ▼`, topPt.x, topPt.y);

      if (f.ultimateUnlocked && !f.ultimateUsed && !f.isFainted) {
        ctx.fillStyle = '#fde047';
        ctx.strokeText('★ ULTIMATE ★', topPt.x, topPt.y - 14);
        ctx.fillText('★ ULTIMATE ★', topPt.x, topPt.y - 14);
      }
      ctx.restore();
    }

    // 5. Números de daño
    for (const ft of this.floatingTexts) {
      const pt = this.projectToScreen(ft.x, ft.y, 0.25, width, height);
      const alpha = Math.min(1, (ft.life / ft.maxLife) * 1.5);
      ctx.save();
      ctx.globalAlpha = alpha;
      ctx.font = `900 ${Math.round(20 * ft.scale)}px "Segoe UI", system-ui, sans-serif`;
      ctx.textAlign = 'center';
      ctx.lineWidth = 4;
      ctx.strokeStyle = '#050811';
      ctx.strokeText(ft.text, pt.x, pt.y);
      ctx.fillStyle = ft.color;
      ctx.fillText(ft.text, pt.x, pt.y);
      ctx.restore();
    }
  }
}

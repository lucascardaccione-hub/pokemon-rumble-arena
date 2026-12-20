// Motor de Efectos Visuales (VFX) 2.5D de alta calidad para Poke-BattleArena:
// - Aura luminosa elemental continua cuando se activa la Pasiva (50% HP)
// - Destellos de impacto direccionales, escudo de Tolerancia de 3 Golpes (Poise) y ruptura
// - Indicador visual de Agarre + Flecha de puntería para Revoleo (B) y medidor de escape (← → ← →)
// - Proyectiles elementales detallados con estelas luminosas y Alma Fantasmita en K.O. / Resurrección.

import * as THREE from 'three';
import { to3DX, to3DY } from '../render/threeArena.js';

function hexToRgba(hex, alpha = 1) {
  const clean = String(hex || '#38bdf8').replace('#', '');
  const num = parseInt(clean.length === 3 ? clean.split('').map((c) => c + c).join('') : clean, 16) || 0x38bdf8;
  const r = (num >> 16) & 255;
  const g = (num >> 8) & 255;
  const b = num & 255;
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
}

export class VFXManager {
  constructor() {
    this.renderer3D = null;
    this.floatingTexts = [];
    this.slashes2D = [];
    this.hitSparks2D = [];
    this.souls = []; // { mode: 'out' | 'in', fighter, startX, startY, age, duration }
    this.shakeTime = 0;
    this.shakeIntensity = 0;
    this.onNetEvent = null;
    this.hdImageCache = new Map();
  }

  getHdSprite(poke, isShiny = false) {
    if (!poke) return null;
    const key = `${poke.id}_${isShiny ? 's' : 'n'}`;
    if (this.hdImageCache.has(key)) {
      const entry = this.hdImageCache.get(key);
      return entry.img && entry.img.complete && entry.img.naturalWidth > 0 ? entry.img : null;
    }

    const dexNum = Number(String(poke.dex || '').replace(/\D/g, '')) || 0;
    const img = new Image();
    img.crossOrigin = 'anonymous';
    const primaryUrl = dexNum
      ? `https://raw.githubusercontent.com/PokeAPI/sprites/master/sprites/pokemon/other/official-artwork/${isShiny ? 'shiny/' : ''}${dexNum}.png`
      : `./assets/pokemon/${poke.id}_3d.png`;
    img.onerror = () => {
      if (!img.dataset.fallbackTried) {
        img.dataset.fallbackTried = '1';
        img.src = `./assets/pokemon/${poke.id}_3d.png`;
      }
    };
    img.src = primaryUrl;
    this.hdImageCache.set(key, { img });
    return null;
  }

  preloadHdSprites(fighters = []) {
    for (const f of fighters) {
      if (f && f.data) {
        this.getHdSprite(f.data, Boolean(f.isShiny));
      }
    }
  }

  attachRenderer3D(r3d) {
    this.renderer3D = r3d;
  }

  clear() {
    this.floatingTexts = [];
    this.slashes2D = [];
    this.hitSparks2D = [];
    this.souls = [];
    this.shakeTime = 0;
    this.shakeIntensity = 0;
    if (this.renderer3D) this.renderer3D.clearCombatVfx();
  }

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

  spawnHitSpark(x, y, color = '#fde047', isBreak = true, dir = 1, poiseHits = 0, fromNet = false) {
    this.hitSparks2D.push({
      x,
      y,
      color,
      isBreak,
      dir: dir || 1,
      poiseHits,
      seed: Math.random() * Math.PI * 2,
      life: isBreak ? 0.22 : 0.24,
      maxLife: isBreak ? 0.22 : 0.24,
    });
    if (isBreak && this.renderer3D) {
      this.renderer3D.spawnShockwave3D(x, y, 64, color, 0.2);
    }
    if (!fromNet && this.onNetEvent) {
      this.onNetEvent({
        t: 'spark',
        x: Math.round(x),
        y: Math.round(y),
        col: color,
        b: isBreak ? 1 : 0,
        dir: dir || 1,
        ph: poiseHits,
      });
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
      life: 0.17,
      maxLife: 0.17,
    });
    if (this.renderer3D) {
      this.renderer3D.spawnBurst3D(x, y, 7, color, 0.85);
    }
    if (!fromNet && this.onNetEvent) {
      this.onNetEvent({ t: 'slash', x: Math.round(x), y: Math.round(y), dir, r: Math.round(radius), col: color, tilt });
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

    for (let i = this.hitSparks2D.length - 1; i >= 0; i--) {
      this.hitSparks2D[i].life -= dt;
      if (this.hitSparks2D[i].life <= 0) this.hitSparks2D.splice(i, 1);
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

  drawLittleGhostSoul(ctx, sx, sy, scale = 1, alpha = 0.9, goingDown = false, time = 0) {
    ctx.save();
    ctx.translate(sx, sy);
    ctx.scale(scale, scale);
    ctx.globalAlpha = alpha;

    const halo = ctx.createRadialGradient(0, -2, 3, 0, -2, 30);
    halo.addColorStop(0, 'rgba(224, 242, 254, 0.85)');
    halo.addColorStop(0.55, 'rgba(125, 211, 252, 0.36)');
    halo.addColorStop(1, 'rgba(56, 189, 248, 0)');
    ctx.fillStyle = halo;
    ctx.beginPath();
    ctx.arc(0, -2, 30, 0, Math.PI * 2);
    ctx.fill();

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

    ctx.beginPath();
    ctx.ellipse(-13, -3, 4, 2.5, -0.4, 0, Math.PI * 2);
    ctx.ellipse(13, -3, 4, 2.5, 0.4, 0, Math.PI * 2);
    ctx.fill();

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
      ctx.beginPath();
      ctx.arc(0, -2, 2.0, 0, Math.PI * 2);
      ctx.stroke();
    }

    ctx.restore();
  }

  drawElementalMote(ctx, type, x, y, size, color, rot = 0) {
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(rot);
    if (type === 'electric') {
      ctx.strokeStyle = '#fef08a';
      ctx.lineWidth = Math.max(1.8, size * 0.34);
      ctx.beginPath();
      ctx.moveTo(-size, -size * 0.5);
      ctx.lineTo(0, -size * 0.1);
      ctx.lineTo(-size * 0.2, size * 0.35);
      ctx.lineTo(size, size * 0.7);
      ctx.stroke();
    } else if (type === 'fire' || type === 'dragon') {
      ctx.fillStyle = color || '#f97316';
      ctx.beginPath();
      ctx.moveTo(0, -size * 1.3);
      ctx.quadraticCurveTo(size * 0.9, 0, 0, size);
      ctx.quadraticCurveTo(-size * 0.9, 0, 0, -size * 1.3);
      ctx.fill();
      ctx.fillStyle = '#fef08a';
      ctx.beginPath();
      ctx.arc(0, size * 0.15, size * 0.36, 0, Math.PI * 2);
      ctx.fill();
    } else if (type === 'grass') {
      ctx.fillStyle = '#4ade80';
      ctx.strokeStyle = '#dcfce7';
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.moveTo(-size * 1.1, 0);
      ctx.quadraticCurveTo(0, -size * 0.75, size * 1.1, 0);
      ctx.quadraticCurveTo(0, size * 0.75, -size * 1.1, 0);
      ctx.fill();
      ctx.stroke();
    } else if (type === 'water') {
      ctx.fillStyle = '#38bdf8';
      ctx.strokeStyle = '#e0f2fe';
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.arc(0, 0, size * 0.78, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    } else if (type === 'psychic' || type === 'fairy' || type === 'ghost') {
      ctx.strokeStyle = color || '#d946ef';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.ellipse(0, 0, size * 1.1, size * 0.55, 0, 0, Math.PI * 2);
      ctx.stroke();
      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.arc(0, 0, size * 0.32, 0, Math.PI * 2);
      ctx.fill();
    } else {
      // Lucha / Acero / Bicho / Tierra: destello romboidal de poder
      ctx.fillStyle = color || '#fde047';
      ctx.beginPath();
      ctx.moveTo(0, -size * 1.15);
      ctx.lineTo(size * 0.75, 0);
      ctx.lineTo(0, size * 1.15);
      ctx.lineTo(-size * 0.75, 0);
      ctx.closePath();
      ctx.fill();
    }
    ctx.restore();
  }

  renderOverlay2D(
    ctx,
    width,
    height,
    fighters = [],
    fighterNodes = [],
    projectiles = [],
    activeCutscene = null,
    introFighter = null
  ) {
    ctx.clearRect(0, 0, width, height);
    const nowT = performance.now() / 1000;

    // 1. Sprites Pixel-Art GBA + Brillo de Pasiva activa + Poder Ultimate Disponible + Carga + Resurrección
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
      const bodyCy = footPt.y - dh * 0.36;

      // 1a. BRILLO CONTINUO DE PASIVA ACTIVA (<= 50% HP): halo elemental + chispas ascendentes
      if (f.passiveActive && !f.isFainted) {
        const pulse = 0.78 + Math.sin(nowT * 8 + idx * 1.7) * 0.22;
        const auraR = Math.max(36, dw * 0.56) * pulse;
        ctx.save();
        ctx.globalCompositeOperation = 'lighter';
        const pGrad = ctx.createRadialGradient(footPt.x, bodyCy, 4, footPt.x, bodyCy, auraR);
        pGrad.addColorStop(0, hexToRgba('#ffffff', 0.42));
        pGrad.addColorStop(0.45, hexToRgba(f.data.color, 0.44));
        pGrad.addColorStop(1, hexToRgba(f.data.color, 0));
        ctx.fillStyle = pGrad;
        ctx.beginPath();
        ctx.arc(footPt.x, bodyCy, auraR, 0, Math.PI * 2);
        ctx.fill();

        // Anillo energético vivo alrededor del cuerpo
        ctx.strokeStyle = hexToRgba(f.data.color, 0.65);
        ctx.lineWidth = 2.2;
        ctx.beginPath();
        ctx.ellipse(
          footPt.x,
          footPt.y - 4,
          dw * 0.34 * pulse,
          8 * pulse,
          0,
          0,
          Math.PI * 2
        );
        ctx.stroke();

        // 5 partículas elementales orbitando y subiendo alrededor del Pokémon
        for (let m = 0; m < 5; m++) {
          const phase = (nowT * 1.9 + m * 0.2) % 1;
          const ang = nowT * 3.8 + m * 1.26;
          const mx = footPt.x + Math.cos(ang) * (dw * 0.28);
          const my = footPt.y - 6 - phase * dh * 0.72;
          const mr = (1 - phase) * 4.2 + 1.2;
          ctx.fillStyle = m % 2 === 0 ? '#ffffff' : f.data.color;
          ctx.globalAlpha = (1 - phase) * 0.85;
          ctx.beginPath();
          ctx.arc(mx, my, mr, 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.restore();
      }

      // 1a-bis. ENERGÍA ELEMENTAL DE ULTIMATE DISPONIBLE (<= 25% HP y sin usar):
      // El Pokémon rebosa poder de su tipo alrededor suyo hasta que lanza la Ultimate
      if (f.ultimateUnlocked && !f.ultimateUsed && !f.isFainted) {
        ctx.save();
        ctx.globalCompositeOperation = 'lighter';
        const ultPulse = 0.86 + Math.sin(nowT * 13 + idx) * 0.16;
        ctx.strokeStyle = hexToRgba('#fde047', 0.75);
        ctx.lineWidth = 2.2;
        ctx.beginPath();
        ctx.ellipse(footPt.x, footPt.y - 3, dw * 0.42 * ultPulse, 10 * ultPulse, 0, 0, Math.PI * 2);
        ctx.stroke();

        for (let k = 0; k < 4; k++) {
          const ang = nowT * 4.8 + (k * Math.PI) / 2;
          const lift = ((nowT * 2.2 + k * 0.25) % 1) * dh * 0.68;
          const ex = footPt.x + Math.cos(ang) * (dw * 0.34);
          const ey = footPt.y - 6 - lift;
          ctx.globalAlpha = 0.82;
          this.drawElementalMote(ctx, f.data.type, ex, ey, 5.5, f.data.color, ang);
        }
        ctx.restore();
      }

      // 1b. Pilar y halo de luz brillante cuando el alma vuelve al iniciar el siguiente round
      if (f.reviveGlowTimer > 0) {
        const gRatio = f.reviveGlowTimer / 0.75;
        ctx.save();
        const beamGrad = ctx.createLinearGradient(footPt.x - 42, 0, footPt.x + 42, 0);
        beamGrad.addColorStop(0, 'rgba(254, 240, 138, 0)');
        beamGrad.addColorStop(0.5, `rgba(254, 249, 195, ${0.72 * gRatio})`);
        beamGrad.addColorStop(1, 'rgba(254, 240, 138, 0)');
        ctx.fillStyle = beamGrad;
        ctx.fillRect(footPt.x - 42, footPt.y - 280, 84, 290);

        const auraGrad = ctx.createRadialGradient(footPt.x, bodyCy, 6, footPt.x, bodyCy, 68);
        auraGrad.addColorStop(0, `rgba(255, 255, 255, ${0.9 * gRatio})`);
        auraGrad.addColorStop(0.5, `rgba(56, 189, 248, ${0.45 * gRatio})`);
        auraGrad.addColorStop(1, 'rgba(56, 189, 248, 0)');
        ctx.fillStyle = auraGrad;
        ctx.beginPath();
        ctx.arc(footPt.x, bodyCy, 68, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }

      // 1c. Aura y barra de carga al mantener X (Físico) o Z (Especial)
      if (f.chargeKind && f.chargeRatio > 0.05) {
        const ratio = Math.min(1, f.chargeRatio);
        const isMax = ratio >= 0.96;
        const chargeCol = isMax ? '#fde047' : f.chargeKind === 'physical' ? '#fb923c' : '#38bdf8';

        ctx.save();
        ctx.globalCompositeOperation = 'lighter';
        const rad = 28 + ratio * 34;
        const cg = ctx.createRadialGradient(footPt.x, bodyCy, 4, footPt.x, bodyCy, rad);
        cg.addColorStop(0, isMax ? 'rgba(254, 240, 138, 0.8)' : 'rgba(255, 255, 255, 0.52)');
        cg.addColorStop(0.6, hexToRgba(chargeCol, 0.42));
        cg.addColorStop(1, 'rgba(0, 0, 0, 0)');
        ctx.fillStyle = cg;
        ctx.beginPath();
        ctx.arc(footPt.x, bodyCy, rad, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();

        ctx.save();
        const barW = 46;
        const barX = footPt.x - barW / 2;
        const barY = footPt.y - dh * 0.85 - 12;
        ctx.fillStyle = 'rgba(5, 8, 17, 0.88)';
        ctx.fillRect(barX - 1, barY - 1, barW + 2, 7);
        ctx.fillStyle = chargeCol;
        ctx.fillRect(barX, barY, barW * ratio, 5);
        ctx.restore();
      }

      // 1d. Sprite Pixel-Art GBA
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

      const flashIntensity = Math.max(
        f.hitFlash,
        (f.poiseFlash || 0) * 0.65,
        f.reviveGlowTimer > 0 ? f.reviveGlowTimer * 1.15 : 0
      );
      if (flashIntensity > 0.14) {
        ctx.globalAlpha = Math.min(0.88, flashIntensity * 0.85);
        ctx.globalCompositeOperation = 'lighter';
        ctx.drawImage(frame.image, frame.sx, frame.sy, frame.sw, frame.sh, -dw / 2, -dh, dw, dh);
      }
      ctx.restore();

      // 1e. Flecha de puntería al sostener un Agarre con B y medidor de liberación (← → ← →)
      if (f.grabbingTarget) {
        const tgt = f.grabbingTarget;
        const tgtPt = this.projectToScreen(tgt.x, tgt.centerY, zOff, width, height);
        const ax = f.grabAimX === 0 && f.grabAimY === 0 ? f.facing : f.grabAimX;
        const ay = f.grabAimX === 0 && f.grabAimY === 0 ? -0.45 : f.grabAimY;
        const ang = Math.atan2(ay, ax || f.facing * 0.35);

        ctx.save();
        ctx.translate(tgtPt.x, tgtPt.y);
        // Aro de captura
        ctx.strokeStyle = '#fde047';
        ctx.lineWidth = 2.5;
        ctx.setLineDash([6, 4]);
        ctx.beginPath();
        ctx.arc(0, 0, 26, 0, Math.PI * 2);
        ctx.stroke();
        ctx.setLineDash([]);

        // Flecha direccional indicando hacia dónde lo vas a revolear al soltar B
        ctx.rotate(ang);
        ctx.fillStyle = '#fde047';
        ctx.strokeStyle = '#050811';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(30, -5);
        ctx.lineTo(44, -5);
        ctx.lineTo(44, -11);
        ctx.lineTo(58, 0);
        ctx.lineTo(44, 11);
        ctx.lineTo(44, 5);
        ctx.lineTo(30, 5);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
        ctx.restore();

        // Indicador compacto: bonus de daño por tiempo de agarre + medidor de escape (← → ← →)
        const wiggles = Math.min(4, tgt.escapeWiggleCount || 0);
        const holdBonusPct = Math.min(225, Math.round((f.grabHoldTimer || 0) * 85));
        ctx.save();
        ctx.font = '900 11px "Segoe UI", system-ui, sans-serif';
        ctx.textAlign = 'center';
        ctx.lineWidth = 3;
        ctx.strokeStyle = '#050811';
        const dmgTxt = `AGARRE +${holdBonusPct}% DAÑO`;
        ctx.strokeText(dmgTxt, tgtPt.x, tgtPt.y - 50);
        ctx.fillStyle = '#fde047';
        ctx.fillText(dmgTxt, tgtPt.x, tgtPt.y - 50);

        const escTxt = `← → LIBERAR (${wiggles}/4)`;
        ctx.strokeText(escTxt, tgtPt.x, tgtPt.y - 36);
        ctx.fillStyle = '#f8fafc';
        ctx.fillText(escTxt, tgtPt.x, tgtPt.y - 36);
        ctx.restore();
      }
    });

    // 2. Animación del Alma Fantasmita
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

    // 3. Cortes melee multicapa con estela luminosa
    for (const sl of this.slashes2D) {
      const pt = this.projectToScreen(sl.x, sl.y, 0.15, width, height);
      const alpha = Math.max(0, sl.life / sl.maxLife);
      const prog = 1 - alpha;
      ctx.save();
      ctx.translate(pt.x, pt.y);
      ctx.scale(sl.dir, 1);
      ctx.rotate(sl.tilt);

      // Resplandor aditivo exterior
      ctx.globalCompositeOperation = 'lighter';
      ctx.globalAlpha = alpha * 0.85;
      ctx.strokeStyle = sl.color;
      ctx.lineWidth = 18 * alpha;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.arc(0, 0, sl.radius * (1.05 + prog * 0.22), -Math.PI * 0.46, Math.PI * 0.46);
      ctx.stroke();

      // Filo principal
      ctx.globalAlpha = alpha;
      ctx.strokeStyle = sl.color;
      ctx.lineWidth = 9 * alpha;
      ctx.beginPath();
      ctx.arc(3, 0, sl.radius * (1.02 + prog * 0.2), -Math.PI * 0.42, Math.PI * 0.42);
      ctx.stroke();

      // Núcleo incandescente blanco
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 4 * alpha;
      ctx.beginPath();
      ctx.arc(5, 0, sl.radius * (0.98 + prog * 0.18), -Math.PI * 0.34, Math.PI * 0.34);
      ctx.stroke();
      ctx.restore();
    }

    // 3b. Destellos de impacto (escudo de tolerancia 1..3 vs explosión de ruptura direccional)
    for (const sp of this.hitSparks2D) {
      const pt = this.projectToScreen(sp.x, sp.y, 0.2, width, height);
      const ratio = Math.max(0, sp.life / sp.maxLife);
      const prog = 1 - ratio;

      ctx.save();
      ctx.translate(pt.x, pt.y);
      if (!sp.isBreak) {
        // Anillo hexagonal/circular de Super-Armadura (tolerancia hasta 3 golpes)
        const rad = 20 + prog * 18;
        ctx.strokeStyle = `rgba(226, 232, 240, ${ratio * 0.9})`;
        ctx.lineWidth = 3 * ratio;
        ctx.beginPath();
        for (let k = 0; k < 6; k++) {
          const a = (k * Math.PI) / 3 + sp.seed * 0.2;
          const px = Math.cos(a) * rad;
          const py = Math.sin(a) * rad;
          if (k === 0) ctx.moveTo(px, py);
          else ctx.lineTo(px, py);
        }
        ctx.closePath();
        ctx.stroke();

        // Pips discretos de tolerancia absorbida (1..3)
        for (let p = 0; p < 3; p++) {
          ctx.fillStyle = p < sp.poiseHits ? '#fde047' : 'rgba(148, 163, 184, 0.35)';
          ctx.globalAlpha = ratio;
          ctx.beginPath();
          ctx.arc((p - 1) * 9, -rad - 7, 3, 0, Math.PI * 2);
          ctx.fill();
        }
      } else {
        // Impacto contundente con rayos direccionales
        ctx.globalCompositeOperation = 'lighter';
        ctx.globalAlpha = ratio;
        for (let k = 0; k < 8; k++) {
          const baseAng = (k / 8) * Math.PI * 2 + sp.seed;
          const biasX = Math.cos(baseAng) + sp.dir * 0.45;
          const biasY = Math.sin(baseAng);
          const len = (24 + (k % 2) * 18) * (0.45 + prog * 0.85);
          ctx.strokeStyle = k % 2 === 0 ? '#ffffff' : sp.color;
          ctx.lineWidth = (k % 2 === 0 ? 3.5 : 2.5) * ratio;
          ctx.beginPath();
          ctx.moveTo(biasX * 6, biasY * 6);
          ctx.lineTo(biasX * len, biasY * len);
          ctx.stroke();
        }
        ctx.fillStyle = '#ffffff';
        ctx.beginPath();
        ctx.arc(0, 0, 12 * ratio, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    }

    // 3c. Proyectiles elementales personalizados + estelas luminosas
    for (const p of projectiles) {
      const pt = this.projectToScreen(p.x, p.y, 0.18, width, height);
      const dir = p.vx >= 0 ? 1 : -1;
      const r = Math.max(12, (p.radius || 16) * 0.98);

      // Estela luminosa de movimiento
      if (Array.isArray(p.trail) && p.trail.length > 1) {
        ctx.save();
        ctx.globalCompositeOperation = 'lighter';
        for (let i = 0; i < p.trail.length - 1; i++) {
          const t0 = this.projectToScreen(p.trail[i].x, p.trail[i].y, 0.18, width, height);
          const t1 = this.projectToScreen(p.trail[i + 1].x, p.trail[i + 1].y, 0.18, width, height);
          const frac = (i + 1) / p.trail.length;
          ctx.strokeStyle = hexToRgba(p.color || '#38bdf8', frac * 0.55);
          ctx.lineWidth = Math.max(2, r * 0.9 * frac);
          ctx.lineCap = 'round';
          ctx.beginPath();
          ctx.moveTo(t0.x, t0.y);
          ctx.lineTo(t1.x, t1.y);
          ctx.stroke();
        }
        ctx.restore();
      }

      ctx.save();
      ctx.translate(pt.x, pt.y);

      // Halo exterior común a todo proyectil (+ doble corona dorada si es Disparo de Ultimate)
      const glow = ctx.createRadialGradient(0, 0, r * 0.15, 0, 0, r * (p.isUltimateShot ? 2.4 : 1.85));
      glow.addColorStop(0, hexToRgba('#ffffff', p.isUltimateShot ? 0.85 : 0.55));
      glow.addColorStop(0.45, hexToRgba(p.isUltimateShot ? '#fde047' : p.color || '#38bdf8', 0.6));
      glow.addColorStop(1, hexToRgba(p.color || '#38bdf8', 0));
      ctx.fillStyle = glow;
      ctx.beginPath();
      ctx.arc(0, 0, r * (p.isUltimateShot ? 2.4 : 1.85), 0, Math.PI * 2);
      ctx.fill();

      if (p.isUltimateShot) {
        ctx.save();
        ctx.rotate(nowT * 14 * dir);
        ctx.strokeStyle = '#fde047';
        ctx.lineWidth = 2.6;
        ctx.setLineDash([8, 5]);
        ctx.beginPath();
        ctx.arc(0, 0, r * 1.38, 0, Math.PI * 2);
        ctx.stroke();
        ctx.restore();
      }

      if (p.kind === 'fist') {
        ctx.scale(dir, 1);
        // Onda de choque frontal frente a los nudillos
        ctx.strokeStyle = 'rgba(254, 240, 138, 0.85)';
        ctx.lineWidth = 2.8;
        ctx.beginPath();
        ctx.arc(r * 0.45, 0, r * 1.08, -Math.PI * 0.36, Math.PI * 0.36);
        ctx.stroke();

        ctx.fillStyle = p.color || '#f59e0b';
        ctx.strokeStyle = '#fef3c7';
        ctx.lineWidth = 2.5;
        ctx.beginPath();
        ctx.roundRect(-r * 0.9, -r * 0.72, r * 1.55, r * 1.44, 6);
        ctx.fill();
        ctx.stroke();

        ctx.fillStyle = '#ffffff';
        for (let k = -1; k <= 1; k++) {
          ctx.beginPath();
          ctx.arc(r * 0.7, k * r * 0.42, r * 0.28, 0, Math.PI * 2);
          ctx.fill();
        }
      } else if (p.kind === 'electric') {
        ctx.scale(dir, 1);
        ctx.strokeStyle = '#ffffff';
        ctx.fillStyle = '#facc15';
        ctx.lineWidth = 2.8;
        ctx.beginPath();
        ctx.moveTo(-r * 1.45, -4);
        ctx.lineTo(-r * 0.2, -r * 0.65);
        ctx.lineTo(0, -1);
        ctx.lineTo(r * 1.45, -r * 0.45);
        ctx.lineTo(r * 0.25, r * 0.65);
        ctx.lineTo(0, 2);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();

        // Arcos eléctricos crepitantes
        ctx.strokeStyle = '#fef08a';
        ctx.lineWidth = 1.8;
        const jit = Math.sin(nowT * 50) * 5;
        ctx.beginPath();
        ctx.moveTo(-r, jit);
        ctx.lineTo(0, -jit * 1.3);
        ctx.lineTo(r, jit * 0.8);
        ctx.stroke();
      } else if (p.kind === 'leaf' || (p.shuriken && p.color === '#22c55e')) {
        ctx.rotate(nowT * 15 * dir);
        ctx.fillStyle = '#22c55e';
        ctx.strokeStyle = '#dcfce7';
        ctx.lineWidth = 2.2;
        ctx.beginPath();
        ctx.moveTo(-r * 1.15, 0);
        ctx.quadraticCurveTo(0, -r * 0.82, r * 1.15, 0);
        ctx.quadraticCurveTo(0, r * 0.82, -r * 1.15, 0);
        ctx.fill();
        ctx.stroke();
        ctx.strokeStyle = '#bbf7d0';
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.moveTo(-r * 0.85, 0);
        ctx.lineTo(r * 0.85, 0);
        ctx.stroke();
      } else if (p.kind === 'shuriken') {
        ctx.rotate(nowT * 18 * dir);
        ctx.fillStyle = p.color || '#38bdf8';
        ctx.strokeStyle = '#ffffff';
        ctx.lineWidth = 2;
        ctx.beginPath();
        for (let b = 0; b < 4; b++) {
          const a = (b * Math.PI) / 2;
          const aMid = a + Math.PI / 4;
          ctx.lineTo(Math.cos(a) * r * 1.25, Math.sin(a) * r * 1.25);
          ctx.lineTo(Math.cos(aMid) * r * 0.38, Math.sin(aMid) * r * 0.38);
        }
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
      } else if (p.kind === 'psychic') {
        ctx.rotate(nowT * 6);
        ctx.strokeStyle = p.color || '#d946ef';
        ctx.lineWidth = 2.8;
        ctx.beginPath();
        ctx.ellipse(0, 0, r * 1.1, r * 0.65, 0, 0, Math.PI * 2);
        ctx.stroke();
        ctx.beginPath();
        ctx.ellipse(0, 0, r * 0.65, r * 1.1, 0, 0, Math.PI * 2);
        ctx.stroke();
        ctx.fillStyle = '#ffffff';
        ctx.beginPath();
        ctx.arc(0, 0, r * 0.38, 0, Math.PI * 2);
        ctx.fill();
      } else if (p.kind === 'shadow') {
        ctx.fillStyle = '#1e1b4b';
        ctx.strokeStyle = p.color || '#a855f7';
        ctx.lineWidth = 2.8;
        ctx.beginPath();
        ctx.arc(0, 0, r * 0.88, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = '#f43f5e';
        ctx.beginPath();
        ctx.arc(-4.2, -2, 2.5, 0, Math.PI * 2);
        ctx.arc(4.2, -2, 2.5, 0, Math.PI * 2);
        ctx.fill();
      } else if (p.kind === 'fireball') {
        ctx.scale(dir, 1);
        ctx.fillStyle = p.color || '#f97316';
        ctx.beginPath();
        ctx.moveTo(r * 1.2, 0);
        ctx.quadraticCurveTo(0, -r * 1.05, -r * 1.45, -r * 0.42);
        ctx.lineTo(-r * 0.85, 0);
        ctx.lineTo(-r * 1.45, r * 0.42);
        ctx.quadraticCurveTo(0, r * 1.05, r * 1.2, 0);
        ctx.fill();
        ctx.fillStyle = '#fef08a';
        ctx.beginPath();
        ctx.arc(r * 0.25, 0, r * 0.5, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#ffffff';
        ctx.beginPath();
        ctx.arc(r * 0.35, 0, r * 0.24, 0, Math.PI * 2);
        ctx.fill();
      } else {
        // Esfera de Aura / Agua a presión
        ctx.strokeStyle = '#ffffff';
        ctx.fillStyle = hexToRgba(p.color || '#38bdf8', 0.85);
        ctx.lineWidth = 2.2;
        ctx.beginPath();
        ctx.arc(0, 0, r * 0.82, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
      }
      ctx.restore();
    }

    // 4. Marcadores por Equipo (Azul vs Rojo)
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

    // 6. Cinemática de presentación previa al combate
    if (introFighter && !activeCutscene) {
      const zOff = ((introFighter.slot % 3) - 1) * 0.08 + (introFighter.team === 0 ? 0.03 : -0.03);
      const pt = this.projectToScreen(introFighter.x, introFighter.y, zOff, width, height);
      const col = introFighter.data.color || '#38bdf8';

      ctx.save();
      const beam = ctx.createLinearGradient(pt.x - 68, 0, pt.x + 68, 0);
      beam.addColorStop(0, hexToRgba(col, 0));
      beam.addColorStop(0.5, hexToRgba(col, 0.28));
      beam.addColorStop(1, hexToRgba(col, 0));
      ctx.fillStyle = beam;
      ctx.fillRect(pt.x - 68, 0, 136, pt.y + 12);

      // Cartel estilo DBZ / Liga Pokémon presentando al Pokémon
      const boxW = 240;
      const boxH = 44;
      const bx = Math.max(20, Math.min(width - boxW - 20, pt.x - boxW * 0.5));
      const by = Math.min(height - 95, pt.y + 14);
      ctx.fillStyle = 'rgba(5, 9, 20, 0.88)';
      ctx.strokeStyle = col;
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.roundRect(bx, by, boxW, boxH, 10);
      ctx.fill();
      ctx.stroke();

      ctx.textAlign = 'center';
      ctx.font = '900 11px "Segoe UI", system-ui, sans-serif';
      ctx.fillStyle = '#fde047';
      ctx.fillText(introFighter.tagLabel || `J${introFighter.slot + 1}`, bx + boxW * 0.5, by + 16);

      ctx.font = 'italic 900 16px "Segoe UI", system-ui, sans-serif';
      ctx.fillStyle = '#ffffff';
      ctx.fillText(
        `${introFighter.name.toUpperCase()} • ${introFighter.data.typeLabel}`,
        bx + boxW * 0.5,
        by + 35
      );
      ctx.restore();
    }

    // 7. Micro-cinemáticas con pausa breve:
    //    - 'ultReady' (~0.42s): El Pokémon se llena de poder elemental al desbloquear su Ultimate
    //    - 'ultHit'   (~0.78s): El Pokémon en Primer Plano desatando todo su poder al embocar la Ultimate
    if (activeCutscene) {
      this.renderCutscene2D(ctx, width, height, activeCutscene, fighterNodes);
    }
  }

  renderCutscene2D(ctx, width, height, cs, fighterNodes = []) {
    const prog = Math.max(0, Math.min(1, 1 - cs.timer / Math.max(0.01, cs.maxTimer)));
    const nowT = performance.now() / 1000;

    if (cs.kind === 'ultReady' && cs.fighter) {
      const f = cs.fighter;
      const zOff = ((f.slot % 3) - 1) * 0.08 + (f.team === 0 ? 0.03 : -0.03);
      const footPt = this.projectToScreen(f.x, f.y, zOff, width, height);
      const topPt = this.projectToScreen(f.x, f.y - f.height * 2.85, zOff, width, height);
      const dh = Math.max(54, Math.abs(footPt.y - topPt.y));
      const cx = footPt.x;
      const cy = footPt.y - dh * 0.42;
      const env = prog < 0.2 ? prog / 0.2 : prog > 0.82 ? (1 - prog) / 0.18 : 1;

      ctx.save();
      // Viñeta focalizada dejando un reflector luminoso sobre el Pokémon que despierta su Ultimate
      const vig = ctx.createRadialGradient(cx, cy, 45, cx, cy, 440);
      vig.addColorStop(0, 'rgba(0, 0, 0, 0)');
      vig.addColorStop(0.45, hexToRgba(f.data.color, 0.14 * env));
      vig.addColorStop(1, `rgba(3, 6, 16, ${0.46 * env})`);
      ctx.fillStyle = vig;
      ctx.fillRect(0, 0, width, height);

      ctx.globalCompositeOperation = 'lighter';
      // Pilar / vórtice elemental convergente hacia el cuerpo del Pokémon
      const inRad = 135 * (1 - prog * 0.72);
      ctx.strokeStyle = hexToRgba(f.data.color, 0.88 * env);
      ctx.lineWidth = 4 * env;
      ctx.beginPath();
      ctx.arc(cx, cy, Math.max(16, inRad), 0, Math.PI * 2);
      ctx.stroke();

      ctx.strokeStyle = hexToRgba('#fde047', 0.9 * env);
      ctx.lineWidth = 2.5 * env;
      ctx.beginPath();
      ctx.arc(cx, cy, 24 + prog * 78, 0, Math.PI * 2);
      ctx.stroke();

      // 14 partículas del elemento del Pokémon absorbiéndose hacia su núcleo
      for (let i = 0; i < 14; i++) {
        const ang = (i / 14) * Math.PI * 2 + prog * 3.4;
        const dist = (1 - prog) * (115 + (i % 3) * 24) + 14;
        const mx = cx + Math.cos(ang) * dist;
        const my = cy + Math.sin(ang) * dist * 0.82;
        ctx.globalAlpha = env * 0.95;
        this.drawElementalMote(ctx, f.data.type, mx, my, 8.5, i % 2 === 0 ? f.data.color : '#fde047', ang);
      }

      // Resplandor nuclear sobre el Pokémon
      const core = ctx.createRadialGradient(cx, cy, 4, cx, cy, 78);
      core.addColorStop(0, `rgba(255, 255, 255, ${0.72 * env})`);
      core.addColorStop(0.45, hexToRgba(f.data.color, 0.55 * env));
      core.addColorStop(1, hexToRgba(f.data.color, 0));
      ctx.fillStyle = core;
      ctx.beginPath();
      ctx.arc(cx, cy, 78, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();

      // Etiqueta compacta sobre el Pokémon sin tapar la arena
      ctx.save();
      ctx.globalAlpha = env;
      ctx.font = 'italic 900 16px "Segoe UI", system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.lineWidth = 4;
      ctx.strokeStyle = '#050811';
      const txt = `⚡ ¡${f.name.toUpperCase()} LLENO DE PODER! ⚡`;
      ctx.strokeText(txt, cx, cy - dh * 0.65 - 10);
      ctx.fillStyle = '#fde047';
      ctx.fillText(txt, cx, cy - dh * 0.65 - 10);
      ctx.restore();
      return;
    }

    if (cs.kind === 'ultHit' && cs.attacker) {
      const atk = cs.attacker;
      const def = cs.defender;
      const atkNode = fighterNodes[atk.slot];
      const defNode = def ? fighterNodes[def.slot] : null;
      const dir = atk.facing || 1;
      const col = atk.data.color || '#f97316';
      const isMelee = atk.data.moves?.ultimate?.style === 'melee';
      const moveName = (atk.data.moves?.ultimate?.name || 'ULTIMATE').toUpperCase();

      const fadeIn = Math.min(1, prog / 0.1);
      const fadeOut = prog > 0.86 ? Math.max(0, (1 - prog) / 0.14) : 1;
      const alpha = fadeIn * fadeOut;

      ctx.save();
      // 1. Fondo dramático semitransparente que mantiene la silueta del estadio detrás
      ctx.fillStyle = `rgba(3, 6, 16, ${0.76 * alpha})`;
      ctx.fillRect(0, 0, width, height);

      // Franja cinemática diagonal de energía en primer plano
      ctx.save();
      ctx.globalAlpha = alpha;
      const bandGrad = ctx.createLinearGradient(0, 110, width, height - 110);
      bandGrad.addColorStop(0, hexToRgba(col, 0.25));
      bandGrad.addColorStop(0.5, hexToRgba(col, 0.48));
      bandGrad.addColorStop(1, 'rgba(15, 23, 42, 0.35)');
      ctx.fillStyle = bandGrad;
      ctx.beginPath();
      ctx.moveTo(0, 125);
      ctx.lineTo(width, 85);
      ctx.lineTo(width, height - 105);
      ctx.lineTo(0, height - 75);
      ctx.closePath();
      ctx.fill();

      // Bordes luminosos superior e inferior de la toma en primer plano
      ctx.strokeStyle = hexToRgba('#fde047', 0.85);
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(0, 125);
      ctx.lineTo(width, 85);
      ctx.moveTo(0, height - 75);
      ctx.lineTo(width, height - 105);
      ctx.stroke();
      ctx.restore();

      // 2. Líneas de velocidad elementales de altísima energía
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      ctx.globalAlpha = alpha * 0.85;
      for (let i = 0; i < 24; i++) {
        const yLine = 105 + ((i * 23 + Math.floor(nowT * 420)) % (height - 200));
        const speedShift = ((nowT * 1900 + i * 173) % (width + 360)) - 180;
        const lx = dir > 0 ? speedShift : width - speedShift;
        const len = 130 + (i % 4) * 75;
        ctx.strokeStyle = i % 3 === 0 ? '#ffffff' : i % 2 === 0 ? '#fde047' : col;
        ctx.lineWidth = i % 4 === 0 ? 3.5 : 2;
        ctx.beginPath();
        ctx.moveTo(lx, yLine);
        ctx.lineTo(lx - dir * len, yLine - 6);
        ctx.stroke();
      }
      ctx.restore();

      // 3. Posiciones dinámicas en PRIMER PLANO con movimiento expresivo del Sprite HD
      const chargePhase = prog < 0.34;
      const chargeFrac = chargePhase ? prog / 0.34 : 1;
      const fireProg = chargePhase ? 0 : Math.min(1, (prog - 0.34) / 0.52);
      const baseAtkX = dir > 0 ? width * 0.25 : width * 0.75;
      const lungeX = isMelee
        ? chargePhase
          ? -dir * 34 * chargeFrac
          : dir * (310 * Math.min(1, fireProg * 1.4))
        : chargePhase
          ? -dir * 22 * chargeFrac
          : dir * (44 * Math.sin(fireProg * Math.PI) - Math.sin(nowT * 42) * 8);
      const atkBobY = chargePhase
        ? 10 * chargeFrac
        : isMelee
          ? -Math.sin(fireProg * Math.PI) * 26 + Math.sin(nowT * 36) * 5
          : -14 * Math.sin(fireProg * Math.PI) + Math.sin(nowT * 30) * 4;

      const atkX = baseAtkX + lungeX;
      const atkFootY = height * 0.74 + atkBobY;
      const atkScaleX = chargePhase ? 1 + 0.08 * chargeFrac : isMelee ? 1.08 : 0.96 + Math.sin(nowT * 38) * 0.04;
      const atkScaleY = chargePhase ? 1 - 0.09 * chargeFrac : 1.05;
      const atkTilt = chargePhase
        ? -dir * 0.09 * chargeFrac
        : isMelee
          ? dir * 0.16 * Math.min(1, fireProg * 1.6)
          : -dir * 0.07 * Math.sin(fireProg * Math.PI);
      const atkSize = 296 * (chargePhase ? 0.94 + chargeFrac * 0.1 : 1.08);

      const defRecoil = !chargePhase ? dir * 32 * fireProg : 0;
      const defX = (dir > 0 ? width * 0.76 : width * 0.24) + defRecoil;
      const defFootY = height * 0.71 - (!chargePhase ? Math.sin(fireProg * Math.PI) * 18 : 0);
      const defTilt = !chargePhase ? dir * 0.18 * fireProg : 0;
      const defSize = 210;

      // 4. Aura elemental masiva rodeando al Pokémon atacante en primer plano
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      ctx.globalAlpha = alpha;
      const auraCx = atkX;
      const auraCy = atkFootY - atkSize * 0.4;
      const bigAura = ctx.createRadialGradient(auraCx, auraCy, 16, auraCx, auraCy, 215);
      bigAura.addColorStop(0, 'rgba(255, 255, 255, 0.85)');
      bigAura.addColorStop(0.38, hexToRgba(col, 0.72));
      bigAura.addColorStop(0.75, hexToRgba('#fde047', 0.28));
      bigAura.addColorStop(1, hexToRgba(col, 0));
      ctx.fillStyle = bigAura;
      ctx.beginPath();
      ctx.arc(auraCx, auraCy, 215, 0, Math.PI * 2);
      ctx.fill();

      for (let m = 0; m < 16; m++) {
        const ang = nowT * 7 + (m / 16) * Math.PI * 2;
        const rad = chargePhase
          ? 150 * (1 - (prog / 0.34) * 0.45) + (m % 3) * 16
          : 75 + fireProg * 140 + (m % 3) * 18;
        const mx = auraCx + Math.cos(ang) * rad;
        const my = auraCy + Math.sin(ang) * rad * 0.72;
        this.drawElementalMote(ctx, atk.data.type, mx, my, 12, m % 2 === 0 ? col : '#fde047', ang);
      }
      ctx.restore();

      // 5. Dibujar el Sprite en HD del Pokémon Atacante EN PRIMER PLANO con animación y movimiento
      const hdAtkImg = this.getHdSprite(atk.data, Boolean(atk.isShiny));
      if (hdAtkImg) {
        const hdSize = 312 * (chargePhase ? 0.94 + chargeFrac * 0.1 : 1.08);
        const hdCy = atkFootY - hdSize * 0.48;
        if (!chargePhase) {
          const ghosts = isMelee ? 3 : 1;
          for (let g = 1; g <= ghosts; g++) {
            ctx.save();
            ctx.imageSmoothingEnabled = true;
            ctx.imageSmoothingQuality = 'high';
            ctx.globalAlpha = alpha * (0.34 / g);
            ctx.translate(atkX - dir * g * (isMelee ? 54 : 26), hdCy + g * 3);
            ctx.rotate(atkTilt);
            ctx.scale(-dir * atkScaleX, atkScaleY);
            ctx.drawImage(hdAtkImg, -hdSize / 2, -hdSize / 2, hdSize, hdSize);
            ctx.restore();
          }
        }
        ctx.save();
        ctx.imageSmoothingEnabled = true;
        ctx.imageSmoothingQuality = 'high';
        ctx.globalAlpha = alpha;
        ctx.translate(atkX, hdCy);
        ctx.rotate(atkTilt);
        ctx.scale(-dir * atkScaleX, atkScaleY);
        ctx.drawImage(hdAtkImg, -hdSize / 2, -hdSize / 2, hdSize, hdSize);
        ctx.globalCompositeOperation = 'lighter';
        ctx.globalAlpha = alpha * (chargePhase ? 0.28 : 0.38);
        ctx.drawImage(hdAtkImg, -hdSize / 2, -hdSize / 2, hdSize, hdSize);
        ctx.restore();
      } else if (atkNode && atkNode.animator) {
        const animName = chargePhase ? 'guard' : isMelee ? 'attack2' : 'shoot';
        const frame =
          atkNode.animator.getFrameRect(animName, atk.actionAnimTime) ||
          atkNode.animator.getFrameRect('idle', atk.actionAnimTime);
        if (frame) {
          if (isMelee && !chargePhase) {
            for (let g = 1; g <= 2; g++) {
              ctx.save();
              ctx.imageSmoothingEnabled = false;
              ctx.globalAlpha = alpha * (0.34 / g);
              ctx.translate(atkX - dir * g * 58, atkFootY + atkSize * frame.anchorYRatio);
              ctx.rotate(atkTilt);
              ctx.scale(dir * atkScaleX, atkScaleY);
              ctx.drawImage(frame.image, frame.sx, frame.sy, frame.sw, frame.sh, -atkSize / 2, -atkSize, atkSize, atkSize);
              ctx.restore();
            }
          }

          ctx.save();
          ctx.imageSmoothingEnabled = false;
          ctx.globalAlpha = alpha;
          ctx.translate(atkX, atkFootY + atkSize * frame.anchorYRatio);
          ctx.rotate(atkTilt);
          ctx.scale(dir * atkScaleX, atkScaleY);
          ctx.drawImage(frame.image, frame.sx, frame.sy, frame.sw, frame.sh, -atkSize / 2, -atkSize, atkSize, atkSize);

          ctx.globalCompositeOperation = 'lighter';
          ctx.globalAlpha = alpha * (chargePhase ? 0.35 : 0.45);
          ctx.drawImage(frame.image, frame.sx, frame.sy, frame.sw, frame.sh, -atkSize / 2, -atkSize, atkSize, atkSize);
          ctx.restore();
        }
      }

      // 6. Dibujar al Rival recibiendo el impacto con retroceso y sacudida
      const hdDefImg = def ? this.getHdSprite(def.data, Boolean(def.isShiny)) : null;
      if (hdDefImg && def) {
        const shakeX = !chargePhase ? (Math.random() - 0.5) * 20 : 0;
        const shakeY = !chargePhase ? (Math.random() - 0.5) * 16 : 0;
        const hdDefSize = 220;
        const hdDefCy = defFootY - hdDefSize * 0.48;
        ctx.save();
        ctx.imageSmoothingEnabled = true;
        ctx.imageSmoothingQuality = 'high';
        ctx.globalAlpha = alpha * 0.96;
        ctx.translate(defX + shakeX, hdDefCy + shakeY);
        ctx.rotate(defTilt);
        ctx.scale(dir, 1);
        ctx.drawImage(hdDefImg, -hdDefSize / 2, -hdDefSize / 2, hdDefSize, hdDefSize);
        if (!chargePhase) {
          ctx.globalCompositeOperation = 'lighter';
          ctx.globalAlpha = alpha * 0.65;
          ctx.drawImage(hdDefImg, -hdDefSize / 2, -hdDefSize / 2, hdDefSize, hdDefSize);
        }
        ctx.restore();
      } else if (defNode && defNode.animator && def) {
        const dFrame =
          defNode.animator.getFrameRect(chargePhase ? 'idle' : 'hurt', def.actionAnimTime) ||
          defNode.animator.getFrameRect('idle', def.actionAnimTime);
        if (dFrame) {
          const shakeX = !chargePhase ? (Math.random() - 0.5) * 20 : 0;
          const shakeY = !chargePhase ? (Math.random() - 0.5) * 16 : 0;
          ctx.save();
          ctx.imageSmoothingEnabled = false;
          ctx.globalAlpha = alpha * 0.96;
          ctx.translate(defX + shakeX, defFootY + shakeY + defSize * dFrame.anchorYRatio);
          ctx.rotate(defTilt);
          ctx.scale(-dir, 1);
          ctx.drawImage(dFrame.image, dFrame.sx, dFrame.sy, dFrame.sw, dFrame.sh, -defSize / 2, -defSize, defSize, defSize);
          if (!chargePhase) {
            ctx.globalCompositeOperation = 'lighter';
            ctx.globalAlpha = alpha * 0.72;
            ctx.drawImage(dFrame.image, dFrame.sx, dFrame.sy, dFrame.sw, dFrame.sh, -defSize / 2, -defSize, defSize, defSize);
          }
          ctx.restore();
        }
      }

      // 7. Descarga específica por Pokémon para distinguir claramente el ataque usado
      const lineId = atk.data.lineId || atk.data.id;
      if (!chargePhase) {
        const muzzleX = atkX + dir * 78;
        const muzzleY = atkFootY - atkSize * 0.44;
        const hitX = defX;
        const hitY = defFootY - defSize * 0.44;

        ctx.save();
        ctx.globalCompositeOperation = 'lighter';
        ctx.globalAlpha = alpha;

        if (lineId === 'pikachu') {
          // Relámpagos en zigzag cayendo del cielo + jaula eléctrica
          for (let b = 0; b < 3; b++) {
            const bx = hitX + (b - 1) * 58;
            ctx.strokeStyle = b === 1 ? '#ffffff' : '#facc15';
            ctx.lineWidth = b === 1 ? 14 : 8;
            ctx.beginPath();
            ctx.moveTo(bx - 18, 56);
            ctx.lineTo(bx + 26, hitY * 0.45);
            ctx.lineTo(bx - 22, hitY * 0.72);
            ctx.lineTo(bx + 6, hitY + 25);
            ctx.stroke();
          }
        } else if (lineId === 'charizard' || lineId === 'blaziken') {
          // Vórtice y columnas de llamas abrasadoras (Anillo Ígneo / Envite Ígneo)
          for (let f = 0; f < 3; f++) {
            const fx = hitX + (f - 1) * 62;
            const fh = 290 * Math.min(1, fireProg * 1.8);
            const flGrad = ctx.createLinearGradient(fx, height - 66, fx, height - 66 - fh);
            flGrad.addColorStop(0, 'rgba(254, 240, 138, 0.95)');
            flGrad.addColorStop(0.5, 'rgba(249, 115, 22, 0.85)');
            flGrad.addColorStop(1, 'rgba(239, 68, 68, 0)');
            ctx.fillStyle = flGrad;
            ctx.fillRect(fx - 26, height - 66 - fh, 52, fh);
          }
        } else if (lineId === 'greninja') {
          // Shuriken de Agua gigante girando hacia el rival
          const sx = muzzleX + (hitX - muzzleX) * Math.min(1, fireProg * 1.5);
          const sy = muzzleY + (hitY - muzzleY) * Math.min(1, fireProg * 1.5);
          ctx.save();
          ctx.translate(sx, sy);
          ctx.rotate(nowT * 24 * dir);
          ctx.fillStyle = '#38bdf8';
          ctx.strokeStyle = '#ffffff';
          ctx.lineWidth = 4;
          ctx.beginPath();
          for (let k = 0; k < 4; k++) {
            const a = (k * Math.PI) / 2;
            ctx.lineTo(Math.cos(a) * 95, Math.sin(a) * 95);
            ctx.lineTo(Math.cos(a + Math.PI / 4) * 32, Math.sin(a + Math.PI / 4) * 32);
          }
          ctx.closePath();
          ctx.fill();
          ctx.stroke();
          ctx.restore();
        } else if (lineId === 'gengar') {
          // Orbe abismal de Bola Sombra con ojos carmesí
          const ox = muzzleX + (hitX - muzzleX) * Math.min(1, fireProg * 1.4);
          const oy = muzzleY + (hitY - muzzleY) * Math.min(1, fireProg * 1.4);
          ctx.fillStyle = '#581c87';
          ctx.strokeStyle = '#d946ef';
          ctx.lineWidth = 6;
          ctx.beginPath();
          ctx.arc(ox, oy, 72 + Math.sin(nowT * 30) * 8, 0, Math.PI * 2);
          ctx.fill();
          ctx.stroke();
          ctx.fillStyle = '#f43f5e';
          ctx.beginPath();
          ctx.arc(ox - 18, oy - 10, 9, 0, Math.PI * 2);
          ctx.arc(ox + 18, oy - 10, 9, 0, Math.PI * 2);
          ctx.fill();
        } else if (lineId === 'alakazam' || lineId === 'mewtwo' || lineId === 'gardevoir') {
          // Ondas psíquicas / cósmicas concéntricas sobre el rival
          for (let r = 0; r < 4; r++) {
            const rad = ((fireProg * 1.6 + r * 0.25) % 1) * 185;
            ctx.strokeStyle = r % 2 === 0 ? col : '#fde047';
            ctx.lineWidth = 7;
            ctx.beginPath();
            ctx.ellipse(hitX, hitY, rad, rad * 0.56, r * 0.4, 0, Math.PI * 2);
            ctx.stroke();
          }
        } else if (!isMelee) {
          // Torrente / Rayo elemental gigante cruzando la arena
          const reachX = muzzleX + (hitX - muzzleX) * Math.min(1, fireProg * 2.1);
          const reachY = muzzleY + (hitY - muzzleY) * Math.min(1, fireProg * 2.1);
          const beamW = 86 + Math.sin(nowT * 45) * 14;

          ctx.strokeStyle = hexToRgba(col, 0.75);
          ctx.lineWidth = beamW;
          ctx.lineCap = 'round';
          ctx.beginPath();
          ctx.moveTo(muzzleX, muzzleY);
          ctx.lineTo(reachX, reachY);
          ctx.stroke();

          ctx.strokeStyle = hexToRgba('#fde047', 0.85);
          ctx.lineWidth = beamW * 0.54;
          ctx.beginPath();
          ctx.moveTo(muzzleX, muzzleY);
          ctx.lineTo(reachX, reachY);
          ctx.stroke();

          ctx.strokeStyle = '#ffffff';
          ctx.lineWidth = beamW * 0.26;
          ctx.beginPath();
          ctx.moveTo(muzzleX, muzzleY);
          ctx.lineTo(reachX, reachY);
          ctx.stroke();
        }

        if (isMelee) {
          // Tajos cruzados y ondas de choque cuerpo a cuerpo sobre el rival
          for (let s = -1; s <= 1; s++) {
            ctx.save();
            ctx.translate(hitX, hitY + s * 18);
            ctx.scale(dir, 1);
            ctx.rotate(s * 0.52);
            ctx.strokeStyle = s === 0 ? '#fde047' : col;
            ctx.lineWidth = 22;
            ctx.lineCap = 'round';
            ctx.beginPath();
            ctx.arc(0, 0, 122 + s * 14, -Math.PI * 0.45, Math.PI * 0.45);
            ctx.stroke();
            ctx.strokeStyle = '#ffffff';
            ctx.lineWidth = 8;
            ctx.beginPath();
            ctx.arc(4, 0, 118 + s * 14, -Math.PI * 0.36, Math.PI * 0.36);
            ctx.stroke();
            ctx.restore();
          }
        }

        // Partículas del elemento del Pokémon impactando al rival
        for (let k = 0; k < 12; k++) {
          const t = ((k / 12 + nowT * 3.5) % 1) * Math.min(1, fireProg * 2.1);
          const px = muzzleX + (hitX - muzzleX) * t;
          const py = muzzleY + (hitY - muzzleY) * t + Math.sin(t * 14 + nowT * 28 + k) * 26;
          this.drawElementalMote(ctx, atk.data.type, px, py, 15, k % 2 === 0 ? '#fde047' : col, nowT * 12 + k);
        }

        if (fireProg > 0.25) {
          const burstR = 55 + fireProg * 145;
          const imp = ctx.createRadialGradient(hitX, hitY, 8, hitX, hitY, burstR);
          imp.addColorStop(0, 'rgba(255, 255, 255, 0.95)');
          imp.addColorStop(0.4, hexToRgba('#fde047', 0.78));
          imp.addColorStop(0.75, hexToRgba(col, 0.5));
          imp.addColorStop(1, hexToRgba(col, 0));
          ctx.fillStyle = imp;
          ctx.beginPath();
          ctx.arc(hitX, hitY, burstR, 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.restore();
      }

      // 8. Franjas negras de cine anime + Badge MELEE / RANGO + Nombre y Descripción del Ataque
      ctx.save();
      ctx.globalAlpha = alpha;
      ctx.fillStyle = '#03050b';
      ctx.fillRect(0, 0, width, 56);
      ctx.fillRect(0, height - 70, width, 70);

      ctx.strokeStyle = hexToRgba(col, 0.75);
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(0, 56);
      ctx.lineTo(width, 56);
      ctx.moveTo(0, height - 70);
      ctx.lineTo(width, height - 70);
      ctx.stroke();

      const moveDesc = atk.data.moves?.ultimate?.desc || '';
      const rangeBadge = isMelee ? '⚔️ MELEE (CUERPO A CUERPO)' : '✨ RANGO (A DISTANCIA)';
      const badgeColor = isMelee ? '#fb923c' : '#38bdf8';

      ctx.textAlign = dir > 0 ? 'left' : 'right';
      const tx = dir > 0 ? 44 : width - 44;

      ctx.font = 'italic 900 14px "Segoe UI", system-ui, sans-serif';
      ctx.fillStyle = badgeColor;
      ctx.fillText(`${atk.name.toUpperCase()}  •  ${rangeBadge}`, tx, height - 45);

      ctx.font = 'italic 900 28px "Segoe UI", system-ui, sans-serif';
      ctx.lineWidth = 5;
      ctx.strokeStyle = '#050811';
      ctx.strokeText(`★ ${moveName}! ★`, tx, height - 13);
      ctx.fillStyle = '#fde047';
      ctx.fillText(`★ ${moveName}! ★`, tx, height - 13);

      if (moveDesc) {
        ctx.textAlign = dir > 0 ? 'right' : 'left';
        ctx.font = '700 13px "Segoe UI", system-ui, sans-serif';
        ctx.fillStyle = '#e2e8f0';
        ctx.fillText(moveDesc, dir > 0 ? width - 44 : 44, height - 24);
      }
      ctx.restore();

      // Destello blanco-dorado brevísimo de transición de salida al golpear
      if (prog > 0.8) {
        const flashA = Math.sin(((prog - 0.8) / 0.2) * Math.PI) * 0.48;
        ctx.fillStyle = `rgba(254, 249, 195, ${Math.max(0, flashA)})`;
        ctx.fillRect(0, 0, width, height);
      }

      ctx.restore();
    }
  }
}

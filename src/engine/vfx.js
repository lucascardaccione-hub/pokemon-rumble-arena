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
    this.dustPuffs2D = [];
    this.airRings2D = [];
    this.muzzleFlashes2D = [];
    this.vineLashes2D = [];
    this.souls = []; // { mode: 'out' | 'in', fighter, startX, startY, age, duration }
    this.shakeTime = 0;
    this.shakeIntensity = 0;
    this.onNetEvent = null;
    this.hdImageCache = new Map();
  }

  getHdSprite(poke, isShiny = false, overrideApiId = null) {
    if (!poke) return null;
    const apiKey = overrideApiId || poke.id;
    const key = `${apiKey}_${isShiny ? 's' : 'n'}`;
    if (this.hdImageCache.has(key)) {
      const entry = this.hdImageCache.get(key);
      return entry.img && entry.img.complete && entry.img.naturalWidth > 0 ? entry.img : null;
    }

    const dexNum = overrideApiId || Number(String(poke.dex || '').replace(/\D/g, '')) || 0;
    const img = new Image();
    img.crossOrigin = 'anonymous';
    const primaryUrl = dexNum
      ? `https://raw.githubusercontent.com/PokeAPI/sprites/master/sprites/pokemon/other/official-artwork/${isShiny ? 'shiny/' : ''}${dexNum}.png`
      : `./assets/pokemon/${poke.id}_3d.png`;
    img.onerror = () => {
      if (!img.dataset.fallbackTried) {
        img.dataset.fallbackTried = '1';
        const baseDex = Number(String(poke.dex || '').replace(/\D/g, '')) || 0;
        img.src = baseDex
          ? `https://raw.githubusercontent.com/PokeAPI/sprites/master/sprites/pokemon/other/official-artwork/${baseDex}.png`
          : `./assets/pokemon/${poke.id}_3d.png`;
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
    this.dustPuffs2D = [];
    this.airRings2D = [];
    this.muzzleFlashes2D = [];
    this.vineLashes2D = [];
    this.souls = [];
    this.shakeTime = 0;
    this.shakeIntensity = 0;
    if (this.renderer3D) this.renderer3D.clearCombatVfx();
  }

  spawnDustPuff(x, y, dir = 0, scale = 1) {
    if (dir === 0) {
      for (const side of [-1, 1]) {
        for (let i = 0; i < 3; i++) {
          this.dustPuffs2D.push({
            x: x + side * (6 + i * 5),
            y: y - 2,
            vx: side * (55 + i * 38) * scale,
            vy: -(18 + i * 14) * scale,
            r: (7 + (2 - i) * 3.5) * scale,
            life: 0.24 + i * 0.04,
            maxLife: 0.24 + i * 0.04,
          });
        }
      }
    } else {
      for (let i = 0; i < 3; i++) {
        this.dustPuffs2D.push({
          x: x + dir * (4 + i * 4),
          y: y - 2 - i * 2,
          vx: dir * (48 + i * 34) * scale,
          vy: -(16 + i * 15) * scale,
          r: (6.5 + i * 2.5) * scale,
          life: 0.22 + i * 0.04,
          maxLife: 0.22 + i * 0.04,
        });
      }
    }
  }

  spawnAirRing(x, y, color = '#38bdf8') {
    this.airRings2D.push({
      x,
      y,
      color,
      life: 0.28,
      maxLife: 0.28,
    });
  }

  spawnMuzzleFlash(x, y, dir = 1, color = '#38bdf8', elemType = 'normal', scale = 1) {
    this.muzzleFlashes2D.push({
      x,
      y,
      dir: dir || 1,
      color,
      elemType,
      scale,
      life: 0.18,
      maxLife: 0.18,
    });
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
    if (this.floatingTexts.length >= 7) {
      this.floatingTexts.shift();
    }
    this.floatingTexts.push({
      x: x + (Math.random() - 0.5) * 18,
      y,
      vx: (Math.random() - 0.5) * 24,
      vy: -68 - Math.random() * 18,
      text,
      color,
      scale,
      life: 0.52,
      maxLife: 0.52,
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

  spawnSlash(x, y, dir = 1, radius = 52, color = '#ffffff', tilt = 0, fromNet = false, extra = {}) {
    this.slashes2D.push({
      x,
      y,
      dir,
      radius,
      color,
      tilt,
      isFinisher: Boolean(extra.isFinisher),
      isCharged: Boolean(extra.isCharged),
      isDoubleSlash: Boolean(extra.isDoubleSlash),
      elemType: extra.elemType || 'normal',
      comboStep: extra.comboStep || 1,
      seed: Math.random() * Math.PI * 2,
      life: extra.isFinisher || extra.isCharged ? 0.23 : 0.19,
      maxLife: extra.isFinisher || extra.isCharged ? 0.23 : 0.19,
    });
    if (this.renderer3D) {
      this.renderer3D.spawnBurst3D(x, y, extra.isFinisher ? 11 : 7, color, 0.92);
    }
    if (!fromNet && this.onNetEvent) {
      this.onNetEvent({ t: 'slash', x: Math.round(x), y: Math.round(y), dir, r: Math.round(radius), col: color, tilt });
    }
  }

  spawnVineLash(x1, y1, x2, y2, color = '#22c55e', fromNet = false) {
    this.vineLashes2D.push({
      x1,
      y1,
      x2,
      y2,
      color,
      life: 0.44,
      maxLife: 0.44,
    });
    if (!fromNet && this.onNetEvent) {
      this.onNetEvent({
        t: 'vine',
        x1: Math.round(x1),
        y1: Math.round(y1),
        x2: Math.round(x2),
        y2: Math.round(y2),
        col: color,
      });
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

    for (let i = this.dustPuffs2D.length - 1; i >= 0; i--) {
      const dp = this.dustPuffs2D[i];
      dp.life -= dt;
      if (dp.life <= 0) {
        this.dustPuffs2D.splice(i, 1);
        continue;
      }
      dp.x += dp.vx * dt;
      dp.y += dp.vy * dt;
      dp.vx *= Math.pow(0.08, dt);
      dp.r += 18 * dt;
    }

    for (let i = this.airRings2D.length - 1; i >= 0; i--) {
      this.airRings2D[i].life -= dt;
      if (this.airRings2D[i].life <= 0) this.airRings2D.splice(i, 1);
    }

    for (let i = this.muzzleFlashes2D.length - 1; i >= 0; i--) {
      this.muzzleFlashes2D[i].life -= dt;
      if (this.muzzleFlashes2D[i].life <= 0) this.muzzleFlashes2D.splice(i, 1);
    }

    for (let i = this.vineLashes2D.length - 1; i >= 0; i--) {
      this.vineLashes2D[i].life -= dt;
      if (this.vineLashes2D[i].life <= 0) this.vineLashes2D.splice(i, 1);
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
      // Rayo quebrado gráfico real
      ctx.strokeStyle = '#ffffff';
      ctx.fillStyle = '#facc15';
      ctx.lineWidth = Math.max(2, size * 0.35);
      ctx.beginPath();
      ctx.moveTo(-size * 1.1, -size * 0.6);
      ctx.lineTo(-size * 0.1, -size * 0.1);
      ctx.lineTo(-size * 0.35, size * 0.35);
      ctx.lineTo(size * 1.1, size * 0.85);
      ctx.stroke();
    } else if (type === 'fire') {
      // Lengua de fuego real con núcleo incandescente
      ctx.fillStyle = '#ef4444';
      ctx.beginPath();
      ctx.moveTo(0, -size * 1.45);
      ctx.quadraticCurveTo(size * 1.05, -size * 0.1, 0, size * 1.05);
      ctx.quadraticCurveTo(-size * 1.05, -size * 0.1, 0, -size * 1.45);
      ctx.fill();
      ctx.fillStyle = '#f97316';
      ctx.beginPath();
      ctx.arc(0, size * 0.05, size * 0.58, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#fef08a';
      ctx.beginPath();
      ctx.arc(0, size * 0.2, size * 0.32, 0, Math.PI * 2);
      ctx.fill();
    } else if (type === 'rock' || type === 'ground') {
      // Fragmento de roca facetado 3D
      ctx.fillStyle = '#78350f';
      ctx.strokeStyle = '#d97706';
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.moveTo(-size * 0.9, -size * 0.3);
      ctx.lineTo(-size * 0.2, -size * 0.95);
      ctx.lineTo(size * 0.85, -size * 0.45);
      ctx.lineTo(size * 0.95, size * 0.5);
      ctx.lineTo(-size * 0.1, size * 0.9);
      ctx.lineTo(-size * 0.95, size * 0.4);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#fcd34d';
      ctx.beginPath();
      ctx.moveTo(-size * 0.2, -size * 0.85);
      ctx.lineTo(size * 0.7, -size * 0.4);
      ctx.lineTo(0, 0);
      ctx.closePath();
      ctx.fill();
    } else if (type === 'ice') {
      // Cristal de hielo hexagonal
      ctx.strokeStyle = '#e0f2fe';
      ctx.lineWidth = 1.8;
      for (let k = 0; k < 3; k++) {
        const a = (k * Math.PI) / 3;
        ctx.beginPath();
        ctx.moveTo(Math.cos(a) * -size, Math.sin(a) * -size);
        ctx.lineTo(Math.cos(a) * size, Math.sin(a) * size);
        ctx.stroke();
      }
    } else if (type === 'grass') {
      // Hoja botánica con nervadura central
      ctx.fillStyle = '#22c55e';
      ctx.strokeStyle = '#bbf7d0';
      ctx.lineWidth = 1.3;
      ctx.beginPath();
      ctx.moveTo(-size * 1.2, 0);
      ctx.quadraticCurveTo(0, -size * 0.85, size * 1.2, 0);
      ctx.quadraticCurveTo(0, size * 0.85, -size * 1.2, 0);
      ctx.fill();
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(-size * 0.9, 0);
      ctx.lineTo(size * 0.9, 0);
      ctx.stroke();
    } else if (type === 'water') {
      // Gota de agua brillante con reflejo blanco
      ctx.fillStyle = '#0ea5e9';
      ctx.strokeStyle = '#e0f2fe';
      ctx.lineWidth = 1.3;
      ctx.beginPath();
      ctx.moveTo(0, -size * 1.2);
      ctx.quadraticCurveTo(size * 0.95, size * 0.2, 0, size * 0.95);
      ctx.quadraticCurveTo(-size * 0.95, size * 0.2, 0, -size * 1.2);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.arc(-size * 0.2, size * 0.2, size * 0.22, 0, Math.PI * 2);
      ctx.fill();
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
    introFighter = null,
    clearFirst = true
  ) {
    if (clearFirst) ctx.clearRect(0, 0, width, height);
    const nowT = performance.now() / 1000;

    // 1. Sprites Pixel-Art GBA + Brillo de Pasiva activa + Poder Ultimate Disponible + Carga + Resurrección
    fighters.forEach((f, idx) => {
      const node = fighterNodes[idx];
      if (!node || !node.animator) return;
      const frame = node.animator.getFrameRect(f.actionAnim, f.actionAnimTime);
      if (!frame) return;

      const zOff = ((idx % 3) - 1) * 0.08 + (f.team === 0 ? 0.03 : -0.03);
      const footPt = this.projectToScreen(f.x, f.y, zOff, width, height);
      const transformScale = f.visualScaleMult || 1.0;
      const cellPx = f.height * 2.85 * (f.isBoss ? 1.15 : 1.0) * transformScale;
      const topPt = this.projectToScreen(f.x, f.y - cellPx, zOff, width, height);
      const drawSize = Math.max(48, Math.abs(footPt.y - topPt.y));

      // Cinemática física expresiva del Sprite: Squash & Stretch, inclinación de carrera, salto mortal, lunge de ataque y vibración
      let squashX = f.crouching || f.state === 'crouch' ? 1.12 : 1.0;
      let squashY = f.crouching || f.state === 'crouch' ? 0.82 : 1.0;
      let bodyTilt = 0;
      let offsetX = 0;
      let offsetY = 0;

      if (f.jumpSquashTimer > 0) {
        const jt = f.jumpSquashTimer / 0.16;
        squashX *= 1 - 0.15 * jt;
        squashY *= 1 + 0.22 * jt;
      } else if (f.landSquashTimer > 0) {
        const lt = Math.sin((f.landSquashTimer / 0.18) * Math.PI);
        squashX *= 1 + 0.22 * lt;
        squashY *= 1 - 0.2 * lt;
      } else if (!f.onGround && !f.isFainted) {
        const airStretch = Math.min(0.14, Math.abs(f.vy || 0) / 4800);
        squashY *= 1 + airStretch;
        squashX *= 1 - airStretch * 0.55;
        bodyTilt += ((f.vx || 0) / 900) * 0.14;
      } else if (f.state === 'walk' && f.onGround) {
        const spdFrac = Math.min(1.2, Math.abs(f.vx || 0) / 240);
        const stride = Math.abs(Math.sin(f.actionAnimTime * 8.5));
        offsetY -= stride * 4.5 * spdFrac;
        squashY *= 1 + (stride - 0.5) * 0.06 * spdFrac;
        squashX *= 1 - (stride - 0.5) * 0.05 * spdFrac;
        bodyTilt += (f.facing || 1) * 0.08 * spdFrac;
      }

      if (f.lungeTimer > 0 && f.lungeMax > 0) {
        const lp = 1 - f.lungeTimer / f.lungeMax;
        if (f.lungeStyle === 'shoot') {
          const kick = Math.sin(lp * Math.PI);
          offsetX -= (f.facing || 1) * 10 * kick;
          bodyTilt -= (f.facing || 1) * 0.11 * kick;
          squashX *= 1 + 0.08 * kick;
          squashY *= 1 - 0.06 * kick;
        } else {
          // Fase de anticipación (0..0.18) -> Lunge explosivo hacia adelante (0.18..1.0)
          const curve = lp < 0.18 ? -(lp / 0.18) * 0.35 : Math.sin(((lp - 0.18) / 0.82) * Math.PI);
          const amp = f.lungeStyle === 'finisher' ? 24 : 15;
          offsetX += (f.facing || 1) * amp * curve;
          if (f.lungeStyle === 'uppercut') {
            offsetY -= 12 * Math.max(0, curve);
            bodyTilt -= (f.facing || 1) * 0.26 * curve;
            squashY *= 1 + 0.12 * Math.max(0, curve);
          } else if (f.lungeStyle === 'meteor') {
            offsetY += 10 * Math.max(0, curve);
            bodyTilt += (f.facing || 1) * 0.32 * curve;
          } else if (f.lungeStyle === 'cross') {
            offsetY -= 7 * Math.max(0, curve);
            bodyTilt -= (f.facing || 1) * 0.18 * curve;
            squashY *= 1 + 0.08 * Math.max(0, curve);
          } else if (f.lungeStyle === 'flurry') {
            offsetY -= 5 * Math.max(0, curve);
            squashX *= 1 + 0.14 * Math.max(0, curve);
          } else {
            bodyTilt += (f.facing || 1) * (f.lungeStyle === 'finisher' ? 0.22 : 0.13) * curve;
            squashX *= 1 + 0.1 * Math.max(0, curve);
          }
        }
      }

      if (f.hitstunTimer > 0 && !f.isFainted) {
        offsetX += Math.sin(nowT * 75 + idx) * 4.5;
        bodyTilt -= (f.facing || 1) * 0.18;
      }

      const dw = drawSize * squashX;
      const dh = drawSize * squashY;
      const bodyCy = footPt.y + offsetY - dh * 0.36;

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

      // 1a-ter. AURA DE MEGA EVOLUCIÓN / PRIMIGENIA O NUBES CARMESÍ DE DINAMAX / GIGAMAX
      if (f.transformedMode && !f.isFainted) {
        ctx.save();
        if (f.transformedMode === 'mega' || f.transformedMode === 'primal') {
          ctx.globalCompositeOperation = 'lighter';
          const hueShift = (nowT * 140) % 360;
          const ringCol1 = f.transformedMode === 'primal' ? '#f97316' : `hsla(${hueShift}, 95%, 68%, 0.85)`;
          const ringCol2 = f.transformedMode === 'primal' ? '#38bdf8' : `hsla(${(hueShift + 120) % 360}, 95%, 68%, 0.75)`;
          ctx.strokeStyle = ringCol1;
          ctx.lineWidth = 2.6;
          ctx.beginPath();
          ctx.ellipse(footPt.x, bodyCy, dw * 0.42, dh * 0.44, Math.sin(nowT * 3) * 0.3, 0, Math.PI * 2);
          ctx.stroke();
          ctx.strokeStyle = ringCol2;
          ctx.beginPath();
          ctx.ellipse(footPt.x, bodyCy, dw * 0.32, dh * 0.46, -Math.sin(nowT * 3) * 0.35, 0, Math.PI * 2);
          ctx.stroke();
        } else if (f.transformedMode === 'gigamax' || f.transformedMode === 'dynamax') {
          // 3 Nubes Dinamax carmesí orbitando sobre la cabeza del Pokémon gigante
          const cloudBaseY = footPt.y - dh * 0.94;
          ctx.globalCompositeOperation = 'lighter';
          const dAura = ctx.createRadialGradient(footPt.x, bodyCy, 10, footPt.x, bodyCy, dw * 0.62);
          dAura.addColorStop(0, 'rgba(244, 63, 94, 0.36)');
          dAura.addColorStop(1, 'rgba(159, 18, 57, 0)');
          ctx.fillStyle = dAura;
          ctx.beginPath();
          ctx.arc(footPt.x, bodyCy, dw * 0.62, 0, Math.PI * 2);
          ctx.fill();
          ctx.globalCompositeOperation = 'source-over';

          for (let c = 0; c < 3; c++) {
            const ca = nowT * 2.8 + (c * Math.PI * 2) / 3;
            const cx = footPt.x + Math.cos(ca) * (dw * 0.28);
            const cy = cloudBaseY + Math.sin(ca) * 5;
            ctx.fillStyle = 'rgba(225, 29, 72, 0.9)';
            ctx.strokeStyle = '#fda4af';
            ctx.lineWidth = 1.6;
            ctx.beginPath();
            ctx.ellipse(cx, cy, 13, 5.5, 0, 0, Math.PI * 2);
            ctx.fill();
            ctx.stroke();
          }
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

      // 1d-pre. Estelas de movimiento (Afterimages) en dashes, saltos mortales y golpes fuertes
      if (Array.isArray(f.afterimages) && f.afterimages.length > 0) {
        for (const ai of f.afterimages) {
          const aiFrame = node.animator.getFrameRect(ai.anim, ai.animTime) || frame;
          const aiPt = this.projectToScreen(ai.x, ai.y, zOff, width, height);
          const aiAlpha = (ai.life / ai.maxLife) * 0.38;
          ctx.save();
          ctx.imageSmoothingEnabled = false;
          ctx.globalAlpha = aiAlpha;
          ctx.translate(aiPt.x, aiPt.y + drawSize * aiFrame.anchorYRatio);
          ctx.scale(ai.facing, 1);
          ctx.drawImage(aiFrame.image, aiFrame.sx, aiFrame.sy, aiFrame.sw, aiFrame.sh, -drawSize / 2, -drawSize, drawSize, drawSize);
          ctx.globalCompositeOperation = 'lighter';
          ctx.globalAlpha = aiAlpha * 0.65;
          ctx.drawImage(aiFrame.image, aiFrame.sx, aiFrame.sy, aiFrame.sw, aiFrame.sh, -drawSize / 2, -drawSize, drawSize, drawSize);
          ctx.restore();
        }
      }

      // 1d. Sprite Pixel-Art GBA con rotación dinámica, salto mortal aéreo y Squash & Stretch
      ctx.save();
      ctx.imageSmoothingEnabled = false;
      const anchorY = footPt.y + offsetY + dh * frame.anchorYRatio;
      const pivotOffsetY = dh * 0.44;
      ctx.translate(footPt.x + offsetX, anchorY - pivotOffsetY);

      if (f.airFlipTimer > 0) {
        const flipProg = 1 - f.airFlipTimer / 0.34;
        ctx.rotate((f.airFlipDir || f.facing || 1) * flipProg * Math.PI * 2);
      } else if (bodyTilt !== 0) {
        ctx.rotate(bodyTilt);
      }

      const spinScaleX =
        f.comboSpinTimer > 0 ? Math.cos((1 - f.comboSpinTimer / 0.24) * Math.PI * 2) : 1;
      ctx.scale(f.facing * (Math.abs(spinScaleX) < 0.22 ? Math.sign(spinScaleX || 1) * 0.22 : spinScaleX), 1);

      if (f.isFainted || f.reviveDownTimer > 0) {
        ctx.globalAlpha = 0.72;
      } else if (f.invulnTimer > 0 && Math.floor(f.actionAnimTime * 26) % 2 === 0) {
        ctx.globalAlpha = 0.55;
      }

      if (f.altSkinMeta?.filter) {
        ctx.filter = f.altSkinMeta.filter;
      }
      ctx.drawImage(frame.image, frame.sx, frame.sy, frame.sw, frame.sh, -dw / 2, -dh + pivotOffsetY, dw, dh);
      ctx.filter = 'none';

      const flashIntensity = Math.max(
        f.hitFlash,
        (f.poiseFlash || 0) * 0.65,
        f.reviveGlowTimer > 0 ? f.reviveGlowTimer * 1.15 : 0
      );
      if (flashIntensity > 0.14) {
        ctx.globalAlpha = Math.min(0.88, flashIntensity * 0.85);
        ctx.globalCompositeOperation = 'lighter';
        ctx.drawImage(frame.image, frame.sx, frame.sy, frame.sw, frame.sh, -dw / 2, -dh + pivotOffsetY, dw, dh);
      }
      ctx.restore();

      // 1d-post. Efecto visual de Parálisis / Enredaderas / Prisión Astral cuando el rival está inmovilizado
      if (f.paralyzeTimer > 0 && !f.isFainted) {
        ctx.save();
        if (f.paralyzeStyle === 'vines') {
          for (let v = 0; v < 3; v++) {
            const vy = bodyCy - dh * 0.22 + v * (dh * 0.2);
            ctx.strokeStyle = v % 2 === 0 ? '#15803d' : '#22c55e';
            ctx.lineWidth = 4.2;
            ctx.beginPath();
            ctx.ellipse(footPt.x, vy, dw * 0.34, 8, (v - 1) * 0.18, 0, Math.PI * 2);
            ctx.stroke();

            const lx = footPt.x + (v % 2 === 0 ? 1 : -1) * dw * 0.3;
            ctx.fillStyle = '#4ade80';
            ctx.beginPath();
            ctx.ellipse(lx, vy - 3, 7, 3.5, v * 0.7, 0, Math.PI * 2);
            ctx.fill();
          }
        } else if (f.paralyzeStyle === 'electric') {
          ctx.strokeStyle = '#fde047';
          ctx.lineWidth = 2.6;
          for (let b = 0; b < 3; b++) {
            const ay = bodyCy - dh * 0.2 + b * 14;
            ctx.beginPath();
            ctx.moveTo(footPt.x - dw * 0.32, ay);
            ctx.lineTo(footPt.x - dw * 0.1, ay + Math.sin(nowT * 45 + b) * 8);
            ctx.lineTo(footPt.x + dw * 0.12, ay - Math.cos(nowT * 45 + b) * 8);
            ctx.lineTo(footPt.x + dw * 0.32, ay);
            ctx.stroke();
          }
        } else {
          ctx.strokeStyle = '#e879f9';
          ctx.lineWidth = 3;
          ctx.beginPath();
          ctx.ellipse(footPt.x, bodyCy, dw * 0.38, dh * 0.36, nowT * 4, 0, Math.PI * 2);
          ctx.stroke();
        }
        ctx.restore();
      }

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

    // 2b. Nubes de polvo de anime en saltos, aterrizajes, carreras y dashes + Anillos de Doble Salto + Muzzle Flashes
    for (const dp of this.dustPuffs2D) {
      const pt = this.projectToScreen(dp.x, dp.y, 0.12, width, height);
      const ratio = Math.max(0, dp.life / dp.maxLife);
      ctx.save();
      ctx.globalAlpha = ratio * 0.62;
      const g = ctx.createRadialGradient(pt.x, pt.y - 3, 1, pt.x, pt.y, dp.r);
      g.addColorStop(0, 'rgba(248, 250, 252, 0.92)');
      g.addColorStop(0.55, 'rgba(203, 213, 225, 0.55)');
      g.addColorStop(1, 'rgba(148, 163, 184, 0)');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.ellipse(pt.x, pt.y, dp.r * 1.25, dp.r * 0.78, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    for (const ar of this.airRings2D) {
      const pt = this.projectToScreen(ar.x, ar.y, 0.15, width, height);
      const ratio = Math.max(0, ar.life / ar.maxLife);
      const prog = 1 - ratio;
      const rx = 18 + prog * 44;
      const ry = 6 + prog * 14;
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      ctx.globalAlpha = ratio * 0.92;
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 3.2 * ratio;
      ctx.beginPath();
      ctx.ellipse(pt.x, pt.y, rx, ry, 0, 0, Math.PI * 2);
      ctx.stroke();

      ctx.strokeStyle = ar.color || '#38bdf8';
      ctx.lineWidth = 6 * ratio;
      ctx.beginPath();
      ctx.ellipse(pt.x, pt.y + 3, rx * 0.78, ry * 0.75, 0, 0, Math.PI * 2);
      ctx.stroke();

      for (let k = 0; k < 6; k++) {
        const ang = (k / 6) * Math.PI * 2 + prog * 4.2;
        ctx.fillStyle = k % 2 === 0 ? '#ffffff' : ar.color;
        ctx.beginPath();
        ctx.arc(pt.x + Math.cos(ang) * rx, pt.y + Math.sin(ang) * ry, 2.8 * ratio, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    }

    for (const mf of this.muzzleFlashes2D) {
      const pt = this.projectToScreen(mf.x, mf.y, 0.2, width, height);
      const ratio = Math.max(0, mf.life / mf.maxLife);
      const prog = 1 - ratio;
      const s = mf.scale || 1;
      ctx.save();
      ctx.translate(pt.x, pt.y);
      ctx.globalCompositeOperation = 'lighter';
      ctx.globalAlpha = ratio;

      // Anillo elíptico de onda de choque frente al disparo
      ctx.save();
      ctx.scale(mf.dir, 1);
      ctx.strokeStyle = mf.color;
      ctx.lineWidth = 4 * ratio;
      ctx.beginPath();
      ctx.ellipse(6 + prog * 14, 0, (7 + prog * 8) * s, (18 + prog * 20) * s, 0, 0, Math.PI * 2);
      ctx.stroke();

      // Destello estrella direccional de anime
      for (let i = 0; i < 6; i++) {
        const ang = ((i - 2.5) / 5) * 1.15;
        const len = (i === 2 || i === 3 ? 38 : 24) * s * (0.5 + prog * 0.7);
        ctx.strokeStyle = i % 2 === 0 ? '#ffffff' : mf.color;
        ctx.lineWidth = (i === 2 || i === 3 ? 4.2 : 2.6) * ratio;
        ctx.beginPath();
        ctx.moveTo(0, 0);
        ctx.lineTo(Math.cos(ang) * len, Math.sin(ang) * len);
        ctx.stroke();
      }
      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.arc(0, 0, 10 * s * ratio, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
      ctx.restore();
    }

    // 2c. Látigos / Enredaderas vivas extendidas (Habilidad Característica de Bulbasaur / Venusaur / Sceptile)
    for (const vl of this.vineLashes2D) {
      const p1 = this.projectToScreen(vl.x1, vl.y1, 0.2, width, height);
      const p2 = this.projectToScreen(vl.x2, vl.y2, 0.2, width, height);
      const ratio = Math.max(0, vl.life / vl.maxLife);
      const reach = Math.min(1, (1 - ratio) * 4.2);
      const ex = p1.x + (p2.x - p1.x) * reach;
      const ey = p1.y + (p2.y - p1.y) * reach;

      ctx.save();
      ctx.globalAlpha = Math.min(1, ratio * 1.5);
      for (const strand of [-1, 1]) {
        ctx.strokeStyle = strand > 0 ? '#22c55e' : '#15803d';
        ctx.lineWidth = strand > 0 ? 5.5 : 4;
        ctx.lineCap = 'round';
        ctx.beginPath();
        for (let s = 0; s <= 16; s++) {
          const f = s / 16;
          const vx = p1.x + (ex - p1.x) * f;
          const vy = p1.y + (ey - p1.y) * f + Math.sin(f * 10 + nowT * 26) * 11 * strand * Math.sin(f * Math.PI);
          if (s === 0) ctx.moveTo(vx, vy);
          else ctx.lineTo(vx, vy);
        }
        ctx.stroke();
      }
      ctx.fillStyle = '#86efac';
      for (let l = 1; l <= 5; l++) {
        const f = l / 6;
        const lx = p1.x + (ex - p1.x) * f;
        const ly = p1.y + (ey - p1.y) * f + Math.sin(f * 10 + nowT * 26) * 8;
        ctx.beginPath();
        ctx.ellipse(lx, ly, 7, 3.5, f * 2, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    }

    // 3. Cortes melee estilo Anime: medias lunas afiladas multicapa + ondas de viento + chispas elementales
    const drawCrescentBlade = (rad, thickness, sweep, fillCol, alphaVal) => {
      const tipX = Math.cos(sweep) * rad;
      const tipY = Math.sin(sweep) * rad;
      ctx.globalAlpha = alphaVal;
      ctx.fillStyle = fillCol;
      ctx.beginPath();
      ctx.moveTo(tipX, -tipY);
      ctx.quadraticCurveTo(rad + thickness, 0, tipX, tipY);
      ctx.quadraticCurveTo(rad - thickness * 0.35, 0, tipX, -tipY);
      ctx.closePath();
      ctx.fill();
    };

    for (const sl of this.slashes2D) {
      const pt = this.projectToScreen(sl.x, sl.y, 0.15, width, height);
      const alpha = Math.max(0, sl.life / sl.maxLife);
      const prog = 1 - alpha;
      const r = sl.radius * (0.94 + prog * 0.28);

      ctx.save();
      ctx.translate(pt.x, pt.y);
      ctx.scale(sl.dir, 1);
      ctx.rotate(sl.tilt + prog * 0.16);
      ctx.globalCompositeOperation = 'lighter';

      // Hoja de media luna afilada en 3 capas (halo elemental, filo intenso y núcleo blanco incandescente)
      drawCrescentBlade(r, 24 * alpha, Math.PI * 0.52, hexToRgba(sl.color, 0.48), alpha);
      drawCrescentBlade(r * 1.02, 14 * alpha, Math.PI * 0.48, sl.color, alpha);
      drawCrescentBlade(r * 1.03, 6.5 * alpha, Math.PI * 0.4, '#ffffff', alpha);

      // Segundo tajo en tijera (Golpe 3 Giro Doble) o Triple Tajo Dorado en Remate (Golpe 4 Finisher / Cargado)
      if (sl.isDoubleSlash) {
        ctx.save();
        ctx.rotate(0.82);
        drawCrescentBlade(r * 0.96, 12 * alpha, Math.PI * 0.46, sl.color, alpha * 0.92);
        drawCrescentBlade(r * 0.97, 5 * alpha, Math.PI * 0.38, '#ffffff', alpha * 0.95);
        ctx.restore();
      } else if (sl.isFinisher || sl.isCharged) {
        for (const rotAng of [-0.72, 0.72]) {
          ctx.save();
          ctx.rotate(rotAng);
          drawCrescentBlade(r * 0.95, 14 * alpha, Math.PI * 0.48, '#fde047', alpha * 0.9);
          drawCrescentBlade(r * 0.96, 5.5 * alpha, Math.PI * 0.4, '#ffffff', alpha * 0.96);
          ctx.restore();
        }
      }

      // Líneas de velocidad cortantes acompañando el golpe
      for (let w = -1; w <= 1; w++) {
        ctx.strokeStyle = w === 0 ? '#ffffff' : sl.color;
        ctx.globalAlpha = alpha * 0.78;
        ctx.lineWidth = (w === 0 ? 3 : 2) * alpha;
        ctx.beginPath();
        ctx.moveTo(r * 0.25, w * 14);
        ctx.lineTo(r * (1.18 + prog * 0.25), w * 18);
        ctx.stroke();
      }

      // Chispas elementales desprendiéndose a lo largo del arco del golpe
      for (let m = 0; m < 5; m++) {
        const ang = ((m / 4) - 0.5) * Math.PI * 0.82;
        const dist = r * (0.95 + prog * 0.26) + (m % 2) * 6;
        ctx.globalAlpha = alpha * 0.92;
        this.drawElementalMote(
          ctx,
          sl.elemType || 'normal',
          Math.cos(ang) * dist,
          Math.sin(ang) * dist,
          5.5 * alpha + 2,
          m % 2 === 0 ? '#fde047' : sl.color,
          ang + prog * 3
        );
      }
      ctx.restore();
    }

    // 3b. Destellos de impacto estilo Anime (escudo hexagonal de tolerancia 1..3 vs estrella explosiva de ruptura)
    for (const sp of this.hitSparks2D) {
      const pt = this.projectToScreen(sp.x, sp.y, 0.2, width, height);
      const ratio = Math.max(0, sp.life / sp.maxLife);
      const prog = 1 - ratio;

      ctx.save();
      ctx.translate(pt.x, pt.y);
      if (!sp.isBreak) {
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

        for (let p = 0; p < 3; p++) {
          ctx.fillStyle = p < sp.poiseHits ? '#fde047' : 'rgba(148, 163, 184, 0.35)';
          ctx.globalAlpha = ratio;
          ctx.beginPath();
          ctx.arc((p - 1) * 9, -rad - 7, 3, 0, Math.PI * 2);
          ctx.fill();
        }
      } else {
        ctx.globalCompositeOperation = 'lighter';
        ctx.globalAlpha = ratio;

        // Anillo de choque expansivo instantáneo
        const ringR = 14 + prog * 48;
        ctx.strokeStyle = sp.color;
        ctx.lineWidth = 4.5 * ratio;
        ctx.beginPath();
        ctx.arc(0, 0, ringR, 0, Math.PI * 2);
        ctx.stroke();

        // 4 puntas de cruz anime afiladas
        for (let c = 0; c < 4; c++) {
          const ca = (c * Math.PI) / 2 + sp.seed * 0.35 + 0.35;
          const spikeLen = (38 + prog * 28) * (c % 2 === 0 ? 1.15 : 0.85);
          ctx.save();
          ctx.rotate(ca);
          ctx.fillStyle = c % 2 === 0 ? '#ffffff' : '#fde047';
          ctx.beginPath();
          ctx.moveTo(0, -4.5 * ratio);
          ctx.lineTo(spikeLen, 0);
          ctx.lineTo(0, 4.5 * ratio);
          ctx.closePath();
          ctx.fill();
          ctx.restore();
        }

        // 8 rayos direccionales de energía
        for (let k = 0; k < 8; k++) {
          const baseAng = (k / 8) * Math.PI * 2 + sp.seed;
          const biasX = Math.cos(baseAng) + sp.dir * 0.5;
          const biasY = Math.sin(baseAng);
          const len = (26 + (k % 2) * 20) * (0.45 + prog * 0.9);
          ctx.strokeStyle = k % 2 === 0 ? '#ffffff' : sp.color;
          ctx.lineWidth = (k % 2 === 0 ? 3.8 : 2.6) * ratio;
          ctx.beginPath();
          ctx.moveTo(biasX * 6, biasY * 6);
          ctx.lineTo(biasX * len, biasY * len);
          ctx.stroke();
        }
        ctx.fillStyle = '#ffffff';
        ctx.beginPath();
        ctx.arc(0, 0, 14 * ratio, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    }

    // 3c. Proyectiles elementales animados multicapa + doble estela helicoidal
    for (const p of projectiles) {
      const pt = this.projectToScreen(p.x, p.y, 0.18, width, height);
      const dir = p.vx >= 0 ? 1 : -1;
      const r = Math.max(13, (p.radius || 16) * 1.04);

      // Estela luminosa doble (núcleo + cinta energética helicoidal)
      if (Array.isArray(p.trail) && p.trail.length > 1) {
        ctx.save();
        ctx.globalCompositeOperation = 'lighter';
        for (let i = 0; i < p.trail.length - 1; i++) {
          const t0 = this.projectToScreen(p.trail[i].x, p.trail[i].y, 0.18, width, height);
          const t1 = this.projectToScreen(p.trail[i + 1].x, p.trail[i + 1].y, 0.18, width, height);
          const frac = (i + 1) / p.trail.length;
          ctx.strokeStyle = hexToRgba(p.color || '#38bdf8', frac * 0.62);
          ctx.lineWidth = Math.max(2.5, r * 1.05 * frac);
          ctx.lineCap = 'round';
          ctx.beginPath();
          ctx.moveTo(t0.x, t0.y);
          ctx.lineTo(t1.x, t1.y);
          ctx.stroke();

          ctx.strokeStyle = hexToRgba('#ffffff', frac * 0.5);
          ctx.lineWidth = Math.max(1.2, r * 0.36 * frac);
          const wave0 = Math.sin(nowT * 24 + i * 0.9) * 5 * frac;
          const wave1 = Math.sin(nowT * 24 + (i + 1) * 0.9) * 5 * frac;
          ctx.beginPath();
          ctx.moveTo(t0.x, t0.y + wave0);
          ctx.lineTo(t1.x, t1.y + wave1);
          ctx.stroke();
        }
        ctx.restore();
      }

      ctx.save();
      ctx.translate(pt.x, pt.y);

      const glow = ctx.createRadialGradient(0, 0, r * 0.15, 0, 0, r * (p.isUltimateShot ? 2.6 : 2.05));
      glow.addColorStop(0, hexToRgba('#ffffff', p.isUltimateShot ? 0.9 : 0.65));
      glow.addColorStop(0.45, hexToRgba(p.isUltimateShot ? '#fde047' : p.color || '#38bdf8', 0.65));
      glow.addColorStop(1, hexToRgba(p.color || '#38bdf8', 0));
      ctx.fillStyle = glow;
      ctx.beginPath();
      ctx.arc(0, 0, r * (p.isUltimateShot ? 2.6 : 2.05), 0, Math.PI * 2);
      ctx.fill();

      if (p.isUltimateShot) {
        ctx.save();
        ctx.rotate(nowT * 15 * dir);
        ctx.strokeStyle = '#fde047';
        ctx.lineWidth = 3;
        ctx.setLineDash([9, 5]);
        ctx.beginPath();
        ctx.arc(0, 0, r * 1.45, 0, Math.PI * 2);
        ctx.stroke();
        ctx.restore();
      }

      if (p.kind === 'fist') {
        // 👊 PUÑO MARCIAL GRÁFICO: pulgar + 4 nudillos definidos + ondas de impacto sónicas
        ctx.scale(dir, 1);
        for (let m = 0; m < 2; m++) {
          ctx.strokeStyle = m === 0 ? '#ffffff' : 'rgba(254, 240, 138, 0.88)';
          ctx.lineWidth = 3 - m;
          ctx.beginPath();
          ctx.ellipse(-r * 0.45 - m * 8, 0, r * 0.34, r * (1.05 + m * 0.22), 0, 0, Math.PI * 2);
          ctx.stroke();
        }
        // Brazalete energético
        ctx.fillStyle = '#991b1b';
        ctx.fillRect(-r * 1.15, -r * 0.48, r * 0.45, r * 0.96);
        // Dorso del puño
        ctx.fillStyle = p.color || '#ef4444';
        ctx.strokeStyle = '#fef08a';
        ctx.lineWidth = 2.4;
        ctx.beginPath();
        ctx.roundRect(-r * 0.78, -r * 0.74, r * 1.45, r * 1.48, 8);
        ctx.fill();
        ctx.stroke();
        // 4 nudillos frontales redondeados + pulgar cruzado
        ctx.fillStyle = '#fde68a';
        for (let k = 0; k < 4; k++) {
          const ky = -r * 0.54 + k * (r * 0.36);
          ctx.beginPath();
          ctx.roundRect(r * 0.38, ky - r * 0.16, r * 0.48, r * 0.32, 4);
          ctx.fill();
          ctx.stroke();
        }
        ctx.fillStyle = '#fb923c';
        ctx.beginPath();
        ctx.roundRect(-r * 0.15, r * 0.36, r * 0.65, r * 0.34, 5);
        ctx.fill();
        ctx.stroke();
      } else if (p.kind === 'rock') {
        // 🪨 PEÑASCO DE ROCA / TIERRA 3D FACETADO: caras sombreadas, grietas y guijarros orbitando
        ctx.save();
        ctx.rotate(nowT * 8 * dir);
        // Base rocosa oscura
        ctx.fillStyle = '#57361a';
        ctx.strokeStyle = '#291809';
        ctx.lineWidth = 2.6;
        const pts = [
          [-r * 1.05, -r * 0.35],
          [-r * 0.45, -r * 1.08],
          [r * 0.42, -r * 0.98],
          [r * 1.12, -r * 0.32],
          [r * 0.96, r * 0.58],
          [r * 0.25, r * 1.06],
          [-r * 0.65, r * 0.88],
          [-r * 1.12, r * 0.28],
        ];
        ctx.beginPath();
        pts.forEach(([px, py], i) => (i === 0 ? ctx.moveTo(px, py) : ctx.lineTo(px, py)));
        ctx.closePath();
        ctx.fill();
        ctx.stroke();

        // Faceta media cálida ocre
        ctx.fillStyle = '#b45309';
        ctx.beginPath();
        ctx.moveTo(-r * 0.85, -r * 0.25);
        ctx.lineTo(-r * 0.35, -r * 0.88);
        ctx.lineTo(r * 0.88, -r * 0.24);
        ctx.lineTo(r * 0.35, r * 0.45);
        ctx.lineTo(-r * 0.55, r * 0.32);
        ctx.closePath();
        ctx.fill();

        // Cresta iluminada superior arenisca
        ctx.fillStyle = '#fbbf24';
        ctx.beginPath();
        ctx.moveTo(-r * 0.35, -r * 0.88);
        ctx.lineTo(r * 0.38, -r * 0.82);
        ctx.lineTo(r * 0.72, -r * 0.22);
        ctx.lineTo(0, -r * 0.18);
        ctx.closePath();
        ctx.fill();

        // Grieta de fractura en la piedra
        ctx.strokeStyle = '#1c1008';
        ctx.lineWidth = 2.2;
        ctx.beginPath();
        ctx.moveTo(-r * 0.4, -r * 0.2);
        ctx.lineTo(0, r * 0.12);
        ctx.lineTo(r * 0.45, -r * 0.05);
        ctx.moveTo(0, r * 0.12);
        ctx.lineTo(-r * 0.15, r * 0.55);
        ctx.stroke();
        ctx.restore();

        // 3 escombros/guijarros pequeños girando alrededor
        for (let g = 0; g < 3; g++) {
          const ga = nowT * 11 + (g * Math.PI * 2) / 3;
          ctx.fillStyle = g === 0 ? '#fbbf24' : '#92400e';
          ctx.beginPath();
          ctx.rect(Math.cos(ga) * r * 1.32 - 3, Math.sin(ga) * r * 1.05 - 3, 6, 5);
          ctx.fill();
        }
      } else if (p.kind === 'ice') {
        // ❄️ LANZA GLACIAL Y CRISTAL DE HIELO DE 6 PUNTAS
        ctx.scale(dir, 1);
        // Lanza de hielo translúcida
        ctx.fillStyle = 'rgba(103, 232, 249, 0.88)';
        ctx.strokeStyle = '#ffffff';
        ctx.lineWidth = 2.4;
        ctx.beginPath();
        ctx.moveTo(r * 1.55, 0);
        ctx.lineTo(r * 0.15, -r * 0.68);
        ctx.lineTo(-r * 1.35, -r * 0.28);
        ctx.lineTo(-r * 0.85, 0);
        ctx.lineTo(-r * 1.35, r * 0.28);
        ctx.lineTo(r * 0.15, r * 0.68);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();

        // Brillo especular central
        ctx.fillStyle = '#ffffff';
        ctx.beginPath();
        ctx.moveTo(r * 1.3, 0);
        ctx.lineTo(0, -r * 0.25);
        ctx.lineTo(-r * 0.6, 0);
        ctx.lineTo(0, r * 0.25);
        ctx.closePath();
        ctx.fill();

        // Copo cristalino giratorio en la cola
        ctx.save();
        ctx.translate(-r * 0.4, 0);
        ctx.rotate(nowT * 8);
        ctx.strokeStyle = '#e0f2fe';
        ctx.lineWidth = 2;
        for (let k = 0; k < 3; k++) {
          const a = (k * Math.PI) / 3;
          ctx.beginPath();
          ctx.moveTo(Math.cos(a) * -r * 0.72, Math.sin(a) * -r * 0.72);
          ctx.lineTo(Math.cos(a) * r * 0.72, Math.sin(a) * r * 0.72);
          ctx.stroke();
        }
        ctx.restore();
      } else if (p.kind === 'electric') {
        // ⚡ RELÁMPAGO RAMIFICADO REAL DE ALTO VOLTAJE (zigzag vivo con arcos secundarios)
        ctx.scale(dir, 1);
        const jA = Math.sin(nowT * 68) * r * 0.32;
        const jB = Math.cos(nowT * 58) * r * 0.34;
        const boltPts = [
          [-r * 1.85, jA * 0.4],
          [-r * 1.05, -r * 0.58 + jB * 0.5],
          [-r * 0.35, r * 0.38 - jA * 0.4],
          [r * 0.42, -r * 0.66 + jA * 0.5],
          [r * 0.95, r * 0.22 + jB * 0.3],
          [r * 1.75, 0],
        ];
        // Halo amarillo exterior del rayo
        ctx.lineCap = 'round';
        ctx.lineJoin = 'miter';
        ctx.strokeStyle = '#facc15';
        ctx.lineWidth = r * 0.68;
        ctx.beginPath();
        boltPts.forEach(([bx, by], i) => (i === 0 ? ctx.moveTo(bx, by) : ctx.lineTo(bx, by)));
        ctx.stroke();

        // Núcleo blanco puro incandescente del relámpago
        ctx.strokeStyle = '#ffffff';
        ctx.lineWidth = r * 0.28;
        ctx.stroke();

        // 3 Ramificaciones eléctricas laterales bifurcándose como un rayo real
        ctx.lineWidth = 2.4;
        ctx.strokeStyle = '#fef08a';
        [1, 2, 3].forEach((idx) => {
          const [ox, oy] = boltPts[idx];
          const side = idx % 2 === 0 ? 1 : -1;
          ctx.beginPath();
          ctx.moveTo(ox, oy);
          ctx.lineTo(ox + r * 0.45, oy + side * r * 0.65);
          ctx.lineTo(ox + r * 0.85, oy + side * r * 0.45);
          ctx.stroke();
        });
      } else if (p.kind === 'leaf' || (p.shuriken && p.color === '#22c55e')) {
        // 🌿 HOJA BOTÁNICA ASERRADA + ZARCILLOS DE LÁTIGO CEPA
        ctx.save();
        ctx.scale(dir, 1);
        ctx.strokeStyle = '#16a34a';
        ctx.lineWidth = 3;
        for (const s of [-1, 1]) {
          ctx.beginPath();
          ctx.moveTo(0, 0);
          ctx.quadraticCurveTo(-r * 0.9, s * (r * 0.65 + Math.sin(nowT * 24) * 5), -r * 1.75, -s * r * 0.25);
          ctx.stroke();
        }
        ctx.restore();

        ctx.rotate(nowT * 15 * dir);
        ctx.fillStyle = '#22c55e';
        ctx.strokeStyle = '#bbf7d0';
        ctx.lineWidth = 2.4;
        ctx.beginPath();
        ctx.moveTo(-r * 1.32, 0);
        ctx.quadraticCurveTo(-r * 0.3, -r * 0.95, r * 1.32, 0);
        ctx.quadraticCurveTo(-r * 0.3, r * 0.95, -r * 1.32, 0);
        ctx.fill();
        ctx.stroke();
        // Nervadura central y venas laterales de hoja real
        ctx.strokeStyle = '#dcfce7';
        ctx.lineWidth = 1.8;
        ctx.beginPath();
        ctx.moveTo(-r * 1.1, 0);
        ctx.lineTo(r * 1.1, 0);
        [-0.45, 0, 0.45].forEach((vx) => {
          ctx.moveTo(r * vx, 0);
          ctx.lineTo(r * (vx + 0.28), -r * 0.42);
          ctx.moveTo(r * vx, 0);
          ctx.lineTo(r * (vx + 0.28), r * 0.42);
        });
        ctx.stroke();
      } else if (p.kind === 'water') {
        // 💧 CHORRO / OLA DE AGUA REAL CON CRESTA DE ESPUMA Y BURBUJAS
        ctx.scale(dir, 1);
        const wGrad = ctx.createLinearGradient(-r * 1.6, 0, r * 1.3, 0);
        wGrad.addColorStop(0, 'rgba(2, 132, 199, 0.15)');
        wGrad.addColorStop(0.5, 'rgba(14, 165, 233, 0.92)');
        wGrad.addColorStop(1, '#e0f2fe');
        ctx.fillStyle = wGrad;
        ctx.beginPath();
        ctx.moveTo(r * 1.32, 0);
        ctx.quadraticCurveTo(r * 0.4, -r * 1.08, -r * 1.65, -r * 0.45);
        ctx.quadraticCurveTo(-r * 1.0, 0, -r * 1.65, r * 0.45);
        ctx.quadraticCurveTo(r * 0.4, r * 1.08, r * 1.32, 0);
        ctx.fill();

        // Cresta blanca espumosa frontal
        ctx.strokeStyle = '#ffffff';
        ctx.lineWidth = 3.2;
        ctx.beginPath();
        ctx.arc(r * 0.3, 0, r * 0.78, -Math.PI * 0.42, Math.PI * 0.42);
        ctx.stroke();

        // Burbujas y gotas de agua salpicando
        for (let b = 0; b < 4; b++) {
          const bx = -r * (0.2 + b * 0.34);
          const by = Math.sin(nowT * 22 + b * 1.8) * r * 0.42;
          ctx.strokeStyle = '#e0f2fe';
          ctx.lineWidth = 1.6;
          ctx.beginPath();
          ctx.arc(bx, by, r * (0.24 - b * 0.03), 0, Math.PI * 2);
          ctx.stroke();
        }
      } else if (p.kind === 'dragon') {
        // 🐉 COMETA / COLMILLO DRACÓNICO ENVUELTO EN LLAMAS AZULES Y VIOLETAS
        ctx.scale(dir, 1);
        ctx.fillStyle = '#4f46e5';
        ctx.beginPath();
        ctx.moveTo(r * 1.45, 0);
        ctx.quadraticCurveTo(0, -r * 1.25, -r * 1.8, -r * 0.55);
        ctx.lineTo(-r * 1.1, 0);
        ctx.lineTo(-r * 1.8, r * 0.55);
        ctx.quadraticCurveTo(0, r * 1.25, r * 1.45, 0);
        ctx.fill();

        ctx.fillStyle = '#38bdf8';
        ctx.beginPath();
        ctx.moveTo(r * 1.25, 0);
        ctx.lineTo(-r * 0.45, -r * 0.52);
        ctx.lineTo(-r * 0.1, 0);
        ctx.lineTo(-r * 0.45, r * 0.52);
        ctx.closePath();
        ctx.fill();
        ctx.fillStyle = '#ffffff';
        ctx.beginPath();
        ctx.arc(r * 0.45, -r * 0.15, r * 0.22, 0, Math.PI * 2);
        ctx.fill();
      } else if (p.kind === 'shuriken' || p.kind === 'steel') {
        ctx.save();
        ctx.rotate(-nowT * 12 * dir);
        ctx.strokeStyle = hexToRgba('#e0f2fe', 0.72);
        ctx.lineWidth = 2;
        ctx.setLineDash([7, 5]);
        ctx.beginPath();
        ctx.arc(0, 0, r * 1.18, 0, Math.PI * 2);
        ctx.stroke();
        ctx.restore();

        ctx.rotate(nowT * 22 * dir);
        ctx.fillStyle = p.color || '#94a3b8';
        ctx.strokeStyle = '#ffffff';
        ctx.lineWidth = 2.4;
        ctx.beginPath();
        for (let b = 0; b < 4; b++) {
          const a = (b * Math.PI) / 2;
          const aMid = a + Math.PI / 4;
          ctx.lineTo(Math.cos(a) * r * 1.35, Math.sin(a) * r * 1.35);
          ctx.lineTo(Math.cos(aMid) * r * 0.36, Math.sin(aMid) * r * 0.36);
        }
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = '#ffffff';
        ctx.beginPath();
        ctx.arc(0, 0, r * 0.24, 0, Math.PI * 2);
        ctx.fill();
      } else if (p.kind === 'psychic') {
        ctx.save();
        ctx.rotate(nowT * 7.5);
        ctx.strokeStyle = p.color || '#d946ef';
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.ellipse(0, 0, r * 1.25, r * 0.62, 0, 0, Math.PI * 2);
        ctx.stroke();
        ctx.restore();

        ctx.save();
        ctx.rotate(-nowT * 6.5);
        ctx.strokeStyle = '#fde047';
        ctx.lineWidth = 2.4;
        ctx.beginPath();
        ctx.ellipse(0, 0, r * 0.62, r * 1.25, 0, 0, Math.PI * 2);
        ctx.stroke();
        ctx.restore();

        ctx.fillStyle = '#ffffff';
        ctx.beginPath();
        ctx.arc(0, 0, r * (0.45 + Math.sin(nowT * 24) * 0.08), 0, Math.PI * 2);
        ctx.fill();
      } else if (p.kind === 'shadow' || p.kind === 'ghost') {
        // 👻 FUEGO FATUO / BOLA SOMBRA ESPECTRAL CON ESTELAS DE HUMO OSCURO Y OJOS ROJOS
        ctx.save();
        ctx.scale(dir, 1);
        for (let w = -1; w <= 1; w++) {
          ctx.fillStyle = 'rgba(88, 28, 135, 0.72)';
          ctx.beginPath();
          ctx.ellipse(
            -r * (0.85 + Math.abs(w) * 0.3),
            w * r * 0.38 + Math.sin(nowT * 28 + w) * 3,
            r * 0.65,
            r * 0.28,
            0,
            0,
            Math.PI * 2
          );
          ctx.fill();
        }
        ctx.restore();

        ctx.fillStyle = '#1e1b4b';
        ctx.strokeStyle = p.color || '#a855f7';
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.arc(0, 0, r * 0.92, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = '#f43f5e';
        ctx.beginPath();
        ctx.arc(-4.5, -2, 3, 0, Math.PI * 2);
        ctx.arc(4.5, -2, 3, 0, Math.PI * 2);
        ctx.fill();
      } else if (p.kind === 'fireball' || p.kind === 'fire') {
        // 🔥 LLAMARADA / FUEGO REAL: 3 capas de lenguas de fuego ondulantes + brasas y humo cálido
        ctx.scale(dir, 1);
        const f1 = Math.sin(nowT * 48) * r * 0.24;
        const f2 = Math.cos(nowT * 54) * r * 0.22;

        // Humo incandescente posterior
        ctx.fillStyle = 'rgba(124, 45, 18, 0.45)';
        ctx.beginPath();
        ctx.arc(-r * 1.45, f2 * 0.5, r * 0.55, 0, Math.PI * 2);
        ctx.fill();

        // Capa exterior carmesí-roja con lenguas de llama vivas
        ctx.fillStyle = '#dc2626';
        ctx.beginPath();
        ctx.moveTo(r * 1.38, 0);
        ctx.quadraticCurveTo(r * 0.35, -r * 1.25, -r * 1.2, -r * 0.82 + f1);
        ctx.lineTo(-r * 0.78, -r * 0.3);
        ctx.lineTo(-r * 1.95 - f2, -r * 0.12);
        ctx.lineTo(-r * 1.05, r * 0.18);
        ctx.lineTo(-r * 1.72 + f1, r * 0.72);
        ctx.quadraticCurveTo(r * 0.35, r * 1.25, r * 1.38, 0);
        ctx.fill();

        // Capa media naranja brillante
        ctx.fillStyle = '#f97316';
        ctx.beginPath();
        ctx.moveTo(r * 1.18, 0);
        ctx.quadraticCurveTo(r * 0.2, -r * 0.88, -r * 1.15 - f1 * 0.6, -r * 0.42);
        ctx.lineTo(-r * 0.7, 0);
        ctx.lineTo(-r * 1.25 + f2 * 0.6, r * 0.42);
        ctx.quadraticCurveTo(r * 0.2, r * 0.88, r * 1.18, 0);
        ctx.fill();

        // Núcleo amarillo-blanco ardiente + chispas de brasa
        ctx.fillStyle = '#fde047';
        ctx.beginPath();
        ctx.ellipse(r * 0.25, 0, r * 0.68, r * 0.48, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#ffffff';
        ctx.beginPath();
        ctx.arc(r * 0.42, 0, r * 0.28, 0, Math.PI * 2);
        ctx.fill();

        for (let e = 0; e < 3; e++) {
          const ex = -r * (0.9 + ((nowT * 4 + e * 0.33) % 1) * 1.1);
          const ey = Math.sin(nowT * 30 + e * 2.2) * r * 0.55;
          ctx.fillStyle = '#fef08a';
          ctx.beginPath();
          ctx.arc(ex, ey, 2.6, 0, Math.PI * 2);
          ctx.fill();
        }
      } else {
        // 💧/✨ Esfera Aural / Agua a presión con remolinos claros
        ctx.fillStyle = hexToRgba(p.color || '#38bdf8', 0.88);
        ctx.strokeStyle = '#ffffff';
        ctx.lineWidth = 2.4;
        ctx.beginPath();
        ctx.arc(0, 0, r * 0.88, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();

        ctx.rotate(nowT * 14 * dir);
        ctx.strokeStyle = '#e0f2fe';
        ctx.lineWidth = 2.2;
        for (let c = 0; c < 2; c++) {
          ctx.beginPath();
          ctx.arc(0, 0, r * 0.55, c * Math.PI, c * Math.PI + 1.35);
          ctx.stroke();
        }
        ctx.fillStyle = '#ffffff';
        ctx.beginPath();
        ctx.arc(0, 0, r * 0.28, 0, Math.PI * 2);
        ctx.fill();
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

    // 5. Números de daño compactos y discretos (sin invadir la pelea)
    for (const ft of this.floatingTexts) {
      const pt = this.projectToScreen(ft.x, ft.y, 0.25, width, height);
      const alpha = Math.min(0.92, (ft.life / ft.maxLife) * 1.45);
      ctx.save();
      ctx.globalAlpha = alpha;
      ctx.font = `800 ${Math.max(11, Math.round(16 * ft.scale))}px "Segoe UI", system-ui, sans-serif`;
      ctx.textAlign = 'center';
      ctx.lineWidth = 2.8;
      ctx.strokeStyle = 'rgba(5, 8, 17, 0.9)';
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

    if (cs.kind === 'transform' && cs.fighter) {
      // Cinemática en Primer Plano 3D para MEGA EVOLUCIÓN, PRIMIGENIA, GIGAMAX y DINAMAX
      const f = cs.fighter;
      const tKind = cs.transformKind || f.transformedMode || 'mega';
      const isColossal = tKind === 'gigamax' || tKind === 'dynamax';
      const zOff = ((f.slot % 3) - 1) * 0.08 + (f.team === 0 ? 0.03 : -0.03);
      const footPt = this.projectToScreen(f.x, f.y, zOff, width, height);
      const topPt = this.projectToScreen(f.x, f.y - f.height * 2.85 * (f.visualScaleMult || 1.2), zOff, width, height);
      const dh = Math.max(76, Math.abs(footPt.y - topPt.y));
      const cx = footPt.x;
      const cy = footPt.y - dh * 0.48;
      const env = prog < 0.14 ? prog / 0.14 : prog > 0.85 ? (1 - prog) / 0.15 : 1;

      const hdFormImg = this.getHdSprite(f.data, f.isShiny, cs.spec?.pokeApiId || f.transformSpec?.pokeApiId || null);

      ctx.save();
      const vigCol = isColossal ? '#e11d48' : '#ec4899';
      const vig = ctx.createRadialGradient(cx, cy, 40, cx, cy, 520);
      vig.addColorStop(0, 'rgba(0,0,0,0)');
      vig.addColorStop(0.5, hexToRgba(vigCol, 0.25 * env));
      vig.addColorStop(1, `rgba(4, 6, 18, ${0.7 * env})`);
      ctx.fillStyle = vig;
      ctx.fillRect(0, 0, width, height);

      if (hdFormImg && prog > 0.24) {
        ctx.save();
        ctx.globalAlpha = env * 0.34;
        const artS = 255 + prog * 35;
        ctx.drawImage(hdFormImg, cx - artS * 0.5, cy - artS * 0.55, artS, artS);
        ctx.restore();
      }

      ctx.globalCompositeOperation = 'lighter';
      if (!isColossal) {
        const cocoonAlpha = prog < 0.58 ? env : env * Math.max(0, 1 - (prog - 0.58) / 0.28);
        for (let r = 0; r < 10; r++) {
          const ang = (r / 10) * Math.PI * 2 + nowT * 4;
          const hue = tKind === 'primal' ? (r % 2 === 0 ? 18 : 200) : (r * 36 + nowT * 200) % 360;
          ctx.strokeStyle = `hsla(${hue}, 95%, 68%, ${0.75 * env})`;
          ctx.lineWidth = 5;
          ctx.beginPath();
          ctx.moveTo(cx, cy);
          ctx.lineTo(cx + Math.cos(ang) * (95 + prog * 180), cy + Math.sin(ang) * (95 + prog * 180));
          ctx.stroke();
        }
        if (cocoonAlpha > 0.05) {
          const cGrad = ctx.createRadialGradient(cx, cy, 8, cx, cy, dh * 0.72);
          cGrad.addColorStop(0, `rgba(255,255,255,${0.9 * cocoonAlpha})`);
          cGrad.addColorStop(0.5, `rgba(244,114,182,${0.65 * cocoonAlpha})`);
          cGrad.addColorStop(1, 'rgba(56,189,248,0)');
          ctx.fillStyle = cGrad;
          ctx.beginPath();
          ctx.arc(cx, cy, dh * 0.72, 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.save();
        ctx.translate(cx, cy - dh * 0.65);
        ctx.scale(0.9 + Math.sin(prog * Math.PI) * 0.35, 0.9 + Math.sin(prog * Math.PI) * 0.35);
        for (let s = -1; s <= 1; s += 2) {
          ctx.strokeStyle = s > 0 ? '#38bdf8' : '#f472b6';
          ctx.lineWidth = 4;
          ctx.beginPath();
          for (let y = -28; y <= 28; y += 4) {
            const x = Math.sin(y * 0.14 + nowT * 10) * 16 * s;
            if (y === -28) ctx.moveTo(x, y);
            else ctx.lineTo(x, y);
          }
          ctx.stroke();
        }
        ctx.restore();
      } else {
        const beamGrad = ctx.createLinearGradient(cx - 95, 0, cx + 95, 0);
        beamGrad.addColorStop(0, 'rgba(225, 29, 72, 0)');
        beamGrad.addColorStop(0.5, `rgba(244, 63, 94, ${0.72 * env})`);
        beamGrad.addColorStop(1, 'rgba(225, 29, 72, 0)');
        ctx.fillStyle = beamGrad;
        ctx.fillRect(cx - 95, 0, 190, footPt.y + 18);

        for (let c = 0; c < 3; c++) {
          const ca = nowT * 5 + (c * Math.PI * 2) / 3;
          const clX = cx + Math.cos(ca) * 58;
          const clY = cy - dh * 0.64 + Math.sin(ca) * 12;
          ctx.fillStyle = `rgba(244, 63, 94, ${0.9 * env})`;
          ctx.beginPath();
          ctx.ellipse(clX, clY, 26, 10, 0, 0, Math.PI * 2);
          ctx.fill();
        }
      }
      ctx.restore();

      const headerLabel =
        tKind === 'primal'
          ? '🌋 ¡REGRESIÓN PRIMIGENIA ACTIVADA!'
          : tKind === 'gigamax'
            ? '🌩️ ¡FORMA GIGAMAX ACTIVADA!'
            : tKind === 'dynamax'
              ? '🌩️ ¡FENÓMENO DINAMAX ACTIVADO!'
              : '🧬 ¡MEGA EVOLUCIÓN ACTIVADA!';

      ctx.save();
      ctx.globalAlpha = env;
      const boxW = 330;
      const boxH = 54;
      const bx = Math.max(20, Math.min(width - boxW - 20, cx - boxW * 0.5));
      const by = Math.min(height - 92, footPt.y + 14);
      ctx.fillStyle = 'rgba(5, 9, 20, 0.92)';
      ctx.strokeStyle = isColossal ? '#f43f5e' : '#fde047';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.roundRect(bx, by, boxW, boxH, 12);
      ctx.fill();
      ctx.stroke();

      ctx.textAlign = 'center';
      ctx.font = '900 12px "Segoe UI", system-ui, sans-serif';
      ctx.fillStyle = isColossal ? '#fda4af' : '#fde047';
      ctx.fillText(headerLabel, bx + boxW * 0.5, by + 18);

      ctx.font = 'italic 900 18px "Segoe UI", system-ui, sans-serif';
      ctx.fillStyle = '#ffffff';
      ctx.fillText(f.name.toUpperCase(), bx + boxW * 0.5, by + 41);
      ctx.restore();
      return;
    }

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
      const lineId = atk.data.lineId || atk.data.id;

      const fadeIn = Math.min(1, prog / 0.08);
      const fadeOut = prog > 0.88 ? Math.max(0, (1 - prog) / 0.12) : 1;
      const alpha = fadeIn * fadeOut;

      // Impact Frame auténtico de anime (50ms de inversión monocromática/dorada en el clímax exacto del impacto)
      const isImpactFrame = prog >= 0.725 && prog <= 0.768;

      ctx.save();

      if (isImpactFrame) {
        const impX = dir > 0 ? width * 0.73 : width * 0.27;
        const impY = height * 0.54;
        ctx.fillStyle = '#05070e';
        ctx.fillRect(0, 0, width, height);
        ctx.strokeStyle = '#ffffff';
        ctx.fillStyle = '#ffffff';
        for (let r = 0; r < 36; r++) {
          const ang = (r / 36) * Math.PI * 2;
          const inner = 35 + (r % 3) * 28;
          const outer = 980;
          ctx.lineWidth = r % 2 === 0 ? 11 : 4;
          ctx.strokeStyle = r % 4 === 0 ? '#fde047' : '#ffffff';
          ctx.beginPath();
          ctx.moveTo(impX + Math.cos(ang) * inner, impY + Math.sin(ang) * inner);
          ctx.lineTo(impX + Math.cos(ang) * outer, impY + Math.sin(ang) * outer);
          ctx.stroke();
        }
        ctx.fillStyle = '#ffffff';
        ctx.beginPath();
        ctx.arc(impX, impY, 128, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#05070e';
        ctx.beginPath();
        ctx.arc(impX, impY, 54, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
        return;
      }

      // 1. Atmósfera dramática que oscurece la arena conservando el estadio 3D en movimiento detrás
      const bgGrad = ctx.createRadialGradient(width * 0.5, height * 0.52, 90, width * 0.5, height * 0.52, width * 0.75);
      bgGrad.addColorStop(0, hexToRgba(col, 0.26 * alpha));
      bgGrad.addColorStop(0.55, `rgba(4, 8, 22, ${0.78 * alpha})`);
      bgGrad.addColorStop(1, `rgba(2, 4, 12, ${0.9 * alpha})`);
      ctx.fillStyle = bgGrad;
      ctx.fillRect(0, 0, width, height);

      // 2. Rayos radiales y líneas de velocidad hiper-dinámicas estilo Dragon Ball FighterZ
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      ctx.globalAlpha = alpha * 0.88;
      for (let i = 0; i < 32; i++) {
        const yLine = 62 + ((i * 19 + Math.floor(nowT * 520)) % (height - 135));
        const speedShift = ((nowT * 2400 + i * 167) % (width + 420)) - 210;
        const lx = dir > 0 ? speedShift : width - speedShift;
        const len = 150 + (i % 5) * 85;
        ctx.strokeStyle = i % 4 === 0 ? '#ffffff' : i % 2 === 0 ? '#fde047' : col;
        ctx.lineWidth = i % 5 === 0 ? 4.2 : 2.0;
        ctx.beginPath();
        ctx.moveTo(lx, yLine);
        ctx.lineTo(lx - dir * len, yLine - 5);
        ctx.stroke();
      }
      ctx.restore();

      const chargePhase = prog < 0.28;
      const chargeFrac = chargePhase ? prog / 0.28 : 1;
      const fireProg = chargePhase ? 0 : Math.min(1, (prog - 0.28) / 0.58);

      // 3. ACTO I (prog 0.00 -> 0.42): PANEL MANGA CUT-IN DIAGONAL CON ARTWORK HD EN ZOOM DINÁMICO
      if (prog < 0.44) {
        const cutEnv = prog < 0.09 ? prog / 0.09 : prog > 0.32 ? Math.max(0, (0.44 - prog) / 0.12) : 1;
        const hdAtkImg = this.getHdSprite(atk.data, Boolean(atk.isShiny));
        ctx.save();
        ctx.globalAlpha = alpha * cutEnv;
        ctx.beginPath();
        if (dir > 0) {
          ctx.moveTo(0, 56);
          ctx.lineTo(width * 0.62, 56);
          ctx.lineTo(width * 0.48, 305);
          ctx.lineTo(0, 335);
        } else {
          ctx.moveTo(width, 56);
          ctx.lineTo(width * 0.38, 56);
          ctx.lineTo(width * 0.52, 305);
          ctx.lineTo(width, 335);
        }
        ctx.closePath();
        ctx.save();
        ctx.clip();

        const pGrad = ctx.createLinearGradient(0, 56, width * 0.6, 330);
        pGrad.addColorStop(0, '#050816');
        pGrad.addColorStop(0.55, hexToRgba(col, 0.82));
        pGrad.addColorStop(1, '#fde047');
        ctx.fillStyle = pGrad;
        ctx.fillRect(0, 50, width, 300);

        // Ráfagas diagonales dentro del panel Cut-In
        ctx.strokeStyle = 'rgba(255, 255, 255, 0.45)';
        for (let s = 0; s < 14; s++) {
          ctx.lineWidth = s % 2 === 0 ? 4 : 1.8;
          ctx.beginPath();
          const sy = 65 + s * 20;
          ctx.moveTo(0, sy);
          ctx.lineTo(width, sy - 38);
          ctx.stroke();
        }

        const portX = dir > 0 ? width * (0.18 + cutEnv * 0.06) : width * (0.82 - cutEnv * 0.06);
        const portY = 205;
        if (hdAtkImg) {
          const pSize = 275 * (0.92 + prog * 0.35);
          ctx.save();
          ctx.translate(portX, portY);
          ctx.scale(-dir, 1);
          ctx.drawImage(hdAtkImg, -pSize / 2, -pSize / 2, pSize, pSize);
          ctx.globalCompositeOperation = 'lighter';
          ctx.globalAlpha = 0.32 * cutEnv;
          ctx.drawImage(hdAtkImg, -pSize / 2, -pSize / 2, pSize, pSize);
          ctx.restore();
        }
        ctx.restore();

        ctx.strokeStyle = '#fde047';
        ctx.lineWidth = 4.5;
        ctx.stroke();
        ctx.restore();
      }

      // 4. ACTO II: COREOGRAFÍA ANIMADA EN PRIMER PLANO CON EL SPRITE GBA MULTI-FRAME REAL
      const defBaseX = dir > 0 ? width * 0.74 : width * 0.26;
      const defRecoil = !chargePhase ? dir * (24 + Math.pow(fireProg, 1.5) * 44) : 0;
      const defX = defBaseX + defRecoil;
      const defFootY = height * 0.73 - (!chargePhase ? Math.sin(fireProg * Math.PI) * 24 : 0);
      const defTilt = !chargePhase ? dir * (0.14 + fireProg * 0.16) : 0;
      const defSize = 224;

      let atkX = dir > 0 ? width * 0.25 : width * 0.75;
      let atkFootY = height * 0.75;
      let atkTilt = 0;
      let atkFacing = dir;
      let atkAnimKey = chargePhase ? 'guard' : isMelee ? 'attack2' : 'shoot';
      const atkSize = 285;

      // Posiciones de asalto omnidireccional para Ultimates MELEE (7 golpes relámpago alrededor del rival)
      const rushOffsets = [
        { ox: -105, oy: 0, f: 1, tilt: 0.16, anim: 'attack1' },
        { ox: 105, oy: -38, f: -1, tilt: -0.22, anim: 'attack2' },
        { ox: -92, oy: -68, f: 1, tilt: 0.28, anim: 'attack1' },
        { ox: 98, oy: 8, f: -1, tilt: -0.18, anim: 'attack2' },
        { ox: -18, oy: -115, f: 1, tilt: 0.42, anim: 'attack2' },
        { ox: -115, oy: -16, f: 1, tilt: -0.25, anim: 'attack1' },
        { ox: -68, oy: -8, f: 1, tilt: 0.24, anim: 'attack2' },
      ];

      let activeRushIdx = 0;
      if (isMelee) {
        if (chargePhase) {
          atkX -= dir * 32 * chargeFrac;
          atkFootY += 8 * chargeFrac;
          atkTilt = -dir * 0.12 * chargeFrac;
        } else {
          activeRushIdx = Math.min(rushOffsets.length - 1, Math.floor(fireProg * rushOffsets.length));
          const ro = rushOffsets[activeRushIdx];
          const subProg = (fireProg * rushOffsets.length) % 1;
          atkX = defX + dir * ro.ox + dir * ro.f * subProg * 28;
          atkFootY = defFootY + ro.oy;
          atkFacing = dir * ro.f;
          atkTilt = atkFacing * ro.tilt;
          atkAnimKey = ro.anim;
        }
      } else {
        if (chargePhase) {
          atkX -= dir * 24 * chargeFrac;
          atkTilt = -dir * 0.08 * chargeFrac;
        } else {
          atkX += dir * (34 * Math.sin(fireProg * Math.PI) - Math.sin(nowT * 48) * 6);
          atkFootY -= 16 * Math.sin(fireProg * Math.PI);
          atkTilt = dir * 0.1 * Math.sin(fireProg * Math.PI);
        }
      }

      // Sello mágico elemental giratorio y aura bajo/alrededor del atacante
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      ctx.globalAlpha = alpha;
      const auraCx = atkX;
      const auraCy = atkFootY - atkSize * 0.42;
      const bigAura = ctx.createRadialGradient(auraCx, auraCy, 14, auraCx, auraCy, 210);
      bigAura.addColorStop(0, 'rgba(255, 255, 255, 0.86)');
      bigAura.addColorStop(0.38, hexToRgba(col, 0.72));
      bigAura.addColorStop(0.75, hexToRgba('#fde047', 0.3));
      bigAura.addColorStop(1, hexToRgba(col, 0));
      ctx.fillStyle = bigAura;
      ctx.beginPath();
      ctx.arc(auraCx, auraCy, 210, 0, Math.PI * 2);
      ctx.fill();

      // Doble anillo rúnico giratorio alrededor del atacante al canalizar
      for (let r = 0; r < 2; r++) {
        ctx.save();
        ctx.translate(auraCx, atkFootY - 10);
        ctx.scale(1, 0.32);
        ctx.rotate(nowT * (r === 0 ? 5 : -7));
        ctx.strokeStyle = r === 0 ? '#fde047' : col;
        ctx.lineWidth = 4;
        ctx.setLineDash([18, 10]);
        ctx.beginPath();
        ctx.arc(0, 0, 105 + r * 28, 0, Math.PI * 2);
        ctx.stroke();
        ctx.restore();
      }
      ctx.restore();

      // 5. Dibujar al Rival recibiendo la furia del ataque (con sacudida intensa y flash de impacto)
      if (defNode && defNode.animator && def) {
        const dFrame =
          defNode.animator.getFrameRect(chargePhase ? 'idle' : 'hurt', nowT * 2.2) ||
          defNode.animator.getFrameRect('idle', nowT);
        if (dFrame) {
          const shakeX = !chargePhase ? Math.sin(nowT * 110) * 14 : 0;
          const shakeY = !chargePhase ? Math.cos(nowT * 96) * 10 : 0;
          ctx.save();
          ctx.imageSmoothingEnabled = false;
          ctx.globalAlpha = alpha * 0.98;
          ctx.translate(defX + shakeX, defFootY + shakeY + defSize * dFrame.anchorYRatio - defSize * 0.42);
          ctx.rotate(defTilt);
          ctx.scale(-dir, 1);
          ctx.drawImage(dFrame.image, dFrame.sx, dFrame.sy, dFrame.sw, dFrame.sh, -defSize / 2, -defSize * 0.58, defSize, defSize);
          if (!chargePhase) {
            ctx.globalCompositeOperation = 'lighter';
            ctx.globalAlpha = alpha * (0.45 + Math.sin(nowT * 60) * 0.28);
            ctx.drawImage(dFrame.image, dFrame.sx, dFrame.sy, dFrame.sw, dFrame.sh, -defSize / 2, -defSize * 0.58, defSize, defSize);
          }
          ctx.restore();
        }
      }

      // 6. Dibujar al Atacante con su Sprite Multi-Frame GBA ANIMADO en vivo (+ clones fantasma en Melee Rush)
      if (atkNode && atkNode.animator) {
        if (isMelee && !chargePhase) {
          // Dibujar estelas de los golpes previos del Rush Omnidireccional alrededor del rival
          for (let g = 1; g <= 2; g++) {
            const prevIdx = Math.max(0, activeRushIdx - g);
            const pro = rushOffsets[prevIdx];
            const pFrame =
              atkNode.animator.getFrameRect(pro.anim, nowT * 3.2 + prevIdx * 0.15) ||
              atkNode.animator.getFrameRect('attack1', nowT * 3.2);
            if (pFrame) {
              const gx = defX + dir * pro.ox;
              const gy = defFootY + pro.oy;
              ctx.save();
              ctx.imageSmoothingEnabled = false;
              ctx.globalCompositeOperation = 'lighter';
              ctx.globalAlpha = alpha * (0.38 / g);
              ctx.translate(gx, gy + atkSize * pFrame.anchorYRatio - atkSize * 0.42);
              ctx.rotate(dir * pro.f * pro.tilt);
              ctx.scale(dir * pro.f, 1);
              ctx.drawImage(pFrame.image, pFrame.sx, pFrame.sy, pFrame.sw, pFrame.sh, -atkSize / 2, -atkSize * 0.58, atkSize, atkSize);
              ctx.restore();
            }
          }
        }

        const liveAnimTime = chargePhase ? prog * 1.4 : (prog - 0.28) * (isMelee ? 4.8 : 2.1);
        const frame =
          atkNode.animator.getFrameRect(atkAnimKey, liveAnimTime) ||
          atkNode.animator.getFrameRect('idle', nowT);
        if (frame) {
          ctx.save();
          ctx.imageSmoothingEnabled = false;
          ctx.globalAlpha = alpha;
          ctx.translate(atkX, atkFootY + atkSize * frame.anchorYRatio - atkSize * 0.42);
          ctx.rotate(atkTilt);
          ctx.scale(atkFacing, 1);
          ctx.drawImage(frame.image, frame.sx, frame.sy, frame.sw, frame.sh, -atkSize / 2, -atkSize * 0.58, atkSize, atkSize);

          ctx.globalCompositeOperation = 'lighter';
          ctx.globalAlpha = alpha * (chargePhase ? 0.34 : 0.46);
          ctx.drawImage(frame.image, frame.sx, frame.sy, frame.sw, frame.sh, -atkSize / 2, -atkSize * 0.58, atkSize, atkSize);
          ctx.restore();
        }
      }

      // 7. ESPECTÁCULO ELEMENTAL PERSONALIZADO DE MÁXIMO DETALLE POR POKÉMON
      if (!chargePhase) {
        const muzzleX = atkX + dir * 82;
        const muzzleY = atkFootY - atkSize * 0.45;
        const hitX = defX;
        const hitY = defFootY - defSize * 0.45;

        ctx.save();
        ctx.globalCompositeOperation = 'lighter';
        ctx.globalAlpha = alpha;

        // Sello arcano vertical en el punto de disparo para ataques de Rango
        if (!isMelee) {
          ctx.save();
          ctx.translate(muzzleX, muzzleY);
          ctx.scale(0.42, 1);
          ctx.rotate(nowT * 9);
          ctx.strokeStyle = '#fde047';
          ctx.lineWidth = 4;
          ctx.setLineDash([14, 8]);
          ctx.beginPath();
          ctx.arc(0, 0, 88, 0, Math.PI * 2);
          ctx.stroke();
          ctx.strokeStyle = col;
          ctx.beginPath();
          ctx.arc(0, 0, 62, 0, Math.PI * 2);
          ctx.stroke();
          ctx.restore();
        }

        if (lineId === 'pikachu') {
          // Tormenta Celestial: 5 relámpagos ramificados cayendo del cielo + domo de plasma eléctrico
          for (let b = 0; b < 5; b++) {
            const bx = hitX + (b - 2) * 44;
            const jit = Math.sin(nowT * 65 + b * 2.1) * 24;
            ctx.strokeStyle = b === 2 ? '#ffffff' : b % 2 === 0 ? '#fde047' : '#38bdf8';
            ctx.lineWidth = b === 2 ? 16 : 9;
            ctx.beginPath();
            ctx.moveTo(bx - jit * 0.6, 48);
            ctx.lineTo(bx + jit, hitY * 0.38);
            ctx.lineTo(bx - jit * 1.1, hitY * 0.68);
            ctx.lineTo(bx + jit * 0.5, hitY * 0.9);
            ctx.lineTo(hitX + (b - 2) * 14, hitY + 28);
            ctx.stroke();
          }
          const domeR = 70 + fireProg * 135;
          ctx.strokeStyle = '#fde047';
          ctx.lineWidth = 6;
          ctx.beginPath();
          ctx.arc(hitX, hitY + 12, domeR, Math.PI, 0);
          ctx.stroke();
        } else if (lineId === 'charizard' || lineId === 'blaziken') {
          // Tornado espiral de Fuego Dragón + sello ígneo bajo el rival
          ctx.save();
          ctx.translate(hitX, defFootY - 6);
          ctx.scale(1, 0.3);
          ctx.rotate(nowT * 8);
          ctx.strokeStyle = '#fde047';
          ctx.lineWidth = 6;
          ctx.beginPath();
          ctx.arc(0, 0, 145, 0, Math.PI * 2);
          ctx.stroke();
          ctx.restore();

          for (let s = 0; s < 18; s++) {
            const hFrac = s / 18;
            const py = defFootY + 10 - hFrac * (390 * Math.min(1, fireProg * 1.5));
            const swirlR = (42 + hFrac * 78) * (0.85 + Math.sin(nowT * 20 + s) * 0.15);
            const ang = nowT * 14 + s * 0.7;
            const px = hitX + Math.cos(ang) * swirlR;
            const orbR = 26 + (1 - hFrac) * 22;
            const fg = ctx.createRadialGradient(px, py, 2, px, py, orbR);
            fg.addColorStop(0, '#ffffff');
            fg.addColorStop(0.4, '#fde047');
            fg.addColorStop(0.8, '#f97316');
            fg.addColorStop(1, 'rgba(239, 68, 68, 0)');
            ctx.fillStyle = fg;
            ctx.beginPath();
            ctx.arc(px, py, orbR, 0, Math.PI * 2);
            ctx.fill();
          }
        } else if (lineId === 'venusaur' || lineId === 'sceptile') {
          // Rayo Solar colosal + Lianas Esmeralda espinosas emergiendo de la tierra + tempestad de hojas
          const reachX = muzzleX + (hitX - muzzleX) * Math.min(1, fireProg * 2.0);
          const reachY = muzzleY + (hitY - muzzleY) * Math.min(1, fireProg * 2.0);
          ctx.strokeStyle = 'rgba(74, 222, 128, 0.72)';
          ctx.lineWidth = 82;
          ctx.lineCap = 'round';
          ctx.beginPath();
          ctx.moveTo(muzzleX, muzzleY);
          ctx.lineTo(reachX, reachY);
          ctx.stroke();
          ctx.strokeStyle = '#fef08a';
          ctx.lineWidth = 34;
          ctx.stroke();

          for (let v = -1; v <= 1; v++) {
            ctx.strokeStyle = v === 0 ? '#86efac' : '#22c55e';
            ctx.lineWidth = 11;
            ctx.beginPath();
            ctx.moveTo(hitX + v * 75, defFootY + 24);
            ctx.bezierCurveTo(
              hitX + v * 125,
              hitY + 60,
              hitX - v * 95,
              hitY - 40,
              hitX + v * 28,
              hitY - 125 * Math.min(1, fireProg * 1.6)
            );
            ctx.stroke();
          }
        } else if (lineId === 'blastoise') {
          // Hidrocañón Doble Helicoidal + vórtice de marea impactando
          const reachX = muzzleX + (hitX - muzzleX) * Math.min(1, fireProg * 2.0);
          for (const streamSign of [-1, 1]) {
            ctx.strokeStyle = streamSign > 0 ? '#38bdf8' : '#60a5fa';
            ctx.lineWidth = 36;
            ctx.lineCap = 'round';
            ctx.beginPath();
            for (let step = 0; step <= 18; step++) {
              const f = step / 18;
              const sx = muzzleX + (reachX - muzzleX) * f;
              const sy = muzzleY + (hitY - muzzleY) * f + Math.sin(f * 10 - nowT * 26) * 28 * streamSign;
              if (step === 0) ctx.moveTo(sx, sy);
              else ctx.lineTo(sx, sy);
            }
            ctx.stroke();
            ctx.strokeStyle = '#ffffff';
            ctx.lineWidth = 12;
            ctx.stroke();
          }
        } else if (lineId === 'greninja') {
          // Shuriken de Agua Colosal de 6 aspas + 4 clones satélite cortando al rival
          const travel = Math.min(1, fireProg * 1.45);
          const sx = muzzleX + (hitX - muzzleX) * travel;
          const sy = muzzleY + (hitY - muzzleY) * travel;
          const drawHydroStar = (cx, cy, rad, rot, blades = 4) => {
            ctx.save();
            ctx.translate(cx, cy);
            ctx.rotate(rot);
            ctx.fillStyle = 'rgba(56, 189, 248, 0.85)';
            ctx.strokeStyle = '#ffffff';
            ctx.lineWidth = 3.5;
            ctx.beginPath();
            for (let k = 0; k < blades; k++) {
              const a = (k * Math.PI * 2) / blades;
              ctx.lineTo(Math.cos(a) * rad, Math.sin(a) * rad);
              ctx.lineTo(Math.cos(a + Math.PI / blades) * rad * 0.3, Math.sin(a + Math.PI / blades) * rad * 0.3);
            }
            ctx.closePath();
            ctx.fill();
            ctx.stroke();
            ctx.restore();
          };
          drawHydroStar(sx, sy, 128, nowT * 26 * dir, 6);
          for (let c = 0; c < 4; c++) {
            const ca = nowT * 9 + (c * Math.PI) / 2;
            drawHydroStar(sx + Math.cos(ca) * 115, sy + Math.sin(ca) * 72, 46, -nowT * 30, 4);
          }
        } else if (lineId === 'gengar') {
          // Espectro Gigante Sonriente emergiendo detrás del rival + vórtice abismal
          const phY = hitY - 25 - Math.sin(fireProg * Math.PI) * 28;
          const phGrad = ctx.createRadialGradient(hitX, phY, 15, hitX, phY, 185);
          phGrad.addColorStop(0, 'rgba(88, 28, 135, 0.95)');
          phGrad.addColorStop(0.6, 'rgba(168, 85, 247, 0.6)');
          phGrad.addColorStop(1, 'rgba(88, 28, 135, 0)');
          ctx.fillStyle = phGrad;
          ctx.beginPath();
          ctx.arc(hitX, phY, 185, 0, Math.PI * 2);
          ctx.fill();

          // Ojos carmesí luminosos y sonrisa espectral gigante
          ctx.fillStyle = '#f43f5e';
          for (const side of [-1, 1]) {
            ctx.beginPath();
            ctx.moveTo(hitX + side * 24, phY - 22);
            ctx.lineTo(hitX + side * 68, phY - 42);
            ctx.lineTo(hitX + side * 52, phY - 8);
            ctx.closePath();
            ctx.fill();
          }
          ctx.strokeStyle = '#ffffff';
          ctx.lineWidth = 5;
          ctx.beginPath();
          ctx.arc(hitX, phY + 6, 56, 0.15 * Math.PI, 0.85 * Math.PI);
          ctx.stroke();
        } else if (lineId === 'alakazam' || lineId === 'mewtwo' || lineId === 'gardevoir') {
          // Singularidad Psíquica Cósmica + 6 lanzas orbitales colapsando sobre el rival
          for (let r = 0; r < 4; r++) {
            ctx.save();
            ctx.translate(hitX, hitY);
            ctx.rotate(nowT * (r % 2 === 0 ? 5 : -6) + r);
            ctx.strokeStyle = r % 2 === 0 ? col : '#fde047';
            ctx.lineWidth = 5;
            ctx.beginPath();
            ctx.ellipse(0, 0, 75 + r * 36, 36 + r * 18, 0, 0, Math.PI * 2);
            ctx.stroke();
            ctx.restore();
          }
          for (let l = 0; l < 6; l++) {
            const la = (l / 6) * Math.PI * 2 + nowT * 4;
            const dist = 190 * (1 - Math.min(0.82, fireProg * 0.9));
            ctx.strokeStyle = l % 2 === 0 ? '#ffffff' : col;
            ctx.lineWidth = 7;
            ctx.beginPath();
            ctx.moveTo(hitX + Math.cos(la) * (dist + 75), hitY + Math.sin(la) * (dist + 75));
            ctx.lineTo(hitX + Math.cos(la) * Math.max(12, dist - 20), hitY + Math.sin(la) * Math.max(12, dist - 20));
            ctx.stroke();
          }
        } else if (lineId === 'dragonite' || (!isMelee && lineId === 'garchomp')) {
          // Lluvia de Meteoros Dracónicos ardientes cayendo en diagonal
          for (let m = 0; m < 6; m++) {
            const mp = ((fireProg * 1.6 + m * 0.18) % 1);
            const mx = hitX - dir * 210 + dir * mp * 260 + (m - 2.5) * 34;
            const my = 40 + mp * (hitY - 15);
            ctx.strokeStyle = m % 2 === 0 ? '#38bdf8' : '#fb923c';
            ctx.lineWidth = 18;
            ctx.lineCap = 'round';
            ctx.beginPath();
            ctx.moveTo(mx - dir * 95, my - 110);
            ctx.lineTo(mx, my);
            ctx.stroke();
            ctx.fillStyle = '#ffffff';
            ctx.beginPath();
            ctx.arc(mx, my, 16, 0, Math.PI * 2);
            ctx.fill();
          }
        } else if (!isMelee) {
          // Onda Aural / Kamehameha Espiral Gigante (Lucario y demás atacantes de Rango)
          const reachX = muzzleX + (hitX - muzzleX) * Math.min(1, fireProg * 2.1);
          const reachY = muzzleY + (hitY - muzzleY) * Math.min(1, fireProg * 2.1);
          const beamW = 96 + Math.sin(nowT * 50) * 16;

          ctx.strokeStyle = hexToRgba(col, 0.78);
          ctx.lineWidth = beamW;
          ctx.lineCap = 'round';
          ctx.beginPath();
          ctx.moveTo(muzzleX, muzzleY);
          ctx.lineTo(reachX, reachY);
          ctx.stroke();

          ctx.strokeStyle = hexToRgba('#fde047', 0.88);
          ctx.lineWidth = beamW * 0.52;
          ctx.stroke();

          ctx.strokeStyle = '#ffffff';
          ctx.lineWidth = beamW * 0.25;
          ctx.stroke();

          // Hélice envolviendo el cañón de energía
          ctx.strokeStyle = '#ffffff';
          ctx.lineWidth = 5;
          ctx.beginPath();
          for (let h = 0; h <= 20; h++) {
            const hf = h / 20;
            const hx = muzzleX + (reachX - muzzleX) * hf;
            const hy = muzzleY + (reachY - muzzleY) * hf + Math.sin(hf * 14 - nowT * 32) * (beamW * 0.48);
            if (h === 0) ctx.moveTo(hx, hy);
            else ctx.lineTo(hx, hy);
          }
          ctx.stroke();
        }

        if (isMelee) {
          // Ráfaga de medias lunas gigantes cruzadas y destellos de impacto omnidireccionales
          for (let s = -2; s <= 2; s++) {
            const ang = s * 0.62 + activeRushIdx * 0.85;
            const slashR = 135 + (s % 2) * 22;
            ctx.save();
            ctx.translate(hitX, hitY);
            ctx.rotate(ang);
            ctx.fillStyle = s === 0 ? '#fde047' : col;
            ctx.beginPath();
            ctx.moveTo(0, -slashR);
            ctx.quadraticCurveTo(slashR + 34, 0, 0, slashR);
            ctx.quadraticCurveTo(slashR - 10, 0, 0, -slashR);
            ctx.closePath();
            ctx.fill();

            ctx.fillStyle = '#ffffff';
            ctx.beginPath();
            ctx.moveTo(6, -slashR * 0.85);
            ctx.quadraticCurveTo(slashR + 14, 0, 6, slashR * 0.85);
            ctx.quadraticCurveTo(slashR - 2, 0, 6, -slashR * 0.85);
            ctx.closePath();
            ctx.fill();
            ctx.restore();
          }
        }

        // Explosión y anillos de choque expansivos sobre el rival
        for (let k = 0; k < 14; k++) {
          const t = ((k / 14 + nowT * 3.8) % 1) * Math.min(1, fireProg * 2.0);
          const px = isMelee
            ? hitX + Math.cos(k * 1.1 + nowT * 10) * (35 + t * 145)
            : muzzleX + (hitX - muzzleX) * t;
          const py = isMelee
            ? hitY + Math.sin(k * 1.1 + nowT * 10) * (35 + t * 115)
            : muzzleY + (hitY - muzzleY) * t + Math.sin(t * 14 + nowT * 28 + k) * 28;
          this.drawElementalMote(ctx, atk.data.type, px, py, 15, k % 2 === 0 ? '#fde047' : col, nowT * 14 + k);
        }

        if (fireProg > 0.2) {
          const burstR = 65 + fireProg * 165;
          const imp = ctx.createRadialGradient(hitX, hitY, 10, hitX, hitY, burstR);
          imp.addColorStop(0, 'rgba(255, 255, 255, 0.96)');
          imp.addColorStop(0.38, hexToRgba('#fde047', 0.82));
          imp.addColorStop(0.74, hexToRgba(col, 0.55));
          imp.addColorStop(1, hexToRgba(col, 0));
          ctx.fillStyle = imp;
          ctx.beginPath();
          ctx.arc(hitX, hitY, burstR, 0, Math.PI * 2);
          ctx.fill();

          ctx.strokeStyle = '#ffffff';
          ctx.lineWidth = 5 * (1 - fireProg * 0.5);
          ctx.beginPath();
          ctx.arc(hitX, hitY, burstR * 0.92, 0, Math.PI * 2);
          ctx.stroke();
        }
        ctx.restore();
      }

      // 8. Barras Cinemáticas Widescreen + Tipografía Cinética Anime con Nombre y Estilo (Melee / Rango)
      ctx.save();
      ctx.globalAlpha = alpha;
      ctx.fillStyle = '#03050b';
      ctx.fillRect(0, 0, width, 54);
      ctx.fillRect(0, height - 74, width, 74);

      ctx.strokeStyle = '#fde047';
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.moveTo(0, 54);
      ctx.lineTo(width, 54);
      ctx.moveTo(0, height - 74);
      ctx.lineTo(width, height - 74);
      ctx.stroke();

      const moveDesc = atk.data.moves?.ultimate?.desc || '';
      const rangeBadge = isMelee ? '⚔️ ASALTO MELEE (CUERPO A CUERPO)' : '✨ CAÑÓN DE RANGO (A DISTANCIA)';
      const badgeColor = isMelee ? '#fb923c' : '#38bdf8';

      const slideIn = Math.min(1, prog / 0.14);
      const slideOffset = (1 - slideIn) * 90 * -dir;
      ctx.textAlign = dir > 0 ? 'left' : 'right';
      const tx = (dir > 0 ? 44 : width - 44) + slideOffset;

      ctx.font = 'italic 900 14px "Segoe UI", system-ui, sans-serif';
      ctx.fillStyle = badgeColor;
      ctx.fillText(`${atk.name.toUpperCase()}  •  ${rangeBadge}`, tx, height - 47);

      ctx.font = 'italic 900 30px "Segoe UI", system-ui, sans-serif';
      ctx.lineWidth = 6;
      ctx.strokeStyle = '#050811';
      ctx.strokeText(`★ ¡${moveName}! ★`, tx, height - 13);
      ctx.fillStyle = '#fde047';
      ctx.fillText(`★ ¡${moveName}! ★`, tx, height - 13);

      if (moveDesc) {
        ctx.textAlign = dir > 0 ? 'right' : 'left';
        ctx.font = '700 13px "Segoe UI", system-ui, sans-serif';
        ctx.fillStyle = '#e2e8f0';
        ctx.fillText(moveDesc, dir > 0 ? width - 44 : 44, height - 25);
      }
      ctx.restore();

      // Destello climático blanco-dorado tras el Impact Frame
      if (prog > 0.77) {
        const flashA = Math.sin(((prog - 0.77) / 0.23) * Math.PI) * 0.55;
        ctx.fillStyle = `rgba(254, 249, 195, ${Math.max(0, flashA)})`;
        ctx.fillRect(0, 0, width, height);
      }

      ctx.restore();
    }
  }
}

// Luchador Pokémon para los 16 personajes:
// - Mayor vida y resistencia, Ultimates equilibradas (no ganan solas)
// - Empuje real en ataques de alcance (Z)
// - Estado de derrota (faint) + resurrección iluminada al volver el alma fantasmita en el siguiente round.

import { getTypeMultiplier } from '../data/pokemon.js';
import { isFighterImmuneToStage } from '../data/stages.js';
import { audio } from './audio.js';

const BASE_GRAVITY = 1850;
const GLOBAL_RESILIENCE = 0.88; // hace los combates más tácticos y duraderos

export class Fighter {
  constructor(pokemonData, slotIndex, spawn, facing = 1, isBoss = false, isShiny = false, extra = {}) {
    this.data = pokemonData;
    this.slot = slotIndex;
    this.team = extra.team !== undefined ? extra.team : slotIndex % 2;
    this.tagLabel = extra.label || (isBoss ? 'JEFE' : `J${slotIndex + 1}`);
    this.isLocalPlayer = Boolean(extra.isLocalPlayer);
    this.clientId = extra.clientId || null;
    this.isBoss = isBoss;
    this.bossPowerScale = extra.bossPowerScale || 1.0;
    this.isShiny = isShiny;
    this.koCount = 0;

    this.width = pokemonData.width;
    this.height = pokemonData.height;
    this.maxHp = Math.round(pokemonData.hp * (isBoss ? 1.12 * this.bossPowerScale : 1));
    this.resetForRound(spawn, facing, false);
  }

  get name() {
    return this.data.name;
  }

  get centerX() {
    return this.x;
  }

  get centerY() {
    return this.y - this.height * 0.55;
  }

  resetForRound(spawn, facing = 1, playSoulRevive = false) {
    this.x = spawn.x;
    this.y = spawn.y;
    this.vx = 0;
    this.vy = 0;
    this.facing = facing;

    this.hp = this.maxHp;
    this.displayHp = this.maxHp;

    this.ultimateCharge = 0;
    this.ultimateUnlocked = false;
    this.ultimateUsed = false;
    this.passiveActive = false;

    this.isFainted = false;
    this.soulSpawned = false;
    // Si perdió el round anterior, inicia tendido mientras su alma fantasmita regresa y lo ilumina
    this.reviveDownTimer = playSoulRevive ? 0.92 : 0;
    this.reviveGlowTimer = 0;

    this.onGround = false;
    this.crouching = false;
    this.guarding = false;
    this.jumpsLeft = this.data.maxJumps;
    this.dropThroughTimer = 0;

    this.comboStep = 0;
    this.comboResetTimer = 0;
    this.comboHitsDisplay = 0;
    this.comboDisplayTimer = 0;

    this.physicalCooldown = 0;
    this.specialCooldown = 0;
    this.dashTimer = 0;
    this.dashDir = 0;

    this.state = playSoulRevive ? 'faint' : 'idle';
    this.actionAnim = playSoulRevive ? 'faint' : 'idle';
    this.actionAnimTime = 0;
    this.attackAnimTimer = 0;
    this.hitstunTimer = 0;
    this.invulnTimer = 0;
    this.hitFlash = 0;
    this.portalCooldown = 0;

    this.burnTimer = 0;
    this.burnTick = 0;
    this.slowTimer = 0;
    this.attackBuffTimer = 0;
    this.regenTick = 0;
    this.pushResistance = 0;
    this.immuneNoticeCd = 0;
    this.chargeKind = null;
    this.chargeTime = 0;
    this.chargeRatio = 0;
  }

  setActionAnim(nextAnim) {
    if (this.actionAnim !== nextAnim) {
      this.actionAnim = nextAnim;
      this.actionAnimTime = 0;
    }
  }

  triggerFaint(match = null) {
    if (this.isFainted) return;
    this.isFainted = true;
    this.chargeKind = null;
    this.chargeTime = 0;
    this.chargeRatio = 0;
    this.guarding = false;
    this.crouching = false;
    this.attackAnimTimer = 0;
    this.hitstunTimer = 0;
    this.vx *= 0.25;
    this.state = 'faint';
    this.setActionAnim('faint');
    if (!this.soulSpawned && match && match.vfx) {
      this.soulSpawned = true;
      match.vfx.spawnSoulOut(this);
    }
  }

  syncUltimateBar() {
    if (this.ultimateUsed) {
      this.ultimateCharge = 0;
      return;
    }
    if (this.ultimateUnlocked || this.hp <= this.maxHp * 0.25) {
      if (!this.ultimateUnlocked && this.hp > 0) {
        this.ultimateUnlocked = true;
        audio.play('mega');
      }
      this.ultimateCharge = 100;
      return;
    }
    const lostFraction = (this.maxHp - this.hp) / (this.maxHp * 0.75);
    this.ultimateCharge = Math.max(0, Math.min(99, lostFraction * 100));
  }

  checkPassiveActivation(match) {
    if (!this.passiveActive && this.hp > 0 && this.hp <= this.maxHp * 0.5) {
      this.passiveActive = true;
      audio.play('pickup');
      if (match) {
        match.vfx.spawnShockwave(this.x, this.centerY, 85, this.data.color, 5, 0.28);
        match.vfx.spawnBurst(this.x, this.centerY, 16, { color: this.data.color, speedMax: 260 });
        match.vfx.spawnText(
          this.x,
          this.y - this.height - 20,
          `✦ ${this.data.passive.name.toUpperCase()} ✦`,
          this.data.color,
          1.0
        );
      }
    }
  }

  getDamageMultiplier() {
    let mult = 1.0;
    if (this.isBoss) mult *= 1.06 * (this.bossPowerScale || 1.0);
    if (this.attackBuffTimer > 0) mult *= 1.25;
    if (this.passiveActive) {
      const kind = this.data.passive?.kind;
      if (kind === 'flight') mult *= 1.14;
      if (kind === 'guts') mult *= 1.25;
      if (kind === 'aura') {
        const missing = 1 - Math.max(0, this.hp) / this.maxHp;
        mult *= 1 + missing * 0.3;
      }
    }
    return mult;
  }

  getSpeedMultiplier() {
    let mult = 1.0;
    const ignoreSlow = this.passiveActive && this.data.passive?.kind === 'guts';
    if (this.slowTimer > 0 && !ignoreSlow) mult *= 0.76;
    if (this.pushResistance > 0) mult *= 0.55;
    if (this.passiveActive) {
      const kind = this.data.passive?.kind;
      if (kind === 'speed') mult *= 1.26;
      if (kind === 'dodge') mult *= 1.22;
      if (kind === 'boost') mult *= 1.26;
    }
    return mult;
  }

  getAttackSpeedMultiplier() {
    let mult = this.data.atkSpeed || 1.0;
    const ignoreSlow = this.passiveActive && this.data.passive?.kind === 'guts';
    if (this.slowTimer > 0 && !ignoreSlow) mult *= 0.84;
    if (this.passiveActive && this.data.passive?.kind === 'boost') {
      mult *= 1.25;
    }
    return mult;
  }

  update(dt, input, match) {
    const isAttackAction =
      this.actionAnim === 'attack1' || this.actionAnim === 'attack2' || this.actionAnim === 'shoot';
    this.actionAnimTime += dt * (isAttackAction ? this.getAttackSpeedMultiplier() : 1.0);
    this.displayHp += (this.hp - this.displayHp) * Math.min(1, dt * 9);

    // Si está derrotado (K.O.), permanece tendido en el suelo mientras su alma sube
    if (this.isFainted || this.hp <= 0) {
      if (!this.isFainted) this.triggerFaint();
      this.vx *= 0.82;
      this.applyPhysics(dt, match);
      this.setActionAnim('faint');
      return;
    }

    // Secuencia al inicio del siguiente round: el alma vuelve al cuerpo y el Pokémon se ilumina
    if (this.reviveDownTimer > 0) {
      this.reviveDownTimer -= dt;
      if (this.reviveDownTimer <= 0) {
        this.reviveDownTimer = 0;
        this.reviveGlowTimer = 0.75;
        this.state = 'idle';
        this.setActionAnim('idle');
        audio.play('parry');
        match.vfx.spawnShockwave(this.x, this.centerY, 95, '#fef08a', 6, 0.34);
        match.vfx.spawnBurst(this.x, this.centerY, 20, { color: '#fef08a', speedMax: 270 });
      } else {
        this.applyPhysics(dt, match);
        this.setActionAnim('faint');
        return;
      }
    }
    if (this.reviveGlowTimer > 0) {
      this.reviveGlowTimer = Math.max(0, this.reviveGlowTimer - dt);
    }

    this.syncUltimateBar();
    this.checkPassiveActivation(match);

    if (this.physicalCooldown > 0) this.physicalCooldown = Math.max(0, this.physicalCooldown - dt);
    if (this.specialCooldown > 0) this.specialCooldown = Math.max(0, this.specialCooldown - dt);
    if (this.dashTimer > 0) this.dashTimer = Math.max(0, this.dashTimer - dt);
    if (this.dropThroughTimer > 0) this.dropThroughTimer = Math.max(0, this.dropThroughTimer - dt);
    if (this.invulnTimer > 0) this.invulnTimer = Math.max(0, this.invulnTimer - dt);
    if (this.hitFlash > 0) this.hitFlash = Math.max(0, this.hitFlash - dt * 5.5);
    if (this.pushResistance > 0) this.pushResistance = Math.max(0, this.pushResistance - dt);
    if (this.immuneNoticeCd > 0) this.immuneNoticeCd = Math.max(0, this.immuneNoticeCd - dt);

    if (this.comboResetTimer > 0) {
      this.comboResetTimer -= dt;
      if (this.comboResetTimer <= 0) this.comboStep = 0;
    }
    if (this.comboDisplayTimer > 0) {
      this.comboDisplayTimer -= dt;
      if (this.comboDisplayTimer <= 0) this.comboHitsDisplay = 0;
    }
    if (this.attackAnimTimer > 0) this.attackAnimTimer = Math.max(0, this.attackAnimTimer - dt);
    if (this.portalCooldown > 0) this.portalCooldown = Math.max(0, this.portalCooldown - dt);
    if (this.slowTimer > 0) this.slowTimer = Math.max(0, this.slowTimer - dt);
    if (this.attackBuffTimer > 0) this.attackBuffTimer = Math.max(0, this.attackBuffTimer - dt);

    // Pasiva de Venusaur: Espesura Vital (regenera vida gradualmente bajo 50% HP)
    if (this.passiveActive && this.data.passive?.kind === 'regen' && this.hp < this.maxHp * 0.5) {
      this.regenTick -= dt;
      if (this.regenTick <= 0) {
        this.regenTick = 0.85;
        this.hp = Math.min(Math.round(this.maxHp * 0.5), this.hp + 13);
        match.vfx.spawnBurst(this.x, this.centerY, 2, { color: '#4ade80', speedMax: 85 });
      }
    }

    // Quemadura (Machamp con Agallas la ignora)
    const ignoreBurn = this.passiveActive && this.data.passive?.kind === 'guts';
    if (this.burnTimer > 0 && !ignoreBurn) {
      this.burnTimer -= dt;
      this.burnTick -= dt;
      if (this.burnTick <= 0 && this.hp > 15) {
        this.burnTick = 0.65;
        this.hp = Math.max(1, this.hp - 10);
        match.vfx.spawnBurst(this.x, this.centerY, 3, { color: '#f97316', speedMax: 100 });
      }
    }

    if (this.hitstunTimer > 0) {
      this.hitstunTimer = Math.max(0, this.hitstunTimer - dt);
      this.chargeKind = null;
      this.chargeTime = 0;
      this.chargeRatio = 0;
      this.dashTimer = 0;
      this.crouching = false;
      this.guarding = false;
      // Fricción gradual en el suelo para que los empujones de proyectiles se sientan naturales
      if (this.onGround) {
        this.vx *= Math.pow(0.08, dt);
      }
      this.applyPhysics(dt, match);
      this.setActionAnim('hurt');
      return;
    }

    if (match.canControl) {
      this.handleActions(dt, input, match);
    } else {
      this.chargeKind = null;
      this.chargeTime = 0;
      this.chargeRatio = 0;
      this.vx *= 0.78;
      this.crouching = false;
      this.guarding = false;
    }

    this.applyPhysics(dt, match);
    this.updateAnimationState();
  }

  handleActions(dt, input, match) {
    const moveDir = (input.right ? 1 : 0) - (input.left ? 1 : 0);

    // 0. Mantener X o Z para cargar poder y liberar al soltar con mayor potencia
    if (this.chargeKind) {
      const stillHolding = this.chargeKind === 'physical' ? input.physicalDown : input.specialDown;
      if (moveDir !== 0) this.facing = moveDir;
      this.chargeTime = Math.min(1.05, this.chargeTime + dt);
      this.chargeRatio = Math.min(1, this.chargeTime / 0.95);
      this.vx *= Math.pow(0.05, dt);

      if (!stillHolding) {
        const kind = this.chargeKind;
        const ratio = this.chargeRatio >= 0.16 ? this.chargeRatio : 0;
        this.chargeKind = null;
        this.chargeTime = 0;
        this.chargeRatio = 0;
        input.consume(kind);
        if (kind === 'physical') {
          this.performPhysical(match, input.up, input.down, ratio);
        } else {
          this.performSpecial(match, moveDir, ratio);
        }
      }
      return;
    }

    // 1. Cubrirse
    if (input.guardDown && this.attackAnimTimer <= 0) {
      if (!this.guarding) audio.play('shield');
      this.guarding = true;
      this.crouching = false;
      this.dashTimer = 0;
      this.vx *= 0.65;
      if (moveDir !== 0) this.facing = moveDir;
      return;
    } else {
      this.guarding = false;
    }

    // 2. Ultimate (disponible a 1/4 de vida)
    if (input.ultimateBuffered && this.ultimateUnlocked && !this.ultimateUsed) {
      input.consume('ultimate');
      this.performUltimate(match);
      return;
    }

    // 3. Dash rápido (o Teletransporte / Fase Espectral según pasiva)
    if (input.dashDir !== 0 && this.dashTimer <= 0) {
      this.facing = input.dashDir;
      this.dashDir = input.dashDir;
      input.consume('dashBuffer');

      const kind = this.passiveActive ? this.data.passive?.kind : null;
      if (kind === 'teleport' || kind === 'teleport_shield') {
        audio.play('psychic');
        match.vfx.spawnShockwave(this.x, this.centerY, 55, this.data.color, 4, 0.2);
        this.x = Math.max(
          match.stage.wallLeft + 24,
          Math.min(match.stage.wallRight - 24, this.x + this.dashDir * 165)
        );
        this.invulnTimer = 0.2;
        this.dashTimer = 0.26;
        match.vfx.spawnShockwave(this.x, this.centerY, 65, this.data.color, 4, 0.22);
        match.vfx.spawnBurst(this.x, this.centerY, 10, { color: this.data.color, speedMax: 180 });
      } else {
        this.dashTimer = 0.15;
        if (kind === 'dodge' || kind === 'drain') {
          this.invulnTimer = 0.22;
        }
        audio.play('dash');
        match.vfx.spawnBurst(this.x, this.y - 10, 5, { color: kind ? this.data.color : '#e2e8f0', speedMax: 140 });
      }
    }

    if (this.dashTimer > 0) {
      this.vx = this.dashDir * this.data.speed * 1.85 * (this.pushResistance > 0 ? 0.55 : 1);
    } else {
      this.crouching = Boolean(input.down && this.onGround && moveDir === 0);
      const targetSpeed = this.crouching ? 0 : moveDir * this.data.speed * this.getSpeedMultiplier();
      const response = moveDir === 0 && this.onGround ? 34 : this.onGround ? 26 : 18;
      this.vx += (targetSpeed - this.vx) * Math.min(1, response * dt);
      if (moveDir === 0 && this.onGround && Math.abs(this.vx) < 16) {
        this.vx = 0;
      }
    }

    if (moveDir !== 0 && this.attackAnimTimer <= 0.04) {
      this.facing = moveDir;
    }

    // 4. Bajar plataforma o caída rápida
    if (input.downPressed) {
      if (this.onGround && this.y < match.stage.groundY - 5) {
        this.dropThroughTimer = 0.22;
        this.onGround = false;
      } else if (!this.onGround && this.vy > -140) {
        this.vy = Math.max(this.vy, 640);
      }
    }

    // 5. Salto, Vuelo Libre (Charizard y Dragonite <=50% HP) y Teletransporte Aéreo (Mewtwo y Alakazam <=50% HP)
    const passiveKind = this.passiveActive ? this.data.passive?.kind : null;
    if ((passiveKind === 'flight' || passiveKind === 'flight_armor') && input.up && !this.onGround) {
      this.vy = Math.max(-330, this.vy - 2450 * dt);
      if (Math.random() < 0.32) {
        match.vfx.spawnBurst(this.x, this.y - 6, 1, { color: this.data.color, speedMax: 90 });
      }
    }

    if (input.jumpBuffered) {
      if (this.jumpsLeft > 0) {
        input.consume('jump');
        const isAirJump = !this.onGround;
        this.vy = -this.data.jumpForce * (isAirJump ? 0.93 : 1.0);
        this.onGround = false;
        this.crouching = false;
        this.jumpsLeft--;
        audio.play(isAirJump ? 'doubleJump' : 'jump');
        match.vfx.spawnShockwave(this.x, this.y, isAirJump ? 32 : 24, '#e2e8f0', 3, 0.16);
      } else if (passiveKind === 'teleport' && !this.onGround) {
        input.consume('jump');
        audio.play('psychic');
        match.vfx.spawnShockwave(this.x, this.centerY, 50, this.data.color, 4, 0.2);
        this.y = Math.max(95, this.y - 115);
        this.x = Math.max(
          match.stage.wallLeft + 24,
          Math.min(match.stage.wallRight - 24, this.x + moveDir * 70)
        );
        this.vy = -120;
        this.invulnTimer = 0.18;
        match.vfx.spawnShockwave(this.x, this.centerY, 60, this.data.color, 4, 0.22);
      }
    }

    // 6. Ataque Especial a distancia (Z) — mantener para cargar o toque rápido
    if (input.specialDown && this.specialCooldown <= 0) {
      input.consume('special');
      this.chargeKind = 'special';
      this.chargeTime = 0;
      this.chargeRatio = 0;
      return;
    }
    if (input.specialBuffered && this.specialCooldown <= 0) {
      input.consume('special');
      this.performSpecial(match, moveDir, 0);
      return;
    }

    // 7. Ataque Físico cuerpo a cuerpo (X) — mantener para cargar o toque rápido
    if (input.physicalDown && this.physicalCooldown <= 0) {
      input.consume('physical');
      this.chargeKind = 'physical';
      this.chargeTime = 0;
      this.chargeRatio = 0;
      return;
    }
    if (input.physicalBuffered && this.physicalCooldown <= 0) {
      input.consume('physical');
      this.performPhysical(match, input.up, input.down, 0);
    }
  }

  performPhysical(match, holdingUp, holdingDown, chargeRatio = 0) {
    const rival = match.getOpponent(this);
    if (rival && Math.abs(rival.x - this.x) < 75) {
      this.facing = rival.x >= this.x ? 1 : -1;
    }

    const inAir = !this.onGround;
    const isUppercut = holdingUp && !inAir;
    const isMeteor = holdingDown && inAir;
    const isCharged = chargeRatio >= 0.25;

    if (isUppercut || isMeteor || isCharged) {
      this.comboStep = 3;
    } else {
      this.comboStep = (this.comboStep % 3) + 1;
    }

    this.comboResetTimer = 0.78;
    const isFinisher = this.comboStep === 3;

    const cdBoost = this.passiveActive && this.data.passive?.kind === 'boost' ? 0.76 : 1.0;
    const baseInterval = this.data.physInterval || 0.16;
    this.physicalCooldown = (isFinisher ? baseInterval * 1.85 : baseInterval) * cdBoost;
    this.attackAnimTimer = (isFinisher ? 0.34 : 0.23) / Math.max(0.8, this.getAttackSpeedMultiplier() * 0.9);
    this.state = isFinisher ? 'attack2' : 'attack1';
    this.actionAnim = '';
    this.setActionAnim(this.state);

    if (!isUppercut) {
      this.vx += this.facing * (isFinisher ? 130 + chargeRatio * 90 : 72);
    } else {
      this.vy = -240;
      this.onGround = false;
    }

    if (inAir && !isMeteor && !isFinisher) {
      this.vy = Math.min(this.vy, -70);
    }

    const dmgScale = 1 + chargeRatio * 0.75;
    const knockScale = 1 + chargeRatio * 0.45;
    const basePower =
      this.data.moves.physical.power *
      (isFinisher ? 1.3 : this.comboStep === 2 ? 1.06 : 0.92) *
      dmgScale;
    const hitX = this.x + this.facing * (isUppercut ? 32 : 42);
    const hitY = isUppercut ? this.centerY - 16 : isMeteor ? this.centerY + 14 : this.centerY;

    const atkForceScale = (0.75 + (this.data.baseStats.atk / 100) * 0.3) * knockScale;
    let knockX = this.facing * 145 * atkForceScale;
    let knockY = -75;

    if (isUppercut) {
      knockX = this.facing * 110 * knockScale;
      knockY = -520;
    } else if (isMeteor) {
      knockX = this.facing * 240 * knockScale;
      knockY = 460;
    } else if (isFinisher) {
      knockX = this.facing * 375 * atkForceScale;
      knockY = -185 - chargeRatio * 55;
    }

    const tilt = isUppercut ? -0.65 : isMeteor ? 0.65 : this.comboStep === 1 ? -0.25 : 0.28;
    match.vfx.spawnSlash(
      this.x + this.facing * 24,
      hitY,
      this.facing,
      (isFinisher ? 52 : 40) * (1 + chargeRatio * 0.38),
      isCharged ? '#fde047' : this.data.color,
      tilt
    );
    if (isCharged) {
      match.vfx.spawnShockwave(hitX, hitY, 72 + chargeRatio * 36, this.data.color, 5, 0.22);
      match.vfx.spawnBurst(hitX, hitY, 10, { color: '#fde047', speedMax: 210 });
    } else if (this.data.type === 'grass' || this.data.type === 'fire' || this.data.type === 'electric' || this.data.type === 'fighting') {
      match.vfx.spawnBurst(hitX, hitY, isFinisher ? 7 : 3, { color: this.data.color, speedMax: 130 });
    }

    match.checkMeleeHitbox(this, {
      x: hitX,
      y: hitY,
      radius: (isFinisher ? 58 : 48) * (1 + chargeRatio * 0.32),
      damage: basePower,
      category: 'physical',
      isCloseMelee: true,
      knockX,
      knockY,
      hitstun: (isFinisher ? 0.27 : 0.15) + chargeRatio * 0.1,
      heavy: isFinisher || isCharged,
      type: this.data.type,
    });
  }

  performSpecial(match, moveDir, chargeRatio = 0) {
    if (moveDir !== 0) this.facing = moveDir;

    const move = this.data.moves.special;
    const spCdMult =
      this.passiveActive && (this.data.passive?.kind === 'speed' || this.data.passive?.kind === 'boost')
        ? 0.65
        : 1.0;
    this.specialCooldown = move.cooldown * spCdMult;
    this.attackAnimTimer = 0.28 / Math.max(0.85, this.getAttackSpeedMultiplier() * 0.9);
    this.state = 'shoot';
    this.actionAnim = '';
    this.setActionAnim('shoot');

    const id = this.data.lineId || this.data.id;
    const cat = move.category || 'special';
    const dir = this.facing;
    const ox = this.x + dir * (this.width * 0.62);
    const oy = this.y - (this.data.muzzleY || this.height * 0.58);
    const projSpdMult = (0.86 + (this.data.baseStats.spe / 100) * 0.16) * (1 + chargeRatio * 0.24);
    const armorPushBonus = this.passiveActive && this.data.passive?.kind === 'armor' ? 1.28 : 1.0;
    const dmgMult = 1 + chargeRatio * 0.72;
    const knockMult = 1 + chargeRatio * 0.42;
    const radMult = 1 + chargeRatio * 0.4;

    if (chargeRatio >= 0.25) {
      match.vfx.spawnShockwave(ox, oy, 54 + chargeRatio * 30, this.data.color, 4, 0.2);
      match.vfx.spawnBurst(ox, oy, 8, { color: '#fde047', speedMax: 180 });
    }

    const origSpawn = match.spawnProjectile.bind(match);
    const spawnScaled = (owner, proj) =>
      origSpawn(owner, {
        ...proj,
        damage: Math.round((proj.damage || move.power) * dmgMult),
        radius: Math.round((proj.radius || 16) * radMult),
        knockX: Math.round((proj.knockX || dir * 340) * knockMult),
        knockY: Math.round((proj.knockY || -110) * (1 + chargeRatio * 0.2)),
        hitstun: (proj.hitstun || 0.22) + chargeRatio * 0.08,
      });
    const prevSpawn = match.spawnProjectile;
    match.spawnProjectile = spawnScaled;

    // Todos los ataques a distancia empujan visiblemente al rival hacia atrás al impactar
    if (id === 'pikachu') {
      audio.play('electric');
      match.spawnProjectile(this, {
        kind: 'electric',
        category: cat,
        x: ox,
        y: oy,
        vx: dir * 750 * projSpdMult,
        vy: 0,
        radius: 16,
        damage: move.power,
        color: '#facc15',
        coreColor: '#ffffff',
        knockX: dir * 340,
        knockY: -105,
        hitstun: 0.22,
        life: 1.5,
      });
    } else if (id === 'charizard') {
      audio.play('fire');
      match.vfx.spawnBurst(ox, oy, 7, { color: '#f97316', speedMax: 140 });
      match.spawnProjectile(this, {
        kind: 'fireball',
        category: cat,
        x: ox,
        y: oy,
        vx: dir * 645 * projSpdMult,
        vy: 0,
        radius: 20,
        damage: move.power,
        color: '#f97316',
        coreColor: '#fef08a',
        knockX: dir * 380,
        knockY: -120,
        hitstun: 0.24,
        burn: 2.5,
        explodeRadius: 48,
        life: 1.5,
      });
    } else if (id === 'venusaur') {
      audio.play('water');
      [0, 1].forEach((idx) => {
        setTimeout(() => {
          if (match.isDisposed || this.hp <= 0) return;
          match.spawnProjectile(this, {
            kind: 'leaf',
            category: cat,
            x: this.x + this.facing * 28,
            y: oy + (idx === 0 ? -4 : 5),
            vx: this.facing * 700 * projSpdMult,
            vy: 0,
            radius: 15,
            damage: move.power,
            color: '#22c55e',
            coreColor: '#bbf7d0',
            knockX: this.facing * 280,
            knockY: -95,
            hitstun: 0.2,
            shuriken: true,
            life: 1.4,
          });
        }, idx * 80);
      });
    } else if (id === 'blastoise') {
      audio.play('water');
      match.vfx.spawnBurst(ox, oy, 8, { color: '#38bdf8', speedMax: 150 });
      match.spawnProjectile(this, {
        kind: 'aura',
        category: cat,
        x: ox,
        y: oy,
        vx: dir * 670 * projSpdMult,
        vy: 0,
        radius: 21,
        damage: move.power,
        color: '#3b82f6',
        coreColor: '#e0f2fe',
        knockX: dir * 430 * armorPushBonus,
        knockY: -125,
        hitstun: 0.26,
        life: 1.5,
      });
    } else if (id === 'alakazam') {
      audio.play('psychic');
      match.spawnProjectile(this, {
        kind: 'psychic',
        category: cat,
        x: ox,
        y: oy,
        vx: dir * 770 * projSpdMult,
        vy: 0,
        radius: 18,
        damage: move.power,
        color: '#eab308',
        coreColor: '#fef08a',
        knockX: dir * 360,
        knockY: -115,
        hitstun: 0.23,
        homing: 1.6,
        life: 1.5,
      });
    } else if (id === 'machamp') {
      audio.play('hitHeavy');
      match.spawnProjectile(this, {
        kind: 'fist',
        category: cat,
        x: ox,
        y: oy - 2,
        vx: dir * 610 * projSpdMult,
        vy: 0,
        radius: 21,
        damage: move.power,
        color: '#f59e0b',
        coreColor: '#fef3c7',
        knockX: dir * 430,
        knockY: -145,
        hitstun: 0.27,
        life: 1.5,
      });
    } else if (id === 'gengar') {
      audio.play('ghost');
      match.vfx.spawnBurst(ox, oy, 7, { color: '#a855f7', speedMax: 150 });
      match.spawnProjectile(this, {
        kind: 'shadow',
        category: cat,
        x: ox,
        y: oy,
        vx: dir * 615 * projSpdMult,
        vy: 0,
        radius: 22,
        damage: move.power,
        color: '#9333ea',
        coreColor: '#f43f5e',
        knockX: dir * 380,
        knockY: -120,
        hitstun: 0.24,
        slow: 2.4,
        life: 1.7,
      });
    } else if (id === 'dragonite') {
      audio.play('aura');
      match.spawnProjectile(this, {
        kind: 'fireball',
        category: cat,
        x: ox,
        y: oy,
        vx: dir * 655 * projSpdMult,
        vy: 0,
        radius: 20,
        damage: move.power,
        color: '#fb923c',
        coreColor: '#38bdf8',
        knockX: dir * 395,
        knockY: -125,
        hitstun: 0.24,
        life: 1.6,
      });
    } else if (id === 'mewtwo') {
      audio.play('psychic');
      [-1, 1].forEach((waveSign) => {
        match.spawnProjectile(this, {
          kind: 'psychic',
          category: cat,
          x: ox,
          y: oy,
          vx: dir * 660 * projSpdMult,
          vy: 0,
          radius: 14,
          damage: move.power,
          color: '#d946ef',
          coreColor: '#ffffff',
          knockX: dir * 330,
          knockY: -110,
          hitstun: 0.22,
          waveSign,
          life: 1.6,
        });
      });
    } else if (id === 'scizor') {
      audio.play('dash');
      match.spawnProjectile(this, {
        kind: 'shuriken',
        category: cat,
        x: ox,
        y: oy,
        vx: dir * 720 * projSpdMult,
        vy: 0,
        radius: 17,
        damage: move.power,
        color: '#ef4444',
        coreColor: '#f8fafc',
        knockX: dir * 365,
        knockY: -110,
        hitstun: 0.23,
        shuriken: true,
        life: 1.3,
      });
    } else if (id === 'sceptile') {
      audio.play('aura');
      match.spawnProjectile(this, {
        kind: 'leaf',
        category: cat,
        x: ox,
        y: oy,
        vx: dir * 735 * projSpdMult,
        vy: 0,
        radius: 18,
        damage: move.power,
        color: '#4ade80',
        coreColor: '#fef08a',
        knockX: dir * 355,
        knockY: -110,
        hitstun: 0.22,
        shuriken: true,
        life: 1.5,
      });
    } else if (id === 'blaziken') {
      audio.play('fire');
      match.spawnProjectile(this, {
        kind: 'fireball',
        category: cat,
        x: ox,
        y: oy,
        vx: dir * 680 * projSpdMult,
        vy: 0,
        radius: 19,
        damage: move.power,
        color: '#ef4444',
        coreColor: '#fde047',
        knockX: dir * 360,
        knockY: -120,
        hitstun: 0.23,
        burn: 2.0,
        life: 1.4,
      });
    } else if (id === 'gardevoir') {
      audio.play('psychic');
      match.spawnProjectile(this, {
        kind: 'psychic',
        category: cat,
        x: ox,
        y: oy - 3,
        vx: dir * 595 * projSpdMult,
        vy: -30,
        gravity: 65,
        radius: 20,
        damage: move.power,
        color: '#f472b6',
        coreColor: '#ffffff',
        knockX: dir * 390,
        knockY: -135,
        hitstun: 0.25,
        explodeRadius: 68,
        life: 1.6,
      });
    } else if (id === 'garchomp') {
      audio.play('fire');
      match.spawnProjectile(this, {
        kind: 'fireball',
        category: cat,
        x: ox,
        y: oy,
        vx: dir * 705 * projSpdMult,
        vy: 0,
        radius: 19,
        damage: move.power,
        color: '#6366f1',
        coreColor: '#fde047',
        knockX: dir * 390,
        knockY: -120,
        hitstun: 0.24,
        life: 1.4,
      });
    } else if (id === 'lucario') {
      audio.play('aura');
      match.spawnProjectile(this, {
        kind: 'aura',
        category: cat,
        x: ox,
        y: oy,
        vx: dir * 685 * projSpdMult,
        vy: 0,
        radius: 18,
        damage: move.power,
        color: '#38bdf8',
        coreColor: '#e0f2fe',
        knockX: dir * 365,
        knockY: -120,
        hitstun: 0.23,
        homing: 1.8,
        life: 1.6,
      });
    } else if (id === 'greninja') {
      audio.play('water');
      [0, 1, 2].forEach((idx) => {
        setTimeout(() => {
          if (match.isDisposed || this.hp <= 0) return;
          match.spawnProjectile(this, {
            kind: 'shuriken',
            category: cat,
            x: this.x + this.facing * 26,
            y: oy + (idx - 1) * 7,
            vx: this.facing * 810 * projSpdMult,
            vy: (idx - 1) * 22,
            radius: 13,
            damage: move.power,
            color: '#38bdf8',
            coreColor: '#ffffff',
            knockX: this.facing * 235,
            knockY: -80,
            hitstun: 0.18,
            shuriken: true,
            life: 1.3,
          });
        }, idx * 58);
      });
    }
    match.spawnProjectile = prevSpawn;
  }

  // Ultimate equilibrada con breve carga (0.24s) para que el rival pueda cubrirse o esquivarla
  performUltimate(match) {
    this.ultimateUsed = true;
    this.ultimateCharge = 0;
    this.invulnTimer = 0.42;
    this.attackAnimTimer = 0.52;
    this.state = 'shoot';
    this.actionAnim = '';
    this.setActionAnim('shoot');

    const move = this.data.moves.ultimate;
    const ultCat = move.category || 'special';
    const rival = match.getOpponent(this);
    const id = this.data.lineId || this.data.id;
    const dir = rival ? (rival.x >= this.x ? 1 : -1) : this.facing;
    this.facing = dir;

    audio.play('ultimate');
    match.vfx.spawnShockwave(this.x, this.centerY, 115, this.data.color, 6, 0.28);
    match.vfx.spawnBurst(this.x, this.centerY, 16, { color: this.data.color, speedMax: 280 });
    match.vfx.spawnText(this.x, this.y - this.height - 20, `★ ${move.name} ★`, '#fde047', 1.02);

    // Breve anticipación (240ms) para que no sea golpe instantáneo imposible de bloquear
    setTimeout(() => {
      if (match.isDisposed || this.isFainted || this.hp <= 0) return;
      match.vfx.addShake(10, 0.25);

      if (move.style === 'melee' || id === 'machamp' || id === 'blaziken' || id === 'scizor' || id === 'garchomp') {
        // Ultimate MELEE personalizada: embestida veloz + ráfaga de golpes cuerpo a cuerpo / impacto sísmico
        const targetDist = rival ? Math.min(260, Math.abs(rival.x - this.x) - 24) : 140;
        this.x = Math.max(
          match.stage.wallLeft + 42,
          Math.min(match.stage.wallRight - 42, this.x + dir * Math.max(55, targetDist))
        );
        if (rival) this.y = Math.min(this.y, rival.y);
        this.state = 'attack2';
        this.actionAnim = '';
        this.setActionAnim('attack2');

        [0, 1, 2].forEach((hitIdx) => {
          setTimeout(() => {
            if (match.isDisposed || this.isFainted || this.hp <= 0) return;
            const isLast = hitIdx === 2;
            audio.play(isLast ? 'hitHeavy' : 'hitLight');
            match.vfx.spawnSlash(
              this.x + dir * 34,
              this.centerY + (hitIdx - 1) * 14,
              dir,
              isLast ? 76 : 54,
              this.data.color,
              (hitIdx - 1) * 0.45
            );
            if (isLast) {
              match.vfx.spawnShockwave(this.x + dir * 38, this.centerY, 130, this.data.color, 6, 0.32);
            }
            match.checkMeleeHitbox(this, {
              x: this.x + dir * 42,
              y: this.centerY,
              radius: isLast ? 115 : 88,
              damage: move.power * (isLast ? 0.5 : 0.25),
              category: ultCat,
              isCloseMelee: true,
              knockX: dir * (isLast ? 510 : 120),
              knockY: isLast ? -310 : -90,
              hitstun: isLast ? 0.38 : 0.22,
              heavy: isLast,
              burn: id === 'blaziken' && isLast ? 2.5 : 0,
              type: this.data.type,
            });
          }, hitIdx * 95);
        });
      } else if (id === 'pikachu' || id === 'dragonite') {
        const col = id === 'pikachu' ? '#facc15' : '#fb923c';
        const targetsX = rival ? [this.x + dir * 125, rival.x] : [this.x + dir * 190];
        targetsX.forEach((tx, idx) => {
          setTimeout(() => {
            if (match.isDisposed) return;
            audio.play(id === 'pikachu' ? 'electric' : 'fire');
            match.vfx.spawnBeam(tx, 35, tx, match.stage.groundY, 48, col, '#ffffff', 0.38);
            match.checkMeleeHitbox(this, {
              x: tx,
              y: match.stage.groundY - 110,
              radius: 105,
              damage: move.power * (idx === 1 ? 0.62 : 0.38),
              category: ultCat,
              knockX: dir * 440,
              knockY: -280,
              hitstun: 0.34,
              heavy: true,
              type: this.data.type,
            });
          }, idx * 105);
        });
      } else if (id === 'charizard') {
        audio.play('fire');
        for (let i = 0; i <= 2; i++) {
          const pillarX = this.x + dir * (85 + i * 95);
          match.vfx.spawnBeam(pillarX, match.stage.groundY, pillarX, 175, 44, this.data.color, '#fef08a', 0.4);
        }
        match.checkMeleeHitbox(this, {
          x: this.x + dir * 165,
          y: this.centerY - 15,
          radius: 185,
          damage: move.power,
          category: ultCat,
          knockX: dir * 470,
          knockY: -300,
          hitstun: 0.36,
          heavy: true,
          burn: 3.0,
          type: this.data.type,
        });
      } else if (id === 'lucario' || id === 'venusaur' || id === 'blastoise' || id === 'sceptile') {
        audio.play('aura');
        const endX = dir > 0 ? match.stage.wallRight : match.stage.wallLeft;
        match.vfx.spawnBeam(this.x + dir * 30, this.centerY, endX, this.centerY, 58, this.data.color, '#ffffff', 0.44);
        const enemies = match.getEnemiesOf ? match.getEnemiesOf(this) : rival ? [rival] : [];
        for (const enemy of enemies) {
          const inFront = dir > 0 ? enemy.x >= this.x - 15 : enemy.x <= this.x + 15;
          if (inFront && Math.abs(enemy.centerY - this.centerY) < 95) {
            match.applyAttackHit(this, enemy, {
              damage: move.power,
              category: ultCat,
              knockX: dir * 490,
              knockY: -250,
              hitstun: 0.35,
              heavy: true,
              type: this.data.type,
            });
          }
        }
      } else if (id === 'greninja') {
        audio.play('water');
        const targetY = rival ? rival.centerY - this.centerY + 20 : 60;
        const dist = rival ? Math.max(180, Math.abs(rival.x - this.x)) : 380;
        match.spawnProjectile(this, {
          kind: 'shuriken',
          category: ultCat,
          x: this.x + dir * 32,
          y: this.centerY - 14,
          vx: dir * 780,
          vy: (targetY / dist) * 780 * 0.42,
          radius: 36,
          damage: move.power,
          color: '#38bdf8',
          coreColor: '#fde047',
          knockX: dir * 470,
          knockY: -280,
          shuriken: true,
          explodeRadius: 115,
          life: 1.8,
        });
      } else {
        // Gengar, Gardevoir, Mewtwo, Alakazam
        audio.play('psychic');
        const cx = rival ? rival.x : this.x + dir * 210;
        const cy = rival ? rival.centerY : this.centerY;
        match.vfx.spawnShockwave(cx, cy, 165, this.data.color, 7, 0.38);
        match.vfx.spawnBurst(cx, cy, 20, { color: this.data.color, speedMax: 340 });
        match.checkMeleeHitbox(this, {
          x: cx,
          y: cy,
          radius: 165,
          damage: move.power,
          category: ultCat,
          knockX: dir * 460,
          knockY: -290,
          hitstun: 0.36,
          heavy: true,
          type: this.data.type,
        });
      }
    }, 240);
  }

  applyPhysics(dt, match) {
    const stage = match.stage;
    const prevY = this.y;

    const gMult = stage.gravityMult * (this.data.floatGravity || 1.0);
    this.vy += BASE_GRAVITY * gMult * dt;
    this.vy = Math.min(this.vy, 1100);

    if (stage.hazardType === 'wind' && match.hazardState.windActive && !this.isFainted && !isFighterImmuneToStage(this, stage)) {
      this.vx += match.hazardState.windDir * 280 * dt;
    }

    if (stage.updraft && !this.isFainted && this.x >= stage.updraft.x && this.x <= stage.updraft.x + stage.updraft.w) {
      this.vy = Math.max(-440, this.vy - stage.updraft.force * dt);
      if (this.vy < -40) this.onGround = false;
    }

    if (stage.conveyorSpeed && this.onGround && this.y >= stage.groundY - 2 && this.x > 420 && this.x < 860) {
      this.x += stage.conveyorSpeed * dt;
    }

    this.x += this.vx * dt;
    this.y += this.vy * dt;

    if (stage.hasPortals && !this.isFainted && this.portalCooldown <= 0 && this.y > 460) {
      if (this.x < stage.wallLeft + 34) {
        this.x = stage.wallRight - 46;
        this.portalCooldown = 0.75;
        audio.play('ghost');
        match.vfx.spawnShockwave(this.x, this.centerY, 60, '#38bdf8', 5, 0.22);
      } else if (this.x > stage.wallRight - 34) {
        this.x = stage.wallLeft + 46;
        this.portalCooldown = 0.75;
        audio.play('ghost');
        match.vfx.spawnShockwave(this.x, this.centerY, 60, '#d946ef', 5, 0.22);
      }
    }

    const halfW = this.width * 0.5;
    if (this.x - halfW < stage.wallLeft) {
      this.x = stage.wallLeft + halfW;
      if (this.hitstunTimer > 0 && Math.abs(this.vx) > 450) {
        this.vx = 260;
        this.vy = -180;
        audio.play('wallBounce');
      } else {
        this.vx = 0;
      }
    } else if (this.x + halfW > stage.wallRight) {
      this.x = stage.wallRight - halfW;
      if (this.hitstunTimer > 0 && Math.abs(this.vx) > 450) {
        this.vx = -260;
        this.vy = -180;
        audio.play('wallBounce');
      } else {
        this.vx = 0;
      }
    }

    if (this.y - this.height < 45) {
      this.y = 45 + this.height;
      if (this.vy < 0) this.vy = 0;
    }

    this.onGround = false;
    if (this.vy >= 0 && this.dropThroughTimer <= 0) {
      for (const p of match.platforms) {
        const withinX = this.x + halfW * 0.7 > p.x && this.x - halfW * 0.7 < p.x + p.w;
        if (withinX && prevY <= p.y + 10 && this.y >= p.y) {
          this.y = p.y;
          if (p.bouncy && !this.isFainted) {
            this.vy = -760;
            this.jumpsLeft = this.data.maxJumps;
            audio.play('doubleJump');
          } else {
            this.vy = 0;
            this.onGround = true;
            this.jumpsLeft = this.data.maxJumps;
            if (p.dx) this.x += p.dx;
          }
          break;
        }
      }
    }

    const groundBroken = match.isGroundBrokenAt ? match.isGroundBrokenAt(this.x) : false;

    if (this.y >= stage.groundY && !groundBroken && prevY <= stage.groundY + 26) {
      this.y = stage.groundY;

      let touchedLava = false;
      if (stage.lavaZones && !this.isFainted && this.invulnTimer <= 0) {
        for (const lz of stage.lavaZones) {
          if (this.x >= lz.x && this.x <= lz.x + lz.w) {
            touchedLava = true;
            break;
          }
        }
      }

      if (touchedLava && !isFighterImmuneToStage(this, stage)) {
        this.vy = -620;
        this.vx = (this.x < 640 ? 1 : -1) * 250;
        this.onGround = false;
        this.jumpsLeft = this.data.maxJumps - 1;
        this.takeEnvironmentalDamage(45, '¡LAVA!', '#f97316', match);
        this.burnTimer = 2.0;
      } else {
        if (touchedLava && isFighterImmuneToStage(this, stage) && this.immuneNoticeCd <= 0) {
          this.immuneNoticeCd = 1.6;
          match.vfx.spawnText(this.x, this.y - this.height - 10, 'INMUNE (FUEGO)', '#fb923c', 0.85);
        }
        let hitPad = null;
        if (stage.jumpPads && !this.isFainted) {
          for (const jp of stage.jumpPads) {
            if (this.x >= jp.x && this.x <= jp.x + jp.w) {
              hitPad = jp;
              break;
            }
          }
        }
        if (hitPad) {
          this.vy = -hitPad.force;
          this.onGround = false;
          this.jumpsLeft = this.data.maxJumps;
          audio.play('doubleJump');
          match.vfx.spawnShockwave(this.x, stage.groundY, 58, '#38bdf8', 4, 0.24);
        } else {
          this.vy = 0;
          this.onGround = true;
          this.jumpsLeft = this.data.maxJumps;
        }
      }
    } else if (groundBroken && this.y > 750 && !this.isFainted) {
      // Cayó al abismo al desmoronarse el suelo en los últimos 15 segundos
      this.hp = 0;
      this.syncUltimateBar();
      match.vfx.spawnText(this.x, 660, '¡AL ABISMO!', '#ef4444', 1.1);
      this.triggerFaint(match);
    }
  }

  updateAnimationState() {
    if (this.isFainted) {
      this.state = 'faint';
      this.setActionAnim('faint');
    } else if (this.hitstunTimer > 0) {
      this.state = 'hurt';
      this.setActionAnim('hurt');
    } else if (this.attackAnimTimer > 0) {
      this.setActionAnim(this.state);
    } else if (this.chargeKind) {
      this.state = 'guard';
      this.setActionAnim('guard');
    } else if (this.guarding) {
      this.state = 'guard';
      this.setActionAnim('guard');
    } else if (!this.onGround) {
      this.state = 'jump';
      this.setActionAnim('jump');
    } else if (Math.abs(this.vx) > 35) {
      this.state = 'walk';
      this.setActionAnim('walk');
    } else {
      this.state = 'idle';
      this.setActionAnim('idle');
    }
  }

  takeEnvironmentalDamage(amount, label, color, match) {
    if (this.invulnTimer > 0 || !match.canControl || this.isFainted) return;
    if (isFighterImmuneToStage(this, match.stage)) {
      if (this.immuneNoticeCd <= 0) {
        this.immuneNoticeCd = 1.6;
        match.vfx.spawnText(this.x, this.y - this.height - 10, 'INMUNE', '#a7f3d0', 0.85);
      }
      return;
    }
    this.hp = Math.max(0, this.hp - amount);
    this.syncUltimateBar();
    this.invulnTimer = 0.6;
    this.hitstunTimer = 0.2;
    this.hitFlash = 0.9;
    audio.play('fire');
    match.vfx.addShake(7, 0.14);
    match.vfx.spawnBurst(this.x, this.centerY, 12, { color });
    match.vfx.spawnText(this.x, this.y - this.height - 10, `${label} -${amount}`, color, 0.95);
    if (this.hp <= 0) {
      this.triggerFaint(match);
    }
  }

  receiveHit(attacker, attackInfo, match) {
    if (this.invulnTimer > 0 || this.hp <= 0 || this.isFainted) return false;

    const category = attackInfo.category || 'physical';
    let statRatio = 1.0;
    if (attacker && attacker.data?.baseStats && this.data?.baseStats) {
      if (category === 'special') {
        const spa = attacker.data.baseStats.spa;
        const spd = this.data.baseStats.spd;
        statRatio = (spa / 100) * Math.pow(75 / spd, 0.55);
      } else {
        const atk = attacker.data.baseStats.atk;
        const def = this.data.baseStats.def;
        statRatio = (atk / 92) * Math.pow(75 / def, 0.55);
      }
    }

    const atkMult = attacker ? attacker.getDamageMultiplier() : 1;
    const typeMult = attackInfo.type ? getTypeMultiplier(attackInfo.type, this.data.type) : 1;
    const pKind = this.passiveActive ? this.data.passive?.kind : null;
    const defPassiveMult =
      pKind === 'armor' ? 0.8 : pKind === 'teleport_shield' || pKind === 'flight_armor' ? 0.85 : 1.0;

    const rawScaledDmg =
      attackInfo.damage * GLOBAL_RESILIENCE * statRatio * atkMult * typeMult * defPassiveMult;

    if (this.guarding) {
      const blockedDmg = Math.max(3, Math.round(rawScaledDmg * 0.2));
      this.hp = Math.max(1, this.hp - blockedDmg);
      this.syncUltimateBar();
      // Incluso cubriéndose, los ataques a distancia o fuertes empujan ligeramente hacia atrás
      this.vx = (attackInfo.knockX || 0) * 0.34;
      audio.play('shield');
      match.vfx.spawnShockwave(this.x, this.centerY, 44, '#38bdf8', 4, 0.18);
      match.vfx.spawnText(this.x, this.y - this.height - 12, `BLOQUEO -${blockedDmg}`, '#7dd3fc', 0.85);
      return false;
    }

    const finalDmg = Math.max(5, Math.round(rawScaledDmg));
    this.hp = Math.max(0, this.hp - finalDmg);
    this.syncUltimateBar();
    this.hitFlash = 1.0;

    // Pasiva de Gengar: absorbe vida con Bola Sombra
    if (attacker && attacker.passiveActive && attacker.data.passive?.kind === 'drain' && category === 'special') {
      attacker.hp = Math.min(attacker.maxHp, attacker.hp + 24);
    }

    // Pasiva de Garchomp: Piel Tosca devuelve daño a quien golpee cuerpo a cuerpo
    if (pKind === 'thorns' && attackInfo.isCloseMelee && attacker && attacker.hp > 20) {
      attacker.hp = Math.max(1, attacker.hp - 18);
      match.vfx.spawnText(attacker.x, attacker.y - attacker.height - 10, '-18 PIEL TOSCA', '#fb7185', 0.82);
    }

    const weightDiv = this.data.weight || 1.0;
    this.vx = (attackInfo.knockX || 0) / weightDiv;
    this.vy = (attackInfo.knockY || -100) / weightDiv;
    if (this.vy < -50) this.onGround = false;

    this.hitstunTimer = attackInfo.hitstun || 0.2;

    if (attackInfo.burn) this.burnTimer = Math.max(this.burnTimer, attackInfo.burn);
    if (attackInfo.slow) this.slowTimer = Math.max(this.slowTimer, attackInfo.slow);

    if (attacker) {
      attacker.comboHitsDisplay++;
      attacker.comboDisplayTimer = 1.8;
    }

    audio.play(attackInfo.heavy || finalDmg >= 85 ? 'hitHeavy' : 'hitLight');
    if (attackInfo.heavy || finalDmg >= 90) {
      match.triggerHitstop(0.02);
      match.vfx.addShake(8, 0.15);
    } else {
      match.vfx.addShake(4, 0.08);
    }

    match.vfx.spawnBurst(this.x, this.centerY, attackInfo.heavy ? 14 : 8, {
      color: attacker ? attacker.data.color : '#fde047',
      speedMax: attackInfo.heavy ? 280 : 190,
    });

    const dmgColor =
      typeMult > 1.05
        ? '#fb923c'
        : finalDmg >= 95
          ? '#fde047'
          : category === 'special'
            ? '#67e8f9'
            : '#ffffff';
    match.vfx.spawnText(this.x, this.y - this.height - 12, `${finalDmg}`, dmgColor, finalDmg >= 90 ? 1.12 : 0.94);

    if (this.hp <= 0) {
      if (attacker) attacker.koCount = (attacker.koCount || 0) + 1;
      this.triggerFaint(match);
    }

    return true;
  }
}

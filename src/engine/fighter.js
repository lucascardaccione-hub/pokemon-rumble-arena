// Luchador Pokémon para los 16 personajes:
// - Mayor vida y resistencia, Ultimates equilibradas (no ganan solas)
// - Empuje real en ataques de alcance (Z)
// - Estado de derrota (faint) + resurrección iluminada al volver el alma fantasmita en el siguiente round.

import { N3_CHARACTERS } from '../data/n3.js';
import { getPokemonById, getTypeMultiplier } from '../data/pokemon.js';
import { duelInput } from './duel.js';
import { isFighterImmuneToStage } from '../data/stages.js';
import { damageRatio, typeDamage, balancedHp, FURY_ULT_THRESHOLD, ULT_THRESHOLD } from './balance.js';
import {
  SIGNATURE_COOLDOWN_SECONDS,
  resolveTransformationForForm,
  getSignatureSkillForPokemon,
  getElementMeta,
  getAltSkinMeta,
  getAltUltimate,
  composeVisualFilter,
} from '../data/movesCatalog.js';
import { audio } from './audio.js';

const BASE_GRAVITY = 1850;
const GLOBAL_RESILIENCE = 0.88; // hace los combates más tácticos y duraderos

export class Fighter {
  static buildDataForForm(pokemonData, build = null) {
    const clonedMoves = {
      physical: { ...pokemonData.moves.physical },
      special: { ...pokemonData.moves.special },
      ultimate: { ...pokemonData.moves.ultimate },
    };
    const clonedData = {
      ...pokemonData,
      moves: clonedMoves,
    };

    // Con varias evoluciones posibles (Eevee, Tyrogue...), en cada pelea le toca una al azar
    if (pokemonData.evoOptions) {
      const next = getPokemonById(pokemonData.evoOptions[Math.floor(Math.random() * pokemonData.evoOptions.length)]);
      clonedData.nextEvoId = next.id;
      clonedData.nextEvoName = next.name;
    }

    if (pokemonData.exclusive) return clonedData; // sin MT, tipos alternativos ni aspectos

    if (build?.deltaType) {
      const dMeta = getElementMeta(build.deltaType);
      clonedData.naturalType = pokemonData.type;
      clonedData.type = build.deltaType;
      clonedData.secondaryType = null;
      clonedData.typeLabel = `${dMeta.icon} δ ${dMeta.label}`;
      clonedData.color = dMeta.color;
      clonedData.isDelta = true;
      clonedData.deltaIcon = dMeta.icon;
    }

    if (build?.altUlt && build.altUlt !== pokemonData.type) {
      clonedMoves.ultimate = getAltUltimate(clonedMoves.ultimate, build.altUlt) || clonedMoves.ultimate;
    }

    if (build?.physicalMove) {
      const pm = build.physicalMove;
      clonedMoves.physical = {
        ...clonedMoves.physical,
        name: pm.name,
        power: Math.round(clonedMoves.physical.power * (pm.powerMult || 1)),
        customMove: pm,
      };
    }
    if (build?.specialMove) {
      const sm = build.specialMove;
      clonedMoves.special = {
        ...clonedMoves.special,
        name: sm.name,
        power: Math.round(clonedMoves.special.power * (sm.powerMult || 1)),
        cooldown: Number((clonedMoves.special.cooldown * (sm.cdMult || 1)).toFixed(2)),
        customMove: sm,
      };
    }
    return clonedData;
  }

  constructor(pokemonData, slotIndex, spawn, facing = 1, isBoss = false, isShiny = false, extra = {}) {
    const build = extra.buildConfig || null;
    this.buildConfig = build;
    const clonedData = Fighter.buildDataForForm(pokemonData, build);

    this.data = clonedData;
    this.slot = slotIndex;
    this.team = extra.team !== undefined ? extra.team : slotIndex % 2;
    this.tagLabel = extra.label || (isBoss ? 'JEFE' : `J${slotIndex + 1}`);
    this.isLocalPlayer = Boolean(extra.isLocalPlayer);
    this.clientId = extra.clientId || null;
    this.isBoss = isBoss;
    this.bossPowerScale = extra.bossPowerScale || 1.0;
    this.raidPlayers = isBoss ? Math.max(0, Number(extra.raidPlayers) || 0) : 0;
    this.isShiny = isShiny && !clonedData.exclusive;
    this.altSkin = clonedData.exclusive ? null : build?.altSkin || extra.altSkin || null;
    this.altSkinMeta = getAltSkinMeta(this.altSkin);
    this.wildShinyProc = Boolean(build?.wildShinyProc);
    this.zMovesEnabled = extra.zMovesEnabled !== false;
    this.koCount = 0;

    this.baseVisualScale =
      this.raidPlayers >= 4
        ? 1.54
        : this.raidPlayers === 3
          ? 1.44
          : this.raidPlayers === 2
            ? 1.34
            : isBoss
              ? 1.18
              : 1.0;
    this.signatureSkill = getSignatureSkillForPokemon(this.data);
    this.signatureCooldown = 0;
    this.paralyzeTimer = 0;
    this.paralyzeStyle = 'electric';

    this.transformedMode = null; // null | 'mega' | 'primal' | 'gigamax' | 'dynamax'
    this.transformSpec = null;
    this.transformReady = false;
    this.transformTriggered = false;
    this.activeSpriteId = pokemonData.id;
    this.visualScaleMult = this.baseVisualScale;

    this.width = pokemonData.width;
    this.height = pokemonData.height;
    const raidHpMult =
      this.raidPlayers >= 4
        ? 4.35
        : this.raidPlayers === 3
          ? 3.25
          : this.raidPlayers === 2
            ? 2.2
            : isBoss
              ? 1.16 * this.bossPowerScale
              : 1;
    this.raidHpMult = raidHpMult;
    this.maxHp = Math.round(balancedHp(pokemonData.hp) * raidHpMult);

    // Evolución en Combate: EXCLUSIVA para Pokémon que inician en Fase Básica (evoStage === 0) y hasta +1 fase evolutiva máximo
    this.startedAsBasic = !isBoss && (pokemonData.evoStage || 0) === 0 && Boolean(clonedData.nextEvoId);
    this.canBattleEvolve = this.startedAsBasic;
    this.inBattleEvolved = false;
    this.battleEvoCharge = 0;
    this.activeMeleeSwing = null;

    this.resetForRound(spawn, facing, false);
  }

  get name() {
    const baseName = this.data.isDelta ? `δ ${this.data.name}` : this.data.name;
    if (this.transformedMode && this.transformSpec?.title) {
      return this.data.isDelta ? `δ ${this.transformSpec.title}` : this.transformSpec.title;
    }
    if (this.transformedMode === 'mega') return `Mega ${baseName}`;
    if (this.transformedMode === 'primal') return `${baseName} Primigenio`;
    if (this.transformedMode === 'gigamax') return `${baseName} Gigamax`;
    if (this.transformedMode === 'dynamax') return `${baseName} Dinamax`;
    return baseName;
  }

  get centerX() {
    return this.x;
  }

  get centerY() {
    return this.y - this.height * 0.55;
  }

  getVisualFilter() {
    return composeVisualFilter({
      altSkin: this.altSkinMeta || this.altSkin,
      deltaType: this.data?.isDelta ? this.data.type : null,
      naturalType: this.data?.naturalType || null,
      transformedMode: this.transformedMode,
    });
  }

  // Ditto: copia al rival (sin sus mega, gigamax ni dinamax) desde que arranca la ronda hasta que termina.
  // Conserva su nombre y su línea (la experiencia va para Ditto) y pega más fuerte.
  copyRival(source) {
    this.revertCopy();
    const form = source && getPokemonById(source.id);
    if (!form || form.id === 'ditto') return;
    this.homeData = this.data;
    this.homeSignature = this.signatureSkill;
    this.homeMaxHp = this.maxHp;
    const { name, lineId } = this.homeData;
    const moves = { physical: { ...source.moves.physical }, special: { ...source.moves.special }, ultimate: { ...source.moves.ultimate } };
    this.data = { ...source, moves, name, lineId, nextEvoId: null, nextEvoName: null, evoOptions: null };
    this.signatureSkill = getSignatureSkillForPokemon(source);
    this.activeSpriteId = form.id;
    this.width = form.width;
    this.height = form.height;
    this.maxHp = Math.round(balancedHp(form.hp) * (this.raidHpMult || 1));
    this.hp = this.maxHp;
    this.displayHp = this.maxHp;
    this.jumpsLeft = this.data.maxJumps;
    this.isMimic = true;
  }

  revertCopy() {
    if (!this.isMimic) return;
    this.data = this.homeData;
    this.signatureSkill = this.homeSignature;
    this.maxHp = this.homeMaxHp;
    this.width = this.data.width;
    this.height = this.data.height;
    this.activeSpriteId = this.data.id;
    this.isMimic = false;
  }

  resetForRound(spawn, facing = 1, playSoulRevive = false) {
    this.revertCopy();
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
    if (this.transformSpec?.bodyScale) {
      this.width = this.data.width;
      this.height = this.data.height;
    }
    this.transformedMode = null;
    this.transformSpec = null;
    this.transformReady = false;
    this.transformTriggered = false;
    this.activeSpriteId = this.data.id;
    this.visualScaleMult = this.baseVisualScale || 1.0;

    this.signatureCooldown = 0;
    this.paralyzeTimer = 0;
    this.paralyzeStyle = 'electric';

    this.isFainted = false;
    this.soulSpawned = false;
    // Si perdió el round anterior, inicia tendido mientras su alma fantasmita regresa y lo ilumina
    this.reviveDownTimer = playSoulRevive ? 0.92 : 0;
    this.fury = playSoulRevive; // Furia: perdió la ronda anterior
    this.reviveGlowTimer = 0;

    this.onGround = false;
    this.crouching = false;
    this.guarding = false;
    this.justGuardWindow = 0;
    this.jumpsLeft = this.data.maxJumps;
    this.dropThroughTimer = 0;

    this.comboStep = 0;
    this.comboResetTimer = 0;
    this.comboHitsDisplay = 0;
    this.comboDisplayTimer = 0;
    this.physComboHits = 0;
    this.physComboAccumDmg = 0;
    this.physComboTimer = 0;
    this.comboSpinTimer = 0;
    this.maxCombo = 0;
    this.totalDamageDealt = 0;

    this.physicalCooldown = 0;
    this.specialCooldown = 0;
    this.dashTimer = 0;
    this.dashDir = 0;

    this.state = playSoulRevive ? 'faint' : 'idle';
    this.actionAnim = playSoulRevive ? 'faint' : 'idle';
    this.actionAnimTime = 0;
    this.attackAnimTimer = 0;
    this.visualAnimTimer = 0;
    this.visualAnimState = this.actionAnim;
    this.jumpSquashTimer = 0;
    this.landSquashTimer = 0;
    this.airFlipTimer = 0;
    this.airFlipDir = 1;
    this.lungeTimer = 0;
    this.lungeMax = 0.24;
    this.lungeStyle = 'jab';
    this.afterimages = [];
    this.afterimageSampleCd = 0;
    this.stepDustCd = 0;
    this.hitstunTimer = 0;
    this.invulnTimer = 0;
    this.hitFlash = 0;
    this.portalCooldown = 0;

    this.burnTimer = 0;
    this.burnTick = 0;
    this.blackFlame = false;
    this.heavyTimer = 0;
    this.doomStrikes = [];
    this.doomStrikeCd = 1.2;
    this.slowTimer = 0;
    this.attackBuffTimer = 0;
    this.regenTick = 0;
    this.pushResistance = 0;
    this.immuneNoticeCd = 0;
    this.chargeKind = null;
    this.chargeTime = 0;
    this.chargeRatio = 0;
    this.activeMeleeSwing = null;

    // Tolerancia de golpes (Poise / Super-armadura): tanquea hasta 3 golpes normales sin ser empujado ni cortar carga
    this.poiseHits = 0;
    this.poiseResetTimer = 0;
    this.poiseFlash = 0;
    this.ultAwakeningShown = false;

    // Agarre y Revoleo direccional (V) + liberación moviendo Izquierda-Derecha-Izquierda-Derecha
    this.releaseAllGrabs();
    this.grabbingTarget = null;
    this.grabbedBy = null;
    this.grabHoldTimer = 0;
    this.grabCooldown = 0;
    this.grabTriedAt = -9;
    this.duel = null;
    this.grabAimX = 0;
    this.grabAimY = 0;
    this.prevGrabDown = false;
    this.escapeLastDir = 0;
    this.escapeWiggleCount = 0;
  }

  releaseAllGrabs() {
    if (this.grabbingTarget) {
      if (this.grabbingTarget.grabbedBy === this) {
        this.grabbingTarget.grabbedBy = null;
      }
      this.grabbingTarget = null;
    }
    if (this.grabbedBy) {
      if (this.grabbedBy.grabbingTarget === this) {
        this.grabbedBy.grabbingTarget = null;
      }
      this.grabbedBy = null;
    }
    this.grabHoldTimer = 0;
  }

  setActionAnim(nextAnim) {
    if (this.actionAnim !== nextAnim) {
      this.actionAnim = nextAnim;
      this.actionAnimTime = 0;
    }
  }

  triggerFaint(match = null) {
    if (this.isFainted) return;
    this.releaseAllGrabs();
    this.isFainted = true;
    this.chargeKind = null;
    this.chargeTime = 0;
    this.chargeRatio = 0;
    this.activeMeleeSwing = null;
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
    if (!this.zMovesEnabled || this.ultimateUsed) {
      this.ultimateUnlocked = false;
      this.ultimateCharge = 0;
      return;
    }
    const threshold = this.fury ? FURY_ULT_THRESHOLD : ULT_THRESHOLD;
    if (this.ultimateUnlocked || this.hp <= this.maxHp * threshold) {
      if (!this.ultimateUnlocked && this.hp > 0) {
        this.ultimateUnlocked = true;
      }
      this.ultimateCharge = 100;
      return;
    }
    const lostFraction = (this.maxHp - this.hp) / (this.maxHp * (1 - threshold));
    this.ultimateCharge = Math.max(0, Math.min(99, lostFraction * 100));
  }

  checkUltimateAwakening(match) {
    if (
      this.ultimateUnlocked &&
      !this.ultimateUsed &&
      !this.ultAwakeningShown &&
      this.hp > 0 &&
      !this.isFainted
    ) {
      if (match && !match.activeCutscene && match.phase === 'fight') {
        this.ultAwakeningShown = true;
        if (this.fury) match.vfx.spawnText(this.x, this.y - this.height - 34, '🔥 ¡FURIA!', '#fb923c', 1.2);
        if (match.triggerUltReadyCutscene) {
          match.triggerUltReadyCutscene(this);
        } else {
          audio.play('ultReadySurge');
        }
      }
    }
  }

  checkPassiveActivation(match) {
    if (!this.passiveActive && this.hp > 0 && this.hp <= this.maxHp * 0.5) {
      this.passiveActive = true;
      audio.play('passiveAwaken');
      if (match) {
        match.vfx.spawnShockwave(this.x, this.centerY, 105, this.data.color, 6, 0.34);
        match.vfx.spawnBurst(this.x, this.centerY, 22, { color: this.data.color, speedMax: 290 });
        match.vfx.spawnText(
          this.x,
          this.y - this.height - 20,
          `✦ ${this.data.passive.name.toUpperCase()} ✦`,
          this.data.color,
          1.0
        );
      }
    }

    // Desbloqueo del botón de Transformación (Mega / Primigenio / Gigamax / Dinamax):
    // con una evolución pendiente, el botón primero evoluciona (Grovyle -> Sceptile); la Mega viene después.
    // Se habilita en Round 2+ (o desde Round 1 si el combate es a 1 sola ronda / Modo Run) al bajar a <= 50% HP,
    // respetando estrictamente la forma exacta (ej. Riolu NO tiene Mega, solo Lucario tiene Mega Lucario).
    if (
      match &&
      match.phase === 'fight' &&
      !this.transformedMode &&
      !this.transformTriggered &&
      !this.transformReady &&
      !this.isMimic &&
      this.hp > 0 &&
      this.canAwaken(match)
    ) {
      const spec = this.getNextTransform(match.combatSettings);
      // El nombre y el sprite cambian juntos: el botón se habilita con el arte ya cargado
      if (spec && match.isFormArtReady(this, spec.spriteId || this.data.id)) {
        this.transformSpec = spec;
        this.transformReady = true;
      }
    }
  }

  getNextTransform(settings = {}) {
    const { nextEvoId, nextEvoName } = this.data;
    if (nextEvoId && !this.isBoss) {
      return { kind: 'evolve', title: nextEvoName, badge: '🧬 EVOLUCIÓN', spriteId: nextEvoId };
    }
    return resolveTransformationForForm(this.data, settings || {});
  }

  // Quien ya evolucionó en esta pelea solo puede transformarse si un rival lo hizo antes
  canAwaken(match) {
    if (this.inBattleEvolved && !this.data.nextEvoId) {
      return match.getEnemiesOf(this).some((e) => e.transformedMode);
    }
    return (match.roundNumber >= 2 || (match.roundsToWin || 2) <= 1) && this.hp <= this.maxHp * 0.5;
  }

  tryPerformTransformation(match) {
    if (
      !match ||
      match.phase !== 'fight' ||
      !this.transformReady ||
      this.transformedMode ||
      this.transformTriggered ||
      this.hp <= 0 ||
      this.isFainted ||
      match.activeCutscene
    ) {
      return false;
    }
    const spec = this.transformSpec || this.getNextTransform(match.combatSettings);
    if (!spec) {
      this.transformReady = false;
      return false;
    }
    if (spec.kind === 'evolve') return this.evolveInBattle(match, spec.spriteId);

    this.releaseAllGrabs();
    this.transformReady = false;
    this.transformTriggered = true;
    this.transformedMode = spec.kind; // 'mega' | 'primal' | 'gigamax' | 'dynamax'
    this.transformSpec = spec;
    this.activeSpriteId = spec.spriteId || this.data.id;
    this.visualScaleMult = Math.max(this.baseVisualScale || 1, spec.scale || 1.2);
    if (spec.bodyScale) {
      this.visualScaleMult = (this.baseVisualScale || 1) * spec.bodyScale;
      this.width = this.data.width * spec.bodyScale;
      this.height = this.data.height * spec.bodyScale;
    }
    this.hp = Math.min(this.maxHp, this.hp + Math.round(this.maxHp * 0.1));
    this.poiseHits = 0;
    this.paralyzeTimer = 0;
    this.invulnTimer = Math.max(this.invulnTimer, 0.55);
    this.syncUltimateBar();

    if (match.triggerTransformationCutscene) {
      match.triggerTransformationCutscene(this, spec.kind, spec);
    }
    return true;
  }

  getDamageMultiplier() {
    let mult = 1.0;
    if (this.raidPlayers >= 4) mult *= 1.36;
    else if (this.raidPlayers === 3) mult *= 1.25;
    else if (this.raidPlayers === 2) mult *= 1.14;
    else if (this.isBoss) mult *= 1.08 * (this.bossPowerScale || 1.0);
    if (this.trainingPower) mult *= this.trainingPower;
    if (this.isMimic) mult *= 1.25;
    if (this.transformSpec?.damageMult) mult *= this.transformSpec.damageMult;
    else if (this.transformedMode === 'mega' || this.transformedMode === 'primal') mult *= 1.22;
    else if (this.transformedMode === 'gigamax' || this.transformedMode === 'dynamax') mult *= 1.24;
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
    if (this.transformedMode === 'mega' || this.transformedMode === 'primal') mult *= 1.12;
    const ignoreSlow = this.passiveActive && this.data.passive?.kind === 'guts';
    if (this.slowTimer > 0 && !ignoreSlow) mult *= 0.76;
    if (this.pushResistance > 0) mult *= 0.55;
    if (this.heavyTimer > 0) mult *= 0.7;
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
    let animRate = 1.16;
    if (this.actionAnim === 'shoot') {
      animRate = 1.95 * this.getAttackSpeedMultiplier();
    } else if (this.actionAnim === 'attack1' || this.actionAnim === 'attack2') {
      animRate = 1.68 * this.getAttackSpeedMultiplier();
    } else if (this.actionAnim === 'walk') {
      animRate = Math.max(1.18, Math.min(2.35, (Math.abs(this.vx) / 195) * 1.68));
    } else if (this.actionAnim === 'jump') {
      animRate = 1.3;
    }
    this.actionAnimTime += dt * animRate;
    if (this.heavyTimer > 0) this.heavyTimer -= dt;
    this.displayHp += (this.hp - this.displayHp) * Math.min(1, dt * 9);

    if (this.visualAnimTimer > 0) this.visualAnimTimer = Math.max(0, this.visualAnimTimer - dt);
    if (this.jumpSquashTimer > 0) this.jumpSquashTimer = Math.max(0, this.jumpSquashTimer - dt);
    if (this.landSquashTimer > 0) this.landSquashTimer = Math.max(0, this.landSquashTimer - dt);
    if (this.airFlipTimer > 0) this.airFlipTimer = Math.max(0, this.airFlipTimer - dt);
    if (this.comboSpinTimer > 0) this.comboSpinTimer = Math.max(0, this.comboSpinTimer - dt);
    if (this.lungeTimer > 0) this.lungeTimer = Math.max(0, this.lungeTimer - dt);
    if (this.physComboTimer > 0) {
      this.physComboTimer -= dt;
      if (this.physComboTimer <= 0) {
        this.physComboHits = 0;
        this.physComboAccumDmg = 0;
      }
    }
    if (this.afterimageSampleCd > 0) this.afterimageSampleCd = Math.max(0, this.afterimageSampleCd - dt);
    if (this.stepDustCd > 0) this.stepDustCd = Math.max(0, this.stepDustCd - dt);

    for (let i = this.afterimages.length - 1; i >= 0; i--) {
      this.afterimages[i].life -= dt;
      if (this.afterimages[i].life <= 0) this.afterimages.splice(i, 1);
    }

    const wantAfterimage =
      !this.isFainted &&
      (this.dashTimer > 0 ||
        this.airFlipTimer > 0.08 ||
        (this.lungeTimer > 0 &&
          (this.lungeStyle === 'finisher' || this.lungeStyle === 'uppercut' || this.lungeStyle === 'meteor')) ||
        (this.hitstunTimer > 0 && Math.hypot(this.vx, this.vy) > 430));
    if (wantAfterimage && this.afterimageSampleCd <= 0) {
      this.afterimageSampleCd = 0.028;
      this.afterimages.push({
        x: this.x,
        y: this.y,
        anim: this.actionAnim,
        animTime: this.actionAnimTime,
        facing: this.facing,
        color: this.data.color,
        life: 0.16,
        maxLife: 0.16,
      });
      if (this.afterimages.length > 6) this.afterimages.shift();
    }

    if (
      !this.isFainted &&
      this.onGround &&
      Math.abs(this.vx) > 150 &&
      this.stepDustCd <= 0 &&
      match &&
      match.vfx &&
      match.vfx.spawnDustPuff
    ) {
      this.stepDustCd = 0.13;
      match.vfx.spawnDustPuff(this.x - Math.sign(this.vx) * 10, this.y, -Math.sign(this.vx), 0.78);
    }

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
    this.checkUltimateAwakening(match);
    this.checkBattleEvolution(dt, match);

    if (this.physicalCooldown > 0) this.physicalCooldown = Math.max(0, this.physicalCooldown - dt);
    if (this.specialCooldown > 0) this.specialCooldown = Math.max(0, this.specialCooldown - dt);
    if (this.signatureCooldown > 0) this.signatureCooldown = Math.max(0, this.signatureCooldown - dt);
    if (this.grabCooldown > 0) this.grabCooldown = Math.max(0, this.grabCooldown - dt);
    if (this.dashTimer > 0) this.dashTimer = Math.max(0, this.dashTimer - dt);
    if (this.dropThroughTimer > 0) this.dropThroughTimer = Math.max(0, this.dropThroughTimer - dt);
    if (this.invulnTimer > 0) this.invulnTimer = Math.max(0, this.invulnTimer - dt);
    if (this.hitFlash > 0) this.hitFlash = Math.max(0, this.hitFlash - dt * 5.5);
    if (this.poiseFlash > 0) this.poiseFlash = Math.max(0, this.poiseFlash - dt * 4.5);
    if (this.poiseResetTimer > 0) {
      this.poiseResetTimer -= dt;
      if (this.poiseResetTimer <= 0) this.poiseHits = 0;
    }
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
        this.hp = Math.max(1, this.hp - (this.blackFlame ? 14 : 10));
        match.vfx.spawnBurst(this.x, this.centerY, 3, { color: this.blackFlame ? '#3b0764' : '#f97316', speedMax: 100 });
      }
      if (this.burnTimer <= 0) this.blackFlame = false;
    }

    // En un duelo de poderes queda clavado en el lugar: solo cuenta cuántas veces pulsa
    if (this.duel) {
      duelInput(this, input);
      this.vx = 0;
      this.vy = 0;
      this.chargeKind = null;
      this.guarding = false;
      this.invulnTimer = Math.max(this.invulnTimer, 0.1);
      this.prevGrabDown = Boolean(input.grabDown);
      this.updateAnimationState();
      return;
    }

    // Si aprieta agarrar justo cuando lo agarran, los dos salen despedidos
    const holder = this.grabbedBy;
    if (holder && holder.grabbingTarget === this && holder.grabHoldTimer <= 0.2 && (input.grabBuffered || (input.grabDown && !this.prevGrabDown))) {
      input.consume('grab');
      match.grabClash(holder, this);
      this.prevGrabDown = Boolean(input.grabDown);
      this.applyPhysics(dt, match);
      this.updateAnimationState();
      return;
    }

    // Si este Pokémon está agarrado por un rival, puede liberarse moviendo Izquierda-Derecha-Izquierda-Derecha (4 alternancias)
    if (this.grabbedBy) {
      const g = this.grabbedBy;
      if (g.isFainted || g.hp <= 0 || g.grabbingTarget !== this || !match.canControl) {
        this.grabbedBy = null;
      } else {
        this.chargeKind = null;
        this.chargeTime = 0;
        this.chargeRatio = 0;
        this.guarding = false;
        this.dashTimer = 0;

        const dir = (input.right ? 1 : 0) - (input.left ? 1 : 0);
        let wiggleOffset = 0;
        if (dir !== 0 && dir !== this.escapeLastDir) {
          this.escapeLastDir = dir;
          this.escapeWiggleCount += 1;
          wiggleOffset = dir * 7;
          match.vfx.spawnBurst(this.x, this.centerY, 3, { color: '#fde047', speedMax: 120 });

          if (this.escapeWiggleCount >= 4) {
            const pushDir = g.facing || 1;
            g.grabbingTarget = null;
            g.grabHoldTimer = 0;
            g.grabCooldown = 0.7;
            g.vx = -pushDir * 210;

            this.grabbedBy = null;
            this.escapeWiggleCount = 0;
            this.escapeLastDir = 0;
            this.vx = pushDir * 255;
            this.vy = -210;
            this.onGround = false;
            this.invulnTimer = 0.28;
            match.vfx.spawnShockwave(this.x, this.centerY, 72, '#fde047', 5, 0.24);
            match.vfx.spawnText(this.x, this.y - this.height - 14, '¡LIBRE!', '#fde047', 0.95);
            this.prevGrabDown = Boolean(input.grabDown);
            return;
          }
        }

        this.x = Math.max(
          match.stage.wallLeft + 22,
          Math.min(match.stage.wallRight - 22, g.x + g.facing * (g.width * 0.62) + wiggleOffset)
        );
        this.y = g.y - 4;
        this.vx = 0;
        this.vy = 0;
        this.facing = -g.facing;
        this.state = 'hurt';
        this.setActionAnim('hurt');
        this.prevGrabDown = Boolean(input.grabDown);
        return;
      }
    }

    if (this.paralyzeTimer > 0) {
      this.releaseAllGrabs();
      this.paralyzeTimer = Math.max(0, this.paralyzeTimer - dt);
      this.chargeKind = null;
      this.chargeTime = 0;
      this.chargeRatio = 0;
      this.dashTimer = 0;
      this.crouching = false;
      this.guarding = false;
      this.vx *= Math.pow(0.02, dt);
      this.applyPhysics(dt, match);
      this.state = 'hurt';
      this.setActionAnim('hurt');
      return;
    }

    if (this.hitstunTimer > 0) {
      this.releaseAllGrabs();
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
      this.releaseAllGrabs();
      this.chargeKind = null;
      this.chargeTime = 0;
      this.chargeRatio = 0;
      this.vx *= 0.78;
      this.crouching = false;
      this.guarding = false;
    }

    this.prevGrabDown = Boolean(input.grabDown);
    this.applyPhysics(dt, match);
    this.updateActiveMeleeSwing(dt, match);
    this.updateAnimationState();
  }

  checkBattleEvolution(dt, match) {
    if (
      !this.canBattleEvolve ||
      this.inBattleEvolved ||
      !this.startedAsBasic ||
      this.hp <= 0 ||
      this.isFainted ||
      !match ||
      match.phase !== 'fight'
    ) {
      return;
    }
    this.battleEvoCharge = Math.min(100, (this.battleEvoCharge || 0) + dt * 2.5);
    if (
      this.battleEvoCharge >= 100 &&
      !match.activeCutscene &&
      !this.grabbedBy &&
      !this.grabbingTarget &&
      match.netRole !== 'guest' &&
      match.isFormArtReady(this, this.data.nextEvoId)
    ) {
      this.performInBattleEvolution(match);
    }
  }

  performInBattleEvolution(match) {
    // Regla estricta: solo Pokémon que comenzaron Básicos (evoStage 0) evolucionan en combate y ÚNICAMENTE +1 fase evolutiva
    const nextFormId = this.data.nextEvoId;
    if (!this.startedAsBasic || this.inBattleEvolved || !nextFormId) {
      this.canBattleEvolve = false;
      return false;
    }
    return this.evolveInBattle(match, nextFormId);
  }

  // Cambia a la fase siguiente en plena pelea (sola, al llenar la barra, o con el botón de transformación)
  // catchUp: evolución entre rondas para igualar al rival; no cuenta como la evolución propia del combate
  evolveInBattle(match, nextFormId, { catchUp = false } = {}) {
    const nextBase = getPokemonById(nextFormId);
    const prevName = this.name;
    const prevSpriteId = this.data.id;

    this.releaseAllGrabs();
    this.transformReady = false;
    this.transformSpec = null;
    this.inBattleEvolved = !catchUp;
    this.canBattleEvolve = false;
    if (catchUp) this.startedAsBasic = false;
    this.battleEvoCharge = catchUp ? 0 : 100;
    this.chargeKind = null;
    this.chargeTime = 0;
    this.chargeRatio = 0;
    this.activeMeleeSwing = null;

    this.data = Fighter.buildDataForForm(nextBase, this.buildConfig);
    this.signatureSkill = getSignatureSkillForPokemon(this.data);
    this.activeSpriteId = this.data.id;
    this.width = nextBase.width;
    this.height = nextBase.height;

    const oldMaxHp = this.maxHp;
    this.maxHp = Math.round(balancedHp(nextBase.hp) * (this.raidHpMult || 1));
    const hpGain = Math.max(0, this.maxHp - oldMaxHp) + Math.round(this.maxHp * 0.14);
    this.hp = Math.min(this.maxHp, this.hp + hpGain);
    this.displayHp = this.hp;
    this.jumpsLeft = Math.max(this.jumpsLeft, this.data.maxJumps);

    this.poiseHits = 0;
    this.paralyzeTimer = 0;
    this.hitstunTimer = 0;
    this.invulnTimer = Math.max(this.invulnTimer, 0.65);

    this.syncUltimateBar();
    this.checkPassiveActivation(match);

    if (match && match.triggerBattleEvolutionCutscene) {
      match.triggerBattleEvolutionCutscene(this, prevName, this.name, prevSpriteId);
    }
    return true;
  }

  updateActiveMeleeSwing(dt, match) {
    if (!this.activeMeleeSwing) return;
    if (this.isFainted || this.hp <= 0 || this.hitstunTimer > 0 || this.paralyzeTimer > 0) {
      this.activeMeleeSwing = null;
      return;
    }
    const sw = this.activeMeleeSwing;
    sw.timer -= dt;
    if (match && match.netRole !== 'guest') {
      const hx = this.x + this.facing * sw.offsetX;
      const hy = this.centerY + sw.offsetY;
      const enemies = match.getEnemiesOf ? match.getEnemiesOf(this) : [];
      for (const enemy of enemies) {
        if (sw.hitSlots.has(enemy.slot)) continue;
        const dist = match.meleeDistance(this, enemy, hx, hy);
        if (dist <= sw.radius + enemy.width * 0.54) {
          sw.hitSlots.add(enemy.slot);
          match.applyAttackHit(this, enemy, sw.payload);
        }
      }
      match.hitStageObjects?.(this, { x: hx, y: hy, radius: sw.radius, damage: sw.payload?.damage, slots: sw.hitSlots });
    }
    if (sw.timer <= 0) {
      this.activeMeleeSwing = null;
    }
  }

  handleActions(dt, input, match) {
    const moveDir = (input.right ? 1 : 0) - (input.left ? 1 : 0);

    // 0a. Manteniendo un Agarre (C): libertad total de movimiento y carga de daño hasta soltar o que el rival se libere
    if (this.grabbingTarget) {
      const target = this.grabbingTarget;
      if (target.isFainted || target.hp <= 0 || target.grabbedBy !== this) {
        this.grabbingTarget = null;
        this.grabHoldTimer = 0;
      } else {
        this.grabHoldTimer += dt;
        const aimY = (input.down ? 1 : 0) - (input.up ? 1 : 0);
        this.grabAimX = moveDir;
        this.grabAimY = aimY;

        // Libertad de movimiento mientras sostiene al rival (sin ir marcha atrás ni bloquearlo en el sitio)
        const carrySpeed = moveDir * this.data.speed * this.getSpeedMultiplier() * 0.86;
        const resp = moveDir === 0 && this.onGround ? 28 : 20;
        this.vx += (carrySpeed - this.vx) * Math.min(1, resp * dt);
        if (moveDir === 0 && this.onGround && Math.abs(this.vx) < 14) this.vx = 0;
        if (moveDir !== 0) this.facing = moveDir;

        if (input.downPressed && this.onGround && this.y < match.stage.groundY - 5) {
          this.dropThroughTimer = 0.22;
          this.onGround = false;
        }
        if (input.jumpBuffered && this.jumpsLeft > 0) {
          input.consume('jump');
          this.vy = -this.data.jumpForce * 0.88 * (this.heavyTimer > 0 ? 0.8 : 1);
          this.onGround = false;
          this.jumpsLeft--;
        }

        if (!input.grabDown) {
          this.executeGrabThrow(match);
        }
        return;
      }
    }

    // 0b. Mantener X o Z para cargar poder y liberar al soltar con mayor potencia
    if (this.chargeKind) {
      const stillHolding = this.chargeKind === 'physical' ? input.physicalDown : input.specialDown;
      if (moveDir !== 0) this.facing = moveDir;
      this.chargeTime = Math.min(1.05, this.chargeTime + dt);
      this.chargeRatio = Math.min(1, this.chargeTime / 0.95);
      // En toques rápidos (<0.15s) no frenar el movimiento ni cortar fluidez de desplazamiento
      if (this.chargeTime >= 0.15) {
        this.vx *= Math.pow(0.05, dt);
      }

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

    // 1. Cubrirse (con ventana de Escudo Perfecto / Just-Guard en los primeros 0.20s)
    if (input.guardDown && this.attackAnimTimer <= 0) {
      if (!this.guarding) {
        this.justGuardWindow = 0.2;
      } else if (this.justGuardWindow > 0) {
        this.justGuardWindow = Math.max(0, this.justGuardWindow - dt);
      }
      this.guarding = true;
      this.crouching = false;
      this.dashTimer = 0;
      this.vx *= 0.65;
      if (moveDir !== 0) this.facing = moveDir;
      return;
    } else {
      this.guarding = false;
      this.justGuardWindow = 0;
    }

    // 1b. Botón de Transformación (Mega Evolución / Primigenio / Gigamax / Dinamax) cuando está disponible
    if (input.transformBuffered && this.transformReady && !this.transformedMode) {
      input.consume('transform');
      if (this.tryPerformTransformation(match)) {
        return;
      }
    }

    // 2. Ultimate (disponible a 1/4 de vida)
    if (input.ultimateBuffered && this.ultimateUnlocked && !this.ultimateUsed) {
      input.consume('ultimate');
      this.performUltimate(match);
      return;
    }

    // 2b. Habilidad Característica única de cada Pokémon (Cooldown de 30 segundos)
    if (input.signatureBuffered && this.signatureCooldown <= 0 && this.attackAnimTimer <= 0) {
      input.consume('signature');
      this.performSignatureSkill(match);
      return;
    }

    // 3. Dash rápido (o Teletransporte / Fase Espectral según pasiva)
    if (input.dashDir !== 0 && this.dashTimer <= 0) {
      this.facing = input.dashDir;
      this.dashDir = input.dashDir;
      input.consume('dashBuffer');

      const kind = this.passiveActive ? this.data.passive?.kind : null;
      if (kind === 'teleport' || kind === 'teleport_shield') {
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
        this.jumpSquashTimer = 0.11;
        if (kind === 'dodge' || kind === 'drain') {
          this.invulnTimer = 0.22;
        }
        if (match.vfx.spawnDustPuff) {
          match.vfx.spawnDustPuff(this.x, this.y, -this.dashDir, 1.3);
        }
        match.vfx.spawnBurst(this.x, this.y - 10, 5, { color: kind ? this.data.color : '#e2e8f0', speedMax: 140 });
      }
    }

    if (this.dashTimer > 0) {
      this.vx = this.dashDir * this.data.speed * 1.68 * (this.pushResistance > 0 ? 0.55 : 1);
    } else {
      this.crouching = Boolean(input.down && this.onGround && moveDir === 0);
      const targetSpeed =
        this.crouching ? 0 : moveDir * this.data.speed * this.getSpeedMultiplier();
      const response = moveDir === 0 && this.onGround ? 34 : this.onGround ? 26 : 18;
      this.vx += (targetSpeed - this.vx) * Math.min(1, response * dt);
      if (moveDir === 0 && this.onGround && Math.abs(this.vx) < 16) {
        this.vx = 0;
      }
    }

    if (moveDir !== 0 && this.attackAnimTimer <= 0.04) {
      this.facing = moveDir;
    }

    const passiveKind = this.passiveActive ? this.data.passive?.kind : null;

    // 4. Bajar de una plataforma o caída rápida
    if (input.downPressed) {
      if (this.onGround && this.y < match.stage.groundY - 5) {
        this.dropThroughTimer = 0.22;
        this.onGround = false;
      } else if (!this.onGround && this.vy > -140) {
        this.vy = Math.max(this.vy, 640);
      }
    }

    // 5. Salto + Teletransporte Aéreo (Alakazam <=50% HP)
    if (input.jumpBuffered) {
      if (this.jumpsLeft > 0) {
        input.consume('jump');
        const isAirJump = !this.onGround;
        this.vy = -this.data.jumpForce * (isAirJump ? 0.93 : 1.0) * (this.heavyTimer > 0 ? 0.8 : 1);
        this.onGround = false;
        this.crouching = false;
        this.jumpsLeft--;
        this.visualAnimTimer = 0;
        this.actionAnim = '';
        this.setActionAnim('jump');
        this.jumpSquashTimer = 0.16;
        if (isAirJump) {
          this.airFlipTimer = 0.34;
          this.airFlipDir = moveDir || this.facing;
          if (match.vfx.spawnAirRing) {
            match.vfx.spawnAirRing(this.x, this.y - 6, this.data.color);
          }
        } else if (match.vfx.spawnDustPuff) {
          match.vfx.spawnDustPuff(this.x, this.y, 0, 1.18);
        }
        match.vfx.spawnShockwave(this.x, this.y, isAirJump ? 36 : 26, isAirJump ? this.data.color : '#e2e8f0', 3, 0.18);
      } else if (passiveKind === 'teleport' && !this.onGround) {
        input.consume('jump');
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

    // 5b. Agarre con B (rompe escudo y tolerancia de golpes; mantener B + flecha y soltar para revolear)
    const grabTriggered = input.grabBuffered || (input.grabDown && !this.prevGrabDown);
    if (grabTriggered && this.grabCooldown <= 0 && this.attackAnimTimer <= 0) {
      input.consume('grab');
      if (this.tryStartGrab(match)) {
        return;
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

    // 7. Ataque Físico cuerpo a cuerpo (X) — combos 2..4 inmediatos sin retardo, o mantener desde neutral para cargar
    if (
      (input.physicalBuffered || input.physicalDown) &&
      this.physicalCooldown <= 0 &&
      this.comboStep >= 1 &&
      this.comboResetTimer > 0 &&
      !input.up &&
      !input.down
    ) {
      input.consume('physical');
      this.performPhysical(match, false, false, 0);
      return;
    }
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

  tryStartGrab(match) {
    this.grabTriedAt = match.elapsedTime;
    const enemies = match.getEnemiesOf ? match.getEnemiesOf(this) : [];
    let best = null;
    let bestDist = Infinity;

    for (const enemy of enemies) {
      if (enemy.grabbedBy || enemy.invulnTimer > 0) continue;
      const reachX = this.x + this.facing * 24;
      const dx = Math.abs(enemy.x - reachX);
      const dy = Math.abs(enemy.centerY - this.centerY);
      const rawDist = Math.hypot(enemy.x - this.x, dy);
      if ((dx <= 56 && dy <= 54) || rawDist <= 62) {
        if (rawDist < bestDist) {
          bestDist = rawDist;
          best = enemy;
        }
      }
    }

    if (best) {
      // El rival intentó agarrar hace un instante: chocan
      if (match.elapsedTime - best.grabTriedAt < 0.18) {
        match.grabClash(this, best);
        return true;
      }
      if (best.grabbingTarget) best.releaseAllGrabs();
      this.facing = best.x >= this.x ? 1 : -1;
      this.grabbingTarget = best;
      this.grabHoldTimer = 0;
      this.grabAimX = this.facing;
      this.grabAimY = 0;
      this.vx *= 0.25;

      best.grabbedBy = this;
      best.escapeLastDir = 0;
      best.escapeWiggleCount = 0;
      best.chargeKind = null;
      best.chargeTime = 0;
      best.chargeRatio = 0;
      best.guarding = false;
      best.poiseHits = 0;
      best.hitstunTimer = 0;

      match.vfx.spawnShockwave(best.x, best.centerY, 54, '#fde047', 4, 0.2);
      match.vfx.spawnBurst(best.x, best.centerY, 10, { color: '#fde047', speedMax: 180 });
      return true;
    }

    // Agarre fallido al aire (breve recuperación)
    this.grabCooldown = 0.45;
    this.attackAnimTimer = 0.18;
    this.state = 'attack1';
    this.actionAnim = '';
    this.setActionAnim('attack1');
    this.vx += this.facing * 90;
    return false;
  }

  executeGrabThrow(match) {
    const target = this.grabbingTarget;
    if (!target) return;
    this.grabbingTarget = null;
    target.grabbedBy = null;
    target.escapeWiggleCount = 0;
    target.escapeLastDir = 0;

    const holdDuration = this.grabHoldTimer || 0;
    this.grabHoldTimer = 0;
    this.grabCooldown = 0.45;
    this.attackAnimTimer = 0.26;
    this.state = 'attack2';
    this.actionAnim = '';
    this.setActionAnim('attack2');

    let dirX = this.grabAimX;
    let dirY = this.grabAimY;
    if (dirX === 0 && dirY === 0) {
      dirX = this.facing;
      dirY = -0.35;
    }
    if (dirX !== 0) this.facing = Math.sign(dirX);

    const weightDiv = target.data.weight || 1.0;
    const throwScale = 1 + Math.min(0.45, holdDuration * 0.18);
    let throwVx = 0;
    let throwVy = 0;

    if (dirY < 0) {
      // Suelta / revolea hacia ARRIBA
      throwVx = (dirX * 420 * throwScale) / weightDiv;
      throwVy = (-740 * throwScale) / weightDiv;
    } else if (dirY > 0) {
      // Suelta / revolea contra el SUELO / ABISMO
      const overAbyss = match.isGroundBrokenAt && match.isGroundBrokenAt(target.x);
      if (!target.onGround || overAbyss) {
        throwVx = ((dirX || this.facing * 0.45) * 360 * throwScale) / weightDiv;
        throwVy = 670;
      } else {
        throwVx = ((dirX || this.facing) * 450 * throwScale) / weightDiv;
        throwVy = (-440 * throwScale) / weightDiv;
        match.vfx.spawnShockwave(target.x, match.stage.groundY, 92, this.data.color, 6, 0.26);
      }
    } else {
      // Suelta / revolea hacia adelante según la dirección actual
      throwVx = (Math.sign(dirX) * 700 * throwScale) / weightDiv;
      throwVy = -245 / weightDiv;
    }

    // Cuanto más tiempo mantuvo agarrado al rival, mayor daño provoca al soltarlo
    const holdMult = 1 + Math.min(2.25, holdDuration * 0.85);
    const rawThrowDmg =
      42 * holdMult * GLOBAL_RESILIENCE * (this.data.baseStats.atk / 90) * this.getDamageMultiplier();
    const finalDmg = Math.max(20, Math.round(rawThrowDmg));

    target.hp = Math.max(target.immortal ? 1 : 0, target.hp - finalDmg);
    target.syncUltimateBar();
    if (this.canBattleEvolve && !this.inBattleEvolved) {
      this.battleEvoCharge = Math.min(100, (this.battleEvoCharge || 0) + finalDmg * 0.145);
    }
    if (target.canBattleEvolve && !target.inBattleEvolved) {
      target.battleEvoCharge = Math.min(100, (target.battleEvoCharge || 0) + finalDmg * 0.085);
    }
    target.poiseHits = 0;
    target.poiseResetTimer = 0;
    target.hitFlash = 1.0;
    target.vx = throwVx;
    target.vy = throwVy;
    target.onGround = false;
    target.hitstunTimer = 0.38;

    this.comboHitsDisplay++;
    this.comboDisplayTimer = 1.8;

    match.triggerHitstop(0.024);
    match.vfx.addShake(9, 0.18);
    if (match.vfx.spawnHitSpark) {
      match.vfx.spawnHitSpark(target.x, target.centerY, this.data.color, true, Math.sign(throwVx) || this.facing, 0, false, this.data.type);
    }
    match.vfx.spawnBurst(target.x, target.centerY, 16, { color: this.data.color, speedMax: 320 });
    const holdLabel = holdDuration >= 1.0 ? '¡AGARRE CARGADO!' : '¡LANZADO!';
    match.vfx.spawnText(target.x, target.y - target.height - 14, `${holdLabel} -${finalDmg}`, '#fde047', 1.04);

    if (target.hp <= 0) {
      this.koCount = (this.koCount || 0) + 1;
      target.triggerFaint(match);
    }
  }

  performSignatureSkill(match) {
    this.shotButton = 'signature';
    const skill = this.signatureSkill || getSignatureSkillForPokemon(this.data);
    this.signatureCooldown = SIGNATURE_COOLDOWN_SECONDS;
    const rival = match.getOpponent ? match.getOpponent(this) : null;
    if (rival) {
      this.facing = rival.x >= this.x ? 1 : -1;
    }
    const dir = this.facing || 1;
    const elemType = this.data.isDelta ? this.data.type : skill.type || this.data.type;
    const meta = getElementMeta(elemType);
    const cat = this.data.baseStats.spa > this.data.baseStats.atk + 10 ? 'special' : 'physical';

    if (audio.playPokemonCry) {
      audio.playPokemonCry(this.data.id, 'heavy');
    }
    audio.play(meta.sfx || 'aura');

    const clampArenaX = (xVal) =>
      Math.max(match.stage.wallLeft + 34, Math.min(match.stage.wallRight - 34, xVal));

    const bh = skill.behavior;

    // Disparos característicos de los personajes secretos
    const SHOTS = {
      energy_ray: { color: '#fde047', vx: 980, homing: 0.8, radius: 26, sfx: 'energyRay' },
      amaterasu: { color: '#4c1d95', core: '#09090b', ring: '#7c3aed', vx: 700, homing: 2.2, radius: 22, sfx: 'blackFlame', burn: 10, blackFlame: true, knockX: 120, knockY: -60 },
      web_shot: { color: '#e2e8f0', vx: 760, homing: 1.4, radius: 22, sfx: 'energyRay', paralyze: 1.75, paralyzeStyle: 'web', knockX: 80, knockY: -40 },
      doom_bolt: { color: '#4ade80', vx: 860, homing: 1.2, radius: 25, sfx: 'blackFlame' },
      repulsor: { color: '#7dd3fc', vx: 1080, homing: 0.6, radius: 21, sfx: 'energyRay' },
      rock_volley: { kind: 'bat_rock', color: '#a8a29e', vx: 780, homing: 0.9, radius: 22, sfx: 'energyRay', paralyze: 1, fan: [-150, 0, 110], knockX: 130, knockY: -90 },
      water_volley: { kind: 'water_cannon', color: '#38bdf8', vx: 900, homing: 0.7, radius: 22, sfx: 'water', fan: [-160, 0, 130], knockX: 170, knockY: -80 },
      tv_volley: { kind: 'tv_ray', color: '#38bdf8', vx: 980, homing: 0.7, radius: 22, sfx: 'energyRay', fan: [-160, 0, 130], knockX: 170, knockY: -90 },
      genio_volley: { kind: 'genio_shout', color: '#facc15', vx: 800, homing: 0.9, radius: 24, sfx: 'energyRay', fan: [-170, 0, 120], knockX: 180, knockY: -110 },
      gustavo_volley: { kind: 'fx:gustavo', color: '#fb923c', vx: 920, homing: 1.3, radius: 26, sfx: 'blackFlame', fan: [-170, 0, 120], knockX: 220, knockY: -130 },
      sakura_volley: { kind: 'fx:sakura', color: '#38bdf8', vx: 960, homing: 1.3, radius: 26, sfx: 'energyRay', fan: [-170, 0, 120], knockX: 220, knockY: -130 },
      naruto_volley: { kind: this.transformedMode ? 'fx:naruto_mega' : 'fx:naruto', color: this.transformedMode ? '#f97316' : '#38bdf8', vx: 900, homing: 0.9, radius: 22, sfx: 'energyRay', fan: [-170, 0, 120], knockX: 180, knockY: -110 },
      blueeyes_volley: { kind: this.transformedMode ? 'fx:blueeyes_mega' : 'fx:blueeyes', color: '#bae6fd', vx: 900, homing: 0.9, radius: 24, sfx: 'energyRay', fan: [-170, 0, 120], knockX: 180, knockY: -110 },
      toon_volley: { kind: this.transformedMode ? 'fx:toon_mega' : 'fx:toon', color: '#bae6fd', vx: 900, homing: 0.9, radius: 24, sfx: 'energyRay', fan: [-170, 0, 120], knockX: 180, knockY: -110 },
      meat_volley: { kind: 'steak', color: '#ef4444', vx: 780, homing: 0.9, radius: 24, sfx: 'energyRay', fan: [-170, 0, 120], knockX: 180, knockY: -110 },
      lucho_volley: { kind: 'energy_ray', color: this.transformedMode ? '#38bdf8' : '#facc15', vx: 940, homing: 0.8, radius: 20, sfx: 'energyRay', fan: [-170, 0, 120], knockX: 180, knockY: -100 },
    };
    // Código N3: dispara el dibujo de su hoja (el de su forma transformada, si tiene otro)
    const n3 = N3_CHARACTERS.find((c) => c.id === this.data.id);
    if (n3) SHOTS.fx_volley = { kind: `fx:${(this.transformedMode && n3.special_t) || n3.special}`, color: n3.color, vx: 800, homing: 0.9, radius: 22, sfx: 'energyRay', fan: [-170, 0, 120], knockX: 180, knockY: -110 };
    const shot = SHOTS[bh];
    if (shot) {
      this.attackAnimTimer = 0.34;
      this.state = 'shoot';
      this.actionAnim = '';
      this.setActionAnim('shoot');
      audio.play(shot.sfx);
      const ox = this.x + dir * (this.width * 0.65);
      const oy = this.centerY - 4;
      match.vfx.spawnShockwave(ox, oy, 74, shot.ring || shot.color, 6, 0.26);
      for (const spread of shot.fan || [0]) {
        match.spawnProjectile(this, {
          kind: shot.kind || bh,
          elemType,
          category: 'special',
          x: ox,
          y: oy,
          vx: dir * shot.vx,
          vy: spread,
          homing: shot.homing,
          radius: shot.radius,
          damage: skill.power,
          color: shot.color,
          coreColor: shot.core || '#ffffff',
          knockX: dir * (shot.knockX || 360),
          knockY: shot.knockY || -150,
          hitstun: 0.28,
          poiseDamage: 4,
          burn: shot.burn || 0,
          blackFlame: Boolean(shot.blackFlame),
          paralyze: shot.paralyze || 0,
          paralyzeStyle: shot.paralyzeStyle,
          maxDistance: 900,
          life: 1.7,
        });
      }
      return;
    }

    if (bh === 'teleport_strike' || bh === 'ninja_ambush' || bh === 'shadow_sneak' || bh === 'dig_ambush') {
      // Abra/Alakazam (Teletransporte al rival + golpe), Greninja (Sustituto espalda), Gengar (Sombra Vil), Garchomp (Excavar)
      match.vfx.spawnShockwave(this.x, this.centerY, 72, meta.color, 5, 0.24);
      match.vfx.spawnBurst(this.x, this.centerY, 14, { color: meta.color, speedMax: 240 });

      if (rival) {
        const behindOffset = bh === 'dig_ambush' || bh === 'shadow_sneak' ? -rival.facing * 26 : -rival.facing * 42;
        let destX = clampArenaX(rival.x + behindOffset);
        if (Math.abs(destX - rival.x) < 18) {
          destX = clampArenaX(rival.x - behindOffset);
        }
        this.x = destX;
        this.y = bh === 'dig_ambush' ? rival.y : Math.min(match.stage.groundY, rival.y);
        this.facing = rival.x >= this.x ? 1 : -1;
      } else {
        this.x = clampArenaX(this.x + dir * 220);
      }

      this.vx = this.facing * 90;
      this.vy = bh === 'dig_ambush' ? -240 : -60;
      if (bh === 'dig_ambush') this.onGround = false;
      this.invulnTimer = Math.max(this.invulnTimer, 0.28);
      this.attackAnimTimer = 0.34;
      this.state = 'attack2';
      this.actionAnim = '';
      this.setActionAnim('attack2');
      this.lungeMax = 0.3;
      this.lungeTimer = 0.3;
      this.lungeStyle = 'finisher';

      match.vfx.spawnShockwave(this.x, this.centerY, 88, '#fde047', 6, 0.28);
      match.vfx.spawnSlash(this.x + this.facing * 24, this.centerY, this.facing, 68, meta.color, -0.22, false, {
        isFinisher: true,
        elemType,
      });

      const hitOk = match.checkMeleeHitbox(this, {
        x: this.x + this.facing * 32,
        y: this.centerY,
        radius: 74,
        damage: skill.power,
        category: cat,
        isCloseMelee: true,
        knockX: this.facing * (skill.paralyze ? 90 : 390),
        knockY: skill.paralyze ? -70 : -260,
        hitstun: 0.32,
        heavy: true,
        poiseDamage: 4,
        guardBreak: true,
        paralyze: skill.paralyze || 0,
        paralyzeStyle: skill.paralyzeStyle || 'psychic',
        type: elemType,
      });
      if (hitOk && skill.drain) {
        this.hp = Math.min(this.maxHp, this.hp + skill.drain);
      }
      return;
    }

    if (bh === 'vine_snare' || bh === 'leech_seed') {
      // Bulbasaur/Ivysaur/Venusaur: Látigos / Enredaderas extendidas que atrapan y PARALIZAN al rival (o Drenadoras de Sceptile)
      this.attackAnimTimer = 0.34;
      this.state = 'shoot';
      this.actionAnim = '';
      this.setActionAnim('shoot');
      const ox = this.x + dir * (this.width * 0.6);
      const oy = this.centerY - 4;
      const maxReach = 340;

      let target = null;
      if (rival) {
        const dx = (rival.x - this.x) * dir;
        const dy = Math.abs(rival.centerY - oy);
        if (dx >= -20 && dx <= maxReach && dy <= 105) {
          target = rival;
        }
      }

      const endX = target ? target.x : clampArenaX(ox + dir * 285);
      const endY = target ? target.centerY : oy;
      if (match.vfx.spawnVineLash) {
        match.vfx.spawnVineLash(ox, oy, endX, endY, meta.color);
      } else {
        match.vfx.spawnBeam(ox, oy, endX, endY, 18, '#22c55e', '#bbf7d0', 0.38);
      }

      if (target) {
        const hitOk = match.applyAttackHit(this, target, {
          damage: skill.power,
          category: 'special',
          knockX: dir * 45,
          knockY: -35,
          hitstun: 0.25,
          heavy: true,
          poiseDamage: 4,
          guardBreak: true,
          paralyze: skill.paralyze || 0,
          paralyzeStyle: skill.paralyzeStyle || 'vines',
          slow: skill.slow || 0,
          type: elemType,
        });
        if (hitOk && skill.drain) {
          this.hp = Math.min(this.maxHp, this.hp + skill.drain);
        }
      }
      return;
    }

    if (
      bh === 'bullet_punch' ||
      bh === 'flame_charge' ||
      bh === 'aqua_jet' ||
      bh === 'extreme_speed' ||
      bh === 'x_dash_buff' ||
      bh === 'blaze_dive'
    ) {
      // Riolu/Lucario (Puño Bala), Charizard (Torbellino Ígneo), Blastoise (Acua Jet), Dragonite/Rayquaza (Velocidad Extrema), Scizor, Blaziken
      const maxDash = bh === 'bullet_punch' || bh === 'extreme_speed' ? 275 : 235;
      let travel = maxDash;
      if (rival) {
        const dx = (rival.x - this.x) * dir;
        if (dx > 0 && dx < maxDash + 34) {
          travel = Math.max(24, dx - 30);
        }
      }

      const startX = this.x;
      const startY = this.centerY;
      this.x = clampArenaX(this.x + dir * travel);
      this.vx = dir * (bh === 'aqua_jet' ? 260 : 180);
      if (bh === 'blaze_dive') {
        this.vy = -210;
        this.onGround = false;
      }
      this.invulnTimer = Math.max(this.invulnTimer, bh === 'aqua_jet' ? 0.42 : 0.26);
      if (skill.atkBuff) {
        this.attackBuffTimer = Math.max(this.attackBuffTimer, skill.atkBuff);
      }

      this.attackAnimTimer = 0.34;
      this.state = 'attack2';
      this.actionAnim = '';
      this.setActionAnim('attack2');
      this.lungeMax = 0.3;
      this.lungeTimer = 0.3;
      this.lungeStyle = 'finisher';

      match.vfx.spawnBeam(startX, startY, this.x, this.centerY, 26, meta.color, '#ffffff', 0.26);
      match.vfx.spawnSlash(this.x + dir * 26, this.centerY, dir, 72, meta.color, bh === 'x_dash_buff' ? 0.38 : 0.08, false, {
        isFinisher: true,
        isDoubleSlash: bh === 'x_dash_buff' || bh === 'bullet_punch',
        elemType,
      });
      match.vfx.spawnShockwave(this.x + dir * 24, this.centerY, 85, meta.color, 5, 0.26);

      match.checkMeleeHitbox(this, {
        x: this.x + dir * 32,
        y: this.centerY,
        radius: 78,
        damage: skill.power,
        category: cat,
        isCloseMelee: true,
        knockX: dir * 425,
        knockY: bh === 'blaze_dive' ? -310 : -195,
        hitstun: 0.32,
        heavy: true,
        poiseDamage: 4,
        guardBreak: bh === 'blaze_dive',
        burn: skill.burn || 0,
        type: elemType,
      });
      return;
    }

    if (bh === 'seismic_slam' || bh === 'magnet_meteor') {
      // Machamp/Groudon (Tiro Vital Sísmico rompe-escudos) & Metagross (Atracción Magnética + Puño Meteoro)
      if (bh === 'magnet_meteor' && rival && Math.abs(rival.x - this.x) < 340) {
        match.vfx.spawnBeam(this.x, this.centerY, rival.x, rival.centerY, 16, '#60a5fa', '#ffffff', 0.24);
        rival.x = clampArenaX(this.x + dir * 52);
        rival.vx = 0;
      } else {
        this.vx += dir * 150;
      }

      this.invulnTimer = Math.max(this.invulnTimer, 0.28);
      this.attackAnimTimer = 0.38;
      this.state = 'attack2';
      this.actionAnim = '';
      this.setActionAnim('attack2');
      this.lungeMax = 0.34;
      this.lungeTimer = 0.34;
      this.lungeStyle = 'finisher';

      match.vfx.spawnShockwave(this.x + dir * 34, this.y - 10, 125, meta.color, 7, 0.32);
      match.vfx.spawnBurst(this.x + dir * 34, this.centerY, 18, { color: meta.color, speedMax: 300 });
      match.vfx.addShake(10, 0.2);

      match.checkMeleeHitbox(this, {
        x: this.x + dir * 36,
        y: this.centerY,
        radius: 96,
        damage: skill.power,
        category: 'physical',
        isCloseMelee: true,
        knockX: dir * 360,
        knockY: -420,
        hitstun: 0.38,
        heavy: true,
        poiseDamage: 5,
        guardBreak: true,
        burn: skill.burn || 0,
        type: elemType,
      });
      return;
    }

    // thunder_cage (Pikachu/Rotom) y astral_bind (Gardevoir/Mewtwo): Proyectil rápido paralizante
    this.attackAnimTimer = 0.3;
    this.state = 'shoot';
    this.actionAnim = '';
    this.setActionAnim('shoot');
    if (bh === 'astral_bind') {
      this.vx = -dir * 195;
      this.vy = -120;
      this.onGround = false;
    }
    const ox = this.x + dir * (this.width * 0.65);
    const oy = this.centerY - 4;
    match.vfx.spawnShockwave(ox, oy, 66, meta.color, 5, 0.22);
    match.spawnProjectile(this, {
      kind: meta.projKind,
      elemType,
      category: 'special',
      x: ox,
      y: oy,
      vx: dir * 790,
      vy: 0,
      homing: 2.2,
      radius: 23,
      damage: skill.power,
      color: meta.color,
      coreColor: '#ffffff',
      knockX: dir * 65,
      knockY: -45,
      hitstun: 0.26,
      poiseDamage: 4,
      paralyze: skill.paralyze || 1.45,
      paralyzeStyle: skill.paralyzeStyle || (elemType === 'electric' ? 'electric' : 'psychic'),
      maxDistance: 680,
      life: 1.6,
    });
  }

  performPhysical(match, holdingUp, holdingDown, chargeRatio = 0) {
    this.shotButton = 'physical';
    const rival = match.getOpponent(this);
    if (rival && Math.abs(rival.x - this.x) < 84) {
      this.facing = rival.x >= this.x ? 1 : -1;
    }

    const inAir = !this.onGround;
    const isUppercut = holdingUp && !inAir;
    const isMeteor = holdingDown && inAir;
    const isCharged = chargeRatio >= 0.25;

    // Cadena de 4 golpes físicos distintos al pulsar repetidamente X:
    // 1: Jab Rápido -> 2: Gancho Cruzado -> 3: Giro Doble -> 4: Remate Devastador
    if (isUppercut || isMeteor || isCharged) {
      this.comboStep = 4;
    } else {
      this.comboStep = (this.comboStep % 4) + 1;
    }

    this.comboResetTimer = 1.25;
    const isFinisher = this.comboStep === 4;
    // Golpes con magia u onda de choque en el puño
    const aura = this.data.exclusive && this.data.moves.physical.color;
    if (aura) {
      const fx = this.x + this.facing * this.width * 0.7;
      match.vfx.spawnShockwave(fx, this.centerY, isFinisher ? 76 : 46, aura, isFinisher ? 6 : 4, 0.22);
      match.vfx.spawnBurst(fx, this.centerY, isFinisher ? 10 : 5, { color: aura, speedMax: 170 });
    }
    const isSpinFlurry = this.comboStep === 3 && !isUppercut && !isMeteor && !isCharged;
    const isCrossHook = this.comboStep === 2 && !isUppercut && !isMeteor && !isCharged;

    const cdBoost = this.passiveActive && this.data.passive?.kind === 'boost' ? 0.8 : 1.0;
    const baseInterval = this.data.physInterval || 0.32;
    const stepCdMult = isFinisher ? 1.85 : this.comboStep >= 2 ? 0.88 : 0.92;
    this.physicalCooldown = baseInterval * stepCdMult * cdBoost;
    this.attackAnimTimer = (isFinisher ? 0.36 : isSpinFlurry ? 0.28 : 0.24) / Math.max(0.6, this.getAttackSpeedMultiplier() * 0.9);

    // Alternar poses reales del sprite (attack1 -> attack2 -> attack1 con giro -> attack2 remate)
    this.state = this.comboStep % 2 === 0 ? 'attack2' : 'attack1';
    this.visualAnimState = this.state;
    this.visualAnimTimer = isFinisher ? 0.36 : 0.3;
    this.lungeMax = isFinisher ? 0.33 : isSpinFlurry ? 0.27 : 0.23;
    this.lungeTimer = this.lungeMax;
    this.lungeStyle = isUppercut
      ? 'uppercut'
      : isMeteor
        ? 'meteor'
        : isFinisher
          ? 'finisher'
          : isCrossHook
            ? 'cross'
            : isSpinFlurry
              ? 'flurry'
              : 'jab';
    if (isSpinFlurry) {
      this.comboSpinTimer = 0.24;
    }
    this.actionAnim = '';
    this.setActionAnim(this.state);

    const isSlashType =
      this.data.type === 'bug' ||
      this.data.type === 'grass' ||
      this.data.type === 'dragon' ||
      this.data.type === 'water';
    if (audio.playComboSwing) {
      audio.playComboSwing(this.comboStep, isSlashType, isCharged);
    } else {
      audio.play(isSlashType ? 'slash' : 'punchSwing');
    }
    if (audio.playPokemonCry && (isFinisher || isCharged || this.comboStep === 3 || Math.random() < 0.45)) {
      audio.playPokemonCry(this.data.id, isFinisher || isCharged ? 'heavy' : 'light');
    }

    if (!isUppercut) {
      const stepImpulse = isFinisher ? 155 + chargeRatio * 95 : isSpinFlurry ? 115 : isCrossHook ? 92 : 76;
      this.vx += this.facing * stepImpulse;
    } else {
      this.vy = -245;
      this.onGround = false;
    }

    if (inAir && !isMeteor && !isFinisher) {
      this.vy = Math.min(this.vy, -75);
    }

    // Escalado progresivo de daño por etapa del combo (x1.00 -> x1.22 -> x1.46 -> x1.82) + bonus acumulado por cadena
    const stageMultipliers = [1.0, 1.0, 1.22, 1.46, 1.82];
    const chainStackBonus = 1 + Math.min(0.42, (this.physComboHits || 0) * 0.07);
    const dmgScale = (1 + chargeRatio * 0.75) * stageMultipliers[this.comboStep] * chainStackBonus;
    const knockScale = 1 + chargeRatio * 0.45;
    const basePower = this.data.moves.physical.power * dmgScale;
    const hitX = this.x + this.facing * (isUppercut ? 34 : isFinisher ? 48 : 43);
    const hitY = isUppercut
      ? this.centerY - 16
      : isMeteor
        ? this.centerY + 14
        : isCrossHook
          ? this.centerY - 6
          : this.centerY;

    const atkForceScale = (0.75 + (this.data.baseStats.atk / 100) * 0.3) * knockScale;
    // Golpes 1..3 mantienen al rival cerca para seguir conectando el combo; el 4.º golpe lo lanza con fuerza
    let knockX = this.facing * (this.comboStep <= 3 ? 95 + this.comboStep * 12 : 395) * atkForceScale;
    let knockY = this.comboStep === 2 ? -95 : -65;

    if (isUppercut) {
      knockX = this.facing * 115 * knockScale;
      knockY = -530;
    } else if (isMeteor) {
      knockX = this.facing * 245 * knockScale;
      knockY = 465;
    } else if (isFinisher) {
      knockX = this.facing * 395 * atkForceScale;
      knockY = -205 - chargeRatio * 55;
    }

    const customPhys = this.data.moves.physical.customMove || null;
    const physElemType = customPhys?.type || this.data.type;
    const physElemMeta = getElementMeta(physElemType);

    const tilt = isUppercut
      ? -0.68
      : isMeteor
        ? 0.68
        : this.comboStep === 1
          ? -0.22
          : this.comboStep === 2
            ? 0.42
            : this.comboStep === 3
              ? -0.46
              : 0.12;
    const slashColor =
      isCharged || isFinisher
        ? '#fde047'
        : customPhys
          ? physElemMeta.color
          : this.comboStep === 3
            ? '#38bdf8'
            : this.data.color;

    match.vfx.spawnSlash(
      this.x + this.facing * (24 + this.comboStep * 2),
      hitY,
      this.facing,
      (isFinisher ? 64 : 42 + this.comboStep * 5) * (1 + chargeRatio * 0.36) * (this.visualScaleMult || 1),
      slashColor,
      tilt,
      false,
      {
        isFinisher,
        isCharged,
        isDoubleSlash: isSpinFlurry,
        elemType: physElemType,
        comboStep: this.comboStep,
      }
    );
    if (isCharged || isFinisher) {
      match.vfx.spawnShockwave(hitX, hitY, 76 + chargeRatio * 36, physElemMeta.color, 5, 0.24);
      match.vfx.spawnBurst(hitX, hitY, 12, { color: '#fde047', speedMax: 230 });
    } else if (isSpinFlurry) {
      match.vfx.spawnBurst(hitX, hitY, 8, { color: physElemMeta.color, speedMax: 175 });
    } else {
      match.vfx.spawnBurst(hitX, hitY, 4, { color: physElemMeta.color, speedMax: 130 });
    }

    // Golpes 1..3 suman 1 punto de ruptura; el 4.º golpe (Finisher) o ataque cargado (>=45%) rompe toda tolerancia
    const poiseDamage = isFinisher || chargeRatio >= 0.45 ? 4 : 1 + (customPhys?.extraPoise || 0);
    const offsetX = isUppercut ? 34 : isFinisher ? 48 : 43;
    const offsetY = isUppercut ? -16 : isMeteor ? 14 : isCrossHook ? -6 : 0;
    const hitRadius = (isFinisher ? 62 : 48 + this.comboStep * 3) * (1 + chargeRatio * 0.3) * (this.visualScaleMult || 1);
    const hitPayload = {
      x: hitX,
      y: hitY,
      radius: hitRadius,
      damage: basePower,
      category: 'physical',
      isCloseMelee: true,
      comboStep: this.comboStep,
      knockX,
      knockY,
      hitstun: (isFinisher ? 0.3 : 0.16) + chargeRatio * 0.1,
      heavy: isFinisher || isCharged,
      poiseDamage,
      burn: customPhys?.burn || 0,
      slow: customPhys?.slow || 0,
      type: physElemType,
    };

    const hitSlots = new Set();
    const enemies = match.getEnemiesOf ? match.getEnemiesOf(this) : [];
    for (const enemy of enemies) {
      const dist = match.meleeDistance(this, enemy, hitX, hitY);
      if (dist <= hitRadius + enemy.width * 0.54) {
        hitSlots.add(enemy.slot);
        match.applyAttackHit(this, enemy, hitPayload);
      }
    }
    this.activeMeleeSwing = {
      timer: isFinisher ? 0.14 : 0.11,
      offsetX,
      offsetY,
      radius: hitRadius,
      payload: hitPayload,
      hitSlots,
    };
  }

  performSpecial(match, moveDir, chargeRatio = 0) {
    this.shotButton = 'special';
    if (moveDir !== 0) this.facing = moveDir;

    const move = this.data.moves.special;
    const raidCdMult =
      this.raidPlayers >= 4 ? 0.68 : this.raidPlayers === 3 ? 0.78 : this.raidPlayers === 2 ? 0.88 : 1.0;
    const spCdMult =
      (this.passiveActive && (this.data.passive?.kind === 'speed' || this.data.passive?.kind === 'boost')
        ? 0.65
        : 1.0) * raidCdMult;
    this.specialCooldown = move.cooldown * spCdMult;
    this.attackAnimTimer = 0.22 / Math.max(0.6, this.getAttackSpeedMultiplier() * 0.9);
    this.state = 'shoot';
    this.visualAnimState = 'shoot';
    this.visualAnimTimer = 0.3;
    this.lungeMax = 0.24;
    this.lungeTimer = 0.24;
    this.lungeStyle = 'shoot';
    this.actionAnim = '';
    this.setActionAnim('shoot');
    if (audio.playPokemonCry) {
      audio.playPokemonCry(this.data.id, chargeRatio >= 0.35 ? 'heavy' : 'light');
    }

    const id = this.data.lineId || this.data.id;
    const cat = move.category || 'special';
    const dir = this.facing;
    const ox = this.x + dir * (this.width * 0.62);
    const oy = this.y - (this.data.muzzleY || this.height * 0.58);
    const projSpdMult = (0.78 + (this.data.baseStats.spe / 100) * 0.14) * (1 + chargeRatio * 0.22);
    const armorPushBonus = this.passiveActive && this.data.passive?.kind === 'armor' ? 1.28 : 1.0;
    const dmgMult = 1 + chargeRatio * 0.72;
    const knockMult = 1 + chargeRatio * 0.42;
    const radMult = 1 + chargeRatio * 0.4;

    if (match.vfx.spawnMuzzleFlash) {
      match.vfx.spawnMuzzleFlash(ox, oy, dir, move.projKind && move.color ? move.color : this.data.color, this.data.type, 1 + chargeRatio * 0.55);
    }
    if (chargeRatio >= 0.25) {
      match.vfx.spawnShockwave(ox, oy, 54 + chargeRatio * 30, this.data.color, 4, 0.2);
      match.vfx.spawnBurst(ox, oy, 8, { color: '#fde047', speedMax: 180 });
    }

    const poiseDamage = chargeRatio >= 0.45 ? 4 : 1;
    const origSpawn = match.spawnProjectile.bind(match);
    const spawnScaled = (owner, proj) =>
      origSpawn(owner, {
        ...proj,
        damage: Math.round((proj.damage || move.power) * dmgMult),
        radius: Math.round((proj.radius || 16) * radMult),
        knockX: Math.round((proj.knockX || dir * 340) * knockMult),
        knockY: Math.round((proj.knockY || -110) * (1 + chargeRatio * 0.2)),
        hitstun: (proj.hitstun || 0.22) + chargeRatio * 0.08,
        poiseDamage,
        maxDistance: proj.maxDistance || Math.round(560 + chargeRatio * 80),
      });
    const prevSpawn = match.spawnProjectile;
    match.spawnProjectile = spawnScaled;

    const customSpec = move.customMove || null;
    if (customSpec || this.data.isDelta) {
      const spType = customSpec?.type || this.data.type;
      const meta = getElementMeta(spType);
      audio.play(meta.sfx || 'aura');
      match.vfx.spawnBurst(ox, oy, 8, { color: meta.color, speedMax: 160 });
      match.spawnProjectile(this, {
        kind: meta.projKind,
        elemType: spType,
        category: cat,
        x: ox,
        y: oy,
        vx: dir * 685 * projSpdMult * (customSpec?.speedMult || 1),
        vy: customSpec?.gravity ? -35 : 0,
        gravity: customSpec?.gravity || 0,
        homing: customSpec?.homing || 0,
        radius: 20,
        damage: move.power,
        color: meta.color,
        coreColor: meta.core,
        knockX: dir * 375 * armorPushBonus,
        knockY: -120,
        hitstun: 0.24,
        burn: customSpec?.burn || 0,
        slow: customSpec?.slow || 0,
        life: 1.55,
      });
      match.spawnProjectile = prevSpawn;
      return;
    }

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
      audio.play('grass');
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
        kind: 'water',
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
        kind: 'dragon',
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
      audio.play('slash');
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
      audio.play('grass');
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
        kind: 'dragon',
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
    } else {
      // Metagross, Lugia, Kyogre, Groudon, Rayquaza, Rotom y cualquier línea adicional
      const elem = move.type || this.data.type;
      // Los personajes secretos disparan lo suyo (telaraña, magia o rayo) en vez del proyectil del tipo
      const own = this.data.exclusive && move.projKind;
      const altFx = this.transformedMode && N3_CHARACTERS.find((c) => c.id === this.data.id)?.special_t;
      const meta = own ? { color: (this.transformedMode && move.formColor) || move.color, core: '#ffffff', projKind: (this.transformedMode && move.formProj) || (altFx ? `fx:${altFx}` : move.projKind), sfx: move.projKind === 'doom_bolt' ? 'blackFlame' : 'energyRay' } : getElementMeta(elem);
      audio.play(meta.sfx || 'aura');
      match.vfx.spawnBurst(ox, oy, 8, { color: meta.color, speedMax: 165 });
      match.spawnProjectile(this, {
        kind: meta.projKind,
        elemType: elem,
        category: cat,
        x: ox,
        y: oy,
        vx: dir * 695 * projSpdMult,
        vy: 0,
        radius: this.isBoss ? 24 : 20,
        damage: move.power,
        color: meta.color,
        coreColor: meta.core,
        knockX: dir * 395 * armorPushBonus,
        knockY: -125,
        hitstun: 0.25,
        homing: this.data.type === 'psychic' || id === 'rotom' ? 1.4 : 0,
        burn: id === 'groudon' ? 2.0 : 0,
        life: 1.6,
      });
    }
    match.spawnProjectile = prevSpawn;
  }

  // Ultimate con disparo o golpe de rango normal: SOLO al embocar / acertar activa la animación en primer plano
  performUltimate(match) {
    this.shotButton = 'ultimate';
    this.ultimateUsed = true;
    this.ultimateCharge = 0;

    const move = this.data.moves.ultimate;
    // La alternativa trae su propio tipo y color
    const ultType = move.type || this.data.type;
    // Algunos cambian el color de sus rayos al transformarse
    const ultColor = (this.transformedMode && move.formColor) || move.color || this.data.color;
    const ultCat = move.category || 'special';
    const rival = match.getOpponent(this);
    const id = this.data.lineId || this.data.id;
    const isMelee =
      move.style === 'melee' || id === 'machamp' || id === 'blaziken' || id === 'scizor' || id === 'garchomp';

    if (rival && Math.abs(rival.x - this.x) < (isMelee ? 78 : 115)) {
      this.facing = rival.x >= this.x ? 1 : -1;
    }
    const dir = this.facing;

    this.invulnTimer = 0.24;
    this.attackAnimTimer = 0.36;
    audio.play('ultimate');
    if (move.projKind) audio.play({ kirin: 'kirin', doomult: 'kirin', superghost: 'ghosts', tsunami: 'water', sahur_fire: 'fire' }[move.projKind] || 'energyRay');
    if (audio.playPokemonCry) {
      audio.playPokemonCry(this.data.id, 'ult');
    }

    if (isMelee) {
      // Ultimate DE CERCA: exactamente el mismo rango que un golpe físico normal para embocarla
      this.state = 'attack2';
      this.actionAnim = '';
      this.setActionAnim('attack2');
      this.vx += dir * 82;

      const hitX = this.x + dir * 42;
      const hitY = this.centerY;
      const normalPunchRadius = 52;

      match.vfx.spawnSlash(this.x + dir * 26, hitY, dir, 56, '#fde047', -0.18);
      match.vfx.spawnShockwave(hitX, hitY, 64, ultColor, 5, 0.2);

      const ultPayload = {
        damage: move.power,
        category: ultCat,
        isCloseMelee: true,
        knockX: dir * 520,
        knockY: -310,
        hitstun: 0.4,
        heavy: true,
        poiseDamage: 4,
        burn: (move.type ? ultType === 'fire' : id === 'blaziken') ? 3.0 : 0,
        type: ultType,
      };

      const enemies = match.getEnemiesOf ? match.getEnemiesOf(this) : [];
      let hitTarget = null;
      let bestDist = Infinity;
      for (const enemy of enemies) {
        if (enemy.invulnTimer > 0) continue;
        const dist = Math.hypot(enemy.x - hitX, enemy.centerY - hitY);
        if (dist <= normalPunchRadius + enemy.width * 0.54 && dist < bestDist) {
          bestDist = dist;
          hitTarget = enemy;
        }
      }

      if (hitTarget) {
        if (hitTarget.guarding) {
          match.applyAttackHit(this, hitTarget, ultPayload);
        } else if (match.triggerUltHitCutscene) {
          match.triggerUltHitCutscene(this, hitTarget, ultPayload);
        } else {
          match.applyAttackHit(this, hitTarget, ultPayload);
        }
      } else {
        match.vfx.spawnText(this.x, this.y - this.height - 16, '¡FALLÓ!', '#94a3b8', 0.88);
      }
    } else {
      // Ultimate DE LEJOS: lanza un Poder energético y si acierta el disparo se dispara la animación en primer plano
      this.state = move.swing ? 'attack2' : 'shoot';
      this.actionAnim = '';
      this.setActionAnim(this.state);

      const ox = this.x + dir * (this.width * 0.66);
      const oy = this.y - (this.data.muzzleY || this.height * 0.58);
      match.vfx.spawnShockwave(ox, oy, 72, '#fde047', 5, 0.22);
      match.vfx.spawnBurst(ox, oy, 14, { color: ultColor, speedMax: 230 });

      const kindByLine = {
        pikachu: 'electric',
        rotom: 'electric',
        charizard: 'fireball',
        dragonite: 'dragon',
        rayquaza: 'dragon',
        venusaur: 'leaf',
        sceptile: 'leaf',
        greninja: 'shuriken',
        gengar: 'shadow',
        alakazam: 'psychic',
        mewtwo: 'psychic',
        lugia: 'psychic',
        gardevoir: 'psychic',
        blastoise: 'water',
        kyogre: 'water',
        groudon: 'rock',
        metagross: 'steel',
        lucario: 'aura',
      };
      const ultProjKind = (this.transformedMode && move.formProj) || move.projKind || (!move.type && kindByLine[id]) || getElementMeta(ultType).projKind;

      const ultPayload = {
        damage: move.power,
        category: ultCat,
        knockX: dir * 510,
        knockY: -295,
        hitstun: 0.38,
        heavy: true,
        poiseDamage: 4,
        burn: move.burn || (ultType === 'fire' ? 3.0 : 0),
        type: ultType,
      };

      match.spawnProjectile(this, {
        kind: ultProjKind,
        isUltimateShot: true,
        category: ultCat,
        x: ox,
        // La ola sale del piso
        y: move.wave ? match.stage.groundY - 90 : oy,
        vx: dir * (move.speed || 775),
        vy: 0,
        homing: move.wave ? 0 : ultProjKind === 'superghost' ? 2 : 0.5,
        radius: move.radius || 25,
        damage: move.power,
        color: ultColor,
        elemType: ultType,
        coreColor: '#fde047',
        knockX: ultPayload.knockX,
        knockY: ultPayload.knockY,
        hitstun: ultPayload.hitstun,
        poiseDamage: 4,
        burn: ultPayload.burn,
        shuriken: ultProjKind === 'shuriken' || ultProjKind === 'leaf',
        life: move.wave ? 2.8 : 1.75,
        ultPayload,
      });
    }
  }

  applyPhysics(dt, match) {
    const stage = match.stage;
    const prevY = this.y;
    const wasOnGround = this.onGround;
    const impactVy = this.vy;

    this.vy = Math.min(this.vy + BASE_GRAVITY * stage.gravityMult * dt, 1100);

    if (stage.hazardType === 'wind' && match.hazardState.windActive && !this.isFainted && !isFighterImmuneToStage(this, stage)) {
      this.x += match.hazardState.windDir * (this.onGround ? 95 : 175) * dt;
    }

    if (stage.updraft && !this.isFainted && this.x >= stage.updraft.x && this.x <= stage.updraft.x + stage.updraft.w) {
      this.vy = Math.max(-440, this.vy - stage.updraft.force * dt);
      if (this.vy < -40) this.onGround = false;
    }

    if (stage.conveyorSpeed && this.onGround && this.y >= stage.groundY - 2 && this.x > 420 && this.x < 860) {
      this.x += stage.conveyorSpeed * (match.hazardState.beltDir ?? 1) * dt;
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
            if (!wasOnGround && impactVy > 180) {
              this.landSquashTimer = Math.min(0.18, 0.1 + (impactVy / 1100) * 0.08);
              this.airFlipTimer = 0;
              if (match.vfx && match.vfx.spawnDustPuff) {
                match.vfx.spawnDustPuff(this.x, this.y, 0, Math.min(1.35, 0.7 + impactVy / 950));
              }
            }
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
        this.takeEnvironmentalDamage(60, '¡LAVA!', '#f97316', match);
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
          if (!wasOnGround && impactVy > 180) {
            this.landSquashTimer = Math.min(0.18, 0.1 + (impactVy / 1100) * 0.08);
            this.airFlipTimer = 0;
            if (match.vfx && match.vfx.spawnDustPuff) {
              match.vfx.spawnDustPuff(this.x, this.y, 0, Math.min(1.45, 0.75 + impactVy / 900));
            }
          }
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
    } else if (this.paralyzeTimer > 0 || this.hitstunTimer > 0) {
      this.state = 'hurt';
      this.setActionAnim('hurt');
    } else if (this.attackAnimTimer > 0) {
      this.setActionAnim(this.state);
    } else if (this.grabbingTarget) {
      this.state = 'attack1';
      this.setActionAnim('attack1');
    } else if (this.chargeKind && this.chargeTime >= 0.15) {
      this.state = 'guard';
      this.setActionAnim('guard');
    } else if (this.guarding) {
      this.state = 'guard';
      this.setActionAnim('guard');
    } else if (this.visualAnimTimer > 0) {
      this.state = this.visualAnimState;
      this.setActionAnim(this.visualAnimState);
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

  // Doom transformado: el campo pesa sobre los rivales y les caen rayos del cielo, con aviso para esquivarlos
  updateDoomField(dt, match) {
    // Los postes de Kevin caen con el mismo aviso que los rayos de Doom, pero solo tras acertar la ulti
    const poles = this.data.id === 'kevin' && this.doomStrikes?.length && match.canControl;
    const active = this.data.id === 'doom' && this.transformedMode && !this.isFainted && match.canControl;
    if (!active && !poles) {
      if (this.data.id === 'kevin' && !match.canControl && match.phase === 'fight') return; // pausa de la cinemática
      if (this.doomStrikes?.length) this.doomStrikes = [];
      return;
    }
    const enemies = match.getEnemiesOf(this).filter((e) => !e.isFainted);
    if (!poles) for (const e of enemies) e.heavyTimer = 0.2;
    this.doomStrikes ||= [];
    this.doomStrikeCd = (this.doomStrikeCd ?? 1.2) - dt;
    if (!poles && this.doomStrikeCd <= 0) {
      this.doomStrikeCd = 2.4;
      // t baja de 0.7 (aviso) a 0 (cae) y sigue hasta -0.3 (se ve el rayo)
      this.doomStrikes.push(...enemies.map((e) => ({ x: Math.round(e.x), y: match.stage.groundY, t: 0.7 })));
    }
    for (const s of this.doomStrikes) {
      const before = s.t;
      s.t -= dt;
      if (before <= 0 || s.t > 0) continue;
      audio.play('kirin');
      match.vfx.addShake(8, 0.18);
      for (const e of enemies) {
        if (Math.abs(e.x - s.x) > 55 || e.invulnTimer > 0) continue;
        const harm = poles ? 32 : 45;
        e.hp = Math.max(e.immortal ? 1 : 0, e.hp - harm);
        e.syncUltimateBar();
        e.invulnTimer = poles ? 0.12 : 0.4;
        e.hitstunTimer = 0.2;
        e.hitFlash = 0.9;
        match.vfx.spawnBurst(e.x, e.centerY, 12, { color: '#4ade80' });
        match.vfx.spawnText(e.x, e.y - e.height - 10, poles ? `POSTE -${harm}` : 'RAYO -45', poles ? '#fbbf24' : '#4ade80', 0.95);
        if (e.hp <= 0) e.triggerFaint(match);
      }
    }
    this.doomStrikes = this.doomStrikes.filter((s) => s.t > -0.3);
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
    this.hp = Math.max(this.immortal ? 1 : 0, this.hp - amount);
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
    const statRatio = damageRatio(attacker, this, category);

    const atkMult = attacker ? attacker.getDamageMultiplier() : 1;
    // Sin tipo: no tienen debilidad ni resistencia, y sus golpes neutros tampoco las aprovechan
    const neutral = this.data.noType || (attacker?.data?.noType && attackInfo.type === attacker.data.type);
    const typeMult = attackInfo.type && !neutral
      ? getTypeMultiplier(attackInfo.type, this.data.type, this.data.secondaryType)
      : 1;
    const pKind = this.passiveActive ? this.data.passive?.kind : null;
    let defPassiveMult =
      pKind === 'armor' ? 0.8 : pKind === 'teleport_shield' || pKind === 'flight_armor' ? 0.85 : 1.0;
    if (this.transformSpec?.defenseMult && this.transformedMode) defPassiveMult *= this.transformSpec.defenseMult;
    else if (this.transformedMode === 'mega' || this.transformedMode === 'primal') defPassiveMult *= 0.86;
    else if (this.transformedMode === 'gigamax' || this.transformedMode === 'dynamax') defPassiveMult *= 0.82;

    const rawScaledDmg =
      attackInfo.damage * GLOBAL_RESILIENCE * statRatio * atkMult * typeDamage(typeMult) * defPassiveMult * (this.trainingArmor || 1);

    if (this.guarding && !attackInfo.guardBreak) {
      if (this.justGuardWindow > 0) {
        // ¡ESCUDO PERFECTO! (Just-Guard: 0 daño, onda dorada y retroceso al atacante)
        this.invulnTimer = Math.max(this.invulnTimer, 0.25);
        this.justGuardWindow = 0;
        if (attacker && attacker !== this) {
          const pushDir = Math.sign(attacker.x - this.x) || -this.facing;
          attacker.vx = pushDir * 280;
          attacker.hitstunTimer = Math.max(attacker.hitstunTimer, 0.22);
        }
        match.triggerHitstop(0.032);
        match.vfx.spawnShockwave(this.x, this.centerY, 85, '#fde047', 6, 0.26);
        match.vfx.spawnBurst(this.x, this.centerY, 14, { color: '#fde047', speedMax: 280 });
        match.vfx.spawnText(this.x, this.y - this.height - 16, '¡ESCUDO PERFECTO!', '#fde047', 1.12);
        return false;
      }
      const blockedDmg = Math.max(3, Math.round(rawScaledDmg * 0.2));
      const hpBlocked = this.hp;
      this.hp = Math.max(1, this.hp - blockedDmg);
      match.recordDamage?.(attacker, this, hpBlocked - this.hp);
      this.syncUltimateBar();
      // Incluso cubriéndose, los ataques a distancia o fuertes empujan ligeramente hacia atrás
      this.vx = (attackInfo.knockX || 0) * 0.34;
      match.vfx.spawnShockwave(this.x, this.centerY, 44, '#38bdf8', 4, 0.18);
      match.vfx.spawnText(this.x, this.y - this.height - 12, `BLOQUEO -${blockedDmg}`, '#7dd3fc', 0.85);
      return false;
    }

    const isCrit = Boolean(attackInfo.heavy && attackInfo.damage >= 115) || Math.random() < 0.1;
    const critMult = isCrit ? 1.35 : 1.0;
    const finalDmg = Math.max(5, Math.round(rawScaledDmg * critMult));
    const hpBefore = this.hp;
    this.hp = Math.max(this.immortal ? 1 : 0, this.hp - finalDmg);
    match.recordDamage?.(attacker, this, hpBefore - this.hp);
    this.syncUltimateBar();
    this.hitFlash = 1.0;
    if (this.canBattleEvolve && !this.inBattleEvolved) {
      this.battleEvoCharge = Math.min(100, (this.battleEvoCharge || 0) + finalDmg * 0.085);
    }
    if (attacker) {
      attacker.totalDamageDealt = (attacker.totalDamageDealt || 0) + finalDmg;
      if (attacker.canBattleEvolve && !attacker.inBattleEvolved) {
        attacker.battleEvoCharge = Math.min(100, (attacker.battleEvoCharge || 0) + finalDmg * 0.145);
      }
    }

    // Pasiva de Gengar: absorbe vida con Bola Sombra
    if (attacker && attacker.passiveActive && attacker.data.passive?.kind === 'drain' && category === 'special') {
      attacker.hp = Math.min(attacker.maxHp, attacker.hp + 24);
    }

    // Pasiva de Garchomp: Piel Tosca devuelve daño a quien golpee cuerpo a cuerpo
    if (pKind === 'thorns' && attackInfo.isCloseMelee && attacker && attacker.hp > 20) {
      attacker.hp = Math.max(1, attacker.hp - 18);
      match.vfx.spawnText(attacker.x, attacker.y - attacker.height - 10, '-18 PIEL TOSCA', '#fb7185', 0.82);
    }

    if (attackInfo.burn) this.burnTimer = Math.max(this.burnTimer, attackInfo.burn);
    if (attackInfo.blackFlame) this.blackFlame = true;
    if (attackInfo.slow) this.slowTimer = Math.max(this.slowTimer, attackInfo.slow);
    if (attackInfo.paralyze && this.hp > 0) {
      this.guarding = false;
      this.paralyzeTimer = Math.max(this.paralyzeTimer || 0, attackInfo.paralyze);
      this.paralyzeStyle = attackInfo.paralyzeStyle || 'electric';
      const pText =
        this.paralyzeStyle === 'web'
          ? '🕸️ ¡ENREDADO!'
          : this.paralyzeStyle === 'vines'
          ? '🌿 ¡ATRAPADO!'
          : this.paralyzeStyle === 'electric'
            ? '⚡ ¡PARALIZADO!'
            : '🔮 ¡INMOVILIZADO!';
      const pCol =
        this.paralyzeStyle === 'vines'
          ? '#4ade80'
          : this.paralyzeStyle === 'electric'
            ? '#fde047'
            : '#e879f9';
      match.vfx.spawnText(this.x, this.y - this.height - 16, pText, pCol, 0.84);
    }

    if (attacker) {
      attacker.comboHitsDisplay++;
      attacker.comboDisplayTimer = 1.8;
      attacker.maxCombo = Math.max(attacker.maxCombo || 0, attacker.comboHitsDisplay);
    }

    // Sistema de Tolerancia de 3 Golpes (Poise) — Jefes de Raid tienen tolerancia mayor según jugadores:
    const incomingPoise =
      attackInfo.poiseDamage ||
      (attacker && attacker.isExecutingUltHit ? 4 : attackInfo.damage >= 110 ? 4 : 1);
    this.poiseHits += incomingPoise;
    this.poiseResetTimer = 2.4;

    const hitDir = Math.sign(attackInfo.knockX || (attacker && attacker.x < this.x ? 1 : -1)) || 1;
    const raidPoise =
      this.raidPlayers >= 4 ? 9 : this.raidPlayers === 3 ? 7 : this.raidPlayers === 2 ? 5 : 0;
    const maxPoiseTolerance = Math.max(
      raidPoise,
      this.transformedMode === 'gigamax' || this.transformedMode === 'dynamax' ? 4 : 3
    );
    const tankedByPoise = this.poiseHits <= maxPoiseTolerance && this.hp > 0;

    if (tankedByPoise) {
      // Aguanta firme sin salir empujado ni perder la carga de su ataque
      this.poiseFlash = 1.0;
      this.vx *= 0.75;
      // Si NO está cargando un ataque ni es Jefe de Raid, una micro-pausa de 0.11s evita mash-trading injusto durante un combo
      if (!this.chargeKind && this.raidPlayers === 0) {
        this.physicalCooldown = Math.max(this.physicalCooldown, 0.11);
      }
      audio.play('poiseTank');
      match.vfx.addShake(3, 0.06);
      if (match.vfx.spawnHitSpark) {
        match.vfx.spawnHitSpark(this.x, this.centerY, '#94a3b8', false, hitDir, this.poiseHits);
      } else {
        match.vfx.spawnBurst(this.x, this.centerY, 5, { color: '#cbd5e1', speedMax: 140 });
      }
    } else {
      // Se rompe la tolerancia: recibe todo el empuje y el hitstun
      this.releaseAllGrabs();
      this.poiseHits = 0;
      this.poiseResetTimer = 0;
      const weightDiv = this.data.weight || 1.0;
      this.vx = (attackInfo.knockX || 0) / weightDiv;
      this.vy = (attackInfo.knockY || -100) / weightDiv;
      if (this.vy < -50) this.onGround = false;

      this.hitstunTimer = (attackInfo.hitstun || 0.22) * (this.data.hitRecovery || 1);

      const isBig = attackInfo.heavy || finalDmg >= 85 || incomingPoise >= 4;
      audio.play(isBig ? 'hitHeavy' : 'poiseBreak');
      if (audio.playElementalHit && attackInfo.type) {
        audio.playElementalHit(attackInfo.type, isBig);
      }
      match.triggerHitstop(isBig ? 0.026 : 0.016);
      match.vfx.addShake(isBig ? 9 : 6, isBig ? 0.16 : 0.11);

      if (match.vfx.spawnHitSpark) {
        match.vfx.spawnHitSpark(
          this.x,
          this.centerY,
          attacker ? attacker.data.color : '#fde047',
          true,
          hitDir,
          0,
          false,
          attacker ? attacker.data.type : 'normal'
        );
      }
      match.vfx.spawnBurst(this.x, this.centerY, isBig ? 16 : 10, {
        color: attacker ? attacker.data.color : '#fde047',
        speedMax: isBig ? 310 : 210,
      });
    }

    const dmgColor =
      typeMult >= 1.25
        ? '#fb923c'
        : typeMult <= 0.8
          ? '#94a3b8'
          : isCrit || finalDmg >= 95
            ? '#fde047'
            : category === 'special'
              ? '#67e8f9'
              : '#f8fafc';

    const effSuffix = typeMult >= 1.25 ? ' ▲' : typeMult <= 0.8 ? ' ▼' : isCrit ? '!' : '';

    if (attacker && attackInfo.isCloseMelee) {
      attacker.physComboHits = (attacker.physComboHits || 0) + 1;
      attacker.physComboAccumDmg = (attacker.physComboAccumDmg || 0) + finalDmg;
      attacker.physComboTimer = 2.1;
      const isFin = attackInfo.comboStep === 4 && attacker.physComboHits >= 2;
      match.vfx.spawnText(
        this.x + hitDir * 14,
        this.y - this.height - 6,
        `${finalDmg}${effSuffix}${isFin ? ' ★' : ''}`,
        isFin ? '#fde047' : dmgColor,
        isFin ? 0.86 : 0.74
      );
    } else {
      match.vfx.spawnText(
        this.x + hitDir * 14,
        this.y - this.height - 6,
        `${finalDmg}${effSuffix}`,
        dmgColor,
        finalDmg >= 95 ? 0.86 : 0.74
      );
    }

    if (this.hp <= 0) {
      if (attacker) attacker.koCount = (attacker.koCount || 0) + 1;
      this.triggerFaint(match);
    }

    return true;
  }
}

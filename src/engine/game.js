// Motor de juego 2.5D con soporte completo para:
// - 1v1, 2v2 y 3v3 por Equipos (Equipo Azul vs Equipo Rojo, hasta 6 Pokémon simultáneos)
// - Multijugador Online en Salas (Host autoritativo + interpolación suave en Clientes Invitados a 60 FPS)
// - Evoluciones progresivas (44 formas GBA), Alma Fantasmita al caer y resurrección iluminada en el siguiente round.

import { StateEncoder, StateTimeline } from '../net/netSync.js';
import { Prediction } from '../net/prediction.js';
import { ARENA_WIDTH, ARENA_HEIGHT, CRUMBLE_SEGMENTS, ITEM_TYPES, getStageById, isFighterImmuneToStage } from '../data/stages.js';
import {
  getPokemonById,
  LEGENDARY_BOSSES,
  getLineById,
  pickRivalForm,
} from '../data/pokemon.js';
import { ThreeArenaRenderer } from '../render/threeArena.js';
import { Fighter } from './fighter.js';
import { canDuel, startDuel, updateDuels, clearDuels, duelSnapshot } from './duel.js';
import { AIController } from './ai.js';
import { VFXManager } from './vfx.js';
import { InputManager } from './input.js';
import { audio } from './audio.js';
import { isSpriteReady, preloadSprites } from '../render/spriteAnimator.js';
import { createStageObjects, updateStageObjects, hitStageObjects, packObjects, unpackObjects } from './stageObjects.js';
import { getFormSpecBySpriteId, assignDistinctSkins } from '../data/movesCatalog.js';
import { TRAINING_LEVELS } from './ai.js';

export class RumbleGame {
  constructor(webglCanvas, overlayCanvas, callbacks = {}) {
    this.webglCanvas = webglCanvas;
    this.overlayCanvas = overlayCanvas;
    this.overlayCtx = overlayCanvas.getContext('2d');
    this.overlayCanvas.width = ARENA_WIDTH;
    this.overlayCanvas.height = ARENA_HEIGHT;

    this.callbacks = callbacks;
    this.input = new InputManager();
    this.input.onPausePressed = () => {
      if (this.callbacks.onPauseRequest) this.callbacks.onPauseRequest();
    };
    this.vfx = new VFXManager();
    this.renderer3D = new ThreeArenaRenderer(webglCanvas);
    this.vfx.attachRenderer3D(this.renderer3D);

    this.running = false;
    this.paused = false;
    this.isDisposed = false;

    this.mode = 'cpu';
    this.teamSize = 1; // 1 = 1v1, 2 = 2v2, 3 = 3v3
    this.netRole = 'offline'; // 'offline' | 'host' | 'guest'
    this.localClientId = null;

    this.difficulty = 'normal';
    this.roundsToWin = 2;
    this.itemsEnabled = true;
    this.roundTimeLimit = 150;

    this.arcadeStageIndex = 0;
    this.arcadeOpponents = [];

    this.fighters = [];
    this.slotControls = []; // { type: 'local0'|'local1'|'remote'|'cpu', ai, clientId }
    this.remoteInputs = new Map();
    this.remoteDisconnected = new Set();
    this.pendingNetVfx = [];
    this.netTickAccum = 0;
    this.netEncoder = null;
    this.netTimeline = null;
    this.prediction = null;
    this.netOwner = null;
    this.trail = [];
    this.guestInputAccum = 0;
    this.lastSentInputSig = '';

    this.duels = [];
    this.projectiles = [];
    this.items = [];
    this.platforms = [];
    this.hazardState = {};
    this.stageObjects = [];

    this.hitstopTimer = 0;
    this.timeScale = 1.0;
    this.slowMoTimer = 0;
    this.elapsedTime = 0;

    this.phase = 'idle';
    this.phaseTimer = 0;
    this.statusNotice = '';
    this.roundNumber = 1;
    this.faintedLastRoundSlots = new Set();
    this.wins = [0, 0]; // [Equipo Azul, Equipo Rojo]
    this.timeLeft = 150;
    this.crumbleMask = new Array(CRUMBLE_SEGMENTS).fill(false);
    this.crumbleWarn = new Array(CRUMBLE_SEGMENTS).fill(false);
    this.crumbleAnnounced = false;
    this.roundFightElapsed = 0;
    this.bloodmoonActive = false;
    if (this.renderer3D.setBloodmoonMode) {
      this.renderer3D.setBloodmoonMode(false);
    }

    this.lastFrameTs = 0;
    this.rafId = null;
  }

  // Una forma solo entra en escena cuando su sprite ya se puede dibujar
  isFormArtReady(fighter, spriteId) {
    return !spriteId || isSpriteReady(spriteId, fighter.isShiny);
  }

  get canControl() {
    return this.phase === 'fight';
  }

  getTeamSpawn(team, indexInTeam) {
    // Todos contra todos: repartidos a lo ancho, J1 a la izquierda y J2 a la derecha
    if (this.ffa) {
      const { wallLeft, wallRight, spawn1 } = this.stage;
      const spots = (this.ffaCount || 4) === 3 ? [0.14, 0.86, 0.5] : [0.14, 0.86, 0.38, 0.62];
      return { x: wallLeft + (wallRight - wallLeft) * spots[team % spots.length], y: spawn1.y };
    }
    const base = team === 0 ? this.stage.spawn1 : this.stage.spawn2;
    const offsets = team === 0 ? [0, -76, 66, -146] : [0, 66, -56, 132];
    const ox = offsets[indexInTeam % offsets.length] || 0;
    const clampedX = Math.max(this.stage.wallLeft + 46, Math.min(this.stage.wallRight - 46, base.x + ox));
    return { x: clampedX, y: base.y };
  }

  startMatch(config) {
    this.clearVictoryScene();
    this.mode = config.mode || 'cpu';
    this.teamSize = Number(config.teamSize) || 1;
    this.ffa = Boolean(config.ffa);
    this.vfx.ffa = this.ffa;
    this.netRole = config.netRole || 'offline';
    this.localClientId = config.localClientId || null;

    this.difficulty = config.difficulty || 'normal';
    this.trainingLevel = TRAINING_LEVELS[config.trainingLevel] ? config.trainingLevel : 'medium';
    this.roundsToWin = config.roundsToWin || 2;
    this.combatSettings = config.combatSettings || {
      enableMega: true,
      enableDynamax: true,
      enableZMoves: true,
      transformPref: 'auto',
      stageHazards: true,
      itemsEnabled: true,
    };
    this.itemsEnabled =
      config.itemsEnabled !== undefined ? config.itemsEnabled : this.combatSettings.itemsEnabled !== false;
    this.roundTimeLimit = config.timeLimit || 150;
    this.roundFightElapsed = 0;
    this.bloodmoonActive = false;

    this.p1Id = config.p1Id || 'charmander';
    this.p1Shiny = Boolean(config.p1Shiny);
    this.p1Build = config.p1Build || null;
    this.p2Id = config.p2Id || 'squirtle';
    this.p2Shiny = Boolean(config.p2Shiny);
    this.p2Build = config.p2Build || null;
    this.customP2Picked = Boolean(config.customP2Picked);
    this.humans = Number(config.humans) || 0; // Versus local por equipos: cuántas personas juegan
    this.seats = config.seats || null; // Sala local: mando o teclado de cada jugador
    this.mates = config.mates || null; // compañeros elegidos a mano; los huecos salen al azar
    this.spectate = Boolean(config.spectate); // Arcade jugado por la CPU, para mirar

    this.remoteInputs.clear();
    this.remoteDisconnected.clear();
    this.pendingNetVfx = [];
    this.netTickAccum = 0;
    this.netEncoder = this.netRole === 'host' ? new StateEncoder() : null;
    this.netTimeline = this.netRole === 'guest' ? new StateTimeline() : null;
    this.prediction = null;
    this.trail = [];
    this.keepAliveInBackground();

    this.vfx.onNetEvent =
      this.netRole === 'host'
        ? (ev) => {
            if (this.pendingNetVfx.length < 80) {
              this.pendingNetVfx.push(this.netOwner !== null && ev.t === 'slash' ? { ...ev, o: this.netOwner } : ev);
            }
          }
        : null;

    if (this.mode === 'arcade') {
      this.teamSize = 1;
      this.arcadeStageIndex = 0;
      const p1Form = getPokemonById(this.p1Id);
      const baseEvo = p1Form.tier;
      const used = [p1Form.lineId];
      // Rivales de su nivel, y después hasta uno más
      const pickRival = (tier) => {
        const form = pickRivalForm(tier, used);
        used.push(form.lineId);
        return form.id;
      };

      // Jefe Final exclusivamente Legendario
      const bossForm = LEGENDARY_BOSSES[Math.floor(Math.random() * LEGENDARY_BOSSES.length)] || getPokemonById('mewtwo');
      const bossStageMap = {
        mewtwo: 'distortion',
        lugia: 'skypillar',
        kyogre: 'indigo',
        groudon: 'volcano',
        rayquaza: 'skypillar',
      };

      this.arcadeOpponents = [
        {
          pokeId: this.customP2Picked ? this.p2Id : pickRival(baseEvo),
          stageId: config.stageId || 'indigo',
          diff: 'easy',
          boss: false,
          coinReward: 90,
        },
        { pokeId: pickRival(baseEvo), stageId: 'powerplant', diff: 'normal', boss: false, coinReward: 115 },
        { pokeId: pickRival(baseEvo + 1), stageId: 'volcano', diff: 'normal', boss: false, coinReward: 140 },
        { pokeId: pickRival(baseEvo + 1), stageId: 'rockcanyon', diff: 'hard', boss: false, coinReward: 175 },
        {
          pokeId: bossForm.id,
          stageId: bossStageMap[bossForm.id] || 'distortion',
          diff: 'hard',
          boss: true,
          bossPowerScale: baseEvo === 0 ? 0.78 : baseEvo === 1 ? 0.9 : 1.0,
          coinReward: 350,
        },
      ];
      this.setupArcadeEncounter();
    } else if (Array.isArray(config.lineup) && config.lineup.length >= 2) {
      this.stage = getStageById(config.stageId || 'indigo');
      this.initLineupEncounter(config.lineup, this.stage, this.difficulty);
    } else {
      this.stage = getStageById(config.stageId || 'indigo');
      const lineup = this.buildOfflineLineup(this.p1Id, this.p2Id);
      // Entrenamiento: los rivales juegan al nivel elegido; los aliados, normal
      if (this.mode === 'training') {
        for (const e of lineup) {
          e.aiDiff = e.team === 1 ? `train_${this.trainingLevel}` : 'normal';
          if (e.team === 1) e.label = `${e.label} · ${TRAINING_LEVELS[this.trainingLevel].name}`;
        }
      }
      this.initLineupEncounter(lineup, this.stage, this.difficulty);
    }

    if (!this.running) {
      this.running = true;
      this.lastFrameTs = performance.now();
      this.rafId = requestAnimationFrame((ts) => this.loop(ts));
    }
  }

  buildOfflineLineup(p1Id, p2Id) {
    const p1Form = getPokemonById(p1Id);
    const p2Form = getPokemonById(p2Id);

    const picked = (team, i) => this.mates?.[team]?.[i - 1] || null;
    const used = [p1Form.lineId, p2Form.lineId];
    for (const m of [...(this.mates?.[0] || []), ...(this.mates?.[1] || [])]) if (m) used.push(getPokemonById(m.pokeId).lineId);
    const nextBotPokeId = () => {
      const form = pickRivalForm(p1Form.tier - 1 + Math.floor(Math.random() * 3), used);
      used.push(form.lineId);
      return form.id;
    };

    // Las personas se reparten alternando: J1 azul, J2 rojo, J3 azul, J4 rojo
    const human = (team, i) => this.mode === 'pvp' && 2 * i + team < this.humans;

    const lineup = [];
    // Equipo 0 (Azul)
    for (let i = 0; i < this.teamSize; i++) {
      if (i === 0) {
        lineup.push({
          team: 0,
          pokeId: p1Form.id,
          isShiny: this.p1Shiny,
          buildConfig: this.p1Build,
          label: this.mode === 'spectate' ? 'CPU A1' : 'J1',
          control: this.mode === 'spectate' ? 'cpu' : 'local0',
          isLocalPlayer: this.mode !== 'spectate',
        });
      } else {
        lineup.push({
          team: 0,
          ...(picked(0, i) || { pokeId: nextBotPokeId(), isShiny: Math.random() < 0.08 }),
          label: human(0, i) ? `J${2 * i + 1}` : `ALIADO ${i + 1}`,
          control: human(0, i) ? `local${2 * i}` : 'cpu',
          isLocalPlayer: false,
        });
      }
    }

    // Equipo 1 (Rojo)
    for (let i = 0; i < this.teamSize; i++) {
      if (i === 0) {
        lineup.push({
          team: 1,
          pokeId: p2Form.id,
          isShiny: this.p2Shiny,
          buildConfig: this.p2Build,
          label: this.mode === 'pvp' ? 'J2' : this.mode === 'spectate' ? 'CPU R1' : 'CPU',
          control: this.mode === 'pvp' ? 'local1' : 'cpu',
          isLocalPlayer: false,
        });
      } else {
        lineup.push({
          team: 1,
          ...(picked(1, i) || { pokeId: nextBotPokeId(), isShiny: Math.random() < 0.08 }),
          label: human(1, i) ? `J${2 * i + 2}` : `RIVAL ${i + 1}`,
          control: human(1, i) ? `local${2 * i + 1}` : 'cpu',
          isLocalPlayer: false,
        });
      }
    }
    return lineup;
  }

  setupArcadeEncounter() {
    const step = this.arcadeOpponents[this.arcadeStageIndex];
    this.p2Id = step.pokeId;
    this.stage = getStageById(step.stageId);
    this.roundsToWin = 2;
    const lineup = [
      {
        team: 0,
        pokeId: this.p1Id,
        isShiny: this.p1Shiny,
        buildConfig: this.p1Build,
        label: this.spectate ? 'RETADOR' : 'J1',
        control: this.spectate ? 'cpu' : 'local0',
        isLocalPlayer: !this.spectate,
        aiDiff: 'hard',
      },
      {
        team: 1,
        pokeId: step.pokeId,
        isShiny: step.boss ? true : this.arcadeStageIndex === 0 ? this.p2Shiny : Math.random() < 0.08,
        buildConfig: this.arcadeStageIndex === 0 ? this.p2Build : null,
        isBoss: step.boss,
        bossPowerScale: step.bossPowerScale || 1.0,
        label: step.boss ? 'JEFE' : 'CPU',
        control: 'cpu',
        isLocalPlayer: false,
      },
    ];
    this.initLineupEncounter(lineup, this.stage, step.diff);
  }

  initLineupEncounter(lineup, stage, aiDiff) {
    this.stage = stage;
    this.ffaCount = this.ffa ? lineup.length : 0;
    this.wins = this.ffa ? lineup.map(() => 0) : [0, 0];
    // Estadísticas de toda la partida, por lugar (las rondas reinician a los peleadores, esto no)
    this.stats = lineup.map(() => ({ damage: 0, kos: 0, deaths: 0, lastHitBy: null, down: false }));
    // Con J3 o J4 (Todos contra todos o equipos) hay que repartir los mandos entre J1..J4
    const humans = lineup.filter((e) => String(e.control).startsWith('local')).length;
    if (this.seats && this.netRole === 'offline') this.input.assignSeats(this.seats);
    else this.input.assignPads(this.netRole === 'offline' && this.ffa ? humans : 0);
    this.roundNumber = 1;
    this.faintedLastRoundSlots.clear();

    this.renderer3D.buildStage(stage);
    audio.startAmbience(stage.id);

    this.fighters = [];
    this.slotControls = [];
    const teamCounts = [0, 0];

    lineup.forEach((entry, slotIdx) => {
      const team = this.ffa ? slotIdx : entry.team === 1 ? 1 : 0;
      const idxInTeam = this.ffa ? 0 : teamCounts[team]++;
      const spawn = this.getTeamSpawn(team, idxInTeam);
      const facing = this.facingFor(team, spawn.x);
      const pData = getPokemonById(entry.pokeId);

      const fighter = new Fighter(
        pData,
        slotIdx,
        spawn,
        facing,
        Boolean(entry.isBoss),
        Boolean(entry.isShiny),
        {
          team,
          label: entry.label,
          isLocalPlayer: Boolean(entry.isLocalPlayer),
          clientId: entry.clientId || null,
          bossPowerScale: entry.bossPowerScale || 1.0,
          raidPlayers: entry.raidPlayers || 0,
          altSkin: entry.altSkin || null,
          buildConfig: entry.buildConfig || null,
          zMovesEnabled: this.combatSettings?.enableZMoves !== false,
        }
      );
      fighter.isCpuTag = entry.control === 'cpu';
      const level = this.mode === 'training' && team === 1 ? TRAINING_LEVELS[this.trainingLevel] : null;
      fighter.trainingPower = level?.power || 1;
      fighter.trainingArmor = level?.armor || 1;
      fighter.immortal = level === TRAINING_LEVELS.dummy;

      this.fighters.push(fighter);
      this.slotControls.push({
        type: entry.control || 'cpu',
        clientId: entry.clientId || null,
        ai: new AIController(entry.aiDiff || aiDiff),
      });
    });

    assignDistinctSkins(this.fighters.map((fighter) => ({ fighter, cpu: Boolean(fighter.isCpuTag) })));

    this.teamSize = this.ffa ? 1 : Math.max(teamCounts[0], teamCounts[1], 1);
    audio.startBattleMusic({ boss: this.fighters.some((f) => f.isBoss), secret: this.fighters.some((f) => f.data.exclusive) });
    this.beginRound();
  }

  beginRound() {
    clearDuels(this);
    this.vfx.clear();
    this.projectiles = [];
    this.items = [];
    this.itemSpawnTimer = 6.5;
    this.itemCounter = 0;
    this.elapsedTime = 0;
    this.hitstopTimer = 0;
    this.activeCutscene = null;
    this.timeScale = 1.0;
    this.slowMoTimer = 0;
    this.timeLeft = this.roundTimeLimit;

    this.platforms = this.stage.platforms.map((p) => ({
      ...p,
      baseX: p.x,
      baseY: p.y,
      dx: 0,
    }));

    this.hazardState = {
      timer: 5.0,
      geysers: null,
      teslaPhase: 'idle',
      windActive: false,
      windDir: 1,
      rocks: null,
      rift: null,
      beltDir: 1,
      beltTimer: 9,
      cycle: 0,
      tide: null,
      tideLevel: 0,
    };
    this.stageObjects = this.combatSettings?.stageHazards !== false ? createStageObjects(this.stage) : [];
    this.hintPending = this.roundNumber === 1 && this.stageObjects.length > 0;
    this.crumbleMask = new Array(CRUMBLE_SEGMENTS).fill(false);
    this.crumbleWarn = new Array(CRUMBLE_SEGMENTS).fill(false);
    this.crumbleAnnounced = false;
    this.roundFightElapsed = 0;
    this.bloodmoonActive = false;
    if (this.renderer3D.setBloodmoonMode) {
      this.renderer3D.setBloodmoonMode(false);
    }

    const teamCounts = [0, 0];
    let anyReviving = false;

    this.fighters.forEach((f, idx) => {
      const idxInTeam = this.ffa ? 0 : teamCounts[f.team]++;
      const spawn = this.getTeamSpawn(f.team, idxInTeam);
      const facing = this.facingFor(f.team, spawn.x);
      const shouldRevive = this.roundNumber > 1 && this.faintedLastRoundSlots.has(idx);
      if (shouldRevive) anyReviving = true;

      f.resetForRound(spawn, facing, shouldRevive);
      if (shouldRevive && this.netRole !== 'guest') {
        this.vfx.spawnSoulReturn(f, 0.92);
      }
    });
    // Entre rondas, quien va en una fase menor que su rival evoluciona una fase hasta ponerse a la par
    if (this.roundNumber > 1 && this.netRole !== 'guest') this.catchUpEvolutions();
    // Ditto se mimetiza con un rival apenas empieza la ronda (en línea, lo decide el anfitrión)
    if (this.netRole !== 'guest') {
      for (const f of this.fighters) {
        if (f.data.id === 'ditto') f.copyRival(this.getEnemiesOf(f).find((e) => e.data.id !== 'ditto')?.data);
      }
    }
    for (const f of this.fighters) {
      if (f.data.nextEvoId) preloadSprites([f.data.nextEvoId], f.isShiny);
    }
    this.vfx.preloadHdSprites(this.fighters);
    if (audio.preloadCries) audio.preloadCries(this.fighters);
    if (audio.preloadAnnouncer) audio.preloadAnnouncer();

    if (this.roundNumber === 1 && this.fighters.length > 0) {
      this.introQueue = this.fighters.map((f) => f.slot);
      this.introIndex = 0;
      this.introWait = 0;
      this.phase = 'intro';
      this.statusNotice = '';
      const hasLegendaryBoss = this.fighters.some((f) => f.isBoss || f.data?.isLegendary);
      if (audio.playAnnouncer) {
        audio.playAnnouncer(hasLegendaryBoss ? 'intro_boss' : 'intro_contenders');
      }
      this.startIntroForSlot(this.introQueue[0]);
    } else {
      this.introSlot = -1;
      this.phase = 'countdown';
      this.phaseTimer = 1.6;
      this.statusNotice = `RONDA ${this.roundNumber} • ¡LISTOS!`;
      if (audio.playAnnouncer) {
        if (this.isDecidingRound()) audio.playAnnouncer('round_final');
        else if (this.roundNumber === 2) audio.playAnnouncer('round_2');
      }
    }

    if (this.callbacks.onRoundStart) {
      this.callbacks.onRoundStart(this.getHudSnapshot());
    }
  }

  catchUpEvolutions() {
    const behind = (f) =>
      !f.isBoss && f.data.nextEvoId &&
      this.getEnemiesOf(f).some((e) => (e.data.evoStage || 0) > (f.data.evoStage || 0) || (e.data.tier || 0) > (f.data.tier || 0));
    // Primero se decide quién evoluciona y después se aplica, para que dos no se persigan entre sí
    for (const f of this.fighters.filter(behind)) f.evolveInBattle(this, f.data.nextEvoId, { catchUp: true });
  }

  startIntroForSlot(slot, fromNet = false) {
    this.introSlot = slot;
    this.phaseTimer = this.fighters.length > 2 ? 0.92 : 1.2;
    const f = this.fighters[slot];
    if (!f) return;
    f.vy = -215;
    f.onGround = false;
    f.vx = f.facing * 52;
    f.state = 'attack1';
    f.actionAnim = '';
    f.setActionAnim('attack1');
    f.attackAnimTimer = 0.55;
    if (audio.playPokemonCry) {
      audio.playPokemonCry(f.data.id, 'heavy');
    }
    this.vfx.spawnShockwave(f.x, f.centerY, 92, f.data.color, 5, 0.34, fromNet);
    this.vfx.spawnBurst(f.x, f.centerY, 14, { color: f.data.color, speedMax: 230 }, fromNet);
  }

  togglePause() {
    if (!this.running || this.phase === 'matchEnd') return this.paused;
    // En partidas online el tiempo corre en tiempo real sin congelar la sala
    if (this.netRole !== 'offline') return false;
    this.paused = !this.paused;
    return this.paused;
  }

  stop() {
    this.clearVictoryScene();
    this.input.assignPads(0);
    this.running = false;
    this.paused = false;
    this.vfx.onNetEvent = null;
    if (this.rafId) {
      cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
    audio.stopMusic();
    audio.stopAmbience();
  }

  triggerHitstop(duration = 0.02) {
    this.hitstopTimer = Math.max(this.hitstopTimer, duration);
  }

  triggerBattleEvolutionCutscene(fighter, prevName = '', newName = '', prevSpriteId = null, fromNet = false) {
    if (fighter?.isLocalPlayer) this.callbacks.onLocalEvolved?.(fighter.data.id);
    if (!fighter || (this.activeCutscene && this.activeCutscene.kind === 'ultHit')) return;
    audio.play('passiveAwaken');
    if (audio.playPokemonCry) {
      audio.playPokemonCry(fighter.data.id, 'ult');
    }
    if (this.vfx.preloadHdSprites) {
      this.vfx.preloadHdSprites([fighter]);
    }
    this.vfx.spawnShockwave(fighter.x, fighter.centerY, 155, '#38bdf8', 7, 0.52, true);
    this.vfx.spawnBurst(fighter.x, fighter.centerY, 28, { color: '#fef08a', speedMax: 330 }, true);
    this.vfx.addShake(9, 0.22);
    this.activeCutscene = {
      kind: 'battleEvo',
      fighter,
      prevName: prevName || 'Básico',
      newName: newName || fighter.name,
      prevSpriteId: prevSpriteId || fighter.data.id,
      timer: 1.12,
      maxTimer: 1.12,
    };
    if (!fromNet && this.netRole === 'host') {
      this.pendingNetVfx.push({
        t: 'csEvo',
        slot: fighter.slot,
        formId: fighter.data.id,
        prevId: prevSpriteId || fighter.data.id,
      });
    }
  }

  triggerTransformationCutscene(fighter, transformKind = 'mega', spec = null, fromNet = false) {
    if (!fighter || (this.activeCutscene && this.activeCutscene.kind === 'ultHit')) return;
    audio.play('passiveAwaken');
    if (audio.playPokemonCry) {
      audio.playPokemonCry(fighter.data.id, 'ult');
    }
    const isColossal = transformKind === 'gigamax' || transformKind === 'dynamax';
    const accent = isColossal ? '#e11d48' : transformKind === 'primal' ? '#f97316' : '#f472b6';
    this.vfx.spawnShockwave(fighter.x, fighter.centerY, 150, accent, 7, 0.5, true);
    this.vfx.spawnBurst(fighter.x, fighter.centerY, 26, { color: accent, speedMax: 320 }, true);
    this.vfx.addShake(11, 0.25);
    this.activeCutscene = {
      kind: 'transform',
      transformKind,
      spec,
      fighter,
      timer: 1.15,
      maxTimer: 1.15,
    };
    if (fighter.data.id === 'genio') audio.playAnnouncer('win/genio_grito'); // ¡GENIOOOOO!
    if (fighter.data.id === 'lucho') audio.playAnnouncer('win/lucho_grito'); // ¡GENIO LUCHO!
    if (!fromNet && this.netRole === 'host') {
      this.pendingNetVfx.push({ t: 'csTrans', slot: fighter.slot, k: transformKind });
    }
  }

  triggerUltReadyCutscene(fighter, fromNet = false) {
    if (!fighter || (this.activeCutscene && this.activeCutscene.kind === 'ultHit')) return;
    audio.play('ultReadySurge');
    this.vfx.spawnShockwave(fighter.x, fighter.centerY, 105, fighter.data.color, 6, 0.42, true);
    this.vfx.spawnBurst(fighter.x, fighter.centerY, 18, { color: fighter.data.color, speedMax: 240 }, true);
    this.activeCutscene = {
      kind: 'ultReady',
      fighter,
      timer: 0.42,
      maxTimer: 0.42,
    };
    if (!fromNet && this.netRole === 'host') {
      this.pendingNetVfx.push({ t: 'csReady', slot: fighter.slot });
    }
  }

  triggerUltHitCutscene(attacker, defender, attackInfo = null, fromNet = false) {
    if (!attacker || !defender) return;
    // Kevin: al acertar la ulti, llueven postes alrededor del rival
    if (!fromNet && attacker.data.id === 'kevin') {
      const clamp = (x) => Math.max(this.stage.wallLeft + 40, Math.min(this.stage.wallRight - 40, x));
      attacker.doomStrikes = [0, -90, 80, -30, 130, -140, 30, 0].map((dx, k) => ({ x: Math.round(clamp(defender.x + dx)), y: this.stage.groundY, t: 0.8 + k * 0.22 }));
    }
    audio.play('ultCinematicHit');
    if (audio.playPokemonCry) {
      audio.playPokemonCry(attacker.data.id, 'ult');
    }
    const dir = defender.x >= attacker.x ? 1 : -1;
    attacker.facing = dir;
    defender.facing = -dir;
    attacker.vx = 0;
    attacker.vy = 0;
    defender.vx = 0;
    defender.vy = 0;

    const lineId = attacker.data.lineId || attacker.data.id;
    const isMelee =
      attacker.data.moves?.ultimate?.style === 'melee' ||
      ['machamp', 'blaziken', 'scizor', 'garchomp', 'metagross', 'groudon', 'rayquaza'].includes(lineId);

    this.activeCutscene = {
      kind: 'ultHit',
      attacker,
      defender,
      attackInfo,
      isMelee,
      dir,
      startAtkX: attacker.x,
      startAtkY: attacker.y,
      baseDefX: defender.x,
      baseDefY: defender.y,
      lastRushStep: -1,
      timer: 1.48,
      maxTimer: 1.48,
      impactApplied: false,
    };
    if (!fromNet && this.netRole === 'host') {
      this.pendingNetVfx.push({ t: 'csUlt', a: attacker.slot, d: defender.slot });
    }
  }

  tickActiveCutscene(rawDt) {
    if (!this.activeCutscene) return false;
    const cs = this.activeCutscene;
    cs.timer -= rawDt;
    const prog = Math.max(0, Math.min(1, 1 - cs.timer / Math.max(0.01, cs.maxTimer)));

    const slowDt = cs.kind === 'ultHit' ? rawDt * 0.22 : rawDt * 0.08;
    this.elapsedTime += slowDt;
    this.updatePlatforms();

    if (cs.fighter) cs.fighter.actionAnimTime += rawDt * 1.45;

    // Coreografía real en el estadio desde el sprite original del Pokémon
    if (cs.kind === 'ultHit' && cs.attacker && cs.defender) {
      const atk = cs.attacker;
      const def = cs.defender;
      const dir = cs.dir || (def.x >= atk.x ? 1 : -1);
      const clampX = (xv) => Math.max(this.stage.wallLeft + 28, Math.min(this.stage.wallRight - 28, xv));

      if (prog < 0.22) {
        // Acto 1: Preparación / Carga visible en el sprite original
        const cFrac = prog / 0.22;
        atk.facing = dir;
        atk.x = clampX(cs.startAtkX - dir * 14 * Math.sin(cFrac * Math.PI * 0.5));
        atk.setActionAnim(cs.isMelee ? 'guard' : 'shoot');
        atk.actionAnimTime += rawDt * 1.85;
        def.setActionAnim('idle');
        def.actionAnimTime += rawDt * 0.8;
      } else if (!cs.impactApplied) {
        // Acto 2: El Pokémon ejecuta gráficamente su movimiento desde su propio sprite en la arena
        const fProg = Math.min(1, (prog - 0.22) / 0.54);
        if (cs.isMelee) {
          const strikeBaseX = clampX(cs.baseDefX - dir * 50);
          if (fProg < 0.22) {
            const dashT = fProg / 0.22;
            const prevX = atk.x;
            atk.x = cs.startAtkX + (strikeBaseX - cs.startAtkX) * (1 - Math.pow(1 - dashT, 2));
            if (Math.abs(atk.x - prevX) > 4) {
              atk.afterimages.push({
                x: prevX,
                y: atk.y,
                anim: 'attack1',
                animTime: atk.actionAnimTime,
                facing: dir,
                color: atk.data.color,
                life: 0.14,
                maxLife: 0.14,
              });
              if (atk.afterimages.length > 6) atk.afterimages.shift();
            }
            atk.setActionAnim('attack1');
            atk.actionAnimTime += rawDt * 3.6;
          } else {
            const flurryT = (fProg - 0.22) / 0.78;
            const step = Math.min(5, Math.floor(flurryT * 6));
            const hopOffsets = [
              { dx: -48, dy: 0, anim: 'attack1', face: 1 },
              { dx: -38, dy: -14, anim: 'attack2', face: 1 },
              { dx: 44, dy: -8, anim: 'attack1', face: -1 },
              { dx: -44, dy: -24, anim: 'attack2', face: 1 },
              { dx: 40, dy: 0, anim: 'attack1', face: -1 },
              { dx: -36, dy: -10, anim: 'attack2', face: 1 },
            ];
            const pose = hopOffsets[step];
            atk.facing = dir * pose.face;
            atk.x = clampX(cs.baseDefX + dir * pose.dx);
            atk.y = cs.baseDefY + pose.dy;
            atk.setActionAnim(pose.anim);
            atk.actionAnimTime += rawDt * 4.2;
            if (step !== cs.lastRushStep) {
              cs.lastRushStep = step;
              def.hitFlash = 0.9;
              this.vfx.addShake(5, 0.08);
            }
          }
          def.x = clampX(cs.baseDefX + Math.sin(fProg * 42) * 5);
          def.setActionAnim('hurt');
          def.actionAnimTime += rawDt * 1.4;
        } else {
          // Ataque de Rango: el sprite original se impulsa en pose de disparo lanzando el poder
          const thrust = Math.sin(Math.min(1, fProg * 2.4) * Math.PI * 0.5);
          atk.facing = dir;
          atk.x = clampX(cs.startAtkX + dir * 12 * thrust);
          atk.setActionAnim('shoot');
          atk.actionAnimTime += rawDt * 2.7;
          if (fProg > 0.24) {
            def.x = clampX(cs.baseDefX + dir * fProg * 14 + Math.sin(fProg * 46) * 4);
            def.hitFlash = 0.85;
            def.setActionAnim('hurt');
          }
          def.actionAnimTime += rawDt * 1.2;
        }
      } else {
        // Acto 3: Impacto final aplicado — el rival sale despedido por el estadio
        atk.setActionAnim(cs.isMelee ? 'attack2' : 'shoot');
        atk.actionAnimTime += rawDt * 1.2;
        if (cs.isMelee) {
          atk.y += (cs.baseDefY - atk.y) * Math.min(1, rawDt * 12);
        }
        if (this.netRole !== 'guest') {
          const launchDt = rawDt * 0.34;
          def.vy += 1500 * launchDt;
          def.x = clampX(def.x + def.vx * launchDt);
          def.y = Math.min(this.stage.groundY, def.y + def.vy * launchDt);
        }
        def.setActionAnim('hurt');
      }
    }

    this.vfx.update(rawDt * 0.32);

    if (cs.kind === 'ultHit' && !cs.impactApplied && cs.timer <= 0.36) {
      cs.impactApplied = true;
      if (cs.isMelee && cs.attacker) {
        cs.attacker.facing = cs.dir || 1;
        cs.attacker.y = cs.baseDefY;
      }
      if (this.netRole !== 'guest' && cs.defender && cs.attackInfo) {
        cs.attacker.isExecutingUltHit = true;
        this.applyAttackHit(cs.attacker, cs.defender, cs.attackInfo);
        cs.attacker.isExecutingUltHit = false;
        this.vfx.spawnShockwave(cs.defender.x, cs.defender.centerY, 155, cs.attacker.data.color, 7, 0.38);
        this.vfx.spawnBurst(cs.defender.x, cs.defender.centerY, 22, {
          color: cs.attacker.data.color,
          speedMax: 350,
        });
        this.vfx.addShake(12, 0.24);
      } else {
        this.vfx.addShake(11, 0.22);
      }
    }

    if (cs.timer <= 0) {
      this.activeCutscene = null;
      if (this.netRole !== 'guest' && this.phase === 'fight') {
        if (this.isRoundOver()) {
          this.handleRoundFinish(false);
        }
      }
    }

    if (this.callbacks.onHudUpdate) {
      this.callbacks.onHudUpdate(this.getHudSnapshot());
    }
    return true;
  }

  // La ronda termina cuando queda en pie un solo equipo (o nadie)
  isRoundOver() {
    return new Set(this.fighters.filter((f) => f.hp > 0 && !f.isFainted).map((f) => f.team)).size < 2;
  }

  facingFor(team, x) {
    if (this.ffa) return x < (this.stage.wallLeft + this.stage.wallRight) / 2 ? 1 : -1;
    return team === 0 ? 1 : -1;
  }

  // Ronda definitiva: hay empate en la punta y a los de arriba les falta una
  isDecidingRound() {
    const top = Math.max(...this.wins);
    return this.roundNumber >= 2 && top >= this.roundsToWin - 1 && this.wins.filter((w) => w === top).length > 1;
  }

  grabClash(a, b) {
    const dir = Math.sign(a.x - b.x) || -a.facing;
    for (const [f, away] of [[a, dir], [b, -dir]]) {
      f.releaseAllGrabs();
      f.vx = away * 620;
      f.vy = -300;
      f.onGround = false;
      f.facing = -away;
      f.hitstunTimer = 0.34;
      f.grabCooldown = 0.8;
      f.chargeKind = null;
      f.attackAnimTimer = 0;
      f.grabTriedAt = -9;
    }
    const x = (a.x + b.x) / 2;
    const y = (a.centerY + b.centerY) / 2;
    this.vfx.spawnShockwave(x, y, 110, '#fde047', 8, 0.32);
    this.vfx.spawnShockwave(x, y, 70, '#ffffff', 5, 0.24);
    this.vfx.spawnBurst(x, y, 22, { color: '#fde047', speedMax: 300 });
    this.vfx.spawnText(x, y - 50, '¡CHOQUE!', '#fde047');
    this.vfx.addShake(10, 0.25);
    audio.play('poiseBreak');
    this.triggerHitstop(0.09);
  }

  recordDamage(attacker, target, amount) {
    const hurt = this.stats?.[target.slot];
    if (!hurt || !attacker || attacker === target || amount <= 0) return;
    hurt.lastHitBy = attacker.slot;
    if (this.stats[attacker.slot]) this.stats[attacker.slot].damage += amount;
  }

  // Cada caída suma una muerte, y una baja al último que le pegó
  countDeaths() {
    for (const f of this.fighters) {
      const s = this.stats?.[f.slot];
      if (!s) continue;
      const down = f.hp <= 0 || f.isFainted;
      if (down && !s.down) {
        s.deaths += 1;
        if (s.lastHitBy !== null && this.stats[s.lastHitBy]) this.stats[s.lastHitBy].kos += 1;
      }
      if (!down && s.down) s.lastHitBy = null;
      s.down = down;
    }
  }

  // Tabla de Todos contra todos: más bajas; si empatan, más daño; después menos muertes y más rondas
  standings() {
    return this.fighters
      .map((f) => {
        const s = this.stats[f.slot];
        return {
          slot: f.slot,
          team: f.team,
          label: f.tagLabel,
          name: f.name,
          spriteId: f.activeSpriteId || f.data.id,
          shiny: f.isShiny,
          damage: Math.round(s.damage),
          kos: s.kos,
          deaths: s.deaths,
          wins: this.wins[f.team] || 0,
        };
      })
      .sort((a, b) => b.kos - a.kos || b.damage - a.damage || a.deaths - b.deaths || b.wins - a.wins || a.slot - b.slot);
  }

  getEnemiesOf(fighter) {
    return this.fighters.filter((f) => f.team !== fighter.team && !f.isFainted && f.hp > 0);
  }

  getOpponent(fighter) {
    const enemies = this.getEnemiesOf(fighter);
    if (enemies.length === 0) {
      return this.fighters.find((f) => f.team !== fighter.team) || null;
    }
    let best = enemies[0];
    let bestDist = Math.hypot(best.x - fighter.x, best.centerY - fighter.centerY);
    for (let i = 1; i < enemies.length; i++) {
      const d = Math.hypot(enemies[i].x - fighter.x, enemies[i].centerY - fighter.centerY);
      if (d < bestDist) {
        bestDist = d;
        best = enemies[i];
      }
    }
    return best;
  }

  // --- RED ONLINE (HOST <-> INVITADOS) ---

  receiveRemoteGuestInput(clientId, pkt) {
    let state = this.remoteInputs.get(clientId);
    if (!state) {
      state = {
        left: false,
        right: false,
        up: false,
        down: false,
        guardDown: false,
        physicalDown: false,
        specialDown: false,
        grabDown: false,
        downPressed: false,
        jumpBuf: 0,
        physBuf: 0,
        specBuf: 0,
        sigBuf: 0,
        grabBuf: 0,
        transBuf: 0,
        ultBuf: 0,
        dashDir: 0,
        dashBuf: 0,
      };
      this.remoteInputs.set(clientId, state);
    }
    state.left = Boolean(pkt.l);
    state.right = Boolean(pkt.r);
    state.up = Boolean(pkt.u);
    state.down = Boolean(pkt.d);
    state.guardDown = Boolean(pkt.g);
    state.physicalDown = Boolean(pkt.pd);
    state.specialDown = Boolean(pkt.sd);
    state.grabDown = Boolean(pkt.bd);
    if (pkt.dp) state.downPressed = true;
    if (pkt.j) state.jumpBuf = 0.16;
    if (pkt.p) state.physBuf = 0.16;
    if (pkt.s) state.specBuf = 0.16;
    if (pkt.sg) state.sigBuf = 0.2;
    if (pkt.gb) state.grabBuf = 0.16;
    if (pkt.tf) state.transBuf = 0.22;
    if (pkt.ul) state.ultBuf = 0.2;
    if (pkt.dd) {
      state.dashDir = pkt.dd;
      state.dashBuf = 0.16;
    }
    state.q = pkt.q;
    state.vt = pkt.vt;
    state.at = performance.now();
  }

  // Dónde estaba cada uno en los últimos instantes, para juzgar los golpes de los jugadores remotos
  recordTrail() {
    const now = performance.now();
    this.trail.push({ t: now, p: this.fighters.map((f) => [f.x, f.centerY]) });
    while (now - this.trail[0].t > 450) this.trail.shift();
  }

  // El invitado ve al rival con un pequeño atraso: el golpe vale si le pega ahora o donde lo veía (400 ms como mucho)
  meleeDistance(attacker, enemy, x, y) {
    const now = Math.hypot(enemy.x - x, enemy.centerY - y);
    if (this.netRole !== 'host') return now;
    const ctrl = this.slotControls[attacker.slot];
    const seen = ctrl?.type === 'remote' ? this.remoteInputs.get(ctrl.clientId)?.vt : 0;
    if (!seen) return now;
    const since = Math.max(seen, performance.now() - 400);
    const past = this.trail.find((s) => s.t >= since)?.p[enemy.slot];
    return past ? Math.min(now, Math.hypot(past[0] - x, past[1] - y)) : now;
  }

  // Lo que necesita el invitado para predecir: qué orden suya se aplicó y si puede moverse
  packControl(f) {
    const ctrl = this.slotControls[f.slot];
    if (ctrl?.type !== 'remote') return {};
    const st = this.remoteInputs.get(ctrl.clientId);
    const locked =
      f.hitstunTimer > 0 || f.paralyzeTimer > 0 || f.duel || f.grabbedBy || f.grabbingTarget || f.isFainted || f.hp <= 0 ||
      f.reviveDownTimer > 0 || this.activeCutscene;
    return {
      og: f.onGround ? 1 : 0,
      jl: f.jumpsLeft,
      lk: locked ? 1 : 0,
      ...(st?.q ? { aq: st.q, aa: Math.round(performance.now() - st.at) } : {}),
    };
  }

  // El navegador congela las pestañas ocultas: si el anfitrión cambia de ventana, un reloj aparte sigue el combate
  keepAliveInBackground() {
    if (this.netRole !== 'host' || this.backgroundClock) return;
    const code = 'setInterval(() => postMessage(0), 16)';
    this.backgroundClock = new Worker(URL.createObjectURL(new Blob([code], { type: 'text/javascript' })));
    this.backgroundClock.onmessage = () => {
      if (document.hidden && this.running && this.netRole === 'host') this.step(performance.now(), false);
    };
  }

  markRemoteClientDisconnected(clientId) {
    this.remoteDisconnected.add(clientId);
  }

  getRemoteInputForSlot(clientId, dt) {
    const st = this.remoteInputs.get(clientId);
    if (!st) {
      return {
        left: false,
        right: false,
        up: false,
        down: false,
        guardDown: false,
        physicalDown: false,
        specialDown: false,
        downPressed: false,
        jumpBuffered: false,
        physicalBuffered: false,
        specialBuffered: false,
        ultimateBuffered: false,
        dashDir: 0,
        consume: () => false,
      };
    }
    if (st.jumpBuf > 0) st.jumpBuf = Math.max(0, st.jumpBuf - dt);
    if (st.physBuf > 0) st.physBuf = Math.max(0, st.physBuf - dt);
    if (st.specBuf > 0) st.specBuf = Math.max(0, st.specBuf - dt);
    if (st.sigBuf > 0) st.sigBuf = Math.max(0, st.sigBuf - dt);
    if (st.grabBuf > 0) st.grabBuf = Math.max(0, st.grabBuf - dt);
    if (st.transBuf > 0) st.transBuf = Math.max(0, st.transBuf - dt);
    if (st.ultBuf > 0) st.ultBuf = Math.max(0, st.ultBuf - dt);
    if (st.dashBuf > 0) st.dashBuf = Math.max(0, st.dashBuf - dt);

    const dp = st.downPressed;
    st.downPressed = false;

    return {
      left: st.left,
      right: st.right,
      up: st.up,
      down: st.down,
      guardDown: st.guardDown,
      physicalDown: st.physicalDown,
      specialDown: st.specialDown,
      grabDown: st.grabDown,
      downPressed: dp,
      jumpBuffered: st.jumpBuf > 0,
      physicalBuffered: st.physBuf > 0,
      specialBuffered: st.specBuf > 0,
      signatureBuffered: st.sigBuf > 0,
      grabBuffered: st.grabBuf > 0,
      transformBuffered: st.transBuf > 0,
      ultimateBuffered: st.ultBuf > 0,
      dashDir: st.dashBuf > 0 ? st.dashDir : 0,
      consume: (key) => {
        if (key === 'jump' && st.jumpBuf > 0) {
          st.jumpBuf = 0;
          return true;
        }
        if (key === 'physical' && st.physBuf > 0) {
          st.physBuf = 0;
          return true;
        }
        if (key === 'special' && st.specBuf > 0) {
          st.specBuf = 0;
          return true;
        }
        if (key === 'signature' && st.sigBuf > 0) {
          st.sigBuf = 0;
          return true;
        }
        if (key === 'grab' && st.grabBuf > 0) {
          st.grabBuf = 0;
          return true;
        }
        if (key === 'transform' && st.transBuf > 0) {
          st.transBuf = 0;
          return true;
        }
        if (key === 'ultimate' && st.ultBuf > 0) {
          st.ultBuf = 0;
          return true;
        }
        return false;
      },
    };
  }

  buildNetStatePacket() {
    const ev = this.pendingNetVfx.splice(0, this.pendingNetVfx.length);
    return {
      et: Math.round(this.elapsedTime * 1000) / 1000,
      ph: this.phase,
      is: this.introSlot ?? -1,
      rn: this.roundNumber,
      tl: Math.round(this.timeLeft * 10) / 10,
      w: this.wins,
      sn: this.statusNotice,
      cm: this.crumbleMask.map((v) => (v ? 1 : 0)),
      cw: this.crumbleWarn.map((v) => (v ? 1 : 0)),
      bm: this.bloodmoonActive ? 1 : 0,
      hz: this.packHazards(),
      ob: packObjects(this.stageObjects),
      f: this.fighters.map((f) => ({
        x: Math.round(f.x * 10) / 10,
        y: Math.round(f.y * 10) / 10,
        vx: Math.round(f.vx),
        vy: Math.round(f.vy),
        fc: f.facing,
        hp: Math.ceil(f.hp),
        uc: Math.round(f.ultimateCharge),
        uu: f.ultimateUnlocked ? 1 : 0,
        us: f.ultimateUsed ? 1 : 0,
        pa: f.passiveActive ? 1 : 0,
        gd: f.guarding ? 1 : 0,
        fn: f.isFainted ? 1 : 0,
        rv: Math.round(f.reviveGlowTimer * 100) / 100,
        rd: Math.round(f.reviveDownTimer * 100) / 100,
        hf: Math.round(f.hitFlash * 100) / 100,
        an: f.actionAnim,
        cd: Math.round(f.specialCooldown * 10) / 10,
        cb: f.comboHitsDisplay,
        cg: f.chargeKind === 'physical' ? 1 : f.chargeKind === 'special' ? 2 : 0,
        cr: Math.round((f.chargeRatio || 0) * 100) / 100,
        ps: f.poiseHits || 0,
        gt: f.grabbingTarget ? f.grabbingTarget.slot : -1,
        gh: Math.round((f.grabHoldTimer || 0) * 10) / 10,
        gx: f.grabAimX || 0,
        gy: f.grabAimY || 0,
        ew: f.escapeWiggleCount || 0,
        sc: Math.round((f.signatureCooldown || 0) * 10) / 10,
        tr: f.transformReady ? 1 : 0,
        tm: f.transformedMode || '',
        bf: f.blackFlame && f.burnTimer > 0 ? 1 : 0,
        hv: f.heavyTimer > 0 ? 1 : 0,
        ds: f.doomStrikes?.length ? f.doomStrikes.map((s) => [s.x, Math.round(s.t * 100) / 100, s.y]) : undefined,
        as: f.activeSpriteId || f.data.id,
        nx: f.data.nextEvoId || null,
        fid: f.data.id,
        mhp: f.maxHp,
        evc: Math.round(f.battleEvoCharge || 0),
        ibe: f.inBattleEvolved ? 1 : 0,
        mm: f.isMimic ? 1 : 0,
        vs: Math.round((f.visualScaleMult || 1) * 100) / 100,
        pz: Math.round((f.paralyzeTimer || 0) * 100) / 100,
        pzs: f.paralyzeStyle || '',
        ...this.packControl(f),
      })),
      pr: this.projectiles.map((p) => ({
        k: p.kind,
        x: Math.round(p.x),
        y: Math.round(p.y),
        vx: Math.round(p.vx),
        r: p.radius,
        c: p.color,
        cc: p.coreColor,
        sh: p.shuriken ? 1 : 0,
        us: p.isUltimateShot ? 1 : 0,
      })),
      du: duelSnapshot(this),
      it: this.items.map((it) => ({
        id: it.idNum,
        x: Math.round(it.x),
        y: Math.round(it.y),
        tid: it.type.id,
      })),
      ev,
    };
  }

  packHazards() {
    const h = this.hazardState;
    const pt = (o) => ({ x: Math.round(o.x), y: Math.round(o.y || 0), phase: o.phase });
    return {
      geysers: h.geysers?.map(pt) || null,
      rocks: h.rocks?.map(pt) || null,
      teslaPhase: h.teslaPhase,
      windActive: h.windActive,
      windDir: h.windDir,
      beltDir: h.beltDir,
      tideLevel: Math.round(h.tideLevel),
      rift: h.rift ? { ...pt(h.rift), k: Math.round(h.rift.k * 100) / 100 } : null,
    };
  }

  // Estado recién llegado del anfitrión: se guarda y se muestra cuando le toca
  receiveNetState(pkt) {
    if (this.netTimeline) this.netTimeline.push(pkt, performance.now());
  }

  // 60 envíos por segundo constantes, también durante cinemáticas y pausas de impacto
  sendNetState(rawDt) {
    this.netTickAccum += rawDt;
    if (this.netTickAccum < 0.0155 || !this.callbacks.onNetHostTick) return;
    this.netTickAccum = 0;
    this.callbacks.onNetHostTick(this.netEncoder.encode(this.buildNetStatePacket(), performance.now()));
  }

  applyNetStatePacket(pkt) {
    if (!pkt || this.netRole !== 'guest') return;
    const prevPhase = this.phase;
    this.phase = pkt.ph || this.phase;
    this.roundNumber = pkt.rn || this.roundNumber;
    this.timeLeft = pkt.tl ?? this.timeLeft;
    if (Array.isArray(pkt.w)) this.wins = pkt.w;
    this.duelView = pkt.du || [];
    this.statusNotice = pkt.sn || '';
    if (Array.isArray(pkt.cm)) this.crumbleMask = pkt.cm.map(Boolean);
    if (Array.isArray(pkt.cw)) this.crumbleWarn = pkt.cw.map(Boolean);
    if (Boolean(pkt.bm) !== this.bloodmoonActive) {
      this.bloodmoonActive = Boolean(pkt.bm);
      this.renderer3D.setBloodmoonMode(this.bloodmoonActive);
    }
    if (pkt.hz) Object.assign(this.hazardState, pkt.hz);
    if (Array.isArray(pkt.ob)) {
      // El anfitrión decide si hay objetos (puede tener los peligros apagados)
      if (pkt.ob.length !== this.stageObjects.length) {
        this.stageObjects = pkt.ob.length ? createStageObjects(this.stage) : [];
      }
      unpackObjects(this.stageObjects, pkt.ob);
    }

    if (prevPhase === 'intro' && this.phase === 'countdown') {
      audio.playAnnouncer(this.roundsToWin <= 1 ? 'round_final' : 'round_1', { queue: true });
    } else if (prevPhase === 'roundEnd' && this.phase === 'countdown') {
      if (this.roundNumber === 2) audio.playAnnouncer('round_2');
      else if (this.isDecidingRound()) audio.playAnnouncer('round_final');
    }
    if (prevPhase !== 'fight' && this.phase === 'fight') {
      if (audio.playAnnouncer) audio.playAnnouncer('fight');
    } else if (prevPhase === 'fight' && (this.phase === 'roundEnd' || this.phase === 'matchEnd')) {
      if (audio.playAnnouncer) {
        audio.play('koImpact');
        audio.playAnnouncer(this.phase === 'matchEnd' ? 'ko_finish' : 'ko');
      }
    }
    if (this.phase === 'intro' && pkt.is !== undefined && pkt.is !== this.introSlot && pkt.is >= 0) {
      this.startIntroForSlot(pkt.is, true);
    } else if (this.phase !== 'intro') {
      this.introSlot = -1;
    }

    if (Array.isArray(pkt.f)) {
      pkt.f.forEach((sf, idx) => {
        const f = this.fighters[idx];
        if (!f) return;
        f.vx = sf.vx;
        f.vy = sf.vy;
        f.facing = sf.fc;
        f.hp = sf.hp;
        f.ultimateCharge = sf.uc;
        f.ultimateUnlocked = Boolean(sf.uu);
        f.ultimateUsed = Boolean(sf.us);
        f.passiveActive = Boolean(sf.pa);
        f.guarding = Boolean(sf.gd);
        f.isFainted = Boolean(sf.fn);
        f.reviveGlowTimer = sf.rv || 0;
        f.reviveDownTimer = sf.rd || 0;
        f.hitFlash = sf.hf || 0;
        f.specialCooldown = sf.cd || 0;
        f.comboHitsDisplay = sf.cb || 0;
        f.chargeKind = sf.cg === 1 ? 'physical' : sf.cg === 2 ? 'special' : null;
        f.chargeRatio = sf.cr || 0;
        f.poiseHits = sf.ps || 0;
        f.grabbingTarget = sf.gt >= 0 ? this.fighters[sf.gt] || null : null;
        f.grabHoldTimer = sf.gh || 0;
        f.grabAimX = sf.gx || 0;
        f.grabAimY = sf.gy || 0;
        f.escapeWiggleCount = sf.ew || 0;
        f.signatureCooldown = sf.sc || 0;
        f.transformReady = Boolean(sf.tr);
        f.transformedMode = sf.tm || null;
        f.blackFlame = Boolean(sf.bf);
        f.heavyTimer = sf.hv ? 0.2 : 0;
        f.doomStrikes = (sf.ds || []).map(([x, t, y]) => ({ x, y, t }));
        f.burnTimer = sf.bf ? 1 : 0;
        if (!sf.mm) f.revertCopy();
        if (sf.fid && sf.fid !== f.data.id && sf.mm) {
          const copied = getPokemonById(sf.fid);
          if (copied) f.copyRival(Fighter.buildDataForForm(copied));
        } else if (sf.fid && sf.fid !== f.data.id) {
          const nextBase = getPokemonById(sf.fid);
          if (nextBase) {
            f.data = Fighter.buildDataForForm(nextBase, f.buildConfig);
            f.width = nextBase.width;
            f.height = nextBase.height;
          }
        }
        if (sf.mhp) f.maxHp = sf.mhp;
        if (sf.evc !== undefined) f.battleEvoCharge = sf.evc;
        if (sf.ibe !== undefined) {
          f.inBattleEvolved = Boolean(sf.ibe);
          if (f.inBattleEvolved) f.canBattleEvolve = false;
        }
        f.activeSpriteId = sf.as || f.data.id;
      // La evolución que sigue la decide el anfitrión (con varias opciones es al azar)
      if (sf.nx !== undefined && (f.data.nextEvoId || null) !== sf.nx) {
        f.data.nextEvoId = sf.nx;
        f.data.nextEvoName = sf.nx ? getPokemonById(sf.nx).name : null;
      }
        if (sf.vs) f.visualScaleMult = sf.vs;
        f.paralyzeTimer = sf.pz || 0;
        if (sf.pzs) f.paralyzeStyle = sf.pzs;
        if (sf.an && f.actionAnim !== sf.an) {
          f.setActionAnim(sf.an);
        }
      });
    }

    if (Array.isArray(pkt.pr)) {
      this.projectiles = pkt.pr.map((p) => ({
        kind: p.k,
        x: p.x,
        y: p.y,
        vx: p.vx,
        radius: p.r,
        color: p.c,
        coreColor: p.cc,
        shuriken: Boolean(p.sh),
        isUltimateShot: Boolean(p.us),
      }));
    }

    if (Array.isArray(pkt.it)) {
      this.items = pkt.it.map((raw) => ({
        idNum: raw.id,
        x: raw.x,
        y: raw.y,
        type: ITEM_TYPES.find((t) => t.id === raw.tid) || ITEM_TYPES[0],
      }));
    }

    if (Array.isArray(pkt.ev)) {
      for (const ev of pkt.ev) {
        if (this.prediction?.isEcho(ev)) continue;
        if (ev.t === 'sfx') {
          audio.play(ev.n);
        } else if (ev.t === 'slash') {
          this.vfx.spawnSlash(ev.x, ev.y, ev.dir, ev.r, ev.col, ev.tilt, true);
        } else if (ev.t === 'beam') {
          this.vfx.spawnBeam(ev.x1, ev.y1, ev.x2, ev.y2, ev.w, ev.col, '#ffffff', ev.d, true);
        } else if (ev.t === 'wave') {
          this.vfx.spawnShockwave(ev.x, ev.y, ev.r, ev.col, 4, ev.d, true);
        } else if (ev.t === 'spark') {
          this.vfx.spawnHitSpark(ev.x, ev.y, ev.col, Boolean(ev.b), ev.dir, ev.ph || 0, true, ev.el);
        } else if (ev.t === 'burst') {
          this.vfx.spawnBurst(ev.x, ev.y, ev.c, { color: ev.col }, true);
        } else if (ev.t === 'txt') {
          this.vfx.spawnText(ev.x, ev.y, ev.text, ev.color, ev.scale, true);
        } else if (ev.t === 'soulOut' && this.fighters[ev.slot]) {
          this.vfx.spawnSoulOut(this.fighters[ev.slot], true);
        } else if (ev.t === 'soulIn' && this.fighters[ev.slot]) {
          this.vfx.spawnSoulReturn(this.fighters[ev.slot], ev.d || 0.92, true);
        } else if (ev.t === 'csReady' && this.fighters[ev.slot]) {
          this.triggerUltReadyCutscene(this.fighters[ev.slot], true);
        } else if (ev.t === 'csUlt' && this.fighters[ev.a] && this.fighters[ev.d]) {
          this.triggerUltHitCutscene(this.fighters[ev.a], this.fighters[ev.d], null, true);
        } else if (ev.t === 'csTrans' && this.fighters[ev.slot]) {
          const tf = this.fighters[ev.slot];
          tf.transformSpec = getFormSpecBySpriteId(tf.activeSpriteId);
          this.triggerTransformationCutscene(tf, ev.k || 'mega', tf.transformSpec, true);
        } else if (ev.t === 'csEvo' && this.fighters[ev.slot]) {
          const ef = this.fighters[ev.slot];
          const prevName = ef.name;
          if (ev.formId && ef.data.id !== ev.formId) {
            const nb = getPokemonById(ev.formId);
            if (nb) {
              ef.data = Fighter.buildDataForForm(nb, ef.buildConfig);
              ef.activeSpriteId = nb.id;
              ef.inBattleEvolved = true;
              ef.canBattleEvolve = false;
            }
          }
          this.triggerBattleEvolutionCutscene(ef, prevName, ef.name, ev.prevId || ef.data.id, true);
        } else if (ev.t === 'vine') {
          this.vfx.spawnVineLash(ev.x1, ev.y1, ev.x2, ev.y2, ev.col, true);
        }
      }
    }
  }

  loop(timestamp) {
    if (!this.running) return;
    this.step(timestamp, true);
    if (this.running) this.rafId = requestAnimationFrame((ts) => this.loop(ts));
  }

  step(timestamp, draw) {
    const rawDt = Math.min(0.05, Math.max(0.001, (timestamp - this.lastFrameTs) / 1000));
    this.lastFrameTs = timestamp;

    if (!this.paused) {
      this.input.tickBuffers(rawDt);
      if (this.netRole === 'guest') {
        this.updateGuest(rawDt);
      } else {
        this.update(rawDt);
        if (this.netRole === 'host' && this.running) this.sendNetState(rawDt);
      }
    }
    if (!this.paused) this.rumbleLocalHits();
    if (draw) this.render(this.paused ? 0 : rawDt);
    this.input.endFrame();
  }

  // Mira la vida perdida, así vale igual contra la CPU, de anfitrión y de invitado
  rumbleLocalHits() {
    for (const f of this.fighters) {
      const control = this.slotControls[f.slot]?.type;
      const player = control?.startsWith('local') ? Number(control.slice(5)) : f.isLocalPlayer ? 0 : -1;
      if (player < 0) continue;
      const lost = (f.lastRumbleHp ?? f.hp) - f.hp;
      f.lastRumbleHp = f.hp;
      // Las quemaduras quitan poco y seguido: no vibran
      if (lost > 20) this.input.rumble(player, lost / 220);
    }
  }

  updateGuest(rawDt) {
    const line = this.netTimeline;
    for (const state of line.advance(performance.now())) this.applyNetStatePacket(state);
    if (this.tickActiveCutscene(rawDt)) {
      this.prediction?.reset();
      return;
    }
    // Mismo reloj que el anfitrión: las plataformas móviles quedan justo debajo de los pies
    this.elapsedTime = line.blendNumber((s) => s.et) ?? this.elapsedTime + rawDt;
    this.updatePlatforms();

    // Enviar controles locales al Host a baja latencia
    const inp = this.input.getPlayerInput(0);
    const j = inp.jumpBuffered ? (inp.consume('jump'), 1) : 0;
    const p = inp.physicalBuffered ? (inp.consume('physical'), 1) : 0;
    const s = inp.specialBuffered ? (inp.consume('special'), 1) : 0;
    const sg = inp.signatureBuffered ? (inp.consume('signature'), 1) : 0;
    const gb = inp.grabBuffered ? (inp.consume('grab'), 1) : 0;
    const tf = inp.transformBuffered ? (inp.consume('transform'), 1) : 0;
    const ul = inp.ultimateBuffered ? (inp.consume('ultimate'), 1) : 0;
    const dd = inp.dashDir || 0;
    if (dd) this.input.buffers[0].dashBuffer = 0;

    const pkt = {
      l: inp.left ? 1 : 0,
      r: inp.right ? 1 : 0,
      u: inp.up ? 1 : 0,
      d: inp.down ? 1 : 0,
      g: inp.guardDown ? 1 : 0,
      pd: inp.physicalDown ? 1 : 0,
      sd: inp.specialDown ? 1 : 0,
      bd: inp.grabDown ? 1 : 0,
      dp: inp.downPressed ? 1 : 0,
      j,
      p,
      s,
      sg,
      gb,
      tf,
      ul,
      dd,
    };
    const sig = `${pkt.l}${pkt.r}${pkt.u}${pkt.d}${pkt.g}${pkt.pd}${pkt.sd}${pkt.bd}`;
    if (!this.prediction) {
      const mine = this.fighters.findIndex((f) => f.isLocalPlayer);
      if (mine >= 0) this.prediction = new Prediction(this, mine);
    }
    this.guestInputAccum += rawDt;
    const hasEdge = Boolean(j || p || s || sg || gb || tf || ul || dd || pkt.dp);

    if ((hasEdge || sig !== this.lastSentInputSig || this.guestInputAccum >= 0.032) && this.callbacks.onNetGuestInput) {
      this.lastSentInputSig = sig;
      this.guestInputAccum = 0;
      this.prediction?.stamp(pkt);
      this.callbacks.onNetGuestInput(pkt);
    }

    // Interpolación visual suave a 60 FPS
    const follow = (target, pick) => {
      const pos = line.blend(pick);
      if (pos) {
        target.x = pos.x;
        target.y = pos.y;
      }
    };
    this.fighters.forEach((f, i) => follow(f, (s) => s.f[i]));
    this.stageObjects.forEach((o, i) => follow(o, (s) => s.ob[i] && { x: s.ob[i][0], y: s.ob[i][1] }));
    const sameShots =line.queue[0]?.pr?.length === this.projectiles.length;
    if (sameShots) this.projectiles.forEach((p, i) => follow(p, (s) => s.pr[i]));
    else for (const p of this.projectiles) p.x += (p.vx || 0) * rawDt * 0.78;
    for (const f of this.fighters) {
      f.actionAnimTime += rawDt;
      if (f.displayHp > f.hp) {
        f.displayHp = Math.max(f.hp, f.displayHp - rawDt * 420);
      } else {
        f.displayHp = f.hp;
      }
    }

    this.prediction?.update(rawDt, pkt);

    this.syncBattleMusicIntensity();
    this.vfx.update(rawDt);
    if (this.callbacks.onHudUpdate) {
      this.callbacks.onHudUpdate(this.getHudSnapshot());
    }
  }

  syncBattleMusicIntensity() {
    const anyUlt =
      (this.roundTimeLimit < 500 && this.timeLeft <= 15) ||
      this.fighters.some((f) => !f.isFainted && (f.ultimateUnlocked || f.hp / f.maxHp <= 0.25));
    const anyPassive = this.fighters.some((f) => !f.isFainted && (f.passiveActive || f.hp / f.maxHp <= 0.5));
    const level = anyUlt ? 2 : anyPassive ? 1 : 0;
    if (audio.setBattleIntensity) {
      audio.setBattleIntensity(level);
    }
    audio.isIntense = level >= 1;
  }

  update(rawDt) {
    if (this.tickActiveCutscene(rawDt)) {
      return;
    }

    const BASE_COMBAT_PACE = 0.78;
    if (this.slowMoTimer > 0) {
      this.slowMoTimer -= rawDt;
      this.timeScale = this.slowMoTimer > 0 ? 0.32 : BASE_COMBAT_PACE;
    } else {
      this.timeScale = BASE_COMBAT_PACE;
    }

    if (this.hitstopTimer > 0) {
      this.hitstopTimer -= rawDt;
      this.vfx.update(rawDt * 0.4);
      return;
    }

    const dt = rawDt * this.timeScale;
    this.elapsedTime += dt;

    this.updatePlatforms();

    if (this.phase === 'intro') {
      // Con conexión lenta, la presentación espera a los sprites (6 s como máximo)
      const artReady = this.fighters.every((f) => this.isFormArtReady(f, f.activeSpriteId || f.data.id));
      if (artReady || this.introWait > 6) this.phaseTimer -= rawDt;
      else this.introWait += rawDt;
      if (this.phaseTimer <= 0) {
        this.introIndex++;
        if (this.introIndex < this.introQueue.length) {
          this.startIntroForSlot(this.introQueue[this.introIndex]);
        } else {
          this.introSlot = -1;
          this.phase = 'countdown';
          // Si el narrador sigue presentando, la cuenta espera a que termine
          this.phaseTimer = 1.6 + Math.min(2, audio.announcerRemaining());
          this.statusNotice = `RONDA ${this.roundNumber} • ¡LISTOS!`;
          if (audio.playAnnouncer) {
            audio.playAnnouncer(this.roundsToWin <= 1 ? 'round_final' : 'round_1', { queue: true });
          }
        }
      }
    } else if (this.phase === 'countdown') {
      this.phaseTimer -= rawDt;
      if (this.phaseTimer <= 0) {
        this.phase = 'fight';
        this.statusNotice = '¡PELEA!';
        this.noticeFade = 0.55;
        if (audio.playAnnouncer) {
          audio.playAnnouncer('fight');
        }
      }
    } else if (this.phase === 'fight') {
      if (this.noticeFade > 0) {
        this.noticeFade = Math.max(0, this.noticeFade - rawDt);
        if (this.noticeFade <= 0) {
          this.statusNotice = '';
          if (this.hintPending) {
            this.hintPending = false;
            this.announce(this.stage.objectHint, 2);
          }
        }
      }

      this.roundFightElapsed = (this.roundFightElapsed || 0) + rawDt;
      if (this.roundTimeLimit < 500) {
        this.timeLeft = Math.max(0, this.timeLeft - rawDt);
        this.updateCrumblingFloor();
        if (this.timeLeft <= 0) {
          this.handleRoundFinish(true);
        }
      } else {
        // Tiempo Infinito: A los 5 minutos (300s) se alza la Bloodmoon y el estadio comienza a corromperse
        this.updateCrumblingFloor();
      }

      if (this.combatSettings?.stageHazards !== false) {
        this.updateHazards(dt);
        updateStageObjects(this, dt);
      }
      this.updateItems(dt);
    } else if (this.phase === 'roundEnd') {
      this.phaseTimer -= rawDt;
      if (this.phaseTimer <= 0) {
        this.roundNumber++;
        this.beginRound();
        return;
      }
    }

    this.syncBattleMusicIntensity();

    for (let i = 0; i < this.fighters.length; i++) {
      const f = this.fighters[i];
      const ctrl = this.slotControls[i];
      const rival = this.getOpponent(f);

      let playerInput;
      if (ctrl.type.startsWith('local')) {
        playerInput = this.input.getPlayerInput(Number(ctrl.type.slice(5)));
      } else if (ctrl.type === 'remote' && !this.remoteDisconnected.has(ctrl.clientId)) {
        playerInput = this.getRemoteInputForSlot(ctrl.clientId, rawDt);
      } else {
        playerInput = ctrl.ai.computeInput(dt, f, rival, this);
      }
      this.netOwner = i;
      f.update(dt, playerInput, this);
      f.updateDoomField(dt, this);
      this.netOwner = null;
      // El muñeco de práctica recupera la vida cuando pasan dos segundos sin recibir daño
      if (f.immortal) {
        f.healWait = f.hp < f.lastHp ? 2 : Math.max(0, (f.healWait || 0) - dt);
        if (!f.healWait && f.hp < f.maxHp) f.hp = f.maxHp;
        f.lastHp = f.hp;
      }
    }

    this.countDeaths();
    this.resolveFighterOverlap();
    if (this.netRole === 'host') this.recordTrail();
    updateDuels(this, rawDt);
    this.updateProjectiles(dt);

    if (this.phase === 'fight') {
      if (this.isRoundOver()) {
        this.handleRoundFinish(false);
      }
    }

    this.vfx.update(dt);

    if (this.callbacks.onHudUpdate) {
      this.callbacks.onHudUpdate(this.getHudSnapshot());
    }
  }

  updatePlatforms() {
    for (const p of this.platforms) {
      const oldX = p.x;
      if (p.moveAmpX) {
        p.x = p.baseX + Math.sin(this.elapsedTime * p.moveSpeed + (p.phase || 0)) * p.moveAmpX;
      }
      if (p.moveAmpY) {
        p.y = p.baseY + Math.sin(this.elapsedTime * p.moveSpeed + (p.phase || 0)) * p.moveAmpY;
      }
      p.dx = p.x - oldX;
    }
  }

  getCrumbleSegmentIndex(x) {
    const w = this.stage.wallRight - this.stage.wallLeft;
    const rel = (x - this.stage.wallLeft) / w;
    return Math.max(0, Math.min(CRUMBLE_SEGMENTS - 1, Math.floor(rel * CRUMBLE_SEGMENTS)));
  }

  isGroundBrokenAt(x) {
    const idx = this.getCrumbleSegmentIndex(x);
    return Boolean(this.crumbleMask[idx]);
  }

  updateCrumblingFloor() {
    if (this.mode === 'training') return; // practicando no se rompe el estadio
    const isInfinite = this.roundTimeLimit >= 500;
    if (!isInfinite && this.timeLeft > 15) return;
    if (isInfinite && (this.roundFightElapsed || 0) < 300) return;

    if (!this.crumbleAnnounced) {
      this.crumbleAnnounced = true;
      if (isInfinite) {
        this.bloodmoonActive = true;
        if (this.renderer3D.setBloodmoonMode) {
          this.renderer3D.setBloodmoonMode(true);
        }
        this.statusNotice = '🌑 ¡BLOODMOON (5 MIN): EL ESTADIO SE CORROMPE!';
      } else {
        this.statusNotice = '⚠️ ¡15s: EL SUELO SE DESMORONA!';
      }
      this.noticeFade = 2.4;
      audio.play('countdown');
      this.vfx.addShake(11, 0.3);
    }

    // Cada ~2.8 segundos cae un par de bloques exteriores hacia el centro (0&9, 1&8, 2&7, 3&6)
    const elapsed15 = isInfinite
      ? Math.max(0, (this.roundFightElapsed || 0) - 300)
      : Math.max(0, 15 - this.timeLeft);
    const pairs = [
      [0, 9],
      [1, 8],
      [2, 7],
      [3, 6],
    ];
    pairs.forEach(([a, b], stepIdx) => {
      const warnAt = stepIdx * 2.8;
      const breakAt = warnAt + 1.1;
      if (elapsed15 >= breakAt) {
        if (!this.crumbleMask[a]) {
          this.crumbleMask[a] = true;
          this.crumbleMask[b] = true;
          this.crumbleWarn[a] = false;
          this.crumbleWarn[b] = false;
          this.vfx.addShake(6, 0.16);
          audio.play('wallBounce');
        }
      } else if (elapsed15 >= warnAt) {
        this.crumbleWarn[a] = true;
        this.crumbleWarn[b] = true;
      }
    });
  }

  updateHazards(dt) {
    const type = this.stage.hazardType;
    if (!type || type === 'portals') return;

    this.hazardState.timer -= dt;

    if (this.stage.conveyorSpeed) {
      const hs = this.hazardState;
      hs.beltTimer -= dt;
      if (hs.beltTimer <= 0) {
        hs.beltTimer = 8 + Math.random() * 4;
        hs.beltDir = -hs.beltDir;
        this.stageSfx('uiConfirm');
        this.vfx.spawnText(640, 560, hs.beltDir > 0 ? '▶▶ CINTA' : '◀◀ CINTA', '#facc15', 1.1);
      }
    }

    if (type === 'geysers' && this.hazardState.tide) {
      this.updateLavaTide(dt);
    } else if (type === 'geysers') {
      if (!this.hazardState.geysers && this.hazardState.timer <= 0 && this.hazardState.cycle++ % 3 === 1) {
        this.hazardState.tide = { t: 0, warned: true };
        this.announce('🌋 ¡SUBE LA LAVA! ¡A LAS PLATAFORMAS!', 2.4);
        this.stageSfx('stageAlarm');
        this.vfx.addShake(6, 0.5);
      } else if (!this.hazardState.geysers && this.hazardState.timer <= 0) {
        this.hazardState.geysers = [
          { x: 350 + Math.random() * 190, phase: 'warn' },
          { x: 740 + Math.random() * 190, phase: 'warn' },
        ];
        this.hazardState.subTimer = 1.35;
      } else if (this.hazardState.geysers) {
        this.hazardState.subTimer -= dt;
        const currentPhase = this.hazardState.geysers[0].phase;
        if (currentPhase === 'warn' && this.hazardState.subTimer <= 0) {
          this.hazardState.geysers.forEach((g) => (g.phase = 'active'));
          this.hazardState.subTimer = 1.05;
          this.stageSfx('fire');
          this.vfx.addShake(8, 0.2);
        } else if (currentPhase === 'active') {
          for (const g of this.hazardState.geysers) {
            for (const f of this.fighters) {
              if (!f.isFainted && Math.abs(f.x - g.x) < 46 && f.y > this.stage.groundY - 270) {
                f.vy = -620;
                f.takeEnvironmentalDamage(80, '¡GÉISER!', '#f97316', this);
              }
            }
          }
          if (this.hazardState.subTimer <= 0) {
            this.hazardState.geysers = null;
            this.hazardState.timer = 6.5;
          }
        }
      }
    } else if (type === 'rockfall') {
      if (!this.hazardState.rocks && this.hazardState.timer <= 0) {
        this.hazardState.rocks = [
          { x: 260 + Math.random() * 300, y: -120, vy: 520, phase: 'warn' },
          { x: 720 + Math.random() * 300, y: -180, vy: 520, phase: 'warn' },
        ];
        const prey = this.pickHazardTarget();
        if (prey) this.hazardState.rocks.push({ x: prey.x, y: -300, vy: 600, phase: 'warn' });
        this.hazardState.subTimer = 1.05;
      } else if (this.hazardState.rocks) {
        this.hazardState.subTimer -= dt;
        if (this.hazardState.subTimer <= 0) {
          let allDone = true;
          for (const rk of this.hazardState.rocks) {
            rk.phase = 'fall';
            rk.y += rk.vy * dt;
            if (rk.y < this.stage.groundY + 10) {
              allDone = false;
            }
            for (const f of this.fighters) {
              if (!f.isFainted && Math.hypot(f.x - rk.x, f.centerY - rk.y) < 48) {
                f.vy = -380;
                f.takeEnvironmentalDamage(75, '¡ROCA!', '#f59e0b', this);
              }
            }
          }
          if (allDone) {
            this.stageSfx('rockCrash');
            this.vfx.addShake(6, 0.14);
            this.hazardState.rocks = null;
            this.hazardState.timer = 5.4;
          }
        }
      }
    } else if (type === 'tesla') {
      if (this.hazardState.teslaPhase === 'idle' && this.hazardState.timer <= 0) {
        this.hazardState.teslaPhase = 'warn';
        this.hazardState.timer = 1.4;
      } else if (this.hazardState.teslaPhase === 'warn' && this.hazardState.timer <= 0) {
        this.hazardState.teslaPhase = 'active';
        this.hazardState.timer = 1.1;
        this.stageSfx('electric');
        this.vfx.spawnBeam(180, 445, 440, 445, 24, '#fde047', '#ffffff', 1.05);
        this.vfx.spawnBeam(840, 445, 1100, 445, 24, '#fde047', '#ffffff', 1.05);
      } else if (this.hazardState.teslaPhase === 'active') {
        for (const f of this.fighters) {
          if (f.isFainted) continue;
          const inLeftArc = f.x >= 175 && f.x <= 440 && Math.abs(f.centerY - 445) < 44;
          const inRightArc = f.x >= 840 && f.x <= 1105 && Math.abs(f.centerY - 445) < 44;
          if (inLeftArc || inRightArc) {
            f.vy = -400;
            f.takeEnvironmentalDamage(70, '¡TESLA!', '#facc15', this);
          }
        }
        if (this.hazardState.timer <= 0) {
          this.hazardState.teslaPhase = 'idle';
          this.hazardState.timer = 7.0;
        }
      }
    } else if (type === 'wind') {
      if (!this.hazardState.windActive && this.hazardState.timer <= 0) {
        this.hazardState.windActive = true;
        this.hazardState.windDir = Math.random() < 0.5 ? -1 : 1;
        this.hazardState.timer = 3.2;
        this.stageSfx('gust');
        this.vfx.spawnText(640, 260, this.hazardState.windDir > 0 ? '🌪️ ¡VENDAVAL! ▶▶' : '◀◀ ¡VENDAVAL! 🌪️', '#6ee7b7', 1.1);
      } else if (this.hazardState.windActive && this.hazardState.timer <= 0) {
        this.hazardState.windActive = false;
        this.hazardState.timer = 7.0;
      }
    } else if (type === 'rift') {
      const hs = this.hazardState;
      if (!hs.rift && hs.timer <= 0) {
        // Se abre sobre un luchador y avisa 1,3 s antes de estallar
        const prey = this.pickHazardTarget();
        hs.rift = {
          x: Math.max(200, Math.min(1080, prey ? prey.x : 640)),
          y: Math.max(200, Math.min(540, prey ? prey.centerY : 420)),
          k: 0,
        };
        this.stageSfx('ghost');
      } else if (hs.rift && (hs.rift.k += dt / 1.3) >= 1) {
        const { x: rx, y: ry } = hs.rift;
        hs.rift = null;
        hs.timer = 5.2;
        this.stageSfx('gravityBlast');
        this.vfx.addShake(7, 0.18);
        this.vfx.spawnShockwave(rx, ry, 145, '#d946ef', 6, 0.35);
        for (const f of this.fighters) {
          if (!f.isFainted && Math.hypot(f.x - rx, f.centerY - ry) < 135) {
            f.vy = -340;
            f.takeEnvironmentalDamage(75, '¡GRIETA!', '#e879f9', this);
          }
        }
      }
    }
  }

  pickHazardTarget() {
    const alive = this.fighters.filter((f) => !f.isFainted && f.hp > 0);
    return alive[Math.floor(Math.random() * alive.length)];
  }

  // Marea de lava: 2,4 s de aviso, sube, se mantiene y baja
  updateLavaTide(dt) {
    const hs = this.hazardState;
    const t = (hs.tide.t += dt);
    const HIGH = 48;
    if (t < 2.4) hs.tideLevel = 3;
    else if (t < 3) hs.tideLevel = 3 + ((t - 2.4) / 0.6) * (HIGH - 3);
    else if (t < 5.6) hs.tideLevel = HIGH;
    else hs.tideLevel = Math.max(0, HIGH * (1 - (t - 5.6) / 0.7));
    if (t >= 2.4 && !hs.tide.roared) {
      hs.tide.roared = true;
      this.stageSfx('lavaRise');
      this.vfx.addShake(10, 0.5);
    }
    if (hs.tideLevel > 14) {
      for (const f of this.fighters) {
        if (f.isFainted || f.y < this.stage.groundY - hs.tideLevel + 6) continue;
        if (f.invulnTimer <= 0 && !isFighterImmuneToStage(f, this.stage)) {
          f.vy = -720;
          f.onGround = false;
          f.jumpsLeft = Math.max(f.jumpsLeft, 1);
          f.burnTimer = Math.max(f.burnTimer || 0, 1.5);
        }
        f.takeEnvironmentalDamage(70, '¡LAVA!', '#f97316', this);
      }
    }
    if (t >= 6.3) {
      hs.tide = null;
      hs.tideLevel = 0;
      hs.timer = 5.5;
    }
  }

  // Sonido del escenario: también lo escuchan los invitados online
  stageSfx(name) {
    audio.play(name);
    if (this.netRole === 'host' && this.pendingNetVfx.length < 80) this.pendingNetVfx.push({ t: 'sfx', n: name });
  }

  hitStageObjects(attacker, hit) {
    return hitStageObjects(this, attacker, hit);
  }

  announce(text, seconds) {
    this.statusNotice = text;
    this.noticeFade = seconds;
  }

  updateItems(dt) {
    if (!this.itemsEnabled) return;

    this.itemSpawnTimer -= dt;
    if (this.itemSpawnTimer <= 0 && this.items.length < 2) {
      this.itemSpawnTimer = 9.0 + Math.random() * 4;
      const type = ITEM_TYPES[Math.floor(Math.random() * ITEM_TYPES.length)];
      const spawnPoints = [
        { x: 640, y: 295 },
        { x: 320, y: 425 },
        { x: 960, y: 425 },
        { x: 640, y: 575 },
      ];
      const pt = spawnPoints[Math.floor(Math.random() * spawnPoints.length)];
      this.items.push({
        idNum: ++this.itemCounter,
        x: pt.x,
        y: pt.y,
        type,
        life: 14,
      });
      this.vfx.spawnShockwave(pt.x, pt.y, 44, type.color, 3, 0.22);
    }

    for (let i = this.items.length - 1; i >= 0; i--) {
      const it = this.items[i];
      it.life -= dt;
      if (it.life <= 0) {
        this.items.splice(i, 1);
        continue;
      }

      for (const f of this.fighters) {
        if (!f.isFainted && f.hp > 0 && Math.hypot(f.x - it.x, f.centerY - it.y) < 46) {
          this.applyItemPickup(f, it);
          this.items.splice(i, 1);
          break;
        }
      }
    }
  }

  applyItemPickup(fighter, item) {
    this.vfx.spawnBurst(item.x, item.y, 14, { color: item.type.color });
    this.vfx.spawnText(fighter.x, fighter.y - fighter.height - 14, item.type.label, item.type.color, 1.0);

    if (item.type.id === 'sitrus') {
      fighter.hp = Math.min(fighter.maxHp, fighter.hp + 180);
    } else if (item.type.id === 'xattack') {
      fighter.attackBuffTimer = 8.0;
    } else if (item.type.id === 'pokeball') {
      const rival = this.getOpponent(fighter);
      const dir = rival && rival.x < fighter.x ? -1 : 1;
      this.spawnProjectile(fighter, {
        x: item.x,
        y: item.y - 10,
        vx: dir * 600,
        vy: -130,
        gravity: 340,
        radius: 22,
        damage: 115,
        color: '#ef4444',
        coreColor: '#ffffff',
        knockX: dir * 560,
        knockY: -340,
        explodeRadius: 115,
        homing: 1.5,
        life: 2.2,
      });
    }
  }

  resolveFighterOverlap() {
    for (let i = 0; i < this.fighters.length; i++) {
      const a = this.fighters[i];
      if (a.isFainted || a.hp <= 0) continue;
      for (let j = i + 1; j < this.fighters.length; j++) {
        const b = this.fighters[j];
        if (b.isFainted || b.hp <= 0) continue;
        if (a.grabbingTarget === b || b.grabbingTarget === a) continue;

        const sameTeam = a.team === b.team;
        const minDist = (a.width + b.width) * (sameTeam ? 0.34 : 0.56);
        const dx = b.x - a.x;
        const dy = Math.abs(b.centerY - a.centerY);

        if (Math.abs(dx) < minDist && dy < 48) {
          const overlap = (minDist - Math.abs(dx)) * (sameTeam ? 0.45 : 1.0);
          const sign = dx >= 0 ? 1 : -1;

          const wA = a.data.weight || 1.0;
          const wB = b.data.weight || 1.0;
          const totalW = wA + wB;
          const ratioA = wB / totalW;
          const ratioB = wA / totalW;

          a.x -= sign * overlap * ratioA;
          b.x += sign * overlap * ratioB;

          if (!sameTeam) {
            a.pushResistance = 0.08;
            b.pushResistance = 0.08;
            if ((a.vx > 0 && sign > 0) || (a.vx < 0 && sign < 0)) a.vx *= 0.45;
            if ((b.vx < 0 && sign > 0) || (b.vx > 0 && sign < 0)) b.vx *= 0.45;
          }
        }
      }
    }
  }

  checkMeleeHitbox(attacker, hitbox) {
    const enemies = this.getEnemiesOf(attacker);
    let hitAny = false;
    for (const enemy of enemies) {
      const dist = Math.hypot(enemy.x - hitbox.x, enemy.centerY - hitbox.y);
      if (dist <= hitbox.radius + enemy.width * 0.54) {
        if (this.applyAttackHit(attacker, enemy, hitbox)) {
          hitAny = true;
        }
      }
    }
    if (this.hitStageObjects(attacker, hitbox)) hitAny = true;
    return hitAny;
  }

  applyAttackHit(attacker, defender, attackInfo) {
    return defender.receiveHit(attacker, attackInfo, this);
  }

  spawnProjectile(owner, proj) {
    this.projectiles.push({
      owner,
      kind: proj.kind || 'energy',
      button: proj.button || owner?.shotButton || 'special',
      elemType: proj.elemType || owner?.data?.type || 'normal',
      category: proj.category || 'special',
      x: proj.x,
      y: proj.y,
      vx: proj.vx,
      vy: proj.vy || 0,
      gravity: proj.gravity || 0,
      radius: proj.radius || 16,
      damage: proj.damage || 60,
      color: proj.color || '#38bdf8',
      coreColor: proj.coreColor || '#ffffff',
      knockX: proj.knockX || 260,
      knockY: proj.knockY || -130,
      hitstun: proj.hitstun || 0.2,
      poiseDamage: proj.poiseDamage || 1,
      burn: proj.burn || 0,
      blackFlame: Boolean(proj.blackFlame),
      slow: proj.slow || 0,
      paralyze: proj.paralyze || 0,
      paralyzeStyle: proj.paralyzeStyle || 'electric',
      homing: proj.homing || 0,
      shuriken: Boolean(proj.shuriken),
      isUltimateShot: Boolean(proj.isUltimateShot),
      ultPayload: proj.ultPayload || null,
      waveSign: proj.waveSign || 0,
      explodeRadius: proj.explodeRadius || 0,
      ignoreObjects: Boolean(proj.ignoreObjects),
      maxDistance: proj.maxDistance ?? (proj.isUltimateShot ? 1250 : 560),
      distanceTraveled: 0,
      trail: [],
      age: 0,
      life: proj.life || 1.5,
    });
  }

  updateProjectiles(dt) {
    for (let i = this.projectiles.length - 1; i >= 0; i--) {
      const p = this.projectiles[i];
      if (!p || p.dueling) continue; // los trancados en un duelo los mueve el duelo
      p.age += dt;
      p.life -= dt;
      if (p.life <= 0) {
        this.projectiles.splice(i, 1);
        continue;
      }

      if (!p.trail) p.trail = [];
      p.trail.push({ x: p.x, y: p.y });
      if (p.trail.length > 7) p.trail.shift();

      if (p.gravity) p.vy += p.gravity * dt;
      if (p.waveSign) p.y += Math.cos(p.age * 16) * p.waveSign * 210 * dt;

      if (p.homing) {
        const target = this.getOpponent(p.owner);
        if (target) {
          const desiredY = target.centerY - p.y;
          p.vy += Math.sign(desiredY) * p.homing * 250 * dt;
          p.vy = Math.max(-300, Math.min(300, p.vy));
        }
      }

      // El ganador de un duelo persigue al perdedor hasta tocarlo
      if (p.duelTarget && !p.duelTarget.isFainted) {
        const dx = p.duelTarget.x - p.x;
        const dy = p.duelTarget.centerY - p.y;
        const far = Math.hypot(dx, dy) || 1;
        p.vx = (dx / far) * p.speed;
        p.vy = (dy / far) * p.speed;
      }

      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.distanceTraveled = (p.distanceTraveled || 0) + Math.hypot(p.vx * dt, p.vy * dt);

      if (p.maxDistance && p.distanceTraveled >= p.maxDistance) {
        this.vfx.spawnBurst(p.x, p.y, 5, { color: p.color, speedMax: 110 });
        this.projectiles.splice(i, 1);
        continue;
      }

      if (this.stage.hasPortals && p.y > 470 && !p.teleported) {
        if (p.x < this.stage.wallLeft + 25) {
          p.x = this.stage.wallRight - 35;
          p.teleported = true;
        } else if (p.x > this.stage.wallRight - 25) {
          p.x = this.stage.wallLeft + 35;
          p.teleported = true;
        }
      }

      if (p.x < this.stage.wallLeft - 30 || p.x > this.stage.wallRight + 30 || p.y > this.stage.groundY + 10) {
        if (p.explodeRadius) this.detonateProjectile(p);
        this.projectiles.splice(i, 1);
        continue;
      }

      // Choque épico de poderes en el aire cuando dos proyectiles rivales colisionan (los disparos Ultimate atraviesan proyectiles normales)
      let clashed = false;
      if (!p.duelWinner) {
        for (let j = i - 1; j >= 0; j--) {
          const q = this.projectiles[j];
          if (!q || !q.owner || !p.owner || q.owner.team === p.owner.team || q.dueling || q.duelWinner) continue;
          // Un disparo Ultimate atraviesa a los normales
          if (p.isUltimateShot && !q.isUltimateShot) continue;
          const reach = (p.radius + q.radius) * 0.86;
          // Si van en sentidos opuestos, cuenta también lo que recorren en un cuadro (aunque ya se hayan cruzado)
          const facingOff = p.vx * q.vx < 0;
          const step = facingOff ? Math.abs(p.vx - q.vx) * dt : 0;
          if (Math.hypot(p.x - q.x, p.y - q.y) <= reach || (Math.abs(p.y - q.y) <= reach && Math.abs(p.x - q.x) <= step)) {
            const midX = (p.x + q.x) * 0.5;
            const midY = (p.y + q.y) * 0.5;
            if (this.phase === 'fight' && canDuel(this, p, q)) {
              startDuel(this, p, q);
              clashed = true;
              break;
            }
            this.vfx.spawnShockwave(midX, midY, 56, '#fde047', 4, 0.22);
            this.vfx.spawnBurst(midX, midY, 10, { color: p.color || '#fde047', speedMax: 190 });
            if (q.isUltimateShot || q.damage >= p.damage * 1.45) {
              this.projectiles.splice(i, 1);
              clashed = true;
            } else if (p.damage >= q.damage * 1.45) {
              this.projectiles.splice(j, 1);
              i--;
            } else {
              this.projectiles.splice(i, 1);
              this.projectiles.splice(j, 1);
              i--;
              clashed = true;
            }
            break;
          }
        }
      }
      if (clashed) continue;

      if (
        !p.ignoreObjects &&
        this.stageObjects.length &&
        this.hitStageObjects(p.owner, { x: p.x, y: p.y, radius: p.radius, damage: p.damage, dir: Math.sign(p.vx) }) &&
        !p.isUltimateShot
      ) {
        if (p.explodeRadius) this.detonateProjectile(p);
        this.projectiles.splice(i, 1);
        continue;
      }

      const enemies = p.duelTarget ? [p.duelTarget] : this.getEnemiesOf(p.owner);
      let hitTarget = null;
      for (const enemy of enemies) {
        if (Math.hypot(enemy.x - p.x, enemy.centerY - p.y) <= p.radius + enemy.width * 0.5) {
          hitTarget = enemy;
          break;
        }
      }

      if (hitTarget) {
        if (p.isUltimateShot) {
          if (hitTarget.invulnTimer <= 0) {
            const payload = p.ultPayload || {
              damage: p.damage,
              category: p.category,
              knockX: p.knockX,
              knockY: p.knockY,
              hitstun: p.hitstun,
              heavy: true,
              poiseDamage: 4,
              burn: p.burn,
              type: p.owner.data.type,
            };
            if (hitTarget.guarding) {
              this.applyAttackHit(p.owner, hitTarget, payload);
            } else {
              this.triggerUltHitCutscene(p.owner, hitTarget, payload);
            }
            this.projectiles.splice(i, 1);
          }
          continue;
        }
        if (p.explodeRadius) {
          this.detonateProjectile(p);
        } else {
          this.applyAttackHit(p.owner, hitTarget, {
            damage: p.damage,
            category: p.category,
            knockX: p.knockX,
            knockY: p.knockY,
            hitstun: p.hitstun,
            heavy: p.damage >= 80 || (p.poiseDamage || 1) >= 4,
            poiseDamage: p.poiseDamage || 1,
            burn: p.burn,
            blackFlame: p.blackFlame,
            slow: p.slow,
            paralyze: p.paralyze || 0,
            paralyzeStyle: p.paralyzeStyle || 'electric',
            type: p.elemType || p.owner.data.type,
          });
        }
        this.projectiles.splice(i, 1);
      }
    }
  }

  detonateProjectile(p) {
    this.vfx.spawnShockwave(p.x, p.y, p.explodeRadius, p.color, 5, 0.26);
    this.vfx.spawnBurst(p.x, p.y, 18, { color: p.color });
    const enemies = this.getEnemiesOf(p.owner);
    for (const target of enemies) {
      if (Math.hypot(target.x - p.x, target.centerY - p.y) <= p.explodeRadius) {
        const dir = target.x >= p.x ? 1 : -1;
        this.applyAttackHit(p.owner, target, {
          damage: p.damage,
          category: p.category,
          knockX: dir * Math.abs(p.knockX),
          knockY: p.knockY,
          hitstun: 0.34,
          heavy: true,
          burn: p.burn,
          slow: p.slow,
          type: p.elemType || p.owner.data.type,
        });
      }
    }
  }

  handleRoundFinish(byTimeout = false) {
    this.countDeaths();
    const ratios = this.wins.map((_, team) => {
      const members = this.fighters.filter((f) => f.team === team);
      return members.reduce((acc, f) => acc + Math.max(0, f.hp) / f.maxHp, 0) / Math.max(1, members.length);
    });
    const best = Math.max(...ratios);
    const winnerTeam = ratios.filter((r) => r === best).length > 1 ? -1 : ratios.indexOf(best);

    this.slowMoTimer = 0.9;
    this.vfx.addShake(16, 0.4);
    if (!byTimeout) audio.play('koImpact');

    this.faintedLastRoundSlots.clear();
    this.fighters.forEach((f, idx) => {
      if (f.isFainted || f.hp <= 0) {
        f.triggerFaint(this);
        this.faintedLastRoundSlots.add(idx);
      }
    });

    if (winnerTeam >= 0) {
      this.wins[winnerTeam]++;
      for (const loser of this.fighters.filter((f) => f.team !== winnerTeam)) {
        if (!byTimeout || loser.hp <= 0) {
          loser.triggerFaint(this);
          this.faintedLastRoundSlots.add(loser.slot);
        }
        this.vfx.spawnBurst(loser.x, loser.centerY, 22, { color: '#fde047', speedMax: 380 });
        this.vfx.spawnShockwave(loser.x, loser.centerY, 165, '#fde047', 7, 0.42);
      }
    }

    const prefix = byTimeout ? '¡TIEMPO!' : '¡K.O.!';
    if (winnerTeam === -1) {
      this.statusNotice = `${prefix} EMPATE`;
    } else if (this.teamSize > 1) {
      this.statusNotice = `${prefix} GANA ${winnerTeam === 0 ? 'EQUIPO AZUL' : 'EQUIPO ROJO'}`;
    } else {
      const champ = this.fighters.find((f) => f.team === winnerTeam) || this.fighters[0];
      this.statusNotice = `${prefix} GANA ${champ.name.toUpperCase()}`;
    }

    const isMatchClosing = this.wins.some((w) => w >= this.roundsToWin);
    if (audio.playAnnouncer) {
      if (winnerTeam === -1) audio.playAnnouncer('draw');
      else if (byTimeout) audio.playAnnouncer('time_up');
      else if (isMatchClosing) audio.playAnnouncer('ko_finish');
      else audio.playAnnouncer('ko');
    }

    if (isMatchClosing) {
      // En Todos contra todos no gana quien cierra la última ronda, sino el de mejores estadísticas
      const ranking = this.ffa ? this.standings() : null;
      const matchWinnerTeam = ranking ? ranking[0].team : this.wins.findIndex((w) => w >= this.roundsToWin);
      this.phase = 'matchEnd';

      setTimeout(() => {
        if (!this.running) return;

        if (this.mode === 'arcade' && matchWinnerTeam === 0 && this.arcadeStageIndex < this.arcadeOpponents.length - 1) {
          const clearedStep = this.arcadeOpponents[this.arcadeStageIndex];
          const stageCoins = clearedStep?.coinReward || 100;
          this.arcadeStageIndex++;
          if (this.callbacks.onArcadeAdvance) {
            this.callbacks.onArcadeAdvance({
              nextFight: this.arcadeStageIndex + 1,
              totalFights: this.arcadeOpponents.length,
              nextOpponent: getPokemonById(this.arcadeOpponents[this.arcadeStageIndex].pokeId),
              isBoss: this.arcadeOpponents[this.arcadeStageIndex].boss,
              coinsEarned: stageCoins,
            });
          }
          setTimeout(() => {
            if (this.running) this.setupArcadeEncounter();
          }, 1900);
          return;
        }

        const winTeamFighters = this.fighters.filter((f) => f.team === matchWinnerTeam);
        const loseTeamFighters = this.fighters.filter((f) => f.team !== matchWinnerTeam);
        const localF = this.fighters.find((f) => f.isLocalPlayer) || this.fighters[0];
        const mvp =
          winTeamFighters.slice().sort((a, b) => b.koCount - a.koCount || b.hp - a.hp)[0] ||
          this.fighters[0];

        const isArcadeChamp = this.mode === 'arcade' && matchWinnerTeam === 0;
        const isRaidVictory = this.mode === 'raid' && matchWinnerTeam === 0;
        const raidBossFighter = this.fighters.find((f) => f.isBoss && f.raidPlayers >= 2);
        const coinsBonus = isArcadeChamp
          ? this.arcadeOpponents[this.arcadeStageIndex]?.coinReward || 350
          : isRaidVictory
            ? 180 + (raidBossFighter?.raidPlayers || 2) * 65
            : 0;

        const payload = {
          winnerTeam: matchWinnerTeam,
          winnerSlot: matchWinnerTeam,
          teamSize: this.teamSize,
          winnerFighter: mvp,
          loserFighter: loseTeamFighters[0] || this.fighters[1],
          localFighter: localF,
          localWon: localF ? localF.team === matchWinnerTeam : matchWinnerTeam === 0,
          localRoundsWon: localF ? this.wins[localF.team] : this.wins[0],
          localKos: localF ? localF.koCount || 0 : 0,
          localMaxCombo: localF ? localF.maxCombo || 0 : 0,
          localDamageDealt: localF ? Math.round(localF.totalDamageDealt || 0) : 0,
          localWildShiny: Boolean(localF?.wildShinyProc),
          // En Todos contra todos, las mismas cifras que muestra la tabla
          ...(ranking && localF ? (({ damage, kos }) => ({ localDamageDealt: damage, localKos: kos }))(ranking.find((r) => r.slot === localF.slot)) : {}),
          wins: [...this.wins],
          isArcadeChampion: isArcadeChamp,
          isRaidVictory,
          raidPlayers: raidBossFighter?.raidPlayers || 0,
          coinsBonus,
          mode: this.mode,
          ffa: this.ffa,
          ranking,
          winnerIsHuman: this.slotControls[mvp.slot]?.type !== 'cpu',
          labels: this.fighters.map((f) => f.tagLabel),
        };

        if (this.netRole === 'host' && this.callbacks.onNetMatchEnd) {
          this.callbacks.onNetMatchEnd({
            winnerTeam: matchWinnerTeam,
            teamSize: this.teamSize,
            mvpPokeId: mvp.data.id,
            mvpSlot: mvp.slot,
            mvpName: mvp.name,
            mvpShiny: mvp.isShiny,
            mvpLabel: mvp.tagLabel,
            wins: [...this.wins],
            ffa: this.ffa,
            ranking,
            labels: this.fighters.map((f) => f.tagLabel),
          });
        }

        if (this.callbacks.onMatchEnd) {
          this.callbacks.onMatchEnd(payload);
        }
      }, 2700);
    } else {
      this.phase = 'roundEnd';
      this.phaseTimer = 2.6;
    }
  }

  serializeFighterHud(f) {
    return {
      slot: f.slot,
      team: f.team,
      label: f.tagLabel,
      isLocalPlayer: f.isLocalPlayer,
      id: f.data.id,
      activeSpriteId: f.activeSpriteId || f.data.id,
      lineId: f.data.lineId,
      name: f.name,
      isShiny: f.isShiny,
      hp: Math.ceil(f.hp),
      displayHp: f.displayHp,
      maxHp: f.maxHp,
      isFainted: f.isFainted,
      ultCharge: f.ultimateCharge,
      ultReady: f.ultimateUnlocked && !f.ultimateUsed && !f.isFainted,
      ultUsed: f.ultimateUsed,
      passiveActive: f.passiveActive,
      passiveBadge: f.data.passive?.badge || '',
      spCd: f.specialCooldown,
      sigCd: f.signatureCooldown || 0,
      sigName: f.signatureSkill?.name || 'Habilidad',
      sigIcon: f.signatureSkill?.icon || '✦',
      physName: f.data.moves.physical.name,
      spName: f.data.moves.special.name,
      ultName: f.data.moves.ultimate.name,
      zMovesEnabled: f.zMovesEnabled !== false,
      transformReady: Boolean(f.transformReady && !f.transformedMode && !f.isFainted),
      transformBadge: (f.transformReady && f.getNextTransform(this.combatSettings)?.badge) || '🧬 MEGA',
      transformedMode: f.transformedMode || null,
      canBattleEvolve: Boolean(f.canBattleEvolve && !f.inBattleEvolved && !f.isFainted),
      inBattleEvolved: Boolean(f.inBattleEvolved),
      battleEvoCharge: Math.round(f.battleEvoCharge || 0),
      visualFilter: f.getVisualFilter ? f.getVisualFilter() : 'none',
      isDelta: Boolean(f.data.isDelta),
      combo: f.comboHitsDisplay,
    };
  }

  getHudSnapshot() {
    if (this.fighters.length < 2) return null;
    const team0 = this.fighters.filter((f) => f.team === 0).map((f) => this.serializeFighterHud(f));
    const team1 = this.fighters.filter((f) => f.team === 1).map((f) => this.serializeFighterHud(f));
    const localRaw = this.fighters.find((f) => f.isLocalPlayer) || this.fighters[0];
    const local = this.serializeFighterHud(localRaw);

    return {
      timeLeft: this.roundTimeLimit >= 500 ? (this.bloodmoonActive ? '🌑' : '∞') : Math.ceil(this.timeLeft),
      roundNumber: this.roundNumber,
      roundsToWin: this.roundsToWin,
      wins: this.wins,
      stageName: this.stage.name,
      mode: this.mode,
      teamSize: this.teamSize,
      duels: this.netRole === 'guest' ? this.duelView || [] : duelSnapshot(this),
      ffa: this.ffa,
      all: this.ffa ? this.fighters.map((f) => this.serializeFighterHud(f)) : null,
      team0,
      team1,
      local,
      p1: team0[0],
      p2: team1[0],
    };
  }

  // Festejo del final: los ganadores se forman en el centro del estadio mientras la cámara se acerca
  startVictoryScene(winners) {
    this.victory = { winners: winners.slice(0, 3), t: 0 };
    clearDuels(this);
    this.projectiles.length = 0;
    this.activeCutscene = null;
    this.statusNotice = null;
    this.vfx.clear();
    document.body.classList.add('victory-scene');
  }

  clearVictoryScene() {
    this.victory = null;
    document.body.classList.remove('victory-scene');
  }

  // Solo cambia lo que se dibuja: el combate ya terminó
  poseWinners(dt) {
    const scene = this.victory;
    scene.t += dt;
    const spread = scene.winners.length === 2 ? [-95, 95] : [0, -165, 165];
    scene.winners.forEach((f, i) => {
      const flourish = scene.t > 1.1 + i * 0.25 && scene.t < 2 + i * 0.25;
      const hop = scene.t > 2.3 ? Math.abs(Math.sin((scene.t - 2.3) * 5 + i)) * 24 : 0;
      f.x = ARENA_WIDTH / 2 + spread[i];
      f.y = this.stage.groundY - hop;
      f.vx = f.vy = 0;
      f.onGround = !hop;
      f.isFainted = false;
      f.hitFlash = f.hitstunTimer = f.invulnTimer = f.burnTimer = f.paralyzeTimer = 0;
      f.lungeTimer = f.visualAnimTimer = 0;
      f.facing = spread[i] > 0 ? -1 : 1;
      f.state = f.actionAnim = flourish ? 'attack2' : 'idle';
      f.visualAnimState = f.state;
      f.actionAnimTime = flourish ? (scene.t - 1.1 - i * 0.25) * 600 : scene.t * 1000;
    });
  }

  render(dt) {
    if (this.victory) this.poseWinners(dt);
    this.renderer3D.updateAndRender(dt, this);

    const ctx = this.overlayCtx;
    const introFighter = this.phase === 'intro' && this.introSlot >= 0 ? this.fighters[this.introSlot] : null;
    this.vfx.stageId = this.stage?.id;
    this.vfx.hideTags = Boolean(this.victory);
    this.vfx.renderOverlay2D(
      ctx,
      ARENA_WIDTH,
      ARENA_HEIGHT,
      this.victory ? this.victory.winners : this.fighters,
      this.renderer3D.fighterNodes,
      this.projectiles,
      this.activeCutscene,
      introFighter
    );

    if (this.statusNotice) {
      ctx.save();
      ctx.font = 'italic 900 28px "Segoe UI", system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.lineWidth = 5;
      ctx.strokeStyle = '#050811';
      ctx.strokeText(this.statusNotice, ARENA_WIDTH / 2, 132);
      ctx.fillStyle = '#fde047';
      ctx.fillText(this.statusNotice, ARENA_WIDTH / 2, 132);
      ctx.restore();
    }
  }
}

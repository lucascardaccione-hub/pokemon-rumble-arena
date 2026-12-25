import { playVictoryCinematic } from './render/victoryCinematic.js';
// Interfaz Poke-BattleArena:
// - 38 Líneas Evolutivas + legendarios: comienzas con un Pokémon aleatorio en Fase Básica y evolucionas jugando
// - 6 Estadios Pokémon dinámicos por Tipo + desmoronamiento a los 15s
// - Salas Online en tiempo real (1v1, 2v2, 3v3) con link de invitación
// - Soporte completo para PC (Teclado/Joystick) y Celular (controles táctiles).

import { getPref, setPref, bindPref } from './engine/userPrefs.js';
import {
  POKEMON_LINES,
  ALL_GAME_LINES,
  EXCLUSIVE_LINES,
  ALL_POKEMON_FORMS,
  LEGENDARY_BOSSES,
  getPokemonById,
  getLineById,
  getPokemonByLineAndStage,
  getFormForTier,
  getTypeMatchupSummary,
  isLegendaryOrSecret,
  pickRivalForm,
  RARITIES,
} from './data/pokemon.js';
import { STAGES } from './data/stages.js';
import { initDropdowns, openDropdown, closeDropdown, openDropdownRoot } from './ui/dropdown.js';
import {
  ELEMENT_META,
  TM_CATALOG,
  ALT_SKINS_CATALOG,
  ALT_ULT_PRICE,
  ALT_ULT_NAMES,
  getAltUltimate,
  getMoveById,
  resolveTransformationForForm,
  getSignatureSkillForPokemon,
  getElementMeta,
  getAltSkinMeta,
  composeVisualFilter,
} from './data/movesCatalog.js';
import { ACTION_LABELS, formatKeyCode, formatGamepadBinding } from './engine/input.js';
import { progression, GACHA, SHOP_PRICES, FREE_SLOTS } from './engine/progression.js';
import { powerOf, balancedHp, upsetBonus, STREAK_EVERY, STREAK_BONUS } from './engine/balance.js';
import { RumbleGame } from './engine/game.js';
import { createStageObjects } from './engine/stageObjects.js';
import {
  CUP_COINS, CUP_ROUNDS, CUP_SIZE, createCup, cupChampion, difficultyOf, isPlayerOut, nextMatch, recordResult, resolveOthers,
  roundOf, simulateMatch, stageOf,
} from './engine/cup.js';
import { RoomClient } from './net/roomClient.js';
import { audio } from './engine/audio.js';
import { FighterSpriteAnimator, getFraming, getStillFrame, preloadSprites } from './render/spriteAnimator.js';
import { assetUrl } from './assetUrl.js';

// ============================================================================
// MOTOR DE SPRITES GBA ANIMADOS EN TIEMPO REAL PARA MENÚS, SELECCIÓN Y VICTORIA
// ============================================================================
const uiAnimatedSprites = new Map();
let uiSpritesRaf = null;
let uiSpritesLastTs = performance.now();

// En una grilla de cientos de tarjetas solo se animan las que están a la vista
const spriteWatcher = new IntersectionObserver(
  (entries) => {
    for (const e of entries) {
      const item = uiAnimatedSprites.get(e.target);
      if (item) item.onScreen = e.isIntersecting;
    }
  },
  { rootMargin: '80px' }
);

function bindAnimatedSpriteCanvas(canvas, pokeId, isShiny = false, opts = {}) {
  if (!canvas) return;
  const existing = uiAnimatedSprites.get(canvas);
  const key = isShiny ? `${pokeId}_shiny` : pokeId;
  const changed = !existing || existing.key !== key;
  const effectiveZoom = opts.rawZoom ? opts.zoom || 1.35 : null; // null: se encuadra según el dibujo

  if (!existing) {
    const animator = new FighterSpriteAnimator();
    if (!opts.lazy) animator.loadPokemon(pokeId, isShiny);
    if (opts.lazy) spriteWatcher.observe(canvas);
    uiAnimatedSprites.set(canvas, {
      lazy: Boolean(opts.lazy),
      onScreen: !opts.lazy,
      canvas,
      animator,
      key,
      pokeId,
      isShiny,
      baseAction: opts.action || 'idle',
      flairAction: opts.flairOnMount ? opts.flairAction || 'attack1' : null,
      flairTimer: opts.flairOnMount ? 0.55 : 0,
      elapsed: opts.phaseOffset ?? Math.random() * 1.4,
      zoom: effectiveZoom,
      glowColor: opts.glowColor || null,
      cssFilter: opts.cssFilter || 'none',
      hovered: false,
    });
  } else {
    if (changed) {
      existing.key = key;
      existing.pokeId = pokeId;
      existing.isShiny = isShiny;
      if (existing.lazy) existing.animator.image = null;
      else existing.animator.loadPokemon(pokeId, isShiny);
      if (opts.flairOnChange) {
        existing.flairAction = opts.flairAction || 'attack1';
        existing.flairTimer = 0.55;
        existing.elapsed = 0;
      }
    }
    if (opts.action) existing.baseAction = opts.action;
    existing.zoom = effectiveZoom;
    if (opts.glowColor !== undefined) existing.glowColor = opts.glowColor;
    if (opts.cssFilter !== undefined) existing.cssFilter = opts.cssFilter || 'none';
  }

  ensureUiSpriteLoop();
}

function triggerSpriteCanvasFlair(canvas, action = 'attack1', duration = 0.52) {
  const item = uiAnimatedSprites.get(canvas);
  if (!item) return;
  item.flairAction = action;
  item.flairTimer = duration;
  item.elapsed = 0;
}

function ensureUiSpriteLoop() {
  if (uiSpritesRaf) return;
  uiSpritesLastTs = performance.now();

  const tick = (ts) => {
    uiSpritesRaf = requestAnimationFrame(tick);
    // Pixel art: 30 cuadros por segundo alcanzan y liberan al equipo para el resto de la pantalla
    if (ts - uiSpritesLastTs < 30) return;
    const dt = Math.min(0.05, Math.max(0.001, (ts - uiSpritesLastTs) / 1000));
    uiSpritesLastTs = ts;
    let loading = 0;
    for (const item of uiAnimatedSprites.values()) if (item.lazy && item.animator.loading) loading++;

    // Pausar renderizado de menús durante la batalla activa salvo que el modal de Victoria esté abierto
    const victoryOpen = document.getElementById('modalVictory') && !document.getElementById('modalVictory').classList.contains('hidden');
    if (state.screen !== 'battle' || victoryOpen) {
      for (const [canvas, item] of uiAnimatedSprites.entries()) {
        if (!canvas.isConnected) {
          uiAnimatedSprites.delete(canvas);
          spriteWatcher.unobserve(canvas);
          continue;
        }
        if (!item.onScreen) continue;
        if (canvas.offsetWidth === 0 || canvas.offsetHeight === 0) continue;

        let activeAction = item.baseAction;
        let rate = 1.15;
        if (item.flairTimer > 0) {
          item.flairTimer = Math.max(0, item.flairTimer - dt);
          activeAction = item.flairAction || 'attack1';
          rate = 1.35;
        } else if (item.hovered) {
          activeAction = 'walk';
          rate = 1.45;
        }
        item.elapsed += dt * rate;

        // Las tarjetas a la vista piden su animación de a pocas; la que se señala va primero
        if (item.lazy && item.animator.atlasKey !== item.key && (item.hovered || loading < 4)) {
          item.animator.loadPokemon(item.pokeId, item.isShiny);
          loading++;
        }
        const frame =
          item.animator.getFrameRect(activeAction, item.elapsed) ||
          item.animator.getFrameRect('idle', item.elapsed) ||
          getStillFrame(item.key);
        if (!frame) continue;

        const ctx = canvas.getContext('2d');
        const cw = canvas.width;
        const ch = canvas.height;
        ctx.clearRect(0, 0, cw, ch);

        if (item.glowColor) {
          const pulse = 0.85 + Math.sin(ts * 0.005) * 0.15;
          const grad = ctx.createRadialGradient(cw * 0.5, ch * 0.78, 3, cw * 0.5, ch * 0.78, cw * 0.36 * pulse);
          grad.addColorStop(0, `${item.glowColor}66`);
          grad.addColorStop(1, `${item.glowColor}00`);
          ctx.fillStyle = grad;
          ctx.beginPath();
          ctx.ellipse(cw * 0.5, ch * 0.82, cw * 0.34 * pulse, ch * 0.11 * pulse, 0, 0, Math.PI * 2);
          ctx.fill();
        }

        ctx.save();
        ctx.imageSmoothingEnabled = false;
        if (item.cssFilter && item.cssFilter !== 'none') {
          ctx.filter = item.cssFilter;
        }
        const drawS = Math.min(cw, ch) * (item.zoom || getFraming(item.key) || 1.7);
        const anchorShiftY = ch * 0.87 + drawS * (frame.anchorYRatio || 0.125);
        ctx.drawImage(
          frame.image,
          frame.sx,
          frame.sy,
          frame.sw,
          frame.sh,
          (cw - drawS) * 0.5,
          anchorShiftY - drawS,
          drawS,
          drawS
        );
        ctx.filter = 'none';
        ctx.restore();
      }
    }
  };

  uiSpritesRaf = requestAnimationFrame(tick);
}

function pickRandomCpuRival(excludeLineId, playerTier = 0) {
  const form = pickRivalForm(playerTier - 1 + Math.floor(Math.random() * 3), [excludeLineId]);
  return { lineId: form.lineId, form };
}

// Todos contra todos: cuántos pelean y cuántos son personas (sin mandos suficientes, el teclado alcanza para dos)
// Con la sala vacía (o una sola persona en el versus) queda el reparto automático de siempre
function localSeats() {
  if (roomClient.room) return null;
  if (state.mode === 'pvp') return state.seats.length >= 2 ? state.seats.slice(0, teamHumans()) : null;
  if (state.mode === 'ffa') return state.seats.length ? state.seats.slice(0, ffaHumans()) : null;
  return null;
}
const ffaCount = () => Number(document.getElementById('selFfaCount')?.value) || 4;
const isFfaSetup = () => state.mode === 'ffa' || (state.mode === 'spectate' && state.spectateKind === 'ffa');
const ffaHumans = () => (state.mode === 'spectate' ? 0 : Math.min(Math.max(1, state.seats.length), ffaCount()));
// Versus local por equipos: de 2 a 4 personas, alternando azul y rojo (J1 y J3 contra J2 y J4)
const teamHumans = () => (state.mode !== 'pvp' ? 0 : Math.max(2, Math.min(state.seats.length, localTeamSize() * 2)));
// Quién ocupa un hueco de compañero: J3 el segundo azul, J4 el segundo rojo, y el resto la CPU
const mateName = (team, index) =>
  index === 0 && teamHumans() >= 3 + team ? `J${3 + team}` : `${team === 0 ? 'Aliado' : 'Rival'} ${index + 2}`;
function humanP2() {
  return state.mode === 'pvp' || state.mode === 'raid_local' || (state.mode === 'ffa' && ffaHumans() >= 2);
}

// En Combate, si el rival salió al azar, cada pelea nueva trae otro (el elegido a mano se mantiene)
const rivalVaries = () => (state.mode === 'cpu' || (state.mode === 'ffa' && !humanP2())) && state.cpuRandomRival && !roomClient.room;
function rollNextCpuRival() {
  if (!rivalVaries()) return;
  const tier = progression.getCurrentForm(state.p1Id).tier;
  const form = pickRivalForm(tier - 1 + Math.floor(Math.random() * 3), [state.p1Id, state.p2Id]);
  state.p2Id = form.lineId;
  state.p2FormOverride = form;
  state.p2StageOverride = null;
  refreshSelectionUI();
}

const WELCOME_SEEN_KEY = 'poke_battlearena_welcomed_v1';
const lastLineId = getPref('fighter');
const starterLineId = getLineById(
  lastLineId && progression.isUnlocked(lastLineId) ? lastLineId : progression.getRandomUnlockedId()
).lineId;
const isTouchDevice = 'ontouchstart' in window || navigator.maxTouchPoints > 0;
const initialCpuPick = pickRandomCpuRival(starterLineId, 0);

const state = {
  screen: 'title',
  seats: [], // Sala local: jugadores sumados, en orden (J1, J2…)
  mode: 'cpu', // 'arcade' | 'cpu' | 'cup' | 'pvp' | 'spectate' | 'online' | 'raid_local'
  spectateKind: 'duel', // qué se mira en 'spectate': 'duel' | 'arcade' | 'run' | 'cup'
  cup: null, // torneo en curso
  activePickSlot: 1,
  p1Id: starterLineId, // lineId
  p2Id: initialCpuPick.lineId, // lineId
  p1ExactFormOverride: null, // usado si desde HackPanel FASO elige una fase específica o legendario
  p2FormOverride: initialCpuPick.form,
  p2StageOverride: null,
  mates: [[null, null], [null, null]], // compañeros elegidos para 2v2 y 3v3 (null = al azar)
  ffaPicks: [null, null], // J3 y J4 de Todos contra todos (null = al azar)
  onlineMates: {}, // huecos de CPU que eligió el anfitrión, por 'equipo:puesto'
  activeMate: null, // hueco que se está eligiendo en la grilla
  cpuRandomRival: true,
  p1Shiny: progression.hasShinyUnlocked(starterLineId) && progression.ensureBuildEntry(starterLineId).useShiny,
  p2Shiny: false,
  raidBossId: getPref('raidBoss', 'rayquaza'),
  rotomTargetSlot: 1,
  rotomPickShiny: false,
  activeShopTab: 'gacha',
  stageId: STAGES.some((s) => s.id === getPref('stage')) ? getPref('stage') : 'indigo',
  waitingRemap: null,
  lockNoticeTimer: null,
  touchMode: getPref('touch', isTouchDevice ? 'on' : 'auto'), // 'auto' | 'on' | 'off'
  isOnlineMatch: false,
};

const screens = {
  title: document.getElementById('screenTitle'),
  select: document.getElementById('screenSelect'),
  stage: document.getElementById('screenStage'),
  cup: document.getElementById('screenCup'),
  battle: document.getElementById('screenBattle'),
};

const modals = {
  welcome: document.getElementById('modalWelcome'),
  pause: document.getElementById('modalPause'),
  victory: document.getElementById('modalVictory'),
  arcadeNext: document.getElementById('modalArcadeNext'),
  controls: document.getElementById('modalControls'),
  online: document.getElementById('modalOnline'),
  combatSettings: document.getElementById('modalCombatSettings'),
  rotom: document.getElementById('modalRotom'),
  shop: document.getElementById('modalShop'),
  raid: document.getElementById('modalRaid'),
  spectate: document.getElementById('modalSpectate'),
  audio: document.getElementById('modalAudio'),
};

function syncCoinLabels() {
  const coins = progression.getCoinsLabel();
  ['lblCoinsTop', 'lblCoinsSelect', 'lblShopCoins'].forEach((id) => {
    const el = document.getElementById(id);
    if (el) el.textContent = coins;
  });
}

async function toggleFullscreenApp() {
  try {
    const docEl = document.documentElement;
    const isFull = Boolean(document.fullscreenElement || document.webkitFullscreenElement);
    if (!isFull) {
      if (docEl.requestFullscreen) {
        await docEl.requestFullscreen();
      } else if (docEl.webkitRequestFullscreen) {
        docEl.webkitRequestFullscreen();
      }
      if (screen.orientation && screen.orientation.lock) {
        screen.orientation.lock('landscape').catch(() => {});
      }
    } else if (document.exitFullscreen) {
      await document.exitFullscreen();
    } else if (document.webkitExitFullscreen) {
      document.webkitExitFullscreen();
    }
  } catch {
    // ignorar bloqueo del navegador
  }
}

function getGbaIdleUrl(pokeId, isShiny = false) {
  return assetUrl(`pmd/${isShiny ? `${pokeId}_shiny` : pokeId}_idle.png`);
}

function getGbaPortraitUrl(pokeId, isShiny = false) {
  return assetUrl(`pixel/${isShiny ? `${pokeId}_shiny` : pokeId}_icon.png`);
}

function getActiveFormForLine(lineOrFormId) {
  return progression.getCurrentForm(lineOrFormId);
}

function humanP2Form() {
  const chosen = state.p2FormOverride;
  if (chosen && getLineById(chosen.id).lineId === state.p2Id && chosen.evoStage <= progression.getEvolutionStatus(state.p2Id).maxStage) return chosen;
  return progression.getCurrentForm(state.p2Id);
}

function getBuildVisualFilterForLine(lineOrFormId, allowPlayerBuild = true, side = 1) {
  if (!allowPlayerBuild) return 'none';
  const form = getPokemonById(lineOrFormId);
  const lineId = form.lineId || lineOrFormId;
  const eq = progression.ensureBuildEntry(lineId, side);
  const deltaType = eq.useDelta ? progression.getDeltaType(lineId) : null;
  return composeVisualFilter({
    altSkin: eq.altSkin,
    deltaType,
    naturalType: form.type,
  });
}

let togglePauseModalFn = () => {};

const roomClient = new RoomClient({
  onConnectionChange: (ok) => {
    const msgEl = document.getElementById('onlineStatusMsg');
    if (msgEl && !ok && roomClient.room) {
      msgEl.textContent = '⚠️ Conexión con el servidor interrumpida. Reintentando...';
    }
  },
  onRoomState: (room) => {
    // Alguien salió en plena pelea: los que siguen peleando no tienen que ver el lobby encima
    if (room.started && state.screen === 'battle' && game.running) return;
    renderOnlineLobby(room);
  },
  onRoomError: (errMsg) => {
    document.getElementById('onlineStatusMsg').textContent = `❌ ${errMsg}`;
    const raidMsg = document.getElementById('raidStatusMsg');
    if (raidMsg) raidMsg.textContent = `❌ ${errMsg}`;
    const lobbyMsg = document.getElementById('lobbyHintMsg');
    if (lobbyMsg && roomClient.room) lobbyMsg.textContent = `❌ ${errMsg}`;
  },
  onMatchStarted: (room, lineup, settings) => startOnlineMatchFromRoom(room, lineup, settings),
  onGuestInput: (clientId, pkt) => game.receiveRemoteGuestInput(clientId, pkt),
  onHostState: (pkt) => game.receiveNetState(pkt),
  onPathChange: () => game.netTimeline?.resetTiming(),
  onNeedKeyframe: () => {
    if (game.netEncoder) game.netEncoder.count = 0;
  },
  onLinksChange: () => renderLinkStatus(),
  onMatchEnd: (res) => handleRemoteMatchEnd(res),
  onPlayerLeft: (clientId) => {
    game.markRemoteClientDisconnected(clientId);
    game.vfx.spawnText(640, 180, 'Un jugador salió (CPU toma control)', '#fde047', 0.9);
  },
  onMatchAborted: (name, away) => {
    if (away) return;
    game.stop();
    showScreen('title');
    renderOnlineLobby(roomClient.room);
    document.getElementById('lobbyHintMsg').textContent =
      `⚠️ ${name || 'El anfitrión'} salió y el combate corría en su equipo. La sala sigue abierta: ya se puede iniciar otro.`;
  },
});

const game = new RumbleGame(
  document.getElementById('battleCanvas3D'),
  document.getElementById('battleOverlay2D'),
  {
    onRoundStart: (snap) => updateBattleHud(snap),
    onHudUpdate: (snap) => updateBattleHud(snap),
    onPauseRequest: () => togglePauseModalFn(),
    onNetHostTick: (pkt) => roomClient.sendHostState(pkt),
    onNetGuestInput: (pkt) => roomClient.sendGuestInput(pkt),
    onNetMatchEnd: (res) => roomClient.sendMatchEnd(res),
    onArcadeAdvance: (info) => {
      const watching = state.mode === 'spectate';
      const gained = watching ? 0 : Number(info.coinsEarned) || 0;
      const prize = gained ? ` (+${gained} 🪙)` : '';
      if (gained > 0) {
        progression.addCoins(gained);
        syncCoinLabels();
      }
      document.getElementById('arcadeNextTitle').textContent = info.isBoss
        ? `⚠️ ¡JEFE LEGENDARIO FINAL!${prize}`
        : `¡VICTORIA!${prize} • COMBATE ${info.nextFight} DE ${info.totalFights}`;
      document.getElementById('arcadeNextDesc').textContent = `Siguiente rival: ${info.nextOpponent.name}${info.isBoss ? ' (LEGENDARIO)' : ''}`;
      modals.arcadeNext.classList.remove('hidden');
      setTimeout(() => {
        modals.arcadeNext.classList.add('hidden');
      }, 1850);
    },
    onLocalEvolved: (formId) => {
      const form = progression.reachFormInBattle(formId);
      if (form) (state.reachedForms ||= []).push(form.name);
    },
    onMatchEnd: (result) => {
      if (state.cup?.current) finishCupMatch(result);
      showVictoryModal(result);
    },
  }
);

// Cuánto más fuerte era el equipo rival que el del jugador (suma de estadísticas)
function rivalPowerGap(localFighter) {
  if (!localFighter) return 0;
  const avg = (list) => list.reduce((sum, f) => sum + powerOf(f.data.baseStats), 0) / Math.max(1, list.length);
  const rivals = game.fighters.filter((f) => f.team !== localFighter.team && !f.isBoss);
  return rivals.length ? avg(rivals) - avg(game.fighters.filter((f) => f.team === localFighter.team)) : 0;
}

function showVictoryModal(result) {
  const wf = result.winnerFighter;
  const winnerData = wf.data;
  const winnerSpriteId = wf.activeSpriteId || winnerData.id;
  const winnerFilter = wf.getVisualFilter
    ? wf.getVisualFilter()
    : wf.visualFilter || composeVisualFilter({ altSkin: wf.altSkin, transformedMode: wf.transformedMode });

  bindAnimatedSpriteCanvas(
    document.getElementById('victorySpriteImg'),
    winnerSpriteId,
    Boolean(wf.isShiny),
    {
      action: 'idle',
      flairOnMount: true,
      flairOnChange: true,
      flairAction: 'attack2',
      zoom: 1.38,
      glowColor: winnerData.color || '#fde047',
      cssFilter: winnerFilter,
    }
  );
  triggerSpriteCanvasFlair(document.getElementById('victorySpriteImg'), 'attack2', 0.75);

  if (audio.playAnnouncer) {
    const watching = state.mode === 'spectate';
    const celebrates = result.localWon || result.mode === 'pvp' || (result.ffa && result.winnerIsHuman) || watching;
    // "¡<nombre> gana!", también cuando el que gana es el rival
    const named = `win/${wf.homeData && wf.isMimic ? wf.homeData.id : winnerData.id}`; // Ditto gana como Ditto
    let clips = [named];
    if (result.isArcadeChampion || result.isCupChampion) clips = [named, 'win_champion'];
    else if (result.mode === 'raid') clips = result.winnerTeam === 0 ? ['win_raid'] : [named];
    else if (result.teamSize > 1) clips = [result.winnerTeam === 0 ? 'win_blue' : 'win_red', named];
    audio.setBattleIntensity(0);
    audio.playTheme(celebrates ? 'victory' : 'defeat', { restart: true });
    for (const clip of clips) audio.playAnnouncer(clip, { queue: true });
  }

  const tagEl = document.getElementById('victoryTag');
  const titleEl = document.getElementById('victoryTitle');
  const scoreEl = document.getElementById('victoryScore');
  const evoBanner = document.getElementById('victoryEvoBanner');

  if (result.isArcadeChampion) {
    tagEl.textContent = '🏆 ¡CAMPEÓN DEL MODO ARCADE! 🏆';
    titleEl.textContent = `¡${result.winnerFighter.data.name.toUpperCase()} DERROTÓ AL JEFE LEGENDARIO!`;
  } else if (result.cupRound !== undefined) {
    const phase = CUP_ROUNDS[result.cupRound].toUpperCase();
    tagEl.textContent = result.isCupChampion ? '🏆 ¡CAMPEÓN DE LA COPA! 🏆' : `🏆 COPA • ${phase}`;
    titleEl.textContent =
      result.isCupChampion || result.localWon || state.mode === 'spectate'
        ? `¡${result.winnerFighter.data.name.toUpperCase()} ${result.isCupChampion ? 'GANA LA COPA' : 'AVANZA'}!`
        : `${result.winnerFighter.data.name.toUpperCase()} TE DEJÓ AFUERA`;
  } else if (result.mode === 'raid') {
    tagEl.textContent =
      result.winnerTeam === 0
        ? `🐉 ¡JEFE LEGENDARIO DERROTADO (${result.raidPlayers || 2} ${state.mode === 'spectate' ? 'CPU' : 'JUGADORES'})! 🐉`
        : '💀 ¡EL JEFE LEGENDARIO ARRASÓ A LA INCURSIÓN!';
    titleEl.textContent =
      result.winnerTeam === 0
        ? `¡VICTORIA COOPERATIVA! (MVP: ${result.winnerFighter.name})`
        : `¡${result.winnerFighter.name.toUpperCase()} DOMINA LA ARENA!`;
  } else if (result.ffa) {
    tagEl.textContent = '💥 TODOS CONTRA TODOS 💥';
    titleEl.textContent = `¡${result.labels[result.winnerTeam]} GANA CON ${result.winnerFighter.name.toUpperCase()}!`;
  } else if (result.teamSize > 1) {
    const teamLabel = result.winnerTeam === 0 ? 'EQUIPO AZUL' : 'EQUIPO ROJO';
    tagEl.textContent = `⚡ VICTORIA ${result.teamSize}vs${result.teamSize} ⚡`;
    titleEl.textContent = `¡GANA ${teamLabel}! (MVP: ${result.winnerFighter.name})`;
  } else {
    const slotTag =
      result.mode === 'pvp'
        ? `JUGADOR ${result.winnerTeam + 1}`
        : result.winnerTeam === 0
          ? 'EQUIPO AZUL'
          : 'CPU / ROJO';
    tagEl.textContent = `⚡ VICTORIA PARA ${slotTag} ⚡`;
    titleEl.textContent = `¡${result.winnerFighter.name.toUpperCase()} GANA!`;
  }
  scoreEl.textContent = result.ffa
    ? 'Ganador por estadísticas'
    : `Marcador de Rondas: ${result.wins[0]} - ${result.wins[1]}`;

  // Otorgar XP de evolución al Pokémon usado por el jugador local
  if (state.mode !== 'spectate' && state.mode !== 'training') { // practicar no da premios
    const usedLineId = result.localFighter?.data?.lineId || state.p1Id;
    const xpRes = progression.recordBattleExperience(usedLineId, {
      won: Boolean(result.localWon),
      roundsWon: result.localRoundsWon || 0,
      kos: result.localKos || 0,
      wildShinySeen: Boolean(result.localWildShiny),
      isBossWin: Boolean(result.isArcadeChampion || result.isRaidVictory),
    });
    evoBanner.classList.remove('hidden');
    const prevStreak = Number(localStorage.getItem('pba_win_streak') || 0);
    const nextStreak = result.localWon ? prevStreak + 1 : 0;
    const bestStreak = Math.max(nextStreak, Number(localStorage.getItem('pba_best_streak') || 0));
    localStorage.setItem('pba_win_streak', String(nextStreak));
    localStorage.setItem('pba_best_streak', String(bestStreak));
    const parts = [
      `🔥 Racha: <strong>${nextStreak}</strong> (Récord: ${bestStreak}) • 💥 Daño: <strong>${result.localDamageDealt || 0}</strong> • ⚡ Combo Máx: <strong>${result.localMaxCombo || 0}</strong> • 🏆 K.O.s: <strong>${result.localKos || 0}</strong>`,
    ];
    if (result.localWon && result.mode !== 'raid') {
      const upset = upsetBonus(rivalPowerGap(result.localFighter));
      if (upset) {
        progression.addCoins(upset);
        parts.push(`💪 <strong>¡HAZAÑA!</strong> Venciste a un rival más fuerte: <strong>+${upset} Monedas</strong>`);
      }
    }
    if (result.localWon && nextStreak % STREAK_EVERY === 0) {
      progression.addCoins(STREAK_BONUS);
      parts.push(`🔥 <strong>¡${nextStreak} VICTORIAS SEGUIDAS!</strong> <strong>+${STREAK_BONUS} Monedas</strong>`);
    }
    syncCoinLabels();
    if (result.coinsBonus && result.localWon) {
      const newBalance = progression.addCoins(result.coinsBonus);
      syncCoinLabels();
      parts.push(
        `🪙 <strong>¡RECOMPENSA DE CAMPEÓN!</strong> Ganaste <strong>+${result.coinsBonus} Monedas Arcade</strong> (Saldo: <strong>${newBalance} 🪙</strong> para la Tienda)`
      );
    }
    if (xpRes.evolved) {
      parts.push(
        `✨ <strong>¡EVOLUCIÓN!</strong> ${xpRes.fromForm.name} evolucionó a <strong>${xpRes.toForm.name}</strong> (+${xpRes.xpGained} XP)`
      );
    } else if (xpRes.status.isMaxStage) {
      parts.push(`⭐ ${xpRes.status.currentForm.name} ganó +${xpRes.xpGained} XP (Fase máxima)`);
    } else {
      parts.push(
        `📈 ${xpRes.status.currentForm.name} ganó +${xpRes.xpGained} XP (${xpRes.status.xpCurrentTier}/${xpRes.status.xpTargetTier} para ${xpRes.status.nextForm.name})`
      );
    }

    if (xpRes.branchForm) {
      parts.push(`✨ <strong>¡NUEVA EVOLUCIÓN!</strong> ${xpRes.status.currentForm.name} te consiguió a <strong>${xpRes.branchForm.name}</strong>`);
    }
    if (state.reachedForms?.length) {
      parts.push(`🧬 <strong>¡FASE DESBLOQUEADA!</strong> Ya puedes elegir a <strong>${state.reachedForms.join(', ')}</strong>`);
      state.reachedForms = [];
    }
    if (!progression.isRotomHackUnlocked()) {
      parts.push(`🪙 <strong>+${xpRes.coinsEarned} Monedas</strong> por el combate`);
      syncCoinLabels();
    }
    if (xpRes.newlyLearnedMoves && xpRes.newlyLearnedMoves.length > 0) {
      const mNames = xpRes.newlyLearnedMoves.map((m) => `<strong>${m.name}</strong>`).join(', ');
      parts.push(`⚔️ <strong>¡NUEVO ATAQUE APRENDIDO!</strong> Desbloqueaste ${mNames} para equipar.`);
    }
    if (xpRes.unlockedTm) {
      const meta = getElementMeta(xpRes.unlockedTm.type);
      parts.push(
        `💿 <strong>¡NUEVA MT OBTENIDA!</strong> Desbloqueaste <strong>${xpRes.unlockedTm.code} ${xpRes.unlockedTm.name}</strong> (${meta.icon} ${meta.label})`
      );
    }
    if (xpRes.unlockedShinyFor) {
      parts.push(
        `✨ <strong>¡SHINY DESCUBIERTO AL AZAR!</strong> Conseguiste la versión Shiny permanente de <strong>${xpRes.unlockedShinyFor}</strong>`
      );
    }
    if (xpRes.unlockedDeltaInfo) {
      parts.push(
        `🧬 <strong>¡ESPECIE DELTA (δ) RARA!</strong> Descubriste a <strong>${xpRes.unlockedDeltaInfo.pokeName} (${xpRes.unlockedDeltaInfo.deltaLabel})</strong>`
      );
    }
    if (xpRes.unlockedNewPokemon) {
      parts.push(
        `🎉 <strong>¡NUEVO POKÉMON!</strong> Conseguiste a <strong>${xpRes.unlockedNewPokemon.name}</strong> (${xpRes.slots}/${FREE_SLOTS})`
      );
    }

    evoBanner.innerHTML = parts.join('<br/>');
    buildRosterGrid();
    refreshSelectionUI();
  } else {
    evoBanner.classList.add('hidden');
  }

  renderVictoryStats(result);

  const inCup = Boolean(state.cup);
  const rematchBtn = document.getElementById('btnRematch');
  rematchBtn.classList.toggle('hidden', state.isOnlineMatch);
  rematchBtn.textContent = inCup ? '🏆 Ver el cuadro' : state.mode === 'spectate' ? '⚡ Ver otra vez' : rivalVaries() ? '⚡ Siguiente rival' : '⚡ Revancha Inmediata';
  // En la copa se sigue siempre por el cuadro: así nadie la abandona sin querer
  document.getElementById('btnVictoryToSelect').classList.toggle('hidden', inCup);
  document.getElementById('btnVictoryToTitle').classList.toggle('hidden', inCup);
  // Primero la cinemática del ganador; el cartel con el resultado aparece al terminar
  const winners = game.fighters.filter((f) => f.team === result.winnerTeam);
  game.startVictoryScene(winners.length ? winners : [wf]);
  playVictoryCinematic({
    title: titleEl.textContent,
    color: winnerData.color,
  }).then(() => modals.victory.classList.remove('hidden'));
}

// Todos contra todos: la tabla que decide quién ganó
function renderVictoryStats(result) {
  const box = document.getElementById('victoryStats');
  const rows = result.ffa ? result.ranking || [] : [];
  box.classList.toggle('hidden', !rows.length);
  box.closest('.modal-card').classList.toggle('with-stats', rows.length > 0);
  box.innerHTML = rows.length
    ? `<table>
        <thead><tr><th>#</th><th>Luchador</th><th>Bajas</th><th>Daño</th><th>Muertes</th><th>Rondas</th></tr></thead>
        <tbody>${rows
          .map((r, i) => `<tr class="t${r.team % 4}">
            <td>${i ? i + 1 : '🏆'}</td>
            <td><b>${escapeHtml(r.label)}</b> ${escapeHtml(r.name)}</td>
            <td>${r.kos}</td><td>${r.damage}</td><td>${r.deaths}</td><td>${r.wins}</td>
          </tr>`)
          .join('')}</tbody>
      </table>
      <small>Gana quien hace más bajas; si empatan, más daño y después menos muertes.</small>`
    : '';
}

function handleRemoteMatchEnd(res) {
  if (game.netRole !== 'guest') return;
  const localF = game.fighters.find((f) => f.isLocalPlayer) || game.fighters[0];
  const mvpForm = getPokemonById(res.mvpPokeId);
  showVictoryModal({
    winnerTeam: res.winnerTeam,
    teamSize: res.teamSize,
    winnerFighter: game.fighters[res.mvpSlot] || { data: mvpForm, name: res.mvpName || mvpForm.name, isShiny: res.mvpShiny },
    localFighter: localF,
    localWon: localF ? localF.team === res.winnerTeam : false,
    localRoundsWon: localF ? res.wins[localF.team] : 0,
    localKos: 0,
    wins: res.wins,
    ffa: res.ffa,
    ranking: res.ranking,
    labels: res.labels,
    mode: 'online',
  });
}

const SCREEN_THEMES = { title: 'menu', select: 'select', stage: 'select', cup: 'select' };

function showScreen(name) {
  if (name !== 'stage') {
    stopStagePreviewLoop();
  }
  state.screen = name;
  if (name !== 'cup' && name !== 'battle') state.cup = null; // volver a los menús abandona el torneo
  if (SCREEN_THEMES[name]) audio.playTheme(SCREEN_THEMES[name]);
  document.body.classList.toggle('in-battle', name === 'battle');
  Object.entries(screens).forEach(([key, el]) => {
    el.classList.toggle('active', key === name);
  });
  Object.values(modals).forEach((m) => m && m.classList.add('hidden'));
  syncTouchControlsVisibility();
}

function syncTouchControlsVisibility() {
  const el = document.getElementById('touchControls');
  const btn = document.getElementById('btnTouchToggle');
  const show =
    state.screen === 'battle' &&
    (state.touchMode === 'on' || (state.touchMode === 'auto' && isTouchDevice));
  el.classList.toggle('hidden', !show);
  btn.textContent =
    state.touchMode === 'on'
      ? '📱 Táctil ON'
      : state.touchMode === 'off'
        ? '📱 Táctil OFF'
        : '📱 Táctil';
  btn.classList.toggle('active', state.touchMode === 'on' || (state.touchMode === 'auto' && isTouchDevice));
}

function buildHeroShowcase() {
  const wrap = document.getElementById('heroShowcase');
  wrap.innerHTML = '';

  const own = getLineById(progression.getRandomUnlockedId());
  const others = POKEMON_LINES.filter((l) => l !== own).sort(() => Math.random() - 0.5);
  const picks = [own, ...others].slice(0, 7).map((line, i) => ({
    line,
    form: i === 0 ? progression.getCurrentForm(line.lineId) : line.stages[line.stages.length - 1],
  }));

  const feature = document.getElementById('heroFeature');
  const stageEl = document.getElementById('titleStage');
  const show = (idx) => {
    const { line, form } = picks[idx];
    bindAnimatedSpriteCanvas(feature, form.id, false, {
      action: 'idle', zoom: 1.5, rawZoom: true, flairOnMount: true, flairOnChange: true, flairAction: 'attack1',
    });
    document.getElementById('heroFeatureName').textContent = form.name;
    document.getElementById('heroFeatureInfo').textContent = `${form.typeLabel}${progression.isUnlocked(line.lineId) ? '' : ', por desbloquear'}`;
    stageEl.style.setProperty('--feature', form.color || line.color);
    [...wrap.children].forEach((c, i) => c.classList.toggle('active', i === idx));
    state.featureIdx = idx;
  };

  picks.forEach(({ form }, idx) => {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'hero-pick';
    btn.title = form.name;
    btn.setAttribute('aria-label', `Ver ${form.name}`);
    const cv = document.createElement('canvas');
    cv.width = 96;
    cv.height = 96;
    cv.className = 'hero-sprite-item';
    btn.appendChild(cv);
    btn.addEventListener('click', () => show(idx));
    wrap.appendChild(btn);
    bindAnimatedSpriteCanvas(cv, form.id, false, { action: 'idle', zoom: 1.34, phaseOffset: idx * 0.35, lazy: true });
  });
  show(0);
  clearInterval(state.featureTimer);
  state.featureTimer = setInterval(() => {
    if (state.screen === 'title') show((state.featureIdx + 1) % picks.length);
  }, 5000);
}

// Filtros del plantel: nombre (de cualquier fase), tipo y desbloqueados
const normalizeText = (t) => String(t).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();

function applyRosterFilter() {
  const q = normalizeText(document.getElementById('inpRosterSearch').value.trim());
  const type = document.getElementById('selRosterType').value;
  const rarity = document.getElementById('selRosterRarity').value;
  const ownedOnly = document.getElementById('chkRosterOwned').checked;
  let visible = 0;
  document.querySelectorAll('#rosterGrid .poke-card').forEach((card) => {
    const line = getLineById(card.dataset.id);
    const ok =
      (!q || line.stages.some((st) => normalizeText(st.name).includes(q))) &&
      (!type || line.stages.some((st) => st.type === type || getPokemonById(st.id).secondaryType === type)) &&
      (!rarity || line.rarity === rarity) &&
      (!ownedOnly || progression.isUnlocked(line.lineId));
    card.classList.toggle('hidden', !ok);
    if (ok) visible++;
  });
  document.getElementById('rosterEmpty').classList.toggle('hidden', visible > 0);
}

function initRosterFilter() {
  const sel = document.getElementById('selRosterType');
  const rarSel = document.getElementById('selRosterRarity');
  for (const [id, r] of Object.entries(RARITIES)) {
    rarSel.add(new Option(r.label, id));
    document.getElementById('selShopRarity').add(new Option(r.label, id));
  }
  rarSel.addEventListener('change', applyRosterFilter);
  const types = Object.keys(ELEMENT_META);
  types
    .map((t) => ({ t, label: getElementMeta(t).label }))
    .sort((a, b) => a.label.localeCompare(b.label))
    .forEach(({ t, label }) => sel.add(new Option(label, t)));
  sel.addEventListener('change', applyRosterFilter);
  document.getElementById('inpRosterSearch').addEventListener('input', applyRosterFilter);
  document.getElementById('chkRosterOwned').addEventListener('change', applyRosterFilter);
}

function initRaidBossLists() {
  for (const id of ['selRaidBoss', 'selLobbyBoss', 'selWatchBoss']) {
    const sel = document.getElementById(id);
    LEGENDARY_BOSSES.forEach((b) => sel.add(new Option(`${b.name} (${b.typeLabel})`, b.id)));
    sel.add(new Option('Al azar', 'random'));
    sel.value = state.raidBossId;
    if (!sel.value) sel.value = 'rayquaza';
  }
}

function initAudioMenu() {
  const rows = [['music', 'volMusic', 'outMusic'], ['sfx', 'volSfx', 'outSfx'], ['voice', 'volVoice', 'outVoice']];
  rows.forEach(([channel, inputId, outId]) => {
    const input = document.getElementById(inputId);
    const out = document.getElementById(outId);
    input.value = String(Math.round(audio.prefs[channel] * 100));
    out.textContent = input.value;
    input.addEventListener('input', () => {
      out.textContent = input.value;
      audio.setVolume(channel, Number(input.value) / 100);
    });
    if (channel === 'sfx') input.addEventListener('change', () => audio.play('hitHeavy'));
  });
  const shake = document.getElementById('rngShake');
  const shakeOut = document.getElementById('outShake');
  shake.value = localStorage.getItem('pokearena_shake') ?? '100';
  shakeOut.textContent = shake.value;
  shake.addEventListener('input', () => {
    shakeOut.textContent = shake.value;
    localStorage.setItem('pokearena_shake', shake.value);
  });
  const rumble = document.getElementById('chkRumble');
  rumble.checked = localStorage.getItem('pokearena_rumble') !== '0';
  rumble.addEventListener('change', () => localStorage.setItem('pokearena_rumble', rumble.checked ? '1' : '0'));
  const open = () => modals.audio.classList.remove('hidden');
  document.getElementById('btnOpenAudio').addEventListener('click', open);
  document.getElementById('btnPauseAudio').addEventListener('click', open);
  document.getElementById('btnTestVoice').addEventListener('click', () => audio.playAnnouncer('fight'));
  document.getElementById('btnCloseAudio').addEventListener('click', () => modals.audio.classList.add('hidden'));
}

// Sonidos de interfaz: un solo punto para todos los botones
function initUiSounds() {
  const isUi = (el) => el && !el.disabled && !el.closest('.touch-controls');
  document.addEventListener('pointerover', (e) => {
    if (e.pointerType !== 'mouse') return;
    const btn = e.target.closest?.('button');
    if (isUi(btn) && !btn.contains(e.relatedTarget)) audio.ctx && audio.play('uiMove');
  });
  document.addEventListener('click', (e) => {
    const btn = e.target.closest?.('button');
    if (!isUi(btn) || btn.id === 'startGate') return;
    if (btn.matches('.poke-card.locked')) audio.play('uiError');
    else if (btn.matches('.shop-buy-btn')) audio.play('coin');
    else if (btn.matches('#btnLaunchFromStage, #btnRematch')) audio.play('uiStart');
    else if (btn.matches('.ghost-btn, [id^="btnClose"], [id^="btnBack"]')) audio.play('uiBack');
    else audio.play('uiConfirm');
  }, true);
}

// Primer gesto del jugador: habilita el audio y arranca el tema de portada
function openStartGate(onStart) {
  const gate = document.getElementById('startGate');
  gate.classList.remove('hidden');
  const go = (e) => {
    if (e.type === 'keydown' && (e.ctrlKey || e.altKey || e.metaKey || e.key === 'Tab')) return;
    e.preventDefault();
    window.removeEventListener('keydown', go, true);
    gate.removeEventListener('click', go);
    gate.classList.add('leaving');
    setTimeout(() => gate.classList.add('hidden'), 420);
    audio.init();
    audio.preloadAnnouncer();
    audio.play('uiStart');
    if (state.screen !== 'battle') audio.playTheme(SCREEN_THEMES[state.screen]);
    onStart();
  };
  window.addEventListener('keydown', go, true);
  gate.addEventListener('click', go);
  gate.focus();
}

function updateDailyBannerDefault() {
  const banner = document.getElementById('dailyUnlockBanner');
  const txt = document.getElementById('dailyUnlockText');
  if (!banner || !txt) return;

  banner.classList.remove('warn-lock', 'new-unlock');
  txt.textContent = progression.getNextUnlockCountdownText();
}

function flashLockedNotice(form) {
  const banner = document.getElementById('dailyUnlockBanner');
  const txt = document.getElementById('dailyUnlockText');
  if (!banner || !txt) return;

  const remFree = progression.getRemainingFree();
  const line = getLineById(form.lineId);
  const buyTxt = `sale en el Gacha o se compra por ${progression.getPokemonPrice(line.lineId)} 🪙`;
  const whenTxt =
    line.rarity !== 'comun'
      ? `${RARITIES[line.rarity].label}: ${buyTxt}`
      : remFree > 0
        ? `puede tocarte jugando (te quedan ${remFree} gratis), ${buyTxt}`
        : buyTxt;
  banner.classList.remove('new-unlock');
  banner.classList.add('warn-lock');
  txt.textContent = `🔒 ${form.name} bloqueado — ${whenTxt}`;

  if (state.lockNoticeTimer) clearTimeout(state.lockNoticeTimer);
  state.lockNoticeTimer = setTimeout(() => {
    updateDailyBannerDefault();
  }, 3100);
}

function canPickLineForSlot(lineId) {
  return Boolean(lineId) && progression.isUnlocked(lineId);
}

// Los propios primero; dentro de cada grupo, por número de Pokédex
function getVisibleRosterLines() {
  const own = (l) => (progression.isUnlocked(l.lineId) ? 0 : 1);
  return [...ALL_GAME_LINES].sort((a, b) => own(a) - own(b));
}

function buildCrownSlot(count, open) {
  const slot = document.createElement('button');
  slot.type = 'button';
  slot.id = 'crownSlot';
  slot.className = 'crown-slot';
  slot.disabled = count === 0;
  slot.setAttribute('aria-expanded', String(open));
  slot.title = count ? 'Personajes secretos' : 'Se habilita al canjear un código';
  slot.innerHTML = `<span class="crown-icon">👑</span><span>${count ? `Secretos (${count}) ${open ? '▲' : '▼'}` : 'Bloqueado'}</span>`;
  slot.addEventListener('click', () => {
    state.secretOpen = !open;
    buildRosterGrid();
    refreshSelectionUI();
    const next = document.getElementById('crownSlot');
    if (!open) next.scrollIntoView({ block: 'start' });
    next.focus({ preventScroll: true });
  });
  return slot;
}

function buildRosterGrid() {
  const grid = document.getElementById('rosterGrid');
  const scroll = grid.scrollTop;
  grid.innerHTML = '';

  // Los personajes de código van al final, plegados detrás de la corona; solo los que ya se canjearon
  const secret = EXCLUSIVE_LINES.filter((l) => progression.isUnlocked(l.lineId));
  const open = state.secretOpen && secret.length > 0;
  for (const line of [...getVisibleRosterLines(), null, ...(open ? secret : [])]) {
    if (!line) {
      grid.appendChild(buildCrownSlot(secret.length, open));
      continue;
    }
    const form = progression.getCurrentForm(line.lineId);
    const card = document.createElement('button');
    card.type = 'button';
    card.className = `poke-card ${isLegendaryOrSecret(line.lineId) ? 'legendary-card' : ''}`;
    card.dataset.id = line.lineId;
    card.style.setProperty('--rarity', RARITIES[line.rarity].color);
    card.title = RARITIES[line.rarity].label;

    const thumb = document.createElement('canvas');
    thumb.width = 128;
    thumb.height = 128;
    card.style.setProperty('--type', getElementMeta(form.type).color);
    thumb.className = 'poke-card-thumb';
    thumb.id = `thumb-${line.lineId}`;
    bindAnimatedSpriteCanvas(thumb, form.id, false, { action: 'idle', zoom: 1.72, lazy: true });

    card.addEventListener('mouseenter', () => {
      const sp = uiAnimatedSprites.get(thumb);
      if (sp && progression.isUnlocked(line.lineId)) {
        sp.hovered = true;
      }
    });
    card.addEventListener('mouseleave', () => {
      const sp = uiAnimatedSprites.get(thumb);
      if (sp) sp.hovered = false;
    });

    const meta = document.createElement('div');
    meta.className = 'poke-card-meta';
    meta.id = `meta-${line.lineId}`;

    const badges = document.createElement('div');
    badges.className = 'sel-badges';
    badges.id = `badges-${line.lineId}`;

    card.appendChild(thumb);
    card.appendChild(meta);
    card.appendChild(badges);

    card.addEventListener('click', (e) => {
      e.preventDefault();
      const targetSlot = roomClient.room ? 1 : state.activePickSlot;
      const canPick = canPickLineForSlot(line.lineId, targetSlot);

      if (!canPick) {
        flashLockedNotice(progression.getCurrentForm(line.lineId));
        return;
      }

      if (state.activeMate) {
        pickMate(line.lineId);
        return;
      }

      if (targetSlot === 1) {
        state.p1Id = line.lineId;
        state.p1ExactFormOverride = state.mode === 'spectate' ? progression.getCurrentForm(line.lineId) : null;
        state.p1Shiny =
          progression.hasShinyUnlocked(line.lineId) && progression.ensureBuildEntry(line.lineId).useShiny;
        if (roomClient.room) {
          const eq = progression.ensureBuildEntry(line.lineId);
          roomClient.updateFighter({
            pokeId: progression.getCurrentForm(line.lineId).id,
            isShiny: state.p1Shiny,
            altSkin: eq.altSkin !== 'none' ? eq.altSkin : null,
          });
        } else if (humanP2()) {
          state.activePickSlot = 2;
        }
      } else {
        state.p2Id = line.lineId;
        state.cpuRandomRival = false;
        const isHumanP2 = humanP2();
        const cpuForm = getFormForTier(line.lineId, progression.getCurrentForm(state.p1Id).tier);
        state.p2StageOverride = isHumanP2 ? null : cpuForm.evoStage;
        state.p2FormOverride = isHumanP2
          ? progression.getCurrentForm(line.lineId)
          : cpuForm;
      }
      refreshSelectionUI();
    });

    grid.appendChild(card);
  }
  applyRosterFilter();
  grid.scrollTop = scroll;
}

function buildStageGrid() {
  const grid = document.getElementById('stageGrid');
  grid.innerHTML = '';

  for (const st of STAGES) {
    const card = document.createElement('button');
    card.type = 'button';
    card.className = 'stage-card';
    card.dataset.id = st.id;
    card.style.setProperty('--accent', st.accent);
    card.innerHTML = `
      ${stageThumb(st)}
      <span class="stage-badge" style="color:${st.accent}; border:1px solid ${st.accent}66">${st.badge}</span>
      <span class="stage-name">${st.name}</span>
      <span class="stage-sub">${st.subtitle}</span>
    `;
    // Pasar el mouse de largo no arma cada estadio: solo si se queda un instante
    let hoverTimer = null;
    card.addEventListener('mouseenter', () => {
      hoverTimer = setTimeout(() => state.screen === 'stage' && renderStagePreview(st), 130);
    });
    card.addEventListener('mouseleave', () => clearTimeout(hoverTimer));
    card.addEventListener('click', () => {
      state.stageId = st.id;
      setPref('stage', st.id);
      refreshSelectionUI();
      renderStagePreview(st);
    });
    grid.appendChild(card);
  }

  const lobbyStageSel = document.getElementById('selLobbyStage');
  lobbyStageSel.innerHTML = STAGES.map((st) => `<option value="${st.id}">${st.name}</option>`).join('');
}

// Plano del estadio: suelo, plataformas y lava a escala
function stageThumb(st) {
  const rect = (x, y, w, h, fill) => `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="12" fill="${fill}"/>`;
  return `<svg class="stage-thumb" viewBox="0 120 1280 560" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
    ${rect(st.wallLeft, st.groundY, st.wallRight - st.wallLeft, 70, st.accent)}
    ${(st.lavaZones || []).map((z) => rect(z.x, st.groundY, z.w, 70, '#ef4444')).join('')}
    ${st.platforms.map((p) => rect(p.x, p.y, p.w, 30, '#f8fafc')).join('')}
    ${(st.jumpPads || []).map((j) => rect(j.x, st.groundY - 24, j.w, 30, '#f472b6')).join('')}
    ${(st.objects || []).map((o) => `<circle cx="${o.x}" cy="${o.y}" r="${o.r}" fill="#facc15"/>`).join('')}
  </svg>`;
}

let stagePreviewRaf = null;
let stagePreviewState = null;

function stopStagePreviewLoop() {
  if (stagePreviewRaf) {
    cancelAnimationFrame(stagePreviewRaf);
    stagePreviewRaf = null;
  }
  stagePreviewState = null;
}

function renderStagePreview(stageObj = null) {
  const st = stageObj || STAGES.find((s) => s.id === state.stageId) || STAGES[0];
  const badgeEl = document.getElementById('stagePreviewBadge');
  const nameEl = document.getElementById('stagePreviewName');
  const descEl = document.getElementById('stagePreviewDesc');
  const canvas = document.getElementById('stagePreviewCanvas');
  if (!canvas || !game.renderer3D) return;

  if (badgeEl) {
    badgeEl.textContent = st.badge;
    badgeEl.style.color = st.accent;
    badgeEl.style.borderColor = `${st.accent}88`;
  }
  if (nameEl) nameEl.textContent = st.name;
  if (descEl) descEl.textContent = `${st.subtitle} — ${st.hazardDesc}`;

  const p1Form =
    state.p1ExactFormOverride && getLineById(state.p1ExactFormOverride.id).lineId === state.p1Id
      ? state.p1ExactFormOverride
      : progression.getCurrentForm(state.p1Id);
  const isHumanP2 = humanP2();
  const p2Form = isHumanP2 ? humanP2Form() : state.p2FormOverride || progression.getCurrentForm(state.p2Id);
  const p1PreviewFilter = getBuildVisualFilterForLine(p1Form.id, state.mode !== 'spectate' || equipsInSpectate(p1Form.id));
  const p2PreviewFilter = getBuildVisualFilterForLine(p2Form.id, isHumanP2 || equipsInSpectate(p2Form.id), 2);

  if (!stagePreviewState || stagePreviewState.stage.id !== st.id) {
    game.renderer3D.buildStage(st);
    const platforms = st.platforms.map((p) => ({ ...p, baseX: p.x, baseY: p.y, dx: 0 }));
    const mockFighters = [
      {
        slot: 0,
        team: 0,
        data: p1Form,
        isShiny: state.p1Shiny,
        getVisualFilter: () => p1PreviewFilter,
        x: st.spawn1.x,
        y: st.groundY,
        centerY: st.groundY - p1Form.height * 0.5,
        width: p1Form.width,
        height: p1Form.height,
        facing: 1,
        actionAnim: 'idle',
        actionAnimTime: 0,
        isFainted: false,
        hp: p1Form.hp,
        maxHp: p1Form.hp,
        guarding: false,
        ultimateUnlocked: false,
        ultimateUsed: false,
        passiveActive: false,
      },
      {
        slot: 1,
        team: 1,
        data: p2Form,
        isShiny: state.p2Shiny,
        getVisualFilter: () => p2PreviewFilter,
        x: st.spawn2.x,
        y: st.groundY,
        centerY: st.groundY - p2Form.height * 0.5,
        width: p2Form.width,
        height: p2Form.height,
        facing: -1,
        actionAnim: 'idle',
        actionAnimTime: 0,
        isFainted: false,
        hp: p2Form.hp,
        maxHp: p2Form.hp,
        guarding: false,
        ultimateUnlocked: false,
        ultimateUsed: false,
        passiveActive: false,
      },
    ];

    game.renderer3D.fighterNodes.forEach((node, idx) => {
      const mf = mockFighters[idx];
      if (mf && node.animator) {
        node.animator.loadPokemon(mf.data.id, mf.isShiny);
      }
    });

    stagePreviewState = {
      stage: st,
      lastTs: performance.now(),
      nextShotAt: 0.7,
      shotTurn: 0,
      mockMatch: {
        stage: st,
        phase: 'fight',
        introSlot: -1,
        elapsedTime: 0,
        platforms,
        fighters: mockFighters,
        projectiles: [],
        items: [],
        crumbleMask: [],
        crumbleWarn: [],
        activeCutscene: null,
        vfx: game.vfx,
        stageObjects: createStageObjects(st),
        hazardState: {
          timer: 2.0,
          geysers: st.hazardType === 'geysers' ? [{ x: 380, phase: 'active' }, { x: 900, phase: 'active' }] : null,
          teslaPhase: st.hazardType === 'tesla' ? 'active' : 'idle',
          windActive: st.hazardType === 'wind',
          windDir: 1,
          rocks: st.hazardType === 'rockfall' ? [{ x: 420, y: 260, phase: 'fall' }, { x: 860, y: 120, phase: 'fall' }] : null,
        },
      },
    };
  }

  if (stagePreviewRaf) return;

  const tickPreview = (ts) => {
    if (state.screen !== 'stage' || !stagePreviewState) {
      stopStagePreviewLoop();
      return;
    }

    const dt = Math.min(0.05, Math.max(0.001, (ts - stagePreviewState.lastTs) / 1000));
    stagePreviewState.lastTs = ts;
    const mm = stagePreviewState.mockMatch;
    mm.elapsedTime += dt;
    const t = mm.elapsedTime;

    // Simular movimiento vivo de plataformas y peligros del estadio en tiempo real
    mm.platforms.forEach((p) => {
      if (p.moveAmpX) p.x = p.baseX + Math.sin(t * p.moveSpeed + (p.phase || 0)) * p.moveAmpX;
      if (p.moveAmpY) p.y = p.baseY + Math.sin(t * p.moveSpeed + (p.phase || 0)) * p.moveAmpY;
    });

    if (mm.hazardState.geysers) {
      const activePhase = Math.sin(t * 2.2) > -0.2 ? 'active' : 'warn';
      mm.hazardState.geysers.forEach((g) => {
        g.phase = activePhase;
      });
    }
    if (mm.stage.hazardType === 'tesla') {
      mm.hazardState.teslaPhase = Math.sin(t * 2.8) > 0 ? 'active' : 'warn';
    }
    if (mm.hazardState.rocks) {
      mm.hazardState.rocks.forEach((rk, i) => {
        rk.y = ((t * 290 + i * 260) % (mm.stage.groundY - 40)) + 40;
      });
    }

    // Simular combate dinámico entre los 2 Pokémon elegidos (saltos, proyectiles e impactos 3D)
    const f0 = mm.fighters[0];
    const f1 = mm.fighters[1];
    const jump0 = Math.max(0, Math.sin(t * 2.4)) * 95;
    const jump1 = Math.max(0, Math.sin(t * 2.4 + Math.PI)) * 95;

    f0.x = mm.stage.spawn1.x + Math.sin(t * 1.55) * 85;
    f0.y = mm.stage.groundY - jump0;
    f0.onGround = jump0 <= 2;
    f0.vx = Math.cos(t * 1.55) * 130;
    f0.vy = jump0 > 2 ? -Math.cos(t * 2.4) * 230 : 0;
    f0.centerY = f0.y - f0.height * 0.5;
    f0.facing = f1.x >= f0.x ? 1 : -1;
    f0.state = jump0 > 12 ? 'jump' : Math.sin(t * 3.1) > 0.62 ? 'attack1' : 'walk';
    f0.actionAnim = f0.state;
    f0.actionAnimTime += dt * 1.55;

    f1.x = mm.stage.spawn2.x - Math.sin(t * 1.55) * 85;
    f1.y = mm.stage.groundY - jump1;
    f1.onGround = jump1 <= 2;
    f1.vx = -Math.cos(t * 1.55) * 130;
    f1.vy = jump1 > 2 ? -Math.cos(t * 2.4 + Math.PI) * 230 : 0;
    f1.centerY = f1.y - f1.height * 0.5;
    f1.facing = f0.x >= f1.x ? 1 : -1;
    f1.state = jump1 > 12 ? 'jump' : Math.sin(t * 3.1) < -0.62 ? 'shoot' : 'walk';
    f1.actionAnim = f1.state;
    f1.actionAnimTime += dt * 1.55;

    if (t >= stagePreviewState.nextShotAt) {
      stagePreviewState.nextShotAt = t + 1.05;
      stagePreviewState.shotTurn = 1 - stagePreviewState.shotTurn;
      const shooter = mm.fighters[stagePreviewState.shotTurn];
      const target = mm.fighters[1 - stagePreviewState.shotTurn];
      const dir = target.x >= shooter.x ? 1 : -1;
      shooter.actionAnim = 'shoot';
      shooter.lungeTimer = 0.22;
      shooter.lungeMax = 0.22;
      shooter.lungeStyle = 'shoot';
      const pType = shooter.data.type || 'normal';
      const kindMap = {
        fire: 'fireball',
        dragon: 'fireball',
        electric: 'electric',
        grass: 'leaf',
        water: 'shuriken',
        bug: 'shuriken',
        psychic: 'psychic',
        fairy: 'psychic',
        ghost: 'shadow',
        fighting: 'fist',
      };
      const sx = shooter.x + dir * 30;
      const sy = shooter.centerY - 8;
      game.vfx.spawnMuzzleFlash(sx, sy, dir, shooter.data.color || mm.stage.accent, pType, 1.05);
      mm.projectiles.push({
        x: sx,
        y: sy,
        vx: dir * 590,
        vy: 0,
        radius: 17,
        color: shooter.data.color || mm.stage.accent,
        kind: kindMap[pType] || 'aura',
        ownerSlot: shooter.slot,
        trail: [{ x: sx, y: sy }],
        life: 1.3,
      });
    }

    for (const mf of mm.fighters) {
      if (mf.lungeTimer > 0) mf.lungeTimer = Math.max(0, mf.lungeTimer - dt);
      if (mf.hitFlash > 0) mf.hitFlash = Math.max(0, mf.hitFlash - dt * 5);
    }

    for (let i = mm.projectiles.length - 1; i >= 0; i--) {
      const pr = mm.projectiles[i];
      pr.x += pr.vx * dt;
      pr.y += pr.vy * dt;
      if (pr.trail) {
        pr.trail.push({ x: pr.x, y: pr.y });
        if (pr.trail.length > 7) pr.trail.shift();
      }
      pr.life -= dt;
      const opp = mm.fighters[1 - pr.ownerSlot];
      if (opp && Math.abs(pr.x - opp.x) < 36 && Math.abs(pr.y - opp.centerY) < 44) {
        opp.hitFlash = 0.9;
        game.vfx.spawnHitSpark(opp.x, opp.centerY, pr.color, true, Math.sign(pr.vx) || 1, 0, true);
        game.renderer3D.spawnBurst3D(opp.x, opp.centerY, 10, pr.color, 0.9);
        game.renderer3D.spawnShockwave3D(opp.x, opp.centerY, 58, pr.color);
        mm.projectiles.splice(i, 1);
      } else if (pr.life <= 0 || pr.x < mm.stage.wallLeft || pr.x > mm.stage.wallRight) {
        mm.projectiles.splice(i, 1);
      }
    }

    game.vfx.update(dt);
    game.renderer3D.updateAndRender(dt, mm);

    const ctx = canvas.getContext('2d');
    const w = canvas.width;
    const h = canvas.height;
    ctx.clearRect(0, 0, w, h);
    ctx.drawImage(game.renderer3D.canvas, 0, 0, w, h);
    game.vfx.renderOverlay2D(ctx, w, h, mm.fighters, game.renderer3D.fighterNodes, mm.projectiles, null, null, false);

    stagePreviewRaf = requestAnimationFrame(tickPreview);
  };

  stagePreviewRaf = requestAnimationFrame(tickPreview);
}

function openStageSelectScreen() {
  const p1Form =
    state.p1ExactFormOverride && getLineById(state.p1ExactFormOverride.id).lineId === state.p1Id
      ? state.p1ExactFormOverride
      : progression.getCurrentForm(state.p1Id);
  const isHumanP2 = humanP2();
  const p2Form = isHumanP2
    ? humanP2Form()
    : state.p2FormOverride || progression.getCurrentForm(state.p2Id);
  const bar = document.getElementById('stageMatchupBar');
  if (bar) {
    bar.innerHTML = `
      <canvas id="matchupSpriteP1" width="64" height="64"></canvas>
      <span>${p1Form.name}</span>
      <strong>VS</strong>
      <span>${p2Form.name}</span>
      <canvas id="matchupSpriteP2" width="64" height="64" class="flip-right"></canvas>
    `;
    bindAnimatedSpriteCanvas(document.getElementById('matchupSpriteP1'), p1Form.id, state.p1Shiny, {
      action: 'walk',
      zoom: 1.36,
      cssFilter: getBuildVisualFilterForLine(p1Form.id, state.mode !== 'spectate' || equipsInSpectate(p1Form.id)),
    });
    bindAnimatedSpriteCanvas(document.getElementById('matchupSpriteP2'), p2Form.id, state.p2Shiny, {
      action: 'walk',
      zoom: 1.36,
      cssFilter: getBuildVisualFilterForLine(p2Form.id, isHumanP2 || equipsInSpectate(p2Form.id), 2),
    });
  }
  stagePreviewState = null;
  showScreen('stage');
  renderStagePreview();
}

function formatTypeIconsList(typeList = []) {
  if (!typeList || typeList.length === 0) return 'Neutral';
  return typeList
    .map((t) => {
      const m = getElementMeta(t);
      return `${m.icon} ${m.label}`;
    })
    .join(', ');
}

// Gráfico hexagonal con las seis estadísticas base (el borde exterior equivale a 160)
function statRadar(bs, hp) {
  const axes = [['PS', bs.hp], ['Ataque', bs.atk], ['Defensa', bs.def], ['Veloc.', bs.spe], ['Def. Esp.', bs.spd], ['At. Esp.', bs.spa]];
  const at = (i, r) => {
    const a = (Math.PI / 3) * i - Math.PI / 2;
    return [(120 + Math.cos(a) * r).toFixed(1), (74 + Math.sin(a) * r).toFixed(1)];
  };
  const ring = (r) => axes.map((_, i) => at(i, r).join(',')).join(' ');
  const shape = axes.map(([, v], i) => at(i, 52 * Math.min(1, Math.max(0.06, v / 160))).join(',')).join(' ');
  const labels = axes
    .map(([name, v], i) => {
      const [x, y] = at(i, 63);
      const anchor = i === 0 || i === 3 ? 'middle' : i < 3 ? 'start' : 'end';
      const dy = i === 0 ? -1 : i === 3 ? 8 : 3;
      return `<text x="${x}" y="${Number(y) + dy}" text-anchor="${anchor}">${name} <tspan>${v}</tspan></text>`;
    })
    .join('');
  const total = axes.reduce((n, [, v]) => n + v, 0);
  return `<svg class="stat-radar" viewBox="0 0 240 150" role="img" aria-label="Estadísticas base: ${axes.map(([n, v]) => n + ' ' + v).join(', ')}">
    <polygon class="grid" points="${ring(52)}" /><polygon class="grid" points="${ring(26)}" />
    ${axes.map((_, i) => `<line class="grid" x1="120" y1="74" x2="${at(i, 52)[0]}" y2="${at(i, 52)[1]}" />`).join('')}
    <polygon class="shape" points="${shape}" />${labels}
  </svg>
  <div class="stat-radar-foot">Total base <strong>${total}</strong> · Vida en combate <strong>${hp}</strong></div>`;
}

// En Espectador los luchadores son de la CPU, pero igual usan lo que equipaste en los Pokémon que tienes
const equipsInSpectate = (id) => state.mode === 'spectate' && progression.isUnlocked(getLineById(id).lineId);

function renderFighterInfoPanel(containerId, lineOrFormId, slotRole = 'p1', isShiny = false, allowPlayerBuild = true) {
  const evoStatus = progression.getEvolutionStatus(lineOrFormId);
  const isCpuSlot = !allowPlayerBuild;
  const side = containerId === 'previewInfoP2' ? 2 : 1;
  const poke =
    slotRole === 'p1' && state.p1ExactFormOverride && getLineById(state.p1ExactFormOverride.id).lineId === evoStatus.lineId
      ? state.p1ExactFormOverride
      : isCpuSlot
        ? getPokemonById(lineOrFormId)
        : evoStatus.currentForm;
  const bs = poke.baseStats;
  const el = document.getElementById(containerId);
  const cs = progression.getCombatSettings();
  const ultStyleTag =
    poke.moves.ultimate.style === 'melee' ? '⚔️ Cuerpo a Cuerpo' : '✨ Largo Alcance';

  const canEquip = (allowPlayerBuild && progression.isUnlocked(evoStatus.lineId)) || equipsInSpectate(evoStatus.lineId);
  const ownedDelta = allowPlayerBuild || canEquip ? progression.getDeltaType(evoStatus.lineId) : null;
  const eq = allowPlayerBuild || canEquip ? progression.ensureBuildEntry(evoStatus.lineId, side) : null;
  const activeDelta = ownedDelta && eq?.useDelta ? ownedDelta : null;
  const deltaMeta = activeDelta ? getElementMeta(activeDelta) : null;
  const primaryType = activeDelta || poke.type;
  const secondaryType = activeDelta ? null : poke.secondaryType;
  const displayedTypeLabel = deltaMeta
    ? `${deltaMeta.icon} δ Delta ${deltaMeta.label}`
    : `${getElementMeta(poke.type).icon} ${poke.typeLabel}`;

  const matchups = getTypeMatchupSummary(primaryType, secondaryType);
  const strongTxt = poke.noType ? '—' : formatTypeIconsList(matchups.strongAgainst);
  const weakTxt = poke.noType ? '—' : formatTypeIconsList(matchups.weakTo);

  const exactTrans = resolveTransformationForForm(poke, cs);
  const sigSkill = getSignatureSkillForPokemon(poke);
  const nextName = poke.nextEvoName || (poke.evoOptions && `${poke.evoOptions.map((id) => getPokemonById(id).name).join(', ')} (al azar)`);
  const transformNote = nextName
    ? `🧬 Con botón: evoluciona a <strong>${nextName}</strong> (Round 2 a 50% HP). Después, si el rival se transforma, puede hacerlo también.`
    : exactTrans
    ? `${exactTrans.badge} Con botón: <strong>${exactTrans.title}</strong> (Round 2 a 50% HP)`
    : '';

  const evoChipsHtml = evoStatus.line.stages
    .map((st, idx) => {
      const active = st.id === poke.id;
      // La fase que ya trae el rival se muestra abierta aunque no la tengas
      const unlocked = idx <= evoStatus.maxStage ? progression.isUnlocked(evoStatus.lineId) || active : active;
      return `<button type="button" class="evo-stage-chip ${active ? 'active' : ''} ${unlocked ? '' : 'locked'}" data-evo-line="${evoStatus.lineId}" data-evo-idx="${idx}" data-side="${side}" title="${unlocked ? `Usar ${st.name}` : `Desbloquea con ${st.xpRequired} XP`}">${unlocked ? '' : '🔒 '}${st.name}</button>`;
    })
    .join('');

  const evoXpText = isCpuSlot
    ? 'Fase evolutiva seleccionada'
    : poke.isLegendary
      ? '👑 Pokémon Legendario'
      : evoStatus.isMaxStage
        ? poke.evoOptions ? `Cada 200 XP te consigue una evolución al azar (${evoStatus.xp % 200}/200)` : '⭐ Fase Evolutiva Final'
        : `XP ${evoStatus.xpCurrentTier}/${evoStatus.xpTargetTier} → ${evoStatus.nextForm.name}`;

  
  const altType = eq?.useAltUlt ? progression.getAltUltType(evoStatus.lineId, side) : null;
  const ult = (altType && altType !== poke.type && getAltUltimate(poke.moves.ultimate, altType)) || poke.moves.ultimate;

  let builderHtml = '';
  if (poke.exclusive) {
    builderHtml = `<div class="builder-box"><span class="builder-hint">✨ Personaje secreto: ${poke.noType ? 'sin tipo, ' : 'sin '}Shiny ni equipamiento.</span></div>`;
  } else if (allowPlayerBuild && !progression.isUnlocked(evoStatus.lineId)) {
    builderHtml = `<div class="builder-box"><span class="builder-hint">🔒 Desbloquea este Pokémon para equiparle MT, Ultimate y skin.</span></div>`;
  } else if (canEquip) {
    const physAvail = progression.getAvailableMovesForSlot(evoStatus.lineId, 'physical');
    const specAvail = progression.getAvailableMovesForSlot(evoStatus.lineId, 'special');
    const ownedSkins = progression.getOwnedAltSkins(evoStatus.lineId);

    const physOpts = physAvail.unlockedOptions
      .map(
        (m) =>
          `<option value="${m.id}" ${eq.physical === m.id ? 'selected' : ''}>${m.name} (${m.tag})</option>`
      )
      .join('') + lockedMoveOptions('physical', physAvail);
    const specOpts = specAvail.unlockedOptions
      .map(
        (m) =>
          `<option value="${m.id}" ${eq.special === m.id ? 'selected' : ''}>${m.name} (${m.tag})</option>`
      )
      .join('') + lockedMoveOptions('special', specAvail);

    const skinOpts = [
      `<option value="none" ${!eq.altSkin || eq.altSkin === 'none' ? 'selected' : ''}>Color Original</option>`,
      ...ownedSkins.map((sid) => {
        const sm = getAltSkinMeta(sid);
        return sm
          ? `<option value="${sm.id}" ${eq.altSkin === sm.id ? 'selected' : ''}>${sm.icon} ${sm.name}</option>`
          : '';
      }),
    ].join('') +
      ALT_SKINS_CATALOG.filter((s) => !ownedSkins.includes(s.id))
        .map((s) => `<option disabled>🔒 ${s.icon} ${s.name} (Tienda ${s.price} 🪙)</option>`)
        .join('');

    const ownedAlt = progression.getAltUltType(evoStatus.lineId, side);
    const typeOpts = Object.keys(ALT_ULT_NAMES)
      .filter((t) => t !== evoStatus.line.basicForm.type && t !== poke.type)
      .map((t) => `<option value="${t}">${getElementMeta(t).icon} ${getElementMeta(t).label}: ${ALT_ULT_NAMES[t]}</option>`)
      .join('');
    const buyRow = `<div class="builder-row"><label>＋</label><select data-ult-type>${typeOpts}</select></div>
        <button type="button" class="ult-buy-btn" data-buy-ult="${evoStatus.lineId}">Comprar Ultimate alternativa · ${ALT_ULT_PRICE} 🪙</button>`;
    // Con FASO ya está todo desbloqueado: cualquier tipo se elige directo de la lista
    const freeUlts = progression.isRotomHackUnlocked();
    const ultHtml = freeUlts
      ? `<div class="builder-row"><label>★</label><select data-ult-line="${evoStatus.lineId}">
          <option value="0">${poke.moves.ultimate.name} (Original)</option>
          ${Object.keys(ALT_ULT_NAMES)
            .filter((t) => t !== evoStatus.line.basicForm.type && t !== poke.type)
            .map((t) => `<option value="${t}" ${eq.useAltUlt && ownedAlt === t ? 'selected' : ''}>${getElementMeta(t).icon} ${ALT_ULT_NAMES[t]} (${getElementMeta(t).label})</option>`)
            .join('')}
        </select></div>`
      : `<div class="builder-row"><label>★</label><select data-ult-line="${evoStatus.lineId}">
          <option value="0">${poke.moves.ultimate.name} (Original)</option>
          ${ownedAlt ? `<option value="1" ${eq.useAltUlt ? 'selected' : ''}>${getElementMeta(ownedAlt).icon} ${ALT_ULT_NAMES[ownedAlt]} (Alternativa)</option>` : ''}
        </select></div>${ownedAlt ? '' : buyRow}`;

    const deltaChipHtml = ownedDelta
      ? `<button type="button" class="delta-toggle-chip ${eq.useDelta ? '' : 'off'}" data-delta-line="${evoStatus.lineId}" title="Activar/Desactivar Especie Delta">${getElementMeta(ownedDelta).icon} δ ${getElementMeta(ownedDelta).label}: ${eq.useDelta ? 'ON' : 'OFF'}</button>`
      : `<span class="builder-hint">δ Delta: Azar / Tienda</span>`;

    builderHtml = `
      <div class="builder-box">
        <div class="builder-head">
          <span>🛠️ EQUIPAR</span>
          ${deltaChipHtml}
        </div>
        <div class="builder-row">
          <label>[X]</label>
          <select data-move-slot="physical" data-move-line="${evoStatus.lineId}">${physOpts}</select>
        </div>
        <div class="builder-row">
          <label>[Z]</label>
          <select data-move-slot="special" data-move-line="${evoStatus.lineId}">${specOpts}</select>
        </div>
        <div class="builder-row"><label>🎨</label><select data-skin-line="${evoStatus.lineId}">${skinOpts}</select></div>
        ${ultHtml}
      </div>
    `;
  }

  el.innerHTML = `
    <h3>
      <span>${activeDelta ? 'δ ' : ''}${poke.name}${isShiny ? ' ✨' : ''}</span>
      <span class="mini-tag">${displayedTypeLabel}</span>
    </h3>
    <div class="tactical-role-line">${poke.role || 'Combatiente Pokémon'}</div>
    <div class="evo-box">
      <div class="evo-chain-row">${evoChipsHtml}</div>
      <div class="evo-xp-label">${evoXpText}</div>
      ${isCpuSlot || poke.isLegendary ? '' : `<div class="evo-xp-track"><div class="evo-xp-fill" style="width:${evoStatus.progressPct}%"></div></div>`}
    </div>

    ${builderHtml}

    <div class="tactical-type-box">
      <div><strong>⚔️ Ventaja de Tipo:</strong> ${strongTxt}</div>
      <div><strong>⚠️ Débil contra:</strong> ${weakTxt}</div>
    </div>

    <div class="tactical-stats-box">${statRadar(bs, Math.round(balancedHp(poke.hp)))}</div>

    <div class="tactical-ability-card sig-card">
      <div class="tactical-ability-head">
        <strong>${sigSkill.icon} HABILIDAD [30s]: ${sigSkill.name}</strong>
        <span class="mini-tag">CD 30s</span>
      </div>
      <div class="tactical-ability-desc">${sigSkill.desc}</div>
    </div>

    <div class="tactical-ability-card">
      <div class="tactical-ability-head">
        <strong>✦ PASIVA: ${poke.passive.name}</strong>
        <span class="mini-tag">${poke.passive.badge || '50% HP'}</span>
      </div>
      <div class="tactical-ability-desc">${poke.passive.desc}${transformNote ? `<br/><em>${transformNote}</em>` : ''}</div>
    </div>

    <div class="tactical-ability-card ult-card">
      <div class="tactical-ability-head">
        <strong>★ ULTIMATE: ${cs.enableZMoves !== false ? ult.name : 'Mov. Z OFF'}</strong>
        <span class="move-power-tag">${ultStyleTag}</span>
      </div>
      <div class="tactical-ability-desc">Se activa al llegar a <strong>1/4 de vida</strong>: ${ult.desc}</div>
    </div>
  `;

  el.querySelectorAll('.evo-stage-chip').forEach((btn) => {
    btn.addEventListener('click', (e) => {
      e.stopPropagation();
      const lId = btn.dataset.evoLine;
      const idx = Number(btn.dataset.evoIdx);
      if (btn.classList.contains('locked')) {
        // Sin este aviso, tocar una fase bloqueada parecía no hacer nada
        const st = getLineById(lId).stages[idx];
        const label = btn.closest('.evo-box').querySelector('.evo-xp-label');
        label.textContent = `🔒 ${st.name} se desbloquea con ${st.xpRequired} XP (tenés ${progression.getEvolutionStatus(lId).xp}). Se gana peleando.`;
        return;
      }
      // Cada botón cambia a su propio peleador, sea de un jugador o de la CPU
      if (Number(btn.dataset.side) === 2) {
        // El lado 2 nunca cambia la fase guardada del lado 1
        state.cpuRandomRival = false;
        state.p2StageOverride = idx;
        state.p2FormOverride = getPokemonByLineAndStage(lId, idx);
      } else {
        // En Espectador la fase elegida vale para esta pelea, sin tocar la de tus otros modos
        state.p1ExactFormOverride = state.mode === 'spectate' ? getPokemonByLineAndStage(lId, idx) : null;
        if (state.mode !== 'spectate') progression.setSelectedStage(lId, idx);
        if (roomClient.room) {
          roomClient.updateFighter({ pokeId: progression.getCurrentForm(lId).id, isShiny: state.p1Shiny });
        }
      }
      refreshSelectionUI();
    });
  });

  el.querySelectorAll('select[data-move-slot]').forEach((sel) => {
    sel.addEventListener('change', (e) => {
      e.stopPropagation();
      progression.setEquippedMove(sel.dataset.moveLine, sel.dataset.moveSlot, sel.value, side);
      if (side === 1) shareLoadout(sel.dataset.moveLine);
      refreshSelectionUI();
    });
  });

  el.querySelectorAll('select[data-ult-line]').forEach((sel) => {
    sel.addEventListener('change', (e) => {
      e.stopPropagation();
      if (sel.value === '0' || sel.value === '1') progression.setUseAltUlt(sel.dataset.ultLine, sel.value === '1', side);
      else progression.buyAltUlt(sel.dataset.ultLine, sel.value, side);
      if (side === 1) shareLoadout(sel.dataset.ultLine);
      refreshSelectionUI();
    });
  });

  // Es una compra muy cara y definitiva: se confirma con un segundo toque
  el.querySelectorAll('button[data-buy-ult]').forEach((btn) => {
    btn.addEventListener('click', (e) => {
      e.stopPropagation();
      if (!btn.dataset.armed) {
        btn.dataset.armed = '1';
        btn.textContent = `Toca otra vez para confirmar · ${ALT_ULT_PRICE} 🪙`;
        return;
      }
      const res = progression.buyAltUlt(btn.dataset.buyUlt, el.querySelector('select[data-ult-type]').value, side);
      if (res.ok) {
        if (side === 1) shareLoadout(btn.dataset.buyUlt);
        refreshSelectionUI();
      } else {
        delete btn.dataset.armed;
        btn.textContent = res.msg;
      }
    });
  });

  el.querySelectorAll('select[data-skin-line]').forEach((sel) => {
    sel.addEventListener('change', (e) => {
      e.stopPropagation();
      progression.setEquippedAltSkin(sel.dataset.skinLine, sel.value, side);
      if (side === 1 && roomClient.room && sel.dataset.skinLine === state.p1Id) {
        roomClient.updateFighter({
          pokeId: progression.getCurrentForm(state.p1Id).id,
          isShiny: state.p1Shiny,
          altSkin: sel.value !== 'none' ? sel.value : null,
        });
      }
      refreshSelectionUI();
    });
  });

  el.querySelectorAll('button[data-delta-line]').forEach((btn) => {
    btn.addEventListener('click', (e) => {
      e.stopPropagation();
      progression.toggleOwnedDelta(btn.dataset.deltaLine, side);
      refreshSelectionUI();
    });
  });
}

// MT y ataques todavía no conseguidos: se ven, pero no se pueden elegir
function lockedMoveOptions(slot, avail) {
  const owned = new Set(avail.unlockedOptions.map((m) => m.id));
  return [
    ...avail.lockedLearnset.map((m) => `<option disabled>🔒 ${m.name} (${m.reqBattles} combates)</option>`),
    ...TM_CATALOG.filter((tm) => tm.slot === slot && !owned.has(tm.id)).map(
      (tm) => `<option disabled>🔒 ${tm.code} ${tm.name} (Tienda ${tm.price} 🪙)</option>`
    ),
  ].join('');
}

// En sala online, avisa a los demás si cambió el equipo del Pokémon que llevas
function shareLoadout(lineId) {
  if (roomClient.room && getLineById(state.p1Id).lineId === lineId) {
    roomClient.updateFighter({ pokeId: progression.getCurrentForm(state.p1Id).id, isShiny: state.p1Shiny });
  }
}

roomClient.loadoutFor = (pokeId) => progression.getLoadoutIds(pokeId);
document.getElementById('btnGoEquip').addEventListener('click', () => {
  document.querySelector('#previewInfoP1 .builder-box')?.scrollIntoView({ behavior: 'smooth', block: 'center' });
});

function ensureValidUnlockedSelections() {
  state.p1Id = getLineById(state.p1Id).lineId;
  state.p2Id = getLineById(state.p2Id).lineId;

  // Determinista y consistente con canPickLineForSlot: jamás salta a un Pokémon aleatorio al hacer clic
  if (state.mode !== 'spectate' && !canPickLineForSlot(state.p1Id)) {
    state.p1Id = getLineById(progression.getFirstUnlockedId()).lineId;
    state.p1ExactFormOverride = null;
  }
  // El rival de la CPU puede ser cualquiera (sale al azar); solo un segundo jugador está limitado
  const isHumanP2 = humanP2();
  if (isHumanP2 && !canPickLineForSlot(state.p2Id)) {
    const unlocked = progression.getUnlockedIds();
    state.p2Id = unlocked.find((id) => id !== state.p1Id) || unlocked[0] || state.p1Id;
  }
}

// ---------------------------------------------------------- Compañeros de equipo (2v2 y 3v3)

const localTeamSize = () =>
  ['cpu', 'pvp', 'spectate', 'training'].includes(state.mode) && !(state.mode === 'spectate' && state.spectateKind !== 'duel') && !roomClient.room
    ? Number(document.getElementById('selTeamSize').value) || 1
    : 1;

const mateForm = (m) => getPokemonByLineAndStage(m.lineId, m.stage);

// El luchador elegido lleva su fase y, como es tuyo, lo que le equipaste
function mateEntry(m) {
  if (!m) return null;
  const build = progression.getFighterBuildConfig(m.lineId);
  return { pokeId: mateForm(m).id, isShiny: build.isShiny, buildConfig: build };
}

function pickMate(lineId) {
  const mate = { lineId, stage: progression.getEvolutionStatus(lineId).activeStage };
  const { team, index, key, ffa } = state.activeMate;
  state.activeMate = null;
  if (ffa !== undefined) {
    state.ffaPicks[ffa] = mate;
    refreshSelectionUI();
    return;
  }
  if (key) {
    state.onlineMates[key] = mate;
    showScreen('title');
    modals.online.classList.remove('hidden');
    renderOnlineLobby(roomClient.room);
    return;
  }
  state.mates[team][index] = mate;
  refreshSelectionUI();
}

function renderTeamMates() {
  const bar = document.getElementById('teamMates');
  const size = localTeamSize();
  const online = Boolean(state.activeMate?.key);
  if (isFfaSetup() && !roomClient.room && !online) {
    renderFfaPicks(bar);
    return;
  }
  if (state.activeMate?.ffa !== undefined) state.activeMate = null;
  if (!online && state.activeMate && state.activeMate.index >= size - 1) state.activeMate = null;
  bar.classList.toggle('hidden', size < 2);
  if (state.activeMate) {
    const who = online ? 'CPU de la sala' : mateName(state.activeMate.team, state.activeMate.index);
    document.getElementById('pickingLabel').innerHTML = `Elige: <strong>${who}</strong>`;
  }
  if (size < 2) return;

  bar.innerHTML = [0, 1]
    .flatMap((team) =>
      Array.from({ length: size - 1 }, (_, index) => {
        const m = state.mates[team][index];
        const active = state.activeMate?.team === team && state.activeMate?.index === index;
        const stages = m
          ? getLineById(m.lineId).stages.slice(0, progression.getMaxUnlockedStage(m.lineId) + 1)
          : [];
        return `<div class="mate t${team} ${active ? 'active' : ''}">
          <button type="button" class="mate-pick" data-team="${team}" data-index="${index}">
            <small>${mateName(team, index)}</small>
            ${m ? `<img src="${getGbaPortraitUrl(mateForm(m).id)}" alt="" />${mateForm(m).name}` : '🎲 Azar'}
          </button>
          ${stages.length > 1 ? `<select class="mate-stage" data-team="${team}" data-index="${index}" aria-label="Fase">${stages.map((s, i) => `<option value="${i}" ${i === m.stage ? 'selected' : ''}>${s.name}</option>`).join('')}</select>` : ''}
          ${m ? `<button type="button" class="mate-clear" data-team="${team}" data-index="${index}" title="Volver a azar">✕</button>` : ''}
        </div>`;
      })
    )
    .join('');
}

function renderFfaPicks(bar) {
  const extra = ffaCount() - 2;
  if (state.activeMate && !(state.activeMate.ffa < extra)) state.activeMate = null;
  bar.classList.toggle('hidden', extra < 1);
  const who = (i) => (i + 2 < ffaHumans() ? `J${i + 3}` : `CPU ${i + 3}`);
  if (state.activeMate) document.getElementById('pickingLabel').innerHTML = `Elige: <strong>${who(state.activeMate.ffa)}</strong>`;
  bar.innerHTML = Array.from({ length: Math.max(0, extra) }, (_, i) => {
    const m = state.ffaPicks[i];
    return `<div class="mate t${i + 2} ${state.activeMate?.ffa === i ? 'active' : ''}">
      <button type="button" class="mate-pick" data-ffa="${i}">
        <small>${who(i)}</small>
        ${m ? `<img src="${getGbaPortraitUrl(mateForm(m).id)}" alt="" />${mateForm(m).name}` : '🎲 Azar'}
      </button>
      ${m ? `<button type="button" class="mate-clear" data-ffa="${i}" title="Volver a azar">✕</button>` : ''}
    </div>`;
  }).join('');
}

function initTeamMates() {
  const bar = document.getElementById('teamMates');
  bar.addEventListener('click', (e) => {
    const btn = e.target.closest('button');
    if (!btn) return;
    if (btn.dataset.ffa !== undefined) {
      const i = Number(btn.dataset.ffa);
      if (btn.classList.contains('mate-clear')) state.ffaPicks[i] = null;
      state.activeMate = btn.classList.contains('mate-clear') || state.activeMate?.ffa === i ? null : { ffa: i };
      refreshSelectionUI();
      return;
    }
    const team = Number(btn.dataset.team);
    const index = Number(btn.dataset.index);
    if (btn.classList.contains('mate-clear')) {
      state.mates[team][index] = null;
      state.activeMate = null;
    } else {
      const same = state.activeMate?.team === team && state.activeMate?.index === index;
      state.activeMate = same ? null : { team, index };
    }
    refreshSelectionUI();
  });
  bar.addEventListener('change', (e) => {
    const { team, index } = e.target.dataset;
    state.mates[team][index].stage = Number(e.target.value);
    refreshSelectionUI();
  });
  for (const id of ['selTeamSize', 'selFfaCount']) document.getElementById(id).addEventListener('change', () => refreshSelectionUI());
  // Elegir otra cosa cancela el hueco que se estaba llenando
  for (const id of ['btnPickForP1', 'btnPickForP2', 'btnBackToTitle']) {
    document.getElementById(id).addEventListener('click', () => {
      state.activeMate = null;
      renderTeamMates();
    }, true);
  }
  for (const id of ['lobbyTeamBlue', 'lobbyTeamRed']) {
    document.getElementById(id).addEventListener('click', (e) => {
      const btn = e.target.closest('[data-cpu-key]');
      if (!btn || !roomClient.isHost()) return;
      if (btn.dataset.clear) {
        delete state.onlineMates[btn.dataset.cpuKey];
        renderOnlineLobby(roomClient.room);
        return;
      }
      state.mode = 'online';
      state.activePickSlot = 1;
      state.activeMate = { key: btn.dataset.cpuKey };
      modals.online.classList.add('hidden');
      showScreen('select');
      refreshSelectionUI();
    });
  }
}

// ---------------------------------------------------------- Sala local: Start suma un mando
const lobbyOpen = () => (state.mode === 'pvp' || state.mode === 'ffa') && !roomClient.room;

function joinSeat(seat) {
  if (state.seats.length >= 4) return;
  if (state.seats.some((s) => s.type === seat.type && s.index === seat.index)) return;
  state.seats.push(seat);
  // Si no entran todos, se agranda el formato
  const count = state.seats.length;
  if (state.mode === 'pvp' && count > 2 && localTeamSize() < 2) document.getElementById('selTeamSize').value = '2';
  if (state.mode === 'ffa' && count > ffaCount()) document.getElementById('selFfaCount').value = String(count);
  audio.play('uiMove');
  refreshSelectionUI();
}

function renderLocalLobby() {
  const box = document.getElementById('localLobby');
  box.classList.toggle('hidden', !lobbyOpen());
  if (!lobbyOpen()) return;
  const chips = [0, 1, 2, 3].map((i) => {
    const s = state.seats[i];
    if (!s) return `<span class="seat empty"><b>J${i + 1}</b> Start para sumarte</span>`;
    return `<button type="button" class="seat" data-seat="${i}" title="Sacar de la sala"><b>J${i + 1}</b> ${s.type === 'keys' ? '⌨ Teclado' : `🎮 Mando ${s.index + 1}`} ✕</button>`;
  });
  const keys = state.seats.length < 4 && !state.seats.some((s) => s.type === 'keys');
  const note = state.mode === 'pvp' && state.seats.length < 2 ? '<small>Con menos de 2 sumados juegan J1 y J2 como siempre.</small>' : '';
  box.innerHTML = chips.join('') + (keys ? '<button type="button" class="seat add" data-keys="1">⌨ Sumar teclado</button>' : '') + note;
}

function initLocalLobby() {
  document.getElementById('localLobby').addEventListener('click', (e) => {
    const btn = e.target.closest('button');
    if (!btn) return;
    if (btn.dataset.keys) return joinSeat({ type: 'keys' });
    state.seats.splice(Number(btn.dataset.seat), 1);
    refreshSelectionUI();
  });
}

function refreshSelectionUI() {
  ensureValidUnlockedSelections();
  syncCoinLabels();
  if (!state.lockNoticeTimer) {
    updateDailyBannerDefault();
  }

  const modeNames = {
    arcade: '🏆 MODO ARCADE',
    raid_local: '🐉 MODO RUN DÚO LOCAL',
    cpu: '⚔️ 1J VS CPU',
    pvp: '🎮 VERSUS LOCAL',
    spectate: '🍿 CPU VS CPU',
    online: '🌐 SALA ONLINE',
    cup: '🏆 MODO CUP',
    training: '🥊 ENTRENAMIENTO',
    ffa: '💥 TODOS CONTRA TODOS',
  };
  const watchNames = { ffa: '🍿 MIRAR TODOS CONTRA TODOS', arcade: '🍿 MIRAR ARCADE', run: '🍿 MIRAR RUN', cup: '🍿 MIRAR CUP' };

  const isSpectate = state.mode === 'spectate';
  const watched = isSpectate ? state.spectateKind : null;
  const isCup = state.mode === 'cup' || watched === 'cup';
  const isRunWatch = watched === 'run';
  const isArcade = state.mode === 'arcade' || watched === 'arcade';
  const isRaidLocal = state.mode === 'raid_local';
  const isPvp = humanP2();
  const isOnlinePick = Boolean(roomClient.room);

  document.getElementById('slotLabelP2').textContent = isRaidLocal
    ? 'JUGADOR 2 (ALIADO RUN)'
    : isArcade || isCup
      ? isSpectate
        ? '1.er RIVAL'
        : '1.er RIVAL CPU'
      : isPvp
        ? 'JUGADOR 2'
        : isSpectate
          ? isRunWatch
            ? 'CPU ALIADO'
            : watched === 'ffa' ? 'CPU 2' : 'CPU ROJO'
          : 'RIVAL CPU';

  document.getElementById('btnPickForP1').textContent = isSpectate ? 'CPU 1' : 'J1';
  const pickP2Btn = document.getElementById('btnPickForP2');
  pickP2Btn.classList.toggle('hidden', isOnlinePick);
  pickP2Btn.textContent = isRaidLocal ? 'J2 Aliado' : isPvp ? 'J2' : isSpectate ? 'CPU 2' : 'Rival CPU';

  document.getElementById('optTeamSizeWrap').classList.toggle('hidden', isArcade || isRaidLocal || isRunWatch || isCup || isOnlinePick || isFfaSetup());
  const isFfa = isFfaSetup() && !isOnlinePick;
  document.getElementById('optFfaCountWrap').classList.toggle('hidden', !isFfa);
  renderLocalLobby();
  const isTraining = state.mode === 'training' && !isOnlinePick;
  document.getElementById('optDiffWrap').classList.toggle('hidden', isPvp || isArcade || isRunWatch || isOnlinePick || isTraining);
  document.getElementById('optTrainWrap').classList.toggle('hidden', !isTraining);
  document.getElementById('optTimeWrap').classList.toggle('hidden', isTraining); // sin reloj
  document.getElementById('optRoundsWrap').classList.toggle('hidden', isArcade || isRaidLocal || isRunWatch || isOnlinePick);
  document.getElementById('selectModeBadge').textContent = watchNames[watched] || modeNames[state.mode] || '⚔️ COMBATE';

  if (isOnlinePick) {
    state.activePickSlot = 1;
  }

  document.getElementById('pickingLabel').innerHTML =
    state.activePickSlot === 1
      ? `Turno: <strong>${isSpectate ? 'CPU 1' : 'J1'}</strong>`
      : `Turno: <strong>${isRaidLocal ? 'J2 (ALIADO)' : isPvp ? 'J2' : isSpectate ? 'CPU 2' : 'RIVAL CPU'}</strong>`;

  renderTeamMates();

  const raidBossForm = getPokemonById(
    state.raidBossId === 'random' ? 'rayquaza' : state.raidBossId
  );
  document.getElementById('btnStartFight').textContent = isOnlinePick
    ? '✔ CONFIRMAR POKÉMON'
    : isCup
      ? '🏆 SORTEAR EL CUADRO →'
    : isRaidLocal || isRunWatch
      ? `🐉 ${isRunWatch ? 'VER' : 'INICIAR'} RUN VS ${state.raidBossId === 'random' ? 'JEFE LEGENDARIO' : raidBossForm.name.toUpperCase()} →`
      : '🏟️ ELEGIR ESTADIO →';

  document.getElementById('btnPickForP1').classList.toggle('active', state.activePickSlot === 1);
  document.getElementById('btnPickForP2').classList.toggle('active', state.activePickSlot === 2);
  document.getElementById('slotCardP1').classList.toggle('active-slot', state.activePickSlot === 1);
  document.getElementById('slotCardP2').classList.toggle('active-slot', state.activePickSlot === 2);

  const p1HasShiny = progression.hasShinyUnlocked(state.p1Id);
  const p2HasShiny = isPvp ? progression.hasShinyUnlocked(state.p2Id) : false;
  state.p1Shiny = p1HasShiny ? Boolean(progression.ensureBuildEntry(state.p1Id).useShiny) : false;
  state.p2Shiny = p2HasShiny ? Boolean(progression.ensureBuildEntry(state.p2Id, 2).useShiny) : false;
  // Misma línea y mismo aspecto: la vista previa del rival ya muestra otro (si eligieron distinto, se respeta)
  const lookOf = (id, side, shiny) => {
    const eq = progression.ensureBuildEntry(id, side);
    return [shiny, eq.altSkin, Boolean(eq.useDelta)].join('|');
  };
  const sameLine = getLineById(state.p1Id).lineId === getLineById(state.p2FormOverride?.id || state.p2Id).lineId;
  if (sameLine && lookOf(state.p1Id, 1, state.p1Shiny) === lookOf(state.p2Id, isPvp || isSpectate ? 2 : 1, state.p2Shiny)) state.p2Shiny = !state.p1Shiny;

  const remFree = progression.getRemainingFree();
  document.querySelectorAll('.poke-card').forEach((card) => {
    const lineId = card.dataset.id;
    const form = progression.getCurrentForm(lineId);
    const unlocked = progression.isUnlocked(lineId);
    const canPickHere = canPickLineForSlot(lineId, isOnlinePick ? 1 : state.activePickSlot);
    const isP1 = lineId === state.p1Id;
    const isP2 = !isOnlinePick && lineId === state.p2Id;
    // Con cientos de tarjetas, solo se rehace la que cambió
    const eq = progression.buildsData.equipped[lineId];
    const eq2 = progression.buildsData.equipped[`${lineId}#2`];
    const stamp = [
      form.id, unlocked, canPickHere, isP1, isP2, isP1 && state.p1Shiny, isP2 && state.p2Shiny, isPvp, isSpectate, remFree > 0,
      progression.hasShinyUnlocked(lineId), progression.getDeltaType(lineId), eq?.altSkin, eq?.useDelta, eq?.useAltUlt, eq2?.altSkin, eq2?.useDelta,
    ].join('|');
    if (card.dataset.stamp === stamp) return;
    card.dataset.stamp = stamp;

    card.classList.toggle('locked', !canPickHere);
    card.classList.toggle('sel-p1', isP1);
    card.classList.toggle('sel-p2', isP2);

    const thumbEl = document.getElementById(`thumb-${lineId}`);
    if (thumbEl) {
      const cardFilter = isP1
        ? getBuildVisualFilterForLine(form.id, !isSpectate)
        : isP2
          ? getBuildVisualFilterForLine(form.id, isPvp, 2)
          : getBuildVisualFilterForLine(form.id, unlocked);
      bindAnimatedSpriteCanvas(thumbEl, form.id, isP1 ? state.p1Shiny : isP2 ? state.p2Shiny : false, {
        action: canPickHere && (isP1 || isP2) ? 'walk' : 'idle',
        zoom: 1.72,
        cssFilter: cardFilter,
      });
    }

    const lockPillTxt = remFree > 0 && getLineById(lineId).rarity === 'comun' ? '🔒 Juega' : `🔒 ${progression.getPokemonPrice(lineId)}🪙`;
    const metaWrap = document.getElementById(`meta-${lineId}`);
    if (metaWrap) {
      const hasD = progression.getDeltaType(lineId);
      const dTag = hasD ? ` ${getElementMeta(hasD).icon}δ` : '';
      const sTag = !progression.isRotomHackUnlocked() && progression.hasShinyUnlocked(lineId) ? ' ✨' : '';
      const legTag = lineId === 'rotom' ? ' ⚡' : isLegendaryOrSecret(lineId) ? ' 👑' : '';
      metaWrap.innerHTML = `<span class="poke-name">${form.name}</span><span class="poke-marks">${legTag}${dTag}${sTag}</span>`;
    }

    const badgeWrap = document.getElementById(`badges-${lineId}`);
    badgeWrap.innerHTML =
      (!canPickHere && !isP2 ? `<span class="lock-day-pill">${lockPillTxt}</span>` : '') +
      (isP1 ? `<span class="sel-badge p1">${isSpectate ? 'C1' : 'J1'}</span>` : '') +
      (isP2 ? `<span class="sel-badge p2">${isPvp ? 'J2' : 'CPU'}</span>` : '');
  });

  document.querySelectorAll('.stage-card').forEach((card) => {
    card.classList.toggle('selected', card.dataset.id === state.stageId);
  });

  const btnShiny1 = document.getElementById('btnShinyP1');
  btnShiny1.classList.toggle('active', state.p1Shiny);
  btnShiny1.classList.toggle('random-only', !p1HasShiny);
  btnShiny1.textContent = p1HasShiny ? (state.p1Shiny ? '✨ Shiny ON' : '✨ Shiny OFF') : '🎲 Shiny (Azar)';

  const btnShiny2 = document.getElementById('btnShinyP2');
  btnShiny2.classList.remove('hidden');
  btnShiny2.classList.toggle('active', state.p2Shiny);
  btnShiny2.classList.toggle('random-only', !p2HasShiny);
  btnShiny2.textContent = p2HasShiny ? (state.p2Shiny ? '✨ Shiny ON' : '✨ Shiny OFF') : '🎲 Shiny (Azar)';

  const p1Form =
    state.p1ExactFormOverride && getLineById(state.p1ExactFormOverride.id).lineId === state.p1Id
      ? state.p1ExactFormOverride
      : progression.getCurrentForm(state.p1Id);
  let p2Form = isPvp
    ? humanP2Form()
    : state.p2FormOverride && getLineById(state.p2FormOverride.id).lineId === state.p2Id
      ? state.p2FormOverride
      : getFormForTier(state.p2Id, p1Form.tier);

  const p1Eq = progression.ensureBuildEntry(state.p1Id);
  const p2Eq = isPvp ? progression.ensureBuildEntry(state.p2Id, 2) : null;
  const p1AltMeta = p1Eq?.altSkin ? getAltSkinMeta(p1Eq.altSkin) : null;
  const p2AltMeta = p2Eq?.altSkin ? getAltSkinMeta(p2Eq.altSkin) : null;

  const p1Delta =
    progression.getDeltaType(state.p1Id) && p1Eq.useDelta
      ? getElementMeta(progression.getDeltaType(state.p1Id)).color
      : p1AltMeta?.auraColor || p1Form.color;

  const p1PreviewCssFilter = getBuildVisualFilterForLine(p1Form.id, !isSpectate || equipsInSpectate(p1Form.id));
  const p2PreviewCssFilter = getBuildVisualFilterForLine(p2Form.id, isPvp || equipsInSpectate(p2Form.id), 2);

  bindAnimatedSpriteCanvas(document.getElementById('previewSpriteP1'), p1Form.id, state.p1Shiny, {
    action: 'idle',
    flairOnMount: true,
    flairOnChange: true,
    flairAction: 'attack1',
    zoom: 1.78,
    glowColor: p1Delta,
    cssFilter: p1PreviewCssFilter,
  });
  bindAnimatedSpriteCanvas(document.getElementById('previewSpriteP2'), p2Form.id, state.p2Shiny, {
    action: 'idle',
    flairOnMount: true,
    flairOnChange: true,
    flairAction: 'attack1',
    zoom: 1.78,
    glowColor: p2AltMeta?.auraColor || p2Form.color,
    cssFilter: p2PreviewCssFilter,
  });

  document.querySelector('#slotCardP1 .slot-pill').textContent = isSpectate ? 'CPU 1' : 'JUGADOR 1';
  renderFighterInfoPanel('previewInfoP1', isSpectate ? p1Form.id : state.p1Id, 'p1', state.p1Shiny, !isSpectate);
  renderFighterInfoPanel('previewInfoP2', p2Form.id, isPvp ? 'p2' : 'cpu', state.p2Shiny, isPvp);
}

// --- SALA ONLINE (LOBBY + INVITACIONES) ---

function openOnlineModal(prefillRoomCode = '') {
  const nickInp = document.getElementById('inpOnlineNick');
  if (!nickInp.value) {
    nickInp.value = progression.getPlayerNick() || `Entrenador${Math.floor(10 + Math.random() * 89)}`;
  }
  if (prefillRoomCode) {
    document.getElementById('inpRoomCode').value = prefillRoomCode.toUpperCase();
  }
  roomClient.connect();
  if (roomClient.room) {
    document.getElementById('onlineConnectView').classList.add('hidden');
    document.getElementById('onlineLobbyView').classList.remove('hidden');
    renderOnlineLobby(roomClient.room);
  } else {
    document.getElementById('onlineConnectView').classList.remove('hidden');
    document.getElementById('onlineLobbyView').classList.add('hidden');
  }
  modals.online.classList.remove('hidden');
}

// Quién va a hostear y cómo va la conexión (sin hablar de direcciones en pantalla)
function renderLinkStatus() {
  const { room } = roomClient;
  if (!room) return;
  const alone = room.members.length < 2;
  const sim = room.members.find((m) => m.clientId === room.simId);
  document.getElementById('lobbySimMsg').textContent =
    !alone && sim
      ? `🏠 El combate va a correr en ${sim.clientId === roomClient.clientId ? 'tu equipo' : `el equipo de ${sim.name}`}, el mejor conectado.`
      : '';
  document.getElementById('lobbyLinkMsg').textContent = roomClient.shareIp
    ? '⚡ Conexión directa activada: se usa solo con quien también la active.'
    : serverDelayMs > 90
      ? `🔒 Conexión protegida. Por el servidor tardás ${serverDelayMs} ms: para jugar fluido entre amigos, activen todos la conexión directa.`
      : '🔒 Conexión protegida.';
  if (!serverDelayMs) measureServerDelay();
}

// Ida y vuelta real hasta el servidor (un ping al dominio solo mide hasta el nodo de entrada más cercano)
let serverDelayMs = 0;
let measuringDelay = false;
async function measureServerDelay() {
  if (measuringDelay) return;
  measuringDelay = true;
  const times = [];
  for (let i = 0; i < 4; i++) {
    const from = performance.now();
    try {
      await fetch('/api/health', { cache: 'no-store' });
      times.push(performance.now() - from);
    } catch {}
  }
  measuringDelay = false;
  if (!times.length) return;
  serverDelayMs = Math.max(1, Math.round(Math.min(...times)));
  renderLinkStatus();
}

// Fluidez de este equipo, para no elegir como anfitrión a uno que no da abasto
let lobbyFrames = 0;
const countFrame = () => {
  lobbyFrames++;
  requestAnimationFrame(countFrame);
};
requestAnimationFrame(countFrame);
let reportedAt = performance.now();
setInterval(() => {
  const now = performance.now();
  const fps = Math.round((lobbyFrames * 1000) / (now - reportedAt));
  lobbyFrames = 0;
  reportedAt = now;
  // Con la pestaña oculta no se dibuja: eso no dice nada de la potencia del equipo
  roomClient.report({ fps: document.hidden ? 60 : fps, touch: matchMedia('(pointer: coarse)').matches, hidden: document.hidden });
}, 1500);

// Durante la pelea: por dónde viajan los datos y cuánto tardan. Se mide con las órdenes reales del combate
function renderBattlePing() {
  const el = document.getElementById('hudPing');
  const online = state.screen === 'battle' && game.running && game.netRole !== 'offline' && roomClient.room;
  let ms = null;
  let direct = null; // 'direct' | 'relay' | null (por el servidor)
  if (online && game.netRole === 'guest') {
    ms = game.prediction?.ping ?? null;
    direct = roomClient.viaDirect ? roomClient.links.modeOf(roomClient.room.simId) : null;
  } else if (online) {
    const guests = roomClient.room.members.map((m) => m.clientId).filter((id) => id !== roomClient.clientId);
    const up = guests.length > 0 && guests.every((id) => roomClient.links.isUp(id));
    direct = up ? roomClient.links.modeOf(guests[0]) : null;
    if (direct) ms = Math.max(...guests.map((id) => roomClient.links.rtt(id) || 0));
  }
  el.classList.toggle('hidden', !online);
  if (!online) return;
  el.textContent = `${direct === 'direct' ? 'Directa' : direct ? 'Protegida' : 'Servidor'}${ms === null ? '' : ` ${Math.max(1, Math.round(ms))} ms`}`;
  el.classList.toggle('mid', ms > 120 && ms <= 280);
  el.classList.toggle('bad', ms > 280);
}
setInterval(renderBattlePing, 500);

// Texto escrito por otra persona: nunca se interpreta como código de la página
function escapeHtml(text) {
  return String(text ?? '').replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
}

function renderOnlineLobby(room) {
  if (!room) return;
  renderLinkStatus();
  // Mientras esperan en la sala, cada uno va bajando los Pokémon de los demás
  for (const m of room.members) preloadSprites([m.pokeId], m.isShiny);
  modals.raid.classList.add('hidden');
  modals.online.classList.remove('hidden');
  document.getElementById('onlineConnectView').classList.add('hidden');
  document.getElementById('onlineLobbyView').classList.remove('hidden');
  document.getElementById('lblRoomCode').textContent = room.code;

  const isRaid = room.roomMode === 'raid';
  const isFfaRoom = room.roomMode === 'ffa';
  const isHost = roomClient.isHost();
  const teamSizeSel = document.getElementById('selLobbyTeamSize');
  const bossSel = document.getElementById('selLobbyBoss');
  const stageSel = document.getElementById('selLobbyStage');
  const timeSel = document.getElementById('selLobbyTime');

  document.getElementById('lobbyTeamSizeWrap').classList.toggle('hidden', isRaid);
  document.getElementById('lobbyBossWrap').classList.toggle('hidden', !isRaid);
  document.getElementById('btnJoinBlue').classList.toggle('hidden', isRaid || isFfaRoom);
  document.getElementById('btnJoinRed').classList.toggle('hidden', isRaid || isFfaRoom);

  // La misma casilla sirve para el formato por equipos o para la cantidad de luchadores
  const sizes = isFfaRoom ? [[2, '2'], [3, '3'], [4, '4']] : [[1, '1 vs 1'], [2, '2 vs 2'], [3, '3 vs 3']];
  if (teamSizeSel.dataset.ffa !== String(isFfaRoom)) {
    teamSizeSel.dataset.ffa = String(isFfaRoom);
    teamSizeSel.innerHTML = sizes.map(([v, label]) => `<option value="${v}">${label}</option>`).join('');
  }
  document.querySelector('#lobbyTeamSizeWrap span').textContent = isFfaRoom ? 'Luchadores:' : 'Equipos:';
  document.querySelector('.lobby-teams-grid').classList.toggle('single', isFfaRoom);
  document.querySelector('.lobby-team-col.blue h4').textContent = isFfaRoom ? '💥 TODOS CONTRA TODOS' : '🔵 EQUIPO AZUL';
  teamSizeSel.value = String(room.teamSize);
  if (bossSel) bossSel.value = room.bossId || 'rayquaza';
  stageSel.value = room.stageId;
  timeSel.value = String(room.timeLimit || 150);
  teamSizeSel.disabled = !isHost;
  if (bossSel) bossSel.disabled = !isHost;
  stageSel.disabled = !isHost;
  timeSel.disabled = !isHost;

  const startBtn = document.getElementById('btnLobbyStart');
  startBtn.classList.toggle('hidden', !isHost);
  if (isRaid) {
    const count = room.members.length;
    startBtn.disabled = count < 2;
    startBtn.textContent =
      count < 2
        ? '🔒 MÍNIMO 2 JUGADORES PARA INICIAR RUN'
        : `🐉 ¡INICIAR MODO RUN (${count} CAZADORES VS JEFE)!`;
    document.getElementById('lobbyHintMsg').textContent =
      count < 2
        ? '⚠️ No puedes ir a pelearle solo al Jefe Legendario. Comparte el código o link para que entren de 2 a 4 jugadores.'
        : `🔥 Escuadrón listo (${count}/4 jugadores) — Dificultad del Jefe escalada a Nivel ${count} (${count === 2 ? 'Dúo x2.2 HP' : count === 3 ? 'Trío x3.25 HP' : 'Pesadilla x4.35 HP'}).`;
  } else {
    startBtn.disabled = false;
    startBtn.textContent = '⚡ ¡INICIAR COMBATE ONLINE!';
    document.getElementById('lobbyHintMsg').textContent =
      isFfaRoom ? 'Cada uno pelea por su cuenta. Los lugares libres se completan con CPU.' : 'Los espacios vacíos en 2v2 o 3v3 se completan automáticamente con CPU.';
  }

  const myForm = progression.getCurrentForm(state.p1Id);
  document.getElementById('lobbyMyPokeName').textContent = `${myForm.name}${state.p1Shiny ? ' ✨' : ''}`;

  if (isRaid) {
    const huntersEl = document.getElementById('lobbyTeamBlue');
    const hunterItems = [];
    for (let i = 0; i < 4; i++) {
      const m = room.members[i];
      if (m) {
        const pf = getPokemonById(m.pokeId);
        const meTag = m.clientId === roomClient.clientId ? ' (Tú)' : '';
        const hostTag = m.isHost ? ' 👑' : '';
        hunterItems.push(`
          <div class="lobby-slot-item">
            <img src="${getGbaPortraitUrl(pf.id, m.isShiny)}" alt="${pf.name}" />
            <span><strong>${escapeHtml(m.name)}${hostTag}${meTag}</strong> — ${pf.name}${m.isShiny ? ' ✨' : ''}</span>
          </div>
        `);
      } else {
        hunterItems.push(`
          <div class="lobby-slot-item" style="opacity:0.58">
            <span>👤 Espacio libre Cazador ${i + 1}/4</span>
          </div>
        `);
      }
    }
    huntersEl.innerHTML = hunterItems.join('');

    const bossEl = document.getElementById('lobbyTeamRed');
    const bId = room.bossId === 'random' ? 'rayquaza' : room.bossId || 'rayquaza';
    const bf = getPokemonById(bId);
    const pCount = Math.max(2, room.members.length);
    bossEl.innerHTML = `
      <div class="lobby-slot-item" style="border-color:rgba(250,204,21,0.75); padding:10px">
        <img src="${getGbaPortraitUrl(bf.id, true)}" alt="${bf.name}" style="width:44px;height:44px" />
        <div>
          <strong>🐉 JEFE: ${room.bossId === 'random' ? '🎲 Legendario Aleatorio' : bf.name}</strong><br/>
          <span style="color:#fde047;font-size:0.74rem">Escala activa (${pCount}J): Vida x${pCount === 2 ? '2.2' : pCount === 3 ? '3.25' : '4.35'} • Ataque +${pCount === 2 ? '14' : pCount === 3 ? '25' : '36'}%</span>
        </div>
      </div>
    `;
    return;
  }

  const renderTeamList = (teamIdx, containerId) => {
    const el = document.getElementById(containerId);
    const members = isFfaRoom ? room.members : room.members.filter((m) => m.team === teamIdx);
    const items = [];
    for (let i = 0; i < Math.max(room.teamSize, isFfaRoom ? members.length : 0); i++) {
      const m = members[i];
      if (m) {
        const pf = getPokemonById(m.pokeId);
        const meTag = m.clientId === roomClient.clientId ? ' (Tú)' : '';
        const hostTag = m.isHost ? ' 👑' : '';
        items.push(`
          <div class="lobby-slot-item">
            <img src="${getGbaPortraitUrl(pf.id, m.isShiny)}" alt="${pf.name}" />
            <span><strong>${escapeHtml(m.name)}${hostTag}${meTag}</strong> — ${pf.name}${m.isShiny ? ' ✨' : ''}</span>
          </div>
        `);
      } else {
        const key = isFfaRoom ? `f:${i}` : `${teamIdx}:${i}`;
        const m2 = state.onlineMates[key];
        const host = roomClient.isHost();
        items.push(`
          <div class="lobby-slot-item">
            ${host && m2 ? `<img src="${getGbaPortraitUrl(mateForm(m2).id)}" alt="" />` : ''}
            <span>🤖 CPU — ${host ? (m2 ? mateForm(m2).name : 'Al azar') : 'la elige el anfitrión'}</span>
            ${host ? `<button type="button" class="ghost-btn" data-cpu-key="${key}">Elegir</button>` : ''}
            ${host && m2 ? `<button type="button" class="ghost-btn" data-cpu-key="${key}" data-clear="1" title="Volver a azar">✕</button>` : ''}
          </div>
        `);
      }
    }
    el.innerHTML = items.join('');
  };

  renderTeamList(0, 'lobbyTeamBlue');
  if (isFfaRoom) document.getElementById('lobbyTeamRed').innerHTML = '';
  else renderTeamList(1, 'lobbyTeamRed');
}

function resolveRaidBossForm(bossIdChoice) {
  if (!bossIdChoice || bossIdChoice === 'random') {
    return LEGENDARY_BOSSES[Math.floor(Math.random() * LEGENDARY_BOSSES.length)] || getPokemonById('rayquaza');
  }
  return getPokemonById(bossIdChoice);
}

// Lo que cada jugador equipó, listo para armar a su luchador
const memberBuild = (m) => ({
  physicalMove: getMoveById(m.physical),
  specialMove: getMoveById(m.special),
  altUlt: m.altUlt || null,
  altSkin: m.altSkin || null,
});

function buildOnlineLineup(room) {
  if (room.roomMode === 'raid') {
    const hunters = room.members.slice(0, 4);
    const bossForm = resolveRaidBossForm(room.bossId);
    const lineup = hunters.map((m) => ({
      team: 0,
      pokeId: m.pokeId,
      isShiny: m.isShiny,
      altSkin: m.altSkin || null,
      buildConfig: memberBuild(m),
      label: m.name,
      clientId: m.clientId,
      control: m.clientId === room.hostId ? 'local0' : 'remote',
    }));
    lineup.push({
      team: 1,
      pokeId: bossForm.id,
      isShiny: Math.random() < 0.35,
      isBoss: true,
      raidPlayers: Math.max(2, hunters.length),
      label: `JEFE ${bossForm.name.toUpperCase()}`,
      control: 'cpu',
    });
    return lineup;
  }

  const hostForm = getPokemonById(room.members[0]?.pokeId || 'charmander');
  const used = room.members.map((m) => getPokemonById(m.pokeId).lineId);
  for (const m of Object.values(state.onlineMates)) used.push(m.lineId);
  const nextBot = () => {
    const form = pickRivalForm(hostForm.tier - 1 + Math.floor(Math.random() * 3), used);
    used.push(form.lineId);
    return form.id;
  };

  if (room.roomMode === 'ffa') {
    return Array.from({ length: Math.max(room.teamSize, room.members.length) }, (_, i) => {
      const m2 = room.members[i];
      if (m2) {
        return {
          team: i, pokeId: m2.pokeId, isShiny: m2.isShiny, altSkin: m2.altSkin || null, buildConfig: memberBuild(m2),
          label: m2.name, clientId: m2.clientId, control: m2.clientId === room.hostId ? 'local0' : 'remote',
        };
      }
      const chosen = state.onlineMates[`f:${i}`];
      const loadout = chosen && progression.getLoadoutIds(chosen.lineId);
      const skin = chosen && progression.ensureBuildEntry(chosen.lineId).altSkin;
      return {
        team: i,
        pokeId: chosen ? mateForm(chosen).id : nextBot(),
        isShiny: Math.random() < 0.08,
        ...(chosen ? { buildConfig: memberBuild(loadout), altSkin: skin !== 'none' ? skin : null } : {}),
        label: `CPU ${i + 1}`,
        control: 'cpu',
      };
    });
  }

  const lineup = [];
  [0, 1].forEach((teamIdx) => {
    const teamMembers = room.members.filter((m) => m.team === teamIdx);
    for (let i = 0; i < room.teamSize; i++) {
      const m = teamMembers[i];
      if (m) {
        lineup.push({
          team: teamIdx,
          pokeId: m.pokeId,
          isShiny: m.isShiny,
          altSkin: m.altSkin || null,
          buildConfig: memberBuild(m),
          label: m.name,
          clientId: m.clientId,
          control: m.clientId === room.hostId ? 'local0' : 'remote',
        });
      } else {
        const chosen = state.onlineMates[`${teamIdx}:${i}`];
        const loadout = chosen && progression.getLoadoutIds(chosen.lineId);
        const skin = chosen && progression.ensureBuildEntry(chosen.lineId).altSkin;
        lineup.push({
          team: teamIdx,
          pokeId: chosen ? mateForm(chosen).id : nextBot(),
          isShiny: Math.random() < 0.08,
          ...(chosen ? { buildConfig: memberBuild(loadout), altSkin: skin !== 'none' ? skin : null } : {}),
          label: teamIdx === 0 ? `CPU A${i + 1}` : `CPU R${i + 1}`,
          control: 'cpu',
        });
      }
    }
  });
  return lineup;
}

function startOnlineMatchFromRoom(room, rawLineup, settings) {
  const isRaid = room.roomMode === 'raid';
  state.mode = isRaid ? 'raid' : 'online';
  state.isOnlineMatch = true;
  const lineup = rawLineup.map((entry) => ({
    ...entry,
    control: !entry.clientId ? 'cpu' : entry.clientId === room.simId ? 'local0' : 'remote',
    isLocalPlayer: entry.clientId === roomClient.clientId,
  }));

  refreshDockKeyLabels();
  showScreen('battle');

  game.startMatch({
    mode: isRaid ? 'raid' : 'online',
    netRole: roomClient.isSim() ? 'host' : 'guest',
    localClientId: roomClient.clientId,
    ffa: room.roomMode === 'ffa',
    teamSize: isRaid ? Math.max(2, room.members.length) : room.roomMode === 'ffa' ? 1 : room.teamSize,
    stageId: room.stageId,
    difficulty: isRaid ? 'hard' : 'normal',
    roundsToWin: isRaid ? 1 : room.roundsToWin || 2,
    itemsEnabled: room.itemsEnabled !== undefined ? room.itemsEnabled : true,
    timeLimit: room.timeLimit || (isRaid ? 300 : 150),
    combatSettings: settings || progression.getCombatSettings(),
    lineup,
  });
}

function refreshPresetCardsUI() {
  const p = game.input.activePreset;
  document.getElementById('btnPresetArrows').classList.toggle('active', p === 'arrows');
  document.getElementById('btnPresetWasd').classList.toggle('active', p === 'wasd');
  document.getElementById('btnInlineArrows').classList.toggle('active', p === 'arrows');
  document.getElementById('btnInlineWasd').classList.toggle('active', p === 'wasd');
}

function refreshGamepadBadges() {
  const pads = game.input.getConnectedGamepads();
  const topBtn = document.getElementById('btnGamepadTop');
  const modalBanner = document.getElementById('controlsGamepadBanner');
  const welcomeNote = document.getElementById('welcomeGamepadNote');

  if (pads.length > 0) {
    const names = pads.map((p) => p.shortName).join(' • ');
    topBtn.textContent = `🎮 Mando (${pads.length})`;
    topBtn.classList.add('connected');
    modalBanner.textContent = `🎮 Joystick activo (${pads.length}): ${names} — Haz clic en cualquier botón morado [🎮] para mapearlo.`;
    modalBanner.classList.add('connected');
    welcomeNote.innerHTML = `🎮 <strong>Mando detectado (${names}):</strong> Listo para jugar o mapear.`;
  } else {
    topBtn.textContent = '🎮 Mando';
    topBtn.classList.remove('connected');
    modalBanner.textContent =
      '🎮 Conecta un Joystick USB/Bluetooth y pulsa un botón para detectarlo. Mapea botones, gatillos, cruceta o sticks.';
    modalBanner.classList.remove('connected');
    welcomeNote.innerHTML =
      '🎮 Compatible con PC, Celular táctil y cualquier Joystick USB/Bluetooth.';
  }

  refreshDockKeyLabels();
}

function refreshDockKeyLabels() {
  const c1 = game.input.controls.p1;
  const g1 = game.input.gpControls.p1;
  const hasGp = game.input.getConnectedGamepads().length > 0;

  document.getElementById('dockMoveKeys').textContent = hasGp
    ? '🎮 Stick'
    : [c1.left, c1.up, c1.down, c1.right].map(formatKeyCode).join(' ');
  // Con mando conectado se muestran sus botones; las dos cosas juntas no entran en una barra discreta
  const docks = {
    dockPhysKey: 'physical', dockSpecKey: 'special', dockGrabKey: 'grab', dockGuardKey: 'guard',
    dockSigKey: 'signature', dockTransKey: 'transform', dockUltKey: 'ultimate',
  };
  for (const [id, action] of Object.entries(docks)) {
    document.getElementById(id).textContent = hasGp ? formatGamepadBinding(g1[action]) : formatKeyCode(c1[action]);
  }
}

function launchBattle() {
  ensureValidUnlockedSelections();
  if (state.mode !== 'spectate') setPref('fighter', state.p1Id);
  if (roomClient.room) {
    // Volver al lobby con el Pokémon seleccionado
    roomClient.updateFighter({
      pokeId: progression.getCurrentForm(state.p1Id).id,
      isShiny: state.p1Shiny,
    });
    showScreen('title');
    modals.online.classList.remove('hidden');
    return;
  }

  state.isOnlineMatch = false;
  refreshDockKeyLabels();
  showScreen('battle');

  const p1Form =
    state.p1ExactFormOverride && getLineById(state.p1ExactFormOverride.id).lineId === state.p1Id
      ? state.p1ExactFormOverride
      : progression.getCurrentForm(state.p1Id);
  let p2Form;
  if (humanP2()) {
    p2Form = humanP2Form();
  } else if (state.p2FormOverride && getLineById(state.p2FormOverride.id).lineId === state.p2Id) {
    p2Form = state.p2FormOverride;
  } else {
    p2Form = getFormForTier(state.p2Id, p1Form.tier);
  }

  const combatSettings = progression.getCombatSettings();
  const p1Build = progression.getFighterBuildConfig(state.p1Id, { forCpu: state.mode === 'spectate' && !equipsInSpectate(state.p1Id) });
  const p2Build = progression.getFighterBuildConfig(p2Form.id, {
    forCpu: !humanP2() && !equipsInSpectate(p2Form.id),
    side: 2,
  });

  if (isFfaSetup()) {
    const total = ffaCount();
    const humans = ffaHumans();
    const used = [p1Form.lineId, p2Form.lineId, ...state.ffaPicks.filter(Boolean).map((p) => p.lineId)];
    const entries = [
      { pokeId: p1Form.id, isShiny: p1Build.isShiny, buildConfig: p1Build },
      { pokeId: p2Form.id, isShiny: p2Build.isShiny, buildConfig: p2Build },
      ...[0, 1].map((i) => {
        const chosen = mateEntry(state.ffaPicks[i]);
        if (chosen) return chosen;
        const form = pickRivalForm(p1Form.tier - 1 + Math.floor(Math.random() * 3), used);
        used.push(form.lineId);
        return { pokeId: form.id, isShiny: Math.random() < 0.08 };
      }),
    ].slice(0, total);
    game.startMatch({
      mode: state.mode, // mirando ('spectate') no hay premios
      ffa: true,
      seats: localSeats(),
      teamSize: 1,
      combatSettings,
      stageId: state.stageId,
      difficulty: document.getElementById('selDifficulty').value,
      roundsToWin: Number(document.getElementById('selRounds').value),
      itemsEnabled: document.getElementById('selItems').value === 'true',
      timeLimit: Number(document.getElementById('selTime').value),
      lineup: entries.map((entry, i) => ({
        ...entry,
        team: i,
        label: i < humans ? `J${i + 1}` : `CPU ${i + 1}`,
        control: i < humans ? `local${i}` : 'cpu',
        isLocalPlayer: i === 0 && humans > 0,
      })),
    });
    return;
  }

  if (state.mode === 'spectate' && state.spectateKind === 'run') {
    // Run para mirar: cuatro CPU contra el jefe; las dos que faltan salen al azar
    const bossForm = resolveRaidBossForm(state.raidBossId);
    const extras = pickCupRivals([state.p1Id, state.p2Id], p1Form.tier, 2);
    const squad = [
      { pokeId: p1Form.id, isShiny: p1Build.isShiny, buildConfig: p1Build },
      { pokeId: p2Form.id, isShiny: p2Build.isShiny, buildConfig: p2Build },
      ...extras,
    ];
    game.startMatch({
      mode: 'raid',
      teamSize: squad.length,
      combatSettings,
      stageId: state.stageId,
      difficulty: 'hard',
      roundsToWin: 1,
      itemsEnabled: document.getElementById('selItems').value === 'true',
      timeLimit: 300,
      lineup: [
        ...squad.map((f, i) => ({ team: 0, ...f, label: `CPU ${i + 1}`, control: 'cpu', isLocalPlayer: false })),
        {
          team: 1,
          pokeId: bossForm.id,
          isShiny: Math.random() < 0.35,
          isBoss: true,
          raidPlayers: squad.length,
          label: `JEFE ${bossForm.name.toUpperCase()}`,
          control: 'cpu',
          isLocalPlayer: false,
        },
      ],
    });
    return;
  }

  if (state.mode === 'raid_local') {
    // Modo Run Cooperativo Local: 2 Jugadores (J1 + J2 en Equipo 0) vs Jefe Legendario (Equipo 1, escalado Dúo)
    const bossForm = resolveRaidBossForm(state.raidBossId);
    const raidLineup = [
      {
        team: 0,
        pokeId: p1Form.id,
        isShiny: p1Build.isShiny,
        buildConfig: p1Build,
        label: 'J1',
        control: 'local0',
        isLocalPlayer: true,
      },
      {
        team: 0,
        pokeId: p2Form.id,
        isShiny: p2Build.isShiny,
        buildConfig: p2Build,
        label: 'J2',
        control: 'local1',
        isLocalPlayer: false,
      },
      {
        team: 1,
        pokeId: bossForm.id,
        isShiny: Math.random() < 0.35,
        isBoss: true,
        raidPlayers: 2,
        label: `JEFE ${bossForm.name.toUpperCase()}`,
        control: 'cpu',
        isLocalPlayer: false,
      },
    ];
    game.startMatch({
      mode: 'raid',
      teamSize: 2,
      combatSettings,
      stageId: state.stageId,
      difficulty: 'hard',
      roundsToWin: 1,
      itemsEnabled: document.getElementById('selItems').value === 'true',
      timeLimit: 300,
      lineup: raidLineup,
    });
    return;
  }

  const watchArcade = state.mode === 'spectate' && state.spectateKind === 'arcade';
  game.startMatch({
    mode: watchArcade ? 'arcade' : state.mode,
    spectate: watchArcade,
    teamSize: state.mode === 'arcade' || watchArcade ? 1 : Number(document.getElementById('selTeamSize').value) || 1,
    mates: state.mates.map((team) => team.map(mateEntry)),
    humans: teamHumans(),
    seats: localSeats(),
    p1Id: p1Form.id,
    p2Id: p2Form.id,
    p1Shiny: p1Build.isShiny,
    p2Shiny: p2Build.isShiny,
    p1Build,
    p2Build,
    customP2Picked: !state.cpuRandomRival,
    combatSettings,
    stageId: state.stageId,
    difficulty: document.getElementById('selDifficulty').value,
    roundsToWin: Number(document.getElementById('selRounds').value),
    itemsEnabled: document.getElementById('selItems').value === 'true',
    timeLimit: state.mode === 'training' ? 999 : Number(document.getElementById('selTime').value),
    trainingLevel: document.getElementById('selTraining').value,
  });
}

// ============================================================================
// MODO CUP: TORNEO POR CRUCES
// ============================================================================
// Rivales de nivel parejo al del jugador, sin repetir línea evolutiva
function pickCupRivals(usedLineIds, tier, count) {
  const used = [...usedLineIds];
  return Array.from({ length: count }, () => {
    const form = pickRivalForm(tier - 1 + Math.floor(Math.random() * 3), used);
    used.push(form.lineId);
    return { pokeId: form.id, isShiny: Math.random() < 0.08, build: null };
  });
}

function startCup() {
  ensureValidUnlockedSelections();
  const playing = state.mode === 'cup';
  if (playing) setPref('fighter', state.p1Id);
  const own = state.p1ExactFormOverride;
  const p1Form = own && getLineById(own.id).lineId === state.p1Id ? own : progression.getCurrentForm(state.p1Id);
  const p1Build = progression.getFighterBuildConfig(state.p1Id, { forCpu: !playing });
  const rival = state.p2FormOverride;
  const p2Form = rival && getLineById(rival.id).lineId === state.p2Id
    ? rival
    : getFormForTier(state.p2Id, p1Form.tier);
  const cup = createCup(
    [
      { pokeId: p1Form.id, isShiny: p1Build.isShiny, build: p1Build, isPlayer: playing },
      { pokeId: p2Form.id, isShiny: false, build: null },
      ...pickCupRivals([state.p1Id, state.p2Id], p1Form.tier, CUP_SIZE - 2),
    ],
    STAGES.map((s) => s.id)
  );
  game.stop();
  showScreen('cup');
  state.cup = cup;
  renderCup();
}

const cupRoundsToWin = () => Number(document.getElementById('selRounds').value) || 2;

function renderCup() {
  const { cup } = state;
  const next = nextMatch(cup);
  const champion = cupChampion(cup);
  const row = (entrant, match, side) => {
    const el = document.createElement('div');
    el.className = 'cup-row';
    if (!entrant) {
      el.classList.add('empty');
      el.textContent = 'Por definir';
      return el;
    }
    if (match.winner !== null) el.classList.add(match.winner === side ? 'won' : 'lost');
    if (entrant.isPlayer) el.classList.add('mine');
    const img = document.createElement('img');
    img.alt = '';
    img.src = getGbaPortraitUrl(entrant.pokeId, entrant.isShiny);
    const name = document.createElement('span');
    name.textContent = getPokemonById(entrant.pokeId).name;
    const score = document.createElement('strong');
    score.textContent = match.winner === null ? '' : String(match.wins[side]);
    el.append(img, name, score);
    return el;
  };
  const board = document.getElementById('cupBoard');
  board.textContent = '';
  // Media copa a cada lado y la final en el centro
  const columns = [
    [cup.rounds[0].slice(0, 2), 0],
    [cup.rounds[1].slice(0, 1), 1],
    [cup.rounds[2], 2],
    [cup.rounds[1].slice(1), 1],
    [cup.rounds[0].slice(2), 0],
  ];
  for (const [matches, round] of columns) {
    const col = document.createElement('div');
    col.className = `cup-col round-${round}`;
    const title = document.createElement('h3');
    title.textContent = CUP_ROUNDS[round];
    col.append(title);
    for (const m of matches) {
      const box = document.createElement('div');
      box.className = 'cup-match';
      box.classList.toggle('next', m === next);
      box.append(row(m.a, m, 0), row(m.b, m, 1));
      col.append(box);
    }
    board.append(col);
  }

  const status = document.getElementById('cupStatus');
  const fightBtn = document.getElementById('btnCupFight');
  const skipBtn = document.getElementById('btnCupSkip');
  const names = next && [next.a, next.b].map((e) => getPokemonById(e.pokeId).name);
  skipBtn.classList.toggle('hidden', Boolean(cup.player) || !next);
  if (champion) {
    const champName = getPokemonById(champion.pokeId).name;
    status.textContent = champion.isPlayer ? `🏆 ¡${champName} y tú ganaron la copa!` : `🏆 ${champName} es el campeón de la copa`;
    if (cup.player && isPlayerOut(cup)) status.textContent += '. Esta vez quedaste afuera.';
    fightBtn.textContent = 'Jugar otra copa';
    if (!cup.player) fightBtn.textContent = 'Mirar otra copa';
  } else {
    status.textContent = `${CUP_ROUNDS[roundOf(cup, next)]}: ${names[0]} contra ${names[1]} en ${STAGES.find((s) => s.id === stageOf(cup, next)).name}`;
    fightBtn.textContent = cup.player ? '¡A pelear!' : 'Ver este combate';
  }
}

function playCupMatch() {
  const { cup } = state;
  const match = nextMatch(cup);
  if (!match) {
    startCup();
    return;
  }
  const round = roundOf(cup, match);
  // El jugador pelea siempre del lado azul, esté donde esté en el cuadro
  const swap = match.b === cup.player && Boolean(cup.player);
  cup.current = { match, swap };
  state.isOnlineMatch = false;
  refreshDockKeyLabels();
  showScreen('battle');
  const toEntry = (e, team) => ({
    team,
    pokeId: e.pokeId,
    isShiny: e.isShiny,
    buildConfig: e.build,
    label: e.isPlayer ? 'J1' : cup.player ? 'CPU' : `CPU ${team ? 'R' : 'A'}1`,
    control: e.isPlayer ? 'local0' : 'cpu',
    isLocalPlayer: Boolean(e.isPlayer),
  });
  game.startMatch({
    mode: state.mode,
    teamSize: 1,
    combatSettings: progression.getCombatSettings(),
    stageId: stageOf(cup, match),
    difficulty: difficultyOf(round, document.getElementById('selDifficulty').value),
    roundsToWin: cupRoundsToWin(),
    itemsEnabled: document.getElementById('selItems').value === 'true',
    timeLimit: Number(document.getElementById('selTime').value),
    lineup: [toEntry(swap ? match.b : match.a, 0), toEntry(swap ? match.a : match.b, 1)],
  });
}

function finishCupMatch(result) {
  const { cup } = state;
  const { match, swap } = cup.current;
  cup.current = null;
  const round = roundOf(cup, match);
  recordResult(cup, match, swap ? 1 - result.winnerTeam : result.winnerTeam, swap ? [...result.wins].reverse() : result.wins);
  resolveOthers(cup, cupRoundsToWin());
  result.cupRound = round;
  result.isCupChampion = round === CUP_ROUNDS.length - 1 && (!cup.player || result.localWon);
  result.coinsBonus = CUP_COINS[round];
}

let lastPortraitKeyP1 = '';
let lastPortraitKeyP2 = '';

function updateBattleHud(snap) {
  if (!snap) return;
  renderDuelHud(snap.duels);
  document.querySelector('.battle-hud').classList.toggle('ffa', Boolean(snap.ffa));
  if (snap.ffa) renderFfaHud(snap);

  document.getElementById('hudTimer').textContent = snap.timeLeft;
  document.getElementById('hudRoundTag').textContent = `RONDA ${snap.roundNumber}`;

  const hasGp = game.input.getConnectedGamepads().length > 0;
  const ultKeyP1 = hasGp
    ? `${formatKeyCode(game.input.controls.p1.ultimate)} / ${formatGamepadBinding(game.input.gpControls.p1.ultimate)}`
    : formatKeyCode(game.input.controls.p1.ultimate);
  const ultKeyP2 = formatKeyCode(game.input.controls.p2.ultimate);

  const lead0 = snap.team0.find((f) => !f.isFainted) || snap.team0[0];
  const lead1 = snap.team1.find((f) => !f.isFainted) || snap.team1[0];

  if (snap.ffa) {
    for (const id of ['comboBadgeP1', 'comboBadgeP2', 'teamStripP1', 'teamStripP2']) document.getElementById(id)?.classList.add('hidden');
  } else {
    updateSingleFighterHud('P1', lead0, snap.wins[0], snap.roundsToWin, ultKeyP1);
    updateSingleFighterHud('P2', lead1, snap.wins[1], snap.roundsToWin, snap.mode === 'pvp' ? ultKeyP2 : '');
    renderTeamMiniStrip('teamStripP1', snap.team0);
    renderTeamMiniStrip('teamStripP2', snap.team1);
  }

  const localF = snap.local || lead0;
  // La barra de ataques no cambia de tamaño: los nombres quedan fijos y los segundos van en su propio lugar
  document.getElementById('skillsDock').classList.toggle('hidden', !localF.isLocalPlayer);
  const moveDockSpan = document.querySelector('#dockMoveKeys')?.nextElementSibling;
  if (moveDockSpan) {
    moveDockSpan.textContent = 'Mover';
  }
  document.getElementById('lblPhys').textContent = localF.physName;
  document.getElementById('lblSpec').textContent = localF.spName;
  document.getElementById('cdSpec').textContent = localF.spCd > 0 ? Math.ceil(localF.spCd) : '';
  document.getElementById('chipSp').classList.toggle('cooldown', localF.spCd > 0);

  const chipSig = document.getElementById('chipSig');
  const lblSig = document.getElementById('lblSig');
  if (chipSig && lblSig) {
    const onSigCd = (localF.sigCd || 0) > 0;
    chipSig.classList.toggle('cooldown', onSigCd);
    lblSig.textContent = localF.sigName;
    document.getElementById('cdSig').textContent = onSigCd ? Math.ceil(localF.sigCd) : '';
  }

  const touchBtnSig = document.getElementById('touchBtnSig');
  const lblTouchSig = document.getElementById('lblTouchSig');
  if (touchBtnSig && lblTouchSig) {
    const onSigCd = (localF.sigCd || 0) > 0;
    touchBtnSig.classList.toggle('cooldown', onSigCd);
    lblTouchSig.textContent = onSigCd ? `${Math.ceil(localF.sigCd)}s` : 'Hab.';
  }

  const chipTrans = document.getElementById('chipTrans');
  const lblTrans = document.getElementById('lblTrans');
  if (chipTrans && lblTrans) {
    chipTrans.classList.toggle('off', !localF.transformReady);
    lblTrans.textContent = localF.transformReady ? localF.transformBadge.replace(/^[^\s]+\s*/, '') || 'Mega' : 'Transformar';
  }

  const touchBtnTrans = document.getElementById('touchBtnTrans');
  const lblTouchTrans = document.getElementById('lblTouchTrans');
  if (touchBtnTrans && lblTouchTrans) {
    touchBtnTrans.classList.toggle('hidden', !localF.transformReady);
    if (localF.transformReady) {
      lblTouchTrans.textContent = localF.transformBadge.replace(/^[^\s]+\s*/, '') || 'MEGA';
    }
  }

  const ultChip = document.getElementById('chipUlt');
  ultChip.classList.toggle('ready', localF.ultReady);
  ultChip.classList.toggle('off', !localF.ultReady);
  document.getElementById('lblUlt').textContent = localF.ultReady ? localF.ultName : 'Ultimate';
}

// Todos contra todos: una tarjeta por luchador, dos a cada lado del reloj
function renderFfaHud(snap) {
  for (const [side, list] of [['ffaHudL', snap.all.filter((_, i) => i % 2 === 0)], ['ffaHudR', snap.all.filter((_, i) => i % 2 === 1)]]) {
    const wrap = document.getElementById(side);
    const key = list.map((f) => `${f.label}|${f.activeSpriteId}|${f.isShiny}`).join() + snap.roundsToWin;
    if (wrap.dataset.key !== key) {
      wrap.dataset.key = key;
      wrap.innerHTML = list
        .map((f) => `<div class="ffa-card t${f.team}">
          <img alt="" />
          <div class="ffa-info">
            <div class="ffa-head"><b>${escapeHtml(f.label)}</b><span>${escapeHtml(f.name)}${f.isShiny ? ' ✨' : ''}</span><i>${'<u></u>'.repeat(snap.roundsToWin)}</i></div>
            <div class="ffa-hp"><div></div></div>
            <div class="ffa-ult"><div></div></div>
          </div>
        </div>`)
        .join('');
      [...wrap.querySelectorAll('img')].forEach((img, i) =>
        setPortrait(img, getGbaPortraitUrl(list[i].activeSpriteId || list[i].id, list[i].isShiny), list[i].visualFilter)
      );
    }
    [...wrap.children].forEach((card, i) => {
      const f = list[i];
      card.classList.toggle('out', f.isFainted || f.hp <= 0);
      card.classList.toggle('ult-ready', f.ultReady);
      card.querySelector('.ffa-hp div').style.width = `${Math.max(0, (f.hp / f.maxHp) * 100)}%`;
      card.querySelector('.ffa-ult div').style.width = `${Math.min(100, Math.max(0, f.ultCharge))}%`;
      card.querySelectorAll('u').forEach((dot, n) => dot.classList.toggle('won', n < snap.wins[f.team]));
    });
  }
}

// Marcador del duelo de poderes: quién va ganando y qué botón tiene que pulsar cada persona de este equipo
function duelKey(side) {
  const mine = side.control.startsWith('local') && !state.isOnlineMatch
    ? Number(side.control.slice(5))
    : state.isOnlineMatch && side.clientId && side.clientId === roomClient.clientId ? 0
    : state.isOnlineMatch && side.control === 'local0' && roomClient.isHost() ? 0
    : -1;
  if (mine < 0) return '';
  const who = mine === 1 ? 'p2' : 'p1';
  const pad = game.input.resolvePlayerGamepad(mine) ? formatGamepadBinding(game.input.gpControls[who][side.button]) : '';
  const key = mine < 2 ? formatKeyCode(game.input.controls[who][side.button]) : '';
  return [key, pad && `🎮 ${pad}`].filter(Boolean);
}

function renderDuelHud(duels = []) {
  let box = document.getElementById('duelHud');
  if (!box) {
    if (!duels.length) return;
    box = document.createElement('div');
    box.id = 'duelHud';
    document.getElementById('screenBattle').appendChild(box);
  }
  box.classList.toggle('hidden', !duels.length);
  if (!duels.length) return;
  box.innerHTML = duels
    .map(({ t, sides }) => {
      // El equipo azul (J1) siempre a la izquierda, como en las barras de vida
      const [a, b] = [...sides].sort((x, y) => x.team - y.team);
      const share = ((a.presses + 1) / (a.presses + b.presses + 2)) * 100;
      const prompts = sides.map((s) => ({ s, keys: duelKey(s) })).filter((x) => x.keys.length);
      // El cartel se redibuja en cada cuadro: el retraso negativo hace que la animación siga de largo
      const beat = `animation-delay:-${(3 - t).toFixed(3)}s`;
      return `<div class="duel">
        ${prompts
          .map((x) => `<div class="duel-call t${x.s.team % 4}" style="${beat}">¡PRESIONÁ ${x.keys.map((k) => `<kbd>${escapeHtml(k)}</kbd>`).join(' ')}!</div>`)
          .join('')}
        <div class="duel-fight">
          <span class="duel-side t${a.team % 4}">${escapeHtml(a.label)} <em>${a.presses}</em></span>
          <div class="duel-bar t${b.team % 4}"><div class="t${a.team % 4}" style="width:${share}%"></div></div>
          <span class="duel-side t${b.team % 4}"><em>${b.presses}</em> ${escapeHtml(b.label)}</span>
        </div>
        <div class="duel-time"><div style="width:${Math.min(100, (t / 3) * 100)}%"></div></div>
      </div>`;
    })
    .join('');
}

function renderTeamMiniStrip(elId, teamList) {
  const el = document.getElementById(elId);
  if (!el) return;
  if (!teamList || teamList.length <= 1) {
    el.classList.add('hidden');
    return;
  }
  el.classList.remove('hidden');
  el.innerHTML = teamList
    .map((f) => {
      const pct = Math.max(0, Math.round((f.hp / f.maxHp) * 100));
      // Cada persona ve en su ficha cuánto le falta para la ultimate y si ya puede transformarse
      const human = /^J\d/.test(f.label || '') ? f.label : '';
      const ult = f.ultUsed ? 0 : Math.min(100, Math.round(f.ultCharge || 0));
      return `
        <div class="team-mini-chip ${f.isFainted ? 'fainted' : ''}">
          <span>${human ? `<b>${human}</b> ` : f.isLocalPlayer ? '★' : ''}${escapeHtml(f.name)}${human && f.transformReady ? ' 🧬' : ''}</span>
          <div class="team-mini-bars">
            <div class="team-mini-bar"><div style="width:${pct}%"></div></div>
            ${human ? `<div class="team-mini-bar ult ${f.ultReady && ult >= 100 ? 'ready' : ''}"><div style="width:${ult}%"></div></div>` : ''}
          </div>
        </div>
      `;
    })
    .join('');
}

// Retrato con reintentos: un corte de red no lo deja roto el resto del combate
function setPortrait(img, url, filter) {
  let tries = 0;
  img.style.visibility = 'hidden';
  img.onload = () => {
    img.style.visibility = 'visible';
  };
  img.onerror = () => {
    if (tries++ < 6) {
      setTimeout(() => {
        if (img.dataset.want === url) img.src = url;
      }, 500 * tries);
    }
  };
  img.dataset.want = url;
  img.src = url;
  img.style.filter = filter && filter !== 'none' ? filter : 'none';
}

function updateSingleFighterHud(suffix, fSnap, winsCount, roundsToWin, keyHint) {
  if (!fSnap) return;
  document.getElementById(`hudName${suffix}`).textContent = `${fSnap.name}${fSnap.isShiny ? ' ✨' : ''}`;
  document.getElementById(`hudHpNum${suffix}`).textContent = `${fSnap.hp} / ${fSnap.maxHp}`;

  const pKey = `${fSnap.activeSpriteId || fSnap.id}_${Boolean(fSnap.isShiny)}_${fSnap.visualFilter || 'none'}`;
  if (suffix === 'P1' && lastPortraitKeyP1 !== pKey) {
    lastPortraitKeyP1 = pKey;
    setPortrait(document.getElementById('hudPortraitImgP1'), getGbaPortraitUrl(fSnap.activeSpriteId || fSnap.id, fSnap.isShiny), fSnap.visualFilter);
  } else if (suffix === 'P2' && lastPortraitKeyP2 !== pKey) {
    lastPortraitKeyP2 = pKey;
    setPortrait(document.getElementById('hudPortraitImgP2'), getGbaPortraitUrl(fSnap.activeSpriteId || fSnap.id, fSnap.isShiny), fSnap.visualFilter);
  }

  const passiveEl = document.getElementById(`hudPassive${suffix}`);
  if (fSnap.passiveActive && fSnap.passiveBadge) {
    passiveEl.textContent = fSnap.inBattleEvolved ? `🧬 +1 • ${fSnap.passiveBadge}` : fSnap.passiveBadge;
    passiveEl.classList.remove('hidden');
  } else if (fSnap.inBattleEvolved) {
    passiveEl.textContent = '🧬 EVOLUCIONADO (+1)';
    passiveEl.classList.remove('hidden');
  } else if (fSnap.canBattleEvolve) {
    passiveEl.textContent = `🧬 EVO ${Math.min(99, Math.floor(fSnap.battleEvoCharge || 0))}%`;
    passiveEl.classList.remove('hidden');
  } else {
    passiveEl.classList.add('hidden');
  }

  const hpPct = Math.max(0, (fSnap.hp / fSnap.maxHp) * 100);
  const trailPct = Math.max(hpPct, (fSnap.displayHp / fSnap.maxHp) * 100);

  const fillEl = document.getElementById(`hudHpFill${suffix}`);
  fillEl.style.width = `${hpPct}%`;
  fillEl.classList.toggle('warn', hpPct <= 50 && hpPct > 25);
  fillEl.classList.toggle('danger', hpPct <= 25);

  document.getElementById(`hudHpTrail${suffix}`).style.width = `${trailPct}%`;

  const winsWrap = document.getElementById(`hudWins${suffix}`);
  if (winsWrap.childElementCount !== roundsToWin) {
    winsWrap.innerHTML = '';
    for (let i = 0; i < roundsToWin; i++) {
      const dot = document.createElement('span');
      dot.className = 'round-dot';
      winsWrap.appendChild(dot);
    }
  }
  Array.from(winsWrap.children).forEach((dot, idx) => {
    dot.classList.toggle('won', idx < winsCount);
  });

  const ultFill = document.getElementById(`hudUltFill${suffix}`);
  const ultTxt = document.getElementById(`hudUltText${suffix}`);
  const portraitBox = document.getElementById(`hudPortraitBox${suffix}`);

  ultFill.style.width = `${Math.min(100, Math.max(0, fSnap.ultCharge))}%`;
  ultFill.classList.toggle('ready', fSnap.ultReady);
  ultTxt.classList.toggle('ready', fSnap.ultReady);
  portraitBox.classList.toggle('ult-glow', fSnap.ultReady);

  if (fSnap.zMovesEnabled === false) {
    ultTxt.textContent = 'MOV. Z DESACTIVADO';
  } else if (fSnap.ultReady) {
    ultTxt.textContent = keyHint ? `⚡ ¡LISTA! [${keyHint}]` : '⚡ ¡ULTIMATE LISTA!';
  } else if (fSnap.ultUsed) {
    ultTxt.textContent = 'ULTIMATE USADA';
  } else {
    ultTxt.textContent = `ULTIMATE ${Math.floor(fSnap.ultCharge)}%`;
  }

  const comboEl = document.getElementById(`comboBadge${suffix}`);
  if (fSnap.combo >= 2) {
    const tier =
      fSnap.combo >= 15
        ? ' • LEYENDA'
        : fSnap.combo >= 10
          ? ' • IMPARABLE'
          : fSnap.combo >= 6
            ? ' • BRUTAL'
            : '';
    comboEl.textContent = `${fSnap.combo} HITS${tier}`;
    comboEl.classList.remove('hidden');
  } else {
    comboEl.classList.add('hidden');
  }
}

function renderControlsRemapUI() {
  refreshPresetCardsUI();
  refreshGamepadBadges();

  ['p1', 'p2'].forEach((playerKey) => {
    const container = document.getElementById(playerKey === 'p1' ? 'remapListP1' : 'remapListP2');
    container.innerHTML = '';
    const cfg = game.input.controls[playerKey];
    const gpCfg = game.input.gpControls[playerKey];

    for (const item of ACTION_LABELS) {
      const row = document.createElement('div');
      row.className = 'remap-row';

      const lbl = document.createElement('span');
      lbl.className = 'remap-row-label';
      lbl.textContent = item.label;
      lbl.title = item.label;

      const pair = document.createElement('div');
      pair.className = 'remap-btns-pair';

      const kbBtn = document.createElement('button');
      kbBtn.type = 'button';
      kbBtn.className = 'remap-key-btn';
      kbBtn.textContent = formatKeyCode(cfg[item.action]);
      kbBtn.addEventListener('click', () => startListeningForKey(playerKey, item.action, kbBtn));

      const gpBtn = document.createElement('button');
      gpBtn.type = 'button';
      gpBtn.className = 'remap-key-btn gp-btn';
      gpBtn.textContent = `🎮 ${formatGamepadBinding(gpCfg[item.action])}`;
      gpBtn.addEventListener('click', () => startListeningForGamepad(playerKey, item.action, gpBtn));

      pair.appendChild(kbBtn);
      pair.appendChild(gpBtn);

      row.appendChild(lbl);
      row.appendChild(pair);
      container.appendChild(row);
    }
  });
}

function startListeningForKey(playerKey, action, btnEl) {
  cancelWaitingRemap();
  state.waitingRemap = { device: 'keyboard', playerKey, action, btnEl };
  game.input.isListeningForRemap = true;
  btnEl.classList.add('waiting');
  btnEl.textContent = 'Pulsa tecla...';

  const statusEl = document.getElementById('remapStatusText');
  statusEl.textContent = '⌨️ Presiona la nueva tecla que deseas asignar (o ESC para cancelar)...';
  statusEl.classList.add('listening');
}

function startListeningForGamepad(playerKey, action, btnEl) {
  cancelWaitingRemap();
  state.waitingRemap = { device: 'gamepad', playerKey, action, btnEl };
  btnEl.classList.add('waiting');
  btnEl.textContent = '🎮 Pulsa...';

  const statusEl = document.getElementById('remapStatusText');
  statusEl.textContent =
    '🎮 Pulsa cualquier botón, gatillo, cruceta o mueve un stick en tu Joystick para asignarlo (ESC para cancelar)...';
  statusEl.classList.add('listening');

  game.input.startGamepadRemap(playerKey, (newBinding) => {
    game.input.setGamepadBinding(playerKey, action, newBinding);
    state.waitingRemap = null;
    statusEl.classList.remove('listening');
    statusEl.innerHTML =
      'Haz clic en una casilla de <strong>⌨️ Teclado</strong> o <strong>🎮 Joystick</strong> para reasignar esa acción. (Doble toque ← o → hace Dash).';
    renderControlsRemapUI();
    refreshDockKeyLabels();
    if (state.screen === 'select') refreshSelectionUI();
  });
}

function cancelWaitingRemap() {
  if (!state.waitingRemap) {
    game.input.cancelGamepadRemap();
    return;
  }
  state.waitingRemap = null;
  game.input.cancelGamepadRemap();
  const statusEl = document.getElementById('remapStatusText');
  statusEl.innerHTML =
    'Haz clic en una casilla de <strong>⌨️ Teclado</strong> o <strong>🎮 Joystick</strong> para reasignar esa acción. (Doble toque ← o → hace Dash).';
  statusEl.classList.remove('listening');
  renderControlsRemapUI();
}

window.addEventListener(
  'keydown',
  (e) => {
    if (!state.waitingRemap) return;

    if (e.code === 'Escape') {
      e.preventDefault();
      e.stopPropagation();
      cancelWaitingRemap();
      return;
    }

    if (state.waitingRemap.device !== 'keyboard') return;

    e.preventDefault();
    e.stopPropagation();

    const { playerKey, action } = state.waitingRemap;
    game.input.setBinding(playerKey, action, e.code);
    cancelWaitingRemap();
    refreshDockKeyLabels();
    if (state.screen === 'select') refreshSelectionUI();
  },
  true
);

function openControlsModal() {
  if (state.screen === 'battle' && !game.paused) {
    game.togglePause();
  }
  renderControlsRemapUI();
  modals.controls.classList.remove('hidden');
}

function closeControlsModal() {
  cancelWaitingRemap();
  modals.controls.classList.add('hidden');
  if (state.screen === 'battle' && game.paused && modals.pause.classList.contains('hidden')) {
    game.togglePause();
  }
}

function applyPreset(presetName) {
  game.input.applyPresetP1(presetName);
  refreshPresetCardsUI();
  refreshDockKeyLabels();
  renderControlsRemapUI();
  if (state.screen === 'select') refreshSelectionUI();
}

function bindTouchControls() {
  const buttons = document.querySelectorAll('#touchControls [data-touch]');
  buttons.forEach((btn) => {
    const action = btn.dataset.touch;
    const press = (e) => {
      e.preventDefault();
      btn.classList.add('pressed');
      game.input.setTouchAction(action, true);
    };
    const release = (e) => {
      e.preventDefault();
      btn.classList.remove('pressed');
      game.input.setTouchAction(action, false);
    };
    btn.addEventListener('pointerdown', press);
    btn.addEventListener('pointerup', release);
    btn.addEventListener('pointercancel', release);
    btn.addEventListener('pointerleave', release);
  });
}

// ============================================================================
// TERMINAL ROTOM (CÓDIGO ESTRICTO "FASO"), TIENDA ARCADE Y MODO RUN
// ============================================================================
function openRotomModal() {
  const inp = document.getElementById('inpRotomCode');
  const msg = document.getElementById('rotomFeedbackMsg');
  const panel = document.getElementById('rotomHackPanel');
  inp.value = '';
  if (progression.isRotomHackUnlocked()) {
    msg.textContent = '⚡ Código FASO activo: monedas infinitas, todas las MT, skins y Shiny.';
    msg.classList.add('ok');
    panel.classList.remove('hidden');
    renderRotomHackGrid();
  } else {
    msg.textContent = '';
    msg.classList.remove('ok');
    panel.classList.add('hidden');
  }
  modals.rotom.classList.remove('hidden');
  setTimeout(() => inp.focus(), 40);
}

function submitRotomTerminalCode() {
  const rawVal = document.getElementById('inpRotomCode').value;
  const msg = document.getElementById('rotomFeedbackMsg');
  const panel = document.getElementById('rotomHackPanel');

  // Validación literal y exacta: "FASO" o el código de un personaje secreto
  if (EXCLUSIVE_LINES.some((l) => l.code === rawVal)) {
    msg.classList.add('ok');
    msg.textContent = progression.submitRotomCode(rawVal).message;
    buildRosterGrid();
    refreshSelectionUI();
    return;
  }
  if (rawVal !== 'FASO') {
    msg.classList.remove('ok');
    msg.textContent = '¡Lo siento, mis funciones aun no están disponibles!';
    return;
  }

  const res = progression.submitRotomCode(rawVal);
  if (res.ok) {
    syncCoinLabels();
    msg.classList.add('ok');
    msg.textContent = res.message;
    panel.classList.remove('hidden');
    renderRotomHackGrid();
    buildRosterGrid();
    refreshSelectionUI();
  }
}

function renderRotomHackGrid() {
  const grid = document.getElementById('rotomAllPokemonGrid');
  if (!grid) return;
  const query = (document.getElementById('inpRotomSearch')?.value || '').trim().toLowerCase();
  document.getElementById('btnRotomTargetP1').classList.toggle('active', state.rotomTargetSlot === 1);
  document.getElementById('btnRotomTargetP2').classList.toggle('active', state.rotomTargetSlot === 2);
  document.getElementById('btnRotomToggleShiny').classList.toggle('active', state.rotomPickShiny);
  document.getElementById('btnRotomToggleShiny').textContent = state.rotomPickShiny
    ? '✨ Shiny: ON'
    : '✨ Shiny: OFF';

  const forms = ALL_POKEMON_FORMS.filter(
    (f) => !query || f.name.toLowerCase().includes(query) || f.typeLabel.toLowerCase().includes(query)
  );

  grid.innerHTML = forms
    .map((f) => {
      const isLeg = Boolean(f.isLegendary || f.isSecret);
      const tag = f.isLegendary ? '👑 LEGENDARIO' : RARITIES[getLineById(f.id).rarity].label;
      return `
        <button type="button" class="rotom-poke-item ${isLeg ? 'legendary' : ''}" data-rotom-form="${f.id}">
          <span class="rotom-poke-tag">${tag}</span>
          <img loading="lazy" src="${getGbaPortraitUrl(f.id, state.rotomPickShiny)}" alt="" />
          <strong>${f.name}</strong>
          <span style="font-size:0.64rem;color:#94a3b8">${f.typeLabel}</span>
        </button>
      `;
    })
    .join('');

  grid.querySelectorAll('[data-rotom-form]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const form = getPokemonById(btn.dataset.rotomForm);
      progression.unlockSinglePokemonViaRotom(form.id);
      if (state.rotomPickShiny) {
        progression.buildsData.shinyLines[form.lineId] = true;
        progression.ensureBuildEntry(form.lineId).useShiny = true;
        progression.saveBuildsData();
      }
      buildRosterGrid();

      if (state.rotomTargetSlot === 1) {
        state.p1Id = form.lineId;
        state.p1ExactFormOverride = form;
        state.p1Shiny = state.rotomPickShiny;
        if (roomClient.room) {
          roomClient.updateFighter({ pokeId: form.id, isShiny: state.p1Shiny });
        }
      } else {
        state.p2Id = form.lineId;
        state.p2FormOverride = form;
        state.p2StageOverride = form.evoStage;
        state.p2Shiny = state.rotomPickShiny;
        state.cpuRandomRival = false;
      }

      modals.rotom.classList.add('hidden');
      if (state.screen === 'title') {
        state.mode = 'cpu';
        showScreen('select');
      }
      refreshSelectionUI();
    });
  });
}

const SHOP_PAGE = 48;

// Resultado de una tirada: las cartas se dan vuelta de a una, de la más común a la más rara
function showGachaPulls(pulls) {
  const order = Object.keys(RARITIES);
  const sorted = [...pulls].sort((a, b) => order.indexOf(a.rarity) - order.indexOf(b.rarity));
  document.getElementById('gachaResults').innerHTML = sorted
    .map(({ line, rarity, isNew, refund, shiny }, i) => {
      const r = RARITIES[rarity];
      const form = line.basicForm;
      return `
        <div class="gacha-card ${rarity}" style="--rarity:${r.color}; animation-delay:${i * 0.13}s">
          <span class="gacha-rarity">${r.label}</span>
          <img src="${getGbaPortraitUrl(form.id, shiny)}" alt="" />
          <strong>${form.name}${shiny ? ' ✨' : ''}</strong>
          <span class="gacha-note ${isNew ? 'new' : ''}">${isNew ? '¡Nuevo!' : `Repetido: +${refund} 🪙`}</span>
        </div>`;
    })
    .join('');
  const best = sorted[sorted.length - 1].rarity;
  audio.play(best === 'legendario' ? 'ultReadySurge' : best === 'epico' ? 'passiveAwaken' : 'coin');
}

function renderGacha(container) {
  const pity = GACHA.pity - progression.buildsData.gachaPity;
  const odds = Object.entries(GACHA.odds)
    .map(([id, p]) => `<li style="--rarity:${RARITIES[id].color}">${RARITIES[id].label} <strong>${Math.round(p * 100)}%</strong></li>`)
    .join('');
  container.innerHTML = `
    <div class="gacha-panel">
      <div class="gacha-buttons">
        ${[1, 10].map((n) => `<button type="button" class="gacha-pull" data-pull="${n}">Tirar ${n === 1 ? 'una vez' : 'diez'}<span>${GACHA.price[n]} 🪙</span></button>`).join('')}
      </div>
      <ul class="gacha-odds">${odds}</ul>
      <p>Legendario asegurado en ${pity} ${pity === 1 ? 'tirada' : 'tiradas'} como mucho. La tirada de diez trae al menos un raro. Los repetidos devuelven monedas. Solo usa monedas ganadas jugando.</p>
      <div id="gachaResults" class="gacha-results"></div>
    </div>`;
  container.querySelectorAll('[data-pull]').forEach((b) =>
    b.addEventListener('click', () => {
      const res = progression.pullGacha(Number(b.dataset.pull));
      document.getElementById('shopStatusMsg').textContent = res.ok ? '' : `⚠️ ${res.msg}`;
      if (!res.ok) return;
      syncCoinLabels();
      renderGacha(container);
      showGachaPulls(res.pulls);
      buildRosterGrid();
      refreshSelectionUI();
      updateDailyBannerDefault();
    })
  );
}

function openShopModal(tab = null) {
  if (tab) state.activeShopTab = tab;
  state.shopLimit = SHOP_PAGE;
  syncCoinLabels();
  document.getElementById('shopStatusMsg').textContent = '';
  renderShopItems();
  modals.shop.classList.remove('hidden');
}

function renderShopItems() {
  syncCoinLabels();
  const container = document.getElementById('shopItemsContainer');
  const msgEl = document.getElementById('shopStatusMsg');
  const coins = progression.getCoinsLabel();
  const isGacha = state.activeShopTab === 'gacha';
  document.getElementById('shopTools').classList.toggle('hidden', isGacha);
  container.classList.toggle('gacha', isGacha);

  document.querySelectorAll('[data-shop-tab]').forEach((btn) => {
    btn.classList.toggle('active', btn.dataset.shopTab === state.activeShopTab);
  });

  if (isGacha) {
    renderGacha(container);
    return;
  }

  const query = normalizeText(document.getElementById('inpShopSearch').value.trim());
  const rarity = document.getElementById('selShopRarity').value;
  const lines = ALL_GAME_LINES.filter(
    (l) => (!rarity || l.rarity === rarity) && (!query || l.stages.some((s) => normalizeText(s.name).includes(query)))
  );
  const ownLines = lines.filter((l) => progression.isUnlocked(l.lineId));
  const cards = [];

  if (state.activeShopTab === 'pokemon') {
    for (const line of lines.sort((a, b) => progression.isUnlocked(a.lineId) - progression.isUnlocked(b.lineId))) {
      const owned = progression.isUnlocked(line.lineId);
      const form = line.basicForm;
      cards.push(`
        <div class="shop-card ${owned ? 'owned' : ''}">
          <div class="shop-card-top">
            <img src="${getGbaPortraitUrl(form.id, false)}" alt="${form.name}" />
            <div>
              <h4>${form.name}</h4>
              <p>${getElementMeta(form.type).icon} ${form.typeLabel}</p>
            </div>
          </div>
          <p><strong style="color:${RARITIES[line.rarity].color}">${RARITIES[line.rarity].label}</strong>${line.stages.length > 1 ? ` • llega a ${line.finalForm.name}` : ''}</p>
          <button type="button" class="shop-buy-btn" data-buy-poke="${line.lineId}" ${owned ? 'disabled' : ''}>
            ${owned ? '✔ Desbloqueado' : `Desbloquear • ${progression.getPokemonPrice(line.lineId)} 🪙`}
          </button>
        </div>
      `);
    }
  } else if (state.activeShopTab === 'skins') {
    for (const line of ownLines) {
      const form = progression.getCurrentForm(line.lineId);
      const hasShiny = progression.hasShinyUnlocked(line.lineId);
      const deltaT = progression.getDeltaType(line.lineId);

      cards.push(`
        <div class="shop-card ${hasShiny ? 'owned' : ''}">
          <div class="shop-card-top">
            <img src="${getGbaPortraitUrl(form.id, true)}" alt="${form.name} Shiny" />
            <div>
              <h4>✨ ${form.name} Shiny</h4>
              <p>Variocolor oficial permanente</p>
            </div>
          </div>
          <button type="button" class="shop-buy-btn" data-buy-shiny="${line.lineId}" ${hasShiny ? 'disabled' : ''}>
            ${hasShiny ? '✔ En tu colección' : `Comprar Shiny • ${SHOP_PRICES.shiny} 🪙`}
          </button>
        </div>
      `);

      cards.push(`
        <div class="shop-card ${deltaT ? 'owned' : ''}">
          <div class="shop-card-top">
            <img src="${getGbaPortraitUrl(form.id, false)}" alt="${form.name} Delta" />
            <div>
              <h4>🧬 ${form.name} Especie Delta (δ)</h4>
              <p>${deltaT ? `Actual: ${getElementMeta(deltaT).icon} δ ${getElementMeta(deltaT).label}` : 'Cambia su tipo elemental y ataques'}</p>
            </div>
          </div>
          <button type="button" class="shop-buy-btn" data-buy-delta="${line.lineId}">
            ${deltaT ? `Reroll Tipo δ • ${SHOP_PRICES.delta} 🪙` : `Desbloquear δ • ${SHOP_PRICES.delta} 🪙`}
          </button>
        </div>
      `);

      for (const sk of ALT_SKINS_CATALOG) {
        const ownedSk = progression.hasAltSkin(line.lineId, sk.id);
        cards.push(`
          <div class="shop-card ${ownedSk ? 'owned' : ''}">
            <div class="shop-card-top">
              <img src="${getGbaPortraitUrl(form.id, false)}" alt="${sk.name}" style="filter:${sk.filter}" />
              <div>
                <h4>${sk.icon} ${form.name} ${sk.name}</h4>
                <p>${sk.desc}</p>
              </div>
            </div>
            <button type="button" class="shop-buy-btn" data-buy-altskin="${line.lineId}|${sk.id}" ${ownedSk ? 'disabled' : ''}>
              ${ownedSk ? '✔ Skin adquirida' : `Comprar • ${sk.price} 🪙`}
            </button>
          </div>
        `);
      }
    }
  } else {
    for (const tm of rarity ? [] : TM_CATALOG.filter((t) => !query || normalizeText(t.name).includes(query))) {
      const ownedTm = progression.buildsData.unlockedTms.includes(tm.id);
      const meta = getElementMeta(tm.type);
      const tmCost = tm.price || SHOP_PRICES.tm;
      cards.push(`
        <div class="shop-card ${ownedTm ? 'owned' : ''}">
          <div>
            <h4>💿 ${tm.code} • ${tm.name}</h4>
            <p>${meta.icon} ${meta.label} (${tm.slot === 'physical' ? 'Físico [X]' : 'Especial [Z]'}) — ${tm.desc}</p>
          </div>
          <button type="button" class="shop-buy-btn" data-buy-tm="${tm.id}" ${ownedTm ? 'disabled' : ''}>
            ${ownedTm ? '✔ MT Desbloqueada' : `Comprar MT Élite • ${tmCost} 🪙`}
          </button>
        </div>
      `);
    }
    for (const line of ownLines) {
      const entry = progression.ensureEvoEntry(line.lineId);
      const allLearned = entry.battles >= 18;
      const form = progression.getCurrentForm(line.lineId);
      cards.push(`
        <div class="shop-card ${allLearned ? 'owned' : ''}">
          <div class="shop-card-top">
            <img src="${getGbaPortraitUrl(form.id, false)}" alt="${form.name}" />
            <div>
              <h4>⚔️ Set Completo: ${form.name}</h4>
              <p>Desbloquea al instante sus 4 ataques de maestría (18 combates).</p>
            </div>
          </div>
          <button type="button" class="shop-buy-btn" data-buy-sig="${line.lineId}" ${allLearned ? 'disabled' : ''}>
            ${allLearned ? '✔ Todos aprendidos' : `Desbloquear • ${SHOP_PRICES.signatureMoves} 🪙`}
          </button>
        </div>
      `);
    }
  }

  const hiddenCount = cards.length - state.shopLimit;
  container.innerHTML =
    cards.slice(0, state.shopLimit).join('') +
      (hiddenCount > 0 ? `<button type="button" id="btnShopMore" class="secondary-btn shop-more">Mostrar más (${hiddenCount})</button>` : '') ||
    `<p class="modal-sub">${query || rarity ? 'Nada coincide con esa búsqueda.' : `Desbloquea Pokémon para ver más opciones (Saldo: ${coins} 🪙).`}</p>`;
  document.getElementById('btnShopMore')?.addEventListener('click', () => {
    state.shopLimit += SHOP_PAGE;
    renderShopItems();
  });

  const handleRes = (res) => {
    msgEl.textContent = `${res.ok ? '✅' : '⚠️'} ${res.msg}`;
    if (res.ok) {
      buildRosterGrid();
      refreshSelectionUI();
      renderShopItems();
    }
  };

  container.querySelectorAll('[data-buy-poke]').forEach((b) =>
    b.addEventListener('click', () => handleRes(progression.buyPokemonWithCoins(b.dataset.buyPoke)))
  );
  container.querySelectorAll('[data-buy-shiny]').forEach((b) =>
    b.addEventListener('click', () => handleRes(progression.buyShinyWithCoins(b.dataset.buyShiny)))
  );
  container.querySelectorAll('[data-buy-delta]').forEach((b) =>
    b.addEventListener('click', () => handleRes(progression.buyDeltaWithCoins(b.dataset.buyDelta)))
  );
  container.querySelectorAll('[data-buy-altskin]').forEach((b) =>
    b.addEventListener('click', () => {
      const [lId, sId] = b.dataset.buyAltskin.split('|');
      handleRes(progression.buyAltSkinWithCoins(lId, sId));
    })
  );
  container.querySelectorAll('[data-buy-tm]').forEach((b) =>
    b.addEventListener('click', () => handleRes(progression.buyTmWithCoins(b.dataset.buyTm)))
  );
  container.querySelectorAll('[data-buy-sig]').forEach((b) =>
    b.addEventListener('click', () => handleRes(progression.buySignatureMovesWithCoins(b.dataset.buySig)))
  );
}

function openRaidModal() {
  const nickInp = document.getElementById('inpRaidNick');
  if (!nickInp.value) {
    nickInp.value = progression.getPlayerNick() || `Cazador${Math.floor(10 + Math.random() * 89)}`;
  }
  document.getElementById('raidStatusMsg').textContent = '';
  roomClient.connect();
  modals.raid.classList.remove('hidden');
}

function bindEvents() {
  bindTouchControls();
  game.input.onGamepadChange((pads) => {
    refreshGamepadBadges();
    // Un mando desenchufado deja su lugar en la sala (en plena pelea se espera a que vuelva)
    if (state.screen === 'battle') return;
    const before = state.seats.length;
    state.seats = state.seats.filter((s) => s.type !== 'pad' || pads.some((p) => p.index === s.index));
    if (state.seats.length !== before) refreshSelectionUI();
  });
  setInterval(() => refreshGamepadBadges(), 1500);

  document.getElementById('btnTouchToggle').addEventListener('click', () => {
    state.touchMode = state.touchMode === 'auto' ? 'on' : state.touchMode === 'on' ? 'off' : 'auto';
    setPref('touch', state.touchMode);
    syncTouchControlsVisibility();
  });

  document.getElementById('btnPresetArrows').addEventListener('click', () => applyPreset('arrows'));
  document.getElementById('btnPresetWasd').addEventListener('click', () => applyPreset('wasd'));
  document.getElementById('btnInlineArrows').addEventListener('click', () => applyPreset('arrows'));
  document.getElementById('btnInlineWasd').addEventListener('click', () => applyPreset('wasd'));

  document.getElementById('btnWelcomePlay').addEventListener('click', () => {
    try {
      localStorage.setItem(WELCOME_SEEN_KEY, '1');
    } catch {
      // ignorar
    }
    modals.welcome.classList.add('hidden');
  });

  document.getElementById('btnWelcomeCustom').addEventListener('click', () => {
    try {
      localStorage.setItem(WELCOME_SEEN_KEY, '1');
    } catch {
      // ignorar
    }
    modals.welcome.classList.add('hidden');
    openControlsModal();
  });

  document.querySelectorAll('.mode-card').forEach((btn) => {
    btn.addEventListener('click', () => {
      if (audio.preloadAnnouncer) audio.preloadAnnouncer();
      const m = btn.dataset.mode;
      if (m === 'online') {
        openOnlineModal();
        return;
      }
      if (m === 'raid') {
        openRaidModal();
        return;
      }
      if (m === 'spectate') {
        modals.spectate.classList.remove('hidden');
        return;
      }
      openSelectFor(m);
    });
  });

  const openSelectFor = (m, spectateKind = 'duel') => {
      roomClient.leaveRoom();
      state.mode = m;
      state.spectateKind = spectateKind;
      state.activePickSlot = 1;
      state.cpuRandomRival = m === 'cpu' || m === 'spectate' || m === 'cup' || m === 'training' || (m === 'ffa' && ffaHumans() < 2);
      if (state.cpuRandomRival) {
        const randPick = pickRandomCpuRival(state.p1Id, progression.getCurrentForm(state.p1Id).tier);
        state.p2Id = randPick.lineId;
        state.p2FormOverride = randPick.form;
      }
      refreshSelectionUI();
      showScreen('select');
  };

  document.querySelectorAll('[data-spectate]').forEach((btn) => {
    btn.addEventListener('click', () => {
      state.raidBossId = document.getElementById('selWatchBoss').value;
      openSelectFor('spectate', btn.dataset.spectate);
    });
  });
  document.getElementById('btnCloseSpectate').addEventListener('click', () => modals.spectate.classList.add('hidden'));

  document.getElementById('btnCupFight').addEventListener('click', playCupMatch);
  document.getElementById('btnCupSkip').addEventListener('click', () => {
    simulateMatch(state.cup, nextMatch(state.cup), cupRoundsToWin());
    renderCup();
  });
  document.getElementById('btnBackFromCup').addEventListener('click', () => showScreen('select'));

  // Eventos Terminal Rotom (FASO), Tienda Arcade y Modo Run
  document.getElementById('btnRotomTerminal').addEventListener('click', openRotomModal);
  document.getElementById('btnCloseRotom').addEventListener('click', () => modals.rotom.classList.add('hidden'));
  document.getElementById('btnSubmitRotomCode').addEventListener('click', submitRotomTerminalCode);
  document.getElementById('inpRotomCode').addEventListener('keydown', (e) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      submitRotomTerminalCode();
    }
  });
  document.getElementById('btnRotomUnlockAll').addEventListener('click', () => {
    progression.unlockEverythingViaRotomFaso();
    document.getElementById('rotomFeedbackMsg').textContent =
      '🔓 ¡TODOS los Pokémon (incluidos Legendarios, evoluciones, Shinies, Delta y MTs) han sido desbloqueados!';
    buildRosterGrid();
    renderRotomHackGrid();
    refreshSelectionUI();
  });
  document.getElementById('btnRotomTargetP1').addEventListener('click', () => {
    state.rotomTargetSlot = 1;
    renderRotomHackGrid();
  });
  document.getElementById('btnRotomTargetP2').addEventListener('click', () => {
    state.rotomTargetSlot = 2;
    renderRotomHackGrid();
  });
  document.getElementById('btnRotomToggleShiny').addEventListener('click', () => {
    state.rotomPickShiny = !state.rotomPickShiny;
    renderRotomHackGrid();
  });
  document.getElementById('inpRotomSearch').addEventListener('input', renderRotomHackGrid);

  ['btnOpenShopTop', 'btnOpenShopSelect'].forEach((id) => {
    const el = document.getElementById(id);
    if (el) el.addEventListener('click', () => openShopModal());
  });
  document.getElementById('btnCloseShop').addEventListener('click', () => modals.shop.classList.add('hidden'));
  for (const id of ['inpShopSearch', 'selShopRarity']) {
    document.getElementById(id).addEventListener('input', () => {
      state.shopLimit = SHOP_PAGE;
      renderShopItems();
    });
  }
  document.querySelectorAll('[data-shop-tab]').forEach((btn) => {
    btn.addEventListener('click', () => {
      state.activeShopTab = btn.dataset.shopTab;
      document.getElementById('shopStatusMsg').textContent = '';
      renderShopItems();
    });
  });

  document.getElementById('btnCloseRaid').addEventListener('click', () => modals.raid.classList.add('hidden'));
  document.getElementById('btnCreateRaidRoom').addEventListener('click', () => {
    const nick = document.getElementById('inpRaidNick').value.trim() || 'Líder Run';
    progression.setPlayerNick(nick);
    const bossChoice = document.getElementById('selRaidBoss').value || 'rayquaza';
    const myForm = progression.getCurrentForm(state.p1Id);
    const eq = progression.ensureBuildEntry(state.p1Id);
    roomClient.createRoom({
      name: nick,
      roomMode: 'raid',
      bossId: bossChoice,
      stageId: bossChoice === 'groudon' ? 'volcano' : bossChoice === 'mewtwo' ? 'distortion' : 'skypillar',
      pokeId: myForm.id,
      isShiny: state.p1Shiny,
      altSkin: eq.altSkin !== 'none' ? eq.altSkin : null,
    });
  });

  document.getElementById('btnJoinRaidRoom').addEventListener('click', () => {
    const code = document.getElementById('inpRaidCode').value.trim().toUpperCase();
    if (!code) {
      document.getElementById('raidStatusMsg').textContent = '⚠️ Ingresa el código de la Sala Modo Run.';
      return;
    }
    const nick = document.getElementById('inpRaidNick').value.trim() || 'Cazador';
    progression.setPlayerNick(nick);
    const myForm = progression.getCurrentForm(state.p1Id);
    const eq = progression.ensureBuildEntry(state.p1Id);
    roomClient.joinRoom(code, {
      name: nick,
      pokeId: myForm.id,
      isShiny: state.p1Shiny,
      altSkin: eq.altSkin !== 'none' ? eq.altSkin : null,
    });
  });

  document.getElementById('btnStartLocalRaid2P').addEventListener('click', () => {
    roomClient.leaveRoom();
    state.raidBossId = document.getElementById('selRaidBoss').value || 'rayquaza';
    setPref('raidBoss', state.raidBossId);
    state.mode = 'raid_local';
    state.activePickSlot = 1;
    modals.raid.classList.add('hidden');
    refreshSelectionUI();
    showScreen('select');
  });

  const lobbyBossSel = document.getElementById('selLobbyBoss');
  if (lobbyBossSel) {
    lobbyBossSel.addEventListener('change', (e) => {
      roomClient.updateRoomConfig({ bossId: e.target.value });
    });
  }

  // Eventos de Salas Online
  document.getElementById('btnCreateRoom').addEventListener('click', () => {
    const nick = document.getElementById('inpOnlineNick').value.trim() || 'Anfitrión';
    progression.setPlayerNick(nick);
    const myForm = progression.getCurrentForm(state.p1Id);
    roomClient.createRoom({
      name: nick,
      ...(document.getElementById('selOnlineTeamSize').value === 'ffa'
        ? { roomMode: 'ffa', teamSize: 4 }
        : { teamSize: Number(document.getElementById('selOnlineTeamSize').value) || 2 }),
      stageId: state.stageId,
      pokeId: myForm.id,
      isShiny: state.p1Shiny,
    });
  });

  document.getElementById('btnJoinRoom').addEventListener('click', () => {
    const code = document.getElementById('inpRoomCode').value.trim().toUpperCase();
    if (!code) {
      document.getElementById('onlineStatusMsg').textContent = 'Ingresa el código de la sala.';
      return;
    }
    const nick = document.getElementById('inpOnlineNick').value.trim() || 'Invitado';
    progression.setPlayerNick(nick);
    const myForm = progression.getCurrentForm(state.p1Id);
    roomClient.joinRoom(code, {
      name: nick,
      pokeId: myForm.id,
      isShiny: state.p1Shiny,
    });
  });

  document.getElementById('btnCloseOnline').addEventListener('click', () => {
    modals.online.classList.add('hidden');
  });

  document.getElementById('btnLeaveRoom').addEventListener('click', () => {
    roomClient.leaveRoom();
    modals.online.classList.add('hidden');
  });

  document.getElementById('btnJoinBlue').addEventListener('click', () => roomClient.setTeam(0));
  document.getElementById('btnJoinRed').addEventListener('click', () => roomClient.setTeam(1));

  document.getElementById('selLobbyTeamSize').addEventListener('change', (e) => {
    roomClient.updateRoomConfig({ teamSize: Number(e.target.value) });
  });
  document.getElementById('selLobbyStage').addEventListener('change', (e) => {
    roomClient.updateRoomConfig({ stageId: e.target.value });
  });
  document.getElementById('selLobbyTime').addEventListener('change', (e) => {
    roomClient.updateRoomConfig({ timeLimit: Number(e.target.value) });
  });

  document.getElementById('btnCopyInviteLink').addEventListener('click', async () => {
    if (!roomClient.room) return;
    const url = `${location.origin}/?room=${roomClient.room.code}`;
    try {
      await navigator.clipboard.writeText(url);
      document.getElementById('lobbyHintMsg').textContent = `✅ Link copiado: ${url}`;
    } catch {
      document.getElementById('lobbyHintMsg').textContent = `🔗 Comparte este link: ${url}`;
    }
  });

  document.getElementById('btnLobbyChangePoke').addEventListener('click', () => {
    state.mode = 'online';
    state.activePickSlot = 1;
    refreshSelectionUI();
    showScreen('select');
  });

  document.getElementById('btnLobbyStart').addEventListener('click', () => {
    if (!roomClient.room || !roomClient.isHost()) return;
    if (roomClient.room.roomMode === 'raid' && roomClient.room.members.length < 2) {
      document.getElementById('lobbyHintMsg').textContent =
        '❌ ¡No puedes ir solo! Deben entrar al menos 2 jugadores (máx. 4) para enfrentar al Jefe Legendario.';
      return;
    }
    const lineup = buildOnlineLineup(roomClient.room);
    roomClient.startMatch(lineup, progression.getCombatSettings());
  });

  document.getElementById('btnHomeLogo').addEventListener('click', () => {
    game.stop();
    roomClient.leaveRoom();
    showScreen('title');
  });

  document.getElementById('btnBackToTitle').addEventListener('click', () => {
    if (roomClient.room) {
      showScreen('title');
      modals.online.classList.remove('hidden');
      return;
    }
    showScreen('title');
  });

  document.getElementById('btnPickForP1').addEventListener('click', () => {
    state.activePickSlot = 1;
    refreshSelectionUI();
  });

  document.getElementById('btnPickForP2').addEventListener('click', () => {
    if (!roomClient.room) {
      state.activePickSlot = 2;
      refreshSelectionUI();
    }
  });

  document.getElementById('slotCardP1').addEventListener('click', (e) => {
    if (e.target.closest('select, button')) return;
    state.activePickSlot = 1;
    refreshSelectionUI();
  });

  document.getElementById('slotCardP2').addEventListener('click', (e) => {
    if (e.target.closest('select, button')) return;
    if (!roomClient.room) {
      state.activePickSlot = 2;
      refreshSelectionUI();
    }
  });

  const flashRandomShinyInfo = () => {
    const banner = document.getElementById('dailyUnlockBanner');
    const txt = document.getElementById('dailyUnlockText');
    if (!banner || !txt) return;
    banner.classList.add('new-unlock');
    txt.textContent =
      '🎲 Las variantes ✨ Shiny y δ Delta aparecen aleatoriamente jugando combates (una vez descubiertas podrás activarlas aquí).';
    if (state.lockNoticeTimer) clearTimeout(state.lockNoticeTimer);
    state.lockNoticeTimer = setTimeout(() => {
      state.lockNoticeTimer = null;
      updateDailyBannerDefault();
    }, 3500);
  };

  document.getElementById('btnShinyP1').addEventListener('click', () => {
    if (!progression.hasShinyUnlocked(state.p1Id)) {
      flashRandomShinyInfo();
      return;
    }
    state.p1Shiny = progression.toggleOwnedShiny(state.p1Id);
    if (roomClient.room) {
      roomClient.updateFighter({ pokeId: progression.getCurrentForm(state.p1Id).id, isShiny: state.p1Shiny });
    }
    refreshSelectionUI();
  });

  document.getElementById('btnShinyP2').addEventListener('click', () => {
    if ((state.mode !== 'pvp' && !(state.mode === 'ffa' && humanP2())) || !progression.hasShinyUnlocked(state.p2Id)) {
      flashRandomShinyInfo();
      return;
    }
    state.p2Shiny = progression.toggleOwnedShiny(state.p2Id, 2);
    refreshSelectionUI();
  });

  document.getElementById('btnRandomFighters').addEventListener('click', () => {
    const unlockedIds = progression.getUnlockedIds();
    const allIds = ALL_GAME_LINES.map((l) => l.lineId);
    const p1Pool = state.mode === 'spectate' ? allIds : unlockedIds;
    const r1 = p1Pool[Math.floor(Math.random() * p1Pool.length)];
    state.p1Id = r1;

    if (roomClient.room) {
      roomClient.updateFighter({ pokeId: progression.getCurrentForm(r1).id, isShiny: state.p1Shiny });
    } else if (humanP2()) {
      const p2Pool = unlockedIds.length > 1 ? unlockedIds.filter((id) => id !== r1) : unlockedIds;
      state.p2Id = p2Pool[Math.floor(Math.random() * p2Pool.length)];
      state.cpuRandomRival = false;
    } else {
      const randPick = pickRandomCpuRival(r1, progression.getCurrentForm(r1).tier);
      state.p2Id = randPick.lineId;
      state.p2FormOverride = randPick.form;
      state.cpuRandomRival = true;
    }
    refreshSelectionUI();
  });

  document.getElementById('btnRandomStage').addEventListener('click', () => {
    state.stageId = STAGES[Math.floor(Math.random() * STAGES.length)].id;
    setPref('stage', state.stageId);
    refreshSelectionUI();
    renderStagePreview();
  });

  document.getElementById('btnBackToSelect').addEventListener('click', () => {
    showScreen('select');
  });

  document.getElementById('btnLaunchFromStage').addEventListener('click', launchBattle);

  document.getElementById('btnStartFight').addEventListener('click', () => {
    if (roomClient.room) {
      launchBattle();
      return;
    }
    if (state.mode === 'cup' || (state.mode === 'spectate' && state.spectateKind === 'cup')) {
      startCup();
      return;
    }
    openStageSelectScreen();
  });

  // Pantalla Completa (Topbar, HUD de Combate y Menú de Pausa)
  ['btnFullscreenTop', 'btnFullscreenHud', 'btnPauseFullscreen'].forEach((btnId) => {
    const el = document.getElementById(btnId);
    if (el) el.addEventListener('click', toggleFullscreenApp);
  });

  // Modal Ajustes de Combate (Mega Evoluciones, Dinamax/Gigamax, Movimientos Z, Tiempo/Bloodmoon)
  const syncCombatSettingsUI = () => {
    const cs = progression.getCombatSettings();
    document.getElementById('chkEnableMega').checked = cs.enableMega !== false;
    document.getElementById('chkEnableDynamax').checked = cs.enableDynamax !== false;
    document.getElementById('chkEnableZMoves').checked = cs.enableZMoves !== false;
    document.getElementById('chkStageHazards').checked = cs.stageHazards !== false;
    document.getElementById('chkItemsModal').checked = cs.itemsEnabled !== false;
    document.getElementById('selTransformPref').value = cs.transformPref || 'auto';
    document.getElementById('selTimeModal').value = String(cs.timeLimit || 150);
    document.getElementById('selTime').value = String(cs.timeLimit || 150);
    document.getElementById('selItems').value = cs.itemsEnabled !== false ? 'true' : 'false';
  };
  syncCombatSettingsUI();

  const openCombatSettingsModal = () => {
    syncCombatSettingsUI();
    modals.combatSettings.classList.remove('hidden');
  };

  ['btnOpenCombatSettings', 'btnOpenCombatSettingsTop'].forEach((id) => {
    const btn = document.getElementById(id);
    if (btn) btn.addEventListener('click', openCombatSettingsModal);
  });

  // Cada cambio se guarda al momento, aunque se cierre la ventana con Escape
  const saveCombatSettingsFromUI = () => {
    const nextSettings = progression.saveCombatSettings({
      enableMega: document.getElementById('chkEnableMega').checked,
      enableDynamax: document.getElementById('chkEnableDynamax').checked,
      enableZMoves: document.getElementById('chkEnableZMoves').checked,
      stageHazards: document.getElementById('chkStageHazards').checked,
      itemsEnabled: document.getElementById('chkItemsModal').checked,
      transformPref: document.getElementById('selTransformPref').value,
      timeLimit: Number(document.getElementById('selTimeModal').value) || 150,
    });
    document.getElementById('selTime').value = String(nextSettings.timeLimit);
    document.getElementById('selItems').value = nextSettings.itemsEnabled ? 'true' : 'false';
  };
  modals.combatSettings.addEventListener('change', saveCombatSettingsFromUI);
  document.getElementById('btnCloseCombatSettings').addEventListener('click', () => {
    saveCombatSettingsFromUI();
    modals.combatSettings.classList.add('hidden');
    if (state.screen === 'select') refreshSelectionUI();
  });

  document.getElementById('selTime').addEventListener('change', (e) => {
    progression.saveCombatSettings({ timeLimit: Number(e.target.value) || 150 });
    syncCombatSettingsUI();
  });
  document.getElementById('selItems').addEventListener('change', (e) => {
    progression.saveCombatSettings({ itemsEnabled: e.target.value === 'true' });
    syncCombatSettingsUI();
  });

  bindPref(document.getElementById('selTeamSize'), 'teamSize');
  bindPref(document.getElementById('selDifficulty'), 'difficulty');
  bindPref(document.getElementById('selTraining'), 'training');
  bindPref(document.getElementById('selRounds'), 'rounds');
  bindPref(document.getElementById('chkRosterOwned'), 'rosterOwned');

  const directChk = document.getElementById('chkDirectLink');
  bindPref(directChk, 'shareIp');
  roomClient.setDirect(directChk.checked);
  directChk.addEventListener('change', () => {
    roomClient.setDirect(directChk.checked);
    renderLinkStatus();
  });

  const gfx = document.getElementById('selGraphics');
  bindPref(gfx, 'graphics');
  const applyGraphics = () => game.renderer3D.setQuality(gfx.value, isTouchDevice);
  gfx.addEventListener('change', applyGraphics);
  applyGraphics();
  const chosen = STAGES.find((s) => s.id === state.stageId) || STAGES[0];
  const warm = [chosen, ...STAGES.filter((s) => s !== chosen)];
  const startWarmup = () => game.renderer3D.warmup(warm, () => state.screen !== 'battle');
  if (document.readyState === 'complete') startWarmup();
  else window.addEventListener('load', startWarmup, { once: true });

  // Música y efectos: el botón de la barra y la casilla de Ajustes muestran siempre lo mismo.
  // Solo el jugador los enciende o apaga; ninguna pantalla ni combate cambia esta elección.
  const musicBtn = document.getElementById('btnToggleMusic');
  const musicChk = document.getElementById('chkMusicOn');
  const sfxChk = document.getElementById('chkSfxOn');
  const syncSoundUI = () => {
    musicBtn.textContent = audio.musicEnabled ? '🎵' : '🔇';
    musicBtn.title = audio.musicEnabled ? 'Apagar música' : 'Encender música';
    musicBtn.classList.toggle('active', audio.musicEnabled);
    musicChk.checked = audio.musicEnabled;
    const sfx = document.getElementById('btnToggleSfx');
    sfx.textContent = audio.sfxEnabled ? '🔊' : '🔈';
    sfx.title = audio.sfxEnabled ? 'Apagar efectos y narrador' : 'Encender efectos y narrador';
    sfx.classList.toggle('active', audio.sfxEnabled);
    sfxChk.checked = audio.sfxEnabled;
  };
  const flipMusic = () => {
    audio.toggleMusic();
    syncSoundUI();
  };
  const flipSfx = () => {
    audio.toggleSfx();
    syncSoundUI();
  };
  musicBtn.addEventListener('click', flipMusic);
  musicChk.addEventListener('change', flipMusic);
  sfxChk.addEventListener('change', flipSfx);
  syncSoundUI();

  const sfxBtn = document.getElementById('btnToggleSfx');
  sfxBtn.addEventListener('click', flipSfx);

  document.getElementById('btnOpenControls').addEventListener('click', openControlsModal);
  document.getElementById('btnGamepadTop').addEventListener('click', openControlsModal);
  document.getElementById('btnPauseControls').addEventListener('click', openControlsModal);
  document.getElementById('btnCloseControls').addEventListener('click', closeControlsModal);

  document.getElementById('btnResetControls').addEventListener('click', () => {
    cancelWaitingRemap();
    game.input.resetDefaults();
    renderControlsRemapUI();
    refreshDockKeyLabels();
    if (state.screen === 'select') refreshSelectionUI();
  });

  const togglePauseModal = () => {
    if (state.screen !== 'battle' || !modals.victory.classList.contains('hidden')) return;
    document.getElementById('btnRestartMatch').classList.toggle('hidden', state.isOnlineMatch || Boolean(state.cup));
    document.getElementById('btnPauseToSelect').textContent = state.cup ? '🏳️ Abandonar la copa' : '🎭 Cambiar Pokémon / Estadio';
    if (state.isOnlineMatch) {
      modals.pause.classList.toggle('hidden');
      return;
    }
    const paused = game.togglePause();
    document.getElementById('pauseStageLabel').textContent = `${game.stage.name} • Ronda ${game.roundNumber}`;
    modals.pause.classList.toggle('hidden', !paused);
  };
  togglePauseModalFn = togglePauseModal;

  document.getElementById('btnPauseBattle').addEventListener('click', togglePauseModal);

  window.addEventListener('keydown', (e) => {
    if (state.waitingRemap) return;
    if (e.code === 'Escape') {
      if (!modals.controls.classList.contains('hidden')) {
        closeControlsModal();
        return;
      }
      if (state.screen !== 'battle' || !modals.audio.classList.contains('hidden')) {
        goBackInMenu();
        return;
      }
      togglePauseModal();
    }
  });

  document.getElementById('btnResume').addEventListener('click', togglePauseModal);

  document.getElementById('btnRestartMatch').addEventListener('click', () => {
    modals.pause.classList.add('hidden');
    game.paused = false;
    launchBattle();
  });

  document.getElementById('btnPauseToSelect').addEventListener('click', () => {
    game.stop();
    if (roomClient.room) {
      roomClient.leaveMatch();
      showScreen('title');
      modals.online.classList.remove('hidden');
      return;
    }
    showScreen('select');
  });

  document.getElementById('btnPauseToTitle').addEventListener('click', () => {
    game.stop();
    roomClient.leaveRoom();
    showScreen('title');
  });

  document.getElementById('btnRematch').addEventListener('click', () => {
    modals.victory.classList.add('hidden');
    if (state.cup) {
      game.stop();
      showScreen('cup');
      renderCup();
      return;
    }
    rollNextCpuRival();
    launchBattle();
  });

  document.getElementById('btnVictoryToSelect').addEventListener('click', () => {
    game.stop();
    if (roomClient.room) {
      if (roomClient.isHost()) roomClient.returnToLobby();
      showScreen('title');
      modals.online.classList.remove('hidden');
      return;
    }
    rollNextCpuRival();
    showScreen('select');
  });

  document.getElementById('btnVictoryToTitle').addEventListener('click', () => {
    game.stop();
    roomClient.leaveRoom();
    showScreen('title');
  });
}

function init() {
  window.__rumbleGame = game;
  initRaidBossLists();
  initRosterFilter();
  buildHeroShowcase();
  buildRosterGrid();
  buildStageGrid();
  refreshPresetCardsUI();
  refreshGamepadBadges();
  refreshSelectionUI();
  refreshDockKeyLabels();
  syncTouchControlsVisibility();
  bindEvents();
  applyRosterFilter(); // la casilla "solo míos" puede venir marcada de la última vez
  initAudioMenu();
  initUiSounds();

  // Si abrió un link de invitación (?room=CODE), abrir directamente el modal de Sala Online
  const params = new URLSearchParams(location.search);
  const inviteCode = params.get('room');
  if (inviteCode) {
    modals.welcome.classList.add('hidden');
    openStartGate(() => openOnlineModal(inviteCode));
  } else {
    let seenWelcome = false;
    try {
      seenWelcome = Boolean(localStorage.getItem(WELCOME_SEEN_KEY));
    } catch {
      seenWelcome = false;
    }
    openStartGate(() => modals.welcome.classList.toggle('hidden', seenWelcome));
  }

  initLocalLobby();
  initGamepadMenuNavigation();
  initDropdowns();
  initTeamMates();
}

function goBackInMenu() {
  if (closeDropdown()) return;
  const open = Object.entries(modals).filter(([, m]) => m && !m.classList.contains('hidden')).map(([k]) => k);
  if (open.includes('audio')) modals.audio.classList.add('hidden');
  else if (open.includes('controls')) closeControlsModal();
  else if (open.includes('victory') || open.includes('arcadeNext')) return;
  else if (open.includes('pause')) togglePauseModalFn();
  else if (open.length > 0) modals[open[0]].classList.add('hidden');
  else if (state.screen === 'stage') document.getElementById('btnBackToSelect').click();
  else if (state.screen === 'cup') document.getElementById('btnBackFromCup').click();
  else if (state.screen === 'select') document.getElementById('btnBackToTitle').click();
  else return;
  audio.play('uiBack');
}

// Navegación completa de menús y modales con Teclado y Joystick / Gamepad (Cruceta o Stick Izquierdo + A/B)
function initGamepadMenuNavigation() {
  let focusedEl = null;
  let lastDir = null;
  let nextMoveAt = 0;
  let prevConfirm = false;
  let prevBack = false;
  let returnTo = null; // selector desde el que se abrió el desplegable

  const clearFocus = () => {
    if (focusedEl) {
      focusedEl.classList.remove('gp-focus');
      focusedEl = null;
    }
  };

  const getActiveMenuRoot = () => {
    if (openDropdownRoot()) return openDropdownRoot();
    if (!modals.audio.classList.contains('hidden')) return modals.audio;
    const openModal = Object.values(modals).find((m) => m && !m.classList.contains('hidden'));
    if (openModal) return openModal;
    if (state.screen === 'battle') return null;
    return screens[state.screen] || null;
  };

  const getFocusables = (root) => {
    if (!root) return [];
    const nodes = Array.from(root.querySelectorAll('button, select, input'));
    if (Object.values(screens).includes(root)) nodes.push(...document.querySelectorAll('.topbar button'));
    return nodes.filter((el) => {
      if (el.disabled) return false;
      if (el.closest('.hidden')) return false;
      const rect = el.getBoundingClientRect();
      return rect.width > 0 && rect.height > 0;
    });
  };

  const setFocused = (el) => {
    if (focusedEl === el) return;
    clearFocus();
    if (el) {
      focusedEl = el;
      focusedEl.classList.add('gp-focus');
      focusedEl.scrollIntoView({ block: 'nearest', inline: 'nearest', behavior: 'smooth' });
      lastMark = markOf(focusedEl);
    }
  };

  // Al elegir algo la ficha se vuelve a dibujar: se recuerda cuál era para no perder el lugar
  let lastMark = null;
  const markOf = (el) =>
    el.id
      ? `#${el.id}`
      : el.tagName.toLowerCase() +
        Object.entries(el.dataset).map(([k, v]) => `[data-${k.replace(/[A-Z]/g, (c) => `-${c.toLowerCase()}`)}="${CSS.escape(v)}"]`).join('');
  const restoreFocus = (root) => {
    if (!lastMark || (focusedEl && focusedEl.isConnected)) return;
    const again = lastMark.includes('[') || lastMark[0] === '#' ? root.querySelector(lastMark) : null;
    if (again) {
      clearFocus();
      focusedEl = again;
      again.classList.add('gp-focus');
    }
  };

  // Stick derecho: desliza la lista o el panel donde está el foco
  const scrollerFor = (root) => {
    const scrolls = (el) => el.scrollHeight > el.clientHeight + 4 && /(auto|scroll)/.test(getComputedStyle(el).overflowY);
    for (let el = focusedEl; el && el !== root.parentElement; el = el.parentElement) if (scrolls(el)) return el;
    return [root, ...root.querySelectorAll('*')].find((el) => el.clientHeight > 100 && scrolls(el)) || null;
  };

  const moveFocus = (dir, list) => {
    if (list.length === 0) return;
    if (!focusedEl || !list.includes(focusedEl)) {
      setFocused(list[0]);
      return;
    }

    const cur = focusedEl.getBoundingClientRect();
    const cx = cur.left + cur.width * 0.5;
    const cy = cur.top + cur.height * 0.5;

    let best = null;
    let bestScore = Infinity;

    for (const cand of list) {
      if (cand === focusedEl) continue;
      const r = cand.getBoundingClientRect();
      const nx = r.left + r.width * 0.5;
      const ny = r.top + r.height * 0.5;
      const dx = nx - cx;
      const dy = ny - cy;

      if (dir === 'right' && dx <= 8) continue;
      if (dir === 'left' && dx >= -8) continue;
      if (dir === 'down' && dy <= 8) continue;
      if (dir === 'up' && dy >= -8) continue;

      const primary = dir === 'left' || dir === 'right' ? Math.abs(dx) : Math.abs(dy);
      const ortho = dir === 'left' || dir === 'right' ? Math.abs(dy) : Math.abs(dx);
      const score = primary + ortho * 2.2;
      if (score < bestScore) {
        bestScore = score;
        best = cand;
      }
    }

    if (best) {
      setFocused(best);
      audio.play('uiMove');
    }
  };

  // Teclado: flechas para moverse y Enter para elegir (Escape vuelve atrás)
  let keyboardNav = false;
  window.addEventListener('keydown', (e) => {
    const root = getActiveMenuRoot();
    if (!root || state.waitingRemap || !document.getElementById('startGate').matches('.hidden, .leaving')) return;
    const typing = e.target.matches?.('input[type="text"], input[type="search"]');
    const adjusting = e.target.matches?.('select, input[type="range"]');
    const dir = { ArrowUp: 'up', ArrowDown: 'down', ArrowLeft: 'left', ArrowRight: 'right' }[e.key];
    if (dir) {
      if ((adjusting && !openDropdownRoot()) || (typing && dir !== 'down')) return;
      e.preventDefault();
      if (typing) e.target.blur();
      keyboardNav = true;
      moveFocus(dir, getFocusables(root));
    } else if (e.key === 'Enter' && keyboardNav && focusedEl?.isConnected && !typing) {
      e.preventDefault();
      if (focusedEl.matches('select, input')) focusedEl.focus();
      else focusedEl.click();
    }
  });
  window.addEventListener('pointerdown', () => {
    keyboardNav = false;
    clearFocus();
  });

  // Dónde arranca el foco al abrir cada menú: lo que casi siempre se quiere tocar
  const defaultFocus = (root, list) => {
    const preferred =
      root === screens.select ? (state.activePickSlot === 2 ? '.poke-card.sel-p2' : '.poke-card.sel-p1')
      : root === screens.stage ? '.stage-card.selected'
      : root === screens.title ? '.mode-card'
      : root === screens.cup ? '#btnCupFight'
      : '.primary-btn, .mode-card';
    return list.find((el) => el.matches(preferred)) || list.find((el) => !el.matches('.modal-close, .ghost-btn, [id^="btnClose"]')) || list[0];
  };

  // LB / RB saltan de zona en zona sin recorrer cientos de tarjetas
  const zonesFor = (root) => {
    if (root === screens.select) return ['.topbar', '.select-header', '#slotCardP1', '#localLobby', '.selector-bar, #teamMates', '.roster-tools', '#rosterGrid', '#btnStartFight', '#slotCardP2'];
    if (root === screens.stage) return ['.topbar', '.select-header', '#stageGrid', '#btnLaunchFromStage'];
    if (Object.values(screens).includes(root)) return ['.topbar', `#${root.id}`];
    return [];
  };
  const zoneMemory = new Map();
  const jumpZone = (root, list, delta) => {
    const zones = zonesFor(root)
      .map((selector) => ({ selector, items: list.filter((el) => el.closest(selector)) }))
      .filter((z) => z.items.length);
    if (!zones.length) return;
    let at = zones.findIndex((z) => z.items.includes(focusedEl));
    if (at >= 0) zoneMemory.set(zones[at].selector, focusedEl);
    at = at < 0 ? 0 : (at + delta + zones.length) % zones.length;
    const { selector, items } = zones[at];
    const remembered = zoneMemory.get(selector);
    setFocused(items.includes(remembered) ? remembered : items.find((el) => el.matches('.selected, .sel-p1, .active')) || items[0]);
    audio.play('uiMove');
  };

  const click = (id) => {
    const el = document.getElementById(id);
    if (!el || el.disabled || el.closest('.hidden') || !el.getBoundingClientRect().width) return false;
    el.click();
    return true;
  };
  // ☰ (Start): el botón principal de cada menú, sin tener que ir a buscarlo
  const startAction = (root) => {
    if (root === screens.select) return click('btnStartFight');
    if (root === screens.stage) return click('btnLaunchFromStage');
    if (root === screens.cup) return click('btnCupFight');
    if (root === modals.victory) return click('btnRematch');
    if (root === modals.online) return click('btnLobbyStart');
    return false;
  };
  // Y: elegir al azar
  const randomAction = (root) => {
    if (root === screens.select) return click('btnRandomFighters');
    if (root === screens.stage) return click('btnRandomStage');
    return false;
  };
  // X: ir al equipamiento del lado que se está eligiendo (otra vez X vuelve al listado)
  const equipAction = (root, list) => {
    if (root !== screens.select) return false;
    if (focusedEl?.closest('.builder-box')) {
      setFocused(defaultFocus(root, list));
      return true;
    }
    const panel = state.activePickSlot === 2 ? '#previewInfoP2' : '#previewInfoP1';
    const first = list.find((el) => el.closest(`${panel} .builder-box`)) || list.find((el) => el.closest('.builder-box'));
    if (first) setFocused(first);
    return Boolean(first);
  };

  const hint = document.createElement('div');
  hint.id = 'padHint';
  hint.className = 'hidden';
  document.body.appendChild(hint);
  const showHint = (root) => {
    const keys = !root
      ? []
      : [['A', 'Elegir'], ['B', 'Volver'],
          ...(zonesFor(root).length ? [['LB RB', 'Cambiar zona']] : []),
          ...(root === screens.select ? [['LT RT', 'Saltar filas'], ['X', 'Equipar'], ['Y', 'Azar'], ['☰', 'Elegir estadio']] : []),
          ...(root === screens.stage ? [['Y', 'Azar'], ['☰', '¡Pelear!']] : []),
          ...(root === screens.cup ? [['☰', '¡Pelear!']] : []),
          ...(root === modals.victory ? [['☰', 'Revancha']] : [])];
    const html = keys.map(([k, label]) => `<span><b>${k}</b>${label}</span>`).join('');
    if (hint.innerHTML !== html) hint.innerHTML = html;
    hint.classList.toggle('hidden', !html);
    document.body.classList.toggle('pad-hint-on', Boolean(html));
  };

  const EXTRA = [2, 3, 4, 5, 6, 7, 9];
  let prevExtra = {};
  let lastRoot = null;
  const startHeld = new Set();
  let swallowStart = null; // mando cuyo Start ya se usó para sumarse
  const pollJoin = (root) => {
    const open = root === screens.select && lobbyOpen() && document.getElementById('startGate').matches('.hidden, .leaving');
    for (const pad of navigator.getGamepads?.() || []) {
      if (!pad?.connected) continue;
      const down = Boolean(pad.buttons[9]?.pressed);
      if (open && down && !startHeld.has(pad.index) && state.seats.length < 4 && !state.seats.some((s) => s.index === pad.index)) {
        swallowStart = pad.index;
        joinSeat({ type: 'pad', index: pad.index });
      }
      if (down) startHeld.add(pad.index);
      else startHeld.delete(pad.index);
    }
  };
  const step = () => {
    const root = getActiveMenuRoot();
    pollJoin(root);
    if (!root || game.input.isListeningForRemap) {
      clearFocus();
      showHint(null);
      lastRoot = null;
      // Lo que se venía apretando en la pelea no cuenta como pulsación nueva en el menú
      const held = game.input.anyGamepad();
      prevConfirm = Boolean(held?.buttons[0]?.pressed);
      prevBack = Boolean(held?.buttons[1]?.pressed);
      prevExtra = Object.fromEntries(EXTRA.map((i) => [i, Boolean(held?.buttons[i]?.pressed)]));
      requestAnimationFrame(step);
      return;
    }

    const gp = game.input.resolvePlayerGamepad(0) || game.input.anyGamepad();
    if (!gp) {
      if (!keyboardNav) clearFocus();
      showHint(null);
      requestAnimationFrame(step);
      return;
    }

    const axX = gp.axes[0] || 0;
    const axY = gp.axes[1] || 0;
    // Al cerrarse el desplegable el foco vuelve a su selector
    if (returnTo && !openDropdownRoot()) {
      clearFocus();
      if (returnTo.isConnected) setFocused(returnTo);
      returnTo = null;
    }
    restoreFocus(root);
    const scrollY = gp.axes[3] || 0;
    if (Math.abs(scrollY) > 0.25) scrollerFor(root)?.scrollBy(0, scrollY * 22);

    const up = Boolean(gp.buttons[12]?.pressed) || axY < -0.68;
    const down = Boolean(gp.buttons[13]?.pressed) || axY > 0.68;
    const left = Boolean(gp.buttons[14]?.pressed) || axX < -0.68;
    const right = Boolean(gp.buttons[15]?.pressed) || axX > 0.68;
    const confirm = Boolean(gp.buttons[0]?.pressed);
    const back = Boolean(gp.buttons[1]?.pressed);

    const dir = up ? 'up' : down ? 'down' : left ? 'left' : right ? 'right' : null;
    const now = performance.now();
    const list = getFocusables(root);

    if (focusedEl && !list.includes(focusedEl)) {
      clearFocus();
    }
    showHint(openDropdownRoot() || !document.getElementById('startGate').matches('.hidden, .leaving') ? null : root);
    // Menú nuevo (o se perdió el foco): se marca la opción principal
    if (!openDropdownRoot() && root !== lastRoot) {
      lastRoot = root;
      clearFocus();
    }
    if (!focusedEl && !openDropdownRoot() && list.length) setFocused(defaultFocus(root, list));

    const pressed = Object.fromEntries(EXTRA.map((i) => [i, Boolean(gp.buttons[i]?.pressed)]));
    const tapped = (i) => pressed[i] && !prevExtra[i];
    if (!openDropdownRoot()) {
      if (tapped(4)) jumpZone(root, list, -1);
      else if (tapped(5)) jumpZone(root, list, 1);
      else if (tapped(6) || tapped(7)) for (let n = 0; n < 4; n++) moveFocus(tapped(6) ? 'up' : 'down', list.filter((el) => el.matches('.poke-card, .shop-card button')));
      else if (tapped(2)) equipAction(root, list);
      else if (tapped(3)) randomAction(root);
      else if (!pressed[9] && prevExtra[9]) {
        if (swallowStart !== gp.index) startAction(root);
        swallowStart = null;
      }
    }
    prevExtra = pressed;

    if (dir) {
      if (dir !== lastDir || now >= nextMoveAt) {
        // En un control deslizante, izquierda y derecha cambian el valor
        if (focusedEl?.type === 'range' && (dir === 'left' || dir === 'right')) {
          focusedEl[dir === 'right' ? 'stepUp' : 'stepDown'](5);
          focusedEl.dispatchEvent(new Event('input', { bubbles: true }));
          focusedEl.dispatchEvent(new Event('change', { bubbles: true }));
        } else {
          moveFocus(dir, list);
        }
        nextMoveAt = now + (dir !== lastDir ? 260 : 145);
        lastDir = dir;
      }
    } else {
      lastDir = null;
    }

    if (confirm && !prevConfirm) {
      if (!focusedEl && list.length > 0) {
        setFocused(list[0]);
      } else if (focusedEl) {
        if (focusedEl.tagName === 'SELECT') {
          const select = focusedEl;
          if (openDropdown(select)) {
            clearFocus();
            setFocused(openDropdownRoot().querySelector('.selected:not(:disabled)') || openDropdownRoot().querySelector('button:not(:disabled)'));
            lastMark = markOf(select);
            returnTo = select;
          }
        } else {
          focusedEl.click();
        }
      }
    }

    if (back && !prevBack) {
      goBackInMenu();
    }

    prevConfirm = confirm;
    prevBack = back;
    requestAnimationFrame(step);
  };

  requestAnimationFrame(step);
}

init();

// Interfaz Poke-BattleArena:
// - 16 LÃ­neas Evolutivas (44 formas GBA): comienzas con un PokÃ©mon aleatorio en Fase BÃ¡sica y evolucionas jugando
// - 6 Estadios PokÃ©mon dinÃ¡micos por Tipo + desmoronamiento a los 15s
// - Salas Online en tiempo real (1v1, 2v2, 3v3) con link de invitaciÃ³n
// - Soporte completo para PC (Teclado/Joystick) y Celular (controles tÃ¡ctiles).

import {
  POKEMON_ROSTER,
  POKEMON_LINES,
  getPokemonById,
  getLineById,
  getPokemonByLineAndStage,
} from './data/pokemon.js';
import { STAGES } from './data/stages.js';
import { ACTION_LABELS, formatKeyCode, formatGamepadBinding } from './engine/input.js';
import { progression } from './engine/progression.js';
import { RumbleGame } from './engine/game.js';
import { RoomClient } from './net/roomClient.js';
import { audio } from './engine/audio.js';

function pickRandomCpuRival(excludeLineId, playerStage = 0) {
  const maxAllowed = Math.min(2, playerStage + 1);
  const pool = POKEMON_LINES.filter((l) => l.lineId !== excludeLineId && l.lineId !== 'mewtwo');
  const line = pool[Math.floor(Math.random() * pool.length)] || POKEMON_LINES[0];
  const minSt = Math.max(0, playerStage - 1);
  const maxSt = Math.min(line.stages.length - 1, maxAllowed);
  const stageIdx = minSt + Math.floor(Math.random() * (maxSt - minSt + 1));
  return {
    lineId: line.lineId,
    form: getPokemonByLineAndStage(line.lineId, stageIdx),
  };
}

const WELCOME_SEEN_KEY = 'poke_battlearena_welcomed_v1';
const starterLineId = getLineById(progression.getRandomUnlockedId()).lineId;
const isTouchDevice = 'ontouchstart' in window || navigator.maxTouchPoints > 0;
const initialCpuPick = pickRandomCpuRival(starterLineId, 0);

const state = {
  screen: 'title',
  mode: 'cpu', // 'arcade' | 'cpu' | 'pvp' | 'spectate' | 'online'
  activePickSlot: 1,
  p1Id: starterLineId, // lineId
  p2Id: initialCpuPick.lineId, // lineId
  p2FormOverride: initialCpuPick.form,
  cpuRandomRival: true,
  p1Shiny: false,
  p2Shiny: false,
  stageId: 'indigo',
  waitingRemap: null,
  lockNoticeTimer: null,
  touchMode: isTouchDevice ? 'on' : 'auto', // 'auto' | 'on' | 'off'
  isOnlineMatch: false,
};

const screens = {
  title: document.getElementById('screenTitle'),
  select: document.getElementById('screenSelect'),
  stage: document.getElementById('screenStage'),
  battle: document.getElementById('screenBattle'),
};

const modals = {
  welcome: document.getElementById('modalWelcome'),
  pause: document.getElementById('modalPause'),
  victory: document.getElementById('modalVictory'),
  arcadeNext: document.getElementById('modalArcadeNext'),
  controls: document.getElementById('modalControls'),
  online: document.getElementById('modalOnline'),
};

function getGbaIdleUrl(pokeId, isShiny = false) {
  return `./assets/pmd/${isShiny ? `${pokeId}_shiny` : pokeId}_idle.png`;
}

function getGbaPortraitUrl(pokeId, isShiny = false) {
  return `./assets/pixel/${isShiny ? `${pokeId}_shiny` : pokeId}_icon.png`;
}

function getActiveFormForLine(lineOrFormId) {
  return progression.getCurrentForm(lineOrFormId);
}

let togglePauseModalFn = () => {};

const roomClient = new RoomClient({
  onConnectionChange: (ok) => {
    const msgEl = document.getElementById('onlineStatusMsg');
    if (msgEl && !ok && roomClient.room) {
      msgEl.textContent = 'âš ï¸ ConexiÃ³n con el servidor interrumpida. Reintentando...';
    }
  },
  onRoomState: (room) => renderOnlineLobby(room),
  onRoomError: (errMsg) => {
    document.getElementById('onlineStatusMsg').textContent = `âŒ ${errMsg}`;
  },
  onMatchStarted: (room, lineup) => startOnlineMatchFromRoom(room, lineup),
  onGuestInput: (clientId, pkt) => game.receiveRemoteGuestInput(clientId, pkt),
  onHostState: (pkt) => game.applyNetStatePacket(pkt),
  onMatchEnd: (res) => handleRemoteMatchEnd(res),
  onPlayerLeft: (clientId) => {
    game.markRemoteClientDisconnected(clientId);
    game.vfx.spawnText(640, 180, 'Un jugador saliÃ³ (CPU toma control)', '#fde047', 0.9);
  },
  onHostDisconnected: () => {
    if (state.screen === 'battle') {
      game.stop();
      showScreen('title');
      modals.online.classList.remove('hidden');
      document.getElementById('onlineConnectView').classList.remove('hidden');
      document.getElementById('onlineLobbyView').classList.add('hidden');
      document.getElementById('onlineStatusMsg').textContent = 'âš ï¸ El anfitriÃ³n cerrÃ³ la sala.';
    }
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
      document.getElementById('arcadeNextTitle').textContent = info.isBoss
        ? 'âš ï¸ Â¡JEFE FINAL!'
        : `Â¡VICTORIA! COMBATE ${info.nextFight} DE ${info.totalFights}`;
      document.getElementById('arcadeNextDesc').textContent = `Siguiente rival: ${info.nextOpponent.name}`;
      modals.arcadeNext.classList.remove('hidden');
      setTimeout(() => {
        modals.arcadeNext.classList.add('hidden');
      }, 1750);
    },
    onMatchEnd: (result) => {
      showVictoryModal(result);
    },
  }
);

function showVictoryModal(result) {
  const winnerId = result.winnerFighter.data.id;
  document.getElementById('victorySpriteImg').src = getGbaIdleUrl(winnerId, result.winnerFighter.isShiny);

  const tagEl = document.getElementById('victoryTag');
  const titleEl = document.getElementById('victoryTitle');
  const scoreEl = document.getElementById('victoryScore');
  const evoBanner = document.getElementById('victoryEvoBanner');

  if (result.isArcadeChampion) {
    tagEl.textContent = 'ðŸ† Â¡CAMPEÃ“N DEL MODO ARCADE! ðŸ†';
    titleEl.textContent = `Â¡${result.winnerFighter.data.name.toUpperCase()} CONQUISTÃ“ LA LIGA!`;
  } else if (result.teamSize > 1) {
    const teamLabel = result.winnerTeam === 0 ? 'EQUIPO AZUL' : 'EQUIPO ROJO';
    tagEl.textContent = `âš¡ VICTORIA ${result.teamSize}vs${result.teamSize} âš¡`;
    titleEl.textContent = `Â¡GANA ${teamLabel}! (MVP: ${result.winnerFighter.name})`;
  } else {
    const slotTag =
      result.mode === 'pvp'
        ? `JUGADOR ${result.winnerTeam + 1}`
        : result.winnerTeam === 0
          ? 'EQUIPO AZUL'
          : 'CPU / ROJO';
    tagEl.textContent = `âš¡ VICTORIA PARA ${slotTag} âš¡`;
    titleEl.textContent = `Â¡${result.winnerFighter.name.toUpperCase()} GANA!`;
  }
  scoreEl.textContent = `Marcador de Rondas: ${result.wins[0]} - ${result.wins[1]}`;

  // Otorgar XP de evoluciÃ³n al PokÃ©mon usado por el jugador local
  if (state.mode !== 'spectate') {
    const usedLineId = result.localFighter?.data?.lineId || state.p1Id;
    const xpRes = progression.recordBattleExperience(usedLineId, {
      won: Boolean(result.localWon),
      roundsWon: result.localRoundsWon || 0,
      kos: result.localKos || 0,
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
    if (xpRes.evolved) {
      parts.push(
        `âœ¨ <strong>Â¡EVOLUCIÃ“N!</strong> ${xpRes.fromForm.name} evolucionÃ³ a <strong>${xpRes.toForm.name}</strong> (+${xpRes.xpGained} XP)`
      );
    } else if (xpRes.status.isMaxStage) {
      parts.push(`â­ ${xpRes.status.currentForm.name} ganÃ³ +${xpRes.xpGained} XP (Fase mÃ¡xima)`);
    } else {
      parts.push(
        `ðŸ“ˆ ${xpRes.status.currentForm.name} ganÃ³ +${xpRes.xpGained} XP (${xpRes.status.xpCurrentTier}/${xpRes.status.xpTargetTier} para ${xpRes.status.nextForm.name})`
      );
    }

    if (xpRes.unlockedNewPokemon) {
      parts.push(
        `ðŸŽ‰ <strong>Â¡NUEVO POKÃ‰MON DESBLOQUEADO!</strong> Conseguiste a <strong>${xpRes.unlockedNewPokemon.name}</strong> (${xpRes.unlockedToday}/${xpRes.dailyLimit} de hoy)`
      );
    } else if (progression.getRemainingToday() > 0) {
      parts.push(`ðŸŽ Te quedan ${progression.getRemainingToday()} desbloqueos por jugar hoy.`);
    }

    evoBanner.innerHTML = parts.join('<br/>');
    buildRosterGrid();
    refreshSelectionUI();
  } else {
    evoBanner.classList.add('hidden');
  }

  document.getElementById('btnRematch').classList.toggle('hidden', state.isOnlineMatch);
  modals.victory.classList.remove('hidden');
}

function handleRemoteMatchEnd(res) {
  if (game.netRole !== 'guest') return;
  const localF = game.fighters.find((f) => f.isLocalPlayer) || game.fighters[0];
  const mvpForm = getPokemonById(res.mvpPokeId);
  showVictoryModal({
    winnerTeam: res.winnerTeam,
    teamSize: res.teamSize,
    winnerFighter: { data: mvpForm, name: res.mvpName || mvpForm.name, isShiny: res.mvpShiny },
    localFighter: localF,
    localWon: localF ? localF.team === res.winnerTeam : false,
    localRoundsWon: localF ? res.wins[localF.team] : 0,
    localKos: 0,
    wins: res.wins,
    mode: 'online',
  });
}

function showScreen(name) {
  if (name !== 'stage') {
    stopStagePreviewLoop();
  }
  state.screen = name;
  Object.entries(screens).forEach(([key, el]) => {
    el.classList.toggle('active', key === name);
  });
  Object.values(modals).forEach((m) => m.classList.add('hidden'));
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
      ? 'ðŸ“± TÃ¡ctil ON'
      : state.touchMode === 'off'
        ? 'ðŸ“± TÃ¡ctil OFF'
        : 'ðŸ“± TÃ¡ctil';
  btn.classList.toggle('active', state.touchMode === 'on' || (state.touchMode === 'auto' && isTouchDevice));
}

function buildHeroShowcase() {
  const wrap = document.getElementById('heroShowcase');
  wrap.innerHTML = '';

  const unlockedFirst = getLineById(progression.getRandomUnlockedId()).lineId;
  const ordered = [
    getLineById(unlockedFirst),
    ...POKEMON_LINES.filter((l) => l.lineId !== unlockedFirst),
  ].slice(0, 10);

  ordered.forEach((line, idx) => {
    const activeForm = progression.getCurrentForm(line.lineId);
    const img = document.createElement('img');
    img.src = getGbaIdleUrl(activeForm.id);
    img.alt = activeForm.name;
    img.className = `hero-sprite-item ${idx >= 5 ? 'flip-right' : ''}`;
    img.title = progression.isUnlocked(line.lineId)
      ? `${activeForm.name} (Desbloqueado)`
      : `${activeForm.name} (Desbloqueo diario)`;
    wrap.appendChild(img);
  });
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

  const remToday = progression.getRemainingToday();
  const daysLeft = progression.getDaysUntilUnlock(form.lineId);
  const whenTxt =
    remToday > 0
      ? `Â¡Juega combates hoy para desbloquear nuevos PokÃ©mon! (te quedan ${remToday} hoy)`
      : daysLeft <= 1
        ? 'Cupo de 5/5 de hoy completo â€” Vuelve maÃ±ana'
        : `Disponible en ${daysLeft} dÃ­as (5 por dÃ­a jugando)`;
  banner.classList.remove('new-unlock');
  banner.classList.add('warn-lock');
  txt.textContent = `ðŸ”’ ${form.name} bloqueado â€” ${whenTxt}`;

  if (state.lockNoticeTimer) clearTimeout(state.lockNoticeTimer);
  state.lockNoticeTimer = setTimeout(() => {
    updateDailyBannerDefault();
  }, 3100);
}

function buildRosterGrid() {
  const grid = document.getElementById('rosterGrid');
  grid.innerHTML = '';

  for (const line of POKEMON_LINES) {
    const form = progression.getCurrentForm(line.lineId);
    const card = document.createElement('button');
    card.type = 'button';
    card.className = 'poke-card';
    card.dataset.id = line.lineId;

    const thumb = document.createElement('img');
    thumb.src = getGbaPortraitUrl(form.id);
    thumb.alt = form.name;
    thumb.className = 'poke-card-thumb';
    thumb.id = `thumb-${line.lineId}`;

    const meta = document.createElement('div');
    meta.className = 'poke-card-meta';
    meta.id = `meta-${line.lineId}`;

    const badges = document.createElement('div');
    badges.className = 'sel-badges';
    badges.id = `badges-${line.lineId}`;

    card.appendChild(thumb);
    card.appendChild(meta);
    card.appendChild(badges);

    card.addEventListener('click', () => {
      const unlocked = progression.isUnlocked(line.lineId);
      if (!unlocked) {
        flashLockedNotice(form);
        return;
      }

      if (state.activePickSlot === 1) {
        state.p1Id = line.lineId;
        if (roomClient.room) {
          roomClient.updateFighter({
            pokeId: progression.getCurrentForm(line.lineId).id,
            isShiny: state.p1Shiny,
          });
        } else if (state.mode === 'pvp') {
          state.activePickSlot = 2;
        }
      } else {
        state.p2Id = line.lineId;
        state.cpuRandomRival = false;
        const p1Stage = progression.getCurrentForm(state.p1Id).evoStage || 0;
        const lineP2 = getLineById(line.lineId);
        const clamped = Math.min(lineP2.stages.length - 1, p1Stage + 1);
        state.p2FormOverride = getPokemonByLineAndStage(line.lineId, Math.min(progression.getCurrentForm(line.lineId).evoStage || 0, clamped));
      }
      refreshSelectionUI();
    });

    grid.appendChild(card);
  }
}

function buildStageGrid() {
  const grid = document.getElementById('stageGrid');
  grid.innerHTML = '';

  for (const st of STAGES) {
    const card = document.createElement('button');
    card.type = 'button';
    card.className = 'stage-card';
    card.dataset.id = st.id;
    card.innerHTML = `
      <span class="stage-badge" style="color:${st.accent}; border:1px solid ${st.accent}66">${st.badge}</span>
      <span class="stage-name">${st.name}</span>
      <span class="stage-sub">${st.subtitle}</span>
    `;
    card.addEventListener('mouseenter', () => {
      renderStagePreview(st);
    });
    card.addEventListener('click', () => {
      state.stageId = st.id;
      refreshSelectionUI();
      renderStagePreview(st);
    });
    grid.appendChild(card);
  }

  const lobbyStageSel = document.getElementById('selLobbyStage');
  lobbyStageSel.innerHTML = STAGES.map((st) => `<option value="${st.id}">${st.name}</option>`).join('');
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
  if (descEl) descEl.textContent = `${st.subtitle} â€” ${st.hazardDesc}`;

  const p1Form = progression.getCurrentForm(state.p1Id);
  const p2Form = state.p2FormOverride || progression.getCurrentForm(state.p2Id);

  if (!stagePreviewState || stagePreviewState.stage.id !== st.id) {
    game.renderer3D.buildStage(st);
    const platforms = st.platforms.map((p) => ({ ...p, baseX: p.x, baseY: p.y, dx: 0 }));
    const mockFighters = [
      {
        slot: 0,
        team: 0,
        data: p1Form,
        isShiny: state.p1Shiny,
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
  const p1Form = progression.getCurrentForm(state.p1Id);
  const p2Form = state.p2FormOverride || progression.getCurrentForm(state.p2Id);
  const bar = document.getElementById('stageMatchupBar');
  if (bar) {
    bar.innerHTML = `
      <img src="${getGbaPortraitUrl(p1Form.id, state.p1Shiny)}" alt="${p1Form.name}" />
      <span>${p1Form.name}</span>
      <strong>VS</strong>
      <span>${p2Form.name}</span>
      <img src="${getGbaPortraitUrl(p2Form.id, state.p2Shiny)}" alt="${p2Form.name}" />
    `;
  }
  showScreen('stage');
  renderStagePreview();
}

function renderFighterInfoPanel(containerId, lineOrFormId, playerKey = 'p1', isShiny = false, allowEvoPick = true) {
  const evoStatus = progression.getEvolutionStatus(lineOrFormId);
  const poke = allowEvoPick ? evoStatus.currentForm : getPokemonById(lineOrFormId);
  const bs = poke.baseStats;
  const el = document.getElementById(containerId);
  const ultStyleTag = poke.moves.ultimate.style === 'melee' ? 'Cerca' : 'Disparo';

  const evoChipsHtml = allowEvoPick
    ? evoStatus.line.stages
        .map((st, idx) => {
          const unlocked = idx <= evoStatus.maxStage;
          const active = idx === evoStatus.activeStage;
          return `<button type="button" class="evo-stage-chip ${active ? 'active' : ''} ${unlocked ? '' : 'locked'}" data-evo-line="${evoStatus.lineId}" data-evo-idx="${idx}" title="${unlocked ? `Usar ${st.name}` : `Desbloquea con ${st.xpRequired} XP`}">${unlocked ? '' : 'ðŸ”’ '}${st.name}</button>`;
        })
        .join('')
    : '';

  const evoXpText = evoStatus.isMaxStage
    ? `â­ Fase Final`
    : `XP ${evoStatus.xpCurrentTier}/${evoStatus.xpTargetTier} â†’ ${evoStatus.nextForm.name}`;

  el.innerHTML = `
    <h3>
      <span>${poke.name}${isShiny ? ' âœ¨' : ''}</span>
      <span class="mini-tag">${poke.typeLabel}</span>
    </h3>
    ${
      allowEvoPick
        ? `<div class="evo-box">
             <div class="evo-chain-row">${evoChipsHtml}</div>
             <div class="evo-xp-label">${evoXpText}</div>
             <div class="evo-xp-track"><div class="evo-xp-fill" style="width:${evoStatus.progressPct}%"></div></div>
           </div>`
        : `<div class="preview-role">${poke.role}</div>`
    }
    <div class="simple-stats-pills">
      <span>â¤ï¸ ${poke.hp}</span>
      <span>âš”ï¸ ${bs.atk}</span>
      <span>âœ¨ ${bs.spa}</span>
      <span>âš¡ ${bs.spe}</span>
    </div>
    <div class="passive-box" title="${poke.passive.desc}"><strong>âœ¦ ${poke.passive.name}</strong></div>
    <div class="moves-list">
      <div class="move-row ult" title="${poke.moves.ultimate.desc}"><strong>â˜… ${poke.moves.ultimate.name}</strong> <span class="move-power-tag">${ultStyleTag}</span></div>
    </div>
  `;

  if (allowEvoPick) {
    el.querySelectorAll('.evo-stage-chip:not(.locked)').forEach((btn) => {
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        const lId = btn.dataset.evoLine;
        const idx = Number(btn.dataset.evoIdx);
        progression.setSelectedStage(lId, idx);
        if (roomClient.room) {
          roomClient.updateFighter({ pokeId: progression.getCurrentForm(lId).id, isShiny: state.p1Shiny });
        }
        refreshSelectionUI();
      });
    });
  }
}

function ensureValidUnlockedSelections() {
  state.p1Id = getLineById(state.p1Id).lineId;
  state.p2Id = getLineById(state.p2Id).lineId;
  if (!progression.isUnlocked(state.p1Id)) {
    state.p1Id = getLineById(progression.getRandomUnlockedId()).lineId;
  }
  if (state.mode === 'pvp' && !progression.isUnlocked(state.p2Id)) {
    const unlocked = progression.getUnlockedIds();
    state.p2Id = unlocked.find((id) => id !== state.p1Id) || unlocked[0];
  }
}

function refreshSelectionUI() {
  ensureValidUnlockedSelections();
  if (!state.lockNoticeTimer) {
    updateDailyBannerDefault();
  }

  const modeNames = {
    arcade: 'ðŸ† MODO ARCADE',
    cpu: 'âš”ï¸ 1J VS CPU',
    pvp: 'ðŸŽ® 1J VS 2J LOCAL',
    spectate: 'ðŸ¿ CPU VS CPU',
    online: 'ðŸŒ SALA ONLINE',
  };
  document.getElementById('selectModeBadge').textContent = modeNames[state.mode] || 'âš”ï¸ COMBATE';

  const isArcade = state.mode === 'arcade';
  const isPvp = state.mode === 'pvp';
  const isOnlinePick = Boolean(roomClient.room);

  document.getElementById('slotLabelP2').textContent = isArcade
    ? 'JEFE FINAL'
    : isPvp
      ? 'JUGADOR 2'
      : 'RIVAL CPU';

  document.getElementById('btnPickForP2').classList.toggle('hidden', isArcade || isOnlinePick);
  document.getElementById('optTeamSizeWrap').classList.toggle('hidden', isArcade || isOnlinePick);
  document.getElementById('optDiffWrap').classList.toggle('hidden', isPvp || isArcade || isOnlinePick);
  document.getElementById('optRoundsWrap').classList.toggle('hidden', isArcade || isOnlinePick);

  if (isArcade) {
    state.activePickSlot = 1;
    state.p2Id = 'mewtwo';
  }
  if (isOnlinePick) {
    state.activePickSlot = 1;
  }

  document.getElementById('pickingLabel').innerHTML =
    state.activePickSlot === 1
      ? 'Turno: <strong>J1</strong>'
      : `Turno: <strong>${isPvp ? 'J2' : 'RIVAL'}</strong>`;

  document.getElementById('btnStartFight').textContent = isOnlinePick
    ? 'âœ” CONFIRMAR POKÃ‰MON'
    : isArcade
      ? 'âš¡ Â¡PELEAR! âš¡'
      : 'ðŸŸï¸ ELEGIR ESTADIO â†’';

  document.getElementById('btnPickForP1').classList.toggle('active', state.activePickSlot === 1);
  document.getElementById('btnPickForP2').classList.toggle('active', state.activePickSlot === 2);
  document.getElementById('slotCardP1').classList.toggle('active-slot', state.activePickSlot === 1);
  document.getElementById('slotCardP2').classList.toggle('active-slot', state.activePickSlot === 2);

  const remToday = progression.getRemainingToday();
  document.querySelectorAll('.poke-card').forEach((card) => {
    const lineId = card.dataset.id;
    const form = progression.getCurrentForm(lineId);
    const unlocked = progression.isUnlocked(lineId);
    const daysLeft = progression.getDaysUntilUnlock(lineId);
    const isP1 = lineId === state.p1Id;
    const isP2 = !isArcade && !isOnlinePick && lineId === state.p2Id;

    card.classList.toggle('locked', !unlocked);
    card.classList.toggle('sel-p1', isP1);
    card.classList.toggle('sel-p2', isP2);

    const thumbEl = document.getElementById(`thumb-${lineId}`);
    if (thumbEl) thumbEl.src = getGbaPortraitUrl(form.id);

    const lockPillTxt = remToday > 0 ? 'ðŸ”’ Juega' : `ðŸ”’ +${daysLeft}d`;
    const metaWrap = document.getElementById(`meta-${lineId}`);
    if (metaWrap) {
      metaWrap.innerHTML = `<span class="poke-name">${form.name}</span>`;
    }

    const badgeWrap = document.getElementById(`badges-${lineId}`);
    badgeWrap.innerHTML =
      (!unlocked && !isP2 ? `<span class="lock-day-pill">${lockPillTxt}</span>` : '') +
      (isP1 ? '<span class="sel-badge p1">J1</span>' : '') +
      (isP2 ? `<span class="sel-badge p2">${isPvp ? 'J2' : 'CPU'}</span>` : '');
  });

  document.querySelectorAll('.stage-card').forEach((card) => {
    card.classList.toggle('selected', card.dataset.id === state.stageId);
  });

  document.getElementById('btnShinyP1').classList.toggle('active', state.p1Shiny);
  document.getElementById('btnShinyP2').classList.toggle('active', state.p2Shiny);
  document.getElementById('btnShinyP2').classList.toggle('hidden', isArcade);

  const p1Form = progression.getCurrentForm(state.p1Id);
  let p2Form = isArcade ? getPokemonById('mewtwo') : state.p2FormOverride || progression.getCurrentForm(state.p2Id);
  if (!isArcade && !isPvp) {
    const maxStage = Math.min(getLineById(state.p2Id).stages.length - 1, (p1Form.evoStage || 0) + 1);
    if ((p2Form.evoStage || 0) > maxStage) {
      p2Form = getPokemonByLineAndStage(state.p2Id, maxStage);
    }
  }

  document.getElementById('previewSpriteP1').src = getGbaIdleUrl(p1Form.id, state.p1Shiny);
  document.getElementById('previewSpriteP2').src = getGbaIdleUrl(p2Form.id, isArcade ? true : state.p2Shiny);

  renderFighterInfoPanel('previewInfoP1', state.p1Id, 'p1', state.p1Shiny, true);
  renderFighterInfoPanel('previewInfoP2', p2Form.id, isPvp ? 'p2' : 'p1', isArcade ? true : state.p2Shiny, isPvp);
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

function renderOnlineLobby(room) {
  if (!room) return;
  document.getElementById('onlineConnectView').classList.add('hidden');
  document.getElementById('onlineLobbyView').classList.remove('hidden');
  document.getElementById('lblRoomCode').textContent = room.code;

  const isHost = roomClient.isHost();
  const teamSizeSel = document.getElementById('selLobbyTeamSize');
  const stageSel = document.getElementById('selLobbyStage');
  const timeSel = document.getElementById('selLobbyTime');

  teamSizeSel.value = String(room.teamSize);
  stageSel.value = room.stageId;
  timeSel.value = String(room.timeLimit || 150);
  teamSizeSel.disabled = !isHost;
  stageSel.disabled = !isHost;
  timeSel.disabled = !isHost;
  document.getElementById('btnLobbyStart').classList.toggle('hidden', !isHost);

  const myForm = progression.getCurrentForm(state.p1Id);
  document.getElementById('lobbyMyPokeName').textContent = `${myForm.name}${state.p1Shiny ? ' âœ¨' : ''}`;

  const renderTeamList = (teamIdx, containerId) => {
    const el = document.getElementById(containerId);
    const members = room.members.filter((m) => m.team === teamIdx);
    const items = [];
    for (let i = 0; i < room.teamSize; i++) {
      const m = members[i];
      if (m) {
        const pf = getPokemonById(m.pokeId);
        const meTag = m.clientId === roomClient.clientId ? ' (TÃº)' : '';
        const hostTag = m.isHost ? ' ðŸ‘‘' : '';
        items.push(`
          <div class="lobby-slot-item">
            <img src="${getGbaPortraitUrl(pf.id, m.isShiny)}" alt="${pf.name}" />
            <span><strong>${m.name}${hostTag}${meTag}</strong> â€” ${pf.name}${m.isShiny ? ' âœ¨' : ''}</span>
          </div>
        `);
      } else {
        items.push(`
          <div class="lobby-slot-item" style="opacity:0.65">
            <span>ðŸ¤– CPU Aliado (Se llena automÃ¡tico)</span>
          </div>
        `);
      }
    }
    el.innerHTML = items.join('');
  };

  renderTeamList(0, 'lobbyTeamBlue');
  renderTeamList(1, 'lobbyTeamRed');
}

function buildOnlineLineup(room) {
  const hostForm = getPokemonById(room.members[0]?.pokeId || 'charmander');
  const targetEvo = hostForm.evoStage || 0;
  const usedLineIds = new Set(room.members.map((m) => getPokemonById(m.pokeId).lineId));
  const extraLines = POKEMON_LINES.filter((l) => !usedLineIds.has(l.lineId) && l.lineId !== 'mewtwo');
  extraLines.sort(() => Math.random() - 0.5);
  let cursor = 0;
  const nextBot = () => {
    const line = extraLines[cursor++ % extraLines.length] || POKEMON_LINES[0];
    const maxStage = Math.min(line.stages.length - 1, targetEvo + 1);
    const minStage = Math.max(0, targetEvo - 1);
    const stIdx = minStage + Math.floor(Math.random() * (maxStage - minStage + 1));
    return getPokemonByLineAndStage(line.lineId, stIdx).id;
  };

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
          label: m.name,
          clientId: m.clientId,
          control: m.clientId === room.hostId ? 'local0' : 'remote',
        });
      } else {
        lineup.push({
          team: teamIdx,
          pokeId: nextBot(),
          isShiny: Math.random() < 0.08,
          label: teamIdx === 0 ? `CPU A${i + 1}` : `CPU R${i + 1}`,
          control: 'cpu',
        });
      }
    }
  });
  return lineup;
}

function startOnlineMatchFromRoom(room, rawLineup) {
  state.mode = 'online';
  state.isOnlineMatch = true;
  const isHost = room.hostId === roomClient.clientId;
  const lineup = rawLineup.map((entry) => ({
    ...entry,
    isLocalPlayer: entry.clientId === roomClient.clientId,
  }));

  refreshDockKeyLabels();
  showScreen('battle');

  game.startMatch({
    mode: 'online',
    netRole: isHost ? 'host' : 'guest',
    localClientId: roomClient.clientId,
    teamSize: room.teamSize,
    stageId: room.stageId,
    roundsToWin: room.roundsToWin || 2,
    itemsEnabled: room.itemsEnabled !== undefined ? room.itemsEnabled : true,
    timeLimit: room.timeLimit || 150,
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
    const names = pads.map((p) => p.shortName).join(' â€¢ ');
    topBtn.textContent = `ðŸŽ® Mando (${pads.length})`;
    topBtn.classList.add('connected');
    modalBanner.textContent = `ðŸŽ® Joystick activo (${pads.length}): ${names} â€” Haz clic en cualquier botÃ³n morado [ðŸŽ®] para mapearlo.`;
    modalBanner.classList.add('connected');
    welcomeNote.innerHTML = `ðŸŽ® <strong>Mando detectado (${names}):</strong> Listo para jugar o mapear.`;
  } else {
    topBtn.textContent = 'ðŸŽ® Mando';
    topBtn.classList.remove('connected');
    modalBanner.textContent =
      'ðŸŽ® Conecta un Joystick USB/Bluetooth y pulsa un botÃ³n para detectarlo. Mapea botones, gatillos, cruceta o sticks.';
    modalBanner.classList.remove('connected');
    welcomeNote.innerHTML =
      'ðŸŽ® Compatible con PC, Celular tÃ¡ctil y cualquier Joystick USB/Bluetooth.';
  }

  refreshDockKeyLabels();
}

function refreshDockKeyLabels() {
  const c1 = game.input.controls.p1;
  const g1 = game.input.gpControls.p1;
  const hasGp = game.input.getConnectedGamepads().length > 0;

  document.getElementById('dockMoveKeys').textContent = hasGp
    ? `${formatKeyCode(c1.left)}${formatKeyCode(c1.up)}${formatKeyCode(c1.down)}${formatKeyCode(c1.right)} / ðŸŽ® Stick`
    : `${formatKeyCode(c1.left)} ${formatKeyCode(c1.up)} ${formatKeyCode(c1.down)} ${formatKeyCode(c1.right)}`;
  document.getElementById('dockPhysKey').textContent = hasGp
    ? `${formatKeyCode(c1.physical)} / ðŸŽ® ${formatGamepadBinding(g1.physical)}`
    : formatKeyCode(c1.physical);
  document.getElementById('dockSpecKey').textContent = hasGp
    ? `${formatKeyCode(c1.special)} / ðŸŽ® ${formatGamepadBinding(g1.special)}`
    : formatKeyCode(c1.special);
  const grabEl = document.getElementById('dockGrabKey');
  if (grabEl) {
    grabEl.textContent = hasGp
      ? `${formatKeyCode(c1.grab)} / ðŸŽ® ${formatGamepadBinding(g1.grab)}`
      : formatKeyCode(c1.grab);
  }
  document.getElementById('dockGuardKey').textContent = hasGp
    ? `${formatKeyCode(c1.guard)} / ðŸŽ® ${formatGamepadBinding(g1.guard)}`
    : formatKeyCode(c1.guard);
  document.getElementById('dockUltKey').textContent = hasGp
    ? `${formatKeyCode(c1.ultimate)} / ðŸŽ® ${formatGamepadBinding(g1.ultimate)}`
    : formatKeyCode(c1.ultimate);
}

function launchBattle() {
  ensureValidUnlockedSelections();
  if (roomClient.room) {
    // Volver al lobby con el PokÃ©mon seleccionado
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

  const p1Form = progression.getCurrentForm(state.p1Id);
  let p2Form;
  if (state.mode === 'arcade') {
    p2Form = getPokemonById('mewtwo');
  } else if (state.mode === 'cpu' || state.mode === 'spectate') {
    // Contra CPU: rival aleatorio con fase mÃ¡xima +1 sobre el jugador (nunca BÃ¡sico vs Stage 2)
    if (state.cpuRandomRival || state.mode === 'spectate') {
      const randPick = pickRandomCpuRival(state.p1Id, p1Form.evoStage || 0);
      state.p2Id = randPick.lineId;
      state.p2FormOverride = randPick.form;
      state.p2Shiny = Math.random() < 0.1;
      p2Form = randPick.form;
    } else {
      p2Form = state.p2FormOverride || progression.getCurrentForm(state.p2Id);
      const maxSt = Math.min(getLineById(state.p2Id).stages.length - 1, (p1Form.evoStage || 0) + 1);
      if ((p2Form.evoStage || 0) > maxSt) {
        p2Form = getPokemonByLineAndStage(state.p2Id, maxSt);
      }
    }
  } else {
    p2Form = progression.getCurrentForm(state.p2Id);
  }

  game.startMatch({
    mode: state.mode,
    teamSize: state.mode === 'arcade' ? 1 : Number(document.getElementById('selTeamSize').value) || 1,
    p1Id: p1Form.id,
    p2Id: p2Form.id,
    p1Shiny: state.p1Shiny,
    p2Shiny: state.p2Shiny,
    stageId: state.stageId,
    difficulty: document.getElementById('selDifficulty').value,
    roundsToWin: Number(document.getElementById('selRounds').value),
    itemsEnabled: document.getElementById('selItems').value === 'true',
    timeLimit: Number(document.getElementById('selTime').value),
  });
}

let lastPortraitKeyP1 = '';
let lastPortraitKeyP2 = '';

function updateBattleHud(snap) {
  if (!snap) return;

  document.getElementById('hudTimer').textContent = snap.timeLeft;
  document.getElementById('hudRoundTag').textContent = `RONDA ${snap.roundNumber}`;

  const hasGp = game.input.getConnectedGamepads().length > 0;
  const ultKeyP1 = hasGp
    ? `${formatKeyCode(game.input.controls.p1.ultimate)} / ${formatGamepadBinding(game.input.gpControls.p1.ultimate)}`
    : formatKeyCode(game.input.controls.p1.ultimate);
  const ultKeyP2 = formatKeyCode(game.input.controls.p2.ultimate);

  const lead0 = snap.team0.find((f) => !f.isFainted) || snap.team0[0];
  const lead1 = snap.team1.find((f) => !f.isFainted) || snap.team1[0];

  updateSingleFighterHud('P1', lead0, snap.wins[0], snap.roundsToWin, ultKeyP1);
  updateSingleFighterHud('P2', lead1, snap.wins[1], snap.roundsToWin, snap.mode === 'pvp' ? ultKeyP2 : '');

  renderTeamMiniStrip('teamStripP1', snap.team0);
  renderTeamMiniStrip('teamStripP2', snap.team1);

  const localF = snap.local || lead0;
  document.getElementById('lblPhys').textContent = localF.physName;
  document.getElementById('lblSpec').textContent =
    localF.spCd > 0 ? `${localF.spName} (${localF.spCd.toFixed(1)}s)` : localF.spName;
  document.getElementById('chipSp').classList.toggle('cooldown', localF.spCd > 0);

  const ultChip = document.getElementById('chipUlt');
  ultChip.classList.toggle('ready', localF.ultReady);
  document.getElementById('lblUlt').textContent = localF.ultReady
    ? `Â¡LISTA: ${localF.ultName}!`
    : localF.ultUsed
      ? 'Ultimate usada'
      : 'Ultimate (1/4 HP)';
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
      return `
        <div class="team-mini-chip ${f.isFainted ? 'fainted' : ''}">
          <span>${f.isLocalPlayer ? 'â˜…' : ''}${f.name}</span>
          <div class="team-mini-bar"><div style="width:${pct}%"></div></div>
        </div>
      `;
    })
    .join('');
}

function updateSingleFighterHud(suffix, fSnap, winsCount, roundsToWin, keyHint) {
  if (!fSnap) return;
  document.getElementById(`hudName${suffix}`).textContent = `${fSnap.name}${fSnap.isShiny ? ' âœ¨' : ''}`;
  document.getElementById(`hudHpNum${suffix}`).textContent = `${fSnap.hp} / ${fSnap.maxHp}`;

  const pKey = `${fSnap.id}_${Boolean(fSnap.isShiny)}`;
  if (suffix === 'P1' && lastPortraitKeyP1 !== pKey) {
    lastPortraitKeyP1 = pKey;
    document.getElementById('hudPortraitImgP1').src = getGbaPortraitUrl(fSnap.id, fSnap.isShiny);
  } else if (suffix === 'P2' && lastPortraitKeyP2 !== pKey) {
    lastPortraitKeyP2 = pKey;
    document.getElementById('hudPortraitImgP2').src = getGbaPortraitUrl(fSnap.id, fSnap.isShiny);
  }

  const passiveEl = document.getElementById(`hudPassive${suffix}`);
  if (fSnap.passiveActive && fSnap.passiveBadge) {
    passiveEl.textContent = fSnap.passiveBadge;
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

  if (fSnap.ultReady) {
    ultTxt.textContent = keyHint ? `âš¡ Â¡LISTA! [${keyHint}]` : 'âš¡ Â¡ULTIMATE LISTA!';
  } else if (fSnap.ultUsed) {
    ultTxt.textContent = 'ULTIMATE USADA';
  } else {
    ultTxt.textContent = `ULTIMATE ${Math.floor(fSnap.ultCharge)}%`;
  }

  const comboEl = document.getElementById(`comboBadge${suffix}`);
  if (fSnap.combo >= 2) {
    comboEl.textContent = `${fSnap.combo} HITS`;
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
      gpBtn.textContent = `ðŸŽ® ${formatGamepadBinding(gpCfg[item.action])}`;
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
  statusEl.textContent = 'âŒ¨ï¸ Presiona la nueva tecla que deseas asignar (o ESC para cancelar)...';
  statusEl.classList.add('listening');
}

function startListeningForGamepad(playerKey, action, btnEl) {
  cancelWaitingRemap();
  state.waitingRemap = { device: 'gamepad', playerKey, action, btnEl };
  btnEl.classList.add('waiting');
  btnEl.textContent = 'ðŸŽ® Pulsa...';

  const statusEl = document.getElementById('remapStatusText');
  statusEl.textContent =
    'ðŸŽ® Pulsa cualquier botÃ³n, gatillo, cruceta o mueve un stick en tu Joystick para asignarlo (ESC para cancelar)...';
  statusEl.classList.add('listening');

  game.input.startGamepadRemap(playerKey, (newBinding) => {
    game.input.setGamepadBinding(playerKey, action, newBinding);
    state.waitingRemap = null;
    statusEl.classList.remove('listening');
    statusEl.innerHTML =
      'Haz clic en una casilla de <strong>âŒ¨ï¸ Teclado</strong> o <strong>ðŸŽ® Joystick</strong> para reasignar esa acciÃ³n. (Doble toque â† o â†’ hace Dash).';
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
    'Haz clic en una casilla de <strong>âŒ¨ï¸ Teclado</strong> o <strong>ðŸŽ® Joystick</strong> para reasignar esa acciÃ³n. (Doble toque â† o â†’ hace Dash).';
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

function bindEvents() {
  bindTouchControls();
  game.input.onGamepadChange(() => refreshGamepadBadges());
  setInterval(() => refreshGamepadBadges(), 1500);

  document.getElementById('btnTouchToggle').addEventListener('click', () => {
    state.touchMode = state.touchMode === 'auto' ? 'on' : state.touchMode === 'on' ? 'off' : 'auto';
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
      const m = btn.dataset.mode;
      if (m === 'online') {
        openOnlineModal();
        return;
      }
      roomClient.leaveRoom();
      state.mode = m;
      state.activePickSlot = 1;
      state.cpuRandomRival = m === 'cpu' || m === 'spectate';
      if (state.cpuRandomRival) {
        const p1Stage = progression.getCurrentForm(state.p1Id).evoStage || 0;
        const randPick = pickRandomCpuRival(state.p1Id, p1Stage);
        state.p2Id = randPick.lineId;
        state.p2FormOverride = randPick.form;
      }
      refreshSelectionUI();
      showScreen('select');
    });
  });

  // Eventos de Salas Online
  document.getElementById('btnCreateRoom').addEventListener('click', () => {
    const nick = document.getElementById('inpOnlineNick').value.trim() || 'AnfitriÃ³n';
    progression.setPlayerNick(nick);
    const myForm = progression.getCurrentForm(state.p1Id);
    roomClient.createRoom({
      name: nick,
      teamSize: Number(document.getElementById('selOnlineTeamSize').value) || 2,
      stageId: state.stageId,
      pokeId: myForm.id,
      isShiny: state.p1Shiny,
    });
  });

  document.getElementById('btnJoinRoom').addEventListener('click', () => {
    const code = document.getElementById('inpRoomCode').value.trim().toUpperCase();
    if (!code) {
      document.getElementById('onlineStatusMsg').textContent = 'Ingresa el cÃ³digo de la sala.';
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
      document.getElementById('lobbyHintMsg').textContent = `âœ… Link copiado: ${url}`;
    } catch {
      document.getElementById('lobbyHintMsg').textContent = `ðŸ”— Comparte este link: ${url}`;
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
    const lineup = buildOnlineLineup(roomClient.room);
    roomClient.startMatch(lineup);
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
    if (state.mode !== 'arcade' && !roomClient.room) {
      state.activePickSlot = 2;
      refreshSelectionUI();
    }
  });

  document.getElementById('slotCardP1').addEventListener('click', (e) => {
    if (e.target.id === 'btnShinyP1') return;
    state.activePickSlot = 1;
    refreshSelectionUI();
  });

  document.getElementById('slotCardP2').addEventListener('click', (e) => {
    if (e.target.id === 'btnShinyP2') return;
    if (state.mode !== 'arcade' && !roomClient.room) {
      state.activePickSlot = 2;
      refreshSelectionUI();
    }
  });

  document.getElementById('btnShinyP1').addEventListener('click', () => {
    state.p1Shiny = !state.p1Shiny;
    if (roomClient.room) {
      roomClient.updateFighter({ pokeId: progression.getCurrentForm(state.p1Id).id, isShiny: state.p1Shiny });
    }
    refreshSelectionUI();
  });

  document.getElementById('btnShinyP2').addEventListener('click', () => {
    state.p2Shiny = !state.p2Shiny;
    refreshSelectionUI();
  });

  document.getElementById('btnRandomFighters').addEventListener('click', () => {
    const unlockedIds = progression.getUnlockedIds();
    const r1 = unlockedIds[Math.floor(Math.random() * unlockedIds.length)];
    state.p1Id = r1;

    if (roomClient.room) {
      roomClient.updateFighter({ pokeId: progression.getCurrentForm(r1).id, isShiny: state.p1Shiny });
    } else if (state.mode === 'pvp') {
      const p2Pool = unlockedIds.length > 1 ? unlockedIds.filter((id) => id !== r1) : unlockedIds;
      state.p2Id = p2Pool[Math.floor(Math.random() * p2Pool.length)];
    } else if (state.mode !== 'arcade') {
      const others = POKEMON_LINES.map((l) => l.lineId).filter((id) => id !== r1);
      state.p2Id = others[Math.floor(Math.random() * others.length)];
    }
    refreshSelectionUI();
  });

  document.getElementById('btnRandomStage').addEventListener('click', () => {
    state.stageId = STAGES[Math.floor(Math.random() * STAGES.length)].id;
    refreshSelectionUI();
    renderStagePreview();
  });

  document.getElementById('btnBackToSelect').addEventListener('click', () => {
    showScreen('select');
  });

  document.getElementById('btnLaunchFromStage').addEventListener('click', launchBattle);

  document.getElementById('btnStartFight').addEventListener('click', () => {
    if (roomClient.room || state.mode === 'arcade') {
      launchBattle();
      return;
    }
    openStageSelectScreen();
  });

  const musicBtn = document.getElementById('btnToggleMusic');
  musicBtn.addEventListener('click', () => {
    const on = audio.toggleMusic();
    musicBtn.textContent = on ? 'ðŸŽµ' : 'ðŸ”‡';
    musicBtn.classList.toggle('active', on);
    if (on && state.screen !== 'battle') audio.stopMusic();
  });

  const sfxBtn = document.getElementById('btnToggleSfx');
  sfxBtn.addEventListener('click', () => {
    const on = audio.toggleSfx();
    sfxBtn.textContent = on ? 'ðŸ”Š' : 'ðŸ”ˆ';
    sfxBtn.classList.toggle('active', on);
  });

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
    if (state.isOnlineMatch) {
      modals.pause.classList.toggle('hidden');
      return;
    }
    const paused = game.togglePause();
    document.getElementById('pauseStageLabel').textContent = `${game.stage.name} â€¢ Ronda ${game.roundNumber}`;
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
  buildHeroShowcase();
  buildRosterGrid();
  buildStageGrid();
  refreshPresetCardsUI();
  refreshGamepadBadges();
  refreshSelectionUI();
  refreshDockKeyLabels();
  syncTouchControlsVisibility();
  bindEvents();

  // Si abriÃ³ un link de invitaciÃ³n (?room=CODE), abrir directamente el modal de Sala Online
  const params = new URLSearchParams(location.search);
  const inviteCode = params.get('room');
  if (inviteCode) {
    modals.welcome.classList.add('hidden');
    openOnlineModal(inviteCode);
  } else {
    let seenWelcome = false;
    try {
      seenWelcome = Boolean(localStorage.getItem(WELCOME_SEEN_KEY));
    } catch {
      seenWelcome = false;
    }
    modals.welcome.classList.toggle('hidden', seenWelcome);
  }

  initGamepadMenuNavigation();
}

// NavegaciÃ³n completa de menÃºs y modales con Joystick / Gamepad (Cruceta o Stick Izquierdo + A/B)
function initGamepadMenuNavigation() {
  let focusedEl = null;
  let lastDir = null;
  let nextMoveAt = 0;
  let prevConfirm = false;
  let prevBack = false;

  const clearFocus = () => {
    if (focusedEl) {
      focusedEl.classList.remove('gp-focus');
      focusedEl = null;
    }
  };

  const getActiveMenuRoot = () => {
    const openModal = Object.values(modals).find((m) => m && !m.classList.contains('hidden'));
    if (openModal) return openModal;
    if (state.screen === 'battle') return null;
    return screens[state.screen] || null;
  };

  const getFocusables = (root) => {
    if (!root) return [];
    const nodes = Array.from(root.querySelectorAll('button, select, input'));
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
    }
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
    }
  };

  const step = () => {
    const root = getActiveMenuRoot();
    if (!root || game.input.isListeningForRemap) {
      clearFocus();
      prevConfirm = false;
      prevBack = false;
      requestAnimationFrame(step);
      return;
    }

    const gp = game.input.resolvePlayerGamepad(0);
    if (!gp) {
      clearFocus();
      requestAnimationFrame(step);
      return;
    }

    const axX = gp.axes[0] || 0;
    const axY = gp.axes[1] || 0;
    const up = Boolean(gp.buttons[12]?.pressed) || axY < -0.55;
    const down = Boolean(gp.buttons[13]?.pressed) || axY > 0.55;
    const left = Boolean(gp.buttons[14]?.pressed) || axX < -0.55;
    const right = Boolean(gp.buttons[15]?.pressed) || axX > 0.55;
    const confirm = Boolean(gp.buttons[0]?.pressed);
    const back = Boolean(gp.buttons[1]?.pressed);

    const dir = up ? 'up' : down ? 'down' : left ? 'left' : right ? 'right' : null;
    const now = performance.now();
    const list = getFocusables(root);

    if (focusedEl && !list.includes(focusedEl)) {
      clearFocus();
    }

    if (dir) {
      if (dir !== lastDir || now >= nextMoveAt) {
        moveFocus(dir, list);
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
          focusedEl.selectedIndex = (focusedEl.selectedIndex + 1) % focusedEl.options.length;
          focusedEl.dispatchEvent(new Event('change', { bubbles: true }));
        } else {
          focusedEl.click();
        }
      }
    }

    if (back && !prevBack) {
      if (!modals.controls.classList.contains('hidden')) {
        closeControlsModal();
      } else if (!modals.welcome.classList.contains('hidden')) {
        modals.welcome.classList.add('hidden');
      } else if (!modals.online.classList.contains('hidden')) {
        modals.online.classList.add('hidden');
      } else if (!modals.pause.classList.contains('hidden')) {
        togglePauseModalFn();
      } else if (state.screen === 'stage') {
        document.getElementById('btnBackToSelect')?.click();
      } else if (state.screen === 'select') {
        document.getElementById('btnBackToTitle')?.click();
      }
    }

    prevConfirm = confirm;
    prevBack = back;
    requestAnimationFrame(step);
  };

  requestAnimationFrame(step);
}

init();

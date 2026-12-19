// Sistema de Progresión Diaria + Evolución Progresiva por Uso:
// 1. Comienzas con 1 línea Pokémon aleatoria desbloqueada.
// 2. Puedes desbloquear hasta 5 Pokémon nuevos por día progresivamente jugando combates (1 por cada combate jugado, máx. 5 por día).
// 3. Cada línea comienza en su Fase Básica y al usarla suma XP hasta evolucionar a Fase Media y Final.

import { POKEMON_LINES, getLineById, getPokemonByLineAndStage } from '../data/pokemon.js';

const UNLOCK_STORAGE_KEY = 'pokemon_rumble_daily_unlocks_v3';
const LEGACY_UNLOCK_KEY = 'pokemon_rumble_daily_unlocks_v2';
const EVO_STORAGE_KEY = 'pokemon_rumble_evo_progress_v1';
const NICK_STORAGE_KEY = 'pokemon_rumble_player_nick_v1';

export const DAILY_UNLOCK_LIMIT = 5;

function randomInt(maxExclusive) {
  if (maxExclusive <= 1) return 0;
  if (typeof crypto !== 'undefined' && crypto.getRandomValues) {
    const arr = new Uint32Array(1);
    crypto.getRandomValues(arr);
    return arr[0] % maxExclusive;
  }
  return Math.floor(Math.random() * maxExclusive);
}

function getLocalDayString(date = new Date()) {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function shuffleArray(arr) {
  const copy = [...arr];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = randomInt(i + 1);
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

class DailyAndEvolutionProgression {
  constructor() {
    this.state = this.loadOrInitUnlocks();
    this.evoMap = this.loadEvoProgress();
    this.syncWithToday();
  }

  getPlayerNick() {
    try {
      return localStorage.getItem(NICK_STORAGE_KEY) || '';
    } catch {
      return '';
    }
  }

  setPlayerNick(nick) {
    try {
      localStorage.setItem(NICK_STORAGE_KEY, String(nick || '').trim().slice(0, 14));
    } catch {
      // ignorar
    }
  }

  loadOrInitUnlocks() {
    const allLineIds = POKEMON_LINES.map((l) => l.lineId);
    let avoidStarter = null;
    try {
      const rawV3 = localStorage.getItem(UNLOCK_STORAGE_KEY);
      const rawLegacy = !rawV3 ? localStorage.getItem(LEGACY_UNLOCK_KEY) : null;
      const raw = rawV3 || rawLegacy;
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed.order) && Array.isArray(parsed.unlockedIds)) {
          const unlockedIds = parsed.unlockedIds
            .map((id) => getLineById(id)?.lineId)
            .filter((id, idx, arr) => id && allLineIds.includes(id) && arr.indexOf(id) === idx);

          // Si venía de v2 estancado con 1 solo Pokémon sin partidas jugadas, re-sortear con azar criptográfico real
          const keepExisting = Boolean(rawV3) || unlockedIds.length > 1 || Number(parsed.matchesToday) > 0;
          if (keepExisting) {
            const validOrder = parsed.order
              .map((id) => getLineById(id)?.lineId)
              .filter((id, idx, arr) => id && allLineIds.includes(id) && arr.indexOf(id) === idx);
            const missing = shuffleArray(allLineIds.filter((id) => !validOrder.includes(id)));
            const fullOrder = [...validOrder, ...missing];
            if (unlockedIds.length === 0) unlockedIds.push(fullOrder[0]);
            const migrated = {
              order: fullOrder,
              unlockedIds,
              lastPlayDay: parsed.lastPlayDay || getLocalDayString(),
              unlockedToday: Number(parsed.unlockedToday) || 0,
              matchesToday: Number(parsed.matchesToday) || 0,
            };
            if (!rawV3) this.saveUnlocks(migrated);
            return migrated;
          } else if (unlockedIds[0]) {
            avoidStarter = unlockedIds[0];
          }
        }
      }
    } catch {
      // crear nuevo perfil
    }

    const candidates = allLineIds.filter((id) => id !== 'mewtwo' && id !== avoidStarter);
    const starterPool = shuffleArray(candidates.length > 0 ? candidates : allLineIds.filter((id) => id !== 'mewtwo'));
    const starter = starterPool[0];
    const rest = shuffleArray(allLineIds.filter((id) => id !== starter));

    const fresh = {
      order: [starter, ...rest],
      unlockedIds: [starter],
      lastPlayDay: getLocalDayString(),
      unlockedToday: 0,
      matchesToday: 0,
    };
    this.saveUnlocks(fresh);
    return fresh;
  }

  saveUnlocks(data = this.state) {
    try {
      localStorage.setItem(UNLOCK_STORAGE_KEY, JSON.stringify(data));
    } catch {
      // ignorar
    }
  }

  loadEvoProgress() {
    try {
      const raw = localStorage.getItem(EVO_STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed && typeof parsed === 'object') return parsed;
      }
    } catch {
      // fallback
    }
    return {};
  }

  saveEvoProgress() {
    try {
      localStorage.setItem(EVO_STORAGE_KEY, JSON.stringify(this.evoMap));
    } catch {
      // ignorar
    }
  }

  syncWithToday() {
    const today = getLocalDayString();
    if (this.state.lastPlayDay !== today) {
      this.state.lastPlayDay = today;
      this.state.unlockedToday = 0;
      this.state.matchesToday = 0;
      this.saveUnlocks();
    }
    this.unlockedSet = new Set(this.state.unlockedIds);
  }

  isUnlocked(lineOrFormId) {
    this.syncWithToday();
    const line = getLineById(lineOrFormId);
    return this.unlockedSet.has(line.lineId);
  }

  getUnlockedIds() {
    this.syncWithToday();
    return [...this.state.unlockedIds];
  }

  getFirstUnlockedId() {
    return this.state.unlockedIds[0] || this.state.order[0];
  }

  getRandomUnlockedId() {
    this.syncWithToday();
    const list = this.state.unlockedIds;
    if (!list || list.length === 0) return this.state.order[0];
    return list[randomInt(list.length)];
  }

  getRemainingToday() {
    this.syncWithToday();
    const lockedCount = this.state.order.length - this.state.unlockedIds.length;
    return Math.min(lockedCount, Math.max(0, DAILY_UNLOCK_LIMIT - this.state.unlockedToday));
  }

  getDaysUntilUnlock(lineOrFormId) {
    this.syncWithToday();
    if (this.isUnlocked(lineOrFormId)) return 0;
    const lockedOrder = this.state.order.filter((id) => !this.unlockedSet.has(id));
    const idxInLocked = lockedOrder.indexOf(getLineById(lineOrFormId).lineId);
    if (idxInLocked < 0) return 1;
    const remToday = this.getRemainingToday();
    if (idxInLocked < remToday) return 0; // se puede desbloquear hoy mismo jugando!
    return 1 + Math.floor((idxInLocked - remToday) / DAILY_UNLOCK_LIMIT);
  }

  getNextUnlockCountdownText() {
    this.syncWithToday();
    const total = this.state.order.length;
    const cur = this.state.unlockedIds.length;
    if (cur >= total) {
      return `🏆 ¡${total}/${total} Pokémon desbloqueados!`;
    }
    const remToday = this.getRemainingToday();
    if (remToday > 0) {
      return `🎁 ${cur}/${total} desbloqueados • ¡Juega combates para desbloquear ${remToday} más hoy! (${this.state.unlockedToday}/${DAILY_UNLOCK_LIMIT} hoy)`;
    }
    const now = new Date();
    const tomorrow = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1, 0, 0, 0, 0);
    const diffMs = Math.max(0, tomorrow.getTime() - now.getTime());
    const totalMins = Math.ceil(diffMs / 60000);
    const hours = Math.floor(totalMins / 60);
    const mins = totalMins % 60;
    return `🎁 ${cur}/${total} desbloqueados • Cupo de hoy completo (${DAILY_UNLOCK_LIMIT}/${DAILY_UNLOCK_LIMIT}). Nuevos en ${hours}h ${String(mins).padStart(2, '0')}m`;
  }

  // Desbloquea 1 nuevo Pokémon aleatorio de los pendientes al jugar un combate (hasta 5 por día)
  tryUnlockFromBattle() {
    this.syncWithToday();
    if (this.state.unlockedToday >= DAILY_UNLOCK_LIMIT) return null;
    const locked = this.state.order.filter((id) => !this.unlockedSet.has(id));
    if (locked.length === 0) return null;

    // Elegir aleatoriamente entre los bloqueados (dejando Mewtwo para cuando ya tengas al menos 4)
    const pool = locked.length > 3 ? locked.filter((id) => id !== 'mewtwo') : locked;
    const pickedId = pool[Math.floor(Math.random() * pool.length)];

    this.state.unlockedIds.push(pickedId);
    this.state.unlockedToday += 1;
    this.saveUnlocks();
    this.syncWithToday();
    return getPokemonByLineAndStage(pickedId, 0);
  }

  // --- EVOLUCIÓN PROGRESIVA POR USO ---

  ensureEvoEntry(lineId) {
    if (!this.evoMap[lineId]) {
      this.evoMap[lineId] = { xp: 0, battles: 0, selectedStage: null };
    }
    return this.evoMap[lineId];
  }

  getMaxUnlockedStage(lineOrFormId) {
    const line = getLineById(lineOrFormId);
    const entry = this.ensureEvoEntry(line.lineId);
    let maxIdx = 0;
    for (let i = 0; i < line.xpThresholds.length; i++) {
      if (entry.xp >= line.xpThresholds[i]) {
        maxIdx = i;
      }
    }
    return maxIdx;
  }

  getActiveStageIndex(lineOrFormId) {
    const line = getLineById(lineOrFormId);
    const entry = this.ensureEvoEntry(line.lineId);
    const maxStage = this.getMaxUnlockedStage(line.lineId);
    if (
      typeof entry.selectedStage === 'number' &&
      entry.selectedStage >= 0 &&
      entry.selectedStage <= maxStage
    ) {
      return entry.selectedStage;
    }
    return maxStage;
  }

  setSelectedStage(lineOrFormId, stageIndex) {
    const line = getLineById(lineOrFormId);
    const entry = this.ensureEvoEntry(line.lineId);
    const maxStage = this.getMaxUnlockedStage(line.lineId);
    entry.selectedStage = Math.max(0, Math.min(maxStage, stageIndex));
    this.saveEvoProgress();
  }

  getCurrentForm(lineOrFormId) {
    const line = getLineById(lineOrFormId);
    const stageIdx = this.getActiveStageIndex(line.lineId);
    return getPokemonByLineAndStage(line.lineId, stageIdx);
  }

  getEvolutionStatus(lineOrFormId) {
    const line = getLineById(lineOrFormId);
    const entry = this.ensureEvoEntry(line.lineId);
    const maxStage = this.getMaxUnlockedStage(line.lineId);
    const activeStage = this.getActiveStageIndex(line.lineId);
    const currentForm = line.stages[activeStage];
    const maxForm = line.stages[maxStage];
    const isMaxStage = maxStage >= line.stages.length - 1;
    const nextForm = isMaxStage ? null : line.stages[maxStage + 1];

    let progressPct = 100;
    let xpCurrentTier = entry.xp;
    let xpTargetTier = entry.xp;

    if (!isMaxStage) {
      const floorXp = line.xpThresholds[maxStage] || 0;
      const ceilXp = line.xpThresholds[maxStage + 1] || 100;
      xpCurrentTier = Math.max(0, entry.xp - floorXp);
      xpTargetTier = Math.max(1, ceilXp - floorXp);
      progressPct = Math.min(99, Math.round((xpCurrentTier / xpTargetTier) * 100));
    }

    return {
      line,
      lineId: line.lineId,
      xp: entry.xp,
      battles: entry.battles,
      activeStage,
      maxStage,
      totalStages: line.stages.length,
      currentForm,
      maxForm,
      nextForm,
      isMaxStage,
      xpCurrentTier,
      xpTargetTier,
      progressPct,
    };
  }

  recordBattleExperience(lineOrFormId, { won = false, roundsWon = 0, kos = 0 } = {}) {
    const line = getLineById(lineOrFormId);
    const entry = this.ensureEvoEntry(line.lineId);
    const prevMaxStage = this.getMaxUnlockedStage(line.lineId);

    const xpGained = 40 + Math.min(35, (roundsWon + kos) * 10) + (won ? 25 : 0);
    entry.xp += xpGained;
    entry.battles += 1;

    const newMaxStage = this.getMaxUnlockedStage(line.lineId);
    const evolved = newMaxStage > prevMaxStage;
    if (evolved) {
      entry.selectedStage = newMaxStage;
    }

    this.saveEvoProgress();

    this.syncWithToday();
    this.state.matchesToday += 1;
    this.saveUnlocks();
    const unlockedNewPokemon = this.tryUnlockFromBattle();

    return {
      lineId: line.lineId,
      xpGained,
      totalXp: entry.xp,
      battles: entry.battles,
      evolved,
      fromForm: line.stages[prevMaxStage],
      toForm: line.stages[newMaxStage],
      unlockedNewPokemon,
      unlockedToday: this.state.unlockedToday,
      dailyLimit: DAILY_UNLOCK_LIMIT,
      status: this.getEvolutionStatus(line.lineId),
    };
  }
}

export const progression = new DailyAndEvolutionProgression();

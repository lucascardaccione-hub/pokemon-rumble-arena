// Sistema de Progresión Diaria + Evolución Progresiva por Uso:
// 1. Comienzas el Día 1 con 1 línea Pokémon aleatoria desbloqueada y se desbloquea 1 nueva cada día.
// 2. Cada línea comienza en su Fase Básica (ej. Charmander, Bulbasaur, Squirtle, Pichu, Riolu, Froakie...)
//    y al usarla en combates suma Experiencia (XP) hasta evolucionar a su Fase Media y Fase Final.

import { POKEMON_LINES, getLineById, getPokemonByLineAndStage } from '../data/pokemon.js';

const UNLOCK_STORAGE_KEY = 'pokemon_rumble_daily_unlocks_v1';
const EVO_STORAGE_KEY = 'pokemon_rumble_evo_progress_v1';
const NICK_STORAGE_KEY = 'pokemon_rumble_player_nick_v1';

function getLocalDayString(date = new Date()) {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function parseLocalDay(dayStr) {
  const [y, m, d] = dayStr.split('-').map(Number);
  return new Date(y, (m || 1) - 1, d || 1, 0, 0, 0, 0);
}

function diffCalendarDays(startDayStr, currentDayStr) {
  const a = parseLocalDay(startDayStr);
  const b = parseLocalDay(currentDayStr);
  const msPerDay = 24 * 60 * 60 * 1000;
  return Math.max(0, Math.round((b.getTime() - a.getTime()) / msPerDay));
}

function shuffleArray(arr) {
  const copy = [...arr];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

class DailyAndEvolutionProgression {
  constructor() {
    this.state = this.loadOrInitUnlocks();
    this.evoMap = this.loadEvoProgress();
    this.newlyUnlockedIds = [];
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
    try {
      const raw = localStorage.getItem(UNLOCK_STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed.order) && parsed.startDay) {
          const normalizedOrder = parsed.order
            .map((id) => getLineById(id)?.lineId)
            .filter((id, idx, arr) => id && allLineIds.includes(id) && arr.indexOf(id) === idx);
          const missing = shuffleArray(allLineIds.filter((id) => !normalizedOrder.includes(id)));
          const fullOrder = [...normalizedOrder, ...missing];
          return {
            startDay: parsed.startDay,
            order: fullOrder,
            lastNotifiedCount: parsed.lastNotifiedCount || 1,
          };
        }
      }
    } catch {
      // crear nuevo perfil
    }

    // Elegir 1 línea inicial aleatoria con evolución (evitando Mewtwo como primer starter)
    const starterPool = shuffleArray(allLineIds.filter((id) => id !== 'mewtwo'));
    const starter = starterPool[0];
    const rest = shuffleArray(allLineIds.filter((id) => id !== starter));

    const fresh = {
      startDay: getLocalDayString(),
      order: [starter, ...rest],
      lastNotifiedCount: 1,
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
    const daysElapsed = diffCalendarDays(this.state.startDay, today);
    this.unlockedCount = Math.min(this.state.order.length, 1 + daysElapsed);
    this.unlockedSet = new Set(this.state.order.slice(0, this.unlockedCount));

    if (this.unlockedCount > this.state.lastNotifiedCount) {
      this.newlyUnlockedIds = this.state.order.slice(this.state.lastNotifiedCount, this.unlockedCount);
      this.state.lastNotifiedCount = this.unlockedCount;
      this.saveUnlocks();
    }
  }

  isUnlocked(lineOrFormId) {
    this.syncWithToday();
    const line = getLineById(lineOrFormId);
    return this.unlockedSet.has(line.lineId);
  }

  getUnlockedIds() {
    this.syncWithToday();
    return this.state.order.slice(0, this.unlockedCount);
  }

  getFirstUnlockedId() {
    return this.state.order[0];
  }

  getDaysUntilUnlock(lineOrFormId) {
    const line = getLineById(lineOrFormId);
    const idx = this.state.order.indexOf(line.lineId);
    if (idx < 0) return 0;
    const neededCount = idx + 1;
    return Math.max(0, neededCount - this.unlockedCount);
  }

  getNextUnlockCountdownText() {
    this.syncWithToday();
    if (this.unlockedCount >= this.state.order.length) {
      return '🏆 ¡16/16 líneas Pokémon desbloqueadas!';
    }
    const now = new Date();
    const tomorrow = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1, 0, 0, 0, 0);
    const diffMs = Math.max(0, tomorrow.getTime() - now.getTime());
    const totalMins = Math.ceil(diffMs / 60000);
    const hours = Math.floor(totalMins / 60);
    const mins = totalMins % 60;
    return `🎁 ${this.unlockedCount}/${this.state.order.length} desbloqueados • Próximo Pokémon en ${hours}h ${String(mins).padStart(2, '0')}m`;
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

  // Registra experiencia al terminar un combate (local u online) y dispara evolución si cruza el umbral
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

    return {
      lineId: line.lineId,
      xpGained,
      totalXp: entry.xp,
      battles: entry.battles,
      evolved,
      fromForm: line.stages[prevMaxStage],
      toForm: line.stages[newMaxStage],
      status: this.getEvolutionStatus(line.lineId),
    };
  }
}

export const progression = new DailyAndEvolutionProgression();

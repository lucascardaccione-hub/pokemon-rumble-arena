// Sistema de Progresión Diaria + Evolución + Ataques Aprendibles + MTs + Shiny Aleatorio + Delta Species (δ):
// 1. Comienzas con 1 Pokémon básico 100% aleatorio y cada desbloqueo jugando es 100% aleatorio (no predefinido).
// 2. Jugando combates desbloqueas ataques propios del Pokémon y Máquinas Técnicas (MT) para buildearlo.
// 3. Las versiones Shiny y las raras Especies Delta (δ, de otro tipo elemental) aparecen de forma aleatoria jugando.
// 4. Guarda también los Ajustes de Combate (Mega Evolución, Dinamax/Gigamax, Movimientos Z/Ulti, Tiempo/Bloodmoon).

import {
  POKEMON_LINES,
  ALL_GAME_LINES,
  getLineById,
  getPokemonByLineAndStage,
  isLegendaryOrSecret,
} from '../data/pokemon.js';
import {
  TM_CATALOG,
  LINE_LEARNSETS,
  DELTA_CANDIDATE_TYPES,
  ELEMENT_META,
  ALT_SKINS_CATALOG,
  getMoveById,
  getAltSkinMeta,
} from '../data/movesCatalog.js';

const UNLOCK_STORAGE_KEY = 'pokemon_rumble_daily_unlocks_v3';
const LEGACY_UNLOCK_KEY = 'pokemon_rumble_daily_unlocks_v2';
const EVO_STORAGE_KEY = 'pokemon_rumble_evo_progress_v1';
const BUILD_STORAGE_KEY = 'pokemon_rumble_builds_v1';
const SETTINGS_STORAGE_KEY = 'pokemon_rumble_combat_settings_v1';
const NICK_STORAGE_KEY = 'pokemon_rumble_player_nick_v1';

export const DAILY_UNLOCK_LIMIT = 5;

export const SHOP_PRICES = {
  pokemon: 240,
  shiny: 180,
  delta: 220,
  tm: 1800,
  signatureMoves: 850,
};

function randomInt(maxExclusive) {
  if (maxExclusive <= 1) return 0;
  if (typeof crypto !== 'undefined' && crypto.getRandomValues) {
    const arr = new Uint32Array(1);
    crypto.getRandomValues(arr);
    return arr[0] % maxExclusive;
  }
  return Math.floor(Math.random() * maxExclusive);
}

function randomFloat() {
  if (typeof crypto !== 'undefined' && crypto.getRandomValues) {
    const arr = new Uint32Array(1);
    crypto.getRandomValues(arr);
    return arr[0] / 4294967296;
  }
  return Math.random();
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

export function rollRandomDeltaTypeForPokemon(pokeData) {
  const baseT1 = pokeData?.type || 'normal';
  const baseT2 = pokeData?.secondaryType || null;
  const pool = DELTA_CANDIDATE_TYPES.filter((t) => t !== baseT1 && t !== baseT2);
  return pool[randomInt(pool.length)] || 'electric';
}

class DailyAndEvolutionProgression {
  constructor() {
    this.buildsData = this.loadBuildsData();
    this.state = this.loadOrInitUnlocks();
    this.evoMap = this.loadEvoProgress();
    this.combatSettings = this.loadCombatSettings();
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

  // --- AJUSTES DE COMBATE (Mega, Dinamax/Gigamax, Movimientos Z/Ultimate, Tiempo/Bloodmoon) ---
  loadCombatSettings() {
    const defaults = {
      enableMega: true,
      enableDynamax: true,
      enableZMoves: true,
      transformPref: 'auto', // 'auto' | 'mega' | 'gigamax'
      stageHazards: true,
      itemsEnabled: true,
      timeLimit: 150, // 99 | 150 | 300 | 999 (Infinito -> Bloodmoon a los 5 min)
    };
    try {
      const raw = localStorage.getItem(SETTINGS_STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed && typeof parsed === 'object') {
          return { ...defaults, ...parsed };
        }
      }
    } catch {
      // usar defaults
    }
    return defaults;
  }

  getCombatSettings() {
    return { ...this.combatSettings };
  }

  saveCombatSettings(partial = {}) {
    this.combatSettings = { ...this.combatSettings, ...partial };
    try {
      localStorage.setItem(SETTINGS_STORAGE_KEY, JSON.stringify(this.combatSettings));
    } catch {
      // ignorar
    }
    return this.getCombatSettings();
  }

  // --- BUILDS, MONEDAS ARCADE, SKINS ALTERNATIVAS, MTs, SHINY Y ESPECIES DELTA (δ) ---
  loadBuildsData() {
    const empty = {
      coins: 0, // PokéMonedas ganadas en Arcade / Modo Run
      rotomHackUnlocked: false, // Solo true tras introducir literalmente "FASO" en Rotom
      unlockedTms: [], // IDs de TM_CATALOG obtenidos jugando o en tienda
      shinyLines: {}, // { [lineId]: true }
      deltaLines: {}, // { [lineId]: 'electric' | 'fire' | ... }
      altSkins: {}, // { [lineId]: ['shadow', 'crystal', ...] }
      equipped: {}, // { [lineId]: { physical, special, useShiny, useDelta, altSkin } }
    };
    try {
      const raw = localStorage.getItem(BUILD_STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed && typeof parsed === 'object') {
          return {
            coins: Math.max(0, Math.floor(Number(parsed.coins) || 0)),
            rotomHackUnlocked: Boolean(parsed.rotomHackUnlocked),
            unlockedTms: Array.isArray(parsed.unlockedTms) ? parsed.unlockedTms : [],
            shinyLines: parsed.shinyLines && typeof parsed.shinyLines === 'object' ? parsed.shinyLines : {},
            deltaLines: parsed.deltaLines && typeof parsed.deltaLines === 'object' ? parsed.deltaLines : {},
            altSkins: parsed.altSkins && typeof parsed.altSkins === 'object' ? parsed.altSkins : {},
            equipped: parsed.equipped && typeof parsed.equipped === 'object' ? parsed.equipped : {},
          };
        }
      }
    } catch {
      // usar vacío
    }
    return empty;
  }

  saveBuildsData() {
    try {
      localStorage.setItem(BUILD_STORAGE_KEY, JSON.stringify(this.buildsData));
    } catch {
      // ignorar
    }
  }

  ensureBuildEntry(lineOrFormId) {
    const lineId = getLineById(lineOrFormId).lineId;
    if (!this.buildsData.equipped[lineId]) {
      this.buildsData.equipped[lineId] = {
        physical: 'default',
        special: 'default',
        useShiny: Boolean(this.buildsData.shinyLines[lineId]),
        useDelta: Boolean(this.buildsData.deltaLines[lineId]),
        altSkin: 'none',
      };
    }
    if (!this.buildsData.equipped[lineId].altSkin) {
      this.buildsData.equipped[lineId].altSkin = 'none';
    }
    return this.buildsData.equipped[lineId];
  }

  // --- MONEDAS ARCADE Y TIENDA ---
  getCoins() {
    return Math.max(0, Math.floor(Number(this.buildsData.coins) || 0));
  }

  addCoins(amount) {
    const delta = Math.max(0, Math.floor(Number(amount) || 0));
    this.buildsData.coins = this.getCoins() + delta;
    this.saveBuildsData();
    return this.buildsData.coins;
  }

  spendCoins(cost) {
    const c = Math.max(0, Math.floor(Number(cost) || 0));
    if (this.getCoins() < c) return false;
    this.buildsData.coins = this.getCoins() - c;
    this.saveBuildsData();
    return true;
  }

  getOwnedAltSkins(lineOrFormId) {
    const lineId = getLineById(lineOrFormId).lineId;
    return Array.isArray(this.buildsData.altSkins[lineId]) ? this.buildsData.altSkins[lineId] : [];
  }

  hasAltSkin(lineOrFormId, skinId) {
    return this.getOwnedAltSkins(lineOrFormId).includes(skinId);
  }

  setEquippedAltSkin(lineOrFormId, skinId) {
    const lineId = getLineById(lineOrFormId).lineId;
    const eq = this.ensureBuildEntry(lineId);
    if (!skinId || skinId === 'none') {
      eq.altSkin = 'none';
    } else if (this.hasAltSkin(lineId, skinId)) {
      eq.altSkin = skinId;
    }
    this.saveBuildsData();
    return eq.altSkin;
  }

  buyPokemonWithCoins(lineId) {
    const line = getLineById(lineId);
    if (!line || isLegendaryOrSecret(line.lineId)) {
      return { ok: false, msg: 'Los Pokémon Legendarios solo son Jefes de Arcade y Modo Run.' };
    }
    if (this.isUnlocked(line.lineId)) {
      return { ok: false, msg: 'Ya tienes desbloqueado este Pokémon.' };
    }
    if (!this.spendCoins(SHOP_PRICES.pokemon)) {
      return { ok: false, msg: `Necesitas ${SHOP_PRICES.pokemon} 🪙 Monedas Arcade.` };
    }
    this.state.unlockedIds.push(line.lineId);
    this.saveUnlocks();
    this.syncWithToday();
    return { ok: true, msg: `¡Desbloqueaste a ${line.basicForm.name}!` };
  }

  buyShinyWithCoins(lineId) {
    const line = getLineById(lineId);
    if (!this.isUnlocked(line.lineId)) {
      return { ok: false, msg: 'Primero debes desbloquear a este Pokémon.' };
    }
    if (this.hasShinyUnlocked(line.lineId)) {
      return { ok: false, msg: 'Ya posees la versión Shiny.' };
    }
    if (!this.spendCoins(SHOP_PRICES.shiny)) {
      return { ok: false, msg: `Necesitas ${SHOP_PRICES.shiny} 🪙 Monedas Arcade.` };
    }
    this.buildsData.shinyLines[line.lineId] = true;
    const eq = this.ensureBuildEntry(line.lineId);
    eq.useShiny = true;
    this.saveBuildsData();
    return { ok: true, msg: `¡Compraste la Skin Shiny ✨ de ${line.basicForm.name}!` };
  }

  buyDeltaWithCoins(lineId, chosenDeltaType = null) {
    const line = getLineById(lineId);
    if (!this.isUnlocked(line.lineId)) {
      return { ok: false, msg: 'Primero debes desbloquear a este Pokémon.' };
    }
    if (!this.spendCoins(SHOP_PRICES.delta)) {
      return { ok: false, msg: `Necesitas ${SHOP_PRICES.delta} 🪙 Monedas Arcade.` };
    }
    const dType =
      chosenDeltaType && DELTA_CANDIDATE_TYPES.includes(chosenDeltaType)
        ? chosenDeltaType
        : rollRandomDeltaTypeForPokemon(line.basicForm);
    this.buildsData.deltaLines[line.lineId] = dType;
    const eq = this.ensureBuildEntry(line.lineId);
    eq.useDelta = true;
    this.saveBuildsData();
    const meta = ELEMENT_META[dType] || ELEMENT_META.electric;
    return { ok: true, msg: `¡Obtuviste a ${line.basicForm.name} δ Delta ${meta.icon} ${meta.label}!` };
  }

  buyAltSkinWithCoins(lineId, skinId) {
    const line = getLineById(lineId);
    const skinMeta = getAltSkinMeta(skinId);
    if (!skinMeta) return { ok: false, msg: 'Skin no válida.' };
    if (!this.isUnlocked(line.lineId)) {
      return { ok: false, msg: 'Primero debes desbloquear a este Pokémon.' };
    }
    if (this.hasAltSkin(line.lineId, skinId)) {
      return { ok: false, msg: 'Ya posees esta skin alternativa.' };
    }
    if (!this.spendCoins(skinMeta.price)) {
      return { ok: false, msg: `Necesitas ${skinMeta.price} 🪙 Monedas Arcade.` };
    }
    if (!Array.isArray(this.buildsData.altSkins[line.lineId])) {
      this.buildsData.altSkins[line.lineId] = [];
    }
    this.buildsData.altSkins[line.lineId].push(skinId);
    const eq = this.ensureBuildEntry(line.lineId);
    eq.altSkin = skinId;
    this.saveBuildsData();
    return { ok: true, msg: `¡Compraste ${skinMeta.icon} ${skinMeta.name} para ${line.basicForm.name}!` };
  }

  buyTmWithCoins(tmId) {
    const tm = TM_CATALOG.find((t) => t.id === tmId);
    if (!tm) return { ok: false, msg: 'MT no encontrada.' };
    if (this.buildsData.unlockedTms.includes(tm.id)) {
      return { ok: false, msg: 'Ya posees esta MT.' };
    }
    const cost = tm.price || SHOP_PRICES.tm;
    if (!this.spendCoins(cost)) {
      return { ok: false, msg: `Necesitas ${cost} 🪙 Monedas Arcade para esta MT de élite.` };
    }
    this.buildsData.unlockedTms.push(tm.id);
    this.saveBuildsData();
    return { ok: true, msg: `¡Compraste ${tm.code} ${tm.name}!` };
  }

  buySignatureMovesWithCoins(lineId) {
    const line = getLineById(lineId);
    if (!this.isUnlocked(line.lineId)) {
      return { ok: false, msg: 'Primero debes desbloquear a este Pokémon.' };
    }
    const entry = this.ensureEvoEntry(line.lineId);
    if (entry.battles >= 18) {
      return { ok: false, msg: 'Ya desbloqueaste todos sus ataques propios.' };
    }
    if (!this.spendCoins(SHOP_PRICES.signatureMoves)) {
      return { ok: false, msg: `Necesitas ${SHOP_PRICES.signatureMoves} 🪙 Monedas Arcade.` };
    }
    entry.battles = 18;
    this.saveEvoProgress();
    return { ok: true, msg: `¡Desbloqueaste todos los ataques de ${this.getCurrentForm(line.lineId).name}!` };
  }

  // --- TERMINAL SECRETO ROTOM: ÚNICO CÓDIGO VÁLIDO LITERAL "FASO" ---
  isRotomHackUnlocked() {
    return Boolean(this.buildsData.rotomHackUnlocked);
  }

  unlockSinglePokemonViaRotom(formOrLineId) {
    if (!this.isRotomHackUnlocked()) return false;
    const line = getLineById(formOrLineId);
    if (!this.state.unlockedIds.includes(line.lineId)) {
      this.state.unlockedIds.push(line.lineId);
      this.saveUnlocks();
      this.syncWithToday();
    }
    const stageIdx = line.stages.findIndex((s) => s.id === formOrLineId);
    const entry = this.ensureEvoEntry(line.lineId);
    const maxThresh = line.xpThresholds[line.xpThresholds.length - 1] || 0;
    entry.xp = Math.max(entry.xp, maxThresh);
    entry.battles = Math.max(entry.battles, 18);
    if (stageIdx >= 0) {
      entry.selectedStage = stageIdx;
    }
    this.saveEvoProgress();
    return true;
  }

  unlockEverythingViaRotomFaso() {
    this.buildsData.rotomHackUnlocked = true;
    for (const line of ALL_GAME_LINES) {
      if (!this.state.unlockedIds.includes(line.lineId)) {
        this.state.unlockedIds.push(line.lineId);
      }
      const entry = this.ensureEvoEntry(line.lineId);
      const maxThresh = line.xpThresholds[line.xpThresholds.length - 1] || 0;
      entry.xp = Math.max(entry.xp, maxThresh);
      entry.battles = Math.max(entry.battles, 18);
      this.buildsData.shinyLines[line.lineId] = true;
      if (!this.buildsData.deltaLines[line.lineId]) {
        this.buildsData.deltaLines[line.lineId] = rollRandomDeltaTypeForPokemon(line.basicForm);
      }
      this.buildsData.altSkins[line.lineId] = ALT_SKINS_CATALOG.map((s) => s.id);
    }
    this.buildsData.unlockedTms = TM_CATALOG.map((t) => t.id);
    this.saveUnlocks();
    this.saveEvoProgress();
    this.saveBuildsData();
    this.syncWithToday();
  }

  submitRotomCode(rawInput) {
    // Validación 100% literal y case-sensitive: SOLO "FASO" es válido
    if (rawInput !== 'FASO') {
      return {
        ok: false,
        message: '¡Lo siento, mis funciones aun no están disponibles!',
      };
    }
    this.buildsData.rotomHackUnlocked = true;
    this.saveBuildsData();
    return {
      ok: true,
      message: '⚡ ¡CÓDIGO FASO ACEPTADO! HackPanel Rotom desbloqueado.',
    };
  }

  hasShinyUnlocked(lineOrFormId) {
    const lineId = getLineById(lineOrFormId).lineId;
    return Boolean(this.buildsData.shinyLines[lineId]);
  }

  getDeltaType(lineOrFormId) {
    const lineId = getLineById(lineOrFormId).lineId;
    return this.buildsData.deltaLines[lineId] || null;
  }

  getUnlockedTms() {
    return TM_CATALOG.filter((tm) => this.buildsData.unlockedTms.includes(tm.id));
  }

  getAvailableMovesForSlot(lineOrFormId, slot = 'physical') {
    const line = getLineById(lineOrFormId);
    const form = this.getCurrentForm(line.lineId);
    const entry = this.ensureEvoEntry(line.lineId);
    const baseMove = slot === 'physical' ? form.moves.physical : form.moves.special;

    const unlockedOptions = [
      {
        id: 'default',
        name: baseMove.name,
        type: form.type,
        isBase: true,
        unlocked: true,
        tag: 'Base',
      },
    ];

    const lockedLearnset = [];
    const learnList = (LINE_LEARNSETS[line.lineId] || []).filter((m) => m.slot === slot);
    for (const lm of learnList) {
      const meta = ELEMENT_META[lm.type] || ELEMENT_META.fighting;
      if (entry.battles >= lm.reqBattles) {
        unlockedOptions.push({
          ...lm,
          unlocked: true,
          tag: `${meta.icon} Nivel`,
        });
      } else {
        lockedLearnset.push({
          ...lm,
          unlocked: false,
          tag: `🔒 ${lm.reqBattles} comb.`,
        });
      }
    }

    for (const tm of TM_CATALOG) {
      if (tm.slot === slot && this.buildsData.unlockedTms.includes(tm.id)) {
        const meta = ELEMENT_META[tm.type] || ELEMENT_META.fighting;
        unlockedOptions.push({
          ...tm,
          unlocked: true,
          tag: `${meta.icon} ${tm.code}`,
        });
      }
    }

    return { unlockedOptions, lockedLearnset };
  }

  getFighterBuildConfig(lineOrFormId, { forCpu = false } = {}) {
    const line = getLineById(lineOrFormId);
    const form = getPokemonByIdSafe(lineOrFormId, line);

    if (forCpu) {
      // Probabilidad aleatoria estilo juegos originales para rivales CPU: ~7% Shiny y ~7% Especie Delta (δ)
      const cpuShiny = randomFloat() < 0.07;
      const cpuDelta = randomFloat() < 0.07 ? rollRandomDeltaTypeForPokemon(form) : null;
      return {
        physicalMove: null,
        specialMove: null,
        isShiny: cpuShiny,
        deltaType: cpuDelta,
      };
    }

    const eq = this.ensureBuildEntry(line.lineId);
    const physMove = getMoveById(eq.physical);
    const specMove = getMoveById(eq.special);

    // Si ya desbloqueó Shiny puede llevarlo activo; si no, cada combate tiene probabilidad aleatoria real (~5%) de aparición Shiny
    const ownedShiny = this.hasShinyUnlocked(line.lineId);
    const activeShiny = ownedShiny ? Boolean(eq.useShiny) : randomFloat() < 0.05;

    const ownedDelta = this.getDeltaType(line.lineId);
    const activeDelta = ownedDelta && eq.useDelta ? ownedDelta : null;
    const activeAltSkin = eq.altSkin && eq.altSkin !== 'none' && this.hasAltSkin(line.lineId, eq.altSkin) ? eq.altSkin : null;

    return {
      physicalMove: physMove,
      specialMove: specMove,
      isShiny: activeShiny,
      wildShinyProc: !ownedShiny && activeShiny,
      deltaType: activeDelta,
      altSkin: activeAltSkin,
    };
  }

  setEquippedMove(lineOrFormId, slot, moveId) {
    const eq = this.ensureBuildEntry(lineOrFormId);
    if (slot === 'physical' || slot === 'special') {
      eq[slot] = moveId || 'default';
      this.saveBuildsData();
    }
  }

  toggleOwnedShiny(lineOrFormId) {
    const lineId = getLineById(lineOrFormId).lineId;
    if (!this.hasShinyUnlocked(lineId)) return false;
    const eq = this.ensureBuildEntry(lineId);
    eq.useShiny = !eq.useShiny;
    this.saveBuildsData();
    return eq.useShiny;
  }

  toggleOwnedDelta(lineOrFormId) {
    const lineId = getLineById(lineOrFormId).lineId;
    if (!this.getDeltaType(lineId)) return false;
    const eq = this.ensureBuildEntry(lineId);
    eq.useDelta = !eq.useDelta;
    this.saveBuildsData();
    return eq.useDelta;
  }

  // --- DESBLOQUEOS 100% ALEATORIOS POR JUGADOR ---
  loadOrInitUnlocks() {
    const allLineIds = POKEMON_LINES.map((l) => l.lineId);
    let avoidStarter = null;
    try {
      const rawV3 = localStorage.getItem(UNLOCK_STORAGE_KEY);
      const rawLegacy = !rawV3 ? localStorage.getItem(LEGACY_UNLOCK_KEY) : null;
      const raw = rawV3 || rawLegacy;
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed.unlockedIds)) {
          const validPoolIds = ALL_GAME_LINES.map((l) => l.lineId);
          const unlockedIds = parsed.unlockedIds
            .map((id) => getLineById(id)?.lineId)
            .filter(
              (id, idx, arr) =>
                id &&
                validPoolIds.includes(id) &&
                (!isLegendaryOrSecret(id) || Boolean(this.buildsData?.rotomHackUnlocked)) &&
                arr.indexOf(id) === idx
            );

          const keepExisting = Boolean(rawV3) || unlockedIds.length > 1 || Number(parsed.matchesToday) > 0;
          if (keepExisting) {
            // Re-barajar siempre los pendientes para que el orden futuro jamás sea predefinido
            const remaining = shuffleArray(allLineIds.filter((id) => !unlockedIds.includes(id)));
            if (unlockedIds.length === 0 && remaining.length > 0) {
              unlockedIds.push(remaining.shift());
            }
            const migrated = {
              order: [...unlockedIds, ...remaining],
              unlockedIds,
              lastPlayDay: parsed.lastPlayDay || getLocalDayString(),
              unlockedToday: Number(parsed.unlockedToday) || 0,
              matchesToday: Number(parsed.matchesToday) || 0,
            };
            this.saveUnlocks(migrated);
            return migrated;
          } else if (unlockedIds[0]) {
            avoidStarter = unlockedIds[0];
          }
        }
      }
    } catch {
      // crear nuevo perfil aleatorio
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
    const normalUnlockedCount = this.state.unlockedIds.filter((id) => !isLegendaryOrSecret(id)).length;
    const lockedCount = Math.max(0, POKEMON_LINES.length - normalUnlockedCount);
    return Math.min(lockedCount, Math.max(0, DAILY_UNLOCK_LIMIT - this.state.unlockedToday));
  }

  getDaysUntilUnlock(lineOrFormId) {
    this.syncWithToday();
    if (this.isUnlocked(lineOrFormId)) return 0;
    const remToday = this.getRemainingToday();
    if (remToday > 0) return 0;
    return 1;
  }

  getNextUnlockCountdownText() {
    this.syncWithToday();
    const total = POKEMON_LINES.length;
    const cur = this.state.unlockedIds.filter((id) => !isLegendaryOrSecret(id)).length;
    const tmsCount = this.buildsData.unlockedTms.length;
    const coins = this.getCoins();
    if (cur >= total) {
      return `🏆 ¡${total}/${total} Pokémon! • 💿 ${tmsCount}/${TM_CATALOG.length} MTs • 🪙 ${coins} Monedas`;
    }
    const remToday = this.getRemainingToday();
    if (remToday > 0) {
      return `🎁 ${cur}/${total} Pokémon • 💿 ${tmsCount}/${TM_CATALOG.length} MTs • 🪙 ${coins} • ¡${remToday} más hoy jugando!`;
    }
    const now = new Date();
    const tomorrow = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1, 0, 0, 0, 0);
    const diffMs = Math.max(0, tomorrow.getTime() - now.getTime());
    const totalMins = Math.ceil(diffMs / 60000);
    const hours = Math.floor(totalMins / 60);
    const mins = totalMins % 60;
    return `🎁 ${cur}/${total} Pokémon • 🪙 ${coins} Monedas • Nuevos gratis en ${hours}h ${String(mins).padStart(2, '0')}m o en Tienda`;
  }

  // Desbloquea 1 Pokémon 100% aleatorio entre todos los bloqueados + tirada rara de Shiny o Delta Species
  tryUnlockFromBattle() {
    this.syncWithToday();
    if (this.state.unlockedToday >= DAILY_UNLOCK_LIMIT) return null;
    const allLineIds = POKEMON_LINES.map((l) => l.lineId);
    const locked = shuffleArray(allLineIds.filter((id) => !this.unlockedSet.has(id)));
    if (locked.length === 0) return null;

    const pickedId = locked[randomInt(locked.length)];
    this.state.unlockedIds.push(pickedId);
    this.state.unlockedToday += 1;
    this.state.order = [
      ...this.state.unlockedIds,
      ...shuffleArray(allLineIds.filter((id) => !this.state.unlockedIds.includes(id))),
    ];
    this.saveUnlocks();
    this.syncWithToday();
    return getPokemonByLineAndStage(pickedId, 0);
  }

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

  recordBattleExperience(
    lineOrFormId,
    { won = false, roundsWon = 0, kos = 0, wildShinySeen = false, isBossWin = false } = {}
  ) {
    const line = getLineById(lineOrFormId);
    const entry = this.ensureEvoEntry(line.lineId);
    const prevMaxStage = this.getMaxUnlockedStage(line.lineId);
    const prevBattles = entry.battles;

    const xpGained = 40 + Math.min(35, (roundsWon + kos) * 10) + (won ? 25 : 0);
    entry.xp += xpGained;
    entry.battles += 1;

    const newMaxStage = this.getMaxUnlockedStage(line.lineId);
    const evolved = newMaxStage > prevMaxStage;
    if (evolved) {
      entry.selectedStage = newMaxStage;
    }
    this.saveEvoProgress();

    // 1. Verificar nuevos ataques propios aprendidos por combates jugados
    const newlyLearnedMoves = (LINE_LEARNSETS[line.lineId] || []).filter(
      (m) => prevBattles < m.reqBattles && entry.battles >= m.reqBattles
    );

    // 2. Drop MUY RARO de Máquina Técnica (MT): 0% al perder, ~4% en victoria normal y ~11% al derrotar Jefe Legendario
    let unlockedTm = null;
    const missingTms = TM_CATALOG.filter((tm) => !this.buildsData.unlockedTms.includes(tm.id));
    const tmDropChance = isBossWin ? 0.11 : 0.04;
    if (missingTms.length > 0 && won && randomFloat() < tmDropChance) {
      unlockedTm = missingTms[randomInt(missingTms.length)];
      this.buildsData.unlockedTms.push(unlockedTm.id);
    }

    // 3. Desbloqueo de Pokémon 100% aleatorio (hasta 5 por día)
    this.syncWithToday();
    this.state.matchesToday += 1;
    this.saveUnlocks();
    const unlockedNewPokemon = this.tryUnlockFromBattle();

    // 4. Tirada aleatoria de Shiny (al estilo juegos Nintendo: ~10% por combate o si apareció Shiny salvaje)
    let unlockedShinyFor = null;
    const targetForShiny = unlockedNewPokemon ? unlockedNewPokemon.lineId : line.lineId;
    if (!this.buildsData.shinyLines[targetForShiny] && (wildShinySeen || randomFloat() < 0.1)) {
      this.buildsData.shinyLines[targetForShiny] = true;
      const eq = this.ensureBuildEntry(targetForShiny);
      eq.useShiny = true;
      unlockedShinyFor = getPokemonByLineAndStage(targetForShiny, 0).name;
    }

    // 5. Escasa probabilidad (~8%) de descubrir una Especie Delta (δ) de otro tipo elemental!
    let unlockedDeltaInfo = null;
    const targetForDelta = unlockedNewPokemon ? unlockedNewPokemon.lineId : line.lineId;
    if (!this.buildsData.deltaLines[targetForDelta] && randomFloat() < 0.085) {
      const baseForm = getPokemonByLineAndStage(targetForDelta, 0);
      const dType = rollRandomDeltaTypeForPokemon(baseForm);
      this.buildsData.deltaLines[targetForDelta] = dType;
      const eq = this.ensureBuildEntry(targetForDelta);
      eq.useDelta = true;
      const meta = ELEMENT_META[dType] || ELEMENT_META.electric;
      unlockedDeltaInfo = {
        pokeName: baseForm.name,
        deltaType: dType,
        deltaLabel: `${meta.icon} δ Delta ${meta.label}`,
      };
    }

    this.saveBuildsData();

    return {
      lineId: line.lineId,
      xpGained,
      totalXp: entry.xp,
      battles: entry.battles,
      evolved,
      fromForm: line.stages[prevMaxStage],
      toForm: line.stages[newMaxStage],
      newlyLearnedMoves,
      unlockedTm,
      unlockedShinyFor,
      unlockedDeltaInfo,
      unlockedNewPokemon,
      unlockedToday: this.state.unlockedToday,
      dailyLimit: DAILY_UNLOCK_LIMIT,
      status: this.getEvolutionStatus(line.lineId),
    };
  }
}

function getPokemonByIdSafe(lineOrFormId, line) {
  for (const st of line.stages) {
    if (st.id === lineOrFormId) return st;
  }
  return line.stages[0];
}

export const progression = new DailyAndEvolutionProgression();

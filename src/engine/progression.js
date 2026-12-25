// Sistema de Progresión Diaria + Evolución + Ataques Aprendibles + MTs + Shiny Aleatorio + Delta Species (δ):
// 1. Comienzas con 1 inicial al azar. Jugando aparecen Pokémon comunes; el resto sale del gacha o se compra.
// 2. Jugando combates desbloqueas ataques propios del Pokémon y Máquinas Técnicas (MT) para buildearlo.
// 3. Las versiones Shiny y las raras Especies Delta (δ, de otro tipo elemental) aparecen de forma aleatoria jugando.
// 4. Guarda también los Ajustes de Combate (Mega Evolución, Dinamax/Gigamax, Movimientos Z/Ulti, Tiempo/Bloodmoon).

import {
  ALL_GAME_LINES,
  EXCLUSIVE_LINES,
  getLineById,
  getPokemonByLineAndStage,
  RARITIES,
} from '../data/pokemon.js';
import {
  TM_CATALOG,
  getLearnset,
  DELTA_CANDIDATE_TYPES,
  ELEMENT_META,
  ALT_SKINS_CATALOG,
  ALT_ULT_PRICE,
  ALT_ULT_NAMES,
  getMoveById,
  getAltSkinMeta,
} from '../data/movesCatalog.js';

const UNLOCK_STORAGE_KEY = 'pokemon_rumble_daily_unlocks_v3';
const LEGACY_UNLOCK_KEY = 'pokemon_rumble_daily_unlocks_v2';
const EVO_STORAGE_KEY = 'pokemon_rumble_evo_progress_v1';
const BUILD_STORAGE_KEY = 'pokemon_rumble_builds_v1';
const SETTINGS_STORAGE_KEY = 'pokemon_rumble_combat_settings_v1';
const NICK_STORAGE_KEY = 'pokemon_rumble_player_nick_v1';

// Pokémon básicos que se consiguen solo jugando (contando el inicial); después se compran o salen del Gacha
export const FREE_SLOTS = 10;
// Monedas por cada combate terminado
export const MATCH_COINS = { win: 60, loss: 25 };

export const SHOP_PRICES = {
  shiny: 180,
  delta: 220,
  tm: 1800,
  signatureMoves: 850,
};

// Gacha: solo con monedas ganadas jugando
export const GACHA = {
  price: { 1: 160, 10: 1440 },
  odds: { comun: 0.62, raro: 0.27, epico: 0.08, legendario: 0.03 },
  refund: { comun: 30, raro: 80, epico: 200, legendario: 500 }, // por uno repetido
  pity: 60, // tiradas sin legendario hasta que sale uno seguro
  shiny: 0.04,
};

const LINES_BY_RARITY = Object.fromEntries(
  Object.keys(RARITIES).map((r) => [r, ALL_GAME_LINES.filter((l) => l.rarity === r)])
);

// Las evoluciones ramificadas (Vileplume, Vaporeon...) son líneas aparte: no cuentan como Pokémon básicos
const BRANCH_IDS = new Set(ALL_GAME_LINES.flatMap((l) => l.finalForm.evoOptions || []));
const BASIC_LINES = LINES_BY_RARITY.comun.filter((l) => !BRANCH_IDS.has(l.basicForm.id));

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
    // Donde ya se usó FASO, todo arranca desbloqueado, incluido lo que se sume al juego después
    this.unlockEverythingViaRotomFaso();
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
      gachaPity: 0, // tiradas desde el último legendario
      rotomHackUnlocked: false, // Solo true tras introducir literalmente "FASO" en Rotom
      saiyanUnlocked: false, // Solo con el código "SAIYAN"
      uchihaUnlocked: false, // Solo con el código "UCHIHA"
      doomUnlocked: false, // Solo con el código "DOOM"
      brainrotUnlocked: false, // Solo con el código "BRAINROT"
      tvargentinaUnlocked: false, // Solo con el código "TVARGENTINA"
      genioUnlocked: false, // Solo con el código "GENIO"
      n3Unlocked: false, // Solo con el código "N3"
      michiUnlocked: false, // Solo con el código "MICHI"
      uzumakiUnlocked: false, // Solo con el código "UZUMAKI"
      blueeyesUnlocked: false, // Solo con el código "BLUEEYES"
      toonUnlocked: false, // Solo con el código "TOON"
      unlockedTms: [], // IDs de TM_CATALOG obtenidos jugando o en tienda
      shinyLines: {}, // { [lineId]: true }
      deltaLines: {}, // { [lineId]: 'electric' | 'fire' | ... }
      altSkins: {}, // { [lineId]: ['shadow', 'crystal', ...] }
      altUlts: {}, // { [lineId]: 'ice' | ... } una sola ultimate alternativa comprada por Pokémon
      equipped: {}, // { [lineId]: { physical, special, useShiny, useDelta, altSkin, useAltUlt } }
    };
    try {
      const raw = localStorage.getItem(BUILD_STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed && typeof parsed === 'object') {
          return {
            coins: Math.max(0, Math.floor(Number(parsed.coins) || 0)),
            gachaPity: Math.max(0, Math.floor(Number(parsed.gachaPity) || 0)),
            rotomHackUnlocked: Boolean(parsed.rotomHackUnlocked),
            saiyanUnlocked: Boolean(parsed.saiyanUnlocked),
            uchihaUnlocked: Boolean(parsed.uchihaUnlocked),
            doomUnlocked: Boolean(parsed.doomUnlocked),
            brainrotUnlocked: Boolean(parsed.brainrotUnlocked),
            tvargentinaUnlocked: Boolean(parsed.tvargentinaUnlocked),
            genioUnlocked: Boolean(parsed.genioUnlocked),
            n3Unlocked: Boolean(parsed.n3Unlocked),
            michiUnlocked: Boolean(parsed.michiUnlocked),
            uzumakiUnlocked: Boolean(parsed.uzumakiUnlocked),
            blueeyesUnlocked: Boolean(parsed.blueeyesUnlocked),
            toonUnlocked: Boolean(parsed.toonUnlocked),
            unlockedTms: parsed.rotomHackUnlocked
              ? TM_CATALOG.map((t) => t.id)
              : Array.isArray(parsed.unlockedTms) ? parsed.unlockedTms : [],
            shinyLines: parsed.shinyLines && typeof parsed.shinyLines === 'object' ? parsed.shinyLines : {},
            deltaLines: parsed.deltaLines && typeof parsed.deltaLines === 'object' ? parsed.deltaLines : {},
            altSkins: parsed.altSkins && typeof parsed.altSkins === 'object' ? parsed.altSkins : {},
            altUlts: parsed.altUlts && typeof parsed.altUlts === 'object' ? parsed.altUlts : {},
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

  // Cada lado de la pelea (J1 / CPU 1 y J2 / CPU 2) guarda su propio equipamiento, aunque repitan Pokémon
  ensureBuildEntry(lineOrFormId, side = 1) {
    const lineId = getLineById(lineOrFormId).lineId;
    if (side === 2) {
      const key = `${lineId}#2`;
      if (!this.buildsData.equipped[key]) {
        // Arranca como copia del lado 1 y desde ahí se edita por separado
        this.buildsData.equipped[key] = { ...this.ensureBuildEntry(lineId), altUltType: this.buildsData.altUlts[lineId] || null };
      }
      return this.buildsData.equipped[key];
    }
    if (!this.buildsData.equipped[lineId]) {
      this.buildsData.equipped[lineId] = {
        physical: 'default',
        special: 'default',
        useShiny: Boolean(this.buildsData.shinyLines[lineId]),
        useDelta: false,
        altSkin: 'none',
      };
    }
    if (!this.buildsData.equipped[lineId].altSkin) {
      this.buildsData.equipped[lineId].altSkin = 'none';
    }
    return this.buildsData.equipped[lineId];
  }

  // --- MONEDAS ARCADE Y TIENDA ---
  // Con el código FASO las monedas no se gastan ni se acaban
  getCoins() {
    if (this.isRotomHackUnlocked()) return Infinity;
    return Math.max(0, Math.floor(Number(this.buildsData.coins) || 0));
  }

  getCoinsLabel() {
    const coins = this.getCoins();
    return coins === Infinity ? '∞' : String(coins);
  }

  addCoins(amount) {
    this.buildsData.coins += Math.max(0, Math.floor(Number(amount) || 0));
    this.saveBuildsData();
    return this.getCoinsLabel();
  }

  spendCoins(cost) {
    if (this.isRotomHackUnlocked()) return true;
    const c = Math.max(0, Math.floor(Number(cost) || 0));
    if (this.getCoins() < c) return false;
    this.buildsData.coins -= c;
    this.saveBuildsData();
    return true;
  }

  getAltUltType(lineOrFormId, side = 1) {
    if (getLineById(lineOrFormId).exclusive) return null;
    const lineId = getLineById(lineOrFormId).lineId;
    const own = side === 2 ? this.ensureBuildEntry(lineId, 2).altUltType : null;
    return own || this.buildsData.altUlts[lineId] || null;
  }

  // Solo se puede tener una; con el código FASO se puede cambiar de tipo
  buyAltUlt(lineOrFormId, type, side = 1) {
    const line = getLineById(lineOrFormId);
    if (!this.isUnlocked(line.lineId)) return { ok: false, msg: 'Primero debes desbloquear a este Pokémon.' };
    if (!ALT_ULT_NAMES[type] || type === line.basicForm.type) return { ok: false, msg: 'Elige un tipo distinto al suyo.' };
    if (this.buildsData.altUlts[line.lineId] && !this.isRotomHackUnlocked()) {
      return { ok: false, msg: 'Ya tiene su Ultimate alternativa.' };
    }
    if (!this.spendCoins(ALT_ULT_PRICE)) return { ok: false, msg: `Necesitas ${ALT_ULT_PRICE} 🪙 Monedas Arcade.` };
    const eq = this.ensureBuildEntry(line.lineId, side);
    // El lado 2 cambia solo su tipo: no pisa el que usa el lado 1
    if (side === 2) eq.altUltType = type;
    if (side === 1 || !this.buildsData.altUlts[line.lineId]) this.buildsData.altUlts[line.lineId] = type;
    eq.useAltUlt = true;
    this.saveBuildsData();
    return { ok: true, msg: `¡Aprendió ${ALT_ULT_NAMES[type]}!` };
  }

  setUseAltUlt(lineOrFormId, on, side = 1) {
    this.ensureBuildEntry(lineOrFormId, side).useAltUlt = Boolean(on);
    this.saveBuildsData();
  }

  // Lo equipado, en ids, para mandarlo a los demás jugadores de la sala
  getLoadoutIds(lineOrFormId) {
    const eq = this.ensureBuildEntry(lineOrFormId);
    return {
      physical: eq.physical,
      special: eq.special,
      altUlt: (eq.useAltUlt && this.getAltUltType(lineOrFormId)) || '',
    };
  }

  getOwnedAltSkins(lineOrFormId) {
    if (getLineById(lineOrFormId).exclusive) return [];
    if (this.isRotomHackUnlocked()) return ALT_SKINS_CATALOG.map((s) => s.id);
    const lineId = getLineById(lineOrFormId).lineId;
    return Array.isArray(this.buildsData.altSkins[lineId]) ? this.buildsData.altSkins[lineId] : [];
  }

  hasAltSkin(lineOrFormId, skinId) {
    return this.getOwnedAltSkins(lineOrFormId).includes(skinId);
  }

  setEquippedAltSkin(lineOrFormId, skinId, side = 1) {
    const lineId = getLineById(lineOrFormId).lineId;
    const eq = this.ensureBuildEntry(lineId, side);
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
    if (this.isUnlocked(line.lineId)) {
      return { ok: false, msg: 'Ya tienes desbloqueado este Pokémon.' };
    }
    const price = this.getPokemonPrice(line.lineId);
    if (!this.spendCoins(price)) {
      return { ok: false, msg: `Necesitas ${price} 🪙 Monedas Arcade.` };
    }
    this.unlockLine(line.lineId);
    return { ok: true, msg: `¡Desbloqueaste a ${line.basicForm.name}!` };
  }

  getPokemonPrice(lineId) {
    return RARITIES[getLineById(lineId).rarity].price;
  }

  unlockLine(lineId) {
    if (!this.state.unlockedIds.includes(lineId)) this.state.unlockedIds.push(lineId);
    this.saveUnlocks();
    this.syncWithToday();
  }

  // --- GACHA ---
  rollRarity(minRare) {
    if (this.buildsData.gachaPity >= GACHA.pity - 1) return 'legendario';
    let roll = randomFloat() * (minRare ? 1 - GACHA.odds.comun : 1);
    for (const [rarity, odds] of Object.entries(GACHA.odds)) {
      if (minRare && rarity === 'comun') continue;
      if ((roll -= odds) < 0) return rarity;
    }
    return 'raro';
  }

  // Devuelve { ok, msg, pulls: [{ line, rarity, isNew, refund, shiny }] }
  pullGacha(count) {
    const price = GACHA.price[count];
    if (!price) return { ok: false, msg: 'Tirada no válida.' };
    if (!this.spendCoins(price)) return { ok: false, msg: `Necesitas ${price} 🪙 Monedas Arcade.` };
    const pulls = [];
    for (let i = 0; i < count; i++) {
      // La tirada de diez asegura al menos un raro
      const lastChance = count === 10 && i === 9 && pulls.every((p) => p.rarity === 'comun');
      const rarity = this.rollRarity(lastChance);
      this.buildsData.gachaPity = rarity === 'legendario' ? 0 : this.buildsData.gachaPity + 1;
      const pool = LINES_BY_RARITY[rarity];
      const line = pool[randomInt(pool.length)];
      const isNew = !this.state.unlockedIds.includes(line.lineId);
      const refund = isNew ? 0 : GACHA.refund[rarity];
      const shiny = !this.hasShinyUnlocked(line.lineId) && randomFloat() < GACHA.shiny;
      if (isNew) this.state.unlockedIds.push(line.lineId);
      if (shiny) this.buildsData.shinyLines[line.lineId] = true;
      this.buildsData.coins += refund;
      pulls.push({ line, rarity, isNew, refund, shiny });
    }
    this.saveUnlocks();
    this.syncWithToday();
    this.saveBuildsData();
    return { ok: true, msg: '', pulls };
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
    if (!this.isRotomHackUnlocked()) return;
    this.state.unlockedIds = [...new Set([...this.state.unlockedIds, ...ALL_GAME_LINES.map((l) => l.lineId)])];
    for (const line of ALL_GAME_LINES) {
      const entry = this.ensureEvoEntry(line.lineId);
      const maxThresh = line.xpThresholds[line.xpThresholds.length - 1] || 0;
      entry.xp = Math.max(entry.xp, maxThresh);
      entry.battles = Math.max(entry.battles, 18);
      if (!this.buildsData.deltaLines[line.lineId]) {
        this.buildsData.deltaLines[line.lineId] = rollRandomDeltaTypeForPokemon(line.basicForm);
      }
    }
    this.saveUnlocks();
    this.saveEvoProgress();
    this.saveBuildsData();
    this.syncWithToday();
  }

  submitRotomCode(rawInput) {
    const secret = EXCLUSIVE_LINES.find((l) => l.code === rawInput);
    if (secret) {
      this.buildsData[`${secret.code.toLowerCase()}Unlocked`] = true;
      this.saveBuildsData();
      const names = EXCLUSIVE_LINES.filter((l) => l.code === rawInput).map((l) => l.basicForm.name).join(', ');
      return { ok: true, message: `💥 ¡CÓDIGO ${secret.code} ACEPTADO! Se unieron a tu plantel: ${names}.` };
    }
    // Validación 100% literal y case-sensitive: SOLO "FASO" es válido
    if (rawInput !== 'FASO') {
      return {
        ok: false,
        message: '¡Lo siento, mis funciones aun no están disponibles!',
      };
    }
    this.buildsData.rotomHackUnlocked = true;
    this.buildsData.unlockedTms = TM_CATALOG.map((t) => t.id);
    this.unlockEverythingViaRotomFaso();
    return {
      ok: true,
      message: '⚡ ¡CÓDIGO FASO ACEPTADO! Todo desbloqueado: Pokémon, fases, MT, skins y Shiny, con monedas infinitas.',
    };
  }

  hasShinyUnlocked(lineOrFormId) {
    if (getLineById(lineOrFormId).exclusive) return false;
    const lineId = getLineById(lineOrFormId).lineId;
    return this.isRotomHackUnlocked() || Boolean(this.buildsData.shinyLines[lineId]);
  }

  getDeltaType(lineOrFormId) {
    if (getLineById(lineOrFormId).exclusive) return null;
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
    const learnList = getLearnset(line.lineId).filter((m) => m.slot === slot);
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

  getFighterBuildConfig(lineOrFormId, { forCpu = false, side = 1 } = {}) {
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

    const eq = this.ensureBuildEntry(line.lineId, side);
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
      altUlt: eq.useAltUlt ? this.getAltUltType(line.lineId, side) : null,
    };
  }

  setEquippedMove(lineOrFormId, slot, moveId, side = 1) {
    const eq = this.ensureBuildEntry(lineOrFormId, side);
    if (slot === 'physical' || slot === 'special') {
      eq[slot] = moveId || 'default';
      this.saveBuildsData();
    }
  }

  toggleOwnedShiny(lineOrFormId, side = 1) {
    const lineId = getLineById(lineOrFormId).lineId;
    if (!this.hasShinyUnlocked(lineId)) return false;
    const eq = this.ensureBuildEntry(lineId, side);
    eq.useShiny = !eq.useShiny;
    this.saveBuildsData();
    return eq.useShiny;
  }

  toggleOwnedDelta(lineOrFormId, side = 1) {
    const lineId = getLineById(lineOrFormId).lineId;
    if (!this.getDeltaType(lineId)) return false;
    const eq = this.ensureBuildEntry(lineId, side);
    eq.useDelta = !eq.useDelta;
    this.saveBuildsData();
    return eq.useDelta;
  }

  // --- DESBLOQUEOS 100% ALEATORIOS POR JUGADOR ---
  loadOrInitUnlocks() {
    let avoidStarter = null;
    try {
      const rawV3 = localStorage.getItem(UNLOCK_STORAGE_KEY);
      const rawLegacy = !rawV3 ? localStorage.getItem(LEGACY_UNLOCK_KEY) : null;
      const raw = rawV3 || rawLegacy;
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed.unlockedIds)) {
          const unlockedIds = parsed.unlockedIds
            .map((id) => ALL_GAME_LINES.find((l) => l.lineId === id || l.stages.some((s) => s.id === id))?.lineId)
            .filter((id, idx, arr) => id && arr.indexOf(id) === idx);

          const keepExisting = Boolean(rawV3) || unlockedIds.length > 1 || Number(parsed.matchesToday) > 0;
          if (keepExisting) {
            if (unlockedIds.length === 0) unlockedIds.push(this.rollStarter());
            const migrated = {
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

    const starter = this.rollStarter(avoidStarter);
    const fresh = {
      unlockedIds: [starter],
      lastPlayDay: getLocalDayString(),
      unlockedToday: 0,
      matchesToday: 0,
    };
    this.saveUnlocks(fresh);
    return fresh;
  }

  rollStarter(avoid = null) {
    const pool = BASIC_LINES.filter((l) => l.lineId !== avoid);
    return pool[randomInt(pool.length)].lineId;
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
    if (this.unlockedSet?.size !== this.state.unlockedIds.length) this.unlockedSet = new Set(this.state.unlockedIds);
  }

  isUnlocked(lineOrFormId) {
    this.syncWithToday();
    const line = getLineById(lineOrFormId);
    if (line.exclusive) return Boolean(this.buildsData[`${line.code.toLowerCase()}Unlocked`]);
    return this.unlockedSet.has(line.lineId);
  }

  getUnlockedIds() {
    this.syncWithToday();
    return [...this.state.unlockedIds];
  }

  getFirstUnlockedId() {
    return this.state.unlockedIds[0];
  }

  getRandomUnlockedId() {
    this.syncWithToday();
    const list = this.state.unlockedIds;
    return list[randomInt(list.length)];
  }

  getRemainingFree() {
    this.syncWithToday();
    const lockedCount = BASIC_LINES.filter((l) => !this.unlockedSet.has(l.lineId)).length;
    return Math.min(lockedCount, Math.max(0, FREE_SLOTS - this.state.unlockedIds.length));
  }

  getNextUnlockCountdownText() {
    this.syncWithToday();
    const total = ALL_GAME_LINES.length;
    const cur = this.state.unlockedIds.length;
    const tmsCount = this.buildsData.unlockedTms.length;
    const coins = this.getCoinsLabel();
    if (cur >= total) {
      return `🏆 ¡${total}/${total} Pokémon! • 💿 ${tmsCount}/${TM_CATALOG.length} MTs • 🪙 ${coins} Monedas`;
    }
    if (this.getRemainingFree() > 0) {
      return `🎁 ${cur}/${FREE_SLOTS} Pokémon • 🪙 ${coins} • Cada combate, ganes o pierdas, te da un Pokémon básico nuevo`;
    }
    return '¡Ya desbloqueaste 10 Pokémon de distintas especies! Ahora puedes combatir para ganar monedas y adquirirlos en Tienda o por Gacha.';
  }

  // Cada combate regala un Pokémon básico (común) hasta completar los espacios gratis
  tryUnlockFromBattle() {
    if (this.getRemainingFree() <= 0) return null;
    const locked = BASIC_LINES.filter((l) => !this.unlockedSet.has(l.lineId));
    const pickedId = locked[randomInt(locked.length)].lineId;
    this.unlockLine(pickedId);
    return getPokemonByLineAndStage(pickedId, 0);
  }

  // Alcanzar una fase peleando la deja elegible para siempre
  reachFormInBattle(formId) {
    const line = getLineById(formId);
    const idx = line.stages.findIndex((s) => s.id === formId);
    if (idx < 0) return null;
    const isNewLine = !this.isUnlocked(line.lineId);
    if (!isNewLine && this.getMaxUnlockedStage(line.lineId) >= idx) return null;
    if (isNewLine) this.unlockLine(line.lineId);
    const entry = this.ensureEvoEntry(line.lineId);
    entry.xp = Math.max(entry.xp, line.xpThresholds[idx] || 0);
    entry.selectedStage = idx;
    this.saveEvoProgress();
    return line.stages[idx];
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
    // Con el código FASO todas las fases se pueden elegir sin juntar XP
    if (this.isRotomHackUnlocked()) return line.stages.length - 1;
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
    const prevXp = entry.xp;
    entry.xp += xpGained;
    entry.battles += 1;

    const newMaxStage = this.getMaxUnlockedStage(line.lineId);
    const evolved = newMaxStage > prevMaxStage;
    if (evolved) {
      entry.selectedStage = newMaxStage;
    }
    this.saveEvoProgress();

    // Con varias evoluciones posibles (Eevee, Tyrogue...), cada 200 XP se consigue una al azar
    let branchForm = null;
    if (line.finalForm.evoOptions && Math.floor(entry.xp / 200) > Math.floor(prevXp / 200)) {
      const locked = line.finalForm.evoOptions.filter((id) => !this.isUnlocked(id));
      if (locked.length > 0) {
        const branch = getLineById(locked[randomInt(locked.length)]);
        this.unlockLine(branch.lineId);
        branchForm = branch.basicForm;
      }
    }

    // 1. Verificar nuevos ataques propios aprendidos por combates jugados
    const newlyLearnedMoves = getLearnset(line.lineId).filter(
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

    const coinsEarned = won ? MATCH_COINS.win : MATCH_COINS.loss;
    this.addCoins(coinsEarned);

    // 3. Pokémon básico gratis
    this.syncWithToday();
    this.state.matchesToday += 1;
    this.saveUnlocks();
    const unlockedNewPokemon = this.tryUnlockFromBattle();

    // 4. Tirada aleatoria de Shiny (al estilo juegos Nintendo: ~10% por combate o si apareció Shiny salvaje)
    let unlockedShinyFor = null;
    const targetForShiny = unlockedNewPokemon ? unlockedNewPokemon.lineId : line.lineId;
    if (!getLineById(targetForShiny).exclusive && !this.hasShinyUnlocked(targetForShiny) && (wildShinySeen || randomFloat() < 0.1)) {
      this.buildsData.shinyLines[targetForShiny] = true;
      const eq = this.ensureBuildEntry(targetForShiny);
      eq.useShiny = true;
      unlockedShinyFor = getPokemonByLineAndStage(targetForShiny, 0).name;
    }

    // 5. Escasa probabilidad (~8%) de descubrir una Especie Delta (δ) de otro tipo elemental!
    let unlockedDeltaInfo = null;
    const targetForDelta = unlockedNewPokemon ? unlockedNewPokemon.lineId : line.lineId;
    if (!getLineById(targetForDelta).exclusive && !this.buildsData.deltaLines[targetForDelta] && randomFloat() < 0.085) {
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
      branchForm,
      newlyLearnedMoves,
      unlockedTm,
      unlockedShinyFor,
      unlockedDeltaInfo,
      unlockedNewPokemon,
      coinsEarned,
      slots: this.state.unlockedIds.length,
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

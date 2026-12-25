// Catálogo de Pokémon: las líneas de abajo están ajustadas a mano; el resto de las especies sale de species.js.
// Todos los Pokémon comienzan en su Fase Básica (ej. Charmander, Bulbasaur, Squirtle, Pichu, Riolu, Froakie...)
// y al jugar combates ganan Experiencia (XP) evolucionando progresivamente hasta su Fase Final.

import { N3_CHARACTERS } from './n3.js';
import { SPECIES_LINES } from './species.js';

export const TYPE_CHART = {
  normal: { strong: [], weak: ['rock', 'steel', 'ghost'] },
  electric: { strong: ['water', 'flying'], weak: ['electric', 'grass', 'dragon', 'ground'] },
  fire: { strong: ['grass', 'bug', 'steel'], weak: ['water', 'fire', 'dragon', 'rock'] },
  water: { strong: ['fire', 'ground', 'rock'], weak: ['water', 'grass', 'dragon'] },
  grass: { strong: ['water', 'ground', 'rock'], weak: ['fire', 'grass', 'bug', 'dragon', 'steel', 'flying'] },
  fighting: { strong: ['normal', 'steel', 'rock', 'dark'], weak: ['psychic', 'fairy', 'bug', 'ghost', 'flying'] },
  psychic: { strong: ['fighting', 'poison'], weak: ['psychic', 'steel', 'dark'] },
  ghost: { strong: ['psychic', 'ghost'], weak: ['dark'] },
  dragon: { strong: ['dragon'], weak: ['steel', 'fairy'] },
  steel: { strong: ['fairy', 'rock'], weak: ['fire', 'water', 'electric', 'steel'] },
  bug: { strong: ['grass', 'psychic', 'dark'], weak: ['fire', 'fighting', 'ghost', 'steel', 'fairy', 'flying'] },
  fairy: { strong: ['fighting', 'dragon', 'dark'], weak: ['fire', 'steel', 'poison'] },
  flying: { strong: ['grass', 'fighting', 'bug'], weak: ['electric', 'rock', 'steel'] },
  ground: { strong: ['fire', 'electric', 'steel', 'rock', 'poison'], weak: ['grass', 'bug'] },
  rock: { strong: ['fire', 'flying', 'bug', 'ice'], weak: ['fighting', 'ground', 'steel'] },
  ice: { strong: ['grass', 'dragon', 'flying', 'ground'], weak: ['fire', 'water', 'steel', 'ice'] },
  poison: { strong: ['grass', 'fairy'], weak: ['poison', 'ground', 'rock', 'ghost', 'steel'] },
  dark: { strong: ['psychic', 'ghost'], weak: ['fighting', 'dark', 'fairy'] },
};

const SECONDARY_TYPE_BY_ID = {
  charizard: 'flying',
  bulbasaur: 'poison',
  ivysaur: 'poison',
  venusaur: 'poison',
  gastly: 'poison',
  haunter: 'poison',
  gengar: 'poison',
  dragonite: 'flying',
  scyther: 'flying',
  scizor: 'steel',
  combusken: 'fighting',
  blaziken: 'fighting',
  ralts: 'psychic',
  kirlia: 'psychic',
  gardevoir: 'psychic',
  gible: 'ground',
  gabite: 'ground',
  garchomp: 'ground',
  lucario: 'steel',
  greninja: 'dark',
  beldum: 'psychic',
  metang: 'psychic',
  metagross: 'psychic',
  marshtomp: 'ground',
  swampert: 'ground',
  torterra: 'ground',
  monferno: 'fighting',
  infernape: 'fighting',
  empoleon: 'steel',
  larvitar: 'ground',
  pupitar: 'ground',
  tyranitar: 'dark',
  salamence: 'flying',
  gyarados: 'flying',
  nidoking: 'ground',
  geodude: 'ground',
  graveler: 'ground',
  golem: 'ground',
  zubat: 'flying',
  golbat: 'flying',
  crobat: 'flying',
  aron: 'rock',
  lairon: 'rock',
  aggron: 'rock',
  vibrava: 'dragon',
  flygon: 'dragon',
  sneasel: 'ice',
  weavile: 'ice',
  litwick: 'fire',
  lampent: 'fire',
  chandelure: 'fire',
  honedge: 'ghost',
  doublade: 'ghost',
  aegislash: 'ghost',
  rowlet: 'flying',
  dartrix: 'flying',
  decidueye: 'ghost',
  lugia: 'flying',
  hooh: 'flying',
  groudon: 'fire',
  rayquaza: 'flying',
  dialga: 'dragon',
  giratina: 'dragon',
  rotom: 'ghost',
};

const MELEE_ULT_LINES = new Set([
  'machamp',
  'blaziken',
  'scizor',
  'garchomp',
  'metagross',
  'groudon',
  'rayquaza',
  'feraligatr',
  'swampert',
  'torterra',
  'infernape',
  'tyranitar',
  'gyarados',
  'arcanine',
  'nidoking',
  'golem',
  'crobat',
  'aggron',
  'luxray',
  'weavile',
  'aegislash',
  'giratina',
]);

export function getTypeMultiplier(attackType, defenderPrimaryType, defenderSecondaryType = null) {
  if (!attackType || !defenderPrimaryType) return 1;
  const calcSingle = (atkT, defT) => {
    const row = TYPE_CHART[atkT];
    if (!row || !defT) return 1;
    if (row.strong && row.strong.includes(defT)) return 1.25;
    if (row.weak && row.weak.includes(defT)) return 0.8;
    return 1;
  };
  let mult = calcSingle(attackType, defenderPrimaryType);
  if (defenderSecondaryType && defenderSecondaryType !== defenderPrimaryType) {
    const sec = calcSingle(attackType, defenderSecondaryType);
    mult *= sec > 1 ? 1.1 : sec < 1 ? 0.9 : 1;
  }
  return Number(Math.max(0.7, Math.min(1.4, mult)).toFixed(2));
}

export function getTypeMatchupSummary(primaryType, secondaryType = null) {
  const strongSet = new Set();
  const weakToSet = new Set();
  const resistSet = new Set();

  const row1 = TYPE_CHART[primaryType];
  if (row1?.strong) row1.strong.forEach((t) => strongSet.add(t));
  if ( secondaryType && TYPE_CHART[secondaryType]?.strong ) {
    TYPE_CHART[secondaryType].strong.forEach((t) => strongSet.add(t));
  }

  for (const candType of Object.keys(TYPE_CHART)) {
    const mult = getTypeMultiplier(candType, primaryType, secondaryType);
    if (mult >= 1.25) weakToSet.add(candType);
    else if (mult <= 0.8) resistSet.add(candType);
  }

  return {
    strongAgainst: [...strongSet].slice(0, 4),
    weakTo: [...weakToSet].slice(0, 4),
    resists: [...resistSet].slice(0, 4),
  };
}

function withDerivedStats(poke) {
  const s = poke.baseStats;
  const hp = Math.round(1380 + s.hp * 6.8);
  // La Velocidad base manda el ritmo: cuánto corre, cada cuánto ataca, cuánto tarda en recargar y en reponerse
  const clamp = (v, min, max) => Math.min(max, Math.max(min, v));
  const speed = Math.round(clamp(190 + s.spe * 1.75, 215, 470));
  const atkSpeed = Number(clamp(0.48 + s.spe * 0.0078, 0.62, 1.45).toFixed(2));
  const physInterval = Number(clamp(0.36 / atkSpeed, 0.25, 0.58).toFixed(3));
  const specCooldown = Number(clamp((poke.moves.special.baseCd * 0.72) / atkSpeed, 0.45, 1.1).toFixed(2));
  const hitRecovery = Number(clamp(1.16 - s.spe * 0.0022, 0.88, 1.1).toFixed(2));

  const estPhysDmg = Math.round(poke.moves.physical.power * 0.88 * (s.atk / 92));
  const estSpecDmg = Math.round(
    poke.moves.special.power * 0.88 * (poke.moves.special.hits || 1) * (s.spa / 100)
  );
    const ultCat = poke.moves.ultimate.category || 'special';
  const ultStyle = poke.moves.ultimate.style || (MELEE_ULT_LINES.has(poke.lineId) ? 'melee' : 'ranged');
  const estUltDmg = Math.round(
    poke.moves.ultimate.power * 0.88 * (ultCat === 'special' ? s.spa / 100 : s.atk / 92)
  );

  return {
    ...poke,
    secondaryType: poke.secondaryType || SECONDARY_TYPE_BY_ID[poke.id] || null,
    hp,
    speed,
    atkSpeed,
    hitRecovery,
    physInterval,
    estPhysDmg,
    estSpecDmg,
    estUltDmg,
    moves: {
      ...poke.moves,
      special: {
        ...poke.moves.special,
        cooldown: specCooldown,
      },
      ultimate: {
        ...poke.moves.ultimate,
        style: ultStyle,
      },
    },
  };
}

// Definición de las 16 líneas evolutivas (de Fase Básica a Fase Final)
const RAW_LINES = [
  {
    lineId: 'pikachu',
    color: '#facc15',
    xpThresholds: [0, 100, 260],
    stages: [
      {
        id: 'pichu',
        dex: '#172',
        name: 'Pichu',
        type: 'electric',
        typeLabel: 'Eléctrico',
        role: 'Fase Básica • Chispa Ágil',
        baseStats: { hp: 35, atk: 55, def: 38, spa: 72, spd: 48, spe: 88 },
        jumpForce: 625,
        maxJumps: 2,
        weight: 0.75,
        width: 32,
        height: 36,
        muzzleY: 18,
        passive: { kind: 'speed', name: 'Chispa Viva', badge: '⚡ VELOCIDAD+', desc: 'A 50% HP: +24% velocidad y recarga eléctrica rápida.' },
        moves: {
          physical: { name: 'Golpe Cola', power: 36, category: 'physical', desc: 'Golpes rápidos a corta distancia.' },
          special: { name: 'Impactrueno', power: 60, baseCd: 0.82, category: 'special', desc: 'Chispa eléctrica que empuja al rival.' },
          ultimate: { name: 'Chispazo', power: 145, category: 'special', desc: 'Descarga eléctrica desde el cielo.' },
        },
      },
      {
        id: 'pikachu',
        dex: '#025',
        name: 'Pikachu',
        type: 'electric',
        typeLabel: 'Eléctrico',
        role: 'Fase Media • Velocista Especial',
        baseStats: { hp: 50, atk: 76, def: 52, spa: 96, spd: 60, spe: 108 },
        jumpForce: 635,
        maxJumps: 2,
        weight: 0.85,
        width: 38,
        height: 44,
        muzzleY: 22,
        passive: { kind: 'speed', name: 'Sobrecarga Estática', badge: '⚡ VELOCIDAD+', desc: 'A 50% HP: +26% velocidad y menor enfriamiento.' },
        moves: {
          physical: { name: 'Cola Férrea', power: 41, category: 'physical', desc: 'Golpes físicos muy veloces.' },
          special: { name: 'Rayo', power: 67, baseCd: 0.8, category: 'special', desc: 'Disparo eléctrico que empuja a distancia.' },
          ultimate: { name: 'Trueno', power: 155, category: 'special', desc: 'Relámpagos concentrados sobre el rival.' },
        },
      },
      {
        id: 'raichu',
        dex: '#026',
        name: 'Raichu',
        type: 'electric',
        typeLabel: 'Eléctrico',
        role: 'Fase Final • Maestro del Trueno (Spe 115)',
        baseStats: { hp: 68, atk: 92, def: 65, spa: 112, spd: 82, spe: 115 },
        jumpForce: 645,
        maxJumps: 2,
        weight: 0.98,
        width: 42,
        height: 50,
        muzzleY: 26,
        passive: { kind: 'speed', name: 'Pararrayos Supremo', badge: '⚡ TURBO+', desc: 'A 50% HP: +28% velocidad y cadencia eléctrica máxima.' },
        moves: {
          physical: { name: 'Placaje Eléctrico', power: 46, category: 'physical', desc: 'Golpes electrificados veloces y firmes.' },
          special: { name: 'Bola Voltio', power: 73, baseCd: 0.78, category: 'special', desc: 'Descarga de alto voltaje y gran empuje.' },
          ultimate: { name: 'Tormenta de Truenos', power: 162, category: 'special', desc: 'Doble columna de relámpagos devastadores.' },
        },
      },
    ],
  },
  {
    lineId: 'charizard',
    color: '#f97316',
    xpThresholds: [0, 100, 260],
    stages: [
      {
        id: 'charmander',
        dex: '#004',
        name: 'Charmander',
        type: 'fire',
        typeLabel: 'Fuego',
        role: 'Fase Básica • Lagartija Ígnea',
        baseStats: { hp: 44, atk: 58, def: 48, spa: 70, spd: 54, spe: 72 },
        jumpForce: 605,
        maxJumps: 2,
        weight: 0.84,
        width: 34,
        height: 40,
        muzzleY: 22,
        passive: { kind: 'boost', name: 'Mar Llamas', badge: '🔥 MAR LLAMAS', desc: 'A 50% HP: Acelera sus ataques y aviva su cola de fuego.' },
        moves: {
          physical: { name: 'Arañazo', power: 38, category: 'physical', desc: 'Zarpazos rápidos de corta distancia.' },
          special: { name: 'Ascuas', power: 62, baseCd: 0.9, category: 'special', desc: 'Brasa ardiente que quema y empuja.' },
          ultimate: { name: 'Pirotecnia', power: 146, category: 'special', desc: 'Estallido de fuego frontal.' },
        },
      },
      {
        id: 'charmeleon',
        dex: '#005',
        name: 'Charmeleon',
        type: 'fire',
        typeLabel: 'Fuego',
        role: 'Fase Media • Combatiente Ardiente',
        baseStats: { hp: 62, atk: 70, def: 62, spa: 88, spd: 68, spe: 86 },
        jumpForce: 615,
        maxJumps: 2,
        weight: 1.02,
        width: 40,
        height: 48,
        muzzleY: 28,
        passive: { kind: 'boost', name: 'Furia Ígnea', badge: '🔥 FURIA+', desc: 'A 50% HP: Mayor velocidad de ataque y recarga de fuego.' },
        moves: {
          physical: { name: 'Cuchillada', power: 43, category: 'physical', desc: 'Zarpazos feroces con garras afiladas.' },
          special: { name: 'Colmillo Ígneo', power: 68, baseCd: 0.88, category: 'special', desc: 'Esfera de llamas que quema y hace retroceder.' },
          ultimate: { name: 'Infierno', power: 154, category: 'special', desc: 'Pilares ardientes frente a Charmeleon.' },
        },
      },
      {
        id: 'charizard',
        dex: '#006',
        name: 'Charizard',
        type: 'fire',
        typeLabel: 'Fuego / Volador',
        role: 'Fase Final • Artillero Aéreo (3 Saltos)',
        baseStats: { hp: 78, atk: 84, def: 78, spa: 109, spd: 85, spe: 100 },
        jumpForce: 595,
        maxJumps: 3,
        weight: 1.24,
        width: 48,
        height: 58,
        muzzleY: 36,
        passive: { kind: 'flight', name: 'Alas en Llamas', badge: '🔥 ALAS +14%', desc: 'A 50% HP: Sus alas avivan el fuego: +14% de poder.' },
        moves: {
          physical: { name: 'Garra Dragón', power: 46, category: 'physical', desc: 'Zarpazos dracónicos contundentes.' },
          special: { name: 'Lanzallamas', power: 72, baseCd: 0.88, category: 'special', desc: 'Bola de fuego explosiva que quema y empuja.' },
          ultimate: { name: 'Anillo Ígneo', power: 162, category: 'special', desc: 'Columnas explosivas de llamaradas.' },
        },
      },
    ],
  },
  {
    lineId: 'venusaur',
    color: '#22c55e',
    xpThresholds: [0, 100, 260],
    stages: [
      {
        id: 'bulbasaur',
        dex: '#001',
        name: 'Bulbasaur',
        type: 'grass',
        typeLabel: 'Planta / Veneno',
        role: 'Fase Básica • Semilla Defensiva',
        baseStats: { hp: 48, atk: 54, def: 54, spa: 70, spd: 70, spe: 55 },
        jumpForce: 595,
        maxJumps: 2,
        weight: 0.92,
        width: 36,
        height: 38,
        muzzleY: 20,
        passive: { kind: 'regen', name: 'Síntesis', badge: '🌿 REGENERACIÓN', desc: 'A 50% HP: Regenera vida poco a poco.' },
        moves: {
          physical: { name: 'Placaje Cepa', power: 39, category: 'physical', desc: 'Golpes firmes con lianas jóvenes.' },
          special: { name: 'Hoja Afilada', power: 31, hits: 2, baseCd: 0.9, category: 'special', desc: 'Doble hoja cortante que empuja.' },
          ultimate: { name: 'Bomba Germen', power: 148, category: 'special', desc: 'Haz concentrado de energía natural.' },
        },
      },
      {
        id: 'ivysaur',
        dex: '#002',
        name: 'Ivysaur',
        type: 'grass',
        typeLabel: 'Planta / Veneno',
        role: 'Fase Media • Guardián Floral',
        baseStats: { hp: 64, atk: 66, def: 68, spa: 84, spd: 84, spe: 68 },
        jumpForce: 590,
        maxJumps: 2,
        weight: 1.1,
        width: 42,
        height: 44,
        muzzleY: 24,
        passive: { kind: 'regen', name: 'Espesura', badge: '🌿 REGENERACIÓN', desc: 'A 50% HP: Regenera vida constantemente.' },
        moves: {
          physical: { name: 'Látigo Cepa', power: 43, category: 'physical', desc: 'Latigazos dobles de buen alcance.' },
          special: { name: 'Hoja Mágica', power: 34, hits: 2, baseCd: 0.88, category: 'special', desc: 'Ráfaga doble de hojas con empuje.' },
          ultimate: { name: 'Rayo Solar', power: 156, category: 'special', desc: 'Potente rayo de luz solar.' },
        },
      },
      {
        id: 'venusaur',
        dex: '#003',
        name: 'Venusaur',
        type: 'grass',
        typeLabel: 'Planta / Veneno',
        role: 'Fase Final • Tanque Botánico (SpA/SpD 100)',
        baseStats: { hp: 80, atk: 82, def: 83, spa: 100, spd: 100, spe: 80 },
        jumpForce: 585,
        maxJumps: 2,
        weight: 1.32,
        width: 50,
        height: 52,
        muzzleY: 28,
        passive: { kind: 'regen', name: 'Espesura Vital', badge: '🌿 REGENERACIÓN', desc: 'A 50% HP: Regenera vida gradualmente en combate.' },
        moves: {
          physical: { name: 'Latigazo', power: 46, category: 'physical', desc: 'Latigazos pesados de gran firmeza.' },
          special: { name: 'Tormenta Floral', power: 36, hits: 2, baseCd: 0.86, category: 'special', desc: 'Ráfaga doble de hojas cortantes que empujan.' },
          ultimate: { name: 'Rayo Solar', power: 165, category: 'special', desc: 'Haz solar gigante que cruza toda la arena.' },
        },
      },
    ],
  },
  {
    lineId: 'blastoise',
    color: '#3b82f6',
    xpThresholds: [0, 100, 260],
    stages: [
      {
        id: 'squirtle',
        dex: '#007',
        name: 'Squirtle',
        type: 'water',
        typeLabel: 'Agua',
        role: 'Fase Básica • Tortuga Acorazada',
        baseStats: { hp: 48, atk: 54, def: 70, spa: 58, spd: 68, spe: 52 },
        jumpForce: 600,
        maxJumps: 2,
        weight: 0.9,
        width: 34,
        height: 40,
        muzzleY: 22,
        passive: { kind: 'armor', name: 'Caparazón', badge: '🛡️ CORAZA -20%', desc: 'A 50% HP: Reduce 20% el daño recibido.' },
        moves: {
          physical: { name: 'Placaje', power: 39, category: 'physical', desc: 'Golpe sólido con caparazón.' },
          special: { name: 'Pistola Agua', power: 63, baseCd: 0.88, category: 'special', desc: 'Chorro de agua que empuja al rival.' },
          ultimate: { name: 'Acua Cola', power: 148, category: 'special', desc: 'Torrente de agua a presión.' },
        },
      },
      {
        id: 'wartortle',
        dex: '#008',
        name: 'Wartortle',
        type: 'water',
        typeLabel: 'Agua',
        role: 'Fase Media • Defensor Marino',
        baseStats: { hp: 63, atk: 68, def: 84, spa: 72, spd: 84, spe: 65 },
        jumpForce: 595,
        maxJumps: 2,
        weight: 1.1,
        width: 40,
        height: 48,
        muzzleY: 27,
        passive: { kind: 'armor', name: 'Torrente Blindado', badge: '🛡️ CORAZA -20%', desc: 'A 50% HP: Recibe 20% menos daño y empuja más.' },
        moves: {
          physical: { name: 'Giro Rápido', power: 44, category: 'physical', desc: 'Embestida giratoria resistente.' },
          special: { name: 'Hidropulso', power: 69, baseCd: 0.87, category: 'special', desc: 'Disparo de agua con fuerte retroceso.' },
          ultimate: { name: 'Hidrobomba', power: 156, category: 'special', desc: 'Cañón de agua de largo alcance.' },
        },
      },
      {
        id: 'blastoise',
        dex: '#009',
        name: 'Blastoise',
        type: 'water',
        typeLabel: 'Agua',
        role: 'Fase Final • Fortaleza Acorazada (Def 100)',
        baseStats: { hp: 79, atk: 83, def: 100, spa: 85, spd: 105, spe: 78 },
        jumpForce: 590,
        maxJumps: 2,
        weight: 1.34,
        width: 48,
        height: 56,
        muzzleY: 34,
        passive: { kind: 'armor', name: 'Coraza Torrente', badge: '🛡️ CORAZA -20%', desc: 'A 50% HP: Recibe 20% menos daño y sus cañones empujan más.' },
        moves: {
          physical: { name: 'Cabezazo', power: 48, category: 'physical', desc: 'Embestida pesada con su coraza.' },
          special: { name: 'Hidropulso', power: 74, baseCd: 0.86, category: 'special', desc: 'Chorro hidráulico con máximo empuje.' },
          ultimate: { name: 'Hidrocañón', power: 164, category: 'special', desc: 'Doble cañonazo hidráulico devastador.' },
        },
      },
    ],
  },
  {
    lineId: 'alakazam',
    color: '#eab308',
    xpThresholds: [0, 100, 260],
    stages: [
      {
        id: 'abra',
        dex: '#063',
        name: 'Abra',
        type: 'psychic',
        typeLabel: 'Psíquico',
        role: 'Fase Básica • Aprendiz Psíquico',
        baseStats: { hp: 36, atk: 32, def: 30, spa: 105, spd: 62, spe: 92 },
        jumpForce: 625,
        maxJumps: 2,
        weight: 0.72,
        width: 34,
        height: 40,
        muzzleY: 22,
        passive: { kind: 'teleport', name: 'Teletransporte', badge: '🔮 TELETRANSPORTE', desc: 'A 50% HP: Su Dash lo teletransporta al instante.' },
        moves: {
          physical: { name: 'Golpe Zen', power: 33, category: 'physical', desc: 'Toque físico débil pero rápido.' },
          special: { name: 'Confusión', power: 65, baseCd: 0.82, category: 'special', desc: 'Orbe mental con rastreo y empuje.' },
          ultimate: { name: 'Psicoonda', power: 146, category: 'special', desc: 'Estallido psíquico sobre el rival.' },
        },
      },
      {
        id: 'kadabra',
        dex: '#064',
        name: 'Kadabra',
        type: 'psychic',
        typeLabel: 'Psíquico',
        role: 'Fase Media • Mentalista Veloz',
        baseStats: { hp: 46, atk: 42, def: 38, spa: 120, spd: 78, spe: 106 },
        jumpForce: 630,
        maxJumps: 2,
        weight: 0.78,
        width: 38,
        height: 46,
        muzzleY: 26,
        passive: { kind: 'teleport', name: 'Foco Mental', badge: '🔮 TELETRANSPORTE', desc: 'A 50% HP: Teletransporte instantáneo con Dash o ↑.' },
        moves: {
          physical: { name: 'Cuchara Kinética', power: 36, category: 'physical', desc: 'Golpe defensivo rápido.' },
          special: { name: 'Psicorrayo', power: 70, baseCd: 0.8, category: 'special', desc: 'Orbe psíquico veloz de alto daño.' },
          ultimate: { name: 'Premonición', power: 152, category: 'special', desc: 'Descarga mental concentrada.' },
        },
      },
      {
        id: 'alakazam',
        dex: '#065',
        name: 'Alakazam',
        type: 'psychic',
        typeLabel: 'Psíquico',
        role: 'Fase Final • Mago Relámpago (SpA 135)',
        baseStats: { hp: 55, atk: 50, def: 45, spa: 135, spd: 95, spe: 120 },
        jumpForce: 635,
        maxJumps: 2,
        weight: 0.82,
        width: 40,
        height: 52,
        muzzleY: 30,
        passive: { kind: 'teleport', name: 'Mente Telequinética', badge: '🔮 TELETRANSPORTE', desc: 'A 50% HP: Su Dash o ↑ en el aire lo teletransporta.' },
        moves: {
          physical: { name: 'Cuchara Doble', power: 38, category: 'physical', desc: 'Ataque físico débil pero velocísimo.' },
          special: { name: 'Psíquico', power: 74, baseCd: 0.78, category: 'special', desc: 'Orbe mental demoledor (SpA 135) con empuje.' },
          ultimate: { name: 'Premonición', power: 158, category: 'special', desc: 'Explosión telequinética sobre el rival.' },
        },
      },
    ],
  },
  {
    lineId: 'machamp',
    color: '#f59e0b',
    xpThresholds: [0, 100, 260],
    stages: [
      {
        id: 'machop',
        dex: '#066',
        name: 'Machop',
        type: 'fighting',
        typeLabel: 'Lucha',
        role: 'Fase Básica • Luchador Marcial',
        baseStats: { hp: 70, atk: 84, def: 54, spa: 42, spd: 46, spe: 45 },
        jumpForce: 595,
        maxJumps: 2,
        weight: 0.96,
        width: 34,
        height: 42,
        muzzleY: 24,
        passive: { kind: 'guts', name: 'Agallas', badge: '💪 AGALLAS +25%', desc: 'A 50% HP: +25% poder físico e ignora estados.' },
        moves: {
          physical: { name: 'Golpe Kárate', power: 44, category: 'physical', desc: 'Golpes marciales firmes.' },
          special: { name: 'Lanzarrocas', power: 54, baseCd: 0.98, category: 'physical', desc: 'Lanza una roca pesada que empuja.' },
          ultimate: { name: 'Sumisión', power: 150, category: 'physical', desc: 'Impacto sísmico cuerpo a cuerpo.' },
        },
      },
      {
        id: 'machoke',
        dex: '#067',
        name: 'Machoke',
        type: 'fighting',
        typeLabel: 'Lucha',
        role: 'Fase Media • Campeón Pesado',
        baseStats: { hp: 80, atk: 106, def: 70, spa: 52, spd: 64, spe: 52 },
        jumpForce: 598,
        maxJumps: 2,
        weight: 1.18,
        width: 42,
        height: 50,
        muzzleY: 29,
        passive: { kind: 'guts', name: 'Agallas Férreas', badge: '💪 AGALLAS +25%', desc: 'A 50% HP: +25% daño físico e inmunidad a quemaduras.' },
        moves: {
          physical: { name: 'Tajo Cruzado', power: 49, category: 'physical', desc: 'Puñetazos pesados de gran pegada.' },
          special: { name: 'Tumba Rocas', power: 58, baseCd: 0.97, category: 'physical', desc: 'Roca pesada que hace retroceder.' },
          ultimate: { name: 'Fuerza Bruta', power: 158, category: 'physical', desc: 'Onda marcial demoledora.' },
        },
      },
      {
        id: 'machamp',
        dex: '#068',
        name: 'Machamp',
        type: 'fighting',
        typeLabel: 'Lucha',
        role: 'Fase Final • Coloso de 4 Brazos (Atk 130)',
        baseStats: { hp: 90, atk: 130, def: 80, spa: 65, spd: 85, spe: 58 },
        jumpForce: 600,
        maxJumps: 2,
        weight: 1.35,
        width: 46,
        height: 58,
        muzzleY: 34,
        passive: { kind: 'guts', name: 'Agallas Supremas', badge: '💪 AGALLAS +25%', desc: 'A 50% HP: +25% poder físico e ignora ralentización.' },
        moves: {
          physical: { name: 'Puño Dinámico', power: 54, category: 'physical', desc: 'Cuatro puños de potencia brutal (Atk 130).' },
          special: { name: 'Roca Afilada', power: 62, baseCd: 0.96, category: 'physical', desc: 'Peñasco arrojado con gran empuje.' },
          ultimate: { name: 'A Bocajarro', power: 166, category: 'physical', desc: 'Onda de choque marcial devastadora.' },
        },
      },
    ],
  },
  {
    lineId: 'gengar',
    color: '#a855f7',
    xpThresholds: [0, 100, 260],
    stages: [
      {
        id: 'gastly',
        dex: '#092',
        name: 'Gastly',
        type: 'ghost',
        typeLabel: 'Fantasma / Veneno',
        role: 'Fase Básica • Gas Espectral',
        baseStats: { hp: 38, atk: 40, def: 36, spa: 100, spd: 44, spe: 84 },
        jumpForce: 615,
        maxJumps: 2,
        weight: 0.7,
        width: 36,
        height: 38,
        muzzleY: 20,
        passive: { kind: 'drain', name: 'Niebla Sombra', badge: '👻 FASE FANTASMA', desc: 'A 50% HP: Dash intangible y roba vida con Especial.' },
        moves: {
          physical: { name: 'Lengüetazo', power: 34, category: 'physical', desc: 'Toque fantasma rápido.' },
          special: { name: 'Tinieblas', power: 64, baseCd: 0.86, category: 'special', desc: 'Orbe oscuro que ralentiza y empuja.' },
          ultimate: { name: 'Mal de Ojo', power: 146, category: 'special', desc: 'Explosión espectral sobre el oponente.' },
        },
      },
      {
        id: 'haunter',
        dex: '#093',
        name: 'Haunter',
        type: 'ghost',
        typeLabel: 'Fantasma / Veneno',
        role: 'Fase Media • Acechador Sombrío',
        baseStats: { hp: 48, atk: 52, def: 48, spa: 115, spd: 58, spe: 96 },
        jumpForce: 618,
        maxJumps: 2,
        weight: 0.8,
        width: 40,
        height: 44,
        muzzleY: 24,
        passive: { kind: 'drain', name: 'Garras Espectrales', badge: '👻 FASE FANTASMA', desc: 'A 50% HP: Dash intangible y Bola Sombra absorbe vida.' },
        moves: {
          physical: { name: 'Garra Umbría', power: 37, category: 'physical', desc: 'Zarpazos flotantes veloces.' },
          special: { name: 'Bola Sombra', power: 69, baseCd: 0.84, category: 'special', desc: 'Esfera fantasmal de gran daño y empuje.' },
          ultimate: { name: 'Come Sueños', power: 152, category: 'special', desc: 'Vórtice oscuro alrededor del enemigo.' },
        },
      },
      {
        id: 'gengar',
        dex: '#094',
        name: 'Gengar',
        type: 'ghost',
        typeLabel: 'Fantasma / Veneno',
        role: 'Fase Final • Cañón Espectral (SpA 130 / Spe 110)',
        baseStats: { hp: 60, atk: 65, def: 60, spa: 130, spd: 75, spe: 110 },
        jumpForce: 620,
        maxJumps: 2,
        weight: 0.92,
        width: 44,
        height: 48,
        muzzleY: 26,
        passive: { kind: 'drain', name: 'Cuerpo Espectral', badge: '👻 FASE FANTASMA', desc: 'A 50% HP: Dash intangible y Bola Sombra roba vida.' },
        moves: {
          physical: { name: 'Puño Sombra', power: 40, category: 'physical', desc: 'Golpea muy rápido con daño físico moderado.' },
          special: { name: 'Bola Sombra', power: 74, baseCd: 0.82, category: 'special', desc: 'Gran daño Especial (SpA 130), empuja y ralentiza.' },
          ultimate: { name: 'Pesadilla Oscura', power: 158, category: 'special', desc: 'Detonación espectral masiva.' },
        },
      },
    ],
  },
  {
    lineId: 'dragonite',
    color: '#fb923c',
    xpThresholds: [0, 100, 260],
    stages: [
      {
        id: 'dratini',
        dex: '#147',
        name: 'Dratini',
        type: 'dragon',
        typeLabel: 'Dragón',
        role: 'Fase Básica • Pequeño Dragón',
        baseStats: { hp: 48, atk: 68, def: 50, spa: 56, spd: 54, spe: 58 },
        jumpForce: 605,
        maxJumps: 2,
        weight: 0.84,
        width: 34,
        height: 40,
        muzzleY: 22,
        passive: { kind: 'armor', name: 'Mudar Escamas', badge: '🐉 ESCAMAS -20%', desc: 'A 50% HP: Sus escamas reducen 20% el daño.' },
        moves: {
          physical: { name: 'Cola Dragón', power: 41, category: 'physical', desc: 'Latigazo dracónico firme.' },
          special: { name: 'Ciclón', power: 60, baseCd: 0.92, category: 'special', desc: 'Ráfaga dracónica que empuja.' },
          ultimate: { name: 'Furia Dragón', power: 148, category: 'special', desc: 'Impactos dracónicos desde el cielo.' },
        },
      },
      {
        id: 'dragonair',
        dex: '#148',
        name: 'Dragonair',
        type: 'dragon',
        typeLabel: 'Dragón',
        role: 'Fase Media • Serpiente Mística',
        baseStats: { hp: 66, atk: 88, def: 68, spa: 76, spd: 74, spe: 72 },
        jumpForce: 610,
        maxJumps: 2,
        weight: 1.04,
        width: 40,
        height: 50,
        muzzleY: 28,
        passive: { kind: 'armor', name: 'Escama Mística', badge: '🐉 ESCAMAS -20%', desc: 'A 50% HP: Reduce 20% todo el daño recibido.' },
        moves: {
          physical: { name: 'Acua Cola', power: 46, category: 'physical', desc: 'Golpe elegante y potente.' },
          special: { name: 'Pulso Dragón', power: 66, baseCd: 0.9, category: 'special', desc: 'Orbe místico que empuja al rival.' },
          ultimate: { name: ' Meteoro Místico', power: 156, category: 'special', desc: 'Lluvia de energía dracónica.' },
        },
      },
      {
        id: 'dragonite',
        dex: '#149',
        name: 'Dragonite',
        type: 'dragon',
        typeLabel: 'Dragón / Volador',
        role: 'Fase Final • Titán Aéreo (Atk 134)',
        baseStats: { hp: 91, atk: 134, def: 95, spa: 100, spd: 100, spe: 80 },
        jumpForce: 605,
        maxJumps: 3,
        weight: 1.36,
        width: 48,
        height: 58,
        muzzleY: 36,
        passive: { kind: 'flight_armor', name: 'Multiescamas', badge: '🐉 ESCAMAS -15%', desc: 'A 50% HP: Recibe 15% menos daño.' },
        moves: {
          physical: { name: 'Carga Dragón', power: 52, category: 'physical', desc: 'Golpes dracónicos pesadísimos (Atk 134).' },
          special: { name: 'Pulso Dragón', power: 70, baseCd: 0.9, category: 'special', desc: 'Esfera dracónica de gran empuje.' },
          ultimate: { name: 'Cometa Draco', power: 165, category: 'special', desc: 'Meteoros dracónicos sobre el rival.' },
        },
      },
    ],
  },
  {
    lineId: 'metagross',
    color: '#60a5fa',
    xpThresholds: [0, 100, 260],
    stages: [
      {
        id: 'beldum',
        dex: '#374',
        name: 'Beldum',
        type: 'steel',
        typeLabel: 'Acero / Psíquico',
        role: 'Fase Básica • Núcleo Magnético',
        baseStats: { hp: 46, atk: 62, def: 80, spa: 42, spd: 60, spe: 42 },
        jumpForce: 605,
        maxJumps: 2,
        weight: 0.95,
        width: 34,
        height: 36,
        muzzleY: 20,
        passive: { kind: 'armor', name: 'Cuerpo Puro', badge: '⚙️ BLINDAJE -20%', desc: 'A 50% HP: Blindaje magnético que reduce 20% todo el daño recibido.' },
        moves: {
          physical: { name: 'Derribo Férreo', power: 40, category: 'physical', desc: 'Embestida magnética contundente.' },
          special: { name: 'Onda Magnética', power: 58, baseCd: 0.9, category: 'special', desc: 'Pulso de acero psíquico que empuja.' },
          ultimate: { name: 'Impacto Meteoro', power: 148, style: 'melee', category: 'physical', desc: 'Cañonazo magnético a quemarropa.' },
        },
      },
      {
        id: 'metang',
        dex: '#375',
        name: 'Metang',
        type: 'steel',
        typeLabel: 'Acero / Psíquico',
        role: 'Fase Media • Garras Magnéticas',
        baseStats: { hp: 64, atk: 84, def: 100, spa: 62, spd: 80, spe: 58 },
        jumpForce: 610,
        maxJumps: 2,
        weight: 1.18,
        width: 42,
        height: 46,
        muzzleY: 25,
        passive: { kind: 'armor', name: 'Aleación Pura', badge: '⚙️ BLINDAJE -20%', desc: 'A 50% HP: Reduce 20% el daño recibido y aumenta el empuje.' },
        moves: {
          physical: { name: 'Garra Metal', power: 46, category: 'physical', desc: 'Zarpazos dobles de acero templado.' },
          special: { name: 'Foco Psíquico', power: 65, baseCd: 0.88, category: 'special', desc: 'Proyectil cromado de energía mental.' },
          ultimate: { name: 'Puño Meteoro', power: 156, style: 'melee', category: 'physical', desc: 'Asalto meteórico devastador de cerca.' },
        },
      },
      {
        id: 'metagross',
        dex: '#376',
        name: 'Metagross',
        type: 'steel',
        typeLabel: 'Acero / Psíquico',
        role: 'Fase Final • Supercomputadora Acorazada (Atk 135 / Def 130)',
        baseStats: { hp: 84, atk: 135, def: 122, spa: 95, spd: 92, spe: 72 },
        jumpForce: 605,
        maxJumps: 2,
        weight: 1.42,
        width: 50,
        height: 56,
        muzzleY: 30,
        passive: { kind: 'armor', name: 'Cuerpo Puro Supremo', badge: '⚙️ CORAZA -20%', desc: 'A 50% HP: Reduce 20% todo daño recibido e impulsa sus golpes de acero.' },
        moves: {
          physical: { name: 'Puño Meteoro', power: 53, category: 'physical', desc: 'Cuatro patas de acero con potencia colosal (Atk 135).' },
          special: { name: 'Foco Resplandor', power: 70, baseCd: 0.86, category: 'special', desc: 'Haz metálico psíquico de alto empuje.' },
          ultimate: { name: 'Meteoro Cruzado', power: 165, style: 'melee', category: 'physical', desc: 'Impacto sísmico-magnético que destroza defensas.' },
        },
      },
    ],
  },
  {
    lineId: 'scizor',
    color: '#dc2626',
    xpThresholds: [0, 150],
    stages: [
      {
        id: 'scyther',
        dex: '#123',
        name: 'Scyther',
        type: 'bug',
        typeLabel: 'Bicho / Volador',
        role: 'Fase Básica • Mantis Guadaña (Spe 105)',
        baseStats: { hp: 70, atk: 110, def: 80, spa: 55, spd: 80, spe: 105 },
        jumpForce: 635,
        maxJumps: 3,
        weight: 1.0,
        width: 42,
        height: 52,
        muzzleY: 30,
        passive: { kind: 'speed', name: 'Enjambre Veloz', badge: '🦗 VELOCIDAD+', desc: 'A 50% HP: +26% velocidad y cortes.' },
        moves: {
          physical: { name: 'Tijera X', power: 46, category: 'physical', desc: 'Guadañas veloces de gran alcance.' },
          special: { name: 'Tajo Aéreo', power: 58, baseCd: 0.84, category: 'physical', desc: 'Onda de viento cortante que empuja.' },
          ultimate: { name: 'Danza Espada', power: 154, category: 'physical', desc: 'Ráfaga perforante a máxima velocidad.' },
        },
      },
      {
        id: 'scizor',
        dex: '#212',
        name: 'Scizor',
        type: 'steel',
        typeLabel: 'Bicho / Acero',
        role: 'Fase Final • Duelista de Acero (Atk 130 / Def 100)',
        baseStats: { hp: 70, atk: 130, def: 100, spa: 55, spd: 80, spe: 68 },
        jumpForce: 615,
        maxJumps: 2,
        weight: 1.22,
        width: 42,
        height: 54,
        muzzleY: 32,
        passive: { kind: 'boost', name: 'Experto Metálico', badge: '⚙️ PUÑO BALA+', desc: 'A 50% HP: Acelera su velocidad y cadencia de tenazas.' },
        moves: {
          physical: { name: 'Puño Bala', power: 52, category: 'physical', desc: 'Tenazas de acero de altísimo daño físico (Atk 130).' },
          special: { name: 'Onda Vacío', power: 62, baseCd: 0.84, category: 'physical', desc: 'Corte metálico comprimido que empuja.' },
          ultimate: { name: 'Cabeza de Hierro', power: 162, category: 'physical', desc: 'Cañonazo metálico perforante.' },
        },
      },
    ],
  },
  {
    lineId: 'sceptile',
    color: '#4ade80',
    xpThresholds: [0, 100, 260],
    stages: [
      {
        id: 'treecko',
        dex: '#252',
        name: 'Treecko',
        type: 'grass',
        typeLabel: 'Planta',
        role: 'Fase Básica • Gecko Selvático',
        baseStats: { hp: 44, atk: 52, def: 42, spa: 70, spd: 58, spe: 78 },
        jumpForce: 635,
        maxJumps: 2,
        weight: 0.76,
        width: 34,
        height: 40,
        muzzleY: 22,
        passive: { kind: 'speed', name: 'Liviano', badge: '🍃 LIVIANO+', desc: 'A 50% HP: +25% velocidad y agilidad.' },
        moves: {
          physical: { name: 'Destructor', power: 37, category: 'physical', desc: 'Golpes acrobáticos rápidos.' },
          special: { name: 'Absorber', power: 61, baseCd: 0.84, category: 'special', desc: 'Esfera vegetal que empuja.' },
          ultimate: { name: 'Ciclón Hojas', power: 146, category: 'special', desc: 'Haz de hojas veloces.' },
        },
      },
      {
        id: 'grovyle',
        dex: '#253',
        name: 'Grovyle',
        type: 'grass',
        typeLabel: 'Planta',
        role: 'Fase Media • Cazador Ágil',
        baseStats: { hp: 56, atk: 68, def: 52, spa: 88, spd: 70, spe: 98 },
        jumpForce: 645,
        maxJumps: 2,
        weight: 0.84,
        width: 38,
        height: 48,
        muzzleY: 26,
        passive: { kind: 'speed', name: 'Impulso Forestal', badge: '🍃 LIVIANO+', desc: 'A 50% HP: +27% velocidad y menor enfriamiento.' },
        moves: {
          physical: { name: 'Hoja Aguda', power: 41, category: 'physical', desc: 'Cortes rápidos con hojas en sus brazos.' },
          special: { name: 'Energibola', power: 67, baseCd: 0.82, category: 'special', desc: 'Esfera natural con buen empuje.' },
          ultimate: { name: 'Tormenta Verde', power: 152, category: 'special', desc: 'Ráfaga concentrada de energía natural.' },
        },
      },
      {
        id: 'sceptile',
        dex: '#254',
        name: 'Sceptile',
        type: 'grass',
        typeLabel: 'Planta',
        role: 'Fase Final • Espadachín Selvático (Spe 120)',
        baseStats: { hp: 70, atk: 85, def: 65, spa: 105, spd: 85, spe: 120 },
        jumpForce: 650,
        maxJumps: 2,
        weight: 0.9,
        width: 42,
        height: 54,
        muzzleY: 30,
        passive: { kind: 'speed', name: 'Liviano Supremo', badge: '🍃 LIVIANO+', desc: 'A 50% HP: +28% velocidad y recarga acelerada.' },
        moves: {
          physical: { name: 'Hoja Aguda', power: 44, category: 'physical', desc: 'Cortes velocísimos de hojas afiladas.' },
          special: { name: 'Energibola', power: 72, baseCd: 0.8, category: 'special', desc: 'Esfera natural veloz con fuerte empuje.' },
          ultimate: { name: 'Lluevehojas', power: 158, category: 'special', desc: 'Tormenta de energía vegetal de largo alcance.' },
        },
      },
    ],
  },
  {
    lineId: 'blaziken',
    color: '#ef4444',
    xpThresholds: [0, 100, 260],
    stages: [
      {
        id: 'torchic',
        dex: '#255',
        name: 'Torchic',
        type: 'fire',
        typeLabel: 'Fuego',
        role: 'Fase Básica • Polluelo Ardiente',
        baseStats: { hp: 46, atk: 62, def: 44, spa: 70, spd: 52, spe: 55 },
        jumpForce: 615,
        maxJumps: 2,
        weight: 0.76,
        width: 32,
        height: 38,
        muzzleY: 20,
        passive: { kind: 'boost', name: 'Impulso', badge: '🔥 IMPULSO+', desc: 'A 50% HP: Aumenta notablemente su velocidad.' },
        moves: {
          physical: { name: 'Picotazo', power: 39, category: 'physical', desc: 'Picotazos rápidos de cerca.' },
          special: { name: 'Ascuas', power: 58, baseCd: 0.9, category: 'special', desc: 'Bola de fuego pequeña que empuja.' },
          ultimate: { name: 'Nitrocarga', power: 146, category: 'physical', desc: 'Embestida ardiente frontal.' },
        },
      },
      {
        id: 'combusken',
        dex: '#256',
        name: 'Combusken',
        type: 'fire',
        typeLabel: 'Fuego / Lucha',
        role: 'Fase Media • Peleador Ígneo',
        baseStats: { hp: 62, atk: 88, def: 60, spa: 85, spd: 60, spe: 66 },
        jumpForce: 630,
        maxJumps: 2,
        weight: 0.96,
        width: 38,
        height: 48,
        muzzleY: 27,
        passive: { kind: 'boost', name: 'Impulso Marcial', badge: '🔥 IMPULSO+', desc: 'A 50% HP: +26% velocidad y cadencia de patadas.' },
        moves: {
          physical: { name: 'Doble Patada', power: 45, category: 'physical', desc: 'Patadas marciales contundentes.' },
          special: { name: 'Giro Fuego', power: 62, baseCd: 0.9, category: 'special', desc: 'Llamarada que quema y empuja.' },
          ultimate: { name: 'Gancho Alto', power: 154, category: 'physical', desc: 'Torrente marcial ardiente.' },
        },
      },
      {
        id: 'blaziken',
        dex: '#257',
        name: 'Blaziken',
        type: 'fire',
        typeLabel: 'Fuego / Lucha',
        role: 'Fase Final • Destructor Físico (Atk 120)',
        baseStats: { hp: 80, atk: 120, def: 70, spa: 102, spd: 70, spe: 80 },
        jumpForce: 645,
        maxJumps: 2,
        weight: 1.14,
        width: 42,
        height: 56,
        muzzleY: 32,
        passive: { kind: 'boost', name: 'Impulso Ardiente', badge: '🔥 IMPULSO+', desc: 'A 50% HP: +28% velocidad de movimiento y patadas.' },
        moves: {
          physical: { name: 'Patada Ígnea', power: 50, category: 'physical', desc: 'Patadas abrasadoras de altísimo daño (Atk 120).' },
          special: { name: 'Giro Fuego', power: 64, baseCd: 0.9, category: 'special', desc: 'Llamarada a distancia que empuja y quema.' },
          ultimate: { name: 'Envite Ígneo', power: 162, category: 'physical', desc: 'Torrente físico abrasador.' },
        },
      },
    ],
  },
  {
    lineId: 'gardevoir',
    color: '#34d399',
    xpThresholds: [0, 100, 260],
    stages: [
      {
        id: 'ralts',
        dex: '#280',
        name: 'Ralts',
        type: 'fairy',
        typeLabel: 'Hada / Psíquico',
        role: 'Fase Básica • Empatía Astral',
        baseStats: { hp: 38, atk: 36, def: 36, spa: 68, spd: 58, spe: 52 },
        jumpForce: 605,
        maxJumps: 2,
        weight: 0.72,
        width: 32,
        height: 38,
        muzzleY: 20,
        passive: { kind: 'teleport_shield', name: 'Rastro Astral', badge: '✨ TELEPORT + ESCUDO', desc: 'A 50% HP: Dash con teletransporte y -15% daño.' },
        moves: {
          physical: { name: 'Voz Encanto', power: 36, category: 'physical', desc: 'Onda corta defensiva.' },
          special: { name: 'Brillo Mágico', power: 62, baseCd: 0.92, category: 'special', desc: 'Luz feérica explosiva con empuje.' },
          ultimate: { name: 'Luz Estelar', power: 146, category: 'special', desc: 'Estallido luminoso sobre el enemigo.' },
        },
      },
      {
        id: 'kirlia',
        dex: '#281',
        name: 'Kirlia',
        type: 'fairy',
        typeLabel: 'Hada / Psíquico',
        role: 'Fase Media • Bailarina Psíquica',
        baseStats: { hp: 52, atk: 48, def: 48, spa: 94, spd: 82, spe: 66 },
        jumpForce: 610,
        maxJumps: 2,
        weight: 0.82,
        width: 36,
        height: 46,
        muzzleY: 26,
        passive: { kind: 'teleport_shield', name: 'Danza Astral', badge: '✨ TELEPORT + ESCUDO', desc: 'A 50% HP: Teletransporte al hacer Dash y -15% daño.' },
        moves: {
          physical: { name: 'Beso Drenaje', power: 39, category: 'physical', desc: 'Giro elegante a corta distancia.' },
          special: { name: 'Fuerza Lunar', power: 68, baseCd: 0.9, category: 'special', desc: 'Esfera lunar explosiva que empuja.' },
          ultimate: { name: 'Destello Feérico', power: 153, category: 'special', desc: 'Detonación astral concentrada.' },
        },
      },
      {
        id: 'gardevoir',
        dex: '#282',
        name: 'Gardevoir',
        type: 'fairy',
        typeLabel: 'Hada / Psíquico',
        role: 'Fase Final • Maga Especial (SpA 125 / SpD 115)',
        baseStats: { hp: 68, atk: 65, def: 65, spa: 125, spd: 115, spe: 80 },
        jumpForce: 615,
        maxJumps: 2,
        weight: 0.92,
        width: 40,
        height: 54,
        muzzleY: 32,
        passive: { kind: 'teleport_shield', name: 'Teletransporte Astral', badge: '✨ TELEPORT + ESCUDO', desc: 'A 50% HP: Se teletransporta al hacer Dash y reduce 15% el daño.' },
        moves: {
          physical: { name: 'Voz Cautivadora', power: 41, category: 'physical', desc: 'Golpe ligero para ganar distancia.' },
          special: { name: 'Fuerza Lunar', power: 75, baseCd: 0.9, category: 'special', desc: 'Esfera lunar explosiva de alto daño y empuje.' },
          ultimate: { name: 'Hiperrayo Feérico', power: 160, category: 'special', desc: 'Detonación de luz estelar sobre el rival.' },
        },
      },
    ],
  },
  {
    lineId: 'garchomp',
    color: '#6366f1',
    xpThresholds: [0, 100, 260],
    stages: [
      {
        id: 'gible',
        dex: '#443',
        name: 'Gible',
        type: 'dragon',
        typeLabel: 'Dragón / Tierra',
        role: 'Fase Básica • Tiburón Terrestre',
        baseStats: { hp: 58, atk: 74, def: 50, spa: 46, spd: 48, spe: 54 },
        jumpForce: 605,
        maxJumps: 2,
        weight: 0.9,
        width: 36,
        height: 38,
        muzzleY: 20,
        passive: { kind: 'thorns', name: 'Piel Tosca', badge: '🦈 PIEL TOSCA', desc: 'A 50% HP: Devuelve daño físico a quien lo golpee de cerca.' },
        moves: {
          physical: { name: 'Mordisco Draco', power: 42, category: 'physical', desc: 'Mordiscos fuertes a corta distancia.' },
          special: { name: 'Bucle Arena', power: 58, baseCd: 0.9, category: 'physical', desc: 'Ráfaga de arena que empuja.' },
          ultimate: { name: 'Excavar Draco', power: 148, category: 'physical', desc: 'Erupción sísmica frontal.' },
        },
      },
      {
        id: 'gabite',
        dex: '#444',
        name: 'Gabite',
        type: 'dragon',
        typeLabel: 'Dragón / Tierra',
        role: 'Fase Media • Cazador Supersónico',
        baseStats: { hp: 74, atk: 96, def: 68, spa: 58, spd: 62, spe: 84 },
        jumpForce: 618,
        maxJumps: 2,
        weight: 1.08,
        width: 42,
        height: 48,
        muzzleY: 27,
        passive: { kind: 'thorns', name: 'Escama Tosca', badge: '🦈 PIEL TOSCA', desc: 'A 50% HP: Devuelve daño a atacantes cuerpo a cuerpo.' },
        moves: {
          physical: { name: 'Tajo Dual', power: 46, category: 'physical', desc: 'Aletas cortantes veloces.' },
          special: { name: 'Ráfaga Arena', power: 63, baseCd: 0.89, category: 'physical', desc: 'Onda de grava con retroceso.' },
          ultimate: { name: 'Carga Sísmica', power: 154, category: 'physical', desc: 'Columnas sísmicas dracónicas.' },
        },
      },
      {
        id: 'garchomp',
        dex: '#445',
        name: 'Garchomp',
        type: 'dragon',
        typeLabel: 'Dragón / Tierra',
        role: 'Fase Final • Depredador Veloz (HP 108 / Atk 130)',
        baseStats: { hp: 108, atk: 130, def: 95, spa: 80, spd: 85, spe: 102 },
        jumpForce: 625,
        maxJumps: 2,
        weight: 1.28,
        width: 46,
        height: 58,
        muzzleY: 34,
        passive: { kind: 'thorns', name: 'Piel Tosca', badge: '🦈 PIEL TOSCA', desc: 'A 50% HP: Devuelve daño físico automáticamente en melee.' },
        moves: {
          physical: { name: 'Garra Dragón', power: 49, category: 'physical', desc: 'Zarpazos veloces y demoledores (Atk 130).' },
          special: { name: 'Ráfaga Arena', power: 68, baseCd: 0.88, category: 'physical', desc: 'Onda cortante de arena que empuja.' },
          ultimate: { name: 'Terremoto Draco', power: 160, category: 'physical', desc: 'Impacto sísmico dracónico de gran alcance.' },
        },
      },
    ],
  },
  {
    lineId: 'lucario',
    color: '#38bdf8',
    xpThresholds: [0, 150],
    stages: [
      {
        id: 'riolu',
        dex: '#447',
        name: 'Riolu',
        type: 'fighting',
        typeLabel: 'Lucha',
        role: 'Fase Básica • Aprendiz del Aura',
        baseStats: { hp: 48, atk: 76, def: 48, spa: 62, spd: 48, spe: 72 },
        jumpForce: 615,
        maxJumps: 2,
        weight: 0.82,
        width: 34,
        height: 40,
        muzzleY: 22,
        passive: { kind: 'aura', name: 'Espíritu Aural', badge: '💠 AURA+', desc: 'A 50% HP: Su poder sube según la vida faltante.' },
        moves: {
          physical: { name: 'Palmeo', power: 41, category: 'physical', desc: 'Golpes marciales ágiles.' },
          special: { name: 'Onda Vacío', power: 62, baseCd: 0.86, category: 'special', desc: 'Pulso de aura con rastreo ligero y empuje.' },
          ultimate: { name: 'Estallido Aural', power: 148, category: 'special', desc: 'Haz de aura concentrada.' },
        },
      },
      {
        id: 'lucario',
        dex: '#448',
        name: 'Lucario',
        type: 'fighting',
        typeLabel: 'Lucha / Acero',
        role: 'Fase Final • Maestro del Aura (Atk 110 / SpA 115)',
        baseStats: { hp: 70, atk: 110, def: 70, spa: 115, spd: 70, spe: 90 },
        jumpForce: 620,
        maxJumps: 2,
        weight: 1.05,
        width: 40,
        height: 52,
        muzzleY: 30,
        passive: { kind: 'aura', name: 'Aura Indomable', badge: '💠 AURA+', desc: 'A 50% HP: Su poder sube hasta +30% según la vida faltante.' },
        moves: {
          physical: { name: 'Palmeo Aural', power: 46, category: 'physical', desc: 'Golpes marciales equilibrados y fuertes.' },
          special: { name: 'Esfera Aural', power: 70, baseCd: 0.84, category: 'special', desc: 'Esfera de aura con rastreo y empuje.' },
          ultimate: { name: 'Cañón Aural', power: 160, category: 'special', desc: 'Haz concentrado de aura que cruza la arena.' },
        },
      },
    ],
  },
  {
    lineId: 'greninja',
    color: '#0ea5e9',
    xpThresholds: [0, 100, 260],
    stages: [
      {
        id: 'froakie',
        dex: '#656',
        name: 'Froakie',
        type: 'water',
        typeLabel: 'Agua',
        role: 'Fase Básica • Rana Burbuja',
        baseStats: { hp: 46, atk: 60, def: 44, spa: 66, spd: 48, spe: 78 },
        jumpForce: 630,
        maxJumps: 2,
        weight: 0.74,
        width: 34,
        height: 38,
        muzzleY: 20,
        passive: { kind: 'dodge', name: 'Espuma Ninja', badge: '💧 ESQUIVA NINJA', desc: 'A 50% HP: +20% velocidad y Dash invulnerable.' },
        moves: {
          physical: { name: 'Destructor', power: 37, category: 'physical', desc: 'Ataques rápidos y ligeros.' },
          special: { name: 'Burbuja', power: 21, hits: 3, baseCd: 0.82, category: 'special', desc: 'Triple burbuja veloz que empuja.' },
          ultimate: { name: 'Hidropulso Ninja', power: 146, category: 'special', desc: 'Esfera de agua explosiva.' },
        },
      },
      {
        id: 'frogadier',
        dex: '#657',
        name: 'Frogadier',
        type: 'water',
        typeLabel: 'Agua',
        role: 'Fase Media • Saltador Acrobático (3 Saltos)',
        baseStats: { hp: 58, atk: 72, def: 54, spa: 86, spd: 60, spe: 100 },
        jumpForce: 640,
        maxJumps: 3,
        weight: 0.82,
        width: 38,
        height: 44,
        muzzleY: 24,
        passive: { kind: 'dodge', name: 'Sombra Acuática', badge: '💧 ESQUIVA NINJA', desc: 'A 50% HP: +21% velocidad y Dash con esquiva.' },
        moves: {
          physical: { name: 'Golpe Aéreo', power: 40, category: 'physical', desc: 'Combos acrobáticos muy veloces.' },
          special: { name: 'Pulso Burbuja', power: 23, hits: 3, baseCd: 0.8, category: 'special', desc: 'Triple ráfaga acuática con retroceso.' },
          ultimate: { name: 'Shuriken Torrente', power: 152, category: 'special', desc: 'Estrella de agua explosiva.' },
        },
      },
      {
        id: 'greninja',
        dex: '#658',
        name: 'Greninja',
        type: 'water',
        typeLabel: 'Agua / Siniestro',
        role: 'Fase Final • Ninja Ultrarrápido (Spe 122)',
        baseStats: { hp: 72, atk: 95, def: 67, spa: 103, spd: 71, spe: 122 },
        jumpForce: 645,
        maxJumps: 3,
        weight: 0.88,
        width: 40,
        height: 48,
        muzzleY: 28,
        passive: { kind: 'dodge', name: 'Torrente Ninja', badge: '💧 ESQUIVA NINJA', desc: 'A 50% HP: +22% velocidad y su Dash otorga invulnerabilidad.' },
        moves: {
          physical: { name: 'Tajo Umbrío', power: 42, category: 'physical', desc: 'La cadencia física más rápida del juego.' },
          special: { name: 'Shuriken de Agua', power: 25, hits: 3, baseCd: 0.78, category: 'special', desc: 'Ráfaga triple de shurikens que hacen retroceder.' },
          ultimate: { name: 'Shuriken Supremo', power: 158, category: 'special', desc: 'Shuriken gigante explosivo.' },
        },
      },
    ],
  },
  // ============================================================================
  // EXPANSIÓN MASIVA DE ROSTER: 22 NUEVAS LÍNEAS EVOLUTIVAS ICÓNICAS (GEN 1 - 7)
  // ============================================================================
  {
    lineId: 'typhlosion',
    color: '#fb923c',
    xpThresholds: [0, 100, 260],
    stages: [
      {
        id: 'cyndaquil', dex: '#155', name: 'Cyndaquil', type: 'fire', typeLabel: 'Fuego',
        role: 'Fase Básica • Ratón Ígneo',
        baseStats: { hp: 44, atk: 54, def: 46, spa: 70, spd: 54, spe: 74 },
        jumpForce: 615, maxJumps: 2, weight: 0.78, width: 34, height: 38, muzzleY: 20,
        passive: { kind: 'boost', name: 'Mar Llamas', badge: '🔥 MAR LLAMAS', desc: 'A 50% HP: Acelera su fuego dorsal y velocidad.' },
        moves: {
          physical: { name: 'Placaje Ígneo', power: 38, category: 'physical', desc: 'Embestida rápida con lomo encendido.' },
          special: { name: 'Rueda Fuego', power: 62, baseCd: 0.86, category: 'special', desc: 'Llama rodante que quema y empuja.' },
          ultimate: { name: 'Humareda', power: 147, category: 'special', desc: 'Estallido volcánico ardiente.' },
        },
      },
      {
        id: 'quilava', dex: '#156', name: 'Quilava', type: 'fire', typeLabel: 'Fuego',
        role: 'Fase Media • Volcán Ágil',
        baseStats: { hp: 60, atk: 68, def: 60, spa: 88, spd: 68, spe: 88 },
        jumpForce: 625, maxJumps: 2, weight: 0.94, width: 40, height: 46, muzzleY: 25,
        passive: { kind: 'boost', name: 'Fuego Dorsal', badge: '🔥 FURIA+', desc: 'A 50% HP: +25% cadencia y velocidad ígnea.' },
        moves: {
          physical: { name: 'Nitrocarga', power: 43, category: 'physical', desc: 'Zarpazos veloces envueltos en brasas.' },
          special: { name: 'Pirotecnia', power: 68, baseCd: 0.84, category: 'special', desc: 'Proyectil explosivo de fuego real.' },
          ultimate: { name: 'Llamarada', power: 155, category: 'special', desc: 'Columnas ardientes de gran potencia.' },
        },
      },
      {
        id: 'typhlosion', dex: '#157', name: 'Typhlosion', type: 'fire', typeLabel: 'Fuego',
        role: 'Fase Final • Volcán Viviente (SpA 109 / Spe 100)',
        baseStats: { hp: 78, atk: 84, def: 78, spa: 109, spd: 85, spe: 100 },
        jumpForce: 620, maxJumps: 2, weight: 1.22, width: 46, height: 56, muzzleY: 34,
        passive: { kind: 'boost', name: 'Erupción Volcánica', badge: '🌋 ERUPCIÓN+', desc: 'A 50% HP: Acelera al máximo su cadencia de fuego.' },
        moves: {
          physical: { name: 'Puño Fuego', power: 47, category: 'physical', desc: 'Golpes explosivos a corta distancia.' },
          special: { name: 'Humareda', power: 74, baseCd: 0.84, category: 'special', desc: 'Chorro volcánico que quema y empuja.' },
          ultimate: { name: 'Estallido', power: 164, category: 'special', desc: 'Erupción volcánica devastadora.' },
        },
      },
    ],
  },
  {
    lineId: 'feraligatr',
    color: '#0284c7',
    xpThresholds: [0, 100, 260],
    stages: [
      {
        id: 'totodile', dex: '#158', name: 'Totodile', type: 'water', typeLabel: 'Agua',
        role: 'Fase Básica • Fauces Jóvenes',
        baseStats: { hp: 52, atk: 70, def: 64, spa: 48, spd: 50, spe: 52 },
        jumpForce: 605, maxJumps: 2, weight: 0.88, width: 34, height: 40, muzzleY: 22,
        passive: { kind: 'guts', name: 'Potencia Bruta', badge: '🦷 FAUCES +25%', desc: 'A 50% HP: +25% daño físico de mordida.' },
        moves: {
          physical: { name: 'Mordisco', power: 42, category: 'physical', desc: 'Mandíbulas feroces a corta distancia.' },
          special: { name: 'Acua Jet', power: 60, baseCd: 0.88, category: 'physical', desc: 'Torrente veloz con fuerte empuje.' },
          ultimate: { name: 'Triturar', power: 148, style: 'melee', category: 'physical', desc: 'Asalto salvaje de mandíbulas.' },
        },
      },
      {
        id: 'croconaw', dex: '#159', name: 'Croconaw', type: 'water', typeLabel: 'Agua',
        role: 'Fase Media • Caimán Feroz',
        baseStats: { hp: 68, atk: 88, def: 82, spa: 60, spd: 65, spe: 64 },
        jumpForce: 608, maxJumps: 2, weight: 1.12, width: 42, height: 48, muzzleY: 27,
        passive: { kind: 'guts', name: 'Mandíbula Férrea', badge: '🦷 FAUCES +25%', desc: 'A 50% HP: +25% poder físico e ignora quemaduras.' },
        moves: {
          physical: { name: 'Colmillo Hielo', power: 47, category: 'physical', desc: 'Mordidas pesadas y demoledoras.' },
          special: { name: 'Cascada', power: 66, baseCd: 0.88, category: 'physical', desc: 'Ola prensada de gran retroceso.' },
          ultimate: { name: 'Acua Cola', power: 156, style: 'melee', category: 'physical', desc: 'Ráfaga brutal a quemarropa.' },
        },
      },
      {
        id: 'feraligatr', dex: '#160', name: 'Feraligatr', type: 'water', typeLabel: 'Agua',
        role: 'Fase Final • Depredador Abismal (Atk 112 / Def 100)',
        baseStats: { hp: 85, atk: 112, def: 100, spa: 79, spd: 83, spe: 78 },
        jumpForce: 610, maxJumps: 2, weight: 1.35, width: 48, height: 58, muzzleY: 34,
        passive: { kind: 'guts', name: 'Potencia Salvaje', badge: '🌊 POTENCIA +25%', desc: 'A 50% HP: +25% poder físico e ignora ralentizaciones.' },
        moves: {
          physical: { name: 'Triturar', power: 52, category: 'physical', desc: 'Fauces titánicas de enorme pegada.' },
          special: { name: 'Hidroariete', power: 70, baseCd: 0.86, category: 'physical', desc: 'Chorro abismal que empuja con fuerza.' },
          ultimate: { name: 'Fauces del Abismo', power: 165, style: 'melee', category: 'physical', desc: 'Embestida feroz que destroza al rival.' },
        },
      },
    ],
  },
  {
    lineId: 'swampert',
    color: '#0ea5e9',
    xpThresholds: [0, 100, 260],
    stages: [
      {
        id: 'mudkip', dex: '#258', name: 'Mudkip', type: 'water', typeLabel: 'Agua',
        role: 'Fase Básica • Pez Lodo',
        baseStats: { hp: 50, atk: 70, def: 52, spa: 52, spd: 52, spe: 46 },
        jumpForce: 600, maxJumps: 2, weight: 0.84, width: 34, height: 38, muzzleY: 20,
        passive: { kind: 'armor', name: 'Piel Lodo', badge: '💧 CORAZA -20%', desc: 'A 50% HP: Reduce 20% todo daño recibido.' },
        moves: {
          physical: { name: 'Bofetón Lodo', power: 40, category: 'physical', desc: 'Golpes firmes de agua y barro.' },
          special: { name: 'Pistola Agua', power: 62, baseCd: 0.88, category: 'special', desc: 'Chorro presurizado con retroceso.' },
          ultimate: { name: 'Torrente Lodo', power: 148, style: 'melee', category: 'physical', desc: 'Impacto sísmico acuático.' },
        },
      },
      {
        id: 'marshtomp', dex: '#259', name: 'Marshtomp', type: 'water', typeLabel: 'Agua / Tierra',
        role: 'Fase Media • Anfibio Sísmico',
        baseStats: { hp: 70, atk: 88, def: 72, spa: 62, spd: 72, spe: 58 },
        jumpForce: 602, maxJumps: 2, weight: 1.12, width: 40, height: 48, muzzleY: 26,
        passive: { kind: 'armor', name: 'Humedad Firme', badge: '⛰️ CORAZA -20%', desc: 'A 50% HP: -20% daño recibido y mayor empuje.' },
        moves: {
          physical: { name: 'Disparo Lodo', power: 46, category: 'physical', desc: 'Puñetazos pesados de tierra húmeda.' },
          special: { name: 'Agua Lodosa', power: 67, baseCd: 0.88, category: 'special', desc: 'Ola pesada que empuja al oponente.' },
          ultimate: { name: 'Terremoto Marea', power: 156, style: 'melee', category: 'physical', desc: 'Sacudida tectónica de agua y roca.' },
        },
      },
      {
        id: 'swampert', dex: '#260', name: 'Swampert', type: 'water', typeLabel: 'Agua / Tierra',
        role: 'Fase Final • Titán Anfibio (HP 100 / Atk 110)',
        baseStats: { hp: 100, atk: 115, def: 92, spa: 85, spd: 92, spe: 65 },
        jumpForce: 600, maxJumps: 2, weight: 1.4, width: 50, height: 56, muzzleY: 30,
        passive: { kind: 'armor', name: 'Torrente Tectónico', badge: '🌊 BLINDAJE -20%', desc: 'A 50% HP: Reduce 20% el daño y potencia su empuje.' },
        moves: {
          physical: { name: 'Machada Sísmica', power: 52, category: 'physical', desc: 'Brazos colosales que parten rocas.' },
          special: { name: 'Agua Lodosa', power: 72, baseCd: 0.88, category: 'special', desc: 'Marejada pesada de gran alcance.' },
          ultimate: { name: 'Cataclismo Marea', power: 166, style: 'melee', category: 'physical', desc: 'Terremoto y tsunami cuerpo a cuerpo.' },
        },
      },
    ],
  },
  {
    lineId: 'torterra',
    color: '#16a34a',
    xpThresholds: [0, 100, 260],
    stages: [
      {
        id: 'turtwig', dex: '#387', name: 'Turtwig', type: 'grass', typeLabel: 'Planta',
        role: 'Fase Básica • Brote Caparazón',
        baseStats: { hp: 56, atk: 68, def: 66, spa: 48, spd: 56, spe: 42 },
        jumpForce: 590, maxJumps: 2, weight: 0.96, width: 36, height: 38, muzzleY: 20,
        passive: { kind: 'regen', name: 'Caparazón Vivo', badge: '🌿 REGENERACIÓN', desc: 'A 50% HP: Regenera salud continuamente.' },
        moves: {
          physical: { name: 'Mordisco Hoja', power: 41, category: 'physical', desc: 'Embestida firme y resistente.' },
          special: { name: 'Hoja Afilada', power: 61, baseCd: 0.9, category: 'special', desc: 'Hojas cortantes con buen empuje.' },
          ultimate: { name: 'Temblor Verde', power: 148, style: 'melee', category: 'physical', desc: 'Impacto natural contra el suelo.' },
        },
      },
      {
        id: 'grotle', dex: '#388', name: 'Grotle', type: 'grass', typeLabel: 'Planta',
        role: 'Fase Media • Arboleda Acorazada',
        baseStats: { hp: 76, atk: 89, def: 86, spa: 58, spd: 68, spe: 48 },
        jumpForce: 588, maxJumps: 2, weight: 1.24, width: 44, height: 46, muzzleY: 24,
        passive: { kind: 'regen', name: 'Raíces Vitales', badge: '🌿 REGENERACIÓN', desc: 'A 50% HP: Cura vida de forma sostenida.' },
        moves: {
          physical: { name: ' Mazazo', power: 47, category: 'physical', desc: 'Golpe pesado de madera y roca.' },
          special: { name: 'Bomba Germen', power: 66, baseCd: 0.9, category: 'special', desc: 'Proyectil botánico explosivo.' },
          ultimate: { name: 'Terremoto Bosque', power: 156, style: 'melee', category: 'physical', desc: 'Falla sísmica con raíces gigantes.' },
        },
      },
      {
        id: 'torterra', dex: '#389', name: 'Torterra', type: 'grass', typeLabel: 'Planta / Tierra',
        role: 'Fase Final • Continente Viviente (Atk 109 / Def 105)',
        baseStats: { hp: 96, atk: 112, def: 106, spa: 75, spd: 86, spe: 56 },
        jumpForce: 585, maxJumps: 2, weight: 1.52, width: 54, height: 56, muzzleY: 28,
        passive: { kind: 'regen', name: 'Bosque Ancestral', badge: '🌳 REGENERACIÓN', desc: 'A 50% HP: Regenera salud constantemente en batalla.' },
        moves: {
          physical: { name: 'Mazazo Continental', power: 53, category: 'physical', desc: 'Impactos colosales de gran firmeza.' },
          special: { name: 'Tormenta Hojas', power: 71, baseCd: 0.9, category: 'special', desc: 'Ráfaga botánica de alto retroceso.' },
          ultimate: { name: 'Planta Feroz Sísmica', power: 166, style: 'melee', category: 'physical', desc: 'Erupción continental de roca y bosque.' },
        },
      },
    ],
  },
  {
    lineId: 'infernape',
    color: '#ef4444',
    xpThresholds: [0, 100, 260],
    stages: [
      {
        id: 'chimchar', dex: '#390', name: 'Chimchar', type: 'fire', typeLabel: 'Fuego',
        role: 'Fase Básica • Mono Acrobático',
        baseStats: { hp: 44, atk: 60, def: 44, spa: 60, spd: 44, spe: 68 },
        jumpForce: 630, maxJumps: 2, weight: 0.76, width: 34, height: 40, muzzleY: 22,
        passive: { kind: 'boost', name: 'Puño Férreo', badge: '🔥 COMBO+', desc: 'A 50% HP: Acelera sus golpes marciales y fuego.' },
        moves: {
          physical: { name: 'Golpes Furia', power: 39, category: 'physical', desc: 'Zarpazos acrobáticos veloces.' },
          special: { name: 'Ascuas', power: 61, baseCd: 0.85, category: 'special', desc: 'Llama veloz que quema al rival.' },
          ultimate: { name: 'Rueda Ígnea', power: 147, style: 'melee', category: 'physical', desc: 'Combo marcial envuelto en llamas.' },
        },
      },
      {
        id: 'monferno', dex: '#391', name: 'Monferno', type: 'fire', typeLabel: 'Fuego / Lucha',
        role: 'Fase Media • Artista Marcial',
        baseStats: { hp: 64, atk: 82, def: 56, spa: 82, spd: 56, spe: 88 },
        jumpForce: 640, maxJumps: 2, weight: 0.92, width: 40, height: 48, muzzleY: 26,
        passive: { kind: 'boost', name: 'Llama Marcial', badge: '🔥 COMBO+', desc: 'A 50% HP: +26% velocidad de movimiento y combos.' },
        moves: {
          physical: { name: 'Ultrapuño', power: 45, category: 'physical', desc: 'Puñetazos relámpago cuerpo a cuerpo.' },
          special: { name: 'Pirotecnia', power: 67, baseCd: 0.83, category: 'special', desc: 'Esfera ardiente de impacto rápido.' },
          ultimate: { name: 'A Bocajarro Ígneo', power: 156, style: 'melee', category: 'physical', desc: 'Asalto furioso de puños y patadas.' },
        },
      },
      {
        id: 'infernape', dex: '#392', name: 'Infernape', type: 'fire', typeLabel: 'Fuego / Lucha',
        role: 'Fase Final • Rey Mono Ardiente (Spe 108 / Atk 108)',
        baseStats: { hp: 76, atk: 108, def: 71, spa: 108, spd: 71, spe: 108 },
        jumpForce: 648, maxJumps: 3, weight: 1.04, width: 44, height: 56, muzzleY: 32,
        passive: { kind: 'boost', name: 'Corona Solar', badge: '🔥 FURIA MARCIAL', desc: 'A 50% HP: +28% velocidad y cadencia marcial extrema.' },
        moves: {
          physical: { name: 'A Bocajarro', power: 49, category: 'physical', desc: 'Artes marciales ardientes ultrarrápidas.' },
          special: { name: 'Lanzallamas', power: 72, baseCd: 0.82, category: 'special', desc: 'Bola de fuego veloz que quema.' },
          ultimate: { name: 'Envite Abrasador', power: 164, style: 'melee', category: 'physical', desc: 'Combo explosivo de llamas sagradas.' },
        },
      },
    ],
  },
  {
    lineId: 'empoleon',
    color: '#38bdf8',
    xpThresholds: [0, 100, 260],
    stages: [
      {
        id: 'piplup', dex: '#393', name: 'Piplup', type: 'water', typeLabel: 'Agua',
        role: 'Fase Básica • Pingüino Orgulloso',
        baseStats: { hp: 53, atk: 52, def: 54, spa: 66, spd: 58, spe: 48 },
        jumpForce: 605, maxJumps: 2, weight: 0.82, width: 34, height: 38, muzzleY: 20,
        passive: { kind: 'armor', name: 'Orgullo Imperial', badge: '🛡️ BLINDAJE -20%', desc: 'A 50% HP: Reduce 20% el daño recibido.' },
        moves: {
          physical: { name: 'Picotazo', power: 38, category: 'physical', desc: 'Picotazos rápidos de acero joven.' },
          special: { name: 'Rayo Burbuja', power: 63, baseCd: 0.86, category: 'special', desc: 'Ráfaga acuática con buen empuje.' },
          ultimate: { name: 'Salmuera', power: 147, category: 'special', desc: 'Torrente frío a alta presión.' },
        },
      },
      {
        id: 'prinplup', dex: '#394', name: 'Prinplup', type: 'water', typeLabel: 'Agua',
        role: 'Fase Media • Alas Cortantes',
        baseStats: { hp: 66, atk: 68, def: 70, spa: 84, spd: 78, spe: 58 },
        jumpForce: 608, maxJumps: 2, weight: 1.02, width: 40, height: 48, muzzleY: 26,
        passive: { kind: 'armor', name: 'Plumaje Férreo', badge: '🛡️ BLINDAJE -20%', desc: 'A 50% HP: -20% daño recibido y mayor firmeza.' },
        moves: {
          physical: { name: 'Garra Metal', power: 44, category: 'physical', desc: 'Aletas afiladas como espadas.' },
          special: { name: 'Hidropulso', power: 69, baseCd: 0.85, category: 'special', desc: 'Chorro marino con fuerte retroceso.' },
          ultimate: { name: 'Hidrobomba', power: 155, category: 'special', desc: 'Cañón polar de largo alcance.' },
        },
      },
      {
        id: 'empoleon', dex: '#395', name: 'Empoleon', type: 'water', typeLabel: 'Agua / Acero',
        role: 'Fase Final • Emperador Polar (SpA 111 / SpD 101)',
        baseStats: { hp: 84, atk: 86, def: 88, spa: 111, spd: 101, spe: 65 },
        jumpForce: 605, maxJumps: 2, weight: 1.32, width: 46, height: 58, muzzleY: 34,
        passive: { kind: 'armor', name: 'Tridente Imperial', badge: '👑 CORAZA -20%', desc: 'A 50% HP: Armadura de acero que reduce 20% el daño.' },
        moves: {
          physical: { name: 'Ala de Acero', power: 48, category: 'physical', desc: 'Cortes reales con bordes de acero.' },
          special: { name: 'Foco Marino', power: 75, baseCd: 0.85, category: 'special', desc: 'Torrente polar de gran potencia y empuje.' },
          ultimate: { name: 'Hidrocañón Imperial', power: 165, category: 'special', desc: 'Cañonazo oceánico digno de un emperador.' },
        },
      },
    ],
  },
  {
    lineId: 'tyranitar',
    color: '#ca8a04',
    xpThresholds: [0, 100, 260],
    stages: [
      {
        id: 'larvitar', dex: '#246', name: 'Larvitar', type: 'rock', typeLabel: 'Roca / Tierra',
        role: 'Fase Básica • Piel de Roca',
        baseStats: { hp: 50, atk: 68, def: 54, spa: 46, spd: 50, spe: 46 },
        jumpForce: 595, maxJumps: 2, weight: 0.98, width: 34, height: 38, muzzleY: 20,
        passive: { kind: 'guts', name: 'Agallas Roca', badge: '🪨 PODER +25%', desc: 'A 50% HP: +25% poder físico e ignora estados.' },
        moves: {
          physical: { name: 'Mordisco', power: 42, category: 'physical', desc: 'Golpe firme de roca viva.' },
          special: { name: 'Avalancha', power: 60, baseCd: 0.92, category: 'physical', desc: 'Peñasco arrojado con fuerte empuje.' },
          ultimate: { name: 'Tumba Rocas', power: 148, style: 'melee', category: 'physical', desc: 'Derrumbe sísmico frontal.' },
        },
      },
      {
        id: 'pupitar', dex: '#247', name: 'Pupitar', type: 'rock', typeLabel: 'Roca / Tierra',
        role: 'Fase Media • Coraza Propulsada',
        baseStats: { hp: 70, atk: 86, def: 78, spa: 65, spd: 72, spe: 56 },
        jumpForce: 600, maxJumps: 2, weight: 1.24, width: 40, height: 48, muzzleY: 25,
        passive: { kind: 'armor', name: 'Mudar Roca', badge: '🪨 CORAZA -20%', desc: 'A 50% HP: Reduce 20% todo daño recibido.' },
        moves: {
          physical: { name: 'Golpe Cuerpo', power: 47, category: 'physical', desc: 'Impacto acorazado demoledor.' },
          special: { name: 'Pedrada', power: 66, baseCd: 0.9, category: 'physical', desc: 'Roca comprimida de gran impacto.' },
          ultimate: { name: 'Terremoto', power: 156, style: 'melee', category: 'physical', desc: 'Choque tectónico devastador.' },
        },
      },
      {
        id: 'tyranitar', dex: '#248', name: 'Tyranitar', type: 'rock', typeLabel: 'Roca / Siniestro',
        role: 'Fase Final • Coloso Destructor (HP 100 / Atk 134 / Def 110)',
        baseStats: { hp: 100, atk: 134, def: 110, spa: 95, spd: 100, spe: 64 },
        jumpForce: 595, maxJumps: 2, weight: 1.5, width: 52, height: 60, muzzleY: 34,
        passive: { kind: 'guts', name: 'Chorro Arena', badge: '🪨 TIRANO +25%', desc: 'A 50% HP: +25% poder destructor e ignora ralentizaciones.' },
        moves: {
          physical: { name: 'Triturar', power: 54, category: 'physical', desc: 'Golpes colosales capaces de derribar montañas.' },
          special: { name: 'Roca Afilada', power: 72, baseCd: 0.9, category: 'physical', desc: 'Peñasco oscuro de altísimo empuje.' },
          ultimate: { name: 'Cataclismo Tirano', power: 168, style: 'melee', category: 'physical', desc: 'Devastación tectónica de roca y sombra.' },
        },
      },
    ],
  },
  {
    lineId: 'salamence',
    color: '#ef4444',
    xpThresholds: [0, 100, 260],
    stages: [
      {
        id: 'bagon', dex: '#371', name: 'Bagon', type: 'dragon', typeLabel: 'Dragón',
        role: 'Fase Básica • Cráneo de Acero',
        baseStats: { hp: 48, atk: 76, def: 62, spa: 44, spd: 40, spe: 54 },
        jumpForce: 615, maxJumps: 2, weight: 0.92, width: 34, height: 40, muzzleY: 22,
        passive: { kind: 'guts', name: 'Cabeza Roca', badge: '🐉 ÍMPETU +25%', desc: 'A 50% HP: +25% potencia física en combate.' },
        moves: {
          physical: { name: 'Cabezazo Zen', power: 43, category: 'physical', desc: 'Testarazos feroces a corta distancia.' },
          special: { name: 'Dragoaliento', power: 60, baseCd: 0.88, category: 'special', desc: 'Soplo dracónico que empuja.' },
          ultimate: { name: 'Furia Dragón', power: 148, category: 'special', desc: 'Descarga dracónica ardiente.' },
        },
      },
      {
        id: 'shelgon', dex: '#372', name: 'Shelgon', type: 'dragon', typeLabel: 'Dragón',
        role: 'Fase Media • Crisálida Blindada',
        baseStats: { hp: 66, atk: 95, def: 100, spa: 60, spd: 54, spe: 54 },
        jumpForce: 600, maxJumps: 2, weight: 1.28, width: 42, height: 46, muzzleY: 25,
        passive: { kind: 'armor', name: 'Coraza Dragón', badge: '🛡️ CORAZA -20%', desc: 'A 50% HP: -20% daño recibido mientras prepara sus alas.' },
        moves: {
          physical: { name: 'Garra Dragón', power: 47, category: 'physical', desc: 'Embestida acorazada pesada.' },
          special: { name: 'Pulso Dragón', power: 66, baseCd: 0.88, category: 'special', desc: 'Esfera dracónica de buen alcance.' },
          ultimate: { name: 'Carga Dragón', power: 156, category: 'special', desc: 'Bombardeo de meteoros dracónicos.' },
        },
      },
      {
        id: 'salamence', dex: '#373', name: 'Salamence', type: 'dragon', typeLabel: 'Dragón / Volador',
        role: 'Fase Final • Dragón Alado (Atk 135 / Spe 100)',
        baseStats: { hp: 95, atk: 135, def: 80, spa: 110, spd: 80, spe: 100 },
        jumpForce: 625, maxJumps: 3, weight: 1.28, width: 50, height: 58, muzzleY: 34,
        passive: { kind: 'flight', name: 'Autoestima Aérea', badge: '🐉 PODER +14%', desc: 'A 50% HP: +14% daño total.' },
        moves: {
          physical: { name: 'Garra Dragón', power: 53, category: 'physical', desc: 'Zarpazos aéreos devastadores (Atk 135).' },
          special: { name: 'Llamarada Draco', power: 73, baseCd: 0.85, category: 'special', desc: 'Fuego dracónico explosivo.' },
          ultimate: { name: 'Cometa Escarlata', power: 166, category: 'special', desc: 'Lluvia de meteoros dracónicos ardientes.' },
        },
      },
    ],
  },
  {
    lineId: 'gyarados',
    color: '#2563eb',
    xpThresholds: [0, 140],
    stages: [
      {
        id: 'magikarp', dex: '#129', name: 'Magikarp', type: 'water', typeLabel: 'Agua',
        role: 'Fase Básica • ¡Evoluciona en Combate a Gyarados!',
        baseStats: { hp: 42, atk: 44, def: 58, spa: 35, spd: 38, spe: 82 },
        jumpForce: 650, maxJumps: 2, weight: 0.72, width: 34, height: 38, muzzleY: 20,
        passive: { kind: 'speed', name: 'Nado Rápido', badge: '💦 SALPICAR+', desc: 'A 50% HP: +26% velocidad mientras despierta al dragón.' },
        moves: {
          physical: { name: 'Azote', power: 36, category: 'physical', desc: 'Coletazos desesperados y veloces.' },
          special: { name: 'Hidrosalpicar', power: 54, baseCd: 0.84, category: 'special', desc: 'Chorro sorpresa que empuja.' },
          ultimate: { name: 'Bote Supremo', power: 144, style: 'melee', category: 'physical', desc: 'Impacto heroico desde el cielo.' },
        },
      },
      {
        id: 'gyarados', dex: '#130', name: 'Gyarados', type: 'water', typeLabel: 'Agua / Volador',
        role: 'Fase Final • Leviatán Furioso (Atk 125 / SpD 100)',
        baseStats: { hp: 95, atk: 125, def: 79, spa: 72, spd: 100, spe: 84 },
        jumpForce: 620, maxJumps: 3, weight: 1.38, width: 52, height: 60, muzzleY: 36,
        passive: { kind: 'flight', name: 'Furia Leviatán', badge: '🌊 LEVIATÁN +14%', desc: 'A 50% HP: Aumenta +14% todo su daño.' },
        moves: {
          physical: { name: 'Acua Cola', power: 52, category: 'physical', desc: 'Embestidas colosales de serpiente marina.' },
          special: { name: 'Hidrobomba', power: 72, baseCd: 0.86, category: 'special', desc: 'Torrente abismal de enorme empuje.' },
          ultimate: { name: 'Ciclón Leviatán', power: 166, style: 'melee', category: 'physical', desc: 'Devastación marina a quemarropa.' },
        },
      },
    ],
  },
  {
    lineId: 'arcanine',
    color: '#f97316',
    xpThresholds: [0, 150],
    stages: [
      {
        id: 'growlithe', dex: '#058', name: 'Growlithe', type: 'fire', typeLabel: 'Fuego',
        role: 'Fase Básica • Cachorro Leal',
        baseStats: { hp: 55, atk: 72, def: 48, spa: 70, spd: 50, spe: 65 },
        jumpForce: 615, maxJumps: 2, weight: 0.84, width: 36, height: 40, muzzleY: 22,
        passive: { kind: 'boost', name: 'Absorbe Fuego', badge: '🔥 ÍMPETU+', desc: 'A 50% HP: Aumenta velocidad y cadencia ígnea.' },
        moves: {
          physical: { name: 'Colmillo Ígneo', power: 42, category: 'physical', desc: 'Mordida ardiente y veloz.' },
          special: { name: 'Rueda Fuego', power: 62, baseCd: 0.86, category: 'special', desc: 'Esfera de fuego que quema.' },
          ultimate: { name: 'Envite Leal', power: 148, style: 'melee', category: 'physical', desc: 'Carga flamígera frontal.' },
        },
      },
      {
        id: 'arcanine', dex: '#059', name: 'Arcanine', type: 'fire', typeLabel: 'Fuego',
        role: 'Fase Final • Bestia Legendaria (Atk 110 / SpA 100 / Spe 95)',
        baseStats: { hp: 90, atk: 112, def: 80, spa: 100, spd: 80, spe: 96 },
        jumpForce: 630, maxJumps: 2, weight: 1.28, width: 48, height: 56, muzzleY: 32,
        passive: { kind: 'boost', name: 'Justiciero Ígneo', badge: '🔥 VELOCIDAD+', desc: 'A 50% HP: +26% velocidad y ataques relámpago.' },
        moves: {
          physical: { name: 'Velocidad Extrema', power: 50, category: 'physical', desc: 'Zarpazos y colmillos a velocidad feroz.' },
          special: { name: 'Llamarada', power: 72, baseCd: 0.85, category: 'special', desc: 'Ráfaga ardiente que quema y empuja.' },
          ultimate: { name: 'Envite Supremo', power: 164, style: 'melee', category: 'physical', desc: 'Carga explosiva envuelta en fuego real.' },
        },
      },
    ],
  },
  {
    lineId: 'nidoking',
    color: '#a855f7',
    xpThresholds: [0, 100, 260],
    stages: [
      {
        id: 'nidoran_m', dex: '#032', name: 'Nidoran♂', type: 'poison', typeLabel: 'Veneno',
        role: 'Fase Básica • Pincho Tóxico',
        baseStats: { hp: 46, atk: 60, def: 44, spa: 44, spd: 42, spe: 56 },
        jumpForce: 610, maxJumps: 2, weight: 0.78, width: 34, height: 38, muzzleY: 20,
        passive: { kind: 'guts', name: 'Punto Tóxico', badge: '☠️ RIVALIDAD +25%', desc: 'A 50% HP: +25% poder físico ofensivo.' },
        moves: {
          physical: { name: 'Cornada', power: 40, category: 'physical', desc: 'Estocadas rápidas con su cuerno.' },
          special: { name: 'Picotazo Veneno', power: 59, baseCd: 0.88, category: 'special', desc: 'Dardo tóxico que empuja.' },
          ultimate: { name: 'Doble Patada', power: 147, style: 'melee', category: 'physical', desc: 'Embestida perforante.' },
        },
      },
      {
        id: 'nidorino', dex: '#033', name: 'Nidorino', type: 'poison', typeLabel: 'Veneno',
        role: 'Fase Media • Cuerno Perforador',
        baseStats: { hp: 62, atk: 78, def: 60, spa: 58, spd: 56, spe: 68 },
        jumpForce: 612, maxJumps: 2, weight: 0.98, width: 40, height: 46, muzzleY: 24,
        passive: { kind: 'guts', name: 'Ímpetu Veneno', badge: '☠️ PODER +25%', desc: 'A 50% HP: +25% daño físico e ignora estados.' },
        moves: {
          physical: { name: 'Puya Nociva', power: 45, category: 'physical', desc: 'Golpes venenosos contundentes.' },
          special: { name: 'Bomba Lodo', power: 65, baseCd: 0.87, category: 'special', desc: 'Esfera tóxica con retroceso.' },
          ultimate: { name: 'Taladradora', power: 155, style: 'melee', category: 'physical', desc: 'Carga perforante de tierra y veneno.' },
        },
      },
      {
        id: 'nidoking', dex: '#034', name: 'Nidoking', type: 'poison', typeLabel: 'Veneno / Tierra',
        role: 'Fase Final • Monarca Sísmico (Atk 105 / SpA 85)',
        baseStats: { hp: 82, atk: 108, def: 78, spa: 86, spd: 76, spe: 86 },
        jumpForce: 608, maxJumps: 2, weight: 1.32, width: 48, height: 56, muzzleY: 32,
        passive: { kind: 'guts', name: 'Potencia Bruta', badge: '👑 MONARCA +25%', desc: 'A 50% HP: +25% daño total cuerpo a cuerpo.' },
        moves: {
          physical: { name: 'Megacuerno', power: 51, category: 'physical', desc: 'Estocadas colosales de veneno y roca.' },
          special: { name: 'Tierra Viva', power: 70, baseCd: 0.86, category: 'special', desc: 'Onda tóxica-sísmica de gran empuje.' },
          ultimate: { name: 'Terremoto Real', power: 164, style: 'melee', category: 'physical', desc: 'Impacto sísmico devastador del Rey.' },
        },
      },
    ],
  },
  {
    lineId: 'golem',
    color: '#b45309',
    xpThresholds: [0, 100, 260],
    stages: [
      {
        id: 'geodude', dex: '#074', name: 'Geodude', type: 'rock', typeLabel: 'Roca / Tierra',
        role: 'Fase Básica • Puños de Granito',
        baseStats: { hp: 46, atk: 80, def: 100, spa: 35, spd: 36, spe: 36 },
        jumpForce: 585, maxJumps: 2, weight: 1.04, width: 36, height: 36, muzzleY: 18,
        passive: { kind: 'armor', name: 'Robustez', badge: '🪨 CORAZA -20%', desc: 'A 50% HP: Reduce 20% todo el daño recibido.' },
        moves: {
          physical: { name: 'Puño Roca', power: 43, category: 'physical', desc: 'Puñetazos sólidos de piedra.' },
          special: { name: 'Lanzarrocas', power: 58, baseCd: 0.94, category: 'physical', desc: 'Arroja un peñasco pesado.' },
          ultimate: { name: 'Magnitud', power: 148, style: 'melee', category: 'physical', desc: 'Sacudida sísmica a corta distancia.' },
        },
      },
      {
        id: 'graveler', dex: '#075', name: 'Graveler', type: 'rock', typeLabel: 'Roca / Tierra',
        role: 'Fase Media • Rodillo de Montaña',
        baseStats: { hp: 62, atk: 96, def: 115, spa: 45, spd: 48, spe: 42 },
        jumpForce: 585, maxJumps: 2, weight: 1.32, width: 44, height: 46, muzzleY: 24,
        passive: { kind: 'armor', name: 'Roca Sólida', badge: '🪨 CORAZA -20%', desc: 'A 50% HP: Blindaje mineral que reduce 20% el daño.' },
        moves: {
          physical: { name: 'Desenrollar', power: 48, category: 'physical', desc: 'Embestida rodante demoledora.' },
          special: { name: 'Pedrada', power: 64, baseCd: 0.92, category: 'physical', desc: 'Roca maciza de alto retroceso.' },
          ultimate: { name: 'Avalancha Sísmica', power: 156, style: 'melee', category: 'physical', desc: 'Impacto de montaña cuerpo a cuerpo.' },
        },
      },
      {
        id: 'golem', dex: '#076', name: 'Golem', type: 'rock', typeLabel: 'Roca / Tierra',
        role: 'Fase Final • Fortaleza Megatón (Atk 120 / Def 130)',
        baseStats: { hp: 84, atk: 120, def: 130, spa: 55, spd: 68, spe: 48 },
        jumpForce: 585, maxJumps: 2, weight: 1.54, width: 50, height: 54, muzzleY: 28,
        passive: { kind: 'armor', name: 'Coraza Megatón', badge: '🪨 BLINDAJE -20%', desc: 'A 50% HP: Reduce 20% el daño y sus rocas empujan más.' },
        moves: {
          physical: { name: 'Machada Roca', power: 54, category: 'physical', desc: 'Golpes sísmicos pesadísimos (Atk 120).' },
          special: { name: 'Roca Afilada', power: 70, baseCd: 0.92, category: 'physical', desc: 'Peñasco colosal con empuje extremo.' },
          ultimate: { name: 'Explosión Tectónica', power: 166, style: 'melee', category: 'physical', desc: 'Detonación sísmica devastadora.' },
        },
      },
    ],
  },
  {
    lineId: 'crobat',
    color: '#9333ea',
    xpThresholds: [0, 100, 260],
    stages: [
      {
        id: 'zubat', dex: '#041', name: 'Zubat', type: 'poison', typeLabel: 'Veneno / Volador',
        role: 'Fase Básica • Explorador Nocturno',
        baseStats: { hp: 42, atk: 50, def: 40, spa: 40, spd: 42, spe: 68 },
        jumpForce: 625, maxJumps: 3, weight: 0.7, width: 34, height: 38, muzzleY: 20,        passive: { kind: 'speed', name: 'Foco Interno', badge: '🦇 VELOCIDAD+', desc: 'A 50% HP: +24% velocidad y esquiva aérea.' },
        moves: {
          physical: { name: ' Ataque Ala', power: 37, category: 'physical', desc: 'Aletazos rápidos desde el aire.' },
          special: { name: 'Aire Afilado', power: 58, baseCd: 0.82, category: 'special', desc: 'Cuchilla de viento venenoso.' },
          ultimate: { name: 'Colmillo Veneno', power: 146, style: 'melee', category: 'physical', desc: 'Picado supersónico nocturno.' },
        },
      },
      {
        id: 'golbat', dex: '#042', name: 'Golbat', type: 'poison', typeLabel: 'Veneno / Volador',
        role: 'Fase Media • Cazador Vampírico',
        baseStats: { hp: 75, atk: 82, def: 70, spa: 68, spd: 75, spe: 92 },
        jumpForce: 630, maxJumps: 3, weight: 0.9, width: 42, height: 48, muzzleY: 26,        passive: { kind: 'drain', name: 'Chupavidas', badge: '🦇 DRENAJE', desc: 'A 50% HP: Dash intangible y su ataque Especial absorbe salud.' },
        moves: {
          physical: { name: 'Colmillo Nocivo', power: 43, category: 'physical', desc: 'Mordidas rápidas en vuelo.' },
          special: { name: ' Tajo Aéreo', power: 65, baseCd: 0.8, category: 'special', desc: 'Onda sónica que drena y empuja.' },
          ultimate: { name: 'Acróbata Oscuro', power: 155, style: 'melee', category: 'physical', desc: 'Ráfaga aérea de cortes tóxicos.' },
        },
      },
      {
        id: 'crobat', dex: '#169', name: 'Crobat', type: 'poison', typeLabel: 'Veneno / Volador',
        role: 'Fase Final • Sombra Supersónica (Spe 130)',
        baseStats: { hp: 85, atk: 92, def: 80, spa: 75, spd: 80, spe: 130 },
        jumpForce: 640, maxJumps: 3, weight: 0.95, width: 46, height: 52, muzzleY: 28,        passive: { kind: 'speed', name: 'Cuatro Alas Sónicas', badge: '🦇 TURBO SÓNICO', desc: 'A 50% HP: +26% velocidad y cadencia extrema.' },
        moves: {
          physical: { name: 'Veneno X', power: 46, category: 'physical', desc: 'Cortes cruzados ultrarrápidos (Spe 130).' },
          special: { name: 'Onda Tóxica', power: 70, baseCd: 0.76, category: 'special', desc: 'Ráfaga venenosa de alta cadencia.' },
          ultimate: { name: 'Pájaro Osado X', power: 162, style: 'melee', category: 'physical', desc: 'Asalto aéreo supersónico letal.' },
        },
      },
    ],
  },
  {
    lineId: 'ampharos',
    color: '#facc15',
    xpThresholds: [0, 100, 260],
    stages: [
      {
        id: 'mareep', dex: '#179', name: 'Mareep', type: 'electric', typeLabel: 'Eléctrico',
        role: 'Fase Básica • Lana Estática',
        baseStats: { hp: 55, atk: 42, def: 44, spa: 68, spd: 48, spe: 42 },
        jumpForce: 600, maxJumps: 2, weight: 0.8, width: 34, height: 38, muzzleY: 20,
        passive: { kind: 'armor', name: 'Vellón Estático', badge: '⚡ VELLÓN -20%', desc: 'A 50% HP: Su lana amortigua 20% del daño.' },
        moves: {
          physical: { name: 'Placaje Estático', power: 38, category: 'physical', desc: 'Choque cargado de electricidad.' },
          special: { name: 'Impactrueno', power: 62, baseCd: 0.86, category: 'special', desc: 'Chispa dorada con buen empuje.' },
          ultimate: { name: 'Chispazo', power: 147, category: 'special', desc: 'Descarga luminosa sobre el rival.' },
        },
      },
      {
        id: 'flaaffy', dex: '#180', name: 'Flaaffy', type: 'electric', typeLabel: 'Eléctrico',
        role: 'Fase Media • Orbe Luminoso',
        baseStats: { hp: 70, atk: 56, def: 58, spa: 84, spd: 64, spe: 52 },
        jumpForce: 605, maxJumps: 2, weight: 0.94, width: 38, height: 46, muzzleY: 25,
        passive: { kind: 'armor', name: 'Carga Polar', badge: '⚡ BLINDAJE -20%', desc: 'A 50% HP: -20% daño recibido y pulso firme.' },
        moves: {
          physical: { name: 'Puño Trueno', power: 43, category: 'physical', desc: 'Puñetazos electrificados.' },
          special: { name: 'Chispazo', power: 68, baseCd: 0.85, category: 'special', desc: 'Relámpago concentrado.' },
          ultimate: { name: 'Joya de Luz', power: 155, category: 'special', desc: 'Columna eléctrica cegadora.' },
        },
      },
      {
        id: 'ampharos', dex: '#181', name: 'Ampharos', type: 'electric', typeLabel: 'Eléctrico',
        role: 'Fase Final • Faro del Trueno (SpA 115 / HP 90)',
        baseStats: { hp: 90, atk: 75, def: 85, spa: 115, spd: 90, spe: 62 },
        jumpForce: 608, maxJumps: 2, weight: 1.18, width: 44, height: 56, muzzleY: 32,
        passive: { kind: 'aura', name: 'Faro Dracónico', badge: '⚡ FARO +30%', desc: 'A 50% HP: Su voltaje aumenta hasta +30% según la vida faltante.' },
        moves: {
          physical: { name: 'Puño Trueno', power: 47, category: 'physical', desc: 'Golpe luminoso de alto voltaje.' },
          special: { name: 'Rayo Faro', power: 75, baseCd: 0.84, category: 'special', desc: 'Haz eléctrico demoledor (SpA 115).' },
          ultimate: { name: 'Trueno del Faro', power: 164, category: 'special', desc: 'Tormenta celestial sobre toda la arena.' },
        },
      },
    ],
  },
  {
    lineId: 'aggron',
    color: '#94a3b8',
    xpThresholds: [0, 100, 260],
    stages: [
      {
        id: 'aron', dex: '#304', name: 'Aron', type: 'steel', typeLabel: 'Acero / Roca',
        role: 'Fase Básica • Coraza de Hierro',
        baseStats: { hp: 50, atk: 72, def: 100, spa: 40, spd: 44, spe: 38 },
        jumpForce: 585, maxJumps: 2, weight: 1.08, width: 34, height: 36, muzzleY: 18,
        passive: { kind: 'armor', name: 'Robustez Férrea', badge: '⚙️ CORAZA -20%', desc: 'A 50% HP: Reduce 20% todo daño recibido.' },
        moves: {
          physical: { name: 'Golpe Cabeza', power: 43, category: 'physical', desc: 'Testarazo de hierro macizo.' },
          special: { name: 'Tumba Rocas', power: 58, baseCd: 0.94, category: 'physical', desc: 'Peñasco metálico con empuje.' },
          ultimate: { name: 'Cabeza de Hierro', power: 148, style: 'melee', category: 'physical', desc: 'Embestida blindada.' },
        },
      },
      {
        id: 'lairon', dex: '#305', name: 'Lairon', type: 'steel', typeLabel: 'Acero / Roca',
        role: 'Fase Media • Ariete Blindado',
        baseStats: { hp: 64, atk: 92, def: 140, spa: 50, spd: 54, spe: 46 },
        jumpForce: 585, maxJumps: 2, weight: 1.36, width: 44, height: 46, muzzleY: 24,
        passive: { kind: 'armor', name: 'Metal Pesado', badge: '⚙️ BLINDAJE -20%', desc: 'A 50% HP: -20% daño recibido y mayor retroceso.' },
        moves: {
          physical: { name: 'Cola Férrea', power: 48, category: 'physical', desc: 'Golpes acorazados demoledores.' },
          special: { name: 'Avalancha', power: 64, baseCd: 0.92, category: 'physical', desc: 'Proyectil mineral pesado.' },
          ultimate: { name: 'Cuerpo Pesado', power: 156, style: 'melee', category: 'physical', desc: 'Aplastamiento sísmico de acero.' },
        },
      },
      {
        id: 'aggron', dex: '#306', name: 'Aggron', type: 'steel', typeLabel: 'Acero / Roca',
        role: 'Fase Final • Muralla Imparable (Def 180 / Atk 110)',
        baseStats: { hp: 78, atk: 115, def: 165, spa: 60, spd: 68, spe: 52 },
        jumpForce: 585, maxJumps: 2, weight: 1.58, width: 52, height: 60, muzzleY: 34,
        passive: { kind: 'armor', name: 'Filtro de Acero', badge: '🛡️ MURALLA -20%', desc: 'A 50% HP: La mayor defensa física del juego con -20% daño.' },
        moves: {
          physical: { name: 'Testarazo', power: 54, category: 'physical', desc: 'Cuernos de acero que perforan cualquier guardia.' },
          special: { name: 'Foco Roca', power: 70, baseCd: 0.92, category: 'physical', desc: 'Cañonazo mineral de empuje masivo.' },
          ultimate: { name: 'Testarazo Titánico', power: 168, style: 'melee', category: 'physical', desc: 'Embestida sísmica de acero puro.' },
        },
      },
    ],
  },
  {
    lineId: 'flygon',
    color: '#22c55e',
    xpThresholds: [0, 100, 260],
    stages: [
      {
        id: 'trapinch', dex: '#328', name: 'Trapinch', type: 'ground', typeLabel: 'Tierra',
        role: 'Fase Básica • Mandíbula Arena',
        baseStats: { hp: 46, atk: 95, def: 46, spa: 45, spd: 46, spe: 42 },
        jumpForce: 595, maxJumps: 2, weight: 0.86, width: 34, height: 36, muzzleY: 18,
        passive: { kind: 'guts', name: 'Corte Fuerte', badge: '⛰️ FAUCES +25%', desc: 'A 50% HP: +25% poder físico de mordida.' },
        moves: {
          physical: { name: 'Triturar Arena', power: 44, category: 'physical', desc: 'Tenazas sorprendentemente fuertes.' },
          special: { name: 'Bucle Arena', power: 59, baseCd: 0.9, category: 'physical', desc: 'Ráfaga desértica que empuja.' },
          ultimate: { name: 'Excavar', power: 148, category: 'physical', desc: 'Erupción de arena bajo el rival.' },
        },
      },
      {
        id: 'vibrava', dex: '#329', name: 'Vibrava', type: 'ground', typeLabel: 'Tierra / Dragón',
        role: 'Fase Media • Alas Ultrasónicas',
        baseStats: { hp: 58, atk: 74, def: 54, spa: 64, spd: 54, spe: 76 },
        jumpForce: 620, maxJumps: 3, weight: 0.88, width: 40, height: 44, muzzleY: 24,        passive: { kind: 'flight', name: 'Levitación Sónica', badge: '🐉 SÓNICO +14%', desc: 'A 50% HP: Gana +14% de daño.' },
        moves: {
          physical: { name: 'Cola Dragón', power: 43, category: 'physical', desc: 'Golpes vibrantes en el aire.' },
          special: { name: 'Estruendo', power: 66, baseCd: 0.84, category: 'special', desc: 'Onda ultrasónica con buen empuje.' },
          ultimate: { name: 'Pulso Arena', power: 154, category: 'special', desc: 'Tormenta dracónica del desierto.' },
        },
      },
      {
        id: 'flygon', dex: '#330', name: 'Flygon', type: 'ground', typeLabel: 'Tierra / Dragón',
        role: 'Fase Final • Espíritu del Desierto (Atk 100 / Spe 100)',
        baseStats: { hp: 80, atk: 102, def: 80, spa: 86, spd: 80, spe: 100 },
        jumpForce: 630, maxJumps: 3, weight: 1.1, width: 48, height: 56, muzzleY: 32,        passive: { kind: 'flight', name: 'Místico del Desierto', badge: '🌪️ PODER +14%', desc: 'A 50% HP: Suma +14% de daño.' },
        moves: {
          physical: { name: 'Garra Dragón', power: 48, category: 'physical', desc: 'Cortes aéreos veloces y precisos.' },
          special: { name: 'Tierra Viva', power: 72, baseCd: 0.84, category: 'special', desc: 'Ráfaga dracónica de arena y viento.' },
          ultimate: { name: 'Tormenta Mística', power: 164, category: 'special', desc: 'Ciclón dracónico que arrasa la arena.' },
        },
      },
    ],
  },
  {
    lineId: 'luxray',
    color: '#38bdf8',
    xpThresholds: [0, 100, 260],
    stages: [
      {
        id: 'shinx', dex: '#403', name: 'Shinx', type: 'electric', typeLabel: 'Eléctrico',
        role: 'Fase Básica • Lince Destello',
        baseStats: { hp: 46, atk: 68, def: 38, spa: 44, spd: 38, spe: 54 },
        jumpForce: 615, maxJumps: 2, weight: 0.76, width: 34, height: 38, muzzleY: 20,
        passive: { kind: 'guts', name: 'Rivalidad', badge: '⚡ GARRA +25%', desc: 'A 50% HP: +25% poder físico electrificado.' },
        moves: {
          physical: { name: 'Chispa', power: 41, category: 'physical', desc: 'Zarpazos cargados de corriente.' },
          special: { name: 'Onda Voltio', power: 60, baseCd: 0.86, category: 'special', desc: 'Arco eléctrico rápido.' },
          ultimate: { name: 'Colmillo Rayo', power: 148, style: 'melee', category: 'physical', desc: 'Asalto felino de alto voltaje.' },
        },
      },
      {
        id: 'luxio', dex: '#404', name: 'Luxio', type: 'electric', typeLabel: 'Eléctrico',
        role: 'Fase Media • Cazador Voltio',
        baseStats: { hp: 62, atk: 88, def: 52, spa: 62, spd: 52, spe: 68 },
        jumpForce: 622, maxJumps: 2, weight: 0.96, width: 40, height: 46, muzzleY: 24,
        passive: { kind: 'guts', name: 'Agallas Voltio', badge: '⚡ AGALLAS +25%', desc: 'A 50% HP: +25% daño físico e ignora quemaduras.' },
        moves: {
          physical: { name: 'Colmillo Trueno', power: 46, category: 'physical', desc: 'Mordidas eléctricas contundentes.' },
          special: { name: 'Chispazo', power: 66, baseCd: 0.85, category: 'special', desc: 'Relámpago azul de fuerte empuje.' },
          ultimate: { name: 'Voltio Cruel', power: 156, style: 'melee', category: 'physical', desc: 'Embestida eléctrica feroz.' },
        },
      },
      {
        id: 'luxray', dex: '#405', name: 'Luxray', type: 'electric', typeLabel: 'Eléctrico',
        role: 'Fase Final • Depredador Rayos-X (Atk 120 / SpA 95)',
        baseStats: { hp: 80, atk: 120, def: 79, spa: 95, spd: 79, spe: 78 },
        jumpForce: 628, maxJumps: 2, weight: 1.16, width: 46, height: 54, muzzleY: 30,
        passive: { kind: 'guts', name: 'Mirada Fulgurante', badge: '⚡ AGALLAS +25%', desc: 'A 50% HP: +25% daño físico e ignora ralentizaciones.' },
        moves: {
          physical: { name: 'Voltio Cruel', power: 52, category: 'physical', desc: 'Zarpazos y colmillos de 100.000 voltios (Atk 120).' },
          special: { name: 'Trueno Azul', power: 71, baseCd: 0.84, category: 'special', desc: 'Descarga relámpago de gran empuje.' },
          ultimate: { name: 'Furia Relámpago', power: 165, style: 'melee', category: 'physical', desc: 'Zarpazo fulminante envuelto en truenos.' },
        },
      },
    ],
  },
  {
    lineId: 'weavile',
    color: '#67e8f9',
    xpThresholds: [0, 150],
    stages: [
      {
        id: 'sneasel', dex: '#215', name: 'Sneasel', type: 'dark', typeLabel: 'Siniestro / Hielo',
        role: 'Fase Básica • Garra Helada (Spe 115)',
        baseStats: { hp: 55, atk: 95, def: 55, spa: 45, spd: 75, spe: 115 },
        jumpForce: 640, maxJumps: 3, weight: 0.8, width: 36, height: 42, muzzleY: 22,
        passive: { kind: 'speed', name: 'Hurto Ágil', badge: '❄️ VELOCIDAD+', desc: 'A 50% HP: +26% velocidad y esquiva glacial.' },
        moves: {
          physical: { name: 'Cuchillada Hielo', power: 44, category: 'physical', desc: 'Garras heladas rapidísimas.' },
          special: { name: 'Viento Hielo', power: 61, baseCd: 0.8, category: 'special', desc: ' Cristales helados que empujan.' },
          ultimate: { name: 'Tajo Umbrío', power: 150, style: 'melee', category: 'physical', desc: 'Ráfaga asesina en la sombra.' },
        },
      },
      {
        id: 'weavile', dex: '#461', name: 'Weavile', type: 'dark', typeLabel: 'Siniestro / Hielo',
        role: 'Fase Final • Asesino Glacial (Spe 125 / Atk 120)',
        baseStats: { hp: 70, atk: 120, def: 65, spa: 55, spd: 85, spe: 125 },
        jumpForce: 648, maxJumps: 3, weight: 0.88, width: 40, height: 50, muzzleY: 28,
        passive: { kind: 'dodge', name: 'Sombra Glacial', badge: '❄️ ESQUIVA + VEL', desc: 'A 50% HP: +22% velocidad y Dash invulnerable.' },
        moves: {
          physical: { name: 'Chuzos Umbríos', power: 50, category: 'physical', desc: 'Cortes dobles ultrarrápidos (Spe 125 / Atk 120).' },
          special: { name: 'Canto Helado', power: 67, baseCd: 0.76, category: 'physical', desc: 'Daga de hielo veloz con empuje.' },
          ultimate: { name: 'Ejecución Cero', power: 164, style: 'melee', category: 'physical', desc: 'Asalto relámpago de garras heladas.' },
        },
      },
    ],
  },
  {
    lineId: 'zoroark',
    color: '#e11d48',
    xpThresholds: [0, 150],
    stages: [
      {
        id: 'zorua', dex: '#570', name: 'Zorua', type: 'dark', typeLabel: 'Siniestro',
        role: 'Fase Básica • Zorro Ilusorio',
        baseStats: { hp: 44, atk: 65, def: 42, spa: 80, spd: 42, spe: 68 },
        jumpForce: 625, maxJumps: 2, weight: 0.76, width: 34, height: 38, muzzleY: 20,
        passive: { kind: 'dodge', name: 'Ilusión', badge: '🌑 ESQUIVA', desc: 'A 50% HP: +22% velocidad y Dash ilusorio invulnerable.' },
        moves: {
          physical: { name: 'Finta', power: 39, category: 'physical', desc: 'Zarpazo engañoso y veloz.' },
          special: { name: 'Pulso Umbrío', power: 64, baseCd: 0.84, category: 'special', desc: 'Onda oscura con buen empuje.' },
          ultimate: { name: 'Tinieblas', power: 148, category: 'special', desc: 'Explosión carmesí de sombras.' },
        },
      },
      {
        id: 'zoroark', dex: '#571', name: 'Zoroark', type: 'dark', typeLabel: 'Siniestro',
        role: 'Fase Final • Maestro de Ilusiones (SpA 120 / Atk 105 / Spe 105)',
        baseStats: { hp: 66, atk: 105, def: 60, spa: 120, spd: 60, spe: 105 },
        jumpForce: 640, maxJumps: 2, weight: 0.96, width: 44, height: 54, muzzleY: 30,
        passive: { kind: 'dodge', name: 'Espejismo Carmesí', badge: '🌑 ILUSIÓN', desc: 'A 50% HP: +22% velocidad y Dash intangible.' },
        moves: {
          physical: { name: 'Garra Umbría', power: 47, category: 'physical', desc: 'Garras carmesí rapidísimas.' },
          special: { name: 'Pulso Noche', power: 75, baseCd: 0.8, category: 'special', desc: 'Onda de choque ilusoria (SpA 120).' },
          ultimate: { name: 'Estallido Noche', power: 164, category: 'special', desc: 'Singularidad carmesí de oscuridad pura.' },
        },
      },
    ],
  },
  {
    lineId: 'chandelure',
    color: '#818cf8',
    xpThresholds: [0, 100, 260],
    stages: [
      {
        id: 'litwick', dex: '#607', name: 'Litwick', type: 'ghost', typeLabel: 'Fantasma / Fuego',
        role: 'Fase Básica • Vela Espectral',
        baseStats: { hp: 50, atk: 35, def: 55, spa: 68, spd: 55, spe: 38 },
        jumpForce: 605, maxJumps: 2, weight: 0.72, width: 32, height: 36, muzzleY: 18,        passive: { kind: 'drain', name: 'Llama Alma', badge: '👻 DRENAJE', desc: 'A 50% HP: Dash intangible y fuego espectral roba vida.' },
        moves: {
          physical: { name: 'Impresionar', power: 35, category: 'physical', desc: 'Toque frío de cera espectral.' },
          special: { name: 'Pirotecnia Alma', power: 63, baseCd: 0.86, category: 'special', desc: 'Fuego fatuo violeta que quema.' },
          ultimate: { name: 'Infortunio', power: 147, category: 'special', desc: 'Llamarada fantasmal envolvente.' },
        },
      },
      {
        id: 'lampent', dex: '#608', name: 'Lampent', type: 'ghost', typeLabel: 'Fantasma / Fuego',
        role: 'Fase Media • Farol Errante',
        baseStats: { hp: 60, atk: 44, def: 60, spa: 98, spd: 60, spe: 62 },
        jumpForce: 612, maxJumps: 2, weight: 0.82, width: 38, height: 44, muzzleY: 24,        passive: { kind: 'drain', name: 'Fuego Fatuo', badge: '👻 DRENAJE', desc: 'A 50% HP: Dash intangible y Especial absorbe salud.' },
        moves: {
          physical: { name: 'Giro Sombra', power: 39, category: 'physical', desc: 'Balanceo candente a corta distancia.' },
          special: { name: 'Bola Sombra Ígnea', power: 70, baseCd: 0.84, category: 'special', desc: 'Llama violeta de alto daño.' },
          ultimate: { name: 'Purgatorio', power: 155, category: 'special', desc: 'Torbellino de llamas espirituales.' },
        },
      },
      {
        id: 'chandelure', dex: '#609', name: 'Chandelure', type: 'ghost', typeLabel: 'Fantasma / Fuego',
        role: 'Fase Final • Candelabro Astral (SpA 145)',
        baseStats: { hp: 66, atk: 55, def: 90, spa: 145, spd: 90, spe: 80 },
        jumpForce: 618, maxJumps: 3, weight: 0.96, width: 46, height: 52, muzzleY: 28,        passive: { kind: 'drain', name: 'Absorbe Almas', badge: '🕯️ DRENAJE + FASE', desc: 'A 50% HP: Dash intangible y sus disparos curan vida.' },
        moves: {
          physical: { name: 'Poltergeist', power: 42, category: 'physical', desc: 'Golpe telequinético espectral.' },
          special: { name: 'Llamarada Espectral', power: 78, baseCd: 0.84, category: 'special', desc: 'Fuego violeta devastador (SpA 145).' },
          ultimate: { name: 'Sofoco de Almas', power: 166, category: 'special', desc: 'Incendio espiritual sobre toda la arena.' },
        },
      },
    ],
  },
  {
    lineId: 'aegislash',
    color: '#fbbf24',
    xpThresholds: [0, 100, 260],
    stages: [
      {
        id: 'honedge', dex: '#679', name: 'Honedge', type: 'steel', typeLabel: 'Acero / Fantasma',
        role: 'Fase Básica • Espada Encantada',
        baseStats: { hp: 48, atk: 82, def: 100, spa: 40, spd: 44, spe: 46 },
        jumpForce: 610, maxJumps: 2, weight: 0.86, width: 34, height: 42, muzzleY: 22,        passive: { kind: 'armor', name: 'Indefenso Férreo', badge: '⚔️ ESCUDO -20%', desc: 'A 50% HP: Su hoja bloquea 20% del daño recibido.' },
        moves: {
          physical: { name: 'Cuchillada', power: 43, category: 'physical', desc: 'Tajos limpios de acero espiritual.' },
          special: { name: 'Sombra Vil', power: 58, baseCd: 0.86, category: 'physical', desc: 'Onda cortante que empuja.' },
          ultimate: { name: 'Espada Santa', power: 148, style: 'melee', category: 'physical', desc: 'Estocada real que ignora defensas.' },
        },
      },
      {
        id: 'doublade', dex: '#680', name: 'Doublade', type: 'steel', typeLabel: 'Acero / Fantasma',
        role: 'Fase Media • Espadas Gemelas',
        baseStats: { hp: 62, atk: 110, def: 140, spa: 48, spd: 54, spe: 52 },
        jumpForce: 612, maxJumps: 2, weight: 1.04, width: 42, height: 48, muzzleY: 26,        passive: { kind: 'armor', name: 'Guardia Gemela', badge: '⚔️ ESCUDO -20%', desc: 'A 50% HP: -20% daño recibido en guardia cruzada.' },
        moves: {
          physical: { name: 'Tajo Cruzado', power: 49, category: 'physical', desc: 'Doble filo sincronizado de gran daño.' },
          special: { name: 'Foco Espada', power: 65, baseCd: 0.86, category: 'physical', desc: 'Cuchilla astral proyectada.' },
          ultimate: { name: 'Danza Espada Dual', power: 156, style: 'melee', category: 'physical', desc: 'Torbellino de acero sagrado.' },
        },
      },
      {
        id: 'aegislash', dex: '#681', name: 'Aegislash', type: 'steel', typeLabel: 'Acero / Fantasma',
        role: 'Fase Final • Espada y Escudo Real (Atk/Def 140)',
        baseStats: { hp: 68, atk: 132, def: 132, spa: 110, spd: 132, spe: 66 },
        jumpForce: 615, maxJumps: 3, weight: 1.18, width: 46, height: 56, muzzleY: 32,        passive: { kind: 'armor', name: 'Cambio Táctico', badge: '🛡️ ESCUDO REAL', desc: 'A 50% HP: Postura Real que reduce 20% todo daño recibido.' },
        moves: {
          physical: { name: 'Espada Santa', power: 53, category: 'physical', desc: 'Tajos imperiales devastadores (Atk 132).' },
          special: { name: 'Foco Espectral', power: 71, baseCd: 0.85, category: 'special', desc: 'Haz dorado-espectral de gran empuje.' },
          ultimate: { name: 'Juicio del Rey', power: 166, style: 'melee', category: 'physical', desc: 'Corte sagrado supremo cuerpo a cuerpo.' },
        },
      },
    ],
  },
  {
    lineId: 'decidueye',
    color: '#10b981',
    xpThresholds: [0, 100, 260],
    stages: [
      {
        id: 'rowlet', dex: '#722', name: 'Rowlet', type: 'grass', typeLabel: 'Planta / Volador',
        role: 'Fase Básica • Búho Pluma',
        baseStats: { hp: 64, atk: 58, def: 55, spa: 52, spd: 55, spe: 52 },
        jumpForce: 615, maxJumps: 3, weight: 0.74, width: 34, height: 38, muzzleY: 20,        passive: { kind: 'flight', name: 'Pluma Silenciosa', badge: '🪶 SIGILO +14%', desc: 'A 50% HP: +14% de daño.' },
        moves: {
          physical: { name: 'Picotazo Hoja', power: 39, category: 'physical', desc: 'Aletazos con plumas afiladas.' },
          special: { name: 'Follaje', power: 60, baseCd: 0.84, category: 'physical', desc: 'Plumas verdes lanzadas como dardos.' },
          ultimate: { name: 'Ráfaga Pluma', power: 147, category: 'physical', desc: 'Lluvia de hojas cortantes.' },
        },
      },
      {
        id: 'dartrix', dex: '#723', name: 'Dartrix', type: 'grass', typeLabel: 'Planta / Volador',
        role: 'Fase Media • Pluma Afilada',
        baseStats: { hp: 78, atk: 78, def: 75, spa: 70, spd: 70, spe: 62 },
        jumpForce: 620, maxJumps: 3, weight: 0.9, width: 38, height: 46, muzzleY: 25,        passive: { kind: 'flight', name: 'Puntería Remota', badge: '🏹 PUNTERÍA +14%', desc: 'A 50% HP: +14% daño con proyectiles y cortes.' },
        moves: {
          physical: { name: 'Hoja Aguda', power: 44, category: 'physical', desc: 'Cortes precisos con alas-cuchilla.' },
          special: { name: 'Dardo Pluma', power: 66, baseCd: 0.82, category: 'physical', desc: 'Flecha botánica veloz.' },
          ultimate: { name: 'Tormenta Arquera', power: 155, category: 'physical', desc: 'Andanada de plumas perforantes.' },
        },
      },
      {
        id: 'decidueye', dex: '#724', name: 'Decidueye', type: 'grass', typeLabel: 'Planta / Fantasma',
        role: 'Fase Final • Arquero Espectral (Atk 107 / SpD 100)',
        baseStats: { hp: 78, atk: 108, def: 76, spa: 100, spd: 100, spe: 78 },
        jumpForce: 625, maxJumps: 3, weight: 1.02, width: 44, height: 56, muzzleY: 32,        passive: { kind: 'flight', name: 'Remoto Espectral', badge: '🏹 ARQUERO +14%', desc: 'A 50% HP: Gana +14% daño.' },
        moves: {
          physical: { name: 'Hoja Espectral', power: 48, category: 'physical', desc: 'Cortes fantasmales con su capa.' },
          special: { name: 'Puntada Sombría', power: 73, baseCd: 0.8, category: 'physical', desc: 'Flecha fantasma veloz de alto impacto.' },
          ultimate: { name: 'Aluvión de Flechas', power: 165, category: 'physical', desc: 'Disparo astral que atraviesa toda la arena.' },
        },
      },
    ],
  },
];

// Jefes Pokémon Legendarios (exclusivos como Jefes de Arcade y Modo Run; solo jugables vía código secreto FASO de Rotom)
const RAW_LEGENDARY_LINES = [
  {
    lineId: 'mewtwo',
    isLegendary: true,
    color: '#c084fc',
    xpThresholds: [0],
    stages: [
      {
        id: 'mewtwo',
        dex: '#150',
        name: 'Mewtwo',
        isLegendary: true,
        type: 'psychic',
        typeLabel: 'Psíquico',
        role: 'Jefe Legendario • Dominio Psíquico (SpA 154)',
        baseStats: { hp: 106, atk: 110, def: 90, spa: 154, spd: 90, spe: 130 },
        jumpForce: 635,
        maxJumps: 2,
        weight: 1.12,
        width: 44,
        height: 58,
        muzzleY: 34,
        passive: { kind: 'teleport', name: 'Presión Psíquica', badge: '🔮 TELETRANSPORTE', desc: 'A 50% HP: Su Dash y salto aéreo lo teletransportan instantáneamente.' },
        moves: {
          physical: { name: 'Psicocorte', power: 47, category: 'physical', desc: 'Cuchillas telequinéticas ultrarrápidas.' },
          special: { name: 'Onda Mental', power: 40, hits: 2, baseCd: 0.8, category: 'special', desc: 'Doble esfera psíquica en espiral.' },
          ultimate: { name: 'Psystrike Supremo', power: 172, style: 'ranged', category: 'special', desc: 'Singularidad mental colosal que colapsa sobre el rival.' },
        },
      },
    ],
  },
  {
    lineId: 'lugia',
    isLegendary: true,
    color: '#7dd3fc',
    xpThresholds: [0],
    stages: [
      {
        id: 'lugia',
        dex: '#249',
        name: 'Lugia',
        isLegendary: true,
        type: 'psychic',
        typeLabel: 'Psíquico / Volador',
        role: 'Jefe Legendario • Guardián de los Mares (Def 130 / SpD 154)',
        baseStats: { hp: 108, atk: 92, def: 130, spa: 112, spd: 148, spe: 110 },
        jumpForce: 630,
        maxJumps: 3,
        weight: 1.32,
        width: 52,
        height: 62,
        muzzleY: 36,
        passive: { kind: 'flight_armor', name: 'Compensación Aérea', badge: '🌪️ ESCUDO -15%', desc: 'A 50% HP: Reduce 15% el daño recibido.' },
        moves: {
          physical: { name: 'Ala de Plata', power: 46, category: 'physical', desc: 'Barrido de alas ciclónicas.' },
          special: { name: 'Aerochorro', power: 76, baseCd: 0.82, category: 'special', desc: 'Vórtice supersónico aéreo de gran empuje.' },
          ultimate: { name: 'Tempestad Plateada', power: 170, style: 'ranged', category: 'special', desc: 'Cañón ciclónico ancestral que arrasa toda la arena.' },
        },
      },
    ],
  },
  {
    lineId: 'kyogre',
    isLegendary: true,
    color: '#2563eb',
    xpThresholds: [0],
    stages: [
      {
        id: 'kyogre',
        dex: '#382',
        name: 'Kyogre',
        isLegendary: true,
        type: 'water',
        typeLabel: 'Agua',
        role: 'Jefe Legendario • Señor de los Océanos (SpA 150)',
        baseStats: { hp: 104, atk: 100, def: 92, spa: 150, spd: 140, spe: 92 },
        jumpForce: 605,
        maxJumps: 2,
        weight: 1.38,
        width: 54,
        height: 54,
        muzzleY: 28,
        passive: { kind: 'armor', name: 'Mar Primordial', badge: '💧 DILUVIO -20%', desc: 'A 50% HP: Manto oceánico que reduce 20% el daño y potencia su empuje.' },
        moves: {
          physical: { name: 'Acua Cola Abismal', power: 48, category: 'physical', desc: 'Aletazo oceánico demoledor.' },
          special: { name: 'Pulso Primigenio', power: 78, baseCd: 0.84, category: 'special', desc: 'Marejada gigante de presión abismal.' },
          ultimate: { name: 'Salpicar Primigenio', power: 174, style: 'ranged', category: 'special', desc: 'Cataclismo oceánico de alta presión.' },
        },
      },
    ],
  },
  {
    lineId: 'groudon',
    isLegendary: true,
    color: '#ea580c',
    xpThresholds: [0],
    stages: [
      {
        id: 'groudon',
        dex: '#383',
        name: 'Groudon',
        isLegendary: true,
        type: 'ground',
        typeLabel: 'Tierra / Fuego',
        role: 'Jefe Legendario • Titán Continental (Atk 150 / Def 140)',
        baseStats: { hp: 106, atk: 150, def: 140, spa: 102, spd: 92, spe: 90 },
        jumpForce: 595,
        maxJumps: 2,
        weight: 1.55,
        width: 54,
        height: 60,
        muzzleY: 32,
        passive: { kind: 'guts', name: 'Tierra del Ocaso', badge: '🌋 MAGMA +25%', desc: 'A 50% HP: +25% poder físico sísmico e inmunidad a ralentizaciones.' },
        moves: {
          physical: { name: 'Garra Continental', power: 55, category: 'physical', desc: 'Zarpazos tectónicos de fuerza descomunal.' },
          special: { name: 'Estallido Magma', power: 72, baseCd: 0.88, category: 'physical', desc: 'Peñasco volcánico incandescente.' },
          ultimate: { name: 'Filo del Abismo', power: 176, style: 'melee', category: 'physical', desc: 'Cataclismo tectónico cuerpo a cuerpo.' },
        },
      },
    ],
  },
  {
    lineId: 'rayquaza',
    isLegendary: true,
    color: '#10b981',
    xpThresholds: [0],
    stages: [
      {
        id: 'rayquaza',
        dex: '#384',
        name: 'Rayquaza',
        isLegendary: true,
        type: 'dragon',
        typeLabel: 'Dragón / Volador',
        role: 'Jefe Legendario • Soberano de los Cielos (Atk 150 / SpA 150)',
        baseStats: { hp: 105, atk: 150, def: 92, spa: 150, spd: 92, spe: 115 },
        jumpForce: 640,
        maxJumps: 3,
        weight: 1.3,
        width: 52,
        height: 64,
        muzzleY: 38,
        passive: { kind: 'flight', name: 'Ráfaga Delta', badge: '🐉 DELTA +14%', desc: 'A 50% HP: Aumenta +14% todo su daño.' },
        moves: {
          physical: { name: 'Garra Celeste', power: 52, category: 'physical', desc: 'Embestida dracónica supersónica.' },
          special: { name: 'Pulso Dracónico', power: 77, baseCd: 0.82, category: 'special', desc: 'Cometa esmeralda de fuego dracónico.' },
          ultimate: { name: 'Ascenso Draco', power: 178, style: 'melee', category: 'physical', desc: 'Descenso meteórico desde la estratósfera.' },
        },
      },
    ],
  },
  {
    lineId: 'hooh',
    isLegendary: true,
    color: '#f97316',
    xpThresholds: [0],
    stages: [
      {
        id: 'hooh',
        dex: '#250',
        name: 'Ho-Oh',
        isLegendary: true,
        type: 'fire',
        typeLabel: 'Fuego / Volador',
        role: 'Jefe Legendario • Ave Fénix Arcoíris (Atk 130 / SpD 154)',
        baseStats: { hp: 106, atk: 132, def: 92, spa: 112, spd: 154, spe: 95 },
        jumpForce: 635,
        maxJumps: 3,
        weight: 1.32,
        width: 52,
        height: 62,
        muzzleY: 36,
        passive: { kind: 'regen', name: 'Regeneración Fénix', badge: '🔥 FÉNIX REGEN', desc: 'A 50% HP: Sus llamas arcoíris regeneran su salud continuamente.' },
        moves: {
          physical: { name: 'Pájaro Osado Solar', power: 50, category: 'physical', desc: 'Barrido de alas doradas ardientes.' },
          special: { name: 'Fuego Sagrado', power: 78, baseCd: 0.84, category: 'physical', desc: 'Llama sagrada que quema y purifica.' },
          ultimate: { name: 'Renacer Fénix', power: 174, style: 'ranged', category: 'physical', desc: 'Tormenta solar arcoíris devastadora.' },
        },
      },
    ],
  },
  {
    lineId: 'dialga',
    isLegendary: true,
    color: '#38bdf8',
    xpThresholds: [0],
    stages: [
      {
        id: 'dialga',
        dex: '#483',
        name: 'Dialga',
        isLegendary: true,
        type: 'steel',
        typeLabel: 'Acero / Dragón',
        role: 'Jefe Legendario • Señor del Tiempo (SpA 150 / Def 120)',
        baseStats: { hp: 104, atk: 120, def: 122, spa: 150, spd: 102, spe: 92 },
        jumpForce: 600,
        maxJumps: 2,
        weight: 1.52,
        width: 54,
        height: 62,
        muzzleY: 36,
        passive: { kind: 'armor', name: 'Coraza Diamante', badge: '💎 TIEMPO -20%', desc: 'A 50% HP: Blindaje temporal que reduce 20% todo daño recibido.' },
        moves: {
          physical: { name: 'Garra Cronos', power: 51, category: 'physical', desc: 'Zarpazos de acero adamantino.' },
          special: { name: 'Foco Temporal', power: 78, baseCd: 0.84, category: 'special', desc: 'Cañón cromado que distorsiona el tiempo.' },
          ultimate: { name: 'Distorsión Temporal', power: 176, style: 'ranged', category: 'special', desc: 'Rugido del tiempo que fractura toda la arena.' },
        },
      },
    ],
  },
  {
    lineId: 'giratina',
    isLegendary: true,
    color: '#a855f7',
    xpThresholds: [0],
    stages: [
      {
        id: 'giratina',
        dex: '#487',
        name: 'Giratina',
        isLegendary: true,
        type: 'ghost',
        typeLabel: 'Fantasma / Dragón',
        role: 'Jefe Legendario • Soberano de la Distorsión (HP 150)',
        baseStats: { hp: 128, atk: 122, def: 118, spa: 122, spd: 118, spe: 95 },
        jumpForce: 625,
        maxJumps: 3,
        weight: 1.45,
        width: 54,
        height: 64,
        muzzleY: 36,
        passive: { kind: 'drain', name: 'Mundo Distorsión', badge: '👻 DISTORSIÓN', desc: 'A 50% HP: Dash dimensional intangible y drena energía vital.' },
        moves: {
          physical: { name: 'Garra Umbría Draco', power: 52, category: 'physical', desc: 'Garras antimateria colosales.' },
          special: { name: 'Esfera Aural Oscura', power: 76, baseCd: 0.84, category: 'special', desc: 'Pulso de antimateria de gran empuje.' },
          ultimate: { name: 'Golpe Umbrío', power: 176, style: 'melee', category: 'physical', desc: 'Desgarro dimensional letal.' },
        },
      },
    ],
  },
  {
    lineId: 'darkrai',
    isLegendary: true,
    color: '#e11d48',
    xpThresholds: [0],
    stages: [
      {
        id: 'darkrai',
        dex: '#491',
        name: 'Darkrai',
        isLegendary: true,
        type: 'dark',
        typeLabel: 'Siniestro',
        role: 'Jefe Legendario • Señor de las Pesadillas (SpA 135 / Spe 125)',
        baseStats: { hp: 92, atk: 95, def: 92, spa: 140, spd: 92, spe: 125 },
        jumpForce: 640,
        maxJumps: 3,
        weight: 1.02,
        width: 46,
        height: 58,
        muzzleY: 34,
        passive: { kind: 'teleport', name: 'Mal Sueño', badge: '🌑 TELEPORT SOMBRA', desc: 'A 50% HP: Su Dash lo teletransporta entre sombras.' },
        moves: {
          physical: { name: 'Tajo Pesadilla', power: 46, category: 'physical', desc: 'Garras de penumbra velocísimas.' },
          special: { name: 'Pulso Umbrío', power: 77, baseCd: 0.78, category: 'special', desc: 'Esfera de vacío oscuro con alto retroceso.' },
          ultimate: { name: 'Brecha Negra', power: 172, style: 'ranged', category: 'special', desc: 'Vórtice abismal de pesadilla eterna.' },
        },
      },
    ],
  },
];

// Pokémon Secreto del Terminal Rotom (desbloqueable vía código FASO)
const RAW_SECRET_LINES = [
  {
    lineId: 'rotom',
    isSecret: true,
    color: '#f97316',
    xpThresholds: [0],
    stages: [
      {
        id: 'rotom',
        dex: '#479',
        name: 'Rotom',
        isSecret: true,
        type: 'electric',
        typeLabel: 'Eléctrico / Fantasma',
        role: 'Secreto HackPanel • Espíritu de Plasma (Spe 112)',
        baseStats: { hp: 68, atk: 65, def: 82, spa: 115, spd: 82, spe: 112 },
        jumpForce: 640,
        maxJumps: 3,
        weight: 0.78,
        width: 36,
        height: 42,
        muzzleY: 22,
        passive: { kind: 'teleport', name: 'Hackeo de Plasma', badge: '⚡ TELEPORT PLASMA', desc: 'A 50% HP: Dash con teletransporte eléctrico instantáneo.' },
        moves: {
          physical: { name: 'Chispazo Corto', power: 42, category: 'physical', desc: 'Descarga estática ultrarrápida.' },
          special: { name: 'Bola Voltio Fantasma', power: 72, baseCd: 0.78, category: 'special', desc: 'Plasma eléctrico con rastreo.' },
          ultimate: { name: 'Sobrecarga Rotom', power: 164, style: 'ranged', category: 'special', desc: 'Explosión electromagnética total.' },
        },
      },
    ],
  },
];

function hydrateLine(line) {
  const totalStages = line.stages.length;
  const derivedStages = line.stages.map((st, idx) =>
    withDerivedStats({
      ...st,
      lineId: line.lineId,
      isLegendary: Boolean(line.isLegendary || st.isLegendary),
      isSecret: Boolean(line.isSecret || st.isSecret),
      color: line.color,
      evoStage: idx,
      totalStages,
      xpRequired: line.xpThresholds[idx] || 0,
      xpNext: idx < totalStages - 1 ? line.xpThresholds[idx + 1] : null,
      nextEvoName: idx < totalStages - 1 ? line.stages[idx + 1].name : null,
      nextEvoId: idx < totalStages - 1 ? line.stages[idx + 1].id : null,
    })
  );
  return {
    ...line,
    totalStages,
    basicForm: derivedStages[0],
    finalForm: derivedStages[derivedStages.length - 1],
    stages: derivedStages,
  };
}

export const RAW_HANDMADE_DEX = [...RAW_LINES, ...RAW_LEGENDARY_LINES, ...RAW_SECRET_LINES].flatMap((l) =>
  l.stages.map((s) => Number(s.dex.slice(1)))
);

// Tipo -> [nombre, color, pasiva]
const TYPE_INFO = {
  normal: ['Normal', '#d6d3c4', 'guts'],
  fire: ['Fuego', '#f97316', 'boost'],
  water: ['Agua', '#38bdf8', 'regen'],
  grass: ['Planta', '#22c55e', 'regen'],
  electric: ['Eléctrico', '#facc15', 'speed'],
  ice: ['Hielo', '#67e8f9', 'armor'],
  fighting: ['Lucha', '#ef4444', 'guts'],
  poison: ['Veneno', '#c084fc', 'drain'],
  ground: ['Tierra', '#d97706', 'armor'],
  flying: ['Volador', '#7dd3fc', 'speed'],
  psychic: ['Psíquico', '#d946ef', 'teleport'],
  bug: ['Bicho', '#84cc16', 'boost'],
  rock: ['Roca', '#b45309', 'armor'],
  ghost: ['Fantasma', '#a855f7', 'drain'],
  dragon: ['Dragón', '#6366f1', 'aura'],
  dark: ['Siniestro', '#64748b', 'dodge'],
  steel: ['Acero', '#94a3b8', 'armor'],
  fairy: ['Hada', '#f472b6', 'teleport_shield'],
};
const PASSIVE_INFO = {
  speed: ['⚡ VELOCIDAD+', '+26% velocidad.'],
  boost: ['🔥 RITMO+', 'Se mueve y ataca más rápido.'],
  regen: ['🌿 REGENERACIÓN', 'Recupera vida poco a poco.'],
  armor: ['🛡️ CORAZA -20%', 'Reduce 20% el daño recibido.'],
  guts: ['💪 AGALLAS +25%', '+25% de poder e ignora estados.'],
  drain: ['👻 DRENADO', 'Dash intangible y roba vida con el Especial.'],
  teleport: ['🔮 TELETRANSPORTE', 'Su Dash lo teletransporta al instante.'],
  teleport_shield: ['✨ TELEPORT + ESCUDO', 'Dash con teletransporte y -15% daño.'],
  aura: ['💠 AURA+', 'Su poder sube según la vida faltante.'],
  dodge: ['💨 ESQUIVA', '+22% velocidad y Dash invulnerable.'],
};

// Arma la ficha completa de una fase a partir de su fila en species.js
function expandStage(row, idx, base, options, single) {
  const [id, dex, name, type, type2, [hp, atk, def, spa, spd, spe], dm, hg, ability, phys, spec, ult, ultPhys] = row;
  const [typeName, , typePassive] = TYPE_INFO[type];
  const meters = dm / 10;
  const total = hp + atk + def + spa + spd + spe;
  const kind = def + spd >= 205 ? 'armor' : spe >= 108 ? 'speed' : typePassive;
  const height = Math.round(Math.min(63, 32 + 8.5 * Math.log2(1 + meters * 2.2)));
  const phase = single ? 'Sin evoluciones' : options.length || idx + base === 0 ? 'Fase Básica' : idx + base === 1 ? 'Primera evolución' : 'Segunda evolución';
  const style = spa > atk + 12 ? 'Artillero' : atk > spa + 12 ? 'Peleador' : 'Equilibrado';
  const strong = 'A 50% HP: ';
  return {
    id,
    dex: `#${String(dex).padStart(3, '0')}`,
    name,
    generated: true,
    meters,
    type,
    secondaryType: type2 || null,
    typeLabel: type2 ? `${typeName} / ${TYPE_INFO[type2][0]}` : typeName,
    role: `${phase} • ${style} ${typeName}`,
    baseStats: { hp, atk, def, spa, spd, spe },
    jumpForce: Math.round(588 + spe * 0.45),
    maxJumps: type === 'flying' || type2 === 'flying' ? 3 : 2,
    weight: Number(Math.min(1.6, 0.66 + 0.055 * (hg / 10) ** 0.47).toFixed(2)),
    width: Math.round(height * 0.85),
    height,
    muzzleY: Math.round(height * 0.57),
    evoOptions: options.length ? options : null,
    passive: { kind, name: ability, badge: PASSIVE_INFO[kind][0], desc: strong + PASSIVE_INFO[kind][1] },
    moves: {
      physical: { name: phys, power: Math.round(33 + atk * 0.14), category: 'physical', desc: `Golpe de cerca de tipo ${typeName}.` },
      special: { name: spec, power: Math.round(53 + spa * 0.17), baseCd: Number((0.93 - spe * 0.001).toFixed(2)), category: 'special', desc: `Ataque a distancia de tipo ${typeName}.` },
      ultimate: { name: ult, power: Math.round(142 + Math.max(0, total - 250) * 0.07), style: ultPhys ? 'melee' : 'ranged', category: ultPhys ? 'physical' : 'special', desc: `Descarga todo su poder ${typeName}${ultPhys ? ' de cerca' : ''}.` },
    },
  };
}

const RAW_SPECIES_LINES = SPECIES_LINES.map(([lineId, base, legendary, rows, , evo]) => ({
  lineId,
  color: TYPE_INFO[rows[rows.length - 1][3]][1],
  xpThresholds: [0, 100, 260].slice(0, rows.length),
  isLegendary: Boolean(legendary),
  stages: rows.map((r, i) => expandStage(r, i, base, i === rows.length - 1 ? evo : [], rows.length === 1 && !base && !evo.length)),
}));

export const RARITIES = {
  comun: { label: 'Común', color: '#94a3b8', price: 240 },
  raro: { label: 'Raro', color: '#38bdf8', price: 600 },
  epico: { label: 'Épico', color: '#c084fc', price: 1400 },
  legendario: { label: 'Legendario', color: '#facc15', price: 3500 },
};
const STARTERS = new Set([
  1, 4, 7, 152, 155, 158, 252, 255, 258, 387, 390, 393, 495, 498, 501, 650, 653, 656, 722, 725, 728, 810, 813, 816, 906, 909, 912,
]);

function rateLine(line) {
  const total = (s) => Object.values(s.baseStats).reduce((a, b) => a + b, 0);
  const best = total(line.finalForm);
  const starter = STARTERS.has(Number(line.basicForm.dex.slice(1)));
  let rarity = 'comun';
  if (line.isLegendary) rarity = 'legendario';
  else if (best >= 575 || line.isSecret) rarity = 'epico';
  else if (starter || best >= 505 || line.basicForm.evoOptions?.length > 2 || line.lineId === 'pikachu') rarity = 'raro';
  // Nivel de fuerza de cada fase, para armar rivales parejos
  for (const s of line.stages) s.tier = total(s) < 380 ? 0 : total(s) < 470 ? 1 : 2;
  return Object.assign(line, { rarity, isStarter: starter });
}

const ALL_LINES = [...RAW_LINES, ...RAW_LEGENDARY_LINES, ...RAW_SECRET_LINES, ...RAW_SPECIES_LINES].map((l) => rateLine(hydrateLine(l)));

// Personajes exclusivos de un código. Quedan fuera de ALL_GAME_LINES: no salen de rival ni de jefe, ni están en la
// tienda, el Gacha o FASO. No tienen tipo (ni ventajas ni debilidades), Shiny ni equipamiento.
const mewtwo = RAW_LEGENDARY_LINES.find((l) => l.lineId === 'mewtwo').stages[0];
function exclusiveLine({ id, code, dex, name, color, role, passive, moves, type, typeLabel, stats, body }) {
  const line = hydrateLine({
    lineId: id,
    isSecret: true,
    color,
    xpThresholds: [0],
    stages: [
      {
        ...mewtwo,
        ...(stats ? { baseStats: stats } : {}),
        ...body,
        id,
        dex,
        name,
        isLegendary: false,
        isSecret: true,
        exclusive: true,
        noType: !type,
        type: type || 'normal',
        secondaryType: null,
        typeLabel: typeLabel || 'Sin tipo',
        role,
        passive: { kind: 'aura', ...passive },
        moves: {
          physical: { ...mewtwo.moves.physical, ...moves.physical },
          special: { ...mewtwo.moves.special, hits: 1, ...moves.special },
          ultimate: { ...mewtwo.moves.ultimate, style: 'ranged', category: 'special', ...moves.ultimate },
        },
      },
    ],
  });
  return Object.assign(rateLine(line), { exclusive: true, code });
}

const n3Lines = N3_CHARACTERS.map((c, i) => exclusiveLine({
  id: c.id,
  code: 'N3',
  dex: `#${9011 + i}`,
  name: c.name,
  color: c.color,
  role: `Secreto • ${c.role}`,
  passive: { name: c.role, badge: c.form.badge, desc: 'A 50% HP: su poder sube según la vida faltante.' },
  moves: {
    physical: { name: c.physical, color: c.color, desc: c.role },
    special: { name: c.specialName, color: c.color, projKind: `fx:${c.special}`, desc: c.role },
    ultimate: { name: c.ultName, color: c.color, projKind: `fx:${c.ult}`, radius: 44, desc: c.role },
  },
}));

export const EXCLUSIVE_LINES = [
  exclusiveLine({
    id: 'gotenks',
    code: 'SAIYAN',
    dex: '#9001',
    name: 'Gotenks SSJ',
    color: '#facc15',
    role: 'Secreto • Guerrero de fusión',
    passive: { name: 'Super Guerrero', badge: '💠 SUPER GUERRERO', desc: 'A 50% HP: su poder sube según la vida faltante.' },
    moves: {
      physical: { name: 'Ráfaga de Puños', desc: 'Golpes veloces de fusión.' },
      special: { name: 'Rosquilla Galáctica', desc: 'Anillos de energía dorada.' },
      ultimate: { name: 'Super Fantasmas', projKind: 'superghost', desc: 'Lanza fantasmas de energía que persiguen al rival.' },
    },
  }),
  exclusiveLine({
    id: 'sasuke',
    code: 'UCHIHA',
    dex: '#9002',
    name: 'Sasuke',
    color: '#8b5cf6',
    role: 'Secreto • Ninja del rayo y el fuego',
    passive: { name: 'Sharingan', badge: '👁️ SHARINGAN', desc: 'A 50% HP: su poder sube según la vida faltante.' },
    moves: {
      physical: { name: 'Corte Chidori', desc: 'Tajo de espada cargado de rayos.' },
      special: { name: 'Bola de Fuego', type: 'fire', desc: 'Gran bola de fuego.' },
      ultimate: { name: 'Kirin', type: 'electric', color: '#7dd3fc', projKind: 'kirin', desc: 'El dios del trueno cae sobre el rival.' },
    },
  }),
  exclusiveLine({
    id: 'naruto',
    code: 'UZUMAKI',
    dex: '#9032',
    name: 'Naruto',
    color: '#fb923c',
    role: 'Secreto • Ninja del Rasengan',
    passive: { name: 'Voluntad de Fuego', badge: '🍥 VOLUNTAD', desc: 'A 50% HP: su poder sube según la vida faltante.' },
    moves: {
      physical: { name: 'Combo Uzumaki', color: '#fb923c', desc: 'Puñetazo ninja.' },
      special: { name: 'Rasengan', color: '#38bdf8', formColor: '#f97316', projKind: 'fx:naruto', formProj: 'fx:naruto_mega', desc: 'Esfera giratoria de chakra; de fuego en Modo Barion.' },
      ultimate: { name: 'Rasengan Gigante', color: '#38bdf8', formColor: '#f97316', projKind: 'fx:naruto', formProj: 'fx:naruto_mega', radius: 52, desc: 'Un Rasengan enorme.' },
    },
  }),
  exclusiveLine({
    id: 'blueeyes',
    code: 'BLUEEYES',
    dex: '#9033',
    name: 'Ojos Azules',
    color: '#93c5fd',
    role: 'Secreto • Dragón Blanco',
    passive: { name: 'Orgullo del Dragón', badge: '🐉 DRAGÓN', desc: 'A 50% HP: su poder sube según la vida faltante.' },
    moves: {
      physical: { name: 'Garra de Dragón', color: '#93c5fd', desc: 'Zarpazo a corta distancia.' },
      special: { name: 'Aliento Blanco', color: '#bae6fd', projKind: 'fx:blueeyes', formProj: 'fx:blueeyes_mega', desc: 'Una descarga de luz blanca; triple como Dragón Definitivo.' },
      ultimate: { name: 'Ráfaga Explosiva', color: '#bae6fd', projKind: 'fx:blueeyes', formProj: 'fx:blueeyes_mega', radius: 56, desc: 'La descarga de luz a máxima potencia.' },
    },
  }),
  exclusiveLine({
    id: 'toon',
    code: 'TOON',
    dex: '#9034',
    name: 'Ojos Azules Caricatura',
    color: '#7dd3fc',
    role: 'Secreto • Dragón de Dibujitos',
    passive: { name: 'Orgullo del Dragón', badge: '🐲 TOON', desc: 'A 50% HP: su poder sube según la vida faltante.' },
    moves: {
      physical: { name: 'Zarpazo Toon', color: '#7dd3fc', desc: 'Zarpazo a corta distancia.' },
      special: { name: 'Aliento de Dibujitos', color: '#bae6fd', projKind: 'fx:toon', formProj: 'fx:toon_mega', desc: 'Una descarga en espiral.' },
      ultimate: { name: 'Ráfaga Caricatura', color: '#bae6fd', projKind: 'fx:toon', formProj: 'fx:toon_mega', radius: 56, desc: 'La espiral a máxima potencia.' },
    },
  }),
  exclusiveLine({
    id: 'spiderman',
    code: 'DOOM',
    dex: '#9003',
    name: 'Spiderman',
    color: '#ef4444',
    role: 'Secreto • Trepamuros',
    passive: { name: 'Sentido Arácnido', badge: '🕷️ SENTIDO ARÁCNIDO', desc: 'A 50% HP: su poder sube según la vida faltante.' },
    moves: {
      physical: { name: 'Combo Acrobático', desc: 'Golpes y patadas veloces.' },
      special: { name: 'Bola de Telaraña', color: '#e2e8f0', projKind: 'web_shot', desc: 'Proyectil de telaraña.' },
      ultimate: { name: 'Telaraña Máxima', color: '#e2e8f0', projKind: 'webult', desc: 'Una red gigante que envuelve al rival.' },
    },
  }),
  exclusiveLine({
    id: 'doom',
    code: 'DOOM',
    dex: '#9004',
    name: 'Doctor Doom',
    color: '#22c55e',
    role: 'Secreto • Hechicero blindado',
    passive: { name: 'Armadura de Latveria', badge: '🛡️ LATVERIA', desc: 'A 50% HP: su poder sube según la vida faltante.' },
    moves: {
      physical: { name: 'Guantelete Arcano', color: '#4ade80', desc: 'Golpe cargado de magia.' },
      special: { name: 'Esfera Arcana', color: '#4ade80', projKind: 'doom_bolt', desc: 'Energía mística.' },
      ultimate: { name: 'Sentencia de Doom', color: '#4ade80', projKind: 'doomult', desc: 'Una esfera de magia y rayos verdes.' },
    },
  }),
  exclusiveLine({
    id: 'ironman',
    code: 'DOOM',
    dex: '#9005',
    name: 'Iron Man',
    color: '#f59e0b',
    role: 'Secreto • Armadura voladora',
    passive: { name: 'Reactor Arc', badge: '💠 REACTOR', desc: 'A 50% HP: su poder sube según la vida faltante.' },
    moves: {
      physical: { name: 'Puño de Choque', color: '#7dd3fc', desc: 'Golpe con onda de choque.' },
      special: { name: 'Onda de Choque', color: '#7dd3fc', projKind: 'repulsor', desc: 'Rayo celeste de la armadura.' },
      ultimate: { name: 'Unirayo', color: '#7dd3fc', projKind: 'unibeam', desc: 'Descarga total del reactor del pecho.' },
    },
  }),
  exclusiveLine({
    id: 'tungsahur',
    code: 'BRAINROT',
    dex: '#9006',
    name: 'Tung Tung Tung Sahur',
    type: 'rock',
    typeLabel: 'Roca',
    color: '#d97706',
    role: 'Secreto • Bateador nocturno',
    passive: { name: 'Hora del Sahur', badge: '🥁 SAHUR', desc: 'A 50% HP: su poder sube según la vida faltante.' },
    moves: {
      physical: { name: 'Palazo', color: '#d6b08a', desc: 'Golpe con su palo de madera.' },
      special: { name: 'Roca Bateada', color: '#a8a29e', projKind: 'bat_rock', desc: 'Lanza una roca de un batazo.' },
      ultimate: { name: 'Palazo Ígneo', color: '#f97316', projKind: 'sahur_fire', swing: true, power: 245, burn: 3, radius: 40, speed: 850, desc: 'Un palazo dispara una roca en llamas demoledora.' },
    },
  }),
  exclusiveLine({
    id: 'tralalero',
    code: 'BRAINROT',
    dex: '#9007',
    name: 'Tralalero Tralala',
    type: 'water',
    typeLabel: 'Agua',
    color: '#0ea5e9',
    role: 'Secreto • Tiburón con zapatillas',
    passive: { name: 'Zapatillas Turbo', badge: '👟 TURBO', desc: 'A 50% HP: su poder sube según la vida faltante.' },
    moves: {
      physical: { name: 'Cañonazo a Quemarropa', color: '#38bdf8', desc: 'Golpe con estallido de agua.' },
      special: { name: 'Cañón de Agua', color: '#38bdf8', projKind: 'water_cannon', desc: 'Cañonazo de agua a presión.' },
      ultimate: { name: 'Tsunami Gigante', color: '#0ea5e9', projKind: 'tsunami', wave: true, power: 205, radius: 100, speed: 560, desc: 'Una ola gigante que arrasa la arena.' },
    },
  }),
  exclusiveLine({
    id: 'viale',
    code: 'TVARGENTINA',
    dex: '#9008',
    name: 'Mauro Viale',
    color: '#38bdf8',
    role: 'Secreto • Conductor en vivo',
    passive: { name: 'Al Aire', badge: '📺 AL AIRE', desc: 'A 50% HP: su poder sube según la vida faltante.' },
    moves: {
      physical: { name: 'Cachetazo en Vivo', color: '#7dd3fc', desc: 'Golpe de palma con estela celeste.' },
      special: { name: 'Rayo de Estudio', color: '#38bdf8', projKind: 'tv_ray', desc: 'Rayo celeste disparado con las dos manos.' },
      ultimate: { name: 'Último Momento', color: '#38bdf8', projKind: 'tv_ult', radius: 46, desc: 'Un rayo gigante que interrumpe la transmisión.' },
    },
  }),
  exclusiveLine({
    id: 'samid',
    code: 'TVARGENTINA',
    dex: '#9009',
    name: 'Alberto Samid',
    color: '#dc2626',
    role: 'Secreto • El Rey de la Carne',
    passive: { name: 'Parrilla Prendida', badge: '🥩 PARRILLA', desc: 'A 50% HP: su poder sube según la vida faltante.' },
    moves: {
      physical: { name: 'Puño de Matarife', color: '#f87171', desc: 'Golpe pesado de carnicero.' },
      special: { name: 'Bife Volador', color: '#ef4444', projKind: 'steak', desc: 'Revolea un bife de costilla.' },
      ultimate: { name: 'Asado Completo', color: '#f97316', projKind: 'asado', swing: true, radius: 52, speed: 640, desc: 'Una parrillada entera a las brasas.' },
    },
  }),
  ...n3Lines,
  exclusiveLine({
    id: 'gustavo',
    code: 'MICHI',
    dex: '#9030',
    name: 'Gustavo',
    color: '#fb923c',
    role: 'Secreto • El michi naranja',
    stats: { hp: 150, atk: 180, def: 140, spa: 200, spd: 140, spe: 150 },
    body: { width: 32, height: 42, muzzleY: 25 },
    passive: { name: 'Siete Vidas', badge: '🐾 SIETE VIDAS', desc: 'A 50% HP: su poder sube según la vida faltante.' },
    moves: {
      physical: { name: 'Zarpazo Triple', color: '#fb923c', power: 62, desc: 'Tres arañazos seguidos.' },
      special: { name: 'Bola de Fuego Felina', color: '#fb923c', power: 68, projKind: 'fx:gustavo', desc: 'Una bola de fuego desde las patas.' },
      ultimate: { name: 'Gran Maullido Ígneo', color: '#fb923c', power: 260, radius: 58, projKind: 'fx:gustavo', desc: 'Una bola de fuego gigante.' },
    },
  }),
  exclusiveLine({
    id: 'sakura',
    code: 'MICHI',
    dex: '#9031',
    name: 'Sakura',
    color: '#38bdf8',
    role: 'Secreto • La michi atigrada',
    stats: { hp: 150, atk: 180, def: 140, spa: 200, spd: 140, spe: 150 },
    body: { width: 32, height: 42, muzzleY: 25 },
    passive: { name: 'Instinto Felino', badge: '🐾 INSTINTO FELINO', desc: 'A 50% HP: su poder sube según la vida faltante.' },
    moves: {
      physical: { name: 'Patada Giratoria', color: '#38bdf8', power: 62, desc: 'Patadas en remolino.' },
      special: { name: 'Esfera Felina', color: '#38bdf8', power: 68, projKind: 'fx:sakura', desc: 'Una esfera de energía celeste.' },
      ultimate: { name: 'Ciclón Sakura', color: '#38bdf8', power: 260, radius: 58, projKind: 'fx:sakura', desc: 'Una esfera gigante de pura energía.' },
    },
  }),
  exclusiveLine({
    id: 'genio',
    code: 'GENIO',
    dex: '#9010',
    name: 'Genio',
    color: '#facc15',
    role: 'Secreto • El grito que aturde',
    passive: { name: 'Garganta de Oro', badge: '📢 A LOS GRITOS', desc: 'A 50% HP: su poder sube según la vida faltante.' },
    moves: {
      physical: { name: 'Dedazo', color: '#7dd3fc', desc: 'Señala con todo el brazo.' },
      special: { name: 'Grito ¡GENIO!', color: '#facc15', projKind: 'genio_shout', desc: 'Grita la palabra y la dispara.' },
      ultimate: { name: '¡GENIOOOOO!', color: '#facc15', projKind: 'genio_ult', radius: 52, desc: 'Un grito gigante que arrasa la arena.' },
    },
  }),
  exclusiveLine({
    id: 'lucho',
    code: 'GENIO',
    dex: '#9029',
    name: 'Lucho',
    color: '#facc15',
    role: 'Secreto • Látigo, auriculares y rayos',
    passive: { name: 'Tres Deseos', badge: '🧞 DESEOS', desc: 'A 50% HP: su poder sube según la vida faltante.' },
    moves: {
      physical: { name: 'Latigazo', color: '#d6b08a', desc: 'Chasquea el látigo.' },
      special: { name: 'Rayo del Deseo', color: '#facc15', formColor: '#38bdf8', projKind: 'energy_ray', desc: 'Rayo amarillo; azul cuando es Genio.' },
      ultimate: { name: 'Rayo de la Lámpara', color: '#facc15', formColor: '#38bdf8', projKind: 'unibeam', radius: 48, desc: 'Un rayo gigante salido de la lámpara.' },
    },
  }),
];

// Líneas que pueden aparecer como rival al azar (sin legendarios)
export const POKEMON_LINES = ALL_LINES.filter((l) => !l.isLegendary && !l.isSecret);
export const LEGENDARY_LINES = ALL_LINES.filter((l) => l.isLegendary);
export const LEGENDARY_BOSSES = LEGENDARY_LINES.map((l) => l.finalForm).filter(
  (f) => Object.values(f.baseStats).reduce((a, b) => a + b, 0) >= 560
);

export const ALL_GAME_LINES = [...ALL_LINES].sort((a, b) => Number(a.basicForm.dex.slice(1)) - Number(b.basicForm.dex.slice(1)));
export const ALL_POKEMON_FORMS = ALL_GAME_LINES.flatMap((l) => l.stages);

const FORM_BY_ID = new Map(ALL_POKEMON_FORMS.map((f) => [f.id, f]));
for (const line of EXCLUSIVE_LINES) for (const st of line.stages) FORM_BY_ID.set(st.id, st);
const LINE_BY_ID = new Map();
for (const line of [...ALL_GAME_LINES, ...EXCLUSIVE_LINES]) {
  LINE_BY_ID.set(line.lineId, line);
  for (const st of line.stages) {
    LINE_BY_ID.set(st.id, line);
  }
}

export function isLegendaryOrSecret(lineOrFormId) {
  const line = LINE_BY_ID.get(lineOrFormId);
  return Boolean(line && (line.isLegendary || line.isSecret));
}

export function getPokemonById(id) {
  return FORM_BY_ID.get(id) || LINE_BY_ID.get(id)?.basicForm || ALL_POKEMON_FORMS[0];
}

export function getLineById(lineOrFormId) {
  return LINE_BY_ID.get(lineOrFormId) || POKEMON_LINES[0];
}

const POOL_BY_TIER = [0, 1, 2].map((t) => POKEMON_LINES.filter((l) => l.stages.some((s) => s.tier === t)));

// Fase de una línea que mejor empareja con ese nivel de fuerza
export function getFormForTier(lineId, tier) {
  const { stages } = getLineById(lineId);
  return stages.filter((s) => s.tier <= tier).pop() || stages[0];
}

// Rival al azar de fuerza parecida: la línea y su fase de ese nivel
export function pickRivalForm(tier, excludeLineIds = []) {
  const t = Math.max(0, Math.min(2, tier));
  const pool = POOL_BY_TIER[t].filter((l) => !excludeLineIds.includes(l.lineId));
  const line = pool[Math.floor(Math.random() * pool.length)];
  return line.stages.filter((s) => s.tier === t).pop();
}

export function getPokemonByLineAndStage(lineOrFormId, stageIndex = 0) {
  const line = getLineById(lineOrFormId);
  const clamped = Math.max(0, Math.min(line.stages.length - 1, stageIndex));
  return line.stages[clamped];
}

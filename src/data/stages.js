// Definición de los 6 Estadios Pokémon 2.5D con mecánicas de peligro por Tipo e inmunidad elemental
// + Desmoronamiento progresivo del suelo al quedar 15 segundos de ronda.

export const ARENA_WIDTH = 1280;
export const ARENA_HEIGHT = 720;
export const CRUMBLE_SEGMENTS = 10; // 10 bloques de suelo (de borde a centro al quedar 15s)

export const STAGES = [
  {
    id: 'indigo',
    name: 'Estadio Liga Índigo',
    subtitle: 'Coliseo Pokébola • Torneo Oficial',
    badge: '🏟️ LIGA OFICIAL',
    stadiumType: 'normal',
    immuneTypes: [],
    immuneLabel: 'Sin peligros externos',
    accent: '#38bdf8',
    gravityMult: 1.0,
    wallLeft: 56,
    wallRight: 1224,
    groundY: 615,
    hazardDesc: 'Golpea la Pokébola gigante para embestir al rival. Trampolines en las esquinas y plataforma central móvil.',
    objectHint: '🔴 ¡GOLPEA LA POKÉBOLA GIGANTE!',
    objects: [{ kind: 'ball', x: 640, y: 577, r: 38 }],
    jumpPads: [
      { x: 95, w: 90, force: 820 },
      { x: 1095, w: 90, force: 820 },
    ],
    platforms: [
      { x: 220, y: 465, w: 230, h: 18, passthrough: true },
      { x: 830, y: 465, w: 230, h: 18, passthrough: true },
      { x: 515, y: 330, w: 250, h: 18, passthrough: true, moveAmpX: 130, moveSpeed: 0.8, phase: 0 },
    ],
    spawn1: { x: 435, y: 550 },
    spawn2: { x: 845, y: 550 },
  },
  {
    id: 'volcano',
    name: 'Estadio Volcán Ceniza',
    subtitle: 'Volcán Activo • Magma y Géiseres',
    badge: '🔥 TIPO FUEGO',
    stadiumType: 'fire',
    immuneTypes: ['fire'],
    immuneLabel: 'Inmunes: Tipo Fuego',
    accent: '#f97316',
    gravityMult: 1.0,
    wallLeft: 56,
    wallRight: 1224,
    groundY: 615,
    lavaZones: [
      { x: 56, w: 175 },
      { x: 1049, w: 175 },
    ],
    hazardType: 'geysers',
    hazardDesc: 'Géiseres y mareas de lava: cuando suba, ¡a las plataformas! Rompe la geoda (3 golpes) para bañar en magma al rival. Fuego es inmune a los peligros.',
    objectHint: '🌋 ¡ROMPE LA GEODA DE MAGMA!',
    objects: [{ kind: 'geode', x: 640, y: 328, r: 34, hits: 3 }],
    platforms: [
      { x: 155, y: 470, w: 210, h: 18, passthrough: true },
      { x: 915, y: 470, w: 210, h: 18, passthrough: true },
      { x: 490, y: 360, w: 300, h: 18, passthrough: true },
    ],
    spawn1: { x: 440, y: 550 },
    spawn2: { x: 840, y: 550 },
  },
  {
    id: 'powerplant',
    name: 'Estadio Central Kanto',
    subtitle: 'Reactor Central • Bobinas Tesla',
    badge: '⚡ TIPO ELÉCTRICO',
    stadiumType: 'electric',
    immuneTypes: ['electric'],
    immuneLabel: 'Inmunes: Tipo Eléctrico',
    accent: '#facc15',
    gravityMult: 1.0,
    wallLeft: 56,
    wallRight: 1224,
    groundY: 615,
    conveyorSpeed: 105,
    hazardType: 'tesla',
    hazardDesc: 'Arcos Tesla y cinta que cambia de sentido. Sobrecarga el generador (3 golpes) y le cae un rayo al rival. Eléctrico es inmune a los peligros.',
    objectHint: '⚡ ¡SOBRECARGA EL GENERADOR!',
    objects: [{ kind: 'generator', x: 640, y: 573, r: 42, hits: 3 }],
    platforms: [
      { x: 200, y: 455, w: 210, h: 18, passthrough: true, moveAmpX: 75, moveSpeed: 1.5, phase: 0 },
      { x: 870, y: 455, w: 210, h: 18, passthrough: true, moveAmpX: 75, moveSpeed: 1.5, phase: Math.PI },
      { x: 525, y: 315, w: 230, h: 18, passthrough: true, moveAmpX: 95, moveSpeed: 1.1, phase: 1.2 },
    ],
    spawn1: { x: 430, y: 550 },
    spawn2: { x: 850, y: 550 },
  },
  {
    id: 'rockcanyon',
    name: 'Estadio Meseta Roca',
    subtitle: 'Cañón Rocoso • Lluvia de Peñascos',
    badge: '🪨 TIPO ROCA',
    stadiumType: 'rock',
    immuneTypes: ['rock', 'ground', 'steel'],
    immuneLabel: 'Inmunes: Roca / Tierra / Acero',
    accent: '#d97706',
    gravityMult: 1.03,
    wallLeft: 56,
    wallRight: 1224,
    groundY: 615,
    hazardType: 'rockfall',
    hazardDesc: 'Llueven peñascos y uno siempre te busca. Golpea las rocas colgantes para soltarlas sobre el rival. Roca, Tierra y Acero son inmunes a los peligros.',
    objectHint: '🪨 ¡SUELTA LAS ROCAS COLGANTES!',
    objects: [
      { kind: 'hangrock', x: 445, y: 285, r: 40 },
      { kind: 'hangrock', x: 835, y: 285, r: 40 },
    ],
    platforms: [
      { x: 180, y: 465, w: 220, h: 18, passthrough: true },
      { x: 880, y: 465, w: 220, h: 18, passthrough: true },
      { x: 505, y: 345, w: 270, h: 18, passthrough: true },
    ],
    spawn1: { x: 435, y: 550 },
    spawn2: { x: 845, y: 550 },
  },
  {
    id: 'skypillar',
    name: 'Estadio Pilar Celeste',
    subtitle: 'Jardín Celeste • Corrientes y Hojas',
    badge: '🌿 PLANTA / VOLADOR',
    stadiumType: 'flying',
    immuneTypes: ['flying', 'grass'],
    immuneLabel: 'Inmunes: Volador / Planta',
    accent: '#34d399',
    gravityMult: 0.9,
    wallLeft: 56,
    wallRight: 1224,
    groundY: 615,
    hazardType: 'wind',
    updraft: { x: 585, w: 110, force: 1450 },
    hazardDesc: 'Vendavales que arrastran y corriente ascendente central. Toca la campana sagrada para barrer al rival. Volador y Planta son inmunes a los vendavales.',
    objectHint: '🔔 ¡TOCA LA CAMPANA SAGRADA!',
    objects: [{ kind: 'bell', x: 640, y: 215, r: 36 }],
    platforms: [
      { x: 190, y: 455, w: 215, h: 18, passthrough: true, moveAmpY: 28, moveSpeed: 1.6, phase: 0 },
      { x: 875, y: 455, w: 215, h: 18, passthrough: true, moveAmpY: 28, moveSpeed: 1.6, phase: 2.1 },
      { x: 430, y: 325, w: 180, h: 18, passthrough: true, moveAmpY: 20, moveSpeed: 2.0, phase: 1.0 },
      { x: 670, y: 325, w: 180, h: 18, passthrough: true, moveAmpY: 20, moveSpeed: 2.0, phase: 3.8 },
    ],
    spawn1: { x: 435, y: 550 },
    spawn2: { x: 845, y: 550 },
  },
  {
    id: 'distortion',
    name: 'Estadio Distorsión',
    subtitle: 'Dimensión Astral • Portales y Grietas',
    badge: '🔮 PSÍQUICO / FANTASMA',
    stadiumType: 'psychic',
    immuneTypes: ['psychic', 'ghost'],
    immuneLabel: 'Inmunes: Psíquico / Fantasma',
    accent: '#d946ef',
    gravityMult: 0.94,
    wallLeft: 56,
    wallRight: 1224,
    groundY: 615,
    hasPortals: true,
    hazardType: 'rift',
    hazardDesc: 'Portales laterales y grietas que se abren donde estás. Golpea el cristal para crear un pozo que absorbe al rival. Psíquico y Fantasma son inmunes a las grietas.',
    objectHint: '🌀 ¡GOLPEA EL CRISTAL GRAVITATORIO!',
    objects: [{ kind: 'gravity', x: 640, y: 262, r: 36 }],
    platforms: [
      { x: 210, y: 470, w: 200, h: 18, passthrough: true, bouncy: true },
      { x: 870, y: 470, w: 200, h: 18, passthrough: true, bouncy: true },
      { x: 500, y: 335, w: 280, h: 18, passthrough: true },
    ],
    spawn1: { x: 440, y: 550 },
    spawn2: { x: 840, y: 550 },
  },
];

export const ITEM_TYPES = [
  {
    id: 'sitrus',
    name: 'Baya Zidra',
    color: '#facc15',
    glow: '#fef08a',
    label: '+180 HP',
  },
  {
    id: 'xattack',
    name: 'Ataque X',
    color: '#ef4444',
    glow: '#fca5a5',
    label: 'DAÑO +25%',
  },
  {
    id: 'pokeball',
    name: 'Pokébola Explosiva',
    color: '#f43f5e',
    glow: '#ffffff',
    label: '¡POKÉBOLA!',
  },
];

export function getStageById(id) {
  return STAGES.find((s) => s.id === id) || STAGES[0];
}

export function isFighterImmuneToStage(fighter, stage) {
  if (!fighter || !stage || !Array.isArray(stage.immuneTypes) || stage.immuneTypes.length === 0) {
    return false;
  }
  const t1 = fighter.data?.type;
  const t2 = fighter.data?.secondaryType;
  return stage.immuneTypes.includes(t1) || (t2 ? stage.immuneTypes.includes(t2) : false);
}

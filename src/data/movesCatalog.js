// Catálogo de Tipos Elementales, Movimientos Aprendibles por Nivel/Combates,
// Máquinas Técnicas (MT) desbloqueables jugando, Especies Delta (δ) y Transformaciones (Mega / Gigamax).

import { N3_CHARACTERS } from './n3.js';
import { SPECIES_LINES } from './species.js';
import { OFFICIAL_TRANSFORMS } from './transforms.js';

export const ELEMENT_META = {
  normal: { label: 'Normal', icon: '⚪', color: '#e7e5d8', core: '#ffffff', projKind: 'aura', sfx: 'aura' },
  fire: { label: 'Fuego', icon: '🔥', color: '#f97316', core: '#fef08a', projKind: 'fire', sfx: 'fire' },
  electric: { label: 'Eléctrico', icon: '⚡', color: '#facc15', core: '#ffffff', projKind: 'electric', sfx: 'electric' },
  water: { label: 'Agua', icon: '💧', color: '#38bdf8', core: '#e0f2fe', projKind: 'water', sfx: 'water' },
  grass: { label: 'Planta', icon: '🌿', color: '#22c55e', core: '#dcfce7', projKind: 'leaf', sfx: 'grass' },
  rock: { label: 'Roca', icon: '🪨', color: '#d97706', core: '#fde68a', projKind: 'rock', sfx: 'hitHeavy' },
  ground: { label: 'Tierra', icon: '⛰️', color: '#b45309', core: '#fcd34d', projKind: 'rock', sfx: 'hitHeavy' },
  ice: { label: 'Hielo', icon: '❄️', color: '#67e8f9', core: '#ffffff', projKind: 'ice', sfx: 'psychic' },
  fighting: { label: 'Lucha', icon: '👊', color: '#ef4444', core: '#fef3c7', projKind: 'fist', sfx: 'hitHeavy' },
  psychic: { label: 'Psíquico', icon: '🔮', color: '#d946ef', core: '#ffffff', projKind: 'psychic', sfx: 'psychic' },
  ghost: { label: 'Fantasma', icon: '👻', color: '#a855f7', core: '#f43f5e', projKind: 'ghost', sfx: 'ghost' },
  dragon: { label: 'Dragón', icon: '🐉', color: '#6366f1', core: '#38bdf8', projKind: 'dragon', sfx: 'aura' },
  steel: { label: 'Acero', icon: '⚙️', color: '#94a3b8', core: '#f8fafc', projKind: 'steel', sfx: 'slash' },
  bug: { label: 'Bicho', icon: '🪲', color: '#84cc16', core: '#ecfccb', projKind: 'steel', sfx: 'slash' },
  fairy: { label: 'Hada', icon: '✨', color: '#f472b6', core: '#ffffff', projKind: 'psychic', sfx: 'psychic' },
  flying: { label: 'Volador', icon: '🌪️', color: '#7dd3fc', core: '#ffffff', projKind: 'steel', sfx: 'slash' },
  dark: { label: 'Siniestro', icon: '🌑', color: '#64748b', core: '#c084fc', projKind: 'ghost', sfx: 'ghost' },
  poison: { label: 'Veneno', icon: '☠️', color: '#c084fc', core: '#f0abfc', projKind: 'ghost', sfx: 'ghost' },
};

export const DELTA_CANDIDATE_TYPES = [
  'electric',
  'fire',
  'water',
  'grass',
  'ice',
  'rock',
  'psychic',
  'ghost',
  'dragon',
  'steel',
  'fighting',
  'fairy',
];

// ============================================================================
// REGLAS CANÓNICAS EXACTAS POR FORMA (ID EXACTO, NUNCA POR LÍNEA PRE-EVOLUCIONADA)
// Ej.: Solo 'lucario' tiene Mega Lucario ('riolu' NO tiene Mega);
//      Solo 'charizard' tiene Mega/Gigamax ('charmander'/'charmeleon' solo Dinamax);
//      Solo 'pikachu' tiene Gigamax ('pichu'/'raichu' solo Dinamax).
// ============================================================================
export const MEGA_FORMS_BY_ID = {
  // Código N3: la forma sale de su tabla
  ...Object.fromEntries(N3_CHARACTERS.map((c) => [c.id, {
    kind: 'mega', title: c.form.title, badge: c.form.badge, banner: `¡${c.form.title.toUpperCase()}!`, spriteId: `${c.id}_mega`,
    ...(c.form.body ? { bodyScale: c.form.body } : { scale: 1.14 }),
    ...(c.form.damage ? { damageMult: c.form.damage } : {}),
  }])),
  tungsahur: { kind: 'mega', title: 'Sahur Gigante', badge: '🪵 GIGANTE', banner: '🪵 ¡SAHUR GIGANTE!', spriteId: 'tungsahur', bodyScale: 2, damageMult: 2 },
  tralalero: { kind: 'mega', title: 'Tralalero Gigante', badge: '🦈 GIGANTE', banner: '🦈 ¡TRALALERO GIGANTE!', spriteId: 'tralalero', bodyScale: 2, damageMult: 2 },
  gustavo: { kind: 'mega', title: 'Gustavo Gigante', badge: '🐱 GIGANTE', banner: '🐱 ¡GUSTAVO GIGANTE!', spriteId: 'gustavo', bodyScale: 3.33, damageMult: 2.5, defenseMult: 0.6 },
  sakura: { kind: 'mega', title: 'Sakura Gigante', badge: '🐱 GIGANTE', banner: '🐱 ¡SAKURA GIGANTE!', spriteId: 'sakura', bodyScale: 3.33, damageMult: 2.5, defenseMult: 0.6 },
  genio: { kind: 'mega', title: 'Genio Gigante', badge: '📢 GIGANTE', banner: '📢 ¡GENIOOOOO!', spriteId: 'genio_mega', bodyScale: 2 },
  lucho: { kind: 'mega', title: 'Genio Lucho', badge: '🧞 GENIO LUCHO', banner: '🧞 ¡GENIO LUCHO!', spriteId: 'lucho_mega', scale: 1.18 },
  viale: { kind: 'mega', title: 'Viale Ortodoxo', badge: '🎩 ORTODOXO', banner: '🎩 ¡VIALE SE TRANSFORMA!', spriteId: 'viale_mega', scale: 1.14 },
  samid: { kind: 'mega', title: 'El Rey de la Carne', badge: '👑 REY DE LA CARNE', banner: '👑 ¡EL REY DE LA CARNE!', spriteId: 'samid_mega', scale: 1.2 },
  gotenks: { kind: 'mega', title: 'Gotenks Poder Máximo', badge: '⚡ PODER MÁXIMO', banner: '⚡ ¡PODER MÁXIMO!', spriteId: 'gotenks', scale: 1.14 },
  spiderman: { kind: 'mega', title: 'Spiderman Simbionte', badge: '🕷️ SIMBIONTE', banner: '🕷️ ¡EL SIMBIONTE!', spriteId: 'spiderman_mega', scale: 1.14 },
  ironman: { kind: 'mega', title: 'Iron Man del Trueno', badge: '⚡ ARMADURA DEL TRUENO', banner: '⚡ ¡ARMADURA DEL TRUENO!', spriteId: 'ironman_mega', scale: 1.14 },
  doom: { kind: 'mega', title: 'Doom Supremo', badge: '🟢 PODER SUPREMO', banner: '🟢 ¡PODER SUPREMO DE DOOM!', spriteId: 'doom', scale: 1.14 },
  naruto: { kind: 'mega', title: 'Naruto Modo Barion', badge: '🔥 BARION', banner: '🔥 ¡MODO BARION!', spriteId: 'naruto_mega', scale: 1.18 },
  sasuke: { kind: 'mega', title: 'Sasuke Susanoo', badge: '🟣 SUSANOO', banner: '🟣 ¡SUSANOO COMPLETO!', spriteId: 'sasuke_mega', scale: 1.2 },
  blueeyes: { kind: 'mega', title: 'Dragón Definitivo', badge: '🐉 DEFINITIVO', banner: '🐉 ¡DRAGÓN DEFINITIVO!', spriteId: 'blueeyes_mega', scale: 1.18 },
  toon: { kind: 'mega', title: 'Definitivo Caricatura', badge: '🐲 TRES CABEZAS', banner: '🐲 ¡TRES CABEZAS!', spriteId: 'toon_mega', scale: 1.18 },
  venusaur: { kind: 'mega', title: 'Mega Venusaur', badge: '🧬 MEGA', spriteId: 'venusaur_mega', pokeApiId: 10033, scale: 1.14 },
  charizard: { kind: 'mega', title: 'Mega Charizard X', badge: '🧬 MEGA', spriteId: 'charizard_mega', pokeApiId: 10034, scale: 1.14 },
  blastoise: { kind: 'mega', title: 'Mega Blastoise', badge: '🧬 MEGA', spriteId: 'blastoise_mega', pokeApiId: 10036, scale: 1.14 },
  alakazam: { kind: 'mega', title: 'Mega Alakazam', badge: '🧬 MEGA', spriteId: 'alakazam_mega', pokeApiId: 10037, scale: 1.14 },
  gengar: { kind: 'mega', title: 'Mega Gengar', badge: '🧬 MEGA', spriteId: 'gengar_mega', pokeApiId: 10038, scale: 1.14 },
  mewtwo: { kind: 'mega', title: 'Mega Mewtwo Y', badge: '🧬 MEGA', spriteId: 'mewtwo_mega', pokeApiId: 10044, scale: 1.14 },
  scizor: { kind: 'mega', title: 'Mega Scizor', badge: '🧬 MEGA', spriteId: 'scizor_mega', pokeApiId: 10046, scale: 1.14 },
  sceptile: { kind: 'mega', title: 'Mega Sceptile', badge: '🧬 MEGA', spriteId: 'sceptile_mega', pokeApiId: 10065, scale: 1.14 },
  blaziken: { kind: 'mega', title: 'Mega Blaziken', badge: '🧬 MEGA', spriteId: 'blaziken_mega', pokeApiId: 10050, scale: 1.14 },
  gardevoir: { kind: 'mega', title: 'Mega Gardevoir', badge: '🧬 MEGA', spriteId: 'gardevoir_mega', pokeApiId: 10051, scale: 1.14 },
  metagross: { kind: 'mega', title: 'Mega Metagross', badge: '🧬 MEGA', spriteId: 'metagross_mega', pokeApiId: 10076, scale: 1.14 },
  rayquaza: { kind: 'mega', title: 'Mega Rayquaza', badge: '🧬 MEGA', spriteId: 'rayquaza_mega', pokeApiId: 10079, scale: 1.14 },
  garchomp: { kind: 'mega', title: 'Mega Garchomp', badge: '🧬 MEGA', spriteId: 'garchomp_mega', pokeApiId: 10058, scale: 1.14 },
  lucario: { kind: 'mega', title: 'Mega Lucario', badge: '🧬 MEGA', spriteId: 'lucario_mega', pokeApiId: 10059, scale: 1.14 },
  greninja: { kind: 'mega', title: 'Greninja Ash', badge: '🌊 VÍNCULO', spriteId: 'greninja_ash', pokeApiId: 10117, scale: 1.14 },
  swampert: { kind: 'mega', title: 'Mega Swampert', badge: '🧬 MEGA', spriteId: 'swampert_mega', pokeApiId: 10064, scale: 1.14 },
  tyranitar: { kind: 'mega', title: 'Mega Tyranitar', badge: '🧬 MEGA', spriteId: 'tyranitar_mega', pokeApiId: 10049, scale: 1.14 },
  salamence: { kind: 'mega', title: 'Mega Salamence', badge: '🧬 MEGA', spriteId: 'salamence_mega', pokeApiId: 10089, scale: 1.14 },
  gyarados: { kind: 'mega', title: 'Mega Gyarados', badge: '🧬 MEGA', spriteId: 'gyarados_mega', pokeApiId: 10041, scale: 1.14 },
  ampharos: { kind: 'mega', title: 'Mega Ampharos', badge: '🧬 MEGA', spriteId: 'ampharos_mega', pokeApiId: 10045, scale: 1.14 },
  aggron: { kind: 'mega', title: 'Mega Aggron', badge: '🧬 MEGA', spriteId: 'aggron_mega', pokeApiId: 10053, scale: 1.14 },
};

export const PRIMAL_FORMS_BY_ID = {
  kyogre: { kind: 'primal', title: 'Kyogre Primigenio', badge: '🌊 PRIMIGENIO', spriteId: 'kyogre_primal', pokeApiId: 10077, scale: 1.14 },
  groudon: { kind: 'primal', title: 'Groudon Primigenio', badge: '🌋 PRIMIGENIO', spriteId: 'groudon_primal', pokeApiId: 10078, scale: 1.14 },
};

export const GIGAMAX_FORMS_BY_ID = {
  pikachu: { kind: 'gigamax', title: 'Pikachu Gigamax', badge: '🌩️ GIGAMAX', spriteId: 'pikachu_gmax', pokeApiId: 10199, scale: 1.26 },
  charizard: { kind: 'gigamax', title: 'Charizard Gigamax', badge: '🌩️ GIGAMAX', spriteId: 'charizard_gmax', pokeApiId: 10196, scale: 1.26 },
  venusaur: { kind: 'gigamax', title: 'Venusaur Gigamax', badge: '🌩️ GIGAMAX', spriteId: 'venusaur_gmax', pokeApiId: 10195, scale: 1.26 },
  blastoise: { kind: 'gigamax', title: 'Blastoise Gigamax', badge: '🌩️ GIGAMAX', spriteId: 'blastoise_gmax', pokeApiId: 10197, scale: 1.26 },
  machamp: { kind: 'gigamax', title: 'Machamp Gigamax', badge: '🌩️ GIGAMAX', spriteId: 'machamp_gmax', pokeApiId: 10201, scale: 1.26 },
  gengar: { kind: 'gigamax', title: 'Gengar Gigamax', badge: '🌩️ GIGAMAX', spriteId: 'gengar_gmax', pokeApiId: 10202, scale: 1.26 },
};

// El resto de las Mega, Primigenias y Gigamax oficiales salen de transforms.js; las de arriba están ajustadas a mano.
// Greninja usa su Mega oficial en lugar de la forma Ash.
delete MEGA_FORMS_BY_ID.greninja;
for (const [formId, kind, spriteId, pokeApiId, title] of OFFICIAL_TRANSFORMS) {
  const table = kind === 'gigamax' ? GIGAMAX_FORMS_BY_ID : kind === 'primal' ? PRIMAL_FORMS_BY_ID : MEGA_FORMS_BY_ID;
  if (table[formId]) continue;
  const badge = kind === 'gigamax' ? '🌩️ GIGAMAX' : kind === 'primal' ? '🌊 PRIMIGENIO' : '🧬 MEGA';
  table[formId] = { kind, title, badge, spriteId, pokeApiId, scale: kind === 'gigamax' ? 1.26 : 1.14 };
}

// Solo se usan las Gigamax con dibujo animado propio; las demás pelean como Dinamax. Para sumar una, anotarla acá.
const ANIMATED_GIGAMAX = new Set([]);
for (const [formId, spec] of Object.entries(GIGAMAX_FORMS_BY_ID)) {
  if (!ANIMATED_GIGAMAX.has(spec.spriteId)) delete GIGAMAX_FORMS_BY_ID[formId];
}

// Sets exportados por ID exacto de forma (no por línea) para compatibilidad limpia
export const MEGA_CAPABLE_LINES = new Set([
  ...Object.keys(MEGA_FORMS_BY_ID),
  ...Object.keys(PRIMAL_FORMS_BY_ID),
]);

export const GIGAMAX_CAPABLE_LINES = new Set(Object.keys(GIGAMAX_FORMS_BY_ID));

// Los dibujos de muchas formas llenan todo su cuadro y los normales ocupan un tercio: sin este ajuste
// Mega Scizor se veía 3 veces más alto que Scizor. Llevan cada forma al tamaño de su Pokémon base
// (raíz del cociente entre las áreas visibles de ambos); el aumento real es el `scale` de arriba.
const SPRITE_FIT = {
  charizard_mega: 0.95, alakazam_mega: 0.84, gengar_mega: 0.83,
  mewtwo_mega: 0.91, sceptile_mega: 0.82, gardevoir_mega: 0.92,
  lucario_mega: 1.1, 
  gyarados_mega: 0.8, 
  kyogre_primal: 1, groudon_primal: 0.98, 
  
};

export function getSpriteFit(atlasKey) {
  return SPRITE_FIT[(atlasKey || '').replace(/_shiny$/, '')] || 1;
}

// Datos de la forma alternativa (Mega / Primigenia / Gigamax) a partir de su sprite
export function getFormSpecBySpriteId(spriteId) {
  for (const table of [MEGA_FORMS_BY_ID, PRIMAL_FORMS_BY_ID, GIGAMAX_FORMS_BY_ID]) {
    for (const spec of Object.values(table)) {
      if (spec.spriteId === spriteId) return spec;
    }
  }
  return null;
}

export function resolveTransformationForForm(pokeData, combatSettings = {}) {
  if (!pokeData) return null;
  const formId = pokeData.id;
  const allowMega = combatSettings.enableMega !== false;
  const allowDyna = combatSettings.enableDynamax !== false;
  const pref = combatSettings.transformPref || 'auto';

  const megaSpec = allowMega ? MEGA_FORMS_BY_ID[formId] || PRIMAL_FORMS_BY_ID[formId] || null : null;
  const gigaSpec = allowDyna ? GIGAMAX_FORMS_BY_ID[formId] || null : null;
  const dynaSpec = allowDyna && !pokeData.exclusive
    ? {
        kind: 'dynamax',
        title: `${pokeData.name} Dinamax`,
        badge: '🌩️ DINAMAX',
        spriteId: formId,
        pokeApiId: null,
        scale: 1.26,
      }
    : null;

  if (pref === 'gigamax') {
    // El Dinamax genérico nunca le gana a una Mega propia: solo un Gigamax real tiene prioridad
    return gigaSpec || megaSpec || dynaSpec;
  }
  if (pref === 'mega') {
    if (megaSpec) return megaSpec;
    if (gigaSpec) return gigaSpec;
    if (dynaSpec) return dynaSpec;
    return null;
  }
  // Auto: Mega / Primigenio (si esta forma exacta la posee) -> Gigamax (si esta forma exacta la posee) -> Dinamax
  if (megaSpec) return megaSpec;
  if (gigaSpec) return gigaSpec;
  if (dynaSpec) return dynaSpec;
  return null;
}

// ============================================================================
// HABILIDAD CARACTERÍSTICA DE CADA POKÉMON (BOTÓN DEDICADO • COOLDOWN 30 SEG)
// ============================================================================
export const SIGNATURE_COOLDOWN_SECONDS = 30.0;

export const SIGNATURE_SKILLS_BY_LINE = {
  spiderman: { name: 'Red Paralizante', icon: '🕸️', type: 'normal', behavior: 'web_shot', power: 66, desc: 'Dispara una red que inmoviliza al rival por 1.75s.' },
  doom: { name: 'Rayo de Latveria', icon: '🟢', type: 'normal', behavior: 'doom_bolt', power: 90, desc: 'Un rayo de magia verde que cruza la arena.' },
  ironman: { name: 'Repulsor', icon: '💠', type: 'normal', behavior: 'repulsor', power: 88, desc: 'Disparo veloz de los propulsores de la mano.' },
  tungsahur: { name: 'Lluvia de Rocas', icon: '🪨', type: 'rock', behavior: 'rock_volley', power: 42, desc: 'Batea tres rocas que aturden al rival.' },
  viale: { name: 'Primicia Triple', icon: '📺', type: 'normal', behavior: 'tv_volley', power: 44, desc: 'Tres rayos celestes en abanico.' },
  gustavo: { name: 'Lluvia de Fuego', icon: '🔥', type: 'normal', behavior: 'gustavo_volley', power: 70, desc: 'Tres bolas de fuego en abanico.' },
  sakura: { name: 'Tormenta Felina', icon: '🌀', type: 'normal', behavior: 'sakura_volley', power: 70, desc: 'Tres esferas en abanico.' },
  genio: { name: 'Genio en Cadena', icon: '📢', type: 'normal', behavior: 'genio_volley', power: 44, desc: 'Tres gritos en abanico.' },
  lucho: { name: 'Tres Deseos', icon: '🧞', type: 'normal', behavior: 'lucho_volley', power: 44, desc: 'Tres rayos en abanico.' },
  samid: { name: 'Lluvia de Bifes', icon: '🥩', type: 'normal', behavior: 'meat_volley', power: 44, desc: 'Tres cortes de carne en abanico.' },
  tralalero: { name: 'Triple Cañonazo', icon: '💦', type: 'water', behavior: 'water_volley', power: 44, desc: 'Tres cañonazos de agua en abanico.' },
  gotenks: { name: 'Rayo de Energía', icon: '⚡', type: 'normal', behavior: 'energy_ray', power: 92, desc: 'Un rayo de energía que cruza la arena.' },
  naruto: { name: 'Clones de Sombra', icon: '🍥', type: 'normal', behavior: 'naruto_volley', power: 44, desc: 'Tres Rasengan en abanico.' },
  blueeyes: { name: 'Triple Ráfaga', icon: '🐉', type: 'normal', behavior: 'blueeyes_volley', power: 44, desc: 'Tres descargas blancas en abanico.' },
  toon: { name: 'Triple Espiral', icon: '🐲', type: 'normal', behavior: 'toon_volley', power: 44, desc: 'Tres espirales en abanico.' },
  sasuke: { name: 'Amaterasu', icon: '🖤', type: 'fire', behavior: 'amaterasu', power: 66, desc: 'Llamas negras que siguen quemando al rival durante 10 segundos.' },
  alakazam: {
    name: 'Teletransporte Psíquico',
    icon: '🔮',
    type: 'psychic',
    behavior: 'teleport_strike',
    power: 76,
    desc: 'Se teletransporta al instante detrás del rival y le descarga un golpe psíquico.',
  },
  venusaur: {
    name: 'Enredaderas Paralizantes',
    icon: '🌿',
    type: 'grass',
    behavior: 'vine_snare',
    power: 68,
    paralyze: 1.75,
    paralyzeStyle: 'vines',
    desc: 'Lanza cepas espinosas a distancia que atrapan y paralizan al rival por 1.75s.',
  },
  lucario: {
    name: 'Puño Bala',
    icon: '⚙️',
    type: 'steel',
    behavior: 'bullet_punch',
    power: 80,
    desc: 'Se lanza como un relámpago metálico-aural conectando un Puño Bala instantáneo.',
  },
  pikachu: {
    name: 'Onda Trueno Voltio',
    icon: '⚡',
    type: 'electric',
    behavior: 'thunder_cage',
    power: 66,
    paralyze: 1.45,
    paralyzeStyle: 'electric',
    desc: 'Dispara una red eléctrica de alto voltaje que electrocuta y paraliza al rival.',
  },
  charizard: {
    name: 'Torbellino Ígneo',
    icon: '🔥',
    type: 'fire',
    behavior: 'flame_charge',
    power: 82,
    burn: 3.5,
    desc: 'Embiste envuelto en un espiral de fuego abrasador que rompe postura y quema.',
  },
  blastoise: {
    name: 'Acua Jet Blindado',
    icon: '💧',
    type: 'water',
    behavior: 'aqua_jet',
    power: 78,
    desc: 'Gira dentro de su caparazón propulsado por agua con invulnerabilidad y gran empuje.',
  },
  machamp: {
    name: 'Tiro Vital Sísmico',
    icon: '👊',
    type: 'fighting',
    behavior: 'seismic_slam',
    power: 88,
    desc: 'Impacto marcial con hiper-armadura que destroza escudos y lanza al rival al aire.',
  },
  gengar: {
    name: 'Sombra Vil Hipnótica',
    icon: '👻',
    type: 'ghost',
    behavior: 'shadow_sneak',
    power: 70,
    paralyze: 1.4,
    paralyzeStyle: 'ghost',
    drain: 48,
    desc: 'Viaja por las sombras bajo el rival, lo paraliza de terror y le absorbe vida.',
  },
  dragonite: {
    name: 'Velocidad Extrema',
    icon: '🐉',
    type: 'dragon',
    behavior: 'extreme_speed',
    power: 84,
    desc: 'Vuelo supersónico que cruza la arena en un parpadeo con onda de choque dracónica.',
  },
  scizor: {
    name: 'Danza Guadaña X',
    icon: '✂️',
    type: 'steel',
    behavior: 'x_dash_buff',
    power: 78,
    atkBuff: 5.5,
    desc: 'Atraviesa al rival con un corte cruzado sónico y aumenta +25% su ataque por 5.5s.',
  },
  sceptile: {
    name: 'Drenadoras Selváticas',
    icon: '🍃',
    type: 'grass',
    behavior: 'leech_seed',
    power: 70,
    slow: 2.6,
    drain: 58,
    desc: 'Dispara semillas de cepas que ralentizan al rival y curan vida a tu Pokémon.',
  },
  blaziken: {
    name: 'Patada Salto Alta',
    icon: '🦵',
    type: 'fighting',
    behavior: 'blaze_dive',
    power: 86,
    burn: 2.5,
    desc: 'Salto acrobático en llamas seguido de una patada diagonal explosiva rompe-defensas.',
  },
  gardevoir: {
    name: 'Prisión Astral',
    icon: '✨',
    type: 'fairy',
    behavior: 'astral_bind',
    power: 68,
    paralyze: 1.55,
    paralyzeStyle: 'psychic',
    desc: 'Retrocede con elegancia encerrando al rival en un cristal feérico paralizante.',
  },
  metagross: {
    name: 'Atracción Meteórica',
    icon: '🧲',
    type: 'steel',
    behavior: 'magnet_meteor',
    power: 84,
    desc: 'Pulso magnético que atrae al rival hacia sí y lo aplasta con un Puño Meteoro.',
  },
  garchomp: {
    name: 'Emboscada Excavar',
    icon: '⛰️',
    type: 'ground',
    behavior: 'dig_ambush',
    power: 82,
    desc: 'Se hunde bajo tierra (invulnerable) y emerge bajo los pies del rival con rocas.',
  },
  greninja: {
    name: 'Sustituto Ninja',
    icon: '🥷',
    type: 'water',
    behavior: 'ninja_ambush',
    power: 78,
    desc: 'Desaparece en una cortina de espuma y golpea críticamente por la espalda.',
  },
  mewtwo: {
    name: 'Bloqueo Telequinético',
    icon: '🔮',
    type: 'psychic',
    behavior: 'astral_bind',
    power: 82,
    paralyze: 1.65,
    paralyzeStyle: 'psychic',
    desc: 'Inmoviliza la mente del rival en el aire y detona energía psíquica pura.',
  },
  lugia: {
    name: 'Ciclón Plateado',
    icon: '🌪️',
    type: 'flying',
    behavior: 'extreme_speed',
    power: 84,
    desc: 'Barrido ciclónico ancestral de punta a punta con escudo de viento.',
  },
  kyogre: {
    name: 'Marejada Primordial',
    icon: '🌊',
    type: 'water',
    behavior: 'aqua_jet',
    power: 86,
    desc: 'Embiste envuelto en un tsunami acorazado que arrasa toda la arena.',
  },
  groudon: {
    name: 'Fisura Volcánica',
    icon: '🌋',
    type: 'ground',
    behavior: 'seismic_slam',
    power: 90,
    burn: 2.5,
    desc: 'Quebranta el suelo con magma hirviente rompiendo cualquier bloqueo.',
  },
  rayquaza: {
    name: 'Impulso Celeste',
    icon: '🐉',
    type: 'dragon',
    behavior: 'extreme_speed',
    power: 88,
    desc: 'Atraviesa el estadio como un meteoro esmeralda a velocidad extrema.',
  },
  rotom: {
    name: 'Cortocircuito Plasma',
    icon: '⚡',
    type: 'electric',
    behavior: 'thunder_cage',
    power: 74,
    paralyze: 1.55,
    paralyzeStyle: 'electric',
    desc: 'Descarga electromagnética fantasma que paraliza al instante al oponente.',
  },
  typhlosion: {
    name: 'Anillo Volcánico',
    icon: '🌋',
    type: 'fire',
    behavior: 'flame_charge',
    power: 84,
    burn: 3.2,
    desc: 'Embiste como una bola de lava incandescente provocando quemadura severa.',
  },
  feraligatr: {
    name: 'Acua Fauces',
    icon: '🦷',
    type: 'water',
    behavior: 'aqua_jet',
    power: 84,
    desc: 'Se lanza propulsado por agua con mandíbulas abiertas rompiendo postura.',
  },
  swampert: {
    name: 'Impacto Marea Sísmica',
    icon: '🌊',
    type: 'ground',
    behavior: 'seismic_slam',
    power: 88,
    desc: 'Puñetazo sísmico que quiebra el suelo y destroza cualquier escudo.',
  },
  torterra: {
    name: 'Raíces Continentales',
    icon: '🌳',
    type: 'grass',
    behavior: 'vine_snare',
    power: 74,
    paralyze: 1.75,
    paralyzeStyle: 'vines',
    desc: 'Emerge raíces gigantes bajo el rival inmovilizándolo por completo.',
  },
  infernape: {
    name: 'Ultrapuño Solar',
    icon: '🔥',
    type: 'fighting',
    behavior: 'blaze_dive',
    power: 86,
    burn: 2.5,
    desc: 'Salto marcial en llamas que rompe bloqueos con impacto explosivo.',
  },
  empoleon: {
    name: 'Tridente Jet Imperial',
    icon: '👑',
    type: 'steel',
    behavior: 'aqua_jet',
    power: 82,
    desc: 'Deslizamiento polar blindado con alas de acero y fuerte retroceso.',
  },
  tyranitar: {
    name: 'Derrumbe Tirano',
    icon: '🪨',
    type: 'rock',
    behavior: 'seismic_slam',
    power: 90,
    desc: 'Pisotón tectónico con hiper-armadura que pulveriza escudos.',
  },
  salamence: {
    name: 'Vuelo Dracónico',
    icon: '🐉',
    type: 'dragon',
    behavior: 'extreme_speed',
    power: 86,
    desc: 'Rasante aéreo supersónico con alas carmesí de altísimo impacto.',
  },
  gyarados: {
    name: 'Torrente Leviatán',
    icon: '🌊',
    type: 'water',
    behavior: 'aqua_jet',
    power: 86,
    desc: 'Carga furiosa envuelta en un ciclón marino invulnerable.',
  },
  arcanine: {
    name: 'Velocidad Extrema Ígnea',
    icon: '🔥',
    type: 'fire',
    behavior: 'extreme_speed',
    power: 85,
    burn: 2.0,
    desc: 'Cruza la arena en un destello ardiente golpeando antes de que reaccionen.',
  },
  nidoking: {
    name: 'Taladradora Real',
    icon: '☠️',
    type: 'ground',
    behavior: 'bullet_punch',
    power: 84,
    desc: 'Carga perforante con su cuerno tóxico a gran velocidad.',
  },
  golem: {
    name: 'Rodillo Megatón',
    icon: '🪨',
    type: 'rock',
    behavior: 'seismic_slam',
    power: 88,
    desc: 'Impacto sísmico de roca maciza que lanza al rival por los aires.',
  },
  crobat: {
    name: 'Emboscada Vampírica',
    icon: '🦇',
    type: 'poison',
    behavior: 'ninja_ambush',
    power: 76,
    drain: 52,
    desc: 'Aparece tras el rival a velocidad sónica y le drena salud.',
  },
  ampharos: {
    name: 'Destello Faro',
    icon: '⚡',
    type: 'electric',
    behavior: 'thunder_cage',
    power: 74,
    paralyze: 1.6,
    paralyzeStyle: 'electric',
    desc: 'Pulso electromagnético cegador que paraliza al rival a distancia.',
  },
  aggron: {
    name: 'Choque Pesado',
    icon: '⚙️',
    type: 'steel',
    behavior: 'magnet_meteor',
    power: 88,
    desc: 'Atracción magnética seguida de un testarazo de acero rompe-escudos.',
  },
  flygon: {
    name: 'Emboscada del Desierto',
    icon: '🌪️',
    type: 'ground',
    behavior: 'dig_ambush',
    power: 82,
    desc: 'Se sumerge en la arena y emerge con furia dracónica bajo el rival.',
  },
  luxray: {
    name: 'Colmillo Relámpago',
    icon: '⚡',
    type: 'electric',
    behavior: 'bullet_punch',
    power: 82,
    desc: 'Salto eléctrico instantáneo que descarga alto voltaje.',
  },
  weavile: {
    name: 'Paso Sombra Glacial',
    icon: '❄️',
    type: 'ice',
    behavior: 'ninja_ambush',
    power: 80,
    desc: 'Se desliza sobre hielo detrás del rival conectando un corte crítico.',
  },
  zoroark: {
    name: 'Ilusión Sombría',
    icon: '🌑',
    type: 'dark',
    behavior: 'teleport_strike',
    power: 82,
    desc: 'Engaña los sentidos apareciendo detrás del oponente con garras carmesí.',
  },
  chandelure: {
    name: 'Fuego Fatuo Astral',
    icon: '🕯️',
    type: 'ghost',
    behavior: 'astral_bind',
    power: 74,
    paralyze: 1.5,
    paralyzeStyle: 'ghost',
    desc: 'Llama espiritual que inmoviliza el alma del enemigo.',
  },
  aegislash: {
    name: 'Estocada Escudo Real',
    icon: '⚔️',
    type: 'steel',
    behavior: 'x_dash_buff',
    power: 82,
    atkBuff: 5.5,
    desc: 'Corte imperial que atraviesa al rival y potencia +25% su filo.',
  },
  decidueye: {
    name: 'Flecha Puntada Sombría',
    icon: '🏹',
    type: 'ghost',
    behavior: 'astral_bind',
    power: 76,
    paralyze: 1.6,
    paralyzeStyle: 'ghost',
    desc: 'Clava la sombra del rival al suelo con una flecha espectral paralizante.',
  },
  hooh: {
    name: 'Vuelo Sagrado Fénix',
    icon: '🔥',
    type: 'fire',
    behavior: 'flame_charge',
    power: 88,
    burn: 3.5,
    desc: 'Barrido celestial en llamas sagradas que incinera la arena.',
  },
  dialga: {
    name: 'Pulso Cronos',
    icon: '💎',
    type: 'steel',
    behavior: 'astral_bind',
    power: 86,
    paralyze: 1.7,
    paralyzeStyle: 'psychic',
    desc: 'Congela el tiempo alrededor del rival paralizándolo en seco.',
  },
  giratina: {
    name: 'Brecha Antimateria',
    icon: '👻',
    type: 'ghost',
    behavior: 'shadow_sneak',
    power: 88,
    paralyze: 1.45,
    paralyzeStyle: 'ghost',
    drain: 55,
    desc: 'Cruza el Mundo Distorsión y emerge tras el rival drenando su vida.',
  },
  darkrai: {
    name: 'Prisión Brecha Negra',
    icon: '🌑',
    type: 'dark',
    behavior: 'astral_bind',
    power: 82,
    paralyze: 1.75,
    paralyzeStyle: 'ghost',
    desc: 'Sume al rival en una pesadilla paralizante de oscuridad pura.',
  },
};

export function getSignatureSkillForPokemon(pokeData) {
  if (!pokeData) return SIGNATURE_SKILLS_BY_LINE.pikachu;
  const lineId = pokeData.lineId || pokeData.id;
  const n3 = N3_CHARACTERS.find((c) => c.id === lineId);
  if (n3) return { name: `${n3.specialName} x3`, icon: '✳️', type: 'normal', behavior: 'fx_volley', power: 44, desc: 'Tres disparos en abanico.' };
  return SIGNATURE_SKILLS_BY_LINE[lineId] || SIGNATURE_BY_TYPE[pokeData.naturalType || pokeData.type] || SIGNATURE_BY_TYPE.normal;
}

// Habilidad de los Pokémon sin una propia, según su tipo
const skill = (type, name, behavior, power, desc, extra = {}) => ({ name, icon: ELEMENT_META[type].icon, type, behavior, power, desc, ...extra });
const SIGNATURE_BY_TYPE = {
  normal: skill('normal', 'Velocidad Extrema', 'extreme_speed', 80, 'Cruza la arena en un parpadeo y embiste al rival.'),
  fire: skill('fire', 'Giro Fuego', 'flame_charge', 80, 'Embiste envuelto en llamas y deja al rival quemándose.', { burn: 2.8 }),
  water: skill('water', 'Acua Jet', 'aqua_jet', 80, 'Embiste propulsado por un chorro de agua.'),
  grass: skill('grass', 'Hierba Lazo', 'vine_snare', 68, 'Lanza lianas que atrapan y paralizan al rival.', { paralyze: 1.5, paralyzeStyle: 'vines' }),
  electric: skill('electric', 'Onda Trueno', 'thunder_cage', 68, 'Red eléctrica que paraliza al rival.', { paralyze: 1.45, paralyzeStyle: 'electric' }),
  ice: skill('ice', 'Frío Polar', 'astral_bind', 70, 'Congela al rival en el lugar por un momento.', { paralyze: 1.5, paralyzeStyle: 'psychic' }),
  fighting: skill('fighting', 'Sumisión Sísmica', 'seismic_slam', 84, 'Golpe demoledor contra el suelo.'),
  poison: skill('poison', 'Emboscada Tóxica', 'ninja_ambush', 76, 'Desaparece y reaparece golpeando por la espalda.'),
  ground: skill('ground', 'Excavar', 'dig_ambush', 80, 'Se mete bajo tierra y emerge debajo del rival.'),
  flying: skill('flying', 'Golpe Aéreo', 'extreme_speed', 78, 'Embestida veloz que corta el aire.'),
  psychic: skill('psychic', 'Teletransporte', 'teleport_strike', 76, 'Aparece detrás del rival y descarga un golpe psíquico.'),
  bug: skill('bug', 'Tijera X', 'x_dash_buff', 76, 'Corte cruzado veloz que además aumenta su poder.'),
  rock: skill('rock', 'Avalancha', 'seismic_slam', 84, 'Hace temblar la arena con un derrumbe.'),
  ghost: skill('ghost', 'Sombra Vil', 'shadow_sneak', 72, 'Ataca desde la sombra del rival y lo aturde.', { paralyze: 1.3, paralyzeStyle: 'ghost' }),
  dragon: skill('dragon', 'Carga Dragón', 'extreme_speed', 84, 'Embestida dracónica a toda velocidad.'),
  dark: skill('dark', 'Golpe Bajo', 'ninja_ambush', 78, 'Se esfuma en la oscuridad y golpea por sorpresa.'),
  steel: skill('steel', 'Puño Bala', 'bullet_punch', 80, 'Golpe metálico instantáneo.'),
  fairy: skill('fairy', 'Beso Drenaje', 'astral_bind', 68, 'Encanta al rival y lo deja inmóvil un momento.', { paralyze: 1.4, paralyzeStyle: 'psychic' }),
};

// Skins / Versiones cromáticas alternativas desbloqueables en la Tienda con Monedas Arcade
export const ALT_SKINS_CATALOG = [
  {
    id: 'shadow',
    name: 'Sombra Oscura',
    icon: '🌑',
    price: 140,
    filter: 'hue-rotate(245deg) saturate(1.65) brightness(0.84) contrast(1.18)',
    auraColor: '#7e22ce',
    desc: 'Versión oscura corrupta al estilo Pokémon Oscuro.',
  },
  {
    id: 'crystal',
    name: 'Cristal Astral',
    icon: '💎',
    price: 140,
    filter: 'hue-rotate(155deg) saturate(1.45) brightness(1.12) contrast(1.08)',
    auraColor: '#38bdf8',
    desc: 'Cuerpo cristalino reluciente con destellos diamante.',
  },
  {
    id: 'champion',
    name: 'Áurea Campeón',
    icon: '👑',
    price: 160,
    filter: 'sepia(0.55) hue-rotate(-12deg) saturate(2.1) brightness(1.08)',
    auraColor: '#facc15',
    desc: 'Edición dorada de Campeón de la Liga Arcade.',
  },
];

export function getAltSkinMeta(skinId) {
  if (!skinId || skinId === 'none') return null;
  return ALT_SKINS_CATALOG.find((s) => s.id === skinId) || null;
}

// Paletas cromáticas reales para que las Especies Delta (δ) cambien visiblemente el sprite del Pokémon
export const DELTA_SPRITE_FILTERS = {
  electric: 'sepia(0.82) hue-rotate(12deg) saturate(2.45) brightness(1.1)',
  water: 'sepia(0.75) hue-rotate(165deg) saturate(2.35) brightness(1.04)',
  grass: 'sepia(0.78) hue-rotate(72deg) saturate(2.25) brightness(1.02)',
  fire: 'sepia(0.82) hue-rotate(-24deg) saturate(2.5) brightness(1.04)',
  ice: 'sepia(0.72) hue-rotate(148deg) saturate(1.95) brightness(1.18)',
  psychic: 'sepia(0.75) hue-rotate(248deg) saturate(2.3) brightness(1.04)',
  ghost: 'sepia(0.78) hue-rotate(228deg) saturate(2.15) brightness(0.92) contrast(1.1)',
  dragon: 'sepia(0.72) hue-rotate(196deg) saturate(2.25) brightness(1.02)',
  steel: 'saturate(0.28) brightness(1.14) contrast(1.15)',
  rock: 'sepia(0.85) hue-rotate(-8deg) saturate(1.55) brightness(0.96)',
  fighting: 'sepia(0.78) hue-rotate(-32deg) saturate(2.2) contrast(1.08)',
  fairy: 'sepia(0.72) hue-rotate(282deg) saturate(2.15) brightness(1.12)',
};

// Si dos rivales comparten línea evolutiva nunca se ven igual. Los jugadores conservan su skin y
// cambia la del otro. Sin azar, para que en online todos lleguen al mismo resultado.
export function assignDistinctSkins(entries) {
  const lineOf = (f) => f.data.lineId || f.data.id;
  const lookOf = (f) => [Boolean(f.isShiny), f.altSkin || '', f.data.isDelta ? f.data.type : ''].join('|');
  const done = [];
  for (const { fighter } of [...entries].sort((a, b) => Number(a.cpu) - Number(b.cpu))) {
    if (fighter.data.exclusive) continue; // los personajes de código no tienen Shiny ni aspectos
    const taken = new Set(done.filter((o) => o.team !== fighter.team && lineOf(o) === lineOf(fighter)).map(lookOf));
    const shiny = Boolean(fighter.isShiny);
    const options = [
      [shiny, fighter.altSkin],
      [!shiny, fighter.altSkin],
      ...ALT_SKINS_CATALOG.map((s) => [shiny, s.id]),
    ];
    for (const [isShiny, altSkin] of options) {
      fighter.isShiny = isShiny;
      fighter.altSkin = altSkin || null;
      if (!taken.has(lookOf(fighter))) break;
    }
    fighter.altSkinMeta = getAltSkinMeta(fighter.altSkin);
    done.push(fighter);
  }
}

export function composeVisualFilter({
  altSkin = null,
  deltaType = null,
  naturalType = null,
  transformedMode = null,
} = {}) {
  const parts = [];
  if (deltaType && deltaType !== naturalType && DELTA_SPRITE_FILTERS[deltaType]) {
    parts.push(DELTA_SPRITE_FILTERS[deltaType]);
  }
  const skinMeta = typeof altSkin === 'string' ? getAltSkinMeta(altSkin) : altSkin;
  if (skinMeta?.filter) {
    parts.push(skinMeta.filter);
  }
  if (transformedMode === 'dynamax') {
    parts.push('sepia(0.26) hue-rotate(-38deg) saturate(1.72) brightness(1.05)');
  }
  return parts.length > 0 ? parts.join(' ') : 'none';
}

// 16 Máquinas Técnicas (MT) de élite estilo Nintendo (reliquias raras en combate y muy costosas en Tienda)
export const TM_CATALOG = [
  {
    id: 'tm02_dragon_claw',
    code: 'MT02',
    name: 'Garra Dragón',
    slot: 'physical',
    type: 'dragon',
    price: 1850,
    powerMult: 1.12,
    desc: 'Zarpazo dracónico envuelto en fuego azul.',
  },
  {
    id: 'tm13_ice_beam',
    code: 'MT13',
    name: 'Rayo Hielo',
    slot: 'special',
    type: 'ice',
    price: 1950,
    powerMult: 1.06,
    slow: 2.2,
    desc: 'Lanza glacial cristalina que ralentiza al rival.',
  },
  {
    id: 'tm22_solar_beam',
    code: 'MT22',
    name: 'Rayo Solar',
    slot: 'special',
    type: 'grass',
    price: 2300,
    powerMult: 1.22,
    cdMult: 1.18,
    desc: 'Disparo concentrado de energía solar y hojas.',
  },
  {
    id: 'tm24_thunderbolt',
    code: 'MT24',
    name: 'Rayo',
    slot: 'special',
    type: 'electric',
    price: 1800,
    powerMult: 1.08,
    speedMult: 1.15,
    desc: 'Relámpago veloz de alto voltaje.',
  },
  {
    id: 'tm26_earthquake',
    code: 'MT26',
    name: 'Terremoto',
    slot: 'physical',
    type: 'ground',
    price: 2150,
    powerMult: 1.16,
    desc: 'Impacto sísmico con escombros de tierra y roca.',
  },
  {
    id: 'tm29_psychic',
    code: 'MT29',
    name: 'Psíquico',
    slot: 'special',
    type: 'psychic',
    price: 1900,
    powerMult: 1.06,
    homing: 1.4,
    desc: 'Onda telequinética que persigue ligeramente al rival.',
  },
  {
    id: 'tm30_shadow_ball',
    code: 'MT30',
    name: 'Bola Sombra',
    slot: 'special',
    type: 'ghost',
    price: 1800,
    powerMult: 1.08,
    slow: 1.8,
    desc: 'Esfera espectral oscura que drena movilidad.',
  },
  {
    id: 'tm31_brick_break',
    code: 'MT31',
    name: 'Demolición',
    slot: 'physical',
    type: 'fighting',
    price: 1650,
    powerMult: 1.1,
    extraPoise: 1,
    desc: 'Golpe marcial contundente contra defensas.',
  },
  {
    id: 'tm35_flamethrower',
    code: 'MT35',
    name: 'Lanzallamas',
    slot: 'special',
    type: 'fire',
    price: 1950,
    powerMult: 1.08,
    burn: 2.4,
    desc: 'Chorro ardiente de fuego real que provoca quemadura.',
  },
  {
    id: 'tm55_scald',
    code: 'MT55',
    name: 'Escaldar',
    slot: 'special',
    type: 'water',
    price: 1750,
    powerMult: 1.07,
    burn: 1.8,
    desc: 'Torrente de agua hirviendo a gran presión.',
  },
  {
    id: 'tm71_stone_edge',
    code: 'MT71',
    name: 'Roca Afilada',
    slot: 'physical',
    type: 'rock',
    price: 2050,
    powerMult: 1.15,
    desc: 'Estocada de peñascos afilados de alto impacto.',
  },
  {
    id: 'tm80_rock_slide',
    code: 'MT80',
    name: 'Avalancha',
    slot: 'special',
    type: 'rock',
    price: 1850,
    powerMult: 1.14,
    gravity: 75,
    desc: 'Arroja un peñasco macizo que aplasta al rival.',
  },
  {
    id: 'tm81_x_scissor',
    code: 'MT81',
    name: 'Tijera X',
    slot: 'physical',
    type: 'bug',
    price: 1700,
    powerMult: 1.11,
    desc: 'Corte cruzado ultrarrápido con hojas afiladas.',
  },
  {
    id: 'tm91_flash_cannon',
    code: 'MT91',
    name: 'Foco Resplandor',
    slot: 'special',
    type: 'steel',
    price: 1800,
    powerMult: 1.1,
    speedMult: 1.12,
    desc: 'Proyectil cromado de acero resplandeciente.',
  },
  {
    id: 'tm99_dazzling_gleam',
    code: 'MT99',
    name: 'Brillo Mágico',
    slot: 'special',
    type: 'fairy',
    price: 1750,
    powerMult: 1.09,
    desc: 'Destello prismático feérico de gran alcance.',
  },
  {
    id: 'tm75_ice_punch',
    code: 'MT75',
    name: 'Puño Hielo',
    slot: 'physical',
    type: 'ice',
    price: 1650,
    powerMult: 1.08,
    slow: 1.6,
    desc: 'Puñetazo congelante que entumece al oponente.',
  },
];

// Movimientos propios desbloqueables jugando con cada línea Pokémon (a los 3, 7, 12 y 18 combates)
export const LINE_LEARNSETS = {
  pikachu: [
    { id: 'lrn_pika_tpunch', name: 'Puño Trueno', slot: 'physical', type: 'electric', reqBattles: 3, powerMult: 1.08 },
    { id: 'lrn_pika_electro', name: 'Electrobola', slot: 'special', type: 'electric', reqBattles: 7, powerMult: 1.12, speedMult: 1.18 },
    { id: 'lrn_pika_playrough', name: 'Carantoña', slot: 'physical', type: 'fairy', reqBattles: 12, powerMult: 1.14 },
    { id: 'lrn_pika_surf', name: 'Surf Pikachu', slot: 'special', type: 'water', reqBattles: 18, powerMult: 1.15 },
  ],
  charizard: [
    { id: 'lrn_char_firefang', name: 'Colmillo Ígneo', slot: 'physical', type: 'fire', reqBattles: 3, powerMult: 1.08, burn: 1.8 },
    { id: 'lrn_char_airslash', name: 'Tajo Aéreo', slot: 'special', type: 'flying', reqBattles: 7, powerMult: 1.1, speedMult: 1.15 },
    { id: 'lrn_char_tpunch', name: 'Puño Trueno', slot: 'physical', type: 'electric', reqBattles: 12, powerMult: 1.14 },
    { id: 'lrn_char_dpulse', name: 'Pulso Dragón', slot: 'special', type: 'dragon', reqBattles: 18, powerMult: 1.16 },
  ],
  venusaur: [
    { id: 'lrn_venu_powerwhip', name: 'Latigazo', slot: 'physical', type: 'grass', reqBattles: 3, powerMult: 1.1 },
    { id: 'lrn_venu_sludge', name: 'Bomba Lodo', slot: 'special', type: 'poison', reqBattles: 7, powerMult: 1.12, slow: 1.6 },
    { id: 'lrn_venu_eq', name: 'Temblor', slot: 'physical', type: 'ground', reqBattles: 12, powerMult: 1.14 },
    { id: 'lrn_venu_petal', name: 'Tormenta Floral', slot: 'special', type: 'grass', reqBattles: 18, powerMult: 1.16 },
  ],
  blastoise: [
    { id: 'lrn_blas_aquatail', name: 'Acua Cola', slot: 'physical', type: 'water', reqBattles: 3, powerMult: 1.09 },
    { id: 'lrn_blas_ice', name: 'Ventisca Helada', slot: 'special', type: 'ice', reqBattles: 7, powerMult: 1.1, slow: 2.0 },
    { id: 'lrn_blas_rocksmash', name: 'Romperrocas', slot: 'physical', type: 'rock', reqBattles: 12, powerMult: 1.14 },
    { id: 'lrn_blas_aura', name: 'Esfera Aural', slot: 'special', type: 'fighting', reqBattles: 18, powerMult: 1.15, homing: 1.4 },
  ],
  alakazam: [
    { id: 'lrn_alak_psychocut', name: 'Psicocorte', slot: 'physical', type: 'psychic', reqBattles: 3, powerMult: 1.1 },
    { id: 'lrn_alak_dazzling', name: 'Brillo Mágico', slot: 'special', type: 'fairy', reqBattles: 7, powerMult: 1.1 },
    { id: 'lrn_alak_fpunch', name: 'Puño Fuego', slot: 'physical', type: 'fire', reqBattles: 12, powerMult: 1.12, burn: 1.6 },
    { id: 'lrn_alak_focus', name: 'Onda Certera', slot: 'special', type: 'fighting', reqBattles: 18, powerMult: 1.18 },
  ],
  machamp: [
    { id: 'lrn_mach_karate', name: 'Golpe Kárate', slot: 'physical', type: 'fighting', reqBattles: 3, powerMult: 1.09 },
    { id: 'lrn_mach_rockthrow', name: 'Lanzarrocas', slot: 'special', type: 'rock', reqBattles: 7, powerMult: 1.12 },
    { id: 'lrn_mach_firepunch', name: 'Puño Fuego', slot: 'physical', type: 'fire', reqBattles: 12, powerMult: 1.14, burn: 1.8 },
    { id: 'lrn_mach_bullet', name: 'Puño Bala', slot: 'physical', type: 'steel', reqBattles: 18, powerMult: 1.16 },
  ],
  gengar: [
    { id: 'lrn_geng_shadowclaw', name: 'Garra Umbría', slot: 'physical', type: 'ghost', reqBattles: 3, powerMult: 1.1 },
    { id: 'lrn_geng_sludge', name: 'Onda Tóxica', slot: 'special', type: 'poison', reqBattles: 7, powerMult: 1.11 },
    { id: 'lrn_geng_icepunch', name: 'Puño Hielo', slot: 'physical', type: 'ice', reqBattles: 12, powerMult: 1.13, slow: 1.6 },
    { id: 'lrn_geng_darkpulse', name: 'Pulso Umbrío', slot: 'special', type: 'dark', reqBattles: 18, powerMult: 1.16 },
  ],
  dragonite: [
    { id: 'lrn_drag_wing', name: 'Ataque Ala', slot: 'physical', type: 'flying', reqBattles: 3, powerMult: 1.09 },
    { id: 'lrn_drag_tbolt', name: 'Onda Trueno', slot: 'special', type: 'electric', reqBattles: 7, powerMult: 1.11 },
    { id: 'lrn_drag_aquajet', name: 'Acua Impacto', slot: 'physical', type: 'water', reqBattles: 12, powerMult: 1.14 },
    { id: 'lrn_drag_fireblast', name: 'Llamarada', slot: 'special', type: 'fire', reqBattles: 18, powerMult: 1.17, burn: 2.2 },
  ],
  mewtwo: [
    { id: 'lrn_mew_zen', name: 'Cabezazo Zen', slot: 'physical', type: 'psychic', reqBattles: 3, powerMult: 1.1 },
    { id: 'lrn_mew_aura', name: 'Esfera Aural', slot: 'special', type: 'fighting', reqBattles: 7, powerMult: 1.12, homing: 1.5 },
    { id: 'lrn_mew_ice', name: 'Rayo Glacial', slot: 'special', type: 'ice', reqBattles: 12, powerMult: 1.14, slow: 2.0 },
    { id: 'lrn_mew_shadow', name: 'Pulso Espectral', slot: 'special', type: 'ghost', reqBattles: 18, powerMult: 1.16 },
  ],
  scizor: [
    { id: 'lrn_sciz_metalclaw', name: 'Garra Metal', slot: 'physical', type: 'steel', reqBattles: 3, powerMult: 1.1 },
    { id: 'lrn_sciz_aircutter', name: 'Aire Afilado', slot: 'special', type: 'flying', reqBattles: 7, powerMult: 1.11 },
    { id: 'lrn_sciz_nightslash', name: 'Tajo Umbrío', slot: 'physical', type: 'dark', reqBattles: 12, powerMult: 1.14 },
    { id: 'lrn_sciz_bugbuzz', name: 'Zumbido', slot: 'special', type: 'bug', reqBattles: 18, powerMult: 1.16 },
  ],
  sceptile: [
    { id: 'lrn_scep_leafblade', name: 'Hoja Aguda', slot: 'physical', type: 'grass', reqBattles: 3, powerMult: 1.11 },
    { id: 'lrn_scep_dpulse', name: 'Pulso Dragón', slot: 'special', type: 'dragon', reqBattles: 7, powerMult: 1.12 },
    { id: 'lrn_scep_tbolt', name: 'Puño Trueno', slot: 'physical', type: 'electric', reqBattles: 12, powerMult: 1.14 },
    { id: 'lrn_scep_rock', name: 'Avalancha', slot: 'special', type: 'rock', reqBattles: 18, powerMult: 1.15 },
  ],
  blaziken: [
    { id: 'lrn_blaz_blazekick', name: 'Patada Ígnea', slot: 'physical', type: 'fire', reqBattles: 3, powerMult: 1.11, burn: 1.8 },
    { id: 'lrn_blaz_aura', name: 'Onda Vacío', slot: 'special', type: 'fighting', reqBattles: 7, powerMult: 1.11, speedMult: 1.15 },
    { id: 'lrn_blaz_bravebird', name: 'Pájaro Osado', slot: 'physical', type: 'flying', reqBattles: 12, powerMult: 1.15 },
    { id: 'lrn_blaz_stone', name: 'Roca Afilada', slot: 'physical', type: 'rock', reqBattles: 18, powerMult: 1.16 },
  ],
  gardevoir: [
    { id: 'lrn_gard_magicalleaf', name: 'Hoja Mágica', slot: 'special', type: 'grass', reqBattles: 3, powerMult: 1.09, homing: 1.5 },
    { id: 'lrn_gard_mysticfire', name: 'Llama Embrujada', slot: 'special', type: 'fire', reqBattles: 7, powerMult: 1.11, burn: 1.8 },
    { id: 'lrn_gard_zen', name: 'Golpe Feérico', slot: 'physical', type: 'fairy', reqBattles: 12, powerMult: 1.13 },
    { id: 'lrn_gard_tbolt', name: 'Rayo Astral', slot: 'special', type: 'electric', reqBattles: 18, powerMult: 1.15 },
  ],
  garchomp: [
    { id: 'lrn_garc_sandtomb', name: 'Garra Tierra', slot: 'physical', type: 'ground', reqBattles: 3, powerMult: 1.1 },
    { id: 'lrn_garc_stone', name: 'Pedrada', slot: 'special', type: 'rock', reqBattles: 7, powerMult: 1.12 },
    { id: 'lrn_garc_firefang', name: 'Colmillo Ígneo', slot: 'physical', type: 'fire', reqBattles: 12, powerMult: 1.14, burn: 1.8 },
    { id: 'lrn_garc_draco', name: 'Meteoro Dragón', slot: 'special', type: 'dragon', reqBattles: 18, powerMult: 1.17 },
  ],
  lucario: [
    { id: 'lrn_luca_meteor', name: 'Puño Meteoro', slot: 'physical', type: 'steel', reqBattles: 3, powerMult: 1.11 },
    { id: 'lrn_luca_bonerush', name: 'Ataque Óseo', slot: 'physical', type: 'ground', reqBattles: 7, powerMult: 1.12 },
    { id: 'lrn_luca_dpulse', name: 'Pulso Dragón', slot: 'special', type: 'dragon', reqBattles: 12, powerMult: 1.14 },
    { id: 'lrn_luca_blazekick', name: 'Patada Ígnea', slot: 'physical', type: 'fire', reqBattles: 18, powerMult: 1.15, burn: 1.8 },
  ],
  greninja: [
    { id: 'lrn_gren_nightslash', name: 'Tajo Umbrío', slot: 'physical', type: 'dark', reqBattles: 3, powerMult: 1.1 },
    { id: 'lrn_gren_icebeam', name: 'Shuriken Glacial', slot: 'special', type: 'ice', reqBattles: 7, powerMult: 1.12, slow: 1.8 },
    { id: 'lrn_gren_aerial', name: 'Golpe Aéreo', slot: 'physical', type: 'flying', reqBattles: 12, powerMult: 1.13 },
    { id: 'lrn_gren_extrasens', name: 'Paranormal', slot: 'special', type: 'psychic', reqBattles: 18, powerMult: 1.15 },
  ],
  metagross: [
    { id: 'lrn_meta_bullet', name: 'Puño Bala', slot: 'physical', type: 'steel', reqBattles: 3, powerMult: 1.1 },
    { id: 'lrn_meta_psychic', name: 'Psicorrayo', slot: 'special', type: 'psychic', reqBattles: 7, powerMult: 1.12, homing: 1.4 },
    { id: 'lrn_meta_icepunch', name: 'Puño Hielo', slot: 'physical', type: 'ice', reqBattles: 12, powerMult: 1.14, slow: 1.6 },
    { id: 'lrn_meta_eq', name: 'Terremoto', slot: 'physical', type: 'ground', reqBattles: 18, powerMult: 1.17 },
  ],
  lugia: [
    { id: 'lrn_lugia_hydro', name: 'Hidrobomba', slot: 'special', type: 'water', reqBattles: 4, powerMult: 1.12 },
    { id: 'lrn_lugia_dragon', name: 'Carga Dragón', slot: 'physical', type: 'dragon', reqBattles: 10, powerMult: 1.14 },
  ],
  kyogre: [
    { id: 'lrn_kyogre_ice', name: 'Ventisca', slot: 'special', type: 'ice', reqBattles: 4, powerMult: 1.12, slow: 2.0 },
    { id: 'lrn_kyogre_thunder', name: 'Trueno Marino', slot: 'special', type: 'electric', reqBattles: 10, powerMult: 1.14 },
  ],
  groudon: [
    { id: 'lrn_groudon_fire', name: 'Puño Fuego', slot: 'physical', type: 'fire', reqBattles: 4, powerMult: 1.12, burn: 2.0 },
    { id: 'lrn_groudon_solar', name: 'Rayo Solar', slot: 'special', type: 'grass', reqBattles: 10, powerMult: 1.15 },
  ],
  rayquaza: [
    { id: 'lrn_ray_extremespeed', name: 'Velocidad Extrema', slot: 'physical', type: 'flying', reqBattles: 4, powerMult: 1.12 },
    { id: 'lrn_ray_vcreate', name: 'V de Fuego', slot: 'special', type: 'fire', reqBattles: 10, powerMult: 1.16, burn: 2.0 },
  ],
  rotom: [
    { id: 'lrn_rotom_hex', name: 'Infortunio', slot: 'special', type: 'ghost', reqBattles: 4, powerMult: 1.12, slow: 1.8 },
    { id: 'lrn_rotom_overheat', name: 'Sofoco Rotom', slot: 'special', type: 'fire', reqBattles: 10, powerMult: 1.15, burn: 2.0 },
  ],
  typhlosion: [
    { id: 'lrn_typh_tpunch', name: 'Puño Trueno', slot: 'physical', type: 'electric', reqBattles: 3, powerMult: 1.1 },
    { id: 'lrn_typh_earth', name: 'Tierra Viva', slot: 'special', type: 'ground', reqBattles: 7, powerMult: 1.12 },
    { id: 'lrn_typh_shadow', name: 'Garra Umbría', slot: 'physical', type: 'ghost', reqBattles: 12, powerMult: 1.14 },
    { id: 'lrn_typh_solar', name: 'Rayo Solar', slot: 'special', type: 'grass', reqBattles: 18, powerMult: 1.17 },
  ],
  feraligatr: [
    { id: 'lrn_fera_icepunch', name: 'Puño Hielo', slot: 'physical', type: 'ice', reqBattles: 3, powerMult: 1.1, slow: 1.6 },
    { id: 'lrn_fera_rock', name: 'Avalancha', slot: 'special', type: 'rock', reqBattles: 7, powerMult: 1.12 },
    { id: 'lrn_fera_dclaw', name: 'Garra Dragón', slot: 'physical', type: 'dragon', reqBattles: 12, powerMult: 1.14 },
    { id: 'lrn_fera_superpower', name: 'Fuerza Bruta', slot: 'physical', type: 'fighting', reqBattles: 18, powerMult: 1.17 },
  ],
  swampert: [
    { id: 'lrn_swam_icepunch', name: 'Puño Hielo', slot: 'physical', type: 'ice', reqBattles: 3, powerMult: 1.1, slow: 1.6 },
    { id: 'lrn_swam_rockslide', name: 'Avalancha', slot: 'special', type: 'rock', reqBattles: 7, powerMult: 1.12 },
    { id: 'lrn_swam_hammer', name: 'Machada', slot: 'physical', type: 'fighting', reqBattles: 12, powerMult: 1.14 },
    { id: 'lrn_swam_hydro', name: 'Hidrocañón', slot: 'special', type: 'water', reqBattles: 18, powerMult: 1.17 },
  ],
  torterra: [
    { id: 'lrn_tort_rock', name: 'Roca Afilada', slot: 'physical', type: 'rock', reqBattles: 3, powerMult: 1.11 },
    { id: 'lrn_tort_earth', name: 'Tierra Viva', slot: 'special', type: 'ground', reqBattles: 7, powerMult: 1.12 },
    { id: 'lrn_tort_crunch', name: 'Triturar', slot: 'physical', type: 'dark', reqBattles: 12, powerMult: 1.14 },
    { id: 'lrn_tort_solar', name: 'Rayo Solar', slot: 'special', type: 'grass', reqBattles: 18, powerMult: 1.17 },
  ],
  infernape: [
    { id: 'lrn_infe_tpunch', name: 'Puño Trueno', slot: 'physical', type: 'electric', reqBattles: 3, powerMult: 1.1 },
    { id: 'lrn_infe_vacuum', name: 'Onda Vacío', slot: 'special', type: 'fighting', reqBattles: 7, powerMult: 1.12, speedMult: 1.15 },
    { id: 'lrn_infe_acro', name: 'Acróbata', slot: 'physical', type: 'flying', reqBattles: 12, powerMult: 1.14 },
    { id: 'lrn_infe_blast', name: 'Anillo Ígneo', slot: 'special', type: 'fire', reqBattles: 18, powerMult: 1.17, burn: 2.2 },
  ],
  empoleon: [
    { id: 'lrn_empo_drill', name: 'Pico Taladro', slot: 'physical', type: 'flying', reqBattles: 3, powerMult: 1.1 },
    { id: 'lrn_empo_ice', name: 'Rayo Hielo', slot: 'special', type: 'ice', reqBattles: 7, powerMult: 1.12, slow: 1.8 },
    { id: 'lrn_empo_flash', name: 'Foco Resplandor', slot: 'special', type: 'steel', reqBattles: 12, powerMult: 1.14 },
    { id: 'lrn_empo_wave', name: 'Surf Polar', slot: 'special', type: 'water', reqBattles: 18, powerMult: 1.17 },
  ],
  tyranitar: [
    { id: 'lrn_tyra_fpunch', name: 'Puño Fuego', slot: 'physical', type: 'fire', reqBattles: 3, powerMult: 1.1, burn: 1.8 },
    { id: 'lrn_tyra_dark', name: 'Pulso Umbrío', slot: 'special', type: 'dark', reqBattles: 7, powerMult: 1.12 },
    { id: 'lrn_tyra_eq', name: 'Terremoto', slot: 'physical', type: 'ground', reqBattles: 12, powerMult: 1.15 },
    { id: 'lrn_tyra_dragon', name: 'Garra Dragón', slot: 'physical', type: 'dragon', reqBattles: 18, powerMult: 1.17 },
  ],
  salamence: [
    { id: 'lrn_sala_zen', name: 'Cabezazo Zen', slot: 'physical', type: 'psychic', reqBattles: 3, powerMult: 1.1 },
    { id: 'lrn_sala_hydro', name: 'Hidrobomba', slot: 'special', type: 'water', reqBattles: 7, powerMult: 1.12 },
    { id: 'lrn_sala_wing', name: 'Vuelo Celeste', slot: 'physical', type: 'flying', reqBattles: 12, powerMult: 1.15 },
    { id: 'lrn_sala_fire', name: 'Llamarada', slot: 'special', type: 'fire', reqBattles: 18, powerMult: 1.17, burn: 2.0 },
  ],
  gyarados: [
    { id: 'lrn_gyar_icefang', name: 'Colmillo Hielo', slot: 'physical', type: 'ice', reqBattles: 3, powerMult: 1.1, slow: 1.6 },
    { id: 'lrn_gyar_tbolt', name: 'Rayo', slot: 'special', type: 'electric', reqBattles: 7, powerMult: 1.12 },
    { id: 'lrn_gyar_crunch', name: 'Triturar', slot: 'physical', type: 'dark', reqBattles: 12, powerMult: 1.14 },
    { id: 'lrn_gyar_dragon', name: 'Pulso Dragón', slot: 'special', type: 'dragon', reqBattles: 18, powerMult: 1.17 },
  ],
  arcanine: [
    { id: 'lrn_arca_tfang', name: 'Colmillo Rayo', slot: 'physical', type: 'electric', reqBattles: 3, powerMult: 1.1 },
    { id: 'lrn_arca_dpulse', name: 'Pulso Dragón', slot: 'special', type: 'dragon', reqBattles: 7, powerMult: 1.12 },
    { id: 'lrn_arca_cc', name: 'A Bocajarro', slot: 'physical', type: 'fighting', reqBattles: 12, powerMult: 1.15 },
    { id: 'lrn_arca_play', name: 'Carantoña', slot: 'physical', type: 'fairy', reqBattles: 18, powerMult: 1.16 },
  ],
  nidoking: [
    { id: 'lrn_nido_icepunch', name: 'Puño Hielo', slot: 'physical', type: 'ice', reqBattles: 3, powerMult: 1.1, slow: 1.6 },
    { id: 'lrn_nido_tbolt', name: 'Rayo', slot: 'special', type: 'electric', reqBattles: 7, powerMult: 1.12 },
    { id: 'lrn_nido_fire', name: 'Lanzallamas', slot: 'special', type: 'fire', reqBattles: 12, powerMult: 1.14, burn: 2.0 },
    { id: 'lrn_nido_eq', name: 'Terremoto', slot: 'physical', type: 'ground', reqBattles: 18, powerMult: 1.17 },
  ],
  golem: [
    { id: 'lrn_gole_fpunch', name: 'Puño Fuego', slot: 'physical', type: 'fire', reqBattles: 3, powerMult: 1.1, burn: 1.8 },
    { id: 'lrn_gole_tpunch', name: 'Puño Trueno', slot: 'physical', type: 'electric', reqBattles: 7, powerMult: 1.12 },
    { id: 'lrn_gole_heavy', name: 'Cuerpo Pesado', slot: 'physical', type: 'steel', reqBattles: 12, powerMult: 1.15 },
    { id: 'lrn_gole_eq', name: 'Terremoto', slot: 'physical', type: 'ground', reqBattles: 18, powerMult: 1.17 },
  ],
  crobat: [
    { id: 'lrn_crob_leech', name: 'Chupavidas', slot: 'physical', type: 'bug', reqBattles: 3, powerMult: 1.1 },
    { id: 'lrn_crob_shadow', name: 'Bola Sombra', slot: 'special', type: 'ghost', reqBattles: 7, powerMult: 1.12 },
    { id: 'lrn_crob_heat', name: 'Onda Ígnea', slot: 'special', type: 'fire', reqBattles: 12, powerMult: 1.14, burn: 1.8 },
    { id: 'lrn_crob_brave', name: 'Pájaro Osado', slot: 'physical', type: 'flying', reqBattles: 18, powerMult: 1.17 },
  ],
  ampharos: [
    { id: 'lrn_amph_fpunch', name: 'Puño Fuego', slot: 'physical', type: 'fire', reqBattles: 3, powerMult: 1.1, burn: 1.8 },
    { id: 'lrn_amph_gem', name: 'Joya de Luz', slot: 'special', type: 'rock', reqBattles: 7, powerMult: 1.12 },
    { id: 'lrn_amph_dazzling', name: 'Brillo Mágico', slot: 'special', type: 'fairy', reqBattles: 12, powerMult: 1.14 },
    { id: 'lrn_amph_dpulse', name: 'Pulso Dragón', slot: 'special', type: 'dragon', reqBattles: 18, powerMult: 1.17 },
  ],
  aggron: [
    { id: 'lrn_aggr_icepunch', name: 'Puño Hielo', slot: 'physical', type: 'ice', reqBattles: 3, powerMult: 1.1, slow: 1.6 },
    { id: 'lrn_aggr_flash', name: 'Foco Resplandor', slot: 'special', type: 'steel', reqBattles: 7, powerMult: 1.12 },
    { id: 'lrn_aggr_dclaw', name: 'Garra Dragón', slot: 'physical', type: 'dragon', reqBattles: 12, powerMult: 1.14 },
    { id: 'lrn_aggr_eq', name: 'Terremoto', slot: 'physical', type: 'ground', reqBattles: 18, powerMult: 1.17 },
  ],
  flygon: [
    { id: 'lrn_flyg_fpunch', name: 'Puño Fuego', slot: 'physical', type: 'fire', reqBattles: 3, powerMult: 1.1, burn: 1.8 },
    { id: 'lrn_flyg_bugbuzz', name: 'Zumbido', slot: 'special', type: 'bug', reqBattles: 7, powerMult: 1.12 },
    { id: 'lrn_flyg_stone', name: 'Roca Afilada', slot: 'physical', type: 'rock', reqBattles: 12, powerMult: 1.14 },
    { id: 'lrn_flyg_draco', name: 'Pulso Dragón', slot: 'special', type: 'dragon', reqBattles: 18, powerMult: 1.17 },
  ],
  luxray: [
    { id: 'lrn_luxr_icefang', name: 'Colmillo Hielo', slot: 'physical', type: 'ice', reqBattles: 3, powerMult: 1.1, slow: 1.6 },
    { id: 'lrn_luxr_crunch', name: 'Triturar', slot: 'physical', type: 'dark', reqBattles: 7, powerMult: 1.12 },
    { id: 'lrn_luxr_firefang', name: 'Colmillo Ígneo', slot: 'physical', type: 'fire', reqBattles: 12, powerMult: 1.14, burn: 1.8 },
    { id: 'lrn_luxr_super', name: 'Fuerza Bruta', slot: 'physical', type: 'fighting', reqBattles: 18, powerMult: 1.17 },
  ],
  weavile: [
    { id: 'lrn_weav_poison', name: 'Puya Nociva', slot: 'physical', type: 'poison', reqBattles: 3, powerMult: 1.1 },
    { id: 'lrn_weav_blizz', name: 'Ventisca', slot: 'special', type: 'ice', reqBattles: 7, powerMult: 1.12, slow: 2.0 },
    { id: 'lrn_weav_xsciss', name: 'Tijera X', slot: 'physical', type: 'bug', reqBattles: 12, powerMult: 1.14 },
    { id: 'lrn_weav_lowkick', name: 'Puntapié', slot: 'physical', type: 'fighting', reqBattles: 18, powerMult: 1.16 },
  ],
  zoroark: [
    { id: 'lrn_zoro_flame', name: 'Lanzallamas', slot: 'special', type: 'fire', reqBattles: 3, powerMult: 1.1, burn: 2.0 },
    { id: 'lrn_zoro_shadow', name: 'Bola Sombra', slot: 'special', type: 'ghost', reqBattles: 7, powerMult: 1.12 },
    { id: 'lrn_zoro_uturn', name: 'Ida y Vuelta', slot: 'physical', type: 'bug', reqBattles: 12, powerMult: 1.14 },
    { id: 'lrn_zoro_focus', name: 'Onda Certera', slot: 'special', type: 'fighting', reqBattles: 18, powerMult: 1.17 },
  ],
  chandelure: [
    { id: 'lrn_chan_energy', name: 'Energibola', slot: 'special', type: 'grass', reqBattles: 3, powerMult: 1.1 },
    { id: 'lrn_chan_psychic', name: 'Psíquico', slot: 'special', type: 'psychic', reqBattles: 7, powerMult: 1.12, homing: 1.4 },
    { id: 'lrn_chan_dark', name: 'Pulso Umbrío', slot: 'special', type: 'dark', reqBattles: 12, powerMult: 1.14 },
    { id: 'lrn_chan_overheat', name: 'Sofoco', slot: 'special', type: 'fire', reqBattles: 18, powerMult: 1.18, burn: 2.4 },
  ],
  aegislash: [
    { id: 'lrn_aegi_psycho', name: 'Psicocorte', slot: 'physical', type: 'psychic', reqBattles: 3, powerMult: 1.1 },
    { id: 'lrn_aegi_shadowball', name: 'Bola Sombra', slot: 'special', type: 'ghost', reqBattles: 7, powerMult: 1.12 },
    { id: 'lrn_aegi_rock', name: 'Avalancha', slot: 'physical', type: 'rock', reqBattles: 12, powerMult: 1.14 },
    { id: 'lrn_aegi_cc', name: 'A Bocajarro', slot: 'physical', type: 'fighting', reqBattles: 18, powerMult: 1.17 },
  ],
  decidueye: [
    { id: 'lrn_deci_shadow', name: 'Bola Sombra', slot: 'special', type: 'ghost', reqBattles: 3, powerMult: 1.1 },
    { id: 'lrn_deci_sucker', name: 'Tajo Umbrío', slot: 'physical', type: 'dark', reqBattles: 7, powerMult: 1.12 },
    { id: 'lrn_deci_brave', name: 'Pájaro Osado', slot: 'physical', type: 'flying', reqBattles: 12, powerMult: 1.14 },
    { id: 'lrn_deci_leafstorm', name: 'Lluevehojas', slot: 'special', type: 'grass', reqBattles: 18, powerMult: 1.17 },
  ],
  hooh: [
    { id: 'lrn_hooh_solar', name: 'Rayo Solar', slot: 'special', type: 'grass', reqBattles: 4, powerMult: 1.14 },
    { id: 'lrn_hooh_eq', name: 'Terremoto', slot: 'physical', type: 'ground', reqBattles: 10, powerMult: 1.16 },
  ],
  dialga: [
    { id: 'lrn_dial_aura', name: 'Esfera Aural', slot: 'special', type: 'fighting', reqBattles: 4, powerMult: 1.14, homing: 1.4 },
    { id: 'lrn_dial_fire', name: 'Llamarada', slot: 'special', type: 'fire', reqBattles: 10, powerMult: 1.16, burn: 2.0 },
  ],
  giratina: [
    { id: 'lrn_gira_dpulse', name: 'Pulso Dragón', slot: 'special', type: 'dragon', reqBattles: 4, powerMult: 1.14 },
    { id: 'lrn_gira_earth', name: 'Tierra Viva', slot: 'special', type: 'ground', reqBattles: 10, powerMult: 1.16 },
  ],
  darkrai: [
    { id: 'lrn_dark_ice', name: 'Rayo Hielo', slot: 'special', type: 'ice', reqBattles: 4, powerMult: 1.14, slow: 2.0 },
    { id: 'lrn_dark_sludge', name: 'Bomba Lodo', slot: 'special', type: 'poison', reqBattles: 10, powerMult: 1.16 },
  ],
};

const SPECIES_LEARN = new Map(SPECIES_LINES.map((l) => [l[0], l[4]]));
const LEARN_BATTLES = [3, 7, 12, 18];

// Ataques que aprende una línea jugando: los escritos a mano o los de su ficha generada
export function getLearnset(lineId) {
  if (LINE_LEARNSETS[lineId]) return LINE_LEARNSETS[lineId];
  return (SPECIES_LEARN.get(lineId) || []).map(([name, special, type], i) => ({
    id: `lrn_${lineId}_${i}`,
    name,
    slot: special ? 'special' : 'physical',
    type,
    reqBattles: LEARN_BATTLES[i],
    powerMult: 1.08 + i * 0.03,
    ...(type === 'fire' ? { burn: 1.6 } : type === 'ice' ? { slow: 1.6 } : {}),
  }));
}

export function getMoveById(moveId) {
  if (!moveId || moveId === 'default') return null;
  const tm = TM_CATALOG.find((t) => t.id === moveId);
  if (tm) return { ...tm, isTm: true };
  const own = /^lrn_(.+)_(\d)$/.exec(moveId);
  if (own && SPECIES_LEARN.has(own[1])) {
    const move = getLearnset(own[1])[Number(own[2])];
    return move ? { ...move, isTm: false } : null;
  }
  for (const list of Object.values(LINE_LEARNSETS)) {
    const found = list.find((m) => m.id === moveId);
    if (found) return { ...found, isTm: false };
  }
  return null;
}

// Ultimate alternativa: una por Pokémon, de otro tipo y con la misma potencia que la original
export const ALT_ULT_PRICE = 6000;
export const ALT_ULT_NAMES = {
  normal: 'Carrera Arrolladora', fire: 'Hecatombe Pírica', water: 'Hidrovórtice Abisal', electric: 'Gigavoltio Destructor',
  grass: 'Megatón Floral', ice: 'Crioaliento Despiadado', fighting: 'Ráfaga Demoledora', poison: 'Diluvio Corrosivo',
  ground: 'Barrena Telúrica', flying: 'Picado Supersónico', psychic: 'Disruptor Psíquico', bug: 'Guadaña Sedosa',
  rock: 'Aplastamiento Gigalítico', ghost: 'Presa Espectral', dragon: 'Dracoaliento Devastador', dark: 'Agujero Negro',
  steel: 'Hélice Trepanadora', fairy: 'Arrumaco Sideral',
};

export function getAltUltimate(baseUltimate, type) {
  if (!ALT_ULT_NAMES[type] || !ELEMENT_META[type]) return null;
  const meta = ELEMENT_META[type];
  return { ...baseUltimate, name: ALT_ULT_NAMES[type], type, color: meta.color, desc: `Ultimate alternativa de tipo ${meta.label}.` };
}

export function getElementMeta(type) {
  return ELEMENT_META[type] || ELEMENT_META.fighting;
}

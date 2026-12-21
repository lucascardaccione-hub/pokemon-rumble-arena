// Catálogo de Tipos Elementales, Movimientos Aprendibles por Nivel/Combates,
// Máquinas Técnicas (MT) desbloqueables jugando, Especies Delta (δ) y Transformaciones (Mega / Gigamax).

export const ELEMENT_META = {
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

// Líneas con Mega Evolución canónica vs formas Gigamax / Dinamax
export const MEGA_CAPABLE_LINES = new Set([
  'charizard',
  'venusaur',
  'blastoise',
  'alakazam',
  'gengar',
  'mewtwo',
  'scizor',
  'sceptile',
  'blaziken',
  'gardevoir',
  'garchomp',
  'lucario',
  'metagross',
  'rayquaza',
]);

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

export const GIGAMAX_CAPABLE_LINES = new Set([
  'pikachu',
  'charizard',
  'venusaur',
  'blastoise',
  'machamp',
  'gengar',
]);

// 16 Máquinas Técnicas (MT) estilo Nintendo que se desbloquean únicamente jugando combates
export const TM_CATALOG = [
  {
    id: 'tm02_dragon_claw',
    code: 'MT02',
    name: 'Garra Dragón',
    slot: 'physical',
    type: 'dragon',
    powerMult: 1.12,
    desc: 'Zarpazo dracónico envuelto en fuego azul.',
  },
  {
    id: 'tm13_ice_beam',
    code: 'MT13',
    name: 'Rayo Hielo',
    slot: 'special',
    type: 'ice',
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
    powerMult: 1.16,
    desc: 'Impacto sísmico con escombros de tierra y roca.',
  },
  {
    id: 'tm29_psychic',
    code: 'MT29',
    name: 'Psíquico',
    slot: 'special',
    type: 'psychic',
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
    powerMult: 1.15,
    desc: 'Estocada de peñascos afilados de alto impacto.',
  },
  {
    id: 'tm80_rock_slide',
    code: 'MT80',
    name: 'Avalancha',
    slot: 'special',
    type: 'rock',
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
    powerMult: 1.11,
    desc: 'Corte cruzado ultrarrápido con hojas afiladas.',
  },
  {
    id: 'tm91_flash_cannon',
    code: 'MT91',
    name: 'Foco Resplandor',
    slot: 'special',
    type: 'steel',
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
    powerMult: 1.09,
    desc: 'Destello prismático feérico de gran alcance.',
  },
  {
    id: 'tm75_ice_punch',
    code: 'MT75',
    name: 'Puño Hielo',
    slot: 'physical',
    type: 'ice',
    powerMult: 1.08,
    slow: 1.6,
    desc: 'Puñetazo congelante que entumece al oponente.',
  },
];

// Movimientos propios desbloqueables jugando con cada línea Pokémon (a los 1, 2, 4 y 6 combates)
export const LINE_LEARNSETS = {
  pikachu: [
    { id: 'lrn_pika_tpunch', name: 'Puño Trueno', slot: 'physical', type: 'electric', reqBattles: 1, powerMult: 1.08 },
    { id: 'lrn_pika_electro', name: 'Electrobola', slot: 'special', type: 'electric', reqBattles: 2, powerMult: 1.12, speedMult: 1.18 },
    { id: 'lrn_pika_playrough', name: 'Carantoña', slot: 'physical', type: 'fairy', reqBattles: 4, powerMult: 1.14 },
    { id: 'lrn_pika_surf', name: 'Surf Pikachu', slot: 'special', type: 'water', reqBattles: 6, powerMult: 1.15 },
  ],
  charizard: [
    { id: 'lrn_char_firefang', name: 'Colmillo Ígneo', slot: 'physical', type: 'fire', reqBattles: 1, powerMult: 1.08, burn: 1.8 },
    { id: 'lrn_char_airslash', name: 'Tajo Aéreo', slot: 'special', type: 'flying', reqBattles: 2, powerMult: 1.1, speedMult: 1.15 },
    { id: 'lrn_char_tpunch', name: 'Puño Trueno', slot: 'physical', type: 'electric', reqBattles: 4, powerMult: 1.14 },
    { id: 'lrn_char_dpulse', name: 'Pulso Dragón', slot: 'special', type: 'dragon', reqBattles: 6, powerMult: 1.16 },
  ],
  venusaur: [
    { id: 'lrn_venu_powerwhip', name: 'Latigazo', slot: 'physical', type: 'grass', reqBattles: 1, powerMult: 1.1 },
    { id: 'lrn_venu_sludge', name: 'Bomba Lodo', slot: 'special', type: 'poison', reqBattles: 2, powerMult: 1.12, slow: 1.6 },
    { id: 'lrn_venu_eq', name: 'Temblor', slot: 'physical', type: 'ground', reqBattles: 4, powerMult: 1.14 },
    { id: 'lrn_venu_petal', name: 'Tormenta Floral', slot: 'special', type: 'grass', reqBattles: 6, powerMult: 1.16 },
  ],
  blastoise: [
    { id: 'lrn_blas_aquatail', name: 'Acua Cola', slot: 'physical', type: 'water', reqBattles: 1, powerMult: 1.09 },
    { id: 'lrn_blas_ice', name: 'Ventisca Helada', slot: 'special', type: 'ice', reqBattles: 2, powerMult: 1.1, slow: 2.0 },
    { id: 'lrn_blas_rocksmash', name: 'Romperrocas', slot: 'physical', type: 'rock', reqBattles: 4, powerMult: 1.14 },
    { id: 'lrn_blas_aura', name: 'Esfera Aural', slot: 'special', type: 'fighting', reqBattles: 6, powerMult: 1.15, homing: 1.4 },
  ],
  alakazam: [
    { id: 'lrn_alak_psychocut', name: 'Psicocorte', slot: 'physical', type: 'psychic', reqBattles: 1, powerMult: 1.1 },
    { id: 'lrn_alak_dazzling', name: 'Brillo Mágico', slot: 'special', type: 'fairy', reqBattles: 2, powerMult: 1.1 },
    { id: 'lrn_alak_fpunch', name: 'Puño Fuego', slot: 'physical', type: 'fire', reqBattles: 4, powerMult: 1.12, burn: 1.6 },
    { id: 'lrn_alak_focus', name: 'Onda Certera', slot: 'special', type: 'fighting', reqBattles: 6, powerMult: 1.18 },
  ],
  machamp: [
    { id: 'lrn_mach_karate', name: 'Golpe Kárate', slot: 'physical', type: 'fighting', reqBattles: 1, powerMult: 1.09 },
    { id: 'lrn_mach_rockthrow', name: 'Lanzarrocas', slot: 'special', type: 'rock', reqBattles: 2, powerMult: 1.12 },
    { id: 'lrn_mach_firepunch', name: 'Puño Fuego', slot: 'physical', type: 'fire', reqBattles: 4, powerMult: 1.14, burn: 1.8 },
    { id: 'lrn_mach_bullet', name: 'Puño Bala', slot: 'physical', type: 'steel', reqBattles: 6, powerMult: 1.16 },
  ],
  gengar: [
    { id: 'lrn_geng_shadowclaw', name: 'Garra Umbría', slot: 'physical', type: 'ghost', reqBattles: 1, powerMult: 1.1 },
    { id: 'lrn_geng_sludge', name: 'Onda Tóxica', slot: 'special', type: 'poison', reqBattles: 2, powerMult: 1.11 },
    { id: 'lrn_geng_icepunch', name: 'Puño Hielo', slot: 'physical', type: 'ice', reqBattles: 4, powerMult: 1.13, slow: 1.6 },
    { id: 'lrn_geng_darkpulse', name: 'Pulso Umbrío', slot: 'special', type: 'dark', reqBattles: 6, powerMult: 1.16 },
  ],
  dragonite: [
    { id: 'lrn_drag_wing', name: 'Ataque Ala', slot: 'physical', type: 'flying', reqBattles: 1, powerMult: 1.09 },
    { id: 'lrn_drag_tbolt', name: 'Onda Trueno', slot: 'special', type: 'electric', reqBattles: 2, powerMult: 1.11 },
    { id: 'lrn_drag_aquajet', name: 'Acua Impacto', slot: 'physical', type: 'water', reqBattles: 4, powerMult: 1.14 },
    { id: 'lrn_drag_fireblast', name: 'Llamarada', slot: 'special', type: 'fire', reqBattles: 6, powerMult: 1.17, burn: 2.2 },
  ],
  mewtwo: [
    { id: 'lrn_mew_zen', name: 'Cabezazo Zen', slot: 'physical', type: 'psychic', reqBattles: 1, powerMult: 1.1 },
    { id: 'lrn_mew_aura', name: 'Esfera Aural', slot: 'special', type: 'fighting', reqBattles: 2, powerMult: 1.12, homing: 1.5 },
    { id: 'lrn_mew_ice', name: 'Rayo Glacial', slot: 'special', type: 'ice', reqBattles: 4, powerMult: 1.14, slow: 2.0 },
    { id: 'lrn_mew_shadow', name: 'Pulso Espectral', slot: 'special', type: 'ghost', reqBattles: 6, powerMult: 1.16 },
  ],
  scizor: [
    { id: 'lrn_sciz_metalclaw', name: 'Garra Metal', slot: 'physical', type: 'steel', reqBattles: 1, powerMult: 1.1 },
    { id: 'lrn_sciz_aircutter', name: 'Aire Afilado', slot: 'special', type: 'flying', reqBattles: 2, powerMult: 1.11 },
    { id: 'lrn_sciz_nightslash', name: 'Tajo Umbrío', slot: 'physical', type: 'dark', reqBattles: 4, powerMult: 1.14 },
    { id: 'lrn_sciz_bugbuzz', name: 'Zumbido', slot: 'special', type: 'bug', reqBattles: 6, powerMult: 1.16 },
  ],
  sceptile: [
    { id: 'lrn_scep_leafblade', name: 'Hoja Aguda', slot: 'physical', type: 'grass', reqBattles: 1, powerMult: 1.11 },
    { id: 'lrn_scep_dpulse', name: 'Pulso Dragón', slot: 'special', type: 'dragon', reqBattles: 2, powerMult: 1.12 },
    { id: 'lrn_scep_tbolt', name: 'Puño Trueno', slot: 'physical', type: 'electric', reqBattles: 4, powerMult: 1.14 },
    { id: 'lrn_scep_rock', name: 'Avalancha', slot: 'special', type: 'rock', reqBattles: 6, powerMult: 1.15 },
  ],
  blaziken: [
    { id: 'lrn_blaz_blazekick', name: 'Patada Ígnea', slot: 'physical', type: 'fire', reqBattles: 1, powerMult: 1.11, burn: 1.8 },
    { id: 'lrn_blaz_aura', name: 'Onda Vacío', slot: 'special', type: 'fighting', reqBattles: 2, powerMult: 1.11, speedMult: 1.15 },
    { id: 'lrn_blaz_bravebird', name: 'Pájaro Osado', slot: 'physical', type: 'flying', reqBattles: 4, powerMult: 1.15 },
    { id: 'lrn_blaz_stone', name: 'Roca Afilada', slot: 'physical', type: 'rock', reqBattles: 6, powerMult: 1.16 },
  ],
  gardevoir: [
    { id: 'lrn_gard_magicalleaf', name: 'Hoja Mágica', slot: 'special', type: 'grass', reqBattles: 1, powerMult: 1.09, homing: 1.5 },
    { id: 'lrn_gard_mysticfire', name: 'Llama Embrujada', slot: 'special', type: 'fire', reqBattles: 2, powerMult: 1.11, burn: 1.8 },
    { id: 'lrn_gard_zen', name: 'Golpe Feérico', slot: 'physical', type: 'fairy', reqBattles: 4, powerMult: 1.13 },
    { id: 'lrn_gard_tbolt', name: 'Rayo Astral', slot: 'special', type: 'electric', reqBattles: 6, powerMult: 1.15 },
  ],
  garchomp: [
    { id: 'lrn_garc_sandtomb', name: 'Garra Tierra', slot: 'physical', type: 'ground', reqBattles: 1, powerMult: 1.1 },
    { id: 'lrn_garc_stone', name: 'Pedrada', slot: 'special', type: 'rock', reqBattles: 2, powerMult: 1.12 },
    { id: 'lrn_garc_firefang', name: 'Colmillo Ígneo', slot: 'physical', type: 'fire', reqBattles: 4, powerMult: 1.14, burn: 1.8 },
    { id: 'lrn_garc_draco', name: 'Meteoro Dragón', slot: 'special', type: 'dragon', reqBattles: 6, powerMult: 1.17 },
  ],
  lucario: [
    { id: 'lrn_luca_meteor', name: 'Puño Meteoro', slot: 'physical', type: 'steel', reqBattles: 1, powerMult: 1.11 },
    { id: 'lrn_luca_bonerush', name: 'Ataque Óseo', slot: 'physical', type: 'ground', reqBattles: 2, powerMult: 1.12 },
    { id: 'lrn_luca_dpulse', name: 'Pulso Dragón', slot: 'special', type: 'dragon', reqBattles: 4, powerMult: 1.14 },
    { id: 'lrn_luca_blazekick', name: 'Patada Ígnea', slot: 'physical', type: 'fire', reqBattles: 6, powerMult: 1.15, burn: 1.8 },
  ],
  greninja: [
    { id: 'lrn_gren_nightslash', name: 'Tajo Umbrío', slot: 'physical', type: 'dark', reqBattles: 1, powerMult: 1.1 },
    { id: 'lrn_gren_icebeam', name: 'Shuriken Glacial', slot: 'special', type: 'ice', reqBattles: 2, powerMult: 1.12, slow: 1.8 },
    { id: 'lrn_gren_aerial', name: 'Golpe Aéreo', slot: 'physical', type: 'flying', reqBattles: 4, powerMult: 1.13 },
    { id: 'lrn_gren_extrasens', name: 'Paranormal', slot: 'special', type: 'psychic', reqBattles: 6, powerMult: 1.15 },
  ],
  metagross: [
    { id: 'lrn_meta_bullet', name: 'Puño Bala', slot: 'physical', type: 'steel', reqBattles: 1, powerMult: 1.1 },
    { id: 'lrn_meta_psychic', name: 'Psicorrayo', slot: 'special', type: 'psychic', reqBattles: 2, powerMult: 1.12, homing: 1.4 },
    { id: 'lrn_meta_icepunch', name: 'Puño Hielo', slot: 'physical', type: 'ice', reqBattles: 4, powerMult: 1.14, slow: 1.6 },
    { id: 'lrn_meta_eq', name: 'Terremoto', slot: 'physical', type: 'ground', reqBattles: 6, powerMult: 1.17 },
  ],
  lugia: [
    { id: 'lrn_lugia_hydro', name: 'Hidrobomba', slot: 'special', type: 'water', reqBattles: 1, powerMult: 1.12 },
    { id: 'lrn_lugia_dragon', name: 'Carga Dragón', slot: 'physical', type: 'dragon', reqBattles: 2, powerMult: 1.14 },
  ],
  kyogre: [
    { id: 'lrn_kyogre_ice', name: 'Ventisca', slot: 'special', type: 'ice', reqBattles: 1, powerMult: 1.12, slow: 2.0 },
    { id: 'lrn_kyogre_thunder', name: 'Trueno Marino', slot: 'special', type: 'electric', reqBattles: 2, powerMult: 1.14 },
  ],
  groudon: [
    { id: 'lrn_groudon_fire', name: 'Puño Fuego', slot: 'physical', type: 'fire', reqBattles: 1, powerMult: 1.12, burn: 2.0 },
    { id: 'lrn_groudon_solar', name: 'Rayo Solar', slot: 'special', type: 'grass', reqBattles: 2, powerMult: 1.15 },
  ],
  rayquaza: [
    { id: 'lrn_ray_extremespeed', name: 'Velocidad Extrema', slot: 'physical', type: 'flying', reqBattles: 1, powerMult: 1.12 },
    { id: 'lrn_ray_vcreate', name: 'V de Fuego', slot: 'special', type: 'fire', reqBattles: 2, powerMult: 1.16, burn: 2.0 },
  ],
  rotom: [
    { id: 'lrn_rotom_hex', name: 'Infortunio', slot: 'special', type: 'ghost', reqBattles: 1, powerMult: 1.12, slow: 1.8 },
    { id: 'lrn_rotom_overheat', name: 'Sofoco Rotom', slot: 'special', type: 'fire', reqBattles: 2, powerMult: 1.15, burn: 2.0 },
  ],
};

export function getMoveById(moveId) {
  if (!moveId || moveId === 'default') return null;
  const tm = TM_CATALOG.find((t) => t.id === moveId);
  if (tm) return { ...tm, isTm: true };
  for (const list of Object.values(LINE_LEARNSETS)) {
    const found = list.find((m) => m.id === moveId);
    if (found) return { ...found, isTm: false };
  }
  return null;
}

export function getElementMeta(type) {
  return ELEMENT_META[type] || ELEMENT_META.fighting;
}

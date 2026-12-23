// Los 18 personajes del código N3. Sus proyectiles son dibujos de sus propias hojas (assets/fx/<nombre>.png)
// special / ult: nombre del efecto. form: cómo se transforma. scale: cambia solo el tamaño del dibujo; body: tamaño real (golpes incluidos)
const c = (id, name, color, role, physical, special, specialName, ult, ultName, form, extra = {}) =>
  ({ id, name, color, role, physical, special, specialName, ult, ultName, form, ...extra });

export const N3_CHARACTERS = [
  c('kevin', 'Kevin', '#a16207', 'El del poste caído', 'Postazo', 'kevin', 'Poste Volador', 'kevin', 'Postes Rotos', { title: 'Kevin Músculo', badge: '💪 MÚSCULO', body: 1.3 }),
  c('nico', 'Nico', '#38bdf8', 'Consultas sin parar', 'Manotazo Nervioso', 'nico', '¡Vení a Voice!', 'nico_t', 'Lluvia de Consultas', { title: 'Nico Ansiedad', badge: '❓ ANSIEDAD' }, { special_t: 'nico_t' }),
  c('nahu', 'Nahu', '#f97316', 'Rayos de IA', 'Golpe Directo', 'nahu', 'Rayo de IA', 'nahu_t', 'Rayo Claude Code', { title: 'Nahu con Mate', badge: '🧉 CLAUDE' }, { special_t: 'nahu_t' }),
  c('lucas', 'Lucas', '#84cc16', 'xD y basura', 'Zarpazo', 'lucas', 'Basura xD', 'lucas_t', 'Aliento Hediondo', { title: 'Lucas Zombie', badge: '🧟 ZOMBIE' }, { special_t: 'lucas_t' }),
  c('alex', 'Alex', '#eab308', 'La cumbia al palo', 'Paso de Baile', 'alex', '¡Cumbia!', 'alex', 'Rayo Cumbiero', { title: 'Alex Discoteca', badge: '🪩 DISCOTECA' }),
  c('ceci', 'Ceci', '#22d3ee', 'Módems y routers', 'Cachetada', 'ceci', 'Router Volador', 'ceci', 'Tormenta de Módems', { title: 'Ceci Aura Celeste', badge: '💠 AURA' }),
  c('juli', 'Juli', '#94a3b8', 'Impresiones A4', 'Golpe de Carpeta', 'juli', 'Impresión A4', 'juli', 'Huracán de Hojas', { title: 'Juli Librería', badge: '📚 LIBRERÍA' }, { special_t: 'juli_t' }),
  c('luca', 'Luca', '#ef4444', 'Cartas y fuego', 'Puño Veloz', 'luca', 'Cartas en Llamas', 'luca_t', 'Infierno de Cartas', { title: 'Luca en Llamas', badge: '🔥 EN LLAMAS', damage: 1.5 }, { special_t: 'luca_t' }),
  c('emma', 'Emma', '#fb923c', 'Básquet y silbato', 'Falta Técnica', 'emma', 'Pelotazo', 'emma_t', 'Silbatazo Poderoso', { title: 'Emma Árbitro', badge: '🏀 ÁRBITRO' }, { special_t: 'emma_t' }),
  c('diego', 'Diego', '#f59e0b', 'A puño limpio', 'Puño Limpio', 'diego', 'Puñazo', 'diego', 'Rayos de Fuego', { title: 'Oficial Diego', badge: '👮 ORDEN' }, { special_t: 'diego_t' }),
  c('matt', 'Matt', '#dc2626', 'Láser en los ojos', 'Golpe Seco', 'matt', 'Mirada Láser', 'matt', 'Rayo Láser Rojo', { title: 'Matt Gigante', badge: '🔴 GIGANTE', body: 2 }),
  c('matos', 'Matos', '#60a5fa', 'Señales por las orejas', 'Orejazo', 'matos', 'Señal', 'matos', 'Señal Máxima', { title: 'Matos Elefante', badge: '🐘 ELEFANTE' }, { special_t: 'matos_t' }),
  c('ibacache', 'Ibacache', '#a3e635', 'Pide recontacto', 'Gestión Manual', 'ibacache', 'Pide Recontacto 19:50', 'matos', 'Ataque de Oreja WiFi', { title: 'Ibacache Gestión Total', badge: '📦 GESTIÓN', body: 1.6 }, { special_t: 'ibacache_t' }),
  c('conti', 'Conti', '#f472b6', 'Tijeras', 'Tijeretazo', 'conti', 'Tijera Voladora', 'conti', 'Tijera X', { title: 'Conti Corazones', badge: '💕 CORAZONES' }, { special_t: 'conti_t' }),
  c('yanina', 'Yanina', '#22c55e', 'Frutas y verduras', 'Verdulazo', 'yanina', 'Ensalada Voladora', 'yanina', 'Cosecha de la Pachamama', { title: 'Yanina Pachamama', badge: '🌿 PACHAMAMA' }, { special_t: 'yanina_t' }),
  c('josa', 'Josa', '#78716c', 'AK y granadas', 'Empujón', 'josa', 'Ráfaga y Granadas', 'gas', 'El Pedo', { title: 'Josa Dormido', badge: '💤 DORMIDO', body: 1.3 }, { special_t: 'josa_t' }),
  c('omar', 'Omar', '#06b6d4', 'De vacaciones', 'Mochilazo', 'omar', '¡Vacaciones!', 'hours', 'Horas Extras', { title: 'Omar Playero', badge: '🏖️ VACACIONES' }, { special_t: 'omar_t' }),
  c('nacho', 'Nacho', '#fde047', 'Golpe clásico', 'Trompada', 'nacho', 'Puño Lejano', 'matt', 'Rayo Láser Rojo', { title: 'Nacho con Aura', badge: '✨ AURA' }),
];

// Efectos con palabras o logos: no se espejan cuando se disparan hacia la izquierda
export const N3_NO_MIRROR = new Set(['nico', 'nahu', 'lucas', 'alex', 'omar', 'ibacache', 'nico_t', 'lucas_t', 'juli_t', 'emma_t', 'diego_t', 'matos_t', 'ibacache_t', 'josa_t']);
// Ultis que salen como varias copias juntas
export const N3_MANY = new Set(['nico_t', 'ceci', 'juli', 'luca_t', 'yanina']);

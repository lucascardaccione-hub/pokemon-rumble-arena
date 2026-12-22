// Arma src/data/species.js: todas las especies que no están escritas a mano en src/data/pokemon.js,
// con nombres, movimientos y habilidades en español, a partir de las tablas CSV de PokéAPI.
// Uso: node scripts/build-species.mjs <carpeta con los CSV>

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const srcDir = process.argv[2];
const SPANISH = '7';

function csv(name) {
  const [head, ...rows] = fs.readFileSync(path.join(srcDir, `${name}.csv`), 'utf8').trim().split(/\r?\n/);
  const keys = head.split(',');
  return rows.map((r) => {
    const cells = r.split(',');
    return Object.fromEntries(keys.map((k, i) => [k, cells[i]]));
  });
}

const { RAW_HANDMADE_DEX } = await import(`file:///${path.join(root, 'src/data/pokemon.js').replace(/\\/g, '/')}`);
const handmade = new Set(RAW_HANDMADE_DEX);

const TYPES = [
  '', 'normal', 'fighting', 'flying', 'poison', 'ground', 'rock', 'bug', 'ghost', 'steel',
  'fire', 'water', 'grass', 'electric', 'psychic', 'ice', 'dragon', 'dark', 'fairy',
];
// Evoluciones que solo existen en la variante de otra región: no salen de la forma común
const REGIONAL = new Set([862, 863, 864, 865, 866, 867, 900, 902, 903, 904, 980]);

const species = new Map(csv('pokemon_species').map((s) => [+s.id, s]));
const pokemon = new Map(csv('pokemon').map((p) => [+p.id, p]));
const names = new Map();
for (const n of csv('pokemon_species_names')) if (n.local_language_id === SPANISH) names.set(+n.pokemon_species_id, n.name);

const stats = new Map();
for (const s of csv('pokemon_stats')) {
  if (!stats.has(+s.pokemon_id)) stats.set(+s.pokemon_id, []);
  stats.get(+s.pokemon_id)[+s.stat_id - 1] = +s.base_stat;
}
const types = new Map();
for (const t of csv('pokemon_types')) {
  if (!types.has(+t.pokemon_id)) types.set(+t.pokemon_id, []);
  types.get(+t.pokemon_id)[+t.slot - 1] = TYPES[+t.type_id];
}
const abilityNames = new Map();
for (const a of csv('ability_names')) if (a.local_language_id === SPANISH) abilityNames.set(a.ability_id, a.name);
const ability = new Map();
for (const a of csv('pokemon_abilities')) if (a.slot === '1') ability.set(+a.pokemon_id, abilityNames.get(a.ability_id));

const moveNames = new Map();
for (const m of csv('move_names')) if (m.local_language_id === SPANISH) moveNames.set(m.move_id, m.name);
// Sin sentido como golpe propio: autodestrucción, movimientos Z y Dinamax, golpes que fallan sin condición previa
const SKIP = new Set(['120', '153', '802', '165', '138', '264', '248', '353', '117', '68', '243', '894', '374', '363', '206', '173', '255']);
const moves = new Map();
for (const m of csv('moves')) {
  if (+m.id > 9999 || (+m.id >= 622 && +m.id <= 658) || (+m.id >= 695 && +m.id <= 703) || (+m.id >= 757 && +m.id <= 774)) continue;
  if (!+m.power || SKIP.has(m.id) || !moveNames.has(m.id)) continue;
  moves.set(m.id, {
    id: m.id,
    name: moveNames.get(m.id),
    type: TYPES[+m.type_id],
    power: +m.power,
    phys: m.damage_class_id === '2',
  });
}
const learned = new Map();
for (const row of fs.readFileSync(path.join(srcDir, 'pokemon_moves.csv'), 'utf8').split('\n')) {
  const [pid, , mid] = row.split(',');
  const m = moves.get(mid);
  if (!m) continue;
  if (!learned.has(+pid)) learned.set(+pid, new Set());
  learned.get(+pid).add(m);
}

const closest = (list, target) => list.sort((a, b) => Math.abs(a.power - target) - Math.abs(b.power - target) || +a.id - +b.id)[0];

function pickMoves(id, stage, last) {
  const type = types.get(id)[0];
  const all = [...(learned.get(id) || [])];
  const own = all.filter((m) => m.type === type);
  const aim = stage === last ? 85 : 60;
  const phys = closest(own.filter((m) => m.phys && m.power <= 100), aim) || closest(all.filter((m) => m.phys && m.power <= 100), aim);
  const spec = closest(own.filter((m) => !m.phys && m.power <= 100), aim) || closest(all.filter((m) => !m.phys && m.power <= 100), aim);
  const st = stats.get(id);
  const wantsPhys = st[1] >= st[3];
  const used = (m) => m === phys || m === spec;
  const strong = (l) => l.filter((m) => !used(m)).sort((a, b) => b.power - a.power || +a.id - +b.id)[0];
  const ult = strong(own.filter((m) => m.phys === wantsPhys)) || strong(own) || strong(all.filter((m) => m.phys === wantsPhys)) || strong(all);
  return { phys, spec, ult };
}

// Cuatro ataques de maestría: dos físicos y dos especiales, de tipos variados
function pickLearnset(id, taken) {
  const own = types.get(id);
  const out = [];
  const seen = new Set();
  for (const [phys, aim] of [[true, 80], [false, 85], [true, 95], [false, 100]]) {
    const pool = [...(learned.get(id) || [])].filter(
      (m) => m.phys === phys && m.power <= 130 && !taken.has(m.name) && !out.includes(m) && !seen.has(m.type)
    );
    const second = own[1] && pool.filter((m) => m.type === own[1]);
    const m = (second?.length && closest(second, aim)) || closest(pool, aim);
    if (m) {
      out.push(m);
      seen.add(m.type);
    }
  }
  return out.map((m) => [m.name, m.phys ? 0 : 1, m.type]);
}

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

function stageRow(id, key, stage, last, statId = id, name = null) {
  const p = pokemon.get(statId);
  const st = stats.get(statId);
  const t = types.get(statId);
  const { phys, spec, ult } = pickMoves(statId, stage, last);
  const flat = [clamp(st[0], 30, 165), ...st.slice(1, 5).map((v) => clamp(v, 25, 155)), clamp(st[5], 30, 135)];
  return [
    key, id, name || names.get(id), t[0], t[1] || 0, flat, +p.height, +p.weight,
    ability.get(statId) || 'Instinto', phys?.name || 'Placaje', spec?.name || 'Rapidez', ult?.name || 'Giga Impacto', ult?.phys ? 1 : 0,
  ];
}

const keyOf = (id) => species.get(id).identifier.replace(/-/g, '_');
const children = (id) => [...species.values()].filter((s) => +s.evolves_from_species_id === id).map((s) => +s.id);
const depth = (id) => (+species.get(id).evolves_from_species_id ? 1 + depth(+species.get(id).evolves_from_species_id) : 0);
const bst = (id) => stats.get(id).reduce((a, b) => a + b, 0);

const lines = [];
const LYCANROC = [[745, 'lycanroc', 745, 'Lycanroc Diurno'], [745, 'lycanroc_night', 10126, 'Lycanroc Nocturno'], [745, 'lycanroc_dusk', 10152, 'Lycanroc Crepuscular']];

function addLine(startId) {
  const ids = [startId];
  let options = [];
  for (;;) {
    const next = children(ids[ids.length - 1]).filter((c) => !REGIONAL.has(c) && !handmade.has(c));
    if (next.length === 1 && next[0] !== 745) ids.push(next[0]);
    else {
      options = next;
      break;
    }
  }
  const last = ids.length - 1;
  const s = species.get(startId);
  const stages = ids.map((id, i) => stageRow(id, keyOf(id), i, options.length ? i + 1 : last));
  const finalId = ids[last];
  const taken = new Set(stages.flatMap((r) => [r[9], r[10], r[11]]));
  lines.push({
    id: keyOf(finalId),
    stages,
    base: Math.min(2, depth(startId)),
    legendary: s.is_legendary === '1' || s.is_mythical === '1' ? 1 : 0,
    learn: pickLearnset(finalId, taken),
    evo: options[0] === 745 ? LYCANROC.map((l) => l[1]) : options.map(keyOf),
  });
  for (const o of options) {
    if (o === 745) {
      for (const [dex, key, pid, name] of LYCANROC) {
        const row = stageRow(dex, key, 1, 1, pid, name);
        lines.push({ id: key, stages: [row], base: 1, legendary: 0, learn: pickLearnset(pid, new Set([row[9], row[10], row[11]])), evo: [] });
      }
    } else addLine(o);
  }
}

for (const s of species.values()) {
  const id = +s.id;
  if (handmade.has(id)) continue;
  const parent = +s.evolves_from_species_id;
  if (!parent || handmade.has(parent) || REGIONAL.has(id)) addLine(id);
}

const rows = lines.map((l) => JSON.stringify([l.id, l.base, l.legendary, l.stages, l.learn, l.evo]));
fs.writeFileSync(
  path.join(root, 'src/data/species.js'),
  `// Generado por scripts/build-species.mjs: no editar a mano.
// Línea: [id, fase inicial, legendario, fases, ataques de maestría, evoluciones posibles]
// Fase: [id, dex, nombre, tipo, tipo 2, [hp, atk, def, spa, spd, spe], altura dm, peso hg, habilidad, físico, especial, ultimate, ¿ultimate físico?]
export const SPECIES_LINES = [
${rows.join(',\n')},
];
`
);
const total = lines.reduce((a, l) => a + l.stages.length, 0);
console.log(`${lines.length} líneas, ${total} formas; sin nombre: ${lines.flatMap((l) => l.stages).filter((r) => !r[2]).length}`);
console.log('BST finales', [400, 450, 500, 550, 600].map((lim) => lines.filter((l) => !l.legendary && bst(l.stages.at(-1)[1]) < lim).length));

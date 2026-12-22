// Mega, Primigenias y Gigamax oficiales (datos de PokeAPI) -> src/data/transforms.js + lista de arte para las hojas.
// Uso: node scripts/build-transforms.mjs select <csvDir> <trackerDir> <salida.json>   lista qué arte hace falta
//      node scripts/build-transforms.mjs emit <salida.json> <icDir> <spriteDir>       escribe las tablas y la lista de arte
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const { ALL_POKEMON_FORMS } = await import(`file:///${path.join(root, 'src/data/pokemon.js').replace(/\\/g, '/')}`);
const [mode, a, b, c] = process.argv.slice(2);

// Ya existen con arte propio hecho a mano: no se vuelven a generar
const HAND_MADE = new Set([
  'venusaur_mega', 'charizard_mega', 'blastoise_mega', 'alakazam_mega', 'gengar_mega', 'mewtwo_mega', 'scizor_mega',
  'sceptile_mega', 'blaziken_mega', 'gardevoir_mega', 'metagross_mega', 'rayquaza_mega', 'garchomp_mega', 'lucario_mega',
  'greninja_ash', 'swampert_mega', 'tyranitar_mega', 'salamence_mega', 'gyarados_mega', 'ampharos_mega', 'aggron_mega',
  'kyogre_primal', 'groudon_primal', 'pikachu_gmax', 'charizard_gmax', 'venusaur_gmax', 'blastoise_gmax', 'machamp_gmax',
  'gengar_gmax',
]);
// Si una especie tiene varias megas se usa esta (las demás quedan fuera)
const PREFERRED = new Set([
  'charizard-mega-x', 'mewtwo-mega-y', 'raichu-mega-x', 'absol-mega', 'garchomp-mega', 'lucario-mega', 'meowstic-male-mega',
  'tatsugiri-curly-mega', 'magearna-mega', 'toxtricity-amped-gmax', 'urshifu-single-strike-gmax',
]);
const MULTI = new Set(['charizard', 'mewtwo', 'raichu', 'absol', 'garchomp', 'lucario', 'meowstic', 'tatsugiri', 'magearna', 'toxtricity', 'urshifu']);

const csv = (dir, f) => {
  const [h, ...r] = fs.readFileSync(path.join(dir, f), 'utf8').trim().split('\n').map((l) => l.trim().split(','));
  return r.map((x) => Object.fromEntries(h.map((k, i) => [k, x[i]])));
};

function targets(csvDir, tracker) {
  const out = [];
  for (const p of csv(csvDir, 'pokemon.csv')) {
    const m = p.identifier.match(/^(.+?)-(mega-[xyz]|mega|primal|gmax)$|^(.+?)-(.+)-(mega|gmax)$/);
    if (!m || /eternamax/.test(p.identifier)) continue;
    const kind = /gmax$/.test(p.identifier) ? 'gigamax' : /primal$/.test(p.identifier) ? 'primal' : 'mega';
    const species = p.identifier.replace(/-(mega-[xyz]|mega|primal|gmax)$/, '').replace(/-(male|female|curly|droopy|stretchy|amped|low-key|single-strike|rapid-strike|original)$/, '');
    if (MULTI.has(species) && !PREFERRED.has(p.identifier)) continue;
    const letter = (p.identifier.match(/mega-([xyz])$/) || [])[1]?.toUpperCase() || '';
    const dex = Number(p.species_id);
    const base = ALL_POKEMON_FORMS.find((f) => Number(f.dex.slice(1)) === dex && !/_(night|dusk)$/.test(f.id));
    if (!base) continue;
    const suffix = kind === 'gigamax' ? 'gmax' : kind === 'primal' ? 'primal' : letter ? `mega_${letter.toLowerCase()}` : 'mega';
    const id = `${base.id}_${suffix}`;
    const lineMates = ALL_POKEMON_FORMS.filter((f) => f.lineId === base.lineId);
    const form = tracker && Object.entries(tracker[String(dex).padStart(4, '0')]?.subgroups || {}).find(([k, v]) => {
      const n = (v.name || '').toLowerCase();
      return k !== '0000' && (kind === 'gigamax' ? n.startsWith('gigantamax') : kind === 'primal' ? n === 'primal' : letter ? n === `mega_${letter.toLowerCase()}` : n === 'mega');
    });
    out.push({
      id, baseId: base.id, dex, api: Number(p.id), kind, letter, hand: HAND_MADE.has(id) || (id === 'charizard_mega_x' && HAND_MADE.has('charizard_mega')),
      folder: form?.[0] || null, animated: Boolean(form && form[1].sprite_complete > 0 && Object.keys(form[1].sprite_files || {}).length),
      last: lineMates[lineMates.length - 1].id === base.id,
    });
  }
  return out;
}

if (mode === 'select') {
  const tracker = JSON.parse(fs.readFileSync(path.join(b, 'tracker.json'), 'utf8'));
  const list = targets(a, tracker);
  fs.writeFileSync(c, JSON.stringify(list, null, 1));
  console.log(list.length, 'formas;', list.filter((t) => t.hand).length, 'ya hechas;', list.filter((t) => t.animated).length, 'animadas');
} else if (mode === 'emit') {
  const list = JSON.parse(fs.readFileSync(a, 'utf8'));
  const art = [];
  const rows = [];
  for (const t of list) {
    const base = ALL_POKEMON_FORMS.find((f) => f.id === t.baseId);
    const spriteId = t.hand ? (t.id === 'charizard_mega_x' ? 'charizard_mega' : t.id) : t.id;
    const hasStatic = fs.existsSync(path.join(b, 'n', `${t.api}.png`));
    const hasArt = t.hand || t.animated || hasStatic;
    if (!t.hand && hasArt) art.push({ id: spriteId, baseId: t.baseId, dex: t.dex, folder: t.animated ? t.folder : null, api: t.api });
    const title = t.kind === 'gigamax' ? `${base.name} Gigamax` : t.kind === 'primal' ? `${base.name} Primigenio` : `Mega ${base.name}${t.letter ? ' ' + t.letter : ''}`;
    // [forma, tipo, sprite (o la forma base si no hay arte), id de PokeAPI, título]
    rows.push([t.baseId, t.kind, hasArt ? spriteId : t.baseId, t.api, title]);
  }
  fs.writeFileSync(
    path.join(root, 'src/data/transforms.js'),
    `// Generado por scripts/build-transforms.mjs a partir de PokeAPI: no editar a mano.\n// [forma que se transforma, tipo, sprite, id de PokeAPI, título]\nexport const OFFICIAL_TRANSFORMS = ${JSON.stringify(rows)};\n`
  );
  fs.writeFileSync(path.join(root, 'scripts/transform-art.json'), JSON.stringify(art));
  console.log(rows.length, 'transformaciones;', art.length, 'hojas nuevas;', rows.filter((r) => r[2] === r[0]).length, 'sin arte propio');
}

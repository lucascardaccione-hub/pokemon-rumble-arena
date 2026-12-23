import { TUNING } from './balanceTuning.js';

// Ajustes de balance: el Pokémon más fuerte sigue siendo favorito, pero el más débil puede pelearla.

const HANDICAP = 0.65; // 0 = sin ayuda al débil, 1 = fuerzas igualadas
const BEST_STAT_BLEND = 0.5; // cuánto aprovecha su mejor estadística ofensiva y su defensa media
const MIN_OFFENSE = 60; // nadie pega como si su ataque fuera casi nulo
const SPECIAL_BOOST = 1.45;
const HP_MEAN = 1924;
const HP_SPREAD = 0.7; // acerca la vida de todos al promedio

export const FURY_ULT_THRESHOLD = 0.5; // tras perder una ronda, la Ulti despierta a media vida
export const ULT_THRESHOLD = 0.25;

// La ventaja de tipo pesa un 35% de lo que anuncia el cartel
export const typeDamage = (mult) => 1 + (mult - 1) * 0.35;

// Duelos que se quieren parejos aunque el resto de los n?meros no lo den (ventaja de `a` sobre `b`)
export const PAIR = { gotenks: { mewtwo: 1.036 }, sasuke: { mewtwo: 1.035, gotenks: 0.99 } };

export const powerOf = (stats) =>
  stats ? stats.hp + stats.atk + stats.def + stats.spa + stats.spd + stats.spe : 500;

export const balancedHp = (hp) => HP_MEAN * Math.pow(hp / HP_MEAN, HP_SPREAD);

const blend = (own, other) => own + (other - own) * BEST_STAT_BLEND;

// Multiplicador de daño de `attacker` sobre `defender` según sus estadísticas
export function damageRatio(attacker, defender, category) {
  const a = attacker?.data?.baseStats;
  const d = defender?.data?.baseStats;
  if (!a || !d) return 1;
  const special = category === 'special';
  const own = special ? a.spa : a.atk;
  const offense = Math.max(MIN_OFFENSE, blend(own, Math.max(a.atk, a.spa)));
  const defense = blend(special ? d.spd : d.def, (d.def + d.spd) / 2);
  let ratio = Math.pow(offense / (special ? 96 : 90), 0.57) * Math.pow(76 / defense, 0.32);
  if (special) ratio *= SPECIAL_BOOST;
  // Los jefes quedan fuera del hándicap: tienen que sentirse jefes
  if (attacker !== defender && !attacker.isBoss && !defender.isBoss) {
    ratio *= Math.min(1.8, Math.max(0.6, Math.pow(powerOf(d) / powerOf(a), HANDICAP)));
    // Ajuste propio de cada personaje (calibrado con combates simulados)
    ratio *= (TUNING[attacker.data.id] || 1) / (TUNING[defender.data.id] || 1);
  }
  ratio *= (PAIR[attacker.data.id]?.[defender.data.id] || 1) / (PAIR[defender.data.id]?.[attacker.data.id] || 1);
  return ratio;
}

// Monedas extra por ganar contra rivales bastante más fuertes
export function upsetBonus(powerGap) {
  return powerGap >= 40 ? Math.min(120, Math.round((powerGap * 0.8) / 5) * 5) : 0;
}

export const STREAK_EVERY = 3;
export const STREAK_BONUS = 50;

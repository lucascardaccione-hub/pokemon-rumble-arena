// Modo Cup: torneo de eliminación directa. Ocho participantes, el que pierde queda afuera.
// Participante: { pokeId, isShiny, build, isPlayer }. Cruce: { a, b, wins, winner } con winner null | 0 (a) | 1 (b).

import { getPokemonById, getTypeMultiplier } from '../data/pokemon.js';

export const CUP_SIZE = 8;
export const CUP_ROUNDS = ['Cuartos de final', 'Semifinal', 'Final'];
export const CUP_COINS = [80, 130, 400]; // por ganar cada fase

const DIFFS = ['easy', 'normal', 'hard'];

const makeMatch = (a, b) => ({ a, b, wins: [0, 0], winner: null });
const winnerOf = (m) => (m.winner === null ? null : m.winner === 0 ? m.a : m.b);

export function createCup(entrants, stageIds) {
  const pairs = [];
  for (let i = 0; i < CUP_SIZE; i += 2) pairs.push(makeMatch(entrants[i], entrants[i + 1]));
  const stages = [...stageIds].sort(() => Math.random() - 0.5);
  return {
    rounds: [pairs, [makeMatch(null, null), makeMatch(null, null)], [makeMatch(null, null)]],
    stages, // un estadio por cruce, sin repetir dentro de una misma fase
    player: entrants.find((e) => e.isPlayer) || null,
    current: null, // el cruce que se está peleando
  };
}

export const cupChampion = (cup) => winnerOf(cup.rounds[2][0]);

export function roundOf(cup, match) {
  return cup.rounds.findIndex((r) => r.includes(match));
}

export function stageOf(cup, match) {
  const round = roundOf(cup, match);
  return cup.stages[(round * 4 + cup.rounds[round].indexOf(match)) % cup.stages.length];
}

// La CPU juega mejor a medida que avanza el torneo
export function difficultyOf(round, base) {
  return DIFFS[Math.min(DIFFS.length - 1, DIFFS.indexOf(base) + round)];
}

export function isPlayerOut(cup) {
  return cup.rounds.flat().some((m) => m.winner !== null && cup.player && [m.a, m.b].includes(cup.player) && winnerOf(m) !== cup.player);
}

// El próximo cruce para pelear o mirar: el del jugador o, si solo mira, el primero pendiente
export function nextMatch(cup) {
  const pending = cup.rounds.flat().filter((m) => m.a && m.b && m.winner === null);
  return cup.player ? pending.find((m) => m.a === cup.player || m.b === cup.player) || null : pending[0] || null;
}

export function recordResult(cup, match, winner, wins) {
  match.winner = winner;
  match.wins = wins;
  const round = roundOf(cup, match);
  if (round === cup.rounds.length - 1) return;
  const idx = cup.rounds[round].indexOf(match);
  cup.rounds[round + 1][idx >> 1][idx % 2 ? 'b' : 'a'] = winnerOf(match);
}

function strength(me, rival) {
  const p = getPokemonById(me.pokeId);
  const r = getPokemonById(rival.pokeId);
  return (1 + 0.35 * (p.evoStage || 0)) * getTypeMultiplier(p.type, r.type, r.secondaryType);
}

// Cruce que nadie pelea ni mira: tiene ventaja el más evolucionado y el de mejor tipo, pero puede haber sorpresa
export function simulateMatch(cup, match, roundsToWin) {
  const a = strength(match.a, match.b);
  const b = strength(match.b, match.a);
  const winner = Math.random() < a / (a + b) ? 0 : 1;
  const wins = [0, 0];
  wins[winner] = roundsToWin;
  wins[1 - winner] = Math.floor(Math.random() * roundsToWin);
  recordResult(cup, match, winner, wins);
}

// Al terminar la pelea del jugador se resuelve el resto de su fase; si quedó afuera, la copa sigue sin él hasta el final
export function resolveOthers(cup, roundsToWin) {
  if (!cup.player) return;
  for (const round of cup.rounds) {
    for (const m of round) {
      if (m.a && m.b && m.winner === null && m.a !== cup.player && m.b !== cup.player) simulateMatch(cup, m, roundsToWin);
    }
    if (!isPlayerOut(cup) && round.some((m) => m.winner === null)) return;
  }
}

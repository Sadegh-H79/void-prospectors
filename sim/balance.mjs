// Balance simulator: plays thousands of bot games and reports how each card
// shape, charter kind, captain, contract and seat performs.
// Usage: node sim/balance.mjs [games=3000] [modules=none|all|events|captains|contracts|citadels]
// (several modules: e.g. contracts,citadels)

import { CARDS, CHARTERS, SHAPES, COLORS, CONTRACTS } from '../js/cards.js';
import { createGame, applyAction, score, waitingOn } from '../js/engine.js';
import { botAction, BOT_LEVELS } from '../js/bot.js';

const GAMES = +(process.argv[2] || 3000);
const MODS = process.argv[3] || 'none';
const modules = {
  events: MODS === 'all' || MODS.includes('events'),
  captains: MODS === 'all' || MODS.includes('captains'),
  contracts: MODS === 'all' || MODS.includes('contracts'),
  citadels: MODS === 'all' || MODS.includes('citadels'),
};

function mulberry(seed) {
  return () => {
    let t = (seed = (seed + 0x6d2b79f5) >>> 0);
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const shapeKey = c => `T${c.tier}#${c.shape}`;
const stats = {
  games: 0, stuck: 0, rounds: 0, byN: {},
  seatWins: {}, // `${n}-${seatFromStart}`
  shapes: {}, // key -> {seen, bought, winnerBought, boughtTurnSum, buyerN}
  colorsWin: Object.fromEntries(COLORS.map(c => [c, { bought: 0, win: 0 }])),
  charterKinds: { '3+3': { claims: 0, win: 0, avail: 0 }, '3+2+2': { claims: 0, win: 0, avail: 0 }, '3+3+2': { claims: 0, win: 0, avail: 0 } },
  captains: {}, contracts: {}, citadels: {}, backstop: 0, scores: [], pointsFrom: { cards: 0, charters: 0, bonus: 0 },
};
for (const c of CARDS) stats.shapes[shapeKey(c)] ??= { pts: c.points, cost: Object.values(c.cost).reduce((a, b) => a + b, 0), seen: 0, bought: 0, winnerBought: 0, nSum: 0 };

const rand = mulberry(12345);
for (let g = 0; g < GAMES; g++) {
  const n = 2 + (g % 3);
  const level = 'normal';
  const players = Array.from({ length: n }, (_, i) => ({ name: `Bot${i}` }));
  const state = createGame({ players, settings: { target: 15, modules }, seed: (rand() * 2 ** 32) >>> 0 });
  const seen = new Set();
  const markSeen = () => { for (const t of [1, 2, 3]) for (const id of state.market[t]) if (id != null) seen.add(id); };
  markSeen();
  let steps = 0;
  const signedAt = {};
  while (state.phase !== 'over' && steps < 3000) {
    const pi = waitingOn(state)[0];
    const act = botAction(state, pi, { ...BOT_LEVELS[level], rand });
    const err = applyAction(state, pi, act);
    if (err) {
      // Fall back: should never happen; record and break.
      console.error('Bot made illegal move:', err, JSON.stringify(act), state.phase);
      stats.stuck++;
      break;
    }
    markSeen();
    state.players.forEach((p, i) => { for (const id of p.contracts) signedAt[i + id] ??= state.round; });
    steps++;
  }
  if (state.phase !== 'over') { stats.stuck++; continue; }
  stats.games++;
  stats.rounds += state.round;
  (stats.byN[n] ??= { games: 0, rounds: 0, top: 0 }).games++;
  stats.byN[n].rounds += state.round;
  const winners = new Set(state.winners);
  stats.cardsAll = (stats.cardsAll || 0) + state.players.reduce((a, p) => a + p.cards.length, 0) / n;
  stats.cardsWin = (stats.cardsWin || 0) + state.players[state.winners[0]].cards.length;
  const wshare = 1 / state.winners.length;
  state.players.forEach((p, i) => {
    const seat = (i - state.startPlayer + n) % n;
    const k = `${n}p seat ${seat + 1}`;
    (stats.seatWins[k] ??= { games: 0, win: 0 }).games++;
    if (winners.has(i)) stats.seatWins[k].win += wshare;
    stats.byN[n].top += winners.has(i) ? score(state, p) * wshare : 0;
    for (const id of p.cards) {
      const s = stats.shapes[shapeKey(CARDS[id])];
      s.bought++; s.nSum += n;
      if (winners.has(i)) s.winnerBought += wshare;
      stats.colorsWin[CARDS[id].color].bought++;
      if (winners.has(i)) stats.colorsWin[CARDS[id].color].win += wshare;
      stats.pointsFrom.cards += CARDS[id].points;
    }
    for (const id of p.charters) {
      const k2 = stats.charterKinds[['3+3', '3+2+2', '3+3+2'][Math.floor(id / 5)]];
      k2.claims++; if (winners.has(i)) k2.win += wshare;
      stats.pointsFrom.charters += 3;
    }
    for (const id of p.contracts) {
      const c = (stats.contracts[id] ??= { offered: 0, claims: 0, win: 0, nSum: 0, roundSum: 0 });
      c.claims++; c.nSum += n; c.roundSum += signedAt[i + id] || state.round; if (winners.has(i)) c.win += wshare;
    }
    stats.pointsFrom.bonus += p.bonusPts;
    if (p.citadel) {
      const key = p.citadel.startsWith('col-') ? 'colour' : p.citadel;
      const c = (stats.citadels[key] ??= { offered: 0, founded: 0, win: 0 });
      c.founded++; if (winners.has(i)) c.win += wshare;
    }
    if (p.captain) {
      const c = (stats.captains[p.captain] ??= { games: 0, win: 0, nSum: 0 });
      c.games++; c.nSum += n; if (winners.has(i)) c.win += wshare;
    }
  });
  for (const k of state.contracts) (stats.contracts[k.id] ??= { offered: 0, claims: 0, win: 0, nSum: 0, roundSum: 0 }).offered++;
  for (const id of state.citadels || []) (stats.citadels[id.startsWith('col-') ? 'colour' : id] ??= { offered: 0, founded: 0, win: 0 }).offered++;
  if (modules.citadels && !state.players.some(p => p.citadel)) stats.backstop++;
  for (const id of seen) stats.shapes[shapeKey(CARDS[id])].seen++;
}

const pct = x => (100 * x).toFixed(1) + '%';
console.log(`\n=== ${stats.games} games, modules=${MODS}, stuck=${stats.stuck} ===`);
for (const [n, s] of Object.entries(stats.byN)) console.log(`${n} players: avg rounds ${(s.rounds / s.games).toFixed(1)}, winner avg score ${(s.top / s.games).toFixed(1)}`);
console.log(`cards per player ${(stats.cardsAll / stats.games).toFixed(1)}, winner ${(stats.cardsWin / stats.games).toFixed(1)}`);
console.log('\nSeat win rates (seat 1 = start player):');
for (const [k, s] of Object.entries(stats.seatWins).sort()) console.log(`  ${k}: ${pct(s.win / s.games)}`);
console.log('\nCard shapes (5 cards each). buy% = bought when seen; winEdge = share of buys by the winner vs fair share:');
console.log('  shape   pts cost  buy%   winEdge');
for (const [k, s] of Object.entries(stats.shapes)) {
  const fair = s.bought ? s.bought / (s.nSum / s.bought) : 0; // expected winner buys if random
  const edge = s.bought ? s.winnerBought / fair : 0;
  console.log(`  ${k.padEnd(7)} ${String(s.pts).padStart(3)} ${String(s.cost).padStart(4)}  ${pct(s.bought / Math.max(1, s.seen)).padStart(6)}  ${edge.toFixed(2)}`);
}
console.log('\nColours (should be even):');
for (const [c, s] of Object.entries(stats.colorsWin)) console.log(`  ${c.padEnd(8)} bought ${s.bought}`);
console.log('\nCharter kinds: claims per game, winner share');
for (const [k, s] of Object.entries(stats.charterKinds)) console.log(`  ${k}: ${(s.claims / stats.games).toFixed(2)}/game, winner ${pct(s.win / Math.max(1, s.claims))}`);
if (Object.keys(stats.captains).length) {
  console.log('\nCaptains: win rate vs fair');
  for (const [k, s] of Object.entries(stats.captains)) {
    const fair = s.games / (s.nSum / s.games);
    console.log(`  ${k.padEnd(14)} games ${String(s.games).padStart(5)}  win ${pct(s.win / s.games)}  edge ${(s.win / fair).toFixed(2)}`);
  }
}
if (Object.keys(stats.contracts).length) {
  console.log('\nContracts: signers per game it was offered, share of signers who won');
  console.log('  (edge = signer win rate vs fair share; round = average round it was signed)');
  for (const [k, s] of Object.entries(stats.contracts)) console.log(`  ${k.padEnd(12)} ${(s.claims / Math.max(1, s.offered)).toFixed(2)}/game  winner ${pct(s.win / Math.max(1, s.claims))}  edge ${(s.win / Math.max(1, s.claims) * s.nSum / Math.max(1, s.claims)).toFixed(2)}  round ${(s.roundSum / Math.max(1, s.claims)).toFixed(1)}`);
}
if (Object.keys(stats.citadels).length) {
  console.log('\nCitadels: founders per game it was offered, share of founders who won');
  for (const [k, s] of Object.entries(stats.citadels)) console.log(`  ${k.padEnd(10)} offered ${String(s.offered).padStart(5)}  founded ${(s.founded / Math.max(1, s.offered)).toFixed(2)}/game  won ${pct(s.win / Math.max(1, s.founded))}`);
  console.log(`  games ended by the ${'points backstop'}: ${pct(stats.backstop / Math.max(1, stats.games))}`);
}
const tp = Object.values(stats.pointsFrom).reduce((a, b) => a + b, 0);
console.log('\nWhere points come from:', Object.entries(stats.pointsFrom).map(([k, v]) => `${k} ${pct(v / tp)}`).join(', '));

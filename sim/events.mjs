// Cosmic Events simulator: plays bot games with the Events module and measures,
// for every event, how much a turn under it is worth compared with a quiet turn
// (power), and how much more the player who gets two turns in the event's window
// gains than everyone else (swing). Usage: node sim/events.mjs [games=3000]

import { CARDS, EVENTS, TOKEN_TYPES } from '../js/cards.js';
import { createGame, applyAction, score, waitingOn, tokenTotal } from '../js/engine.js';
import { botAction, BOT_LEVELS } from '../js/bot.js';

const GAMES = +(process.argv[2] || 3000);
function mulberry(seed) {
  return () => {
    let t = (seed = (seed + 0x6d2b79f5) >>> 0);
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const rand = mulberry(777);

// A turn's value in points: points scored, plus each new card's lasting bonus,
// plus tokens gained (a token is worth about a third of a point).
const worth = (s, p) => score(s, p) + p.cards.length * 0.75 + tokenTotal(p) * 0.3 + p.reserved.length * 0.3;

const ev = Object.fromEntries(EVENTS.map(e => [e.id, { turns: 0, value: 0, windows: 0, swing: 0, doubleWins: 0, doubleGames: 0 }]));
let games = 0, rounds = 0, allTurns = 0, allValue = 0;
for (let g = 0; g < GAMES; g++) {
  const n = 2 + (g % 3);
  const s = createGame({ players: Array.from({ length: n }, (_, i) => ({ name: 'B' + i })), settings: { target: 15, modules: { events: true, captains: false, contracts: false } }, seed: (rand() * 2 ** 32) >>> 0 });
  const windows = []; // { event, gains: [per player], turnsBy: [count] }
  let win = { event: s.event, gains: Array(n).fill(0), turnsBy: Array(n).fill(0) };
  let steps = 0;
  while (s.phase !== 'over' && steps++ < 4000) {
    const pi = waitingOn(s)[0];
    const before = worth(s, s.players[pi]);
    const evNow = s.event;
    const turnBefore = s.turnCount;
    const err = applyAction(s, pi, botAction(s, pi, { ...BOT_LEVELS.normal, rand }));
    if (err) { console.error(err); break; }
    if (s.turnCount !== turnBefore || s.phase === 'over') {
      const gain = worth(s, s.players[pi]) - before;
      ev[evNow].turns++; ev[evNow].value += gain; allTurns++; allValue += gain;
      win.gains[pi] += gain; win.turnsBy[pi]++;
      if (s.event !== evNow || s.phase === 'over') {
        if (s.phase !== 'over') windows.push(win);
        win = { event: s.event, gains: Array(n).fill(0), turnsBy: Array(n).fill(0) };
      }
    } else {
      // discard / charter choice mid-turn: count it in the same turn
      const gain = worth(s, s.players[pi]) - before;
      ev[evNow].value += gain; allValue += gain; win.gains[pi] += gain;
    }
  }
  if (s.phase !== 'over') continue;
  games++; rounds += s.round;
  for (const w of windows) {
    const dbl = w.turnsBy.findIndex(t => t >= 2);
    if (dbl < 0) continue;
    const others = w.gains.filter((_, i) => i !== dbl);
    const e = ev[w.event];
    e.windows++;
    e.swing += w.gains[dbl] / 2 - others.reduce((a, b) => a + b, 0) / others.length;
    e.doubleGames++; if (s.winners.includes(dbl)) e.doubleWins += 1 / s.winners.length;
  }
}
const base = allValue / allTurns;
const calm = (ev.calm.value + ev.calm2.value) / (ev.calm.turns + ev.calm2.turns);
console.log(`${games} games, avg rounds ${(rounds / games).toFixed(1)}, average turn value ${base.toFixed(2)}, quiet turn ${calm.toFixed(2)}`);
console.log('event           turns   value/turn  power vs quiet   per-turn swing for the player with the extra turn');
for (const e of EVENTS) {
  const s = ev[e.id];
  const v = s.value / s.turns;
  console.log(`  ${e.id.padEnd(13)} ${String(s.turns).padStart(6)}   ${v.toFixed(2).padStart(6)}     ${((v / calm - 1) * 100).toFixed(0).padStart(4)}%          ${(s.swing / Math.max(1, s.windows)).toFixed(2).padStart(6)}`);
}

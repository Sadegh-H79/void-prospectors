// Void Prospectors: computer players. Used to fill empty seats and by the
// balance simulator. A greedy planner: value every reachable card, chase the
// best one, buy whatever is worth buying, block obvious wins.

import { COLORS, WILD, CARDS, CHARTERS } from './cards.js';
import {
  pairExtra,
  bonuses, score, effectiveCost, canAfford, tokenTotal, tokenLimit, reserveLimit,
  maxDifferent, takeTwoMin, hasAnyMove, charterShortfall, captainsLeft,
  citadelDef, citadelProgress, citadelMet, CITADEL_BACKSTOP,
} from './engine.js';

const citadelsOn = state => !!state.settings.modules?.citadels;

// The score this player is racing towards. With Citadels it is the points of
// the citadel that is closest, plus a little for each other bonus still missing.
function goalPoints(state, p) {
  if (!citadelsOn(state)) return state.settings.target;
  let best = CITADEL_BACKSTOP;
  for (const id of state.citadels) {
    const short = citadelProgress(state, p, id).filter(r => r.k !== 'pts').reduce((s, r) => s + Math.max(0, r.need - r.have), 0);
    best = Math.min(best, citadelDef(id).req.pts + short * 1.5);
  }
  return best;
}

// Whether building card `id` (or just having its points) ends the race for this player.
function winsWith(state, p, id) {
  if (!citadelsOn(state)) return score(state, p) + CARDS[id].points >= state.settings.target;
  if (p.citadel != null) return false;
  return state.citadels.some(cid => citadelMet(state, p, cid, id));
}

// Extra worth of a bonus of `color` for reaching a citadel.
function citadelWorth(state, p, b, color) {
  if (!citadelsOn(state) || p.citadel != null) return 0;
  let w = 0;
  const top = Math.max(...COLORS.map(c => b[c]));
  const low = Math.min(...COLORS.map(c => b[c]));
  for (const id of state.citadels) {
    const req = citadelDef(id).req;
    const short = citadelProgress(state, p, id).filter(r => r.k !== 'pts').reduce((s, r) => s + Math.max(0, r.need - r.have), 0);
    if (!short) continue;
    let helps = false;
    if (req.col && (req.col[color] || 0) > b[color]) helps = true;
    if (req.same && b[color] === top && top < req.same) helps = true;
    if (req.every && b[color] === low && low < req.every) helps = true;
    if (req.cards) helps = true;
    if (helps) w += 1.6 / (1 + short);
  }
  return w;
}

export const BOT_LEVELS = {
  easy: { noise: 1.2, reserveRate: 0.05, block: 0 },
  normal: { noise: 0.6, reserveRate: 0.12, block: 0.45 },
  hard: { noise: 0.08, reserveRate: 0.2, block: 1 },
};

// The balance simulators keep their own fixed level, so making the bots people
// play against easier or harder doesn't shift the numbers in BALANCE.md.
export const SIM_LEVEL = { noise: 0.35, reserveRate: 0.15, block: 0.6 };

export function botAction(state, pi, opts = {}) {
  const o = { ...BOT_LEVELS.normal, ...opts };
  const rnd = o.rand || Math.random;
  const p = state.players[pi];
  if (state.phase === 'captains') {
    const offer = captainsLeft(state);
    const pref = o.captainPref && offer.find(id => o.captainPref.includes(id));
    return { type: 'pickCaptain', id: pref || offer[Math.floor(rnd() * offer.length)] };
  }
  if (state.phase === 'discard') return { type: 'discard', tokens: chooseDiscard(state, pi, state.pending.count) };
  if (state.phase === 'charter') return { type: 'charter', id: state.pending.options[0] };
  if (state.phase === 'drift') return { type: 'drift', cardId: chooseDrift(state, pi, state.pending.tier) };
  if (state.phase === 'reserve') return chooseExtraReserve(state, pi);
  return chooseMain(state, pi, o, rnd);
}

// How soon and how much a card pays off for a player.
const utilOf = (state, p, id) => cardValue(state, p, bonuses(p), id) / turnsFor(gapOf(state, p, id).gap);

// Orbital Drift: send away the card that helps the next player most and us least.
function chooseDrift(state, pi, tier) {
  const p = state.players[pi], q = state.players[(pi + 1) % state.players.length];
  return state.market[tier].filter(id => id != null)
    .map(id => ({ id, s: utilOf(state, q, id) - utilOf(state, p, id) }))
    .sort((a, b) => b.s - a.s)[0].id;
}

// A second (or third) card in the same reserve action: take it when it is a
// strong card, but keep one reserve slot free.
function chooseExtraReserve(state, pi) {
  const p = state.players[pi];
  if (p.reserved.length >= reserveLimit(state, p) - 1) return { type: 'endReserve' };
  const best = visibleCards(state).filter(id => CARDS[id].tier >= 2)
    .map(id => ({ id, u: utilOf(state, p, id) })).sort((a, b) => b.u - a.u)[0];
  const held = Math.max(...p.reserved.map(r => utilOf(state, p, r.id)));
  return best && best.u >= held * 0.7 ? { type: 'reserve', cardId: best.id } : { type: 'endReserve' };
}

function visibleCards(state) {
  return [1, 2, 3].flatMap(t => state.market[t]).filter(id => id != null);
}

// How much one more bonus of `color` is worth to this player, in points.
function bonusWorth(state, p, b, color) {
  const myScore = score(state, p);
  const phase = Math.max(0.1, 1 - myScore / goalPoints(state, p));
  let demand = 0;
  for (const id of visibleCards(state)) {
    const c = CARDS[id];
    if (c.cost[color] > b[color]) demand += c.tier === 1 ? 0.6 : c.tier === 2 ? 1 : 1.3;
  }
  for (const r of p.reserved) if (r.id != null && CARDS[r.id].cost[color] > b[color]) demand += 1.5;
  let charters = 0;
  for (const id of state.charters) {
    const ch = CHARTERS[id];
    if (ch.req[color] > b[color]) charters += ch.points / (1 + charterShortfall(p, ch));
  }
  return phase * (0.25 + demand * 0.06) + charters * 0.3 + citadelWorth(state, p, b, color);
}

function cardValue(state, p, b, id) {
  const c = CARDS[id];
  return c.points + bonusWorth(state, p, b, c.color);
}

function gapOf(state, p, id) {
  const need = effectiveCost(state, p, CARDS[id]);
  const short = {};
  let total = 0;
  for (const col of COLORS) { short[col] = Math.max(0, need[col] - p.tokens[col]); total += short[col]; }
  return { short, gap: Math.max(0, total - p.tokens[WILD]) };
}

// Rough number of turns to get a card: collect ~2.6 useful tokens a turn, then buy.
const turnsFor = gap => 1 + gap / 2.6;

function chooseMain(state, pi, o, rnd) {
  const p = state.players[pi];
  if (p.captain === 'salvager' || p.captain === 'quartermaster') o = { ...o, reserveRate: Math.min(0.6, o.reserveRate * 3) };
  const b = bonuses(p);
  const mine = p.reserved.map(r => r.id).filter(id => id != null);
  const canReserve = p.reserved.length < reserveLimit(state, p);
  const options = [...visibleCards(state), ...mine].map(id => {
    const { short, gap } = gapOf(state, p, id);
    const value = cardValue(state, p, b, id) * (1 + o.noise * (rnd() - 0.5));
    return { id, short, gap, value, util: value / turnsFor(gap), reserved: mine.includes(id) };
  }).sort((x, y) => y.util - x.util);

  // 1. Buy now if it wins, or if the best affordable card is close to the best plan.
  const affordable = options.filter(x => x.gap === 0);
  const winning = affordable.filter(x => winsWith(state, p, x.id));
  if (winning.length) return { type: 'buy', cardId: winning.sort((x, y) => CARDS[y.id].points - CARDS[x.id].points)[0].id };
  const tgt = options[0];
  const crowded = tokenTotal(p) >= tokenLimit(state, p) - 2;
  if (affordable.length) {
    const best = affordable.sort((x, y) => y.value - x.value)[0];
    if (best === tgt || best.value >= tgt.util * 0.8 || crowded) return { type: 'buy', cardId: best.id };
  }

  // 2. Block an opponent who could buy a game-winning or big card next turn.
  if (o.block && canReserve && rnd() < o.block) {
    for (let k = 1; k < state.players.length; k++) {
      const q = state.players[(pi + k) % state.players.length];
      for (const id of visibleCards(state)) {
        const c = CARDS[id];
        if (winsWith(state, q, id) && canAfford(state, q, c)) return { type: 'reserve', cardId: id };
      }
    }
  }

  // 3. Reserve a valuable far-away card now and then to lock it and grab stardust.
  if (tgt && !tgt.reserved && tgt.gap >= 3 && CARDS[tgt.id].tier >= 2 && canReserve &&
      state.bank[WILD] > 0 && !crowded && rnd() < o.reserveRate) {
    return { type: 'reserve', cardId: tgt.id };
  }

  // 4. Collect crystals for the target (and the runner-up).
  const take = chooseTake(state, p, options[0], options[1], rnd);
  if (take) return { type: 'take', colors: take };

  // 5. Nothing useful to take: buy anything, or reserve for stardust.
  if (affordable.length) return { type: 'buy', cardId: affordable[0].id };
  if (canReserve && state.bank[WILD] > 0) {
    if (tgt && !tgt.reserved) return { type: 'reserve', cardId: tgt.id };
    for (const t of [3, 2, 1]) if (state.decks[t]?.length) return { type: 'reserve', tier: t };
  }
  const anyColor = COLORS.filter(c => state.bank[c] > 0).slice(0, 1);
  if (anyColor.length) return { type: 'take', colors: anyColor };
  if (canReserve) {
    const any = visibleCards(state)[0];
    if (any != null) return { type: 'reserve', cardId: any };
    for (const t of [3, 2, 1]) if (state.decks[t]?.length) return { type: 'reserve', tier: t };
  }
  return { type: 'pass' };
}

function chooseTake(state, p, tgt, second, rnd) {
  const room = tokenLimit(state, p) - tokenTotal(p);
  const useful = [];
  const push = (arr, c) => { if (!arr.includes(c) && state.bank[c] > 0) arr.push(c); };
  if (tgt) {
    const cols = COLORS.filter(c => tgt.short[c] > 0).sort((a, b) => tgt.short[b] - tgt.short[a]);
    // Two of one colour when that's all the target is missing.
    const avail = cols.filter(c => state.bank[c] > 0);
    if (avail.length === 1 && tgt.short[avail[0]] >= 2 && state.bank[avail[0]] >= takeTwoMin(state, p) && !pairExtra(p)) return [avail[0], avail[0]];
    // The Financier adds a crystal of another colour to a pair, which beats 3
    // different ones when the target needs fewer than 3 colours.
    if (pairExtra(p) && avail.length < 3) {
      const pair = avail.find(c => tgt.short[c] >= 2 && state.bank[c] >= takeTwoMin(state, p));
      const other = pair && [...avail, ...COLORS.filter(c => second?.short[c] > 0), ...COLORS].find(c => c !== pair && state.bank[c] > 0);
      if (pair) return other && room > 2 ? [pair, pair, other] : [pair, pair];
    }
    // A pair also brings Stardust during a Meteor Shower.
    if (state.event === 'meteor') {
      const pair = avail.find(c => tgt.short[c] >= 2 && state.bank[c] >= takeTwoMin(state, p));
      if (pair) return [pair, pair];
    }
    cols.forEach(c => push(useful, c));
  }
  if (second) COLORS.filter(c => second.short[c] > 0).sort((a, b) => second.short[b] - second.short[a]).forEach(c => push(useful, c));
  if (!useful.length) return null;
  const max = maxDifferent(state, p);
  const picks = useful.slice(0, max);
  // Top up with whatever the market wants most, if there's room to hold it.
  if (picks.length < max && room > picks.length) {
    const want = Object.fromEntries(COLORS.map(c => [c, 0]));
    for (const id of visibleCards(state)) for (const c of COLORS) want[c] += CARDS[id].cost[c];
    for (const c of COLORS.slice().sort((a, b) => want[b] - want[a] + (rnd() - 0.5))) {
      if (picks.length >= Math.min(max, room)) break;
      push(picks, c);
    }
  }
  return picks;
}

function chooseDiscard(state, pi, count) {
  const p = state.players[pi];
  const b = bonuses(p);
  // How badly each colour is needed by the cards this player could chase.
  const need = Object.fromEntries(COLORS.map(c => [c, 0]));
  const ids = [...visibleCards(state), ...p.reserved.map(r => r.id).filter(id => id != null)];
  for (const id of ids) for (const c of COLORS) need[c] += Math.max(0, CARDS[id].cost[c] - b[c]);
  const tokens = { ...p.tokens };
  const out = {};
  for (let k = 0; k < count; k++) {
    let worst = null, worstScore = Infinity;
    for (const c of COLORS) {
      if (tokens[c] <= 0) continue;
      const s = need[c] / (tokens[c] + 0.5);
      if (s < worstScore) { worstScore = s; worst = c; }
    }
    if (!worst) worst = WILD;
    tokens[worst]--;
    out[worst] = (out[worst] || 0) + 1;
  }
  return out;
}

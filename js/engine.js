// Void Prospectors: rules engine. Pure functions over a plain JSON state, so the
// same code runs in the host's browser, in every client (for previews) and in
// the Node balance simulator.

import { COLORS, WILD, TOKEN_TYPES, CARDS, CHARTERS, CAPTAINS, EVENTS, CONTRACTS } from './cards.js';

export const DEFAULT_SETTINGS = {
  target: 15,
  modules: { events: false, captains: false, contracts: false },
};

const BANK_SIZE = { 2: 4, 3: 5, 4: 7 };
const LOG_LIMIT = 80;

// ---------- random numbers (seeded, stored in the state) ----------

function rand(state) {
  let t = (state.rng = (state.rng + 0x6d2b79f5) >>> 0);
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}

function shuffle(state, arr) {
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(rand(state) * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

const zeroTokens = () => Object.fromEntries(TOKEN_TYPES.map(c => [c, 0]));

// ---------- setup ----------

export function createGame({ players, settings = DEFAULT_SETTINGS, seed = (Math.random() * 2 ** 32) >>> 0 }) {
  const n = players.length;
  if (n < 2 || n > 4) throw new Error('Void Prospectors needs 2 to 4 players');
  const mods = { ...DEFAULT_SETTINGS.modules, ...(settings.modules || {}) };
  const state = {
    rng: seed >>> 0,
    settings: { target: settings.target || 15, modules: mods },
    players: players.map(p => ({
      name: String(p.name || 'Prospector').slice(0, 24),
      tokens: zeroTokens(),
      cards: [],
      reserved: [],
      charters: [],
      contracts: [],
      captain: null,
      captainOffer: [],
      bonusPts: 0,
    })),
    bank: Object.fromEntries(TOKEN_TYPES.map(c => [c, c === WILD ? 5 : BANK_SIZE[n]])),
    decks: { 1: [], 2: [], 3: [] },
    market: { 1: [], 2: [], 3: [] },
    charters: [],
    contracts: [],
    eventDeck: [],
    event: null,
    startPlayer: 0,
    turn: 0,
    round: 1,
    turnCount: 0,
    phase: 'action',
    pending: null,
    finalRound: false,
    winners: null,
    log: [],
    lastAction: null,
  };

  for (const tier of [1, 2, 3]) {
    state.decks[tier] = shuffle(state, CARDS.filter(c => c.tier === tier).map(c => c.id));
    state.market[tier] = state.decks[tier].splice(0, 4);
  }
  state.charters = shuffle(state, CHARTERS.map(c => c.id)).slice(0, n + 1);
  if (mods.contracts) state.contracts = shuffle(state, CONTRACTS.map(c => c.id)).slice(0, 3).map(id => ({ id, owner: null }));
  if (mods.events) {
    state.eventDeck = shuffle(state, EVENTS.map(e => e.id));
    state.event = state.eventDeck.shift();
    state.eventTurns = n + 1;
  }
  state.startPlayer = Math.floor(rand(state) * n);
  state.turn = state.startPlayer;

  if (mods.captains) {
    fixOffers(state);
    state.phase = 'captains';
    log(state, null, 'Every captain chooses a commander.');
  } else {
    log(state, null, `${state.players[state.turn].name} launches first.`);
  }
  if (state.event) log(state, null, `Event: ${eventDef(state.event).name}. ${eventDef(state.event).text}`);
  return state;
}

// Deal each player two different captains to choose from.
function fixOffers(state) {
  const pool = shuffle(state, CAPTAINS.map(c => c.id));
  state.players.forEach((p, i) => { p.captainOffer = pool.slice(i * 2, i * 2 + 2); });
}

// ---------- lookups ----------

export const cardDef = id => CARDS[id];
export const charterDef = id => CHARTERS[id];
export const captainDef = id => CAPTAINS.find(c => c.id === id);
export const eventDef = id => EVENTS.find(e => e.id === id);
export const contractDef = id => CONTRACTS.find(c => c.id === id);

const hasCaptain = (p, id) => p.captain === id;
const eventIs = (state, id) => state.event === id;

export function bonuses(p) {
  const b = Object.fromEntries(COLORS.map(c => [c, 0]));
  for (const id of p.cards) b[CARDS[id].color]++;
  return b;
}

export const tokenTotal = p => TOKEN_TYPES.reduce((s, c) => s + p.tokens[c], 0);

export function score(state, p) {
  let s = p.bonusPts;
  for (const id of p.cards) s += CARDS[id].points;
  for (const id of p.charters) s += CHARTERS[id].points;
  for (const id of p.contracts) s += contractDef(id).points;
  return s;
}

export function tokenLimit(state, p) {
  return 10 + (hasCaptain(p, 'financier') ? 1 : 0) - (hasCaptain(p, 'miner') ? 3 : 0) - (eventIs(state, 'embargo') ? 2 : 0);
}

export function reserveLimit(state, p) {
  if (eventIs(state, 'ionStorm')) return 0;
  return 3 + (hasCaptain(p, 'salvager') ? 1 : 0);
}

export const maxDifferent = (state, p) => (eventIs(state, 'luckyStrike') || (p && hasCaptain(p, 'miner')) ? 4 : 3);
export const takeTwoMin = (state, p) => (eventIs(state, 'supplySurge') ? 3 : 4);

function genericDiscount(state, p, card) {
  let d = 0;
  if (card.tier === 3 && hasCaptain(p, 'engineer')) d += 1;
  if (hasCaptain(p, 'salvager') && p.reserved.some(r => r.id === card.id)) d += 1;
  if (card.tier === 1 && eventIs(state, 'solarWind')) d++;
  if (card.tier === 2 && eventIs(state, 'marketCrash')) d++;
  return d;
}

// What the player still has to pay in each colour once their bonuses and any
// "1 crystal less" discounts are taken off. Generic discounts come off the
// colour where the player is furthest short, which is always the best use.
export function effectiveCost(state, p, card) {
  const b = bonuses(p);
  const need = {};
  for (const c of COLORS) need[c] = Math.max(0, card.cost[c] - b[c]);
  let d = genericDiscount(state, p, card);
  while (d-- > 0) {
    let best = null;
    for (const c of COLORS) {
      if (need[c] <= 0) continue;
      if (!best) { best = c; continue; }
      const gap = need[c] - p.tokens[c], bestGap = need[best] - p.tokens[best];
      if (gap > bestGap || (gap === bestGap && need[c] > need[best])) best = c;
    }
    if (best) need[best]--;
  }
  return need;
}

// Tokens the player would hand over, or null when they can't afford it.
export function payment(state, p, card) {
  const need = effectiveCost(state, p, card);
  const pay = zeroTokens();
  let short = 0;
  for (const c of COLORS) {
    pay[c] = Math.min(need[c], p.tokens[c]);
    short += need[c] - pay[c];
  }
  if (short > p.tokens[WILD]) return null;
  pay[WILD] = short;
  return pay;
}

export const canAfford = (state, p, card) => payment(state, p, card) !== null;

export function charterShortfall(p, charter) {
  const b = bonuses(p);
  let s = 0;
  for (const c of COLORS) s += Math.max(0, charter.req[c] - b[c]);
  return s;
}

function charterSlack(state, p, charter) {
  return (eventIs(state, 'charterRush') ? 1 : 0) + (hasCaptain(p, 'diplomat') && charter.kind >= 3 ? 1 : 0);
}

export function eligibleCharters(state, p) {
  return state.charters.filter(id => charterShortfall(p, CHARTERS[id]) <= charterSlack(state, p, CHARTERS[id]));
}

function contractMet(state, p, id) {
  const tiers = { 1: 0, 2: 0, 3: 0 };
  for (const cid of p.cards) tiers[CARDS[cid].tier]++;
  const b = bonuses(p);
  switch (id) {
    case 'deepCore': return tiers[3] >= 2;
    case 'network': return tiers[2] >= 6;
    case 'fleet': return tiers[1] >= 7;
    case 'spectrum': return COLORS.every(c => b[c] >= 2);
    case 'specialist': return COLORS.some(c => b[c] >= 4);
    case 'patronage': return p.charters.length >= 2;
    case 'magnate': return p.cards.length >= 11;
    default: return false;
  }
}

// Whose decision the game is waiting for. In the captain phase several
// players may be choosing at once.
export function waitingOn(state) {
  if (state.phase === 'over') return [];
  if (state.phase === 'captains') return state.players.map((p, i) => (p.captain ? -1 : i)).filter(i => i >= 0);
  return [state.turn];
}

function findInMarket(state, id) {
  for (const t of [1, 2, 3]) {
    const i = state.market[t].indexOf(id);
    if (i >= 0) return { tier: t, index: i };
  }
  return null;
}

// ---------- legality helpers (used by the UI and bots) ----------

export function legalTakes(state, p) {
  const out = [];
  const avail = COLORS.filter(c => state.bank[c] > 0);
  const max = Math.min(maxDifferent(state, p), avail.length);
  const combos = (arr, k, start = 0, cur = [], acc = []) => {
    if (cur.length === k) { acc.push(cur.slice()); return acc; }
    for (let i = start; i < arr.length; i++) { cur.push(arr[i]); combos(arr, k, i + 1, cur, acc); cur.pop(); }
    return acc;
  };
  if (max > 0) out.push(...combos(avail, max));
  for (const c of COLORS) if (state.bank[c] >= takeTwoMin(state, p)) out.push([c, c]);
  return out;
}

export function hasAnyMove(state, pi) {
  const p = state.players[pi];
  if (COLORS.some(c => state.bank[c] > 0)) return true;
  if (p.reserved.length < reserveLimit(state, p) && [1, 2, 3].some(t => state.market[t].some(id => id != null) || state.decks[t].length)) return true;
  const visible = [1, 2, 3].flatMap(t => state.market[t]).filter(id => id != null);
  return [...visible, ...p.reserved.map(r => r.id)].some(id => canAfford(state, p, CARDS[id]));
}

// ---------- actions ----------

// Applies an action for player `pi`. Mutates `state`. Returns null on success
// or an error message (and leaves the state untouched) when it's not allowed.
export function applyAction(state, pi, action) {
  if (!action || typeof action !== 'object') return 'Unknown action';
  if (state.phase === 'over') return 'The game is over';
  const p = state.players[pi];
  if (!p) return 'Unknown player';

  if (state.phase === 'captains') {
    if (action.type !== 'pickCaptain') return 'Choose a captain first';
    if (p.captain) return 'You already chose a captain';
    if (!p.captainOffer.includes(action.id)) return 'That captain was not offered to you';
    p.captain = action.id;
    if (['financier', 'quartermaster', 'salvager'].includes(action.id)) {
      const n = Math.min(action.id === 'financier' ? 3 : 1, state.bank[WILD]);
      state.bank[WILD] -= n; p.tokens[WILD] += n;
    }
    if (action.id === 'smuggler') {
      for (const c of shuffle(state, COLORS.filter(c => state.bank[c] > 0)).slice(0, 3)) { state.bank[c]--; p.tokens[c]++; }
    }
    log(state, pi, `${p.name} signs ${captainDef(action.id).name}.`);
    if (state.players.every(x => x.captain)) {
      state.phase = 'action';
      log(state, null, `${state.players[state.turn].name} launches first.`);
    }
    return null;
  }

  if (pi !== state.turn) return 'It is not your turn';

  if (state.phase === 'discard') {
    if (action.type !== 'discard') return `Return ${state.pending.count} token(s) first`;
    const t = action.tokens || {};
    let total = 0;
    for (const c of Object.keys(t)) {
      if (!TOKEN_TYPES.includes(c)) return 'Unknown token';
      const n = t[c] | 0;
      if (n < 0 || n > p.tokens[c]) return 'You do not have those tokens';
      total += n;
    }
    if (total !== state.pending.count) return `Return exactly ${state.pending.count} token(s)`;
    for (const c of Object.keys(t)) { p.tokens[c] -= t[c] | 0; state.bank[c] += t[c] | 0; }
    log(state, pi, `${p.name} returns ${fmtTokens(t)}.`);
    state.pending = null;
    state.phase = 'action';
    return afterDiscard(state, pi);
  }

  if (state.phase === 'charter') {
    if (action.type !== 'charter') return 'Choose a charter first';
    if (!state.pending.options.includes(action.id)) return 'That charter is not available to you';
    claimCharter(state, pi, action.id);
    state.pending = null;
    state.phase = 'action';
    return finishTurn(state, pi);
  }

  // main action phase
  switch (action.type) {
    case 'take': return doTake(state, pi, action);
    case 'reserve': return doReserve(state, pi, action);
    case 'buy': return doBuy(state, pi, action);
    case 'pass':
      if (hasAnyMove(state, pi)) return 'You still have a legal move';
      log(state, pi, `${p.name} cannot move and passes.`);
      state.lastAction = { seq: (state.lastAction?.seq || 0) + 1, pi, type: 'pass' };
      return afterMain(state, pi);
    default: return 'Unknown action';
  }
}

function doTake(state, pi, action) {
  const p = state.players[pi];
  const cols = Array.isArray(action.colors) ? action.colors : [];
  if (!cols.length || cols.some(c => !COLORS.includes(c))) return 'Pick crystals to take';
  if (cols.length === 2 && cols[0] === cols[1]) {
    const c = cols[0];
    const min = takeTwoMin(state, p);
    if (state.bank[c] < min) return `You can only take 2 ${c} when the bank has at least ${min}`;
    state.bank[c] -= 2; p.tokens[c] += 2;
    let extra = '';
    if (eventIs(state, 'meteor') && state.bank[WILD] > 0) { state.bank[WILD]--; p.tokens[WILD]++; extra = ' and 1 stardust'; }
    log(state, pi, `${p.name} takes 2 ${c}${extra}.`);
  } else {
    if (new Set(cols).size !== cols.length) return 'Take different colours, or exactly 2 of one colour';
    if (cols.length > maxDifferent(state, p)) return `Take at most ${maxDifferent(state, p)} different crystals`;
    if (cols.some(c => state.bank[c] < 1)) return 'The bank is out of that colour';
    for (const c of cols) { state.bank[c]--; p.tokens[c]++; }
    log(state, pi, `${p.name} takes ${cols.join(', ')}.`);
  }
  state.lastAction = { seq: (state.lastAction?.seq || 0) + 1, pi, type: 'take', colors: cols };
  return afterMain(state, pi);
}

function doReserve(state, pi, action) {
  const p = state.players[pi];
  if (eventIs(state, 'ionStorm')) return 'Nobody can reserve during the Ion Storm';
  if (p.reserved.length >= reserveLimit(state, p)) return `You can reserve at most ${reserveLimit(state, p)} cards`;
  let id, blind = false, tier;
  if (action.cardId != null) {
    const at = findInMarket(state, action.cardId);
    if (!at) return 'That card is not on the board';
    id = action.cardId; tier = at.tier;
    state.market[tier][at.index] = state.decks[tier].length ? state.decks[tier].shift() : null;
  } else if ([1, 2, 3].includes(action.tier)) {
    tier = action.tier;
    if (!state.decks[tier].length) return 'That deck is empty';
    id = state.decks[tier].shift();
    blind = true;
  } else return 'Pick a card or a deck to reserve';
  p.reserved.push({ id, blind });
  const gotWild = Math.min(eventIs(state, 'goldRush') ? 2 : 1, state.bank[WILD]);
  state.bank[WILD] -= gotWild; p.tokens[WILD] += gotWild;
  let extra = '';
  if (hasCaptain(p, 'quartermaster')) {
    const col = CARDS[id].color, k = Math.min(2, state.bank[col]);
    if (k) { state.bank[col] -= k; p.tokens[col] += k; extra = ` and ${k} ${col}`; }
  }
  const what = blind ? `a hidden Tier ${'I'.repeat(tier)} card` : CARDS[id].name;
  log(state, pi, `${p.name} reserves ${what}${gotWild ? ` (+${gotWild} stardust${extra})` : extra ? ` (+${extra.slice(5)})` : ''}.`);
  state.lastAction = { seq: (state.lastAction?.seq || 0) + 1, pi, type: 'reserve', cardId: blind ? null : id, tier };
  return afterMain(state, pi);
}

function doBuy(state, pi, action) {
  const p = state.players[pi];
  const id = action.cardId;
  if (id == null || !CARDS[id]) return 'Pick a card to buy';
  const card = CARDS[id];
  const at = findInMarket(state, id);
  const ri = p.reserved.findIndex(r => r.id === id);
  if (!at && ri < 0) return 'That card is not available to you';
  const pay = payment(state, p, card);
  if (!pay) return 'You cannot afford that card';
  for (const c of TOKEN_TYPES) { p.tokens[c] -= pay[c]; state.bank[c] += pay[c]; }
  if (at) state.market[at.tier][at.index] = state.decks[at.tier].length ? state.decks[at.tier].shift() : null;
  else p.reserved.splice(ri, 1);
  p.cards.push(id);
  let bonus = 0;
  if (card.tier === 2 && hasCaptain(p, 'architect') && state.bank[card.color] > 0) { state.bank[card.color]--; p.tokens[card.color]++; }
  if (card.tier === 3 && eventIs(state, 'bounty')) bonus++;
  p.bonusPts += bonus;
  log(state, pi, `${p.name} builds ${card.name}${card.points + bonus ? ` (+${card.points + bonus} pts)` : ''}.`);
  state.lastAction = { seq: (state.lastAction?.seq || 0) + 1, pi, type: 'buy', cardId: id, fromReserve: !at };
  return afterMain(state, pi);
}

function afterMain(state, pi) {
  const p = state.players[pi];
  const over = tokenTotal(p) - tokenLimit(state, p);
  if (over > 0) {
    state.phase = 'discard';
    state.pending = { count: over };
    return null;
  }
  return afterDiscard(state, pi);
}

function afterDiscard(state, pi) {
  const p = state.players[pi];
  const options = eligibleCharters(state, p);
  if (options.length === 1) claimCharter(state, pi, options[0]);
  else if (options.length > 1) {
    state.phase = 'charter';
    state.pending = { options };
    return null;
  }
  return finishTurn(state, pi);
}

function claimCharter(state, pi, id) {
  const p = state.players[pi];
  state.charters.splice(state.charters.indexOf(id), 1);
  p.charters.push(id);
  log(state, pi, `${CHARTERS[id].name} backs ${p.name} (+${CHARTERS[id].points} pts).`);
}

function finishTurn(state, pi) {
  const p = state.players[pi];
  for (const k of state.contracts) {
    if (k.owner == null && contractMet(state, p, k.id)) {
      k.owner = pi;
      p.contracts.push(k.id);
      log(state, pi, `${p.name} completes the ${contractDef(k.id).name} contract (+${contractDef(k.id).points} pts).`);
    }
  }
  if (!state.finalRound && score(state, p) >= state.settings.target) {
    state.finalRound = true;
    log(state, pi, `${p.name} reaches ${state.settings.target} points. This is the final round!`);
  }
  state.turnCount++;
  state.turn = (state.turn + 1) % state.players.length;
  if (state.turn === state.startPlayer) {
    if (state.finalRound) return endGame(state);
    state.round++;
  }
  // Each event lasts players + 1 turns, so a different player meets each new
  // event first and no seat gets the first shot every time.
  if (state.settings.modules.events && --state.eventTurns <= 0) {
    if (!state.eventDeck.length) state.eventDeck = shuffle(state, EVENTS.map(e => e.id).filter(id => id !== state.event));
    state.event = state.eventDeck.shift();
    state.eventTurns = state.players.length + 1;
    log(state, null, `New event: ${eventDef(state.event).name}. ${eventDef(state.event).text}`);
  }
  // A player with no legal move at all is skipped automatically by the UI via 'pass'.
  return null;
}

function endGame(state) {
  state.phase = 'over';
  const ranked = state.players.map((p, i) => ({ i, s: score(state, p), cards: p.cards.length }))
    .sort((a, b) => b.s - a.s || a.cards - b.cards);
  const best = ranked[0];
  state.winners = ranked.filter(r => r.s === best.s && r.cards === best.cards).map(r => r.i);
  state.ranking = ranked.map(r => r.i);
  log(state, null, `Game over! ${state.winners.map(i => state.players[i].name).join(' and ')} win${state.winners.length > 1 ? '' : 's'} with ${best.s} points.`);
  return null;
}

function fmtTokens(t) {
  return Object.entries(t).filter(([, n]) => n > 0).map(([c, n]) => `${n} ${c}`).join(', ');
}

function log(state, pi, text) {
  state.log.push({ n: state.turnCount, pi, text });
  if (state.log.length > LOG_LIMIT) state.log.splice(0, state.log.length - LOG_LIMIT);
}

// ---------- hidden information ----------

// The copy of the state that player `viewer` is allowed to see: deck order,
// other players' hidden reserves and the random seed are removed.
export function viewFor(state, viewer) {
  const v = JSON.parse(JSON.stringify(state));
  delete v.rng;
  v.deckCounts = { 1: state.decks[1].length, 2: state.decks[2].length, 3: state.decks[3].length };
  v.decks = null;
  v.eventDeck = null;
  v.players.forEach((p, i) => {
    if (i === viewer) return;
    p.reserved = p.reserved.map(r => (r.blind ? { id: null, blind: true, tier: CARDS[r.id].tier } : r));
    if (state.phase === 'captains') p.captainOffer = [];
  });
  return v;
}

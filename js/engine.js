// Void Prospectors: rules engine. Pure functions over a plain JSON state, so the
// same code runs in the host's browser, in every client (for previews) and in
// the Node balance simulator.

import { COLORS, WILD, TOKEN_TYPES, CARDS, CHARTERS, CAPTAINS, EVENTS, CONTRACTS, CITADELS } from './cards.js';

export const DEFAULT_SETTINGS = {
  target: 15,
  modules: { events: false, captains: false, contracts: false, citadels: false },
};

const BANK_SIZE = { 2: 4, 3: 5, 4: 7 };
const LOG_LIMIT = 80;
// With Citadels on, a game where nobody can found one still ends: reaching
// this many points also starts the final round.
export const CITADEL_BACKSTOP = 22;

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
      citadel: null,
      bonusPts: 0,
    })),
    bank: Object.fromEntries(TOKEN_TYPES.map(c => [c, c === WILD ? 5 : BANK_SIZE[n]])),
    decks: { 1: [], 2: [], 3: [] },
    market: { 1: [], 2: [], 3: [] },
    charters: [],
    contracts: [],
    citadels: [],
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
  if (mods.contracts) state.contracts = shuffle(state, CONTRACTS.map(c => c.id)).slice(0, 3).map(id => ({ id }));
  if (mods.citadels) state.citadels = shuffle(state, CITADELS.map(c => c.id)).slice(0, 3);
  if (mods.events) {
    state.eventDeck = shuffle(state, EVENTS.map(e => e.id));
    state.event = state.eventDeck.shift();
    state.eventTurns = n + 1;
  }
  state.startPlayer = Math.floor(rand(state) * n);
  state.turn = state.startPlayer;

  if (mods.captains) {
    // One shared pool with as many captains as players. Players pick one at a
    // time, in turn order. A chosen captain stays in the pool, so several
    // players may sign the same one.
    state.captainPool = shuffle(state, CAPTAINS.map(c => c.id)).slice(0, n);
    state.captainOrder = Array.from({ length: n }, (_, k) => (state.startPlayer + k) % n);
    state.phase = 'captains';
    log(state, null, 'captainsDraft', { p: state.captainOrder[0] });
  } else {
    log(state, null, 'first', { p: state.turn });
  }
  if (state.event) log(state, null, 'event', { e: state.event });
  return state;
}

// Captains that can still be chosen. Picking one does not remove it, so this
// is always the whole shared pool.
export function captainsLeft(state) {
  return [...(state.captainPool || [])];
}

// Who picks a captain now (captain phase only).
export function captainPicker(state) {
  return (state.captainOrder || []).find(i => !state.players[i].captain) ?? -1;
}

// ---------- lookups ----------

export const cardDef = id => CARDS[id];
export const charterDef = id => CHARTERS[id];
export const captainDef = id => CAPTAINS.find(c => c.id === id);
export const eventDef = id => EVENTS.find(e => e.id === id);
export const contractDef = id => CONTRACTS.find(c => c.id === id);
export const citadelDef = id => CITADELS.find(c => c.id === id);

const hasCaptain = (p, id) => p.captain === id;
// Contract abilities belong to whoever signed the contract.
export const hasContract = (p, id) => p.contracts.includes(id);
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
  return s;
}

export function tokenLimit(state, p) {
  return 10 + (hasCaptain(p, 'financier') ? 2 : 0) - (hasCaptain(p, 'miner') ? 3 : 0) - (eventIs(state, 'embargo') ? 1 : 0);
}

export function reserveLimit(state, p) {
  if (eventIs(state, 'ionStorm')) return 0;
  return ownReserveLimit(p);
}

// The player's own reserve limit, whatever the current event says.
export const ownReserveLimit = p => 3 + (hasCaptain(p, 'diplomat') ? 1 : 0);

// How many cards one reserve action may take. The first card brings the
// Stardust and any other reward; the extra ones bring nothing.
export const reserveAtOnce = p => 1 + (hasCaptain(p, 'diplomat') ? 1 : 0) + (hasContract(p, 'patronage') ? 1 : 0);

// Lucky Strike adds 1 to whatever the player may already take, so it also helps
// the Miner and players with the Full Spectrum contract.
export const maxDifferent = (state, p) => 3 + (p && (hasCaptain(p, 'miner') || hasContract(p, 'spectrum')) ? 1 : 0) + (eventIs(state, 'luckyStrike') ? 1 : 0);
// How many crystals of a colour the bank needs before you can take 2 of it.
export const takeTwoMin = state => (eventIs(state, 'supplySurge') ? 2 : 4);

function genericDiscount(state, p, card) {
  let d = 0;
  if (card.tier === 3 && hasCaptain(p, 'engineer')) d += 1;
  if (hasCaptain(p, 'salvager') && p.reserved.some(r => r.id === card.id)) d += 1;
  if (card.tier === 1 && eventIs(state, 'solarWind')) d++;
  if (card.tier === 1 && hasContract(p, 'fleet')) d++;
  if (card.tier === 2 && hasContract(p, 'network')) d++;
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

export function eligibleCharters(state, p) {
  return state.charters.filter(id => charterShortfall(p, CHARTERS[id]) === 0);
}

function contractMet(state, p, id) {
  const tiers = { 1: 0, 2: 0, 3: 0 };
  for (const cid of p.cards) tiers[CARDS[cid].tier]++;
  const b = bonuses(p);
  switch (id) {
    case 'fleet': return tiers[1] >= 3;
    case 'network': return tiers[2] >= 3;
    case 'deepCore': return COLORS.filter(c => b[c] >= 2).length >= 3;
    case 'spectrum': return COLORS.every(c => b[c] >= 1);
    case 'specialist': return b.ice >= 3;
    case 'patronage': return b.plasma >= 3;
    case 'magnate': return b.ferrite >= 3;
    default: return false;
  }
}

// Each part of a citadel's requirement with what the player has and needs.
// `extra` is an optional card id counted as if the player already owned it.
export function citadelProgress(state, p, id, extra = null) {
  const req = citadelDef(id).req;
  const cards = extra == null ? p.cards : [...p.cards, extra];
  const b = Object.fromEntries(COLORS.map(c => [c, 0]));
  const tiers = { 1: 0, 2: 0, 3: 0 };
  for (const cid of cards) { b[CARDS[cid].color]++; tiers[CARDS[cid].tier]++; }
  const pts = score(state, p) + (extra == null ? 0 : CARDS[extra].points);
  const out = [{ k: 'pts', have: pts, need: req.pts }];
  for (const [c, n] of Object.entries(req.col || {})) out.push({ k: 'col', c, have: b[c], need: n });
  if (req.same) out.push({ k: 'same', have: Math.max(...COLORS.map(c => b[c])), need: req.same });
  if (req.every) out.push({ k: 'every', have: Math.min(...COLORS.map(c => b[c])), need: req.every });
  for (const [t, n] of Object.entries(req.tier || {})) out.push({ k: 'tier', t: +t, have: tiers[t], need: n });
  if (req.cards) out.push({ k: 'cards', have: cards.length, need: req.cards });
  if (req.charters) out.push({ k: 'charters', have: p.charters.length, need: req.charters });
  return out;
}

export const citadelMet = (state, p, id, extra = null) => citadelProgress(state, p, id, extra).every(r => r.have >= r.need);

// Whose decision the game is waiting for.
export function waitingOn(state) {
  if (state.phase === 'over') return [];
  if (state.phase === 'captains') { const i = captainPicker(state); return i >= 0 ? [i] : []; }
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
  for (const c of COLORS) {
    if (state.bank[c] < takeTwoMin(state, p)) continue;
    out.push([c, c]);
    if (pairExtra(p)) for (const x of avail) if (x !== c) out.push([c, c, x]);
  }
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
    if (captainPicker(state) !== pi) return 'Wait for your turn to pick a captain';
    if (!captainsLeft(state).includes(action.id)) return 'That captain is not available';
    p.captain = action.id;
    if (['quartermaster', 'salvager', 'engineer'].includes(action.id)) {
      const n = Math.min(action.id === 'salvager' ? 2 : 1, state.bank[WILD]);
      state.bank[WILD] -= n; p.tokens[WILD] += n;
    }
    if (action.id === 'smuggler') {
      for (const c of shuffle(state, COLORS.filter(c => state.bank[c] > 0)).slice(0, 3)) { state.bank[c]--; p.tokens[c]++; }
    }
    log(state, pi, 'signs', { p: pi, cap: action.id });
    if (state.players.every(x => x.captain)) {
      state.phase = 'action';
      log(state, null, 'first', { p: state.turn });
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
    log(state, pi, 'returns', { p: pi, t: Object.fromEntries(Object.entries(t).filter(([, n]) => (n | 0) > 0).map(([c, n]) => [c, n | 0])) });
    state.pending = null;
    state.phase = 'action';
    return afterDiscard(state, pi);
  }

  // After a reserve during Orbital Drift: send one card of that tier away.
  if (state.phase === 'drift') {
    if (action.type !== 'drift') return 'Send a card back to its deck first';
    return doDrift(state, pi, action);
  }

  // Players who may reserve several cards at once choose the next one or stop.
  if (state.phase === 'reserve') {
    if (action.type === 'endReserve') { state.pending = null; state.phase = 'action'; return afterMain(state, pi); }
    if (action.type !== 'reserve') return 'Reserve another card or finish reserving';
    return doReserve(state, pi, action);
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
      log(state, pi, 'pass', { p: pi });
      state.lastAction = { seq: (state.lastAction?.seq || 0) + 1, pi, type: 'pass' };
      return afterMain(state, pi);
    default: return 'Unknown action';
  }
}

// The Financier may add 1 crystal of another colour to a pair.
export const pairExtra = p => (p && hasCaptain(p, 'financier') ? 1 : 0);

function doTake(state, pi, action) {
  const p = state.players[pi];
  const cols = Array.isArray(action.colors) ? action.colors : [];
  if (!cols.length || cols.some(c => !COLORS.includes(c))) return 'Pick crystals to take';
  const c = cols.find((x, i) => cols.indexOf(x) !== i);
  const extra = cols.filter(x => x !== c);
  if (c && cols.length - extra.length === 2 && extra.length <= pairExtra(p)) {
    const min = takeTwoMin(state, p);
    if (state.bank[c] < min) return `You can only take 2 ${c} when the bank has at least ${min}`;
    if (extra.some(x => state.bank[x] < 1)) return 'The bank is out of that colour';
    for (const x of cols) { state.bank[x]--; p.tokens[x]++; }
    const gain = {};
    if (hasContract(p, 'specialist')) grant(state, p, c, 1, gain);
    if (eventIs(state, 'meteor')) grant(state, p, WILD, 1, gain);
    log(state, pi, 'take2', { p: pi, c, extra: extra[0], gain });
  } else {
    if (new Set(cols).size !== cols.length) return 'Take different colours, or exactly 2 of one colour';
    if (cols.length > maxDifferent(state, p)) return `Take at most ${maxDifferent(state, p)} different crystals`;
    if (cols.some(c => state.bank[c] < 1)) return 'The bank is out of that colour';
    for (const c of cols) { state.bank[c]--; p.tokens[c]++; }
    log(state, pi, 'take', { p: pi, cols });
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
  const first = state.phase === 'action';
  const left = (first ? reserveAtOnce(p) : state.pending.left) - 1;
  const gain = {};
  if (first) {
    grant(state, p, WILD, eventIs(state, 'goldRush') ? 2 : 1, gain);
    if (hasCaptain(p, 'quartermaster')) grant(state, p, CARDS[id].color, 2, gain);
  }
  log(state, pi, 'reserve', blind ? { p: pi, tier, gain } : { p: pi, card: id, gain });
  state.lastAction = { seq: (state.lastAction?.seq || 0) + 1, pi, type: 'reserve', cardId: blind ? null : id, tier, star: !!gain[WILD] };
  // Orbital Drift: a card can only go back when the deck has one to replace it.
  if (eventIs(state, 'bounty') && state.decks[tier].length && state.market[tier].some(x => x != null)) {
    state.phase = 'drift';
    state.pending = { tier, left };
    return null;
  }
  return moreReserves(state, pi, left);
}

function moreReserves(state, pi, left) {
  const p = state.players[pi];
  const any = [1, 2, 3].some(t => state.decks[t].length || state.market[t].some(id => id != null));
  if (left > 0 && any && p.reserved.length < reserveLimit(state, p)) {
    state.phase = 'reserve';
    state.pending = { left };
    return null;
  }
  state.phase = 'action';
  state.pending = null;
  return afterMain(state, pi);
}

function doDrift(state, pi, action) {
  const { tier, left } = state.pending;
  const at = action.cardId == null ? null : findInMarket(state, action.cardId);
  if (!at || at.tier !== tier) return 'Pick a card of the same tier on the board';
  const deck = state.decks[tier];
  // Deal the replacement first so the same card can't come straight back.
  state.market[tier][at.index] = deck.shift();
  deck.splice(Math.floor(rand(state) * (deck.length + 1)), 0, action.cardId);
  log(state, pi, 'drift', { p: pi, card: action.cardId });
  state.lastAction = { seq: (state.lastAction?.seq || 0) + 1, pi, type: 'drift', cardId: action.cardId, tier };
  return moreReserves(state, pi, left);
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
  const gain = {};
  if (card.tier === 2 && hasCaptain(p, 'architect')) grant(state, p, card.color, 1, gain);
  if (card.tier === 2 && eventIs(state, 'marketCrash')) grant(state, p, WILD, 1, gain);
  if (hasContract(p, 'magnate')) grant(state, p, card.color, 1, gain);
  if (card.tier === 3 && hasContract(p, 'deepCore')) grant(state, p, WILD, 2, gain);
  // Ion Storm hands back a crystal you paid, so it never competes with the
  // Architect or Magnate for the bank's crystals of the card's colour.
  if (eventIs(state, 'ionStorm')) {
    const back = COLORS.reduce((a, c) => (pay[c] > (a ? pay[a] : 0) ? c : a), null);
    if (back) grant(state, p, back, 1, gain);
  }
  log(state, pi, 'build', { p: pi, card: id, pts: card.points, gain });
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
  log(state, pi, 'charter', { p: pi, ch: id, pts: CHARTERS[id].points });
}

function finishTurn(state, pi) {
  const p = state.players[pi];
  for (const k of state.contracts) {
    if (!hasContract(p, k.id) && contractMet(state, p, k.id)) {
      p.contracts.push(k.id);
      log(state, pi, 'contract', { p: pi, k: k.id });
    }
  }
  if (state.settings.modules.citadels) {
    const found = p.citadel == null && state.citadels.find(id => citadelMet(state, p, id));
    if (found) {
      p.citadel = found;
      log(state, pi, 'citadel', { p: pi, c: found, final: !state.finalRound });
      state.finalRound = true;
    } else if (!state.finalRound && score(state, p) >= CITADEL_BACKSTOP) {
      state.finalRound = true;
      log(state, pi, 'final', { p: pi, n: CITADEL_BACKSTOP });
    }
  } else if (!state.finalRound && score(state, p) >= state.settings.target) {
    state.finalRound = true;
    log(state, pi, 'final', { p: pi, n: state.settings.target });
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
    refillEvents(state);
    state.event = state.eventDeck.shift();
    refillEvents(state);
    state.eventTurns = state.players.length + 1;
    log(state, null, 'newEvent', { e: state.event });
  }
  // A player with no legal move at all is skipped automatically by the UI via 'pass'.
  return null;
}

// The top of the event deck is always known: everyone can see the next event.
function refillEvents(state) {
  if (!state.eventDeck.length) state.eventDeck = shuffle(state, EVENTS.map(e => e.id).filter(id => id !== state.event));
}

function endGame(state) {
  state.phase = 'over';
  // With Citadels, players who founded one rank above everyone who didn't.
  const ranked = state.players.map((p, i) => ({ i, f: p.citadel != null ? 1 : 0, s: score(state, p), cards: p.cards.length }))
    .sort((a, b) => b.f - a.f || b.s - a.s || a.cards - b.cards);
  const best = ranked[0];
  state.winners = ranked.filter(r => r.f === best.f && r.s === best.s && r.cards === best.cards).map(r => r.i);
  state.ranking = ranked.map(r => r.i);
  log(state, null, 'over', { w: state.winners, n: best.s });
  return null;
}

// Move up to n crystals of colour c from the bank to the player, noting them in gain.
function grant(state, p, c, n, gain) {
  const k = Math.min(n, state.bank[c]);
  if (k <= 0) return;
  state.bank[c] -= k; p.tokens[c] += k;
  gain[c] = (gain[c] || 0) + k;
}

// Log entries are a key plus arguments; the UI turns them into text in the
// reader's language.
function log(state, pi, k, a = {}) {
  state.log.push({ n: state.turnCount, pi, k, a });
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
  v.nextEvent = state.eventDeck[0] || null;
  v.players.forEach((p, i) => {
    if (i === viewer) return;
    p.reserved = p.reserved.map(r => (r.blind ? { id: null, blind: true, tier: CARDS[r.id].tier } : r));
  });
  return v;
}

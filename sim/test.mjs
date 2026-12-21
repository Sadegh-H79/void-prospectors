// Rules tests. Run with: node sim/test.mjs
import assert from 'node:assert/strict';
import { COLORS, WILD, TOKEN_TYPES, CARDS, CHARTERS } from '../js/cards.js';
import { createGame, applyAction, viewFor, score, bonuses, waitingOn, payment, captainsLeft, hasContract, effectiveCost, maxDifferent } from '../js/engine.js';
import { botAction, BOT_LEVELS } from '../js/bot.js';

let passed = 0;
const test = (name, fn) => { try { fn(); passed++; } catch (e) { console.error('FAIL', name); throw e; } };
const game = (n = 2, settings) => createGame({ players: Array.from({ length: n }, (_, i) => ({ name: 'P' + i })), settings, seed: 42 });
const cur = s => s.turn;

test('card set is symmetric and complete', () => {
  assert.equal(CARDS.length, 45 + 30 + 20);
  for (const tier of [1, 2, 3]) {
    const per = COLORS.map(c => CARDS.filter(k => k.tier === tier && k.color === c).length);
    assert.ok(per.every(x => x === per[0]), 'same number of cards per colour');
    const costTotals = COLORS.map(c => CARDS.filter(k => k.tier === tier).reduce((s, k) => s + k.cost[c], 0));
    assert.ok(costTotals.every(x => x === costTotals[0]), 'every colour is spent equally');
  }
  assert.equal(CHARTERS.length, 15);
  for (const kind of [2, 3, 4]) {
    const t = COLORS.map(c => CHARTERS.filter(k => k.kind === kind).reduce((s, k) => s + k.req[c], 0));
    assert.ok(t.every(x => x === t[0]), 'charters ask for every colour equally');
  }
});

test('setup', () => {
  for (const [n, bank] of [[2, 4], [3, 5], [4, 7]]) {
    const s = game(n);
    for (const c of COLORS) assert.equal(s.bank[c], bank);
    assert.equal(s.bank[WILD], 5);
    for (const t of [1, 2, 3]) assert.equal(s.market[t].length, 4);
    assert.equal(s.charters.length, n + 1);
  }
});

test('taking crystals', () => {
  const s = game(2);
  const p = cur(s);
  assert.ok(applyAction(s, p, { type: 'take', colors: ['ice', 'ice', 'plasma'] }));
  assert.ok(applyAction(s, p, { type: 'take', colors: ['ice', 'plasma', 'verdite', 'void'] }));
  assert.equal(applyAction(s, p, { type: 'take', colors: ['ice', 'ice'] }), null);
  assert.equal(s.players[p].tokens.ice, 2);
  const q = cur(s);
  assert.notEqual(q, p);
  // bank now has 2 ice: taking 2 needs 4
  assert.ok(applyAction(s, q, { type: 'take', colors: ['ice', 'ice'] }));
  assert.equal(applyAction(s, q, { type: 'take', colors: ['ice', 'plasma', 'verdite'] }), null);
  assert.ok(applyAction(s, q, { type: 'take', colors: ['ice'] }), 'not your turn');
});

test('token limit forces a discard', () => {
  const s = game(4);
  const p = cur(s);
  s.players[p].tokens = { ice: 3, plasma: 3, verdite: 3, ferrite: 0, void: 0, stardust: 0 };
  for (const c of ['ice', 'plasma', 'verdite']) s.bank[c] -= 3;
  assert.equal(applyAction(s, p, { type: 'take', colors: ['ferrite', 'void', 'ice'] }), null);
  assert.equal(s.phase, 'discard');
  assert.equal(s.pending.count, 2);
  assert.ok(applyAction(s, p, { type: 'discard', tokens: { ice: 1 } }));
  assert.ok(applyAction(s, p, { type: 'discard', tokens: { ferrite: 3 } }));
  assert.equal(applyAction(s, p, { type: 'discard', tokens: { ice: 1, plasma: 1 } }), null);
  assert.equal(s.phase, 'action');
  assert.notEqual(s.turn, p);
});

test('reserving gives stardust and is capped at 3', () => {
  const s = game(2);
  for (let k = 0; k < 3; k++) {
    const p = cur(s);
    assert.equal(applyAction(s, p, { type: 'reserve', cardId: s.market[1][0] }), null);
    const q = cur(s);
    assert.equal(applyAction(s, q, { type: 'take', colors: ['ice', 'plasma', 'verdite'].slice(0, 1) }), null);
  }
  const p = cur(s);
  assert.equal(s.players[p].reserved.length, 3);
  assert.equal(s.players[p].tokens[WILD], 3);
  assert.ok(applyAction(s, p, { type: 'reserve', tier: 2 }));
});

test('blind reserve stays hidden from others', () => {
  const s = game(3);
  const p = cur(s);
  assert.equal(applyAction(s, p, { type: 'reserve', tier: 3 }), null);
  const other = (p + 1) % 3;
  const vOther = viewFor(s, other), vMine = viewFor(s, p);
  assert.equal(vOther.players[p].reserved[0].id, null);
  assert.equal(vOther.players[p].reserved[0].tier, 3);
  assert.notEqual(vMine.players[p].reserved[0].id, null);
  assert.equal(vOther.decks, null);
  assert.equal(vOther.rng, undefined);
});

test('buying uses bonuses then crystals then stardust', () => {
  const s = game(2);
  const p = cur(s);
  const id = s.market[1][0];
  const card = CARDS[id];
  const pl = s.players[p];
  // give exactly the cost minus one crystal, plus one stardust
  let first = null;
  for (const c of COLORS) { pl.tokens[c] = card.cost[c]; s.bank[c] -= card.cost[c]; if (card.cost[c] && !first) first = c; }
  pl.tokens[first]--; s.bank[first]++;
  pl.tokens[WILD] = 1; s.bank[WILD]--;
  const pay = payment(s, pl, card);
  assert.equal(pay[WILD], 1);
  assert.equal(applyAction(s, p, { type: 'buy', cardId: id }), null);
  assert.deepEqual(pl.cards, [id]);
  assert.equal(TOKEN_TYPES.reduce((a, c) => a + pl.tokens[c], 0), 0);
  assert.equal(bonuses(pl)[card.color], 1);
  assert.notEqual(s.market[1][0], id, 'gap refilled');
});

test('charters join automatically, or ask when several fit', () => {
  const s = game(2);
  const p = cur(s);
  const pl = s.players[p];
  // give the player every card of tier 1 ice/plasma so a few charters fit
  const give = CARDS.filter(c => c.tier === 1).slice(0, 30).map(c => c.id);
  pl.cards = give;
  const fits = s.charters.filter(id => COLORS.every(c => bonuses(pl)[c] >= CHARTERS[id].req[c]));
  assert.equal(applyAction(s, p, { type: 'take', colors: ['ice'] }), null);
  if (fits.length > 1) {
    assert.equal(s.phase, 'charter');
    assert.equal(applyAction(s, p, { type: 'charter', id: fits[0] }), null);
  }
  assert.equal(pl.charters.length, Math.min(1, fits.length));
});

test('final round gives everyone equal turns; ties go to fewer cards', () => {
  const s = game(3);
  const first = s.startPlayer;
  const second = (first + 1) % 3;
  s.players[first].bonusPts = 15;
  assert.equal(applyAction(s, first, { type: 'take', colors: ['ice'] }), null);
  assert.ok(s.finalRound);
  assert.equal(s.phase, 'action');
  s.players[second].bonusPts = 15;
  assert.equal(applyAction(s, second, { type: 'take', colors: ['plasma'] }), null);
  s.players[first].cards = [0, 1];
  s.players[second].cards = [2];
  assert.equal(applyAction(s, (first + 2) % 3, { type: 'take', colors: ['verdite'] }), null);
  assert.equal(s.phase, 'over');
  assert.deepEqual(s.winners, [second]);
});

test('captains, events and contracts', () => {
  const s = game(4, { target: 15, modules: { events: true, captains: true, contracts: true } });
  assert.equal(s.phase, 'captains');
  assert.equal(s.contracts.length, 3);
  assert.ok(s.event);
  assert.equal(s.captainPool.length, 4, 'one captain per player');
  assert.equal(new Set(s.captainPool).size, 4, 'all different');
  assert.ok(applyAction(s, 0, { type: 'take', colors: ['ice'] }));
  // everyone sees the same pool; players pick one at a time, last seat first
  const order = s.captainOrder;
  assert.equal(order[3], s.startPlayer, 'start player picks last');
  assert.ok(applyAction(s, order[1], { type: 'pickCaptain', id: s.captainPool[0] }), 'only the current picker may pick');
  for (const i of order) {
    assert.deepEqual(waitingOn(s), [i]);
    const left = captainsLeft(s);
    assert.equal(applyAction(s, i, { type: 'pickCaptain', id: left[0] }), null);
  }
  assert.equal(new Set(s.players.map(p => p.captain)).size, 4);
  assert.equal(s.phase, 'action');
});

test('contracts give abilities to everyone who meets them, not points', () => {
  const s = game(2, { target: 15, modules: { contracts: true } });
  s.contracts = [{ id: 'fleet' }, { id: 'spectrum' }, { id: 'network' }];
  const pi = s.turn, p = s.players[pi];
  // three Tier I cards of different colours
  p.cards = CARDS.filter(c => c.tier === 1 && c.points === 0).slice(0, 3).map(c => c.id);
  const before = score(s, p);
  assert.equal(applyAction(s, pi, { type: 'take', colors: ['ice', 'plasma', 'verdite'] }), null);
  assert.ok(hasContract(p, 'fleet'), 'fleet signed');
  assert.equal(score(s, p), before, 'contracts give no points');
  const t1 = CARDS.find(c => c.tier === 1 && Object.values(c.cost).reduce((a, b) => a + b, 0) === 4);
  const plain = { ...p, contracts: [] };
  const sum = o => Object.values(o).reduce((a, b) => a + b, 0);
  assert.equal(sum(effectiveCost(s, p, t1)), sum(effectiveCost(s, plain, t1)) - (sum(effectiveCost(s, plain, t1)) > 0 ? 1 : 0));
  // the other player can sign the same contract
  const q = s.players[s.turn];
  q.cards = CARDS.filter(c => c.tier === 1).slice(10, 13).map(c => c.id);
  assert.equal(applyAction(s, s.turn, { type: 'take', colors: ['ice', 'plasma', 'verdite'] }), null);
  assert.ok(hasContract(q, 'fleet'));
  // spectrum: 4 different crystals
  p.contracts.push('spectrum');
  assert.equal(maxDifferent(s, p), 4);
});

test('citadels end the game instead of the points target', () => {
  const s = game(3, { target: 15, modules: { citadels: true } });
  assert.equal(s.citadels.length, 3);
  s.citadels = ['monolith', 'spire', 'prism'];
  const [first, second, third] = [0, 1, 2].map(k => (s.startPlayer + k) % 3);
  const take = (pi, colors) => assert.equal(applyAction(s, pi, { type: 'take', colors }), null);
  s.players[first].bonusPts = 15;
  take(first, ['ice', 'plasma', 'verdite']);
  assert.ok(!s.finalRound, '15 points alone does not end a Citadels game');
  s.players[first].bonusPts = 16;
  take(second, ['ferrite', 'void', 'ice']);
  s.players[third].bonusPts = 14;
  take(third, ['plasma', 'verdite', 'ferrite']);
  assert.ok(!s.finalRound);
  take(first, ['void', 'ice', 'plasma']);
  assert.equal(s.players[first].citadel, 'monolith');
  assert.ok(s.finalRound);
  take(second, ['verdite', 'ferrite', 'void']);
  s.players[third].bonusPts = 18;
  take(third, ['ice', 'plasma', 'verdite']);
  // the third player founded the same citadel in the final round, with more points
  assert.equal(s.phase, 'over');
  assert.equal(s.players[third].citadel, 'monolith');
  assert.equal(s.players[second].citadel, null);
  assert.deepEqual(s.winners, [third]);
  assert.equal(s.ranking[2], second, 'players without a citadel rank last');
});

test('thousands of bot games keep every token and card accounted for', () => {
  for (let g = 0; g < 600; g++) {
    const n = 2 + (g % 3);
    const mods = { events: g % 2 === 0, captains: g % 3 === 0, contracts: g % 5 < 3, citadels: g % 4 < 2 };
    const s = createGame({ players: Array.from({ length: n }, (_, i) => ({ name: 'B' + i })), settings: { target: 15, modules: mods }, seed: g * 7919 });
    const totals = Object.fromEntries(TOKEN_TYPES.map(c => [c, s.bank[c] + s.players.reduce((a, p) => a + p.tokens[c], 0)]));
    let steps = 0;
    while (s.phase !== 'over') {
      const pi = waitingOn(s)[0];
      const err = applyAction(s, pi, botAction(s, pi, BOT_LEVELS[['easy', 'normal', 'hard'][g % 3]]));
      assert.equal(err, null, 'bots only make legal moves');
      assert.ok(++steps < 4000, 'game ends');
      for (const c of TOKEN_TYPES) {
        assert.equal(s.bank[c] + s.players.reduce((a, p) => a + p.tokens[c], 0), totals[c], 'tokens conserved');
        assert.ok(s.bank[c] >= 0);
      }
    }
    const cards = [1, 2, 3].flatMap(t => [...s.decks[t], ...s.market[t].filter(x => x != null)])
      .concat(s.players.flatMap(p => [...p.cards, ...p.reserved.map(r => r.id)]));
    assert.equal(new Set(cards).size, CARDS.length, 'every card is somewhere exactly once');
    assert.equal(cards.length, CARDS.length);
    assert.ok(s.winners.length >= 1);
    if (mods.citadels) assert.ok(s.players[s.winners[0]].citadel || s.players.every(p => !p.citadel), 'a founder wins');
    else assert.ok(score(s, s.players[s.winners[0]]) >= 15 || s.players.every(p => score(s, p) < 15));
  }
});

console.log(`${passed} tests passed`);

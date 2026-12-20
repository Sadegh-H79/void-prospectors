// Void Prospectors: HTML for every screen. Pure functions from app state to
// markup strings; main.js owns events. Every name or text that came from a
// player goes through esc().

import { COLORS, WILD, TOKEN_TYPES, COLOR_INFO, CARDS, CHARTERS, CAPTAINS, EVENTS, CONTRACTS } from './cards.js';
import {
  bonuses, score, effectiveCost, payment, tokenTotal, tokenLimit, reserveLimit, maxDifferent, takeTwoMin,
  captainDef, eventDef, contractDef, charterShortfall, waitingOn,
} from './engine.js';
import { gem, charterArt } from './art.js';

export const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const ROMAN = { 1: 'I', 2: 'II', 3: 'III' };
const cname = c => COLOR_INFO[c].name;

// ---------- small pieces ----------

// need: what you still have to pay for each colour (assist mode or the focus panel).
// Colours you already fully cover are dimmed; reduced ones show the smaller number.
function costPips(cost, need) {
  return COLORS.filter(c => cost[c] > 0).map(c => {
    const n = need ? need[c] : cost[c];
    const cls = need && n <= 0 ? ' covered' : need && n < cost[c] ? ' reduced' : '';
    return `<span class="pip${cls}" title="${cname(c)}">${gem(c, 13)}<b>${need && n <= 0 ? '✓' : n}</b></span>`;
  }).join('');
}

// Assist mode: what is left to collect for a card after your bonuses and tokens.
export function assistNeed(v, me, card) {
  const eff = effectiveCost(v, me, card);
  return Object.fromEntries(COLORS.map(c => [c, Math.max(0, eff[c] - me.tokens[c])]));
}

export function cardHtml(card, opts = {}) {
  if (!card) return `<div class="card empty" aria-hidden="true"></div>`;
  const cls = ['card', `t${card.tier}`, `c-${card.color}`];
  if (opts.affordable) cls.push('affordable');
  if (opts.focused) cls.push('focused');
  if (opts.mini) cls.push('mini');
  const tag = opts.static ? 'div' : 'button';
  const label = `${card.name}, Tier ${ROMAN[card.tier]}, ${card.points} points, gives ${cname(card.color)}. Costs ${COLORS.filter(c => card.cost[c]).map(c => `${card.cost[c]} ${cname(c)}`).join(', ')}`;
  return `<${tag} class="${cls.join(' ')}" ${opts.static ? '' : `data-act="${opts.act || 'card'}" data-id="${card.id}"`} aria-label="${esc(label)}" title="${esc(label)}">
    <div class="ctop"><span class="pts">${card.points || ''}</span><span class="bonus">${gem(card.color, opts.mini ? 16 : 26)}</span></div>
    <div class="cbody"><div class="cost">${costPips(card.cost, opts.need)}</div></div>
  </${tag}>`;
}

function cardBack(tier, count, opts = {}) {
  const tag = opts.static ? 'div' : 'button';
  return `<${tag} class="card back t${tier}${opts.mini ? ' mini' : ''}${opts.focused ? ' focused' : ''}" ${opts.static ? '' : `data-act="deck" data-tier="${tier}"`} aria-label="Tier ${ROMAN[tier]} deck, ${count ?? ''} cards left">
    <span class="tier-mark">${ROMAN[tier]}</span>${count != null ? `<span class="left" title="Cards left">${count}</span>` : ''}
  </${tag}>`;
}

function charterHtml(ch, me, opts = {}) {
  const b = me ? bonuses(me) : null;
  const reqs = COLORS.filter(c => ch.req[c] > 0).map(c => {
    const done = b && b[c] >= ch.req[c];
    return `<span class="req c-${c}${done ? ' done' : ''}" title="${ch.req[c]} ${cname(c)} cards">${gem(c, 10)}<b>${ch.req[c]}</b></span>`;
  }).join('');
  const tag = opts.pick ? 'button' : 'div';
  return `<${tag} class="charter${opts.pick ? ' pick' : ''}" ${opts.pick ? `data-act="charter" data-id="${ch.id}"` : ''} title="${esc(ch.name)}: ${ch.points} points. Needs cards you own (bonuses), not tokens.">
    <div class="chead">${charterArt(ch.id)}<span class="pts">${ch.points}</span></div>
    <div class="chname">${esc(ch.name)}</div>
    <div class="reqs">${reqs}</div>
  </${tag}>`;
}

function tokenPile(c, n, opts = {}) {
  const dis = opts.disabled ? ' disabled' : '';
  const label = opts.selected ? `${cname(c)}: ${n} left, ${opts.selected} picked. Tap to put back` : `${cname(c)}: ${n}`;
  const sel = opts.selected ? ` selected s${opts.selected}` : '';
  return `<button class="token tk-${c}${sel}" data-act="${opts.act || 'bank'}" data-c="${c}"${dis} aria-label="${label}">
    ${gem(c, opts.size || 38)}<span class="n">${n}</span></button>`;
}

// ---------- menu ----------

export function menuHtml(app) {
  const joining = app.joinCode;
  return `<div class="menu">
    <div class="hero">
      <div class="logo-gems">${COLORS.map(c => gem(c, 42)).join('')}${gem(WILD, 42)}</div>
      <h1>Void Prospectors</h1>
      <p class="tag">Mine the asteroid belt, build stations and megastructures, win the backing of the great guilds. A card game for 2 to 4 players.</p>
    </div>
    <form class="panel start" data-form="start">
      <label for="name">Your name</label>
      <input id="name" name="name" maxlength="20" autocomplete="nickname" value="${esc(app.name)}" placeholder="Captain name" required>
      ${joining ? `
        <p class="joining">You've been invited to room <b>${esc(joining)}</b>.</p>
        <button class="btn primary big" data-act="join" type="submit">Join the game</button>
        <button class="btn ghost" data-act="forget-room" type="button">Start my own game instead</button>
      ` : `
        <button class="btn primary big" data-act="host" type="submit" ${app.onlineOk ? '' : 'disabled'}>Create an online room</button>
        ${app.onlineOk ? '<p class="hint">You get a link to send your friends. No sign-up for anyone.</p>' : '<p class="hint warn">Online rooms need the hosted version of the game. You can still play on this device below.</p>'}
        <button class="btn big" data-act="local" type="button">Play on this device</button>
        <p class="hint">Against bots, or pass the device around.</p>
      `}
      ${app.resume ? `<button class="btn ghost" data-act="resume" type="button">Resume your room ${esc(app.resume)}</button>` : ''}
    </form>
    <button class="btn link" data-act="rules" type="button">How to play</button>
  </div>`;
}

// ---------- lobby ----------

export function lobbyHtml(app) {
  const L = app.lobby;
  if (!L) return `<div class="lobby"><div class="panel"><p>${statusText(app)}</p></div></div>`;
  const isHost = app.role !== 'guest';
  const link = app.link;
  const seats = L.seats.map((s, i) => `
    <li class="seat${i === app.seat ? ' me' : ''}">
      <span class="seat-n">${i + 1}</span>
      ${app.role === 'local' && s.kind === 'human'
        ? `<input class="seat-name" data-act="rename" data-i="${i}" value="${esc(s.name)}" maxlength="20" aria-label="Player ${i + 1} name">`
        : `<span class="seat-name">${esc(s.name)}${i === app.seat ? ' <em>(you)</em>' : ''}${s.host ? ' <em>host</em>' : ''}</span>`}
      ${s.kind === 'bot' ? (isHost ? `<select data-act="bot-level" data-i="${i}" aria-label="Bot difficulty">
          ${['easy', 'normal', 'hard'].map(l => `<option value="${l}"${s.level === l ? ' selected' : ''}>${l} bot</option>`).join('')}</select>` : `<span class="badge">${esc(s.level)} bot</span>`)
        : s.local ? '<span class="badge">this device</span>' : `<span class="badge ${s.connected ? 'ok' : 'off'}">${s.connected ? 'connected' : 'offline'}</span>`}
      ${isHost ? `<span class="seat-tools">
        <button class="icon" data-act="seat-up" data-i="${i}" aria-label="Move up" ${i === 0 ? 'disabled' : ''}>↑</button>
        ${(s.kind === 'bot' || (app.role === 'local' && i > 0) || (app.role === 'host' && !s.host)) ? `<button class="icon" data-act="seat-remove" data-i="${i}" aria-label="Remove">✕</button>` : ''}
      </span>` : ''}
    </li>`).join('');
  const m = L.settings.modules;
  const mod = (k, title, text) => `<label class="module${m[k] ? ' on' : ''}">
      <input type="checkbox" data-act="module" data-k="${k}" ${m[k] ? 'checked' : ''} ${isHost ? '' : 'disabled'}>
      <span><b>${title}</b><br>${text}</span></label>`;
  return `<div class="lobby">
    <div class="panel">
      <h2>${app.role === 'local' ? 'Game on this device' : 'Room ' + esc(L.code)}</h2>
      ${app.role !== 'local' ? `
        <div class="invite"><input id="invite-link" readonly value="${esc(link)}" aria-label="Invite link">
        <button class="btn primary" data-act="copy-link">Copy link</button></div>
        <p class="hint">Send this link to up to 3 friends. ${app.role === 'host' ? 'Keep this tab open while you play: your browser runs the game.' : ''}</p>
        <p class="status s-${esc(app.status)}">${statusText(app)}</p>` : ''}
      <h3>Players (${L.seats.length}/4)</h3>
      <ol class="seats">${seats}</ol>
      ${isHost ? `<div class="row">
        <button class="btn" data-act="add-bot" ${L.seats.length >= 4 ? 'disabled' : ''}>Add a bot</button>
        ${app.role === 'local' ? `<button class="btn" data-act="add-local" ${L.seats.length >= 4 ? 'disabled' : ''}>Add a player on this device</button>` : ''}
      </div>` : ''}
    </div>
    <div class="panel">
      <h3>Rules</h3>
      <label class="field">Points to win
        <select data-act="target" ${isHost ? '' : 'disabled'}>
          ${[10, 12, 15, 18, 21].map(t => `<option value="${t}"${L.settings.target === t ? ' selected' : ''}>${t}${t === 15 ? ' (standard)' : t < 15 ? ' (quick)' : ' (long)'}</option>`).join('')}
        </select></label>
      <h3>Expansion modules</h3>
      ${mod('events', 'Cosmic Events', 'Every few turns a new event bends one rule: solar wind, ion storms, stardust rushes and more.')}
      ${mod('captains', 'Captains', 'Each player picks one of two captains with a special power.')}
      ${mod('contracts', 'Contracts', 'Three public goals worth bonus points for whoever completes them first.')}
      ${isHost ? `<button class="btn primary big" data-act="start" ${L.seats.length < 2 ? 'disabled' : ''}>Launch the game</button>
        ${L.seats.length < 2 ? '<p class="hint">Add a bot or wait for a friend to join.</p>' : ''}` : '<p class="hint">Waiting for the host to launch the game…</p>'}
    </div>
    ${app.role !== 'local' ? chatPanel(app) : ''}
  </div>`;
}

function chatPanel(app) {
  return `<div class="panel chatpanel"><h3>Chat</h3><div class="chatlog" id="chatlog">${chatLines(app)}</div>
    <form data-form="chat" class="chat"><input name="msg" maxlength="200" placeholder="Say something…" aria-label="Chat message" autocomplete="off"><button class="btn">Send</button></form></div>`;
}

export function chatLines(app) {
  const chat = app.lobby?.chat || [];
  return chat.map(m => `<p><b>${esc(m.from)}:</b> ${esc(m.text)}</p>`).join('') || '<p class="hint">No messages yet.</p>';
}

export function statusText(app) {
  return {
    online: app.role === 'host' ? 'Room is open.' : 'Connected to the host.',
    connecting: 'Connecting…',
    claiming: 'Reopening your room (this can take up to a minute after a reload)…',
    reconnecting: 'Connection lost. Reconnecting…',
    'host-offline': 'The host is not online right now. Retrying…',
    failed: 'Could not open the room. Check your connection and reload the page.',
    local: '',
  }[app.status] || '';
}

// ---------- game ----------

export function gameShellHtml(app) {
  return `<div class="game">
    <header class="top" id="top"></header>
    <div class="table">
      <section class="board" id="board" aria-label="Board"></section>
      <aside class="side">
        <div id="players" class="players"></div>
        <div class="feed panel">
          <div class="tabs"><b>Log</b></div>
          <div class="log" id="log" aria-live="polite"></div>
          ${app.role !== 'local' ? `<form data-form="chat" class="chat"><input name="msg" maxlength="200" placeholder="Chat…" aria-label="Chat message" autocomplete="off"><button class="btn">Send</button></form>` : ''}
        </div>
      </aside>
    </div>
    <footer class="dock" id="dock"></footer>
  </div>`;
}

export function topHtml(app) {
  const v = app.view;
  const ev = v.event ? eventDef(v.event) : null;
  const who = waitingOn(v);
  const turnName = v.phase === 'over' ? 'Game over' : v.phase === 'captains' ? 'Choosing captains' : `${esc(v.players[v.turn].name)}'s turn`;
  return `<span class="brand">Void Prospectors</span>
    <span class="chip">Round ${v.round}</span>
    <span class="chip turn${who.includes(app.seat) ? ' mine' : ''}">${who.includes(app.seat) && v.phase !== 'captains' ? 'Your turn' : turnName}</span>
    <span class="chip">First to ${v.settings.target}${v.finalRound ? ' · final round!' : ''}</span>
    ${ev ? `<span class="chip event" title="${esc(ev.text)}"><b>${esc(ev.name)}:</b> ${esc(ev.text)} <em>${v.eventTurns} turn${v.eventTurns > 1 ? 's' : ''} left</em></span>` : ''}
    <span class="spacer"></span>
    ${app.role !== 'local' ? `<span class="chip net s-${esc(app.status)}">${app.status === 'online' ? 'Online' : esc(statusText(app))}</span>` : ''}
    ${app.role !== 'local' ? '<button class="btn small" data-act="copy-link">Invite link</button>' : ''}
    <button class="btn small assist${app.assist ? ' on' : ''}" data-act="assist" aria-pressed="${app.assist ? 'true' : 'false'}" title="Show only what you still need for each card">Assist</button>
    <button class="btn small" data-act="rules">Rules</button>
    <button class="btn small" data-act="leave">Leave</button>`;
}

export function boardHtml(app) {
  const v = app.view;
  const me = v.players[app.seat];
  const myTurn = app.seat >= 0 && v.phase === 'action' && v.turn === app.seat;
  const charters = v.charters.map(id => charterHtml(CHARTERS[id], me)).join('') || '<p class="hint">All charters are taken.</p>';
  const tiers = [3, 2, 1].map(t => `<div class="tier tier-${t}">
      ${cardBack(t, v.deckCounts[t], { focused: app.focus?.kind === 'deck' && app.focus.tier === t })}
      <div class="slots">${v.market[t].map(id => id == null ? cardHtml(null) : cardHtml(CARDS[id], {
        affordable: myTurn && me && payment(v, me, CARDS[id]),
        focused: app.focus?.kind === 'card' && app.focus.id === id,
        need: app.assist && me ? assistNeed(v, me, CARDS[id]) : null,
      })).join('')}</div></div>`).join('');
  const sel = app.sel;
  const bank = TOKEN_TYPES.map(c => {
    const count = sel.filter(x => x === c).length;
    return tokenPile(c, v.bank[c] - count, {
      selected: count || 0,
      disabled: c === WILD || !myTurn || (!count && !canAddToken(v, me, sel, c)),
    });
  }).join('');
  const contracts = v.contracts?.length ? `<div class="contracts"><h4>Contracts</h4>${v.contracts.map(k => {
    const d = contractDef(k.id);
    return `<div class="contract${k.owner != null ? ' done' : ''}"><b>${esc(d.name)}</b> <span class="pts">+${d.points}</span><br><span>${esc(d.text)}</span>${k.owner != null ? `<em>${esc(v.players[k.owner].name)}</em>` : ''}</div>`;
  }).join('')}</div>` : '';
  return `<div class="charters">${charters}</div>
    <div class="market">${tiers}</div>
    <div class="bank-wrap"><div class="bank" aria-label="Crystal bank">${bank}</div></div>
    ${contracts}`;
}

export function canAddToken(v, me, sel, c) {
  if (!me || c === WILD || v.bank[c] <= sel.filter(x => x === c).length) return false;
  if (sel.length === 0) return true;
  if (sel.length === 1 && sel[0] === c) return v.bank[c] >= takeTwoMin(v, me);
  if (sel.includes(c)) return false;
  if (sel.length === 2 && sel[0] === sel[1]) return false;
  return sel.length < maxDifferent(v, me);
}

export function playersHtml(app) {
  const v = app.view;
  const who = waitingOn(v);
  return v.players.map((p, i) => {
    const b = bonuses(p);
    const seat = app.lobby?.seats[i];
    const cap = p.captain ? captainDef(p.captain) : null;
    const offline = seat && seat.kind === 'human' && !seat.local && !seat.connected;
    return `<div class="pl${who.includes(i) ? ' active' : ''}${i === app.seat ? ' me' : ''}">
      <div class="pl-head">
        <span class="pl-name">${esc(p.name)}${i === app.seat ? ' (you)' : ''}${seat?.kind === 'bot' ? ' <em>bot</em>' : ''}${seat?.autopilot ? ' <em>autopilot</em>' : ''}${offline ? ' <em class="off">offline</em>' : ''}</span>
        <span class="pl-score" title="Points">${score(v, p)}</span>
      </div>
      <div class="pl-grid" role="table" aria-label="Cards and tokens">
        <span role="rowheader" class="lab"></span>${TOKEN_TYPES.map(c => `<span class="h">${gem(c, 15)}</span>`).join('')}
        <span role="rowheader" class="lab">Cards</span>${COLORS.map(c => `<b title="${cname(c)} bonus">${b[c] || '·'}</b>`).join('')}<b></b>
        <span role="rowheader" class="lab">Tokens</span>${TOKEN_TYPES.map(c => `<i title="${cname(c)} tokens">${p.tokens[c] || '·'}</i>`).join('')}
      </div>
      <div class="pl-meta">
        <span title="Tokens held"${tokenTotal(p) >= tokenLimit(v, p) ? ' class="full"' : ''}>${tokenTotal(p)}/${tokenLimit(v, p)} tokens</span>
        <span>${p.cards.length} cards</span>
        ${p.reserved.length ? `<span>${p.reserved.length} reserved</span>` : ''}
        ${p.charters.length ? `<span class="gold">${p.charters.length} charter${p.charters.length > 1 ? 's' : ''}</span>` : ''}
        ${cap ? `<span class="cap" title="${esc(cap.text)}">${esc(cap.name)}</span>` : ''}
      </div>
      ${app.role === 'host' && offline && v.phase !== 'over' ? `<button class="btn small" data-act="autopilot" data-i="${i}">${seat.autopilot ? 'Stop autopilot' : 'Let a bot play for them'}</button>` : ''}
      ${i !== app.seat && p.reserved.length ? `<div class="pl-res">${p.reserved.map(r => r.id == null ? cardBack(r.tier, null, { mini: true, static: true }) : cardHtml(CARDS[r.id], { mini: true, static: true })).join('')}</div>` : ''}
    </div>`;
  }).join('');
}

// Log lines are plain text from the engine. Colour every crystal word and card
// name in its crystal colour. Player names are cut out first so a player called
// "Ice" doesn't turn blue.
const CARD_COLOR = new Map(CARDS.map(c => [c.name, c.color]));
const WORD_COLOR = new Map(TOKEN_TYPES.map(c => [c, c]));
const reEsc = s => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const LOG_RE = new RegExp(`\\b(${[...[...CARD_COLOR.keys()].sort((a, b) => b.length - a.length), ...WORD_COLOR.keys()].map(reEsc).join('|')})\\b`, 'g');

function colorLog(text, names) {
  const parts = [text];
  for (const n of names.filter(Boolean).sort((a, b) => b.length - a.length)) {
    for (let i = parts.length - 1; i >= 0; i -= 2) {
      const bits = parts[i].split(n);
      if (bits.length > 1) parts.splice(i, 1, ...bits.flatMap((b, k) => (k ? [n, b] : [b])));
    }
  }
  return parts.map((s, i) => (i % 2 ? esc(s) : s.split(LOG_RE).map((w, k) => {
    if (!(k % 2)) return esc(w);
    const c = CARD_COLOR.get(w) || WORD_COLOR.get(w);
    return `<span class="lc lc-${c}">${esc(w)}</span>`;
  }).join(''))).join('');
}

export function logHtml(app) {
  const v = app.view;
  const names = v.players.map(p => p.name);
  return v.log.slice(-40).map(l => `<p${l.pi === app.seat ? ' class="mine"' : ''}>${colorLog(l.text, names)}</p>`).join('');
}

// The dock: your own resources plus the action panel.
export function dockHtml(app) {
  const v = app.view;
  const me = v.players[app.seat];
  if (!me) return `<div class="action"><p>You are watching this game.</p></div>`;
  const b = bonuses(me);
  const res = `<div class="mine">
    <div class="mytokens">${TOKEN_TYPES.map(c => {
      const d = app.discard[c] || 0;
      return `<button class="token small tk-${c}${d ? ' selected' : ''}" data-act="mytoken" data-c="${c}" ${v.phase === 'discard' && v.turn === app.seat && me.tokens[c] - d > 0 ? '' : 'disabled'} aria-label="${cname(c)}: ${me.tokens[c]} tokens, ${c === WILD ? 0 : b[c]} bonus">
        ${gem(c, 30)}<span class="n">${me.tokens[c] - d}</span>${c !== WILD ? `<span class="bon" title="Bonus">+${b[c]}</span>` : ''}</button>`;
    }).join('')}
      <span class="limit${tokenTotal(me) >= tokenLimit(v, me) ? ' full' : ''}" title="Tokens held / limit">${tokenTotal(me)}/${tokenLimit(v, me)}</span>
    </div>
    <div class="myres">
      ${me.reserved.map(r => cardHtml(CARDS[r.id], { mini: true, act: 'card', affordable: v.turn === app.seat && v.phase === 'action' && payment(v, me, CARDS[r.id]), focused: app.focus?.kind === 'card' && app.focus.id === r.id, need: app.assist ? assistNeed(v, me, CARDS[r.id]) : null })).join('')}
      ${me.reserved.length < reserveLimit(v, me) || v.event === 'ionStorm' ? `<span class="hint small">Reserved ${me.reserved.length}/${reserveLimit(v, me) || (me.captain === 'salvager' ? 4 : 3)}</span>` : ''}
    </div>
    <div class="myscore"><b>${score(v, me)}</b><span>points</span>${me.captain ? `<span class="cap" title="${esc(captainDef(me.captain).text)}">${esc(captainDef(me.captain).name)}</span>` : ''}</div>
  </div>`;
  return res + `<div class="action" id="action">${actionHtml(app, v, me)}</div>`;
}

function actionHtml(app, v, me) {
  if (v.phase === 'over') return `<p><b>Game over.</b></p><button class="btn primary" data-act="show-results">See results</button>`;
  if (v.phase === 'captains') {
    if (me.captain) return `<p>You signed <b>${esc(captainDef(me.captain).name)}</b>. Waiting for the others…</p>`;
    return `<p>Choose your captain.</p><button class="btn primary" data-act="show-captains">Choose</button>`;
  }
  const myTurn = v.turn === app.seat;
  if (v.phase === 'discard' && myTurn) {
    const chosen = Object.values(app.discard).reduce((a, b) => a + b, 0);
    return `<p>You have too many tokens. Tap your tokens to return <b>${v.pending.count}</b> to the bank (${chosen}/${v.pending.count}).</p>
      <div class="row"><button class="btn primary" data-act="do-discard" ${chosen === v.pending.count ? '' : 'disabled'}>Return tokens</button>
      <button class="btn" data-act="clear-discard">Reset</button></div>`;
  }
  if (v.phase === 'charter' && myTurn) return `<p>Several charters want to back you. Pick one.</p><button class="btn primary" data-act="show-charters">Choose a charter</button>`;

  const f = app.focus;
  if (f?.kind === 'card') {
    const card = CARDS[f.id];
    const own = me.reserved.some(r => r.id === f.id);
    const need = effectiveCost(v, me, card);
    const pay = payment(v, me, card);
    const canRes = !own && me.reserved.length < reserveLimit(v, me);
    const payTxt = pay ? TOKEN_TYPES.filter(c => pay[c]).map(c => `${gem(c, 16)}${pay[c]}`).join(' ') || 'nothing' : '';
    const short = pay ? 0 : COLORS.reduce((s, c) => s + Math.max(0, need[c] - me.tokens[c]), 0) - me.tokens[WILD];
    return `<div class="focus">${cardHtml(card, { static: true, need: app.assist ? assistNeed(v, me, card) : need })}
      <div class="focus-info">
        <p><b>${esc(card.name)}</b> · ${card.points} pts · gives ${gem(card.color, 16)} ${cname(card.color)}</p>
        <p class="hint">${pay ? `You pay ${payTxt}` : `You are ${short} crystal${short > 1 ? 's' : ''} short.`}</p>
        <div class="row">
          <button class="btn primary" data-act="buy" ${myTurn && v.phase === 'action' && pay ? '' : 'disabled'}>Build</button>
          ${own ? '' : `<button class="btn" data-act="reserve" ${myTurn && v.phase === 'action' && canRes ? '' : 'disabled'}>Reserve${v.bank[WILD] ? ' (+ stardust)' : ''}</button>`}
          <button class="btn ghost" data-act="unfocus">Close</button>
        </div>
        ${myTurn ? '' : '<p class="hint">Wait for your turn to act.</p>'}
      </div></div>`;
  }
  if (f?.kind === 'deck') {
    const canRes = me.reserved.length < reserveLimit(v, me) && v.deckCounts[f.tier] > 0;
    return `<div class="focus">${cardBack(f.tier, v.deckCounts[f.tier], { static: true })}
      <div class="focus-info"><p>Reserve the top card of the Tier ${ROMAN[f.tier]} deck without showing it to anyone.</p>
      <div class="row"><button class="btn primary" data-act="reserve-deck" ${myTurn && v.phase === 'action' && canRes ? '' : 'disabled'}>Reserve hidden card</button>
      <button class="btn ghost" data-act="unfocus">Close</button></div></div></div>`;
  }
  if (!myTurn) {
    const who = v.players[v.turn];
    return `<p>Waiting for <b>${esc(who.name)}</b>…</p><p class="hint">Tap any card to look at it.</p>`;
  }
  if (app.sel.length) {
    return `<p>Take ${app.sel.map(c => gem(c, 22)).join(' ')}?</p>
      <div class="row"><button class="btn primary" data-act="take">Take crystals</button><button class="btn" data-act="clear-sel">Clear</button></div>
      <p class="hint">${app.sel.length === 1 ? (v.bank[app.sel[0]] >= takeTwoMin(v, me) ? 'Tap the same colour again to take 2, or pick other colours.' : 'Pick up to ' + (maxDifferent(v, me) - 1) + ' more different colours. Tap a picked colour to put it back.') : app.sel[0] === app.sel[1] ? 'Tap it a third time to put both back.' : 'Tap a picked colour to put it back.'}</p>`;
  }
  const noMove = !COLORS.some(c => v.bank[c] > 0) && me.reserved.length >= reserveLimit(v, me);
  return `<p><b>Your turn.</b> Take crystals from the bank, or tap a card to build or reserve it.</p>
    <p class="hint">Up to ${maxDifferent(v, me)} different colours, or 2 of one colour when the bank has ${takeTwoMin(v, me)}+.</p>
    ${noMove ? '<button class="btn" data-act="pass">Pass (no legal move)</button>' : ''}`;
}

// ---------- modals ----------

export function captainsModal(app) {
  const me = app.view.players[app.seat];
  return `<h2>Choose your captain</h2><p>Your captain's power lasts the whole game.</p>
    <div class="choices">${me.captainOffer.map(id => {
      const c = captainDef(id);
      return `<button class="choice" data-act="pick-captain" data-id="${id}"><b>${esc(c.name)}</b><span>${esc(c.text)}</span></button>`;
    }).join('')}</div>`;
}

export function chartersModal(app) {
  const v = app.view;
  const me = v.players[app.seat];
  return `<h2>Choose a charter</h2><p>Only one charter can back you this turn. The others stay on the board.</p>
    <div class="choices">${v.pending.options.map(id => charterHtml(CHARTERS[id], me, { pick: true })).join('')}</div>`;
}

export function resultsModal(app) {
  const v = app.view;
  const rows = (v.ranking || []).map((i, k) => {
    const p = v.players[i];
    return `<tr class="${v.winners.includes(i) ? 'win' : ''}"><td>${k + 1}</td><td>${esc(p.name)}</td><td>${score(v, p)}</td><td>${p.cards.length}</td><td>${p.charters.length}</td></tr>`;
  }).join('');
  const isHost = app.role !== 'guest';
  return `<h2>${v.winners.includes(app.seat) ? 'You win!' : esc(v.winners.map(i => v.players[i].name).join(' and ')) + ' win' + (v.winners.length > 1 ? '' : 's') + '!'}</h2>
    <table class="results"><thead><tr><th>#</th><th>Player</th><th>Points</th><th>Cards</th><th>Charters</th></tr></thead><tbody>${rows}</tbody></table>
    <p class="hint">Ties go to the player with fewer cards.</p>
    <div class="row">${isHost ? '<button class="btn primary" data-act="again">Back to the lobby</button>' : '<p>Waiting for the host to start a new game.</p>'}
    <button class="btn" data-act="close-modal">Look at the board</button></div>`;
}

export function leaveModal(app) {
  if (app.role === 'guest') {
    return `<h2>Leave the game?</h2><p>You can come back with the invite link while the host keeps the room open.</p>
    <div class="row"><button class="btn primary" data-act="leave-confirm">Leave</button><button class="btn" data-act="close-modal">Stay</button></div>`;
  }
  const host = app.role === 'host';
  return `<h2>Leave the game?</h2>
    <p><b>Leave for now</b> keeps the game saved on this device so you can resume it later.${host ? ' The game pauses for everyone until you come back.' : ''}</p>
    <p><b>End the game</b> deletes it for good.${host ? ' Everyone in the room is sent back to the start screen.' : ''}</p>
    <div class="row"><button class="btn primary" data-act="leave-confirm">Leave for now</button>
    <button class="btn danger" data-act="end-game">End the game</button>
    <button class="btn ghost" data-act="close-modal">Stay</button></div>`;
}

export function handoffModal(name) {
  return `<h2>Pass the device to ${esc(name)}</h2><p>It's ${esc(name)}'s turn. Tap when ready so nobody sees anyone else's hidden cards.</p>
    <div class="row"><button class="btn primary big" data-act="close-modal">I'm ${esc(name)}, show my turn</button></div>`;
}

export function rulesHtml() {
  const g = c => gem(c, 18);
  return `<h2>How to play Void Prospectors</h2>
  <p>You run a mining outfit in the asteroid belt. Collect crystals, spend them on drill rigs, stations and megastructures, and win the backing of the great guilds. The first prospector to reach the target score (15 by default) triggers the final round; when everyone has had the same number of turns, the highest score wins. Ties go to whoever built fewer cards.</p>
  <h3>Crystals</h3>
  <p>Five crystals: ${COLORS.map(c => `${g(c)} ${cname(c)}`).join(', ')}. ${g(WILD)} Stardust is wild and stands in for any crystal, but you only get it by reserving.</p>
  <h3>On your turn, do one thing</h3>
  <ul>
    <li><b>Take 3 different crystals</b> from the bank.</li>
    <li><b>Take 2 crystals of one colour</b>, only if the bank has at least 4 of it.</li>
    <li><b>Reserve a card</b> from the board or the top of a deck, and take 1 Stardust. You can hold 3 reserved cards; only you can build them.</li>
    <li><b>Build a card</b> from the board or your reserve by paying its cost.</li>
  </ul>
  <p>You can hold at most 10 tokens. If you go over, return tokens of your choice at the end of your turn.</p>
  <h3>Cards</h3>
  <p>Every card you build gives a permanent bonus crystal of its colour: each bonus takes 1 crystal of that colour off every future cost. Cards in Tier I are cheap engines, Tier II and III are worth more points. When you build or reserve from the board, a new card from the same deck fills the gap.</p>
  <h3>Charters</h3>
  <p>At the end of your turn, if your bonuses meet a charter's requirement, that guild backs you for 3 points. It costs no action. Only one charter can join you per turn.</p>
  <h3>Expansion modules</h3>
  <p><b>Cosmic Events.</b> One event is always in play and changes a rule for everyone. A new event arrives every few turns (one more turn than there are players), so each player gets to be first to use one:</p>
  <ul>${EVENTS.filter(e => !e.id.startsWith('calm')).map(e => `<li><b>${esc(e.name)}:</b> ${esc(e.text)}</li>`).join('')}<li>Some rounds are quiet.</li></ul>
  <p><b>Captains.</b> Each player picks one of two random captains before the first turn:</p>
  <ul>${CAPTAINS.map(c => `<li><b>${esc(c.name)}:</b> ${esc(c.text)}</li>`).join('')}</ul>
  <p><b>Contracts.</b> Three public goals are revealed. The first player to meet one at the end of their turn claims its points:</p>
  <ul>${CONTRACTS.map(c => `<li><b>${esc(c.name)} (+${c.points}):</b> ${esc(c.text)}</li>`).join('')}</ul>
  <div class="row"><button class="btn primary" data-act="close-modal">Got it</button></div>`;
}

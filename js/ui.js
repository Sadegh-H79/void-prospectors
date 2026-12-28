// Void Prospectors: HTML for every screen. Pure functions from app state to
// markup strings; main.js owns events. The parts of the game screen come as
// lists, one string per element, so that patch.js can skip the ones that did not
// change. Every name or text that came from a player goes through esc(). All interface text comes from i18n.js.

import { COLORS, WILD, TOKEN_TYPES, CARDS, CHARTERS, CAPTAINS, EVENTS, CONTRACTS, CITADELS } from './cards.js';
import {
  bonuses, score, effectiveCost, payment, tokenTotal, tokenLimit, reserveLimit, ownReserveLimit, maxDifferent, takeTwoMin, pairExtra,
  waitingOn, captainsLeft, captainPicker, hasContract, citadelProgress, CITADEL_BACKSTOP,
} from './engine.js';
import { gem, charterArt } from './art.js';
import { box } from './patch.js';
import {
  t, getLang, colorName as cname, cardName, charterName, captainName, captainText, eventName, eventText,
  contractName, contractText, contractGoal, citadelName, listJoin,
} from './i18n.js';

export const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const bdi = s => `<bdi>${esc(s)}</bdi>`;
const ROMAN = { 1: 'I', 2: 'II', 3: 'III' };

const langButton = (cls = 'btn small') => `<button class="${cls} lang" data-act="lang" type="button" lang="${getLang() === 'fa' ? 'en' : 'fa'}" aria-label="${esc(t('langSwitchLabel'))}"><span class="l-long">${t('langSwitch')}</span><span class="l-short">${getLang() === 'fa' ? 'EN' : 'فا'}</span></button>`;

// ---------- small pieces ----------

// Crystals are always called by name, in their own colour. cw() is one crystal's
// name; rich() escapes a plain text and colours every crystal name in it.
const cw = c => `<span class="lc lc-${c}">${esc(cname(c))}</span>`;
// The same few texts come back on every render, so each one is worked out once.
const richTexts = new Map();
const rich = text => {
  let html = richTexts.get(text);
  if (html == null) {
    html = TOKEN_TYPES.reduce((s, c) => s.replace(new RegExp(`(?<!\\p{L})${cname(c)}(?!\\p{L})`, 'gu'), cw(c)), esc(text));
    richTexts.set(text, html);
  }
  return html;
};

// need: what you still have to pay for each colour (assist mode or the focus panel).
// Colours you already fully cover are dimmed; reduced ones show the smaller number.
function costPips(cost, need) {
  return COLORS.filter(c => cost[c] > 0).map(c => {
    const n = need ? need[c] : cost[c];
    const cls = need && n <= 0 ? ' covered' : need && n < cost[c] ? ' reduced' : '';
    return `<span class="pip${cls}" title="${esc(cname(c))}">${gem(c, 24, need && n <= 0 ? '✓' : n)}</span>`;
  }).join('');
}

// Assist mode: what is left to collect for a card after your bonuses and tokens.
function assistNeed(v, me, card) {
  const eff = effectiveCost(v, me, card);
  return Object.fromEntries(COLORS.map(c => [c, Math.max(0, eff[c] - me.tokens[c])]));
}

function cardHtml(card, opts = {}) {
  if (!card) return `<div class="card empty" aria-hidden="true"></div>`;
  const cls = ['card', `t${card.tier}`, `c-${card.color}`];
  if (opts.affordable) cls.push('affordable');
  if (opts.focused) cls.push('focused');
  if (opts.mini) cls.push('mini');
  const tag = opts.static ? 'div' : 'button';
  const label = t('cardLabel', {
    name: cardName(card), tier: ROMAN[card.tier], pts: card.points, color: cname(card.color),
    cost: COLORS.filter(c => card.cost[c]).map(c => `${card.cost[c]} ${cname(c)}`).join(t('comma')),
  });
  return `<${tag} class="${cls.join(' ')}" ${opts.static ? '' : `data-act="${opts.act || 'card'}" data-id="${card.id}"`} aria-label="${esc(label)}" title="${esc(label)}">
    <div class="ctop"><span class="pts">${card.points || ''}</span><span class="bonus">${gem(card.color, 32)}</span></div>
    <div class="cost n${COLORS.filter(c => card.cost[c] > 0).length}">${costPips(card.cost, opts.need)}</div>
  </${tag}>`;
}

function cardBack(tier, count, opts = {}) {
  const tag = opts.static ? 'div' : 'button';
  return `<${tag} class="card back t${tier}${opts.mini ? ' mini' : ''}${opts.focused ? ' focused' : ''}" ${opts.static ? '' : `data-act="deck" data-tier="${tier}"`} aria-label="${esc(t('deckLabel', { tier: ROMAN[tier], n: count ?? '' }))}">
    <span class="tier-mark">${ROMAN[tier]}</span>${count != null ? `<span class="left" title="${esc(t('cardsLeft'))}">${count}</span>` : ''}
  </${tag}>`;
}

// A charter is a square guild tile: points in a band across the top, the guild's
// emblem, and the cards it needs as small coloured cards centred along the bottom.
function charterHtml(ch, me, opts = {}) {
  const b = me ? bonuses(me) : null;
  const theme = COLORS[ch.id % COLORS.length];
  const reqs = COLORS.filter(c => ch.req[c] > 0).map(c => {
    const done = b && b[c] >= ch.req[c];
    return `<span class="req c-${c}${done ? ' done' : ''}" title="${esc(t('charterReq', { n: ch.req[c], color: cname(c) }))}">${gem(c, 12)}<b>${ch.req[c]}</b></span>`;
  }).join('');
  const tag = opts.pick ? 'button' : 'div';
  return `<${tag} class="charter c-${theme}${opts.pick ? ' pick' : ''}" data-ch="${ch.id}" ${opts.pick ? `data-act="charter" data-id="${ch.id}"` : ''} title="${esc(t('charterTitle', { name: charterName(ch), pts: ch.points }))}">
    <span class="ctile"><span class="cband"><span class="pts">${ch.points}</span></span><span class="cemblem">${charterArt(ch.id, theme)}</span></span>
    <span class="reqs">${reqs}</span>
  </${tag}>`;
}

function tokenPile(c, n, opts = {}) {
  const dis = opts.disabled ? ' disabled' : '';
  const label = opts.selected ? t('tokenPicked', { color: cname(c), n, k: opts.selected }) : t('tokenLabel', { color: cname(c), n });
  const sel = opts.selected ? ` selected s${opts.selected}${opts.last ? ' last' : ''}` : '';
  return `<button class="token tk-${c}${sel}" data-act="bank" data-c="${c}"${dis} aria-label="${esc(label)}">
    ${gem(c, 38)}<span class="n">${n}</span></button>`;
}

// ---------- menu ----------

export function menuHtml(app) {
  const joining = app.joinCode;
  return `<div class="menu">
    <div class="menu-lang">${langButton()}</div>
    <div class="hero">
      <div class="logo-gems">${COLORS.map(c => gem(c, 42)).join('')}${gem(WILD, 42)}</div>
      <h1>${t('title')}</h1>
      <p class="tag">${t('tagline')}</p>
    </div>
    <form class="panel start" data-form="start">
      <label for="name">${t('yourName')}</label>
      <input id="name" name="name" maxlength="20" autocomplete="nickname" value="${esc(app.name)}" placeholder="${esc(t('namePlaceholder'))}" required>
      ${joining ? `
        <p class="joining">${t('invited', { code: esc(joining) })}</p>
        <button class="btn primary big" data-act="join" type="submit">${t('joinGame')}</button>
        <button class="btn ghost" data-act="forget-room" type="button">${t('startOwn')}</button>
      ` : `
        <button class="btn primary big" data-act="host" type="submit" ${app.onlineOk ? '' : 'disabled'}>${t('createRoom')}</button>
        ${app.onlineOk ? `<p class="hint">${t('createHint')}</p>` : `<p class="hint warn">${t('onlineWarn')}</p>`}
        <button class="btn big" data-act="local" type="button">${t('playLocal')}</button>
        <p class="hint">${t('playLocalHint')}</p>
      `}
      ${app.resume ? `<button class="btn ghost" data-act="resume" type="button">${t('resumeRoom', { code: esc(app.resume) })}</button>` : ''}
    </form>
    <button class="btn link" data-act="rules" type="button">${t('howToPlay')}</button>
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
        ? `<input class="seat-name" data-act="rename" data-i="${i}" value="${esc(s.name)}" maxlength="20" aria-label="${esc(t('playerName', { n: i + 1 }))}">`
        : `<span class="seat-name">${esc(s.name)}${i === app.seat ? ` <em>${t('you')}</em>` : ''}${s.host ? ` <em>${t('host')}</em>` : ''}</span>`}
      ${s.kind === 'bot' ? (isHost ? `<select data-act="bot-level" data-i="${i}" aria-label="${esc(t('botDifficulty'))}">
          ${['easy', 'normal', 'hard'].map(l => `<option value="${l}"${s.level === l ? ' selected' : ''}>${t('botLevel.' + l)}</option>`).join('')}</select>` : `<span class="badge">${esc(t('botLevel.' + s.level))}</span>`)
        : s.local ? `<span class="badge">${t('thisDevice')}</span>` : `<span class="badge ${s.connected ? 'ok' : 'off'}">${s.connected ? t('connected') : t('offline')}</span>`}
      ${isHost ? `<span class="seat-tools">
        <button class="icon" data-act="seat-up" data-i="${i}" aria-label="${esc(t('moveUp'))}" ${i === 0 ? 'disabled' : ''}>↑</button>
        ${(s.kind === 'bot' || (app.role === 'local' && i > 0) || (app.role === 'host' && !s.host)) ? `<button class="icon" data-act="seat-remove" data-i="${i}" aria-label="${esc(t('remove'))}">✕</button>` : ''}
      </span>` : ''}
    </li>`).join('');
  const m = L.settings.modules;
  const mod = (k, title, text) => `<label class="module${m[k] ? ' on' : ''}">
      <input type="checkbox" data-act="module" data-k="${k}" ${m[k] ? 'checked' : ''} ${isHost ? '' : 'disabled'}>
      <span><b>${title}</b><br>${text}</span></label>`;
  return `<div class="lobby">
    <div class="lobby-bar"><button class="btn small" data-act="lobby-back" type="button">${t('back')}</button>${langButton()}</div>
    <div class="panel">
      <h2>${app.role === 'local' ? t('localGame') : t('room', { code: esc(L.code) })}</h2>
      ${app.role !== 'local' ? `
        <div class="invite"><input id="invite-link" readonly value="${esc(link)}" aria-label="${esc(t('inviteLink'))}" dir="ltr">
        <button class="btn primary" data-act="copy-link">${t('copyLink')}</button></div>
        <p class="hint">${t('sendLink')} ${app.role === 'host' ? t('keepOpen') : ''}</p>
        <p class="status s-${esc(app.status)}">${statusText(app)}</p>` : ''}
      <h3>${t('players', { n: L.seats.length })}</h3>
      <ol class="seats">${seats}</ol>
      ${isHost ? `<div class="row">
        <button class="btn" data-act="add-bot" ${L.seats.length >= 4 ? 'disabled' : ''}>${t('addBot')}</button>
        ${app.role === 'local' ? `<button class="btn" data-act="add-local" ${L.seats.length >= 4 ? 'disabled' : ''}>${t('addLocal')}</button>` : ''}
      </div>` : ''}
    </div>
    <div class="panel">
      <h3>${t('rules')}</h3>
      <label class="field">${t('pointsToWin')}
        <select data-act="target" ${isHost && !m.citadels ? '' : 'disabled'}>
          ${[10, 12, 15, 18, 21].map(n => `<option value="${n}"${L.settings.target === n ? ' selected' : ''}>${n}${n === 15 ? t('standard') : n < 15 ? t('quick') : t('long')}</option>`).join('')}
        </select></label>
      ${m.citadels ? `<p class="hint">${t('targetCitadels', { n: CITADEL_BACKSTOP })}</p>` : ''}
      <h3>${t('modules')}</h3>
      ${mod('events', t('modEvents'), t('modEventsText'))}
      ${mod('captains', t('modCaptains'), t('modCaptainsText'))}
      ${mod('contracts', t('modContracts'), t('modContractsText'))}
      ${mod('citadels', t('modCitadels'), t('modCitadelsText'))}
      ${isHost ? `<button class="btn primary big" data-act="start" ${L.seats.length < 2 ? 'disabled' : ''}>${t('launch')}</button>
        ${L.seats.length < 2 ? `<p class="hint">${t('addBotHint')}</p>` : ''}` : `<p class="hint">${t('waitHost')}</p>`}
    </div>
    ${app.role !== 'local' ? chatPanel(app) : ''}
  </div>`;
}

function chatPanel(app) {
  return `<div class="panel chatpanel"><h3>${t('chat')}</h3><div class="chatlog" id="chatlog">${chatLines(app)}</div>
    <form data-form="chat" class="chat"><input name="msg" maxlength="200" placeholder="${esc(t('saySomething'))}" aria-label="${esc(t('chatMessage'))}" autocomplete="off" dir="auto"><button class="btn">${t('send')}</button></form></div>`;
}

function chatLines(app) {
  const chat = app.lobby?.chat || [];
  return chat.map(m => `<p dir="auto"><b>${esc(m.from)}:</b> ${esc(m.text)}</p>`).join('') || `<p class="hint">${t('noMessages')}</p>`;
}

function statusText(app) {
  if (app.status === 'local') return '';
  if (app.status === 'online') return t(app.role === 'host' ? 'status.onlineHost' : 'status.onlineGuest');
  const s = t('status.' + app.status);
  return s.startsWith('status.') ? '' : s;
}

// ---------- game ----------

export function gameShellHtml(app) {
  return `<div class="game">
    <header class="top" id="top"></header>
    <div class="table">
      <section class="board" id="board" aria-label="${esc(t('board'))}"></section>
      <aside class="side">
        <div id="players" class="players"></div>
        <div class="feed panel">
          <div class="tabs"><b>${t('log')}</b></div>
          <div class="log" id="log" aria-live="polite"></div>
          ${app.role !== 'local' ? `<form data-form="chat" class="chat"><input name="msg" maxlength="200" placeholder="${esc(t('chatShort'))}" aria-label="${esc(t('chatMessage'))}" autocomplete="off" dir="auto"><button class="btn">${t('send')}</button></form>` : ''}
        </div>
      </aside>
    </div>
    <footer class="dock" id="dock"></footer>
  </div>`;
}

export function topParts(app) {
  const v = app.view;
  const who = waitingOn(v);
  const picker = v.phase === 'captains' ? captainPicker(v) : -1;
  const turnName = v.phase === 'over' ? t('gameOver')
    : v.phase === 'captains' ? (picker >= 0 ? t('pickingCaptain', { name: bdi(v.players[picker].name) }) : t('choosingCaptains'))
      : t('turnOf', { name: bdi(v.players[v.turn].name) });
  return [
    `<span class="brand">${t('title')}</span>`,
    `<span class="chip">${t('round', { n: v.round })}</span>`,
    `<span class="chip turn${who.includes(app.seat) ? ' mine' : ''}">${who.includes(app.seat) && v.phase !== 'over' ? t('yourTurn') : turnName}</span>`,
    `<span class="chip">${v.settings.modules?.citadels ? t('foundCitadel') : t('firstTo', { n: v.settings.target })}${v.finalRound ? t('finalRound') : ''}</span>`,
    '<span class="spacer"></span>',
    app.role !== 'local' && `<span class="chip net s-${esc(app.status)}">${app.status === 'online' ? t('online') : ['joining', 'blocked', 'no-server', 'host-offline'].includes(app.status) ? t('status.connecting') : esc(statusText(app))}</span>`,
    app.role !== 'local' && `<button class="btn small" data-act="copy-link">${t('inviteLink')}</button>`,
    langButton(),
    `<button class="btn small assist${app.assist ? ' on' : ''}" data-act="assist" aria-pressed="${app.assist ? 'true' : 'false'}" title="${esc(t('assistTitle'))}">${t('assist')}</button>`,
    `<button class="btn small" data-act="rules">${t('rules')}</button>`,
    `<button class="btn small" data-act="leave">${t('leave')}</button>`,
  ].filter(Boolean);
}

// Cosmic events: each has its own icon and colour. `at` says which part of the
// table the rule touches, so that part can carry the event's mark.
const EVENT_LOOK = {
  calm: { c: '#8fa3c7', i: '<circle cx="12" cy="12" r="4"/><ellipse cx="12" cy="12" rx="10" ry="4"/>' },
  calm2: { c: '#8fa3c7', i: '<path d="M12 3v18M3 12h18M7 7l10 10M17 7 7 17"/>' },
  solarWind: { c: '#ffb13d', at: 'tier1', i: '<circle cx="7" cy="12" r="4"/><path d="M14 7c3-2 4 2 7 0M14 12c3-2 4 2 7 0M14 17c3-2 4 2 7 0"/>' },
  marketCrash: { c: '#ff8a4d', at: 'tier2', i: '<path d="M4 20V11l5 3v-3l5 3V5h5v15z"/>' },
  ionStorm: { c: '#6ec3ff', at: 'reserve', i: '<path d="M13 2 5 13h6l-1 9 9-12h-6z"/>' },
  goldRush: { c: '#ffcc4d', at: 'reserve', i: '<path d="M10 3l2 6 6 2-6 2-2 6-2-6-6-2 6-2zM19 15l1 2.5 2.5 1-2.5 1-1 2.5-1-2.5-2.5-1 2.5-1z"/>' },
  supplySurge: { c: '#36d690', at: 'bank', i: '<path d="M12 21V8M6 13l6-6 6 6M5 3h14"/>' },
  embargo: { c: '#ff6352', at: 'limit', i: '<circle cx="12" cy="12" r="9"/><path d="M6 18 18 6"/>' },
  bounty: { c: '#c79bff', at: 'reserve', i: '<path d="M4 9a9 9 0 0 1 16 0M20 4v5h-5M20 15a9 9 0 0 1-16 0M4 20v-5h5"/>' },
  luckyStrike: { c: '#5fe3c0', at: 'bank', i: '<path d="M12 3l2.7 5.8 6.3.8-4.6 4.3 1.2 6.3L12 17l-5.6 3.2 1.2-6.3L3 9.6l6.3-.8z"/>' },
  meteor: { c: '#ff9d6b', at: 'bank', i: '<circle cx="8" cy="16" r="5"/><path d="M12 11l9-8M14 15l7-5M8 9l5-6"/>' },
};
const eventLook = id => EVENT_LOOK[id] || EVENT_LOOK.calm;
const eventIcon = id => `<svg class="evicon" viewBox="0 0 24 24" aria-hidden="true">${eventLook(id).i}</svg>`;

// The event's badge, shown only on the part of the table that it changes.
const eventMark = (v, at) => (v.event && eventLook(v.event).at === at
  ? `<span class="evmark" style="--ev:${eventLook(v.event).c}" title="${esc(eventName(v.event))}: ${esc(eventText(v.event))}">${eventIcon(v.event)}</span>` : '');

function eventBar(v) {
  if (!v.event) return '';
  const total = v.players.length + 1;
  return `<button class="evbar" data-act="show-events" style="--ev:${eventLook(v.event).c}">
    ${eventIcon(v.event)}
    <b class="evname">${esc(eventName(v.event))}</b><span class="evtext">${rich(eventText(v.event))}</span>
    <span class="evmeta"><span class="evdots" role="img" aria-label="${esc(t('turnsLeft', v.eventTurns))}" title="${esc(t('turnsLeft', v.eventTurns))}">${Array.from({ length: total }, (_, i) => `<i class="${i < v.eventTurns ? 'on' : ''}"></i>`).join('')}</span>
    ${v.nextEvent ? `<span class="evnext" style="--ev:${eventLook(v.nextEvent).c}"><em>${t('nextEvent')}:</em> ${eventIcon(v.nextEvent)}<span>${esc(eventName(v.nextEvent))}</span></span>` : ''}</span>
  </button>`;
}

// The large card shown for a moment when a new event starts.
export const eventSplash = id => `<div class="evsplash" style="--ev:${eventLook(id).c}" role="status">${eventIcon(id)}<b>${esc(eventName(id))}</b><p>${rich(eventText(id))}</p></div>`;

export function boardParts(app) {
  const v = app.view;
  const me = v.players[app.seat];
  const myTurn = app.seat >= 0 && v.phase === 'action' && v.turn === app.seat;
  const charters = v.charters.map(id => charterHtml(CHARTERS[id], me)).join('') || `<p class="hint">${t('allChartersTaken')}</p>`;
  const tiers = [3, 2, 1].map(n => `<div class="tier tier-${n}${v.phase === 'drift' && v.turn === app.seat && v.pending.tier === n ? ' drift' : ''}">
      ${cardBack(n, v.deckCounts[n], { focused: app.focus?.kind === 'deck' && app.focus.tier === n })}${eventMark(v, 'tier' + n)}
      <div class="slots">${v.market[n].map(id => id == null ? cardHtml(null) : cardHtml(CARDS[id], {
        affordable: myTurn && me && payment(v, me, CARDS[id]),
        focused: app.focus?.kind === 'card' && app.focus.id === id,
        need: app.assist && me ? assistNeed(v, me, CARDS[id]) : null,
      })).join('')}</div></div>`);
  const sel = app.sel;
  const bank = TOKEN_TYPES.map(c => {
    const count = sel.filter(x => x === c).length;
    return tokenPile(c, v.bank[c] - count, {
      selected: count || 0,
      last: sel.at(-1) === c,
      disabled: c === WILD || !myTurn || (!count && !canAddToken(v, me, sel, c)),
    });
  }).join('');
  const contracts = v.contracts?.length ? `<div class="contracts"><h4>${t('contracts')}</h4>${v.contracts.map(k => {
    const signers = v.players.filter(p => hasContract(p, k.id)).map(p => p.name);
    const mine = me && hasContract(me, k.id);
    return `<div class="contract${mine ? ' done' : ''}"><b>${esc(contractName(k.id))}</b>
      <span class="goal">${t('goal')} ${rich(contractGoal(k.id))}</span>
      <span class="ability">${t('ability')} ${rich(contractText(k.id))}</span>
      ${signers.length ? `<em>${t('signedBy', { names: esc(listJoin(signers)) })}</em>` : ''}</div>`;
  }).join('')}</div>` : '';
  const citadels = v.citadels?.length ? `<div class="contracts citadels"><h4>${t('citadels')}</h4>${v.citadels.map(id => citadelHtml(v, me, id)).join('')}</div>` : '';
  return [
    `<div class="charters">${charters}</div>`,
    eventBar(v),
    box('<div class="market">', tiers),
    `<div class="bank-wrap"><div class="bank" aria-label="${esc(t('bank'))}">${bank}${eventMark(v, 'bank')}</div></div>`,
    citadels || contracts ? `<div class="goals">${citadels}${contracts}</div>` : '',
  ].filter(Boolean);
}

// A citadel's requirement as one line of HTML, for the rules.
function citadelReqText(id) {
  return listJoin(citadelProgress({ players: [] , settings: {} }, { cards: [], charters: [], contracts: [], bonusPts: 0 }, id)
    .map(r => t('citReq.' + r.k, { n: r.need, color: r.c ? cw(r.c) : '', tier: ROMAN[r.t] || '' })));
}

// One citadel tile: each requirement as a chip, ticked off for the viewer.
function citadelHtml(v, me, id) {
  const prog = citadelProgress(v, me || v.players[0], id);
  const parts = prog.map(r => {
    const done = me && r.have >= r.need;
    const label = t('citReq.' + r.k, { n: r.need, color: r.c ? cw(r.c) : '', tier: ROMAN[r.t] || '' });
    const icon = r.k === 'col' ? gem(r.c, 12) : '';
    return `<span class="creq${done ? ' done' : ''}${r.c ? ` lc-${r.c}` : ''}">${icon}<bdi>${label}</bdi>${me ? ` <i dir="ltr">${Math.min(r.have, r.need)}/${r.need}</i>` : ''}</span>`;
  }).join('');
  const founders = v.players.filter(p => p.citadel === id).map(p => p.name);
  return `<div class="contract citadel${me && me.citadel === id ? ' done' : ''}"><b>${esc(citadelName(id))}</b>
    <span class="creqs">${parts}</span>
    ${founders.length ? `<em>${t('foundedBy', { names: esc(listJoin(founders)) })}</em>` : ''}</div>`;
}

export function canAddToken(v, me, sel, c) {
  if (!me || c === WILD || v.bank[c] <= sel.filter(x => x === c).length) return false;
  if (sel.length === 0) return true;
  if (sel.length === 1 && sel[0] === c) return v.bank[c] >= takeTwoMin(v, me);
  if (sel.includes(c)) return false;
  if (sel.length > 1 && sel[0] === sel[1]) return sel.length < 2 + pairExtra(me);
  return sel.length < maxDifferent(v, me);
}

export function playersParts(app) {
  const v = app.view;
  const who = waitingOn(v);
  return v.players.map((p, i) => {
    const b = bonuses(p);
    const seat = app.lobby?.seats[i];
    const offline = seat && seat.kind === 'human' && !seat.local && !seat.connected;
    return `<div class="pl${who.includes(i) ? ' active' : ''}${i === app.seat ? ' me' : ''}">
      <div class="pl-head">
        <span class="pl-name">${esc(p.name)}${i === app.seat ? ' ' + t('you') : ''}${seat?.kind === 'bot' ? ` <em>${t('bot')}</em>` : ''}${seat?.autopilot ? ` <em>${t('autopilot')}</em>` : ''}${offline ? ` <em class="off">${t('offline')}</em>` : ''}</span>
        <span class="pl-score" title="${esc(t('points'))}">${score(v, p)}</span>
      </div>
      <div class="pl-grid" role="table" aria-label="${esc(t('cardsAndTokens'))}">
        <span role="rowheader" class="lab"></span>${TOKEN_TYPES.map(c => `<span class="h">${gem(c, 15)}</span>`).join('')}
        <span role="rowheader" class="lab">${t('cards')}</span>${COLORS.map(c => `<b title="${esc(t('bonusOf', { color: cname(c) }))}">${b[c] || '·'}</b>`).join('')}<b></b>
        <span role="rowheader" class="lab">${t('tokens')}</span>${TOKEN_TYPES.map(c => `<i title="${esc(t('tokensOf', { color: cname(c) }))}">${p.tokens[c] || '·'}</i>`).join('')}
      </div>
      <div class="pl-meta">
        <span title="${esc(t('tokensHeld'))}"${tokenTotal(p) >= tokenLimit(v, p) ? ' class="full"' : ''}>${t('nTokens', { n: tokenTotal(p), max: tokenLimit(v, p) })}</span>
        <span>${t('nCards', p.cards.length)}</span>
        ${p.reserved.length ? `<span>${t('nReserved', p.reserved.length)}</span>` : ''}
        ${p.charters.length ? `<span class="gold">${t('nCharters', p.charters.length)}</span>` : ''}
        ${p.captain ? `<span class="cap" title="${esc(captainText(p.captain))}">${esc(captainName(p.captain))}</span>` : ''}
        ${p.contracts.map(id => `<span class="cap ability" title="${esc(contractText(id))}">${esc(contractName(id))}</span>`).join('')}
        ${p.citadel ? `<span class="gold">${esc(citadelName(p.citadel))}</span>` : ''}
      </div>
      ${app.role === 'host' && offline && v.phase !== 'over' ? `<button class="btn small" data-act="autopilot" data-i="${i}">${seat.autopilot ? t('stopAutopilot') : t('startAutopilot')}</button>` : ''}
      ${i !== app.seat && p.reserved.length ? `<div class="pl-res">${p.reserved.map(r => r.id == null ? cardBack(r.tier, null, { mini: true, static: true }) : cardHtml(CARDS[r.id], { mini: true, static: true })).join('')}</div>` : ''}
    </div>`;
  });
}

// ---------- log ----------

// Each log entry is a key plus arguments from the engine; turn it into text in
// the reader's language with crystal words and card names in their colour.
const cardW = id => `<span class="lc lc-${CARDS[id].color}">${esc(cardName(CARDS[id]))}</span>`;
const tokensW = obj => listJoin(Object.entries(obj || {}).filter(([, n]) => n > 0).map(([c, n]) => `${n} ${cw(c)}`));
const gainW = g => (g && Object.keys(g).length ? ` (${Object.entries(g).map(([c, n]) => `+${n} ${cw(c)}`).join(t('comma'))})` : '');

function logLine(l, v) {
  const a = l.a || {};
  const pn = i => bdi(v.players[i]?.name ?? '');
  switch (l.k) {
    case 'captainsDraft': return t('L.captainsDraft', { p: pn(a.p) });
    case 'first': return t('L.first', { p: pn(a.p) });
    case 'event': case 'newEvent': return t('L.' + l.k, { e: esc(eventName(a.e)), text: rich(eventText(a.e)) });
    case 'signs': return t('L.signs', { p: pn(a.p), cap: `<b>${esc(captainName(a.cap))}</b>` });
    case 'returns': return t('L.returns', { p: pn(a.p), t: tokensW(a.t) });
    case 'pass': return t('L.pass', { p: pn(a.p) });
    case 'take2': return t('L.take2', { p: pn(a.p), c: cw(a.c), extra: a.extra ? `${t('and')}1 ${cw(a.extra)}` : '', gain: gainW(a.gain) });
    case 'take': return t('L.take', { p: pn(a.p), cols: listJoin(a.cols.map(cw)), gain: gainW(a.gain) });
    case 'reserve': return t('L.reserve', { p: pn(a.p), card: a.card != null ? cardW(a.card) : t('L.hidden', { tier: ROMAN[a.tier] }), gain: gainW(a.gain) });
    case 'drift': return t('L.drift', { p: pn(a.p), card: cardW(a.card) });
    case 'build': return t('L.build', { p: pn(a.p), card: cardW(a.card), pts: a.pts ? t('L.pts', { n: a.pts }) : '', gain: gainW(a.gain) });
    case 'charter': return t('L.charter', { p: pn(a.p), ch: `<b>${esc(charterName(CHARTERS[a.ch]))}</b>`, n: a.pts });
    case 'contract': return t('L.contract', { p: pn(a.p), k: `<b>${esc(contractName(a.k))}</b>`, text: rich(contractText(a.k)) });
    case 'citadel': return t('L.citadel', { p: pn(a.p), c: `<b>${esc(citadelName(a.c))}</b>` }) + (a.final ? ' ' + t('L.finalNow') : '');
    case 'final': return t('L.final', { p: pn(a.p), n: a.n });
    case 'over': return t('L.over', [listJoin(a.w.map(pn)), a.n, a.w.length]);
    default: return esc(l.text || '');
  }
}

// The last 40 lines of the game, and online the newest chat messages under them.
export function logLines(app) {
  const v = app.view;
  const chat = app.role === 'local' ? [] : (app.lobby?.chat || []).slice(-6);
  return [
    ...v.log.slice(-40).map(l => `<p${l.pi === app.seat ? ' class="mine"' : ''}>${logLine(l, v)}</p>`),
    ...chat.map(m => `<p class="chatline"><b>${esc(m.from)}:</b> ${esc(m.text)}</p>`),
  ];
}

// ---------- dock ----------

// The dock: your own resources plus the action panel.
export function dockParts(app) {
  const v = app.view;
  const me = v.players[app.seat];
  if (!me) return [`<div class="action"><p>${t('watching')}</p></div>`];
  const b = bonuses(me);
  const res = `<div class="mine">
    <div class="mytokens">${TOKEN_TYPES.map(c => {
      const d = app.discard[c] || 0;
      return `<button class="token small tk-${c}${d ? ' selected' : ''}" data-act="mytoken" data-c="${c}" ${v.phase === 'discard' && v.turn === app.seat && me.tokens[c] - d > 0 ? '' : 'disabled'} aria-label="${esc(t('myTokenLabel', { color: cname(c), n: me.tokens[c], b: c === WILD ? 0 : b[c] }))}">
        ${gem(c, 30)}<span class="n">${me.tokens[c] - d}</span>${c !== WILD ? `<span class="bon" title="${esc(t('bonus'))}">+${b[c]}</span>` : ''}</button>`;
    }).join('')}
      <span class="limit${tokenTotal(me) >= tokenLimit(v, me) ? ' full' : ''}" title="${esc(t('tokensLimit'))}">${tokenTotal(me)}/${tokenLimit(v, me)}${eventMark(v, 'limit')}</span>
    </div>
    <div class="myres">
      ${me.reserved.map(r => cardHtml(CARDS[r.id], { mini: true, act: 'card', affordable: v.turn === app.seat && v.phase === 'action' && payment(v, me, CARDS[r.id]), focused: app.focus?.kind === 'card' && app.focus.id === r.id, need: app.assist ? assistNeed(v, me, CARDS[r.id]) : null })).join('')}
      ${me.reserved.length < reserveLimit(v, me) || v.event === 'ionStorm' ? `<span class="hint small">${t('reservedN', { n: me.reserved.length, max: ownReserveLimit(me) })}${eventMark(v, 'reserve')}</span>` : ''}
    </div>
    <div class="myscore"><b>${score(v, me)}</b><span>${t('pointsWord')}</span>${me.captain ? `<span class="cap" title="${esc(captainText(me.captain))}">${esc(captainName(me.captain))}</span>` : ''}</div>
  </div>`;
  return [res, `<div class="action" id="action">${actionHtml(app, v, me)}</div>`];
}

function actionHtml(app, v, me) {
  if (v.phase === 'over') return `<p><b>${t('gameOver')}.</b></p><button class="btn primary" data-act="show-results">${t('seeResults')}</button>`;
  if (v.phase === 'captains') {
    if (me.captain) return `<p>${t('youSigned', { name: bdi(captainName(me.captain)) })}</p>`;
    const picker = captainPicker(v);
    if (picker !== app.seat) return `<p>${t('waitCaptain', { name: bdi(v.players[picker]?.name) })}</p><button class="btn" data-act="show-captains">${t('seeCaptains')}</button>`;
    return `<p>${t('chooseCaptainShort')}</p><button class="btn primary" data-act="show-captains">${t('choose')}</button>`;
  }
  const myTurn = v.turn === app.seat;
  if (v.phase === 'discard' && myTurn) {
    const chosen = Object.values(app.discard).reduce((x, y) => x + y, 0);
    return `<p>${t('tooMany', { n: v.pending.count, k: chosen })}</p>
      <div class="row"><button class="btn primary" data-act="do-discard" ${chosen === v.pending.count ? '' : 'disabled'}>${t('returnTokens')}</button>
      <button class="btn" data-act="clear-discard">${t('reset')}</button></div>`;
  }
  if (v.phase === 'charter' && myTurn) return `<p>${t('severalCharters')}</p><button class="btn primary" data-act="show-charters">${t('chooseCharter')}</button>`;

  const f = app.focus;
  if (v.phase === 'drift' && myTurn) {
    const picked = f?.kind === 'card' && v.market[v.pending.tier].includes(f.id) ? CARDS[f.id] : null;
    return `<div class="focus">${picked ? cardHtml(picked, { static: true }) : ''}<div class="focus-info">
      <p>${t('driftPick', { tier: ROMAN[v.pending.tier] })}</p>
      <div class="row"><button class="btn primary" data-act="drift" ${picked ? '' : 'disabled'}>${t('driftSend')}</button></div></div></div>`;
  }
  // The action phase, or choosing an extra card in the same reserve action.
  const canAct = myTurn && v.phase === 'action';
  const canPickRes = canAct || (myTurn && v.phase === 'reserve');
  if (f?.kind === 'card') {
    const card = CARDS[f.id];
    const own = me.reserved.some(r => r.id === f.id);
    const need = effectiveCost(v, me, card);
    const pay = payment(v, me, card);
    const canRes = !own && me.reserved.length < reserveLimit(v, me);
    const payTxt = pay ? TOKEN_TYPES.filter(c => pay[c]).map(c => `${gem(c, 16)}${pay[c]}`).join(' ') || t('nothing') : '';
    const short = pay ? 0 : COLORS.reduce((s, c) => s + Math.max(0, need[c] - me.tokens[c]), 0) - me.tokens[WILD];
    return `<div class="focus">${cardHtml(card, { static: true, need: app.assist ? assistNeed(v, me, card) : need })}
      <div class="focus-info">
        <p><b>${esc(cardName(card))}</b> · ${t('ptsGives', { pts: card.points, gem: gem(card.color, 16), color: cw(card.color) })}</p>
        <p class="hint">${pay ? t('youPay', { pay: payTxt }) : t('short', short)}</p>
        <div class="row">
          <button class="btn primary" data-act="buy" ${canAct && pay ? '' : 'disabled'}>${t('build')}</button>
          ${own ? '' : `<button class="btn" data-act="reserve" ${canPickRes && canRes ? '' : 'disabled'}>${v.bank[WILD] && v.phase !== 'reserve' ? rich(t('reserveStardust')) : t('reserve')}${eventMark(v, 'reserve')}</button>`}
          <button class="btn ghost" data-act="unfocus">${t('close')}</button>
        </div>
        ${myTurn ? '' : `<p class="hint">${t('waitTurn')}</p>`}
      </div></div>`;
  }
  if (f?.kind === 'deck') {
    const canRes = me.reserved.length < reserveLimit(v, me) && v.deckCounts[f.tier] > 0;
    return `<div class="focus">${cardBack(f.tier, v.deckCounts[f.tier], { static: true })}
      <div class="focus-info"><p>${t('reserveTop', { tier: ROMAN[f.tier] })}</p>
      <div class="row"><button class="btn primary" data-act="reserve-deck" ${canPickRes && canRes ? '' : 'disabled'}>${t('reserveHidden')}</button>
      <button class="btn ghost" data-act="unfocus">${t('close')}</button></div></div></div>`;
  }
  if (!myTurn) {
    const who = v.players[v.turn];
    return `<p>${t('waitingFor', { name: bdi(who.name) })}</p><p class="hint">${t('tapAnyCard')}</p>`;
  }
  if (v.phase === 'reserve') {
    return `<p>${rich(t('reserveMore', { n: Math.min(v.pending.left, reserveLimit(v, me) - me.reserved.length) }))}</p>
      <div class="row"><button class="btn primary" data-act="end-reserve">${t('reserveDone')}</button></div>`;
  }
  if (app.sel.length) {
    const hint = app.sel.length === 1
      ? (v.bank[app.sel[0]] >= takeTwoMin(v, me) ? t('hintTake2') : t('hintMore', { n: maxDifferent(v, me) - 1 }))
      : app.sel.length === 2 && app.sel[0] === app.sel[1] ? (pairExtra(me) ? `${t('hintPairExtra')} ` : '') + t('hintThird') : t('hintPutBack');
    return `<p>${t('takeQ', { gems: app.sel.map(c => gem(c, 22)).join(' ') })}</p>
      <div class="row"><button class="btn primary" data-act="take">${t('takeCrystals')}</button><button class="btn" data-act="clear-sel">${t('clear')}</button></div>
      <p class="hint">${hint}</p>`;
  }
  const noMove = !COLORS.some(c => v.bank[c] > 0) && me.reserved.length >= reserveLimit(v, me);
  return `<p>${t('yourTurnLong')}</p>
    <p class="hint">${t('yourTurnHint', { n: maxDifferent(v, me), k: takeTwoMin(v, me) })}</p>
    ${noMove ? `<button class="btn" data-act="pass">${t('pass')}</button>` : ''}`;
}

// ---------- modals ----------

// Every modal gets a small close button in its top corner.
export const closeX = () => `<button class="sheet-x" data-act="close-modal" aria-label="${esc(t('closeDialog'))}" title="${esc(t('closeDialog'))}">✕</button>`;

export function captainsModal(app) {
  const v = app.view;
  const picker = captainPicker(v);
  const left = new Set(captainsLeft(v));
  const owners = id => v.players.filter(p => p.captain === id).map(p => bdi(p.name)).join(', ');
  return `<h2>${t('chooseCaptain')}</h2>
    ${picker >= 0 && picker !== app.seat ? `<p class="hint">${t('pickNow', { name: bdi(v.players[picker].name) })}</p>` : ''}
    <div class="choices">${v.captainPool.map(id => {
      const mine = picker === app.seat && left.has(id);
      const by = owners(id);
      return `<button class="choice" data-act="pick-captain" data-id="${id}" ${mine ? '' : 'disabled'}><b>${esc(captainName(id))}</b><span>${rich(captainText(id))}</span>${by ? `<em>${t('chosenBy', { name: by })}</em>` : ''}</button>`;
    }).join('')}</div>`;
}

export function eventsModal(app) {
  const v = app.view;
  const row = (label, id, extra = '') => `<div class="choice info"><em>${label}${extra}</em><b>${esc(eventName(id))}</b><span>${rich(eventText(id))}</span></div>`;
  return `<h2>${t('eventsTitle')}</h2><div class="choices">${row(t('eventNow'), v.event, ` · ${t('turnsLeft', v.eventTurns)}`)}${v.nextEvent ? row(t('nextEvent'), v.nextEvent) : ''}</div>`;
}

export function chartersModal(app) {
  const v = app.view;
  const me = v.players[app.seat];
  return `<h2>${t('chooseCharterTitle')}</h2><p>${t('charterIntro')}</p>
    <div class="choices">${v.pending.options.map(id => charterHtml(CHARTERS[id], me, { pick: true })).join('')}</div>`;
}

export function resultsModal(app) {
  const v = app.view;
  const cit = !!v.settings.modules?.citadels;
  const rows = (v.ranking || []).map((i, k) => {
    const p = v.players[i];
    return `<tr class="${v.winners.includes(i) ? 'win' : ''}"><td>${k + 1}</td><td>${esc(p.name)}</td>${cit ? `<td>${p.citadel ? esc(citadelName(p.citadel)) : '–'}</td>` : ''}<td>${score(v, p)}</td><td>${p.cards.length}</td><td>${p.charters.length}</td></tr>`;
  }).join('');
  const isHost = app.role !== 'guest';
  return `<h2>${v.winners.includes(app.seat) ? t('youWin') : t('wins', [esc(listJoin(v.winners.map(i => v.players[i].name))), v.winners.length])}</h2>
    <table class="results"><thead><tr><th>#</th><th>${t('player')}</th>${cit ? `<th>${t('citadel')}</th>` : ''}<th>${t('points')}</th><th>${t('cards')}</th><th>${t('charters')}</th></tr></thead><tbody>${rows}</tbody></table>
    <p class="hint">${cit ? t('tiesCitadel') : t('tiesFewer')}</p>
    <div class="row">${isHost ? `<button class="btn primary" data-act="again">${t('backLobby')}</button>` : `<p>${t('waitNewGame')}</p>`}
    <button class="btn" data-act="close-modal">${t('lookBoard')}</button></div>`;
}

export function leaveModal(app) {
  if (app.role === 'guest') {
    return `<h2>${t('leaveQ')}</h2><p>${t('leaveGuest')}</p>
    <div class="row"><button class="btn primary" data-act="leave-confirm">${t('leave')}</button><button class="btn" data-act="close-modal">${t('stay')}</button></div>`;
  }
  const host = app.role === 'host';
  return `<h2>${t('leaveQ')}</h2>
    <p>${t('leaveNowText')}${host ? t('leaveNowHost') : ''}</p>
    <p>${t('endText')}${host ? t('endHost') : ''}</p>
    <div class="row"><button class="btn primary" data-act="leave-confirm">${t('leaveNow')}</button>
    <button class="btn danger" data-act="end-game">${t('endGame')}</button>
    <button class="btn ghost" data-act="close-modal">${t('stay')}</button></div>`;
}

export function handoffModal(name) {
  return `<h2>${t('passDevice', { name: bdi(name) })}</h2><p>${t('passText', { name: bdi(name) })}</p>
    <div class="row"><button class="btn primary big" data-act="close-modal">${t('imReady', { name: bdi(name) })}</button></div>`;
}

export function rulesHtml() {
  const g = c => gem(c, 18);
  const R = getLang() === 'fa' ? RULES_FA : RULES_EN;
  return R({
    colors: COLORS.map(c => `${g(c)} ${cw(c)}`).join(t('comma')),
    wild: `${g(WILD)} ${cw(WILD)}`,
    dust: cw(WILD),
    events: EVENTS.filter(e => !e.id.startsWith('calm')).map(e => `<li><b>${esc(eventName(e.id))}:</b> ${rich(eventText(e.id))}</li>`).join(''),
    captains: CAPTAINS.map(c => `<li><b>${esc(captainName(c.id))}:</b> ${rich(captainText(c.id))}</li>`).join(''),
    contracts: CONTRACTS.map(c => `<li><b>${esc(contractName(c.id))}:</b> ${rich(contractGoal(c.id))} → ${rich(contractText(c.id))}</li>`).join(''),
    citadels: CITADELS.filter(c => !c.color || c.color === COLORS[0]).map(c => `<li><b>${esc(c.color ? t('colourCitadels') : citadelName(c.id))}:</b> ${citadelReqText(c.id)}</li>`).join(''),
    backstop: CITADEL_BACKSTOP,
  });
}

const RULES_EN = x => `<h2>How to play Void Prospectors</h2>
  <p>You run a mining outfit in the asteroid belt. Collect crystals, spend them on drill rigs, stations and megastructures, and win the backing of the great guilds. The first prospector to reach the target score (15 by default) triggers the final round; when everyone has had the same number of turns, the highest score wins. Ties go to whoever built fewer cards.</p>
  <h3>Crystals</h3>
  <p>Five crystals: ${x.colors}. ${x.wild} is wild and stands in for any crystal, but you only get it by reserving.</p>
  <h3>On your turn, do one thing</h3>
  <ul>
    <li><b>Take 3 different crystals</b> from the bank.</li>
    <li><b>Take 2 crystals of one colour</b>, only if the bank has at least 4 of it.</li>
    <li><b>Reserve a card</b> from the board or the top of a deck, and take 1 ${x.dust}. You can hold 3 reserved cards; only you can build them.</li>
    <li><b>Build a card</b> from the board or your reserve by paying its cost.</li>
  </ul>
  <p>You can hold at most 10 tokens. If you go over, return tokens of your choice at the end of your turn.</p>
  <h3>Cards</h3>
  <p>Every card you build gives a permanent bonus crystal of its colour: each bonus takes 1 crystal of that colour off every future cost. Cards in Tier I are cheap engines, Tier II and III are worth more points. When you build or reserve from the board, a new card from the same deck fills the gap.</p>
  <h3>Charters</h3>
  <p>At the end of your turn, if your bonuses (the cards you own, not your tokens) meet a charter's requirement, that guild backs you for 3 points. It costs no action. Only one charter can join you per turn.</p>
  <h3>Expansion modules</h3>
  <p><b>Cosmic Events.</b> One event is always in play and changes a rule for everyone. A new event arrives every few turns (one more turn than there are players), so each player gets to be first to use one. The next event is always shown, so you can plan for it:</p>
  <ul>${x.events}<li>Some rounds are quiet.</li></ul>
  <p><b>Captains.</b> Before the first turn, as many random captains as there are players are revealed. Everyone sees the same ones. Players choose one each, one at a time, from the first player to the last in turn order. A chosen captain stays available, so several players can have the same captain. The captains are:</p>
  <ul>${x.captains}</ul>
  <p><b>Contracts.</b> Three public goals are revealed. They give no points: at the end of your turn, if you meet one, you sign it and keep its ability for the rest of the game. Every player can sign every contract.</p>
  <ul>${x.contracts}</ul>
  <p><b>Citadels.</b> Three citadels are revealed and the points target is not used. A citadel needs some points plus certain cards. At the end of your turn, if you meet a citadel's needs you found it (at most one per player) and the final round starts. Others can still found a citadel, the same one or another, before the game ends. Players who founded a citadel rank above everyone else; among them the most points wins, then fewer cards. If nobody founds one, reaching ${x.backstop} points also starts the final round.</p>
  <ul>${x.citadels}</ul>
  <div class="row"><button class="btn primary" data-act="close-modal">Got it</button></div>`;

const RULES_FA = x => `<h2>آموزش کاوشگران خلأ</h2>
  <p>تو یک گروه معدن‌کاوی در کمربند سیارک‌ها را اداره می‌کنی. کریستال جمع کن، آن‌ها را خرج دکل‌های حفاری، ایستگاه‌ها و ابرسازه‌ها کن و حمایت صنف‌های بزرگ را به دست بیاور. اولین کاوشگری که به امتیاز هدف برسد (به‌طور پیش‌فرض 15) دور آخر را شروع می‌کند؛ وقتی همه به یک تعداد نوبت بازی کردند، بیشترین امتیاز برنده است. در تساوی، کسی که کارت کمتری ساخته برنده است.</p>
  <h3>کریستال‌ها</h3>
  <p>پنج کریستال: ${x.colors}. ${x.wild} جوکر است و جای هر کریستالی را می‌گیرد، اما فقط با رزرو کردن به دستش می‌آوری.</p>
  <h3>در نوبتت یکی از این کارها را انجام بده</h3>
  <ul>
    <li><b>3 کریستال متفاوت</b> از بانک بردار.</li>
    <li><b>2 کریستال از یک رنگ</b> بردار، فقط اگر بانک دست‌کم 4 تا از آن رنگ داشته باشد.</li>
    <li><b>یک کارت رزرو کن</b> از روی صفحه یا از بالای یک دسته، و 1 ${x.dust} بردار. می‌توانی 3 کارت رزرو داشته باشی و فقط خودت می‌توانی آن‌ها را بسازی.</li>
    <li><b>یک کارت بساز</b> از روی صفحه یا از رزروهایت، با پرداخت هزینه‌اش.</li>
  </ul>
  <p>حداکثر 10 ژتون می‌توانی نگه داری. اگر بیشتر شد، در پایان نوبتت ژتون‌هایی را که خودت انتخاب می‌کنی برگردان.</p>
  <h3>کارت‌ها</h3>
  <p>هر کارتی که می‌سازی یک پاداش دائمی از رنگ خودش می‌دهد: هر پاداش 1 کریستال از آن رنگ را از هزینه همه کارت‌های بعدی کم می‌کند. کارت‌های سطح I موتورهای ارزان‌اند و سطح II و III امتیاز بیشتری دارند. وقتی کارتی را از روی صفحه می‌سازی یا رزرو می‌کنی، کارت تازه‌ای از همان دسته جایش را پر می‌کند.</p>
  <h3>منشورها</h3>
  <p>در پایان نوبتت، اگر پاداش‌هایت (کارت‌هایی که داری، نه ژتون‌هایت) شرط یک منشور را برآورده کنند، آن صنف با 3 امتیاز از تو حمایت می‌کند. این کار حرکتی نمی‌گیرد. در هر نوبت فقط یک منشور می‌تواند به تو بپیوندد.</p>
  <h3>ماژول‌های توسعه</h3>
  <p><b>رویدادهای کیهانی.</b> همیشه یک رویداد در جریان است که یک قانون را برای همه تغییر می‌دهد. هر چند نوبت (یک نوبت بیشتر از تعداد بازیکنان) رویداد تازه‌ای می‌آید، تا هر بازیکن یک بار اولین نفری باشد که از آن استفاده می‌کند. رویداد بعدی همیشه پیداست تا بتوانی برایش برنامه بریزی:</p>
  <ul>${x.events}<li>بعضی دورها آرام‌اند.</li></ul>
  <p><b>کاپیتان‌ها.</b> پیش از نوبت اول، به تعداد بازیکنان کاپیتان تصادفی رو می‌شود و همه همان‌ها را می‌بینند. بازیکنان یکی‌یکی و به ترتیب نوبت، از اولین بازیکن تا آخرین، یک کاپیتان انتخاب می‌کنند. کاپیتان انتخاب‌شده در دسترس می‌ماند، پس چند بازیکن می‌توانند کاپیتان یکسانی داشته باشند. کاپیتان‌ها:</p>
  <ul>${x.captains}</ul>
  <p><b>قراردادها.</b> سه هدف عمومی رو می‌شود. امتیازی نمی‌دهند: در پایان نوبتت اگر یکی را برآورده کنی، آن را امضا می‌کنی و تا پایان بازی توانایی‌اش را داری. هر بازیکن می‌تواند همه قراردادها را امضا کند.</p>
  <ul>${x.contracts}</ul>
  <p><b>ارگ‌ها.</b> سه ارگ رو می‌شود و امتیاز هدف استفاده نمی‌شود. هر ارگ مقداری امتیاز به‌علاوه کارت‌های مشخصی می‌خواهد. در پایان نوبتت اگر شرط یک ارگ را برآورده کنی آن را بنا می‌کنی (هر بازیکن حداکثر یکی) و دور آخر شروع می‌شود. بقیه هنوز می‌توانند پیش از پایان بازی ارگی بنا کنند، همان یا یکی دیگر. بازیکنانی که ارگ بنا کرده‌اند بالاتر از بقیه‌اند؛ میان آن‌ها بیشترین امتیاز برنده است و بعد کارت کمتر. اگر کسی ارگی بنا نکند، رسیدن به ${x.backstop} امتیاز هم دور آخر را شروع می‌کند.</p>
  <ul>${x.citadels}</ul>
  <div class="row"><button class="btn primary" data-act="close-modal">فهمیدم</button></div>`;

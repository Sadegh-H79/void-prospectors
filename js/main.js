// Void Prospectors: app controller. Screens, input handling, and wiring the
// game host / guest networking to the UI.

import { viewFor, waitingOn, captainPicker } from './engine.js';
import { GameHost, loadSavedHost, forgetHost } from './host.js';
import { HostNet, GuestNet, makeRoomCode, validRoomCode, netAvailable, loadPeerLib } from './net.js';
import { loadCardArt, loadCharterArt, prepareGems } from './art.js';
import { CHARTERS } from './cards.js';
import * as UI from './ui.js';
import { t, tErr, applyLang, setLang, getLang } from './i18n.js';
import * as Anim from './anim.js';
import { patch, patchLog, setHtml } from './patch.js';

const $ = s => document.querySelector(s);
const root = $('#app');
const store = {
  get(k) { try { return localStorage.getItem(k); } catch { return null; } },
  set(k, v) { try { localStorage.setItem(k, v); } catch { /* private mode */ } },
  del(k) { try { localStorage.removeItem(k); } catch { /* ignore */ } },
};

let inFrame = false;
try { inFrame = window.top !== window.self; } catch { inFrame = true; }

const app = {
  screen: 'menu', role: null, code: null, host: null, net: null,
  cid: store.get('vp-cid') || (crypto.randomUUID ? crypto.randomUUID() : String(Math.random()).slice(2)),
  name: store.get('vp-name') || '',
  seat: -1, lobby: null, view: null, status: 'local',
  sel: [], focus: null, discard: {}, modal: null,
  assist: store.get('vp-assist') === '1',
  onlineOk: netAvailable() && !inFrame,
  joinCode: null, resume: null, link: '',
  shell: null, resultsShown: false, lastActing: null,
  conn2cid: new Map(), cid2conn: new Map(),
};
store.set('vp-cid', app.cid);

// ---------- start-up ----------

async function init() {
  applyLang();
  const gems = prepareGems();
  const room = new URLSearchParams(location.search).get('room');
  if (validRoomCode(room) && app.onlineOk) {
    const saved = loadSavedHost(room);
    if (saved && saved.lobby?.seats?.some(s => s.host && s.cid === app.cid)) { await gems; return startHost(room, saved); }
    // A guest who reloads mid-game goes straight back in, under the same id,
    // so the host gives them their seat again.
    if (store.get('vp-guest-room') === room && app.name) { await gems; return startGuest(room); }
    app.joinCode = room;
  }
  const last = store.get('vp-last-room');
  if (!app.joinCode && validRoomCode(last) && loadSavedHost(last)?.lobby && app.onlineOk) app.resume = last;
  refresh();
  // The menu is up. While the player types a name, fetch what a game needs.
  await gems;
  loadCardArt();
  if (app.onlineOk) loadPeerLib();
}

function setUrl(code) {
  try {
    const u = new URL(location.href);
    if (code) u.searchParams.set('room', code); else u.searchParams.delete('room');
    history.replaceState(null, '', u);
  } catch { /* sandboxed */ }
}

function inviteLink(code) {
  try {
    const u = new URL(location.href);
    u.search = '';
    u.hash = '';
    u.searchParams.set('room', code);
    return u.toString();
  } catch { return `?room=${code}`; }
}

// ---------- host ----------

function startHost(code, saved) {
  app.role = 'host';
  app.code = code;
  app.link = inviteLink(code);
  app.status = 'connecting';
  app.host = new GameHost({ code, online: true, saved, send: sendToCid, onLocal: hostUpdate });
  if (FAST) app.host.botDelay = 40;
  if (!saved) app.host.addHuman({ cid: app.cid, name: app.name, host: true });
  store.set('vp-last-room', code);
  setUrl(code);
  app.net = new HostNet(code, {
    onOpen: () => {},
    onStatus: s => { app.status = s; refresh(); },
    onMessage: onHostMessage,
    onLeave: connId => {
      const cid = app.conn2cid.get(connId);
      app.conn2cid.delete(connId);
      if (cid && app.cid2conn.get(cid) === connId) {
        app.cid2conn.delete(cid);
        app.host.spectators.delete(cid);
        app.host.disconnect(cid);
      }
    },
  });
  app.net.start();
  hostUpdate();
  app.host.runBots();
}

function sendToCid(cid, msg) {
  const connId = app.cid2conn.get(cid);
  if (connId) app.net?.send(connId, msg);
}

function onHostMessage(connId, msg) {
  const h = app.host;
  if (msg.t === 'hello') {
    const cid = String(msg.cid || '').slice(0, 64);
    if (!cid || cid === app.cid) { app.net.send(connId, { t: 'error', msg: 'You are already the host of this room in another tab.' }); return; }
    const old = app.cid2conn.get(cid);
    if (old && old !== connId) { app.conn2cid.delete(old); app.net.drop(old); }
    app.conn2cid.set(connId, cid);
    app.cid2conn.set(cid, connId);
    const seat = h.addHuman({ cid, name: msg.name });
    if (seat < 0) {
      h.spectators.add(cid);
      if (seat === -2) app.net.send(connId, { t: 'error', msg: 'This room is full. You can watch.' });
      h.push(cid, -1);
    }
    return;
  }
  const cid = app.conn2cid.get(connId);
  if (!cid) return;
  if (msg.t === 'act') {
    const seat = h.seatOfCid(cid);
    if (seat < 0) return;
    const err = h.act(seat, msg.a);
    if (err) app.net.send(connId, { t: 'error', msg: err });
  } else if (msg.t === 'chat') {
    h.chat(cid, msg.text);
  }
}

// Testing aid: add #fast to the URL to make bots move almost instantly.
const FAST = location.hash === '#fast';

function hostUpdate() {
  const h = app.host;
  app.lobby = h.publicLobby();
  app.seat = h.seatOfCid(app.cid);
  app.view = h.state ? viewFor(h.state, app.seat) : null;
  setScreen(app.view ? 'game' : 'lobby');
  refresh();
}

// ---------- local (this device) ----------

function startLocal(saved) {
  app.role = 'local';
  app.code = 'local';
  app.status = 'local';
  app.host = new GameHost({ code: 'local', online: false, saved, onLocal: localUpdate });
  if (FAST) app.host.botDelay = 40;
  if (!saved) {
    app.host.addHuman({ cid: app.cid, name: app.name, local: true });
    app.host.addBot('normal');
  }
  localUpdate();
  app.host.runBots();
}

function localHumans() {
  return app.host.lobby.seats.map((s, i) => (s.kind === 'human' ? i : -1)).filter(i => i >= 0);
}

function localUpdate() {
  const h = app.host;
  app.lobby = h.publicLobby();
  const humans = localHumans();
  if (h.state) {
    const waiting = waitingOn(h.state).filter(i => humans.includes(i));
    const acting = waiting.length ? waiting[0] : (app.lastActing ?? humans[0] ?? 0);
    if (humans.length > 1 && acting !== app.lastActing && app.lastActing != null && h.state.phase !== 'over') {
      clearUi();
      app.modal = { kind: 'handoff', name: h.state.players[acting].name };
    }
    app.lastActing = acting;
    app.seat = acting;
    app.view = viewFor(h.state, acting);
  } else {
    app.seat = humans[0] ?? 0;
    app.view = null;
    app.lastActing = null;
  }
  setScreen(app.view ? 'game' : 'lobby');
  refresh();
}

// ---------- guest ----------

function startGuest(code) {
  app.role = 'guest';
  app.code = code;
  app.link = inviteLink(code);
  store.set('vp-guest-room', code);
  setUrl(code);
  app.status = 'connecting';
  setScreen('lobby');
  app.net = new GuestNet(code, {
    onOpen: () => app.net.send({ t: 'hello', cid: app.cid, name: app.name }),
    onStatus: s => { app.status = s; refresh(); },
    onMessage: msg => {
      if (msg.t === 'sync' && msg.lobby) {
        app.seat = Number.isInteger(msg.seat) ? msg.seat : -1;
        app.lobby = msg.lobby;
        app.view = msg.view && Array.isArray(msg.view.players) ? msg.view : null;
        setScreen(app.view ? 'game' : 'lobby');
        refresh();
      } else if (msg.t === 'closed') {
        leave();
        toast(t('hostEnded'));
      } else if (msg.t === 'error') toast(tErr(String(msg.msg || t('wrong'))));
    },
  });
  app.net.start();
  refresh();
}

// ---------- actions ----------

function dispatch(action) {
  if (app.role === 'guest') {
    if (!app.net.send({ t: 'act', a: action })) toast(t('notConnected'));
  } else {
    const err = app.host.act(app.seat, action);
    if (err) toast(tErr(err));
  }
  clearUi();
  refresh();
}

function clearUi() {
  app.sel = [];
  app.focus = null;
  app.discard = {};
}

function leave() {
  app.net?.close();
  if (app.role === 'guest') store.del('vp-guest-room');
  if (app.host) clearTimeout(app.host.botTimer);
  if (app.role === 'local' && app.host?.state?.phase === 'over') forgetHost('local');
  Object.assign(app, {
    screen: 'menu', role: null, code: null, host: null, net: null, seat: -1, lobby: null, view: null,
    status: 'local', modal: null, joinCode: null, shell: null, resultsShown: false, lastActing: null,
  });
  app.conn2cid.clear();
  app.cid2conn.clear();
  clearUi();
  Anim.resetEvent();
  setUrl(null);
  const last = store.get('vp-last-room');
  app.resume = validRoomCode(last) && loadSavedHost(last)?.lobby && app.onlineOk ? last : null;
  refresh();
}

// Close the session for good: delete the saved game and, when hosting, tell
// everyone in the room before closing the connection.
function endGame() {
  if (app.role === 'host') {
    const net = app.net;
    for (const connId of app.cid2conn.values()) net?.send(connId, { t: 'closed' });
    app.net = null;
    setTimeout(() => net?.close(), 600);
    forgetHost(app.code);
    if (store.get('vp-last-room') === app.code) store.del('vp-last-room');
  } else if (app.role === 'local') {
    forgetHost('local');
  }
  leave();
  toast(t('gameEnded'));
}

function readName() {
  const v = ($('#name')?.value || '').trim().slice(0, 20);
  if (!v) { toast(t('pickName')); $('#name')?.focus(); return false; }
  app.name = v;
  store.set('vp-name', v);
  return true;
}

const handlers = {
  host: () => { if (readName()) startHost(makeRoomCode()); },
  local: () => {
    if (!readName()) return;
    const saved = loadSavedHost('local');
    startLocal(saved && saved.state && saved.state.phase !== 'over' ? saved : null);
  },
  join: () => { if (readName()) startGuest(app.joinCode); },
  'forget-room': () => { app.joinCode = null; setUrl(null); refresh(); },
  resume: () => {
    const saved = loadSavedHost(app.resume);
    if (!saved) return;
    const mine = saved.lobby.seats.find(s => s.host);
    if (mine) mine.cid = app.cid;
    startHost(app.resume, saved);
  },
  rules: () => openModal({ kind: 'rules' }),
  'copy-link': () => copy(app.link),
  'add-bot': () => app.host?.addBot('normal'),
  'add-local': () => app.host?.addHuman({ cid: 'local-' + Math.random().toString(36).slice(2, 8), name: `Player ${app.host.lobby.seats.length + 1}`, local: true }),
  'seat-remove': el => app.host?.removeSeat(+el.dataset.i),
  'seat-up': el => app.host?.moveSeat(+el.dataset.i, -1),
  start: () => { const err = app.host?.start(); if (err) toast(tErr(err)); },
  card: (el, e, hold) => {
    const id = +el.dataset.id;
    app.focus = app.focus?.kind === 'card' && app.focus.id === id && !hold ? null : { kind: 'card', id };
    app.sel = [];
    refresh();
  },
  deck: (el, e, hold) => {
    const tier = +el.dataset.tier;
    app.focus = app.focus?.kind === 'deck' && app.focus.tier === tier && !hold ? null : { kind: 'deck', tier };
    app.sel = [];
    refresh();
  },
  // Tapping a picked colour again puts it back, unless it is the only colour
  // picked and the bank allows taking 2: then the second tap takes 2 and the
  // third tap puts both back.
  bank: el => {
    const v = app.view, me = v?.players[app.seat];
    const c = el.dataset.c;
    if (!me) return;
    const picked = app.sel.filter(x => x === c).length;
    if (picked && !(picked === 1 && app.sel.length === 1 && UI.canAddToken(v, me, app.sel, c))) {
      app.sel = app.sel.filter(x => x !== c);
    } else if (UI.canAddToken(v, me, app.sel, c)) {
      app.sel.push(c);
    } else return;
    app.focus = null;
    refresh();
  },
  assist: () => { app.assist = !app.assist; store.set('vp-assist', app.assist ? '1' : '0'); refresh(); },
  take: () => dispatch({ type: 'take', colors: app.sel.slice() }),
  'clear-sel': () => { app.sel = []; refresh(); },
  unfocus: () => { app.focus = null; refresh(); },
  buy: () => app.focus?.kind === 'card' && dispatch({ type: 'buy', cardId: app.focus.id }),
  reserve: () => app.focus?.kind === 'card' && dispatch({ type: 'reserve', cardId: app.focus.id }),
  'reserve-deck': () => app.focus?.kind === 'deck' && dispatch({ type: 'reserve', tier: app.focus.tier }),
  drift: () => app.focus?.kind === 'card' && dispatch({ type: 'drift', cardId: app.focus.id }),
  'end-reserve': () => dispatch({ type: 'endReserve' }),
  pass: () => dispatch({ type: 'pass' }),
  mytoken: el => {
    const v = app.view, me = v.players[app.seat], c = el.dataset.c;
    if (v.phase !== 'discard') return;
    const chosen = Object.values(app.discard).reduce((a, b) => a + b, 0);
    if (chosen >= v.pending.count || (app.discard[c] || 0) >= me.tokens[c]) return;
    app.discard[c] = (app.discard[c] || 0) + 1;
    refresh();
  },
  'clear-discard': () => { app.discard = {}; refresh(); },
  'do-discard': () => dispatch({ type: 'discard', tokens: { ...app.discard } }),
  'show-events': () => openModal({ kind: 'events' }),
  'show-captains': () => openModal({ kind: 'captains' }),
  'pick-captain': el => { app.modal = null; dispatch({ type: 'pickCaptain', id: el.dataset.id }); },
  'show-charters': () => openModal({ kind: 'charters' }),
  charter: el => { app.modal = null; dispatch({ type: 'charter', id: +el.dataset.id }); },
  'show-results': () => openModal({ kind: 'results' }),
  again: () => { app.modal = null; app.resultsShown = false; app.host?.backToLobby(); },
  'close-modal': () => { if (app.modal?.kind === 'captains') app.capDismissed = true; app.modal = null; refresh(); },
  // Switching language re-renders every screen from scratch.
  lang: () => {
    const typed = $('#name')?.value;
    if (typed != null) app.name = typed;
    setLang(getLang() === 'fa' ? 'en' : 'fa');
    app.shell = null;
    refresh();
  },
  leave: () => openModal({ kind: 'leave' }),
  // game setup: a local table just goes back to the menu; an online room asks first, as Leave does
  'lobby-back': () => (app.role === 'local' ? leave() : openModal({ kind: 'leave' })),
  'leave-confirm': () => leave(),
  'end-game': () => endGame(),
  autopilot: el => {
    const i = +el.dataset.i;
    app.host?.setAutopilot(i, !app.host.lobby.seats[i].autopilot);
  },
};

function openModal(m) { app.modal = m; refresh(); }

// Phones: holding a finger on a card (or token) used to do nothing, because the
// browser turns a long press into a context menu or text selection instead of
// a click. Treat a long press as a tap that always selects.
const HOLD_ACTS = new Set(['card', 'deck', 'bank', 'mytoken']);
const HOLD_MS = 450;
let hold = null;
let swallowClick = 0;
document.addEventListener('pointerdown', e => {
  if (e.pointerType === 'mouse') return;
  const el = e.target.closest('[data-act]');
  if (!el || el.disabled || !HOLD_ACTS.has(el.dataset.act)) return;
  clearTimeout(hold?.timer);
  hold = { el, x: e.clientX, y: e.clientY, timer: setTimeout(() => {
    hold = null;
    swallowClick = Date.now() + 800;
    handlers[el.dataset.act](el, null, true);
  }, HOLD_MS) };
});
const cancelHold = () => { if (hold) { clearTimeout(hold.timer); hold = null; } };
document.addEventListener('pointermove', e => {
  if (hold && Math.hypot(e.clientX - hold.x, e.clientY - hold.y) > 12) cancelHold();
});
document.addEventListener('pointerup', cancelHold);
document.addEventListener('pointercancel', cancelHold);
document.addEventListener('contextmenu', e => {
  if (e.target.closest('[data-act]') && HOLD_ACTS.has(e.target.closest('[data-act]').dataset.act)) e.preventDefault();
});

document.addEventListener('click', e => {
  const el = e.target.closest('[data-act]');
  if (!el || el.disabled) return;
  if (Date.now() < swallowClick && HOLD_ACTS.has(el.dataset.act)) { swallowClick = 0; return; }
  if (el.tagName === 'SELECT' || el.tagName === 'INPUT') return;
  const fn = handlers[el.dataset.act];
  if (!fn) return;
  if (el.closest('form') && el.type === 'submit') e.preventDefault();
  fn(el, e);
});

document.addEventListener('change', e => {
  const el = e.target;
  const act = el.dataset?.act;
  if (!act || !app.host) return;
  if (act === 'bot-level') app.host.setBotLevel(+el.dataset.i, el.value);
  if (act === 'target') app.host.setSettings({ target: +el.value });
  if (act === 'module') app.host.setSettings({ modules: { [el.dataset.k]: el.checked } });
  if (act === 'rename') app.host.rename(+el.dataset.i, el.value);
});

document.addEventListener('submit', e => {
  const form = e.target;
  e.preventDefault();
  if (form.dataset.form === 'chat') {
    const input = form.querySelector('input');
    const text = input.value.trim();
    if (!text) return;
    // Clear first: for the host, sending re-renders at once and keepInput() would
    // copy the sent text into the new box.
    input.value = '';
    if (app.role === 'guest') app.net.send({ t: 'chat', text });
    else app.host?.chat(app.cid, text);
  } else if (form.dataset.form === 'start') {
    (app.joinCode ? handlers.join : handlers.host)();
  }
});

document.addEventListener('keydown', e => {
  if (e.key === 'Escape') {
    if (app.modal) { app.modal = null; refresh(); } else if (app.sel.length || app.focus) { clearUi(); refresh(); }
  }
});

window.addEventListener('beforeunload', e => {
  if (app.role === 'host' && app.host?.state && app.host.state.phase !== 'over') { e.preventDefault(); e.returnValue = ''; }
});

async function copy(text) {
  try { await navigator.clipboard.writeText(text); toast(t('linkCopied')); } catch {
    const input = $('#invite-link');
    if (input) { input.select(); toast(t('pressCopy')); } else toast(text);
  }
}

let toastTimer;
function toast(text) {
  const t = $('#toast');
  t.textContent = text;
  t.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => t.classList.remove('show'), 3200);
}

// ---------- rendering ----------

function setScreen(s) {
  if (app.screen !== s) { app.screen = s; app.shell = null; if (s !== 'game') app.resultsShown = false; }
}

// Re-render without losing whatever the player was typing.
function keepInput(fn) {
  const a = document.activeElement;
  const keep = a && a.tagName === 'INPUT' && a.form?.dataset.form === 'chat' ? { value: a.value, start: a.selectionStart } : null;
  const draft = document.querySelector('form[data-form="chat"] input')?.value || '';
  fn();
  const input = document.querySelector('form[data-form="chat"] input');
  if (input) {
    input.value = keep ? keep.value : draft;
    if (keep) { input.focus(); try { input.setSelectionRange(keep.start, keep.start); } catch { /* ignore */ } }
  }
}

let shown = {}; // the view and lobby on the screen now

function refresh() {
  if (app.screen === 'menu') {
    if (app.shell !== 'menu') { root.innerHTML = UI.menuHtml(app); app.shell = 'menu'; }
  } else if (app.screen === 'lobby') {
    Anim.resetEvent();
    loadCharterArt(CHARTERS.map(c => c.id)); // a game is about to start
    keepInput(() => {
      const scroll = window.scrollY;
      root.innerHTML = UI.lobbyHtml(app);
      app.shell = 'lobby';
      window.scrollTo(0, scroll);
      const log = $('#chatlog');
      if (log) log.scrollTop = log.scrollHeight;
    });
  } else if (app.screen === 'game' && app.view) {
    const opened = app.shell !== 'game';
    // A tap changes only what this player has picked; a move brings a new view.
    const moved = opened || app.view !== shown.view || app.lobby !== shown.lobby;
    shown = { view: app.view, lobby: app.lobby };
    const snap = opened ? null : Anim.snapshot(app.view);
    if (opened) {
      keepInput(() => { root.innerHTML = UI.gameShellHtml(app); app.shell = 'game'; });
      window.scrollTo(0, 0); // the lobby may have been scrolled down
      loadCardArt();
      loadCharterArt(app.view.charters);
    }
    autoModals();
    // Read before anything changes, so the browser does not have to lay out the page twice.
    const log = $('#log');
    const atBottom = moved && (opened || log.scrollTop + log.clientHeight >= log.scrollHeight - 30);
    patch($('#top'), UI.topParts(app));
    patch($('#board'), UI.boardParts(app));
    patch($('#dock'), UI.dockParts(app));
    if (moved) {
      patch($('#players'), UI.playersParts(app));
      if (patchLog(log, UI.logLines(app)) && atBottom) log.scrollTop = log.scrollHeight;
      Anim.play(app, snap);
      Anim.announceEvent(app.view, opened && app.view.round > 1, app.view.event ? UI.eventSplash(app.view.event) : '');
    }
    const mine = app.view.phase !== 'over' && waitingOn(app.view).includes(app.seat);
    document.title = mine ? t('titleTurn') : t('title');
    document.body.classList.toggle('my-turn', mine);
  }
  renderModal();
}

function autoModals() {
  const v = app.view;
  const me = v.players[app.seat];
  if (app.modal?.kind === 'handoff') return;
  if (v.phase !== 'captains') app.capDismissed = false;
  if (v.phase === 'captains' && me && !me.captain && captainPicker(v) === app.seat && !app.capDismissed && !app.modal) app.modal = { kind: 'captains', auto: true };
  if (v.phase === 'charter' && v.turn === app.seat && !app.modal) app.modal = { kind: 'charters', auto: true };
  if (v.phase === 'over' && !app.resultsShown) { app.resultsShown = true; app.modal = { kind: 'results' }; }
  if (app.modal?.kind === 'captains' && (!me || me.captain || v.phase !== 'captains')) app.modal = null;
  if (app.modal?.kind === 'charters' && (v.phase !== 'charter' || v.turn !== app.seat)) app.modal = null;
}

function renderModal() {
  const m = $('#modal');
  const k = app.modal?.kind;
  let html = '';
  if (k === 'rules') html = UI.rulesHtml();
  else if (k === 'captains' && app.view) html = UI.captainsModal(app);
  else if (k === 'events' && app.view?.event) html = UI.eventsModal(app);
  else if (k === 'charters' && app.view) html = UI.chartersModal(app);
  else if (k === 'results' && app.view) html = UI.resultsModal(app);
  else if (k === 'leave') html = UI.leaveModal(app);
  else if (k === 'handoff') html = UI.handoffModal(app.modal.name);
  if (!html) { m.hidden = true; setHtml(m, ''); document.body.classList.remove('modal-open'); return; }
  setHtml(m, `<div class="sheet${k === 'handoff' ? ' handoff' : ''}" role="dialog" aria-modal="true">${k === 'handoff' ? '' : UI.closeX()}${html}</div>`);
  m.hidden = false;
  document.body.classList.add('modal-open');
}

$('#modal').addEventListener('click', e => {
  if (e.target.id === 'modal' && app.modal?.kind !== 'handoff') { app.modal = null; refresh(); }
});

init();

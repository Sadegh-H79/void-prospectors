// Void Prospectors: the authoritative game host. Owns the lobby and the game
// state, checks every action with the rules engine, runs the bots and saves
// everything to localStorage so a host can reload the page and carry on.

import { createGame, applyAction, viewFor, waitingOn, DEFAULT_SETTINGS } from './engine.js';
import { EVENTS } from './cards.js';
import { botAction, BOT_LEVELS } from './bot.js';

const BOT_NAMES = ['Unit Kepler', 'Unit Vega', 'Unit Rigel', 'Unit Lyra', 'Unit Deneb', 'Unit Talos'];
const SAVE_PREFIX = 'vp-host-';

export function loadSavedHost(code) {
  try { return JSON.parse(localStorage.getItem(SAVE_PREFIX + code) || 'null'); } catch { return null; }
}

export function forgetHost(code) {
  try { localStorage.removeItem(SAVE_PREFIX + code); } catch { /* ignore */ }
}

// A game saved before an event was taken out of the deck carries on without it.
function dropRetiredEvents(state) {
  if (!state?.event) return state;
  const known = id => EVENTS.some(e => e.id === id);
  state.eventDeck = state.eventDeck.filter(known);
  if (!state.eventDeck.length) state.eventDeck = ['calm'];
  if (!known(state.event)) state.event = state.eventDeck.length > 1 ? state.eventDeck.shift() : 'calm2';
  state.log = state.log.filter(l => !['event', 'newEvent'].includes(l.k) || known(l.a.e));
  return state;
}

export class GameHost {
  // send(cid, msg) delivers to one remote client; onLocal() re-renders this browser.
  constructor({ code, online, send, onLocal, saved }) {
    this.code = code;
    this.online = online;
    this.send = send || (() => {});
    this.onLocal = onLocal || (() => {});
    this.lobby = saved?.lobby || { seats: [], settings: structuredClone(DEFAULT_SETTINGS), chat: [] };
    this.state = dropRetiredEvents(saved?.state || null);
    this.botTimer = null;
    this.botDelay = 750;
    this.spectators = new Set();
    for (const s of this.lobby.seats) if (s.kind === 'human' && !s.local && !s.host) s.connected = false;
  }

  // ----- lobby -----

  seatOfCid(cid) { return this.lobby.seats.findIndex(s => s.cid === cid); }

  addHuman({ cid, name, local = false, host = false }) {
    const clean = String(name || '').trim().slice(0, 20) || 'Prospector';
    let i = this.seatOfCid(cid);
    if (i >= 0) {
      const s = this.lobby.seats[i];
      s.connected = true;
      if (!this.state) s.name = clean;
      if (s.autopilot && !local) s.autopilot = false;
      this.changed(); this.runBots();
      return i;
    }
    if (this.state) return -1; // game already running: spectator
    if (this.lobby.seats.length >= 4) return -2;
    this.lobby.seats.push({ kind: 'human', cid, name: uniqueName(this.lobby.seats, clean), connected: true, local, host });
    this.changed();
    return this.lobby.seats.length - 1;
  }

  disconnect(cid) {
    const i = this.seatOfCid(cid);
    if (i < 0) return;
    if (!this.state) this.lobby.seats.splice(i, 1);
    else this.lobby.seats[i].connected = false;
    this.changed();
  }

  addBot(level = 'normal') {
    if (this.state || this.lobby.seats.length >= 4) return;
    const used = new Set(this.lobby.seats.map(s => s.name));
    const name = BOT_NAMES.find(n => !used.has(n)) || `Unit ${this.lobby.seats.length + 1}`;
    this.lobby.seats.push({ kind: 'bot', cid: 'bot-' + Math.random().toString(36).slice(2, 8), name, level, connected: true });
    this.changed();
  }

  rename(i, name) {
    const s = this.lobby.seats[i];
    const clean = String(name || '').trim().slice(0, 20);
    if (!s || this.state || !clean || s.kind !== 'human') return;
    s.name = uniqueName(this.lobby.seats.filter(x => x !== s), clean);
    this.changed();
  }

  setBotLevel(i, level) {
    const s = this.lobby.seats[i];
    if (s && s.kind === 'bot' && BOT_LEVELS[level]) { s.level = level; this.changed(); }
  }

  removeSeat(i) {
    if (this.state) return null;
    const [s] = this.lobby.seats.splice(i, 1);
    this.changed();
    return s;
  }

  moveSeat(i, dir) {
    const j = i + dir, seats = this.lobby.seats;
    if (this.state || j < 0 || j >= seats.length) return;
    [seats[i], seats[j]] = [seats[j], seats[i]];
    this.changed();
  }

  setSettings(patch) {
    if (this.state) return;
    const s = this.lobby.settings;
    if (patch.target && [10, 12, 15, 18, 21].includes(+patch.target)) s.target = +patch.target;
    if (patch.modules) for (const k of Object.keys(DEFAULT_SETTINGS.modules)) if (k in patch.modules) s.modules = { ...s.modules, [k]: !!patch.modules[k] };
    this.changed();
  }

  setAutopilot(i, on) {
    const s = this.lobby.seats[i];
    if (!s || s.kind !== 'human') return;
    s.autopilot = !!on;
    this.changed();
    this.runBots();
  }

  chat(cid, text) {
    const i = this.seatOfCid(cid);
    const msg = String(text || '').trim().slice(0, 200);
    if (!msg) return;
    const from = i >= 0 ? this.lobby.seats[i].name : 'Spectator';
    this.lobby.chat.push({ from, text: msg, at: Date.now() });
    if (this.lobby.chat.length > 40) this.lobby.chat.shift();
    this.changed();
  }

  // ----- game -----

  start() {
    if (this.state) return 'The game has already started';
    const n = this.lobby.seats.length;
    if (n < 2) return 'You need at least 2 players. Add a bot or invite a friend.';
    if (n > 4) return 'At most 4 players';
    this.state = createGame({ players: this.lobby.seats.map(s => ({ name: s.name })), settings: this.lobby.settings });
    this.changed();
    this.runBots();
    return null;
  }

  backToLobby() {
    this.state = null;
    clearTimeout(this.botTimer);
    // drop players who left during the game
    this.lobby.seats = this.lobby.seats.filter(s => s.kind === 'bot' || s.connected || s.local || s.host);
    for (const s of this.lobby.seats) s.autopilot = false;
    this.changed();
  }

  act(seat, action) {
    if (!this.state) return 'The game has not started';
    const err = applyAction(this.state, seat, action);
    if (!err) { this.changed(); this.runBots(); }
    return err;
  }

  isAutomated(i) {
    const s = this.lobby.seats[i];
    return s && (s.kind === 'bot' || s.autopilot);
  }

  runBots() {
    clearTimeout(this.botTimer);
    if (!this.state || this.state.phase === 'over') return;
    const who = waitingOn(this.state).filter(i => this.isAutomated(i));
    if (!who.length) return;
    // Captain picks happen at once; every other step waits a moment so people can follow.
    const delay = this.state.phase === 'captains' ? 300 : this.state.phase === 'action' ? this.botDelay : this.botDelay / 2;
    this.botTimer = setTimeout(() => {
      if (!this.state) return;
      const i = waitingOn(this.state).find(k => this.isAutomated(k));
      if (i == null) return;
      const seat = this.lobby.seats[i];
      const level = seat.kind === 'bot' ? seat.level : 'normal';
      let a = botAction(this.state, i, BOT_LEVELS[level] || BOT_LEVELS.normal);
      let err = applyAction(this.state, i, a);
      if (err) {
        console.warn('Bot move refused:', err, a);
        err = applyAction(this.state, i, { type: 'pass' });
      }
      this.changed();
      this.runBots();
    }, delay);
  }

  // ----- sync -----

  changed() {
    this.save();
    for (let i = 0; i < this.lobby.seats.length; i++) {
      const s = this.lobby.seats[i];
      if (s.kind === 'human' && !s.local && !s.host && s.connected) this.push(s.cid, i);
    }
    for (const cid of this.spectators) this.push(cid, -1);
    this.onLocal();
  }

  push(cid, seat) {
    this.send(cid, { t: 'sync', seat, lobby: this.publicLobby(), view: this.state ? viewFor(this.state, seat) : null });
  }

  publicLobby() {
    return {
      code: this.code,
      settings: this.lobby.settings,
      chat: this.lobby.chat,
      seats: this.lobby.seats.map(s => ({ kind: s.kind, name: s.name, level: s.level, connected: s.connected, autopilot: !!s.autopilot, local: !!s.local, host: !!s.host })),
      started: !!this.state,
    };
  }

  save() {
    try { localStorage.setItem(SAVE_PREFIX + this.code, JSON.stringify({ lobby: this.lobby, state: this.state, at: Date.now() })); } catch { /* ignore */ }
  }
}

function uniqueName(seats, name) {
  const used = new Set(seats.map(s => s.name));
  if (!used.has(name)) return name;
  for (let k = 2; ; k++) if (!used.has(`${name} ${k}`)) return `${name} ${k}`;
}

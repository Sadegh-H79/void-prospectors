// Void Prospectors: peer-to-peer networking over WebRTC using PeerJS and its
// free public signalling server. The host's browser runs the game; guests
// connect straight to it with the room code in the link. No accounts, no
// backend to pay for.
//
// The signalling server only knows the room while the host's browser keeps a
// live connection to it, so most of this file is about keeping that link up
// (background tabs, sleeping laptops, flaky Wi-Fi) and getting back quickly
// when it drops, without ever giving up.

const PREFIX = 'void-prospectors-v1-';
const ALPHABET = 'abcdefghjkmnpqrstuvwxyz23456789';

export function makeRoomCode() {
  let s = '';
  const a = crypto.getRandomValues(new Uint8Array(6));
  for (const n of a) s += ALPHABET[n % ALPHABET.length];
  return s;
}

export const validRoomCode = c => typeof c === 'string' && /^[a-z0-9]{4,12}$/.test(c);

export function netAvailable() {
  return typeof window !== 'undefined' && typeof RTCPeerConnection === 'function';
}

// The PeerJS library is only needed online, so it loads after the menu is up.
// Resolves once it is there; on a bad connection it keeps trying.
let peerLib = null;
export function loadPeerLib() {
  return (peerLib ??= new Promise(resolve => {
    const load = () => {
      const s = document.createElement('script');
      s.src = 'js/vendor/peerjs.min.js';
      s.onload = resolve;
      s.onerror = () => { s.remove(); setTimeout(load, 2000); };
      document.head.append(s);
    };
    load();
  }));
}

const STUN = [
  { urls: 'stun:stun.l.google.com:19302' },
  { urls: 'stun:stun.cloudflare.com:3478' },
  { urls: 'stun:global.stun.twilio.com:3478' },
];

// TURN relays from config.js: either a fixed list, or a URL that returns one
// (Metered's free plan hands out credentials that way). Fetched once.
let turnPromise = null;
function turnServers() {
  const cfg = window.VP_CONFIG || {};
  if (!turnPromise) {
    turnPromise = (async () => {
      const list = Array.isArray(cfg.iceServers) ? [...cfg.iceServers] : [];
      if (cfg.iceServersUrl) {
        try {
          const ctl = new AbortController();
          const timer = setTimeout(() => ctl.abort(), 6000);
          const r = await fetch(cfg.iceServersUrl, { signal: ctl.signal });
          clearTimeout(timer);
          const got = await r.json();
          if (Array.isArray(got)) list.push(...got);
        } catch (e) { console.warn('Could not load relay servers', e); turnPromise = null; }
      }
      return list;
    })();
  }
  return turnPromise;
}

async function peerOptions() {
  await loadPeerLib();
  const opts = { debug: 1, pingInterval: 4000, config: { iceServers: [...STUN, ...(await turnServers())] } };
  const cfg = window.VP_CONFIG || {};
  if (cfg.peerServer) Object.assign(opts, cfg.peerServer);
  return opts;
}

// Calls fn when the page comes back to the front or the network returns,
// which is exactly when a dropped connection should be retried at once.
function onWake(fn) {
  const vis = () => { if (document.visibilityState === 'visible') fn(); };
  document.addEventListener('visibilitychange', vis);
  window.addEventListener('online', fn);
  window.addEventListener('pageshow', fn);
  return () => {
    document.removeEventListener('visibilitychange', vis);
    window.removeEventListener('online', fn);
    window.removeEventListener('pageshow', fn);
  };
}

// Browsers slow a hidden tab's timers to once a minute after a few minutes and
// may freeze it, which kills the heartbeat to the signalling server and makes
// the room vanish for anyone trying to join. A page with an open WebRTC data
// channel is exempt, so the host keeps a tiny one to itself.
class KeepAwake {
  async start() {
    try {
      const a = (this.a = new RTCPeerConnection());
      const b = (this.b = new RTCPeerConnection());
      a.onicecandidate = e => e.candidate && b.addIceCandidate(e.candidate).catch(() => {});
      b.onicecandidate = e => e.candidate && a.addIceCandidate(e.candidate).catch(() => {});
      b.ondatachannel = e => { this.rx = e.channel; };
      this.tx = a.createDataChannel('keepawake');
      await a.setLocalDescription(await a.createOffer());
      await b.setRemoteDescription(a.localDescription);
      await b.setLocalDescription(await b.createAnswer());
      await a.setRemoteDescription(b.localDescription);
    } catch { /* not essential */ }
    // Phones: keep the screen on while hosting, if allowed.
    this.wakeLock();
    this.offWake = onWake(() => this.wakeLock());
  }

  async wakeLock() {
    try {
      if (this.lock && !this.lock.released) return;
      if (navigator.wakeLock && document.visibilityState === 'visible') this.lock = await navigator.wakeLock.request('screen');
    } catch { /* not allowed: fine */ }
  }

  stop() {
    this.offWake?.();
    try { this.a?.close(); this.b?.close(); this.lock?.release(); } catch { /* ignore */ }
  }
}

export class HostNet {
  constructor(code, h) {
    this.code = code;
    this.h = h; // { onOpen, onMessage(connId, msg), onLeave(connId), onStatus(text) }
    this.conns = new Map();
    this.tries = 0;
    this.closed = false;
    this.timer = null;
    this.awake = new KeepAwake();
  }

  start() {
    this.awake.start();
    this.offWake = onWake(() => this.check(true));
    // Watchdog: whatever went wrong, get the room back on the server.
    this.watch = setInterval(() => this.check(false), 5000);
    this.open();
  }

  async open() {
    if (this.closed) return;
    clearTimeout(this.timer);
    this.timer = null;
    const opts = await peerOptions();
    if (this.closed) return;
    const peer = (this.peer = new window.Peer(PREFIX + this.code, opts));
    this.everOpen = false;
    this.openedAt = Date.now();
    peer.on('open', () => {
      if (peer !== this.peer) return;
      this.tries = 0;
      this.everOpen = true;
      this.h.onStatus?.('online');
      this.h.onOpen?.();
    });
    peer.on('connection', conn => this.accept(conn));
    peer.on('disconnected', () => {
      if (peer !== this.peer || this.closed) return;
      // Lost the signalling server; game connections that are already open keep working.
      this.h.onStatus?.('reconnecting');
      this.later(1000);
    });
    peer.on('close', () => { if (peer === this.peer && !this.closed) this.later(1000); });
    peer.on('error', err => {
      if (peer !== this.peer || this.closed) return;
      if (err.type === 'unavailable-id') {
        // The server still holds our room from a connection that just died
        // (or a reload). It lets go within about a minute: keep trying.
        this.h.onStatus?.('claiming');
        this.later(Math.min(2000 + this.tries * 500, 6000));
      } else if (err.type === 'browser-incompatible') {
        this.h.onStatus?.('failed');
      } else if (err.type !== 'peer-unavailable') {
        this.h.onStatus?.('reconnecting');
        this.later(Math.min(1000 * 1.5 ** this.tries, 8000));
      }
    });
  }

  accept(conn) {
    conn.on('open', () => this.conns.set(conn.connectionId, conn));
    conn.on('data', d => { if (d && typeof d === 'object') this.h.onMessage(conn.connectionId, d); });
    const gone = () => { if (this.conns.delete(conn.connectionId)) this.h.onLeave(conn.connectionId); };
    conn.on('close', gone);
    conn.on('error', gone);
    // A guest that never finishes connecting (blocked network) shouldn't linger.
    setTimeout(() => { if (!conn.open) conn.close(); }, 30000);
  }

  // Schedule one recovery step. Reconnecting keeps the live game connections;
  // only a peer that is fully destroyed (or never got its room) is rebuilt.
  later(ms) {
    if (this.closed || this.timer) return;
    this.tries++;
    this.timer = setTimeout(() => { this.timer = null; this.recover(); }, ms);
  }

  recover() {
    const p = this.peer;
    if (this.closed || !p || p.open) return;
    if (!p.destroyed && !p.disconnected) {
      // Still opening. Give it a while, then start over.
      if (Date.now() - this.openedAt < 20000) return;
    } else if (!p.destroyed && this.everOpen && this.tries <= 20) {
      try { p.reconnect(); return; } catch { /* rebuild below */ }
    }
    try { p.destroy(); } catch { /* ignore */ }
    this.open();
  }

  check(now) {
    const p = this.peer;
    if (this.closed || !p || this.timer) return;
    if (p.destroyed || p.disconnected || (!p.open && Date.now() - this.openedAt > 20000)) {
      if (now) this.recover();
      else this.later(0);
    }
  }

  send(connId, msg) {
    const c = this.conns.get(connId);
    if (c && c.open) { try { c.send(msg); } catch { /* ignore */ } }
  }

  drop(connId) {
    const c = this.conns.get(connId);
    if (c) c.close();
  }

  close() {
    this.closed = true;
    clearTimeout(this.timer);
    clearInterval(this.watch);
    this.offWake?.();
    this.awake.stop();
    this.peer?.destroy();
  }
}

export class GuestNet {
  constructor(code, h) {
    this.code = code;
    this.h = h; // { onOpen, onMessage(msg), onClose, onStatus(text) }
    this.closed = false;
    this.backoff = 1000;
    this.failed = 0; // direct-connection attempts that timed out while the host was online
  }

  start() {
    this.offWake = onWake(() => this.wake());
    this.open();
  }

  async open() {
    if (this.closed) return;
    if (!this.hostOffline) this.h.onStatus?.(this.failed >= 3 ? 'blocked' : 'connecting');
    const opts = await peerOptions();
    if (this.closed) return;
    const peer = (this.peer = new window.Peer(undefined, opts));
    const serverTimer = setTimeout(() => {
      if (peer === this.peer && !peer.open && !this.closed) { this.h.onStatus?.('no-server'); this.retry(true); }
    }, 15000);
    peer.on('open', () => { clearTimeout(serverTimer); if (peer === this.peer) this.connect(); });
    peer.on('error', err => {
      if (peer !== this.peer || this.closed) return;
      if (err.type === 'peer-unavailable') {
        this.failed = 0;
        this.hostOffline = true;
        this.conn = null;
        this.h.onStatus?.('host-offline');
        // A fresh signalling connection reports "unavailable" reliably each time.
        this.retry(true);
      } else if (err.type === 'browser-incompatible') {
        this.h.onStatus?.('failed');
      } else {
        this.h.onStatus?.(peer.open ? 'reconnecting' : 'no-server');
        this.retry(true);
      }
    });
    peer.on('disconnected', () => {
      // The signalling server is only needed to set a connection up. If the
      // game connection is open, just quietly get back on the server.
      if (peer !== this.peer || this.closed) return;
      setTimeout(() => { if (peer === this.peer && !peer.destroyed && peer.disconnected) { try { peer.reconnect(); } catch { /* ignore */ } } }, 1000);
    });
  }

  connect() {
    if (this.closed) return;
    // While the room is known to be offline, keep saying so between retries.
    if (!this.conn?.open && !this.hostOffline) this.h.onStatus?.(this.failed >= 3 ? 'blocked' : 'joining');
    const conn = (this.conn = this.peer.connect(PREFIX + this.code, { reliable: true }));
    let opened = false;
    const direct = () => {
      // The server knew the host (no "unavailable" error) but no direct link
      // formed: usually a network that blocks peer-to-peer traffic.
      clearTimeout(timer);
      if (opened || conn !== this.conn || this.closed) return;
      this.conn = null;
      this.failed++;
      try { conn.close(); } catch { /* ignore */ }
      if (this.failed >= 3) { this.hostOffline = false; this.h.onStatus?.('blocked'); }
      this.retry(this.failed % 2 === 0);
    };
    const timer = setTimeout(direct, 15000);
    conn.on('open', () => {
      opened = true;
      clearTimeout(timer);
      this.backoff = 1000;
      this.failed = 0;
      this.hostOffline = false;
      this.h.onStatus?.('online');
      this.h.onOpen?.();
    });
    conn.on('data', d => { if (d && typeof d === 'object') this.h.onMessage(d); });
    const lost = () => {
      if (!opened) return direct();
      if (this.conn !== conn || this.closed) return;
      this.conn = null;
      this.h.onClose?.();
      this.h.onStatus?.('reconnecting');
      this.retry();
    };
    conn.on('close', lost);
    conn.on('error', lost);
  }

  // Back in front or back online: try again right away.
  wake() {
    if (this.closed || this.conn?.open) return;
    clearTimeout(this.pending);
    this.pending = null;
    this.backoff = 1000;
    this.retry(!this.peer || this.peer.destroyed || this.peer.disconnected);
  }

  retry(fresh = false) {
    if (this.closed || this.pending) return;
    const wait = this.backoff;
    this.backoff = Math.min(this.backoff * 1.5, 5000);
    this.pending = setTimeout(() => {
      this.pending = null;
      if (this.closed) return;
      if (fresh || !this.peer || this.peer.destroyed || this.peer.disconnected || !this.peer.open) {
        try { this.peer?.destroy(); } catch { /* ignore */ }
        this.open();
      } else this.connect();
    }, wait);
  }

  send(msg) {
    if (this.conn && this.conn.open) { try { this.conn.send(msg); return true; } catch { /* ignore */ } }
    return false;
  }

  close() {
    this.closed = true;
    clearTimeout(this.pending);
    this.offWake?.();
    this.peer?.destroy();
  }
}

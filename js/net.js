// Void Prospectors: peer-to-peer networking over WebRTC using PeerJS and its
// free public signalling server. The host's browser runs the game; guests
// connect straight to it with the room code in the link. No accounts, no
// backend to pay for.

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
  return typeof window !== 'undefined' && typeof window.Peer === 'function' && typeof RTCPeerConnection === 'function';
}

function peerOptions() {
  // Optional TURN servers can be added in config.js for players behind strict
  // NATs (see DEPLOY.md). STUN alone works for most home networks.
  const extra = (window.VP_CONFIG && window.VP_CONFIG.iceServers) || [];
  const opts = { debug: 1, config: { iceServers: [{ urls: 'stun:stun.l.google.com:19302' }, { urls: 'stun:global.stun.twilio.com:3478' }, ...extra] } };
  if (window.VP_CONFIG && window.VP_CONFIG.peerServer) Object.assign(opts, window.VP_CONFIG.peerServer);
  return opts;
}

export class HostNet {
  constructor(code, h) {
    this.code = code;
    this.h = h; // { onOpen, onMessage(connId, msg), onLeave(connId), onStatus(text) }
    this.conns = new Map();
    this.tries = 0;
    this.closed = false;
  }

  start() {
    if (this.closed) return;
    const peer = (this.peer = new window.Peer(PREFIX + this.code, peerOptions()));
    peer.on('open', () => { this.tries = 0; this.h.onStatus?.('online'); this.h.onOpen?.(); });
    peer.on('connection', conn => {
      conn.on('open', () => this.conns.set(conn.connectionId, conn));
      conn.on('data', d => { if (d && typeof d === 'object') this.h.onMessage(conn.connectionId, d); });
      const gone = () => { if (this.conns.delete(conn.connectionId)) this.h.onLeave(conn.connectionId); };
      conn.on('close', gone);
      conn.on('error', gone);
    });
    peer.on('disconnected', () => {
      // Lost the signalling server; existing game connections keep working.
      this.h.onStatus?.('reconnecting');
      setTimeout(() => { if (!this.closed && !peer.destroyed) peer.reconnect(); }, 1500);
    });
    peer.on('error', err => {
      if (err.type === 'unavailable-id') {
        // Usually our own previous tab still holding the room; the server frees
        // it within a minute.
        this.h.onStatus?.('claiming');
        peer.destroy();
        if (++this.tries < 40) setTimeout(() => this.start(), 3000);
        else this.h.onStatus?.('failed');
      } else if (err.type === 'network' || err.type === 'server-error' || err.type === 'socket-error' || err.type === 'socket-closed') {
        this.h.onStatus?.('reconnecting');
        if (peer.destroyed) setTimeout(() => this.start(), 3000);
      } else if (err.type === 'browser-incompatible') {
        this.h.onStatus?.('failed');
      }
    });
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
    this.peer?.destroy();
  }
}

export class GuestNet {
  constructor(code, h) {
    this.code = code;
    this.h = h; // { onOpen, onMessage(msg), onClose, onStatus(text) }
    this.closed = false;
    this.backoff = 1000;
  }

  start() {
    if (this.closed) return;
    this.h.onStatus?.('connecting');
    const peer = (this.peer = new window.Peer(undefined, peerOptions()));
    peer.on('open', () => this.connect());
    peer.on('error', err => {
      if (err.type === 'peer-unavailable') {
        this.h.onStatus?.('host-offline');
        this.retry();
      } else if (['network', 'server-error', 'socket-error', 'socket-closed', 'disconnected'].includes(err.type)) {
        this.h.onStatus?.('reconnecting');
        this.retry(true);
      }
    });
    peer.on('disconnected', () => { if (!this.closed && !peer.destroyed) peer.reconnect(); });
  }

  connect() {
    if (this.closed) return;
    const conn = (this.conn = this.peer.connect(PREFIX + this.code, { reliable: true }));
    let opened = false;
    const timer = setTimeout(() => { if (!opened) { conn.close(); this.retry(); } }, 12000);
    conn.on('open', () => {
      opened = true;
      clearTimeout(timer);
      this.backoff = 1000;
      this.h.onStatus?.('online');
      this.h.onOpen?.();
    });
    conn.on('data', d => { if (d && typeof d === 'object') this.h.onMessage(d); });
    conn.on('close', () => {
      clearTimeout(timer);
      if (this.conn !== conn || this.closed) return;
      this.h.onClose?.();
      this.h.onStatus?.('reconnecting');
      this.retry();
    });
  }

  retry(fresh = false) {
    if (this.closed || this.pending) return;
    this.pending = setTimeout(() => {
      this.pending = null;
      if (fresh || !this.peer || this.peer.destroyed || this.peer.disconnected) {
        this.peer?.destroy();
        this.start();
      } else this.connect();
    }, this.backoff);
    this.backoff = Math.min(this.backoff * 1.6, 10000);
  }

  send(msg) {
    if (this.conn && this.conn.open) { try { this.conn.send(msg); return true; } catch { /* ignore */ } }
    return false;
  }

  close() {
    this.closed = true;
    clearTimeout(this.pending);
    this.peer?.destroy();
  }
}

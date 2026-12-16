// Connecting two phones directly with PeerJS, the same way the Shanghai game does.
// The host's phone is the game server; the guest connects to it with the room code.

import { Peer, DataConnection, PeerOptions } from 'peerjs';

const PREFIX = 'trex-unicorn-game-';
// A phone can take a long time to notice the other one vanished (closed tab, phone asleep), so both sides ping.
const PING_MS = 2000;
const STALE_MS = 7000;
// A link that hasn't opened by now is stuck (often a phone on mobile data that can't get through): say so, and redial.
const SLOW_MS = 15000;
const CODE_CHARS = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';

export function randomCode(): string {
  let s = '';
  for (let i = 0; i < 5; i++) s += CODE_CHARS[Math.floor(Math.random() * CODE_CHARS.length)];
  return s;
}

/** Tidy up what someone typed as a room code. */
export function cleanCode(raw: string): string {
  return raw.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 5);
}

// Phones on mobile data usually can't connect straight to each other, so their messages go through a relay.
// The family's Metered account (free plan, shared with the Shanghai game) comes first; PeerJS's own free relay
// is a fallback. These are relay-only credentials and visible to anyone who reads this file; if they're abused,
// make new ones in the Metered dashboard and swap them in here and in Shanghai.
const RELAY_USER = '8c10c05befe33884f15d5bac';
const RELAY_PASS = 'n6xq05p3tkCbvybg';
const ICE_SERVERS: RTCIceServer[] = [
  { urls: 'stun:stun.relay.metered.ca:80' },
  { urls: 'stun:stun.l.google.com:19302' },
  {
    urls: [
      'turn:global.relay.metered.ca:80',
      'turn:global.relay.metered.ca:80?transport=tcp',
      'turn:global.relay.metered.ca:443',
      'turns:global.relay.metered.ca:443?transport=tcp',
    ],
    username: RELAY_USER,
    credential: RELAY_PASS,
  },
  { urls: ['turn:eu-0.turn.peerjs.com:3478', 'turn:us-0.turn.peerjs.com:3478'], username: 'peerjs', credential: 'peerjsp' },
];

function peerOptions(): PeerOptions {
  const config = { iceServers: ICE_SERVERS };
  // ?peerserver=host:port lets a self-hosted PeerJS server stand in for the free public one (used by the tests).
  const custom = new URLSearchParams(location.search).get('peerserver');
  if (!custom) return { config, debug: 1 };
  const [host, port] = custom.split(':');
  return { host, port: Number(port) || 9000, path: '/', secure: location.protocol === 'https:', config, debug: 1 };
}

type Msg = { t: string; [k: string]: unknown };

export interface Room { send(connId: string, msg: Msg): void; close(farewell?: Msg): void }
export interface Link { send(msg: Msg): void; close(): void }
export type LinkStatus = 'connecting' | 'connected' | 'no-host' | 'slow' | 'error';

/** Host side: open a room that a guest can dial with the code. */
export function openRoom(code: string, on: { ready?: () => void; message: (connId: string, msg: Msg) => void; close: (connId: string) => void; error?: (text: string) => void }): Room {
  const conns = new Map<string, DataConnection>();
  const lastSeen = new Map<string, number>();
  let peer: Peer;
  let destroyed = false;
  let attempts = 0;

  const drop = (conn: DataConnection) => {
    if (!conns.has(conn.connectionId)) return;
    conns.delete(conn.connectionId);
    lastSeen.delete(conn.connectionId);
    try { conn.close(); } catch { /* already gone */ }
    on.close(conn.connectionId);
  };
  const sweep = setInterval(() => {
    const now = Date.now();
    for (const conn of conns.values()) if (now - (lastSeen.get(conn.connectionId) || now) > STALE_MS) drop(conn);
  }, PING_MS);

  const start = () => {
    peer = new Peer(PREFIX + code, peerOptions());
    peer.on('open', () => { attempts = 0; on.ready?.(); });
    peer.on('connection', (conn) => {
      conn.on('open', () => { conns.set(conn.connectionId, conn); lastSeen.set(conn.connectionId, Date.now()); });
      conn.on('data', (data) => {
        lastSeen.set(conn.connectionId, Date.now());
        const msg = data as Msg;
        if (msg && msg.t === 'ping') { conn.send({ t: 'pong' }); return; }
        on.message(conn.connectionId, msg);
      });
      conn.on('close', () => drop(conn));
      conn.on('error', () => {});
    });
    peer.on('disconnected', () => {
      // Lost the meeting-point server. The game in progress keeps working, but reconnect so a friend can still join.
      if (!destroyed && !peer.destroyed) setTimeout(() => !destroyed && peer.reconnect(), 2000);
    });
    peer.on('error', (e) => {
      if (e.type === 'unavailable-id' && attempts++ < 10) {
        // The old host page may still hold the code for a moment after a refresh.
        peer.destroy();
        setTimeout(() => !destroyed && start(), 3000);
        return;
      }
      if (e.type === 'network' || e.type === 'server-error' || e.type === 'socket-error') { on.error?.("Can't reach the connection server. Check your internet."); return; }
      if (e.type !== 'peer-unavailable') on.error?.(e.message || String(e));
    });
  };
  start();

  return {
    send(connId, msg) {
      const c = conns.get(connId);
      if (c && c.open) c.send(msg);
    },
    // A goodbye goes out first, with a moment for it to leave before the room closes.
    close(farewell) {
      destroyed = true;
      clearInterval(sweep);
      const p = peer;
      const open = farewell ? [...conns.values()].filter((c) => c.open) : [];
      for (const c of open) { try { c.send(farewell); } catch { /* ignore */ } }
      if (open.length) setTimeout(() => p && p.destroy(), 300);
      else p && p.destroy();
    },
  };
}

/** Guest side: dial a room. Keeps trying to reconnect if the link drops. */
export function joinRoom(code: string, on: { open?: () => void; message: (msg: Msg) => void; status?: (s: LinkStatus, detail?: string) => void }): Link {
  let peer: Peer | null = null;
  let conn: DataConnection | null = null;
  let closed = false;
  let retryTimer: ReturnType<typeof setTimeout> | undefined;
  let dialTimer: ReturnType<typeof setTimeout> | undefined;
  let lastSeen = 0;
  let connected = false;
  let tryingSince = Date.now(); // when we last lost (or never had) a working link
  let noHost = false; // a wrong code (or a closed host page) keeps its own message while we retry
  const status = (s: LinkStatus, detail?: string) => {
    if (s === 'no-host') noHost = true;
    if (s === 'connected') noHost = false;
    if (s === 'connecting' && noHost) s = 'no-host';
    else if (s === 'connecting' && !connected && Date.now() - tryingSince >= SLOW_MS) s = 'slow';
    on.status?.(s, detail);
  };
  const slowCheck = setInterval(() => {
    if (!connected && !closed && Date.now() - tryingSince >= SLOW_MS) status('connecting');
  }, 1000);
  const pinger = setInterval(() => {
    if (!conn || !conn.open) return;
    if (Date.now() - lastSeen > STALE_MS) {
      // The host went quiet: start over.
      const dead = conn;
      conn = null; connected = false; tryingSince = Date.now();
      try { dead.close(); } catch { /* ignore */ }
      status('connecting');
      retry();
      return;
    }
    conn.send({ t: 'ping' });
  }, PING_MS);

  const connect = () => {
    if (closed) return;
    status('connecting');
    if (!peer || peer.destroyed) {
      // Events from a line we've since replaced (freshPeer) are ignored.
      const p = (peer = new Peer(peerOptions()));
      p.on('open', () => p === peer && dial());
      p.on('error', (e) => {
        if (p !== peer) return;
        if (e.type === 'peer-unavailable') status('no-host');
        else status('error', e.message || String(e));
        retry();
      });
      p.on('disconnected', () => p === peer && !closed && !p.destroyed && p.reconnect());
    } else dial();
  };

  const dial = () => {
    if (closed || !peer) return;
    const c = peer.connect(PREFIX + code, { reliable: true, serialization: 'json' });
    conn = c;
    // A link that never opens doesn't always report an error, so give up on it and dial again on a fresh line.
    clearTimeout(dialTimer);
    dialTimer = setTimeout(() => {
      if (conn !== c || c.open) return;
      conn = null;
      try { c.close(); } catch { /* ignore */ }
      freshPeer();
      retry();
    }, SLOW_MS);
    c.on('open', () => {
      clearTimeout(dialTimer);
      lastSeen = Date.now();
      connected = true;
      status('connected');
      on.open?.();
    });
    c.on('data', (data) => {
      lastSeen = Date.now();
      const msg = data as Msg;
      if (msg && msg.t === 'pong') return;
      on.message(msg);
    });
    c.on('close', () => {
      if (conn !== c) return;
      if (connected) tryingSince = Date.now();
      connected = false;
      status('connecting');
      retry();
    });
  };

  const retry = () => {
    clearTimeout(retryTimer);
    retryTimer = setTimeout(connect, 2500);
  };

  /** Drops our line to the meeting-point server; the next connect() makes a new one. */
  const freshPeer = () => {
    const old = peer;
    peer = null;
    try { old?.destroy(); } catch { /* ignore */ }
  };

  // Coming back to the page while still waiting: try again now, on a fresh line, instead of after the next timeout.
  const onVisible = () => {
    if (document.visibilityState !== 'visible' || closed || connected) return;
    clearTimeout(dialTimer);
    conn = null;
    freshPeer();
    clearTimeout(retryTimer);
    connect();
  };
  document.addEventListener('visibilitychange', onVisible);

  connect();

  return {
    send(msg) { if (conn && conn.open) conn.send(msg); },
    close() {
      closed = true;
      clearInterval(pinger);
      clearInterval(slowCheck);
      clearTimeout(retryTimer);
      clearTimeout(dialTimer);
      document.removeEventListener('visibilitychange', onVisible);
      peer?.destroy();
    },
  };
}

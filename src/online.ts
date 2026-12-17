// Playing with a friend. One phone hosts and runs the level; the other joins
// with the room code. While nobody is connected, the computer plays the
// second animal, and it takes over again if the friend drops out.

import { Link, LinkStatus, Room, cleanCode, joinRoom, openRoom, randomCode } from './net';
import { Mission, say, session, startLevel } from './session';
import { profile } from './profile';
import { cleanBiome } from './sim/level';
import { cleanTier } from './sim/tiers';
import { cleanLoadout } from './sim/upgrades';
import { GuestSync, HostSync, Report, Snapshot } from './sim/sync';
import { HeroKind, Input, World, noInput } from './sim/world';

const SNAPSHOTS_PER_SECOND = 15;
const REPORTS_PER_SECOND = 30;

export const online = {
  role: 'none' as 'none' | 'host' | 'guest',
  code: '',
  /** Host: is a friend connected right now? Guest: are we connected to the host? */
  linked: false,
  /** A short line for the little status box at the bottom of the screen. */
  status: '',
  /** Called when the status line changes, and when the host sends a new level. */
  onChange: () => {},
  onLevel: () => {},
  /** Guest only: the host went back to its menu. */
  onClosed: (_why: string) => {},
  /** Host only: the guest pressed the button on the end-of-level card. */
  onGuestNext: () => {},
};

let room: Room | null = null;
let link: Link | null = null;
let guestConn = '';
let hostSync = new HostSync();
let guestSync = new GuestSync(1);
/** Counts levels started this session, so messages about an older level are ignored. */
let levelN = 0;
let newReport: Report | null = null;
let remoteInput: Input = noInput();
let sendClock = 0;
let lastReport = 0;

function setStatus(text: string, linked = online.linked) {
  online.status = text; online.linked = linked;
  online.onChange();
}

export function inviteLink(): string {
  return `${location.origin}${location.pathname}?join=${online.code}`;
}

// ---------------------------------------------------------------------------
// Host

export function hostRoom() {
  leave();
  online.role = 'host';
  online.code = randomCode();
  setStatus('Opening room…', false);
  room = openRoom(online.code, {
    ready: () => { if (!online.linked) setStatus('Waiting for a friend', false); },
    message: (conn, msg) => {
      if (msg.t === 'hello') {
        guestConn = conn;
        newReport = null; remoteInput = noInput();
        setStatus('Friend connected', true);
        say('Your friend has joined!', 2.5);
        takeFriendUpgrades(msg.ups);
        sendStart();
      } else if (conn !== guestConn) return;
      else if (msg.t === 'i' && msg.n === levelN) newReport = msg.r as Report;
      else if (msg.t === 'next') online.onGuestNext();
    },
    close: (conn) => {
      if (conn !== guestConn) return;
      guestConn = '';
      session.partnerUps = null; // from the next level the computer partner borrows the host's upgrades again
      setStatus('Friend disconnected. Computer is filling in', false);
      say('Your friend dropped out.\nThe computer is filling in.', 3);
    },
    error: (text) => setStatus(text, online.linked),
  });
}

/**
 * A friend brings the upgrades they have bought for their animal. They take
 * effect straight away, even part-way through a level.
 */
function takeFriendUpgrades(raw: unknown) {
  const idx = 1 - session.player, h = session.world.heroes[idx];
  const up = cleanLoadout(h.kind, (raw as Record<string, unknown> | undefined)?.[h.kind]);
  session.partnerUps = up;
  session.ups[idx] = up;
  const extra = up.hearts - h.up.hearts;
  h.up = up;
  h.maxHp += extra;
  if (h.state === 'alive') h.hp = Math.max(1, Math.min(h.maxHp, h.hp + extra));
}

/** Tell the guest which level to build. Called when a guest joins and whenever the host starts a level. */
function sendStart() {
  if (online.role !== 'host' || !room || !guestConn) return;
  hostSync.reset();
  const m = session.mission;
  room.send(guestConn, { t: 'start', n: levelN, seed: m.seed, index: m.index, retry: m.retry ?? 0, tier: m.tier ?? 1, biome: m.biome ?? 'jungle', hostKind: m.kind, stars: m.stars, ups: session.ups });
}

/** The host has just built a new level. */
export function hostLevelStarted() {
  if (online.role !== 'host') return;
  levelN++;
  hostSync = new HostSync();
  newReport = null; remoteInput = noInput();
  sendStart();
}

/** What the second animal does this frame: the friend's controls if one is connected, otherwise null (the computer plays). */
export function hostRemoteInput(w: World, idx: number): Input | null {
  if (online.role !== 'host' || !online.linked) return null;
  if (newReport) { remoteInput = hostSync.applyReport(w, idx, newReport); newReport = null; lastReport = performance.now(); }
  // Nothing heard for a moment (their phone is asleep, or the signal dropped): let the computer cover until they are back.
  if (performance.now() - lastReport > 1500) return null;
  return remoteInput;
}

/** Call once a frame on the host after the rules have run, before the events are cleared. */
export function hostAfterFrame(w: World, hostIdx: number, hostInput: Input, seconds: number) {
  if (online.role !== 'host') return;
  hostSync.afterStep(w);
  sendClock += seconds;
  if (!online.linked || !room || sendClock < 1 / SNAPSHOTS_PER_SECOND) return;
  sendClock = 0;
  room.send(guestConn, { t: 's', n: levelN, s: hostSync.snapshot(w, hostIdx, hostInput) });
}

// ---------------------------------------------------------------------------
// Guest

const STATUS_TEXT: Record<LinkStatus, string> = {
  connecting: 'Connecting…',
  connected: 'Connected',
  'no-host': 'No game found with that code yet. Still trying…',
  slow: 'Still trying to get through. Mobile data can be slow to connect…',
  error: 'Connection problem. Trying again…',
};

export function joinGame(rawCode: string) {
  leave();
  online.role = 'guest';
  online.code = cleanCode(rawCode);
  levelN = -1;
  setStatus('Connecting…', false);
  link = joinRoom(online.code, {
    open: () => link?.send({ t: 'hello', ups: profile.ups }),
    status: (s) => setStatus(s === 'connected' ? 'Connected' : STATUS_TEXT[s], s === 'connected'),
    message: (msg) => {
      if (msg.t === 'start') {
        levelN = msg.n as number;
        const kind: HeroKind = msg.hostKind === 'trex' ? 'unicorn' : 'trex';
        const m: Mission = { seed: msg.seed as number, index: msg.index as number, kind, stars: msg.stars as number[], retry: (msg.retry as number) || 0, tier: cleanTier(msg.tier), biome: cleanBiome(msg.biome) };
        session.mission = m;
        const ups = (msg.ups as unknown[]) || [];
        startLevel([cleanLoadout('trex', ups[0]), cleanLoadout('unicorn', ups[1])]);
        guestSync = new GuestSync(session.player);
        online.onLevel();
      } else if (msg.t === 's' && msg.n === levelN) {
        guestSync.apply(session.world, msg.s as Snapshot);
      } else if (msg.t === 'bye') {
        leave();
        online.onClosed('The host ended the game.');
      }
    },
  });
}

/** One frame on the guest's phone. Returns false while there is no connection (the game waits). */
export function guestFrame(w: World, seconds: number, input: Input): boolean {
  if (levelN < 0) return false;
  if (online.linked) {
    let left = seconds;
    while (left > 0.0001 && w.status === 'play') { const dt = Math.min(left, 1 / 60); left -= dt; guestSync.step(w, dt, input); }
  }
  for (const ev of guestSync.incoming) w.events.push(ev);
  guestSync.incoming.length = 0;
  sendClock += seconds;
  if (online.linked && sendClock >= 1 / REPORTS_PER_SECOND) {
    sendClock = 0;
    link?.send({ t: 'i', n: levelN, r: guestSync.report(w, input) });
  }
  return online.linked;
}

/** The guest pressed the button on the end-of-level card: ask the host to move on. */
export function guestAskNext() { link?.send({ t: 'next' }); }

// ---------------------------------------------------------------------------

/** Stop hosting or leave the host's game. */
export function leave() {
  room?.close({ t: 'bye' }); room = null;
  link?.close(); link = null;
  guestConn = '';
  session.partnerUps = null;
  online.role = 'none'; online.code = ''; online.linked = false; online.status = '';
  online.onChange();
}

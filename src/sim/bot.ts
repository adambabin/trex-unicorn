// The computer partner. It looks at the room and returns the same kind of
// "what I want to do" answer a player's thumbs would give.

import { COLS, Enemy, Hero, Input, MoveMode, T, TILE, TUNE, World, noInput, norm } from './world';

export interface BotOptions {
  /** Go looking for enemies on its own instead of staying near its partner. Used by the tests. */
  hunt?: boolean;
}

export function botInput(w: World, idx: number, opt: BotOptions = {}): Input {
  const inp = decide(w, idx, opt);
  const me = w.heroes[idx];
  // Never let go of Fly while there is no ground underneath.
  if (me.kind === 'unicorn' && me.flying && !w.canStand(me.x, me.y, me.r + 2)) {
    inp.special = true;
    // Hovering over water wastes stamina: if it isn't going anywhere, head for the nearest bank.
    if (Math.hypot(inp.mx, inp.my) < 0.2) {
      let best = Infinity;
      for (let a = 0; a < 16; a++) {
        const dx = Math.cos((a * Math.PI) / 8), dy = Math.sin((a * Math.PI) / 8);
        for (let d = 20; d <= 140 && d < best; d += 20) {
          if (w.canStand(me.x + dx * d, me.y + dy * d, me.r + 2)) { best = d; inp.mx = dx; inp.my = dy; }
        }
      }
    }
  }
  return inp;
}

function decide(w: World, idx: number, opt: BotOptions): Input {
  const me = w.heroes[idx], mate = w.heroes[1 - idx];
  const inp = noInput();
  if (me.state !== 'alive') return inp;
  const isRex = me.kind === 'trex';
  const mode: MoveMode = isRex ? 'ground' : 'fly';
  const mateHere = mate.state === 'alive';

  const go = (x: number, y: number) => {
    const s = w.steer(me.x, me.y, x, y, mode);
    if (!s) return false;
    inp.mx = s.x; inp.my = s.y;
    if (!isRex) flyIfNeeded(w, me, inp);
    return true;
  };
  const reachable = (x: number, y: number) => w.stepsTo(me.x, me.y, Math.floor(x / TILE), Math.floor(y / TILE), mode) >= 0 || nearTile(w, me, x, y, mode);

  // "Come here" from the partner beats everything except hitting what is already in reach.
  const called = w.pingT > 0 && w.pingBy !== idx && mateHere;

  // ---- Pick an enemy this animal is good against ----
  let target: Enemy | null = null, best = Infinity;
  for (const e of w.enemies) {
    if (isRex && w.isAirborne(e)) continue; // can't reach wasps in the air
    if (!isRex && e.armoured && !e.cracked) continue; // horn bounces off
    const dMe = Math.hypot(e.x - me.x, e.y - me.y);
    const dMate = mateHere ? Math.hypot(e.x - mate.x, e.y - mate.y) : Infinity;
    if (!opt.hunt && !e.awake && dMe > 260 && dMate > 260) continue;
    if (!opt.hunt && Math.min(dMe, dMate) > 420) continue;
    if (!reachable(e.x, e.y)) continue;
    let score = dMe;
    if (isRex && e.armoured && !e.cracked) score -= 60;
    if (isRex && e.grounded > 0) score -= 120;
    if (!isRex && e.kind === 'wasp') score -= 80;
    if (score < best) { best = score; target = e; }
  }

  if (called && Math.hypot(mate.x - me.x, mate.y - me.y) > 80) {
    go(mate.x, mate.y);
    if (target && Math.hypot(target.x - me.x, target.y - me.y) < 95) inp.attack = true;
    return inp;
  }

  if (target) {
    const d = Math.hypot(target.x - me.x, target.y - me.y);
    if (isRex) fightAsRex(w, me, target, d, inp, go);
    else fightAsUnicorn(w, me, target, d, inp, go);
    return inp;
  }

  // ---- No enemies to fight: do this animal's job at a lock ----
  if (!isRex && !w.crystal.active) {
    const spot = { x: w.crystal.x - TILE * 1.5, y: w.crystal.y };
    const d = Math.hypot(spot.x - me.x, spot.y - me.y);
    if (reachable(spot.x, spot.y)) {
      if (d > 14) go(spot.x, spot.y);
      else if (!me.flying) { inp.attack = true; }
      return inp;
    }
  }
  if (isRex) {
    const b = w.boulders()[Math.floor(w.boulders().length / 2)];
    if (b) {
      const spot = { x: (b.tx - 1 + 0.5) * TILE, y: (b.ty + 0.5) * TILE };
      if (reachable(spot.x, spot.y)) {
        if (Math.hypot(spot.x - me.x, spot.y - me.y) > 16) go(spot.x, spot.y);
        else inp.special = true;
        return inp;
      }
    }
  }

  // ---- Otherwise stay close to the partner ----
  if (mateHere && Math.hypot(mate.x - me.x, mate.y - me.y) > 110) go(mate.x, mate.y);
  else if (!isRex) flyIfNeeded(w, me, inp);
  return inp;
}

function fightAsRex(w: World, me: Hero, t: Enemy, d: number, inp: Input, go: (x: number, y: number) => boolean) {
  const k = TUNE.trex;
  // Stomp when an armoured beetle is close enough to crack.
  const crackable = w.enemies.some((e) => e.armoured && !e.cracked && Math.hypot(e.x - me.x, e.y - me.y) < k.stompRadius - 15);
  if (crackable && me.spCd <= 0) { inp.special = true; return; }
  // Step back from a plant that is about to bite.
  if (t.kind === 'plant' && t.state === 'windup' && d < 125) { away(me, t, inp); return; }
  const reach = k.chompReach + t.r - 14;
  if (d > reach) go(t.x, t.y);
  if (d < reach + 12 && !(t.kind === 'plant' && t.state === 'windup')) inp.attack = true;
}

function fightAsUnicorn(w: World, me: Hero, t: Enemy, d: number, inp: Input, go: (x: number, y: number) => boolean) {
  const k = TUNE.unicorn;
  const reach = k.jabReach + t.r - 10;
  // Keep clear of beetles it cannot hurt.
  const bully = w.enemies.find((e) => e.armoured && !e.cracked && Math.hypot(e.x - me.x, e.y - me.y) < 85);
  if (bully) { away(me, bully, inp); flyIfNeeded(w, me, inp); return; }
  const tooClose = t.kind === 'plant' ? 112 : 55;
  if (d > reach) go(t.x, t.y);
  else if (d < tooClose) { away(me, t, inp); flyIfNeeded(w, me, inp); }
  if (d < reach + 8 && !me.flying) inp.attack = true;
  if (me.flying && d < reach && !overWater(w, me.x, me.y)) inp.special = false; // land to fight
}

function away(me: Hero, from: { x: number; y: number }, inp: Input) {
  const n = norm(me.x - from.x, me.y - from.y);
  inp.mx = n.x; inp.my = n.y;
}

function overWater(w: World, x: number, y: number): boolean {
  for (const [ox, oy] of [[0, 0], [16, 0], [-16, 0], [0, 16], [0, -16]]) {
    if (w.solid(Math.floor((x + ox) / TILE), Math.floor((y + oy) / TILE), 'ground')) return true;
  }
  return false;
}

/** The unicorn bot holds Fly while it is over water or about to step onto it. */
function flyIfNeeded(w: World, me: Hero, inp: Input) {
  const ahead = overWater(w, me.x + inp.mx * 34, me.y + inp.my * 34);
  const now = overWater(w, me.x, me.y);
  if (now) { inp.special = true; return; }
  if (ahead) {
    if (me.stamina > 0.75 || (me.flying && me.stamina > 0.5)) inp.special = true;
    else { inp.mx = -inp.mx; inp.my = -inp.my; } // back off from the bank and rest first
  }
}

function nearTile(w: World, me: Hero, x: number, y: number, mode: MoveMode): boolean {
  // The target may be standing on a square that is itself blocked (a plant
  // beside a wall, say); count it as reachable if a neighbouring square is.
  const tx = Math.floor(x / TILE), ty = Math.floor(y / TILE);
  for (let oy = -1; oy <= 1; oy++) for (let ox = -1; ox <= 1; ox++) {
    if (w.tileAt(tx + ox, ty + oy) !== T.Wall && tx + ox < COLS && w.stepsTo(me.x, me.y, tx + ox, ty + oy, mode) >= 0) return true;
  }
  return false;
}

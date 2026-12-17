// The computer partner. It looks at the level and returns the same kind of
// "what I want to do" answer a player's thumbs would give.

import { Enemy, Hero, Input, MoveMode, T, TILE, TUNE, World, noInput, norm } from './world';

export interface BotOptions {
  /** Go looking for things to do anywhere in the level instead of staying near its partner. Used by the tests. */
  hunt?: boolean;
}

const leadMemo = new WeakMap<World, ({ until: number; spot: { x: number; y: number } | null } | null)[]>();

interface Job { x: number; y: number; act: 'attack' | 'special' | 'stand' | 'push'; near: number; steps: number }

export function botInput(w: World, idx: number, opt: BotOptions = {}): Input {
  const inp = decide(w, idx, opt);
  const me = w.heroes[idx];
  if (w.level.biome === 'volcano' && me.state === 'alive') dodgeHazard(w, me, inp);
  if (me.kind === 'unicorn' && me.flying && !w.footing(me.x, me.y, me.r)) {
    // Never let go of Fly while there is no ground underneath.
    inp.special = true;
    // Hovering over water wastes stamina: if it isn't going anywhere, head for the nearest bank.
    if (Math.hypot(inp.mx, inp.my) < 0.2 || me.stamina < 0.45) {
      let best = Infinity;
      for (let a = 0; a < 16; a++) {
        const dx = Math.cos((a * Math.PI) / 8), dy = Math.sin((a * Math.PI) / 8);
        for (let d = 20; d <= 200 && d < best; d += 20) {
          if (w.canStand(me.x + dx * d, me.y + dy * d, me.r + 2)) { best = d; inp.mx = dx; inp.my = dy; }
        }
      }
    }
  }
  return inp;
}

/**
 * Volcano: keep off fire vents that are about to burn and squares a rock is
 * about to land on. It waits at the edge rather than step onto one, and if it
 * is standing on one it steps off, the way it was heading if it can.
 */
function dodgeHazard(w: World, me: Hero, inp: Input) {
  if (me.flying && !w.footing(me.x, me.y, me.r)) return; // over lava: getting across comes first
  const soon = 1.1; // a little longer than the warning lasts
  const bad = (x: number, y: number) => w.hazardSoon(x, y, me.flying, soon);
  const here = bad(me.x, me.y);
  if (!here) {
    // Standing right at the edge of a bad square: lean away from it, so a nudge does not push it in.
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      if (bad(me.x + dx * 12, me.y + dy * 12) && w.canStand(me.x - dx * 12, me.y - dy * 12, me.r)) { inp.mx -= dx; inp.my -= dy; }
    }
    const n = Math.hypot(inp.mx, inp.my);
    if (n > 1) { inp.mx /= n; inp.my /= n; }
  }
  const m = Math.hypot(inp.mx, inp.my);
  if (m > 0.2) {
    // Look a third and two thirds of a square ahead, so cutting a corner counts too.
    const ahead = (f: number) => bad(me.x + (inp.mx / m) * TILE * f, me.y + (inp.my / m) * TILE * f);
    if (!ahead(0.3) && !ahead(0.65)) return;
    if (!here) { inp.mx = 0; inp.my = 0; return; }
  } else if (!here) return;
  // On a bad square. Try eight directions and take the one that gets onto a good
  // square soonest (the way it was heading wins a tie). The very next square along
  // that line has to be a good one, so it never ducks out through a worse square.
  const sq = (x: number, y: number) => Math.floor(x / TILE) + Math.floor(y / TILE) * w.cols;
  let best = Infinity, bx = 0, by = 0;
  for (let a = 0; a < 8; a++) {
    const dx = Math.cos((a * Math.PI) / 4), dy = Math.sin((a * Math.PI) / 4);
    for (let d = 4; d <= TILE * 1.5; d += 4) {
      const x = me.x + dx * d, y = me.y + dy * d;
      if (sq(x, y) === sq(me.x, me.y)) continue;
      if (!bad(x, y) && w.canStand(x, y, me.r)) {
        const cost = d - (m > 0.2 ? ((dx * inp.mx + dy * inp.my) / m) * 3 : 0);
        if (cost < best) { best = cost; bx = dx; by = dy; }
      }
      break;
    }
  }
  if (best < Infinity) { inp.mx = bx; inp.my = by; }
}

function decide(w: World, idx: number, opt: BotOptions): Input {
  const me = w.heroes[idx], mate = w.heroes[1 - idx];
  const inp = noInput();
  const ghost = me.state === 'ghost';
  const isRex = me.kind === 'trex';
  const mode: MoveMode = isRex && !ghost ? 'ground' : 'fly';
  const mateAlive = mate.state === 'alive';
  const dist = (a: { x: number; y: number }, b: { x: number; y: number }) => Math.hypot(a.x - b.x, a.y - b.y);

  const go = (x: number, y: number) => {
    let s = w.steer(me.x, me.y, x, y, mode);
    if (!s) {
      // No way to the exact square (it may be water or a rock): head for the square beside it instead.
      const tx = Math.floor(x / TILE), ty = Math.floor(y / TILE);
      let best = -1;
      for (const [ox, oy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const n = w.stepsTo(me.x, me.y, tx + ox, ty + oy, mode);
        if (n >= 0 && (best < 0 || n < best)) { best = n; s = w.steer(me.x, me.y, (tx + ox + 0.5) * TILE, (ty + oy + 0.5) * TILE, mode); }
      }
    }
    if (!s) return false;
    inp.mx = s.x; inp.my = s.y;
    if (!isRex && !ghost) flyIfNeeded(w, me, inp);
    return true;
  };
  /** Steps to a spot, or to the nearest free square beside it. -1 if there is no way. */
  const stepsNear = (x: number, y: number): number => {
    const tx = Math.floor(x / TILE), ty = Math.floor(y / TILE);
    let best = w.stepsTo(me.x, me.y, tx, ty, mode);
    if (best >= 0) return best;
    for (const [ox, oy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const s = w.stepsTo(me.x, me.y, tx + ox, ty + oy, mode);
      if (s >= 0 && (best < 0 || s < best)) best = s;
    }
    return best;
  };

  // "Come here" from the partner beats everything except hitting what is already in reach.
  const called = w.pingT > 0 && w.pingBy !== idx;

  if (ghost) {
    if (called && dist(mate, me) > 80) { go(mate.x, mate.y); return inp; }
    if (ghostTurn(w, me, mate, opt, inp, go, stepsNear)) return inp;
    return wander();
  }

  // The Unicorn's together-only Shield: put it up when trouble is close.
  if (!isRex && me.teamCd <= 0 && me.shield <= 0 && w.together() && w.enemies.some((e) => e.awake && dist(e, me) < 230)) inp.team = true;

  // ---- Pick an enemy this animal is good against ----
  let target: Enemy | null = null, best = Infinity;
  const myRoom = w.roomOf(me), mateRoom = mateAlive ? w.roomOf(mate) : -2;
  for (const e of w.enemies) {
    if (isRex && w.isAirborne(e) && !w.powered(me)) continue; // can't reach wasps in the air (without its relic)
    if (!isRex && w.shelled(e) && !w.hornCracks(e)) continue; // horn bounces off (except off the Yeti's ice, which it cracks)
    const dMe = dist(e, me);
    if (!opt.hunt) {
      // Fight what is in the room with us, or what has woken up nearby.
      const close = e.room === myRoom || e.room === mateRoom;
      if (!close || (!e.awake && dMe > 260 && (!mateAlive || dist(e, mate) > 260))) continue;
    }
    const steps = stepsNear(e.x, e.y);
    if (steps < 0) continue;
    let score = steps * TILE;
    if (isRex && e.armoured && !e.cracked && !w.hornCracks(e)) score -= 60;
    if (isRex && e.grounded > 0) score -= 120;
    // Only the Unicorn can bring a wasp down, so a wasp in the air comes first, before
    // the boss: left alone, the boss's wasps keep stinging the T-Rex for the whole fight.
    if (!isRex && e.kind === 'wasp') score -= w.isAirborne(e) ? 320 : 80;
    if (score < best) { best = score; target = e; }
  }

  if (called && dist(mate, me) > 80) {
    go(mate.x, mate.y);
    if (target && dist(target, me) < 95) inp.attack = true;
    return inp;
  }

  if (target && (opt.hunt ? best < 14 * TILE || !jobFor(w, me, mate, opt, stepsNear) : true)) {
    const d = dist(target, me);
    if (isRex) fightAsRex(w, me, target, d, inp, go);
    else fightAsUnicorn(w, me, target, d, inp, go);
    return inp;
  }

  // The unicorn cannot hurt a beetle with its shell on, so it steps out of the way of a bite.
  if (!isRex) {
    const biter = w.enemies.find((e) => w.shelled(e) && e.state === 'windup' && dist(e, me) < 105);
    if (biter) { away(me, biter, inp); flyIfNeeded(w, me, inp); return inp; }
  }

  // ---- No enemies to fight: do this animal's job ----
  const job = jobFor(w, me, mate, opt, stepsNear);
  if (job) {
    const d = dist(job, me);
    // (A Unicorn that is close enough but would fall in if it landed right here keeps going until it has footing.)
    if (d > job.near || (job.act === 'attack' && me.flying && !w.footing(me.x, me.y, me.r))) go(job.x, job.y);
    else if (job.act === 'special') inp.special = true;
    else if (job.act === 'attack') {
      // Face the thing, then use the attack; the game turns the animal toward it.
      if (!me.flying) inp.attack = true;
    }
    // A stone block: once beside it, walk straight into it until it goes over.
    if (job.act === 'push' && d <= job.near) { const n = norm(job.x - me.x, job.y - me.y); inp.mx = n.x; inp.my = n.y; }
    if (job.act === 'stand' && d <= job.near && d > 6) { const n = norm(job.x - me.x, job.y - me.y); inp.mx = n.x * 0.5; inp.my = n.y * 0.5; }
    return inp;
  }

  if (target) {
    const d = dist(target, me);
    if (isRex) fightAsRex(w, me, target, d, inp, go); else fightAsUnicorn(w, me, target, d, inp, go);
    return inp;
  }

  return wander();

  // ---- Nothing it can do itself: walk up to whatever needs the partner, the way a player would ----
  function wander(): Input {
  if (opt.hunt) {
    const spots: { x: number; y: number }[] = [];
    const l = w.level;
    for (let i = 0; i < l.tag.length; i++) {
      if (l.tag[i] >= 0 && !w.opened[l.tag[i]]) spots.push({ x: ((i % w.cols) + 0.5) * TILE, y: (Math.floor(i / w.cols) + 0.5) * TILE });
    }
    for (const b of w.beacons) if (!b.lit) spots.push(b);
    for (const p of w.plates) if (!w.opened[p.lock]) spots.push(p);
    for (const e of w.enemies) spots.push(e);
    // Working this out is slow, so the answer is kept for half a second.
    const memo = leadMemo.get(w) ?? [null, null];
    leadMemo.set(w, memo);
    const kept = memo[idx];
    let lead: { x: number; y: number } | null = kept && w.time < kept.until ? kept.spot : null, bestSteps = Infinity;
    if (!kept || w.time >= kept.until) {
    for (const sp of spots) {
      // The thing itself may be out of reach (across water, say), so aim for any square within two of it.
      let steps = stepsNear(sp.x, sp.y);
      let at = { x: sp.x, y: sp.y };
      const tx = Math.floor(sp.x / TILE), ty = Math.floor(sp.y / TILE);
      for (let oy = -2; oy <= 2 && steps < 0; oy++) for (let ox = -2; ox <= 2 && steps < 0; ox++) {
        if (w.solid(tx + ox, ty + oy, mode)) continue;
        steps = w.stepsTo(me.x, me.y, tx + ox, ty + oy, mode);
        if (steps >= 0) at = { x: (tx + ox + 0.5) * TILE, y: (ty + oy + 0.5) * TILE };
      }
      if (steps >= 0 && steps < bestSteps) { bestSteps = steps; lead = at; }
    }
    memo[idx] = { until: w.time + 0.5, spot: lead };
    }
    if (lead) {
      // Walk right up, and never stop in a doorway: a fight room only starts once both animals are inside.
      if ((dist(lead, me) > 120 || w.roomOf(me) < 0) && !go(lead.x, lead.y)) { const n = norm(lead.x - me.x, lead.y - me.y); inp.mx = n.x; inp.my = n.y; }
      else if (!isRex && !ghost) flyIfNeeded(w, me, inp);
      return inp;
    }
  }

  // ---- Otherwise stay close to the partner ----
  if (dist(mate, me) > 110) go(mate.x, mate.y);
  else if (!isRex && !ghost) flyIfNeeded(w, me, inp);
  return inp;
  }
}

/**
 * What a ghost does: spook whatever its living partner is fighting (first the
 * ones the partner cannot hurt), otherwise haunt the things its animal would
 * normally deal with, or weigh down its plate. Returns false if there is nothing to do.
 */
function ghostTurn(w: World, me: Hero, mate: Hero, opt: BotOptions, inp: Input, go: (x: number, y: number) => boolean, stepsNear: (x: number, y: number) => number): boolean {
  const k = TUNE.ghost;
  const isRex = me.kind === 'trex';
  if (mate.state === 'alive') {
    const mateRoom = w.roomOf(mate);
    let target: Enemy | null = null, best = Infinity;
    for (const e of w.enemies) {
      const d = Math.hypot(e.x - mate.x, e.y - mate.y);
      if (!(e.awake && (e.room === mateRoom || d < 300))) continue;
      // The living partner cannot touch these until they are spooked.
      const needsMe = mate.kind === 'unicorn' ? e.armoured && !e.cracked : e.kind === 'wasp' && e.grounded <= 0;
      const score = d - (needsMe ? 1000 : 0) + (e.spook > 1 ? 2000 : 0);
      if (score < best) { best = score; target = e; }
    }
    if (target) {
      const d = Math.hypot(target.x - me.x, target.y - me.y);
      if (d > k.spookRadius * 0.6) go(target.x, target.y);
      if (d < k.spookRadius + target.r - 10 && target.spook < 1) inp.attack = true;
      return true;
    }
  }
  // Jobs: anything this animal's ghost can haunt, then its plate.
  const near = (x: number, y: number) => opt.hunt || mate.state !== 'alive' || Math.hypot(x - mate.x, y - mate.y) < 900;
  let job: { x: number; y: number; stand: boolean } | null = null, bestSteps = Infinity;
  const add = (x: number, y: number, stand: boolean, bias = 0) => {
    if (!near(x, y)) return;
    const steps = stepsNear(x, y);
    if (steps >= 0 && steps + bias < bestSteps) { bestSteps = steps + bias; job = { x, y, stand }; }
  };
  if (isRex) {
    for (const b of w.squares(T.Boulder)) add(b.x, b.y, false);
    for (const v of w.squares(T.Vine)) add(v.x, v.y, false);
    for (const b of w.squares(T.Block)) add(b.x, b.y, false);
    for (const b of w.beacons) if (!b.lit && b.kind === 'stomp') add(b.x, b.y, false);
  } else {
    for (const i of w.squares(T.Ice)) add(i.x, i.y, false);
    for (const c of w.crystals) if (!c.active) add(c.x, c.y, false);
    for (const b of w.beacons) if (!b.lit && b.kind === 'jab') add(b.x, b.y, false);
  }
  for (const p of w.plates) if (!w.opened[p.lock] && p.heavy === isRex) add(p.x, p.y, true, 40);
  if (!job) return false;
  const j = job as { x: number; y: number; stand: boolean };
  const d = Math.hypot(j.x - me.x, j.y - me.y);
  if (j.stand) {
    if (d > 10) { if (!go(j.x, j.y) || d < 40) { const n = norm(j.x - me.x, j.y - me.y); inp.mx = n.x * (d < 40 ? 0.5 : 1); inp.my = n.y * (d < 40 ? 0.5 : 1); } }
  } else if (d > k.hauntReach - 30) go(j.x, j.y);
  else inp.special = true;
  return true;
}

/** The nearest useful thing this animal can do right now that is not a fight. */
function jobFor(w: World, me: Hero, mate: Hero, opt: BotOptions, stepsNear: (x: number, y: number) => number): Job | null {
  const isRex = me.kind === 'trex';
  const jobs: Job[] = [];
  const mateHere = mate.state === 'alive';
  // A ghost partner can be brought back early at the shrine, if walking there
  // and standing on it is quicker than waiting for it to come back by itself.
  if (mate.state === 'ghost') {
    const steps = stepsNear(w.level.shrine.x, w.level.shrine.y);
    const speed = isRex ? TUNE.trex.speed : TUNE.unicorn.speed;
    const left = mate.respawn - (TUNE.shrineTime - w.shrineT);
    if (steps >= 0 && (steps * TILE) / speed < left - 1) return { x: w.level.shrine.x, y: w.level.shrine.y, act: 'stand', near: 12, steps };
  }
  // With a human partner, only do jobs in or next to the room the partner is in.
  const allowed = (x: number, y: number) => opt.hunt || !mateHere || Math.hypot(x - mate.x, y - mate.y) < 900;
  const add = (x: number, y: number, act: Job['act'], near: number, bias = 0) => {
    if (!allowed(x, y)) return;
    const steps = stepsNear(x, y);
    if (steps >= 0) jobs.push({ x, y, act, near, steps: steps + bias });
  };

  if (isRex) {
    // Close enough once the Stomp reaches it (it can wedge on a corner if it insists on getting closer).
    for (const b of w.squares(T.Boulder)) add(b.x, b.y, 'special', w.stompRadius(me));
    for (const v of w.squares(T.Vine)) add(v.x, v.y, 'attack', 70);
    for (const b of w.squares(T.Block)) add(b.x, b.y, 'push', 80);
    for (const b of w.beacons) if (!b.lit && b.kind === 'stomp') add(b.x, b.y, 'special', 90);
  } else {
    for (const i of w.squares(T.Ice)) add(i.x, i.y, 'attack', 70);
    for (const c of w.crystals) if (!c.active) add(c.x, c.y, 'attack', 80);
    for (const b of w.beacons) if (!b.lit && b.kind === 'jab') add(b.x, b.y, 'attack', 80);
  }
  for (const e of w.eggs) if (!e.taken) add(e.x, e.y, 'stand', 4);
  // Relics on the boss level. The one on an island is only reachable by flying, and the one
  // in a ring of boulders only once they are stomped (the boulders are a job of their own above).
  // (Only a relic it can get right onto: "beside it" is no good when the ring is in the way.)
  const mode = isRex ? 'ground' : 'fly';
  for (const r of w.relics) {
    if (!r.taken && w.stepsTo(me.x, me.y, Math.floor(r.x / TILE), Math.floor(r.y / TILE), mode) >= 0) add(r.x, r.y, 'stand', 4);
  }
  // A heart on the floor is worth a detour when hurt.
  if (me.hp < me.maxHp) for (const d of w.hearts) add(d.x, d.y, 'stand', 4);
  // Plates come after everything else nearby, so nobody waits on one while there is work to do.
  // (And not at all once the way out is open and this animal can walk to it: a gate still shut then leads nowhere that matters.)
  const canLeave = w.exitOpen && stepsNear(w.level.exit.x, w.level.exit.y) >= 0;
  for (const p of w.plates) {
    if (canLeave || w.opened[p.lock] || p.heavy !== isRex) continue;
    add(p.x, p.y, 'stand', 10, 40);
  }
  if (w.exitOpen) add(w.level.exit.x, w.level.exit.y, 'stand', 20, 20);
  if (!jobs.length) return null;
  jobs.sort((a, b) => a.steps - b.steps);
  return jobs[0];
}

/**
 * A yeti cub that is curling up or already rolling this way: step sideways out of its lane.
 * (One that is close enough to hit while it curls up is left to the ordinary fighting, which stops it.)
 */
function dodgeCub(w: World, me: Hero, inp: Input, reach: number): boolean {
  for (const e of w.enemies) {
    if (e.kind !== 'cub' || (e.state !== 'windup' && e.state !== 'strike')) continue;
    const dx = me.x - e.x, dy = me.y - e.y;
    const along = dx * e.dx + dy * e.dy, across = dx * -e.dy + dy * e.dx;
    if (along < -20 || along > 380 || Math.abs(across) > e.r + me.r + 26) continue;
    if (e.state === 'windup' && e.staggerRest <= 0 && Math.hypot(dx, dy) < reach) continue;
    const side = across >= 0 ? 1 : -1;
    inp.mx = -e.dy * side; inp.my = e.dx * side;
    return true;
  }
  return false;
}

/** A magma slug has marked the spot this animal is standing on: step off it, straight away from its middle. */
function dodgeBlob(w: World, me: Hero, inp: Input): boolean {
  if (me.flying) return false;
  for (const e of w.enemies) {
    if (e.kind !== 'slug' || e.state !== 'windup') continue;
    const dx = me.x - e.dx, dy = me.y - e.dy, d = Math.hypot(dx, dy);
    if (d > TUNE.slug.blast + 16) continue;
    // Standing dead centre: any way out will do, so go away from the slug.
    const n = d > 4 ? norm(dx, dy) : norm(me.x - e.x, me.y - e.y);
    inp.mx = n.x; inp.my = n.y;
    return true;
  }
  return false;
}

function fightAsRex(w: World, me: Hero, t: Enemy, d: number, inp: Input, go: (x: number, y: number) => boolean) {
  const k = TUNE.trex;
  if (dodgeCub(w, me, inp, k.chompReach) || dodgeBlob(w, me, inp)) return;
  // Stomp when something armoured is close enough to crack.
  const crackable = w.enemies.some((e) => w.shelled(e) && !w.hornCracks(e) && Math.hypot(e.x - me.x, e.y - me.y) < w.stompRadius(me) + e.r - 30);
  if (crackable && me.spCd <= 0) { inp.special = true; return; }
  // Step back from a bite or a slam that is being wound up, unless a bite of its own can still interrupt it.
  const danger = t.state === 'windup' && (t.kind === 'plant' || (t.kind === 'boss' && t.move === 'slam') || (t.kind === 'beetle' && t.staggerRest > 0 && d < TUNE.beetle.reach + 12));
  if (danger && d < (t.kind === 'boss' ? TUNE.boss.slamRadius + 40 : TUNE.plant.biteRadius + 20)) { away(me, t, inp); return; }
  const reach = k.chompReach + t.r - 14;
  // The together-only Ram: charge straight at something a short run away.
  if (me.teamCd <= 0 && !danger && d > reach + 10 && d < 190 && w.together() && w.clearLine(me.x, me.y, t.x, t.y, 'ground')) {
    const n = norm(t.x - me.x, t.y - me.y);
    inp.mx = n.x; inp.my = n.y; inp.team = true;
    return;
  }
  if (d > reach) go(t.x, t.y);
  if (d < reach + 12 && !danger) inp.attack = true;
}

function fightAsUnicorn(w: World, me: Hero, t: Enemy, d: number, inp: Input, go: (x: number, y: number) => boolean) {
  const k = TUNE.unicorn;
  const reach = k.jabReach + t.r - 10;
  if (dodgeCub(w, me, inp, k.jabReach) || dodgeBlob(w, me, inp)) { flyIfNeeded(w, me, inp); return; }
  // Step away from the bite of something it cannot hurt, and from a slam.
  const bully = w.enemies.find((e) => e.state === 'windup' && (w.shelled(e) || e.kind === 'boss') && Math.hypot(e.x - me.x, e.y - me.y) < e.r + (e.kind === 'boss' ? 150 : 85));
  if (bully) { away(me, bully, inp); flyIfNeeded(w, me, inp); return; }
  const tooClose = t.kind === 'plant' ? TUNE.plant.trigger + 6 : t.kind === 'boss' ? t.r + 40 : 55;
  // Pick a spot to stand: on solid ground, close enough to jab, far enough not to be bitten.
  const ring = (tooClose + reach) / 2;
  let spot: { x: number; y: number } | null = null, bestD = Infinity;
  for (let a = 0; a < 16; a++) {
    const x = t.x + Math.cos((a * Math.PI) / 8) * ring, y = t.y + Math.sin((a * Math.PI) / 8) * ring;
    if (!w.canStand(x, y, me.r + 4)) continue;
    const dd = Math.hypot(x - me.x, y - me.y);
    if (dd < bestD) { bestD = dd; spot = { x, y }; }
  }
  const standing = w.canStand(me.x, me.y, me.r + 2);
  if (standing && d > tooClose && d < reach) { /* a good place already: stay and jab */ }
  else if (spot && bestD > 8) { if (!go(spot.x, spot.y)) { const n = norm(spot.x - me.x, spot.y - me.y); inp.mx = n.x; inp.my = n.y; flyIfNeeded(w, me, inp); } }
  else if (d > reach) go(t.x, t.y);
  if (d < reach + 8 && !me.flying) inp.attack = true;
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

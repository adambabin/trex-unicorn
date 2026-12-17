// Shared tools for the tests. The most important one is `watch`: a list of things
// that must be true at every moment of every game ("nobody is ever inside a wall",
// "hearts never go below zero", "an opened door never shuts again"...). Any test
// that plays the game through `play` gets all of those checks for free, so a new
// feature that breaks one of them is caught even if nobody wrote a test for it.
//
// When you add a new rule that must ALWAYS hold, add it to `watch` here.

import { Level, T, generateLevel, solidTile } from '../src/sim/level';
import { Hero, Input, TILE, TUNE, World, noInput } from '../src/sim/world';

export const dt = 1 / 60;
/** Time allowed for a test that plays many whole levels. Generous on purpose: GitHub's machines are slower, and measuring coverage slows things further. */
export const SLOW = 300_000;
export type Inputs = (w: World) => Input[];
export const idle: Inputs = () => [noInput(), noInput()];
/** Hold some controls for the T-Rex (and optionally the Unicorn). */
export const hold = (rex: Partial<Input> = {}, uni: Partial<Input> = {}): Inputs => () => [{ ...noInput(), ...rex }, { ...noInput(), ...uni }];

/** A small level with every enemy taken out, for setting up one situation at a time. */
export function quietWorld(seed = 3, index = 1): World {
  const w = new World(generateLevel(seed, index));
  w.enemies.length = 0;
  return w;
}

const found = new Map<string, Level>();
/** The first generated level that has what a test needs (say, a boulder lock). The search is remembered. */
export function findLevel(name: string, want: (l: Level) => boolean): Level {
  let level = found.get(name);
  for (let seed = 1; seed <= 80 && !level; seed++) {
    for (let index = 1; index <= 5 && !level; index++) {
      const l = generateLevel(seed, index);
      if (want(l)) level = l;
    }
  }
  // Some things only exist in the Snow biome.
  for (let seed = 1; seed <= 40 && !level; seed++) {
    for (let index = 1; index <= 5 && !level; index++) {
      const l = generateLevel(seed, index, 1, 0, 'snow');
      if (want(l)) level = l;
    }
  }
  // And some only in the Volcano.
  for (let seed = 1; seed <= 40 && !level; seed++) {
    for (let index = 1; index <= 5 && !level; index++) {
      const l = generateLevel(seed, index, 1, 0, 'volcano');
      if (want(l)) level = l;
    }
  }
  if (!level) throw new Error(`no generated level has: ${name}`);
  found.set(name, level);
  return level;
}

/** Take every heart off an animal the way an enemy would. */
export function makeGhost(w: World, h: Hero) {
  h.inv = 0;
  w.hurtHero(h, 99, h.x, h.y);
  if (h.state !== 'ghost') throw new Error('expected a ghost');
}

/** The nearest spot to (x, y) where a walker of this size can stand. */
export function standNear(w: World, x: number, y: number, r: number): { x: number; y: number } {
  for (let d = 0; d <= 200; d += 6) {
    for (let a = 0; a < 16; a++) {
      const px = x + Math.cos((a * Math.PI) / 8) * d, py = y + Math.sin((a * Math.PI) / 8) * d;
      if (w.canStand(px, py, r)) return { x: px, y: py };
    }
  }
  throw new Error(`nowhere to stand near ${x},${y}`);
}

/** Put an animal down beside something (on ground it can stand on). */
export function putNear(w: World, h: Hero, x: number, y: number) {
  const p = standNear(w, x, y, h.r);
  h.x = p.x; h.y = p.y; h.safeX = p.x; h.safeY = p.y;
}

/**
 * Start watching a world. Call the returned function after every step: it
 * throws, saying what went wrong and when, the moment the game is in a state
 * that should be impossible.
 */
export function watch(w: World, tag = ''): () => void {
  // Ice and wind are only ever on open floor (never in a wall, in water or under a lock).
  // The same goes for the Volcano's fire vents and falling rocks.
  w.level.ground.forEach((g, i) => { if (g && (w.level.tiles[i] !== T.Floor || w.level.tag[i] >= 0)) throw new Error(`${tag} special ground (ice, wind, vent or rocks) on a square that is not open floor`); });
  let time = w.time, gems = w.gems, exitOpen = w.exitOpen, eventsSeen = 0;
  let opened = w.opened.slice(), eggs = w.eggs.map((e) => e.taken), beacons = w.beacons.map((b) => b.lit), crystals = w.crystals.map((c) => c.active), relics = w.relics.map((r) => r.taken);
  const warp = w.heroes.map((h) => h.warp);
  const was = w.heroes.map((h) => ({ x: h.x, y: h.y, state: h.state }));
  const fail = (what: string): never => {
    throw new Error(`${tag ? tag + ': ' : ''}${what} (seed ${w.level.seed}, level ${w.level.index}, at ${w.time.toFixed(2)}s)`);
  };
  const number = (v: number, what: string) => { if (!Number.isFinite(v)) fail(`${what} is ${v}`); };
  const onlyForward = (before: boolean[], now: boolean[], what: string) => {
    before.forEach((was, i) => { if (was && !now[i]) fail(`${what} ${i} went back to not done`); });
  };

  return () => {
    // The clock and the things that only ever go one way.
    if (w.time < time) fail('the clock went backwards');
    if (w.gems < gems) fail('gems were taken away');
    if (exitOpen && !w.exitOpen) fail('the way out shut again');
    const nowOpened = w.opened.slice(), nowEggs = w.eggs.map((e) => e.taken), nowBeacons = w.beacons.map((b) => b.lit), nowCrystals = w.crystals.map((c) => c.active);
    onlyForward(opened, nowOpened, 'lock'); onlyForward(eggs, nowEggs, 'egg');
    onlyForward(beacons, nowBeacons, 'beacon'); onlyForward(crystals, nowCrystals, 'crystal');
    const nowRelics = w.relics.map((r) => r.taken);
    onlyForward(relics, nowRelics, 'relic'); relics = nowRelics;
    time = w.time; gems = w.gems; exitOpen = w.exitOpen; opened = nowOpened; eggs = nowEggs; beacons = nowBeacons; crystals = nowCrystals;
    if (w.tiles.length !== w.cols * w.rows) fail('the map changed size');

    // The two animals.
    if (w.events.length < eventsSeen) eventsSeen = 0; // the test cleared the list
    const splashed = w.events.slice(eventsSeen).some((e) => e.type === 'splash');
    w.heroes.forEach((h, i) => {
      const who = h.kind;
      // Nobody moves further in one step than running, ramming or being knocked back allows. When the
      // rules do put an animal somewhere else (back beside its partner, pulled into a fight room) they
      // must count it in `warp`, or the other phone in online play will not accept the new place.
      // (Falling in the water is the one exception: both phones work that out for themselves.)
      const jumped = Math.hypot(h.x - was[i].x, h.y - was[i].y) > 60;
      if (jumped && h.state === was[i].state && h.warp === warp[i] && !splashed) fail(`${who} jumped from ${was[i].x.toFixed(0)},${was[i].y.toFixed(0)} to ${h.x.toFixed(0)},${h.y.toFixed(0)} without warp going up`);
      was[i] = { x: h.x, y: h.y, state: h.state };
      for (const key of ['x', 'y', 'fx', 'fy', 'hp', 'inv', 'atkCd', 'spCd', 'stamina', 'respawn', 'teamCd', 'dash', 'shield', 'shieldT', 'haunt'] as const) number(h[key], `${who}.${key}`);
      if (!Number.isInteger(h.hp) || h.hp > h.maxHp) fail(`${who} has ${h.hp} of ${h.maxHp} hearts`);
      if (h.state === 'alive' && h.hp < 1) fail(`${who} is alive with ${h.hp} hearts`);
      if (h.stamina < 0 || h.stamina > 1) fail(`${who} flying stamina is ${h.stamina}`);
      if (h.shield < 0 || h.shield > TUNE.team.shieldHearts) fail(`${who} has ${h.shield} shield hearts`);
      if (h.inv < 0 || h.atkCd < 0 || h.spCd < 0 || h.teamCd < 0 || h.respawn < 0) fail(`${who} has a timer below zero`);
      if (h.flying && (h.kind !== 'unicorn' || h.state !== 'alive')) fail(`${who} is flying but should not be able to`);
      if (h.state === 'ghost' && !h.wentOut) fail(`${who} is a ghost but was never marked as having gone out`);
      if (h.warp < warp[i]) fail(`${who}.warp went down`);
      warp[i] = h.warp;
      // Never inside a wall; and only a flyer or a ghost may be over water.
      const tile = w.tileAt(Math.floor(h.x / TILE), Math.floor(h.y / TILE));
      const mode = h.flying || h.state === 'ghost' ? 'fly' : 'ground';
      if (solidTile(tile, mode)) fail(`${who} (${h.state}${h.flying ? ', flying' : ''}) is standing in ${T[tile]} at ${h.x.toFixed(0)},${h.y.toFixed(0)}`);
    });

    // Enemies.
    const ids = new Set<number>();
    for (const e of w.enemies) {
      for (const key of ['x', 'y', 'hp', 't', 'vx', 'vy', 'stun', 'grounded', 'spook'] as const) number(e[key], `${e.kind}.${key}`);
      if (e.hp <= 0) fail(`a beaten ${e.kind} is still on the map`);
      if (e.hp > e.maxHp) fail(`a ${e.kind} has more health than its maximum`);
      if (ids.has(e.id)) fail(`two enemies share the number ${e.id}`);
      ids.add(e.id);
      const room = w.level.rooms[e.room];
      if (!room) fail(`a ${e.kind} belongs to room ${e.room}, which does not exist`);
      const left = room.x0 * TILE, top = room.y0 * TILE;
      if (e.x < left || e.x > left + 15 * TILE || e.y < top || e.y > top + 11 * TILE) fail(`a ${e.kind} left its room`);
    }

    // The level as a whole.
    for (const d of w.hearts) { number(d.x, 'heart.x'); number(d.t, 'heart.t'); if (d.t <= 0) fail('a faded heart is still on the floor'); }
    const bothGhosts = w.heroes.every((h) => h.state === 'ghost');
    if (w.status === 'lost' && !bothGhosts) fail('the level was lost while someone was still alive');
    if (w.status === 'play' && bothGhosts) fail('both are ghosts but the level carries on');
    if (w.status === 'won' && !w.exitOpen) fail('the level was won with the way out shut');
    const p = w.progress();
    if (p.done < 0 || p.done > p.need) fail(`progress is ${p.done} of ${p.need}`);
    for (let i = eventsSeen; i < w.events.length; i++) { number(w.events[i].x, `event ${w.events[i].type}.x`); number(w.events[i].y, `event ${w.events[i].type}.y`); }
    eventsSeen = w.events.length;
  };
}

/**
 * Play for some seconds (or until the level ends), checking after every step
 * that nothing impossible has happened. `each` runs after every step too.
 */
export function play(w: World, seconds: number, inputs: Inputs = idle, each?: (w: World) => void) {
  const check = watch(w);
  for (let i = 0; i < Math.round(seconds * 60) && w.status === 'play'; i++) {
    w.step(dt, inputs(w));
    check();
    each?.(w);
  }
}

/** Everything that matters about a game, squeezed into one line of text, so two games can be compared. */
export function fingerprint(w: World): string {
  const n = (v: number) => v.toFixed(3);
  return [
    w.status, n(w.time), w.gems, w.exitOpen, Array.from(w.tiles).join(''), w.opened.join(), w.arenas.join(),
    w.heroes.map((h) => [n(h.x), n(h.y), h.hp, h.state, h.flying, n(h.stamina)].join(':')).join(';'),
    w.enemies.map((e) => [e.id, e.kind, n(e.x), n(e.y), e.hp, e.state].join(':')).join(';'),
    w.eggs.map((e) => e.taken).join(), w.beacons.map((b) => b.lit).join(),
  ].join('|');
}

// The game rules for one level. Nothing in this file knows about the screen:
// it only moves numbers around. That lets the tests (and later, the host's
// phone in online play) run the game without drawing anything.

import { EnemyKind, G, Level, MoveMode, T, TILE, roomAt, solidTile } from './level';
import { Loadout, UPGRADE_EFFECT, noUpgrades } from './upgrades';
import { tierInfo } from './tiers';

export { T, TILE } from './level';
export type { EnemyKind, MoveMode } from './level';
export type HeroKind = 'trex' | 'unicorn';

/** What a player (or the computer partner) wants to do this moment. */
export interface Input {
  mx: number; // movement, -1..1
  my: number;
  attack: boolean; // held
  special: boolean; // held
  ping: boolean; // held
  /** A little face to show above your animal: 0 for none, otherwise 1 to 4. */
  emote?: number;
  /** The together-only move: Ram for the T-Rex, Shield for the Unicorn. Held. */
  team?: boolean;
}
export const noInput = (): Input => ({ mx: 0, my: 0, attack: false, special: false, ping: false });

// ---- Tuning numbers. Change these to change how the game feels. ----
export const TUNE = {
  trex: {
    hearts: 4, speed: 150, radius: 22,
    chompReach: 96, chompArc: 1.15, chompDamage: 3, chompCooldown: 0.55, chompWindup: 0.09,
    stompRadius: 125, stompDamage: 1, stompCooldown: 3.5, stompWindup: 0.28, stompStun: 1.1,
  },
  unicorn: {
    hearts: 3, speed: 225, radius: 17,
    jabReach: 115, jabWidth: 26, jabDamage: 2, jabCooldown: 0.32,
    flySpeed: 270, flyTime: 2.2, flyRegen: 0.9, flyMinStart: 0.5,
    diveRadius: 62, diveDamage: 2,
  },
  // An animal that loses all its hearts becomes a ghost for `ghostTime` seconds,
  // then comes back beside its partner with full hearts, as long as the partner
  // is still alive. If both are ghosts at once, the level is lost.
  // A ghost cannot fight or be hurt, but it floats over water, weighs down plates,
  // "spooks" enemies (they lose their shell or their height and take extra damage
  // for a while) and can slowly "haunt" the things its animal normally deals with.
  ghostTime: 15,
  ghost: { speed: 190, spookRadius: 115, spookTime: 5, spookCooldown: 1.2, spookBonus: 1, hauntTime: 2.5, hauntReach: 110 },
  // The rescue shrine: the living animal stands on it this long to bring a ghost back early. It can be used again and again.
  shrineTime: 4, shrineRadius: 46,
  hurtInvulnerable: 1.0,
  // A hit that lands while an enemy is winding up cancels its attack and leaves
  // it dazed for `staggerTime`. The same enemy cannot be interrupted again for
  // `staggerRest` seconds, so its next attack has to be stepped away from.
  staggerTime: 0.6, staggerRest: 2.5,
  // Speed while an attack is being swung, as a share of normal speed.
  attackSlow: 0.75,
  // The together-only moves. They only work while both animals are alive and
  // within `range` of each other, and each has its own `cooldown`.
  // Ram: the T-Rex charges `ramSpeed` for `ramTime` seconds and cannot be hurt
  // while it does; enemies in the way take `ramDamage` and are knocked aside.
  // Shield: the Unicorn gets `shieldHearts` blue hearts that soak up hits for `shieldTime` seconds.
  team: { range: 250, cooldown: 12, ramSpeed: 620, ramTime: 0.28, ramDamage: 2, ramKnock: 420, shieldHearts: 2, shieldTime: 8 },
  // Every `heartEvery`th beaten enemy leaves a heart behind for `heartLife` seconds.
  heartEvery: 5, heartFirst: 3, heartLife: 20, heartRadius: 34,
  groundedTime: 3.5, // how long a wasp stays on the floor after the horn hits it
  // Enemy attacks. `windup` is the warning time before the attack lands. A bite
  // hits any animal whose middle is inside the red circle drawn on the floor
  // (`reach` for beetles, `biteRadius` for plants), so the circle never lies.
  beetle: { hp: 10, speed: 68, radius: 20, windup: 0.65, recover: 0.75, reach: 78 },
  plant: { hp: 8, radius: 20, trigger: 112, biteRadius: 100, windup: 0.8, recover: 1.3 },
  wasp: { hp: 5, speed: 120, radius: 14, standOff: 150, windup: 0.7, dashSpeed: 430, dashTime: 0.45, recover: 1.2 },
  boss: {
    hp: 55, speed: 55, radius: 40, shellTime: 6, chipDamage: 1,
    slamTrigger: 120, slamRadius: 140, slamWindup: 0.75,
    chargeWindup: 0.8, chargeSpeed: 380, chargeTime: 0.9, recover: 1.1,
    summonEvery: 15, summonMax: 2,
  },
  // A yeti cub (Snow only). It pads towards an animal, then curls up and rolls in a
  // straight line: `windup` is the warning, `rollSpeed` and `rollTime` the roll. Rolling
  // into a wall leaves it dizzy for `dazed` seconds. Step out of its lane and let it.
  // A magma slug (Volcano only). It creeps closer, then spits a blob of lava at the spot
  // where an animal is standing. The spot is marked while the blob is in the air
  // (`windup` seconds), so step off it. A hit while it is taking aim stops the spit.
  slug: { hp: 8, speed: 34, radius: 20, range: 270, windup: 1.05, blast: 56, recover: 1.5 },
  cub: { hp: 7, speed: 62, radius: 19, trigger: 250, windup: 0.8, rollSpeed: 390, rollTime: 0.85, dazed: 1.8, recover: 0.9 },
  // Relics on the boss level (any animal can pick one up; it powers the animal it belongs to).
  // T-Rex relic: Quake Stomp (wider, and a cracked boss shell stays cracked `shellTime` seconds)
  // and Tail Sweep (Chomp also knocks flying wasps out of the air).
  // Unicorn relic: Rainbow Horn (Jab and the landing dive do `hornBonus` more damage).
  relic: { radius: 36, stompRadius: 165, shellTime: 12, hornBonus: 2 },
  wakeDistance: 190,
  // Snow. On slippery ice a walker only gains or loses speed slowly (`grip` is how
  // much of the difference it makes up each second). `gustEvery` is how often the
  // wind says "no" to a Unicorn that keeps trying to fly in it.
  ice: { grip: 2.4 }, wind: { gustEvery: 0.9 },
  // Volcano. The T-Rex shoves a stone block over by walking into it for this long.
  push: { time: 0.55 },
  // Volcano hazards. Every `period` seconds a fire vent glows for `warn` seconds
  // and then burns for `burn`; every vent in a level goes off together. A rockfall
  // square shows a shadow for `warn` seconds and then the rock lands (`hit` is how
  // long it can hurt); each square keeps its own time.
  vent: { period: 3.6, warn: 0.8, burn: 0.6 }, rocks: { period: 5.5, warn: 1.0, hit: 0.15 },
  plateRadius: 26, eggRadius: 34, exitRadius: 62, beaconRadius: 26,
};

export interface Hero {
  kind: HeroKind;
  x: number; y: number; r: number;
  fx: number; fy: number; // facing, length 1
  hp: number; maxHp: number;
  state: 'alive' | 'ghost'; // ghost = lost all its hearts, back when `respawn` runs out
  respawn: number;
  inv: number; // seconds of invulnerability left
  hurt: number; // flash timer
  atkCd: number; atkAnim: number; pending: number; // pending = time until the attack lands (-1 none)
  spCd: number; spAnim: number; spPending: number;
  flying: boolean; flyFor: number; stamina: number; // stamina 0..1
  vx: number; vy: number; // walking speed right now, in pixels a second (it only lags behind the stick on slippery ice)
  gust: number; // seconds until the wind may push this animal down again
  push: number; // T-Rex: seconds it has been leaning on a stone block so far
  safeX: number; safeY: number; // last spot on solid ground
  moving: boolean;
  wentOut: boolean; // became a ghost at some point this level (costs a star)
  haunt: number; // ghost: seconds spent so far haunting the thing beside it
  warp: number; // counts each time the rules put this animal somewhere (online play watches it)
  teamCd: number; teamHeld: boolean; // together-only move: seconds until ready again, and whether its button was already down
  dash: number; dashX: number; dashY: number; dashHit: number[]; // T-Rex ram: seconds left, direction, enemies already hit
  shield: number; shieldT: number; // Unicorn shield: blue hearts left, and seconds until they fade
  up: Loadout; // the upgrades this animal's player has bought
  emote: number; emoteT: number; // which face is showing above it, and for how many more seconds
}

export interface Enemy {
  id: number;
  kind: EnemyKind;
  room: number;
  x: number; y: number; r: number;
  hp: number; maxHp: number;
  armoured: boolean; cracked: boolean;
  shell: number; // boss: seconds until the cracked shell hardens again
  grounded: number; // wasps: seconds left on the floor
  spook: number; // seconds left of being spooked by a ghost
  stun: number;
  awake: boolean;
  state: 'idle' | 'chase' | 'windup' | 'strike' | 'recover';
  move: 'bite' | 'slam' | 'charge'; // which attack is being wound up
  t: number; // timer for the current state
  dx: number; dy: number; // strike direction (for a magma slug: the spot its blob will land on)
  hitDone: boolean;
  fx: number; // -1 or 1, which way it looks
  hurt: number;
  vx: number; vy: number; // knockback
  summon: number;
  bounty: number; // gems it is worth when beaten
  staggerRest: number; // seconds until a hit can interrupt its wind-up again
  hornTurn: boolean; // Volcano boss: is its armour, this time round, the kind the horn cracks?
}

export type GameEvent =
  | { type: 'chomp' | 'jab' | 'stomp' | 'dive' | 'splash' | 'bridge' | 'ping' | 'win' | 'lose' | 'gate' | 'vine' | 'egg' | 'beacon' | 'exitOpen' | 'arenaLock' | 'arenaClear' | 'shellBack' | 'slam' | 'emote' | 'shrine' | 'gem' | 'stagger' | 'heartDrop' | 'heart' | 'ram' | 'shield' | 'shieldHit' | 'shieldEnd' | 'ice' | 'bonk' | 'gust' | 'block' | 'blob' | 'burn' | 'rock'; x: number; y: number }
  | { type: 'hit' | 'clink' | 'crack' | 'miss' | 'grounded' | 'boulder' | 'enemyDead' | 'windup'; x: number; y: number; kind?: EnemyKind }
  | { type: 'heroHurt' | 'heroBack' | 'heroGhost' | 'spook' | 'relic'; x: number; y: number; hero: number };

const DIRS8 = [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]];

export class World {
  readonly level: Level;
  readonly cols: number;
  readonly rows: number;
  tiles: Uint8Array;
  opened: boolean[];
  crystals: { x: number; y: number; lock: number; active: boolean }[];
  plates: { x: number; y: number; heavy: boolean; lock: number; down: boolean }[];
  eggs: { x: number; y: number; taken: boolean }[];
  beacons: { x: number; y: number; kind: 'stomp' | 'jab'; lit: boolean }[];
  arenas: ('idle' | 'locked' | 'done')[];
  seen: boolean[]; // rooms a hero has been in, for the map
  exitOpen = false;
  /** The rescue shrine: how long someone has stood on it while their partner is a ghost. */
  shrineT = 0;
  /** Gems collected so far this level. Both players get them if the level is won. */
  gems = 0;
  /** Hearts lying on the floor, waiting to be picked up. `t` is the seconds left before each fades. */
  hearts: { x: number; y: number; t: number }[] = [];
  /** The boss level's relics, and whether each has been picked up. */
  relics: { x: number; y: number; kind: HeroKind; taken: boolean }[];
  private beaten = 0;
  /** Doorway squares each fight room has shut, so exactly those are reopened afterwards. */
  private arenaGates = new Map<number, number[]>();
  heroes: Hero[] = [];
  enemies: Enemy[] = [];
  events: GameEvent[] = [];
  time = 0;
  status: 'play' | 'won' | 'lost' = 'play';
  pingT = 0; // seconds the "come here" call stays active
  pingBy = 0;
  private nextId = 1;
  private lastDt = 0;
  private navCache = new Map<string, Int16Array>();
  private navAge = 0;

  /** `loadouts` are the upgrades of the T-Rex's player and the Unicorn's player, in that order. */
  constructor(level: Level, loadouts: Loadout[] = []) {
    this.level = level;
    this.cols = level.w; this.rows = level.h;
    this.tiles = level.tiles.slice();
    this.opened = level.locks.map(() => false);
    this.crystals = level.crystals.map((c) => ({ ...c, active: false }));
    this.plates = level.plates.map((p) => ({ ...p, down: false }));
    this.eggs = level.eggs.map((e) => ({ ...e, taken: false }));
    this.beacons = level.beacons.map((b) => ({ ...b, lit: false }));
    this.relics = (level.relics ?? []).map((r) => ({ ...r, taken: false }));
    this.arenas = level.rooms.map(() => 'idle');
    this.seen = level.rooms.map(() => false);
    for (const s of level.spawns) this.spawn(s.kind, s.x, s.y, s.room);
    this.heroes = [
      this.makeHero('trex', level.start[0].x, level.start[0].y, loadouts[0] ?? noUpgrades()),
      this.makeHero('unicorn', level.start[1].x, level.start[1].y, loadouts[1] ?? noUpgrades()),
    ];
  }

  private makeHero(kind: HeroKind, x: number, y: number, up: Loadout): Hero {
    const k = TUNE[kind];
    const hearts = k.hearts + up.hearts;
    return {
      kind, x, y, r: k.radius, fx: 1, fy: 0, hp: hearts, maxHp: hearts, up,
      teamCd: 0, teamHeld: false, dash: 0, dashX: 0, dashY: 0, dashHit: [], shield: 0, shieldT: 0,
      state: 'alive', respawn: 0, inv: 0, hurt: 0, atkCd: 0, atkAnim: 0, pending: -1,
      spCd: 0, spAnim: 0, spPending: -1, flying: false, flyFor: 0, stamina: 1, vx: 0, vy: 0, gust: 0, push: 0,
      safeX: x, safeY: y, moving: false, wentOut: false, haunt: 0, warp: 0, emote: 0, emoteT: 0,
    };
  }

  spawn(kind: EnemyKind, x: number, y: number, room: number): Enemy {
    const k = TUNE[kind];
    const hp = Math.round(k.hp * (kind === 'boss' ? tierInfo(this.level.tier).boss : 1));
    const e: Enemy = {
      id: this.nextId++, kind, room, x, y, r: k.radius, hp, maxHp: hp,
      armoured: kind === 'beetle' || kind === 'boss', cracked: false, shell: 0, grounded: 0, spook: 0, stun: 0, awake: false,
      state: 'idle', move: 'bite', t: 0, dx: 0, dy: 0, hitDone: false, fx: -1, hurt: 0, vx: 0, vy: 0, summon: TUNE.boss.summonEvery * 0.5, bounty: kind === 'boss' ? 10 : 1, staggerRest: 0, hornTurn: false,
    };
    this.enemies.push(e);
    return e;
  }

  // ---------- The map ----------

  tileAt(tx: number, ty: number): T {
    if (tx < 0 || ty < 0 || tx >= this.cols || ty >= this.rows) return T.Wall;
    return this.tiles[ty * this.cols + tx];
  }

  /** What is underfoot at this spot: plain ground, ice, wind, a fire vent or a rockfall (see G). */
  groundAt(x: number, y: number): G {
    const tx = Math.floor(x / TILE), ty = Math.floor(y / TILE);
    if (tx < 0 || ty < 0 || tx >= this.cols || ty >= this.rows) return G.Plain;
    return this.level.ground[ty * this.cols + tx];
  }

  /**
   * What a Volcano hazard square is doing right now: 'quiet', 'warn' (glowing, or
   * a shadow growing) or 'hit' (fire, or the rock landing). `t` runs from 0 to 1
   * through that part, for drawing. `left` is how many seconds until it next hits
   * (0 while it is hitting). It is worked out from the level clock alone, so both
   * phones agree without sending anything extra.
   */
  hazardAt(tx: number, ty: number): { kind: G; phase: 'quiet' | 'warn' | 'hit'; t: number; left: number } {
    const kind = tx < 0 || ty < 0 || tx >= this.cols || ty >= this.rows ? G.Plain : this.level.ground[ty * this.cols + tx];
    if (kind !== G.Vent && kind !== G.Rocks) return { kind, phase: 'quiet', t: 0, left: Infinity };
    const k = kind === G.Vent ? TUNE.vent : TUNE.rocks;
    const hit = kind === G.Vent ? TUNE.vent.burn : TUNE.rocks.hit;
    // Vents all share one clock. Each rock square starts at its own point in the cycle.
    // (The sum below just scrambles the square's number into a fraction between 0 and 1.)
    let n = Math.imul(ty * this.cols + tx + 1, 374761393);
    n = Math.imul(n ^ (n >>> 13), 1274126177);
    const shift = kind === G.Vent ? 0 : ((n ^ (n >>> 16)) >>> 0) / 4294967296 * k.period;
    const at = (this.time + shift) % k.period;
    const quiet = k.period - k.warn - hit;
    if (at < quiet) return { kind, phase: 'quiet', t: at / quiet, left: quiet + k.warn - at };
    if (at < quiet + k.warn) return { kind, phase: 'warn', t: (at - quiet) / k.warn, left: quiet + k.warn - at };
    return { kind, phase: 'hit', t: (at - quiet - k.warn) / hit, left: 0 };
  }

  /**
   * Would an animal standing at this spot be hurt by a vent or a rock now, or
   * within `soon` seconds? A flyer is above the fire but not above the rocks.
   */
  hazardSoon(x: number, y: number, flying: boolean, soon: number): boolean {
    const z = this.hazardAt(Math.floor(x / TILE), Math.floor(y / TILE));
    if (z.kind === G.Vent) return !flying && z.left <= soon;
    return z.kind === G.Rocks && z.left <= soon;
  }

  /** Volcano: fire from a vent burns walkers, and a landing rock hurts anyone under it. */
  private updateHazards() {
    for (const h of this.heroes) {
      if (h.state !== 'alive' || h.inv > 0 || !this.hazardSoon(h.x, h.y, h.flying, 0)) continue;
      const tx = Math.floor(h.x / TILE), ty = Math.floor(h.y / TILE);
      this.events.push({ type: this.level.ground[ty * this.cols + tx] === G.Vent ? 'burn' : 'rock', x: h.x, y: h.y });
      this.hurtHero(h, 1, (tx + 0.5) * TILE, (ty + 0.5) * TILE);
    }
  }

  /**
   * Walk an animal. Normally it goes exactly where the stick points. On slippery
   * ice its speed only drifts toward what the stick asks, so it keeps sliding
   * after you let go and is slow to turn. Bumping into something stops the slide.
   */
  private walk(h: Hero, wantX: number, wantY: number, dt: number) {
    if (this.groundAt(h.x, h.y) === G.Slick) {
      const t = Math.min(1, TUNE.ice.grip * dt);
      h.vx += (wantX - h.vx) * t; h.vy += (wantY - h.vy) * t;
    } else { h.vx = wantX; h.vy = wantY; }
    const x0 = h.x, y0 = h.y;
    this.move(h, h.vx * dt, h.vy * dt, 'ground');
    if (dt > 0) { h.vx = (h.x - x0) / dt; h.vy = (h.y - y0) / dt; }
  }

  /** Is this square blocked for someone walking (ground) or flying (fly)? */
  solid(tx: number, ty: number, mode: MoveMode): boolean { return solidTile(this.tileAt(tx, ty), mode); }

  roomOf(p: { x: number; y: number }): number { return roomAt(this.level, p.x, p.y); }

  /** Centres of all squares of one kind (boulders, vines...). */
  squares(kind: T): { x: number; y: number; i: number }[] {
    const out = [];
    for (let i = 0; i < this.tiles.length; i++) {
      if (this.tiles[i] === kind) out.push({ x: ((i % this.cols) + 0.5) * TILE, y: (Math.floor(i / this.cols) + 0.5) * TILE, i });
    }
    return out;
  }

  /** Is this spot free of walls (and, for a walker, water)? */
  canFit(x: number, y: number, r: number, mode: MoveMode): boolean { return !this.blocked(x, y, r, mode); }

  /** Could a walker of this size stand here? */
  canStand(x: number, y: number, r: number): boolean { return !this.blocked(x, y, r, 'ground'); }

  /**
   * Where a flyer of this size would end up if it landed here, or null if it would fall in.
   * The middle of the body has to be over ground; the rest is nudged onto it.
   */
  footing(x: number, y: number, r: number): { x: number; y: number } | null {
    if (!this.blocked(x, y, r, 'ground')) return { x, y };
    if (this.blocked(x, y, r * 0.35, 'ground')) return null;
    for (let d = 4; d <= r + 4; d += 4) {
      for (let a = 0; a < 8; a++) {
        const nx = x + Math.cos((a * Math.PI) / 4) * d, ny = y + Math.sin((a * Math.PI) / 4) * d;
        if (!this.blocked(nx, ny, r, 'ground')) return { x: nx, y: ny };
      }
    }
    return null;
  }

  private blocked(x: number, y: number, r: number, mode: MoveMode): boolean {
    const x0 = Math.floor((x - r) / TILE), x1 = Math.floor((x + r) / TILE);
    const y0 = Math.floor((y - r) / TILE), y1 = Math.floor((y + r) / TILE);
    for (let ty = y0; ty <= y1; ty++) {
      for (let tx = x0; tx <= x1; tx++) {
        if (!this.solid(tx, ty, mode)) continue;
        const nx = Math.max(tx * TILE, Math.min(x, (tx + 1) * TILE));
        const ny = Math.max(ty * TILE, Math.min(y, (ty + 1) * TILE));
        if ((x - nx) ** 2 + (y - ny) ** 2 < r * r) return true;
      }
    }
    return false;
  }

  /** Move a round body, sliding along anything it cannot pass. */
  move(e: { x: number; y: number; r: number }, dx: number, dy: number, mode: MoveMode) {
    let stuckX = false, stuckY = false;
    if (dx) { if (!this.blocked(e.x + dx, e.y, e.r, mode)) e.x += dx; else stuckX = true; }
    if (dy) { if (!this.blocked(e.x, e.y + dy, e.r, mode)) e.y += dy; else stuckY = true; }
    // Clipping the corner of a doorway while heading straight at it: slip sideways round the corner.
    if (stuckX && Math.abs(dy) < Math.abs(dx) * 0.5) this.slip(e, dx, 0, mode);
    else if (stuckY && Math.abs(dx) < Math.abs(dy) * 0.5) this.slip(e, 0, dy, mode);
  }

  private slip(e: { x: number; y: number; r: number }, dx: number, dy: number, mode: MoveMode) {
    const step = Math.abs(dx || dy);
    for (let k = 4; k <= e.r + 4; k += 4) {
      for (const s of [1, -1]) {
        const ox = dy ? s * k : 0, oy = dx ? s * k : 0;
        if (this.blocked(e.x + ox + dx, e.y + oy + dy, e.r, mode)) continue;
        const nx = e.x + (dy ? s * step : 0), ny = e.y + (dx ? s * step : 0);
        if (!this.blocked(nx, ny, e.r, mode)) { e.x = nx; e.y = ny; }
        return;
      }
    }
  }

  /** Can you go in a straight line between two points? */
  clearLine(x0: number, y0: number, x1: number, y1: number, mode: MoveMode): boolean {
    const d = Math.hypot(x1 - x0, y1 - y0);
    const n = Math.ceil(d / 12);
    for (let i = 0; i <= n; i++) {
      const t = n ? i / n : 0;
      if (this.blocked(x0 + (x1 - x0) * t, y0 + (y1 - y0) * t, 14, mode)) return false;
    }
    return true;
  }

  /**
   * A "how many steps to get there" number for every square, counting out
   * from a target square. Walkers follow the numbers downhill to find a route.
   */
  flow(tx: number, ty: number, mode: MoveMode): Int16Array {
    const key = `${tx},${ty},${mode}`;
    let f = this.navCache.get(key);
    if (f) return f;
    const C = this.cols;
    f = new Int16Array(C * this.rows).fill(-1);
    if (tx < 0 || ty < 0 || tx >= C || ty >= this.rows) return f;
    const q = [ty * C + tx];
    f[q[0]] = 0;
    for (let h = 0; h < q.length; h++) {
      const i = q[h], cx = i % C, cy = (i / C) | 0;
      for (const [ox, oy] of DIRS8) {
        const nx = cx + ox, ny = cy + oy, ni = ny * C + nx;
        if (this.solid(nx, ny, mode) || f[ni] >= 0) continue;
        if (ox && oy && (this.solid(cx + ox, cy, mode) || this.solid(cx, cy + oy, mode))) continue; // no cutting corners
        f[ni] = f[i] + 1;
        q.push(ni);
      }
    }
    if (this.navCache.size > 300) this.navCache.clear();
    this.navCache.set(key, f);
    return f;
  }

  /** Steps from a point to a target square, or -1 if there is no way. */
  stepsTo(x: number, y: number, tx: number, ty: number, mode: MoveMode): number {
    const cx = Math.floor(x / TILE), cy = Math.floor(y / TILE);
    if (cx < 0 || cy < 0 || cx >= this.cols || cy >= this.rows) return -1;
    return this.flow(tx, ty, mode)[cy * this.cols + cx];
  }

  /** Which way to head to reach a point. Returns null if there is no route. */
  steer(x: number, y: number, gx: number, gy: number, mode: MoveMode): { x: number; y: number } | null {
    if (Math.hypot(gx - x, gy - y) < 400 && this.clearLine(x, y, gx, gy, mode)) return norm(gx - x, gy - y);
    const C = this.cols;
    const f = this.flow(Math.floor(gx / TILE), Math.floor(gy / TILE), mode);
    const cx = Math.floor(x / TILE), cy = Math.floor(y / TILE);
    const here = f[cy * C + cx];
    if (here < 0) return null;
    let best = here, bx = cx, by = cy;
    for (const [ox, oy] of DIRS8) {
      const nx = cx + ox, ny = cy + oy;
      const v = f[ny * C + nx];
      if (v < 0 || v >= best) continue;
      if (ox && oy && (this.solid(cx + ox, cy, mode) || this.solid(cx, cy + oy, mode))) continue;
      best = v; bx = nx; by = ny;
    }
    return norm((bx + 0.5) * TILE - x, (by + 0.5) * TILE - y);
  }

  /** Counts every change to the map, so online play knows when to send it again. */
  mapV = 0;
  mapChanged() { this.navCache.clear(); this.mapV++; }

  /** Open a lock for good: its boulders, vines, gate or bridge squares become passable. */
  private openLock(id: number) {
    if (id < 0 || this.opened[id]) return;
    this.opened[id] = true;
    // A doorway of a fight room that is shut right now stays shut until the fight is over.
    const held = new Set<number>();
    for (const r of this.level.rooms) if (this.arenas[r.id] === 'locked') r.doors.forEach((i) => held.add(i));
    for (let i = 0; i < this.tiles.length; i++) {
      if (this.level.tag[i] !== id || held.has(i)) continue;
      this.tiles[i] = this.tiles[i] === T.Bridge ? T.Planks : T.Floor;
    }
    this.mapChanged();
  }

  // ---------- What the level asks for ----------

  /** e.g. { done: 2, need: 4 } eggs. For "clear" it counts enemies. */
  progress(): { done: number; need: number } {
    const o = this.level.objective;
    if (o === 'eggs') return { done: this.eggs.filter((e) => e.taken).length, need: this.eggs.length };
    if (o === 'beacons') return { done: this.beacons.filter((b) => b.lit).length, need: this.beacons.length };
    if (o === 'boss') return { done: this.enemies.some((e) => e.kind === 'boss') ? 0 : 1, need: 1 };
    const total = this.level.spawns.length;
    return { done: total - Math.min(total, this.enemies.length), need: total };
  }

  // ---------- One tick of the game ----------

  step(dt: number, inputs: Input[]) {
    if (this.status !== 'play') return;
    dt = Math.min(dt, 1 / 30);
    this.time += dt;
    this.lastDt = dt;
    this.navAge += dt;
    if (this.navAge > 5) { this.navCache.clear(); this.navAge = 0; }
    if (this.pingT > 0) this.pingT -= dt;

    this.heroes.forEach((h, i) => this.updateHero(h, i, inputs[i] ?? noInput(), dt));
    for (const e of this.enemies.slice()) this.updateEnemy(e, dt);
    if (this.level.biome === 'volcano') this.updateHazards();
    this.separate();
    this.enemies = this.enemies.filter((e) => e.hp > 0);
    this.updateRooms();
    this.updateObjects();

    if (this.heroes.every((h) => h.state === 'ghost')) {
      this.status = 'lost';
      this.events.push({ type: 'lose', x: 0, y: 0 });
    }
  }

  /** Fight rooms shut their doors once everyone is inside, and open when the room is clear. */
  private updateRooms() {
    const alive = this.heroes.filter((h) => h.state === 'alive');
    for (const h of alive) { const r = this.roomOf(h); if (r >= 0) this.seen[r] = true; }
    for (const room of this.level.rooms) {
      if (!room.arena || this.arenas[room.id] === 'done') continue;
      const left = this.enemies.filter((e) => e.room === room.id);
      if (this.arenas[room.id] === 'idle') {
        if (!left.length) { this.arenas[room.id] = 'done'; continue; }
        const inside = (h: Hero) => {
          const px = h.x / TILE - room.x0, py = h.y / TILE - room.y0;
          return px > 0.6 && py > 0.6 && px < 14.4 && py < 10.4;
        };
        if (!alive.length || !alive.every(inside)) continue;
        this.arenas[room.id] = 'locked';
        const shut: number[] = [];
        for (const i of room.doors) if (this.tiles[i] === T.Floor) { this.tiles[i] = T.Gate; shut.push(i); }
        this.arenaGates.set(room.id, shut);
        for (const e of left) e.awake = true;
        // A ghost left outside could not get past the shut doors, so it is pulled in beside its partner.
        for (const h of this.heroes) {
          if (h.state === 'ghost' && !inside(h)) { h.x = alive[0].x; h.y = alive[0].y; h.haunt = 0; h.warp++; }
        }
        this.mapChanged();
        this.events.push({ type: 'arenaLock', x: (room.x0 + 7.5) * TILE, y: (room.y0 + 5.5) * TILE });
      } else if (!left.length) {
        this.arenas[room.id] = 'done';
        // Reopen the gates this room shut (not a plate gate that is still waiting for its plates),
        // and anything whose lock was opened while the fight was on.
        for (const i of this.arenaGates.get(room.id) ?? []) this.tiles[i] = T.Floor;
        for (const i of room.doors) {
          const tag = this.level.tag[i];
          if (tag >= 0 && this.opened[tag] && this.tiles[i] !== T.Planks) this.tiles[i] = this.tiles[i] === T.Bridge ? T.Planks : T.Floor;
        }
        this.mapChanged();
        this.events.push({ type: 'arenaClear', x: (room.x0 + 7.5) * TILE, y: (room.y0 + 5.5) * TILE });
      }
    }
  }

  private updateObjects() {
    const alive = this.heroes.filter((h) => h.state === 'alive');
    // Pressure plates: the heavy one needs the T-Rex's weight, the small one any animal standing on it.
    for (const p of this.plates) {
      p.down = this.heroes.some((h) => (h.state === 'ghost' || (h.state === 'alive' && !h.flying)) && (!p.heavy || h.kind === 'trex') && Math.hypot(h.x - p.x, h.y - p.y) < TUNE.plateRadius);
    }
    this.updateShrine(alive);
    this.level.locks.forEach((l) => {
      if (l.type !== 'plates' || this.opened[l.id]) return;
      const mine = this.plates.filter((p) => p.lock === l.id);
      if (!mine.every((p) => p.down)) return;
      this.openLock(l.id);
      this.events.push({ type: 'gate', x: mine[0].x, y: mine[0].y });
    });
    for (const e of this.eggs) {
      if (e.taken || !alive.some((h) => Math.hypot(h.x - e.x, h.y - e.y) < TUNE.eggRadius)) continue;
      e.taken = true;
      this.events.push({ type: 'egg', x: e.x, y: e.y });
    }
    // Relics: any animal (flying, or even a ghost) that touches one picks it up for the animal it belongs to.
    for (const r of this.relics) {
      if (r.taken || !this.heroes.some((h) => Math.hypot(h.x - r.x, h.y - r.y) < TUNE.relic.radius)) continue;
      r.taken = true;
      this.events.push({ type: 'relic', x: r.x, y: r.y, hero: r.kind === 'trex' ? 0 : 1 });
    }
    // Hearts on the floor: a hurt animal that walks over one gets a heart back.
    for (const drop of this.hearts) {
      drop.t -= this.lastDt;
      const taker = alive.find((h) => h.hp < h.maxHp && !h.flying && Math.hypot(h.x - drop.x, h.y - drop.y) < TUNE.heartRadius);
      if (!taker) continue;
      taker.hp++;
      drop.t = 0;
      this.events.push({ type: 'heart', x: drop.x, y: drop.y });
    }
    if (this.hearts.some((d) => d.t <= 0)) this.hearts = this.hearts.filter((d) => d.t > 0);
    const p = this.progress();
    if (!this.exitOpen && p.done >= p.need) {
      this.exitOpen = true;
      this.events.push({ type: 'exitOpen', x: this.level.exit.x, y: this.level.exit.y });
    }
    // The level ends when the exit is open and everyone still standing is on it.
    if (this.exitOpen && alive.length && alive.every((h) => !h.flying && Math.hypot(h.x - this.level.exit.x, h.y - this.level.exit.y) < TUNE.exitRadius)) {
      this.status = 'won';
      this.events.push({ type: 'win', x: this.level.exit.x, y: this.level.exit.y });
    }
  }

  /** The rescue shrine: a living animal standing on it brings its ghost partner back early. */
  private updateShrine(alive: Hero[]) {
    const s = this.level.shrine;
    const ghost = this.heroes.find((h) => h.state === 'ghost');
    const on = !!ghost && alive.some((h) => !h.flying && Math.hypot(h.x - s.x, h.y - s.y) < TUNE.shrineRadius);
    this.shrineT = on ? this.shrineT + this.lastDt : Math.max(0, this.shrineT - this.lastDt * 2);
    if (!on || !ghost || this.shrineT < TUNE.shrineTime) return;
    this.shrineT = 0;
    this.events.push({ type: 'shrine', x: s.x, y: s.y });
    this.bringBack(ghost, s.x, s.y, 52);
  }

  // ---------- Heroes ----------

  /** Are the two animals close enough (and both alive) for the together-only moves? */
  together(): boolean {
    const [a, b] = this.heroes;
    return a.state === 'alive' && b.state === 'alive' && Math.hypot(a.x - b.x, a.y - b.y) < TUNE.team.range;
  }

  /** The together-only button: a fresh press starts the Ram or the Shield if the partner is close and the move is ready. */
  private teamMove(h: Hero, inp: Input) {
    const pressed = !!inp.team && !h.teamHeld;
    h.teamHeld = !!inp.team;
    if (!pressed || h.teamCd > 0 || !this.together()) return;
    const k = TUNE.team;
    if (h.kind === 'trex') {
      if (h.spPending >= 0) return; // not in the middle of a stomp
      const m = Math.hypot(inp.mx, inp.my);
      h.dashX = m > 0.15 ? inp.mx / m : h.fx; h.dashY = m > 0.15 ? inp.my / m : h.fy;
      h.dash = k.ramTime; h.dashHit = []; h.pending = -1;
      h.inv = Math.max(h.inv, k.ramTime + 0.15);
      this.events.push({ type: 'ram', x: h.x, y: h.y });
    } else {
      h.shield = k.shieldHearts; h.shieldT = k.shieldTime;
      this.events.push({ type: 'shield', x: h.x, y: h.y });
    }
    h.teamCd = k.cooldown;
  }

  /** The T-Rex mid-ram: it only charges, bowling over whatever it touches. */
  private updateRam(h: Hero, dt: number) {
    const k = TUNE.team;
    h.dash -= dt;
    h.fx = h.dashX; h.fy = h.dashY; h.moving = true;
    this.move(h, h.dashX * k.ramSpeed * dt, h.dashY * k.ramSpeed * dt, 'ground');
    h.safeX = h.x; h.safeY = h.y;
    for (const e of this.enemies) {
      if (h.dashHit.includes(e.id) || this.isAirborne(e) || Math.hypot(e.x - h.x, e.y - h.y) > h.r + e.r + 14) continue;
      h.dashHit.push(e.id);
      // Knock it sideways out of the way, to whichever side it is already on.
      const side = (e.x - h.x) * -h.dashY + (e.y - h.y) * h.dashX >= 0 ? 1 : -1;
      const n = norm(h.dashX * 0.6 - h.dashY * side, h.dashY * 0.6 + h.dashX * side);
      this.damage(e, e.kind === 'boss' && this.shelled(e) ? TUNE.boss.chipDamage : k.ramDamage, n.x, n.y, k.ramKnock);
    }
  }

  /** Has this animal's relic been picked up? */
  powered(h: Hero): boolean { return this.relics.some((r) => r.taken && r.kind === h.kind); }
  /** How far this T-Rex's Stomp reaches (wider with its relic). */
  stompRadius(h: Hero): number { return this.powered(h) ? TUNE.relic.stompRadius : TUNE.trex.stompRadius; }

  /** Seconds between Stomps for this T-Rex, after its upgrades. */
  stompCooldown(h: Hero): number { return TUNE.trex.stompCooldown - UPGRADE_EFFECT.stompCooldown * h.up.special; }
  /** Seconds this Unicorn can stay in the air on a full bar, after its upgrades. */
  flyTime(h: Hero): number { return TUNE.unicorn.flyTime + UPGRADE_EFFECT.flyTime * h.up.special; }

  private updateHero(h: Hero, idx: number, inp: Input, dt: number) {
    h.inv = Math.max(0, h.inv - dt);
    h.hurt = Math.max(0, h.hurt - dt);
    h.atkCd = Math.max(0, h.atkCd - dt);
    h.spCd = Math.max(0, h.spCd - dt);
    h.atkAnim = Math.max(0, h.atkAnim - dt);
    h.spAnim = Math.max(0, h.spAnim - dt);

    // A ghost counts down to coming back. It only comes back if its partner is
    // still alive to come back to (if not, the level is already lost).
    if (h.state === 'ghost') {
      h.respawn = Math.max(0, h.respawn - dt);
      const mate = this.heroes[1 - idx];
      if (h.respawn <= 0 && mate.state === 'alive') { this.bringBack(h, mate.safeX, mate.safeY, 50); return; }
    }

    h.emoteT = Math.max(0, h.emoteT - dt);
    if (inp.emote && (h.emoteT < 1.5 || h.emote !== inp.emote)) {
      if (h.emoteT <= 0 || h.emote !== inp.emote) this.events.push({ type: 'emote', x: h.x, y: h.y });
      h.emote = inp.emote; h.emoteT = 2.5;
    }
    if (inp.ping && this.pingT <= 0) {
      this.pingT = 3;
      this.pingBy = idx;
      this.events.push({ type: 'ping', x: h.x, y: h.y });
    }

    const mag = Math.hypot(inp.mx, inp.my);
    let mx = 0, my = 0;
    if (mag > 0.15) {
      const m = Math.min(1, mag);
      mx = (inp.mx / mag) * m; my = (inp.my / mag) * m;
      h.fx = inp.mx / mag; h.fy = inp.my / mag;
    }
    h.moving = mag > 0.15;

    h.teamCd = Math.max(0, h.teamCd - dt);
    if (h.shield > 0 && (h.shieldT -= dt) <= 0) { h.shield = 0; this.events.push({ type: 'shieldEnd', x: h.x, y: h.y }); }
    if (h.state === 'alive') this.teamMove(h, inp); else h.teamHeld = !!inp.team;
    if (h.state === 'alive' && h.dash > 0) { this.updateRam(h, dt); return; }

    if (h.state === 'ghost') this.updateGhost(h, inp, mx, my, dt);
    else if (h.kind === 'trex') this.updateTrex(h, inp, mx, my, dt);
    else this.updateUnicorn(h, inp, mx, my, dt);
  }

  /** Everything a ghost of this animal could haunt from where it is floating. */
  hauntTargets(h: Hero): { x: number; y: number }[] {
    const reach = TUNE.ghost.hauntReach;
    const near = (p: { x: number; y: number }) => Math.hypot(p.x - h.x, p.y - h.y) < reach;
    if (h.kind === 'trex') {
      return [...this.squares(T.Boulder), ...this.squares(T.Vine), ...this.squares(T.Block), ...this.beacons.filter((b) => !b.lit && b.kind === 'stomp')].filter(near);
    }
    return [...this.squares(T.Ice), ...this.crystals.filter((c) => !c.active), ...this.beacons.filter((b) => !b.lit && b.kind === 'jab')].filter(near);
  }

  /**
   * A ghost floats (over water too, but not through walls), cannot be hurt and
   * cannot hurt. Its attack button spooks nearby enemies; holding its special
   * button beside something its animal normally deals with slowly does that job.
   */
  private updateGhost(h: Hero, inp: Input, mx: number, my: number, dt: number) {
    const k = TUNE.ghost;
    h.flying = false; h.pending = -1; h.spPending = -1;

    if (inp.attack && h.atkCd <= 0) {
      h.atkCd = k.spookCooldown; h.atkAnim = 0.3;
      this.events.push({ type: 'spook', x: h.x, y: h.y, hero: this.heroes.indexOf(h) });
      for (const e of this.enemies) {
        if (Math.hypot(e.x - h.x, e.y - h.y) > k.spookRadius + e.r) continue;
        e.spook = k.spookTime;
        e.awake = true;
      }
    }

    const targets = inp.special ? this.hauntTargets(h) : [];
    if (!targets.length) {
      h.haunt = 0;
      this.move(h, mx * k.speed * dt, my * k.speed * dt, 'fly');
      return;
    }
    // Haunting: stay put until it is done.
    h.haunt += dt;
    if (h.haunt < k.hauntTime) return;
    h.haunt = 0;
    let mapTouched = false;
    for (const t of targets) {
      const i = Math.floor(t.y / TILE) * this.cols + Math.floor(t.x / TILE);
      if (this.tiles[i] === T.Boulder || this.tiles[i] === T.Vine || this.tiles[i] === T.Ice || this.tiles[i] === T.Block) {
        this.events.push({ type: this.tiles[i] === T.Boulder ? 'boulder' : this.tiles[i] === T.Vine ? 'vine' : this.tiles[i] === T.Block ? 'block' : 'ice', x: t.x, y: t.y });
        this.tiles[i] = T.Floor; mapTouched = true;
        this.lockMaybeOpen(this.level.tag[i]);
        continue;
      }
      const crystal = this.crystals.find((c) => c === t);
      if (crystal) {
        crystal.active = true;
        this.openLock(crystal.lock);
        this.events.push({ type: 'bridge', x: t.x, y: t.y });
        continue;
      }
      const beacon = this.beacons.find((b) => b === t);
      if (beacon) { beacon.lit = true; this.events.push({ type: 'beacon', x: t.x, y: t.y }); }
    }
    if (mapTouched) this.mapChanged();
  }

  private updateTrex(h: Hero, inp: Input, mx: number, my: number, dt: number) {
    const k = TUNE.trex;
    let speed = k.speed;
    if (h.spPending >= 0) speed = 0; // rooted while winding up a stomp
    else if (h.atkAnim > 0) speed *= TUNE.attackSlow;

    if (inp.special && h.spCd <= 0 && h.spPending < 0 && h.pending < 0) {
      h.spCd = this.stompCooldown(h); h.spAnim = k.stompWindup + 0.25; h.spPending = k.stompWindup;
    } else if (inp.attack && h.atkCd <= 0 && h.spPending < 0) {
      if (!this.aimAssist(h, k.chompReach * 1.35, (e) => !this.isAirborne(e) || this.powered(h))) this.faceNearest(h, this.squares(T.Vine), k.chompReach + 30);
      h.atkCd = k.chompCooldown; h.atkAnim = 0.24; h.pending = k.chompWindup;
    }

    this.walk(h, mx * speed, my * speed, dt);
    h.safeX = h.x; h.safeY = h.y;

    // Volcano: keep walking into a stone block and it goes over. Only the T-Rex is strong enough.
    const block = speed > 0 && (mx || my) ? this.blockAhead(h, mx, my) : -1;
    if (block < 0) h.push = 0;
    else if ((h.push += dt) >= TUNE.push.time) {
      h.push = 0;
      this.tiles[block] = T.Floor;
      this.events.push({ type: 'block', x: ((block % this.cols) + 0.5) * TILE, y: (Math.floor(block / this.cols) + 0.5) * TILE });
      this.lockMaybeOpen(this.level.tag[block]);
      this.mapChanged();
    }

    if (h.pending >= 0 && (h.pending -= dt) < 0) {
      h.pending = -1;
      this.events.push({ type: 'chomp', x: h.x + h.fx * 40, y: h.y + h.fy * 40 });
      const inBite = (x: number, y: number, r: number) => {
        const dx = x - h.x, dy = y - h.y, d = Math.hypot(dx, dy);
        return d <= k.chompReach + r && (d < 1 || Math.acos(clamp((dx * h.fx + dy * h.fy) / d, -1, 1)) <= k.chompArc);
      };
      for (const e of this.enemies) {
        if (!inBite(e.x, e.y, e.r)) continue;
        if (this.isAirborne(e)) {
          // Tail Sweep (the T-Rex's relic): swat the wasp out of the air instead of missing it.
          if (!this.powered(h)) { this.events.push({ type: 'miss', x: e.x, y: e.y - 30 }); continue; }
          this.ground(e);
        }
        // The boss's shell shrugs off most of a bite until it has been cracked.
        const dmg = e.kind === 'boss' && this.shelled(e) ? TUNE.boss.chipDamage : k.chompDamage + UPGRADE_EFFECT.damage * h.up.attack;
        if (e.kind === 'boss' && this.shelled(e)) this.events.push({ type: 'clink', x: e.x, y: e.y - 40 });
        this.damage(e, dmg, h.fx, h.fy, 200);
      }
      // Chewing through vines.
      let chewed = false;
      for (const v of this.squares(T.Vine)) {
        if (!inBite(v.x, v.y, TILE * 0.45)) continue;
        this.tiles[v.i] = T.Floor; chewed = true;
        this.events.push({ type: 'vine', x: v.x, y: v.y });
        this.lockMaybeOpen(this.level.tag[v.i]);
      }
      if (chewed) this.mapChanged();
    }

    if (h.spPending >= 0 && (h.spPending -= dt) < 0) {
      h.spPending = -1;
      const stompR = this.stompRadius(h);
      this.events.push({ type: 'stomp', x: h.x, y: h.y });
      for (const e of this.enemies) {
        const dx = e.x - h.x, dy = e.y - h.y, d = Math.hypot(dx, dy);
        if (d > stompR + e.r || this.isAirborne(e)) continue;
        if (e.armoured && !e.cracked && !this.hornCracks(e)) {
          e.cracked = true; e.shell = this.powered(h) ? TUNE.relic.shellTime : TUNE.boss.shellTime;
          this.events.push({ type: 'crack', x: e.x, y: e.y });
        }
        e.stun = Math.max(e.stun, e.kind === 'boss' ? 0.5 : k.stompStun);
        const n = norm(dx, dy);
        this.damage(e, k.stompDamage, n.x, n.y, 260);
      }
      let broke = false;
      for (const b of this.squares(T.Boulder)) {
        if (Math.hypot(b.x - h.x, b.y - h.y) > stompR + TILE * 0.4) continue;
        this.tiles[b.i] = T.Floor; broke = true;
        this.events.push({ type: 'boulder', x: b.x, y: b.y });
        this.lockMaybeOpen(this.level.tag[b.i]);
      }
      if (broke) this.mapChanged();
      for (const b of this.beacons) {
        if (b.lit || b.kind !== 'stomp' || Math.hypot(b.x - h.x, b.y - h.y) > stompR) continue;
        b.lit = true;
        this.events.push({ type: 'beacon', x: b.x, y: b.y });
      }
    }
  }

  /** The stone block this animal is pressed up against and walking into (its square's number), or -1. */
  blockAhead(h: Hero, mx: number, my: number): number {
    const len = Math.hypot(mx, my) || 1;
    const tx = Math.floor(h.x / TILE), ty = Math.floor(h.y / TILE);
    for (let oy = -1; oy <= 1; oy++) for (let ox = -1; ox <= 1; ox++) {
      if (this.tileAt(tx + ox, ty + oy) !== T.Block) continue;
      const bx = (tx + ox + 0.5) * TILE - h.x, by = (ty + oy + 0.5) * TILE - h.y, d = Math.hypot(bx, by);
      // Touching it (or nearly), and the stick points mostly at it.
      if (d < h.r + TILE / 2 + 12 && (bx * mx + by * my) / (d * len) > 0.6) return (ty + oy) * this.cols + tx + ox;
    }
    return -1;
  }

  /** A boulder, vine, ice or stone-block lock counts as open once none of its squares are left. */
  private lockMaybeOpen(id: number) {
    if (id < 0 || this.opened[id]) return;
    for (let i = 0; i < this.tiles.length; i++) {
      if (this.level.tag[i] === id && (this.tiles[i] === T.Boulder || this.tiles[i] === T.Vine || this.tiles[i] === T.Ice || this.tiles[i] === T.Block)) return;
    }
    this.opened[id] = true;
  }

  private updateUnicorn(h: Hero, inp: Input, mx: number, my: number, dt: number) {
    const k = TUNE.unicorn;
    const flyTime = this.flyTime(h);
    // Nobody can fly in the wind: it will not take off there, and flying into it brings it down.
    const windy = this.groundAt(h.x, h.y) === G.Wind;
    h.gust = Math.max(0, h.gust - dt);
    if (windy && inp.special && h.gust <= 0) { h.gust = TUNE.wind.gustEvery; this.events.push({ type: 'gust', x: h.x, y: h.y }); }
    const wantFly = !windy && inp.special && h.stamina > 0 && (h.flying || h.stamina >= k.flyMinStart / flyTime);

    if (wantFly) {
      if (!h.flying) { h.flying = true; h.flyFor = 0; }
      h.flyFor += dt;
      h.stamina = Math.max(0, h.stamina - dt / flyTime);
    } else if (h.flying) {
      this.land(h);
    } else {
      h.stamina = Math.min(1, h.stamina + (dt * k.flyRegen) / flyTime);
    }

    if (!h.flying && inp.attack && h.atkCd <= 0) {
      if (!this.aimAssist(h, k.jabReach * 1.2, (e) => !this.shelled(e) || this.hornCracks(e))) {
        this.faceNearest(h, [...this.squares(T.Ice), ...this.crystals.filter((c) => !c.active), ...this.beacons.filter((b) => !b.lit && b.kind === 'jab')], k.jabReach * 1.3);
      }
      h.atkCd = k.jabCooldown; h.atkAnim = 0.16; h.pending = 0.04;
    }

    const speed = h.flying ? k.flySpeed : h.atkAnim > 0 ? k.speed * TUNE.attackSlow : k.speed;
    if (h.flying) { this.move(h, mx * speed * dt, my * speed * dt, 'fly'); h.vx = mx * speed; h.vy = my * speed; }
    else this.walk(h, mx * speed, my * speed, dt);
    // Flew into the wind this very moment: down it comes.
    if (h.flying && this.groundAt(h.x, h.y) === G.Wind) { h.gust = TUNE.wind.gustEvery; this.events.push({ type: 'gust', x: h.x, y: h.y }); this.land(h); }
    if (!this.blocked(h.x, h.y, h.r, 'ground')) { h.safeX = h.x; h.safeY = h.y; }

    if (h.pending >= 0 && (h.pending -= dt) < 0) {
      h.pending = -1;
      this.events.push({ type: 'jab', x: h.x + h.fx * 60, y: h.y + h.fy * 60 });
      const inLine = (x: number, y: number, r: number) => {
        const dx = x - h.x, dy = y - h.y;
        const along = dx * h.fx + dy * h.fy, across = Math.abs(dx * -h.fy + dy * h.fx);
        return along > -r && along < k.jabReach + r && across < k.jabWidth + r;
      };
      for (const e of this.enemies) {
        if (!inLine(e.x, e.y, e.r)) continue;
        if (this.shelled(e)) { this.hornOnShell(e, h); continue; }
        if (e.kind === 'wasp' && e.grounded <= 0) this.ground(e);
        this.damage(e, k.jabDamage + UPGRADE_EFFECT.damage * h.up.attack + (this.powered(h) ? TUNE.relic.hornBonus : 0), h.fx, h.fy, 150);
      }
      // Shattering a wall of ice (Snow). Only the horn can.
      let shattered = false;
      for (const ice of this.squares(T.Ice)) {
        if (!inLine(ice.x, ice.y, TILE * 0.4)) continue;
        this.tiles[ice.i] = T.Floor; shattered = true;
        this.events.push({ type: 'ice', x: ice.x, y: ice.y });
        this.lockMaybeOpen(this.level.tag[ice.i]);
      }
      if (shattered) this.mapChanged();
      for (const c of this.crystals) {
        if (c.active || !inLine(c.x, c.y, TILE * 0.4)) continue;
        c.active = true;
        this.openLock(c.lock);
        this.events.push({ type: 'bridge', x: c.x, y: c.y });
      }
      for (const b of this.beacons) {
        if (b.lit || b.kind !== 'jab' || !inLine(b.x, b.y, TILE * 0.4)) continue;
        b.lit = true;
        this.events.push({ type: 'beacon', x: b.x, y: b.y });
      }
    }
  }

  /** The unicorn comes down: a dive strike on land, a splash back to shore over water. */
  private land(h: Hero) {
    const k = TUNE.unicorn;
    h.flying = false;
    // Be kind about landing near an edge: if the feet are over ground, shuffle fully onto it.
    const foot = this.footing(h.x, h.y, h.r);
    if (foot) { h.x = foot.x; h.y = foot.y; }
    if (this.blocked(h.x, h.y, h.r, 'ground')) {
      this.events.push({ type: 'splash', x: h.x, y: h.y });
      h.x = h.safeX; h.y = h.safeY;
      this.hurtHero(h, 1, h.x, h.y);
      return;
    }
    if (h.flyFor < 0.25) return;
    this.events.push({ type: 'dive', x: h.x, y: h.y });
    for (const e of this.enemies) {
      const dx = e.x - h.x, dy = e.y - h.y;
      if (Math.hypot(dx, dy) > k.diveRadius + e.r) continue;
      if (this.shelled(e)) { this.hornOnShell(e, h); continue; }
      if (e.kind === 'wasp' && e.grounded <= 0) this.ground(e);
      const n = norm(dx, dy);
      this.damage(e, k.diveDamage + (this.powered(h) ? TUNE.relic.hornBonus : 0), n.x, n.y, 220);
    }
  }

  /** Turn the hero toward the nearest enemy in reach, so touch players need not aim exactly. */
  private aimAssist(h: Hero, range: number, ok: (e: Enemy) => boolean): boolean {
    let best: Enemy | null = null, bd = Infinity;
    for (const e of this.enemies) {
      if (!ok(e)) continue;
      const d = Math.hypot(e.x - h.x, e.y - h.y) - e.r;
      if (d < range && d < bd) { bd = d; best = e; }
    }
    if (!best) return false;
    const n = norm(best.x - h.x, best.y - h.y);
    h.fx = n.x; h.fy = n.y;
    return true;
  }

  /** The same help for things that are not enemies: vines, crystals, beacons. */
  private faceNearest(h: Hero, things: { x: number; y: number }[], range: number) {
    let bd = range, best: { x: number; y: number } | null = null;
    for (const t of things) { const d = Math.hypot(t.x - h.x, t.y - h.y); if (d < bd) { bd = d; best = t; } }
    if (!best) return;
    const n = norm(best.x - h.x, best.y - h.y);
    h.fx = n.x; h.fy = n.y;
  }

  hurtHero(h: Hero, dmg: number, fromX: number, fromY: number) {
    if (h.state !== 'alive' || h.inv > 0) return;
    const idx = this.heroes.indexOf(h);
    h.inv = TUNE.hurtInvulnerable;
    if (h.shield > 0) {
      // Blue shield hearts take the hit instead.
      h.shield = Math.max(0, h.shield - dmg);
      this.events.push({ type: h.shield > 0 ? 'shieldHit' : 'shieldEnd', x: h.x, y: h.y });
      return;
    }
    h.hp -= dmg;
    h.hurt = 0.3;
    const n = norm(h.x - fromX, h.y - fromY);
    this.move(h, n.x * 22, n.y * 22, h.flying ? 'fly' : 'ground');
    this.events.push({ type: 'heroHurt', x: h.x, y: h.y, hero: idx });
    if (h.hp > 0) return;
    // Out of hearts: a ghost for a while.
    h.flying = false; h.pending = -1; h.spPending = -1;
    h.x = h.safeX; h.y = h.safeY;
    h.atkAnim = 0; h.spAnim = 0; h.haunt = 0; h.dash = 0; h.shield = 0;
    h.state = 'ghost';
    h.respawn = TUNE.ghostTime;
    h.wentOut = true;
    h.atkCd = 1; // a moment to take in what happened before the first spook
    this.events.push({ type: 'heroGhost', x: h.x, y: h.y, hero: idx });
  }

  /** A ghost comes back to life with full hearts, on solid ground about `gap` away from (x, y). */
  private bringBack(h: Hero, cx: number, cy: number, gap: number) {
    let x = cx, y = cy;
    for (const [ox, oy] of DIRS8) {
      const px = cx + ox * gap, py = cy + oy * gap;
      if (!this.blocked(px, py, h.r, 'ground')) { x = px; y = py; break; }
    }
    h.x = x; h.y = y; h.safeX = x; h.safeY = y;
    h.state = 'alive'; h.hp = h.maxHp; h.inv = 2; h.stamina = 1; h.respawn = 0;
    h.haunt = 0; h.flying = false; h.atkCd = 0; h.spCd = 0; h.vx = 0; h.vy = 0; h.warp++;
    this.events.push({ type: 'heroBack', x, y, hero: this.heroes.indexOf(h) });
  }

  // ---------- Enemies ----------

  /** Wasps in the air are out of the T-Rex's reach and ignore ground attacks. */
  isAirborne(e: Enemy): boolean { return e.kind === 'wasp' && e.grounded <= 0 && e.spook <= 0; }

  /** Is its shell still keeping the horn out? A Stomp cracks it; a ghost's spook does the same for a while. */
  shelled(e: Enemy): boolean { return e.armoured && !e.cracked && e.spook <= 0; }

  /**
   * The Snow boss, the Yeti, wears armour of ice instead of a shell. It is the
   * other way round from the Beetle King: a Stomp does nothing to it, and the
   * Unicorn's horn is what cracks it open.
   */
  hornCracks(e: Enemy): boolean {
    if (e.kind !== 'boss') return false;
    // The Volcano boss, the Lava Serpent, swaps each time its scales grow back: stone scales
    // (a Stomp cracks them) first, then glowing ones (the horn cracks them), and so on.
    return this.level.biome === 'snow' || (this.level.biome === 'volcano' && e.hornTurn);
  }

  /** The horn lands on something still armoured: it bounces off, unless this is armour the horn cracks. */
  private hornOnShell(e: Enemy, h: Hero) {
    if (!this.hornCracks(e)) { this.events.push({ type: 'clink', x: e.x, y: e.y - 20 }); return; }
    e.cracked = true; e.shell = this.powered(h) ? TUNE.relic.shellTime : TUNE.boss.shellTime;
    e.awake = true;
    this.events.push({ type: 'crack', x: e.x, y: e.y });
  }

  private ground(e: Enemy) {
    e.grounded = TUNE.groundedTime;
    e.state = 'idle'; e.t = 0;
    this.events.push({ type: 'grounded', x: e.x, y: e.y });
  }

  private damage(e: Enemy, dmg: number, nx: number, ny: number, knock: number) {
    e.hp -= dmg + (e.spook > 0 ? TUNE.ghost.spookBonus : 0);
    e.hurt = 0.18;
    e.awake = true;
    this.events.push(e.hp > 0 ? { type: 'hit', x: e.x, y: e.y, kind: e.kind } : { type: 'enemyDead', x: e.x, y: e.y, kind: e.kind });
    if (e.hp <= 0 && e.bounty > 0) {
      this.gems += e.bounty;
      e.bounty = 0; // two hits landing at once must not pay twice
      this.events.push({ type: 'gem', x: e.x, y: e.y });
      this.beaten++;
      if (this.beaten % TUNE.heartEvery === TUNE.heartFirst % TUNE.heartEvery) {
        this.hearts.push({ x: e.x, y: e.y, t: TUNE.heartLife });
        this.events.push({ type: 'heartDrop', x: e.x, y: e.y });
      }
    }
    // Caught mid wind-up: the attack is called off.
    if (e.hp > 0 && e.state === 'windup' && e.kind !== 'boss' && e.staggerRest <= 0) {
      e.state = 'recover'; e.t = TUNE.staggerTime; e.staggerRest = TUNE.staggerRest;
      this.events.push({ type: 'stagger', x: e.x, y: e.y });
    }
    // Hits shove most enemies back, except one that has braced itself to attack
    // (otherwise hammering the button would push every bite out of reach).
    if (e.kind !== 'plant' && e.kind !== 'boss' && e.state !== 'windup') { e.vx += nx * knock; e.vy += ny * knock; }
  }

  /** The hero this enemy should go for: the nearest one in its room that it can actually hurt. */
  private targetFor(e: Enemy): Hero | null {
    let best: Hero | null = null, bd = Infinity;
    for (const h of this.heroes) {
      if (h.state !== 'alive' || this.roomOf(h) !== e.room) continue;
      let d = Math.hypot(h.x - e.x, h.y - e.y);
      if (h.flying && e.kind !== 'wasp') d += 400; // ground enemies prefer someone they can reach
      if (d < bd) { bd = d; best = h; }
    }
    return best;
  }

  private updateEnemy(e: Enemy, dt: number) {
    e.hurt = Math.max(0, e.hurt - dt);
    e.spook = Math.max(0, e.spook - dt);
    e.staggerRest = Math.max(0, e.staggerRest - dt);
    const mode: MoveMode = this.isAirborne(e) ? 'fly' : 'ground';
    if (e.vx || e.vy) {
      this.move(e, e.vx * dt, e.vy * dt, mode);
      const damp = Math.pow(0.002, dt);
      e.vx *= damp; e.vy *= damp;
      if (Math.abs(e.vx) + Math.abs(e.vy) < 5) { e.vx = 0; e.vy = 0; }
    }
    if (e.kind === 'boss' && e.cracked && (e.shell -= dt) <= 0) {
      e.cracked = false;
      // The Lava Serpent's scales grow back as the other kind, so the animals take turns cracking them.
      if (this.level.biome === 'volcano') e.hornTurn = !e.hornTurn;
      this.events.push({ type: 'shellBack', x: e.x, y: e.y });
    }
    if (e.grounded > 0) { e.grounded -= dt; this.leash(e); return; }
    if (e.stun > 0) { e.stun -= dt; if (e.state === 'windup') { e.state = 'recover'; e.t = 0.3; } this.leash(e); return; }

    const target = this.targetFor(e);
    if (target) {
      const dx = target.x - e.x, dy = target.y - e.y, d = Math.hypot(dx, dy);
      if (!e.awake && d < TUNE.wakeDistance) e.awake = true;
      if (e.awake) {
        if (e.kind !== 'plant' && Math.abs(dx) > 4 && e.state !== 'strike') e.fx = dx > 0 ? 1 : -1;
        if (e.kind === 'beetle') this.beetle(e, target, d, dt);
        else if (e.kind === 'plant') this.plant(e, dt);
        else if (e.kind === 'wasp') this.wasp(e, target, dx, dy, d, dt);
        else if (e.kind === 'cub') this.cub(e, target, dx, dy, d, dt);
        else if (e.kind === 'slug') this.slug(e, target, d, dt);
        else this.boss(e, target, dx, dy, d, dt);
      }
    } else if (e.state === 'windup' || e.state === 'strike') {
      e.state = 'recover'; e.t = 0.3;
    }
    this.leash(e);
  }

  /** Enemies stay in the room they belong to. */
  private leash(e: Enemy) {
    const room = this.level.rooms[e.room];
    if (!room) return;
    e.x = clamp(e.x, room.x0 * TILE + e.r, (room.x0 + 15) * TILE - e.r);
    e.y = clamp(e.y, room.y0 * TILE + e.r, (room.y0 + 11) * TILE - e.r);
  }

  private beetle(e: Enemy, target: Hero, d: number, dt: number) {
    const k = TUNE.beetle;
    e.t -= dt;
    if (e.state === 'windup') {
      if (e.t <= 0) {
        for (const h of this.heroes) {
          if (!h.flying && Math.hypot(h.x - e.x, h.y - e.y) < k.reach) this.hurtHero(h, 1, e.x, e.y);
        }
        e.state = 'recover'; e.t = k.recover;
      }
      return;
    }
    if (e.state === 'recover') { if (e.t <= 0) e.state = 'chase'; return; }
    e.state = 'chase';
    if (!target.flying && d < e.r + target.r + 12) {
      e.state = 'windup'; e.move = 'bite'; e.t = k.windup;
      this.events.push({ type: 'windup', x: e.x, y: e.y, kind: 'beetle' });
      return;
    }
    const s = this.steer(e.x, e.y, target.x, target.y, 'ground');
    if (s) this.move(e, s.x * k.speed * dt, s.y * k.speed * dt, 'ground');
  }

  private plant(e: Enemy, dt: number) {
    const k = TUNE.plant;
    e.t -= dt;
    const near = (range: number) => this.heroes.filter((h) => h.state === 'alive' && !h.flying && Math.hypot(h.x - e.x, h.y - e.y) < range);
    if (e.state === 'windup') {
      if (e.t <= 0) {
        for (const h of near(k.biteRadius)) this.hurtHero(h, 1, e.x, e.y);
        e.state = 'recover'; e.t = k.recover;
      }
      return;
    }
    if (e.state === 'recover') { if (e.t <= 0) e.state = 'idle'; return; }
    const prey = near(k.trigger)[0];
    if (prey) {
      e.fx = prey.x > e.x ? 1 : -1;
      e.state = 'windup'; e.move = 'bite'; e.t = k.windup;
      this.events.push({ type: 'windup', x: e.x, y: e.y, kind: 'plant' });
    }
  }

  private wasp(e: Enemy, target: Hero, dx: number, dy: number, d: number, dt: number) {
    const k = TUNE.wasp;
    e.t -= dt;
    if (e.state === 'windup') {
      if (e.t <= 0) { e.state = 'strike'; e.t = k.dashTime; e.hitDone = false; }
      return;
    }
    if (e.state === 'strike') {
      this.move(e, e.dx * k.dashSpeed * dt, e.dy * k.dashSpeed * dt, 'fly');
      if (!e.hitDone) {
        for (const h of this.heroes) {
          if (h.state === 'alive' && h.inv <= 0 && Math.hypot(h.x - e.x, h.y - e.y) < e.r + h.r) {
            this.hurtHero(h, 1, e.x, e.y);
            e.hitDone = true;
          }
        }
      }
      if (e.t <= 0) { e.state = 'recover'; e.t = k.recover; }
      return;
    }
    // Circle at a distance, then line up a dash.
    const n = norm(dx, dy);
    const want = d - k.standOff;
    const side = e.id % 2 ? 1 : -1;
    const vx = n.x * clamp(want / 40, -1, 1) + -n.y * 0.45 * side;
    const vy = n.y * clamp(want / 40, -1, 1) + n.x * 0.45 * side;
    this.move(e, vx * k.speed * dt, vy * k.speed * dt, 'fly');
    if (e.state === 'recover') { if (e.t <= 0) e.state = 'chase'; return; }
    e.state = 'chase';
    if (Math.abs(want) < 45 && this.clearLine(e.x, e.y, target.x, target.y, 'fly')) {
      e.state = 'windup'; e.move = 'bite'; e.t = k.windup; e.dx = n.x; e.dy = n.y;
      this.events.push({ type: 'windup', x: e.x, y: e.y, kind: 'wasp' });
    }
  }

  /** A magma slug: creeps into range, marks the spot an animal is standing on, and spits a blob of lava onto it. */
  private slug(e: Enemy, target: Hero, d: number, dt: number) {
    const k = TUNE.slug;
    e.t -= dt;
    if (e.state === 'windup') {
      if (e.t <= 0) {
        // The blob lands. Anyone still on the spot (and not in the air) is burnt.
        for (const h of this.heroes) {
          if (h.state === 'alive' && !h.flying && Math.hypot(h.x - e.dx, h.y - e.dy) < k.blast) this.hurtHero(h, 1, e.dx, e.dy);
        }
        this.events.push({ type: 'blob', x: e.dx, y: e.dy });
        e.state = 'recover'; e.t = k.recover;
      }
      return;
    }
    if (e.state === 'recover') { if (e.t <= 0) e.state = 'chase'; return; }
    e.state = 'chase';
    if (!target.flying && d < k.range) {
      e.state = 'windup'; e.move = 'bite'; e.t = k.windup; e.dx = target.x; e.dy = target.y;
      this.events.push({ type: 'windup', x: e.x, y: e.y, kind: 'slug' });
      return;
    }
    const s = this.steer(e.x, e.y, target.x, target.y, 'ground');
    if (s) this.move(e, s.x * k.speed * dt, s.y * k.speed * dt, 'ground');
  }

  /** A yeti cub: pads closer, then curls up and rolls in a straight line. Rolling into a wall leaves it dizzy. */
  private cub(e: Enemy, target: Hero, dx: number, dy: number, d: number, dt: number) {
    const k = TUNE.cub;
    e.t -= dt;
    if (e.state === 'windup') {
      if (e.t <= 0) { e.state = 'strike'; e.t = k.rollTime; e.hitDone = false; }
      return;
    }
    if (e.state === 'strike') {
      const fromX = e.x, fromY = e.y;
      this.move(e, e.dx * k.rollSpeed * dt, e.dy * k.rollSpeed * dt, 'ground');
      this.leash(e);
      if (!e.hitDone) {
        for (const h of this.heroes) {
          if (h.state === 'alive' && !h.flying && Math.hypot(h.x - e.x, h.y - e.y) < e.r + h.r) { this.hurtHero(h, 1, e.x, e.y); e.hitDone = true; }
        }
      }
      // Hardly moved: it has rolled into a wall (or the edge of its room).
      if (Math.hypot(e.x - fromX, e.y - fromY) < k.rollSpeed * dt * 0.4) {
        e.state = 'recover'; e.t = k.recover; e.stun = k.dazed;
        this.events.push({ type: 'bonk', x: e.x, y: e.y });
        return;
      }
      if (e.t <= 0) { e.state = 'recover'; e.t = k.recover; }
      return;
    }
    if (e.state === 'recover') { if (e.t <= 0) e.state = 'chase'; return; }
    e.state = 'chase';
    if (!target.flying && d < k.trigger && this.clearLine(e.x, e.y, target.x, target.y, 'ground')) {
      const n = norm(dx, dy);
      e.state = 'windup'; e.move = 'charge'; e.t = k.windup; e.dx = n.x; e.dy = n.y;
      this.events.push({ type: 'windup', x: e.x, y: e.y, kind: 'cub' });
      return;
    }
    const s = this.steer(e.x, e.y, target.x, target.y, 'ground');
    if (s) this.move(e, s.x * k.speed * dt, s.y * k.speed * dt, 'ground');
  }

  /** The giant beetle: slams the ground when someone is close, charges when they are not, and calls wasps. */
  private boss(e: Enemy, target: Hero, dx: number, dy: number, d: number, dt: number) {
    const k = TUNE.boss;
    e.t -= dt;
    e.summon -= dt;
    if (e.summon <= 0) {
      e.summon = k.summonEvery;
      const wasps = this.enemies.filter((o) => o.kind === 'wasp' && o.room === e.room).length;
      for (let i = wasps; i < k.summonMax; i++) {
        const w = this.spawn('wasp', e.x + (i ? 70 : -70), e.y - 60, e.room);
        w.awake = true;
        w.bounty = 0; // or waiting for more wasps would be a way to farm gems
        this.leash(w); // the boss may be right at the edge of its room: keep the newcomer inside
      }
    }
    if (e.state === 'windup') {
      if (e.t > 0) return;
      if (e.move === 'slam') {
        this.events.push({ type: 'slam', x: e.x, y: e.y });
        for (const h of this.heroes) {
          if (!h.flying && Math.hypot(h.x - e.x, h.y - e.y) < k.slamRadius + h.r * 0.5) this.hurtHero(h, 1, e.x, e.y);
        }
        e.state = 'recover'; e.t = k.recover;
      } else {
        e.state = 'strike'; e.t = k.chargeTime; e.hitDone = false;
      }
      return;
    }
    if (e.state === 'strike') {
      this.move(e, e.dx * k.chargeSpeed * dt, e.dy * k.chargeSpeed * dt, 'ground');
      if (!e.hitDone) {
        for (const h of this.heroes) {
          if (h.state === 'alive' && !h.flying && Math.hypot(h.x - e.x, h.y - e.y) < e.r + h.r) { this.hurtHero(h, 1, e.x, e.y); e.hitDone = true; }
        }
      }
      if (e.t <= 0) { e.state = 'recover'; e.t = k.recover; }
      return;
    }
    if (e.state === 'recover') { if (e.t <= 0) e.state = 'chase'; return; }
    e.state = 'chase';
    if (!target.flying && d < k.slamTrigger) {
      e.state = 'windup'; e.move = 'slam'; e.t = k.slamWindup;
      this.events.push({ type: 'windup', x: e.x, y: e.y, kind: 'boss' });
    } else if (d > 230 && !target.flying && this.clearLine(e.x, e.y, target.x, target.y, 'ground')) {
      const n = norm(dx, dy);
      e.state = 'windup'; e.move = 'charge'; e.t = k.chargeWindup; e.dx = n.x; e.dy = n.y;
      this.events.push({ type: 'windup', x: e.x, y: e.y, kind: 'boss' });
    } else {
      const s = this.steer(e.x, e.y, target.x, target.y, 'ground');
      if (s) this.move(e, s.x * k.speed * dt, s.y * k.speed * dt, 'ground');
    }
  }

  /** Stop bodies from standing on top of each other. */
  private separate() {
    const bodies: { x: number; y: number; r: number; mode: MoveMode; fixed: boolean }[] = [];
    const refs: (Hero | Enemy)[] = [];
    for (const h of this.heroes) if (h.state === 'alive') { bodies.push({ x: h.x, y: h.y, r: h.r, mode: h.flying ? 'fly' : 'ground', fixed: false }); refs.push(h); }
    for (const e of this.enemies) { bodies.push({ x: e.x, y: e.y, r: e.r, mode: this.isAirborne(e) ? 'fly' : 'ground', fixed: e.kind === 'plant' || e.kind === 'boss' }); refs.push(e); }
    for (let i = 0; i < bodies.length; i++) {
      for (let j = i + 1; j < bodies.length; j++) {
        const a = bodies[i], b = bodies[j];
        if (a.mode !== b.mode) continue; // flyers pass over walkers
        if (i < 2 && j < 2 && refs[j] === this.heroes[1 - this.heroes.indexOf(refs[i] as Hero)]) continue; // partners never block each other
        const dx = b.x - a.x, dy = b.y - a.y;
        if (Math.abs(dx) > 90 || Math.abs(dy) > 90) continue;
        const d = Math.hypot(dx, dy) || 0.01, overlap = a.r + b.r - d;
        if (overlap <= 0) continue;
        const nx = dx / d, ny = dy / d;
        const wa = a.fixed ? 0 : b.fixed ? 1 : 0.5, wb = b.fixed ? 0 : a.fixed ? 1 : 0.5;
        this.move(refs[i], -nx * overlap * wa, -ny * overlap * wa, a.mode);
        this.move(refs[j], nx * overlap * wb, ny * overlap * wb, b.mode);
      }
    }
  }
}

export function norm(x: number, y: number): { x: number; y: number } {
  const d = Math.hypot(x, y);
  return d > 0.0001 ? { x: x / d, y: y / d } : { x: 0, y: 0 };
}
export function clamp(v: number, lo: number, hi: number): number { return v < lo ? lo : v > hi ? hi : v; }

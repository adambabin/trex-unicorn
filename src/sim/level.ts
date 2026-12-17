// The level generator. Given a seed (a number) and a level number 1-5, it
// builds a level out of rooms, puts locks between them that need one animal
// or both, fills the rooms with enemies up to a difficulty budget, and then
// checks the result. A level that fails the check is thrown away and another
// is built, so a player only ever sees levels that passed.
//
// The same seed always gives the same level. That is how two phones will
// agree on a level in online play: only the seed is sent.

import { tierInfo } from './tiers';

export const TILE = 48;
export const ROOM_W = 15, ROOM_H = 11; // inside of a room, in squares
export const CELL_W = ROOM_W + 1, CELL_H = ROOM_H + 1; // a room plus one wall
export const GRID_W = 4, GRID_H = 3; // rooms are laid out on a 4 x 3 grid

export enum T { Floor, Wall, Water, Bridge, Planks, Boulder, Vine, Gate, Crystal, Ice, Block }
export type MoveMode = 'ground' | 'fly';
export type EnemyKind = 'beetle' | 'plant' | 'wasp' | 'boss' | 'cub' | 'slug';
export type LockType = 'boulder' | 'vines' | 'river' | 'plates' | 'ice' | 'block';
/** Where a mission happens. Each biome has its own room layouts, look and (in Snow and the Volcano) an extra lock. */
export type Biome = 'jungle' | 'snow' | 'volcano';
export const BIOMES: readonly Biome[] = ['jungle', 'snow', 'volcano'];
/** Turn anything (a saved value, a word from another phone) into a real biome. */
export const cleanBiome = (v: unknown): Biome => (v === 'snow' || v === 'volcano' ? v : 'jungle');
/**
 * What is underfoot on a floor square. It never blocks anyone, so it lives in its
 * own list (`Level.ground`) beside the map instead of being a kind of square.
 * Slick: frozen ground that anyone walking slides on. Wind: a cold gust that
 * nobody can fly in. Both are only found in the Snow. Vent: a crack that shoots
 * fire every few seconds and burns anyone walking on it. Rocks: a spot where a
 * rock lands every few seconds, on walkers and flyers alike. Those two are only
 * found in the Volcano.
 */
export enum G { Plain = 0, Slick = 1, Wind = 2, Vent = 3, Rocks = 4 }
export type ObjectiveType = 'clear' | 'eggs' | 'beacons' | 'boss';

/** Is a square of this kind blocked for a walker (ground) or a flyer (fly)? */
export function solidTile(t: T, mode: MoveMode): boolean {
  if (t === T.Floor || t === T.Planks) return false;
  if (t === T.Water || t === T.Bridge) return mode === 'ground';
  return true;
}

export interface Room {
  id: number;
  cx: number; cy: number; // position on the room grid
  x0: number; y0: number; // top-left inside square
  role: 'entrance' | 'fight' | 'plain' | 'branch' | 'finale';
  arena: boolean; // doors shut while its enemies are alive
  doors: number[]; // squares (as index into tiles) of its doorways
}
export interface Lock { id: number; type: LockType; a: number; b: number }
export interface Spawn { kind: EnemyKind; x: number; y: number; room: number }
export interface Level {
  seed: number; index: number; tier: number; attempt: number;
  biome: Biome;
  w: number; h: number;
  tiles: Uint8Array;
  ground: Uint8Array; // what is underfoot on each square (see G): plain, slippery ice or wind
  tag: Int16Array; // which lock a boulder, vine, ice, gate or bridge square belongs to (-1 none)
  rooms: Room[];
  cellRoom: Int8Array; // room id for each grid cell, -1 if empty
  locks: Lock[];
  spawns: Spawn[];
  crystals: { x: number; y: number; lock: number }[];
  plates: { x: number; y: number; heavy: boolean; lock: number }[];
  eggs: { x: number; y: number }[];
  beacons: { x: number; y: number; kind: 'stomp' | 'jab' }[];
  exit: { x: number; y: number };
  shrine: { x: number; y: number }; // where a living animal can bring its ghost partner back
  /**
   * Boss level only: two relics that power up an animal for the rest of the level.
   * `kind` is the animal it powers. The T-Rex's sits on an island that only the
   * flying Unicorn can reach; the Unicorn's sits inside a ring of boulders that
   * only the T-Rex can stomp open. So each animal fetches the other's.
   */
  relics: { x: number; y: number; kind: 'trex' | 'unicorn' }[];
  start: { x: number; y: number }[]; // [T-Rex, Unicorn]
  objective: ObjectiveType;
  budget: number;
  par: number; // rough expected seconds to finish
}

/** Which room is at this point? -1 for walls and doorways. */
export function roomAt(l: Level, x: number, y: number): number {
  const tx = Math.floor(x / TILE), ty = Math.floor(y / TILE);
  if (tx < 0 || ty < 0 || tx >= l.w || ty >= l.h || tx % CELL_W === 0 || ty % CELL_H === 0) return -1;
  return l.cellRoom[Math.floor(ty / CELL_H) * GRID_W + Math.floor(tx / CELL_W)];
}

// ---------- A repeatable random number source ----------

export function makeRng(seed: number) {
  let a = seed >>> 0;
  const next = () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  return {
    next,
    int: (n: number) => Math.floor(next() * n),
    pick: <X>(arr: X[]): X => arr[Math.floor(next() * arr.length)],
    chance: (p: number) => next() < p,
    shuffle: <X>(arr: X[]): X[] => {
      for (let i = arr.length - 1; i > 0; i--) { const j = Math.floor(next() * (i + 1)); [arr[i], arr[j]] = [arr[j], arr[i]]; }
      return arr;
    },
  };
}
type Rng = ReturnType<typeof makeRng>;

// ---------- Hand-built room layouts for the jungle ----------
//   . grass   # trees   ~ pond
//   e a spot an enemy may stand
//   f a spot for a feature (plate, egg, beacon, exit), with clear space around it
// The generator may flip a layout left-right or top-bottom. Doorways are in the
// middle of each side, three squares wide.

export const JUNGLE_ROOMS: string[][] = [
  [ // clearing
    '...............',
    '..#.........#..',
    '....e.....e....',
    '...f...e...f...',
    '...............',
    '..e.........e..',
    '...............',
    '...f...e...f...',
    '....e.....e....',
    '..#.........#..',
    '...............',
  ],
  [ // pond in the middle
    '...............',
    '.#...........#.',
    '....e.....e....',
    '...f.......f...',
    '......~~~......',
    '..e...~~~...e..',
    '......~~~......',
    '...f.......f...',
    '....e.....e....',
    '.#...........#.',
    '...............',
  ],
  [ // four thickets
    '...............',
    '...............',
    '..##..e.e..##..',
    '..##.f...f.##..',
    '...............',
    '..e....e....e..',
    '...............',
    '..##.f...f.##..',
    '..##..e.e..##..',
    '...............',
    '...............',
  ],
  [ // two ponds
    '...............',
    '....e.....e....',
    '...........~~..',
    '...f.......~~..',
    '.......e.......',
    '..e.........e..',
    '.......e.......',
    '..~~.......f...',
    '..~~...........',
    '....e..f..e....',
    '...............',
  ],
  [ // tree line with gaps
    '...............',
    '...e.......e...',
    '...............',
    '...f..###..f...',
    '...............',
    '.e...........e.',
    '...............',
    '...f..###..f...',
    '...............',
    '...e.......e...',
    '...............',
  ],
  [ // scattered trees
    '...............',
    '..#....e.......',
    '...........#...',
    '...f.e.....f...',
    '.........#.....',
    '..e.........e..',
    '.....#.........',
    '...f.....e.f...',
    '...#...........',
    '.......e....#..',
    '...............',
  ],
  [ // stream on one side
    '...............',
    '..e....e....e..',
    '...............',
    '...f.....f.~...',
    '...........~...',
    '..e....e...~...',
    '...........~...',
    '...f.....f.~...',
    '...............',
    '..e....e....e..',
    '...............',
  ],
  [ // corner groves
    '...............',
    '.##.........##.',
    '.#...e...e...#.',
    '....f.....f....',
    '...............',
    '..e....e....e..',
    '...............',
    '....f.....f....',
    '.#...e...e...#.',
    '.##.........##.',
    '...............',
  ],
];
// ---------- Hand-built room layouts for the snow ----------
// The same letters: . snow   # frosted rocks and pines   ~ freezing water

export const SNOW_ROOMS: string[][] = [
  [ // frozen lake
    '...............',
    '..e.........e..',
    '...f.......f...',
    '.....~~~~~.....',
    '....~~~~~~~....',
    '.e..~~~~~~~..e.',
    '....~~~~~~~....',
    '.....~~~~~.....',
    '...f.......f...',
    '..e.........e..',
    '...............',
  ],
  [ // ring of standing stones
    '...............',
    '......e.e......',
    '....#.....#....',
    '...f.......f...',
    '..#.........#..',
    '..e....e....e..',
    '..#.........#..',
    '...f.......f...',
    '....#.....#....',
    '......e.e......',
    '...............',
  ],
  [ // crevasse: a crack of water with crossings
    '...............',
    '..e....e....e..',
    '...f.......f...',
    '...............',
    '.~~~~..~..~~~~.',
    '.......e.......',
    '.~~~~..~..~~~~.',
    '...............',
    '...f.......f...',
    '..e....e....e..',
    '...............',
  ],
  [ // pine rows
    '...............',
    '..#..#...#..#..',
    '....e.....e....',
    '...f.......f...',
    '..#.........#..',
    '.e.....e.....e.',
    '..#.........#..',
    '...f.......f...',
    '....e.....e....',
    '..#..#...#..#..',
    '...............',
  ],
  [ // ice holes
    '...............',
    '..e.......~~...',
    '...f......~~...',
    '......e........',
    '..~~.......f...',
    '..~~...e...~~..',
    '...f.......~~..',
    '........e......',
    '...~~......f...',
    '...~~.......e..',
    '...............',
  ],
  [ // rock walls with a gap each
    '...............',
    '...e.......e...',
    '...............',
    '.###.f...f.###.',
    '...............',
    '..e....e....e..',
    '...............',
    '.###.f...f.###.',
    '...............',
    '...e.......e...',
    '...............',
  ],
  [ // open snowfield
    '...............',
    '.#....e.....#..',
    '...f.......f...',
    '..e.........e..',
    '.......#.......',
    '....e.....e....',
    '.......#.......',
    '..e.........e..',
    '...f.......f...',
    '..#.....e....#.',
    '...............',
  ],
];
// ---------- Hand-built room layouts for the volcano ----------
// The same letters: . warm rock   # spires of black rock   ~ lava (it works just like water)

export const VOLCANO_ROOMS: string[][] = [
  [ // lava lake
    '...............',
    '..e.........e..',
    '....f.....f....',
    '...~~~...~~~...',
    '..~~~~~.~~~~~..',
    '.e.~~~...~~~.e.',
    '..~~~~~.~~~~~..',
    '...~~~...~~~...',
    '....f.....f....',
    '..e.........e..',
    '...............',
  ],
  [ // two lava rivers
    '...............',
    '..e....f....e..',
    '...............',
    '.~~~~~...~~~~~.',
    '...............',
    '..e...#.#...e..',
    '...............',
    '.~~~~~...~~~~~.',
    '...............',
    '..e....f....e..',
    '...............',
  ],
  [ // field of spires
    '...............',
    '..#...e...#....',
    '.....f.........',
    '.e..#....#..e..',
    '...............',
    '..#...e.e...#..',
    '...............',
    '.e..#....#..e..',
    '.........f.....',
    '....#...e...#..',
    '...............',
  ],
  [ // crater
    '...............',
    '.e...........e.',
    '....##...##....',
    '...#.......#...',
    '..f....e....f..',
    '......~~~......',
    '..f....e....f..',
    '...#.......#...',
    '....##...##....',
    '.e...........e.',
    '...............',
  ],
  [ // lava pools
    '...............',
    '.e....f.....e..',
    '..~~.......~~..',
    '..~~...e...~~..',
    '...............',
    '....e..#..e....',
    '...............',
    '..~~...e...~~..',
    '..~~.......~~..',
    '.e.....f....e..',
    '...............',
  ],
  [ // open ash plain
    '...............',
    '..e.........e..',
    '.....f...f.....',
    '.#...........#.',
    '....e.....e....',
    '.......#.......',
    '....e.....e....',
    '.#...........#.',
    '.....f...f.....',
    '..e.........e..',
    '...............',
  ],
];
export const ENTRANCE_ROOM = [
  '...............',
  '..#.........#..',
  '...............',
  '...f.......f...',
  '...............',
  '...............',
  '...............',
  '...f.......f...',
  '...............',
  '..#.........#..',
  '...............',
];
export const BOSS_ROOM = [
  '...............',
  '.#...........#.',
  '...e.......e...',
  '....f.....f....',
  '...............',
  '...............',
  '...............',
  '....f.....f....',
  '...e.......e...',
  '.#...........#.',
  '...............',
];

// ---------- Difficulty ----------

/** What each level of a mission is like. Index 0 is level 1. */
const LEVELS = [
  { rooms: 5, branches: 1, budget: 14, locks: ['T', 'U'], kinds: ['beetle', 'plant'] },
  { rooms: 6, branches: 1, budget: 20, locks: ['T', 'U', 'P'], kinds: ['beetle', 'plant', 'wasp'] },
  { rooms: 7, branches: 1, budget: 26, locks: ['T', 'U', 'P'], kinds: ['beetle', 'plant', 'wasp'] },
  { rooms: 8, branches: 2, budget: 34, locks: ['T', 'U', 'P', '?'], kinds: ['beetle', 'plant', 'wasp'] },
  { rooms: 7, branches: 1, budget: 22, locks: ['T', 'U', 'P', '?'], kinds: ['beetle', 'plant', 'wasp'] },
] as const;
export const ENEMY_COST: Record<EnemyKind, number> = { plant: 2, wasp: 2, beetle: 3, boss: 0, cub: 2, slug: 2 };

// ---------- Building ----------

interface Edge { a: number; b: number; dir: 'h' | 'v'; lock: 'T' | 'U' | 'P' | null; kind: 'path' | 'branch' | 'loop' }

/**
 * `variant` gives a different layout for the same mission and level (same
 * objective, same difficulty). It goes up each time the pair lose the level.
 */
export function generateLevel(seed: number, index: number, tier = 1, variant = 0, biome: Biome = 'jungle'): Level {
  // A different biome is a different set of levels, even for the same seed.
  const salt = biome === 'snow' ? 32452843 : biome === 'volcano' ? 49979687 : 0;
  for (let attempt = 0; attempt < 400; attempt++) {
    const rng = makeRng((seed * 7919 + index * 104729 + attempt * 1299721 + variant * 15485863 + salt) >>> 0);
    const level = build(rng, seed, index, tier, attempt, biome);
    if (level && checkLevel(level).ok) return level;
  }
  throw new Error(`No valid level for seed ${seed}, level ${index}`);
}

/** The objective for each of levels 1-4 changes from mission to mission; level 5 is always the boss. */
export function objectiveFor(seed: number, index: number): ObjectiveType {
  if (index === 1) return 'clear';
  if (index === 5) return 'boss';
  const order = makeRng(seed ^ 0x5bd1e995).shuffle<ObjectiveType>(['eggs', 'beacons', 'clear']);
  return order[index - 2];
}

function build(rng: Rng, seed: number, index: number, tier: number, attempt: number, biome: Biome): Level | null {
  const cfg = LEVELS[index - 1];
  const w = GRID_W * CELL_W + 1, h = GRID_H * CELL_H + 1;
  const tiles = new Uint8Array(w * h).fill(T.Wall);
  const tag = new Int16Array(w * h).fill(-1);
  const cellRoom = new Int8Array(GRID_W * GRID_H).fill(-1);
  const at = (tx: number, ty: number) => ty * w + tx;

  // 1. A winding path of rooms across the grid, from the entrance to the finale.
  const pathLen = cfg.rooms - cfg.branches;
  const cells = randomPath(rng, pathLen);
  if (!cells) return null;
  const rooms: Room[] = [];
  const addRoom = (cell: number, role: Room['role']) => {
    const cx = cell % GRID_W, cy = Math.floor(cell / GRID_W);
    cellRoom[cell] = rooms.length;
    rooms.push({ id: rooms.length, cx, cy, x0: cx * CELL_W + 1, y0: cy * CELL_H + 1, role, arena: false, doors: [] });
    return rooms.length - 1;
  };
  cells.forEach((c, i) => addRoom(c, i === 0 ? 'entrance' : i === pathLen - 1 ? 'finale' : 'plain'));
  const edges: Edge[] = [];
  const dirOf = (a: number, b: number): 'h' | 'v' => (rooms[a].cy === rooms[b].cy ? 'h' : 'v');
  for (let i = 0; i + 1 < pathLen; i++) edges.push({ a: i, b: i + 1, dir: dirOf(i, i + 1), lock: null, kind: 'path' });

  // 2. Side rooms hanging off the path.
  for (let n = 0; n < cfg.branches; n++) {
    const options: [number, number][] = [];
    for (let i = 0; i < pathLen - 1; i++) for (const c of neighbours(cells[i])) if (cellRoom[c] < 0) options.push([i, c]);
    if (!options.length) return null;
    const [from, cell] = rng.pick(options);
    const id = addRoom(cell, 'branch');
    edges.push({ a: from, b: id, dir: dirOf(from, id), lock: rng.chance(0.5) ? 'T' : rng.chance(0.4) ? 'U' : null, kind: 'branch' });
  }

  // 3. Sometimes a second way round: a door between two path rooms that happen to touch.
  if (index >= 2 && rng.chance(0.6)) {
    const loops: [number, number][] = [];
    for (let i = 0; i < pathLen; i++) for (let j = i + 2; j < pathLen; j++) if (neighbours(cells[i]).includes(cells[j])) loops.push([i, j]);
    if (loops.length) {
      const [a, b] = rng.pick(loops);
      edges.push({ a, b, dir: dirOf(a, b), lock: rng.chance(0.5) ? 'T' : 'U', kind: 'loop' });
    }
  }

  // 4. Locks on the path. Every level needs something only the T-Rex can open and
  //    something only the Unicorn can; from level 2 also something that takes both.
  const wanted = rng.shuffle(cfg.locks.map((k) => (k === '?' ? (rng.chance(0.5) ? 'T' : 'U') : k)));
  const slots = rng.shuffle(edges.filter((e) => e.kind === 'path')).slice(0, wanted.length);
  if (slots.length < wanted.length) return null;
  slots.sort((p, q) => p.a - q.a).forEach((e, i) => { e.lock = wanted[i] as Edge['lock']; });

  // 5. Paint each room from a layout.
  const enemySpots: { x: number; y: number }[][] = [], featureSpots: { x: number; y: number }[][] = [];
  for (const r of rooms) {
    const layout = r.role === 'entrance' ? ENTRANCE_ROOM : r.role === 'finale' && index === 5 ? BOSS_ROOM : rng.pick(biome === 'snow' ? SNOW_ROOMS : biome === 'volcano' ? VOLCANO_ROOMS : JUNGLE_ROOMS);
    const flipX = rng.chance(0.5), flipY = rng.chance(0.5);
    enemySpots.push([]); featureSpots.push([]);
    for (let y = 0; y < ROOM_H; y++) for (let x = 0; x < ROOM_W; x++) {
      const c = layout[flipY ? ROOM_H - 1 - y : y][flipX ? ROOM_W - 1 - x : x];
      tiles[at(r.x0 + x, r.y0 + y)] = c === '#' ? T.Wall : c === '~' ? T.Water : T.Floor;
      if (c === 'e') enemySpots[r.id].push({ x: r.x0 + x, y: r.y0 + y });
      if (c === 'f') featureSpots[r.id].push({ x: r.x0 + x, y: r.y0 + y });
    }
  }

  // 6. Doorways and the locks in them.
  const locks: Lock[] = [];
  const crystals: Level['crystals'] = [];
  const moated = new Set<number>();
  const blockedSpots: number[] = []; // squares that must stay empty
  for (const e of edges) {
    const A = rooms[e.a], B = rooms[e.b];
    const first = A.cx + A.cy * GRID_W < B.cx + B.cy * GRID_W ? A : B; // the left or upper room
    const door: [number, number][] = [];
    for (let k = -1; k <= 1; k++) {
      door.push(e.dir === 'h' ? [first.x0 + ROOM_W, first.y0 + 5 + k] : [first.x0 + 7 + k, first.y0 + ROOM_H]);
    }
    let type: LockType | null = null;
    if (e.lock === 'T') {
      // The Volcano has a third lock only the T-Rex can open: stone blocks it shoves over by leaning on them.
      const roll = rng.next();
      type = biome === 'volcano' ? (roll < 0.5 ? 'block' : roll < 0.75 ? 'boulder' : 'vines') : roll < 0.5 ? 'boulder' : 'vines';
    }
    if (e.lock === 'P') type = 'plates';
    // Snow has a second lock only the Unicorn can open: a wall of ice in the doorway that the horn shatters.
    if (e.lock === 'U' && biome === 'snow' && rng.chance(0.5)) type = 'ice';
    else if (e.lock === 'U') {
      // The river goes just inside the far room. One river per room, never into the finale.
      if (moated.has(e.b) || B.role === 'finale' || B.role === 'entrance') return null;
      type = 'river';
    }
    const lock = type ? locks.length : -1;
    if (type) locks.push({ id: lock, type, a: e.a, b: e.b });
    for (const [dx, dy] of door) {
      const i = at(dx, dy);
      tiles[i] = type === 'boulder' ? T.Boulder : type === 'vines' ? T.Vine : type === 'plates' ? T.Gate : type === 'ice' ? T.Ice : type === 'block' ? T.Block : T.Floor;
      if (type && type !== 'river') tag[i] = lock;
      A.doors.push(i); B.doors.push(i);
      // Keep two squares clear on each side of every doorway.
      for (let d = 1; d <= 2; d++) for (const s of [-1, 1]) {
        const px = e.dir === 'h' ? dx + d * s : dx, py = e.dir === 'h' ? dy : dy + d * s;
        tiles[at(px, py)] = T.Floor;
        blockedSpots.push(at(px, py));
      }
    }
    if (type === 'river') {
      moated.add(e.b);
      // A strip of water two squares wide across the whole room, one step in from the door.
      const side = e.dir === 'h' ? (B.cx > A.cx ? 'w' : 'e') : B.cy > A.cy ? 'n' : 's';
      const cell = (along: number, depth: number): [number, number] =>
        side === 'w' ? [B.x0 + depth, B.y0 + along] : side === 'e' ? [B.x0 + ROOM_W - 1 - depth, B.y0 + along]
          : side === 'n' ? [B.x0 + along, B.y0 + depth] : [B.x0 + along, B.y0 + ROOM_H - 1 - depth];
      const length = side === 'w' || side === 'e' ? ROOM_H : ROOM_W, mid = (length - 1) / 2;
      for (let along = 0; along < length; along++) {
        for (let depth = 0; depth <= 3; depth++) {
          const [px, py] = cell(along, depth), i = at(px, py);
          const bridge = Math.abs(along - mid) <= 1;
          if (depth === 1 || depth === 2) { tiles[i] = bridge ? T.Bridge : T.Water; if (bridge) tag[i] = lock; }
          else tiles[i] = T.Floor; // landing strip, and the far bank
          blockedSpots.push(i);
        }
      }
      // The crystal stands on the far bank, off to one side of the bridge.
      const [kx, ky] = cell(mid - 3, 4);
      tiles[at(kx, ky)] = T.Crystal;
      for (const [ox, oy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const i = at(kx + ox, ky + oy);
        if (tiles[i] !== T.Water && tiles[i] !== T.Bridge) tiles[i] = T.Floor;
        blockedSpots.push(i);
      }
      blockedSpots.push(at(kx, ky));
      crystals.push({ x: (kx + 0.5) * TILE, y: (ky + 0.5) * TILE, lock });
    }
  }
  const blocked = new Set(blockedSpots);
  const free = (p: { x: number; y: number }) => tiles[at(p.x, p.y)] === T.Floor && !blocked.has(at(p.x, p.y));
  for (const r of rooms) {
    enemySpots[r.id] = rng.shuffle(enemySpots[r.id].filter(free));
    // A feature needs clear ground all round it.
    featureSpots[r.id] = rng.shuffle(featureSpots[r.id].filter((p) => {
      for (let oy = -1; oy <= 1; oy++) for (let ox = -1; ox <= 1; ox++) if (!free({ x: p.x + ox, y: p.y + oy })) return false;
      return true;
    }));
  }
  const centre = (p: { x: number; y: number }) => ({ x: (p.x + 0.5) * TILE, y: (p.y + 0.5) * TILE });
  const takeFeature = (room: number) => featureSpots[room].pop() ?? null;

  // 7. Pressure plates for the two-player locks: a heavy one only the T-Rex can
  //    press, and a small one on an island only the Unicorn can reach.
  const plates: Level['plates'] = [];
  for (const l of locks) {
    if (l.type !== 'plates') continue;
    const heavy = takeFeature(l.a), light = takeFeature(l.a);
    if (!heavy || !light) return null;
    plates.push({ ...centre(heavy), heavy: true, lock: l.id });
    for (let oy = -1; oy <= 1; oy++) for (let ox = -1; ox <= 1; ox++) if (ox || oy) tiles[at(light.x + ox, light.y + oy)] = T.Water;
    plates.push({ ...centre(light), heavy: false, lock: l.id });
    enemySpots[l.a] = enemySpots[l.a].filter((p) => Math.abs(p.x - light.x) > 1 || Math.abs(p.y - light.y) > 1);
  }

  // 8. The exit, and where the heroes start.
  const finale = pathLen - 1;
  const exitSpot = takeFeature(finale);
  if (!exitSpot) return null;
  const e0 = rooms[0];
  const start = [centre({ x: e0.x0 + 6, y: e0.y0 + 5 }), centre({ x: e0.x0 + 8, y: e0.y0 + 5 })];

  // 9. The objective and its pieces.
  const objective = objectiveFor(seed, index);
  const eggs: Level['eggs'] = [], beacons: Level['beacons'] = [];
  const others = rooms.filter((r) => r.role !== 'entrance').map((r) => r.id);
  const branchFirst = [...rooms.filter((r) => r.role === 'branch').map((r) => r.id), ...rng.shuffle(others.slice()), ...rng.shuffle(others.slice())];
  if (objective === 'eggs' || objective === 'beacons') {
    const need = objective === 'eggs' ? 2 + Math.min(index, 3) : 4;
    for (const room of branchFirst) {
      if (eggs.length + beacons.length >= need) break;
      const spot = takeFeature(room);
      if (!spot) continue;
      if (objective === 'eggs') eggs.push(centre(spot));
      else beacons.push({ ...centre(spot), kind: beacons.length % 2 ? 'jab' : 'stomp' });
    }
    if (eggs.length + beacons.length < need) return null;
  }

  // 10. Which rooms are fights, then spend the enemy budget.
  const middle = rooms.filter((r) => r.role === 'plain');
  for (const r of rng.shuffle(middle.slice())) {
    const fights = rooms.filter((q) => q.role === 'fight').length;
    if (!moated.has(r.id) && (fights === 0 || rng.chance(0.55))) r.role = 'fight';
  }
  for (const r of rooms) r.arena = r.role === 'fight' || r.role === 'finale';

  // Harder tiers get more enemies, and wasps from the very first level.
  const budget = Math.round(cfg.budget * tierInfo(tier).enemies);
  const jungleKinds: readonly EnemyKind[] = tier > 1 && !cfg.kinds.includes('wasp' as never) ? [...cfg.kinds, 'wasp'] : cfg.kinds;
  // Snow has no snapping plants: rolling yeti cubs take their place. (Its crabs and bats are the
  // beetle and the wasp under another look, with the same rules.)
  // The Volcano has magma slugs in their place, which spit from a distance. (Its rock golems and fire wisps are the beetle and the wasp again.)
  const swap: EnemyKind | null = biome === 'snow' ? 'cub' : biome === 'volcano' ? 'slug' : null;
  const enemyKinds: readonly EnemyKind[] = swap ? jungleKinds.map((k) => (k === 'plant' ? swap : k)) : jungleKinds;
  const spawns: Spawn[] = [];
  const weight = (r: Room) => (r.role === 'finale' ? 3 : r.role === 'fight' ? 2.5 : r.role === 'entrance' ? 0 : 1);
  const totalWeight = rooms.reduce((s, r) => s + weight(r), 0);
  for (const r of rooms) {
    let points = Math.round((budget * weight(r)) / totalWeight);
    const spots = enemySpots[r.id];
    // A fight room should need both animals: a beetle for the T-Rex to crack and, once wasps exist, a wasp for the horn.
    const must: EnemyKind[] = r.arena ? (enemyKinds.includes('wasp') ? ['beetle', 'wasp'] : ['beetle']) : [];
    while (spots.length && points >= 2) {
      // The unicorn goes into a moat room on its own, so nothing in there needs a Stomp first.
      const kinds = enemyKinds.filter((k) => ENEMY_COST[k] <= points && !(moated.has(r.id) && k === 'beetle'));
      if (!kinds.length && !must.length) break;
      const kind: EnemyKind = must.shift() ?? rng.pick(kinds);
      points -= ENEMY_COST[kind];
      spawns.push({ kind, ...centre(spots.pop()!), room: r.id });
    }
  }
  if (objective === 'boss') spawns.push({ kind: 'boss', ...centre({ x: rooms[finale].x0 + 7, y: rooms[finale].y0 + 5 }), room: finale });

  // 11. The rescue shrine, in a room about half-way along the main route (it is
  //     placed last so that adding it changed nothing else about the level).
  const half = Math.floor(pathLen / 2);
  const shrineRooms = [half, half - 1, half + 1, ...others].filter((r) => r > 0 && r !== finale && r < rooms.length);
  let shrineSpot: { x: number; y: number } | null = null;
  for (const r of shrineRooms) if ((shrineSpot = takeFeature(r))) break;
  const shrine = centre(shrineSpot ?? { x: e0.x0 + 7, y: e0.y0 + 5 });

  // 12. Boss level: two relics in side spots, one ringed with water and one with boulders.
  //     Also placed after everything else, on squares nothing else uses.
  const relics: Level['relics'] = [];
  if (objective === 'boss') {
    const taken = [...spawns, shrine, centre(exitSpot), ...plates].map((p) => ({ x: Math.floor(p.x / TILE), y: Math.floor(p.y / TILE) }));
    const ringFree = (p: { x: number; y: number }) => {
      for (let oy = -1; oy <= 1; oy++) for (let ox = -1; ox <= 1; ox++) if (!free({ x: p.x + ox, y: p.y + oy })) return false;
      // Keep one clear square between the ring and anything else, so nothing is walled in or buried.
      return !taken.some((q) => Math.abs(q.x - p.x) <= 2 && Math.abs(q.y - p.y) <= 2);
    };
    const sideRooms = [...rooms.filter((r) => r.role === 'branch'), ...rng.shuffle(rooms.filter((r) => r.role !== 'branch' && r.role !== 'entrance' && r.role !== 'finale'))].map((r) => r.id);
    const used: number[] = [];
    for (const kind of rng.shuffle<'trex' | 'unicorn'>(['trex', 'unicorn'])) {
      let spot: { x: number; y: number } | null = null;
      // Rooms without a relic yet come first, so the two end up apart.
      for (const room of [...sideRooms.filter((r) => !used.includes(r)), ...sideRooms]) {
        spot = featureSpots[room].find(ringFree) ?? null;
        if (spot) { featureSpots[room] = featureSpots[room].filter((p) => p !== spot); used.push(room); break; }
      }
      if (!spot) return null;
      for (let oy = -1; oy <= 1; oy++) for (let ox = -1; ox <= 1; ox++) {
        if (ox || oy) tiles[at(spot.x + ox, spot.y + oy)] = kind === 'trex' ? T.Water : T.Boulder;
      }
      taken.push(spot);
      relics.push({ ...centre(spot), kind });
    }
  }

  // 13. Snow and Volcano only: patches of special ground on open floor. In Snow,
  //     slippery ice and windy zones. In the Volcano, fire vents and falling rocks.
  //     They block nobody, and they use dice of their own, so nothing above changes.
  const ground = new Uint8Array(w * h);
  if (biome === 'snow' || biome === 'volcano') {
    const dice = makeRng(Math.floor(rng.next() * 4294967296)); // the very last use of the level's own dice
    const things = [...start, shrine, centre(exitSpot), ...plates, ...crystals, ...eggs, ...beacons, ...relics].map((p) => ({ x: Math.floor(p.x / TILE), y: Math.floor(p.y / TILE) }));
    // Is there water (or a bridge-to-be) within `d` squares?
    const wet = (x: number, y: number, d: number) => {
      for (let oy = -d; oy <= d; oy++) for (let ox = -d; ox <= d; ox++) {
        const t = tiles[at(Math.min(w - 1, Math.max(0, x + ox)), Math.min(h - 1, Math.max(0, y + oy)))];
        if (t === T.Water || t === T.Bridge) return true;
      }
      return false;
    };
    for (const r of rooms) {
      if (r.role === 'entrance') continue; // the first room stays plain, to learn the controls in
      const roll = dice.next();
      // Snow: about four rooms in ten get ice and two in ten get wind (no wind on Level 1).
      // Volcano: about four in ten get fire vents and two in ten get falling rocks (none on Level 1).
      const [common, rare] = biome === 'snow' ? [G.Slick, G.Wind] : [G.Vent, G.Rocks];
      const kind = roll < 0.42 ? common : roll < 0.64 && index > 1 ? rare : G.Plain;
      const pw = 4 + dice.int(4), ph = 3 + dice.int(3);
      const px = r.x0 + 2 + dice.int(ROOM_W - 3 - pw), py = r.y0 + 2 + dice.int(ROOM_H - 3 - ph);
      if (kind === G.Plain) continue;
      for (let y = py; y < py + ph; y++) for (let x = px; x < px + pw; x++) {
        const i = at(x, y);
        if (tiles[i] !== T.Floor || tag[i] >= 0) continue;
        if (things.some((q) => Math.abs(q.x - x) <= 1 && Math.abs(q.y - y) <= 1)) continue;
        // Ice stays a square back from water so nobody slides in. Wind stays two
        // back, so the Unicorn always has calm ground to take off from at a shore.
        // Vents and rocks keep the same distances from lava, so a hit never knocks anyone in.
        if (wet(x, y, kind === G.Wind || kind === G.Rocks ? 2 : 1)) continue;
        ground[i] = kind;
      }
    }
  }

  const spent = spawns.reduce((s, e) => s + ENEMY_COST[e.kind], 0);
  const par = Math.round(rooms.length * 22 + spent * 5 + locks.length * 8 + (objective === 'boss' ? 45 : 0));
  return {
    seed, index, tier, attempt, biome, w, h, tiles, ground, tag, rooms, cellRoom, locks, spawns, crystals, plates, eggs, beacons,
    exit: centre(exitSpot), shrine, relics, start, objective, budget: spent, par,
  };
}

function neighbours(cell: number): number[] {
  const x = cell % GRID_W, y = Math.floor(cell / GRID_W), out = [];
  if (x > 0) out.push(cell - 1);
  if (x < GRID_W - 1) out.push(cell + 1);
  if (y > 0) out.push(cell - GRID_W);
  if (y < GRID_H - 1) out.push(cell + GRID_W);
  return out;
}

/** A random route through the grid that never visits a cell twice. */
function randomPath(rng: Rng, length: number): number[] | null {
  const path = [rng.int(GRID_W * GRID_H)];
  const used = new Set(path);
  const walk = (): boolean => {
    if (path.length === length) return true;
    for (const n of rng.shuffle(neighbours(path[path.length - 1]))) {
      if (used.has(n)) continue;
      path.push(n); used.add(n);
      if (walk()) return true;
      path.pop(); used.delete(n);
    }
    return false;
  };
  return walk() ? path : null;
}

// ---------- The checker ----------

export interface CheckResult { ok: boolean; reason: string; opened: number }

/**
 * Works out, on the actual squares of the level, where each animal can get to
 * and which locks that lets them open, over and over until nothing changes.
 * `who` says which animals are present, so the same code answers "can the pair
 * finish?" and "could one of them finish alone?".
 */
export function explore(l: Level, who: { trex: boolean; unicorn: boolean }) {
  const tiles = l.tiles.slice();
  const opened = new Set<number>();
  const n = l.w * l.h;
  let rex = new Uint8Array(n), uni = new Uint8Array(n);
  const flood = (start: { x: number; y: number }, mode: MoveMode) => {
    const seen = new Uint8Array(n);
    const q = [Math.floor(start.y / TILE) * l.w + Math.floor(start.x / TILE)];
    seen[q[0]] = 1;
    for (let k = 0; k < q.length; k++) {
      for (const d of [1, -1, l.w, -l.w]) {
        const j = q[k] + d;
        if (j < 0 || j >= n || seen[j] || solidTile(tiles[j], mode)) continue;
        seen[j] = 1; q.push(j);
      }
    }
    return seen;
  };
  const near = (seen: Uint8Array, x: number, y: number, range: number) => {
    const tx = Math.floor(x / TILE), ty = Math.floor(y / TILE);
    for (let oy = -range; oy <= range; oy++) for (let ox = -range; ox <= range; ox++) {
      if (Math.abs(ox) + Math.abs(oy) > range) continue;
      const px = tx + ox, py = ty + oy;
      if (px >= 0 && py >= 0 && px < l.w && py < l.h && seen[py * l.w + px]) return true;
    }
    return false;
  };
  for (let round = 0; round < 40; round++) {
    rex = who.trex ? flood(l.start[0], 'ground') : new Uint8Array(n);
    uni = who.unicorn ? flood(l.start[1], 'fly') : new Uint8Array(n);
    let changed = false;
    for (const lock of l.locks) {
      if (opened.has(lock.id)) continue;
      let open = false;
      if (lock.type === 'boulder' || lock.type === 'vines' || lock.type === 'block') {
        for (let i = 0; i < n && !open; i++) if (l.tag[i] === lock.id && (rex[i - 1] || rex[i + 1] || rex[i - l.w] || rex[i + l.w])) open = true;
      } else if (lock.type === 'ice') {
        // The horn has to be right beside the ice; the T-Rex can do nothing to it.
        for (let i = 0; i < n && !open; i++) if (l.tag[i] === lock.id && (uni[i - 1] || uni[i + 1] || uni[i - l.w] || uni[i + l.w])) open = true;
      } else if (lock.type === 'river') {
        const c = l.crystals.find((k) => k.lock === lock.id)!;
        open = near(uni, c.x, c.y, 1);
      } else {
        open = l.plates.filter((p) => p.lock === lock.id).every((p) => near(p.heavy ? rex : uni, p.x, p.y, 0));
      }
      if (!open) continue;
      opened.add(lock.id); changed = true;
      for (let i = 0; i < n; i++) if (l.tag[i] === lock.id) tiles[i] = tiles[i] === T.Bridge ? T.Planks : T.Floor;
    }
    if (!changed) break;
  }
  const has = (seen: Uint8Array, p: { x: number; y: number }) => near(seen, p.x, p.y, 0);
  return { rex, uni, opened, has, near };
}

export function checkLevel(l: Level): CheckResult {
  const fail = (reason: string, opened = 0): CheckResult => ({ ok: false, reason, opened });
  const pair = explore(l, { trex: true, unicorn: true });
  if (pair.opened.size !== l.locks.length) return fail('a lock can never be opened', pair.opened.size);
  if (!pair.has(pair.rex, l.exit) || !pair.has(pair.uni, l.exit)) return fail('the exit cannot be reached by both');
  for (const s of l.spawns) if (!pair.has(pair.rex, s)) return fail(`a ${s.kind} is out of the T-Rex's reach`);
  for (const s of l.spawns) if (!pair.has(pair.uni, s)) return fail(`a ${s.kind} is out of the Unicorn's reach`);
  for (const e of l.eggs) if (!pair.has(pair.rex, e)) return fail('an egg cannot be reached');
  for (const b of l.beacons) if (!pair.near(b.kind === 'stomp' ? pair.rex : pair.uni, b.x, b.y, 1)) return fail('a beacon cannot be reached');
  for (const p of l.plates) if (p.heavy && pair.has(pair.uni, p) === false) return fail('a plate is walled in');
  if (!pair.has(pair.rex, l.shrine)) return fail('the shrine cannot be reached');
  for (const r of l.relics) {
    // The Unicorn flies to the island; the T-Rex gets close enough to stomp the boulders.
    if (r.kind === 'trex' ? !pair.has(pair.uni, r) : !pair.near(pair.rex, r.x, r.y, 2)) return fail('a relic cannot be reached');
  }

  // Neither animal may be able to get to the exit without the other.
  const rexOnly = explore(l, { trex: true, unicorn: false });
  if (rexOnly.has(rexOnly.rex, l.exit)) return fail('the T-Rex could finish alone');
  const uniOnly = explore(l, { trex: false, unicorn: true });
  if (uniOnly.has(uniOnly.uni, l.exit)) return fail('the Unicorn could finish alone');

  if (l.rooms[0].id !== roomAt(l, l.start[0].x, l.start[0].y)) return fail('bad start');
  if (l.spawns.some((s) => s.room === 0)) return fail('enemies in the entrance');
  if (l.par < 120 || l.par > 480) return fail('too short or too long');
  return { ok: true, reason: '', opened: pair.opened.size };
}

// The rules that make the two animals need each other, one at a time.
//
// Each list below (enemies, locks, goals) is a table with one row per kind.
// The tables are typed so that ADDING A NEW KIND TO THE GAME WITHOUT ADDING A
// ROW HERE STOPS THE BUILD ("npm run build" fails with a missing-property
// message naming this file). That is on purpose: it is the reminder to write
// the test for the new thing.
import { describe, expect, it } from 'vitest';
import { EnemyKind, Level, LockType, ObjectiveType, T, objectiveFor, solidTile } from '../src/sim/level';
import { Enemy, TILE, TUNE, World, noInput } from '../src/sim/world';
import { dt, findLevel, hold, idle, play, putNear, quietWorld } from './helpers';

const attack = { attack: true }, special = { special: true };

/** A world with one enemy of this kind standing (kept still) just in front of both animals. */
function facing(kind: EnemyKind): { w: World; enemy: Enemy } {
  const w = quietWorld();
  const [rex, uni] = w.heroes;
  uni.x = rex.x; uni.y = rex.y;
  const enemy = w.spawn(kind, rex.x + 80, rex.y, w.roomOf(rex));
  enemy.stun = 99; // it does nothing but stand there
  return { w, enemy };
}
const hurt = (e: Enemy) => e.maxHp - e.hp;

// ---------------------------------------------------------------------------

/** What each attack does to each enemy when it is used first, with no help from the partner. */
const FIRST_HIT: Record<EnemyKind, { chomp: 'hurts' | 'misses' | 'chips'; jab: 'hurts' | 'bounces off' }> = {
  plant: { chomp: 'hurts', jab: 'hurts' },
  beetle: { chomp: 'hurts', jab: 'bounces off' },
  wasp: { chomp: 'misses', jab: 'hurts' },
  boss: { chomp: 'chips', jab: 'bounces off' },
  cub: { chomp: 'hurts', jab: 'hurts' },
  slug: { chomp: 'hurts', jab: 'hurts' },
};

describe('who can hurt what', () => {
  for (const kind of Object.keys(FIRST_HIT) as EnemyKind[]) {
    const row = FIRST_HIT[kind];
    it(`chomping a ${kind}: ${row.chomp}`, () => {
      const { w, enemy } = facing(kind);
      play(w, 0.4, hold(attack)); // time for exactly one bite
      const want = row.chomp === 'hurts' ? TUNE.trex.chompDamage : row.chomp === 'chips' ? TUNE.boss.chipDamage : 0;
      expect(hurt(enemy)).toBe(want);
      if (row.chomp === 'misses') expect(w.events.some((e) => e.type === 'miss')).toBe(true);
    });
    it(`jabbing a ${kind}: ${row.jab}`, () => {
      const { w, enemy } = facing(kind);
      play(w, 0.2, hold({}, attack)); // one jab
      expect(hurt(enemy)).toBe(row.jab === 'hurts' ? TUNE.unicorn.jabDamage : 0);
      if (row.jab === 'bounces off') expect(w.events.some((e) => e.type === 'clink')).toBe(true);
    });
  }

  it('a Stomp cracks a beetle shell, and then the horn works', () => {
    const { w, enemy } = facing('beetle');
    play(w, 0.6, hold(special));
    expect(enemy.cracked).toBe(true);
    const before = enemy.hp;
    play(w, 0.2, hold({}, attack));
    expect(before - enemy.hp).toBe(TUNE.unicorn.jabDamage);
  });

  it('the horn grounds a wasp, the T-Rex can then bite it, and it takes off again later', () => {
    const { w, enemy } = facing('wasp');
    expect(w.isAirborne(enemy)).toBe(true);
    play(w, 0.2, hold({}, attack));
    expect(w.isAirborne(enemy)).toBe(false);
    const before = enemy.hp;
    enemy.hp = enemy.maxHp = 50; // so it survives to take off again
    play(w, 0.4, hold(attack));
    expect(enemy.hp).toBeLessThan(50);
    expect(before).toBeLessThan(TUNE.wasp.hp);
    play(w, TUNE.groundedTime + 0.5);
    expect(w.isAirborne(enemy)).toBe(true);
  });

  it('a Stomp does nothing to a wasp in the air', () => {
    const { w, enemy } = facing('wasp');
    play(w, 0.6, hold(special));
    expect(hurt(enemy)).toBe(0);
  });

  it('the boss: a Stomp cracks its shell for a while, then it hardens again', () => {
    const { w, enemy } = facing('boss');
    play(w, 0.6, hold(special));
    expect(enemy.cracked).toBe(true);
    const before = enemy.hp;
    play(w, 0.2, hold({}, attack)); // the horn gets through now
    expect(before - enemy.hp).toBe(TUNE.unicorn.jabDamage);
    play(w, TUNE.boss.shellTime + 0.5);
    expect(enemy.cracked).toBe(false);
    expect(w.shelled(enemy)).toBe(true);
  });

  it('the T-Rex stands still while winding up a Stomp', () => {
    const w = quietWorld();
    const rex = w.heroes[0];
    w.step(dt, hold(special)(w));
    const x = rex.x;
    play(w, TUNE.trex.stompWindup - 0.05, hold({ mx: 1 }));
    expect(rex.x).toBe(x);
  });

  it('being hurt gives a moment when nothing else can hurt you', () => {
    const w = quietWorld();
    const rex = w.heroes[0];
    w.hurtHero(rex, 1, rex.x + 10, rex.y);
    w.hurtHero(rex, 1, rex.x + 10, rex.y);
    expect(rex.hp).toBe(rex.maxHp - 1);
    play(w, TUNE.hurtInvulnerable + 0.1);
    w.hurtHero(rex, 1, rex.x + 10, rex.y);
    expect(rex.hp).toBe(rex.maxHp - 2);
  });
});

// ---------------------------------------------------------------------------

const withLock = (type: LockType) => {
  const level = findLevel(`a ${type} lock`, (l) => l.locks.some((k) => k.type === type));
  const w = new World(level);
  w.enemies.length = 0;
  return { w, lock: level.locks.find((k) => k.type === type)! };
};
/** The squares of the map that belong to a lock. */
const squaresOf = (w: World, lockId: number) => {
  const out: { x: number; y: number; i: number }[] = [];
  w.level.tag.forEach((tag, i) => { if (tag === lockId) out.push({ x: ((i % w.cols) + 0.5) * TILE, y: (Math.floor(i / w.cols) + 0.5) * TILE, i }); });
  return out;
};
/** Both animals try everything they have, standing beside (x, y). `who` picks which of them is there. */
function tryEverything(w: World, who: 0 | 1, x: number, y: number, seconds = 5) {
  const h = w.heroes[who];
  putNear(w, h, x, y);
  let t = 0;
  play(w, seconds, () => {
    t += dt;
    // Alternate the two buttons, standing still (so the Unicorn takes off and lands on the spot).
    const mine = { ...noInput(), attack: Math.floor(t * 2) % 2 === 0, special: Math.floor(t * 2) % 2 === 1 };
    return who === 0 ? [mine, noInput()] : [noInput(), mine];
  });
}

/** One row per kind of lock: who opens it, and proof that the other cannot. */
const LOCKS: Record<LockType, () => void> = {
  boulder: () => {
    const { w, lock } = withLock('boulder');
    const rocks = squaresOf(w, lock.id).filter((s) => w.tiles[s.i] === T.Boulder);
    expect(rocks.length).toBeGreaterThan(0);
    tryEverything(w, 1, rocks[0].x, rocks[0].y); // the Unicorn gets nowhere
    expect(rocks.every((s) => w.tiles[s.i] === T.Boulder)).toBe(true);
    const rex = w.heroes[0];
    putNear(w, rex, rocks[0].x, rocks[0].y);
    play(w, 1, hold(attack)); // nor does a Chomp
    expect(rocks.every((s) => w.tiles[s.i] === T.Boulder)).toBe(true);
    for (let i = 0; i < 6 && !w.opened[lock.id]; i++) { // Stomp, moving along if the row is long
      const left = rocks.find((s) => w.tiles[s.i] === T.Boulder)!;
      putNear(w, rex, left.x, left.y);
      rex.spCd = 0;
      play(w, 0.6, hold(special));
    }
    expect(w.opened[lock.id]).toBe(true);
    expect(rocks.every((s) => w.tiles[s.i] === T.Floor)).toBe(true);
  },
  vines: () => {
    const { w, lock } = withLock('vines');
    const vines = squaresOf(w, lock.id).filter((s) => w.tiles[s.i] === T.Vine);
    expect(vines.length).toBeGreaterThan(0);
    tryEverything(w, 1, vines[0].x, vines[0].y);
    expect(vines.every((s) => w.tiles[s.i] === T.Vine)).toBe(true);
    const rex = w.heroes[0];
    putNear(w, rex, vines[0].x, vines[0].y);
    play(w, 1, hold(special)); // a Stomp does not clear vines
    expect(vines.every((s) => w.tiles[s.i] === T.Vine)).toBe(true);
    for (let i = 0; i < 8 && !w.opened[lock.id]; i++) {
      const left = vines.find((s) => w.tiles[s.i] === T.Vine)!;
      putNear(w, rex, left.x, left.y);
      play(w, 0.7, hold(attack));
    }
    expect(w.opened[lock.id]).toBe(true);
    expect(vines.every((s) => w.tiles[s.i] === T.Floor)).toBe(true);
  },
  ice: () => {
    const { w, lock } = withLock('ice');
    const ice = squaresOf(w, lock.id).filter((s) => w.tiles[s.i] === T.Ice);
    expect(ice.length).toBeGreaterThan(0);
    tryEverything(w, 0, ice[0].x, ice[0].y); // the T-Rex bites and stomps for nothing
    expect(ice.every((s) => w.tiles[s.i] === T.Ice)).toBe(true);
    const uni = w.heroes[1];
    putNear(w, uni, ice[0].x, ice[0].y);
    const room = w.roomOf(uni);
    play(w, 1.5, hold({}, { special: true, mx: Math.sign(ice[0].x - uni.x), my: Math.sign(ice[0].y - uni.y) })); // nor can it be flown over
    play(w, 0.5);
    expect(w.roomOf(uni)).toBe(room);
    expect(ice.every((s) => w.tiles[s.i] === T.Ice)).toBe(true);
    for (let i = 0; i < 8 && !w.opened[lock.id]; i++) { // the horn shatters it, one square at a time
      const left = ice.find((s) => w.tiles[s.i] === T.Ice)!;
      putNear(w, uni, left.x, left.y);
      uni.flying = false; uni.atkCd = 0;
      play(w, 0.5, hold({}, attack));
    }
    expect(w.opened[lock.id]).toBe(true);
    expect(ice.every((s) => w.tiles[s.i] === T.Floor)).toBe(true);
  },
  block: () => {
    const { w, lock } = withLock('block');
    const blocks = squaresOf(w, lock.id).filter((s) => w.tiles[s.i] === T.Block);
    expect(blocks.length).toBeGreaterThan(0);
    tryEverything(w, 1, blocks[0].x, blocks[0].y); // the Unicorn's horn and wings get nowhere
    tryEverything(w, 0, blocks[0].x, blocks[0].y); // and the T-Rex's bite and Stomp do nothing either
    expect(blocks.every((s) => w.tiles[s.i] === T.Block)).toBe(true);
    const toward = (h: { x: number; y: number }, s: { x: number; y: number }) => { const d = Math.hypot(s.x - h.x, s.y - h.y) || 1; return { mx: (s.x - h.x) / d, my: (s.y - h.y) / d }; };
    // The Unicorn leaning on one does nothing, and it cannot fly over.
    const uni = w.heroes[1];
    putNear(w, uni, blocks[0].x, blocks[0].y);
    const room = w.roomOf(uni);
    play(w, 1.5, () => [noInput(), { ...noInput(), ...toward(uni, blocks[0]) }]);
    play(w, 1.5, () => [noInput(), { ...noInput(), special: true, ...toward(uni, blocks[0]) }]);
    play(w, 0.5);
    expect(w.roomOf(uni)).toBe(room);
    expect(blocks.every((s) => w.tiles[s.i] === T.Block)).toBe(true);
    // The T-Rex walks into each one and keeps pushing.
    const rex = w.heroes[0];
    for (let i = 0; i < 8 && !w.opened[lock.id]; i++) {
      const left = blocks.find((s) => w.tiles[s.i] === T.Block)!;
      putNear(w, rex, left.x, left.y);
      play(w, 0.2, () => [{ ...noInput(), ...toward(rex, left) }, noInput()]);
      expect(w.tiles[left.i]).toBe(T.Block); // not at a touch: it takes a proper shove
      play(w, TUNE.push.time + 0.3, () => [{ ...noInput(), ...toward(rex, left) }, noInput()]);
    }
    expect(w.opened[lock.id]).toBe(true);
    expect(blocks.every((s) => w.tiles[s.i] === T.Floor)).toBe(true);
  },
  river: () => {
    const { w, lock } = withLock('river');
    const crystal = w.crystals.find((c) => c.lock === lock.id)!;
    const bridge = squaresOf(w, lock.id).filter((s) => w.tiles[s.i] === T.Bridge);
    expect(bridge.length).toBeGreaterThan(0);
    expect(solidTile(T.Bridge, 'ground')).toBe(true); // an unbuilt bridge is just water to a walker
    tryEverything(w, 0, crystal.x, crystal.y); // even if the T-Rex could get there, it cannot work the crystal
    expect(crystal.active).toBe(false);
    const uni = w.heroes[1];
    putNear(w, uni, crystal.x, crystal.y);
    play(w, 0.3, hold({}, attack));
    expect(crystal.active).toBe(true);
    expect(w.opened[lock.id]).toBe(true);
    expect(bridge.every((s) => w.tiles[s.i] === T.Planks)).toBe(true);
    expect(solidTile(T.Planks, 'ground')).toBe(false);
  },
  plates: () => {
    const { w, lock } = withLock('plates');
    const [rex, uni] = w.heroes;
    const heavy = w.plates.find((p) => p.lock === lock.id && p.heavy)!, light = w.plates.find((p) => p.lock === lock.id && !p.heavy)!;
    const gate = squaresOf(w, lock.id).filter((s) => w.tiles[s.i] === T.Gate);
    expect(gate.length).toBeGreaterThan(0);
    const stand = (h: typeof rex, p: { x: number; y: number }) => { h.x = p.x; h.y = p.y; h.safeX = p.x; h.safeY = p.y; };
    // The Unicorn is too light for the wide plate.
    stand(uni, heavy);
    play(w, 0.2);
    expect(heavy.down).toBe(false);
    // The T-Rex on the wide plate alone is not enough.
    stand(rex, heavy); stand(uni, w.level.start[1]);
    play(w, 0.2);
    expect(heavy.down).toBe(true);
    expect(w.opened[lock.id]).toBe(false);
    // Hovering over the small plate does not press it; standing on it does.
    stand(uni, light);
    play(w, 0.3, hold({}, special));
    expect(uni.flying).toBe(true);
    expect(w.opened[lock.id]).toBe(false);
    play(w, 0.3);
    expect(w.opened[lock.id]).toBe(true);
    expect(gate.every((s) => w.tiles[s.i] === T.Floor)).toBe(true);
    // The gate stays open after they step off.
    stand(rex, w.level.start[0]); stand(uni, w.level.start[1]);
    play(w, 0.5);
    expect(gate.every((s) => w.tiles[s.i] === T.Floor)).toBe(true);
  },
};

describe('locks', () => {
  for (const type of Object.keys(LOCKS) as LockType[]) it(`${type}: only the right animal opens it`, LOCKS[type]);
});

describe('water', () => {
  const pond = () => {
    // A water square with ground directly to its left and more water to its right.
    const shoreAt = (l: Level) => l.tiles.findIndex((t, i) => t === T.Water && l.tiles[i - 1] === T.Floor && l.tiles[i - 2] === T.Floor && l.tiles[i + 1] === T.Water);
    const level = findLevel('a pond', (l) => shoreAt(l) >= 0);
    const w = new World(level);
    w.enemies.length = 0;
    const i = shoreAt(level);
    return { w, shore: { x: ((i % w.cols) - 0.5) * TILE, y: (Math.floor(i / w.cols) + 0.5) * TILE } };
  };

  it('stops both animals on foot', () => {
    for (const who of [0, 1]) {
      const { w, shore } = pond();
      const h = w.heroes[who];
      h.x = shore.x; h.y = shore.y;
      play(w, 1.5, who === 0 ? hold({ mx: 1 }) : hold({}, { mx: 1 }));
      expect(h.x).toBeLessThan(shore.x + TILE / 2); // still on the bank
    }
  });

  it('is crossed by flying, and landing in it costs a heart and puts the Unicorn back on shore', () => {
    const { w, shore } = pond();
    const uni = w.heroes[1];
    uni.x = shore.x; uni.y = shore.y; uni.safeX = shore.x; uni.safeY = shore.y;
    play(w, 0.35, hold({}, { mx: 1, special: true }));
    expect(uni.flying).toBe(true);
    expect(uni.x).toBeGreaterThan(shore.x + TILE * 0.9); // out over the water
    play(w, 0.1); // let go of the button
    expect(uni.flying).toBe(false);
    expect(w.events.some((e) => e.type === 'splash')).toBe(true);
    expect(uni.hp).toBe(uni.maxHp - 1);
    expect(Math.hypot(uni.x - shore.x, uni.y - shore.y)).toBeLessThan(TILE);
  });

  it('flying runs out, and has to recharge before taking off again', () => {
    const w = quietWorld();
    const uni = w.heroes[1];
    play(w, w.flyTime(uni) + 0.3, hold({}, special));
    expect(uni.flying).toBe(false);
    expect(uni.stamina).toBeLessThan(0.2);
    play(w, 0.1, hold({}, special));
    expect(uni.flying).toBe(false); // not enough puff yet
  });
});

// ---------------------------------------------------------------------------

const levelWith = (goal: ObjectiveType): Level => findLevel(`the goal "${goal}"`, (l) => l.objective === goal);
/** Walk both animals onto the way out and say whether the level was won. */
function bothOnExit(w: World): boolean {
  for (const h of w.heroes) { h.x = w.level.exit.x; h.y = w.level.exit.y; h.safeX = h.x; h.safeY = h.y; }
  play(w, 0.1);
  return w.status === 'won';
}
/** Beat every enemy the way the rules do (so gems and fight rooms behave normally). */
const beatAll = (w: World, only?: EnemyKind) => { for (const e of w.enemies) if (!only || e.kind === only) e.hp = 0; };

/** One row per kind of goal: it is not done at the start, and this is what finishes it. */
const GOALS: Record<ObjectiveType, (w: World) => void> = {
  clear: (w) => { beatAll(w); },
  eggs: (w) => {
    expect(w.eggs.length).toBeGreaterThan(0);
    w.enemies.length = 0;
    for (const egg of w.eggs) { w.heroes[0].x = egg.x; w.heroes[0].y = egg.y; play(w, 0.05); }
    expect(w.eggs.every((e) => e.taken)).toBe(true);
  },
  beacons: (w) => {
    expect(w.beacons.length).toBeGreaterThan(0);
    w.enemies.length = 0;
    const [rex, uni] = w.heroes;
    const tryAt = (who: 0 | 1, b: { x: number; y: number }) => {
      const h = w.heroes[who];
      putNear(w, h, b.x, b.y); h.spCd = 0;
      play(w, 1.2, who === 0 ? hold(attack) : hold({}, attack));
      play(w, 0.8, who === 0 ? hold(special) : hold({}, special));
      play(w, 0.2);
    };
    const drums = w.beacons.filter((b) => b.kind === 'stomp'), lanterns = w.beacons.filter((b) => b.kind === 'jab');
    // The wrong animal first: nothing the Unicorn does wakes a stone drum...
    for (const b of drums) tryAt(1, b);
    expect(drums.some((b) => b.lit), 'a drum was woken by the unicorn').toBe(false);
    // ...and nothing the T-Rex does lights a lantern.
    const litBefore = lanterns.map((b) => b.lit);
    for (const b of lanterns) tryAt(0, b);
    expect(lanterns.map((b) => b.lit), 'a lantern was lit by the T-Rex').toEqual(litBefore);
    // Then the right one.
    for (const b of drums) { putNear(w, rex, b.x, b.y); rex.spCd = 0; play(w, 0.8, hold(special)); expect(b.lit).toBe(true); }
    for (const b of lanterns) { putNear(w, uni, b.x, b.y); uni.atkCd = 0; play(w, 0.5, hold({}, attack)); expect(b.lit).toBe(true); }
  },
  boss: (w) => {
    expect(w.enemies.some((e) => e.kind === 'boss')).toBe(true);
    beatAll(w, 'boss');
  },
};

describe('goals', () => {
  for (const goal of Object.keys(GOALS) as ObjectiveType[]) {
    it(`${goal}: the way out opens only once it is done, and both must stand on it`, () => {
      const w = new World(levelWith(goal));
      play(w, 0.1);
      expect(w.exitOpen).toBe(false);
      expect(bothOnExit(new World(levelWith(goal)))).toBe(false); // standing on a shut exit does nothing
      GOALS[goal](w);
      play(w, 0.1);
      expect(w.exitOpen).toBe(true);
      expect(w.events.some((e) => e.type === 'exitOpen')).toBe(true);
      // One animal on the pad is not enough.
      const [rex, uni] = w.heroes;
      rex.x = w.level.exit.x; rex.y = w.level.exit.y;
      uni.x = w.level.start[1].x; uni.y = w.level.start[1].y;
      play(w, 0.2);
      expect(w.status).toBe('play');
      expect(bothOnExit(w)).toBe(true);
    });
  }

  it('every mission has each kind of goal once, with the boss last', () => {
    for (let seed = 1; seed <= 30; seed++) {
      expect(objectiveFor(seed, 1)).toBe('clear');
      expect(objectiveFor(seed, 5)).toBe('boss');
      expect([2, 3, 4].map((i) => objectiveFor(seed, i)).sort()).toEqual(['beacons', 'clear', 'eggs']);
    }
  });

  it('a ghost does not hold up the finish: the one still standing can leave', () => {
    const w = new World(levelWith('clear'));
    beatAll(w);
    play(w, 0.1);
    const [rex, uni] = w.heroes;
    uni.inv = 0; w.hurtHero(uni, 99, uni.x, uni.y);
    rex.x = w.level.exit.x; rex.y = w.level.exit.y;
    play(w, 0.2);
    expect(w.status).toBe('won');
  });
});

describe('fight rooms', () => {
  const arena = () => {
    const level = findLevel('a fight room with two doorways', (l) => l.rooms.some((r) => r.arena && l.spawns.some((s) => s.room === r.id) && r.doors.some((i) => l.tiles[i] === T.Floor)));
    const w = new World(level);
    const room = level.rooms.find((r) => r.arena && level.spawns.some((s) => s.room === r.id) && r.doors.some((i) => level.tiles[i] === T.Floor))!;
    const mid = { x: (room.x0 + 7.5) * TILE, y: (room.y0 + 5.5) * TILE };
    return { w, room, mid };
  };
  const enter = (w: World, who: number, mid: { x: number; y: number }) => { const h = w.heroes[who]; putNear(w, h, mid.x, mid.y); h.inv = 999; };

  it('shut their doors only when both animals are inside, and open when the room is clear', () => {
    const { w, room, mid } = arena();
    const open = room.doors.filter((i) => w.tiles[i] === T.Floor);
    enter(w, 0, mid);
    play(w, 0.2);
    expect(w.arenas[room.id]).toBe('idle'); // one animal in: nothing yet
    enter(w, 1, mid);
    play(w, 0.2);
    expect(w.arenas[room.id]).toBe('locked');
    expect(open.every((i) => w.tiles[i] === T.Gate)).toBe(true);
    expect(w.enemies.filter((e) => e.room === room.id).every((e) => e.awake)).toBe(true);
    for (const e of w.enemies) if (e.room === room.id) e.hp = 0;
    play(w, 0.2);
    expect(w.arenas[room.id]).toBe('done');
    expect(open.every((i) => w.tiles[i] === T.Floor)).toBe(true);
  });

  it('pull a ghost in beside its partner rather than leaving it outside', () => {
    const { w, room, mid } = arena();
    const [rex, uni] = w.heroes;
    uni.inv = 0; w.hurtHero(uni, 99, uni.x, uni.y);
    const warp = uni.warp;
    enter(w, 0, mid);
    play(w, 0.2);
    expect(w.arenas[room.id]).toBe('locked');
    expect(w.roomOf(uni)).toBe(room.id);
    expect(uni.warp).toBeGreaterThan(warp); // online play relies on this to accept the move
    expect(rex.state).toBe('alive');
  });
});

describe('the red warning circle', () => {
  // play.ts draws these exact numbers; if a bite ever reaches further than its circle, the game is lying to the player.
  it('a beetle bite never reaches past its circle', () => {
    const w = quietWorld();
    const rex = w.heroes[0];
    const beetle = w.spawn('beetle', rex.x + 50, rex.y, w.roomOf(rex));
    beetle.awake = true;
    w.step(dt, idle(w));
    expect(beetle.state).toBe('windup');
    rex.x = beetle.x + TUNE.beetle.reach + 2; // just outside
    play(w, TUNE.beetle.windup + 0.1);
    expect(rex.hp).toBe(rex.maxHp);
  });

  it('a plant snap never reaches past its circle', () => {
    const w = quietWorld();
    const rex = w.heroes[0];
    const plant = w.spawn('plant', rex.x + 60, rex.y, w.roomOf(rex));
    plant.awake = true;
    w.step(dt, idle(w));
    expect(plant.state).toBe('windup');
    rex.x = plant.x + TUNE.plant.biteRadius + 2;
    play(w, TUNE.plant.windup + 0.1);
    expect(rex.hp).toBe(rex.maxHp);
  });
});

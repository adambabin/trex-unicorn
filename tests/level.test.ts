// Checks on the level generator: every level it hands out must be finishable by the
// pair and by neither animal alone, and the same seed must always give the same level.
import { describe, expect, it } from 'vitest';
import { JUNGLE_ROOMS, SNOW_ROOMS, VOLCANO_ROOMS, ENTRANCE_ROOM, BOSS_ROOM, ROOM_H, ROOM_W, T, checkLevel, explore, generateLevel } from '../src/sim/level';

describe('room templates', () => {
  it('are all the right size', () => {
    for (const room of [...JUNGLE_ROOMS, ...SNOW_ROOMS, ...VOLCANO_ROOMS, ENTRANCE_ROOM, BOSS_ROOM]) {
      expect(room.length).toBe(ROOM_H);
      for (const row of room) expect(row.length).toBe(ROOM_W);
    }
  });
});

describe('level generator', () => {
  it('gives the same level for the same seed', () => {
    const a = generateLevel(1234, 3), b = generateLevel(1234, 3);
    expect(Array.from(a.tiles)).toEqual(Array.from(b.tiles));
    expect(a.spawns).toEqual(b.spawns);
    expect(generateLevel(1235, 3).tiles).not.toEqual(a.tiles);
  });

  it('passes the checker for 60 missions of five levels', () => {
    const stats: Record<string, number> = {};
    let worst = 0;
    for (let seed = 1; seed <= 60; seed++) {
      for (let index = 1; index <= 5; index++) {
        const l = generateLevel(seed, index);
        const c = checkLevel(l);
        expect(c.ok, `seed ${seed} level ${index}: ${c.reason}`).toBe(true);
        worst = Math.max(worst, l.attempt);
        for (const k of l.locks) stats[k.type] = (stats[k.type] || 0) + 1;
        stats['obj:' + l.objective] = (stats['obj:' + l.objective] || 0) + 1;
        // Neither animal can get to the exit without the other.
        const rex = explore(l, { trex: true, unicorn: false }), uni = explore(l, { trex: false, unicorn: true });
        const ei = Math.floor(l.exit.y / 48) * l.w + Math.floor(l.exit.x / 48);
        expect(rex.rex[ei]).toBeFalsy();
        expect(uni.uni[ei]).toBeFalsy();
      }
    }
    console.log('most retries', worst, stats);
  });

  it('passes the checker on the harder tiers, with more enemies', () => {
    for (const tier of [2, 3]) {
      let more = 0, base = 0;
      for (let seed = 1; seed <= 25; seed++) {
        for (let index = 1; index <= 5; index++) {
          const l = generateLevel(seed, index, tier);
          const c = checkLevel(l);
          expect(c.ok, `tier ${tier} seed ${seed} level ${index}: ${c.reason}`).toBe(true);
          more += l.budget; base += generateLevel(seed, index).budget;
          // Wasps turn up from the first level on a harder tier.
          if (index === 1) expect(l.spawns.some((s) => s.kind === 'wasp'), `tier ${tier} seed ${seed}`).toBe(true);
        }
      }
      expect(more).toBeGreaterThan(base * (tier === 2 ? 1.15 : 1.3));
    }
  });

  it('builds Snow levels that pass the checker, with ice walls among the locks', () => {
    const stats: Record<string, number> = {};
    let worst = 0;
    for (let seed = 1; seed <= 40; seed++) {
      for (let index = 1; index <= 5; index++) {
        const l = generateLevel(seed, index, 1, 0, 'snow');
        const c = checkLevel(l);
        expect(c.ok, `snow seed ${seed} level ${index}: ${c.reason}`).toBe(true);
        expect(l.biome).toBe('snow');
        worst = Math.max(worst, l.attempt);
        for (const k of l.locks) stats[k.type] = (stats[k.type] || 0) + 1;
        // Every square of an ice wall belongs to its lock, and neither animal gets out alone.
        l.tiles.forEach((t, i) => { if (t === T.Ice) expect(l.locks[l.tag[i]]?.type).toBe('ice'); });
        const rex = explore(l, { trex: true, unicorn: false }), uni = explore(l, { trex: false, unicorn: true });
        const ei = Math.floor(l.exit.y / 48) * l.w + Math.floor(l.exit.x / 48);
        expect(rex.rex[ei]).toBeFalsy();
        expect(uni.uni[ei]).toBeFalsy();
      }
    }
    console.log('snow: most retries', worst, stats);
    expect(stats.ice).toBeGreaterThan(20);
    expect(stats.river).toBeGreaterThan(20);
  });

  it('builds Volcano levels that pass the checker, with stone blocks among the locks', () => {
    const stats: Record<string, number> = {};
    let worst = 0;
    for (let seed = 1; seed <= 40; seed++) {
      for (let index = 1; index <= 5; index++) {
        const l = generateLevel(seed, index, 1, 0, 'volcano');
        const c = checkLevel(l);
        expect(c.ok, `volcano seed ${seed} level ${index}: ${c.reason}`).toBe(true);
        expect(l.biome).toBe('volcano');
        worst = Math.max(worst, l.attempt);
        for (const k of l.locks) stats[k.type] = (stats[k.type] || 0) + 1;
        l.tiles.forEach((t, i) => { if (t === T.Block) expect(l.locks[l.tag[i]]?.type).toBe('block'); });
        // No Snow things here: no ice walls, no slippery ice, no wind. (The Volcano's own ground, 3 and 4, is fire vents and falling rocks.)
        expect(l.tiles.includes(T.Ice)).toBe(false);
        expect(l.ground.some((g) => g === 1 || g === 2)).toBe(false);
        const rex = explore(l, { trex: true, unicorn: false }), uni = explore(l, { trex: false, unicorn: true });
        const ei = Math.floor(l.exit.y / 48) * l.w + Math.floor(l.exit.x / 48);
        expect(rex.rex[ei]).toBeFalsy();
        expect(uni.uni[ei]).toBeFalsy();
      }
    }
    console.log('volcano: most retries', worst, stats);
    expect(stats.block).toBeGreaterThan(20);
    expect(stats.boulder + stats.vines).toBeGreaterThan(20);
  });

  it('keeps the two biomes apart: no ice in the jungle, and different layouts for the same seed', () => {
    for (let seed = 1; seed <= 20; seed++) {
      const jungle = generateLevel(seed, 3);
      expect(jungle.biome).toBe('jungle');
      expect(jungle.locks.some((k) => k.type === 'ice')).toBe(false);
      expect(jungle.tiles.includes(T.Ice)).toBe(false);
      expect(jungle.tiles.includes(T.Block)).toBe(false);
      expect(generateLevel(seed, 3, 1, 0, 'snow').tiles.includes(T.Block)).toBe(false);
      expect(generateLevel(seed, 3, 1, 0, 'volcano').tiles).not.toEqual(jungle.tiles);
      expect(generateLevel(seed, 3, 1, 0, 'snow').tiles).not.toEqual(jungle.tiles);
    }
  });

  it('makes later levels bigger and harder', () => {
    const one = generateLevel(7, 1), four = generateLevel(7, 4), five = generateLevel(7, 5);
    expect(four.rooms.length).toBeGreaterThan(one.rooms.length);
    expect(four.budget).toBeGreaterThan(one.budget);
    expect(five.objective).toBe('boss');
    expect(five.spawns.some((s) => s.kind === 'boss')).toBe(true);
  });
});

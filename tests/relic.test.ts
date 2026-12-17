// The relics on the boss level: where they are, who can fetch them, and what they do.
import { describe, expect, it } from 'vitest';
import { botInput } from '../src/sim/bot';
import { T, TILE, generateLevel } from '../src/sim/level';
import { TUNE, World, noInput } from '../src/sim/world';

const dt = 1 / 60;
const run = (w: World, seconds: number, inputs: (w: World) => ReturnType<typeof noInput>[]) => {
  for (let i = 0; i < Math.round(seconds * 60) && w.status === 'play'; i++) w.step(dt, inputs(w));
};
/** The squares all round a relic. */
const ring = (l: ReturnType<typeof generateLevel>, r: { x: number; y: number }) => {
  const tx = Math.floor(r.x / TILE), ty = Math.floor(r.y / TILE), out: number[] = [];
  for (let oy = -1; oy <= 1; oy++) for (let ox = -1; ox <= 1; ox++) if (ox || oy) out.push(l.tiles[(ty + oy) * l.w + tx + ox]);
  return out;
};

describe('where the relics are', () => {
  it('only the boss level has them: one ringed by water, one by boulders, in different rooms', () => {
    for (let seed = 1; seed <= 60; seed++) {
      for (let index = 1; index <= 4; index++) expect(generateLevel(seed, index).relics).toEqual([]);
      const l = generateLevel(seed, 5);
      expect(l.relics.map((r) => r.kind).sort()).toEqual(['trex', 'unicorn']);
      for (const r of l.relics) {
        expect(ring(l, r).every((t) => t === (r.kind === 'trex' ? T.Water : T.Boulder)), `seed ${seed} ${r.kind}`).toBe(true);
        const room = l.rooms.find((q) => q.id === Math.max(-1, l.cellRoom[Math.floor(r.y / TILE / 12) * 4 + Math.floor(r.x / TILE / 16)]))!;
        expect(room.role === 'entrance' || room.role === 'finale', `seed ${seed}`).toBe(false);
      }
      const [a, b] = l.relics.map((r) => `${Math.floor(r.x / TILE / 16)},${Math.floor(r.y / TILE / 12)}`);
      expect(a).not.toBe(b);
    }
  });
});

describe('fetching them', () => {
  it('the T-Rex cannot reach its own relic, but the Unicorn can fly over and fetch it', () => {
    const w = new World(generateLevel(12, 5));
    w.enemies.length = 0;
    const [rex, uni] = w.heroes;
    const relic = w.relics.find((r) => r.kind === 'trex')!;
    expect(w.stepsTo(rex.x, rex.y, Math.floor(relic.x / TILE), Math.floor(relic.y / TILE), 'ground')).toBe(-1);
    // Put the Unicorn on the bank and let it fly across.
    uni.x = relic.x - 2 * TILE; uni.y = relic.y; uni.safeX = uni.x; uni.safeY = uni.y;
    run(w, 1, () => [noInput(), { ...noInput(), mx: 1, special: true }]);
    expect(relic.taken).toBe(true);
    expect(w.powered(rex)).toBe(true);
    expect(w.powered(uni)).toBe(false);
  });

  it('the Unicorn\'s relic is walled in by boulders until the T-Rex stomps them', () => {
    const w = new World(generateLevel(12, 5));
    w.enemies.length = 0;
    const [rex, uni] = w.heroes;
    const relic = w.relics.find((r) => r.kind === 'unicorn')!;
    const tx = Math.floor(relic.x / TILE), ty = Math.floor(relic.y / TILE);
    expect(w.stepsTo(uni.x, uni.y, tx, ty, 'fly')).toBe(-1);
    rex.x = relic.x; rex.y = relic.y + 2 * TILE; rex.safeX = rex.x; rex.safeY = rex.y;
    run(w, 0.6, () => [{ ...noInput(), special: true }, noInput()]);
    expect(w.tileAt(tx, ty + 1)).toBe(T.Floor);
    run(w, 1, () => [{ ...noInput(), my: -1 }, noInput()]);
    expect(relic.taken).toBe(true);
    expect(w.powered(uni)).toBe(true);
  });

  it('two computer animals pick both up before the boss in most missions', () => {
    let both = 0;
    for (let seed = 1; seed <= 10; seed++) {
      const w = new World(generateLevel(seed, 5));
      const fin = w.level.rooms.find((r) => r.role === 'finale')!.id;
      for (let i = 0; i < 300 * 60 && w.status === 'play' && w.arenas[fin] !== 'locked'; i++) {
        w.step(dt, [botInput(w, 0, { hunt: true }), botInput(w, 1, { hunt: true })]);
      }
      if (w.relics.every((r) => r.taken)) both++;
    }
    expect(both).toBeGreaterThanOrEqual(6);
  });
});

describe('what they do', () => {
  const boss = (powered: boolean) => {
    const w = new World(generateLevel(12, 5));
    w.enemies.length = 0;
    const [rex, uni] = w.heroes;
    if (powered) for (const r of w.relics) r.taken = true;
    const b = w.spawn('boss', rex.x + 100, rex.y, w.roomOf(rex));
    b.hp = b.maxHp = 500;
    uni.x = rex.x - 200; // out of the way
    return { w, rex, uni, b };
  };

  it('Quake Stomp reaches further and keeps the boss shell cracked twice as long', () => {
    for (const powered of [false, true]) {
      const { w, rex, b } = boss(powered);
      b.x = rex.x + TUNE.trex.stompRadius + b.r + 20; b.stun = 99; // just out of an ordinary Stomp's reach
      w.step(dt, [{ ...noInput(), special: true }, noInput()]);
      run(w, 0.4, () => [noInput(), noInput()]);
      expect(b.cracked).toBe(powered);
      if (powered) expect(b.shell).toBeGreaterThan(TUNE.boss.shellTime);
    }
  });

  it('Tail Sweep: a powered bite knocks a flying wasp down', () => {
    for (const powered of [false, true]) {
      const { w, rex, b } = boss(powered);
      w.enemies = w.enemies.filter((e) => e !== b);
      const wasp = w.spawn('wasp', rex.x + 60, rex.y, w.roomOf(rex));
      w.step(dt, [{ ...noInput(), attack: true }, noInput()]);
      run(w, 0.2, () => [noInput(), noInput()]);
      expect(wasp.hp < wasp.maxHp, `powered ${powered}`).toBe(powered);
      expect(wasp.grounded > 0, `powered ${powered}`).toBe(powered);
    }
  });

  it('Rainbow Horn: jabs hit harder', () => {
    const hits: number[] = [];
    for (const powered of [false, true]) {
      const { w, uni, b } = boss(powered);
      b.cracked = true; b.shell = 99; b.x = uni.x + 70; b.y = uni.y; b.stun = 99;
      const before = b.hp;
      w.step(dt, [noInput(), { ...noInput(), attack: true }]);
      run(w, 0.1, () => [noInput(), noInput()]);
      hits.push(before - b.hp);
    }
    expect(hits[1]).toBe(hits[0] + TUNE.relic.hornBonus);
  });
});

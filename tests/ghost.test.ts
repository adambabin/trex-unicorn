// The ghost helper and the rescue shrine, with no screen.
import { describe, expect, it } from 'vitest';
import { botInput } from '../src/sim/bot';
import { generateLevel } from '../src/sim/level';
import { Hero, TUNE, World, noInput } from '../src/sim/world';

const dt = 1 / 60;
function run(w: World, seconds: number, inputs: (w: World) => ReturnType<typeof noInput>[]) {
  for (let i = 0; i < seconds * 60 && w.status === 'play'; i++) w.step(dt, inputs(w));
}
/** Take every heart off an animal the way an enemy would. */
function makeGhost(w: World, h: Hero) {
  h.inv = 0;
  w.hurtHero(h, 99, h.x, h.y);
  expect(h.state).toBe('ghost');
}
const quiet = (w: World) => { w.enemies.length = 0; };

describe('running out of hearts', () => {
  it('turns an animal into a ghost that cannot be hurt', () => {
    const w = new World(generateLevel(3, 1));
    const rex = w.heroes[0];
    makeGhost(w, rex);
    expect(rex.wentOut).toBe(true);
    w.hurtHero(rex, 5, rex.x + 10, rex.y);
    expect(rex.state).toBe('ghost');
    expect(w.status).toBe('play');
  });

  it('loses the level only when both are ghosts', () => {
    const w = new World(generateLevel(3, 1));
    makeGhost(w, w.heroes[0]);
    w.step(dt, [noInput(), noInput()]);
    expect(w.status).toBe('play');
    makeGhost(w, w.heroes[1]);
    w.step(dt, [noInput(), noInput()]);
    expect(w.status).toBe('lost');
  });

  it(`brings a ghost back beside its partner after ${TUNE.ghostTime} seconds, as often as needed`, () => {
    const w = new World(generateLevel(3, 1));
    quiet(w);
    const [rex, uni] = w.heroes;
    for (let time = 0; time < 3; time++) {
      makeGhost(w, uni);
      run(w, TUNE.ghostTime - 0.5, () => [noInput(), noInput()]);
      expect(uni.state).toBe('ghost');
      run(w, 1, () => [noInput(), noInput()]);
      expect(uni.state).toBe('alive');
      expect(uni.hp).toBe(uni.maxHp);
      expect(Math.hypot(uni.x - rex.x, uni.y - rex.y)).toBeLessThan(120);
    }
  });

  it('loses the level if the partner falls before the ghost is back', () => {
    const w = new World(generateLevel(3, 1));
    quiet(w);
    makeGhost(w, w.heroes[1]);
    run(w, TUNE.ghostTime - 2, () => [noInput(), noInput()]);
    makeGhost(w, w.heroes[0]);
    w.step(dt, [noInput(), noInput()]);
    expect(w.status).toBe('lost');
  });
});

describe('a ghost', () => {
  it('spooks a beetle so the horn can hurt it', () => {
    const w = new World(generateLevel(3, 1));
    quiet(w);
    const [rex, uni] = w.heroes;
    const beetle = w.spawn('beetle', uni.x + 90, uni.y, w.roomOf(uni));
    beetle.stun = 99; // keep it still
    const jab = { ...noInput(), attack: true };
    run(w, 1, () => [noInput(), jab]);
    expect(beetle.hp).toBe(beetle.maxHp); // shell on: the horn bounces off
    makeGhost(w, rex);
    rex.x = beetle.x; rex.y = beetle.y + 40; rex.atkCd = 0;
    w.step(dt, [{ ...noInput(), attack: true }, noInput()]);
    expect(beetle.spook).toBeGreaterThan(0);
    run(w, 1, () => [noInput(), jab]);
    expect(beetle.hp).toBeLessThan(beetle.maxHp);
  });

  it('spooks a wasp so the T-Rex can bite it', () => {
    const w = new World(generateLevel(3, 1));
    quiet(w);
    const [rex, uni] = w.heroes;
    const wasp = w.spawn('wasp', rex.x + 70, rex.y, w.roomOf(rex));
    wasp.stun = 99;
    expect(w.isAirborne(wasp)).toBe(true);
    makeGhost(w, uni);
    uni.x = wasp.x; uni.y = wasp.y + 30; uni.atkCd = 0;
    w.step(dt, [noInput(), { ...noInput(), attack: true }]);
    expect(w.isAirborne(wasp)).toBe(false);
    run(w, 0.5, () => [{ ...noInput(), attack: true }, noInput()]);
    expect(wasp.hp).toBeLessThan(wasp.maxHp);
  });

  it('cannot hurt anything itself', () => {
    const w = new World(generateLevel(3, 1));
    quiet(w);
    const rex = w.heroes[0];
    const plant = w.spawn('plant', rex.x + 60, rex.y, w.roomOf(rex));
    makeGhost(w, rex);
    run(w, 3, () => [{ ...noInput(), attack: true, special: true }, noInput()]);
    expect(plant.hp).toBe(plant.maxHp);
  });

  it('slowly breaks a boulder by haunting it', () => {
    // Find a level with a boulder lock.
    let w: World | null = null;
    for (let seed = 1; seed < 40 && !w; seed++) {
      const l = generateLevel(seed, 2);
      if (l.locks.some((k) => k.type === 'boulder')) w = new World(l);
    }
    const world = w!;
    quiet(world);
    const rex = world.heroes[0];
    makeGhost(world, rex);
    const before = world.squares(5).length; // 5 = T.Boulder
    expect(before).toBeGreaterThan(0);
    const b = world.squares(5)[0];
    rex.x = b.x; rex.y = b.y; // a ghost may float anywhere it is put
    run(world, TUNE.ghost.hauntTime - 0.5, () => [{ ...noInput(), special: true }, noInput()]);
    expect(world.squares(5).length).toBe(before); // not yet
    run(world, 1, () => [{ ...noInput(), special: true }, noInput()]);
    expect(world.squares(5).length).toBeLessThan(before);
  });
});

describe('the rescue shrine', () => {
  it('brings a ghost back early, every time', () => {
    const w = new World(generateLevel(3, 1));
    quiet(w);
    const [rex, uni] = w.heroes;
    rex.x = w.level.shrine.x; rex.y = w.level.shrine.y;
    for (let time = 0; time < 2; time++) {
      makeGhost(w, uni);
      run(w, TUNE.shrineTime - 0.5, () => [noInput(), noInput()]);
      expect(uni.state).toBe('ghost');
      run(w, 1, () => [noInput(), noInput()]);
      expect(uni.state).toBe('alive');
      expect(uni.hp).toBe(uni.maxHp);
    }
  });
});

describe('one living animal and one ghost', () => {
  // The ghost is kept a ghost to the end here (its timer never runs out and the shrine is moved off the map).
  for (const ghostIdx of [0, 1]) {
    it(`can still finish with a ghost ${ghostIdx ? 'unicorn' : 'T-Rex'}`, () => {
      for (const seed of [1, 2, 3, 11]) {
        for (let index = 1; index <= 4; index++) {
          const w = new World(generateLevel(seed, index));
          makeGhost(w, w.heroes[ghostIdx]);
          w.level.shrine = { x: -9999, y: -9999 };
          const ghost = w.heroes[ghostIdx], live = w.heroes[1 - ghostIdx];
          run(w, 900, (w) => {
            ghost.respawn = 99;
            live.inv = 1; // this test is about whether it is possible, not about how hard it is
            return [botInput(w, 0, { hunt: true }), botInput(w, 1, { hunt: true })];
          });
          const p = w.progress();
          expect(w.status, `seed ${seed} level ${index}: ${p.done}/${p.need}, ${w.enemies.length} enemies left, at ${w.time.toFixed(0)}s`).toBe('won');
        }
      }
    }, 120000);
  }

  it('the computer partner fetches its ghost friend from a nearby shrine', () => {
    const w = new World(generateLevel(3, 1));
    quiet(w);
    const uni = w.heroes[1];
    uni.x = w.level.shrine.x + 100; uni.y = w.level.shrine.y;
    expect(w.canFit(uni.x, uni.y, uni.r, 'fly')).toBe(true);
    makeGhost(w, w.heroes[0]);
    run(w, TUNE.ghostTime - 3, (w) => [noInput(), botInput(w, 1)]);
    expect(w.heroes[0].state).toBe('alive'); // sooner than waiting it out
  });
});

describe('losing a level', () => {
  it('gives a different layout next time, with the same goal', () => {
    const a = generateLevel(7, 3, 1, 0), b = generateLevel(7, 3, 1, 1);
    expect(b.objective).toBe(a.objective);
    expect(Array.from(b.tiles).join('')).not.toBe(Array.from(a.tiles).join(''));
  });
});

// Plays generated levels with two computer partners, with no screen.
import { describe, expect, it } from 'vitest';
import { botInput } from '../src/sim/bot';
import { generateLevel } from '../src/sim/level';
import { T, World, noInput } from '../src/sim/world';
import { SLOW, play } from './helpers';

// `play` also checks after every step that nothing impossible has happened (see helpers.ts).
const run = play;
const bots = (w: World) => [botInput(w, 0, { hunt: true }), botInput(w, 1, { hunt: true })];

describe('two computer partners', () => {
  for (const seed of [1, 2, 3, 11, 12, 13, 14, 15]) {
    for (let index = 1; index <= 5; index++) {
      it(`finish mission ${seed} level ${index}`, () => {
        const l = generateLevel(seed, index);
        const w = new World(l);
        run(w, 600, bots);
        const p = w.progress();
        console.log(`seed ${seed} L${index} ${l.objective} rooms ${l.rooms.length} locks ${l.locks.map((k) => k.type).join(',')}: ${w.status} at ${w.time.toFixed(0)}s (par ${l.par}) went out ${w.heroes.map((h) => h.wentOut)} progress ${p.done}/${p.need} left ${w.enemies.length}`);
        expect(w.status).toBe('won');
      });
    }
  }
});

describe('the Snow biome', () => {
  it('can be finished by two computer partners', () => {
    for (const seed of [1, 2]) {
      for (let index = 1; index <= 5; index++) {
        const w = new World(generateLevel(seed, index, 1, 0, 'snow'));
        run(w, 600, bots);
        expect(w.status, `snow seed ${seed} level ${index}`).toBe('won');
      }
    }
  }, SLOW);

  it('can be finished as either animal with the follow-along partner', () => {
    for (const player of [0, 1]) {
      for (const seed of [5]) {
        for (let index = 1; index <= 5; index++) {
          const w = new World(generateLevel(seed, index, 1, 0, 'snow'));
          run(w, 420, (w) => [botInput(w, 0, { hunt: player === 0 }), botInput(w, 1, { hunt: player === 1 })]);
          expect(w.status, `snow seed ${seed} level ${index} player ${player}`).toBe('won');
        }
      }
    }
  }, SLOW);
});

describe('solo play', () => {
  // A stand-in for the player explores and walks up to obstacles; the other animal is the
  // ordinary follow-along partner the player gets in the real game.
  for (const player of [0, 1]) {
    it(`can be finished as the ${player ? 'unicorn' : 'T-Rex'} with the computer partner`, () => {
      for (const seed of [1, 2, 3, 21, 22, 23]) {
        for (let index = 1; index <= 5; index++) {
          const w = new World(generateLevel(seed, index));
          run(w, 420, (w) => [botInput(w, 0, { hunt: player === 0 }), botInput(w, 1, { hunt: player === 1 })]);
          expect(w.status, `seed ${seed} level ${index}`).toBe('won');
        }
      }
    }, SLOW);
  }
});

describe('the hardest tier', () => {
  it('can still be finished by the pair', () => {
    for (const seed of [4, 5, 6]) {
      for (let index = 1; index <= 5; index++) {
        const w = new World(generateLevel(seed, index, 3));
        run(w, 600, (w) => [botInput(w, 0, { hunt: true }), botInput(w, 1, { hunt: true })]);
        expect(w.status, `seed ${seed} level ${index}`).toBe('won');
      }
    }
  }, 60000);
});

describe('one animal alone', () => {
  it('cannot finish', () => {
    for (const idx of [0, 1]) {
      const w = new World(generateLevel(5, 2));
      run(w, 240, (w) => (idx === 0 ? [botInput(w, 0, { hunt: true }), noInput()] : [noInput(), botInput(w, 1, { hunt: true })]));
      expect(w.status).not.toBe('won');
    }
  });
});

describe('a quiet start', () => {
  it('nobody is hurt when nobody touches the controls', () => {
    for (let seed = 1; seed <= 10; seed++) {
      const w = new World(generateLevel(seed, 3));
      run(w, 20, () => [noInput(), noInput()]);
      expect(w.heroes.map((h) => h.hp)).toEqual(w.heroes.map((h) => h.maxHp));
    }
  });
});

describe('the unicorn partner', () => {
  it('never falls in the water', () => {
    for (const seed of [3, 4, 5, 6, 8, 9, 10]) {
      for (const index of [1, 4]) {
      const w = new World(generateLevel(seed, index));
      let splashes = 0;
      const dt = 1 / 60;
      for (let i = 0; i < 400 * 60 && w.status === 'play'; i++) {
        w.step(dt, bots(w));
        splashes += w.events.filter((e) => e.type === 'splash').length;
        w.events.length = 0;
      }
      expect(splashes, `seed ${seed} level ${index}`).toBe(0);
      }
    }
  });
});

describe('the partner in solo play', () => {
  it('comes when called', () => {
    const w = new World(generateLevel(3, 1));
    const me = w.heroes[0], bot = w.heroes[1];
    bot.x = me.x + 250; // same room, some way off
    w.enemies.length = 0;
    w.step(1 / 60, [{ ...noInput(), ping: true }, noInput()]);
    run(w, 2.5, (w) => [noInput(), botInput(w, 1)]);
    expect(Math.hypot(bot.x - me.x, bot.y - me.y)).toBeLessThan(120);
    expect(T.Floor).toBe(0);
  });
});

describe('the Volcano biome', () => {
  it('can be finished by two computer partners', () => {
    for (const seed of [1, 2]) {
      for (let index = 1; index <= 5; index++) {
        const w = new World(generateLevel(seed, index, 1, 0, 'volcano'));
        run(w, 600, bots);
        expect(w.status, `volcano seed ${seed} level ${index}`).toBe('won');
      }
    }
  }, SLOW);

  it('can be finished as either animal with the follow-along partner', () => {
    for (const player of [0, 1]) {
      for (let index = 1; index <= 5; index++) {
        const w = new World(generateLevel(5, index, 1, 0, 'volcano'));
        run(w, 420, (w) => [botInput(w, 0, { hunt: player === 0 }), botInput(w, 1, { hunt: player === 1 })]);
        expect(w.status, `volcano seed 5 level ${index} player ${player}`).toBe('won');
      }
    }
  }, SLOW);
});

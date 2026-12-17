// Button mashing. Nobody plays the way a test expects, so here the controls are
// thrown about at random (the same "random" every run, so a failure can be
// repeated) across many levels, and after every single step the checks in
// helpers.ts make sure nothing impossible has happened: nobody inside a wall,
// no hearts below zero, no door that shuts again, no broken numbers.
//
// A new feature is covered by this the day it is added, with no new test.
import { describe, expect, it } from 'vitest';
import { botInput } from '../src/sim/bot';
import { generateLevel, makeRng } from '../src/sim/level';
import { Input, World } from '../src/sim/world';
import { SLOW, play } from './helpers';

/** Controls that lurch about: a new direction and a new set of held buttons every fraction of a second. */
function masher(seed: number) {
  const rng = makeRng(seed);
  let left = 0, now: Input = { mx: 0, my: 0, attack: false, special: false, ping: false };
  return (): Input => {
    if (--left <= 0) {
      left = 3 + rng.int(50);
      const still = rng.chance(0.15), a = rng.next() * Math.PI * 2;
      now = {
        mx: still ? 0 : Math.cos(a), my: still ? 0 : Math.sin(a),
        attack: rng.chance(0.4), special: rng.chance(0.35), ping: rng.chance(0.05), team: rng.chance(0.2), emote: rng.chance(0.05) ? 1 + rng.int(4) : 0,
      };
    }
    return now;
  };
}

describe('button mashing', () => {
  it('pure mashing by both players never breaks a level', () => {
    for (let seed = 1; seed <= 8; seed++) {
      for (let index = 1; index <= 5; index++) {
        // All three tiers and all three places take their turn (so ice, wind, vents and falling rocks get mashed on too).
        const w = new World(generateLevel(seed, index, 1 + (seed % 3), 0, (['jungle', 'snow', 'volcano'] as const)[(seed + index) % 3]));
        const a = masher(seed * 10 + index), b = masher(seed * 1000 + index);
        play(w, 45, () => [a(), b()]);
        expect(['play', 'won', 'lost']).toContain(w.status);
      }
    }
  }, SLOW);

  it('a clumsy pair (half sensible, half mashing) get deep into levels without breaking anything', () => {
    // The computer players do the right thing most of the time, so every room, lock and the boss get visited;
    // the mashing in between means they arrive in odd places, at odd moments, in odd states.
    let won = 0, ghosts = 0, games = 0;
    for (let seed = 30; seed <= 35; seed++) {
      for (let index = 1; index <= 5; index++) {
        const w = new World(generateLevel(seed, index, 1 + (seed % 3)));
        const mash = [masher(seed + index), masher(seed * 77 + index)];
        const rng = makeRng(seed * 31 + index);
        let clumsy = [false, false], left = 0;
        play(w, 300, (w) => {
          if (--left <= 0) { left = 20 + rng.int(120); clumsy = [rng.chance(0.35), rng.chance(0.35)]; }
          return [0, 1].map((i) => (clumsy[i] ? mash[i]() : botInput(w, i, { hunt: true })));
        });
        games++;
        if (w.status === 'won') won++;
        if (w.heroes.some((h) => h.wentOut)) ghosts++;
      }
    }
    // The point is the checks along the way; these make sure the games really went somewhere.
    console.log(`clumsy pairs: ${won} of ${games} levels finished, a ghost in ${ghosts}`);
    expect(won).toBeGreaterThan(games / 4);
    expect(ghosts).toBeGreaterThan(0);
  }, SLOW);

  it('a ghost mashing its buttons never breaks a level either', () => {
    for (let seed = 50; seed <= 52; seed++) {
      for (const index of [2, 4]) {
        for (const ghostIdx of [0, 1]) {
          const w = new World(generateLevel(seed, index));
          const mash = masher(seed * 3 + index + ghostIdx);
          const ghost = w.heroes[ghostIdx], live = w.heroes[1 - ghostIdx];
          ghost.inv = 0; w.hurtHero(ghost, 99, ghost.x, ghost.y);
          w.level.shrine = { x: -9999, y: -9999 }; // no rescue: this is about a ghost that stays one
          play(w, 40, (w) => {
            ghost.respawn = 99; live.inv = 1; // keep one a ghost and the other standing throughout
            const inputs = [botInput(w, 0, { hunt: true }), botInput(w, 1, { hunt: true })];
            inputs[ghostIdx] = mash();
            return inputs;
          });
          expect(ghost.state).toBe('ghost');
        }
      }
    }
  }, SLOW);
});

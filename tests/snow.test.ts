// The Snow biome's own rules: the yeti cub that rolls at you, and the Yeti
// boss whose armour of ice only the horn can crack.
import { describe, expect, it } from 'vitest';
import { TILE, generateLevel } from '../src/sim/level';
import { Enemy, TUNE, World } from '../src/sim/world';
import { hold, play } from './helpers';

const attack = { attack: true }, special = { special: true };

/** An empty Snow level. */
function snowWorld(): World {
  const w = new World(generateLevel(3, 1, 1, 0, 'snow'));
  w.enemies.length = 0;
  return w;
}
/** A Snow world with one enemy just in front of both animals, kept still. */
function facing(kind: 'boss' | 'cub'): { w: World; enemy: Enemy } {
  const w = snowWorld();
  const [rex, uni] = w.heroes;
  uni.x = rex.x; uni.y = rex.y;
  const enemy = w.spawn(kind, rex.x + 80, rex.y, w.roomOf(rex));
  enemy.stun = 99;
  return { w, enemy };
}
/** A Snow world with a cub some way to the right of the T-Rex, awake and free to act. The Unicorn waits well out of the way. */
function cubAt(distance: number) {
  const w = snowWorld();
  const [rex, uni] = w.heroes;
  uni.x = rex.x; uni.y = rex.y - 200;
  const cub = w.spawn('cub', rex.x + distance, rex.y, w.roomOf(rex));
  cub.awake = true;
  return { w, rex, uni, cub };
}

describe('the Yeti (Snow boss)', () => {
  it('a Stomp does not crack its ice, and a bite only chips it', () => {
    const { w, enemy } = facing('boss');
    play(w, 0.6, hold(special));
    expect(enemy.cracked).toBe(false);
    expect(w.shelled(enemy)).toBe(true);
    const before = enemy.hp;
    play(w, 0.4, hold(attack));
    expect(before - enemy.hp).toBe(TUNE.boss.chipDamage);
  });

  it('the horn cracks its ice, then both animals can hurt it, and later the ice grows back', () => {
    const { w, enemy } = facing('boss');
    play(w, 0.2, hold({}, attack)); // the first jab cracks the ice and does nothing else
    expect(enemy.cracked).toBe(true);
    expect(enemy.hp).toBe(enemy.maxHp);
    expect(w.events.some((e) => e.type === 'crack')).toBe(true);
    w.heroes[1].atkCd = 0;
    play(w, 0.2, hold({}, attack)); // the second gets through
    expect(enemy.maxHp - enemy.hp).toBe(TUNE.unicorn.jabDamage);
    const before = enemy.hp;
    play(w, 0.4, hold(attack)); // and so does a full bite
    expect(before - enemy.hp).toBe(TUNE.trex.chompDamage);
    play(w, TUNE.boss.shellTime + 0.5);
    expect(w.shelled(enemy)).toBe(true);
  });

  it("the Unicorn's landing dive cracks the ice too", () => {
    const { w, enemy } = facing('boss');
    const uni = w.heroes[1];
    uni.x = enemy.x - 60;
    play(w, 0.6, hold({}, special)); // take off...
    play(w, 0.1); // ...and come down beside it
    expect(enemy.cracked).toBe(true);
  });

  it('in the jungle nothing has changed: the horn still bounces off the Beetle King', () => {
    const w = new World(generateLevel(3, 1));
    w.enemies.length = 0;
    const [rex, uni] = w.heroes;
    uni.x = rex.x; uni.y = rex.y;
    const boss = w.spawn('boss', rex.x + 80, rex.y, w.roomOf(rex));
    boss.stun = 99;
    play(w, 0.2, hold({}, attack));
    expect(boss.cracked).toBe(false);
    expect(w.events.some((e) => e.type === 'clink')).toBe(true);
  });
});

describe('the yeti cub', () => {
  it('warns, then rolls in a straight line and hurts an animal standing in its lane', () => {
    const { w, rex, cub } = cubAt(180);
    play(w, 0.1);
    expect(cub.state).toBe('windup');
    expect(w.events.some((e) => e.type === 'windup' && e.kind === 'cub')).toBe(true);
    const y = cub.y;
    play(w, TUNE.cub.windup + TUNE.cub.rollTime);
    expect(rex.hp).toBe(rex.maxHp - 1);
    expect(Math.abs(cub.y - y)).toBeLessThan(30); // it kept to its line
  });

  it('misses an animal that steps out of its lane', () => {
    const { w, rex } = cubAt(180);
    play(w, 0.1);
    play(w, TUNE.cub.windup + TUNE.cub.rollTime, hold({ my: 1 })); // walk sideways out of the way
    expect(rex.hp).toBe(rex.maxHp);
  });

  it('rolls under a flying Unicorn without touching it, and does not aim at one', () => {
    const { w, rex, uni, cub } = cubAt(180);
    rex.inv = 0; w.hurtHero(rex, 99, 0, 0); // the T-Rex is a ghost for now, so only the Unicorn is there to go for
    uni.x = cub.x - 180; uni.y = cub.y;
    play(w, TUNE.cub.windup + TUNE.cub.rollTime + 0.4, hold({}, special));
    expect(uni.hp).toBe(uni.maxHp);
  });

  it('is left dizzy when it rolls into a wall', () => {
    const { w, rex, cub } = cubAt(180);
    // Stand the T-Rex near the left wall of the room, with the cub to its right.
    const room = w.level.rooms[w.roomOf(rex)];
    rex.x = room.x0 * TILE + 110; rex.safeX = rex.x;
    cub.x = rex.x + 180;
    play(w, 0.1);
    expect(cub.state).toBe('windup');
    // The T-Rex steps aside, and the cub rolls on into the wall behind it.
    let bonked = false, dizzy = false;
    play(w, TUNE.cub.windup + TUNE.cub.rollTime, (world) => { bonked ||= world.events.some((e) => e.type === 'bonk'); dizzy ||= cub.stun > 1; return hold({ my: 1 })(world); });
    expect(bonked).toBe(true);
    expect(dizzy).toBe(true);
    expect(rex.hp).toBe(rex.maxHp);
  });

  it('can be stopped by a hit while it is curling up', () => {
    const { w, rex, cub } = cubAt(90);
    play(w, 0.1);
    expect(cub.state).toBe('windup');
    play(w, 0.3, hold(attack));
    expect(cub.state).toBe('recover');
    expect(w.events.some((e) => e.type === 'stagger')).toBe(true);
    play(w, TUNE.staggerTime - 0.35);
    expect(rex.hp).toBe(rex.maxHp);
  });
});

describe('who lives where', () => {
  it('Snow has cubs and no plants; the jungle has plants and no cubs', () => {
    let cubs = 0;
    for (let seed = 1; seed <= 12; seed++) for (let index = 1; index <= 5; index++) {
      const snow = generateLevel(seed, index, 1, 0, 'snow'), jungle = generateLevel(seed, index);
      expect(snow.spawns.some((s) => s.kind === 'plant'), `snow ${seed}/${index}`).toBe(false);
      expect(jungle.spawns.some((s) => s.kind === 'cub'), `jungle ${seed}/${index}`).toBe(false);
      cubs += snow.spawns.filter((s) => s.kind === 'cub').length;
    }
    expect(cubs).toBeGreaterThan(20);
  });
});

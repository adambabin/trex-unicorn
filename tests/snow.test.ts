// The Snow biome's own rules: the yeti cub that rolls at you, the Yeti boss whose
// armour of ice only the horn can crack, slippery ice and wind.
import { describe, expect, it } from 'vitest';
import { G, T, TILE, generateLevel } from '../src/sim/level';
import { Enemy, TUNE, World } from '../src/sim/world';
import { hold, idle, play } from './helpers';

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

/** An empty Snow level where every square is one kind of ground. */
function allGround(kind: G): World {
  const w = snowWorld();
  w.level.ground.forEach((_, i) => { if (w.level.tiles[i] === T.Floor && w.level.tag[i] < 0) w.level.ground[i] = kind; });
  return w;
}
const right = { mx: 1, my: 0 };

describe('slippery ice', () => {
  it('a walking animal keeps sliding after the stick is let go, and stops at once on plain ground', () => {
    for (const who of [0, 1]) {
      const slide = (kind: G) => {
        const w = allGround(kind), h = w.heroes[who];
        w.heroes[1 - who].y -= 150; // out of the way
        play(w, 0.8, who === 0 ? hold(right) : hold({}, right));
        const x = h.x;
        play(w, 0.3, idle);
        return h.x - x;
      };
      expect(slide(G.Plain)).toBe(0);
      expect(slide(G.Slick)).toBeGreaterThan(15);
    }
  });

  it('is slow to get going on, so it takes longer to cross', () => {
    const far = (kind: G) => { const w = allGround(kind), x = w.heroes[0].x; play(w, 0.3, hold(right)); return w.heroes[0].x - x; };
    expect(far(G.Slick)).toBeLessThan(far(G.Plain) * 0.7);
    expect(far(G.Slick)).toBeGreaterThan(0);
  });

  it('does nothing to a Unicorn flying over it, or to a ghost', () => {
    const w = allGround(G.Slick), [rex, uni] = w.heroes;
    play(w, 0.5, hold({}, { ...right, special: true }));
    expect(uni.flying).toBe(true);
    const x = uni.x;
    play(w, 0.2, hold({}, { special: true }));
    expect(uni.x).toBe(x);
    rex.inv = 0; w.hurtHero(rex, 99, rex.x, rex.y);
    play(w, 0.5, hold(right));
    const gx = rex.x;
    play(w, 0.2, idle);
    expect(rex.x).toBe(gx);
  });

  it('a slide ends when the animal bumps into something', () => {
    const w = allGround(G.Slick), rex = w.heroes[0];
    play(w, 6, hold({ mx: -1, my: 0 })); // all the way into the left wall
    const x = rex.x;
    play(w, 0.5, idle);
    expect(rex.x).toBe(x);
    expect(rex.vx).toBe(0);
  });
});

describe('wind', () => {
  it('the Unicorn cannot take off in it, and the game says so', () => {
    const w = allGround(G.Wind), uni = w.heroes[1];
    let gusts = 0;
    play(w, 1, (world) => { gusts += world.events.filter((e) => e.type === 'gust').length; world.events.length = 0; return hold({}, { special: true })(world); });
    expect(uni.flying).toBe(false);
    expect(gusts).toBeGreaterThan(0);
    expect(uni.stamina).toBe(1);
  });

  it('flying into it brings the Unicorn down; outside it, flying works as ever', () => {
    const w = snowWorld(), uni = w.heroes[1];
    // A wall of wind three squares to the right of the Unicorn.
    const tx = Math.floor(uni.x / TILE) + 3;
    for (let ty = 0; ty < w.rows; ty++) if (w.level.tiles[ty * w.cols + tx] === T.Floor) w.level.ground[ty * w.cols + tx] = G.Wind;
    play(w, 0.3, hold({}, { special: true }));
    expect(uni.flying).toBe(true);
    // Fly right, a moment at a time, until something brings it down.
    for (let i = 0; i < 40 && uni.flying; i++) play(w, 0.05, hold({}, { ...right, special: true }));
    expect(uni.flying).toBe(false);
    expect(w.groundAt(uni.x, uni.y)).toBe(G.Wind);
    // It can walk out the far side and take off again.
    play(w, 1.5, hold({}, right));
    play(w, 0.3, hold({}, { special: true }));
    expect(w.groundAt(uni.x, uni.y)).toBe(G.Plain);
    expect(uni.flying).toBe(true);
  });

  it('does not slow or slide the T-Rex', () => {
    const far = (kind: G) => { const w = allGround(kind), x = w.heroes[0].x; play(w, 0.3, hold(right)); return w.heroes[0].x - x; };
    expect(far(G.Wind)).toBe(far(G.Plain));
  });
});

describe('where the ice and wind are put', () => {
  it('only in Snow, on open floor, away from water and from things to stand on, and never in the first room', () => {
    let slick = 0, wind = 0;
    for (let seed = 1; seed <= 12; seed++) for (let index = 1; index <= 5; index++) {
      const jungle = generateLevel(seed, index);
      expect(jungle.ground.some((g) => g !== G.Plain)).toBe(false);
      const l = generateLevel(seed, index, 1, 0, 'snow');
      const wetNear = (i: number, d: number) => {
        for (let oy = -d; oy <= d; oy++) for (let ox = -d; ox <= d; ox++) {
          const t = l.tiles[i + oy * l.w + ox];
          if (t === T.Water || t === T.Bridge) return true;
        }
        return false;
      };
      const things = [...l.start, l.shrine, l.exit, ...l.plates, ...l.crystals, ...l.eggs, ...l.beacons, ...l.relics];
      l.ground.forEach((g, i) => {
        if (g === G.Plain) return;
        expect([G.Slick, G.Wind]).toContain(g); // never the Volcano's vents or rocks
        if (g === G.Slick) slick++; else wind++;
        expect(l.tiles[i]).toBe(T.Floor);
        expect(l.tag[i]).toBe(-1);
        expect(wetNear(i, g === G.Wind ? 2 : 1)).toBe(false);
        const x = ((i % l.w) + 0.5) * TILE, y = (Math.floor(i / l.w) + 0.5) * TILE;
        expect(things.some((p) => Math.abs(p.x - x) < TILE && Math.abs(p.y - y) < TILE)).toBe(false);
        const room = l.rooms[0];
        expect(i % l.w >= room.x0 && i % l.w < room.x0 + 15 && Math.floor(i / l.w) >= room.y0 && Math.floor(i / l.w) < room.y0 + 11).toBe(false);
        if (index === 1) expect(g).toBe(G.Slick); // no wind on Level 1
      });
    }
    expect(slick).toBeGreaterThan(100);
    expect(wind).toBeGreaterThan(50);
  });
});

// The Volcano biome's own rules: lava that works like water, and stone blocks
// that only the T-Rex can shove over by walking into them.
import { describe, expect, it } from 'vitest';
import { T, generateLevel } from '../src/sim/level';
import { botInput } from '../src/sim/bot';
import { GuestSync, HostSync } from '../src/sim/sync';
import { TUNE, World, noInput } from '../src/sim/world';
import { findLevel, makeGhost, play, putNear } from './helpers';

/** A Volcano level with a stone-block lock, enemies removed, and the squares of that lock. */
function blockWorld() {
  const level = findLevel('a stone-block lock', (l) => l.locks.some((k) => k.type === 'block'));
  const w = new World(generateLevel(level.seed, level.index, 1, 0, 'volcano'));
  w.enemies.length = 0;
  const lock = w.level.locks.find((k) => k.type === 'block')!;
  const blocks = w.squares(T.Block).filter((s) => w.level.tag[s.i] === lock.id);
  return { w, lock, blocks };
}
const toward = (h: { x: number; y: number }, s: { x: number; y: number }) => { const d = Math.hypot(s.x - h.x, s.y - h.y) || 1; return { mx: (s.x - h.x) / d, my: (s.y - h.y) / d }; };

describe('stone blocks', () => {
  it('standing beside one, or walking along it, does not shove it', () => {
    const { w, blocks } = blockWorld(), rex = w.heroes[0];
    putNear(w, rex, blocks[0].x, blocks[0].y);
    play(w, 2);
    // Walk directly away from it.
    const away = toward(rex, blocks[0]);
    play(w, 0.3, () => [{ ...noInput(), mx: -away.mx, my: -away.my }, noInput()]);
    expect(blocks.every((s) => w.tiles[s.i] === T.Block)).toBe(true);
    expect(rex.push).toBe(0);
  });

  it('letting go part-way starts the shove again from nothing', () => {
    const { w, blocks } = blockWorld(), rex = w.heroes[0];
    putNear(w, rex, blocks[0].x, blocks[0].y);
    for (let i = 0; i < 4; i++) {
      play(w, TUNE.push.time * 0.6, () => [{ ...noInput(), ...toward(rex, blocks[0]) }, noInput()]);
      play(w, 0.1);
      expect(rex.push).toBe(0);
    }
    expect(w.tiles[blocks[0].i]).toBe(T.Block);
  });

  it('a ghost T-Rex can haunt one away, and a ghost Unicorn cannot', () => {
    for (const who of [0, 1]) {
      const { w, blocks } = blockWorld(), h = w.heroes[who];
      makeGhost(w, h);
      putNear(w, h, blocks[0].x, blocks[0].y);
      play(w, TUNE.ghost.hauntTime + 0.5, () => who === 0 ? [{ ...noInput(), special: true }, noInput()] : [noInput(), { ...noInput(), special: true }]);
      expect(w.tiles[blocks[0].i] === T.Floor).toBe(who === 0);
    }
  });

  it('the computer T-Rex walks up and shoves the whole row over by itself', () => {
    const { w, lock, blocks } = blockWorld(), rex = w.heroes[0], uni = w.heroes[1];
    putNear(w, rex, blocks[0].x, blocks[0].y);
    putNear(w, uni, rex.x, rex.y);
    play(w, 12, (world) => [botInput(world, 0, { hunt: true }), noInput()]);
    expect(w.opened[lock.id]).toBe(true);
  });
});

describe('lava', () => {
  it('is only crossed by flying, and a Unicorn that lands in it is put back on shore, hurt', () => {
    const level = findLevel('a volcano moat', (l) => l.biome === 'volcano' && l.locks.some((k) => k.type === 'river'));
    const w = new World(level);
    w.enemies.length = 0;
    const lava = w.squares(T.Water)[0];
    const [rex, uni] = w.heroes;
    putNear(w, rex, lava.x, lava.y);
    play(w, 1.5, () => [{ ...noInput(), ...toward(rex, lava) }, noInput()]);
    expect(w.tileAt(Math.floor(rex.x / 48), Math.floor(rex.y / 48))).not.toBe(T.Water);
    putNear(w, uni, lava.x, lava.y);
    const hp = uni.hp;
    for (let i = 0; i < 60 && w.tileAt(Math.floor(uni.x / 48), Math.floor(uni.y / 48)) !== T.Water; i++) play(w, 0.05, () => [noInput(), { ...noInput(), special: true, ...toward(uni, lava) }]);
    expect(uni.flying).toBe(true);
    play(w, 0.2); // let go over the lava
    expect(uni.hp).toBe(hp - 1);
    expect(w.canStand(uni.x, uni.y, uni.r)).toBe(true);
  });
});

// ---------- The Volcano's own creatures ----------

/** An empty Volcano level with both animals side by side. */
function volcanoWorld(): World {
  const w = new World(generateLevel(3, 1, 1, 0, 'volcano'));
  w.enemies.length = 0;
  w.heroes[1].x = w.heroes[0].x; w.heroes[1].y = w.heroes[0].y;
  return w;
}
const attack = { ...noInput(), attack: true }, special = { ...noInput(), special: true };

describe('the magma slug', () => {
  /** A slug some way to the right of the T-Rex, awake. The Unicorn waits well out of the way. */
  function slugAt(distance: number) {
    const w = volcanoWorld(), [rex, uni] = w.heroes;
    uni.y -= 200;
    const slug = w.spawn('slug', rex.x + distance, rex.y, w.roomOf(rex));
    slug.awake = true;
    return { w, rex, uni, slug };
  }

  it('marks the spot an animal is standing on, and burns it if it stays there', () => {
    const { w, rex, slug } = slugAt(200);
    const hp = rex.hp, x = rex.x, y = rex.y;
    play(w, 0.1);
    expect(slug.state).toBe('windup');
    expect([slug.dx, slug.dy]).toEqual([x, y]);
    play(w, TUNE.slug.windup - 0.2);
    expect(rex.hp).toBe(hp); // not yet: the blob is still in the air
    play(w, 0.3);
    expect(rex.hp).toBe(hp - 1);
  });

  it('misses an animal that steps off the spot, and the spot does not follow it', () => {
    const { w, rex, slug } = slugAt(200);
    const hp = rex.hp;
    play(w, 0.1);
    const spot = [slug.dx, slug.dy];
    play(w, TUNE.slug.windup, () => [{ ...noInput(), mx: 0, my: 1 }, noInput()]);
    expect([slug.dx, slug.dy]).toEqual(spot);
    expect(Math.hypot(rex.x - spot[0], rex.y - spot[1])).toBeGreaterThan(TUNE.slug.blast);
    expect(rex.hp).toBe(hp);
  });

  it('does not aim at a flying Unicorn, and its blob passes under one', () => {
    const { w, rex, uni, slug } = slugAt(200);
    makeGhost(w, rex); // nobody on the ground to aim at
    uni.x = slug.x - 150; uni.y = slug.y; uni.warp++;
    const hp = uni.hp;
    play(w, 1.5, () => [noInput(), special]);
    expect(uni.flying).toBe(true);
    expect(slug.state).not.toBe('windup');
    expect(uni.hp).toBe(hp);
  });

  it('creeps closer when its target is out of range', () => {
    const { w, rex, slug } = slugAt(TUNE.slug.range + 60);
    const d = Math.abs(slug.x - rex.x);
    play(w, 1);
    expect(Math.abs(slug.x - rex.x)).toBeLessThan(d);
    expect(Math.abs(slug.x - rex.x)).toBeGreaterThan(d - TUNE.slug.speed * 1.2); // slowly
  });

  it('can be stopped by a hit while it takes aim', () => {
    const { w, rex, slug } = slugAt(70);
    const hp = rex.hp;
    play(w, 0.1);
    expect(slug.state).toBe('windup');
    play(w, TUNE.slug.windup + 0.3, () => [{ ...attack, mx: 1, my: 0 }, noInput()]);
    expect(slug.hp).toBeLessThan(slug.maxHp);
    expect(rex.hp).toBe(hp);
  });

  it('the computer partner steps off the marked spot', () => {
    const { w, rex, slug } = slugAt(200);
    slug.staggerRest = 99; slug.hp = slug.maxHp = 999; // so the only way not to be burnt is to move
    const hp = rex.hp;
    play(w, 6, (world) => [botInput(world, 0, { hunt: true }), noInput()]);
    expect(rex.hp).toBe(hp);
  });
});

describe('the Lava Serpent (Volcano boss)', () => {
  function serpent() {
    const w = volcanoWorld(), [rex] = w.heroes;
    const boss = w.spawn('boss', rex.x + 80, rex.y, w.roomOf(rex));
    boss.stun = 999; // it holds still, so the test is only about its scales
    return { w, boss };
  }
  const stomp = (w: World) => { w.heroes[0].spCd = 0; play(w, 0.6, () => [special, noInput()]); };
  const jab = (w: World) => { w.heroes[1].atkCd = 0; play(w, 0.3, () => [noInput(), { ...attack, mx: 1, my: 0 }]); };

  it('starts with stone scales: the horn bounces off and a Stomp cracks them', () => {
    const { w, boss } = serpent();
    expect(w.hornCracks(boss)).toBe(false);
    jab(w);
    expect(boss.cracked).toBe(false);
    expect(boss.hp).toBe(boss.maxHp);
    stomp(w);
    expect(boss.cracked).toBe(true);
    jab(w);
    expect(boss.hp).toBeLessThan(boss.maxHp);
  });

  it('grows them back as glowing scales: now a Stomp does nothing and the horn cracks them', () => {
    const { w, boss } = serpent();
    stomp(w);
    play(w, TUNE.boss.shellTime + 0.2);
    expect(boss.cracked).toBe(false);
    expect(boss.hornTurn).toBe(true);
    expect(w.hornCracks(boss)).toBe(true);
    stomp(w);
    expect(boss.cracked).toBe(false);
    const hp = boss.hp;
    jab(w);
    expect(boss.cracked).toBe(true);
    expect(boss.hp).toBe(hp); // the jab that cracks does no damage itself
    jab(w);
    expect(boss.hp).toBeLessThan(hp);
  });

  it('keeps taking turns: stone, glowing, stone', () => {
    const { w, boss } = serpent();
    const kinds: boolean[] = [];
    for (let i = 0; i < 3; i++) {
      kinds.push(boss.hornTurn);
      if (boss.hornTurn) jab(w); else stomp(w);
      expect(boss.cracked).toBe(true);
      play(w, TUNE.boss.shellTime + 0.2);
    }
    expect(kinds).toEqual([false, true, false]);
  });

  it('elsewhere nothing has changed: the Beetle King and the Yeti never swap', () => {
    for (const biome of ['jungle', 'snow'] as const) {
      const w = new World(generateLevel(3, 1, 1, 0, biome));
      w.enemies.length = 0;
      const boss = w.spawn('boss', w.heroes[0].x + 80, w.heroes[0].y, 0);
      boss.cracked = true; boss.shell = 0.1;
      play(w, 0.3);
      expect(boss.cracked).toBe(false);
      expect(boss.hornTurn).toBe(false);
      expect(w.hornCracks(boss)).toBe(biome === 'snow');
    }
  });
});

describe('who lives in the Volcano', () => {
  it('has slugs and no plants or cubs; the other places have no slugs', () => {
    const kinds = (biome: 'jungle' | 'snow' | 'volcano') => { const all = new Set<string>(); for (let seed = 1; seed <= 6; seed++) for (let i = 1; i <= 5; i++) generateLevel(seed, i, 1, 0, biome).spawns.forEach((s) => all.add(s.kind)); return [...all].sort(); };
    expect(kinds('volcano')).toEqual(['beetle', 'boss', 'slug', 'wasp']);
    expect(kinds('jungle')).not.toContain('slug');
    expect(kinds('snow')).not.toContain('slug');
  });
});

describe('online play in the Volcano', () => {
  it("tells the guest which kind of scales the Lava Serpent has, and where a slug's blob will land", () => {
    const make = () => new World(generateLevel(1, 5, 1, 0, 'volcano'));
    const host = make(), guest = make();
    const boss = host.enemies.find((e) => e.kind === 'boss')!, slug = host.enemies.find((e) => e.kind === 'slug')!;
    boss.awake = true; boss.hornTurn = true;
    slug.awake = true; slug.state = 'windup'; slug.t = 0.5; slug.dx = 1234; slug.dy = 567;
    const snap = JSON.parse(JSON.stringify(new HostSync().snapshot(host, 0, noInput())));
    new GuestSync(1).apply(guest, snap);
    const theirs = (id: number) => guest.enemies.find((e) => e.id === id)!;
    expect(theirs(boss.id).hornTurn).toBe(true);
    expect(guest.hornCracks(theirs(boss.id))).toBe(true);
    expect([theirs(slug.id).state, theirs(slug.id).dx, theirs(slug.id).dy]).toEqual(['windup', 1234, 567]);
  });
});

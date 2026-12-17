// The Volcano biome's own rules: lava that works like water, and stone blocks
// that only the T-Rex can shove over by walking into them.
import { describe, expect, it } from 'vitest';
import { T, generateLevel } from '../src/sim/level';
import { botInput } from '../src/sim/bot';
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

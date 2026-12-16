import { describe, expect, it } from 'vitest';
import { botInput } from '../src/sim/bot';
import { COLS, ROOM, World, noInput } from '../src/sim/world';

function run(seconds: number, drive: (w: World) => ReturnType<typeof noInput>[]) {
  const w = new World();
  const dt = 1 / 60;
  for (let t = 0; t < seconds && w.status === 'play'; t += dt) w.step(dt, drive(w));
  return w;
}

describe('the jungle room', () => {
  it('is a clean rectangle', () => {
    for (const row of ROOM) expect(row.length).toBe(COLS);
  });

  it('two computer players clear it', () => {
    const w = run(240, (w) => [botInput(w, 0, { hunt: true }), botInput(w, 1, { hunt: true })]);
    console.log(`bots: ${w.status} at ${w.time.toFixed(0)}s, lives ${w.heroes.map((h) => h.lives)}, enemies left ${w.enemies.length}`);
    expect(w.status).toBe('won');
  });

  it('needs both animals: the T-Rex cannot cross the river alone', () => {
    const w = run(120, (w) => [botInput(w, 0, { hunt: true }), noInput()]);
    expect(w.bridgeDown).toBe(false);
    expect(w.status).not.toBe('won');
  });

  it('needs both animals: the unicorn cannot break the boulders alone', () => {
    const w = run(120, (w) => [noInput(), botInput(w, 1, { hunt: true })]);
    expect(w.boulders().length).toBe(3);
    expect(w.status).not.toBe('won');
  });

  it('nothing happens when nobody touches the controls', () => {
    const w = run(20, () => [noInput(), noInput()]);
    expect(w.status).toBe('play');
    expect(w.heroes.every((h) => h.hp === h.maxHp)).toBe(true);
  });
});

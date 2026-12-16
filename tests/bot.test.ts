import { describe, expect, it } from 'vitest';
import { botInput } from '../src/sim/bot';
import { World, noInput } from '../src/sim/world';

describe('the computer partner', () => {
  it('as the unicorn, lowers the bridge without falling in the river', () => {
    // Clear the near bank at different moments, so the bot sets off from different spots.
    for (const cut of [0, 0.5, 0.8, 1.1, 1.7, 2.4]) {
      const w = new World();
      let cleared = false, splashes = 0;
      for (let t = 0; t < 15; t += 1 / 60) {
        if (!cleared && t >= cut) { w.enemies = w.enemies.filter((e) => e.x > 600); cleared = true; }
        w.step(1 / 60, [noInput(), botInput(w, 1)]);
        splashes += w.events.filter((e) => e.type === 'splash').length;
        w.events.length = 0;
      }
      expect(splashes, `cut ${cut}`).toBe(0);
      expect(w.bridgeDown, `cut ${cut}`).toBe(true);
    }
  });

  it('as the T-Rex, smashes the boulders once it can reach them', () => {
    const w = new World();
    w.enemies = w.enemies.filter((e) => e.x > 900);
    w.crystal.active = true; w.bridgeDown = true;
    for (let t = 0; t < 20; t += 1 / 60) w.step(1 / 60, [botInput(w, 0), noInput()]);
    expect(w.boulders().length).toBe(0);
  });

  it('comes when called', () => {
    const w = new World();
    w.enemies = w.enemies.filter((e) => e.x > 900);
    w.crystal.active = true; w.bridgeDown = true;
    const me = w.heroes[1];
    // Walk the player (unicorn) to the top-left corner, calling the T-Rex over.
    for (let t = 0; t < 6; t += 1 / 60) {
      const inp = noInput();
      if (me.y > 80) inp.my = -1;
      inp.ping = true;
      w.step(1 / 60, [botInput(w, 0), inp]);
    }
    expect(Math.hypot(w.heroes[0].x - me.x, w.heroes[0].y - me.y)).toBeLessThan(130);
  });
});

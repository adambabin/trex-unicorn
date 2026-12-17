// Gems, upgrades and the saved profile, with no screen.
import { describe, expect, it } from 'vitest';
import { TIERS, highestTier } from '../src/sim/tiers';
import { generateLevel } from '../src/sim/level';
import { UPGRADES, UPGRADE_KEYS, cleanLoadout, nextCost, noUpgrades } from '../src/sim/upgrades';
import { TUNE, World, noInput } from '../src/sim/world';
import { buyUpgrade, chooseTier, earnMission, earnLevel, profile } from '../src/profile';

const dt = 1 / 60;
const run = (w: World, seconds: number, inputs: ReturnType<typeof noInput>[]) => { for (let i = 0; i < seconds * 60; i++) w.step(dt, inputs); };
const full = { hearts: 2, special: 2, attack: 1 };
const quietWorld = (ups = [noUpgrades(), noUpgrades()]) => { const w = new World(generateLevel(3, 1), ups); w.enemies.length = 0; return w; };

describe('upgrades', () => {
  it('add hearts', () => {
    const w = quietWorld([full, full]);
    expect(w.heroes[0].maxHp).toBe(TUNE.trex.hearts + 2);
    expect(w.heroes[1].hp).toBe(TUNE.unicorn.hearts + 2);
  });

  it('make Stomp ready sooner', () => {
    const plain = quietWorld(), quick = quietWorld([full, noUpgrades()]);
    const stomp = [{ ...noInput(), special: true }, noInput()];
    plain.step(dt, stomp); quick.step(dt, stomp);
    expect(quick.heroes[0].spCd).toBeLessThan(plain.heroes[0].spCd - 1);
  });

  it('let the unicorn fly for longer', () => {
    const air = (w: World) => { let t = 0; const fly = [noInput(), { ...noInput(), special: true }]; w.step(dt, fly); while (w.heroes[1].flying && t < 10) { w.step(dt, fly); t += dt; } return t; };
    const plain = air(quietWorld()), strong = air(quietWorld([noUpgrades(), full]));
    expect(strong).toBeGreaterThan(plain + 0.8);
  });

  it('make attacks hit harder', () => {
    for (const up of [noUpgrades(), full]) {
      const w = quietWorld([up, up]);
      const rex = w.heroes[0];
      const plant = w.spawn('plant', rex.x + 60, rex.y, w.roomOf(rex));
      plant.stun = 99;
      run(w, 0.3, [{ ...noInput(), attack: true }, noInput()]);
      expect(plant.maxHp - plant.hp).toBe(TUNE.trex.chompDamage + up.attack);
    }
  });

  it('are tidied when they come from somewhere else', () => {
    expect(cleanLoadout('trex', { hearts: 99, special: -3, attack: 'x' })).toEqual({ hearts: 2, special: 0, attack: 0 });
    expect(cleanLoadout('unicorn', null)).toEqual(noUpgrades());
  });
});

describe('gems', () => {
  it('come from beaten enemies, once each', () => {
    const w = quietWorld();
    const rex = w.heroes[0];
    const plant = w.spawn('plant', rex.x + 60, rex.y, w.roomOf(rex));
    plant.stun = 99;
    run(w, 4, [{ ...noInput(), attack: true }, noInput()]);
    expect(w.enemies.length).toBe(0);
    expect(w.gems).toBe(1);
  });
});

describe('the profile', () => {
  it('banks gems and stars, and buys upgrades when there are enough gems', () => {
    expect(buyUpgrade('trex', 'hearts')).toBe(false); // nothing in the bank yet
    const paid = earnLevel(1, 3, 40, 95);
    expect(paid).toBe(40 + 3 * TIERS[0].gemsPerStar);
    expect(profile.stars).toBe(3);
    expect(profile.bestTimes[0]).toBe(95);
    const cost = nextCost('trex', 'hearts', 0)!;
    expect(buyUpgrade('trex', 'hearts')).toBe(true);
    expect(profile.ups.trex.hearts).toBe(1);
    expect(profile.gems).toBe(paid - cost);
  });

  it('opens harder tiers as stars add up, and pays more gems on them', () => {
    // Follows the test above, which earned 3 stars.
    expect(highestTier(0)).toBe(1);
    expect(highestTier(TIERS[1].stars - 1)).toBe(1);
    expect(highestTier(TIERS[1].stars)).toBe(2);
    expect(highestTier(999)).toBe(3);
    expect(chooseTier(2)).toBe(false); // still locked
    expect(profile.tier).toBe(1);
    for (let i = 0; i < 4; i++) earnLevel(2, 3, 0, 100);
    expect(profile.stars).toBe(15);
    expect(chooseTier(2)).toBe(true);
    expect(chooseTier(3)).toBe(false);
    expect(earnLevel(1, 3, 0, 100, 2)).toBe(3 * TIERS[1].gemsPerStar);
    earnMission(11, 2);
    expect(profile.bestByTier).toEqual([0, 11, 0]);
  });

  it('every upgrade has a price for every step', () => {
    for (const kind of ['trex', 'unicorn'] as const) for (const key of UPGRADE_KEYS) {
      expect(UPGRADES[kind][key].costs.length).toBeGreaterThan(0);
      expect(nextCost(kind, key, UPGRADES[kind][key].costs.length)).toBeNull();
    }
  });
});

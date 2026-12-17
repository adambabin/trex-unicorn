// How fights work: warnings that can be dodged, hits that interrupt, and heart drops.
import { describe, expect, it } from 'vitest';
import { generateLevel } from '../src/sim/level';
import { TUNE, World, noInput } from '../src/sim/world';

const dt = 1 / 60;
const world = () => { const w = new World(generateLevel(3, 1)); w.enemies.length = 0; return w; };
const run = (w: World, seconds: number, rex: Partial<ReturnType<typeof noInput>> = {}) => {
  for (let i = 0; i < Math.round(seconds * 60); i++) w.step(dt, [{ ...noInput(), ...rex }, noInput()]);
};

describe('enemy attacks', () => {
  it('a beetle bite can be walked away from once it starts winding up', () => {
    const w = world();
    const rex = w.heroes[0];
    const beetle = w.spawn('beetle', rex.x + 50, rex.y, w.roomOf(rex));
    beetle.awake = true;
    w.step(dt, [noInput(), noInput()]);
    expect(beetle.state).toBe('windup');
    run(w, TUNE.beetle.windup + 0.1, { mx: -1 });
    expect(rex.hp).toBe(rex.maxHp);
  });

  it('standing still in the red circle gets you bitten', () => {
    const w = world();
    const rex = w.heroes[0];
    const beetle = w.spawn('beetle', rex.x + 50, rex.y, w.roomOf(rex));
    beetle.awake = true;
    run(w, TUNE.beetle.windup + 0.2);
    expect(rex.hp).toBe(rex.maxHp - 1);
  });

  it('the T-Rex can bite a plant from outside its snap', () => {
    const w = world();
    const rex = w.heroes[0];
    const plant = w.spawn('plant', rex.x + TUNE.plant.biteRadius + 6, rex.y, w.roomOf(rex));
    plant.awake = true;
    run(w, 3, { attack: true });
    expect(plant.hp).toBeLessThan(plant.maxHp);
    expect(rex.hp).toBe(rex.maxHp);
  });
});

describe('interrupting', () => {
  it('a hit during the wind-up calls the attack off, but not twice in a row', () => {
    const w = world();
    const rex = w.heroes[0];
    const plant = w.spawn('plant', rex.x + 70, rex.y, w.roomOf(rex));
    plant.awake = true; plant.hp = plant.maxHp = 99;
    w.step(dt, [noInput(), noInput()]);
    expect(plant.state).toBe('windup');
    run(w, 0.2, { attack: true }); // the bite lands inside the wind-up
    expect(plant.state).toBe('recover');
    expect(rex.hp).toBe(rex.maxHp);
    expect(w.events.some((e) => e.type === 'stagger')).toBe(true);
    // It shakes it off and tries again straight away; this time biting does not stop it.
    run(w, TUNE.staggerTime + TUNE.plant.windup + 0.3, { attack: true });
    expect(rex.hp).toBe(rex.maxHp - 1);
  });
});

describe('heart drops', () => {
  it('some beaten enemies leave a heart that heals whoever is hurt', () => {
    const w = world();
    const rex = w.heroes[0];
    for (let i = 0; i < TUNE.heartFirst; i++) {
      const plant = w.spawn('plant', rex.x + 110, rex.y, w.roomOf(rex));
      plant.hp = 1; plant.stun = 99;
      run(w, 0.4, { attack: true });
      run(w, 0.5);
    }
    expect(w.enemies.length).toBe(0);
    expect(w.hearts.length).toBe(1);
    // At full health it is left alone.
    rex.x = w.hearts[0].x; rex.y = w.hearts[0].y;
    run(w, 0.1);
    expect(w.hearts.length).toBe(1);
    rex.hp = rex.maxHp - 2;
    run(w, 0.1);
    expect(rex.hp).toBe(rex.maxHp - 1);
    expect(w.hearts.length).toBe(0);
  });
});

describe('the together-only moves', () => {
  const team = { ...noInput(), team: true };
  it('do nothing when the partner is far away', () => {
    const w = world();
    const [rex, uni] = w.heroes;
    uni.x = rex.x + TUNE.team.range + 60;
    w.step(dt, [team, team]);
    expect(rex.dash).toBe(0);
    expect(uni.shield).toBe(0);
    expect(rex.teamCd).toBe(0);
  });

  it('Ram: the T-Rex charges, bowls an enemy aside and cannot be hurt on the way', () => {
    const w = world();
    const rex = w.heroes[0];
    const x0 = rex.x;
    const plant = w.spawn('plant', rex.x + 110, rex.y, w.roomOf(rex));
    plant.stun = 99;
    rex.fx = 1; rex.fy = 0;
    w.step(dt, [team, noInput()]);
    expect(rex.dash).toBeGreaterThan(0);
    w.hurtHero(rex, 1, rex.x + 10, rex.y);
    expect(rex.hp).toBe(rex.maxHp);
    for (let i = 0; i < 30; i++) w.step(dt, [team, noInput()]);
    expect(rex.x - x0).toBeGreaterThan(60);
    expect(plant.maxHp - plant.hp).toBe(TUNE.team.ramDamage);
    // Holding the button does not fire it again, and it has to recharge.
    expect(rex.dash).toBeLessThanOrEqual(0);
    expect(rex.teamCd).toBeGreaterThan(TUNE.team.cooldown - 1);
  });

  it('Shield: blue hearts take the hits, then run out', () => {
    const w = world();
    const uni = w.heroes[1];
    w.step(dt, [noInput(), team]);
    expect(uni.shield).toBe(TUNE.team.shieldHearts);
    for (let i = 0; i < TUNE.team.shieldHearts; i++) { uni.inv = 0; w.hurtHero(uni, 1, uni.x + 10, uni.y); }
    expect(uni.hp).toBe(uni.maxHp);
    expect(uni.shield).toBe(0);
    uni.inv = 0; w.hurtHero(uni, 1, uni.x + 10, uni.y);
    expect(uni.hp).toBe(uni.maxHp - 1);
  });

  it('Shield fades by itself after a while', () => {
    const w = world();
    const uni = w.heroes[1];
    w.step(dt, [noInput(), team]);
    for (let i = 0; i < (TUNE.team.shieldTime + 0.5) * 60; i++) w.step(dt, [noInput(), noInput()]);
    expect(uni.shield).toBe(0);
  });
});

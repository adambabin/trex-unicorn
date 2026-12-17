// What is remembered on the phone: the mission in progress and the player's
// gems, stars and upgrades. A phone can hand back anything (old versions,
// half-written or tampered data), so loading must never break the game.
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { generateLevel } from '../src/sim/level';
import { World } from '../src/sim/world';
import { makeGhost } from './helpers';

const MISSION_KEY = 'trex-unicorn-mission-v1', PROFILE_KEY = 'trex-unicorn-profile-v1';

// Each test starts like a freshly opened page: empty storage unless the test fills it first.
beforeEach(() => { localStorage.clear(); vi.resetModules(); });
const openSession = () => import('../src/session');
const openProfile = () => import('../src/profile');

describe('the mission in progress', () => {
  it('is saved when started, and offered again after the page is reopened', async () => {
    const a = await openSession();
    expect(a.savedMission()).toBeNull();
    a.newMission('unicorn', 77);
    a.levelWon(3);
    vi.resetModules(); // "close the page and open it again"
    const b = await openSession();
    const saved = b.savedMission()!;
    expect(saved).toMatchObject({ seed: 77, index: 2, kind: 'unicorn', stars: [3] });
    b.resumeMission(saved);
    expect(b.session.player).toBe(1);
    expect(b.session.world.level.seed).toBe(77);
    expect(b.session.world.level.index).toBe(2);
  });

  it('moves through five levels and is then forgotten', async () => {
    const s = await openSession();
    s.newMission('trex', 5);
    for (let level = 1; level < s.LEVELS_PER_MISSION; level++) {
      expect(s.session.mission.index).toBe(level);
      expect(s.levelWon(2)).toBe(true);
    }
    expect(s.levelWon(2)).toBe(false); // that was the last one
    expect(s.session.mission.stars).toEqual([2, 2, 2, 2, 2]);
    expect(s.savedMission()).toBeNull();
  });

  it('accepts a sensible save, including one from before retries were counted', async () => {
    const s = await openSession();
    localStorage.setItem(MISSION_KEY, '{"seed":5,"index":2,"kind":"trex","stars":[3]}');
    expect(s.savedMission()).toMatchObject({ seed: 5, index: 2 });
  });

  it('remembers which tier the mission is on, and never builds a tier that does not exist', async () => {
    const a = await openSession();
    a.newMission('trex', 12, 1, 3);
    expect(a.session.world.level.tier).toBe(3);
    vi.resetModules();
    const b = await openSession();
    expect(b.savedMission()!.tier).toBe(3);
    b.resumeMission(b.savedMission()!);
    expect(b.session.world.level.tier).toBe(3);
    // A save with a nonsense tier still gives a playable level.
    b.resumeMission({ seed: 12, index: 2, kind: 'trex', stars: [1], tier: 99 });
    expect([1, 2, 3]).toContain(b.session.world.level.tier);
  });

  it('remembers which biome the mission is in, and treats a nonsense biome as the jungle', async () => {
    const a = await openSession();
    a.newMission('trex', 12, 1, 1, 'snow');
    expect(a.session.world.level.biome).toBe('snow');
    vi.resetModules();
    const b = await openSession();
    expect(b.savedMission()!.biome).toBe('snow');
    b.resumeMission(b.savedMission()!);
    expect(b.session.world.level.biome).toBe('snow');
    // A save from before biomes existed, or a damaged one, is a jungle mission.
    b.resumeMission({ seed: 12, index: 2, kind: 'trex', stars: [1] });
    expect(b.session.world.level.biome).toBe('jungle');
    b.resumeMission({ seed: 12, index: 2, kind: 'trex', stars: [1], biome: 'moon' as never });
    expect(b.session.world.level.biome).toBe('jungle');
  });

  it('a new mission never starts in a biome the player has not opened', async () => {
    localStorage.setItem(PROFILE_KEY, JSON.stringify({ stars: 3, biome: 'snow' }));
    const s = await openSession();
    s.newMission('unicorn', 8);
    expect(s.session.mission.biome).toBe('jungle');
  });

  it('a new mission never starts on a tier the player has not opened', async () => {
    localStorage.setItem(PROFILE_KEY, JSON.stringify({ stars: 3, tier: 3 }));
    const s = await openSession();
    s.newMission('unicorn', 8);
    expect(s.session.mission.tier).toBe(1);
  });

  it('gives a new layout with the same goal after a loss, and counts from fresh on the next level', async () => {
    const s = await openSession();
    s.newMission('trex', 9, 3);
    const first = s.session.world.level;
    s.levelLost();
    s.startLevel();
    const second = s.session.world.level;
    expect(second.objective).toBe(first.objective);
    expect(Array.from(second.tiles)).not.toEqual(Array.from(first.tiles));
    expect(s.savedMission()!.retry).toBe(1); // reopening the page gives the same second layout, not the first
    s.levelWon(1);
    expect(s.session.mission.retry).toBe(0);
  });

  it('ignores saved data that makes no sense', async () => {
    const s = await openSession();
    for (const junk of ['not json at all', '{}', '[]', '42', '{"seed":0,"index":1,"stars":[]}', '{"seed":5,"index":9,"stars":[]}', '{"seed":5,"index":2}', '{"seed":5,"index":0,"stars":[]}',
      '{"seed":5,"index":2.5,"kind":"trex","stars":[]}', '{"seed":"5","index":2,"kind":"trex","stars":[]}', '{"seed":5,"index":2,"kind":"dragon","stars":[]}',
      '{"seed":5,"index":2,"kind":"trex","stars":["x"]}', '{"seed":1e999,"index":2,"kind":"trex","stars":[]}', '{"seed":5,"index":2,"kind":"trex","stars":[],"retry":-1}']) {
      localStorage.setItem(MISSION_KEY, junk);
      expect(s.savedMission(), junk).toBeNull();
    }
  });

  it('gives stars for finishing, for nobody becoming a ghost, and for beating the target time', async () => {
    const s = await openSession();
    const fresh = () => new World(generateLevel(3, 1));
    const quick = fresh();
    quick.time = quick.level.par - 1;
    expect(s.starsFor(quick)).toBe(3);
    const slow = fresh();
    slow.time = slow.level.par + 1;
    expect(s.starsFor(slow)).toBe(2);
    const rough = fresh();
    rough.time = rough.level.par + 1;
    makeGhost(rough, rough.heroes[0]);
    expect(s.starsFor(rough)).toBe(1);
  });

  it('says what each kind of level asks for', async () => {
    const s = await openSession();
    const seen = new Set<string>();
    for (let index = 1; index <= 5; index++) {
      const text = s.objectiveText(new World(generateLevel(4, index)));
      expect(text.length).toBeGreaterThan(5);
      seen.add(text.replace(/\d+/, 'N'));
    }
    expect(seen.size).toBe(4); // four different goals in a mission
  });

  it('builds levels with the upgrades the player owns, and a friend\'s for the friend\'s animal', async () => {
    localStorage.setItem(PROFILE_KEY, JSON.stringify({ gems: 0, ups: { trex: { hearts: 2 }, unicorn: { hearts: 1 } } }));
    const s = await openSession();
    s.newMission('trex', 3);
    expect(s.session.world.heroes.map((h) => h.up.hearts)).toEqual([2, 1]); // the computer partner borrows yours
    s.session.partnerUps = { hearts: 0, special: 2, attack: 0 };
    s.startLevel();
    expect(s.session.world.heroes.map((h) => h.up.hearts)).toEqual([2, 0]);
    expect(s.session.world.heroes[1].up.special).toBe(2);
  });
});

describe('the saved profile', () => {
  it('survives the page being reopened', async () => {
    const a = await openProfile();
    a.earnLevel(2, 3, 50, 80);
    a.earnMission(13);
    expect(a.buyUpgrade('unicorn', 'special')).toBe(true);
    const gems = a.profile.gems;
    vi.resetModules();
    const b = await openProfile();
    expect(b.profile).toEqual(a.profile);
    expect(b.profile.gems).toBe(gems);
    expect(b.profile.ups.unicorn.special).toBe(1);
    expect(b.profile.missionsWon).toBe(1);
    expect(b.profile.bestMission).toBe(13);
  });

  it('keeps only the best time and the best mission', async () => {
    const p = await openProfile();
    p.earnLevel(1, 1, 0, 90);
    p.earnLevel(1, 1, 0, 120);
    expect(p.profile.bestTimes[0]).toBe(90);
    p.earnLevel(1, 1, 0, 61.4);
    expect(p.profile.bestTimes[0]).toBe(61);
    p.earnMission(12); p.earnMission(9);
    expect(p.profile.bestMission).toBe(12);
    expect(p.profile.levelsWon).toBe(3);
  });

  it('opens harder tiers with stars, remembers the one picked, and refuses a locked one', async () => {
    localStorage.setItem(PROFILE_KEY, JSON.stringify({ stars: 15 }));
    const a = await openProfile();
    expect(a.chooseTier(3)).toBe(false); // Legend needs more stars
    expect(a.chooseTier(2)).toBe(true);
    vi.resetModules();
    const b = await openProfile();
    expect(b.profile.tier).toBe(2);
    // Harder tiers pay more gems for each star.
    const plain = b.earnLevel(1, 3, 0, 60, 1), brave = b.earnLevel(1, 3, 0, 60, 2);
    expect(brave).toBeGreaterThan(plain);
  });

  it('opens the Volcano with stars and keeps its records apart from the others', async () => {
    const { BIOME_INFO } = await import('../src/sim/biomes');
    localStorage.setItem(PROFILE_KEY, JSON.stringify({ stars: BIOME_INFO.volcano.stars - 1, bestVolcano: [3, 'x', -2] }));
    const a = await openProfile();
    expect(a.profile.bestVolcano).toEqual([3, 0, 0]); // damaged numbers come out as 0
    expect(a.chooseBiome('volcano')).toBe(false); // one star short
    a.earnLevel(1, 1, 0, 60);
    expect(a.chooseBiome('volcano')).toBe(true);
    a.earnMission(12, 1, 'volcano'); a.earnMission(9, 2, 'volcano'); a.earnMission(5, 1, 'snow');
    vi.resetModules();
    const b = await openProfile();
    expect(b.profile.biome).toBe('volcano');
    expect(b.profile.bestVolcano).toEqual([12, 9, 0]);
    expect(b.profile.bestSnow).toEqual([5, 0, 0]);
    expect(b.profile.bestByTier).toEqual([0, 0, 0]);
  });

  it('opens Snow with stars, remembers it once picked, and keeps Snow records apart', async () => {
    localStorage.setItem(PROFILE_KEY, JSON.stringify({ stars: 9 }));
    const a = await openProfile();
    expect(a.chooseBiome('snow')).toBe(false); // one star short
    expect(a.profile.biome).toBe('jungle');
    a.earnLevel(1, 1, 0, 60);
    expect(a.chooseBiome('snow')).toBe(true);
    expect(a.chooseBiome('moon' as never)).toBe(false);
    a.earnMission(11, 1, 'snow'); a.earnMission(7, 1, 'jungle');
    vi.resetModules();
    const b = await openProfile();
    expect(b.profile.biome).toBe('snow');
    expect(b.profile.bestSnow).toEqual([11, 0, 0]);
    expect(b.profile.bestByTier).toEqual([7, 0, 0]);
  });

  it('never sells an upgrade the player cannot afford or already has in full', async () => {
    localStorage.setItem(PROFILE_KEY, JSON.stringify({ gems: 10000 }));
    const p = await openProfile();
    let bought = 0;
    while (p.buyUpgrade('trex', 'attack')) bought++;
    expect(bought).toBe(1); // Big Bite has one step
    const before = p.profile.gems;
    expect(p.buyUpgrade('trex', 'attack')).toBe(false);
    expect(p.profile.gems).toBe(before);
    p.profile.gems = 5;
    expect(p.buyUpgrade('trex', 'hearts')).toBe(false);
    expect(p.profile.gems).toBe(5);
  });

  it('starts fresh, without breaking, when the saved data is damaged', async () => {
    for (const junk of ['{{{', 'null', '"hello"', '[1,2,3]', '{"gems":"lots","stars":-5,"bestTimes":"fast","ups":7}', '{"gems":1e999,"ups":{"trex":{"hearts":99,"special":-1,"attack":1.7}}}']) {
      localStorage.setItem(PROFILE_KEY, junk);
      vi.resetModules();
      const p = (await openProfile()).profile;
      for (const n of [p.gems, p.stars, p.levelsWon, p.missionsWon, p.bestMission, ...p.bestTimes]) {
        expect(Number.isFinite(n) && n >= 0 && Number.isInteger(n), `${junk} gave ${n}`).toBe(true);
      }
      expect(p.bestTimes.length).toBe(5);
      expect([1, 2, 3]).toContain(p.tier);
      expect(p.bestByTier.length).toBe(3);
      expect(p.bestSnow.length).toBe(3);
      for (const n of p.bestSnow) expect(Number.isInteger(n) && n >= 0, `${junk} gave ${n}`).toBe(true);
      expect(p.bestVolcano.length).toBe(3);
      for (const n of p.bestVolcano) expect(Number.isInteger(n) && n >= 0, `${junk} gave ${n}`).toBe(true);
      expect(['jungle', 'snow', 'volcano']).toContain(p.biome);
      for (const n of p.bestByTier) expect(Number.isInteger(n) && n >= 0, `${junk} gave ${n}`).toBe(true);
      for (const kind of ['trex', 'unicorn'] as const) {
        for (const v of Object.values(p.ups[kind])) expect([0, 1, 2]).toContain(v);
      }
      expect(p.ups.trex.attack).toBeLessThanOrEqual(1);
      // And a level can still be built with it.
      expect(() => new World(generateLevel(1, 1), [p.ups.trex, p.ups.unicorn])).not.toThrow();
    }
  });

  it('still works on a phone that does not allow saving at all', async () => {
    const real = globalThis.localStorage;
    const broken = { getItem: () => { throw new Error('blocked'); }, setItem: () => { throw new Error('blocked'); }, removeItem: () => { throw new Error('blocked'); } };
    Object.defineProperty(globalThis, 'localStorage', { value: broken, configurable: true, writable: true });
    try {
      const p = await openProfile(), s = await openSession();
      expect(p.earnLevel(1, 3, 4, 50)).toBeGreaterThan(0);
      s.newMission('trex', 3);
      expect(s.levelWon(3)).toBe(true);
      expect(s.savedMission()).toBeNull();
    } finally {
      Object.defineProperty(globalThis, 'localStorage', { value: real, configurable: true, writable: true });
    }
  });
});

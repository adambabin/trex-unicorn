// What the player has earned and bought: gems, stars, upgrades and records.
// It is one small object saved on this phone. When accounts arrive (the rest
// of step 4 in PLAN.md) the same object is what gets backed up online.

import { Loadout, UpgradeKey, cleanLoadout, nextCost, noUpgrades } from './sim/upgrades';
import type { HeroKind } from './sim/world';

const KEY = 'trex-unicorn-profile-v1';

export interface Profile {
  gems: number;
  /** Every star ever earned. */
  stars: number;
  levelsWon: number;
  missionsWon: number;
  /** Most stars in one mission (out of 15). */
  bestMission: number;
  /** Fastest finish of Level 1 to 5, in seconds. 0 means not finished yet. */
  bestTimes: number[];
  ups: Record<HeroKind, Loadout>;
}

const fresh = (): Profile => ({
  gems: 0, stars: 0, levelsWon: 0, missionsWon: 0, bestMission: 0, bestTimes: [0, 0, 0, 0, 0],
  ups: { trex: noUpgrades(), unicorn: noUpgrades() },
});

function load(): Profile {
  const p = fresh();
  try {
    const raw = JSON.parse(localStorage.getItem(KEY) || 'null') as Partial<Profile> | null;
    if (!raw) return p;
    // Whatever was saved, each figure comes out as a sensible whole number (never negative, never endless).
    const num = (v: unknown) => { const n = Math.floor(Number(v)); return Number.isFinite(n) && n > 0 ? n : 0; };
    p.gems = num(raw.gems); p.stars = num(raw.stars); p.levelsWon = num(raw.levelsWon);
    p.missionsWon = num(raw.missionsWon); p.bestMission = num(raw.bestMission);
    if (Array.isArray(raw.bestTimes)) p.bestTimes = p.bestTimes.map((_, i) => num(raw.bestTimes![i]));
    p.ups = { trex: cleanLoadout('trex', raw.ups?.trex), unicorn: cleanLoadout('unicorn', raw.ups?.unicorn) };
  } catch { /* nothing saved, or storage is not allowed: start fresh */ }
  return p;
}

export const profile: Profile = load();

function save() {
  try { localStorage.setItem(KEY, JSON.stringify(profile)); } catch { /* storage is not always allowed */ }
}

/** Gems for the stars on a finished level, on top of the ones enemies dropped. */
export const GEMS_PER_STAR = 3;

/** Record a finished level. Returns how many gems it paid in all. */
export function earnLevel(levelIndex: number, stars: number, gemsFound: number, seconds: number): number {
  const gems = gemsFound + stars * GEMS_PER_STAR;
  profile.gems += gems;
  profile.stars += stars;
  profile.levelsWon++;
  const best = profile.bestTimes[levelIndex - 1];
  if (!best || seconds < best) profile.bestTimes[levelIndex - 1] = Math.round(seconds);
  save();
  return gems;
}

/** Record a finished mission of five levels. */
export function earnMission(totalStars: number) {
  profile.missionsWon++;
  profile.bestMission = Math.max(profile.bestMission, totalStars);
  save();
}

/** Buy the next step of an upgrade. Returns false if it is full or there are not enough gems. */
export function buyUpgrade(kind: HeroKind, key: UpgradeKey): boolean {
  const cost = nextCost(kind, key, profile.ups[kind][key]);
  if (cost === null || profile.gems < cost) return false;
  profile.gems -= cost;
  profile.ups[kind][key]++;
  save();
  return true;
}

// What the player has earned and bought: gems, stars, upgrades and records.
// It is one small object saved on this phone. When accounts arrive (the rest
// of step 4 in PLAN.md) the same object is what gets backed up online.

import { biomeOpen } from './sim/biomes';
import { Biome, cleanBiome } from './sim/level';
import { TIERS, cleanTier, highestTier, tierInfo } from './sim/tiers';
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
  /** Most stars in one Jungle mission at each tier (Explorer, Brave, Legend). */
  bestByTier: number[];
  /** The same for Snow missions. */
  bestSnow: number[];
  /** And for Volcano missions. */
  bestVolcano: number[];
  /** The biome picked on the menu for the next new mission. */
  biome: Biome;
  /** The tier picked on the menu for the next new mission. */
  tier: number;
  ups: Record<HeroKind, Loadout>;
}

const fresh = (): Profile => ({
  gems: 0, stars: 0, levelsWon: 0, missionsWon: 0, bestMission: 0, bestTimes: [0, 0, 0, 0, 0], bestByTier: TIERS.map(() => 0), bestSnow: TIERS.map(() => 0), bestVolcano: TIERS.map(() => 0), biome: 'jungle', tier: 1,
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
    if (Array.isArray(raw.bestByTier)) p.bestByTier = p.bestByTier.map((_, i) => num(raw.bestByTier![i]));
    // Records from before tiers existed were all made on the first tier.
    else p.bestByTier[0] = p.bestMission;
    if (Array.isArray(raw.bestSnow)) p.bestSnow = p.bestSnow.map((_, i) => num(raw.bestSnow![i]));
    if (Array.isArray(raw.bestVolcano)) p.bestVolcano = p.bestVolcano.map((_, i) => num(raw.bestVolcano![i]));
    p.biome = biomeOpen(cleanBiome(raw.biome), p.stars) ? cleanBiome(raw.biome) : 'jungle';
    p.tier = Math.min(cleanTier(raw.tier), highestTier(p.stars));
    p.ups = { trex: cleanLoadout('trex', raw.ups?.trex), unicorn: cleanLoadout('unicorn', raw.ups?.unicorn) };
  } catch { /* nothing saved, or storage is not allowed: start fresh */ }
  return p;
}

export const profile: Profile = load();

function save() {
  try { localStorage.setItem(KEY, JSON.stringify(profile)); } catch { /* storage is not always allowed */ }
}

/**
 * Record a finished level. Returns how many gems it paid in all: the ones
 * enemies dropped plus some for each star (more on harder tiers).
 */
export function earnLevel(levelIndex: number, stars: number, gemsFound: number, seconds: number, tier = 1): number {
  const gems = gemsFound + stars * tierInfo(tier).gemsPerStar;
  profile.gems += gems;
  profile.stars += stars;
  profile.levelsWon++;
  const best = profile.bestTimes[levelIndex - 1];
  if (!best || seconds < best) profile.bestTimes[levelIndex - 1] = Math.round(seconds);
  save();
  return gems;
}

/** Record a finished mission of five levels. */
export function earnMission(totalStars: number, tier = 1, biome: Biome = 'jungle') {
  const t = cleanTier(tier) - 1;
  profile.missionsWon++;
  profile.bestMission = Math.max(profile.bestMission, totalStars);
  const best = biome === 'snow' ? profile.bestSnow : biome === 'volcano' ? profile.bestVolcano : profile.bestByTier;
  best[t] = Math.max(best[t], totalStars);
  save();
}

/** Pick the biome for the next new mission. Returns false if it is still locked. */
export function chooseBiome(biome: Biome): boolean {
  if (biome !== cleanBiome(biome) || !biomeOpen(biome, profile.stars)) return false;
  profile.biome = biome;
  save();
  return true;
}

/** Pick the tier for the next new mission. Returns false if it is still locked. */
export function chooseTier(tier: number): boolean {
  if (tier !== cleanTier(tier) || tier > highestTier(profile.stars)) return false;
  profile.tier = tier;
  save();
  return true;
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

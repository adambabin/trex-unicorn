// Mission tiers: the same five-level mission, made harder. A tier opens once
// the player has earned enough stars in total (stars are never spent).

export interface Tier {
  name: string;
  /** Total stars needed before this tier can be picked. */
  stars: number;
  /** Enemy points are multiplied by this (1 = the ordinary amount). */
  enemies: number;
  /** The boss's hearts are multiplied by this. */
  boss: number;
  /** Gems paid for each star on a finished level. */
  gemsPerStar: number;
}

/** Index 0 is tier 1. */
export const TIERS: readonly Tier[] = [
  { name: 'Explorer', stars: 0, enemies: 1, boss: 1, gemsPerStar: 3 },
  { name: 'Brave', stars: 15, enemies: 1.3, boss: 1.3, gemsPerStar: 5 },
  { name: 'Legend', stars: 40, enemies: 1.6, boss: 1.6, gemsPerStar: 8 },
];

/** Turn anything (a saved value, a number from another phone) into a real tier number, 1 to 3. */
export function cleanTier(v: unknown): number {
  return Math.min(TIERS.length, Math.max(1, Math.floor(Number(v) || 1)));
}

export const tierInfo = (tier: number): Tier => TIERS[cleanTier(tier) - 1];

/** The hardest tier a player with this many stars may pick. */
export function highestTier(stars: number): number {
  let t = 1;
  for (let i = 0; i < TIERS.length; i++) if (stars >= TIERS[i].stars) t = i + 1;
  return t;
}

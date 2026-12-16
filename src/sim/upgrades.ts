// Upgrades a player can buy with gems. Each animal has the same three slots
// (more hearts, a better special move, a stronger attack) under its own names.
// This file is only the list and the sums; what an upgrade does to the game
// is in world.ts, and what the player owns is in src/profile.ts.

import type { HeroKind } from './world';

/** How many steps of each upgrade an animal has. */
export interface Loadout { hearts: number; special: number; attack: number }
export type UpgradeKey = keyof Loadout;
export const UPGRADE_KEYS: UpgradeKey[] = ['hearts', 'special', 'attack'];
export const noUpgrades = (): Loadout => ({ hearts: 0, special: 0, attack: 0 });

export interface UpgradeInfo {
  name: string;
  /** What one step does, in a few words. */
  does: string;
  /** Gem price of each step, in order. The length is how many steps there are. */
  costs: number[];
}

export const UPGRADES: Record<HeroKind, Record<UpgradeKey, UpgradeInfo>> = {
  trex: {
    hearts: { name: 'Tough Hide', does: '+1 heart', costs: [40, 90] },
    special: { name: 'Quick Stomp', does: 'Stomp is ready sooner', costs: [30, 70] },
    attack: { name: 'Big Bite', does: 'Chomp hits harder', costs: [80] },
  },
  unicorn: {
    hearts: { name: 'Brave Heart', does: '+1 heart', costs: [40, 90] },
    special: { name: 'Strong Wings', does: 'Fly for longer', costs: [30, 70] },
    attack: { name: 'Sharp Horn', does: 'Jab hits harder', costs: [80] },
  },
};

/** What each step is worth in the rules. */
export const UPGRADE_EFFECT = { stompCooldown: 0.6, flyTime: 0.5, damage: 1 };

/** Gem price of the next step, or null when the upgrade is full. */
export function nextCost(kind: HeroKind, key: UpgradeKey, have: number): number | null {
  return UPGRADES[kind][key].costs[have] ?? null;
}

/** Tidy up a loadout that came from storage or from another phone: whole numbers, never above the top step. */
export function cleanLoadout(kind: HeroKind, raw: unknown): Loadout {
  const out = noUpgrades();
  const r = (raw ?? {}) as Record<string, unknown>;
  for (const key of UPGRADE_KEYS) {
    const n = Math.floor(Number(r[key]) || 0);
    out[key] = Math.max(0, Math.min(UPGRADES[kind][key].costs.length, n));
  }
  return out;
}

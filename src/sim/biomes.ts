// The biomes a mission can be set in. Each has its own room layouts and look
// (and Snow has a lock of its own: walls of ice only the horn can shatter).
// A biome opens once the player has earned enough stars in total.

import type { Biome } from './level';

export interface BiomeInfo {
  name: string;
  /** A little picture for buttons. */
  icon: string;
  /** Total stars needed before this biome can be picked. */
  stars: number;
}

export const BIOME_INFO: Record<Biome, BiomeInfo> = {
  jungle: { name: 'Jungle', icon: '🌴', stars: 0 },
  snow: { name: 'Snow', icon: '❄️', stars: 10 },
};

/** May a player with this many stars pick this biome? */
export const biomeOpen = (biome: Biome, stars: number): boolean => stars >= BIOME_INFO[biome].stars;

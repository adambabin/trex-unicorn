// What the game screen and the buttons-and-hearts layer both need to know,
// plus where the player is in the current mission (five levels in a row).

import { biomeOpen } from './sim/biomes';
import { Biome, Level, cleanBiome, generateLevel } from './sim/level';
import { cleanTier, highestTier, tierInfo } from './sim/tiers';
import { Loadout } from './sim/upgrades';
import { HeroKind, Input, World, noInput } from './sim/world';
import { profile } from './profile';

export const LEVELS_PER_MISSION = 5;
const SAVE_KEY = 'trex-unicorn-mission-v1';

export interface Mission {
  /** The number every level of this mission is built from. Same number, same levels. */
  seed: number;
  /** Which level is being played, 1 to 5. */
  index: number;
  kind: HeroKind;
  /** Stars earned on each finished level. */
  stars: number[];
  /** How many times the current level has been lost. Each loss gives a fresh layout. */
  retry?: number;
  /** How hard the mission is: 1 Explorer, 2 Brave, 3 Legend. Missing means 1. */
  tier?: number;
  /** Where the mission is set. Missing means the jungle. */
  biome?: Biome;
}

function build(m: Mission): Level { return generateLevel(m.seed, m.index, cleanTier(m.tier), m.retry ?? 0, cleanBiome(m.biome)); }

const firstMission: Mission = { seed: 1, index: 1, kind: 'trex', stars: [] };

export const session = {
  mission: firstMission,
  world: new World(build(firstMission)),
  /** 0 = the player is the T-Rex, 1 = the player is the Unicorn. */
  player: 0,
  input: noInput() as Input,
  /** True once someone has touched the screen, so the on-screen stick is shown. */
  touch: false,
  /** A short message shown large in the middle of the screen. */
  banner: { text: '', t: 0 },
  /** The pause card is open. Solo play stops; with a friend connected the game carries on. */
  paused: false,
  /** For testing: the computer plays both animals (add ?auto=1 to the address). */
  auto: false,
  onEnd: (_won: boolean) => {},
  /** Called each time a level is built (online play uses it to tell the friend). */
  onLevelStart: () => {},
  /** A friend playing online brings their own upgrades for their animal. Null when the computer is the partner. */
  partnerUps: null as Loadout | null,
  /** The upgrades the current level was built with: [T-Rex, Unicorn]. */
  ups: [] as Loadout[],
};

export function say(text: string, seconds = 2.6) { session.banner = { text, t: seconds }; }

/**
 * Start (or restart) the level the mission is on. Each animal gets its player's
 * upgrades: yours for your animal, and for the other one your friend's if one
 * is connected, otherwise yours again (the computer partner borrows them).
 * A guest in online play is told `ups` by the host so both phones match.
 */
export function startLevel(ups?: Loadout[]) {
  const m = session.mission;
  session.player = m.kind === 'trex' ? 0 : 1;
  if (!ups) {
    ups = [{ ...profile.ups.trex }, { ...profile.ups.unicorn }];
    if (session.partnerUps) ups[1 - session.player] = { ...session.partnerUps };
  }
  session.ups = ups;
  session.world = new World(build(m), ups);
  session.input = noInput();
  const tierName = cleanTier(m.tier) > 1 ? `${tierInfo(cleanTier(m.tier)).name} · ` : '';
  say(`${tierName}Level ${m.index} of ${LEVELS_PER_MISSION}\n${objectiveText(session.world)}`, 3.5);
  session.onLevelStart();
}

/** A new mission at the tier chosen on the menu (never one the player has not opened yet). */
export function newMission(kind: HeroKind, seed = Math.floor(Math.random() * 1e9) + 1, index = 1, tier = Math.min(profile.tier, highestTier(profile.stars)),
  biome: Biome = biomeOpen(profile.biome, profile.stars) ? profile.biome : 'jungle') {
  tier = cleanTier(tier);
  session.mission = { seed, index, kind, stars: [], tier, biome: cleanBiome(biome) };
  saveMission();
  startLevel();
}

/** One line saying what this level asks for. */
export function objectiveText(w: World): string {
  const p = w.progress();
  switch (w.level.objective) {
    case 'eggs': return `Find the ${p.need} lost eggs`;
    case 'beacons': return `Light the ${p.need} beacons`;
    case 'boss': return w.level.biome === 'snow' ? 'Beat the Yeti' : w.level.biome === 'volcano' ? 'Beat the Lava Serpent' : 'Beat the Beetle King';
    default: return 'Defeat every enemy';
  }
}

/** Both animals became ghosts: the level starts again with a new layout of the same difficulty. */
export function levelLost() {
  session.mission.retry = (session.mission.retry ?? 0) + 1;
  saveMission();
}

/** Stars for a finished level: one for finishing, one if nobody became a ghost, one for beating the target time. */
export function starsFor(w: World): number {
  return 1 + (w.heroes.some((h) => h.wentOut) ? 0 : 1) + (w.time <= w.level.par ? 1 : 0);
}

/** Record a win and move on. Returns false when that was the last level. */
export function levelWon(stars: number): boolean {
  const m = session.mission;
  m.stars[m.index - 1] = stars;
  if (m.index >= LEVELS_PER_MISSION) { clearSave(); return false; }
  m.index++;
  m.retry = 0;
  saveMission();
  return true;
}

// ---- Remembering the mission on this phone, so it can be picked up later ----

export function saveMission() {
  try { localStorage.setItem(SAVE_KEY, JSON.stringify(session.mission)); } catch { /* storage is not always allowed */ }
}
function clearSave() {
  try { localStorage.removeItem(SAVE_KEY); } catch { /* ignore */ }
}
export function savedMission(): Mission | null {
  try {
    const m = JSON.parse(localStorage.getItem(SAVE_KEY) || 'null') as Mission | null;
    // Only a save that makes complete sense is offered; anything else is treated as "nothing saved".
    const whole = (v: unknown, lo: number, hi: number) => Number.isInteger(v) && (v as number) >= lo && (v as number) <= hi;
    if (m && whole(m.seed, 1, 2 ** 32) && whole(m.index, 1, LEVELS_PER_MISSION) && (m.kind === 'trex' || m.kind === 'unicorn')
      && Array.isArray(m.stars) && m.stars.every((s) => whole(s, 0, 3)) && (m.retry === undefined || whole(m.retry, 0, 1e6))) return m;
  } catch { /* ignore */ }
  return null;
}
export function resumeMission(m: Mission) { session.mission = m; startLevel(); }

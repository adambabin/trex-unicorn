// Promises the code makes about how it is put together. These read the source
// files themselves, so a slip is caught even before any game is played.
//
// - src/sim/ is the rules. It must not touch the screen, the clock, storage or
//   the network, and must not roll its own dice: online play only works because
//   both phones get exactly the same result from the same starting number.
// - Every test file in tests/ is one the test runner will pick up.
import { readFileSync, readdirSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { botInput } from '../src/sim/bot';
import { generateLevel } from '../src/sim/level';
import { GuestSync, HostSync } from '../src/sim/sync';
import { World } from '../src/sim/world';
import { fingerprint, play } from './helpers';

const simFiles = readdirSync('src/sim').filter((f) => f.endsWith('.ts'));
/** The code of a file with its comments taken out (a comment may mention anything). */
const code = (file: string) => readFileSync(`src/sim/${file}`, 'utf8').replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/.*$/gm, '');

describe('the rules (src/sim)', () => {
  const banned: [RegExp, string][] = [
    [/Math\.random/, 'rolls its own dice (use makeRng with the level seed instead)'],
    [/Date\.now|new Date|performance\./, 'reads the real clock'],
    [/\b(document|window|localStorage|navigator|location)\b\s*[.[]/, 'touches the browser'],
    [/setTimeout|setInterval|requestAnimationFrame/, 'uses timers'],
    [/from\s+['"](phaser|peerjs)/, 'uses the drawing or network library'],
  ];
  for (const file of simFiles) {
    it(`${file} keeps to itself`, () => {
      const text = code(file);
      for (const [pattern, why] of banned) expect(pattern.test(text), `src/sim/${file} ${why}`).toBe(false);
      // It may only build on other files in src/sim.
      for (const m of text.matchAll(/from\s+['"]([^'"]+)['"]/g)) expect(m[1].startsWith('./'), `src/sim/${file} imports ${m[1]}`).toBe(true);
    });
  }
  it('are all here', () => { expect(simFiles.length).toBeGreaterThanOrEqual(5); });
});

describe('the same start always gives the same game', () => {
  it('levels: same number, same level, every part of it', () => {
    for (const [seed, index] of [[1, 1], [8, 2], [42, 3], [1234, 4], [99, 5]]) {
      const a = generateLevel(seed, index), b = generateLevel(seed, index);
      expect(JSON.stringify({ ...b, tiles: Array.from(b.tiles), tag: Array.from(b.tag), cellRoom: Array.from(b.cellRoom) }))
        .toBe(JSON.stringify({ ...a, tiles: Array.from(a.tiles), tag: Array.from(a.tag), cellRoom: Array.from(a.cellRoom) }));
    }
  });

  it('play: two games fed the same controls stay identical', () => {
    for (const [seed, index] of [[2, 1], [5, 3], [7, 5]]) {
      const games = [0, 1].map(() => new World(generateLevel(seed, index)));
      for (const w of games) play(w, 120, (w) => [botInput(w, 0, { hunt: true }), botInput(w, 1, { hunt: true })]);
      expect(fingerprint(games[1])).toBe(fingerprint(games[0]));
    }
  });

  it('building a level does not disturb a game already going on', () => {
    const a = new World(generateLevel(6, 2)), b = new World(generateLevel(6, 2));
    const bots = (w: World) => [botInput(w, 0, { hunt: true }), botInput(w, 1, { hunt: true })];
    play(a, 20, bots);
    play(b, 10, bots);
    generateLevel(777, 4); new World(generateLevel(778, 5)); // something else happens in between
    play(b, 10, bots);
    expect(fingerprint(b)).toBe(fingerprint(a));
  });
});

describe('online play carries everything', () => {
  // If a new number is added to an animal or an enemy and the guest's phone is
  // never told about it, the two phones quietly drift apart. This compares every
  // field after a full update. A field that really does not need sending goes in
  // the lists below, with the reason.
  const HERO_NOT_SENT: Record<string, string> = {
    kind: 'fixed', r: 'fixed', maxHp: 'set from the upgrades in the start message', up: 'sent in the start message',
    hurt: 'a flash, set on the guest when hearts drop', pending: 'the guest works out its own swings', safeX: 'follows x', safeY: 'follows y',
    flyFor: 'only used by the phone that owns the Unicorn', gust: 'only times the wind puff on the phone that owns the Unicorn',
    push: 'only the host decides when a block goes over, from the stick it is sent',
    vx: 'sliding is worked out by the phone that moves the animal; the other phone only sees where it is', vy: 'the same as vx', warp: 'the host turns it into the epoch number',
    teamHeld: 'button state, each phone has its own', dashX: 'the guest only draws the ram', dashY: 'the guest only draws the ram', dashHit: 'only the host decides hits',
    // Glided toward rather than copied, so they may be a little off:
    x: 'glides', y: 'glides',
  };
  /** The guest's phone decides these for its own animal (so it answers the thumb at once); it takes them from the host only for its partner. */
  const OWN_NOT_TAKEN: Record<string, string> = {
    fx: 'own facing', fy: 'own facing', moving: 'own movement', atkAnim: 'own swing', spAnim: 'own swing', spPending: 'own swing',
    spCd: 'own Stomp timer (so a guest who joins just after the computer stomped may see the button ready a moment early)',
    emote: 'own face', emoteT: 'own face', dash: 'own ram',
  };
  /** And these it never needs for its partner. */
  const PARTNER_NOT_TAKEN: Record<string, string> = { atkCd: 'the guest never makes its partner attack; the host sends the swing itself' };
  const ENEMY_NOT_SENT: Record<string, string> = {
    r: 'fixed', maxHp: 'fixed', armoured: 'fixed', hurt: 'a flash', hitDone: 'only the host decides hits', summon: 'only the host calls wasps',
    bounty: 'only the host pays gems', staggerRest: 'only the host decides interrupts', x: 'glides', y: 'glides',
  };

  it('every field of an animal and an enemy reaches a guest who joins part-way', () => {
    const host = new World(generateLevel(3, 5)); // the boss level: every kind of enemy, and wasps get called in
    const bots = (w: World) => [botInput(w, 0, { hunt: true }), botInput(w, 1, { hunt: true })];
    const hs = new HostSync();
    // Play until the boss fight is well under way.
    const boss = host.enemies.find((e) => e.kind === 'boss')!;
    for (let i = 0; i < 60 * 600 && host.status === 'play' && boss.hp > boss.maxHp * 0.6; i++) { host.step(1 / 60, bots(host)); hs.afterStep(host); host.events.length = 0; }
    expect(host.status).toBe('play');
    expect(boss.hp).toBeLessThan(boss.maxHp);

    for (const guestIdx of [0, 1]) {
      const guest = new World(generateLevel(3, 5));
      const gs = new GuestSync(guestIdx);
      hs.reset();
      // Several times over, so anything that glides has arrived.
      for (let n = 0; n < 12; n++) { gs.apply(guest, JSON.parse(JSON.stringify(hs.snapshot(host, 1 - guestIdx, bots(host)[1 - guestIdx])))); hs.reset(); }

      // Numbers are rounded for sending (speeds to whole numbers, the rest to hundredths).
      const close = (a: unknown, b: unknown, slack = 0.011) => (typeof a === 'number' && typeof b === 'number' ? Math.abs(a - b) <= slack : JSON.stringify(a) === JSON.stringify(b));
      host.heroes.forEach((h, i) => {
        const g = guest.heroes[i] as unknown as Record<string, unknown>;
        for (const [key, value] of Object.entries(h)) {
          if (key in HERO_NOT_SENT || key in (i === guestIdx ? OWN_NOT_TAKEN : PARTNER_NOT_TAKEN)) continue;
          expect(close(g[key], value), `animal ${i} "${key}": host ${JSON.stringify(value)}, guest ${JSON.stringify(g[key])}. Send it in sync.ts, or add it to HERO_NOT_SENT with the reason.`).toBe(true);
        }
        expect(Math.hypot(guest.heroes[i].x - h.x, guest.heroes[i].y - h.y)).toBeLessThan(2);
      });
      expect(guest.enemies.map((e) => e.id).sort()).toEqual(host.enemies.map((e) => e.id).sort());
      for (const e of host.enemies) {
        const g = guest.enemies.find((o) => o.id === e.id) as unknown as Record<string, unknown>;
        for (const [key, value] of Object.entries(e)) {
          if (key in ENEMY_NOT_SENT) continue;
          expect(close(g[key], value, key === 'vx' || key === 'vy' ? 0.51 : 0.011), `${e.kind} "${key}": host ${JSON.stringify(value)}, guest ${JSON.stringify(g[key])}. Send it in sync.ts, or add it to ENEMY_NOT_SENT with the reason.`).toBe(true);
        }
      }
      // And the level itself.
      expect(Array.from(guest.tiles)).toEqual(Array.from(host.tiles));
      for (const key of ['opened', 'crystals', 'plates', 'eggs', 'beacons', 'relics', 'arenas', 'seen', 'exitOpen', 'gems', 'status', 'pingBy'] as const) {
        expect(guest[key], key).toEqual(host[key]);
      }
      expect(guest.hearts.length).toBe(host.hearts.length);
    }
  });

  it('the lists of fields that are not sent only name fields that exist', () => {
    const w = new World(generateLevel(3, 5));
    for (const key of Object.keys({ ...HERO_NOT_SENT, ...OWN_NOT_TAKEN, ...PARTNER_NOT_TAKEN })) expect(key in w.heroes[0], key).toBe(true);
    for (const key of Object.keys(ENEMY_NOT_SENT)) expect(key in w.enemies[0], key).toBe(true);
  });
});

describe('the test files', () => {
  it('are all named so the test runner finds them', () => {
    const odd = readdirSync('tests').filter((f) => !f.endsWith('.test.ts') && !['helpers.ts', 'setup.ts'].includes(f));
    expect(odd, 'a file in tests/ that is neither a *.test.ts file nor a known helper would never run').toEqual([]);
  });
});

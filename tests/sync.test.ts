// Online play without a network: two copies of the game pass messages to each
// other with a delay, the way two phones would, and must end up agreeing.
import { describe, expect, it } from 'vitest';
import { botInput } from '../src/sim/bot';
import { Biome, T, generateLevel } from '../src/sim/level';
import { GuestSync, HostSync, Report, Snapshot } from '../src/sim/sync';
import { Input, World, noInput } from '../src/sim/world';
import { SLOW, watch } from './helpers';

/** Plays one level as host and guest. `lag` is the delay each way, in sixtieths of a second. */
/**
 * `away` is a list of [from, to] stretches (in seconds) when the guest is not connected: before
 * joining, or after dropping out. The computer plays the guest's animal on the host meanwhile, and
 * when the guest (re)joins it starts from a fresh copy of the level, exactly as the real game does.
 */
function playOnline(seed: number, index: number, guestIdx: number, lag: number, seconds = 400, ghostIdx = -1, away: number[][] = [], biome: Biome = 'jungle') {
  const make = () => new World(generateLevel(seed, index, 1, 0, biome));
  const host = make();
  let guest = make();
  const hs = new HostSync();
  let gs = new GuestSync(guestIdx);
  const toGuest: { at: number; msg: string }[] = [], toHost: { at: number; msg: string }[] = [];
  let guestInput: Input = noInput();
  let worstGap = 0, hostSplash = 0, snapBytes = 0, snaps = 0, wonAt = -1;
  const dt = 1 / 60;
  const check = watch(host, 'host');
  let tick = 0, connected = true;
  for (; tick < seconds * 60; tick++) {
    const gone = away.some(([from, to]) => tick >= from * 60 && tick < to * 60);
    if (gone) {
      // Not connected: nothing gets through, and the computer covers for the friend.
      connected = false; toGuest.length = 0; toHost.length = 0;
      const both = [botInput(host, 0, { hunt: true }), botInput(host, 1, { hunt: true })];
      host.step(dt, both);
      hs.afterStep(host);
      check();
      host.events.length = 0;
      if (host.status !== 'play') break;
      continue;
    }
    if (!connected) {
      // (Re)joining: the host starts sending everything again, and the guest builds the level afresh.
      connected = true;
      hs.reset();
      guest = make();
      gs = new GuestSync(guestIdx);
      guestInput = noInput();
    }
    // Messages that have "arrived" by now.
    while (toHost.length && toHost[0].at <= tick) guestInput = hs.applyReport(host, guestIdx, JSON.parse(toHost.shift()!.msg) as Report);
    while (toGuest.length && toGuest[0].at <= tick) gs.apply(guest, JSON.parse(toGuest.shift()!.msg) as Snapshot);

    // Optionally, one animal loses all its hearts early on (only the host can decide that).
    if (ghostIdx >= 0 && tick >= 120 && tick < 2000 && host.heroes[ghostIdx].state === 'alive' && !host.heroes[ghostIdx].wentOut) {
      host.heroes[ghostIdx].inv = 0;
      host.hurtHero(host.heroes[ghostIdx], 99, 0, 0);
    }
    if (ghostIdx >= 0) host.heroes[1 - ghostIdx].inv = 1; // the other one must last, or the test is about luck

    // Host's phone.
    const hostInput = botInput(host, 1 - guestIdx, { hunt: true });
    const inputs = [noInput(), noInput()];
    inputs[1 - guestIdx] = hostInput; inputs[guestIdx] = guestInput;
    host.step(dt, inputs);
    hs.afterStep(host);
    check();
    hostSplash += host.events.filter((e) => e.type === 'splash').length;
    host.events.length = 0;
    if (tick % 4 === 0) { const msg = JSON.stringify(hs.snapshot(host, 1 - guestIdx, hostInput)); snapBytes += msg.length; snaps++; toGuest.push({ at: tick + lag, msg }); }

    // Guest's phone: its computer player only sees the guest's copy of the game.
    const gi = botInput(guest, guestIdx, { hunt: true });
    gs.step(guest, dt, gi);
    guest.events.length = 0; gs.incoming.length = 0;
    if (tick % 2 === 0) toHost.push({ at: tick + lag, msg: JSON.stringify(gs.report(guest, gi)) });

    const a = host.heroes[guestIdx], b = guest.heroes[guestIdx];
    if (a.state === 'alive' && b.state === 'alive') worstGap = Math.max(worstGap, Math.hypot(a.x - b.x, a.y - b.y));
    if (host.status !== 'play' && wonAt < 0) wonAt = tick;
    if (wonAt >= 0 && tick > wonAt + lag + 8) break;
  }
  return { host, guest, worstGap, hostSplash, bytesPerSecond: Math.round((snapBytes / (tick / 60))), time: host.time };
}

describe('online play', () => {
  for (const lag of [3, 9]) {
    for (const guestIdx of [0, 1]) {
      it(`host and guest agree with ${Math.round(lag * 16.7)} ms of lag each way, guest as the ${guestIdx ? 'unicorn' : 'T-Rex'}`, () => {
        for (const [seed, index] of [[1, 1], [2, 3], [3, 4], [1, 5]]) {
          const r = playOnline(seed, index, guestIdx, lag);
          const tag = `seed ${seed} level ${index}`;
          console.log(`${tag} lag ${lag} guest ${guestIdx}: ${r.host.status} at ${r.time.toFixed(0)}s, guest sees ${r.guest.status}, went out ${r.host.heroes.map((h) => h.wentOut)}, gap ${r.worstGap.toFixed(0)}px, ${r.bytesPerSecond} bytes/s, splashes ${r.hostSplash}`);
          expect(r.host.status, tag).toBe('won');
          expect(r.guest.status, tag).toBe('won');
          expect(r.guest.enemies.length, tag).toBe(r.host.enemies.length);
          expect(Array.from(r.guest.tiles), tag).toEqual(Array.from(r.host.tiles));
          expect(r.guest.heroes.map((h) => [h.state, h.hp]), tag).toEqual(r.host.heroes.map((h) => [h.state, h.hp]));
          expect(r.worstGap, tag).toBeLessThan(160);
          expect(r.guest.relics.map((x) => x.taken), tag).toEqual(r.host.relics.map((x) => x.taken));
        }
      }, SLOW);
    }
  }

  for (const guestIdx of [0, 1]) {
    it(`host and guest agree in the Volcano, stone blocks included, guest as the ${guestIdx ? 'unicorn' : 'T-Rex'}`, () => {
      // The first Volcano level 2 with a stone-block lock; when the guest is the T-Rex, the guest is the one who shoves.
      let seed = 1;
      while (!generateLevel(seed, 2, 1, 0, 'volcano').locks.some((k) => k.type === 'block')) seed++;
      const r = playOnline(seed, 2, guestIdx, 6, 400, -1, [], 'volcano');
      expect(r.host.status).toBe('won');
      expect(r.guest.status).toBe('won');
      expect(r.host.tiles.includes(T.Block)).toBe(false);
      expect(Array.from(r.guest.tiles)).toEqual(Array.from(r.host.tiles));
      expect(r.guest.opened).toEqual(r.host.opened);
    }, SLOW);
  }

  for (const guestIdx of [0, 1]) {
    it(`host and guest agree in the Snow, ice walls included, guest as the ${guestIdx ? 'unicorn' : 'T-Rex'}`, () => {
      // Snow seed 1 level 2 has a wall of ice; when the guest is the Unicorn, the guest is the one who shatters it.
      const r = playOnline(1, 2, guestIdx, 6, 400, -1, [], 'snow');
      expect(r.host.level.locks.some((k) => k.type === 'ice')).toBe(true);
      expect(r.host.status).toBe('won');
      expect(r.guest.status).toBe('won');
      expect(r.host.tiles.includes(T.Ice)).toBe(false);
      expect(Array.from(r.guest.tiles)).toEqual(Array.from(r.host.tiles));
      expect(r.guest.opened).toEqual(r.host.opened);
    }, SLOW);
  }

  for (const [guestIdx, ghostIdx] of [[0, 0], [0, 1], [1, 0], [1, 1]]) {
    it(`host and guest agree when the ${ghostIdx ? 'unicorn' : 'T-Rex'} becomes a ghost, guest as the ${guestIdx ? 'unicorn' : 'T-Rex'}`, () => {
      for (const [seed, index] of [[2, 3], [3, 4]]) {
        const r = playOnline(seed, index, guestIdx, 6, 900, ghostIdx);
        const tag = `seed ${seed} level ${index}`;
        expect(r.host.heroes[ghostIdx].wentOut, tag).toBe(true);
        expect(r.host.status, tag).toBe('won');
        expect(r.guest.status, tag).toBe('won');
        expect(r.guest.heroes.map((h) => [h.state, h.hp]), tag).toEqual(r.host.heroes.map((h) => [h.state, h.hp]));
        expect(Array.from(r.guest.tiles), tag).toEqual(Array.from(r.host.tiles));
      }
    }, SLOW);
  }

  it('a friend can join part-way, drop out and come back, and the two phones still agree at the end', () => {
    for (const guestIdx of [0, 1]) {
      for (const [seed, index] of [[2, 3], [3, 4]]) {
        // Joins after 8 seconds, drops out between 18 and 26 seconds, then stays.
        const r = playOnline(seed, index, guestIdx, 6, 600, -1, [[0, 8], [18, 26]]);
        const tag = `seed ${seed} level ${index} guest ${guestIdx}`;
        expect(r.host.status, tag).toBe('won');
        expect(r.guest.status, tag).toBe('won');
        expect(r.host.time, tag).toBeGreaterThan(27); // or the dropping out was never tested
        expect(r.guest.enemies.length, tag).toBe(r.host.enemies.length);
        expect(Array.from(r.guest.tiles), tag).toEqual(Array.from(r.host.tiles));
        expect(r.guest.heroes.map((h) => [h.state, h.hp]), tag).toEqual(r.host.heroes.map((h) => [h.state, h.hp]));
        expect(r.guest.gems, tag).toBe(r.host.gems);
      }
    }
  }, SLOW);

  it('a damaged message from the other phone cannot break the host\'s game', () => {
    const host = new World(generateLevel(1, 1));
    const hs = new HostSync();
    const check = watch(host);
    const junk: unknown[] = [
      {}, null, { i: 'abc', p: 'def', s: 'x', ep: 0 }, { i: [], p: [], s: 0, ep: 0 },
      { i: ['a', 'b', 1, 1, 1, 99, 1], p: ['x', 'y', 'z', 'w'], s: 'full', ep: 0 },
      { i: [5, -5, 1, 0, 0, -3, 0], p: [1e9, -1e9, 0, 0], s: 99, ep: 0 },
      { i: [0, 0, 0, 0, 0, 0, 0], p: [null, null, null, null], s: null, ep: 0 },
    ];
    for (const rep of junk) {
      const input = hs.applyReport(host, 1, rep as Report);
      expect(Math.abs(input.mx) <= 1 && Math.abs(input.my) <= 1, JSON.stringify(rep)).toBe(true);
      host.step(1 / 60, [noInput(), input]);
      check();
    }
    const uni = host.heroes[1], start = host.level.start[1];
    expect(Math.hypot(uni.x - start.x, uni.y - start.y)).toBeLessThan(40); // none of it threw the animal across the map
  });
});

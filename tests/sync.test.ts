// Online play without a network: two copies of the game pass messages to each
// other with a delay, the way two phones would, and must end up agreeing.
import { describe, expect, it } from 'vitest';
import { botInput } from '../src/sim/bot';
import { generateLevel } from '../src/sim/level';
import { GuestSync, HostSync, Report, Snapshot } from '../src/sim/sync';
import { Input, World, noInput } from '../src/sim/world';

/** Plays one level as host and guest. `lag` is the delay each way, in sixtieths of a second. */
function playOnline(seed: number, index: number, guestIdx: number, lag: number, seconds = 400, ghostIdx = -1) {
  const host = new World(generateLevel(seed, index)), guest = new World(generateLevel(seed, index));
  const hs = new HostSync(), gs = new GuestSync(guestIdx);
  const toGuest: { at: number; msg: string }[] = [], toHost: { at: number; msg: string }[] = [];
  let guestInput: Input = noInput();
  let worstGap = 0, hostSplash = 0, snapBytes = 0, snaps = 0, wonAt = -1;
  const dt = 1 / 60;
  let tick = 0;
  for (; tick < seconds * 60; tick++) {
    // Messages that have "arrived" by now.
    while (toHost.length && toHost[0].at <= tick) guestInput = hs.applyReport(host, guestIdx, JSON.parse(toHost.shift()!.msg) as Report);
    while (toGuest.length && toGuest[0].at <= tick) gs.apply(guest, JSON.parse(toGuest.shift()!.msg) as Snapshot);

    // Optionally, one animal loses all its lives early on (only the host can decide that).
    if (ghostIdx >= 0 && tick >= 120 && tick < 2000 && host.heroes[ghostIdx].state === 'alive' && !host.heroes[ghostIdx].wentOut) {
      host.heroes[ghostIdx].inv = 0;
      host.hurtHero(host.heroes[ghostIdx], 99, 0, 0);
    }
    if (ghostIdx >= 0) host.heroes[1 - ghostIdx].lives = 3; // the other one must last, or the test is about luck

    // Host's phone.
    const hostInput = botInput(host, 1 - guestIdx, { hunt: true });
    const inputs = [noInput(), noInput()];
    inputs[1 - guestIdx] = hostInput; inputs[guestIdx] = guestInput;
    host.step(dt, inputs);
    hs.afterStep(host);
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
          console.log(`${tag} lag ${lag} guest ${guestIdx}: ${r.host.status} at ${r.time.toFixed(0)}s, guest sees ${r.guest.status}, lives ${r.host.heroes.map((h) => h.lives)}, gap ${r.worstGap.toFixed(0)}px, ${r.bytesPerSecond} bytes/s, splashes ${r.hostSplash}`);
          expect(r.host.status, tag).toBe('won');
          expect(r.guest.status, tag).toBe('won');
          expect(r.guest.enemies.length, tag).toBe(r.host.enemies.length);
          expect(Array.from(r.guest.tiles), tag).toEqual(Array.from(r.host.tiles));
          expect(r.guest.heroes.map((h) => [h.hp, h.lives]), tag).toEqual(r.host.heroes.map((h) => [h.hp, h.lives]));
          expect(r.worstGap, tag).toBeLessThan(160);
          expect(r.guest.relics.map((x) => x.taken), tag).toEqual(r.host.relics.map((x) => x.taken));
        }
      }, 60000);
    }
  }

  for (const [guestIdx, ghostIdx] of [[0, 0], [0, 1], [1, 0], [1, 1]]) {
    it(`host and guest agree when the ${ghostIdx ? 'unicorn' : 'T-Rex'} becomes a ghost, guest as the ${guestIdx ? 'unicorn' : 'T-Rex'}`, () => {
      for (const [seed, index] of [[2, 3], [3, 4]]) {
        const r = playOnline(seed, index, guestIdx, 6, 900, ghostIdx);
        const tag = `seed ${seed} level ${index}`;
        expect(r.host.heroes[ghostIdx].wentOut, tag).toBe(true);
        expect(r.host.status, tag).toBe('won');
        expect(r.guest.status, tag).toBe('won');
        expect(r.guest.shrineUsed, tag).toBe(r.host.shrineUsed);
        expect(r.guest.heroes.map((h) => [h.state, h.hp, h.lives]), tag).toEqual(r.host.heroes.map((h) => [h.state, h.hp, h.lives]));
        expect(Array.from(r.guest.tiles), tag).toEqual(Array.from(r.host.tiles));
      }
    }, 120000);
  }
});

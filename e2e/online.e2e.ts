// Two "phones" (two separate browser windows) playing together through a local
// meeting-point server. This is the closest a test can get to real online play;
// phones on different networks still need trying by hand now and then.
import { expect, test } from '@playwright/test';
import { expectNoProblems, openGame, peek, playing } from './support';

const SERVER = 'peerserver=127.0.0.1:9000';
// The connection library grumbles on the console while it is finding its way; that is not a fault in the game.
const CHATTER = [/peerjs/i, /WebRTC/i, /ICE/i, /Failed to load resource/i, /ERR_/i];

test('a friend joins with the room code, they play together, and the computer takes over if the friend leaves', async ({ browser }) => {
  test.setTimeout(150_000);
  const phone = { viewport: { width: 844, height: 390 }, hasTouch: true };
  const hostContext = await browser.newContext(phone), guestContext = await browser.newContext(phone);
  const host = await hostContext.newPage(), guest = await guestContext.newPage();

  // The host ticks "play with a friend" and picks the T-Rex. The game starts at once with the computer as partner.
  const hostProblems = await openGame(host, `?${SERVER}&seed=2&level=1`);
  await host.check('#with-friend');
  await host.click('#pick-trex');
  await playing(host);
  await expect(host.locator('#net-chip')).toBeVisible();
  await host.waitForFunction(() => /Waiting for a friend/.test(window.__game.online.status), null, { timeout: 30_000 });
  const code = await peek(host, (g) => g.online.code as string);
  expect(code).toMatch(/^[A-Z0-9]{5}$/);
  await expect(host.locator('#net-text')).toContainText(code);
  await expect(host.locator('#invite')).toBeVisible();

  // The friend opens the invite link and taps Join.
  const guestProblems = await openGame(guest, `?${SERVER}&join=${code}`);
  await expect(guest.locator('#join-code')).toHaveValue(code);
  await guest.click('#join');
  await expect(guest.locator('#menu')).toBeHidden({ timeout: 60_000 });
  await guest.waitForFunction(() => window.__game?.online.linked === true && window.__game.session.world.time > 0.2, null, { timeout: 30_000 });
  await host.waitForFunction(() => window.__game.online.linked === true);
  await expect(host.locator('#invite')).toBeHidden();

  // Same level on both, and the friend has the other animal.
  expect(await peek(guest, (g) => [g.session.world.level.seed, g.session.world.level.index, g.session.player])).toEqual([2, 1, 1]);
  expect(await peek(guest, (g) => Array.from(g.session.world.level.tiles as Uint8Array).join('')))
    .toBe(await peek(host, (g) => Array.from(g.session.world.level.tiles as Uint8Array).join('')));

  // The friend walks; the host's phone sees the Unicorn move to the same place.
  await peek(host, (g) => { g.session.world.enemies.length = 0; });
  const x0 = await peek(host, (g) => g.session.world.heroes[1].x as number);
  await guest.keyboard.down('d');
  await host.waitForFunction((x) => window.__game.session.world.heroes[1].x > x + 60, x0, { timeout: 20_000 });
  await guest.keyboard.up('d');
  await host.waitForTimeout(700);
  const onHost = await peek(host, (g) => g.session.world.heroes[1].x as number), onGuest = await peek(guest, (g) => g.session.world.heroes[1].x as number);
  expect(Math.abs(onHost - onGuest)).toBeLessThan(40);

  // What the host decides reaches the friend: the host's T-Rex loses a heart.
  await peek(host, (g) => { const h = g.session.world.heroes[0]; h.inv = 0; g.session.world.hurtHero(h, 1, h.x + 10, h.y); });
  await guest.waitForFunction(() => { const h = window.__game.session.world.heroes[0]; return h.hp === h.maxHp - 1; }, null, { timeout: 10_000 });

  // The friend closes the game: the host carries on with the computer.
  await guestContext.close();
  await host.waitForFunction(() => window.__game.online.linked === false, null, { timeout: 40_000 });
  await expect(host.locator('#net-text')).toContainText(/disconnected/i);
  const t0 = await peek(host, (g) => g.session.world.time as number);
  await host.waitForFunction((t) => window.__game.session.world.time > t + 0.5, t0);
  await expect(host.locator('#invite')).toBeVisible(); // ready to invite them back

  expectNoProblems(hostProblems, CHATTER);
  expectNoProblems(guestProblems, CHATTER);
  await hostContext.close();
});

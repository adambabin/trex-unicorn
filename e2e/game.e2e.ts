// The game in a real browser, from the menu to the end-of-level card.
// The rules themselves are tested (much faster) in tests/; these make sure the
// pieces a player touches are wired together: menus, the picture, the thumb
// stick and buttons, saving, and the level-finished flow.
import { expect, test } from '@playwright/test';
import { expectNoProblems, openGame, peek, pick, playing, winNow } from './support';

test('the menu loads with nothing going wrong @live', async ({ page }) => {
  const problems = await openGame(page);
  await expect(page).toHaveTitle(/T-Rex/);
  await expect(page.locator('#pick-trex')).toBeVisible();
  await expect(page.locator('#pick-unicorn')).toBeVisible();
  await expect(page.locator('#wallet')).toContainText('💎 0');
  await expect(page.locator('#resume')).toBeHidden();
  await expect(page.locator('#end')).toBeHidden();
  await expect(page.locator('#rotate')).toBeHidden();
  expectNoProblems(problems);
});

test('picking an animal starts a level that runs, draws and answers the keyboard @live', async ({ page }) => {
  const problems = await openGame(page, '?seed=3&level=1');
  await pick(page, 'unicorn');
  expect(await peek(page, (g) => g.session.player)).toBe(1);
  expect(await peek(page, (g) => [g.session.world.level.seed, g.session.world.level.index])).toEqual([3, 1]);

  // The picture is really being drawn: a blank or one-colour screen makes a tiny image.
  const picture = await page.locator('#game canvas').screenshot();
  expect(picture.byteLength).toBeGreaterThan(15_000);

  // Holding D walks the player's animal to the right.
  const x0 = await peek(page, (g) => g.session.world.heroes[1].x);
  await page.keyboard.down('d');
  await page.waitForFunction((x) => window.__game.session.world.heroes[1].x > x + 40, x0);
  await page.keyboard.up('d');
  // The computer partner is playing the other animal.
  const t0 = await peek(page, (g) => g.session.world.time);
  await page.waitForFunction((t) => window.__game.session.world.time > t + 0.5, t0);
  expectNoProblems(problems);
});

test('the thumb stick and the buttons work with two fingers at once', async ({ page }) => {
  const problems = await openGame(page, '?seed=3&level=1');
  await pick(page, 'trex');
  await peek(page, (g) => { g.session.world.enemies.length = 0; }); // peace and quiet
  const touch = await page.context().newCDPSession(page);
  const fingers = (type: string, points: { x: number; y: number; id: number }[]) => touch.send('Input.dispatchTouchEvent', { type: type as 'touchStart', touchPoints: points });

  // Left thumb down on the left half, then dragged right: the stick appears there and the T-Rex walks right.
  const x0 = await peek(page, (g) => g.session.world.heroes[0].x);
  await fingers('touchStart', [{ x: 150, y: 250, id: 1 }]);
  await fingers('touchMove', [{ x: 230, y: 250, id: 1 }]);
  await page.waitForFunction(() => window.__game.session.input.mx > 0.9);
  await page.waitForFunction((x) => window.__game.session.world.heroes[0].x > x + 30, x0);
  expect(await peek(page, (g) => g.session.touch)).toBe(true);

  // Right thumb on the attack button while the left is still down.
  const button = await peek(page, (g) => { const ui = g.game.scene.getScene('ui'); const zoom = g.game.scale.zoom; return { x: ui.attack.x * zoom, y: ui.attack.y * zoom }; });
  await fingers('touchStart', [{ x: 230, y: 250, id: 1 }, { x: button.x, y: button.y, id: 2 }]);
  await page.waitForFunction(() => window.__game.session.input.attack === true && window.__game.session.input.mx > 0.9);
  await page.waitForFunction(() => window.__game.session.world.heroes[0].atkCd > 0); // the T-Rex really chomped

  // Lift the right thumb: attack stops, the stick carries on. Lift the left: everything stops.
  await fingers('touchEnd', [{ x: button.x, y: button.y, id: 2 }]);
  await page.waitForFunction(() => window.__game.session.input.attack === false && window.__game.session.input.mx > 0.9);
  await fingers('touchEnd', [{ x: 230, y: 250, id: 1 }]);
  await page.waitForFunction(() => window.__game.session.input.mx === 0 && window.__game.session.input.my === 0);
  expectNoProblems(problems);
});

test('finishing a level pays out, moves on, and the mission can be continued after closing the page', async ({ page }) => {
  const problems = await openGame(page, '?seed=3&level=1');
  await pick(page, 'trex');
  await winNow(page);
  await expect(page.locator('#end')).toBeVisible();
  await expect(page.locator('#end-title')).toHaveText('Level 1 cleared!');
  await expect(page.locator('#end-text')).toContainText('★');
  await expect(page.locator('#again')).toHaveText('Level 2');
  const saved = await page.evaluate(() => JSON.parse(localStorage.getItem('trex-unicorn-profile-v1') || '{}'));
  expect(saved.levelsWon).toBe(1);
  expect(saved.stars).toBeGreaterThanOrEqual(1);
  expect(saved.gems).toBeGreaterThanOrEqual(3); // at least the gems for one star

  await page.click('#again');
  await expect(page.locator('#end')).toBeHidden();
  await playing(page);
  expect(await peek(page, (g) => g.session.mission.index)).toBe(2);

  // Close and reopen: the menu offers to carry on from Level 2, with the gems still there.
  await page.goto('./');
  await expect(page.locator('#resume')).toBeVisible();
  await expect(page.locator('#resume')).toContainText('Level 2 of 5 as the T-Rex');
  await expect(page.locator('#wallet')).toContainText(`💎 ${saved.gems}`);
  await page.click('#resume');
  await playing(page);
  expect(await peek(page, (g) => [g.session.mission.seed, g.session.mission.index, g.session.player])).toEqual([3, 2, 0]);

  // The Menu button on the end card goes back to the menu.
  await peek(page, (g) => { for (const h of g.session.world.heroes) { h.inv = 0; g.session.world.hurtHero(h, 99, h.x, h.y); } });
  await expect(page.locator('#end-title')).toHaveText('Both ghosts!');
  await page.click('#to-menu');
  await expect(page.locator('#menu')).toBeVisible();
  expectNoProblems(problems);
});

test('the Pause button stops the level, and Save and quit goes back to the menu with the mission kept', async ({ page }) => {
  const problems = await openGame(page, '?seed=3&level=2');
  await pick(page, 'trex');
  await page.click('#pause');
  await expect(page.locator('#paused')).toBeVisible();
  await expect(page.locator('#paused-text')).toContainText('Your mission is saved');
  const t0 = await peek(page, (g) => g.session.world.time);
  await page.waitForTimeout(600);
  expect(await peek(page, (g) => g.session.world.time)).toBe(t0); // nothing moves while paused

  await page.click('#keep-playing');
  await expect(page.locator('#paused')).toBeHidden();
  await page.waitForFunction((t) => window.__game.session.world.time > t + 0.3, t0);

  // Escape on a keyboard opens it too.
  await page.keyboard.press('Escape');
  await expect(page.locator('#paused')).toBeVisible();
  await page.click('#quit');
  await expect(page.locator('#menu')).toBeVisible();
  await expect(page.locator('#pause')).toBeHidden();
  await expect(page.locator('#resume')).toContainText('Level 2 of 5 as the T-Rex');
  await page.click('#resume');
  await playing(page);
  expect(await peek(page, (g) => [g.session.mission.seed, g.session.mission.index])).toEqual([3, 2]);
  expectNoProblems(problems);
});

test('Pause works while the other thumb is still on the stick or holding the screen', async ({ page }) => {
  // Phones send no "click" to a button tapped while another finger is down, so Pause
  // must answer the finger touching it, not wait for a click.
  const problems = await openGame(page, '?seed=3&level=2');
  await pick(page, 'trex');
  await peek(page, (g) => { g.session.world.enemies.length = 0; });
  const touch = await page.context().newCDPSession(page);
  const fingers = (type: string, points: { x: number; y: number; id: number }[]) => touch.send('Input.dispatchTouchEvent', { type: type as 'touchStart', touchPoints: points });
  const box = (await page.locator('#pause').boundingBox())!;
  // The left side of the button, so the tap is on the left half of the screen where the stick lives.
  const p = { x: box.x + box.width * 0.25, y: box.y + box.height / 2, id: 2 };

  await fingers('touchStart', [{ x: 150, y: 250, id: 1 }]);
  await fingers('touchMove', [{ x: 230, y: 250, id: 1 }]);
  await page.waitForFunction(() => window.__game.session.input.mx > 0.9);
  await fingers('touchStart', [{ x: 230, y: 250, id: 1 }, p]);
  await fingers('touchEnd', [p]);
  await expect(page.locator('#paused')).toBeVisible();
  const t0 = await peek(page, (g) => g.session.world.time);
  await page.waitForTimeout(400);
  expect(await peek(page, (g) => g.session.world.time)).toBe(t0);
  await fingers('touchEnd', [{ x: 230, y: 250, id: 1 }]);

  // Keep playing, then a plain one-finger tap on the button's left side pauses again,
  // and that tap does not grab the thumb stick on its way.
  await page.click('#keep-playing');
  await expect(page.locator('#paused')).toBeHidden();
  const q = { ...p, id: 3 };
  await fingers('touchStart', [q]);
  await expect(page.locator('#paused')).toBeVisible();
  expect(await peek(page, (g) => g.game.scene.getScene('ui').stick.pointer)).toBe(-1);
  await fingers('touchEnd', [q]);
  await page.waitForTimeout(200);
  await expect(page.locator('#paused')).toBeVisible(); // the lifting finger does not tap anything on the card
  expectNoProblems(problems);
});

test('tapping an animal by accident and quitting straight away keeps the mission that was in progress', async ({ page }) => {
  const problems = await openGame(page, '?seed=3&level=3');
  await pick(page, 'trex'); // a mission at Level 3, saved on the phone
  await page.click('#pause');
  await page.click('#quit');
  await expect(page.locator('#resume')).toContainText('Level 3 of 5 as the T-Rex');

  // Oops: the Unicorn button starts a brand new mission.
  await page.goto('./?seed=3');
  await pick(page, 'unicorn');
  expect(await peek(page, (g) => [g.session.mission.index, g.session.player])).toEqual([1, 1]);
  await page.click('#pause');
  await expect(page.locator('#paused-text')).toContainText('keeps your earlier mission (Level 3 of 5 as the T-Rex)');
  await page.click('#quit');
  await expect(page.locator('#resume')).toContainText('Level 3 of 5 as the T-Rex');

  // Once a level of the new mission is won, the new mission is the one kept.
  await page.goto('./?seed=3');
  await pick(page, 'unicorn');
  await winNow(page);
  await expect(page.locator('#end-title')).toHaveText('Level 1 cleared!');
  await page.click('#to-menu');
  await expect(page.locator('#resume')).toContainText('Level 2 of 5 as the Unicorn');
  expectNoProblems(problems);
});

test('losing a level offers another go with a new layout', async ({ page }) => {
  const problems = await openGame(page, '?seed=4&level=2');
  await pick(page, 'unicorn');
  const before = await peek(page, (g) => Array.from(g.session.world.tiles as Uint8Array).join(''));
  await peek(page, (g) => { for (const h of g.session.world.heroes) { h.inv = 0; g.session.world.hurtHero(h, 99, h.x, h.y); } });
  await expect(page.locator('#end')).toBeVisible();
  await expect(page.locator('#end-title')).toHaveText('Both ghosts!');
  await page.click('#again');
  await expect(page.locator('#end')).toBeHidden();
  await playing(page);
  expect(await peek(page, (g) => [g.session.mission.index, g.session.mission.retry])).toEqual([2, 1]);
  expect(await peek(page, (g) => Array.from(g.session.world.tiles as Uint8Array).join(''))).not.toBe(before);
  expect(await peek(page, (g) => g.session.world.heroes.map((h: { state: string }) => h.state))).toEqual(['alive', 'alive']);
  expectNoProblems(problems);
});

test('the last level ends the mission and offers a new one', async ({ page }) => {
  const problems = await openGame(page, '?seed=3&level=5');
  await pick(page, 'trex');
  await winNow(page); // beats the boss
  await expect(page.locator('#end-title')).toHaveText('Mission complete!');
  await expect(page.locator('#swap')).toBeVisible();
  expect(await page.evaluate(() => localStorage.getItem('trex-unicorn-mission-v1'))).toBeNull(); // nothing left to continue
  expect(await page.evaluate(() => JSON.parse(localStorage.getItem('trex-unicorn-profile-v1')!).missionsWon)).toBe(1);
  await page.click('#swap');
  await playing(page);
  expect(await peek(page, (g) => [g.session.mission.index, g.session.player])).toEqual([1, 1]);
  expectNoProblems(problems);
});

test('upgrades can be bought, are remembered, and change the game', async ({ page }) => {
  await page.addInitScript(() => {
    if (!localStorage.getItem('trex-unicorn-profile-v1')) localStorage.setItem('trex-unicorn-profile-v1', JSON.stringify({ gems: 100 }));
  });
  const problems = await openGame(page, '?seed=3&level=1');
  await page.click('#open-shop');
  await expect(page.locator('#shop')).toBeVisible();
  await expect(page.locator('#shop-gems')).toContainText('100');
  await expect(page.locator('#buy-trex-hearts')).toHaveText('💎 40');
  await page.click('#buy-trex-hearts');
  await expect(page.locator('#shop-gems')).toContainText('60');
  await expect(page.locator('#buy-trex-hearts')).toHaveText('💎 90');
  await expect(page.locator('#buy-trex-hearts')).toBeDisabled(); // cannot afford the second step
  await expect(page.locator('#buy-unicorn-attack')).toBeDisabled(); // 80 gems, only 60 left
  await page.click('#shop-close');
  await expect(page.locator('#wallet')).toContainText('💎 60');

  await page.click('#open-records');
  await expect(page.locator('#records-body')).toContainText('Gems in the bank');
  await page.click('#records-close');

  await page.reload();
  await expect(page.locator('#wallet')).toContainText('💎 60');
  await pick(page, 'trex');
  expect(await peek(page, (g) => g.session.world.heroes[0].maxHp)).toBe(5); // 4 hearts plus the one just bought
  expectNoProblems(problems);
});

test('harder tiers are locked until enough stars are earned, then can be picked', async ({ page }) => {
  const problems = await openGame(page);
  await expect(page.locator('#tier-1')).toBeEnabled();
  await expect(page.locator('#tier-2')).toBeDisabled();
  await expect(page.locator('#tier-3')).toBeDisabled();

  await page.evaluate(() => localStorage.setItem('trex-unicorn-profile-v1', JSON.stringify({ stars: 15 })));
  await page.reload();
  await expect(page.locator('#tier-2')).toBeEnabled();
  await expect(page.locator('#tier-3')).toBeDisabled();
  await page.click('#tier-2');
  await pick(page, 'trex');
  expect(await peek(page, (g) => [g.session.mission.tier, g.session.world.level.tier])).toEqual([2, 2]);
  expectNoProblems(problems);
});

test('Snow is locked until enough stars are earned, then can be picked and played', async ({ page }) => {
  const problems = await openGame(page);
  await expect(page.locator('#biome-jungle')).toBeEnabled();
  await expect(page.locator('#biome-snow')).toBeDisabled();

  await page.evaluate(() => localStorage.setItem('trex-unicorn-profile-v1', JSON.stringify({ stars: 10 })));
  await page.reload();
  await expect(page.locator('#biome-snow')).toBeEnabled();
  await page.click('#biome-snow');
  await expect(page.locator('#tier-note')).toContainText('Snow');
  await pick(page, 'unicorn');
  expect(await peek(page, (g) => [g.session.mission.biome, g.session.world.level.biome])).toEqual(['snow', 'snow']);
  // Leaving and coming back offers to continue the Snow mission.
  await page.reload();
  await expect(page.locator('#resume')).toContainText('Snow');
  expectNoProblems(problems);
});

test('the Volcano is locked until enough stars are earned, then can be picked and played', async ({ page }) => {
  const problems = await openGame(page);
  await expect(page.locator('#biome-volcano')).toBeDisabled();
  await expect(page.locator('#biome-volcano')).toContainText('25');

  await page.evaluate(() => localStorage.setItem('trex-unicorn-profile-v1', JSON.stringify({ stars: 25 })));
  await page.reload();
  await expect(page.locator('#biome-volcano')).toBeEnabled();
  await page.click('#biome-volcano');
  await expect(page.locator('#tier-note')).toContainText('Volcano');
  await pick(page, 'trex');
  expect(await peek(page, (g) => [g.session.mission.biome, g.session.world.level.biome])).toEqual(['volcano', 'volcano']);
  await page.reload();
  await expect(page.locator('#resume')).toContainText('Volcano');
  // Records has a place for Volcano missions.
  await page.click('#open-records');
  await expect(page.locator('#records')).toContainText('Volcano');
  expectNoProblems(problems);
});

test('a fire vent in the Volcano warns, then burns an animal standing on it', async ({ page }) => {
  // Volcano seed 2, level 3 has a patch of fire vents.
  const problems = await openGame(page, '?seed=2&level=3&biome=volcano');
  await pick(page, 'trex');
  // Stand the T-Rex on a vent (no enemies about, partner kept still and out of the way).
  const hearts = await page.evaluate(`(() => {
    const w = window.__game.session.world, h = w.heroes[0];
    w.enemies.length = 0;
    const step = w.step;
    w.step = function (dt, inp) { inp[1] = { mx: 0, my: 0 }; return step.call(this, dt, inp); };
    const i = w.level.ground.indexOf(3);
    if (i < 0) return -1;
    h.x = (i % w.cols + 0.5) * 48; h.y = (Math.floor(i / w.cols) + 0.5) * 48; h.safeX = h.x; h.safeY = h.y; h.warp++;
    return h.hp;
  })()`) as number;
  expect(hearts).toBeGreaterThan(0);
  // The hint says what the vents do, and within one round of the vents the fire takes a heart.
  await page.waitForFunction(() => (window.__game.game.scene.getScene('ui') as unknown as { hint: { text: string } }).hint.text.includes('Fire vents'));
  await page.waitForFunction((hp) => window.__game.session.world.heroes[0].hp === hp - 1, hearts, { timeout: 8000 });
  expectNoProblems(problems);
});

test('the T-Rex shoves a stone block over by walking into it', async ({ page }) => {
  // Volcano seed 1, level 2 has stone blocks in a doorway.
  const problems = await openGame(page, '?seed=1&level=2&biome=volcano');
  await pick(page, 'trex');
  // Stand the T-Rex beside a block (no enemies about, partner kept still) and find which way the block is.
  const key = await page.evaluate(`(() => {
    const w = window.__game.session.world, h = w.heroes[0];
    w.enemies.length = 0;
    const step = w.step;
    w.step = function (dt, inp) { inp[1] = { mx: 0, my: 0 }; return step.call(this, dt, inp); };
    const b = w.squares(10)[0];
    for (const [ox, oy, k] of [[-60, 0, 'd'], [60, 0, 'a'], [0, -60, 's'], [0, 60, 'w']]) {
      if (w.canStand(b.x + ox, b.y + oy, h.r)) { h.x = b.x + ox; h.y = b.y + oy; h.safeX = h.x; h.safeY = h.y; h.warp++; return k; }
    }
    return '';
  })()`) as string;
  expect(key).not.toBe('');
  const blocks = () => peek(page, (g) => g.session.world.squares(10).length);
  const before = await blocks();
  expect(before).toBeGreaterThan(0);
  await page.waitForTimeout(300);
  expect(await blocks()).toBe(before); // standing beside it does nothing
  await page.keyboard.down(key); await page.waitForTimeout(1200); await page.keyboard.up(key);
  expect(await blocks()).toBe(before - 1);
  expectNoProblems(problems);
});

test('the computer can play a Volcano level on screen, with its golems, wisps and slugs', async ({ page }) => {
  test.setTimeout(240_000);
  const problems = await openGame(page, '?seed=1&level=2&biome=volcano&auto=1');
  await pick(page, 'trex');
  const kinds = await peek(page, (g) => g.session.world.enemies.map((e: { kind: string }) => e.kind));
  expect(kinds).toContain('slug');
  expect(kinds).not.toContain('plant');
  await page.waitForFunction(() => window.__game.session.world.status !== 'play', null, { timeout: 200_000 });
  expect(await peek(page, (g) => g.session.world.status)).toBe('won');
  expectNoProblems(problems);
});

test('the Volcano boss level shows the Lava Serpent, and a STOMP cracks its stone scales', async ({ page }) => {
  const problems = await openGame(page, '?seed=1&level=5&biome=volcano');
  await pick(page, 'trex');
  // Put the T-Rex beside the boss (kept still), so the Serpent is on screen being drawn.
  await page.evaluate(`(() => {
    const w = window.__game.session.world;
    const boss = w.enemies.find((e) => e.kind === 'boss');
    w.enemies.length = 0; w.enemies.push(boss); boss.stun = 99; boss.awake = true;
    w.heroes.forEach((h, i) => { h.x = boss.x - 110; h.y = boss.y + (i ? 70 : 0); h.safeX = h.x; h.safeY = h.y; h.warp++; });
  })()`);
  await page.waitForTimeout(400);
  expect(await peek(page, (g) => [g.session.world.enemies[0].cracked, g.session.world.enemies[0].hornTurn])).toEqual([false, false]);
  await page.keyboard.down('k'); await page.waitForTimeout(150); await page.keyboard.up('k');
  await page.waitForTimeout(700);
  expect(await peek(page, (g) => g.session.world.enemies[0].cracked)).toBe(true);
  expectNoProblems(problems);
});

test('the Unicorn shatters a wall of ice with JAB', async ({ page }) => {
  // Snow seed 1, level 2 has an ice wall (the address option opens Snow without the stars).
  const problems = await openGame(page, '?seed=1&level=2&biome=snow');
  await pick(page, 'unicorn');
  const ICE = 9;
  /** Stand one animal two squares from the ice, with the other far away so the computer partner cannot help. */
  const standBy = (who: number) => page.evaluate(`(() => {
    const w = window.__game.session.world; w.enemies.length = 0;
    const t = w.squares(${ICE})[0], tx = Math.floor(t.x / 48), ty = Math.floor(t.y / 48);
    for (const [dx, dy] of [[2, 0], [-2, 0], [0, 2], [0, -2]]) {
      if (w.tileAt(tx + dx, ty + dy) !== 0 || w.tileAt(tx + dx / 2, ty + dy / 2) !== 0) continue;
      const h = w.heroes[${who}]; h.x = (tx + dx / 2 + 0.5) * 48 + dx * 10; h.y = (ty + dy / 2 + 0.5) * 48 + dy * 10; h.safeX = h.x; h.safeY = h.y; h.warp++;
      return true;
    }
    return false;
  })()`);
  const iceLeft = () => peek(page, (g) => g.session.world.squares(9).length);
  expect(await iceLeft()).toBeGreaterThan(0);
  const before = await iceLeft();
  expect(await standBy(1)).toBe(true);
  for (let i = 0; i < 6 && (await iceLeft()) > 0; i++) {
    await page.keyboard.down('j'); await page.waitForTimeout(120); await page.keyboard.up('j'); await page.waitForTimeout(450);
  }
  expect(await iceLeft()).toBeLessThan(before);
  expectNoProblems(problems);
});

test('the computer can play a whole level from start to finish on screen', async ({ page }) => {
  test.setTimeout(240_000);
  const problems = await openGame(page, '?seed=1&level=1&auto=1');
  await pick(page, 'trex');
  await page.waitForFunction(() => window.__game.session.world.status !== 'play', null, { timeout: 200_000 });
  expect(await peek(page, (g) => g.session.world.status)).toBe('won');
  await expect(page.locator('#end-title')).toHaveText('Level 1 cleared!');
  expectNoProblems(problems);
});

test('the computer can play a Snow level on screen, with its crabs, bats and cubs', async ({ page }) => {
  test.setTimeout(240_000);
  const problems = await openGame(page, '?seed=2&level=2&biome=snow&auto=1');
  await pick(page, 'unicorn');
  const kinds = await peek(page, (g) => g.session.world.enemies.map((e: { kind: string }) => e.kind));
  expect(kinds).toContain('cub');
  expect(kinds).not.toContain('plant');
  await page.waitForFunction(() => window.__game.session.world.status !== 'play', null, { timeout: 200_000 });
  expect(await peek(page, (g) => g.session.world.status)).toBe('won');
  expectNoProblems(problems);
});

test('in a windy patch of Snow the FLY button does nothing, and on calm ground it works', async ({ page }) => {
  const problems = await openGame(page, '?seed=2&level=2&biome=snow');
  await pick(page, 'unicorn');
  // This level has both slippery ice and wind painted on it.
  const kinds = await peek(page, (g) => [1, 2].map((k) => g.session.world.level.ground.filter((x: number) => x === k).length));
  expect(kinds[0]).toBeGreaterThan(0);
  expect(kinds[1]).toBeGreaterThan(0);
  // On the calm ground of the first room, holding FLY takes off.
  await page.keyboard.down('k'); await page.waitForTimeout(300);
  expect(await peek(page, (g) => g.session.world.heroes[1].flying)).toBe(true);
  await page.keyboard.up('k'); await page.waitForTimeout(200);
  // Put both animals in the middle of the wind (no enemies about) and try again.
  await page.evaluate(`(() => {
    const w = window.__game.session.world, l = w.level;
    w.enemies.length = 0;
    const i = l.ground.findIndex((g, j) => g === 2 && l.ground[j + 1] === 2 && l.ground[j + l.w] === 2);
    const x = (i % l.w + 1) * 48, y = (Math.floor(i / l.w) + 1) * 48;
    w.heroes.forEach((h, k) => { h.x = x + k * 30 - 15; h.y = y; h.safeX = h.x; h.safeY = h.y; h.warp++; });
  })()`);
  await page.waitForTimeout(300);
  await page.keyboard.down('k'); await page.waitForTimeout(400);
  expect(await peek(page, (g) => g.session.world.heroes[1].flying)).toBe(false);
  await page.keyboard.up('k');
  expectNoProblems(problems);
});

test('the Snow boss level shows the Yeti, and the horn cracks its ice', async ({ page }) => {
  const problems = await openGame(page, '?seed=1&level=5&biome=snow');
  await pick(page, 'unicorn');
  // Put the Unicorn beside the boss (kept still), so the Yeti is on screen being drawn.
  await page.evaluate(`(() => {
    const w = window.__game.session.world;
    const boss = w.enemies.find((e) => e.kind === 'boss');
    w.enemies.length = 0; w.enemies.push(boss); boss.stun = 99; boss.awake = true;
    w.heroes.forEach((h, i) => { h.x = boss.x - 110; h.y = boss.y + (i ? 0 : 70); h.safeX = h.x; h.safeY = h.y; h.fx = 1; h.fy = 0; h.warp++; });
  })()`);
  await page.waitForTimeout(400);
  expect(await peek(page, (g) => g.session.world.enemies[0].cracked)).toBe(false);
  await page.keyboard.down('j'); await page.waitForTimeout(150); await page.keyboard.up('j');
  await page.waitForTimeout(300);
  expect(await peek(page, (g) => g.session.world.enemies[0].cracked)).toBe(true);
  expectNoProblems(problems);
});

test.describe('a phone held upright', () => {
  test.use({ viewport: { width: 390, height: 844 }, isMobile: true });

  test('can use the menu, is asked to turn sideways only to play, and the level waits', async ({ page }) => {
    const problems = await openGame(page, '?seed=3&level=1');
    await expect(page.locator('#rotate')).toBeHidden();
    // Everything on the menu fits across the screen.
    for (const id of ['#pick-trex', '#pick-unicorn', '#open-shop', '#open-records', '#join']) {
      const box = (await page.locator(id).boundingBox())!;
      expect(box.x, id).toBeGreaterThanOrEqual(0);
      expect(box.x + box.width, id).toBeLessThanOrEqual(390);
    }
    await page.click('#open-shop');
    const done = (await page.locator('#shop-close').boundingBox())!;
    expect(done.x + done.width).toBeLessThanOrEqual(390);
    await page.click('#shop-close');

    await page.click('#pick-trex');
    await expect(page.locator('#rotate')).toBeVisible();
    await page.waitForFunction(() => !!window.__game);
    await page.waitForTimeout(600);
    const t0 = await peek(page, (g) => g.session.world.time);
    await page.waitForTimeout(600);
    expect(await peek(page, (g) => g.session.world.time)).toBe(t0); // paused while upright

    await page.setViewportSize({ width: 844, height: 390 }); // turn the phone
    await expect(page.locator('#rotate')).toBeHidden();
    await page.waitForFunction((t) => window.__game.session.world.time > t + 0.3, t0);
    expectNoProblems(problems);
  });
});

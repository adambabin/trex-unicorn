// The one-file build that is published as a Claude Artifact for trying the game
// on a phone before anything is merged ("npm run artifact").
import { existsSync, readdirSync } from 'node:fs';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { expect, test } from '@playwright/test';
import { peek } from './support';

test('the Claude Artifact build is a single file that plays, with online play hidden', async ({ page }) => {
  const file = resolve('dist-artifact/index.html');
  expect(existsSync(file), 'run "npm run artifact" first ("npm run e2e" does)').toBe(true);
  expect(readdirSync(resolve('dist-artifact')).filter((f) => f.endsWith('.js') || f === 'assets')).toEqual([]); // the code is inside the page

  const problems: string[] = [];
  page.on('pageerror', (e) => problems.push(e.message));
  await page.goto(pathToFileURL(file).href + '?seed=3&level=1');
  await expect(page.locator('#menu')).toBeVisible();
  await expect(page.locator('#friend')).toBeHidden(); // connections between phones are blocked inside an artifact
  await expect(page.locator('#help-friend')).toBeHidden(); // nor does How to play talk about friends there
  await page.click('#pick-trex');
  await page.waitForFunction(() => window.__game?.session.world.time > 0.3);
  expect(await peek(page, (g) => g.session.world.status)).toBe('play');
  expect(problems).toEqual([]);
});

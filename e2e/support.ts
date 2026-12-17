// Shared tools for the browser tests.
import { Page, expect } from '@playwright/test';

/** What the game exposes on the page for tests (see main.ts). Loosely typed on purpose. */
export type Game = { session: any; online: any; game: any };
declare global { interface Window { __game: Game } }

/**
 * Open the game and start listening for anything going wrong on the page.
 * Returns the list of problems; `expectNoProblems` at the end of a test fails it if there were any.
 */
export async function openGame(page: Page, query = ''): Promise<string[]> {
  const problems: string[] = [];
  page.on('pageerror', (e) => problems.push(`page error: ${e.message}`));
  page.on('console', (m) => { if (m.type() === 'error') problems.push(`console error: ${m.text()}`); });
  await page.goto('./' + query);
  await expect(page.locator('#menu')).toBeVisible();
  return problems;
}

export function expectNoProblems(problems: string[], allow: RegExp[] = []) {
  expect(problems.filter((p) => !allow.some((a) => a.test(p)))).toEqual([]);
}

/** Pick an animal on the menu and wait until the level is really running. */
export async function pick(page: Page, animal: 'trex' | 'unicorn') {
  await page.click(`#pick-${animal}`);
  await expect(page.locator('#menu')).toBeHidden();
  await playing(page);
}

/** Wait until the game clock is moving. */
export async function playing(page: Page) {
  await page.waitForFunction(() => window.__game?.session.world.status === 'play' && window.__game.session.world.time > 0.2);
}

/** Read something from the live game (the function is given the game object). */
export const peek = <R>(page: Page, read: (g: Game) => R): Promise<R> => page.evaluate(`(${read.toString()})(window.__game)`) as Promise<R>;

/** Finish the level the honest way but instantly: every enemy beaten, both animals on the way out. Works on "defeat every enemy" levels. */
export async function winNow(page: Page) {
  await peek(page, (g) => {
    const w = g.session.world;
    for (const e of w.enemies) e.hp = 0;
    for (const h of w.heroes) { h.x = w.level.exit.x; h.y = w.level.exit.y; h.safeX = h.x; h.safeY = h.y; h.flying = false; }
  });
}

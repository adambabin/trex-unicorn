// Settings for the browser tests in e2e/ ("npm run e2e"). They open the built
// game in a real (invisible) Chrome sized like a phone held sideways, and tap,
// type and read the screen the way a player would.
//
// Set LIVE_URL to point the "@live" tests at the published site instead of a
// local copy; the deploy workflow does that after every publish.
import process from 'node:process';
import { defineConfig } from '@playwright/test';

const live = process.env.LIVE_URL;
const ci = !!process.env.CI;

export default defineConfig({
  testDir: 'e2e',
  testMatch: '*.e2e.ts',
  timeout: 90_000,
  // One test at a time. The game draws without a graphics card here, which is heavy; two games
  // side by side on GitHub's small machines starve each other and time out for no real reason.
  workers: 1,
  expect: { timeout: 15_000 },
  // On GitHub a test that fails gets one more go, because a shared machine can stall for a moment.
  // A test that only passes on its second go is reported as "flaky": treat that as something to fix.
  retries: ci ? 1 : 0,
  forbidOnly: ci,
  reporter: ci ? [['list'], ['html', { open: 'never' }]] : 'list',
  use: {
    baseURL: live || 'http://127.0.0.1:4173/',
    viewport: { width: 844, height: 390 }, // a phone held sideways
    hasTouch: true,
    trace: 'off',
    screenshot: 'only-on-failure',
  },
  webServer: live ? undefined : [
    // The built game (run "npm run build" first; "npm run e2e" does).
    { command: 'npx vite preview --port 4173 --strictPort --host 127.0.0.1', url: 'http://127.0.0.1:4173/', reuseExistingServer: !ci },
    // A local meeting-point server so two browser windows can find each other for online play.
    { command: 'node scripts/peerserver.cjs', port: 9000, reuseExistingServer: !ci },
  ],
});

// Settings for "npm test" (the rules tests in tests/, which need no browser).
import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    include: ['tests/**/*.test.ts'],
    setupFiles: ['tests/setup.ts'],
    coverage: {
      // "npm run test:coverage" measures how much of the rules the tests actually run.
      // Only the files that hold rules and saved data are measured; the drawing and
      // touch code needs a real screen and is checked by the browser tests in e2e/.
      provider: 'v8',
      include: ['src/sim/**', 'src/session.ts', 'src/profile.ts'],
      reporter: ['text-summary', 'text'],
      // The floor. Today nearly every line of the rules is run by some test; if a change
      // adds rules that no test touches, these numbers drop and "npm run test:coverage" fails.
      // Do not lower them to get a change through: write the test.
      thresholds: { lines: 98, statements: 98, functions: 98, branches: 95 },
    },
  },
});

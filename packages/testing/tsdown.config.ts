import { defineConfig } from 'tsdown';

/**
 * Three entries, and the split between them is the point of the package.
 *
 * `src/index.ts` imports no test runner at all, so `renderTest` works
 * under vitest, under node:test, or in a script. `src/matchers.ts` is
 * the only module that reaches for `expect`, and it is a separate entry
 * so that reaching for it is a decision a consumer makes rather than
 * something the root barrel does behind their back. `src/playwright.ts`
 * imports nothing at all: it runs in a Playwright test, where neither the
 * runtime nor a test double has any use.
 */
export default defineConfig({
  entry: ['src/index.ts', 'src/matchers.ts', 'src/playwright.ts'],
  format: 'esm',
  dts: true,
  platform: 'neutral',
  sourcemap: true,
  clean: true
});

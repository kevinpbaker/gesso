import { fileURLToPath } from 'node:url';

import { defaultClientConditions, defineConfig } from 'vite';

const packages = fileURLToPath(new URL('../../packages/', import.meta.url));

/** The docs site's own settings for its examples, without the site; `apps/docs/.vitepress/config.ts` has the reasons. */
export default defineConfig({
  cacheDir: '../../node_modules/.cache/gesso/playwright-vite',
  oxc: { jsx: { runtime: 'automatic', importSource: 'gesso-framework' } },
  worker: { format: 'es' },
  resolve: {
    conditions: ['worker', ...defaultClientConditions],
    // For `Shelf.tsx`. The examples resolve through the workspace's own
    // links, to the same files.
    alias: [
      { find: /^gesso-core$/, replacement: `${packages}core/src/index.ts` },
      { find: /^gesso-core\/internal$/, replacement: `${packages}core/src/internal.ts` },
      { find: /^gesso-components$/, replacement: `${packages}components/src/index.ts` },
      { find: /^gesso-framework$/, replacement: `${packages}framework/src/index.ts` },
      { find: /^gesso-framework\/jsx-runtime$/, replacement: `${packages}framework/src/jsx/jsx-runtime.ts` },
      { find: /^gesso-framework\/jsx-dev-runtime$/, replacement: `${packages}framework/src/jsx/jsx-dev-runtime.ts` }
    ]
  },
  // What the examples need, found before the first page loads. Only a
  // worker imports them, so Vite would otherwise find them once a page was
  // up, and reload it under the test.
  optimizeDeps: { entries: ['../../apps/docs/src/examples/*Worker.ts'] }
});

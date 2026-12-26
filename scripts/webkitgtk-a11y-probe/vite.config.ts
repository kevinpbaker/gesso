import { fileURLToPath } from 'node:url';

import { defaultClientConditions, defineConfig } from 'vite';

const packages = fileURLToPath(new URL('../../packages/', import.meta.url));

/**
 * The packages from their sources, one copy of each: a component's own
 * `gesso-core` is the one the probe imports. `worker` before the rest,
 * because a dependency's browser build may want a document
 * (`apps/docs/.vitepress/config.ts` has the reasons).
 */
export default defineConfig({
  cacheDir: '../../node_modules/.cache/gesso/webkitgtk-vite',
  worker: { format: 'es' },
  resolve: {
    conditions: ['worker', ...defaultClientConditions],
    alias: [
      { find: /^gesso-core$/, replacement: `${packages}core/src/index.ts` },
      { find: /^gesso-core\/internal$/, replacement: `${packages}core/src/internal.ts` },
      { find: /^gesso-framework$/, replacement: `${packages}framework/src/index.ts` }
    ]
  },
  // Found before the first page loads. Only a worker imports them, so Vite
  // would otherwise find them once a page was up, and reload it.
  optimizeDeps: { entries: ['worker.ts', 'scroll.ts'] }
});

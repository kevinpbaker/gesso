import { fileURLToPath } from 'node:url';

import { defineConfig } from 'vite';

const packages = fileURLToPath(new URL('../../packages/', import.meta.url));

/**
 * The probe's own server: Gesso from source, through the packages'
 * development exports, with JSX for `gesso-framework` as the apps have it.
 */
export default defineConfig({
  resolve: {
    // Only the names the probe imports: Gesso's own imports resolve
    // through each package's links, to the same files.
    alias: [
      { find: /^gesso-core$/, replacement: `${packages}core/src/index.ts` },
      { find: /^gesso-core\/internal$/, replacement: `${packages}core/src/internal.ts` },
      { find: /^gesso-framework$/, replacement: `${packages}framework/src/index.ts` },
      { find: /^gesso-framework\/jsx-runtime$/, replacement: `${packages}framework/src/jsx/jsx-runtime.ts` },
      { find: /^gesso-framework\/jsx-dev-runtime$/, replacement: `${packages}framework/src/jsx/jsx-dev-runtime.ts` }
    ]
  },
  esbuild: { jsx: 'automatic', jsxImportSource: 'gesso-framework' }
});

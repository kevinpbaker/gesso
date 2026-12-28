import { defineConfig } from 'tsdown';

/**
 * Five entries, and the split is the package's whole argument.
 *
 * `src/view.ts` runs on a webview's main thread and reaches for
 * `MessagePort`. `src/main.ts` runs in another process and reaches for
 * `serveChannels`. Neither imports the other, and `src/index.ts` is
 * the wire format they agree on. `src/desktop.ts` is the main process's
 * windows, and `src/titleBar.ts` runs in a render worker.
 */
export default defineConfig({
  entry: {
    index: 'src/index.ts',
    view: 'src/view.ts',
    main: 'src/main.ts',
    desktop: 'src/desktop.ts',
    'title-bar': 'src/titleBar.ts'
  },
  format: 'esm',
  dts: true,
  platform: 'neutral',
  sourcemap: true,
  clean: true
});

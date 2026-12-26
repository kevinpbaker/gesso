import { embeddedAppOptions } from '../../apps/docs/.vitepress/theme/embeddedApp.ts';
import { workerName } from '../../apps/docs/src/still.ts';
import { createApp, createSyncApp } from '../../packages/framework/src/index.ts';

/**
 * One of the docs site's live examples on a page of its own, for the
 * tests that drive it: `/?example=dialog`. With `&frame` the page holds
 * itself in an iframe, and the example is in there.
 *
 * The examples are real screens with data and names, and there is one for
 * every component, so there is little here to write a second time.
 *
 * `/?shelf` is the one that is written here, and it runs without a
 * worker (`createSyncApp`), so that configuration is driven too. So does
 * `/?textlayout`, paragraphs to hold beside the browser's own.
 * `/?rows` is a grid over a million rows, in a worker of its own,
 * `/?assistive` what a screen reader scrolls and steps, and `/?spelling`
 * the fields of `check-spelling-marks.ts`, each in another.
 */
const query = new URLSearchParams(location.search);
const example = query.get('example') ?? '';
const host = document.getElementById('app')!;

if (query.has('frame')) {
  const frame = document.createElement('iframe');
  frame.src = `/?example=${example}`;
  frame.style.cssText = 'width: 600px; height: 520px; border: 0';
  host.replaceWith(frame);
} else if (query.has('shelf')) {
  const { shelf } = await import('./Shelf.tsx');
  createSyncApp(shelf).mountSync(host);
} else if (query.has('textlayout')) {
  const { textLayout } = await import('./TextLayout.tsx');
  createSyncApp(textLayout).mountSync(host);
} else {
  const app = createApp(
    embeddedAppOptions({
      renderWorker: () =>
        query.has('rows')
          ? new Worker(new URL('./rows.worker.ts', import.meta.url), { type: 'module' })
          : query.has('assistive')
            ? new Worker(new URL('./assistive.worker.ts', import.meta.url), { type: 'module' })
            : query.has('spelling')
              ? new Worker(new URL('./spelling.worker.ts', import.meta.url), { type: 'module' })
              : new Worker(new URL('../../apps/docs/src/exampleWorker.ts', import.meta.url), {
                  type: 'module',
                  name: workerName(example)
                }),
      colorScheme: 'light',
      onError: (message, stack, source) => console.error(`[gesso ${source}] ${message}`, stack)
    })
  );
  app.mount(host);
}

import { MemoryStorage, renderRoot } from 'gesso-framework';

import { App } from './tutorial/App';
import { glazeBook } from './tutorial/glazeBook';
import { GlazeList } from './tutorial/GlazeList';
import { GlazePage } from './tutorial/GlazePage';
import { NewGlaze } from './tutorial/NewGlaze';

/**
 * The render worker behind `<LiveExample id="tutorial" />`: the
 * tutorial's app as its own `worker.ts` starts it, but for the data. A
 * live example has no application worker, and keeps nothing in the
 * reader's browser.
 */
const { token, source } = glazeBook(new MemoryStorage());

renderRoot(App)
  .useChannel(token, { source: source as never })
  .useRoutes({ routes: [GlazeList, GlazePage, NewGlaze], notFound: GlazeList });

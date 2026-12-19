import { createComponent, renderRoot } from 'gesso-framework';

import { exampleRoot } from './ExampleRoot';
import { PACKERS, packingChannel, packingServer, packingSource, PackingTogether } from './CollaborationExample';

/**
 * The render worker behind `<LiveExample id="collaboration" />`.
 *
 * Two copies of the packing app share one sync server held in memory.
 * Each copy's room is served as its own channel, as an application
 * worker would serve it.
 */
const server = packingServer();
const tokens = PACKERS.map(packingChannel);

renderRoot(exampleRoot(createComponent(PackingTogether, { tokens })))
  .useChannel(tokens[0], { source: packingSource(server, PACKERS[0]) })
  .useChannel(tokens[1], { source: packingSource(server, PACKERS[1]) });

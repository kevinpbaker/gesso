import { createComponent, renderRoot } from 'gesso-framework';
import { exampleRoot } from './ExampleRoot';
import { createStudioServer, linkOverSocket, LowStock, StudioStock } from './RemoteStockExample';

/**
 * The render worker behind `<LiveExample id="remotestock" />`. The
 * channel is registered against the bridge, as the shell registers an
 * application worker; the server and the socket live in this worker so
 * the page can run without one.
 */
const link = linkOverSocket(createStudioServer());

renderRoot(exampleRoot(createComponent(LowStock, {}))).useChannel(StudioStock, {
  worker: link.handle
});

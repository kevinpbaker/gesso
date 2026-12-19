import { createComponent, renderRoot } from 'gesso-framework';
import { exampleRoot } from './ExampleRoot';
import { createPackingDesk, Packing, packingSource, PackingScreen, tapChannel } from './BarrierExample';

// #region register
/**
 * The render worker behind `<LiveExample id="barrier" />`. Where a
 * channel's data lives is decided here: this hands over a tap so the page
 * can show the traffic, and an application passes its own worker instead.
 */
const wire = tapChannel(packingSource(createPackingDesk()));

renderRoot(exampleRoot(createComponent(PackingScreen, { traffic: wire.traffic }))).useChannel(Packing, {
  worker: wire.handle
});
// #endregion register

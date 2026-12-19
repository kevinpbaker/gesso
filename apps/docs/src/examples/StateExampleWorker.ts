import { createComponent, renderRoot } from 'gesso-framework';
import { exampleRoot } from './ExampleRoot';
import { Basket, basketSource, Selection, StateScreen } from './StateExample';

// #region register
/**
 * The render worker behind `<LiveExample id="state" />`: one service and
 * one channel. The channel is registered with a `source`, so its data
 * lives on this thread; naming a `worker` instead moves it, and nothing
 * in `StateExample.tsx` changes.
 */
renderRoot(exampleRoot(createComponent(StateScreen, {})))
  .useService(Selection)
  .useChannel(Basket, { source: basketSource() });
// #endregion register

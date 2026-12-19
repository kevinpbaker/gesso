import { createComponent, renderRoot } from 'gesso-framework';

import { exampleRoot } from './ExampleRoot';
import { createStockStore, stockChannel, stockSource, TwoWindows } from './DesktopWindowsExample';

/**
 * The render worker behind `<LiveExample id="desktopwindows" />`.
 *
 * Two windows' channels, each with a source made for it from one store,
 * which is what `createDesktopApp` does in the main process for each
 * window it opens.
 */
const store = createStockStore();
const tokens = [stockChannel(1), stockChannel(2)];

renderRoot(exampleRoot(createComponent(TwoWindows, { tokens })))
  .useChannel(tokens[0], { source: stockSource(store) })
  .useChannel(tokens[1], { source: stockSource(store) });

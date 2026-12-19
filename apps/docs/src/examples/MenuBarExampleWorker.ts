import { createComponent, renderRoot } from 'gesso-framework';
import { ShopMenuBar } from './MenuBarExample';
import { exampleRoot } from './ExampleRoot';

/** The render worker behind `<LiveExample id="menubar" />`. */
renderRoot(exampleRoot(createComponent(ShopMenuBar, {})));

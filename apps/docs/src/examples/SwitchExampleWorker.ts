import { createComponent, renderRoot } from 'gesso-framework';
import { exampleRoot } from './ExampleRoot';
import { ShopSettings } from './SwitchExample';

/** The render worker behind `<LiveExample id="switch" />`. */
renderRoot(exampleRoot(createComponent(ShopSettings, {})));

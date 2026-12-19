import { createComponent, renderRoot } from 'gesso-framework';
import { exampleRoot } from './ExampleRoot';
import { ShopLooks } from './RestylingExample';

/** The render worker behind `<LiveExample id="restyling" />`. */
renderRoot(exampleRoot(createComponent(ShopLooks, {})));

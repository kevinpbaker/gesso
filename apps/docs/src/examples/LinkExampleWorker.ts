import { createComponent, renderRoot } from 'gesso-framework';
import { ShopLinks } from './LinkExample';
import { exampleRoot } from './ExampleRoot';

/** The render worker behind `<LiveExample id="link" />`. */
renderRoot(exampleRoot(createComponent(ShopLinks, {})));

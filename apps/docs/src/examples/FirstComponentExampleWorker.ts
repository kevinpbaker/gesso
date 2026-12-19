import { createComponent, renderRoot } from 'gesso-framework';
import { exampleRoot } from './ExampleRoot';
import { BasketCount } from './FirstComponentExample';
import { findProduct } from './sample';

/** The render worker behind `<LiveExample id="firstcomponent" />`. */
renderRoot(exampleRoot(createComponent(BasketCount, { product: findProduct('prd-01')?.name })));

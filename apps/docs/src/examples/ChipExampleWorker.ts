import { createComponent, renderRoot } from 'gesso-framework';
import { ProductFilters } from './ChipExample';
import { exampleRoot } from './ExampleRoot';

/** The render worker behind `<LiveExample id="chip" />`. */
renderRoot(exampleRoot(createComponent(ProductFilters, {})));

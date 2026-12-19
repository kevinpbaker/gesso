import { createComponent, renderRoot } from 'gesso-framework';
import { exampleRoot } from './ExampleRoot';
import { ProductSummary } from './DividerExample';

/** The render worker behind `<LiveExample id="divider" />`. */
renderRoot(exampleRoot(createComponent(ProductSummary, {})));

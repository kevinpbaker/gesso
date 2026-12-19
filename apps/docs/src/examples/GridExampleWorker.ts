import { createComponent, renderRoot } from 'gesso-framework';
import { exampleRoot } from './ExampleRoot';
import { GridProduct } from './GridExample';

/** The render worker behind `<LiveExample id="grid" />`. */
renderRoot(exampleRoot(createComponent(GridProduct, {})));

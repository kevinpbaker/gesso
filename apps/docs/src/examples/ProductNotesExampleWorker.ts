import { createComponent, renderRoot } from 'gesso-framework';
import { exampleRoot } from './ExampleRoot';
import { ProductNotes } from './ProductNotesExample';

/** The render worker behind `<LiveExample id="productnotes" />`. */
renderRoot(exampleRoot(createComponent(ProductNotes, {})));

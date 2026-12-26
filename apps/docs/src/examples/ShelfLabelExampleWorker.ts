import { createComponent, renderRoot } from 'gesso-framework';
import { exampleRoot } from './ExampleRoot';
import { PrintLabel } from './ShelfLabelExample';

/** The render worker behind `<LiveExample id="shelflabel" />`. */
renderRoot(exampleRoot(createComponent(PrintLabel, {})));

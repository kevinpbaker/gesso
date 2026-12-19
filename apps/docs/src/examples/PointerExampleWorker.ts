import { createComponent, renderRoot } from 'gesso-framework';
import { exampleRoot } from './ExampleRoot';
import { BowlShelf } from './PointerExample';

/** The render worker behind `<LiveExample id="pointer" />`. */
renderRoot(exampleRoot(createComponent(BowlShelf, {})));

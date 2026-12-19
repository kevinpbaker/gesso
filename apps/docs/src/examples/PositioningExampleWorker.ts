import { createComponent, renderRoot } from 'gesso-framework';
import { exampleRoot } from './ExampleRoot';
import { MugShelf } from './PositioningExample';

/** The render worker behind `<LiveExample id="positioning" />`. */
renderRoot(exampleRoot(createComponent(MugShelf, {})));

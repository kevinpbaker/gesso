import { createComponent, renderRoot } from 'gesso-framework';
import { exampleRoot } from './ExampleRoot';
import { MugShelf } from './ListsExample';

/** The render worker behind `<LiveExample id="lists" />`. */
renderRoot(exampleRoot(createComponent(MugShelf, {})));

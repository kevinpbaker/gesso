import { createComponent, renderRoot } from 'gesso-framework';
import { exampleRoot } from './ExampleRoot';
import { TypeAhead } from './SelectTypeAheadExample';

/** The render worker behind `<LiveExample id="selecttypeahead" />`. */
renderRoot(exampleRoot(createComponent(TypeAhead, {})));

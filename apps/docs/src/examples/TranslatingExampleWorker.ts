import { createComponent, renderRoot } from 'gesso-framework';
import { exampleRoot } from './ExampleRoot';
import { Translating } from './TranslatingExample';

/** The render worker behind `<LiveExample id="translating" />`. */
renderRoot(exampleRoot(createComponent(Translating, {})));

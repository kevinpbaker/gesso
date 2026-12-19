import { createComponent, renderRoot } from 'gesso-framework';
import { exampleRoot } from './ExampleRoot';
import { FlexCartLine } from './FlexExample';

/** The render worker behind `<LiveExample id="flex" />`. */
renderRoot(exampleRoot(createComponent(FlexCartLine, {})));

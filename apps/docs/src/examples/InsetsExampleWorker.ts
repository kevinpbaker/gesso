import { createComponent, renderRoot } from 'gesso-framework';
import { exampleRoot } from './ExampleRoot';
import { Catalogue } from './InsetsExample';

/** The render worker behind `<LiveExample id="insets" />`. */
renderRoot(exampleRoot(createComponent(Catalogue, {})));

import { createComponent, renderRoot } from 'gesso-framework';
import { exampleRoot } from './ExampleRoot';
import { FulfilOrder } from './SelectExample';

/** The render worker behind `<LiveExample id="select" />`. */
renderRoot(exampleRoot(createComponent(FulfilOrder, {})));

import { createComponent, renderRoot } from 'gesso-framework';
import { exampleRoot } from './ExampleRoot';
import { OrderLine } from './TestingExample';

/** The render worker behind `<LiveExample id="testing" />`. */
renderRoot(exampleRoot(createComponent(OrderLine, {})));

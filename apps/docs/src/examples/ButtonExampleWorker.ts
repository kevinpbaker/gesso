import { createComponent, renderRoot } from 'gesso-framework';
import { exampleRoot } from './ExampleRoot';
import { OrderActions } from './ButtonExample';

/** The render worker behind `<LiveExample id="button" />`. */
renderRoot(exampleRoot(createComponent(OrderActions, {})));

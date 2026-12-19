import { createComponent, renderRoot } from 'gesso-framework';
import { exampleRoot } from './ExampleRoot';
import { OrderCards } from './CardExample';

/** The render worker behind `<LiveExample id="card" />`. */
renderRoot(exampleRoot(createComponent(OrderCards, {})));

import { createComponent, renderRoot } from 'gesso-framework';
import { exampleRoot } from './ExampleRoot';
import { OrderFeed } from './KeepingPlaceExample';

/** The render worker behind `<LiveExample id="keepingplace" />`. */
renderRoot(exampleRoot(createComponent(OrderFeed, {})));

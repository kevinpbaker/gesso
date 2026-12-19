import { createComponent, renderRoot } from 'gesso-framework';
import { exampleRoot } from './ExampleRoot';
import { OrderNotices } from './PresenceExample';

/** The render worker behind `<LiveExample id="presence" />`. */
renderRoot(exampleRoot(createComponent(OrderNotices, {})));

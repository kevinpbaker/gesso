import { createComponent, renderRoot } from 'gesso-framework';
import { exampleRoot } from './ExampleRoot';
import { RecentOrders } from './OrdersExample';

/** The render worker behind `<LiveExample id="orders" />`. */
renderRoot(exampleRoot(createComponent(RecentOrders, {})));

import { createComponent, renderRoot } from 'gesso-framework';
import { exampleRoot } from './ExampleRoot';
import { OrderDetail, Orders, ShippingApp, ShippingList } from './FromReactExample';

/** The render worker behind `<LiveExample id="fromreact" />`: the root, the service and the two routes. */
renderRoot(exampleRoot(createComponent(ShippingApp, {})))
  .useService(ShippingList)
  .useRoutes({ routes: [Orders, OrderDetail], notFound: Orders });

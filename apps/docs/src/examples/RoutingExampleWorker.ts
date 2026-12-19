import { createComponent, renderRoot } from 'gesso-framework';
import { exampleRoot } from './ExampleRoot';
import { SHOP_ROUTES, ShopRouting } from './RoutingExample';

// #region register
/**
 * The render worker behind `<LiveExample id="routing" />`. The routes
 * are registered here, in the worker, because a route holds a component
 * and a component cannot cross `postMessage`. Only urls reach the shell.
 */
renderRoot(exampleRoot(createComponent(ShopRouting, {}))).useRoutes(SHOP_ROUTES);
// #endregion register

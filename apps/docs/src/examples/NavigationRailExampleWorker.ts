import { createComponent, renderRoot } from 'gesso-framework';
import { exampleRoot } from './ExampleRoot';
import { ShopAdmin, RAIL_ROUTES } from './NavigationRailExample';

/**
 * The render worker behind `<LiveExample id="navigationrail" />`.
 *
 * The routes are registered here, as the routing example's are, because
 * a route holds a component and a component cannot cross `postMessage`.
 */
renderRoot(exampleRoot(createComponent(ShopAdmin, {}))).useRoutes(RAIL_ROUTES);

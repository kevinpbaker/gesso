import { createComponent, renderRoot } from 'gesso-framework';
import { exampleRoot } from './ExampleRoot';
import { OrderScreen } from './ResponsiveExample';

/** The render worker behind `<LiveExample id="responsive" />`. */
renderRoot(exampleRoot(createComponent(OrderScreen, {})));

import { createComponent, renderRoot } from 'gesso-framework';
import { exampleRoot } from './ExampleRoot';
import { OrderDesk } from './PanelGroupExample';

/** The render worker behind `<LiveExample id="panelgroup" />`. */
renderRoot(exampleRoot(createComponent(OrderDesk, {})));

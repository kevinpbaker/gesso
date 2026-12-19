import { createComponent, renderRoot } from 'gesso-framework';
import { exampleRoot } from './ExampleRoot';
import { ShippingBoxes } from './InspectorExample';

/** The render worker behind `<LiveExample id="inspector" />`. */
renderRoot(exampleRoot(createComponent(ShippingBoxes, {})));

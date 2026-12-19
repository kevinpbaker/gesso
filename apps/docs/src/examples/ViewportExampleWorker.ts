import { createComponent, renderRoot } from 'gesso-framework';
import { exampleRoot } from './ExampleRoot';
import { FloorPlan } from './ViewportExample';

/** The render worker behind `<LiveExample id="viewport" />`. */
renderRoot(exampleRoot(createComponent(FloorPlan, {})));

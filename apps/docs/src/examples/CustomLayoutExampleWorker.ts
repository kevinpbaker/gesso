import { createComponent, renderRoot } from 'gesso-framework';
import { SupportBoard } from './CustomLayoutExample';
import { exampleRoot } from './ExampleRoot';

/** The render worker behind `<LiveExample id="customlayout" />`. */
renderRoot(exampleRoot(createComponent(SupportBoard, {})));

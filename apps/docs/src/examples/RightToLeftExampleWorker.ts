import { createComponent, renderRoot } from 'gesso-framework';
import { exampleRoot } from './ExampleRoot';
import { MirroredOrder } from './RightToLeftExample';

/** The render worker behind `<LiveExample id="righttoleft" />`. */
renderRoot(exampleRoot(createComponent(MirroredOrder, {})));

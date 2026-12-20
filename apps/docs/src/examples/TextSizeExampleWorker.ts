import { createComponent, renderRoot } from 'gesso-framework';
import { exampleRoot } from './ExampleRoot';
import { KilnStatus } from './TextSizeExample';

/** The render worker behind `<LiveExample id="textsize" />`. */
renderRoot(exampleRoot(createComponent(KilnStatus, {})));

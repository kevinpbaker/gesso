import { createComponent, renderRoot } from 'gesso-framework';
import { exampleRoot } from './ExampleRoot';
import { MorningPage } from './ScrollInputExample';

/** The render worker behind `<LiveExample id="scrollinput" />`. */
renderRoot(exampleRoot(createComponent(MorningPage, {})));

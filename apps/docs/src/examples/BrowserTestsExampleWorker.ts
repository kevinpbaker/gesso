import { createComponent, renderRoot } from 'gesso-framework';
import { exampleRoot } from './ExampleRoot';
import { Waitlist } from './BrowserTestsExample';

/** The render worker behind `<LiveExample id="browsertests" />`. */
renderRoot(exampleRoot(createComponent(Waitlist, {})));

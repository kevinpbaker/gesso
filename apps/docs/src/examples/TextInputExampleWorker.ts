import { createComponent, renderRoot } from 'gesso-framework';
import { exampleRoot } from './ExampleRoot';
import { ContactSupport } from './TextInputExample';

/** The render worker behind `<LiveExample id="textinput" />`. */
renderRoot(exampleRoot(createComponent(ContactSupport, {})));

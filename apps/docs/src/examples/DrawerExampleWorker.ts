import { createComponent, renderRoot } from 'gesso-framework';
import { exampleRoot } from './ExampleRoot';
import { SupportInbox } from './DrawerExample';

/** The render worker behind `<LiveExample id="drawer" />`. */
renderRoot(exampleRoot(createComponent(SupportInbox, {})));

import { createComponent, renderRoot } from 'gesso-framework';
import { SupportInbox } from './BadgeExample';
import { exampleRoot } from './ExampleRoot';

/** The render worker behind `<LiveExample id="badge" />`. */
renderRoot(exampleRoot(createComponent(SupportInbox, {})));

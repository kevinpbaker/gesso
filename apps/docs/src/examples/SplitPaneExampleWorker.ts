import { createComponent, renderRoot } from 'gesso-framework';
import { exampleRoot } from './ExampleRoot';
import { SupportInbox } from './SplitPaneExample';

/** The render worker behind `<LiveExample id="splitpane" />`. */
renderRoot(exampleRoot(createComponent(SupportInbox, {})));

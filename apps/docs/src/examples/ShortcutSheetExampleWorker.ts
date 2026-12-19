import { createComponent, renderRoot } from 'gesso-framework';
import { exampleRoot } from './ExampleRoot';
import { InboxKeys } from './ShortcutSheetExample';

/** The render worker behind `<LiveExample id="shortcutsheet" />`. */
renderRoot(exampleRoot(createComponent(InboxKeys, {})));

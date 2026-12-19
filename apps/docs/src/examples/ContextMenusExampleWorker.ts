import { createComponent, renderRoot } from 'gesso-framework';
import { exampleRoot } from './ExampleRoot';
import { SupportThread } from './ContextMenusExample';

/** The render worker behind `<LiveExample id="contextmenus" />`. */
renderRoot(exampleRoot(createComponent(SupportThread, {})));

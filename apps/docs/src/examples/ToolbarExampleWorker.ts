import { createComponent, renderRoot } from 'gesso-framework';
import { exampleRoot } from './ExampleRoot';
import { PackingQueue } from './ToolbarExample';

/** The render worker behind `<LiveExample id="toolbar" />`. */
renderRoot(exampleRoot(createComponent(PackingQueue, {})));

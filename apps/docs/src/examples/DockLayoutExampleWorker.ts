import { createComponent, renderRoot } from 'gesso-framework';
import { exampleRoot } from './ExampleRoot';
import { PackingDesk } from './DockLayoutExample';

/** The render worker behind `<LiveExample id="docklayout" />`. */
renderRoot(exampleRoot(createComponent(PackingDesk, {})));

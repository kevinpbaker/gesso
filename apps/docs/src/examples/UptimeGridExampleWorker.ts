import { createComponent, renderRoot } from 'gesso-framework';
import { exampleRoot } from './ExampleRoot';
import { UptimeGrid } from './UptimeGridExample';

/** The render worker behind `<LiveExample id="uptimegrid" />`. */
renderRoot(exampleRoot(createComponent(UptimeGrid, {})));

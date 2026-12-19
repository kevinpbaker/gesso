import { createComponent, renderRoot } from 'gesso-framework';
import { exampleRoot } from './ExampleRoot';
import { PackingQueue } from './PackingQueueExample';

/** The render worker behind `<LiveExample id="packingqueue" />`. */
renderRoot(exampleRoot(createComponent(PackingQueue, {})));

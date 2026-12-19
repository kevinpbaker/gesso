import { createComponent, renderRoot } from 'gesso-framework';
import { exampleRoot } from './ExampleRoot';
import { PackingSlipSettings } from './PersistenceExample';

/** The render worker behind `<LiveExample id="persistence" />`. */
renderRoot(exampleRoot(createComponent(PackingSlipSettings, {})));

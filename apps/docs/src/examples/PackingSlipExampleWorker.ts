import { createComponent, renderRoot } from 'gesso-framework';
import { exampleRoot } from './ExampleRoot';
import { PackOrder } from './PackingSlipExample';

/** The render worker behind `<LiveExample id="packingslip" />`. */
renderRoot(exampleRoot(createComponent(PackOrder, {})));

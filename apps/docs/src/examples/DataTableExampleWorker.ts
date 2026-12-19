import { createComponent, renderRoot } from 'gesso-framework';
import { exampleRoot } from './ExampleRoot';
import { Inventory } from './DataTableExample';

/** The render worker behind `<LiveExample id="datatable" />`. */
renderRoot(exampleRoot(createComponent(Inventory, {})));

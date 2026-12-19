import { createComponent, renderRoot } from 'gesso-framework';
import { exampleRoot } from './ExampleRoot';
import { NewOrder } from './ComboboxExample';

/** The render worker behind `<LiveExample id="combobox" />`. */
renderRoot(exampleRoot(createComponent(NewOrder, {})));

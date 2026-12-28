import { createComponent, renderRoot } from 'gesso-framework';
import { exampleRoot } from './ExampleRoot';
import { SalesByGroup } from './RecipeGroupedRowsExample';

/** The render worker behind `<LiveExample id="recipegroupedrows" />`. */
renderRoot(exampleRoot(createComponent(SalesByGroup, {})));

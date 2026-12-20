import { createComponent, renderRoot } from 'gesso-framework';
import { exampleRoot } from './ExampleRoot';
import { MugList } from './RecipeDialogExample';

/** The render worker behind `<LiveExample id="recipedialog" />`. */
renderRoot(exampleRoot(createComponent(MugList, {})));

import { createComponent, renderRoot } from 'gesso-framework';
import { exampleRoot } from './ExampleRoot';
import { Preferences } from './RecipeAppearanceExample';

/** The render worker behind `<LiveExample id="recipeappearance" />`. */
renderRoot(exampleRoot(createComponent(Preferences, {})));

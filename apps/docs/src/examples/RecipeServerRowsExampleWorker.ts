import { createComponent, renderRoot } from 'gesso-framework';

import { isStill } from '../still';
import { exampleRoot } from './ExampleRoot';
import { Stockroom, StockroomScreen } from './RecipeServerRowsExample';
import { shelves, stockroom } from './RecipeServerRowsStore';

/**
 * The render worker behind `<LiveExample id="recipeserverrows" />`. The
 * store answers after a moment, as a server would, so the placeholders
 * can be seen; an application registers its own worker here instead.
 */
const wait = (): Promise<void> => new Promise(resolve => setTimeout(resolve, isStill() ? 0 : 250));

renderRoot(exampleRoot(createComponent(StockroomScreen, {}))).useChannel(Stockroom, {
  source: stockroom(shelves(100_000), wait)
});

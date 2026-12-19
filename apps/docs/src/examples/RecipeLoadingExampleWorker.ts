import { createComponent, renderRoot } from 'gesso-framework';
import { exampleRoot } from './ExampleRoot';
import { ProductScreen, SHELF } from './RecipeLoadingExample';
import { juniperShop, ProductPage } from './RecipeLoadingStore';

/** The render worker behind `<LiveExample id="recipeloading" />`, on the loading-and-saving recipe. */
const page = new ProductPage(juniperShop());
void page.open(SHELF[0].value);

renderRoot(exampleRoot(createComponent(ProductScreen, { page })));

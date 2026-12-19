import { createComponent, renderRoot } from 'gesso-framework';
import { exampleRoot } from './ExampleRoot';
import { OrderSummary, SHOP_FONTS } from './FontsExample';

/**
 * The render worker behind `<LiveExample id="fonts" />`. Fonts are
 * declared here, in the worker entry, because the worker is the thread
 * that draws and its font set is its own.
 */
renderRoot(exampleRoot(createComponent(OrderSummary, {}))).useFonts(SHOP_FONTS);

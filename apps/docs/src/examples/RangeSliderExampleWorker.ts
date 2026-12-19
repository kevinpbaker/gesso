import { createComponent, renderRoot } from 'gesso-framework';
import { exampleRoot } from './ExampleRoot';
import { ShopFilters } from './RangeSliderExample';

/** The render worker behind `<LiveExample id="rangeslider" />`. */
renderRoot(exampleRoot(createComponent(ShopFilters, {})));

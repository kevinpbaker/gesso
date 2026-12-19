import { createComponent, renderRoot } from 'gesso-framework';
import { exampleRoot } from './ExampleRoot';
import { SalesTrend } from './PaintedTrendExample';

/** The render worker behind `<LiveExample id="paintedtrend" />`. */
renderRoot(exampleRoot(createComponent(SalesTrend, {})));

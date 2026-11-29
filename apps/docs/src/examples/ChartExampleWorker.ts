import { createComponent, renderRoot } from 'gesso-framework';
import { SalesChart } from './ChartExample';
import { exampleRoot } from './ExampleRoot';

/** The render worker behind `<LiveExample id="chart" />`. */
renderRoot(exampleRoot(createComponent(SalesChart, {})));

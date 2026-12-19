import { createComponent, renderRoot } from 'gesso-framework';
import { exampleRoot } from './ExampleRoot';
import { StockCheck } from './RunsOnceExample';

/** The render worker behind `<LiveExample id="runsonce" />`. */
renderRoot(exampleRoot(createComponent(StockCheck, {})));

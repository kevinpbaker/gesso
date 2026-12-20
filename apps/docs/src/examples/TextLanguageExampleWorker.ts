import { createComponent, renderRoot } from 'gesso-framework';
import { exampleRoot } from './ExampleRoot';
import { StockistTags } from './TextLanguageExample';

/** The render worker behind `<LiveExample id="textlanguage" />`. */
renderRoot(exampleRoot(createComponent(StockistTags, {})));

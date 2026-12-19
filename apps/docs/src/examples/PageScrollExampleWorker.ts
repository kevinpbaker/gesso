import { createComponent, renderRoot } from 'gesso-framework';
import { exampleRoot } from './ExampleRoot';
import { PageScrollExample } from './PageScrollExample';

/** The render worker behind `<LiveExample id="pagescroll" />`. */
renderRoot(exampleRoot(createComponent(PageScrollExample, {})));

import { createComponent, renderRoot } from 'gesso-framework';
import { OrderPages } from './PaginationExample';
import { exampleRoot } from './ExampleRoot';

/** The render worker behind `<LiveExample id="pagination" />`. */
renderRoot(exampleRoot(createComponent(OrderPages, {})));

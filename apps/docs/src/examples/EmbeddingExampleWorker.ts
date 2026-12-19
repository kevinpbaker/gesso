import { createComponent, renderRoot } from 'gesso-framework';
import { exampleRoot } from './ExampleRoot';
import { OrderResults } from './EmbeddingExample';
import { OrderSearch } from './OrderSearchContract';

// #region register
/**
 * The render worker behind the embedding page's demo. The channel is
 * registered with no `worker` or `source`, so it attaches to the
 * application layer: here, the page that serves it with `embedSurface`.
 */
renderRoot(exampleRoot(createComponent(OrderResults, {}))).useChannel(OrderSearch);
// #endregion register

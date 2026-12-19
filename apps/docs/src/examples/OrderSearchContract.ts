import { defineChannel } from 'gesso-framework';

/**
 * The contract between the embedding page and the embedded order list.
 * A file of its own, with no components in it, because the page's main
 * thread imports it and should not bundle the list's code to do so.
 */
export const OrderSearch = defineChannel('docs-order-search', {
  view: { query: '' },
  commands: {} as {
    /** Opens an order in the page around the list. @param id The order, such as `#4999`. */
    open(id: string): void;
  }
});

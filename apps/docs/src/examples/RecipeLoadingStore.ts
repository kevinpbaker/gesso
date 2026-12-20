/**
 * The data half of the loading-and-saving recipe (`recipes/loading-and-saving.md`):
 * one product page, loaded with `resource` and saved with `mutate`.
 *
 * It imports only `gesso-framework/worker`, the entry an application
 * worker uses, so the same class runs on the application worker of a
 * real app and in the render worker of the live example.
 */
import { computed, internalState, mutate, resource } from 'gesso-framework/worker';

import { isStill } from '../still';
import { findProduct, type Product } from './sample';

/** The shop's API, as far as the product page uses it. */
export interface ShopApi {
  /** The product, or `null` when the shop sells no such thing. */
  product(id: string): Promise<Product | null>;
  /** Puts a product in the shop window, or takes it out. Resolves `false` when the shop refuses. */
  feature(id: string, featured: boolean): Promise<boolean>;
}

const toggled = (ids: readonly string[], id: string): readonly string[] =>
  ids.includes(id) ? ids.filter(entry => entry !== id) : [...ids, id];

export class ProductPage {
  // #region request
  /** The id of the product on screen, or `null` for none. */
  readonly selected = internalState<string | null>(null);

  /** The product on screen, with its status, its error and a retry. */
  readonly product = resource(this.selected, id => this.api.product(id));

  /** Shows a product, and resolves when its request settles. */
  open(id: string | null): Promise<void> {
    this.selected.value = id;
    return this.product.settled;
  }
  // #endregion request

  // #region save
  private readonly windowIds = internalState<readonly string[]>([]);

  /** Whether the product on screen is in the shop window. */
  readonly inWindow = computed(
    () => this.selected.value !== null && this.windowIds.value.includes(this.selected.value)
  );

  /** Shows the change on the press, and puts it back if the shop refuses it. */
  readonly feature = mutate(this.windowIds, toggled, (id: string, applied) =>
    this.api.feature(id, applied.includes(id))
  );
  // #endregion save

  constructor(private readonly api: ShopApi) {}
}

/** How long the live example's shop takes to answer, so the skeleton is seen. */
const LATENCY_MS = 700;

/**
 * Juniper's shop, answered from the sample data after a short wait.
 *
 * The Moss planter's first request fails, as a request on a slow
 * connection does, so the page shows its failure and its retry. An id
 * the shop does not sell answers `null`, which the page shows as
 * missing. A still frame answers at once, so a screenshot shows the
 * loaded page.
 */
export function juniperShop(latencyMs = isStill() ? 0 : LATENCY_MS): ShopApi {
  const failedOnce = new Set<string>();
  const wait = (): Promise<void> => new Promise(resolve => setTimeout(resolve, latencyMs));
  return {
    async product(id) {
      await wait();
      if (id === 'prd-16' && !failedOnce.has(id)) {
        failedOnce.add(id);
        throw new Error('The shop did not answer in time.');
      }
      return findProduct(id) ?? null;
    },
    async feature() {
      await wait();
      return true;
    }
  };
}

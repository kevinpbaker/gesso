import { internalState, pagesOf } from 'gesso-framework/worker';

import type { Piece, StockroomCommands } from './RecipeServerRowsExample';
import { integerBetween, juniper, pick, seeded } from './sample';

/** Every piece on Juniper's shelves, the same on every load. */
export function shelves(count: number): readonly Piece[] {
  const random = seeded(0x5e1f);
  return Array.from({ length: count }, (_, index) => {
    const product = pick(random, juniper.products);
    return {
      id: index + 1,
      product: product.name,
      shelf: `${pick(random, ['A', 'B', 'C', 'D'])}${integerBetween(random, 1, 40)}`,
      count: integerBetween(random, 0, 60)
    };
  });
}

/** The most of one piece a shelf has room for, which only the stockroom knows. */
export const SHELF_HOLDS = 99;

// #region store
/**
 * The stockroom, on the thread that holds it. `pagesOf` answers a range
 * from an array; over a database, `page` is a query with a `LIMIT`.
 */
export function stockroom(pieces: readonly Piece[], wait: () => Promise<void> = async () => {}) {
  let held = pieces;
  const saves = internalState(0);
  const pageOf = pagesOf(() => held, {
    matches: (piece: Piece, text: string) => piece.product.toLowerCase().includes(text.toLowerCase())
  });

  const commands: StockroomCommands = {
    page: async query => {
      await wait();
      return pageOf(query);
    },
    recount: async (id, count) => {
      await wait();
      if (count > SHELF_HOLDS) {
        throw new Error(`A shelf holds ${SHELF_HOLDS} pieces, so ${count} was not saved.`);
      }
      const at = held.findIndex(piece => piece.id === id);
      const piece = { ...held[at], count };
      held = held.with(at, piece);
      saves.value += 1;
      return piece;
    }
  };
  return { view: { saves }, commands };
}
// #endregion store

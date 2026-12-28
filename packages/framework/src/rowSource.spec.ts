import { describe, expect, expectTypeOf, it, vi } from 'vitest';

import { pagesOf, rowSource, type RowPage, type RowQuery, type RowSource, type RowSourceOptions } from './rowSource';

interface Order {
  readonly id: number;
  readonly city: string;
  readonly total: number | null;
}

const CITIES = ['Regina', 'Lagos', 'Kyoto'];
const orders = (count: number): Order[] =>
  Array.from({ length: count }, (_, index) => ({
    id: index,
    city: CITIES[index % 3]!,
    total: index % 5 === 0 ? null : (index * 37) % 101
  }));

/** One request the spec answers by hand. */
interface Asked {
  readonly query: RowQuery<string>;
  readonly signal: AbortSignal;
  answer(page?: RowPage<Order>): Promise<void>;
  refuse(why: string): Promise<void>;
}

const landed = (): Promise<void> => new Promise(resolve => setTimeout(resolve, 0));

/** A source over a store that answers when it is told to. */
function held(count: number, options: Partial<RowSourceOptions<Order, string>> = {}) {
  const asked: Asked[] = [];
  let data = orders(count);
  const page = pagesOf<Order, string>(() => data, { matches: (row, text) => row.city.includes(text) });
  const rows = rowSource<Order, string>({
    load: (query, signal) =>
      new Promise((resolve, reject) => {
        asked.push({
          query,
          signal,
          answer: (given = page(query)) => (resolve(given), landed()),
          refuse: why => (reject(new Error(why)), landed())
        });
      }),
    by: order => order.id,
    filter: '',
    pageSize: 10,
    ...options
  });
  const errors: (string | null)[] = [];
  rows.error.subscribe(error => errors.push(error));
  return {
    rows,
    asked,
    errors,
    /** Answers everything asked for, and whatever that leads to. */
    async settle() {
      for (let at = 0; at < asked.length; at++) {
        await asked[at]!.answer();
      }
      asked.length = 0;
    },
    become(next: Order[]) {
      data = next;
    }
  };
}

const starts = (asked: readonly Asked[]): number[] => asked.map(({ query }) => query.start);
const ids = (rows: RowSource<Order, string>, first: number, last: number): (number | undefined)[] =>
  Array.from({ length: last - first + 1 }, (_, at) => rows.row(first + at)?.id);

describe('rowSource, loading by range', () => {
  it('asks for the first page as it is made, and says how many rows there are when it lands', async () => {
    const { rows, asked } = held(1_000_000);
    expect(asked.map(({ query }) => query)).toEqual([{ start: 0, limit: 10, sort: null, filter: '' }]);
    expect(rows.rowCount.value).toBe(0);
    expect(rows.loading.value).toBe(true);
    expect(rows.row(0)).toBeUndefined();

    await asked[0]!.answer();
    expect(rows.rowCount.value).toBe(1_000_000);
    expect(rows.loading.value).toBe(false);
    expect(ids(rows, 0, 10)).toEqual([0, 1, 2, 3, 4, 5, 6, 7, 8, 9, undefined]);
  });

  it('loads the pages in view first, then a windowful either side', async () => {
    const { rows, asked, settle } = held(1000);
    const view = rows.open();
    await settle();

    view.show(505, 514);
    expect(starts(asked)).toEqual([500, 510, 520, 490]);
    expect(rows.loading.value).toBe(true);
    await asked[0]!.answer();
    await asked[1]!.answer();
    // What is in view is there; what is beside it is nobody's wait.
    expect(rows.loading.value).toBe(false);
    expect(ids(rows, 505, 514)).toEqual([505, 506, 507, 508, 509, 510, 511, 512, 513, 514]);
  });

  it('never asks for what a fast scroll passed over', async () => {
    const { rows, asked, settle } = held(1_000_000);
    const view = rows.open();
    await settle();

    // A thumb dragged down the whole data, a thousand rows a frame.
    for (let first = 1000; first <= 900_000; first += 1000) {
      view.show(first, first + 9);
    }
    expect(asked.length).toBe(4);
    await settle();
    expect(ids(rows, 900_000, 900_009)).toEqual(Array.from({ length: 10 }, (_, at) => 900_000 + at));
  });

  it('keeps the rows at the top that stay in view', async () => {
    const { rows, settle } = held(5000, { keep: 30 });
    const view = rows.open();
    view.show(2, 9, 2);
    await settle();
    view.show(3000, 3009, 2);
    await settle();
    expect(ids(rows, 0, 1)).toEqual([0, 1]);
    expect(ids(rows, 3000, 3001)).toEqual([3000, 3001]);
  });

  it('lets go of rows far from view, and loads them again on the way back', async () => {
    const { rows, asked, settle } = held(5000, { keep: 50 });
    const view = rows.open();
    for (let first = 0; first < 2000; first += 10) {
      view.show(first, first + 9);
      await settle();
    }
    const kept = Array.from({ length: 5000 }, (_, index) => rows.row(index)).filter(row => row !== undefined);
    expect(kept.length).toBeLessThanOrEqual(50);
    expect(rows.row(0)).toBeUndefined();

    view.show(0, 9);
    expect(starts(asked)).toContain(0);
    await settle();
    expect(rows.row(0)?.id).toBe(0);
  });

  it('draws an answer given straight away without a wait', () => {
    const rows = rowSource({ load: pagesOf(orders(500)), by: (order: Order) => order.id });
    expect(rows.rowCount.value).toBe(500);
    expect(rows.loading.value).toBe(false);
    const view = rows.open();
    view.show(490, 499);
    expect(rows.row(499)?.id).toBe(499);
  });

  it('follows a total that changes, and reads a last page again that has grown', async () => {
    const { rows, settle, become } = held(25);
    const view = rows.open();
    view.show(0, 9);
    await settle();
    view.show(15, 24);
    await settle();
    expect(rows.rowCount.value).toBe(25);

    become(orders(45));
    rows.reload();
    await settle();
    view.show(20, 39);
    await settle();
    expect(rows.rowCount.value).toBe(45);
    expect(ids(rows, 24, 31)).toEqual([24, 25, 26, 27, 28, 29, 30, 31]);
  });

  it('aborts what is in the air when the last window closes, and drops its answer', async () => {
    const { rows, asked } = held(1000);
    const view = rows.open();
    const other = rows.open();
    view.close();
    expect(asked[0]!.signal.aborted).toBe(false);
    other.close();
    expect(asked[0]!.signal.aborted).toBe(true);
    await asked[0]!.answer();
    expect(rows.rowCount.value).toBe(0);

    // Opened again, it asks again.
    rows.open();
    expect(asked.length).toBe(2);
  });
});

describe('rowSource, sorting and filtering', () => {
  it('asks for the top of a new order, and keeps the old rows until it has come', async () => {
    const { rows, asked, settle } = held(1000);
    const replaced = vi.fn();
    const view = rows.open(replaced);
    view.show(400, 409);
    await settle();

    rows.sortBy({ column: 'id', direction: 'descending' });
    expect(rows.sort.value).toEqual({ column: 'id', direction: 'descending' });
    expect(asked.map(({ query }) => [query.start, query.sort?.direction])).toEqual([[0, 'descending']]);
    expect(rows.row(400)?.id).toBe(400);
    expect(rows.loading.value).toBe(true);
    expect(replaced).not.toHaveBeenCalled();

    await settle();
    expect(rows.row(0)?.id).toBe(999);
    expect(replaced.mock.calls.map(([what]) => what)).toEqual(['order']);
  });

  it('takes the count of a filter, and drops the answer to an older one', async () => {
    const { rows, asked, settle } = held(1000);
    rows.open().show(0, 9);
    await settle();

    rows.filterBy('L');
    rows.filterBy('Lagos');
    rows.filterBy('Lagos');
    expect(asked.map(({ query }) => query.filter)).toEqual(['L', 'Lagos']);
    expect(asked[0]!.signal.aborted).toBe(true);
    await asked[1]!.answer();
    expect(rows.rowCount.value).toBe(333);
    // The first question's answer, late.
    await asked[0]!.answer({ rows: [], total: 0 });
    expect(rows.rowCount.value).toBe(333);
    expect(ids(rows, 0, 2)).toEqual([1, 4, 7]);
  });

  it('comes back from a filter nothing passes', async () => {
    const { rows, settle } = held(1000);
    const view = rows.open();
    view.show(0, 9);
    await settle();
    rows.filterBy('Oslo');
    await settle();
    expect(rows.rowCount.value).toBe(0);
    expect(rows.loading.value).toBe(false);
    view.show(0, -1);
    rows.filterBy('');
    await settle();
    expect(rows.rowCount.value).toBe(1000);
  });

  it('reloads where the person is, and ends where shorter data does', async () => {
    const { rows, asked, settle, become } = held(1000);
    const replaced = vi.fn();
    const view = rows.open(replaced);
    view.show(400, 409);
    await settle();

    become(orders(205));
    rows.reload();
    expect(starts(asked)).toEqual([400]);
    expect(rows.row(400)?.id).toBe(400);
    await settle();
    expect(rows.rowCount.value).toBe(205);
    expect(rows.row(204)?.id).toBe(204);
    expect(replaced.mock.calls.map(([what]) => what)).toEqual(['reload']);
  });

  it('holds a reload back while an editor is open over the rows', async () => {
    const { rows, settle, become } = held(100);
    const view = rows.open();
    view.show(0, 9);
    await settle();
    view.hold(true);
    become(orders(100).reverse());
    rows.reload();
    await settle();
    expect(rows.row(0)?.id).toBe(0);
    view.hold(false);
    expect(rows.row(0)?.id).toBe(99);
    expect(rows.loading.value).toBe(false);
  });

  it('finds a loaded row by its key wherever it is now', async () => {
    const { rows, settle, become } = held(100);
    rows.open().show(0, 9);
    await settle();
    expect(rows.indexOf(3)).toBe(3);
    become([{ id: 1000, city: 'Lima', total: 1 }, ...orders(100)]);
    rows.reload();
    await settle();
    expect(rows.indexOf(3)).toBe(4);
    expect(rows.indexOf(99)).toBe(-1);
    expect(rows.keyOf(rows.row(0)!)).toBe(1000);
  });
});

describe('rowSource, failures', () => {
  it('says why, leaves the page alone on a scroll, and loads it on retry', async () => {
    const { rows, asked, settle } = held(1000);
    const view = rows.open();
    view.show(0, 9);
    await settle();
    view.show(500, 509);
    await asked[0]!.refuse('The shop is closed.');
    expect(rows.error.value).toBe('The shop is closed.');
    expect(rows.loading.value).toBe(false);

    asked.length = 0;
    view.show(501, 509);
    view.show(500, 509);
    expect(starts(asked)).not.toContain(500);

    rows.retry();
    expect(rows.error.value).toBeNull();
    expect(starts(asked)).toContain(500);
    await settle();
    expect(rows.row(500)?.id).toBe(500);
  });

  it('keeps the rows on screen when another order fails', async () => {
    const { rows, asked, settle } = held(1000);
    const view = rows.open();
    view.show(0, 9);
    await settle();
    rows.sortBy({ column: 'city', direction: 'ascending' });
    await asked[0]!.refuse('Too slow.');
    expect(rows.row(0)?.id).toBe(0);
    expect(rows.loading.value).toBe(false);
    asked.length = 0;
    view.show(100, 109);
    expect(asked).toEqual([]);
    rows.retry();
    await settle();
    expect(rows.row(0)?.city).toBe('Kyoto');
  });

  it('refuses an answer that is short or has no count', async () => {
    const { rows, asked } = held(1000);
    await asked[0]!.answer({ rows: orders(4), total: 1000 });
    expect(rows.error.value).toBe('load answered 4 rows from row 0, where a total of 1000 has 10.');
    rows.retry();
    await asked[1]!.answer(orders(10) as never);
    expect(rows.error.value).toMatch(/must answer \{ rows, total \}/);
  });

  it('takes a throw from load as a failure', async () => {
    const { rows } = held(10, {
      load: () => {
        throw new Error('No connection.');
      }
    });
    await landed();
    expect(rows.error.value).toBe('No connection.');
  });

  it('leaves a failure nobody follows as an unhandled rejection, for onError', async () => {
    const heard: unknown[] = [];
    const before = process.listeners('unhandledRejection');
    process.removeAllListeners('unhandledRejection');
    process.on('unhandledRejection', problem => heard.push(problem));
    try {
      const rows = rowSource<Order>({ load: () => Promise.reject(new Error('Gone.')), by: order => order.id });
      await landed();
      await landed();
      expect(rows.error.value).toBe('Gone.');
      expect(heard).toEqual([new Error('Gone.')]);
    } finally {
      process.removeAllListeners('unhandledRejection');
      for (const listener of before) {
        process.on('unhandledRejection', listener);
      }
    }
  });
});

describe('rowSource, editing', () => {
  /** A save the spec settles. */
  function saves() {
    const out: { row: Order; accept(answer?: Order | boolean): Promise<void>; refuse(): Promise<void> }[] = [];
    return {
      out,
      save: (row: Order) =>
        new Promise<Order | boolean | void>((resolve, reject) =>
          out.push({
            row,
            accept: answer => (resolve(answer), landed()),
            refuse: () => (reject(new Error('No.')), landed())
          })
        )
    };
  }

  it('draws a change at once, and keeps it when it is saved', async () => {
    const { rows, settle } = held(100);
    rows.open().show(0, 9);
    await settle();
    const before = rows.revision.value;
    const { out, save } = saves();
    const saved = rows.edit(3, { city: 'Lima' }, save);
    expect(rows.row(3)?.city).toBe('Lima');
    expect(rows.revision.value).toBeGreaterThan(before);
    expect(rows.saving.value).toBe(1);
    expect(out[0]!.row).toEqual({ id: 3, city: 'Lima', total: 10 });
    await out[0]!.accept();
    expect(await saved).toBe(true);
    expect(rows.row(3)?.city).toBe('Lima');
    expect(rows.saving.value).toBe(0);
  });

  it('draws the row a save answers with', async () => {
    const { rows, settle } = held(100);
    await settle();
    const { out, save } = saves();
    void rows.edit(3, { city: 'lima' }, save);
    await out[0]!.accept({ id: 3, city: 'Lima', total: 12 });
    expect(rows.row(3)).toEqual({ id: 3, city: 'Lima', total: 12 });
  });

  it('takes back a refused change and no other', async () => {
    const { rows, settle } = held(100);
    await settle();
    const { out, save } = saves();
    const first = rows.edit(3, { city: 'Lima' }, save);
    const second = rows.edit(3, { total: 5 }, save);
    expect(rows.row(3)).toEqual({ id: 3, city: 'Lima', total: 5 });
    await out[0]!.refuse();
    expect(await first).toBe(false);
    expect(rows.error.value).toBe('No.');
    expect(rows.row(3)).toEqual({ id: 3, city: 'Regina', total: 5 });
    await out[1]!.accept(false);
    expect(await second).toBe(false);
    expect(rows.row(3)).toEqual({ id: 3, city: 'Regina', total: 10 });
  });

  it('reads again the rows asked for before a change was saved', async () => {
    const { rows, asked, settle } = held(100);
    rows.open().show(0, 9);
    await settle();
    const { out, save } = saves();
    void rows.edit(3, { city: 'Lima' }, save);
    rows.sortBy({ column: 'id', direction: 'ascending' });
    await settle();
    // Not saved yet, and still what the person typed.
    expect(rows.row(3)?.city).toBe('Lima');
    await out[0]!.accept();
    // The order just loaded was read without the change in it.
    expect(starts(asked)).toEqual([0]);
  });

  it('saves the edits of one row in the order they were made, each when the one before is answered', async () => {
    const { rows, settle } = held(100);
    await settle();
    const { out, save } = saves();
    const cities: string[] = [];
    rows.revision.subscribe(() => cities.push(rows.row(3)!.city));
    const done = ['A', 'B', 'C'].map(city => rows.edit(3, { city }, save));
    void rows.edit(4, { city: 'elsewhere' }, save);
    // The first of each row, and nothing that would race it.
    expect(out.map(({ row }) => [row.id, row.city])).toEqual([
      [3, 'A'],
      [4, 'elsewhere']
    ]);
    expect(rows.saving.value).toBe(4);
    cities.length = 0;
    await out[0]!.accept();
    await out[2]!.accept({ id: 3, city: 'b', total: 10 });
    await out[3]!.accept();
    // An answer to an older edit is never drawn over a newer one.
    expect(new Set(cities)).toEqual(new Set(['C']));
    expect(await Promise.all(done)).toEqual([true, true, true]);
    expect(rows.row(3)).toEqual({ id: 3, city: 'C', total: 10 });
    expect(rows.saving.value).toBe(1);
  });

  it('leaves a refused change out of the row the next edit saves', async () => {
    const { rows, settle } = held(100);
    await settle();
    const { out, save } = saves();
    const first = rows.edit(3, { city: 'Lima' }, save);
    const second = rows.edit(3, { total: 5 }, save);
    await out[0]!.refuse();
    expect(await first).toBe(false);
    expect(out[1]!.row).toEqual({ id: 3, city: 'Regina', total: 5 });
    await out[1]!.accept();
    expect(await second).toBe(true);
    expect(rows.row(3)).toEqual({ id: 3, city: 'Regina', total: 5 });
    expect(rows.error.value).toBe('No.');
  });

  it('builds the next save on what the last one answered', async () => {
    const { rows, settle } = held(100);
    await settle();
    const { out, save } = saves();
    void rows.edit(3, { city: 'lima' }, save);
    void rows.edit(3, { total: 5 }, save);
    await out[0]!.accept({ id: 3, city: 'Lima', total: 99 });
    expect(rows.row(3)).toEqual({ id: 3, city: 'Lima', total: 5 });
    expect(out[1]!.row).toEqual({ id: 3, city: 'Lima', total: 5 });
  });

  it('goes on to the next edit after a save that throws straight away', async () => {
    const { rows, settle } = held(100);
    await settle();
    const { out, save } = saves();
    const first = rows.edit(3, { city: 'Lima' }, () => {
      throw new Error('Offline.');
    });
    const second = rows.edit(3, { total: 5 }, save);
    expect(await first).toBe(false);
    await landed();
    await out[0]!.accept();
    expect(await second).toBe(true);
    expect(rows.row(3)).toEqual({ id: 3, city: 'Regina', total: 5 });
  });

  it('keeps an unsaved change on its row when the rows are read again and it has moved', async () => {
    const { rows, settle, become } = held(100);
    rows.open().show(0, 9);
    await settle();
    const { out, save } = saves();
    void rows.edit(3, { city: 'Lima' }, save);
    void rows.edit(3, { total: 5 }, save);
    // Somebody put a row in above, and gave this one another total.
    become([
      { id: 500, city: 'new', total: 1 },
      ...orders(100).map(row => (row.id === 3 ? { ...row, total: 50 } : row))
    ]);
    rows.reload();
    await settle();
    expect(rows.row(3)).toEqual({ id: 2, city: 'Kyoto', total: 74 });
    expect(rows.row(4)).toEqual({ id: 3, city: 'Lima', total: 5 });
    await out[0]!.accept();
    expect(rows.row(4)).toEqual({ id: 3, city: 'Lima', total: 5 });
    expect(out[1]!.row).toEqual({ id: 3, city: 'Lima', total: 5 });
    await out[1]!.refuse();
    expect(rows.row(4)).toEqual({ id: 3, city: 'Lima', total: 50 });
  });

  it('drops an answer read before a save that lands after it', async () => {
    const { rows, asked, settle, become } = held(1000, { keep: 10 });
    const view = rows.open();
    view.show(0, 9);
    await settle();
    const { out, save } = saves();
    void rows.edit(3, { city: 'Lima' }, save);
    // Scrolled away until the page is let go, and back, which reads it again.
    view.show(500, 509);
    await settle();
    expect(rows.row(3)).toBeUndefined();
    view.show(0, 9);
    const old = asked.splice(0);
    expect(starts(old)).toContain(0);
    await out[0]!.accept();
    for (const late of old) {
      await late.answer();
    }
    expect(rows.row(3)?.city).not.toBe('Regina');
    become(orders(1000).map(row => (row.id === 3 ? { ...row, city: 'Lima' } : row)));
    await settle();
    expect(rows.row(3)?.city).toBe('Lima');
    expect(rows.loading.value).toBe(false);
  });

  it('follows a row whose key an edit changes', async () => {
    const { rows, settle } = held(100);
    await settle();
    const { out, save } = saves();
    void rows.edit(3, { id: 700 }, save);
    void rows.edit(3, { city: 'Lima' }, save);
    await out[0]!.accept();
    expect(rows.row(3)).toEqual({ id: 700, city: 'Lima', total: 10 });
    await out[1]!.accept();
    expect(out[1]!.row).toEqual({ id: 700, city: 'Lima', total: 10 });
    expect(rows.row(3)).toEqual({ id: 700, city: 'Lima', total: 10 });
    expect(rows.saving.value).toBe(0);
  });

  it('ends with what the server has, whatever order its answers and refusals come in', async () => {
    const answers = async (): Promise<void> => {
      for (let turn = 0; turn < 12; turn++) {
        await Promise.resolve();
      }
    };
    // A small generator with a fixed seed, so a failure is the same failure again.
    let seed = 3;
    const next = (below: number): number => (seed = (seed * 48271) % 2147483647) % below;
    for (let round = 0; round < 40; round++) {
      let server = orders(60);
      const page = pagesOf<Order, string>(() => server);
      /** Everything on its way there or back; each goes one step when it is picked. */
      const air: (() => void)[] = [];
      const rows = rowSource<Order, string>({
        load: query =>
          new Promise(resolve =>
            air.push(() => {
              const answer = page(query);
              air.push(() => resolve(answer));
            })
          ),
        by: order => order.id,
        filter: '',
        pageSize: 10,
        keep: 20
      });
      rows.error.subscribe(() => {});
      const view = rows.open();
      view.show(0, 12);
      /** Saves the whole row, as an app over a REST service does. */
      const save = (row: Order): Promise<Order | boolean> =>
        new Promise((resolve, reject) =>
          air.push(() => {
            if (next(4) === 0) {
              air.push(() => (next(2) === 0 ? resolve(false) : reject(new Error('No.'))));
              return;
            }
            server = server.map(held => (held.id === row.id ? row : held));
            const answer = next(2) === 0 ? true : row;
            air.push(() => resolve(answer));
          })
        );
      /** What each cell should come to: the last change to it that was saved. */
      const expected = new Map(orders(60).map(row => [row.id, { ...row }]));
      const settledInOrder: Promise<void>[] = [];
      for (let step = 0; step < 60; step++) {
        const what = next(10);
        if (what < 5) {
          const index = next(13);
          const row = rows.row(index);
          if (row !== undefined) {
            const change = next(2) === 0 ? { city: `city ${step}` } : { total: 1000 + step };
            const saved = rows.edit(index, change, save);
            settledInOrder.push(
              saved.then(kept => {
                if (kept) {
                  Object.assign(expected.get(row.id)!, change);
                }
              })
            );
            // Drawn at once, over everything before it.
            expect(rows.row(index)).toMatchObject(change);
          }
        } else if (what === 5) {
          rows.reload();
        } else if (what === 6) {
          rows.sortBy(next(2) === 0 ? null : { column: 'id', direction: 'descending' });
        } else if (what === 7) {
          view.show(next(4) * 10, next(4) * 10 + 12);
        }
        for (let picked = next(4); picked > 0 && air.length > 0; picked--) {
          air.splice(next(air.length), 1)[0]!();
          await answers();
        }
      }
      rows.sortBy(null);
      view.show(0, 12);
      while (air.length > 0) {
        air.splice(next(air.length), 1)[0]!();
        await answers();
      }
      await Promise.all(settledInOrder);
      expect(server, `round ${round}`).toEqual([...expected.values()]);
      for (let index = 0; index < 60; index++) {
        const drawn = rows.row(index);
        if (drawn !== undefined) {
          expect(drawn, `round ${round}, row ${index}`).toEqual(server[index]);
        }
      }
      expect(rows.row(0)).toBeDefined();
      expect(rows.saving.value).toBe(0);
      expect(rows.loading.value).toBe(false);
    }
  });

  it('will not change a row that is not loaded', async () => {
    const { rows, settle } = held(100);
    await settle();
    const save = vi.fn();
    expect(await rows.edit(50, { city: 'Lima' }, save)).toBe(false);
    expect(save).not.toHaveBeenCalled();
    expect(rows.error.value).toMatch(/not loaded/);
  });
});

describe('rowSource, a range at once', () => {
  it('runs now over rows that are loaded, and after a load over rows that are not', async () => {
    const { rows, settle } = held(1000);
    rows.open().show(0, 9);
    await settle();
    let ran = 0;
    void rows.withRows(0, 9, () => ran++);
    expect(ran).toBe(1);

    const sum = rows.withRows(0, 99, () => ids(rows, 0, 99).length);
    expect(ran).toBe(1);
    await settle();
    expect(await sum).toBe(100);
  });

  it('answers undefined when they fail or are replaced', async () => {
    const { rows, asked, settle } = held(1000);
    rows.open().show(0, 9);
    await settle();
    const failed = rows.withRows(500, 505, () => 'ran');
    await asked[0]!.refuse('Gone.');
    expect(await failed).toBeUndefined();

    const replaced = rows.withRows(700, 705, () => 'ran');
    rows.filterBy('Lagos');
    expect(await replaced).toBeUndefined();
  });
});

describe('pagesOf', () => {
  const query = (over: Partial<RowQuery<string>> = {}): RowQuery<string> => ({
    start: 0,
    limit: 5,
    sort: null,
    filter: '',
    ...over
  });

  it('cuts a page and counts what passes the filter', () => {
    const page = pagesOf<Order, string>(orders(30), { matches: (row, text) => row.city.startsWith(text) });
    expect(page(query({ start: 28 }))).toEqual({ rows: orders(30).slice(28), total: 30 });
    expect(page(query({ filter: 'Kyoto', limit: 2 }))).toEqual({
      rows: [orders(3)[2], orders(6)[5]],
      total: 10
    });
  });

  it('orders numbers by size and text by the language, with nothing last both ways', () => {
    const rows = [
      { id: 1, city: 'Örebro', total: 9 },
      { id: 2, city: 'Oslo', total: null },
      { id: 3, city: 'Zagreb', total: 10 }
    ];
    const page = pagesOf<Order, string>(rows);
    const by = (column: string, direction: 'ascending' | 'descending') =>
      page(query({ sort: { column, direction } })).rows.map(row => row.id);
    expect(by('total', 'ascending')).toEqual([1, 3, 2]);
    expect(by('total', 'descending')).toEqual([3, 1, 2]);
    expect(by('city', 'ascending')).toEqual([1, 2, 3]);
  });

  it('sorts once for all the pages of one order, and again when the array is another', () => {
    const compare = vi.fn((a: Order, b: Order) => a.id - b.id);
    let rows = orders(100);
    const page = pagesOf<Order, string>(() => rows, { compare: { id: compare } });
    const sorted = { sort: { column: 'id', direction: 'descending' } as const };
    expect(page(query(sorted)).rows[0]!.id).toBe(99);
    const once = compare.mock.calls.length;
    page(query({ ...sorted, start: 50 }));
    expect(compare.mock.calls.length).toBe(once);
    rows = rows.with(0, { id: 500, city: 'Lima', total: 1 });
    expect(page(query(sorted)).rows[0]!.id).toBe(500);
  });

  it('types a source by what it loads', () => {
    const rows = rowSource<Order>({ load: pagesOf(orders(3)), by: order => order.id });
    expectTypeOf(rows.row(0)).toEqualTypeOf<Order | undefined>();
    const found = rowSource({
      load: async (query: RowQuery<string>) => ({ rows: orders(1), total: query.limit && 1 }),
      by: order => order.id,
      filter: ''
    });
    expectTypeOf(found.filterBy).parameter(0).toEqualTypeOf<string>();
  });
});

describe('rowSource, rows in groups', () => {
  /** What the grid has from one index to another: a heading as `+` or `-` and its value, a row as its id. */
  const places = (rows: RowSource<Order, string>, first = 0, last = rows.rowCount.value - 1): unknown[] =>
    Array.from({ length: last - first + 1 }, (_, at) => {
      const heading = rows.groupAt(first + at);
      return heading === null ? rows.row(first + at)?.id : `${heading.open ? '+' : '-'}${String(heading.value)}`;
    });

  it('asks for rows by group, and gives every heading a place of its own', async () => {
    const { rows, asked, settle } = held(9, { group: 'city' });
    expect(asked.map(({ query }) => query)).toEqual([{ start: 0, limit: 10, sort: null, filter: '', group: 'city' }]);
    expect(rows.rowCount.value).toBe(0);
    await settle();
    expect(places(rows)).toEqual(['+Kyoto', 2, 5, 8, '+Lagos', 1, 4, 7, '+Regina', 0, 3, 6]);
    expect(rows.rowCount.value).toBe(12);
    expect(rows.total.value).toBe(9);
    expect(rows.groupAt(4)).toEqual({ by: 'city', value: 'Lagos', count: 3, open: true });
    expect(rows.row(4)).toBeUndefined();
    expect([rows.groupAt(-1), rows.groupAt(12), rows.row(12)]).toEqual([null, null, undefined]);
    expect(rows.indexOf(4)).toBe(6);
  });

  it('closes and opens a group without loading anything', async () => {
    const { rows, asked, settle } = held(9, { group: 'city' });
    rows.open().show(0, 11);
    await settle();
    rows.setOpen('Lagos', false);
    expect(places(rows)).toEqual(['+Kyoto', 2, 5, 8, '-Lagos', '+Regina', 0, 3, 6]);
    expect(rows.indexOf(4)).toBe(-1);
    expect(rows.total.value).toBe(9);
    rows.setAllOpen(false);
    expect(places(rows)).toEqual(['-Kyoto', '-Lagos', '-Regina']);
    rows.setOpen('Regina', true);
    expect(places(rows)).toEqual(['-Kyoto', '-Lagos', '+Regina', 0, 3, 6]);
    rows.setAllOpen(true);
    expect(rows.rowCount.value).toBe(12);
    expect(asked).toEqual([]);
  });

  it('loads what is in view of the open groups, and nothing of the closed ones', async () => {
    // Three groups of 1,000 rows, on pages of ten.
    const { rows, asked, settle } = held(3000, { group: 'city', groupsOpen: false });
    const window = rows.open();
    window.show(0, 9);
    await settle();
    expect(rows.rowCount.value).toBe(3);

    // Its rows are 2,000 on in the data, and right under the heading in the grid.
    rows.setOpen('Regina', true);
    // And the page after it, a screenful ahead.
    expect(starts(asked)).toEqual([2000, 2010]);
    expect(rows.loading.value).toBe(true);
    await settle();
    expect(places(rows, 0, 5)).toEqual(['-Kyoto', '-Lagos', '+Regina', 0, 3, 6]);

    // Across the end of one group and the start of the next.
    rows.setAllOpen(true);
    window.show(995, 1010);
    expect(starts(asked)).toEqual(expect.arrayContaining([990, 1000]));
    await settle();
    expect(places(rows, 999, 1004)).toEqual([2996, 2999, '+Lagos', 1, 4, 7]);
  });

  it('keeps what is closed closed through a sort, a filter and a reload, and forgets it with another grouping', async () => {
    const { rows, settle } = held(9, { group: 'city' });
    await settle();
    rows.setOpen('Lagos', false);
    rows.sortBy({ column: 'id', direction: 'descending' });
    await settle();
    expect(places(rows)).toEqual(['+Kyoto', 8, 5, 2, '-Lagos', '+Regina', 6, 3, 0]);
    rows.sortBy({ column: 'city', direction: 'descending' });
    await settle();
    expect(places(rows)).toEqual(['+Regina', 0, 3, 6, '-Lagos', '+Kyoto', 2, 5, 8]);
    rows.reload();
    await settle();
    expect(places(rows)[4]).toBe('-Lagos');
    rows.filterBy('o');
    await settle();
    expect(places(rows)).toEqual(['-Lagos', '+Kyoto', 2, 5, 8]);

    rows.filterBy('');
    rows.groupBy(null);
    // The rows on screen stay as they are until the others have come.
    expect(places(rows)).toEqual(['-Lagos', '+Kyoto', 2, 5, 8]);
    await settle();
    expect(rows.rowCount.value).toBe(9);
    expect(rows.groupAt(0)).toBeNull();
    rows.groupBy('city');
    expect(rows.group.value).toBe('city');
    await settle();
    expect(places(rows)).toContain('+Lagos');
  });

  it('says where a row or a heading has gone', async () => {
    const { rows, settle, become } = held(9, { group: 'city' });
    const told: unknown[] = [];
    rows
      .open((what, moved) => told.push([what, [0, 2, 4, 6, 8, 10].map(moved)]))
      // Kyoto 2 5 8, Lagos 1 4 7, Regina 0 3 6
      .show(0, 11);
    await settle();
    expect(told).toEqual([]);

    rows.setOpen('Lagos', false);
    // A row of the closed group is at its heading.
    expect(told.pop()).toEqual(['groups', [0, 2, 4, 4, 5, 7]]);
    rows.setOpen('Lagos', true);
    expect(told.pop()).toEqual(['groups', [0, 2, 4, 9, 11, -1]]);

    // Another row at the front, and one city gone.
    become([{ id: 99, city: 'Accra', total: 1 }, ...orders(9).filter(order => order.city !== 'Lagos')]);
    rows.reload();
    await settle();
    expect(places(rows)).toEqual(['+Accra', 99, '+Kyoto', 2, 5, 8, '+Regina', 0, 3, 6]);
    expect(told.pop()).toEqual(['reload', [2, 4, -1, -1, 6, 8]]);
  });

  it('changes and saves the row that was edited, wherever its group has put it since', async () => {
    const { rows, settle } = held(9, { group: 'city' });
    await settle();
    let save!: () => void;
    const saved = rows.edit(9, { total: 7 }, () => new Promise<void>(resolve => (save = resolve)));
    rows.setOpen('Kyoto', false);
    expect(rows.row(6)).toMatchObject({ id: 0, total: 7 });
    save();
    expect(await saved).toBe(true);
    expect(rows.row(6)).toMatchObject({ id: 0, total: 7 });
    rows.setOpen('Kyoto', true);
    expect(rows.row(9)).toMatchObject({ id: 0, total: 7 });

    rows.error.subscribe(() => {});
    expect(await rows.edit(0, { total: 1 }, async () => {})).toBe(false);
    expect(rows.error.value).toBe('Row 0 is not loaded, so it was not changed.');
  });

  it('waits with opening and closing while the rows are held', async () => {
    const { rows, settle } = held(9, { group: 'city' });
    const window = rows.open();
    window.show(0, 11);
    await settle();
    window.hold(true);
    rows.setOpen('Kyoto', false);
    expect(rows.row(1)?.id).toBe(2);
    expect(rows.groupAt(0)?.open).toBe(true);
    window.hold(false);
    expect(places(rows).slice(0, 2)).toEqual(['-Kyoto', '+Lagos']);
  });

  it('does not run something over a range whose rows have moved while it loaded', async () => {
    const { rows, asked, settle } = held(3000, { group: 'city' });
    rows.open().show(0, 5);
    await settle();
    const ran = vi.fn();
    const over = rows.withRows(500, 505, ran);
    expect(starts(asked)).toEqual([490, 500]);
    rows.setOpen('Kyoto', false);
    await settle();
    expect(await over).toBeUndefined();
    expect(ran).not.toHaveBeenCalled();
    // Across a heading, and with nothing at all to load.
    expect(await Promise.all([rows.withRows(0, 0, () => 'headings'), settle()])).toEqual(['headings', undefined]);
  });

  it('follows groups that changed under the rows on screen', async () => {
    const { rows, settle, become } = held(30, { group: 'city' });
    const told: string[] = [];
    const window = rows.open(what => told.push(what));
    window.show(0, 5);
    await settle();
    expect(rows.groupAt(11)?.value).toBe('Lagos');
    become([{ id: 99, city: 'Kyoto', total: 1 }, ...orders(60)]);
    window.show(20, 25);
    await settle();
    expect(told).toContain('groups');
    expect(rows.groupAt(0)?.count).toBe(21);
    expect(rows.groupAt(22)?.value).toBe('Lagos');
  });

  it('says what is wrong with an answer that does not place every row', async () => {
    const rows: Order[] = orders(4);
    const wrong = async (groups: unknown): Promise<string | null> => {
      const source = rowSource<Order>({
        load: () => ({ rows, total: 4, groups }) as RowPage<Order>,
        by: order => order.id,
        group: 'city'
      });
      return source.error.value;
    };
    // Followed, or each would go to onError.
    const unhandled = vi.fn();
    process.on('unhandledRejection', unhandled);
    expect(await wrong(undefined)).toMatch(/grouped by "city", and must answer \{ rows, total, groups \}/);
    expect(await wrong([{ value: 'Kyoto', count: 3 }])).toMatch(/groups of 3 rows in all, and a total of 4/);
    expect(await wrong([{ value: 'Kyoto', count: 2 }, { value: 'Kyoto', count: 2 }])).toMatch(/"Kyoto" twice/); // prettier-ignore
    expect(await wrong([{ value: 'Kyoto' }])).toMatch(/must be \{ value, count \}/);
    await landed();
    process.off('unhandledRejection', unhandled);
    expect(unhandled).toHaveBeenCalledTimes(4);
  });
});

describe('pagesOf, in groups', () => {
  const ask = { start: 0, limit: 100, sort: null, filter: undefined } as const;

  it('groups by the value under the key, with an empty one last', () => {
    const page = pagesOf(orders(12))({ ...ask, group: 'total', limit: 3 });
    expect(page.total).toBe(12);
    expect(page.rows).toHaveLength(3);
    expect(page.groups!.at(-1)).toEqual({ value: null, count: 3 });
    expect(page.groups!.slice(0, 2).map(({ value }) => value)).toEqual([3, 10]);
    expect(pagesOf(orders(12))(ask)).not.toHaveProperty('groups');
  });

  it('groups by what it is told a row belongs to, and orders the groups as it is told to', () => {
    const size: Record<string, (row: Order) => string> = {
      size: row => (row.total === null ? 'none' : row.total > 50 ? 'large' : 'small')
    };
    const page = pagesOf(orders(12), { groupValue: size })({ ...ask, group: 'size' });
    expect(page.groups!.map(({ value }) => value)).toEqual(['large', 'none', 'small']);
    const by = { size: (a: Order, b: Order) => (a.total ?? 0) - (b.total ?? 0) };
    const ordered = pagesOf(orders(12), { groupValue: size, compare: by });
    expect(ordered({ ...ask, group: 'size' }).groups!.map(({ value }) => value)).toEqual(['none', 'small', 'large']);
    expect(
      ordered({ ...ask, group: 'size', sort: { column: 'size', direction: 'descending' } }).groups!.map(
        ({ value }) => value
      )
    ).toEqual(['large', 'small', 'none']);
  });

  it('keeps the rows of a group together when compare finds two groups equal', () => {
    const page = pagesOf(orders(9), { compare: { city: () => 0 } })({ ...ask, group: 'city' });
    expect(page.rows.map(({ city }) => city)).toEqual([...CITIES].flatMap(city => [city, city, city]));
  });
});

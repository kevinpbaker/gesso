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
    expect(replaced.mock.calls).toEqual([['order']]);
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
    expect(replaced.mock.calls).toEqual([['reload']]);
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
    expect(rows.row(3)?.city).toBe('Regina');
    await out[0]!.accept();
    // The order just loaded was read without the change in it.
    expect(starts(asked)).toEqual([0]);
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

import { batch } from './computed';
import { structurallyEqual } from './channel/structuralEquals';
import type { ReadableCell } from './Input';
import { internalState, type InternalState } from './InternalState';

/** Which column the rows are ordered by, and which way. */
export interface RowSort {
  readonly column: string;
  readonly direction: 'ascending' | 'descending';
}

/**
 * One range of rows, as whoever holds them is asked for it.
 *
 * Plain data, so it crosses a channel as it is: `limit` rows from
 * `start` on, of the rows that pass `filter`, in the order `sort` says.
 */
export interface RowQuery<F = undefined> {
  /** The first row wanted, counted from 0 after the filter and the sort. */
  readonly start: number;
  /** How many rows are wanted. Fewer come back only at the end of the data. */
  readonly limit: number;
  /** The order asked for; `null` is the data's own. */
  readonly sort: RowSort | null;
  /** What the application filters by: a search text, a record of choices, anything plain. */
  readonly filter: F;
}

/** The answer to a `RowQuery`. */
export interface RowPage<T> {
  /** The rows of the range, in order. */
  readonly rows: readonly T[];
  /** How many rows pass the filter in all, which is how far the grid scrolls. */
  readonly total: number;
}

export interface RowSourceOptions<T, F = undefined> {
  /**
   * Reads one range. Usually a channel request, or a `fetch`:
   *
   *   load: query => orders.request.page(query)
   *
   * An answer given straight away, rather than as a promise, is drawn on
   * the same frame, which is what rows already in memory want; see
   * `pagesOf`. `signal` aborts when nothing wants the answer any more:
   * hand it to `fetch`. A late answer is dropped whether or not it is.
   */
  readonly load: (query: RowQuery<F>, signal: AbortSignal) => RowPage<T> | Promise<RowPage<T>>;
  /**
   * What tells one row from another, whatever order they are in. It is
   * how a table keeps a row chosen when the rows are loaded again and it
   * has moved.
   */
  readonly by: (row: T) => string | number;
  /** How many rows are asked for at a time. 100 by default. */
  readonly pageSize?: number;
  /** About how many loaded rows are kept; the furthest from view go first. 10,000 by default. */
  readonly keep?: number;
  /** The order to start in. The data's own when left out. */
  readonly sort?: RowSort | null;
  /** The filter to start with. */
  readonly filter?: F;
}

/** What a change of the rows under a window was: another order or filter, or the same one read again. */
export type RowsReplaced = 'order' | 'reload';

/**
 * One view onto a source, held by whatever draws the rows. `DataGrid`
 * and `DataTable` open their own; this is for a component of yours.
 */
export interface RowWindow {
  /** Says which rows are in view, and how many from the top stay in view whatever is scrolled. */
  show(first: number, last: number, pinned?: number): void;
  /**
   * Keeps the rows where they are until it is let go: a new order, a new
   * filter or a reload waits. For an editor open over one of them, whose
   * row would otherwise change under what is being typed.
   */
  hold(on: boolean): void;
  /** Ends the view. With no view left, the loads in the air are aborted. */
  close(): void;
}

/** Rows that are loaded by range, as they come into view. See `rowSource`. */
export interface RowSource<T, F = undefined> {
  /** How many rows there are, loaded or not. 0 until the first answer. */
  readonly rowCount: ReadableCell<number>;
  /** Changes whenever `row` may answer differently. */
  readonly revision: ReadableCell<number>;
  /** The order asked for, which the rows on screen follow once it has loaded. */
  readonly sort: ReadableCell<RowSort | null>;
  /** The filter asked for, which the rows on screen follow once it has loaded. */
  readonly filter: ReadableCell<F>;
  /** Whether rows that should be on screen are still on their way. */
  readonly loading: ReadableCell<boolean>;
  /** How many edits are still being saved. */
  readonly saving: ReadableCell<number>;
  /**
   * Why rows could not be loaded, or an edit not saved, as a message;
   * `null` when nothing is wrong. A failure while nothing follows this
   * cell goes to `onError`, so it is heard somewhere.
   */
  readonly error: ReadableCell<string | null>;

  /** One row, or `undefined` while it is not loaded. */
  row(index: number): T | undefined;
  /** The key `by` gives a row. */
  keyOf(row: T): string | number;
  /** Where a loaded row is now, by its key; -1 when it is not among the loaded ones. */
  indexOf(key: string | number): number;
  /** Asks for another order. The rows on screen stay until it has loaded. */
  sortBy(sort: RowSort | null): void;
  /** Asks for the rows that pass another filter. The rows on screen stay until they have loaded. */
  filterBy(filter: F): void;
  /** Reads the rows again, for when the data changed. The rows on screen stay until then. */
  reload(): void;
  /** Asks again for whatever failed to load. */
  retry(): void;
  /**
   * Changes a row on screen at once, and saves it.
   *
   *   rows.edit(index, { stock: 40 }, order => orders.request.save(order))
   *
   * `save` is given the row as changed. When it rejects or resolves
   * `false`, the change is taken back and `error` says why; when it
   * resolves a row, that row is drawn. Answers whether it was saved, and
   * never rejects.
   */
  edit(index: number, change: Partial<T>, save: (row: T) => Promise<T | boolean | void>): Promise<boolean>;
  /**
   * Runs something over a range of rows once all of them are loaded: now,
   * when they already are. Answers `undefined`, without running it, when
   * they could not be loaded or were replaced meanwhile.
   */
  withRows<R>(first: number, last: number, run: () => R): Promise<R | undefined>;
  /** Shows a message in `error`, for a failure that is not the source's own. */
  report(message: string): void;
  /** Opens a view, which loads the rows it shows. `replaced` hears when other rows took their place. */
  open(replaced?: (what: RowsReplaced) => void): RowWindow;
}

/** A change drawn and not saved yet. */
interface PendingEdit<T> {
  readonly change: Partial<T>;
}

/** The rows of one order and filter, as far as they are loaded. */
interface View<T, F> {
  readonly why: RowsReplaced;
  readonly sort: RowSort | null;
  readonly filter: F;
  /** `null` until the first answer. */
  total: number | null;
  readonly pages: Map<number, readonly T[]>;
  /** The requests in the air, by page; an answer to any other is late, and dropped. */
  readonly asked: Map<number, object>;
  /** Pages that failed, which wait for `retry` rather than being asked for on every scroll. */
  readonly failed: Set<number>;
  /** Changes not saved yet, by row, oldest first. */
  readonly edits: Map<number, PendingEdit<T>[]>;
  /** Each edited row with its changes in it. */
  readonly drawn: Map<number, T>;
  stop: AbortController;
}

interface Shown {
  first: number;
  last: number;
  pinned: number;
  held: boolean;
  readonly replaced: ((what: RowsReplaced) => void) | undefined;
}

interface Waiting {
  readonly first: number;
  readonly last: number;
  /** Told once, with whether the rows are there. */
  done(loaded: boolean): void;
}

/**
 * How many requests are in the air at once.
 *
 * What a fast scroll passes over is never asked for: with every place
 * taken, the next request is chosen when one lands, out of the rows in
 * view then. So a thumb dragged down a million rows costs a few requests
 * and not one per page, with no timer deciding when a scroll has ended.
 */
const AT_ONCE = 4;

/**
 * Rows loaded a range at a time, sorted and filtered by whoever holds
 * them.
 *
 *   const rows = rowSource({
 *     load: query => orders.request.page(query),
 *     by: order => order.id,
 *     filter: ''
 *   });
 *   <DataGrid columns={COLUMNS} source={rows} />
 *   <TextInput label="Find" onChange={text => rows.filterBy(text)} />
 *
 * A grid mounts a screenful of rows and this holds a few thousand, so
 * the data can be of any size: `load` is asked for the pages in view,
 * and a little either side of them, as they are scrolled to. It is
 * `resource` for a table, and keeps the same promises. A late answer
 * never lands over a newer question. What is on screen stays there until
 * its replacement has come, because a stale row is stale and an empty
 * grid is wrong. It is eager: the first page is asked for as it is made.
 *
 * Make one where the screen is made. Nothing has to be disposed: the
 * grid drawing it opens a window and closes it as it goes, and with no
 * window open nothing is loaded.
 */
export function rowSource<T, F = undefined>(options: RowSourceOptions<T, F>): RowSource<T, F> {
  const size = wholeAtLeastOne('pageSize', options.pageSize ?? 100);
  const keep = wholeAtLeastOne('keep', options.keep ?? 10_000);
  const { load, by } = options;

  const sort = internalState<RowSort | null>(options.sort ?? null);
  const filter = internalState<F>(options.filter as F);
  const rowCount = internalState(0);
  const revision = internalState(0);
  const loading = internalState(true);
  const saving = internalState(0);
  const error = internalState<string | null>(null);

  const windows = new Set<Shown>();
  let waiting: Waiting[] = [];

  const viewOf = (why: RowsReplaced): View<T, F> => ({
    why,
    sort: sort.getValue(),
    filter: filter.getValue(),
    total: null,
    pages: new Map(),
    asked: new Map(),
    failed: new Set(),
    edits: new Map(),
    drawn: new Map(),
    stop: new AbortController()
  });

  /** The view the rows on screen come from. */
  let shown = viewOf('order');
  /** The view being loaded: the same one, except between a new question and its first answers. */
  let next = shown;
  /** Whether `row` may answer differently since `revision` last said so. */
  let changed = false;

  // ---------------------------------------------------------------------------
  // Which pages are wanted
  // ---------------------------------------------------------------------------

  /** How many rows a page holds, by what is known of the total. */
  const lengthOf = (view: View<T, F>, page: number): number =>
    Math.max(0, Math.min(size, (view.total ?? Infinity) - page * size));
  /**
   * Whether a page is loaded whole. One that was the last and short is
   * not, once the data has grown past it.
   */
  const has = (view: View<T, F>, page: number): boolean => {
    const rows = view.pages.get(page);
    return rows !== undefined && rows.length >= lengthOf(view, page);
  };

  const addPages = (into: Set<number>, view: View<T, F>, first: number, last: number): void => {
    const end = Math.min(last, (view.total ?? Infinity) - 1);
    for (let page = Math.floor(Math.max(0, first) / size); page * size <= end; page++) {
      into.add(page);
    }
  };
  /** The pages the screen needs, which a view is not shown without. */
  const inView = (view: View<T, F>): Set<number> => {
    const out = new Set<number>();
    for (const { first, last, pinned } of windows) {
      const length = last - first;
      if (length < 0) {
        continue;
      }
      // Another order starts at its top, where the grid is about to
      // scroll. A reload that comes back shorter ends where the data does.
      const top = view !== shown && view.why === 'order' ? 0 : first;
      const start = view.total === null ? top : Math.max(0, Math.min(top, view.total - 1 - length));
      addPages(out, view, start, start + length);
      addPages(out, view, 0, pinned - 1);
    }
    // Before a window is open, and while one has nothing to show, the
    // first page is what says how many rows there are.
    if (out.size === 0 && view.total === null) {
      out.add(0);
    }
    return out;
  };
  /** Those, then what has been asked for by range, then a windowful before and after. */
  const wanted = (view: View<T, F>): Set<number> => {
    const out = inView(view);
    if (view.total === null) {
      return out;
    }
    for (const { first, last } of waiting) {
      addPages(out, view, first, last);
    }
    if (view === shown) {
      for (const { first, last } of windows) {
        const length = last - first + 1;
        addPages(out, view, last + 1, last + length);
        addPages(out, view, first - length, first - 1);
      }
    }
    return out;
  };

  // ---------------------------------------------------------------------------
  // Asking, and the answers
  // ---------------------------------------------------------------------------

  /**
   * Says a failure. One that nobody is following is left as a rejection
   * nobody catches, which the runtime takes to `onError`: a grid that
   * quietly stops loading is the thing not to be.
   */
  const fail = (problem: unknown): void => {
    if (!error.observed) {
      void Promise.reject(problem);
    }
    error.value = messageOf(problem);
  };

  const refused = (view: View<T, F>, page: number, token: object, problem: unknown): void => {
    if (view.asked.get(page) !== token) {
      return;
    }
    view.asked.delete(page);
    view.failed.add(page);
    fail(problem);
    settle();
  };
  const arrived = (view: View<T, F>, page: number, token: object, answer: RowPage<T>): void => {
    if (view.asked.get(page) !== token) {
      return;
    }
    const wrong = faultIn(answer, page * size, size);
    if (wrong !== null) {
      refused(view, page, token, new Error(wrong));
      return;
    }
    view.asked.delete(page);
    if (answer.total !== view.total) {
      view.total = answer.total;
      for (const held of view.pages.keys()) {
        if (held * size >= answer.total) {
          view.pages.delete(held);
        }
      }
    }
    view.pages.set(page, answer.rows.length > size ? answer.rows.slice(0, size) : answer.rows);
    for (const index of view.edits.keys()) {
      if (Math.floor(index / size) === page) {
        redraw(view, index);
      }
    }
    changed ||= view === shown;
    settle();
  };

  const ask = (view: View<T, F>, page: number): void => {
    const token = {};
    view.asked.set(page, token);
    let answer: RowPage<T> | Promise<RowPage<T>>;
    try {
      answer = load({ start: page * size, limit: size, sort: view.sort, filter: view.filter }, view.stop.signal);
    } catch (problem) {
      // Late, as any other failure is: the first page is asked for before
      // the screen has had the chance to follow `error`.
      answer = Promise.reject(problem as Error);
    }
    if (isPromise(answer)) {
      answer.then(
        rows => arrived(view, page, token, rows),
        (problem: unknown) => refused(view, page, token, problem)
      );
    } else {
      arrived(view, page, token, answer);
    }
  };

  /** Asks for what is wanted and missing, as far as there is room. */
  const pump = (): void => {
    if (next.total === null && next.failed.size > 0) {
      return;
    }
    for (const page of wanted(next)) {
      if (next.asked.size >= AT_ONCE) {
        return;
      }
      if (!has(next, page) && !next.asked.has(page) && !next.failed.has(page)) {
        ask(next, page);
      }
    }
  };

  /** Tells whoever waits for a range that it is there, or will not be. */
  const answerWaiting = (): void => {
    if (waiting.length === 0) {
      return;
    }
    const still: Waiting[] = [];
    const over: [Waiting, boolean][] = [];
    for (const wait of waiting) {
      const pages = new Set<number>();
      addPages(pages, shown, wait.first, wait.last);
      const all = [...pages];
      if (all.every(page => has(shown, page))) {
        over.push([wait, true]);
      } else if (next !== shown || all.some(page => shown.failed.has(page))) {
        over.push([wait, false]);
      } else {
        still.push(wait);
      }
    }
    waiting = still;
    for (const [wait, loaded] of over) {
      wait.done(loaded);
    }
  };

  /** Lets go of the pages furthest from view, once more rows are held than are kept. */
  const evict = (): void => {
    const most = Math.max(1, Math.ceil(keep / size));
    if (shown.pages.size <= most || windows.size === 0) {
      return;
    }
    const stay = wanted(shown);
    for (const index of shown.edits.keys()) {
      stay.add(Math.floor(index / size));
    }
    const centres = [...windows].map(({ first, last }) => (first + last) / 2 / size);
    const away = (page: number): number => Math.min(...centres.map(centre => Math.abs(page - centre)));
    const spare = [...shown.pages.keys()].filter(page => !stay.has(page)).sort((a, b) => away(b) - away(a));
    for (const page of spare.slice(0, shown.pages.size - most)) {
      shown.pages.delete(page);
    }
  };

  /**
   * Tells everybody. A window hears that its rows were replaced between
   * the count and the revision: with the new rows there to be looked
   * for, and before anything drawn from the old ones reads them again.
   */
  const publish = (replaced: RowsReplaced | null): void => {
    batch(() => {
      put(rowCount, shown.total ?? 0);
      if (replaced !== null) {
        for (const { replaced: hear } of windows) {
          hear?.(replaced);
        }
      }
      if (changed) {
        changed = false;
        revision.value = revision.getValue() + 1;
      }
      const missing = [...inView(next)].some(page => !has(next, page) && !next.failed.has(page));
      put(loading, next.failed.size === 0 ? missing || next !== shown : missing && next.total !== null);
    });
  };

  /**
   * One pass over everything a change can lead to. Asked for again while
   * it runs, by an answer that came straight away or a grid that heard
   * the new rows and showed others, it goes round once more instead of
   * inside itself.
   */
  let settling = false;
  let again = false;
  const settle = (): void => {
    if (settling) {
      again = true;
      return;
    }
    settling = true;
    try {
      do {
        again = false;
        pump();
        let replaced: RowsReplaced | null = null;
        if (next !== shown && ready()) {
          shown = next;
          changed = true;
          replaced = shown.why;
        }
        answerWaiting();
        evict();
        publish(replaced);
      } while (again);
    } finally {
      settling = false;
    }
  };
  /** Whether the view being loaded can take the place of the one on screen. */
  const ready = (): boolean =>
    next.total !== null &&
    ![...windows].some(({ held }) => held) &&
    [...inView(next)].every(page => has(next, page) || next.failed.has(page));

  /** Starts another view, dropping whatever the last one was still asking for. */
  const replace = (why: RowsReplaced): void => {
    if (next !== shown && next.why === 'order') {
      // It never reached the screen, so what follows it is still a new order.
      why = 'order';
    }
    drop(next);
    put(error, null);
    next = viewOf(why);
    settle();
  };
  const drop = (view: View<T, F>): void => {
    view.asked.clear();
    view.stop.abort();
    view.stop = new AbortController();
  };

  // ---------------------------------------------------------------------------
  // Rows, and changes to them
  // ---------------------------------------------------------------------------

  const stored = (view: View<T, F>, index: number): T | undefined =>
    view.pages.get(Math.floor(index / size))?.[index % size];
  const row = (index: number): T | undefined => shown.drawn.get(index) ?? stored(shown, index);
  const redraw = (view: View<T, F>, index: number): void => {
    const base = stored(view, index);
    const edits = view.edits.get(index);
    if (base === undefined || edits === undefined) {
      view.drawn.delete(index);
    } else {
      view.drawn.set(index, Object.assign({}, base, ...edits.map(edit => edit.change)) as T);
    }
  };

  const edit = async (
    index: number,
    change: Partial<T>,
    save: (row: T) => Promise<T | boolean | void>
  ): Promise<boolean> => {
    const view = shown;
    if (row(index) === undefined) {
      fail(new Error(`Row ${index} is not loaded, so it was not changed.`));
      return false;
    }
    if (next.failed.size === 0) {
      put(error, null);
    }
    const pending: PendingEdit<T> = { change };
    view.edits.set(index, [...(view.edits.get(index) ?? []), pending]);
    redraw(view, index);
    changed = true;
    saving.value = saving.getValue() + 1;
    settle();

    let answer: T | boolean | void = false;
    let problem: unknown = null;
    try {
      answer = await save(view.drawn.get(index)!);
    } catch (thrown) {
      problem = thrown ?? new Error('The change was not saved.');
    }
    const kept = problem === null && answer !== false;

    // Only this change is settled: another to the same row may still be
    // on its way, and is drawn over whatever this one came to.
    const left = view.edits.get(index)!.filter(other => other !== pending);
    const page = Math.floor(index / size);
    const base = stored(view, index);
    // Gone when the data shrank past it while the save was in the air.
    if (kept && base !== undefined) {
      const saved = typeof answer === 'object' && answer !== null ? (answer as T) : { ...base, ...change };
      view.pages.set(page, view.pages.get(page)!.with(index % size, saved));
    }
    if (left.length > 0) {
      view.edits.set(index, left);
    } else {
      view.edits.delete(index);
    }
    redraw(view, index);
    changed ||= view === shown;
    saving.value = saving.getValue() - 1;
    if (!kept) {
      fail(problem ?? new Error('The change was not saved.'));
      settle();
    } else if (view !== next) {
      // Rows asked for before this was saved may have been read before it too.
      replace('reload');
    } else {
      settle();
    }
    return kept;
  };

  const source: RowSource<T, F> = {
    rowCount,
    revision,
    sort,
    filter,
    loading,
    saving,
    error,
    row,
    keyOf: by,
    indexOf: key => {
      for (const [page, rows] of shown.pages) {
        const at = rows.findIndex(held => by(held) === key);
        if (at >= 0) {
          return page * size + at;
        }
      }
      return -1;
    },
    sortBy: asked => {
      if (!structurallyEqual(asked, sort.getValue())) {
        sort.value = asked;
        replace('order');
      }
    },
    filterBy: asked => {
      if (!structurallyEqual(asked, filter.getValue())) {
        filter.value = asked;
        replace('order');
      }
    },
    reload: () => replace('reload'),
    retry: () => {
      next.failed.clear();
      put(error, null);
      settle();
    },
    edit,
    withRows: (first, last, run) =>
      new Promise((resolve, reject) => {
        const done = (loaded: boolean): void => {
          try {
            resolve(loaded ? run() : undefined);
          } catch (problem) {
            reject(problem as Error);
          }
        };
        // Somebody is asking for them now, so one that failed is tried again.
        for (const page of shown.failed) {
          if (page * size <= last && (page + 1) * size > first) {
            shown.failed.delete(page);
          }
        }
        waiting.push({ first, last, done });
        settle();
      }),
    report: message => fail(new Error(message)),
    open: replaced => {
      const view: Shown = { first: 0, last: -1, pinned: 0, held: false, replaced };
      windows.add(view);
      settle();
      return {
        show: (first, last, pinned = 0) => {
          if (first !== view.first || last !== view.last || pinned !== view.pinned) {
            view.first = first;
            view.last = last;
            view.pinned = pinned;
            if (windows.has(view)) {
              settle();
            }
          }
        },
        hold: on => {
          if (view.held !== on) {
            view.held = on;
            settle();
          }
        },
        close: () => {
          if (windows.delete(view) && windows.size === 0) {
            drop(next);
            for (const wait of waiting.splice(0)) {
              wait.done(false);
            }
          }
        }
      };
    }
  };
  settle();
  return source;
}

export interface PagesOfOptions<T, F = undefined> {
  /**
   * How to order two rows by a column, by the column's key. A column left
   * out is ordered by the value the row holds under that key: numbers by
   * size, text as the language orders it, and nothing at all last.
   */
  readonly compare?: Readonly<Record<string, (a: T, b: T) => number>>;
  /** Whether a row passes the filter. Every row does when left out. */
  readonly matches?: (row: T, filter: F) => boolean;
}

/**
 * Answers a `RowQuery` from an array: what the application worker serves,
 * and what a `rowSource` over rows already in memory loads from.
 *
 *   serve(Orders, { view, commands: { page: pagesOf(() => orders, { matches }) } })
 *
 *   rowSource<Product>({ load: pagesOf(PRODUCTS), by: product => product.id })
 *
 * The rows are filtered and sorted once for each filter, sort and array,
 * and the pages after the first are cut from that. The array is told
 * apart by identity, so change the data by replacing it, and give a
 * function when it is replaced.
 */
export function pagesOf<T, F = undefined>(
  rows: readonly T[] | (() => readonly T[]),
  options: PagesOfOptions<T, F> = {}
): (query: RowQuery<F>) => RowPage<T> {
  const { compare, matches } = options;
  let last: { rows: readonly T[]; sort: RowSort | null; filter: F; view: readonly T[] } | null = null;

  const viewFor = (all: readonly T[], sort: RowSort | null, filter: F): readonly T[] => {
    const passed = matches === undefined ? all : all.filter(row => matches(row, filter));
    if (sort === null) {
      return passed;
    }
    const order = compare?.[sort.column] ?? null;
    const sign = sort.direction === 'ascending' ? 1 : -1;
    return passed.toSorted(order !== null ? (a, b) => sign * order(a, b) : byColumn<T>(sort.column, sign));
  };

  return ({ start, limit, sort, filter }) => {
    const all = typeof rows === 'function' ? rows() : rows;
    if (
      last === null ||
      last.rows !== all ||
      !structurallyEqual(last.sort, sort) ||
      !structurallyEqual(last.filter, filter)
    ) {
      last = { rows: all, sort, filter, view: viewFor(all, sort, filter) };
    }
    return { rows: last.view.slice(start, start + limit), total: last.view.length };
  };
}

/** Orders rows by what they hold under a key, with empty values last whichever way it goes. */
function byColumn<T>(column: string, sign: number): (a: T, b: T) => number {
  const collator = new Intl.Collator();
  return (a, b) => {
    const left = (a as Record<string, unknown>)[column] ?? null;
    const right = (b as Record<string, unknown>)[column] ?? null;
    if (left === null || right === null) {
      return left === right ? 0 : left === null ? 1 : -1;
    }
    if (typeof left === 'number' && typeof right === 'number') {
      return sign * (left - right);
    }
    return sign * collator.compare(String(left), String(right));
  };
}

/**
 * What is wrong with an answer, or `null`.
 *
 * Checked because each of these would otherwise be a grid that is subtly
 * wrong rather than one that says so: a short page draws rows that never
 * arrive, and a total that is not a count scrolls to nowhere.
 */
function faultIn(answer: RowPage<unknown>, start: number, limit: number): string | null {
  const total = answer?.total;
  if (!Array.isArray(answer?.rows) || !Number.isInteger(total) || total < 0) {
    return 'load must answer { rows, total }, with total the number of rows in all.';
  }
  const due = Math.max(0, Math.min(limit, total - start));
  return answer.rows.length < due
    ? `load answered ${answer.rows.length} rows from row ${start}, where a total of ${total} has ${due}.`
    : null;
}

function put<V>(cell: InternalState<V>, value: V): void {
  if (!Object.is(cell.getValue(), value)) {
    cell.value = value;
  }
}

function isPromise<V>(value: V | Promise<V>): value is Promise<V> {
  return typeof (value as Promise<V> | null)?.then === 'function';
}

function messageOf(problem: unknown): string {
  return problem instanceof Error ? problem.message : String(problem);
}

function wholeAtLeastOne(name: string, value: number): number {
  if (!Number.isInteger(value) || value < 1) {
    throw new Error(`rowSource ${name} must be a whole number of at least 1, got ${String(value)}.`);
  }
  return value;
}

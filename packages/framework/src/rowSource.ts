import { batch } from './computed';
import { structurallyEqual } from './channel/structuralEquals';
import type { ReadableCell } from './Input';
import { internalState, type InternalState } from './InternalState';

/** Which column the rows are ordered by, and which way. */
export interface RowSort {
  readonly column: string;
  readonly direction: 'ascending' | 'descending';
}

/** What the rows of a group have in common: a value the column holds, or one made from it, such as a month. */
export type RowGroupValue = string | number | boolean | null;

/** One group of rows, as whoever holds them says it. */
export interface RowGroup {
  /** What its rows have in common. No two groups of an answer have the same. */
  readonly value: RowGroupValue;
  /** How many rows it has, counted after the filter. */
  readonly count: number;
}

/** A group as a grid has it: its heading is a row of its own, above the rows of the group. */
export interface RowHeading extends RowGroup {
  /** What the rows are grouped by. Until another grouping has loaded this is still the one on screen. */
  readonly by: string;
  /** Whether the rows of the group are shown. */
  readonly open: boolean;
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
  /**
   * What the rows are grouped by, a column's key; left out when they are
   * not. The rows are then wanted a whole group after another, each in
   * the order `sort` says, and the answer names the `groups`. `start`
   * counts rows alone: which groups are closed is the grid's business.
   */
  readonly group?: string;
}

/** The answer to a `RowQuery`. */
export interface RowPage<T> {
  /** The rows of the range, in order. */
  readonly rows: readonly T[];
  /** How many rows pass the filter in all, which is how far the grid scrolls. */
  readonly total: number;
  /**
   * Every group there is, not only those of this range, in the order
   * their rows come in. Required when the query has a `group`: it is what
   * places a row that has not loaded under its heading.
   */
  readonly groups?: readonly RowGroup[];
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
  /** What to group the rows by at the start: a column's key. Not grouped when left out. */
  readonly group?: string | null;
  /**
   * Whether a group is open until somebody closes it. True by default.
   * False starts with the headings alone, which for a long table loads
   * one page and then only what is opened.
   */
  readonly groupsOpen?: boolean;
}

/**
 * What a change of the rows under a window was: another order, filter or
 * grouping, the same one read again, or groups that opened or closed.
 */
export type RowsReplaced = 'order' | 'reload' | 'groups';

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

/**
 * Rows that are loaded by range, as they come into view. See `rowSource`.
 *
 * An index is a row's place in the grid, here and everywhere a grid says
 * one. With the rows in groups the headings have places too, and the rows
 * of a closed group have none.
 */
export interface RowSource<T, F = undefined> {
  /** How many rows the grid has, loaded or not: with groups, the headings and the rows of the open ones. 0 until the first answer. */
  readonly rowCount: ReadableCell<number>;
  /** How many rows pass the filter, whatever is closed and without the headings. 0 until the first answer. */
  readonly total: ReadableCell<number>;
  /** Changes whenever `row` may answer differently. */
  readonly revision: ReadableCell<number>;
  /** The order asked for, which the rows on screen follow once it has loaded. */
  readonly sort: ReadableCell<RowSort | null>;
  /** The filter asked for, which the rows on screen follow once it has loaded. */
  readonly filter: ReadableCell<F>;
  /** What the rows were asked to be grouped by, or `null`. */
  readonly group: ReadableCell<string | null>;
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

  /** One row, or `undefined` while it is not loaded, and for a heading. */
  row(index: number): T | undefined;
  /** The heading at an index, or `null` where there is a row. It is known before the rows under it have loaded. */
  groupAt(index: number): RowHeading | null;
  /** The key `by` gives a row. */
  keyOf(row: T): string | number;
  /** Where a loaded row is now, by its key; -1 when it is not among the loaded ones, or its group is closed. */
  indexOf(key: string | number): number;
  /** Asks for another order. The rows on screen stay until it has loaded. */
  sortBy(sort: RowSort | null): void;
  /** Asks for the rows that pass another filter. The rows on screen stay until they have loaded. */
  filterBy(filter: F): void;
  /** Asks for the rows in groups, by a column's key, or in none with `null`. The rows on screen stay until they have loaded. */
  groupBy(column: string | null): void;
  /** Opens or closes one group, by its value. It stays so through a sort, a filter and a reload. */
  setOpen(group: RowGroupValue, open: boolean): void;
  /** Opens or closes every group, and any that is still to come. */
  setAllOpen(open: boolean): void;
  /** Reads the rows again, for when the data changed. The rows on screen stay until then. */
  reload(): void;
  /** Asks again for whatever failed to load. */
  retry(): void;
  /**
   * Changes a row on screen at once, and saves it.
   *
   *   rows.edit(index, { stock: 40 }, order => orders.request.save(order))
   *
   * `save` is given the row as it was last loaded or saved, with this
   * change in it. When it rejects or resolves `false`, the change is taken
   * back and `error` says why; when it resolves a row, that row is drawn.
   * Answers whether it was saved, and never rejects.
   *
   * The edits of one row are saved one at a time, in the order they were
   * made: the first at once, and each other when the one before it has
   * been answered. So the last one made is the one that stays, and a
   * change that was refused is not in the row the next one saves. Edits of
   * different rows do not wait for each other.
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
  /**
   * Opens a view, which loads the rows it shows. `replaced` hears when
   * other rows took their place, and can ask where a row or a heading
   * that was at an index has gone. A row whose group has closed is at its
   * heading now, and one that nobody can place is at -1.
   */
  open(replaced?: (what: RowsReplaced, moved: (index: number) => number) => void): RowWindow;
}

/** Which groups are open: all or none of them, but for some. Never written to, so a change is another object. */
interface Folds {
  readonly open: boolean;
  readonly but: ReadonlySet<RowGroupValue>;
}

/**
 * Where the headings and the rows of open groups are in the grid.
 *
 * Everything loaded, kept and edited is by the row's index in the data,
 * which opening a group does not change. This is worked out from the
 * groups and what is open whenever either changes, and turns one index
 * into the other. So closing a group loads nothing and forgets nothing.
 */
interface Layout {
  readonly groups: readonly RowGroup[];
  readonly folds: Folds;
  /** The index of each group's heading, and after the last one how many rows the grid has. */
  readonly headings: readonly number[];
  /** The index in the data of each group's first row, and after the last one how many there are. */
  readonly firsts: readonly number[];
}

/**
 * The changes to one row that are drawn and not saved yet.
 *
 * Kept by the row's key and not by where it is, so that they stay on the
 * row through another order, a reload, or its page being let go.
 */
interface Unsaved<T> {
  /** What tells the row from others, as it is loaded: a change to it counts once it is saved. */
  key: string | number;
  /** The row without the changes, as last loaded or saved. */
  base: T;
  /** Oldest first: the first one is being saved, and the others wait for it. */
  changes: readonly { readonly change: Partial<T> }[];
  /** Resolves when the newest edit has been answered. */
  last: Promise<void> | null;
  /** The row with the changes in it, and the loaded row it was made from. */
  drawn: { readonly from: T; readonly row: T } | null;
}

/** The rows of one order and filter, as far as they are loaded. */
interface View<T, F> {
  readonly why: RowsReplaced;
  readonly sort: RowSort | null;
  readonly filter: F;
  readonly group: string | null;
  /** `null` until the first answer. */
  total: number | null;
  /** `null` until the first answer, and always in a view without groups. */
  groups: readonly RowGroup[] | null;
  /** Where the groups are, as the grid was last told: a change waits for whoever holds the rows. */
  layout: Layout | null;
  readonly pages: Map<number, readonly T[]>;
  /** The requests in the air, by page; an answer to any other is late, and dropped. */
  readonly asked: Map<number, object>;
  /** Pages that failed, which wait for `retry` rather than being asked for on every scroll. */
  readonly failed: Set<number>;
  stop: AbortController;
}

interface Shown {
  first: number;
  last: number;
  pinned: number;
  held: boolean;
  readonly replaced: ((what: RowsReplaced, moved: (index: number) => number) => void) | undefined;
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
  const group = internalState<string | null>(options.group ?? null);
  const rowCount = internalState(0);
  const total = internalState(0);
  const revision = internalState(0);
  const loading = internalState(true);
  const saving = internalState(0);
  const error = internalState<string | null>(null);

  const windows = new Set<Shown>();
  let waiting: Waiting[] = [];
  const allFolds = (open: boolean): Folds => ({ open, but: new Set() });
  let folds = allFolds(options.groupsOpen ?? true);

  const viewOf = (why: RowsReplaced): View<T, F> => ({
    why,
    sort: sort.getValue(),
    filter: filter.getValue(),
    group: group.getValue(),
    total: null,
    groups: null,
    layout: null,
    pages: new Map(),
    asked: new Map(),
    failed: new Set(),
    stop: new AbortController()
  });

  /** The view the rows on screen come from. */
  let shown = viewOf('order');
  /** The view being loaded: the same one, except between a new question and its first answers. */
  let next = shown;
  /** The rows with changes not saved yet, by key. */
  const unsaved = new Map<string | number, Unsaved<T>>();
  /** Whether `row` may answer differently since `revision` last said so. */
  let changed = false;

  /** How many rows a view gives the grid. */
  const countOf = (view: View<T, F>): number =>
    view.group === null ? (view.total ?? 0) : view.layout === null ? 0 : lengthIn(view.layout);
  /**
   * Whether a view's groups, or which of them are open, are others than
   * it was laid out from. Not once another grouping was asked for: what is
   * open is then about groups that this view does not have.
   */
  const outdated = (view: View<T, F>): boolean =>
    view.groups !== null &&
    view.group === group.getValue() &&
    (view.layout === null || view.layout.groups !== view.groups || view.layout.folds !== folds);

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
  /** The same for a range of the grid, which has headings in it, and leaves out what is closed. */
  const addShown = (into: Set<number>, view: View<T, F>, first: number, last: number): void => {
    // A reload keeps its place before its first answer has said what the
    // groups are now, by the ones there were.
    const layout = view.layout ?? (view.why === 'reload' ? shown.layout : null);
    if (layout === null) {
      addPages(into, view, first, last);
      return;
    }
    const { headings, firsts } = layout;
    const end = Math.min(last, lengthIn(layout) - 1);
    for (let at = groupIndex(headings, first); at < layout.groups.length && headings[at] <= end; at++) {
      const from = Math.max(first, headings[at] + 1);
      const to = Math.min(end, headings[at + 1] - 1);
      if (from <= to) {
        const by = firsts[at] - headings[at] - 1;
        addPages(into, view, from + by, to + by);
      }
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
      const start = view.total === null ? top : Math.max(0, Math.min(top, countOf(view) - 1 - length));
      addShown(out, view, start, start + length);
      addShown(out, view, 0, pinned - 1);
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
      addShown(out, view, first, last);
    }
    if (view === shown) {
      for (const { first, last } of windows) {
        const length = last - first + 1;
        addShown(out, view, last + 1, last + length);
        addShown(out, view, first - length, first - 1);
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
    const wrong = faultIn(answer, page * size, size, view.group);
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
    if (view.group !== null && !structurallyEqual(answer.groups, view.groups)) {
      view.groups = answer.groups!;
      if (view !== shown || view.layout === null) {
        // Nobody has seen where these are yet. Others that come while the
        // rows are on screen wait for whoever holds them.
        arrange(view);
      }
    }
    view.pages.set(page, answer.rows.length > size ? answer.rows.slice(0, size) : answer.rows);
    if (unsaved.size > 0) {
      for (const row of answer.rows) {
        const edited = unsaved.get(by(row));
        if (edited !== undefined) {
          edited.base = row;
        }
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
      const query = { start: page * size, limit: size, sort: view.sort, filter: view.filter };
      answer = load(view.group === null ? query : { ...query, group: view.group }, view.stop.signal);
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

  /** Tells whoever waits for a range that it is there, or will not be: `moved` says that its rows are elsewhere now. */
  const answerWaiting = (moved: boolean): void => {
    if (waiting.length === 0) {
      return;
    }
    const still: Waiting[] = [];
    const over: [Waiting, boolean][] = [];
    for (const wait of waiting) {
      const pages = new Set<number>();
      addShown(pages, shown, wait.first, wait.last);
      const all = [...pages];
      if (moved) {
        over.push([wait, false]);
      } else if (all.every(page => has(shown, page))) {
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
    const centres = [...windows].map(({ first, last }) => rowNear(shown.layout, (first + last) / 2) / size);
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
  const publish = (replaced: RowsReplaced | null, moved: (index: number) => number): void => {
    batch(() => {
      put(rowCount, countOf(shown));
      put(total, shown.total ?? 0);
      if (replaced !== null) {
        for (const { replaced: hear } of windows) {
          hear?.(replaced, moved);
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
        const was = shown;
        const before = shown.layout;
        let replaced: RowsReplaced | null = null;
        if (next !== shown) {
          arrange(next);
        }
        if (outdated(shown) && !held()) {
          arrange(shown);
          changed = true;
          replaced = 'groups';
        }
        const regrouped = replaced !== null;
        pump();
        if (next !== shown && ready()) {
          shown = next;
          changed = true;
          replaced = shown.why;
        }
        answerWaiting(regrouped);
        evict();
        publish(replaced, index => movedFrom(was, before, index));
      } while (again);
    } finally {
      settling = false;
    }
  };
  const held = (): boolean => [...windows].some(window => window.held);
  const arrange = (view: View<T, F>): void => {
    if (outdated(view)) {
      view.layout = layoutOf(view.groups!, folds);
    }
  };
  /**
   * Where what was at an index is now. A heading is found by its value. A
   * row is found by where it is in its group while the rows are the same
   * ones, which needs none of them loaded, and by its key once they are
   * others.
   */
  const movedFrom = (was: View<T, F>, before: Layout | null, index: number): number => {
    const now = shown.layout;
    const at = before === null ? -1 : groupIndex(before.headings, index);
    const group = before?.groups[at];
    const into = group === undefined || now === null ? -1 : now.groups.findIndex(({ value }) => value === group.value);
    if (group !== undefined && index === before!.headings[at]) {
      return into < 0 ? -1 : now!.headings[into];
    }
    if (was !== shown) {
      const row = rowIn(was, dataIndex(before, index));
      return row === undefined ? -1 : source.indexOf(by(row));
    }
    if (into < 0) {
      return now === null ? index : -1;
    }
    return Math.min(
      now!.headings[into] + index - before!.headings[at],
      Math.max(now!.headings[into], now!.headings[into + 1] - 1)
    );
  };
  /** Whether the view being loaded can take the place of the one on screen. */
  const ready = (): boolean =>
    next.total !== null && !held() && [...inView(next)].every(page => has(next, page) || next.failed.has(page));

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
  /** A row by its index in the data, with the changes not saved yet. */
  const rowIn = (view: View<T, F>, at: number): T | undefined => {
    const from = stored(view, at);
    const edited = from === undefined || unsaved.size === 0 ? undefined : unsaved.get(by(from));
    if (from === undefined || edited === undefined) {
      return from;
    }
    if (edited.drawn?.from !== from) {
      edited.drawn = { from, row: Object.assign({}, from, ...edited.changes.map(({ change }) => change)) as T };
    }
    return edited.drawn.row;
  };
  const row = (index: number): T | undefined => rowIn(shown, dataIndex(shown.layout, index));

  /**
   * Puts a saved row in the place of the loaded one, wherever that is now.
   * A page on its way may have been read before the save, and would bring
   * the old row back, so its answer is dropped and it is asked for again.
   */
  const keepSaved = (key: string | number, saved: T): void => {
    for (const [page, rows] of shown.pages) {
      const at = rows.findIndex(held => by(held) === key);
      if (at >= 0) {
        shown.pages.set(page, rows.with(at, saved));
        shown.asked.delete(page);
        return;
      }
    }
    shown.asked.clear();
  };

  const edit = async (
    place: number,
    change: Partial<T>,
    save: (row: T) => Promise<T | boolean | void>
  ): Promise<boolean> => {
    const view = shown;
    const loaded = stored(view, dataIndex(view.layout, place));
    if (loaded === undefined) {
      fail(new Error(`Row ${place} is not loaded, so it was not changed.`));
      return false;
    }
    if (next.failed.size === 0) {
      put(error, null);
    }
    const key = by(loaded);
    const edited: Unsaved<T> = unsaved.get(key) ?? { key, base: loaded, changes: [], last: null, drawn: null };
    unsaved.set(key, edited);
    const pending = { change };
    const before = edited.last;
    let answered!: () => void;
    edited.last = new Promise(resolve => (answered = resolve));
    edited.changes = [...edited.changes, pending];
    edited.drawn = null;
    changed = true;
    saving.value = saving.getValue() + 1;
    settle();

    if (before !== null) {
      await before;
    }
    let answer: T | boolean | void = false;
    let problem: unknown = null;
    try {
      answer = await save({ ...edited.base, ...change });
    } catch (thrown) {
      problem = thrown ?? new Error('The change was not saved.');
    }
    const kept = problem === null && answer !== false;

    // Only this change is settled: the ones made after it are drawn over whatever it came to.
    edited.changes = edited.changes.filter(other => other !== pending);
    edited.drawn = null;
    if (unsaved.get(edited.key) === edited) {
      unsaved.delete(edited.key);
    }
    if (kept) {
      edited.base = typeof answer === 'object' && answer !== null ? (answer as T) : { ...edited.base, ...change };
      keepSaved(edited.key, edited.base);
      edited.key = by(edited.base);
    }
    if (edited.changes.length > 0) {
      unsaved.set(edited.key, edited);
    }
    // The next save starts once this one is drawn and told.
    answered();
    changed = true;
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
    total,
    revision,
    sort,
    filter,
    group,
    loading,
    saving,
    error,
    row,
    groupAt: index => {
      const { layout, group: column } = shown;
      if (layout === null || column === null || index < 0 || index >= lengthIn(layout)) {
        return null;
      }
      const at = groupIndex(layout.headings, index);
      const { value, count } = layout.groups[at];
      return layout.headings[at] === index ? { by: column, value, count, open: isOpen(layout.folds, value) } : null;
    },
    keyOf: by,
    indexOf: key => {
      for (const [page, rows] of shown.pages) {
        const at = rows.findIndex(held => by(held) === key);
        if (at >= 0) {
          return placeOf(shown.layout, page * size + at);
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
    groupBy: asked => {
      if (asked !== group.getValue()) {
        group.value = asked;
        // The groups there were are not the ones there will be.
        folds = allFolds(options.groupsOpen ?? true);
        replace('order');
      }
    },
    setOpen: (value, open) => {
      if (isOpen(folds, value) !== open) {
        const but = new Set(folds.but);
        if (!but.delete(value)) {
          but.add(value);
        }
        folds = { open: folds.open, but };
        settle();
      }
    },
    setAllOpen: open => {
      folds = allFolds(open);
      settle();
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
        const pages = new Set<number>();
        addShown(pages, shown, first, last);
        for (const page of pages) {
          shown.failed.delete(page);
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
  /**
   * What to group a row by, by the name `group` was given, when that is
   * not the value the row holds under it: the month of a date, the first
   * letter of a name, a price band.
   */
  readonly groupValue?: Readonly<Record<string, (row: T) => RowGroupValue>>;
}

/**
 * Answers a `RowQuery` from an array: what the application worker serves,
 * and what a `rowSource` over rows already in memory loads from.
 *
 *   serve(Orders, { view, commands: { page: pagesOf(() => orders, { matches }) } })
 *
 *   rowSource<Product>({ load: pagesOf(PRODUCTS), by: product => product.id })
 *
 * The rows are filtered, grouped and sorted once for each question and
 * array, and the pages after the first are cut from that. The array is
 * told apart by identity, so change the data by replacing it, and give a
 * function when it is replaced.
 *
 * Groups come in the order of their column, ascending unless `sort` is by
 * that column and says otherwise, and `sort` orders the rows in each.
 */
export function pagesOf<T, F = undefined>(
  rows: readonly T[] | (() => readonly T[]),
  options: PagesOfOptions<T, F> = {}
): (query: RowQuery<F>) => RowPage<T> {
  const { compare, matches, groupValue } = options;
  let last: { rows: readonly T[]; asked: unknown; view: readonly T[]; groups: readonly RowGroup[] | undefined } | null =
    null;

  const sorted = (rows: readonly T[], sort: RowSort | null): readonly T[] => {
    if (sort === null) {
      return rows;
    }
    const order = compare?.[sort.column] ?? null;
    const sign = sort.direction === 'ascending' ? 1 : -1;
    const values = byValue(sign);
    return rows.toSorted(
      order !== null ? (a, b) => sign * order(a, b) : (a, b) => values(fieldOf(a, sort.column), fieldOf(b, sort.column))
    );
  };
  /**
   * The rows of each group, in the groups' order. Told apart by value and
   * not by `compare`, which may find two values equal that are not.
   */
  const grouped = (rows: readonly T[], sort: RowSort | null, group: string): [RowGroupValue, readonly T[]][] => {
    const valueOf = groupValue?.[group] ?? ((row: T): RowGroupValue => plainOf(fieldOf(row, group)));
    const groups = new Map<RowGroupValue, T[]>();
    for (const row of rows) {
      const value = valueOf(row);
      const held = groups.get(value);
      if (held === undefined) {
        groups.set(value, [row]);
      } else {
        held.push(row);
      }
    }
    const order = compare?.[group];
    const sign = sort?.column === group && sort.direction === 'descending' ? -1 : 1;
    const values = byValue(sign);
    return [...groups].sort(
      order !== undefined ? ([, a], [, b]) => sign * order(a[0], b[0]) : ([a], [b]) => values(a, b)
    );
  };

  return ({ start, limit, sort, filter, group }) => {
    const all = typeof rows === 'function' ? rows() : rows;
    const asked = [sort, filter, group];
    if (last === null || last.rows !== all || !structurallyEqual(last.asked, asked)) {
      const passed = matches === undefined ? all : all.filter(row => matches(row, filter));
      const parts = group === undefined ? undefined : grouped(passed, sort, group);
      last = {
        rows: all,
        asked,
        view: parts === undefined ? sorted(passed, sort) : parts.flatMap(([, rows]) => sorted(rows, sort)),
        groups: parts?.map(([value, rows]) => ({ value, count: rows.length }))
      };
    }
    const { view, groups } = last;
    const page = { rows: view.slice(start, start + limit), total: view.length };
    return groups === undefined ? page : { ...page, groups };
  };
}

/** What a row holds under a key, with nothing at all as `null`. */
function fieldOf(row: unknown, column: string): unknown {
  return (row as Record<string, unknown>)[column] ?? null;
}

/** A field as what a group can be told by: two equal dates are one group, though they are two objects. */
function plainOf(value: unknown): RowGroupValue {
  return value === null || typeof value === 'number' || typeof value === 'boolean' ? value : String(value);
}

/** Orders values: numbers by size, text as the language orders it, and empty ones last whichever way it goes. */
function byValue(sign: number): (left: unknown, right: unknown) => number {
  const collator = new Intl.Collator();
  return (left, right) => {
    if (left === null || right === null) {
      return left === right ? 0 : left === null ? 1 : -1;
    }
    if (typeof left === 'number' && typeof right === 'number') {
      return sign * (left - right);
    }
    return sign * collator.compare(String(left), String(right));
  };
}

// ---------------------------------------------------------------------------
// Places in a grid with groups
// ---------------------------------------------------------------------------

function isOpen({ open, but }: Folds, value: RowGroupValue): boolean {
  return but.has(value) !== open;
}

function layoutOf(groups: readonly RowGroup[], folds: Folds): Layout {
  const headings: number[] = [];
  const firsts: number[] = [];
  let heading = 0;
  let first = 0;
  for (const { value, count } of groups) {
    headings.push(heading);
    firsts.push(first);
    heading += 1 + (isOpen(folds, value) ? count : 0);
    first += count;
  }
  headings.push(heading);
  firsts.push(first);
  return { groups, folds, headings, firsts };
}

/** How many rows a grid with these groups has, headings and all. */
function lengthIn({ headings }: Layout): number {
  return headings[headings.length - 1];
}

/** The last of the groups that starts at or before an index; the first one for an index before them all. */
function groupIndex(starts: readonly number[], index: number): number {
  let low = 0;
  let high = starts.length - 1;
  while (low < high) {
    const middle = (low + high + 1) >> 1;
    if (starts[middle] <= index) {
      low = middle;
    } else {
      high = middle - 1;
    }
  }
  return low;
}

/** The index in the data of the row at a place in the grid; -1 for a heading and past the end. */
function dataIndex(layout: Layout | null, place: number): number {
  if (layout === null) {
    return place;
  }
  const at = groupIndex(layout.headings, place);
  const within = place - layout.headings[at];
  return within <= 0 || at === layout.groups.length ? -1 : layout.firsts[at] + within - 1;
}

/** The place in the grid of a row of the data; -1 while its group is closed. */
function placeOf(layout: Layout | null, index: number): number {
  if (layout === null) {
    return index;
  }
  const at = groupIndex(layout.firsts, index);
  const place = layout.headings[at] + 1 + index - layout.firsts[at];
  return at < layout.groups.length && place < layout.headings[at + 1] ? place : -1;
}

/** About where in the data a place in the grid is, for telling what is far from it. */
function rowNear(layout: Layout | null, place: number): number {
  if (layout === null) {
    return place;
  }
  const at = groupIndex(layout.headings, place);
  return layout.firsts[at] + (at < layout.groups.length ? Math.max(0, place - layout.headings[at] - 1) : 0);
}

/**
 * What is wrong with an answer, or `null`.
 *
 * Checked because each of these would otherwise be a grid that is subtly
 * wrong rather than one that says so: a short page draws rows that never
 * arrive, and a total that is not a count scrolls to nowhere.
 */
function faultIn(answer: RowPage<unknown>, start: number, limit: number, group: string | null): string | null {
  const total = answer?.total;
  if (!Array.isArray(answer?.rows) || !Number.isInteger(total) || total < 0) {
    return 'load must answer { rows, total }, with total the number of rows in all.';
  }
  const due = Math.max(0, Math.min(limit, total - start));
  if (answer.rows.length < due) {
    return `load answered ${answer.rows.length} rows from row ${start}, where a total of ${total} has ${due}.`;
  }
  return group === null ? null : faultInGroups(answer.groups, total, group);
}

/** The same for the groups, which place every row: a count that is off by one puts each row after it under the wrong heading. */
function faultInGroups(groups: readonly RowGroup[] | undefined, total: number, group: string): string | null {
  if (!Array.isArray(groups)) {
    return `load was asked for rows grouped by "${group}", and must answer { rows, total, groups }, with every group as { value, count }.`;
  }
  const values = new Set<unknown>();
  let rows = 0;
  for (const { value, count } of groups as readonly RowGroup[]) {
    if (value === undefined || !Number.isInteger(count) || count < 0) {
      return 'Each of the groups load answers must be { value, count }, with count the number of rows in it.';
    }
    if (values.has(value)) {
      return `load answered the group ${JSON.stringify(value)} twice. The rows of a group must come together.`;
    }
    values.add(value);
    rows += count;
  }
  return rows === total ? null : `load answered groups of ${rows} rows in all, and a total of ${total}.`;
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

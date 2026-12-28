import { BehaviorSubject, combineLatest, distinctUntilChanged, filter, map, type Observable } from 'rxjs';

import {
  input,
  themeTokenCell,
  type ComponentContext,
  type Inputs,
  type RowHeading,
  type RowSource,
  type RowsReplaced
} from 'gesso-framework';
import { controlTokens } from './tokens';
import {
  Box,
  Grid,
  Row,
  Text,
  LazyGrid,
  type UiChild,
  type UiColorValue,
  type UiElement,
  type UiNodeRef,
  fr,
  type UiTrackSize,
  type UiVirtualWindow,
  defineModifier,
  measureFlow,
  type LayoutBox,
  percent,
  resolveString,
  type UiKeyboardEvent,
  type UiModifierHost,
  type UiNode,
  type UiSemanticState
} from 'gesso-core';
import { controlled, type ControlledValue } from './controlled';
import { trackFocus } from './focus';
import { groupHeading, headingWords } from './groupHeading';
import {
  CONTROL_EDGE,
  CONTROL_FOCUS_RING,
  choosableInteraction,
  CONTROL_INTERACTION,
  keymap,
  layoutOf,
  type ControlLayoutProps,
  modifiersOf
} from './internals';
import { movedBetween, NO_STATES, rowCells, SELECTED_STATES } from './rowCells';
import { stepIndex, virtualList } from './virtual';
import { wordsFor } from './messages';

/**
 * A table of any length whose rows share their columns with the header.
 *
 * This is the component two engine deferrals were waiting for.
 * The grid work left "a table whose virtualized rows share
 * the header's tracks" to it, and an observable
 * count was left to it — because a table that sorts a hundred thousand rows has
 * to tell its window that what index 5 means has changed. Both landed
 * in the engine: `subgrid: 'columns'` and `LazyGrid` for the first,
 * `count` as an Observable and `revision` for the second.
 *
 * What is left here is a table: a sticky header whose cells sort, rows
 * that say where they sit in the whole set rather than in the fifteen
 * that are mounted, and arrows that walk the data rather than the
 * nodes.
 *
 * It is the library's one generic component, and `createComponent`
 * cannot infer the row type through `Inputs`, so a caller names it:
 * `createComponent(DataTable<Person>, { columns, rows })`.
 */
export interface DataColumn<T> {
  /** Identity, for the sort. */
  readonly key: string;
  /** The header's text, and the column's accessible name. */
  readonly header: string;
  /** The track this column takes. `fr(1)` when omitted. */
  readonly width?: UiTrackSize;
  /** Orders two rows by this column. Required to make it sortable, in a table given `rows`. */
  readonly compare?: (a: T, b: T) => number;
  /** Whether a table given a `source` sorts by this column. The source does the ordering, so there is no `compare`. */
  readonly sortable?: boolean;
  /**
   * The content of one cell.
   *
   * `color` is what the cell's text should be drawn in: the control
   * foreground, or the selection foreground while the row is chosen.
   * Bind it on every text the cell draws. The row does not colour its
   * cells itself, because a cell's text may name a text style, which
   * takes that style's colour over an inherited one, and a cell that
   * ignores it keeps its colour when the row is chosen, which on the
   * selection background may not be readable.
   */
  readonly cell: (row: T, index: number, color: Observable<UiColorValue>) => UiChild;
  readonly align?: 'start' | 'center' | 'end';
}

export interface DataTableSort {
  readonly column: string;
  readonly direction: 'ascending' | 'descending';
}

export interface DataTableProps<T> extends ControlLayoutProps {
  /** Receives the node that *is* the table, for focus and scrolling. */
  ref?: UiNodeRef;
  /**
   * The columns. Fixed for the life of the table: they are its track
   * list, and a grid's tracks are not something its rows can be asked
   * to re-agree on between frames. Which one is sorted is not fixed.
   */
  columns: readonly DataColumn<T>[];
  /** The rows, in their natural order. Sorting reorders a view of them. Required without a `source`. */
  rows?: readonly T[];
  /**
   * Where the rows come from, when they are loaded as they come into
   * view: a `rowSource`. It takes the place of `rows`, and of `sort`,
   * which is the source's. A row still on its way is drawn as a
   * placeholder of `rowHeight`. With the source's rows in groups, each
   * group has a heading across the table that opens and closes it. Read
   * once.
   */
  source?: RowSource<T, any>;
  /** The text of a group's heading. The group's value when left out. The number of rows is drawn after it. */
  groupLabel?: (heading: RowHeading) => string;
  sort?: DataTableSort | null;
  defaultSort?: DataTableSort | null;
  onSortChange?: (sort: DataTableSort | null) => void;
  /**
   * The chosen row, as its index in `rows` — so it survives a sort. With
   * a `source` it is the index the source has it at now: after another
   * order, a filter, a reload or a group that opened or closed `onSelect`
   * says where the row went, or -1 when it is not among the rows that
   * loaded. The heading of a group can be chosen like a row, and
   * `source.groupAt` tells which it is.
   */
  selectedRow?: number;
  defaultSelectedRow?: number;
  /**
   * Scroll to a row the application chooses through `selectedRow`, as
   * the table does to one the keyboard reached: a record opened from a
   * search, a link to one row of a long log. The row is followed, not
   * its position, so a sort that moves the chosen row does not scroll
   * after it. Off by default: a written row is drawn as chosen and
   * nothing more. Read once, when the table mounts.
   */
  revealSelected?: boolean;
  onSelect?: (index: number) => void;
  /**
   * Called with the first and last row mounted, as a scroll changes them:
   * the rows in view and a few beyond each edge.
   */
  onRowsInView?: (first: number, last: number) => void;
  /** Enter or Space on the chosen row. On a heading they open or close the group instead. */
  onActivate?: (index: number) => void;
  /** Expected row height, for the rows that have not been measured. */
  rowHeight?: number;
  /** Space between the columns. */
  columnGap?: number;
  label?: string;
}

/** A table of any length whose rows share their columns with the header. */
export function DataTable<T>(inputs: Inputs<DataTableProps<T>>, ctx: ComponentContext): UiChild {
  const label = input(inputs.label, 'Table');
  const rowHeight = input(inputs.rowHeight, 28);
  const columnGap = input(inputs.columnGap, 0);
  const focus = trackFocus(ctx, inputs.ref);
  const list = virtualList();
  const tokens = themeTokenCell(controlTokens);
  let window: UiVirtualWindow | null = null;
  /** The rows the window has mounted, as of the last layout. */
  const rowsInView = new BehaviorSubject<readonly [first: number, last: number]>([0, -1]);
  const reportRows = (): void => {
    const [first, last] = rowsInView.value;
    if (window !== null && (window.range.first !== first || window.range.last !== last)) {
      rowsInView.next([window.range.first, window.range.last]);
    }
  };
  const headerBox = new BehaviorSubject<LayoutBox>({ x: 0, y: 0, width: 0, height: 0 });
  headerBox.subscribe(box => list.setLead(box.height));

  const columns = inputs.columns.value;
  const source = inputs.source.value;
  const inMemory = input(inputs.rows, NO_ROWS as readonly T[]);

  const sort: Pick<ControlledValue<DataTableSort | null>, 'value' | 'current' | 'change'> = source === undefined
    ? controlled<DataTableSort | null>({
        component: 'DataTable',
        name: 'sort',
        source: inputs.sort,
        initial: inputs.defaultSort,
        fallback: null,
        onChange: inputs.onSortChange
      })
    : {
        value: source.sort,
        current: () => source.sort.value,
        change: next => {
          source.sortBy(next);
          inputs.onSortChange.value?.(next);
        }
      };
  const canSort = (column: DataColumn<T>): boolean =>
    source === undefined ? column.compare !== undefined : column.sortable === true;
  const selected = controlled<number>({
    component: 'DataTable',
    name: 'selectedRow',
    source: inputs.selectedRow,
    initial: inputs.defaultSelectedRow,
    fallback: -1,
    onChange: inputs.onSelect
  });

  const count = source?.rowCount ?? inMemory.pipe(map(rows => rows.length));
  const countNow = (): number => source?.rowCount.value ?? inMemory.value.length;
  /**
   * Every change of the data or the sort, as one value.
   *
   * The window re-renders its mounted rows when this changes, which is
   * exactly what a sort needs: the rows do not move, the data under
   * them does. It is also what the window's `count` cannot say — a
   * hundred thousand rows sorted are still a hundred thousand rows.
   *
   * A source's rows arrive a page at a time while the person scrolls, and
   * a revision for each would forget what every row had measured and move
   * the table under them. So a row follows the source for itself, and the
   * window hears only of another order, where it is back at the top.
   */
  const orders = new BehaviorSubject(0);
  const revision: Observable<unknown> = source === undefined ? combineLatest([inMemory, sort.value]) : orders;

  // The order is a permutation of the row indices, recomputed only when
  // the rows or the sort actually change: the renderer asks for it once
  // per mounted row, and sorting a hundred thousand rows fifteen times
  // a frame is the obvious way to make this component useless.
  let cached: { rows: readonly T[]; sort: DataTableSort | null; order: number[]; positionOf: number[] } | null = null;
  const view = (): { order: number[]; positionOf: number[] } => {
    const rows = inMemory.value;
    const current = sort.current();
    if (cached !== null && cached.rows === rows && sameSort(cached.sort, current)) {
      return cached;
    }
    const order = rows.map((_, index) => index);
    const column = current === null ? undefined : columns.find(candidate => candidate.key === current.column);
    const compare = column?.compare;
    if (current !== null && compare !== undefined) {
      const direction = current.direction === 'ascending' ? 1 : -1;
      order.sort((a, b) => direction * compare(rows[a], rows[b]));
    }
    const positionOf: number[] = Array.from({ length: rows.length }, () => 0);
    order.forEach((rowIndex, position) => (positionOf[rowIndex] = position));
    cached = { rows, sort: current, order, positionOf };
    return cached;
  };

  /** The key of the chosen row of a source, to find it by once the rows are others. */
  let chosenKey: string | number | null = null;
  const choose = (position: number): void => {
    if (position < 0 || position >= countNow()) {
      return;
    }
    if (source !== undefined) {
      const row = source.row(position);
      chosenKey = row === undefined ? null : source.keyOf(row);
    }
    selected.change(source === undefined ? view().order[position] : position);
    list.reveal(position);
  };
  const positionOfSelected = (): number => {
    const row = selected.current();
    if (source !== undefined) {
      return row < countNow() ? row : -1;
    }
    const { positionOf } = view();
    return row >= 0 && row < positionOf.length ? positionOf[row] : -1;
  };
  const step = (by: number): void => choose(stepIndex(positionOfSelected(), by, countNow()));

  /** What each mounted place was built as, a heading or a row, and how many rows there were then. */
  const built = new Map<number, boolean>();
  let builtOf = -1;
  /**
   * Whether the window has to be told that some of its places are another
   * kind of row now. It builds its rows again by itself when their number
   * changes, and only then keeps what the ones above had measured, so it
   * is told when the number is the same: a reload that found a row in
   * another group.
   */
  const regrouped = (): boolean => {
    if (countNow() !== builtOf) {
      return false;
    }
    const [first, last] = rowsInView.value;
    for (let position = first; position <= last; position++) {
      const was = built.get(position);
      if (was !== undefined && was !== (source!.groupAt(position) !== null)) {
        return true;
      }
    }
    return false;
  };

  if (source !== undefined) {
    const onReplaced = (what: RowsReplaced, moved: (index: number) => number): void => {
      if (what === 'order') {
        orders.next(orders.value + 1);
        list.toTop();
      } else if (regrouped()) {
        orders.next(orders.value + 1);
      }
      const row = selected.current();
      if (row >= 0) {
        // A row by its key, which it is known by even once it has been
        // let go; a heading, and a row whose group has closed over it, by
        // where the source says it went.
        const now = what === 'groups' || chosenKey === null ? moved(row) : source.indexOf(chosenKey);
        if (now !== row) {
          selected.change(now);
        }
      }
    };
    const inView = source.open(onReplaced);
    ctx.effect(rowsInView, ([first, last]) => inView.show(first, last));
    // A row chosen before it had loaded, by End or by the application, is
    // known by its key from when it has.
    // One that has been let go since keeps the key it had.
    let known = -1;
    ctx.effect(combineLatest([source.revision, selected.value]), ([, chosen]) => {
      const row = chosen >= 0 ? source.row(chosen) : undefined;
      if (row !== undefined) {
        chosenKey = source.keyOf(row);
      } else if (chosen !== known) {
        chosenKey = null;
      }
      known = chosen;
    });
    ctx.onUnmount(() => inView.close());
  }
  ctx.effect(rowsInView, ([first, last]) => {
    for (const position of built.keys()) {
      if (position < first || position > last) {
        built.delete(position);
      }
    }
    if (last >= first) {
      inputs.onRowsInView.value?.(first, last);
    }
  });

  if (inputs.revealSelected.value === true) {
    /**
     * The row asked for and not shown yet. A reveal before the table has
     * a height, or of a row the data does not have yet, cannot happen,
     * so it waits for the layout or the rows that make it possible
     * rather than being dropped, as `Tree`'s `revealKey` does.
     */
    let pending = -1;
    // Followed by row, not by position: a sort keeps the selection and
    // must not pull the reader back to it.
    let revealed = -1;
    const revealPending = (): void => {
      if (pending < 0) return;
      const position = positionOfSelected();
      // The header is measured after the viewport, and until it is the
      // reveal would keep the row clear of a header of no height: one
      // below the window would land under the bottom edge by as much.
      if (position >= 0 && headerBox.value.height > 0 && list.reveal(position)) {
        pending = -1;
      }
    };
    ctx.effect(selected.value, row => {
      if (row === revealed) return;
      revealed = row;
      pending = row;
      revealPending();
    });
    ctx.effect(combineLatest([revision, list.size, headerBox]), revealPending);
  }
  /** Opens or closes the group whose heading is chosen; the other way from how it is, when not told. */
  const fold = (open?: boolean): boolean => {
    const heading = source?.groupAt(selected.current()) ?? null;
    if (heading === null) {
      return false;
    }
    source!.setOpen(heading.value, open ?? !heading.open);
    return true;
  };
  const activate = (): void => {
    const row = selected.current();
    if (row >= 0 && !fold()) {
      inputs.onActivate.value?.(row);
    }
  };

  const toggleSort = (column: DataColumn<T>): void => {
    if (!canSort(column)) {
      return;
    }
    const current = sort.current();
    if (current === null || current.column !== column.key) {
      sort.change({ column: column.key, direction: 'ascending' });
    } else if (current.direction === 'ascending') {
      sort.change({ column: column.key, direction: 'descending' });
    } else {
      sort.change(null);
    }
  };

  const header = Grid(
    {
      subgrid: 'columns',
      // Laid-out, for the reason `virtual` measures its viewport so.
      modifiers: [measureFlow(headerBox)],
      // Sticky, so the header stays while the rows scroll under it, and
      // above them in paint order — it is the first child, so without a
      // zIndex the rows would be drawn over it.
      position: 'sticky',
      top: 0,
      zIndex: 1,
      backgroundColor: 'surface',
      role: 'row',
      label: wordsFor(ctx)('gesso.columnHeaders')
    },
    ...columns.map(column => headerCell(column, canSort(column), sort.value, () => toggleSort(column)))
  );

  // Keyed by the row's own index, which is what the selection holds, so
  // a move tells the two rows it moved between and no others.
  const isSelected = rowCells(selected.value, (current: number, rowIndex) => current === rowIndex, {
    initial: false,
    changed: movedBetween,
    label: 'DataTable.selected'
  });

  const words = headingWords(ctx);
  /**
   * The heading of a group: a row of the table with one cell across all
   * of its columns.
   *
   * What it says is laid over that cell rather than in it, because the
   * columns are sized by what is in their cells: a long name would make
   * them wider for as long as its heading was in view.
   */
  const heading = (position: number): UiElement => {
    const chosen = isSelected(position);
    const text = source!.revision.pipe(
      map(() => source!.groupAt(position)),
      // While the row of a group that has gone is on its way out.
      filter(group => group !== null),
      map(group => {
        const label = inputs.groupLabel.value?.(group) ?? (group.value === null ? '' : String(group.value));
        return words(label, group);
      }),
      distinctUntilChanged((a, b) => a.name === b.name && a.open === b.open)
    );
    const color = chosen.pipe(map((on): UiColorValue => (on ? 'selectionForeground' : 'controlForeground')));
    const muted = chosen.pipe(map((on): UiColorValue => (on ? 'selectionForeground' : 'textMuted')));
    return Grid(
      {
        subgrid: 'columns',
        modifiers: [choosableInteraction(chosen, 'selectionBackground')],
        cursor: 'pointer',
        role: 'row',
        posInSet: position + 1,
        setSize: count,
        states: chosen.pipe(map(on => (on ? SELECTED_STATES : NO_STATES))),
        backgroundColor: chosen.pipe(map(on => (on ? 'selectionBackground' : 'surface'))),
        onClick: () => {
          choose(position);
          fold();
        }
      },
      Box(
        {
          key: 'heading',
          role: 'gridcell',
          label: text.pipe(map(({ name }) => name)),
          states: text.pipe(map(({ open }): UiSemanticState[] => [open ? 'expanded' : 'collapsed'])),
          columnSpan: columns.length,
          height: rowHeight.value,
          position: 'relative'
        },
        Row(
          { position: 'absolute', top: 0, bottom: 0, left: 8, right: 8, y: 'center' },
          groupHeading(text, color, muted)
        )
      )
    );
  };

  const row = (position: number): UiElement => {
    if (source !== undefined) {
      const isHeading = source.groupAt(position) !== null;
      built.set(position, isHeading);
      builtOf = countNow();
      if (isHeading) {
        return heading(position);
      }
    }
    const rowIndex = source === undefined ? view().order[position] : position;
    const data = source === undefined ? inMemory.value[rowIndex] : undefined;
    /** What a source has for the row now, for the cells to follow. */
    const loaded = source?.revision.pipe(
      map(() => source.row(position)),
      distinctUntilChanged()
    );
    const chosen = isSelected(rowIndex);
    // Handed to every cell rather than set on the row, which would reach
    // no text: see `DataColumn.cell`.
    const color = chosen.pipe(map((on): UiColorValue => (on ? 'selectionForeground' : 'controlForeground')));
    return Grid(
      {
        subgrid: 'columns',
        modifiers: [choosableInteraction(chosen, 'selectionBackground')],
        cursor: 'pointer',
        role: 'row',
        posInSet: position + 1,
        setSize: count,
        states:
          loaded === undefined
            ? chosen.pipe(map(on => (on ? SELECTED_STATES : NO_STATES)))
            : combineLatest([chosen, loaded]).pipe(
                map(([on, record]) => (record === undefined ? BUSY_STATES : on ? SELECTED_STATES : NO_STATES))
              ),
        backgroundColor: chosen.pipe(map(on => (on ? 'selectionBackground' : 'transparent'))),
        onClick: () => choose(position)
      },
      ...columns.map(column =>
        Box(
          {
            key: column.key,
            role: 'cell',
            paddingLeft: 8,
            paddingRight: 8,
            paddingTop: CELL_PADDING_Y,
            paddingBottom: CELL_PADDING_Y,
            x: column.align ?? 'start',
            y: 'center'
          },
          loaded !== undefined
            ? loaded.pipe(
                map(record => [
                  record === undefined ? waitingCell(rowHeight.value) : column.cell(record, rowIndex, color)
                ])
              )
            : data === undefined
              ? Text({ text: '' })
              : column.cell(data, rowIndex, color)
        )
      )
    );
  };

  const onKeyDown = keymap({
    ArrowDown: () => step(1),
    ArrowUp: () => step(-1),
    PageDown: () => step(PAGE),
    PageUp: () => step(-PAGE),
    Home: () => choose(0),
    End: () => choose(countNow() - 1),
    Enter: activate,
    ' ': activate
  });
  let node: UiNode | null = null;
  /**
   * Left and Right close and open the group whose heading is chosen, as
   * they do a tree's branch, and are left for the application on a row,
   * which has nothing for them to do.
   */
  const onTableKey = (event: UiKeyboardEvent): void => {
    const { ctrl, meta, alt, shift } = event.modifiers;
    if ((event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') || ctrl || meta || alt || shift) {
      onKeyDown(event);
      return;
    }
    const rtl = node !== null && resolveString(node, 'textDirection') === 'rtl';
    if (fold((event.key === 'ArrowRight') !== rtl)) {
      event.preventDefault();
      event.stopPropagation();
    }
  };

  return LazyGrid(
    {
      ...layoutOf(inputs),
      ref: value => {
        node = value;
        list.ref(value);
        focus.ref(value);
      },
      windowRef: value => {
        list.windowRef(value);
        window = value;
      },
      modifiers: modifiersOf(
        inputs,
        list.viewport,
        afterLayout(reportRows),
        tokens.modifier,
        CONTROL_FOCUS_RING,
        CONTROL_EDGE
      ),
      scrollY: list.scrollY,
      focusable: true,
      count,
      revision,
      estimatedExtent: rowHeight.value,
      columns: columns.map(column => column.width ?? fr(1)),
      columnGap: columnGap.value,
      header,
      role: 'grid',
      label,
      backgroundColor: 'controlBackground',
      // The border is `CONTROL_EDGE` rather than a `borderWidth`: the
      // sticky header's own background would be painted over it.
      borderRadius: tokens.select(t => t.radius.scroller),
      onKeyDown: onTableKey
    },
    row
  );
}

/**
 * A header cell.
 *
 * A sortable one is a tab stop of its own and answers to Enter and
 * Space, because sorting a table from the keyboard is not something a
 * roving selection over the rows can express. Which way it is sorted is
 * a `description`: ARIA says it with `aria-sort` and `UiSemantics` has
 * no state for it, so this is the honest place until F6b's mirror
 * decides what to do with one.
 */
function headerCell<T>(
  column: DataColumn<T>,
  sortable: boolean,
  sort: Observable<DataTableSort | null>,
  toggle: () => void
): UiElement {
  const direction = sort.pipe(
    map(current => (current !== null && current.column === column.key ? current.direction : null))
  );
  // A column with no `compare` cannot be sorted, and its cell carries
  // no handlers at all — an `onClick` of undefined is a build error,
  // not a handler that does nothing.
  const sorting = sortable
    ? {
        focusable: true,
        modifiers: [CONTROL_INTERACTION],
        cursor: 'pointer' as const,
        onClick: toggle,
        onKeyDown: keymap({ Enter: toggle, ' ': toggle })
      }
    : {};
  return Box(
    {
      key: column.key,
      role: 'columnheader',
      label: column.header,
      description: direction.pipe(map(value => (value === null ? undefined : `sorted ${value}`))),
      paddingLeft: 8,
      paddingRight: 8,
      paddingTop: 6,
      paddingBottom: 6,
      x: column.align ?? 'start',
      y: 'center',
      ...sorting
    },
    // The label and the arrow are two texts in a row, not one string:
    // a fixed-width column narrower than "Score ▲" wrapped the arrow
    // onto a second line and made the header two rows tall. The label
    // shrinks and ellipsizes; the arrow keeps its width whether or not
    // it is showing, so the header does not jump when a column is
    // sorted.
    Row(
      { gap: 4, y: 'center' },
      Text({
        text: column.header,
        color: 'controlForeground',
        textStyle: 'label',
        fontWeight: 600,
        maxLines: 1,
        textWrap: 'none',
        textOverflow: 'ellipsis',
        flexShrink: 1,
        selectable: false
      }),
      Text({
        // The arrow is text, as the checkbox's tick is: a drawn glyph
        // is the Media tier's `Icon`, and this does not wait for it.
        text: direction.pipe(map(value => (value === null ? '' : ARROWS[value]))),
        color: 'controlForeground',
        // A size rather than a role: the arrow is an icon in a 9-wide slot.
        fontSize: 10,
        width: 9,
        flexShrink: 0,
        selectable: false
      })
    )
  );
}

const ARROWS = { ascending: '▲', descending: '▼' } as const;

function sameSort(a: DataTableSort | null, b: DataTableSort | null): boolean {
  if (a === null || b === null) {
    return a === b;
  }
  return a.column === b.column && a.direction === b.direction;
}

const NO_ROWS: readonly never[] = [];
const BUSY_STATES: readonly UiSemanticState[] = ['busy'];
/** The padding above and below a cell's content. */
const CELL_PADDING_Y = 4;

/**
 * What a cell draws while its row is on its way: a bar where the content
 * will be, in a box that makes the row exactly as tall as the table
 * expects one to be, so the rows below do not move when it lands.
 */
function waitingCell(rowHeight: number): UiElement {
  return Row(
    { key: 'waiting', width: percent(100), height: Math.max(0, rowHeight - CELL_PADDING_Y * 2), y: 'center' },
    Box({ width: percent(100), height: 10, borderRadius: 3, backgroundColor: 'placeholder' })
  );
}

/**
 * Calls back after every layout of the table, when its window is where
 * the scroll has put it. Not from the window's own children, which are
 * still on their way to the graph when it emits them: rows that loaded
 * straight away would change the count in the middle of that.
 */
const afterLayout = defineModifier<() => void>({
  name: 'dataTableRows',
  attach(host: UiModifierHost, report) {
    host.onLayout(report);
  }
});

/** Rows a page key moves by; see `LazyList`. */
const PAGE = 10;

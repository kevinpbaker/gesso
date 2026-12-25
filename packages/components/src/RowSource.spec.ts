import { BehaviorSubject } from 'rxjs';
import { describe, expect, it } from 'vitest';

import { Column, Text, fr, type UiNode } from 'gesso-core';
import {
  ShellService,
  createComponent,
  pagesOf,
  rowSource,
  type RowQuery,
  type RowSource,
  type RowSourceOptions
} from 'gesso-framework';
import { renderTest, type Rendered } from 'gesso-testing';

import { DataGrid, type DataGridCell, type DataGridColumn, type DataGridProps } from './DataGrid';
import { DataTable, type DataColumn, type DataTableProps } from './DataTable';

/** The two grids over rows that are loaded by range. What the source itself does is `rowSource.spec.ts`. */
interface Order {
  readonly id: number;
  readonly city: string;
  readonly stock: number | null;
}

const CITIES = ['Regina', 'Lagos', 'Kyoto'];
const orders = (count: number): Order[] =>
  Array.from({ length: count }, (_, id) => ({ id, city: CITIES[id % 3]!, stock: id === 1 ? null : count - id }));

const landed = (): Promise<void> => new Promise(resolve => setTimeout(resolve, 0));

/** A store that answers a request when it is told to, or straight away. */
function store(count: number, options: Partial<RowSourceOptions<Order, string>> = {}) {
  let data = orders(count);
  const page = pagesOf<Order, string>(() => data, { matches: (order, city) => order.city.includes(city) });
  const waiting: (() => void)[] = [];
  const queries: RowQuery<string>[] = [];
  const rows = rowSource<Order, string>({
    load: query =>
      new Promise((resolve, reject) => {
        queries.push(query);
        waiting.push(() => {
          try {
            resolve(page(query));
          } catch (problem) {
            reject(problem as Error);
          }
        });
      }),
    by: order => order.id,
    filter: '',
    pageSize: 50,
    ...options
  });
  const errors: (string | null)[] = [];
  rows.error.subscribe(error => errors.push(error));
  return {
    rows,
    queries,
    become: (next: Order[]) => (data = next),
    async settle(ui: Rendered) {
      while (waiting.length > 0) {
        waiting.shift()!();
        await landed();
        ui.frame();
      }
      ui.frame();
    }
  };
}

const COLUMNS: readonly DataGridColumn[] = [
  { key: 'id', header: 'Id', width: 80, sortable: true },
  { key: 'city', header: 'City', width: 120, editable: true, sortable: true },
  { key: 'stock', header: 'Stock', width: 80, editable: true, format: value => (value === '' ? '-' : `${value} left`) }
];

const press = (ui: Rendered, key: string, modifiers?: { shift?: boolean; ctrl?: boolean; alt?: boolean }): void => {
  ui.fireEvent.press(key, modifiers);
  ui.frame();
};
const names = (ui: Rendered, role: 'gridcell' | 'cell' = 'gridcell'): (string | undefined)[] =>
  ui.getAllByRole(role).map(node => ui.getSemantics(node).label);
const states = (ui: Rendered, node: UiNode) => ui.getSemantics(node).states ?? [];
const headerOf = (ui: Rendered, name: string): UiNode => ui.getByRole('columnheader', { name });

describe('DataGrid, over a source', () => {
  function mount(source: RowSource<Order, string>, props: Partial<DataGridProps> = {}) {
    const moves: DataGridCell[] = [];
    const ui = renderTest(
      Column(
        { width: 400, height: 300 },
        createComponent(DataGrid, {
          label: 'Orders',
          columns: COLUMNS,
          source,
          onActiveCellChange: (cell: DataGridCell) => moves.push(cell),
          width: 360,
          height: 200,
          ...props
        })
      ),
      { width: 400, height: 300 }
    );
    ui.frame();
    const grid = ui.getByRole('grid');
    return { ui, grid, moves };
  }
  const focus = (ui: Rendered, grid: UiNode): void => {
    ui.fireEvent.focus(grid);
    ui.frame();
  };
  /** The first column of the rows mounted. */
  const firsts = (ui: Rendered) => names(ui).filter((_, at) => at % COLUMNS.length === 0);

  it('draws the rows as they load, from the fields the columns name', async () => {
    const { rows, settle } = store(1000);
    const { ui, grid } = mount(rows);
    expect(ui.queryByRole('gridcell')).toBeNull();
    expect(states(ui, grid)).toContain('busy');

    await settle(ui);
    expect(names(ui).slice(0, 6)).toEqual(['0', 'Regina', '1000 left', '1', 'Lagos', '-']);
    expect(ui.getSemantics(grid)).toMatchObject({ rowCount: 1001 });
    expect(states(ui, grid)).not.toContain('busy');
  });

  it('reaches the end of a million rows, saying each cell is loading until it has', async () => {
    const { rows, queries, settle } = store(1_000_000);
    const { ui, grid } = mount(rows);
    await settle(ui);
    focus(ui, grid);
    press(ui, 'End', { ctrl: true });
    ui.frame();

    const waiting = ui.getAllByRole('gridcell', { name: 'Loading' });
    expect(waiting.length).toBeGreaterThan(10);
    expect(states(ui, waiting[0]!)).toContain('busy');
    expect(ui.textOf(waiting[0]!).join('')).toBe('');
    expect(queries.length).toBeLessThan(10);

    await settle(ui);
    expect(ui.queryByRole('gridcell', { name: 'Loading' })).toBeNull();
    expect(firsts(ui).at(-1)).toBe('999999');
    expect(ui.getAllByRole('gridcell').length).toBeLessThan(60);
  });

  it('sorts from a header, up, down and off, and starts each order at its top', async () => {
    const { rows, settle } = store(1000);
    const { ui, grid, moves } = mount(rows);
    await settle(ui);
    focus(ui, grid);
    press(ui, 'PageDown');
    for (let page = 0; page < 20; page++) {
      press(ui, 'PageDown');
    }
    await settle(ui);
    expect(grid.properties.get('scrollY')).toBeGreaterThan(0);

    const id = headerOf(ui, 'Id');
    ui.fireEvent.click(id);
    ui.frame();
    expect(ui.getSemantics(id).description).toBe('sorted ascending');
    ui.fireEvent.click(id);
    ui.frame();
    expect(ui.getSemantics(id).description).toBe('sorted descending');
    expect(ui.textOf(id).join('')).toBe('Id▼');
    await settle(ui);
    expect(firsts(ui)[0]).toBe('999');
    expect(grid.properties.get('scrollY')).toBe(0);
    expect(moves.at(-1)).toEqual({ row: 0, column: 'id' });

    ui.fireEvent.click(id);
    await settle(ui);
    expect(ui.getSemantics(id).description).toBeUndefined();
    expect(firsts(ui)[0]).toBe('0');
    // Stock was not marked sortable.
    ui.fireEvent.click(headerOf(ui, 'Stock'));
    expect(rows.sort.value).toBeNull();
  });

  it('sorts by the active column from the keyboard', async () => {
    const { rows, settle } = store(100);
    const { ui, grid } = mount(rows);
    await settle(ui);
    focus(ui, grid);
    press(ui, 'ArrowRight');
    press(ui, 'ArrowDown', { alt: true, shift: true });
    expect(rows.sort.value).toEqual({ column: 'city', direction: 'descending' });
    await settle(ui);
    expect(names(ui)[1]).toBe('Regina');
    press(ui, 'ArrowUp', { alt: true, shift: true });
    expect(rows.sort.value).toEqual({ column: 'city', direction: 'ascending' });
    press(ui, 'ArrowUp', { alt: true, shift: true });
    expect(rows.sort.value).toBeNull();
    // Stock is not sortable, and the key is left for the application.
    press(ui, 'ArrowRight');
    press(ui, 'ArrowUp', { alt: true, shift: true });
    expect(rows.sort.value).toBeNull();
  });

  it('does not sort when a header edge is dragged or pressed', async () => {
    const { rows, settle } = store(100);
    const { ui } = mount(rows);
    await settle(ui);
    const box = ui.getLayout(headerOf(ui, 'Id'));
    const edge = { x: box.x + box.width - 2, y: box.y + box.height / 2 };
    ui.fireEvent.pointerDown(edge.x, edge.y);
    ui.fireEvent.pointerMove(edge.x + 30, edge.y, { buttons: 1 });
    ui.fireEvent.pointerUp(edge.x + 30, edge.y);
    ui.frame();
    expect(ui.getLayout(headerOf(ui, 'Id')).width).toBe(box.width + 30);
    expect(rows.sort.value).toBeNull();
  });

  it('follows a filter to fewer rows and back', async () => {
    const { rows, settle } = store(1000);
    const { ui, grid } = mount(rows);
    await settle(ui);
    focus(ui, grid);
    press(ui, 'End', { ctrl: true });
    await settle(ui);

    rows.filterBy('Lagos');
    await settle(ui);
    expect(ui.getSemantics(grid)).toMatchObject({ rowCount: 334 });
    expect(firsts(ui).slice(0, 3)).toEqual(['1', '4', '7']);
    expect(grid.properties.get('scrollY')).toBe(0);

    rows.filterBy('Oslo');
    await settle(ui);
    expect(ui.queryByRole('gridcell')).toBeNull();
    rows.filterBy('');
    await settle(ui);
    expect(firsts(ui)[0]).toBe('0');
  });

  it('edits through the source, and puts back what is refused', async () => {
    const { rows, settle } = store(100);
    let refuse = false;
    const saved: Order[] = [];
    const { ui, grid } = mount(rows, {
      onCellChange: (row, column, value) => {
        void rows.edit(row, { [column]: value }, async order => {
          await landed();
          saved.push(order);
          return !refuse;
        });
      }
    });
    await settle(ui);
    focus(ui, grid);
    press(ui, 'ArrowRight');
    press(ui, 'Enter');
    press(ui, 'Escape');
    press(ui, 'L');
    ui.fireEvent.type('ima');
    press(ui, 'Enter');
    expect(names(ui)[1]).toBe('Lima');
    await landed();
    await landed();
    ui.frame();
    expect(saved).toEqual([{ id: 0, city: 'Lima', stock: 100 }]);
    expect(names(ui)[1]).toBe('Lima');

    refuse = true;
    press(ui, 'Delete');
    expect(names(ui)[4]).toBe('');
    await landed();
    await landed();
    ui.frame();
    expect(names(ui)[4]).toBe('Lagos');
    expect(rows.error.value).toBe('The change was not saved.');
  });

  it('holds other rows back while a cell is being edited, so the text lands on its own row', async () => {
    const { rows, settle, become } = store(100);
    const written: [number, string][] = [];
    const { ui, grid } = mount(rows, { onCellChange: row => written.push([row, rows.row(row)!.city]) });
    await settle(ui);
    focus(ui, grid);
    press(ui, 'ArrowRight');
    press(ui, 'x');
    become(orders(100).reverse());
    rows.reload();
    await settle(ui);
    expect(ui.getAllByRole('gridcell')[0]).toBeTruthy();
    expect(firsts(ui)[0]).toBe('0');
    press(ui, 'Enter');
    expect(written).toEqual([[0, 'Regina']]);
    ui.frame();
    expect(firsts(ui)[0]).toBe('99');
  });

  it('will not open an editor on a row that has not loaded', async () => {
    const { rows, settle } = store(1000);
    const { ui, grid } = mount(rows);
    await settle(ui);
    focus(ui, grid);
    press(ui, 'ArrowRight');
    press(ui, 'ArrowDown', { ctrl: true });
    press(ui, 'End', { ctrl: true });
    press(ui, 'x');
    expect(ui.queryByRole('textbox')).toBeNull();
    await settle(ui);
    press(ui, 'x');
    expect(ui.queryByRole('textbox')).not.toBeNull();
  });

  it('loads the rows of a range before it copies them, and refuses more than it will load', async () => {
    const { rows, settle } = store(1_000_000);
    const { ui, grid } = mount(rows);
    const copied: string[] = [];
    ui.runtime.services.get(ShellService).setHandler(request => {
      if (request.type === 'clipboard') {
        copied.push(request.text);
      }
    });
    await settle(ui);
    focus(ui, grid);
    for (let page = 0; page < 60; page++) {
      press(ui, 'PageDown', { shift: true });
    }
    press(ui, 'c', { ctrl: true });
    expect(copied).toEqual([]);
    await settle(ui);
    const lines = copied[0]!.split('\n');
    expect(lines.length).toBeGreaterThan(200);
    expect(lines.map(line => line.split('\t')[0])).toEqual(lines.map((_, row) => String(row)));

    press(ui, 'a', { ctrl: true });
    press(ui, 'c', { ctrl: true });
    await settle(ui);
    expect(copied.length).toBe(1);
    expect(rows.error.value).toBe('1,000,000 rows are selected, and some are not loaded. Select 10,000 or fewer.');
  });

  it('asks getValue for a column worked out from a loaded row', async () => {
    const { rows, settle } = store(1000);
    const { ui, grid } = mount(rows, {
      getValue: (row, column) => (column === 'id' ? `#${rows.row(row)!.id}` : rows.row(row)!.city)
    });
    await settle(ui);
    expect(firsts(ui)[0]).toBe('#0');
    focus(ui, grid);
    press(ui, 'End', { ctrl: true });
    await settle(ui);
    expect(firsts(ui).at(-1)).toBe('#999');
  });

  it('keeps frozen rows loaded, and says which rows are mounted', async () => {
    const { rows, settle } = store(100_000, { keep: 100 });
    const seen: [number, number][] = [];
    const { ui, grid } = mount(rows, { frozenRows: 2, onRowsInView: (first, last) => seen.push([first, last]) });
    await settle(ui);
    focus(ui, grid);
    press(ui, 'End', { ctrl: true });
    await settle(ui);
    expect(firsts(ui).slice(0, 2)).toEqual(['0', '1']);
    expect(seen[0]![0]).toBe(2);
    expect(seen.at(-1)![1]).toBe(99_999);
  });

  it('stops loading when it goes', async () => {
    let signal: AbortSignal | undefined;
    const rows = rowSource<Order>({
      load: (_query, given) => ((signal = given), new Promise(() => {})),
      by: order => order.id
    });
    const { ui } = mount(rows as unknown as RowSource<Order, string>);
    expect(signal!.aborted).toBe(false);
    ui.unmount();
    expect(signal!.aborted).toBe(true);
  });

  it('draws rows in memory on the first frame', () => {
    const rows = rowSource<Order>({ load: pagesOf(orders(100)), by: order => order.id });
    const { ui } = mount(rows as unknown as RowSource<Order, string>);
    expect(names(ui).slice(0, 2)).toEqual(['0', 'Regina']);
    ui.fireEvent.click(headerOf(ui, 'City'));
    ui.frame();
    expect(names(ui)[1]).toBe('Kyoto');
  });

  it('sorts data the application holds, through sort and onSortChange', () => {
    const asked: unknown[] = [];
    const ui = renderTest(
      createComponent(DataGrid, {
        columns: COLUMNS,
        rowCount: 3,
        getValue: (row: number, column: string) => `${column}${row}`,
        sort: { column: 'city', direction: 'ascending' },
        onSortChange: (sort: unknown) => asked.push(sort),
        width: 360,
        height: 200
      }),
      { width: 400, height: 300 }
    );
    ui.frame();
    expect(ui.getSemantics(headerOf(ui, 'City')).description).toBe('sorted ascending');
    ui.fireEvent.click(headerOf(ui, 'City'));
    ui.fireEvent.click(headerOf(ui, 'Id'));
    expect(asked).toEqual([
      { column: 'city', direction: 'descending' },
      { column: 'id', direction: 'ascending' }
    ]);
  });

  it('says what is missing when it is given no rows, or formulas over a source', () => {
    const build = (props: Partial<DataGridProps>) => () =>
      renderTest(createComponent(DataGrid, { columns: COLUMNS, ...props }), { width: 400, height: 300 });
    expect(build({})).toThrow(/Pass a 'source', or 'rowCount' and 'getValue'/);
    expect(build({ source: store(1).rows, formulas: true })).toThrow(/both 'source' and 'formulas'/);
  });
});

describe('DataTable, over a source', () => {
  const TABLE: readonly DataColumn<Order>[] = [
    { key: 'id', header: 'Id', width: 80, sortable: true, cell: order => Text({ text: `#${order.id}` }) },
    { key: 'city', header: 'City', width: fr(1), cell: order => Text({ text: order.city }) }
  ];
  function mount(source: RowSource<Order, string>, props: Partial<DataTableProps<Order>> = {}) {
    const chosen: number[] = [];
    const ui = renderTest(
      createComponent(DataTable<Order>, {
        label: 'Orders',
        columns: TABLE,
        source,
        onSelect: (index: number) => chosen.push(index),
        width: 360,
        height: 200,
        rowHeight: 28,
        ...props
      }),
      { width: 400, height: 300 }
    );
    ui.frame();
    return { ui, chosen, grid: ui.getByRole('grid') };
  }
  const body = (ui: Rendered): UiNode[] => ui.getAllByRole('row').slice(1);
  const texts = (ui: Rendered): string[] => body(ui).map(row => ui.textOf(row).join(' '));
  const chosenRows = (ui: Rendered): string[] =>
    body(ui)
      .filter(row => states(ui, row).includes('selected'))
      .map(row => ui.textOf(row).join(' '));

  it('draws the rows as they load, and a placeholder of the same height until then', async () => {
    const { rows, settle } = store(1_000_000);
    const { ui, grid } = mount(rows);
    await settle(ui);
    expect(texts(ui).slice(0, 2)).toEqual(['#0 Regina', '#1 Lagos']);
    expect(ui.getSemantics(body(ui)[0]!)).toMatchObject({ setSize: 1_000_000, posInSet: 1 });

    ui.fireEvent.focus(grid);
    press(ui, 'End');
    ui.frame();
    const waiting = body(ui).at(-1)!;
    expect(states(ui, waiting)).toEqual(['busy']);
    expect(ui.getLayout(waiting).height).toBe(28);
    await settle(ui);
    expect(texts(ui).at(-1)).toBe('#999999 Regina');
    expect(chosenRows(ui)).toEqual(['#999999 Regina']);
    expect(body(ui).length).toBeLessThan(30);
  });

  it('does not move the rows on screen as others load around them', async () => {
    const { rows, settle } = store(10_000);
    // Taller than the table was told, so what was measured matters.
    const tall: readonly DataColumn<Order>[] = [
      { key: 'id', header: 'Id', width: 80, cell: order => Text({ text: `#${order.id}`, height: 40 }) }
    ];
    const { ui, grid } = mount(rows, { columns: tall });
    await settle(ui);
    const box = ui.getLayout(grid);
    const wheel = (deltaY: number): void => {
      ui.fireEvent.wheel({ x: box.x + 20, y: box.y + 100, deltaY });
      ui.frame();
      ui.frame();
    };
    for (let turn = 0; turn < 40; turn++) {
      wheel(100);
      await settle(ui);
    }
    const before = [texts(ui)[4], ui.getVisibleBox(body(ui)[4]!).y];
    void rows.edit(rows.rowCount.value - 9_999, { city: 'Lima' }, async () => true);
    ui.frame();
    ui.frame();
    expect([texts(ui)[4], ui.getVisibleBox(body(ui)[4]!).y]).toEqual(before);
  });

  it('sorts from a header and goes back to the top', async () => {
    const { rows, settle } = store(1000);
    const { ui, grid } = mount(rows);
    await settle(ui);
    ui.fireEvent.focus(grid);
    press(ui, 'End');
    await settle(ui);
    ui.fireEvent.click(headerOf(ui, 'Id'));
    ui.fireEvent.click(headerOf(ui, 'Id'));
    await settle(ui);
    expect(ui.getSemantics(headerOf(ui, 'Id')).description).toBe('sorted descending');
    expect(texts(ui)[0]).toBe('#999 Regina');
    expect(grid.properties.get('scrollY')).toBe(0);
    ui.fireEvent.click(headerOf(ui, 'City'));
    expect(rows.sort.value?.column).toBe('id');
  });

  it('keeps the same row chosen when a reload has moved it, and lets go of one that is gone', async () => {
    const { rows, settle, become } = store(100);
    const { ui, chosen } = mount(rows);
    await settle(ui);
    ui.fireEvent.click(body(ui)[2]!);
    ui.frame();
    expect(chosenRows(ui)).toEqual(['#2 Kyoto']);

    become([{ id: 500, city: 'Lima', stock: 1 }, ...orders(100)]);
    rows.reload();
    await settle(ui);
    expect(chosenRows(ui)).toEqual(['#2 Kyoto']);
    expect(chosen).toEqual([2, 3]);

    rows.filterBy('Lagos');
    await settle(ui);
    expect(chosenRows(ui)).toEqual([]);
    expect(chosen).toEqual([2, 3, -1]);
  });

  it('does not mistake one row for another when the application chooses one that has not loaded', async () => {
    const { rows, settle } = store(1000);
    const selected = new BehaviorSubject(2);
    const { ui } = mount(rows, {
      selectedRow: selected as unknown as number,
      onSelect: (index: number) => selected.next(index)
    });
    await settle(ui);
    selected.next(900);
    ui.frame();
    rows.reload();
    await settle(ui);
    expect(selected.value).toBe(-1);
  });

  it('redraws an edited row where it is', async () => {
    const { rows, settle } = store(100);
    const { ui } = mount(rows);
    await settle(ui);
    void rows.edit(1, { city: 'Lima' }, async () => true);
    ui.frame();
    expect(texts(ui)[1]).toBe('#1 Lima');
  });
});

import { describe, expect, it } from 'vitest';

import { Column, Text, auto, fr, type UiNode } from 'gesso-core';
import { ShellService, createComponent, pagesOf, rowSource, type RowQuery, type RowSource } from 'gesso-framework';
import { renderTest, type Rendered } from 'gesso-testing';

import { DataGrid, type DataGridCell, type DataGridColumn, type DataGridProps, type DataGridRange } from './DataGrid';
import { DataTable, type DataColumn, type DataTableProps } from './DataTable';

/** The two grids over rows in groups. Where a source puts them is `rowSource.spec.ts`. */
interface Pot {
  readonly id: number;
  readonly glaze: string | null;
  readonly stock: number;
}

const GLAZES = ['Ash', 'Celadon', 'Tenmoku'];
const pots = (count: number): Pot[] =>
  Array.from({ length: count }, (_, id) => ({ id, glaze: GLAZES[id % 3]!, stock: 100 + id }));

const landed = (): Promise<void> => new Promise(resolve => setTimeout(resolve, 0));
const press = (ui: Rendered, key: string, modifiers?: { shift?: boolean; ctrl?: boolean; alt?: boolean }): void => {
  ui.fireEvent.press(key, modifiers);
  ui.frame();
};
const states = (ui: Rendered, node: UiNode) => ui.getSemantics(node).states ?? [];

/** Pots in memory, which are there on the frame that asks for them. */
function shelf(count: number, options: { groupsOpen?: boolean; group?: string | null } = {}) {
  let data = pots(count);
  const rows = rowSource<Pot>({ load: pagesOf(() => data), by: pot => pot.id, group: 'glaze', ...options });
  return { rows, become: (next: Pot[]) => ((data = next), rows.reload()) };
}

const COLUMNS: readonly DataGridColumn[] = [
  { key: 'id', header: 'Id', width: 80, sortable: true },
  { key: 'glaze', header: 'Glaze', width: 120, editable: true, format: value => value.toUpperCase() },
  { key: 'stock', header: 'Stock', width: 80, editable: true }
];

describe('DataGrid, rows in groups', () => {
  function mount(rows: RowSource<Pot>, props: Partial<DataGridProps> = {}, textDirection: 'ltr' | 'rtl' = 'ltr') {
    const moves: DataGridCell[] = [];
    const ranges: DataGridRange[] = [];
    const copied: string[] = [];
    const ui = renderTest(
      Column(
        { width: 400, height: 300, textDirection },
        createComponent(DataGrid, {
          label: 'Pots',
          columns: COLUMNS,
          source: rows,
          onActiveCellChange: (cell: DataGridCell) => moves.push(cell),
          onSelectionChange: (range: DataGridRange) => ranges.push(range),
          width: 360,
          height: 220,
          ...props
        })
      ),
      { width: 400, height: 300 }
    );
    ui.runtime.services.get(ShellService).setHandler(request => {
      if (request.type === 'clipboard') {
        copied.push(request.text);
      }
    });
    ui.frame();
    const grid = ui.getByRole('grid');
    ui.fireEvent.focus(grid);
    ui.frame();
    return { ui, grid, moves, ranges, copied };
  }
  /** What each mounted row says: a heading its name, a row its cells. */
  const lines = (ui: Rendered): string[] => {
    const rows = new Map<number, string[]>();
    for (const cell of ui.getAllByRole('gridcell')) {
      let row = cell.parent!;
      while (row.properties.get('role') !== 'row') {
        row = row.parent!;
      }
      const place = ui.getSemantics(row).rowIndex!;
      rows.set(place, [...(rows.get(place) ?? []), ui.getSemantics(cell).label ?? '']);
    }
    return [...rows].sort(([a], [b]) => a - b).map(([, cells]) => cells.join(' '));
  };
  const heading = (ui: Rendered, name: RegExp): UiNode => ui.getByRole('gridcell', { name });
  /** What a screen reader is told the keyboard is on. */
  const at = (ui: Rendered, grid: UiNode): string | undefined => {
    const node = grid.properties.get('activeDescendant') as UiNode | null;
    return node === null ? undefined : ui.getSemantics(node).label;
  };

  it('draws a heading over each group, with its name through the column and how many rows it has', () => {
    const { ui, grid } = mount(shelf(6).rows);
    expect(lines(ui)).toEqual([
      'ASH, 2 rows',
      '0 ASH 100',
      '3 ASH 103',
      'CELADON, 2 rows',
      '1 CELADON 101',
      '4 CELADON 104',
      'TENMOKU, 2 rows',
      '2 TENMOKU 102',
      '5 TENMOKU 105'
    ]);
    expect(ui.textOf(heading(ui, /ASH,/)).join(' ')).toBe('ASH 2');
    expect(states(ui, heading(ui, /CELADON,/))).toEqual(['expanded']);
    expect(ui.getSemantics(grid)).toMatchObject({ rowCount: 10 });
    expect(ui.getSemantics(heading(ui, /CELADON,/).parent!)).toMatchObject({ role: 'row', rowIndex: 5 });
  });

  it('closes and opens a group from a click on its heading', () => {
    const { ui, grid } = mount(shelf(6).rows);
    ui.fireEvent.click(heading(ui, /CELADON,/));
    ui.frame();
    expect(lines(ui).slice(3)).toEqual(['CELADON, 2 rows', 'TENMOKU, 2 rows', '2 TENMOKU 102', '5 TENMOKU 105']);
    expect(states(ui, heading(ui, /CELADON,/))).toEqual(['collapsed', 'selected']);
    expect(at(ui, grid)).toBe('CELADON, 2 rows');
    expect(ui.getSemantics(grid)).toMatchObject({ rowCount: 8 });

    ui.fireEvent.click(heading(ui, /CELADON,/));
    ui.frame();
    expect(lines(ui)[4]).toBe('1 CELADON 101');
  });

  it('is worked from the keyboard: along the headings and rows, and the arrows open and close', () => {
    const { ui, grid } = mount(shelf(6).rows);
    press(ui, 'ArrowDown');
    press(ui, 'ArrowRight');
    expect(at(ui, grid)).toBe('ASH');
    press(ui, 'ArrowDown');
    press(ui, 'ArrowDown');
    expect(at(ui, grid)).toBe('CELADON, 2 rows');
    press(ui, 'ArrowLeft');
    expect(lines(ui)[4]).toBe('TENMOKU, 2 rows');
    // Closed already, and nothing moves.
    press(ui, 'ArrowLeft');
    expect(at(ui, grid)).toBe('CELADON, 2 rows');
    press(ui, 'ArrowRight');
    expect(lines(ui)[4]).toBe('1 CELADON 101');
    press(ui, 'Enter');
    expect(lines(ui)[4]).toBe('TENMOKU, 2 rows');
    press(ui, ' ');
    expect(lines(ui)[4]).toBe('1 CELADON 101');
    // On down in the column it came from.
    press(ui, 'ArrowDown');
    expect(at(ui, grid)).toBe('CELADON');
    press(ui, 'End', { ctrl: true });
    expect(at(ui, grid)).toBe('105');
  });

  it('turns the arrows around under right to left', () => {
    const { ui } = mount(shelf(6).rows, {}, 'rtl');
    press(ui, 'ArrowRight');
    expect(lines(ui)[1]).toBe('CELADON, 2 rows');
    press(ui, 'ArrowLeft');
    expect(lines(ui)[1]).toBe('0 ASH 100');
  });

  it('keeps the active cell on its row when groups above it close, and takes it to the heading when its own does', () => {
    const { rows } = shelf(6);
    const { ui, grid, moves, ranges } = mount(rows);
    // The last pot of Celadon, and a range on from it.
    ui.fireEvent.click(ui.getByRole('gridcell', { name: '104' }));
    press(ui, 'ArrowDown', { shift: true });
    press(ui, 'ArrowDown', { shift: true });
    expect(ranges.at(-1)).toEqual({ from: { row: 5, column: 'stock' }, to: { row: 7, column: 'stock' } });
    rows.setOpen('Ash', false);
    ui.frame();
    expect(at(ui, grid)).toBe('104');
    expect(moves.at(-1)).toEqual({ row: 3, column: 'stock' });
    expect(ranges.at(-1)).toEqual({ from: { row: 3, column: 'stock' }, to: { row: 5, column: 'stock' } });

    rows.setOpen('Celadon', false);
    ui.frame();
    expect(at(ui, grid)).toBe('CELADON, 2 rows');
    press(ui, 'Escape');
    press(ui, 'ArrowDown');
    expect(at(ui, grid)).toBe('TENMOKU, 2 rows');
  });

  it('edits the row under the headings, and will not edit a heading', async () => {
    const { rows } = shelf(6);
    const saved: Pot[] = [];
    const { ui } = mount(rows, {
      onCellChange: (row, column, value) =>
        void rows.edit(row, { [column]: value }, async pot => void saved.push(pot as Pot))
    });
    rows.setOpen('Ash', false);
    ui.frame();
    press(ui, 'x');
    press(ui, 'Delete');
    expect(ui.queryByRole('textbox')).toBeNull();
    expect(saved).toEqual([]);

    ui.fireEvent.click(ui.getByRole('gridcell', { name: '101' }));
    press(ui, '7');
    // Closing a group from elsewhere waits for the editor.
    rows.setOpen('Ash', true);
    ui.frame();
    expect(lines(ui)[1]).toBe('CELADON, 2 rows');
    press(ui, 'Enter');
    await landed();
    ui.frame();
    expect(saved).toMatchObject([{ id: 1, stock: '7' }]);
    expect(lines(ui)[4]).toBe('1 CELADON 7');
  });

  it('copies rows without their headings, and pastes over them', () => {
    const { rows } = shelf(6);
    const written: [number, string][] = [];
    const { ui, ranges, copied } = mount(rows, {
      onCellChange: (row, _column, value) => written.push([rows.row(row)!.id, value])
    });
    ui.fireEvent.click(ui.getByRole('gridcell', { name: '103' }));
    press(ui, 'ArrowDown', { shift: true });
    press(ui, 'ArrowDown', { shift: true });
    press(ui, 'c', { ctrl: true });
    expect(copied).toEqual(['103\n101']);

    ui.fireEvent.click(ui.getByRole('gridcell', { name: '103' }));
    ui.fireEvent.paste('1\n2\n3');
    expect(written).toEqual([
      [3, '1'],
      [1, '2'],
      [4, '3']
    ]);
    expect(ranges.at(-1)).toEqual({ from: { row: 2, column: 'stock' }, to: { row: 5, column: 'stock' } });

    // A heading alone is copied as its name, and nothing is pasted onto one.
    ui.fireEvent.click(heading(ui, /TENMOKU,/));
    ui.frame();
    press(ui, 'c', { ctrl: true });
    expect(copied.at(-1)).toBe('TENMOKU');
    ui.fireEvent.paste('9');
    expect(written).toHaveLength(3);
    // Past the last row there is, the rest of the block is left out.
    rows.setAllOpen(true);
    ui.frame();
    ui.fireEvent.click(ui.getByRole('gridcell', { name: '104' }));
    rows.setOpen('Tenmoku', false);
    ui.frame();
    ui.fireEvent.paste('5\n6');
    expect(written.slice(3)).toEqual([[4, '5']]);
    expect(ranges.at(-1)?.to.row ?? 5).toBeLessThan(6);
  });

  it('stays in view as the columns scroll, and is as wide as the grid', () => {
    const wide = [...COLUMNS, ...['a', 'b', 'c', 'd'].map(key => ({ key, header: key, width: 200 }))];
    const { ui, grid } = mount(shelf(6).rows, { columns: wide });
    const before = ui.getVisibleBox(heading(ui, /ASH,/));
    expect(before.width).toBe(ui.getLayout(grid).width);
    press(ui, 'ArrowDown');
    press(ui, 'End');
    ui.frame();
    expect(grid.properties.get('scrollX')).toBeGreaterThan(300);
    expect(ui.getVisibleBox(heading(ui, /ASH,/)).x).toBe(before.x);
    // Going to a heading moves nothing sideways, in either column.
    const along = grid.properties.get('scrollX');
    ui.fireEvent.click(heading(ui, /CELADON,/));
    ui.frame();
    expect(grid.properties.get('scrollX')).toBe(along);
  });

  it('draws headings past frozen columns and among frozen rows, with row headers', () => {
    const { rows } = shelf(300);
    const { ui, grid } = mount(rows, { frozenColumns: 1, frozenRows: 2, rowHeader: row => `#${rows.row(row)!.id}` });
    expect(lines(ui).slice(0, 2)).toEqual(['ASH, 100 rows', '0 ASH 100']);
    expect(ui.getSemantics(ui.getAllByRole('rowheader')[0]!).label ?? '').toBe('');
    const box = ui.getVisibleBox(heading(ui, /ASH,/));
    expect(box.x - ui.getVisibleBox(grid).x).toBe(48);
    ui.fireEvent.click(heading(ui, /ASH,/));
    ui.frame();
    expect(lines(ui).slice(0, 3)).toEqual(['ASH, 100 rows', 'CELADON, 100 rows', '1 CELADON 101']);
    ui.fireEvent.click(heading(ui, /ASH,/));
    ui.frame();
    expect(lines(ui).slice(0, 3)).toEqual(['ASH, 100 rows', '0 ASH 100', '3 ASH 103']);
  });

  it('says what a group without a value is, and what it is told to say', () => {
    const { rows, become } = shelf(3);
    const { ui } = mount(rows);
    become([{ id: 9, glaze: null, stock: 1 }]);
    ui.frame();
    expect(lines(ui)).toEqual(['No value, 1 row', '9  1']);
    const told = mount(shelf(3).rows, { groupLabel: ({ value, count }) => `Glazed in ${String(value)} (${count})` });
    expect(lines(told.ui)[0]).toBe('Glazed in Ash (1), 1 row');
  });

  it('groups, regroups and lets go of the groups, starting each at the top', () => {
    const { rows } = shelf(300, { group: null });
    const { ui, grid } = mount(rows);
    press(ui, 'End', { ctrl: true });
    rows.groupBy('glaze');
    ui.frame();
    expect(grid.properties.get('scrollY')).toBe(0);
    expect(lines(ui).slice(0, 2)).toEqual(['ASH, 100 rows', '0 ASH 100']);
    rows.setAllOpen(false);
    ui.frame();
    expect(lines(ui)).toEqual(['ASH, 100 rows', 'CELADON, 100 rows', 'TENMOKU, 100 rows']);
    ui.fireEvent.click(ui.getByRole('columnheader', { name: 'Id' }));
    ui.fireEvent.click(ui.getByRole('columnheader', { name: 'Id' }));
    rows.setOpen('Ash', true);
    ui.frame();
    expect(lines(ui).slice(0, 2)).toEqual(['ASH, 100 rows', '297 ASH 397']);
    rows.groupBy(null);
    ui.frame();
    expect(lines(ui)[0]).toBe('299 TENMOKU 399');
  });

  it('follows a reload that puts other rows and headings in the places in view', () => {
    const { rows, become } = shelf(6);
    const { ui } = mount(rows);
    // As many rows as before, and a pot that has gone from Ash to Tenmoku.
    become(pots(6).map(pot => (pot.id === 0 ? { ...pot, glaze: 'Tenmoku' } : pot)));
    ui.frame();
    expect(lines(ui)).toEqual([
      'ASH, 1 row',
      '3 ASH 103',
      'CELADON, 2 rows',
      '1 CELADON 101',
      '4 CELADON 104',
      'TENMOKU, 3 rows',
      '0 TENMOKU 100',
      '2 TENMOKU 102',
      '5 TENMOKU 105'
    ]);
  });

  it('loads a group of a million rows when it is opened, and only what is in view of it', async () => {
    const waiting: (() => void)[] = [];
    const queries: RowQuery[] = [];
    const rows = rowSource<Pot>({
      load: query =>
        new Promise(resolve => {
          queries.push(query);
          waiting.push(() =>
            resolve({
              rows: Array.from({ length: Math.min(query.limit, 3_000_000 - query.start) }, (_, index) => {
                const row = query.start + index;
                return { id: row, glaze: GLAZES[Math.floor(row / 1_000_000)]!, stock: row % 60 };
              }),
              total: 3_000_000,
              groups: GLAZES.map(value => ({ value, count: 1_000_000 }))
            })
          );
        }),
      by: pot => pot.id,
      group: 'glaze',
      groupsOpen: false
    });
    const { ui, grid } = mount(rows);
    const settle = async (): Promise<void> => {
      while (waiting.length > 0) {
        waiting.shift()!();
        await landed();
        ui.frame();
      }
      ui.frame();
    };
    await settle();
    expect(queries).toHaveLength(1);
    expect(lines(ui)).toHaveLength(3);

    press(ui, 'End', { ctrl: true });
    press(ui, 'ArrowRight');
    ui.frame();
    // The heading is there from the start, and what is under it is loading.
    expect(at(ui, grid)).toBe('TENMOKU, 1,000,000 rows');
    expect(ui.getAllByRole('gridcell', { name: 'Loading' }).length).toBeGreaterThan(5);
    await settle();
    expect(lines(ui)[3]).toBe('2000000 TENMOKU 20');
    press(ui, 'End', { ctrl: true });
    await settle();
    expect(lines(ui).at(-1)).toBe('2999999 TENMOKU 59');
    expect(ui.getSemantics(grid)).toMatchObject({ rowCount: 1_000_004 });
    expect(queries.length).toBeLessThan(8);
    expect(queries.every(({ start }) => start === 0 || start >= 2_000_000)).toBe(true);
  });
});

describe('DataTable, rows in groups', () => {
  const TABLE: readonly DataColumn<Pot>[] = [
    { key: 'id', header: 'Id', width: 80, sortable: true, cell: pot => Text({ text: `#${pot.id}` }) },
    { key: 'glaze', header: 'Glaze', width: fr(1), cell: pot => Text({ text: pot.glaze ?? '' }) }
  ];
  function mount(rows: RowSource<Pot>, props: Partial<DataTableProps<Pot>> = {}) {
    const chosen: number[] = [];
    const activated: number[] = [];
    const ui = renderTest(
      createComponent(DataTable<Pot>, {
        label: 'Pots',
        columns: TABLE,
        source: rows,
        onSelect: (index: number) => chosen.push(index),
        onActivate: (index: number) => activated.push(index),
        width: 360,
        height: 260,
        rowHeight: 28,
        ...props
      }),
      { width: 400, height: 300 }
    );
    ui.frame();
    const grid = ui.getByRole('grid');
    ui.fireEvent.focus(grid);
    ui.frame();
    return { ui, grid, chosen, activated };
  }
  const body = (ui: Rendered): UiNode[] => ui.getAllByRole('row').slice(1);
  const texts = (ui: Rendered): string[] => body(ui).map(row => ui.textOf(row).join(' '));
  const chosenRows = (ui: Rendered): string[] =>
    body(ui)
      .filter(row => states(ui, row).includes('selected'))
      .map(row => ui.textOf(row).join(' '));

  it('draws the headings among the rows, as tall as a row and without making a column wider', () => {
    const { rows } = shelf(6);
    const { ui } = mount(rows, {
      columns: [{ ...TABLE[0]!, width: auto }, TABLE[1]!],
      groupLabel: ({ value }) => `${String(value)}, which is a long name for a glaze and longer than its columns are`
    });
    const width = (): number => ui.getLayout(ui.getByRole('columnheader', { name: 'Id' })).width;
    expect(width()).toBeLessThan(120);
    expect(body(ui)).toHaveLength(9);
    expect(ui.getLayout(body(ui)[0]!).height).toBe(28);
    const cell = ui.getByRole('gridcell', { name: /^Celadon/ });
    expect(states(ui, cell)).toEqual(['expanded']);
    expect(ui.getLayout(cell).width).toBe(ui.getLayout(body(ui)[0]!).width);
    expect(ui.getSemantics(body(ui)[3]!)).toMatchObject({ posInSet: 4, setSize: 9 });
  });

  it('opens and closes from a click and from the keyboard, and activates only rows', () => {
    const { ui, chosen, activated } = mount(shelf(6).rows);
    ui.fireEvent.click(body(ui)[3]!);
    ui.frame();
    expect(texts(ui)).toEqual(['Ash 2', '#0 Ash', '#3 Ash', 'Celadon 2', 'Tenmoku 2', '#2 Tenmoku', '#5 Tenmoku']);
    expect(chosenRows(ui)).toEqual(['Celadon 2']);
    press(ui, 'ArrowRight');
    expect(texts(ui)[4]).toBe('#1 Celadon');
    press(ui, 'ArrowLeft');
    expect(texts(ui)[4]).toBe('Tenmoku 2');
    press(ui, 'Enter');
    press(ui, 'ArrowDown');
    expect(chosenRows(ui)).toEqual(['#1 Celadon']);
    // Not a heading: nothing for the arrows to close.
    press(ui, 'ArrowLeft');
    expect(texts(ui)[4]).toBe('#1 Celadon');
    expect(activated).toEqual([]);
    press(ui, 'Enter');
    expect(activated).toEqual([4]);
    expect(chosen).toEqual([3, 4]);
  });

  it('keeps the same row chosen as groups open and close, and a reload moves them', () => {
    const { rows, become } = shelf(6);
    const { ui, chosen } = mount(rows);
    ui.fireEvent.click(body(ui)[5]!);
    ui.frame();
    expect(chosenRows(ui)).toEqual(['#4 Celadon']);
    rows.setOpen('Ash', false);
    ui.frame();
    expect(chosenRows(ui)).toEqual(['#4 Celadon']);
    rows.setOpen('Celadon', false);
    ui.frame();
    expect(chosenRows(ui)).toEqual(['Celadon 2']);
    become([{ id: 50, glaze: 'Amber', stock: 1 }, ...pots(6)]);
    ui.frame();
    expect(texts(ui).slice(0, 2)).toEqual(['Amber 1', '#50 Amber']);
    expect(chosenRows(ui)).toEqual(['Celadon 2']);
    expect(chosen).toEqual([5, 3, 1, 3]);
  });

  it('follows a reload that puts a heading where a row was, with as many rows as before', () => {
    const { rows, become } = shelf(6);
    const { ui } = mount(rows);
    become(pots(6).map(pot => (pot.id === 0 ? { ...pot, glaze: 'Tenmoku' } : pot)));
    ui.frame();
    expect(texts(ui)).toEqual([
      'Ash 1',
      '#3 Ash',
      'Celadon 2',
      '#1 Celadon',
      '#4 Celadon',
      'Tenmoku 3',
      '#0 Tenmoku',
      '#2 Tenmoku',
      '#5 Tenmoku'
    ]);
  });

  it('does not move the heading that was clicked, below rows taller than the table was told', () => {
    const tall: readonly DataColumn<Pot>[] = [
      { key: 'id', header: 'Id', width: 80, cell: pot => Text({ text: `#${pot.id}`, height: 40 }) }
    ];
    const { ui, grid } = mount(shelf(300).rows, { columns: tall });
    const find = (): UiNode | null => ui.queryByRole('gridcell', { name: /^Celadon/ });
    // By the keyboard: a wheel's steps are smoothed over the frames after
    // them, by the real time between them, and would still be moving it.
    for (let turn = 0; turn < 10; turn++) {
      press(ui, 'PageDown');
      ui.frame();
    }
    for (let turn = 0; turn < 6; turn++) {
      press(ui, 'ArrowDown');
      ui.frame();
    }
    const before = ui.getVisibleBox(find()!).y;
    expect(before).toBeGreaterThan(ui.getLayout(grid).y + 30);
    for (let turn = 0; turn < 2; turn++) {
      ui.fireEvent.click(find()!.parent!);
      ui.frame();
      ui.frame();
      expect(ui.getVisibleBox(find()!).y).toBeCloseTo(before, 1);
    }
  });
});

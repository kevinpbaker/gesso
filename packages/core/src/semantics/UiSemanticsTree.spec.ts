import { describe, expect, it } from 'vitest';

import { UiGraph } from '../graph/UiGraph';
import type { UiNode } from '../graph/UiNode';
import { UiNodeType } from '../graph/UiNodeType';
import { validateRole } from '../properties/UiSemantics';
import { buildSemanticsTree, type UiSemanticsRecord } from './UiSemanticsTree';

class Tree {
  readonly graph = new UiGraph();
  readonly root: UiNode;
  private ids = 0;

  constructor() {
    this.root = this.node(UiNodeType.Column);
  }

  node(type: UiNodeType, props: Record<string, unknown> = {}): UiNode {
    const node = this.graph.createNode(`n${this.ids++}`, type);
    for (const [key, value] of Object.entries(props)) {
      node.setProperty(key, value);
    }
    return node;
  }

  add(parent: UiNode, ...children: UiNode[]): void {
    for (const child of children) {
      this.graph.appendChild(parent, child);
    }
  }

  build(): UiSemanticsRecord[] {
    return [...buildSemanticsTree(this.root).values()];
  }
}

describe('buildSemanticsTree', () => {
  it('gives a Button a role and names it from the text it contains', () => {
    const t = new Tree();
    const button = t.node(UiNodeType.Button);
    const label = t.node(UiNodeType.Text, { text: 'Save' });
    t.add(button, label);
    t.add(t.root, button);

    const records = t.build();

    expect(records).toEqual([{ id: button.id, parent: null, index: 0, role: 'button', label: 'Save' }]);
  });

  it('writes the fields that have a value, in one order, and no others', () => {
    const t = new Tree();
    const option = t.node(UiNodeType.Box, { role: 'option', label: 'One' });
    // Given back to front, and some with nothing to say.
    const given = {
      lang: 'fr',
      orientation: 'vertical',
      autocomplete: 'list',
      controls: option,
      activeDescendant: option,
      columnCount: 0,
      rowCount: -1,
      columnIndex: 2,
      rowIndex: 3,
      level: 1,
      setSize: 9,
      posInSet: 4,
      valueText: '',
      valueMax: 10,
      valueMin: 0,
      valueNow: 5,
      disabled: true,
      states: ['selected', 'busy'],
      live: 'polite',
      description: '',
      label: '',
      role: 'group'
    };
    const full = t.node(UiNodeType.Box, given);
    const bare = t.node(UiNodeType.Box, {
      role: 'group',
      states: [],
      disabled: false,
      description: undefined,
      controls: null,
      activeDescendant: null,
      lang: ''
    });
    t.add(t.root, full, bare);

    const [first, second] = t.build();
    expect(Object.entries(first!)).toEqual([
      ['id', full.id],
      ['parent', null],
      ['index', 0],
      ...Object.entries({
        ...given,
        states: ['busy', 'selected'],
        controls: option.id,
        activeDescendant: option.id
      }).reverse()
    ]);
    expect(Object.entries(second!)).toEqual([
      ['id', bare.id],
      ['parent', null],
      ['index', 1],
      ['role', 'group']
    ]);
  });

  it('warns once of a focusable node inside a button, which ARIA hides', () => {
    const t = new Tree();
    const outer = t.node(UiNodeType.Row, { role: 'button', label: 'SRC folder', focusable: true });
    const inner = t.node(UiNodeType.Box, { role: 'button', label: 'Refresh', focusable: true });
    t.add(outer, inner);
    t.add(t.root, outer);
    const warnings: string[] = [];
    const warn = console.warn;
    console.warn = (message: string) => warnings.push(message);
    try {
      expect(t.build().map(record => record.label)).toEqual(['SRC folder']);
      t.build();
    } finally {
      console.warn = warn;
    }
    expect(warnings).toEqual([
      expect.stringContaining("A focusable node ('Refresh') is inside a button ('SRC folder')")
    ]);
  });

  it('carries a live region setting so changing text can be announced', () => {
    const t = new Tree();
    const status = t.node(UiNodeType.Row, { role: 'status', label: 'Passcode, 1 of 6 digits entered', live: 'polite' });
    t.add(t.root, status);
    expect(t.build()).toEqual([
      {
        id: status.id,
        parent: null,
        index: 0,
        role: 'status',
        label: 'Passcode, 1 of 6 digits entered',
        live: 'polite'
      }
    ]);
  });

  it('leaves out what a textInput surface draws, which the editing proxy carries as its value', () => {
    const t = new Tree();
    const surface = t.node(UiNodeType.Box, {
      role: 'textbox',
      label: 'Editor',
      focusable: true,
      textInput: () => ({ text: '', selectionStart: 0, selectionEnd: 0, caret: { x: 0, y: 0, width: 1, height: 1 } })
    });
    const row = t.node(UiNodeType.Row);
    t.add(row, t.node(UiNodeType.Text, { text: 'const a = 1;' }), t.node(UiNodeType.Text, { text: '12' }));
    t.add(surface, row);
    t.add(t.root, surface);
    expect(t.build().map(record => [record.role, record.label])).toEqual([['textbox', 'Editor']]);
  });

  it('sees through the boxes a layout needs', () => {
    const t = new Tree();
    const outer = t.node(UiNodeType.Box);
    const inner = t.node(UiNodeType.Row);
    const button = t.node(UiNodeType.Button, { text: 'Go' });
    t.add(inner, button);
    t.add(outer, inner);
    t.add(t.root, outer);

    const records = t.build();

    expect(records).toHaveLength(1);
    expect(records[0]).toMatchObject({ parent: null, index: 0, role: 'button', label: 'Go' });
  });

  it('prefers an explicit label to the text, and drops the claimed text', () => {
    const t = new Tree();
    const button = t.node(UiNodeType.Button, { label: 'Delete note' });
    t.add(button, t.node(UiNodeType.Text, { text: '×' }));
    t.add(t.root, button);

    const records = t.build();

    expect(records).toHaveLength(1);
    expect(records[0].label).toBe('Delete note');
  });

  it('drops a text that only repeats its labelled parent, and keeps one that says more', () => {
    // A tree row labelled with its name, drawing the name: one record. A
    // labelled region's own text is content, and stays.
    const t = new Tree();
    const row = t.node(UiNodeType.Row, { role: 'treeitem', label: 'src' });
    t.add(row, t.node(UiNodeType.Text, { text: 'src' }));
    const region = t.node(UiNodeType.Column, { role: 'region', label: 'Problems' });
    t.add(region, t.node(UiNodeType.Text, { text: 'No problems found.' }));
    t.add(t.root, row, region);

    expect(t.build().map(record => [record.role, record.label])).toEqual([
      ['treeitem', 'src'],
      ['region', 'Problems'],
      [undefined, 'No problems found.']
    ]);
  });

  it('makes prose a record of its own so a page can be read', () => {
    const t = new Tree();
    t.add(t.root, t.node(UiNodeType.Text, { text: 'Hello' }), t.node(UiNodeType.Text, { text: 'World' }));

    const records = t.build();

    expect(records.map(record => record.label)).toEqual(['Hello', 'World']);
    expect(records.map(record => record.index)).toEqual([0, 1]);
    expect(records.every(record => record.role === undefined)).toBe(true);
  });

  it('reports an editable as a textbox whose value is its content', () => {
    const t = new Tree();
    const field = t.node(UiNodeType.EditableText, { value: 'Ada', label: 'Name' });
    t.add(t.root, field);

    const records = t.build();

    expect(records).toEqual([
      { id: field.id, parent: null, index: 0, role: 'textbox', label: 'Name', valueText: 'Ada' }
    ]);
  });

  /**
   * The record goes to the main thread and into the DOM; a secret
   * field's says how long its value is, as a password input does in the
   * browser's own tree, and never what it is.
   */
  it("reports a secret editable's value as its mask", () => {
    const t = new Tree();
    const field = t.node(UiNodeType.EditableText, { value: 'hunter2', label: 'Password', secret: true });
    t.add(t.root, field);

    expect(t.build()).toEqual([
      { id: field.id, parent: null, index: 0, role: 'textbox', label: 'Password', valueText: '•••••••' }
    ]);
  });

  it('nests records under the nearest semantic ancestor and numbers them there', () => {
    const t = new Tree();
    const list = t.node(UiNodeType.Column, { role: 'list' });
    const rows = [0, 1, 2].map(index =>
      t.node(UiNodeType.Box, { role: 'listitem', posInSet: index + 1, setSize: 1000 })
    );
    for (const [index, row] of rows.entries()) {
      t.add(row, t.node(UiNodeType.Text, { text: `Row ${index}` }));
    }
    t.add(list, ...rows);
    t.add(t.root, list);

    const records = t.build();

    expect(records[0]).toMatchObject({ role: 'list', parent: null, index: 0 });
    expect(records.slice(1)).toEqual(
      rows.map((row, index) => ({
        id: row.id,
        parent: list.id,
        index,
        role: 'listitem',
        label: `Row ${index}`,
        posInSet: index + 1,
        setSize: 1000
      }))
    );
  });

  it('keeps a button beside the text that names its list item', () => {
    // A row of a list: its words in a column, and a button beside them,
    // both inside a row that only lays them out.
    const t = new Tree();
    const item = t.node(UiNodeType.Column, { role: 'listitem' });
    const layout = t.node(UiNodeType.Row, {});
    const words = t.node(UiNodeType.Column, {});
    t.add(words, t.node(UiNodeType.Text, { text: 'Rev. B' }), t.node(UiNodeType.Text, { text: 'Not checked' }));
    const button = t.node(UiNodeType.Button, { label: 'Compare with rev. B' });
    t.add(button, t.node(UiNodeType.Text, { text: 'Compare' }));
    t.add(layout, words, button);
    t.add(item, layout);
    t.add(t.root, item);

    const records = t.build();

    expect(records.map(r => [r.role, r.label, r.parent])).toEqual([
      ['listitem', 'Rev. B Not checked', null],
      ['button', 'Compare with rev. B', item.id]
    ]);
  });

  it("places a virtualized grid's rows and cells in the whole data, not in what is mounted", () => {
    // Scrolled down and to the right, the grid mounts rows 41 and 42
    // and columns 7 and 8 of a 1000 by 20 table. Without the indices a
    // reader counts the mounted cells and calls the first one row 1,
    // column 1, which is not where it is.
    const t = new Tree();
    const grid = t.node(UiNodeType.Column, { role: 'grid', label: 'Orders', rowCount: 1000, columnCount: 20 });
    const rows = [41, 42].map(rowIndex => {
      const row = t.node(UiNodeType.Row, { role: 'row', rowIndex });
      t.add(
        row,
        ...[7, 8].map(columnIndex =>
          t.node(UiNodeType.Box, { role: 'gridcell', label: `${rowIndex}:${columnIndex}`, columnIndex })
        )
      );
      return row;
    });
    t.add(grid, ...rows);
    t.add(t.root, grid);

    const [table, first, firstCell, secondCell] = t.build();
    expect(table).toMatchObject({ role: 'grid', rowCount: 1000, columnCount: 20 });
    expect(first).toMatchObject({ role: 'row', rowIndex: 41 });
    expect(firstCell).toMatchObject({ role: 'gridcell', columnIndex: 7 });
    expect(secondCell).toMatchObject({ role: 'gridcell', columnIndex: 8 });
    // A record that does not say leaves the key out, so it diffs as
    // nothing rather than as a change to undefined.
    expect('rowIndex' in firstCell!).toBe(false);
    expect('rowCount' in first!).toBe(false);
  });

  it('takes a gridcell, the cell of an interactive grid that can be selected', () => {
    const t = new Tree();
    const grid = t.node(UiNodeType.Column, { role: 'grid', label: 'October 2026' });
    const day = t.node(UiNodeType.Box, { role: 'gridcell', label: 'Friday, 2 October 2026', states: ['selected'] });
    t.add(grid, day);
    t.add(t.root, grid);

    // The builder refuses a role it doesn't know; this one it knows.
    expect(validateRole('gridcell')).toBeUndefined();
    expect(t.build()[1]).toMatchObject({ role: 'gridcell', states: ['selected'] });
  });

  it('names the active descendant by its record id', () => {
    const t = new Tree();
    const list = t.node(UiNodeType.Column, { role: 'listbox', label: 'People' });
    const option = t.node(UiNodeType.Row, { role: 'option', label: 'Ada' });
    const field = t.node(UiNodeType.EditableText, { role: 'combobox', label: 'Assignee', activeDescendant: option });
    t.add(list, option);
    t.add(t.root, field, list);

    expect(t.build()[0]).toMatchObject({ role: 'combobox', activeDescendant: option.id });
  });

  it('names the list a combobox controls, and says the list suggests', () => {
    const t = new Tree();
    const list = t.node(UiNodeType.Column, { role: 'listbox', label: 'People' });
    const field = t.node(UiNodeType.EditableText, {
      role: 'combobox',
      label: 'Assignee',
      controls: list,
      autocomplete: 'list'
    });
    t.add(t.root, field, list);

    expect(t.build()[0]).toMatchObject({ role: 'combobox', controls: list.id, autocomplete: 'list' });
    // A list that isn't there yet is no relation at all.
    field.setProperty('controls', null);
    expect(t.build()[0]!.controls).toBeUndefined();
  });

  it('says which way a tablist runs, when the node says', () => {
    const t = new Tree();
    const tabs = t.node(UiNodeType.Column, { role: 'tablist', label: 'Sidebar views', orientation: 'vertical' });
    const row = t.node(UiNodeType.Row, { role: 'tablist', label: 'Open editors' });
    t.add(t.root, tabs, row);
    const [first, second] = t.build();
    expect(first).toMatchObject({ role: 'tablist', orientation: 'vertical' });
    expect(second!.orientation).toBeUndefined();
  });

  it('claims the text inside a menu item, which is how the item is named', () => {
    const t = new Tree();
    const menu = t.node(UiNodeType.Column, { role: 'menu', label: 'Actions' });
    const item = t.node(UiNodeType.Row, { role: 'menuitem', label: 'Rename' });
    t.add(item, t.node(UiNodeType.Text, { text: 'Rename' }));
    t.add(menu, item);
    t.add(t.root, menu);

    const records = t.build();

    // Two records, not three: an item is named by the text it draws,
    // and a reader that announced both would say it twice.
    expect(records.map(record => [record.role, record.label])).toEqual([
      ['menu', 'Actions'],
      ['menuitem', 'Rename']
    ]);
  });

  it('carries disabled down the subtree, because inert is inherited', () => {
    const t = new Tree();
    const group = t.node(UiNodeType.Box, { role: 'group', disabled: true });
    const button = t.node(UiNodeType.Button, { text: 'Send' });
    t.add(group, button);
    t.add(t.root, group);

    const records = t.build();

    expect(records.map(record => record.disabled)).toEqual([true, true]);
  });

  it('leaves an inert subtree out, as a reader skips HTML inert, rather than calling it disabled', () => {
    const t = new Tree();
    const page = t.node(UiNodeType.Box, { inert: true });
    t.add(page, t.node(UiNodeType.Button, { text: 'Under' }));
    t.add(t.root, page, t.node(UiNodeType.Button, { text: 'Search' }));

    const records = t.build();

    expect(records.map(record => [record.label, record.disabled])).toEqual([['Search', undefined]]);
  });

  it('leaves an invisible subtree out entirely', () => {
    const t = new Tree();
    const hidden = t.node(UiNodeType.Box, { visible: false });
    t.add(hidden, t.node(UiNodeType.Button, { text: 'Hidden' }));
    t.add(t.root, hidden, t.node(UiNodeType.Button, { text: 'Shown' }));

    expect(t.build().map(record => record.label)).toEqual(['Shown']);
  });

  it('sorts and de-duplicates states so declaration order does not diff', () => {
    const t = new Tree();
    const box = t.node(UiNodeType.Box, { role: 'checkbox', label: 'Wrap', states: ['required', 'checked', 'checked'] });
    t.add(t.root, box);

    expect(t.build()[0].states).toEqual(['checked', 'required']);
  });

  it('names a control from its own text prop', () => {
    const t = new Tree();
    const button = t.node(UiNodeType.Button, { text: 'Open' });
    t.add(t.root, button);

    expect(t.build()[0].label).toBe('Open');
  });
});

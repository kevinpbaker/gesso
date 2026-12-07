import { describe, expect, it } from 'vitest';

import type { UiSemanticsMap, UiSemanticsRecord } from 'gesso-core';
import {
  changedOutline,
  MOST_CHANGED_LINES,
  outlineScreen,
  reachableRecords,
  rememberOutline,
  scopeOutline
} from './uiOutline';

type Spec = Omit<UiSemanticsRecord, 'index' | 'parent' | 'role'> & {
  readonly parent?: string | null;
  readonly role?: string;
};

/** A tree in document order, as `semanticsTree()` gives it; a ref is the record id. */
function tree(...records: Spec[]): UiSemanticsMap {
  return new Map(records.map((record, index) => [record.id, { parent: null, index, ...record } as UiSemanticsRecord]));
}

const screen = (map: UiSemanticsMap, focused: string | null = null) => outlineScreen(map, focused, id => id);

/** A window: a status line, a canvas with a form in it, and a dialog over it. */
const WINDOW = tree(
  { id: 'root' },
  { id: 'e3', parent: 'root', role: 'button', label: 'Where you are working', states: ['expanded'] },
  { id: 'e4', parent: 'root', label: 'Changes start a proposal' },
  { id: 'e58', parent: 'root', role: 'group', label: 'Canvas' },
  { id: 'e59', parent: 'e58', label: 'Components' },
  { id: 'e60', parent: 'e58', role: 'textbox', label: 'Email', valueText: 'jordan@example.com' },
  { id: 'e61', parent: 'e58', role: 'textbox', label: 'Password' },
  { id: 'e62', parent: 'e58', role: 'button', label: 'Sign In' },
  { id: 'e400', parent: 'root', role: 'dialog', label: 'Proposals' },
  { id: 'e401', parent: 'e400', role: 'button', label: 'The design', states: ['selected'] },
  { id: 'e402', parent: 'e400', role: 'switch', label: 'Changes need a proposal', states: ['checked'] },
  { id: 'e403', parent: 'e400', label: 'Changes go into a proposal to review first.' }
);

const LINES = [
  '- button "Where you are working" [expanded] [e3]',
  '- text "Changes start a proposal" [e4]',
  '- group "Canvas" [e58]',
  '  - text "Components" [e59]',
  '  - textbox "Email" value="jordan@example.com" [e60]',
  '  - textbox "Password" [e61]',
  '  - button "Sign In" [e62]',
  '- dialog "Proposals" [e400]',
  '  - button "The design" [selected] [e401]',
  '  - switch "Changes need a proposal" [checked] [e402]',
  '  - text "Changes go into a proposal to review first." [e403]'
];

describe('ui_snapshot, in part', () => {
  it('reads a control and what is in it, by ref', () => {
    expect(scopeOutline(screen(WINDOW), { id: 'e58', ref: 'e58' }).split('\n')).toEqual(LINES.slice(2, 7));
    expect(scopeOutline(screen(WINDOW), { id: 'e999', ref: 'e999' })).toMatch(
      /^Nothing on the screen has the ref e999 now/
    );
  });

  it('reads what is under each control or group whose name has the words, ignoring case', () => {
    expect(scopeOutline(screen(WINDOW), { within: 'proposals' }).split('\n')).toEqual(LINES.slice(7));
    // The outermost of each match: "Changes need a proposal" is already in the dialog's lines.
    expect(scopeOutline(screen(WINDOW), { within: 'proposal' }).split('\n')).toEqual([LINES[1], ...LINES.slice(7)]);
    expect(scopeOutline(screen(WINDOW), { within: 'Nothing like it' })).toMatch(/^Nothing on the screen is named/);
  });

  it('reads only the controls of a role, there or anywhere, each on its own', () => {
    expect(scopeOutline(screen(WINDOW), { role: 'textbox' })).toBe(
      '- textbox "Email" value="jordan@example.com" [e60]\n- textbox "Password" [e61]'
    );
    expect(scopeOutline(screen(WINDOW), { within: 'Proposals', role: 'switch' })).toBe(
      '- switch "Changes need a proposal" [checked] [e402]'
    );
    expect(scopeOutline(screen(WINDOW), { id: 'e58', ref: 'e58', role: 'slider' })).toBe(
      '(nothing under e58 of role slider)'
    );
  });
});

describe('an action’s answer', () => {
  const after = tree(
    ...[...WINDOW.values()]
      .filter(record => record.id !== 'e403')
      .map(record =>
        record.id === 'e402'
          ? { ...record, states: [] }
          : record.id === 'e4'
            ? { ...record, label: 'Editing directly' }
            : record
      ),
    { id: 'e404', parent: 'e400', label: 'Changes go straight into the design.' }
  );

  it('says what changed since the outline last read, with the lines it is under and the control acted on', () => {
    const lines = changedOutline(rememberOutline(screen(WINDOW)), screen(after), 'e402').split('\n');
    expect(lines[0]).toMatch(/^What changed \(3 lines/);
    expect(lines.slice(1)).toEqual([
      '- text "Editing directly" [e4]',
      '- dialog "Proposals" [e400]',
      '  - switch "Changes need a proposal" [e402]',
      '  - text "Changes go straight into the design." [e404]',
      'Gone: 1 line: text "Changes go into a proposal to review first." [e403].'
    ]);
  });

  it('says so when nothing changed, with the control acted on and what has focus', () => {
    expect(changedOutline(rememberOutline(screen(WINDOW)), screen(WINDOW), 'e62')).toBe(
      ['Nothing else on the screen changed.', '- group "Canvas" [e58]', '  - button "Sign In" [e62]'].join('\n')
    );
    // Focus is a change of its own: the line that has it now is said.
    expect(
      changedOutline(rememberOutline(screen(WINDOW)), screen(WINDOW, 'e61'))
        .split('\n')
        .slice(1)
    ).toEqual(['- group "Canvas" [e58]', '  - textbox "Password" [e61] (focused)']);
  });

  it('with nothing read before, gives the layer open on top, else the whole outline', () => {
    expect(changedOutline(undefined, screen(WINDOW)).split('\n')).toEqual([
      'The dialog on top (full: true for the whole window):',
      ...LINES.slice(7)
    ]);
    const noDialog = tree(...[...WINDOW.values()].slice(0, 8));
    expect(changedOutline(undefined, screen(noDialog))).toBe(LINES.slice(0, 7).join('\n'));
  });

  it('with nothing read before and no layer open, gives the area the control acted on is in', () => {
    const EDITOR = tree(
      { id: 'root' },
      { id: 'bar', parent: 'root', role: 'toolbar', label: 'Tools' },
      { id: 'undo', parent: 'bar', role: 'button', label: 'Undo' },
      { id: 'redo', parent: 'bar', role: 'button', label: 'Redo' },
      { id: 'canvas', parent: 'root', role: 'group', label: 'Canvas' },
      { id: 'frame', parent: 'canvas', role: 'button', label: 'Sign In, Phone' }
    );
    expect(changedOutline(undefined, screen(EDITOR), 'redo').split('\n')).toEqual([
      'Around the control acted on (full: true for the whole window):',
      '- toolbar "Tools" [bar]',
      '  - button "Undo" [undo]',
      '  - button "Redo" [redo]'
    ]);
  });

  it(`gives at most ${MOST_CHANGED_LINES} lines, and says how to read the rest`, () => {
    const many = (label: string) =>
      tree(
        { id: 'list', role: 'list', label: 'Rows' },
        ...Array.from({ length: 200 }, (_, at) => ({ id: `row${at}`, parent: 'list', role: 'listitem', label }))
      );
    const lines = changedOutline(rememberOutline(screen(many('old'))), screen(many('new'))).split('\n');
    expect(lines).toHaveLength(1 + MOST_CHANGED_LINES + 1);
    expect(lines.at(-1)).toBe('… 81 more lines: read one part with ui_snapshot and ref, within or role.');
  });
});

describe('a modal layer', () => {
  const MODAL = tree(
    { id: 'root' },
    { id: 'content', parent: 'root', role: 'main', label: 'Projects' },
    { id: 'delete', parent: 'content', role: 'button', label: 'Delete project' },
    { id: 'layer', parent: 'root' },
    { id: 'confirm', parent: 'layer', role: 'alertdialog', label: 'Delete Atlas?', states: ['modal'] },
    { id: 'yes', parent: 'confirm', role: 'button', label: 'Delete' },
    { id: 'toast', parent: 'root', role: 'status', label: 'Saved' }
  );

  it('leaves out what is behind it, which takes no input, and says so', () => {
    expect(scopeOutline(screen(MODAL), {}).split('\n')).toEqual([
      '(The alertdialog "Delete Atlas?" is modal: what is behind it takes no input until it closes, and is left out.)',
      '- alertdialog "Delete Atlas?" [modal] [confirm]',
      '  - button "Delete" [yes]',
      '- status "Saved" [toast]'
    ]);
    expect(scopeOutline(screen(MODAL), { id: 'delete', ref: 'delete' })).toBe(
      'delete is behind the alertdialog "Delete Atlas?", which is modal: it takes no input until that closes.'
    );
  });

  it('leaves in reach what it controls, as a tour card leaves the element lit in its hole', () => {
    const TOUR = tree(
      { id: 'root' },
      { id: 'content', parent: 'root', role: 'main', label: 'Products' },
      { id: 'filters', parent: 'content', role: 'group', label: 'Quality filters' },
      { id: 'fire', parent: 'filters', role: 'button', label: 'Fire In Fire Out' },
      { id: 'search', parent: 'content', role: 'textbox', label: 'Search' },
      { id: 'layer', parent: 'root' },
      { id: 'card', parent: 'layer', role: 'dialog', label: 'Try one', states: ['modal'], controls: 'filters' },
      { id: 'next', parent: 'card', role: 'button', label: 'Next' }
    );
    const lines = scopeOutline(screen(TOUR), {}).split('\n');
    expect(lines).toContain('- group "Quality filters" [filters]');
    expect(lines).toContain('  - button "Fire In Fire Out" [fire]');
    expect(lines.join('\n')).not.toContain('Search');
    expect(lines).toContain('  - button "Next" [next]');
  });

  it('leaves in reach the records inside a plain node it controls, which has no record of its own', () => {
    const TOUR = tree(
      { id: 'root' },
      { id: 'content', parent: 'root', role: 'main', label: 'Products' },
      { id: 'fire', parent: 'content', role: 'button', label: 'Fire In Fire Out' },
      { id: 'care', parent: 'content', role: 'button', label: 'Handled With Care' },
      { id: 'search', parent: 'content', role: 'textbox', label: 'Search' },
      { id: 'layer', parent: 'root' },
      { id: 'card', parent: 'layer', role: 'dialog', label: 'Try one', states: ['modal'], controls: 'row' },
      { id: 'next', parent: 'card', role: 'button', label: 'Next' }
    );
    // The row of filters is drawn, and lit, but is only layout: no record.
    const inRow = new Set(['fire', 'care']);
    const kept = [
      ...reachableRecords(TOUR, undefined, (id, ancestor) => ancestor === 'row' && inRow.has(id)).tree.keys()
    ];
    expect(kept).toEqual(expect.arrayContaining(['fire', 'care', 'card', 'next']));
    expect(kept).not.toContain('search');
    expect([...reachableRecords(TOUR).tree.keys()]).not.toContain('fire');
  });

  it('holds only its own part of the window when it is open in one, as a dialog in a design tool’s frame is', () => {
    const BOARD = tree(
      { id: 'root' },
      { id: 'tool', parent: 'root', role: 'button', label: 'Share' },
      { id: 'frameA', parent: 'root', role: 'group', label: 'Sign In' },
      { id: 'form', parent: 'frameA', role: 'textbox', label: 'Email' },
      { id: 'card', parent: 'frameA', role: 'dialog', label: 'Add to Home Screen', states: ['modal'] },
      { id: 'close', parent: 'card', role: 'button', label: 'Close' },
      { id: 'frameB', parent: 'root', role: 'group', label: 'Reset' },
      { id: 'other', parent: 'frameB', role: 'textbox', label: 'Code' },
      { id: 'drawer', parent: 'frameB', role: 'dialog', label: 'Help', states: ['modal'] }
    );
    const inFrame = (frame: string) => (id: string) => BOARD.get(id)?.parent === frame || id === frame;
    const bounded = outlineScreen(
      BOARD,
      null,
      id => id,
      undefined,
      modal => (modal === 'card' ? inFrame('frameA') : modal === 'drawer' ? inFrame('frameB') : null)
    );
    expect(scopeOutline(bounded, {}).split('\n')).toEqual([
      '(2 modal layers are open, each over its own part of the window (dialog "Add to Home Screen"; dialog "Help"): ' +
        'what is behind each takes no input until it closes, and is left out.)',
      '- button "Share" [tool]',
      '- group "Sign In" [frameA]',
      '  - dialog "Add to Home Screen" [modal] [card]',
      '    - button "Close" [close]',
      '- group "Reset" [frameB]',
      '  - dialog "Help" [modal] [drawer]'
    ]);
    expect(scopeOutline(bounded, { id: 'form', ref: 'form' })).toBe(
      'form is behind the dialog "Add to Home Screen", which is modal: it takes no input until that closes.'
    );
    // Neither is on top of the window, so an action's first answer is the whole outline, not one frame's dialog.
    expect(changedOutline(undefined, bounded, 'tool')).toBe(
      scopeOutline(bounded, {}).replace(/\)\n/, ')\nAround the control acted on (full: true for the whole window):\n')
    );
    // Unbounded, the newest holds the whole window, and the first is behind it.
    expect(scopeOutline(screen(BOARD), {}).split('\n')).toEqual([
      '(The dialog "Help" is modal: what is behind it takes no input until it closes, and is left out.)',
      '- group "Reset" [frameB]',
      '  - dialog "Help" [modal] [drawer]'
    ]);
  });

  it('does not count what it covered as gone', () => {
    const before = tree(...[...MODAL.values()].filter(record => !['layer', 'confirm', 'yes'].includes(record.id)));
    const lines = changedOutline(rememberOutline(screen(before)), screen(MODAL), 'delete').split('\n');
    expect(lines.some(line => line.startsWith('Gone:'))).toBe(false);
    expect(lines.slice(1)).toEqual([
      'What changed (2 lines, with the lines around them; full: true for the whole outline):',
      '- alertdialog "Delete Atlas?" [modal] [confirm]',
      '  - button "Delete" [yes]'
    ]);
  });
});

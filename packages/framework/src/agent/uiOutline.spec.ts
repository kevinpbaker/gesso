import { describe, expect, it } from 'vitest';

import type { UiSemanticsMap, UiSemanticsRecord } from 'gesso-core';
import { changedOutline, MOST_CHANGED_LINES, outlineScreen, rememberOutline, scopeOutline } from './uiOutline';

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

import { describe, expect, it, vi } from 'vitest';

import { UiNodeType } from '../graph/UiNodeType';
import type { UiNode } from '../graph/UiNode';
import { noKeyModifiers, type UiKeyModifiers } from './UiInputEvent';
import { InputTestHarness } from './UiInputTestUtils';
import { describeShortcut, formatShortcut, parseShortcut, shortcutKeyCaps, UiShortcutRegistry } from './UiShortcuts';

function mods(over: Partial<UiKeyModifiers> = {}): UiKeyModifiers {
  return { ...noKeyModifiers(), ...over };
}

/** A tree with a panel, a row inside it, and a text field beside them. */
function tree(): { h: InputTestHarness; panel: UiNode; row: UiNode; field: UiNode } {
  const h = new InputTestHarness();
  const panel = h.node('panel', UiNodeType.Column, { width: 200, height: 200 });
  const row = h.node('row', UiNodeType.Row, { width: 200, height: 40 });
  const field = h.node('field', UiNodeType.EditableText, { width: 200, height: 30 });
  h.add(panel, row);
  h.add(h.root, panel, field);
  h.layoutTree();
  return { h, panel, row, field };
}

describe('UiShortcutRegistry', () => {
  it('runs the shortcut whose keys were pressed', () => {
    const registry = new UiShortcutRegistry();
    const save = vi.fn();
    registry.register({ keys: 'Mod+S', label: 'Save', run: save });

    expect(registry.handleKey('s', mods({ ctrl: true }), null)).toBe(true);
    expect(save).toHaveBeenCalledTimes(1);
  });

  it('reads Mod as either Control or Command', () => {
    const registry = new UiShortcutRegistry();
    const run = vi.fn();
    registry.register({ keys: 'Mod+K', label: 'Palette', run });

    registry.handleKey('k', mods({ meta: true }), null);
    registry.handleKey('k', mods({ ctrl: true }), null);
    expect(run).toHaveBeenCalledTimes(2);

    // And not the bare key.
    expect(registry.handleKey('k', mods(), null)).toBe(false);
  });

  it('does not run a shortcut whose modifiers were not held', () => {
    const registry = new UiShortcutRegistry();
    const run = vi.fn();
    registry.register({ keys: 'Mod+Shift+P', label: 'Command', run });

    expect(registry.handleKey('p', mods({ ctrl: true }), null)).toBe(false);
    expect(run).not.toHaveBeenCalled();
    expect(registry.handleKey('p', mods({ ctrl: true, shift: true }), null)).toBe(true);
  });

  it('binds the space bar by name, and prints it by name', () => {
    const registry = new UiShortcutRegistry();
    const pick = vi.fn();
    registry.register({ keys: 'Space', label: 'Pick up', run: pick });
    registry.register({ keys: 'Shift+Space', label: 'Pick up more', run: pick });

    // The platform reports the space bar as a space.
    expect(registry.handleKey(' ', mods(), null)).toBe(true);
    expect(registry.handleKey(' ', mods({ shift: true }), null)).toBe(true);
    expect(pick).toHaveBeenCalledTimes(2);
    expect(formatShortcut(parseShortcut('Shift+Space'))).toBe('Shift+Space');
  });

  it('matches a symbol on the character, however the layout reaches it', () => {
    // `?` is Shift+/ on a US keyboard and Shift+ß on a German one; some
    // layouts type it with AltGr, which the browser reports as Control
    // and Alt. Written as `?`, it matched none of them.
    const registry = new UiShortcutRegistry();
    const help = vi.fn();
    registry.register({ keys: '?', label: 'Keyboard shortcuts', run: help });

    expect(registry.handleKey('?', mods({ shift: true }), null)).toBe(true);
    expect(registry.handleKey('?', mods(), null)).toBe(true);
    expect(registry.handleKey('?', mods({ ctrl: true, alt: true }), null)).toBe(true);
    expect(help).toHaveBeenCalledTimes(3);

    // Written with its Shift, it is the same shortcut.
    const shifted = new UiShortcutRegistry();
    shifted.register({ keys: 'Shift+?', label: 'Keyboard shortcuts', run: help });
    expect(shifted.handleKey('?', mods(), null)).toBe(true);

    // Command still means something else, and a letter keeps its Shift.
    expect(registry.handleKey('?', mods({ meta: true }), null)).toBe(false);
    registry.register({ keys: 'l', label: 'Next column', run: help });
    expect(registry.handleKey('l', mods({ shift: true }), null)).toBe(false);
  });

  it('matches a letter or digit written with Alt on the key, where Option types a character of its own', () => {
    const registry = new UiShortcutRegistry();
    const big = vi.fn();
    const align = vi.fn();
    const space = vi.fn();
    registry.register({ keys: 'Alt+1', label: 'Draw big at the first size', run: big });
    registry.register({ keys: 'Alt+A', label: 'Align left', run: align });
    registry.register({ keys: 'Alt+Shift+H', label: 'Space evenly across', run: space });

    // A Mac: Option types ¡, å and Ó.
    expect(registry.handleKey('¡', mods({ alt: true }), null, 'Digit1')).toBe(true);
    expect(registry.handleKey('å', mods({ alt: true }), null, 'KeyA')).toBe(true);
    expect(registry.handleKey('Ó', mods({ alt: true, shift: true }), null, 'KeyH')).toBe(true);
    // Linux and Windows: Alt types the key's own character.
    expect(registry.handleKey('1', mods({ alt: true }), null, 'Digit1')).toBe(true);
    expect(registry.handleKey('a', mods({ alt: true }), null, 'KeyA')).toBe(true);
    expect([big.mock.calls.length, align.mock.calls.length, space.mock.calls.length]).toEqual([2, 2, 1]);

    // Not without Alt, nor a plain letter typed on another key: on a French keyboard A is where Q is.
    expect(registry.handleKey('¡', mods(), null, 'Digit1')).toBe(false);
    expect(registry.handleKey('q', mods({ alt: true }), null, 'KeyA')).toBe(false);
    expect([big.mock.calls.length, align.mock.calls.length]).toEqual([2, 2]);
  });

  it('matches a digit written with Shift on the key, whatever it types', () => {
    // Shift+1 types `!` on a US keyboard, so a shortcut written as a
    // design tool writes its "zoom to fit" never matched a real press.
    const registry = new UiShortcutRegistry();
    const fit = vi.fn();
    registry.register({ keys: 'Shift+1', label: 'Zoom to fit', run: fit });

    expect(registry.handleKey('!', mods({ shift: true }), null, 'Digit1')).toBe(true);
    // A French keyboard types the digit itself with Shift.
    expect(registry.handleKey('1', mods({ shift: true }), null, 'Digit1')).toBe(true);
    expect(fit).toHaveBeenCalledTimes(2);

    // Not a `!` typed on another key, as some layouts put it.
    expect(registry.handleKey('!', mods({ shift: true }), null, 'Digit8')).toBe(false);
    expect(registry.handleKey('!', mods({ shift: true }), null)).toBe(false);
    expect(fit).toHaveBeenCalledTimes(2);
  });

  it('does not match a digit written with Shift on a press without it', () => {
    // A design tool has both: 2 sets the opacity, Shift+2 zooms to the selection.
    const registry = new UiShortcutRegistry();
    const zoom = vi.fn();
    const opacity = vi.fn();
    registry.register({ keys: 'Shift+2', label: 'Zoom to selection', run: zoom });
    expect(registry.handleKey('2', mods(), null, 'Digit2')).toBe(false);
    registry.register({ keys: 'Mod+Shift+2', label: 'Zoom to all', run: zoom });
    expect(registry.handleKey('2', mods({ meta: true }), null, 'Digit2')).toBe(false);

    // Of a lower priority, so that Shift+2 zooms where a keyboard types the digit with Shift.
    registry.register({ keys: '2', label: 'Opacity 20%', priority: -1, run: opacity });
    expect(registry.handleKey('2', mods(), null, 'Digit2')).toBe(true);
    expect([opacity.mock.calls.length, zoom.mock.calls.length]).toEqual([1, 0]);

    expect(registry.handleKey('@', mods({ shift: true }), null, 'Digit2')).toBe(true);
    expect(registry.handleKey('2', mods({ shift: true }), null, 'Digit2')).toBe(true);
    expect([opacity.mock.calls.length, zoom.mock.calls.length]).toEqual([1, 2]);
  });

  describe('a symbol written with Shift', () => {
    /** Bring forward and bring to front, as a design tool binds them, in either order. */
    const layerOrder = (front: 'first' | 'last' = 'last') => {
      const registry = new UiShortcutRegistry();
      const ran: string[] = [];
      const add = (keys: string, name: string) =>
        registry.register({ keys, label: name, run: () => void ran.push(name) });
      if (front === 'first') add('Mod+Shift+]', 'front');
      add('Mod+]', 'forward');
      add('Mod+[', 'backward');
      if (front === 'last') add('Mod+Shift+]', 'front');
      add('Mod+Shift+[', 'back');
      return { registry, ran };
    };

    it('matches what Shift types on its key', () => {
      const { registry, ran } = layerOrder();
      const held = mods({ ctrl: true, shift: true });

      expect(registry.handleKey('}', held, null, 'BracketRight')).toBe(true);
      expect(registry.handleKey('{', held, null, 'BracketLeft')).toBe(true);
      // A Japanese keyboard has `]` and `}` on another key.
      expect(registry.handleKey('}', held, null, 'Backslash')).toBe(true);
      expect(ran).toEqual(['front', 'back', 'front']);
    });

    it('leaves the same key without Shift to its own shortcut', () => {
      const { registry, ran } = layerOrder('first');

      registry.handleKey(']', mods({ meta: true }), null, 'BracketRight');
      registry.handleKey('[', mods({ ctrl: true }), null, 'BracketLeft');
      expect(ran).toEqual(['forward', 'backward']);
    });

    it('is the one to run where the press reports the symbol without its Shift, as a Mac can with Command', () => {
      for (const front of ['first', 'last'] as const) {
        const { registry, ran } = layerOrder(front);
        registry.handleKey(']', mods({ meta: true, shift: true }), null, 'BracketRight');
        expect(ran).toEqual(['front']);
      }
    });

    it('does not take a symbol its layout types with Shift, or with no Shift', () => {
      // A Latin American keyboard: `}` with nothing held, `]` with Shift, both on the Backslash key.
      const { registry, ran } = layerOrder();

      registry.handleKey(']', mods({ ctrl: true, shift: true }), null, 'Backslash');
      expect(ran).toEqual(['forward']);
      expect(registry.handleKey('}', mods({ ctrl: true }), null, 'Backslash')).toBe(false);
    });

    it('does not run over a shortcut of a higher priority', () => {
      const { registry, ran } = layerOrder();
      registry.register({ keys: 'Mod+]', label: 'Drawing', priority: 6, run: () => void ran.push('drawing') });

      registry.handleKey(']', mods({ meta: true, shift: true }), null, 'BracketRight');
      expect(ran).toEqual(['drawing']);
    });

    it('does not guess at other punctuation, which layouts pair differently', () => {
      const registry = new UiShortcutRegistry();
      registry.register({ keys: 'Mod+Shift+;', label: 'Semicolon', run: vi.fn() });

      // Shift and the full stop on a German keyboard.
      expect(registry.handleKey(':', mods({ ctrl: true, shift: true }), null, 'Period')).toBe(false);
    });
  });

  it('unregisters when the returned function is called', () => {
    const registry = new UiShortcutRegistry();
    const run = vi.fn();
    const remove = registry.register({ keys: 'Mod+S', label: 'Save', run });

    remove();
    expect(registry.handleKey('s', mods({ ctrl: true }), null)).toBe(false);
    expect(registry.all).toEqual([]);
  });

  describe('scope', () => {
    it('is live only while focus is inside the node it names', () => {
      const { panel, row, field } = tree();
      const registry = new UiShortcutRegistry();
      const run = vi.fn();
      registry.register({ keys: 'Delete', label: 'Remove row', scope: panel, run });

      expect(registry.handleKey('Delete', mods(), row)).toBe(true);
      expect(run).toHaveBeenCalledTimes(1);

      // Focus somewhere else in the application: the command is gone.
      expect(registry.handleKey('Delete', mods(), field)).toBe(false);
      expect(run).toHaveBeenCalledTimes(1);
    });

    it('gives the deeper scope the key when two want it', () => {
      const { panel, row } = tree();
      const registry = new UiShortcutRegistry();
      const outer = vi.fn();
      const inner = vi.fn();
      registry.register({ keys: 'Enter', label: 'Open panel', scope: panel, run: outer });
      registry.register({ keys: 'Enter', label: 'Open row', scope: row, run: inner });

      registry.handleKey('Enter', mods(), row);

      expect(inner).toHaveBeenCalledTimes(1);
      expect(outer).not.toHaveBeenCalled();
    });

    it('lets an explicit priority beat depth', () => {
      const { panel, row } = tree();
      const registry = new UiShortcutRegistry();
      const outer = vi.fn();
      const inner = vi.fn();
      registry.register({ keys: 'Enter', label: 'Open panel', scope: panel, priority: 1, run: outer });
      registry.register({ keys: 'Enter', label: 'Open row', scope: row, run: inner });

      registry.handleKey('Enter', mods(), row);

      expect(outer).toHaveBeenCalledTimes(1);
      expect(inner).not.toHaveBeenCalled();
    });

    it('skips a shortcut whose own condition says no', () => {
      const registry = new UiShortcutRegistry();
      const run = vi.fn();
      let available = false;
      registry.register({ keys: 'Mod+Z', label: 'Undo', when: () => available, run });

      expect(registry.handleKey('z', mods({ ctrl: true }), null)).toBe(false);
      available = true;
      expect(registry.handleKey('z', mods({ ctrl: true }), null)).toBe(true);
      expect(run).toHaveBeenCalledTimes(1);
    });
  });

  describe('pressing', () => {
    function withButton() {
      const h = new InputTestHarness();
      const list = h.node('list', UiNodeType.Column, { width: 200, height: 200 });
      const button = h.node('clear', UiNodeType.Button, { width: 80, height: 30 });
      h.add(list, button);
      h.add(h.root, list);
      h.layoutTree();
      return { list, button };
    }

    it('leaves Enter and Space to a focused button, however wide the shortcut', () => {
      const { list, button } = withButton();
      const registry = new UiShortcutRegistry();
      const open = vi.fn();
      registry.register({ keys: 'Enter', label: 'Open the issue', run: open });
      registry.register({ keys: 'Space', label: 'Peek', scope: list, run: open });

      expect(registry.handleKey('Enter', mods(), button)).toBe(false);
      expect(registry.handleKey(' ', mods(), button)).toBe(false);
      expect(open).not.toHaveBeenCalled();
      // Not listed as what would run there either.
      expect(registry.active(button).map(binding => binding.label)).toEqual([]);
      // Anywhere else, Enter is the shortcut.
      expect(registry.handleKey('Enter', mods(), list)).toBe(true);
    });

    it('lets a button bind its own Enter, and a modified Enter through', () => {
      const { button } = withButton();
      const registry = new UiShortcutRegistry();
      const own = vi.fn();
      const send = vi.fn();
      registry.register({ keys: 'Enter', label: 'Confirm', scope: button, run: own });
      registry.register({ keys: 'Mod+Enter', label: 'Send', run: send });

      expect(registry.handleKey('Enter', mods(), button)).toBe(true);
      expect(registry.handleKey('Enter', mods({ ctrl: true }), button)).toBe(true);
      expect(own).toHaveBeenCalledTimes(1);
      expect(send).toHaveBeenCalledTimes(1);
    });
  });

  describe('typing', () => {
    it('leaves a bare letter alone while a field has focus', () => {
      const { field, row } = tree();
      const registry = new UiShortcutRegistry();
      const run = vi.fn();
      registry.register({ keys: 'n', label: 'New note', run });

      expect(registry.handleKey('n', mods(), field)).toBe(false);
      expect(run).not.toHaveBeenCalled();

      // The same key anywhere else is the shortcut.
      expect(registry.handleKey('n', mods(), row)).toBe(true);
    });

    it('takes a function key inside a field: it types nothing', () => {
      const { field } = tree();
      const registry = new UiShortcutRegistry();
      const run = vi.fn();
      registry.register({ keys: 'F9', label: 'Insert the next tag', run });

      expect(registry.handleKey('F9', mods(), field)).toBe(true);
      expect(run).toHaveBeenCalledTimes(1);
    });

    it('still takes a modified key inside a field', () => {
      const { field } = tree();
      const registry = new UiShortcutRegistry();
      const run = vi.fn();
      registry.register({ keys: 'Mod+S', label: 'Save', run });

      expect(registry.handleKey('s', mods({ ctrl: true }), field)).toBe(true);
      expect(run).toHaveBeenCalledTimes(1);
    });

    it('leaves a field its own editing keys: undo, redo, select all, moving and deleting', () => {
      // An application-wide Mod+Z undid the app's last change instead of
      // the typing in the focused field. A browser gives the field these.
      const { field, row } = tree();
      const registry = new UiShortcutRegistry();
      const run = vi.fn();
      for (const keys of ['Mod+Z', 'Mod+Shift+Z', 'Mod+A', 'Alt+ArrowLeft', 'Mod+Backspace', 'Shift+End']) {
        registry.register({ keys, label: keys, run });
      }
      expect(registry.handleKey('z', mods({ ctrl: true }), field)).toBe(false);
      expect(registry.handleKey('z', mods({ ctrl: true, shift: true }), field)).toBe(false);
      expect(registry.handleKey('a', mods({ ctrl: true }), field)).toBe(false);
      expect(registry.handleKey('Backspace', mods({ ctrl: true }), field)).toBe(false);
      expect(registry.handleKey('End', mods({ shift: true }), field)).toBe(false);
      expect(run).not.toHaveBeenCalled();

      // Outside a field they are the application's, as before.
      expect(registry.handleKey('z', mods({ ctrl: true }), row)).toBe(true);
    });
  });

  describe('chords', () => {
    it('runs after the whole sequence arrives', () => {
      const registry = new UiShortcutRegistry();
      const run = vi.fn();
      registry.register({ keys: 'g d', label: 'Go to diagnostics', run });

      // The first key is taken, so nothing else acts on it.
      expect(registry.handleKey('g', mods(), null)).toBe(true);
      expect(run).not.toHaveBeenCalled();
      expect(registry.handleKey('d', mods(), null)).toBe(true);
      expect(run).toHaveBeenCalledTimes(1);
    });

    it('abandons a chord whose second key is not one of the endings', () => {
      const registry = new UiShortcutRegistry();
      const run = vi.fn();
      registry.register({ keys: 'g d', label: 'Go to diagnostics', run });

      registry.handleKey('g', mods(), null);
      expect(registry.handleKey('x', mods(), null)).toBe(false);
      expect(run).not.toHaveBeenCalled();

      // And the pending press did not survive to poison the next one.
      expect(registry.handleKey('d', mods(), null)).toBe(false);
    });

    it('forgets the first key once the chord has timed out', () => {
      let clock = 0;
      const registry = new UiShortcutRegistry({ chordTimeout: 500, now: () => clock });
      const run = vi.fn();
      registry.register({ keys: 'g d', label: 'Go to diagnostics', run });

      registry.handleKey('g', mods(), null);
      clock = 900;
      expect(registry.handleKey('d', mods(), null)).toBe(false);
      expect(run).not.toHaveBeenCalled();
    });
  });

  describe('what a palette lists', () => {
    it('is exactly what would run, in the order it would be tried', () => {
      const { panel, row, field } = tree();
      const registry = new UiShortcutRegistry();
      registry.register({ keys: 'Mod+K', label: 'Palette', run: () => {} });
      registry.register({ keys: 'Delete', label: 'Remove row', scope: panel, run: () => {} });
      registry.register({ keys: 'Mod+P', label: 'Print', when: () => false, run: () => {} });

      expect(registry.active(row).map(binding => binding.label)).toEqual(['Remove row', 'Palette']);
      // Focus in the field: the panel's command is not offered, and
      // neither is the one whose condition is false.
      expect(registry.active(field).map(binding => binding.label)).toEqual(['Palette']);
    });

    it('carries a display string a palette can print', () => {
      const registry = new UiShortcutRegistry();
      registry.register({ keys: 'Mod+Shift+k', label: 'Palette', group: 'View', run: () => {} });

      const [binding] = registry.active(null);
      expect(binding.display).toBe('Ctrl+Shift+K');
      expect(binding.group).toBe('View');
    });
  });

  describe('parsing', () => {
    it('reads modifiers, chords and the plus key itself', () => {
      expect(parseShortcut('Mod+Alt+ArrowUp')).toEqual([
        { key: 'ArrowUp', mod: true, ctrl: false, meta: false, shift: false, alt: true }
      ]);
      expect(parseShortcut('g d').map(step => step.key)).toEqual(['g', 'd']);
      expect(parseShortcut('Mod++')[0].key).toBe('+');
    });

    it('folds a single letter so Mod+K and Mod+k are one shortcut', () => {
      expect(parseShortcut('Mod+K')).toEqual(parseShortcut('Mod+k'));
      expect(formatShortcut(parseShortcut('Mod+k'))).toBe('Ctrl+K');
    });

    it('prints a shortcut the way the platform writes its own', () => {
      expect(formatShortcut(parseShortcut('Mod+Shift+K'), 'mac')).toBe('⇧⌘K');
      expect(formatShortcut(parseShortcut('Ctrl+Alt+Space'), 'mac')).toBe('⌃⌥Space');
      expect(formatShortcut(parseShortcut('g d'), 'mac')).toBe('G D');
      expect(formatShortcut(parseShortcut('Mod+Shift+K'), 'other')).toBe('Ctrl+Shift+K');
      expect(formatShortcut(parseShortcut('Shift+ArrowDown'), 'mac')).toBe('⇧↓');
      expect(formatShortcut(parseShortcut('Shift+ArrowDown'), 'other')).toBe('Shift+↓');
    });

    it('splits a shortcut into key caps, a press at a time', () => {
      expect(shortcutKeyCaps(parseShortcut('Mod+Shift+K'), 'mac')).toEqual([['⇧', '⌘', 'K']]);
      expect(shortcutKeyCaps(parseShortcut('Mod+Shift+K'), 'other')).toEqual([['Ctrl', 'Shift', 'K']]);
      // The plus key is one cap, not a separator.
      expect(shortcutKeyCaps(parseShortcut('Mod++'), 'other')).toEqual([['Ctrl', '+']]);
      expect(shortcutKeyCaps(parseShortcut('g d'), 'mac')).toEqual([['G'], ['D']]);
      expect(shortcutKeyCaps(parseShortcut('ArrowDown'), 'other')).toEqual([['↓']]);
    });

    it('says a shortcut in words a screen reader reads out', () => {
      expect(describeShortcut(parseShortcut('Mod+Shift+K'), 'mac')).toBe('Shift Command K');
      expect(describeShortcut(parseShortcut('Mod+Shift+K'), 'other')).toBe('Control Shift K');
      expect(describeShortcut(parseShortcut('ArrowDown'), 'other')).toBe('Down arrow');
      expect(describeShortcut(parseShortcut('j'), 'other')).toBe('j');
      expect(describeShortcut(parseShortcut('?'), 'mac')).toBe('Question mark');
      expect(describeShortcut(parseShortcut('Mod+\\'), 'mac')).toBe('Command Backslash');
      expect(describeShortcut(parseShortcut('g d'), 'other')).toBe('g then d');
    });
  });
});

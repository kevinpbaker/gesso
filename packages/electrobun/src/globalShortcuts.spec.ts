/** What is let through to Electrobun, and what is said of what is not. A real key is `pnpm check:desktop`'s. */
import { describe, expect, it, vi } from 'vitest';

import { globalShortcuts, type GlobalShortcutsOptions } from './globalShortcuts';

function stand(options: Partial<GlobalShortcutsOptions> = {}) {
  const registered = new Map<string, () => void>();
  const taken = new Set<string>();
  const shortcuts = globalShortcuts({
    GlobalShortcut: {
      register(accelerator, callback) {
        if (taken.has(accelerator)) return false;
        registered.set(accelerator, callback);
        return true;
      },
      unregister: accelerator => registered.delete(accelerator)
    },
    platform: 'win32',
    env: {},
    ...options
  });
  return { shortcuts, registered, taken };
}

describe('globalShortcuts', () => {
  it('calls what was set for the keys', () => {
    const { shortcuts, registered } = stand();
    const run = vi.fn();
    expect(shortcuts.set('open', 'CommandOrControl+Shift+Space', run)).toBeNull();
    registered.get('CommandOrControl+Shift+Space')!();
    expect(run).toHaveBeenCalledTimes(1);
    expect(shortcuts.get('open')).toBe('CommandOrControl+Shift+Space');
  });

  it.each([
    // Electrobun drops the modifier it does not know, and takes L from every application.
    ['Cntrl+L', "'Cntrl' in Cntrl+L is not a modifier."],
    // On Linux this one ends the application.
    ['Control+Shift+foo', "'foo' in Control+Shift+foo is not a key a global shortcut can have."],
    ['Control+F21', "'f21' in Control+F21 is not a key a global shortcut can have."],
    ['Control+', "'' in Control+ is not a key a global shortcut can have."],
    ['K', 'K is what a person types: it needs Control, Alt, Command or Super.'],
    ['Shift+K', 'Shift+K is what a person types: it needs Control, Alt, Command or Super.']
  ])('refuses %s, saying why, before Electrobun sees it', (accelerator, why) => {
    const { shortcuts, registered } = stand();
    expect(shortcuts.set('open', accelerator, () => {})).toBe(why);
    expect(registered.size).toBe(0);
    expect(shortcuts.get('open')).toBeNull();
  });

  it('takes a function key alone, and a symbol', () => {
    const { shortcuts } = stand();
    expect(shortcuts.set('a', 'F9', () => {})).toBeNull();
    expect(shortcuts.set('b', 'Control+,', () => {})).toBeNull();
  });

  it('moves a shortcut to other keys, and gives the old ones back', () => {
    const { shortcuts, registered } = stand();
    shortcuts.set('open', 'Control+Alt+J', () => {});
    shortcuts.set('open', 'Control+Alt+K', () => {});
    expect([...registered.keys()]).toEqual(['Control+Alt+K']);
  });

  it('leaves a shortcut where it was when the new keys are refused', () => {
    const { shortcuts, registered, taken } = stand();
    const run = vi.fn();
    shortcuts.set('open', 'Control+Alt+J', run);
    taken.add('Control+Alt+K');
    expect(shortcuts.set('open', 'Control+Alt+K', () => {})).toBe(
      'Control+Alt+K was refused: another application or the system has it.'
    );
    expect(shortcuts.get('open')).toBe('Control+Alt+J');
    registered.get('Control+Alt+J')!();
    expect(run).toHaveBeenCalledTimes(1);
  });

  it('knows the same keys however they are spelled', () => {
    const { shortcuts, registered } = stand();
    const second = vi.fn();
    shortcuts.set('open', 'Control+Shift+Return', () => {});
    expect(shortcuts.set('open', 'Shift+Ctrl+enter', second)).toBeNull();
    expect(registered.size).toBe(1);
    registered.get('Control+Shift+Return')!();
    expect(second).toHaveBeenCalledTimes(1);
    expect(shortcuts.set('other', 'CmdOrCtrl+Shift+Enter', () => {})).toBe(
      "CmdOrCtrl+Shift+Enter is set for 'open' already."
    );
  });

  it('tells Command from Control on macOS only', () => {
    const mac = stand({ platform: 'darwin' }).shortcuts;
    mac.set('a', 'Command+Shift+K', () => {});
    expect(mac.set('b', 'Control+Shift+K', () => {})).toBeNull();
    expect(mac.set('c', 'Super+Shift+K', () => {})).toContain("set for 'a' already");
    const linux = stand({ platform: 'linux' }).shortcuts;
    linux.set('a', 'Command+Shift+K', () => {});
    expect(linux.set('b', 'Control+Shift+K', () => {})).toContain("set for 'a' already");
    expect(linux.set('c', 'Super+Shift+K', () => {})).toBeNull();
  });

  it('sets none under Wayland, where they would work only in this application', () => {
    for (const env of [{ XDG_SESSION_TYPE: 'wayland' }, { WAYLAND_DISPLAY: 'wayland-0' }]) {
      const { shortcuts, registered } = stand({ platform: 'linux', env });
      expect(shortcuts.set('open', 'Control+Alt+K', () => {})).toContain('Under Wayland');
      expect(registered.size).toBe(0);
    }
  });

  it('gives every key back when it is disposed', () => {
    const { shortcuts, registered } = stand();
    shortcuts.set('a', 'Control+Alt+J', () => {});
    shortcuts.set('b', 'Control+Alt+K', () => {});
    shortcuts.clear('a');
    expect(registered.size).toBe(1);
    shortcuts.dispose();
    expect(registered.size).toBe(0);
  });
});

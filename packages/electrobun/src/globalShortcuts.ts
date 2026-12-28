/**
 * Shortcuts that work whatever application is in front.
 *
 *   import { GlobalShortcut } from 'electrobun/main';
 *
 *   const shortcuts = globalShortcuts({ GlobalShortcut });
 *   const why = shortcuts.set('open', 'CommandOrControl+Shift+Space', () => app.show());
 *   if (why !== null) console.warn(`No shortcut opens the window: ${why}`);
 *
 * A shortcut has a name, so that the person can choose its keys: set it
 * again with others and it moves, or stays where it was when those are
 * refused.
 *
 * Electrobun's `GlobalShortcut` does the work, and takes what it is given
 * at its word. A modifier it does not know is left out, so `Cntrl+L`
 * takes a bare L from every application on the computer, and on Linux a
 * key it does not know can end this one (`Control+foo` does). So the keys
 * are read here first, and what is wrong with them is said.
 */

/** What is used of Electrobun's `GlobalShortcut`. */
export interface ElectrobunGlobalShortcut {
  register(accelerator: string, callback: () => void): boolean;
  unregister(accelerator: string): boolean;
}

export interface GlobalShortcutsOptions {
  /** `GlobalShortcut` from `electrobun/main`. */
  readonly GlobalShortcut: ElectrobunGlobalShortcut;
  /** `process.platform`, unless a test says otherwise. */
  readonly platform?: string;
  /** `process.env`, unless a test says otherwise. */
  readonly env?: Readonly<Record<string, string | undefined>>;
}

export interface GlobalShortcuts {
  /**
   * Has `run` called when `accelerator` is pressed, in any application.
   *
   * It is modifiers and a key joined by `+`: `CommandOrControl` (Command
   * on macOS, Control elsewhere), `Command`, `Control`, `Alt`, `Shift` or
   * `Super`, then a letter, a digit, `F1` to `F20`, `Space`, `Enter`,
   * `Tab`, `Escape`, `Backspace`, `Delete`, an arrow (`Up`), `Home`,
   * `End`, `PageUp`, `PageDown` or a symbol such as `,`.
   *
   * @returns null once set, else why it was not, in which case a shortcut
   * already set under `name` is as it was.
   */
  set(name: string, accelerator: string, run: () => void): string | null;
  /** The keys set under `name`, as they were given, or null. */
  get(name: string): string | null;
  /** Gives the keys back to the other applications. */
  clear(name: string): void;
  /** Clears them all. An application that quits has no need to. */
  dispose(): void;
}

const MODIFIERS: Readonly<Record<string, string>> = {
  commandorcontrol: 'CommandOrControl',
  cmdorctrl: 'CommandOrControl',
  command: 'Command',
  cmd: 'Command',
  control: 'Control',
  ctrl: 'Control',
  alt: 'Alt',
  option: 'Alt',
  shift: 'Shift',
  super: 'Super',
  meta: 'Super',
  win: 'Super'
};

/** The keys Electrobun knows on all three systems. */
const KEYS =
  /^(?:[a-z0-9]|f(?:[1-9]|1\d|20)|space|return|enter|tab|escape|esc|backspace|delete|up|down|left|right|home|end|pageup|pagedown|[-=[\]\\;',./`])$/;
const SAME_KEY: Readonly<Record<string, string>> = { return: 'enter', esc: 'escape' };

export function globalShortcuts(options: GlobalShortcutsOptions): GlobalShortcuts {
  const { GlobalShortcut } = options;
  const { process } = globalThis as {
    process?: { platform?: string; env?: Record<string, string | undefined> };
  };
  const platform = options.platform ?? process?.platform ?? '';
  const env = options.env ?? process?.env ?? {};
  const set = new Map<string, { accelerator: string; keys: string; run: () => void }>();

  const clear = (name: string): void => {
    const shortcut = set.get(name);
    if (shortcut !== undefined) {
      set.delete(name);
      GlobalShortcut.unregister(shortcut.accelerator);
    }
  };

  return {
    set(name, accelerator, run) {
      const read = readAccelerator(accelerator, platform);
      if ('why' in read) {
        return read.why;
      }
      if (platform === 'linux' && (env.XDG_SESSION_TYPE === 'wayland' || env.WAYLAND_DISPLAY)) {
        return 'Under Wayland an application is not told of keys pressed in another.';
      }
      const { keys } = read;
      const before = set.get(name);
      if (before?.keys === keys) {
        before.run = run;
        return null;
      }
      const other = [...set].find(([, shortcut]) => shortcut.keys === keys);
      if (other !== undefined) {
        return `${accelerator} is set for '${other[0]}' already.`;
      }
      const shortcut = { accelerator, keys, run };
      if (!GlobalShortcut.register(accelerator, () => shortcut.run())) {
        return `${accelerator} was refused: another application or the system has it.`;
      }
      // After the new one is there, so a refusal leaves the old.
      clear(name);
      set.set(name, shortcut);
      return null;
    },
    get: name => set.get(name)?.accelerator ?? null,
    clear,
    dispose() {
      for (const name of set.keys()) {
        clear(name);
      }
    }
  };
}

/** The same text for the same keys, however they were spelled, or what is wrong with them. */
function readAccelerator(accelerator: string, platform: string): { keys: string } | { why: string } {
  const parts = accelerator.split('+');
  const key = parts.pop()!.toLowerCase();
  const modifiers = new Set<string>();
  for (const part of parts) {
    const modifier = MODIFIERS[part.toLowerCase()];
    if (modifier === undefined) {
      return { why: `'${part}' in ${accelerator} is not a modifier.` };
    }
    modifiers.add(samePlatformKey(modifier, platform));
  }
  if (!KEYS.test(key)) {
    return { why: `'${key}' in ${accelerator} is not a key a global shortcut can have.` };
  }
  if (!/^f\d/.test(key) && ![...modifiers].some(modifier => modifier !== 'Shift')) {
    return { why: `${accelerator} is what a person types: it needs Control, Alt, Command or Super.` };
  }
  return { keys: [...[...modifiers].sort(), SAME_KEY[key] ?? key].join('+') };
}

/** What Electrobun makes of a modifier: Command is Control where there is no Command, and Super is Command where there is. */
function samePlatformKey(modifier: string, platform: string): string {
  if (platform === 'darwin') {
    return modifier === 'CommandOrControl' || modifier === 'Super' ? 'Command' : modifier;
  }
  return modifier === 'CommandOrControl' || modifier === 'Command' ? 'Control' : modifier;
}

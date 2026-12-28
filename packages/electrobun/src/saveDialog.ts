/**
 * The operating system's own save dialog, from the main process.
 *
 * Electrobun shows an open dialog (`Utils.openFileDialog`) and has none
 * for saving, so this asks each system for its own:
 *
 *   - **macOS**: `NSSavePanel`, through the Objective-C runtime.
 *   - **Windows**: `GetSaveFileNameW`, from `comdlg32.dll`.
 *   - **Linux**: the desktop portal's `FileChooser.SaveFile`, which GNOME,
 *     KDE and the wlroots desktops answer with their own dialog. With no
 *     portal, `zenity` and then `kdialog`, whichever is installed.
 *
 * Each asks before replacing a file, because the system's dialog does.
 * None of them holds up the main process while it is open: a save
 * dialog can stay up for minutes, and every window's channels are served
 * from the thread this is called on.
 *
 * `electrobunNative({ ffi, writeFile, … })` answers `NativeService.saveFile`
 * with it. Call it yourself for a save that starts in the main process,
 * an export of what only that process holds:
 *
 *   import * as ffi from 'bun:ffi';
 *   const path = await showSaveDialog({ name: 'orders.csv', accept: [{ extensions: ['.csv'] }] }, ffi);
 *   if (path !== null) await replaceFile(path, csv);
 */
import type { NativeFileFilter } from 'gesso-framework';

import type { BunFfi } from './awake';
import { showGetSaveFileName } from './saveDialogWindows';
import { showPortalSave } from './saveDialogPortal';
import { showSavePanel } from './saveDialogMac';

/** What a save dialog opens with. */
export interface SaveDialogOptions {
  /** The file name offered, extension included. A `/` in it, as a document's title may have, becomes `-`. */
  readonly name: string;
  /**
   * The kinds of file it may be saved as. The first is what macOS and
   * Windows add to a name typed without an extension. Linux adds
   * nothing: its dialog has already asked about replacing the name as
   * typed, and a longer one could replace a file nobody was asked about.
   */
  readonly accept?: readonly NativeFileFilter[];
  /** The folder it opens in, as an absolute path. The system's own choice, usually the last one used, without it. */
  readonly startIn?: string;
  /** Electrobun's pointer to the window that asked (`window.ptr`), which the dialog then stays in front of. */
  readonly nativeWindow?: number | bigint | null;
}

/** How a command ended: its exit code and what it printed, or null when it could not be started. */
export type RunDialog = (command: readonly string[]) => Promise<{ code: number; out: string } | null>;

/**
 * Shows the dialog, and resolves with the path chosen, or null when the
 * person cancelled. Rejects, saying why, when no dialog could be shown.
 * It writes nothing.
 *
 * @param ffi The `bun:ffi` module. macOS and Windows need it; Linux without it goes straight to `zenity`.
 * @param platform `process.platform`.
 * @param run Runs `zenity` or `kdialog`. For tests.
 */
export async function showSaveDialog(
  options: SaveDialogOptions,
  ffi?: BunFfi,
  platform: string = (globalThis as { process?: { platform?: string } }).process?.platform ?? '',
  run: RunDialog = runCommand
): Promise<string | null> {
  const asked = { ...options, name: fileName(options.name, platform) };
  if (platform === 'darwin' || platform === 'win32') {
    if (ffi === undefined) {
      throw new Error('A save dialog needs `bun:ffi` here: pass it as `ffi`.');
    }
    return platform === 'darwin' ? showSavePanel(asked, ffi) : showGetSaveFileName(asked, ffi);
  }
  if (ffi !== undefined) {
    const answer = await showPortalSave(asked, ffi);
    if (answer !== undefined) {
      return answer;
    }
  }
  return runSaveCommand(asked, run);
}

/** Whether `showSaveDialog` has anything to try here. */
export function hasSaveDialog(ffi: BunFfi | undefined, platform: string): boolean {
  return ffi !== undefined || (platform !== 'darwin' && platform !== 'win32');
}

/** `name` as a file may be called: no separators, and on Windows none of the characters it refuses. */
function fileName(name: string, platform: string): string {
  // Windows answers a name it refuses by showing nothing at all.
  const refused = platform === 'win32' ? /[<>:"/\\|?*\p{Cc}]/gu : /[/\p{Cc}]/gu;
  return name.replace(refused, '-');
}

/** Without a portal: the dialog GNOME's `zenity` shows, then KDE's `kdialog`. */
async function runSaveCommand(options: SaveDialogOptions, run: RunDialog): Promise<string | null> {
  const at = options.startIn === undefined ? options.name : `${options.startIn.replace(/\/+$/, '')}/${options.name}`;
  const filters = (options.accept ?? []).map(filter => {
    const globs = filter.extensions.map(extension => `*${extension}`).join(' ');
    return `--file-filter=${filter.description ?? globs} | ${globs}`;
  });
  const commands = [
    ['zenity', '--file-selection', '--save', '--confirm-overwrite', '--title=Save', `--filename=${at}`, ...filters],
    // Its filter is spelled one way by KDE 5 and another by KDE 6, so it is given none.
    ['kdialog', '--getsavefilename', at]
  ];
  for (const command of commands) {
    const ended = await run(command);
    // 1 is Cancel for both. Anything else is a dialog that never showed.
    if (ended?.code === 1) {
      return null;
    }
    const path = ended?.code === 0 ? ended.out.replace(/\r?\n$/, '') : '';
    if (path !== '') {
      return path;
    }
  }
  throw new Error('No desktop portal answered, and neither zenity nor kdialog could show a save dialog.');
}

interface Spawned {
  stdout: { setEncoding(encoding: string): void; on(event: 'data', listener: (chunk: string) => void): void } | null;
  on(event: 'error', listener: () => void): void;
  on(event: 'close', listener: (code: number | null) => void): void;
}

/** Runs a command to its end with whatever this runtime has, without holding this thread. */
export const runCommand: RunDialog = async command => {
  const { Bun, process } = globalThis as {
    Bun?: {
      spawn?: (
        command: string[],
        options: object
      ) => { stdout: ReadableStream<Uint8Array>; readonly exited: Promise<number> };
    };
    process?: { getBuiltinModule?: (name: string) => unknown };
  };
  try {
    if (Bun?.spawn !== undefined) {
      const child = Bun.spawn([...command], { stdout: 'pipe', stderr: 'ignore' });
      const out = await new Response(child.stdout).text();
      return { code: await child.exited, out };
    }
    const node = process?.getBuiltinModule?.('node:child_process') as
      | { spawn(file: string, args: readonly string[], options: object): Spawned }
      | undefined;
    if (node === undefined) {
      return null;
    }
    const child = node.spawn(command[0]!, command.slice(1), { stdio: ['ignore', 'pipe', 'ignore'] });
    return await new Promise(resolve => {
      let out = '';
      child.stdout?.setEncoding('utf8');
      child.stdout?.on('data', chunk => (out += chunk));
      child.on('error', () => resolve(null));
      child.on('close', code => resolve({ code: code ?? -1, out }));
    });
  } catch {
    // Not installed.
    return null;
  }
};

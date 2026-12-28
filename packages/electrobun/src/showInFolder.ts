import type { ElectrobunUtils } from './native';
import { runCommand, type RunDialog } from './saveDialog';

export interface ShowInFolderOptions {
  /** `Utils` from `electrobun/main`, for macOS and Windows. */
  readonly Utils: Pick<ElectrobunUtils, 'showItemInFolder'>;
  /** `process.platform`, unless a test says otherwise. */
  readonly platform?: string;
  /** Whether there is anything at a path. For tests. */
  readonly exists?: (path: string) => boolean;
  /** Runs a command. For tests. */
  readonly run?: RunDialog;
}

/** How long the last thing tried on Linux has to fail. It may go on running for as long as the folder is open. */
const FAILS_WITHIN_MS = 2_000;

const FILES = ['org.freedesktop.FileManager1', '/org/freedesktop/FileManager1'] as const;

/**
 * Shows a file or a folder in the system's file manager, chosen among
 * what is beside it: Finder, File Explorer, or the Linux desktop's own.
 *
 *   const why = await showInFolder(path, { Utils });
 *   if (why !== null) console.warn(`Not shown: ${why}`);
 *
 * macOS and Windows go through Electrobun's `Utils.showItemInFolder`,
 * which says nothing of a file that is not there (File Explorer opens
 * another folder), so that is looked at first. On Linux Electrobun 2.0.8
 * only opens the folder, a folder it opens instead of showing, and the
 * path goes through a shell. So there the file manager is asked itself, over
 * `org.freedesktop.FileManager1`, which GNOME's, KDE's, Cinnamon's, MATE's
 * and Xfce's answer; without one the folder it is in is opened.
 *
 * @param path An absolute path.
 * @returns null once the file manager was asked, else why it was not.
 */
export async function showInFolder(path: string, options: ShowInFolderOptions): Promise<string | null> {
  const platform = options.platform ?? (globalThis as { process?: { platform?: string } }).process?.platform ?? '';
  const isAbsolute = platform === 'win32' ? /^([a-z]:)?[\\/]/i.test(path) : path.startsWith('/');
  if (!isAbsolute) {
    return `Not an absolute path: ${path}`;
  }
  if (!(options.exists ?? existsHere)(path)) {
    return `There is nothing at ${path}`;
  }
  if (platform === 'darwin' || platform === 'win32') {
    if (options.Utils.showItemInFolder === undefined) {
      return 'This Electrobun has no showItemInFolder.';
    }
    // File Explorer takes a forward slash for the start of an option.
    options.Utils.showItemInFolder(platform === 'win32' ? path.replaceAll('/', '\\') : path);
    return null;
  }
  const run = options.run ?? runCommand;
  const item = path.length > 1 ? path.replace(/\/+$/, '') : path;
  const uri = fileUri(item);
  const asked = [
    [
      ...['gdbus', 'call', '--session', '--timeout', '10', '--dest', FILES[0], '--object-path', FILES[1]],
      ...['--method', `${FILES[0]}.ShowItems`, `['${uri}']`, '']
    ],
    ['busctl', '--user', 'call', FILES[0], FILES[1], FILES[0], 'ShowItems', 'ass', '1', uri, '']
  ];
  for (const command of asked) {
    if ((await run(command))?.code === 0) {
      return null;
    }
  }
  const folder = fileUri(item.slice(0, item.lastIndexOf('/')) || '/');
  const opened = await Promise.race([
    run(['xdg-open', folder]),
    new Promise<{ code: number }>(resolve => setTimeout(() => resolve({ code: 0 }), FAILS_WITHIN_MS))
  ]);
  return opened?.code === 0 ? null : 'No file manager answered.';
}

/** A path as a `file://` url with nothing left in it that a quoted GVariant or a shell would read. */
function fileUri(path: string): string {
  return `file://${path.split('/').map(encodeURIComponent).join('/').replaceAll("'", '%27')}`;
}

function existsHere(path: string): boolean {
  const process = (globalThis as { process?: { getBuiltinModule?: (name: string) => unknown } }).process;
  const fs = process?.getBuiltinModule?.('node:fs') as { existsSync(path: string): boolean } | undefined;
  return fs === undefined || fs.existsSync(path);
}

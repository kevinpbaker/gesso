/**
 * What an application was doing, kept in a file so that a run after a
 * crash can go on from there.
 *
 * The windows' pages are covered by `createDesktopApp` itself, which
 * loads one again when it dies: everything they show lives in the main
 * process. This is for the main process, whose own end takes all of it.
 * It keeps the windows that are open, with the route each is at, and
 * whatever values the application hands it:
 *
 *   import * as fs from 'node:fs';
 *   import Electrobun, { Utils } from 'electrobun/main';
 *
 *   const session = rememberSession({
 *     file: join(Utils.paths.userData, 'session.json'),
 *     fs,
 *     events: Electrobun.events
 *   });
 *   const draft = new BehaviorSubject(session.kept<string>('draft') ?? '');
 *   session.keep('draft', draft);
 *
 *   const app = createDesktopApp({ session, … });
 *   if (!app.restoreWindows()) app.openWindow();
 *
 * A run that quits says so in the file. One that is killed, throws an
 * error nothing caught, or loses its power has no chance to, and that is
 * how the next one knows. Only then does it hand anything back: after an
 * ordinary quit there is nothing to restore.
 *
 * Nothing here imports `node:fs`, for the reason `rememberWindows` does not.
 */
import type { Observable } from 'rxjs';

import type { RememberWindowsOptions } from './windowMemory';

export interface RememberSessionOptions {
  /**
   * The file it is kept in, in the application's own data folder:
   * `join(Utils.paths.userData, 'session.json')`. The folder is made if
   * it is not there. It holds what `keep` is given as plain text.
   */
  readonly file: string;
  /** Node's `fs`: `import * as fs from 'node:fs'`. */
  readonly fs: RememberWindowsOptions['fs'];
  /**
   * `Electrobun.events`, whose `before-quit` is how the application says
   * it is quitting. Without it, call `end` yourself before you quit.
   */
  readonly events?: {
    on(name: string, handler: (event?: { response?: { allow?: boolean } }) => void): unknown;
  };
  /** Whether a process is running, by its id. For tests. */
  readonly isRunning?: (pid: number) => boolean;
}

export interface DesktopSession {
  /**
   * The last run ended without quitting. True too when what it left is
   * not being restored; see `restoring`.
   */
  readonly crashed: boolean;
  /**
   * What the last run left is being handed back. False after a crash that
   * came within ten seconds of restoring the one before it: what was
   * restored may be what crashes, so this run starts afresh.
   */
  readonly restoring: boolean;
  /**
   * The route each window of the crashed run was at, null for one that
   * was where the application starts. Empty when nothing is being
   * restored. `DesktopApp.restoreWindows` opens them.
   */
  readonly windows: readonly (string | null)[];
  /** What the crashed run last kept under `name`, or undefined when there is nothing to restore. */
  kept<T>(name: string): T | undefined;
  /**
   * Keeps `value`'s latest under `name`, for the next run should this one
   * crash. It has to be plain data: it is written as JSON, at most twice
   * a second, so the last half second can be lost. Returns a function
   * that stops, and forgets it.
   */
  keep(name: string, value: Observable<unknown>): () => void;
  /** Says which windows are open, and where. `createDesktopApp({ session })` calls it. */
  setWindows(routes: readonly (string | null)[]): void;
  /** The application is quitting, and leaves nothing to restore. `events` calls it. */
  end(): void;
}

interface Left {
  pid: number;
  startedAt: number;
  /** This run was restoring, and has not yet run long enough to say that worked. */
  trying: boolean;
  windows: (string | null)[];
  kept: Record<string, unknown>;
}

const WRITE_MS = 500;
/** How long a run that restored something has to last for that to have worked. */
const PROVEN_MS = 10_000;
/** How long after it said it would an application is taken not to have quit. */
const QUIT_MS = 30_000;

export function rememberSession(options: RememberSessionOptions): DesktopSession {
  const { file, fs } = options;
  const last = read(fs, file);
  // Another copy of the application, still running, is no crash. Its file
  // is its own, so this one keeps nothing.
  const shared = last !== null && last.pid !== ownPid() && startedSinceBoot(last) && isRunning(last.pid, options);
  const crashed = last !== null && !shared;
  const restoring = crashed && !last.trying;
  const now: Left = {
    pid: ownPid(),
    startedAt: Date.now(),
    trying: restoring,
    // Until there is something newer, in case this run ends as the last did.
    windows: restoring ? [...last.windows] : [],
    kept: restoring ? { ...last.kept } : {}
  };
  const windows = [...now.windows];
  const kept = { ...now.kept };

  let ended = shared;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let warned = false;
  const write = (left: object): void => {
    try {
      fs.mkdirSync(file.replace(/[\\/][^\\/]*$/, ''), { recursive: true });
      // Written beside it and moved over it, so a crash part way leaves the old one.
      fs.writeFileSync(`${file}.new`, JSON.stringify(left));
      fs.renameSync(`${file}.new`, file);
    } catch (error) {
      if (!warned) {
        warned = true;
        console.warn(`Nothing will be restored after a crash: ${String(error)}`);
      }
    }
  };
  const save = (): void => {
    clearTimeout(timer);
    timer = undefined;
    if (!ended) {
      write({ version: 1, ...now });
    }
  };
  const saveSoon = (): void => {
    if (!ended) {
      timer ??= setTimeout(save, WRITE_MS);
    }
  };

  // At once, because a run that crashes as it starts has crashed too.
  save();
  if (now.trying) {
    setTimeout(() => {
      now.trying = false;
      saveSoon();
    }, PROVEN_MS);
  }

  const end = (): void => {
    if (!ended) {
      ended = true;
      clearTimeout(timer);
      timer = undefined;
      write({});
    }
  };
  options.events?.on('before-quit', event => {
    if (ended) {
      return;
    }
    end();
    const goOn = (): void => {
      ended = false;
      save();
    };
    // Another listener may refuse the quit, and an update that cannot be
    // put in place leaves the application open. Either way the run goes on.
    setTimeout(() => {
      if (event?.response?.allow === false) {
        goOn();
      } else {
        setTimeout(goOn, QUIT_MS);
      }
    }, 0);
  });

  return {
    crashed,
    restoring,
    windows,
    kept: <T>(name: string) => (Object.hasOwn(kept, name) ? (kept[name] as T) : undefined),
    keep(name, value) {
      const subscription = value.subscribe(latest => {
        now.kept[name] = latest;
        saveSoon();
      });
      return () => {
        subscription.unsubscribe();
        delete now.kept[name];
        saveSoon();
      };
    },
    setWindows(routes) {
      now.windows = [...routes];
      saveSoon();
    },
    end
  };
}

interface Processes {
  pid?: number;
  kill?(pid: number, signal: 0): unknown;
  getBuiltinModule?(name: string): unknown;
}
const processes = (): Processes => (globalThis as { process?: Processes }).process ?? {};
const ownPid = (): number => processes().pid ?? 0;

function isRunning(pid: number, options: RememberSessionOptions): boolean {
  if (options.isRunning !== undefined) {
    return options.isRunning(pid);
  }
  try {
    // Signal 0 sends nothing, and fails when there is nobody to send it to.
    const process = processes();
    process.kill?.(pid, 0);
    return process.kill !== undefined;
  } catch (error) {
    // There, and someone else's.
    return (error as { code?: unknown }).code === 'EPERM';
  }
}

/** Whether a run can still be going: after a restart its process id belongs to something else. */
function startedSinceBoot(run: Left): boolean {
  try {
    const os = processes().getBuiltinModule?.('node:os') as { uptime(): number } | undefined;
    return os === undefined || run.startedAt > Date.now() - os.uptime() * 1000;
  } catch {
    return true;
  }
}

/** What the last run left, or null when it quit, or there was none. */
function read(fs: RememberSessionOptions['fs'], file: string): Left | null {
  let left: Partial<Left> | null = null;
  try {
    left = JSON.parse(fs.readFileSync(file, 'utf8')) as Partial<Left> | null;
  } catch {
    // Not there yet, or not JSON.
  }
  if (typeof left?.pid !== 'number' || typeof left.startedAt !== 'number') {
    return null;
  }
  const { pid, startedAt, trying, windows, kept } = left;
  return {
    pid,
    startedAt,
    trying: trying === true,
    windows: Array.isArray(windows) ? windows.map(route => (typeof route === 'string' ? route : null)) : [],
    kept: typeof kept === 'object' && kept !== null ? kept : {}
  };
}

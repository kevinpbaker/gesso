import type { ShowMessageBox } from './agent';

/**
 * Electrobun's `Updater`, as far as `keepUpToDate` uses it.
 *
 * Passed in rather than imported for the reason `messageBoxConfirm`
 * takes `Utils.showMessageBox`: Electrobun is projected into a project
 * by Hutch, not installed, so this package cannot import it. The call
 * site is `keepUpToDate(Updater, …)` with `Updater` from
 * `electrobun/main`.
 */
export interface DesktopUpdater {
  getLocalInfo(): Promise<{ version: string; channel: string; baseUrl?: string }>;
  checkForUpdate(): Promise<{ updateAvailable: boolean; version?: string; error?: string }>;
  downloadUpdate(): Promise<unknown>;
  updateInfo(): { version?: string; updateReady?: boolean; error?: string };
  applyUpdate(): Promise<unknown>;
}

/** What one check came to. */
export type UpdateOutcome =
  /** A development build, or a build with no `release.baseUrl`: there is nowhere to update from. */
  | 'disabled'
  /** The newest release on this build's channel is the one running. */
  | 'current'
  /** A release was found and downloaded, and the person chose to restart later. */
  | 'declined'
  /** The person agreed, and Electrobun is replacing the application and restarting it. */
  | 'applying'
  /** Something on the way failed; `onError` has been told what. */
  | 'failed'
  /** A check was already running, so this one did not start another. */
  | 'busy';

/** The release the person is asked about. */
export interface AvailableUpdate {
  /** The version running now. */
  current: string;
  /** The version downloaded and ready to apply. */
  next: string;
  /** `stable` or `canary`. */
  channel: string;
}

export interface KeepUpToDateOptions {
  /**
   * Asks the person whether to restart into the downloaded release now.
   * Resolves true to restart. `messageBoxRestart` asks with the
   * operating system's own dialog.
   *
   * Never asked before the release is downloaded, so a yes restarts at
   * once rather than after a wait the person did not agree to.
   */
  ask: (update: AvailableUpdate) => Promise<boolean>;
  /** How long after starting to look first, in milliseconds. Default ten seconds, to stay out of the first window's way. */
  firstAfter?: number;
  /** How often to look again while the application runs, in milliseconds. Default six hours. 0 looks only once. */
  every?: number;
  /** Told about a failed check, download or apply. Default `console.warn`. A failure never throws out of a timer. */
  onError?: (error: unknown) => void;
  /** For tests. Default the global `setTimeout` and `clearTimeout`. */
  timers?: {
    set: (run: () => void, ms: number) => unknown;
    clear: (handle: unknown) => void;
  };
}

export interface UpdateKeeper {
  /** Looks now, as a "Check for Updates…" menu item would, and says what it came to. */
  checkNow(): Promise<UpdateOutcome>;
  /** Stops looking. A check already running finishes. */
  stop(): void;
}

const SECOND = 1000;
const HOUR = 60 * 60 * SECOND;

/**
 * Keeps a released application on the newest release of its channel.
 *
 * Electrobun's updater does nothing until asked: configuring
 * `release.baseUrl` makes updates possible, not automatic. This is the
 * asking. It looks shortly after launch and then every few hours,
 * downloads a newer release in the background (a binary patch when one
 * chains from this build, the whole archive otherwise), and only then
 * asks the person whether to restart into it. A person who says later
 * is not asked about that release again in this run of the
 * application; the next launch, or the next newer release, asks again.
 *
 *   import { Updater, Utils } from 'electrobun/main';
 *   keepUpToDate(Updater, { ask: messageBoxRestart(Utils.showMessageBox, 'Notes') });
 *
 * A development build (channel `dev`) and a build with no
 * `release.baseUrl` have nowhere to update from, and every check on
 * them is `'disabled'` without touching the network.
 *
 * Applying goes through Electrobun's `before-quit` handlers, so a
 * window with unsaved work can still veto the restart.
 */
export function keepUpToDate(updater: DesktopUpdater, options: KeepUpToDateOptions): UpdateKeeper {
  const timers = options.timers ?? {
    set: (run: () => void, ms: number) => setTimeout(run, ms),
    clear: (handle: unknown) => clearTimeout(handle as ReturnType<typeof setTimeout>)
  };
  const every = options.every ?? 6 * HOUR;
  const onError = options.onError ?? ((error: unknown) => console.warn('Update check failed:', error));

  let running: Promise<UpdateOutcome> | null = null;
  let timer: unknown = null;
  let stopped = false;
  /** The versions the person said later to, this run. */
  const declined = new Set<string>();

  async function check(): Promise<UpdateOutcome> {
    const local = await updater.getLocalInfo();
    if (local.channel === 'dev' || !local.baseUrl) return 'disabled';

    const found = await updater.checkForUpdate();
    if (found.error) throw new Error(found.error);
    if (!found.updateAvailable) return 'current';
    // Already downloaded and turned down this run: neither fetch it again nor ask again.
    if (found.version !== undefined && declined.has(found.version)) return 'declined';

    await updater.downloadUpdate();
    const info = updater.updateInfo();
    if (info.error) throw new Error(info.error);
    if (!info.updateReady) throw new Error('The update downloaded but is not ready to apply.');

    const next = info.version ?? found.version ?? 'a newer version';
    if (declined.has(next)) return 'declined';
    const yes = await options.ask({ current: local.version, next, channel: local.channel });
    if (!yes) {
      declined.add(next);
      return 'declined';
    }
    await updater.applyUpdate();
    return 'applying';
  }

  function checkNow(): Promise<UpdateOutcome> {
    if (running) return Promise.resolve('busy');
    running = check()
      .catch((error: unknown) => {
        onError(error);
        return 'failed' as const;
      })
      .finally(() => {
        running = null;
      });
    return running;
  }

  function schedule(ms: number): void {
    if (stopped) return;
    timer = timers.set(() => {
      timer = null;
      void checkNow().then(outcome => {
        // Nothing to look for in a dev build, and nothing left to do once applying.
        if (outcome !== 'disabled' && outcome !== 'applying' && every > 0) schedule(every);
      });
    }, ms);
  }

  schedule(options.firstAfter ?? 10 * SECOND);

  return {
    checkNow,
    stop() {
      stopped = true;
      if (timer !== null) timers.clear(timer);
      timer = null;
    }
  };
}

/**
 * An `ask` for `keepUpToDate` that asks with the operating system's own dialog.
 *
 * Later is the first button, for the reason Decline is first in
 * `messageBoxConfirm`: macOS makes the first button the default
 * whatever `defaultId` says, and a restart nobody meant to agree to
 * loses whatever was on screen. Enter, Escape and closing the dialog
 * all mean later.
 *
 * @param showMessageBox Electrobun's `Utils.showMessageBox`.
 * @param appName The application's name, as the person knows it.
 */
export function messageBoxRestart(
  showMessageBox: ShowMessageBox,
  appName: string
): (update: AvailableUpdate) => Promise<boolean> {
  return async update => {
    const { response } = await showMessageBox({
      type: 'info',
      title: `${appName} ${update.next} is ready`,
      message: `${appName} ${update.next} is ready to install. You have ${update.current}.\n\nRestart ${appName} now to use it?`,
      buttons: ['Later', 'Restart now'],
      defaultId: 0,
      cancelId: 0
    });
    return response === 1;
  };
}

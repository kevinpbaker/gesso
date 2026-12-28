import type { BunFfi } from './awake';
import { showLauncherCount } from './badgeLinux';
import { showOverlayIcon } from './badgeWindows';
import { defaultRun } from './systemAppearance';

export interface BadgeOptions {
  /** `Dock` from `electrobun/main`, for macOS. */
  readonly Dock?: { setBadge(label: string): unknown };
  /** The `bun:ffi` module, for Windows and Linux, where Electrobun has no badge. */
  readonly ffi?: BunFfi;
  /**
   * The name of the application's desktop entry on Linux,
   * `juniper-stock.desktop`, by which a panel knows whose count it is.
   * Without it, the one that starts this application is looked for.
   */
  readonly desktopFile?: string;
  /** `process.platform`, unless a test says otherwise. */
  readonly platform?: string;
  /** Runs a command: its output, or null when it failed. For tests. */
  readonly run?: (command: readonly string[]) => string | null;
}

/** Whether `showBadge` has anything to try here. */
export function hasBadge(options: BadgeOptions, platform: string): boolean {
  return platform === 'darwin' ? options.Dock !== undefined : options.ffi !== undefined;
}

/**
 * Puts a count on the application's icon, or takes it off with 0 or null.
 *
 * `createDesktopApp` calls it for `app.setBadge` and for a screen's
 * `NativeService.setBadge`, and again for a window opened later.
 *
 *   - macOS: the Dock's own badge. It shows only while the person lets
 *     the application badge its icon, which goes with notifications.
 *   - Windows: a small icon over the taskbar button of each of `windows`.
 *     The taskbar has no count of its own for an application that did not
 *     come from the Store, so the number is drawn here.
 *   - Linux: the count KDE's panel, Ubuntu's dock and Dash to Dock show on
 *     an application that is installed. Plain GNOME has nowhere for one,
 *     and nothing says so.
 *
 * @param windows Electrobun's pointers to the open windows.
 * @returns null once the system was told, else why it was not.
 */
export function showBadge(
  count: number | null,
  windows: readonly (number | bigint)[],
  options: BadgeOptions
): string | null {
  const platform = options.platform ?? (globalThis as { process?: { platform?: string } }).process?.platform ?? '';
  const shown = Math.max(0, Math.floor(count ?? 0) || 0);
  if (platform === 'darwin') {
    if (options.Dock === undefined) {
      return "A badge needs Electrobun's `Dock` here: pass it to electrobunNative.";
    }
    return options.Dock.setBadge(shown === 0 ? '' : String(shown)) === false ? 'The Dock took no badge.' : null;
  }
  if (options.ffi === undefined) {
    return 'A badge needs `bun:ffi` here: pass it to electrobunNative as `ffi`.';
  }
  return platform === 'win32'
    ? showOverlayIcon(shown, windows, options.ffi)
    : showLauncherCount(shown, options.desktopFile, options.ffi, options.run ?? defaultRun());
}

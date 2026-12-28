/**
 * An icon in the menu bar (macOS), the notification area (Windows) or
 * the panel (Linux), with a menu that follows the application's state.
 *
 *   import * as ffi from 'bun:ffi';
 *   import { Tray } from 'electrobun/main';
 *
 *   const tray = desktopTray({
 *     Tray,
 *     ffi,
 *     title: 'Juniper Stock',
 *     image: 'views://assets/tray.png',
 *     icon: 'views://assets/tray.ico',
 *     menu: paused.pipe(
 *       map(on => [
 *         { label: 'Open Juniper Stock', action: 'open' },
 *         { label: 'Pause syncing', action: 'pause', checked: on },
 *         { type: 'divider' },
 *         { label: 'Quit', action: 'quit' }
 *       ])
 *     ),
 *     onAction: action => {
 *       if (action === 'open') app.show();
 *       if (action === 'pause') paused.next(!paused.value);
 *       if (action === 'quit') process.exit(0);
 *     }
 *   });
 *
 * The icon opens the menu, however it is clicked, on every system: with
 * a menu set, macOS and Windows give the application no click of its
 * own, and Linux never does. So there is nothing here for one, and what
 * a click would have done is the menu's first item.
 *
 * It is Electrobun's `Tray`, passed in for the reason `createDesktopApp`
 * is given `open`. What this adds is what each system wants of it.
 */
import { isObservable, of, type Observable } from 'rxjs';

import type { BunFfi } from './awake';
import { defaultRun } from './systemAppearance';
import { makeTrayMenuAnswer } from './trayMenuWindows';

/** One item of a tray's menu. */
export type TrayMenuItem =
  | { readonly type: 'divider' }
  | {
      readonly label: string;
      /** What `onAction` hears when it is chosen. An item without one, and with no submenu, is only read. */
      readonly action?: string;
      readonly enabled?: boolean;
      readonly checked?: boolean;
      readonly submenu?: readonly TrayMenuItem[];
    };

/** What is used of Electrobun's `Tray`. */
export interface ElectrobunTray {
  /** False when the system gave it no place. */
  readonly visible: boolean;
  setMenu(menu: ElectrobunTrayItem[]): unknown;
  on(name: 'tray-clicked', handler: (event: unknown) => void): unknown;
  remove(): unknown;
}

/** A menu item in the shape Electrobun's `Tray.setMenu` takes. */
export type ElectrobunTrayItem =
  | { type: 'divider' }
  | {
      type: 'normal';
      label: string;
      action?: string;
      enabled?: boolean;
      checked?: boolean;
      submenu?: ElectrobunTrayItem[];
    };

export interface DesktopTrayOptions {
  /** `Tray` from `electrobun/main`. */
  readonly Tray: new (options: {
    title?: string;
    image?: string;
    template?: boolean;
    width?: number;
    height?: number;
  }) => ElectrobunTray;
  /**
   * The `bun:ffi` module. On Windows, Electrobun 2.0.8 does not hear what
   * is chosen from a tray's menu, and with it this puts that right.
   */
  readonly ffi: BunFfi;
  /**
   * The application's name. Windows shows it over the icon and Linux
   * gives it to assistive technology. macOS would write it in the menu
   * bar beside the image, so there it is used only without one.
   */
  readonly title: string;
  /** A PNG, as a `views://` url or an absolute path. Without one Linux and Windows show an icon of their own. */
  readonly image?: string;
  /** The same as an `.ico`, for Windows, which loads nothing else here. */
  readonly icon?: string;
  /**
   * Whether macOS may draw the image in the menu bar's own colour, using
   * only its alpha, as it does its own icons. Default true; false for an
   * image whose colours matter.
   */
  readonly template?: boolean;
  /** The width and height the image is shown at, in points. Default 16. */
  readonly size?: number;
  /** The menu, or the menu as it changes. */
  readonly menu: readonly TrayMenuItem[] | Observable<readonly TrayMenuItem[]>;
  /** An item was chosen. It runs in the main process, with or without a window open. */
  readonly onAction: (action: string) => void;
  /** `process.platform`, unless a test says otherwise. */
  readonly platform?: string;
  /** Runs a command: its output, or null when it failed. For tests. */
  readonly run?: (command: readonly string[]) => string | null;
}

export interface DesktopTray {
  /**
   * Whether the person can see it. Ask before going on without a window:
   *
   *   onLastWindowClosed: () => {
   *     if (!tray.shown) process.exit(0);
   *   }
   *
   * A Linux desktop may have nowhere to show one, GNOME without its
   * AppIndicator extension among them, and an application that has closed
   * its windows into a tray nobody can see can only be killed. It is
   * asked afresh each time, since the person can turn one on.
   */
  readonly shown: boolean;
  /** Takes the icon away. */
  remove(): void;
}

export function desktopTray(options: DesktopTrayOptions): DesktopTray {
  const platform = options.platform ?? (globalThis as { process?: { platform?: string } }).process?.platform ?? '';
  const image = platform === 'win32' ? options.icon : options.image;
  const size = options.size ?? 16;
  const tray = new options.Tray({
    title: platform === 'darwin' && image !== undefined ? '' : options.title,
    template: options.template ?? true,
    width: size,
    height: size,
    ...(image === undefined ? {} : { image })
  });
  let removed = false;

  // Before the menu, whose first item may be chosen at once.
  tray.on('tray-clicked', event => {
    const action = (event as { data?: { action?: unknown } } | null)?.data?.action;
    // An empty one is a click on the icon itself, which only a tray with no menu yet reports.
    if (!removed && typeof action === 'string' && action !== '') {
      options.onAction(action);
    }
  });
  let set = '';
  const menu = (isObservable(options.menu) ? options.menu : of(options.menu)).subscribe(items => {
    const next = items.map(toElectrobunItem);
    // Setting a menu closes it on Linux if it is open, so one that has not changed is not set.
    const now = JSON.stringify(next);
    if (now !== set) {
      set = now;
      tray.setMenu(next);
      if (platform === 'win32') {
        makeTrayMenuAnswer(
          next.map(item => (item.type === 'divider' ? null : item.label)),
          options.ffi
        );
      }
    }
  });

  return {
    get shown() {
      return !removed && tray.visible && (platform !== 'linux' || hasTrayHost(options.run ?? defaultRun()));
    },
    remove() {
      if (!removed) {
        removed = true;
        menu.unsubscribe();
        tray.remove();
      }
    }
  };
}

function toElectrobunItem(item: TrayMenuItem): ElectrobunTrayItem {
  if ('type' in item) {
    return { type: 'divider' };
  }
  const { label, action, checked, submenu } = item;
  return {
    type: 'normal',
    label,
    // An item that does nothing looks like one that would.
    enabled: item.enabled ?? (action !== undefined || submenu !== undefined),
    ...(action === undefined ? {} : { action }),
    ...(checked === undefined ? {} : { checked }),
    ...(submenu === undefined ? {} : { submenu: submenu.map(toElectrobunItem) })
  };
}

/** Whether this Linux desktop has something that shows tray icons, by the name they all register under. */
function hasTrayHost(run: (command: readonly string[]) => string | null): boolean {
  const watcher = ['org.kde.StatusNotifierWatcher', '/StatusNotifierWatcher'] as const;
  const answer =
    run([
      ...['gdbus', 'call', '--session', '--dest', watcher[0], '--object-path', watcher[1]],
      ...['--method', 'org.freedesktop.DBus.Properties.Get', watcher[0], 'IsStatusNotifierHostRegistered']
    ]) ?? run(['busctl', '--user', 'get-property', ...watcher, watcher[0], 'IsStatusNotifierHostRegistered']);
  return answer !== null && /\btrue\b/.test(answer);
}

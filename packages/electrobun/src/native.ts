/**
 * `NativeService` answered by Electrobun, in the main process.
 *
 * The page asks through its bridge (`bridge.native`), the window's host
 * hands the request here, and this calls Electrobun: a file dialog, the
 * clipboard, a notification, the application menu, a context menu. Its
 * events (a menu item chosen, a url the operating system opened the
 * application at) go the other way, to a window.
 *
 * Nothing here imports Electrobun, for the reason `createDesktopApp`
 * does not: the SDK is projected into a project, not installed where a
 * package could reach it. The application passes in the few objects
 * this uses, which are one line at the call site:
 *
 *   import Electrobun, { ApplicationMenu, ContextMenu, Utils } from 'electrobun/main';
 *   const native = electrobunNative({
 *     Utils, ApplicationMenu, ContextMenu, events: Electrobun.events,
 *     readFile: path => Bun.file(path).bytes(),
 *     writeFile: replaceFile,
 *     ffi
 *   });
 *   createDesktopApp({ native, … });
 *
 * Every shape below is the part of Electrobun's API this calls, typed
 * as narrowly as that, so a test can stand in for it and a change in
 * the SDK shows up as a type error at the call site.
 */
import {
  nativeResult,
  nativeUnsupported,
  type NativeCapabilities,
  type NativeEvent,
  type NativeFile,
  type NativeMenuItem,
  type NativeRequest,
  type NativeResult
} from 'gesso-framework';

import type { BunFfi } from './awake';
import { hasBadge, showBadge, type BadgeOptions } from './badge';
import { dragFiles, hasDragFiles, readyToDragFiles } from './dragFiles';
import { replaceFile, replaceFileWith, replaceModules } from './replaceFile';
import { hasSaveDialog, showSaveDialog } from './saveDialog';
import { showInFolder, type ShowInFolderOptions } from './showInFolder';
import { fileStage, stageModules } from './stageFiles';

/** The `Utils` functions this calls, as `electrobun/main` exports them. */
export interface ElectrobunUtils {
  openFileDialog(options: {
    startingFolder?: string;
    allowedFileTypes?: string;
    canChooseFiles?: boolean;
    canChooseDirectory?: boolean;
    allowsMultipleSelection?: boolean;
  }): Promise<string[]>;
  clipboardWriteText(text: string): unknown;
  clipboardReadText(): string | null | undefined;
  clipboardWriteImage?(png: Uint8Array): unknown;
  clipboardReadImage?(): Uint8Array | null | undefined;
  showNotification(options: { title: string; subtitle?: string; body?: string; silent?: boolean }): unknown;
  showItemInFolder?(path: string): unknown;
}

/** One menu item, in the shape Electrobun's menus take. */
export type ElectrobunMenuItem =
  | { type: 'divider' }
  | {
      label?: string;
      action?: string;
      role?: string;
      accelerator?: string;
      enabled?: boolean;
      checked?: boolean;
      submenu?: ElectrobunMenuItem[];
    };

/** What `electrobunNative` is given: the parts of Electrobun it calls. */
export interface ElectrobunNativeOptions {
  readonly Utils: ElectrobunUtils;
  /** `ApplicationMenu` from `electrobun/main`. Without it, `setMenu` is unsupported. */
  readonly ApplicationMenu?: { setApplicationMenu(menu: ElectrobunMenuItem[]): unknown };
  /** `ContextMenu` from `electrobun/main`. Without it, `contextMenu` is unsupported. */
  readonly ContextMenu?: { showContextMenu(menu: ElectrobunMenuItem[]): unknown };
  /**
   * `Electrobun.events`, for menu clicks and `open-url`. Without it no
   * menu item reports a click and no deep link arrives.
   */
  readonly events?: { on(name: string, handler: (event: { data?: unknown }) => void): unknown };
  /**
   * Reads a picked file: `path => Bun.file(path).bytes()`. Without it a
   * picked file comes with its path and no bytes, as `read: false` asks.
   */
  readonly readFile?: (path: string) => Promise<Uint8Array>;
  /**
   * Writes a file the person chose to save: `replaceFile`, from this
   * package. Without it a save that carries bytes is unsupported, before
   * anyone is asked where.
   *
   * One of your own, such as `(path, bytes) => Bun.write(path, bytes)`,
   * is given a new file beside the one chosen, with the same extension,
   * and what it writes is then moved over that one, so a save that fails
   * leaves the old file as it was. Return its promise. Where the file was
   * saved is in what `saveFile` resolves with, not in this `path`.
   */
  readonly writeFile?: (path: string, bytes: Uint8Array) => unknown;
  /**
   * The `bun:ffi` module, for the save dialog, which Electrobun does not
   * have; see `showSaveDialog`. Without it there is none on macOS and
   * Windows, and Linux needs `zenity` or `kdialog` installed. A badge on
   * Windows and Linux needs it too, and so do files dragged out of the
   * window on macOS and Windows.
   */
  readonly ffi?: BunFfi;
  /** `Dock` from `electrobun/main`, for a badge on macOS. Without it there is none there. */
  readonly Dock?: BadgeOptions['Dock'];
  /** The name of the application's desktop entry on Linux, for its badge; see `BadgeOptions.desktopFile`. */
  readonly desktopFile?: string;
  /** Shows the save dialog in place of `showSaveDialog`. For tests, or a dialog of your own. */
  readonly saveDialog?: typeof showSaveDialog;
  /** Shows a file in its folder in place of `showInFolder`. For tests. */
  readonly showInFolder?: (path: string, options: ShowInFolderOptions) => Promise<string | null>;
  /** Puts files on disk in place of `fileStage`, and drags them in place of `dragFiles`. For tests. */
  readonly stageFiles?: ReturnType<typeof fileStage>;
  readonly dragFiles?: typeof dragFiles;
  /** `process.platform`. Defaults to it where there is a `process`. */
  readonly platform?: string;
  /**
   * The menu every macOS application is expected to have, put around an
   * application's own by `setMenu`, so ⌘C and ⌘V keep working whatever
   * it sets. Default `standardMenu`'s shape around the application's
   * menus; pass `menu => menu` to set exactly what the application says.
   */
  readonly frameMenu?: (menu: ElectrobunMenuItem[]) => ElectrobunMenuItem[];
}

/** What `createDesktopApp({ native })` takes: requests in, events out. */
export interface DesktopNative {
  /** `nativeWindow` is the window that asked, when its transport says; see `DesktopWindowTransport.nativeWindow`. */
  perform(request: NativeRequest, nativeWindow?: number | bigint | null): Promise<NativeResult>;
  /**
   * Puts a count on the application's icon, over `windows` where the icon
   * is each window's own. `app.setBadge` calls it.
   */
  setBadge?(count: number | null, windows: readonly (number | bigint)[]): NativeResult;
  listen(listener: (event: NativeEvent) => void): () => void;
}

/** A context menu's actions carry this prefix and a number, so a click is told from an application menu's. */
const CONTEXT_PREFIX = 'gesso-context:';

const NO_DRAG = nativeUnsupported('Dragging files out needs `bun:ffi` here: pass it to electrobunNative as `ffi`.');

const MEDIA_TYPES: Readonly<Record<string, string>> = {
  txt: 'text/plain',
  md: 'text/markdown',
  csv: 'text/csv',
  json: 'application/json',
  html: 'text/html',
  svg: 'image/svg+xml',
  png: 'image/png',
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  gif: 'image/gif',
  webp: 'image/webp',
  pdf: 'application/pdf',
  zip: 'application/zip'
};

function platformOf(name: string): NativeCapabilities['platform'] {
  return name === 'darwin' ? 'macos' : name === 'win32' ? 'windows' : 'linux';
}

function baseName(path: string): string {
  const parts = path.split(/[\\/]/);
  return parts.filter(part => part.length > 0).at(-1) ?? path;
}

function mediaTypeOf(name: string): string {
  const dot = name.lastIndexOf('.');
  return dot < 0 ? '' : (MEDIA_TYPES[name.slice(dot + 1).toLowerCase()] ?? '');
}

/** The application's menu in Electrobun's shape; context items get `prefix` on their actions. */
export function toElectrobunMenu(items: readonly NativeMenuItem[], prefix = ''): ElectrobunMenuItem[] {
  return items.map(item => {
    if (item.type === 'divider') {
      return { type: 'divider' };
    }
    const out: ElectrobunMenuItem = {};
    if (item.label !== undefined) out.label = item.label;
    if (item.action !== undefined) out.action = prefix + item.action;
    if (item.role !== undefined) out.role = item.role;
    if (item.accelerator !== undefined) out.accelerator = item.accelerator;
    if (item.enabled !== undefined) out.enabled = item.enabled;
    if (item.checked !== undefined) out.checked = item.checked;
    if (item.submenu !== undefined) out.submenu = toElectrobunMenu(item.submenu, prefix);
    return out;
  });
}

/**
 * The application's menus inside the ones macOS expects: the
 * application menu and Edit before, Window after. A menu the
 * application already gave with the same label is not added twice.
 */
export function aroundStandardMenu(appName: string): (menu: ElectrobunMenuItem[]) => ElectrobunMenuItem[] {
  return menu => {
    const has = (label: string): boolean => menu.some(item => 'label' in item && item.label === label);
    const before: ElectrobunMenuItem[] = [
      {
        label: appName,
        submenu: [
          { role: 'about' },
          { type: 'divider' },
          { role: 'hide' },
          { role: 'hideOthers' },
          { role: 'showAll' },
          { type: 'divider' },
          { role: 'quit' }
        ]
      }
    ];
    if (!has('Edit')) {
      before.push({
        label: 'Edit',
        submenu: [
          { role: 'undo' },
          { role: 'redo' },
          { type: 'divider' },
          { role: 'cut' },
          { role: 'copy' },
          { role: 'paste' },
          { role: 'pasteAndMatchStyle' },
          { role: 'delete' },
          { role: 'selectAll' }
        ]
      });
    }
    const after: ElectrobunMenuItem[] = has('Window')
      ? []
      : [
          {
            label: 'Window',
            submenu: [{ role: 'minimize' }, { role: 'zoom' }, { type: 'divider' }, { role: 'bringAllToFront' }]
          }
        ];
    return [...before, ...menu, ...after];
  };
}

/** Writes a file where the person chose, by way of a new one beside it: `replaceFile`, or that around an application's own. */
async function writeChosen(
  path: string,
  bytes: Uint8Array,
  writeFile: NonNullable<ElectrobunNativeOptions['writeFile']>
): Promise<void> {
  const modules = replaceModules();
  if (writeFile === replaceFile || modules === null) {
    await writeFile(path, bytes);
    return;
  }
  await replaceFileWith(path, bytes.length, staged => writeFile(staged, bytes), modules);
}

/** `NativeService` answered with Electrobun's own. See the module comment for wiring. */
export function electrobunNative(options: ElectrobunNativeOptions): DesktopNative {
  const system = options.platform ?? (globalThis as { process?: { platform?: string } }).process?.platform ?? '';
  const platform = platformOf(system);
  const listeners = new Set<(event: NativeEvent) => void>();
  const emit = (event: NativeEvent): void => {
    for (const listener of [...listeners]) {
      listener(event);
    }
  };
  // ASSUMPTION: Electrobun has an application menu on macOS and
  // Windows and none on Linux; `desktop.ts` says the same of the runtime.
  const menuBar = options.ApplicationMenu !== undefined && platform !== 'linux';
  // ASSUMPTION: context menus are as widely available as menus.
  const contextMenu = options.ContextMenu !== undefined && platform !== 'linux';
  const frameMenu =
    options.frameMenu ??
    (platform === 'macos'
      ? aroundStandardMenu('') /* AppKit names the first menu after the app */
      : (menu: ElectrobunMenuItem[]) => menu);

  /** The context menu showing, if any, and how to settle it. */
  let context: { readonly id: number; readonly settle: (action: string | null) => void } | null = null;
  let nextContext = 1;

  const actionOf = (data: unknown): string | null => {
    // ASSUMPTION: a click's `data` carries the item's `action`, as the
    // menu was given it. Electrobun's docs name the event, not its payload.
    const action = (data as { action?: unknown } | null | undefined)?.action;
    return typeof action === 'string' ? action : null;
  };
  options.events?.on('application-menu-clicked', event => {
    const action = actionOf(event.data);
    if (action !== null && !action.startsWith(CONTEXT_PREFIX)) {
      emit({ type: 'menu', action });
    }
  });
  options.events?.on('context-menu-clicked', event => {
    const action = actionOf(event.data);
    if (action === null || context === null || !action.startsWith(CONTEXT_PREFIX)) {
      return;
    }
    const rest = action.slice(CONTEXT_PREFIX.length);
    const colon = rest.indexOf(':');
    if (Number(rest.slice(0, colon)) === context.id) {
      const { settle } = context;
      context = null;
      settle(rest.slice(colon + 1));
    }
  });
  options.events?.on('open-url', event => {
    const url = (event.data as { url?: unknown } | null | undefined)?.url;
    if (typeof url === 'string') {
      emit({ type: 'deepLink', url });
    }
  });

  const capabilities: NativeCapabilities = {
    host: 'desktop',
    platform,
    menuBar,
    contextMenu,
    notifications: true,
    filePaths: true,
    startIn: true,
    saveDialog: options.saveDialog !== undefined || hasSaveDialog(options.ffi, system),
    clipboardImages: options.Utils.clipboardWriteImage !== undefined,
    showInFolder: platform === 'linux' || options.Utils.showItemInFolder !== undefined,
    badge: hasBadge(options, system),
    dragFiles: hasDragFiles(options.ffi, system)
  };
  const setBadge = (count: number | null, windows: readonly (number | bigint)[]): NativeResult => {
    if (!capabilities.badge) {
      return nativeUnsupported(
        `A badge needs electrobunNative to be passed ${platform === 'macos' ? '`Dock`' : '`ffi`'}.`
      );
    }
    const why = showBadge(count, windows, { ...options, platform: system });
    return why === null ? nativeResult('ok') : nativeResult('failed', { error: why });
  };

  const stage = options.stageFiles ?? fileStage(stageModules);

  const pick = async (request: Extract<NativeRequest, { op: 'pick' }>): Promise<NativeResult> => {
    const extensions = request.accept.flatMap(filter => filter.extensions).map(ext => ext.replace(/^\./, ''));
    const chosen = (
      await options.Utils.openFileDialog({
        ...(request.startIn === undefined ? {} : { startingFolder: request.startIn }),
        allowedFileTypes: extensions.length === 0 ? '*' : extensions.join(','),
        canChooseFiles: !request.directory,
        canChooseDirectory: request.directory,
        allowsMultipleSelection: request.multiple
      })
    ).filter(path => path.length > 0);
    if (chosen.length === 0) {
      return nativeResult('cancelled');
    }
    const files = await Promise.all(
      chosen.map(async (path): Promise<NativeFile> => {
        const name = baseName(path);
        const read = request.read && !request.directory && options.readFile !== undefined;
        return {
          name,
          kind: request.directory ? 'directory' : 'file',
          path,
          mediaType: request.directory ? '' : mediaTypeOf(name),
          bytes: read ? await options.readFile!(path) : new Uint8Array()
        };
      })
    );
    return nativeResult('ok', { files });
  };

  const save = async (
    { name, accept, bytes, startIn }: Extract<NativeRequest, { op: 'save' }>,
    nativeWindow: number | bigint | null | undefined
  ): Promise<NativeResult> => {
    if (!capabilities.saveDialog) {
      return nativeUnsupported('A save dialog needs `bun:ffi` here: pass it to electrobunNative as `ffi`.');
    }
    if (bytes !== undefined && options.writeFile === undefined) {
      return nativeUnsupported('Nothing here can write the file: pass electrobunNative a `writeFile`.');
    }
    const path = await (options.saveDialog ?? showSaveDialog)(
      { name, accept, nativeWindow, ...(startIn === undefined ? {} : { startIn }) },
      options.ffi,
      system
    );
    if (path === null) {
      return nativeResult('cancelled');
    }
    if (bytes !== undefined) {
      await writeChosen(path, bytes, options.writeFile!);
    }
    const saved = baseName(path);
    return nativeResult('ok', {
      files: [{ name: saved, kind: 'file', path, mediaType: mediaTypeOf(saved), bytes: new Uint8Array() }]
    });
  };

  const perform = async (request: NativeRequest, nativeWindow?: number | bigint | null): Promise<NativeResult> => {
    switch (request.op) {
      case 'capabilities':
        return nativeResult('ok', { capabilities });
      case 'pick':
        return pick(request);
      case 'save':
        return save(request, nativeWindow);
      case 'clipboardWrite':
        if (request.png !== undefined) {
          if (options.Utils.clipboardWriteImage === undefined) {
            return nativeUnsupported('This Electrobun has no clipboardWriteImage.');
          }
          options.Utils.clipboardWriteImage(request.png);
          // ASSUMPTION: writing the image replaces the text, so the text beside it is not written after it.
          return nativeResult('ok');
        }
        options.Utils.clipboardWriteText(request.text ?? '');
        return nativeResult('ok');
      case 'clipboardRead':
        if (request.kind === 'text') {
          return nativeResult('ok', { text: options.Utils.clipboardReadText() ?? null });
        }
        if (options.Utils.clipboardReadImage === undefined) {
          return nativeUnsupported('This Electrobun has no clipboardReadImage.');
        }
        return nativeResult('ok', { png: options.Utils.clipboardReadImage() ?? null });
      case 'notify': {
        const { title, subtitle, body, silent } = request.notification;
        options.Utils.showNotification({
          title,
          ...(subtitle === undefined ? {} : { subtitle }),
          ...(body === undefined ? {} : { body }),
          ...(silent === undefined ? {} : { silent })
        });
        return nativeResult('ok');
      }
      case 'showInFolder': {
        if (!capabilities.showInFolder) {
          return nativeUnsupported('This Electrobun has no showItemInFolder.');
        }
        const why = await (options.showInFolder ?? showInFolder)(request.path, {
          Utils: options.Utils,
          platform: system
        });
        return why === null ? nativeResult('ok') : nativeResult('failed', { error: why });
      }
      case 'badge':
        return setBadge(request.count, nativeWindow ? [nativeWindow] : []);
      case 'stageFiles': {
        if (!capabilities.dragFiles) {
          return NO_DRAG;
        }
        const paths = stage(request.files);
        readyToDragFiles(system);
        return nativeResult('ok', {
          files: paths.map((path): NativeFile => {
            const name = baseName(path);
            return { name, kind: 'file', path, mediaType: mediaTypeOf(name), bytes: new Uint8Array() };
          })
        });
      }
      case 'dragFiles': {
        if (!capabilities.dragFiles || options.ffi === undefined) {
          return NO_DRAG;
        }
        const effect = await (options.dragFiles ?? dragFiles)(request, nativeWindow, options.ffi, system);
        return effect === null ? nativeResult('ok') : nativeResult('ok', { action: effect });
      }
      case 'print':
        return nativeUnsupported('The window prints for itself: its bridge does not send this here.');
      case 'setMenu':
        if (!menuBar || options.ApplicationMenu === undefined) {
          return nativeUnsupported(
            `There is no application menu bar on ${platform}. Draw NativeService.menu in the app.`
          );
        }
        options.ApplicationMenu.setApplicationMenu(frameMenu(toElectrobunMenu(request.menu)));
        return nativeResult('ok');
      case 'contextMenu': {
        if (!contextMenu || options.ContextMenu === undefined) {
          return nativeUnsupported(`There is no native context menu on ${platform}. Draw one in the app.`);
        }
        // A menu still showing was dismissed: Electrobun says nothing when one closes unchosen.
        context?.settle(null);
        const id = nextContext++;
        const chosen = new Promise<string | null>(resolve => {
          context = { id, settle: resolve };
        });
        options.ContextMenu.showContextMenu(toElectrobunMenu(request.items, `${CONTEXT_PREFIX}${id}:`));
        const action = await chosen;
        return action === null ? nativeResult('cancelled') : nativeResult('ok', { action });
      }
    }
  };

  return {
    perform: (request, nativeWindow) =>
      perform(request, nativeWindow).catch((error: unknown) =>
        nativeResult('failed', { error: error instanceof Error ? error.message : String(error) })
      ),
    setBadge,
    listen(listener) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    }
  };
}

/**
 * The vocabulary of `NativeService`: what an application may ask of
 * the platform it runs on, and what comes back.
 *
 * One vocabulary for every host. A browser tab answers it with the
 * web's own APIs (`browserNativeHost`), and a desktop window answers
 * it with the operating system's, through the process outside the
 * window (`gesso-electrobun`). The application asks the same way on
 * both, and reads `capabilities` for the few places the answer has to
 * differ: a native menu bar the web does not have, a path the web will
 * not give.
 *
 * Everything here is plain data, because it crosses two barriers on a
 * desktop: from the render worker to the page, and from the page to the
 * main process. Bytes are `Uint8Array`, which both of them carry.
 */

/**
 * A kind of file a picker offers. `extensions` include the dot
 * (`.csv`), as `ShellFileType`'s do and for the same reason.
 */
export interface NativeFileFilter {
  readonly description?: string;
  readonly extensions: readonly string[];
}

/** One file, or one folder, somebody picked. */
export interface NativeFile {
  readonly name: string;
  readonly kind: 'file' | 'directory';
  /**
   * Where it is on disk, on a host that says (a desktop: see
   * `NativeCapabilities.filePaths`). Null in a browser, which never does.
   */
  readonly path: string | null;
  /** Empty for a folder, and for a file the host was asked not to read (`read: false`). */
  readonly mediaType: string;
  readonly bytes: Uint8Array;
}

/**
 * What the operating system does with an item it knows by name, as
 * Electrobun's `role` and Electron's before it: the standard Edit
 * menu's items reach whatever has focus, as the keyboard would.
 */
export type NativeMenuRole =
  | 'about'
  | 'quit'
  | 'hide'
  | 'hideOthers'
  | 'showAll'
  | 'undo'
  | 'redo'
  | 'cut'
  | 'copy'
  | 'paste'
  | 'pasteAndMatchStyle'
  | 'delete'
  | 'selectAll'
  | 'minimize'
  | 'zoom'
  | 'bringAllToFront'
  | 'toggleFullScreen';

/**
 * One item of a menu: an application's menu bar, or a context menu.
 *
 * `action` is what `NativeService.actions` emits when the item is
 * chosen: a name the application picks, `'file.open'`, rather than a
 * function, because a function does not cross to the process that owns
 * the menu. An item with a `role` needs none; the system performs it.
 */
export type NativeMenuItem =
  | { readonly type: 'divider' }
  | {
      readonly type?: 'item';
      readonly label?: string;
      readonly action?: string;
      readonly role?: NativeMenuRole;
      /** Electron's spelling, `CommandOrControl+O`, which Electrobun takes too. */
      readonly accelerator?: string;
      /** Default true. */
      readonly enabled?: boolean;
      readonly checked?: boolean;
      readonly submenu?: readonly NativeMenuItem[];
    };

/** What a notification says. Only `title` is required; a platform without a subtitle shows it in the body. */
export interface NativeNotification {
  readonly title: string;
  readonly body?: string;
  readonly subtitle?: string;
  /** Default false. */
  readonly silent?: boolean;
}

/** One thing asked of the platform. */
export type NativeRequest =
  /**
   * Show an open picker, for files or for one folder. `read` false
   * leaves the bytes unread, for an application that only wants paths.
   */
  | {
      readonly op: 'pick';
      readonly directory: boolean;
      readonly multiple: boolean;
      readonly accept: readonly NativeFileFilter[];
      readonly read: boolean;
      /** A desktop's starting folder; a browser ignores it. */
      readonly startIn?: string;
    }
  /**
   * Ask where to save a file, and write `bytes` there. Answered with the
   * file as saved: its name, and on a desktop its path. Without `bytes`
   * a desktop only asks, and the application writes to the path itself;
   * a browser gives no path to write to, and answers `unsupported`.
   */
  | {
      readonly op: 'save';
      /** The name offered, extension included. */
      readonly name: string;
      readonly accept: readonly NativeFileFilter[];
      readonly bytes?: Uint8Array;
      /** A desktop's starting folder; a browser ignores it. */
      readonly startIn?: string;
    }
  /** Put text, a PNG, or both on the clipboard. */
  | { readonly op: 'clipboardWrite'; readonly text?: string; readonly png?: Uint8Array }
  /** Read the clipboard's text or its image. */
  | { readonly op: 'clipboardRead'; readonly kind: 'text' | 'image' }
  /** Show a system notification. */
  | { readonly op: 'notify'; readonly notification: NativeNotification }
  /** Show a file or a folder in the system's file manager, chosen among what is beside it. */
  | { readonly op: 'showInFolder'; readonly path: string }
  /**
   * Have files on disk, ahead of a drag that carries them out of the
   * application. Answered with `files` that have a `path`: one given
   * with `bytes` is written to a folder of the application's own, which
   * is emptied by itself, and one given with a `path` is left where it is.
   */
  | {
      readonly op: 'stageFiles';
      readonly files: readonly { readonly name: string; readonly bytes?: Uint8Array; readonly path?: string }[];
    }
  /**
   * Start the system's own drag of files that are on disk, from the
   * window whose page the pointer is pressed in. Answered once the button
   * is up, with an `action` of `copy` or `none`, or no action
   * where the system does not say. `picture` is a PNG for the pointer to
   * carry, the size to draw it at, and where in it the pointer is. A page's own `dragstart` is where
   * this is asked from; see `dragOut`.
   */
  | {
      readonly op: 'dragFiles';
      readonly paths: readonly string[];
      readonly picture?: {
        readonly png: Uint8Array;
        readonly width: number;
        readonly height: number;
        readonly x: number;
        readonly y: number;
      };
    }
  /** Put a count on the application's icon, or take it off with null. */
  | { readonly op: 'badge'; readonly count: number | null }
  /** Replace the application's menu bar. */
  | { readonly op: 'setMenu'; readonly menu: readonly NativeMenuItem[] }
  /** Show a context menu at the pointer, answered with the action chosen or none. */
  | { readonly op: 'contextMenu'; readonly items: readonly NativeMenuItem[] }
  /**
   * Show the print dialog for pages drawn already, each an SVG file, on
   * paper this size in CSS pixels. Answered once the dialog has been
   * shown: no browser says whether anything was printed.
   */
  | {
      readonly op: 'print';
      readonly pages: readonly string[];
      readonly width: number;
      readonly height: number;
      readonly title?: string;
    }
  /** What this host can do; see `NativeCapabilities`. */
  | { readonly op: 'capabilities' };

/** What the host this application runs in can do natively. */
export interface NativeCapabilities {
  readonly host: 'web' | 'desktop';
  /** `'web'` in a browser, whatever it runs on. */
  readonly platform: 'web' | 'macos' | 'windows' | 'linux';
  /**
   * Whether `setMenu` puts the menu in the platform's own menu bar.
   * Where it does not (a browser, Linux), the application draws the
   * menu itself from `NativeService.menu`, and calls `activate` when an
   * item is chosen; `actions` then emits as it would have.
   */
  readonly menuBar: boolean;
  readonly contextMenu: boolean;
  readonly notifications: boolean;
  /** Whether a picked file comes with its path. */
  readonly filePaths: boolean;
  /** Whether a picker can be told where to start (`startIn`). */
  readonly startIn: boolean;
  /**
   * Whether `save` asks the person where. A browser with no save picker
   * downloads the file instead; a desktop without a dialog saves nothing.
   */
  readonly saveDialog: boolean;
  readonly clipboardImages: boolean;
  /** Whether `showInFolder` can. A browser never can: it has no path to show. */
  readonly showInFolder: boolean;
  /**
   * Whether `setBadge` can. A browser that can shows it on an installed
   * application's icon, and nothing in an ordinary tab.
   */
  readonly badge: boolean;
  /**
   * Whether `stageFiles` and `dragFiles` can: any file can be dragged out
   * of the window. Without them a browser takes one, and not every browser.
   */
  readonly dragFiles: boolean;
}

/**
 * What the platform made of a request.
 *
 * One record with a field per shape of answer, as `ShellFileResult`
 * is. `cancelled` is a person closing a picker or a menu, which is a
 * decision; `denied` is a permission refused; `unsupported` is a host
 * with no way to do it at all.
 */
export interface NativeResult {
  readonly outcome: 'ok' | 'cancelled' | 'denied' | 'unsupported' | 'failed';
  /** What `pick` chose, or the file `save` saved, with no bytes. */
  readonly files: readonly NativeFile[];
  /** What `clipboardRead` of text found. */
  readonly text: string | null;
  /** What `clipboardRead` of an image found: PNG bytes. */
  readonly png: Uint8Array | null;
  /** The action `contextMenu` chose, or what `dragFiles` came to. */
  readonly action: string | null;
  /** What `capabilities` reported. */
  readonly capabilities: NativeCapabilities | null;
  /** Why it did not answer, as a message; null when it did. */
  readonly error: string | null;
}

/** Something the platform says without being asked. */
export type NativeEvent =
  /** A menu bar item with an `action` was chosen. */
  | { readonly type: 'menu'; readonly action: string }
  /**
   * The application was opened at a url: a custom scheme registered
   * with the operating system (`myapp://notes/12`) on a desktop, or a
   * link handed to the page on the web.
   */
  | { readonly type: 'deepLink'; readonly url: string }
  /**
   * What the host can do. Sent by the shell once, as it starts, from
   * the host's answer to `capabilities`; a host's own `listen` need not
   * send it.
   */
  | { readonly type: 'capabilities'; readonly capabilities: NativeCapabilities };

/**
 * Who answers. The page has one: `browserNativeHost` by default, the
 * desktop bridge's `native` in an Electrobun window, or anything else a
 * host is written as.
 */
export interface NativeHost {
  /** Never rejects: a failure is a result with `outcome: 'failed'`. */
  perform(request: NativeRequest): Promise<NativeResult>;
  /** Calls `listener` with each event, until the returned function is called. */
  listen(listener: (event: NativeEvent) => void): () => void;
}

/** A result with every field empty and the given outcome. */
export function nativeResult(
  outcome: NativeResult['outcome'],
  fields: Partial<Omit<NativeResult, 'outcome'>> = {}
): NativeResult {
  return {
    outcome,
    files: [],
    text: null,
    png: null,
    action: null,
    capabilities: null,
    error: null,
    ...fields
  };
}

/** `nativeResult('unsupported')` with the reason. */
export function nativeUnsupported(why: string): NativeResult {
  return nativeResult('unsupported', { error: why });
}

/** What a host that says nothing about itself is assumed to manage: nothing native. */
export const NO_NATIVE_CAPABILITIES: NativeCapabilities = {
  host: 'web',
  platform: 'web',
  menuBar: false,
  contextMenu: false,
  notifications: false,
  filePaths: false,
  startIn: false,
  saveDialog: false,
  clipboardImages: false,
  showInFolder: false,
  badge: false,
  dragFiles: false
};

/**
 * What a shell does with its native host as it starts: passes on every
 * event, and reports the host's capabilities once. Returns what stops it.
 */
export function attachNativeHost(host: NativeHost, emit: (event: NativeEvent) => void): () => void {
  let stopped = false;
  const stop = host.listen(event => {
    if (!stopped) emit(event);
  });
  void host.perform({ op: 'capabilities' }).then(result => {
    if (!stopped && result.capabilities !== null) {
      emit({ type: 'capabilities', capabilities: result.capabilities });
    }
  });
  return () => {
    stopped = true;
    stop();
  };
}

import { Observable, Subject } from 'rxjs';

import { internalState } from '../InternalState';
import type { ReadableCell } from '../Input';
import {
  NO_NATIVE_CAPABILITIES,
  nativeResult,
  type NativeCapabilities,
  type NativeEvent,
  type NativeFile,
  type NativeFileFilter,
  type NativeMenuItem,
  type NativeNotification,
  type NativeRequest,
  type NativeResult
} from './native';

/** How many deep links are kept for an application that has not started listening yet. */
const HELD_DEEP_LINKS = 16;

/**
 * File pickers, menus, the clipboard, notifications and deep links:
 * the platform's services, asked for the same way on the web and on a
 * desktop.
 *
 * A component injects it like any store, and every call goes to
 * whichever host the page has: the browser's own APIs in a tab, the
 * operating system's in an Electrobun window. The application does not
 * name either. Where the answer has to differ (a menu bar the web has
 * not got, a path a browser will not give) `capabilities` says so, and
 * the application decides what to do instead; nothing here pretends.
 *
 *   const native = ctx.inject(NativeService);
 *   native.setMenu([{ label: 'File', submenu: [{ label: 'Open…', action: 'open', accelerator: 'CommandOrControl+O' }] }]);
 *   ctx.effect(native.actions, async action => {
 *     if (action === 'open') {
 *       const [file] = await native.pickFiles({ accept: [{ extensions: ['.md'] }] });
 *       if (file !== undefined) notes.send.open(file.name, new TextDecoder().decode(file.bytes));
 *     }
 *   });
 *
 * Every runtime registers one, like `ShellService`, and its requests go
 * to the shell the same way, held until there is one.
 */
export class NativeService {
  private handler: ((request: { id: number; request: NativeRequest }) => void) | null = null;
  private readonly pending = new Map<number, (result: NativeResult) => void>();
  private nextId = 1;
  private readonly actionSubject = new Subject<string>();
  private readonly linkSubject = new Subject<string>();
  private heldLinks: string[] = [];
  private linkListeners = 0;
  private readonly menuState = internalState<readonly NativeMenuItem[]>([]);
  private readonly capabilityState = internalState<NativeCapabilities>(NO_NATIVE_CAPABILITIES);

  /**
   * What this host can do natively, as the shell reports it when it
   * starts. Nothing native until it has: an application that draws its own menu bar
   * until it hears otherwise never shows a window without one.
   */
  readonly capabilities: ReadableCell<NativeCapabilities> = this.capabilityState;

  /**
   * The menu `setMenu` was last given, for an application that draws
   * its own menu bar where the platform has none
   * (`capabilities.menuBar` false). Its items call `activate`.
   */
  readonly menu: ReadableCell<readonly NativeMenuItem[]> = this.menuState;

  /**
   * The `action` of each menu item chosen: from the platform's menu bar,
   * or from the application's own through `activate`. One stream for
   * both, so the code that answers File › Open is written once.
   */
  readonly actions: Observable<string> = this.actionSubject.asObservable();

  /**
   * Each url the application was opened at from outside: a custom
   * scheme the operating system handed over on a desktop, or a link the
   * page was handed on the web.
   *
   * A link that arrives before anything listens (the one the
   * application was launched with, usually) is kept and given to the
   * first subscriber, rather than lost to start-up order.
   */
  readonly deepLinks: Observable<string> = new Observable<string>(subscriber => {
    this.linkListeners++;
    const held = this.heldLinks;
    this.heldLinks = [];
    for (const url of held) {
      subscriber.next(url);
    }
    const inner = this.linkSubject.subscribe(subscriber);
    return () => {
      this.linkListeners--;
      inner.unsubscribe();
    };
  });

  /** Installed by the runtime; not for applications. */
  setHandler(handler: ((request: { id: number; request: NativeRequest }) => void) | null): void {
    this.handler = handler;
  }

  /** Called by the runtime with the host's answer; not for applications. */
  settle(id: number, result: NativeResult): void {
    const resolve = this.pending.get(id);
    this.pending.delete(id);
    resolve?.(result);
  }

  /** Called by the runtime with something the host said unprompted; not for applications. */
  applyEvent(event: NativeEvent): void {
    if (event.type === 'capabilities') {
      this.capabilityState.value = event.capabilities;
    } else if (event.type === 'menu') {
      this.actionSubject.next(event.action);
    } else if (this.linkListeners > 0) {
      this.linkSubject.next(event.url);
    } else if (this.heldLinks.length < HELD_DEEP_LINKS) {
      this.heldLinks.push(event.url);
    }
  }

  /**
   * Asks the host for one thing, and resolves with what it made of it.
   * Never rejects. With no host at all, the request waits for one,
   * as a `ShellService` request does.
   */
  request(request: NativeRequest): Promise<NativeResult> {
    if (this.handler === null) {
      return Promise.resolve(nativeResult('unsupported', { error: 'No shell is attached to answer native requests.' }));
    }
    const id = this.nextId++;
    return new Promise(resolve => {
      this.pending.set(id, resolve);
      this.handler?.({ id, request });
    });
  }

  /**
   * Shows an open picker and resolves with the files chosen, read; an
   * empty list when the person cancelled. `pick` is the same with the
   * whole result, for an application that tells cancelled from denied.
   */
  async pickFiles(
    options: {
      readonly accept?: readonly NativeFileFilter[];
      readonly multiple?: boolean;
      readonly read?: boolean;
      readonly startIn?: string;
    } = {}
  ): Promise<readonly NativeFile[]> {
    return (await this.pick({ ...options, directory: false })).files;
  }

  /** Shows a folder picker, and resolves with the folder or null. */
  async pickFolder(options: { readonly startIn?: string } = {}): Promise<NativeFile | null> {
    return (await this.pick({ ...options, directory: true })).files[0] ?? null;
  }

  pick(options: {
    readonly directory: boolean;
    readonly accept?: readonly NativeFileFilter[];
    readonly multiple?: boolean;
    readonly read?: boolean;
    readonly startIn?: string;
  }): Promise<NativeResult> {
    return this.request({
      op: 'pick',
      directory: options.directory,
      multiple: options.multiple ?? false,
      accept: options.accept ?? [],
      read: options.read ?? !options.directory,
      ...(options.startIn === undefined ? {} : { startIn: options.startIn })
    });
  }

  /**
   * Asks where to save `contents`, writes them there, and resolves with
   * the whole result, because a save that failed (`failed`, with `error`)
   * must not read as one the person cancelled. `files[0]` is the file as
   * saved: its `path` on a desktop, null in a browser.
   *
   * Without `contents` a desktop only asks, for a file the application's
   * own process writes.
   */
  saveFile(options: {
    readonly name: string;
    readonly contents?: string | Uint8Array;
    readonly accept?: readonly NativeFileFilter[];
    readonly startIn?: string;
  }): Promise<NativeResult> {
    const { name, contents, accept = [], startIn } = options;
    return this.request({
      op: 'save',
      name,
      accept,
      ...(contents === undefined
        ? {}
        : { bytes: typeof contents === 'string' ? new TextEncoder().encode(contents) : contents }),
      ...(startIn === undefined ? {} : { startIn })
    });
  }

  /**
   * Shows the print dialog for a document, from `exportPages`:
   *
   *   await native.print(await exportPages(<Invoice order={order} />));
   *
   * `ok` means the dialog was shown. What the person did with it, no
   * browser says. A macOS desktop window has no dialog to show, and
   * answers `unsupported`.
   */
  print(options: {
    readonly pages: readonly string[];
    /** The paper's size, in CSS pixels. */
    readonly width: number;
    readonly height: number;
    /** What the dialog calls the document, and the name a PDF saved from it is given. */
    readonly title?: string;
  }): Promise<NativeResult> {
    const { pages, width, height, title } = options;
    return this.request({ op: 'print', pages, width, height, ...(title === undefined ? {} : { title }) });
  }

  /** Puts text on the clipboard; resolves true when it is there. */
  async copyText(text: string): Promise<boolean> {
    return (await this.request({ op: 'clipboardWrite', text })).outcome === 'ok';
  }

  /** Puts a PNG on the clipboard, with `text` beside it for a target that takes no images. */
  async copyImage(png: Uint8Array, text?: string): Promise<boolean> {
    return (
      (await this.request({ op: 'clipboardWrite', png, ...(text === undefined ? {} : { text }) })).outcome === 'ok'
    );
  }

  /** The clipboard's text, or null when it has none or may not be read. */
  async readText(): Promise<string | null> {
    return (await this.request({ op: 'clipboardRead', kind: 'text' })).text;
  }

  /** The clipboard's image as PNG bytes, or null. */
  async readImage(): Promise<Uint8Array | null> {
    return (await this.request({ op: 'clipboardRead', kind: 'image' })).png;
  }

  /**
   * Shows a system notification. On the web this asks for permission
   * the first time, which a browser allows only from a click; resolves
   * with the whole result so `denied` can be told from `unsupported`.
   */
  notify(notification: NativeNotification): Promise<NativeResult> {
    return this.request({ op: 'notify', notification });
  }

  /**
   * Shows a file or a folder in the system's file manager: Finder, File
   * Explorer, or the Linux desktop's own. A file this saved or picked
   * has the path on a desktop, and none in a browser:
   *
   *   const { files } = await native.saveFile({ name: 'orders.csv', contents: csv });
   *   if (files[0]?.path) await native.showInFolder(files[0].path);
   *
   * `failed` says why it was not shown: a file that has gone, say.
   */
  showInFolder(path: string): Promise<NativeResult> {
    return this.request({ op: 'showInFolder', path });
  }

  /**
   * Puts a count on the application's icon, in the Dock or the taskbar:
   * the messages nobody has read, the jobs that failed. 0 and null take
   * it off. It belongs to the application and not to the window that
   * asked, so the last count set is the one shown.
   */
  setBadge(count: number | null): Promise<NativeResult> {
    return this.request({ op: 'badge', count });
  }

  /**
   * Sets the application's menu bar. Remembered in `menu` whatever the
   * platform does with it, so an application that draws its own has
   * the same source as one the platform draws.
   */
  setMenu(menu: readonly NativeMenuItem[]): Promise<NativeResult> {
    this.menuState.value = menu;
    return this.request({ op: 'setMenu', menu });
  }

  /**
   * Chooses a menu item's action as the platform's menu bar would: what
   * an application's own menu bar calls. `actions` emits it.
   */
  activate(action: string): void {
    this.actionSubject.next(action);
  }

  /**
   * Shows a context menu at the pointer and resolves with the action
   * chosen, or null for none. Null at once where the host has no native
   * context menu (`capabilities.contextMenu`): draw one in the app.
   */
  async showContextMenu(items: readonly NativeMenuItem[]): Promise<string | null> {
    return (await this.request({ op: 'contextMenu', items })).action;
  }
}

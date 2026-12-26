import { noInsets, type UiInsets } from 'gesso-core';
import { insetsEqual } from 'gesso-core/internal';

import { internalState } from '../InternalState';
import type { UiContrast, UiPointer } from 'gesso-core';
import type { ColorScheme, ColorSchemePreference } from './colorScheme';
import type { ReadableCell } from '../Input';
import type { NativeRequest } from './native';

/**
 * Something only the shell — the thread with a window — can do.
 *
 * The `history` variant is the router's, not a component's: a
 * component navigates through `RouterService`, which turns the
 * navigation into one of these because the address bar is on the other
 * thread. It is here rather than in a protocol of its own because it
 * is the same kind of thing as the other two — a request the render
 * thread cannot serve itself — and `GessoApp` and `WorkerApp` already
 * have exactly one place that answers them.
 */
export type ShellRequest =
  | { type: 'clipboard'; id: number; text: string; image?: Uint8Array }
  | { type: 'clipboardRead'; id: number }
  | { type: 'openUrl'; url: string }
  | { type: 'openRoute'; url: string }
  | { type: 'redirect'; url: string }
  | { type: 'fullscreen'; enter: boolean }
  | { type: 'leaveWarning'; on: boolean }
  | { type: 'title'; title: string }
  | { type: 'findShortcut'; on: boolean }
  | { type: 'colorScheme'; preference: ColorSchemePreference }
  | { type: 'popup'; id: number; url: string; name: string; width: number; height: number }
  | { type: 'storage'; id: number; op: ShellStorageOp; key: string; value?: string }
  | { type: 'file'; id: number; request: ShellFileRequest }
  | { type: 'uiScale'; scale: number }
  /** A platform service (`NativeService`), answered with `settleNative` under `id`. */
  | { type: 'native'; id: number; request: NativeRequest }
  | { type: 'history'; action: 'push' | 'replace'; url: string }
  | { type: 'history'; action: 'back' | 'forward'; url?: undefined };

/**
 * A kind of file a picker offers, as the File System Access API and a
 * file input both understand it.
 *
 * `extensions` include the dot (`.csv`), because that is the form both
 * APIs take and a spelling this layer translated would be one more
 * place for the two to disagree.
 */
export interface ShellFileType {
  readonly description: string;
  readonly mediaType: string;
  readonly extensions: readonly string[];
}

/**
 * What the shell is asked to do with files.
 *
 * `handle` is a number the shell hands out for a file somebody picked
 * — the `FileSystemFileHandle` itself cannot leave the main thread,
 * since nothing that is not plain data crosses the barrier. The shell
 * keeps the handle and remembers it across reloads, so a number from
 * yesterday's session still names yesterday's file.
 */
export type ShellFileRequest =
  /** Show an open picker. */
  | { readonly op: 'open'; readonly accept: readonly ShellFileType[]; readonly multiple: boolean }
  /**
   * Read a file the shell already has a handle to, asking permission
   * again if it lapsed; or, for a folder, ask again and read nothing.
   * `mode` is what a folder is asked for. Default `'read'`.
   */
  | { readonly op: 'reopen'; readonly handle: number; readonly mode?: 'read' | 'readwrite' }
  /**
   * Show a folder picker. The folder is remembered under a number like
   * a file; its contents are read by whoever needs them, with
   * `rememberedDirectory`, in any thread of the page.
   */
  | { readonly op: 'openDirectory'; readonly mode: 'read' | 'readwrite' }
  /**
   * Write a file: to `handle` when given, and otherwise to wherever a
   * save picker says — or, where there is no picker, as a download.
   */
  | {
      readonly op: 'save';
      readonly name: string;
      readonly mediaType: string;
      readonly text: string;
      /**
       * The file's bytes, for one that is not text — a zip, an image.
       * Written instead of `text` when given; bytes cross the barrier
       * as they do on the way in, in `ShellFile.bytes`.
       */
      readonly bytes?: Uint8Array<ArrayBuffer>;
      readonly handle?: number;
      readonly accept: readonly ShellFileType[];
      /**
       * Whether a file saved through the picker joins the recent files
       * and gets a handle to save back to. Absent is true; an export —
       * a picture, a report — is false, so it is not offered for
       * opening as though it were a document.
       */
      readonly remember?: boolean;
    }
  /** The files the shell remembers, most recently used first. */
  | { readonly op: 'recent' }
  /** Stop remembering one. */
  | { readonly op: 'forget'; readonly handle: number };

/** One file the shell read. */
export interface ShellFile {
  readonly name: string;
  readonly mediaType: string;
  readonly lastModified: number;
  readonly bytes: ArrayBuffer;
  /** The shell's number for it, or null where the platform gives none (a file input). */
  readonly handle: number | null;
}

/** A file, or a folder, the shell remembers. */
export interface ShellRecentFile {
  readonly handle: number;
  readonly name: string;
  readonly kind: 'file' | 'directory';
  /** When it was last opened or saved, in epoch milliseconds. */
  readonly used: number;
}

/**
 * What the shell made of a file request.
 *
 * One record with a field per shape of answer, as `ShellStorageResult`
 * is and for the same reason. `cancelled` is its own outcome because a
 * person closing a picker is a decision and not a failure, and an
 * application that reported it as one would be wrong every time.
 * `denied` is a permission refused; `unsupported` is a shell with no
 * way to do it at all.
 */
export interface ShellFileResult {
  readonly outcome: 'ok' | 'cancelled' | 'denied' | 'unsupported' | 'failed';
  /** What `open` and `reopen` read. */
  readonly files: readonly ShellFile[];
  /** The folder `openDirectory` was given, or `reopen` was allowed to use again. */
  readonly directory: { readonly name: string; readonly handle: number } | null;
  /** Where `save` wrote: `'file'` through a handle, `'download'` without one. */
  readonly saved: { readonly name: string; readonly handle: number | null; readonly via: 'file' | 'download' } | null;
  /** What `recent` lists. */
  readonly recent: readonly ShellRecentFile[];
  /** Why it did not answer, as a message; null when it did. */
  readonly error: string | null;
}

/** The four things `localStorage` is asked for; see `ShellStorage`. */
export type ShellStorageOp = 'read' | 'write' | 'remove' | 'keys';

/**
 * What the shell made of a storage request.
 *
 * One record with a field per shape of answer, rather than four reply
 * messages: it is plain data either way, and a single reply keeps the
 * pairing with `id` in one place. `value` is a read's, `keys` is a
 * listing's, and both are empty for a write.
 */
export interface ShellStorageResult {
  readonly outcome: 'ok' | 'denied' | 'full' | 'failed';
  readonly value: string | null;
  readonly keys: readonly string[];
  /** Why it did not answer, as a message; null when it did. */
  readonly error: string | null;
}

/**
 * The shell's services, as a store components can inject.
 *
 * A component in the render worker has no clipboard and no window.
 * Dispatching an action here hands the request to the runtime, which
 * forwards it to whichever host it has: `WorkerApp` posts it to the
 * main thread, `GessoApp` performs it directly. Every runtime registers
 * one, like `OverlayService`; being a store keeps the rule that
 * components reach the outside world through actions only, and gives a
 * desktop shell one place to bind native equivalents.
 */
export class ShellService {
  private handler: ((request: ShellRequest) => void) | null = null;
  /** What `warnOnLeave` last said. */
  private leaving = false;
  /** What `setTitle` last said; null until it is asked. */
  private titleText: string | null = null;
  /** What `claimFindShortcut` last said. */
  private findClaimed = false;
  /** What `preferColorScheme` last asked for; null until it is asked. */
  private preferred: ColorSchemePreference | null = null;
  private readonly scheme = internalState<ColorScheme>('light');
  private readonly contrastState = internalState<UiContrast>('standard');
  private readonly textScaleState = internalState(1);
  private readonly uiScaleState = internalState(1);
  private readonly pointerState = internalState<UiPointer>('fine');
  private readonly activeState = internalState(true);
  private readonly insets = internalState<UiInsets>(noInsets);
  private readonly isFullscreen = internalState<boolean>(false);
  /** Popups asked for and not yet answered, by the id sent with each. */
  private readonly popups = new Map<number, (opened: boolean) => void>();
  private nextPopupId = 1;
  /** Storage requests asked for and not yet answered, by the id sent with each. */
  private readonly stores = new Map<number, (result: ShellStorageResult) => void>();
  private nextStorageId = 1;
  /** Clipboard writes asked for and not yet answered, by the id sent with each. */
  private readonly copies = new Map<number, (copied: boolean) => void>();
  private nextCopyId = 1;
  /** Clipboard reads asked for and not yet answered, by the id sent with each. */
  private readonly reads = new Map<number, (text: string | null) => void>();
  private nextReadId = 1;
  /** File requests asked for and not yet answered, by the id sent with each. */
  private readonly files = new Map<number, (result: ShellFileResult) => void>();
  private nextFileId = 1;

  /**
   * The appearance the platform is asking for, as the shell reports it:
   * once when the app starts, and again whenever it changes.
   *
   * Read-only to the application on purpose. Nothing in the framework
   * consumes this — no built-in theme switches on it, and nothing in
   * layout, paint or input reads it — so the only writer is the shell,
   * and a cell an application could also write would be a cell the next
   * media-query change silently overwrites.
   *
   * What it means is the application's to decide. A theme is an
   * ordinary prop that accepts an Observable, so the whole of following
   * the platform is:
   *
   *   const theme = ctx.inject(ShellService).colorScheme.pipe(
   *     map(scheme => (scheme === 'dark' ? darkTheme : lightTheme))
   *   );
   *
   * An app with its own light/dark control keeps that choice as
   * application state — a channel or a store, like any other preference
   * that outlives a screen — and combines it with this. The framework
   * does not decide what dark looks like, and does not remember what
   * the person picked.
   */
  /**
   * A cell rather than a bare Observable, so `computed(() => ...)` can
   * read it beside a channel's view; its setter stays private here.
   */
  readonly colorScheme: ReadableCell<ColorScheme> = this.scheme;

  /**
   * The contrast the platform is asking for: `high` when the person has
   * turned up contrast or turned on a contrast theme, `standard`
   * otherwise. Reported by the shell like `colorScheme`, and as with it,
   * what it means is the application's: `withContrast(theme, contrast)`
   * is the theme that answers it.
   *
   *   const theme = combineLatest([shell.colorScheme, shell.contrast]).pipe(
   *     map(([scheme, contrast]) => withContrast(scheme === 'dark' ? darkTheme : lightTheme, contrast))
   *   );
   */
  readonly contrast: ReadableCell<UiContrast> = this.contrastState;

  /**
   * What the person points with: `coarse` on a touch screen, `fine` with
   * a mouse or a trackpad. Fine until a shell says otherwise. The
   * runtime also provides it at the root (`UiEnvironmentKeys.pointer`),
   * where controls read it; this is for the application's own choices.
   */
  readonly pointer: ReadableCell<UiPointer> = this.pointerState;

  /**
   * Whether the window is the one the person is using: shown, and holding
   * the keyboard focus. False while it is behind another window,
   * minimised, or in a background tab. True until a shell says otherwise.
   *
   * For work that should happen when the person comes back rather than
   * on a clock: reading again what may have changed while they were away.
   *
   *   ctx.effect(shell.windowActive.pipe(filter(Boolean)), () => channel.send.refresh());
   */
  readonly windowActive: ReadableCell<boolean> = this.activeState;

  /** The current appearance, for code that needs it without subscribing. */
  get currentColorScheme(): ColorScheme {
    return this.scheme.value;
  }

  /**
   * What the platform itself is covering on each edge, as the shell
   * reports it: the safe area under a notch or a home indicator, and
   * the strip a soft keyboard has slid over. Zeroes on a desktop window
   * with neither, and zeroes until a shell has said otherwise.
   *
   * Read-only to the application for the same reason `colorScheme` is:
   * the shell is the only thing that knows, and a cell an application
   * could also write is a cell the next keyboard event overwrites.
   *
   * Most applications never read this. The runtime publishes the same
   * four numbers into the inset registry the root provides, so a
   * screen that keeps clear of the bars with `insetPadding` keeps
   * clear of the keyboard too without naming it. This is for the
   * application that provides its registry somewhere other than the
   * root, or wants the platform's numbers apart from its own bars'.
   */
  readonly viewportInsets: ReadableCell<UiInsets> = this.insets;

  /** The platform's current insets, for code that needs them without subscribing. */
  get currentViewportInsets(): UiInsets {
    return this.insets.value;
  }

  /**
   * Installed by the runtime; a request with no handler is dropped,
   * except the leave warning, which is a state rather than an event: a
   * shell that arrives after it was turned on is told.
   */
  setHandler(handler: ((request: ShellRequest) => void) | null): void {
    this.handler = handler;
    if (handler !== null && this.leaving) {
      handler({ type: 'leaveWarning', on: true });
    }
    if (handler !== null && this.titleText !== null) {
      handler({ type: 'title', title: this.titleText });
    }
    if (handler !== null && this.findClaimed) {
      handler({ type: 'findShortcut', on: true });
    }
    if (handler !== null && this.preferred !== null) {
      handler({ type: 'colorScheme', preference: this.preferred });
    }
  }

  /**
   * Called by the runtime when the shell reports the appearance.
   *
   * Not for applications: the shell is the only thing that knows the
   * answer, and `colorScheme` is how an application hears about it.
   */
  applyColorScheme(scheme: ColorScheme): void {
    if (this.scheme.value !== scheme) {
      this.scheme.value = scheme;
    }
  }

  /** Called by the runtime when the shell reports whether the window is active; not for applications. */
  applyWindowActive(active: boolean): void {
    if (this.activeState.value !== active) {
      this.activeState.value = active;
    }
  }

  /** Called by the runtime when the shell reports the contrast; not for applications. */
  /** Called by the runtime when the shell reports what the person points with. */
  applyPointer(pointer: UiPointer): void {
    if (this.pointerState.value !== pointer) {
      this.pointerState.value = pointer;
    }
  }

  /** Called by the runtime when the shell reports the browser's text size; not for applications. */
  applyTextScale(scale: number): void {
    if (this.textScaleState.value !== scale) {
      this.textScaleState.value = scale;
    }
  }

  /**
   * The browser's text-size setting over 16: 1 at the default, 1.25 for
   * someone who set 20. Every text size in the app is drawn this many
   * times larger already (see `GessoRuntime.setTextScale`); this is for
   * a layout that wants to make room for it, a sidebar that widens with
   * its labels.
   */
  readonly textScale: ReadableCell<number> = this.textScaleState;

  /** Called by the runtime once a UI scale is in effect; not for applications. */
  applyUiScale(scale: number): void {
    if (this.uiScaleState.value !== scale) {
      this.uiScaleState.value = scale;
    }
  }

  /**
   * Draws the whole interface `scale` times larger, or smaller below 1,
   * as an IDE's View › Zoom does: every length, text included, with the
   * window's size shared out again at that size, and text drawn at the
   * screen's own resolution. Between 0.25 and 4; 1 is as written.
   *
   * The app's pixels are its own from then on: hit-testing, layout
   * reads, its agent tools' boxes and clicks are all in them, and the
   * page's pixels are only where the two meet. A `surface` keeps its
   * place and its size on the screen: its camera is the page's, and
   * the app reads it in its own pixels, its scale divided by this one.
   *
   * In a render worker (`renderRoot`, mounted with `createApp`); on the
   * page's own thread (`GessoApp`) it does nothing, and `uiScale` stays 1.
   * Not the browser's zoom, which still zooms everything, and which the
   * app sees as the screen's pixel ratio changing.
   */
  setUiScale(scale: number): void {
    if (scale > 0 && Number.isFinite(scale)) {
      this.handler?.({ type: 'uiScale', scale });
    }
  }

  /** The UI scale in effect (`setUiScale`): 1 until one is set, and once it is, between 0.25 and 4. */
  readonly uiScale: ReadableCell<number> = this.uiScaleState;

  applyContrast(contrast: UiContrast): void {
    if (this.contrastState.value !== contrast) {
      this.contrastState.value = contrast;
    }
  }

  /**
   * Called by the runtime when the shell reports the platform's insets.
   *
   * Not for applications, on the terms `applyColorScheme` sets. A
   * report that changes nothing is dropped here, so a `visualViewport`
   * scroll event that moved no edge does not wake every subscriber.
   */
  applyViewportInsets(insets: UiInsets): void {
    if (!insetsEqual(this.insets.value, insets)) {
      this.insets.value = insets;
    }
  }

  /**
   * Puts text on the system clipboard, and answers whether it got there.
   *
   * Most callers ignore the answer, and may: the text is on its way the
   * moment this returns. It is for an application that tells the person
   * what happened, a "Copied" toast after a menu command, say, which
   * would be a lie on the occasions the browser refused. It does refuse:
   * the clipboard wants a focused document, and some browsers a fresh
   * gesture, and a key pressed in a render worker reaches the window's
   * clipboard a message later than it reached the canvas.
   *
   * With no shell installed the answer is false, as `openPopup`'s is,
   * rather than a promise that never settles.
   */
  copyText(text: string): Promise<boolean> {
    const handler = this.handler;
    if (handler === undefined || handler === null) {
      return Promise.resolve(false);
    }
    const id = this.nextCopyId++;
    const settled = new Promise<boolean>(resolve => {
      this.copies.set(id, resolve);
    });
    handler({ type: 'clipboard', id, text });
    return settled;
  }

  /**
   * Puts a picture on the system clipboard, a PNG's bytes, with `text`
   * beside it for a place that takes no pictures; answers whether it got
   * there. For a Copy as picture command: the picture pastes into email,
   * slides and documents.
   *
   * Refused more often than text is: a browser without `ClipboardItem`,
   * or one that wants the write inside the gesture itself (Safari, and so
   * a macOS webview), answers false, and nothing falls back for a picture
   * as `execCommand` does for text. An application should say so, or
   * offer the picture as a file instead. False with no shell installed.
   */
  copyImage(png: Uint8Array, text = ''): Promise<boolean> {
    const handler = this.handler;
    if (handler === undefined || handler === null) {
      return Promise.resolve(false);
    }
    const id = this.nextCopyId++;
    const settled = new Promise<boolean>(resolve => {
      this.copies.set(id, resolve);
    });
    handler({ type: 'clipboard', id, text, image: png });
    return settled;
  }

  /**
   * Called by the runtime when the shell reports whether a clipboard
   * write landed. Not for applications. An unknown id is ignored, on
   * `settlePopup`'s terms.
   */
  settleClipboard(id: number, copied: boolean): void {
    const resolve = this.copies.get(id);
    if (resolve === undefined) {
      return;
    }
    this.copies.delete(id);
    resolve(copied);
  }

  /**
   * The text on the system clipboard, for a Paste chosen from a menu
   * rather than typed: a key's paste comes with its text, a menu's has
   * to ask. Null when there is none to give: the browser refused (it
   * wants a secure context, a focused document, and in some browsers
   * the person's say-so, which it asks for itself), or no shell is
   * installed. It never rejects.
   */
  readText(): Promise<string | null> {
    const handler = this.handler;
    if (handler === undefined || handler === null) {
      return Promise.resolve(null);
    }
    const id = this.nextReadId++;
    const settled = new Promise<string | null>(resolve => {
      this.reads.set(id, resolve);
    });
    handler({ type: 'clipboardRead', id });
    return settled;
  }

  /**
   * Called by the runtime with what a clipboard read found. Not for
   * applications. An unknown id is ignored, on `settlePopup`'s terms.
   */
  settleClipboardRead(id: number, text: string | null): void {
    const resolve = this.reads.get(id);
    if (resolve === undefined) {
      return;
    }
    this.reads.delete(id);
    resolve(text);
  }

  /** Opens a URL in the user's browser, in a new tab or window. */
  openUrl(url: string): void {
    this.handler?.({ type: 'openUrl', url });
  }

  /**
   * Opens this application at one of its own urls, somewhere new: what
   * a Cmd-click or a Ctrl-click on an in-app link asks for.
   *
   * Not `openUrl`, because the two urls are different kinds of thing.
   * `openUrl` takes an address that already means something to the
   * browser. This takes the router's url, `/epic/BUD-12?story=BUD-13`,
   * which means something only to this application, and only the
   * shell knows what address shows the application at it: a path on
   * the page's origin, a fragment on the page's own address, a tab in
   * the product the app is embedded in, or a new native window. The
   * render thread cannot know which, so it names the route and the
   * shell decides.
   *
   * What each shell does, in order: the host's `onOpenRoute` if it gave
   * one; otherwise a new tab at the address the history gives for the
   * url (`ShellHistory.href`); otherwise, where there is no address,
   * which is `memory` mode, the shell follows the url in place, exactly
   * as `RouterService.navigate` would, rather than doing nothing.
   *
   * The current screen does not navigate. Nothing comes back, as with
   * `openUrl`. With no shell installed the request is dropped.
   */
  openRoute(url: string): void {
    this.handler?.({ type: 'openRoute', url });
  }

  /**
   * Replaces the page with `url`, leaving the application.
   *
   * Not the router's `navigate`, which moves between screens *inside*
   * the app and keeps it running: this unloads the page, and whatever
   * the app held in memory goes with it. It is for the places a page
   * has to be handed to somebody else's server and wait to be sent
   * back — an OAuth sign-in that goes to `/api/auth/login`, is
   * redirected to an identity provider and returns with a session, or
   * a sign-out at `/api/auth/logout` that clears a cookie only the
   * server can clear. It is also where a sign-in falls back to when
   * `openPopup` reports the popup blocked.
   *
   * A request rather than a call because `window.location` belongs to
   * the main thread and a render worker cannot reach it. A relative
   * url resolves against the page, so `/api/auth/login` means the
   * app's own server. The shell refuses anything that is not http,
   * https or the page's own scheme — a `javascript:` url, above all,
   * which would run in the page rather than go anywhere — so a url
   * built from data cannot be turned into script.
   *
   * Nothing comes back, and there is nothing to wait for: if the
   * redirect happens, the code that would have read the answer is
   * gone. Leaving the page is not cancellable from here either, so a
   * component with unsaved work should settle it before asking.
   */
  redirect(url: string): void {
    this.handler?.({ type: 'redirect', url });
  }

  /**
   * Whether the application's surface is filling the screen.
   *
   * Read rather than assumed: the person can leave fullscreen with
   * Escape, which no request here hears about, and a button that
   * tracked its own last press would then point the wrong way. The
   * shell reports the real state and this follows it.
   */
  readonly fullscreen: ReadableCell<boolean> = this.isFullscreen;

  /**
   * Asks the shell to fill the screen, or to stop.
   *
   * A request rather than a call, for the reason the clipboard is one:
   * the Fullscreen API is the document's, and the thread this runs on
   * may not have a document. It can also be refused outright, because
   * browsers only grant it during a gesture, which is why nothing here
   * returns a promise pretending otherwise. Watch `fullscreen` for what
   * actually happened.
   */
  requestFullscreen(enter: boolean): void {
    this.handler?.({ type: 'fullscreen', enter });
  }

  /**
   * Whether leaving the page now would lose work: edits not yet saved,
   * an upload half done. While it is on, the shell has the browser ask
   * before the page is closed, reloaded or left (`beforeunload`), in the
   * browser's own words, which a page cannot set.
   *
   * A request rather than a call because `beforeunload` is the window's,
   * and the thread this runs on may not have one. Turn it off as soon as
   * the work is safe: the browser will not keep a page that has a
   * `beforeunload` listener in its back/forward cache, so the shell
   * listens only while this is on. Saying the same thing twice sends
   * nothing.
   */
  warnOnLeave(on: boolean): void {
    if (on === this.leaving) {
      return;
    }
    this.leaving = on;
    this.handler?.({ type: 'leaveWarning', on });
  }

  /**
   * Names the page: the browser tab, the history entry, a bookmark, and
   * what a screen reader says when the page changes.
   *
   * A request because `document` is the window's. A state, like
   * `warnOnLeave`, so a shell that arrives after it was asked is told,
   * and saying the same thing twice sends nothing. A route with a
   * `title` sets this as it is navigated to; call it directly for a
   * title that follows something else, such as an unsaved document.
   */
  /**
   * Whether the app has its own find, so the shell takes Ctrl/Cmd+F from
   * the browser, whose find cannot see a canvas. The runtime says so
   * while a `FindBar` is mounted; an app with none keeps the browser's.
   * A state, like `warnOnLeave`, and asked for on the shell because a
   * keydown's default is cancelled there or not at all.
   */
  claimFindShortcut(on: boolean): void {
    if (on === this.findClaimed) {
      return;
    }
    this.findClaimed = on;
    this.handler?.({ type: 'findShortcut', on });
  }

  setTitle(title: string): void {
    if (title === this.titleText) {
      return;
    }
    this.titleText = title;
    this.handler?.({ type: 'title', title });
  }

  /**
   * Asks the shell to report this appearance from now on: `light` or
   * `dark` whatever the platform says, or `auto` to follow the platform
   * again. `colorScheme` then reports the answer, as it does when the
   * host calls `setColorScheme`, which is the same switch.
   *
   * For an application whose appearance setting is its own and stored:
   * the host reads the stored choice before the first frame and starts
   * with it (`createApp({ colorScheme })`), and the application, where
   * the person changes it, says so here. Without this, an application in
   * a render worker could not take back an override the host started it
   * with, and `auto` would keep reporting the stored choice instead of
   * the platform's. An application that stores nothing can combine its
   * choice with `colorScheme` instead and never call this.
   *
   * A request, because the media query is the window's; and a state,
   * like `warnOnLeave`, so a shell that arrives after it was asked is
   * told. Asking for the same thing twice sends nothing.
   */
  preferColorScheme(preference: ColorSchemePreference): void {
    if (preference === this.preferred) {
      return;
    }
    this.preferred = preference;
    this.handler?.({ type: 'colorScheme', preference });
  }

  /** Called by the runtime when the shell reports the state. Not for applications. */
  applyFullscreen(active: boolean): void {
    if (this.isFullscreen.value !== active) {
      this.isFullscreen.value = active;
    }
  }

  /**
   * Opens a sized window and answers whether the browser allowed it.
   *
   * Separate from `openUrl` because the two differ in three ways that
   * matter. A popup is a small window rather than a tab, so it carries
   * a size; it is named, so asking twice reuses one window rather than
   * littering the desktop; and the caller has to hear whether it opened,
   * because a blocked popup is a dead end an application must route
   * around rather than a request it can post and forget.
   *
   * The answer is a promise, the one place in the framework where a
   * shell request has a reply, because there is nothing useful an
   * application can do with a popup it cannot see the fate of. A sign-in
   * flow that is blocked falls back to a full-page redirect — `redirect`,
   * below — and it can only choose that if it is told.
   *
   * Two browser rules shape the contract and both were measured in
   * Chrome before this existed:
   *
   * - The window must be asked for while the click that prompted it is
   *   still fresh, so the request travels ahead of any slow work. A
   *   round trip through a worker is fast enough; resolving a url over
   *   the network first is not, so build the url before calling this.
   * - One gesture buys one window. A second call on the same click is
   *   refused by the browser and resolves `false`.
   *
   * The window is opened *with* an opener, unlike `openUrl`, which
   * passes `noopener`. That is not a relaxation for its own sake:
   * `window.open` returns `null` when `noopener` is set whether or not
   * the window appeared, so a popup asked for that way could never
   * report the one thing this method exists to report. The opened page
   * is a different origin, so what the opener reference grants it is
   * what any OAuth popup's does.
   */
  openPopup(request: {
    readonly url: string;
    readonly name?: string;
    readonly width?: number;
    readonly height?: number;
  }): Promise<boolean> {
    const handler = this.handler;
    if (handler === undefined || handler === null) {
      // No shell, so no window; a headless runtime says so rather than
      // leaving a promise that never settles.
      return Promise.resolve(false);
    }
    const id = this.nextPopupId++;
    const settled = new Promise<boolean>(resolve => {
      this.popups.set(id, resolve);
    });
    handler({
      type: 'popup',
      id,
      url: request.url,
      name: request.name ?? 'gesso-popup',
      width: request.width ?? 520,
      height: request.height ?? 680
    });
    return settled;
  }

  /**
   * Called by the runtime when the shell reports what became of a
   * popup. Not for applications.
   *
   * An id the map does not hold is ignored rather than thrown on: a
   * duplicate reply, or one arriving after the runtime was torn down,
   * is the shell being noisy and not the application being wrong.
   */
  settlePopup(id: number, opened: boolean): void {
    const resolve = this.popups.get(id);
    if (resolve === undefined) {
      return;
    }
    this.popups.delete(id);
    resolve(opened);
  }

  /**
   * Asks the shell to read, write, remove or list in `localStorage`.
   *
   * `localStorage` is on the window and nowhere else: a worker cannot
   * reach it, so a render thread that wants it has to ask, exactly as
   * it asks for the clipboard. What comes back is plain data, and the
   * shell decides nothing beyond performing the call, which is the
   * rule the thread model holds it to.
   *
   * `ShellStorage` is what an application uses; this is the wire under
   * it. With no shell installed the answer is `denied`, because a
   * headless runtime has no window and never will, and a promise left
   * unsettled would hang whatever was waiting on it.
   */
  requestStorage(request: {
    readonly op: ShellStorageOp;
    readonly key: string;
    readonly value?: string;
  }): Promise<ShellStorageResult> {
    const handler = this.handler;
    if (handler === undefined || handler === null) {
      return Promise.resolve({
        outcome: 'denied',
        value: null,
        keys: [],
        error: 'There is no shell to store through.'
      });
    }
    const id = this.nextStorageId++;
    const settled = new Promise<ShellStorageResult>(resolve => {
      this.stores.set(id, resolve);
    });
    handler({
      type: 'storage',
      id,
      op: request.op,
      key: request.key,
      ...(request.value === undefined ? {} : { value: request.value })
    });
    return settled;
  }

  /**
   * Called by the runtime with what the shell found. Not for
   * applications.
   *
   * An id the map does not hold is ignored, on the same terms as
   * `settlePopup`: a duplicate reply is the shell being noisy rather
   * than the application being wrong.
   */
  settleStorage(id: number, result: ShellStorageResult): void {
    const resolve = this.stores.get(id);
    if (resolve === undefined) {
      return;
    }
    this.stores.delete(id);
    resolve(result);
  }

  /**
   * Shows an open picker and reads what was picked.
   *
   * A request, like a popup, and for the same reason: a picker is the
   * window's, and a browser shows one only while the click that asked
   * for it is fresh. Call this from the handler of that click and
   * before any slow work, and the round trip through a worker is fast
   * enough. With the File System Access API each file comes back with
   * a `handle` the shell remembers; through a file input, which is
   * what a browser without the API has, `handle` is null and the file
   * cannot be saved back to.
   */
  openFiles(
    options: { readonly accept?: readonly ShellFileType[]; readonly multiple?: boolean } = {}
  ): Promise<ShellFileResult> {
    return this.requestFile({ op: 'open', accept: options.accept ?? [], multiple: options.multiple ?? false });
  }

  /**
   * Reads a file the shell has a handle to — from `recentFiles`, or
   * from an earlier `openFiles` or `saveFile` — asking for permission
   * again when the browser has let it lapse, which it does across a
   * reload. Asking needs a gesture, so this belongs in a click handler
   * too.
   */
  reopenFile(handle: number): Promise<ShellFileResult> {
    return this.requestFile({ op: 'reopen', handle });
  }

  /**
   * Writes text, or bytes, to a file.
   *
   * With `handle`, to that file, which is Save; without one, to
   * wherever a save picker says, which is Save As. A browser with no
   * picker gets a download instead, and `saved.via` says which
   * happened, so an application can tell the person where the file
   * went — and knows it has no handle to save back to next time.
   */
  saveFile(options: {
    readonly name: string;
    /** What to write, for a text file. */
    readonly text?: string;
    /** What to write, for any other kind; taken over `text` when both are given. */
    readonly bytes?: Uint8Array<ArrayBuffer>;
    readonly mediaType?: string;
    readonly handle?: number;
    readonly accept?: readonly ShellFileType[];
    /**
     * Whether the file joins the recent files, with a handle to save
     * back to. True unless said otherwise; false for a file made to
     * keep rather than to open again — an exported picture — whose
     * answer then has no handle.
     */
    readonly remember?: boolean;
  }): Promise<ShellFileResult> {
    return this.requestFile({
      op: 'save',
      name: options.name,
      text: options.text ?? '',
      ...(options.bytes === undefined ? {} : { bytes: options.bytes }),
      mediaType: options.mediaType ?? 'application/octet-stream',
      accept: options.accept ?? [],
      ...(options.handle === undefined ? {} : { handle: options.handle }),
      ...(options.remember === false ? { remember: false } : {})
    });
  }

  /** The files the shell remembers, most recently used first. */
  recentFiles(): Promise<ShellFileResult> {
    return this.requestFile({ op: 'recent' });
  }

  /**
   * Shows a folder picker and remembers the folder chosen, under a
   * number, as `openFiles` does a file. Nothing in it is read: a folder
   * can hold a hundred thousand files, and the worker that wants them
   * takes the handle itself with `rememberedDirectory` and reads what
   * it needs, rather than every byte crossing to the render worker.
   * `outcome` is `unsupported` in a browser with no folder picker. Call
   * it from a click handler, as `openFiles`.
   */
  openDirectory(options: { readonly mode?: 'read' | 'readwrite' } = {}): Promise<ShellFileResult> {
    return this.requestFile({ op: 'openDirectory', mode: options.mode ?? 'read' });
  }

  /**
   * Asks again for a folder remembered from an earlier session, which a
   * browser lets lapse across a reload. Asking needs a gesture: a click
   * handler.
   */
  reopenDirectory(handle: number, options: { readonly mode?: 'read' | 'readwrite' } = {}): Promise<ShellFileResult> {
    return this.requestFile({ op: 'reopen', handle, mode: options.mode ?? 'read' });
  }

  /** Stops remembering a file. Its handle means nothing afterwards. */
  forgetFile(handle: number): Promise<ShellFileResult> {
    return this.requestFile({ op: 'forget', handle });
  }

  /**
   * The wire under the methods above. With no shell installed the answer
   * is `unsupported`, for the reason a storage request's is `denied`:
   * a promise left unsettled would hang whatever was waiting on it.
   */
  requestFile(request: ShellFileRequest): Promise<ShellFileResult> {
    const handler = this.handler;
    if (handler === undefined || handler === null) {
      return Promise.resolve(shellFilesUnsupported());
    }
    const id = this.nextFileId++;
    const settled = new Promise<ShellFileResult>(resolve => {
      this.files.set(id, resolve);
    });
    handler({ type: 'file', id, request });
    return settled;
  }

  /**
   * Called by the runtime with what the shell did. Not for
   * applications. An unknown id is ignored, on `settlePopup`'s terms.
   */
  settleFile(id: number, result: ShellFileResult): void {
    const resolve = this.files.get(id);
    if (resolve === undefined) {
      return;
    }
    this.files.delete(id);
    resolve(result);
  }
}

/** The answer for a shell that cannot do anything with files. */
export function shellFilesUnsupported(error = 'There is no shell to reach files through.'): ShellFileResult {
  return { outcome: 'unsupported', files: [], directory: null, saved: null, recent: [], error };
}

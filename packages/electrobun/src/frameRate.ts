import type { BunFfi, Ffi } from './awake';
import { liftOnLinux } from './frameRateLinux';

/** WebKit's feature flag that holds a page near 60 frames a second. */
const FLAG = 'PreferPageRenderingUpdatesNear60FPSEnabled';

/**
 * Lets every open window's page draw at the display's own rate. WebKit
 * holds a page near 60 frames a second unless told otherwise, on macOS
 * and on Linux alike, and a Gesso application draws every frame itself.
 *
 * `createDesktopApp` calls it as each window's page first speaks, by when
 * its web view exists, so an application that gives it `ffi` has nothing
 * to do. It goes through the web views the process has rather than a
 * window's pointer, because Electrobun's own is a different thing on each
 * platform. Windows needs nothing: WebView2 is Chromium, which follows
 * the display, and so is a bundled CEF anywhere.
 *
 * @param ffi The `bun:ffi` module.
 * @returns how many web views now follow the display: 0 where there are none of WebKit's.
 * @throws saying why, when WebKit is there and cannot be told.
 */
export async function followDisplayRate(
  ffi: BunFfi,
  platform: string = (globalThis as { process?: { platform?: string } }).process?.platform ?? ''
): Promise<number> {
  if (platform === 'linux') return liftOnLinux(ffi);
  if (platform !== 'darwin') return 0;
  const webKit = macWebKit(ffi);
  return webKit.held(() => {
    const views = webKit.openWebViews();
    for (const view of views) {
      const why = webKit.lift(view);
      if (why !== null) throw new Error(why);
    }
    return views.length;
  });
}

/**
 * Lets a window's page draw at the display's own rate, on macOS.
 *
 * An application made with `createDesktopApp` has this already
 * (`followDisplayRate`). It is for one that is not, or for a single web
 * view.
 *
 * WebKit holds a page's rendering updates near 60 a second unless told
 * otherwise, even on a 120 Hz display (a MacBook Pro's ProMotion screen,
 * most external gaming displays): its feature flag
 * `PreferPageRenderingUpdatesNear60FPSEnabled` is on by default. A Gesso
 * application draws every frame of a scroll, a zoom or a drag itself, so
 * on such a display it moves at half the rate Safari's own scrolling
 * does, and feels it. An application embedding a `WKWebView` turns the
 * flag off through the private `-[WKPreferences _setEnabled:forFeature:]`,
 * as Safari's Feature Flags menu does. Electrobun has no option for it.
 * Measured in Mockz (macOS 27): a pinch drew at 120 a second, not 60.
 *
 * The flag is found among `+[WKPreferences _features]` by its key, and
 * set on the web view's own `configuration.preferences`; WebKit sends a
 * changed preference to a page already loaded, so it can be called once
 * the page has loaded, as `keepRunningWhenCovered` is:
 *
 *   import * as ffi from 'bun:ffi';
 *   window.webview.on('dom-ready', () => {
 *     const why = drawAtDisplayRate(window.webview.ptr, ffi);
 *     if (why !== null) console.warn(`The window draws at 60 a second: ${why}`);
 *   });
 *
 * WebKit is changed on the main thread only, and Bun's JavaScript is not
 * on it. A message of two arguments cannot go through
 * `performSelectorOnMainThread:withObject:`, so it is built as an
 * `NSInvocation` and that is performed there, waited for; the same for
 * the reads, whose results the invocation holds (`retainArguments`), so
 * nothing they return is freed while it is used here. The FFI rules are
 * `keepRunningWhenCovered`'s: objects as u64, and the one object made
 * here (the key path's string) is an owned one, released after.
 *
 * Anything missing (another engine, a WebKit without the flag) leaves
 * the rate where it was: the application works at 60 as it did, only
 * less smoothly.
 *
 * @param view Electrobun's pointer to the window's web view (`window.webview.ptr`), a `WKWebViewImpl`.
 * @param ffi The `bun:ffi` module.
 * @returns null once done (and on any platform but macOS, where there is nothing to do), else why it was not.
 */
export function drawAtDisplayRate(
  view: number | bigint | null,
  ffi: BunFfi,
  platform: string = (globalThis as { process?: { platform?: string } }).process?.platform ?? ''
): string | null {
  if (platform !== 'darwin') return null;
  if (view === null || view === 0 || view === 0n)
    return 'The web view has no native view yet: call it once the page has loaded.';
  try {
    const webKit = macWebKit(ffi);
    return webKit.held(() => {
      const web = webKit.webViewOf(BigInt(view));
      return typeof web === 'string' ? web : webKit.lift(web);
    });
  } catch (error) {
    return `WebKit could not be reached: ${String(error)}`;
  }
}

/** WebKit's web views and their flags, through the Objective-C runtime. */
function macWebKit(ffi: BunFfi) {
  const { dlopen, FFIType } = ffi as unknown as Ffi;
  const objc = '/usr/lib/libobjc.A.dylib';
  const id = FFIType.u64;
  // Bun binds a symbol to one signature, so the library is opened once for each objc_msgSend signature.
  const open = (args: readonly unknown[], returns: unknown) =>
    dlopen(objc, { objc_msgSend: { args, returns } }).symbols.objc_msgSend!;
  const names = dlopen(objc, {
    objc_getClass: { args: [FFIType.cstring], returns: id },
    sel_registerName: { args: [FFIType.cstring], returns: id },
    objc_autoreleasePoolPush: { args: [], returns: id },
    objc_autoreleasePoolPop: { args: [id], returns: FFIType.void }
  }).symbols;
  const send = open([id, id], id);
  const sendObject = open([id, id, id], id);
  const sendIndex = open([id, id, FFIType.u64], id);
  const asks = open([id, id, id], FFIType.bool);
  const sendText = open([id, id, FFIType.cstring], id);
  const readText = open([id, id], FFIType.cstring);
  const sendBytes = open([id, id, FFIType.ptr], FFIType.void);
  const sendArgument = open([id, id, FFIType.ptr, FFIType.u64], FFIType.void);
  const sendOnMain = open([id, id, id, id, FFIType.bool], FFIType.void);

  const c = (s: string) => new TextEncoder().encode(`${s}\0`);
  const sel = (name: string) => BigInt(names.sel_registerName!(c(name)) as bigint);
  const cls = (name: string) => BigInt(names.objc_getClass!(c(name)) as bigint);
  const obj = (o: unknown) => BigInt(o as bigint);
  const responds = (o: bigint, name: string) => asks(o, sel('respondsToSelector:'), sel(name)) === true;

  /** The invocations made so far, each of which holds its target and its answer. */
  const invocations: bigint[] = [];

  /**
   * Runs `work`, then lets go of every invocation it made, on the main
   * thread. Left alone they would keep each web view they were sent to,
   * and its page's process, long after its window has closed.
   */
  const held = <T>(work: () => T): T => {
    const pool = names.objc_autoreleasePoolPush!();
    try {
      return work();
    } finally {
      for (const invocation of invocations.splice(0))
        sendOnMain(invocation, sel('performSelectorOnMainThread:withObject:waitUntilDone:'), sel('release'), 0n, true);
      names.objc_autoreleasePoolPop!(pool);
    }
  };

  /**
   * Sends `selector` to `target` on the main thread and waits. Only inside `held`. Each of
   * `args` is the bytes of one argument (an object's as a u64). Returns
   * the object it answers, or 0n; for `bool`, the BOOL it answers, as
   * 0n or 1n; for `none`, nothing.
   */
  const onMain = (
    target: bigint,
    selector: string,
    args: readonly Uint8Array[] = [],
    answer: 'object' | 'bool' | 'none' = 'object'
  ): bigint => {
    const signature = obj(sendObject(target, sel('methodSignatureForSelector:'), sel(selector)));
    if (signature === 0n) return 0n;
    const invocation = obj(sendObject(cls('NSInvocation'), sel('invocationWithMethodSignature:'), signature));
    send(invocation, sel('retain'));
    invocations.push(invocation);
    sendObject(invocation, sel('setSelector:'), sel(selector));
    sendObject(invocation, sel('setTarget:'), target);
    args.forEach((argument, index) =>
      sendArgument(invocation, sel('setArgument:atIndex:'), argument, BigInt(index + 2))
    );
    // So what it answers is held by the invocation, not by the main thread's pool.
    send(invocation, sel('retainArguments'));
    sendOnMain(invocation, sel('performSelectorOnMainThread:withObject:waitUntilDone:'), sel('invoke'), 0n, true);
    if (answer === 'none') return 0n;
    const out = new BigUint64Array(1);
    sendBytes(invocation, sel('getReturnValue:'), new Uint8Array(out.buffer));
    return answer === 'bool' ? out[0]! & 0xffn : out[0]!;
  };
  const u64 = (value: bigint) => new Uint8Array(new BigUint64Array([value]).buffer);

  /** The WKWebView in an Electrobun `WKWebViewImpl`, or why there is none. */
  const webViewOf = (impl: bigint): bigint | string => {
    if (!responds(impl, 'webView'))
      return 'The web view is not a WKWebViewImpl: Electrobun has changed, or it is not using WebKit.';
    const web = obj(send(impl, sel('webView')));
    if (web === 0n) return 'The web view has no WKWebView yet: call it once the page has loaded.';
    return web;
  };

  /** Every WKWebView in the application's windows. */
  const openWebViews = (): bigint[] => {
    const WKWebView = cls('WKWebView');
    const found: bigint[] = [];
    const each = (array: bigint, visit: (item: bigint) => void): void => {
      const count = array === 0n ? 0 : Number(send(array, sel('count')));
      for (let index = 0; index < count; index++) visit(obj(sendIndex(array, sel('objectAtIndex:'), BigInt(index))));
    };
    const walk = (view: bigint): void => {
      if (asks(view, sel('isKindOfClass:'), WKWebView) === true) found.push(view);
      else each(onMain(view, 'subviews'), walk);
    };
    const NSApp = obj(send(cls('NSApplication'), sel('sharedApplication')));
    each(onMain(NSApp, 'windows'), window => {
      const content = onMain(window, 'contentView');
      if (content !== 0n) walk(content);
    });
    return found;
  };

  /** Turns the flag off for a WKWebView: null once done, else why it was not. */
  const lift = (web: bigint): string | null => {
    const path = obj(
      sendText(obj(send(cls('NSString'), sel('alloc'))), sel('initWithUTF8String:'), c('configuration.preferences'))
    );
    const preferences = onMain(web, 'valueForKeyPath:', [u64(path)]);
    send(path, sel('release'));
    const WKPreferences = cls('WKPreferences');
    if (
      preferences === 0n ||
      !responds(WKPreferences, '_features') ||
      !responds(preferences, '_setEnabled:forFeature:')
    )
      return 'This WebKit has no feature flags to set.';

    const features = onMain(WKPreferences, '_features');
    const count = features === 0n ? 0 : Number(send(features, sel('count')));
    let feature = 0n;
    for (let index = 0; index < count && feature === 0n; index++) {
      const candidate = obj(sendIndex(features, sel('objectAtIndex:'), BigInt(index)));
      // A feature's key is fixed when it is made, so it is read here, not on the main thread.
      if (candidate !== 0n && responds(candidate, 'key')) {
        const key = obj(send(candidate, sel('key')));
        if (key !== 0n && String(readText(key, sel('UTF8String'))) === FLAG) feature = candidate;
      }
    }
    if (feature === 0n) return `This WebKit has no ${FLAG}.`;

    onMain(preferences, '_setEnabled:forFeature:', [new Uint8Array([0]), u64(feature)], 'none');
    if (
      responds(preferences, '_isEnabledForFeature:') &&
      onMain(preferences, '_isEnabledForFeature:', [u64(feature)], 'bool') !== 0n
    )
      return `WebKit kept ${FLAG} on.`;
    return null;
  };
  return { held, webViewOf, openWebViews, lift };
}

import type { BunFfi, Ffi } from './awake';

/** `NSEventTypeLeftMouseDragged`. */
const DRAGGED = 6n;

/** What `dragFilesOnMac` is given. */
export interface MacDrag {
  /** The files, by their full paths. */
  readonly paths: readonly string[];
  /** A PNG of what is carried, drawn under the pointer, and how large it is drawn. Without one, the files' icons are. */
  readonly picture?: { readonly png: Uint8Array; readonly width: number; readonly height: number };
}

/**
 * Starts AppKit's own drag of files that are on disk, from the window the
 * pointer is pressed in: `beginDraggingSessionWithItems:event:source:` on
 * its web view, as a page that drags a picture has WebKit do it.
 *
 * A page in WebKit can put text and a link in a drag, and no file. The
 * press has to be down still, which it is when the page asks as its own
 * `dragstart` comes.
 *
 * The web view is the drag's source as well as its place, because it is
 * one already: it says that what leaves the application is a copy, never
 * a move, and it tells its page when the drag has ended, so that the page
 * is not left thinking that the button is down.
 *
 * Every message goes to the main thread as an `NSInvocation`, by the
 * rules of `drawAtDisplayRate`. An argument that is a rectangle or a point
 * goes in as its bytes, which is the same on both kinds of Mac.
 *
 * @returns null once the drag is under way, else why it is not.
 */
export function dragFilesOnMac(drag: MacDrag, ffi: BunFfi): string | null {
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
  const asks = open([id, id, id], FFIType.bool);
  const sendText = open([id, id, FFIType.cstring], id);
  const sendData = open([id, id, FFIType.ptr, FFIType.u64], id);
  const sendBytes = open([id, id, FFIType.ptr], FFIType.void);
  const sendArgument = open([id, id, FFIType.ptr, FFIType.u64], FFIType.void);
  const sendOnMain = open([id, id, id, id, FFIType.bool], FFIType.void);

  const c = (s: string) => new TextEncoder().encode(`${s}\0`);
  const sel = (name: string) => BigInt(names.sel_registerName!(c(name)) as bigint);
  const cls = (name: string) => BigInt(names.objc_getClass!(c(name)) as bigint);
  const obj = (o: unknown) => BigInt(o as bigint);
  const u64 = (...values: bigint[]) => new Uint8Array(new BigUint64Array(values).buffer);
  const f64 = (...values: number[]) => new Uint8Array(new Float64Array(values).buffer);

  /** Let go of at the end, on the main thread, since the last to hold a view or an image frees it. */
  const owned: bigint[] = [];
  const own = (o: bigint): bigint => {
    if (o !== 0n) owned.push(o);
    return o;
  };
  const make = (name: string) => obj(send(cls(name), sel('alloc')));
  const string = (text: string) => own(obj(sendText(make('NSString'), sel('initWithUTF8String:'), c(text))));

  /** Sends `selector` on the main thread, each argument as its bytes, and answers the first eight of what it answers. */
  const onMain = (target: bigint, selector: string, args: readonly Uint8Array[] = [], size = 8): Uint8Array => {
    const out = new Uint8Array(size);
    const signature = obj(sendObject(target, sel('methodSignatureForSelector:'), sel(selector)));
    if (signature === 0n) throw new Error(`This macOS has no ${selector}`);
    const invocation = own(obj(sendObject(cls('NSInvocation'), sel('invocationWithMethodSignature:'), signature)));
    send(invocation, sel('retain'));
    sendObject(invocation, sel('setSelector:'), sel(selector));
    sendObject(invocation, sel('setTarget:'), target);
    args.forEach((argument, index) =>
      sendArgument(invocation, sel('setArgument:atIndex:'), argument, BigInt(index + 2))
    );
    // So what it answers is held by the invocation, not by the main thread's pool.
    send(invocation, sel('retainArguments'));
    sendOnMain(invocation, sel('performSelectorOnMainThread:withObject:waitUntilDone:'), sel('invoke'), 0n, true);
    if (size > 0) sendBytes(invocation, sel('getReturnValue:'), out);
    return out;
  };
  const object = (target: bigint, selector: string, args: readonly Uint8Array[] = []): bigint =>
    new BigUint64Array(onMain(target, selector, args).buffer)[0]!;
  const number = (target: bigint, selector: string): bigint => object(target, selector);
  const tell = (target: bigint, selector: string, args: readonly Uint8Array[]): void =>
    void onMain(target, selector, args, 0);

  const pool = names.objc_autoreleasePoolPush!();
  try {
    if ((number(cls('NSEvent'), 'pressedMouseButtons') & 1n) === 0n) return 'The button is up already.';
    // Where the pointer is, and which window is there, and which web view in it.
    const at = onMain(cls('NSEvent'), 'mouseLocation', [], 16);
    const NSApp = obj(send(cls('NSApplication'), sel('sharedApplication')));
    const windowNumber = onMain(cls('NSWindow'), 'windowNumberAtPoint:belowWindowWithWindowNumber:', [at, u64(0n)]);
    const window = object(NSApp, 'windowWithWindowNumber:', [windowNumber]);
    if (window === 0n) return 'The pointer is over no window of this application.';
    const inWindow = onMain(window, 'convertPointFromScreen:', [at], 16);
    const WKWebView = cls('WKWebView');
    const find = (view: bigint): bigint => {
      if (asks(view, sel('isKindOfClass:'), WKWebView) === true) return view;
      const children = object(view, 'subviews');
      const count = children === 0n ? 0 : Number(number(children, 'count'));
      for (let index = 0; index < count; index++) {
        const found = find(object(children, 'objectAtIndex:', [u64(BigInt(index))]));
        if (found !== 0n) return found;
      }
      return 0n;
    };
    const content = object(window, 'contentView');
    const web = content === 0n ? 0n : find(content);
    if (web === 0n) return 'The window under the pointer has no web view.';
    const [x, y] = new Float64Array(
      onMain(web, 'convertPoint:fromView:', [inWindow, u64(0n)], 16).buffer
    ) as unknown as [number, number];

    const { picture } = drag;
    let image = 0n;
    if (picture !== undefined) {
      const data = own(
        obj(sendData(make('NSData'), sel('initWithBytes:length:'), picture.png, picture.png.byteLength))
      );
      image = own(obj(sendObject(make('NSImage'), sel('initWithData:'), data)));
    }
    const { width, height } = image === 0n ? { width: 32, height: 32 } : picture!;
    const workspace = object(cls('NSWorkspace'), 'sharedWorkspace');
    const items = own(obj(send(make('NSMutableArray'), sel('init'))));
    drag.paths.forEach((path, index) => {
      const name = string(path);
      const url = own(obj(sendObject(make('NSURL'), sel('initFileURLWithPath:'), name)));
      const item = own(obj(sendObject(make('NSDraggingItem'), sel('initWithPasteboardWriter:'), url)));
      const contents = image === 0n ? object(workspace, 'iconForFile:', [u64(name)]) : index === 0 ? image : 0n;
      // Each a little further down, as Finder has a pile.
      const offset = index * 4;
      const frame = f64(x - width / 2 + offset, y - height / 2 + offset, width, height);
      tell(item, 'setDraggingFrame:contents:', [frame, u64(contents)]);
      sendObject(items, sel('addObject:'), item);
    });

    const event = object(
      cls('NSEvent'),
      'mouseEventWithType:location:modifierFlags:timestamp:windowNumber:context:eventNumber:clickCount:pressure:',
      [
        u64(DRAGGED),
        inWindow,
        u64(0n),
        onMain(object(cls('NSProcessInfo'), 'processInfo'), 'systemUptime'),
        windowNumber,
        u64(0n),
        u64(0n),
        u64(1n),
        new Uint8Array(new Float32Array([1]).buffer)
      ]
    );
    if (event === 0n) return 'AppKit made no event to start the drag with.';
    const session = object(web, 'beginDraggingSessionWithItems:event:source:', [u64(items), u64(event), u64(web)]);
    return session === 0n ? 'AppKit started no drag.' : null;
  } finally {
    for (const o of owned.reverse())
      sendOnMain(o, sel('performSelectorOnMainThread:withObject:waitUntilDone:'), sel('release'), 0n, false);
    names.objc_autoreleasePoolPop!(pool);
  }
}

import type { BunFfi } from './awake';
import type { SaveDialogOptions } from './saveDialog';
import { pause, type DialogFfi } from './saveDialogPortal';

/** `NSModalResponseOK`. Cancel is 0. */
const CHOSEN = 1n;
/** What an open panel is said to have answered, until it has. No `NSModalResponse` is this. */
const OPEN = 0x7fff_ffffn;

/**
 * AppKit's save panel: the path chosen, or null when it was cancelled.
 *
 * AppKit is used on the main thread only and Bun's JavaScript is not on
 * it, so each message is sent there, as `drawAtDisplayRate` sends
 * WebKit's: an `NSInvocation`, performed on the main thread. `runModal`
 * is the one that is not waited for, since it returns when the person
 * has answered. Its invocation is given an answer no panel gives, and
 * looked at until that has been written over.
 *
 * The FFI rules are `keepRunningWhenCovered`'s: objects as u64, and the
 * objects made here are owned ones, released after.
 */
export async function showSavePanel(options: SaveDialogOptions, ffi: BunFfi): Promise<string | null> {
  const { dlopen, FFIType } = ffi as unknown as DialogFfi;
  const objc = '/usr/lib/libobjc.A.dylib';
  const id = FFIType.u64;
  // Bun binds a symbol to one signature, so the library is opened once for each objc_msgSend signature.
  const open = (args: readonly unknown[], returns: unknown) =>
    dlopen(objc, { objc_msgSend: { args, returns } }).symbols.objc_msgSend!;
  const names = dlopen(objc, {
    objc_getClass: { args: [FFIType.cstring], returns: id },
    sel_registerName: { args: [FFIType.cstring], returns: id }
  }).symbols;
  const send = open([id, id], id);
  const sendObject = open([id, id, id], id);
  const asks = open([id, id, id], FFIType.bool);
  const sendText = open([id, id, FFIType.cstring], id);
  const readText = open([id, id], FFIType.cstring);
  const sendBytes = open([id, id, FFIType.ptr], FFIType.void);
  const sendOnMain = open([id, id, id, id, FFIType.bool], FFIType.void);

  const c = (s: string) => new TextEncoder().encode(`${s}\0`);
  const sel = (name: string) => BigInt(names.sel_registerName!(c(name)) as bigint);
  const cls = (name: string) => BigInt(names.objc_getClass!(c(name)) as bigint);
  const obj = (o: unknown) => BigInt(o as bigint);

  /** Everything made here, let go at the end. */
  const owned: bigint[] = [];
  const own = (o: bigint): bigint => {
    owned.push(o);
    return o;
  };
  const make = (name: string) => obj(send(cls(name), sel('alloc')));
  const string = (s: string) => own(obj(sendText(make('NSString'), sel('initWithUTF8String:'), c(s))));

  /** `selector`, ready to be sent to `target` on the main thread. */
  const prepare = (target: bigint, selector: string): bigint => {
    const signature = obj(sendObject(target, sel('methodSignatureForSelector:'), sel(selector)));
    if (signature === 0n) throw new Error(`This macOS has a save panel with no ${selector}.`);
    const invocation = own(obj(sendObject(cls('NSInvocation'), sel('invocationWithMethodSignature:'), signature)));
    send(invocation, sel('retain'));
    sendObject(invocation, sel('setSelector:'), sel(selector));
    sendObject(invocation, sel('setTarget:'), target);
    // So what it answers is held by the invocation, not by the main thread's pool.
    send(invocation, sel('retainArguments'));
    return invocation;
  };
  const perform = (target: bigint, selector: string, argument: bigint, wait: boolean) =>
    sendOnMain(target, sel('performSelectorOnMainThread:withObject:waitUntilDone:'), sel(selector), argument, wait);
  const answerOf = (invocation: bigint): bigint => {
    const out = new BigUint64Array(1);
    sendBytes(invocation, sel('getReturnValue:'), new Uint8Array(out.buffer));
    return out[0]!;
  };
  /** Sends `selector` on the main thread, and answers the object it answers. */
  const ask = (target: bigint, selector: string): bigint => {
    const invocation = prepare(target, selector);
    perform(invocation, 'invoke', 0n, true);
    return answerOf(invocation);
  };

  try {
    const NSSavePanel = cls('NSSavePanel');
    if (NSSavePanel === 0n) throw new Error('AppKit is not loaded in this process.');
    const panel = ask(NSSavePanel, 'savePanel');
    if (panel === 0n) throw new Error('AppKit gave no save panel.');

    const extensions = (options.accept ?? []).flatMap(filter => filter.extensions).map(e => e.replace(/^\./, ''));
    // Deprecated for one that takes UTTypes, which an extension the system does not know has none of.
    if (extensions.length > 0 && asks(panel, sel('respondsToSelector:'), sel('setAllowedFileTypes:')) === true) {
      const types = own(obj(send(make('NSMutableArray'), sel('init'))));
      for (const extension of extensions) sendObject(types, sel('addObject:'), string(extension));
      perform(panel, 'setAllowedFileTypes:', types, true);
    }
    if (options.startIn !== undefined) {
      const folder = own(obj(sendObject(make('NSURL'), sel('initFileURLWithPath:'), string(options.startIn))));
      perform(panel, 'setDirectoryURL:', folder, true);
    }
    // After the types: setting those puts the first one's extension on the name.
    perform(panel, 'setNameFieldStringValue:', string(options.name), true);

    const running = prepare(panel, 'runModal');
    sendBytes(running, sel('setReturnValue:'), new Uint8Array(new BigUint64Array([OPEN]).buffer));
    perform(running, 'invoke', 0n, false);
    let answer = answerOf(running);
    for (; answer === OPEN; answer = answerOf(running)) {
      await pause();
    }
    if (answer !== CHOSEN) return null;
    const url = ask(panel, 'URL');
    const path = url === 0n ? 0n : ask(url, 'path');
    if (path === 0n) throw new Error('The save panel was answered with no file.');
    return String(readText(path, sel('UTF8String')));
  } finally {
    for (const o of owned) send(o, sel('release'));
  }
}

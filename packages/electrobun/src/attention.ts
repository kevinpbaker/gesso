import type { BunFfi, Ffi } from './awake';

/**
 * Asks for the person's attention from the Dock, on macOS: the
 * application's icon bounces until they bring the application forward.
 *
 * For a window that has put a question to the person on its own screen
 * (an AI agent's action that needs their approval, `useAgentConfirm`)
 * while they are somewhere else. A window on another Space, or behind
 * another application, shows that question to nobody: with
 * `keepRunningWhenCovered` its page counts as visible, so the question
 * is drawn, and the agent waits until it is withdrawn, two minutes
 * later. Bringing the window forward instead would take the keyboard
 * from whatever the person is typing in; a bounce asks. Clicking the
 * icon brings the application forward, and macOS moves to the Space its
 * window is on. Give it to `createScreenAgent`'s `attach`:
 *
 *   import * as ffi from 'bun:ffi';
 *   screen.attach(send, {
 *     onAsking: () => {
 *       const why = askForAttention(ffi);
 *       if (why !== null) console.warn(`The person is not told the app is asking: ${why}`);
 *     }
 *   });
 *
 * It is `-[NSApplication requestUserAttention:NSCriticalRequest]`, sent
 * to the main thread with `performSelectorOnMainThread:withObject:waitUntilDone:`
 * because AppKit is not to be used from Bun's thread. That passes an
 * object, and the argument wanted is a number: the object passed is nil,
 * which arrives as 0, which is `NSCriticalRequest`. A critical request
 * bounces until the application is active, and does nothing when it
 * already is, which is when the person can see the question already.
 *
 * @param ffi The `bun:ffi` module.
 * @returns null once asked (and on any platform but macOS, where there is nothing to do), else why not.
 */
export function askForAttention(
  ffi: BunFfi,
  platform: string = (globalThis as { process?: { platform?: string } }).process?.platform ?? ''
): string | null {
  if (platform !== 'darwin') return null;
  const { dlopen, FFIType } = ffi as unknown as Ffi;
  const objc = '/usr/lib/libobjc.A.dylib';
  const id = FFIType.u64;
  const open = (args: readonly unknown[], returns: unknown) =>
    dlopen(objc, { objc_msgSend: { args, returns } }).symbols.objc_msgSend!;
  const names = dlopen(objc, {
    objc_getClass: { args: [FFIType.cstring], returns: id },
    sel_registerName: { args: [FFIType.cstring], returns: id }
  }).symbols;
  const send = open([id, id], id);
  const asks = open([id, id, id], FFIType.bool);
  const sendOnMain = open([id, id, id, id, FFIType.bool], FFIType.void);

  const c = (s: string) => new TextEncoder().encode(`${s}\0`);
  const sel = (name: string) => BigInt(names.sel_registerName!(c(name)) as bigint);
  const cls = (name: string) => BigInt(names.objc_getClass!(c(name)) as bigint);

  const application = cls('NSApplication');
  if (application === 0n) return 'AppKit is not loaded in this process.';
  const app = BigInt(send(application, sel('sharedApplication')) as bigint);
  if (app === 0n) return 'There is no NSApplication.';
  if (asks(app, sel('respondsToSelector:'), sel('requestUserAttention:')) !== true)
    return 'This NSApplication cannot ask for attention.';
  // nil arrives as 0: NSCriticalRequest.
  sendOnMain(
    app,
    sel('performSelectorOnMainThread:withObject:waitUntilDone:'),
    sel('requestUserAttention:'),
    0n,
    false
  );
  return null;
}

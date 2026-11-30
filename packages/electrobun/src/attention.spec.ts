import { describe, expect, it } from 'vitest';

import { askForAttention } from './attention';
import type { BunFfi } from './awake';

/**
 * The Objective-C runtime, faked: classes and selectors are numbered by
 * name, and a message is answered by its selector's name. Records what
 * was sent to the main thread.
 */
function fakeRuntime(options: { appKit?: boolean; responds?: boolean } = {}) {
  const names = new Map<bigint, string>();
  const ids = new Map<string, bigint>();
  let next = 1000n;
  const named = (s: string) => {
    if (s === 'class NSApplication' && options.appKit === false) return 0n;
    let n = ids.get(s);
    if (n === undefined) {
      n = next++;
      ids.set(s, n);
      names.set(n, s);
    }
    return n;
  };
  const text = (b: Uint8Array) => new TextDecoder().decode(b).replace(/\0$/, '');
  const APP = 1n;
  const onMain: { target: bigint; selector: string; object: unknown; wait: boolean }[] = [];
  const msgSend = (...args: unknown[]): unknown => {
    const [target, s, a, b, wait] = args as [bigint, bigint, unknown, unknown, unknown];
    switch (names.get(s)) {
      case 'sharedApplication':
        return APP;
      case 'respondsToSelector:':
        return target === APP && options.responds !== false && names.get(a as bigint) === 'requestUserAttention:';
      case 'performSelectorOnMainThread:withObject:waitUntilDone:':
        onMain.push({ target, selector: names.get(a as bigint)!, object: b, wait: wait === true });
        return undefined;
      default:
        throw new Error(`unexpected message ${names.get(s)}`);
    }
  };
  const ffi = {
    FFIType: { u64: 'u64', cstring: 'cstring', bool: 'bool', void: 'void', ptr: 'ptr' },
    dlopen: (_path: string, symbols: Record<string, unknown>) => ({
      symbols: Object.fromEntries(
        Object.keys(symbols).map(k => [
          k,
          k === 'objc_msgSend'
            ? msgSend
            : (b: Uint8Array) => named(`${k === 'objc_getClass' ? 'class ' : ''}${text(b)}`)
        ])
      )
    })
  };
  return { ffi: ffi as unknown as BunFfi, onMain, APP };
}

describe('askForAttention', () => {
  it('asks NSApplication for critical attention, on the main thread, without waiting', () => {
    const rt = fakeRuntime();
    expect(askForAttention(rt.ffi, 'darwin')).toBeNull();
    // nil arrives as the request type 0, NSCriticalRequest: the icon bounces until the app is brought forward.
    expect(rt.onMain).toEqual([{ target: rt.APP, selector: 'requestUserAttention:', object: 0n, wait: false }]);
  });

  it('does nothing off macOS', () => {
    const rt = fakeRuntime();
    expect(askForAttention(rt.ffi, 'win32')).toBeNull();
    expect(askForAttention(rt.ffi, 'linux')).toBeNull();
    expect(rt.onMain).toEqual([]);
  });

  it('says why when it cannot', () => {
    expect(askForAttention(fakeRuntime({ appKit: false }).ffi, 'darwin')).toMatch(/AppKit is not loaded/);
    expect(askForAttention(fakeRuntime({ responds: false }).ffi, 'darwin')).toMatch(/cannot ask for attention/);
  });
});

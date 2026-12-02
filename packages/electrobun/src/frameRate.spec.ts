import { describe, expect, it } from 'vitest';

import type { BunFfi } from './awake';
import { drawAtDisplayRate } from './frameRate';

const FLAG = 'PreferPageRenderingUpdatesNear60FPSEnabled';

/**
 * The Objective-C runtime, faked for one web view: classes and
 * selectors are numbered, an NSInvocation records its target, selector
 * and arguments and runs when it is performed on the main thread, and
 * WebKit's feature list holds the flags it is given.
 */
function fakeRuntime(options: { webView?: boolean; flags?: string[]; keepsOn?: boolean; featureFlags?: boolean } = {}) {
  const names = new Map<bigint, string>();
  const ids = new Map<string, bigint>();
  let next = 1000n;
  const named = (s: string) => {
    let n = ids.get(s);
    if (n === undefined) {
      n = next++;
      ids.set(s, n);
      names.set(n, s);
    }
    return n;
  };
  const text = (b: Uint8Array) => new TextDecoder().decode(b).replace(/\0$/, '');
  const u64 = (b: Uint8Array) => new BigUint64Array(b.slice(0, 8).buffer)[0]!;
  const IMPL = 1n;
  const WEB = 2n;
  const PREFS = 3n;
  const FEATURES = 4n;
  const flags = options.flags ?? ['SomethingElse', FLAG];
  const feature = (index: number) => 500n + BigInt(index);
  const enabled = new Map(flags.map((_, i) => [feature(i), true]));
  const strings = new Map<bigint, string>();
  const live = new Set<bigint>();
  type Invocation = { target?: bigint; selector?: string; args: Map<number, Uint8Array>; answer?: bigint };
  const invocations = new Map<bigint, Invocation>();
  /** What ran on the main thread, in order. */
  const onMain: { selector: string; target: bigint }[] = [];
  const WKPreferences = named('class WKPreferences');

  const run = (inv: Invocation): bigint => {
    switch (inv.selector) {
      case 'valueForKeyPath:':
        expect(strings.get(u64(inv.args.get(2)!))).toBe('configuration.preferences');
        return PREFS;
      case '_features':
        return FEATURES;
      case '_setEnabled:forFeature:':
        if (!options.keepsOn) enabled.set(u64(inv.args.get(3)!), inv.args.get(2)![0] !== 0);
        return 0n;
      case '_isEnabledForFeature:':
        return enabled.get(u64(inv.args.get(2)!)) ? 1n : 0n;
      default:
        throw new Error(`unexpected invocation ${inv.selector}`);
    }
  };

  const msgSend = (...args: unknown[]): unknown => {
    const [target, s, a, b] = args as [bigint, bigint, unknown, unknown];
    const selector = names.get(s)!;
    switch (selector) {
      case 'respondsToSelector:': {
        const asked = names.get(a as bigint)!;
        if (target === IMPL) return asked === 'webView';
        if (target === WKPreferences) return options.featureFlags !== false && asked === '_features';
        if (target === PREFS) return options.featureFlags !== false && asked.endsWith('Feature:');
        if (enabled.has(target)) return asked === 'key';
        return false;
      }
      case 'webView':
        return options.webView === false ? 0n : WEB;
      case 'alloc': {
        const o = next++;
        live.add(o);
        return o;
      }
      case 'initWithUTF8String:':
        strings.set(target, text(a as Uint8Array));
        return target;
      case 'release':
        live.delete(target);
        return 0n;
      case 'methodSignatureForSelector:':
        return 900n;
      case 'invocationWithMethodSignature:': {
        const o = next++;
        invocations.set(o, { args: new Map() });
        return o;
      }
      case 'retain':
      case 'retainArguments':
        return target;
      case 'setSelector:':
        invocations.get(target)!.selector = names.get(a as bigint)!;
        return 0n;
      case 'setTarget:':
        invocations.get(target)!.target = a as bigint;
        return 0n;
      case 'setArgument:atIndex:':
        invocations.get(target)!.args.set(Number(b), (a as Uint8Array).slice());
        return undefined;
      case 'performSelectorOnMainThread:withObject:waitUntilDone:': {
        expect(names.get(a as bigint)).toBe('invoke');
        expect(args[4]).toBe(true);
        const inv = invocations.get(target)!;
        onMain.push({ selector: inv.selector!, target: inv.target! });
        inv.answer = run(inv);
        return undefined;
      }
      case 'getReturnValue:':
        new BigUint64Array((a as Uint8Array).buffer)[0] = invocations.get(target)!.answer!;
        return undefined;
      case 'count':
        return BigInt(flags.length);
      case 'objectAtIndex:':
        return feature(Number(a));
      case 'key': {
        const key = 700n + (target - 500n);
        strings.set(key, flags[Number(target - 500n)]!);
        return key;
      }
      case 'UTF8String':
        return strings.get(target);
      default:
        throw new Error(`unexpected message ${selector}`);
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
  return { ffi: ffi as unknown as BunFfi, onMain, live, enabled, feature, IMPL, PREFS, WEB };
}

describe('drawAtDisplayRate', () => {
  it('turns WebKit’s 60-a-second flag off in the web view’s preferences, on the main thread', () => {
    const rt = fakeRuntime();
    expect(drawAtDisplayRate(rt.IMPL, rt.ffi, 'darwin')).toBeNull();
    expect(rt.enabled.get(rt.feature(1))).toBe(false);
    // Only the flag it is after.
    expect(rt.enabled.get(rt.feature(0))).toBe(true);
    expect(rt.onMain.map(m => m.selector)).toEqual([
      'valueForKeyPath:',
      '_features',
      '_setEnabled:forFeature:',
      '_isEnabledForFeature:'
    ]);
    expect(rt.onMain[0]!.target).toBe(rt.WEB);
    expect(rt.onMain[2]!.target).toBe(rt.PREFS);
  });

  it('releases the string it made', () => {
    const rt = fakeRuntime();
    drawAtDisplayRate(rt.IMPL, rt.ffi, 'darwin');
    expect([...rt.live]).toEqual([]);
  });

  it('takes Electrobun’s pointer as a number or a bigint', () => {
    expect(drawAtDisplayRate(1, fakeRuntime().ffi, 'darwin')).toBeNull();
  });

  it('does nothing off macOS', () => {
    const rt = fakeRuntime();
    expect(drawAtDisplayRate(rt.IMPL, rt.ffi, 'win32')).toBeNull();
    expect(drawAtDisplayRate(rt.IMPL, rt.ffi, 'linux')).toBeNull();
    expect(rt.onMain).toEqual([]);
  });

  it('says why when it cannot', () => {
    expect(drawAtDisplayRate(null, fakeRuntime().ffi, 'darwin')).toMatch(/once the page has loaded/);
    expect(drawAtDisplayRate(7n, fakeRuntime().ffi, 'darwin')).toMatch(/not a WKWebViewImpl/);
    expect(drawAtDisplayRate(1n, fakeRuntime({ webView: false }).ffi, 'darwin')).toMatch(/no WKWebView yet/);
    expect(drawAtDisplayRate(1n, fakeRuntime({ featureFlags: false }).ffi, 'darwin')).toMatch(/no feature flags/);
    expect(drawAtDisplayRate(1n, fakeRuntime({ flags: ['SomethingElse'] }).ffi, 'darwin')).toMatch(/has no PreferPage/);
    expect(drawAtDisplayRate(1n, fakeRuntime({ keepsOn: true }).ffi, 'darwin')).toMatch(/kept PreferPage.* on/);
  });
});

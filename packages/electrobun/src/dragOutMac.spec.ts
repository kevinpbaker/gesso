/** Which messages AppKit is sent, and in what order. The drag itself is `pnpm check:desktop`'s. */
import { describe, expect, it } from 'vitest';

import type { BunFfi } from './awake';
import { dragFilesOnMac } from './dragOutMac';

/**
 * The Objective-C runtime, faked as far as names go: classes and selectors
 * are numbered, an invocation keeps what it is given, and every message
 * is answered by `answers`, or with a new object.
 */
function fakeAppKit(answers: Record<string, bigint> = {}) {
  const names = new Map<bigint, string>();
  let next = 1000n;
  const made = (name: string): bigint => {
    names.set(++next, name);
    return next;
  };
  const ids = new Map<string, bigint>();
  const named = (kind: string) => (text: Uint8Array) => {
    const name = new TextDecoder().decode(text).replace(/\0$/, '');
    if (!ids.has(kind + name)) ids.set(kind + name, made(name));
    return ids.get(kind + name)!;
  };
  const nameOf = (o: unknown) => names.get(BigInt(o as bigint)) ?? '';
  const sent: string[] = [];
  let pools = 0;
  let retained = 0;
  const invocations = new Map<bigint, { target: bigint; selector: string; answer: bigint }>();

  const message = (...args: unknown[]): unknown => {
    const [target, selector, ...rest] = args as [bigint, bigint, ...unknown[]];
    const name = nameOf(selector);
    switch (name) {
      case 'methodSignatureForSelector:':
        return 1n;
      case 'invocationWithMethodSignature:': {
        const o = made('an invocation');
        invocations.set(o, { target: 0n, selector: '', answer: 0n });
        return o;
      }
      case 'retain':
        retained++;
        return target;
      case 'alloc':
        retained++;
        return made(nameOf(target));
      case 'setSelector:':
        invocations.get(target)!.selector = nameOf(rest[0]);
        return 0n;
      case 'setTarget:':
        invocations.get(target)!.target = rest[0] as bigint;
        return 0n;
      case 'performSelectorOnMainThread:withObject:waitUntilDone:': {
        if (nameOf(rest[0]) === 'release') {
          retained--;
          return undefined;
        }
        const invocation = invocations.get(target)!;
        sent.push(invocation.selector);
        invocation.answer = answers[invocation.selector] ?? made(`from ${invocation.selector}`);
        return undefined;
      }
      case 'getReturnValue:':
        (rest[0] as Uint8Array).set(new Uint8Array(new BigUint64Array([invocations.get(target)!.answer]).buffer));
        return undefined;
      case 'isKindOfClass:':
        return nameOf(target) === 'from contentView';
      case 'addObject:':
        sent.push('addObject:');
        return 0n;
      default:
        return target;
    }
  };
  const symbols = {
    objc_getClass: named('class '),
    sel_registerName: named('selector '),
    objc_autoreleasePoolPush: () => BigInt(++pools),
    objc_autoreleasePoolPop: () => void pools--,
    objc_msgSend: message
  };
  const ffi = {
    dlopen: () => ({ symbols }),
    FFIType: { u64: 'u64', bool: 'bool', cstring: 'cstring', void: 'void', ptr: 'ptr' }
  } as unknown as BunFfi;
  return { ffi, sent, left: () => ({ pools, retained }) };
}

describe('dragFilesOnMac', () => {
  it('starts one drag with an item for each file, and lets go of what it made', () => {
    const { ffi, sent, left } = fakeAppKit({ pressedMouseButtons: 1n });
    const picture = { png: new Uint8Array([1]), width: 100, height: 40, x: 10, y: 20 };
    const release = dragFilesOnMac({ paths: ['/a é.csv', '/b.txt'], picture }, ffi);
    expect(sent.filter(selector => selector === 'addObject:')).toHaveLength(2);
    expect(sent.filter(selector => selector === 'setDraggingFrame:contents:')).toHaveLength(2);
    expect(sent.at(-1)).toBe('beginDraggingSessionWithItems:event:source:');
    expect(left()).toEqual({ pools: 0, retained: 0 });
    // The window is told that the button is up, which AppKit kept for itself.
    (release as () => void)();
    expect(sent.at(-1)).toBe('sendEvent:');
    expect(left()).toEqual({ pools: 0, retained: 0 });
  });

  it('says why there is no drag, before it has made anything', () => {
    for (const [answers, why] of [
      [{ pressedMouseButtons: 0n }, 'The button is up already.'],
      [
        { pressedMouseButtons: 1n, 'windowWithWindowNumber:': 0n },
        'The pointer is over no window of this application.'
      ],
      [{ pressedMouseButtons: 1n, contentView: 0n }, 'The window under the pointer has no web view.']
    ] as const) {
      const { ffi, sent, left } = fakeAppKit(answers);
      expect(dragFilesOnMac({ paths: ['/a'] }, ffi)).toBe(why);
      expect(sent).not.toContain('beginDraggingSessionWithItems:event:source:');
      expect(left()).toEqual({ pools: 0, retained: 0 });
    }
  });
});

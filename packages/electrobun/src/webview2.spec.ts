import { describe, expect, it } from 'vitest';

import type { BunFfi } from './awake';
import {
  ELECTROBUN_WEBVIEW2_ARGUMENTS,
  keepWebView2Running,
  WEBVIEW2_ARGUMENTS_VARIABLE,
  webview2Arguments
} from './webview2';

/** kernel32, faked: records each variable set, as the text Windows would read. */
function fakeKernel32(answer: boolean = true) {
  const set: [string, string][] = [];
  const opened: string[] = [];
  const read = (units: Uint16Array) => {
    expect(units.at(-1)).toBe(0);
    return String.fromCharCode(...units.subarray(0, -1));
  };
  const ffi = {
    FFIType: { u64: 'u64', cstring: 'cstring', bool: 'bool', void: 'void', ptr: 'ptr' },
    dlopen: (path: string) => {
      opened.push(path);
      return {
        symbols: {
          SetEnvironmentVariableW: (name: Uint16Array, value: Uint16Array) => {
            set.push([read(name), read(value)]);
            return answer;
          }
        }
      };
    }
  } as unknown as BunFfi;
  return { ffi, set, opened };
}

describe("WebView2's arguments", () => {
  it("keep Electrobun's own and add what keeps a hidden page running, with one --disable-features", () => {
    const said = webview2Arguments().split(' ');
    expect(said.filter(each => each.startsWith('--disable-features='))).toEqual([
      '--disable-features=msWebOOUI,msPdfOOUI,msSmartScreenProtection,CalculateNativeWinOcclusion'
    ]);
    for (const each of ELECTROBUN_WEBVIEW2_ARGUMENTS.split(' ').filter(w => !w.startsWith('--disable-features=')))
      expect(said).toContain(each);
    expect(said).toEqual(
      expect.arrayContaining([
        '--disable-background-timer-throttling',
        '--disable-renderer-backgrounding',
        '--disable-backgrounding-occluded-windows'
      ])
    );
    expect(said[0]).toMatch(/^--disable-features=/);
  });

  it('give each switch once, and each feature once', () => {
    const said = webview2Arguments(
      '--disable-features=A,B  --disable-background-timer-throttling --disable-features=B,C'
    ).split(' ');
    expect(said).toEqual([
      '--disable-features=A,B,C,CalculateNativeWinOcclusion',
      '--disable-background-timer-throttling',
      '--disable-renderer-backgrounding',
      '--disable-backgrounding-occluded-windows'
    ]);
  });
});

describe('keepWebView2Running', () => {
  it('sets the variable in the process through kernel32 on Windows, and notes it in the environment', () => {
    const { ffi, set, opened } = fakeKernel32();
    const env: Record<string, string | undefined> = {};
    expect(keepWebView2Running(ffi, 'win32', env)).toBeNull();
    expect(opened).toEqual(['kernel32.dll']);
    expect(set).toEqual([[WEBVIEW2_ARGUMENTS_VARIABLE, webview2Arguments()]]);
    expect(env[WEBVIEW2_ARGUMENTS_VARIABLE]).toBe(webview2Arguments());
  });

  it('does nothing on macOS or Linux', () => {
    for (const platform of ['darwin', 'linux']) {
      const { ffi, opened } = fakeKernel32();
      expect(keepWebView2Running(ffi, platform, {})).toBeNull();
      expect(opened).toEqual([]);
    }
  });

  it("leaves the person's own value as they set it", () => {
    const { ffi, set } = fakeKernel32();
    const env = { [WEBVIEW2_ARGUMENTS_VARIABLE]: '--their-own' };
    expect(keepWebView2Running(ffi, 'win32', env)).toMatch(/left as it is/);
    expect(set).toEqual([]);
    expect(env[WEBVIEW2_ARGUMENTS_VARIABLE]).toBe('--their-own');
  });

  it('says why when Windows refuses, and does not note a value it did not set', () => {
    const { ffi } = fakeKernel32(false);
    const env: Record<string, string | undefined> = {};
    expect(keepWebView2Running(ffi, 'win32', env)).toMatch(/refused/);
    expect(env[WEBVIEW2_ARGUMENTS_VARIABLE]).toBeUndefined();
  });

  it('says why when kernel32 cannot be opened', () => {
    const ffi = {
      FFIType: {},
      dlopen: () => {
        throw new Error('no such library');
      }
    } as unknown as BunFfi;
    expect(keepWebView2Running(ffi, 'win32', {})).toMatch(/kernel32 could not be reached: Error: no such library/);
  });
});

/**
 * What each system's save dialog is asked, and what is made of its
 * answer, against stand-ins for `bun:ffi` and for `zenity` and `kdialog`.
 *
 * A stand-in cannot say whether a dialog comes up. `pnpm check:desktop`
 * has a page save a file through the real one on macOS, Windows and
 * Linux; what is here is what that run does not reach: Cancel, a name
 * the system refuses, a desktop with no portal.
 */
import { describe, expect, it } from 'vitest';

import type { BunFfi } from './awake';
import { hasSaveDialog, showSaveDialog, type RunDialog } from './saveDialog';
import { saveRequest } from './saveDialogPortal';

const CSV = [{ description: 'CSV files', extensions: ['.csv', '.tsv'] }];
const FFIType = {
  u64: 'u64',
  i64: 'i64',
  u32: 'u32',
  i32: 'i32',
  cstring: 'cstring',
  bool: 'bool',
  void: 'void',
  ptr: 'ptr'
};

describe('showSaveDialog on a Linux desktop with no portal', () => {
  /** Answers each command by its name; one not named is not installed. */
  function commands(answers: Record<string, { code: number; out: string }>) {
    const ran: (readonly string[])[] = [];
    const run: RunDialog = async command => {
      ran.push(command);
      return answers[command[0]!] ?? null;
    };
    return { ran, run };
  }

  it('asks zenity, which asks before replacing a file', async () => {
    const { ran, run } = commands({ zenity: { code: 0, out: '/home/k/a b.csv\n' } });
    const path = await showSaveDialog({ name: 'a.csv', accept: CSV, startIn: '/home/k/' }, undefined, 'linux', run);
    expect(path).toBe('/home/k/a b.csv');
    expect(ran).toEqual([
      [
        'zenity',
        '--file-selection',
        '--save',
        '--confirm-overwrite',
        '--title=Save',
        '--filename=/home/k/a.csv',
        '--file-filter=CSV files | *.csv *.tsv'
      ]
    ]);
  });

  it('asks kdialog where there is no zenity', async () => {
    const { ran, run } = commands({ kdialog: { code: 0, out: '/home/k/a.csv\n' } });
    expect(await showSaveDialog({ name: 'a.csv' }, undefined, 'linux', run)).toBe('/home/k/a.csv');
    expect(ran.at(-1)).toEqual(['kdialog', '--getsavefilename', 'a.csv']);
  });

  it('takes Cancel for an answer, and does not ask again with the other', async () => {
    const { ran, run } = commands({ zenity: { code: 1, out: '' }, kdialog: { code: 0, out: '/x' } });
    expect(await showSaveDialog({ name: 'a.csv' }, undefined, 'linux', run)).toBeNull();
    expect(ran).toHaveLength(1);
  });

  it('says so when nothing can show one, rather than answering as Cancel', async () => {
    const { run } = commands({ zenity: { code: 255, out: '' } });
    await expect(showSaveDialog({ name: 'a.csv' }, undefined, 'linux', run)).rejects.toThrow(/neither zenity nor/);
  });

  it('goes on to them when GIO cannot be loaded', async () => {
    const { run } = commands({ zenity: { code: 0, out: '/home/k/a.csv' } });
    const ffi = {
      FFIType,
      dlopen: () => {
        throw new Error('cannot open shared object file');
      }
    } as unknown as BunFfi;
    expect(await showSaveDialog({ name: 'a.csv' }, ffi, 'linux', run)).toBe('/home/k/a.csv');
  });
});

describe('saveRequest', () => {
  it("spells the portal's arguments in GVariant's text, a name's quotes and a folder's bytes included", () => {
    expect(
      saveRequest({ name: "Ana's \\ orders.csv", startIn: "/home/k/é's", accept: CSV }, 'gesso1', 'x11:400003')
    ).toBe(
      "('x11:400003', 'Save', {'handle_token': <'gesso1'>, 'current_name': <'Ana\\'s \\\\ orders.csv'>, " +
        "'current_folder': <b'/home/k/\\303\\251\\047s'>, " +
        "'filters': <[('CSV files', [(uint32 0, '*.csv'), (uint32 0, '*.tsv')])]>})"
    );
  });
});

describe('showSaveDialog on Windows', () => {
  /** `kernel32`, with a dialog that is open for two looks and then writes `chosen`. */
  function windows(chosen: string | null) {
    const views = new Map<number, ArrayBufferView>();
    let address = 0x1000;
    let looks = 0;
    const asked: { name?: string; filter?: string; extension?: string; owner?: bigint } = {};
    let file: Uint16Array | undefined;
    const at = (fields: DataView, offset: number) => views.get(Number(fields.getBigUint64(offset, true)));
    const wide = (view: ArrayBufferView | undefined) =>
      view === undefined ? undefined : String.fromCharCode(...(view as Uint16Array)).replace(/\0+$/, '');
    const symbols = {
      LoadLibraryW: () => 7n,
      GetProcAddress: (_library: bigint, name: Uint8Array) =>
        new TextDecoder().decode(name) === 'GetSaveFileNameW\0' ? 9n : 0n,
      CreateThread: (_a: bigint, _b: bigint, start: bigint, parameter: Uint8Array) => {
        expect(start).toBe(9n);
        const fields = new DataView(parameter.buffer);
        expect(fields.getUint32(0, true)).toBe(152);
        file = at(fields, 48) as Uint16Array;
        asked.name = String.fromCharCode(...file.subarray(0, file.indexOf(0)));
        asked.filter = wide(at(fields, 24));
        asked.extension = wide(at(fields, 104));
        asked.owner = fields.getBigUint64(8, true);
        return 11n;
      },
      WaitForSingleObject: () => {
        if (looks++ < 2) return 0x102;
        if (chosen !== null) {
          file!.fill(0);
          file!.set([...chosen].map(c => c.charCodeAt(0)));
        }
        return 0;
      },
      GetExitCodeThread: (_thread: bigint, out: Uint8Array) => {
        out[0] = chosen === null ? 0 : 1;
        return true;
      },
      CloseHandle: () => true
    };
    const ffi = {
      FFIType,
      ptr: (view: ArrayBufferView) => {
        views.set(address, view);
        return address++;
      },
      dlopen: () => ({ symbols })
    } as unknown as BunFfi;
    return { ffi, asked };
  }

  it("fills in GetSaveFileNameW's structure and answers with what the person chose", async () => {
    const { ffi, asked } = windows('C:\\Users\\k\\orders.csv');
    const options = { name: 'Q3/Q4: "all"?.csv', accept: CSV, nativeWindow: 42 };
    expect(await showSaveDialog(options, ffi, 'win32')).toBe('C:\\Users\\k\\orders.csv');
    expect(asked).toEqual({
      // Windows shows nothing at all for a name with these in it.
      name: 'Q3-Q4- -all--.csv',
      filter: 'CSV files\0*.csv;*.tsv',
      extension: 'csv',
      owner: 42n
    });
  });

  it('answers null for Cancel', async () => {
    expect(await showSaveDialog({ name: 'a.csv' }, windows(null).ffi, 'win32')).toBeNull();
  });
});

describe('showSaveDialog on macOS', () => {
  /** The Objective-C runtime with a save panel in it, which `answer`s after two looks. */
  function mac(answer: 0 | 1) {
    const ids = new Map<string, bigint>();
    const names = new Map<bigint, string>();
    let next = 100n;
    const named = (name: string) => {
      const id = ids.get(name) ?? next++;
      ids.set(name, id);
      names.set(id, name);
      return id;
    };
    const strings = new Map<bigint, string>();
    const lists = new Map<bigint, bigint[]>();
    const live = new Set<bigint>();
    interface Invocation {
      target?: bigint;
      selector?: string;
      answer: bigint;
      looks: number;
    }
    const invocations = new Map<bigint, Invocation>();
    const PANEL = 1n;
    const URL = 2n;
    const PATH = 3n;
    strings.set(PATH, '/Users/k/orders.csv');
    const panel: Record<string, unknown> = {};
    const text = (bytes: Uint8Array) => new TextDecoder().decode(bytes).replace(/\0$/, '');
    const word = (bytes: Uint8Array) => new BigUint64Array(bytes.buffer);

    const send = (target: bigint, selector: bigint, a?: unknown, b?: unknown, wait?: unknown): unknown => {
      const invocation = invocations.get(target);
      switch (names.get(selector)) {
        case 'alloc':
          live.add(next);
          return next++;
        case 'init':
          lists.set(target, []);
          return target;
        case 'initWithUTF8String:':
          strings.set(target, text(a as Uint8Array));
          return target;
        case 'initFileURLWithPath:':
          strings.set(target, `file:${strings.get(a as bigint)}`);
          return target;
        case 'addObject:':
          lists.get(target)!.push(a as bigint);
          return 0n;
        case 'respondsToSelector:':
          return true;
        case 'methodSignatureForSelector:':
          return 50n;
        case 'invocationWithMethodSignature:': {
          const id = next++;
          invocations.set(id, { answer: 0n, looks: 0 });
          return id;
        }
        case 'retain':
          live.add(target);
          return target;
        case 'release':
          expect(live.delete(target)).toBe(true);
          return 0n;
        case 'setSelector:':
          invocation!.selector = names.get(a as bigint)!;
          return 0n;
        case 'setTarget:':
          invocation!.target = a as bigint;
          return 0n;
        case 'setReturnValue:':
          invocation!.answer = word(a as Uint8Array)[0]!;
          return 0n;
        case 'getReturnValue:':
          if (invocation!.selector === 'runModal' && ++invocation!.looks === 3) invocation!.answer = BigInt(answer);
          word(a as Uint8Array)[0] = invocation!.answer;
          return 0n;
        case 'performSelectorOnMainThread:withObject:waitUntilDone:': {
          const performed = names.get(a as bigint)!;
          if (invocation === undefined) {
            const value = b as bigint;
            panel[performed] = lists.get(value)?.map(each => strings.get(each)) ?? strings.get(value);
          } else if (invocation.selector === 'runModal') {
            // The one that would hold this thread up for as long as the person takes.
            expect(wait).toBe(false);
          } else {
            invocation.answer = { savePanel: PANEL, URL, path: PATH }[invocation.selector!]!;
          }
          return 0n;
        }
        case 'UTF8String':
          return strings.get(target);
        case 'retainArguments':
          return 0n;
        default:
          throw new Error(`unexpected ${names.get(selector)}`);
      }
    };
    const ffi = {
      FFIType,
      dlopen: () => ({
        symbols: {
          objc_msgSend: send,
          objc_getClass: (name: Uint8Array) => named(`class ${text(name)}`),
          sel_registerName: (name: Uint8Array) => named(text(name))
        }
      })
    } as unknown as BunFfi;
    return { ffi, panel, live };
  }

  it('sets up the panel, and answers with the path of what was chosen', async () => {
    const { ffi, panel, live } = mac(1);
    const path = await showSaveDialog({ name: 'orders.csv', accept: CSV, startIn: '/Users/k' }, ffi, 'darwin');
    expect(path).toBe('/Users/k/orders.csv');
    expect(panel).toEqual({
      'setAllowedFileTypes:': ['csv', 'tsv'],
      'setDirectoryURL:': 'file:/Users/k',
      'setNameFieldStringValue:': 'orders.csv'
    });
    // Everything made for it has been let go.
    expect(live.size).toBe(0);
  });

  it('answers null for Cancel', async () => {
    expect(await showSaveDialog({ name: 'a.csv' }, mac(0).ffi, 'darwin')).toBeNull();
  });
});

describe('a save dialog without bun:ffi', () => {
  it('is there on Linux, where commands show one, and not on macOS or Windows', async () => {
    expect(['linux', 'darwin', 'win32'].map(platform => hasSaveDialog(undefined, platform))).toEqual([
      true,
      false,
      false
    ]);
    await expect(showSaveDialog({ name: 'a.csv' }, undefined, 'darwin')).rejects.toThrow(/bun:ffi/);
  });
});

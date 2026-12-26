/**
 * The drag, as the source of a thread of its own: Windows runs one until
 * the button is let go, and answers nothing else meanwhile, so it cannot
 * be on the main process's.
 *
 * The shell makes the data, from the files' names, and the source, which
 * is told nothing here. So there is no object of ours for it to call, and
 * what an application is given is what Explorer would give it.
 *
 * A thread knows of the keys and buttons pressed in its own windows. This
 * one has none, so it is joined to the thread the press went to, or it
 * would take the button for being up and drop at once.
 */
const THREAD = `
import { CFunction, dlopen, FFIType, ptr, read } from 'bun:ffi';
const { u64, u32, i32, ptr: pointer } = FFIType;
const ole32 = dlopen('ole32.dll', {
  OleInitialize: { args: [u64], returns: i32 },
  OleUninitialize: { args: [], returns: FFIType.void },
  CoTaskMemFree: { args: [u64], returns: FFIType.void }
}).symbols;
const shell32 = dlopen('shell32.dll', {
  ILCreateFromPathW: { args: [pointer], returns: u64 },
  SHCreateShellItemArrayFromIDLists: { args: [u32, pointer, pointer], returns: i32 },
  SHDoDragDrop: { args: [u64, u64, u64, u32, pointer], returns: i32 }
}).symbols;
const user32 = dlopen('user32.dll', {
  GetWindowThreadProcessId: { args: [u64, u64], returns: u32 },
  GetForegroundWindow: { args: [], returns: u64 },
  AttachThreadInput: { args: [u32, u32, i32], returns: i32 },
  GetAsyncKeyState: { args: [i32], returns: i32 }
}).symbols;
const kernel32 = dlopen('kernel32.dll', { GetCurrentThreadId: { args: [], returns: u32 } }).symbols;
const hex = result => '0x' + (result >>> 0).toString(16);
const wide = text => Uint16Array.from(text + '\\0', letter => letter.charCodeAt(0));
// {0000010e-0000-0000-C000-000000000046}, IDataObject.
const IID = new Uint8Array([0x0e, 1, 0, 0, 0, 0, 0, 0, 0xc0, 0, 0, 0, 0, 0, 0, 0x46]);
// {b8c0bb9f-ed24-455c-83e6-d5390c4fe8c4}, the handler that has the data of a list of files.
const DATA_OF = new Uint8Array([0x9f, 0xbb, 0xc0, 0xb8, 0x24, 0xed, 0x5c, 0x45, 0x83, 0xe6, 0xd5, 0x39, 0x0c, 0x4f, 0xe8, 0xc4]);
/** One of an object's own functions, by its place among them. */
const its = (object, index, args, returns) =>
  CFunction({ ptr: read.ptr(read.ptr(Number(object), 0), index * 8), args: [u64, ...args], returns });
const release = object => object !== 0n && its(object, 2, [], u32)(object);

function drag(paths, window) {
  const started = ole32.OleInitialize(0n);
  if (started < 0) return { error: 'OLE did not start: ' + hex(started) };
  const items = paths.map(path => BigInt(shell32.ILCreateFromPathW(wide(path))));
  const here = kernel32.GetCurrentThreadId();
  const there = user32.GetWindowThreadProcessId(BigInt(user32.GetForegroundWindow()), 0n);
  const joined = user32.AttachThreadInput(here, there, 1);
  const list = new BigUint64Array(1);
  const data = new BigUint64Array(1);
  try {
    if (items.includes(0n)) return { error: 'Windows found no such file.' };
    if ((user32.GetAsyncKeyState(1) & 0x8000) === 0) return { error: 'The button is up already.' };
    let made = shell32.SHCreateShellItemArrayFromIDLists(items.length, new BigUint64Array(items), list);
    if (made >= 0) {
      made = its(list[0], 3, [u64, pointer, pointer, pointer], i32)(list[0], 0n, DATA_OF, IID, data);
    }
    if (made < 0) return { error: 'The shell made no data of the files: ' + hex(made) };
    const effect = new Uint32Array(1);
    // Copy, or a shortcut. Not a move: the file stays the application's.
    const result = shell32.SHDoDragDrop(window, data[0], 0n, 1 | 4, effect);
    // DRAGDROP_S_DROP and DRAGDROP_S_CANCEL.
    if (result !== 0x40100 && result !== 0x40101) return { error: 'Windows did not drag: ' + hex(result) };
    return { effect: result === 0x40100 ? effect[0] : 0 };
  } finally {
    if (joined) user32.AttachThreadInput(here, there, 0);
    release(data[0]);
    release(list[0]);
    for (const item of items) if (item !== 0n) ole32.CoTaskMemFree(item);
    // Not kept: a thread that has OLE and reads no messages holds others up.
    ole32.OleUninitialize();
  }
}
self.onmessage = ({ data: { paths, window } }) => {
  let said;
  try { said = drag(paths, window); } catch (error) { said = { error: String(error) }; }
  self.postMessage(said);
};
`;

/** Bun's own `Worker`, as far as this uses it. */
interface Thread {
  onmessage: ((event: { data: { error?: string; effect?: number } }) => void) | null;
  onerror: ((event: { message?: string }) => void) | null;
  postMessage(message: unknown): void;
  unref?(): void;
}

let thread: Thread | null = null;

/**
 * Has the thread ready before there is a drag. It takes a good part of a
 * second to start, and a drag that is asked for after the button is up is
 * none.
 */
export function readyToDragOnWindows(): void {
  if (thread) return;
  const url = URL.createObjectURL(new Blob([THREAD], { type: 'application/javascript' }));
  thread = new (globalThis as unknown as { Worker: new (url: string) => Thread }).Worker(url);
  // It does not keep the application open.
  thread.unref?.();
}

/**
 * Runs Windows' own drag of files that are on disk, and answers what was
 * done with them once the button is up: `copy`, `link`, or `none`. One at
 * a time, there being one pointer.
 */
export function dragFilesOnWindows(
  paths: readonly string[],
  window: number | bigint | null | undefined
): Promise<'copy' | 'link' | 'none'> {
  readyToDragOnWindows();
  const on = thread!;
  return new Promise((resolve, reject) => {
    on.onmessage = ({ data }) => {
      if (data.error !== undefined) reject(new Error(data.error));
      else resolve(data.effect === 1 ? 'copy' : data.effect === 4 ? 'link' : 'none');
    };
    on.onerror = event => {
      thread = null;
      reject(new Error(event.message ?? 'The thread to drag on did not start.'));
    };
    // The shell reads no other separator.
    on.postMessage({ paths: paths.map(path => path.replaceAll('/', '\\')), window: BigInt(window ?? 0) });
  });
}

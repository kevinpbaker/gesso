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
import { dlopen, FFIType, ptr } from 'bun:ffi';
self.onmessage = ({ data: { paths, window } }) => {
  const { u64, u32, i32, ptr: pointer } = FFIType;
  const ole32 = dlopen('ole32.dll', {
    OleInitialize: { args: [u64], returns: i32 },
    OleUninitialize: { args: [], returns: FFIType.void },
    CoTaskMemFree: { args: [u64], returns: FFIType.void }
  }).symbols;
  const shell32 = dlopen('shell32.dll', {
    ILCreateFromPathW: { args: [pointer], returns: u64 },
    SHCreateDataObject: { args: [u64, u32, pointer, u64, pointer, pointer], returns: i32 },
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
  const answer = said => self.postMessage(said);
  const started = ole32.OleInitialize(0n);
  if (started < 0) return answer({ error: 'OLE did not start: ' + hex(started) });
  const items = paths.map(path => BigInt(shell32.ILCreateFromPathW(wide(path))));
  const here = kernel32.GetCurrentThreadId();
  const there = user32.GetWindowThreadProcessId(BigInt(user32.GetForegroundWindow()), 0n);
  const joined = user32.AttachThreadInput(here, there, 1);
  try {
    if (items.includes(0n)) return answer({ error: 'Windows found no such file.' });
    if ((user32.GetAsyncKeyState(1) & 0x8000) === 0) return answer({ error: 'The button is up already.' });
    const out = new BigUint64Array(1);
    const made = shell32.SHCreateDataObject(0n, items.length, new BigUint64Array(items), 0n, IID, out);
    if (made < 0) return answer({ error: 'The shell made no data of the files: ' + hex(made) });
    const effect = new Uint32Array(1);
    // Copy, or a shortcut. Not a move: the file stays the application's.
    const result = shell32.SHDoDragDrop(window, out[0], 0n, 1 | 4, effect);
    // DRAGDROP_S_DROP and DRAGDROP_S_CANCEL.
    if (result !== 0x40100 && result !== 0x40101) return answer({ error: 'Windows did not drag: ' + hex(result) });
    answer({ effect: result === 0x40100 ? effect[0] : 0, joined });
  } finally {
    if (joined) user32.AttachThreadInput(here, there, 0);
    for (const item of items) if (item !== 0n) ole32.CoTaskMemFree(item);
    ole32.OleUninitialize();
  }
};
`;

/** Bun's own `Worker`, as far as this uses it. */
interface Thread {
  onmessage: ((event: { data: { error?: string; effect?: number } }) => void) | null;
  onerror: ((event: { message?: string }) => void) | null;
  postMessage(message: unknown): void;
  terminate(): void;
}

/**
 * Runs Windows' own drag of files that are on disk, and answers what was
 * done with them once the button is up: `copy`, `link`, or `none`.
 */
export function dragFilesOnWindows(
  paths: readonly string[],
  window: number | bigint | null | undefined
): Promise<'copy' | 'link' | 'none'> {
  const url = URL.createObjectURL(new Blob([THREAD], { type: 'application/javascript' }));
  const thread = new (globalThis as unknown as { Worker: new (url: string) => Thread }).Worker(url);
  return new Promise<'copy' | 'link' | 'none'>((resolve, reject) => {
    thread.onmessage = ({ data }) => {
      if (data.error !== undefined) reject(new Error(data.error));
      else resolve(data.effect === 1 ? 'copy' : data.effect === 4 ? 'link' : 'none');
    };
    thread.onerror = event => reject(new Error(event.message ?? 'The thread to drag on did not start.'));
    thread.postMessage({ paths, window: BigInt(window ?? 0) });
  }).finally(() => {
    URL.revokeObjectURL(url);
    thread.terminate();
  });
}

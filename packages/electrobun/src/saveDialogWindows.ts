import type { BunFfi } from './awake';
import type { SaveDialogOptions } from './saveDialog';
import { pause, type DialogFfi } from './saveDialogPortal';

/** Ask before replacing; leave the process's folder alone; no read-only box; an existing folder; the current dialog. */
const FLAGS = 0x2 | 0x8 | 0x4 | 0x800 | 0x80000;
/** The longest path Windows has, in UTF-16 units. */
const PATH_UNITS = 32_768;
const STILL_OPEN = 0x102;

/**
 * What each open dialog is reading and writing. Windows has only the
 * addresses, which keep nothing alive: left to this function's own
 * variables, all of it but the path was collected while the dialog was
 * up, and the application crashed. Naming them again after the wait is
 * not enough, because a bundler takes out an expression with no effect.
 */
const inUse = new Set<readonly unknown[]>();

/**
 * Windows' save dialog, `GetSaveFileNameW`: the path chosen, or null
 * when it was cancelled.
 *
 * It returns once the person has answered, so it is given a thread of
 * its own: it takes one pointer and returns a number, which is what
 * `CreateThread` starts. What it says of a failure can be read on that
 * thread only, so one looks like Cancel. The name is the usual cause,
 * and `showSaveDialog` has taken out what Windows refuses.
 */
export async function showGetSaveFileName(options: SaveDialogOptions, ffi: BunFfi): Promise<string | null> {
  const { dlopen, FFIType, ptr } = ffi as unknown as DialogFfi;
  const { u64, u32, cstring, bool, ptr: pointer } = FFIType;
  const kernel32 = dlopen('kernel32.dll', {
    LoadLibraryW: { args: [pointer], returns: u64 },
    GetProcAddress: { args: [u64, cstring], returns: u64 },
    CreateThread: { args: [u64, u64, u64, pointer, u32, u64], returns: u64 },
    WaitForSingleObject: { args: [u64, u32], returns: u32 },
    GetExitCodeThread: { args: [u64, pointer], returns: bool },
    CloseHandle: { args: [u64], returns: bool }
  }).symbols;
  const library = BigInt(kernel32.LoadLibraryW!(wide('comdlg32.dll')) as bigint);
  const show =
    library === 0n
      ? 0n
      : BigInt(kernel32.GetProcAddress!(library, new TextEncoder().encode('GetSaveFileNameW\0')) as bigint);
  if (show === 0n) throw new Error('comdlg32.dll has no save dialog.');

  const path = new Uint16Array(PATH_UNITS);
  path.set(wide(options.name).subarray(0, PATH_UNITS - 1));
  const accept = (options.accept ?? []).filter(filter => filter.extensions.length > 0);
  const kinds = accept.map(filter => {
    const globs = filter.extensions.map(extension => `*${extension}`).join(';');
    return `${filter.description ?? globs}\0${globs}\0`;
  });
  const filter = kinds.length === 0 ? null : wide(kinds.join(''));
  const extension = accept.length === 0 ? null : wide(accept[0]!.extensions[0]!.replace(/^\./, ''));
  const folder = options.startIn === undefined ? null : wide(options.startIn);
  const address = (view: ArrayBufferView | null) => (view === null ? 0n : BigInt(ptr(view)));

  // OPENFILENAMEW, as 64-bit Windows lays it out.
  const asked = new Uint8Array(152);
  const fields = new DataView(asked.buffer);
  fields.setUint32(0, asked.byteLength, true);
  fields.setBigUint64(8, BigInt(options.nativeWindow ?? 0), true); // hwndOwner
  fields.setBigUint64(24, address(filter), true); // lpstrFilter
  fields.setUint32(44, 1, true); // nFilterIndex
  fields.setBigUint64(48, address(path), true); // lpstrFile
  fields.setUint32(56, path.length, true); // nMaxFile
  fields.setBigUint64(80, address(folder), true); // lpstrInitialDir
  fields.setUint32(96, FLAGS, true); // Flags
  fields.setBigUint64(104, address(extension), true); // lpstrDefExt

  const memory = [asked, path, filter, extension, folder];
  inUse.add(memory);
  let thread = 0n;
  try {
    thread = BigInt(kernel32.CreateThread!(0n, 0n, show, asked, 0, 0n) as bigint);
    if (thread === 0n) throw new Error('Windows gave no thread to show the save dialog on.');
    while (Number(kernel32.WaitForSingleObject!(thread, 0)) === STILL_OPEN) {
      await pause();
    }
    const chosen = new Uint32Array(1);
    kernel32.GetExitCodeThread!(thread, new Uint8Array(chosen.buffer));
    if (chosen[0] === 0) return null;
  } finally {
    inUse.delete(memory);
    if (thread !== 0n) kernel32.CloseHandle!(thread);
  }
  return String.fromCharCode(...path.subarray(0, path.indexOf(0)));
}

/** Windows' wide strings: UTF-16, ended with a zero. */
function wide(text: string): Uint16Array {
  const units = new Uint16Array(text.length + 1);
  for (let i = 0; i < text.length; i++) units[i] = text.charCodeAt(i);
  return units;
}

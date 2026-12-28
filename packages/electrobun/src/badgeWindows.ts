import type { BunFfi } from './awake';
import { drawBadge } from './badgeIcon';
import type { DialogFfi } from './saveDialogPortal';

/** `bun:ffi`, as far as a COM object needs it. */
interface ComFfi extends DialogFfi {
  CFunction?: new (options: {
    ptr: number;
    args: readonly unknown[];
    returns: unknown;
  }) => (...args: unknown[]) => unknown;
  read?: { ptr(address: number, offset: number): number };
}

/** `CLSID_TaskbarList` and `IID_ITaskbarList3`. */
const TASKBAR_LIST = guid('56fdf344-fd6d-11d0-958a-006097c9a090');
const TASKBAR_LIST_3 = guid('ea1afb91-9e28-4b86-90e9-9e9f8a5eefaf');
const CLSCTX_INPROC_SERVER = 1;
const COINIT_APARTMENTTHREADED = 2;
/** Where the two methods are among `ITaskbarList3`'s. */
const HR_INIT = 3;
const SET_OVERLAY_ICON = 18;
/** What an icon's bytes say they are written for. */
const ICON_VERSION = 0x0003_0000;

type Overlay = (window: bigint, icon: bigint, description: Uint16Array | null) => number;

/** The taskbar, once it has been reached. It is this thread's, and goes with it. */
const reached = new WeakMap<BunFfi, Overlay>();

/**
 * The count over each window's taskbar button, by
 * `ITaskbarList3::SetOverlayIcon`, or nothing over it for 0.
 *
 * The taskbar makes its own copy of the icon before it answers, and keeps
 * nothing of what it is given here.
 *
 * @returns null once the taskbar took it for every window, else why not.
 */
export function showOverlayIcon(count: number, windows: readonly (number | bigint)[], ffi: BunFfi): string | null {
  if (windows.length === 0) return null;
  const { dlopen, FFIType } = ffi as unknown as DialogFfi;
  const { u64, u32, i32, ptr } = FFIType;
  const taskbar = reached.get(ffi) ?? reachTaskbar(ffi as unknown as ComFfi);
  if (typeof taskbar === 'string') return taskbar;
  reached.set(ffi, taskbar);
  const user32 = dlopen('user32.dll', {
    GetDpiForWindow: { args: [u64], returns: u32 },
    CreateIconFromResourceEx: { args: [ptr, u32, i32, u32, i32, i32, u32], returns: u64 },
    DestroyIcon: { args: [u64], returns: i32 }
  }).symbols;
  const said = count > 0 ? wide(String(count)) : null;
  let why: string | null = null;
  for (const window of windows) {
    const handle = BigInt(window);
    let icon = 0n;
    if (count > 0) {
      const size = Math.round((16 * (Number(user32.GetDpiForWindow!(handle)) || 96)) / 96);
      const bytes = iconBytes(drawBadge(count, size), size);
      icon = BigInt(
        user32.CreateIconFromResourceEx!(bytes, bytes.byteLength, 1, ICON_VERSION, size, size, 0) as bigint
      );
      if (icon === 0n) return 'Windows made no icon of the badge.';
    }
    const result = taskbar(handle, icon, said);
    if (icon !== 0n) user32.DestroyIcon!(icon);
    if (result < 0) why = `The taskbar refused the badge: ${hex(result)}.`;
  }
  return why;
}

function reachTaskbar({ dlopen, FFIType, CFunction, read }: ComFfi): Overlay | string {
  const { u64, u32, i32, ptr } = FFIType;
  if (CFunction === undefined || read === undefined) {
    return "This runtime's `bun:ffi` cannot call the taskbar.";
  }
  const ole32 = dlopen('ole32.dll', {
    CoInitializeEx: { args: [u64, u32], returns: i32 },
    CoCreateInstance: { args: [ptr, u64, u32, ptr, ptr], returns: i32 }
  }).symbols;
  // One that has been set up already, either way, will do.
  ole32.CoInitializeEx!(0n, COINIT_APARTMENTTHREADED);
  const out = new BigUint64Array(1);
  const made = Number(ole32.CoCreateInstance!(TASKBAR_LIST, 0n, CLSCTX_INPROC_SERVER, TASKBAR_LIST_3, out));
  if (made < 0 || out[0] === 0n) return `There is no taskbar to reach: ${hex(made)}.`;
  const object = out[0]!;
  const methods = read.ptr(Number(object), 0);
  const method = (index: number, args: readonly unknown[]) =>
    new CFunction({ ptr: read.ptr(methods, index * 8), args, returns: i32 });
  const started = Number(method(HR_INIT, [u64])(object));
  if (started < 0) return `The taskbar did not start: ${hex(started)}.`;
  const setOverlayIcon = method(SET_OVERLAY_ICON, [u64, u64, u64, ptr]);
  return (window, icon, description) => Number(setOverlayIcon(object, window, icon, description));
}

/** An icon as Windows keeps one in a program: a bitmap's header, its pixels from the bottom up, and a mask unused beside alpha. */
export function iconBytes(rgba: Uint8Array, size: number): Uint8Array {
  const pixels = size * size * 4;
  const mask = Math.ceil(size / 32) * 4 * size;
  const bytes = new Uint8Array(40 + pixels + mask);
  const header = new DataView(bytes.buffer);
  header.setUint32(0, 40, true);
  header.setInt32(4, size, true);
  // The pixels and the mask together.
  header.setInt32(8, size * 2, true);
  header.setUint16(12, 1, true);
  header.setUint16(14, 32, true);
  header.setUint32(20, pixels, true);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const from = (y * size + x) * 4;
      const to = 40 + ((size - 1 - y) * size + x) * 4;
      bytes[to] = rgba[from + 2]!;
      bytes[to + 1] = rgba[from + 1]!;
      bytes[to + 2] = rgba[from]!;
      bytes[to + 3] = rgba[from + 3]!;
    }
  }
  return bytes;
}

/** A GUID as Windows lays one out: its first three parts the other way round. */
function guid(text: string): Uint8Array {
  const bytes = Uint8Array.from(text.replaceAll('-', '').match(/../g)!, pair => Number.parseInt(pair, 16));
  bytes.subarray(0, 4).reverse();
  bytes.subarray(4, 6).reverse();
  bytes.subarray(6, 8).reverse();
  return bytes;
}

const hex = (result: number): string => `0x${(result >>> 0).toString(16)}`;

/** Windows' wide strings: UTF-16, ended with a zero. */
function wide(text: string): Uint16Array {
  return Uint16Array.from(`${text}\0`, letter => letter.charCodeAt(0));
}

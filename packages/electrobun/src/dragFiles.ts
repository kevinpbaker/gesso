import type { BunFfi, Ffi } from './awake';
import { dragFilesOnMac, type MacDrag } from './dragOutMac';
import { dragFilesOnWindows, readyToDragOnWindows } from './dragOutWindows';

/** How often macOS is asked whether the button is up. */
const LOOK_MS = 50;
/** How long after it is up the window may still be hearing the drop, where the drop was on the window itself. */
const HEARD_MS = 200;

/**
 * Whether files can be dragged out of a window on `platform`. On Linux
 * the page does it itself, once they are on disk; macOS and Windows are
 * asked through `ffi`.
 */
export function hasDragFiles(ffi: BunFfi | undefined, platform: string): boolean {
  return platform === 'linux' || (ffi !== undefined && (platform === 'darwin' || platform === 'win32'));
}

/** Called when there are files to drag, before there is a drag. */
export function readyToDragFiles(platform: string): void {
  if (platform === 'win32') {
    readyToDragOnWindows();
  }
}

/**
 * Has the system drag files that are on disk, from the press that is down
 * in one of this process's windows. Answers once the button is up: what
 * was done with them, or null where the system does not say, which is
 * macOS. Throws with the reason where there was no drag.
 */
export async function dragFiles(
  drag: MacDrag,
  nativeWindow: number | bigint | null | undefined,
  ffi: BunFfi,
  platform: string
): Promise<'copy' | 'none' | null> {
  if (platform === 'win32') {
    return dragFilesOnWindows(drag.paths, nativeWindow);
  }
  if (platform !== 'darwin') {
    throw new Error('Only the page can start a drag here.');
  }
  const started = dragFilesOnMac(drag, ffi);
  if (typeof started === 'string') {
    throw new Error(started);
  }
  const { dlopen, FFIType } = ffi as unknown as Ffi;
  const { CGEventSourceButtonState } = dlopen(
    '/System/Library/Frameworks/ApplicationServices.framework/ApplicationServices',
    { CGEventSourceButtonState: { args: [FFIType.u64, FFIType.u64], returns: FFIType.bool } }
  ).symbols;
  const wait = (ms: number) => new Promise(resolve => setTimeout(resolve, ms));
  do {
    await wait(LOOK_MS);
    // The left button, of everything that presses one in this session.
  } while (CGEventSourceButtonState!(0n, 0n) === true);
  started();
  await wait(HEARD_MS);
  return null;
}

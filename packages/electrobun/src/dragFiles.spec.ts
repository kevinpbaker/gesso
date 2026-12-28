import { afterEach, describe, expect, it, vi } from 'vitest';

import type { BunFfi } from './awake';
import { dragFiles, hasDragFiles } from './dragFiles';

const released = vi.hoisted(() => vi.fn());
vi.mock('./dragOutMac', () => ({
  dragFilesOnMac: ({ paths }: { paths: readonly string[] }) =>
    paths[0] === '/late' ? 'The button is up already.' : released
}));

describe('dragFiles', () => {
  afterEach(() => void vi.useRealTimers());

  it('is there on Linux as it is, and on macOS and Windows with a way to ask them', () => {
    const ffi = {} as BunFfi;
    expect(['linux', 'darwin', 'win32'].map(system => hasDragFiles(undefined, system))).toEqual([true, false, false]);
    expect(['linux', 'darwin', 'win32'].map(system => hasDragFiles(ffi, system))).toEqual([true, true, true]);
  });

  it('answers on macOS once the button is up, which is all it is told', async () => {
    vi.useFakeTimers();
    let down = true;
    const ffi = {
      dlopen: () => ({ symbols: { CGEventSourceButtonState: () => down } }),
      FFIType: {}
    } as unknown as BunFfi;
    const answers: unknown[] = [];
    void dragFiles({ paths: ['/a'] }, null, ffi, 'darwin').then(answer => answers.push(answer));
    await vi.advanceTimersByTimeAsync(2_000);
    expect(answers).toEqual([]);
    expect(released).not.toHaveBeenCalled();
    down = false;
    await vi.advanceTimersByTimeAsync(300);
    expect(answers).toEqual([null]);
    // AppKit kept the release, so WebKit is given one.
    expect(released).toHaveBeenCalledTimes(1);
  });

  it('says why there was no drag', async () => {
    await expect(dragFiles({ paths: ['/late'] }, null, {} as BunFfi, 'darwin')).rejects.toThrow('The button is up');
    await expect(dragFiles({ paths: ['/a'] }, null, {} as BunFfi, 'linux')).rejects.toThrow('Only the page');
  });
});

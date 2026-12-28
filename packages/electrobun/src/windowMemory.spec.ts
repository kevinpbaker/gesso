/**
 * Windows that open where they were left, against a stand-in for
 * Electrobun's window. The stand-in is as awkward as the real one where
 * that matters: its frame is taller than the one it was made with, as a
 * Mac's is, its events carry the content's size, and it is not there to
 * ask once it has closed. `pnpm check:desktop` does the same with a real
 * window on each system.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { fitToDisplays, rememberWindows, type WindowDisplay, type WindowFrame } from './windowMemory';

const TITLE_BAR = 28;
const DESK: WindowDisplay = { workArea: { x: 0, y: 25, width: 1440, height: 875 }, isPrimary: true };
const SIDE: WindowDisplay = { workArea: { x: 1440, y: 0, width: 1920, height: 1080 } };

function fakeDisk(files: Record<string, string> = {}) {
  return {
    files,
    fs: {
      readFileSync: (path: string) => {
        if (files[path] === undefined) throw new Error('ENOENT');
        return files[path];
      },
      writeFileSync: (path: string, text: string) => void (files[path] = text),
      renameSync: (from: string, to: string) => {
        files[to] = files[from]!;
        delete files[from];
      },
      mkdirSync: vi.fn()
    }
  };
}

class FakeWindow {
  private readonly handlers = new Map<string, ((event: unknown) => void)[]>();
  private readonly at: WindowFrame;
  private now: WindowFrame;
  private maximized = false;
  minimized = false;
  fullScreen = false;
  private closed = false;

  constructor(content: { x?: number; y?: number; width: number; height: number }) {
    this.at = { x: 0, y: 0, ...content, height: content.height + TITLE_BAR };
    this.now = this.at;
  }
  getFrame(): WindowFrame {
    if (this.closed) return { x: 0, y: 0, width: 0, height: 0 };
    return this.minimized ? { x: -32000, y: -32000, width: 160, height: 28 } : this.now;
  }
  setFrame(x: number, y: number, width: number, height: number): void {
    this.now = { x, y, width, height };
    const content = { ...this.now, height: height - TITLE_BAR };
    this.fire('move', { x, y });
    this.fire('resize', content);
  }
  private restore: WindowFrame | null = null;
  isMaximized = () => this.maximized;
  maximize(): void {
    this.restore = this.now;
    this.maximized = true;
    this.setFrame(0, 25, 1440, 875);
  }
  unmaximize(): void {
    this.maximized = false;
    const { x, y, width, height } = this.restore!;
    this.setFrame(x, y, width, height);
  }
  isMinimized = () => this.minimized;
  isFullScreen = () => this.fullScreen;
  on(name: string, handler: (event: unknown) => void): void {
    this.handlers.set(name, [...(this.handlers.get(name) ?? []), handler]);
  }
  fire(name: string, data: unknown = {}): void {
    for (const handler of this.handlers.get(name) ?? []) handler({ data });
  }
  /** From its title bar: asked first, then gone. */
  close(): void {
    this.fire('will-close');
    this.closed = true;
    this.fire('close');
  }
}

const FILE = '/data/app/windows.json';
const SIZE = { width: 800, height: 600 };

/** One run of an application, over `disk`. */
function run(disk: ReturnType<typeof fakeDisk>, displays: readonly WindowDisplay[] = [DESK]) {
  const memory = rememberWindows({ file: FILE, fs: disk.fs, displays: () => displays });
  return (name = 'main', fallback: { x?: number; y?: number; width: number; height: number } = SIZE) => {
    const place = memory.place(name, fallback);
    const window = new FakeWindow(place.frame);
    place.follow(window);
    return window;
  };
}

describe('rememberWindows', () => {
  beforeEach(() => void vi.useFakeTimers());
  afterEach(() => void vi.useRealTimers());

  it('opens the first window at the fallback, and the next run where it was left', () => {
    const disk = fakeDisk();
    const window = run(disk)('main', { x: 10, y: 40, ...SIZE });
    expect(window.getFrame()).toMatchObject({ x: 10, y: 40 });
    window.setFrame(300, 200, 700, 500);
    window.close();
    expect(run(disk)().getFrame()).toEqual({ x: 300, y: 200, width: 700, height: 500 });
  });

  it('does not grow a window by its title bar on every launch', () => {
    const disk = fakeDisk();
    for (let launch = 0; launch < 3; launch++) {
      const window = run(disk)('main', { x: 100, y: 100, ...SIZE });
      expect(window.getFrame().height).toBe(SIZE.height + TITLE_BAR);
      window.close();
    }
  });

  it('writes a move down once the window holds still, so a crash loses nothing', () => {
    const disk = fakeDisk();
    const window = run(disk)();
    window.setFrame(300, 200, 700, 500);
    vi.advanceTimersByTime(100);
    window.setFrame(320, 220, 700, 500);
    vi.advanceTimersByTime(200);
    expect(disk.files[FILE]).toBeUndefined();
    vi.advanceTimersByTime(100);
    expect(JSON.parse(disk.files[FILE]!).windows.main).toEqual([
      { frame: { x: 320, y: 220, width: 700, height: 500 }, maximized: false }
    ]);
    expect(Object.keys(disk.files)).toEqual([FILE]);
  });

  it('opens a maximized window maximized, with the frame it had before to go back to', () => {
    const disk = fakeDisk();
    const window = run(disk)();
    window.setFrame(300, 200, 700, 500);
    vi.runAllTimers();
    window.maximize();
    window.close();

    const again = run(disk)();
    expect(again.isMaximized()).toBe(true);
    again.unmaximize();
    expect(again.getFrame()).toEqual({ x: 300, y: 200, width: 700, height: 500 });
  });

  it('leaves the place alone while a window is minimized or in full screen', () => {
    const disk = fakeDisk();
    const window = run(disk)();
    window.setFrame(300, 200, 700, 500);
    vi.runAllTimers();
    window.minimized = true;
    window.fire('move');
    vi.runAllTimers();
    window.minimized = false;
    window.fullScreen = true;
    window.setFrame(0, 0, 1440, 900);
    window.close();
    expect(run(disk)().getFrame()).toEqual({ x: 300, y: 200, width: 700, height: 500 });
  });

  it('gives each open window a place of its own, the one left last first', () => {
    const disk = fakeDisk();
    const first = run(disk);
    const left = first();
    const right = first();
    left.setFrame(0, 100, 500, 500);
    right.setFrame(600, 100, 500, 500);
    right.close();
    left.close();

    const second = run(disk);
    expect(second().getFrame().x).toBe(0);
    const other = second();
    expect(other.getFrame().x).toBe(600);
    // The place of one that has closed is free again on the same run.
    other.close();
    expect(second().getFrame().x).toBe(600);
  });

  it('keeps kinds of window apart', () => {
    const disk = fakeDisk();
    const open = run(disk);
    open('main').setFrame(300, 200, 700, 500);
    open('preferences', { x: 50, y: 60, width: 400, height: 300 });
    vi.runAllTimers();
    expect(run(disk)('preferences', { x: 50, y: 60, width: 400, height: 300 }).getFrame()).toMatchObject({ x: 50 });
  });

  it('keeps a bounded number of places', () => {
    const disk = fakeDisk();
    const open = run(disk);
    const windows = Array.from({ length: 15 }, () => open());
    windows.forEach((window, at) => window.setFrame(at, 100, 500, 500));
    vi.runAllTimers();
    windows.forEach(window => window.close());
    const kept = JSON.parse(disk.files[FILE]!).windows.main as { frame: WindowFrame }[];
    expect(kept.map(each => each.frame.x)).toEqual([5, 6, 7, 8, 9, 10, 11, 12, 13, 14]);
  });

  it('opens on a display that is there when the one it was left on has gone', () => {
    const disk = fakeDisk();
    const window = run(disk, [DESK, SIDE])();
    window.setFrame(2000, 300, 900, 700);
    window.close();
    expect(run(disk, [DESK])().getFrame()).toEqual({ x: 540, y: 200, width: 900, height: 700 });
  });

  it('starts afresh from a file that is not its own, and says so once when it cannot write one', () => {
    for (const text of ['not json', '[]', 'null', '{"windows":{"main":[{"frame":{"x":"left"}},null]}}']) {
      expect(run(fakeDisk({ [FILE]: text }))('main', { x: 7, y: 40, ...SIZE }).getFrame().x).toBe(7);
    }
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const disk = fakeDisk();
    disk.fs.writeFileSync = () => {
      throw new Error('EROFS');
    };
    const window = run(disk)();
    window.setFrame(300, 200, 700, 500);
    vi.runAllTimers();
    window.setFrame(310, 200, 700, 500);
    window.close();
    expect(warn).toHaveBeenCalledTimes(1);
    warn.mockRestore();
  });
});

describe('fitToDisplays', () => {
  it('leaves a window hanging off an edge where the person put it, while its top can be reached', () => {
    const frame = { x: 1300, y: 700, width: 900, height: 700 };
    expect(fitToDisplays(frame, [DESK])).toEqual(frame);
  });

  it('brings down one whose title bar is above the display', () => {
    expect(fitToDisplays({ x: 100, y: -300, width: 900, height: 700 }, [DESK])).toMatchObject({ x: 100, y: 25 });
  });

  it('makes one larger than its display fit it', () => {
    expect(fitToDisplays({ x: 100, y: 100, width: 3000, height: 2000 }, [DESK])).toEqual(DESK.workArea);
  });

  it('believes the frame when no display says anything', () => {
    const frame = { x: 5000, y: 5000, width: 900, height: 700 };
    expect(fitToDisplays(frame, [{ workArea: { x: 0, y: 0, width: 0, height: 0 } }])).toEqual(frame);
  });
});

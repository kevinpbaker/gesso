/**
 * Windows that open where the person left them.
 *
 * Electrobun opens a window at the frame it is given and forgets it when
 * it closes. This keeps each window's position, size and whether it was
 * maximized in a file, and hands them back to the next window of the
 * same name, on this run or a later one:
 *
 *   import * as fs from 'node:fs';
 *   import { Screen, Utils } from 'electrobun/main';
 *
 *   const memory = rememberWindows({
 *     file: join(Utils.paths.userData, 'windows.json'),
 *     fs,
 *     displays: () => Screen.getAllDisplays()
 *   });
 *
 *   // in `open`, around the window it makes:
 *   const place = memory.place('main', { width: 980, height: 660 });
 *   const window = new BrowserWindow({ frame: place.frame, … });
 *   place.follow(window);
 *
 * A window whose display has gone (a laptop taken off its dock) opens
 * on one that is there, and one larger than its display is made to fit.
 *
 * Nothing here imports `node:fs`, because the entry this is in is loaded
 * by a window's render worker too, for `DesktopWindows`. The application
 * passes it, as it passes `bun:ffi`.
 */

/** A window's place on the desktop, as Electrobun's `getFrame` and `setFrame` have it. */
export interface WindowFrame {
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
}

/** What is used of one of `Screen.getAllDisplays()`. */
export interface WindowDisplay {
  /** The display without its menu bar, dock or taskbar. */
  readonly workArea: WindowFrame;
  readonly isPrimary?: boolean;
}

/** What is used of Electrobun's `BrowserWindow`. */
export interface RememberedWindow {
  getFrame(): WindowFrame;
  setFrame(x: number, y: number, width: number, height: number): unknown;
  isMaximized(): boolean;
  maximize(): unknown;
  isMinimized(): boolean;
  isFullScreen(): boolean;
  on(name: string, handler: (event: unknown) => void): unknown;
}

export interface RememberWindowsOptions {
  /**
   * The file they are kept in, in the application's own data folder:
   * `join(Utils.paths.userData, 'windows.json')`. The folder is made if
   * it is not there. A file that cannot be read counts as none.
   */
  readonly file: string;
  /** Node's `fs`: `import * as fs from 'node:fs'`. */
  readonly fs: {
    readFileSync(path: string, encoding: 'utf8'): string;
    writeFileSync(path: string, text: string): void;
    renameSync(from: string, to: string): void;
    mkdirSync(path: string, options: { recursive: true }): unknown;
  };
  /**
   * The displays there are now: `() => Screen.getAllDisplays()`. Asked
   * as each window opens, since they come and go.
   */
  readonly displays: () => readonly WindowDisplay[];
}

export interface WindowMemory {
  /**
   * The place for a window about to open: where the last window of this
   * `name` was left, or `fallback` for the first.
   *
   * A name is a kind of window, `'main'` or `'preferences'`, not one
   * window. When several of a kind are open each keeps its own place, and
   * a new one takes the place most recently left that none of them has.
   *
   * `fallback` is a `BrowserWindow`'s `frame`; without `x` and `y`,
   * Electrobun centres it.
   */
  place(
    name: string,
    fallback: { readonly x?: number; readonly y?: number; readonly width: number; readonly height: number }
  ): WindowPlace;
}

export interface WindowPlace {
  /** What to give `new BrowserWindow({ frame })`. */
  readonly frame: { x?: number; y?: number; width: number; height: number };
  /**
   * Puts the window where it was, maximized if it was, and remembers
   * where it goes from here until it closes.
   */
  follow(window: RememberedWindow): void;
}

/** A window's place as the file has it. `frame` is the one it has when it is not maximized. */
interface Saved {
  frame: WindowFrame | null;
  maximized: boolean;
}

/** How long a window has to hold still before its place is written down. */
const SETTLE_MS = 250;
/** How many places are kept for each name, so a day of opening windows does not grow the file for good. */
const KEPT = 10;
/** How much of a window's top edge has to be on a display for the person to be able to drag it. */
const GRIP = { width: 80, height: 24 };

export function rememberWindows(options: RememberWindowsOptions): WindowMemory {
  const { file, fs } = options;
  /** By name, the most recently left last. */
  const places = read(fs, file);
  const open = new Set<Saved>();
  let written = JSON.stringify([...places]);
  let warned = false;

  const write = (): void => {
    const now = JSON.stringify([...places]);
    if (now === written) {
      return;
    }
    try {
      fs.mkdirSync(file.replace(/[\\/][^\\/]*$/, ''), { recursive: true });
      // Written beside it and moved over it, so a crash part way leaves the old one.
      fs.writeFileSync(`${file}.new`, JSON.stringify({ version: 1, windows: Object.fromEntries(places) }, null, 2));
      fs.renameSync(`${file}.new`, file);
      written = now;
    } catch (error) {
      if (!warned) {
        warned = true;
        console.warn(`Windows will not reopen where they were left: ${String(error)}`);
      }
    }
  };

  return {
    place(name, fallback) {
      const kept = places.get(name) ?? [];
      places.set(name, kept);
      const left = kept.findLast(saved => !open.has(saved));
      const saved: Saved = left ?? { frame: null, maximized: false };
      open.add(saved);
      const restored = saved.frame === null ? null : fitToDisplays(saved.frame, options.displays());

      /** Makes this the place most recently left of its name. */
      const touch = (): void => {
        const at = kept.indexOf(saved);
        if (at >= 0) {
          kept.splice(at, 1);
        }
        kept.push(saved);
        while (kept.length > KEPT) {
          const oldest = kept.findIndex(each => !open.has(each));
          if (oldest < 0) {
            break;
          }
          kept.splice(oldest, 1);
        }
      };

      return {
        frame: { ...(restored ?? fallback) },
        follow(window) {
          let timer: ReturnType<typeof setTimeout> | undefined;
          const note = (): void => {
            clearTimeout(timer);
            timer = undefined;
            // Minimized, Windows says it is at -32000. Full screen is where
            // it is for now, and a window reopens as the one it was before.
            if (window.isMinimized() || window.isFullScreen()) {
              return;
            }
            const frame = frameOf(window);
            if (frame === null) {
              return;
            }
            saved.maximized = window.isMaximized();
            // The frame to come back to is the one from before it was maximized.
            if (!saved.maximized) {
              saved.frame = frame;
            }
            touch();
            write();
          };
          const settle = (): void => {
            clearTimeout(timer);
            timer = setTimeout(note, SETTLE_MS);
          };

          if (restored === null) {
            // The one to come back to, should the person maximize it first of all.
            saved.frame = frameOf(window);
          } else {
            // `frame` alone would not put it back. macOS takes the size of
            // the content there and answers `getFrame` with the title bar's
            // height on top, so a window would grow by it on every launch.
            // `setFrame` and `getFrame` agree on every system.
            window.setFrame(restored.x, restored.y, restored.width, restored.height);
          }
          if (saved.maximized) {
            window.maximize();
          }
          // What the events carry is not `getFrame`'s size, so they only say when to ask.
          window.on('move', settle);
          window.on('resize', settle);
          // Closed from its title bar, while there is still a window to ask.
          window.on('will-close', note);
          window.on('close', () => {
            clearTimeout(timer);
            open.delete(saved);
            if (saved.frame !== null) {
              touch();
              write();
            }
          });
        }
      };
    }
  };
}

/** Where the window is, or null once it is not there to ask, which Electrobun answers with zeros. */
function frameOf(window: RememberedWindow): WindowFrame | null {
  const { x, y, width, height } = window.getFrame();
  return width > 0 && height > 0 ? { x, y, width, height } : null;
}

/**
 * `frame` where the person can reach it: as it is while its top edge is
 * on a display, else moved onto the display it was nearest, and never
 * larger than the display it is on.
 */
export function fitToDisplays(frame: WindowFrame, displays: readonly WindowDisplay[]): WindowFrame {
  const areas = displays.map(display => display.workArea).filter(area => area.width > 0 && area.height > 0);
  if (areas.length === 0) {
    return frame;
  }
  const overlap = (at: number, size: number, from: number, extent: number) =>
    Math.min(at + size, from + extent) - Math.max(at, from);
  const held = areas.find(
    area =>
      overlap(frame.x, frame.width, area.x, area.width) >= Math.min(GRIP.width, frame.width) &&
      overlap(frame.y, GRIP.height, area.y, area.height) >= GRIP.height
  );
  const primary = displays.find(display => display.isPrimary === true)?.workArea;
  const away = (area: WindowFrame): number =>
    Math.hypot(
      Math.min(0, overlap(frame.x, frame.width, area.x, area.width)),
      Math.min(0, overlap(frame.y, frame.height, area.y, area.height))
    );
  // The nearest; between equals the primary.
  const area =
    held ??
    areas.reduce((best, each) => {
      const nearer = away(each) - away(best);
      return nearer < 0 || (nearer === 0 && each === primary) ? each : best;
    });
  const width = Math.min(frame.width, area.width);
  const height = Math.min(frame.height, area.height);
  if (held !== undefined && width === frame.width && height === frame.height) {
    return frame;
  }
  const inside = (at: number, size: number, from: number, extent: number) =>
    Math.max(from, Math.min(at, from + extent - size));
  return {
    x: inside(frame.x, width, area.x, area.width),
    y: inside(frame.y, height, area.y, area.height),
    width,
    height
  };
}

/** The file's places, leaving out anything that is not one: a person can edit it, and an older version may have written it. */
function read(fs: RememberWindowsOptions['fs'], file: string): Map<string, Saved[]> {
  const places = new Map<string, Saved[]>();
  let windows: unknown;
  try {
    windows = (JSON.parse(fs.readFileSync(file, 'utf8')) as { windows?: unknown } | null)?.windows;
  } catch {
    // Not there yet, or not JSON.
  }
  if (typeof windows !== 'object' || windows === null) {
    return places;
  }
  for (const [name, list] of Object.entries(windows)) {
    if (Array.isArray(list)) {
      places.set(
        name,
        list.flatMap((each: unknown) => {
          const { frame, maximized } = (each ?? {}) as { frame?: unknown; maximized?: unknown };
          const { x, y, width, height } = (frame ?? {}) as Record<string, unknown>;
          const whole = [x, y, width, height].every(Number.isFinite) && Number(width) > 0 && Number(height) > 0;
          return whole ? [{ frame: { x, y, width, height } as WindowFrame, maximized: maximized === true }] : [];
        })
      );
    }
  }
  return places;
}

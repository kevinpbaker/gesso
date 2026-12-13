import { cubicBezier, type UiEasing } from './UiEasing';

/**
 * Motion stated as a function of time: where a thing is `ms` after its
 * motion starts, worked out rather than run.
 *
 * What a design tool needs to draw a motion that loops on its own (a
 * menu that scrolls a page at a time, a carousel that changes its card)
 * at any moment of it, the same way every time: a picture at 210 ms is
 * the screen given 210, with no clock to hold and no frame to wait for.
 */

/** One frame at 60 Hz, in ms. */
const FRAME_MS = 1000 / 60;

/** The longest a smooth scroll runs, in ms: Chrome stops a longer one there, at its end. */
const SMOOTH_SCROLL_MAX_MS = 700;

/** The curve of Chrome's smooth scroll, over √distance / 60 s. */
const SMOOTH_SCROLL_CURVE: UiEasing = cubicBezier(0.4, 0, 0, 1);

/** A smooth scroll by a distance: how long it runs, and how far it has gone at a time. */
export interface UiSmoothScroll {
  /** From the call to the end, in ms. */
  readonly duration: number;
  /** How far it has scrolled `ms` after the call, from 0 to the distance (with its sign). */
  at(ms: number): number;
}

/**
 * Chrome's smooth scroll by `distance` px, as `scrollIntoView` and
 * `scrollTo` with `behavior: 'smooth'` run it: what the display app's
 * SCROLL overflow does between pages.
 *
 * It starts a frame after the call. Then it follows
 * `cubic-bezier(0.4, 0, 0, 1)` over √distance / 60 s (626.5 px: 417 ms),
 * and a scroll that would take longer than 700 ms stops there, at its
 * end. Measured in Chrome 159 at 60 Hz, for distances from 100 to
 * 2400 px: within 6 px up to 1280 px, and 18 px at 2400.
 */
export function smoothScroll(distance: number): UiSmoothScroll {
  const size = Math.abs(distance);
  const span = (Math.sqrt(size) / 60) * 1000;
  const runs = Math.min(span, SMOOTH_SCROLL_MAX_MS);
  return {
    duration: size === 0 ? 0 : FRAME_MS + runs,
    at(ms: number): number {
      const since = ms - FRAME_MS;
      if (size === 0 || since <= 0) {
        return 0;
      }
      if (since >= runs) {
        return distance;
      }
      return distance * SMOOTH_SCROLL_CURVE(since / span);
    }
  };
}

/** Where a loop of items is at a time (`cycleAt`). */
export interface UiCycle {
  /** The item shown, or coming in, from 0. */
  readonly index: number;
  /** The item going out while it comes in; the same as `index` when none is. */
  readonly previous: number;
  /** How far the change from `previous` to `index` has gone, 0 to 1; 1 once it is done. */
  readonly progress: number;
}

/**
 * Where a loop of `count` items is `ms` after it starts: each item shown
 * for `each` ms, the first `change` ms of which it takes to come in while
 * the one before goes out (a carousel's 333 ms slide or fade). Item 0 is
 * there from the start, with no change; after the last comes item 0
 * again. A loop of one item, or none, holds still.
 *
 * `start` waits that long before the first change: item 0 shows for
 * `start + each`.
 */
export function cycleAt(
  ms: number,
  options: { readonly count: number; readonly each: number; readonly change?: number; readonly start?: number }
): UiCycle {
  const count = Math.max(0, Math.floor(options.count));
  const each = options.each;
  if (!(each > 0)) {
    throw new Error(`A cycle's items each show for a time of more than 0 ms, not ${each}.`);
  }
  const change = Math.min(Math.max(0, options.change ?? 0), each);
  const since = ms - (options.start ?? 0);
  if (count <= 1 || since < each) {
    return { index: 0, previous: 0, progress: 1 };
  }
  const slot = Math.floor(since / each);
  const index = slot % count;
  const previous = (slot - 1) % count;
  const into = since - slot * each;
  return into >= change ? { index, previous: index, progress: 1 } : { index, previous, progress: into / change };
}

/**
 * A pan, by the wheel or by dragging, moved on the page's frames at the
 * speed the input moved, rather than by whatever deltas reached each
 * frame.
 *
 * Input does not come on the display's clock. A trackpad's wheel events
 * come at its own rate (and macOS's momentum events near 60 a second), a
 * mouse's wheel and moves at 125 or more, and the engine hands the page
 * those that arrived since the last frame. Applied as they come, a 120 Hz frame moves by none, one
 * or two events' worth: at 125 Hz input, one frame in eight moves 0× or
 * 2× its share; at 60 Hz input, every other frame stands still. The pan
 * jumps, though no frame is dropped.
 *
 * So each delta is kept with its event's time, the input's path drawn
 * through them, and each frame shows where that path was a little before
 * the frame: far enough back that the newest event has always come by
 * then, so the frame falls between two events and its step is the time
 * it covers times the speed. Measured on a Mac trackpad at 165 Hz
 * (2026-12-08): events come 6, 6 and 12 ms apart and reach the page 4-7
 * ms after their time, so the newest one is up to ~14 ms old at a frame;
 * that is the delay, and the latency this adds over showing each event
 * as it comes (~7 ms). Nothing is lost: once the input stops, the path
 * ends at the last event and the camera there.
 */
export class PanResampler {
  /** The input's path: where it had moved to, in total, at each event's time. */
  private readonly path: PanSample[] = [];
  /** How far the camera has been moved along the path. */
  private shownX = 0;
  private shownY = 0;
  /**
   * How far behind each frame the path is shown: never less than the
   * newest event has been old at any of the last frames, so a frame falls
   * inside the path; above that, coming down slowly, since every change of
   * it is a change of a step.
   */
  private delay = MIN_DELAY_MS;
  /** How old the newest event was at each of the last frames, newest last. */
  private readonly staleness: number[] = [];

  /** Whether some of the input is not shown yet: draw another frame. */
  get pending(): boolean {
    const last = this.path[this.path.length - 1];
    return last !== undefined && (last.x !== this.shownX || last.y !== this.shownY);
  }

  /** A wheel event's delta, at its time (`event.timeStamp`, on the frames' clock). */
  push(time: number, dx: number, dy: number): void {
    let last = this.path[this.path.length - 1];
    if (last === undefined || time - last.time > GESTURE_GAP_MS || time < last.time) {
      // A new gesture, or a clock that went back: the path starts again where the last one ended, a
      // typical gap before this event, so the first frame moves as far as one event's worth over that
      // gap. What the last one had not shown yet (no frame came) is shown on the way.
      const x = last?.x ?? this.shownX;
      const y = last?.y ?? this.shownY;
      this.path.length = 0;
      this.delay = MIN_DELAY_MS;
      this.staleness.length = 0;
      last = { time: time - DEFAULT_GAP_MS, x, y };
      this.path.push(last);
    }
    if (time === last.time) {
      // Two deltas at one time (a coalesced pair): one point.
      last.x += dx;
      last.y += dy;
    } else {
      this.path.push({ time, x: last.x + dx, y: last.y + dy });
    }
  }

  /**
   * How far to move the camera on the frame at `frameTime` (the frame's
   * `requestAnimationFrame` time), and moves the shown point there.
   */
  take(frameTime: number): { dx: number; dy: number } {
    const path = this.path;
    if (path.length === 0) {
      return { dx: 0, dy: 0 };
    }
    const last = path[path.length - 1]!;
    this.staleness.push(Math.min(MAX_DELAY_MS, frameTime - last.time));
    if (this.staleness.length > FRAMES_KEPT) {
      this.staleness.shift();
    }
    this.delay = Math.max(MIN_DELAY_MS, ...this.staleness, this.delay - DELAY_DECAY_MS);
    const at = frameTime - this.delay;
    let x: number;
    let y: number;
    if (at >= last.time) {
      x = last.x;
      y = last.y;
    } else {
      let index = path.length - 1;
      while (index > 0 && path[index - 1]!.time > at) {
        index--;
      }
      const after = path[index]!;
      const before = path[index - 1];
      if (before === undefined) {
        x = this.shownX;
        y = this.shownY;
      } else {
        const t = (at - before.time) / (after.time - before.time);
        x = before.x + (after.x - before.x) * t;
        y = before.y + (after.y - before.y) * t;
      }
    }
    const dx = x - this.shownX;
    const dy = y - this.shownY;
    this.shownX = x;
    this.shownY = y;
    // What is behind the shown point is drawn: keep one point before it to interpolate from.
    while (path.length > 2 && path[1]!.time <= at) {
      path.shift();
    }
    return { dx, dy };
  }

  /** All that is not shown yet, at once: for a camera something else is about to move (a zoom, a jump). */
  flush(): { dx: number; dy: number } {
    const last = this.path[this.path.length - 1];
    if (last === undefined) {
      return { dx: 0, dy: 0 };
    }
    const moved = { dx: last.x - this.shownX, dy: last.y - this.shownY };
    this.shownX = last.x;
    this.shownY = last.y;
    return moved;
  }

  /** Drops what is not shown yet: the camera was put somewhere else (a fit, a jump to a frame). */
  reset(): void {
    this.path.length = 0;
    this.delay = MIN_DELAY_MS;
    this.staleness.length = 0;
    this.shownX = 0;
    this.shownY = 0;
  }
}

interface PanSample {
  time: number;
  x: number;
  y: number;
}

/** A pause this long between wheel events ends a gesture: the next starts a new path. */
const GESTURE_GAP_MS = 100;
/** The gap assumed before a gesture's first event: a 120 Hz input's. */
const DEFAULT_GAP_MS = 1000 / 120;
/**
 * The frames the delay looks back over: longer than the cycle in which a
 * trackpad's events line up with the frames again (11 frames at 165 Hz).
 */
const FRAMES_KEPT = 24;
/** How much the delay comes down a frame, once above all it looks back over: a step 1% longer at 120 Hz. */
const DELAY_DECAY_MS = 0.08;
const MIN_DELAY_MS = 1000 / 240;
/** The most latency the delay adds, whatever a stall made the events: a 40 Hz input's gap. */
const MAX_DELAY_MS = 25;

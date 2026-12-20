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
 * that is the delay.
 *
 * That delay is latency, so while the input is coming the frame reads up
 * to `LEAD_MS` later than that, never past the frame's own time: where
 * the newest event does not reach, the path goes on along the line
 * fitted through the last 40 ms of events. Measured with
 * `scripts/check-input-latency.ts` (2026-12-10), a board pan by wheel
 * then showed the input 15 ms after it, not 30 (Chromium, 165 Hz), and
 * 19 ms, not 28 (WebKitGTK, 60 Hz); by drag 6 not 15, and 16 not 24, with
 * the steps as even as before. The cost is at a stop: what the line
 * predicted past where the input stopped is shown, then eased back. A
 * hand slowing over 150 ms overshoots ~1.5 px; one stopped dead at
 * 1.2 px/ms, ~9 px. A prediction never steps back while the input is
 * coming. Nothing is lost: once the input stops, the camera ends exactly
 * at the last event.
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

  /**
   * How much nearer the frame than the delay the path is read, in ms,
   * while the input is coming (see `LEAD_MS`).
   */
  private readonly lead: number;
  /** Whether the shown point ran past the path (a prediction the input did not follow), to ease back. */
  private settling = false;

  constructor(options: { lead?: number } = {}) {
    this.lead = options.lead ?? LEAD_MS;
  }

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
    const age = frameTime - last.time;
    this.staleness.push(Math.min(MAX_DELAY_MS, age));
    if (this.staleness.length > FRAMES_KEPT) {
      this.staleness.shift();
    }
    this.delay = Math.max(MIN_DELAY_MS, ...this.staleness, this.delay - DELAY_DECAY_MS);
    // The input is still coming while its newest event is no older than events have been at a frame.
    const coming = age <= this.delay + STOP_SLACK_MS;
    const at = frameTime - (coming ? Math.max(0, this.delay - this.lead) : this.delay);
    let x: number;
    let y: number;
    if (at >= last.time) {
      x = last.x;
      y = last.y;
      const ahead = Math.min(at - last.time, this.lead);
      const velocity = coming && ahead > 0 ? this.velocity() : null;
      if (velocity !== null) {
        x += velocity.x * ahead;
        y += velocity.y * ahead;
      }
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
    if (this.lead > 0) {
      ({ x, y } = this.steady(x, y, last, coming));
    }
    const dx = x - this.shownX;
    const dy = y - this.shownY;
    this.shownX = x;
    this.shownY = y;
    // What is behind the shown point is drawn: keep one point before it to interpolate from, and the
    // events the line through the last of them is fitted to.
    const keepFrom = Math.min(at, last.time - VELOCITY_WINDOW_MS);
    while (path.length > 2 && path[1]!.time <= keepFrom) {
      path.shift();
    }
    return { dx, dy };
  }

  /**
   * The predicted point, kept from stepping back: a prediction the input
   * did not follow (it slowed, or stopped) holds where it got to until the
   * input catches up, rather than springing back, which the eye sees. Once
   * the input has stopped, the point eases onto where the input ended, so
   * the camera moves by exactly the input in the end.
   */
  private steady(x: number, y: number, last: PanSample, coming: boolean): { x: number; y: number } {
    if (!coming) {
      if (!this.settling) {
        return { x, y };
      }
      const offX = last.x - this.shownX;
      const offY = last.y - this.shownY;
      if (Math.abs(offX) < SETTLED_PX && Math.abs(offY) < SETTLED_PX) {
        this.settling = false;
        return { x: last.x, y: last.y };
      }
      return { x: this.shownX + offX * SETTLE_RATE, y: this.shownY + offY * SETTLE_RATE };
    }
    const first = this.path[0]!;
    const dirX = Math.sign(last.x - first.x);
    const dirY = Math.sign(last.y - first.y);
    if ((x - this.shownX) * dirX < 0) x = this.shownX;
    if ((y - this.shownY) * dirY < 0) y = this.shownY;
    // Past the input's newest point: eased back to it if the input stops here.
    this.settling = (x - last.x) * dirX > SETTLED_PX || (y - last.y) * dirY > SETTLED_PX;
    return { x, y };
  }

  /** The input's speed, px/ms, off a line through its events of the last `VELOCITY_WINDOW_MS`; null with too few. */
  private velocity(): { x: number; y: number } | null {
    const path = this.path;
    const last = path[path.length - 1]!;
    let count = 0;
    let meanT = 0;
    let meanX = 0;
    let meanY = 0;
    for (let index = path.length - 1; index >= 0 && path[index]!.time >= last.time - VELOCITY_WINDOW_MS; index--) {
      const sample = path[index]!;
      count++;
      meanT += sample.time;
      meanX += sample.x;
      meanY += sample.y;
    }
    if (count < MIN_FIT_EVENTS) {
      return null;
    }
    meanT /= count;
    meanX /= count;
    meanY /= count;
    let varT = 0;
    let covX = 0;
    let covY = 0;
    for (let index = path.length - count; index < path.length; index++) {
      const sample = path[index]!;
      const dt = sample.time - meanT;
      varT += dt * dt;
      covX += dt * (sample.x - meanX);
      covY += dt * (sample.y - meanY);
    }
    return varT === 0 ? null : { x: covX / varT, y: covY / varT };
  }

  /**
   * The camera moved by less than the last `take` gave: `dx`, `dy` of it
   * was held at an edge of its bounds. What of that was a prediction past
   * the input's newest point is dropped, so easing back from it once the
   * input stops does not move the camera off the edge: a pan into the end
   * of a list bounced back by as much as the lead had run past the stop.
   * Held input the person did make stays held, as a page's scroll box
   * holds it.
   */
  held(dx: number, dy: number): void {
    const last = this.path[this.path.length - 1];
    if (last === undefined) {
      return;
    }
    this.shownX -= heldPast(this.shownX - last.x, dx);
    this.shownY -= heldPast(this.shownY - last.y, dy);
  }

  /** All that is not shown yet, at once: for a camera something else is about to move (a zoom, a jump). */
  flush(): { dx: number; dy: number } {
    this.settling = false;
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
    this.settling = false;
    this.path.length = 0;
    this.delay = MIN_DELAY_MS;
    this.staleness.length = 0;
    this.shownX = 0;
    this.shownY = 0;
  }
}

/** Of a shown point `past` beyond the input, what a hold of `held` the same way took of it: no more than either. */
function heldPast(past: number, held: number): number {
  if (past === 0 || Math.sign(past) !== Math.sign(held)) {
    return 0;
  }
  return Math.sign(past) * Math.min(Math.abs(past), Math.abs(held));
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
/** An input whose newest event is this much older than events have been at a frame has stopped. */
const STOP_SLACK_MS = 8;
/**
 * How much of the delay a frame takes back while the input is coming, in
 * ms: about all of it in Chromium at 165 Hz (where the delay is ~9 ms by
 * wheel, ~6 by drag), and as much as the eye forgives in a stop's
 * overshoot. Each ms of it is a ms of the input's speed shown past a dead
 * stop, then eased back.
 */
const LEAD_MS = 8;
/** The events the input's speed is fitted to, for a prediction. */
const VELOCITY_WINDOW_MS = 40;
const MIN_FIT_EVENTS = 3;
/** How much of what a stopped prediction ran past the input is taken back a frame. */
const SETTLE_RATE = 0.35;
const SETTLED_PX = 0.25;

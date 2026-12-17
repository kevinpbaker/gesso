/**
 * Work that can wait for the frames: what the next frames will need
 * (pictures made ahead, kept subtrees drawn ahead) and what an
 * application asks to have done when the screen has time for it (a
 * design tool checking its frames).
 *
 * **Why.** A render worker has one thread. A frame, an input and any
 * timer the application set run one after another, each to its end, so
 * a timer that takes 300 ms makes the input that arrives at its start
 * wait 300 ms, and the frame after it with it. On a Mockz board of a
 * hundred and fifty frames, work between frames ran in timer turns of
 * up to 360 ms (a kept subtree drawn ahead) and 1.7 s (a frame's
 * check), and every hover and press that landed in one waited it out.
 *
 * **How.** Each job does a slice of its work up to a deadline and says
 * whether it has more. The queue runs one slice at a time, the most
 * urgent job first, and gives the thread back between slices, so what
 * arrived meanwhile (an input, a frame) runs before the next slice.
 * Nothing runs while a frame is armed: the frame goes first. While
 * frames are coming (a pan, a hover, an animation) a slice ends before
 * the next frame is due, so it takes only what the frame left of its
 * period; when frames have stopped it runs for `IDLE_SLICE_MS`, which
 * is then the longest an input waits.
 *
 * A job's slice is as long as it keeps to its deadline: a job that does
 * a 300 ms piece of work in one call still takes 300 ms. Splitting the
 * work is the job's part; this is the part that runs the pieces.
 */
export interface BackgroundJob {
  /**
   * Does work until `deadline` (on the `performance.now` clock). True
   * when it stopped with more to do; a time when it wants to be called
   * again then and not before; false or nothing when it is done, until
   * it is posted again.
   */
  run(deadline: number): boolean | number | void;
  /**
   * Lower runs first. Read before each slice, so a job can rise as what
   * it works for comes into view. Defaults to `BackgroundPriority.Later`.
   */
  priority?: () => number;
}

/** Where a job stands in the queue; lower runs first. */
export const BackgroundPriority = {
  /** What the next frame shows, or what the person is working on. */
  Visible: 0,
  /** What a scroll or a zoom is about to bring into view. */
  Ahead: 10,
  /** Everything else. */
  Later: 20
} as const;

/** What the queue needs from the thread it runs on. */
export interface BackgroundWorkHost {
  now(): number;
  /** Whether a frame is armed: the queue waits for it to be drawn. */
  framePending(): boolean;
  /** Runs `run` in a task of its own, as soon as the thread is free. */
  yieldTo(run: () => void): void;
  setTimer(run: () => void, ms: number): unknown;
  clearTimer(handle: unknown): void;
}

/**
 * The longest a slice runs when no frame has been drawn for a while.
 * An input that arrives at the start of one waits this long at most:
 * half a 60 Hz frame.
 */
export const IDLE_SLICE_MS = 8;

/** The least a slice may have; a frame that leaves less of its period is followed by no slice before the next. */
export const MIN_SLICE_MS = 1;

/** Kept free before the next frame is due, for the input and the timers that come with it. */
export const FRAME_MARGIN_MS = 2;

/** How long after the last frame frames still count as coming: a few frames at 60 Hz. */
export const FRAMES_COMING_MS = 50;

/** The period assumed before any two frames have been seen close together: 60 Hz. */
const DEFAULT_PERIOD_MS = 1000 / 60;

/** Gaps between frame starts longer than this are pauses, not the display's period. */
const LONGEST_PERIOD_MS = 34;

interface Entry {
  readonly job: BackgroundJob;
  /** Not before this time; 0 when it may run now. */
  at: number;
  /** Order of posting, to keep jobs of one priority first in, first out. */
  order: number;
}

export class BackgroundWork {
  private readonly entries = new Map<BackgroundJob, Entry>();
  private posted = 0;
  /** A slice is asked for (a task or a timer); another is not asked for until it runs. */
  private sliceAsked = false;
  private timer: unknown = null;
  private timerAt = Infinity;
  private disposed = false;
  /** When the last frame started and ended, and the display's period as frames have shown it. */
  private frameStart = -Infinity;
  private frameEnd = -Infinity;
  private period = DEFAULT_PERIOD_MS;
  /** Slices run, and the milliseconds they took, since the last reset. For specs and benches. */
  readonly stats = { slices: 0, ms: 0, longest: 0 };

  constructor(private readonly host: BackgroundWorkHost) {}

  /**
   * Puts a job in the queue, to run in slices between frames until it
   * says it is done. Posting a job already queued makes it ready now if
   * it was waiting for a time. Returns what takes it out.
   */
  post(job: BackgroundJob): () => void {
    const entry = this.entries.get(job);
    if (entry === undefined) {
      this.entries.set(job, { job, at: 0, order: this.posted++ });
    } else {
      entry.at = 0;
    }
    this.ask(false);
    return () => this.cancel(job);
  }

  cancel(job: BackgroundJob): void {
    this.entries.delete(job);
  }

  /** Whether a job is queued. */
  has(job: BackgroundJob): boolean {
    return this.entries.has(job);
  }

  /** Told by the runtime when a frame starts, to learn the display's period. */
  frameStarted(at: number): void {
    const gap = at - this.frameStart;
    if (gap > 0 && gap <= LONGEST_PERIOD_MS) {
      // Smoothed, so one late frame does not halve the next slice.
      this.period += (gap - this.period) * 0.25;
    }
    this.frameStart = at;
  }

  /**
   * Told by the runtime when a frame has been drawn: the time after it,
   * until the next is due, is the queue's. The first slice after a frame
   * is a timer's turn, so the timers the frame set (a caret, a fade) are
   * not put behind it.
   */
  frameEnded(at: number): void {
    this.frameEnd = at;
    this.ask(true);
  }

  /**
   * The deadline a slice starting now may run to: before the next frame
   * while frames are coming, `IDLE_SLICE_MS` from now when they are not.
   * Null when the next frame is too close for a slice.
   */
  deadline(now: number): number | null {
    if (now - this.frameEnd > FRAMES_COMING_MS || !Number.isFinite(this.frameStart)) {
      return now + IDLE_SLICE_MS;
    }
    const deadline = Math.min(this.nextBeat(now) - FRAME_MARGIN_MS, now + IDLE_SLICE_MS);
    return deadline - now >= MIN_SLICE_MS ? deadline : null;
  }

  /**
   * When the next frame is due: a whole number of periods after the last
   * one started, since one that ran past its period is followed at the
   * next beat.
   */
  private nextBeat(now: number): number {
    return this.frameStart + this.period * Math.max(1, Math.ceil((now - this.frameStart) / this.period));
  }

  dispose(): void {
    this.disposed = true;
    this.entries.clear();
    if (this.timer !== null) {
      this.host.clearTimer(this.timer);
      this.timer = null;
    }
  }

  /** Asks for a slice: in a task of its own, or after timers when `afterTimers`. */
  private ask(afterTimers: boolean): void {
    if (this.disposed || this.sliceAsked || this.entries.size === 0) {
      return;
    }
    this.sliceAsked = true;
    if (afterTimers) {
      this.host.setTimer(() => this.slice(), 0);
    } else {
      this.host.yieldTo(() => this.slice());
    }
  }

  private slice(): void {
    this.sliceAsked = false;
    if (this.disposed || this.entries.size === 0) {
      return;
    }
    // The frame goes first; its end asks again.
    if (this.host.framePending()) {
      return;
    }
    const now = this.host.now();
    const deadline = this.deadline(now);
    if (deadline === null) {
      // Too close to the next frame: after it, whether it comes or not.
      this.wait(this.nextBeat(now) + FRAME_MARGIN_MS);
      return;
    }
    const entry = this.next(now);
    if (entry === null) {
      this.waitForEarliest();
      return;
    }
    let answer: boolean | number | void;
    try {
      answer = entry.job.run(deadline);
    } catch (error) {
      // One job that throws must not stop the others, nor itself be run
      // again and again: it is dropped, and said.
      this.entries.delete(entry.job);
      console.error('A background job threw and was dropped.', error);
      answer = false;
    } finally {
      const ms = this.host.now() - now;
      this.stats.slices++;
      this.stats.ms += ms;
      this.stats.longest = Math.max(this.stats.longest, ms);
    }
    if (this.entries.get(entry.job) === entry) {
      if (answer === true) {
        entry.at = 0;
      } else if (typeof answer === 'number') {
        entry.at = answer;
      } else {
        this.entries.delete(entry.job);
      }
    }
    if (this.hasReady(this.host.now())) {
      this.ask(false);
    } else {
      this.waitForEarliest();
    }
  }

  /** The ready job that runs first: by priority, then first posted. */
  private next(now: number): Entry | null {
    let best: Entry | null = null;
    let bestPriority = Infinity;
    for (const entry of this.entries.values()) {
      if (entry.at > now) {
        continue;
      }
      const priority = entry.job.priority?.() ?? BackgroundPriority.Later;
      if (priority < bestPriority || (priority === bestPriority && best !== null && entry.order < best.order)) {
        best = entry;
        bestPriority = priority;
      }
    }
    return best;
  }

  private hasReady(now: number): boolean {
    for (const entry of this.entries.values()) {
      if (entry.at <= now) {
        return true;
      }
    }
    return false;
  }

  private waitForEarliest(): void {
    let earliest = Infinity;
    for (const entry of this.entries.values()) {
      earliest = Math.min(earliest, entry.at);
    }
    if (earliest < Infinity) {
      this.wait(earliest);
    }
  }

  /** Asks for a slice at a time, unless one is asked for sooner. */
  private wait(at: number): void {
    if (this.disposed) {
      return;
    }
    if (this.timer !== null) {
      if (this.timerAt <= at) {
        return;
      }
      this.host.clearTimer(this.timer);
    }
    this.timerAt = at;
    this.timer = this.host.setTimer(
      () => {
        this.timer = null;
        this.timerAt = Infinity;
        if (!this.sliceAsked) {
          this.sliceAsked = true;
          this.slice();
        }
      },
      Math.max(0, at - this.host.now())
    );
  }
}

/** The host a worker or a page gives the queue: `MessageChannel` to yield where there is one, else a timer. */
export function threadBackgroundHost(framePending: () => boolean): BackgroundWorkHost {
  let channel: MessageChannel | null = null;
  const queued: (() => void)[] = [];
  const yieldTo = (run: () => void) => {
    if (typeof MessageChannel !== 'function') {
      setTimeout(run, 0);
      return;
    }
    if (channel === null) {
      channel = new MessageChannel();
      channel.port1.onmessage = () => queued.shift()?.();
      // Node keeps a process alive while a port listens; a worker or a page has no such notion.
      (channel.port1 as unknown as { unref?: () => void }).unref?.();
    }
    queued.push(run);
    channel.port2.postMessage(null);
  };
  return {
    now: () => performance.now(),
    framePending,
    yieldTo,
    setTimer: (run, ms) => setTimeout(run, ms),
    clearTimer: handle => clearTimeout(handle as ReturnType<typeof setTimeout>)
  };
}

/**
 * The queue as a component reaches it: `ctx.inject(BackgroundWorkService).post(job)`.
 * Work posted here runs between frames, in slices, after the frames and
 * the inputs; see `BackgroundWork`.
 */
export class BackgroundWorkService {
  private work: BackgroundWork | null = null;

  /** Called by the runtime; not for components. */
  attach(work: BackgroundWork | null): void {
    this.work = work;
  }

  /**
   * Runs `job` in slices between frames until it says it is done; see
   * `BackgroundJob`. Without a runtime (a test that renders no frames)
   * it runs once, to its end. Returns what takes it out of the queue.
   */
  post(job: BackgroundJob): () => void {
    if (this.work === null) {
      let more = job.run(Infinity);
      while (more === true) {
        more = job.run(Infinity);
      }
      return () => {};
    }
    return this.work.post(job);
  }
}

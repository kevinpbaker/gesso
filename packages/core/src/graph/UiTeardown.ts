/**
 * What a removed subtree still has to let go of, let go a slice at a
 * time rather than in the task that removed it.
 *
 * Taking a large tree down is mostly unsubscribing and disposing
 * component hosts. In Mockz, a switch to another group removed 490
 * frames in one task: 167 ms of a 216 ms frame. A save of a screen's
 * file removed its frames in 290 ms of a 536 ms frame.
 *
 * The tree itself still leaves at once: its nodes leave the index and
 * their parents, so ids can be used again in the same pass, and its
 * bindings are retired, so nothing they emit reaches the graph. Only the
 * releases wait, in slices of `SLICE_MS` between which other tasks run:
 * the unsubscribing, and each component's `onUnmount` and the teardown of
 * what it owns.
 *
 * A slice comes once a turn, and on a thread busy building what took the
 * subtree's place a turn is long: 4 ms in each of some 140 ms let go of a
 * change to 400 screens in 16 seconds. Changes made sooner than that one
 * after another piled up, each holding all it had removed, until the
 * thread ran out of memory. So a slice is longer the longer the turn
 * before it was (`SHARE`), and the queue keeps up with what fills it.
 *
 * A graph being disposed whole lets go of everything left at once
 * (`flush`), so nothing outlives its runtime.
 */
export class UiTeardown {
  private queue: (() => void)[] = [];
  private next = 0;
  private timer: ReturnType<typeof setTimeout> | null = null;
  /** When the last slice ended, or the first release since the queue was empty was added. */
  private since = 0;

  /** Lets go of `release` in a later slice. */
  public add(release: () => void): void {
    this.queue.push(release);
    if (this.timer === null) {
      this.since = now();
      this.timer = setTimeout(this.slice, 0);
    }
  }

  /** How many releases are waiting. */
  public get pending(): number {
    return this.queue.length - this.next;
  }

  /** Lets go of everything waiting, now. */
  public flush(): void {
    if (this.timer !== null) {
      clearTimeout(this.timer);
      this.timer = null;
    }
    // A release may add more (a host whose teardown removes nodes): they run too.
    while (this.next < this.queue.length) {
      run(this.queue[this.next++]!);
    }
    this.queue = [];
    this.next = 0;
  }

  private readonly slice = (): void => {
    this.timer = null;
    const start = now();
    const until = start + Math.min(Math.max((start - this.since) * SHARE, SLICE_MS), LONGEST_SLICE_MS);
    let done = 0;
    while (this.next < this.queue.length) {
      run(this.queue[this.next++]!);
      // The clock is read every few releases: most take microseconds.
      if (++done % 16 === 0 && now() >= until) {
        break;
      }
    }
    // What ran goes now, not once the queue is empty: each holds the subtree it let go of, and where more is removed
    // before the last of it is done, the queue is never empty.
    this.queue.splice(0, this.next);
    this.next = 0;
    if (this.queue.length > 0) {
      this.since = now();
      this.timer = setTimeout(this.slice, 0);
    }
  };
}

/** How long one slice of releases may run before other tasks get a turn, where those take little. */
const SLICE_MS = 4;
/** How long it may run for each millisecond the tasks since the slice before it took: a quarter of a busy thread's time. */
const SHARE = 1 / 3;
/** The longest any slice runs, after however long a task. */
const LONGEST_SLICE_MS = 32;

function run(release: () => void): void {
  try {
    release();
  } catch (error) {
    // One that throws does not keep the rest from being let go.
    console.error('A removed subtree threw while it was let go', error);
  }
}

function now(): number {
  return typeof performance === 'undefined' ? Date.now() : performance.now();
}

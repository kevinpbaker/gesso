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
 * A graph being disposed whole lets go of everything left at once
 * (`flush`), so nothing outlives its runtime.
 */
export class UiTeardown {
  private queue: (() => void)[] = [];
  private next = 0;
  private timer: ReturnType<typeof setTimeout> | null = null;

  /** Lets go of `release` in a later slice. */
  public add(release: () => void): void {
    this.queue.push(release);
    if (this.timer === null) {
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
    const until = now() + SLICE_MS;
    let done = 0;
    while (this.next < this.queue.length) {
      run(this.queue[this.next++]!);
      // The clock is read every few releases: most take microseconds.
      if (++done % 16 === 0 && now() >= until) {
        break;
      }
    }
    if (this.next < this.queue.length) {
      this.timer = setTimeout(this.slice, 0);
    } else {
      this.queue = [];
      this.next = 0;
    }
  };
}

/** How long one slice of releases may run before other tasks get a turn. */
const SLICE_MS = 4;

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

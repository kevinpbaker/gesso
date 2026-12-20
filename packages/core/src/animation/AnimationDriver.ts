import type { Observable } from 'rxjs';

import type { UiAnimation, AnimatedCell } from './UiAnimation';
import type { UiClock } from './UiClock';

/** An animation of some value, with the value's type erased. */
type AnyAnimation = UiAnimation<unknown>;

/** How early a frame may come and still fire a wait due then. */
const TIMER_SLACK_MS = 2;
/** How many waits deep a frame follows waits asked for by those it fires. */
const MAX_WAIT_ROUNDS = 32;

/** A wait on a clock; see `AnimationDriver.after`. */
interface ClockTimer {
  readonly clock: UiClock;
  readonly ms: number;
  readonly fire: () => void;
  /** The local time it is due at, set on the first frame after it was asked for. */
  due: number | null;
  /** A safety net (an exit that never reported its end), which `waitsOn` leaves out. */
  readonly fallback: boolean;
}

function erase<T>(animation: UiAnimation<T>): AnyAnimation {
  return animation as unknown as AnyAnimation;
}

/**
 * The running animations of one runtime, and the thing the `ticks`
 * phase advances.
 *
 * **One animation per cell.** Starting a second one on a cell
 * supersedes the first, which completes without reaching its target.
 * That rule is not a simplification: it is what makes a gesture work
 * — every retarget while a finger moves is a new animation on the same
 * cell — and it removes the whole question of what two animations
 * writing one value would mean.
 *
 * The driver is per runtime for the reason `MediaService` is: the
 * playground runs several runtimes in one worker, and a module-level
 * set of animations would tick a disposed runtime's cells.
 */
export class AnimationDriver {
  private readonly running = new Map<object, AnyAnimation>();
  /** The clock each running animation was started on, when it was not real time; see `UiClock`. */
  private readonly clocks = new Map<object, UiClock>();
  /** Each clock's `moves` as last drawn: one moved since (a seek) is drawn at its new time at once. */
  private readonly seenMoves = new WeakMap<UiClock, number>();
  /** Waits on a clock, due in its time; see `after`. */
  private readonly timers = new Set<ClockTimer>();
  private reducedMotion = false;
  private hidden = false;
  private advancing = false;
  /** The wait firing now, while it fires: a wait it asks for is measured from when this one was due. */
  private firing: ClockTimer | null = null;
  private wake: (() => void) | null = null;

  /**
   * Called when an animation enters the running set on an idle driver.
   *
   * The runtime arms a frame here. Without it an animation started
   * from a click handler that changes nothing else would never get a
   * first frame: the scheduler arms only on dirt, the animation's dirt
   * is made inside a frame, and no frame would ever come. Re-arming
   * *between* frames is `scheduleAnimationTick`'s job; this is only
   * the first one.
   */
  setWakeListener(listener: (() => void) | null): void {
    this.wake = listener;
  }

  /**
   * Whether a frame of the running animations is being written now: a
   * value written meanwhile is a step of an animation, not a change for
   * a transition to animate again.
   */
  get isAdvancing(): boolean {
    return this.advancing;
  }

  /** Whether anything is running or waiting on a clock, so the `ticks` phase can report 0. */
  get isRunning(): boolean {
    return this.running.size > 0 || this.timers.size > 0;
  }

  get size(): number {
    return this.running.size;
  }

  /** Whether a person has asked for less motion; see `UiReducedMotionPolicy`. */
  get isReducedMotion(): boolean {
    return this.reducedMotion;
  }

  /**
   * Whether an animation should be put where it is going instead of
   * being run there.
   *
   * Two questions with one answer: a person who has asked for less
   * motion and a page nobody is looking at both want the end state and
   * not the journey to it, and in both cases `keep` is the way an
   * animation says its movement is the information rather than the
   * decoration.
   */
  private lands(animation: AnyAnimation, clock: UiClock | undefined): boolean {
    // A settled clock is a picture: everything on it lands, a spinner
    // included, where reduced motion and a hidden page spare `keep`.
    if (clock?.settled === true) {
      return true;
    }
    if (animation.reducedMotionPolicy !== 'snap') {
      return false;
    }
    // A hidden page spares a loop as well: one that never ends has no
    // end to land on, and landing it ends it for good. It stays in the
    // set, held where it is (a hidden page runs no ticks), and goes on
    // when the page is shown. See `setHidden`.
    return this.reducedMotion || (this.hidden && animation.totalMs !== null);
  }

  /**
   * Starts an animation, replacing whatever was driving its cell.
   *
   * Returns the values it will write. Under reduced motion, or while
   * the document is hidden (for one that ends; a loop is kept, see
   * `setHidden`), an animation whose policy is `snap` never enters the
   * set at all: the cell takes its target here, in the
   * caller's turn, and the returned observable has already completed.
   * So a reduced-motion app runs no animation frames, rather than
   * running them and drawing the same thing sixty times.
   */
  start<T>(animation: UiAnimation<T>, clock: UiClock | null = null): Observable<T> {
    const cell = animation.cell as object;
    this.running.get(cell)?.cancel();
    this.running.delete(cell);
    this.clocks.delete(cell);
    if (this.lands(erase(animation), clock ?? undefined)) {
      animation.snap();
      return animation.values;
    }
    const wasIdle = this.running.size === 0;
    this.running.set(cell, erase(animation));
    if (clock !== null) {
      this.clocks.set(cell, clock);
    }
    if (wasIdle) {
      this.wake?.();
    }
    return animation.values;
  }

  /**
   * Calls `fire` once `ms` have passed on `clock`: the wait behind a
   * toast that leaves on its own, a tooltip's delay, an exit's fallback.
   *
   * A wait in real time ignores the clock a design tool plays a screen
   * on: at a quarter of the speed the toast still left after its real
   * four seconds, before its entrance had finished, and paused it left
   * anyway. On the clock it is due in the clock's time, so it is slowed
   * with the motion around it, held while the clock is paused, and
   * fired by a seek past it. On a settled clock time does not pass at
   * all, so it never fires: a board's picture of an open toast stays
   * open. It is measured from the first frame after the call, the time
   * every animation started then is measured from.
   *
   * Returns the way to call it off. A wait in real time is a plain
   * timer; `AnimationService.after` and the modifier host's `after`
   * choose between the two. `fallback` marks a safety net, which
   * `waitsOn` leaves out because the design does not wait on it.
   */
  after(ms: number, fire: () => void, clock: UiClock, fallback = false): () => void {
    if (clock.settled) {
      return () => {};
    }
    // Asked for by a wait as it fires, it follows on from when that one was due, not from the frame that fired it: a
    // toast's drop 700 ms after its 6 s stay, fired by a seek to 8 s, is due at 6.7 s, and the same seek passes it.
    const from = this.firing !== null && this.firing.clock === clock ? this.firing.due : null;
    const timer: ClockTimer = {
      clock,
      ms: Math.max(0, ms),
      fire,
      due: from === null ? null : from + Math.max(0, ms),
      fallback
    };
    const wasIdle = !this.isRunning;
    this.timers.add(timer);
    if (wasIdle) {
      this.wake?.();
    }
    return () => {
      this.timers.delete(timer);
    };
  }

  /**
   * When the last animation running on `clock` ends, in the clock's
   * time, or null when none there ends on its own: how far a design
   * tool's scrubber has to reach to show everything a press set going,
   * delays and springs included. A repeating one is left out.
   */
  endsOn(clock: UiClock): number | null {
    let last: number | null = null;
    const now = clock.now;
    for (const [cell, animation] of this.running) {
      if (this.clocks.get(cell) !== clock) {
        continue;
      }
      const end = animation.endsAt(now);
      if (end !== null && (last === null || end > last)) {
        last = end;
      }
    }
    return last;
  }

  /**
   * When the last wait on `clock` is due (`after`), in the clock's time,
   * or null when none is: a toast's stay, a tooltip's delay. What a design
   * tool films past, to show what a press set waiting as well as moving.
   * A wait asked for since the last frame is due its time from now. A
   * fallback (an exit's safety net) is left out.
   */
  waitsOn(clock: UiClock): number | null {
    let last: number | null = null;
    for (const timer of this.timers) {
      if (timer.clock !== clock || clock.settled || timer.fallback) {
        continue;
      }
      const due = timer.due ?? clock.now + timer.ms;
      if (last === null || due > last) {
        last = due;
      }
    }
    return last;
  }

  /** The clock a cell's animation runs on, when it is not real time; see \`UiClock\`. */
  clockFor<T>(cell: AnimatedCell<T>): UiClock | undefined {
    return this.clocks.get(cell as object);
  }

  /** The animation currently driving a cell, if any. */
  animationFor<T>(cell: AnimatedCell<T>): UiAnimation<T> | undefined {
    return this.running.get(cell as object) as unknown as UiAnimation<T> | undefined;
  }

  /**
   * Stops whatever is driving a cell, leaving it where it stands.
   *
   * This is how a node leaving the tree releases its animations, which
   * is the leak the media tier names for image bitmaps and which
   * matters here too: a driver holding a cell holds every closure the
   * component that made it captured.
   */
  stop<T>(cell: AnimatedCell<T>): boolean {
    const animation = this.running.get(cell as object);
    if (animation === undefined) {
      return false;
    }
    this.running.delete(cell as object);
    this.clocks.delete(cell as object);
    animation.cancel();
    return true;
  }

  stopAll(): void {
    const animations = [...this.running.values()];
    this.running.clear();
    this.clocks.clear();
    this.timers.clear();
    for (const animation of animations) {
      animation.cancel();
    }
  }

  /**
   * A person's motion preference changed.
   *
   * Turning it on finishes everything already in flight that is
   * willing to be finished, rather than leaving a dialog stuck
   * half-faded until the animation it was told not to run runs out.
   */
  setReducedMotion(reduced: boolean): void {
    if (this.reducedMotion === reduced) {
      return;
    }
    this.reducedMotion = reduced;
    if (!reduced) {
      return;
    }
    this.landRunning();
  }

  /**
   * The document went out of sight, or came back.
   *
   * A hidden page still paints. The runtime deliberately keeps giving
   * frames to a change that genuinely happened, so the canvas holds a
   * correct picture rather than whatever was on it when the tab went
   * away, and a route loaded hidden is drawn once its images have
   * decoded rather than being left half empty. What it does not do is
   * advance animations, because frames spent watching something move
   * that nobody can see are frames spent for nothing.
   *
   * Those two together leave an animation frozen at whatever value it
   * had reached, and painted there. For most animations that is
   * harmless: a colour halfway between two colours is still a colour.
   * For an **entrance** it is not, because an entrance begins at
   * `opacity: 0` and its frozen first value is an element that is not
   * there. Segue's track page, opened in a background tab, held sixty
   * two pixels of empty page where its play button belonged, and every
   * screen built from `motion({ initial })` did the same. It came back
   * the moment the tab did, which is exactly why it reads as a
   * rendering bug rather than as a tab that is not being drawn.
   *
   * So a hidden page lands its animations instead of freezing them, in
   * the same way and for the same reason a reduced-motion preference
   * does: what an animation has to say to nobody is nothing, and the
   * state it was going to end at is the one the page should be holding
   * while it waits to be looked at. An animation whose movement is the
   * information (`keep`) is left alone either way, so a spinner is
   * still a spinner when the tab comes back.
   *
   * A loop (`repeat`, `totalMs` null) is left alone too, whatever its
   * policy. It has no end state to hold: landing one writes its target
   * and completes it, and nothing starts it again when the page comes
   * back, so a `Skeleton` shimmer, or any loop a screen made, stood
   * still for good after a tab switch or a hidden window. Kept, it is
   * held at the value it had reached, which for a loop is as good a
   * picture as any, and the frame `GessoRuntime.setVisible` draws on
   * the way back carries it on. A loop started while the page is
   * hidden is kept the same way and begins on that frame. Reduced
   * motion still lands it, because that preference is about the
   * movement itself.
   */
  setHidden(hidden: boolean): void {
    if (this.hidden === hidden) {
      return;
    }
    this.hidden = hidden;
    if (!hidden) {
      return;
    }
    this.landRunning();
  }

  /** Puts everything that may be landed where it was going. */
  private landRunning(): void {
    // Deleting the current entry while iterating a Map is defined and
    // does not skip the next one.
    for (const [cell, animation] of this.running) {
      if (this.lands(animation, this.clocks.get(cell))) {
        this.running.delete(cell);
        this.clocks.delete(cell);
        animation.snap();
      }
    }
  }

  /**
   * When the earliest animation next wants a frame, or undefined when
   * nothing is running.
   *
   * This is the whole answer to "how does an animation keep frames
   * coming on an idle app". The runtime asks after every frame: an
   * answer at or before `now` means arm the next frame, a later one
   * means a timer, and undefined means arm nothing — which is why an
   * idle app's profile reads `ticks 0.00` for the strong reason (no
   * frames at all) rather than the weak one (frames that did nothing).
   */
  nextTickAt(now: number): number | undefined {
    let earliest = this.nextTimerAt(now);
    if (earliest !== undefined && earliest <= now) {
      return now;
    }
    for (const [cell, animation] of this.running) {
      const clock = this.clocks.get(cell);
      if (clock?.settled === true) {
        // Settled since it started: the next frame lands it.
        return now;
      }
      if (clock !== undefined && clock.moves !== (this.seenMoves.get(clock) ?? 0)) {
        // Moved to another time: drawn there on the next frame.
        return now;
      }
      // Minus its slack, because this is the earliest moment a frame
      // would be *useful*, not the exact moment it is owed. Frames
      // arrive on the display's refreshes: a caller that waits for the
      // exact due time asks after the refresh that could have served
      // it and waits for the next one, which is how 59.94fps video on
      // a 60Hz display ends up playing at thirty. Asking a slack early
      // means the refresh at or just before due is the one that
      // serves it, and `advance` accepts it for the same reason.
      // On a clock of its own, due in its time and asked for in real
      // time; a paused clock asks for nothing.
      const at = clock === undefined ? now : clock.local(now);
      const dueAt = animation.dueAt(at) - animation.dueSlackMs;
      const due = clock === undefined ? dueAt : clock.real(dueAt);
      if (!Number.isFinite(due)) {
        continue;
      }
      if (earliest === undefined || due < earliest) {
        earliest = due;
      }
    }
    return earliest;
  }

  /**
   * Begins at `now` each animation started since this frame's tick (by a
   * reconcile, a layout listener) and not begun: the frame about to be
   * drawn shows its first state, so it starts there, not on the next
   * tick. For the page to play it from this frame (`MotionLifts`): not
   * begun, it has no track to send, and a card mounted with a screen as
   * it was pushed was lifted a frame after the screen, or never, with the
   * worker busy, and stood at its first state until the worker was free.
   */
  beginStarted(now: number): void {
    for (const [cell, animation] of this.running) {
      if (animation.hasBegun) {
        continue;
      }
      const clock = this.clocks.get(cell);
      if (clock?.settled === true) {
        continue;
      }
      animation.begin(clock === undefined ? now : clock.local(now));
    }
  }

  /**
   * Advances every animation whose next sample is due, writing each
   * one's cell. This is the `ticks` phase.
   *
   * It runs before the dirty set is snapshotted for exactly the reason
   * `patches` and `environment` do: the writes it makes have to belong
   * to the frame about to be collected, or a frame would draw the
   * previous tick's values and every animation would run one frame
   * behind.
   */
  advance(now: number): void {
    this.advancing = true;
    try {
      this.advanceRunning(now);
    } finally {
      this.advancing = false;
    }
  }

  private advanceRunning(now: number): void {
    // The clocks moved since the last frame are drawn at their new time
    // this frame, and seen as moved no longer after it.
    const clocks = new Set(this.clocks.values());
    for (const timer of this.timers) {
      clocks.add(timer.clock);
    }
    const moved = [...clocks].filter(clock => clock.moves !== (this.seenMoves.get(clock) ?? 0));
    this.advanceEach(now);
    let due = this.dueTimers(now);
    for (const clock of moved) {
      this.seenMoves.set(clock, clock.moves);
    }
    // Fired last, and after the bookkeeping: what a wait does (close a
    // toast, start an exit) may start or stop animations of its own.
    // In the order they were due, and on through the waits they ask for
    // that are due by now too, as they would have been on their way here.
    for (let round = 0; due.length > 0 && round < MAX_WAIT_ROUNDS; round++) {
      due.sort((a, b) => (a.due ?? 0) - (b.due ?? 0));
      for (const timer of due) {
        this.firing = timer;
        try {
          timer.fire();
        } finally {
          this.firing = null;
        }
      }
      due = this.dueTimers(now);
    }
  }

  /** When the earliest wait on a clock next wants a frame, in real time. */
  private nextTimerAt(now: number): number | undefined {
    let earliest: number | undefined;
    for (const timer of this.timers) {
      const { clock } = timer;
      if (timer.due === null || clock.moves !== (this.seenMoves.get(clock) ?? 0)) {
        // Not yet measured from a frame, or moved to another time.
        return now;
      }
      if (clock.settled) {
        continue;
      }
      const due = clock.real(timer.due);
      if (Number.isFinite(due) && (earliest === undefined || due < earliest)) {
        earliest = due;
      }
    }
    return earliest;
  }

  /**
   * Takes the waits that have come due out of the set, and measures the
   * new ones from this frame.
   */
  private dueTimers(now: number): ClockTimer[] {
    const due: ClockTimer[] = [];
    for (const timer of this.timers) {
      const { clock } = timer;
      if (clock.settled) {
        continue;
      }
      const at = clock.local(now);
      if (timer.due === null) {
        timer.due = at + timer.ms;
      }
      // A frame a moment early counts, as an animation's slack does.
      if (at >= timer.due - TIMER_SLACK_MS) {
        this.timers.delete(timer);
        due.push(timer);
      }
    }
    return due;
  }

  private advanceEach(now: number): void {
    for (const [cell, animation] of this.running) {
      const clock = this.clocks.get(cell);
      if (clock?.settled === true) {
        this.running.delete(cell);
        this.clocks.delete(cell);
        animation.snap();
        continue;
      }
      const at = clock === undefined ? now : clock.local(now);
      const moved = clock !== undefined && clock.moves !== (this.seenMoves.get(clock) ?? 0);
      // Early by less than its own slack counts as on time — the same
      // allowance `nextTickAt` asks the scheduler for, and for the
      // same reason. See `UiAnimation.dueSlackMs`. A clock moved to
      // another time is drawn there whatever is due.
      if (!moved && animation.dueAt(at) - animation.dueSlackMs > at) {
        continue;
      }
      animation.advance(at, clock?.holding === true);
      if (animation.isFinished && this.running.get(cell) === animation) {
        this.running.delete(cell);
        this.clocks.delete(cell);
      }
    }
  }
}

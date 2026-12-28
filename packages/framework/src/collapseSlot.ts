import {
  defineModifier,
  durationIn,
  easingIn,
  springIn,
  type AnimateLayoutOptions,
  type AnimatedCell,
  type MotionStateInput,
  type MotionTiming,
  type UiModifierHost,
  type UiMotion
} from 'gesso-core';
import { MOTION_REST, UiSpring, delayIn, motionOf, resolveMotionState } from 'gesso-core/internal';

/**
 * How a row `AnimatedList` shows gives up its slot once its exit is
 * over: the slot shrinks to nothing on the clock where it is drawn,
 * and the rows after it follow it up.
 *
 * Shrinking the slot, rather than dropping the row and letting
 * `animateLayout` spring the rest from where they were, is what makes
 * the gap close on a held clock: the shrink is a tween like any other,
 * so a design tool scrubbing the exit sees the gap close as it goes on,
 * and open again as it goes back. A row dropped mid-scrub could not
 * come back. `animateLayout` only animates a change of order and
 * follows every other move, so the rows after a shrinking slot move
 * with it frame by frame rather than chasing it.
 *
 * The shrink is scheduled to start when the exit ends, by its length,
 * rather than when it reports that it has: a held clock holds that
 * report until it is let go.
 */
export interface CollapseSlotArgs {
  readonly leaving: boolean;
  /** Down the page or across it: which size closes, and which margin takes the gap. */
  readonly direction: 'column' | 'row';
  /** The list's gap, taken back by a negative margin as the slot closes. */
  readonly gap: number;
  /** The exit, to know how long it takes. */
  readonly exit: MotionStateInput | undefined;
  readonly timing: MotionTiming | undefined;
  /** How the slot closes: the list's `layout`. */
  readonly layout: AnimateLayoutOptions | undefined;
  /** Told once the slot has closed, on the clock. */
  readonly onClosed: () => void;
}

export const collapseSlot = defineModifier<CollapseSlotArgs>({
  name: 'collapseSlot',
  attach(host, args) {
    const collapse = new SlotCollapse(host, args);
    slots.set(host, collapse);
    host.own(() => slots.delete(host));
    collapse.aim();
  },
  update(host, args) {
    slots.get(host)?.update(args);
  }
});

const slots = new WeakMap<UiModifierHost, SlotCollapse>();

class SlotCollapse {
  /** 1 while the slot is open, 0 once it has closed. */
  private open = 1;
  /** Its size along the list when it started to close. */
  private size = 0;
  private closing = false;
  private readonly cell: AnimatedCell<number>;

  constructor(
    private readonly host: UiModifierHost,
    private args: CollapseSlotArgs
  ) {
    const write = (open: number): void => {
      this.open = open;
      this.place();
    };
    const read = (): number => this.open;
    this.cell = {
      get value(): number {
        return read();
      },
      set value(next: number) {
        write(next);
      }
    };
  }

  update(args: CollapseSlotArgs): void {
    const was = this.args.leaving;
    this.args = args;
    if (was !== args.leaving) {
      this.aim();
    }
  }

  aim(): void {
    if (!this.args.leaving) {
      if (this.closing) {
        // Back before it went: open, as it was laid out.
        this.closing = false;
        this.host.stopAnimation(this.cell);
        this.open = 1;
        this.clear();
      }
      return;
    }
    if (this.closing) {
      return;
    }
    const box = this.host.flowBox();
    this.size = box === null ? 0 : this.args.direction === 'column' ? box.height : box.width;
    this.closing = true;
    this.open = 1;
    const motion = motionOf(this.host.node);
    const after = exitLengthMs(motion, this.args.exit, this.args.timing);
    const layout = this.args.layout ?? {};
    const closing =
      layout.duration !== undefined
        ? this.host.animate(this.cell, 0, {
            duration: durationIn(motion, layout.duration),
            easing: easingIn(motion, layout.easing),
            delay: after
          })
        : this.host.spring(this.cell, 0, {
            spring: springIn(motion, layout.spring ?? 'snappy'),
            delay: after,
            restDelta: 0.002
          });
    closing.subscribe({
      complete: () => {
        if (this.closing && this.open === 0) {
          this.args.onClosed();
        }
      }
    });
  }

  /** The slot at `open`: its size scaled, and the gap after it taken back. */
  private place(): void {
    const along = this.args.direction === 'column' ? 'height' : 'width';
    const margin = this.args.direction === 'column' ? 'marginBottom' : 'marginEnd';
    // Not below 0: a spring that overshoots must not make the slot negative.
    const open = Math.max(0, this.open);
    this.host.set(along, this.size * open);
    this.host.set(margin, -this.args.gap * (1 - open));
    // What is in the slot is cut off at its edge as it closes, rather
    // than spilling over the row that comes up.
    this.host.set('overflow', 'hidden');
  }

  private clear(): void {
    this.host.clear(this.args.direction === 'column' ? 'height' : 'width');
    this.host.clear(this.args.direction === 'column' ? 'marginBottom' : 'marginEnd');
    this.host.clear('overflow');
  }
}

/**
 * How long an exit takes, its delay included: a tween's length, or the
 * time the slowest of its channels takes to come to rest on a spring.
 */
function exitLengthMs(motion: UiMotion, exit: MotionStateInput | undefined, timing: MotionTiming | undefined): number {
  const delay = delayIn(motion, timing?.delay);
  if (exit === undefined) {
    return delay;
  }
  if (timing?.spring === undefined) {
    return delay + durationIn(motion, timing?.duration);
  }
  const to = resolveMotionState(exit);
  const spec = springIn(motion, timing.spring);
  let longest = 0;
  for (const channel of Object.keys(MOTION_REST) as (keyof typeof MOTION_REST)[]) {
    const from = MOTION_REST[channel];
    if (to[channel] === from) {
      continue;
    }
    let value = from;
    const cell: AnimatedCell<number> = {
      get value(): number {
        return value;
      },
      set value(next: number) {
        value = next;
      }
    };
    // Worked through once, as the motion's own spring will be: 0.002 is its rest.
    longest = Math.max(longest, new UiSpring(cell, to[channel], { spring: spec, restDelta: 0.002 }).totalMs);
  }
  return delay + longest;
}

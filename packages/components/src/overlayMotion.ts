import { BehaviorSubject } from 'rxjs';

import { AnimationService, type ComponentContext } from 'gesso-framework';
import {
  UiEnvironmentKeys,
  motion,
  scaleFrom,
  slideFrom,
  type MotionState,
  type MotionStateInput,
  type MotionTiming,
  type UiModifier
} from 'gesso-core';

/**
 * How long an exit may take before its panel goes anyway, in the
 * clock's time: a fallback for an exit that never reports settling.
 */
const EXIT_FALLBACK_MS = 1000;

/** What `overlayMotion` asks for: where a panel comes from and goes to, and how fast. */
export interface OverlayMotionOptions {
  /** Read each time the panel opens. `null` opens it where it rests, at once. */
  readonly enter: () => MotionStateInput | null;
  /** Read each time the panel closes. `null` closes it at once. */
  readonly exit: () => MotionStateInput | null;
  /** Defaults to `fast` with the standard curve. */
  readonly timing?: MotionTiming;
  /**
   * The exit's own timing, when it is not the entrance's: a dialog comes
   * in slowly and goes quickly. The exit is then a layer of its own over
   * the entrance's, so each keeps its curve and the page can still play
   * both (\`describeMotion\`).
   */
  readonly exitTiming?: MotionTiming;
  /** Read each time the panel opens: how long it stays before it leaves by itself, or `null` when it stays. */
  readonly leavesAfter?: () => number | null;
}

/**
 * The enter and exit of a panel in the overlay layer.
 *
 * The overlay layer drops an entry the moment it is hidden, so a panel
 * that should leave has to be kept until its exit has played: the
 * component asks `leave(done)` instead of hiding, and hides in `done`.
 * The motion runs on the clock where the panel is drawn, so a design
 * tool's board shows it open at rest and its player slows and scrubs it;
 * the fallback that ends a stuck exit runs on the same clock.
 */
export interface OverlayMotion {
  /** For the panel's root, built fresh for each opening: it enters from `enter`. One, or two with an `exitTiming`. */
  modifiers(): readonly UiModifier[];
  /** Plays the exit, then calls `done`; at once when there is no exit. */
  leave(done: () => void): void;
  /** Whether it is on its way out. */
  readonly leaving: boolean;
  /** Asked open again while leaving: it turns round where it stands. */
  turnBack(): void;
  /** The panel went by some other way (the layer closed it): forgets the exit. */
  reset(): void;
}

export function overlayMotion(ctx: ComponentContext, options: OverlayMotionOptions): OverlayMotion {
  const animations = ctx.inject(AnimationService);
  const clock = ctx.environment(UiEnvironmentKeys.clock);
  const timing: MotionTiming = options.timing ?? { duration: 'fast' };
  /** The exit being played, or null while it rests or enters. */
  const going = new BehaviorSubject<MotionStateInput | null>(null);
  let done: (() => void) | null = null;
  let fallback: (() => void) | null = null;

  const finish = (): void => {
    const then = done;
    fallback?.();
    fallback = null;
    done = null;
    if (then !== null) {
      then();
    }
  };
  const reset = (): void => {
    fallback?.();
    fallback = null;
    done = null;
    if (going.value !== null) going.next(null);
  };
  ctx.onUnmount(reset);

  return {
    modifiers: () => {
      reset();
      const leavesAfter = options.leavesAfter?.() ?? null;
      const initial = options.enter() ?? undefined;
      const entrance = options.exitTiming === undefined ? [] : [motion({ ...timing, initial })];
      const exitTiming = options.exitTiming ?? timing;
      const leaving = motion({
        ...exitTiming,
        ...(options.exitTiming === undefined ? { initial } : {}),
        state: going,
        // For the report: a board shows the panel open, so its exit and
        // its wait are only seen here.
        exit: options.exit() ?? undefined,
        ...(leavesAfter === null ? {} : { leavesAfter }),
        // Told on every arrival, the entrance's at rest included: only
        // the arrival at the exit ends the panel.
        onSettled: () => {
          if (done !== null && going.value !== null) finish();
        }
      });
      return [...entrance, leaving];
    },
    leave: then => {
      const exit = options.exit();
      if (exit === null) {
        reset();
        then();
        return;
      }
      done = then;
      fallback?.();
      fallback = animations.after(EXIT_FALLBACK_MS, finish, { clock, fallback: true });
      going.next(exit);
    },
    get leaving(): boolean {
      return done !== null;
    },
    turnBack: reset,
    reset
  };
}

/** Which edge a panel placed on `side` of its anchor comes in from: the anchor's. */
export function towardsAnchor(side: 'top' | 'bottom' | 'left' | 'right'): 'top' | 'bottom' | 'left' | 'right' {
  switch (side) {
    case 'top':
      return 'bottom';
    case 'bottom':
      return 'top';
    case 'left':
      return 'right';
    case 'right':
      return 'left';
  }
}

/**
 * Faded all but out. Not quite 0: the focus manager treats a node at
 * opacity 0 as inert, as it treats a hidden one, and a panel has to
 * take focus on the frame it opens, while it is still fading in.
 */
export const panelFade: MotionState = { opacity: 0.001 };

/** A panel by its anchor: fades and grows a little out of the anchor's side. */
export function anchoredMotion(side: 'top' | 'bottom' | 'left' | 'right'): readonly MotionState[] {
  return [panelFade, scaleFrom(0.96), slideFrom(towardsAnchor(side), 4)];
}

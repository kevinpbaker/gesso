import {
  MOTION_CHANNELS,
  type AnimateLayoutOptions,
  type MotionArgs,
  type MotionChannel,
  type MotionKeyframe,
  type MotionStateInput,
  type MotionTiming,
  type SharedElementArgs,
  type SwipeToDismissOptions,
  type UiSpringSpec
} from 'gesso-core';
import {
  MOTION_REST,
  easingCss,
  isMotionKeyframes,
  isMotionStagger,
  keyframeChannels,
  motionKeyframesPlaying,
  resolveMotionState
} from 'gesso-core/internal';

/** A motion state's channels that differ from rest, as plain numbers: `{ opacity: 0, y: 12 }`. */
export type UiMotionChannels = Partial<Record<MotionChannel, number>>;

/**
 * How one of a node's motion modifiers moves it, as plain data: what a
 * design tool's handoff writes as a keyframe or a note, and what its
 * checker reads for timings written in milliseconds.
 *
 * Only what the modifier was given. A `state` bound to an Observable is
 * reported as `'bound'`, because the state it is in now is the screen's
 * business, not the modifier's.
 */
export interface UiMotionReport {
  readonly kind: 'motion' | 'animateLayout' | 'sharedElement' | 'swipeToDismiss';
  /** `motion`: where it starts on the frame it appears, when it enters. */
  readonly initial?: UiMotionChannels;
  /** `motion`: where it is told to be, when that is not rest; `'bound'` when it follows a stream. */
  readonly state?: UiMotionChannels | 'bound';
  /**
   * `motion` whose state is several stops (`keyframes`): each stop's
   * place in the duration, the channels it names, and its curve to the
   * next as written. A channel with no stop at 0 starts where it is;
   * one with no stop at 1 ends at rest.
   */
  readonly keyframes?: readonly UiMotionKeyframeReport[];
  /** `keyframes` that start again for as long as they are the state. */
  readonly repeat?: boolean;
  /**
   * `motion` on what `Presence` shows, or on an overlay panel: where it
   * goes when it leaves, Presence's or the panel's `exit`. Its `state`
   * is rest until then.
   */
  readonly exit?: UiMotionChannels;
  /** `motion` on what leaves by itself (a toast): how long after it appears, in milliseconds. */
  readonly leavesAfter?: number;
  /** A name from the motion vocabulary, or milliseconds as written. */
  readonly duration?: string | number;
  /** A name from the vocabulary, a CSS curve, or `'custom'` for a function CSS cannot name. */
  readonly easing?: string;
  /** A named spring, or one given outright. */
  readonly spring?: string | UiSpringSpec;
  /** A name from the motion vocabulary, or milliseconds, as written; with `stagger`, the item's turn. */
  readonly delay?: string | number;
  /**
   * The item's turn in a list that enters one after another (`stagger`):
   * its index, the time between items, and how long the first waits, as
   * written. Its delay is `start + min(index, limit) × each`.
   */
  readonly stagger?: {
    readonly index: number;
    readonly each: string | number;
    readonly start?: string | number;
    readonly limit?: number;
  };
  readonly reducedMotion?: string;
  /** `sharedElement`: the name it is matched by across screens. */
  readonly name?: string;
  /** `sharedElement`: how it travels, `transform` or `geometry`. */
  readonly morph?: string;
  /** `animateLayout`: the smallest move, in pixels, it animates. */
  readonly threshold?: number;
  /** `swipeToDismiss`: the edge a swipe sends it off by. */
  readonly direction?: 'left' | 'right' | 'up' | 'down';
  /** `swipeToDismiss`: how far, in pixels, a release must carry it to dismiss; half its size when not given. */
  readonly distance?: number;
  /** `swipeToDismiss`: how fast, in pixels a second, a flick must be to dismiss; 500 when not given. */
  readonly velocity?: number;
  /** `swipeToDismiss`: whether it fades as it goes. */
  readonly fade?: boolean;
}

/** One stop of a `keyframes` state, as written: `{ at: 0.4, scaleX: 1.1, scaleY: 1.1, easing: 'decelerate' }`. */
export interface UiMotionKeyframeReport extends UiMotionChannels {
  readonly at: number;
  /** A name from the vocabulary, a CSS curve, or `'custom'`. */
  readonly easing?: string;
}

/** The motion reports of a node's modifiers, in the order the element lists them; undefined with none. */
export function motionReports(
  modifiers: readonly { readonly kind: { readonly name: string }; readonly args: unknown }[]
): readonly UiMotionReport[] | undefined {
  const reports: UiMotionReport[] = [];
  for (const modifier of modifiers) {
    const name = modifier.kind.name;
    if (name === 'motion') {
      const args = (modifier.args ?? {}) as MotionArgs;
      const initial = args.initial === undefined ? undefined : channelsOf(args.initial);
      // A bound state's keyframes are what the stream last gave it.
      const frames = isMotionKeyframes(args.state)
        ? args.state
        : isObservable(args.state)
          ? motionKeyframesPlaying(args)
          : undefined;
      const exit = args.exit === undefined ? undefined : channelsOf(args.exit);
      const state =
        args.state === undefined || args.state === null || isMotionKeyframes(args.state)
          ? undefined
          : isObservable(args.state)
            ? ('bound' as const)
            : channelsOf(args.state as MotionStateInput);
      reports.push({
        kind: 'motion',
        ...(initial === undefined || Object.keys(initial).length === 0 ? {} : { initial }),
        ...(state === undefined || (state !== 'bound' && Object.keys(state).length === 0) ? {} : { state }),
        ...(frames === undefined
          ? {}
          : { keyframes: frames.keyframes.map(stopOf), ...(frames.repeat === true ? { repeat: true } : {}) }),
        ...(exit === undefined || Object.keys(exit).length === 0 ? {} : { exit }),
        ...(args.leavesAfter === undefined ? {} : { leavesAfter: args.leavesAfter }),
        ...timingOf(args)
      });
    } else if (name === 'animateLayout') {
      const args = (modifier.args ?? {}) as AnimateLayoutOptions;
      reports.push({
        kind: 'animateLayout',
        ...timingOf(args as MotionTiming),
        ...(args.threshold === undefined ? {} : { threshold: args.threshold })
      });
    } else if (name === 'swipeToDismiss') {
      const args = modifier.args as SwipeToDismissOptions;
      reports.push({
        kind: 'swipeToDismiss',
        direction: args.direction,
        ...(args.distance === undefined ? {} : { distance: args.distance }),
        ...(args.velocity === undefined ? {} : { velocity: args.velocity }),
        ...(args.fade === true ? { fade: true } : {}),
        ...timingOf({ duration: args.duration, easing: args.easing, spring: args.spring })
      });
    } else if (name === 'sharedElement') {
      const args = modifier.args as SharedElementArgs;
      reports.push({
        kind: 'sharedElement',
        name: args.name,
        ...(args.morph === undefined ? {} : { morph: args.morph }),
        ...timingOf(args)
      });
    }
  }
  return reports.length === 0 ? undefined : reports;
}

/**
 * The reports of a layer `Presence` shows, with Presence's `exit` on its
 * motion: the motion itself holds it only once the layer is leaving.
 */
export function withPresenceExit(reports: readonly UiMotionReport[], exit: unknown): readonly UiMotionReport[] {
  if (exit === undefined || exit === null || isObservable(exit)) {
    return reports;
  }
  const channels = channelsOf(exit as MotionStateInput);
  return reports.map(report => (report.kind === 'motion' ? { ...report, exit: channels } : report));
}

function stopOf(stop: MotionKeyframe): UiMotionKeyframeReport {
  const easing = easingName(stop.easing);
  return { at: stop.at, ...keyframeChannels(stop), ...(easing === undefined ? {} : { easing }) };
}

function easingName(easing: MotionTiming['easing']): string | undefined {
  return easing === undefined ? undefined : typeof easing === 'string' ? easing : (easingCss(easing) ?? 'custom');
}

function timingOf(timing: MotionTiming): Omit<UiMotionReport, 'kind'> {
  const easing = easingName(timing.easing);
  return {
    ...(timing.duration === undefined ? {} : { duration: timing.duration }),
    ...(easing === undefined ? {} : { easing }),
    ...(timing.spring === undefined ? {} : { spring: timing.spring }),
    ...(timing.delay === undefined
      ? {}
      : isMotionStagger(timing.delay)
        ? { stagger: { ...timing.delay } }
        : { delay: timing.delay }),
    ...(timing.reducedMotion === undefined ? {} : { reducedMotion: timing.reducedMotion })
  };
}

function channelsOf(state: MotionStateInput): UiMotionChannels {
  const resolved = resolveMotionState(state);
  const channels: UiMotionChannels = {};
  for (const channel of MOTION_CHANNELS) {
    if (resolved[channel] !== MOTION_REST[channel]) {
      channels[channel] = resolved[channel];
    }
  }
  return channels;
}

function isObservable(value: unknown): boolean {
  return (
    typeof value === 'object' && value !== null && typeof (value as { subscribe?: unknown }).subscribe === 'function'
  );
}

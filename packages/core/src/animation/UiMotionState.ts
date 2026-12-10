import type { UiEasing } from './UiEasing';
import type { UiReducedMotionPolicy } from './UiAnimation';
import {
  durationIn,
  type UiDurationToken,
  type UiEasingToken,
  type UiMotion,
  type UiSpringSpec,
  type UiSpringToken
} from '../environment/UiMotion';

/**
 * Where an element is, visually, relative to where the layout put it.
 *
 * Six numbers and nothing else, chosen because they are exactly the
 * ones that cost no layout: opacity, a translation, a scale per axis
 * and a rotation all resolve inside `PaintState`, so an element moving
 * through them marks Paint and the layout engine never runs. Anything
 * that would move the box — a width, a margin, a gap — is deliberately
 * not here; it belongs to the layout, and animating it is what the
 * declarative `transition` prop is for.
 *
 * Every field is an *offset from rest*. Omitting one means "leave it
 * where it belongs", which is what lets `{ opacity: 0 }` be a complete
 * description of a fade without also asserting a scale of 1.
 */
export interface MotionState {
  readonly opacity?: number;
  /** Logical pixels right of where the layout put it. */
  readonly x?: number;
  /** Logical pixels below where the layout put it. */
  readonly y?: number;
  /** Both axes at once; `scaleX`/`scaleY` override it per axis. */
  readonly scale?: number;
  readonly scaleX?: number;
  readonly scaleY?: number;
  /** Radians, about the node's centre. */
  readonly rotate?: number;
  /**
   * A turn about the vertical axis through the node's centre, in
   * radians: CSS's `rotateY`. Seen straight on unless `perspective` is given.
   */
  readonly rotateY?: number;
  /** How far the eye is, in logical pixels, for `rotateY`: CSS's `perspective(224px)`. */
  readonly perspective?: number;
}

/**
 * One state, or several to be laid over each other left to right.
 *
 * `[fade, slideUp(16)]` is the idiom, and it reads as what it does.
 * An array rather than a `fade.and(...)` builder because a state is
 * data — a component may compute one, store one, or receive one as a
 * prop — and a plain object stays comparable, serialisable and
 * inspectable in a way a builder object does not.
 */
export type MotionStateInput = MotionState | readonly MotionState[];

/** The channels a motion state drives, all resolved. */
export interface ResolvedMotionState {
  readonly opacity: number;
  readonly x: number;
  readonly y: number;
  readonly scaleX: number;
  readonly scaleY: number;
  readonly rotate: number;
  readonly rotateY: number;
  /** 0 for none. */
  readonly perspective: number;
}

/** Where an element sits when nothing is animating it. */
export const MOTION_REST: ResolvedMotionState = {
  opacity: 1,
  x: 0,
  y: 0,
  scaleX: 1,
  scaleY: 1,
  rotate: 0,
  rotateY: 0,
  perspective: 0
};

/** The channel names, for anything that has to walk them. */
export const MOTION_CHANNELS = ['opacity', 'x', 'y', 'scaleX', 'scaleY', 'rotate', 'rotateY', 'perspective'] as const;

export type MotionChannel = (typeof MOTION_CHANNELS)[number];

/**
 * Flattens a state (or a stack of them) onto rest.
 *
 * `scale` is expanded here rather than carried through, so everything
 * downstream deals in two independent axes and a shared-element morph
 * — which genuinely needs different numbers per axis — is not a
 * special case.
 */
export function resolveMotionState(input: MotionStateInput | null | undefined): ResolvedMotionState {
  if (input === null || input === undefined) {
    return MOTION_REST;
  }
  const states = Array.isArray(input) ? (input as readonly MotionState[]) : [input as MotionState];
  let opacity = MOTION_REST.opacity;
  let x = MOTION_REST.x;
  let y = MOTION_REST.y;
  let scaleX = MOTION_REST.scaleX;
  let scaleY = MOTION_REST.scaleY;
  let rotate = MOTION_REST.rotate;
  let rotateY = MOTION_REST.rotateY;
  let perspective = MOTION_REST.perspective;
  for (const state of states) {
    if (state === null || state === undefined) {
      continue;
    }
    opacity = state.opacity ?? opacity;
    x = state.x ?? x;
    y = state.y ?? y;
    // Per-axis wins over the shorthand, whichever order they appear in
    // the same object, because they are read in that order here.
    const uniform = state.scale;
    if (uniform !== undefined) {
      scaleX = uniform;
      scaleY = uniform;
    }
    scaleX = state.scaleX ?? scaleX;
    scaleY = state.scaleY ?? scaleY;
    rotate = state.rotate ?? rotate;
    rotateY = state.rotateY ?? rotateY;
    perspective = state.perspective ?? perspective;
  }
  return { opacity, x, y, scaleX, scaleY, rotate, rotateY, perspective };
}

/** Whether a resolved state is rest, to a pixel nobody can see. */
export function isMotionRest(state: ResolvedMotionState): boolean {
  return (
    Math.abs(state.opacity - 1) < 1e-4 &&
    Math.abs(state.x) < 0.01 &&
    Math.abs(state.y) < 0.01 &&
    Math.abs(state.scaleX - 1) < 1e-4 &&
    Math.abs(state.scaleY - 1) < 1e-4 &&
    Math.abs(state.rotate) < 1e-5 &&
    Math.abs(state.rotateY ?? 0) < 1e-5
  );
}

// ---------------------------------------------------------------------------
// How a state is reached
// ---------------------------------------------------------------------------

/**
 * How long a motion takes and what shape it has.
 *
 * A tween or a spring, never both: naming a `spring` and a `duration`
 * together is a contradiction, since a spring's whole point is that it
 * has no duration. The spring wins if both are given, and that is the
 * only reason this is not two types.
 */
export interface MotionTiming {
  /** Milliseconds, or a name from the motion vocabulary. Defaults to `normal`. */
  readonly duration?: number | UiDurationToken;
  /** A curve, or a name from the vocabulary. Defaults to `standard`. */
  readonly easing?: UiEasing | UiEasingToken;
  /** Use a spring instead of a tween. Named, or given outright. */
  readonly spring?: UiSpringToken | UiSpringSpec;
  /**
   * Wait this long before starting; see `UiAnimationOptions.delay`.
   * Milliseconds, a name from the vocabulary, or an item's turn in a
   * list (`stagger`).
   */
  readonly delay?: MotionDelay;
  /** What a reduced-motion preference does to it. Defaults to `snap`. */
  readonly reducedMotion?: UiReducedMotionPolicy;
}

/** How long a motion waits: milliseconds, a name from the vocabulary, or an item's turn (`stagger`). */
export type MotionDelay = number | UiDurationToken | MotionStagger;

/**
 * One item's turn in a list that enters one after another, as a delay.
 *
 * Data rather than a number, for the reason a duration is a name: the
 * gap between items is the design's `fast`, resolved where the item is
 * drawn, so a design that slows its `fast` slows its lists with it. And
 * a design tool reading the element can say "the third, `fast` after
 * the second" rather than "240".
 */
export interface MotionStagger {
  /** Which item this is: 0 for the first. */
  readonly index: number;
  /** The time between one item and the next: a name from the vocabulary, or milliseconds. */
  readonly each: number | UiDurationToken;
  /** How long the first waits, as `delay` would be. None by default. */
  readonly start?: number | UiDurationToken;
  /**
   * How many items wait their turn. The ones past it start with the
   * last that did, so a long list is not a long wait at its end.
   */
  readonly limit?: number;
}

/**
 * A delay for the `index`th item of a list that enters one after
 * another:
 *
 *   rows.map((row, i) => Row({ key: row.id, modifiers: [motion({ initial: fade, delay: stagger(i, { each: 'fast' }) })] }))
 *
 * `each` is a name from the motion vocabulary, as a duration is. The
 * delay is `start + index × each`, with `index` no more than `limit`.
 */
export function stagger(
  index: number,
  options: {
    readonly each: number | UiDurationToken;
    readonly start?: number | UiDurationToken;
    readonly limit?: number;
  }
): MotionStagger {
  return {
    index: Math.max(0, Math.floor(index)),
    each: options.each,
    ...(options.start === undefined ? {} : { start: options.start }),
    ...(options.limit === undefined ? {} : { limit: options.limit })
  };
}

/** Whether a delay is an item's turn (`stagger`) rather than a time. */
export function isMotionStagger(delay: MotionDelay | undefined): delay is MotionStagger {
  return typeof delay === 'object' && delay !== null;
}

/** A delay in milliseconds, its names resolved in `motion`. */
export function delayIn(motion: UiMotion, delay: MotionDelay | undefined): number {
  if (delay === undefined) {
    return 0;
  }
  if (!isMotionStagger(delay)) {
    return typeof delay === 'number' ? delay : durationIn(motion, delay);
  }
  const start = delay.start === undefined ? 0 : durationIn(motion, delay.start);
  const turn = delay.limit === undefined ? delay.index : Math.min(delay.index, Math.max(0, delay.limit));
  return start + turn * durationIn(motion, delay.each);
}

// ---------------------------------------------------------------------------
// Several stops
// ---------------------------------------------------------------------------

/**
 * One stop of a motion through several: a state, and where in the
 * duration it is reached, `at` 0 to 1. `easing` is the curve from this
 * stop to the next, as a CSS keyframe's own timing function is.
 */
export interface MotionKeyframe extends MotionState {
  readonly at: number;
  readonly easing?: UiEasing | UiEasingToken;
}

/** A motion through several states over one duration; see `keyframes`. */
export interface MotionKeyframes {
  readonly keyframes: readonly MotionKeyframe[];
  /** Start again from the first stop for as long as it is the state. */
  readonly repeat?: boolean;
}

/**
 * A motion through several states over one duration, for `motion`'s
 * `state`: a press that overshoots and settles, a notice that nudges,
 * a badge that pulses.
 *
 *   motion({ state: keyframes([{ at: 0, scale: 1 }, { at: 0.4, scale: 1.15 }, { at: 1, scale: 1 }]), duration: 'slow' })
 *
 * Each stop names the channels it sets. A channel a stop leaves out is
 * carried from the stops either side that do name it; one with no stop
 * at 0 starts where it is, and one with no stop at 1 ends at rest. It
 * runs on the clock where it is drawn, as every motion does, so a
 * design tool's slowed and scrubbed play shows it stop by stop, and its
 * board draws where it ends. `repeat` loops it while it is the state.
 */
export function keyframes(
  stops: readonly MotionKeyframe[],
  options: { readonly repeat?: boolean } = {}
): MotionKeyframes {
  return { keyframes: stops, ...(options.repeat === true ? { repeat: true } : {}) };
}

/** Whether a state is a motion through several stops (`keyframes`). */
export function isMotionKeyframes(state: unknown): state is MotionKeyframes {
  return (
    typeof state === 'object' &&
    state !== null &&
    !Array.isArray(state) &&
    Array.isArray((state as { keyframes?: unknown }).keyframes)
  );
}

/** One channel's stops, the curve from each to the next as written. */
export interface MotionKeyframeTrackStop {
  readonly at: number;
  readonly value: number;
  readonly easing?: UiEasing | UiEasingToken;
}

/** The channels a stop names, `scale` taken as both axes. */
export function keyframeChannels(stop: MotionState): Partial<Record<MotionChannel, number>> {
  const named: Partial<Record<MotionChannel, number>> = {};
  if (stop.opacity !== undefined) named.opacity = stop.opacity;
  if (stop.x !== undefined) named.x = stop.x;
  if (stop.y !== undefined) named.y = stop.y;
  if (stop.scale !== undefined) {
    named.scaleX = stop.scale;
    named.scaleY = stop.scale;
  }
  if (stop.scaleX !== undefined) named.scaleX = stop.scaleX;
  if (stop.scaleY !== undefined) named.scaleY = stop.scaleY;
  if (stop.rotate !== undefined) named.rotate = stop.rotate;
  if (stop.rotateY !== undefined) named.rotateY = stop.rotateY;
  if (stop.perspective !== undefined) named.perspective = stop.perspective;
  return named;
}

/**
 * Each channel's stops, from `from` (where the element is) at 0 to rest
 * at 1 where no stop names them, sorted by `at`.
 */
export function keyframeTracks(
  frames: MotionKeyframes,
  from: ResolvedMotionState
): Record<MotionChannel, readonly MotionKeyframeTrackStop[]> {
  const sorted = [...frames.keyframes]
    .map(stop => ({ ...stop, at: Math.min(1, Math.max(0, stop.at)) }))
    .sort((a, b) => a.at - b.at);
  const tracks = {} as Record<MotionChannel, readonly MotionKeyframeTrackStop[]>;
  for (const channel of MOTION_CHANNELS) {
    const track: MotionKeyframeTrackStop[] = [];
    for (const stop of sorted) {
      const value = keyframeChannels(stop)[channel];
      if (value !== undefined) {
        track.push({ at: stop.at, value, ...(stop.easing === undefined ? {} : { easing: stop.easing }) });
      }
    }
    if (track[0]?.at !== 0) {
      track.unshift({ at: 0, value: from[channel] });
    }
    if (track[track.length - 1]!.at !== 1) {
      track.push({ at: 1, value: MOTION_REST[channel] });
    }
    tracks[channel] = track;
  }
  return tracks;
}

/** Where a motion through several stops ends: each channel's last stop. */
export function keyframesEnd(frames: MotionKeyframes): ResolvedMotionState {
  const tracks = keyframeTracks(frames, MOTION_REST);
  const end = { ...MOTION_REST } as Record<MotionChannel, number>;
  for (const channel of MOTION_CHANNELS) {
    end[channel] = tracks[channel][tracks[channel].length - 1]!.value;
  }
  return end;
}

// ---------------------------------------------------------------------------
// The presets
// ---------------------------------------------------------------------------

/**
 * Invisible. The state almost every enter and exit contains, and on
 * its own the most common animation there is.
 */
export const fade: MotionState = { opacity: 0 };

/** Comes up from `distance` pixels below. */
export function slideUp(distance = 16): MotionState {
  return { y: distance };
}

/** Comes down from `distance` pixels above. */
export function slideDown(distance = 16): MotionState {
  return { y: -distance };
}

/**
 * Comes in from one edge.
 *
 * The edge names where it starts, which is the way a person describes
 * it — "it slides in from the left" — rather than which way it moves.
 */
export function slideFrom(edge: 'left' | 'right' | 'top' | 'bottom', distance = 24): MotionState {
  switch (edge) {
    case 'left':
      return { x: -distance };
    case 'right':
      return { x: distance };
    case 'top':
      return { y: -distance };
    case 'bottom':
      return { y: distance };
  }
}

/** Grows (or shrinks) into place from `scale`. */
export function scaleFrom(scale = 0.92): MotionState {
  return { scale };
}

/** Turned by `radians`. */
export function rotateFrom(radians: number): MotionState {
  return { rotate: radians };
}

/**
 * Small and invisible: what a dialog, a menu or a toast appears from.
 *
 * A named preset rather than `[fade, scaleFrom(0.9)]` written out
 * everywhere, for the reason the durations are named: a library whose
 * overlays each pick their own 0.9 or 0.94 has no feel.
 */
export function pop(scale = 0.9): MotionState {
  return { scale, opacity: 0 };
}

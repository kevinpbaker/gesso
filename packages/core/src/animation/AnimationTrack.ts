import { cubicBezier, easings, type UiEasing } from './UiEasing';
import type { UiClock } from './UiClock';

/**
 * A running animation of one number, as plain data: what the page needs
 * to play it on its own frame while the worker is busy.
 *
 * Only an animation whose every part has a data form has one: a tween or
 * keyframes on a curve with a CSS name (`cubicBezier`, `linear`), or a
 * spring. One on a curve that is only a function (`steps`, a custom
 * easing) has none, and stays the worker's to play. See
 * `UiAnimation.describe`.
 *
 * `startedAt` is on the clock the animation was advanced on, as the
 * driver gave it; whoever sends a track across a thread puts it on that
 * thread's clock first.
 */
export type AnimationTrack = TweenTrack | KeyframesTrack | SpringTrack;

interface TrackTiming {
  /** When its first frame reached it. */
  readonly startedAt: number;
  /** Milliseconds it waits from then before it moves. */
  readonly delay: number;
  /**
   * How fast its own clock runs against the one \`startedAt\` is on: a
   * design tool's player slowed to a quarter is 0.25. Absent, 1. Its
   * delay and duration are on its own clock.
   */
  readonly rate?: number;
}

export interface TweenTrack extends TrackTiming {
  readonly kind: 'tween';
  readonly from: number;
  readonly to: number;
  readonly duration: number;
  /** A CSS easing: `linear` or `cubic-bezier(…)`. */
  readonly easing: string;
  readonly repeat: boolean;
}

export interface KeyframesTrack extends TrackTiming {
  readonly kind: 'keyframes';
  readonly stops: readonly { readonly at: number; readonly value: number; readonly easing?: string }[];
  readonly duration: number;
  readonly easing: string;
  readonly repeat: boolean;
}

export interface SpringTrack extends TrackTiming {
  readonly kind: 'spring';
  readonly from: number;
  readonly to: number;
  readonly velocity: number;
  readonly stiffness: number;
  readonly damping: number;
  readonly mass: number;
  readonly restDelta: number;
}

/** A spring's sub-step, as `UiSpring` takes it, so the page lands where the worker would. */
const SPRING_STEP_MS = 1000 / 240;
/** How long a spring is followed before it counts as settled whatever it is doing. */
const SPRING_SETTLE_LIMIT_MS = 10_000;

const curves = new Map<string, UiEasing | null>();

/** The curve a CSS easing names, as `easingCss` names one; null for one it cannot read. */
export function easingFromCss(css: string): UiEasing | null {
  let curve = curves.get(css);
  if (curve === undefined) {
    curve = readCurve(css);
    curves.set(css, curve);
  }
  return curve;
}

function readCurve(css: string): UiEasing | null {
  if (css === 'linear') {
    return easings.linear;
  }
  const match = /^cubic-bezier\(\s*([-\d.e]+)\s*,\s*([-\d.e]+)\s*,\s*([-\d.e]+)\s*,\s*([-\d.e]+)\s*\)$/.exec(css);
  if (match === null) {
    return null;
  }
  const [x1, y1, x2, y2] = match.slice(1).map(Number) as [number, number, number, number];
  return [x1, y1, x2, y2].every(Number.isFinite) ? cubicBezier(x1, y1, x2, y2) : null;
}

/** Where a track stands at `now`, and whether it has arrived. A track with a curve it cannot read stands at its end. */
export function trackValueAt(track: AnimationTrack, now: number): { readonly value: number; readonly done: boolean } {
  const elapsed = (now - track.startedAt) * (track.rate ?? 1) - track.delay;
  switch (track.kind) {
    case 'tween':
      return tweenAt(track, elapsed);
    case 'keyframes':
      return keyframesAt(track, elapsed);
    case 'spring':
      return springAt(track, elapsed);
  }
}

function tweenAt(track: TweenTrack, elapsed: number): { value: number; done: boolean } {
  const curve = easingFromCss(track.easing);
  if (elapsed < 0) {
    return { value: track.from, done: false };
  }
  if (track.duration <= 0 || curve === null) {
    return { value: track.to, done: !track.repeat };
  }
  const progress = track.repeat ? (elapsed % track.duration) / track.duration : Math.min(1, elapsed / track.duration);
  if (!track.repeat && progress >= 1) {
    return { value: track.to, done: true };
  }
  return { value: track.from + (track.to - track.from) * curve(progress), done: false };
}

function keyframesAt(track: KeyframesTrack, elapsed: number): { value: number; done: boolean } {
  const stops = track.stops;
  const last = stops[stops.length - 1]!.value;
  if (elapsed < 0) {
    return { value: stops[0]!.value, done: false };
  }
  if (track.duration <= 0) {
    return { value: last, done: !track.repeat };
  }
  const progress = track.repeat ? (elapsed % track.duration) / track.duration : Math.min(1, elapsed / track.duration);
  const whole = easingFromCss(track.easing);
  if (whole === null) {
    return { value: last, done: !track.repeat };
  }
  let value = last;
  if (progress <= stops[0]!.at) {
    value = stops[0]!.value;
  } else {
    for (let i = 1; i < stops.length; i++) {
      const to = stops[i]!;
      if (progress <= to.at) {
        const from = stops[i - 1]!;
        const span = to.at - from.at;
        const local = span <= 0 ? 1 : (progress - from.at) / span;
        const curve = from.easing === undefined ? whole : (easingFromCss(from.easing) ?? whole);
        value = from.value + (to.value - from.value) * curve(local);
        break;
      }
    }
  }
  return { value, done: !track.repeat && progress >= 1 };
}

/**
 * A spring followed from its start in `UiSpring`'s whole sub-steps, the
 * output eased between the last two as `UiSpring` eases it, so the page
 * and the worker agree to the sub-step. Unlike the worker's, it is not
 * held back after a stall: the page shows where the spring is now.
 * Followed on from the last call while time goes forward.
 */
function springAt(track: SpringTrack, elapsed: number): { value: number; done: boolean } {
  if (elapsed <= 0) {
    return { value: track.from, done: false };
  }
  let state = springs.get(track);
  if (state === undefined || elapsed < state.at) {
    state = { at: 0, position: track.from, previous: track.from, velocity: track.velocity };
    springs.set(track, state);
  }
  const seconds = SPRING_STEP_MS / 1000;
  const until = Math.min(elapsed, SPRING_SETTLE_LIMIT_MS);
  while (state.at + SPRING_STEP_MS <= until) {
    state.previous = state.position;
    const acceleration = (-track.stiffness * (state.position - track.to) - track.damping * state.velocity) / track.mass;
    state.velocity += acceleration * seconds;
    state.position += state.velocity * seconds;
    state.at += SPRING_STEP_MS;
  }
  if (
    until >= SPRING_SETTLE_LIMIT_MS ||
    (Math.abs(state.position - track.to) < track.restDelta && Math.abs(state.velocity) < track.restDelta * 10)
  ) {
    return { value: track.to, done: true };
  }
  const alpha = (until - state.at) / SPRING_STEP_MS;
  return { value: state.previous + (state.position - state.previous) * alpha, done: false };
}

const springs = new WeakMap<SpringTrack, { at: number; position: number; previous: number; velocity: number }>();

/**
 * A track put on another clock: \`toWallClock\` takes a frame time there.
 * A track that ran on a clock of its own (\`UiClock\`, a player's) is put
 * there through that clock, and keeps its speed as \`rate\`; null when that
 * clock is paused, settled or holding, where it is not moving with time.
 */
export function trackOnWallClock(
  track: AnimationTrack,
  clock: UiClock | undefined,
  toWallClock: (time: number) => number
): AnimationTrack | null {
  if (clock === undefined) {
    return { ...track, startedAt: toWallClock(track.startedAt) };
  }
  if (clock.speed === 0 || clock.settled || clock.holding) {
    return null;
  }
  return {
    ...track,
    startedAt: toWallClock(clock.real(track.startedAt)),
    ...(clock.speed === 1 ? {} : { rate: clock.speed })
  };
}

import type { UiDurationToken, UiEasingToken, UiSpringSpec, UiSpringToken } from '../environment/UiMotion';
import type { UiEasing } from './UiEasing';
import type { UiReducedMotionPolicy } from './UiAnimation';

/**
 * How one property gets from its old value to its new one, when the
 * element declares a `transition`.
 */
export type UiTransitionSpec =
  | {
      readonly kind: 'tween';
      /** Milliseconds, or a name resolved against the motion where it is drawn. */
      readonly duration: number | UiDurationToken;
      readonly easing?: UiEasing | UiEasingToken;
      readonly stepMs?: number;
      readonly reducedMotion?: UiReducedMotionPolicy;
      /**
       * How long the change waits before it starts moving, in
       * milliseconds or by name, as CSS's `transition-delay`: the old
       * value holds until then.
       */
      readonly delay?: number | UiDurationToken;
    }
  | {
      readonly kind: 'spring';
      /** Given outright, or a name resolved against the motion where it is drawn. */
      readonly spring: UiSpringSpec | UiSpringToken;
      readonly restDelta?: number;
      readonly reducedMotion?: UiReducedMotionPolicy;
      /** How long the change waits before the spring lets go, as a tween's `delay`. */
      readonly delay?: number | UiDurationToken;
    };

/**
 * What an element may write for one property of a `transition`.
 *
 * A bare number is a duration in milliseconds, so the common case,
 * `transition: { opacity: 200, transform: 120 }`, reads the way a CSS
 * transition does. A spring is for a property that is one number, like
 * `opacity`: a transform only tweens (see `spring`).
 */
export type UiTransitionValue = number | UiDurationToken | UiTransitionSpec;

/** A tween of `duration` milliseconds along `easing`. */
export function tween(
  duration: number | UiDurationToken,
  options: { easing?: UiEasing | UiEasingToken; stepMs?: number; reducedMotion?: UiReducedMotionPolicy; delay?: number | UiDurationToken } = {}
): UiTransitionSpec {
  return { kind: 'tween', duration, ...options };
}

/**
 * A spring, named from the motion vocabulary or given outright.
 *
 * Springs apply to numbers only; see `UiSpring` for why springing a
 * colour or a whole transform is not a thing this offers.
 */
export function spring(
  spec: UiSpringToken | UiSpringSpec = 'snappy',
  options: { restDelta?: number; reducedMotion?: UiReducedMotionPolicy; delay?: number | UiDurationToken } = {}
): UiTransitionSpec {
  return {
    kind: 'spring',
    spring: spec,
    ...options
  };
}

export function normalizeTransition(value: UiTransitionValue): UiTransitionSpec {
  return typeof value === 'number' || typeof value === 'string' ? { kind: 'tween', duration: value } : value;
}

/**
 * Rejects a `transition` prop that is not a map of property names to
 * durations or specs, naming the node the way an unknown prop does.
 */
export function assertTransitionMap(
  nodeId: string,
  value: unknown,
  isKnownProperty: (name: string) => boolean
): ReadonlyMap<string, UiTransitionSpec> {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) {
    throw new Error(`The 'transition' prop on node '${nodeId}' must be an object, got ${describe(value)}.`);
  }
  const specs = new Map<string, UiTransitionSpec>();
  for (const [property, entry] of Object.entries(value as Record<string, unknown>)) {
    if (!isKnownProperty(property)) {
      throw new Error(
        `The 'transition' prop on node '${nodeId}' names '${property}', which is not a UI property. ` +
          `A transition names the properties it animates, so an unknown one is a typo the same way an unknown prop is.`
      );
    }
    if (typeof entry === 'number') {
      if (!Number.isFinite(entry) || entry < 0) {
        throw new Error(
          `The 'transition' for '${property}' on node '${nodeId}' must be a duration in ms, got ${entry}.`
        );
      }
      specs.set(property, { kind: 'tween', duration: entry });
      continue;
    }
    if (typeof entry === 'string' && entry !== '') {
      // A name from the motion vocabulary, resolved where it is drawn; one
      // it lacks is said there, once, and takes `normal`.
      specs.set(property, { kind: 'tween', duration: entry as UiDurationToken });
      continue;
    }
    if (
      typeof entry === 'object' &&
      entry !== null &&
      ((entry as UiTransitionSpec).kind === 'tween' || (entry as UiTransitionSpec).kind === 'spring')
    ) {
      specs.set(property, entry as UiTransitionSpec);
      continue;
    }
    throw new Error(
      `The 'transition' for '${property}' on node '${nodeId}' must be a duration in milliseconds or by name, or a spec ` +
        `built by tween() or spring(), got ${describe(entry)}.`
    );
  }
  return specs;
}

function describe(value: unknown): string {
  if (value === null) {
    return 'null';
  }
  return Array.isArray(value) ? 'an array' : `a ${typeof value}`;
}

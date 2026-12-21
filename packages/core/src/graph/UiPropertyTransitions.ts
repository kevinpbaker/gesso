import type { AnimatedCell, UiInterpolator, UiTransitionChoice, UiTransitionSpec, UiTweenOptions } from '../animation';
import {
  AnimationDriver,
  UiSpring,
  UiTween,
  clockOf,
  createTween,
  interpolateColor,
  motionOf,
  transitionFor
} from '../animation';
import { durationIn, easingIn, springIn } from '../environment/UiMotion';
import { colorValuesEqual, type UiColor } from '../properties/UiColor';
import { findPropertyDefinition } from '../properties/UiPropertyRegistry';
import { lookUpColorValue } from '../properties/UiThemeColor';
import type { DirtyFlags } from './DirtyFlags';
import type { UiGraph } from './UiGraph';
import type { NodeProperty, UiNode, UiNodeTransitions } from './UiNode';
import { sameValue } from './sameValue';

/**
 * The transitions declared on one node, and the animations they are
 * currently running.
 *
 * This is the same shape as the override cascade and for the same
 * reason that lives on the node: **both
 * the builder's static writes and a binding's emissions funnel through
 * `updateNodeProperty`**, so interposing there is the only place that
 * catches both. `node.transitions` is null until an element declares
 * one, so the cost to a tree without transitions is the second field
 * read on the write path.
 *
 * What it interposes is a write, not a binding. The Observable a
 * component wrote is still bound by the graph and still emits into the
 * same property; what changes is that the emission becomes a target
 * rather than a value. So nothing about component identity, binding
 * teardown or `getBindingForProperty` moves, and a `transition` can be
 * added to an element without touching anything else about it.
 */
/** The nodes that declare a \`transition\`, until they let it go: where to look for one that is moving. */
const withTransitions = new Set<UiNode>();

/** The nodes that declare a \`transition\`; \`node.transitions.cellOf\` says which property is animating. */
export function transitionNodes(): ReadonlySet<UiNode> {
  return withTransitions;
}

export class NodeTransitions implements UiNodeTransitions {
  private specs: ReadonlyMap<NodeProperty, UiTransitionSpec | UiTransitionChoice> = new Map();
  private readonly cells = new Map<NodeProperty, AnimatedCell<unknown>>();
  private readonly targets = new Map<NodeProperty, unknown>();

  constructor(
    private readonly node: UiNode,
    private readonly graph: UiGraph,
    private readonly driver: AnimationDriver
  ) {
    withTransitions.add(node);
  }

  cellOf(property: NodeProperty): AnimatedCell<unknown> | undefined {
    return this.cells.get(property);
  }

  /** Replaces what the element declares; a property dropped from the list stops animating. */
  setSpecs(specs: ReadonlyMap<NodeProperty, UiTransitionSpec | UiTransitionChoice>): void {
    // Deleting the current key while iterating a Map is defined and
    // does not skip the next one.
    for (const property of this.cells.keys()) {
      if (!specs.has(property)) {
        this.stopProperty(property);
      }
    }
    this.specs = specs;
  }

  get size(): number {
    return this.specs.size;
  }

  /**
   * Takes over a write, or declines it.
   *
   * Declines when the property has no transition, when the node has no
   * value yet — a node's *first* value is not a change and animating
   * from nothing would mean animating from a default nobody asked for
   * — and when the two values cannot be blended (`interpolatorFor`
   * says which, and why).
   */
  write(property: NodeProperty, value: unknown, flags: DirtyFlags): boolean {
    const spec = this.specs.get(property);
    if (spec === undefined) {
      return false;
    }
    if (this.driver.isAdvancing) {
      // Written by an animation's frame (a `motion` state, a value an
      // AnimationService tween drives): already moving, and the frame's
      // value is the one to draw, so this one lets go.
      this.stopProperty(property);
      return false;
    }
    // A colour the node had none of is transparent, as CSS has an absent background-color, so on a node already in the
    // tree it fades in from there; a node's first values, written before it is placed, are not a change.
    if (!this.node.properties.has(property) && !this.fromClear(property)) {
      return false;
    }
    const current = this.node.properties.get(property);
    if (Object.is(current, value)) {
      return false;
    }
    // Already on its way there: a binding that re-emits the same target
    // must not restart the animation, or a spring would never settle.
    if (this.cells.has(property) && sameValue(this.targets.get(property), value)) {
      return true;
    }
    // A transition chosen by where the value goes (`toward`), as CSS takes the one of the state it goes into.
    const chosen = transitionFor(spec, value, this.leaving(property, current));
    if (chosen === null) {
      this.stopProperty(property);
      return false;
    }
    const cell = this.cellFor(property, flags);
    const started = this.startAnimation(cell, value, chosen, property);
    if (!started) {
      this.stopProperty(property);
      return false;
    }
    this.targets.set(property, value);
    return true;
  }

  /**
   * Takes over a colour's removal, or declines it: a colour taken off a
   * node in the tree fades to transparent and is taken off when it gets
   * there, as CSS has a background-color that stops applying. A fill
   * bound to `selected ? 'primary' : undefined` snapped both ways, its
   * transition's delay with it.
   */
  remove(property: NodeProperty, flags: DirtyFlags): boolean {
    const spec = this.specs.get(property);
    if (
      spec === undefined ||
      this.driver.isAdvancing ||
      !this.node.properties.has(property) ||
      !this.fromClear(property)
    ) {
      if (spec !== undefined) {
        this.stopProperty(property);
      }
      return false;
    }
    if (this.cells.has(property) && this.targets.has(property) && this.targets.get(property) === undefined) {
      return true;
    }
    const chosen = transitionFor(spec, undefined, this.leaving(property, this.node.properties.get(property)));
    if (chosen === null) {
      this.stopProperty(property);
      return false;
    }
    const cell = this.cellFor(property, flags);
    if (!this.startAnimation(cell, undefined, chosen, property)) {
      this.stopProperty(property);
      return false;
    }
    this.targets.set(property, undefined);
    return true;
  }

  /** The value a change leaves, as written: where one under way was going, else what is drawn. */
  private leaving(property: NodeProperty, drawn: unknown): unknown {
    return this.cells.has(property) && this.targets.has(property) ? this.targets.get(property) : drawn;
  }

  /** Whether a colour property's absence is a colour to move from or to: transparent, on a node in the tree. */
  private fromClear(property: NodeProperty): boolean {
    return this.node.parent !== null && isColorProperty(property);
  }

  /** Cancels everything, for a node leaving the tree or dropping the prop. */
  release(): void {
    for (const cell of this.cells.values()) {
      this.driver.stop(cell);
    }
    this.cells.clear();
    this.targets.clear();
    this.specs = new Map();
    withTransitions.delete(this.node);
  }

  cancel(property: NodeProperty): void {
    this.stopProperty(property);
  }

  /** What the element declares; a transition chosen by where the value goes (`toward`), as chosen for where it is now. */
  get declared(): ReadonlyMap<NodeProperty, UiTransitionSpec> {
    const declared = new Map<NodeProperty, UiTransitionSpec>();
    for (const [property, spec] of this.specs) {
      const now = this.node.properties.get(property);
      const chosen = spec.kind === 'toward' ? transitionFor(spec, now, now) : spec;
      if (chosen !== null) {
        declared.set(property, chosen);
      }
    }
    return declared;
  }

  private stopProperty(property: NodeProperty): void {
    const cell = this.cells.get(property);
    if (cell !== undefined) {
      this.driver.stop(cell);
      this.cells.delete(property);
    }
    this.targets.delete(property);
  }

  /**
   * The cell one property animates through, kept for the life of the
   * node: the driver keys its running set by cell identity, so a fresh
   * adapter per write would leave the previous animation running.
   *
   * It writes what is drawn (`applyAnimatedValue`): the target already
   * is the value the element and any modifier over it settled on, so a
   * frame of the way there goes onto the node as it is.
   */
  private cellFor(property: NodeProperty, flags: DirtyFlags): AnimatedCell<unknown> {
    let cell = this.cells.get(property);
    if (cell !== undefined) {
      return cell;
    }
    const node = this.node;
    const graph = this.graph;
    cell = {
      get value(): unknown {
        return node.properties.get(property);
      },
      set value(next: unknown) {
        // Nothing, at either end of a colour's fade to or from transparent: the node goes without it.
        if (next === undefined) {
          graph.removeAnimatedValue(node, property, flags);
        } else {
          graph.applyAnimatedValue(node, property, next, flags);
        }
      }
    };
    this.cells.set(property, cell);
    return cell;
  }

  private startAnimation(
    cell: AnimatedCell<unknown>,
    to: unknown,
    spec: UiTransitionSpec,
    property: NodeProperty
  ): boolean {
    if (spec.kind === 'spring') {
      if (typeof cell.value !== 'number' || typeof to !== 'number') {
        warnNotInterpolable(property);
        return false;
      }
      const previous = this.driver.animationFor(cell);
      const velocity = previous instanceof UiSpring ? previous.currentVelocity : 0;
      this.driver.start(
        new UiSpring(cell as AnimatedCell<number>, to, {
          spring: springIn(motionOf(this.node), spec.spring),
          velocity,
          restDelta: spec.restDelta,
          reducedMotion: spec.reducedMotion,
          ...(spec.delay === undefined ? {} : { delay: durationIn(motionOf(this.node), spec.delay) })
        }),
        clockOf(this.node)
      );
      return true;
    }
    const motion = motionOf(this.node);
    const options: UiTweenOptions = {
      duration: durationIn(motion, spec.duration),
      // The motion's own `standard` when none is named, not Gesso's.
      easing: easingIn(motion, spec.easing),
      stepMs: spec.stepMs,
      reducedMotion: spec.reducedMotion,
      ...(spec.delay === undefined ? {} : { delay: durationIn(motion, spec.delay) })
    };
    const named = namedColorInterpolator(this.node, property, cell.value, to);
    const tween = named !== undefined ? new UiTween(cell, to, options, named) : createTween(cell, to, options);
    if (tween === undefined) {
      warnNotInterpolable(property);
      return false;
    }
    this.driver.start(tween, clockOf(this.node));
    return true;
  }
}

/**
 * Whether a property holds a colour: the ones the registry compares as
 * colours, which are the ones the painter resolves through the theme.
 * `contentColor` is a colour too, but it is provided to the subtree
 * rather than painted, so it is left to write as it is.
 */
function isColorProperty(property: NodeProperty): boolean {
  return findPropertyDefinition(property)?.compare === colorValuesEqual;
}

/**
 * The blend for a colour property when either end is written as a name
 * (`'controlAccent'`, `'#91ffcc'`, `'white'`), or undefined when it is
 * not one of those or an end names nothing.
 *
 * A name is resolved where it is painted, against the theme the node
 * is under, so it is resolved here the same way and again on every
 * frame: a theme that changes while the colour moves moves both ends
 * with it, and the frame after that is drawn in the new theme's
 * colours rather than finishing the old ones. The last frame writes the
 * name itself (`UiTween` ends on its target), so the colour at rest
 * still follows the theme. Two `UiColor` objects are left to
 * `createTween`, which blends them without a lookup.
 */
function namedColorInterpolator(
  node: UiNode,
  property: NodeProperty,
  from: unknown,
  to: unknown
): UiInterpolator<unknown> | undefined {
  const absent = (value: unknown) => value === undefined || value === null;
  if (absent(from) && absent(to)) {
    return undefined;
  }
  if (typeof from !== 'string' && typeof to !== 'string' && !absent(from) && !absent(to)) {
    return undefined;
  }
  if (!isColorProperty(property)) {
    return undefined;
  }
  // No colour is transparent: the other end's colour at no alpha, so the fade does not pass through grey or black.
  const look = (value: unknown): UiColor | null | undefined => (absent(value) ? null : lookUpColorValue(node, value));
  if (look(from) === undefined || look(to) === undefined) {
    return undefined;
  }
  return (start, end, t) => {
    const a = look(start);
    const b = look(end);
    // A theme that dropped the name since: what is drawn goes to where
    // it is going, and the painter says what it cannot find.
    if (a === undefined || b === undefined || (a === null && b === null)) {
      return end;
    }
    return interpolateColor(a ?? { ...b!, a: 0 }, b ?? { ...a!, a: 0 }, t);
  };
}

const warnedProperties = new Set<string>();

/**
 * One warning per property, then silence.
 *
 * Not an error: a `transition` on a property whose values cannot be
 * blended should still leave a working screen, and the value does get
 * written. But it must not be silent, because "my transition does
 * nothing" is otherwise indistinguishable from a typo.
 */
function warnNotInterpolable(property: NodeProperty): void {
  if (warnedProperties.has(property)) {
    return;
  }
  warnedProperties.add(property);
  console.warn(
    `A 'transition' was declared for '${property}', but its values cannot be blended, so it is written directly. ` +
      `Numbers, colours (UiColor objects, palette names and CSS colour text) and transforms can be animated; ` +
      `typed lengths (percent, fr, auto) and a colour that names nothing cannot. ` +
      `See interpolatorFor in packages/core/src/animation/Interpolate.ts.`
  );
}

/** Test hook: forgets which properties have been reported. */
export function resetTransitionWarnings(): void {
  warnedProperties.clear();
}

import { isObservable, type Observable, type Subscription } from 'rxjs';

import { durationIn, easingIn, springIn } from '../environment/UiMotion';
import { motionOf } from '../animation/UiClock';
import type { AnimatedCell, UiAnimation } from '../animation/UiAnimation';
import type { UiClock } from '../animation/UiClock';
import { trackOnWallClock, type AnimationTrack } from '../animation/AnimationTrack';
import type { MotionLift, MotionLiftChannel, MotionLiftLayer } from '../rendering/MotionLift';
import {
  MOTION_CHANNELS,
  MOTION_REST,
  delayIn,
  isMotionKeyframes,
  isMotionRest,
  keyframeTracks,
  resolveMotionState,
  type MotionChannel,
  type MotionKeyframeTrackStop,
  type MotionKeyframes,
  type MotionStateInput,
  type MotionTiming,
  type ResolvedMotionState
} from '../animation/UiMotionState';
import type { LayoutBox } from '../layout/LayoutTypes';
import type { UiNode } from '../graph/UiNode';
import { defineModifier } from './UiModifier';
import type { UiModifierHost } from './UiModifierHost';

/**
 * Motion, as two modifiers over one mechanism.
 *
 * `motion` moves an element to a visual state, optionally in from
 * another; `sharedElement` makes an element that appears under a name
 * another element was using start from where that element stood.
 *
 * Both write the same two properties — `transform` and `opacity` —
 * through the same per-node composer below, and both drive their
 * numbers through `host.animate` / `host.spring`, so they are
 * cancelled with the node, honour reduced motion, and cost the runtime
 * exactly what one animation costs. Nothing here is a second animation
 * system beside `AnimationDriver`; it is a vocabulary in front of it.
 *
 * **Why none of it touches layout.** Every channel a motion state has
 * resolves in `PaintState`, so an element moving through them marks
 * Paint and the layout engine never runs for it. That is the whole
 * reason `UiTransform` gained `translateX`/`translateY`:
 * animation used to move a node with a relative `left`/`top` because
 * there was no translation to use, and paid a relayout per tick for
 * it. The one exception is `morph: 'geometry'`, which asks for a
 * relayout deliberately and says why.
 *
 * **Exit lives above this file.** An element that has logically left
 * has to be kept somewhere, and that is a question about who owns the
 * children — the framework's `Presence`, not a modifier. What
 * `Presence` needs from here is `motion`, which it points at an exit
 * state and waits on.
 */

// ---------------------------------------------------------------------------
// The per-node composer
// ---------------------------------------------------------------------------

interface MotionLayerRecord {
  state: ResolvedMotionState;
  readonly host: UiModifierHost;
  readonly cells: Record<MotionChannel, AnimatedCell<number>>;
}

/**
 * Every motion layer on one node, composed into one write.
 *
 * More than one is normal: an element that is entering *and* morphing
 * from an element on the previous screen has two, and the two describe
 * different things about the same element. Composition is the obvious
 * arithmetic — translations and rotations add, scales and opacities
 * multiply — which is what makes "fade it out while it also slides"
 * mean what it looks like it means.
 *
 * The composed value is written through **every** participating host
 * rather than one. The override cascade resolves a conflict in favour
 * of whichever modifier is later in the element's list (see
 * `UiModifierSet`), so writing from a single host would make the
 * result depend on modifier order; writing the same value from all of
 * them makes last-wins land on the right answer whichever one is last,
 * and a layer detaching drops only its own override.
 */
class MotionComposer {
  private readonly layers = new Map<symbol, MotionLayerRecord>();

  constructor(private readonly node: UiNode) {}
  /** The pivot: the node's own centre, so a scale grows from the middle. */
  private pivotX = 0;
  private pivotY = 0;

  add(key: symbol, host: UiModifierHost, cells: Record<MotionChannel, AnimatedCell<number>>): void {
    this.layers.set(key, { state: MOTION_REST, host, cells });
    withMotion.add(this.node);
  }

  /** Whether any channel of any layer is being driven. */
  running(driver: MotionDriver): boolean {
    for (const { cells } of this.layers.values()) {
      for (const channel of MOTION_CHANNELS) {
        if (driver.animationFor(cells[channel]) !== undefined) {
          return true;
        }
      }
    }
    return false;
  }

  /** Every layer as the page would play it, or null; see \`describeMotion\`. */
  describe(driver: MotionDriver, toWallClock: (time: number) => number): MotionLift | null {
    const layers: MotionLiftLayer[] = [];
    let moving = false;
    for (const { state, cells } of this.layers.values()) {
      if (state.rotateY !== 0 || state.perspective !== 0 || driver.animationFor(cells.rotateY) !== undefined) {
        return null;
      }
      const layer = {} as Record<(typeof LIFT_CHANNELS)[number], MotionLiftChannel>;
      for (const channel of LIFT_CHANNELS) {
        const animation = driver.animationFor(cells[channel]);
        if (animation === undefined) {
          layer[channel] = state[channel];
          continue;
        }
        const described = animation.describe();
        const track =
          described === null ? null : trackOnWallClock(described, driver.clockFor(cells[channel]), toWallClock);
        if (track === null) {
          return null;
        }
        layer[channel] = track;
        moving = true;
      }
      layers.push(layer);
    }
    return moving ? { pivotX: this.pivotX, pivotY: this.pivotY, layers } : null;
  }

  remove(key: symbol): void {
    const record = this.layers.get(key);
    if (record === undefined) {
      return;
    }
    this.layers.delete(key);
    if (this.layers.size === 0) {
      withMotion.delete(this.node);
    }
    // Its own overrides go with it; the rest re-state theirs, which is
    // how the element ends up with exactly what the remaining layers
    // say rather than with the last composite the departing one wrote.
    record.host.clear('transform');
    record.host.clear('opacity');
    this.flush();
  }

  set(key: symbol, state: ResolvedMotionState): void {
    const record = this.layers.get(key);
    if (record === undefined) {
      return;
    }
    record.state = state;
    this.flush();
  }

  /**
   * Re-reads the node's size and re-writes if the pivot moved.
   *
   * A pivot at the centre is what makes `scaleFrom(0.9)` grow from the
   * middle rather than out of the top-left corner, and the centre is a
   * function of the node's box — so a node that has not been laid out
   * yet, or that has just been resized, needs telling.
   */
  measure(box: LayoutBox | null): void {
    const pivotX = box === null ? 0 : box.width / 2;
    const pivotY = box === null ? 0 : box.height / 2;
    if (pivotX === this.pivotX && pivotY === this.pivotY) {
      return;
    }
    this.pivotX = pivotX;
    this.pivotY = pivotY;
    this.flush();
  }

  private flush(): void {
    let opacity = 1;
    let x = 0;
    let y = 0;
    let scaleX = 1;
    let scaleY = 1;
    let rotate = 0;
    let rotateY = 0;
    let perspective = 0;
    for (const { state } of this.layers.values()) {
      opacity *= state.opacity;
      x += state.x;
      y += state.y;
      scaleX *= state.scaleX;
      scaleY *= state.scaleY;
      rotate += state.rotate;
      rotateY += state.rotateY;
      // The nearest eye any layer asks for.
      perspective =
        state.perspective > 0 && (perspective === 0 || state.perspective < perspective)
          ? state.perspective
          : perspective;
    }
    const rest = isMotionRest({ opacity, x, y, scaleX, scaleY, rotate, rotateY, perspective });
    for (const { host } of this.layers.values()) {
      if (rest) {
        // Back at rest, the overrides are dropped rather than written
        // as identity, so the element ends up with exactly what it
        // declared — which for nearly every element is no transform at
        // all, and therefore no `hasTransform` in its paint state and
        // no matrix multiply per frame.
        host.clear('transform');
        host.clear('opacity');
        continue;
      }
      host.set('transform', {
        x: this.pivotX,
        y: this.pivotY,
        translateX: x,
        translateY: y,
        scaleX,
        scaleY,
        rotation: rotate,
        ...(rotateY === 0 ? {} : { rotateY, ...(perspective > 0 ? { perspective } : {}) })
      });
      host.set('opacity', opacity);
    }
  }
}

/**
 * The `composes` of every kind that writes through the composer:
 * `motion`, `sharedElement`, `swipeToDismiss`. Each of them writes the
 * same composite, so two on one node are not two writers in conflict.
 */
export const MOTION_LAYERS: unique symbol = Symbol('motion layers');

/** Keyed weakly, so a node that has gone takes its composer with it. */
const composers = new WeakMap<UiNode, MotionComposer>();

/** The channels the page can play: the six that move and fade in the plane. */
const LIFT_CHANNELS = ['opacity', 'x', 'y', 'scaleX', 'scaleY', 'rotate'] as const;

/** What \`describeMotion\` reads of the runtime's animations. */
export interface MotionDriver {
  animationFor<T>(cell: AnimatedCell<T>): UiAnimation<T> | undefined;
  clockFor<T>(cell: AnimatedCell<T>): UiClock | undefined;
}

/**
 * The nodes with a \`motion\` or \`sharedElement\` layer, moving or at rest:
 * where to look for motion without walking the tree. A node leaves the set
 * when its last layer is taken off, as its modifiers are when it leaves
 * the tree.
 */
const withMotion = new Set<UiNode>();

/** The nodes with a \`motion\` or \`sharedElement\` layer; see \`motionRunning\` for which are moving. */
export function motionNodes(): ReadonlySet<UiNode> {
  return withMotion;
}

/** Whether anything of a node's \`motion\` or \`sharedElement\` layers is moving, described or not. */
export function motionRunning(node: UiNode, driver: MotionDriver): boolean {
  return composers.get(node)?.running(driver) ?? false;
}

/**
 * Whether anything moves a node's own paint: a \`motion\` layer, or any
 * \`transition\` it declares. A node that moves is one whose picture would
 * not hold still.
 */
export function nodeMoving(node: UiNode, driver: MotionDriver): boolean {
  if (motionRunning(node, driver)) {
    return true;
  }
  const transitions = node.transitions;
  if (transitions === null) {
    return false;
  }
  for (const property of transitions.declared.keys()) {
    const cell = transitions.cellOf(property);
    if (cell !== undefined && driver.animationFor(cell) !== undefined) {
      return true;
    }
  }
  return false;
}

/**
 * What moves a node, as data the page can play (\`setMotionLift\`): its
 * \`motion\` layers (\`describeMotion\`), or a \`transition\` of its
 * \`opacity\` alone, as one layer that only fades. Null when anything else
 * of it moves (another property's transition, both at once), when a curve
 * has no data form, or when a transform of its own is not one the motion
 * writes: the page draws the picture without it.
 */
export function describeNodeMotion(
  node: UiNode,
  driver: MotionDriver,
  toWallClock: (time: number) => number
): MotionLift | null {
  const transitions = node.transitions;
  let fade: AnimationTrack | null = null;
  if (transitions !== null) {
    for (const property of transitions.declared.keys()) {
      const cell = transitions.cellOf(property);
      const animation = cell === undefined ? undefined : driver.animationFor(cell);
      if (animation === undefined) {
        continue;
      }
      const described = property === 'opacity' ? animation.describe() : null;
      const track = described === null ? null : trackOnWallClock(described, driver.clockFor(cell!), toWallClock);
      if (track === null) {
        return null;
      }
      fade = track;
    }
  }
  if (fade === null) {
    return describeMotion(node, driver, toWallClock);
  }
  if (motionRunning(node, driver) || node.properties.get('transform') !== undefined) {
    return null;
  }
  return { pivotX: 0, pivotY: 0, layers: [{ opacity: fade, x: 0, y: 0, scaleX: 1, scaleY: 1, rotate: 0 }] };
}

/**
 * A node's \`motion\` and \`sharedElement\` layers as plain data, for the
 * page to play while the worker is busy (\`setMotionLift\`): null when
 * nothing of it is moving, or when anything moving has no data form (a
 * curve that is only a function, a clock of its own, a turn in depth).
 * \`toWallClock\` puts a frame time on the clock the page shares.
 */
export function describeMotion(
  node: UiNode,
  driver: MotionDriver,
  toWallClock: (time: number) => number
): MotionLift | null {
  return composers.get(node)?.describe(driver, toWallClock) ?? null;
}

function composerFor(node: UiNode): MotionComposer {
  let composer = composers.get(node);
  if (composer === undefined) {
    composer = new MotionComposer(node);
    composers.set(node, composer);
  }
  return composer;
}

// ---------------------------------------------------------------------------
// One layer: six cells, driven by the runtime's driver
// ---------------------------------------------------------------------------

/**
 * One motion layer's six numbers, each an `AnimatedCell` the driver
 * owns.
 *
 * Six cells rather than one cell holding a state object, because the
 * driver's rule is one animation per cell — so six cells is six
 * independently retargetable channels, which is what lets an element
 * finish sliding while its fade is re-aimed, and is what makes a
 * spring per channel possible at all (`UiSpring` integrates a scalar
 * position and velocity, and there is no honest velocity for a whole
 * state taken together).
 */
export class MotionLayer {
  private readonly key = Symbol('motion');
  private readonly cells: Record<MotionChannel, AnimatedCell<number>>;
  /**
   * Held in a box rather than in a field, because the six cells below
   * are property pairs on object literals — inside them `this` is the
   * literal, so they need somewhere to read and write that is not the
   * layer's own `this`.
   */
  private readonly holder: { state: ResolvedMotionState } = { state: MOTION_REST };
  /** Bumped on every retarget, so a superseded run does not report done. */
  private generation = 0;
  private outstanding = 0;
  private onSettled: (() => void) | null = null;
  /** Where the run in flight is going, for `carryOn`; null while keyframes play. */
  private heading: ResolvedMotionState | null = null;

  /** `moved` hears every state the layer is put in, by a drive or a snap: what `swipeToDismiss` reports its distance from. */
  constructor(
    private readonly host: UiModifierHost,
    private readonly moved: ((state: ResolvedMotionState) => void) | null = null
  ) {
    const composer = composerFor(host.node);
    const holder = this.holder;
    const key = this.key;
    const cellFor = (channel: MotionChannel): AnimatedCell<number> => ({
      get value(): number {
        return holder.state[channel];
      },
      set value(next: number) {
        holder.state = { ...holder.state, [channel]: next };
        composer.set(key, holder.state);
        moved?.(holder.state);
      }
    });
    this.cells = {
      opacity: cellFor('opacity'),
      x: cellFor('x'),
      y: cellFor('y'),
      scaleX: cellFor('scaleX'),
      scaleY: cellFor('scaleY'),
      rotate: cellFor('rotate'),
      rotateY: cellFor('rotateY'),
      perspective: cellFor('perspective')
    };
    composer.add(this.key, host, this.cells);
  }

  get state(): ResolvedMotionState {
    return this.holder.state;
  }

  /** Puts the layer somewhere at once, cancelling whatever was driving it. */
  snapTo(state: ResolvedMotionState): void {
    this.generation++;
    this.onSettled = null;
    this.outstanding = 0;
    for (const channel of MOTION_CHANNELS) {
      this.host.stopAnimation(this.cells[channel]);
    }
    this.holder.state = state;
    composerFor(this.host.node).set(this.key, state);
    this.moved?.(state);
  }

  /**
   * Moves every channel that is not already there, and calls back once
   * they have all arrived; see `runChannels`.
   */
  animateTo(
    target: ResolvedMotionState,
    timing: MotionTiming,
    onDone?: () => void,
    velocity?: Partial<Record<MotionChannel, number>>
  ): void {
    this.heading = target;
    this.runChannels(channel => {
      if (Math.abs(this.holder.state[channel] - target[channel]) < channelEpsilon(channel)) {
        return null;
      }
      return this.drive(this.cells[channel], target[channel], timing, velocity?.[channel]);
    }, onDone);
  }

  /**
   * Takes every channel through its stops (`keyframes`), on the same
   * driver and clock as `animateTo`, and calls back once they have all
   * reached their last. A repeating run never does.
   */
  playKeyframes(frames: MotionKeyframes, timing: MotionTiming, onDone?: () => void): void {
    this.heading = null;
    const tracks = keyframeTracks(frames, this.holder.state);
    const motion = motionOf(this.host.node);
    const easingOf = (easing: MotionKeyframeTrackStop['easing']) =>
      easing === undefined ? undefined : easingIn(motion, easing);
    if (timing.spring !== undefined) {
      warnKeyframesSpring();
    }
    this.runChannels(channel => {
      const track = tracks[channel];
      const epsilon = channelEpsilon(channel);
      const current = this.holder.state[channel];
      if (track.every(stop => Math.abs(stop.value - current) < epsilon)) {
        return null;
      }
      return this.host.keyframes(
        this.cells[channel],
        track.map(stop => ({ at: stop.at, value: stop.value, easing: easingOf(stop.easing) })),
        {
          duration: durationIn(motion, timing.duration),
          easing: easingIn(motion, timing.easing),
          delay: delayIn(motion, timing.delay),
          reducedMotion: timing.reducedMotion,
          repeat: frames.repeat === true
        }
      );
    }, onDone);
  }

  /**
   * Starts each channel's run, and calls back once all that started
   * have arrived. `start` gives null for a channel that is already
   * where it is going.
   *
   * `onDone` is what an exit waits on, so it must fire exactly once and
   * only for the run that is still current: a retarget mid-flight
   * completes the animations it supersedes, and reporting those as
   * "arrived" would drop an element off the screen halfway through its
   * replacement.
   */
  private runChannels(start: (channel: MotionChannel) => Observable<number> | null, onDone?: () => void): void {
    const generation = ++this.generation;
    this.onSettled = onDone ?? null;
    this.outstanding = 0;
    // Counted in two passes because an animation with no driver behind
    // it, or one that reduced motion snapped, completes synchronously
    // inside `subscribe` — before the loop has finished counting how
    // many there will be.
    let started = 0;
    let settled = 0;
    for (const channel of MOTION_CHANNELS) {
      const values = start(channel);
      if (values === null) {
        // There already, though an earlier aim may still be driving it
        // away: a state set and set back before a frame has passed. Left
        // running, that animation would carry it off the state it is in.
        this.host.stopAnimation(this.cells[channel]);
        continue;
      }
      started++;
      values.subscribe({
        complete: () => {
          if (generation !== this.generation) {
            return;
          }
          settled++;
          if (this.outstanding > 0 && settled === started) {
            this.report();
          }
        }
      });
    }
    this.outstanding = started - settled;
    if (this.outstanding <= 0) {
      // Either nothing had to move, or nothing could — no driver, or a
      // reduced-motion preference, both of which land on the target
      // without a frame passing.
      this.report();
    }
  }

  /**
   * Lets the run in flight go on when it is already going to `target`,
   * with `onDone` told when it arrives instead of what was told before.
   * False, and nothing changed, when no run is going there.
   *
   * Asked again for where it is going, an element carries on rather
   * than starting over: a new run starts from the last value a frame
   * wrote and takes the whole duration again. A `Presence` asks again
   * each time one of its children settles, so a screen pushed on over
   * 1200 ms whose old screen settled first slid on for up to 1200 ms
   * more, and one whose render worker was busy as the push ended
   * started the slide again from where the worker had last drawn it,
   * after the page had already played it to the end.
   */
  carryOn(target: ResolvedMotionState, onDone?: () => void): boolean {
    const heading = this.heading;
    if (this.outstanding <= 0 || heading === null) {
      return false;
    }
    for (const channel of MOTION_CHANNELS) {
      if (Math.abs(heading[channel] - target[channel]) >= channelEpsilon(channel)) {
        return false;
      }
    }
    this.onSettled = onDone ?? null;
    return true;
  }

  /** Drops the layer's contribution and its overrides. */
  release(): void {
    this.generation++;
    this.onSettled = null;
    for (const channel of MOTION_CHANNELS) {
      this.host.stopAnimation(this.cells[channel]);
    }
    composerFor(this.host.node).remove(this.key);
  }

  measure(box: LayoutBox | null): void {
    composerFor(this.host.node).measure(box);
  }

  private report(): void {
    this.outstanding = 0;
    const settled = this.onSettled;
    this.onSettled = null;
    settled?.();
  }

  private drive(cell: AnimatedCell<number>, to: number, timing: MotionTiming, velocity?: number): Observable<number> {
    if (timing.spring !== undefined) {
      return this.host.spring(cell, to, {
        spring: springIn(motionOf(this.host.node), timing.spring),
        ...(velocity === undefined ? {} : { velocity }),
        delay: delayIn(motionOf(this.host.node), timing.delay),
        reducedMotion: timing.reducedMotion,
        // These channels are opacities and scales as often as pixels,
        // so the default 0.01 would leave a scale visibly short.
        restDelta: 0.002
      });
    }
    return this.host.animate(cell, to, {
      duration: durationIn(motionOf(this.host.node), timing.duration),
      easing: easingIn(motionOf(this.host.node), timing.easing),
      delay: delayIn(motionOf(this.host.node), timing.delay),
      reducedMotion: timing.reducedMotion
    });
  }
}

/**
 * How close counts as "already there", per channel.
 *
 * A scale and an opacity live in [0, 1]-ish and a translation lives in
 * pixels, so one epsilon for all six would either animate a channel
 * that has not moved or refuse to animate one that has.
 */
function channelEpsilon(channel: MotionChannel): number {
  return channel === 'x' || channel === 'y' ? 0.01 : 1e-4;
}

// ---------------------------------------------------------------------------
// motion()
// ---------------------------------------------------------------------------

export interface MotionArgs extends MotionTiming {
  /**
   * Where the element should be, now.
   *
   * A state, a stack of states, or an Observable of either. Null and
   * undefined both mean rest, so the common shape —
   * `hovered$.pipe(map(h => (h ? scaleFrom(0.97) : null)))` — needs no
   * ceremony to say "and back to normal".
   */
  readonly state?: MotionStateInput | MotionKeyframes | Observable<MotionStateInput | MotionKeyframes | null> | null;
  /**
   * Where it starts on the frame it appears, before moving to `state`.
   *
   * This is the enter animation, and it is a field on `motion` rather
   * than a modifier of its own because an element that enters and then
   * responds to a state is one element with one motion; two modifiers
   * writing the same six channels would be two layers arguing about
   * them.
   */
  readonly initial?: MotionStateInput;
  /**
   * Told when the element has finished arriving at `state`.
   *
   * `Presence` waits on this to know when an exit is over and the
   * element may finally be dropped. It fires once per target, and not
   * at all for a target that was superseded before it was reached.
   */
  readonly onSettled?: () => void;
  /**
   * Where it goes when it leaves, for a design tool's report only: the
   * component that removes it plays the exit by moving `state` there.
   * An overlay panel says so here, as `Presence` says it for its child.
   */
  readonly exit?: MotionStateInput;
  /**
   * It leaves by itself this many milliseconds after it appears, for a
   * design tool's report only: the component arms the wait (a toast,
   * which holds it while the pointer or focus is on it).
   */
  readonly leavesAfter?: number;
}

/**
 * Moves an element to a visual state, and optionally in from another.
 *
 * ```tsx
 * <Box modifiers={[motion({ initial: [fade, slideUp(16)] })]} />
 * <Box modifiers={[motion({ state: pressed$, duration: 'fast' })]} />
 * ```
 *
 * `initial` is applied without animation when the modifier attaches —
 * during reconciliation, before the frame lays out or paints — so the
 * element is never seen at rest first, and released on the same frame,
 * which is what makes it an entrance rather than a jump.
 */
export const motion = defineModifier<MotionArgs>({
  name: 'motion',
  composes: MOTION_LAYERS,
  attach(host, args) {
    const controller = new MotionController(host, args);
    controllers.set(host, controller);
    controller.attach();
    host.own(() => {
      controllers.delete(host);
      controller.detach();
    });
  },
  update(host, args) {
    // Re-aimed rather than re-attached, because `initial` describes an
    // arrival and an element that is already here has already arrived.
    // Rebuilding the modifier when a duration changed would replay the
    // entrance, which is a bug you can see.
    controllers.get(host)?.update(args);
  }
});

const controllers = new WeakMap<UiModifierHost, MotionController>();

/** The keyframes each `motion` is playing, by its args: what a bound `state` last gave it. */
const playing = new WeakMap<MotionArgs, MotionKeyframes>();

/**
 * The keyframes a `motion` modifier is playing, given its args, or
 * undefined when its state is not keyframes.
 *
 * A state written as keyframes is in the args already; one bound to a
 * stream is not, and this is how an inspection says what the stream
 * gave it.
 */
export function motionKeyframesPlaying(args: MotionArgs): MotionKeyframes | undefined {
  return playing.get(args);
}

class MotionController {
  private readonly layer: MotionLayer;
  private subscription: Subscription | null = null;

  constructor(
    private readonly host: UiModifierHost,
    private args: MotionArgs
  ) {
    this.layer = new MotionLayer(host);
  }

  attach(): void {
    // The laid-out size, not the drawn one: the pivot is in the node's
    // own coordinates, which a zoomed parent scales along with the
    // pivot. Measured from `layoutBox`, a card under a camera at zoom 2
    // turned about a point twice as far into it as its centre.
    this.layer.measure(this.host.flowBox());
    if (this.args.initial !== undefined) {
      this.layer.snapTo(resolveMotionState(this.args.initial));
    }
    // The pivot is half the node's size, and the size is not known
    // until the first layout; until then a scale would grow out of the
    // corner. This also keeps the pivot right when the element resizes.
    this.host.onFlowLayout(() => this.layer.measure(this.host.flowBox()));
    this.aim();
  }

  update(args: MotionArgs): void {
    const previousState = this.args.state;
    this.args = args;
    if (Object.is(previousState, args.state) && this.subscription !== null) {
      return;
    }
    this.subscription?.unsubscribe();
    this.subscription = null;
    this.aim();
  }

  detach(): void {
    this.subscription?.unsubscribe();
    this.subscription = null;
    this.layer.release();
  }

  private aim(): void {
    const state = this.args.state;
    if (isObservable(state)) {
      this.subscription = state.subscribe(next => this.animate(next));
      return;
    }
    this.animate(state ?? null);
  }

  private animate(state: MotionStateInput | MotionKeyframes | null | undefined): void {
    if (isMotionKeyframes(state)) {
      playing.set(this.args, state);
      this.layer.playKeyframes(state, this.args, this.args.onSettled);
      return;
    }
    playing.delete(this.args);
    const target = resolveMotionState(state);
    if (this.layer.carryOn(target, this.args.onSettled)) {
      return;
    }
    this.layer.animateTo(target, this.args, this.args.onSettled);
  }
}

// ---------------------------------------------------------------------------
// sharedElement()
// ---------------------------------------------------------------------------

export interface SharedElementArgs extends MotionTiming {
  /**
   * The name both elements answer to.
   *
   * Two elements on two screens sharing a name is the whole
   * declaration: whichever appears second morphs from where the first
   * one stood. The name is global to the runtime, so it names a thing
   * — `'playlist-title'` — rather than a place.
   */
  readonly name: string;
  /**
   * How the morph is performed.
   *
   * `transform` — translate and scale the arriving element from the
   * departing one's box onto its own. Paint-only, and the right answer
   * for a picture, a line of text, a row of controls: anything whose
   * content should travel and stretch as one piece.
   *
   * `geometry` — animate the element's own `left`, `top`, `width` and
   * `height` instead. It costs a relayout per tick, and it is worth
   * paying for exactly one shape: a rounded rectangle whose aspect
   * ratio changes, because scaling one stretches its corners into
   * ellipses. A card expanding into a page is that shape, which is why
   * the CSS View Transitions version of this effect needs bespoke
   * `object-fit` rules for its card background and for nothing else.
   */
  readonly morph?: 'transform' | 'geometry';
  /** Fade the arriving element up from this opacity as it morphs. */
  readonly fadeFrom?: number;
  /**
   * How the two boxes' sizes become a scale.
   *
   * `'free'`, the default, takes each axis from its own ratio, which is
   * what a picture wants: a 4:3 thumbnail opening into a 16:9 banner
   * genuinely changes shape, and the morph should show that.
   *
   * `'uniform'` takes one scale for both axes, and is what **text**
   * wants. A line of text has no shape of its own to preserve — its box
   * is whatever the line breaks made it — while the type inside only
   * ever grows by its font size. Left free, a title that fits on one
   * line in a card and wraps to two on the page it opens into is scaled
   * 0.73 across and 0.34 down, and the letters are visibly squashed on
   * the way up. Measured exactly that, at a window width where the page
   * title wrapped and the card's did not.
   *
   * The width ratio is the one kept, because for a line of text it
   * tracks the font size closely — 0.73 against the 0.68 the font sizes
   * actually imply, in that same measurement — while the height ratio
   * is a count of lines and can be out by a whole multiple.
   */
  readonly scale?: 'free' | 'uniform';
  /**
   * Paints the element in the top layer for the length of the morph,
   * above the whole tree and outside every clip its ancestors impose.
   *
   * For the morph that ends *inside* something that clips. A picture
   * that lives in a scrolling row starts its journey back at the
   * middle of the page, which is nowhere near the row, so the row's
   * clip cuts most of the morph away: the slot is empty for the first
   * half of it and the picture appears out of nothing as it shrinks
   * back into the band. Measured in Segue, coming back from a track
   * page to the shelf it was opened from.
   *
   * `onMorph` cannot help with that, and neither can any `zIndex` an
   * ancestor writes: order decides who is drawn over whom, and this is
   * not a question of order. It is `overflow`.
   *
   * So it is the same question the browser answers by lifting its
   * named elements out of the page into a layer of their own, and the
   * same answer, held to the length of the morph: the element keeps
   * its place in the layout and every ancestor transform, scroll
   * offset and opacity, and loses their clipping and its place in
   * paint order. See the `lift` property.
   *
   * **On by default**, which it was not at first. The argument for
   * leaving it off was that most morphs do not need it and one that
   * does not is better off drawn where it belongs, since a lifted
   * element is over everything, a header and a now-playing bar
   * included. What that argument missed is who pays when it is wrong.
   * A morph that needed lifting and did not get it is not a little
   * worse, it is visibly broken — clipped in half, or drawn under the
   * thing it is travelling over — and the author cannot tell which
   * morphs need it by looking at the component, because the answer
   * lives in an ancestor's `overflow` three files away and changes
   * when a screen is relaid out. Segue found this twice: once when a
   * shelf's artwork flew home into a scrolling row, and again when the
   * Featured cards became a row and every one of their elements needed
   * the same flag.
   *
   * A browser lifts every named element for exactly this reason, and
   * nobody writing a view transition has to think about it. So the
   * default is the safe answer, and `lift: false` is there for the
   * morph that genuinely wants to stay in its layer.
   */
  readonly lift?: boolean;
  /**
   * Told `true` when this element starts morphing and `false` when it
   * has arrived — or when it leaves mid-flight, so nothing is left
   * holding a state that will never be cleared.
   *
   * The `true` comes the moment the element takes a name something
   * else held, which is during reconciliation and before the frame
   * that first draws it. That is deliberately earlier than the FLIP,
   * which needs the first layout: paint order is sorted during layout,
   * so a `zIndex` written in answer to this has to be in place before
   * that layout runs, or the first frame of the morph is drawn in the
   * old order.
   *
   * It exists for one thing, and stacking is the reason. A morphing
   * element is bigger than its resting self for most of the way, so it
   * overlaps whatever sits beside it, and it has to be drawn *over*
   * that rather than under it. Raising the element itself is rarely the
   * answer: what usually has to rise is an ancestor — the card the
   * morphing background belongs to, not the background — and a modifier
   * cannot reach an ancestor, nor should it, because which ancestor and
   * how far are questions about a layout that only the layout knows.
   *
   *   const morphing = internalState(false);
   *   <button zIndex={morphing.pipe(map(m => (m ? 1 : 0)))}>
   *     <box modifiers={[sharedElement({ name, onMorph: at => (morphing.value = at) })]} />
   *
   * A browser has no equivalent because it does not need one: its
   * named elements are lifted out of the page into a layer above
   * everything, so nothing they might overlap is even in the picture.
   * Gesso morphs the real node, which stays exactly where it is in the
   * tree — the same trade that makes the morph interruptible and free
   * of a raster.
   */
  readonly onMorph?: (morphing: boolean) => void;
}

/**
 * Makes an element that appears under a name continue from wherever
 * the element that had that name was standing.
 *
 * ```tsx
 * <Image modifiers={[sharedElement({ name: 'playlist-image' })]} />
 * ```
 *
 * The departing element is hidden the moment the name changes hands,
 * because the arriving one is about to be drawn exactly over it, and
 * two copies of one thing reads as a double image rather than as a
 * transition.
 */
export const sharedElement = defineModifier<SharedElementArgs>({
  name: 'sharedElement',
  composes: MOTION_LAYERS,
  attach(host, args) {
    const controller = new SharedElementController(host, args);
    controller.attach();
    host.own(() => controller.detach());
  }
});

class SharedElementController {
  private readonly layer: MotionLayer;
  /** Where the previous holder of the name stood, until it is used. */
  private claimed: LayoutBox | null = null;
  /**
   * Hides the element this one is replacing.
   *
   * Held rather than called on arrival: see `UiSharedElements.claim`.
   * Between claiming a name and taking the departing element's place
   * there is at least one layout pass — and hiding it up front, on a
   * frame painted between the two, would leave neither element on
   * screen, which reads as a flash of the page behind them.
   */
  private yieldPrevious: (() => void) | null = null;
  private yielded = false;
  /** Whether a morph is running, so `onMorph` is never told twice. */
  private morphing = false;
  /** Set between a geometry morph writing its first box and that box being laid out. */
  private geometryTarget: LayoutBox | null = null;

  constructor(
    private readonly host: UiModifierHost,
    private readonly args: SharedElementArgs
  ) {
    this.layer = new MotionLayer(host);
  }

  attach(): void {
    const registry = this.host.shared;
    if (registry === null) {
      return;
    }
    const claim = registry.claim(
      this.args.name,
      this.host.node,
      () => this.yieldName(),
      () => this.unyield()
    );
    this.claimed = claim.box;
    this.yieldPrevious = claim.yieldPrevious;
    if (claim.box !== null) {
      // Said now, during reconciliation, and not from the first layout
      // as the FLIP itself is. `onMorph` exists so an ancestor can lift
      // the morphing element over its neighbours with a `zIndex`, and
      // paint order is sorted *during* layout from that property: a
      // write made from the `onLayout` callback lands after the sort
      // and is not seen until the next frame lays out. Measured in the
      // transitions example on the frame after Back: the card whose
      // background was shrinking from the page still had `zIndex` 0
      // and painted at its tree position, so the card below it, painted
      // later, covered the background for that one frame while the FLIP
      // transform drew it over the whole page. The claim already says a
      // morph is coming, so this is the earliest it can be said, and it
      // gives the raise the same frame the FLIP has.
      this.beginMorph();
    }
    const box = this.host.layoutBox();
    if (box !== null) {
      registry.report(this.args.name, this.host.node, box);
    }
    this.host.onLayout(() => this.handleLayout());
  }

  detach(): void {
    // Whatever this element was replacing must not be left hidden
    // because this one went away before it ever took its place — and
    // whatever was raised for this morph must not be left raised
    // because the morph never finished.
    this.endMorph();
    this.takeOver();
    this.host.shared?.release(this.args.name, this.host.node);
    this.layer.release();
  }

  private beginMorph(): void {
    if (this.morphing) {
      return;
    }
    this.morphing = true;
    // Written here, at the claim, for the reason `onMorph` is told
    // here: `lift` is read while the tree is laid out, and this frame's
    // layout is the one the morph's first frame is drawn from.
    if (this.args.lift !== false) {
      this.host.set('lift', true);
    }
    // An element in flight is scenery, not a target. It is somewhere it
    // does not belong, it is there for a few hundred milliseconds, and
    // for most of that it is larger than its resting self and covering
    // its neighbours: a press that lands on it was aimed at whatever it
    // is passing over. Pressing a second card while the first was still
    // flying home opened the first one again, which is what this stops,
    // and it is why a browser's view-transition pseudo-elements take no
    // pointer events either.
    this.host.set('pointerEvents', 'none');
    this.args.onMorph?.(true);
  }

  private endMorph(): void {
    if (!this.morphing) {
      return;
    }
    this.morphing = false;
    if (this.args.lift !== false) {
      this.host.clear('lift');
    }
    this.host.clear('pointerEvents');
    this.args.onMorph?.(false);
  }

  /**
   * This element is now standing where the one it replaces was, so
   * that one may finally disappear.
   */
  private takeOver(): void {
    const yieldPrevious = this.yieldPrevious;
    this.yieldPrevious = null;
    yieldPrevious?.();
  }

  /**
   * Another node has taken the name. Get out of the way at once.
   *
   * Not an animation: the arriving element is about to be drawn from
   * this element's box, and anything but an instant disappearance puts
   * two of the same thing on screen at the same time.
   */
  private yieldName(): void {
    if (this.yielded) {
      return;
    }
    this.yielded = true;
    // Whatever this element was in the middle of is over: something
    // else holds the name now and this one is about to be invisible.
    // Said before the snap, because the snap is what cancels the
    // animation this morph was waiting on — `animateTo`'s callback
    // fires only for the run that is still current, so a morph
    // interrupted here would never report that it had finished, and
    // the raise (`onMorph`) and the `lift` it asked for would both be
    // left switched on for the life of the element. Visible as a card
    // from an earlier transition painting over the next screen.
    this.endMorph();
    this.layer.snapTo({ ...MOTION_REST, opacity: 0 });
  }

  /**
   * The name has come back, so this element does too.
   *
   * Stepping aside used to be a one-way door, and an interrupted
   * transition walked straight into it. A route change keeps the
   * departing screen alive for the length of its exit, so pressing Back
   * part-way through returns to a screen whose element has already
   * yielded; the arriving element then leaves without anything
   * replacing it, and the only copy left is the invisible one. The
   * picture simply disappeared.
   *
   * A snap rather than a fade, for the reason the yield is a snap: the
   * element it was standing aside for is going away this frame, and
   * anything gradual puts a gap between the two where the picture is
   * half there.
   */
  private unyield(): void {
    if (!this.yielded) {
      return;
    }
    this.yielded = false;
    this.layer.snapTo(MOTION_REST);
  }

  private handleLayout(): void {
    // The **visible** box, not the flow box — the opposite of what
    // `animateLayout` reads, and for the opposite reason. A layout
    // animation must not mistake a scroll for a move, so it watches
    // where a node sits in the flow. A morph is a visual continuation
    // of what a person is looking at: an element halfway down a
    // scrolled list should be picked up from where it appears on
    // screen, not from where it would be if the list were at the top.
    // With an unscrolled list the two are the same, which is exactly
    // why reading the wrong one looked correct for a while.
    const box = this.host.layoutBox();
    if (box === null) {
      return;
    }
    this.host.shared?.report(this.args.name, this.host.node, box);
    this.layer.measure(this.host.flowBox());
    if (this.geometryTarget !== null) {
      // The layout after the geometry override landed: the element is
      // genuinely laid out at the departing element's box now, so the
      // transform that was standing in for it comes off. Both draw the
      // same rectangle, so there is nothing to see at the changeover.
      this.geometryTarget = null;
      this.layer.snapTo(MOTION_REST);
      return;
    }
    const from = this.claimed;
    if (from === null) {
      return;
    }
    // The first layout after arriving: both boxes are known now, so the
    // delta is known, and this is the only frame on which it is worth
    // computing.
    this.claimed = null;
    if (box.width <= 0 || box.height <= 0 || from.width <= 0 || from.height <= 0) {
      // Nothing to morph from or into, so whatever was raised at the
      // claim comes down again.
      this.layer.snapTo(MOTION_REST);
      this.takeOver();
      this.endMorph();
      return;
    }
    const timing = this.timing();
    // FLIP, with the pivot at the node's own centre — which is why the
    // offset is between centres and the scale is a plain ratio of
    // sizes, with nothing else to correct for.
    const scaleX = from.width / box.width;
    const scaleY = from.height / box.height;
    const uniform = this.args.scale === 'uniform';
    const flip: ResolvedMotionState = {
      opacity: this.args.fadeFrom ?? MOTION_REST.opacity,
      x: from.x + from.width / 2 - (box.x + box.width / 2),
      y: from.y + from.height / 2 - (box.y + box.height / 2),
      scaleX,
      scaleY: uniform ? scaleX : scaleY,
      rotate: 0,
      rotateY: 0,
      perspective: 0
    };
    // The transform lands *this* frame — `onLayout` runs after the boxes
    // are final and before anything paints from them — so the element is
    // drawn over the departing one straight away and that one can step
    // aside with nothing in between. The morph itself was announced at
    // the claim (see `attach`), because a raise made in answer to it has
    // to be in this frame's layout, which has already run by now.
    this.layer.snapTo(flip);
    this.takeOver();
    if (this.args.morph === 'geometry') {
      // A geometry morph writes `left`/`top`/`width`/`height`, and this
      // frame's layout has already run. The runtime lays out again
      // before it paints when a layout listener changes layout, so the
      // geometry lands on this same frame and the transform above comes
      // straight off again. It stays for a host that does not, where it
      // covers the frame until the geometry has landed: it draws the
      // element at exactly the box the geometry is about to give it.
      // Hiding the element for that frame instead — which is what this
      // did first — is a frame with neither the departing element nor
      // the arriving one on screen, and it reads as the page flashing
      // through.
      this.morphGeometry(from, box, timing);
      return;
    }
    this.layer.animateTo(MOTION_REST, timing, () => this.endMorph());
  }

  /**
   * A duration by default, not a spring — which is the opposite of what
   * this started as, and a measurement is why.
   *
   * A spring's shape does not change with distance: it covers the same
   * *proportion* of the move in the same time whatever the move is. A
   * `snappy` morph over 676px was measured stepping 14, 44, 62, 69, 71,
   * 68 pixels a frame — half the distance in about 165ms, then the last
   * third at a crawl. A card near the middle of a list has a hundred
   * pixels to travel and that reads as a gentle expansion; the same
   * card near the edge of the screen has six hundred, and the identical
   * curve reads as a jump to the middle followed by a slow settle.
   *
   * A fixed duration spends the same time on the move however far it
   * goes, so the whole path is visible and the eye can follow it. It is
   * also what the browser's own View Transitions do, and why a morph
   * there looks like travel rather than a cut.
   *
   * A spring is still right for a movement that follows a gesture,
   * where the distance is whatever the finger did and there is a real
   * velocity to carry — so `spring` remains available per call site,
   * and naming one still turns the duration off.
   */
  private timing(): MotionTiming {
    const timed = this.args.spring === undefined;
    return {
      spring: this.args.spring,
      duration: timed ? (this.args.duration ?? 'slow') : this.args.duration,
      easing: timed ? (this.args.easing ?? 'standard') : this.args.easing,
      delay: this.args.delay,
      reducedMotion: this.args.reducedMotion
    };
  }

  /**
   * The exact morph: the element's own box animates, so its corners,
   * its border and everything laid out inside it are re-resolved every
   * frame rather than stretched.
   *
   * **It is offsets, not coordinates.** The measured boxes are in the
   * *world*, and `left`/`top` place an element inside its containing
   * block; writing one into the other puts the element wherever its
   * containing block happens to start, which is a bug that looks like a
   * layout bug. So what is animated is the difference between the two
   * boxes, added to whatever the element declared — the same arithmetic
   * `animateLayout` does, and correct whatever the containing block is.
   *
   * The difference is measured in *visible* coordinates while
   * `left`/`top` are pre-scroll, and those agree because a scroll is a
   * constant translation: a delta is the same number in either frame,
   * as long as the arriving element's own scroll offset does not change
   * while the morph runs. It does not — a screen arrives at whatever
   * offset it was restored to and stays there.
   *
   * **The element must place itself with `left`/`top` and size itself
   * with `width`/`height`.** An absolutely positioned element pinned
   * by insets (`left` *and* `right`) has no width of its own to
   * animate, and writing one on top of both is over-constrained: the
   * result depends on which of the three the engine chooses to ignore.
   * That is refused rather than guessed at.
   */
  private morphGeometry(from: LayoutBox, to: LayoutBox, timing: MotionTiming): void {
    const position = this.host.get<string | undefined>('position');
    if (position !== 'absolute' && position !== 'fixed') {
      warnGeometryNeedsPositioning(this.args.name, position, 'position');
      this.layer.snapTo(MOTION_REST);
      this.takeOver();
      this.endMorph();
      return;
    }
    const baseLeft = numberOrZero(this.host.get<unknown>('left'));
    const baseTop = numberOrZero(this.host.get<unknown>('top'));
    if (baseLeft === null || baseTop === null) {
      warnGeometryNeedsPositioning(this.args.name, position, 'offsets');
      this.layer.snapTo(MOTION_REST);
      this.takeOver();
      this.endMorph();
      return;
    }
    this.geometryTarget = to;
    const geometry = new GeometryMorph(this.host, {
      left: baseLeft + from.x - to.x,
      top: baseTop + from.y - to.y,
      width: from.width,
      height: from.height
    });
    const targets = { left: baseLeft, top: baseTop, width: to.width, height: to.height };
    let outstanding = 0;
    let settled = 0;
    const done = (): void => {
      settled++;
      if (settled === outstanding) {
        // Back where it belongs: the overrides are dropped rather than
        // left holding the values they arrived at, so the element goes
        // on being laid out by what it declared. Leaving them behind
        // would freeze a card at the size the window happened to be.
        geometry.release();
        this.endMorph();
      }
    };
    for (const field of GEOMETRY_FIELDS) {
      outstanding++;
      const cell = geometry.cell(field);
      const to = targets[field];
      const values =
        timing.spring !== undefined
          ? this.host.spring(cell, to, {
              spring: springIn(motionOf(this.host.node), timing.spring),
              delay: delayIn(motionOf(this.host.node), timing.delay),
              reducedMotion: timing.reducedMotion,
              // Half a pixel is the same pixel on a 1x screen;
              // scheduling frames past it buys a movement nobody can
              // see.
              restDelta: 0.5
            })
          : this.host.animate(cell, to, {
              duration: durationIn(motionOf(this.host.node), timing.duration),
              easing: easingIn(motionOf(this.host.node), timing.easing),
              delay: delayIn(motionOf(this.host.node), timing.delay),
              reducedMotion: timing.reducedMotion
            });
      values.subscribe({ complete: done });
    }
  }
}

const GEOMETRY_FIELDS = ['left', 'top', 'width', 'height'] as const;

type GeometryField = (typeof GEOMETRY_FIELDS)[number];

/**
 * The four numbers a geometry morph drives, written as one override
 * set.
 *
 * Written through `host.set` like every other modifier write, so
 * `release` — and detaching, and the node leaving — all hand the
 * element back exactly what it declared. That matters more here than
 * anywhere else, because what it declared is where the element
 * actually belongs.
 */
class GeometryMorph {
  constructor(
    private readonly host: UiModifierHost,
    private readonly state: Record<GeometryField, number>
  ) {
    this.write();
  }

  cell(field: GeometryField): AnimatedCell<number> {
    // Read and written through closures rather than through `this`,
    // because a cell is a property pair on an object literal and an
    // object literal's `this` is the literal.
    const read = (): number => this.state[field];
    const write = (next: number): void => {
      this.state[field] = next;
      this.write();
    };
    return {
      get value(): number {
        return read();
      },
      set value(next: number) {
        write(next);
      }
    };
  }

  release(): void {
    for (const field of GEOMETRY_FIELDS) {
      this.host.clear(field);
    }
  }

  private write(): void {
    for (const field of GEOMETRY_FIELDS) {
      this.host.set(field, this.state[field]);
    }
  }
}

/** A plain number, or null for a typed length this cannot add pixels to. */
function numberOrZero(value: unknown): number | null {
  if (value === undefined || value === null) {
    return 0;
  }
  return typeof value === 'number' && Number.isFinite(value) ? value : null;
}

let warnedKeyframesSpring = false;

function warnKeyframesSpring(): void {
  if (warnedKeyframesSpring) {
    return;
  }
  warnedKeyframesSpring = true;
  console.warn(
    `motion() was given keyframes and a spring. Keyframes are timed, from stop to stop over a duration, so the ` +
      `spring is not used: give a duration instead.`
  );
}

const warnedGeometry = new Set<string>();

function warnGeometryNeedsPositioning(
  name: string,
  position: string | undefined,
  reason: 'position' | 'offsets'
): void {
  if (warnedGeometry.has(reason)) {
    return;
  }
  warnedGeometry.add(reason);
  if (reason === 'position') {
    console.warn(
      `sharedElement('${name}') asked for morph: 'geometry' on a '${position ?? 'static'}' element, and did ` +
        `nothing. A geometry morph animates left, top, width and height, which place an absolutely positioned ` +
        `element but only offset one in the flow. Position the element, or use the default morph: 'transform'.`
    );
    return;
  }
  console.warn(
    `sharedElement('${name}') asked for morph: 'geometry' on an element whose 'left' or 'top' is a typed length ` +
      `(percent, fr, auto), and did nothing. The morph adds pixels to what the element declared, and there is no ` +
      `pixel value to add to. Give it numeric offsets and a width and height, or use morph: 'transform'.`
  );
}

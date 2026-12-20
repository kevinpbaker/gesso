import { MOTION_REST, type MotionTiming, type ResolvedMotionState } from '../animation/UiMotionState';
import type { UiEasing } from '../animation/UiEasing';
import type { UiDurationToken, UiEasingToken, UiSpringSpec, UiSpringToken } from '../environment/UiMotion';
import { Draggable, type DragOffset, type DraggableOptions } from './drag';
import { MOTION_LAYERS, MotionLayer } from './motion';
import { defineModifier } from './UiModifier';
import type { UiModifierHost } from './UiModifierHost';

/** The way a swipe sends an element off: the edge it leaves by. */
export type SwipeDirection = 'left' | 'right' | 'up' | 'down';

export interface SwipeToDismissOptions {
  /** The edge it leaves by. A drag the other way is resisted, and never dismisses. */
  readonly direction: SwipeDirection;
  /**
   * How far, in pixels, a release has to have carried it to dismiss.
   * Half its own size along the swipe by default.
   */
  readonly distance?: number;
  /**
   * How fast, in pixels a second, a flick has to be going to dismiss
   * whatever the distance. 500 by default.
   */
  readonly velocity?: number;
  /** The spring that brings it back from a swipe short of the threshold. `snappy` by default. */
  readonly spring?: UiSpringToken | UiSpringSpec;
  /** How long its way out takes, on the clock where it is drawn. `normal` by default. */
  readonly duration?: number | UiDurationToken;
  /** The curve of its way out. `accelerate` by default: it is leaving. */
  readonly easing?: UiEasing | UiEasingToken;
  /**
   * Begin a swipe only from the part of it marked `dragHandle(handle)`: a bottom sheet dragged down by the band at its
   * top, whose content scrolls. The whole element still goes. Default: from anywhere on it.
   */
  readonly handle?: string;
  /** Fade it as it goes, to nothing at its own size away: a toast, which has screen left to cross. */
  readonly fade?: boolean;
  /**
   * Told once it is off. Return `false` to keep it after all, and it
   * springs back: a drawer whose owner did not close it.
   */
  readonly onDismiss: () => boolean | void;
  /**
   * Told how far it is along the swipe, in pixels, 0 at rest, as it is
   * dragged, sprung back and sent off: what a drawer dims its page by.
   */
  readonly onSwipe?: (distance: number) => void;
}

/** What a drag the wrong way moves it, per pixel of pointer travel. */
const RESISTANCE = 0.2;
const DEFAULT_VELOCITY = 500;

/**
 * Lets a person swipe an element away: a toast flicked aside, a drawer
 * pushed back to its edge.
 *
 * Built on `draggable`, which follows the pointer; what this adds is the
 * release. Past `distance`, or flicked faster than `velocity`, the
 * element leaves by its edge on the clock where it is drawn (a design
 * tool's slowed and scrubbed play shows it go), and `onDismiss` is told.
 * Short of both, a spring brings it back with the speed the finger left
 * it.
 *
 * It moves the element through a motion layer of its own, so it adds to
 * whatever `motion` the element also has rather than fighting it for
 * the transform: a toast's entrance and its swipe compose.
 */
export const swipeToDismiss = defineModifier<SwipeToDismissOptions>({
  name: 'swipeToDismiss',
  composes: MOTION_LAYERS,
  attach(host, options) {
    const swipe = new SwipeToDismiss(host, options);
    swipes.set(host, swipe);
    host.own(() => {
      swipes.delete(host);
      swipe.detach();
    });
  },
  update(host, options) {
    swipes.get(host)?.setOptions(options);
  }
});

const swipes = new WeakMap<UiModifierHost, SwipeToDismiss>();

class SwipeToDismiss {
  private readonly layer: MotionLayer;
  private readonly drag: Draggable;
  /** Set once a release has sent it off, so a second release cannot. */
  private leaving = false;

  constructor(
    private readonly host: UiModifierHost,
    private options: SwipeToDismissOptions
  ) {
    this.layer = new MotionLayer(host, state => this.options.onSwipe?.(Math.max(0, this.along(state))));
    // The gesture is `draggable`'s; where it puts the element is this layer.
    this.drag = new Draggable(host, this.dragOptions(), {
      at: () => ({ x: this.layer.state.x, y: this.layer.state.y }),
      place: (x, y) => this.place(x, y)
    }).attach();
    this.layer.measure(host.flowBox());
    host.onFlowLayout(() => this.layer.measure(host.flowBox()));
  }

  setOptions(options: SwipeToDismissOptions): void {
    this.options = options;
    this.drag.setOptions(this.dragOptions());
  }

  private dragOptions(): DraggableOptions {
    return {
      axis: this.axis(),
      ...(this.options.handle === undefined ? {} : { handle: this.options.handle }),
      onEnd: dropped => this.release(dropped)
    };
  }

  detach(): void {
    this.layer.release();
  }

  private axis(): 'x' | 'y' {
    return this.options.direction === 'left' || this.options.direction === 'right' ? 'x' : 'y';
  }

  /** +1 when the swipe's edge is the positive way along its axis. */
  private sign(): number {
    return this.options.direction === 'right' || this.options.direction === 'down' ? 1 : -1;
  }

  /** How far along the swipe a state is, in pixels: negative the wrong way. */
  private along(state: { readonly x: number; readonly y: number }): number {
    return (this.axis() === 'x' ? state.x : state.y) * this.sign();
  }

  /** Its own size along the swipe: how far it goes to be off. */
  private extent(): number {
    const box = this.host.flowBox();
    return box === null ? 0 : this.axis() === 'x' ? box.width : box.height;
  }

  private stateAt(along: number): ResolvedMotionState {
    const offset = along * this.sign();
    const extent = this.extent();
    const opacity =
      this.options.fade === true && extent > 0 ? Math.max(0, 1 - Math.max(0, along) / extent) : MOTION_REST.opacity;
    return this.axis() === 'x' ? { ...MOTION_REST, x: offset, opacity } : { ...MOTION_REST, y: offset, opacity };
  }

  private place(x: number, y: number): void {
    if (this.leaving) {
      return;
    }
    const raw = this.along({ x, y });
    // The wrong way, it gives a little and no more, so the element still
    // feels held rather than fixed.
    this.layer.snapTo(this.stateAt(raw < 0 ? raw * RESISTANCE : raw));
  }

  private release(dropped: DragOffset): void {
    if (this.leaving) {
      return;
    }
    const along = this.along(this.layer.state);
    const speed = (this.axis() === 'x' ? (dropped.velocityX ?? 0) : (dropped.velocityY ?? 0)) * this.sign();
    const distance = this.options.distance ?? this.extent() / 2;
    const flung = speed >= (this.options.velocity ?? DEFAULT_VELOCITY);
    if (along > 0 && (along >= distance || flung)) {
      this.leave();
      return;
    }
    this.back(speed * this.sign());
  }

  /** Off by its own edge, on the clock, then told. */
  private leave(): void {
    this.leaving = true;
    const timing: MotionTiming = {
      duration: this.options.duration ?? 'normal',
      easing: this.options.easing ?? 'accelerate'
    };
    const off = this.stateAt(this.extent());
    this.layer.animateTo({ ...off, opacity: this.options.fade === true ? 0 : off.opacity }, timing, () => {
      if (this.options.onDismiss() === false) {
        this.leaving = false;
        this.back(0);
      }
    });
  }

  /** Back to rest on a spring, from the speed the finger left it with. */
  private back(velocity: number): void {
    const channel = this.axis();
    this.layer.animateTo(MOTION_REST, { spring: this.options.spring ?? 'snappy' }, undefined, { [channel]: velocity });
  }
}

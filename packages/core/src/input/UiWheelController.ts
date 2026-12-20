import { UiNodeType } from '../graph/UiNodeType';
import type { UiNode } from '../graph/UiNode';
import { noKeyModifiers, UiEventType, UiWheelDeltaMode, UiWheelEvent, type UiKeyModifiers } from './UiInputEvent';
import type { HitTester } from './UiHitTester';
import { scrollLeaderOf, type ScrollbarThumb } from '../layout/Scrollbars';
import type { UiInputDispatcher } from './UiInputDispatcher';

/**
 * Scroll projection of a scroll container queried by the wheel
 * controller so it can decide how a wheel delta maps onto the
 * container's scroll axis.
 */
export interface ScrollContainerState {
  scrollX: number;
  scrollY: number;
  maxScrollX: number;
  maxScrollY: number;
  /**
   * True when the container lays its children out in a row.
   *
   * The wheel no longer reads this: it asks each axis whether it has
   * room, so a container that overflows both ways takes both deltas.
   * `UiTouchScroller` still reads it to pick the axis a drag and its
   * inertia run along, which is a single-axis model — a two-axis
   * container is panned on whichever axis this names.
   */
  horizontal: boolean;
  /**
   * The visible extent, which is what a page-mode wheel delta means.
   *
   * Optional because a wheel that reports its deltas in pixels — every
   * wheel on Chrome, and every trackpad everywhere — never needs it,
   * and a sink written before page mode existed should not have to
   * grow a field to keep compiling. A page delta with no extent falls
   * back to a screenful of lines.
   */
  viewportWidth?: number;
  viewportHeight?: number;
}

/**
 * A line, in pixels, for a wheel that measures its deltas in lines.
 *
 * There is no API that says what a line is, so this is a choice: one
 * line of default body text, near enough. Firefox reports three of
 * them per notch, which lands close to the distance a notch moves a
 * document there.
 */
const LINE_HEIGHT_PX = 16;

/**
 * Bridges wheel scroll consumption to the layout system. The app
 * layer provides an implementation backed by LayoutEngine (or the
 * scheduler's incremental scroll-only pass); tests use a harness
 * sink. The sink owns clamping and re-layout after a scroll.
 */
export interface ScrollSink {
  containerState(node: UiNode): ScrollContainerState | undefined;
  /**
   * Moves the container, either at once or over time.
   *
   * `behavior` is a hint and defaults to `'instant'`, which is what
   * every caller but the wheel wants and what a sink that does not
   * animate should do with `'smooth'` as well. Animating belongs to
   * the sink rather than to a caller stepping this in a loop: a
   * playground harness sink echoes every write to another thread, and
   * a scrollbar thumb drag reads the offset back on each pointer move,
   * so a caller-driven animation would drive both of those too.
   */
  scrollBy(node: UiNode, dx: number, dy: number, behavior?: UiScrollBehavior): void;
  /**
   * Every scroll container currently laid out, in no order.
   *
   * Only the tree-level question needs this — "does this runtime
   * scroll at all", which is what a touchscreen's `touch-action` has
   * to be set from, since that is latched before the finger lands and
   * there is no position to ask about yet. Optional, so a sink
   * written before this existed still compiles; a sink that omits it
   * is read as scrolling nothing.
   */
  scrollContainers?(): Iterable<UiNode>;
  /** Show the container's scrollbars, as hovering near them or dragging one does. */
  revealScrollbars?(node: UiNode): void;
  /** Geometry of one scrollbar, for dragging its thumb. */
  scrollbar?(node: UiNode, axis: 'x' | 'y'): ScrollbarThumb | null;
}

/** Whether a scroll lands at once or is animated to its destination. */
export type UiScrollBehavior = 'instant' | 'smooth';

/**
 * Which way a wheel at some point would move something in the
 * runtime.
 *
 * Four directions rather than one flag because the interesting case
 * is a container at an edge: a list scrolled to its top has to keep
 * upward wheels away from itself and hand them to the page, and
 * answering "is anything scrollable here" with a single boolean gets
 * that exactly backwards.
 */
export interface UiScrollability {
  up: boolean;
  down: boolean;
  left: boolean;
  right: boolean;
}

/** Nothing under the pointer takes a wheel in any direction. */
const NOTHING_SCROLLABLE: UiScrollability = Object.freeze({
  up: false,
  down: false,
  left: false,
  right: false
});

/** Every direction is kept, which is what containing overscroll means. */
const EVERYTHING_SCROLLABLE: UiScrollability = Object.freeze({
  up: true,
  down: true,
  left: true,
  right: true
});

/**
 * How much remaining range still counts as room to scroll.
 *
 * Offsets are floats — a fractional device pixel ratio and a clamped
 * scroll both produce them — so an exact comparison against the
 * maximum leaves a container permanently a hair off its own edge,
 * claiming room it cannot use. Half a pixel is below anything a
 * person can see move and well above that noise.
 */
const SCROLL_EPSILON = 0.5;

/** Whether an offset can still move in the direction `delta` points. */
export function hasScrollRoom(offset: number, max: number, delta: number): boolean {
  return delta > 0 ? offset < max - SCROLL_EPSILON : offset > SCROLL_EPSILON;
}

/** Whether this node keeps overscroll rather than chaining it outwards. */
/**
 * Whether a node keeps the wheel deltas nothing below it used.
 *
 * Honoured on any node, where CSS's `overscroll-behavior` applies only
 * to scroll containers. The property is how an app says "no wheel over
 * me reaches the page", and the nodes that most need to say it — an
 * app's root, a canvas that pans and zooms on the wheel itself — are
 * the ones that are not scroll containers.
 */
function containsOverscroll(node: UiNode | null): boolean {
  return node !== null && node.getProperty('overscrollBehavior') === 'contain';
}

/** The topmost ancestor of a node — the app root, in a mounted tree. */
function rootOf(node: UiNode): UiNode {
  let current = node;
  while (current.parent !== null) {
    current = current.parent;
  }
  return current;
}

/**
 * Whether this wheel event came from something with detents.
 *
 * Only a notched wheel is worth animating. It delivers one large jump
 * per detent and nothing in between, which is the whole of the problem
 * smooth scrolling solves. A trackpad already delivers a fine-grained
 * inertial stream from the operating system, and animating that would
 * integrate an inertia curve on top of one — a rubbery lag laid over
 * scrolling that was already smooth, which is worse than the jumps.
 *
 * There is no honest way to *ask* what a device is, so this reads the
 * evidence a `WheelEvent` carries and **only smooths on a positive
 * answer**:
 *
 *   - A delta measured in lines or pages is never a precision device.
 *   - `wheelDeltaY` is the legacy field, and a detented wheel reports
 *     it in multiples of 120. A precision device does not.
 *
 * Anything else is treated as precise, so the failure direction is the
 * behaviour that shipped before this existed.
 */
export function isNotchedWheel(deltaMode: UiWheelDeltaMode, wheelDeltaY: number | undefined): boolean {
  if (deltaMode !== UiWheelDeltaMode.Pixel) {
    return true;
  }
  if (wheelDeltaY === undefined) {
    return false;
  }
  const magnitude = Math.abs(wheelDeltaY);
  // Half a detent is not one. This is what keeps a trackpad's small
  // deltas out, since the test below would otherwise read anything
  // near zero as a whole number of detents.
  if (magnitude < NOTCH_WHEEL_DELTA / 2) {
    return false;
  }
  const remainder = magnitude % NOTCH_WHEEL_DELTA;
  return remainder <= NOTCH_TOLERANCE || NOTCH_WHEEL_DELTA - remainder <= NOTCH_TOLERANCE;
}

/** What a detent is worth in the legacy `wheelDelta` field. */
const NOTCH_WHEEL_DELTA = 120;
/**
 * How far off a whole detent still counts as one.
 *
 * An exact multiple is too much to ask, and real hardware said so: the
 * same mouse reports `wheelDeltaY` of exactly -120 on one monitor and
 * **-119** on another, with a `deltaY` of 119.99999642372141 rather
 * than a round number. Chrome scales a wheel delta per display, and
 * the scaled value is truncated on its way into the legacy field. An
 * equality test therefore classified every notch on that display as a
 * precision device and scrolling never smoothed at all.
 *
 * Five percent of a detent, which is far tighter than the gap to
 * anything a trackpad sends and loose enough for that scaling.
 */
const NOTCH_TOLERANCE = 6;

/**
 * Routes wheel input. Dispatches a bubbling Wheel event to the node
 * under the pointer, then, unless the event was defaultPrevented,
 * walks the scroll chain from that node outwards and gives the delta
 * to the first container with room for it. preventDefault() on Wheel
 * therefore opts out of automatic scroll consumption.
 *
 * The returned event says whether anything took the delta, via
 * `consumed`. A shell needs that answer to decide whether to prevent
 * the browser's default: a canvas that prevents unconditionally is a
 * scroll trap on the page around it, and one that never prevents lets
 * a scroll happen twice.
 */
export class UiWheelController {
  constructor(
    private readonly hitTester: HitTester,
    private readonly dispatcher: UiInputDispatcher,
    private readonly scrollSink: ScrollSink,
    /**
     * The tree's root, when the host knows it.
     *
     * Only `scrollsAnything()` needs it, and only to honour an
     * `overscrollBehavior="contain"` root in a tree that has no scroll
     * container to walk up from. Optional so every existing caller
     * still constructs; without it such a root is read as the default.
     */
    private readonly rootNode: (() => UiNode | null) | null = null,
    /** The clock the precise-device memory below reads. Injectable for specs. */
    private readonly now: () => number = () => performance.now(),
    options: UiWheelControllerOptions = {}
  ) {
    this.paced = options.pace === true;
  }

  /** Whether a precision device's steps are paced over frames; see `advance`. */
  private readonly paced: boolean;

  /** A precision device's gesture, by the container it scrolls. */
  private readonly pacing = new Map<UiNode, PacedScroll>();

  /** When the event being routed happened, for the gesture it joins. */
  private eventTime = 0;

  /** The last frame's time, and the display's interval measured from it. */
  private lastFrame: number | undefined;
  private frameInterval = DEFAULT_FRAME_MS;

  /**
   * Until when the wheel is taken to be a precision device whatever an
   * event says. One event can't always tell: Chrome on a Mac reports a
   * trackpad's legacy delta as three times its pixel delta, so a step of
   * 40 pixels reads as a whole detent. A mouse wheel never sends an event
   * that doesn't look notched, so one that doesn't means a trackpad, and
   * every event close behind it (a gesture, and its momentum) is one too.
   */
  private preciseUntil = -Infinity;

  /**
   * Until when the wheel is taken to be a mouse wheel, which a burst of
   * large steps keeps it; see `wheel`.
   */
  private wheelUntil = -Infinity;

  /** When the last wheel event arrived, to tell a step that starts a burst. */
  private lastArrived = -Infinity;

  /**
   * The node the last wheel landed on, or null before any.
   *
   * A wheel is evidence of where the pointer is, and sometimes the
   * only evidence there is: scrolling a page slides a canvas under a
   * cursor that never moved, so no pointer event ever told the
   * runtime it was hovered. A host reporting scrollability falls back
   * to this when nothing is hovered, which is what makes the second
   * wheel of a burst land correctly even though the first could not.
   */
  lastWheelTarget: UiNode | null = null;

  /** Where the last wheel event was, for the latch; see `latched`. */
  private lastX = NaN;
  private lastY = NaN;

  /**
   * The container the wheel last scrolled, for a frame's report of where
   * scrolling put it. Null until the wheel has scrolled something.
   */
  lastScrolled: UiNode | null = null;

  /**
   * The node the last wheel event landed on, while this one belongs to
   * the same gesture: close behind it, with the pointer where it was.
   * Null when it does not, and the point is tested afresh.
   *
   * A browser does the same, latching a wheel gesture to the element its
   * first step landed on, and for the reason it matters here: testing the
   * point asks for bounds that the gesture's own last step may have made
   * out of date. A pinch over a design tool's board scales every name on
   * it, and each step of it filled in the bounds of 1,800 names again,
   * 4 ms, to find what the step before had found.
   */
  private latched(x: number, y: number): UiNode | null {
    const target = this.lastWheelTarget;
    if (
      target === null ||
      this.now() - this.lastArrived > WHEEL_LATCH_MS ||
      Math.abs(x - this.lastX) > WHEEL_LATCH_SLOP ||
      Math.abs(y - this.lastY) > WHEEL_LATCH_SLOP
    ) {
      return null;
    }
    // Still in the application's tree: taken out of it, or never in it (an
    // overlay's layer is beside it), the point is tested.
    const root = this.rootNode?.() ?? null;
    for (let node: UiNode | null = target; node !== null; node = node.parent) {
      if (node === root) {
        return target;
      }
    }
    return null;
  }

  wheel(
    x: number,
    y: number,
    deltaX: number,
    deltaY: number,
    modifiers: UiKeyModifiers = noKeyModifiers(),
    deltaMode: UiWheelDeltaMode = UiWheelDeltaMode.Pixel,
    wheelDeltaY?: number,
    /**
     * When the event happened, on this controller's clock. Pacing
     * predicts from it; without it, the time it arrives stands in.
     */
    at?: number
  ): UiWheelEvent {
    const target = this.latched(x, y) ?? this.hitTester.hitTest(x, y)?.node ?? null;
    this.lastWheelTarget = target;
    this.lastX = x;
    this.lastY = y;
    const event = new UiWheelEvent(UiEventType.Wheel, x, y, deltaX, deltaY, modifiers, deltaMode, wheelDeltaY);
    if (target !== null) {
      this.dispatcher.dispatch(event, target);
    }
    const arrived = this.now();
    // A large step that starts a burst is a wheel's notch whatever its
    // legacy delta says. That delta is the only thing `isNotchedWheel`
    // can read, and it is not always a multiple of 120: drivers, scroll
    // settings and display scaling all change it, and a mouse whose
    // notches fail the test had every one land in a single frame, as a
    // trackpad's step does, while one whose notches pass glided. A
    // trackpad's gesture starts small, as a finger starts moving, so it
    // never starts with one of these and is caught as precise by its
    // first step. A burst that started as a wheel stays one while its
    // steps stay large. Only for an event that carries a legacy delta at
    // all, as every browser's does: a dispatch without one is no
    // evidence of a device, and lands at once, as it always has.
    const large =
      deltaMode === UiWheelDeltaMode.Pixel &&
      wheelDeltaY !== undefined &&
      Math.max(Math.abs(deltaX), Math.abs(deltaY)) >= WHEEL_STEP_PX;
    const startsBurst = arrived - this.lastArrived >= QUIET_BEFORE_NOTCH_MS;
    const wheelLike = isNotchedWheel(deltaMode, wheelDeltaY) || (large && (startsBurst || arrived <= this.wheelUntil));
    const notched = wheelLike && arrived > this.preciseUntil;
    if (notched) {
      this.wheelUntil = arrived + PRECISE_MEMORY_MS;
    } else {
      this.preciseUntil = arrived + PRECISE_MEMORY_MS;
    }
    this.lastArrived = arrived;
    if (!event.defaultPrevented && target !== null) {
      this.eventTime = at ?? arrived;
      this.scrollChain(target, event, deltaX, deltaY, deltaMode, notched);
    }
    return event;
  }

  /**
   * Whether a wheel at this point would move anything, without moving
   * it.
   *
   * The same walk `wheel()` does, stopping short of scrolling. It
   * exists for a shell that has to answer *before* the delta arrives:
   * one driving the runtime across a worker boundary cannot ask
   * synchronously inside a DOM wheel handler, and a touchscreen's
   * `touch-action` has to be set in CSS before the finger lands. Both
   * read this after a pointer move and cache the answer.
   *
   * Application listeners are not consulted — they are not run for a
   * question — so a handler that would call `preventDefault()` on the
   * real event is invisible here. That is a deliberate limit and the
   * safe direction: it can only under-report a trap, never invent one.
   */
  scrollabilityAt(x: number, y: number): UiScrollability {
    return this.scrollabilityOf(this.hitTester.hitTest(x, y)?.node ?? null);
  }

  /**
   * `scrollabilityAt` for a node already in hand.
   *
   * The runtime answers from the hovered node rather than a point,
   * since it has one and re-running a hit test to rediscover it would
   * be the same walk twice. A null node — the pointer over empty
   * space, or never yet moved — scrolls nothing.
   */
  scrollabilityOf(target: UiNode | null): UiScrollability {
    if (target === null) {
      // A root that contains its overscroll says nothing leaves the
      // canvas, and that has to hold before anything has been
      // hovered — otherwise a full-viewport app leaks its first wheel
      // to the page it is mounted in.
      return containsOverscroll(this.rootNode?.() ?? null) ? EVERYTHING_SCROLLABLE : NOTHING_SCROLLABLE;
    }
    let up = false;
    let down = false;
    let left = false;
    let right = false;
    for (let node: UiNode | null = target; node !== null; node = node.parent) {
      const scrolled = scrollLeaderOf(node) ?? node;
      const state = takesWheel(node)
        ? this.gestureState(scrolled, this.scrollSink.containerState(scrolled))
        : undefined;
      if (state !== undefined) {
        left ||= hasScrollRoom(state.scrollX, state.maxScrollX, -1);
        right ||= hasScrollRoom(state.scrollX, state.maxScrollX, 1);
        up ||= hasScrollRoom(state.scrollY, state.maxScrollY, -1);
        down ||= hasScrollRoom(state.scrollY, state.maxScrollY, 1);
      }
      if (containsOverscroll(node)) {
        // Nothing past here can be reached by chaining, so nothing
        // past here is worth reporting — and the contained node keeps
        // every direction whether or not it has room left. Any node,
        // not only a scroll container: see `containsOverscroll`.
        return EVERYTHING_SCROLLABLE;
      }
    }
    if (this.appContainsOverscroll(target)) {
      return EVERYTHING_SCROLLABLE;
    }
    return { up, down, left, right };
  }

  /**
   * Whether anything in the tree scrolls at all.
   *
   * The coarse, position-free form of `scrollabilityAt`, and the only
   * one a touchscreen can use: `touch-action` is latched when the
   * finger lands, so there is no hover position to have asked about
   * and no later moment at which changing it would still count. A
   * runtime with nothing scrollable can hand every gesture to the
   * page; one with a scrollable container anywhere has to keep them,
   * because it cannot know yet where the finger will land.
   */
  scrollsAnything(): boolean {
    if (containsOverscroll(this.rootNode?.() ?? null)) {
      return true;
    }
    for (const node of this.scrollSink.scrollContainers?.() ?? []) {
      const state = this.scrollSink.containerState(node);
      if (state === undefined) {
        continue;
      }
      if (state.maxScrollX > SCROLL_EPSILON || state.maxScrollY > SCROLL_EPSILON) {
        return true;
      }
    }
    return false;
  }

  /**
   * Gives the delta to the first container along the chain with room
   * for it, marking the event consumed when one takes it.
   *
   * "Room" means room in the direction of travel, not room for the
   * whole delta: a container part-way down its range takes a wheel
   * that would overshoot and clamps, which is what a browser does and
   * what keeps a fast flick from jumping out to the page.
   */
  private scrollChain(
    target: UiNode,
    event: UiWheelEvent,
    deltaX: number,
    deltaY: number,
    deltaMode: UiWheelDeltaMode,
    notched: boolean
  ): void {
    for (let node: UiNode | null = target; node !== null; node = node.parent) {
      const scrolled = scrollLeaderOf(node) ?? node;
      const state = takesWheel(node)
        ? this.gestureState(scrolled, this.scrollSink.containerState(scrolled))
        : undefined;
      if (state === undefined) {
        if (containsOverscroll(node)) {
          event.markConsumed();
          return;
        }
        continue;
      }
      // Each axis is asked for separately, because a container may
      // scroll on both. A spreadsheet is the case that found this: its
      // viewport is one ScrollView whose content overflows in both
      // directions, and a container classified as one or the other
      // dropped every horizontal delta on the floor and then found no
      // horizontal container to chain to either. A container that
      // overflows on one axis only is unaffected — the axis it does
      // not scroll has no room, so it is not taken.
      const takesX = deltaX !== 0 && hasScrollRoom(state.scrollX, state.maxScrollX, deltaX);
      const takesY = deltaY !== 0 && hasScrollRoom(state.scrollY, state.maxScrollY, deltaY);
      if (takesX || takesY) {
        this.applyDelta(
          scrolled,
          state,
          takesX ? deltaX : 0,
          takesY ? deltaY : 0,
          deltaMode,
          behaviorFor(scrolled, notched),
          this.paced && !notched
        );
        event.markConsumed();
        return;
      }
      if (containsOverscroll(node)) {
        event.markConsumed();
        return;
      }
    }
    // Nothing had room. The root has the last word on whether the
    // leftover leaves the canvas: by default it does, so a page
    // around an embedded runtime goes on scrolling.
    if (this.appContainsOverscroll(target)) {
      event.markConsumed();
    }
  }

  /**
   * Whether the application's root asked to keep every wheel.
   *
   * Asked of `rootNode` first, because in a mounted app the tree's
   * topmost node is not the application's: the runtime wraps the app
   * in a stack beside its overlay layer, and `contain` set on the app's
   * own root — which is where the property's documentation says to set
   * it — was on a node `rootOf` never reached. A node in the overlay
   * layer is not under the app's root either, so the chain walk alone
   * would miss it too. `rootOf` is kept for a host that passes no
   * root, where the topmost node is the only root there is.
   */
  private appContainsOverscroll(target: UiNode): boolean {
    return containsOverscroll(this.rootNode?.() ?? null) || containsOverscroll(rootOf(target));
  }

  private applyDelta(
    container: UiNode,
    state: ScrollContainerState,
    deltaX: number,
    deltaY: number,
    deltaMode: UiWheelDeltaMode,
    behavior: UiScrollBehavior,
    pace: boolean
  ): void {
    // A page-mode delta means a screenful, and a screenful is a
    // different number on each axis, so each is converted in its own
    // viewport extent rather than one of them borrowing the other's.
    const dx = deltaX === 0 ? 0 : this.toPixels(deltaX, deltaMode, state.viewportWidth);
    const dy = deltaY === 0 ? 0 : this.toPixels(deltaY, deltaMode, state.viewportHeight);
    if (pace) {
      let paced = this.pacing.get(container);
      if (paced === undefined) {
        paced = {
          samples: [],
          totalX: 0,
          totalY: 0,
          baseX: state.scrollX,
          baseY: state.scrollY,
          lastX: state.scrollX,
          lastY: state.scrollY,
          dirX: 0,
          dirY: 0,
          quiet: 0,
          fresh: false,
          fitted: false
        };
        this.pacing.set(container, paced);
      }
      paced.totalX += dx;
      paced.totalY += dy;
      if (dx !== 0) paced.dirX = Math.sign(dx);
      if (dy !== 0) paced.dirY = Math.sign(dy);
      paced.fresh = true;
      paced.samples.push({ t: this.eventTime, x: paced.totalX, y: paced.totalY });
      while (outlived(paced.samples, this.eventTime)) {
        paced.samples.shift();
      }
      // Applied on the next frame: see `advance`.
      this.scrollSink.scrollBy(container, 0, 0, 'instant');
      this.lastScrolled = container;
      return;
    }
    this.scrollSink.scrollBy(container, dx, dy, behavior);
    this.lastScrolled = container;
  }

  /**
   * A container's state as a step should judge it: during a paced gesture,
   * where the steps so far have really taken it, not where the prediction
   * has drawn it. Judged by what's drawn, a flick into the top found no
   * room once the prediction got there first, its last steps were refused,
   * and withdrawing the prediction then moved the list back down off the
   * top.
   */
  private gestureState(container: UiNode, state: ScrollContainerState | undefined): ScrollContainerState | undefined {
    const paced = this.pacing.get(container);
    if (state === undefined || paced === undefined) {
      return state;
    }
    return {
      ...state,
      scrollX: Math.min(Math.max(paced.baseX + paced.totalX, 0), state.maxScrollX),
      scrollY: Math.min(Math.max(paced.baseY + paced.totalY, 0), state.maxScrollY)
    };
  }

  /**
   * Moves each precision-device gesture for one frame. A host that turned
   * pacing on calls this once a frame, with the frame's time, before the
   * frame reads scroll offsets.
   *
   * A trackpad sends on its own clock, not the display's, so a frame
   * comes a varying time after the last step: applied as they arrive, a
   * steady flick moves the page by uneven amounts, which reads as
   * judder. Evening that out by waiting for steps puts the page behind
   * the hand. So this does what a browser does for its own scrolling: it
   * resamples the steps at the frame's time, reading a line fitted through
   * the last `VELOCITY_WINDOW_MS` of them (or the last few, on a slow scroll: see
   * `SLOW_WINDOW_MS`). Frames come out even, and
   * nothing trails.
   *
   * A gesture's first step, with no line yet, goes as it is. Once the
   * steps stop, the page eases over a few frames to exactly where they add
   * up to; a trackpad's momentum slows to nothing first, so there is next
   * to nothing to take up.
   *
   * True while a gesture is still being paced, so the host keeps frames
   * coming until it has settled.
   */
  advance(time?: number): boolean {
    if (time !== undefined) {
      if (this.lastFrame !== undefined) {
        const gap = time - this.lastFrame;
        if (gap > 3 && gap < 50) {
          this.frameInterval += 0.2 * (gap - this.frameInterval);
        }
      }
      this.lastFrame = time;
    }
    for (const [container, paced] of this.pacing) {
      paced.quiet = paced.fresh ? 0 : paced.quiet + 1;
      paced.fresh = false;
      let x = paced.totalX;
      let y = paced.totalY;
      const samples = paced.samples;
      const last = samples[samples.length - 1];
      const first = samples[0];
      const since = time === undefined || last === undefined ? -1 : time - last.t;
      // A line through the window's steps, read a little before the frame.
      // A Mac trackpad reaches the page as whole pixels at uneven times (13,
      // 11, 21, 11, 15 on a steady flick, 6 to 13 ms apart): a velocity read
      // off the last two or three steps carried all of that into the frames,
      // which moved 2.5, 1, 0, 3 on a slow scroll. Fitted, the rounding and
      // the uneven timing average out.
      //
      // Read `RESAMPLE_MS` before the frame rather than at it, as a browser
      // resamples its own scrolling: a step reaches the page 6 to 14 ms
      // after it happened, so a line read at the frame is a guess past every
      // step there is, and on a fast flick the guesses went 66, 19, 88, 140
      // pixels a frame. Read earlier, the line runs through steps that have
      // arrived, and the page is still no further behind the hand than steps
      // applied as they come.
      const at = time === undefined ? undefined : time - RESAMPLE_MS;
      // Only on one clock, and only while the steps are recent: a time
      // that doesn't fit is a host that didn't say when, and goes exact.
      if (
        at !== undefined &&
        last !== undefined &&
        first !== undefined &&
        since >= -1 &&
        at - last.t < staleAfter(samples) &&
        samples.length >= MIN_FIT_STEPS &&
        last.t - first.t >= 2
      ) {
        let meanT = 0;
        let meanX = 0;
        let meanY = 0;
        for (const sample of samples) {
          meanT += sample.t;
          meanX += sample.x;
          meanY += sample.y;
        }
        meanT /= samples.length;
        meanX /= samples.length;
        meanY /= samples.length;
        let varT = 0;
        let covX = 0;
        let covY = 0;
        for (const sample of samples) {
          const dt = sample.t - meanT;
          varT += dt * dt;
          covX += dt * (sample.x - meanX);
          covY += dt * (sample.y - meanY);
        }
        x = meanX + (covX / varT) * (at - meanT);
        y = meanY + (covY / varT) * (at - meanT);
        paced.fitted = true;
      } else if (paced.fitted) {
        // The steps have stopped: the line is let go of over a few frames
        // rather than at once, which would be the very jump it smoothed.
        const drawnX = paced.lastX - paced.baseX;
        const drawnY = paced.lastY - paced.baseY;
        x = Math.abs(x - drawnX) < SETTLED_PX ? x : drawnX + (x - drawnX) * SETTLE_RATE;
        y = Math.abs(y - drawnY) < SETTLED_PX ? y : drawnY + (y - drawnY) * SETTLE_RATE;
      }
      // Where the container goes: where the gesture started, plus the
      // steps (and the prediction), clamped to its range. A position, not
      // a running total of what was applied: at an edge a step that can't
      // move the list moves nothing, and withdrawing a prediction that
      // reached past the edge has nothing to take back, so the list stays
      // against it rather than springing off and back.
      const state = this.scrollSink.containerState(container);
      if (state === undefined) {
        this.pacing.delete(container);
        continue;
      }
      // Something else moved it since the last frame (a key, a scrollbar,
      // a caret being revealed): the gesture carries on from there rather
      // than putting it back.
      paced.baseX += state.scrollX - paced.lastX;
      paced.baseY += state.scrollY - paced.lastY;
      // A gesture pushed past an edge starts again from it, so turning
      // back moves at once instead of first unwinding the overshoot.
      paced.baseX = Math.min(Math.max(paced.baseX, -paced.totalX), state.maxScrollX - paced.totalX);
      paced.baseY = Math.min(Math.max(paced.baseY, -paced.totalY), state.maxScrollY - paced.totalY);
      let toX = Math.min(Math.max(paced.baseX + x, 0), state.maxScrollX);
      let toY = Math.min(Math.max(paced.baseY + y, 0), state.maxScrollY);
      // Never back against the way the latest step went: a prediction that
      // ran ahead holds there until the steps catch it up, and if they
      // stop first, it stays, a few pixels on, rather than pulling back,
      // which the eye sees as a spring.
      if (paced.dirX !== 0 && Math.sign(toX - state.scrollX) === -paced.dirX) {
        toX = state.scrollX;
        paced.baseX = toX - paced.totalX;
      }
      if (paced.dirY !== 0 && Math.sign(toY - state.scrollY) === -paced.dirY) {
        toY = state.scrollY;
        paced.baseY = toY - paced.totalY;
      }
      const dx = toX - state.scrollX;
      const dy = toY - state.scrollY;
      if (dx !== 0 || dy !== 0) {
        this.scrollSink.scrollBy(container, dx, dy, 'instant');
      }
      paced.lastX = toX;
      paced.lastY = toY;
      const settled =
        toX === Math.min(Math.max(paced.baseX + paced.totalX, 0), state.maxScrollX) &&
        toY === Math.min(Math.max(paced.baseY + paced.totalY, 0), state.maxScrollY);
      // Over once the steps are stale, not after a count of frames: a slow
      // scroll's steps come 20 ms apart, two frames at 165 Hz were less, and
      // each step began a gesture of its own and went unfitted.
      if (settled && paced.quiet >= QUIET_FRAMES && (since < 0 || since >= endsAfter(samples))) {
        this.pacing.delete(container);
      }
    }
    return this.pacing.size > 0;
  }

  /**
   * A wheel delta in whatever unit it arrived in, as pixels.
   *
   * A `WheelEvent`'s delta is only a distance when `deltaMode` is
   * `Pixel`. Chrome reports pixels; Firefox reports **lines**, three
   * per notch, so a delta taken at face value there moves the view
   * three pixels — a scroll that looks broken rather than fast or
   * slow. Page mode exists too, and means a screenful.
   */
  private toPixels(delta: number, mode: UiWheelDeltaMode, extent: number | undefined): number {
    if (mode === UiWheelDeltaMode.Line) {
      return delta * LINE_HEIGHT_PX;
    }
    if (mode === UiWheelDeltaMode.Page) {
      // A screenful, less nothing: this matches paging the scrollbar
      // track, which already moves by exactly one viewport.
      return delta * (extent ?? LINE_HEIGHT_PX * 25);
    }
    return delta;
  }
}

/**
 * Whether this wheel should animate the container it is over.
 *
 * Both halves have to agree: the device has to be one that jumps (as
 * `wheel` decided, from the event and the ones before it), and the
 * container has not to have opted out with `scrollBehavior="instant"`.
 */
function behaviorFor(container: UiNode, notched: boolean): UiScrollBehavior {
  if (container.getProperty('scrollBehavior') === 'instant') {
    return 'instant';
  }
  return notched ? 'smooth' : 'instant';
}

/**
 * Whether the wheel scrolls this node: a scroll container, an
 * editable, which scrolls its own text, or a `scrollWith` follower,
 * whose wheel goes to the node it follows.
 *
 * Only the wheel. A finger on a field places a caret or selects, and a
 * scrollbar drag is found by hit test, so neither asks this.
 */
function takesWheel(node: UiNode): boolean {
  return isScrollContainer(node) || node.type === UiNodeType.EditableText || scrollLeaderOf(node) !== null;
}

/** A ScrollView, or any node with overflow 'scroll' or 'auto'. */
export function isScrollContainer(node: UiNode): boolean {
  if (node.type === UiNodeType.ScrollView) {
    return true;
  }
  const overflow = node.properties.get('overflow');
  return overflow === 'scroll' || overflow === 'auto';
}

/**
 * How long after a precise-looking wheel event the wheel is still taken
 * to be a precision device. Longer than the gap between a trackpad's
 * events, momentum included, and far shorter than it takes to move a
 * hand from a trackpad to a mouse.
 */
const PRECISE_MEMORY_MS = 400;

/**
 * How long a wheel gesture holds its target between steps, in
 * milliseconds; see `latched`. Its steps come a refresh apart, and its
 * momentum as often; a pause longer than this starts a new one.
 */
const WHEEL_LATCH_MS = 250;

/** How far, in pixels, the pointer may move and a wheel step still join the gesture. */
const WHEEL_LATCH_SLOP = 4;

/**
 * The smallest step, in pixels, taken for a wheel's notch on its size
 * alone. A notch is a hundred pixels or more in every browser at its
 * defaults; a trackpad's first step is a few.
 */
const WHEEL_STEP_PX = 50;

/**
 * How long the wheel has to have been still for a step to start a burst.
 * Longer than the gap between a trackpad's events, momentum included, so
 * a large step in the middle of a gesture is never mistaken for a notch.
 */
const QUIET_BEFORE_NOTCH_MS = 150;

export interface UiWheelControllerOptions {
  /**
   * Pace a precision device's steps to the frame instead of applying each
   * as it arrives; the host then calls `advance` once a frame.
   */
  readonly pace?: boolean;
}

/** A precision device's gesture, waiting for frames. */
interface PacedScroll {
  /** Recent steps: when each happened, and the totals it brought them to. */
  readonly samples: { t: number; x: number; y: number }[];
  /** Everything the steps add up to. */
  totalX: number;
  totalY: number;
  /** Where the container was when the gesture began, moved to an edge it ran into. */
  baseX: number;
  baseY: number;
  /** Where the last frame put it, to tell when something else has moved it. */
  lastX: number;
  lastY: number;
  /** The way the latest step went on each axis: the way the gesture is going. */
  dirX: number;
  dirY: number;
  /** Frames in a row with no new step. */
  quiet: number;
  /** Whether a step arrived since the last frame. */
  fresh: boolean;
  /** Whether a frame has been drawn from the fitted line, which is let go of gently. */
  fitted: boolean;
}

/**
 * How far back the steps are fitted: five or six of a trackpad's. Less, and
 * the line follows each step's rounding; more, and it lags a flick that is
 * speeding up or slowing down. Measured on a real flick on a Mac, 48 ms left
 * a sixth of the frame-to-frame variation of the last-few-steps velocity,
 * with no frame standing still and the page no further behind the hand.
 */
const VELOCITY_WINDOW_MS = 48;
/**
 * How far back the steps are fitted when that window holds too few: a slow
 * scroll's. A Mac trackpad moving slowly sends a whole pixel every 35 to 60
 * ms, so `VELOCITY_WINDOW_MS` never held the `MIN_FIT_STEPS` a line needs.
 * Each step then landed as it came, and the page sat still for two or three
 * frames and hopped a pixel, at an uneven 20 Hz, which read as lag. The
 * last `MIN_FIT_STEPS` are kept for as long as this instead, so the line
 * spreads a slow scroll's pixels over the frames between them.
 */
const SLOW_WINDOW_MS = 200;
/**
 * How long after the last step its line is still trusted, at the least: a
 * flick's steps come every 7 to 17 ms. A slower gesture's line is trusted
 * for `STALE_GAPS` of its own gaps between steps, up to `SLOW_STALE_MS`,
 * so it carries the page across the gap to the next step rather than
 * stopping short of it. See `staleAfter`.
 */
const STALE_MS = 40;
/** How many of a gesture's gaps between steps its line outlasts the last step by. */
const STALE_GAPS = 1.5;
/**
 * The longest a line is trusted after the last step, whatever the gaps:
 * steps further apart than this are a hand that has nearly stopped, and land
 * as they come.
 */
const SLOW_STALE_MS = 120;
/**
 * How long before the frame the line is read. Each millisecond is one more
 * of lag and less of a guess: measured on recorded flicks, 12 left the
 * worst frames a third as uneven as reading at the frame, and the page
 * about 11 ms behind the hand, against 15 for steps applied as they come.
 */
const RESAMPLE_MS = 12;
/** Steps a line is fitted through: two are a line through their rounding. */
const MIN_FIT_STEPS = 3;
/** How much of the way to where the steps add up to a frame goes once they stop. */
const SETTLE_RATE = 0.35;
/** Close enough to where the steps add up to, to go the rest at once. */
const SETTLED_PX = 0.25;
/** The display's interval before one has been measured. */
const DEFAULT_FRAME_MS = 1000 / 60;
/** Quiet frames, once settled, after which a gesture is over. */
const QUIET_FRAMES = 2;

/**
 * Whether a gesture's oldest step is past fitting, as of a step at `now`:
 * outside `VELOCITY_WINDOW_MS` while the window holds enough to fit, or
 * outside `SLOW_WINDOW_MS` while it does not. Two are always kept.
 */
function outlived(samples: readonly { t: number }[], now: number): boolean {
  if (samples.length <= 2) {
    return false;
  }
  const age = now - samples[0]!.t;
  return age > SLOW_WINDOW_MS || (age > VELOCITY_WINDOW_MS && samples.length > MIN_FIT_STEPS);
}

/**
 * How long after its last step a gesture is over. A gesture too young to fit
 * waits as long as a slow scroll's line would be trusted: ended at
 * `STALE_MS`, a slow scroll's every step began a gesture of its own, and
 * none lived to hold the steps a line needs.
 */
function endsAfter(samples: readonly { t: number }[]): number {
  return samples.length < MIN_FIT_STEPS ? SLOW_STALE_MS : staleAfter(samples);
}

/**
 * How long after its last step a gesture's line is trusted: `STALE_GAPS`
 * of the mean gap between its steps, no less than `STALE_MS` and no more
 * than `SLOW_STALE_MS`.
 */
function staleAfter(samples: readonly { t: number }[]): number {
  const first = samples[0];
  const last = samples[samples.length - 1];
  if (first === undefined || last === undefined || samples.length < 2) {
    return STALE_MS;
  }
  const gap = (last.t - first.t) / (samples.length - 1);
  return Math.min(Math.max(STALE_GAPS * gap, STALE_MS), SLOW_STALE_MS);
}

import type { UiNode } from '../graph/UiNode';
import {
  MOUSE_POINTER,
  noKeyModifiers,
  UiEventType,
  UiPointerEvent,
  type UiKeyModifiers,
  type UiPointerDevice
} from './UiInputEvent';
import type { HitTester } from './UiHitTester';
import { emulatesTouch } from './UiInteraction';
import { UiInputDispatcher } from './UiInputDispatcher';
import type { GestureInput } from './UiGestureRecognizer';
import type { ScrollSink } from './UiWheelController';
import type { ScrollbarAxis } from '../layout/Scrollbars';

export interface PointerControllerOptions {
  /**
   * Maximum distance (px) a press may travel between pointerdown and
   * pointerup and still count as a Click.
   */
  slop?: number;
  /**
   * The same allowance for a finger.
   *
   * A tap is not a click held still. The contact point moves as the
   * finger flattens and lifts, and four pixels of travel — the mouse
   * allowance — is routinely exceeded by a tap the person considers
   * perfectly stationary. At that threshold a touchscreen loses
   * roughly every other tap, silently: the PointerUp fires and no
   * Click follows it.
   */
  touchSlop?: number;
  /**
   * Optional gesture recognizer fed the press sequence. When a
   * gesture is claimed, Click synthesis is suppressed.
   */
  gestures?: GestureInput;
  /**
   * Invoked after a successful (not defaultPrevented) pointerdown on
   * a node. Applications wire focus-on-press here, e.g. forwarding to
   * a focus manager's `focusOnPress`.
   */
  onPress?: (node: UiNode) => void;
  /**
   * Scrolling backend for scrollbar interaction: dragging a thumb,
   * paging on a track press, and revealing bars as the pointer nears
   * them. Without it scrollbars are display only.
   */
  scrollSink?: ScrollSink;
  /**
   * Invoked when the hovered node changes, after the PointerLeave and
   * PointerEnter events have been dispatched. The layout inspector
   * follows the pointer through this.
   */
  onHoverChange?: (node: UiNode | null) => void;
  /**
   * Invoked on every move with nothing pressed, after hover has
   * followed it: what is under the pointer inside one hovered node can
   * change without the node changing, as when it passes from one
   * disabled chip to the next in a row a press would reach instead.
   */
  onHoverMove?: () => void;
  /**
   * The clock a double click is timed against, in milliseconds.
   * `performance.now` by default; a spec hands in its own.
   */
  now?: () => number;
  /**
   * Default pointer behaviour for editable text: a press places the
   * caret (or selects a word, a line), a drag extends the selection.
   * Applied after the app's listeners, and skipped when the pointerdown
   * was defaultPrevented.
   */
  editing?: {
    isEditable(node: UiNode): boolean;
    /** The field of an editing group a press on none of its fields belongs to; see `UiEditingController.fieldNear`. */
    fieldNear?(target: UiNode, y: number, handlesPress: (node: UiNode) => boolean): UiNode | null;
    /** The text offset under a point in a field, as the field is drawn now; see `UiEditingController.offsetAt`. */
    offsetAt?(node: UiNode, x: number, y: number): number;
    /** Whether that offset is inside the field's selection; see `UiEditingController.isSelected`. */
    isSelected?(node: UiNode, offset: number): boolean;
    /** `offset`, when given, is where the press landed, found before it moved focus. */
    pointerDown(node: UiNode, x: number, y: number, modifiers: UiKeyModifiers, offset?: number): void;
    pointerMove(node: UiNode, x: number, y: number): void;
    pointerUp(): void;
  };
  /**
   * Default pointer behaviour for text nobody types into: a press on
   * it starts a selection, a drag extends it, a press anywhere else
   * clears it. Applied after the app's listeners, on the same terms as
   * `editing`, and never for a press that landed on an editable —
   * that one has its own selection.
   *
   * The drag is fed raw canvas coordinates rather than the pressed
   * node, because a selection is the one gesture that has to cross
   * node boundaries while the press is captured.
   */
  selection?: {
    /** Whether the point is on selected text of the node; see `heldPress`. */
    isSelectedAt?(node: UiNode, x: number, y: number): boolean;
    pointerDown(node: UiNode | null, x: number, y: number, modifiers: UiKeyModifiers): void;
    pointerMove(x: number, y: number): void;
    pointerUp(): void;
    clear(): void;
    /** Whether anything is selected; a drag that selected nothing is not one to scroll for. */
    readonly hasSelection?: boolean;
    /**
     * The pointer moved with nothing pressed. An inline link is a run
     * of a paragraph rather than a node, so its hover cannot come from
     * `onHoverChange`, which fires only when the node changes; the
     * point inside the node is the whole question.
     */
    pointerHover?(node: UiNode | null, x: number, y: number): void;
  };
}

/** A thumb drag in progress. */
interface ScrollbarDrag {
  node: UiNode;
  axis: ScrollbarAxis;
  /** Pointer position along the axis when the drag started. */
  startPointer: number;
  /** Scroll offset when the drag started. */
  startScroll: number;
  /** Scroll offset per pixel of thumb travel. */
  scale: number;
}

/**
 * Routes raw pointer input through the dispatcher.
 *
 * The platform adapter feeds it canvas-space positions; application
 * code never sees browser events.
 *
 * Model:
 *   - Hover: while nothing is pressed, the pointer is hit-tested on
 *     every move. PointerMove bubbles from the hovered node, and
 *     PointerEnter / PointerLeave fire on the subtree boundary when
 *     the hovered node changes (target-only, like mouseenter/leave).
 *   - Press capture: from pointerdown until pointerup/cancel, every
 *     pointer event is routed to the node the press started on, even
 *     when the pointer leaves its box. This keeps drags and releases
 *     owned by the pressed widget.
 *   - Click: synthesized on pointerup when the press stayed within
 *     `slop` px (`touchSlop` for a finger, which never holds as still
 *     as a mouse), pointerdown did not call preventDefault(), and no
 *     gesture recognizer claimed the press.
 *   - pointercancel aborts the press and never produces a Click.
 *   - Contacts: a press is owned by the contact that started it, and
 *     the moves and releases of any other contact are ignored until it
 *     ends. A second finger therefore cannot drag a widget the first
 *     one is holding. Every contact is still *reported* to the gesture
 *     recognizer, which is what a pinch is made of; being refused the
 *     press and being unheard are two different things.
 *   - Context menu: a press of the secondary button alone dispatches
 *     PointerDown and then ContextMenu at the same point, and
 *     establishes no press at all, so nothing is dragged, nothing is
 *     focused and no Click follows the release. A finger asks for the
 *     same thing by holding, which the gesture recognizer answers.
 *   - Selections under a finger: a finger or a pen that lands on
 *     selected text leaves it selected until it lifts or moves on, since
 *     holding there is how a touchscreen asks to copy it. A mouse has a
 *     second button for that, and its press takes the selection at once.
 *   - Touch hover: a finger's hover is dropped when it lifts, because
 *     the finger is no longer anywhere. A mouse keeps its hover.
 *   - Touch emulation: over a `touchEmulation` subtree a mouse is taken
 *     as a finger, as a browser's device mode does. Its moves with
 *     nothing pressed hover nothing there, and a press there is a
 *     finger's from down to up: its slop, its gestures and its hover
 *     dropped when it lifts.
 *   - Scrollbars: a press on a scroll container's thumb starts a drag
 *     that moves the content with the pointer; a press on the track
 *     beside a visible thumb pages one viewport toward the pointer.
 *     Neither reaches the content under the bar. Nearing a bar while
 *     idle reveals it.
 *
 * When a gesture recognizer is supplied it is fed the press sequence
 * and synthesizes LongPress/Pan/Drag through the same dispatcher.
 *
 * The controller is single-press: a pointerdown while already
 * pressing is ignored.
 */
export class UiPointerController {
  /** Whether a node answers a press itself: a click or pointer listener of its own. */
  private handlesPress(node: UiNode): boolean {
    return this.dispatcher
      .listenerTypes(node)
      .some(type => type === UiEventType.Click || type === UiEventType.PointerDown || type === UiEventType.PointerUp);
  }

  private readonly slop: number;
  private readonly touchSlop: number;
  private readonly gestures: GestureInput | null;
  private readonly onPress: ((node: UiNode) => void) | null;
  private readonly scrollSink: ScrollSink | null;
  private readonly onHoverChange: ((node: UiNode | null) => void) | null;
  private readonly onHoverMove: (() => void) | null;
  private readonly editing: PointerControllerOptions['editing'];
  private readonly selection: PointerControllerOptions['selection'];
  private readonly now: () => number;
  /**
   * The last Click, for telling whether the next one makes a pair.
   *
   * Only a Click counts, not a press: a press that became a drag, or
   * was cancelled, is not half of a double click, and a release that
   * followed one would otherwise be read as the second half of it.
   */
  private lastClick: { node: UiNode; x: number; y: number; at: number } | null = null;

  private hoverNode: UiNode | null = null;

  private downTarget: UiNode | null = null;
  private downX = 0;
  private downY = 0;
  private downDefaultPrevented = false;
  /**
   * The contact that owns the press in progress, or null when idle.
   *
   * Everything from the pointerdown to the release is routed by this
   * id. Without it a second finger landing on the canvas mid-drag
   * feeds its own moves to the node the *first* finger pressed, and
   * the drag jumps between the two contacts.
   */
  private activePointer: UiPointerDevice | null = null;

  /**
   * What a finger's press on selected text would do to the caret and the
   * selection, while it may still be a hold for the menu that copies it;
   * null otherwise. Done once the finger lifts as a tap or moves past
   * the slop, and never when the press became a long press.
   */
  private heldPress: (() => void) | null = null;

  private scrollbarDrag: ScrollbarDrag | null = null;

  constructor(
    private readonly hitTester: HitTester,
    private readonly dispatcher: UiInputDispatcher,
    options: PointerControllerOptions = {}
  ) {
    this.slop = options.slop ?? 4;
    this.touchSlop = options.touchSlop ?? 10;
    this.gestures = options.gestures ?? null;
    this.onPress = options.onPress ?? null;
    this.scrollSink = options.scrollSink ?? null;
    this.onHoverChange = options.onHoverChange ?? null;
    this.onHoverMove = options.onHoverMove ?? null;
    this.editing = options.editing;
    this.selection = options.selection;
    this.now = options.now ?? defaultClock;
  }

  /** The node currently under the pointer, or null over empty space. */
  /** Where the pointer was last seen, in canvas space; null before it has been. */
  get position(): { readonly x: number; readonly y: number } | null {
    return this.lastPosition;
  }

  private lastPosition: { x: number; y: number } | null = null;
  /**
   * The device and keys of the last move that hovered, for `refreshHover`;
   * null before one, during a touch, and after a finger lifted.
   */
  private resting: { modifiers: UiKeyModifiers; pointer: UiPointerDevice } | null = null;
  /** Whether the last hover hit was on a scrollbar; see `overScrollbar`. */
  private hoverOnScrollbar = false;
  /** The pressed node and its ancestors when the press began, deepest first. */
  private downPath: UiNode[] = [];

  get hoveredNode(): UiNode | null {
    return this.hoverNode;
  }

  /** The node the current press started on, or null when idle. */
  get pressedNode(): UiNode | null {
    return this.downTarget;
  }

  /**
   * The press under way when it is dragging out a text selection, in a
   * field or across the canvas's text, with the node it started on and
   * where the pointer last was; null otherwise. What edge auto-scrolling
   * follows: see `UiSelectionAutoScroller`.
   */
  get selectionDrag(): { readonly node: UiNode; readonly x: number; readonly y: number } | null {
    if (!this.selecting || this.downTarget === null || this.lastPosition === null) {
      return null;
    }
    return { node: this.captured(), x: this.lastPosition.x, y: this.lastPosition.y };
  }

  /**
   * Extends the selection to where the pointer is again, without a
   * pointer event: the content under a still pointer moved, because a
   * container scrolled under it.
   */
  repeatSelectionMove(): void {
    const drag = this.selectionDrag;
    if (drag !== null) {
      this.extendSelection(drag.node, drag.x, drag.y);
    }
  }

  /** Whether the press's moves are extending a selection; see `selectionDrag`. */
  private selecting = false;

  private extendSelection(captured: UiNode, x: number, y: number): void {
    if (this.editing !== undefined && this.editing.isEditable(captured)) {
      this.editing.pointerMove(captured, x, y);
      this.selecting = true;
    } else if (!this.downDefaultPrevented && this.selection !== undefined) {
      // A press the app cancelled started no selection, so the moves
      // after it are not extending one either.
      this.selection.pointerMove(x, y);
      this.selecting = this.selection.hasSelection ?? true;
    } else {
      this.selecting = false;
    }
  }

  /**
   * Where the press's events go: the node it started on, or, once that
   * has been taken out of the tree, the nearest of its ancestors at the
   * time that is still in it. A row of a virtual list that scrolls out
   * of view in the middle of a drag-select is unmounted, and without
   * this the rest of the drag went to a node nothing could hear from;
   * the list it was in, and whoever is listening above it, still are.
   */
  private captured(): UiNode {
    return nearestIn(this.downPath) ?? this.downTarget!;
  }

  /** The scroll container whose thumb is being dragged, or null. */
  get draggingScrollbarOf(): UiNode | null {
    return this.scrollbarDrag?.node ?? null;
  }

  /**
   * Whether the pointer is on a scrollbar, or dragging a thumb: the arrow
   * is shown there whatever the content under the bar asks for, as over a
   * native scrollbar. A hit on a bar is its scroll container's, so the
   * cursor set above that (an editor's I-beam) was shown over the thumb.
   */
  get overScrollbar(): boolean {
    return this.scrollbarDrag !== null || this.hoverOnScrollbar;
  }

  /**
   * Pointer press. Hit-tests at the point, establishes hover, and
   * dispatches PointerDown to the pressed node. Subsequent moves and
   * the up are routed to that node until release.
   */
  pointerDown(
    x: number,
    y: number,
    buttons = 1,
    modifiers: UiKeyModifiers = noKeyModifiers(),
    device: UiPointerDevice = MOUSE_POINTER,
    /** How hard the contact presses, 0 to 1, when the platform says (`UiPointerEvent.pressure`). */
    pressure?: number,
    /** When the press was made (`UiPointerEvent.at`). */
    at?: number
  ): UiPointerEvent {
    this.lastPosition = { x, y };
    let pointer = device;
    let event = new UiPointerEvent(UiEventType.PointerDown, x, y, buttons, modifiers, pointer, pressure, at);
    if (this.downTarget !== null || this.scrollbarDrag !== null) {
      // The press stays with the contact that started it. The contact
      // is still reported, because "a second finger landed" is exactly
      // what a pinch is made of, and dropping it here is what
      // left touch input unfinished.
      this.gestures?.contactDown?.(pointer, x, y, this.downTarget, modifiers);
      return event;
    }
    const hit = this.hitTester.hitTest(x, y);
    this.hoverOnScrollbar = hit?.scrollbar !== undefined;
    if (hit?.scrollbar !== undefined && this.scrollSink !== null) {
      this.activePointer = pointer;
      this.pressScrollbar(hit.node, hit.scrollbar.axis, hit.scrollbar.onThumb, x, y);
      return event;
    }
    let target = hit?.node ?? null;
    if (pointer.kind === 'mouse' && emulatesTouch(target)) {
      // A finger, from here to its release.
      pointer = { id: pointer.id, kind: 'touch' };
      event = new UiPointerEvent(UiEventType.PointerDown, x, y, buttons, modifiers, pointer, pressure, at);
    }
    // Read before anything hears of it: what hears the pointer come on, or
    // the press, can take the node out of the tree, and its ancestors with
    // it. The press then goes where the rest of it does (`captured`).
    const path = target === null ? [] : pathOf(target);
    this.updateHover(target, x, y, buttons, modifiers, pointer);
    target = nearestIn(path) ?? target;
    if (target !== null && isSecondaryButton(buttons)) {
      // A right press is a question, not a gesture: it asks what can be
      // done with the node under it. No press is established, so no
      // drag begins, no Click is synthesized on the release and the
      // focus a left press would have taken is left where it was.
      this.dispatcher.dispatch(event, target);
      if (!event.defaultPrevented) {
        // Asked again: the press closes a menu that was open, and the
        // question is about what is under it, as on a desktop, not
        // about the backdrop that took the press.
        const asked = this.hitTester.hitTest(x, y)?.node ?? target;
        this.dispatcher.dispatch(new UiPointerEvent(UiEventType.ContextMenu, x, y, buttons, modifiers, pointer), asked);
      }
      return event;
    }
    this.gestures?.contactDown?.(pointer, x, y, target, modifiers);
    if (target !== null) {
      this.dispatcher.dispatch(event, target);
      this.gestures?.pointerDown(event, target);
      if (!event.defaultPrevented) {
        // A press in a document's margins or between its lines lands on
        // the nearest line, as it does in any editor.
        const field =
          this.editing !== undefined && !this.editing.isEditable(target)
            ? (this.editing.fieldNear?.(target, y, node => this.handlesPress(node)) ?? null)
            : null;
        const pressed = field ?? target;
        // Where in a field's text the press landed is read before the
        // press moves focus: a field that restyles itself on focus (a
        // markdown editor showing its markers) is laid out again by it,
        // and the caret belongs where the press was in what was drawn.
        const editable = this.editing !== undefined && this.editing.isEditable(pressed);
        const offset = editable ? this.editing!.offsetAt?.(pressed, x, y) : undefined;
        const press = (): void => {
          this.onPress?.(pressed);
          if (editable) {
            this.editing!.pointerDown(pressed, x, y, modifiers, offset);
            this.selection?.clear();
          } else {
            this.selection?.pointerDown(target, x, y, modifiers);
          }
        };
        const onSelection =
          pointer.kind !== 'mouse' &&
          this.gestures !== null &&
          (editable
            ? offset !== undefined && this.editing!.isSelected?.(pressed, offset) === true
            : this.selection?.isSelectedAt?.(target, x, y) === true);
        if (onSelection) {
          this.heldPress = press;
        } else {
          press();
        }
      }
    } else {
      // A press on empty space drops the selection, as it does on a page.
      this.selection?.pointerDown(null, x, y, modifiers);
    }
    this.downTarget = target;
    this.downPath = path;
    this.downX = x;
    this.downY = y;
    this.downDefaultPrevented = event.defaultPrevented;
    this.activePointer = pointer;
    return event;
  }

  /**
   * Pointer movement. While a press is active the move is routed to
   * the pressed node (capture); otherwise it hit-tests, updates
   * hover enter/leave, and dispatches PointerMove to the hovered
   * node. Returns null when the move lands on empty space.
   */
  pointerMove(
    x: number,
    y: number,
    buttons = 0,
    modifiers: UiKeyModifiers = noKeyModifiers(),
    device: UiPointerDevice = MOUSE_POINTER,
    /** How hard the contact presses, 0 to 1, when the platform says (`UiPointerEvent.pressure`). */
    pressure?: number
  ): UiPointerEvent | null {
    this.lastPosition = { x, y };
    const pointer = this.contactOf(device);
    this.gestures?.contactMove?.(pointer, x, y);
    if (!this.ownsPress(pointer)) {
      return null;
    }
    if (this.scrollbarDrag !== null) {
      this.dragScrollbar(x, y);
      return null;
    }
    if (this.downTarget !== null) {
      const event = new UiPointerEvent(UiEventType.PointerMove, x, y, buttons, modifiers, pointer, pressure);
      const captured = this.captured();
      this.dispatcher.dispatch(event, captured);
      if (!event.defaultPrevented && this.heldPress !== null && !this.gestures!.claimed() && !this.withinSlop(x, y)) {
        // Moving on, so it was no hold: a drag from here, as from any other press.
        this.takeHeldPress();
      }
      this.gestures?.pointerMove(event, captured);
      if (this.heldPress !== null) {
        this.selecting = false;
      } else if (!event.defaultPrevented) {
        this.extendSelection(captured, x, y);
      } else {
        this.selecting = false;
      }
      return event;
    }
    if (this.scrollSink?.revealScrollbars !== undefined) {
      // Nearing a bar shows it, so there is something to grab.
      const zone = this.hitTester.scrollbarZoneAt(x, y);
      if (zone !== null) {
        this.scrollSink.revealScrollbars(zone.node);
      }
    }
    const hit = this.hitTester.hitTest(x, y);
    this.hoverOnScrollbar = hit?.scrollbar !== undefined;
    const target = hit?.node ?? null;
    this.resting = pointer.kind === 'touch' ? null : { modifiers, pointer };
    if (pointer.kind === 'mouse' && emulatesTouch(target)) {
      // A finger that is not touching is nowhere.
      this.updateHover(null, x, y, buttons, modifiers, pointer);
      return null;
    }
    this.updateHover(target, x, y, buttons, modifiers, pointer);
    this.selection?.pointerHover?.(target, x, y);
    this.onHoverMove?.();
    if (target === null) {
      return null;
    }
    const event = new UiPointerEvent(UiEventType.PointerMove, x, y, buttons, modifiers, pointer, pressure);
    this.dispatcher.dispatch(event, target);
    return event;
  }

  /**
   * Hit-tests again where a resting pointer is, after what is under it
   * changed without it moving: an overlay opened or closed, a row moved
   * or scrolled in under it, a node grew. The runtime calls it once a
   * frame.
   *
   * Hover was decided by moves alone, so whatever came or went under a
   * still pointer kept the hover of the last move. A tooltip that closed
   * as the pointer moved onto the button under it left that button with
   * no hover and the arrow cursor, and a button a dialog opened over kept
   * its hover under the dialog, each until the pointer moved again.
   *
   * Nothing is done during a press, which keeps its capture, or once the
   * last contact was a finger, which hovers nothing when lifted.
   */
  refreshHover(): void {
    const at = this.lastPosition;
    const resting = this.resting;
    if (at === null || resting === null || this.downTarget !== null || this.scrollbarDrag !== null) {
      return;
    }
    const hit = this.hitTester.hitTest(at.x, at.y);
    const target = hit?.node ?? null;
    const next = resting.pointer.kind === 'mouse' && emulatesTouch(target) ? null : target;
    if (next === this.hoverNode) {
      return;
    }
    this.hoverOnScrollbar = hit?.scrollbar !== undefined;
    this.updateHover(next, at.x, at.y, 0, resting.modifiers, resting.pointer);
  }

  /**
   * Pointer release. Dispatches PointerUp to the pressed node and,
   * when the press did not travel beyond the slop and was not
   * cancelled via preventDefault on the down, synthesizes a Click on
   * the same node. Returns null when nothing was pressed.
   */
  pointerUp(
    x: number,
    y: number,
    buttons = 0,
    modifiers: UiKeyModifiers = noKeyModifiers(),
    device: UiPointerDevice = MOUSE_POINTER,
    /** How hard the contact presses, 0 to 1, when the platform says (`UiPointerEvent.pressure`). */
    pressure?: number
  ): UiPointerEvent | null {
    const pointer = this.contactOf(device);
    this.gestures?.contactUp?.(pointer);
    if (!this.ownsPress(pointer)) {
      return null;
    }
    if (this.scrollbarDrag !== null) {
      this.dragScrollbar(x, y);
      this.scrollbarDrag = null;
      this.activePointer = null;
      return null;
    }
    if (this.downTarget === null) {
      return null;
    }
    const target = this.captured();
    if (this.gestures?.claimed() !== true) {
      this.takeHeldPress();
    }
    this.heldPress = null;
    const within = this.withinSlop(x, y);
    this.downTarget = null;
    this.selecting = false;
    this.downPath = [];
    this.activePointer = null;
    this.editing?.pointerUp();
    this.selection?.pointerUp();

    const event = new UiPointerEvent(UiEventType.PointerUp, x, y, buttons, modifiers, pointer, pressure);
    this.dispatcher.dispatch(event, target);
    this.gestures?.pointerUp(event, target);

    const gestureClaimed = this.gestures?.claimed() ?? false;
    if (!this.downDefaultPrevented && !gestureClaimed) {
      if (within) {
        const click = new UiPointerEvent(UiEventType.Click, x, y, buttons, modifiers, pointer);
        this.dispatcher.dispatch(click, target);
        this.countClick(target, x, y, buttons, modifiers, pointer);
      } else {
        this.lastClick = null;
      }
    } else {
      this.lastClick = null;
    }
    this.releaseHover(x, y, modifiers, pointer);
    return event;
  }

  /** Whether a point is near enough to where the press began to be the same place for the contact that made it. */
  private withinSlop(x: number, y: number): boolean {
    const slop = this.activePointer?.kind === 'touch' ? this.touchSlop : this.slop;
    return Math.abs(x - this.downX) <= slop && Math.abs(y - this.downY) <= slop;
  }

  /** Does what the press on selected text was held back from; see `heldPress`. */
  private takeHeldPress(): void {
    const press = this.heldPress;
    this.heldPress = null;
    press?.();
  }

  /**
   * Pairs this Click with the one before it, and dispatches a
   * DoubleClick when they make a pair.
   *
   * A pair is two Clicks on the same node within `MULTI_CLICK_MS` and
   * `MULTI_CLICK_SLOP` of each other — the window the editing and
   * selection controllers already use for a word, so a double click
   * means the same thing on a label as it does in a field. The pair is
   * spent once it has fired: a third Click starts the next pair rather
   * than making a second DoubleClick out of the second and third.
   */
  private countClick(
    target: UiNode,
    x: number,
    y: number,
    buttons: number,
    modifiers: UiKeyModifiers,
    pointer: UiPointerDevice
  ): void {
    const now = this.now();
    const last = this.lastClick;
    const paired =
      last !== null &&
      last.node === target &&
      now - last.at <= MULTI_CLICK_MS &&
      Math.abs(last.x - x) <= MULTI_CLICK_SLOP &&
      Math.abs(last.y - y) <= MULTI_CLICK_SLOP;
    if (!paired) {
      this.lastClick = { node: target, x, y, at: now };
      return;
    }
    this.lastClick = null;
    this.dispatcher.dispatch(new UiPointerEvent(UiEventType.DoubleClick, x, y, buttons, modifiers, pointer), target);
  }

  /**
   * Aborts the active press: dispatches PointerCancel to the pressed
   * node and clears press state so no Click is synthesized.
   */
  pointerCancel(device: UiPointerDevice = MOUSE_POINTER): void {
    const pointer = this.contactOf(device);
    this.gestures?.contactUp?.(pointer);
    if (!this.ownsPress(pointer)) {
      return;
    }
    this.scrollbarDrag = null;
    this.heldPress = null;
    this.editing?.pointerUp();
    this.selection?.pointerUp();
    if (this.downTarget === null) {
      this.activePointer = null;
      return;
    }
    const target = this.captured();
    this.downTarget = null;
    this.selecting = false;
    this.downPath = [];
    this.activePointer = null;
    const event = new UiPointerEvent(UiEventType.PointerCancel, this.downX, this.downY, 0, noKeyModifiers(), pointer);
    this.dispatcher.dispatch(event, target);
    this.gestures?.pointerCancel();
    this.releaseHover(this.downX, this.downY, noKeyModifiers(), pointer);
  }

  /**
   * Whether an event from this contact should be acted on.
   *
   * While a press is in flight only the contact that started it is
   * heard; a second finger's moves and releases are dropped. When
   * nothing is pressed every contact is heard, so hover still follows
   * a mouse that never pressed anything.
   */
  private ownsPress(pointer: UiPointerDevice): boolean {
    return this.activePointer === null || this.activePointer.id === pointer.id;
  }

  /** The contact an event is from: the press's own, which an emulated finger's mouse events are part of. */
  private contactOf(device: UiPointerDevice): UiPointerDevice {
    return this.activePointer !== null && this.activePointer.id === device.id ? this.activePointer : device;
  }

  // -------------------------------------------------------------------------
  // Scrollbars
  // -------------------------------------------------------------------------

  /**
   * A press on the thumb starts a drag that maps pointer travel to
   * scroll offset through the thumb's travel range. A press on the
   * track pages one viewport toward the pointer, as classic scrollbars
   * do.
   */
  private pressScrollbar(node: UiNode, axis: ScrollbarAxis, onThumb: boolean, x: number, y: number): void {
    const sink = this.scrollSink!;
    const state = sink.containerState(node);
    const bar = sink.scrollbar?.(node, axis) ?? null;
    if (state === undefined || bar === null) {
      return;
    }
    sink.revealScrollbars?.(node);
    const scroll = axis === 'y' ? state.scrollY : state.scrollX;
    if (onThumb) {
      this.scrollbarDrag = {
        node,
        axis,
        startPointer: axis === 'y' ? y : x,
        startScroll: scroll,
        scale: bar.travel > 0 ? bar.maxScroll / bar.travel : 0
      };
      return;
    }
    // The thumb is in the container's record space; so is the pointer
    // once mapped with toLocal (which is relative to the record origin).
    const local = this.hitTester.toLocal(node, x, y);
    const pointer = axis === 'y' ? local.y : local.x;
    const thumbStartLocal =
      axis === 'y' ? bar.thumb.y - this.recordOrigin(node, 'y') : bar.thumb.x - this.recordOrigin(node, 'x');
    const delta = (pointer < thumbStartLocal ? -1 : 1) * bar.viewport;
    // Animated, for the reason a wheel notch is: pressing the track
    // moves a whole screenful at once, and a screenful arriving
    // instantly gives no sense of which way the content went. A thumb
    // *drag* stays instant and must — it recomputes an absolute target
    // from pointer travel on every move and reads the current offset
    // back, so an animation in flight would have it chasing a position
    // the container is only passing through.
    if (axis === 'y') {
      sink.scrollBy(node, 0, delta, 'smooth');
    } else {
      sink.scrollBy(node, delta, 0, 'smooth');
    }
  }

  /**
   * The record origin along an axis, recovered from toLocal: local
   * coordinates are record coordinates minus the record origin, so
   * mapping the origin itself yields the offset.
   */
  private recordOrigin(node: UiNode, axis: ScrollbarAxis): number {
    const zero = this.hitTester.toLocal(node, 0, 0);
    return axis === 'y' ? -zero.y : -zero.x;
  }

  private dragScrollbar(x: number, y: number): void {
    const drag = this.scrollbarDrag!;
    const sink = this.scrollSink!;
    const state = sink.containerState(drag.node);
    if (state === undefined) {
      return;
    }
    const pointer = drag.axis === 'y' ? y : x;
    const target = drag.startScroll + (pointer - drag.startPointer) * drag.scale;
    const current = drag.axis === 'y' ? state.scrollY : state.scrollX;
    const max = drag.axis === 'y' ? state.maxScrollY : state.maxScrollX;
    const clamped = Math.min(Math.max(target, 0), max);
    if (clamped !== current) {
      if (drag.axis === 'y') {
        sink.scrollBy(drag.node, 0, clamped - current);
      } else {
        sink.scrollBy(drag.node, clamped - current, 0);
      }
    }
    sink.revealScrollbars?.(drag.node);
  }

  // -------------------------------------------------------------------------
  // Hover enter/leave
  // -------------------------------------------------------------------------

  /**
   * Reconciles the hovered node after a hit-test change.
   *
   * Ancestor chains are compared as sets: the nodes present in the
   * previous chain but not the next get PointerLeave, and vice versa
   * for PointerEnter. This yields exactly the subtree boundary
   * between the two hovered nodes (the lowest common ancestor is
   * shared and never fires), matching mouseenter/mouseleave.
   */
  private updateHover(
    next: UiNode | null,
    x: number,
    y: number,
    buttons: number,
    modifiers: UiKeyModifiers,
    pointer: UiPointerDevice
  ): void {
    if (next === this.hoverNode) {
      return;
    }
    const previous = this.hoverNode;
    this.hoverNode = next;

    if (previous !== null) {
      const nextChain = next === null ? new Set<UiNode>() : new Set(this.chain(next));
      for (const node of this.chain(previous)) {
        if (nextChain.has(node)) {
          break;
        }
        this.dispatchBoundary(UiEventType.PointerLeave, node, x, y, buttons, modifiers, pointer);
      }
    }
    if (next !== null) {
      const previousChain = previous === null ? new Set<UiNode>() : new Set(this.chain(previous));
      for (const node of this.chain(next)) {
        if (previousChain.has(node)) {
          break;
        }
        this.dispatchBoundary(UiEventType.PointerEnter, node, x, y, buttons, modifiers, pointer);
      }
    }
    this.onHoverChange?.(next);
  }

  /** The node itself followed by its ancestors, innermost first. */
  private chain(node: UiNode): UiNode[] {
    const chain: UiNode[] = [];
    for (let current: UiNode | null = node; current !== null; current = current.parent) {
      chain.push(current);
    }
    return chain;
  }

  private dispatchBoundary(
    type: UiEventType,
    node: UiNode,
    x: number,
    y: number,
    buttons: number,
    modifiers: UiKeyModifiers,
    pointer: UiPointerDevice
  ): void {
    const event = new UiPointerEvent(type, x, y, buttons, modifiers, pointer);
    this.dispatcher.dispatch(event, node);
  }

  /**
   * Drops hover when the contact that had it has left the surface.
   *
   * A finger stops existing when it lifts. A mouse does not, so its
   * hover survives the release and the node it was released over stays
   * hovered — which is what a mouse user sees and expects.
   *
   * Without this a tap leaves the tapped node hovered for good: every
   * hover affordance in the app stays lit under the last thing touched,
   * and the next tap somewhere else moves the stuck highlight rather
   * than clearing it. It is the most visible thing that goes wrong when
   * a canvas UI meets a touchscreen.
   */
  private releaseHover(x: number, y: number, modifiers: UiKeyModifiers, pointer: UiPointerDevice): void {
    if (pointer.kind !== 'touch') {
      return;
    }
    this.resting = null;
    this.hoverOnScrollbar = false;
    this.updateHover(null, x, y, 0, modifiers, pointer);
  }
}

/**
 * Whether the pressed buttons are the secondary one and nothing else.
 *
 * The DOM's `buttons` bitmask, where 2 is the right button. Read as an
 * exact value rather than a bit test on purpose: a press with the left
 * and right buttons together is a press, and treating it as a menu
 * request would take the drag away from anyone whose hand rests on
 * both.
 */
function isSecondaryButton(buttons: number): boolean {
  return buttons === 2;
}

/** How long, and how far, a second Click may be from the first and still pair with it. */
const MULTI_CLICK_MS = 500;
const MULTI_CLICK_SLOP = 4;

function defaultClock(): number {
  return typeof performance !== 'undefined' ? performance.now() : Date.now();
}

/** A node and its ancestors, deepest first. */
function pathOf(node: UiNode | null): UiNode[] {
  const path: UiNode[] = [];
  for (let at = node; at !== null; at = at.parent) path.push(at);
  return path;
}

/** The first node of a path still in the tree whose root it ends at; null when none is. */
function nearestIn(path: readonly UiNode[]): UiNode | null {
  const root = path[path.length - 1];
  return path.find(node => topOf(node) === root) ?? null;
}

/** The top of the tree a node is in now. */
function topOf(node: UiNode): UiNode {
  let at = node;
  while (at.parent !== null) at = at.parent;
  return at;
}

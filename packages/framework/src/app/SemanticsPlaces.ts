import { type LayoutBox, type UiNode, type UiSemanticsBox, type UiSemanticsScroll } from 'gesso-core';
import { scrollBounds, scrollLeaderOf, type LayoutEngine, type LayoutRecord } from 'gesso-core/internal';

/** What the mirrored places are read from. */
export interface SemanticsPlacesHost {
  engine(): LayoutEngine;
  /** Whether a node has a record the mirror was told about. */
  has(id: string): boolean;
  /** How many records there are. */
  count(): number;
  focused(): UiNode | null;
  root(): UiNode | undefined;
  /** Whether a box in canvas pixels is on screen, or near enough to it. */
  onScreen(box: LayoutBox): boolean;
}

/** How far the scroll containers above a node are scrolled, added up. */
interface Scrolled {
  readonly x: number;
  readonly y: number;
}

/** A node still to be looked at by a walk, and what is carried down to it. */
interface Step {
  readonly node: UiNode;
  /** Every scroll and sticky shift above it: what takes its record to the canvas. */
  readonly dx: number;
  readonly dy: number;
  /** The part of that which is a mirrored container's scroll. */
  readonly sx: number;
  readonly sy: number;
  /** Whether a transform above it draws it somewhere else again. */
  readonly transformed: boolean;
}

const NOT_SCROLLED: Scrolled = { x: 0, y: 0 };
const NO_BOXES: readonly UiSemanticsBox[] = [];
const NO_SCROLLS: readonly UiSemanticsScroll[] = [];

/** The most boxes one slice of the far walk hands over: each is an element's four styles on the main thread. */
const FAR_BOXES = 400;

/**
 * Where the mirrored nodes are, and what the mirror has not been told
 * about it yet.
 *
 * **Places, not boxes.** The elements that stand for scroll containers
 * really scroll, so an assistive technology can ask one to, and so a
 * browser asked to show an element knows what to scroll. What scrolls
 * with a container therefore keeps its place inside it, and a scroll is
 * one number for one element. A node's *place* is its box with the
 * scroll of every mirrored container above it added back, and it is what
 * is remembered and compared: a list scrolled past a hundred rows sends
 * where the list is scrolled to and no rows.
 *
 * A container under a `transform` is left as it was before any of this:
 * its scroll is in its own units and its content is drawn in others. Its
 * element does not scroll, and what is in it is placed by its box.
 */
export class SemanticsPlaces {
  /** The place last sent for each node. */
  private readonly places = new Map<string, LayoutBox>();
  /** The state last sent for each container that has somewhere to scroll. */
  private readonly containers = new Map<string, { readonly node: UiNode; readonly state: UiSemanticsScroll }>();
  /** The far walk under way: what it has still to look at. */
  private far: Step[] | null = null;

  constructor(private readonly host: SemanticsPlacesHost) {}

  /** Whether anything mirrored has somewhere to scroll to. */
  get scrolls(): boolean {
    return this.containers.size > 0;
  }

  /** Whether a far walk has begun and not ended. */
  get farUnderWay(): boolean {
    return this.far !== null;
  }

  clear(): void {
    this.places.clear();
    this.containers.clear();
    this.far = null;
  }

  /**
   * A record that went. Its element went with the place it had, and a
   * node hidden and shown again keeps its id and its place: compared
   * with the old one, its new element would never be given any.
   */
  forget(id: string): void {
    this.places.delete(id);
    this.containers.delete(id);
  }

  /** A container whose element was scrolled by something else: where the app has it is sent again, moved or not. */
  resendScroll(id: string): void {
    const known = this.containers.get(id);
    if (known !== undefined) {
      this.containers.set(id, { node: known.node, state: { ...known.state, x: Number.NaN } });
    }
  }

  /**
   * The containers that scrolled, or whose content changed size, since
   * the last call.
   */
  collectScrolls(): readonly UiSemanticsScroll[] {
    let changed: UiSemanticsScroll[] | null = null;
    for (const node of this.host.engine().scrollContainers()) {
      const known = this.containers.get(node.id);
      const state = this.scrollOf(node);
      if (state === null) {
        if (known !== undefined) {
          this.containers.delete(node.id);
          const rec = this.host.engine().recordFor(node);
          (changed ??= []).push({ id: node.id, x: 0, y: 0, width: rec?.width ?? 0, height: rec?.height ?? 0 });
        }
        continue;
      }
      const last = known?.state;
      if (
        last !== undefined &&
        last.x === state.x &&
        last.y === state.y &&
        last.width === state.width &&
        last.height === state.height
      ) {
        continue;
      }
      this.containers.set(node.id, { node, state });
      (changed ??= []).push(state);
    }
    return changed ?? NO_SCROLLS;
  }

  /** A node's box when its place is not the one last sent, and remembers it as sent. */
  boxOf(node: UiNode): UiSemanticsBox | null {
    if (!this.host.has(node.id) || this.host.engine().recordFor(node) === undefined) {
      return null;
    }
    const above = this.scrolledAbove(node);
    return this.offer(node.id, this.host.engine().screenBox(node), above.x, above.y);
  }

  /** The focused node's box when its place is not the one last sent. */
  focusedBox(): readonly UiSemanticsBox[] {
    const focused = this.host.focused();
    const box = focused === null ? null : this.boxOf(focused);
    return box === null ? NO_BOXES : [box];
  }

  /**
   * The mirrored nodes whose place differs from the one last sent, and
   * which are on screen.
   *
   * This runs on frames that laid out, and `frameNeedsLayout` counts a
   * transform. Whatever it returns crosses to the shell and is written as
   * four inline styles per element, on the main thread, before the next
   * paint. That is the one per-frame cost this architecture puts back on
   * the thread it exists to keep free, and it was proportional to the
   * whole mounted tree.
   *
   * So it is bounded by the viewport instead. A node out of sight keeps
   * the last place the mirror was told about, and the sweep picks it up
   * again on the frame it comes back, because what it is compared against
   * is still the stale one. What is out of sight inside a scroll container
   * has a later turn of its own (`sweepFar`), because there it matters: a
   * screen reader asks the browser to scroll to it by where its element
   * is. The focused node is always included whether or not it is on
   * screen: the focus ring is drawn from its rectangle, and focus moving
   * to something off screen is answered by `scrollIntoView`, whose own
   * frame reports it.
   *
   * Ids that have left the tree are dropped here rather than tracked,
   * since a removal patch has already told the mirror about them.
   *
   * **Found by walking what is on screen, not by checking everything.**
   * Bounding what was sent still computed every node's box to find out
   * whether it was on screen: a 5,000-line document has three thousand
   * fields, and the sweep cost 4 to 24 ms of every keystroke. The walk
   * goes down from the root carrying the scroll and sticky offsets that
   * `visibleBox` adds up per node, and passes over any subtree whose
   * bounds (the hit tester's, see `subtreeBoundsFor`) are off screen.
   * A node it passes over is one this skipped before anyway. Below a
   * `transform` the walk asks `screenBox` instead, which carries the
   * box through it.
   */
  sweep(): UiSemanticsBox[] {
    const engine = this.host.engine();
    const changed: UiSemanticsBox[] = [];
    const focused = this.host.focused();
    let focusedSeen = false;
    const root = this.host.root();
    if (root !== undefined) {
      // Fills the bounds for every record, if anything moved since.
      engine.subtreeBoundsFor(root);
      const stack: Step[] = [{ node: root, dx: 0, dy: 0, sx: 0, sy: 0, transformed: false }];
      while (stack.length > 0) {
        const step = stack.pop()!;
        const { node } = step;
        const rec = engine.recordFor(node);
        if (rec !== undefined && node !== focused) {
          // Under a transform the offsets carried down are not the whole
          // story: a panned, zoomed map draws a card far from its record.
          // Its subtree's bounds are projected through every transform
          // above it, and a subtree none of which is on screen is passed
          // over whole, as it is outside a transform: a design tool's
          // board of hundreds of frames under one camera walked every
          // node of every frame on every step of a pan.
          const reach = step.transformed
            ? engine.screenBounds(node)
            : rec.boundsUnbounded
              ? null
              : {
                  x: rec.boundsMinX + step.dx + rec.stickyOffsetX,
                  y: rec.boundsMinY + step.dy + rec.stickyOffsetY,
                  width: rec.boundsMaxX - rec.boundsMinX,
                  height: rec.boundsMaxY - rec.boundsMinY
                };
          if (reach !== null && !this.host.onScreen(reach)) {
            // Left where it was, deliberately: `places` is what the
            // mirror has been told, and leaving the two in step is what
            // makes the box arrive on the frame this node returns.
            continue;
          }
        }
        if (rec !== undefined && this.host.has(node.id)) {
          const box = this.boxAt(step, rec);
          if (node === focused) {
            focusedSeen = true;
          }
          if (node === focused || this.host.onScreen(box)) {
            const sent = this.offer(node.id, box, step.sx, step.sy);
            if (sent !== null) {
              changed.push(sent);
            }
          }
        }
        // A held subtree is out of view or too small to read, and stays
        // where the mirror was last told it was until it is let go: a
        // board's hundreds of frames are its node alone.
        if (node.hold !== null && !(focused !== null && focused.heldBy === node)) {
          continue;
        }
        this.pushChildren(stack, step, rec);
      }
    }
    // The focused node always, on screen or not: the focus ring is drawn
    // from its rectangle.
    if (!focusedSeen) {
      changed.push(...this.focusedBox());
    }
    if (this.places.size > this.host.count()) {
      for (const id of this.places.keys()) {
        if (!this.host.has(id)) {
          this.forget(id);
        }
      }
    }
    return changed;
  }

  /**
   * A slice of the walk over what is mounted inside the scroll containers
   * and out of sight, handing `send` the places not yet sent. True when
   * there is more to do.
   *
   * An element that was never placed is at its parent's corner, so a
   * browser asked to bring it into view scrolled to the top. It cannot
   * wait for the node to come on screen, since coming on screen is what
   * was asked for. But nothing a person sees depends on it and a page of
   * thousands of nodes takes a while to walk, so it is done in slices
   * between frames once the layout has rested (`BackgroundWork`). A scroll
   * changes no place, so a page is walked once and not again for being
   * read.
   */
  sweepFar(send: (boxes: readonly UiSemanticsBox[]) => void, more: () => boolean): boolean {
    const engine = this.host.engine();
    const stack = (this.far ??= this.farStart());
    const changed: UiSemanticsBox[] = [];
    while (stack.length > 0 && changed.length < FAR_BOXES && more()) {
      const step = stack.pop()!;
      const { node } = step;
      const rec = engine.recordFor(node);
      if (rec !== undefined && this.host.has(node.id)) {
        // Unscrolled, the box is the place: what the container was
        // scrolled by when this walk began has nothing to do with it.
        const sent = this.offer(node.id, this.boxAt(step, rec), step.sx, step.sy);
        if (sent !== null) {
          changed.push(sent);
        }
      }
      // A container inside this one has a start of its own; see `farStart`.
      if (node.hold === null && !this.containers.has(node.id)) {
        this.pushChildren(stack, step, rec);
      }
    }
    if (changed.length > 0) {
      send(changed);
    }
    if (stack.length > 0) {
      return true;
    }
    this.far = null;
    return false;
  }

  /** What is directly inside each container that has somewhere to scroll. */
  private farStart(): Step[] {
    const stack: Step[] = [];
    for (const { node } of this.containers.values()) {
      const rec = this.host.engine().recordFor(node);
      if (rec === undefined || node.hold !== null) {
        continue;
      }
      const box = this.host.engine().screenBox(node);
      const above = this.scrolledAbove(node);
      // The step that would have led here: what takes the record to the box, its own stick apart.
      const dx = box.x - rec.x - rec.stickyOffsetX;
      const dy = box.y - rec.y - rec.stickyOffsetY;
      this.pushChildren(stack, { node, dx, dy, sx: above.x, sy: above.y, transformed: false }, rec);
    }
    return stack;
  }

  private boxAt(step: Step, rec: LayoutRecord): LayoutBox {
    // The engine projects a node under a transform through every one
    // above it, at a walk up per node. A node's own transform is not one
    // of them (see `screenBox`), so a spinner's turning does not move its
    // element every step.
    return step.transformed
      ? this.host.engine().screenBox(step.node)
      : {
          x: rec.x + step.dx + rec.stickyOffsetX,
          y: rec.y + step.dy + rec.stickyOffsetY,
          width: rec.width,
          height: rec.height
        };
  }

  /** Puts a node's children on a walk's stack, last first, so the boxes come out in document order. */
  private pushChildren(stack: Step[], step: Step, rec: LayoutRecord | undefined): void {
    const { node } = step;
    const transformed = step.transformed || hasTransform(node);
    let { dx, dy, sx, sy } = step;
    if (rec !== undefined && !step.transformed) {
      dx += rec.stickyOffsetX - (rec.scrollable ? rec.scrollX : 0);
      dy += rec.stickyOffsetY - (rec.scrollable ? rec.scrollY : 0);
      if (!transformed && this.isMirrored(node, rec)) {
        sx += rec.scrollX - scrollBounds(rec, 'x').min;
        sy += rec.scrollY - scrollBounds(rec, 'y').min;
      }
    }
    for (let child = node.lastChild; child !== null; child = child.previousSibling) {
      stack.push({ node: child, dx, dy, sx, sy, transformed });
    }
  }

  /** What to send for a box at a place not sent yet; null when the mirror has it there. */
  private offer(id: string, box: LayoutBox, sx: number, sy: number): UiSemanticsBox | null {
    const place = { x: box.x + sx, y: box.y + sy, width: box.width, height: box.height };
    const last = this.places.get(id);
    if (last !== undefined && samePlace(last, place)) {
      return null;
    }
    this.places.set(id, place);
    return sx === 0 && sy === 0 ? { id, box } : { id, box, scrolled: { x: sx, y: sy } };
  }

  /** The scroll of the mirrored containers above a node, as the walks carry it down. */
  private scrolledAbove(node: UiNode): Scrolled {
    let x = 0;
    let y = 0;
    for (let above = node.parent; above !== null; above = above.parent) {
      if (hasTransform(above)) {
        // Nothing at or below it counts; see `pushChildren`.
        x = 0;
        y = 0;
        continue;
      }
      const rec = this.host.engine().recordFor(above);
      if (rec !== undefined && this.isMirrored(above, rec)) {
        x += rec.scrollX - scrollBounds(rec, 'x').min;
        y += rec.scrollY - scrollBounds(rec, 'y').min;
      }
    }
    return x === 0 && y === 0 ? NOT_SCROLLED : { x, y };
  }

  /** Whether a node's element scrolls, given that no transform draws it elsewhere. */
  private isMirrored(node: UiNode, rec: LayoutRecord): boolean {
    return rec.scrollable && this.host.has(node.id) && scrollLeaderOf(node) === null;
  }

  /** What a container's element needs to know; null for one with nowhere to scroll, or whose element doesn't. */
  private scrollOf(node: UiNode): UiSemanticsScroll | null {
    const rec = this.host.engine().recordFor(node);
    if (rec === undefined || !this.isMirrored(node, rec)) {
      return null;
    }
    const across = scrollBounds(rec, 'x');
    const down = scrollBounds(rec, 'y');
    const rangeX = across.max - across.min;
    const rangeY = down.max - down.min;
    // Less than a pixel is a rounding error and nothing to scroll to.
    if ((rangeX < 1 && rangeY < 1) || drawnElsewhere(node)) {
      return null;
    }
    return {
      id: node.id,
      x: rec.scrollX - across.min,
      y: rec.scrollY - down.min,
      width: rec.width + rangeX,
      height: rec.height + rangeY
    };
  }
}

function hasTransform(node: UiNode): boolean {
  const own = node.properties.get('transform');
  return typeof own === 'object' && own !== null;
}

/** Whether a node or anything above it is transformed. */
function drawnElsewhere(node: UiNode): boolean {
  for (let current: UiNode | null = node; current !== null; current = current.parent) {
    if (hasTransform(current)) {
      return true;
    }
  }
  return false;
}

/** To a hundredth of a pixel: adding a scroll back to what it was taken from leaves a rounding error. */
function samePlace(a: LayoutBox, b: LayoutBox): boolean {
  return (
    Math.abs(a.x - b.x) < 0.01 &&
    Math.abs(a.y - b.y) < 0.01 &&
    Math.abs(a.width - b.width) < 0.01 &&
    Math.abs(a.height - b.height) < 0.01
  );
}

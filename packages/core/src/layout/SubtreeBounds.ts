import { UiNodeType } from '../graph/UiNodeType';
import type { UiNode } from '../graph/UiNode';
import type { LayoutRecord } from './LayoutRecord';
import { transformPointsOut } from './LayoutTransform';
import { normalizeHitSlop, type UiHitSlop } from '../properties/UiPropertyValues';

/**
 * A conservative box around everything in a subtree that could take a
 * point, in the coordinate space that subtree's own record lives in.
 *
 * Hit testing descends into every child of a non-clipping node,
 * because a child is free to paint outside its parent; a list of a
 * thousand rows is therefore descended into a thousand times for a
 * point inside exactly one of them. These bounds are what lets the
 * walk pass a subtree over: the point is outside the box, so nothing
 * inside the subtree can hold it.
 *
 * The one rule that matters is that the box is never smaller than the
 * true hit area. Too large costs a descent that finds nothing, which
 * is the behaviour hit testing had before these existed. Too small
 * loses a click, silently, at a position where something is plainly
 * drawn. So anything a bottom-up union cannot honestly summarise is
 * left `boundsUnbounded` instead of approximated, and that flag is
 * carried up to every ancestor whose union included it.
 *
 * This is the read view of five fields that live on `LayoutRecord`
 * itself. They are flat scalars, and not a box object hanging off the
 * record, for the reason every other number on a record is one: they
 * are filled by a walk of the whole tree, and an extra object a node
 * is an extra pointer to chase on a walk that is memory bound before
 * it is anything else.
 */
export interface SubtreeBounds {
  readonly boundsMinX: number;
  readonly boundsMinY: number;
  readonly boundsMaxX: number;
  readonly boundsMaxY: number;
  /**
   * True when the box says nothing and the subtree has to be descended
   * into. It starts true so a record nobody has filled in yet, one
   * outside the walked tree above all, is never trusted.
   */
  readonly boundsUnbounded: boolean;
}

/**
 * Fills in the subtree bounds of every record under `root`, bottom up.
 *
 * The traversal mirrors the hit tester's exactly, `paintOrder` and
 * transparent fragments included, so the set of nodes a box covers is
 * the set of nodes the descent it replaces would have reached.
 */
export function fillSubtreeBounds(root: UiNode, records: ReadonlyMap<UiNode, LayoutRecord>): void {
  fillNode(root, records);
}

/**
 * Fills in the bounds again where the tree changed, and nowhere else:
 * every node in `moved` (its box written, its children changed, its
 * transform changed) and every ancestor of one, from the bounds their
 * children already hold; and every node in `shifted`, a subtree whose
 * boxes all moved together, from the bottom up.
 *
 * A box that did not move, under nodes none of which moved, has the
 * bounds it had: each is in its own record's space, which nothing
 * above it touches, a transform included. Filling the whole tree again
 * for any change was what a design tool's board paid on every step of
 * a pan or a pinch: its camera's transform, or a zoom readout's text,
 * threw away the bounds of hundreds of screens, and the 9 ms walk to
 * fill them in again came before the hit test the wheel needs.
 *
 * Each node is filled once, deepest first, so an ancestor reads its
 * children after any of them that changed.
 */
export function refreshSubtreeBounds(
  moved: Iterable<UiNode>,
  shifted: Iterable<UiNode>,
  root: UiNode,
  records: ReadonlyMap<UiNode, LayoutRecord>
): void {
  const depths = new Map<UiNode, number>();
  const starts: UiNode[] = [];
  for (const node of shifted) {
    fillNode(node, records);
    starts.push(node);
  }
  for (const node of moved) {
    starts.push(node);
  }
  for (const node of starts) {
    const path: UiNode[] = [];
    let current: UiNode | null = node;
    let depth = 0;
    for (; current !== null && !depths.has(current); current = current === root ? null : current.parent) {
      path.push(current);
    }
    depth = current === null ? -1 : depths.get(current)!;
    for (let i = path.length - 1; i >= 0; i--) {
      depths.set(path[i]!, ++depth);
    }
  }
  const order = [...depths.keys()].sort((a, b) => depths.get(b)! - depths.get(a)!);
  for (const node of order) {
    refillOne(node, records);
  }
}

/** One node's bounds from its own box and its children's bounds as they stand, as `fillNode` makes them. */
function refillOne(node: UiNode, records: ReadonlyMap<UiNode, LayoutRecord>): void {
  const rec = records.get(node);
  if (rec === undefined) {
    // A fragment: its parent's union reads its children directly.
    return;
  }
  ownBounds(node, rec);
  rec.boundsUnbounded = isUnbounded(node, rec);
  if (!rec.clips) {
    unionChildren(node, rec.paintOrder, records, rec);
  }
  const transform = node.properties.get('transform');
  if (!rec.boundsUnbounded && typeof transform === 'object' && transform !== null) {
    mapThroughTransform(node, rec);
  }
}

/**
 * A node's own box, grown by its `hitSlop`: a press in the slop lands on
 * the node, so a box that left it out would be too small, and the walk
 * would pass the node over for exactly the presses the slop is for.
 */
function ownBounds(node: UiNode, rec: LayoutRecord): void {
  const slop = normalizeHitSlop(node.properties.get('hitSlop') as UiHitSlop | undefined);
  rec.boundsMinX = rec.x - (slop?.left ?? 0);
  rec.boundsMinY = rec.y - (slop?.top ?? 0);
  rec.boundsMaxX = rec.x + rec.width + (slop?.right ?? 0);
  rec.boundsMaxY = rec.y + rec.height + (slop?.bottom ?? 0);
}

function unionChildren(
  parent: UiNode,
  order: UiNode[] | null,
  records: ReadonlyMap<UiNode, LayoutRecord>,
  into: LayoutRecord
): void {
  if (order !== null) {
    for (let i = 0; i < order.length; i++) {
      union(into, records.get(order[i]!) ?? null);
    }
    return;
  }
  for (let child = parent.firstChild; child !== null; child = child.nextSibling) {
    if (child.type === UiNodeType.Fragment) {
      unionChildren(child, null, records, into);
    } else {
      union(into, records.get(child) ?? null);
    }
  }
}

/**
 * A node's bounds, and its whole subtree's on the way there. Returns
 * null for a node with no record, a fragment above all, which has
 * nothing of its own to contribute to its parent's box.
 */
function fillNode(node: UiNode, records: ReadonlyMap<UiNode, LayoutRecord>): LayoutRecord | null {
  const rec = records.get(node);
  if (rec === undefined) {
    return null;
  }
  ownBounds(node, rec);
  rec.boundsUnbounded = isUnbounded(node, rec);
  // A clipping node rejects a point outside its own box before it
  // looks at a single child, so its box is the whole answer and a
  // descendant that reaches past it changes nothing. That is also
  // where an unbounded descendant stops propagating: whatever a
  // sticky node inside the clip does, the clip still holds.
  //
  // The children are filled in either way, because the descent that
  // does happen inside the clip consults them.
  fillChildren(node, rec.paintOrder, records, rec.clips ? null : rec);
  // A transformed node's box and its children's are in the space the
  // transform moves them out of; carried through it, the box around
  // the four corners is in its parent's, where the hit tester and the
  // semantics walk compare it.
  const transform = node.properties.get('transform');
  if (!rec.boundsUnbounded && typeof transform === 'object' && transform !== null) {
    mapThroughTransform(node, rec);
  }
  return rec;
}

/**
 * A transformed node's bounds, carried out through its transform: the
 * box around where its corners land. Never smaller than what is drawn,
 * because a box's image under any affine transform is inside the box
 * around its corners' images; larger only by a rotation's corners.
 */
function mapThroughTransform(node: UiNode, rec: LayoutRecord): void {
  const corners = new Float64Array([
    rec.boundsMinX,
    rec.boundsMinY,
    rec.boundsMaxX,
    rec.boundsMinY,
    rec.boundsMaxX,
    rec.boundsMaxY,
    rec.boundsMinX,
    rec.boundsMaxY
  ]);
  transformPointsOut(node, rec, corners);
  rec.boundsMinX = Math.min(corners[0]!, corners[2]!, corners[4]!, corners[6]!);
  rec.boundsMinY = Math.min(corners[1]!, corners[3]!, corners[5]!, corners[7]!);
  rec.boundsMaxX = Math.max(corners[0]!, corners[2]!, corners[4]!, corners[6]!);
  rec.boundsMaxY = Math.max(corners[1]!, corners[3]!, corners[5]!, corners[7]!);
}

function fillChildren(
  parent: UiNode,
  order: UiNode[] | null,
  records: ReadonlyMap<UiNode, LayoutRecord>,
  into: LayoutRecord | null
): void {
  if (order !== null) {
    for (let i = 0; i < order.length; i++) {
      union(into, fillNode(order[i], records));
    }
    return;
  }
  for (let child = parent.firstChild; child !== null; child = child.nextSibling) {
    if (child.type === UiNodeType.Fragment) {
      // Fragments carry no record of their own, so they have no paint
      // order to read and their children belong to whatever box this
      // walk is filling.
      fillChildren(child, null, records, into);
    } else {
      union(into, fillNode(child, records));
    }
  }
}

function union(into: LayoutRecord | null, child: LayoutRecord | null): void {
  if (into === null || child === null) {
    return;
  }
  if (child.boundsUnbounded) {
    into.boundsUnbounded = true;
    return;
  }
  if (child.boundsMinX < into.boundsMinX) {
    into.boundsMinX = child.boundsMinX;
  }
  if (child.boundsMinY < into.boundsMinY) {
    into.boundsMinY = child.boundsMinY;
  }
  if (child.boundsMaxX > into.boundsMaxX) {
    into.boundsMaxX = child.boundsMaxX;
  }
  if (child.boundsMaxY > into.boundsMaxY) {
    into.boundsMaxY = child.boundsMaxY;
  }
}

/**
 * Whether a node's own hit area is something its parent's box cannot
 * describe.
 *
 * A transform was the first case, and is not any more: the hit tester
 * inverts the point into a node's local space before it compares
 * anything, so the box a parent tests the point against has to be in
 * the space the transform moves the node into, and `mapThroughTransform`
 * carries it there. The evidence it was worth doing on: a design tool's
 * board, every frame's name drawn the same size at any zoom by a
 * transform, left every ancestor of every name unbounded, and nothing
 * on the board was ever passed over.
 *
 * Sticky is the case that remains. A sticky node is drawn, and hit, shifted from
 * its record by an offset `applySticky` writes after placement, and
 * the shift moves the node's whole subtree without moving a single
 * box. The shifted box is knowable here, but it is knowable only
 * because the walk runs after layout has settled, and that is a
 * thinner reason than the rule these bounds are held to. Sticky nodes
 * are few, and every one of them sits inside a scroll container, whose
 * clip stops the flag going any further.
 *
 * Anchored nodes are deliberately not on this list. An anchored
 * overlay is re-placed after the pass that moved its anchor, but every
 * such move writes a box, and a written box invalidates these bounds,
 * so the walk that fills them always runs against the boxes an anchor
 * settled on.
 */
function isUnbounded(_node: UiNode, rec: LayoutRecord): boolean {
  return rec.sticky;
}

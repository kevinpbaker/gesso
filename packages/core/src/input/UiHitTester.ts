import { UiNodeType } from '../graph/UiNodeType';
import type { UiNode } from '../graph/UiNode';
import type { LayoutRecord } from '../layout/LayoutRecord';
import type { SubtreeBounds } from '../layout/SubtreeBounds';
import { isNodeHitTestable, isSubtreeInert, pointerEventsOf } from './UiInteraction';
import { UiTransforms, unturnPoint } from '../properties/UiTransform';
import type { UiHitSlop } from '../properties/UiPropertyValues';
import {
  pointInBox,
  scrollbarGrabBox,
  scrollLeaderOf,
  scrollbarThumb,
  scrollbarZoneAt,
  type ScrollbarAxis
} from '../layout/Scrollbars';

/**
 * Read access to layout records for hit testing.
 *
 * LayoutEngine satisfies this structurally. The interface exists so
 * the hit tester is coupled to a geometry projection, not to the
 * concrete engine, and so a future implementation could be fed
 * transferable geometry in a Worker.
 */
export interface HitTestLayoutReader {
  recordFor(node: UiNode): LayoutRecord | undefined;
  /**
   * The nodes asking for `lift`, which are painted in a top layer and
   * so are pressed before anything in the tree.
   *
   * Optional because it is an index rather than a geometry: a reader
   * that does not keep one simply has no top layer, and every node is
   * tested where the tree puts it. `LayoutEngine` keeps one.
   */
  readonly lifted?: ReadonlySet<UiNode>;
  /**
   * A box around everything in a node's subtree that could take a
   * point, in the space the node's own record lives in, so that a
   * subtree the point falls outside of is passed over rather than
   * descended into.
   *
   * Optional for the same reason `lifted` is: a reader that cannot
   * summarise its geometry offers none, and the walk descends into
   * everything, which is what it did before bounds existed. The
   * summary is only ever allowed to be too large, so a reader that
   * offers one changes how long a hit test takes and never what it
   * answers.
   */
  subtreeBoundsFor?(node: UiNode): SubtreeBounds | undefined;
}

export interface UiPoint {
  x: number;
  y: number;
}

/**
 * The result of a successful hit: the topmost node under the point
 * plus the point expressed in that node's local (untransformed,
 * pre-scroll) coordinates.
 */
export interface HitTestResult {
  node: UiNode;
  localX: number;
  localY: number;
  /**
   * Set when the point is on a scroll container's scrollbar: which axis,
   * and whether it is on the thumb (drag) or the track beside it (page).
   * `node` is the container. Only a visible bar, or its thumb, takes the
   * hit; otherwise content underneath wins.
   */
  scrollbar?: { axis: ScrollbarAxis; onThumb: boolean };
}

/**
 * Abstraction over hit testing.
 *
 * The initial implementation is a reverse-paint-order tree walk. It
 * is O(n) in the worst case, and close to the depth of the pointer
 * path in the ordinary one: a subtree whose bounds the point falls
 * outside of is passed over, when the reader offers bounds at all.
 * Later implementations could back this interface with a spatial
 * hash, an R-tree, a grid, or GPU picking without the pointer
 * pipeline changing.
 */
export interface HitTester {
  hitTest(x: number, y: number): HitTestResult | null;
  /** Converts a canvas-space point into a node's local coordinates. */
  toLocal(node: UiNode, x: number, y: number): UiPoint;
  /**
   * The scroll container whose scrollbar band the point is in, visible
   * or not — the pointer controller reveals bars as the pointer nears
   * them. Null away from any bar.
   */
  scrollbarZoneAt(x: number, y: number): { node: UiNode; axis: ScrollbarAxis } | null;
}

/**
 * Affine inverse-transform scratch. Non-allocating hit traversal.
 *
 * Node transforms mirror the renderer's CTM exactly:
 *   world = T(origin) · R(θ) · S(sx, sy) · T(-origin) · local
 * with origin = (record.x + transform.x, record.y + transform.y).
 * The inverse maps a world point back into the node's record space,
 * where its layout box is tested directly. Identity transforms
 * round-trip exactly, so no "is it transformed?" branch is needed.
 */
interface TransformScratch {
  x: number;
  y: number;
}

/**
 * Tree-walking hit tester.
 *
 * Traverses the retained UiNode tree in the inverse of paint order
 * (last child first, because it paints on top), carrying clipping
 * and scroll state implicitly:
 *
 *   - Scroll containers clip to their viewport record rect, then
 *     shift the point by (scrollX, scrollY) before testing
 *     descendants, whose records are pre-scroll content coords.
 *   - Every node applies its affine inverse transform so rotated /
 *     scaled boxes are tested in their own record space.
 *   - Inert subtrees (disabled, pointerEvents:none, invisible,
 *     opacity 0) are skipped entirely; nodes with
 *     hitTestable:false are skipped as candidates but still expose
 *     their children.
 *
 * Descendant tests run before the node itself because children
 * paint on top of the parent's background. No per-node allocations
 * happen on the traversal path; a result object is produced only
 * when a hit is found.
 *
 * The walk descends into a child only when the point is inside the
 * bounds of that child's subtree, which is what stops a list of a
 * thousand rows costing a thousand descents for a point in one of
 * them. Those bounds come from the layout reader and are conservative
 * by construction, so they change how much of the tree is visited and
 * never which node comes back.
 */
export class UiHitTester implements HitTester {
  private readonly point: TransformScratch = { x: 0, y: 0 };
  private readonly result = new HitScratch();
  /** True while answering scrollbarZoneAt: bands count, content does not. */
  private zoneOnly = false;
  /** Root-to-node scratch for toLocal, reused so a pointer drag allocates nothing. */
  private readonly path: UiNode[] = [];
  /** The lifted nodes of the moment, ordered so the last is tried first. */
  private readonly liftedScratch: UiNode[] = [];
  /** True while testing inside a lifted subtree, so it is not skipped again. */
  private inLifted = false;
  /**
   * `pointerEvents` as the node being tested has it, inherited: true
   * under a 'none' that nothing nearer has set back to 'auto'. Such a
   * node is passed over, but its children are still tested, since one
   * of them may say 'auto'.
   */
  private pointerNone = false;
  /** True while answering `hitStack` with `drawn`: a disabled subtree is listed too. */
  private drawnOnly = false;
  /** The node `hitStack` was asked to look `within`, or null to look at the whole tree. */
  private within: UiNode | null = null;
  /** `within` and every node above it up to the root: the only way down to it. */
  private readonly withinPath = new Set<UiNode>();
  /** True while collecting inside `within`, where everything is looked at. */
  private insideWithin = false;

  constructor(
    private layout: HitTestLayoutReader,
    private root: UiNode
  ) {}

  /** The node traversal starts from (normally the layout root). */
  setRoot(root: UiNode): void {
    this.root = root;
  }

  hitTest(x: number, y: number): HitTestResult | null {
    this.result.scrollbar = undefined;
    this.zoneOnly = false;
    // The top layer first: `lift` paints those nodes over the whole
    // tree, and what is drawn last is pressed first.
    if (this.hitTestLifted(x, y) || this.hitTestNode(this.root, x, y)) {
      const result: HitTestResult = { node: this.result.node!, localX: this.result.localX, localY: this.result.localY };
      const scrollbar = this.result.takeScrollbar();
      if (scrollbar !== undefined) {
        result.scrollbar = scrollbar;
      }
      return result;
    }
    return null;
  }

  /**
   * Every hit-testable node under the point, topmost first: the one a
   * press would reach, then each node it is painted over. For the
   * inspector, which answers "why did my click land on this" by naming
   * what lies beneath. Scrollbars are not counted; a press on one is
   * not a press on a node.
   *
   * With `drawn`, a disabled control and what it holds are listed too,
   * though a press passes over them: for a design tool, where a
   * disabled button is still a layer to pick. What sets
   * `pointerEvents: 'none'` or `hitTestable: false` is still passed over
   * (an overlay drawn over everything is no layer to pick), and what is
   * not drawn (`visible: false`, opacity 0) is still left out.
   *
   * With `within`, only that node and what it holds are listed, and
   * nothing else is looked at: the walk goes straight down to it,
   * through the clips, transforms and scrolls above it, as the whole
   * walk would. For a design tool that picks inside one frame of a
   * board of hundreds, which is otherwise every frame's subtree visited
   * on each pointer move and each listed only to be thrown away.
   */
  hitStack(x: number, y: number, options?: { readonly drawn?: boolean; readonly within?: UiNode }): UiNode[] {
    const out: UiNode[] = [];
    this.drawnOnly = options?.drawn === true;
    const within = options?.within ?? null;
    if (within !== null) {
      for (let at: UiNode | null = within; at !== null; at = at === this.root ? null : at.parent) {
        this.withinPath.add(at);
      }
    }
    this.within = within;
    try {
      this.forEachLifted(x, y, (node, px, py) => {
        // A lifted node is looked at when `within` is in it, or it is in `within`.
        const inside = within !== null && !this.withinPath.has(node) && contains(within, node);
        if (within !== null && !inside && !this.withinPath.has(node)) {
          return false;
        }
        this.insideWithin = inside;
        this.inLifted = true;
        this.pointerNone = pointerEventsOf(node.parent) === 'none';
        this.collectNode(node, px, py, out);
        this.pointerNone = false;
        this.inLifted = false;
        this.insideWithin = false;
        return false;
      });
      this.collectNode(this.root, x, y, out);
    } finally {
      this.drawnOnly = false;
      this.within = null;
      this.withinPath.clear();
      this.insideWithin = false;
    }
    return out;
  }

  private collectNode(node: UiNode, x: number, y: number, out: UiNode[]): void {
    if (this.within !== null && !this.insideWithin && !this.withinPath.has(node)) {
      // Not on the way down to `within`, nor in it.
      return;
    }
    if (this.drawnOnly ? !isDrawn(node) : isSubtreeInert(node)) {
      return;
    }
    const outer = this.pointerNone;
    const enters = node === this.within;
    this.pointerNone = this.inheritsNone(node, outer);
    if (enters) {
      this.insideWithin = true;
    }
    try {
      this.collectOwn(node, x, y, out);
    } finally {
      this.pointerNone = outer;
      if (enters) {
        this.insideWithin = false;
      }
    }
  }

  /** Whether a node collected now is listed: anywhere, or only inside `within`. */
  private listed(node: UiNode): boolean {
    return (this.within === null || this.insideWithin) && this.targetable(node);
  }

  private collectOwn(node: UiNode, x: number, y: number, out: UiNode[]): void {
    const rec = this.layout.recordFor(node);
    if (rec === undefined || !this.invertPoint(node, rec, x, y)) {
      return;
    }
    if (rec.lifted && !this.inLifted) {
      // Already collected from the top layer, where it is drawn.
      return;
    }
    const px = this.point.x - rec.stickyOffsetX;
    const py = this.point.y - rec.stickyOffsetY;
    const inside = px >= rec.x && px < rec.x + rec.width && py >= rec.y && py < rec.y + rec.height;
    const reached = inside || inSlop(node, rec, px, py);
    if (rec.clips && !inside) {
      // In the slop of a clipping node: the node, and none of what it clips.
      if (reached && this.listed(node)) {
        out.push(node);
      }
      return;
    }
    const shiftX = rec.clips && rec.scrollable ? rec.scrollX : 0;
    const shiftY = rec.clips && rec.scrollable ? rec.scrollY : 0;
    this.collectChildren(node, px + shiftX, py + shiftY, out);
    if (reached && this.listed(node)) {
      out.push(node);
    }
  }

  /**
   * The children, topmost first, each passed over when the point is
   * outside its subtree's bounds, as `hitTestChildren` does: the stack
   * under a point on a board of hundreds of frames, which do not clip,
   * is otherwise a descent into every frame's subtree.
   */
  private collectChildren(parent: UiNode, x: number, y: number, out: UiNode[]): void {
    const order = this.layout.recordFor(parent)?.paintOrder;
    if (order !== null && order !== undefined) {
      for (let i = order.length - 1; i >= 0; i--) {
        if (!this.outsideSubtree(order[i], x, y)) {
          this.collectNode(order[i], x, y, out);
        }
      }
      return;
    }
    for (let child = parent.lastChild; child !== null; child = child.previousSibling) {
      if (child.type === UiNodeType.Fragment) {
        this.collectChildren(child, x, y, out);
      } else if (!this.outsideSubtree(child, x, y)) {
        this.collectNode(child, x, y, out);
      }
    }
  }

  scrollbarZoneAt(x: number, y: number): { node: UiNode; axis: ScrollbarAxis } | null {
    this.result.scrollbar = undefined;
    this.zoneOnly = true;
    const hit = this.hitTestNode(this.root, x, y);
    this.zoneOnly = false;
    const scrollbar = this.result.takeScrollbar();
    if (hit && scrollbar !== undefined) {
      return { node: this.result.node!, axis: scrollbar.axis };
    }
    return null;
  }

  /**
   * A canvas point in a node's local coordinates.
   *
   * This has to replay the descent `hitTest` makes rather than undo
   * the node's own transform alone: records stay in pre-scroll
   * coordinates, so a node inside a scrolled container sits at a
   * record y the pointer's canvas y knows nothing about. The walk
   * applies each ancestor's inverse transform, sticky shift and
   * scroll offset in the same order the traversal does, so the answer
   * agrees with `hitTest`'s `localX`/`localY` for the node it hit —
   * which is what places the caret from a click inside a scrolled
   * editable.
   */
  toLocal(node: UiNode, x: number, y: number): UiPoint {
    const rec = this.layout.recordFor(node);
    if (rec === undefined) {
      return { x, y };
    }
    const path = this.path;
    path.length = 0;
    // Fragments carry no record and are traversed transparently.
    for (let current: UiNode | null = node; current !== null; current = current.parent) {
      if (current.type !== UiNodeType.Fragment) {
        path.push(current);
      }
      if (current === this.root) {
        break;
      }
    }
    let px = x;
    let py = y;
    for (let i = path.length - 1; i >= 0; i--) {
      const ancestor = path[i];
      const record = this.layout.recordFor(ancestor);
      if (record === undefined) {
        continue;
      }
      // A degenerate transform draws nothing, so there is no sensible
      // point to map through it: leave it as the identity.
      if (this.invertPoint(ancestor, record, px, py)) {
        px = this.point.x;
        py = this.point.y;
      }
      px -= record.stickyOffsetX;
      py -= record.stickyOffsetY;
      if (i > 0 && record.clips && record.scrollable) {
        px += record.scrollX;
        py += record.scrollY;
      }
    }
    path.length = 0;
    return { x: px - rec.x, y: py - rec.y };
  }

  // -------------------------------------------------------------------------
  // The top layer
  // -------------------------------------------------------------------------

  /**
   * Tries the lifted nodes, last one first, and reports whether one
   * took the point.
   *
   * Last first because `lift` puts them over the tree in the order
   * they were lifted, and the reason the ordinary walk reads
   * `paintOrder` backwards holds here too: whatever is drawn on top is
   * pressed first.
   */
  private hitTestLifted(x: number, y: number): boolean {
    return this.forEachLifted(x, y, (node, px, py) => {
      this.inLifted = true;
      // Its ancestors are not walked to reach it: what they set is looked up.
      this.pointerNone = pointerEventsOf(node.parent) === 'none';
      const hit = this.hitTestNode(node, px, py);
      this.pointerNone = false;
      this.inLifted = false;
      return hit;
    });
  }

  /**
   * Runs `visit` for each lifted node with the point in the space its
   * record box lives in, stopping at the first that answers true.
   *
   * The point is replayed down the ancestor chain rather than taken
   * from the walk, because there is no walk to take it from: the whole
   * point of the top layer is that the descent to it went through
   * clips that would have rejected the point long before it arrived.
   * `toLocal` replays the same chain for the same reason.
   */
  private forEachLifted(x: number, y: number, visit: (node: UiNode, px: number, py: number) => boolean): boolean {
    const lifted = this.layout.lifted;
    if (lifted === undefined || lifted.size === 0) {
      return false;
    }
    const nodes = this.liftedScratch;
    nodes.length = 0;
    for (const node of lifted) {
      nodes.push(node);
    }
    let hit = false;
    for (let i = nodes.length - 1; i >= 0 && !hit; i--) {
      const node = nodes[i]!;
      if (this.layout.recordFor(node) === undefined) {
        continue;
      }
      this.pointInParentSpace(node, x, y);
      hit = visit(node, this.point.x, this.point.y);
    }
    nodes.length = 0;
    return hit;
  }

  /**
   * Puts `this.point` in the coordinate space a node's record box
   * lives in: every ancestor's transform, sticky shift and scroll
   * offset applied, and the node's own left alone, which is exactly
   * what `hitTestNode` expects to be handed.
   */
  private pointInParentSpace(node: UiNode, x: number, y: number): void {
    const path = this.path;
    path.length = 0;
    for (let current: UiNode | null = node.parent; current !== null; current = current.parent) {
      if (current.type !== UiNodeType.Fragment) {
        path.push(current);
      }
      if (current === this.root) {
        break;
      }
    }
    let px = x;
    let py = y;
    for (let i = path.length - 1; i >= 0; i--) {
      const ancestor = path[i]!;
      const record = this.layout.recordFor(ancestor);
      if (record === undefined) {
        continue;
      }
      if (this.invertPoint(ancestor, record, px, py)) {
        px = this.point.x;
        py = this.point.y;
      }
      px -= record.stickyOffsetX;
      py -= record.stickyOffsetY;
      if (record.clips && record.scrollable) {
        px += record.scrollX;
        py += record.scrollY;
      }
    }
    path.length = 0;
    this.point.x = px;
    this.point.y = py;
  }

  // -------------------------------------------------------------------------
  // Traversal
  // -------------------------------------------------------------------------

  private hitTestNode(node: UiNode, x: number, y: number): boolean {
    if (isSubtreeInert(node)) {
      return false;
    }
    const outer = this.pointerNone;
    this.pointerNone = this.inheritsNone(node, outer);
    try {
      return this.hitTestOwn(node, x, y);
    } finally {
      this.pointerNone = outer;
    }
  }

  /** Whether a node is under a 'none': its own value, else its parent's. */
  private inheritsNone(node: UiNode, parentNone: boolean): boolean {
    const own = node.properties.get('pointerEvents');
    return own === 'none' ? true : own === 'auto' ? false : parentNone;
  }

  /** Whether a press may land on the node itself. */
  private targetable(node: UiNode): boolean {
    return !this.pointerNone && isNodeHitTestable(node);
  }

  private hitTestOwn(node: UiNode, x: number, y: number): boolean {
    const rec = this.layout.recordFor(node);
    if (rec === undefined) {
      return false;
    }
    if (rec.lifted && !this.inLifted) {
      // Tested in the top layer, where it is drawn. Testing it here as
      // well would let a press land on a picture that is halfway across
      // the screen, which is the clipped position `lift` exists to stop
      // it being drawn at.
      return false;
    }
    if (!this.invertPoint(node, rec, x, y)) {
      // Degenerate (zero-scale) transform: nothing is drawn, nothing hits.
      return false;
    }
    // A sticky node is drawn shifted from its record; undo the shift
    // so the record box (and the children, drawn with it) can be tested.
    const px = this.point.x - rec.stickyOffsetX;
    const py = this.point.y - rec.stickyOffsetY;

    if (rec.clips) {
      // The clip is the node's own box: outside it nothing of this
      // subtree can be hit. Descendants of a scroll container live in
      // pre-scroll content coordinates, so the point is shifted by the
      // scroll offset after the clip passes.
      if (px < rec.x || px >= rec.x + rec.width || py < rec.y || py >= rec.y + rec.height) {
        // Outside the box, nothing it clips can be pressed, but the
        // node itself can be in its own slop (`hitSlop`).
        return (
          !this.zoneOnly && this.targetable(node) && inSlop(node, rec, px, py) && this.recordHit(node, rec, px, py)
        );
      }
      // A follower has no bar of its own: the node it follows is what scrolls.
      if (
        !this.pointerNone &&
        (rec.scrollable || rec.textScrollbars) &&
        scrollLeaderOf(node) === null &&
        this.hitScrollbar(node, rec, px, py)
      ) {
        return true;
      }
      if (this.zoneOnly) {
        // Looking for a bar band only: descend, but never land on content.
        const shiftX = rec.scrollX;
        const shiftY = rec.scrollY;
        return this.hitTestChildren(node, px + shiftX, py + shiftY);
      }
      const shiftX = rec.scrollable ? rec.scrollX : 0;
      const shiftY = rec.scrollable ? rec.scrollY : 0;
      if (this.hitTestChildren(node, px + shiftX, py + shiftY)) {
        return true;
      }
      return this.targetable(node) && this.recordHit(node, rec, px, py);
    }

    // Non-clipping nodes let children paint outside them, so children
    // are tested regardless of whether the point falls inside the box.
    // What keeps that from meaning "every node in the tree, on every
    // pointer move" is the bounds check in `hitTestChildren`, which
    // knows how far outside the box the children actually reach.
    if (this.hitTestChildren(node, px, py)) {
      return true;
    }
    if (this.zoneOnly || !this.targetable(node)) {
      return false;
    }
    if (
      (px < rec.x || px >= rec.x + rec.width || py < rec.y || py >= rec.y + rec.height) &&
      !inSlop(node, rec, px, py)
    ) {
      return false;
    }
    return this.recordHit(node, rec, px, py);
  }

  private hitTestChildren(parent: UiNode, x: number, y: number): boolean {
    // zIndex reordered these children: the topmost paints last, so it
    // is tested first. Fragments are already expanded in the order.
    const order = this.layout.recordFor(parent)?.paintOrder;
    if (order !== null && order !== undefined) {
      for (let i = order.length - 1; i >= 0; i--) {
        if (!this.outsideSubtree(order[i], x, y) && this.hitTestNode(order[i], x, y)) {
          return true;
        }
      }
      return false;
    }
    for (let child = parent.lastChild; child !== null; child = child.previousSibling) {
      if (child.type === UiNodeType.Fragment) {
        // A fragment has no record and so no bounds of its own; its
        // children carry theirs, and are checked one by one below.
        if (this.hitTestChildren(child, x, y)) {
          return true;
        }
        continue;
      }
      if (!this.outsideSubtree(child, x, y) && this.hitTestNode(child, x, y)) {
        return true;
      }
    }
    return false;
  }

  /**
   * Whether a subtree can be passed over without being descended into.
   *
   * This is the only thing standing between a pointer move and a walk
   * of the whole tree, and it is allowed to be wrong in exactly one
   * direction: a box that is too large costs a descent that finds
   * nothing, and a box that is too small loses a click at a position
   * where something is visibly drawn. The reader is what promises that
   * (see `SubtreeBounds`); here the edges are compared inclusively, so
   * a point exactly on one is descended into and left for the node's
   * own half-open box test to reject.
   */
  private outsideSubtree(node: UiNode, x: number, y: number): boolean {
    const bounds = this.layout.subtreeBoundsFor?.(node);
    if (bounds === undefined || bounds.boundsUnbounded) {
      return false;
    }
    return x < bounds.boundsMinX || x > bounds.boundsMaxX || y < bounds.boundsMinY || y > bounds.boundsMaxY;
  }

  private recordHit(node: UiNode, rec: LayoutRecord, px: number, py: number): boolean {
    this.result.node = node;
    this.result.localX = px - rec.x;
    this.result.localY = py - rec.y;
    return true;
  }

  /**
   * Scrollbars paint above a container's children, so they are tested
   * before them. The thumb always takes the hit; the rest of the band
   * only while the bar is showing (or when asked for the band alone).
   */
  private hitScrollbar(node: UiNode, rec: LayoutRecord, px: number, py: number): boolean {
    const zone = scrollbarZoneAt(rec, px, py);
    if (zone === null) {
      return false;
    }
    let axis = zone;
    let bar = scrollbarThumb(rec, axis);
    let onThumb = bar !== null && pointInBox(scrollbarGrabBox(rec, bar), px, py);
    if (!onThumb) {
      // The corner where the two bars meet is in both bands, and
      // `scrollbarZoneAt` has to answer with one of them. A press that
      // is on the *other* axis's thumb belongs to that axis whatever
      // the precedence says — otherwise a grab aimed at the horizontal
      // thumb, down in the corner, pages the vertical bar instead.
      const other: ScrollbarAxis = axis === 'y' ? 'x' : 'y';
      const otherBar = scrollbarThumb(rec, other);
      if (otherBar !== null && pointInBox(scrollbarGrabBox(rec, otherBar), px, py)) {
        axis = other;
        bar = otherBar;
        onThumb = true;
      }
    }
    if (bar === null) {
      return false;
    }
    const visible = rec.scrollbarVisibleUntil > (typeof performance !== 'undefined' ? performance.now() : Date.now());
    // A field's hidden thumb takes nothing: it lies over the ends of
    // lines, and a press there is a caret being placed. It is grabbed
    // once it is showing, which hovering the band does.
    if (!visible && !this.zoneOnly && (!onThumb || !rec.scrollable)) {
      return false;
    }
    this.recordHit(node, rec, px, py);
    this.result.scrollbar = { axis, onThumb };
    return true;
  }

  // -------------------------------------------------------------------------
  // Inverse affine transform
  // -------------------------------------------------------------------------

  /**
   * Maps (x, y) into the node's record space. Writes into the shared
   * scratch and returns false when the transform is degenerate.
   */
  private invertPoint(node: UiNode, rec: LayoutRecord, x: number, y: number): boolean {
    let scaleX = 1;
    let scaleY = 1;
    let rotation = 0;
    let offsetX = 0;
    let offsetY = 0;
    let translateX = 0;
    let translateY = 0;
    let rotateY = 0;
    let perspective = 0;
    const raw = node.properties.get('transform');
    if (typeof raw === 'object' && raw !== null) {
      const transform = raw as Partial<
        Record<
          | 'x'
          | 'y'
          | 'originX'
          | 'originY'
          | 'translateX'
          | 'translateY'
          | 'scaleX'
          | 'scaleY'
          | 'rotation'
          | 'rotateY'
          | 'perspective',
          unknown
        >
      >;
      rotateY = toFinite(transform.rotateY) ?? 0;
      perspective = toFinite(transform.perspective) ?? 0;
      scaleX = toFinite(transform.scaleX) ?? 1;
      scaleY = toFinite(transform.scaleY) ?? 1;
      rotation = toFinite(transform.rotation) ?? 0;
      // The pivot, as `pivotX` and `pivotY` place it: `x`, plus `originX` of the node's width.
      offsetX = (toFinite(transform.x) ?? 0) + (toFinite(transform.originX) ?? 0) * rec.width;
      offsetY = (toFinite(transform.y) ?? 0) + (toFinite(transform.originY) ?? 0) * rec.height;
      translateX = toFinite(transform.translateX) ?? 0;
      translateY = toFinite(transform.translateY) ?? 0;
    }
    if (scaleX <= 0 || scaleY <= 0) {
      return false;
    }
    const originX = rec.x + offsetX;
    const originY = rec.y + offsetY;
    // The translation is the outermost factor of the forward transform,
    // so undoing it is the first thing the inverse does.
    const dx = x - translateX - originX;
    const dy = y - translateY - originY;
    if (rotation === 0 && rotateY === 0) {
      this.point.x = dx / scaleX + originX;
      this.point.y = dy / scaleY + originY;
      return true;
    }
    const cos = Math.cos(rotation);
    const sin = Math.sin(rotation);
    const rotatedX = dx * cos + dy * sin;
    const rotatedY = -dx * sin + dy * cos;
    if (rotateY === 0) {
      this.point.x = rotatedX / scaleX + originX;
      this.point.y = rotatedY / scaleY + originY;
      return true;
    }
    // The depth turn is the innermost factor, so undoing it is the last thing: where on the node, if anywhere,
    // the point was drawn from.
    if (
      !unturnPoint(
        { ...UiTransforms.identity, rotateY, perspective: Math.max(0, perspective) },
        rotatedX / scaleX,
        rotatedY / scaleY,
        this.point
      )
    ) {
      return false;
    }
    this.point.x += originX;
    this.point.y += originY;
    return true;
  }
}

/** Mutable hit output so the traversal path allocates nothing. */
class HitScratch {
  node: UiNode | null = null;
  localX = 0;
  localY = 0;
  scrollbar: { axis: ScrollbarAxis; onThumb: boolean } | undefined = undefined;

  /** Read through a method so a prior reset does not narrow the field to undefined. */
  takeScrollbar(): { axis: ScrollbarAxis; onThumb: boolean } | undefined {
    return this.scrollbar;
  }
}

/**
 * Whether a point outside a node's box is inside its `hitSlop`.
 *
 * Read straight off the property rather than through
 * `normalizeHitSlop`, which builds an object: this runs on the pointer
 * path, which allocates nothing. Asked only once the box itself has
 * missed, so a node with no slop costs one property read.
 */
function inSlop(node: UiNode, rec: LayoutRecord, px: number, py: number): boolean {
  const raw = node.properties.get('hitSlop') as UiHitSlop | undefined;
  if (raw === undefined || raw === null) {
    return false;
  }
  const even = typeof raw === 'number';
  const top = slopSide(even ? raw : raw.top);
  const right = slopSide(even ? raw : raw.right);
  const bottom = slopSide(even ? raw : raw.bottom);
  const left = slopSide(even ? raw : raw.left);
  return px >= rec.x - left && px < rec.x + rec.width + right && py >= rec.y - top && py < rec.y + rec.height + bottom;
}

function slopSide(value: unknown): number {
  return typeof value === 'number' && Number.isFinite(value) && value > 0 ? value : 0;
}

function toFinite(value: unknown): number | undefined {
  return typeof value === 'number' && Number.isFinite(value) ? value : undefined;
}

/** Whether `ancestor` is `node` or above it. */
function contains(ancestor: UiNode, node: UiNode): boolean {
  for (let at: UiNode | null = node; at !== null; at = at.parent) {
    if (at === ancestor) {
      return true;
    }
  }
  return false;
}

/** Whether the node is drawn at all: not hidden, and not fully transparent. Disabled is still drawn. */
function isDrawn(node: UiNode): boolean {
  if (node.properties.get('visible') === false) {
    return false;
  }
  const opacity = node.properties.get('opacity');
  return !(typeof opacity === 'number' && Number.isFinite(opacity) && opacity <= 0);
}

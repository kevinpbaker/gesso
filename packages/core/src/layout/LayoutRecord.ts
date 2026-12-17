import { asks, Constraints, constraintsEqual } from './LayoutTypes';
import type { UiNode } from '../graph/UiNode';
import type { ParagraphLayout, TextMeasureRequest } from './TextMeasurer';

/**
 * The constraints a record has before anything has measured it.
 *
 * One instance rather than one per record: Constraints is immutable,
 * and a record that has never been measured is only ever compared
 * against, never written through.
 */
const NEVER_MEASURED = Constraints.unbounded();

/** A text leaf's paragraph, the request it was laid out for, and the measurer generation it was laid out under. */
export interface TextMemo {
  readonly request: TextMeasureRequest;
  readonly paragraph: ParagraphLayout;
  readonly generation: number;
  /** The paragraph is the same at any width it fits in; see `layoutFitsAnyWidth`. */
  readonly fitsAnyWidth: boolean;
}

/**
 * The key a container's kept arrangement is checked against before its
 * placement reuses it; see `LayoutRecord.arrangement`. The engine
 * extends it with the items or tracks themselves, which are its own
 * types.
 */
export interface ArrangementMemo {
  readonly kind: 'flex' | 'grid';
  /** The layout pass that measured it: the tree cannot change inside one. */
  readonly pass: number;
  /** The content box it was worked out in. */
  readonly content: Constraints;
  /** The container's `contentMatters` then, which its items' flags were decided from. */
  readonly contentMatters: boolean;
}

/** Margins, resolved to physical sides, and which of them are `auto`. */
class Margins {
  left = 0;
  right = 0;
  top = 0;
  bottom = 0;
  leftAuto = false;
  rightAuto = false;
  topAuto = false;
  bottomAuto = false;
}
const NO_MARGINS = new Margins();

/** Own min/max resolved from properties (grow/shrink clamps). */
class Limits {
  minWidth = 0;
  maxWidth = Infinity;
  minHeight = 0;
  maxHeight = Infinity;
  /**
   * True when the minimum on that axis is `auto` (unset): as a flex item
   * the node then has CSS's automatic minimum, its min-content size.
   */
  minWidthAuto = true;
  minHeightAuto = true;
}
const NO_LIMITS = new Limits();

/** What a scroll container, and an editable, which scrolls its own text, have besides a box. */
class Scrolling {
  /** Effective scroll offset of a scroll container. Not reset: see `scrollbarVisibleUntil`. */
  scrollX = 0;
  scrollY = 0;

  /** Content extent of a scroll container, pre-scroll. */
  contentWidth = 0;
  contentHeight = 0;

  /**
   * Time (ms) until which this scroll container's scrollbars are shown.
   *
   * **Not reset,** with `scrollX` and `scrollY`: they are where the
   * person left the container, not something a pass works out. Reset, a
   * full pass (a resize, a mount) took the offset it applies again for a
   * scroll, and showed every scrolled container's bars again from then.
   */
  scrollbarVisibleUntil = 0;

  /** A scroll container set to show no scrollbars (`scrollbars: 'none'`). */
  hidesScrollbars = false;

  /**
   * A multiline editable, which shows the overlay scrollbars a scroll
   * container does over its own text. A single-line field scrolls
   * sideways too, but a bar under one line of text reads as part of
   * the control rather than a hint that there is more of it.
   */
  textScrollbars = false;

  /**
   * A scroll container that reads right to left, so its overlay
   * scrollbar hangs on the left edge and the band that reveals it is
   * on the left too.
   *
   * Kept on the record because `Scrollbars.ts` is handed a record and
   * nothing else: the thumb rectangle a renderer draws and the one the
   * hit tester grabs come from the same function, which is what makes
   * what is seen the thing that is dragged.
   */
  mirrored = false;

  /** See `LayoutRecord.reset`. */
  reset(): void {
    this.contentWidth = 0;
    this.contentHeight = 0;
  }
}
const NO_SCROLLING = new Scrolling();

/** What a node is drawn or placed by that most have none of. */
class Unusual {
  /** The insets of a positioned node. */
  top: number | undefined = undefined;
  right: number | undefined = undefined;
  bottom: number | undefined = undefined;
  left: number | undefined = undefined;

  zIndex = 0;

  aspectRatio: number | undefined = undefined;

  /**
   * How far a sticky node is shifted from its flow position to stay at
   * its scroll container's edge; recomputed whenever anything scrolls,
   * and part of the node's visible position, not its record box.
   */
  stickyOffsetX = 0;
  stickyOffsetY = 0;

  /**
   * How far past each side of its box the node itself paints: its
   * outer `boxShadows`, which no clip of its own holds in. Zero for
   * nearly every node. Part of the extent, and of a clipping node's
   * contribution to its parent's, since its clip is for its children.
   * Read from the node when its box is written and when a frame
   * repaints it; see `LayoutEngine.refreshPaintReach`.
   */
  paintReachLeft = 0;
  paintReachTop = 0;
  paintReachRight = 0;
  paintReachBottom = 0;

  /**
   * `subgrid: 'columns'`: the parent grid's resolved track widths for
   * the span this node occupies, and the parent's column gap, written
   * by the parent before it measures the node. A subgrid lays itself
   * out against these instead of its own `columns` prop, which is what
   * makes a table row line up with its header.
   */
  subgridColumns: number[] | undefined = undefined;
  subgridColumnGap = 0;

  /** See `LayoutRecord.reset`. */
  reset(): void {
    this.stickyOffsetX = 0;
    this.stickyOffsetY = 0;
    this.paintReachLeft = 0;
    this.paintReachTop = 0;
    this.paintReachRight = 0;
    this.paintReachBottom = 0;
    this.subgridColumns = undefined;
    this.subgridColumnGap = 0;
  }
}
const NOTHING_UNUSUAL = new Unusual();

/**
 * Mutable per-node layout projection owned by LayoutEngine.
 *
 * Records are keyed by UiNode identity and survive graph
 * reconciliation when the node survives. All geometry is
 * scalar so the projection can later migrate to typed-array
 * slabs for Worker/shared-memory transfer.
 */
export class LayoutRecord {
  constructor(public readonly node: UiNode) {}

  /** Final border box, parent-content coordinates, pre-scroll. */
  x = 0;
  y = 0;
  width = 0;
  height = 0;

  /** Desired size under the last constraints. */
  measuredWidth = 0;
  measuredHeight = 0;

  paddingLeft = 0;
  paddingRight = 0;
  paddingTop = 0;
  paddingBottom = 0;

  flexGrow = 0;
  flexShrink = 1;
  /** `flex: n` shorthand without an explicit flexBasis: basis is 0. */
  flexBasisZero = false;

  /**
   * Distance from the box top to the first alphabetic baseline, when
   * the node has one: its own text, or a descendant's along the start
   * edge. Boxes without one synthesise a baseline from their bottom
   * edge at alignment time (as CSS does), which is why this is a flag
   * and not a sentinel value.
   */
  hasBaseline = false;
  baseline = 0;

  /**
   * Intrinsic sizes. `minContentWidth` is the narrowest the content can
   * be (a text's longest word, a row's summed items) and
   * `minContentHeight` the shortest, on the same terms; `intrinsicHeight`
   * is the content's height before explicit or parent sizes. Flex uses
   * the min-content sizes for the automatic minimum size of items.
   *
   * The two min-content sizes leave a scroll container out: scrollable
   * content pushes on nothing outside the scroller, so a box holding a
   * list is as small as the box, not as tall as the list. The intrinsic
   * sizes count it, which is why they are not the minimums.
   */
  minContentWidth = 0;
  minContentHeight = 0;
  maxContentWidth = 0;
  intrinsicWidth = 0;
  intrinsicHeight = 0;

  /**
   * What the last flex container this node was an item of decided
   * about it, kept for `LayoutEngine.explain`: which axis was the main
   * axis (0 when the node is not a flex item), the flex base size, and
   * the minimum and maximum the resolution clamped it between —
   * `flexMinAuto` when that minimum was CSS's automatic minimum (the
   * content's min-content size) rather than an explicit one.
   */
  flexMain: 0 | 1 | 2 = 0;
  flexBase = 0;
  flexMin = 0;
  flexMax = Infinity;
  flexMinAuto = false;

  /**
   * Positioning. An absolute node is out of flow: it neither takes
   * space in its parent nor is measured with it; the parent positions
   * it against its containing block after the flow is placed. A
   * relative node is in flow and shifted by its offsets afterwards.
   * Both are containing blocks for absolute descendants.
   */
  positioned = false;
  absolute = false;

  /**
   * Absolute or sticky: where the node goes depends on more than its
   * parent's flow (its containing block, or the scroll), so it is never
   * a relayout boundary. A relative node is in flow and only drawn
   * offset, so one with a fixed size is: a change inside it is laid out
   * from it, as from any other.
   */
  get displaced(): boolean {
    return this.absolute || this.sticky;
  }

  /**
   * `lift`: this node and its subtree are painted in a top layer,
   * above the whole tree and outside every ancestor's clip. Hit
   * testing tries the lifted nodes before the tree, for the same
   * reason it walks `paintOrder` in reverse: what is drawn last is
   * pressed first.
   */
  lifted = false;

  /**
   * `liftBoundary`: lifted descendants of this node are painted at the
   * end of this node's subtree rather than at the end of the frame.
   */
  liftBoundary = false;

  /**
   * Overflow. A clipping node paints and hit-tests its children inside
   * its own box; a scrollable one (a ScrollView, or overflow 'scroll'
   * / 'auto') also translates them by its scroll offset and clamps
   * that offset to its content extent.
   */
  clips = false;

  /**
   * Where anything in this subtree may paint, in the same space as the
   * box: the box itself, grown by whatever reaches past it under a node
   * that doesn't clip (an absolute child, a child pushed past it). A
   * renderer culls a node by this rather than by its box, since a node
   * that doesn't clip lets its children paint anywhere. It's the box
   * whenever nothing reaches past, which is nearly always. Worked out
   * when a node with children is placed, and grown up the ancestors
   * when a box is written; too large costs a descent, never a paint.
   */
  extentMinX = 0;
  extentMinY = 0;
  extentMaxX = 0;
  extentMaxY = 0;

  scrollable = false;

  /**
   * An editable, which scrolls its own text inside its box.
   *
   * Not `scrollable`: it has no children to translate and its offset
   * follows the caret, so every path that treats a scroll container's
   * content as children leaves it alone. What it shares with one is
   * the offset and its clamp — see `scrollRange` — and, when it is
   * multiline, the overlay scrollbars.
   */
  scrollsText = false;

  /**
   * position: 'sticky'; how far it is shifted from its flow position is
   * `stickyOffsetX` and `stickyOffsetY`.
   */
  sticky = false;

  /**
   * Children (fragments expanded) in paint order when any of them has
   * a non-zero zIndex; null means tree order. Hit testing walks it in
   * reverse. Rebuilt whenever the node is placed.
   */
  paintOrder: UiNode[] | null = null;

  /**
   * A box around everything in this node's subtree that could take a
   * point, filled in by `LayoutEngine.subtreeBoundsFor` and read by
   * hit testing to pass whole subtrees over. Never smaller than the
   * true hit area, and unbounded where it cannot promise that; see
   * `SubtreeBounds`, which is the read view of these five.
   */
  boundsMinX = 0;
  boundsMinY = 0;
  boundsMaxX = 0;
  boundsMaxY = 0;
  boundsUnbounded = true;

  /**
   * What few nodes have: margins, sizes they are held to, a scroll
   * offset, a place of their own. Each group is an object a record gets
   * when one of its fields is first written something other than the value
   * it has for every other node; until then it reads that from the one
   * object all records share. A field here costs a record nothing, where
   * one above costs 8 bytes, and 24 once any node has a fraction in it.
   *
   * Read and written by the accessors below, as if they were the record's
   * own, so nothing can write to a shared one by mistake.
   */
  private margins: Margins = NO_MARGINS;
  private limits: Limits = NO_LIMITS;
  private scrolling: Scrolling = NO_SCROLLING;
  private unusual: Unusual = NOTHING_UNUSUAL;

  private ownMargins(): Margins {
    if (this.margins === NO_MARGINS) {
      this.margins = new Margins();
    }
    return this.margins;
  }
  get marginLeft(): number {
    return this.margins.left;
  }
  set marginLeft(value: number) {
    if (value !== 0 || this.margins !== NO_MARGINS) this.ownMargins().left = value;
  }
  get marginRight(): number {
    return this.margins.right;
  }
  set marginRight(value: number) {
    if (value !== 0 || this.margins !== NO_MARGINS) this.ownMargins().right = value;
  }
  get marginTop(): number {
    return this.margins.top;
  }
  set marginTop(value: number) {
    if (value !== 0 || this.margins !== NO_MARGINS) this.ownMargins().top = value;
  }
  get marginBottom(): number {
    return this.margins.bottom;
  }
  set marginBottom(value: number) {
    if (value !== 0 || this.margins !== NO_MARGINS) this.ownMargins().bottom = value;
  }
  get marginLeftAuto(): boolean {
    return this.margins.leftAuto;
  }
  set marginLeftAuto(value: boolean) {
    if (value !== false || this.margins !== NO_MARGINS) this.ownMargins().leftAuto = value;
  }
  get marginRightAuto(): boolean {
    return this.margins.rightAuto;
  }
  set marginRightAuto(value: boolean) {
    if (value !== false || this.margins !== NO_MARGINS) this.ownMargins().rightAuto = value;
  }
  get marginTopAuto(): boolean {
    return this.margins.topAuto;
  }
  set marginTopAuto(value: boolean) {
    if (value !== false || this.margins !== NO_MARGINS) this.ownMargins().topAuto = value;
  }
  get marginBottomAuto(): boolean {
    return this.margins.bottomAuto;
  }
  set marginBottomAuto(value: boolean) {
    if (value !== false || this.margins !== NO_MARGINS) this.ownMargins().bottomAuto = value;
  }

  private ownLimits(): Limits {
    if (this.limits === NO_LIMITS) {
      this.limits = new Limits();
    }
    return this.limits;
  }
  get minWidth(): number {
    return this.limits.minWidth;
  }
  set minWidth(value: number) {
    if (value !== 0 || this.limits !== NO_LIMITS) this.ownLimits().minWidth = value;
  }
  get maxWidth(): number {
    return this.limits.maxWidth;
  }
  set maxWidth(value: number) {
    if (value !== Infinity || this.limits !== NO_LIMITS) this.ownLimits().maxWidth = value;
  }
  get minHeight(): number {
    return this.limits.minHeight;
  }
  set minHeight(value: number) {
    if (value !== 0 || this.limits !== NO_LIMITS) this.ownLimits().minHeight = value;
  }
  get maxHeight(): number {
    return this.limits.maxHeight;
  }
  set maxHeight(value: number) {
    if (value !== Infinity || this.limits !== NO_LIMITS) this.ownLimits().maxHeight = value;
  }
  get minWidthAuto(): boolean {
    return this.limits.minWidthAuto;
  }
  set minWidthAuto(value: boolean) {
    if (value !== true || this.limits !== NO_LIMITS) this.ownLimits().minWidthAuto = value;
  }
  get minHeightAuto(): boolean {
    return this.limits.minHeightAuto;
  }
  set minHeightAuto(value: boolean) {
    if (value !== true || this.limits !== NO_LIMITS) this.ownLimits().minHeightAuto = value;
  }

  private ownScrolling(): Scrolling {
    if (this.scrolling === NO_SCROLLING) {
      this.scrolling = new Scrolling();
    }
    return this.scrolling;
  }
  get scrollX(): number {
    return this.scrolling.scrollX;
  }
  set scrollX(value: number) {
    if (value !== 0 || this.scrolling !== NO_SCROLLING) this.ownScrolling().scrollX = value;
  }
  get scrollY(): number {
    return this.scrolling.scrollY;
  }
  set scrollY(value: number) {
    if (value !== 0 || this.scrolling !== NO_SCROLLING) this.ownScrolling().scrollY = value;
  }
  get contentWidth(): number {
    return this.scrolling.contentWidth;
  }
  set contentWidth(value: number) {
    if (value !== 0 || this.scrolling !== NO_SCROLLING) this.ownScrolling().contentWidth = value;
  }
  get contentHeight(): number {
    return this.scrolling.contentHeight;
  }
  set contentHeight(value: number) {
    if (value !== 0 || this.scrolling !== NO_SCROLLING) this.ownScrolling().contentHeight = value;
  }
  get scrollbarVisibleUntil(): number {
    return this.scrolling.scrollbarVisibleUntil;
  }
  set scrollbarVisibleUntil(value: number) {
    if (value !== 0 || this.scrolling !== NO_SCROLLING) this.ownScrolling().scrollbarVisibleUntil = value;
  }
  get hidesScrollbars(): boolean {
    return this.scrolling.hidesScrollbars;
  }
  set hidesScrollbars(value: boolean) {
    if (value !== false || this.scrolling !== NO_SCROLLING) this.ownScrolling().hidesScrollbars = value;
  }
  get textScrollbars(): boolean {
    return this.scrolling.textScrollbars;
  }
  set textScrollbars(value: boolean) {
    if (value !== false || this.scrolling !== NO_SCROLLING) this.ownScrolling().textScrollbars = value;
  }
  get mirrored(): boolean {
    return this.scrolling.mirrored;
  }
  set mirrored(value: boolean) {
    if (value !== false || this.scrolling !== NO_SCROLLING) this.ownScrolling().mirrored = value;
  }

  private ownUnusual(): Unusual {
    if (this.unusual === NOTHING_UNUSUAL) {
      this.unusual = new Unusual();
    }
    return this.unusual;
  }
  get top(): number | undefined {
    return this.unusual.top;
  }
  set top(value: number | undefined) {
    if (value !== undefined || this.unusual !== NOTHING_UNUSUAL) this.ownUnusual().top = value;
  }
  get right(): number | undefined {
    return this.unusual.right;
  }
  set right(value: number | undefined) {
    if (value !== undefined || this.unusual !== NOTHING_UNUSUAL) this.ownUnusual().right = value;
  }
  get bottom(): number | undefined {
    return this.unusual.bottom;
  }
  set bottom(value: number | undefined) {
    if (value !== undefined || this.unusual !== NOTHING_UNUSUAL) this.ownUnusual().bottom = value;
  }
  get left(): number | undefined {
    return this.unusual.left;
  }
  set left(value: number | undefined) {
    if (value !== undefined || this.unusual !== NOTHING_UNUSUAL) this.ownUnusual().left = value;
  }
  get zIndex(): number {
    return this.unusual.zIndex;
  }
  set zIndex(value: number) {
    if (value !== 0 || this.unusual !== NOTHING_UNUSUAL) this.ownUnusual().zIndex = value;
  }
  get aspectRatio(): number | undefined {
    return this.unusual.aspectRatio;
  }
  set aspectRatio(value: number | undefined) {
    if (value !== undefined || this.unusual !== NOTHING_UNUSUAL) this.ownUnusual().aspectRatio = value;
  }
  get stickyOffsetX(): number {
    return this.unusual.stickyOffsetX;
  }
  set stickyOffsetX(value: number) {
    if (value !== 0 || this.unusual !== NOTHING_UNUSUAL) this.ownUnusual().stickyOffsetX = value;
  }
  get stickyOffsetY(): number {
    return this.unusual.stickyOffsetY;
  }
  set stickyOffsetY(value: number) {
    if (value !== 0 || this.unusual !== NOTHING_UNUSUAL) this.ownUnusual().stickyOffsetY = value;
  }
  get paintReachLeft(): number {
    return this.unusual.paintReachLeft;
  }
  set paintReachLeft(value: number) {
    if (value !== 0 || this.unusual !== NOTHING_UNUSUAL) this.ownUnusual().paintReachLeft = value;
  }
  get paintReachTop(): number {
    return this.unusual.paintReachTop;
  }
  set paintReachTop(value: number) {
    if (value !== 0 || this.unusual !== NOTHING_UNUSUAL) this.ownUnusual().paintReachTop = value;
  }
  get paintReachRight(): number {
    return this.unusual.paintReachRight;
  }
  set paintReachRight(value: number) {
    if (value !== 0 || this.unusual !== NOTHING_UNUSUAL) this.ownUnusual().paintReachRight = value;
  }
  get paintReachBottom(): number {
    return this.unusual.paintReachBottom;
  }
  set paintReachBottom(value: number) {
    if (value !== 0 || this.unusual !== NOTHING_UNUSUAL) this.ownUnusual().paintReachBottom = value;
  }
  get subgridColumns(): number[] | undefined {
    return this.unusual.subgridColumns;
  }
  set subgridColumns(value: number[] | undefined) {
    if (value !== undefined || this.unusual !== NOTHING_UNUSUAL) this.ownUnusual().subgridColumns = value;
  }
  get subgridColumnGap(): number {
    return this.unusual.subgridColumnGap;
  }
  set subgridColumnGap(value: number) {
    if (value !== 0 || this.unusual !== NOTHING_UNUSUAL) this.ownUnusual().subgridColumnGap = value;
  }

  /** Measured size plus margins: contribution to the parent. */
  get outerWidth(): number {
    return this.measuredWidth + this.margins.left + this.margins.right;
  }
  get outerHeight(): number {
    return this.measuredHeight + this.margins.top + this.margins.bottom;
  }

  /** Constraints this record was last measured under. */
  lastConstraints: Constraints = NEVER_MEASURED;

  /**
   * What a flex or grid container's last measurement worked out about
   * its children — the flexed items and their lines, or the sized
   * tracks — kept for its placement to take over. Placement used to
   * work it all out again, a FlexItem and a set of constraints per
   * child, even when the box it was placing in was the very one the
   * measurement had been given; a container's last measurement is
   * usually its final one, so that was most of them.
   *
   * Only the last measurement that actually ran is kept, because it is
   * the one its children's records still describe: a measurement
   * recalled from an alternate leaves the children as the last run
   * left them. Null when that run's content box was not definite on
   * both axes, since placement's always is. Placement takes it and
   * clears it whatever it decides, so nothing uses one twice; see
   * `LayoutEngine.takeArrangement`.
   */
  arrangement: ArrangementMemo | null = null;

  /**
   * The paragraphs a text leaf was last measured as, one asked with a
   * width and one without; see `LayoutEngine.measureLeaf`. Flex asks
   * an item both questions every pass (its max-content basis, then its
   * final width), so one slot would be overwritten by the other every
   * time. Null until the node is measured as text that way.
   *
   * **Not reset.** These are the one thing a record carries from one
   * full pass into the next, on purpose: a full pass re-asks every
   * text leaf, and a memo that every pass cleared would answer
   * nothing a resize asks. They are safe to keep because they check
   * themselves — a memo is used only when every field of the request
   * it was laid out for matches and the measurer has not been
   * invalidated since — rather than trusting that nothing changed.
   */
  textBounded: TextMemo | null = null;
  textUnbounded: TextMemo | null = null;

  /**
   * The percentage base the current measurement resolved against, and
   * whether the node has a length that resolves against one.
   *
   * A percentage is resolved against the container's content box,
   * which is not in the constraints. A node sized `height: 100%` and
   * asked the same loose constraints under a taller container must
   * not be handed back the height it had in the shorter one, so for a
   * node with a percentage the base is part of what a memo matches.
   * Each axis counts only for a node with a percentage on it, so a
   * block that is `width: 100%` is not measured again because its
   * column's height changed, and a node with none (the overwhelming
   * majority) matches as cheaply as it always did.
   */
  lastBaseWidth: number | undefined = undefined;
  lastBaseHeight: number | undefined = undefined;
  /** What a stack's children were last placed under: its own question and base then; null for any other container. */
  placedUnder: Constraints | null = null;
  placedBaseWidth: number | undefined = undefined;
  placedBaseHeight: number | undefined = undefined;
  percentWidth = false;
  percentHeight = false;
  /** Whether the node is a leaf that, asked again with the height it just took, answers the same; see `LayoutEngine.measure`. */
  leafRepeatable = false;
  /** The question whose answer kept its lines for the very box it came out as, while that answer is the current one; see `LayoutEngine.wrapsAround`. */
  wrappedUnder: Constraints | null = null;
  /** Nothing in the subtree is sized by a height it is given, or changes when given the size it took; see `LayoutEngine.wrapsAround`. */
  steady = false;
  /** Its baseline is a line of text's, wherever its edges are. */
  textBaseline = false;

  /** Whether a measurement under `baseWidth` by `baseHeight` would resolve the same percentages as the current one. */
  sameBase(baseWidth: number | undefined, baseHeight: number | undefined): boolean {
    return (
      (!this.percentWidth || this.lastBaseWidth === baseWidth) &&
      (!this.percentHeight || this.lastBaseHeight === baseHeight)
    );
  }

  /**
   * Earlier memoised measurements, most recently used first.
   *
   * Flex measures an item more than once a pass, and a memo of one
   * entry missed on every pass of every later frame. Two entries (the
   * last one and one alternate) covered a column of items: loose for
   * the max-content size, then tight at the final size. A row with a
   * flexible child holding a column of auto-height blocks asks that
   * column's items a third question: the flex basis measures them
   * unbounded, the final width measures them loose in height, and a
   * row that stretches its items measures them again at the stretched
   * height. With two slots the third evicted one of the others, so an
   * edit to one block re-measured every block on every keystroke: 6,005
   * nodes for a 1,000-paragraph document, where a hit costs nothing.
   *
   * The slots are allocated the first time a record needs one, so a
   * node only ever measured one way carries none. Two fields rather than
   * an array: nearly every node of a resized page recalls one, and
   * keeping an array in order was a third of what that cost.
   */
  private recent: MeasureSlot | null = null;
  private older: MeasureSlot | null = null;

  /** Keeps the current measurement as the most recent alternate before a fresh one overwrites it. */
  saveAlt(): void {
    // Reuse the least recently used slot rather than allocating: it is
    // the one about to be dropped anyway.
    const slot = this.recent !== null && this.older !== null ? this.older : new MeasureSlot();
    slot.capture(this);
    this.older = this.recent;
    this.recent = slot;
  }

  /**
   * Makes a remembered measurement for these constraints current, and
   * keeps the current one as an alternate in its place. False when
   * nothing remembered matches.
   */
  recallAlt(constraints: Constraints, baseWidth?: number, baseHeight?: number): boolean {
    const recent = this.recent;
    if (recent === null) {
      return false;
    }
    if (constraintsEqual(recent.constraints, constraints) && this.answers(recent, baseWidth, baseHeight)) {
      recent.swap(this);
      return true;
    }
    const older = this.older;
    if (
      older !== null &&
      constraintsEqual(older.constraints, constraints) &&
      this.answers(older, baseWidth, baseHeight)
    ) {
      older.swap(this);
      // Most recently used first: the measurement just set aside is
      // the likeliest to be asked for next.
      this.recent = older;
      this.older = recent;
      return true;
    }
    return false;
  }

  /** Whether a remembered measurement still stands, and was made against the same percentage base. */
  private answers(slot: MeasureSlot, baseWidth: number | undefined, baseHeight: number | undefined): boolean {
    return (
      slot.valid &&
      (!this.percentWidth || slot.baseWidth === baseWidth) &&
      (!this.percentHeight || slot.baseHeight === baseHeight)
    );
  }

  /**
   * The constraints this record already holds for a question, if it has
   * been asked it: the current ones or a remembered measurement's, with
   * the same base for a node a percentage sizes. Null when it has not.
   */
  heldQuestion(
    minWidth: number,
    maxWidth: number,
    minHeight: number,
    maxHeight: number,
    baseWidth: number | undefined,
    baseHeight: number | undefined
  ): Constraints | null {
    if (asks(this.lastConstraints, minWidth, maxWidth, minHeight, maxHeight) && this.sameBase(baseWidth, baseHeight)) {
      return this.lastConstraints;
    }
    const recent = this.recent;
    if (recent === null) {
      return null;
    }
    if (
      asks(recent.constraints, minWidth, maxWidth, minHeight, maxHeight) &&
      this.answers(recent, baseWidth, baseHeight)
    ) {
      return recent.constraints;
    }
    const older = this.older;
    return older !== null &&
      asks(older.constraints, minWidth, maxWidth, minHeight, maxHeight) &&
      this.answers(older, baseWidth, baseHeight)
      ? older.constraints
      : null;
  }

  /** Forgets every remembered measurement: the node's content changed. */
  forgetAlts(): void {
    if (this.recent !== null) {
      this.recent.valid = false;
      if (this.older !== null) {
        this.older.valid = false;
      }
    }
  }

  /**
   * Set by the parent before measuring this node: something outside it
   * reads a content-derived output beyond its constrained size — its
   * min-content width, intrinsic height or baseline. True until a
   * parent says otherwise, so an unflagged node is never a boundary.
   */
  contentMatters = true;

  /**
   * Set by the parent after measuring this node: the parent's layout
   * cannot change when this node's content does, because the sizes the
   * parent read were fixed by constraints or explicit lengths and
   * nothing content-derived was consulted. A change inside such a node
   * is laid out from the node itself (a relayout boundary, as Flutter
   * calls it) instead of from the root.
   */
  relayoutBoundary = false;

  measureDirty = true;
  placeDirty = true;
  /** Whether the node's children have been placed at least once, so its subtree can be shifted rather than placed. */
  placedOnce = false;
  transformDirty = false;
  /**
   * The `transform` property's value as the node was last laid out,
   * which is the one it was last drawn with: what `LayoutEngine` hands
   * a renderer as where a node whose transform just changed used to be
   * (see `LayoutMoves`). Unknown until the node is first placed.
   */
  placedTransform: unknown = undefined;
  placedTransformKnown = false;

  /**
   * Which layout pass last folded the node's properties onto this
   * record, and the percentage base they were folded against.
   *
   * A pass asks for the same node's properties several times over (the
   * measure walk, then again from whichever container places it), and
   * each ask re-reads about thirty properties and re-resolves every
   * length. `LayoutEngine.resolveLayoutProps` compares these three
   * against the pass it is in and returns early when they agree, which
   * is why the base is recorded and not just the pass number: the
   * engine reassigns the base as it descends, and a node measured
   * before its container's content box was known is genuinely resolved
   * twice against two different bases.
   *
   * Zero is "never resolved", and pass numbers start at one, so a fresh
   * record cannot match the pass it is first seen in.
   */
  propsPass = 0;
  propsBaseWidth: number | undefined = undefined;
  propsBaseHeight: number | undefined = undefined;
  /**
   * The node's `propertyVersion` when its layout properties were last
   * resolved, and whether that resolution read the node and nothing
   * else (no inherited direction, no scroll leader). Together with the
   * percentage base they let a later pass, a full one included, keep
   * what the last one resolved instead of reading forty properties
   * again; see `LayoutEngine.resolveLayoutProps`.
   *
   * **Not reset,** with the fields they vouch for: `reset()` leaves
   * every field `resolveLayoutProps` writes as it was, because these
   * say whether it is still right.
   */
  propsVersion = -1;
  propsFromNodeAlone = false;

  /**
   * Returns the record to the state a freshly constructed one is in,
   * so a full layout can reuse the object instead of replacing it.
   *
   * `layout()` used to drop every record and let the pass build new
   * ones, which is 5,001 objects of seventy fields for the benchmark
   * list, once per mount and once per resize notification: 71% of
   * everything a full pass allocated, and the largest part of the 10%
   * of it the collector was taking. The engine now keeps the object
   * and calls this instead, which is the same thing without the
   * garbage. Only the node stays, and it is the one field a record is
   * never reused across.
   *
   * **Every field above has to appear here, with the value it is
   * declared with,** or in the `reset` of the group that holds it, but
   * the two text memos, the resolved layout properties, which check
   * themselves, and the scroll offset and its bars' time, which are the
   * person's: kept across passes on purpose. A field that is added and not reset would carry
   * one pass's answer into the next, which is the kind of fault that
   * shows as a stale box on a screen and as nothing at all in a test
   * that lays out once. `LayoutRecord.spec.ts` compares a reset record
   * against a new one field by field so the omission fails loudly.
   */
  reset(): void {
    this.x = 0;
    this.y = 0;
    this.width = 0;
    this.height = 0;
    this.measuredWidth = 0;
    this.measuredHeight = 0;
    this.hasBaseline = false;
    this.baseline = 0;
    this.minContentWidth = 0;
    this.minContentHeight = 0;
    this.maxContentWidth = 0;
    this.intrinsicWidth = 0;
    this.intrinsicHeight = 0;
    this.flexMain = 0;
    this.flexBase = 0;
    this.flexMin = 0;
    this.flexMax = Infinity;
    this.flexMinAuto = false;
    this.extentMinX = 0;
    this.extentMinY = 0;
    this.extentMaxX = 0;
    this.extentMaxY = 0;
    this.leafRepeatable = false;
    this.wrappedUnder = null;
    this.steady = false;
    this.textBaseline = false;
    this.paintOrder = null;
    this.boundsMinX = 0;
    this.boundsMinY = 0;
    this.boundsMaxX = 0;
    this.boundsMaxY = 0;
    this.boundsUnbounded = true;
    if (this.scrolling !== NO_SCROLLING) {
      this.scrolling.reset();
    }
    if (this.unusual !== NOTHING_UNUSUAL) {
      this.unusual.reset();
    }
    this.lastConstraints = NEVER_MEASURED;
    this.arrangement = null;
    this.lastBaseWidth = undefined;
    this.lastBaseHeight = undefined;
    this.recent = null;
    this.older = null;
    this.contentMatters = true;
    this.relayoutBoundary = false;
    this.placedOnce = false;
    this.placedUnder = null;
    this.placedBaseWidth = undefined;
    this.placedBaseHeight = undefined;
    this.placedTransform = undefined;
    this.placedTransformKnown = false;
    this.measureDirty = true;
    this.placeDirty = true;
    this.transformDirty = false;
    this.propsPass = 0;
  }
}

/**
 * One remembered measurement: the constraints it answered and the
 * outputs it produced. A field per output rather than an array, for the
 * reason the record's own fields are: packing and unpacking arrays cost
 * 2.2% of a full pass in allocation alone.
 */
class MeasureSlot {
  valid = false;
  constraints: Constraints = NEVER_MEASURED;
  baseWidth: number | undefined = undefined;
  baseHeight: number | undefined = undefined;
  private measuredWidth = 0;
  private measuredHeight = 0;
  private minContentWidth = 0;
  private minContentHeight = 0;
  private maxContentWidth = 0;
  private intrinsicWidth = 0;
  private intrinsicHeight = 0;
  private hasBaseline = false;
  private baseline = 0;
  private contentWidth = 0;
  private steady = false;
  private textBaseline = false;
  private contentHeight = 0;

  /** Copies the record's current measurement in. */
  capture(rec: LayoutRecord): void {
    this.valid = true;
    this.constraints = rec.lastConstraints;
    this.baseWidth = rec.lastBaseWidth;
    this.baseHeight = rec.lastBaseHeight;
    this.measuredWidth = rec.measuredWidth;
    this.measuredHeight = rec.measuredHeight;
    this.minContentWidth = rec.minContentWidth;
    this.minContentHeight = rec.minContentHeight;
    this.maxContentWidth = rec.maxContentWidth;
    this.intrinsicWidth = rec.intrinsicWidth;
    this.intrinsicHeight = rec.intrinsicHeight;
    this.hasBaseline = rec.hasBaseline;
    this.baseline = rec.baseline;
    this.contentWidth = rec.contentWidth;
    this.steady = rec.steady;
    this.textBaseline = rec.textBaseline;
    this.contentHeight = rec.contentHeight;
  }

  /** Trades places with the record's current measurement. */
  swap(rec: LayoutRecord): void {
    const constraints = rec.lastConstraints;
    rec.lastConstraints = this.constraints;
    this.constraints = constraints;
    let base = rec.lastBaseWidth;
    rec.lastBaseWidth = this.baseWidth;
    this.baseWidth = base;
    base = rec.lastBaseHeight;
    rec.lastBaseHeight = this.baseHeight;
    this.baseHeight = base;
    let n: number = rec.measuredWidth;
    rec.measuredWidth = this.measuredWidth;
    this.measuredWidth = n;
    n = rec.measuredHeight;
    rec.measuredHeight = this.measuredHeight;
    this.measuredHeight = n;
    n = rec.minContentWidth;
    rec.minContentWidth = this.minContentWidth;
    this.minContentWidth = n;
    n = rec.minContentHeight;
    rec.minContentHeight = this.minContentHeight;
    this.minContentHeight = n;
    n = rec.maxContentWidth;
    rec.maxContentWidth = this.maxContentWidth;
    this.maxContentWidth = n;
    n = rec.intrinsicWidth;
    rec.intrinsicWidth = this.intrinsicWidth;
    this.intrinsicWidth = n;
    n = rec.intrinsicHeight;
    rec.intrinsicHeight = this.intrinsicHeight;
    this.intrinsicHeight = n;
    const had = rec.hasBaseline;
    rec.hasBaseline = this.hasBaseline;
    this.hasBaseline = had;
    n = rec.baseline;
    rec.baseline = this.baseline;
    this.baseline = n;
    n = rec.contentWidth;
    rec.contentWidth = this.contentWidth;
    this.contentWidth = n;
    const steady = rec.steady;
    rec.steady = this.steady;
    this.steady = steady;
    const textBaseline = rec.textBaseline;
    rec.textBaseline = this.textBaseline;
    this.textBaseline = textBaseline;
    n = rec.contentHeight;
    rec.contentHeight = this.contentHeight;
    this.contentHeight = n;
  }
}

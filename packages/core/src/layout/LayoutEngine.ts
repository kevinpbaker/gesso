import { DirtyFlags } from '../graph/DirtyFlags';
import type { UiNode } from '../graph/UiNode';
import { UiNodeType } from '../graph/UiNodeType';
import { subtreeBlurOf } from '../properties/UiBlur';
import { DEFAULT_TAB_SIZE, resolveOwnFontInto } from '../properties/UiTextFont';
import { resolveFitText, setFittedFont } from '../properties/UiFitText';
import { FitGroups } from './FitGroups';
import { fitFont, fittedLineHeight } from './FitText';
import type { UiFontFields } from '../properties/UiTextFont';
import type { UiBorderEdges } from '../properties/UiBorderStyle';
import { resolveSpacingValue } from '../properties/UiThemeSpacing';
import { editableSpansOf, resolvedSpansOf, textContentOf } from '../properties/UiTextStyle';
import { defaultEditableTextWrap, editorFor, shownTextOf } from '../editing/UiEditable';
import type { UiFrame } from '../scheduler/UiFrame';
import {
  AlignContent,
  CrossAxisAlignment,
  MainAxisAlignment,
  parseAlignContent,
  parseCrossAxisAlignment,
  parseMainAxisAlignment
} from './Alignment';
import { resolvePropertyByName, resolveString } from '../properties/UiPropertyResolver';
import {
  boxShadowReach,
  shadowsOf,
  textShadowReach,
  type UiBoxShadow,
  type UiTextShadow
} from '../properties/UiBoxShadow';
import { parseTransform, turnBox, turnsInDepth, pivotX, pivotY } from '../properties/UiTransform';
import { UiEnvironmentKeys } from '../environment/UiEnvironmentKeys';
import { isPercentLength, resolveLength } from './UiLength';
import type { UiTrackSize } from './UiLength';
import { autoRepeated, collapseEmptyRepeated, placeGridItems, sizeGridTracks } from './GridLayout';
import type { GridContribution, GridItemRequest, GridPlacement, GridTrackSizingResult } from './GridLayout';
import { FlexDirection, parseFlexDirection } from './FlexDirection';
import { MAX_MEASURES_PER_CHILD, isLayoutProtocol } from './CustomLayout';
import type { UiLayoutChild, UiLayoutContext, UiLayoutProtocol } from './CustomLayout';
import { LayoutRecord } from './LayoutRecord';
import type { ArrangementMemo, TextMemo } from './LayoutRecord';
import { overflowsForScrollbar, scrollBounds, scrollLeaderOf, scrollsFromRight } from './Scrollbars';
import { fillSubtreeBounds, refreshSubtreeBounds } from './SubtreeBounds';
import type { SubtreeBounds } from './SubtreeBounds';
import { CharacterCountTextMeasurer, fitsWidth, layoutFitsAnyWidth } from './TextMeasurer';
import type { ParagraphLayout, TextMeasureRequest, TextMeasurer, TextOverflow, TextWrap } from './TextMeasurer';
import type { LayoutMoves, MovedFrom } from './LayoutMoves';
import { accumulatedOffsetTo, hasTransformedChain, transformPointsIn, transformPointsOut } from './LayoutTransform';
import { asks, Constraints, constraintsEqual } from './LayoutTypes';
import type { LayoutBox, LayoutResult, LayoutStats, Size } from './LayoutTypes';
import { buildAxisExplanation, describeOverrides, labelNode, withOverrideSource } from './LayoutExplanation';
import type { AxisFacts, CustomLayoutExplanation, FlexFacts, LayoutExplanation } from './LayoutExplanation';

/** How long overlay scrollbars stay after the last scroll change. */
/** Lengths already reported as refused, by node, so each is said once. */
const refusedLengths = new WeakMap<UiNode, Set<string>>();

export const SCROLLBAR_LINGER_MS = 1200;
/** Portion of the linger during which the scrollbar fades out. */
export const SCROLLBAR_FADE_MS = 350;

/** Moves kept between two frames before the next is drawn whole instead; see `takeMoves`. */
const MOVES_LIMIT = 4096;

/** What `takeScrolled` answers when nothing scrolled, without a new array a frame. */
const NO_NODES: readonly UiNode[] = Object.freeze([]);

/** `recordMove` with no transform of its own: the one the node was laid out with. */
const KEEP_TRANSFORM = Symbol('keep transform');
/** Where a node laid out for the first time was: nowhere. */
const ADDED: MovedFrom = Object.freeze({
  extentMinX: 0,
  extentMinY: 0,
  extentMaxX: 0,
  extentMaxY: 0,
  x: 0,
  y: 0,
  width: 0,
  height: 0,
  stickyOffsetX: 0,
  stickyOffsetY: 0,
  transform: undefined,
  added: true
});
/**
 * How many times a pass re-places anchored nodes that moved because
 * something they are anchored to moved. One pass settles an overlay on
 * a box; a further pass settles an overlay anchored to that overlay.
 * The limit is what stops a cycle of anchors from spinning.
 */
const ANCHOR_CHAIN_LIMIT = 4;

/** Free space on a flex line smaller than this is float noise, not room. */
const FREE_SPACE_TOLERANCE = 1e-9;

/** An editable's text is the user's; runs are a property of a `Text` node. */

export interface ScrollAdjustment {
  container: UiNode;
  scrollX: number;
  scrollY: number;
}

/** A node's place in its scroll container, before a layout, for `LayoutEngine.anchorAdjustment`. */
export interface ScrollAnchor {
  readonly node: UiNode;
  readonly container: UiNode;
  /** The node's top below the container's, in the container's unscrolled content space: drawn, through any transform between them. */
  readonly offsetY: number;
}

/** How a sticky node's shift on one axis follows its scroll container's offset there: see \`stickyShift\`. */
export interface StickyTerm {
  readonly at: number;
  readonly min: number;
  readonly max: number;
}

/** A sticky node's scroll container, and its terms on each axis it sticks on (\`LayoutEngine.stickyTerms\`). */
export interface StickyTerms {
  readonly scroller: UiNode;
  readonly x: StickyTerm | null;
  readonly y: StickyTerm | null;
}

/** A sticky node's shift on one axis at its scroll container's offset there: \`clamp(offset + at, min, max)\`. */
export function stickyShift(term: StickyTerm, offset: number): number {
  return Math.min(Math.max(offset + term.at, term.min), term.max);
}

/**
 * Whether a node names any of the four logical horizontal insets, and
 * so needs its writing direction resolved before its box is worked
 * out.
 *
 * Four misses on a Map, on every measured node. The alternative is
 * resolving `textDirection` for every node whether or not anything
 * asked, which walks the environment chain and is what this exists to
 * avoid; the check is the same shape and price as the one `paddingX`
 * added to each side.
 */
function hasLogicalSpacing(props: ReadonlyMap<string, unknown>): boolean {
  return props.has('paddingStart') || props.has('paddingEnd') || props.has('marginStart') || props.has('marginEnd');
}

/** Where a run puts a child, when the run is the placing one. */
interface CustomPlacement {
  /** The content box's origin, in layout-root coordinates. */
  readonly x: number;
  readonly y: number;
  /** Its width, for mirroring a start coordinate. */
  readonly width: number;
  readonly mirrored: boolean;
}

/**
 * One call into a protocol's `layout`, and the fence around it.
 *
 * See `measureCustom` for what the fence is for. The two callbacks are
 * the only way out of it: one measures a child through the engine's
 * own `measure`, so a memo hit still counts as a memo hit, and one
 * assigns a box through `assignBox`, so a moved child invalidates
 * everything a moved child normally invalidates.
 */
class CustomLayoutRun {
  private readonly handles: CustomChildHandle[] = [];
  private readonly nodes: UiNode[] = [];
  private live = false;
  /** The widest any child measured, for the container's min-content width. */
  widestChild = 0;

  constructor(
    private readonly protocol: UiLayoutProtocol,
    private readonly constraints: Constraints,
    private readonly placement: CustomPlacement | null,
    private readonly context: UiLayoutContext,
    private readonly measureChild: (child: UiNode, constraints: Constraints) => Size,
    private readonly assign: (child: UiNode, x: number, y: number, size: Size) => void
  ) {}

  add(child: UiNode, data: unknown): void {
    this.nodes.push(child);
    this.handles.push(new CustomChildHandle(this.handles.length, data, this));
  }

  execute(): Size {
    this.live = true;
    let size: Size;
    try {
      size = this.protocol.layout(this.handles, this.constraints, this.context);
    } finally {
      this.live = false;
    }
    // Whatever the protocol left alone still has to be measured and
    // still has to have a box, or it would paint at wherever it was
    // last frame with whatever size it had then.
    for (let index = 0; index < this.handles.length; index++) {
      const handle = this.handles[index];
      if (handle.measures === 0) {
        this.live = true;
        try {
          // Loosened: a tight content box is the container's size, and
          // forcing a child the protocol never looked at to fill it
          // would be an arrangement rather than a fallback.
          handle.measure(new Constraints(0, this.constraints.maxWidth, 0, this.constraints.maxHeight));
        } finally {
          this.live = false;
        }
      }
      if (this.placement !== null && handle.position === null) {
        this.put(handle, 0, 0);
      }
    }
    if (!Number.isFinite(size.width) || !Number.isFinite(size.height)) {
      throw new Error(`The '${this.protocol.name}' layout returned ${size.width} × ${size.height}.`);
    }
    return { width: Math.max(0, size.width), height: Math.max(0, size.height) };
  }

  /** Called by a handle; see `UiLayoutChild.measure`. */
  runMeasure(handle: CustomChildHandle, constraints: Constraints): Size {
    this.assertLive('measure');
    if (handle.measures >= MAX_MEASURES_PER_CHILD) {
      throw new Error(
        `The '${this.protocol.name}' layout measured child ${handle.index} more than ${MAX_MEASURES_PER_CHILD} times ` +
          'in one pass. Measuring a child inside a loop over the others is what makes a layout quadratic; ' +
          'measure each child once, then arrange them from the sizes you have.'
      );
    }
    handle.measures++;
    const size = this.measureChild(this.nodes[handle.index], constraints);
    this.widestChild = Math.max(this.widestChild, size.width);
    return size;
  }

  /** Called by a handle; see `UiLayoutChild.place`. */
  runPlace(handle: CustomChildHandle, start: number, top: number): void {
    this.assertLive('place');
    if (!Number.isFinite(start) || !Number.isFinite(top)) {
      throw new Error(`The '${this.protocol.name}' layout placed child ${handle.index} at (${start}, ${top}).`);
    }
    if (this.placement !== null) {
      this.put(handle, start, top);
    } else {
      // The measuring run: remember it for `explain`, but assign
      // nothing. Every box is written by the placing run, which is the
      // one that knows where the container ended up.
      handle.position = { start, top };
    }
  }

  private put(handle: CustomChildHandle, start: number, top: number): void {
    const at = this.placement!;
    handle.position = { start, top };
    const x = at.mirrored ? at.x + at.width - start - handle.size.width : at.x + start;
    this.assign(this.nodes[handle.index], x, at.y + top, handle.size);
  }

  private assertLive(what: string): void {
    if (!this.live) {
      throw new Error(
        `The '${this.protocol.name}' layout tried to ${what} a child outside its own layout call. ` +
          'A child handle is valid only for the call it was given to.'
      );
    }
  }
}

/** A `UiLayoutChild`, and the only object a protocol is handed. */
class CustomChildHandle implements UiLayoutChild {
  size: Size = { width: 0, height: 0 };
  position: { start: number; top: number } | null = null;
  measures = 0;

  constructor(
    readonly index: number,
    readonly data: unknown,
    private readonly run: CustomLayoutRun
  ) {}

  measure(constraints: Constraints): Size {
    this.size = this.run.runMeasure(this, constraints);
    return this.size;
  }

  place(start: number, top: number): void {
    this.run.runPlace(this, start, top);
  }
}

/**
 * Swaps start for end, for an axis that runs the other way.
 *
 * `center` and `stretch` are symmetric and stay put; `baseline` is
 * only ever a vertical alignment and never reaches a mirrored axis.
 */
function mirrorAlignment(align: CrossAxisAlignment): CrossAxisAlignment {
  if (align === CrossAxisAlignment.Start) {
    return CrossAxisAlignment.End;
  }
  if (align === CrossAxisAlignment.End) {
    return CrossAxisAlignment.Start;
  }
  return align;
}

/** A `rasterize` node's content size and minimums, as its children last measured them; see `keepContent`. */
interface KeptContent {
  width: number;
  height: number;
  minWidth: number;
  minHeight: number;
}

interface FlexItem {
  child: UiNode;
  rec: LayoutRecord;
  /** Flex base size: max-content along the main axis, or flexBasis. */
  baseMain: number;
  /**
   * What the item's own content asks for along the main axis, which is
   * the base size again unless `flexBasis` replaced it. Kept apart from
   * `baseMain` because a container shrink-wrapping around an item that
   * starts flexing from zero has to wrap around the content, not
   * around the zero.
   */
  maxContentMain: number;
  /** Base size clamped to the item's min/max. */
  hypotheticalMain: number;
  finalMain: number;
  /** Cross size after the second measurement pass, margins excluded. */
  cross: number;
  /** Margins; auto ones start at 0 and grow when free space is shared out. */
  marginMainStart: number;
  marginMainEnd: number;
  marginCrossStart: number;
  marginCrossEnd: number;
  marginMainStartAuto: boolean;
  marginMainEndAuto: boolean;
  marginCrossStartAuto: boolean;
  marginCrossEndAuto: boolean;
  minMain: number;
  maxMain: number;
  grow: number;
  shrink: number;
  /**
   * Both of the item's first-pass sizes came from lengths or tight
   * constraints, not from content — a candidate relayout boundary.
   */
  sizeFree: boolean;
  align: CrossAxisAlignment;
  /** Resolution state (CSS Flexbox §9.7). */
  frozen: boolean;
  violation: number;
}

interface FlexLine {
  items: FlexItem[];
  cross: number;
  crossStart: number;
  /**
   * Main-axis space left after flexing and auto margins: below zero when
   * the items are longer than the line and cannot shrink to it.
   */
  free?: number;
  /** Cross-axis spacing from alignContent. */
  leading?: number;
  between?: number;
}

interface FlexConfig {
  row: boolean;
  isScroll: boolean;
  gapMain: number;
  gapLine: number;
  wrap: boolean;
  wrapReverse: boolean;
  mainReversed: boolean;
  /** A Column's cross axis is horizontal, so rtl swaps its start and end. */
  crossReversed: boolean;
  mainAlign: MainAxisAlignment;
  crossAlign: CrossAxisAlignment;
  alignContent: AlignContent;
  paddingMainStart: number;
  paddingCrossStart: number;
}

/** What `layoutGrid` works out: both axes' tracks, and where each item sits in them. */
interface GridResult {
  columns: GridTrackSizingResult;
  rows: GridTrackSizingResult;
  placements: GridPlacement<UiNode>[];
}

/**
 * A flex container's lines as its measurement left them: flexed,
 * measured at their final main sizes, each with its cross size and the
 * free space its resolution left (`FlexLine.free`). See
 * `LayoutRecord.arrangement`.
 */
interface FlexArrangement extends ArrangementMemo {
  readonly kind: 'flex';
  readonly lines: FlexLine[];
}

/** A grid's tracks and placements as its measurement sized them; see `LayoutRecord.arrangement`. */
interface GridArrangement extends ArrangementMemo {
  readonly kind: 'grid';
  /**
   * The parent's tracks a subgrid was laid out in. `publishSubgridTracks`
   * writes a new array whenever they move, so the same array is the
   * same tracks.
   */
  readonly subgridColumns: number[] | undefined;
  readonly grid: GridResult;
}

/**
 * Calculates geometry for a retained UiNode tree.
 *
 * Layout owns a separate projection of the graph (LayoutRecords
 * keyed by UiNode identity) so the graph stays structural and
 * the renderer/hit-testing read geometry from one place. The
 * engine knows nothing about Canvas, WebGPU, or the DOM: it
 * produces numbers only.
 *
 *   measure: bottom-up, dirty subtrees only, early-stop via
 *            idempotent measured-size comparison
 *   place:   top-down, dirty paths only, re-places a child's
 *            descendants only when its box actually changed
 *
 * Flex is two-pass, as in CSS: items are first measured at their
 * max-content size to obtain a flex base, the main axis is resolved,
 * and any item whose main size changed is measured again at that size
 * so a cross size that depends on it — wrapped text above all — comes
 * out right. The second pass only touches items that actually flexed.
 *
 * Scroll offset is a coordinate-space translation stored on the
 * container record; descendants keep content coordinates, so
 * scrolling never re-measures or re-places them.
 */
/**
 * Grows \`into\`'s extent to cover where \`child\` may paint: its box and
 * its own shadows if it clips, its extent if not, carried through the
 * child's own transform (\`childNode\`), which its extent does not
 * include: a name kept its size on screen by a scale is drawn well past
 * its box, and an ancestor culled by its box alone left it out of the
 * tiles it reached. True when it grew.
 */
function growExtent(into: LayoutRecord, child: LayoutRecord, childNode: UiNode): boolean {
  const { minX, minY, maxX, maxY } = carryExtent(
    child,
    childNode,
    child.clips ? child.x - child.paintReachLeft : child.extentMinX,
    child.clips ? child.y - child.paintReachTop : child.extentMinY,
    child.clips ? child.x + child.width + child.paintReachRight : child.extentMaxX,
    child.clips ? child.y + child.height + child.paintReachBottom : child.extentMaxY
  );
  if (minX >= into.extentMinX && minY >= into.extentMinY && maxX <= into.extentMaxX && maxY <= into.extentMaxY) {
    return false;
  }
  into.extentMinX = Math.min(into.extentMinX, minX);
  into.extentMinY = Math.min(into.extentMinY, minY);
  into.extentMaxX = Math.max(into.extentMaxX, maxX);
  into.extentMaxY = Math.max(into.extentMaxY, maxY);
  return true;
}

/** What \`carryExtent\` gives, written over by its next call. */
const carriedExtent = { minX: 0, minY: 0, maxX: 0, maxY: 0 };

/**
 * A box in the space of a child's extent, carried through the child's
 * own transform (\`childNode\`) as it is drawn: into the space its
 * parent's extent is in. Written into one scratch box, which the next
 * call writes over.
 */
export function carryExtent(
  child: LayoutRecord,
  childNode: UiNode,
  minX: number,
  minY: number,
  maxX: number,
  maxY: number
): Readonly<typeof carriedExtent> {
  const raw = childNode.properties.get('transform');
  const transform = raw === undefined ? undefined : parseTransform(raw);
  if (transform !== undefined) {
    if (turnsInDepth(transform)) {
      // Turned in depth about the pivot first, as it is drawn.
      const turned = { left: minX, top: minY, right: maxX, bottom: maxY };
      turnBox(transform, child.x + pivotX(transform, child.width), child.y + pivotY(transform, child.height), turned);
      minX = turned.left;
      minY = turned.top;
      maxX = turned.right;
      maxY = turned.bottom;
    }
    if (transform.rotation !== 0) {
      // Turned about anything: within a circle about its middle as wide as its scaled diagonal reaches.
      const reach =
        (Math.hypot(maxX - minX, maxY - minY) / 2) * Math.max(Math.abs(transform.scaleX), Math.abs(transform.scaleY)) +
        Math.hypot(
          child.x + pivotX(transform, child.width) - (minX + maxX) / 2,
          child.y + pivotY(transform, child.height) - (minY + maxY) / 2
        ) *
          2;
      const cx = (minX + maxX) / 2 + transform.translateX;
      const cy = (minY + maxY) / 2 + transform.translateY;
      minX = cx - reach;
      maxX = cx + reach;
      minY = cy - reach;
      maxY = cy + reach;
    } else {
      // Drawn at translate + origin + scale·(p − origin), as the renderer places it.
      const originX = child.x + pivotX(transform, child.width);
      const originY = child.y + pivotY(transform, child.height);
      const x0 = transform.translateX + originX + transform.scaleX * (minX - originX);
      const x1 = transform.translateX + originX + transform.scaleX * (maxX - originX);
      const y0 = transform.translateY + originY + transform.scaleY * (minY - originY);
      const y1 = transform.translateY + originY + transform.scaleY * (maxY - originY);
      minX = Math.min(x0, x1);
      maxX = Math.max(x0, x1);
      minY = Math.min(y0, y1);
      maxY = Math.max(y0, y1);
    }
  }
  carriedExtent.minX = minX;
  carriedExtent.minY = minY;
  carriedExtent.maxX = maxX;
  carriedExtent.maxY = maxY;
  return carriedExtent;
}

const reachScratch = { left: 0, top: 0, right: 0, bottom: 0 };

/**
 * Reads how far past its box a node paints (its outer shadows) into
 * its record. True when that changed.
 *
 * Rounded out to whole pixels plus one, because a browser's shadow blur
 * is an approximation of the Gaussian and need not stop exactly where
 * the arithmetic says. Too large costs a descent; too small culls a
 * shadow that is on screen.
 */
function readPaintReach(node: UiNode, rec: LayoutRecord): boolean {
  const value = node.properties.get('boxShadows');
  // A name on the theme's scale reaches as far as the theme's shadows of that size.
  const shadows =
    typeof value === 'string'
      ? shadowsOf(
          value,
          (node.environment?.get(UiEnvironmentKeys.theme) ?? UiEnvironmentKeys.theme.defaultValue)
            .shadows as unknown as { readonly [name: string]: readonly UiBoxShadow[] } | undefined
        )
      : (value as readonly UiBoxShadow[] | undefined);
  let left = 0;
  let top = 0;
  let right = 0;
  let bottom = 0;
  // A subtree blurred (`blur` on anything but a \`paint\` element) spreads past what it paints by three deviations,
  // where a Gaussian's tail is under a percent: its shadows too.
  const blur = node.type === UiNodeType.Paint ? 0 : subtreeBlurOf(node);
  // Text's shadows (`textShadows`, inherited) reach past its box as a box's do.
  const textShadows =
    node.type === UiNodeType.Text || node.type === UiNodeType.Button || node.type === UiNodeType.EditableText
      ? resolvePropertyByName<readonly UiTextShadow[]>(node, 'textShadows')
      : undefined;
  const shadowed = textShadows !== undefined && textShadows.length > 0;
  if ((Array.isArray(shadows) && shadows.length > 0) || blur > 0 || shadowed) {
    reachScratch.left = reachScratch.top = reachScratch.right = reachScratch.bottom = 0;
    if (Array.isArray(shadows) && shadows.length > 0) boxShadowReach(shadows, reachScratch);
    if (shadowed) textShadowReach(textShadows, reachScratch);
    left = reachOf(reachScratch.left + 3 * blur);
    top = reachOf(reachScratch.top + 3 * blur);
    right = reachOf(reachScratch.right + 3 * blur);
    bottom = reachOf(reachScratch.bottom + 3 * blur);
  }
  if (
    left === rec.paintReachLeft &&
    top === rec.paintReachTop &&
    right === rec.paintReachRight &&
    bottom === rec.paintReachBottom
  ) {
    return false;
  }
  rec.paintReachLeft = left;
  rec.paintReachTop = top;
  rec.paintReachRight = right;
  rec.paintReachBottom = bottom;
  return true;
}

function reachOf(value: number): number {
  return value > 0 ? Math.ceil(value) + 1 : 0;
}

/**
 * How far a scroller moves along one axis to reveal `start`..`end` in a
 * view of `size` from `view`: by the nearer edge, the least that shows
 * all of it.
 *
 * A target bigger than the view can't be shown whole. It's aligned by
 * its start, unless it already covers the view, which is CSSOM's
 * `nearest`: moving it by its end, as the nearer-edge rule would,
 * scrolled a page that opened with its first section focused to the
 * page's bottom.
 */
function revealShift(start: number, end: number, view: number, size: number): number {
  if (end - start > size) {
    const covers = start <= view && end >= view + size;
    return covers ? 0 : start - view;
  }
  if (start < view) {
    return start - view;
  }
  if (end > view + size) {
    return end - (view + size);
  }
  return 0;
}

/**
 * Where a stack puts a child that doesn't say. A box starts at the top
 * left, as a block does; a button centres its content both ways, as an
 * HTML button and the `Button` component do, so a label inside a fixed
 * height sits in the middle of it.
 */
function stackDefault(node: UiNode): CrossAxisAlignment {
  return node.type === UiNodeType.Button ? CrossAxisAlignment.Center : CrossAxisAlignment.Start;
}

/** Where an absolute node was placed: against which positioned node, and that node's box then. */
interface AbsoluteBlock {
  readonly box: LayoutBox;
  readonly of: UiNode;
}

/** An affine map as a canvas's matrix: x' = a·x + c·y + e, y' = b·x + d·y + f. */
type Affine = readonly [a: number, b: number, c: number, d: number, e: number, f: number];

const IDENTITY: Affine = [1, 0, 0, 1, 0, 0];

/** `outer` after `inner`: a point taken through `inner` first. */
function compose(outer: Affine, inner: Affine): Affine {
  const [a1, b1, c1, d1, e1, f1] = outer;
  const [a2, b2, c2, d2, e2, f2] = inner;
  return [
    a1 * a2 + c1 * b2,
    b1 * a2 + d1 * b2,
    a1 * c2 + c1 * d2,
    b1 * c2 + d1 * d2,
    a1 * e2 + c1 * f2 + e1,
    b1 * e2 + d1 * f2 + f1
  ];
}

/** A node's way out to the screen, through it and every ancestor; see `LayoutEngine.screenBoxVia`. */
interface ScreenWay {
  readonly map: Affine;
  /** Whether it or an ancestor has a transform. */
  readonly transformed: boolean;
}

/** The way out above the root: nothing moved, nothing transformed. */
const UNMOVED: ScreenWay = { map: IDENTITY, transformed: false };

/**
 * The most a child may take on an axis it is not made to fill.
 *
 * Equal limits mean a forced size, so a container with no room left (its
 * padding used up its height) told a centred child to be 0 high, and what
 * the child held was lost. As in CSS it only has no room there, and runs
 * over as it does with a pixel of room. The smallest number says so.
 */
function looseLimit(room: number): number {
  return room === 0 ? Number.MIN_VALUE : room;
}

/** The ways out `LayoutEngine.screenBoxVia` has worked out in one pass, by node: `new Map()` to start one. */
export type ScreenWays = Map<UiNode, ScreenWay>;

export class LayoutEngine {
  private records = new Map<UiNode, LayoutRecord>();
  /** A box's corners on their way through `projectBox` and `unprojectBox`. */
  private readonly cornerScratch = new Float64Array(8);
  /**
   * The records the previous full layout ended with, held for the
   * length of the next one so their objects can be reused.
   *
   * `layout()` starts every full pass with an empty map, because the
   * contract is that a node outside the subtree it lays out ends
   * without a record, and the only honest way to say that is to make
   * the pass re-add whatever it touches. Building the records again as
   * well is the part that was not necessary: on the benchmark list
   * that is 5,001 objects of eighty fields per pass, which was 71% of
   * everything a full pass allocated and most of the tenth of its time
   * the collector was taking. The record for a node the pass asks for
   * is lifted out of here, reset, and reused; a node the pass never
   * asks for is dropped with the map when the pass ends, exactly as
   * before.
   *
   * A record is only ever reused for the node it already belongs to,
   * so anything still holding one sees its own node's record cleared
   * rather than somebody else's values.
   *
   * Empty except while a full pass is running, so `record()`'s second
   * lookup costs nothing on an incremental frame.
   */
  private retiredRecords = new Map<UiNode, LayoutRecord>();
  private readonly scrollNodes = new Set<UiNode>();
  /**
   * Editables, which scroll their own text inside their box the way a
   * scroll container scrolls its children — the offset lives on the
   * record and is clamped every pass, but there are no scrollbars and
   * no children to translate, so they are kept apart from `scrollNodes`.
   */
  private readonly textScrollNodes = new Set<UiNode>();
  /**
   * The scroll containers and fields whose scrollbars were shown, by a
   * scroll or `revealScrollbars`, and may still be: what
   * `nextScrollbarChange` and `scrollbarsShowing` look through, after
   * every frame. A long document's fields are all in `textScrollNodes`,
   * and going through every one of them to find the one bar that shows
   * took a millisecond of the first frame of a scroll.
   */
  private readonly litScrollbars = new Set<UiNode>();
  /**
   * The editables whose text scroll needs clamping at the end of this
   * pass: the ones measured in it, whose extent may have changed, and
   * the ones whose offset was written. A field nothing touched keeps
   * the offset it had; clamping every editable every frame cost a
   * keystroke five thousand clamps in a 5,000-line document.
   */
  private readonly textScrollPending = new Set<UiNode>();
  /** Absolutely positioned nodes placed against an anchor node. */
  private readonly anchoredNodes = new Set<UiNode>();
  /** The anchor each of those nodes was last placed against. */
  private readonly anchorOf = new Map<UiNode, UiNode>();
  /**
   * The reverse index: which anchored nodes each anchor carries. A box
   * that moves consults it, so an anchor that moved for any reason
   * takes its overlays with it without every frame paying for the
   * question.
   */
  private readonly anchorDependents = new Map<UiNode, Set<UiNode>>();
  /** Anchored nodes whose anchor moved this frame, re-placed once it settles. */
  private readonly movedAnchored = new Set<UiNode>();
  /**
   * Every absolutely positioned node placed by its edges or at a point,
   * with the containing block it was placed against.
   *
   * Such a node is placed when its parent is, but its containing block
   * can be an ancestor further up: a panel pinned to the window's
   * corner from inside a column that keeps its size. When the window
   * grew, the column didn't move, so nothing placed the panel again,
   * and it stayed where the old corner was. A block that changes size
   * says so (`blockResized`), and the nodes whose block is no longer
   * the one they were placed against are placed again once the pass
   * settles.
   */
  private readonly absoluteBlocks = new Map<UiNode, AbsoluteBlock>();
  /** A positioned node, or the root, took a new box this pass; see `absoluteBlocks`. */
  private blockResized = false;
  /**
   * Which positioned nodes took a new box this pass, so only the nodes
   * placed against one of them are placed again. Checking every one
   * walked up from each to its block: a design tool's board has ten
   * thousand of them, and one comment pin's label growing checked all.
   */
  private readonly resizedBlocks = new Set<UiNode>();
  /**
   * The nodes asking for `lift`, in the order they asked.
   *
   * Kept as a set rather than rebuilt per pass because layout is
   * incremental: a node whose subtree was not re-placed this frame is
   * still lifted, and a list gathered during placement would have lost
   * it. Hit testing reads this, and it is empty in every frame nothing
   * is morphing, which is nearly all of them.
   */
  private readonly liftedNodes = new Set<UiNode>();
  /** position: 'sticky' nodes, re-offset whenever anything scrolls. */
  private readonly stickyNodes = new Set<UiNode>();
  /** Every `paint` node with a record; see `allPaintNodes`. */
  private readonly paintNodes = new Set<UiNode>();
  /** Every node marked `rasterize` when it was given a record; see `allRasterizedNodes`. */
  private readonly rasterizedNodes = new Set<UiNode>();
  /**
   * The content size each `rasterize` node last measured with its picture
   * live, for one that turns `keepPicture` on to keep: by then its
   * children may be gone, and its record, reset by a full pass, no longer
   * says what they measured.
   */
  private readonly keptContent = new Map<UiNode, KeptContent>();
  /**
   * The sticky nodes whose shift came out different this pass. A shift
   * moves a node without moving its box, so it is the one thing the
   * anchor index cannot hear about from `assignBox`; this is what the
   * overlays anchored inside a sticky header are asked about, and only
   * on a pass where something actually stuck or let go.
   */
  private readonly stickyShifted = new Set<UiNode>();
  private readonly textMeasurer: TextMeasurer;
  /** Where `measureLeaf` resolves a text node's font; read before anything else can resolve one. */
  private readonly fontScratch: UiFontFields = {
    fontSize: 0,
    fontFamily: '',
    fontWeight: 'normal',
    lineHeight: 0,
    letterSpacing: 0,
    wordSpacing: 0,
    tabSize: DEFAULT_TAB_SIZE,
    hyphens: 'manual',
    fontStyle: 'normal',
    fontStretch: 'normal',
    fontVariant: 'normal',
    fontVariantNumeric: 'normal',
    fontKerning: 'auto',
    lang: ''
  };
  /**
   * The definite size percentages resolve against while a container's
   * children are measured: its content box. Undefined on an axis whose
   * size is not yet known, which makes a percentage there behave as
   * `auto`, as CSS does with cyclic percentages.
   */
  private percentBase: { width: number | undefined; height: number | undefined } = {
    width: undefined,
    height: undefined
  };
  /**
   * Which layout pass this is, counted from one and bumped by every
   * `layout` and `layoutForFrame`. Records stamp it when their
   * properties are folded onto them, which is what lets
   * `resolveLayoutProps` tell "already done, this pass" from "done
   * under some earlier state of the tree".
   */
  private layoutPass = 0;
  private layoutRoot: UiNode | null = null;
  private rootConstraints: Constraints = Constraints.unbounded();
  /**
   * Bumped by anything that can move where a node is hit: every box
   * written, every pass that did any work at all, and every sticky
   * shift that came out different. Subtree bounds are a summary of the
   * records, and this is what keeps them from outliving the records
   * they summarise.
   *
   * A pass that changes nothing leaves it alone, which is the whole
   * point: a pointer crossing a still tree re-uses the same bounds
   * from the first move to the last.
   */
  private layoutVersion = 0;
  /**
   * Where the subtree bounds are out of date: everything, after a full
   * pass; otherwise the nodes whose box or children or transform
   * changed (`boundsMoved`) and the subtrees moved whole
   * (`boundsShifted`), which `refreshSubtreeBounds` fills in again with
   * their ancestors and nothing else.
   */
  private boundsWhole = true;
  private readonly boundsMoved = new Set<UiNode>();
  private readonly boundsShifted = new Set<UiNode>();
  /**
   * How many transforms changed: a transform moves no box, so it leaves
   * `layoutVersion` alone, and `geometryVersion` adds these to it.
   */
  private transformMoves = 0;
  /**
   * Bumped by anything that can change a node's place in the layout:
   * a box written or shifted, a record made, reset or dropped, a full
   * pass. Unlike `layoutVersion` it counts a box inside a container
   * scrolled this frame too, and unlike `geometryVersion` it leaves a
   * transform alone, which moves nothing in the layout. See
   * `flowVersion`.
   */
  private flowWrites = 0;
  /** Scroll containers whose record offset changed since `takeScrolled`. */
  private readonly offsetChanged = new Set<UiNode>();
  /**
   * The scroll containers whose offset this frame changed. A sticky
   * node shifted inside one of them moves nothing a renderer has not
   * been told of: the container is dirty, and it clips the node.
   */
  private readonly scrolledThisFrame = new Set<UiNode>();
  /**
   * What moved since a renderer last took it, and where from: see
   * `LayoutMoves` and `takeMoves`. False in `movesComplete` once
   * something moved that the map does not describe.
   */
  private moves = new Map<UiNode, MovedFrom>();
  /** Each node's `childMoveVersion` when its children were last noted for a reorder. */
  private readonly childMovesNoted = new WeakMap<UiNode, number>();
  private movesComplete = true;
  /**
   * The same, apart, for the subtrees a renderer asked for with
   * `trackMoves` (a surface's content): moves there are also here, but
   * a frame that moved too much elsewhere (a side panel laid out again)
   * leaves these complete.
   */
  private scopedMoves = new Map<UiNode, { nodes: Map<UiNode, MovedFrom>; complete: boolean }>();

  /** The texts that shrink together (`fitText.group`), by scope and name. */
  private readonly fitGroups = new FitGroups();

  constructor(textMeasurer: TextMeasurer = new CharacterCountTextMeasurer()) {
    this.textMeasurer = textMeasurer;
  }

  /**
   * The texts to lay out again because the size their `fitText.group`
   * takes changed after they were measured, once each. The runtime marks
   * them for layout and lays the frame out again before it paints, as
   * it does for a layout listener's writes.
   */
  takeRefits(): UiNode[] {
    return this.fitGroups.takeStale();
  }

  // ---------------------------------------------------------------------------
  // Public API
  // ---------------------------------------------------------------------------

  recordFor(node: UiNode): LayoutRecord | undefined {
    return this.records.get(node);
  }

  /**
   * Every `position: 'sticky'` node in the tree. A sticky node moves
   * with a scroll without its box moving, so a renderer keeping a
   * scroll container's pixels has to be told where they are.
   */
  allStickyNodes(): ReadonlySet<UiNode> {
    return this.stickyNodes;
  }

  /**
   * Every `paint` node that has been laid out and not removed. A
   * renderer reads it to make the pictures of those about to scroll
   * into view between frames, rather than in the frame they arrive in.
   */
  allPaintNodes(): ReadonlySet<UiNode> {
    return this.paintNodes;
  }

  /**
   * Every node that was marked `rasterize` when it was laid out, and
   * not removed since: a renderer reads it to draw the kept pixels of
   * those off screen between frames, before a pan or a zoom out brings
   * them into view. One marked later is found at the next full pass; one
   * unmarked stays in it, so a reader checks the property.
   */
  allRasterizedNodes(): ReadonlySet<UiNode> {
    return this.rasterizedNodes;
  }

  /**
   * Keeps the moves under `node` apart from the rest from now on, in
   * `LayoutMoves.scopes`, until `untrackMoves`: a renderer that keeps
   * pixels of that subtree alone reads only those.
   */
  trackMoves(node: UiNode): void {
    if (!this.scopedMoves.has(node)) {
      this.scopedMoves.set(node, { nodes: new Map(), complete: false });
    }
  }

  untrackMoves(node: UiNode): void {
    this.scopedMoves.delete(node);
  }

  /**
   * A box around everything in a node's subtree that could take a
   * point, so a hit test can pass the subtree over instead of
   * descending into it. Undefined for a node with no record, and
   * `boundsUnbounded` where no honest box exists (see `SubtreeBounds`).
   *
   * The bounds are computed for the whole tree at once, on the first
   * ask after anything moved, rather than kept up to date as layout
   * runs. That is not laziness for its own sake: an incremental pass
   * re-places only from a relayout boundary downwards, and a boundary
   * is any node whose container fixed its size, not just a clipping
   * one, so a descendant can move and grow past the cached bounds of
   * ancestors that were never re-placed. Filling every record from one
   * walk over boxes that have all settled cannot get that wrong, and
   * it costs four number reads a node on the frames where layout
   * changed rather than a walk of the tree on every pointer move.
   */
  subtreeBoundsFor(node: UiNode): SubtreeBounds | undefined {
    if (this.boundsWhole || this.boundsMoved.size + this.boundsShifted.size > this.wholeBoundsRefill()) {
      // A first pass, or one that moved so much that one walk of the
      // tree is cheaper than walks up from each change.
      if (this.layoutRoot !== null) {
        fillSubtreeBounds(this.layoutRoot, this.records);
        this.boundsWhole = false;
      }
      this.boundsMoved.clear();
      this.boundsShifted.clear();
    } else if (this.boundsMoved.size > 0 || this.boundsShifted.size > 0) {
      if (this.layoutRoot !== null) {
        refreshSubtreeBounds(this.boundsMoved, this.boundsShifted, this.layoutRoot, this.records);
      }
      this.boundsMoved.clear();
      this.boundsShifted.clear();
    }
    return this.records.get(node);
  }

  /**
   * A number that changes whenever a box may have moved: every box
   * written, every pass that did any work, every sticky shift and every
   * node newly given a transform. It is the counter subtree bounds are
   * kept honest by, read out for a renderer.
   *
   * What it deliberately does not count is a scroll offset on its own.
   * A scroll container's descendants keep their pre-scroll records, so
   * a frame that only scrolled leaves this alone, and that is what lets
   * Canvas2D tell a frame that scrolled a list from one that moved it.
   * The answer is conservative the other way: a pass that did work and
   * moved nothing still counts, because proving it moved nothing would
   * cost the walk the counter exists to avoid.
   */
  get geometryVersion(): number {
    return this.layoutVersion + this.transformMoves;
  }

  /**
   * A number that changes whenever a node's place in the layout may
   * have: its record box, which is what `worldBox` answers, or whether
   * it has a record at all. Written boxes count whether or not they
   * moved anything a renderer sees, inside a container scrolled this
   * frame included.
   *
   * A scroll offset on its own leaves it alone, as does a transform.
   * A listener that reads only a node's record (`LayoutNotifier.addFlow`)
   * has nothing to hear on a frame that left this unchanged, other than
   * a change to its own node's offset, which `takeScrolled` names.
   */
  get flowVersion(): number {
    return this.flowWrites;
  }

  /**
   * The scroll containers whose offset changed since the last call,
   * and empties the list. Almost always none or one: the list being
   * scrolled.
   */
  takeScrolled(): readonly UiNode[] {
    if (this.offsetChanged.size === 0) {
      return NO_NODES;
    }
    const scrolled = [...this.offsetChanged];
    this.offsetChanged.clear();
    return scrolled;
  }

  /** The node the last `layout` / `layoutForFrame` started from, if any. */
  get root(): UiNode | null {
    return this.layoutRoot;
  }

  /**
   * Why a node has the box it has: the constraints it was handed, what
   * its content asked for, which rule fixed each axis (a flex
   * resolution, a stretch, an explicit size, a clamp) and where a
   * change to it is laid out from. Reads the record and the node's
   * properties; computes nothing layout did not.
   *
   * `formatExplanation` prints the result; the playground's inspector
   * shows it for the hovered node.
   */
  explain(node: UiNode): LayoutExplanation {
    const rec = this.records.get(node);
    const flowParent = this.flowParentOf(node);
    const parent = node === this.layoutRoot ? null : flowParent;
    if (rec === undefined) {
      return this.unexplained(node, parent);
    }
    const isRoot = node === this.layoutRoot;
    const absolute = rec.absolute && !isRoot;
    const pRec = parent === null ? undefined : this.records.get(parent);
    const block = absolute ? this.containingBlockOf(node) : undefined;
    // Percentages resolve against what they resolved against in layout:
    // the containing block, the parent's content box, or the viewport.
    const savedBase = this.percentBase;
    this.percentBase =
      block !== undefined
        ? { width: block.width, height: block.height }
        : pRec === undefined
          ? this.rootPercentBase(this.rootConstraints)
          : {
              width: Math.max(0, pRec.width - pRec.paddingLeft - pRec.paddingRight),
              height: Math.max(0, pRec.height - pRec.paddingTop - pRec.paddingBottom)
            };
    const constraints = rec.lastConstraints;
    const effective = this.effectiveConstraints(node, constraints, undefined);
    const parentLabel = parent === null ? 'the viewport' : labelNode(parent);
    const clipsContent =
      rec.clips ||
      node.properties.get('textOverflow') === 'ellipsis' ||
      this.numberProp(node, 'maxLines') !== undefined;
    const isText =
      node.type === UiNodeType.Text || node.type === UiNodeType.Button || node.type === UiNodeType.EditableText;
    let childCount = 0;
    this.forEachLayoutChild(node, () => childCount++);
    const parentProtocol = parent === null || absolute ? undefined : parent.properties.get('layout');
    const customParent = isLayoutProtocol(parentProtocol) ? parentProtocol.name : undefined;
    const flexContainer =
      parent !== null &&
      !absolute &&
      (parent.type === UiNodeType.Row || parent.type === UiNodeType.Column || parent.type === UiNodeType.ScrollView);
    const flexFacts = (axis: 'width' | 'height'): FlexFacts | undefined => {
      if (!flexContainer || rec.flexMain !== (axis === 'width' ? 1 : 2)) {
        return undefined;
      }
      return {
        base: rec.flexBase,
        min: rec.flexMin,
        max: rec.flexMax,
        minAuto: rec.flexMinAuto,
        grow: rec.flexGrow,
        shrink: rec.flexShrink,
        basis: this.flexBasis(node, rec, axis === 'width' ? this.percentBase.width : this.percentBase.height),
        containerLabel: parentLabel,
        scroller: parent.type === UiNodeType.ScrollView
      };
    };
    const facts = (axis: 'width' | 'height'): AxisFacts => {
      const horizontal = axis === 'width';
      const base = horizontal ? this.percentBase.width : this.percentBase.height;
      const explicit = this.lengthProp(node, axis, base);
      const flex = flexFacts(axis);
      const parentMin = horizontal ? constraints.minWidth : constraints.minHeight;
      const parentMax = horizontal ? constraints.maxWidth : constraints.maxHeight;
      const tight = parentMin === parentMax && isFinite(parentMax);
      const inset =
        absolute &&
        (horizontal
          ? rec.left !== undefined && rec.right !== undefined
          : rec.top !== undefined && rec.bottom !== undefined) &&
        explicit === undefined;
      return {
        axis,
        isRoot,
        parentLabel,
        parentMin,
        parentMax,
        effectiveMin: horizontal ? effective.minWidth : effective.minHeight,
        effectiveMax: horizontal ? effective.maxWidth : effective.maxHeight,
        explicit,
        explicitRaw: node.properties.get(axis),
        ownMin: this.lengthProp(node, horizontal ? 'minWidth' : 'minHeight', base),
        ownMax: this.lengthProp(node, horizontal ? 'maxWidth' : 'maxHeight', base),
        content: horizontal ? rec.intrinsicWidth : rec.intrinsicHeight,
        measured: horizontal ? rec.measuredWidth : rec.measuredHeight,
        final: horizontal ? rec.width : rec.height,
        contentMin: horizontal ? rec.minContentWidth : rec.minContentHeight,
        padding: horizontal ? rec.paddingLeft + rec.paddingRight : rec.paddingTop + rec.paddingBottom,
        aspectRatio: rec.aspectRatio,
        flex,
        stretched: tight && !isRoot && explicit === undefined && flex === undefined && !inset,
        inset,
        gridArea: tight && parent !== null && parent.type === UiNodeType.Grid && explicit === undefined,
        customParent,
        clipsContent,
        isText,
        childCount
      };
    };
    const sources = describeOverrides(node);
    const width = withOverrideSource(buildAxisExplanation(facts('width')), sources?.width);
    const height = withOverrideSource(buildAxisExplanation(facts('height')), sources?.height);
    this.percentBase = savedBase;

    const position = rec.absolute ? 'absolute' : rec.sticky ? 'sticky' : rec.positioned ? 'relative' : 'static';
    return {
      node,
      laidOut: true,
      parent,
      box: { x: rec.x, y: rec.y, width: rec.width, height: rec.height },
      content: { width: rec.intrinsicWidth, height: rec.intrinsicHeight },
      measured: { width: rec.measuredWidth, height: rec.measuredHeight },
      constraints,
      effective,
      padding: { top: rec.paddingTop, right: rec.paddingRight, bottom: rec.paddingBottom, left: rec.paddingLeft },
      margin: { top: rec.marginTop, right: rec.marginRight, bottom: rec.marginBottom, left: rec.marginLeft },
      width,
      height,
      relayout: this.explainRelayout(node, rec),
      state: {
        measureDirty: rec.measureDirty,
        placeDirty: rec.placeDirty,
        measuredLastPass: this.trace ? this.stats.measuredNodes.includes(node) : undefined,
        position,
        clips: rec.clips
      },
      // A field scrolls its own text, so "why is the line cut off here"
      // has the same answer for it as for a scroll container.
      scroll:
        rec.scrollable || this.textScrollNodes.has(node)
          ? {
              scrollX: rec.scrollX,
              scrollY: rec.scrollY,
              contentWidth: rec.contentWidth,
              contentHeight: rec.contentHeight
            }
          : undefined,
      sources,
      custom: this.explainCustom(node, rec, childCount)
    };
  }

  /**
   * What a node's own layout protocol says about the arrangement.
   *
   * The protocol is asked after the pass, over handles that can be
   * read but neither measured nor placed: `explain` is a question, and
   * a question that moved boxes would be a second layout nothing
   * invalidated.
   */
  private explainCustom(node: UiNode, rec: LayoutRecord, childCount: number): CustomLayoutExplanation | undefined {
    const protocol = node.properties.get('layout');
    if (!isLayoutProtocol(protocol)) {
      return undefined;
    }
    const size = {
      width: Math.max(0, rec.width - rec.paddingLeft - rec.paddingRight),
      height: Math.max(0, rec.height - rec.paddingTop - rec.paddingBottom)
    };
    if (protocol.explain === undefined) {
      return { name: protocol.name, children: childCount, notes: [`'${protocol.name}' does not explain itself.`] };
    }
    const handles: UiLayoutChild[] = [];
    let index = 0;
    this.forEachLayoutChild(node, child => {
      const cRec = this.records.get(child);
      handles.push({
        index: index++,
        data: child.properties.get('layoutData'),
        size: { width: cRec?.width ?? 0, height: cRec?.height ?? 0 },
        position:
          cRec === undefined
            ? null
            : {
                start:
                  this.startEdge(node) === 'right'
                    ? rec.x + rec.paddingLeft + size.width - cRec.x - cRec.width
                    : cRec.x - rec.x - rec.paddingLeft,
                top: cRec.y - rec.y - rec.paddingTop
              },
        measure() {
          throw new Error(`'${protocol.name}' cannot measure a child from explain().`);
        },
        place() {
          throw new Error(`'${protocol.name}' cannot place a child from explain().`);
        }
      });
    });
    return {
      name: protocol.name,
      children: childCount,
      notes: protocol.explain(handles, size, {
        direction: this.startEdge(node) === 'right' ? 'rtl' : 'ltr',
        definiteWidth: size.width,
        definiteHeight: size.height
      })
    };
  }

  private unexplained(node: UiNode, parent: UiNode | null): LayoutExplanation {
    let reason: string;
    if (this.layoutRoot === null) {
      reason = 'nothing has been laid out yet';
    } else if (this.isFragment(node)) {
      reason = 'fragments are transparent anchors with no box of their own; explain one of its children';
    } else if (!this.isUnderRoot(node)) {
      reason = `it is not under the layout root ${labelNode(this.layoutRoot)}`;
    } else if (this.hiddenAncestor(node) !== null) {
      reason = `an ancestor (${labelNode(this.hiddenAncestor(node)!)}) has not been laid out`;
    } else {
      reason = 'it was added after the last layout pass and no frame has run since';
    }
    const empty = Constraints.unbounded();
    const zero = { width: 0, height: 0 };
    const axis = (name: 'width' | 'height') => ({
      axis: name,
      content: 0,
      measured: 0,
      final: 0,
      decidedBy: 'content' as const,
      reasons: [] as string[]
    });
    return {
      node,
      laidOut: false,
      notLaidOutReason: reason,
      parent,
      box: { x: 0, y: 0, width: 0, height: 0 },
      content: zero,
      measured: zero,
      constraints: empty,
      effective: empty,
      padding: { top: 0, right: 0, bottom: 0, left: 0 },
      margin: { top: 0, right: 0, bottom: 0, left: 0 },
      width: axis('width'),
      height: axis('height'),
      relayout: {
        boundary: false,
        contentMatters: true,
        root: this.layoutRoot ?? node,
        rootIsLayoutRoot: true,
        depth: this.depthOf(node)
      },
      state: { measureDirty: true, placeDirty: true, measuredLastPass: undefined, position: 'static', clips: false }
    };
  }

  /**
   * Where a change to the node's own layout properties is laid out
   * from — the same walk `markLayoutDirty` takes, without marking.
   */
  private explainRelayout(node: UiNode, rec: LayoutRecord): LayoutExplanation['relayout'] {
    let current: UiNode = node;
    let depth = 0;
    for (;;) {
      if (current === this.layoutRoot || current.parent === null) {
        break;
      }
      const cRec = this.records.get(current);
      if (current !== node && cRec?.relayoutBoundary && !cRec.displaced) {
        break;
      }
      current = current.parent;
      depth++;
    }
    return {
      boundary: rec.relayoutBoundary,
      contentMatters: rec.contentMatters,
      root: current,
      rootIsLayoutRoot: current === this.layoutRoot,
      depth
    };
  }

  private isUnderRoot(node: UiNode): boolean {
    for (let current: UiNode | null = node; current !== null; current = current.parent) {
      if (current === this.layoutRoot) {
        return true;
      }
    }
    return false;
  }

  /** The nearest non-fragment ancestor without a record, if any. */
  private hiddenAncestor(node: UiNode): UiNode | null {
    for (let current = node.parent; current !== null; current = current.parent) {
      if (!this.isFragment(current) && !this.records.has(current)) {
        return current;
      }
    }
    return null;
  }

  /**
   * Counters for the most recent `layout` / `layoutForFrame` call.
   * `measured` and `placed` count nodes whose measure or place actually
   * ran (memo hits are free and not counted); `relayoutRoots` counts
   * subtrees laid out from a relayout boundary instead of the root.
   */
  readonly stats: LayoutStats = {
    measured: 0,
    placed: 0,
    shifted: 0,
    relayoutRoots: 0,
    fullLayout: false,
    measuredNodes: []
  };

  /** Records the measured nodes in `stats.measuredNodes` (for inspectors and tests). */
  trace = false;

  /** Where the dirty walks of the current frame stopped. */
  private readonly relayoutRoots = new Set<UiNode>();

  /**
   * Full layout pass for a subtree. Every record in the subtree
   * is measured and placed; other records are dropped.
   */
  /**
   * Forgets every measurement, for when what text measures has changed
   * under an unchanged tree: a declared font face arrived, so every
   * width measured with its fallback is wrong. The caller marks the
   * root's subtree dirty; the next layout then re-measures every node
   * instead of trusting the sizes it had for the same constraints.
   */
  invalidateMeasurements(): void {
    for (const rec of this.records.values()) {
      rec.measureDirty = true;
      rec.placeDirty = true;
      rec.forgetAlts();
    }
  }

  layout(node: UiNode, constraints: Constraints): LayoutResult {
    this.layoutPass++;
    this.layoutVersion++;
    this.flowWrites++;
    this.movesIncomplete();
    this.boundsWhole = true;
    this.layoutRoot = node;
    this.rootConstraints = constraints;
    // The pass starts with no records and re-adds what it touches, so
    // that a node outside this subtree ends without one. The map that
    // held them is kept aside rather than cleared, so `record()` can
    // hand each node back the object it had; see `retiredRecords`.
    const retired = this.records;
    this.records = this.retiredRecords;
    if (this.records.size > 0) {
      // Only reachable if a previous pass threw part way through and
      // left its records behind; the contract is an empty map either way.
      this.records.clear();
    }
    this.retiredRecords = retired;
    this.liftedNodes.clear();
    this.scrollNodes.clear();
    this.textScrollNodes.clear();
    this.anchorOf.clear();
    this.anchorDependents.clear();
    this.movedAnchored.clear();
    this.blockResized = false;
    this.resizedBlocks.clear();
    this.resetStats();
    this.fullLayout(constraints);
    // A `fitText.group` whose size changed part way through the pass: its members measured before the change are
    // measured again at the size it came to. It settles in a pass or two; four at most.
    for (let again = 0; again < 4; again++) {
      const stale = this.fitGroups.takeStale();
      if (stale.length === 0) {
        break;
      }
      for (const refit of stale) {
        this.markLayoutDirty(refit);
      }
      this.fullLayout(constraints);
    }
    const rec = this.record(node);
    this.replaceStaleAbsolute();
    this.applyScroll();
    // Placement is one top-down walk, so an overlay placed before its
    // anchor saw a box the anchor has since been given, and an anchor
    // placed before the overlay reached the index moved without anything
    // to name. Scroll offsets are clamped only once the pass is over, so
    // every anchored node was placed against a list that had not
    // scrolled yet. Every box is final here, and a full layout has just
    // placed all of them, so each anchored node is settled once.
    for (const anchored of this.anchoredNodes) {
      this.movedAnchored.add(anchored);
    }
    this.replaceMovedAnchored();
    // Whatever is still in here belongs to a node this pass never
    // reached, which is exactly what a full layout drops.
    this.retiredRecords.clear();
    const isScroll = node.type === UiNodeType.ScrollView;
    return {
      root: node,
      box: { x: rec.x, y: rec.y, width: rec.width, height: rec.height },
      contentWidth: rec.contentWidth,
      contentHeight: rec.contentHeight,
      scrollX: rec.scrollX,
      scrollY: rec.scrollY,
      clip: isScroll
        ? { x: rec.scrollX, y: rec.scrollY, width: rec.width, height: rec.height }
        : { x: 0, y: 0, width: rec.width, height: rec.height }
    };
  }

  /**
   * What a frame that lays nothing out still changes here: how far past
   * its box each repainted node paints. `layoutForFrame` reads it too;
   * this is for a caller that has no layout to ask for. Without it a
   * shadow that grew on its own, under the pointer or with the theme,
   * was culled and redrawn by the reach it had before.
   */
  repaintForFrame(frame: UiFrame): void {
    for (const [node, flags] of frame.entries()) {
      if ((flags & DirtyFlags.Paint) !== 0) {
        this.refreshPaintReach(node);
      }
    }
  }

  /**
   * Incremental layout driven by a scheduler frame. Only dirty
   * subtrees are re-measured and re-placed; transform-only
   * changes skip layout entirely.
   */
  layoutForFrame(frame: UiFrame, constraints: Constraints, root?: UiNode): void {
    // The containers this frame scrolled, before anything is laid out:
    // a box written inside one of them is held in its clip (see
    // `heldByScroll`), whichever order the frame lists them in.
    this.scrolledThisFrame.clear();
    for (const [node, flags] of frame.entries()) {
      if (
        (flags & DirtyFlags.Transform) !== 0 &&
        node.type !== UiNodeType.EditableText &&
        this.records.get(node)?.scrollable === true
      ) {
        this.scrolledThisFrame.add(node);
      }
    }
    try {
      this.layoutFrame(frame, constraints, root);
    } finally {
      // Only for this frame's pass: a box written after it, by an
      // overlay or a later call, counts as it always did.
      this.scrolledThisFrame.clear();
    }
  }

  private layoutFrame(frame: UiFrame, constraints: Constraints, root?: UiNode): void {
    this.layoutPass++;
    if (root !== undefined) {
      this.layoutRoot = root;
      this.rootConstraints = constraints;
    } else if (this.layoutRoot === null) {
      throw new Error('LayoutEngine has no layout root. Call layout() first.');
    } else {
      this.rootConstraints = constraints;
    }

    this.resetStats();
    this.relayoutRoots.clear();
    if (this.boundsMoved.size + this.boundsShifted.size > this.wholeBoundsRefill()) {
      // Frames that nothing hit-tested between: past this many, the
      // next ask walks the whole tree anyway, and the nodes need not be
      // held on to until then, removed ones above all.
      this.boundsWhole = true;
      this.boundsMoved.clear();
      this.boundsShifted.clear();
    }
    let anyLayout = false;
    let meaningMayChange = false;
    let transformed = false;
    for (const [node, flags] of frame.entries()) {
      if ((flags & (DirtyFlags.Layout | DirtyFlags.Children | DirtyFlags.SubtreeLayout)) !== 0) {
        anyLayout = true;
        if (!this.leafLaidOutAlone(node, flags) && !this.heldByScroll(node, flags)) {
          meaningMayChange = true;
          // Its children changed, or its clip, or it stopped or started
          // sticking: whatever it drew, it drew inside its extent as it
          // stands, which is noted before anything is laid out again.
          if ((flags & (DirtyFlags.Layout | DirtyFlags.SubtreeLayout)) !== 0) {
            // Its own layout changed: its clip, its padding, whether it
            // sticks. Whatever it drew, it drew inside its extent as it
            // stands. A fragment has no record and is given none here.
            const rec = this.records.get(node);
            if (rec !== undefined) {
              this.recordMove(node, rec);
            }
          } else {
            // Only its children changed. One added says where it is, one
            // taken away where it was. Where one was moved among the
            // others, the rest are noted where they are: a reorder may
            // move none of them and still change which is drawn over
            // which. Not for a child added or taken away alone, which
            // leaves their order as it was: every one of them, noted,
            // was drawn again. A layer of 700 edges over a Mockz board,
            // a few of them coming and going as it was panned, was drawn
            // again over the whole view each time (2027-01-02). Its own
            // extent, an overlay layer the size of the surface, is not
            // the change.
            if ((this.childMovesNoted.get(node) ?? 0) !== node.childMoveVersion) {
              this.childMovesNoted.set(node, node.childMoveVersion);
              this.recordChildren(node);
            }
          }
        }
        // Its box may not move and still mean something new for its
        // bounds: children added or taken away, a clip let go.
        this.boundsMoved.add(node);
        // A node whose own layout properties changed may have a new
        // size, so it cannot bound its own relayout; one whose children
        // changed keeps its size and can.
        this.markLayoutDirty(node, (flags & DirtyFlags.Layout) === 0);
      }
      if ((flags & DirtyFlags.Paint) !== 0) {
        // A shadow is paint, so changing one lays nothing out, but it
        // moves where the node paints, which culling reads off the
        // extent.
        this.refreshPaintReach(node);
      }
      if ((flags & DirtyFlags.Transform) !== 0) {
        // A transform is the one thing a hit test reads straight off
        // the node rather than off the record, so a node whose transform
        // changed is drawn and hit somewhere its cached subtree bounds
        // never described: its own, carried out through the transform,
        // and its ancestors'. Only those are filled again, on the next
        // ask (`refreshSubtreeBounds`); the bounds beneath it are in its
        // own space and stand. The far more common member of this flag,
        // a scroll offset changing, asks nothing: a scroll container
        // clips, so its bounds are its own box whatever its offset, and
        // its descendants keep their pre-scroll coordinates.
        const transform = node.properties.get('transform');
        const rec = this.record(node);
        if (typeof transform === 'object' && transform !== null) {
          // Where it paints now, for its ancestors' culling: no layout runs to tell them.
          this.growExtentUp(node);
        }
        // One whose transform was taken away is asked too: its bounds are
        // still carried out through the transform it had.
        // A `hitSlop` is the other thing a hit test reads off the node,
        // and its bounds grow with it (`SubtreeBounds`), scroll container or not.
        const had = rec.placedTransformKnown ? rec.placedTransform : undefined;
        if (
          (typeof transform === 'object' && transform !== null) ||
          (typeof had === 'object' && had !== null) ||
          !rec.scrollable ||
          node.properties.get('hitSlop') !== undefined
        ) {
          this.transformMoves++;
          this.boundsMoved.add(node);
          // Where it was drawn is its extent under the transform it was
          // laid out with last; one first placed now was drawn nowhere.
          if (rec.placedOnce) {
            if (rec.placedTransformKnown) {
              this.recordMove(node, rec, rec.placedTransform);
            } else {
              this.movesIncomplete();
            }
          }
          rec.placedTransform = transform;
          rec.placedTransformKnown = true;
        }
        if (node.type === UiNodeType.EditableText) {
          rec.transformDirty = true;
          this.textScrollNodes.add(node);
          this.textScrollPending.add(node);
        } else if (rec.scrollable) {
          rec.transformDirty = true;
          this.scrollNodes.add(node);
        }
        // A node that does not scroll had its transform changed, which
        // moves it on screen and nothing in the layout. Kept with the
        // scroll containers, as it was, every name on a design tool's
        // board that a zoom had scaled was visited by every frame's
        // scroll pass after it, and by everything else that walks the
        // scroll containers, for as long as the board was open.
        transformed = true;
      }
    }
    if (transformed) {
      // An anchored node sits next to something that may just have
      // scrolled or moved; it is re-placed, cheaply, once the frame settles.
      for (const anchored of this.anchoredNodes) {
        this.movedAnchored.add(anchored);
      }
    }

    if (!anyLayout) {
      this.applyScroll();
      this.replaceMovedAnchored();
      return;
    }

    // Every box a pass writes bumps the version on its own, but a pass
    // can also change what a box means without moving it: a node that
    // stops clipping starts letting its children be hit outside it,
    // and its cached bounds are its own box. Work was done, so the
    // summary of it is thrown away. Not when all of it was leaves laid
    // out again (see `leafLaidOutAlone`): a leaf has no children to
    // let out, so a box it writes is the only thing it can move.
    if (meaningMayChange) {
      this.layoutVersion++;
    }
    this.blockResized = false;
    this.resizedBlocks.clear();
    this.relayout(constraints);
    this.replaceStaleAbsolute();
    this.applyScroll();
    this.replaceMovedAnchored();
  }

  /**
   * Lays out what the frame dirtied: from the root when a dirty walk
   * reached it, otherwise from each relayout boundary the walks stopped
   * at. A boundary that turns out to have changed size after all
   * (its flag was computed under an earlier layout) hands the work to
   * its parent's walk, so the result is always the one a full layout
   * would give.
   */
  private relayout(constraints: Constraints): void {
    const root = this.layoutRoot!;
    for (;;) {
      if (this.relayoutRoots.has(root)) {
        this.relayoutRoots.clear();
        this.fullLayout(constraints);
        return;
      }
      const next = this.outermostRelayoutRoot();
      if (next === null) {
        return;
      }
      this.relayoutRoots.delete(next);
      // A root inside another root's subtree is kept: the walk that
      // stopped at it did not dirty the nodes between the two, so the
      // outer root's measure may memo-hit that path and never reach it.
      // If the outer pass did reach it, its own pass is two memo hits.
      if (!this.relayoutAt(next)) {
        this.record(next).relayoutBoundary = false;
        this.markLayoutDirty(next.parent ?? root, true);
      }
    }
  }

  private fullLayout(constraints: Constraints): void {
    const root = this.layoutRoot!;
    this.stats.fullLayout = true;
    this.percentBase = this.rootPercentBase(constraints);
    const rootRec = this.record(root);
    rootRec.contentMatters = false;
    this.measure(root, this.rootMeasureConstraints(root, constraints));
    const rootBox = this.computeRootBox();
    this.assignBox(root, 0, 0, rootBox.width, rootBox.height);
    if (rootRec.placeDirty) {
      this.place(root);
    }
  }

  /**
   * Re-measures a boundary under the constraints its parent last gave
   * it and re-places its subtree in the box it already has. Returns
   * false when its size came out different, which means the parent
   * has to be involved after all.
   */
  private relayoutAt(node: UiNode): boolean {
    const rec = this.record(node);
    const flowParent = this.flowParentOf(node);
    const pRec = flowParent === null ? undefined : this.records.get(flowParent);
    // The node's own percentages resolve against the parent's content
    // box, which is final.
    this.percentBase =
      pRec === undefined
        ? this.rootPercentBase(this.rootConstraints)
        : {
            width: Math.max(0, pRec.width - pRec.paddingLeft - pRec.paddingRight),
            height: Math.max(0, pRec.height - pRec.paddingTop - pRec.paddingBottom)
          };
    const width = rec.width;
    const height = rec.height;
    this.stats.relayoutRoots++;
    this.measure(node, rec.lastConstraints);
    if (rec.measuredWidth !== width || rec.measuredHeight !== height) {
      return false;
    }
    rec.placeDirty = true;
    this.place(node);
    return true;
  }

  private outermostRelayoutRoot(): UiNode | null {
    let best: UiNode | null = null;
    let bestDepth = Infinity;
    for (const node of this.relayoutRoots) {
      const depth = this.depthOf(node);
      if (depth < bestDepth) {
        best = node;
        bestDepth = depth;
      }
    }
    return best;
  }

  private depthOf(node: UiNode): number {
    let depth = 0;
    for (let current = node.parent; current !== null; current = current.parent) {
      depth++;
    }
    return depth;
  }

  /**
   * A root without an explicit size fills bounded constraints
   * (computeRootBox), so it is measured tight there: its children then
   * see the definite size they will be placed in, and a stretched
   * child is measured once at that size instead of loose and again at
   * placement.
   */
  private rootMeasureConstraints(root: UiNode, constraints: Constraints): Constraints {
    const base = this.rootPercentBase(constraints);
    const fillsWidth = constraints.hasBoundedWidth() && this.lengthProp(root, 'width', base.width) === undefined;
    const fillsHeight = constraints.hasBoundedHeight() && this.lengthProp(root, 'height', base.height) === undefined;
    if (!fillsWidth && !fillsHeight) {
      return constraints;
    }
    return new Constraints(
      fillsWidth ? constraints.maxWidth : constraints.minWidth,
      constraints.maxWidth,
      fillsHeight ? constraints.maxHeight : constraints.minHeight,
      constraints.maxHeight
    );
  }

  private resetStats(): void {
    this.stats.measured = 0;
    this.stats.placed = 0;
    this.stats.shifted = 0;
    this.stats.relayoutRoots = 0;
    this.stats.fullLayout = false;
    this.stats.measuredNodes.length = 0;
  }

  /** Marks every record in a subtree as no boundary, without measuring. */
  private clearBoundaries(node: UiNode): void {
    const stack: UiNode[] = [node];
    while (stack.length > 0) {
      const current = stack.pop()!;
      const rec = this.records.get(current);
      if (rec !== undefined) {
        rec.relayoutBoundary = false;
        rec.contentMatters = true;
      }
      for (let child = current.firstChild; child !== null; child = child.nextSibling) {
        stack.push(child);
      }
    }
  }

  /**
   * Border box of a node in layout coordinates (relative to the
   * layout root). For scroll containers this is also the clip.
   */
  worldBoxTo(node: UiNode, out: LayoutBox): LayoutBox {
    const rec = this.records.get(node);
    if (rec === undefined) {
      out.x = 0;
      out.y = 0;
      out.width = 0;
      out.height = 0;
      return out;
    }
    accumulatedOffsetTo(node, this.records, out);
    out.width = rec.width;
    out.height = rec.height;
    return out;
  }

  worldBox(node: UiNode): LayoutBox {
    return this.worldBoxTo(node, { x: 0, y: 0, width: 0, height: 0 });
  }

  /**
   * Where a node is actually seen: its record box shifted by every
   * scroll ancestor's offset and by the sticky offsets of the node and
   * its ancestors. Records stay in pre-scroll coordinates; this is the
   * projection renderers and hit testing agree on.
   *
   * Transforms are not applied; `screenBox` applies its ancestors'.
   */
  visibleBox(node: UiNode): LayoutBox {
    const rec = this.records.get(node);
    if (rec === undefined) {
      return { x: 0, y: 0, width: 0, height: 0 };
    }
    let x = rec.x + rec.stickyOffsetX;
    let y = rec.y + rec.stickyOffsetY;
    for (let current = node.parent; current !== null; current = current.parent) {
      const ancestor = this.records.get(current);
      if (ancestor === undefined) {
        continue;
      }
      x += ancestor.stickyOffsetX;
      y += ancestor.stickyOffsetY;
      if (ancestor.scrollable) {
        x -= ancestor.scrollX;
        y -= ancestor.scrollY;
      }
    }
    return { x, y, width: rec.width, height: rec.height };
  }

  /**
   * Where a node's box is drawn on the canvas: `visibleBox`, carried
   * through the `transform` of every ancestor as well. A card under a
   * panned and zoomed camera box is drawn far from its record, which a
   * transform never moves, and this is the box beside which its tooltip
   * belongs and over which its accessibility element goes. Under a
   * rotation it is the box the turned corners span.
   *
   * The node's own transform is left out. It is what a node animates
   * itself with — a spinner turning, a dialog scaling in — and a box
   * that included it would wobble with the animation: the mirror's
   * rectangle for a spinner grew and shrank on every step, and a
   * tooltip on it shook. The ancestors' are where it is; its own is how
   * it is drawn there. A tree with no transform above the node gets
   * `visibleBox`'s answer exactly.
   *
   * `part`, when given, is a rectangle in the node's own coordinates
   * (its box's top-left corner is 0, 0) and is answered instead of the
   * whole box: a caret inside a text field, the padding strip around a
   * node in the inspector. Adding its offset to the whole box's corner
   * is right only at scale 1; under a zoomed parent the part is scaled
   * with the node and sits twice as far into it.
   */
  screenBox(node: UiNode, part?: LayoutBox): LayoutBox {
    const rec = this.records.get(node);
    if (rec === undefined) {
      return { x: 0, y: 0, width: 0, height: 0 };
    }
    if (!hasTransformedChain(node.parent)) {
      const seen = this.visibleBox(node);
      return part === undefined
        ? seen
        : { x: seen.x + part.x, y: seen.y + part.y, width: part.width, height: part.height };
    }
    return part === undefined
      ? this.projectBox(node, rec.x, rec.y, rec.width, rec.height)
      : this.projectBox(node, rec.x + part.x, rec.y + part.y, part.width, part.height);
  }

  /**
   * `screenBox` for many nodes in one pass, each ancestor's way to the
   * screen worked out once in `ways` and shared by every node below it.
   *
   * `screenBox` walks every ancestor of the node it is asked for, which
   * is right for one node and was most of a frame for many: a board's
   * held frames (`holdUnseen`) are asked for on every frame the camera
   * moves, three hundred of them each walking the same dozen ancestors
   * through the camera's transform, 0.8 s of a 6 s pan. Every step out
   * through an ancestor (its scroll, its transform, its sticky shift) is
   * an affine map, so an ancestor's whole way out is one, made from its
   * parent's.
   *
   * `ways` holds while nothing is laid out, transformed or scrolled: make
   * one for a pass over many nodes and drop it after. The box is the one
   * `screenBox` answers, to rounding.
   */
  screenBoxVia(node: UiNode, ways: ScreenWays): LayoutBox {
    const rec = this.records.get(node);
    if (rec === undefined) {
      return { x: 0, y: 0, width: 0, height: 0 };
    }
    const way = node.parent === null ? null : this.wayOut(node.parent, ways);
    if (way === null || !way.transformed) {
      return this.visibleBox(node);
    }
    // The node's own step leaves its transform out and has no scroll of its own to take: its sticky shift alone.
    const [a, b, c, d, e, f] = way.map;
    const left = rec.x + rec.stickyOffsetX;
    const top = rec.y + rec.stickyOffsetY;
    const right = left + rec.width;
    const bottom = top + rec.height;
    const corners = this.cornerScratch;
    corners[0] = a * left + c * top + e;
    corners[1] = b * left + d * top + f;
    corners[2] = a * right + c * top + e;
    corners[3] = b * right + d * top + f;
    corners[4] = a * left + c * bottom + e;
    corners[5] = b * left + d * bottom + f;
    corners[6] = a * right + c * bottom + e;
    corners[7] = b * right + d * bottom + f;
    return this.boundsOfCorners(corners);
  }

  /**
   * The map carrying points in `node`'s record space out to the screen,
   * through it and every ancestor, as `projectBox` carries them past each,
   * and whether any of them has a transform (`hasTransformedChain`): with
   * none, `screenBox` answers `visibleBox` instead.
   */
  /**
   * The map from a node's own layout pixels (where its children's records
   * are) to the screen: every scroll, sticky shift and transform on the
   * way out, its own included. \`[a, b, c, d, e, f]\`. \`ways\` as for
   * \`screenBoxVia\`: one per pass over many nodes.
   */
  contentToScreen(node: UiNode | null, ways: ScreenWays): readonly [number, number, number, number, number, number] {
    return (node === null ? UNMOVED : this.wayOut(node, ways)).map;
  }

  private wayOut(node: UiNode, ways: ScreenWays): ScreenWay {
    const known = ways.get(node);
    if (known !== undefined) {
      return known;
    }
    const outer = node.parent === null ? UNMOVED : this.wayOut(node.parent, ways);
    const transform = node.properties.get('transform');
    const step = this.stepOut(node);
    // Most ancestors move nothing, and share the way of the one above them: on a board, the many between the
    // camera and each frame's content. Composed, each was a map made for every node on every frame.
    const way: ScreenWay =
      step === IDENTITY
        ? outer
        : {
            map: outer.map === IDENTITY ? step : compose(outer.map, step),
            transformed: outer.transformed || (typeof transform === 'object' && transform !== null)
          };
    ways.set(node, way);
    return way;
  }

  /** One ancestor's step out, as an affine map: its scroll taken off, then its transform, then its sticky shift. */
  private stepOut(node: UiNode): Affine {
    const rec = this.records.get(node);
    if (rec === undefined) {
      return IDENTITY;
    }
    const scrollX = rec.scrollable ? rec.scrollX : 0;
    const scrollY = rec.scrollable ? rec.scrollY : 0;
    const transform = parseTransform(node.properties.get('transform'));
    if (transform === undefined) {
      const dx = rec.stickyOffsetX - scrollX;
      const dy = rec.stickyOffsetY - scrollY;
      return dx === 0 && dy === 0 ? IDENTITY : [1, 0, 0, 1, dx, dy];
    }
    // transformPointsOut: about the origin, scaled, turned, moved. A depth turn is not affine: it stands here as its
    // squeeze seen straight on (cos of the turn across), which is where its middle column's neighbours are drawn.
    const cos = Math.cos(transform.rotation);
    const sin = Math.sin(transform.rotation);
    const across = transform.scaleX * Math.cos(transform.rotateY ?? 0);
    const a = across * cos;
    const b = across * sin;
    const c = -transform.scaleY * sin;
    const d = transform.scaleY * cos;
    const originX = rec.x + pivotX(transform, rec.width);
    const originY = rec.y + pivotY(transform, rec.height);
    const e = originX + transform.translateX - a * originX - c * originY;
    const f = originY + transform.translateY - b * originX - d * originY;
    // The scroll is taken first, so it is carried through the transform.
    return [
      a,
      b,
      c,
      d,
      e - a * scrollX - c * scrollY + rec.stickyOffsetX,
      f - b * scrollX - d * scrollY + rec.stickyOffsetY
    ];
  }

  /**
   * Where a node's box is drawn: through its own transform as well as
   * every one above it, as `screenBox` is through those above it only.
   * What a picture of the node is cut from: a frame scaled to fit is
   * drawn at its scaled size, where its box is the size it is laid out at.
   */
  drawnBox(node: UiNode): LayoutBox {
    const rec = this.records.get(node);
    if (rec === undefined) {
      return { x: 0, y: 0, width: 0, height: 0 };
    }
    if (!hasTransformedChain(node)) {
      return this.visibleBox(node);
    }
    // As projectBox, with the node's own transform taken too.
    const corners = this.cornersOf(rec.x, rec.y, rec.width, rec.height);
    for (let current: UiNode | null = node; current !== null; current = current.parent) {
      const at = this.records.get(current);
      if (at === undefined) {
        continue;
      }
      if (current !== node && at.scrollable) {
        for (let i = 0; i < corners.length; i += 2) {
          corners[i] -= at.scrollX;
          corners[i + 1] -= at.scrollY;
        }
      }
      transformPointsOut(current, at, corners);
    }
    return this.boundsOfCorners(corners);
  }

  /**
   * Where everything under a node is drawn, through every transform
   * above it: its subtree's bounds, as `subtreeBoundsFor` left them,
   * projected as `screenBox` projects the node's own box. Null when the
   * subtree has no bounds to cull by (it draws past them, or has no
   * record). What a walk under a panned, zoomed parent passes a whole
   * subtree over by when none of it is on screen.
   */
  screenBounds(node: UiNode): LayoutBox | null {
    const rec = this.records.get(node);
    if (rec === undefined || rec.boundsUnbounded) {
      return null;
    }
    return this.projectBox(
      node,
      rec.boundsMinX,
      rec.boundsMinY,
      rec.boundsMaxX - rec.boundsMinX,
      rec.boundsMaxY - rec.boundsMinY
    );
  }

  /**
   * Where `node` sits in its nearest vertical scroll container, to hold
   * it there across a layout: taken before the layout, and handed to
   * `anchorAdjustment` after it. Null when the node has no box yet, or
   * no scroll container above it (one that follows another's scroll,
   * `scrollWith`, is passed over: its offset is not its own), or when
   * the node, its container or a node between them is
   * `overflowAnchor: 'none'`.
   */
  scrollAnchor(node: UiNode): ScrollAnchor | null {
    const rec = this.records.get(node);
    if (rec === undefined || node.properties.get('overflowAnchor') === 'none') {
      return null;
    }
    for (let current = node.parent; current !== null; current = current.parent) {
      // As CSS reads it: 'none' on a node opts out what is inside it,
      // and on the container, everything it scrolls.
      if (current.properties.get('overflowAnchor') === 'none') {
        return null;
      }
      const container = this.records.get(current);
      if (container === undefined || !container.scrollable || scrollLeaderOf(current) !== null) {
        continue;
      }
      // Scrolled out of sight, it is not what the person is looking at:
      // what they are looking at is left where it is, as without.
      const viewTop = container.y + container.scrollY;
      const span = this.spanIn(node, rec, current);
      if (span.bottom <= viewTop || span.top >= viewTop + container.height) {
        return null;
      }
      return { node, container: current, offsetY: span.top - container.y };
    }
    return null;
  }

  /**
   * The scroll that keeps an anchor where it was on screen after a
   * layout moved it within its container: content above it that grew
   * or shrank (a list of messages, a section opened) leaves it under
   * the pointer and the caret, as CSS's `overflow-anchor` does. Null
   * when it did not move, when it or its container has gone, or when
   * the container cannot scroll far enough to make up any of it.
   * Vertical only: content above is what pushes a column about.
   */
  anchorAdjustment(anchor: ScrollAnchor): ScrollAdjustment | null {
    const rec = this.records.get(anchor.node);
    const container = this.records.get(anchor.container);
    if (rec === undefined || container === undefined || !container.scrollable) {
      return null;
    }
    const moved = this.spanIn(anchor.node, rec, anchor.container).top - container.y - anchor.offsetY;
    if (Math.abs(moved) < 0.5) {
      return null;
    }
    const scrollY = this.clampScroll(container, 'y', container.scrollY + moved);
    if (scrollY === container.scrollY) {
      return null;
    }
    return { container: anchor.container, scrollX: container.scrollX, scrollY };
  }

  /**
   * Where a point of `node` is on screen, through every scroll and
   * transform above it: `at` is in the node's own box, its top left
   * when left out. Null when the node has no box. What `holdAdjustments`
   * compares a later layout's place with.
   */
  screenPoint(node: UiNode, at?: { readonly x: number; readonly y: number }): { x: number; y: number } | null {
    if (!this.records.has(node)) {
      return null;
    }
    const box = this.screenBox(node, { x: at?.x ?? 0, y: at?.y ?? 0, width: 0, height: 0 });
    return { x: box.x, y: box.y };
  }

  /**
   * `screenPoint` with every scroll above the node added back: where the
   * point would be on screen if nothing above it were scrolled. A scroll
   * moves the screen point and this sum by the same amount, so the two
   * readings differ only by what a layout moved. What `holdAdjustments`
   * holds against, so a scroll the person (or the application) makes in
   * the same frame as the layout change is left as it was made.
   */
  unscrolledPoint(node: UiNode, at?: { readonly x: number; readonly y: number }): { x: number; y: number } | null {
    const point = this.screenPoint(node, at);
    if (point === null) {
      return null;
    }
    for (let current = node.parent; current !== null; current = current.parent) {
      const container = this.records.get(current);
      if (container !== undefined && container.scrollable) {
        point.x += container.scrollX;
        point.y += container.scrollY;
      }
    }
    return point;
  }

  /**
   * The scrolls that put a point of `node` back where it was before a
   * layout moved it, `before` being what `unscrolledPoint` read then: on both axes,
   * the innermost scroll container first and what it cannot make up
   * passed to the next one out. `anchorAdjustment` holds the focused
   * node against content growing above it; this holds any node against
   * any layout change, a panel folding beside it or a column
   * re-centring, as far as there is room to scroll. Empty when it did
   * not move or nothing can scroll.
   *
   * A container's offset is taken to be in screen pixels, which it is
   * unless the container is itself drawn through a transform.
   */
  holdAdjustments(
    node: UiNode,
    before: { readonly x: number; readonly y: number },
    at?: { readonly x: number; readonly y: number }
  ): ScrollAdjustment[] {
    const now = this.unscrolledPoint(node, at);
    if (now === null) {
      return [];
    }
    let dx = now.x - before.x;
    let dy = now.y - before.y;
    const adjustments: ScrollAdjustment[] = [];
    for (let current = node.parent; current !== null; current = current.parent) {
      if (Math.abs(dx) < 0.5 && Math.abs(dy) < 0.5) {
        break;
      }
      const container = this.records.get(current);
      if (container === undefined || !container.scrollable || scrollLeaderOf(current) !== null) {
        continue;
      }
      const scrollX = this.clampScroll(container, 'x', container.scrollX + dx);
      const scrollY = this.clampScroll(container, 'y', container.scrollY + dy);
      if (scrollX !== container.scrollX || scrollY !== container.scrollY) {
        adjustments.push({ container: current, scrollX, scrollY });
      }
      dx -= scrollX - container.scrollX;
      dy -= scrollY - container.scrollY;
    }
    return adjustments;
  }

  /**
   * The scroll offsets each scroll ancestor would need so that `node`
   * is inside its viewport, `padding` pixels from the nearest edge,
   * innermost first. Nothing is changed: the caller writes the offsets
   * (scrollX/scrollY properties) and marks the containers dirty, which
   * is how GessoRuntime.scrollIntoView keeps a focused row on screen.
   *
   * `inner`, a box in the node's own coordinates, reveals that part of
   * the node instead of the whole — the caret of a tall editable.
   */
  revealAdjustments(node: UiNode, padding = 0, inner?: LayoutBox): ScrollAdjustment[] {
    const rec = this.records.get(node);
    if (rec === undefined) {
      return [];
    }
    const targetX = rec.x + (inner?.x ?? 0);
    const targetY = rec.y + (inner?.y ?? 0);
    const targetWidth = inner?.width ?? rec.width;
    const targetHeight = inner?.height ?? rec.height;
    const adjustments: ScrollAdjustment[] = [];
    // The target's edges in the layout root's pre-scroll frame, brought
    // into each successive scroller's content space by removing the
    // offsets of the scrollers passed on the way up.
    let innerScrollX = 0;
    let innerScrollY = 0;
    // A field scrolls its own text first: the caret comes into the
    // field's content box, and the ancestors then only have to bring
    // the field itself into view.
    if (inner !== undefined && this.textScrollNodes.has(node)) {
      const self = this.textScrollAdjustment(rec, targetX, targetY, targetWidth, targetHeight, padding);
      if (self.scrollX !== rec.scrollX || self.scrollY !== rec.scrollY) {
        adjustments.push({ container: node, scrollX: self.scrollX, scrollY: self.scrollY });
      }
      innerScrollX = self.scrollX;
      innerScrollY = self.scrollY;
    }
    if (hasTransformedChain(node.parent)) {
      this.revealThroughTransforms(
        node,
        rec,
        targetX - innerScrollX,
        targetY - innerScrollY,
        targetWidth,
        targetHeight,
        padding,
        adjustments
      );
      return adjustments;
    }
    for (let current = node.parent; current !== null; current = current.parent) {
      const container = this.records.get(current);
      if (container === undefined || !container.scrollable) {
        continue;
      }
      const left = targetX - innerScrollX - padding;
      const right = targetX + targetWidth - innerScrollX + padding;
      const top = targetY - innerScrollY - padding;
      const bottom = targetY + targetHeight - innerScrollY + padding;
      const viewLeft = container.x + container.scrollX;
      const viewTop = container.y + container.scrollY;
      let scrollX = container.scrollX + revealShift(left, right, viewLeft, container.width);
      let scrollY = container.scrollY + revealShift(top, bottom, viewTop, container.height);
      scrollX = this.clampScroll(container, 'x', scrollX);
      scrollY = this.clampScroll(container, 'y', scrollY);
      if (scrollX !== container.scrollX || scrollY !== container.scrollY) {
        adjustments.push({ container: current, scrollX, scrollY });
      }
      innerScrollX += scrollX;
      innerScrollY += scrollY;
    }
    return adjustments;
  }

  /**
   * `revealAdjustments` for a node with a `transform` above it: a page
   * laid out at full size and drawn zoomed inside a scroll container.
   * Records are where things would be with no transform, and a
   * container's offset is in the space it draws, so the target is
   * carried up through each ancestor's transform, as `projectBox`
   * carries it, and compared with each container in that container's
   * own content space. Compared as laid out, a caret low on a page
   * zoomed to 200% was found above the view and the view went to it at
   * half its depth.
   */
  private revealThroughTransforms(
    node: UiNode,
    rec: LayoutRecord,
    x: number,
    y: number,
    width: number,
    height: number,
    padding: number,
    adjustments: ScrollAdjustment[]
  ): void {
    const corners = this.cornersOf(x, y, width, height);
    // The node's own transform is how it is drawn where it is (see `screenBox`).
    transformPointsOut(node, rec, corners, false);
    for (let current = node.parent; current !== null; current = current.parent) {
      const container = this.records.get(current);
      if (container === undefined) {
        continue;
      }
      if (container.scrollable) {
        const box = this.boundsOfCorners(corners);
        const shiftX = revealShift(
          box.x - padding,
          box.x + box.width + padding,
          container.x + container.scrollX,
          container.width
        );
        const shiftY = revealShift(
          box.y - padding,
          box.y + box.height + padding,
          container.y + container.scrollY,
          container.height
        );
        const scrollX = this.clampScroll(container, 'x', container.scrollX + shiftX);
        const scrollY = this.clampScroll(container, 'y', container.scrollY + shiftY);
        if (scrollX !== container.scrollX || scrollY !== container.scrollY) {
          adjustments.push({ container: current, scrollX, scrollY });
        }
        for (let i = 0; i < corners.length; i += 2) {
          corners[i] -= scrollX;
          corners[i + 1] -= scrollY;
        }
      }
      transformPointsOut(current, container, corners);
    }
  }

  /**
   * A node's top and bottom in `container`'s content space (unscrolled),
   * through every transform between them: its record's, when there is
   * none. What `scrollAnchor` and `anchorAdjustment` measure a move with.
   */
  private spanIn(node: UiNode, rec: LayoutRecord, container: UiNode): { top: number; bottom: number } {
    if (!hasTransformedChain(node.parent)) {
      return { top: rec.y, bottom: rec.y + rec.height };
    }
    const corners = this.cornersOf(rec.x, rec.y, rec.width, rec.height);
    for (let current = node.parent; current !== null && current !== container; current = current.parent) {
      const ancestor = this.records.get(current);
      if (ancestor === undefined) {
        continue;
      }
      if (ancestor.scrollable) {
        for (let i = 0; i < corners.length; i += 2) {
          corners[i] -= ancestor.scrollX;
          corners[i + 1] -= ancestor.scrollY;
        }
      }
      transformPointsOut(current, ancestor, corners);
    }
    const box = this.boundsOfCorners(corners);
    return { top: box.y, bottom: box.y + box.height };
  }

  /**
   * Where a field must scroll its own text so that `target` — the caret,
   * padded — is inside its content box.
   *
   * The offset is not clamped to the record's content size, only to
   * zero: the caret is placed from the text as it is now, while the
   * record's extent is from the last pass and so is a keystroke behind
   * while typing at the end of a line. `applyScroll` clamps against the
   * fresh extent on the pass that follows, which is what pulls the
   * offset back when text is deleted.
   */
  private textScrollAdjustment(
    rec: LayoutRecord,
    targetX: number,
    targetY: number,
    targetWidth: number,
    targetHeight: number,
    padding: number
  ): { scrollX: number; scrollY: number } {
    const viewLeft = rec.x + rec.paddingLeft + rec.scrollX;
    const viewTop = rec.y + rec.paddingTop + rec.scrollY;
    const viewWidth = Math.max(0, rec.width - rec.paddingLeft - rec.paddingRight);
    const viewHeight = Math.max(0, rec.height - rec.paddingTop - rec.paddingBottom);
    const left = targetX - padding;
    const right = targetX + targetWidth + padding;
    const top = targetY - padding;
    const bottom = targetY + targetHeight + padding;
    let scrollX = rec.scrollX;
    let scrollY = rec.scrollY;
    if (left < viewLeft) {
      scrollX -= viewLeft - left;
    } else if (right > viewLeft + viewWidth) {
      scrollX += right - (viewLeft + viewWidth);
    }
    if (top < viewTop) {
      scrollY -= viewTop - top;
    } else if (bottom > viewTop + viewHeight) {
      scrollY += bottom - (viewTop + viewHeight);
    }
    return { scrollX: Math.max(0, scrollX), scrollY: Math.max(0, scrollY) };
  }

  /**
   * Shows a scroll container's scrollbars as if it had just scrolled:
   * the pointer is near them, or dragging one. True when that changes
   * how they look, because they were hidden or fading; false when they
   * were showing in full and only stay up longer, which needs no frame.
   */
  revealScrollbars(node: UiNode): boolean {
    const rec = this.records.get(node);
    if (rec === undefined) {
      return false;
    }
    const now = this.now();
    const showing = rec.scrollbarVisibleUntil - SCROLLBAR_FADE_MS > now;
    rec.scrollbarVisibleUntil = now + SCROLLBAR_LINGER_MS;
    this.litScrollbars.add(node);
    return !showing;
  }

  /** Every scroll container that has been laid out. */
  scrollContainers(): Iterable<UiNode> {
    return this.scrollNodes;
  }

  /** Every field that scrolls its own text (a multi-line input) that has been laid out. */
  textScrollContainers(): Iterable<UiNode> {
    return this.textScrollNodes;
  }

  /** Every \`position: sticky\` box that has been laid out. */
  stickyBoxes(): Iterable<UiNode> {
    return this.stickyNodes;
  }

  /**
   * The record of a scroll container or field whose scrollbars show at
   * `now`, or undefined. One whose time is up is dropped from
   * `litScrollbars`; showing its bars again puts it back.
   */
  private litRecord(node: UiNode, now: number): LayoutRecord | undefined {
    const rec = this.records.get(node);
    if (rec === undefined || rec.scrollbarVisibleUntil <= now) {
      this.litScrollbars.delete(node);
      return undefined;
    }
    if (!(rec.scrollable || rec.textScrollbars) || !(this.scrollNodes.has(node) || this.textScrollNodes.has(node))) {
      return undefined;
    }
    if (!overflowsForScrollbar(rec, 'x') && !overflowsForScrollbar(rec, 'y')) {
      return undefined;
    }
    return rec;
  }

  /**
   * When the next scrollbar changes appearance (starts fading or
   * disappears), or undefined when none is showing. Lets a host schedule
   * the repaint that a fade needs without polling.
   */
  nextScrollbarChange(now: number): number | undefined {
    let next: number | undefined;
    for (const node of this.litScrollbars) {
      const rec = this.litRecord(node, now);
      if (rec === undefined) {
        continue;
      }
      const fadeStart = rec.scrollbarVisibleUntil - SCROLLBAR_FADE_MS;
      const candidate = now < fadeStart ? fadeStart : now + 16;
      next = next === undefined ? candidate : Math.min(next, candidate);
    }
    return next;
  }

  /**
   * The nodes whose scrollbars are showing at \`now\`: what the next
   * fade or disappearance redraws, and nothing else. A host marks these
   * for its repaint rather than the root, so a renderer that draws only
   * what changed draws only them.
   */
  scrollbarsShowing(now: number): UiNode[] {
    const showing: UiNode[] = [];
    for (const node of this.litScrollbars) {
      if (this.litRecord(node, now) !== undefined) {
        showing.push(node);
      }
    }
    return showing;
  }

  /**
   * The visible window of a scroll container over its content,
   * in content coordinates.
   */
  contentWindow(node: UiNode): LayoutBox {
    const rec = this.records.get(node);
    if (rec === undefined) {
      return { x: 0, y: 0, width: 0, height: 0 };
    }
    return { x: rec.scrollX, y: rec.scrollY, width: rec.width, height: rec.height };
  }

  /**
   * Drops layout records for a removed subtree. Wired to
   * UiGraph's node-removal listener.
   */
  detachNode(node: UiNode, parent?: UiNode | null): void {
    // Where it was drawn, for the frame that draws over it: through the
    // parent it was taken from, now that it has none.
    this.keepRemoved(node, parent);
    this.flowWrites++;
    const stack: UiNode[] = [node];
    while (stack.length > 0) {
      const current = stack.pop()!;
      this.fitGroups.leave(current);
      this.records.delete(current);
      // A node removed part way through a full pass must not be handed
      // back the record it had when the pass reaches it.
      this.retiredRecords.delete(current);
      this.liftedNodes.delete(current);
      this.scrollNodes.delete(current);
      this.textScrollNodes.delete(current);
      this.litScrollbars.delete(current);
      this.textScrollPending.delete(current);
      this.anchoredNodes.delete(current);
      this.movedAnchored.delete(current);
      this.absoluteBlocks.delete(current);
      this.forgetAnchoring(current);
      this.stickyNodes.delete(current);
      this.stickyShifted.delete(current);
      this.offsetChanged.delete(current);
      this.paintNodes.delete(current);
      this.rasterizedNodes.delete(current);
      this.keptContent.delete(current);
      for (let child = current.firstChild; child !== null; child = child.nextSibling) {
        stack.push(child);
      }
    }
  }

  // ---------------------------------------------------------------------------
  // Measurement
  // ---------------------------------------------------------------------------

  private measure(node: UiNode, constraints: Constraints): void {
    const rec = this.record(node);
    if (this.isFragment(node)) {
      // Fragments are transparent graph anchors. Their children are
      // measured, but the fragment itself contributes zero size.
      this.forEachLayoutChild(node, child => this.measure(child, constraints));
      rec.measuredWidth = 0;
      rec.measuredHeight = 0;
      rec.measureDirty = false;
      return;
    }
    const base = this.percentBase;
    if (!rec.measureDirty) {
      if (constraintsEqual(rec.lastConstraints, constraints) && rec.sameBase(base.width, base.height)) {
        return;
      }
      if (rec.recallAlt(constraints, base.width, base.height)) {
        return;
      }
      rec.saveAlt();
      // A flex container asks an item for its height, and then asks again
      // with that height as its size. For a text at the same width that is
      // the same paragraph in the same box, so only the question is noted;
      // the first one stays among the alternates, for the next pass. It
      // was 2,000 of the 7,000 measures a resize of 500 paragraphs ran.
      const before = rec.lastConstraints;
      if (
        node.type === UiNodeType.Text &&
        rec.leafRepeatable &&
        before.minWidth === constraints.minWidth &&
        before.maxWidth === constraints.maxWidth &&
        before.minHeight === 0 &&
        before.maxHeight === Infinity &&
        constraints.minHeight <= rec.measuredHeight &&
        constraints.maxHeight >= rec.measuredHeight &&
        rec.sameBase(base.width, base.height)
      ) {
        rec.lastConstraints = constraints;
        rec.lastBaseWidth = base.width;
        rec.lastBaseHeight = base.height;
        return;
      }
      // A row or column asked again at the very size it wrapped to: its
      // lines are kept for that box, so placement has them already (see
      // `wrapsAround`). Only while that answer is the current one: one
      // recalled since was asked another question.
      if (
        rec.wrappedUnder === before &&
        constraints.minHeight === rec.measuredHeight &&
        constraints.maxHeight === rec.measuredHeight &&
        ((before.minWidth === constraints.minWidth && before.maxWidth === constraints.maxWidth) ||
          (constraints.minWidth === rec.measuredWidth && constraints.maxWidth === rec.measuredWidth)) &&
        rec.sameBase(base.width, base.height)
      ) {
        rec.wrappedUnder = constraints;
        rec.lastConstraints = constraints;
        rec.lastBaseWidth = base.width;
        rec.lastBaseHeight = base.height;
        return;
      }
    } else {
      rec.forgetAlts();
    }
    rec.wrappedUnder = null;
    rec.steady = false;
    rec.textBaseline = false;
    this.wrapping = null;
    this.stats.measured++;
    if (this.trace) {
      this.stats.measuredNodes.push(node);
    }
    rec.lastConstraints = constraints;
    rec.lastBaseWidth = this.percentBase.width;
    rec.lastBaseHeight = this.percentBase.height;
    this.resolveLayoutProps(node, rec);
    rec.hasBaseline = false;
    // Containers that know their min-content height set it as they
    // measure; everything else gets the content height below. A
    // negative value is "not set", so a measurer cannot leave a stale
    // one behind from the last constraints.
    rec.minContentHeight = -1;
    const effective = this.effectiveConstraints(node, constraints, rec);
    let size: Size;
    if (
      node.type === UiNodeType.Row ||
      node.type === UiNodeType.Column ||
      node.type === UiNodeType.ScrollView ||
      node.hasChildren()
    ) {
      size = this.measureContainer(node, rec, effective);
    } else {
      size = this.measureLeaf(node, rec, effective);
    }
    if (rec.aspectRatio !== undefined) {
      size = this.applyAspectRatio(size, rec.aspectRatio, effective);
    }
    // A baseline the node declares, for content the layout cannot read one from (a painted figure, math).
    const declared = this.numberProp(node, 'baseline');
    if (declared !== undefined && Number.isFinite(declared)) {
      rec.hasBaseline = true;
      rec.baseline = declared;
    }
    size = this.keepContent(node, rec, size);
    // The content's own size, before any explicit or parent size: the
    // "content size suggestion" a column uses for automatic minimums,
    // and what explain() reports the content asked for.
    rec.intrinsicWidth = size.width;
    rec.intrinsicHeight = size.height;
    if (rec.minContentHeight < 0) {
      rec.minContentHeight = size.height;
    }
    // A tight axis is the parent's decision (a flexed main size, a
    // stretched cross size, the viewport) and wins outright. A loose
    // axis only set the available space: content that cannot fit it
    // overflows, as in CSS, clamped by the node's own min/max alone.
    rec.measuredWidth =
      effective.minWidth === effective.maxWidth
        ? effective.minWidth
        : this.clamp(Math.max(size.width, effective.minWidth), rec.minWidth, rec.maxWidth);
    rec.measuredHeight =
      effective.minHeight === effective.maxHeight
        ? effective.minHeight
        : this.clamp(Math.max(size.height, effective.minHeight), rec.minHeight, rec.maxHeight);
    const wrapping = this.wrapping as FlexLine[] | null;
    this.wrapping = null;
    if (
      wrapping !== null &&
      // Its own width, not its content's: a limit its padding used up reads as a definite zero.
      effective.minWidth === effective.maxWidth &&
      rec.measuredHeight === size.height &&
      // Past the height it was held to, an item may have been cut to a bound the box does not have.
      rec.measuredHeight <= effective.maxHeight
    ) {
      const width = Math.max(0, rec.measuredWidth - rec.paddingLeft - rec.paddingRight);
      const height = Math.max(0, rec.measuredHeight - rec.paddingTop - rec.paddingBottom);
      const arrangement: FlexArrangement = {
        kind: 'flex',
        pass: this.layoutPass,
        content: new Constraints(width, width, height, height),
        contentMatters: rec.contentMatters,
        lines: wrapping
      };
      rec.arrangement = arrangement;
      rec.wrappedUnder = constraints;
    }
    // A ratio sizes one axis from the other, and fitted text picks its size by the height it is given.
    rec.leafRepeatable =
      rec.aspectRatio === undefined && !node.hasChildren() && node.properties.get('fitText') === undefined;
    if (node.hasChildren()) {
      rec.steady &&= !rec.clips;
    } else {
      rec.steady = rec.leafRepeatable;
      rec.textBaseline = node.type === UiNodeType.Text;
    }
    rec.measureDirty = false;
  }

  /** The constraints `ask` last made, which the next sibling is usually asked too. */
  private lastAsked: Constraints = Constraints.unbounded();

  /**
   * The question a node is about to be asked, as an object that exists
   * already wherever there is one: the record's own, if it holds an
   * answer to it, or else the one the node before was asked. `measure`
   * then finds the answer by identity, and nothing is allocated; a
   * resize asks every node of a page again, and made 1.2 of these each.
   *
   * Nothing writes to constraints once they are made, so any number of
   * records may hold one. What a record must not do is hold one object
   * for two questions, as `measure` tells by identity whether the answer
   * that wrapped is still the current one (`wrappedUnder`): under a
   * percentage the base is part of the question, so such a node is
   * handed only constraints it was asked against this base, or new ones.
   */
  private ask(
    rec: LayoutRecord,
    minWidth: number,
    maxWidth: number,
    minHeight: number,
    maxHeight: number
  ): Constraints {
    const base = this.percentBase;
    const held = rec.heldQuestion(minWidth, maxWidth, minHeight, maxHeight, base.width, base.height);
    if (held !== null) {
      return held;
    }
    if (rec.percentWidth || rec.percentHeight) {
      return new Constraints(minWidth, maxWidth, minHeight, maxHeight);
    }
    if (!asks(this.lastAsked, minWidth, maxWidth, minHeight, maxHeight)) {
      this.lastAsked = new Constraints(minWidth, maxWidth, minHeight, maxHeight);
    }
    return this.lastAsked;
  }

  /** The lines the flex container just measured wrapped around, for `measure` to keep by the size it settles on. */
  private wrapping: FlexLine[] | null = null;

  /**
   * A `rasterize` node's content size: what its children measure, noted
   * for later; or, with `keepPicture` on, what they last measured before
   * it was, so the picture it shows keeps the box it was drawn for while
   * its children are gone.
   */
  private keepContent(node: UiNode, rec: LayoutRecord, size: Size): Size {
    if (!this.rasterizedNodes.has(node)) {
      return size;
    }
    const kept = this.keptContent.get(node);
    if (node.properties.get('keepPicture') === true && kept !== undefined) {
      rec.minContentWidth = kept.minWidth;
      rec.minContentHeight = kept.minHeight;
      return { width: kept.width, height: kept.height };
    }
    const minHeight = rec.minContentHeight < 0 ? size.height : rec.minContentHeight;
    if (kept === undefined) {
      this.keptContent.set(node, { width: size.width, height: size.height, minWidth: rec.minContentWidth, minHeight });
    } else {
      kept.width = size.width;
      kept.height = size.height;
      kept.minWidth = rec.minContentWidth;
      kept.minHeight = minHeight;
    }
    return size;
  }

  private measureContainer(node: UiNode, rec: LayoutRecord, effective: Constraints): Size {
    const content = this.contentConstraints(rec, effective);
    // Checked before the node's type is looked at, so a Row or a Grid
    // carrying a protocol is arranged by it rather than by two
    // algorithms disagreeing about the same children.
    const protocol = node.properties.get('layout');
    if (isLayoutProtocol(protocol)) {
      // The protocol is given constraints of its own: these may be the ones other records hold.
      const own = new Constraints(content.minWidth, content.maxWidth, content.minHeight, content.maxHeight);
      return this.measureCustom(node, rec, protocol, own);
    }
    if (node.type === UiNodeType.ScrollView) {
      return this.measureScroll(node, rec, content);
    }
    if (node.type === UiNodeType.Row || node.type === UiNodeType.Column) {
      return this.measureFlex(
        node,
        rec,
        content,
        node.type === UiNodeType.Row ? FlexDirection.Row : FlexDirection.Column
      );
    }
    if (node.type === UiNodeType.Grid) {
      return this.measureGrid(node, rec, content);
    }
    return this.measureStack(node, rec, content);
  }

  // ---------------------------------------------------------------------------
  // Grid
  // ---------------------------------------------------------------------------

  private measureGrid(node: UiNode, rec: LayoutRecord, content: Constraints): Size {
    const paddingH = rec.paddingLeft + rec.paddingRight;
    const paddingV = rec.paddingTop + rec.paddingBottom;
    const availableWidth = this.definiteAxis(content, 'width');
    const availableHeight = this.definiteAxis(content, 'height');
    const grid = this.layoutGrid(node, content, availableWidth, availableHeight);
    // Placement sizes the tracks against a definite box, so only a
    // measurement that had one can have done its work for it.
    let arrangement: GridArrangement | null = null;
    if (availableWidth !== undefined && availableHeight !== undefined) {
      arrangement = {
        kind: 'grid',
        pass: this.layoutPass,
        content,
        contentMatters: rec.contentMatters,
        subgridColumns: rec.subgridColumns,
        grid
      };
    }
    rec.arrangement = arrangement;
    rec.minContentWidth = paddingH + grid.columns.minTotal;
    const first = grid.placements[0];
    if (first !== undefined) {
      const cRec = this.record(first.item);
      rec.hasBaseline = true;
      rec.baseline =
        rec.paddingTop +
        grid.rows.tracks[first.rowStart].offset +
        cRec.marginTop +
        (cRec.hasBaseline ? cRec.baseline : cRec.measuredHeight);
    }
    return { width: paddingH + grid.columns.total, height: paddingV + grid.rows.total };
  }

  private placeGrid(node: UiNode, rec: LayoutRecord): void {
    const contentX = rec.x + rec.paddingLeft;
    const contentY = rec.y + rec.paddingTop;
    const contentWidth = Math.max(0, rec.width - rec.paddingLeft - rec.paddingRight);
    const contentHeight = Math.max(0, rec.height - rec.paddingTop - rec.paddingBottom);
    // The box is final: tracks are sized against it, percentages resolve.
    const content = new Constraints(contentWidth, contentWidth, contentHeight, contentHeight);
    const kept = this.takeArrangement(rec, 'grid', content) as GridArrangement | null;
    const grid =
      kept !== null && kept.subgridColumns === rec.subgridColumns
        ? kept.grid
        : this.layoutGrid(node, content, contentWidth, contentHeight);
    const gridX = parseCrossAxisAlignment(node.properties.get('x')) ?? CrossAxisAlignment.Stretch;
    const gridY = parseCrossAxisAlignment(node.properties.get('y')) ?? CrossAxisAlignment.Stretch;
    // Under rtl the first column line is the right edge. The tracks are
    // sized identically either way, so the whole column axis is
    // mirrored in one place here rather than in the sizing: an area is
    // reflected across the content box, and the alignment inside it
    // with it. `justifyContent`'s distribution is already in the track
    // offsets and reflects with them.
    const mirrored = this.startEdge(node) === 'right';
    const savedBase = this.percentBase;
    for (const placement of grid.placements) {
      const child = placement.item;
      const cRec = this.record(child);
      const area = this.gridArea(grid, placement);
      if (mirrored) {
        area.x = contentWidth - area.x - area.width;
      }
      this.percentBase = { width: area.width, height: area.height };
      this.resolveLayoutProps(child, cRec);
      const alignX = this.stackAlignment(child, 'selfX', 'width', gridX, mirrored);
      const alignY = this.stackAlignment(child, 'selfY', 'height', gridY);
      const availableWidth = Math.max(0, area.width - cRec.marginLeft - cRec.marginRight);
      const availableHeight = Math.max(0, area.height - cRec.marginTop - cRec.marginBottom);
      this.measure(
        child,
        this.ask(
          cRec,
          alignX === CrossAxisAlignment.Stretch ? availableWidth : 0,
          alignX === CrossAxisAlignment.Stretch ? availableWidth : looseLimit(availableWidth),
          alignY === CrossAxisAlignment.Stretch ? availableHeight : 0,
          alignY === CrossAxisAlignment.Stretch ? availableHeight : looseLimit(availableHeight)
        )
      );
      const x =
        contentX + area.x + cRec.marginLeft + this.stackOffset(alignX, availableWidth, cRec.measuredWidth, mirrored);
      const y = contentY + area.y + cRec.marginTop + this.stackOffset(alignY, availableHeight, cRec.measuredHeight);
      this.assignBox(child, x, y, cRec.measuredWidth, cRec.measuredHeight);
    }
    this.percentBase = savedBase;
  }

  /**
   * Places the grid's items and sizes both axes' tracks (GridLayout.ts
   * does the arithmetic). Columns are sized from the items' intrinsic
   * widths, then rows from the items' heights at their column widths —
   * the same two-step CSS Grid takes, which is what lets text in a cell
   * wrap at its column and decide its row's height.
   */
  private layoutGrid(
    node: UiNode,
    content: Constraints,
    availableWidth: number | undefined,
    availableHeight: number | undefined
  ): GridResult {
    const autoColumns = this.trackSize(node, 'autoColumns');
    const autoRows = this.trackSize(node, 'autoRows');
    const flow = node.properties.get('autoFlow') === 'column' ? 'column' : 'row';
    const gap = this.spaceProp(node, 'gap') ?? 0;
    const columnGap = this.spaceProp(node, 'columnGap') ?? gap;
    const rowGap = this.spaceProp(node, 'rowGap') ?? gap;
    // An automatic repeat (repeat('auto-fit', …)) counted out at the axis's definite size: GridLayout.ts.
    const columnList = autoRepeated(this.trackList(node, 'columns'), availableWidth, columnGap);
    const rowList = autoRepeated(this.trackList(node, 'rows'), availableHeight, rowGap);
    const columnsProp = columnList.sizes;
    const rowsProp = rowList.sizes;
    const gridX = parseCrossAxisAlignment(node.properties.get('x')) ?? CrossAxisAlignment.Stretch;

    // A subgrid's own tracks come from its parent, so its own `columns`
    // prop is not read here: the tracks it has are the span it was
    // given, and its cells are placed into those.
    const subgridded = this.subgridColumns(node);
    const explicitColumns = subgridded?.tracks.length ?? columnsProp.length;
    const requests = this.gridRequests(node, explicitColumns);
    const placed = placeGridItems(requests, explicitColumns, rowsProp.length, flow);
    const keptColumns =
      subgridded === undefined
        ? collapseEmptyRepeated(placed, columnsProp, columnList.repeated, 'column')
        : columnsProp;
    const keptRows = collapseEmptyRepeated(placed, rowsProp, rowList.repeated, 'row');
    const columnSizes = subgridded?.tracks ?? this.fillTracks(keptColumns, placed.columnCount, autoColumns);
    const rowSizes = this.fillTracks(keptRows, placed.rowCount, autoRows);
    const effectiveColumnGap = subgridded?.gap ?? columnGap;

    const savedBase = this.percentBase;
    this.percentBase = { width: availableWidth, height: availableHeight };

    // Columns: from each item's min- and max-content width — except a
    // subgrid item, whose own children contribute to the tracks it
    // spans, one per column, so the parent sizes a column from the
    // cells in it rather than from a row treated as one lump.
    const gridRec = this.record(node);
    const columnItems: Array<{ start: number; end: number; contribution: GridContribution }> = [];
    for (const placement of placed.placements) {
      const cRec = this.record(placement.item);
      this.resolveLayoutProps(placement.item, cRec);
      if (this.isSubgrid(placement.item)) {
        cRec.contentMatters = true;
        cRec.relayoutBoundary = false;
        this.collectSubgridColumns(placement, columnItems);
        continue;
      }
      // Tracks are sized from the items' content unless both of an
      // item's sizes are lengths.
      const explicitBoth =
        this.lengthProp(placement.item, 'width', undefined) !== undefined &&
        this.lengthProp(placement.item, 'height', undefined) !== undefined;
      cRec.contentMatters = gridRec.contentMatters || !explicitBoth;
      this.measure(placement.item, this.ask(cRec, 0, Infinity, 0, Infinity));
      cRec.relayoutBoundary = explicitBoth && !cRec.contentMatters && cRec.aspectRatio === undefined && !cRec.displaced;
      const marginH = cRec.marginLeft + cRec.marginRight;
      const contribution: GridContribution = {
        min: this.minContentContribution(placement.item, cRec) + marginH,
        max: cRec.measuredWidth + marginH
      };
      columnItems.push({ start: placement.columnStart, end: placement.columnEnd, contribution });
    }
    const columns = sizeGridTracks({
      sizes: columnSizes,
      available: availableWidth,
      gap: effectiveColumnGap,
      distribution: parseAlignContent(node.properties.get('justifyContent')),
      items: columnItems
    });

    // Every subgrid row now knows the widths it must lay its cells out
    // in, before it is measured for its own row's height below.
    for (const placement of placed.placements) {
      if (this.isSubgrid(placement.item)) {
        this.publishSubgridTracks(placement, columns, effectiveColumnGap);
      }
    }

    // Rows: from each item's height at the width its column area gives it.
    const rowItems = placed.placements.map(placement => {
      const cRec = this.record(placement.item);
      const areaWidth = this.spanExtent(columns, placement.columnStart, placement.columnEnd, effectiveColumnGap);
      const alignX = this.stackAlignment(placement.item, 'selfX', 'width', gridX);
      const marginH = cRec.marginLeft + cRec.marginRight;
      const width = Math.max(0, areaWidth - marginH);
      this.percentBase = { width: areaWidth, height: availableHeight };
      this.measure(
        placement.item,
        this.ask(
          cRec,
          alignX === CrossAxisAlignment.Stretch ? width : 0,
          alignX === CrossAxisAlignment.Stretch ? width : looseLimit(width),
          0,
          Infinity
        )
      );
      const height = cRec.measuredHeight + cRec.marginTop + cRec.marginBottom;
      return { start: placement.rowStart, end: placement.rowEnd, contribution: { min: height, max: height } };
    });
    const rows = sizeGridTracks({
      sizes: rowSizes,
      available: availableHeight,
      gap: rowGap,
      distribution: parseAlignContent(node.properties.get('alignContent')),
      items: rowItems
    });
    this.percentBase = savedBase;
    void content;
    return { columns, rows, placements: placed.placements };
  }

  /**
   * A grid's items, fragments expanded, with their placement requests.
   *
   * A subgrid child that does not say how many columns it spans spans
   * all of them: a table row shares the whole header, and requiring
   * every row to repeat the column count would be a number to keep in
   * step with the columns array.
   */
  private gridRequests(node: UiNode, explicitColumns: number): GridItemRequest<UiNode>[] {
    const requests: GridItemRequest<UiNode>[] = [];
    this.forEachLayoutChild(node, child => {
      const declaredSpan = this.numberProp(child, 'columnSpan');
      const span =
        declaredSpan === undefined && this.isSubgrid(child)
          ? Math.max(1, explicitColumns)
          : Math.max(1, Math.floor(declaredSpan ?? 1));
      requests.push({
        item: child,
        column: this.lineProp(child, 'column'),
        row: this.lineProp(child, 'row'),
        columnSpan: span,
        rowSpan: Math.max(1, Math.floor(this.numberProp(child, 'rowSpan') ?? 1))
      });
    });
    return requests;
  }

  /** A Grid that takes its column tracks from the grid it sits in. */
  private isSubgrid(node: UiNode): boolean {
    return node.type === UiNodeType.Grid && node.properties.get('subgrid') === 'columns';
  }

  /**
   * The tracks a subgrid was handed by its parent, as fixed lengths, or
   * undefined for an ordinary grid.
   *
   * A subgrid that is laid out with no parent tracks yet — measured on
   * its own, or sitting in something that is not a Grid — falls back to
   * its own `columns`, so it degrades to an ordinary grid rather than
   * collapsing to nothing.
   */
  private subgridColumns(node: UiNode): { tracks: UiTrackSize[]; gap: number } | undefined {
    if (!this.isSubgrid(node)) {
      return undefined;
    }
    const rec = this.record(node);
    if (rec.subgridColumns === undefined) {
      return undefined;
    }
    return { tracks: [...rec.subgridColumns], gap: rec.subgridColumnGap };
  }

  /**
   * Contributes a subgrid's cells to the parent's tracks, one entry per
   * cell in the parent's column space.
   *
   * The cells are measured here rather than through the subgrid,
   * because the subgrid cannot be measured until the tracks these
   * contributions decide exist. A subgrid's own horizontal padding and
   * margins are not distributed into the tracks (CSS subgrid does):
   * a row that wants inset content puts the padding on its cells.
   */
  private collectSubgridColumns(
    placement: GridPlacement<UiNode>,
    out: Array<{ start: number; end: number; contribution: GridContribution }>
  ): void {
    const span = placement.columnEnd - placement.columnStart;
    const inner = placeGridItems(this.gridRequests(placement.item, span), span, 0, 'row');
    for (const cell of inner.placements) {
      const cellRec = this.record(cell.item);
      this.resolveLayoutProps(cell.item, cellRec);
      cellRec.contentMatters = true;
      this.measure(cell.item, this.ask(cellRec, 0, Infinity, 0, Infinity));
      cellRec.relayoutBoundary = false;
      const marginH = cellRec.marginLeft + cellRec.marginRight;
      out.push({
        // A cell beyond the row's span is clamped into it: the parent
        // has no track there, and a row is not allowed to add one.
        start: placement.columnStart + Math.min(cell.columnStart, span - 1),
        end: placement.columnStart + Math.min(cell.columnEnd, span),
        contribution: {
          min: this.minContentContribution(cell.item, cellRec) + marginH,
          max: cellRec.measuredWidth + marginH
        }
      });
    }
  }

  /**
   * Writes the parent's resolved tracks onto a subgrid, and marks it
   * for re-measurement when they moved — its constraints can be
   * unchanged while the tracks inside them are not, and the measurement
   * cache compares only constraints.
   */
  private publishSubgridTracks(placement: GridPlacement<UiNode>, columns: GridTrackSizingResult, gap: number): void {
    const rec = this.record(placement.item);
    const tracks: number[] = [];
    for (let index = placement.columnStart; index < placement.columnEnd; index++) {
      tracks.push(columns.tracks[Math.min(index, columns.tracks.length - 1)]?.size ?? 0);
    }
    const previous = rec.subgridColumns;
    if (
      previous === undefined ||
      rec.subgridColumnGap !== gap ||
      previous.length !== tracks.length ||
      previous.some((size, index) => size !== tracks[index])
    ) {
      rec.subgridColumns = tracks;
      rec.subgridColumnGap = gap;
      rec.measureDirty = true;
      rec.placeDirty = true;
    }
  }

  private gridArea(
    grid: { columns: GridTrackSizingResult; rows: GridTrackSizingResult },
    placement: GridPlacement<UiNode>
  ): LayoutBox {
    const x = grid.columns.tracks[placement.columnStart].offset;
    const y = grid.rows.tracks[placement.rowStart].offset;
    const lastColumn = grid.columns.tracks[placement.columnEnd - 1];
    const lastRow = grid.rows.tracks[placement.rowEnd - 1];
    return { x, y, width: lastColumn.offset + lastColumn.size - x, height: lastRow.offset + lastRow.size - y };
  }

  private spanExtent(result: GridTrackSizingResult, start: number, end: number, gap: number): number {
    if (end <= start || result.tracks.length === 0) {
      return 0;
    }
    const first = result.tracks[Math.min(start, result.tracks.length - 1)];
    const last = result.tracks[Math.min(end - 1, result.tracks.length - 1)];
    void gap;
    return last.offset + last.size - first.offset;
  }

  private fillTracks(explicit: readonly UiTrackSize[], count: number, implicit: UiTrackSize): UiTrackSize[] {
    const sizes = [...explicit];
    while (sizes.length < count) {
      sizes.push(implicit);
    }
    return sizes;
  }

  private trackList(node: UiNode, property: string): readonly UiTrackSize[] {
    const value = node.properties.get(property);
    if (value === undefined || value === null) {
      return [];
    }
    if (!Array.isArray(value)) {
      throw new Error(
        `Property '${property}' must be an array of track sizes (numbers, percent(), auto, fr(), minmax()).`
      );
    }
    return value as UiTrackSize[];
  }

  private trackSize(node: UiNode, property: string): UiTrackSize {
    const value = node.properties.get(property);
    return value === undefined || value === null ? { unit: 'auto' } : (value as UiTrackSize);
  }

  /** A 1-based grid line, or undefined for auto placement. */
  private lineProp(node: UiNode, property: string): number | undefined {
    const value = this.numberProp(node, property);
    if (value === undefined) {
      return undefined;
    }
    if (!Number.isInteger(value) || value < 1) {
      throw new Error(`Property '${property}' must be a positive integer grid line, got ${String(value)}.`);
    }
    return value;
  }

  /** Constraints for a container's content box: the border box less padding. */
  private contentConstraints(rec: LayoutRecord, effective: Constraints): Constraints {
    const paddingH = rec.paddingLeft + rec.paddingRight;
    const paddingV = rec.paddingTop + rec.paddingBottom;
    if (paddingH === 0 && paddingV === 0) {
      return effective;
    }
    return new Constraints(
      Math.max(0, effective.minWidth - paddingH),
      Math.max(0, effective.maxWidth - paddingH),
      Math.max(0, effective.minHeight - paddingV),
      Math.max(0, effective.maxHeight - paddingV)
    );
  }

  /**
   * The arrangement a container's measurement kept, when placing it in
   * `content` would work out the same one again; null otherwise.
   * Cleared from the record either way, so it is used at most once:
   * placement shares auto margins out and stretches items in the lines
   * it is handed, and a second placement in the same pass (a relayout
   * root inside one already laid out) must start from fresh ones.
   *
   * What it is checked against is everything the work reads that is
   * not fixed for the length of a pass. The pass number stands for the
   * tree and every property in it, which a pass never changes, and so
   * for the children, their order and the container's own settings.
   * The content box is the constraints the children were measured
   * under and the base their percentages resolved against. The
   * container's `contentMatters` decided its items' flags, and a parent
   * can change it between the two (`clearBoundaries`). The children's
   * records need no check: only this container measures them, so they
   * are still as its last run left them, which is the run kept. (A
   * subgrid's cells are the exception, measured unbounded by the grid
   * around it as well, but `placeGrid` measures each item again before
   * it reads anything off its record.)
   */
  private takeArrangement(
    rec: LayoutRecord,
    kind: ArrangementMemo['kind'],
    content: Constraints
  ): ArrangementMemo | null {
    const kept = rec.arrangement;
    if (kept === null) {
      return null;
    }
    rec.arrangement = null;
    return kept.kind === kind &&
      kept.pass === this.layoutPass &&
      kept.contentMatters === rec.contentMatters &&
      constraintsEqual(kept.content, content)
      ? kept
      : null;
  }

  private measureFlex(node: UiNode, rec: LayoutRecord, content: Constraints, direction: FlexDirection): Size {
    const row = direction === FlexDirection.Row;
    const paddingMain = row ? rec.paddingLeft + rec.paddingRight : rec.paddingTop + rec.paddingBottom;
    const paddingCross = row ? rec.paddingTop + rec.paddingBottom : rec.paddingLeft + rec.paddingRight;
    const config = this.flexConfig(node, rec, direction);
    const mainMin = row ? content.minWidth : content.minHeight;
    const mainMax = row ? content.maxWidth : content.maxHeight;
    const mainBounded = isFinite(mainMax);
    const mainDefinite = mainBounded && mainMin === mainMax;
    const crossDefinite = row
      ? isFinite(content.maxHeight) && content.minHeight === content.maxHeight
      : isFinite(content.maxWidth) && content.minWidth === content.maxWidth;

    // Cleared first: whatever happens below, the last arrangement kept
    // must be this run's, the one the children were last measured by.
    rec.arrangement = null;
    const items = this.collectFlexItems(node, content, direction, config, crossDefinite && !config.wrap);
    if (items.length === 0) {
      rec.minContentWidth = rec.paddingLeft + rec.paddingRight;
      rec.minContentHeight = rec.paddingTop + rec.paddingBottom;
      return { width: paddingMain, height: paddingCross };
    }
    const lines = this.breakLines(items, config, mainBounded ? mainMax : Infinity);

    // Resolve the main axis now when the outcome is already known: the
    // container's main size is definite (explicit or tight), or a line
    // overflows and must shrink to the available space. Otherwise the
    // container shrink-wraps its items and nothing flexes here; a parent
    // that then assigns a larger box (the layout root filling its
    // viewport, a stretched cross axis) gets the same resolution and
    // second pass from placeFlex.
    //
    // "Overflows" is measured by what the line would shrink-wrap to,
    // not by its base sizes alone. A `flex: 1` item starts from zero
    // but the container wraps around its content (`lineMaxContentMain`),
    // and that can be wider than the space there is: a card's summary
    // in a 248px button asked for 428. Comparing only the bases let the
    // container come out at the content's width, past its own maximum,
    // with nothing flexed — so a parent that centres it (a button does)
    // pushed half the overflow off the start edge and the clip cut the
    // first words. Wrapping around content is CSS's fit-content, which
    // never exceeds the available space; past it, the line is resolved
    // there and the growing item takes what is left, as it would in a
    // definite container.
    let contentMain = 0;
    for (const line of lines) {
      const lineTotal = this.lineOuterMain(line, config.gapMain, 'hypothetical');
      const lineWanted = this.lineMaxContentMain(line, config.gapMain);
      if (mainBounded && (mainDefinite || lineTotal > mainMax || lineWanted > mainMax)) {
        line.free = this.resolveLine(line, mainMax - config.gapMain * (line.items.length - 1), config);
        this.measureFlexedItems(
          node,
          line.items,
          content,
          direction,
          crossDefinite && !config.wrap ? (row ? content.maxHeight : content.maxWidth) : undefined
        );
        contentMain = Math.max(contentMain, this.lineOuterMain(line, config.gapMain, 'final'));
      } else {
        for (const item of line.items) {
          item.finalMain = item.hypotheticalMain;
        }
        contentMain = Math.max(contentMain, lineWanted);
      }
    }
    if (mainDefinite) {
      contentMain = Math.max(mainMax, contentMain);
    }
    this.markFlexBoundaries(lines);

    let contentCross = 0;
    for (const line of lines) {
      line.cross = this.flexLineCross(line.items, row);
      contentCross += line.cross;
    }
    contentCross += config.gapLine * (lines.length - 1);

    // A box definite on both axes is what placement will lay the items
    // out in, if this measurement's size is the one the container gets:
    // its lines are then exactly what `placeFlex` would flex again,
    // and it takes them instead.
    if (mainDefinite && crossDefinite) {
      const arrangement: FlexArrangement = {
        kind: 'flex',
        pass: this.layoutPass,
        content,
        contentMatters: rec.contentMatters,
        lines
      };
      rec.arrangement = arrangement;
    }
    const wrapping = this.wrapsAround(rec, content, lines, config) ? lines : null;

    this.setFlexBaseline(rec, lines[0].items, row);
    rec.minContentWidth = this.flexMinContentWidth(rec, items, row, config);
    // A wrapping row's height is its lines' at the width it was given,
    // and it can't be shorter: its minimum is all of them, not the
    // tallest item, or a sibling that grows squeezes it to one line and
    // the rest spill out over whatever comes next.
    rec.minContentHeight =
      row && config.wrap ? paddingCross + contentCross : this.flexMinContentHeight(rec, items, row, config);
    this.wrapping = wrapping;
    return {
      width: row ? paddingMain + contentMain : paddingCross + contentCross,
      height: row ? paddingCross + contentCross : paddingMain + contentMain
    };
  }

  /**
   * Whether the lines just measured under a definite width and a loose
   * height are the ones placement would work out again in the box they
   * add up to: nothing grows into it, nothing is sized by its height.
   *
   * A container is asked how tall it is, and then asked again at that
   * height: 1,561 of the 3,606 measures of a page as it opened. Keeping
   * the first answer's lines for that box spares the second question and
   * the same one again in everything it stretches. `measure` adds what
   * depends on the size it settles on. Each condition here and there has
   * a small tree that goes wrong without it in
   * `LayoutEngine.wrapped.spec.ts`, beside the search that found them.
   */
  private wrapsAround(rec: LayoutRecord, content: Constraints, lines: FlexLine[], config: FlexConfig): boolean {
    if (config.isScroll || config.wrap) {
      return false;
    }
    const items = lines[0]!.items;
    const definite = content.minWidth === content.maxWidth;
    let free = true;
    for (const item of items) {
      const child = item.rec;
      if (!child.steady || child.percentHeight || child.aspectRatio !== undefined) {
        return false;
      }
      // Wrapped around its items, a container gives them the sizes they
      // start from without measuring them there, and has no width to share
      // out or to take a share of. Asked again it does all of it, and a
      // text may take more lines, or fewer.
      if (
        item.finalMain !== (config.row ? child.measuredWidth : child.measuredHeight) ||
        (!definite && (child.percentWidth || (config.row && item.grow > 0)))
      ) {
        return false;
      }
      free &&=
        // A column with a height shares it out from where its items start, not from what they hold.
        (config.row || item.grow === 0) &&
        (item.align !== CrossAxisAlignment.Baseline || child.textBaseline) &&
        // Measured stretched in a definite box, for all that its margins keep it from stretching.
        (item.align !== CrossAxisAlignment.Stretch || (!item.marginCrossStartAuto && !item.marginCrossEndAuto));
    }
    rec.steady = true;
    rec.textBaseline = items[0]!.rec.textBaseline;
    // Its baseline is its first item's: a line of text, which stays, or
    // a bottom edge, which stretching moves.
    return free && rec.textBaseline;
  }

  /**
   * The properties that shape a flex container, read once per pass.
   */
  private flexConfig(node: UiNode, rec: LayoutRecord, direction: FlexDirection): FlexConfig {
    const row = direction === FlexDirection.Row;
    const gap = this.spaceProp(node, 'gap') ?? 0;
    const rowGap = this.spaceProp(node, 'rowGap') ?? gap;
    const columnGap = this.spaceProp(node, 'columnGap') ?? gap;
    const wrapValue = node.properties.get('flexWrap');
    const wrap = wrapValue === 'wrap' || wrapValue === 'wrap-reverse';
    const rawDirection = node.properties.get('direction');
    const reversedDirection = typeof rawDirection === 'string' && rawDirection.endsWith('-reverse');
    // Under rtl the horizontal axis runs the other way, whichever axis
    // of the container that is. For a Row it is the main axis, so
    // alignment, ordering and auto margins all mirror with it; for a
    // Column it is the cross axis, so `x` and `selfX` swap start for
    // end and nothing about the order changes.
    const rtl = resolveString(node, 'textDirection') === 'rtl';
    return {
      row,
      isScroll: node.type === UiNodeType.ScrollView,
      gapMain: row ? columnGap : rowGap,
      gapLine: row ? rowGap : columnGap,
      wrap,
      // A wrapping Column stacks its lines along the horizontal axis,
      // so rtl mirrors them for the same reason `wrap-reverse` does,
      // and the two cancel when both apply.
      wrapReverse: (wrapValue === 'wrap-reverse') !== (!row && rtl),
      mainReversed: reversedDirection !== (row && rtl),
      crossReversed: !row && rtl,
      mainAlign: parseMainAxisAlignment(node.properties.get(row ? 'x' : 'y')),
      crossAlign: parseCrossAxisAlignment(node.properties.get(row ? 'y' : 'x')) ?? CrossAxisAlignment.Stretch,
      alignContent: parseAlignContent(node.properties.get('alignContent')),
      paddingMainStart: row ? rec.paddingLeft : rec.paddingTop,
      paddingCrossStart: row ? rec.paddingTop : rec.paddingLeft
    };
  }

  /**
   * Measures each child at its flex base size and builds the items
   * the resolution steps work on.
   *
   * `crossTightForStretch` is true for a single-line container whose
   * cross size is definite: CSS gives stretched items that size before
   * measuring (9.2.3), so text wraps at the width it will really have.
   */
  private collectFlexItems(
    node: UiNode,
    content: Constraints,
    direction: FlexDirection,
    config: FlexConfig,
    crossTightForStretch: boolean
  ): FlexItem[] {
    const row = direction === FlexDirection.Row;
    const rec = this.record(node);
    const items: FlexItem[] = [];
    const { mainBase, crossBase } = this.itemPercentBase(node, rec, content, row);
    // Not `mainBase`, which a page scroll's content box takes from its view: that box grows to fit its items.
    const definiteMain = this.definiteAxis(content, row ? 'width' : 'height');
    const savedBase = this.percentBase;
    const scrollContentMatters = config.isScroll && this.scrollContentMatters(node, rec, savedBase);
    // Whether this container's size on each axis is given to it, or is its
    // content's: asked then with nothing definite, whatever its box later is.
    const asked = rec.lastConstraints;
    const ownWidth =
      asked.minWidth === asked.maxWidth || this.lengthProp(node, 'width', rec.lastBaseWidth) !== undefined;
    const ownHeight =
      asked.minHeight === asked.maxHeight || this.lengthProp(node, 'height', rec.lastBaseHeight) !== undefined;
    let itemCount = 0;
    this.forEachLayoutChild(node, () => void itemCount++);
    this.percentBase = row ? { width: mainBase, height: crossBase } : { width: crossBase, height: mainBase };
    this.forEachLayoutChild(node, child => {
      const cRec = this.record(child);
      // Margins and min/max are needed before the child is measured,
      // to size its constraints; measure() resolves them again, cheaply.
      this.resolveLayoutProps(child, cRec);
      let align = parseCrossAxisAlignment(child.properties.get(row ? 'selfY' : 'selfX')) ?? config.crossAlign;
      if (!row && align === CrossAxisAlignment.Baseline) {
        align = CrossAxisAlignment.Start;
      }
      // Stretch only sizes an item whose cross size is auto; an explicit
      // one is left alone and start-aligned, as in CSS.
      const explicitCross = this.lengthProp(child, row ? 'height' : 'width', crossBase) !== undefined;
      if (align === CrossAxisAlignment.Stretch && explicitCross) {
        align = CrossAxisAlignment.Start;
      }
      // Last, so the two fallbacks above land on the logical start and
      // are mirrored with it. Margins are not touched: they resolved to
      // physical sides already, and `crossPlacement` reads them as such.
      if (config.crossReversed) {
        align = mirrorAlignment(align);
      }
      // What this container reads from the item beyond its size: its
      // baseline when aligning by baseline, its content when that is
      // where its flex base comes from, and whatever this container
      // passes on to its own parent. The base is read once, while a
      // percentage inside may have nothing to resolve against, so a
      // node below that later resolves one is not a boundary: content
      // arriving under it changes how this line is shared out.
      // A scroller's items are the scroller's content, which is read
      // only through the scroller's own size; see `measureScroll`.
      // Unless the base can't change the outcome: the line's only item,
      // in a definite main size, growing to fill it and shrinking to fit
      // it, with a minimum of its own, is that size whatever its base.
      // That's an application's main region, and without this every row
      // a list below it mounts is laid out from the root.
      const fills =
        itemCount === 1 &&
        definiteMain !== undefined &&
        cRec.flexGrow >= 1 &&
        cRec.flexShrink > 0 &&
        !(row ? cRec.minWidthAuto : cRec.minHeightAuto) &&
        !(row ? cRec.marginLeftAuto || cRec.marginRightAuto : cRec.marginTopAuto || cRec.marginBottomAuto);
      const contentBase =
        !fills &&
        this.flexBasis(child, cRec, mainBase) === undefined &&
        this.lengthProp(child, row ? 'width' : 'height', mainBase) === undefined;
      // A container sized by its content asked this item its size with
      // nothing to take a share of or stretch to. The item's box is
      // definite by now, but what arrives inside it still changes that
      // first answer, and the container's size with it.
      const stretched = align === CrossAxisAlignment.Stretch;
      const readOpen =
        (!ownWidth && (cRec.percentWidth || (!row && stretched))) ||
        (!ownHeight && (cRec.percentHeight || (row && stretched)));
      cRec.contentMatters =
        readOpen ||
        (config.isScroll
          ? scrollContentMatters
          : rec.contentMatters || align === CrossAxisAlignment.Baseline || contentBase);
      this.measure(child, this.flexChildConstraints(cRec, content, direction, align, undefined, crossTightForStretch));
      const measuredMain = row ? cRec.measuredWidth : cRec.measuredHeight;
      const explicitMain = this.lengthProp(child, row ? 'width' : 'height', mainBase);
      const maxMain = row ? cRec.maxWidth : cRec.maxHeight;
      // Automatic minimum size (CSS `min-width: auto`): the smaller of
      // the specified main size and the content's min-content size, so
      // a text item never shrinks below its longest word and a column
      // never crushes an item below its content. Explicit minimums win;
      // scroll containers have none.
      let minMain: number;
      let minReadsContent = false;
      if (row ? cRec.minWidthAuto : cRec.minHeightAuto) {
        // Scroll containers and text that clips (ellipsis, maxLines) do
        // not have visible overflow, so CSS gives them no automatic
        // minimum; everything else keeps its min-content size.
        // An editable is a field, not a label: it shrinks to what the
        // row gives it and its text scrolls or wraps inside. A box whose
        // `overflow` is hidden, scroll or auto clips what it holds, so it
        // takes the room its line gives it and cuts its content there,
        // as a flex item with `overflow: hidden` does in CSS.
        const overflow = child.properties.get('overflow');
        const clips =
          child.type === UiNodeType.ScrollView ||
          child.type === UiNodeType.EditableText ||
          overflow === 'hidden' ||
          overflow === 'scroll' ||
          overflow === 'auto' ||
          child.properties.get('textOverflow') === 'ellipsis' ||
          child.properties.get('textOverflow') === 'clip' ||
          this.numberProp(child, 'maxLines') !== undefined;
        const contentSuggestion = clips ? 0 : row ? cRec.minContentWidth : cRec.minContentHeight;
        minMain = Math.min(contentSuggestion, explicitMain ?? Infinity, maxMain);
        minReadsContent = !clips;
      } else {
        minMain = row ? cRec.minWidth : cRec.minHeight;
      }
      const basis = this.flexBasis(child, cRec, mainBase);
      const baseMain = basis ?? measuredMain;
      // The main size is content-free when it comes from a length, or an
      // explicit basis whose automatic minimum is not the content (a
      // length beside the basis only caps that minimum); the cross size
      // when it is a length or tight for stretching.
      const sizeFree =
        (basis === undefined ? explicitMain !== undefined : !minReadsContent) &&
        (explicitCross || (align === CrossAxisAlignment.Stretch && crossTightForStretch)) &&
        cRec.aspectRatio === undefined &&
        !cRec.displaced;
      // Along a mirrored main axis (rtl, *-reverse) the physical start
      // margin is the logical end margin; positions are mirrored back
      // at placement, so the swap lands each margin on its own side.
      const physicalStart = row ? cRec.marginLeft : cRec.marginTop;
      const physicalEnd = row ? cRec.marginRight : cRec.marginBottom;
      const physicalStartAuto = row ? cRec.marginLeftAuto : cRec.marginTopAuto;
      const physicalEndAuto = row ? cRec.marginRightAuto : cRec.marginBottomAuto;
      // Kept on the record so explain() can say how the item flexed.
      cRec.flexMain = row ? 1 : 2;
      cRec.flexBase = baseMain;
      cRec.flexMin = minMain;
      cRec.flexMax = maxMain;
      cRec.flexMinAuto = row ? cRec.minWidthAuto : cRec.minHeightAuto;
      items.push({
        child,
        rec: cRec,
        baseMain,
        maxContentMain: measuredMain,
        hypotheticalMain: this.clamp(baseMain, minMain, maxMain),
        finalMain: baseMain,
        cross: row ? cRec.measuredHeight : cRec.measuredWidth,
        marginMainStart: config.mainReversed ? physicalEnd : physicalStart,
        marginMainEnd: config.mainReversed ? physicalStart : physicalEnd,
        marginCrossStart: row ? cRec.marginTop : cRec.marginLeft,
        marginCrossEnd: row ? cRec.marginBottom : cRec.marginRight,
        marginMainStartAuto: config.mainReversed ? physicalEndAuto : physicalStartAuto,
        marginMainEndAuto: config.mainReversed ? physicalStartAuto : physicalEndAuto,
        marginCrossStartAuto: row ? cRec.marginTopAuto : cRec.marginLeftAuto,
        marginCrossEndAuto: row ? cRec.marginBottomAuto : cRec.marginRightAuto,
        minMain,
        maxMain,
        grow: cRec.flexGrow,
        shrink: cRec.flexShrink,
        sizeFree,
        align,
        frozen: false,
        violation: 0
      });
    });
    this.percentBase = savedBase;
    return items;
  }

  /**
   * Decides, once a line's main sizes are final, which items are
   * relayout boundaries. An item that was shrunk below its hypothetical
   * size had its automatic minimum — its content — consulted, so its
   * content matters from now on; every boundary below it is cleared,
   * because those were decided while it did not.
   */
  private markFlexBoundaries(lines: FlexLine[]): void {
    for (const line of lines) {
      for (const item of line.items) {
        const shrunk = item.finalMain < item.hypotheticalMain - 1e-6;
        if (shrunk && !item.rec.contentMatters) {
          item.rec.contentMatters = true;
          this.clearBoundaries(item.child);
        }
        item.rec.relayoutBoundary = item.sizeFree && !shrunk && !item.rec.contentMatters;
      }
    }
  }

  /** `flexBasis`, resolved: a number, a percent of the main size, or undefined for content. */
  private flexBasis(child: UiNode, cRec: LayoutRecord, mainBase: number | undefined): number | undefined {
    const basis = this.lengthProp(child, 'flexBasis', mainBase);
    if (basis !== undefined) {
      return basis;
    }
    return cRec.flexBasisZero ? 0 : undefined;
  }

  /**
   * Constraints for measuring a flex child.
   *
   * The main axis is unbounded so the child reports its max-content
   * size — the CSS flex base for `flex-basis: auto` — unless a final
   * main size is supplied, which makes the axis tight. The cross axis
   * is bounded by the container's content box and, for a stretched
   * child of a single-line container whose cross size is definite,
   * tight.
   *
   * A zero minimum on both axes keeps a tight parent from forcing a
   * child to fill it; explicit sizes and flexing decide the box.
   */
  private flexChildConstraints(
    cRec: LayoutRecord,
    content: Constraints,
    direction: FlexDirection,
    align: CrossAxisAlignment,
    mainTight: number | undefined,
    crossTightForStretch: boolean
  ): Constraints {
    const row = direction === FlexDirection.Row;
    const marginCross = row ? cRec.marginTop + cRec.marginBottom : cRec.marginLeft + cRec.marginRight;
    const crossMaxRaw = row ? content.maxHeight : content.maxWidth;
    const crossMax = Math.max(0, crossMaxRaw - marginCross);
    const crossTight = align === CrossAxisAlignment.Stretch && crossTightForStretch;
    const mainMin = mainTight ?? 0;
    const mainMax = mainTight ?? Infinity;
    return row
      ? this.ask(cRec, mainMin, mainMax, crossTight ? crossMax : 0, crossTight ? crossMax : looseLimit(crossMax))
      : this.ask(cRec, crossTight ? crossMax : 0, crossTight ? crossMax : looseLimit(crossMax), mainMin, mainMax);
  }

  /** What a stretched item is asked: its final main size, and its line's cross size less its margins. */
  private stretchedQuestion(item: FlexItem, row: boolean, lineCross: number): Constraints {
    const main = item.finalMain;
    const cross = Math.max(0, lineCross - item.marginCrossStart - item.marginCrossEnd);
    return row ? this.ask(item.rec, main, main, cross, cross) : this.ask(item.rec, cross, cross, main, main);
  }

  /**
   * Splits items into lines. Without wrapping, or with unbounded main
   * space, everything is one line; otherwise items go on a line while
   * their hypothetical outer sizes and the gaps between them fit, and
   * an item that fits nowhere starts a line of its own.
   */
  private breakLines(items: FlexItem[], config: FlexConfig, availableMain: number): FlexLine[] {
    if (!config.wrap || !isFinite(availableMain)) {
      return [{ items, cross: 0, crossStart: 0 }];
    }
    const lines: FlexLine[] = [];
    let current: FlexItem[] = [];
    let used = 0;
    for (const item of items) {
      const outer = item.hypotheticalMain + item.marginMainStart + item.marginMainEnd;
      const candidate = current.length === 0 ? outer : used + config.gapMain + outer;
      if (current.length > 0 && candidate > availableMain + FREE_SPACE_TOLERANCE) {
        lines.push({ items: current, cross: 0, crossStart: 0 });
        current = [item];
        used = outer;
      } else {
        current.push(item);
        used = candidate;
      }
    }
    if (current.length > 0) {
      lines.push({ items: current, cross: 0, crossStart: 0 });
    }
    return lines;
  }

  /**
   * A line's main size when the container shrink-wraps it.
   *
   * The sum of the hypothetical sizes would be the answer if an item
   * never grew — but `flex: 1` is `flex-basis: 0`, and an item that
   * starts flexing from zero asks for nothing while its content still
   * wants the width of its text. A container wrapped around that sum
   * comes out too narrow; the item's text then wraps inside a box that
   * was measured as though it had not, and the container is left
   * shorter than the children it draws — a menu whose last rows fall
   * out of its own panel.
   *
   * So an item that can grow contributes whichever is larger, the size
   * its basis gives it or the size its content asks for. Chrome ignores
   * the basis entirely here and browsers disagree with each other about
   * it; the larger of the two is the reading that keeps `flex-basis`
   * counting for something, which is what `basis/sizes-container`
   * already records this engine as doing.
   */
  private lineMaxContentMain(line: FlexLine, gap: number): number {
    let total = gap * (line.items.length - 1);
    for (const item of line.items) {
      const wanted = item.grow > 0 ? this.clamp(item.maxContentMain, item.minMain, item.maxMain) : 0;
      total += Math.max(item.hypotheticalMain, wanted) + item.marginMainStart + item.marginMainEnd;
    }
    return total;
  }

  private lineOuterMain(line: FlexLine, gap: number, size: 'hypothetical' | 'final'): number {
    let total = gap * (line.items.length - 1);
    for (const item of line.items) {
      total += (size === 'final' ? item.finalMain : item.hypotheticalMain) + item.marginMainStart + item.marginMainEnd;
    }
    return total;
  }

  /**
   * Resolves the flexible lengths of one line (CSS Flexbox §9.7).
   *
   * Items with a zero factor, or already clamped against the direction
   * of flexing, are frozen at their hypothetical size. The remaining
   * free space is then distributed by factor over the unfrozen items,
   * each is clamped to its min/max, and any item whose clamp fought the
   * distribution is frozen at the clamp — repeatedly, so space an item
   * could not take is redistributed to the ones that can, instead of
   * being left over.
   *
   * Returns the free space left for alignment. Scroll containers never
   * flex: content overflows a viewport rather than compressing into it.
   */
  private resolveLine(line: FlexLine, availableMain: number, config: FlexConfig): number {
    const items = line.items;
    if (config.isScroll) {
      for (const item of items) {
        item.finalMain = item.hypotheticalMain;
        item.frozen = true;
      }
      return 0;
    }
    let margins = 0;
    let hypothetical = 0;
    for (const item of items) {
      margins += item.marginMainStart + item.marginMainEnd;
      hypothetical += item.hypotheticalMain;
    }
    const initialFree = availableMain - margins - hypothetical;
    const growing = initialFree > 0;
    // A line that already fits, to within float noise, does not flex.
    // A container that shrink-wraps its items sums their sizes in one
    // order and this sums them in another, so "exactly enough room"
    // arrives as -3e-14, and shrinking by it moved a `width: 28` item
    // to 27.99999999999997. A browser lays out in 1/64 px and never
    // sees the dust; here it is rounded away before it can be shared.
    const fits = Math.abs(initialFree) < FREE_SPACE_TOLERANCE;

    for (const item of items) {
      const factor = growing ? item.grow : item.shrink;
      item.frozen =
        fits ||
        factor === 0 ||
        (growing && item.baseMain > item.hypotheticalMain) ||
        (!growing && item.baseMain < item.hypotheticalMain);
      item.finalMain = item.frozen ? item.hypotheticalMain : item.baseMain;
    }

    for (let guard = 0; guard <= items.length; guard++) {
      let frozenTotal = 0;
      let unfrozenBase = 0;
      let factorSum = 0;
      let scaledSum = 0;
      let unfrozen = 0;
      for (const item of items) {
        if (item.frozen) {
          frozenTotal += item.finalMain;
        } else {
          unfrozen++;
          unfrozenBase += item.baseMain;
          factorSum += growing ? item.grow : item.shrink;
          scaledSum += item.shrink * item.baseMain;
        }
      }
      if (unfrozen === 0) {
        break;
      }
      let free = availableMain - margins - frozenTotal - unfrozenBase;
      // A line whose factors sum below one only takes that fraction of
      // the free space, as the spec asks.
      if (factorSum < 1) {
        free *= factorSum;
      }

      let totalViolation = 0;
      for (const item of items) {
        if (item.frozen) {
          continue;
        }
        let target = item.baseMain;
        if (growing && factorSum > 0) {
          target = item.baseMain + (free * item.grow) / factorSum;
        } else if (!growing && scaledSum > 0) {
          target = item.baseMain - (Math.abs(free) * item.shrink * item.baseMain) / scaledSum;
        }
        const clamped = this.clamp(Math.max(0, target), item.minMain, item.maxMain);
        item.finalMain = clamped;
        item.violation = clamped - target;
        totalViolation += item.violation;
      }

      for (const item of items) {
        if (item.frozen) {
          continue;
        }
        if (
          totalViolation === 0 ||
          (totalViolation > 0 && item.violation > 0) ||
          (totalViolation < 0 && item.violation < 0)
        ) {
          item.frozen = true;
        }
      }
    }

    let used = margins;
    for (const item of items) {
      used += item.finalMain;
    }
    // Signed: items that cannot shrink to the line leave less than none,
    // which centered and end-aligned lines overflow by (see `placeFlex`).
    return availableMain - used;
  }

  /**
   * Second measurement pass: any item whose main size changed is
   * measured again at that size so its cross size reflects it, and a
   * stretched item learns its definite cross size. Items that did not
   * flex early-stop inside measure().
   */
  private measureFlexedItems(
    node: UiNode,
    items: FlexItem[],
    content: Constraints,
    direction: FlexDirection,
    crossAvailable: number | undefined
  ): void {
    const row = direction === FlexDirection.Row;
    // The items' own percentages resolve against this container's
    // content box, as they did when the items were collected. Without
    // this the second measure of a grown item saw the base left over
    // from measuring the container itself, its parent's box, and a
    // `width: percent(100)` item in a column came out the width of the
    // grandparent.
    const { mainBase, crossBase } = this.itemPercentBase(node, null, content, row);
    const savedBase = this.percentBase;
    this.percentBase = row ? { width: mainBase, height: crossBase } : { width: crossBase, height: mainBase };
    for (const item of items) {
      const measuredMain = row ? item.rec.measuredWidth : item.rec.measuredHeight;
      // A stretched item of a single-line container whose cross size is
      // known is measured at that size here, so the stretch pass finds
      // it measured already: two constraint sets per item, not three.
      const stretched =
        item.align === CrossAxisAlignment.Stretch &&
        crossAvailable !== undefined &&
        !item.marginCrossStartAuto &&
        !item.marginCrossEndAuto;
      if (item.finalMain === measuredMain && !stretched) {
        continue;
      }
      this.measure(
        item.child,
        stretched
          ? this.stretchedQuestion(item, row, crossAvailable)
          : this.flexChildConstraints(item.rec, content, direction, item.align, item.finalMain, false)
      );
      item.cross = row ? item.rec.measuredHeight : item.rec.measuredWidth;
    }
    this.percentBase = savedBase;
  }

  /**
   * Cross size of one flex line: the tallest margin box, or for a
   * baseline-aligned row the span from the highest item top to the
   * lowest item bottom once baselines coincide.
   */
  private flexLineCross(items: FlexItem[], row: boolean): number {
    let crossMax = 0;
    let above = 0;
    let below = 0;
    for (const item of items) {
      const outer = item.cross + item.marginCrossStart + item.marginCrossEnd;
      if (row && item.align === CrossAxisAlignment.Baseline) {
        const baseline = item.marginCrossStart + this.itemBaseline(item);
        above = Math.max(above, baseline);
        below = Math.max(below, outer - baseline);
      } else {
        crossMax = Math.max(crossMax, outer);
      }
    }
    return Math.max(crossMax, above + below);
  }

  /**
   * An item's first baseline measured from its border-box top. A node
   * without one synthesises it from its bottom edge, as CSS does.
   */
  private itemBaseline(item: FlexItem): number {
    return item.rec.hasBaseline ? item.rec.baseline : item.cross;
  }

  /**
   * The container's own first baseline, from its first line: the shared
   * baseline of a baseline-aligned row, otherwise the first item's,
   * positioned as if aligned to the start edge.
   *
   * The start-edge assumption is what CSS does for the first item of a
   * column; for a row whose cross alignment is center or end it is an
   * approximation, accepted until nested baseline alignment needs it.
   */
  private setFlexBaseline(rec: LayoutRecord, items: FlexItem[], row: boolean): void {
    if (items.length === 0) {
      return;
    }
    if (row) {
      let above = 0;
      let any = false;
      for (const item of items) {
        if (item.align === CrossAxisAlignment.Baseline) {
          above = Math.max(above, item.marginCrossStart + this.itemBaseline(item));
          any = true;
        }
      }
      if (any) {
        rec.hasBaseline = true;
        rec.baseline = rec.paddingTop + above;
        return;
      }
    }
    const first = items[0];
    const marginTop = row ? first.marginCrossStart : first.marginMainStart;
    rec.hasBaseline = true;
    rec.baseline = rec.paddingTop + marginTop + this.itemBaseline(first);
  }

  /**
   * A flex container's min-content width: the widest item contribution
   * when items can wrap or run vertically, their sum when they must sit
   * in one row.
   */
  private flexMinContentWidth(rec: LayoutRecord, items: FlexItem[], row: boolean, config: FlexConfig): number {
    let total = 0;
    for (const item of items) {
      const contribution =
        this.minContentContribution(item.child, item.rec) + item.rec.marginLeft + item.rec.marginRight;
      total = row && !config.wrap ? total + contribution : Math.max(total, contribution);
    }
    if (row && !config.wrap) {
      total += config.gapMain * (items.length - 1);
    }
    return total + rec.paddingLeft + rec.paddingRight;
  }

  /** `flexMinContentWidth` for the other axis: a column sums its items, a row takes the tallest. */
  private flexMinContentHeight(rec: LayoutRecord, items: FlexItem[], row: boolean, config: FlexConfig): number {
    let total = 0;
    for (const item of items) {
      const contribution =
        this.minContentHeightContribution(item.child, item.rec) + item.rec.marginTop + item.rec.marginBottom;
      total = !row && !config.wrap ? total + contribution : Math.max(total, contribution);
    }
    if (!row && !config.wrap) {
      total += config.gapMain * (items.length - 1);
    }
    return total + rec.paddingTop + rec.paddingBottom;
  }

  /**
   * What a child contributes to its parent's min-content width: its
   * explicit width when it has one, else its own min-content width,
   * clamped to its min/max.
   *
   * A scroll container contributes nothing it does not ask for: its
   * content scrolls rather than widening it. An editable is the same
   * kind of box — a field whose text scrolls or wraps inside it, not a
   * label that must be shown whole — so it passes nothing up either.
   * Without that, an unwrapped field's whole line would become its
   * parent's minimum, and a row would push its siblings narrower with
   * every character typed.
   *
   * A minimum the box declares is different: the box will be at least
   * that size whatever it is given, so a parent that did not count it
   * would allocate less and lay the next sibling over the difference.
   */
  private minContentContribution(child: UiNode, cRec: LayoutRecord): number {
    if (child.type === UiNodeType.ScrollView || child.type === UiNodeType.EditableText) {
      return this.lengthProp(child, 'width', undefined) ?? cRec.minWidth;
    }
    const explicit = this.lengthProp(child, 'width', undefined);
    return this.clamp(explicit ?? cRec.minContentWidth, cRec.minWidth, cRec.maxWidth);
  }

  /**
   * A child's min-content height, as its parent's automatic minimum
   * counts it: the counterpart of `minContentContribution`, with the
   * same exception for a scroll container, whose content is its own
   * business and pushes on nothing outside it, and the same rule for
   * a declared minimum, which the parent must make room for.
   */
  private minContentHeightContribution(child: UiNode, cRec: LayoutRecord): number {
    if (child.type === UiNodeType.ScrollView || child.type === UiNodeType.EditableText) {
      return this.lengthProp(child, 'height', undefined) ?? cRec.minHeight;
    }
    const explicit = this.lengthProp(child, 'height', undefined);
    return this.clamp(explicit ?? cRec.minContentHeight, cRec.minHeight, cRec.maxHeight);
  }

  private measureStack(node: UiNode, rec: LayoutRecord, content: Constraints): Size {
    let maxWidth = 0;
    let maxHeight = 0;
    let minContent = 0;
    let minContentHeight = 0;
    let first = true;
    const savedBase = this.percentBase;
    const definiteWidth = this.definiteAxis(content, 'width');
    const definiteHeight = this.definiteAxis(content, 'height');
    this.percentBase = { width: definiteWidth, height: definiteHeight };
    const stackX = parseCrossAxisAlignment(node.properties.get('x')) ?? stackDefault(node);
    const stackY = parseCrossAxisAlignment(node.properties.get('y')) ?? stackDefault(node);
    let steady = true;
    this.forEachLayoutChild(node, child => {
      const cRec = this.record(child);
      this.resolveLayoutProps(child, cRec);
      // A stretched child of a definite stack is measured at the size
      // it will be placed in, as a stretched flex item is; the loose
      // measurement would only be repeated tight at placement.
      const explicitWidth = this.lengthProp(child, 'width', definiteWidth) !== undefined;
      const explicitHeight = this.lengthProp(child, 'height', definiteHeight) !== undefined;
      const stretchX =
        definiteWidth !== undefined &&
        this.stackAlignment(child, 'selfX', 'width', stackX) === CrossAxisAlignment.Stretch;
      const stretchY =
        definiteHeight !== undefined &&
        this.stackAlignment(child, 'selfY', 'height', stackY) === CrossAxisAlignment.Stretch;
      // The stack passes its first child's baseline and every child's
      // min-content on to its own parent.
      cRec.contentMatters = rec.contentMatters;
      this.measure(child, this.stackQuestion(cRec, content, stretchX, stretchY));
      cRec.relayoutBoundary =
        (explicitWidth || stretchX) &&
        (explicitHeight || stretchY) &&
        cRec.aspectRatio === undefined &&
        !cRec.displaced &&
        !cRec.contentMatters;
      // The ratio is a precaution: no tree has been found that needs it here.
      steady &&=
        cRec.steady &&
        !cRec.percentHeight &&
        !(cRec.percentWidth && definiteWidth === undefined) &&
        cRec.aspectRatio === undefined;
      maxWidth = Math.max(maxWidth, cRec.outerWidth);
      maxHeight = Math.max(maxHeight, cRec.outerHeight);
      minContent = Math.max(minContent, this.minContentContribution(child, cRec) + cRec.marginLeft + cRec.marginRight);
      minContentHeight = Math.max(
        minContentHeight,
        this.minContentHeightContribution(child, cRec) + cRec.marginTop + cRec.marginBottom
      );
      if (first) {
        first = false;
        rec.textBaseline = cRec.textBaseline;
        rec.hasBaseline = true;
        rec.baseline = rec.paddingTop + cRec.marginTop + (cRec.hasBaseline ? cRec.baseline : cRec.measuredHeight);
      }
    });
    this.percentBase = savedBase;
    rec.steady = steady;
    rec.minContentWidth = rec.paddingLeft + rec.paddingRight + minContent;
    rec.minContentHeight = rec.paddingTop + rec.paddingBottom + minContentHeight;
    return {
      width: rec.paddingLeft + rec.paddingRight + maxWidth,
      height: rec.paddingTop + rec.paddingBottom + maxHeight
    };
  }

  /** What a stack asks a child while measuring: tight on a stretched axis, up to its content box otherwise. */
  private stackQuestion(cRec: LayoutRecord, content: Constraints, stretchX: boolean, stretchY: boolean): Constraints {
    const availableWidth = Math.max(0, content.maxWidth - cRec.marginLeft - cRec.marginRight);
    const availableHeight = Math.max(0, content.maxHeight - cRec.marginTop - cRec.marginBottom);
    return this.ask(
      cRec,
      stretchX ? availableWidth : 0,
      stretchX ? availableWidth : looseLimit(content.maxWidth),
      stretchY ? availableHeight : 0,
      stretchY ? availableHeight : looseLimit(content.maxHeight)
    );
  }

  /**
   * Whether a scroller's content is read from outside it. Scrolled
   * content pushes on nothing past a scroller whose size is its own,
   * but one without is its content's size under a loose bound, so
   * whatever reads its size reads the content's.
   */
  private scrollContentMatters(
    node: UiNode,
    rec: LayoutRecord,
    base: { width: number | undefined; height: number | undefined }
  ): boolean {
    return (
      rec.contentMatters &&
      (this.lengthProp(node, 'width', base.width) === undefined ||
        this.lengthProp(node, 'height', base.height) === undefined)
    );
  }

  private measureScroll(node: UiNode, rec: LayoutRecord, content: Constraints): Size {
    const direction = this.scrollDirection(node);
    const vertical = direction === FlexDirection.Column;
    const gap = this.spaceProp(node, 'gap') ?? 0;
    const paddingMain = vertical ? rec.paddingTop + rec.paddingBottom : rec.paddingLeft + rec.paddingRight;
    const paddingCross = vertical ? rec.paddingLeft + rec.paddingRight : rec.paddingTop + rec.paddingBottom;
    let mainTotal = 0;
    let crossMax = 0;
    let childCount = 0;
    const savedBase = this.percentBase;
    const definiteWidth = this.definiteAxis(content, 'width');
    const definiteHeight = this.definiteAxis(content, 'height');
    this.percentBase = { width: definiteWidth, height: definiteHeight };
    const crossDefinite = vertical ? definiteWidth : definiteHeight;
    const crossAlign = parseCrossAxisAlignment(node.properties.get(vertical ? 'x' : 'y')) ?? CrossAxisAlignment.Stretch;
    const contentMatters = this.scrollContentMatters(node, rec, savedBase);
    this.forEachLayoutChild(node, child => {
      const cRec = this.record(child);
      this.resolveLayoutProps(child, cRec);
      const explicitMain = this.lengthProp(
        child,
        vertical ? 'height' : 'width',
        vertical ? definiteHeight : definiteWidth
      );
      const explicitCross = this.lengthProp(child, vertical ? 'width' : 'height', crossDefinite) !== undefined;
      const align = parseCrossAxisAlignment(child.properties.get(vertical ? 'selfX' : 'selfY')) ?? crossAlign;
      // A stretched child of a definite scroller is measured at the
      // cross size placement gives it; placeFlex then finds it measured.
      const crossTight = crossDefinite !== undefined && align === CrossAxisAlignment.Stretch && !explicitCross;
      const childMarginCross = vertical ? cRec.marginLeft + cRec.marginRight : cRec.marginTop + cRec.marginBottom;
      const crossLimit = Math.max(0, (vertical ? content.maxWidth : content.maxHeight) - childMarginCross);
      const crossMost = crossTight ? crossLimit : looseLimit(crossLimit);
      const childBase = vertical
        ? this.ask(cRec, crossTight ? crossLimit : 0, crossMost, 0, Infinity)
        : this.ask(cRec, 0, Infinity, crossTight ? crossLimit : 0, crossMost);
      cRec.contentMatters = contentMatters;
      this.measure(child, childBase);
      cRec.relayoutBoundary =
        explicitMain !== undefined &&
        (explicitCross || crossTight) &&
        cRec.aspectRatio === undefined &&
        !cRec.displaced;
      const measuredMain = vertical ? cRec.measuredHeight : cRec.measuredWidth;
      const measuredCross = vertical ? cRec.measuredWidth : cRec.measuredHeight;
      const marginMain = vertical ? cRec.marginTop + cRec.marginBottom : cRec.marginLeft + cRec.marginRight;
      const marginCross = vertical ? cRec.marginLeft + cRec.marginRight : cRec.marginTop + cRec.marginBottom;
      mainTotal += measuredMain + marginMain;
      crossMax = Math.max(crossMax, measuredCross + marginCross);
      childCount++;
    });
    this.percentBase = savedBase;
    // Scrollable content does not push on the outside world.
    rec.minContentWidth = rec.paddingLeft + rec.paddingRight;
    rec.minContentHeight = rec.paddingTop + rec.paddingBottom;
    mainTotal += gap * Math.max(0, childCount - 1);
    const contentMain = mainTotal + paddingMain;
    const contentCross = crossMax + paddingCross;
    rec.contentWidth = vertical ? contentCross : contentMain;
    rec.contentHeight = vertical ? contentMain : contentCross;
    this.scrollNodes.add(node);

    const explicitWidth = this.lengthProp(node, 'width', savedBase.width);
    const explicitHeight = this.lengthProp(node, 'height', savedBase.height);
    // Along the axis it scrolls, a scroller with no size of its own is
    // its content's size, within the bounds it was given: a loose bound,
    // such as its own maxHeight, caps it rather than sizing it, so a list
    // of two items under a 400-pixel cap is two items tall. A tight bound
    // (a flexed or stretched size) is still the size. Across, it fills a
    // bounded width as a block does.
    const scrolled = (contentSize: number, min: number, max: number): number =>
      Math.min(max, Math.max(min, contentSize));
    const width =
      explicitWidth ??
      (!vertical
        ? scrolled(rec.contentWidth, content.minWidth, content.maxWidth)
        : content.hasBoundedWidth()
          ? content.maxWidth
          : rec.contentWidth);
    const height =
      explicitHeight ??
      (vertical
        ? scrolled(rec.contentHeight, content.minHeight, content.maxHeight)
        : content.hasBoundedHeight()
          ? content.maxHeight
          : rec.contentHeight);
    return { width, height };
  }

  /**
   * A leaf is its content plus padding. Text content comes from the
   * paragraph layout, whose lines the renderer will draw unchanged.
   */
  private measureLeaf(node: UiNode, rec: LayoutRecord, effective: Constraints): Size {
    const paddingH = rec.paddingLeft + rec.paddingRight;
    const paddingV = rec.paddingTop + rec.paddingBottom;
    const editable = node.type === UiNodeType.EditableText;
    if (node.type === UiNodeType.Text || node.type === UiNodeType.Button || editable) {
      // An editable's text is the user's, held by its model rather than
      // a property; its placeholder sizes it while it is empty, so an
      // empty field is as wide as the hint it shows.
      // A paragraph given runs has its text in them, and the runs go
      // into the request so each is measured in its own font. The
      // request is otherwise the one it always was: the text is one
      // string either way and the algorithm above it is unchanged.
      // An editable's runs describe its model's text rather than
      // supplying it, so the text is read first and the runs are
      // accepted only if they describe that string; see
      // `editableSpansOf`.
      // A secret field is measured as the bullets it draws.
      const typed = editable ? shownTextOf(node, editorFor(node)) : '';
      const spans = editable ? editableSpansOf(node, typed, editorFor(node).composition) : resolvedSpansOf(node);
      const text = editable
        ? typed
        : spans.length > 0
          ? textContentOf(node)
          : String(node.properties.get('text') ?? '');
      const placeholderProp = node.properties.get('placeholder');
      const placeholder =
        editable && text.length === 0 && typeof placeholderProp === 'string' ? placeholderProp : undefined;
      // The same resolution paint uses, so the line box measured here is
      // the one the glyphs are drawn in.
      const font = this.fontScratch;
      resolveOwnFontInto(node, font);
      const maxLines = editable ? undefined : this.numberProp(node, 'maxLines');
      const maxWidth = isFinite(effective.maxWidth) ? Math.max(0, effective.maxWidth - paddingH) : undefined;
      // A width set from outside (tight) is the box's: its lines wrap against it, and a wider word overflows rather than widening them.
      const exactWidth = isFinite(effective.maxWidth) && effective.minWidth === effective.maxWidth;
      let wrap = this.textWrapProp(node);
      const lines = maxLines !== undefined && maxLines >= 1 ? Math.floor(maxLines) : undefined;
      const overflow = editable ? ('clip' as const) : this.textOverflowProp(node);
      const runs = spans.length > 0 ? spans : undefined;
      // Text that shrinks to fit (`fitText`): the size it fits at is the one measured here, and the one paint
      // draws (resolveFontInto reads it back).
      const fit = node.type === UiNodeType.Text ? resolveFitText(node.properties.get('fitText')) : undefined;
      let fittedWrap: TextWrap | undefined;
      if (fit === undefined) {
        setFittedFont(node, undefined);
        this.fitGroups.leave(node);
      } else {
        const own: TextMeasureRequest = {
          text,
          fontSize: font.fontSize,
          fontFamily: font.fontFamily,
          fontWeight: font.fontWeight,
          lineHeight: font.lineHeight,
          letterSpacing: font.letterSpacing,
          wordSpacing: font.wordSpacing,
          tabSize: font.tabSize,
          hyphens: font.hyphens,
          fontStyle: font.fontStyle,
          fontStretch: font.fontStretch,
          fontVariant: font.fontVariant,
          fontVariantNumeric: font.fontVariantNumeric,
          fontKerning: font.fontKerning,
          lang: font.lang,
          maxWidth,
          exactWidth,
          wrap,
          spans: runs
        };
        const ownLineHeight = typeof node.properties.get('lineHeight') === 'number';
        let fitted = fitFont(own, fit, { width: paddingH, height: paddingV }, ownLineHeight, request =>
          this.textMeasurer.layout(request)
        );
        if (fit.group === undefined) {
          this.fitGroups.leave(node);
        } else {
          // What it shrank to on its own goes into its group; a text that did not shrink adds nothing, as the app
          // sets a linked key's size only from a step.
          const shrunk = fitted !== undefined && fitted.fontSize < font.fontSize ? fitted.fontSize : undefined;
          const shared = this.fitGroups.join(node, this.fitScopeOf(node), fit.group, shrunk);
          if (shared !== undefined && shared < (fitted?.fontSize ?? font.fontSize)) {
            // Smaller than its own: the group's size, on one line when it shrinks on one.
            fitted = {
              fontSize: shared,
              lineHeight: fittedLineHeight(shared, own, fit, ownLineHeight),
              ...(fit.wrapAtMinimum ? { textWrap: fitted?.textWrap ?? 'none' } : {})
            };
          }
        }
        setFittedFont(node, fitted);
        if (fitted !== undefined) {
          font.fontSize = fitted.fontSize;
          font.lineHeight = fitted.lineHeight;
          fittedWrap = fitted.textWrap;
        }
      }
      if (fittedWrap !== undefined) {
        wrap = fittedWrap;
      }
      /**
       * The node's own last paragraph, when nothing it was laid out
       * from has changed.
       *
       * Flex asks a text leaf three or four questions a pass (its
       * basis, its min- and max-content sizes, its final size), and
       * each one went to the measurer as a new request, whose cache
       * key spells out every field and the whole text before it can
       * look anything up. That was a fifth of a full layout pass over
       * the benchmark list with every answer already cached. Compared
       * field by field here it is a handful of identity checks, and a
       * paragraph that fits at the width it was laid out at also
       * answers any wider question, which is most of the questions a
       * row of labels is asked.
       */
      const generation = this.textMeasurer.generation;
      const memo = maxWidth === undefined ? rec.textUnbounded : rec.textBounded;
      const last = memo?.request;
      let paragraph: ParagraphLayout;
      let asked: TextMeasureRequest;
      if (
        memo !== null &&
        last !== undefined &&
        generation !== undefined &&
        memo.generation === generation &&
        last.text === text &&
        last.fontSize === font.fontSize &&
        last.fontFamily === font.fontFamily &&
        last.fontWeight === font.fontWeight &&
        last.lineHeight === font.lineHeight &&
        last.letterSpacing === font.letterSpacing &&
        last.wordSpacing === font.wordSpacing &&
        last.tabSize === font.tabSize &&
        last.hyphens === font.hyphens &&
        last.fontStyle === font.fontStyle &&
        last.fontStretch === font.fontStretch &&
        last.fontVariant === font.fontVariant &&
        last.fontVariantNumeric === font.fontVariantNumeric &&
        last.fontKerning === font.fontKerning &&
        last.lang === font.lang &&
        last.wrap === wrap &&
        last.maxLines === lines &&
        last.overflow === overflow &&
        last.spans === runs &&
        ((last.maxWidth === maxWidth && last.exactWidth === exactWidth) ||
          (memo.fitsAnyWidth && fitsWidth(memo.paragraph, maxWidth)))
      ) {
        paragraph = memo.paragraph;
        asked = last;
      } else {
        const request: TextMeasureRequest = {
          text,
          fontSize: font.fontSize,
          fontFamily: font.fontFamily,
          fontWeight: font.fontWeight,
          lineHeight: font.lineHeight,
          letterSpacing: font.letterSpacing,
          wordSpacing: font.wordSpacing,
          tabSize: font.tabSize,
          hyphens: font.hyphens,
          fontStyle: font.fontStyle,
          fontStretch: font.fontStretch,
          fontVariant: font.fontVariant,
          fontVariantNumeric: font.fontVariantNumeric,
          fontKerning: font.fontKerning,
          lang: font.lang,
          maxWidth,
          exactWidth,
          wrap,
          maxLines: lines,
          overflow,
          spans: runs
        };
        paragraph = this.textMeasurer.layout(request);
        asked = request;
        const fresh: TextMemo = {
          request,
          paragraph,
          generation: generation ?? -1,
          fitsAnyWidth: layoutFitsAnyWidth(request, paragraph)
        };
        if (maxWidth === undefined) {
          rec.textUnbounded = fresh;
        } else {
          rec.textBounded = fresh;
        }
      }
      let width = paragraph.width;
      let minContentWidth = paragraph.minContentWidth;
      let maxContentWidth = paragraph.maxContentWidth;
      if (placeholder !== undefined && placeholder.length > 0) {
        const hint = this.textMeasurer.layout({ ...asked, text: placeholder });
        width = Math.max(width, hint.width);
        minContentWidth = Math.max(minContentWidth, hint.minContentWidth);
        maxContentWidth = Math.max(maxContentWidth, hint.maxContentWidth);
      }
      rec.hasBaseline = true;
      rec.baseline = rec.paddingTop + paragraph.firstBaseline;
      rec.minContentWidth = minContentWidth + paddingH;
      rec.maxContentWidth = maxContentWidth + paddingH;
      if (editable) {
        // The field's scrollable extent. A wrapped field's paragraph is
        // no wider than the box and only its height can overflow; an
        // unwrapped one keeps its whole line here, which is what the
        // caret scrolls along. `applyScroll` clamps the offset to it,
        // so a field that grows short again scrolls back on its own.
        rec.contentWidth = width + paddingH;
        rec.contentHeight = paragraph.height + paddingV;
        this.textScrollNodes.add(node);
        this.textScrollPending.add(node);
      }
      return { width: width + paddingH, height: paragraph.height + paddingV };
    }
    if (node.type === UiNodeType.Paint) {
      // A painter may declare the size it wants when nothing else
      // gives the node one, which is how a sparkline in a row of text
      // gets a box without the caller restating its dimensions. It is
      // the leaf equivalent of a paragraph's measured width, and like
      // one it is only a preference: an explicit width, a flex or a
      // stretch still wins.
      const paint = node.properties.get('paint') as { intrinsicWidth?: number; intrinsicHeight?: number } | undefined;
      const intrinsicWidth = paint?.intrinsicWidth ?? 0;
      rec.minContentWidth = intrinsicWidth + paddingH;
      rec.maxContentWidth = intrinsicWidth + paddingH;
      return { width: intrinsicWidth + paddingH, height: (paint?.intrinsicHeight ?? 0) + paddingV };
    }
    rec.minContentWidth = paddingH;
    rec.maxContentWidth = paddingH;
    return { width: paddingH, height: paddingV };
  }

  // ---------------------------------------------------------------------------
  // Custom layout
  // ---------------------------------------------------------------------------

  /**
   * Runs an application's own layout over a node's children.
   *
   * The whole of the protocol's reach is `CustomLayoutRun`: it hands
   * out handles that can measure a child, place a child and read what
   * either of those returned, and it invalidates them the moment the
   * call is over. That is what stops a custom layout from breaking the
   * pass rather than a rule the protocol is asked to observe. Three
   * things in particular cannot happen:
   *
   *   - **A quadratic pass.** A handle refuses a third measurement of
   *     the same child in one call, so the work is at worst twice the
   *     number of children however the protocol loops.
   *   - **A box written outside the pass.** A handle held past the call
   *     throws, so a protocol cannot stash one and place a node from a
   *     timer, where nothing would have invalidated the record.
   *   - **Reaching the graph.** A handle carries an index and the value
   *     the element declared as `layoutData`, and nothing else. There
   *     is no node on it, so a protocol cannot read another subtree's
   *     geometry mid-pass or write a property that would dirty one.
   *
   * The children the protocol never measured are measured once here
   * afterwards, under the constraints the container had, so a layout
   * that only arranges fixed-size boxes need not measure at all and
   * their records are still valid.
   */
  private measureCustom(node: UiNode, rec: LayoutRecord, protocol: UiLayoutProtocol, content: Constraints): Size {
    const savedBase = this.percentBase;
    this.percentBase = { width: this.definiteAxis(content, 'width'), height: this.definiteAxis(content, 'height') };
    const run = this.customRun(node, rec, protocol, content, null);
    let size: Size;
    try {
      size = run.execute();
    } finally {
      this.percentBase = savedBase;
    }
    const paddingH = rec.paddingLeft + rec.paddingRight;
    const paddingV = rec.paddingTop + rec.paddingBottom;
    // A custom layout is free to put its children anywhere, so the
    // narrowest it can honestly claim to be is the widest child: no
    // arrangement makes a box that cannot hold its largest item.
    rec.minContentWidth = paddingH + run.widestChild;
    rec.maxContentWidth = paddingH + size.width;
    return { width: paddingH + size.width, height: paddingV + size.height };
  }

  /**
   * The same protocol, over a content box that is now decided, with
   * the `place` calls assigning boxes.
   *
   * Called rather than replayed because a memo hit can skip the
   * measurement entirely, so nothing may be held over from it. The
   * engine's own flex does the same: `placeFlex` collects its items
   * again rather than trusting what `measureFlex` left behind.
   */
  private placeCustom(node: UiNode, rec: LayoutRecord, protocol: UiLayoutProtocol): void {
    const contentWidth = Math.max(0, rec.width - rec.paddingLeft - rec.paddingRight);
    const contentHeight = Math.max(0, rec.height - rec.paddingTop - rec.paddingBottom);
    const content = new Constraints(contentWidth, contentWidth, contentHeight, contentHeight);
    const savedBase = this.percentBase;
    this.percentBase = { width: contentWidth, height: contentHeight };
    try {
      this.customRun(node, rec, protocol, content, {
        x: rec.x + rec.paddingLeft,
        y: rec.y + rec.paddingTop,
        width: contentWidth,
        mirrored: this.startEdge(node) === 'right'
      }).execute();
    } finally {
      this.percentBase = savedBase;
    }
  }

  /** Builds one run, with a handle per in-flow child in tree order. */
  private customRun(
    node: UiNode,
    rec: LayoutRecord,
    protocol: UiLayoutProtocol,
    content: Constraints,
    placement: CustomPlacement | null
  ): CustomLayoutRun {
    const run = new CustomLayoutRun(
      protocol,
      content,
      placement,
      {
        direction: this.startEdge(node) === 'right' ? 'rtl' : 'ltr',
        definiteWidth: this.definiteAxis(content, 'width'),
        definiteHeight: this.definiteAxis(content, 'height')
      },
      (child, constraints) => {
        const cRec = this.record(child);
        // Asked with the engine's own: the protocol may write to the object it passed, and pass it again.
        const { minWidth, maxWidth, minHeight, maxHeight } = constraints;
        this.measure(child, this.ask(cRec, minWidth, maxWidth, minHeight, maxHeight));
        return { width: cRec.measuredWidth, height: cRec.measuredHeight };
      },
      (child, x, y, size) => this.assignBox(child, x, y, size.width, size.height)
    );
    this.forEachLayoutChild(node, child => {
      const cRec = this.record(child);
      this.resolveLayoutProps(child, cRec);
      // A child of a custom layout is never a relayout boundary: the
      // protocol reads every child's size to decide the container's, so
      // a change inside one can move all the others.
      cRec.relayoutBoundary = false;
      cRec.contentMatters = rec.contentMatters;
      run.add(child, child.properties.get('layoutData'));
    });
    return run;
  }

  // ---------------------------------------------------------------------------
  // Placement
  // ---------------------------------------------------------------------------

  private place(node: UiNode): void {
    const rec = this.record(node);
    if (this.isFragment(node)) {
      // Fragments are transparent: pass placement through to children.
      rec.placeDirty = false;
      this.forEachLayoutChild(node, child => {
        if (this.record(child).placeDirty) {
          this.place(child);
        }
      });
      return;
    }
    if (!rec.placeDirty) {
      return;
    }
    this.stats.placed++;
    rec.placeDirty = false;
    rec.placedOnce = true;
    if (!rec.placedTransformKnown) {
      rec.placedTransform = node.properties.get('transform');
      rec.placedTransformKnown = true;
    }
    if (!node.hasChildren()) {
      return;
    }
    const protocol = node.properties.get('layout');
    if (isLayoutProtocol(protocol)) {
      this.placeCustom(node, rec, protocol);
    } else if (node.type === UiNodeType.Row || node.type === UiNodeType.Column) {
      this.placeFlex(node, rec, node.type === UiNodeType.Row ? FlexDirection.Row : FlexDirection.Column);
    } else if (node.type === UiNodeType.ScrollView) {
      this.placeFlex(node, rec, this.scrollDirection(node));
    } else if (node.type === UiNodeType.Grid) {
      this.placeGrid(node, rec);
    } else {
      this.placeStack(node, rec);
    }
    // Out-of-flow children are positioned once the flow has settled,
    // against containing blocks that are already placed.
    this.placeAbsoluteChildren(node);
    this.updateExtent(node, rec);
    this.updatePaintOrder(node, rec);
    if (rec.clips) {
      this.updateContentExtent(node, rec);
    }
    if (rec.scrollable) {
      this.scrollNodes.add(node);
    }
    this.forEachChild(node, child => {
      const cRec = this.record(child);
      if (cRec.sticky) {
        this.stickyNodes.add(child);
      } else {
        this.stickyNodes.delete(child);
      }
      if (cRec.placeDirty) {
        this.place(child);
      }
    });
    // A \`pageScroll\` view's content reaches as far as what is in its \`surfaceContent\` box, which this is: placed
    // after the view, and placed again without it when only what is in it moved.
    const view = node.properties.get('surfaceContent') === true ? node.parent : null;
    if (view !== null && this.record(view).clips) {
      this.updateContentExtent(view, this.record(view));
    }
  }

  /**
   * How far a clipping node's children reach, from its placed boxes:
   * the scrollable extent of a scroll container. A ScrollView measured
   * this already, but placement is the truth for any container.
   */
  private updateContentExtent(node: UiNode, rec: LayoutRecord): void {
    // A container that scrolls from its right edge has its content
    // start there and run off to the left, so its extent is how far
    // left the children reach, measured from the right.
    const fromRight = scrollsFromRight(rec);
    let left = rec.x + rec.width - rec.paddingRight;
    let right = rec.x + rec.paddingLeft;
    let bottom = rec.y + rec.paddingTop;
    this.forEachChild(node, child => {
      const cRec = this.record(child);
      left = Math.min(left, cRec.x - cRec.marginLeft);
      right = Math.max(right, cRec.x + cRec.width + cRec.marginRight);
      bottom = Math.max(bottom, cRec.y + cRec.height + cRec.marginBottom);
      // A \`pageScroll\` view's children are in its \`surfaceContent\` box, which has the view's padding: they reach
      // as far as they would as the view's own children, past that box's edge too, as a row wider than the view
      // does. Measured by the box alone, a view whose content was wider than it scrolled nowhere across.
      if (child.properties.get('surfaceContent') === true) {
        this.forEachChild(child, inner => {
          const iRec = this.record(inner);
          left = Math.min(left, iRec.x - iRec.marginLeft - cRec.paddingLeft);
          right = Math.max(right, iRec.x + iRec.width + iRec.marginRight + cRec.paddingRight);
          bottom = Math.max(bottom, iRec.y + iRec.height + iRec.marginBottom + cRec.paddingBottom);
        });
      }
    });
    rec.contentWidth = fromRight ? rec.x + rec.width - left + rec.paddingLeft : right - rec.x + rec.paddingRight;
    rec.contentHeight = bottom - rec.y + rec.paddingBottom;
  }

  /**
   * Positions the absolutely positioned children of `parent`.
   *
   * Each is measured now, against its containing block — the nearest
   * positioned ancestor, or the layout root — since it took no part in
   * the flow. With both edges of an axis set and no explicit size the
   * axis is tight; otherwise the child is its own size and one edge
   * decides where it goes, `left`/`top` winning over `right`/`bottom`.
   * A child with an `anchor` ignores its edges and is placed next to
   * the anchor instead.
   */
  private placeAbsoluteChildren(parent: UiNode): void {
    this.forEachAbsoluteChild(parent, child => this.placeAbsolute(child));
  }

  /** Places one absolutely positioned node against its containing block; see `placeAbsoluteChildren`. */
  private placeAbsolute(child: UiNode): void {
    const savedBase = this.percentBase;
    try {
      const cRec = this.record(child);
      const block = this.containingBlockOf(child);
      this.percentBase = { width: block.width, height: block.height };
      this.resolveLayoutProps(child, cRec);
      const anchor = child.properties.get('anchor');
      const point = child.properties.get('anchorPoint') as { x: number; y: number } | undefined;
      if (anchor !== undefined && anchor !== null) {
        this.anchoredNodes.add(child);
        this.trackAnchor(child, anchor as UiNode);
        const anchorRec = this.records.get(anchor as UiNode);
        if (anchorRec !== undefined) {
          this.absoluteBlocks.delete(child);
          this.placeAnchored(child, cRec, anchorRec, anchor as UiNode, block);
          return;
        }
      } else if (point !== undefined && point !== null) {
        this.anchoredNodes.delete(child);
        this.trackAnchor(child, null);
        this.absoluteBlocks.set(child, { box: block, of: this.containingBlockNodeOf(child) });
        // A point is an anchor of no size, and is placed beside the same
        // way; it does not move, so there is nothing to follow.
        this.measure(child, new Constraints(0, Math.max(0, block.width), 0, Math.max(0, block.height)));
        this.placeBeside(child, cRec, block.x + point.x, block.y + point.y, 0, 0, block, true);
        return;
      } else {
        this.anchoredNodes.delete(child);
        this.trackAnchor(child, null);
      }
      this.absoluteBlocks.set(child, { box: block, of: this.containingBlockNodeOf(child) });

      const marginH = cRec.marginLeft + cRec.marginRight;
      const marginV = cRec.marginTop + cRec.marginBottom;
      const availableWidth = Math.max(0, block.width - (cRec.left ?? 0) - (cRec.right ?? 0) - marginH);
      const availableHeight = Math.max(0, block.height - (cRec.top ?? 0) - (cRec.bottom ?? 0) - marginV);
      const explicitWidth = this.lengthProp(child, 'width', block.width) !== undefined;
      const explicitHeight = this.lengthProp(child, 'height', block.height) !== undefined;
      const tightWidth = cRec.left !== undefined && cRec.right !== undefined && !explicitWidth;
      const tightHeight = cRec.top !== undefined && cRec.bottom !== undefined && !explicitHeight;
      // An explicit size is the box's own, as in CSS, and the block does
      // not cap it: a box that starts past the block's far edge has no
      // room left there, and (0, 0) is a tight zero. Nor does it cap an
      // auto height: as in CSS, a box placed by its top alone is as tall
      // as what it holds and overflows the block, where a cap squeezed
      // its column (a worksheet region near a page's foot lost the
      // bottom of its drawing). Only the width is the room beside it, so
      // text wraps there; both edges set make an axis tight.
      this.measure(
        child,
        new Constraints(
          tightWidth ? availableWidth : 0,
          explicitWidth ? Infinity : availableWidth,
          tightHeight ? availableHeight : 0,
          explicitHeight || !tightHeight ? Infinity : availableHeight
        )
      );
      const width = cRec.measuredWidth;
      const height = cRec.measuredHeight;
      let x: number;
      if (cRec.left !== undefined) {
        x = block.x + cRec.left + cRec.marginLeft;
      } else if (cRec.right !== undefined) {
        x = block.x + block.width - cRec.right - cRec.marginRight - width;
      } else {
        x = block.x + cRec.marginLeft;
      }
      let y: number;
      if (cRec.top !== undefined) {
        y = block.y + cRec.top + cRec.marginTop;
      } else if (cRec.bottom !== undefined) {
        y = block.y + block.height - cRec.bottom - cRec.marginBottom - height;
      } else {
        y = block.y + cRec.marginTop;
      }
      this.assignBox(child, x, y, width, height);
    } finally {
      this.percentBase = savedBase;
    }
  }

  /**
   * Places again the absolutely positioned nodes whose containing block
   * is not the box they were placed against, once a pass has settled
   * every box. Only after a pass in which a positioned node or the root
   * took a new box, which is rare outside a resize; placing one can
   * resize a block another is placed against, so it repeats, up to the
   * limit that stops anchors spinning.
   */
  private replaceStaleAbsolute(): void {
    for (let pass = 0; this.blockResized && pass < ANCHOR_CHAIN_LIMIT; pass++) {
      this.blockResized = false;
      const resized = new Set(this.resizedBlocks);
      this.resizedBlocks.clear();
      for (const [child, { box: was, of }] of this.absoluteBlocks) {
        if (!this.records.has(child)) {
          // Not reached by a full layout, so no longer in the tree it laid out.
          this.absoluteBlocks.delete(child);
          continue;
        }
        if (child.properties.get('position') !== 'absolute') {
          // Back in the flow, where its parent placed it.
          this.absoluteBlocks.delete(child);
          continue;
        }
        if (!resized.has(of)) {
          continue;
        }
        const block = this.containingBlockOf(child);
        if (block.x === was.x && block.y === was.y && block.width === was.width && block.height === was.height) {
          continue;
        }
        this.placeAbsolute(child);
        if (this.record(child).placeDirty) {
          this.place(child);
        }
      }
    }
    this.blockResized = false;
    this.resizedBlocks.clear();
  }

  /**
   * Places an anchored node beside its anchor.
   *
   * `placement` names a side and, after a dash, an alignment along it
   * ('bottom-start', 'right-end'; the bare side centres). The node
   * flips to the opposite side when it would overflow the containing
   * block there and the opposite side has more room, and shifts along
   * the anchor so it stays inside the block. Anchor and node may live
   * under different scroll containers, so both positions are brought
   * into the same visible space before comparing them.
   */
  private placeAnchored(
    child: UiNode,
    cRec: LayoutRecord,
    anchorRec: LayoutRecord,
    anchor: UiNode,
    block: LayoutBox
  ): void {
    const over = child.properties.get('placement') === 'over';
    // As wide as the anchor, laid out at that width rather than
    // stretched to it, so what is inside wraps and fills to it. The
    // anchor's own width: under a zoom the node is zoomed with it.
    const wide =
      !over && child.properties.get('anchorWidth') === true
        ? Math.min(anchorRec.width, Math.max(0, block.width))
        : null;
    this.measure(
      child,
      wide === null
        ? new Constraints(0, Math.max(0, block.width), 0, Math.max(0, block.height))
        : new Constraints(wide, wide, 0, Math.max(0, block.height))
    );

    const given = child.properties.get('anchorRect') as
      | { x: number; y: number; width: number; height: number }
      | undefined;
    // Over its anchor, the box covered is the anchor's (or its part's)
    // grown by the offset, worked out in the anchor's own space and then
    // carried to the node like any anchor box: so a gap under a zoom is
    // zoomed with the anchor, and a part shrunk to less than nothing (a
    // spotlight's hole closing to a point) covers nothing. Grown after
    // the transforms, a zero-size part with a negative size was carried
    // as a positive one, and a hole meant to be a point was a rounded
    // square twice the offset across in a scaled frame.
    const gap = over ? (this.numberProp(child, 'anchorOffset') ?? 0) : 0;
    const part = over
      ? {
          x: (given?.x ?? 0) - gap,
          y: (given?.y ?? 0) - gap,
          width: Math.max(0, (given?.width ?? anchorRec.width) + 2 * gap),
          height: Math.max(0, (given?.height ?? anchorRec.height) + 2 * gap)
        }
      : given;
    // A transform is paint-only, so the record of an anchor inside a
    // panned or zoomed subtree is where it would be drawn untransformed:
    // a tooltip placed against it stood where a map card would be at
    // zoom 1, not beside the card. Where either chain has one, the
    // anchor is carried onto the canvas and back into the child's
    // parent's space through every transform, scroll and sticky shift.
    // Neither node's own transform takes part, for the reason
    // `screenBox` gives: the anchor's is its animation, and the child's
    // moves it after it is placed, as an entrance animation does.
    if (hasTransformedChain(anchor.parent) || hasTransformedChain(child.parent)) {
      const seen =
        part !== undefined && part !== null
          ? this.projectBox(anchor, anchorRec.x + part.x, anchorRec.y + part.y, part.width, part.height)
          : this.projectBox(anchor, anchorRec.x, anchorRec.y, anchorRec.width, anchorRec.height);
      const local = this.unprojectBox(child, seen);
      if (over) {
        this.placeOver(child, local.x, local.y, local.width, local.height);
        return;
      }
      this.placeBeside(child, cRec, local.x, local.y, local.width, local.height, block);
      return;
    }

    // Anchor box in the child's coordinate space: where each of the two
    // is seen, which is its box less the scrolling above it and plus the
    // sticky shifts holding it, brought back into the child's own frame.
    const scrollAnchor = this.scrollOffsetOf(anchor);
    const scrollChild = this.scrollOffsetOf(child);
    const stickyAnchor = this.stickyOffsetOf(anchor);
    const stickyChild = this.stickyOffsetOf(child);
    const ax = anchorRec.x + stickyAnchor.x - scrollAnchor.x + scrollChild.x - stickyChild.x;
    const ay = anchorRec.y + stickyAnchor.y - scrollAnchor.y + scrollChild.y - stickyChild.y;
    // A part of the anchor, when one is named: the same placement against
    // a smaller box that moves with it.
    if (over) {
      this.placeOver(child, ax + part!.x, ay + part!.y, part!.width, part!.height);
      return;
    }
    if (part !== undefined && part !== null) {
      this.placeBeside(child, cRec, ax + part.x, ay + part.y, part.width, part.height, block);
      return;
    }
    this.placeBeside(child, cRec, ax, ay, anchorRec.width, anchorRec.height, block);
  }

  /** Lays a node exactly over a box, at its size, whatever size it asks for: `placement: 'over'`. */
  private placeOver(child: UiNode, x: number, y: number, width: number, height: number): void {
    const w = Math.max(0, width);
    const h = Math.max(0, height);
    this.measure(child, new Constraints(w, w, h, h));
    this.assignBox(child, x, y, w, h);
  }

  /**
   * Places a measured node beside a box — an anchor's, or a point's of
   * no size — flipping to the opposite side when the named one would
   * overflow the block and the other has more room, and clamping along
   * the side to stay inside it.
   *
   * **A node taller than the room on its side is measured again into
   * that room.** Flipping picks the side with more space, and that was
   * all it did: a thirty-command Format menu under a title 44 pixels
   * down ran off the bottom of an 813-pixel window, and a 424-pixel
   * context menu opened at y 410 flipped above the point and started
   * at -14, its first rows off the top of the screen. Neither could be
   * scrolled, because nothing ever told the menu it had less height
   * than it asked for.
   *
   * The room is a loose bound and not a smaller painted rect, so it
   * reaches the node's layout the way a `maxHeight` would: a scroller
   * inside it is offered the height that is left and scrolls the rest,
   * a scroll view is capped at it, and a plain column, which cannot
   * shrink, still overflows as it always did. The side was chosen on
   * the height asked for, before the cap, so a menu that fits on
   * neither side still opens on the roomier one.
   *
   * A node placed at a `point` slides instead, when it fits in the block
   * at all: a context menu that has room on neither side of the pointer
   * opens on the side asked for and moves back over the pointer until
   * it is inside, whole, as a native one does, rather than being
   * cut short and made to scroll with half the screen free. Covering a
   * point hides nothing; covering an anchor would hide the very title
   * or button the panel belongs to, so an anchored node is capped.
   *
   * An anchored node that still does not fit, because what it holds
   * cannot shrink, is kept from starting before the block's edge, so
   * its first rows are on the screen; it is not pushed back over its
   * anchor, and runs past the far edge as it always did. A node that
   * fits is placed exactly as before, against an anchor scrolled out
   * of view included: a tooltip follows its anchor off the screen
   * rather than sticking to the edge without it.
   */
  private placeBeside(
    child: UiNode,
    cRec: LayoutRecord,
    ax: number,
    ay: number,
    aw: number,
    ah: number,
    block: LayoutBox,
    point = false
  ): void {
    const gap = this.numberProp(child, 'anchorOffset') ?? 0;
    // Over a point rather than beside it (an anchored node is placed
    // over in `placeAnchored`): the point grown by the gap.
    if (child.properties.get('placement') === 'over') {
      this.placeOver(child, ax - gap, ay - gap, aw + 2 * gap, ah + 2 * gap);
      return;
    }
    let width = cRec.measuredWidth;
    let height = cRec.measuredHeight;
    let { side, align } = this.parsePlacement(child.properties.get('placement'));
    // Beside an anchor with room on neither side for even its narrowest
    // (a tour's card beside a phone's full-width tab bar): above or below
    // it instead, centered, rather than squeezed past the edge. A scroller
    // can be narrowed to any room, and is, below.
    const narrowest = this.minContentContribution(child, cRec);
    if (
      !point &&
      (side === 'left' || side === 'right') &&
      narrowest > block.x + block.width - (ax + aw + gap) &&
      narrowest > ax - gap - block.x
    ) {
      side = ay - block.y > block.y + block.height - (ay + ah) ? 'top' : 'bottom';
      align = 'center';
    }
    // Sides to try in turn when the named one has too little room
    // (`placementFallbacks`): the first the node fits on whole.
    const fallbacks = child.properties.get('placementFallbacks') as readonly string[] | undefined;
    if (fallbacks !== undefined && fallbacks.length > 0) {
      const roomOn = (each: 'top' | 'bottom' | 'left' | 'right'): number =>
        each === 'bottom'
          ? block.y + block.height - (ay + ah + gap)
          : each === 'top'
            ? ay - gap - block.y
            : each === 'right'
              ? block.x + block.width - (ax + aw + gap)
              : ax - gap - block.x;
      const fits = (each: 'top' | 'bottom' | 'left' | 'right'): boolean =>
        (each === 'top' || each === 'bottom' ? height : width) <= roomOn(each);
      if (!fits(side)) {
        const next = fallbacks.map(each => this.parsePlacement(each)).find(each => fits(each.side));
        if (next !== undefined) {
          ({ side, align } = next);
        }
      }
    }

    const vertical = side === 'top' || side === 'bottom';
    let resolvedSide = side;
    let room: number;
    if (vertical) {
      const roomBelow = block.y + block.height - (ay + ah + gap);
      const roomAbove = ay - gap - block.y;
      if (side === 'bottom' && height > roomBelow && roomAbove > roomBelow) {
        resolvedSide = 'top';
      } else if (side === 'top' && height > roomAbove && roomBelow > roomAbove) {
        resolvedSide = 'bottom';
      }
      room = resolvedSide === 'bottom' ? roomBelow : roomAbove;
    } else {
      const roomRight = block.x + block.width - (ax + aw + gap);
      const roomLeft = ax - gap - block.x;
      if (side === 'right' && width > roomRight && roomLeft > roomRight) {
        resolvedSide = 'left';
      } else if (side === 'left' && width > roomLeft && roomRight > roomLeft) {
        resolvedSide = 'right';
      }
      room = resolvedSide === 'right' ? roomRight : roomLeft;
    }

    const overflows = (vertical ? height : width) > room;
    const slides = overflows && point && (vertical ? height <= block.height : width <= block.width);
    if (slides) {
      // From the side asked for, as a native menu slides: the bottom of
      // a context menu meets the bottom of the window rather than its
      // top meeting the top, where the menu bar and the toolbar are.
      resolvedSide = side;
    } else if (overflows) {
      const limit = Math.max(0, room);
      this.measure(
        child,
        vertical
          ? new Constraints(0, Math.max(0, block.width), 0, limit)
          : new Constraints(0, limit, 0, Math.max(0, block.height))
      );
      width = cRec.measuredWidth;
      height = cRec.measuredHeight;
    }

    // Along the anchor's edge, in from the edge it lines up with (`anchorAlignOffset`).
    const along = this.numberProp(child, 'anchorAlignOffset') ?? 0;
    let x: number;
    let y: number;
    if (vertical) {
      y = resolvedSide === 'bottom' ? ay + ah + gap : ay - gap - height;
      if (slides) {
        y = this.clamp(y, block.y, Math.max(block.y, block.y + block.height - height));
      } else if (overflows) {
        y = Math.max(y, block.y);
      }
      x = align === 'start' ? ax + along : align === 'end' ? ax + aw - width - along : ax + (aw - width) / 2;
      x = this.clamp(x, block.x, Math.max(block.x, block.x + block.width - width));
    } else {
      x = resolvedSide === 'right' ? ax + aw + gap : ax - gap - width;
      if (slides) {
        x = this.clamp(x, block.x, Math.max(block.x, block.x + block.width - width));
      } else if (overflows) {
        x = Math.max(x, block.x);
      }
      y = align === 'start' ? ay + along : align === 'end' ? ay + ah - height - along : ay + (ah - height) / 2;
      y = this.clamp(y, block.y, Math.max(block.y, block.y + block.height - height));
    }
    this.assignBox(child, x, y, width, height);
  }

  /**
   * Records which anchor an anchored node is placed against, in both
   * directions, so a moved anchor can name its dependents. Passing
   * `null` forgets the node, which is what a child that lost its
   * `anchor` property does.
   */
  private trackAnchor(child: UiNode, anchor: UiNode | null): void {
    const previous = this.anchorOf.get(child);
    if (previous === (anchor ?? undefined)) {
      return;
    }
    if (previous !== undefined) {
      const siblings = this.anchorDependents.get(previous);
      siblings?.delete(child);
      if (siblings !== undefined && siblings.size === 0) {
        this.anchorDependents.delete(previous);
      }
    }
    if (anchor === null) {
      this.anchorOf.delete(child);
      return;
    }
    this.anchorOf.set(child, anchor);
    let dependents = this.anchorDependents.get(anchor);
    if (dependents === undefined) {
      dependents = new Set<UiNode>();
      this.anchorDependents.set(anchor, dependents);
    }
    dependents.add(child);
  }

  /** Drops a removed node from the anchor index, on both sides of it. */
  private forgetAnchoring(node: UiNode): void {
    this.trackAnchor(node, null);
    const dependents = this.anchorDependents.get(node);
    if (dependents === undefined) {
      return;
    }
    for (const dependent of dependents) {
      this.anchorOf.delete(dependent);
    }
    this.anchorDependents.delete(node);
  }

  /**
   * Re-places the anchored nodes whose anchor moved during this pass.
   * Placement is a single top-down walk, so an overlay may be reached
   * before the anchor it follows; this runs once every box is final,
   * and only over the overlays an actually moved box named. Placing one
   * can move another that is anchored to it, so the queue is drained
   * until it stays empty, up to a depth that stops a cycle.
   */
  private replaceMovedAnchored(): void {
    for (let pass = 0; this.movedAnchored.size > 0 && pass < ANCHOR_CHAIN_LIMIT; pass++) {
      const pending = [...this.movedAnchored];
      this.movedAnchored.clear();
      for (const child of pending) {
        this.replaceAnchored(child);
      }
    }
    this.movedAnchored.clear();
  }

  /** Places one anchored node against the box its anchor now has. */
  private replaceAnchored(child: UiNode): void {
    const cRec = this.records.get(child);
    const anchor = this.anchorOf.get(child);
    const anchorRec = anchor === undefined ? undefined : this.records.get(anchor);
    if (cRec === undefined || anchor === undefined || anchorRec === undefined) {
      return;
    }
    if (child.properties.get('position') !== 'absolute') {
      // Back in the flow, where its parent placed it.
      this.anchoredNodes.delete(child);
      this.trackAnchor(child, null);
      return;
    }
    const savedBase = this.percentBase;
    const block = this.containingBlockOf(child);
    this.percentBase = { width: block.width, height: block.height };
    this.resolveLayoutProps(child, cRec);
    this.placeAnchored(child, cRec, anchorRec, anchor, block);
    this.percentBase = savedBase;
    // Only a node that came out somewhere new has anything to re-place
    // inside it; assignBox left the flag set if it did.
    if (cRec.placeDirty) {
      this.place(child);
    }
  }

  private parsePlacement(value: unknown): {
    side: 'top' | 'bottom' | 'left' | 'right';
    align: 'start' | 'center' | 'end';
  } {
    const text = typeof value === 'string' ? value : 'bottom';
    const [rawSide, rawAlign] = text.split('-');
    const side = rawSide === 'top' || rawSide === 'left' || rawSide === 'right' ? rawSide : ('bottom' as const);
    const align = rawAlign === 'start' || rawAlign === 'end' ? rawAlign : ('center' as const);
    return { side, align };
  }

  /**
   * Sum of the sticky shifts holding a node where it is seen: its own,
   * and every ancestor's, since a sticky node carries its whole subtree
   * with it. A tree with nothing sticky in it answers without walking.
   */
  private stickyOffsetOf(node: UiNode): { x: number; y: number } {
    let x = 0;
    let y = 0;
    if (this.stickyNodes.size === 0) {
      return { x, y };
    }
    for (let current: UiNode | null = node; current !== null; current = current.parent) {
      const rec = this.records.get(current);
      if (rec !== undefined) {
        x += rec.stickyOffsetX;
        y += rec.stickyOffsetY;
      }
    }
    return { x, y };
  }

  /** Sum of the scroll offsets of a node's scroll-container ancestors. */
  private scrollOffsetOf(node: UiNode): { x: number; y: number } {
    let x = 0;
    let y = 0;
    for (let current = node.parent; current !== null; current = current.parent) {
      const rec = this.records.get(current);
      if (rec !== undefined && rec.scrollable) {
        x += rec.scrollX;
        y += rec.scrollY;
      }
    }
    return { x, y };
  }

  /**
   * Where a box in a node's record space is seen on the canvas: through
   * the node's own sticky shift (not its transform; see `screenBox`),
   * then, for each ancestor in turn, its scroll offset (which moves only
   * what is inside it) and its transform and sticky shift. The same
   * chain the renderer composes on the way down, walked up; a turned box
   * is the box its corners span.
   */
  /** How many changed nodes are refilled one by one before the whole tree is; see `WHOLE_BOUNDS_REFILL`. */
  private wholeBoundsRefill(): number {
    return Math.max(WHOLE_BOUNDS_REFILL, this.records.size * WHOLE_BOUNDS_SHARE);
  }

  private projectBox(node: UiNode, x: number, y: number, width: number, height: number): LayoutBox {
    const corners = this.cornersOf(x, y, width, height);
    for (let current: UiNode | null = node; current !== null; current = current.parent) {
      const rec = this.records.get(current);
      if (rec === undefined) {
        continue;
      }
      if (current !== node && rec.scrollable) {
        for (let i = 0; i < corners.length; i += 2) {
          corners[i] -= rec.scrollX;
          corners[i + 1] -= rec.scrollY;
        }
      }
      transformPointsOut(current, rec, corners, current !== node);
    }
    return this.boundsOfCorners(corners);
  }

  /**
   * A canvas box brought into the space an absolute child's record is
   * placed in: `projectBox` undone for each of its ancestors, outermost
   * first, and the child's own sticky shift taken off. The child's own
   * transform stays, because it applies on top of the box being placed.
   */
  private unprojectBox(child: UiNode, box: LayoutBox): LayoutBox {
    const corners = this.cornersOf(box.x, box.y, box.width, box.height);
    const chain: UiNode[] = [];
    for (let current = child.parent; current !== null; current = current.parent) {
      chain.push(current);
    }
    for (let i = chain.length - 1; i >= 0; i--) {
      const ancestor = chain[i]!;
      const rec = this.records.get(ancestor);
      if (rec === undefined) {
        continue;
      }
      transformPointsIn(ancestor, rec, corners);
      if (rec.scrollable) {
        for (let j = 0; j < corners.length; j += 2) {
          corners[j] += rec.scrollX;
          corners[j + 1] += rec.scrollY;
        }
      }
    }
    const own = this.records.get(child);
    if (own !== undefined) {
      for (let j = 0; j < corners.length; j += 2) {
        corners[j] -= own.stickyOffsetX;
        corners[j + 1] -= own.stickyOffsetY;
      }
    }
    return this.boundsOfCorners(corners);
  }

  /** The four corners of a box as x, y pairs, in a scratch array the projections reuse. */
  private cornersOf(x: number, y: number, width: number, height: number): Float64Array {
    const corners = this.cornerScratch;
    corners[0] = x;
    corners[1] = y;
    corners[2] = x + width;
    corners[3] = y;
    corners[4] = x;
    corners[5] = y + height;
    corners[6] = x + width;
    corners[7] = y + height;
    return corners;
  }

  private boundsOfCorners(corners: Float64Array): LayoutBox {
    let minX = Infinity;
    let minY = Infinity;
    let maxX = -Infinity;
    let maxY = -Infinity;
    for (let i = 0; i < corners.length; i += 2) {
      minX = Math.min(minX, corners[i]!);
      maxX = Math.max(maxX, corners[i]!);
      minY = Math.min(minY, corners[i + 1]!);
      maxY = Math.max(maxY, corners[i + 1]!);
    }
    return { x: minX, y: minY, width: maxX - minX, height: maxY - minY };
  }

  /**
   * The box an absolute child is positioned against: the nearest
   * positioned ancestor's, else the layout root's.
   */
  private containingBlockOf(child: UiNode): LayoutBox {
    const rec = this.record(this.containingBlockNodeOf(child));
    return { x: rec.x, y: rec.y, width: rec.width, height: rec.height };
  }

  /** The positioned ancestor, or the root, that an absolute node is placed against. */
  private containingBlockNodeOf(child: UiNode): UiNode {
    for (let current = child.parent; current !== null; current = current.parent) {
      if (this.isFragment(current)) {
        continue;
      }
      const rec = this.records.get(current);
      if (rec !== undefined && (rec.positioned || current === this.layoutRoot)) {
        return current;
      }
    }
    return this.layoutRoot!;
  }

  /**
   * Records the children's paint order when it differs from tree order,
   * so renderers and hit testing agree on who is on top: by zIndex, and
   * within a zIndex positioned children (relative, sticky, absolute)
   * after in-flow ones — CSS's stacking rule, and what lets a sticky
   * header paint over the rows that scroll under it.
   */
  private updatePaintOrder(node: UiNode, rec: LayoutRecord): void {
    let reorder = false;
    const children: UiNode[] = [];
    this.forEachChild(node, child => {
      const cRec = this.record(child);
      children.push(child);
      if (cRec.zIndex !== 0 || cRec.positioned) {
        reorder = true;
      }
    });
    if (!reorder) {
      rec.paintOrder = null;
      return;
    }
    // Array.prototype.sort is stable: equal keys keep tree order.
    const key = (child: UiNode): number => {
      const cRec = this.record(child);
      return cRec.zIndex * 2 + (cRec.positioned ? 1 : 0);
    };
    children.sort((a, b) => key(a) - key(b));
    rec.paintOrder = children;
  }

  private placeFlex(node: UiNode, rec: LayoutRecord, direction: FlexDirection): void {
    const row = direction === FlexDirection.Row;
    const config = this.flexConfig(node, rec, direction);
    const paddingH = rec.paddingLeft + rec.paddingRight;
    const paddingV = rec.paddingTop + rec.paddingBottom;
    const contentX = rec.x + rec.paddingLeft;
    const contentY = rec.y + rec.paddingTop;
    const contentMain = Math.max(0, (row ? rec.width : rec.height) - (row ? paddingH : paddingV));
    const contentCross = Math.max(0, (row ? rec.height : rec.width) - (row ? paddingV : paddingH));
    // The box is final now, so children measure against it: percentages
    // resolve, and a stretched item of a single-line container is tight.
    const content = row
      ? new Constraints(contentMain, contentMain, contentCross, contentCross)
      : new Constraints(contentCross, contentCross, contentMain, contentMain);
    const kept = this.takeArrangement(rec, 'flex', content) as FlexArrangement | null;
    let lines: FlexLine[];
    if (kept !== null) {
      // Measured in this very box: the lines are flexed, their items
      // measured at their final main sizes and their cross sizes known,
      // all from the same inputs the steps below would read. Only the
      // auto margins are left, which measurement does not share out.
      lines = kept.lines;
      for (const line of lines) {
        this.distributeAutoMargins(line);
      }
    } else {
      const items = this.collectFlexItems(node, content, direction, config, !config.wrap);
      if (items.length === 0) {
        return;
      }
      lines = this.breakLines(items, config, contentMain);

      // Main axis, per line: flex, let auto margins take what is left,
      // then measure items at their final main size so cross sizes that
      // depend on it — wrapped text — are right before boxes are assigned.
      for (const line of lines) {
        line.free = this.resolveLine(line, contentMain - config.gapMain * (line.items.length - 1), config);
        this.distributeAutoMargins(line);
        this.measureFlexedItems(node, line.items, content, direction, config.wrap ? undefined : contentCross);
        line.cross = this.flexLineCross(line.items, row);
      }
    }
    this.markFlexBoundaries(lines);

    // Cross axis. A single-line container's line is the container's
    // inner cross size; multiple lines share it by alignContent.
    if (lines.length === 1 && !config.wrap) {
      lines[0].cross = contentCross;
    } else {
      this.alignLines(lines, contentCross, config);
    }
    const crossOrigin = row ? contentY : contentX;
    let crossCursor = crossOrigin;
    for (let i = 0; i < lines.length; i++) {
      const line = lines[i];
      line.crossStart = crossCursor + (line.leading ?? 0);
      crossCursor = line.crossStart + line.cross + (i < lines.length - 1 ? (line.between ?? config.gapLine) : 0);
      if (config.wrapReverse) {
        // Cross-start is the far edge: mirror the line across the axis.
        line.crossStart = crossOrigin + contentCross - (line.crossStart - crossOrigin) - line.cross;
      }
      // Stretched items learn their line's cross size before placement.
      this.stretchItems(node, line.items, content, direction, line.cross);
    }

    const contentStart = row ? contentX : contentY;
    for (const line of lines) {
      let leading = 0;
      let between = config.gapMain;
      const free = line.free ?? 0;
      if (free > 0) {
        switch (config.mainAlign) {
          case MainAxisAlignment.Center:
            leading = free / 2;
            break;
          case MainAxisAlignment.End:
            leading = free;
            break;
          case MainAxisAlignment.SpaceBetween:
            if (line.items.length > 1) {
              between = config.gapMain + free / (line.items.length - 1);
            }
            break;
          case MainAxisAlignment.SpaceEvenly: {
            const slot = free / (line.items.length + 1);
            leading = slot;
            between = config.gapMain + slot;
            break;
          }
          case MainAxisAlignment.SpaceAround: {
            const slot = free / line.items.length;
            leading = slot / 2;
            between = config.gapMain + slot;
            break;
          }
          default:
            break;
        }
      } else if (free < 0 && !rec.scrollable) {
        // Items longer than their line overflow it as CSS's unsafe
        // alignment does: a centered line by half on each side, an
        // end-aligned one at its start (a long word in a narrow centered
        // cell shows its middle, as in a browser). The spread values keep
        // their start, as CSS's `space-between` does. A scroll container
        // keeps the overflow past its end, where it can be scrolled to.
        switch (config.mainAlign) {
          case MainAxisAlignment.Center:
            leading = free / 2;
            break;
          case MainAxisAlignment.End:
            leading = free;
            break;
          default:
            break;
        }
      }

      // Baseline alignment: the shared baseline sits `above` below the
      // line's cross start, where `above` is the largest distance from
      // any participating item's margin-box top to its baseline.
      let above = 0;
      if (row) {
        for (const item of line.items) {
          if (item.align === CrossAxisAlignment.Baseline) {
            above = Math.max(above, item.marginCrossStart + this.itemBaseline(item));
          }
        }
      }

      let mainCursor = contentStart + leading;
      for (let i = 0; i < line.items.length; i++) {
        const item = line.items[i];
        let mainPos = mainCursor + item.marginMainStart;
        if (config.mainReversed) {
          // Mirror across the main axis: flex-start becomes the far
          // edge, item order reverses, auto margins push the other way.
          mainPos = contentStart + contentMain - (mainPos - contentStart) - item.finalMain;
        }
        const { crossPos, crossDim } = this.crossPlacement(item, line, above, config.crossReversed);
        const x = row ? mainPos : crossPos;
        const y = row ? crossPos : mainPos;
        const width = row ? item.finalMain : crossDim;
        const height = row ? crossDim : item.finalMain;
        this.assignBox(item.child, x, y, width, height);
        mainCursor += item.marginMainStart + item.finalMain + item.marginMainEnd;
        if (i < line.items.length - 1) {
          mainCursor += between;
        }
      }
    }
  }

  /**
   * Main-axis `margin: auto` absorbs the line's free space, shared
   * equally between every auto margin, before alignment sees any.
   */
  private distributeAutoMargins(line: FlexLine): void {
    const free = line.free ?? 0;
    if (free <= 0) {
      return;
    }
    let count = 0;
    for (const item of line.items) {
      count += (item.marginMainStartAuto ? 1 : 0) + (item.marginMainEndAuto ? 1 : 0);
    }
    if (count === 0) {
      return;
    }
    const share = free / count;
    for (const item of line.items) {
      if (item.marginMainStartAuto) {
        item.marginMainStart += share;
      }
      if (item.marginMainEndAuto) {
        item.marginMainEnd += share;
      }
    }
    line.free = 0;
  }

  /**
   * Distributes a multi-line container's spare cross space over its
   * lines (CSS `align-content`): as leading space, between lines, or
   * by growing every line for `stretch`, the default.
   */
  private alignLines(lines: FlexLine[], contentCross: number, config: FlexConfig): void {
    let total = config.gapLine * (lines.length - 1);
    for (const line of lines) {
      total += line.cross;
    }
    const free = Math.max(0, contentCross - total);
    for (const line of lines) {
      line.leading = 0;
      line.between = undefined;
    }
    if (free === 0) {
      return;
    }
    switch (config.alignContent) {
      case AlignContent.Stretch:
        for (const line of lines) {
          line.cross += free / lines.length;
        }
        break;
      case AlignContent.Center:
        lines[0].leading = free / 2;
        break;
      case AlignContent.End:
        lines[0].leading = free;
        break;
      case AlignContent.SpaceBetween:
        if (lines.length > 1) {
          for (const line of lines) {
            line.between = config.gapLine + free / (lines.length - 1);
          }
        }
        break;
      case AlignContent.SpaceAround: {
        const slot = free / lines.length;
        lines[0].leading = slot / 2;
        for (const line of lines) {
          line.between = config.gapLine + slot;
        }
        break;
      }
      case AlignContent.SpaceEvenly: {
        const slot = free / (lines.length + 1);
        lines[0].leading = slot;
        for (const line of lines) {
          line.between = config.gapLine + slot;
        }
        break;
      }
      default:
        break;
    }
  }

  /** Re-measures a line's stretched items at the line's cross size. */
  private stretchItems(
    node: UiNode,
    items: FlexItem[],
    content: Constraints,
    direction: FlexDirection,
    lineCross: number
  ): void {
    const row = direction === FlexDirection.Row;
    // As in `measureFlexedItems`: the items' percentages are this
    // container's, not the base left over from measuring the container.
    const { mainBase, crossBase } = this.itemPercentBase(node, null, content, row);
    const savedBase = this.percentBase;
    this.percentBase = row ? { width: mainBase, height: crossBase } : { width: crossBase, height: mainBase };
    for (const item of items) {
      if (item.align !== CrossAxisAlignment.Stretch || item.marginCrossStartAuto || item.marginCrossEndAuto) {
        continue;
      }
      this.measure(item.child, this.stretchedQuestion(item, row, lineCross));
      // The child clamps a stretched size by its own min/max.
      item.cross = row ? item.rec.measuredHeight : item.rec.measuredWidth;
    }
    this.percentBase = savedBase;
  }

  /**
   * Where an item sits across its line. Cross-axis auto margins take
   * precedence: both centre the item, one pushes it to the other edge.
   */
  private crossPlacement(
    item: FlexItem,
    line: FlexLine,
    above: number,
    mirrored: boolean
  ): { crossPos: number; crossDim: number } {
    const crossStart = line.crossStart;
    const marginCross = item.marginCrossStart + item.marginCrossEnd;
    const outerCross = item.cross + marginCross;
    if (item.marginCrossStartAuto || item.marginCrossEndAuto) {
      const free = Math.max(0, line.cross - outerCross);
      const startShare = item.marginCrossStartAuto ? (item.marginCrossEndAuto ? free / 2 : free) : 0;
      return { crossPos: crossStart + item.marginCrossStart + startShare, crossDim: item.cross };
    }
    switch (item.align) {
      case CrossAxisAlignment.Stretch:
        // A stretched item usually fills the line, and then both edges
        // are the same edge. It does not when its own maximum cut it
        // short, and the leftover then sits at the cross-start, which
        // for a Column that reads right to left is the right-hand side.
        return {
          crossPos: mirrored
            ? crossStart + (line.cross - outerCross) + item.marginCrossStart
            : crossStart + item.marginCrossStart,
          crossDim: item.cross
        };
      case CrossAxisAlignment.Center:
        return { crossPos: crossStart + item.marginCrossStart + (line.cross - outerCross) / 2, crossDim: item.cross };
      case CrossAxisAlignment.End:
        return { crossPos: crossStart + (line.cross - outerCross) + item.marginCrossStart, crossDim: item.cross };
      case CrossAxisAlignment.Baseline:
        return { crossPos: crossStart + above - this.itemBaseline(item), crossDim: item.cross };
      default:
        return { crossPos: crossStart + item.marginCrossStart, crossDim: item.cross };
    }
  }

  /**
   * A stack lays every child over the same content box. `x` and `y`
   * on the stack align them all (start, center, end, stretch), and
   * `selfX` / `selfY` on a child override. Margins are honoured.
   */
  private placeStack(node: UiNode, rec: LayoutRecord): void {
    rec.placedUnder = rec.lastConstraints;
    rec.placedBaseWidth = rec.lastBaseWidth;
    rec.placedBaseHeight = rec.lastBaseHeight;
    const contentX = rec.x + rec.paddingLeft;
    const contentY = rec.y + rec.paddingTop;
    const contentWidth = Math.max(0, rec.width - rec.paddingLeft - rec.paddingRight);
    const contentHeight = Math.max(0, rec.height - rec.paddingTop - rec.paddingBottom);
    const stackX = parseCrossAxisAlignment(node.properties.get('x')) ?? stackDefault(node);
    const stackY = parseCrossAxisAlignment(node.properties.get('y')) ?? stackDefault(node);
    const mirrored = this.startEdge(node) === 'right';
    const savedBase = this.percentBase;
    // The content box the stack was measured against, which is what a
    // child that is not stretched is placed at the size it measured
    // under. Rebuilt rather than trusted: the stack's measurement may
    // have been a memo hit, which leaves each child holding its answer
    // to whatever it was asked last, and that need not be this.
    this.percentBase = { width: rec.lastBaseWidth, height: rec.lastBaseHeight };
    const measured = this.contentConstraints(rec, this.effectiveConstraints(node, rec.lastConstraints, rec));
    const measuredBase = { width: this.definiteAxis(measured, 'width'), height: this.definiteAxis(measured, 'height') };
    this.percentBase = { width: contentWidth, height: contentHeight };
    this.forEachLayoutChild(node, child => {
      const cRec = this.record(child);
      this.percentBase = measuredBase;
      this.resolveLayoutProps(child, cRec);
      this.measure(
        child,
        this.stackQuestion(
          cRec,
          measured,
          measuredBase.width !== undefined &&
            this.stackAlignment(child, 'selfX', 'width', stackX) === CrossAxisAlignment.Stretch,
          measuredBase.height !== undefined &&
            this.stackAlignment(child, 'selfY', 'height', stackY) === CrossAxisAlignment.Stretch
        )
      );
      this.percentBase = { width: contentWidth, height: contentHeight };
      this.resolveLayoutProps(child, cRec);
      const alignX = this.stackAlignment(child, 'selfX', 'width', stackX, mirrored);
      const alignY = this.stackAlignment(child, 'selfY', 'height', stackY);
      const availableWidth = Math.max(0, contentWidth - cRec.marginLeft - cRec.marginRight);
      const availableHeight = Math.max(0, contentHeight - cRec.marginTop - cRec.marginBottom);
      const stretchX = alignX === CrossAxisAlignment.Stretch;
      const stretchY = alignY === CrossAxisAlignment.Stretch;
      if (stretchX || stretchY) {
        // A stretched axis is tight, so the child lays out at that size.
        const last = cRec.lastConstraints;
        this.measure(
          child,
          this.ask(
            cRec,
            stretchX ? availableWidth : last.minWidth,
            stretchX ? availableWidth : last.maxWidth,
            stretchY ? availableHeight : last.minHeight,
            stretchY ? availableHeight : last.maxHeight
          )
        );
      }
      const width = cRec.measuredWidth;
      const height = cRec.measuredHeight;
      const x = contentX + cRec.marginLeft + this.stackOffset(alignX, availableWidth, width, mirrored);
      const y = contentY + cRec.marginTop + this.stackOffset(alignY, availableHeight, height);
      this.assignBox(child, x, y, width, height);
    });
    this.percentBase = savedBase;
  }

  private stackAlignment(
    child: UiNode,
    selfProp: string,
    sizeProp: string,
    fallback: CrossAxisAlignment,
    mirrored = false
  ): CrossAxisAlignment {
    let align = parseCrossAxisAlignment(child.properties.get(selfProp)) ?? fallback;
    if (align === CrossAxisAlignment.Baseline) {
      align = CrossAxisAlignment.Start;
    }
    // Stretch never overrides an explicit size, as in CSS.
    if (
      align === CrossAxisAlignment.Stretch &&
      this.lengthProp(child, sizeProp, sizeProp === 'width' ? this.percentBase.width : this.percentBase.height) !==
        undefined
    ) {
      align = CrossAxisAlignment.Start;
    }
    // `mirrored` is passed only for the horizontal axis of a container
    // that reads right to left, and after the two fallbacks so that a
    // value that fell back to start is mirrored with the rest.
    return mirrored ? mirrorAlignment(align) : align;
  }

  private stackOffset(
    align: CrossAxisAlignment,
    available: number,
    size: number,
    /** Set for the horizontal axis of a container that reads right to left. */
    mirrored = false
  ): number {
    switch (align) {
      case CrossAxisAlignment.Center:
        return (available - size) / 2;
      case CrossAxisAlignment.End:
        return available - size;
      case CrossAxisAlignment.Stretch:
        // See `crossPlacement`: stretch is only distinguishable from
        // start when the child's own maximum stopped it short of the
        // box, and what is left over is at the start edge.
        return mirrored ? available - size : 0;
      default:
        // Start, which `stackAlignment` has already swapped for End
        // when the axis is mirrored, so this is always the near edge.
        return 0;
    }
  }

  // ---------------------------------------------------------------------------
  // Invalidation
  // ---------------------------------------------------------------------------

  /**
   * Marks a node and its ancestors for re-measure and re-place, up to
   * the first relayout boundary — a node whose parent cannot be
   * affected by anything inside it — or the root. The node itself may
   * be that boundary only when `selfCanBound` says its own size is
   * not in question.
   */
  /**
   * What moved since the last call, and where each was drawn before:
   * see `LayoutMoves`. The runtime takes it with each frame it renders,
   * so the moves of several passes between two frames come together,
   * each node at its oldest place.
   */
  takeMoves(): LayoutMoves {
    let scopes: Map<UiNode, LayoutMoves> | undefined;
    for (const [root, scope] of this.scopedMoves) {
      (scopes ??= new Map()).set(root, { nodes: scope.nodes, complete: scope.complete });
      scope.nodes = new Map();
      scope.complete = true;
    }
    const taken: LayoutMoves =
      scopes === undefined
        ? { nodes: this.moves, complete: this.movesComplete }
        : { nodes: this.moves, complete: this.movesComplete, scopes };
    this.moves = new Map();
    this.movesComplete = true;
    return taken;
  }

  /** Where `node` is now, for `keepMove` once it has moved. */
  private snapshot(node: UiNode, rec: LayoutRecord): MovedFrom {
    return {
      extentMinX: rec.extentMinX,
      extentMinY: rec.extentMinY,
      extentMaxX: rec.extentMaxX,
      extentMaxY: rec.extentMaxY,
      x: rec.x,
      y: rec.y,
      width: rec.width,
      height: rec.height,
      stickyOffsetX: rec.stickyOffsetX,
      stickyOffsetY: rec.stickyOffsetY,
      transform: rec.placedTransformKnown ? rec.placedTransform : node.properties.get('transform')
    };
  }

  /**
   * Notes that `node` is about to move, from where it is now: with the
   * transform it was laid out with, or with `transform` when that is
   * what just changed. Allocates only for a node not already noted.
   */
  private recordMove(node: UiNode, rec: LayoutRecord, transform: unknown = KEEP_TRANSFORM): void {
    if ((!this.movesComplete || this.moves.has(node)) && !this.scopeWants(node)) {
      return;
    }
    if (!rec.placedOnce) {
      // Laid out for the first time: drawn nowhere, so only where it is.
      this.keepMove(node, ADDED);
      return;
    }
    const before = this.snapshot(node, rec);
    this.keepMove(node, transform === KEEP_TRANSFORM ? before : { ...before, transform });
  }

  /**
   * Notes where a node taken out of the tree was drawn, through the
   * parent it was taken from. A fragment has no box of its own, so each
   * child it held is noted instead, looking through fragments: a card
   * shown by a list of one, put away, left its pixels on the surface.
   */
  private keepRemoved(node: UiNode, parent: UiNode | null | undefined): void {
    if (node.type === UiNodeType.Fragment) {
      for (let child = node.firstChild; child !== null; child = child.nextSibling) {
        this.keepRemoved(child, parent);
      }
      return;
    }
    const rec = this.records.get(node);
    if (rec === undefined || !rec.placedOnce) {
      return;
    }
    // The box it lay in, past any fragment: a list emptied and then taken away too leads nowhere by the time the
    // frame is drawn, and the label of what had been picked in Mockz stayed on its board.
    while (parent?.type === UiNodeType.Fragment) {
      parent = parent.parent;
    }
    if (parent === undefined || parent === null) {
      this.movesIncomplete();
    } else {
      // Moved since the last frame too: where it was drawn is where it was before that.
      const scoped = this.scopeOf(parent)?.nodes;
      const before = { ...(this.moves.get(node) ?? scoped?.get(node) ?? this.snapshot(node, rec)), parent };
      this.moves.delete(node);
      scoped?.delete(node);
      // Its scope found from the parent: the node itself is out of the tree already.
      this.keepMove(node, before, parent);
    }
  }

  /** Notes where each child of `node` is, looking through fragments, for a frame that may reorder them. */
  private recordChildren(node: UiNode): void {
    for (
      let child = node.firstChild;
      child !== null && (this.movesComplete || this.scopeOf(node)?.complete === true);
      child = child.nextSibling
    ) {
      if (child.type === UiNodeType.Fragment) {
        this.recordChildren(child);
        continue;
      }
      const rec = this.records.get(child);
      if (rec !== undefined) {
        this.recordMove(child, rec);
      }
    }
  }

  /** Keeps a node's oldest place since the last `takeMoves`, and in its scope's (see `trackMoves`). */
  private keepMove(node: UiNode, before: MovedFrom, scopeFrom: UiNode = node): void {
    if (this.movesComplete && !this.moves.has(node)) {
      if (this.moves.size >= MOVES_LIMIT) {
        // A caller that lays out and never takes them; or a frame that
        // moved so much that drawing all of it is the cheaper answer.
        this.movesComplete = false;
        this.moves.clear();
      } else {
        this.moves.set(node, before);
      }
    }
    const scope = this.scopeOf(scopeFrom);
    if (scope !== null && scope.complete && !scope.nodes.has(node)) {
      if (scope.nodes.size >= MOVES_LIMIT) {
        scope.complete = false;
        scope.nodes.clear();
      } else {
        scope.nodes.set(node, before);
      }
    }
  }

  /** The tracked scope `node` lies in (`trackMoves`), the nearest; null when none. */
  private scopeOf(node: UiNode): { nodes: Map<UiNode, MovedFrom>; complete: boolean } | null {
    if (this.scopedMoves.size === 0) {
      return null;
    }
    for (let at: UiNode | null = node; at !== null; at = at.parent) {
      const scope = this.scopedMoves.get(at);
      if (scope !== undefined) {
        return scope;
      }
    }
    return null;
  }

  /** Whether `node`'s scope still keeps its moves and has none for it yet. */
  private scopeWants(node: UiNode): boolean {
    const scope = this.scopeOf(node);
    return scope !== null && scope.complete && !scope.nodes.has(node);
  }

  /** Something moved that no entry describes: the next frame is drawn whole. */
  private movesIncomplete(): void {
    this.movesComplete = false;
    this.moves.clear();
    for (const scope of this.scopedMoves.values()) {
      scope.complete = false;
      scope.nodes.clear();
    }
  }

  /**
   * Whether a change to `node` is held inside a scroll container that
   * scrolled on this frame, so a renderer drawing that container again
   * draws all of it.
   *
   * A scroll container clips everything under it, and a renderer that
   * draws only what changed draws a scrolled container's whole
   * viewport. A box moving inside it, a node added or taken away, a
   * clip let go, all land inside that viewport. That is what a
   * virtual list or grid does on every scroll: rows leave at one end
   * and arrive, recycled, at the other, and each frame was drawn whole.
   *
   * Not for a lifted or anchored node on the way up, which is drawn
   * outside every clip; and the container itself is held only for its
   * children changing (`flags` without Layout), since its own box and
   * clip are what the rest of the surface sees.
   *
   * Nor for a node whose moves a renderer keeps apart (`trackMoves`),
   * when the container that scrolled is outside that subtree: the
   * subtree's pixels are kept on their own (a surface's content, in
   * tiles the page scrolls), a scroll moves them and paints none of
   * them, and so nothing draws the container's viewport again. A
   * paragraph that grew a line on the frame the view scrolled to keep
   * its caret in sight moved every paragraph under it, and the tiles
   * kept them all where they had been.
   */
  private heldByScroll(node: UiNode, flags = DirtyFlags.Layout): boolean {
    if (this.scrolledThisFrame.size === 0) {
      return false;
    }
    if (this.scrolledThisFrame.has(node)) {
      return (flags & DirtyFlags.Layout) === 0 && this.records.get(node)?.lifted !== true;
    }
    const scoped = this.scopedMoves.size > 0;
    for (let at: UiNode | null = node; at !== null; at = at.parent) {
      if (at !== node && this.scrolledThisFrame.has(at)) {
        return true;
      }
      if (scoped && this.scopedMoves.has(at)) {
        return false;
      }
      if (this.records.get(at)?.lifted === true || this.anchoredNodes.has(at)) {
        return false;
      }
    }
    return false;
  }

  /**
   * Whether laying `node` out again can move nothing but boxes, each of
   * which says so as it is written (`assignBox`). True for a leaf whose
   * own layout properties changed, a text whose words did above all: a
   * clock ticking in a label of fixed width. Without this every such
   * frame counted as one in which a box moved, and was drawn whole.
   *
   * Not for a node with children, whose clip or overflow may have let
   * them out of its box, nor for one gaining or losing children, nor
   * for a sticky or anchored node, which can stop being one and so stop
   * being shifted without any box being written.
   */
  private leafLaidOutAlone(node: UiNode, flags: number): boolean {
    if ((flags & (DirtyFlags.Children | DirtyFlags.SubtreeLayout)) !== 0 || node.hasChildren()) {
      return false;
    }
    if (this.stickyNodes.has(node) || this.anchoredNodes.has(node)) {
      return false;
    }
    const rec = this.records.get(node);
    return rec !== undefined && rec.placedOnce && rec.stickyOffsetX === 0 && rec.stickyOffsetY === 0;
  }

  private markLayoutDirty(node: UiNode, selfCanBound = false): void {
    let current: UiNode = node;
    let bounded = false;
    for (;;) {
      // Only nodes that have been laid out have records. Fragments never
      // do — measure and place look through them to their children —
      // and must not get one here: renderers treat a record as a box
      // to cull against, and a fragment's would be empty.
      const rec = this.records.get(current);
      if (rec !== undefined) {
        rec.measureDirty = true;
        rec.placeDirty = true;
      }
      if (current === this.layoutRoot || current.parent === null) {
        if (!bounded) {
          this.relayoutRoots.add(this.layoutRoot ?? current);
        }
        return;
      }
      if (!bounded && rec?.relayoutBoundary && !rec.displaced && (current !== node || selfCanBound)) {
        this.relayoutRoots.add(current);
        /**
         * The boundary is where the *relayout* starts, and the walk
         * carries on past it marking ancestors.
         *
         * Stopping here as well is sound only while the pass really
         * does start at this boundary. It does not always: another
         * node dirtied in the same frame can drag the layout root
         * into `relayoutRoots`, and then the pass is a `fullLayout`
         * that measures from the root — down through ancestors this
         * walk left clean, every one of which short-circuits on its
         * own measure memo and never reaches the node that changed.
         *
         * Found with a bar switched into the chrome by choosing a
         * menu item: the menu's own teardown put the root in the set,
         * the frame did a full layout, and `measure` was never called
         * on the column that had gained a child. It drew at zero
         * height, with every spec passing — a spec asks what a node's
         * properties are, and they were all correct.
         *
         * Marking to the root costs a walk of the depth and two
         * booleans a node, against a memo that is otherwise believed
         * when it should not be.
         */
        bounded = true;
      }
      current = current.parent;
    }
  }

  private applyScroll(): void {
    let followers: UiNode[] | undefined;
    for (const node of this.scrollNodes) {
      if (scrollLeaderOf(node) !== null) {
        (followers ??= []).push(node);
        continue;
      }
      this.applyScrollOffset(node, false);
    }
    // A single-line field has no scrollbars, so nothing lingers after
    // it scrolls; any field keeps room for the caret past its text.
    for (const node of this.textScrollPending) {
      if (this.textScrollNodes.has(node)) {
        this.applyScrollOffset(node, true);
      }
    }
    this.textScrollPending.clear();
    // Last, so each reads an offset this pass has already settled.
    // A follower of a follower reads it as of wherever it came in this
    // loop, which is the order they were first laid out in.
    if (followers !== undefined) {
      for (const node of followers) {
        this.applyFollowedScroll(node, scrollLeaderOf(node)!);
      }
    }
    this.applySticky();
  }

  /**
   * A `scrollWith` container's offset: the leader's, on the axes it
   * follows, clamped to the follower's own range. No scrollbar shows
   * for it, since what is being scrolled is the leader.
   */
  private applyFollowedScroll(node: UiNode, leader: UiNode): void {
    const rec = this.record(node);
    const source = this.records.get(leader);
    const axis = node.properties.get('scrollWithAxis') ?? 'both';
    const followsX = axis !== 'y';
    const followsY = axis !== 'x';
    const rawX = followsX ? (source?.scrollX ?? 0) : (this.numberProp(node, 'scrollX') ?? 0);
    const rawY = followsY ? (source?.scrollY ?? 0) : (this.numberProp(node, 'scrollY') ?? 0);
    const scrollX = this.clampScroll(rec, 'x', rawX);
    const scrollY = this.clampScroll(rec, 'y', rawY);
    if (scrollX !== rec.scrollX || scrollY !== rec.scrollY) {
      rec.scrollX = scrollX;
      rec.scrollY = scrollY;
      this.offsetChanged.add(node);
    }
    rec.transformDirty = false;
  }

  /** An offset clamped to what the record can scroll along the axis; see `scrollBounds`. */
  private clampScroll(rec: LayoutRecord, axis: 'x' | 'y', offset: number): number {
    const { min, max } = scrollBounds(rec, axis);
    return this.clamp(offset, min, max);
  }

  /**
   * Brings a record's scroll offset up to date with its `scrollX` and
   * `scrollY` properties, clamped to what there is to scroll (see
   * `scrollRange`). This runs every pass, so an offset written against
   * a larger content — a field whose text has since been deleted, a
   * list that lost rows — comes back into range on its own.
   */
  private applyScrollOffset(node: UiNode, field: boolean): void {
    const rec = this.record(node);
    const rawX = this.numberProp(node, 'scrollX') ?? 0;
    const rawY = this.numberProp(node, 'scrollY') ?? 0;
    const scrollX = this.clampScroll(rec, 'x', rawX);
    const scrollY = this.clampScroll(rec, 'y', rawY);
    if (scrollX !== rec.scrollX || scrollY !== rec.scrollY) {
      rec.scrollX = scrollX;
      rec.scrollY = scrollY;
      this.offsetChanged.add(node);
      if (!field || rec.textScrollbars) {
        // Overlay scrollbars show while the user scrolls and linger a
        // moment after; the host repaints when they fade.
        rec.scrollbarVisibleUntil = this.now() + SCROLLBAR_LINGER_MS;
        this.litScrollbars.add(node);
      }
    }
    rec.transformDirty = false;
  }

  /**
   * Holds each sticky node at its scroll container's edge.
   *
   * A sticky node keeps its flow position until scrolling would carry
   * it past the edge named by top/right/bottom/left (CSS: the inset is
   * measured from the scrollport); it is then shifted just enough to
   * stay there, but never beyond its parent's box — when the parent
   * scrolls away, the node goes with it. For a node whose parent is the
   * scroll container itself, the parent's box is the scrollable extent.
   */
  private applySticky(): void {
    this.stickyShifted.clear();
    const stickyBefore = new Map<UiNode, MovedFrom>();
    for (const node of this.stickyNodes) {
      const rec = this.records.get(node);
      if (rec === undefined) {
        continue;
      }
      const wasX = rec.stickyOffsetX;
      const wasY = rec.stickyOffsetY;
      this.resolveStickyOffset(node, rec);
      if (rec.stickyOffsetX !== wasX || rec.stickyOffsetY !== wasY) {
        this.stickyShifted.add(node);
        // Resolving writes only the shift, so the rest is where it was.
        if (rec.placedOnce) {
          stickyBefore.set(node, { ...this.snapshot(node, rec), stickyOffsetX: wasX, stickyOffsetY: wasY });
        }
      }
    }
    if (this.stickyShifted.size > 0) {
      // A shift moves a node, and everything under it, without moving
      // a box, so nothing else here would tell the subtree bounds that
      // the tree they summarise has changed shape. The version is for
      // a renderer, which draws a frame where something moved whole;
      // a shift inside a container scrolled this frame is held in that
      // container's clip, which the renderer draws again as it is, so
      // a list with a sticky header scrolls in part.
      let held = true;
      for (const node of this.stickyShifted) {
        this.boundsMoved.add(node);
        const scroller = this.scrollAncestorOf(node);
        if (scroller === null || !this.scrolledThisFrame.has(scroller)) {
          held = false;
        }
      }
      if (!held) {
        this.layoutVersion++;
        for (const node of this.stickyShifted) {
          const before = stickyBefore.get(node);
          if (before === undefined) {
            this.movesIncomplete();
          } else {
            this.keepMove(node, before);
          }
        }
      }
      if (this.anchorOf.size > 0) {
        this.followStickyShifts();
      }
    }
  }

  /**
   * The shift for one sticky node, written onto its record. Zero is the
   * answer for a node with nothing to stick inside, or with no inset to
   * hold it at an edge.
   */
  private resolveStickyOffset(node: UiNode, rec: LayoutRecord): void {
    rec.stickyOffsetX = 0;
    rec.stickyOffsetY = 0;
    const terms = this.stickyTerms(node);
    if (terms === null) {
      return;
    }
    const sRec = this.record(terms.scroller);
    if (terms.x !== null) {
      rec.stickyOffsetX = stickyShift(terms.x, sRec.scrollX);
    }
    if (terms.y !== null) {
      rec.stickyOffsetY = stickyShift(terms.y, sRec.scrollY);
    }
  }

  /**
   * How a sticky node's shift follows its scroll container's offset, on
   * each axis it sticks on: \`clamp(offset + at, min, max)\`
   * (\`stickyShift\`), in layout pixels, for as long as nothing moves
   * the boxes. What \`resolveStickyOffset\` writes, and what lets the page
   * hold a sticky box where it sticks while it scrolls the container
   * itself. Null when it has nothing to stick inside; an axis is null
   * when no inset holds it on that one.
   */
  stickyTerms(node: UiNode): StickyTerms | null {
    const rec = this.records.get(node);
    const scroller = this.scrollAncestorOf(node);
    const parent = this.flowParentOf(node);
    if (rec === undefined || scroller === null || parent === null) {
      return null;
    }
    const sRec = this.record(scroller);
    const pRec = this.record(parent);
    const parentIsScroller = parent === scroller;
    // Bounds the node may move within: its parent's content box, in
    // the same pre-scroll frame as the node's record.
    // A scroller's content runs the length of its content extent, from
    // its right edge when it scrolls from there.
    const fromRight = parentIsScroller && scrollsFromRight(pRec);
    const boundTop = pRec.y + pRec.paddingTop;
    const boundLeft = fromRight
      ? pRec.x + pRec.width - pRec.contentWidth + pRec.paddingLeft
      : pRec.x + pRec.paddingLeft;
    const boundBottom = parentIsScroller
      ? pRec.y + pRec.contentHeight - pRec.paddingBottom
      : pRec.y + pRec.height - pRec.paddingBottom;
    const boundRight =
      parentIsScroller && !fromRight
        ? pRec.x + pRec.contentWidth - pRec.paddingRight
        : pRec.x + pRec.width - pRec.paddingRight;
    // The scrollport's edges in that frame, less its offset: \`at\` is what the shift wants at offset 0.
    let y: StickyTerm | null = null;
    if (rec.top !== undefined) {
      y = { at: sRec.y + rec.top - rec.y, min: 0, max: Math.max(0, boundBottom - rec.height - rec.y) };
    } else if (rec.bottom !== undefined) {
      y = { at: sRec.y + sRec.height - rec.bottom - rec.height - rec.y, min: Math.min(0, boundTop - rec.y), max: 0 };
    }
    let x: StickyTerm | null = null;
    if (rec.left !== undefined) {
      x = { at: sRec.x + rec.left - rec.x, min: 0, max: Math.max(0, boundRight - rec.width - rec.x) };
    } else if (rec.right !== undefined) {
      x = { at: sRec.x + sRec.width - rec.right - rec.width - rec.x, min: Math.min(0, boundLeft - rec.x), max: 0 };
    }
    return { scroller, x, y };
  }

  /**
   * Queues the overlays a sticky shift moved. A sticky node carries its
   * whole subtree, so an overlay anchored to the node, or to anything
   * inside it, is now beside where its anchor used to be, and one that
   * lives inside a shifted node has been carried away from an anchor
   * that has not moved. Both are placed again once the pass settles.
   *
   * The question is asked of the anchored nodes, of which a screen has
   * a handful, rather than of the shifted subtrees, which are as large
   * as a header's contents; and only on a pass where a shift changed.
   */
  private followStickyShifts(): void {
    for (const [child, anchor] of this.anchorOf) {
      if (this.carriedBySticky(anchor) || this.carriedBySticky(child)) {
        this.movedAnchored.add(child);
      }
    }
  }

  /** Whether a sticky node that shifted this pass is carrying `node`. */
  private carriedBySticky(node: UiNode): boolean {
    for (let current: UiNode | null = node; current !== null; current = current.parent) {
      if (this.stickyShifted.has(current)) {
        return true;
      }
    }
    return false;
  }

  private scrollAncestorOf(node: UiNode): UiNode | null {
    for (let current = node.parent; current !== null; current = current.parent) {
      const rec = this.records.get(current);
      if (rec !== undefined && rec.scrollable) {
        return current;
      }
    }
    return null;
  }

  /** The nearest non-fragment ancestor. */
  private flowParentOf(node: UiNode): UiNode | null {
    for (let current = node.parent; current !== null; current = current.parent) {
      if (!this.isFragment(current)) {
        return current;
      }
    }
    return null;
  }

  private now(): number {
    return typeof performance !== 'undefined' ? performance.now() : Date.now();
  }

  // ---------------------------------------------------------------------------
  // Helpers
  // ---------------------------------------------------------------------------

  private record(node: UiNode): LayoutRecord {
    let rec = this.records.get(node);
    if (rec === undefined) {
      // A full pass in progress has the previous pass's records here;
      // outside one the map is empty and this is a miss on nothing.
      rec = this.retiredRecords.get(node);
      if (rec === undefined) {
        rec = new LayoutRecord(node);
        // Its bounds start unbounded, which is never wrong; filled in
        // with the next refresh, they stop costing its ancestors a descent.
        this.boundsMoved.add(node);
      } else {
        // Left where it is rather than deleted: the record is in the
        // live map from here on, so nothing looks for it here again,
        // and the whole map is dropped when the pass ends. Five
        // thousand deletes a pass is not a cost worth paying for
        // tidiness the caller cannot see.
        rec.reset();
      }
      this.records.set(node, rec);
      this.flowWrites++;
      if (node.type === UiNodeType.Paint) {
        this.paintNodes.add(node);
      }
      if (node.properties.get('rasterize') === true) {
        this.rasterizedNodes.add(node);
      }
    }
    return rec;
  }

  private computeRootBox(): Size {
    const rec = this.record(this.layoutRoot!);
    const constraints = this.rootConstraints;
    let width = rec.measuredWidth;
    let height = rec.measuredHeight;
    // A root without an explicit size fills the bounded constraints
    // (app-viewport behavior); an explicit size wins instead.
    const explicitWidth = this.lengthProp(this.layoutRoot!, 'width', this.rootPercentBase(constraints).width);
    const explicitHeight = this.lengthProp(this.layoutRoot!, 'height', this.rootPercentBase(constraints).height);
    if (explicitWidth === undefined && constraints.hasBoundedWidth()) {
      width = constraints.maxWidth;
    }
    if (explicitHeight === undefined && constraints.hasBoundedHeight()) {
      height = constraints.maxHeight;
    }
    width = Math.max(width, constraints.minWidth);
    height = Math.max(height, constraints.minHeight);
    return { width, height };
  }

  /**
   * Folds the node's layout properties onto its record: sizes, minima
   * and maxima, padding, margins, positioning, the insets, and the
   * flags the walks read off the record rather than off the property
   * map.
   *
   * Ten places call this, because a node is measured by one container
   * and then placed by another and each wants the record current
   * before it reads it. On a list of five thousand nodes that came to
   * five full re-resolutions per node per pass, each one about thirty
   * property lookups with a length resolution on most of them, which
   * was a tenth of the time a full pass took and a good deal of the
   * garbage it made. So the result is memoized, but only for the
   * duration of one pass.
   *
   * Only for one pass, deliberately. A cache that outlived a pass
   * would have to be invalidated whenever any layout property changed,
   * and would be silently wrong the first time some path wrote a
   * property without marking the node layout-dirty. Within a pass the
   * question does not arise: nothing writes node properties while a
   * pass is running, so the second through fifth resolutions provably
   * produce exactly what the first one did, and the memo cannot be
   * stale because there is nothing to go stale against. The stamp is
   * thrown away between frames on purpose; it is not a bug that the
   * work is done again next frame.
   *
   * The percentage base is part of the key rather than assumed
   * constant, because it is not. The engine reassigns `percentBase` as
   * it descends, and on the benchmark list two fifths of the nodes
   * (the text inside each row's column) are first resolved while their
   * container's content width is still unknown and again once it is
   * known, against a base of `undefined` and then of a number. Those
   * must resolve twice or a percentage would keep the answer it got
   * when there was nothing to be a percentage of.
   *
   * `setLifted` is the one thing here that writes engine state rather
   * than record state, and skipping it on a repeat call is safe for
   * the same reason the rest is: `lift` cannot change mid-pass, so the
   * first call already put the node in or out of `liftedNodes` and a
   * later call would find `rec.lifted` equal and return.
   */
  private resolveLayoutProps(node: UiNode, rec: LayoutRecord): void {
    const props = node.properties;
    const base = this.percentBase;
    if (rec.propsPass === this.layoutPass && rec.propsBaseWidth === base.width && rec.propsBaseHeight === base.height) {
      return;
    }
    /**
     * What an earlier pass resolved, when none of what it read has
     * changed: the node's own properties (`propertyVersion`), and the
     * percentage base only on an axis that has a percentage.
     *
     * Each pass used to read every property below again for every node
     * it reached, and a full pass reaches all of them: a sixth of a full
     * pass over the benchmark list, where nothing had changed since the
     * last. A node whose resolution read anything inherited (a logical
     * edge, a step of the theme's spacing scale or a scroll container's
     * direction) or another node (a scroll
     * leader) is resolved again every pass, as it always was; they are
     * few. The record keeps these fields across `reset()` for this.
     */
    if (
      rec.propsFromNodeAlone &&
      rec.propsVersion === node.propertyVersion &&
      (!rec.percentWidth || rec.propsBaseWidth === base.width) &&
      (!rec.percentHeight || rec.propsBaseHeight === base.height)
    ) {
      rec.propsPass = this.layoutPass;
      rec.propsBaseWidth = base.width;
      rec.propsBaseHeight = base.height;
      if (rec.lifted) {
        // The set is rebuilt by every full pass; see `layout`.
        this.liftedNodes.add(node);
      }
      return;
    }
    rec.propsPass = this.layoutPass;
    rec.propsVersion = node.propertyVersion;
    rec.propsBaseWidth = base.width;
    rec.propsBaseHeight = base.height;
    // A page scroll's content box gives its items the view's content box (`itemPercentBase`): it has to be measured
    // again when that changes, as a box with a percentage of its own is, or a resized view keeps the old sizes.
    const surfaceContent = props.get('surfaceContent') === true;
    rec.percentWidth = surfaceContent || hasPercentLength(props, WIDTH_RELATIVE);
    rec.percentHeight = surfaceContent || hasPercentLength(props, HEIGHT_RELATIVE);
    // `flex: n` is CSS's shorthand for grow n, shrink 1, basis 0.
    const flex = this.numberProp(node, 'flex');
    rec.flexGrow = this.numberProp(node, 'flexGrow') ?? flex ?? 0;
    rec.flexShrink = this.numberProp(node, 'flexShrink') ?? 1;
    rec.flexBasisZero = flex !== undefined && props.get('flexBasis') === undefined;
    const minWidth = this.lengthPropOrAuto(node, 'minWidth', base.width);
    const minHeight = this.lengthPropOrAuto(node, 'minHeight', base.height);
    rec.minWidthAuto = typeof minWidth !== 'number';
    rec.minHeightAuto = typeof minHeight !== 'number';
    rec.minWidth = typeof minWidth === 'number' ? minWidth : 0;
    rec.minHeight = typeof minHeight === 'number' ? minHeight : 0;
    rec.maxWidth = this.lengthProp(node, 'maxWidth', base.width) ?? Infinity;
    rec.maxHeight = this.lengthProp(node, 'maxHeight', base.height) ?? Infinity;
    // Which physical edge the logical pair names. Resolved only when
    // one of the four is present, because it means reading an
    // inherited property and the overwhelming majority of nodes name
    // none of them; four misses on a Map is what the check costs, the
    // same price `paddingX` added to each side.
    const leftIsStart = !hasLogicalSpacing(props) || this.startEdge(node) === 'left';
    this.spaceNamed = false;
    rec.paddingLeft = this.spacingProp(node, 'paddingLeft', leftIsStart ? 'paddingStart' : 'paddingEnd', 'paddingX');
    rec.paddingRight = this.spacingProp(node, 'paddingRight', leftIsStart ? 'paddingEnd' : 'paddingStart', 'paddingX');
    rec.paddingTop = this.spacingProp(node, 'paddingTop', undefined, 'paddingY');
    rec.paddingBottom = this.spacingProp(node, 'paddingBottom', undefined, 'paddingY');
    if (props.get('reserveBorder') === true) {
      // `borderWidth` on every side, or the edge `borders()` draws on that side instead.
      const border = props.get('borderWidth');
      const all = typeof border === 'number' && border > 0 ? border : 0;
      const edges = props.get('borderEdges') as UiBorderEdges | undefined;
      const side = (width: number | undefined) =>
        width !== undefined && width > 0 ? width : width === undefined ? all : 0;
      rec.paddingLeft += side(edges?.left);
      rec.paddingRight += side(edges?.right);
      rec.paddingTop += side(edges?.top);
      rec.paddingBottom += side(edges?.bottom);
    }
    const marginLeft = this.marginProp(node, 'marginLeft', leftIsStart ? 'marginStart' : 'marginEnd', 'marginX');
    const marginRight = this.marginProp(node, 'marginRight', leftIsStart ? 'marginEnd' : 'marginStart', 'marginX');
    const marginTop = this.marginProp(node, 'marginTop', undefined, 'marginY');
    const marginBottom = this.marginProp(node, 'marginBottom', undefined, 'marginY');
    rec.marginLeftAuto = marginLeft === 'auto';
    rec.marginRightAuto = marginRight === 'auto';
    rec.marginTopAuto = marginTop === 'auto';
    rec.marginBottomAuto = marginBottom === 'auto';
    rec.marginLeft = typeof marginLeft === 'number' ? marginLeft : 0;
    rec.marginRight = typeof marginRight === 'number' ? marginRight : 0;
    rec.marginTop = typeof marginTop === 'number' ? marginTop : 0;
    rec.marginBottom = typeof marginBottom === 'number' ? marginBottom : 0;
    const position = props.get('position');
    rec.absolute = position === 'absolute';
    rec.sticky = position === 'sticky';
    rec.positioned = rec.absolute || rec.sticky || position === 'relative';
    const overflow = props.get('overflow');
    // A hidden overflow that follows another node's scroll is scrolled
    // all the same, as script scrolls one in CSS; nothing else moves it.
    rec.scrollable =
      node.type === UiNodeType.ScrollView ||
      overflow === 'scroll' ||
      overflow === 'auto' ||
      (overflow === 'hidden' && scrollLeaderOf(node) !== null);
    rec.scrollsText = node.type === UiNodeType.EditableText;
    rec.hidesScrollbars = props.get('scrollbars') === 'none';
    rec.textScrollbars = rec.scrollsText && props.get('multiline') === true;
    // Only something with scrollbars asks, and there are few of them,
    // so this resolution is not on the path every box takes.
    rec.mirrored = (rec.scrollable || rec.textScrollbars) && this.startEdge(node) === 'right';
    // An editable clips like a form control: its box is a window on the
    // text, which scrolls behind it (see `measureLeaf`). Without this a
    // field narrower than its line would paint the overflow across
    // whatever sits beside it.
    // A text asked for `textOverflow: 'clip'` is cut at its box, as CSS
    // cuts a line under `overflow: hidden; text-overflow: clip`. Left
    // out, text runs on past its box, as CSS's visible overflow does.
    rec.clips =
      rec.scrollable ||
      overflow === 'hidden' ||
      node.type === UiNodeType.EditableText ||
      props.get('textOverflow') === 'clip';
    const insetH = this.lengthProp(node, 'inset', base.width);
    const insetV = this.lengthProp(node, 'inset', base.height);
    rec.top = this.lengthProp(node, 'top', base.height) ?? insetV;
    rec.right = this.lengthProp(node, 'right', base.width) ?? insetH;
    rec.bottom = this.lengthProp(node, 'bottom', base.height) ?? insetV;
    rec.left = this.lengthProp(node, 'left', base.width) ?? insetH;
    rec.zIndex = this.numberProp(node, 'zIndex') ?? 0;
    this.setLifted(node, rec, node.properties.get('lift') === true);
    if (rec.lifted) {
      // A record carried through a full pass may say lifted already, so
      // `setLifted` did nothing, and the set it belongs in was cleared.
      this.liftedNodes.add(node);
    }
    rec.liftBoundary = node.properties.get('liftBoundary') === true;
    const ratio = this.numberProp(node, 'aspectRatio');
    rec.aspectRatio = ratio !== undefined && ratio > 0 ? ratio : undefined;
    rec.propsFromNodeAlone =
      !hasLogicalSpacing(props) && !this.spaceNamed && !rec.scrollable && !rec.textScrollbars && overflow !== 'hidden';
  }

  /**
   * Sizes with a fixed width:height ratio (CSS `aspect-ratio`). The
   * axis the parent or an explicit size decided drives the other; when
   * neither is decided the content's width does.
   */
  /**
   * A definite axis handed across the ratio before the children are
   * measured, as CSS's `aspect-ratio` does: a box 160 wide at 16/9 is
   * 90 high for its children too, so one at 100% height fills it and
   * a flex child shares 90, where they saw no definite height and were
   * 0 high. The handed axis stays within what the node allows on it
   * (its own minimum and maximum, folded in already). An axis already
   * definite on both sides is left alone. Part of the node's effective
   * constraints, so measuring, placing and `explain` agree.
   */
  private transferredByRatio(effective: Constraints, ratio: number): Constraints {
    const tightWidth = effective.minWidth === effective.maxWidth && Number.isFinite(effective.maxWidth);
    const tightHeight = effective.minHeight === effective.maxHeight && Number.isFinite(effective.maxHeight);
    if (tightWidth && !tightHeight) {
      const height = this.clamp(effective.minWidth / ratio, effective.minHeight, effective.maxHeight);
      return new Constraints(effective.minWidth, effective.maxWidth, height, height);
    }
    if (tightHeight && !tightWidth) {
      const width = this.clamp(effective.minHeight * ratio, effective.minWidth, effective.maxWidth);
      return new Constraints(width, width, effective.minHeight, effective.maxHeight);
    }
    return effective;
  }

  private applyAspectRatio(size: Size, ratio: number, effective: Constraints): Size {
    const tightWidth = effective.minWidth === effective.maxWidth;
    const tightHeight = effective.minHeight === effective.maxHeight;
    if (tightWidth && !tightHeight) {
      return { width: size.width, height: effective.minWidth / ratio };
    }
    if (tightHeight && !tightWidth) {
      return { width: effective.minHeight * ratio, height: size.height };
    }
    if (!tightWidth && !tightHeight) {
      if (size.width > 0) {
        return { width: size.width, height: size.width / ratio };
      }
      if (size.height > 0) {
        return { width: size.height * ratio, height: size.height };
      }
    }
    return size;
  }

  /** The percentage base for a root: the viewport where it is bounded. */
  private rootPercentBase(constraints: Constraints): { width: number | undefined; height: number | undefined } {
    return {
      width: constraints.hasBoundedWidth() ? constraints.maxWidth : undefined,
      height: constraints.hasBoundedHeight() ? constraints.maxHeight : undefined
    };
  }

  /**
   * What a flex container's items resolve their percentages against: its
   * content box, on each axis that is definite. Not for a `pageScroll`
   * view's `surfaceContent` box, which grows along the view to fit what
   * it holds: measured, it has no height; placed, its height is its items',
   * and a `minHeight: percent(100)` item would grow it on every pass.
   * Its items take the view's content box (the base the box was measured
   * under, less the view's padding, which the box carries), as they do as
   * the children of a view without `pageScroll`.
   */
  private itemPercentBase(
    node: UiNode,
    rec: LayoutRecord | null,
    content: Constraints,
    row: boolean
  ): { mainBase: number | undefined; crossBase: number | undefined } {
    let width = this.definiteAxis(content, 'width');
    let height = this.definiteAxis(content, 'height');
    if (node.properties.get('surfaceContent') === true) {
      const box = rec ?? this.record(node);
      width =
        box.lastBaseWidth === undefined
          ? undefined
          : Math.max(0, box.lastBaseWidth - box.paddingLeft - box.paddingRight);
      height =
        box.lastBaseHeight === undefined
          ? undefined
          : Math.max(0, box.lastBaseHeight - box.paddingTop - box.paddingBottom);
    }
    return row ? { mainBase: width, crossBase: height } : { mainBase: height, crossBase: width };
  }

  /** A content-box axis that is definite (tight), else undefined. */
  private definiteAxis(content: Constraints, axis: 'width' | 'height'): number | undefined {
    if (axis === 'width') {
      return isFinite(content.maxWidth) && content.minWidth === content.maxWidth ? content.maxWidth : undefined;
    }
    return isFinite(content.maxHeight) && content.minHeight === content.maxHeight ? content.maxHeight : undefined;
  }

  /**
   * The constraints a node sizes itself under: the parent's, combined
   * with its own size properties.
   *
   * Per axis: a tight parent constraint is authoritative and the node's
   * own properties are ignored (the parent has flexed or stretched it).
   * Otherwise an explicit size, clamped by the node's own min/max,
   * makes the axis tight even when it exceeds the parent's bound — the
   * node overflows rather than being squeezed. Without an explicit
   * size the bounds intersect, and the parent's max is the available
   * space content lays out against.
   *
   * `rec` is the node's record when its properties have just been
   * folded onto it against the same percentage base, and undefined
   * when they have not. It is only an optimisation: the four minimums
   * and maximums this needs are the four `resolveLayoutProps` has
   * already resolved from the same properties against the same base
   * (`minWidth` resolves through `lengthPropOrAuto`, whose `'auto'`
   * lands on the record as zero exactly as `?? 0` does here), so
   * passing the record turns six length resolutions per measured node
   * into two. A pass over the benchmark list did 173,018 of them and
   * 66,006 were these four.
   *
   * The one caller that passes undefined is `explain`, which reads a
   * record it did not resolve, under a percentage base it worked out
   * for itself; it asks the properties instead rather than trusting
   * that the two bases agree.
   */
  private effectiveConstraints(node: UiNode, constraints: Constraints, rec: LayoutRecord | undefined): Constraints {
    const base = this.percentBase;
    this.axisConstraints(
      constraints.minWidth,
      constraints.maxWidth,
      this.lengthProp(node, 'width', base.width),
      rec !== undefined ? rec.minWidth : (this.lengthProp(node, 'minWidth', base.width) ?? 0),
      rec !== undefined ? rec.maxWidth : (this.lengthProp(node, 'maxWidth', base.width) ?? Infinity)
    );
    const minWidth = this.axisMin;
    const maxWidth = this.axisMax;
    this.axisConstraints(
      constraints.minHeight,
      constraints.maxHeight,
      this.lengthProp(node, 'height', base.height),
      rec !== undefined ? rec.minHeight : (this.lengthProp(node, 'minHeight', base.height) ?? 0),
      rec !== undefined ? rec.maxHeight : (this.lengthProp(node, 'maxHeight', base.height) ?? Infinity)
    );
    const own = asks(constraints, minWidth, maxWidth, this.axisMin, this.axisMax)
      ? constraints
      : new Constraints(minWidth, maxWidth, this.axisMin, this.axisMax);
    const ratio = rec !== undefined ? rec.aspectRatio : this.numberProp(node, 'aspectRatio');
    return ratio !== undefined && ratio > 0 ? this.transferredByRatio(own, ratio) : own;
  }

  /**
   * The lower and upper bound `axisConstraints` last worked out.
   *
   * It returned them as a two-element tuple, which allocated an array
   * per axis per measured node, 22,002 of them in a pass over the
   * benchmark list. Two fields cannot be misread across a nested call
   * because there is no nested call: `axisConstraints` is arithmetic
   * over its arguments and reaches nothing that could measure anything,
   * so the only code that runs between writing these and reading them
   * is the read itself.
   */
  private axisMin = 0;
  private axisMax = 0;

  private axisConstraints(
    parentMin: number,
    parentMax: number,
    own: number | undefined,
    ownMin: number,
    ownMax: number
  ): void {
    const min = Math.max(0, ownMin);
    // Like CSS, a min bound wins over a conflicting max bound.
    const max = Math.max(min, ownMax);
    if (parentMin === parentMax) {
      // A stretched or flexed size is still clamped by the node's own
      // min/max, as CSS clamps a stretched cross size.
      const size = this.clamp(parentMin, min, max);
      this.axisMin = size;
      this.axisMax = size;
      return;
    }
    if (own !== undefined) {
      const size = this.clamp(own, min, max);
      this.axisMin = size;
      this.axisMax = size;
      return;
    }
    const lower = Math.max(parentMin, min);
    this.axisMin = lower;
    this.axisMax = Math.max(lower, Math.min(parentMax, max));
  }

  /**
   * Constraints for measuring a child of a stack or scroll container:
   * the container's available space with a zero minimum, so a tight
   * parent never forces a child to fill it. The child applies its own
   * size properties itself, in measure().
   */
  private assignBox(node: UiNode, x: number, y: number, width: number, height: number): void {
    const rec = this.record(node);
    if (rec.positioned && !rec.absolute && !rec.sticky && node !== this.layoutRoot) {
      // A relative node keeps its place in the flow and is drawn offset.
      x += rec.left ?? (rec.right !== undefined ? -rec.right : 0);
      y += rec.top ?? (rec.bottom !== undefined ? -rec.bottom : 0);
    }
    /**
     * A **sticky** node is not offset by its insets, and that is the
     * difference between the two.
     *
     * `top: 0` on a sticky header is a threshold — "do not let me go
     * above the top of the scrollport" — and not a displacement, which
     * is what CSS means by it and what `resolveStickyOffset` below
     * assumes when it computes `viewLeft + rec.left - rec.x`. Offset
     * here *and* used as a threshold there, an inset is applied twice
     * and the two errors cancel only when it is zero.
     *
     * Which is why nothing noticed: every sticky node in the framework
     * and its examples sticks at zero. The first one that did not — a
     * spreadsheet's second frozen column, which sticks at the width of
     * the gutter — was drawn one gutter too far to the right.
     */
    // Reading the reach writes only the reach, so the extent is still
    // where the node was last drawn until the branches below write it.
    const reachChanged = readPaintReach(node, rec);
    // A stack asks its children what it was itself asked, so in the same
    // box under another question they may still have moved: a text that
    // wrapped at the old width of the window.
    if (
      rec.placedUnder !== null &&
      !(
        constraintsEqual(rec.placedUnder, rec.lastConstraints) &&
        rec.placedBaseWidth === rec.lastBaseWidth &&
        rec.placedBaseHeight === rec.lastBaseHeight
      )
    ) {
      rec.placeDirty = true;
    }
    if (rec.x !== x || rec.y !== y || rec.width !== width || rec.height !== height) {
      // Before the early return below: a node moved whole is still a
      // node whose place in the layout changed.
      this.flowWrites++;
      if (!this.heldByScroll(node)) {
        this.recordMove(node, rec);
      }
      if (rec.width === width && rec.height === height && !rec.placeDirty && !rec.measureDirty && rec.placedOnce) {
        // Moved, and nothing else: its subtree is placed relative to it
        // already, so it moves by the same amount. See `shiftSubtree`.
        this.shiftSubtree(node, x - rec.x, y - rec.y);
        if (reachChanged) {
          this.updateExtent(node, rec);
        }
        return;
      }
      rec.x = x;
      rec.y = y;
      rec.width = width;
      rec.height = height;
      // Its own box and shadows for now; placing its children grows it
      // if they reach past, and an ancestor it now reaches past grows too.
      rec.extentMinX = x - rec.paintReachLeft;
      rec.extentMinY = y - rec.paintReachTop;
      rec.extentMaxX = x + width + rec.paintReachRight;
      rec.extentMaxY = y + height + rec.paintReachBottom;
      this.growExtentUp(node);
      rec.placeDirty = true;
      if (rec.positioned || node === this.layoutRoot) {
        // It may be the containing block of an absolute node further
        // down that nothing will place again; see `absoluteBlocks`.
        this.blockResized = true;
        this.resizedBlocks.add(node);
      }
      // Subtree bounds are a summary of these four numbers, so this is
      // the one place that can promise they are never stale: a box
      // written after a pass has ended, by an overlay following the
      // anchor it hangs off, invalidates them just as one written
      // inside the pass does. The version, which is a renderer's, is
      // left alone for a box inside a container scrolled this frame.
      if (!this.heldByScroll(node)) {
        this.layoutVersion++;
      }
      this.boundsMoved.add(node);
      // Anything anchored to this node was placed against the box it
      // had a moment ago and has to be placed again. A box that did not
      // move asks nothing, and a tree with no anchored node at all does
      // not even look.
      if (this.anchorDependents.size > 0) {
        const dependents = this.anchorDependents.get(node);
        if (dependents !== undefined) {
          for (const dependent of dependents) {
            this.movedAnchored.add(dependent);
          }
        }
      }
    } else if (reachChanged) {
      // Same box, new shadows, which may reach less far than the old.
      if (rec.placedOnce) {
        this.recordMove(node, rec);
      }
      this.updateExtent(node, rec);
    }
  }

  /**
   * A frame repainted the node, perhaps with new shadows. A shadow lays
   * nothing out, so no pass would otherwise notice that the node now
   * paints further out, or less far, than its extent says.
   */
  private refreshPaintReach(node: UiNode): void {
    const rec = this.records.get(node);
    if (rec === undefined) {
      return;
    }
    // Reading the reach writes only the reach. A shadow that shrank was
    // drawn past where the node now reaches, so its extent as it stands
    // is noted before it is written again.
    if (readPaintReach(node, rec)) {
      if (rec.placedOnce) {
        this.recordMove(node, rec);
      }
      this.updateExtent(node, rec);
    }
  }

  /**
   * Moves a laid-out subtree by (dx, dy) without placing it again.
   *
   * Boxes are absolute, so a block inserted at the top of a long
   * document moved every box below it, and each one that moved was
   * placed again: its children re-measured (memo hits) and re-assigned,
   * all the way down. An Enter in a 5,000-line document placed 9,572
   * nodes and cost 18 ms of layout. A subtree that moved without
   * changing size, with nothing inside it waiting to be laid out, is
   * placed relative to itself already, so every box in it moves by the
   * same amount, which is one addition per node.
   *
   * Two kinds of node don't move with it. An absolutely positioned
   * descendant whose containing block is outside the subtree is placed
   * against that block, which didn't move. An anchored one is placed
   * against its anchor, and is placed again (`movedAnchored`) when its
   * anchor is one of the boxes that moved.
   */
  /**
   * A node's paint extent, once its children are placed: its box and its
   * own shadows, grown by each child's (a clipping child's box, since nothing paints past
   * it; anything else's extent). Then carried up, since an ancestor that
   * wasn't placed this pass still needs to hear.
   */
  private updateExtent(node: UiNode, rec: LayoutRecord): void {
    rec.extentMinX = rec.x - rec.paintReachLeft;
    rec.extentMinY = rec.y - rec.paintReachTop;
    rec.extentMaxX = rec.x + rec.width + rec.paintReachRight;
    rec.extentMaxY = rec.y + rec.height + rec.paintReachBottom;
    if (!rec.clips) {
      const visit = (parent: UiNode): void => {
        for (let child = parent.firstChild; child !== null; child = child.nextSibling) {
          if (child.type === UiNodeType.Fragment) {
            visit(child);
            continue;
          }
          const cRec = this.records.get(child);
          if (cRec !== undefined) {
            growExtent(rec, cRec, child);
          }
        }
      };
      visit(node);
    }
    this.growExtentUp(node);
  }

  /**
   * Grows each ancestor's extent to cover a node's, up to the first
   * that clips or already covers it, which is at once in the usual case.
   * An incremental pass doesn't place the ancestors of the subtree it
   * laid out, so this is how they hear that something under them moved
   * past them.
   */
  private growExtentUp(node: UiNode): void {
    let current = node;
    let rec = this.records.get(current);
    while (rec !== undefined) {
      let parent = current.parent;
      while (parent !== null && parent.type === UiNodeType.Fragment) {
        parent = parent.parent;
      }
      const parentRec = parent === null ? undefined : this.records.get(parent);
      if (parent === null || parentRec === undefined || parentRec.clips || !growExtent(parentRec, rec, current)) {
        return;
      }
      current = parent;
      rec = parentRec;
    }
  }

  private shiftSubtree(node: UiNode, dx: number, dy: number): void {
    this.stats.shifted++;
    this.flowWrites++;
    if (!this.heldByScroll(node)) {
      this.layoutVersion++;
      this.recordMove(node, this.record(node));
    }
    this.boundsShifted.add(node);
    // Absolute nodes left where they were, whose ancestors' extents just
    // moved away from them.
    let stayed: UiNode[] | undefined;
    const stack: [UiNode, boolean][] = [[node, false]];
    while (stack.length > 0) {
      const [current, inside] = stack.pop()!;
      const rec = this.records.get(current);
      if (rec !== undefined && current !== node && rec.absolute) {
        if (current.properties.get('anchor') !== undefined && current.properties.get('anchor') !== null) {
          (stayed ??= []).push(current);
          continue;
        }
        if (!inside) {
          (stayed ??= []).push(current);
          continue;
        }
      }
      if (rec !== undefined) {
        rec.x += dx;
        rec.y += dy;
        rec.extentMinX += dx;
        rec.extentMinY += dy;
        rec.extentMaxX += dx;
        rec.extentMaxY += dy;
        if (this.anchorDependents.size > 0) {
          const dependents = this.anchorDependents.get(current);
          if (dependents !== undefined) {
            for (const dependent of dependents) {
              this.movedAnchored.add(dependent);
            }
          }
        }
      }
      // A positioned node is the containing block of the absolute
      // nodes under it, and it is moving with the rest.
      const contains = inside || (rec !== undefined && rec.positioned);
      for (let child = current.firstChild; child !== null; child = child.nextSibling) {
        stack.push([child, contains]);
      }
    }
    this.growExtentUp(node);
    for (const left of stayed ?? []) {
      this.growExtentUp(left);
    }
  }

  private scrollDirection(node: UiNode): FlexDirection {
    return parseFlexDirection(node.properties.get('direction')) ?? FlexDirection.Column;
  }

  /**
   * Iterates over a node's in-flow children, transparently expanding
   * Fragment anchors so their children participate in layout as if
   * they were direct children of the parent. Absolutely positioned
   * children are skipped: they take no space and are placed separately.
   *
   * The two questions are asked inline here and in the two iterators
   * below rather than through named predicates, which read better. A
   * pass over the benchmark list asked the pair 80,002 times, 48,000
   * of them from these three loops, and the profile put the two at
   * 5.4% of the pass between them. The callback differs at every call
   * site, so nothing about this loop is inlined into anything, and a
   * predicate call per child per iterator is a real fraction of a walk
   * that does very little else. The absolute test had no caller
   * outside these loops and is gone; `isFragment` stayed, because
   * everywhere else it is asked once for a node rather than once per
   * sibling.
   */
  private forEachLayoutChild(node: UiNode, callback: (child: UiNode) => void): void {
    for (let child = node.firstChild; child !== null; child = child.nextSibling) {
      if (child.type === UiNodeType.Fragment) {
        this.forEachLayoutChild(child, callback);
      } else if (child.properties.get('position') !== 'absolute') {
        callback(child);
      }
    }
  }

  /** The absolutely positioned children, fragments expanded. */
  private forEachAbsoluteChild(node: UiNode, callback: (child: UiNode) => void): void {
    for (let child = node.firstChild; child !== null; child = child.nextSibling) {
      if (child.type === UiNodeType.Fragment) {
        this.forEachAbsoluteChild(child, callback);
      } else if (child.properties.get('position') === 'absolute') {
        callback(child);
      }
    }
  }

  /** Every child, in flow or not, fragments expanded, in tree order. */
  private forEachChild(node: UiNode, callback: (child: UiNode) => void): void {
    for (let child = node.firstChild; child !== null; child = child.nextSibling) {
      if (child.type === UiNodeType.Fragment) {
        this.forEachChild(child, callback);
      } else {
        callback(child);
      }
    }
  }

  private isFragment(node: UiNode): boolean {
    return node.type === UiNodeType.Fragment;
  }

  /**
   * Records whether a node is lifted, keeping the index in step.
   *
   * The set is the index and the record field is the answer to "is
   * this one lifted", because the renderers ask that of every node
   * they walk and a set lookup per node per frame is a cost the walk
   * does not need to pay.
   */
  private setLifted(node: UiNode, rec: LayoutRecord, lifted: boolean): void {
    if (rec.lifted === lifted) {
      return;
    }
    rec.lifted = lifted;
    if (lifted) {
      this.liftedNodes.add(node);
    } else {
      this.liftedNodes.delete(node);
    }
  }

  /**
   * The nodes painted in the top layer, in the order they were lifted.
   *
   * Hit testing tries them last-first, so the most recently lifted
   * wins a point two of them cover. Two lifted elements overlapping at
   * all is already unusual: this exists so a morph can escape a clip,
   * and one thing morphs at a time.
   */
  get lifted(): ReadonlySet<UiNode> {
    return this.liftedNodes;
  }

  /** Whether a padding or margin read since this was cleared is a step's name, which another theme gives other pixels. */
  private spaceNamed = false;

  /** A padding or margin in pixels, noting one read from the theme: see `spaceNamed`. */
  private spaceOf(node: UiNode, value: unknown): number | undefined {
    this.spaceNamed ||= typeof value === 'string';
    return resolveSpacingValue(node, value);
  }

  /** A gap: a number, or a step of the theme's spacing scale by its name. */
  private spaceProp(node: UiNode, property: string): number | undefined {
    const value = node.properties.get(property);
    return value === undefined ? undefined : resolveSpacingValue(node, value);
  }

  private numberProp(node: UiNode, property: string): number | undefined {
    const value = node.properties.get(property);
    if (typeof value === 'number' && Number.isFinite(value)) {
      return value;
    }
    return undefined;
  }

  /**
   * A length property in pixels; percentages resolve against `base`.
   *
   * The two cases answered here rather than in `resolveLength` are the
   * two a tree is almost entirely made of: a property nobody set, and
   * a plain number of pixels. A pass over the benchmark list asks this
   * 129,014 times and never once reaches a percentage or an `auto`,
   * because an application writes its sizes as numbers and only
   * reaches for a tagged length where it means one. So the call, its
   * default argument and its chain of type tests were most of what
   * every resolution cost. Anything that is not a finite number still
   * goes to `resolveLength`, which is where the rules and the errors
   * live.
   */
  private lengthProp(node: UiNode, property: string, base: number | undefined): number | undefined {
    const raw = node.properties.get(property);
    if (raw === undefined) {
      return undefined;
    }
    if (typeof raw === 'number' && Number.isFinite(raw)) {
      return raw;
    }
    const value = this.lengthOrNothing(node, raw, base, property, false);
    return value === 'auto' ? undefined : value;
  }

  private lengthPropOrAuto(node: UiNode, property: string, base: number | undefined): number | undefined | 'auto' {
    const raw = node.properties.get(property);
    if (raw === undefined) {
      return undefined;
    }
    if (typeof raw === 'number' && Number.isFinite(raw)) {
      return raw;
    }
    return this.lengthOrNothing(node, raw, base, property, true);
  }

  /**
   * A length, or nothing when the value cannot be one. A plain value
   * that cannot is refused when it is written (each length property's
   * `validate`); one that arrives bound, from an Observable, is caught
   * here. Throwing here abandoned the frame, and with it every other
   * element: one mock's `width: '100%'` stopped a whole design editor
   * drawing. So it is said, once for the node and property, and the
   * element is laid out as if the property were not set.
   */
  private lengthOrNothing(
    node: UiNode,
    raw: unknown,
    base: number | undefined,
    property: string,
    keepAuto: boolean
  ): number | undefined | 'auto' {
    try {
      return resolveLength(raw, base, property, keepAuto);
    } catch (error) {
      const said = refusedLengths.get(node) ?? new Set<string>();
      if (!said.has(property)) {
        said.add(property);
        refusedLengths.set(node, said);
        console.error(`[gesso] ${(error as Error).message} On node '${node.id}'; laid out as if it were not set.`);
      }
      return undefined;
    }
  }

  /**
   * A margin side: the side's own value, else the logical side that
   * resolved to it, else its axis, else the shorthand; may be auto.
   */
  private marginProp(node: UiNode, side: string, logical: string | undefined, axis: string): number | 'auto' {
    const props = node.properties;
    const value =
      props.get(side) ??
      (logical !== undefined ? props.get(logical) : undefined) ??
      props.get(axis) ??
      props.get('margin');
    if (value === undefined) {
      return 0;
    }
    if (typeof value === 'number' && Number.isFinite(value)) {
      return value;
    }
    if (typeof value === 'string' && value !== 'auto') {
      return this.spaceOf(node, value) ?? 0;
    }
    try {
      return resolveLength(value, undefined, side, true) ?? 0;
    } catch (error) {
      // As lengthOrNothing does, without the node to say it once by:
      // a margin is refused when it is written, so only a bound one gets here.
      console.error(`[gesso] ${(error as Error).message} Laid out as 0.`);
      return 0;
    }
  }

  /** Where a text's `fitText.group` is shared: the nearest node above it with `fitTextScope`, or the whole tree. */
  private fitScopeOf(node: UiNode): UiNode | null {
    for (let at = node.parent; at !== null; at = at.parent) {
      if (at.properties.get('fitTextScope') === true) {
        return at;
      }
    }
    return null;
  }

  private textWrapProp(node: UiNode): TextWrap | undefined {
    const value = node.properties.get('textWrap');
    if (value === 'none' || value === 'nowrap') {
      return 'none';
    }
    if (value === 'char' || value === 'word' || value === 'break-word' || value === 'anywhere') {
      return value;
    }
    return defaultEditableTextWrap(node);
  }

  private textOverflowProp(node: UiNode): TextOverflow | undefined {
    const value = node.properties.get('textOverflow');
    return value === 'ellipsis' ? 'ellipsis' : undefined;
  }

  /**
   * A padding side: the side's own value, else the logical side that
   * resolved to it, else its axis, else the shorthand.
   *
   * Four steps rather than the two it began with: `paddingX` added
   * one and `paddingStart` added another. Most specific wins, as in
   * CSS, so `padding={8} paddingX={16} paddingLeft={0}` is 0 left, 16
   * right, 8 top and bottom, and a physical side beats the logical one
   * that landed on the same edge. `props.get` on a name nothing wrote
   * costs a miss on a Map, and the horizontal sides are the only ones
   * that pay for the logical step at all.
   */
  private spacingProp(node: UiNode, side: string, logical: string | undefined, axis: string): number {
    const props = node.properties;
    const explicit = props.get(side);
    if (explicit !== undefined) {
      return this.spaceOf(node, explicit) ?? 0;
    }
    if (logical !== undefined) {
      const onEdge = props.get(logical);
      if (onEdge !== undefined) {
        return this.spaceOf(node, onEdge) ?? 0;
      }
    }
    const onAxis = props.get(axis);
    if (onAxis !== undefined) {
      return this.spaceOf(node, onAxis) ?? 0;
    }
    const shorthand = props.get('padding');
    if (shorthand !== undefined) {
      return this.spaceOf(node, shorthand) ?? 0;
    }
    return 0;
  }

  /**
   * Which physical edge `start` means for a node: the left, unless it
   * reads right to left.
   *
   * `textDirection` is inherited, so a subtree under one `rtl` mirrors
   * without every box in it repeating the fact. That is the same
   * property a Row's main axis already reverses on, which is what
   * makes the mirroring one decision rather than two that can
   * disagree.
   */
  private startEdge(node: UiNode): 'left' | 'right' {
    return resolveString(node, 'textDirection') === 'rtl' ? 'right' : 'left';
  }

  private clamp(value: number, min: number, max: number): number {
    return Math.min(Math.max(value, min), max);
  }
}

/**
 * The length properties that resolve against each axis of the
 * percentage base. `flexBasis` and `inset` are in both: which axis a
 * basis is on is the parent's direction, and an inset is all four
 * sides.
 */
const WIDTH_RELATIVE = ['width', 'minWidth', 'maxWidth', 'left', 'right', 'inset', 'flexBasis'] as const;
const HEIGHT_RELATIVE = ['height', 'minHeight', 'maxHeight', 'top', 'bottom', 'inset', 'flexBasis'] as const;

/** Whether any of these lengths on a node is a percentage. */
function hasPercentLength(props: ReadonlyMap<string, unknown>, names: readonly string[]): boolean {
  for (const name of names) {
    if (isPercentLength(props.get(name))) {
      return true;
    }
  }
  return false;
}

/**
 * How many changed nodes the subtree bounds are filled in again from,
 * one walk up from each, at the least, before one walk of the whole tree
 * is the cheaper way: a resize or a new route writes every box. Past
 * this, the share of the tree in `WHOLE_BOUNDS_SHARE` decides; a fixed
 * 2,000 was passed by every step of a zoom that scaled 1,800 names on a
 * board of 100,000 nodes, and each step walked all of them.
 */
const WHOLE_BOUNDS_REFILL = 2000;
/** The part of the tree, changed, past which filling it all in is cheaper; see `WHOLE_BOUNDS_REFILL`. */
const WHOLE_BOUNDS_SHARE = 1 / 8;

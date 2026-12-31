import type { UiEditingGroup } from '../editing/UiEditingGroup';
import type { UiTextInput } from '../editing/UiTextInput';
import { DirtyFlags } from '../graph/DirtyFlags';
import { UiEnvironmentKeys } from '../environment/UiEnvironmentKeys';
import type { UiContainerSize } from '../environment/UiContainerSize';
import type { UiInsetSource } from '../environment/UiInsets';
import type { UiPointer } from '../environment/UiPointer';
import { defineProperty, type UiPropertyDefinition } from './UiPropertyDefinition';
import type { UiEnvironmentKey, UiProvision } from '../environment/UiEnvironmentKey';
import { UiBasicColors, colorValuesEqual } from './UiColor';
import { UiBorderRadiuses, borderRadiusValuesEqual } from './UiBorderRadius';
import type { UiBorderEdges, UiBorderStyle } from './UiBorderStyle';
import type { UiBoxShadows, UiTextShadow } from './UiBoxShadow';
import { boxShadowValuesEqual, textShadowValuesEqual } from './UiBoxShadow';
import type { UiGradient } from './UiGradient';
import { gradientsEqual, validateGradient } from './UiGradient';
import type { UiTransform } from './UiTransform';
import { transform, transformsEqual } from './UiTransform';
import { fitTextEqual, type UiFitText } from './UiFitText';
import type { UiPaint, UiPath } from '../rendering/PaintSurface';
import { paintValuesEqual, pathValuesEqual } from '../rendering/PaintSurface';
import type {
  UiFontKerning,
  UiFontStretch,
  UiFontStyle,
  UiFontVariant,
  UiFontVariantNumeric,
  UiTextDecoration,
  UiTextDecorationStyle,
  UiTextSpan,
  UiTextStyle
} from './UiTextStyle';
import { defaultTextStyle, spansDifferOnlyInPaint, textSpansEqual } from './UiTextStyle';
import type { UiVisualStateSet } from './UiVisualState';
import type { UiLayoutProtocol } from '../layout/CustomLayout';
import { lengthProblem, type UiLength, type UiTrackSize } from '../layout/UiLength';
import type { UiNode } from '../graph/UiNode';
import type { UiTheme } from '../environment/UiTheme';
import type { UiTypographyRole } from '../environment/UiTypography';
import type { UiImage } from './UiImage';
import type { UiVideoSurface } from './UiVideo';
import type { UiVirtualWindow } from '../composition/UiVirtualWindow';
import type { UiVirtualSheet } from '../composition/UiVirtualSheet';
import type { EditableTextModel } from '../editing/EditableTextModel';
import type {
  UiAlignment,
  UiBorderRadiusValue,
  UiColorValue,
  UiContentDistribution,
  UiCursor,
  UiDirection,
  UiFlexWrap,
  UiFontWeight,
  UiGridAutoFlow,
  UiHitSlop,
  UiObjectFit,
  UiObjectPosition,
  UiOverflow,
  UiPlacement,
  UiPointerEvents,
  UiPosition,
  UiSelfAlignment,
  UiSubgridAxis,
  UiTextAlign,
  UiTextDirection,
  UiHyphensValue,
  UiMarginValue,
  UiSpacingValue,
  UiTextOverflowValue,
  UiTextWrapValue,
  UiVerticalAlign
} from './UiPropertyValues';
import { hitSlopsEqual, validateSubgrid } from './UiPropertyValues';
import { defaultVisualState, visualStatesEqual } from './UiVisualState';
import type { UiRole, UiSemanticStates } from './UiSemantics';
import { statesEqual, validateRole, validateStates } from './UiSemantics';
import type { UiAutocomplete, UiLiveRegion, UiOrientation } from './UiSemantics';

/** The on-screen keyboards a field can ask for; HTML's `inputmode` values. */
export type UiInputMode = 'text' | 'numeric' | 'decimal' | 'email' | 'tel' | 'url' | 'search' | 'none';

/**
 * When a subtree is held (`holdUnseen`): out of view, or, with
 * `belowScale`, also when drawn smaller than that share of its size.
 * `margin` is how far outside the view, in screen pixels, still counts
 * as in it, so a pan reaches it already caught up; 0 by default.
 *
 * `onChange` is told where it stands (`UiHoldState`) once it is first
 * laid out, `seen` included, and each time that changes, after the frame
 * that decided it is drawn: for an app that frees what it holds no one
 * can see and builds it again once someone can (see `keepPicture`).
 * Another `onChange` given to the same node is told too, though where
 * it stands did not change: it has not heard yet.
 */
export type UiHoldUnseen =
  | true
  | {
      readonly belowScale?: number;
      readonly margin?: number;
      readonly onChange?: (state: UiHoldState) => void;
      /**
       * False to be told where it stands without
       * being held, as when an app wants a subtree it has just built drawn
       * once before it may be held. True when left out.
       */
      readonly hold?: boolean;
    };

/**
 * Where a `holdUnseen` subtree stands: `seen`, let go; `small`, held,
 * in view (within its margin) but drawn smaller than `belowScale`, so
 * what it shows is drawn; `away`, held, out of view, so it is not.
 */
export type UiHoldState = 'seen' | 'small' | 'away';

/**
 * What the renderer keeps of a `rasterize`
 * subtree (see `pictureListener`). `current`: pixels drawn since the subtree
 * last changed, so they show it as it is now, with every picture in it
 * landed (\`mediaLoadingNodes\`). `outdated`: pixels kept, but the subtree
 * changed since they were drawn, a picture in it is still on its way, or
 * none were drawn yet.
 * `gone`: no pixels kept at all, as before the first draw, or after the
 * renderer let them go (fonts changed, the surface was lost, or it was
 * not drawn for long). A `keepPicture` subtree that is told `gone` shows
 * nothing it kept: it is drawn again as it is now.
 */
export type UiPictureState = 'current' | 'outdated' | 'gone';

/**
 * The outline the page draws round what is under the pointer in a
 * `surfaceHover` subtree: its colour, and its width in screen pixels
 * (1 when left out), drawn inside the box.
 */
export interface UiSurfaceHover {
  readonly color: UiColorValue;
  readonly width?: number;
}

const L = DirtyFlags.Layout;
const P = DirtyFlags.Paint;
const C = DirtyFlags.Content;
const T = DirtyFlags.Transform;
const E = DirtyFlags.Environment;
const S = DirtyFlags.Semantics;

// ---------------------------------------------------------------------------
// Layout
// ---------------------------------------------------------------------------

/** A length property's check, run when a plain value is written: see `lengthProblem`. */
function lengthValidator(property: string): (value: unknown) => string | undefined {
  return value => lengthProblem(value, property);
}

/** A margin's check: a length, or what may be a step of the theme's scale, which only the node's theme can say. */
function marginValidator(property: string): (value: unknown) => string | undefined {
  return value =>
    typeof value === 'string' && /^[A-Za-z][\w-]*$/.test(value) ? undefined : lengthProblem(value, property);
}

const NO_TEXT_SHADOWS: readonly UiTextShadow[] = [];

export const UiProperties = {
  width: defineProperty<UiLength | undefined>({
    name: 'width',
    validate: lengthValidator('width'),
    defaultValue: undefined,
    inherited: false,
    affects: L
  }),

  height: defineProperty<UiLength | undefined>({
    name: 'height',
    validate: lengthValidator('height'),
    defaultValue: undefined,
    inherited: false,
    affects: L
  }),

  minWidth: defineProperty<UiLength | undefined>({
    name: 'minWidth',
    validate: lengthValidator('minWidth'),
    defaultValue: undefined,
    inherited: false,
    affects: L
  }),

  maxWidth: defineProperty<UiLength | undefined>({
    name: 'maxWidth',
    validate: lengthValidator('maxWidth'),
    defaultValue: undefined,
    inherited: false,
    affects: L
  }),

  minHeight: defineProperty<UiLength | undefined>({
    name: 'minHeight',
    validate: lengthValidator('minHeight'),
    defaultValue: undefined,
    inherited: false,
    affects: L
  }),

  maxHeight: defineProperty<UiLength | undefined>({
    name: 'maxHeight',
    validate: lengthValidator('maxHeight'),
    defaultValue: undefined,
    inherited: false,
    affects: L
  }),

  /**
   * Space inside the box, on all four sides.
   *
   * A single number, and deliberately not a tuple or an object: see
   * `paddingX` below.
   */
  padding: defineProperty<UiSpacingValue | undefined>({
    name: 'padding',
    defaultValue: undefined,
    inherited: false,
    affects: L
  }),

  /**
   * Space inside the box, left and right.
   *
   * The idiom the documentation teaches for a box that is padded more
   * on one axis than the other, which is nearly every box: a card, a
   * row, a button, a header. It resolves between `padding` and the
   * four sides, so `paddingX={16} paddingTop={10}` says what it looks
   * like it says.
   *
   * The four sides stay, because an inset on one edge alone is a thing
   * boxes really need and no axis can express it. What the docs stop
   * teaching is the *pair*: `paddingLeft` and `paddingRight` set to the
   * same number is `paddingX`, and Segue wrote that pair fifty-six
   * times.
   */
  paddingX: defineProperty<UiSpacingValue | undefined>({
    name: 'paddingX',
    defaultValue: undefined,
    inherited: false,
    affects: L
  }),

  /** Space inside the box, top and bottom. See `paddingX`. */
  paddingY: defineProperty<UiSpacingValue | undefined>({
    name: 'paddingY',
    defaultValue: undefined,
    inherited: false,
    affects: L
  }),

  paddingTop: defineProperty<UiSpacingValue | undefined>({
    name: 'paddingTop',
    defaultValue: undefined,
    inherited: false,
    affects: L
  }),

  paddingRight: defineProperty<UiSpacingValue | undefined>({
    name: 'paddingRight',
    defaultValue: undefined,
    inherited: false,
    affects: L
  }),

  paddingBottom: defineProperty<UiSpacingValue | undefined>({
    name: 'paddingBottom',
    defaultValue: undefined,
    inherited: false,
    affects: L
  }),

  paddingLeft: defineProperty<UiSpacingValue | undefined>({
    name: 'paddingLeft',
    defaultValue: undefined,
    inherited: false,
    affects: L
  }),

  /**
   * Space inside the box on the edge the reading starts at: the left
   * under `textDirection="ltr"`, the right under `"rtl"`.
   *
   * The idiom the documentation teaches for a single horizontal edge,
   * in place of `paddingLeft` and `paddingRight`. Nearly every inset a
   * screen names on one edge is logical rather than physical: the space
   * before a leading icon, the indent of a nested row, the gutter a
   * list keeps against the side it starts at. Written physically, all
   * three are wrong the moment the application runs in Arabic, and
   * the mirroring cannot fix them because
   * nothing marks them as the edge that should move.
   *
   * `paddingLeft` and `paddingRight` stay, and are still the answer for
   * an edge that is genuinely physical: a gutter kept clear of an
   * overlay scrollbar sits on the same side in both directions. They
   * also win over the logical pair when both are given, because a
   * physical name is the more specific statement of the two. The
   * resolution order in full is side, then logical side, then axis,
   * then the shorthand. Same rule as the token layer
   * sets: most specific wins, and the docs teach one of them.
   */
  paddingStart: defineProperty<UiSpacingValue | undefined>({
    name: 'paddingStart',
    defaultValue: undefined,
    inherited: false,
    affects: L
  }),

  /** Space inside the box on the edge the reading ends at. See `paddingStart`. */
  paddingEnd: defineProperty<UiSpacingValue | undefined>({
    name: 'paddingEnd',
    defaultValue: undefined,
    inherited: false,
    affects: L
  }),

  margin: defineProperty<UiMarginValue | undefined>({
    name: 'margin',
    validate: marginValidator('margin'),
    defaultValue: undefined,
    inherited: false,
    affects: L
  }),

  /** Space outside the box, left and right. See `paddingX`. */
  marginX: defineProperty<UiMarginValue | undefined>({
    name: 'marginX',
    validate: marginValidator('marginX'),
    defaultValue: undefined,
    inherited: false,
    affects: L
  }),

  /** Space outside the box, top and bottom. See `paddingX`. */
  marginY: defineProperty<UiMarginValue | undefined>({
    name: 'marginY',
    validate: marginValidator('marginY'),
    defaultValue: undefined,
    inherited: false,
    affects: L
  }),

  marginTop: defineProperty<UiMarginValue | undefined>({
    name: 'marginTop',
    validate: marginValidator('marginTop'),
    defaultValue: undefined,
    inherited: false,
    affects: L
  }),

  marginRight: defineProperty<UiMarginValue | undefined>({
    name: 'marginRight',
    validate: marginValidator('marginRight'),
    defaultValue: undefined,
    inherited: false,
    affects: L
  }),

  marginBottom: defineProperty<UiMarginValue | undefined>({
    name: 'marginBottom',
    validate: marginValidator('marginBottom'),
    defaultValue: undefined,
    inherited: false,
    affects: L
  }),

  marginLeft: defineProperty<UiMarginValue | undefined>({
    name: 'marginLeft',
    validate: marginValidator('marginLeft'),
    defaultValue: undefined,
    inherited: false,
    affects: L
  }),

  /** Space outside the box on the edge the reading starts at. See `paddingStart`. */
  marginStart: defineProperty<UiMarginValue | undefined>({
    name: 'marginStart',
    validate: marginValidator('marginStart'),
    defaultValue: undefined,
    inherited: false,
    affects: L
  }),

  /** Space outside the box on the edge the reading ends at. See `paddingStart`. */
  marginEnd: defineProperty<UiMarginValue | undefined>({
    name: 'marginEnd',
    validate: marginValidator('marginEnd'),
    defaultValue: undefined,
    inherited: false,
    affects: L
  }),

  gap: defineProperty<UiSpacingValue | undefined>({
    name: 'gap',
    defaultValue: undefined,
    inherited: false,
    affects: L
  }),

  /** Gap between rows (lines of a wrapping row, items of a column). */
  rowGap: defineProperty<UiSpacingValue | undefined>({
    name: 'rowGap',
    defaultValue: undefined,
    inherited: false,
    affects: L
  }),

  /** Gap between columns (items of a row, lines of a wrapping column). */
  columnGap: defineProperty<UiSpacingValue | undefined>({
    name: 'columnGap',
    defaultValue: undefined,
    inherited: false,
    affects: L
  }),

  /** `flex: n` — grow n, shrink 1, basis 0, as in CSS. */
  flex: defineProperty<number | undefined>({
    name: 'flex',
    defaultValue: undefined,
    inherited: false,
    affects: L
  }),

  /** 'nowrap' (default), 'wrap' or 'wrap-reverse'. */
  flexWrap: defineProperty<UiFlexWrap | undefined>({
    name: 'flexWrap',
    defaultValue: undefined,
    inherited: false,
    affects: L
  }),

  /**
   * How a wrapping container distributes its lines along the cross
   * axis: 'stretch' (default), 'start', 'center', 'end',
   * 'space-between', 'space-around', 'space-evenly'.
   */
  alignContent: defineProperty<UiContentDistribution | undefined>({
    name: 'alignContent',
    defaultValue: undefined,
    inherited: false,
    affects: L
  }),

  // -------------------------------------------------------------------------
  // Grid
  // -------------------------------------------------------------------------

  /** Explicit column tracks: numbers, percent(), auto, fr(), minmax(). */
  columns: defineProperty<readonly UiTrackSize[] | undefined>({
    name: 'columns',
    defaultValue: undefined,
    inherited: false,
    affects: L
  }),

  /** Explicit row tracks. Rows beyond them are implicit, sized by autoRows. */
  rows: defineProperty<readonly UiTrackSize[] | undefined>({
    name: 'rows',
    defaultValue: undefined,
    inherited: false,
    affects: L
  }),

  /** Size of implicit columns (default auto). */
  autoColumns: defineProperty<UiTrackSize | undefined>({
    name: 'autoColumns',
    defaultValue: undefined,
    inherited: false,
    affects: L
  }),

  /** Size of implicit rows (default auto). */
  autoRows: defineProperty<UiTrackSize | undefined>({
    name: 'autoRows',
    defaultValue: undefined,
    inherited: false,
    affects: L
  }),

  /**
   * A grid item that is itself a Grid takes its column tracks from the
   * span it occupies in its parent, instead of declaring its own — so a
   * table's rows line up with its header without either knowing the
   * widths. Only the column axis: a virtualized table's parent cannot
   * see the rows that are not mounted, so its row tracks are not
   * something a row could share.
   */
  subgrid: defineProperty<UiSubgridAxis | undefined>({
    name: 'subgrid',
    defaultValue: undefined,
    inherited: false,
    affects: L,
    validate: validateSubgrid
  }),

  /** 'row' (default) fills rows left to right; 'column' fills columns top to bottom. */
  autoFlow: defineProperty<UiGridAutoFlow | undefined>({
    name: 'autoFlow',
    defaultValue: undefined,
    inherited: false,
    affects: L
  }),

  /** Distribution of a grid's columns across spare width: 'stretch' (default), 'start', 'center', 'end', 'space-*'. */
  justifyContent: defineProperty<UiContentDistribution | undefined>({
    name: 'justifyContent',
    defaultValue: undefined,
    inherited: false,
    affects: L
  }),

  /** 1-based column line a grid item starts at. */
  column: defineProperty<number | undefined>({
    name: 'column',
    defaultValue: undefined,
    inherited: false,
    affects: L
  }),

  /** Columns a grid item spans (default 1). */
  columnSpan: defineProperty<number | undefined>({
    name: 'columnSpan',
    defaultValue: undefined,
    inherited: false,
    affects: L
  }),

  /** 1-based row line a grid item starts at. */
  row: defineProperty<number | undefined>({
    name: 'row',
    defaultValue: undefined,
    inherited: false,
    affects: L
  }),

  /** Rows a grid item spans (default 1). */
  rowSpan: defineProperty<number | undefined>({
    name: 'rowSpan',
    defaultValue: undefined,
    inherited: false,
    affects: L
  }),

  /**
   * A layout the application wrote itself, which measures and places
   * this node's children. See `layout/CustomLayout.ts`.
   *
   * Compared with `Object.is` like every other property value, so the
   * protocol object has to be held still across renders: a fresh one
   * per frame marks the node dirty per frame.
   */
  layout: defineProperty<UiLayoutProtocol | undefined>({
    name: 'layout',
    defaultValue: undefined,
    inherited: false,
    affects: L
  }),

  /**
   * A value carried to the custom layout that arranges this node: a
   * weight, a lane, a timestamp. Meaningless to everything else.
   */
  layoutData: defineProperty<unknown>({
    name: 'layoutData',
    defaultValue: undefined,
    inherited: false,
    affects: L
  }),

  /**
   * Width divided by height, as CSS `aspect-ratio`; the decided axis
   * drives the other, before the children are laid out, so a child at
   * a percent of the height, or a flex child, has a height to fill.
   */
  aspectRatio: defineProperty<number | undefined>({
    name: 'aspectRatio',
    defaultValue: undefined,
    inherited: false,
    affects: L
  }),

  /**
   * The node's first baseline, in pixels from its top edge, for a node
   * whose content the layout cannot read one from: a painted figure, math
   * set by a painter of its own. A row with `y: 'baseline'` lines it up
   * with the text beside it, as it would its own text. Left out, a node
   * has the baseline of its text or its first child, or its bottom edge.
   */
  baseline: defineProperty<number | undefined>({
    name: 'baseline',
    defaultValue: undefined,
    inherited: false,
    affects: L
  }),

  flexGrow: defineProperty<number | undefined>({
    name: 'flexGrow',
    defaultValue: undefined,
    inherited: false,
    affects: L
  }),

  flexShrink: defineProperty<number | undefined>({
    name: 'flexShrink',
    defaultValue: undefined,
    inherited: false,
    affects: L
  }),

  flexBasis: defineProperty<UiLength | undefined>({
    name: 'flexBasis',
    validate: lengthValidator('flexBasis'),
    defaultValue: undefined,
    inherited: false,
    affects: L
  }),

  /**
   * Alignment of children along the x-axis.
   *
   * For a row this is the main axis; for a column this is the cross
   * axis. The value is axis-relative and does not flip meaning when
   * the flex direction changes.
   */
  x: defineProperty<UiAlignment | undefined>({
    name: 'x',
    defaultValue: undefined,
    inherited: false,
    affects: L
  }),

  /**
   * Alignment of children along the y-axis.
   *
   * For a column this is the main axis; for a row this is the cross
   * axis. The value is axis-relative and does not flip meaning when
   * the flex direction changes.
   */
  y: defineProperty<UiAlignment | undefined>({
    name: 'y',
    defaultValue: undefined,
    inherited: false,
    affects: L
  }),

  /**
   * Per-child override for x-axis alignment.
   */
  selfX: defineProperty<UiSelfAlignment | undefined>({
    name: 'selfX',
    defaultValue: undefined,
    inherited: false,
    affects: L
  }),

  /**
   * Per-child override for y-axis alignment.
   */
  selfY: defineProperty<UiSelfAlignment | undefined>({
    name: 'selfY',
    defaultValue: undefined,
    inherited: false,
    affects: L
  }),

  /**
   * 'static' (default), 'relative' (in flow, then offset by
   * top/right/bottom/left, and a containing block for absolute
   * descendants), 'absolute' (out of flow, positioned against the
   * nearest positioned ancestor or the layout root) or 'sticky' (in
   * flow, but held at the edge of its scroll container by
   * top/right/bottom/left while the container scrolls, until its
   * parent's box ends).
   */
  position: defineProperty<UiPosition | undefined>({
    name: 'position',
    defaultValue: undefined,
    inherited: false,
    affects: L
  }),

  top: defineProperty<UiLength | undefined>({
    name: 'top',
    validate: lengthValidator('top'),
    defaultValue: undefined,
    inherited: false,
    affects: L
  }),

  right: defineProperty<UiLength | undefined>({
    name: 'right',
    validate: lengthValidator('right'),
    defaultValue: undefined,
    inherited: false,
    affects: L
  }),

  bottom: defineProperty<UiLength | undefined>({
    name: 'bottom',
    validate: lengthValidator('bottom'),
    defaultValue: undefined,
    inherited: false,
    affects: L
  }),

  left: defineProperty<UiLength | undefined>({
    name: 'left',
    validate: lengthValidator('left'),
    defaultValue: undefined,
    inherited: false,
    affects: L
  }),

  /**
   * Paint and hit-test order among siblings; higher paints later and
   * is hit first. Ties keep tree order.
   *
   * Layout rather than Paint, which it was until a bound zIndex was
   * found to change nothing. The order is not decided at paint time:
   * `LayoutEngine.updatePaintOrder` sorts a parent's children into
   * `LayoutRecord.paintOrder` during layout, from the same record
   * field `position` writes — so a zIndex that only marked Paint was
   * read back from a record nothing had recomputed, and took effect
   * only if something else happened to relayout. Its partner in that
   * sort key, `position`, has always been Layout.
   */
  zIndex: defineProperty<number | undefined>({
    name: 'zIndex',
    defaultValue: undefined,
    inherited: false,
    affects: L
  }),

  /**
   * Paints this node, and everything under it, in a top layer: above
   * the whole tree and outside every clip an ancestor imposes.
   *
   * `zIndex` orders a node among its siblings and nowhere else, and it
   * cannot do anything at all about `overflow`. That is enough for an
   * element that has to cover the row beside it, and no use to one
   * that has to leave the row: a picture morphing back into a card in
   * a `LazyRow` starts its journey at the middle of the page, which is
   * outside the row's scroll clip, so most of the morph is simply cut
   * away. Lifting is the answer to that, and only to that.
   *
   * What is kept and what is dropped is the whole of the definition.
   * Kept: the node's place in the layout, and every ancestor's
   * transform, scroll offset and opacity, so a lifted node is drawn
   * exactly where it would have been drawn and moves with what it
   * belongs to. Dropped: every ancestor's clip, and the node's place
   * in paint order, which becomes "after everything else".
   *
   * Layout rather than Paint, for the reason `zIndex` is: the flag is
   * read while the tree is laid out, and a property that only marked
   * Paint would be read back from a record nothing had recomputed.
   *
   * It is a transient. `sharedElement({ lift: true })` sets it for the
   * length of a morph and clears it after; an element that is lifted
   * for good is over everything for good, hit testing included, which
   * is almost never what anyone wants.
   */
  lift: defineProperty<boolean | undefined>({
    name: 'lift',
    defaultValue: undefined,
    inherited: false,
    affects: L
  }),

  /**
   * How far up "above everything" reaches: a lifted descendant of this
   * node is painted at the end of *this* node rather than at the end
   * of the frame.
   *
   * Without one, `lift` means above the whole tree, and across a
   * screen transition that is too far. Two screens are on screen at
   * once while one replaces the other, and the one being left may hold
   * an element still morphing: lifted to the very top, it paints over
   * the screen that is arriving, so the picture from the last
   * navigation flies across the new page. Held to its own screen it
   * escapes the row it lives in, which is what it was lifted for, and
   * is covered by the arriving screen, which is what a departing
   * screen should be.
   *
   * `Presence` marks each of its layers with this, so every screen,
   * dialog and toast is one, and an application rarely sets it itself.
   */
  liftBoundary: defineProperty<boolean | undefined>({
    name: 'liftBoundary',
    defaultValue: undefined,
    inherited: false,
    affects: L
  }),

  /**
   * The UiNode an absolutely positioned node is placed next to. With
   * an anchor, top/right/bottom/left are ignored and `placement`
   * decides the side; the node flips to the opposite side when it
   * would overflow its containing block and shifts along the anchor
   * to stay inside it.
   */
  anchor: defineProperty<UiNode | null | undefined>({
    name: 'anchor',
    defaultValue: undefined,
    inherited: false,
    affects: L
  }),

  /**
   * Side and alignment against the anchor: 'bottom' (default),
   * 'bottom-start', 'bottom-end', 'top', 'top-start', 'top-end',
   * 'left', 'left-start', 'left-end', 'right', 'right-start',
   * 'right-end'; or 'over', which lays the node over the anchor at its
   * size, grown by `anchorOffset` on every side: a spotlight's hole, a
   * focus ring drawn above everything, following the anchor as any
   * anchored node does.
   */
  placement: defineProperty<UiPlacement | undefined>({
    name: 'placement',
    defaultValue: undefined,
    inherited: false,
    affects: L
  }),

  /**
   * A point to be placed beside, as though it were an anchor of no
   * size: where a context menu was asked for. Relative to the
   * containing block, like `top` and `left`, and with `placement` the
   * same flip and clamp an anchored node gets — so a menu opened near
   * the bottom edge opens upward instead of off the screen. Ignored
   * when `anchor` is set.
   */
  anchorPoint: defineProperty<{ readonly x: number; readonly y: number } | undefined>({
    name: 'anchorPoint',
    defaultValue: undefined,
    inherited: false,
    affects: L
  }),

  /**
   * The part of the anchor to be placed beside, in the anchor's own
   * coordinates (from its border box's top left): a character in a
   * field, the word being typed. The node is placed against that
   * rectangle as it would be against the whole anchor, and follows the
   * anchor through scrolling in the same way. Ignored without `anchor`.
   */
  anchorRect: defineProperty<
    { readonly x: number; readonly y: number; readonly width: number; readonly height: number } | undefined
  >({
    name: 'anchorRect',
    defaultValue: undefined,
    inherited: false,
    affects: L
  }),

  /**
   * Where else an anchored node may go when it does not fit on the side
   * `placement` names, tried in order: the first side it fits on whole
   * is taken, as a walkthrough's card tries below, then above, then
   * beside its target. Each is a placement as `placement` takes it.
   * When it fits on none, it is placed as without them (on the named
   * side, flipped to the opposite one when that has more room).
   * Ignored without `anchor` or `anchorPoint`.
   */
  placementFallbacks: defineProperty<readonly string[] | undefined>({
    name: 'placementFallbacks',
    defaultValue: undefined,
    inherited: false,
    affects: L
  }),

  /** Gap between an anchored node and its anchor. */
  anchorOffset: defineProperty<number | undefined>({
    name: 'anchorOffset',
    defaultValue: undefined,
    inherited: false,
    affects: L
  }),

  /**
   * Moves an anchored node along its anchor's edge from where its
   * `placement` lines it up, in pixels: in toward the anchor's middle
   * from a `-start` or `-end` edge, and out past that edge when
   * negative. A menu that opens from a button inside a bar lines up
   * with the bar's edge, not the button's (Radix's `alignOffset`, CSS's
   * `anchor()` plus a length). The node is still kept inside its
   * containing block. No effect when centred, nor with 'over'.
   */
  anchorAlignOffset: defineProperty<number | undefined>({
    name: 'anchorAlignOffset',
    defaultValue: undefined,
    inherited: false,
    affects: L
  }),

  /**
   * Lays an anchored node out exactly as wide as its anchor, as a
   * field's dropdown is as wide as its field (CSS's `anchor-size()`),
   * and again whenever the anchor's width changes. No wider than the
   * containing block. Ignored without `anchor`, and with `placement`
   * 'over', which takes the anchor's size already.
   */
  anchorWidth: defineProperty<boolean | undefined>({
    name: 'anchorWidth',
    defaultValue: undefined,
    inherited: false,
    affects: L
  }),

  /**
   * Layout direction for flex and scroll containers.
   */
  direction: defineProperty<UiDirection | undefined>({
    name: 'direction',
    defaultValue: undefined,
    inherited: false,
    affects: L
  }),

  /**
   * 'visible' (default): children may paint outside the box. 'hidden'
   * clips them inside its border, as CSS clips to the padding box, the
   * corners following borderRadius less the border. 'scroll' and
   * 'auto' clip and make the box a scroll container: scrollX/scrollY
   * apply, overlay scrollbars show while scrolling, and sticky
   * descendants stick to its edges.
   */
  overflow: defineProperty<UiOverflow | undefined>({
    name: 'overflow',
    defaultValue: undefined,
    inherited: false,
    // Semantics as well: what scrolls has a record of its own.
    affects: L | P | S
  }),

  /**
   * Whether a scroll container shows its overlay scrollbars: \`'auto'\`
   * (the default) while scrolling, \`'none'\` never, and then they cannot
   * be grabbed either. For a container scrolled by something else, as a
   * picture is moved inside a window onto it, where a bar would claim
   * the person could scroll it.
   */
  scrollbars: defineProperty<'auto' | 'none' | undefined>({
    name: 'scrollbars',
    defaultValue: undefined,
    inherited: false,
    affects: L | P
  }),

  inset: defineProperty<UiLength | undefined>({
    name: 'inset',
    validate: lengthValidator('inset'),
    defaultValue: undefined,
    inherited: false,
    affects: L
  }),

  // -------------------------------------------------------------------------
  // Paint
  // -------------------------------------------------------------------------

  backgroundColor: defineProperty<UiColorValue | undefined>({
    name: 'backgroundColor',
    defaultValue: undefined,
    inherited: false,
    affects: P,
    compare: colorValuesEqual
  }),

  /**
   * A gradient filling the box, painted over `backgroundColor` and
   * under `image`, which is where CSS paints a `background-image`.
   * Build it with `linearGradient()` or `radialGradient()`.
   */
  backgroundGradient: defineProperty<UiGradient | undefined>({
    name: 'backgroundGradient',
    defaultValue: undefined,
    inherited: false,
    affects: P,
    compare: gradientsEqual,
    validate: validateGradient
  }),

  /**
   * The text colour, inherited by everything below that sets none.
   *
   * It is a provider as well: `UiGraph` puts the value down
   * `UiEnvironmentKeys.color`, which a text style also writes, so the
   * nearer of the two wins. A palette name travels unresolved and is
   * looked up where it is painted. `affects` stays `Paint`, because
   * the graph re-provides it itself, and re-providing a colour costs
   * the subtree a repaint and nothing more.
   */
  color: defineProperty<UiColorValue>({
    name: 'color',
    defaultValue: UiBasicColors.black,
    inherited: true,
    affects: P,
    environmentKey: UiEnvironmentKeys.color as UiEnvironmentKey<unknown>,
    compare: colorValuesEqual
  }),

  /**
   * Colour of the border, on all four sides. A colour per side (CSS
   * `border-bottom-color`), or a border on one side only, is the
   * `borders()` modifier.
   */
  borderColor: defineProperty<UiColorValue | undefined>({
    name: 'borderColor',
    defaultValue: undefined,
    inherited: false,
    affects: P,
    compare: colorValuesEqual
  }),

  /**
   * Thickness of the border, in pixels, on all four sides. Painted
   * inside the box, and by default over the box's content edge:
   * children are laid out as if there were no border. `reserveBorder`
   * makes it take room. A border on one side, or a width or colour per
   * side (CSS `border-bottom`), is the `borders()` modifier, which also
   * dashes or dots an edge.
   */
  borderWidth: defineProperty<number | undefined>({
    name: 'borderWidth',
    defaultValue: undefined,
    inherited: false,
    // Layout too: with `reserveBorder` the width insets the content.
    affects: L | P
  }),

  /**
   * How the border is drawn: `solid` (the default) or `dashed`, as CSS's
   * `border-style`, dashed where Chrome dashes it: round a box with a
   * rounded corner on one closed path, corners too (`borderDashes`); on
   * a square box each side on its own (`squareBorderDashes`). One edge
   * dashed or dotted (CSS `border-bottom: 1px dotted`) is the
   * `borders()` modifier's `style`.
   */
  borderStyle: defineProperty<UiBorderStyle | undefined>({
    name: 'borderStyle',
    defaultValue: undefined,
    inherited: false,
    affects: P
  }),

  /**
   * The border takes room, as a CSS border does: the box's content is
   * laid out inside it, `borderWidth` in from each side on top of the
   * padding, so a child's background or a picture no longer paints
   * over the border. Off by default, where a border is paint alone and
   * a card that wants its edge visible needs `padding={1}` for it. The
   * edges `borders()` draws take room too, each on its own side
   * (`borderEdges`), as CSS's `border-bottom` does.
   */
  reserveBorder: defineProperty<boolean | undefined>({
    name: 'reserveBorder',
    defaultValue: undefined,
    inherited: false,
    affects: L
  }),

  /**
   * The width of each edge `borders()` draws, written by it: what
   * `reserveBorder` lays the content in from, side by side. A side
   * without one takes `borderWidth`. Not set by hand.
   */
  borderEdges: defineProperty<UiBorderEdges | undefined>({
    name: 'borderEdges',
    defaultValue: undefined,
    inherited: false,
    affects: L
  }),

  /**
   * The corner radius: a number, a per-corner object, or a name in the
   * theme's shape scale (`borderRadius="medium"`).
   *
   * A name is resolved at paint against the theme the element is
   * under, exactly as a palette name in `backgroundColor` is, so a
   * radius follows an appearance toggle or a nested theme provider
   * with nothing on the element knowing. This is the one metric
   * property that can take a name: a radius is read at paint, where
   * the theme is already being consulted for every colour, and not in
   * the layout pass that the token layer was protecting.
   */
  borderRadius: defineProperty<UiBorderRadiusValue>({
    name: 'borderRadius',
    defaultValue: UiBorderRadiuses.none,
    inherited: false,
    affects: P,
    compare: borderRadiusValuesEqual
  }),

  opacity: defineProperty<number>({
    name: 'opacity',
    defaultValue: 1,
    inherited: false,
    affects: P
  }),

  boxShadows: defineProperty<UiBoxShadows>({
    name: 'boxShadows',
    defaultValue: [],
    inherited: false,
    affects: P,
    compare: boxShadowValuesEqual
  }),

  visible: defineProperty<boolean>({
    name: 'visible',
    defaultValue: true,
    inherited: false,
    // An invisible subtree is not in the semantics tree at all, so
    // hiding a node removes its record and showing it adds one back.
    affects: P | S
  }),

  // -------------------------------------------------------------------------
  // Typography
  // -------------------------------------------------------------------------

  fontFamily: defineProperty<string>({
    name: 'fontFamily',
    defaultValue: defaultTextStyle.fontFamily,
    inherited: true,
    affects: L | P,
    environmentKey: UiEnvironmentKeys.textStyle as UiEnvironmentKey<unknown>,
    resolveFromEnvironment: (value: unknown) => (value as UiTextStyle).fontFamily
  }),

  fontSize: defineProperty<number>({
    name: 'fontSize',
    defaultValue: defaultTextStyle.fontSize,
    inherited: true,
    affects: L | P,
    environmentKey: UiEnvironmentKeys.textStyle as UiEnvironmentKey<unknown>,
    resolveFromEnvironment: (value: unknown) => (value as UiTextStyle).fontSize
  }),

  fontWeight: defineProperty<UiFontWeight>({
    name: 'fontWeight',
    defaultValue: defaultTextStyle.fontWeight,
    inherited: true,
    affects: L | P,
    environmentKey: UiEnvironmentKeys.textStyle as UiEnvironmentKey<unknown>,
    resolveFromEnvironment: (value: unknown) => (value as UiTextStyle).fontWeight
  }),

  /** Px, or `'normal'`: the font's own line (`LINE_HEIGHT_NORMAL`). Unset, a line is `fontSize × 1.2`. */
  lineHeight: defineProperty<number | 'normal'>({
    name: 'lineHeight',
    defaultValue: defaultTextStyle.lineHeight,
    inherited: true,
    affects: L | P,
    environmentKey: UiEnvironmentKeys.textStyle as UiEnvironmentKey<unknown>,
    resolveFromEnvironment: (value: unknown) => (value as UiTextStyle).lineHeight
  }),

  letterSpacing: defineProperty<number>({
    name: 'letterSpacing',
    defaultValue: defaultTextStyle.letterSpacing,
    inherited: true,
    affects: L | P,
    environmentKey: UiEnvironmentKeys.textStyle as UiEnvironmentKey<unknown>,
    resolveFromEnvironment: (value: unknown) => (value as UiTextStyle).letterSpacing
  }),

  textAlign: defineProperty<UiTextAlign>({
    name: 'textAlign',
    defaultValue: defaultTextStyle.textAlign,
    inherited: true,
    affects: P,
    environmentKey: UiEnvironmentKeys.textStyle as UiEnvironmentKey<unknown>,
    resolveFromEnvironment: (value: unknown) => (value as UiTextStyle).textAlign
  }),

  textDirection: defineProperty<UiTextDirection>({
    name: 'textDirection',
    defaultValue: defaultTextStyle.textDirection,
    inherited: true,
    affects: P,
    environmentKey: UiEnvironmentKeys.textStyle as UiEnvironmentKey<unknown>,
    resolveFromEnvironment: (value: unknown) => (value as UiTextStyle).textDirection
  }),

  fontStyle: defineProperty<UiFontStyle>({
    name: 'fontStyle',
    defaultValue: 'normal',
    inherited: true,
    affects: L | P,
    environmentKey: UiEnvironmentKeys.textStyle as UiEnvironmentKey<unknown>,
    resolveFromEnvironment: (value: unknown) => (value as UiTextStyle).fontStyle ?? 'normal'
  }),

  /**
   * The width axis, as CSS names it. A context property rather than
   * part of the canvas font string, which is why it is set on every
   * measure and every draw: see `applyCanvasTextStyle`.
   */
  fontStretch: defineProperty<UiFontStretch>({
    name: 'fontStretch',
    defaultValue: 'normal',
    inherited: true,
    affects: L | P,
    environmentKey: UiEnvironmentKeys.textStyle as UiEnvironmentKey<unknown>,
    resolveFromEnvironment: (value: unknown) => (value as UiTextStyle).fontStretch ?? 'normal'
  }),

  fontVariant: defineProperty<UiFontVariant>({
    name: 'fontVariant',
    defaultValue: 'normal',
    inherited: true,
    affects: L | P,
    environmentKey: UiEnvironmentKeys.textStyle as UiEnvironmentKey<unknown>,
    resolveFromEnvironment: (value: unknown) => (value as UiTextStyle).fontVariant ?? 'normal'
  }),

  /**
   * How digits are set. `tabular-nums` gives every digit one advance,
   * so a number that changes keeps its width; see `UiFontVariantNumeric`
   * for which fonts it reaches.
   */
  fontVariantNumeric: defineProperty<UiFontVariantNumeric>({
    name: 'fontVariantNumeric',
    defaultValue: 'normal',
    inherited: true,
    affects: L | P,
    environmentKey: UiEnvironmentKeys.textStyle as UiEnvironmentKey<unknown>,
    resolveFromEnvironment: (value: unknown) => (value as UiTextStyle).fontVariantNumeric ?? 'normal'
  }),

  fontKerning: defineProperty<UiFontKerning>({
    name: 'fontKerning',
    defaultValue: 'auto',
    inherited: true,
    affects: L | P,
    environmentKey: UiEnvironmentKeys.textStyle as UiEnvironmentKey<unknown>,
    resolveFromEnvironment: (value: unknown) => (value as UiTextStyle).fontKerning ?? 'auto'
  }),

  /**
   * Lines drawn with the text. Paint only: an underline is a
   * rectangle beside the glyphs and moves nothing.
   */
  textDecoration: defineProperty<UiTextDecoration>({
    name: 'textDecoration',
    defaultValue: 'none',
    inherited: true,
    affects: P,
    environmentKey: UiEnvironmentKeys.textStyle as UiEnvironmentKey<unknown>,
    resolveFromEnvironment: (value: unknown) => (value as UiTextStyle).textDecoration ?? 'none'
  }),

  /**
   * How the decoration lines are drawn: `solid`, `wavy` (a spelling
   * mark), `dotted` or `dashed`. Paint only, like `textDecoration`.
   */
  textDecorationStyle: defineProperty<UiTextDecorationStyle>({
    name: 'textDecorationStyle',
    defaultValue: 'solid',
    inherited: true,
    affects: P,
    environmentKey: UiEnvironmentKeys.textStyle as UiEnvironmentKey<unknown>,
    resolveFromEnvironment: (value: unknown) => (value as UiTextStyle).textDecorationStyle ?? 'solid'
  }),

  /**
   * The decoration lines' colour, a theme token or a colour; unset, the
   * lines take the text's colour. Paint only.
   */
  /**
   * The text's shadows, as CSS's `text-shadow`: each the glyphs and
   * their decorations moved, blurred and filled in its colour, under
   * the text, the first on top. Inherited, as in CSS.
   */
  textShadows: defineProperty<readonly UiTextShadow[]>({
    name: 'textShadows',
    defaultValue: NO_TEXT_SHADOWS,
    inherited: true,
    affects: P,
    environmentKey: UiEnvironmentKeys.textStyle as UiEnvironmentKey<unknown>,
    resolveFromEnvironment: (value: unknown) => (value as UiTextStyle).textShadows ?? NO_TEXT_SHADOWS,
    compare: textShadowValuesEqual
  }),

  textDecorationColor: defineProperty<UiColorValue | undefined>({
    name: 'textDecorationColor',
    defaultValue: undefined,
    inherited: true,
    affects: P,
    environmentKey: UiEnvironmentKeys.textStyle as UiEnvironmentKey<unknown>,
    resolveFromEnvironment: (value: unknown) => (value as UiTextStyle).textDecorationColor,
    compare: colorValuesEqual
  }),

  /**
   * The language of the text below, as a BCP 47 tag (`ja`, `zh-Hans`,
   * `de-CH`); unset means the page's own. Inherited like the other
   * text fields, and passed to everything that reads text by language:
   * the canvas's `lang` where the engine has one, which picks a font's
   * per-language glyph forms (Japanese and Chinese Han characters share
   * code points, not shapes); the hidden field the platform's
   * spellchecker and input methods read; and the semantics mirror, so a
   * screen reader reads it in the right voice. A measured field, since
   * other glyphs can be other widths.
   */
  lang: defineProperty<string | undefined>({
    name: 'lang',
    defaultValue: undefined,
    inherited: true,
    affects: L | P | S,
    environmentKey: UiEnvironmentKeys.textStyle as UiEnvironmentKey<unknown>,
    resolveFromEnvironment: (value: unknown) => (value as UiTextStyle).lang
  }),

  /**
   * The paragraph as runs of `{ text, style }` rather than one string.
   *
   * Set instead of `text`, never beside it: the runs' texts
   * concatenated are the paragraph, so a line's offsets, a selection,
   * a find match and the semantics mirror all mean the same thing
   * whichever of the two a node was given. Affects content, layout and
   * semantics for exactly the reasons `text` does.
   */
  spans: defineProperty<readonly UiTextSpan[] | undefined>({
    name: 'spans',
    defaultValue: undefined,
    inherited: false,
    affects: C | L | S,
    compare: textSpansEqual,
    // Runs that differ only in how they are coloured, underlined or
    // highlighted are the same text in the same places: a code editor
    // recolouring a line it has just highlighted repaints it and
    // measures nothing.
    narrowEffects: (previous, next, flags) => (spansDifferOnlyInPaint(previous, next) ? P : flags)
  }),

  verticalAlign: defineProperty<UiVerticalAlign | undefined>({
    name: 'verticalAlign',
    defaultValue: undefined,
    inherited: false,
    affects: P
  }),

  /**
   * How text breaks into lines: 'word' (default), 'char', 'none',
   * 'break-word' or 'anywhere'. 'none' is CSS `white-space: nowrap`;
   * 'char' is `word-break: break-all`. The last two are 'word' with CSS
   * `overflow-wrap: break-word` or `anywhere` (and `word-break:
   * break-word`, which is `anywhere`; `word-wrap` is `overflow-wrap`): a
   * word too wide for a line alone is broken between its characters.
   * 'anywhere' also lets a box that sizes to its text shrink to its
   * widest character; 'break-word' keeps it at its widest word.
   */
  textWrap: defineProperty<UiTextWrapValue | undefined>({
    name: 'textWrap',
    defaultValue: undefined,
    inherited: false,
    affects: L | P
  }),

  /**
   * Maximum number of lines a text node keeps.
   */
  maxLines: defineProperty<number | undefined>({
    name: 'maxLines',
    defaultValue: undefined,
    inherited: false,
    affects: L | P
  }),

  /**
   * Text that shrinks to fit: a smaller font size, a step at a time,
   * until the text's box is within `maxWidth` and `maxHeight`; see
   * `UiFitText`.
   */
  fitText: defineProperty<UiFitText | undefined>({
    name: 'fitText',
    defaultValue: undefined,
    inherited: false,
    affects: L | P,
    compare: fitTextEqual
  }),

  /**
   * The texts below that share a `fitText.group` name shrink together,
   * apart from texts of the same name elsewhere: one card, one frame of
   * a design tool. Without one above them, a group is the whole tree's.
   */
  fitTextScope: defineProperty<boolean>({
    name: 'fitTextScope',
    defaultValue: false,
    inherited: false,
    affects: L
  }),

  /**
   * Extra space after each space in a text, in px, as CSS
   * `word-spacing`. Set on the text itself; it does not cascade.
   */
  wordSpacing: defineProperty<number | undefined>({
    name: 'wordSpacing',
    defaultValue: undefined,
    inherited: false,
    affects: L | P
  }),

  /**
   * How far apart the tab stops of a text are, in spaces of its font, as
   * CSS `tab-size`: 8 where none is set. A tab reaches the next stop,
   * counted from the start of its line. It does not cascade.
   */
  tabSize: defineProperty<number | undefined>({
    name: 'tabSize',
    defaultValue: undefined,
    inherited: false,
    affects: L | P
  }),

  /**
   * Whether a word too long for its line is broken with a hyphen, as CSS
   * `hyphens`. 'manual', the default, breaks at the soft hyphens
   * (U+00AD) in the text; 'auto' also where the patterns of the text's
   * language allow it, once the app has given them (`useHyphenation`);
   * 'none' breaks at neither. It does not cascade.
   */
  hyphens: defineProperty<UiHyphensValue | undefined>({
    name: 'hyphens',
    defaultValue: undefined,
    inherited: false,
    affects: L | P
  }),

  /**
   * What happens to a line that does not fit its box. Left out, it runs
   * on past the box. 'clip' cuts it at the box's edge, as CSS's
   * `overflow: hidden; text-overflow: clip` does; 'ellipsis' ends it in
   * "…" inside the box. Either lets the text shrink below its longest
   * word in a row or column, as a CSS flex item that hides its overflow.
   */
  textOverflow: defineProperty<UiTextOverflowValue | undefined>({
    name: 'textOverflow',
    defaultValue: undefined,
    inherited: false,
    affects: L | P
  }),

  // -------------------------------------------------------------------------
  // Editing (EditableText)
  // -------------------------------------------------------------------------

  /**
   * The text of an editable node. Writing it replaces what the user
   * typed; the runtime reports edits through `onInput`, and an app that
   * writes the reported value back gets a controlled field.
   */
  value: defineProperty<string | undefined>({
    name: 'value',
    defaultValue: undefined,
    inherited: false,
    // Semantics too: an editable's value is what a screen reader reads
    // it as, so the semantics tree has to follow the text.
    affects: C | L | S
  }),

  /** Shown, muted, while an editable is empty. */
  placeholder: defineProperty<string | undefined>({
    name: 'placeholder',
    defaultValue: undefined,
    inherited: false,
    affects: L | P
  }),

  /**
   * Enter inserts a newline, and the text wraps (default false: Enter
   * is left to the app, and the text stays on one line).
   */
  multiline: defineProperty<boolean | undefined>({
    name: 'multiline',
    defaultValue: undefined,
    inherited: false,
    // Layout and paint: a field that is not multiline lays its text and
    // its placeholder out on one line unless `textWrap` says otherwise.
    affects: DirtyFlags.Properties | L | P
  }),

  /** The text can be selected and copied but not changed. */
  readOnly: defineProperty<boolean | undefined>({
    name: 'readOnly',
    defaultValue: undefined,
    inherited: false,
    affects: DirtyFlags.Properties
  }),

  /**
   * A password field: every character is drawn as a bullet, copy and
   * cut take nothing, and the shell edits it through a password input.
   * The value itself is unchanged. Single-line only.
   */
  secret: defineProperty<boolean | undefined>({
    name: 'secret',
    defaultValue: undefined,
    inherited: false,
    // Layout and paint draw the mask; semantics stops carrying the text.
    affects: L | P | S
  }),

  /**
   * Which on-screen keyboard a phone shows for this field, as HTML's
   * `inputmode` names them: `'numeric'` for digits, `'decimal'` for
   * digits and a point, `'email'`, `'tel'`, `'url'`, `'search'`, or
   * `'text'`, the full keyboard, when left out.
   */
  inputMode: defineProperty<UiInputMode | undefined>({
    name: 'inputMode',
    defaultValue: undefined,
    inherited: false,
    affects: DirtyFlags.Properties
  }),

  /**
   * Whether the platform checks the spelling of what is typed here and
   * offers corrections. Off by default, because most fields in an
   * application are names, codes and numbers, which a spellchecker only
   * underlines; on for prose, as a comment box or a document is.
   * Never on for a `secret` field.
   */
  spellCheck: defineProperty<boolean | undefined>({
    name: 'spellCheck',
    defaultValue: undefined,
    inherited: false,
    affects: DirtyFlags.Properties
  }),

  /** Colour of the caret; defaults to the text colour. */
  caretColor: defineProperty<UiColorValue | undefined>({
    name: 'caretColor',
    defaultValue: undefined,
    inherited: false,
    affects: P,
    compare: colorValuesEqual
  }),

  /** Colour behind selected text; defaults to a translucent theme primary. */
  selectionColor: defineProperty<UiColorValue | undefined>({
    name: 'selectionColor',
    defaultValue: undefined,
    inherited: false,
    affects: P,
    compare: colorValuesEqual
  }),

  /** Colour behind text a find query matched; defaults to a translucent theme secondary. */
  matchColor: defineProperty<UiColorValue | undefined>({
    name: 'matchColor',
    defaultValue: undefined,
    inherited: false,
    affects: P,
    compare: colorValuesEqual
  }),

  /** Colour of the placeholder; defaults to the theme's muted text. */
  placeholderColor: defineProperty<UiColorValue | undefined>({
    name: 'placeholderColor',
    defaultValue: undefined,
    inherited: false,
    affects: P,
    compare: colorValuesEqual
  }),

  /** Set by the runtime on each editable node: its EditableTextModel. */
  editor: defineProperty<EditableTextModel | undefined>({
    name: 'editor',
    defaultValue: undefined,
    inherited: false,
    affects: DirtyFlags.Properties
  }),

  // -------------------------------------------------------------------------
  // Interaction
  // -------------------------------------------------------------------------

  /**
   * CSS cursor shown while the pointer is over this node or a
   * descendant that sets none. Resolved by the runtime on hover and
   * applied to the canvas by the shell.
   *
   * Nothing draws it, so a change marks nothing out of date: the frame
   * it schedules sends the cursor (\`GessoRuntime.sendCursor\`) and
   * paints nothing. Marked \`Properties\`, it put a kept subtree's
   * pixels out of date: a Mockz frame's cover sets \`grabbing\` while
   * the board pans, so every frame on screen was drawn again on the
   * press and again on the release, there while the pan still moved,
   * at its zoom step's scale rather than its own, then sharp once
   * more (2026-12-18).
   */
  cursor: defineProperty<UiCursor | undefined>({
    name: 'cursor',
    defaultValue: undefined,
    inherited: false,
    affects: DirtyFlags.None
  }),

  /**
   * Whether the user may select this subtree's text with the pointer.
   * Read up the ancestor chain like CSS `user-select`, so setting it
   * once on a container covers everything inside; a Button, or anything
   * with a `role` of `button`, opts its label out by default.
   */
  selectable: defineProperty<boolean | undefined>({
    name: 'selectable',
    defaultValue: undefined,
    inherited: false,
    affects: DirtyFlags.Properties
  }),

  /**
   * Makes the editables inside one selection: a selection can start in
   * one and end in another, and edits over it go to the group's
   * `onEdit`. See `UiEditingGroup`.
   */
  editingGroup: defineProperty<UiEditingGroup | undefined>({
    name: 'editingGroup',
    defaultValue: undefined,
    inherited: false,
    affects: DirtyFlags.Properties
  }),

  /**
   * Makes the node a text input surface: it keeps and draws its own
   * text, and takes typed text, IME composition and the clipboard
   * through the shell's editing proxy while it has focus. The function
   * says what the proxy mirrors. See `UiTextInput`.
   */
  textInput: defineProperty<UiTextInput | undefined>({
    name: 'textInput',
    defaultValue: undefined,
    inherited: false,
    affects: DirtyFlags.Properties
  }),

  /**
   * `'none'` takes the node and its subtree out of hit testing, to block
   * a region. As in CSS, a descendant that sets its own `'auto'` takes
   * presses again. For a container that should let presses through while
   * its children still take them (an overlay with a toolbar in it),
   * `hitTestable={false}` on the container says so without touching the
   * children.
   */
  pointerEvents: defineProperty<UiPointerEvents | undefined>({
    name: 'pointerEvents',
    defaultValue: undefined,
    inherited: false,
    affects: DirtyFlags.Properties
  }),

  /**
   * Takes a mouse over this subtree as a finger, as a browser's device
   * mode does: nothing is hovered without a press, a press hovers what
   * it lands on until it lifts, and the press has a finger's slop and
   * gestures. For a design tool playing a screen drawn for touch with a
   * mouse; read up the ancestor chain. A finger and a pen are
   * unchanged.
   */
  touchEmulation: defineProperty<boolean | undefined>({
    name: 'touchEmulation',
    defaultValue: undefined,
    inherited: false,
    affects: DirtyFlags.Properties
  }),

  focusable: defineProperty<boolean | undefined>({
    name: 'focusable',
    defaultValue: undefined,
    inherited: false,
    affects: DirtyFlags.Properties
  }),

  tabStop: defineProperty<boolean | undefined>({
    name: 'tabStop',
    defaultValue: undefined,
    inherited: false,
    affects: DirtyFlags.Properties
  }),

  disabled: defineProperty<boolean | undefined>({
    name: 'disabled',
    defaultValue: undefined,
    inherited: false,
    // Inert-ness is a semantic fact as well as an input one: a
    // disabled control is announced as unavailable, not hidden.
    affects: DirtyFlags.Properties | S
  }),

  /**
   * The node and its subtree are out of reach, as HTML's `inert`: no
   * presses, no focus, and nothing for a screen reader, while it is
   * drawn as it is. Nor does what is in it scroll what is around it
   * (`ScrollService.scrollIntoView`). The page under a layer that covers it, a search
   * open over a list. Not `disabled`, which a reader announces as
   * unavailable, and which a control draws.
   */
  inert: defineProperty<boolean | undefined>({
    name: 'inert',
    defaultValue: undefined,
    inherited: false,
    affects: DirtyFlags.Properties | S
  }),

  // -------------------------------------------------------------------------
  // Semantics
  //
  // What the node means. Read by the semantics phase, diffed per frame
  // and (F6b) mirrored into an off-screen DOM. See UiSemantics.ts.
  // -------------------------------------------------------------------------

  /** What this node is, in ARIA's vocabulary. Closed: a typo throws. */
  role: defineProperty<UiRole | undefined>({
    name: 'role',
    defaultValue: undefined,
    inherited: false,
    affects: S,
    validate: validateRole
  }),

  /** The node's accessible name. Without one it is named by its text. */
  label: defineProperty<string | undefined>({
    name: 'label',
    defaultValue: undefined,
    inherited: false,
    affects: S
  }),

  /** Supplementary text read after the name: a hint, an error. */
  description: defineProperty<string | undefined>({
    name: 'description',
    defaultValue: undefined,
    inherited: false,
    affects: S
  }),

  /**
   * A live region: a screen reader announces this node's text when it
   * changes, without focus moving there. `polite` waits for a pause,
   * `assertive` interrupts. The roles `status` and `alert` imply one.
   */
  live: defineProperty<UiLiveRegion | undefined>({
    name: 'live',
    defaultValue: undefined,
    inherited: false,
    affects: S
  }),

  /** Conditions beyond role and value: checked, expanded, invalid, … */
  states: defineProperty<UiSemanticStates | undefined>({
    name: 'states',
    defaultValue: undefined,
    inherited: false,
    affects: S,
    compare: statesEqual,
    validate: validateStates
  }),

  /** A range control's current position; with valueMin and valueMax. */
  valueNow: defineProperty<number | undefined>({
    name: 'valueNow',
    defaultValue: undefined,
    inherited: false,
    affects: S
  }),

  valueMin: defineProperty<number | undefined>({
    name: 'valueMin',
    defaultValue: undefined,
    inherited: false,
    affects: S
  }),

  valueMax: defineProperty<number | undefined>({
    name: 'valueMax',
    defaultValue: undefined,
    inherited: false,
    affects: S
  }),

  /** How the value should be spoken, when the number is not it ("40%"). */
  valueText: defineProperty<string | undefined>({
    name: 'valueText',
    defaultValue: undefined,
    inherited: false,
    affects: S
  }),

  /** 1-based position in a set, for a virtualized list's rows. */
  posInSet: defineProperty<number | undefined>({
    name: 'posInSet',
    defaultValue: undefined,
    inherited: false,
    affects: S
  }),

  /** How many items the set holds, including the ones not mounted. */
  setSize: defineProperty<number | undefined>({
    name: 'setSize',
    defaultValue: undefined,
    inherited: false,
    affects: S
  }),

  /**
   * The descendant that's active while this node keeps focus: the
   * highlighted option of a combobox whose field holds the caret, the
   * cell a grid's cursor is on. A screen reader announces it as if it
   * were focused. The node should be a record of its own (an `option`,
   * a `gridcell`); see `aria-activedescendant`.
   */
  activeDescendant: defineProperty<UiNode | null | undefined>({
    name: 'activeDescendant',
    defaultValue: undefined,
    inherited: false,
    affects: S
  }),

  /**
   * The node this one shows or changes: the list a combobox's field
   * opens, the panel a tab switches to. The node should be a record of
   * its own (a `listbox`, a `tabpanel`); see `aria-controls`.
   */
  controls: defineProperty<UiNode | null | undefined>({
    name: 'controls',
    defaultValue: undefined,
    inherited: false,
    affects: S
  }),

  /**
   * What a field offers as it's typed into: `list` for a combobox whose
   * list suggests, `inline` for a field that fills in the rest of the
   * word, `both`. See `aria-autocomplete`.
   */
  autocomplete: defineProperty<UiAutocomplete | undefined>({
    name: 'autocomplete',
    defaultValue: undefined,
    inherited: false,
    affects: S
  }),

  /**
   * An AI agent operating the screen must have the person's approval
   * before it presses, types into or presses a key on this control, or
   * on anything inside it. A string is the question the person is asked
   * ("Delete this expense?"); true asks one written from the control's
   * name. A person's own clicks are untouched.
   *
   * For the confirmation a screen draws itself: an agent can press
   * anything a person can, so a dialog's Delete would otherwise let it
   * through a command whose contract says `@confirm`. Read only when an
   * agent acts, so it changes nothing that is drawn or announced.
   */
  agentConfirm: defineProperty<string | boolean | undefined>({
    name: 'agentConfirm',
    defaultValue: undefined,
    inherited: false,
    affects: DirtyFlags.None
  }),

  /**
   * Which way a tablist, toolbar, list or separator runs, when not the
   * way its role assumes: a column of tabs. See `aria-orientation`.
   */
  orientation: defineProperty<UiOrientation | undefined>({
    name: 'orientation',
    defaultValue: undefined,
    inherited: false,
    affects: S
  }),

  /**
   * How deep a treeitem sits, 1 for a root. A tree is rendered as a
   * flat list of rows — it must be, to be virtualized — so the nesting
   * exists nowhere else for a reader to find.
   */
  level: defineProperty<number | undefined>({
    name: 'level',
    defaultValue: undefined,
    inherited: false,
    affects: S
  }),

  /**
   * A row's 1-based place among all the rows of its grid or table,
   * counting the header and the rows that are not mounted. A
   * virtualized grid mounts a window of its rows, and without this a
   * reader counts the mounted ones and calls the first of them row 1.
   * Set on the `row`, not on its cells, which read it from there. See
   * `aria-rowindex`.
   */
  rowIndex: defineProperty<number | undefined>({
    name: 'rowIndex',
    defaultValue: undefined,
    inherited: false,
    affects: S
  }),

  /**
   * A cell's 1-based place among all the columns of its grid or table,
   * counting the ones that are not mounted. A grid that virtualizes
   * sideways mounts only the columns in view, so once it scrolls a
   * cell's place among its siblings is no longer the column it is in.
   * See `aria-colindex`.
   */
  columnIndex: defineProperty<number | undefined>({
    name: 'columnIndex',
    defaultValue: undefined,
    inherited: false,
    affects: S
  }),

  /**
   * How many rows a grid or table holds in all, header included, when
   * not all of them are mounted; -1 when the count is not known. Set on
   * the `grid`, `treegrid` or `table`. See `aria-rowcount`.
   */
  rowCount: defineProperty<number | undefined>({
    name: 'rowCount',
    defaultValue: undefined,
    inherited: false,
    affects: S
  }),

  /**
   * How many columns a grid or table holds in all, when not all of them
   * are mounted; -1 when the count is not known. Set on the `grid`,
   * `treegrid` or `table`. See `aria-colcount`.
   */
  columnCount: defineProperty<number | undefined>({
    name: 'columnCount',
    defaultValue: undefined,
    inherited: false,
    affects: S
  }),

  // -------------------------------------------------------------------------
  // Transform
  // -------------------------------------------------------------------------

  /** Any subset of x, y, scaleX, scaleY, rotation; the rest is identity. */
  transform: defineProperty<Partial<UiTransform> | undefined>({
    name: 'transform',
    defaultValue: undefined,
    inherited: false,
    affects: P | T,
    compare: (a, b) => {
      if (a === undefined && b === undefined) return true;
      if (a === undefined || b === undefined) return false;
      return transformsEqual(transform(a), transform(b));
    }
  }),

  /**
   * Keep what this subtree paints as pixels, and copy them while only
   * what is above it moves or scales: a design tool's frames under a
   * zooming camera, a map's tiles under a pan. Canvas2D only; see
   * `RasterCache.ts` for when it draws them again. A hint: a subtree
   * that changes on most frames, or one too large to hold at the scale
   * it is drawn at, is drawn directly.
   */
  rasterize: defineProperty<boolean>({
    name: 'rasterize',
    defaultValue: false,
    inherited: false,
    affects: P
  }),

  /**
   * Hands this box's area to the page as a pannable, zoomable surface
   * with this id. The page draws the box's background and the kept
   * pixels of the \`rasterize\` subtrees under its \`surfaceContent\`
   * descendant, under a camera it moves itself, so a pan or a zoom never
   * waits for this thread. What else the subtree paints is drawn on the
   * canvas, over them. Canvas2D in a render worker only; elsewhere it is
   * an ordinary box. See \`surfaces/\` in gesso-framework. \`true\` gives
   * the box an id of its own (\`surfaceIdOf\`), as \`pageScroll\` does.
   */
  surface: defineProperty<string | true | undefined>({
    name: 'surface',
    defaultValue: undefined,
    inherited: false,
    affects: P
  }),

  /**
   * The child of a \`surface\` that the camera moves: what it lays out is
   * in surface units, and its transform is the camera this thread last
   * heard of.
   */
  surfaceContent: defineProperty<boolean>({
    name: 'surfaceContent',
    defaultValue: false,
    inherited: false,
    affects: P
  }),

  /**
   * In a \`surfaceContent\`: drawn on the canvas over the surface, at the
   * camera this thread last heard of, rather than into the tiles the page
   * shows. For what answers the pointer at once, such as a hover outline:
   * a change to it paints only the canvas, as anywhere else, and no tile.
   * Not drawn while the page moves the camera, and not clipped by the
   * boxes it sits in.
   */
  surfaceLive: defineProperty<boolean>({
    name: 'surfaceLive',
    defaultValue: false,
    inherited: false,
    affects: P
  }),

  /**
   * False keeps the motion of this node, and of every node in it, on the
   * render worker. Motion the page can play (`motion`, `sharedElement`,
   * an opacity `transition`) is played there by default, on the page's
   * own frame, so a busy worker does not stall it; a node whose motion
   * has to be drawn each frame by the worker (an editor that draws over
   * it, a test that reads its pixels mid-motion) turns that off here.
   */
  pageMotion: defineProperty<boolean>({
    name: 'pageMotion',
    defaultValue: true,
    inherited: false,
    affects: P
  }),

  /**
   * Whether the scroll views under this node are scrolled by the page,
   * unless one says otherwise with its own `pageScroll` or a nearer
   * node does. Unset, `pageScrollByDefault` decides (on). Read as each
   * view is built: a view already built keeps how it scrolls. Lazy
   * lists and sheets scroll in the render worker whatever it says.
   */
  pageScrollDefault: defineProperty<boolean>({
    name: 'pageScrollDefault',
    defaultValue: true,
    inherited: false,
    affects: DirtyFlags.None
  }),

  /**
   * True lets what this node holds be built over several tasks when it
   * is large, and draws none of it until all of it is built. A component
   * that mounts in it after the task has built for 8 ms
   * (`STAGED_BUILD_MS`) waits for a later task, and the node is hidden
   * until the last one has run. Once shown whole, what mounts in it later
   * mounts at once. Every lazy list item and `EmbeddedScreen` is staged.
   */
  staged: defineProperty<boolean>({
    name: 'staged',
    defaultValue: false,
    inherited: false,
    affects: DirtyFlags.None
  }),

  /**
   * In a `surfaceContent`: the page answers hover over what this node
   * holds itself (the node is not outlined, only what is in it). It is
   * sent the boxes a pointer can land on, as the hit test finds them,
   * and outlines the topmost one under the pointer
   * on the frame the pointer moves, before this thread hears of the
   * move. Once it has, what this thread draws for the hover takes over
   * (see `surfaceHoverOverlay`).
   */
  surfaceHover: defineProperty<UiSurfaceHover | undefined>({
    name: 'surfaceHover',
    defaultValue: undefined,
    inherited: false,
    affects: P
  }),

  /**
   * On a `surfaceLive` subtree: what it draws follows the hover, so the
   * page leaves it out while its own `surfaceHover` outline is newer
   * than what this thread last drew.
   */
  surfaceHoverOverlay: defineProperty<boolean>({
    name: 'surfaceHoverOverlay',
    defaultValue: false,
    inherited: false,
    affects: P
  }),

  /**
   * Hold this subtree while it cannot be read: out of view, or drawn
   * smaller than `belowScale` of its size (a frame on a board zoomed
   * far out). Held, nothing in it is laid out, described or drawn again,
   * whatever its clocks and streams write; it is shown as it last was,
   * which with `rasterize` is one copy of its pixels. It catches up on
   * the frame it can be read again. `true` holds it only out of view.
   * Under an invisible node (`visible` false: a board under a player)
   * it keeps where it stood, held or not, until that node is shown, and
   * is judged again then. See `UiGraph.hold`.
   */
  holdUnseen: defineProperty<UiHoldUnseen | undefined>({
    name: 'holdUnseen',
    defaultValue: undefined,
    inherited: false,
    affects: DirtyFlags.Properties
  }),

  /**
   * On a `rasterize` node: show the pixels it last kept, at the size it
   * last had, whatever happens beneath it until this turns false. Its
   * children may change, be built, or be taken away meanwhile, and none
   * of it is drawn or sizes it. Turned false, the subtree is laid out and
   * drawn as it now is.
   *
   * For an app that unmounts a subtree to free its memory and keeps
   * showing its picture: a design tool's board of hundreds of live
   * screens, most of them held (`holdUnseen`), costs the screens it has
   * mounted rather than every node on the board. What is shown is the
   * pixels as they were kept: stretched at another scale, and nothing at
   * all when nothing was kept, or when the renderer let them go to stay
   * within its budget. Canvas2D only, as `rasterize` is.
   */
  keepPicture: defineProperty<boolean>({
    name: 'keepPicture',
    defaultValue: false,
    inherited: false,
    affects: L | P
  }),

  /**
   * On a `rasterize` node: told `current` each
   * time the renderer has drawn new pixels of it that show it as it is
   * now, `outdated` when what it keeps stops showing that, and `gone`
   * when it keeps nothing of it any more (`UiPictureState`). Told after
   * the frame that drew it, as `holdUnseen`'s `onChange` is. Not told for
   * the state it starts in, `gone`. A subtree that changes and is drawn again within one
   * frame is told `current` again, with no `outdated` between.
   *
   * For an app that turns `keepPicture` on to unmount a subtree: on
   * `current` the pixels it would keep show the subtree as it is, so it
   * may be taken away. Without it the app guesses with a timer, and a
   * renderer that put the subtree's redraw off to keep its frames short
   * keeps the pixels from before, for good. Canvas2D only, as
   * `rasterize` is; other renderers never call it.
   */
  pictureListener: defineProperty<((state: UiPictureState) => void) | undefined>({
    name: 'pictureListener',
    defaultValue: undefined,
    inherited: false,
    affects: DirtyFlags.Properties
  }),

  // -------------------------------------------------------------------------
  // Content
  // -------------------------------------------------------------------------

  text: defineProperty<string | undefined>({
    name: 'text',
    defaultValue: undefined,
    inherited: false,
    // Semantics too, for the reason `value` carries it: a node's
    // accessible name is its `label` if it has one and its text
    // otherwise, and a name that never changes is worse than no name.
    // Without this a bound counter repainted and a screen reader went
    // on reading the number it first saw, forever.
    affects: C | L | S
  }),

  image: defineProperty<UiImage | undefined>({
    name: 'image',
    defaultValue: undefined,
    inherited: false,
    affects: P
  }),

  /**
   * A moving picture, drawn where `image` is and under the same
   * `objectFit` and rounded clip.
   *
   * Paint only, like `image`: a video's box comes from the element, so
   * a new frame arriving never moves anything. See `UiVideo.ts` for
   * why the value is a surface with a version rather than a frame.
   */
  video: defineProperty<UiVideoSurface | undefined>({
    name: 'video',
    defaultValue: undefined,
    inherited: false,
    affects: P
  }),

  /**
   * The URL the node's picture was loaded from, as `imageSource` last
   * resolved it: an image's or an SVG's.
   *
   * Nothing lays it out or paints it. It is there for what reads a tree
   * as a document, an inspector, a design tool writing the screen as
   * HTML, since the bitmap or the drawing on the node no longer says
   * where it came from.
   */
  src: defineProperty<string | undefined>({
    name: 'src',
    defaultValue: undefined,
    inherited: false,
    affects: DirtyFlags.None
  }),

  /**
   * Why the node's picture is not there, when `imageSource` tried every
   * source it was given and none loaded: each URL and what it failed
   * with. Cleared when it loads one.
   *
   * Like `src`, nothing draws it. A failed picture draws its placeholder
   * and nothing else, so without this a design tool's checks saw a grey
   * box and said nothing: a path Vite could not resolve looked the same
   * as a picture still on its way.
   */
  srcFailed: defineProperty<string | undefined>({
    name: 'srcFailed',
    defaultValue: undefined,
    inherited: false,
    affects: DirtyFlags.None
  }),

  objectFit: defineProperty<UiObjectFit | undefined>({
    name: 'objectFit',
    defaultValue: undefined,
    inherited: false,
    affects: P
  }),

  /**
   * Where the picture sits in its box when `objectFit` leaves room or
   * cuts some off: a share of the room on each axis, as CSS's
   * `object-position`. Unset, a `contain` or `cover` picture is
   * centered and a `none` picture starts at the top left.
   */
  objectPosition: defineProperty<UiObjectPosition | undefined>({
    name: 'objectPosition',
    defaultValue: undefined,
    inherited: false,
    affects: P
  }),

  scrollX: defineProperty<number | undefined>({
    name: 'scrollX',
    defaultValue: undefined,
    inherited: false,
    affects: T
  }),

  /**
   * Whether a wheel moves this container at once or animates it.
   *
   * `'instant'` opts out of the smoothing a notched wheel gets by
   * default. Only the wheel consults it — a scrollbar thumb drag, a
   * focus reveal and a caret reveal are always instant, because each
   * of them is already tracking something the person is doing.
   *
   * It affects nothing that is laid out or painted; it is a policy the
   * input layer reads, and it is registered rather than read loosely
   * so that a misspelling is an error instead of silence.
   */
  scrollBehavior: defineProperty<'instant' | 'smooth' | undefined>({
    name: 'scrollBehavior',
    defaultValue: undefined,
    inherited: false,
    affects: DirtyFlags.None
  }),

  scrollY: defineProperty<number | undefined>({
    name: 'scrollY',
    defaultValue: undefined,
    inherited: false,
    affects: T
  }),

  /**
   * Another node whose scroll offset this scroll container takes, on
   * the axes `scrollWithAxis` names: a line-number gutter beside an
   * editable's text, a spreadsheet's row header beside its grid.
   *
   * Taken in the same layout pass that settles the other node's
   * offset, so the two are painted in step on every frame, whatever
   * scrolled the other one — a wheel, a scrollbar, the caret, a clamp
   * after text was deleted. Binding `scrollY` to what `scrollPosition`
   * reports cannot do that: the report arrives after the frame is laid
   * out, and the follower is a frame behind.
   *
   * The follower's own `scrollX`/`scrollY` are ignored on a followed
   * axis, it shows no scrollbars, and a wheel over it scrolls the node
   * it follows. The other node may be any scroll container or an
   * editable, which scrolls its own text; the offset is clamped to the
   * follower's own range, so give it content as tall as the text.
   *
   * The follower may be `overflow: 'hidden'`, which is otherwise never
   * scrolled: following makes it scrolled, and nothing but the leader
   * moves it.
   */
  scrollWith: defineProperty<UiNode | null | undefined>({
    name: 'scrollWith',
    defaultValue: undefined,
    inherited: false,
    // Layout as well: it can make an `overflow: 'hidden'` box scrolled.
    // And semantics: a follower is not a scroller of its own.
    affects: L | T | S
  }),

  /** Which axes `scrollWith` follows: 'both' (default), 'x' or 'y'. */
  scrollWithAxis: defineProperty<'x' | 'y' | 'both' | undefined>({
    name: 'scrollWithAxis',
    defaultValue: undefined,
    inherited: false,
    affects: T
  }),

  /**
   * What happens to a wheel delta this node cannot use.
   *
   * Named after the CSS property it means the same thing as.
   * `'auto'`, the default, chains the leftover to the nearest
   * ancestor that can scroll — and when nothing in the runtime can,
   * lets it out to whatever the canvas is embedded in, so a page
   * around the canvas keeps scrolling. `'contain'` keeps it: the
   * chain stops at this node and the shell prevents the browser's
   * default.
   *
   * The distinction only matters at the point where scrolling runs
   * out, which is exactly where getting it wrong is most visible. An
   * app that fills the viewport wants `'contain'` on its root and
   * nothing outside it moves; a live example embedded in an article
   * wants the default, or the article stops scrolling whenever the
   * cursor crosses the canvas.
   *
   * Unlike the CSS property it is honoured on any node, not only a
   * scroll container. An app's root is rarely one, and neither is a
   * canvas that pans and zooms on the wheel itself — which wants
   * `'contain'` so a ctrl-wheel, or a trackpad pinch, zooms the canvas
   * and not the page around it.
   *
   * Like `scrollBehavior`, this is read by the input layer and
   * affects nothing laid out or painted.
   */
  overscrollBehavior: defineProperty<'auto' | 'contain' | undefined>({
    name: 'overscrollBehavior',
    defaultValue: undefined,
    inherited: false,
    affects: DirtyFlags.None
  }),

  /**
   * Makes a scroll container come to rest on its snap points: the
   * nodes inside it that set `scrollSnapAlign`, as CSS's
   * `scroll-snap-type` does for a carousel.
   *
   * When a scroll a person made is over (the wheel stops, a finger lifts
   * and its fling runs out, a scrollbar is let go, a key's scroll
   * lands), the container glides to the nearest snap point on each axis
   * it scrolls. `'mandatory'` always does; `'proximity'` only when the
   * nearest is within a third of the container's size, so a long list
   * read in the middle of a run stays where it was left. A scroll the
   * application makes, by writing `scrollX` or `scrollY`, is left where
   * it was written.
   *
   * Read by the runtime's scrolling, like `scrollBehavior`; it affects
   * nothing laid out or painted.
   */
  scrollSnapType: defineProperty<'mandatory' | 'proximity' | undefined>({
    name: 'scrollSnapType',
    defaultValue: undefined,
    inherited: false,
    affects: DirtyFlags.None
  }),

  /**
   * Makes the node a snap point of the scroll container above it that
   * has a `scrollSnapType`, aligned at its start, centre or end with the
   * container's: CSS's `scroll-snap-align`. Start and end follow the
   * reading direction across, and are top and bottom down.
   */
  scrollSnapAlign: defineProperty<'start' | 'center' | 'end' | undefined>({
    name: 'scrollSnapAlign',
    defaultValue: undefined,
    inherited: false,
    affects: DirtyFlags.None
  }),

  /**
   * `'none'` opts out of the focus anchor: a layout that moves the
   * focused node within its scroll container leaves the container's
   * offset alone, so the node moves on screen as its box moved.
   *
   * Named after the CSS property it means the same thing as, and read
   * where CSS reads it: on the focused node or any node above it, up to
   * and including its scroll container. On a node it covers the node
   * and everything inside it; on a scroll container, every focused node
   * it holds. `'auto'`, the default, holds the focused node still.
   *
   * The case it is for: a node that moves its own box to keep what it
   * draws still. A canvas that grows up or left moves its box up by as
   * much as it grew and draws its content that much lower in it, so the
   * content is where it was; anchoring would scroll by the move and
   * carry the content away. CSS would pick another anchor then; the
   * runtime anchors only the focused node, so with `'none'` nothing is
   * anchored for that layout.
   *
   * `ScrollService.keepInPlace` holds are not affected: a node asked for
   * by name is held whatever this says.
   *
   * Read before each layout, so it affects nothing laid out or painted.
   */
  overflowAnchor: defineProperty<'auto' | 'none' | undefined>({
    name: 'overflowAnchor',
    defaultValue: undefined,
    inherited: false,
    affects: DirtyFlags.None
  }),

  // -------------------------------------------------------------------------
  // Interaction and internal markers
  // -------------------------------------------------------------------------

  /** False skips the node itself in hit testing; its children still hit. */
  hitTestable: defineProperty<boolean | undefined>({
    name: 'hitTestable',
    defaultValue: undefined,
    inherited: false,
    affects: DirtyFlags.Properties
  }),

  /**
   * Grows the area that takes a press past the node's box, without
   * moving or sizing anything: a 26 pixel checkbox with `hitSlop={11}`
   * is pressed anywhere in the 48 pixel square around it.
   *
   * What CSS does with an invisible `::before` at a negative inset, and
   * React Native with `hitSlop`. One number grows every side, or
   * `{ top, right, bottom, left }` each side on its own; negative
   * values count as zero. Only the node itself is pressed in the slop,
   * not its children, and a clipping ancestor still clips it. Where
   * slop overlaps a sibling painted later, the sibling wins, as it
   * would over the node's own box.
   */
  hitSlop: defineProperty<UiHitSlop | undefined>({
    name: 'hitSlop',
    defaultValue: undefined,
    inherited: false,
    // Transform, not Properties: like a transform, it is read off the
    // node by the hit test, and a change has to fill the cached
    // subtree bounds in again (`LayoutEngine.subtreeBoundsFor`), which
    // would otherwise pass over a press in the new slop.
    affects: DirtyFlags.Transform,
    compare: hitSlopsEqual
  }),

  /** Set by LazyColumn/LazyRow on each mounted item wrapper: its index. */
  virtualIndex: defineProperty<number | undefined>({
    name: 'virtualIndex',
    defaultValue: undefined,
    inherited: false,
    affects: DirtyFlags.Properties
  }),

  /** Set by LazyGrid on its header: the content above the first row. */
  virtualLead: defineProperty<boolean | undefined>({
    name: 'virtualLead',
    defaultValue: undefined,
    inherited: false,
    affects: DirtyFlags.Properties
  }),

  /** Set by LazyColumn/LazyRow on the scroll container: its UiVirtualWindow. */
  virtualWindow: defineProperty<UiVirtualWindow | undefined>({
    name: 'virtualWindow',
    defaultValue: undefined,
    inherited: false,
    affects: DirtyFlags.Properties
  }),

  /** Set by LazySheet on the scroll container: its UiVirtualSheet. */
  virtualSheet: defineProperty<UiVirtualSheet | undefined>({
    name: 'virtualSheet',
    defaultValue: undefined,
    inherited: false,
    affects: DirtyFlags.Properties
  }),

  // -------------------------------------------------------------------------
  // Environment provider properties
  // -------------------------------------------------------------------------

  theme: defineProperty<UiTheme | undefined>({
    name: 'theme',
    defaultValue: undefined,
    inherited: false,
    affects: E
  }),

  /**
   * What the person points with in this subtree, `fine` or `coarse`,
   * over the device's: a design tool's frame drawn as a phone says
   * `coarse`, and the controls in it grow to a finger's size. See
   * `UiPointer`.
   */
  pointer: defineProperty<UiPointer | undefined>({
    name: 'pointer',
    defaultValue: undefined,
    inherited: false,
    affects: E
  }),

  /**
   * Provides `UiEnvironmentKeys.textScale` to this element's subtree:
   * every font size, line height and letter spacing in it is drawn this
   * many times larger. The runtime sets it on the root from the
   * browser's text-size setting; `textScale={1}` on an element keeps
   * the text inside it at its written size.
   */
  textScale: defineProperty<number | undefined>({
    name: 'textScale',
    defaultValue: undefined,
    inherited: false,
    affects: E
  }),

  /**
   * The type this element and its subtree are written in: a role in
   * the theme's scale (`textStyle="title"`), or a style of its own.
   *
   * A role is looked up in the theme the element is under, so the same
   * `title` is one size on a phone theme and another on a dense one,
   * and neither is written on the element. `UiGraph` resolves it while
   * it builds the environment, which is the same place the theme it
   * resolves against arrives.
   */
  textStyle: defineProperty<UiTextStyle | UiTypographyRole | undefined>({
    name: 'textStyle',
    defaultValue: undefined,
    inherited: false,
    affects: E
  }),

  contentColor: defineProperty<UiColorValue | undefined>({
    name: 'contentColor',
    defaultValue: undefined,
    inherited: false,
    affects: E
  }),

  /** Values for keys of the application's own, provided to the subtree; see `UiProvision`. */
  provide: defineProperty<readonly UiProvision[] | undefined>({
    name: 'provide',
    defaultValue: undefined,
    inherited: false,
    affects: E
  }),

  /**
   * Declares this node a size query container: its content size is
   * published to the subtree through `UiEnvironmentKeys.containerSize`,
   * so a descendant can lay itself out from the room it has rather
   * than from the window's width.
   *
   * The value is the source object, not the size. `Responsive` builds
   * one and feeds it; an author who wants the size somewhere the
   * helper's children cannot reach builds a `UiContainerSizeSource`,
   * puts it here, and attaches `sizeContainer` with the same object.
   */
  containerSize: defineProperty<UiContainerSize | undefined>({
    name: 'containerSize',
    defaultValue: undefined,
    inherited: false,
    affects: E
  }),

  /**
   * What is in the way of the content in this subtree, on each edge.
   *
   * A `UiInsetRegistry` an application provides once at its root; a
   * floating bar publishes into it with `publishInset`, and a scrolling
   * screen keeps clear of whatever is in it with `insetPadding`. See
   * `environment/UiInsets.ts`.
   */
  insets: defineProperty<UiInsetSource | undefined>({
    name: 'insets',
    defaultValue: undefined,
    inherited: false,
    affects: E
  }),

  // -------------------------------------------------------------------------
  // Visual state
  // -------------------------------------------------------------------------

  visualState: defineProperty<UiVisualStateSet>({
    name: 'visualState',
    defaultValue: defaultVisualState,
    inherited: false,
    affects: P,
    compare: visualStatesEqual
  }),

  // -------------------------------------------------------------------------
  // Painting
  // -------------------------------------------------------------------------

  /**
   * What an application draws into a node itself.
   *
   * Layout as well as paint, for the reason `text` carries layout: a
   * painter may declare an intrinsic size, and a node sized by its
   * content has to be measured again when that content changes. Only
   * then, though: a new picture that declares the same intrinsic size
   * as the old one (usually none) is a repaint and re-measures nothing,
   * however the node is sized (`narrowEffects`).
   *
   * See `rendering/PaintSurface.ts` for the vocabulary.
   */
  paint: defineProperty<UiPaint | undefined>({
    name: 'paint',
    defaultValue: undefined,
    inherited: false,
    affects: L | P,
    compare: paintValuesEqual,
    // A new picture that declares the same intrinsic size cannot move
    // anything: repaint it and lay out nothing.
    narrowEffects: (previous, next, flags) =>
      previous?.intrinsicWidth === next?.intrinsicWidth && previous?.intrinsicHeight === next?.intrinsicHeight
        ? flags & ~L
        : flags
  }),

  /** A static vector shape: `rendering/PaintSurface.ts`'s `UiPath`. */
  path: defineProperty<UiPath | undefined>({
    name: 'path',
    defaultValue: undefined,
    inherited: false,
    affects: P,
    compare: pathValuesEqual
  }),

  /**
   * SVG path data the node's painted content is clipped to, in its own
   * logical pixels. A rounded mask, without the painter restating it.
   */
  clipPath: defineProperty<string | undefined>({
    name: 'clipPath',
    defaultValue: undefined,
    inherited: false,
    affects: P
  }),

  /**
   * Blurs, by a radius in logical pixels. A `paint` element's, or a
   * node drawing a `path`, its picture alone. Anything else, the node
   * and everything in it, as CSS's `filter: blur()`: both backends draw
   * the subtree into a layer and draw the layer back through the blur,
   * which spreads three times the radius past what it blurs. What lies
   * behind a node is `backdropBlur`.
   */
  blur: defineProperty<number | undefined>({
    name: 'blur',
    defaultValue: undefined,
    inherited: false,
    affects: P
  }),

  /**
   * Takes the colour out of the node and everything in it, as CSS's
   * `filter: grayscale()`: 1 is wholly grey, 0 leaves it as it is, and
   * between them it is part way. Both backends draw the subtree into a
   * layer and draw the layer back through the filter, as `blur` does,
   * and the two go together.
   */
  grayscale: defineProperty<number | undefined>({
    name: 'grayscale',
    defaultValue: undefined,
    inherited: false,
    affects: P
  }),

  /**
   * Blurs what is drawn behind the node, inside its box and its corner
   * radius, by a radius in logical pixels: CSS's
   * `backdrop-filter: blur()`.
   *
   * Not `blur`, which blurs the node's own picture. The node's own
   * background, drawn over the blurred backdrop, is what tints it, so a
   * frosted panel is a translucent `backgroundColor` with this beside
   * it. Drawn on the surface, and inside an opacity group, a scroll
   * layer or a kept subtree, where what is behind is what of that layer
   * is drawn under the node. WebGPU copies it out of the texture it is
   * drawing into and blurs it in two passes; a context that only
   * records, to be drawn later, draws the node without the blur.
   */
  backdropBlur: defineProperty<number | undefined>({
    name: 'backdropBlur',
    defaultValue: undefined,
    inherited: false,
    affects: P
  })
} as const;

export type UiPropertyName = keyof typeof UiProperties;

/** The value type a property definition was declared with. */
export type UiPropertyValueOf<D> = D extends UiPropertyDefinition<infer T> ? T : never;

/**
 * Property name → value type, derived from the registry so that the
 * authoring types (`TextProps`, `RowProps`, …) can never disagree with
 * what the runtime reads.
 */
export type UiPropertyValues = {
  readonly [K in UiPropertyName]: UiPropertyValueOf<(typeof UiProperties)[K]>;
};

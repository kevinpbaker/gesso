import type { UiColorName } from '../environment/UiColors';
import type { UiShapeName } from '../environment/UiShapes';
import type { UiSpacingName } from '../environment/UiSpacing';
import type { UiLength } from '../layout/UiLength';
import type { UiColor } from './UiColor';
import type { UiBorderRadius } from './UiBorderRadius';

/**
 * Value vocabularies for the string-valued properties.
 *
 * These are the words the layout engine, the renderers and the input
 * layer actually compare against. They live here, next to the
 * registry, so that a property's type in `UiProperties` is the single
 * source of truth for both the runtime and the authoring types derived
 * from it (see `UiElementProps`).
 */

/**
 * Alignment of children along an axis. Which words apply depends on
 * whether the axis is a flex container's main axis (`start`, `center`,
 * `end`, `space-*`), its cross axis (`start`, `center`, `end`,
 * `stretch`, `baseline`), a stack or a grid cell (`start`, `center`,
 * `end`, `stretch`). The engine ignores a word that does not apply.
 */
export type UiAlignment =
  | 'start'
  | 'center'
  | 'end'
  | 'stretch'
  | 'baseline'
  | 'space-between'
  | 'space-around'
  | 'space-evenly';

/** Per-child override of the parent's alignment on one axis. */
export type UiSelfAlignment = 'start' | 'center' | 'end' | 'stretch' | 'baseline';

/** Distribution of a wrapping container's lines or a grid's tracks. */
export type UiContentDistribution =
  | 'stretch'
  | 'start'
  | 'center'
  | 'end'
  | 'space-between'
  | 'space-around'
  | 'space-evenly';

export type UiFlexWrap = 'nowrap' | 'wrap' | 'wrap-reverse';

/**
 * Main-axis direction of a flex or scroll container. `horizontal` and
 * `vertical` are accepted as synonyms of `row` and `column`.
 */
export type UiDirection = 'row' | 'column' | 'row-reverse' | 'column-reverse' | 'horizontal' | 'vertical';

export type UiGridAutoFlow = 'row' | 'column';

/**
 * Which axis a nested grid takes from its parent's tracks. Only the
 * column axis exists: see the `subgrid` property.
 */
export type UiSubgridAxis = 'columns';

export const UI_SUBGRID_AXES: readonly UiSubgridAxis[] = ['columns'];

/** Validates the `subgrid` prop the way `role` and `states` are validated. */
export function validateSubgrid(value: unknown): string | undefined {
  if (value === undefined || value === 'columns') {
    return undefined;
  }
  return (
    `Unknown subgrid axis '${String(value)}'. ` +
    `Only 'columns' is supported: a virtualized table's parent cannot see the rows that are not mounted, ` +
    `so its row tracks are not something a row could share.`
  );
}

export type UiPosition = 'static' | 'relative' | 'absolute' | 'sticky';

export type UiOverflow = 'visible' | 'hidden' | 'scroll' | 'auto';

/**
 * Side and alignment of an anchored node against its anchor, or `over`
 * it: laid over the anchor's box, grown by the offset on every side.
 */
export type UiPlacement =
  | 'over'
  | 'top'
  | 'top-start'
  | 'top-end'
  | 'bottom'
  | 'bottom-start'
  | 'bottom-end'
  | 'left'
  | 'left-start'
  | 'left-end'
  | 'right'
  | 'right-start'
  | 'right-end';

export type UiTextWrapValue = 'word' | 'char' | 'none' | 'break-word' | 'anywhere';

export type UiTextOverflowValue = 'clip' | 'ellipsis';

export type UiHyphensValue = 'none' | 'manual' | 'auto';

/**
 * Where a line sits in its box. `start` and `end` follow the paragraph's
 * `textDirection`, as CSS's do, and `start` is the default: a right-to-left
 * paragraph aligns right without being told to.
 */
/** `justify` stretches a wrapped line's spaces to fill the box, as CSS's `text-align: justify`; its last line, a line ending in a forced break, and a line of one word start-align. */
export type UiTextAlign = 'start' | 'end' | 'left' | 'center' | 'right' | 'justify';

export type UiTextDirection = 'ltr' | 'rtl';

export type UiVerticalAlign = 'top' | 'middle' | 'bottom';

export type UiObjectFit = 'fill' | 'cover' | 'contain' | 'none';

/**
 * Where a picture sits in its box when `objectFit` leaves room or cuts
 * some off, as CSS's `object-position`: each of `x` and `y` is a share
 * of the room, 0 at the start (left, top), 0.5 in the middle, 1 at the
 * end (right, bottom). CSS's `right` is `{ x: 1, y: 0.5 }`, and
 * `center bottom` is `{ x: 0.5, y: 1 }`.
 */
export interface UiObjectPosition {
  readonly x: number;
  readonly y: number;
}

/** `'none'` blocks the node and its subtree; `'auto'` cannot re-enable a node under a `'none'` ancestor. See the `pointerEvents` property. */
export type UiPointerEvents = 'auto' | 'none';

/**
 * How far past its box a node takes a press, in logical pixels: one
 * number for every side, or each side by name. See the `hitSlop`
 * property.
 */
export type UiHitSlop =
  | number
  | { readonly top?: number; readonly right?: number; readonly bottom?: number; readonly left?: number };

/** A hit slop, side by side, as the hit tester reads it: each side a finite number of pixels, zero or more. */
export interface UiHitSlopEdges {
  readonly top: number;
  readonly right: number;
  readonly bottom: number;
  readonly left: number;
}

function slopSide(value: unknown): number {
  return typeof value === 'number' && Number.isFinite(value) && value > 0 ? value : 0;
}

/**
 * A `hitSlop` value as four sides, or null when it grows nothing, so the
 * hit tester's common case (no slop) reads one property and stops.
 */
export function normalizeHitSlop(value: UiHitSlop | undefined | null): UiHitSlopEdges | null {
  if (value === undefined || value === null) {
    return null;
  }
  if (typeof value === 'number') {
    const side = slopSide(value);
    return side === 0 ? null : { top: side, right: side, bottom: side, left: side };
  }
  const edges = {
    top: slopSide(value.top),
    right: slopSide(value.right),
    bottom: slopSide(value.bottom),
    left: slopSide(value.left)
  };
  return edges.top === 0 && edges.right === 0 && edges.bottom === 0 && edges.left === 0 ? null : edges;
}

/** Whether two `hitSlop` values grow the same sides by the same amounts; a fresh object each render is no change. */
export function hitSlopsEqual(a: UiHitSlop | undefined, b: UiHitSlop | undefined): boolean {
  if (a === b) {
    return true;
  }
  const left = normalizeHitSlop(a);
  const right = normalizeHitSlop(b);
  if (left === null || right === null) {
    return left === right;
  }
  return (
    left.top === right.top && left.right === right.right && left.bottom === right.bottom && left.left === right.left
  );
}

/** A CSS font weight: a number, a numeric string, or a keyword. */
export type UiFontWeight = number | `${number}` | 'normal' | 'bold' | 'lighter' | 'bolder';

/**
 * The CSS cursor names a shell may show over the hovered node. Set on
 * an element or any ancestor; the runtime reports the nearest one to
 * the shell, which puts it on the canvas.
 */
export type UiCursor =
  | 'default'
  | 'pointer'
  | 'text'
  | 'move'
  | 'grab'
  | 'grabbing'
  | 'crosshair'
  | 'not-allowed'
  | 'wait'
  | 'progress'
  | 'help'
  | 'none'
  | 'col-resize'
  | 'row-resize'
  | 'ew-resize'
  | 'ns-resize'
  | 'nesw-resize'
  | 'nwse-resize'
  | 'zoom-in'
  | 'zoom-out';

/**
 * A name in the theme's color palette, resolved at paint time: a stock
 * name, or one an application declared through `UiColorExtensions`.
 */
export type UiThemeColorName = UiColorName;

/**
 * What a color property accepts: a `UiColor`, a theme palette name
 * (`'primary'`), or a CSS color string (`'#1f6feb'`, `'red'`). The
 * palette names are listed so they complete; the open string keeps hex
 * and named CSS colors legal.
 */
export type UiColorValue = UiColor | UiThemeColorName | (string & {});

/**
 * What a border radius property accepts: a number, a per-corner
 * `UiBorderRadius`, or a name in the theme's shape scale
 * (`'medium'`), resolved at paint.
 *
 * Unlike `UiColorValue` this is *not* widened with `(string & {})`. A
 * colour has to stay open because hex and CSS names are legal values;
 * a radius has no such literal spelling, so every string here is meant
 * to be a scale name and one that is not should not compile. An
 * application with its own steps declares them through
 * `UiShapeExtensions`.
 */
export type UiBorderRadiusValue = UiBorderRadius | number | UiShapeName;

/**
 * What `gap` and the paddings accept: a number of pixels, or a step of
 * the theme's spacing scale (`'medium'`), resolved as the element is
 * laid out (`resolveSpacingValue`).
 *
 * Closed, as `UiBorderRadiusValue` is: a space has no other literal
 * spelling, so a string that is not a step should not compile. An
 * application with steps of its own declares them through
 * `UiSpacingExtensions`.
 */
export type UiSpacingValue = number | UiSpacingName;

/** What the margins accept: a length (`auto` and a percentage included), or a step of the theme's spacing scale. */
export type UiMarginValue = UiLength | UiSpacingName;

import { CARET_WIDTH } from '../editing/UiEditable';
import type { UiNode } from '../graph/UiNode';
import { UiNodeType } from '../graph/UiNodeType';
import type { LayoutRecord } from './LayoutRecord';
import type { LayoutBox } from './LayoutTypes';

/** Thickness of an overlay scrollbar thumb. */
export const SCROLLBAR_THICKNESS = 6;
/** Gap between the thumb and the container's edges. */
export const SCROLLBAR_INSET = 2;
/** Shortest thumb, so a long list still shows something to grab. */
export const SCROLLBAR_MIN_THUMB = 24;
/** Distance from the end edge within which the pointer reveals the bar. */
export const SCROLLBAR_HOVER_ZONE = 16;

/**
 * How far content must pass its container before there is a bar for it,
 * in pixels. Placing a box at a fraction of a pixel leaves its content a
 * rounding error wider than it, which is nothing to scroll to: the wheel
 * leaves the same half pixel alone.
 */
const SCROLLBAR_LEAST_OVERFLOW = 0.5;

export type ScrollbarAxis = 'x' | 'y';

/** A ScrollView, or any node with overflow 'scroll' or 'auto'. */
export function isScrollContainer(node: UiNode): boolean {
  if (node.type === UiNodeType.ScrollView) {
    return true;
  }
  const overflow = node.properties.get('overflow');
  return overflow === 'scroll' || overflow === 'auto';
}

/**
 * The node a `scrollWith` container follows, or null for one that
 * scrolls on its own. A follower has no scrollbar of its own, and what
 * would scroll it scrolls this instead.
 */
export function scrollLeaderOf(node: UiNode): UiNode | null {
  const leader = node.properties.get('scrollWith') as UiNode | null | undefined;
  return leader !== undefined && leader !== null && leader !== node ? leader : null;
}

/**
 * The furthest a record's content can be scrolled along an axis.
 *
 * The one answer the layout engine's clamp, the scrollbars and the
 * scroll sinks all read, so a wheel stops exactly where the caret
 * would. A field may go one caret width past its text, so that a
 * caret at the very end is inside the box and not on the clipped
 * edge; a field wide enough for its text gets no allowance, or the
 * line would shift by a pixel the moment the caret reached the end.
 */
export function scrollRange(rec: LayoutRecord, axis: ScrollbarAxis): number {
  const overflow = axis === 'y' ? rec.contentHeight - rec.height : rec.contentWidth - rec.width;
  if (!(overflow > 0)) {
    return 0;
  }
  return rec.scrollsText ? overflow + CARET_WIDTH : overflow;
}

/**
 * Whether a record scrolls from its right edge: a scroll container that
 * reads right to left.
 *
 * Its content starts at the right and overflows to the left, so its
 * horizontal offset follows CSS: 0 shows the start edge, and the offset
 * runs down to minus the overflow to show the rest. A field is left
 * out: it scrolls its own text by the caret (see
 * `LayoutEngine.textScrollAdjustment`), from 0 up, in either direction.
 */
export function scrollsFromRight(rec: LayoutRecord): boolean {
  return rec.mirrored && rec.scrollable && !rec.scrollsText;
}

/** The offsets a record can be scrolled between along an axis. */
export interface ScrollBounds {
  readonly min: number;
  readonly max: number;
}

/**
 * The lowest and highest offset along an axis: `[0, scrollRange]`, or
 * `[-scrollRange, 0]` across a container that scrolls from its right
 * edge. Every clamp of an offset reads this, so the engine, the wheel,
 * a scrollbar drag and a reveal agree about where the content ends in
 * both directions.
 */
export function scrollBounds(rec: LayoutRecord, axis: ScrollbarAxis): ScrollBounds {
  const range = scrollRange(rec, axis);
  return axis === 'x' && scrollsFromRight(rec) ? { min: -range, max: 0 } : { min: 0, max: range };
}

/** Whether content passes its container along an axis by enough to show a scrollbar for. */
export function overflowsForScrollbar(rec: LayoutRecord, axis: ScrollbarAxis): boolean {
  const overflow = axis === 'y' ? rec.contentHeight - rec.height : rec.contentWidth - rec.width;
  return overflow > SCROLLBAR_LEAST_OVERFLOW;
}

/**
 * One scrollbar's geometry, in the container's record coordinates
 * (pre-scroll, like the record box): the thumb rectangle and the
 * numbers that map pointer travel back to scroll offset.
 */
export interface ScrollbarThumb {
  axis: ScrollbarAxis;
  thumb: LayoutBox;
  /** Length of the track the thumb moves in. */
  track: number;
  /** How far the thumb can travel: track minus thumb length. */
  travel: number;
  /** contentExtent minus viewport: the scroll offset at full travel. */
  maxScroll: number;
  /** The container's extent along the axis: one page. */
  viewport: number;
}

/**
 * The scrollbars a scroll container shows: one per axis whose content
 * overflows. Renderers draw exactly these rectangles and the hit
 * tester grabs them, so what is seen is what is dragged.
 */
export function scrollbarThumbs(rec: LayoutRecord): {
  vertical: ScrollbarThumb | null;
  horizontal: ScrollbarThumb | null;
} {
  return { vertical: thumbFor(rec, 'y'), horizontal: thumbFor(rec, 'x') };
}

export function scrollbarThumb(rec: LayoutRecord, axis: ScrollbarAxis): ScrollbarThumb | null {
  return thumbFor(rec, axis);
}

function thumbFor(rec: LayoutRecord, axis: ScrollbarAxis): ScrollbarThumb | null {
  if (rec.hidesScrollbars) {
    return null;
  }
  const viewport = axis === 'y' ? rec.height : rec.width;
  const content = axis === 'y' ? rec.contentHeight : rec.contentWidth;
  if (!overflowsForScrollbar(rec, axis) || viewport <= 0) {
    return null;
  }
  const track = viewport - SCROLLBAR_INSET * 2;
  const length = Math.min(track, Math.max(SCROLLBAR_MIN_THUMB, (track * viewport) / content));
  const travel = Math.max(0, track - length);
  const maxScroll = scrollRange(rec, axis);
  // Measured from the low end of the bounds, so a right-to-left
  // container's thumb sits at the right while it shows its start edge
  // (an offset of 0, the top of its range) and moves left with it.
  const { min } = scrollBounds(rec, axis);
  const offset = (axis === 'y' ? rec.scrollY : rec.scrollX) - min;
  const along = SCROLLBAR_INSET + (maxScroll > 0 ? (travel * offset) / maxScroll : 0);
  const thumb: LayoutBox =
    axis === 'y'
      ? {
          // The vertical bar hangs on the edge a line of text ends at,
          // which is the left one when the container reads right to
          // left. The horizontal bar stays at the bottom either way.
          x: rec.mirrored ? rec.x + SCROLLBAR_INSET : rec.x + rec.width - SCROLLBAR_INSET - SCROLLBAR_THICKNESS,
          y: rec.y + along,
          width: SCROLLBAR_THICKNESS,
          height: length
        }
      : {
          x: rec.x + along,
          y: rec.y + rec.height - SCROLLBAR_INSET - SCROLLBAR_THICKNESS,
          width: length,
          height: SCROLLBAR_THICKNESS
        };
  return { axis, thumb, track, travel, maxScroll, viewport };
}

/**
 * Whether a point in the container's record space lies in the band
 * along the end edge where the bar lives (and where hovering reveals
 * it). Returns the axis, or null.
 */
export function scrollbarZoneAt(rec: LayoutRecord, x: number, y: number): ScrollbarAxis | null {
  const inside = x >= rec.x && x < rec.x + rec.width && y >= rec.y && y < rec.y + rec.height;
  if (!inside) {
    return null;
  }
  const inVerticalZone = rec.mirrored
    ? x < rec.x + SCROLLBAR_HOVER_ZONE
    : x >= rec.x + rec.width - SCROLLBAR_HOVER_ZONE;
  if (inVerticalZone && overflowsForScrollbar(rec, 'y')) {
    return 'y';
  }
  if (y >= rec.y + rec.height - SCROLLBAR_HOVER_ZONE && overflowsForScrollbar(rec, 'x')) {
    return 'x';
  }
  return null;
}

/**
 * The rectangle a press grabs a thumb by.
 *
 * The painted thumb is six pixels thick. Six pixels at the very edge
 * of a window is a hard thing to hit, and missing it is not a near
 * miss — the press lands on the track instead and pages a whole
 * screenful, which reads as the bar refusing to be dragged. So the
 * grab target is the thumb's length by the whole band that reveals it:
 * as easy to catch as it is to summon, which is what an overlay
 * scrollbar is expected to be. What is drawn is unchanged.
 */
export function scrollbarGrabBox(rec: LayoutRecord, bar: ScrollbarThumb): LayoutBox {
  if (bar.axis === 'y') {
    return {
      x: rec.mirrored ? rec.x : rec.x + rec.width - SCROLLBAR_HOVER_ZONE,
      y: bar.thumb.y,
      width: SCROLLBAR_HOVER_ZONE,
      height: bar.thumb.height
    };
  }
  return {
    x: bar.thumb.x,
    y: rec.y + rec.height - SCROLLBAR_HOVER_ZONE,
    width: bar.thumb.width,
    height: SCROLLBAR_HOVER_ZONE
  };
}

export function pointInBox(box: LayoutBox, x: number, y: number): boolean {
  return x >= box.x && x < box.x + box.width && y >= box.y && y < box.y + box.height;
}

import type { UiNode } from '../graph/UiNode';
import type { UiBorderEdges } from '../properties/UiBorderStyle';
import { fitBorderRadius, type UiBorderRadius } from '../properties/UiBorderRadius';
import type { PaintState } from './PaintState';

/**
 * Where a box that clips (`overflow` hidden, scroll or auto, a
 * ScrollView) cuts its children: inside its border, as CSS clips to the
 * padding box. A child's fill that reaches the box's edge stops at the
 * border's inner edge, so the border the box painted before its
 * children still shows, at the corners too.
 */
export interface OverflowClip {
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
  /** The inner corners: each outer corner less its border, never below 0. */
  readonly radius: UiBorderRadius;
}

/** The width of each side's border, in the box's own units. */
export interface ClipBorder {
  readonly top: number;
  readonly right: number;
  readonly bottom: number;
  readonly left: number;
}

const NO_BORDER: ClipBorder = { top: 0, right: 0, bottom: 0, left: 0 };

/**
 * Each side's border, as the box paints it: the edge `borders()` draws
 * on that side (`borderEdges`), else `borderWidth` when the box has a
 * border colour. `width` is `borderWidth` as the renderer draws it, so
 * snapped where the band is snapped.
 */
export function clipBorder(node: UiNode, paint: PaintState, width: number = paint.borderWidth): ClipBorder {
  const all = width > 0 && paint.borderColor !== undefined ? width : 0;
  const edges = node.properties.get('borderEdges') as UiBorderEdges | undefined;
  if (edges === undefined) {
    return all === 0 ? NO_BORDER : { top: all, right: all, bottom: all, left: all };
  }
  const side = (edge: number | undefined) => (edge === undefined ? all : Math.max(0, edge));
  return { top: side(edges.top), right: side(edges.right), bottom: side(edges.bottom), left: side(edges.left) };
}

/**
 * The clip of a box at `box` with corners `radius` and borders `border`.
 *
 * CSS's inner corner is an ellipse, the outer radius less the side's
 * width each way (`r - left` across, `r - top` down). The renderers cut
 * circles, so each corner takes the larger of the two: a circle that
 * cuts at least what the ellipse cuts, so a child never paints over the
 * border. With the same width on both sides of a corner it is the
 * ellipse; with different widths it cuts a little more than CSS.
 */
export function overflowClip(
  box: { readonly x: number; readonly y: number; readonly width: number; readonly height: number },
  radius: UiBorderRadius,
  border: ClipBorder
): OverflowClip {
  const outer = fitBorderRadius(radius, box.width, box.height);
  const corner = (r: number, across: number, down: number) => Math.max(0, r - Math.min(across, down));
  return {
    x: box.x + border.left,
    y: box.y + border.top,
    width: Math.max(0, box.width - border.left - border.right),
    height: Math.max(0, box.height - border.top - border.bottom),
    radius: {
      topLeft: corner(outer.topLeft, border.left, border.top),
      topRight: corner(outer.topRight, border.right, border.top),
      bottomRight: corner(outer.bottomRight, border.right, border.bottom),
      bottomLeft: corner(outer.bottomLeft, border.left, border.bottom)
    }
  };
}

/** Whether the point `(x, y)` lies inside `clip`, its corners included. */
export function insideClip(clip: OverflowClip, x: number, y: number): boolean {
  if (x < clip.x || y < clip.y || x > clip.x + clip.width || y > clip.y + clip.height) {
    return false;
  }
  const r = fitBorderRadius(clip.radius, clip.width, clip.height);
  const right = clip.x + clip.width;
  const bottom = clip.y + clip.height;
  // Each corner: its radius, its centre, and which way is out of it.
  const corners: readonly [number, number, number, number, number][] = [
    [r.topLeft, clip.x + r.topLeft, clip.y + r.topLeft, -1, -1],
    [r.topRight, right - r.topRight, clip.y + r.topRight, 1, -1],
    [r.bottomRight, right - r.bottomRight, bottom - r.bottomRight, 1, 1],
    [r.bottomLeft, clip.x + r.bottomLeft, bottom - r.bottomLeft, -1, 1]
  ];
  for (const [radius, cx, cy, sx, sy] of corners) {
    if (radius > 0 && (x - cx) * sx > 0 && (y - cy) * sy > 0 && (x - cx) ** 2 + (y - cy) ** 2 > radius ** 2) {
      return false;
    }
  }
  return true;
}

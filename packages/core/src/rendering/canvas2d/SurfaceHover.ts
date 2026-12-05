import { UiNodeType } from '../../graph/UiNodeType';
import type { UiNode } from '../../graph/UiNode';
import { isNodeHitTestable, isSubtreeInert } from '../../input/UiInteraction';
import type { LayoutRecord } from '../../layout/LayoutRecord';
import { parseTransform, type UiTransform } from '../../properties/UiTransform';

/**
 * The boxes of a `surfaceHover` subtree a pointer can land on, for the
 * page to answer hover itself.
 *
 * Hover waits on this thread: the page holds the move for a frame, the
 * worker hit-tests it, draws the outline and sends it back. Given the
 * boxes the hit test would have found, the page outlines the right one
 * on the frame the pointer moves, and this thread's own drawing of the
 * hover takes over once it has caught up.
 *
 * Each box is eight numbers, in the units a surface's tiles are laid on:
 * its bounds, then the clip its ancestors in the subtree put on it.
 * Boxes are in paint order, so the last one under a point is the one on
 * top, which is the order `UiHitTester.hitStack` reports from the end.
 */

/** Numbers a box takes in a `SurfaceHoverUpdate`'s `boxes`. */
export const HOVER_BOX_STRIDE = 8;

/** A surface's `surfaceHover` subtrees, sent when one changed, came or went. */
export interface SurfaceHoverUpdate {
  readonly surface: string;
  /** Every subtree's id, in paint order; the page forgets those not here. */
  readonly roots: readonly number[];
  /** The subtrees whose boxes changed, new ones included. */
  readonly changed: readonly SurfaceHoverRoot[];
}

/** One `surfaceHover` subtree's boxes and how its outline is drawn. */
export interface SurfaceHoverRoot {
  /** Which subtree, stable while it stays under the content. */
  readonly root: number;
  readonly boxes: Float64Array;
  /** The outline's colour, as CSS. */
  readonly color: string;
  /** The outline's width, in screen pixels. */
  readonly width: number;
}

/**
 * The transform a walk is under, as a canvas keeps one, with the calls
 * the renderer's placement helpers make on a context.
 */
export class HoverMatrix {
  private m: [number, number, number, number, number, number] = [1, 0, 0, 1, 0, 0];
  private readonly saved: [number, number, number, number, number, number][] = [];

  save(): void {
    this.saved.push([...this.m]);
  }
  restore(): void {
    this.m = this.saved.pop() ?? this.m;
  }
  translate(x: number, y: number): void {
    this.transform(1, 0, 0, 1, x, y);
  }
  scale(x: number, y: number): void {
    this.transform(x, 0, 0, y, 0, 0);
  }
  rotate(angle: number): void {
    const cos = Math.cos(angle);
    const sin = Math.sin(angle);
    this.transform(cos, sin, -sin, cos, 0, 0);
  }
  transform(a: number, b: number, c: number, d: number, e: number, f: number): void {
    const m = this.m;
    this.m = [
      m[0] * a + m[2] * b,
      m[1] * a + m[3] * b,
      m[0] * c + m[2] * d,
      m[1] * c + m[3] * d,
      m[0] * e + m[2] * f + m[4],
      m[1] * e + m[3] * f + m[5]
    ];
  }

  /** The bounds of a rectangle once transformed: `[left, top, right, bottom]` written into `out` at `at`. */
  mapRect(x: number, y: number, width: number, height: number, out: number[], at: number): void {
    const m = this.m;
    let left = Infinity;
    let top = Infinity;
    let right = -Infinity;
    let bottom = -Infinity;
    for (const px of [x, x + width]) {
      for (const py of [y, y + height]) {
        const tx = m[0] * px + m[2] * py + m[4];
        const ty = m[1] * px + m[3] * py + m[5];
        left = Math.min(left, tx);
        top = Math.min(top, ty);
        right = Math.max(right, tx);
        bottom = Math.max(bottom, ty);
      }
    }
    out[at] = left;
    out[at + 1] = top;
    out[at + 2] = right;
    out[at + 3] = bottom;
  }
}

/** Places a node's subtree as its transform does, on what the walk is under. */
export type HoverTransformer = (matrix: HoverMatrix, rec: LayoutRecord, transform: UiTransform) => void;

const UNCLIPPED = [-Infinity, -Infinity, Infinity, Infinity] as const;

/**
 * The boxes under `root` (itself left out) a hit test can land on, by
 * its rules: an inert subtree (disabled, invisible, transparent) is
 * passed over whole; under `pointerEvents: 'none'` and on a node that
 * is not `hitTestable` a box is left out, but what it holds is not; a
 * clipping node clips what it holds, which its scroll offset moves.
 * `matrix` is what the root is under; `pointerNone` whether it is under
 * a 'none' already.
 */
export function collectHoverBoxes(
  root: UiNode,
  layout: { recordFor(node: UiNode): LayoutRecord | undefined },
  matrix: HoverMatrix,
  applyTransform: HoverTransformer,
  pointerNone: boolean
): Float64Array {
  const out: number[] = [];
  const visit = (node: UiNode, clip: readonly number[], parentNone: boolean): void => {
    if (isSubtreeInert(node)) {
      return;
    }
    const own = node.properties.get('pointerEvents');
    const none = own === 'none' ? true : own === 'auto' ? false : parentNone;
    if (node.type === UiNodeType.Fragment) {
      for (let child = node.firstChild; child !== null; child = child.nextSibling) {
        visit(child, clip, none);
      }
      return;
    }
    const rec = layout.recordFor(node);
    if (rec === undefined) {
      return;
    }
    matrix.save();
    if (rec.stickyOffsetX !== 0 || rec.stickyOffsetY !== 0) {
      matrix.translate(rec.stickyOffsetX, rec.stickyOffsetY);
    }
    const raw = node.properties.get('transform');
    const transform = raw === undefined ? undefined : parseTransform(raw);
    if (transform !== undefined) {
      applyTransform(matrix, rec, transform);
    }
    const at = out.length;
    matrix.mapRect(rec.x, rec.y, rec.width, rec.height, out, at);
    let inner = clip;
    if (rec.clips) {
      inner = [
        Math.max(clip[0]!, out[at]!),
        Math.max(clip[1]!, out[at + 1]!),
        Math.min(clip[2]!, out[at + 2]!),
        Math.min(clip[3]!, out[at + 3]!)
      ];
    }
    if (node !== root && !none && isNodeHitTestable(node)) {
      out.push(clip[0]!, clip[1]!, clip[2]!, clip[3]!);
    } else {
      out.length = at;
    }
    if (rec.clips && rec.scrollable) {
      matrix.translate(-rec.scrollX, -rec.scrollY);
    }
    const order = rec.paintOrder;
    if (order !== null && order !== undefined) {
      for (const child of order) {
        visit(child, inner, none);
      }
    } else {
      for (let child = node.firstChild; child !== null; child = child.nextSibling) {
        visit(child, inner, none);
      }
    }
    matrix.restore();
  };
  visit(root, UNCLIPPED, pointerNone);
  return new Float64Array(out);
}

/** The index of the topmost box under a point, in the boxes' units; -1 when none is. */
export function pickHoverBox(boxes: Float64Array, x: number, y: number): number {
  for (let i = boxes.length - HOVER_BOX_STRIDE; i >= 0; i -= HOVER_BOX_STRIDE) {
    if (
      x >= boxes[i]! &&
      x < boxes[i + 2]! &&
      y >= boxes[i + 1]! &&
      y < boxes[i + 3]! &&
      x >= boxes[i + 4]! &&
      x < boxes[i + 6]! &&
      y >= boxes[i + 5]! &&
      y < boxes[i + 7]!
    ) {
      return i / HOVER_BOX_STRIDE;
    }
  }
  return -1;
}

import type {
  PaintBlendMode,
  PaintFillRule,
  PaintLineCap,
  PaintLineJoin,
  PaintMaskMode
} from '../rendering/PaintSurface';

/**
 * A drawing kept as shapes and text rather than pixels: what
 * `recordScene` makes of a laid-out tree, and what a file format is
 * written from (`writeSvg`).
 *
 * One list for every format, because the hard half is the same for all
 * of them: which node draws what, in which order, under which clip. The
 * renderer decides that once, for the screen and for a file alike, and a
 * format only has to say these few items in its own words.
 *
 * Everything is in one coordinate space, logical pixels from the
 * drawing's top left. Paths are flattened into it, whatever transforms
 * they were drawn under, so a shape reads the same wherever it sits. Text
 * and pictures keep their matrix, since neither can be flattened.
 */
export interface VectorScene {
  readonly width: number;
  readonly height: number;
  readonly items: readonly VectorItem[];
}

export type VectorItem = VectorPathItem | VectorTextItem | VectorImageItem | VectorGroupItem;

/** What every item carries of the state it was drawn in. */
export interface VectorDrawn {
  readonly clip: VectorClip | null;
  readonly alpha: number;
  readonly blend: PaintBlendMode;
  /** The deviation of a blur over the whole item, in the drawing's units; 0 for none. A shadow is an item with one. */
  readonly blur: number;
  /** Everything it may paint, less what the blur spreads: where to look for it, and never too small. */
  readonly bounds: VectorBounds;
}

export interface VectorPathItem extends VectorDrawn {
  readonly kind: 'path';
  readonly path: VectorPath;
  readonly rule: PaintFillRule;
  /** Exactly one of `fill` and `stroke` is set: a canvas fills and strokes in two draws. */
  readonly fill: VectorPaint | null;
  readonly stroke: VectorStroke | null;
}

export interface VectorTextItem extends VectorDrawn {
  readonly kind: 'text';
  readonly text: string;
  /** Where the text's `align` edge and baseline are, under `matrix`. */
  readonly x: number;
  readonly y: number;
  /** The width it was measured at, before `matrix`. */
  readonly width: number;
  readonly align: 'left' | 'center' | 'right';
  readonly rtl: boolean;
  readonly matrix: VectorMatrix;
  readonly style: VectorTextStyle;
  readonly fill: VectorPaint;
}

export interface VectorImageItem extends VectorDrawn {
  readonly kind: 'image';
  readonly source: CanvasImageSource;
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
  readonly matrix: VectorMatrix;
}

/** Items drawn apart and laid down as one: a faded subtree, a blurred one, a masked layer. */
export interface VectorGroupItem extends VectorDrawn {
  readonly kind: 'group';
  readonly items: readonly VectorItem[];
  /** From the group's own space to the space it is drawn in. */
  readonly matrix: VectorMatrix;
  /** How far towards grey, 0 to 1. */
  readonly grayscale: number;
  /** What shows of it: the mask's items, in the group's own space, over the first `width` by `height` of it. */
  readonly mask: VectorMask | null;
}

export interface VectorMask {
  readonly items: readonly VectorItem[];
  readonly mode: PaintMaskMode;
  readonly width: number;
  readonly height: number;
}

export interface VectorStroke {
  readonly paint: VectorPaint;
  readonly width: number;
  readonly cap: PaintLineCap;
  readonly join: PaintLineJoin;
  readonly miterLimit: number;
  readonly dash: readonly number[];
  readonly dashOffset: number;
  /** What the pen was drawn under. A path is flattened and its pen is not: under an uneven scale a line is wider one way. */
  readonly matrix: VectorMatrix;
}

export interface VectorTextStyle {
  /** The CSS family list, as the canvas was given it. */
  readonly family: string;
  readonly size: number;
  readonly weight: string;
  readonly slant: string;
  readonly smallCaps: boolean;
  readonly tabular: boolean;
  readonly stretch: string;
  readonly letterSpacing: number;
  readonly wordSpacing: number;
  readonly kerning: string;
  readonly lang: string;
  /** The canvas font shorthand the parts above were read from, for measuring and rasterising. */
  readonly font: string;
}

export type VectorPaint = VectorColor | VectorGradient;

/** A colour: red, green and blue from 0 to 255, alpha from 0 to 1. */
export interface VectorColor {
  readonly kind: 'color';
  readonly r: number;
  readonly g: number;
  readonly b: number;
  readonly a: number;
}

export interface VectorGradient {
  readonly kind: 'linear' | 'radial';
  /** `x0 y0 x1 y1`, or `x0 y0 r0 x1 y1 r1`, under `matrix`. */
  readonly points: readonly number[];
  readonly stops: readonly { readonly offset: number; readonly color: VectorColor }[];
  readonly matrix: VectorMatrix;
}

/** A clip, inside the one it was opened under. */
export interface VectorClip {
  readonly parent: VectorClip | null;
  readonly path: VectorPath;
  readonly rule: PaintFillRule;
  /** What can show through it and every clip above it. */
  readonly bounds: VectorBounds;
  /** Whether the path is exactly the rectangle `bounds`, so two of them make one. */
  readonly rect: boolean;
}

export interface VectorBounds {
  readonly left: number;
  readonly top: number;
  readonly right: number;
  readonly bottom: number;
}

/** `a b c d e f`, as a canvas's `transform` takes them. */
export type VectorMatrix = readonly [number, number, number, number, number, number];

export const IDENTITY: VectorMatrix = [1, 0, 0, 1, 0, 0];

/** `m` after `n`: a point goes through `n` first. */
export function multiply(m: VectorMatrix, n: VectorMatrix): VectorMatrix {
  return [
    m[0] * n[0] + m[2] * n[1],
    m[1] * n[0] + m[3] * n[1],
    m[0] * n[2] + m[2] * n[3],
    m[1] * n[2] + m[3] * n[3],
    m[0] * n[4] + m[2] * n[5] + m[4],
    m[1] * n[4] + m[3] * n[5] + m[5]
  ];
}

/** The matrix that undoes `m`, or null for one that flattens everything onto a line. */
export function invert(m: VectorMatrix): VectorMatrix | null {
  const det = m[0] * m[3] - m[1] * m[2];
  if (!Number.isFinite(det) || Math.abs(det) < 1e-12) {
    return null;
  }
  return [
    m[3] / det,
    -m[1] / det,
    -m[2] / det,
    m[0] / det,
    (m[2] * m[5] - m[3] * m[4]) / det,
    (m[1] * m[4] - m[0] * m[5]) / det
  ];
}

/** Whether a matrix only moves. */
export function movesOnly(m: VectorMatrix): boolean {
  return near(m[0], 1) && near(m[1], 0) && near(m[2], 0) && near(m[3], 1);
}

/** How much larger everything is under a matrix that keeps shapes' proportions, or null for one that does not. */
export function evenScale(m: VectorMatrix): number | null {
  const across = Math.hypot(m[0], m[1]);
  const down = Math.hypot(m[2], m[3]);
  const skew = m[0] * m[2] + m[1] * m[3];
  return Math.abs(across - down) <= 1e-6 * Math.max(across, down) && Math.abs(skew) <= 1e-6 * across * down
    ? across
    : null;
}

function near(a: number, b: number): boolean {
  return Math.abs(a - b) < 1e-9;
}

/** The steps of a path. Arcs and quadratic curves are kept as cubic ones, so a writer has four to say. */
export const enum PathStep {
  Move = 0,
  Line = 1,
  Curve = 2,
  Close = 3
}

/** A path as numbers: a `PathStep`, then its points, one after another. */
export type VectorPath = readonly number[];

/** How many numbers follow each step. */
export const STEP_NUMBERS = [2, 2, 6, 0] as const;

/** The path with every point through a matrix. */
export function transformPath(path: VectorPath, m: VectorMatrix): VectorPath {
  const out: number[] = [];
  for (let i = 0; i < path.length;) {
    const step = path[i++]!;
    out.push(step);
    for (const end = i + STEP_NUMBERS[step]!; i < end; i += 2) {
      const x = path[i]!;
      const y = path[i + 1]!;
      out.push(m[0] * x + m[2] * y + m[4], m[1] * x + m[3] * y + m[5]);
    }
  }
  return out;
}

/** The box round every point of a path, its curves' control points included: never smaller than what it covers. */
export function pathBounds(path: VectorPath): VectorBounds {
  let left = Infinity;
  let top = Infinity;
  let right = -Infinity;
  let bottom = -Infinity;
  for (let i = 0; i < path.length;) {
    const step = path[i++]!;
    for (const end = i + STEP_NUMBERS[step]!; i < end; i += 2) {
      left = Math.min(left, path[i]!);
      right = Math.max(right, path[i]!);
      top = Math.min(top, path[i + 1]!);
      bottom = Math.max(bottom, path[i + 1]!);
    }
  }
  return { left, top, right, bottom };
}

/** The rectangle a path is, when it is one with level sides and nothing else. */
export function pathRect(path: VectorPath): VectorBounds | null {
  // Move, three lines and a close: what `rect` adds.
  if (
    path.length !== 13 ||
    path[0] !== PathStep.Move ||
    path[3] !== PathStep.Line ||
    path[6] !== PathStep.Line ||
    path[9] !== PathStep.Line ||
    path[12] !== PathStep.Close
  ) {
    return null;
  }
  const [, x0, y0, , x1, y1, , x2, y2, , x3, y3] = path as readonly number[] as number[];
  const level = near(y0!, y1!) && near(x1!, x2!) && near(y2!, y3!) && near(x3!, x0!);
  const upright = near(x0!, x1!) && near(y1!, y2!) && near(x2!, x3!) && near(y3!, y0!);
  return level || upright ? pathBounds(path) : null;
}

/** Where a rectangle lands under a matrix, as the box round it. */
export function boxUnder(m: VectorMatrix, x: number, y: number, width: number, height: number): VectorBounds {
  const xs = [x, x + width, x, x + width].map((px, i) => m[0] * px + m[2] * (i < 2 ? y : y + height) + m[4]);
  const ys = [x, x + width, x, x + width].map((px, i) => m[1] * px + m[3] * (i < 2 ? y : y + height) + m[5]);
  return { left: Math.min(...xs), top: Math.min(...ys), right: Math.max(...xs), bottom: Math.max(...ys) };
}

export function intersect(a: VectorBounds, b: VectorBounds): VectorBounds {
  return {
    left: Math.max(a.left, b.left),
    top: Math.max(a.top, b.top),
    right: Math.min(a.right, b.right),
    bottom: Math.min(a.bottom, b.bottom)
  };
}

/** The box with room round it. */
export function grown(b: VectorBounds, by: number): VectorBounds {
  return { left: b.left - by, top: b.top - by, right: b.right + by, bottom: b.bottom + by };
}

export function isEmpty(b: VectorBounds): boolean {
  return !(b.right > b.left) || !(b.bottom > b.top);
}

/** Whether `outer` covers all of `inner`. */
export function covers(outer: VectorBounds, inner: VectorBounds): boolean {
  const slack = 1e-6;
  return (
    outer.left <= inner.left + slack &&
    outer.top <= inner.top + slack &&
    outer.right >= inner.right - slack &&
    outer.bottom >= inner.bottom - slack
  );
}

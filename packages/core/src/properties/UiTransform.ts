/**
 * Renderer-independent 2D transform.
 *
 * The transform is applied around a pivot, and `x` / `y` are where
 * that pivot sits inside the node — not a translation. Both renderers
 * compose `T(translate) · T(pivot) · R · S · T(-pivot)`
 * (`Canvas2DRenderer.applyTransform`, `buildOwnTransform` in
 * `WebGPURenderData`), so `{ x: 50, y: 50 }` alone moves nothing,
 * which is what `UiHitTester.spec`'s "unaffected by an identity
 * transform" asserts. A node that wants to rotate about its middle
 * passes `originX: 0.5, originY: 0.5`, which stays its middle as its
 * size changes; half its width and height in `x` and `y` does too, but
 * only while that size is the one written.
 *
 * Those two fields were documented as "additional translation" until
 * the Media tier's `Spinner` was written against that description and
 * swung around its own top-left corner in the browser. Moving a node
 * is `translateX` / `translateY`, which is a different pair and is
 * outside the pivot, exactly as CSS's `translate` is outside
 * `transform-origin`.
 */
export interface UiTransform {
  /** The pivot's offset from the node's left edge, in logical pixels. */
  readonly x: number;
  /** The pivot's offset from the node's top edge, in logical pixels. */
  readonly y: number;
  /**
   * A share of the node's laid-out width added to `x`: 0.5 puts the
   * pivot in the middle across, as CSS's `transform-origin: 50%`. A share
   * rather than pixels, so the pivot stays where it is meant to be when
   * the node's size changes, at every breakpoint. 0, or absent, adds
   * nothing.
   */
  readonly originX?: number;
  /** The same share of the node's laid-out height, added to `y`. */
  readonly originY?: number;
  /**
   * Moves the node right by this many logical pixels, after the pivot,
   * rotation and scale have been applied.
   *
   * The field a motion system moves things with. It is paint-only —
   * the layout record does not change, so a node sliding across the
   * screen marks Paint and never Layout — which is the whole reason it
   * exists: `animateLayout` accepted a relative `left`/`top` offset
   * precisely because this was missing, and paid
   * for it with a relayout per tick.
   */
  readonly translateX: number;
  /** The same, downwards. */
  readonly translateY: number;
  /** Scale along the x-axis. */
  readonly scaleX: number;
  /** Scale along the y-axis. */
  readonly scaleY: number;
  /** Rotation in radians. */
  readonly rotation: number;
  /**
   * A turn about the vertical axis through the pivot, in radians, as
   * CSS's `rotateY`: positive turns the right edge away. It is applied
   * first, before the scale and the rotation. With no `perspective` it
   * is seen straight on, a squeeze to `cos` of the turn (mirrored past a
   * quarter turn); with one, the far edge is drawn smaller.
   */
  readonly rotateY?: number;
  /**
   * How far the eye is from the node, in logical pixels, for `rotateY`:
   * CSS's `perspective(224px)`. 0, or absent, sees it straight on.
   */
  readonly perspective?: number;
}

export const UiTransforms = {
  identity: { x: 0, y: 0, translateX: 0, translateY: 0, scaleX: 1, scaleY: 1, rotation: 0 }
} as const;

/**
 * Creates a transform from partial values, filling in identity
 * defaults for any omitted field.
 */
export function transform(partial: Partial<UiTransform> = {}): UiTransform {
  return {
    x: partial.x ?? 0,
    y: partial.y ?? 0,
    translateX: partial.translateX ?? 0,
    translateY: partial.translateY ?? 0,
    scaleX: partial.scaleX ?? 1,
    scaleY: partial.scaleY ?? 1,
    rotation: partial.rotation ?? 0,
    // Left out when not set, so a transform without them is the same object it always was.
    ...(partial.originX === undefined || partial.originX === 0 ? {} : { originX: partial.originX }),
    ...(partial.originY === undefined || partial.originY === 0 ? {} : { originY: partial.originY }),
    // Left out when not turned, so a flat transform is the same object it always was.
    ...(partial.rotateY === undefined || partial.rotateY === 0 ? {} : { rotateY: partial.rotateY }),
    ...(partial.perspective === undefined || partial.perspective === 0 ? {} : { perspective: partial.perspective })
  };
}

/** Where a transform's pivot sits from its node's left edge, for a node `width` wide: `x`, plus `originX` of it. */
export function pivotX(transform: UiTransform, width: number): number {
  return transform.x + (transform.originX ?? 0) * width;
}

/** Where a transform's pivot sits from its node's top edge, for a node `height` tall: `y`, plus `originY` of it. */
export function pivotY(transform: UiTransform, height: number): number {
  return transform.y + (transform.originY ?? 0) * height;
}

/** Whether a transform turns its node in depth (`rotateY`), which no 2D affine matrix draws. */
export function turnsInDepth(transform: UiTransform | undefined): boolean {
  return transform !== undefined && (transform.rotateY ?? 0) !== 0;
}

/**
 * The depth turn's divisor at a point `u` across from the pivot: 1 with
 * no perspective. A point is drawn at `(u · cos θ, v) / w`. At or past
 * the eye (w ≤ 0) nothing is drawn there; callers treat it as not drawn.
 */
export function depthDivisor(transform: UiTransform, u: number): number {
  const turn = transform.rotateY ?? 0;
  const eye = transform.perspective ?? 0;
  return eye > 0 ? 1 + (u * Math.sin(turn)) / eye : 1;
}

/**
 * Carries a point relative to the pivot through the depth turn alone:
 * `(u · cos θ / w, v / w)`. Every column of the node stays a vertical
 * line, drawn `1 / w` as tall, which is what lets Canvas2D, whose
 * transforms are affine, draw the turn exactly a column at a time.
 */
export function turnPoint(transform: UiTransform, u: number, v: number, out: { x: number; y: number }): void {
  const w = depthDivisor(transform, u);
  out.x = (u * Math.cos(transform.rotateY ?? 0)) / w;
  out.y = v / w;
}

/**
 * A box (in the node's record space) carried through the depth turn
 * alone, about the pivot at `originX`, `originY`, in place: the box that
 * holds its turned corners. A turned rectangle is a trapezoid whose
 * corners hold it; one reaching the eye is drawn without bound.
 */
export function turnBox(
  transform: UiTransform,
  originX: number,
  originY: number,
  box: { left: number; top: number; right: number; bottom: number }
): void {
  let left = Infinity;
  let top = Infinity;
  let right = -Infinity;
  let bottom = -Infinity;
  for (const px of [box.left, box.right]) {
    if (!(depthDivisor(transform, px - originX) > 0)) {
      box.left = box.top = -1e9;
      box.right = box.bottom = 1e9;
      return;
    }
    for (const py of [box.top, box.bottom]) {
      turnPoint(transform, px - originX, py - originY, scratch);
      left = Math.min(left, scratch.x + originX);
      right = Math.max(right, scratch.x + originX);
      top = Math.min(top, scratch.y + originY);
      bottom = Math.max(bottom, scratch.y + originY);
    }
  }
  box.left = left;
  box.top = top;
  box.right = right;
  box.bottom = bottom;
}

const scratch = { x: 0, y: 0 };

/**
 * One column strip of a node turned in depth with a perspective, as a
 * renderer whose transforms are affine draws it (Canvas2D, and WebGPU's
 * instances): what lies across from the pivot between `u0` and `u1` is
 * drawn at `x = tx + sx · u`, `y = k · v`, cut to `x0`..`x1` (all
 * relative to the pivot, after the turn). Each column of a turned node
 * stays a vertical line, so a strip is exact at its middle and within a
 * fraction of a pixel at its edges.
 */
export interface TurnStrip {
  readonly x0: number;
  readonly x1: number;
  readonly sx: number;
  readonly tx: number;
  readonly k: number;
}

/** The most strips a turned node is drawn in, however wide it is drawn. */
const MOST_TURN_STRIPS = 96;

/**
 * The strips a node turned in depth with a perspective is drawn in,
 * across `left`..`right` from the pivot (its subtree's extent), at
 * about two device pixels each: `pixelsPerUnit` is the device pixels a
 * logical pixel of the turned node spans across. None where the turn
 * reaches the eye, which draws nothing.
 */
export function turnStrips(transform: UiTransform, left: number, right: number, pixelsPerUnit: number): TurnStrip[] {
  const cos = Math.cos(transform.rotateY ?? 0);
  const across = Math.abs((right - left) * cos) * Math.max(pixelsPerUnit, 0.01);
  const count = Math.max(1, Math.min(MOST_TURN_STRIPS, Math.ceil(across / 2)));
  const strips: TurnStrip[] = [];
  // Half a device pixel over the next strip, so no seam opens between two.
  const overlap = 0.5 / Math.max(pixelsPerUnit, 0.01);
  for (let at = 0; at < count; at++) {
    const u0 = left + ((right - left) * at) / count;
    const u1 = left + ((right - left) * (at + 1)) / count;
    const w0 = depthDivisor(transform, u0);
    const w1 = depthDivisor(transform, u1);
    const wm = depthDivisor(transform, (u0 + u1) / 2);
    if (!(w0 > 0 && w1 > 0 && wm > 0)) {
      continue;
    }
    const X0 = (u0 * cos) / w0;
    const X1 = (u1 * cos) / w1;
    const sx = u1 === u0 ? cos : (X1 - X0) / (u1 - u0);
    strips.push({ x0: Math.min(X0, X1) - overlap, x1: Math.max(X0, X1) + overlap, sx, tx: X0 - sx * u0, k: 1 / wm });
  }
  return strips;
}

/**
 * The horizontal squeeze a depth turn seen straight on is (`cos` of the
 * turn): with no perspective the turn is affine, and the renderers fold
 * it into the node's scale. 1 when not turned.
 */
export function flatTurn(transform: UiTransform): number {
  return turnsInDepth(transform) && !((transform.perspective ?? 0) > 0) ? Math.cos(transform.rotateY ?? 0) : 1;
}

/** Whether a depth turn needs strips: turned, with a perspective. */
export function turnsWithPerspective(transform: UiTransform | undefined): boolean {
  return turnsInDepth(transform) && (transform!.perspective ?? 0) > 0;
}

/**
 * The inverse of `turnPoint`: where on the node a point relative to the
 * pivot was drawn from. False when nothing of the node is drawn there
 * (seen edge on, or behind the eye).
 */
export function unturnPoint(transform: UiTransform, x: number, y: number, out: { x: number; y: number }): boolean {
  const turn = transform.rotateY ?? 0;
  const eye = transform.perspective ?? 0;
  const cos = Math.cos(turn);
  // x = u cos / (1 + u g), g = sin / eye: u = x / (cos - x g).
  const g = eye > 0 ? Math.sin(turn) / eye : 0;
  const den = cos - x * g;
  if (Math.abs(den) < 1e-9) {
    return false;
  }
  const u = x / den;
  const w = 1 + u * g;
  if (!(w > 0)) {
    return false;
  }
  out.x = u;
  out.y = y * w;
  return true;
}

function isValidNumber(v: unknown): v is number {
  return typeof v === 'number' && Number.isFinite(v);
}

/**
 * Parses a loose transform object into a canonical transform.
 */
export function parseTransform(value: unknown): UiTransform | undefined {
  if (typeof value !== 'object' || value === null) {
    return undefined;
  }
  const candidate = value as Partial<UiTransform>;
  if (
    (candidate.x !== undefined && !isValidNumber(candidate.x)) ||
    (candidate.y !== undefined && !isValidNumber(candidate.y)) ||
    (candidate.originX !== undefined && !isValidNumber(candidate.originX)) ||
    (candidate.originY !== undefined && !isValidNumber(candidate.originY)) ||
    (candidate.translateX !== undefined && !isValidNumber(candidate.translateX)) ||
    (candidate.translateY !== undefined && !isValidNumber(candidate.translateY)) ||
    (candidate.scaleX !== undefined && !isValidNumber(candidate.scaleX)) ||
    (candidate.scaleY !== undefined && !isValidNumber(candidate.scaleY)) ||
    (candidate.rotation !== undefined && !isValidNumber(candidate.rotation)) ||
    (candidate.rotateY !== undefined && !isValidNumber(candidate.rotateY)) ||
    (candidate.perspective !== undefined && !(isValidNumber(candidate.perspective) && candidate.perspective >= 0))
  ) {
    return undefined;
  }
  const parsed = transform(candidate);
  if (transformIsIdentity(parsed)) {
    return undefined;
  }
  return parsed;
}

/**
 * Compares two transforms for equality.
 */
export function transformsEqual(a: UiTransform, b: UiTransform): boolean {
  const epsilon = 0.0001;
  return (
    Math.abs(a.x - b.x) < epsilon &&
    Math.abs(a.y - b.y) < epsilon &&
    Math.abs((a.originX ?? 0) - (b.originX ?? 0)) < epsilon &&
    Math.abs((a.originY ?? 0) - (b.originY ?? 0)) < epsilon &&
    Math.abs(a.translateX - b.translateX) < epsilon &&
    Math.abs(a.translateY - b.translateY) < epsilon &&
    Math.abs(a.scaleX - b.scaleX) < epsilon &&
    Math.abs(a.scaleY - b.scaleY) < epsilon &&
    Math.abs(a.rotation - b.rotation) < epsilon &&
    Math.abs((a.rotateY ?? 0) - (b.rotateY ?? 0)) < epsilon &&
    Math.abs((a.perspective ?? 0) - (b.perspective ?? 0)) < epsilon
  );
}

/**
 * Returns true when the transform is the identity transform.
 */
export function transformIsIdentity(transform: UiTransform): boolean {
  return transformsEqual(transform, UiTransforms.identity);
}

import { fitBorderRadius } from '../../properties/UiBorderRadius';
import type { OverflowClip } from '../OverflowClip';
import type { Canvas2DContext } from './Canvas2DContext';
import type { CanvasHost } from './CanvasSurface';

/**
 * A rounded overflow clip drawn with soft edges where the canvas would
 * cut it hard.
 *
 * A box with `borderRadius` and `overflow="hidden"` (or a scroll
 * container) clips its children to its rounded inner edge. Canvas 2D's
 * `clip()` is where that edge is decided, and whether it is
 * antialiased is up to the engine. WebKit's are. So are Chrome's on a
 * page's `<canvas>` and on an `OffscreenCanvas` drawn by the GPU. On an
 * `OffscreenCanvas` drawn by the CPU they are not: each pixel is in or
 * out, and the curve comes out as a staircase beside the smooth one a
 * filled rounded box gets. That is every canvas the renderer draws into
 * on its own (tiles, kept rasters, opacity groups, scroll layers, all
 * asked for with `willReadFrequently`), and the frame itself wherever
 * Chrome has no GPU: headless Chrome drawing an agent's picture, a
 * machine whose GPU is blocklisted. A 120 px circle clipping a red
 * child showed 2 colours on its edge where the plain circle beside it
 * showed 164.
 *
 * Where that is so, the children are clipped by the rectangle alone,
 * which a hard edge draws exactly, and the four corners are put right
 * afterwards from two pictures of each: what was under it before the
 * children drew (`getImageData`, taken when the clip opens) and what is
 * there after. Each pixel becomes
 *
 *     after × coverage + before × (1 − coverage)
 *
 * which is what an antialiased clip draws, with the coverage taken from
 * the canvas's own antialiased fill of the same rounded path, so the
 * clipped edge lands on the same pixels, at the same levels, as the
 * box's own background and border. The blend is done by the canvas, in
 * premultiplied colour: the after-picture kept by `destination-in`
 * through the coverage, the before-picture cut by `destination-out`
 * through it, and the two added with `lighter`.
 *
 * Only the corners are touched, so the cost follows the radius and not
 * the box: a 12 px corner at 2x is four 24 × 24 squares whatever the
 * box's size. A circle's corners are the whole box.
 *
 * Not done, and drawn with the hard clip as before: a box turned or
 * skewed by a transform (its corners are no longer squares of the
 * canvas), a box whose corners are `SMALL_CORNER` pixels of the canvas
 * or less, a canvas that cannot be read back (one a cross-origin image
 * tainted), and a context that is not a real canvas's (a display list
 * kept as data, a spec's double).
 */

/** The calls the corners take, on a real canvas's context beneath any wrapper. */
export interface PixelContext {
  readonly canvas: { readonly width: number; readonly height: number };
  globalCompositeOperation: GlobalCompositeOperation;
  globalAlpha: number;
  fillStyle: string | CanvasGradient | CanvasPattern;
  shadowColor: string;
  shadowBlur: number;
  filter?: string;
  save(): void;
  restore(): void;
  setTransform(a: number, b: number, c: number, d: number, e: number, f: number): void;
  beginPath(): void;
  rect(x: number, y: number, width: number, height: number): void;
  arc(x: number, y: number, radius: number, start: number, end: number): void;
  clip(): void;
  fill(): void;
  fillRect(x: number, y: number, width: number, height: number): void;
  clearRect(x: number, y: number, width: number, height: number): void;
  getImageData(x: number, y: number, width: number, height: number): ImageData;
  putImageData(data: ImageData, x: number, y: number): void;
  drawImage(
    image: CanvasImageSource,
    sx: number,
    sy: number,
    sw: number,
    sh: number,
    dx: number,
    dy: number,
    dw: number,
    dh: number
  ): void;
}

/** A transform that only scales and moves, as `getTransform` gives it. */
export interface ClipMatrix {
  readonly a: number;
  readonly b: number;
  readonly c: number;
  readonly d: number;
  readonly e: number;
  readonly f: number;
}

/** One corner's square of the canvas, and what was in it before the children drew. */
interface Corner {
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
  readonly before: ImageData;
}

/** A clip opened by `openCoveredClip`, for `closeCoveredClip` to finish. */
export interface CoveredClip {
  readonly clip: OverflowClip;
  readonly matrix: ClipMatrix;
  /** The corners that reach the canvas; none when all four are off it, and the rectangle is the whole clip there. */
  readonly corners: readonly Corner[];
}

/**
 * The canvases a close draws the corners through: what was there before,
 * and the coverage. Grown, never shrunk, and only drawn into while a
 * close runs, so one pair serves every clip however deep.
 */
export interface CoveredClipScratch {
  before: PixelContext | null;
  coverage: PixelContext | null;
  /** The shape whose coverage `coverage` holds; null for none. */
  shape: string | null;
}

const ALIGNED = 1e-9;

/** The real context under a wrapper, when it has the pixel calls the corners need. */
export function pixelContext(ctx: Canvas2DContext): PixelContext | null {
  const raw = ctx as unknown as Partial<PixelContext>;
  return typeof raw.getImageData === 'function' &&
    typeof raw.putImageData === 'function' &&
    raw.canvas !== undefined &&
    raw.canvas !== null
    ? (raw as PixelContext)
    : null;
}

/**
 * Whether a context clips with a hard edge: an 8 × 8 circle clipped and
 * filled, and read back for any pixel between empty and full. False
 * wherever it cannot be told, which keeps the clip as it was.
 */
export function clipsHard(ctx: PixelContext | null): boolean {
  if (ctx === null) {
    return false;
  }
  try {
    ctx.save();
    ctx.beginPath();
    ctx.arc(4, 4, 3.3, 0, Math.PI * 2);
    ctx.clip();
    ctx.fillStyle = '#000';
    ctx.fillRect(0, 0, 8, 8);
    ctx.restore();
    const data = ctx.getImageData(0, 0, 8, 8).data;
    let touched = false;
    for (let i = 3; i < data.length; i += 4) {
      if (data[i] !== 0 && data[i] !== 255) {
        return false;
      }
      touched ||= data[i] === 255;
    }
    // A double that draws nothing and reads back zeros says nothing.
    return touched;
  } catch {
    return false;
  }
}

/** A small canvas made the way `host` was: an `OffscreenCanvas` for one, an element for an element. */
export function canvasLike(host: CanvasHost): CanvasHost | null {
  if (typeof OffscreenCanvas === 'function' && host instanceof OffscreenCanvas) {
    return new OffscreenCanvas(8, 8) as unknown as CanvasHost;
  }
  if (typeof HTMLCanvasElement === 'function' && host instanceof HTMLCanvasElement && typeof document !== 'undefined') {
    const canvas = document.createElement('canvas');
    canvas.width = 8;
    canvas.height = 8;
    return canvas as unknown as CanvasHost;
  }
  return null;
}

/** Canvases a read-back was refused on: a tainted canvas stays tainted. */
const tainted = new WeakSet<object>();

/**
 * The widest corner, in the canvas's own pixels, a clip keeps its hard
 * edge at: a corner this small is one pixel, kept whole where the blend
 * would have made it a shade lighter.
 *
 * A board zoomed out draws its mocks into tiles at a few hundredths of
 * their size, where a card's 12 px corner is under a pixel. Every such
 * clip still read four squares back and blended them: 55,880 corners in
 * five seconds of a stepped zoom over 90 screens, 95% of them 2 px or
 * less across. Without this, that zoom's longest frame was 129 to 142 ms
 * where it is 81 to 116, and the render worker's time a tenth more.
 *
 * Not 2: there the hard clip cuts a whole pixel out of the corner, and
 * on a box at a part of a pixel not the same one at each corner, which
 * shows beside the blend's three faint ones. A cutoff of 2 took 3% less
 * of the worker's time than this one.
 */
export const SMALL_CORNER = 1;

/**
 * Takes the corners' pictures before the children draw. Null where the
 * clip cannot be drawn this way, and the caller clips by the rounded
 * path as before; otherwise the caller clips by the rectangle.
 */
export function openCoveredClip(raw: PixelContext, m: ClipMatrix, clip: OverflowClip): CoveredClip | null {
  if (Math.abs(m.b) > ALIGNED || Math.abs(m.c) > ALIGNED || m.a <= 0 || m.d <= 0 || tainted.has(raw.canvas)) {
    return null;
  }
  const r = fitBorderRadius(clip.radius, clip.width, clip.height);
  if (Math.max(r.topLeft, r.topRight, r.bottomRight, r.bottomLeft) * Math.max(m.a, m.d) <= SMALL_CORNER) {
    return null;
  }
  const left = m.a * clip.x + m.e;
  const top = m.d * clip.y + m.f;
  const right = left + m.a * clip.width;
  const bottom = top + m.d * clip.height;
  const squares: readonly (readonly [number, number, number, number, number])[] = [
    [r.topLeft, left, top, left + m.a * r.topLeft, top + m.d * r.topLeft],
    [r.topRight, right - m.a * r.topRight, top, right, top + m.d * r.topRight],
    [r.bottomRight, right - m.a * r.bottomRight, bottom - m.d * r.bottomRight, right, bottom],
    [r.bottomLeft, left, bottom - m.d * r.bottomLeft, left + m.a * r.bottomLeft, bottom]
  ];
  const width = raw.canvas.width;
  const height = raw.canvas.height;
  const corners: Corner[] = [];
  for (const [radius, x0, y0, x1, y1] of squares) {
    if (radius <= 0) {
      continue;
    }
    const x = Math.max(0, Math.floor(x0));
    const y = Math.max(0, Math.floor(y0));
    const w = Math.min(width, Math.ceil(x1)) - x;
    const h = Math.min(height, Math.ceil(y1)) - y;
    if (w <= 0 || h <= 0) {
      continue;
    }
    let before: ImageData;
    try {
      before = raw.getImageData(x, y, w, h);
    } catch {
      tainted.add(raw.canvas);
      return null;
    }
    corners.push({ x, y, width: w, height: h, before });
  }
  return { clip, matrix: m, corners };
}

/**
 * Blends each corner's before and after through the clip's coverage.
 * Called once the clip itself is restored, under whatever clips the
 * box's ancestors set: a pixel outside them the children could not
 * change, and its before and after are the same.
 */
export function closeCoveredClip(
  raw: PixelContext,
  covered: CoveredClip,
  scratch: CoveredClipScratch,
  create: (width: number, height: number) => PixelContext | null
): void {
  const corners = covered.corners;
  if (corners.length === 0) {
    return;
  }
  // The corners stacked down one column of each scratch canvas.
  let width = 0;
  let height = 0;
  for (const corner of corners) {
    width = Math.max(width, corner.width);
    height += corner.height;
  }
  const kept = scratch.coverage;
  const before = (scratch.before = grown(scratch.before, width, height, create));
  const coverage = (scratch.coverage = grown(kept, width, height, create));
  if (before === null || coverage === null) {
    return;
  }
  const { clip, matrix: m } = covered;
  // The coverage depends only on each square's size, the clip's size and
  // corners, and where in its square the clip starts: the same for every
  // card of a list, whose coverage is then drawn once and kept.
  let shape = `${m.a},${m.d},${clip.width},${clip.height},${clip.radius.topLeft},${clip.radius.topRight},${clip.radius.bottomRight},${clip.radius.bottomLeft}`;
  for (const corner of corners) {
    shape += `|${corner.width},${corner.height},${m.a * clip.x + m.e - corner.x},${m.d * clip.y + m.f - corner.y}`;
  }
  if (scratch.shape !== shape || kept !== coverage) {
    let top = 0;
    coverage.save();
    coverage.setTransform(1, 0, 0, 1, 0, 0);
    coverage.clearRect(0, 0, width, height);
    coverage.fillStyle = '#000';
    for (const corner of corners) {
      // The clip's rounded path, filled antialiased, cut to this corner's square.
      coverage.save();
      coverage.beginPath();
      coverage.rect(0, top, corner.width, corner.height);
      coverage.clip();
      coverage.setTransform(m.a, 0, 0, m.d, m.a * clip.x + m.e - corner.x, m.d * clip.y + m.f - corner.y + top);
      traceRounded(coverage, clip.width, clip.height, clip.radius);
      coverage.fill();
      coverage.restore();
      top += corner.height;
    }
    coverage.restore();
    scratch.shape = shape;
  }
  let top = 0;
  for (const corner of corners) {
    before.putImageData(corner.before, 0, top);
    top += corner.height;
  }
  // What was there before, kept where the clip does not cover: all the corners in one draw.
  before.save();
  before.setTransform(1, 0, 0, 1, 0, 0);
  before.globalCompositeOperation = 'destination-out';
  before.drawImage(canvasOf(coverage), 0, 0, width, height, 0, 0, width, height);
  before.restore();
  const coverageImage = canvasOf(coverage);
  const beforeImage = canvasOf(before);
  raw.save();
  raw.setTransform(1, 0, 0, 1, 0, 0);
  raw.globalAlpha = 1;
  raw.shadowBlur = 0;
  raw.shadowColor = 'rgba(0, 0, 0, 0)';
  if (raw.filter !== undefined) {
    raw.filter = 'none';
  }
  top = 0;
  for (const corner of corners) {
    const { x, y, width: w, height: h } = corner;
    raw.save();
    raw.beginPath();
    raw.rect(x, y, w, h);
    raw.clip();
    // What the children left, kept where the clip covers…
    raw.globalCompositeOperation = 'destination-in';
    raw.drawImage(coverageImage, 0, top, w, h, x, y, w, h);
    // …and what was there before, where it does not.
    raw.globalCompositeOperation = 'lighter';
    raw.drawImage(beforeImage, 0, top, w, h, x, y, w, h);
    raw.restore();
    top += h;
  }
  raw.restore();
}

/** A scratch canvas at least `width` × `height`, made again when it is not. */
function grown(
  current: PixelContext | null,
  width: number,
  height: number,
  create: (width: number, height: number) => PixelContext | null
): PixelContext | null {
  if (current !== null && current.canvas.width >= width && current.canvas.height >= height) {
    return current;
  }
  return create(Math.max(width, current?.canvas.width ?? 0, 64), Math.max(height, current?.canvas.height ?? 0, 64));
}

function canvasOf(ctx: PixelContext): CanvasImageSource {
  return ctx.canvas as unknown as CanvasImageSource;
}

/**
 * The rounded rectangle at the origin, as `traceRoundedRect` draws it
 * (arcs to each corner), so the coverage is the shape the box's
 * background was filled with.
 */
function traceRounded(ctx: PixelContext, width: number, height: number, radius: OverflowClip['radius']): void {
  const r = fitBorderRadius(radius, width, height);
  const path = ctx as unknown as CanvasPath;
  ctx.beginPath();
  path.moveTo(r.topLeft, 0);
  path.arcTo(width, 0, width, height, r.topRight);
  path.arcTo(width, height, 0, height, r.bottomRight);
  path.arcTo(0, height, 0, 0, r.bottomLeft);
  path.arcTo(0, 0, width, 0, r.topLeft);
  path.closePath();
}

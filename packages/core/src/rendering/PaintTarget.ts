import type { UiColor } from '../properties/UiColor';
import type { UiColorValue } from '../properties/UiPropertyValues';
import type { ResolvedGradient, UiGradient } from '../properties/UiGradient';
import { gradientPaint } from '../properties/UiGradient';
import type { UiImage } from '../properties/UiImage';
import { colorToCss } from './PaintState';
import { paintFont } from './PaintFont';
import { tracePathData } from './PaintPathData';
import type {
  PaintFillRule,
  PaintLineCap,
  PaintLineJoin,
  PaintBlendMode,
  PaintMaskMode,
  PaintSurface,
  PaintTextStyle
} from './PaintSurface';

/**
 * The 2D context a picture is drawn into.
 *
 * Named separately from `Canvas2DContext` for the reason `IconContext`
 * is: this is the rasteriser's list, not the renderer's, and the two
 * want different things. A picture never draws a paragraph, so nothing
 * here measures text; a picture does draw dashes, curves and blurs,
 * none of which the node renderer has ever needed. Both a real
 * `OffscreenCanvasRenderingContext2D` and a spec double satisfy it
 * structurally.
 */
export interface PaintContext2D {
  save(): void;
  restore(): void;
  translate(x: number, y: number): void;
  scale(x: number, y: number): void;
  rotate(angle: number): void;
  transform(a: number, b: number, c: number, d: number, e: number, f: number): void;
  beginPath(): void;
  moveTo(x: number, y: number): void;
  lineTo(x: number, y: number): void;
  quadraticCurveTo(cx: number, cy: number, x: number, y: number): void;
  bezierCurveTo(c1x: number, c1y: number, c2x: number, c2y: number, x: number, y: number): void;
  arc(x: number, y: number, radius: number, startAngle: number, endAngle: number, counterclockwise?: boolean): void;
  arcTo(x1: number, y1: number, x2: number, y2: number, radius: number): void;
  rect(x: number, y: number, width: number, height: number): void;
  closePath(): void;
  fill(fillRule?: PaintFillRule): void;
  stroke(): void;
  clip(fillRule?: PaintFillRule): void;
  fillText(text: string, x: number, y: number): void;
  measureText(text: string): { readonly width: number };
  drawImage(image: UiImage, dx: number, dy: number, dw: number, dh: number): void;
  setLineDash(segments: readonly number[]): void;
  createLinearGradient(x0: number, y0: number, x1: number, y1: number): PaintGradient;
  createRadialGradient(x0: number, y0: number, r0: number, x1: number, y1: number, r1: number): PaintGradient;
  lineDashOffset: number;
  lineWidth: number;
  lineCap: PaintLineCap;
  lineJoin: PaintLineJoin;
  miterLimit: number;
  globalAlpha: number;
  /**
   * A CSS filter list. Blur is the only one used, and it is a context
   * property rather than a draw argument, so `save` and `restore`
   * scope it exactly as `PaintSurface.blur` promises.
   *
   * Optional because a double has no reason to carry it, and because
   * a host without filter support should draw an unblurred picture
   * rather than none.
   */
  filter?: string;
  /**
   * What a masked layer needs of a context, all optional for the reason
   * `filter` is: a host or a double without them draws the layer's
   * content unmasked. The context drawn into reads and sets its whole
   * transform, to place a layer in device pixels; a layer's own canvas
   * also composites and reads its pixels back.
   */
  getTransform?(): PaintMatrix;
  setTransform?(a: number, b: number, c: number, d: number, e: number, f: number): void;
  globalCompositeOperation?: string;
  getImageData?(x: number, y: number, width: number, height: number): PaintPixels;
  putImageData?(pixels: PaintPixels, x: number, y: number): void;
  fillStyle: string | PaintGradient;
  strokeStyle: string | PaintGradient;
  font: string;
  textAlign: 'left' | 'center' | 'right';
  textBaseline: 'alphabetic';
}

/** An affine matrix to device pixels, `a b c d e f`, as `getTransform` reports one. */
export interface PaintMatrix {
  readonly a: number;
  readonly b: number;
  readonly c: number;
  readonly d: number;
  readonly e: number;
  readonly f: number;
}

/** A context's pixels, unpremultiplied RGBA, as `getImageData` reads them. */
export interface PaintPixels {
  readonly width: number;
  readonly height: number;
  readonly data: Uint8ClampedArray;
}

/**
 * The canvas a picture is drawn into, and the bitmap it becomes.
 *
 * `IconCanvas`'s sibling, and injectable for the same two reasons: the
 * suite has no `OffscreenCanvas`, and a host that lacks one should
 * fail by drawing nothing rather than by throwing in a frame.
 *
 * `take()` is synchronous, which is the whole reason the default is
 * `transferToImageBitmap` and not `createImageBitmap`. An asynchronous
 * raster would put the picture a frame behind its inputs and would
 * need a way to ask for another frame from inside a renderer, which no
 * renderer has and none should.
 */
export interface PaintCanvas {
  context(): PaintContext2D | null;
  take(): UiImage;
}

export type PaintCanvasFactory = (width: number, height: number) => PaintCanvas | null;

/**
 * Where a target's masked layers come from: a canvas per layer, and the
 * rectangle of the context drawn into, in its device pixels, that a
 * layer is cut to. Without one a target draws a layer's content
 * unmasked.
 */
export interface PaintLayers {
  readonly create: PaintCanvasFactory;
  readonly bounds: PaintDeviceRect;
}

/** A rectangle in device pixels. */
export interface PaintDeviceRect {
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
}

/** The part of a canvas gradient a picture uses. */
export interface PaintGradient {
  addColorStop(offset: number, color: string): void;
}

/** How a painted node's colour values become colours. */
export interface PaintResolver {
  /** A `UiColor`, a CSS string, or a palette name against the node's theme. */
  color(value: UiColorValue): UiColor | undefined;
  gradient(value: UiGradient): ResolvedGradient | undefined;
}

/**
 * A `PaintSurface` that draws, rather than records.
 *
 * The second implementation of the vocabulary and the only one that
 * makes pixels. It is not a backend: it is handed an offscreen 2D
 * context by `PaintPicture.ts`, and the bitmap that comes out is what
 * both renderers draw. So there is one implementation of an even-odd
 * fill and one of a dash pattern in the tree, which is the property
 * the paint hook asks for, and the reason it
 * cannot fork the renderers.
 *
 * Colour values are resolved here rather than at record time, so a
 * painter may name a palette entry and the picture follows the light
 * and dark toggle: the resolver is bound to the node, and a theme
 * change replaces the node's environment, which is part of the
 * picture's cache key.
 */
/**
 * How many subpaths one path may close on a context before it is built
 * from `Path2D` pieces instead.
 *
 * Chrome's `closePath` costs as much as the path it closes is long:
 * each copies the path drawn so far. A path of five thousand closed
 * subpaths (a plate's holes, a map's parcels, a scatter of markers) took
 * 62 ms to build there, and 139 ms of circles, before a pixel of it was
 * filled; built as one small `Path2D` per subpath, each closed while it
 * is short, and appended to the whole, the same path took 2.4 ms. The
 * pieces are the same path: `addPath` keeps every subpath as it was
 * drawn, closed or open, and fill, stroke and clip draw it the same way.
 *
 * A path that closes fewer than this stays on the context, so drawing
 * that was quick is drawn as it always was. Found by Flatwright (its
 * roadmap's 7.4), whose 5,000-hole plate panned at four frames a second.
 */
export const PATH_PIECES_AFTER = 64;

/**
 * How many closed subpaths one piece holds before the next subpath
 * starts another. A piece per subpath was a `Path2D` and an `addPath`
 * for each hole, a third of what was left of the frame; sixteen keeps
 * each `closePath` as short as it needs to be and those to a sixteenth.
 */
const PIECE_CLOSES = 16;

/** A path call, kept as numbers while the path may yet be built in pieces. */
const enum PathOp {
  MoveTo,
  LineTo,
  Quadratic,
  Bezier,
  Arc,
  ArcTo,
  Rect,
  Close
}

/** The path a context is drawing, as `PaintTarget` keeps it. */
interface PathState {
  /** The calls since `beginPath`, while the path is on the context: an op and its numbers, one after another. */
  readonly trail: number[];
  /** Subpaths closed since `beginPath`. */
  closes: number;
  /** The transform changed since the path began: it stays on the context, where each call took the transform it was made under. */
  moved: boolean;
  /** The path in pieces, once it has closed `PATH_PIECES_AFTER` subpaths: those finished, and the one being drawn. */
  pieces: { whole: Path2D; sub: Path2D; drawn: boolean; closes: number; joined: Path2D | null } | null;
}

const freshPath = (): PathState => ({ trail: [], closes: 0, moved: false, pieces: null });

/** Whether this host can build a path in pieces: a browser's `Path2D` and `DOMMatrix`, and a context that reports its transform. */
const piecesPossible = (ctx: PaintContext2D): boolean =>
  typeof Path2D === 'function' &&
  typeof DOMMatrix === 'function' &&
  typeof Path2D.prototype.addPath === 'function' &&
  ctx.getTransform !== undefined;

export class PaintTarget implements PaintSurface {
  /**
   * The pending blur radius per save level.
   *
   * Tracked rather than read back off the context because `filter` is
   * optional here: a context that does not carry one still has to see
   * the rest of the drawing.
   */
  private readonly blurStack: number[] = [];
  private blurRadius = 0;
  /** The context drawn into now: the one given, or a layer's while its content or mask is drawn. */
  private ctx: PaintContext2D;
  /** The masked layers begun and not yet ended, innermost last. */
  private readonly layers: MaskedLayer[] = [];
  /**
   * How many layers are drawing nothing at the moment: one cut to
   * nothing, or a mask a host could not keep apart. Fills, strokes,
   * text and images are dropped while it is above zero.
   */
  private suppressed = 0;
  /** Each context's path, as drawn so far: see `PATH_PIECES_AFTER`. A layer's canvas has a path of its own. */
  private readonly paths = new WeakMap<PaintContext2D, PathState>();

  constructor(
    ctx: PaintContext2D,
    private readonly resolver: PaintResolver,
    private readonly layerSource?: PaintLayers
  ) {
    this.ctx = ctx;
  }

  save(): void {
    this.blurStack.push(this.blurRadius);
    this.ctx.save();
  }

  restore(): void {
    this.blurRadius = this.blurStack.pop() ?? 0;
    this.reframed(this.ctx, () => this.ctx.restore());
  }

  translate(x: number, y: number): void {
    this.reframed(this.ctx, () => this.ctx.translate(x, y));
  }

  scale(x: number, y: number): void {
    this.reframed(this.ctx, () => this.ctx.scale(x, y));
  }

  rotate(angle: number): void {
    this.reframed(this.ctx, () => this.ctx.rotate(angle));
  }

  transform(a: number, b: number, c: number, d: number, e: number, f: number): void {
    this.reframed(this.ctx, () => this.ctx.transform(a, b, c, d, e, f));
  }

  // ------------------------------------------------------------- the path
  //
  // Each call goes to the context as it always did, and is kept as
  // numbers too, until the path has closed `PATH_PIECES_AFTER` subpaths.
  // Then the path is built again from those numbers as Path2D pieces,
  // and the rest of it goes there (see `PATH_PIECES_AFTER`).

  /** The path being drawn on the context drawn into now. */
  private get pathState(): PathState {
    let state = this.paths.get(this.ctx);
    if (state === undefined) {
      state = freshPath();
      this.paths.set(this.ctx, state);
    }
    return state;
  }

  /**
   * The piece being drawn, ready for one more call. A call that starts a
   * subpath (`starts`) puts a piece that has closed `PIECE_CLOSES` with
   * the rest first, and begins another.
   */
  private piece(state: PathState, starts: boolean): Path2D {
    const pieces = state.pieces!;
    pieces.joined = null;
    if (starts && pieces.drawn && pieces.closes >= PIECE_CLOSES) {
      pieces.whole.addPath(pieces.sub);
      pieces.sub = new Path2D();
      pieces.closes = 0;
    }
    pieces.drawn = true;
    return pieces.sub;
  }

  /** Builds the path drawn so far as pieces, from the numbers kept of it. */
  private toPieces(state: PathState): void {
    const t = state.trail;
    const whole = new Path2D();
    let sub = new Path2D();
    let drawn = false;
    let closes = 0;
    for (let i = 0; i < t.length;) {
      const op = t[i++] as PathOp;
      if ((op === PathOp.MoveTo || op === PathOp.Rect) && drawn && closes >= PIECE_CLOSES) {
        whole.addPath(sub);
        sub = new Path2D();
        closes = 0;
      }
      drawn = true;
      if (op === PathOp.Close) closes++;
      switch (op) {
        case PathOp.MoveTo:
          sub.moveTo(t[i++]!, t[i++]!);
          break;
        case PathOp.LineTo:
          sub.lineTo(t[i++]!, t[i++]!);
          break;
        case PathOp.Quadratic:
          sub.quadraticCurveTo(t[i++]!, t[i++]!, t[i++]!, t[i++]!);
          break;
        case PathOp.Bezier:
          sub.bezierCurveTo(t[i++]!, t[i++]!, t[i++]!, t[i++]!, t[i++]!, t[i++]!);
          break;
        case PathOp.Arc:
          sub.arc(t[i++]!, t[i++]!, t[i++]!, t[i++]!, t[i++]!, t[i++]! === 1);
          break;
        case PathOp.ArcTo:
          sub.arcTo(t[i++]!, t[i++]!, t[i++]!, t[i++]!, t[i++]!);
          break;
        case PathOp.Rect:
          sub.rect(t[i++]!, t[i++]!, t[i++]!, t[i++]!);
          break;
        case PathOp.Close:
          sub.closePath();
          break;
      }
    }
    t.length = 0;
    state.pieces = { whole, sub, drawn, closes, joined: null };
  }

  /** The whole path in pieces, as one `Path2D` to fill, stroke or clip with; kept until the path changes. */
  private joined(state: PathState): Path2D {
    const pieces = state.pieces!;
    if (pieces.joined === null) {
      const all = new Path2D(pieces.whole);
      if (pieces.drawn) all.addPath(pieces.sub);
      pieces.joined = all;
    }
    return pieces.joined;
  }

  /**
   * Runs something that may change a context's transform. A path on the
   * context is marked, so it is never built in pieces (its calls took
   * the transforms they were made under); a path in pieces is moved, so
   * it lands where it was drawn under the transform it is filled under.
   */
  private reframed(ctx: PaintContext2D, change: () => void): void {
    const state = this.paths.get(ctx);
    if (state === undefined || (state.pieces === null && state.trail.length === 0)) {
      change();
      return;
    }
    if (state.pieces === null) {
      change();
      state.moved = true;
      return;
    }
    const before = ctx.getTransform!();
    change();
    const after = ctx.getTransform!();
    if (
      before.a === after.a &&
      before.b === after.b &&
      before.c === after.c &&
      before.d === after.d &&
      before.e === after.e &&
      before.f === after.f
    )
      return;
    // Drawn under `before`, filled under `after`: each point moved by after⁻¹ · before.
    const m = DOMMatrix.fromMatrix(after).inverse().multiply(DOMMatrix.fromMatrix(before));
    const pieces = state.pieces;
    const whole = new Path2D();
    whole.addPath(pieces.whole, m);
    const sub = new Path2D();
    sub.addPath(pieces.sub, m);
    state.pieces = { whole, sub, drawn: pieces.drawn, closes: pieces.closes, joined: null };
  }

  beginPath(): void {
    this.ctx.beginPath();
    const state = this.pathState;
    state.trail.length = 0;
    state.closes = 0;
    state.moved = false;
    state.pieces = null;
  }

  moveTo(x: number, y: number): void {
    const state = this.pathState;
    if (state.pieces !== null) {
      this.piece(state, true).moveTo(x, y);
      return;
    }
    this.ctx.moveTo(x, y);
    state.trail.push(PathOp.MoveTo, x, y);
  }

  lineTo(x: number, y: number): void {
    const state = this.pathState;
    if (state.pieces !== null) {
      this.piece(state, false).lineTo(x, y);
      return;
    }
    this.ctx.lineTo(x, y);
    state.trail.push(PathOp.LineTo, x, y);
  }

  quadraticCurveTo(cx: number, cy: number, x: number, y: number): void {
    const state = this.pathState;
    if (state.pieces !== null) {
      this.piece(state, false).quadraticCurveTo(cx, cy, x, y);
      return;
    }
    this.ctx.quadraticCurveTo(cx, cy, x, y);
    state.trail.push(PathOp.Quadratic, cx, cy, x, y);
  }

  bezierCurveTo(c1x: number, c1y: number, c2x: number, c2y: number, x: number, y: number): void {
    const state = this.pathState;
    if (state.pieces !== null) {
      this.piece(state, false).bezierCurveTo(c1x, c1y, c2x, c2y, x, y);
      return;
    }
    this.ctx.bezierCurveTo(c1x, c1y, c2x, c2y, x, y);
    state.trail.push(PathOp.Bezier, c1x, c1y, c2x, c2y, x, y);
  }

  arc(x: number, y: number, radius: number, startAngle: number, endAngle: number, counterclockwise = false): void {
    const state = this.pathState;
    if (state.pieces !== null) {
      this.piece(state, false).arc(x, y, radius, startAngle, endAngle, counterclockwise);
      return;
    }
    this.ctx.arc(x, y, radius, startAngle, endAngle, counterclockwise);
    state.trail.push(PathOp.Arc, x, y, radius, startAngle, endAngle, counterclockwise ? 1 : 0);
  }

  private arcTo(x1: number, y1: number, x2: number, y2: number, radius: number): void {
    const state = this.pathState;
    if (state.pieces !== null) {
      this.piece(state, false).arcTo(x1, y1, x2, y2, radius);
      return;
    }
    this.ctx.arcTo(x1, y1, x2, y2, radius);
    state.trail.push(PathOp.ArcTo, x1, y1, x2, y2, radius);
  }

  rect(x: number, y: number, width: number, height: number): void {
    const state = this.pathState;
    if (state.pieces !== null) {
      this.piece(state, true).rect(x, y, width, height);
      return;
    }
    this.ctx.rect(x, y, width, height);
    state.trail.push(PathOp.Rect, x, y, width, height);
  }

  /**
   * Traced with `arcTo` rather than the context's own `roundRect`, for
   * the reason `traceRoundedRect` gives: the newer call is not
   * depended on anywhere else in the renderer and there is nothing to
   * gain by depending on it here.
   */
  roundRect(x: number, y: number, width: number, height: number, radius: number): void {
    const r = Math.min(radius, width / 2, height / 2);
    if (!(r > 0)) {
      this.rect(x, y, width, height);
      return;
    }
    this.moveTo(x + r, y);
    this.arcTo(x + width, y, x + width, y + height, r);
    this.arcTo(x + width, y + height, x, y + height, r);
    this.arcTo(x, y + height, x, y, r);
    this.arcTo(x, y, x + width, y, r);
    this.closePath();
  }

  closePath(): void {
    const state = this.pathState;
    if (state.pieces === null && ++state.closes >= PATH_PIECES_AFTER && !state.moved && piecesPossible(this.ctx))
      this.toPieces(state);
    if (state.pieces !== null) {
      this.piece(state, false).closePath();
      state.pieces.closes++;
      return;
    }
    this.ctx.closePath();
    state.trail.push(PathOp.Close);
  }

  path(d: string): void {
    // Path data is expanded by the recorder, so a target only ever
    // sees the calls it names. Kept for the interface, and correct if
    // a caller ever drives a target directly.
    tracePathData(this, d);
  }

  fillColor(color: UiColorValue): void {
    const resolved = this.resolver.color(color);
    this.ctx.fillStyle = resolved === undefined ? 'transparent' : colorToCss(resolved);
  }

  fillGradient(gradient: UiGradient, x: number, y: number, width: number, height: number): void {
    const resolved = this.resolver.gradient(gradient);
    if (resolved === undefined) {
      return;
    }
    // `gradientPaint` places the ramp in the rectangle's own
    // coordinates and the origin is added here, which is exactly what
    // `canvasGradient` in the Canvas2D renderer does. One arithmetic,
    // three callers.
    const placed = gradientPaint(resolved, width, height);
    if (placed.kind === 'radial' && !(placed.radius > 0)) {
      return;
    }
    const style =
      placed.kind === 'linear'
        ? this.ctx.createLinearGradient(x + placed.x0, y + placed.y0, x + placed.x1, y + placed.y1)
        : this.ctx.createRadialGradient(x + placed.x0, y + placed.y0, 0, x + placed.x0, y + placed.y0, placed.radius);
    for (const stop of placed.stops) {
      style.addColorStop(stop.offset, colorToCss(stop.color));
    }
    this.ctx.fillStyle = style;
  }

  strokeColor(color: UiColorValue): void {
    const resolved = this.resolver.color(color);
    this.ctx.strokeStyle = resolved === undefined ? 'transparent' : colorToCss(resolved);
  }

  lineWidth(width: number): void {
    this.ctx.lineWidth = width;
  }

  lineCap(cap: PaintLineCap): void {
    this.ctx.lineCap = cap;
  }

  lineJoin(join: PaintLineJoin): void {
    this.ctx.lineJoin = join;
  }

  miterLimit(limit: number): void {
    this.ctx.miterLimit = limit;
  }

  lineDash(segments: readonly number[], offset = 0): void {
    this.ctx.setLineDash(segments);
    this.ctx.lineDashOffset = offset;
  }

  alpha(value: number): void {
    this.ctx.globalAlpha *= value;
  }

  /** A canvas takes CSS's blend modes by name as its composite operation; `normal` is its `source-over`. */
  blend(mode: PaintBlendMode): void {
    this.ctx.globalCompositeOperation = mode === 'normal' ? 'source-over' : mode;
  }

  /**
   * A canvas's filter is measured in device pixels whatever the
   * transform, so the radius is scaled by the transform's here, where
   * there is one to read.
   */
  blur(radius: number): void {
    this.blurRadius = Math.max(0, radius);
    const m = this.ctx.getTransform?.();
    const scale = m === undefined ? 1 : Math.sqrt(Math.abs(m.a * m.d - m.b * m.c));
    const device = this.blurRadius * scale;
    if (this.ctx.filter !== undefined || device > 0) {
      this.ctx.filter = device > 0 ? `blur(${device}px)` : 'none';
    }
  }

  /**
   * The content is drawn into a canvas of its own, the size of the
   * layer's rectangle in device pixels and cut to the part of the
   * context drawn into that it covers, under the same transform less
   * the canvas's corner. A fresh canvas per layer, sized once: drawing
   * into a canvas just blended from makes Chrome copy it first (see
   * `GroupOpacity.ts`).
   */
  beginMaskedLayer(x: number, y: number, width: number, height: number): void {
    const parent = this.ctx;
    const layer: MaskedLayer = {
      kind: 'unmasked',
      parent,
      blurDepth: this.blurStack.length,
      blurRadius: this.blurRadius,
      rect: { x, y, width, height },
      region: null,
      transform: null,
      content: null,
      mask: null,
      maskMode: 'luminance',
      masking: false
    };
    this.layers.push(layer);
    const m = parent.getTransform?.();
    if (this.layerSource === undefined || m === undefined || parent.setTransform === undefined) {
      parent.save();
      return;
    }
    const region = layerRegion(m, x, y, width, height, this.layerSource.bounds);
    if (region === null || this.suppressed > 0) {
      // Nothing of it lands on the context, or it is inside something
      // drawing nothing, so nothing of it is drawn.
      layer.kind = 'empty';
      parent.save();
      this.suppressed++;
      return;
    }
    const content = this.openLayerCanvas(region, m, layer.rect);
    if (content === null) {
      parent.save();
      return;
    }
    layer.kind = 'layer';
    layer.region = region;
    layer.transform = m;
    layer.content = content;
    this.ctx = content.ctx;
    this.blurRadius = 0;
  }

  layerMask(mode: PaintMaskMode = 'luminance'): void {
    const layer = this.layers.at(-1);
    if (layer === undefined || layer.masking) {
      return;
    }
    layer.masking = true;
    layer.maskMode = mode;
    this.blurStack.length = layer.blurDepth;
    if (layer.kind !== 'layer') {
      // The content went straight onto the context; the mask is drawn
      // nowhere, in the state the layer began in.
      layer.parent.restore();
      layer.parent.save();
      this.blurRadius = layer.blurRadius;
      if (layer.kind === 'unmasked') {
        this.suppressed++;
      }
      return;
    }
    const mask = this.openLayerCanvas(layer.region!, layer.transform!, layer.rect);
    const pixels = mask !== null && (mode === 'alpha' || canReadPixels(mask.ctx));
    this.blurRadius = 0;
    if (mask === null || !pixels) {
      // No canvas for the mask, or none that can turn its brightness
      // into coverage: the content is drawn unmasked.
      this.ctx = layer.content!.ctx;
      this.suppressed++;
      return;
    }
    layer.mask = mask;
    this.ctx = mask.ctx;
  }

  endMaskedLayer(): void {
    const layer = this.layers.pop();
    if (layer === undefined) {
      return;
    }
    this.ctx = layer.parent;
    this.blurStack.length = layer.blurDepth;
    this.blurRadius = layer.blurRadius;
    if (layer.kind !== 'layer') {
      layer.parent.restore();
      if (layer.kind === 'empty' || layer.masking) {
        this.suppressed--;
      }
      return;
    }
    if (layer.masking && layer.mask === null) {
      this.suppressed--;
    }
    const content = layer.content!;
    const region = layer.region!;
    if (layer.mask !== null) {
      if (layer.maskMode === 'luminance') {
        luminanceToAlpha(layer.mask.ctx, region.width, region.height);
      }
      const mask = layer.mask.canvas.take();
      // Kept where the mask covers, by as much as it covers: the
      // content's pixels times the mask's alpha.
      content.ctx.setTransform!(1, 0, 0, 1, 0, 0);
      content.ctx.globalAlpha = 1;
      content.ctx.filter = 'none';
      content.ctx.globalCompositeOperation = 'destination-in';
      content.ctx.drawImage(mask, 0, 0, region.width, region.height);
      mask.close?.();
    }
    const picture = content.canvas.take();
    // One pixel of the layer to one of the context, under the clip,
    // alpha and blur in force where the layer began.
    const parent = layer.parent;
    parent.save();
    parent.setTransform!(1, 0, 0, 1, 0, 0);
    parent.drawImage(picture, region.x, region.y, region.width, region.height);
    parent.restore();
    picture.close?.();
  }

  /** A canvas for a layer's content or mask, placed and cut as the layer is; null where none can be had. */
  private openLayerCanvas(region: PaintDeviceRect, m: PaintMatrix, rect: LayerRect): LayerCanvas | null {
    const canvas = this.layerSource!.create(region.width, region.height);
    const ctx = canvas?.context() ?? null;
    if (canvas === null || ctx === null || ctx.setTransform === undefined) {
      return null;
    }
    ctx.setTransform(m.a, m.b, m.c, m.d, m.e - region.x, m.f - region.y);
    ctx.beginPath();
    ctx.rect(rect.x, rect.y, rect.width, rect.height);
    ctx.clip();
    ctx.beginPath();
    return { canvas, ctx };
  }

  fill(rule: PaintFillRule = 'nonzero'): void {
    if (this.suppressed > 0) {
      return;
    }
    const state = this.pathState;
    if (state.pieces !== null) (this.ctx as unknown as CanvasPath2DDrawing).fill(this.joined(state), rule);
    else this.ctx.fill(rule);
  }

  stroke(): void {
    if (this.suppressed > 0) {
      return;
    }
    const state = this.pathState;
    if (state.pieces !== null) (this.ctx as unknown as CanvasPath2DDrawing).stroke(this.joined(state));
    else this.ctx.stroke();
  }

  clip(rule: PaintFillRule = 'nonzero'): void {
    const state = this.pathState;
    if (state.pieces !== null) (this.ctx as unknown as CanvasPath2DDrawing).clip(this.joined(state), rule);
    else this.ctx.clip(rule);
  }

  text(value: string, x: number, y: number, style?: PaintTextStyle): void {
    if (this.suppressed > 0) {
      return;
    }
    this.ctx.font = paintFont(style);
    this.ctx.textAlign = style?.align ?? 'left';
    this.ctx.textBaseline = 'alphabetic';
    this.ctx.fillText(value, x, y);
  }

  measureText(value: string, style?: PaintTextStyle): number {
    this.ctx.font = paintFont(style);
    return this.ctx.measureText(value).width;
  }

  image(image: UiImage, x: number, y: number, width: number, height: number): void {
    if (this.suppressed > 0) {
      return;
    }
    this.ctx.drawImage(image, x, y, width, height);
  }
}

/** A browser context's calls that take a `Path2D`: only made where `piecesPossible` found one. */
interface CanvasPath2DDrawing {
  fill(path: Path2D, rule?: PaintFillRule): void;
  stroke(path: Path2D): void;
  clip(path: Path2D, rule?: PaintFillRule): void;
}

interface LayerRect {
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
}

interface LayerCanvas {
  readonly canvas: PaintCanvas;
  readonly ctx: PaintContext2D;
}

/** A masked layer between its begin and its end. */
interface MaskedLayer {
  /**
   * `layer`: drawn apart and composited. `unmasked`: the host could not
   * keep it apart, so its content went straight onto the context and its
   * mask nowhere. `empty`: it covers none of the context.
   */
  kind: 'layer' | 'unmasked' | 'empty';
  readonly parent: PaintContext2D;
  readonly blurDepth: number;
  readonly blurRadius: number;
  readonly rect: LayerRect;
  region: PaintDeviceRect | null;
  transform: PaintMatrix | null;
  content: LayerCanvas | null;
  mask: LayerCanvas | null;
  maskMode: PaintMaskMode;
  /** Whether `layerMask` has been called: the mask, not the content, is being drawn. */
  masking: boolean;
}

/**
 * A rectangle in the coordinates `m` maps to device pixels, as the whole
 * device pixels it covers, cut to `bounds`. Null when that is nothing.
 */
function layerRegion(
  m: PaintMatrix,
  x: number,
  y: number,
  width: number,
  height: number,
  bounds: PaintDeviceRect
): PaintDeviceRect | null {
  if (!(width > 0) || !(height > 0)) {
    return null;
  }
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const [px, py] of [
    [x, y],
    [x + width, y],
    [x, y + height],
    [x + width, y + height]
  ] as const) {
    const dx = m.a * px + m.c * py + m.e;
    const dy = m.b * px + m.d * py + m.f;
    minX = Math.min(minX, dx);
    minY = Math.min(minY, dy);
    maxX = Math.max(maxX, dx);
    maxY = Math.max(maxY, dy);
  }
  const left = Math.max(bounds.x, Math.floor(minX));
  const top = Math.max(bounds.y, Math.floor(minY));
  const right = Math.min(bounds.x + bounds.width, Math.ceil(maxX));
  const bottom = Math.min(bounds.y + bounds.height, Math.ceil(maxY));
  if (!(right > left) || !(bottom > top)) {
    return null;
  }
  return { x: left, y: top, width: right - left, height: bottom - top };
}

function canReadPixels(ctx: PaintContext2D): boolean {
  return ctx.getImageData !== undefined && ctx.putImageData !== undefined;
}

/**
 * Turns a mask's pixels into coverage, as SVG's `luminanceToAlpha`
 * does: each pixel's alpha becomes its brightness, by the coefficients
 * SVG gives, times its alpha. Its colour is left, since only its alpha
 * is composited.
 */
export function luminanceToAlpha(ctx: PaintContext2D, width: number, height: number): void {
  const pixels = ctx.getImageData!(0, 0, width, height);
  const data = pixels.data;
  for (let i = 0; i < data.length; i += 4) {
    const alpha = data[i + 3]!;
    if (alpha === 0) {
      continue;
    }
    const luminance = 0.2125 * data[i]! + 0.7154 * data[i + 1]! + 0.0721 * data[i + 2]!;
    data[i + 3] = Math.round((luminance * alpha) / 255);
  }
  ctx.putImageData!(pixels, 0, 0);
}

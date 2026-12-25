import type { PaintFillRule } from '../PaintSurface';
import type { PaintGradient } from '../PaintTarget';
import type { Canvas2DContext, Canvas2DGradient } from './Canvas2DContext';

/**
 * Canvas2D calls kept as plain data, for the page to draw again under
 * its own camera.
 *
 * What follows the pointer (a hover outline, handles, a measurement)
 * changes on most frames the pointer moves. Painted into tiles, each
 * change costs a raster, a bitmap transfer and a texture upload before
 * the page can show it. Kept as the calls that would have painted it, it
 * costs a short message, and the page draws it at whatever scale its
 * camera is at, as sharp as the screen.
 *
 * Only what replays exactly is kept. A picture, a pattern, a filter or
 * pixel access cannot be carried as plain data, and marks the list
 * `unsupported`: the caller paints it into tiles instead.
 */

/**
 * One call: a method's name and its arguments, or `'='`, a property's
 * name and its value. A gradient is carried as a `DisplayGradient`.
 */
export type DisplayOp = readonly unknown[];

/** A gradient as data: how it was made, and its stops in the order they were added. */
export interface DisplayGradient {
  readonly gradient: 'linear' | 'radial';
  readonly args: readonly number[];
  readonly stops: [number, string][];
}

/** A surface's display list: replaces the last one sent for it; empty clears it. */
export interface SurfaceListUpdate {
  readonly surface: string;
  readonly ops: readonly DisplayOp[];
  /**
   * What `surfaceHoverOverlay` subtrees paint: drawn like `ops`, but
   * left out while the page's own hover outline is newer than them.
   */
  readonly hoverOps?: readonly DisplayOp[];
}

/** Calls that draw something; a list with none of them paints nothing. */
const DRAWS = new Set(['fillRect', 'strokeRect', 'fill', 'stroke', 'fillText', 'clearRect']);

/** Whether a list paints anything. */
export function displayListDraws(ops: readonly DisplayOp[]): boolean {
  return ops.some(op => DRAWS.has(op[0] as string));
}

interface DrawState {
  fillStyle: string | Canvas2DGradient | CanvasPattern | PaintGradient;
  strokeStyle: string | Canvas2DGradient | CanvasPattern | PaintGradient;
  lineWidth: number;
  lineJoin: CanvasLineJoin;
  lineCap: CanvasLineCap;
  miterLimit: number;
  lineDashOffset: number;
  globalAlpha: number;
  font: string;
  textAlign: CanvasTextAlign;
  textBaseline: CanvasTextBaseline;
  shadowColor: string;
  shadowBlur: number;
  shadowOffsetX: number;
  shadowOffsetY: number;
  letterSpacing: string;
  wordSpacing: string;
  fontStretch: string;
  fontKerning: string;
  lang: string;
  direction: CanvasDirection;
}

/** A transform without its translation. */
interface Linear {
  readonly a: number;
  readonly b: number;
  readonly c: number;
  readonly d: number;
}

const IDENTITY: Linear = { a: 1, b: 0, c: 0, d: 1 };

function initialState(): DrawState {
  return {
    fillStyle: '#000',
    strokeStyle: '#000',
    lineWidth: 1,
    lineJoin: 'miter',
    lineCap: 'butt',
    miterLimit: 10,
    lineDashOffset: 0,
    globalAlpha: 1,
    font: '10px sans-serif',
    textAlign: 'start',
    textBaseline: 'alphabetic',
    shadowColor: 'rgba(0, 0, 0, 0)',
    shadowBlur: 0,
    shadowOffsetX: 0,
    shadowOffsetY: 0,
    letterSpacing: '0px',
    wordSpacing: '0px',
    fontStretch: 'normal',
    fontKerning: 'auto',
    lang: 'inherit',
    direction: 'inherit'
  };
}

/** Text measured where nothing can measure it: half an em a character, enough for a spec to place it. */
function roughMetrics(font: string, text: string): TextMetrics {
  const size = Number(/(\d+(?:\.\d+)?)px/.exec(font)?.[1] ?? 10);
  return { width: text.length * size * 0.5 } as TextMetrics;
}

let measuring: OffscreenCanvasRenderingContext2D | null | undefined;

/** A context to measure text with, made once; null where no canvas can be made. */
function measuringContext(): OffscreenCanvasRenderingContext2D | null {
  if (measuring === undefined) {
    measuring = typeof OffscreenCanvas === 'undefined' ? null : new OffscreenCanvas(1, 1).getContext('2d');
  }
  return measuring;
}

/**
 * A context that keeps the calls made on it. It answers no
 * `getTransform` and has no `filter`, on purpose: the renderer then
 * snaps nothing to device pixels (the page's scale is not known here),
 * keeps no text or subtree as pixels, opens no opacity layer and draws
 * no backdrop, so everything it paints arrives as calls.
 */
export class DisplayListRecorder implements Canvas2DContext {
  readonly ops: DisplayOp[] = [];
  /** Why the list cannot be replayed exactly; null while it can. */
  unsupported: string | null = null;
  private state = initialState();
  private readonly states: DrawState[] = [];
  /** The scaling and skewing part of the calls so far, for `shadowTransform`. */
  private linear: Linear = IDENTITY;
  private readonly linears: Linear[] = [];

  /** Every transform in the list, the page's own left out: `replayDisplayList` scales a shadow by that. */
  shadowTransform(): Linear {
    return this.linear;
  }

  private turn(a: number, b: number, c: number, d: number): void {
    const m = this.linear;
    this.linear = {
      a: m.a * a + m.c * b,
      b: m.b * a + m.d * b,
      c: m.a * c + m.c * d,
      d: m.b * c + m.d * d
    };
  }

  private set(name: keyof DrawState, value: unknown): void {
    (this.state as unknown as Record<string, unknown>)[name] = value;
    this.ops.push(['=', name, value]);
  }

  private refuse(reason: string): void {
    this.unsupported ??= reason;
  }

  save(): void {
    this.states.push({ ...this.state });
    this.linears.push(this.linear);
    this.ops.push(['save']);
  }
  restore(): void {
    const state = this.states.pop();
    if (state !== undefined) {
      this.state = state;
      this.linear = this.linears.pop()!;
    }
    this.ops.push(['restore']);
  }
  translate(x: number, y: number): void {
    this.ops.push(['translate', x, y]);
  }
  scale(x: number, y: number): void {
    this.turn(x, 0, 0, y);
    this.ops.push(['scale', x, y]);
  }
  rotate(angle: number): void {
    const cos = Math.cos(angle);
    const sin = Math.sin(angle);
    this.turn(cos, sin, -sin, cos);
    this.ops.push(['rotate', angle]);
  }
  transform(a: number, b: number, c: number, d: number, e: number, f: number): void {
    this.turn(a, b, c, d);
    this.ops.push(['transform', a, b, c, d, e, f]);
  }
  setTransform(a: number, b: number, c: number, d: number, e: number, f: number): void {
    this.linear = { a, b, c, d };
    this.ops.push(['setTransform', a, b, c, d, e, f]);
  }
  clearRect(x: number, y: number, width: number, height: number): void {
    this.ops.push(['clearRect', x, y, width, height]);
  }
  fillRect(x: number, y: number, width: number, height: number): void {
    this.ops.push(['fillRect', x, y, width, height]);
  }
  strokeRect(x: number, y: number, width: number, height: number): void {
    this.ops.push(['strokeRect', x, y, width, height]);
  }
  beginPath(): void {
    this.ops.push(['beginPath']);
  }
  closePath(): void {
    this.ops.push(['closePath']);
  }
  moveTo(x: number, y: number): void {
    this.ops.push(['moveTo', x, y]);
  }
  lineTo(x: number, y: number): void {
    this.ops.push(['lineTo', x, y]);
  }
  quadraticCurveTo(cx: number, cy: number, x: number, y: number): void {
    this.ops.push(['quadraticCurveTo', cx, cy, x, y]);
  }
  bezierCurveTo(c1x: number, c1y: number, c2x: number, c2y: number, x: number, y: number): void {
    this.ops.push(['bezierCurveTo', c1x, c1y, c2x, c2y, x, y]);
  }
  arc(x: number, y: number, radius: number, startAngle: number, endAngle: number, counterclockwise?: boolean): void {
    this.ops.push(['arc', x, y, radius, startAngle, endAngle, counterclockwise === true]);
  }
  arcTo(x1: number, y1: number, x2: number, y2: number, radius: number): void {
    this.ops.push(['arcTo', x1, y1, x2, y2, radius]);
  }
  rect(x: number, y: number, width: number, height: number): void {
    this.ops.push(['rect', x, y, width, height]);
  }
  clip(fillRule?: PaintFillRule): void {
    this.ops.push(fillRule === undefined ? ['clip'] : ['clip', fillRule]);
  }
  fill(fillRule?: PaintFillRule): void {
    this.ops.push(fillRule === undefined ? ['fill'] : ['fill', fillRule]);
  }
  stroke(): void {
    this.ops.push(['stroke']);
  }
  setLineDash(segments: readonly number[]): void {
    this.ops.push(['setLineDash', [...segments]]);
  }
  fillText(text: string, x: number, y: number, maxWidth?: number): void {
    this.ops.push(maxWidth === undefined ? ['fillText', text, x, y] : ['fillText', text, x, y, maxWidth]);
  }
  measureText(text: string): TextMetrics {
    const ctx = measuringContext();
    if (ctx === null) {
      return roughMetrics(this.state.font, text);
    }
    ctx.font = this.state.font;
    ctx.letterSpacing = this.state.letterSpacing;
    ctx.wordSpacing = this.state.wordSpacing;
    ctx.fontStretch = this.state.fontStretch as CanvasFontStretch;
    ctx.fontKerning = this.state.fontKerning as CanvasFontKerning;
    ctx.direction = this.state.direction;
    ctx.textAlign = this.state.textAlign;
    ctx.textBaseline = this.state.textBaseline;
    return ctx.measureText(text);
  }
  drawImage(): void {
    this.refuse('drawImage');
  }
  createLinearGradient(x0: number, y0: number, x1: number, y1: number): Canvas2DGradient & PaintGradient {
    return recordedGradient('linear', [x0, y0, x1, y1]);
  }
  createRadialGradient(
    x0: number,
    y0: number,
    r0: number,
    x1: number,
    y1: number,
    r1: number
  ): Canvas2DGradient & PaintGradient {
    return recordedGradient('radial', [x0, y0, r0, x1, y1, r1]);
  }

  get fillStyle(): string {
    return this.state.fillStyle as string;
  }
  set fillStyle(value: string | Canvas2DGradient | CanvasPattern | PaintGradient) {
    this.setStyle('fillStyle', value);
  }
  get strokeStyle(): string {
    return this.state.strokeStyle as string;
  }
  set strokeStyle(value: string | Canvas2DGradient | CanvasPattern | PaintGradient) {
    this.setStyle('strokeStyle', value);
  }
  private setStyle(name: 'fillStyle' | 'strokeStyle', value: unknown): void {
    if (typeof value !== 'string' && !(value instanceof RecordedGradient)) {
      this.refuse('pattern');
      return;
    }
    // The gradient's data rides in the op, stops added after it is set included.
    this.set(name, value instanceof RecordedGradient ? value.data : value);
    this.state[name] = value as string;
  }
  get lineWidth(): number {
    return this.state.lineWidth;
  }
  set lineWidth(value: number) {
    this.set('lineWidth', value);
  }
  get lineJoin(): CanvasLineJoin {
    return this.state.lineJoin;
  }
  set lineJoin(value: CanvasLineJoin) {
    this.set('lineJoin', value);
  }
  get lineCap(): CanvasLineCap {
    return this.state.lineCap;
  }
  set lineCap(value: CanvasLineCap) {
    this.set('lineCap', value);
  }
  get miterLimit(): number {
    return this.state.miterLimit;
  }
  set miterLimit(value: number) {
    this.set('miterLimit', value);
  }
  get lineDashOffset(): number {
    return this.state.lineDashOffset;
  }
  set lineDashOffset(value: number) {
    this.set('lineDashOffset', value);
  }
  get globalAlpha(): number {
    return this.state.globalAlpha;
  }
  set globalAlpha(value: number) {
    this.set('globalAlpha', value);
  }
  get font(): string {
    return this.state.font;
  }
  set font(value: string) {
    this.set('font', value);
  }
  get textAlign(): CanvasTextAlign {
    return this.state.textAlign;
  }
  set textAlign(value: CanvasTextAlign) {
    this.set('textAlign', value);
  }
  get textBaseline(): CanvasTextBaseline {
    return this.state.textBaseline;
  }
  set textBaseline(value: CanvasTextBaseline) {
    this.set('textBaseline', value);
  }
  get shadowColor(): string {
    return this.state.shadowColor;
  }
  set shadowColor(value: string) {
    this.set('shadowColor', value);
  }
  get shadowBlur(): number {
    return this.state.shadowBlur;
  }
  set shadowBlur(value: number) {
    this.set('shadowBlur', value);
  }
  get shadowOffsetX(): number {
    return this.state.shadowOffsetX;
  }
  set shadowOffsetX(value: number) {
    this.set('shadowOffsetX', value);
  }
  get shadowOffsetY(): number {
    return this.state.shadowOffsetY;
  }
  set shadowOffsetY(value: number) {
    this.set('shadowOffsetY', value);
  }
  get letterSpacing(): string {
    return this.state.letterSpacing;
  }
  set letterSpacing(value: string) {
    this.set('letterSpacing', value);
  }
  get wordSpacing(): string {
    return this.state.wordSpacing;
  }
  set wordSpacing(value: string) {
    this.set('wordSpacing', value);
  }
  get fontStretch(): string {
    return this.state.fontStretch;
  }
  set fontStretch(value: string) {
    this.set('fontStretch', value);
  }
  get fontKerning(): string {
    return this.state.fontKerning;
  }
  set fontKerning(value: string) {
    this.set('fontKerning', value);
  }
  get lang(): string {
    return this.state.lang;
  }
  set lang(value: string) {
    this.set('lang', value);
  }
  get direction(): CanvasDirection {
    return this.state.direction;
  }
  set direction(value: CanvasDirection) {
    this.set('direction', value);
  }
}

class RecordedGradient {
  readonly data: DisplayGradient;
  constructor(gradient: 'linear' | 'radial', args: number[]) {
    this.data = { gradient, args, stops: [] };
  }
  addColorStop(offset: number, color: string): void {
    this.data.stops.push([offset, color]);
  }
}

function recordedGradient(gradient: 'linear' | 'radial', args: number[]): Canvas2DGradient & PaintGradient {
  return new RecordedGradient(gradient, args) as unknown as Canvas2DGradient & PaintGradient;
}

/** The part of a page's 2D context a display list is drawn with. */
type ReplayContext = Pick<
  CanvasRenderingContext2D,
  'setTransform' | 'transform' | 'createLinearGradient' | 'createRadialGradient' | 'save' | 'restore'
>;

/** Properties whose values the context takes in device pixels, past the transform. */
const UNTRANSFORMED = new Set(['shadowBlur', 'shadowOffsetX', 'shadowOffsetY']);

/**
 * Draws a display list onto a context, under `base`: the transform from
 * the list's units to the context's pixels, which every `setTransform`
 * in the list is made relative to. `shadowScale` scales what the context
 * takes in device pixels (shadows): the list was made for a scale the
 * page has since zoomed from.
 */
export function replayDisplayList(
  ctx: ReplayContext,
  ops: readonly DisplayOp[],
  base: readonly [number, number, number, number, number, number],
  shadowScale = 1
): void {
  const raw = ctx as unknown as Record<string, unknown>;
  ctx.save();
  ctx.setTransform(base[0], base[1], base[2], base[3], base[4], base[5]);
  for (const op of ops) {
    const name = op[0] as string;
    if (name === '=') {
      const property = op[1] as string;
      const value = op[2];
      if (typeof value === 'object' && value !== null) {
        raw[property] = realGradient(ctx, value as DisplayGradient);
      } else if (UNTRANSFORMED.has(property)) {
        raw[property] = (value as number) * shadowScale;
      } else {
        raw[property] = value;
      }
    } else if (name === 'setTransform') {
      ctx.setTransform(base[0], base[1], base[2], base[3], base[4], base[5]);
      ctx.transform(
        op[1] as number,
        op[2] as number,
        op[3] as number,
        op[4] as number,
        op[5] as number,
        op[6] as number
      );
    } else {
      (raw[name] as (...args: unknown[]) => void).apply(ctx, op.slice(1));
    }
  }
  ctx.restore();
}

function realGradient(ctx: ReplayContext, data: DisplayGradient): CanvasGradient {
  const a = data.args;
  const gradient =
    data.gradient === 'linear'
      ? ctx.createLinearGradient(a[0]!, a[1]!, a[2]!, a[3]!)
      : ctx.createRadialGradient(a[0]!, a[1]!, a[2]!, a[3]!, a[4]!, a[5]!);
  for (const [offset, color] of data.stops) {
    gradient.addColorStop(offset, color);
  }
  return gradient;
}

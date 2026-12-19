import { UiGraph } from '../graph/UiGraph';
import { UiNodeType } from '../graph/UiNodeType';
import type { UiNode } from '../graph/UiNode';
import { LayoutEngine } from '../layout/LayoutEngine';
import { CharacterCountTextMeasurer } from '../layout/TextMeasurer';
import type { TextMeasurer } from '../layout/TextMeasurer';
import { Constraints } from '../layout/LayoutTypes';
import type { LayoutBox, LayoutResult } from '../layout/LayoutTypes';
import type { LayoutRecord } from '../layout/LayoutRecord';
import { Canvas2DRenderer } from './canvas2d/Canvas2DRenderer';
import type { Canvas2DContext, Canvas2DGradient } from './canvas2d/Canvas2DContext';
import { CanvasSurface } from './canvas2d/CanvasSurface';
import type { CanvasHost } from './canvas2d/CanvasSurface';
import type { PaintCanvasFactory, PaintContext2D, PaintGradient } from './PaintTarget';
import type { PaintLineCap, PaintLineJoin } from './PaintSurface';

export interface RecordedCall {
  name: string;
  args: unknown[];
  /** Which context made the call, when several record into one log; absent for the frame's own. */
  target?: string;
}

export interface RecordingOptions {
  /** A log to record into, shared with other contexts; a fresh one by default. */
  calls?: RecordedCall[];
  /** Stamped on every call this context records into a shared log. */
  target?: string;
  /**
   * Whether the context tracks its transform and answers `getTransform`,
   * as a real one does. Off by default, because a renderer reads the
   * absence as "no transform worth reporting" and most specs were
   * written against that; see `Canvas2DContext.getTransform`.
   */
  transform?: boolean;
}

type Matrix = [number, number, number, number, number, number];

/**
 * The gradient a recording context hands back, carrying what it was
 * asked for so a test can read the whole paint rather than a `[object
 * CanvasGradient]`. A real one is opaque, which is exactly what makes
 * a gradient hard to assert on without this.
 */
export class RecordedGradient implements Canvas2DGradient {
  readonly stops: { offset: number; color: string }[] = [];

  constructor(
    readonly kind: 'linear' | 'radial',
    readonly args: readonly number[]
  ) {}

  addColorStop(offset: number, color: string): void {
    this.stops.push({ offset, color });
  }
}

/**
 * Deterministic Canvas2D spy: records every call and style
 * assignment so tests can assert the exact draw sequence.
 */
export class RecordingCanvasContext implements Canvas2DContext {
  readonly calls: RecordedCall[];
  private readonly target: string | undefined;
  private matrix: Matrix = [1, 0, 0, 1, 0, 0];
  private readonly matrices: Matrix[] = [];
  getTransform?: () => { a: number; b: number; c: number; d: number; e: number; f: number };

  constructor(options: RecordingOptions = {}) {
    this.calls = options.calls ?? [];
    this.target = options.target;
    if (options.transform === true) {
      this.getTransform = () => {
        const [a, b, c, d, e, f] = this.matrix;
        return { a, b, c, d, e, f };
      };
    }
  }

  /** Multiplies the current matrix by another on the right, as a canvas does. */
  private compose(a: number, b: number, c: number, d: number, e: number, f: number): void {
    const m = this.matrix;
    this.matrix = [
      m[0] * a + m[2] * b,
      m[1] * a + m[3] * b,
      m[0] * c + m[2] * d,
      m[1] * c + m[3] * d,
      m[0] * e + m[2] * f + m[4],
      m[1] * e + m[3] * f + m[5]
    ];
  }

  private _fillStyle: string | Canvas2DGradient | CanvasPattern = '#000';
  private _strokeStyle: string | Canvas2DGradient | CanvasPattern = '#000';
  private _lineWidth = 1;
  private _lineJoin: CanvasLineJoin = 'miter';
  private _globalAlpha = 1;
  private _font = '';
  private _textAlign: CanvasTextAlign = 'start';
  private _textBaseline: CanvasTextBaseline = 'alphabetic';
  private _shadowColor = 'rgba(0, 0, 0, 0)';
  private _shadowBlur = 0;
  private _shadowOffsetX = 0;
  private _shadowOffsetY = 0;
  /**
   * Tracking, which is a context property rather than part of the font
   * shorthand — and sticky, so a spec can check it was cleared as well
   * as that it was set.
   */
  letterSpacing = '0px';
  /** Word spacing, sticky as tracking is. */
  wordSpacing = '0px';

  private _direction: CanvasDirection = 'inherit';

  /** Recorded, so a spec can tell which direction each `fillText` was drawn in. */
  get direction(): CanvasDirection {
    return this._direction;
  }

  set direction(value: CanvasDirection) {
    this._direction = value;
    this.record('set:direction', [value]);
  }

  get fillStyle(): string | Canvas2DGradient | CanvasPattern {
    return this._fillStyle;
  }

  set fillStyle(value: string | Canvas2DGradient | CanvasPattern) {
    this._fillStyle = value;
    this.record('set:fillStyle', [value]);
  }

  get strokeStyle(): string | Canvas2DGradient | CanvasPattern {
    return this._strokeStyle;
  }

  set strokeStyle(value: string | Canvas2DGradient | CanvasPattern) {
    this._strokeStyle = value;
    this.record('set:strokeStyle', [value]);
  }

  get lineWidth(): number {
    return this._lineWidth;
  }

  set lineWidth(value: number) {
    this._lineWidth = value;
    this.record('set:lineWidth', [value]);
  }

  get lineJoin(): CanvasLineJoin {
    return this._lineJoin;
  }

  set lineJoin(value: CanvasLineJoin) {
    this._lineJoin = value;
    this.record('set:lineJoin', [value]);
  }

  get globalAlpha(): number {
    return this._globalAlpha;
  }

  set globalAlpha(value: number) {
    this._globalAlpha = value;
    this.record('set:globalAlpha', [value]);
  }

  get font(): string {
    return this._font;
  }

  set font(value: string) {
    this._font = value;
    this.record('set:font', [value]);
  }

  get textAlign(): CanvasTextAlign {
    return this._textAlign;
  }

  set textAlign(value: CanvasTextAlign) {
    this._textAlign = value;
    this.record('set:textAlign', [value]);
  }

  get textBaseline(): CanvasTextBaseline {
    return this._textBaseline;
  }

  set textBaseline(value: CanvasTextBaseline) {
    this._textBaseline = value;
    this.record('set:textBaseline', [value]);
  }

  get shadowColor(): string {
    return this._shadowColor;
  }

  set shadowColor(value: string) {
    this._shadowColor = value;
    this.record('set:shadowColor', [value]);
  }

  get shadowBlur(): number {
    return this._shadowBlur;
  }

  set shadowBlur(value: number) {
    this._shadowBlur = value;
    this.record('set:shadowBlur', [value]);
  }

  get shadowOffsetX(): number {
    return this._shadowOffsetX;
  }

  set shadowOffsetX(value: number) {
    this._shadowOffsetX = value;
    this.record('set:shadowOffsetX', [value]);
  }

  get shadowOffsetY(): number {
    return this._shadowOffsetY;
  }

  set shadowOffsetY(value: number) {
    this._shadowOffsetY = value;
    this.record('set:shadowOffsetY', [value]);
  }

  /**
   * Drawing state saved by `save`, as a real context keeps it. Without
   * it a spec that renders twice read the first frame's leftovers: the
   * renderer multiplies `globalAlpha` inside a `save`, and a double that
   * did not restore it compounded the opacity frame over frame.
   */
  private readonly saved: {
    fillStyle: string | Canvas2DGradient | CanvasPattern;
    strokeStyle: string | Canvas2DGradient | CanvasPattern;
    lineWidth: number;
    lineJoin: CanvasLineJoin;
    globalAlpha: number;
    font: string;
    textAlign: CanvasTextAlign;
    textBaseline: CanvasTextBaseline;
    letterSpacing: string;
    wordSpacing: string;
    shadowColor: string;
    shadowBlur: number;
    shadowOffsetX: number;
    shadowOffsetY: number;
  }[] = [];

  save(): void {
    this.saved.push({
      fillStyle: this._fillStyle,
      strokeStyle: this._strokeStyle,
      lineWidth: this._lineWidth,
      lineJoin: this._lineJoin,
      globalAlpha: this._globalAlpha,
      font: this._font,
      textAlign: this._textAlign,
      textBaseline: this._textBaseline,
      letterSpacing: this.letterSpacing,
      wordSpacing: this.wordSpacing,
      shadowColor: this._shadowColor,
      shadowBlur: this._shadowBlur,
      shadowOffsetX: this._shadowOffsetX,
      shadowOffsetY: this._shadowOffsetY
    });
    this.matrices.push(this.matrix);
    this.record('save', []);
  }

  restore(): void {
    const state = this.saved.pop();
    if (state !== undefined) {
      this._fillStyle = state.fillStyle;
      this._strokeStyle = state.strokeStyle;
      this._lineWidth = state.lineWidth;
      this._lineJoin = state.lineJoin;
      this._globalAlpha = state.globalAlpha;
      this._font = state.font;
      this._textAlign = state.textAlign;
      this._textBaseline = state.textBaseline;
      this.letterSpacing = state.letterSpacing;
      this.wordSpacing = state.wordSpacing;
      this._shadowColor = state.shadowColor;
      this._shadowBlur = state.shadowBlur;
      this._shadowOffsetX = state.shadowOffsetX;
      this._shadowOffsetY = state.shadowOffsetY;
    }
    this.matrix = this.matrices.pop() ?? this.matrix;
    this.record('restore', []);
  }

  translate(x: number, y: number): void {
    this.compose(1, 0, 0, 1, x, y);
    this.record('translate', [x, y]);
  }

  scale(x: number, y: number): void {
    this.compose(x, 0, 0, y, 0, 0);
    this.record('scale', [x, y]);
  }

  rotate(angle: number): void {
    const cos = Math.cos(angle);
    const sin = Math.sin(angle);
    this.compose(cos, sin, -sin, cos, 0, 0);
    this.record('rotate', [angle]);
  }

  setTransform(a: number, b: number, c: number, d: number, e: number, f: number): void {
    this.matrix = [a, b, c, d, e, f];
    this.record('setTransform', [a, b, c, d, e, f]);
  }

  clearRect(x: number, y: number, width: number, height: number): void {
    this.record('clearRect', [x, y, width, height]);
  }

  fillRect(x: number, y: number, width: number, height: number): void {
    this.record('fillRect', [x, y, width, height]);
  }

  strokeRect(x: number, y: number, width: number, height: number): void {
    this.record('strokeRect', [x, y, width, height]);
  }

  beginPath(): void {
    this.record('beginPath', []);
  }

  moveTo(x: number, y: number): void {
    this.record('moveTo', [x, y]);
  }

  lineTo(x: number, y: number): void {
    this.record('lineTo', [x, y]);
  }

  arcTo(x1: number, y1: number, x2: number, y2: number, radius: number): void {
    this.record('arcTo', [x1, y1, x2, y2, radius]);
  }

  closePath(): void {
    this.record('closePath', []);
  }

  rect(x: number, y: number, width: number, height: number): void {
    this.record('rect', [x, y, width, height]);
  }

  clip(): void {
    this.record('clip', []);
  }

  fill(): void {
    this.record('fill', []);
  }

  stroke(): void {
    this.record('stroke', []);
  }

  fillText(text: string, x: number, y: number, maxWidth?: number): void {
    const args = maxWidth === undefined ? [text, x, y] : [text, x, y, maxWidth];
    this.record('fillText', args);
  }

  measureText(text: string): TextMetrics {
    this.record('measureText', [text]);
    return { width: text.length * 8 } as TextMetrics;
  }

  drawImage(image: ImageBitmap, dx: number, dy: number, dw: number, dh: number): void {
    this.record('drawImage', [image, dx, dy, dw, dh]);
  }

  // Path calls a painter's recording makes when it is replayed straight
  // onto the frame's context (`PaintPictureCache.draw`), rather than
  // onto a picture canvas of its own.
  transform(a: number, b: number, c: number, d: number, e: number, f: number): void {
    this.compose(a, b, c, d, e, f);
    this.record('transform', [a, b, c, d, e, f]);
  }

  quadraticCurveTo(cx: number, cy: number, x: number, y: number): void {
    this.record('quadraticCurveTo', [cx, cy, x, y]);
  }

  bezierCurveTo(c1x: number, c1y: number, c2x: number, c2y: number, x: number, y: number): void {
    this.record('bezierCurveTo', [c1x, c1y, c2x, c2y, x, y]);
  }

  arc(x: number, y: number, radius: number, startAngle: number, endAngle: number, counterclockwise = false): void {
    this.record('arc', [x, y, radius, startAngle, endAngle, counterclockwise]);
  }

  setLineDash(segments: readonly number[]): void {
    this.record('setLineDash', [segments]);
  }

  createLinearGradient(x0: number, y0: number, x1: number, y1: number): RecordedGradient {
    const gradient = new RecordedGradient('linear', [x0, y0, x1, y1]);
    this.record('createLinearGradient', [x0, y0, x1, y1]);
    return gradient;
  }

  createRadialGradient(x0: number, y0: number, r0: number, x1: number, y1: number, r1: number): RecordedGradient {
    const gradient = new RecordedGradient('radial', [x0, y0, r0, x1, y1, r1]);
    this.record('createRadialGradient', [x0, y0, r0, x1, y1, r1]);
    return gradient;
  }

  private record(name: string, args: unknown[]): void {
    const call: RecordedCall = { name, args: args.map(normalizeNumber) };
    if (this.target !== undefined) {
      call.target = this.target;
    }
    this.calls.push(call);
  }
}

/**
 * Normalizes -0 to 0 so scroll translations assert cleanly.
 */
function normalizeNumber(value: unknown): unknown {
  if (typeof value === 'number' && Object.is(value, -0)) {
    return 0;
  }
  return value;
}

export function callNames(context: RecordingCanvasContext): string[] {
  return context.calls.map(call => call.name);
}

export function callsOf(context: RecordingCanvasContext, name: string): RecordedCall[] {
  return context.calls.filter(call => call.name === name);
}

export function callArgs(context: RecordingCanvasContext, name: string): unknown[][] {
  return callsOf(context, name).map(call => (call.name.startsWith('set:') ? call.args[0] : call.args) as unknown[]);
}

export function savedDepth(context: RecordingCanvasContext): number {
  let depth = 0;
  for (const call of context.calls) {
    if (call.name === 'save') {
      depth++;
    } else if (call.name === 'restore') {
      depth--;
    }
  }
  return depth;
}

/**
 * Deterministic `PaintContext2D` spy: the picture rasteriser's
 * equivalent of `RecordingCanvasContext`, so a spec can assert what a
 * painter actually drew without a browser.
 */
export class RecordingPaintContext implements PaintContext2D {
  readonly calls: RecordedCall[] = [];

  lineDashOffset = 0;
  lineWidth = 1;
  lineCap: PaintLineCap = 'butt';
  lineJoin: PaintLineJoin = 'miter';
  miterLimit = 10;
  globalAlpha = 1;
  globalCompositeOperation = 'source-over';
  filter = 'none';
  fillStyle: string | PaintGradient = '#000';
  strokeStyle: string | PaintGradient = '#000';
  font = '';
  textAlign: 'left' | 'center' | 'right' = 'left';
  textBaseline = 'alphabetic' as const;

  save(): void {
    this.record('save', []);
  }

  restore(): void {
    this.record('restore', []);
  }

  translate(x: number, y: number): void {
    this.record('translate', [x, y]);
  }

  scale(x: number, y: number): void {
    this.record('scale', [x, y]);
  }

  rotate(angle: number): void {
    this.record('rotate', [angle]);
  }

  transform(a: number, b: number, c: number, d: number, e: number, f: number): void {
    this.record('transform', [a, b, c, d, e, f]);
  }

  beginPath(): void {
    this.record('beginPath', []);
  }

  moveTo(x: number, y: number): void {
    this.record('moveTo', [x, y]);
  }

  lineTo(x: number, y: number): void {
    this.record('lineTo', [x, y]);
  }

  quadraticCurveTo(cx: number, cy: number, x: number, y: number): void {
    this.record('quadraticCurveTo', [cx, cy, x, y]);
  }

  bezierCurveTo(c1x: number, c1y: number, c2x: number, c2y: number, x: number, y: number): void {
    this.record('bezierCurveTo', [c1x, c1y, c2x, c2y, x, y]);
  }

  arc(x: number, y: number, radius: number, startAngle: number, endAngle: number, counterclockwise = false): void {
    this.record('arc', [x, y, radius, startAngle, endAngle, counterclockwise]);
  }

  arcTo(x1: number, y1: number, x2: number, y2: number, radius: number): void {
    this.record('arcTo', [x1, y1, x2, y2, radius]);
  }

  rect(x: number, y: number, width: number, height: number): void {
    this.record('rect', [x, y, width, height]);
  }

  closePath(): void {
    this.record('closePath', []);
  }

  fill(fillRule?: 'nonzero' | 'evenodd'): void {
    this.record('fill', [fillRule ?? 'nonzero', this.fillStyle]);
  }

  stroke(): void {
    this.record('stroke', [this.strokeStyle, this.lineWidth]);
  }

  clip(fillRule?: 'nonzero' | 'evenodd'): void {
    this.record('clip', [fillRule ?? 'nonzero']);
  }

  fillText(text: string, x: number, y: number): void {
    this.record('fillText', [text, x, y, this.font, this.textAlign]);
  }

  /** Eight units a character, as the canvas double measures: wide enough to tell texts apart, and recorded. */
  measureText(text: string): { width: number } {
    this.record('measureText', [text, this.font]);
    return { width: text.length * 8 };
  }

  drawImage(image: ImageBitmap, dx: number, dy: number, dw: number, dh: number): void {
    this.record('drawImage', [image, dx, dy, dw, dh]);
  }

  setLineDash(segments: readonly number[]): void {
    this.record('setLineDash', [[...segments]]);
  }

  createLinearGradient(x0: number, y0: number, x1: number, y1: number): RecordedGradient {
    const gradient = new RecordedGradient('linear', [x0, y0, x1, y1]);
    this.record('createLinearGradient', [x0, y0, x1, y1]);
    return gradient;
  }

  createRadialGradient(x0: number, y0: number, r0: number, x1: number, y1: number, r1: number): RecordedGradient {
    const gradient = new RecordedGradient('radial', [x0, y0, r0, x1, y1, r1]);
    this.record('createRadialGradient', [x0, y0, r0, x1, y1, r1]);
    return gradient;
  }

  private record(name: string, args: unknown[]): void {
    this.calls.push({ name, args: args.map(normalizeNumber) });
  }
}

/**
 * A picture that never becomes real pixels.
 *
 * `take()` hands back a stand-in for the `ImageBitmap` a browser would
 * transfer out of an `OffscreenCanvas`, carrying only the size and a
 * `close`, which is all either renderer reads off one. Every context
 * the factory hands out is kept, so a spec can assert both what was
 * drawn and how many times anything was drawn at all.
 */
export class FakePaintCanvases {
  readonly contexts: RecordingPaintContext[] = [];
  readonly bitmaps: { width: number; height: number; closed: boolean }[] = [];

  readonly create: PaintCanvasFactory = (width, height) => {
    const context = new RecordingPaintContext();
    this.contexts.push(context);
    const bitmap = { width, height, closed: false };
    this.bitmaps.push(bitmap);
    return {
      context: () => context,
      take: () =>
        ({
          width,
          height,
          close: () => {
            bitmap.closed = true;
          }
        }) as unknown as ImageBitmap
    };
  };

  /** The calls made into the most recent picture. */
  get last(): RecordingPaintContext {
    const context = this.contexts.at(-1);
    if (context === undefined) {
      throw new Error('No picture has been rasterised.');
    }
    return context;
  }

  reset(): void {
    this.contexts.length = 0;
    this.bitmaps.length = 0;
  }
}

/**
 * A canvas host backed by a recording context.
 */
export class FakeCanvasHost implements CanvasHost {
  width = 0;
  height = 0;
  private contextRequests = 0;
  /** The settings each `getContext` was given, in order. */
  readonly contextSettings: (CanvasRenderingContext2DSettings | undefined)[] = [];

  /** `label` names the host for a spec that meets it again as a `drawImage` source. */
  constructor(
    private readonly context: Canvas2DContext | null,
    readonly label?: string
  ) {
    // A context knows its canvas, as a browser's does: what reads back what was drawn into it (a backdrop blur) finds
    // it there.
    if (context !== null) (context as { canvas?: unknown }).canvas = this;
  }

  getContext(
    _contextId: '2d',
    settings?: CanvasRenderingContext2DSettings
  ): CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D | null {
    this.contextRequests++;
    this.contextSettings.push(settings);
    return this.context as unknown as CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D;
  }

  get contextRequestCount(): number {
    return this.contextRequests;
  }
}

/**
 * Shared harness: a real UiGraph + LayoutEngine + Canvas2DRenderer
 * over a recording context. Deterministic layout comes from the
 * CharacterCountTextMeasurer, shared by layout and renderer.
 */
export class RenderHarness {
  readonly graph = new UiGraph();
  readonly measurer: TextMeasurer = new CharacterCountTextMeasurer();
  readonly engine = new LayoutEngine(this.measurer);
  readonly context: RecordingCanvasContext;
  readonly host: FakeCanvasHost;
  readonly surface: CanvasSurface;
  readonly renderer: Canvas2DRenderer;
  /** The layers opacity groups were drawn in, by label; empty without `groups`. */
  readonly groupLayers = new Map<string, FakeCanvasHost>();

  /**
   * With `groups`, opacity groups get layers as they do in a browser:
   * the context tracks its transform, and each layer is a recording
   * context writing into the frame's log, its calls stamped with the
   * layer's label (`group0`, `group1`, ...) and its host met again as
   * the source of the `drawImage` that blends it. Text is not kept as
   * pixels, so it is still drawn as `fillText`.
   */
  constructor(
    logicalWidth: number = 800,
    logicalHeight: number = 600,
    dpr: number = 1,
    options: { groups?: boolean } = {}
  ) {
    const groups = options.groups === true;
    this.context = new RecordingCanvasContext({ transform: groups });
    this.host = new FakeCanvasHost(this.context);
    this.surface = new CanvasSurface(this.host);
    this.renderer = new Canvas2DRenderer(
      groups
        ? {
            surface: this.surface,
            textCache: false,
            createLayerCanvas: (width, height) => {
              const label = `group${this.groupLayers.size}`;
              const context = new RecordingCanvasContext({ calls: this.context.calls, target: label, transform: true });
              const host = new FakeCanvasHost(context, label);
              host.width = width;
              host.height = height;
              this.groupLayers.set(label, host);
              return host;
            }
          }
        : { surface: this.surface }
    );
    this.surface.setLogicalSize(logicalWidth, logicalHeight, dpr);
  }

  createNode(id: string, type: UiNodeType): UiNode {
    return this.graph.createNode(id, type);
  }

  append(parent: UiNode, ...children: UiNode[]): void {
    for (const child of children) {
      this.graph.appendChild(parent, child);
    }
  }

  layout(node: UiNode, constraints: Constraints = Constraints.tight(800, 600)): LayoutResult {
    return this.engine.layout(node, constraints);
  }

  render(node: UiNode): void {
    // Far in the future: overlay scrollbars have faded, so draw-call
    // assertions see only the scene. Pass `now` yourself to test them.
    this.renderer.render(node, { layout: this.engine, text: this.measurer, now: Number.MAX_SAFE_INTEGER });
  }

  record(node: UiNode): LayoutRecord {
    const record = this.engine.recordFor(node);
    if (record === undefined) {
      throw new Error(`No layout record for '${node.id}'.`);
    }
    return record;
  }

  box(node: UiNode): LayoutBox {
    const record = this.record(node);
    return { x: record.x, y: record.y, width: record.width, height: record.height };
  }
}

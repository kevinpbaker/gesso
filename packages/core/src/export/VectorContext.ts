import type { Canvas2DContext, Canvas2DGradient } from '../rendering/canvas2d/Canvas2DContext';
import type { CanvasHost } from '../rendering/canvas2d/CanvasSurface';
import type { PaintBlendMode, PaintFillRule, PaintLineCap, PaintLineJoin } from '../rendering/PaintSurface';
import type { PaintContext2D, PaintGradient, PaintPixels } from '../rendering/PaintTarget';
import type { UiImage } from '../properties/UiImage';
import { parseCssColor } from './cssColor';
import { parseFont } from './cssFont';
import {
  boxUnder,
  covers,
  grown,
  intersect,
  isEmpty,
  multiply,
  pathBounds,
  pathRect,
  PathStep,
  transformPath,
  type VectorBounds,
  type VectorClip,
  type VectorColor,
  type VectorDrawn,
  type VectorItem,
  type VectorMatrix,
  type VectorPaint,
  type VectorPath,
  type VectorTextStyle
} from './VectorScene';

/** Measures text as the canvas on screen does; see `measuringContext`. */
export type TextGauge = Pick<Canvas2DContext, 'font' | 'measureText'> & Partial<Canvas2DContext>;

interface State {
  matrix: VectorMatrix;
  clip: VectorClip | null;
  fillStyle: string | RecordedGradient;
  strokeStyle: string | RecordedGradient;
  lineWidth: number;
  lineCap: PaintLineCap;
  lineJoin: PaintLineJoin;
  miterLimit: number;
  lineDash: readonly number[];
  lineDashOffset: number;
  globalAlpha: number;
  globalCompositeOperation: string;
  filter: string;
  font: string;
  textAlign: CanvasTextAlign;
  textBaseline: CanvasTextBaseline;
  letterSpacing: string;
  wordSpacing: string;
  fontStretch: string;
  fontKerning: string;
  lang: string;
  direction: CanvasDirection;
  shadowColor: string;
  shadowBlur: number;
  shadowOffsetX: number;
  shadowOffsetY: number;
}

function freshState(): State {
  return {
    matrix: [1, 0, 0, 1, 0, 0],
    clip: null,
    fillStyle: '#000',
    strokeStyle: '#000',
    lineWidth: 1,
    lineCap: 'butt',
    lineJoin: 'miter',
    miterLimit: 10,
    lineDash: [],
    lineDashOffset: 0,
    globalAlpha: 1,
    globalCompositeOperation: 'source-over',
    filter: 'none',
    font: '10px sans-serif',
    textAlign: 'start',
    textBaseline: 'alphabetic',
    letterSpacing: '0px',
    wordSpacing: '0px',
    fontStretch: 'normal',
    fontKerning: 'auto',
    lang: 'inherit',
    direction: 'inherit',
    shadowColor: 'rgba(0, 0, 0, 0)',
    shadowBlur: 0,
    shadowOffsetX: 0,
    shadowOffsetY: 0
  };
}

/** A gradient as data. Its stops are read when it is drawn with, after they were all added. */
class RecordedGradient {
  readonly stops: { offset: number; color: VectorColor }[] = [];
  constructor(
    readonly kind: 'linear' | 'radial',
    readonly points: readonly number[]
  ) {}
  addColorStop(offset: number, color: string): void {
    this.stops.push({ offset, color: parseCssColor(color) });
  }
}

/**
 * A 2D context that keeps what is drawn on it as a `VectorScene`'s items.
 *
 * It stands where a canvas's own context does, so everything that draws a
 * tree on the screen draws it here too: `Canvas2DRenderer` for the nodes,
 * `PaintTarget` for painters and SVG files. The alternative, a second
 * walk of the tree in each format's words, would have to be taught every
 * rule the renderer knows (paint order, sticky shifts, clips a popover
 * escapes, where a dash falls) and kept in step with it for good.
 *
 * It reports its transform as a real context does, because the renderer
 * uses it: to put edges on whole pixels, and to draw a faded subtree in a
 * layer of its own. A layer here is a `VectorCanvas`, and drawing one
 * canvas onto another nests its items in a group.
 *
 * `unit` is how many of its own pixels make one logical one. Items are
 * kept in logical pixels.
 */
export class VectorContext implements Canvas2DContext, PaintContext2D {
  items: VectorItem[] = [];
  private state = freshState();
  private readonly saved: State[] = [];
  /** The path so far, in logical pixels: each point took the transform it was added under. */
  private path: number[] = [];
  private start: readonly [number, number] = [0, 0];
  private pen: readonly [number, number] | null = null;
  /** Set when the pixels are asked for: the caller is turning a mask's brightness into coverage. */
  luminance = false;

  constructor(
    private readonly size: { readonly width: number; readonly height: number },
    private readonly unit: number,
    private readonly gauge: TextGauge | null,
    /** The part of it that is kept, in logical pixels; its corner is where the items' own coordinates start. */
    private readonly view: {
      readonly x: number;
      readonly y: number;
      readonly width: number;
      readonly height: number;
    } | null
  ) {}

  /** An empty canvas again, its state as a new context's: what giving a real one a size does. */
  reset(): void {
    this.items = [];
    this.state = freshState();
    this.saved.length = 0;
    this.path = [];
    this.pen = null;
    this.luminance = false;
  }

  // ------------------------------------------------------------------ state

  save(): void {
    this.saved.push({ ...this.state });
  }

  restore(): void {
    this.state = this.saved.pop() ?? this.state;
  }

  getTransform(): { a: number; b: number; c: number; d: number; e: number; f: number } {
    const [a, b, c, d, e, f] = this.state.matrix;
    return { a, b, c, d, e, f };
  }

  setTransform(a: number, b: number, c: number, d: number, e: number, f: number): void {
    this.state.matrix = [a, b, c, d, e, f];
  }

  transform(a: number, b: number, c: number, d: number, e: number, f: number): void {
    this.state.matrix = multiply(this.state.matrix, [a, b, c, d, e, f]);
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

  /** From what the caller draws in to logical pixels. */
  private get matrix(): VectorMatrix {
    const k = 1 / this.unit;
    const [a, b, c, d, e, f] = this.state.matrix;
    return [a * k, b * k, c * k, d * k, e * k - (this.view?.x ?? 0), f * k - (this.view?.y ?? 0)];
  }

  // ------------------------------------------------------------------ paths

  private at(x: number, y: number): readonly [number, number] {
    const m = this.matrix;
    return [m[0] * x + m[2] * y + m[4], m[1] * x + m[3] * y + m[5]];
  }

  beginPath(): void {
    this.path = [];
    this.pen = null;
  }

  moveTo(x: number, y: number): void {
    const p = this.at(x, y);
    this.path.push(PathStep.Move, p[0], p[1]);
    this.start = p;
    this.pen = [x, y];
  }

  lineTo(x: number, y: number): void {
    if (this.pen === null) {
      this.moveTo(x, y);
      return;
    }
    const p = this.at(x, y);
    this.path.push(PathStep.Line, p[0], p[1]);
    this.pen = [x, y];
  }

  bezierCurveTo(c1x: number, c1y: number, c2x: number, c2y: number, x: number, y: number): void {
    if (this.pen === null) {
      this.moveTo(c1x, c1y);
    }
    this.path.push(PathStep.Curve, ...this.at(c1x, c1y), ...this.at(c2x, c2y), ...this.at(x, y));
    this.pen = [x, y];
  }

  quadraticCurveTo(cx: number, cy: number, x: number, y: number): void {
    if (this.pen === null) {
      this.moveTo(cx, cy);
    }
    const [px, py] = this.pen!;
    this.bezierCurveTo(
      px + ((cx - px) * 2) / 3,
      py + ((cy - py) * 2) / 3,
      x + ((cx - x) * 2) / 3,
      y + ((cy - y) * 2) / 3,
      x,
      y
    );
  }

  arc(x: number, y: number, radius: number, startAngle: number, endAngle: number, counterclockwise = false): void {
    const full = Math.PI * 2;
    let sweep = endAngle - startAngle;
    // As the canvas has it: a whole turn or more either way is one circle; less is taken round to the way asked for.
    if (counterclockwise ? sweep <= -full : sweep >= full) {
      sweep = counterclockwise ? -full : full;
    } else {
      sweep = ((sweep % full) + full) % full;
      if (counterclockwise && sweep > 0) {
        sweep -= full;
      }
    }
    const from = [x + radius * Math.cos(startAngle), y + radius * Math.sin(startAngle)] as const;
    this.lineTo(from[0], from[1]);
    // A quarter turn at most to a curve, where a cubic is within three parts in ten thousand of the circle.
    const pieces = Math.max(1, Math.ceil(Math.abs(sweep) / (Math.PI / 2) - 1e-9));
    const each = sweep / pieces;
    const reach = (4 / 3) * Math.tan(each / 4) * radius;
    for (let i = 0; i < pieces && sweep !== 0; i++) {
      const a = startAngle + each * i;
      const b = a + each;
      this.bezierCurveTo(
        x + radius * Math.cos(a) - reach * Math.sin(a),
        y + radius * Math.sin(a) + reach * Math.cos(a),
        x + radius * Math.cos(b) + reach * Math.sin(b),
        y + radius * Math.sin(b) - reach * Math.cos(b),
        x + radius * Math.cos(b),
        y + radius * Math.sin(b)
      );
    }
  }

  arcTo(x1: number, y1: number, x2: number, y2: number, radius: number): void {
    if (this.pen === null) {
      this.moveTo(x1, y1);
    }
    const [x0, y0] = this.pen!;
    const inLength = Math.hypot(x0 - x1, y0 - y1);
    const outLength = Math.hypot(x2 - x1, y2 - y1);
    const ux = (x0 - x1) / inLength;
    const uy = (y0 - y1) / inLength;
    const vx = (x2 - x1) / outLength;
    const vy = (y2 - y1) / outLength;
    const cross = ux * vy - uy * vx;
    if (!(radius > 0) || !(inLength > 0) || !(outLength > 0) || Math.abs(cross) < 1e-9) {
      this.lineTo(x1, y1);
      return;
    }
    const half = Math.acos(Math.max(-1, Math.min(1, ux * vx + uy * vy))) / 2;
    const along = radius / Math.tan(half);
    const from = [x1 + ux * along, y1 + uy * along] as const;
    const to = [x1 + vx * along, y1 + vy * along] as const;
    // How far along each tangent the curve's control points are, for the arc between the two.
    const reach = (4 / 3) * Math.tan((Math.PI - 2 * half) / 4) * radius;
    this.lineTo(from[0], from[1]);
    this.bezierCurveTo(
      from[0] - ux * reach,
      from[1] - uy * reach,
      to[0] - vx * reach,
      to[1] - vy * reach,
      to[0],
      to[1]
    );
  }

  rect(x: number, y: number, width: number, height: number): void {
    this.moveTo(x, y);
    this.lineTo(x + width, y);
    this.lineTo(x + width, y + height);
    this.lineTo(x, y + height);
    this.closePath();
    this.pen = [x, y];
  }

  closePath(): void {
    if (this.pen === null) {
      return;
    }
    this.path.push(PathStep.Close);
    // The pen is back where the subpath began. Under a transform changed since, that point has no simple name; a
    // subpath begun by a line after a close is one no caller draws, and a move names its own.
    const back = this.start;
    const m = this.matrix;
    const det = m[0] * m[3] - m[1] * m[2];
    if (det !== 0) {
      const dx = back[0] - m[4];
      const dy = back[1] - m[5];
      this.pen = [(m[3] * dx - m[2] * dy) / det, (m[0] * dy - m[1] * dx) / det];
    }
  }

  clip(rule: PaintFillRule = 'nonzero'): void {
    const path = this.path.slice();
    const parent = this.state.clip;
    const rect = pathRect(path);
    const own = rect ?? (path.length === 0 ? NOTHING : pathBounds(path));
    const outer = parent?.bounds ?? this.bounds;
    if (rect !== null && covers(rect, outer)) {
      // Cuts nothing the clip above it, or the drawing's edge, does not.
      return;
    }
    const bounds = intersect(own, outer);
    // Two rectangles are one; and a shape inside a rectangle needs only itself.
    const joined = parent !== null && parent.rect && (rect !== null || covers(parent.bounds, own));
    this.state.clip = {
      parent: joined ? parent.parent : parent,
      path: rect === null ? path : rectPath(bounds),
      rule,
      bounds,
      rect: rect !== null
    };
  }

  // ------------------------------------------------------------------ drawing

  /** Everything the canvas can show, in logical pixels. */
  private get bounds(): VectorBounds {
    const { width, height } = this.view ?? { width: this.size.width / this.unit, height: this.size.height / this.unit };
    return { left: 0, top: 0, right: width, bottom: height };
  }

  /** Whether something in this box, blurred by this much, shows at all. */
  private shows(box: VectorBounds, blur: number): boolean {
    const reach = blur * 3;
    const seen = this.state.clip?.bounds ?? this.bounds;
    return (
      box.left - reach <= seen.right &&
      box.right + reach >= seen.left &&
      box.top - reach <= seen.bottom &&
      box.bottom + reach >= seen.top &&
      !isEmpty(seen)
    );
  }

  private get drawn(): Omit<VectorDrawn, 'bounds'> {
    const { state } = this;
    const mode = state.globalCompositeOperation;
    return {
      clip: state.clip,
      alpha: state.globalAlpha,
      blend: mode === 'source-over' ? 'normal' : (mode as PaintBlendMode),
      blur: blurOf(state.filter) / this.unit
    };
  }

  private paintOf(style: string | RecordedGradient): VectorPaint {
    return typeof style === 'string'
      ? parseCssColor(style)
      : { kind: style.kind, points: style.points, stops: style.stops, matrix: this.matrix };
  }

  /**
   * Draws an item, and under it the shadow the state gives it: the same
   * item in the shadow's colour, moved and blurred. A shape thrown off
   * the canvas so that only its shadow shows (`paintShadows`) is left
   * out, as nothing of it can be seen.
   */
  private draw(item: VectorItem, solid: boolean): void {
    const box = item.bounds;
    const { shadowColor, shadowBlur, shadowOffsetX, shadowOffsetY } = this.state;
    const color = parseCssColor(shadowColor);
    if (color.a > 0 && solid) {
      const dx = shadowOffsetX / this.unit;
      const dy = shadowOffsetY / this.unit;
      const moved = { left: box.left + dx, top: box.top + dy, right: box.right + dx, bottom: box.bottom + dy };
      // A canvas's blur is twice the deviation of the Gaussian it is drawn with.
      const blur = shadowBlur / 2 / this.unit;
      if (this.shows(moved, blur)) {
        this.items.push(shadowOf(item, color, dx, dy, blur));
      }
    }
    if (this.shows(box, item.blur)) {
      this.items.push(item);
    }
  }

  fill(rule: PaintFillRule = 'nonzero'): void {
    this.fillPath(this.path.slice(), rule);
  }

  private fillPath(path: VectorPath, rule: PaintFillRule): void {
    const fill = this.paintOf(this.state.fillStyle);
    if (path.length === 0 || (fill.kind === 'color' && fill.a === 0)) {
      return;
    }
    this.draw({ kind: 'path', path, rule, fill, stroke: null, ...this.drawn, bounds: pathBounds(path) }, true);
  }

  stroke(): void {
    this.strokePath(this.path.slice());
  }

  private strokePath(path: VectorPath): void {
    const { state } = this;
    const paint = this.paintOf(state.strokeStyle);
    if (path.length === 0 || !(state.lineWidth > 0) || (paint.kind === 'color' && paint.a === 0)) {
      return;
    }
    const m = this.matrix;
    // As far as a miter's point can stand out from the line.
    const reach = (state.lineWidth / 2) * Math.max(1, state.miterLimit) * Math.max(...m.slice(0, 4).map(Math.abs));
    this.draw(
      {
        kind: 'path',
        path,
        rule: 'nonzero',
        fill: null,
        stroke: {
          paint,
          width: state.lineWidth,
          cap: state.lineCap,
          join: state.lineJoin,
          miterLimit: state.miterLimit,
          dash: state.lineDash,
          dashOffset: state.lineDashOffset,
          matrix: m
        },
        ...this.drawn,
        bounds: grown(pathBounds(path), reach)
      },
      true
    );
  }

  fillRect(x: number, y: number, width: number, height: number): void {
    this.fillPath(this.boxPath(x, y, width, height), 'nonzero');
  }

  strokeRect(x: number, y: number, width: number, height: number): void {
    this.strokePath(this.boxPath(x, y, width, height));
  }

  /** A rectangle as a path of its own: `fillRect` leaves the context's path alone. */
  private boxPath(x: number, y: number, width: number, height: number): VectorPath {
    return [
      PathStep.Move,
      ...this.at(x, y),
      PathStep.Line,
      ...this.at(x + width, y),
      PathStep.Line,
      ...this.at(x + width, y + height),
      PathStep.Line,
      ...this.at(x, y + height),
      PathStep.Close
    ];
  }

  /** Only a whole clear means anything here, which is how a frame begins. A part of a drawing is never taken back. */
  clearRect(x: number, y: number, width: number, height: number): void {
    if (covers(boxUnder(this.matrix, x, y, width, height), this.bounds)) {
      this.items = [];
    }
  }

  fillText(text: string, x: number, y: number): void {
    const { state } = this;
    const fill = this.paintOf(state.fillStyle);
    if (text.trim().length === 0 || (fill.kind === 'color' && fill.a === 0)) {
      return;
    }
    const metrics = this.measureText(text);
    const width = metrics.width;
    const rtl = state.direction === 'rtl';
    const align =
      state.textAlign === 'start'
        ? rtl
          ? 'right'
          : 'left'
        : state.textAlign === 'end'
          ? rtl
            ? 'left'
            : 'right'
          : state.textAlign;
    const style = this.textStyle();
    const left = x - (align === 'left' ? 0 : align === 'center' ? width / 2 : width);
    const matrix = this.matrix;
    // Past the line on every side by the font's size, which no glyph's overhang reaches.
    const bounds = boxUnder(matrix, left - style.size, y - style.size * 1.5, width + style.size * 2, style.size * 2.5);
    this.draw({ kind: 'text', text, x, y, width, align, rtl, matrix, style, fill, ...this.drawn, bounds }, true);
  }

  private textStyle(): VectorTextStyle {
    const { state } = this;
    return {
      ...parseFont(state.font),
      stretch: state.fontStretch,
      letterSpacing: parseFloat(state.letterSpacing) || 0,
      wordSpacing: parseFloat(state.wordSpacing) || 0,
      kerning: state.fontKerning,
      lang: state.lang === 'inherit' ? '' : state.lang
    };
  }

  measureText(text: string): TextMetrics {
    const { state, gauge } = this;
    if (gauge === null) {
      const size = parseFont(state.font).size;
      return {
        width: text.length * size * 0.55,
        fontBoundingBoxAscent: size * 0.8,
        fontBoundingBoxDescent: size * 0.2
      } as TextMetrics;
    }
    gauge.font = state.font;
    gauge.letterSpacing = state.letterSpacing;
    gauge.wordSpacing = state.wordSpacing;
    gauge.fontStretch = state.fontStretch;
    gauge.fontKerning = state.fontKerning;
    gauge.lang = state.lang;
    gauge.direction = state.direction;
    return gauge.measureText(text);
  }

  drawImage(image: unknown, dx: number, dy: number, dw: number, dh: number): void {
    const { state } = this;
    const drawn = this.drawn;
    if (image instanceof VectorCanvas || image instanceof VectorPicture) {
      const picture = image instanceof VectorCanvas ? image.picture() : image;
      const k = this.unit;
      const matrix = multiply(this.matrix, [
        (dw / picture.width) * k,
        0,
        0,
        (dh / picture.height) * k,
        dx,
        dy
      ] as VectorMatrix);
      if (state.globalCompositeOperation === 'destination-in') {
        // A masked layer's content meeting its mask (`PaintTarget.endMaskedLayer`), the two in one space.
        this.items = [
          {
            kind: 'group',
            items: this.items,
            matrix: [1, 0, 0, 1, 0, 0],
            grayscale: 0,
            mask: {
              items: picture.items,
              mode: picture.luminance ? 'luminance' : 'alpha',
              width: picture.width / k,
              height: picture.height / k
            },
            clip: null,
            alpha: 1,
            blend: 'normal',
            blur: 0,
            bounds: this.bounds
          }
        ];
        return;
      }
      if (picture.items.length > 0) {
        this.items.push({
          kind: 'group',
          items: cutToEdge(picture.items, { left: 0, top: 0, right: picture.width / k, bottom: picture.height / k }),
          matrix,
          grayscale: grayscaleOf(state.filter),
          mask: null,
          ...drawn,
          bounds: boxUnder(this.matrix, dx, dy, dw, dh)
        });
      }
      return;
    }
    const matrix = this.matrix;
    const bounds = boxUnder(matrix, dx, dy, dw, dh);
    const source = image as CanvasImageSource;
    this.draw({ kind: 'image', source, x: dx, y: dy, width: dw, height: dh, matrix, ...drawn, bounds }, false);
  }

  createLinearGradient(x0: number, y0: number, x1: number, y1: number): Canvas2DGradient & PaintGradient {
    return new RecordedGradient('linear', [x0, y0, x1, y1]);
  }

  createRadialGradient(
    x0: number,
    y0: number,
    r0: number,
    x1: number,
    y1: number,
    r1: number
  ): Canvas2DGradient & PaintGradient {
    return new RecordedGradient('radial', [x0, y0, r0, x1, y1, r1]);
  }

  setLineDash(segments: readonly number[]): void {
    this.state.lineDash = segments.some(length => length > 0) ? [...segments] : [];
  }

  // ------------------------------------------------------------------ properties

  get fillStyle(): string {
    return this.state.fillStyle as string;
  }
  set fillStyle(value: string | Canvas2DGradient | CanvasPattern | PaintGradient) {
    this.state.fillStyle = value as string | RecordedGradient;
  }
  get strokeStyle(): string {
    return this.state.strokeStyle as string;
  }
  set strokeStyle(value: string | Canvas2DGradient | CanvasPattern | PaintGradient) {
    this.state.strokeStyle = value as string | RecordedGradient;
  }
  get lineWidth(): number {
    return this.state.lineWidth;
  }
  set lineWidth(value: number) {
    this.state.lineWidth = value;
  }
  get lineCap(): PaintLineCap {
    return this.state.lineCap;
  }
  set lineCap(value: PaintLineCap) {
    this.state.lineCap = value;
  }
  get lineJoin(): PaintLineJoin {
    return this.state.lineJoin;
  }
  set lineJoin(value: PaintLineJoin) {
    this.state.lineJoin = value;
  }
  get miterLimit(): number {
    return this.state.miterLimit;
  }
  set miterLimit(value: number) {
    this.state.miterLimit = value;
  }
  get lineDashOffset(): number {
    return this.state.lineDashOffset;
  }
  set lineDashOffset(value: number) {
    this.state.lineDashOffset = value;
  }
  get globalAlpha(): number {
    return this.state.globalAlpha;
  }
  set globalAlpha(value: number) {
    this.state.globalAlpha = Math.max(0, Math.min(1, value));
  }
  get globalCompositeOperation(): string {
    return this.state.globalCompositeOperation;
  }
  set globalCompositeOperation(value: string) {
    this.state.globalCompositeOperation = value;
  }
  get filter(): string {
    return this.state.filter;
  }
  set filter(value: string) {
    this.state.filter = value;
  }
  get font(): string {
    return this.state.font;
  }
  set font(value: string) {
    this.state.font = value;
  }
  get textAlign(): 'left' {
    return this.state.textAlign as 'left';
  }
  set textAlign(value: CanvasTextAlign) {
    this.state.textAlign = value;
  }
  get textBaseline(): 'alphabetic' {
    return this.state.textBaseline as 'alphabetic';
  }
  set textBaseline(value: CanvasTextBaseline) {
    this.state.textBaseline = value;
  }
  get letterSpacing(): string {
    return this.state.letterSpacing;
  }
  set letterSpacing(value: string) {
    this.state.letterSpacing = value;
  }
  get wordSpacing(): string {
    return this.state.wordSpacing;
  }
  set wordSpacing(value: string) {
    this.state.wordSpacing = value;
  }
  get fontStretch(): string {
    return this.state.fontStretch;
  }
  set fontStretch(value: string) {
    this.state.fontStretch = value;
  }
  get fontKerning(): string {
    return this.state.fontKerning;
  }
  set fontKerning(value: string) {
    this.state.fontKerning = value;
  }
  get lang(): string {
    return this.state.lang;
  }
  set lang(value: string) {
    this.state.lang = value;
  }
  get direction(): CanvasDirection {
    return this.state.direction;
  }
  set direction(value: CanvasDirection) {
    this.state.direction = value;
  }
  get shadowColor(): string {
    return this.state.shadowColor;
  }
  set shadowColor(value: string) {
    this.state.shadowColor = value;
  }
  get shadowBlur(): number {
    return this.state.shadowBlur;
  }
  set shadowBlur(value: number) {
    this.state.shadowBlur = value;
  }
  get shadowOffsetX(): number {
    return this.state.shadowOffsetX;
  }
  set shadowOffsetX(value: number) {
    this.state.shadowOffsetX = value;
  }
  get shadowOffsetY(): number {
    return this.state.shadowOffsetY;
  }
  set shadowOffsetY(value: number) {
    this.state.shadowOffsetY = value;
  }
}

/**
 * The context a mask is drawn on. `PaintTarget` turns a mask's brightness
 * into coverage by reading its pixels and writing them back; there are
 * none here, so being asked for them is what says the mask is one of
 * brightness, and the format does the turning.
 */
class VectorLayerContext extends VectorContext {
  getImageData(_x: number, _y: number, width: number, height: number): PaintPixels {
    this.luminance = true;
    return { width, height, data: new Uint8ClampedArray(0) };
  }

  putImageData(): void {}
}

export interface VectorCanvasOptions {
  /** The part of it to keep. Default: all of it. */
  readonly view?: { readonly x: number; readonly y: number; readonly width: number; readonly height: number };
  /** Whether a painter's masked layer is drawn on it. */
  readonly mask?: boolean;
}

/** A canvas whose context keeps items: the renderer's layers, and the frame itself. Sizing it empties it. */
export class VectorCanvas {
  readonly context: VectorContext;
  private readonly size: { width: number; height: number };

  constructor(width: number, height: number, unit: number, gauge: TextGauge | null, options: VectorCanvasOptions = {}) {
    this.size = { width, height };
    this.context = new (options.mask === true ? VectorLayerContext : VectorContext)(
      this.size,
      unit,
      gauge,
      options.view ?? null
    );
  }

  get width(): number {
    return this.size.width;
  }
  set width(value: number) {
    this.size.width = value;
    this.context.reset();
  }
  get height(): number {
    return this.size.height;
  }
  set height(value: number) {
    this.size.height = value;
    this.context.reset();
  }

  getContext(): VectorContext {
    return this.context;
  }

  /** What is on it now, safe from what is drawn next. */
  picture(): VectorPicture {
    return new VectorPicture(this.width, this.height, this.context.items.slice(), this.context.luminance);
  }

  /** The canvas as the renderer names one. The two are cast at this one place: nothing here is a DOM type. */
  get host(): CanvasHost {
    return this as unknown as CanvasHost;
  }
}

/** What a `VectorCanvas` held when it was taken, for `drawImage`. */
export class VectorPicture {
  constructor(
    readonly width: number,
    readonly height: number,
    readonly items: readonly VectorItem[],
    readonly luminance: boolean
  ) {}

  /** As `PaintCanvas.take` hands one back. */
  get image(): UiImage {
    return this as unknown as UiImage;
  }

  close(): void {}
}

/** A canvas's items as another canvas is given them: a clip at its edge says so while it is a canvas, and is said here. */
function cutToEdge(items: readonly VectorItem[], edge: VectorBounds): readonly VectorItem[] {
  const over = items.some(({ bounds, clip, blur }) => {
    const seen = grown(bounds, blur * 3);
    return !covers(edge, clip === null ? seen : intersect(seen, clip.bounds));
  });
  if (!over) {
    return items;
  }
  return [
    {
      kind: 'group',
      items,
      matrix: [1, 0, 0, 1, 0, 0],
      grayscale: 0,
      mask: null,
      clip: { parent: null, path: rectPath(edge), rule: 'nonzero', bounds: edge, rect: true },
      alpha: 1,
      blend: 'normal',
      blur: 0,
      bounds: edge
    }
  ];
}

const NOTHING: VectorBounds = { left: 0, top: 0, right: 0, bottom: 0 };

/** The four sides of a box, as a path. */
export function rectPath(box: VectorBounds): VectorPath {
  const right = Math.max(box.left, box.right);
  const bottom = Math.max(box.top, box.bottom);
  return [
    PathStep.Move,
    box.left,
    box.top,
    PathStep.Line,
    right,
    box.top,
    PathStep.Line,
    right,
    bottom,
    PathStep.Line,
    box.left,
    bottom,
    PathStep.Close
  ];
}

/** An item as its own shadow: its shape in one colour, moved and blurred. */
function shadowOf(item: VectorItem, color: VectorColor, dx: number, dy: number, blur: number): VectorItem {
  const move = (m: VectorMatrix): VectorMatrix => [m[0], m[1], m[2], m[3], m[4] + dx, m[5] + dy];
  // A shadow is as opaque as what casts it.
  const cast = (paint: VectorPaint): VectorColor =>
    paint.kind === 'color' ? { ...color, a: color.a * paint.a } : color;
  const { left, top, right, bottom } = item.bounds;
  const bounds = { left: left + dx, top: top + dy, right: right + dx, bottom: bottom + dy };
  if (item.kind === 'path') {
    const path = transformPath(item.path, [1, 0, 0, 1, dx, dy]);
    return {
      ...item,
      path,
      blur,
      bounds,
      fill: item.fill === null ? null : cast(item.fill),
      stroke: item.stroke === null ? null : { ...item.stroke, paint: cast(item.stroke.paint) }
    };
  }
  if (item.kind === 'text') {
    return { ...item, matrix: move(item.matrix), blur, bounds, fill: cast(item.fill) };
  }
  return { ...item, matrix: move(item.matrix), blur, bounds };
}

/** The deviation of the `blur()` in a CSS filter list, in the pixels it was given in; 0 for none. */
function blurOf(filter: string): number {
  const match = /blur\(\s*([\d.e+-]+)px\s*\)/.exec(filter);
  return match === null ? 0 : Number(match[1]) || 0;
}

/** The amount of the `grayscale()` in a CSS filter list. */
function grayscaleOf(filter: string): number {
  const match = /grayscale\(\s*([\d.e+-]+)\s*\)/.exec(filter);
  return match === null ? 0 : Math.max(0, Math.min(1, Number(match[1]) || 0));
}

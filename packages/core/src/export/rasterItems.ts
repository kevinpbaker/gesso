import { applyTextStyle } from './glyphOutlines';
import {
  grown,
  intersect,
  isEmpty,
  multiply,
  PathStep,
  STEP_NUMBERS,
  type VectorBounds,
  type VectorClip,
  type VectorColor,
  type VectorItem,
  type VectorMatrix,
  type VectorPaint,
  type VectorPath
} from './VectorScene';

/** Pixels as an image file's data is written from: red, green, blue and alpha, not premultiplied. */
export interface RasterPixels {
  readonly data: Uint8ClampedArray;
  readonly width: number;
  readonly height: number;
}

/** A part of a drawing as pixels, and the box of the drawing they cover. */
export interface Raster extends RasterPixels {
  readonly box: VectorBounds;
}

/** Makes a canvas to draw pixels on, or null where there is none to have. */
export type RasterCanvasFactory = (width: number, height: number) => OffscreenCanvas | null;

type Context = OffscreenCanvasRenderingContext2D;

/** The widest a raster's side may be, below what any browser's canvas takes. */
const MOST_PIXELS = 4096;

/**
 * Draws items as pixels, for a format that has no word for what they do:
 * a PDF cannot blur. Everything else in the drawing stays as shapes.
 *
 * The blur is worked out here rather than asked of the canvas's `filter`,
 * which Safari and the macOS webview do not have.
 */
export function rasterItems(
  items: readonly VectorItem[],
  box: VectorBounds,
  density: number,
  createCanvas: RasterCanvasFactory
): Raster | null {
  const across = box.right - box.left;
  const down = box.bottom - box.top;
  if (isEmpty(box)) {
    return null;
  }
  const scale = Math.min(density, MOST_PIXELS / across, MOST_PIXELS / down);
  const width = Math.max(1, Math.ceil(across * scale));
  const height = Math.max(1, Math.ceil(down * scale));
  const painter = new Painter(width, height, createCanvas);
  const ctx = painter.canvas();
  if (ctx === null) {
    return null;
  }
  painter.draw(ctx, items, [scale, 0, 0, scale, -box.left * scale, -box.top * scale]);
  const { data } = ctx.getImageData(0, 0, width, height);
  return {
    data,
    width,
    height,
    box: { left: box.left, top: box.top, right: box.left + width / scale, bottom: box.top + height / scale }
  };
}

class Painter {
  constructor(
    private readonly width: number,
    private readonly height: number,
    private readonly createCanvas: RasterCanvasFactory
  ) {}

  canvas(): Context | null {
    return this.createCanvas(this.width, this.height)?.getContext('2d', { willReadFrequently: true }) ?? null;
  }

  draw(ctx: Context, items: readonly VectorItem[], base: VectorMatrix): void {
    for (const item of items) {
      ctx.save();
      ctx.setTransform(...base);
      clipTo(ctx, item.clip);
      this.item(ctx, item, base);
      ctx.restore();
    }
  }

  private item(ctx: Context, item: VectorItem, base: VectorMatrix): void {
    const blend = item.blend === 'normal' ? 'source-over' : item.blend;
    const alone =
      item.blur > 0 ||
      (item.kind === 'group' &&
        (item.alpha < 1 ||
          item.blend !== 'normal' ||
          item.mask !== null ||
          item.grayscale > 0 ||
          item.items.some(inner => inner.blend !== 'normal')));
    if (!alone) {
      ctx.globalAlpha = item.kind === 'group' ? 1 : item.alpha;
      ctx.globalCompositeOperation = blend;
      this.shape(ctx, item, base);
      return;
    }
    const layer = this.canvas();
    if (layer === null) {
      return;
    }
    layer.setTransform(...base);
    this.shape(layer, item, base);
    const image = layer.getImageData(0, 0, this.width, this.height);
    if (item.kind === 'group') {
      if (item.grayscale > 0) {
        greyPixels(image.data, item.grayscale);
      }
      const mask = item.mask === null ? null : this.canvas();
      if (item.mask !== null && mask !== null) {
        this.draw(mask, item.mask.items, multiply(base, item.matrix));
        maskPixels(image.data, mask.getImageData(0, 0, this.width, this.height).data, item.mask.mode === 'luminance');
      }
    }
    if (item.blur > 0) {
      blurPixels(image, item.blur * Math.hypot(base[0], base[1]));
    }
    layer.putImageData(image, 0, 0);
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.globalAlpha = item.alpha;
    ctx.globalCompositeOperation = blend;
    ctx.drawImage(layer.canvas, 0, 0);
  }

  /** An item with none of what is laid over the whole of it. */
  private shape(ctx: Context, item: VectorItem, base: VectorMatrix): void {
    switch (item.kind) {
      case 'path':
        if (item.stroke === null) {
          trace(ctx, item.path);
          ctx.fillStyle = styleOf(ctx, item.fill!);
          ctx.fill(item.rule);
        } else {
          const { stroke } = item;
          trace(ctx, item.path);
          ctx.strokeStyle = styleOf(ctx, stroke.paint);
          // The path keeps the points it was given; the pen takes the transform it had.
          ctx.setTransform(...multiply(base, stroke.matrix));
          ctx.lineWidth = stroke.width;
          ctx.lineCap = stroke.cap;
          ctx.lineJoin = stroke.join;
          ctx.miterLimit = stroke.miterLimit;
          ctx.setLineDash([...stroke.dash]);
          ctx.lineDashOffset = stroke.dashOffset;
          ctx.stroke();
        }
        break;
      case 'text':
        ctx.setTransform(...multiply(base, item.matrix));
        applyTextStyle(ctx, item.style, item.rtl);
        ctx.textAlign = item.align;
        ctx.fillStyle = styleOf(ctx, item.fill);
        ctx.fillText(item.text, item.x, item.y);
        break;
      case 'image':
        ctx.setTransform(...multiply(base, item.matrix));
        ctx.imageSmoothingQuality = 'high';
        ctx.drawImage(item.source, item.x, item.y, item.width, item.height);
        break;
      case 'group':
        this.draw(ctx, item.items, multiply(base, item.matrix));
        break;
    }
  }
}

function clipTo(ctx: Context, clip: VectorClip | null): void {
  if (clip !== null) {
    clipTo(ctx, clip.parent);
    trace(ctx, clip.path);
    ctx.clip(clip.rule);
  }
}

function trace(ctx: Context, path: VectorPath): void {
  ctx.beginPath();
  for (let i = 0; i < path.length;) {
    const step = path[i++]!;
    const [a, b, c, d, e, f] = path.slice(i, i + STEP_NUMBERS[step]!) as [
      number,
      number,
      number,
      number,
      number,
      number
    ];
    i += STEP_NUMBERS[step]!;
    if (step === PathStep.Move) {
      ctx.moveTo(a, b);
    } else if (step === PathStep.Line) {
      ctx.lineTo(a, b);
    } else if (step === PathStep.Curve) {
      ctx.bezierCurveTo(a, b, c, d, e, f);
    } else {
      ctx.closePath();
    }
  }
}

function styleOf(ctx: Context, paint: VectorPaint): string | CanvasGradient {
  if (paint.kind === 'color') {
    return css(paint);
  }
  const p = paint.points as number[];
  // Under its own matrix a gradient has only its ends to say it with, which is right for every one that keeps its
  // proportions.
  const m = paint.matrix;
  const at = (x: number, y: number): [number, number] => [m[0] * x + m[2] * y + m[4], m[1] * x + m[3] * y + m[5]];
  const scale = Math.hypot(m[0], m[1]);
  const gradient =
    paint.kind === 'linear'
      ? ctx.createLinearGradient(...at(p[0]!, p[1]!), ...at(p[2]!, p[3]!))
      : ctx.createRadialGradient(...at(p[0]!, p[1]!), p[2]! * scale, ...at(p[3]!, p[4]!), p[5]! * scale);
  for (const { offset, color } of paint.stops) {
    gradient.addColorStop(offset, css(color));
  }
  return gradient;
}

const css = ({ r, g, b, a }: VectorColor): string => `rgba(${r}, ${g}, ${b}, ${a})`;

/** The mix `grayscale()` makes, by CSS's weights. */
export function greyColor(r: number, g: number, b: number, amount: number): readonly [number, number, number] {
  const grey = 0.2126 * r + 0.7152 * g + 0.0722 * b;
  return [r + (grey - r) * amount, g + (grey - g) * amount, b + (grey - b) * amount];
}

export function greyPixels(data: Uint8ClampedArray, amount: number): void {
  for (let i = 0; i < data.length; i += 4) {
    const [r, g, b] = greyColor(data[i]!, data[i + 1]!, data[i + 2]!, amount);
    data[i] = r;
    data[i + 1] = g;
    data[i + 2] = b;
  }
}

function maskPixels(data: Uint8ClampedArray, mask: Uint8ClampedArray, luminance: boolean): void {
  for (let i = 0; i < data.length; i += 4) {
    const alpha = mask[i + 3]! / 255;
    const share = luminance
      ? (alpha * (0.2126 * mask[i]! + 0.7152 * mask[i + 1]! + 0.0722 * mask[i + 2]!)) / 255
      : alpha;
    data[i + 3] = data[i + 3]! * share;
  }
}

/**
 * Blurs pixels by a Gaussian of this deviation, as three box blurs one
 * after another, which come to within a few hundredths of one and cost
 * the same however wide it is (the SVG filter specification gives the
 * widths).
 */
export function blurPixels({ data, width, height }: RasterPixels, deviation: number): void {
  if (!(deviation > 0)) {
    return;
  }
  // Weighted by coverage while they are mixed, or the colour of what is not there bleeds in.
  const from = new Float32Array(data.length);
  for (let i = 0; i < data.length; i += 4) {
    const alpha = data[i + 3]! / 255;
    from[i] = data[i]! * alpha;
    from[i + 1] = data[i + 1]! * alpha;
    from[i + 2] = data[i + 2]! * alpha;
    from[i + 3] = data[i + 3]!;
  }
  const to = new Float32Array(data.length);
  for (const size of boxSizes(deviation)) {
    boxBlur(from, to, width, height, size, 4, width * 4);
    boxBlur(to, from, height, width, size, width * 4, 4);
  }
  for (let i = 0; i < data.length; i += 4) {
    const alpha = from[i + 3]! / 255;
    data[i] = alpha > 0 ? from[i]! / alpha : 0;
    data[i + 1] = alpha > 0 ? from[i + 1]! / alpha : 0;
    data[i + 2] = alpha > 0 ? from[i + 2]! / alpha : 0;
    data[i + 3] = from[i + 3]!;
  }
}

/** Three odd widths whose blurs together have this deviation. */
function boxSizes(deviation: number): number[] {
  const ideal = Math.sqrt(4 * deviation * deviation + 1);
  let low = Math.floor(ideal);
  if (low % 2 === 0) {
    low--;
  }
  const count = Math.round((12 * deviation * deviation - 3 * low * low - 12 * low - 9) / (-4 * low - 4));
  return [0, 1, 2].map(i => (i < count ? low : low + 2));
}

/** One pass along `length` pixels `step` apart, for each of `lines` lines `next` apart. Past the ends is empty. */
function boxBlur(
  from: Float32Array,
  to: Float32Array,
  length: number,
  lines: number,
  size: number,
  step: number,
  next: number
): void {
  const reach = (size - 1) / 2;
  for (let line = 0; line < lines; line++) {
    for (let channel = 0; channel < 4; channel++) {
      const start = line * next + channel;
      let sum = 0;
      for (let i = 0; i < Math.min(reach, length); i++) {
        sum += from[start + i * step]!;
      }
      for (let i = 0; i < length; i++) {
        if (i + reach < length) {
          sum += from[start + (i + reach) * step]!;
        }
        if (i - reach - 1 >= 0) {
          sum -= from[start + (i - reach - 1) * step]!;
        }
        to[start + i * step] = sum / size;
      }
    }
  }
}

/** The part of the drawing an item shows in, its blur's reach included, or null where none of it does. */
export function shownBox(item: VectorItem, within: VectorBounds): VectorBounds | null {
  const own = grown(item.bounds, item.blur * 3 + 1);
  const box = intersect(item.clip === null ? own : intersect(own, item.clip.bounds), within);
  return isEmpty(box) ? null : box;
}

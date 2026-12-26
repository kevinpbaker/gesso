import { graphemeBoundaries } from '../editing/TextBoundaries';
import { traceContours } from './traceContours';
import type { TextGauge } from './VectorContext';
import { multiply, transformPath, type VectorPath, type VectorTextItem, type VectorTextStyle } from './VectorScene';

/**
 * A glyph, or a word of them that only make sense together, drawn from an
 * origin on the baseline at its left edge, in the units its font size is in.
 */
export interface GlyphOutline {
  readonly path: VectorPath;
  /** Whether it is drawn in colours of its own (an emoji), which an outline cannot say. `path` is then empty. */
  readonly coloured: boolean;
  /** The picture of a coloured one, asked for with `pictures`. */
  readonly pixels?: GlyphPixels;
}

/** A coloured glyph's pixels, and where they are from its origin, in the units its font size is in. */
export interface GlyphPixels {
  readonly data: Uint8ClampedArray;
  readonly width: number;
  readonly height: number;
  readonly placed: { readonly left: number; readonly top: number; readonly width: number; readonly height: number };
}

/** One cluster of a run: what it says, where it starts, and how wide it is. */
export interface PlacedGlyph {
  readonly text: string;
  readonly x: number;
  readonly width: number;
}

/** What tracing draws on: a canvas's context and a way to size it. */
export interface TraceCanvas {
  width: number;
  height: number;
  getContext(kind: '2d', options?: CanvasRenderingContext2DSettings): unknown;
}

type TraceContext = CanvasRenderingContext2D & { lang?: string };

/**
 * How many pixels tall a glyph's em is traced at. Above the 256 past
 * which Skia fills a glyph's own outline instead of hinting it to the
 * pixel grid, so what is traced is the font's shape and not the screen's
 * version of it.
 */
const EM = 320;
/** A coloured glyph's, which is kept as pixels: 144 to an em is 300 to the inch at 34 px. */
const COLOURED_EM = 144;

/**
 * Reads the shapes of glyphs back from a canvas.
 *
 * A canvas draws any font the page can, the system's own included, and
 * hands out the file of none of them. So a glyph is drawn very large once
 * and its edge traced, which gives an outline within about a thousandth
 * of its size, for any font and any script. The alternative is to read
 * font files: it needs a parser and a shaper for every format, and a file
 * that `system-ui` never has.
 *
 * Drawn at its own size under a scale rather than in a larger font,
 * because some fonts change shape with their size (SF Pro among them).
 */
export class GlyphTracer {
  private readonly traced = new Map<string, GlyphOutline>();

  constructor(
    private readonly canvas: TraceCanvas,
    /** Whether a glyph with colours of its own is handed back as pixels, for a file that can hold them. */
    private readonly pictures = false
  ) {}

  outline(text: string, style: VectorTextStyle, rtl: boolean): GlyphOutline {
    const key = `${style.font}\0${style.stretch}\0${style.kerning}\0${style.lang}\0${text.length > 1 ? style.letterSpacing : 0}\0${rtl}\0${text}`;
    let outline = this.traced.get(key);
    if (outline === undefined) {
      outline = this.trace(text, style, rtl);
      this.traced.set(key, outline);
    }
    return outline;
  }

  private context(): TraceContext {
    return this.canvas.getContext('2d', { willReadFrequently: true }) as TraceContext;
  }

  private trace(text: string, style: VectorTextStyle, rtl: boolean): GlyphOutline {
    if (text.trim().length === 0 || !(style.size > 0)) {
      return { path: [], coloured: false };
    }
    const drawn = this.draw(text, style, rtl, EM);
    if (drawn === null) {
      return { path: [], coloured: false };
    }
    const { data, width, height, scale, left, up } = drawn;
    const alpha = new Uint8Array(width * height);
    for (let i = 0; i < alpha.length; i++) {
      const at = i * 4;
      alpha[i] = data[at + 3]!;
      // Black ink, unless the font brought its own.
      if (alpha[i]! > 128 && data[at]! + data[at + 1]! + data[at + 2]! > 48) {
        return { path: [], coloured: true, ...this.coloured(text, style, rtl) };
      }
    }
    const path = traceContours(alpha, width, height);
    return { path: transformPath(path, [1 / scale, 0, 0, 1 / scale, -left / scale, -up / scale]), coloured: false };
  }

  private coloured(text: string, style: VectorTextStyle, rtl: boolean): { pixels?: GlyphPixels } {
    const drawn = this.pictures ? this.draw(text, style, rtl, COLOURED_EM) : null;
    if (drawn === null) {
      return {};
    }
    const { data, width, height, scale, left, up } = drawn;
    const placed = { left: -left / scale, top: -up / scale, width: width / scale, height: height / scale };
    return { pixels: { data, width, height, placed } };
  }

  /** Draws text in black, large, on a canvas its own size, and reads it back. */
  private draw(text: string, style: VectorTextStyle, rtl: boolean, em: number): Drawn | null {
    const scale = em / style.size;
    applyTextStyle(this.context(), style, rtl);
    const box = this.context().measureText(text);
    // Measured at the font's own size, where a glyph's box may be to the whole pixel.
    const spare = Math.ceil(scale) + 4;
    const left = Math.ceil((box.actualBoundingBoxLeft ?? 0) * scale) + spare;
    const up = Math.ceil((box.actualBoundingBoxAscent ?? style.size) * scale) + spare;
    const width = left + Math.ceil((box.actualBoundingBoxRight ?? box.width) * scale) + spare;
    const height = up + Math.ceil((box.actualBoundingBoxDescent ?? style.size / 2) * scale) + spare;
    if (!(width > spare * 2) || !(height > spare * 2)) {
      return null;
    }
    this.canvas.width = width;
    this.canvas.height = height;
    // Sizing a canvas empties its state too.
    const ctx = this.context();
    applyTextStyle(ctx, style, rtl);
    ctx.fillStyle = '#000';
    ctx.setTransform(scale, 0, 0, scale, left, up);
    ctx.fillText(text, 0, 0);
    return { data: ctx.getImageData(0, 0, width, height).data, width, height, scale, left, up };
  }
}

interface Drawn {
  readonly data: Uint8ClampedArray;
  readonly width: number;
  readonly height: number;
  /** Pixels to one of the font size's units, and the origin's place among them. */
  readonly scale: number;
  readonly left: number;
  readonly up: number;
}

/** Sets a run's whole text style on a canvas's context. */
export function applyTextStyle(ctx: TextGauge | TraceContext, style: VectorTextStyle, rtl: boolean): void {
  const target = ctx as TraceContext;
  target.font = style.font;
  target.letterSpacing = `${style.letterSpacing}px`;
  target.wordSpacing = `${style.wordSpacing}px`;
  target.fontStretch = style.stretch as CanvasFontStretch;
  target.fontKerning = style.kerning as CanvasFontKerning;
  target.lang = style.lang === '' ? 'inherit' : style.lang;
  target.direction = rtl ? 'rtl' : 'ltr';
  target.textAlign = 'left';
  target.textBaseline = 'alphabetic';
}

/**
 * Scripts whose letters change shape or place beside each other, so a
 * word of one is a single drawing: Arabic and its relatives, the Indic
 * scripts, Thai, Lao, Tibetan, Myanmar, Khmer and Mongolian.
 */
const JOINED =
  /[\u0600-\u08ff\u0900-\u0dff\u0e00-\u0fff\u1000-\u109f\u1700-\u18af\u1900-\u1cff\ua840-\ua95f\ua980-\uaadf\ufb50-\ufdff\ufe70-\ufeff]/;

/** A run cut into what is drawn as one: grapheme clusters, or whole words in the scripts that join. */
export function clustersOf(text: string): string[] {
  const at = graphemeBoundaries(text);
  const out: string[] = [];
  let joined = false;
  for (let i = 0; i + 1 < at.length; i++) {
    const cluster = text.slice(at[i], at[i + 1]);
    const joins = JOINED.test(cluster);
    if (joins && joined) {
      out[out.length - 1] += cluster;
    } else {
      out.push(cluster);
    }
    joined = joins;
  }
  return out;
}

/**
 * Where each cluster of a run is, from the run's left edge. The text up
 * to and including it is measured, and it is taken to be the last of
 * that: a pair's kerning is in the measure as soon as the second of them
 * is, and moves the second.
 */
export function placeGlyphs(item: VectorTextItem, gauge: TextGauge): PlacedGlyph[] {
  applyTextStyle(gauge, item.style, item.rtl);
  const placed: PlacedGlyph[] = [];
  const widths = new Map<string, number>();
  let said = '';
  for (const text of clustersOf(item.text)) {
    said += text;
    const to = gauge.measureText(said).width;
    let width = widths.get(text);
    if (width === undefined) {
      width = gauge.measureText(text).width;
      widths.set(text, width);
    }
    placed.push({ text, x: item.rtl ? item.width - to : to - width, width });
  }
  return placed;
}

/** The left edge of a run, whichever edge it was placed by. */
export function leftOf(item: VectorTextItem): number {
  return item.x - (item.align === 'left' ? 0 : item.align === 'center' ? item.width / 2 : item.width);
}

/** A whole run as one path in the drawing's space, and whether every glyph of it has an outline. */
export function glyphPaths(item: VectorTextItem, tracer: GlyphTracer, gauge: TextGauge): VectorPath | null {
  const path: number[] = [];
  const left = leftOf(item);
  for (const glyph of placeGlyphs(item, gauge)) {
    const outline = tracer.outline(glyph.text, item.style, item.rtl);
    if (outline.coloured) {
      return null;
    }
    // One at a time: a long run's path is more than a spread call takes.
    for (const value of transformPath(outline.path, multiply(item.matrix, [1, 0, 0, 1, left + glyph.x, item.y]))) {
      path.push(value);
    }
  }
  return path;
}

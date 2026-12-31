import type { Canvas2DContext } from './canvas2d/Canvas2DContext';
import type { CanvasTextStyle } from './TextRenderer';

/**
 * Text measured and placed at the font's own widths on an engine whose
 * canvas rounds each glyph's advance to a whole canvas pixel.
 *
 * **Why.** WebKitGTK on X11, which is where Electrobun puts its window on
 * Linux, gives a canvas the hinted advance of each glyph, rounded to a
 * whole pixel of the canvas's own units, before the transform: at 11px,
 * Inter's `m` is 11 wide rather than 9.9, its `a` 7 rather than 6.1. A
 * canvas scaled to draw at a UI scale or a pixel ratio (1.3 in Mockz at a
 * larger interface) scales those roundings too, so a glyph that rounded
 * up leaves a gap after it as wide as a thin space: `m acOS`,
 * `Workbench b oard`. The same engine on Wayland, Chrome and Safari give
 * fractional advances, and none of this applies there.
 *
 * **What it does there.** A width is measured at `SCALE` times the size
 * and divided, which is the font's own width to a thirty-second of a
 * pixel per glyph, so layout lays text out as every other engine does.
 * A left-to-right run is then drawn in one call, in the same font at
 * `SCALE` times its size under a transform that makes it `SCALE` times
 * smaller. The engine rounds each advance at the large size, a
 * sixteenth of a pixel once scaled down, so every glyph lands where the
 * text before it was measured to end: its kern included, since both
 * come from one shaping of the run. The glyphs are still drawn at the
 * size they show at, the transform's, and ligatures form as they do in
 * every other engine and as the widths already count them.
 *
 * It was once drawn a grapheme cluster at a time, each at its measured
 * place. That put the glyphs on the same pixels, at one `fillText` a
 * letter: about 13 microseconds each in WebKitGTK 2.54, ten times the
 * cost of the run drawn whole, and what a line of prose costs is what a
 * frame of a manuscript costs. Right-to-left text is drawn whole at its
 * own size, as it always was.
 *
 * Whether an engine rounds is found once, on a canvas of its own, never
 * on one a caller draws into, so a recorded or test context is never
 * asked anything it did not ask for.
 */

/** How many times larger a width is measured on a rounding engine. */
export const SCALE = 16;

/** Whether this engine rounds advances; undefined until asked. */
let rounds: boolean | undefined;
/** The canvas measured on; undefined until needed, null where there is none. */
let measuring: Canvas2DContext | null | undefined;
/** A spec's answer to `advancesRounded`, which wins over the engine's own. */
let forced: boolean | undefined;

/** Font shorthands at `SCALE` times their size, by the shorthand: a frame sets a few fonts many times. */
const scaled = new Map<string, string>();
const MAX_SCALED = 256;

/**
 * Whether this engine's canvas rounds each glyph's advance to a whole
 * pixel: true for WebKitGTK on X11, false for Chrome, Safari, Firefox and
 * WebKitGTK on Wayland, and false where there is no canvas to ask.
 */
export function advancesRounded(): boolean {
  if (forced !== undefined) {
    return forced;
  }
  if (rounds === undefined) {
    const ctx = measuringContext();
    rounds = ctx === null ? false : roundsOn(ctx);
  }
  return rounds;
}

/**
 * Whether `ctx` rounds advances: some letters measured at 10px differ by
 * more than an eighth of a pixel from the same letters at 160px over 16.
 * A measure that ignores the font size (a stub) is not counted as one.
 */
export function roundsOn(ctx: Pick<Canvas2DContext, 'font' | 'measureText'>): boolean {
  let off = 0;
  let sized = false;
  for (const letter of 'mwabdegosOBW') {
    ctx.font = '10px sans-serif';
    const small = ctx.measureText(letter).width;
    ctx.font = `${10 * SCALE}px sans-serif`;
    const large = ctx.measureText(letter).width / SCALE;
    // A measure that follows the size at all is within a pixel or so of
    // it at 10px; a stub that ignores the size is sixteen times off.
    if (small > 0 && Math.abs(large / small - 1) < 0.5) {
      sized = true;
    }
    if (Math.abs(small - large) > 0.125) {
      off++;
    }
  }
  return sized && off >= 3;
}

/**
 * The width of `text` in `style` at the font's own advances: measured at
 * `SCALE` times the size, letter and word spacing scaled with it.
 */
export function linearWidth(text: string, style: CanvasTextStyle): number {
  const ctx = measuringContext();
  if (ctx === null) {
    return 0;
  }
  applyScaled(ctx, style);
  return ctx.measureText(text).width / SCALE;
}

/**
 * Draws one left-to-right run in one call, at the font's own advances:
 * in `style` at `SCALE` times its size and spacing, from `x` and `y`
 * under a transform `SCALE` times smaller. The context's colour is the
 * caller's, already set, and its font and transform are as they were
 * when this returns. A run of blanks draws nothing and is not sent.
 */
export function fillTextLinear(ctx: Canvas2DContext, text: string, x: number, y: number, style: CanvasTextStyle): void {
  if (text.trim().length === 0) {
    return;
  }
  ctx.save();
  // Moved first and scaled after: a context that keeps a far scroll's translation in doubles
  // (`PreciseContext`) adds this one to it before either reaches the canvas.
  ctx.translate(x, y);
  ctx.scale(1 / SCALE, 1 / SCALE);
  applyScaled(ctx, style);
  ctx.fillText(text, 0, 0);
  ctx.restore();
}

/** Sets `style` on `ctx` at `SCALE` times its size and spacing. */
function applyScaled(ctx: Canvas2DContext, style: CanvasTextStyle): void {
  let font = scaled.get(style.font);
  if (font === undefined) {
    font = scaledFont(style.font, SCALE);
    if (scaled.size >= MAX_SCALED) {
      scaled.clear();
    }
    scaled.set(style.font, font);
  }
  ctx.font = font;
  const mutable = ctx as {
    letterSpacing?: string;
    wordSpacing?: string;
    fontStretch?: string;
    fontKerning?: string;
    lang?: string;
  };
  mutable.letterSpacing = `${style.letterSpacing * SCALE}px`;
  mutable.wordSpacing = `${style.wordSpacing * SCALE}px`;
  mutable.fontStretch = style.fontStretch;
  mutable.fontKerning = style.fontKerning;
  mutable.lang = style.lang === '' ? 'inherit' : style.lang;
}

/**
 * A font shorthand with its size multiplied: the first `<number>px` in
 * it, which in a shorthand `buildFontString` made is the size (a weight
 * has no unit, and the family comes after).
 */
export function scaledFont(font: string, scale: number): string {
  return font.replace(/(\d*\.?\d+(?:e[+-]?\d+)?)px/, (_, size: string) => `${Number(size) * scale}px`);
}

function measuringContext(): Canvas2DContext | null {
  if (measuring === undefined) {
    measuring = null;
    try {
      if (typeof OffscreenCanvas !== 'undefined') {
        measuring = new OffscreenCanvas(1, 1).getContext('2d') as unknown as Canvas2DContext | null;
      } else if (typeof document !== 'undefined') {
        measuring = document.createElement('canvas').getContext('2d') as unknown as Canvas2DContext | null;
      }
    } catch {
      measuring = null;
    }
  }
  return measuring;
}

/**
 * For specs: answers `advancesRounded` with `value`, measuring on `ctx`
 * when given; `undefined` goes back to asking the engine.
 */
export function useAdvancesForTesting(value: boolean | undefined, ctx?: Canvas2DContext): void {
  forced = value;
  if (ctx !== undefined) {
    measuring = ctx;
  } else if (value === undefined) {
    measuring = undefined;
    rounds = undefined;
  }
}

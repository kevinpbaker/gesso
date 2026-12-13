import type { UiNode } from '../graph/UiNode';

/**
 * Text that shrinks to fit a box: a text node's `fitText`.
 *
 * The text is laid out at its own font size first. If its box, padding
 * included, is wider than `maxWidth` or taller than `maxHeight`, the
 * size steps down by `step` (from the size floored to a whole pixel,
 * when the step is a whole number) until the box fits, or the size
 * reaches `minFontSize`. Lines wrap as they would at the box's own
 * width, never wider than `maxWidth`, so a long paragraph fits by
 * shrinking and wrapping both, and a word too wide for a line shrinks
 * until it fits one.
 *
 * This is what a page does with a script that lowers `font-size` while
 * `scrollWidth` or `scrollHeight` is over a limit: the display app's
 * `appPrintCardScaleDownText` (a 1 px step, line height 1.2 of the
 * size, `maxWidthInPx` and `maxHeightInPx`), and its `appScaleDownText`
 * (a 2 px step, the box's own width) with `maxWidth` left out.
 */
export interface UiFitText {
  /** The widest the text's box may be, in px, padding included. Default: the box's width when it is set from outside. */
  readonly maxWidth?: number;
  /** The tallest the text's box may be, in px, padding included. Default: no limit. */
  readonly maxHeight?: number;
  /** How far each step lowers the size, in px. Default 1. */
  readonly step?: number;
  /** The smallest size it takes, in px, fitting or not. Default: one step. */
  readonly minFontSize?: number;
  /**
   * The line height as a factor of each size tried, rounded to two
   * decimals, as the app sets `line-height` with each step. Without
   * it, a `lineHeight` set on the node is kept as it is, and one not
   * set is the normal 1.2 of the size.
   */
  readonly lineHeightScale?: number;
}

/** `fitText` with its defaults filled in and its numbers checked; undefined for anything that is not a fit. */
export interface UiFitTextResolved {
  readonly maxWidth: number | undefined;
  readonly maxHeight: number | undefined;
  readonly step: number;
  readonly minFontSize: number;
  readonly lineHeightScale: number | undefined;
}

export function resolveFitText(value: unknown): UiFitTextResolved | undefined {
  if (value === null || typeof value !== 'object') {
    return undefined;
  }
  const fit = value as UiFitText;
  const positive = (each: unknown) =>
    typeof each === 'number' && Number.isFinite(each) && each > 0 ? each : undefined;
  const step = positive(fit.step) ?? 1;
  return {
    maxWidth: positive(fit.maxWidth),
    maxHeight: positive(fit.maxHeight),
    step,
    minFontSize: positive(fit.minFontSize) ?? step,
    lineHeightScale: positive(fit.lineHeightScale)
  };
}

/** Two `fitText` values that fit text the same way: an object written again each render is not a change. */
export function fitTextEqual(a: unknown, b: unknown): boolean {
  if (Object.is(a, b)) {
    return true;
  }
  const one = resolveFitText(a);
  const two = resolveFitText(b);
  if (one === undefined || two === undefined) {
    return one === two;
  }
  return (
    one.maxWidth === two.maxWidth &&
    one.maxHeight === two.maxHeight &&
    one.step === two.step &&
    one.minFontSize === two.minFontSize &&
    one.lineHeightScale === two.lineHeightScale
  );
}

/** The size and line height layout fitted a node's text to. */
export interface UiFittedFont {
  readonly fontSize: number;
  readonly lineHeight: number;
}

/**
 * What layout fitted each node's text to, for paint and everything else
 * that resolves the node's font (`resolveFontInto`) to draw what layout
 * measured. Layout sets it on each measure of a node with `fitText`,
 * and clears it when the text fits as it is.
 */
const fitted = new WeakMap<UiNode, UiFittedFont>();

export function setFittedFont(node: UiNode, font: UiFittedFont | undefined): void {
  if (font === undefined) {
    fitted.delete(node);
    return;
  }
  const known = fitted.get(node);
  // The same fit kept as the same object: paint keys a node's state on it (paintStateOf).
  if (known === undefined || known.fontSize !== font.fontSize || known.lineHeight !== font.lineHeight) {
    fitted.set(node, font);
  }
}

export function fittedFontOf(node: UiNode): UiFittedFont | undefined {
  return fitted.get(node);
}

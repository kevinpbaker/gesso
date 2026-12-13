import type { UiFitTextResolved, UiFittedFont } from '../properties/UiFitText';
import { DEFAULT_LINE_HEIGHT_FACTOR, LINE_HEIGHT_NORMAL } from '../properties/UiTextFont';
import type { ParagraphLayout, TextMeasureRequest, TextWrap } from './TextMeasurer';

/**
 * The size a text's `fitText` takes it to (see `UiFitText`), or
 * undefined when it fits at its own size.
 *
 * `request` is the text at its own size, wrapping at the box's width
 * (undefined when the question has none); `padding` is the box's, which
 * the limits include. `ownLineHeight` says the node set its line height,
 * which then stays as it is unless the fit scales it; a `normal` line
 * (`LINE_HEIGHT_NORMAL`) stays normal, the font's at each size tried.
 */
export function fitFont(
  request: TextMeasureRequest,
  fit: UiFitTextResolved,
  padding: { readonly width: number; readonly height: number },
  ownLineHeight: boolean,
  layout: (request: TextMeasureRequest) => ParagraphLayout
): UiFittedFont | undefined {
  const boxWidth = request.maxWidth === undefined ? undefined : request.maxWidth + padding.width;
  // Without a width of its own, the box's: a width set from outside is the box the text must fit.
  const maxWidth = fit.maxWidth ?? (request.exactWidth === true ? boxWidth : undefined);
  // Lines wrap at the box's width, never wider than the limit, and a word wider than that overflows to be measured.
  const wrapAt = Math.min(request.maxWidth ?? Infinity, (fit.maxWidth ?? Infinity) - padding.width);
  const base: TextMeasureRequest = {
    ...request,
    maxWidth: Number.isFinite(wrapAt) ? Math.max(0, wrapAt) : undefined,
    exactWidth: Number.isFinite(wrapAt) ? true : undefined,
    // Every line counts toward the height a clamp would hide.
    maxLines: undefined,
    overflow: undefined
  };
  const fits = (size: number, lineHeight: number, wrap?: TextWrap) => {
    const paragraph = layout({ ...base, fontSize: size, lineHeight, ...(wrap === undefined ? {} : { wrap }) });
    let widest = 0;
    for (const line of paragraph.lines) {
      widest = Math.max(widest, line.width);
    }
    // Whole pixels, as scrollWidth and scrollHeight answer.
    const width = Math.round(widest + padding.width);
    const height = Math.round(paragraph.height + padding.height);
    return (
      (maxWidth === undefined || width <= maxWidth + fit.slack) &&
      (fit.maxHeight === undefined || height <= fit.maxHeight)
    );
  };
  const own = request.fontSize;
  const lineHeightAt = (size: number) => fittedLineHeight(size, request, fit, ownLineHeight);
  if (maxWidth === undefined && fit.maxHeight === undefined) {
    return undefined;
  }
  // Shrinking on one line (`white-space: pre`), and wrapping (`pre-line`) once at the smallest size.
  const oneLine: TextWrap | undefined = fit.wrapAtMinimum ? 'none' : undefined;
  if (fits(own, request.lineHeight ?? own * DEFAULT_LINE_HEIGHT_FACTOR, oneLine)) {
    return undefined;
  }
  const stepFits = (size: number) => fits(size, lineHeightAt(size), oneLine);
  // The app reads the size as a whole number before its first step, and steps a float only when told to.
  const start = Number.isInteger(fit.step) ? Math.floor(own) : own;
  let size = start - fit.step;
  let last: number | undefined;
  while (size >= fit.minFontSize) {
    if (stepFits(size)) {
      return {
        fontSize: size,
        lineHeight: lineHeightAt(size),
        ...(oneLine === undefined ? {} : { textWrap: oneLine })
      };
    }
    last = size;
    size -= fit.step;
  }
  if (fit.wrapAtMinimum) {
    // The last size it stepped to, or its own when the first step was already below the smallest: wrapped there.
    const wrapped: TextWrap = request.wrap === undefined || request.wrap === 'none' ? 'word' : request.wrap;
    return last === undefined
      ? { fontSize: own, lineHeight: request.lineHeight ?? own * DEFAULT_LINE_HEIGHT_FACTOR, textWrap: wrapped }
      : { fontSize: last, lineHeight: lineHeightAt(last), textWrap: wrapped };
  }
  const smallest = Math.min(own, fit.minFontSize);
  return { fontSize: smallest, lineHeight: lineHeightAt(smallest) };
}

/**
 * The line height a fit gives the text at `size`: `lineHeightScale` of
 * it, rounded to two decimals; else the node's own `lineHeight`, kept;
 * else the normal 1.2 of the size.
 */
export function fittedLineHeight(
  size: number,
  request: TextMeasureRequest,
  fit: UiFitTextResolved,
  ownLineHeight: boolean
): number {
  return fit.lineHeightScale !== undefined
    ? Math.round(size * fit.lineHeightScale * 100) / 100
    : (ownLineHeight || request.lineHeight === LINE_HEIGHT_NORMAL) && request.lineHeight !== undefined
      ? request.lineHeight
      : size * DEFAULT_LINE_HEIGHT_FACTOR;
}

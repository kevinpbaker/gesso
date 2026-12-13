import type { UiFitTextResolved, UiFittedFont } from '../properties/UiFitText';
import { DEFAULT_LINE_HEIGHT_FACTOR } from '../properties/UiTextFont';
import type { ParagraphLayout, TextMeasureRequest } from './TextMeasurer';

/**
 * The size a text's `fitText` takes it to (see `UiFitText`), or
 * undefined when it fits at its own size.
 *
 * `request` is the text at its own size, wrapping at the box's width
 * (undefined when the question has none); `padding` is the box's, which
 * the limits include. `ownLineHeight` says the node set its line height,
 * which then stays as it is unless the fit scales it.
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
  const fits = (size: number, lineHeight: number) => {
    const paragraph = layout({ ...base, fontSize: size, lineHeight });
    let widest = 0;
    for (const line of paragraph.lines) {
      widest = Math.max(widest, line.width);
    }
    // Whole pixels, as scrollWidth and scrollHeight answer.
    const width = Math.round(widest + padding.width);
    const height = Math.round(paragraph.height + padding.height);
    return (maxWidth === undefined || width <= maxWidth) && (fit.maxHeight === undefined || height <= fit.maxHeight);
  };
  const own = request.fontSize;
  const lineHeightAt = (size: number) =>
    fit.lineHeightScale !== undefined
      ? Math.round(size * fit.lineHeightScale * 100) / 100
      : ownLineHeight && request.lineHeight !== undefined
        ? request.lineHeight
        : size * DEFAULT_LINE_HEIGHT_FACTOR;
  if (maxWidth === undefined && fit.maxHeight === undefined) {
    return undefined;
  }
  if (fits(own, request.lineHeight ?? own * DEFAULT_LINE_HEIGHT_FACTOR)) {
    return undefined;
  }
  // The app reads the size as a whole number before its first step, and steps a float only when told to.
  let size = (Number.isInteger(fit.step) ? Math.floor(own) : own) - fit.step;
  while (size >= fit.minFontSize) {
    if (fits(size, lineHeightAt(size))) {
      return { fontSize: size, lineHeight: lineHeightAt(size) };
    }
    size -= fit.step;
  }
  const smallest = Math.min(own, fit.minFontSize);
  return { fontSize: smallest, lineHeight: lineHeightAt(smallest) };
}

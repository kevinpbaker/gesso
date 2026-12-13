import { describe, expect, it } from 'vitest';

import { resolveFitText } from '../properties/UiFitText';
import { LINE_HEIGHT_NORMAL } from '../properties/UiTextFont';
import { textMeasureRequest } from '../rendering/TextRenderer';
import { fitFont } from './FitText';
import { layoutParagraph, normalLineHeight } from './ParagraphLayout';
import type { FontMetrics, TextMeasureRequest, TextRunMeasurer } from './TextMeasurer';

/**
 * `lineHeight: 'normal'`: a line as tall as the font says, as CSS
 * `line-height: normal`. The metrics are what WebKit measured for
 * Poppins at 16px: Adobe's kit 17 above and 9 below with no gap (a
 * normal line of 26), Google's 17 and 6 with a 10% gap (25).
 */
const measurer = (metrics: (size: number) => FontMetrics): TextRunMeasurer => ({
  measureRunWidth: text => text.length * 8,
  fontMetrics: request => metrics(request.fontSize)
});
const adobe = measurer(size => ({ ascent: Math.round(1.05 * size), descent: Math.round(0.55 * size) }));
const google = measurer(size => ({
  ascent: Math.round(1.05 * size),
  descent: Math.round(0.35 * size),
  lineGap: Math.round(0.1 * size)
}));
const request = (lineHeight: number | undefined, fontSize = 16): TextMeasureRequest => ({
  text: 'Blue Dream',
  fontSize,
  fontFamily: 'Poppins',
  lineHeight
});

describe("a line height of 'normal'", () => {
  it("is the font's ascent, descent and line gap, rounded", () => {
    expect(normalLineHeight({ ascent: 17, descent: 9 })).toBe(26);
    expect(normalLineHeight({ ascent: 16.8, descent: 5.6, lineGap: 1.6 })).toBe(17 + 6 + 2);
  });

  it('lays a line out that tall, the baseline under the ascent and half the gap', () => {
    const kit = layoutParagraph(request(LINE_HEIGHT_NORMAL), adobe);
    expect(kit.lineHeight).toBe(26);
    expect(kit.firstBaseline).toBe(17);
    const own = layoutParagraph(request(LINE_HEIGHT_NORMAL), google);
    expect(own.lineHeight).toBe(25);
    expect(own.firstBaseline).toBe(18);
  });

  it('is opt-in: unset, a line is still the size × 1.2', () => {
    expect(layoutParagraph(request(undefined), adobe).lineHeight).toBeCloseTo(19.2);
    expect(layoutParagraph(request(0), adobe).lineHeight).toBeCloseTo(19.2);
  });

  it('reaches paint as normal, not as no line height', () => {
    const state = {
      fontSize: 16,
      fontFamily: 'Poppins',
      fontWeight: 400,
      lineHeight: LINE_HEIGHT_NORMAL
    } as Parameters<typeof textMeasureRequest>[1];
    expect(textMeasureRequest('Blue Dream', state, { x: 0, y: 0, width: 200, height: 26 }).lineHeight).toBe(
      LINE_HEIGHT_NORMAL
    );
  });

  it("stays normal at each size fitText tries, the font's line at that size", () => {
    const fitted = fitFont(
      { ...request(LINE_HEIGHT_NORMAL, 20), maxWidth: 200 },
      resolveFitText({ maxHeight: 24, minFontSize: 8, step: 1 })!,
      { width: 0, height: 0 },
      false,
      each => layoutParagraph(each, adobe)
    );
    expect(fitted?.lineHeight).toBe(LINE_HEIGHT_NORMAL);
    expect(layoutParagraph({ ...request(LINE_HEIGHT_NORMAL, fitted!.fontSize) }, adobe).lineHeight).toBeLessThanOrEqual(
      24
    );
  });
});

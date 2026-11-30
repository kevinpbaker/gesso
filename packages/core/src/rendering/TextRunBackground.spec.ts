import { describe, expect, it } from 'vitest';

import { createPaintState, type PaintTextSpan } from './PaintState';
import { textRunBackgrounds, type TextLinePlacement } from './TextRenderer';
import { SPILL } from './FrameDamage';
import { rgb8 } from '../properties/UiColor';
import { flattenTextSpans, spansDifferOnlyInPaint, textSpansEqual, type UiTextSpan } from '../properties/UiTextStyle';
import { CharacterCountTextMeasurer } from '../layout/TextMeasurer';

const CHIP = rgb8(220, 230, 255);

/** One line, its box 20 tall at y 10, with one run from x 30 to 70. */
function line(): TextLinePlacement {
  return {
    text: 'x',
    start: 0,
    end: 1,
    x: 0,
    y: 10,
    baselineY: 25,
    width: 100,
    height: 20,
    runs: [{ span: 0, start: 0, end: 1, text: 'x', x: 30, width: 40, rtl: false }]
  };
}

function backgrounds(span: Omit<PaintTextSpan, 'start' | 'end'>, linkHover = -1) {
  const state = { ...createPaintState(), fontSize: 14, spans: [{ start: 0, end: 1, ...span }], linkHover };
  return textRunBackgrounds([line()], state);
}

describe('a run’s background padding and radius', () => {
  it('fills the line box over the run, square, by default', () => {
    expect(backgrounds({ backgroundColor: CHIP })).toEqual([
      { x: 30, y: 10, width: 40, height: 20, color: CHIP, radius: undefined }
    ]);
  });

  it('grows by one padding on every side, and rounds the corners', () => {
    expect(backgrounds({ backgroundColor: CHIP, backgroundPadding: 2, backgroundRadius: 4 })).toEqual([
      { x: 28, y: 8, width: 44, height: 24, color: CHIP, radius: 4 }
    ]);
  });

  it('takes across and down apart, and shrinks toward the glyphs where negative', () => {
    expect(backgrounds({ backgroundColor: CHIP, backgroundPadding: { x: 3, y: -2 }, backgroundRadius: 3 })).toEqual([
      { x: 27, y: 12, width: 46, height: 16, color: CHIP, radius: 3 }
    ]);
    // One side unsaid is no padding on it.
    expect(backgrounds({ backgroundColor: CHIP, backgroundPadding: { x: 3 } })[0]).toMatchObject({ y: 10, height: 20 });
  });

  it('reaches no further than a node’s paint is redrawn past its box', () => {
    const [rect] = backgrounds({ backgroundColor: CHIP, backgroundPadding: 50 });
    expect(rect.x).toBe(30 - SPILL);
    expect(rect.width).toBe(40 + 2 * SPILL);
  });

  it('gives a link’s hover wash the shape of its chip', () => {
    const rects = backgrounds(
      { backgroundColor: CHIP, backgroundPadding: { x: 3, y: -2 }, backgroundRadius: 3, link: { href: '#' } },
      0
    );
    expect(rects).toHaveLength(2);
    expect(rects[1]).toMatchObject({ x: 27, y: 12, width: 46, height: 16, radius: 3 });
  });

  it('is paint only: the text is set where it was, so no glyph or caret moves', () => {
    const before: UiTextSpan[] = [{ text: 'Click ' }, { text: '<b>', atomic: true, backgroundColor: 'surface' }];
    const after: UiTextSpan[] = [
      { text: 'Click ' },
      { text: '<b>', atomic: true, backgroundColor: 'surface', backgroundRadius: 4, backgroundPadding: { x: 3, y: -1 } }
    ];
    expect(textSpansEqual(before, after)).toBe(false);
    expect(spansDifferOnlyInPaint(before, after)).toBe(true);
    const measurer = new CharacterCountTextMeasurer();
    const lay = (spans: UiTextSpan[]) => {
      const flat = flattenTextSpans(spans);
      return measurer.layout({ text: flat.text, fontSize: 14, spans: flat.spans });
    };
    expect(lay(after).lines).toEqual(lay(before).lines);
  });

  it('draws the touching pieces of one run on a line as one shape', () => {
    const state = {
      ...createPaintState(),
      fontSize: 14,
      spans: [{ start: 0, end: 4, backgroundColor: CHIP, backgroundRadius: 4 }]
    };
    const cut: TextLinePlacement = {
      ...line(),
      runs: [
        { span: 0, start: 0, end: 2, text: 'ab', x: 30, width: 20, rtl: false },
        { span: 0, start: 2, end: 4, text: 'cd', x: 50, width: 20, rtl: false }
      ]
    };
    expect(textRunBackgrounds([cut], state)).toEqual([{ x: 30, y: 10, width: 40, height: 20, color: CHIP, radius: 4 }]);
  });

  it('compares padding by value', () => {
    const a: UiTextSpan[] = [{ text: 'x', backgroundPadding: { x: 3, y: 1 } }];
    const b: UiTextSpan[] = [{ text: 'x', backgroundPadding: { x: 3, y: 1 } }];
    const c: UiTextSpan[] = [{ text: 'x', backgroundPadding: { x: 3, y: 2 } }];
    expect(textSpansEqual(a, b)).toBe(true);
    expect(textSpansEqual(a, c)).toBe(false);
  });
});

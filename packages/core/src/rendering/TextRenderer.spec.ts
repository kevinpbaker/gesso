import { describe, expect, it } from 'vitest';

import { CharacterCountTextMeasurer } from '../layout/TextMeasurer';
import type { TextMeasurer } from '../layout/TextMeasurer';
import { RecordingCanvasContext } from './RenderTestUtils';
import { createPaintState } from './PaintState';
import { caretRectFor, offsetAtX } from '../editing/TextGeometry';
import { buildFontString, drawText, layoutTextLines } from './TextRenderer';

function state(overrides: Partial<ReturnType<typeof createPaintState>>) {
  return { ...createPaintState(), ...overrides };
}

const measurer: TextMeasurer = new CharacterCountTextMeasurer();

describe('layoutTextLines', () => {
  it('lays out a single line at the box top-left by default', () => {
    const lines = layoutTextLines(
      { x: 10, y: 20, width: 100, height: 40 },
      state({ text: 'Hello', fontSize: 10 }),
      measurer
    );
    expect(lines).toHaveLength(1);
    // 12px line box around a 10px font: 1 half-leading + 8 ascent.
    expect(lines[0]).toEqual({ text: 'Hello', start: 0, end: 5, x: 10, y: 20, baselineY: 29, width: 30, height: 12 });
  });

  it('centers horizontally', () => {
    const [line] = layoutTextLines(
      { x: 10, y: 20, width: 100, height: 40 },
      state({ text: 'Hello', fontSize: 10, textAlign: 'center' }),
      measurer
    );
    expect(line.x).toBe(10 + (100 - 30) / 2);
  });

  it('right-aligns horizontally', () => {
    const [line] = layoutTextLines(
      { x: 10, y: 20, width: 100, height: 40 },
      state({ text: 'Hello', fontSize: 10, textAlign: 'right' }),
      measurer
    );
    expect(line.x).toBe(10 + 100 - 30);
  });

  it('starts a line too long for its box at the start edge, whatever the alignment, as CSS does', () => {
    // "Wheatland" is 54 wide in a 20-wide box: CSS start-aligns it and it overflows at the end.
    for (const textAlign of ['center', 'right', 'end'] as const) {
      const [line] = layoutTextLines(
        { x: 10, y: 20, width: 20, height: 40 },
        state({ text: 'Wheatland', fontSize: 10, textWrap: 'none', textAlign }),
        measurer
      );
      expect(line.x).toBe(10);
    }
    const [rtl] = layoutTextLines(
      { x: 10, y: 20, width: 20, height: 40 },
      state({ text: 'Wheatland', fontSize: 10, textWrap: 'none', textAlign: 'center', rtl: true }),
      measurer
    );
    expect(rtl.x).toBe(10 + 20 - 54);
  });

  it('centers vertically', () => {
    const [line] = layoutTextLines(
      { x: 10, y: 20, width: 100, height: 40 },
      state({ text: 'Hello', fontSize: 10, verticalAlign: 'middle' }),
      measurer
    );
    expect(line.y).toBe(20 + (40 - 12) / 2);
  });

  it('aligns to the bottom vertically', () => {
    const [line] = layoutTextLines(
      { x: 10, y: 20, width: 100, height: 40 },
      state({ text: 'Hello', fontSize: 10, verticalAlign: 'bottom' }),
      measurer
    );
    expect(line.y).toBe(20 + (40 - 12));
  });

  it('stacks multi-line text by line height', () => {
    const lines = layoutTextLines(
      { x: 0, y: 0, width: 100, height: 60 },
      state({ text: 'a\nb', fontSize: 10 }),
      measurer
    );
    expect(lines).toHaveLength(2);
    expect(lines[0].y).toBe(0);
    expect(lines[1].y).toBe(12);
  });

  it('uses a custom line height when provided', () => {
    const lines = layoutTextLines(
      { x: 0, y: 0, width: 100, height: 60 },
      state({ text: 'a\nb', fontSize: 10, lineHeight: 20 }),
      measurer
    );
    expect(lines[0].height).toBe(20);
    expect(lines[1].y).toBe(20);
  });

  it('wraps at spaces within the box width and stacks the lines', () => {
    const lines = layoutTextLines(
      { x: 0, y: 0, width: 40, height: 60 },
      state({ text: 'ab cd ef', fontSize: 10 }),
      measurer
    );
    expect(lines.map(line => line.text)).toEqual(['ab cd', 'ef']);
    expect(lines[1].y).toBe(12);
  });

  it('honours textWrap none, maxLines and ellipsis from the paint state', () => {
    const single = layoutTextLines(
      { x: 0, y: 0, width: 40, height: 60 },
      state({ text: 'ab cd ef', fontSize: 10, textWrap: 'none' }),
      measurer
    );
    expect(single.map(line => line.text)).toEqual(['ab cd ef']);

    const clamped = layoutTextLines(
      { x: 0, y: 0, width: 40, height: 60 },
      state({ text: 'ab cd ef gh', fontSize: 10, maxLines: 1, textOverflow: 'ellipsis' }),
      measurer
    );
    expect(clamped.map(line => line.text)).toEqual(['ab cd…']);
  });

  it('draws every clamped line, a long word above the last one included', () => {
    const clamped = layoutTextLines(
      { x: 0, y: 0, width: 30, height: 24 },
      state({ text: 'abcdefgh ij kl mn', fontSize: 10, maxLines: 2, textOverflow: 'ellipsis' }),
      measurer
    );
    // The first line was wider than its box, so it was not drawn at all.
    expect(clamped.map(line => [line.text, line.y])).toEqual([
      ['abcd…', 0],
      ['ij k…', 12]
    ]);
  });

  it('draws nothing of an ellipsised text with no width, and its first character in a box too narrow for more', () => {
    const squeezed = (width: number) =>
      layoutTextLines(
        { x: 0, y: 0, width, height: 12 },
        state({ text: 'gesso-code/src/app', fontSize: 10, maxLines: 1, textWrap: 'none', textOverflow: 'ellipsis' }),
        measurer
      );
    // A zero width is measured as no limit: it drew the whole text over what followed.
    expect(squeezed(0)).toEqual([]);
    // Narrower than the ellipsis: the first character stays, and `ellipsisClip` cuts it at the box.
    expect(squeezed(3).map(line => line.text)).toEqual(['g…']);
    expect(squeezed(40).map(line => line.text)).toEqual(['gesso…']);
    // Without an ellipsis, a text overflows as before.
    expect(
      layoutTextLines(
        { x: 0, y: 0, width: 0, height: 12 },
        state({ text: 'gesso', fontSize: 10, textWrap: 'none' }),
        measurer
      ).map(line => line.text)
    ).toEqual(['gesso']);
  });

  it('returns no lines for empty text or non-positive font size', () => {
    expect(
      layoutTextLines({ x: 0, y: 0, width: 100, height: 20 }, state({ text: undefined, fontSize: 10 }), measurer)
    ).toEqual([]);
    expect(
      layoutTextLines({ x: 0, y: 0, width: 100, height: 20 }, state({ text: 'Hello', fontSize: 0 }), measurer)
    ).toEqual([]);
  });
});

describe('buildFontString', () => {
  it('builds a Canvas2D font shorthand', () => {
    expect(buildFontString({ fontWeight: 'bold', fontSize: 14, fontFamily: 'Arial' })).toBe(
      'bold 14px Arial, sans-serif'
    );
    expect(buildFontString({ fontWeight: 700, fontSize: 12, fontFamily: 'sans-serif' })).toBe('700 12px sans-serif');
  });
});

describe('drawText', () => {
  it('installs the text style and draws each line', () => {
    const ctx = new RecordingCanvasContext();
    const textState = state({ text: 'Hi', fontSize: 10, textColor: { r: 0, g: 1, b: 0, a: 1 }, textAlign: 'center' });
    drawText(ctx, { x: 10, y: 20, width: 100, height: 40 }, textState, measurer);

    const names = ctx.calls.map(call => call.name);
    expect(names).toContain('set:font');
    expect(names).toContain('set:fillStyle');
    expect(names).toContain('set:textBaseline');
    expect(names).toContain('set:textAlign');
    expect(ctx.font).toBe('normal 10px sans-serif');
    expect(ctx.textBaseline).toBe('alphabetic');
    expect(ctx.textAlign).toBe('left');

    // Drawn on the baseline at the measured width — never squeezed
    // with fillText's maxWidth.
    const draws = ctx.calls.filter(call => call.name === 'fillText');
    expect(draws).toHaveLength(1);
    expect(draws[0].args).toEqual(['Hi', 10 + (100 - 12) / 2, 29]);
  });

  it('applies the tracking the style asked for, and clears it otherwise', () => {
    // `letterSpacing` was resolved onto the text font and passed into
    // the measure request, and then consumed by nothing: the `label`
    // style asks for 0.5px of tracking and drew with none. It is set on
    // every call rather than only when non-zero because the context
    // keeps it — a label would otherwise space out every run drawn
    // after it.
    const ctx = new RecordingCanvasContext();
    drawText(ctx, { x: 0, y: 0, width: 100, height: 40 }, state({ text: 'Hi', letterSpacing: 0.5 }), measurer);
    expect(ctx.letterSpacing).toBe('0.5px');

    drawText(ctx, { x: 0, y: 0, width: 100, height: 40 }, state({ text: 'Hi' }), measurer);
    expect(ctx.letterSpacing).toBe('0px');
  });

  it('applies the word spacing the text asked for, and clears it otherwise', () => {
    const ctx = new RecordingCanvasContext();
    drawText(ctx, { x: 0, y: 0, width: 100, height: 40 }, state({ text: 'Hi there', wordSpacing: 2 }), measurer);
    expect(ctx.wordSpacing).toBe('2px');

    drawText(ctx, { x: 0, y: 0, width: 100, height: 40 }, state({ text: 'Hi there' }), measurer);
    expect(ctx.wordSpacing).toBe('0px');
  });

  it('draws nothing for empty text', () => {
    const ctx = new RecordingCanvasContext();
    drawText(ctx, { x: 0, y: 0, width: 100, height: 20 }, state({ text: undefined }), measurer);
    expect(ctx.calls).toEqual([]);
  });
});

/**
 * text-align: justify, as CSS and Chrome do it: a wrapped line's spaces
 * stretched to fill the box; the last line, a line ending in a forced
 * break and a line of one word start-aligned.
 */
describe('justified text', () => {
  // Each character is 6 wide at size 10.
  const box = { x: 10, y: 0, width: 100, height: 200 };
  const lay = (text: string, rtl = false) =>
    layoutTextLines(box, state({ text, fontSize: 10, textAlign: 'justify', rtl }), measurer);

  it("stretches a wrapped line's spaces to fill the box, and starts its last line", () => {
    const lines = lay('aa bb cc dd ee ff gg hh');
    expect(lines.length).toBeGreaterThan(1);
    const first = lines[0]!;
    expect(first.x).toBe(10);
    expect(first.width).toBe(100);
    const pieces = first.runs!;
    // Each piece a word and the spaces after it, the first at the left edge, the last word ending at the right.
    expect(pieces[0]!.x).toBe(10);
    const last = pieces[pieces.length - 1]!;
    expect(last.text.trimEnd()).toBe(last.text);
    expect(last.x + last.width).toBeCloseTo(110, 9);
    // Every space gets the same share: the words keep 12 each.
    const gaps = pieces.slice(1).map((piece, at) => piece.x - pieces[at]!.x - 12);
    expect(new Set(gaps.map(gap => gap.toFixed(9))).size).toBe(1);
    // The last line is start-aligned and not stretched.
    const end = lines[lines.length - 1]!;
    expect(end.runs).toBeUndefined();
    expect(end.x).toBe(10);
  });

  it('starts a line that ends in a forced break, and a line of one word', () => {
    const lines = lay('aa bb\ncc dd ee ff gg hh ii jj');
    expect(lines[0]!.runs).toBeUndefined();
    expect(lines[0]!.width).toBe(30);
    const word = lay('abcdefghijklmnop qr');
    expect(word[0]!.runs).toBeUndefined();
  });

  it('lays a right-to-left line from the left edge, its words right to left', () => {
    const lines = lay('אא בב גג דד הה וו זז חח', true);
    const pieces = lines[0]!.runs!;
    expect(pieces[0]!.x).toBe(10);
    // Visual order: the logically first word is rightmost.
    expect(pieces[pieces.length - 1]!.start).toBe(0);
    // The last line of a right-to-left paragraph starts at the right, as CSS's start is.
    const end = lines[lines.length - 1]!;
    expect(end.x + end.width).toBe(110);
  });

  it('puts the caret between the stretched words, and hits them where they are drawn', () => {
    const text = 'aa bb cc dd ee ff gg hh';
    const lines = lay(text);
    const measure = (part: string) => part.length * 6;
    const pieces = lines[0]!.runs!;
    // The caret before "bb" is where its piece is drawn, past the stretched space.
    expect(caretRectFor(lines, text, 3, measure, false).x).toBeCloseTo(pieces[1]!.x, 9);
    // Inside "bb", one character in.
    expect(caretRectFor(lines, text, 4, measure, false).x).toBeCloseTo(pieces[1]!.x + 6, 9);
    expect(offsetAtX(lines, 0, text, pieces[1]!.x + 7, measure, false)).toBe(4);
  });

  it('draws each word where its piece lies', () => {
    const ctx = new RecordingCanvasContext();
    const text = 'aa bb cc dd ee ff gg hh';
    drawText(ctx, box, state({ text, fontSize: 10, textAlign: 'justify' }), measurer);
    const pieces = lay(text)[0]!.runs!;
    const draws = ctx.calls.filter(call => call.name === 'fillText').slice(0, pieces.length);
    expect(draws.map(call => [String(call.args[0]).trimEnd(), call.args[1]])).toEqual(
      pieces.map(piece => [piece.text.trimEnd(), piece.x])
    );
  });
});

/** text-shadow, as CSS draws it: under the text, the last first, its alpha its colour's alone. */
describe('text shadows', () => {
  const black = { r: 0, g: 0, b: 0, a: 1 };
  const red = { r: 1, g: 0, b: 0, a: 0.5 };

  it("throws each shadow from off the surface, in solid fill, before the text's own glyphs", () => {
    const ctx = new RecordingCanvasContext();
    drawText(
      ctx,
      { x: 0, y: 0, width: 100, height: 40 },
      state({
        text: 'Hi',
        fontSize: 10,
        textColor: { r: 1, g: 1, b: 1, a: 0.2 },
        textShadows: [
          { offsetX: 1, offsetY: 2, blurRadius: 4, color: black },
          { offsetX: 0, offsetY: 0, blurRadius: 0, color: red }
        ]
      }),
      measurer
    );
    const names = ctx.calls.map(call => call.name);
    const shadows = ctx.calls.filter(call => call.name === 'set:shadowColor').map(call => call.args[0]);
    // The last shadow first, so the first is on top.
    expect(shadows).toEqual(['rgba(255, 0, 0, 0.5)', '#000']);
    const blurs = ctx.calls.filter(call => call.name === 'set:shadowBlur').map(call => call.args[0]);
    expect(blurs).toEqual([0, 4]);
    // Drawn far off, moved back as far: the shadow lands at its offset.
    const translates = ctx.calls.filter(call => call.name === 'translate').map(call => call.args as number[]);
    const throws = ctx.calls.filter(call => call.name === 'set:shadowOffsetX').map(call => call.args[0] as number);
    expect(translates[1]![0]! + throws[1]!).toBeCloseTo(1, 6);
    expect(translates[1]![1]).toBe(2);
    // Solid, so the text's own alpha does not reach the shadow.
    const fills = ctx.calls.filter(call => call.name === 'set:fillStyle').map(call => call.args[0]);
    expect(fills.slice(0, 2)).toEqual(['#000', '#000']);
    // Three fills of the run: two shadows, then the text, after the last restore.
    const texts = names.flatMap((name, at) => (name === 'fillText' ? [at] : []));
    expect(texts).toHaveLength(3);
    expect(names.lastIndexOf('restore')).toBeLessThan(texts[2]!);
  });

  it('draws nothing more for a paragraph without shadows', () => {
    const ctx = new RecordingCanvasContext();
    drawText(ctx, { x: 0, y: 0, width: 100, height: 40 }, state({ text: 'Hi', fontSize: 10 }), measurer);
    expect(ctx.calls.some(call => call.name === 'set:shadowColor')).toBe(false);
  });
});

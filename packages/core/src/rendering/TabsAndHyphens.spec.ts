import { describe, expect, it } from 'vitest';

import { EditableLayout } from '../editing/EditableLayout';
import { EditableTextModel } from '../editing/EditableTextModel';
import { CharacterCountTextMeasurer } from '../layout/TextMeasurer';
import { offsetAtPointIn, paragraphGeometry, selectionRectsIn } from '../selection/TextSelectionGeometry';
import { createPaintState, type PaintState } from './PaintState';
import { layoutTextLines } from './TextRenderer';

/**
 * Tabs and hyphens as they are drawn, and where the caret, a press and a
 * selection land on them. Every glyph is 6px wide, so a stop is every 48.
 */
const G = 6;
const STOP = 8 * G;

const measurer = new CharacterCountTextMeasurer();

function state(text: string, more: Partial<PaintState> = {}): PaintState {
  return Object.assign(createPaintState(), { text, fontSize: 10, fontFamily: 'sans', ...more });
}

function box(width = 400): { x: number; y: number; width: number; height: number } {
  return { x: 0, y: 0, width, height: 100 };
}

function editable(text: string, width = 400, more: Partial<PaintState> = {}): EditableLayout {
  return new EditableLayout(new EditableTextModel(text), box(width), state(text, more), measurer);
}

describe('a tab', () => {
  it('is a gap to the next stop, and what follows it starts there on every line', () => {
    const lines = layoutTextLines(box(), state('a\tbc\nlonger one\td'), measurer);
    expect(lines.map(line => line.runs!.map(run => [run.text, run.x]))).toEqual([
      [
        ['a', 0],
        [' ', G],
        ['bc', STOP]
      ],
      [
        ['longer one', 0],
        [' ', 10 * G],
        ['d', 2 * STOP]
      ]
    ]);
    expect(lines.map(line => line.width)).toEqual([STOP + 2 * G, 2 * STOP + G]);
  });

  it('keeps its width in a right-to-left paragraph, counted from the right', () => {
    const [line] = layoutTextLines(box(), state('אב\tג', { rtl: true, textAlign: 'right' }), measurer);
    expect(line.runs!.map(run => [run.start, run.x - line.x])).toEqual([
      [3, 0],
      [2, G],
      [0, G + STOP - 2 * G]
    ]);
  });

  it('is cut out of a line that mixes directions', () => {
    const [line] = layoutTextLines(box(), state('ab אב\tcd'), measurer);
    const tab = line.runs!.find(run => run.start === 5)!;
    expect([tab.text, tab.x, tab.width]).toEqual([' ', 5 * G, STOP - 5 * G]);
    expect(line.runs!.at(-1)!.x).toBe(STOP);
  });

  it('has the caret on either side of it, and takes a press for the nearer', () => {
    const field = editable('a\tb');
    expect([0, 1, 2, 3].map(at => field.caretRect(at).x)).toEqual([0, G, STOP, STOP + G]);
    expect(field.offsetAt(G + 4, 5)).toBe(1);
    expect(field.offsetAt(STOP - 4, 5)).toBe(2);
    expect(field.selectionBoxes({ start: 1, end: 2 })).toEqual([{ x: G, y: 0, width: STOP - G, height: 12 }]);
  });

  it('moves the caret from stop to stop at the end of the text, where it hangs', () => {
    const field = editable('ab\t\t');
    expect([2, 3, 4].map(at => field.caretRect(at).x)).toEqual([2 * G, STOP, 2 * STOP]);
    expect(field.offsetAt(STOP + 4, 5)).toBe(3);
    expect(field.offsetAt(2 * STOP + 20, 5)).toBe(4);
    expect(editable('\t').caretRect(1).x).toBe(STOP);
  });

  it('starts nothing over: a justified line with one keeps its stops', () => {
    const lines = layoutTextLines(box(120), state('a\tb c d and more words here', { textAlign: 'justify' }), measurer);
    expect(lines[0].runs!.map(run => run.x)).toEqual([0, G, STOP]);
    expect(lines[0].width).toBeLessThan(120);
  });
});

describe('a hyphen at a break', () => {
  const text = 'use dis\u00adcre\u00adtion now';
  const paint = state(text);

  it('is drawn and is not in the text', () => {
    const lines = layoutTextLines(box(15 * G), paint, measurer);
    expect(lines.map(line => [line.text, line.start, line.end])).toEqual([
      ['use dis\u00adcre\u00ad-', 0, 12],
      ['tion now', 12, 20]
    ]);
    expect(lines[0].width).toBe(13 * G);
  });

  it('is covered by a selection that goes on past it, and no press lands after it', () => {
    const geometry = paragraphGeometry(text, box(15 * G), paint, measurer);
    expect(selectionRectsIn(geometry, 0, 14).map(rect => rect.width)).toEqual([13 * G, 2 * G]);
    expect(offsetAtPointIn(geometry, 15 * G, 5)).toBe(12);
  });

  it('ends a line of runs in the font of the last', () => {
    const spans = [{ start: 4, end: 16, fontSize: 20 }];
    const lines = layoutTextLines(box(21 * G), state(text, { spans }), measurer);
    const last = lines[0].runs!.at(-1)!;
    expect(last.text.endsWith('-')).toBe(true);
    expect(last.span).toBe(0);
    expect(last.width).toBe(last.text.length * 2 * G);
  });

  it('is on the left of a right-to-left line, beside a word of the other direction', () => {
    const mixed = 'אבג ab\u00adcdefgh';
    const [line] = layoutTextLines(box(8 * G), state(mixed, { rtl: true, textAlign: 'right' }), measurer);
    // The soft hyphen takes the paragraph's direction, and draws nothing.
    expect(line.runs!.map(run => run.text)).toEqual(['-', '\u00ad', 'ab', 'אבג ']);
  });
});

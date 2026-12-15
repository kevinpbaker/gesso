import { afterEach, describe, expect, it } from 'vitest';

import type { Canvas2DContext } from './canvas2d/Canvas2DContext';
import { CanvasTextMeasurer } from './canvas2d/CanvasTextMeasurer';
import { advancesRounded, roundsOn, scaledFont, SCALE, useAdvancesForTesting } from './LinearAdvances';
import { drawTextLines, type TextLinePlacement } from './TextRenderer';

/** Inter's advances at 1px, near enough: what a glyph is wide before any rounding. */
const ADVANCE: Record<string, number> = {
  m: 0.9,
  a: 0.556,
  c: 0.535,
  O: 0.765,
  S: 0.64,
  w: 0.82,
  b: 0.61,
  d: 0.61,
  e: 0.57,
  g: 0.6,
  o: 0.59,
  s: 0.52,
  B: 0.66,
  W: 0.95,
  ' ': 0.28
};

/**
 * A canvas that measures as WebKitGTK on X11 does when `round`: each
 * glyph's advance rounded to a whole pixel at the font's size, before
 * any transform. Without it, the font's own widths, as Chrome gives.
 */
function fakeCanvas(round: boolean): Canvas2DContext & { draws: [string, number, number][] } {
  const draws: [string, number, number][] = [];
  const ctx = {
    font: '10px sans-serif',
    letterSpacing: '0px',
    wordSpacing: '0px',
    draws,
    measureText(text: string) {
      const size = Number(/(\d*\.?\d+)px/.exec(this.font)![1]);
      let width = 0;
      for (const ch of text) {
        const advance = (ADVANCE[ch] ?? 0.6) * size;
        width += round ? Math.round(advance) : advance;
      }
      return { width } as TextMetrics;
    },
    fillText(text: string, x: number, y: number) {
      draws.push([text, x, y]);
    }
  };
  return ctx as unknown as Canvas2DContext & { draws: [string, number, number][] };
}

function line(text: string, width: number): TextLinePlacement {
  return { text, start: 0, end: text.length, x: 4, y: 0, baselineY: 12, width, height: 14 };
}

afterEach(() => useAdvancesForTesting(undefined));

describe('LinearAdvances', () => {
  it('finds an engine that rounds each advance to a whole pixel, and not one that does not', () => {
    expect(roundsOn(fakeCanvas(true))).toBe(true);
    expect(roundsOn(fakeCanvas(false))).toBe(false);
  });

  it('does not take a measure that ignores the font size for a rounding one', () => {
    const stub = { font: '', measureText: (text: string) => ({ width: text.length * 7 }) as TextMetrics };
    expect(roundsOn(stub)).toBe(false);
  });

  it('is off where there is no canvas to ask, as in these specs', () => {
    expect(advancesRounded()).toBe(false);
  });

  it('scales the size of a font shorthand and nothing else', () => {
    expect(scaledFont('600 11px system-ui, sans-serif', 16)).toBe('600 176px system-ui, sans-serif');
    expect(scaledFont('italic 500 12.5px "Font 9px"', 2)).toBe('italic 500 25px "Font 9px"');
  });

  it('measures macOS at the font’s own widths on a rounding engine, not at its rounded ones', () => {
    const rounding = fakeCanvas(true);
    const measurer = new CanvasTextMeasurer(rounding);
    const request = { text: 'macOS', fontSize: 11, fontWeight: 600, fontFamily: 'system-ui, sans-serif' };
    // At 11px each letter is rounded on its own: the m from 9.9 to 10, the O from 8.4 to 8.
    const rounded = [0.9, 0.556, 0.535, 0.765, 0.64].reduce((sum, advance) => sum + Math.round(advance * 11), 0);
    expect(measurer.measureRunWidth('macOS', request)).toBe(rounded);

    useAdvancesForTesting(true, fakeCanvas(true));
    const linear = new CanvasTextMeasurer(rounding).measureRunWidth('macOS', request);
    const own = (0.9 + 0.556 + 0.535 + 0.765 + 0.64) * 11;
    expect(Math.abs(linear - own)).toBeLessThan(5 * (0.5 / SCALE));
  });

  it('draws each letter of macOS at the width of the letters before it, so a rounded m leaves no gap', () => {
    useAdvancesForTesting(true, fakeCanvas(true));
    const target = fakeCanvas(true);
    drawTextLines(target, [line('macOS', 37.2)], '600 11px system-ui, sans-serif', '#fff');
    const letters = target.draws.map(([text]) => text);
    expect(letters).toEqual(['m', 'a', 'c', 'O', 'S']);
    // The a starts where the m's own 9.9px end, from the line's x of 4: not at 10, nor at 11.
    const a = target.draws[1][1] - 4;
    expect(Math.abs(a - 0.9 * 11)).toBeLessThan(0.5 / SCALE);
    expect(target.draws.every(([, , y]) => y === 12)).toBe(true);
  });

  it('skips the blanks between words, which draw nothing', () => {
    useAdvancesForTesting(true, fakeCanvas(true));
    const target = fakeCanvas(true);
    drawTextLines(target, [line('Workbench board', 80)], '500 13px system-ui, sans-serif', '#fff');
    expect(target.draws.map(([text]) => text).join('')).toBe('Workbenchboard');
  });

  it('draws a line whole on an engine with the font’s own widths', () => {
    const target = fakeCanvas(false);
    drawTextLines(target, [line('macOS', 37.2)], '600 11px system-ui, sans-serif', '#fff');
    expect(target.draws).toEqual([['macOS', 4, 12]]);
  });

  it('draws right-to-left text whole on a rounding engine, so its letters keep their joins', () => {
    useAdvancesForTesting(true, fakeCanvas(true));
    const target = fakeCanvas(true);
    drawTextLines(target, [line('سلام', 30)], '400 13px system-ui, sans-serif', '#fff', 0, true);
    expect(target.draws.map(([text]) => text)).toEqual(['سلام']);
  });
});

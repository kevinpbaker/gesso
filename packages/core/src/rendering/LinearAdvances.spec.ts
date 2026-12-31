import { afterEach, describe, expect, it } from 'vitest';

import type { Canvas2DContext } from './canvas2d/Canvas2DContext';
import { CanvasTextMeasurer } from './canvas2d/CanvasTextMeasurer';
import {
  advancesRounded,
  fillTextLinear,
  linearWidth,
  roundsOn,
  scaledFont,
  SCALE,
  useAdvancesForTesting
} from './LinearAdvances';
import { createCanvasTextStyle, drawTextLines, type TextLinePlacement } from './TextRenderer';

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

/** One `fillText` as the canvas got it: the text, where its origin lands on the canvas, the font and the scale. */
type Draw = [text: string, x: number, y: number, font: string, scale: number];

type Fake = Canvas2DContext & {
  draws: Draw[];
  /** Where each glyph of every draw landed on the canvas, by the canvas's own advances. */
  glyphs: [string, number][];
  letterSpacing: string;
  wordSpacing: string;
};

/**
 * A canvas that measures as WebKitGTK on X11 does when `round`: each
 * glyph's advance rounded to a whole pixel at the font's size, before
 * any transform. Without it, the font's own widths, as Chrome gives.
 * It places the glyphs of a `fillText` by the same advances, and keeps
 * a transform and its text state through `save` and `restore`.
 */
function fakeCanvas(round: boolean): Fake {
  const draws: Draw[] = [];
  const glyphs: [string, number][] = [];
  let at = { scale: 1, x: 0, y: 0 };
  const saved: { at: typeof at; font: string; letterSpacing: string; wordSpacing: string }[] = [];
  const ctx = {
    font: '10px sans-serif',
    letterSpacing: '0px',
    wordSpacing: '0px',
    draws,
    glyphs,
    save() {
      saved.push({ at: { ...at }, font: this.font, letterSpacing: this.letterSpacing, wordSpacing: this.wordSpacing });
    },
    restore() {
      const state = saved.pop()!;
      at = state.at;
      this.font = state.font;
      this.letterSpacing = state.letterSpacing;
      this.wordSpacing = state.wordSpacing;
    },
    translate(x: number, y: number) {
      at = { scale: at.scale, x: at.x + at.scale * x, y: at.y + at.scale * y };
    },
    scale(x: number) {
      at = { ...at, scale: at.scale * x };
    },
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
      draws.push([text, at.x + at.scale * x, at.y + at.scale * y, this.font, at.scale]);
      const clusters = text.match(/\P{M}\p{M}*/gu) ?? [];
      clusters.forEach((cluster, i) => {
        const end = this.measureText(clusters.slice(0, i + 1).join('')).width;
        if (cluster.trim().length > 0) {
          glyphs.push([cluster, at.x + at.scale * (x + end - this.measureText(cluster).width)]);
        }
      });
    }
  };
  return ctx as unknown as Fake;
}

/** Kerning at 1px, by pair: negative draws the second letter back towards the first, as Inter's do. */
const KERN: Record<string, number> = { Yo: -0.07, 'Yo\u0301': -0.07, ' Y': -0.03, AV: -0.08 };

/**
 * A rounding canvas whose font kerns, and which adds letter and word
 * spacing as WebKit does: letter spacing after every cluster, word
 * spacing on every space but one that starts the text.
 */
function kernedCanvas(): Fake {
  const ctx = fakeCanvas(true);
  const mutable = ctx as unknown as { measureText(text: string): TextMetrics };
  mutable.measureText = text => {
    const size = Number(/(\d*\.?\d+)px/.exec(ctx.font)![1]);
    const { letterSpacing, wordSpacing } = ctx;
    const clusters = text.match(/\P{M}\p{M}*/gu) ?? [];
    let width = 0;
    clusters.forEach((cluster, i) => {
      width += Math.round((ADVANCE[cluster[0]!] ?? 0.6) * size) + parseFloat(letterSpacing);
      width += Math.round((KERN[(clusters[i - 1] ?? '') + cluster] ?? 0) * size);
      width += cluster === ' ' && i > 0 ? parseFloat(wordSpacing) : 0;
    });
    return { width } as TextMetrics;
  };
  return ctx;
}

/** Where each cluster of `text` landed, from the line's own left edge. */
function drawnKerned(text: string, spacing: { letterSpacing?: number; wordSpacing?: number } = {}): [string, number][] {
  useAdvancesForTesting(true, kernedCanvas());
  const target = kernedCanvas();
  const style = { ...createCanvasTextStyle(), font: '600 100px Inter', ...spacing };
  fillTextLinear(target, text, 4, 12, style);
  return target.glyphs.map(([cluster, x]) => [cluster, Math.round((x - 4) * 10) / 10]);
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

  it('draws macOS in one call, each letter where the letters before it end, so a rounded m leaves no gap', () => {
    useAdvancesForTesting(true, fakeCanvas(true));
    const target = fakeCanvas(true);
    drawTextLines(target, [line('macOS', 37.2)], '600 11px system-ui, sans-serif', '#fff');
    // One call for the run, in the font at sixteen times its size, drawn sixteen times smaller from the line's place.
    expect(target.draws).toEqual([['macOS', 4, 12, '600 176px system-ui, sans-serif', 1 / SCALE]]);
    expect(target.glyphs.map(([letter]) => letter)).toEqual(['m', 'a', 'c', 'O', 'S']);
    // The a starts where the m's own 9.9px end, from the line's x of 4: not at 10, nor at 11.
    const a = target.glyphs[1]![1] - 4;
    expect(Math.abs(a - 0.9 * 11)).toBeLessThan(0.5 / SCALE);
  });

  it('draws a line of prose in one call, not one a letter', () => {
    useAdvancesForTesting(true, fakeCanvas(true));
    const target = fakeCanvas(true);
    const prose = 'The road out of Halvard ran white between the marshes, and nobody who walked it looked back.';
    drawTextLines(target, [line(prose, 600), line(prose, 600)], '400 19px serif', '#000');
    expect(target.draws.map(([text]) => text)).toEqual([prose, prose]);
  });

  it('leaves the font, the spacing and the transform as they were', () => {
    useAdvancesForTesting(true, fakeCanvas(true));
    const target = fakeCanvas(true);
    target.font = '600 11px system-ui, sans-serif';
    target.letterSpacing = '2px';
    target.wordSpacing = '3px';
    const style = { ...createCanvasTextStyle(), font: target.font, letterSpacing: 2, wordSpacing: 3 };
    fillTextLinear(target, 'a b', 4, 12, style);
    expect([target.font, target.letterSpacing, target.wordSpacing]).toEqual([
      '600 11px system-ui, sans-serif',
      '2px',
      '3px'
    ]);
    target.fillText('after', 4, 12);
    expect(target.draws[1]).toEqual(['after', 4, 12, '600 11px system-ui, sans-serif', 1]);
  });

  it('draws the second letter of a kerned pair at its kern, not only the letters after it', () => {
    // Y is 60 wide and the pair 7 closer, so the o starts at 53 and, 59 wide, the u at 112.
    expect(drawnKerned('You')).toEqual([
      ['Y', 0],
      ['o', 53],
      ['u', 112]
    ]);
  });

  it('ends a kerned line where layout measured it to end', () => {
    const drawn = drawnKerned('AVYo');
    const style = { ...createCanvasTextStyle(), font: '600 100px Inter' };
    const [last, x] = drawn[drawn.length - 1]!;
    expect(x + linearWidth(last, style)).toBeCloseTo(linearWidth('AVYo', style), 1);
  });

  it('keeps letter and word spacing out of the kern, and the kern across a space', () => {
    // Each cluster is followed by 2, the space widened by 10, and the space kerns with the Y by 3.
    const drawn = drawnKerned('a You', { letterSpacing: 2, wordSpacing: 10 });
    expect(drawn.map(([cluster]) => cluster)).toEqual(['a', 'Y', 'o', 'u']);
    const places = [0, 55.6 + 2 + 28 + 2 + 10 - 3, 94.6 + 60 + 2 - 7, 149.6 + 59 + 2];
    drawn.forEach(([, x], i) => expect(Math.abs(x - places[i]!)).toBeLessThanOrEqual(0.1));
  });

  it('kerns a letter with a combining mark as one cluster', () => {
    expect(drawnKerned('Yo\u0301u')).toEqual([
      ['Y', 0],
      ['o\u0301', 53],
      ['u', 112]
    ]);
  });

  it('keeps the places of one text in two spacings apart', () => {
    useAdvancesForTesting(true, kernedCanvas());
    const target = kernedCanvas();
    const style = { ...createCanvasTextStyle(), font: '600 100px Inter' };
    fillTextLinear(target, 'Yo', 0, 0, style);
    fillTextLinear(target, 'Yo', 0, 0, { ...style, letterSpacing: 5 });
    fillTextLinear(target, 'Yo', 0, 0, style);
    expect(target.glyphs.filter(([text]) => text === 'o').map(([, x]) => x)).toEqual([53, 58, 53]);
  });

  it('sends nothing for a run of blanks, which draws nothing', () => {
    useAdvancesForTesting(true, fakeCanvas(true));
    const target = fakeCanvas(true);
    drawTextLines(target, [line('   ', 10), line('Workbench board', 80)], '500 13px system-ui, sans-serif', '#fff');
    expect(target.draws.map(([text]) => text)).toEqual(['Workbench board']);
  });

  it('draws a line whole on an engine with the font’s own widths', () => {
    const target = fakeCanvas(false);
    drawTextLines(target, [line('macOS', 37.2)], '600 11px system-ui, sans-serif', '#fff');
    expect(target.draws).toEqual([['macOS', 4, 12, '600 11px system-ui, sans-serif', 1]]);
  });

  it('draws right-to-left text whole on a rounding engine, so its letters keep their joins', () => {
    useAdvancesForTesting(true, fakeCanvas(true));
    const target = fakeCanvas(true);
    drawTextLines(target, [line('سلام', 30)], '400 13px system-ui, sans-serif', '#fff', 0, true);
    expect(target.draws.map(([text]) => text)).toEqual(['سلام']);
  });
});

import { describe, expect, it } from 'vitest';

import { createPaintState, type PaintTextSpan } from './PaintState';
import { fillTextRects, textRunDecorations, type TextLinePlacement, type TextRunRect } from './TextRenderer';
import { RecordingCanvasContext } from './RenderTestUtils';
import { rgb8 } from '../properties/UiColor';
import { spansDifferOnlyInPaint, textSpansEqual, type UiTextSpan } from '../properties/UiTextStyle';
import { UiProperties } from '../properties/UiProperty';
import { DirtyFlags } from '../graph/DirtyFlags';

const RED = rgb8(208, 0, 0);
const INK = rgb8(17, 17, 17);

/** One line of one run, 14px text with its baseline at 15. */
function line(width: number, x = 0): TextLinePlacement {
  return {
    text: 'x',
    start: 0,
    end: 1,
    x,
    y: 0,
    baselineY: 15,
    width,
    height: 20,
    runs: [{ span: 0, start: 0, end: 1, text: 'x', x, width, rtl: false }]
  };
}

function decorations(span: PaintTextSpan, width = 60, x = 0, paint: Partial<ReturnType<typeof createPaintState>> = {}) {
  const state = { ...createPaintState(), fontSize: 14, textColor: INK, spans: [span], ...paint };
  return textRunDecorations([line(width, x)], state);
}

/** The ink a rectangle covers: its four corners after its turn, as a band. */
function extent(rects: readonly TextRunRect[]): { left: number; right: number; top: number; bottom: number } {
  let left = Infinity;
  let right = -Infinity;
  let top = Infinity;
  let bottom = -Infinity;
  for (const rect of rects) {
    const cx = rect.x + rect.width / 2;
    const cy = rect.y + rect.height / 2;
    const turn = rect.rotation ?? 0;
    for (const [u, v] of [
      [-1, -1],
      [1, -1],
      [1, 1],
      [-1, 1]
    ]) {
      const dx = (u * rect.width) / 2;
      const dy = (v * rect.height) / 2;
      const px = cx + dx * Math.cos(turn) - dy * Math.sin(turn);
      const py = cy + dx * Math.sin(turn) + dy * Math.cos(turn);
      left = Math.min(left, px);
      right = Math.max(right, px);
      top = Math.min(top, py);
      bottom = Math.max(bottom, py);
    }
  }
  return { left, right, top, bottom };
}

describe('textDecorationStyle and textDecorationColor', () => {
  it('draws a solid underline as one rectangle, in the run’s colour by default', () => {
    const rects = decorations({ start: 0, end: 1, textDecoration: 'underline', color: RED });
    expect(rects).toEqual([{ x: 0, y: 16, width: 60, height: 1, color: RED }]);
  });

  it('takes the decoration colour before the text colour, the run’s before the node’s', () => {
    const blue = rgb8(0, 96, 208);
    const green = rgb8(0, 128, 0);
    expect(
      decorations({ start: 0, end: 1, textDecoration: 'underline', color: RED, textDecorationColor: blue })[0].color
    ).toBe(blue);
    expect(
      decorations({ start: 0, end: 1, textDecoration: 'underline', color: RED }, 60, 0, {
        textDecorationColor: green
      })[0].color
    ).toBe(green);
    expect(
      decorations({ start: 0, end: 1, textDecoration: 'underline', textDecorationColor: blue }, 60, 0, {
        textDecorationColor: green
      })[0].color
    ).toBe(blue);
  });

  it('draws a wavy underline as turned strokes that span the run and hang below the solid line’s place', () => {
    const rects = decorations({
      start: 0,
      end: 1,
      textDecoration: 'underline',
      textDecorationStyle: 'wavy',
      textDecorationColor: RED
    });
    expect(rects.length).toBeGreaterThan(10);
    expect(rects.every(rect => rect.rotation !== undefined && rect.color === RED)).toBe(true);
    const band = extent(rects);
    // From the run's start to its end; the end strokes' turned corners
    // reach under a pixel past them, as antialiased ink does anyway.
    expect(band.left).toBeGreaterThan(-1);
    expect(band.left).toBeLessThanOrEqual(0);
    expect(band.right).toBeGreaterThanOrEqual(60);
    expect(band.right).toBeLessThan(61);
    // No higher than the solid underline's top, about a fifth of the font tall.
    expect(band.top).toBeGreaterThanOrEqual(16 - 0.5);
    expect(band.bottom - band.top).toBeGreaterThan(2);
    expect(band.bottom - band.top).toBeLessThan(5);
    // Strokes rise and fall in turn.
    const turns = rects.map(rect => Math.sign(rect.rotation!));
    expect(turns.slice(0, 4)).toEqual([turns[0], -turns[0], turns[0], -turns[0]]);
  });

  it('continues one wave across two runs side by side', () => {
    const state = {
      ...createPaintState(),
      fontSize: 14,
      textColor: INK,
      spans: [
        { start: 0, end: 1, textDecoration: 'underline' as const, textDecorationStyle: 'wavy' as const },
        { start: 1, end: 2, textDecoration: 'underline' as const, textDecorationStyle: 'wavy' as const }
      ]
    };
    const whole = textRunDecorations([line(60)], { ...state, spans: [state.spans[0]] });
    const split: TextLinePlacement = {
      ...line(60),
      runs: [
        { span: 0, start: 0, end: 1, text: 'x', x: 0, width: 25, rtl: false },
        { span: 1, start: 1, end: 2, text: 'y', x: 25, width: 35, rtl: false }
      ]
    };
    const halves = textRunDecorations([split], state);
    // The same wave: the strokes meet at 25 where one stroke is cut in two.
    const [a, b] = [extent(halves), extent(whole)];
    for (const side of ['left', 'right', 'top', 'bottom'] as const) {
      expect(a[side]).toBeCloseTo(b[side], 6);
    }
    expect(halves.length).toBe(whole.length + 1);
  });

  it('draws whole dots a thickness apart, laid from the line’s origin', () => {
    const rects = decorations({ start: 0, end: 1, textDecoration: 'underline', textDecorationStyle: 'dotted' }, 9, 1);
    expect(rects.map(rect => rect.x)).toEqual([2, 4, 6, 8]);
    expect(rects.every(rect => rect.width === 1 && rect.height === 1 && rect.y === 16)).toBe(true);
  });

  it('rounds a dot that is two pixels or more across', () => {
    const rects = decorations(
      { start: 0, end: 1, textDecoration: 'underline', textDecorationStyle: 'dotted', fontSize: 28 },
      20
    );
    expect(rects[0]).toMatchObject({ width: 2, height: 2, radius: 1 });
  });

  it('draws dashes three thicknesses long with two between, cut at the run’s ends', () => {
    const rects = decorations(
      { start: 0, end: 1, textDecoration: 'line-through', textDecorationStyle: 'dashed' },
      12,
      1
    );
    expect(rects.map(rect => [rect.x, rect.width])).toEqual([
      [1, 2],
      [5, 3],
      [10, 3]
    ]);
  });

  it('styles the node’s own decoration as well as a run’s', () => {
    const state = {
      ...createPaintState(),
      fontSize: 14,
      textColor: INK,
      textDecoration: 'underline' as const,
      textDecorationStyle: 'wavy' as const,
      textDecorationColor: RED
    };
    const rects = textRunDecorations([{ ...line(40), runs: undefined }], state);
    expect(rects.length).toBeGreaterThan(5);
    expect(rects.every(rect => rect.color === RED && rect.rotation !== undefined)).toBe(true);
  });

  it('fills a turned stroke turned about its centre on a canvas, and a rounded one as a path', () => {
    const ctx = new RecordingCanvasContext();
    fillTextRects(ctx, [
      { x: 10, y: 20, width: 4, height: 1, color: RED, rotation: Math.PI / 4 },
      { x: 0, y: 0, width: 10, height: 6, color: RED, radius: 3 }
    ]);
    const names = ctx.calls.map(call => call.name);
    expect(names).toEqual(
      expect.arrayContaining(['save', 'translate', 'rotate', 'fillRect', 'restore', 'beginPath', 'arcTo', 'fill'])
    );
    expect(ctx.calls.find(call => call.name === 'translate')!.args).toEqual([12, 20.5]);
    expect(ctx.calls.find(call => call.name === 'fillRect')!.args).toEqual([-2, -0.5, 4, 1]);
  });

  it('is paint only: a run that changes its decoration’s style or colour is the same text, set the same way', () => {
    const before: UiTextSpan[] = [{ text: 'mispelled', textDecoration: 'underline' }];
    const after: UiTextSpan[] = [
      { text: 'mispelled', textDecoration: 'underline', textDecorationStyle: 'wavy', textDecorationColor: 'danger' }
    ];
    expect(textSpansEqual(before, after)).toBe(false);
    expect(spansDifferOnlyInPaint(before, after)).toBe(true);
    expect(UiProperties.textDecorationStyle.affects).toBe(DirtyFlags.Paint);
    expect(UiProperties.textDecorationColor.affects).toBe(DirtyFlags.Paint);
  });
});

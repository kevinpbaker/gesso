import { describe, expect, it } from 'vitest';

import { CharacterCountTextMeasurer } from '../layout/TextMeasurer';
import { textCases, type TextFixtures } from './conformance/textCases';
import expected from './conformance/textExpected.json';
import { createPaintState } from './PaintState';
import { RecordingCanvasContext } from './RenderTestUtils';
import { drawText } from './TextRenderer';

const fixtures = expected as TextFixtures;
const measurer = new CharacterCountTextMeasurer();
/** A 10px line of this measurer, 12px tall: its baseline 9 below its top (1 of half-leading, 8 of ascent). */
const BASELINE_BELOW_TOP = 9;

/**
 * Text placed at a fraction of a pixel, against where Chrome draws it
 * (`scripts/gen-baseline-fixtures.ts`, `textExpected.json`): its glyphs on
 * the device pixel row nearest the baseline layout gave the line. Each
 * case's line is placed so its baseline is the one Chrome's layout
 * gave, and drawn at the ratio's scale, as is and under a scroll of a
 * fraction of a pixel; the y the line is filled at must be that row.
 * Before, the line was filled at the baseline itself and its glyphs
 * blended across two rows: the phone search placeholder's at 89.6.
 */
describe('a line of text at a fraction of a pixel, against Chrome', () => {
  for (const [ratio, cases] of Object.entries(fixtures.ratios)) {
    const scale = Number(ratio);
    for (const textCase of textCases) {
      const chrome = cases[textCase.name]!;
      it(`${textCase.name} (top ${textCase.top}) at ratio ${ratio}: on row ${chrome.row}`, () => {
        for (const scrolled of [0, 0.3, -0.45]) {
          const ctx = new RecordingCanvasContext({ transform: true });
          ctx.scale(scale, scale);
          ctx.translate(0, scrolled);
          const top = chrome.baseline - BASELINE_BELOW_TOP - scrolled;
          drawText(
            ctx,
            { x: 4, y: top, width: 100, height: 12 },
            { ...createPaintState(), text: 'H', fontSize: 10 },
            measurer
          );
          const filled = ctx.calls.find(call => call.name === 'fillText');
          expect(filled, 'a line filled').toBeDefined();
          const y = filled!.args[2] as number;
          expect((y + scrolled) * scale, `under a scroll of ${scrolled}`).toBeCloseTo(chrome.row, 6);
        }
      });
    }
  }

  it('leaves a turned line where layout put it: no device row to snap it to', () => {
    const ctx = new RecordingCanvasContext({ transform: true });
    ctx.rotate(0.3);
    drawText(
      ctx,
      { x: 4, y: 10.4, width: 100, height: 12 },
      { ...createPaintState(), text: 'H', fontSize: 10 },
      measurer
    );
    expect(ctx.calls.find(call => call.name === 'fillText')!.args[2]).toBeCloseTo(10.4 + BASELINE_BELOW_TOP, 9);
  });
});

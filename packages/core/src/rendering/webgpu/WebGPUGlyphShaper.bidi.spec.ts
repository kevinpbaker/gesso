import { describe, expect, it } from 'vitest';

import { caretRectFor } from '../../editing/TextGeometry';
import { layoutParagraph } from '../../layout/ParagraphLayout';
import type { TextMeasureRequest } from '../../layout/TextMeasurer';
import { textCases } from '../../layout/textConformance/cases';
import type { ExpectedTextFixtures } from '../../layout/textConformance/expectedFixtures';
import expectedJson from '../../layout/textConformance/expected.json?raw';
import { RecordedTextMeasurer } from '../../layout/textConformance/RecordedTextMeasurer';
import { requestFor } from '../../layout/textConformance/toHtml';
import { placeLines } from '../TextRenderer';
import { GlyphShaper } from './WebGPUGlyphShaper';

/**
 * Bidirectional placement against Chrome.
 *
 * For every right-to-left text fixture, and the Arabic one in a
 * left-to-right paragraph, Chrome recorded where each grapheme cluster
 * sits on its line. Each line is placed as both renderers place it
 * (`placeLines`, cut into bidi pieces in visual order), and three
 * things have to land where Chrome put them:
 *
 * - every word, as the pieces place it: what Canvas2D draws;
 * - every word cell the WebGPU shaper makes of a right-to-left piece:
 *   what WebGPU draws;
 * - the caret after every word: at the trailing edge of the word's last
 *   cluster, which is the right edge in a left-to-right piece and the
 *   left edge in a right-to-left one.
 *
 * Widths are the recorded ones. A piece or a prefix the recording does
 * not hold is measured as the sum of its words and blanks, which is
 * exact here: kerning does not cross a blank.
 */
const fixtures = JSON.parse(expectedJson) as ExpectedTextFixtures;

/** Kerning does not cross a blank and Chrome snaps to 1/64 px, so a word's start agrees closely. */
const TOLERANCE = 0.5;

function tokens(text: string): string[] {
  return text.match(/[ \t　]+|[^ \t　]+/g) ?? [];
}

describe('bidi pieces and glyph cells against Chrome', () => {
  const cases = textCases.filter(textCase => fixtures.cases[textCase.name]?.chrome.lines.some(line => line.clusters));
  it('has right-to-left fixtures with recorded clusters', () => {
    expect(cases.length).toBeGreaterThan(5);
  });

  for (const textCase of cases) {
    const expected = fixtures.cases[textCase.name];
    it(textCase.name, () => {
      const rtl = textCase.direction === 'rtl';
      const widths = expected.recording.widths;
      const sum = (run: string): number => {
        let width = 0;
        for (const token of tokens(run)) {
          const recorded = widths[token];
          if (recorded === undefined) {
            throw new Error(`${textCase.name}: no recorded width for ${JSON.stringify(token)}`);
          }
          width += recorded;
        }
        return width;
      };
      const request: TextMeasureRequest = requestFor(textCase);
      const paragraph = layoutParagraph(request, new RecordedTextMeasurer(expected.recording, textCase.name, request));
      const width = textCase.box === 'fixed' && textCase.maxWidth !== undefined ? textCase.maxWidth : paragraph.width;
      const lines = placeLines(
        { x: 0, y: 0, width, height: paragraph.height },
        { textAlign: textCase.align ?? 'start', verticalAlign: 'top', rtl },
        paragraph,
        { request, measurer: { measureRunWidth: sum } }
      );
      const shaper = new GlyphShaper();
      const mismatches: string[] = [];
      let checked = 0;
      const check = (what: string, gesso: number, chrome: number): void => {
        checked++;
        if (Math.abs(gesso - chrome) > TOLERANCE) {
          mismatches.push(`  ${what}: gesso ${gesso.toFixed(2)} vs chrome ${chrome.toFixed(2)}`);
        }
      };

      lines.forEach((line, index) => {
        const chromeLine = expected.chrome.lines[index];
        if (chromeLine?.clusters === undefined) {
          return;
        }
        const clustersIn = (start: number, end: number) =>
          chromeLine.clusters!.filter(cluster => cluster.start >= start && cluster.start < end);
        const pieces =
          line.runs === undefined || line.runs.length === 0
            ? [{ start: line.start, end: line.end, text: line.text, x: line.x, width: line.width, rtl }]
            : line.runs;
        for (const piece of pieces) {
          if (piece.end <= piece.start) {
            continue;
          }
          // Words as the piece places them.
          let pen = 0;
          let at = piece.start;
          for (const token of tokens(piece.text)) {
            const advance = sum(token);
            const x = piece.rtl ? piece.x + piece.width - pen - advance : piece.x + pen;
            if (token.trim().length > 0) {
              const chrome = clustersIn(at, at + token.length);
              if (chrome.length === 0) {
                mismatches.push(`  ${JSON.stringify(token)}: Chrome recorded no cluster for it`);
              } else {
                check(`word ${JSON.stringify(token)}`, x, Math.min(...chrome.map(c => c.x)));
                // The caret after the word, at its last cluster's trailing edge.
                const lastCluster = chrome.reduce((a, b) => (b.start > a.start ? b : a));
                const caret = caretRectFor(lines, textCase.text, at + token.length, run => sum(run), rtl).x;
                check(
                  `caret after ${JSON.stringify(token)}`,
                  caret,
                  piece.rtl ? lastCluster.x : lastCluster.x + lastCluster.width
                );
              }
            }
            pen += advance;
            at += token.length;
          }
          // The WebGPU shaper's word cells for a right-to-left piece.
          if (piece.rtl) {
            let offset = piece.start;
            const starts = new Map<string, number[]>();
            for (const token of tokens(piece.text)) {
              starts.set(token, [...(starts.get(token) ?? []), offset]);
              offset += token.length;
            }
            for (const cluster of shaper.shape(piece.text, 'font', piece.width, sum, true)) {
              if (cluster.blank) {
                continue;
              }
              const start = starts.get(cluster.text)!.pop()!;
              const chrome = clustersIn(start, start + cluster.text.length);
              check(`cell ${JSON.stringify(cluster.text)}`, piece.x + cluster.x, Math.min(...chrome.map(c => c.x)));
            }
          }
        }
      });
      if (mismatches.length > 0) {
        throw new Error(`${textCase.name}: off Chrome's positions\n${mismatches.join('\n')}`);
      }
      expect(checked).toBeGreaterThan(0);
    });
  }
});

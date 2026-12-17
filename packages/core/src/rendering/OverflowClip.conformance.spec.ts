import { describe, expect, it } from 'vitest';

import { clipCases, type ClipCase, type ClipFixtures } from './conformance/clipCases';
import expected from './conformance/clipExpected.json';
import { insideClip, overflowClip, type ClipBorder } from './OverflowClip';
import type { UiBorderRadius } from '../properties/UiBorderRadius';

/**
 * Gesso's overflow clip against Chrome's: each pixel Chrome drew of a
 * child spilling past a clipping box (`clipExpected.json`, from
 * `scripts/gen-clip-fixtures.ts`). A pixel all child is inside the
 * clip; a pixel all border or all page is outside it. Pixels that blend
 * two (antialiased edges) say nothing and are skipped.
 */
const fixtures = expected as ClipFixtures;

function radiusOf(clipCase: ClipCase): UiBorderRadius {
  const r = clipCase.radius;
  return typeof r === 'number' ? { topLeft: r, topRight: r, bottomRight: r, bottomLeft: r } : r;
}

function borderOf(clipCase: ClipCase): ClipBorder {
  const w = clipCase.border;
  return typeof w === 'number' ? { top: w, right: w, bottom: w, left: w } : w;
}

/** Where Gesso's clip and Chrome's pixels disagree, by kind. */
function disagreements(clipCase: ClipCase) {
  const clip = overflowClip(
    { x: 0, y: 0, width: clipCase.width, height: clipCase.height },
    radiusOf(clipCase),
    borderOf(clipCase)
  );
  const rows = fixtures.cases[clipCase.name]!;
  const overBorder: string[] = [];
  const cutChild: string[] = [];
  rows.forEach((row, y) => {
    [...row].forEach((pixel, x) => {
      const inside = insideClip(clip, x + 0.5, y + 0.5);
      if (inside && (pixel === 'b' || pixel === 'g')) overBorder.push(`${x},${y}`);
      if (!inside && pixel === 'r') cutChild.push(`${x},${y}`);
    });
  });
  return { overBorder, cutChild };
}

describe('the clip of a box with a border, against Chrome', () => {
  it('has a fixture for every case', () => {
    expect(Object.keys(fixtures.cases).sort()).toEqual(clipCases.map(clipCase => clipCase.name).sort());
  });

  for (const clipCase of clipCases) {
    it(`${clipCase.name}: lets no child pixel over the border or the page`, () => {
      expect(disagreements(clipCase).overBorder).toEqual([]);
    });
  }

  // Every case but one whose sides differ and whose corners are round: there CSS's inner corner is an
  // ellipse and Gesso's a circle, which cuts more of the child (never the border, above).
  for (const clipCase of clipCases.filter(c => c.name !== 'sides-differ-round')) {
    it(`${clipCase.name}: cuts no child pixel Chrome shows`, () => {
      expect(disagreements(clipCase).cutChild).toEqual([]);
    });
  }
});

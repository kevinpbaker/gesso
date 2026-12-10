import { describe, expect, it } from 'vitest';

import { borderDashes, parseBorderStyle } from './UiBorderStyle';

const square = { topLeft: 0, topRight: 0, bottomRight: 0, bottomLeft: 0 };

describe('a dashed border', () => {
  it('goes round in a whole number of dashes and gaps, each about three border widths', () => {
    // HighGuide's upload area: 1 px dashed, corners 10.
    const corners = { topLeft: 10, topRight: 10, bottomRight: 10, bottomLeft: 10 };
    const dashes = borderDashes(300, 120, corners, 1)!;
    const round = 2 * (299 + 119) + 4 * 9.5 * (Math.PI / 2 - 2);
    expect(dashes.perimeter).toBeCloseTo(round, 9);
    expect(dashes.dash).toBe(dashes.gap);
    expect(dashes.dash).toBeCloseTo(3, 0);
    expect((dashes.perimeter / (dashes.dash + dashes.gap)) % 1).toBeCloseTo(0, 9);
  });

  it('is scaled with the border width, and has nothing to dash in a box no wider than its border', () => {
    expect(borderDashes(200, 200, square, 4)!.dash).toBeCloseTo(12, 0);
    expect(borderDashes(4, 40, square, 4)).toBeNull();
    expect(borderDashes(40, 40, square, 0)).toBeNull();
  });

  it('is asked for by name, and anything else is solid', () => {
    expect(parseBorderStyle('dashed')).toBe('dashed');
    expect(parseBorderStyle('dotted')).toBe('solid');
    expect(parseBorderStyle(undefined)).toBe('solid');
  });
});

import { describe, expect, it } from 'vitest';

import { borderDashes, edgeDashes, parseBorderStyle } from './UiBorderStyle';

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

/**
 * One edge dashed or dotted, as Chrome 159 draws `border-bottom` on a
 * box with no other border: measured from its screenshots, a pixel row
 * through the middle of each line.
 */
describe('a dashed or dotted edge', () => {
  const starts = (length: number, thickness: number, style: 'dashed' | 'dotted') =>
    edgeDashes(length, thickness, style).pieces.map(piece => Math.floor(piece.start));
  const lengths = (length: number, thickness: number, style: 'dashed' | 'dotted') =>
    edgeDashes(length, thickness, style).pieces.map(piece => piece.length);

  it('starts and ends on a dash, its gaps fitted to the edge', () => {
    // 1 px dashed along 200: 40 dashes of 3, every 5.
    const thin = edgeDashes(200, 1, 'dashed').pieces;
    expect(thin).toHaveLength(40);
    expect(thin[0]!.start).toBe(0);
    expect(thin[39]!.start + thin[39]!.length).toBeCloseTo(200, 9);
    expect(starts(200, 1, 'dashed').slice(0, 4)).toEqual([0, 5, 10, 15]);
    expect(new Set(lengths(200, 1, 'dashed'))).toEqual(new Set([3]));
    // 2 px along 200: 20 of 6. 2 px along 31: 4 of 6 at 0, 8, 16, 25.
    expect(edgeDashes(200, 2, 'dashed').pieces).toHaveLength(20);
    expect(starts(31, 2, 'dashed')).toEqual([0, 8, 16, 25]);
  });

  it('has dashes of two widths and gaps of one from 3 px, and three and two below', () => {
    // 4 px along 200: 17 of 8 every 12. 3 px along 97: 11 of 6.
    expect(starts(200, 4, 'dashed').slice(0, 4)).toEqual([0, 12, 24, 36]);
    expect(new Set(lengths(200, 4, 'dashed'))).toEqual(new Set([8]));
    expect(edgeDashes(97, 3, 'dashed').pieces).toHaveLength(11);
    expect(edgeDashes(97, 1, 'dashed').pieces).toHaveLength(20);
  });

  it('dots square and on whole pixels up to 3 px, and round above', () => {
    // 1 px along 200: 101 dots, the first two touching.
    expect(starts(200, 1, 'dotted').slice(0, 4)).toEqual([0, 1, 3, 5]);
    expect(edgeDashes(200, 1, 'dotted').pieces).toHaveLength(101);
    expect(edgeDashes(200, 1, 'dotted').round).toBe(false);
    expect(starts(200, 2, 'dotted').slice(0, 4)).toEqual([0, 3, 7, 11]);
    expect(starts(97, 3, 'dotted').slice(0, 4)).toEqual([0, 5, 11, 17]);
    expect(edgeDashes(97, 3, 'dotted').pieces).toHaveLength(17);
    // Whole pixels: the start is the pixel, not a fraction of one.
    expect(edgeDashes(97, 3, 'dotted').pieces.every(piece => Number.isInteger(piece.start))).toBe(true);
    const round = edgeDashes(200, 4, 'dotted');
    expect(round.round).toBe(true);
    expect(round.pieces).toHaveLength(26);
  });

  it('is one dash the length of an edge too short for two', () => {
    expect(edgeDashes(5, 2, 'dashed').pieces).toEqual([{ start: 0, length: 5 }]);
    expect(edgeDashes(0, 2, 'dashed').pieces).toEqual([]);
  });
});

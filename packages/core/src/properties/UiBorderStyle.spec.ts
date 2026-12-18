import { describe, expect, it } from 'vitest';

import { borderDashes, edgeDashes, measuredQuarterArc, parseBorderStyle, squareBorderDashes } from './UiBorderStyle';

/**
 * A dashed border round a box with a rounded corner, as Chrome 159
 * draws `border: 1px dashed` with a `border-radius`: checked against its
 * screenshots at device scales 1 and 2, a canvas stroked with these
 * dashes along this path matched the border to its anti-aliasing.
 */
describe('a dashed border', () => {
  const round = (r: number) => ({
    topLeft: r,
    topRight: r,
    bottomRight: r,
    bottomLeft: r
  });

  it('is dashed three and two, its gap fitted so a whole number goes round', () => {
    // At a device scale of 2 a 1 px border is 2 device pixels: the path is its middle line.
    const dashes = borderDashes(200, 80, round(10), 1, 2)!;
    expect(dashes.dash).toBe(3);
    expect(dashes.inset).toBe(0.5);
    // 1078 device pixels round, so 108 dashes and gaps: 1078 / 108 - 6 = 3.98, half of it a unit.
    expect(dashes.gap).toBeCloseTo((1078 / 108 - 6) / 2, 9);
  });

  it('runs a border one device pixel wide along its outer edge, as Chrome rounds half of it down', () => {
    const dashes = borderDashes(200, 80, round(10), 1, 1)!;
    expect(dashes.inset).toBe(0);
    // The outer edge, its corners measured in chords: 542.43 round, 542 kept, 108 dashes and gaps.
    expect(dashes.perimeter).toBeCloseTo(2 * (200 + 80) - 80 + 4 * measuredQuarterArc(10), 9);
    expect(dashes.gap).toBeCloseTo(542 / 108 - 3, 9);
  });

  it('measures each corner as Skia does, a little short of the arc', () => {
    expect(measuredQuarterArc(10)).toBeCloseTo(15.6067, 4);
    expect(measuredQuarterArc(10)).toBeLessThan(5 * Math.PI);
    expect(measuredQuarterArc(0)).toBe(0);
    expect(borderDashes(200, 80, round(10), 1, 1)!.arcRatio).toBeCloseTo(measuredQuarterArc(10) / (5 * Math.PI), 9);
  });

  it('is dashed two and one from 3 device pixels, worked in device pixels', () => {
    // 3 px at a scale of 1: dashes of 6 and gaps of 3.
    const thick = borderDashes(120, 90, round(20), 3, 1)!;
    expect(thick.dash).toBe(6);
    expect(thick.inset).toBe(1);
    // 2 px at a scale of 2 is 4 device pixels: dashes of 8 device pixels, 4 units.
    expect(borderDashes(150, 60, round(4), 2, 2)!.dash).toBe(4);
    // 2 px at a scale of 1 is 2 device pixels: dashes of 6.
    expect(borderDashes(150, 60, round(4), 2, 1)!.dash).toBe(6);
  });

  it('has two dashes on a path too short for more, and none on one too short for two', () => {
    // 7 device pixels round: short of two dashes of 3 and two gaps of 2, so those are shrunk to fill it.
    const small = borderDashes(3, 2, round(1), 1, 1)!;
    expect(small.dash).toBeCloseTo(3 * 0.7, 9);
    expect(small.gap).toBeCloseTo(2 * 0.7, 9);
    // 6 round: no room for two dashes, drawn solid.
    expect(borderDashes(2.5, 2, round(1), 1, 1)).toBeNull();
    expect(borderDashes(4, 40, round(2), 4)).toBeNull();
    expect(borderDashes(40, 40, round(2), 0)).toBeNull();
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

/**
 * A dashed border round a box with square corners, as Chrome 159 draws
 * it: each side dashed on its own, as one edge is.
 */
describe('a dashed border on a square box', () => {
  it('dashes each side its whole length, and leaves the corners to the top and bottom', () => {
    const pieces = squareBorderDashes(200, 80, 1, 1);
    const top = pieces.filter(piece => piece.y === 0 && piece.height === 1);
    expect(top).toHaveLength(40);
    expect(top[0]).toEqual({ x: 0, y: 0, width: 3, height: 1 });
    expect(top[39]!.x + top[39]!.width).toBeCloseTo(200, 9);
    const left = pieces.filter(piece => piece.x === 0 && piece.width === 1);
    // The left side's first dash starts at its top corner, which the top side has drawn.
    expect(left[0]!.y).toBe(1);
    expect(Math.max(...left.map(piece => piece.y + piece.height))).toBeLessThanOrEqual(79);
  });

  it('has nothing to dash with no border', () => {
    expect(squareBorderDashes(200, 80, 0)).toEqual([]);
  });
});

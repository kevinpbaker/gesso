import { describe, expect, it } from 'vitest';

import { HoverMatrix, pickHoverBox } from './SurfaceHover';

describe('HoverMatrix', () => {
  it('maps a rectangle to its bounds under translate, scale and rotate', () => {
    const matrix = new HoverMatrix();
    const out: number[] = [];
    matrix.translate(10, 20);
    matrix.scale(2, 3);
    matrix.mapRect(1, 1, 4, 2, out, 0);
    expect(out).toEqual([12, 23, 20, 29]);
    matrix.save();
    matrix.rotate(Math.PI / 2);
    matrix.mapRect(0, 0, 1, 1, out, 4);
    expect(out.slice(4).map(value => Math.round(value))).toEqual([8, 20, 10, 23]);
    matrix.restore();
    matrix.mapRect(0, 0, 1, 1, out, 0);
    expect(out.slice(0, 4)).toEqual([10, 20, 12, 23]);
  });
});

describe('pickHoverBox', () => {
  const unclipped = [-Infinity, -Infinity, Infinity, Infinity];
  const boxes = new Float64Array([
    0,
    0,
    100,
    100,
    ...unclipped,
    10,
    10,
    50,
    50,
    ...unclipped,
    40,
    40,
    90,
    90,
    0,
    0,
    60,
    60
  ]);

  it('finds the last box under the point, which is the one on top', () => {
    expect(pickHoverBox(boxes, 20, 20)).toBe(1);
    expect(pickHoverBox(boxes, 45, 45)).toBe(2);
    expect(pickHoverBox(boxes, 95, 5)).toBe(0);
  });

  it('passes over where a box is clipped away, and finds none outside them all', () => {
    expect(pickHoverBox(boxes, 70, 70)).toBe(0);
    expect(pickHoverBox(boxes, 100, 100)).toBe(-1);
  });
});

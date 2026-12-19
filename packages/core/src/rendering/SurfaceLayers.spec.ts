import { describe, expect, it } from 'vitest';

import { clipsThatCut, mergeSurfaceOrder, type SurfaceClip } from './SurfaceLayers';

describe('mergeSurfaceOrder', () => {
  it('takes a whole walk as it is', () => {
    expect(mergeSurfaceOrder([], ['board', 'flows'])).toEqual(['board', 'flows']);
    expect(mergeSurfaceOrder(['flows', 'board'], ['board', 'flows'])).toEqual(['board', 'flows']);
  });

  it('reorders only what a part walk opened, among the places they held', () => {
    expect(mergeSurfaceOrder(['a', 'b', 'c', 'd'], ['d', 'b'])).toEqual(['a', 'd', 'c', 'b']);
  });

  it('puts a new surface under the next one the walk opened after it', () => {
    // A list in a card painted before the page: under the page's list, though it came later.
    expect(mergeSurfaceOrder(['board', 'flows'], ['board', 'side', 'flows'])).toEqual(['board', 'side', 'flows']);
    expect(mergeSurfaceOrder(['board', 'flows'], ['side', 'flows'])).toEqual(['board', 'side', 'flows']);
  });

  it('puts a new surface on top when nothing it walked follows it', () => {
    expect(mergeSurfaceOrder(['board', 'flows'], ['menu'])).toEqual(['board', 'flows', 'menu']);
    expect(mergeSurfaceOrder(['board'], ['x', 'y'])).toEqual(['board', 'x', 'y']);
  });
});

describe('clipsThatCut', () => {
  const box = { x: 10, y: 10, width: 100, height: 100 };
  const clip = (x: number, y: number, width: number, height: number, r = 0): SurfaceClip => ({
    x,
    y,
    width,
    height,
    radius: [r, r, r, r]
  });

  it('leaves out a square clip that holds the box, flush or wider', () => {
    expect(clipsThatCut(box, [clip(10, 10, 100, 100), clip(0, 0, 500, 500)])).toEqual([]);
  });

  it('keeps one that cuts the box, and a round one whose corner reaches it', () => {
    const cuts = clip(0, 50, 500, 500);
    const corner = clip(10, 10, 100, 100, 8);
    expect(clipsThatCut(box, [cuts, corner, clip(0, 0, 500, 500, 8)])).toEqual([cuts, corner]);
  });
});

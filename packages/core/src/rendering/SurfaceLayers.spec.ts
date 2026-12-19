import { describe, expect, it } from 'vitest';

import { clipsThatCut, type SurfaceClip } from './SurfaceLayers';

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

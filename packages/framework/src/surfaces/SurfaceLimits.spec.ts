import { describe, expect, it } from 'vitest';

import { canPan, limitCamera, panOnAxis, scrollThumbs } from './SurfaceLimits';
import type { SurfaceOptions } from './SurfaceProtocol';

const board: SurfaceOptions = { gestures: 'camera', minScale: 0.1, maxScale: 8, dots: null };
/** A list 2000 tall in a box 600 tall: it scrolls down 1400 at most. */
const list: SurfaceOptions = { ...board, minScale: 1, maxScale: 1, axis: 'y', bounds: { width: 800, height: 2000 } };
const box = { width: 800, height: 600 };

describe('limitCamera', () => {
  it('leaves a board without bounds where it is, its scale aside', () => {
    const camera = { x: 5000, y: -9000, scale: 1 };
    expect(limitCamera(camera, box, board)).toBe(camera);
    expect(limitCamera({ ...camera, scale: 20 }, box, board)).toEqual({ ...camera, scale: 8 });
  });

  it('keeps a bounded content between its top and its end', () => {
    expect(limitCamera({ x: 0, y: 40, scale: 1 }, box, list)).toEqual({ x: 0, y: 0, scale: 1 });
    expect(limitCamera({ x: 0, y: -1500, scale: 1 }, box, list)).toEqual({ x: 0, y: -1400, scale: 1 });
    const inside = { x: 0, y: -700, scale: 1 };
    expect(limitCamera(inside, box, list)).toBe(inside);
  });

  it('keeps a content smaller than its box at the top left', () => {
    expect(limitCamera({ x: -30, y: -30, scale: 1 }, box, { ...list, bounds: { width: 300, height: 200 } })).toEqual({
      x: 0,
      y: 0,
      scale: 1
    });
  });

  it('measures the bounds at the scale', () => {
    const zoomed = { ...list, maxScale: 2 };
    expect(limitCamera({ x: 0, y: -5000, scale: 2 }, box, zoomed).y).toBe(600 - 4000);
  });

  it('leaves the camera be before the page knows the box', () => {
    const camera = { x: 0, y: 900, scale: 1 };
    expect(limitCamera(camera, null, list)).toBe(camera);
  });
});

describe('panOnAxis', () => {
  it('takes out what the axis does not allow', () => {
    expect(panOnAxis(list, 12, -40)).toEqual({ dx: 0, dy: -40 });
    expect(panOnAxis({ ...list, axis: 'x' }, 12, -40)).toEqual({ dx: 12, dy: 0 });
    expect(panOnAxis(board, 12, -40)).toEqual({ dx: 12, dy: -40 });
  });
});

describe('canPan', () => {
  it('pans a list down from its top but not up', () => {
    const top = { x: 0, y: 0, scale: 1 };
    expect(canPan(top, box, list, 0, -40)).toBe(true);
    expect(canPan(top, box, list, 0, 40)).toBe(false);
  });

  it('pans a list up from its end but not down', () => {
    const end = { x: 0, y: -1400, scale: 1 };
    expect(canPan(end, box, list, 0, 40)).toBe(true);
    expect(canPan(end, box, list, 0, -40)).toBe(false);
  });

  it('counts a camera less than half a pixel from the end as at it', () => {
    expect(canPan({ x: 0, y: -1399.7, scale: 1 }, box, list, 0, -40)).toBe(false);
  });

  it('does not pan a list sideways', () => {
    expect(canPan({ x: 0, y: -700, scale: 1 }, box, list, -40, 0)).toBe(false);
  });

  it('always pans a board', () => {
    expect(canPan({ x: 1e6, y: -1e6, scale: 1 }, box, board, 0, -40)).toBe(true);
  });
});

describe('scrollThumbs', () => {
  it('puts the thumb down the right edge, as long as the view is of the content', () => {
    // A track of 596 (2 kept at each end); the view is 600 of 2000, so the thumb is 596 * 0.3 long.
    expect(scrollThumbs({ x: 0, y: 0, scale: 1 }, box, list)).toEqual([{ x: 792, y: 2, width: 6, height: 178.8 }]);
  });

  it('moves the thumb along the track as the content scrolls, to its end at the end', () => {
    const [end] = scrollThumbs({ x: 0, y: -1400, scale: 1 }, box, list);
    expect(end!.y + end!.height).toBeCloseTo(598, 9);
    const [half] = scrollThumbs({ x: 0, y: -700, scale: 1 }, box, list);
    expect(half!.y).toBeCloseTo(2 + (596 - 178.8) / 2, 9);
  });

  it('keeps a thumb for a long content no shorter than 24', () => {
    const [thumb] = scrollThumbs({ x: 0, y: 0, scale: 1 }, box, { ...list, bounds: { width: 800, height: 100000 } });
    expect(thumb!.height).toBe(24);
  });

  it('draws none for a content that fits, or a board', () => {
    expect(scrollThumbs({ x: 0, y: 0, scale: 1 }, box, { ...list, bounds: { width: 800, height: 600 } })).toEqual([]);
    expect(scrollThumbs({ x: 0, y: 0, scale: 1 }, box, board)).toEqual([]);
  });
});

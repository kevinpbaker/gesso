import { describe, expect, it } from 'vitest';
import { composeLift, type SurfaceLiftUpdate } from 'gesso-core';

import { atRest, carried, deviceClip, exactClip, liftMatrix, wholePixelSpot } from './LiftCanvas';

type Matrix = [number, number, number, number, number, number];

/** `m · n`, canvas matrices. */
function times(m: Matrix, n: Matrix): Matrix {
  return [
    m[0] * n[0] + m[2] * n[1],
    m[1] * n[0] + m[3] * n[1],
    m[0] * n[2] + m[2] * n[3],
    m[1] * n[2] + m[3] * n[3],
    m[0] * n[4] + m[2] * n[5] + m[4],
    m[1] * n[4] + m[3] * n[5] + m[5]
  ];
}
const move = (x: number, y: number): Matrix => [1, 0, 0, 1, x, y];
const scale = (x: number, y: number): Matrix => [x, 0, 0, y, 0, 0];
const turn = (r: number): Matrix => [Math.cos(r), Math.sin(r), -Math.sin(r), Math.cos(r), 0, 0];

const update = (motion: SurfaceLiftUpdate['motion']): SurfaceLiftUpdate => ({
  id: 'menu',
  base: { a: 2, d: 2, e: 30, f: 40 },
  opacity: 0.5,
  box: { x: 100, y: 60, width: 200, height: 120 },
  extent: { x: 90, y: 50, width: 220, height: 140 },
  motion
});

describe('a lift on the page', () => {
  it('is placed as the canvas places a node it moves, turns and scales about its pivot', () => {
    const lift = update({ pivotX: 100, pivotY: 60, layers: [] });
    const pose = { opacity: 1, x: 4, y: -6, scaleX: 0.96, scaleY: 0.9, rotate: 0.3, moving: false };
    // `applyTransformTo`, under the base: translate, to the pivot, turn, scale, back.
    const expected = [
      move(30, 40),
      scale(2, 2),
      move(4, -6),
      move(200, 120),
      turn(0.3),
      scale(0.96, 0.9),
      move(-200, -120)
    ].reduce(times);
    liftMatrix(lift, pose).forEach((value, index) => expect(value).toBeCloseTo(expected[index]!, 9));
  });

  it('composes its layers as the worker does, and plays their tracks on the wall clock', () => {
    const track = {
      kind: 'tween',
      startedAt: 1000,
      delay: 0,
      from: 0,
      to: 1,
      duration: 100,
      easing: 'linear',
      repeat: false
    } as const;
    const pose = composeLift(
      {
        pivotX: 0,
        pivotY: 0,
        layers: [
          { opacity: track, x: 10, y: 0, scaleX: 0.5, scaleY: 1, rotate: 0 },
          { opacity: 0.5, x: 5, y: 2, scaleX: 2, scaleY: 1, rotate: 0.1 }
        ]
      },
      1050
    );
    expect(pose).toEqual({ opacity: 0.25, x: 15, y: 2, scaleX: 1, scaleY: 1, rotate: 0.1, moving: true });
    expect(
      composeLift(
        { pivotX: 0, pivotY: 0, layers: [{ opacity: track, x: 0, y: 0, scaleX: 1, scaleY: 1, rotate: 0 }] },
        1200
      ).moving
    ).toBe(false);
  });

  it('carries what lies inside it as it moves and scales, from where both rest', () => {
    const outer = update({ pivotX: 100, pivotY: 60, layers: [] });
    const still = { opacity: 1, x: 0, y: 0, scaleX: 1, scaleY: 1, rotate: 0, moving: false };
    // At rest it moves nothing.
    expect(carried(outer, still)).toEqual([1, 0, 0, 1, 0, 0]);
    // Moved 10 of its parent's layout pixels: 20 CSS pixels at its base's scale of 2.
    expect(carried(outer, { ...still, x: 10 })).toEqual([1, 0, 0, 1, 20, 0]);
    // Halved about its pivot: the pivot's place on the page stays, the rest closes in on it.
    const [a, b, c, d, e, f] = carried(outer, { ...still, scaleX: 0.5, scaleY: 0.5 });
    const pivot = { x: 2 * (100 + 100) + 30, y: 2 * (60 + 60) + 40 };
    expect(a * pivot.x + c * pivot.y + e).toBeCloseTo(pivot.x);
    expect(b * pivot.x + d * pivot.y + f).toBeCloseTo(pivot.y);
    expect([a, d]).toEqual([0.5, 0.5]);
  });

  it('shows its landing picture only once its motion has ended where it rests', () => {
    const still = { opacity: 1, x: 0, y: 0, scaleX: 1, scaleY: 1, rotate: 0, moving: false };
    expect(atRest(still)).toBe(true);
    // Faded is still at rest: the page fades the landing picture as it would the other.
    expect(atRest({ ...still, opacity: 0.5 })).toBe(true);
    expect(atRest({ ...still, moving: true })).toBe(false);
    expect(atRest({ ...still, x: -453.6 })).toBe(false);
    expect(atRest({ ...still, scaleX: 0.96 })).toBe(false);
    expect(atRest({ ...still, rotate: 0.1 })).toBe(false);
  });

  it('is copied onto whole device pixels at rest, and drawn through its map anywhere else', () => {
    // Play's device at Fit: a scale of 0.61, the picture's extent in layout pixels from \`liftToPage\`.
    const extent = { x: 449.360655737705, y: 94.16885245901639, width: 1003.2786885245902, height: 644.2622950819672 };
    const picture = { width: 612, height: 393 };
    expect(wholePixelSpot([0.61, 0, 0, 0.61, 175.89, 37.557], extent, picture)).toEqual({ x: 450, y: 95 });
    // Half way through a slide, and drawn at twice the scale: both through the map.
    expect(wholePixelSpot([0.61, 0, 0, 0.61, 175.39, 37.557], extent, picture)).toBeNull();
    expect(wholePixelSpot([1.22, 0, 0, 1.22, 175.89, 37.557], extent, picture)).toBeNull();
  });

  it('is clipped on whole device pixels, as the worker clips: a fraction off would soften an edge it draws hard', () => {
    const clip = {
      x: 10.2,
      y: 20.3,
      width: 100.4,
      height: 50.1,
      radius: [4, 4, 0, 0] as [number, number, number, number]
    };
    // A surface's camera half a device pixel off the grid, at 2 device pixels a CSS pixel.
    expect(deviceClip(clip, [2, 0, 0, 2, 0.5, 0.25])).toEqual({
      x: 21,
      y: 41,
      width: 201,
      height: 100,
      radius: [8, 8, 0, 0]
    });
  });

  it('cuts its corners where the rounded box falls, off the grid, as the worker blends them', () => {
    const clip = {
      x: 10.2,
      y: 20.3,
      width: 100.4,
      height: 50.1,
      radius: [4, 4, 0, 0] as [number, number, number, number]
    };
    const exact = exactClip(clip, [2, 0, 0, 2, 0.5, 0.25]);
    expect(exact.x).toBeCloseTo(20.9);
    expect(exact.y).toBeCloseTo(40.85);
    expect(exact.width).toBeCloseTo(200.8);
    expect(exact.height).toBeCloseTo(100.2);
    expect(exact.radius).toEqual([8, 8, 0, 0]);
  });
});

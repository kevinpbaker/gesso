import { describe, expect, it } from 'vitest';
import type { SurfaceLiftUpdate } from 'gesso-core';

import { composeLift, liftMatrix } from './LiftCanvas';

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
});

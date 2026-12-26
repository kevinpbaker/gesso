import { describe, expect, it } from 'vitest';

import { traceContours } from './traceContours';
import { pathBounds, PathStep, STEP_NUMBERS, type VectorPath } from './VectorScene';

const SIZE = 200;

/** Coverage of a shape, given how far inside it a point is: a half on its edge, as an antialiased fill has. */
function covered(inside: (x: number, y: number) => number): Uint8Array {
  const alpha = new Uint8Array(SIZE * SIZE);
  for (let y = 0; y < SIZE; y++) {
    for (let x = 0; x < SIZE; x++) {
      alpha[y * SIZE + x] = Math.round(255 * Math.max(0, Math.min(1, inside(x + 0.5, y + 0.5) + 0.5)));
    }
  }
  return alpha;
}

const disc =
  (cx: number, cy: number, r: number) =>
  (x: number, y: number): number =>
    r - Math.hypot(x - cx, y - cy);

const box =
  (left: number, top: number, right: number, bottom: number) =>
  (x: number, y: number): number =>
    Math.min(x - left, right - x, y - top, bottom - y);

/** Points along every step of a path, close enough together to stand for it. */
function along(path: VectorPath): [number, number][] {
  const points: [number, number][] = [];
  let from: [number, number] = [0, 0];
  let start = from;
  for (let i = 0; i < path.length;) {
    const step = path[i++]!;
    const numbers = path.slice(i, i + STEP_NUMBERS[step]!);
    i += numbers.length;
    const to = step === PathStep.Close ? start : (numbers.slice(-2) as [number, number]);
    if (step === PathStep.Move) {
      start = to;
    } else {
      const p = step === PathStep.Curve ? numbers : [...from, ...to, ...to];
      for (let k = 0; k <= 20; k++) {
        const t = k / 20;
        const s = 1 - t;
        points.push(
          step === PathStep.Curve
            ? [
                s ** 3 * from[0] + 3 * s * s * t * p[0]! + 3 * s * t * t * p[2]! + t ** 3 * p[4]!,
                s ** 3 * from[1] + 3 * s * s * t * p[1]! + 3 * s * t * t * p[3]! + t ** 3 * p[5]!
              ]
            : [from[0] * s + to[0] * t, from[1] * s + to[1] * t]
        );
      }
    }
    from = to;
  }
  return points;
}

const steps = (path: VectorPath): number[] => {
  const out: number[] = [];
  for (let i = 0; i < path.length; i += 1 + STEP_NUMBERS[path[i]!]!) {
    out.push(path[i]!);
  }
  return out;
};

describe('traceContours', () => {
  it('follows a round edge within a third of a pixel, in a few curves', () => {
    const inside = disc(100, 100, 70);
    const path = traceContours(covered(inside), SIZE, SIZE);
    const points = along(path);
    for (const [x, y] of points) {
      expect(Math.abs(inside(x, y))).toBeLessThan(0.35);
    }
    // All the way round.
    for (const [x, y] of [
      [30, 100],
      [170, 100],
      [100, 30],
      [100, 170]
    ] as const) {
      expect(Math.min(...points.map(point => Math.hypot(point[0] - x, point[1] - y)))).toBeLessThan(3);
    }
    expect(steps(path).filter(step => step === PathStep.Curve).length).toBeLessThan(12);
    expect(steps(path).filter(step => step === PathStep.Close)).toHaveLength(1);
  });

  it('keeps a corner a corner, and a side one line', () => {
    const path = traceContours(covered(box(40.25, 50, 140, 120.5)), SIZE, SIZE);
    expect(steps(path)).toEqual([0, 1, 1, 1, 1, 3]);
    const { left, right, top, bottom } = pathBounds(path);
    for (const [found, drawn] of [
      [left, 40.25],
      [top, 50],
      [right, 140],
      [bottom, 120.5]
    ] as const) {
      expect(Math.abs(found - drawn)).toBeLessThan(0.3);
    }
  });

  it('runs a hole the other way round, so a nonzero fill leaves it open', () => {
    const outer = disc(100, 100, 80);
    const hole = disc(100, 100, 40);
    const path = traceContours(
      covered((x, y) => Math.min(outer(x, y), -hole(x, y))),
      SIZE,
      SIZE
    );
    // Twice the area under the ends of each loop's steps, whose sign is which way it runs.
    const loops: number[] = [];
    let last: [number, number] = [0, 0];
    let sum = 0;
    for (let i = 0; i < path.length;) {
      const step = path[i++]!;
      const numbers = path.slice(i, i + STEP_NUMBERS[step]!);
      i += numbers.length;
      if (step === PathStep.Close) {
        loops.push(Math.sign(sum));
        sum = 0;
        continue;
      }
      const to = numbers.slice(-2) as [number, number];
      if (step !== PathStep.Move) {
        sum += (last[0] - 100) * (to[1] - 100) - (to[0] - 100) * (last[1] - 100);
      }
      last = to;
    }
    expect(loops).toHaveLength(2);
    expect(loops[0]! + loops[1]!).toBe(0);
  });

  it('closes a shape that reaches past the edge of the pixels it was given', () => {
    const path = traceContours(covered(disc(100, 190, 60)), SIZE, SIZE);
    expect(steps(path).filter(step => step === PathStep.Move)).toHaveLength(1);
    expect(steps(path).at(-1)).toBe(PathStep.Close);
    expect(pathBounds(path).bottom).toBeGreaterThan(SIZE - 2);
  });

  it('finds nothing in empty pixels', () => {
    expect(traceContours(new Uint8Array(SIZE * SIZE), SIZE, SIZE)).toEqual([]);
  });
});

import { describe, expect, it } from 'vitest';

import {
  parseTransform,
  pivotX,
  pivotY,
  transform,
  transformsEqual,
  turnPoint,
  turnStrips,
  UiTransforms,
  unturnPoint
} from './UiTransform';

describe('UiTransform', () => {
  it('exposes an identity transform', () => {
    expect(UiTransforms.identity).toEqual({
      x: 0,
      y: 0,
      translateX: 0,
      translateY: 0,
      scaleX: 1,
      scaleY: 1,
      rotation: 0
    });
  });

  it('creates transforms with identity defaults', () => {
    expect(transform()).toEqual(UiTransforms.identity);
    expect(transform({ x: 1 })).toEqual({ ...UiTransforms.identity, x: 1 });
    expect(transform({ rotation: 1 })).toEqual({ ...UiTransforms.identity, rotation: 1 });
    expect(transform({ translateX: 8, translateY: -3 })).toEqual({
      ...UiTransforms.identity,
      translateX: 8,
      translateY: -3
    });
  });

  it('keeps a pivot share only when it is set', () => {
    expect(transform({ originX: 0 })).toEqual(UiTransforms.identity);
    expect(transform({ originX: 0.5, originY: 0.5 })).toEqual({ ...UiTransforms.identity, originX: 0.5, originY: 0.5 });
  });

  it('places the pivot at x plus a share of the size', () => {
    const middle = transform({ originX: 0.5, originY: 0.5, rotation: 1 });
    expect(pivotX(middle, 200)).toBe(100);
    expect(pivotY(middle, 40)).toBe(20);
    expect(pivotX(transform({ x: 10, originX: 0.25 }), 80)).toBe(30);
    expect(pivotY(transform({ y: 6 }), 80)).toBe(6);
  });

  it('refuses a pivot share that is not a number, and tells two shares apart', () => {
    expect(parseTransform({ rotation: 1, originX: Number.NaN })).toBeUndefined();
    expect(parseTransform({ rotation: 1, originX: 0.5 })).toEqual({
      ...UiTransforms.identity,
      rotation: 1,
      originX: 0.5
    });
    expect(transformsEqual(transform({ originX: 0.5 }), transform())).toBe(false);
  });

  it('compares transforms for equality', () => {
    const a = transform({ x: 1, y: 2, scaleX: 3, scaleY: 4, rotation: 5 });
    const b = transform({ x: 1, y: 2, scaleX: 3, scaleY: 4, rotation: 5 });
    const c = transform({ x: 1, y: 2, scaleX: 3, scaleY: 4, rotation: 6 });
    expect(transformsEqual(a, b)).toBe(true);
    expect(transformsEqual(a, c)).toBe(false);
  });

  it('tells a moved node from an unmoved one', () => {
    expect(transformsEqual(transform({ translateX: 4 }), transform())).toBe(false);
    expect(transformsEqual(transform({ translateY: 4 }), transform())).toBe(false);
  });

  it('parses complete transforms', () => {
    expect(parseTransform({ x: 1, y: 2, translateX: 6, translateY: 7, scaleX: 3, scaleY: 4, rotation: 5 })).toEqual({
      x: 1,
      y: 2,
      translateX: 6,
      translateY: 7,
      scaleX: 3,
      scaleY: 4,
      rotation: 5
    });
  });

  it('fills in missing transform fields with defaults', () => {
    expect(parseTransform({ scaleX: 2 })).toEqual({ ...UiTransforms.identity, scaleX: 2 });
    expect(parseTransform({ translateY: 12 })).toEqual({ ...UiTransforms.identity, translateY: 12 });
  });

  it('rejects non-object values', () => {
    expect(parseTransform(undefined)).toBeUndefined();
    expect(parseTransform('rotate(45)')).toBeUndefined();
    expect(parseTransform(42)).toBeUndefined();
  });

  it('rejects transforms with invalid numeric fields', () => {
    expect(parseTransform({ x: 'left' } as unknown as Record<string, unknown>)).toBeUndefined();
    expect(parseTransform({ translateX: 'far' } as unknown as Record<string, unknown>)).toBeUndefined();
  });

  it('returns undefined for identity transforms', () => {
    expect(parseTransform({})).toBeUndefined();
    expect(
      parseTransform({ x: 0, y: 0, translateX: 0, translateY: 0, scaleX: 1, scaleY: 1, rotation: 0 })
    ).toBeUndefined();
  });
});

describe('a turn in depth (rotateY)', () => {
  // HighGuide's spinner, 112 across, at its turn of -65deg under perspective(224px).
  const spinner = transform({ x: 56, y: 56, rotateY: (-65 * Math.PI) / 180, perspective: 224 });

  it('draws the near edge larger and the far one smaller, as CSS perspective(224px) rotateY(-65deg) does', () => {
    const out = { x: 0, y: 0 };
    // CSS: w = 1 + u·sin(θ)/d; x = u·cos(θ)/w, y = v/w.
    turnPoint(spinner, 56, 56, out);
    const near = 1 + (56 * Math.sin(spinner.rotateY!)) / 224;
    expect(out.x).toBeCloseTo((56 * Math.cos(spinner.rotateY!)) / near, 6);
    expect(out.y).toBeCloseTo(56 / near, 6);
    turnPoint(spinner, -56, 56, out);
    expect(Math.abs(out.y)).toBeLessThan(56);
  });

  it('is a squeeze to cos of the turn with no perspective, and comes back the way it went', () => {
    const flat = transform({ rotateY: Math.PI / 3 });
    const out = { x: 0, y: 0 };
    turnPoint(flat, 40, 10, out);
    expect(out).toEqual({ x: expect.closeTo(20, 9), y: 10 });
    for (const t of [flat, spinner]) {
      turnPoint(t, 30, -20, out);
      expect(unturnPoint(t, out.x, out.y, out)).toBe(true);
      expect(out.x).toBeCloseTo(30, 9);
      expect(out.y).toBeCloseTo(-20, 9);
    }
    // Edge on, nothing of the node is drawn to point at.
    expect(unturnPoint(transform({ rotateY: Math.PI / 2 }), 5, 0, out)).toBe(false);
  });

  it('is drawn in strips that meet, each placing its columns where the turn draws them', () => {
    const strips = turnStrips(spinner, -56, 56, 2);
    expect(strips.length).toBeGreaterThan(8);
    const out = { x: 0, y: 0 };
    for (let at = 1; at < strips.length; at++) {
      expect(strips[at]!.x0).toBeLessThanOrEqual(strips[at - 1]!.x1);
    }
    // Every column of the node lands in its strip.
    for (let u = -56; u <= 56; u += 7) {
      turnPoint(spinner, u, 0, out);
      expect(
        strips.some(strip => out.x >= strip.x0 && out.x <= strip.x1 && Math.abs(strip.tx + strip.sx * u - out.x) < 0.25)
      ).toBe(true);
    }
    // Wider on screen, more strips; never past the most. What reaches the eye is not drawn.
    expect(turnStrips({ ...spinner, perspective: 100_000 }, -2000, 2000, 2).length).toBe(96);
    expect(turnStrips(spinner, -2000, 2000, 2).length).toBeLessThan(96);
  });

  it('parses and compares its fields, and a flat transform stays as it was', () => {
    expect(parseTransform({ rotateY: 1, perspective: 224 })).toMatchObject({ rotateY: 1, perspective: 224 });
    expect(parseTransform({ rotateY: 1, perspective: -5 })).toBeUndefined();
    expect(transform({ rotation: 1 })).not.toHaveProperty('rotateY');
    expect(transformsEqual(transform({ rotateY: 1 }), transform({}))).toBe(false);
  });
});

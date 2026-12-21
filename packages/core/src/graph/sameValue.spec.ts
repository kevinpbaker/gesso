import { describe, expect, it } from 'vitest';

import { sameValue } from './sameValue';

describe('sameValue', () => {
  it('is the same for a value and itself, and for NaN', () => {
    const shared = { unit: 'percent', value: 100 };
    expect(sameValue(shared, shared)).toBe(true);
    expect(sameValue(Number.NaN, Number.NaN)).toBe(true);
    expect(sameValue(0, -0)).toBe(false);
  });

  it('is the same for plain objects and arrays holding the same values', () => {
    expect(sameValue({ unit: 'percent', value: 100 }, { unit: 'percent', value: 100 })).toBe(true);
    expect(sameValue([{ x: 1, y: 2 }, 'a'], [{ x: 1, y: 2 }, 'a'])).toBe(true);
    expect(sameValue({ scaleX: 0.5, origin: [0, 1] }, { origin: [0, 1], scaleX: 0.5 })).toBe(true);
  });

  it('is a change for any value that differs, or a key one has and the other not', () => {
    expect(sameValue({ unit: 'percent', value: 100 }, { unit: 'percent', value: 50 })).toBe(false);
    expect(sameValue({ a: 1 }, { a: 1, b: undefined })).toBe(false);
    expect(sameValue({ a: undefined }, { b: undefined })).toBe(false);
    expect(sameValue([1, 2], [1, 2, 3])).toBe(false);
    expect(sameValue([1], { 0: 1 })).toBe(false);
  });

  it('looks into nothing but plain objects and arrays', () => {
    class Box {
      constructor(readonly width: number) {}
    }
    expect(sameValue(new Box(1), new Box(1))).toBe(false);
    expect(
      sameValue(
        () => 1,
        () => 1
      )
    ).toBe(false);
    expect(sameValue(Object.assign(Object.create(null), { a: 1 }), Object.assign(Object.create(null), { a: 1 }))).toBe(
      false
    );
  });

  it('stops looking a few levels down', () => {
    const deep = (): unknown => ({ a: { b: { c: { d: { e: 1 } } } } });
    expect(sameValue(deep(), deep())).toBe(false);
  });

  it('does not look into a long list, whose compare would cost a read per entry on every write', () => {
    let reads = 0;
    const rows = Array.from({ length: 100_000 }, (_, index) => index);
    const counted = new Proxy(rows, {
      get(target, key, receiver) {
        if (typeof key === 'string' && /^\d+$/.test(key)) {
          reads++;
        }
        return Reflect.get(target, key, receiver);
      }
    });
    expect(sameValue(counted, [...rows])).toBe(false);
    expect(reads).toBe(0);
    const wide = Object.fromEntries(rows.slice(0, 17).map(index => [`k${index}`, index]));
    expect(sameValue(wide, { ...wide })).toBe(false);
    expect(sameValue([1, 2, 3], [1, 2, 3])).toBe(true);
  });
});

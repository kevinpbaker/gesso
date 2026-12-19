import { describe, expect, it } from 'vitest';

import { integerBetween, pick, pickWeighted, seeded } from './seeded';

/**
 * The generator every example draws from. Its numbers are part of what
 * the examples show, so the sequence itself is pinned, not only its shape.
 */
describe('the seeded generator', () => {
  it('gives the same numbers for the same seed, which the home page hero depends on', () => {
    const random = seeded(0x6e550);
    expect([random(), random(), random()]).toEqual([0.6060421771835536, 0.14029689016751945, 0.0004196041263639927]);
  });

  it('starts a fresh sequence on every call, and a different seed gives a different one', () => {
    const first = seeded(7);
    const second = seeded(7);
    const other = seeded(8);
    const draws = Array.from({ length: 50 }, () => first());
    expect(Array.from({ length: 50 }, () => second())).toEqual(draws);
    expect(Array.from({ length: 50 }, () => other())).not.toEqual(draws);
    expect(draws.every(value => value >= 0 && value < 1)).toBe(true);
  });

  it('takes exactly one number per helper call, so swapping helpers does not shift later draws', () => {
    const random = seeded(42);
    const reference = seeded(42);
    pick(random, ['a', 'b', 'c']);
    pickWeighted(random, [{ weight: 1 }, { weight: 2 }]);
    integerBetween(random, 1, 6);
    reference();
    reference();
    reference();
    expect(random()).toBe(reference());
  });

  it('picks only listed items, and never a choice with no weight', () => {
    const random = seeded(3);
    const items = ['mug', 'bowl', 'plate'];
    const choices = [
      { name: 'never', weight: 0 },
      { name: 'often', weight: 9 },
      { name: 'rarely', weight: 1 }
    ];
    for (let draw = 0; draw < 500; draw++) {
      expect(items).toContain(pick(random, items));
      expect(pickWeighted(random, choices).name).not.toBe('never');
    }
  });

  it('gives whole numbers inside the range, reaching both ends', () => {
    const random = seeded(11);
    const seen = new Set(Array.from({ length: 500 }, () => integerBetween(random, 2, 5)));
    expect([...seen].sort((a, b) => a - b)).toEqual([2, 3, 4, 5]);
  });
});

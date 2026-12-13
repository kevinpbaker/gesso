import { describe, expect, it } from 'vitest';

import { cycleAt, smoothScroll } from './UiTimeline';

describe('smoothScroll', () => {
  it('runs a frame late, then √distance / 60 s along its curve, as Chrome measured', () => {
    const page = smoothScroll(626.5);
    expect(page.duration).toBeCloseTo(1000 / 60 + (Math.sqrt(626.5) / 60) * 1000, 6);
    expect(page.at(0)).toBe(0);
    expect(page.at(16)).toBe(0);
    // Chrome 159, scrollIntoView({ behavior: 'smooth' }) by 626.5 px: 228 at 116.8 ms, 506 at 200.1, 599 at 300.1.
    expect(page.at(116.8)).toBeCloseTo(228, -1);
    expect(page.at(200.1)).toBeCloseTo(506, -1);
    expect(page.at(300.1)).toBeCloseTo(599, -1);
    expect(page.at(page.duration)).toBe(626.5);
    expect(page.at(10_000)).toBe(626.5);
  });

  it('stops a scroll longer than 700 ms at its end', () => {
    const long = smoothScroll(2400);
    expect(long.duration).toBeCloseTo(1000 / 60 + 700, 6);
    // Chrome: 1629 at 299.4 ms.
    expect(long.at(299.4)).toBeCloseTo(1629, -2);
    expect(long.at(long.duration - 1)).toBeLessThan(2400);
    expect(long.at(long.duration)).toBe(2400);
  });

  it('goes back by a negative distance, and nowhere by none', () => {
    expect(smoothScroll(-313.25).at(100)).toBeCloseTo(-smoothScroll(313.25).at(100), 9);
    expect(smoothScroll(0)).toMatchObject({ duration: 0 });
    expect(smoothScroll(0).at(50)).toBe(0);
  });
});

describe('cycleAt', () => {
  const carousel = { count: 3, each: 5000, change: 333 };

  it('shows the first item for a whole turn, with no change', () => {
    expect(cycleAt(0, carousel)).toEqual({ index: 0, previous: 0, progress: 1 });
    expect(cycleAt(4999, carousel)).toEqual({ index: 0, previous: 0, progress: 1 });
  });

  it('brings each next item in over the change, then holds it', () => {
    expect(cycleAt(5000, carousel)).toEqual({ index: 1, previous: 0, progress: 0 });
    expect(cycleAt(5000 + 333 / 2, carousel)).toEqual({ index: 1, previous: 0, progress: 0.5 });
    expect(cycleAt(5333, carousel)).toEqual({ index: 1, previous: 1, progress: 1 });
    expect(cycleAt(10_100, carousel)).toMatchObject({ index: 2, previous: 1 });
  });

  it('goes round to the first after the last', () => {
    expect(cycleAt(15_000, carousel)).toEqual({ index: 0, previous: 2, progress: 0 });
    expect(cycleAt(20_000, carousel)).toMatchObject({ index: 1, previous: 0 });
  });

  it('waits `start` before the first change, and holds still with one item', () => {
    expect(cycleAt(5000, { ...carousel, start: 1000 })).toEqual({ index: 0, previous: 0, progress: 1 });
    expect(cycleAt(6000, { ...carousel, start: 1000 })).toMatchObject({ index: 1, progress: 0 });
    expect(cycleAt(99_000, { count: 1, each: 5000 })).toEqual({ index: 0, previous: 0, progress: 1 });
  });

  it('changes at once with no change time, and refuses a turn of no time', () => {
    expect(cycleAt(5000, { count: 2, each: 5000 })).toEqual({ index: 1, previous: 1, progress: 1 });
    expect(() => cycleAt(0, { count: 2, each: 0 })).toThrow(/more than 0 ms/);
  });
});

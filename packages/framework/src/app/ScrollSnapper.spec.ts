import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { Box, Row, UiManualFrameClock, UiWheelDeltaMode, noKeyModifiers } from 'gesso-core';
import { internalState } from '../InternalState';
import { GessoRuntime } from './GessoRuntime';
import { mockCanvas } from './RuntimeTestUtils';
import { SNAP_SETTLE_MS, snapOffset, type SnapArea, type SnapAxis } from './ScrollSnapper';

/** A 200 wide carousel at x 0 with ten 120 wide cards from 0: the range is [0, 1000]. */
const cards = (align: SnapArea['align'] = 'start'): SnapArea[] =>
  Array.from({ length: 10 }, (_, index) => ({ start: index * 120, size: 120, align }));
const axis = (offset: number, given: Partial<SnapAxis> = {}): SnapAxis => ({
  type: 'mandatory',
  start: 0,
  size: 200,
  offset,
  min: 0,
  max: 1000,
  reversed: false,
  areas: cards(),
  ...given
});

describe('snapOffset', () => {
  it('goes to the nearest card’s start', () => {
    expect(snapOffset(axis(130))).toBe(120);
    expect(snapOffset(axis(190))).toBe(240);
  });

  it('leaves a container already on a snap point where it is', () => {
    expect(snapOffset(axis(240))).toBeNull();
  });

  it('lines up centres and ends as asked', () => {
    // The third card's centre, 300, under the carousel's, 100: 200.
    expect(snapOffset(axis(190, { areas: cards('center') }))).toBe(200);
    // The second card's end, 240, at the carousel's end, 200: 40.
    expect(snapOffset(axis(50, { areas: cards('end') }))).toBe(40);
  });

  it('rests at an end a card cannot reach, as CSS holds it', () => {
    // The last card would start at 1080, past the range: held at 1000.
    expect(snapOffset(axis(995))).toBe(1000);
  });

  it('goes only to a near snap point with proximity', () => {
    expect(snapOffset(axis(100, { type: 'proximity' }))).toBe(120);
    // A third of 200 is the most it goes: 2000 of empty run between two points.
    const far = [
      { start: 0, size: 120, align: 'start' as const },
      { start: 2000, size: 120, align: 'start' as const }
    ];
    expect(snapOffset(axis(1000, { type: 'proximity', max: 2000, areas: far }))).toBeNull();
    expect(snapOffset(axis(1000, { max: 2000, areas: far }))).toBe(0);
  });

  it('reads start as the right edge right to left', () => {
    // Right to left the range is [-1000, 0], cards laid from the right:
    // the second card spans -120..0 seen from the carousel's 0..200 at offset -120.
    const rtl = Array.from({ length: 10 }, (_, index) => ({
      start: 80 - index * 120,
      size: 120,
      align: 'start' as const
    }));
    expect(snapOffset(axis(-100, { min: -1000, max: 0, reversed: true, areas: rtl }))).toBe(-120);
  });
});

describe('GessoRuntime scroll snap', () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  function mount(scrollX?: ReturnType<typeof internalState<number>>) {
    let clock!: UiManualFrameClock;
    const runtime = new GessoRuntime({
      root: Row(
        { width: 200, height: 100, overflow: 'scroll', scrollSnapType: 'mandatory', ...(scrollX ? { scrollX } : {}) },
        ...Array.from({ length: 10 }, () => Box({ width: 120, height: 100, flexShrink: 0, scrollSnapAlign: 'start' }))
      ),
      canvas: mockCanvas(300, 300),
      width: 300,
      height: 300,
      clock: callback => (clock = new UiManualFrameClock(callback))
    });
    runtime.start();
    let now = 0;
    const drain = (limit = 400): void => {
      for (let i = 0; i < limit && clock.isPending; i++) {
        clock.tick((now += 16));
      }
    };
    drain();
    const carousel = runtime.debugRoot();
    const offset = (): number => runtime['engine'].recordFor(carousel)!.scrollX;
    /** A trackpad's sideways swipe, which lands at once. */
    const swipe = (dx: number): void =>
      void runtime.input.wheel.wheel(50, 50, dx, 0, noKeyModifiers(), UiWheelDeltaMode.Pixel, -7);
    return { drain, offset, swipe };
  }

  it('glides to the nearest card once a swipe is over, and not before', () => {
    const { drain, offset, swipe } = mount();
    swipe(130);
    drain();
    expect(offset()).toBe(130);

    vi.advanceTimersByTime(SNAP_SETTLE_MS - 20);
    drain();
    expect(offset()).toBe(130);

    vi.advanceTimersByTime(40);
    drain();
    expect(offset()).toBeCloseTo(120, 0);
  });

  it('leaves where the application scrolls it', () => {
    const scrollX = internalState(130);
    const { drain, offset } = mount(scrollX);
    expect(offset()).toBe(130);
    vi.advanceTimersByTime(SNAP_SETTLE_MS * 2);
    drain();
    expect(offset()).toBe(130);
  });
});

import { afterEach, describe, expect, it, vi } from 'vitest';

import { measureFrameRate } from './view';

describe('measureFrameRate', () => {
  afterEach(() => vi.unstubAllGlobals());

  /** Refreshes `rate` times a second, on a clock of its own. */
  function display(rate: number): void {
    let time = 0;
    vi.stubGlobal('requestAnimationFrame', (call: (time: number) => void) => {
      time += 1_000 / rate;
      queueMicrotask(() => call(time));
      return 0;
    });
  }

  it.each([60, 120, 144, 165])('counts a display refreshing %i times a second', async rate => {
    display(rate);
    await expect(measureFrameRate()).resolves.toBe(rate);
  });

  it('answers for a window slower than the time it was given', async () => {
    display(1);
    await expect(measureFrameRate(100)).resolves.toBe(1);
  });
});

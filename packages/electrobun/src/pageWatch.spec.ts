/** When a page counts as dead, and the four silences that do not. The process that dies is `pnpm check:desktop`'s. */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { watchPage } from './pageWatch';

const up = { hidden: false, printing: false };

describe('watchPage', () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  function stand() {
    const lost = vi.fn();
    const ask = vi.fn();
    const watch = watchPage({ ask, lost, limitMs: 10_000 });
    return { ask, lost, watch };
  }

  it('gives up on a page that stops answering, once, at the limit', () => {
    const { lost, watch } = stand();
    watch.alive(up);
    vi.advanceTimersByTime(9_000);
    expect(lost).not.toHaveBeenCalled();
    vi.advanceTimersByTime(1_000);
    expect(lost).toHaveBeenCalledTimes(1);
    vi.advanceTimersByTime(60_000);
    expect(lost).toHaveBeenCalledTimes(1);
  });

  it('asks a page that answers for as long as it does', () => {
    const { ask, lost, watch } = stand();
    ask.mockImplementation(() => watch.alive(up));
    vi.advanceTimersByTime(60_000);
    expect(ask).toHaveBeenCalledTimes(24);
    expect(lost).not.toHaveBeenCalled();
  });

  it('expects nothing of a page that never answered, which may not know how', () => {
    const { lost, watch } = stand();
    watch.shown();
    vi.advanceTimersByTime(60_000);
    expect(lost).not.toHaveBeenCalled();
  });

  it('expects nothing of a hidden page until its window comes to the front', () => {
    const { lost, watch } = stand();
    watch.alive({ ...up, hidden: true });
    vi.advanceTimersByTime(600_000);
    expect(lost).not.toHaveBeenCalled();
    watch.shown();
    vi.advanceTimersByTime(10_000);
    expect(lost).toHaveBeenCalledTimes(1);
  });

  it('expects nothing of a page with a print dialog up, even when its window comes to the front', () => {
    const { lost, watch } = stand();
    watch.alive({ ...up, printing: true });
    watch.shown();
    vi.advanceTimersByTime(600_000);
    expect(lost).not.toHaveBeenCalled();
    watch.alive(up);
    vi.advanceTimersByTime(10_000);
    expect(lost).toHaveBeenCalledTimes(1);
  });

  it('does not count a check that came late: this process was busy, or the computer asleep', () => {
    const { lost, watch } = stand();
    watch.alive(up);
    vi.advanceTimersByTime(7_500);
    // An hour with the lid shut, and the answers still to be read.
    vi.setSystemTime(Date.now() + 3_600_000);
    vi.advanceTimersByTime(2_500);
    expect(lost).not.toHaveBeenCalled();
    watch.alive(up);
    vi.advanceTimersByTime(9_000);
    expect(lost).not.toHaveBeenCalled();
  });

  it('gives a page that was started again its own time, and gives up on one that never comes', () => {
    const { lost, watch } = stand();
    watch.restarted(30_000);
    vi.advanceTimersByTime(29_000);
    expect(lost).not.toHaveBeenCalled();
    vi.advanceTimersByTime(1_000);
    expect(lost).toHaveBeenCalledTimes(1);
  });

  it('stops', () => {
    const { ask, lost, watch } = stand();
    watch.alive(up);
    watch.stop();
    vi.advanceTimersByTime(60_000);
    expect(ask).not.toHaveBeenCalled();
    expect(lost).not.toHaveBeenCalled();
  });
});

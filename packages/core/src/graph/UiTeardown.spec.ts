import { afterEach, describe, expect, it, vi } from 'vitest';

import { UiTeardown } from './UiTeardown';

describe('UiTeardown', () => {
  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it('lets go of nothing in the task that adds, and of all of it in later ones, in order', () => {
    vi.useFakeTimers();
    const teardown = new UiTeardown();
    const done: number[] = [];
    for (let at = 0; at < 5; at++) {
      teardown.add(() => done.push(at));
    }

    expect(done).toEqual([]);
    expect(teardown.pending).toBe(5);
    vi.runAllTimers();
    expect(done).toEqual([0, 1, 2, 3, 4]);
    expect(teardown.pending).toBe(0);
  });

  it('gives other tasks a turn once a slice has run its 4 ms', () => {
    vi.useFakeTimers();
    // Each reading of the clock a millisecond on: it is read at the start, and every 16 releases.
    let clock = 0;
    vi.spyOn(performance, 'now').mockImplementation(() => clock++);
    const teardown = new UiTeardown();
    for (let at = 0; at < 200; at++) {
      teardown.add(() => {});
    }

    vi.advanceTimersToNextTimer();

    expect(teardown.pending).toBe(200 - 64);
    vi.runAllTimers();
    expect(teardown.pending).toBe(0);
  });

  it('lets go of everything at once when flushed, what a release adds included', () => {
    vi.useFakeTimers();
    const teardown = new UiTeardown();
    const done: string[] = [];
    teardown.add(() => {
      done.push('first');
      teardown.add(() => done.push('added'));
    });

    teardown.flush();

    expect(done).toEqual(['first', 'added']);
    expect(teardown.pending).toBe(0);
    vi.runAllTimers();
    expect(done).toEqual(['first', 'added']);
  });

  it('goes on past a release that throws', () => {
    const error = vi.spyOn(console, 'error').mockImplementation(() => {});
    const teardown = new UiTeardown();
    const done: string[] = [];
    teardown.add(() => {
      throw new Error('broken');
    });
    teardown.add(() => done.push('after'));

    teardown.flush();

    expect(done).toEqual(['after']);
    expect(error).toHaveBeenCalledTimes(1);
  });
});

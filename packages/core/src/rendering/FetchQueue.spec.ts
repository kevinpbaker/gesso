import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { FetchQueue, FetchTimeoutError, isInPlaceSource } from './FetchQueue';

/** A task that settles only when told to, and says whether it was aborted. */
function pending(): {
  task: (signal: AbortSignal) => Promise<string>;
  answer: (value: string) => void;
  started: () => boolean;
  aborted: () => boolean;
} {
  let answer: (value: string) => void = () => {};
  let signal: AbortSignal | null = null;
  return {
    task: given => {
      signal = given;
      return new Promise<string>((done, fail) => {
        answer = done;
        given.addEventListener('abort', () => fail(given.reason));
      });
    },
    answer: value => answer(value),
    started: () => signal !== null,
    aborted: () => signal?.aborted ?? false
  };
}

describe('FetchQueue', () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it('runs no more than its concurrency at once and starts the next as one settles', async () => {
    const queue = new FetchQueue({ concurrency: 3 });
    const tasks = Array.from({ length: 10 }, () => pending());
    const results = tasks.map(each => queue.add(each.task).promise);
    expect(queue.active).toBe(3);
    expect(queue.waiting).toBe(7);
    expect(tasks.filter(each => each.started())).toHaveLength(3);

    tasks[0]!.answer('first');
    await expect(results[0]).resolves.toBe('first');
    expect(queue.active).toBe(3);
    expect(tasks[3]!.started()).toBe(true);
    expect(tasks[4]!.started()).toBe(false);
  });

  it("runs no more than perHost to one host, and starts another host's fetch past them", async () => {
    const queue = new FetchQueue({ concurrency: 8, perHost: 2 });
    const stalled = Array.from({ length: 5 }, () => pending());
    stalled.forEach(each => queue.add(each.task, { host: 'images.example' }));
    const other = pending();
    queue.add(other.task, { host: 'api.example' });
    const anywhere = pending();
    queue.add(anywhere.task);

    expect(stalled.filter(each => each.started())).toHaveLength(2);
    expect(other.started()).toBe(true);
    expect(anywhere.started()).toBe(true);
    expect(queue.active).toBe(4);

    stalled[0]!.answer('done');
    await vi.waitFor(() => expect(stalled[2]!.started()).toBe(true));
    expect(stalled[3]!.started()).toBe(false);
  });

  it('starts a high-priority fetch before the normal ones queued ahead of it', async () => {
    const queue = new FetchQueue({ concurrency: 1 });
    const order: string[] = [];
    const first = pending();
    queue.add(first.task);
    const named = (name: string) => () => {
      order.push(name);
      return Promise.resolve(name);
    };
    queue.add(named('off screen 1'));
    const later = queue.add(named('off screen 2'));
    queue.add(named('on screen'), { priority: 'high' });
    later.setPriority('high');

    first.answer('done');
    await vi.runAllTimersAsync();
    expect(order).toEqual(['on screen', 'off screen 2', 'off screen 1']);
  });

  it('aborts a fetch that runs past its time limit, rejects with FetchTimeoutError and frees its place', async () => {
    const queue = new FetchQueue({ concurrency: 1, timeoutMs: 1000 });
    const stalled = pending();
    const next = pending();
    const result = queue.add(stalled.task, { label: '/stalled.png' }).promise;
    queue.add(next.task);
    const caught = result.catch((error: unknown) => error);

    // The limit runs from the start, not from when it was queued.
    await vi.advanceTimersByTimeAsync(999);
    expect(stalled.aborted()).toBe(false);
    await vi.advanceTimersByTimeAsync(1);

    const error = await caught;
    expect(error).toBeInstanceOf(FetchTimeoutError);
    expect((error as Error).message).toBe("Fetching '/stalled.png' timed out after 1 s.");
    expect(stalled.aborted()).toBe(true);
    expect(next.started()).toBe(true);
    expect(queue.active).toBe(1);
  });

  it('frees the place of a task that ignores its signal when it times out', async () => {
    const queue = new FetchQueue({ concurrency: 1, timeoutMs: 1000 });
    queue.add(() => new Promise(() => {})).promise.catch(() => {});
    const next = pending();
    queue.add(next.task);
    await vi.advanceTimersByTimeAsync(1000);
    expect(next.started()).toBe(true);
  });

  it('cancels a waiting fetch without starting it, and aborts a running one', async () => {
    const queue = new FetchQueue({ concurrency: 1 });
    const running = pending();
    const waiting = pending();
    const first = queue.add(running.task);
    const second = queue.add(waiting.task);
    const firstError = first.promise.catch((error: unknown) => error);
    const secondError = second.promise.catch((error: unknown) => error);

    second.cancel();
    expect(((await secondError) as Error).name).toBe('AbortError');
    expect(queue.waiting).toBe(0);

    first.cancel();
    expect(((await firstError) as Error).name).toBe('AbortError');
    expect(running.aborted()).toBe(true);
    expect(waiting.started()).toBe(false);
    expect(queue.active).toBe(0);
  });

  it('turns the time limit off at 0', async () => {
    const queue = new FetchQueue({ timeoutMs: 0 });
    const slow = pending();
    const result = queue.add(slow.task).promise;
    await vi.advanceTimersByTimeAsync(10 * 60_000);
    slow.answer('late');
    await expect(result).resolves.toBe('late');
  });

  it('knows which sources open no request', () => {
    expect(isInPlaceSource('data:image/png;base64,AAAA')).toBe(true);
    expect(isInPlaceSource('blob:http://localhost/1234')).toBe(true);
    expect(isInPlaceSource('/assets/a.png')).toBe(false);
    expect(isInPlaceSource('https://example.com/a.png')).toBe(false);
  });
});

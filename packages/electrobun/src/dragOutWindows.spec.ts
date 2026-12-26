/** What the thread is asked and what is made of its answers. The drag itself is `pnpm check:desktop`'s. */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { dragFilesOnWindows, readyToDragOnWindows } from './dragOutWindows';

class FakeThread {
  static all: FakeThread[] = [];
  static answer: unknown;
  readonly asked: unknown[] = [];
  onmessage: ((event: { data: unknown }) => void) | null = null;
  onerror: ((event: { message?: string }) => void) | null = null;
  held = true;
  constructor(readonly url: string) {
    FakeThread.all.push(this);
  }
  postMessage(message: unknown) {
    this.asked.push(message);
    const { answer } = FakeThread;
    queueMicrotask(() => (answer === null ? this.onerror?.({ message: 'no thread' }) : this.onmessage?.({ data: answer })));
  }
  unref() {
    this.held = false;
  }
}

describe('dragFilesOnWindows', () => {
  beforeEach(() => {
    vi.stubGlobal('Worker', FakeThread);
    FakeThread.all = [];
  });
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('has one thread, ready before there is a drag, which does not keep the application open', async () => {
    readyToDragOnWindows();
    readyToDragOnWindows();
    FakeThread.answer = { effect: 1 };
    expect(await dragFilesOnWindows(['C:/a b/c.csv'], 7)).toBe('copy');
    expect(FakeThread.all).toHaveLength(1);
    expect(FakeThread.all[0]!.held).toBe(false);
    expect(FakeThread.all[0]!.asked).toEqual([{ paths: ['C:\\a b\\c.csv'], window: 7n }]);
  });

  it('says what was done with the files, and why there was no drag', async () => {
    for (const [answer, effect] of [
      [{ effect: 4 }, 'link'],
      [{ effect: 0 }, 'none']
    ] as const) {
      FakeThread.answer = answer;
      expect(await dragFilesOnWindows(['C:\\a'], null)).toBe(effect);
    }
    FakeThread.answer = { error: 'The button is up already.' };
    await expect(dragFilesOnWindows(['C:\\a'], null)).rejects.toThrow('The button is up already.');
  });

  it('starts another thread where one failed', async () => {
    readyToDragOnWindows();
    FakeThread.answer = null;
    await expect(dragFilesOnWindows(['C:\\a'], null)).rejects.toThrow('no thread');
    FakeThread.answer = { effect: 1 };
    expect(await dragFilesOnWindows(['C:\\a'], null)).toBe('copy');
    expect(FakeThread.all).toHaveLength(1);
  });
});

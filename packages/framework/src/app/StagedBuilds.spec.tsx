import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { STAGED_BUILD_MS, stagedBuildsPending, type UiChild, type UiNode } from 'gesso-core';
import { BehaviorSubject, map } from 'rxjs';

import { EmbeddedScreen } from '../EmbeddedScreen';
import type { Inputs } from '../FunctionComponent';
import { mountRuntime } from './RuntimeTestUtils';

/**
 * A large subtree inside a `staged` node is built over several tasks,
 * none of it drawn until all of it is built. On a held clock, so a
 * component "takes" exactly the milliseconds it is given, and on fake
 * timers, so the spec says when each later slice runs.
 */
describe('staged builds', () => {
  let clock = 0;
  /** The cells whose bodies have run, in order. */
  let built: number[] = [];
  beforeEach(() => {
    clock = 0;
    built = [];
    vi.spyOn(performance, 'now').mockImplementation(() => clock);
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    (globalThis as { __GESSO_STAGED_BUILDS__?: boolean }).__GESSO_STAGED_BUILDS__ = true;
  });
  afterEach(() => {
    (globalThis as { __GESSO_STAGED_BUILDS__?: boolean }).__GESSO_STAGED_BUILDS__ = false;
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  /** A component whose body takes 3 ms on the held clock. */
  function Cell(inputs: Inputs<{ n: number }>): UiChild {
    clock += 3;
    built.push(inputs.n.value);
    return <box width={40} height={20} />;
  }

  const cells = (from: number, count: number): UiChild[] =>
    Array.from({ length: count }, (_, i) => <Cell key={`c${from + i}`} n={from + i} />);

  /** Shows a staged column of `count` cells when `open` turns true: a press, which is one task. */
  function mount(open: BehaviorSubject<number>, staged = true) {
    let board: UiNode | null = null;
    const mounted = mountRuntime(
      <column>
        {open.pipe(
          map(count =>
            count === 0
              ? []
              : [
                  <column key="board" staged={staged} ref={node => (board = node)}>
                    {cells(0, count)}
                  </column>
                ]
          )
        )}
      </column>
    );
    mounted.frame();
    return { mounted, board: () => board! };
  }

  /** Lets the current task end and the next slice run, and says which cells it built. */
  async function nextSlice(): Promise<number[]> {
    const before = built.length;
    const started = clock;
    await vi.runOnlyPendingTimersAsync();
    // No slice runs longer than its budget and the one cell that took it over.
    expect(clock - started).toBeLessThan(STAGED_BUILD_MS + 3);
    return built.slice(before);
  }

  it('builds what is past 8 ms in later slices, and hides the node until all of it is built', async () => {
    const open = new BehaviorSubject(0);
    const { mounted, board } = mount(open);

    open.next(10);

    // The first task built until it had spent 8 ms (three cells of 3 ms), and put off the rest.
    expect(built).toEqual([0, 1, 2]);
    expect(stagedBuildsPending()).toBe(7);
    expect(board().properties.get('visible')).toBe(false);

    expect(await nextSlice()).toEqual([3, 4, 5]);
    expect(board().properties.get('visible')).toBe(false);
    expect(await nextSlice()).toEqual([6, 7, 8]);
    expect(await nextSlice()).toEqual([9]);

    expect(stagedBuildsPending()).toBe(0);
    expect(board().properties.has('visible')).toBe(false);
    mounted.frame();
    expect(board().firstChild).not.toBeNull();
  });

  it('mounts at once what arrives in a node already shown whole', async () => {
    const open = new BehaviorSubject(0);
    const { board } = mount(open);
    open.next(4);
    await nextSlice();
    await nextSlice();
    expect(stagedBuildsPending()).toBe(0);
    built = [];
    clock += 1000;
    await Promise.resolve();

    open.next(14);

    // Shown whole once, it is not hidden again for an update, however long that takes.
    expect(built).toEqual([4, 5, 6, 7, 8, 9, 10, 11, 12, 13]);
    expect(stagedBuildsPending()).toBe(0);
    expect(board().properties.has('visible')).toBe(false);
  });

  it('drops what waited for a node taken away before it was built', async () => {
    const open = new BehaviorSubject(0);
    mount(open);
    open.next(10);
    expect(stagedBuildsPending()).toBe(7);

    await Promise.resolve();
    open.next(0);
    expect(await nextSlice()).toEqual([]);
    expect(stagedBuildsPending()).toBe(0);
  });

  it('builds everything in one task outside a staged node', () => {
    const open = new BehaviorSubject(0);
    const { board } = mount(open, false);

    open.next(10);

    expect(built).toEqual([0, 1, 2, 3, 4, 5, 6, 7, 8, 9]);
    expect(stagedBuildsPending()).toBe(0);
    expect(board().properties.has('visible')).toBe(false);
  });

  it('stages an EmbeddedScreen', async () => {
    function Big(): UiChild {
      return <column>{cells(0, 10)}</column>;
    }
    const open = new BehaviorSubject(false);
    mountRuntime(
      <column height={400}>{open.pipe(map(shown => (shown ? [<EmbeddedScreen key="s" screen={Big} />] : [])))}</column>
    ).frame();

    open.next(true);

    expect(stagedBuildsPending()).toBeGreaterThan(0);
    while (stagedBuildsPending() > 0) {
      await nextSlice();
    }
    expect(built).toHaveLength(10);
  });
});

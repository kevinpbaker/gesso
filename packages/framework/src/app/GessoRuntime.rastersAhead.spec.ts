import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { BehaviorSubject } from 'rxjs';

import { Box, type UiNode } from 'gesso-core';
import type { BackgroundWorkHost } from './BackgroundWork';
import { mockCanvas, mountRuntime } from './RuntimeTestUtils';

/**
 * The background queue's thread on a clock moved by hand, which the
 * renderer reads too: tasks run at once, timers when their time comes.
 */
function clockedHost() {
  let now = 1000;
  vi.spyOn(performance, 'now').mockImplementation(() => now);
  const tasks: (() => void)[] = [];
  const timers = new Map<number, { at: number; run: () => void }>();
  let ids = 0;
  const host: BackgroundWorkHost = {
    now: () => now,
    framePending: () => false,
    yieldTo: run => void tasks.push(run),
    setTimer: (run, ms) => {
      // A millisecond at least, as a real one takes: the queue asks for none at all close to a frame's
      // beat, and asks again until it has passed.
      timers.set(++ids, { at: now + Math.max(1, ms), run });
      return ids;
    },
    clearTimer: id => void timers.delete(id as number)
  };
  /** Moves the clock on, running what falls due; returns how many slices ran. */
  const pass = (ms: number): number => {
    const until = now + ms;
    let slices = 0;
    for (;;) {
      const task = tasks.shift();
      if (task !== undefined) {
        task();
      } else {
        const [id, timer] = [...timers].sort(([, a], [, b]) => a.at - b.at)[0] ?? [];
        if (timer === undefined || timer.at > until) {
          now = until;
          return slices;
        }
        timers.delete(id!);
        now = Math.max(now, timer.at);
        timer.run();
      }
      if (++slices > 1000) {
        throw new Error('The background queue never ran dry.');
      }
    }
  };
  return { host, pass, waiting: () => tasks.length + timers.size };
}

/**
 * `rasterize` subtrees off screen are drawn between frames once none has
 * been drawn for a quarter of a second (`Canvas2DRenderer.rastersAhead`).
 * Until then the renderer only says when to ask again, so here is that
 * the queue does ask, and stops asking.
 */
describe('kept subtrees drawn ahead of a pan', () => {
  let canvases: number;

  beforeEach(() => {
    canvases = 0;
    vi.stubGlobal(
      'OffscreenCanvas',
      class {
        constructor(width: number, height: number) {
          canvases++;
          return mockCanvas(width, height);
        }
      }
    );
  });
  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  function mountBoard(lefts: readonly number[]) {
    const clock = clockedHost();
    const nodes: UiNode[] = [];
    const camera = new BehaviorSubject({ x: 0, y: 0, translateX: 0, translateY: 0, scaleX: 1, scaleY: 1 });
    const { runtime, frame } = mountRuntime(
      Box(
        { width: 400, height: 300, transform: camera },
        ...lefts.map(left =>
          Box({
            position: 'absolute',
            left,
            top: 0,
            width: 40,
            height: 30,
            backgroundColor: '#336699',
            rasterize: true,
            ref: (node: UiNode | null) => void (node !== null && nodes.push(node))
          })
        )
      ),
      { width: 400, height: 300, backgroundHost: clock.host }
    );
    const { rasters } = (runtime as unknown as { renderer: { rasters: { has(node: UiNode): boolean } } }).renderer;
    return {
      ...clock,
      frame,
      pan(to: number): void {
        camera.next({ ...camera.value, translateX: to });
        frame();
      },
      kept: () => nodes.map(node => rasters.has(node))
    };
  }

  it('draws none while a pan goes on, and those in reach a quarter of a second after it ends', () => {
    const board = mountBoard([10, 600, 900, 5000]);
    board.frame();
    for (let step = 1; step <= 60; step++) {
      board.pan(-step);
      board.pass(16);
      expect(board.kept()).toEqual([true, false, false, false]);
    }
    board.pass(200);
    expect(board.kept()).toEqual([true, false, false, false]);
    board.pass(50);
    expect(board.kept()).toEqual([true, true, true, false]);
  });

  it('starts the quarter of a second again when a frame is drawn in it', () => {
    const board = mountBoard([10, 600]);
    board.frame();
    board.pass(200);
    board.pan(-1);
    board.pass(200);
    expect(board.kept()).toEqual([true, false]);
    board.pass(60);
    expect(board.kept()).toEqual([true, true]);
  });

  it('asks once more where every one is out of reach, and then no more', () => {
    const board = mountBoard([5000, 6000]);
    board.frame();
    board.pass(240);
    const before = canvases;
    expect(board.waiting()).toBe(1);
    expect(board.pass(20)).toBe(1);
    expect(board.waiting()).toBe(0);
    expect(board.pass(60_000)).toBe(0);
    expect(canvases).toBe(before);
    expect(board.kept()).toEqual([false, false]);
  });
});

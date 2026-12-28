import { describe, expect, it } from 'vitest';

import { summarize, watchDisplay, type FrameSample } from './FrameProfiler';

/**
 * The profiler's arithmetic, which is the half worth asserting on.
 * What the strip looks like is a browser's question, not a spec's, for
 * the same reason the error overlay's appearance is.
 */
interface SampleOverrides {
  phases?: Partial<FrameSample['phases']>;
  total?: number;
  gap?: number;
  input?: number | null;
}

function sample(overrides: SampleOverrides = {}): FrameSample {
  return {
    phases: {
      ticks: 0,
      patches: 0,
      environment: 0,
      virtualize: 0,
      layout: 0,
      semantics: 0,
      render: 0,
      ...overrides.phases
    },
    total: overrides.total ?? 1,
    gap: overrides.gap ?? 16,
    input: overrides.input ?? null
  };
}

describe('summarize', () => {
  it('reports nothing rather than NaN for an empty window', () => {
    const summary = summarize([]);

    expect(summary.fps).toBe(0);
    expect(summary.meanTotal).toBe(0);
    expect(summary.worstInput).toBeNull();
  });

  it('takes the frame rate from the gaps between frames', () => {
    // Not from a wall clock: the frames may have been produced in a
    // worker, and the timestamp each one carries is the only honest
    // record of when it happened.
    const summary = summarize([sample({ gap: 0 }), sample({ gap: 20 }), sample({ gap: 20 })]);

    expect(summary.fps).toBeCloseTo(50, 5);
  });

  it('keeps the worst of each phase, not the mean', () => {
    // `patches` runs on a small minority of frames. A mean would report
    // it as idle on exactly the frames where it was the cost.
    const summary = summarize([
      sample({ phases: { layout: 1 } }),
      sample({ phases: { layout: 1, patches: 8 } }),
      sample({ phases: { layout: 2 } })
    ]);

    expect(summary.worstPhase.patches).toBe(8);
    expect(summary.worstPhase.layout).toBe(2);
    expect(summary.worstPhase.render).toBe(0);
  });

  it('averages the frame cost and keeps the worst one', () => {
    const summary = summarize([sample({ total: 1 }), sample({ total: 2 }), sample({ total: 9 })]);

    expect(summary.meanTotal).toBeCloseTo(4, 5);
    expect(summary.worstTotal).toBe(9);
  });

  it('ignores the first frame’s missing gap', () => {
    const summary = summarize([sample({ gap: 0 }), sample({ gap: 100 })]);

    expect(summary.worstGap).toBe(100);
  });

  it('reports input latency only from the frames that answered input', () => {
    const summary = summarize([sample(), sample({ input: 40 }), sample()]);

    expect(summary.worstInput).toBe(40);
  });
});

describe('watchDisplay', () => {
  /** A page that is shown a frame when it is told to be. */
  const page = () => {
    let next: FrameRequestCallback | null = null;
    return {
      requestAnimationFrame: (callback: FrameRequestCallback) => {
        next = callback;
        return 1;
      },
      cancelAnimationFrame: () => {
        next = null;
      },
      refresh: (time: number) => next?.(time),
      get asked() {
        return next !== null;
      }
    };
  };

  it('says what the display refreshes at, through a main thread that missed some', () => {
    const view = page();
    const display = watchDisplay(view);
    display.watch(true);
    let time = 0;
    for (let frame = 0; frame < 40; frame++) {
      view.refresh((time += frame % 9 === 8 ? 25 : 1000 / 120));
    }
    expect(display.rate).toBe(120);
  });

  it('asks the page for nothing while nobody is looking, and starts again from nothing', () => {
    const view = page();
    const display = watchDisplay(view);
    expect(view.asked).toBe(false);
    display.watch(true);
    for (let frame = 0; frame < 20; frame++) {
      view.refresh(frame * 16);
    }
    display.watch(false);
    expect(view.asked).toBe(false);
    display.watch(true);
    expect(display.rate).toBeNull();
    expect(watchDisplay(null).rate).toBeNull();
  });
});

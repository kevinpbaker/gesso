import { describe, expect, it } from 'vitest';

import { PanResampler } from './PanResampler';

/**
 * A steady pan at `speed` px/ms from input at `inputHz`, shown on frames
 * at `frameHz`, each event reaching the page `lag` ms after its time:
 * each frame's step over the step a steady pan makes in a frame.
 */
function pan(
  inputHz: number,
  ms: number,
  { speed = 1, frameHz = 120, lag = 0 }: { speed?: number; frameHz?: number; lag?: number } = {}
): { steps: number[]; total: number; sent: number } {
  const resampler = new PanResampler();
  const FRAME = 1000 / frameHz;
  const period = 1000 / inputHz;
  let nextEvent = 0.4;
  let lastEvent = 0;
  let sent = 0;
  let total = 0;
  const steps: number[] = [];
  for (let frame = FRAME; frame < ms + 100; frame += FRAME) {
    while (nextEvent + lag <= frame && nextEvent < ms) {
      const delta = speed * (nextEvent - lastEvent);
      resampler.push(nextEvent, delta, 0);
      sent += delta;
      lastEvent = nextEvent;
      nextEvent += period;
    }
    const { dx } = resampler.take(frame);
    total += dx;
    steps.push(dx / (speed * FRAME));
  }
  return { steps, total, sent };
}

/** The steps of the steady part: past the first frames, while the delay finds its level, and before the end. */
const steady = (steps: number[]): number[] => steps.slice(30, steps.length - 30);

describe('PanResampler', () => {
  it('moves a 60 Hz input on every 120 Hz frame, by the same step', () => {
    const { steps } = pan(60, 1000);
    for (const step of steady(steps)) {
      expect(step).toBeGreaterThan(0.98);
      expect(step).toBeLessThan(1.02);
    }
  });

  it('moves a 125 Hz input by an even step, where as it came one frame in eight moved none or two', () => {
    const { steps } = pan(125, 1000);
    for (const step of steady(steps)) {
      expect(step).toBeGreaterThan(0.95);
      expect(step).toBeLessThan(1.05);
    }
  });

  it('moves a trackpad at 165 Hz on every frame: events 6, 6 and 12 ms apart, 5 ms late', () => {
    // As measured on a Mac trackpad on a 165 Hz display (Chrome and WebKit): one frame in four got no event.
    const { steps } = pan(120, 1000, { frameHz: 165, lag: 5 });
    for (const step of steady(steps)) {
      expect(step).toBeGreaterThan(0.98);
      expect(step).toBeLessThan(1.02);
    }
  });

  it('loses nothing: once the input stops the camera has moved by all of it', () => {
    for (const hz of [60, 90, 120, 125, 144]) {
      for (const lag of [0, 7]) {
        const { total, sent } = pan(hz, 700, { lag });
        expect(total).toBeCloseTo(sent, 6);
      }
    }
  });

  it('takes two deltas at one time as one point', () => {
    const resampler = new PanResampler();
    resampler.push(10, 4, 0);
    resampler.push(10, 6, 2);
    expect(resampler.take(100)).toEqual({ dx: 10, dy: 2 });
    expect(resampler.pending).toBe(false);
  });

  it('gives what is not shown yet at once on a flush, and drops it on a reset', () => {
    const resampler = new PanResampler();
    resampler.push(0, 5, 0);
    resampler.push(8, 5, 0);
    resampler.take(9);
    expect(resampler.pending).toBe(true);
    const shown = resampler.flush();
    expect(resampler.pending).toBe(false);
    expect(shown.dx).toBeGreaterThan(0);

    resampler.push(16, 5, 0);
    resampler.reset();
    expect(resampler.pending).toBe(false);
    expect(resampler.take(100)).toEqual({ dx: 0, dy: 0 });
  });

  it('starts a new gesture after a pause, from where the last ended', () => {
    const resampler = new PanResampler();
    resampler.push(0, 5, 0);
    expect(resampler.take(50).dx).toBe(5);
    resampler.push(500, 3, 0);
    // The first frame after it is less than a gap on: part of the event, not a jump back or ahead.
    const first = resampler.take(504).dx;
    expect(first).toBeGreaterThan(0);
    expect(first).toBeLessThan(3);
    expect(first + resampler.take(600).dx).toBe(3);
  });
});

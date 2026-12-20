import { describe, expect, it } from 'vitest';

import { PanResampler } from './PanResampler';

/**
 * A steady pan at `speed` px/ms from input at `inputHz`, shown on frames
 * at `frameHz`, each event reaching the page `lag` ms after its time:
 * each frame's step over the step a steady pan makes in a frame, and how
 * far behind its frame each frame showed the input, in ms. Frames go on
 * until nothing is pending.
 */
function pan(
  inputHz: number,
  ms: number,
  { speed = 1, frameHz = 120, lag = 0, lead }: { speed?: number; frameHz?: number; lag?: number; lead?: number } = {}
): { steps: number[]; behind: number[]; total: number; sent: number; peak: number } {
  const resampler = new PanResampler(lead === undefined ? {} : { lead });
  const FRAME = 1000 / frameHz;
  const period = 1000 / inputHz;
  let nextEvent = 0.4;
  let lastEvent = 0;
  let sent = 0;
  let total = 0;
  let peak = 0;
  const steps: number[] = [];
  const behind: number[] = [];
  for (let frame = FRAME; frame < ms + 100 || resampler.pending; frame += FRAME) {
    if (frame > ms + 1000) {
      throw new Error('still pending a second after the input stopped');
    }
    while (nextEvent + lag <= frame && nextEvent < ms) {
      const delta = speed * (nextEvent - lastEvent);
      resampler.push(nextEvent, delta, 0);
      sent += delta;
      lastEvent = nextEvent;
      nextEvent += period;
    }
    const { dx } = resampler.take(frame);
    total += dx;
    peak = Math.max(peak, total);
    steps.push(dx / (speed * FRAME));
    // The input reached `total` at 0.4 ms (the first event) plus `total / speed` on.
    behind.push(frame - (0.4 + total / speed));
  }
  return { steps, behind, total, sent, peak };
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
        for (const lead of [0, undefined]) {
          const { total, sent } = pan(hz, 700, { lag, lead });
          expect(total).toBeCloseTo(sent, 6);
        }
      }
    }
  });

  it('shows the input nearer its frame by reading the path on along its line', () => {
    // The trackpad at 165 Hz: the newest event is up to ~13 ms old at a frame, so without a lead the
    // pan is that far behind; with it, about as far as the events come late.
    const middle = (values: number[]): number => [...values].sort((a, b) => a - b)[values.length >> 1]!;
    const held = middle(steady(pan(120, 1000, { frameHz: 165, lag: 5, lead: 0 }).behind));
    const led = middle(steady(pan(120, 1000, { frameHz: 165, lag: 5 }).behind));
    expect(held).toBeGreaterThan(11);
    expect(led).toBeLessThan(held - 7);
    expect(led).toBeGreaterThan(0);
  });

  it('never steps back while the input comes, and eases onto where it stopped dead', () => {
    for (const hz of [60, 120, 125]) {
      const { steps, total, sent, peak } = pan(hz, 700, { frameHz: 165, lag: 3, speed: 1.2 });
      const stop = Math.floor((700 + 3) / (1000 / 165));
      for (const step of steps.slice(0, stop)) {
        expect(step).toBeGreaterThanOrEqual(0);
      }
      // Past the stop by at most the lead's worth of motion, then exactly where the input ended.
      expect(peak - sent).toBeLessThanOrEqual(8 * 1.2 + 1e-6);
      expect(total).toBeCloseTo(sent, 6);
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
    const resampler = new PanResampler({ lead: 0 });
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
    const resampler = new PanResampler({ lead: 0 });
    resampler.push(0, 5, 0);
    expect(resampler.take(50).dx).toBe(5);
    resampler.push(500, 3, 0);
    // The first frame after it is less than a gap on: part of the event, not a jump back or ahead.
    const first = resampler.take(504).dx;
    expect(first).toBeGreaterThan(0);
    expect(first).toBeLessThan(3);
    expect(first + resampler.take(600).dx).toBe(3);
  });

  it('does not ease back off an edge that held what it predicted past a stop', () => {
    // A camera that stops at an edge at 100, panned into it at 1.2 px/ms and stopped dead past it: the
    // prediction runs past the input's end, the edge holds it, and easing back must not move off the edge.
    const resampler = new PanResampler();
    const EDGE = 100;
    const FRAME = 1000 / 120;
    let camera = 0;
    let atEdge = Infinity;
    let nextEvent = 0.4;
    let lastEvent = 0;
    for (let frame = FRAME; frame < 1000; frame += FRAME) {
      while (nextEvent <= frame && nextEvent < 200) {
        resampler.push(nextEvent, 1.2 * (nextEvent - lastEvent), 0);
        lastEvent = nextEvent;
        nextEvent += 1000 / 125;
      }
      const { dx } = resampler.take(frame);
      const moved = Math.min(EDGE, camera + dx) - camera;
      camera += moved;
      resampler.held(dx - moved, 0);
      if (camera === EDGE) {
        atEdge = Math.min(atEdge, frame);
      }
      if (frame > atEdge) {
        expect(camera).toBe(EDGE);
      }
    }
    expect(atEdge).toBeLessThan(200);
    expect(resampler.pending).toBe(false);
  });

  it('still eases back what it showed past a stop short of the edge', () => {
    // The input ends 2 px before the edge; the prediction ran past it, so only the part the edge held is dropped.
    const resampler = new PanResampler();
    resampler.push(0, 10, 0);
    resampler.push(8, 10, 0);
    resampler.push(16, 10, 0);
    const EDGE = 32;
    let camera = 0;
    for (let frame = 16; frame < 400; frame += 1000 / 120) {
      const { dx } = resampler.take(frame);
      const moved = Math.min(EDGE, camera + dx) - camera;
      camera += moved;
      resampler.held(dx - moved, 0);
    }
    expect(camera).toBeCloseTo(30, 6);
  });
});

import { describe, expect, it } from 'vitest';

import { easingFromCss, trackOnWallClock, trackValueAt } from './AnimationTrack';
import { UiClock } from './UiClock';
import { UiKeyframes, UiSpring, UiTween, type AnimatedCell, type UiAnimation } from './UiAnimation';
import { cubicBezier, easings, steps } from './UiEasing';

/** Runs an animation at `rate` Hz from `start`, and checks its track says what its cell says at each frame. */
function agrees(make: (cell: AnimatedCell<number>) => UiAnimation<number>, rate: number, start = 1000): void {
  const cell = { value: 0 };
  const animation = make(cell);
  animation.advance(start);
  const track = animation.describe();
  expect(track).not.toBeNull();
  for (let frame = 1; frame < 120 && !animation.isFinished; frame++) {
    const now = start + (frame * 1000) / rate;
    animation.advance(now);
    expect(trackValueAt(track!, now).value).toBeCloseTo(cell.value, 6);
  }
  expect(trackValueAt(track!, start + 60_000)).toEqual({ value: cell.value, done: true });
}

describe('AnimationTrack', () => {
  it('plays a tween where the worker plays it', () => {
    agrees(
      cell =>
        new UiTween(cell, 1, { duration: 200, easing: easings.standard, delay: 30 }, (a, b, t) => a + (b - a) * t),
      60
    );
  });

  it('plays keyframes where the worker plays them', () => {
    agrees(
      cell =>
        new UiKeyframes(
          cell,
          [
            { at: 0, value: 0 },
            { at: 0.4, value: 1.2, easing: cubicBezier(0.3, 0, 0.6, 1) },
            { at: 1, value: 1 }
          ],
          { duration: 300, easing: easings.linear }
        ),
      60
    );
  });

  it('plays a spring where the worker plays it, at 60 Hz and at 144 Hz', () => {
    const make = (cell: AnimatedCell<number>) =>
      new UiSpring(cell, 1, { spring: { stiffness: 300, damping: 24, mass: 1 }, velocity: 2, restDelta: 0.002 });
    agrees(make, 60);
    agrees(make, 144);
  });

  it('has none for a curve that is only a function, a value that is not a number, or one not begun', () => {
    const cell = { value: 0 };
    const stepped = new UiTween(cell, 1, { duration: 200, easing: steps(4) }, (a, b, t) => a + (b - a) * t);
    stepped.advance(0);
    expect(stepped.describe()).toBeNull();
    expect(new UiTween(cell, 1, { duration: 200 }, (a, b, t) => a + (b - a) * t).describe()).toBeNull();
    const colour = { value: { r: 0 } };
    const tween = new UiTween(colour, { r: 1 }, { duration: 200 }, (a, b, t) => ({ r: a.r + (b.r - a.r) * t }));
    tween.advance(0);
    expect(tween.describe()).toBeNull();
  });

  it('plays a tween on a slowed clock where that clock has it, on the real clock', () => {
    const clock = new UiClock({ speed: 0.25 });
    const cell = { value: 0 };
    const tween = new UiTween(
      cell,
      1,
      { duration: 200, easing: easings.standard, delay: 20 },
      (a, b, t) => a + (b - a) * t
    );
    clock.local(1000);
    tween.advance(clock.local(1000));
    const track = trackOnWallClock(tween.describe()!, clock, time => time + 5000)!;
    expect(track.rate).toBe(0.25);
    for (let real = 1016; real < 2200; real += 16) {
      tween.advance(clock.local(real));
      expect(trackValueAt(track, real + 5000).value).toBeCloseTo(cell.value, 6);
    }
    clock.speed = 0;
    expect(trackOnWallClock(tween.describe()!, clock, time => time)).toBeNull();
  });

  it('reads the curves easingCss names', () => {
    expect(easingFromCss('linear')!(0.25)).toBe(0.25);
    expect(easingFromCss('cubic-bezier(0.2, 0, 0, 1)')!(0.5)).toBeCloseTo(easings.standard(0.5), 9);
    expect(easingFromCss('steps(4)')).toBeNull();
  });
});

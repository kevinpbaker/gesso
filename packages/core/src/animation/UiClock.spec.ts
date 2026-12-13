import { describe, expect, it } from 'vitest';

import { AnimationDriver } from './AnimationDriver';
import { UiSpring, createTween, type AnimatedCell } from './UiAnimation';
import { UiClock } from './UiClock';
import { linear } from './UiEasing';

function cell(initial: number): AnimatedCell<number> {
  let current = initial;
  return {
    get value(): number {
      return current;
    },
    set value(next: number) {
      current = next;
    }
  };
}

/** A 200 ms linear tween from 0 to 100, begun on the driver's first frame at `t0`. */
function started(driver: AnimationDriver, clock: UiClock | null, t0 = 1000): AnimatedCell<number> {
  const width = cell(0);
  driver.start(createTween(width, 100, { duration: 200, easing: linear })!, clock);
  driver.advance(t0);
  return width;
}

describe('UiClock', () => {
  it('runs an animation at its speed: a quarter of real time moves a quarter as far', () => {
    const driver = new AnimationDriver();
    const real = started(driver, null);
    const slow = started(driver, new UiClock({ speed: 0.25 }));

    driver.advance(1100);

    expect(real.value).toBeCloseTo(50, 5);
    expect(slow.value).toBeCloseTo(12.5, 5);
  });

  it('asks for frames in real time, and for none while paused', () => {
    const driver = new AnimationDriver();
    const clock = new UiClock({ speed: 0.5 });
    const width = started(driver, clock);
    expect(driver.nextTickAt(1000)).toBeLessThanOrEqual(1000 + 16);

    clock.speed = 0;
    driver.advance(1100);
    const paused = width.value;
    expect(driver.nextTickAt(1100)).toBeUndefined();
    driver.advance(5000);
    expect(width.value).toBe(paused);

    // On again from where it stood, not from where real time had got to.
    clock.speed = 1;
    driver.advance(5050);
    expect(width.value).toBeCloseTo(paused + 25, 5);
  });

  it('lands everything on a settled clock: at once when it starts there, on the next frame when it settles later', () => {
    const driver = new AnimationDriver();
    const board = started(driver, new UiClock({ settled: true }));
    expect(board.value).toBe(100);
    expect(driver.size).toBe(0);

    const clock = new UiClock();
    const played = started(driver, clock);
    driver.advance(1050);
    expect(played.value).toBeCloseTo(25, 5);
    clock.settled = true;
    expect(driver.nextTickAt(1060)).toBe(1060);
    driver.advance(1060);
    expect(played.value).toBe(100);
    expect(driver.isRunning).toBe(false);
  });

  it('lands a repeating animation too, which reduced motion would leave running', () => {
    const driver = new AnimationDriver();
    driver.setReducedMotion(true);
    const spin = cell(0);
    driver.start(
      createTween(spin, 360, { duration: 1000, easing: linear, repeat: true, reducedMotion: 'keep' })!,
      new UiClock({ settled: true })
    );

    expect(driver.isRunning).toBe(false);
  });

  it('refuses a speed that is not a number of 0 or more', () => {
    expect(() => new UiClock({ speed: -1 })).toThrow(/0 or more/);
    expect(() => new UiClock({ speed: Number.NaN })).toThrow(/0 or more/);
  });

  it('plays a held animation back and forth when paused and moved, as a scrubber does', () => {
    const driver = new AnimationDriver();
    const clock = new UiClock();
    const width = started(driver, clock);
    clock.speed = 0;
    clock.holding = true;
    const from = clock.now;

    clock.seek(from + 100);
    expect(driver.nextTickAt(1000)).toBe(1000);
    driver.advance(1000);
    expect(width.value).toBeCloseTo(50, 5);

    // Past its end: held there, not finished.
    clock.seek(from + 400);
    driver.advance(1000);
    expect(width.value).toBe(100);
    expect(driver.isRunning).toBe(true);

    // Back again, which a finished one could not do.
    clock.seek(from + 50);
    driver.advance(1000);
    expect(width.value).toBeCloseTo(25, 5);
    expect(driver.nextTickAt(1000)).toBeUndefined();

    // Let go, it finishes.
    clock.holding = false;
    clock.speed = 1;
    driver.advance(2000);
    expect(width.value).toBe(100);
    expect(driver.isRunning).toBe(false);
  });

  describe('after: a wait on a clock', () => {
    it("is due in the clock's time: a quarter of the speed waits four times as long in real time", () => {
      const driver = new AnimationDriver();
      const clock = new UiClock({ speed: 0.25 });
      const fired: number[] = [];
      driver.after(100, () => fired.push(1), clock);
      expect(driver.isRunning).toBe(true);
      expect(driver.nextTickAt(1000)).toBe(1000);
      driver.advance(1000);
      expect(driver.nextTickAt(1000)).toBe(1400);
      driver.advance(1200);
      expect(fired).toEqual([]);
      driver.advance(1400);
      expect(fired).toEqual([1]);
      expect(driver.isRunning).toBe(false);
    });

    it('holds while the clock is paused, asking for no frames, and fires when a seek passes it', () => {
      const driver = new AnimationDriver();
      const clock = new UiClock();
      let fired = 0;
      driver.after(500, () => fired++, clock);
      driver.advance(1000);
      clock.speed = 0;
      driver.advance(1100);
      expect(driver.nextTickAt(1100)).toBeUndefined();
      driver.advance(9000);
      expect(fired).toBe(0);
      clock.seek(clock.now + 500);
      expect(driver.nextTickAt(9000)).toBe(9000);
      driver.advance(9000);
      expect(fired).toBe(1);
    });

    it('follows a wait asked for by one that fired from when that one was due, so a seek past both fires both', () => {
      // A toast's 6 s stay, then its drop 700 ms later, set while Play played; then held and seeked to 8 s.
      const driver = new AnimationDriver();
      const clock = new UiClock();
      const fired: string[] = [];
      driver.after(
        6000,
        () => {
          fired.push('stay');
          driver.after(700, () => fired.push('drop'), clock);
        },
        clock
      );
      driver.advance(1000);
      clock.speed = 0;
      driver.advance(2000);
      clock.seek(clock.now + 8000);
      driver.advance(2016);
      expect(fired).toEqual(['stay', 'drop']);
    });

    it('measures a wait the firing one asks for from its due time at speed too, and leaves one not yet due waiting', () => {
      const driver = new AnimationDriver();
      const clock = new UiClock();
      const fired: number[] = [];
      driver.after(100, () => driver.after(500, () => fired.push(2), clock), clock);
      driver.advance(1000);
      // The frame that fires the first is 40 ms late: the second is still due 600 ms after the start.
      driver.advance(1140);
      expect(fired).toEqual([]);
      expect(driver.waitsOn(clock)).toBe(1600);
      driver.advance(1600);
      expect(fired).toEqual([2]);
    });

    it('says when the last wait on a clock is due, in its time, and none once it has fired', () => {
      const driver = new AnimationDriver();
      const clock = new UiClock();
      driver.after(3000, () => {}, clock);
      driver.after(500, () => {}, clock);
      driver.advance(1000);
      expect(driver.waitsOn(clock)).toBe(4000);
      expect(driver.waitsOn(new UiClock())).toBeNull();
      driver.advance(4000);
      expect(driver.waitsOn(clock)).toBeNull();
    });

    it("leaves out an exit's fallback, which the design does not wait on", () => {
      const driver = new AnimationDriver();
      const clock = new UiClock();
      driver.after(2000, () => {}, clock, true);
      driver.advance(0);
      expect(driver.waitsOn(clock)).toBeNull();
      driver.after(300, () => {}, clock);
      expect(driver.waitsOn(clock)).toBe(300);
    });

    it("never fires on a settled clock: a board's open toast stays open", () => {
      const driver = new AnimationDriver();
      let fired = 0;
      driver.after(100, () => fired++, new UiClock({ settled: true }));
      driver.advance(1000);
      driver.advance(60_000);
      expect(fired).toBe(0);
      expect(driver.isRunning).toBe(false);
    });

    it('can be called off, and is gone with everything else on stopAll', () => {
      const driver = new AnimationDriver();
      const clock = new UiClock();
      let fired = 0;
      const cancel = driver.after(100, () => fired++, clock);
      driver.advance(1000);
      cancel();
      driver.after(100, () => fired++, clock);
      driver.stopAll();
      driver.advance(2000);
      expect(fired).toBe(0);
      expect(driver.isRunning).toBe(false);
    });

    it('wakes an idle driver, as a first animation does', () => {
      const driver = new AnimationDriver();
      let woken = 0;
      driver.setWakeListener(() => woken++);
      driver.after(100, () => {}, new UiClock());
      expect(woken).toBe(1);
    });
  });

  describe('scrubbing on a holding clock', () => {
    it('runs a spring back the way it came, and forward again to the same place', () => {
      const driver = new AnimationDriver();
      const clock = new UiClock();
      const x = cell(0);
      driver.start(new UiSpring(x, 100, { spring: { stiffness: 170, damping: 26, mass: 1 } }), clock);
      driver.advance(1000);
      clock.speed = 0;
      clock.holding = true;
      const at = (ms: number): number => {
        clock.seek(1000 + ms);
        driver.advance(5000);
        return x.value;
      };
      const forward = [at(50), at(150), at(400)];
      expect(forward[0]).toBeGreaterThan(0);
      expect(forward[2]).toBeGreaterThan(forward[1]!);
      // Back to the start, then forward again: the same values.
      expect(at(0)).toBe(0);
      expect(at(150)).toBeCloseTo(forward[1]!, 6);
      expect(at(50)).toBeCloseTo(forward[0]!, 6);
      // Far past its rest, and back from there.
      expect(at(5000)).toBe(100);
      expect(at(150)).toBeCloseTo(forward[1]!, 6);
    });

    it('shows where a delayed entrance starts when moved back into its delay', () => {
      const driver = new AnimationDriver();
      const clock = new UiClock();
      const opacity = cell(0);
      driver.start(createTween(opacity, 1, { duration: 200, easing: linear, delay: 100 })!, clock);
      driver.advance(1000);
      clock.speed = 0;
      clock.holding = true;
      clock.seek(1250);
      driver.advance(5000);
      expect(opacity.value).toBeCloseTo(0.75, 5);
      clock.seek(1050);
      driver.advance(5000);
      expect(opacity.value).toBe(0);
    });

    it('knows when the last animation on a clock ends: delays and springs included, loops left out', () => {
      const driver = new AnimationDriver();
      const clock = new UiClock();
      driver.start(createTween(cell(0), 1, { duration: 200, easing: linear, delay: 300 })!, clock);
      driver.start(createTween(cell(0), 1, { duration: 100, easing: linear, repeat: true })!, clock);
      driver.advance(1000);
      expect(driver.endsOn(clock)).toBe(1500);
      driver.start(new UiSpring(cell(0), 100, { spring: { stiffness: 100, damping: 5, mass: 1 } }), clock);
      driver.advance(1000);
      expect(driver.endsOn(clock)).toBeGreaterThan(2000);
      expect(driver.endsOn(new UiClock())).toBeNull();
    });
  });
});

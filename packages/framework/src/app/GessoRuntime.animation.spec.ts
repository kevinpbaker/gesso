import { describe, expect, it, vi } from 'vitest';
import { map } from 'rxjs';

import {
  Box,
  Column,
  ScrollView,
  type UiNode,
  UiEnvironmentKeys,
  defineModifier,
  defineMotion,
  fade,
  linear,
  motion,
  provided,
  spring,
  toward,
  tween,
  animateLayout,
  darkTheme,
  lightTheme,
  percent,
  rgb8,
  type UiColor,
  type UiColorValue,
  type UiLength,
  type UiTheme
} from 'gesso-core';
import { interpolateColor } from 'gesso-core/internal';
import { internalState } from '../InternalState';
import { AnimationService } from './AnimationService';
import { InspectionService } from './InspectionService';
import { mountRuntime } from './RuntimeTestUtils';

/**
 * F4's `ticks` phase, and the one claim a spec of an animation can
 * usefully make.
 *
 * The structure tier recorded the shape of the bug a spec cannot catch:
 * one that synthesises the event a component asks for cannot tell you
 * the component asks for the wrong event. The animation analogue is a
 * spec that advances a clock by exactly the duration and asserts the
 * end value — it proves the arithmetic, which `UiAnimation.spec.ts`
 * already does, and says nothing about whether frames arrive at all.
 *
 * So what is asserted here is **arrival**: that a running animation
 * keeps arming frames on an otherwise idle app, and that an idle one
 * arms none. The manual clock makes that observable — `isPending` is
 * literally "a frame has been asked for" — and it is the thing the
 * scheduler's dirty-set contract does not give for free.
 */
describe('the ticks phase', () => {
  it('keeps frames coming by itself while something is animating', () => {
    const opacity = internalState(0);
    const mounted = mountRuntime(Column({}, Box({ width: 20, height: 20, opacity })));
    // Drain whatever the first build asked for, so what follows is an
    // app with nothing dirty and nothing pending.
    let time = 0;
    while (mounted.clock.isPending) {
      time += 16;
      mounted.clock.tick(time);
    }
    expect(mounted.clock.isPending).toBe(false);

    mounted.runtime.services.get(AnimationService).animate(opacity, 1, { duration: 200, easing: linear });

    // Starting it armed a frame, with nothing marked dirty by anyone.
    expect(mounted.clock.isPending).toBe(true);

    let frames = 0;
    while (mounted.clock.isPending && frames < 200) {
      time += 16;
      frames++;
      mounted.clock.tick(time);
    }

    expect(opacity.value).toBe(1);
    // Roughly 200 ms at 16 ms a frame, and then it stopped asking.
    expect(frames).toBeGreaterThan(8);
    expect(frames).toBeLessThan(20);
    expect(mounted.clock.isPending).toBe(false);
  });

  it('reports 0 on a frame with nothing running, and arms nothing', () => {
    const mounted = mountRuntime(Column({}, Box({ width: 20, height: 20 })));
    let time = 0;
    while (mounted.clock.isPending) {
      time += 16;
      mounted.clock.tick(time);
    }
    expect(mounted.frames.length).toBeGreaterThan(0);
    for (const metrics of mounted.frames) {
      expect(metrics.phases.ticks).toBe(0);
    }
    expect(mounted.clock.isPending).toBe(false);
  });

  it('waits out an animation that does not want every frame', () => {
    vi.useFakeTimers();
    try {
      const step = internalState(0);
      const mounted = mountRuntime(Column({}, Box({ width: 20, height: 20, opacity: step })));
      let time = 0;
      while (mounted.clock.isPending) {
        time += 16;
        mounted.clock.tick(time);
      }
      mounted.runtime.services
        .get(AnimationService)
        .animate(step, 1, { duration: 800, easing: linear, stepMs: 100, repeat: true });
      mounted.clock.tick((time += 16));

      // The first tick has happened and the next is 100 ms away, so
      // the runtime is on a timer rather than holding a frame open.
      expect(mounted.clock.isPending).toBe(false);
      vi.advanceTimersByTime(100);
      expect(mounted.clock.isPending).toBe(true);
    } finally {
      vi.useRealTimers();
    }
  });
});

describe('a declared transition', () => {
  function firstBox(root: UiNode | null): UiNode {
    const child = root?.firstChild;
    if (child == null) {
      throw new Error('no child');
    }
    return child;
  }

  it('turns a write into a movement, and passes through the values between', () => {
    const opacity = internalState(1);
    let node: UiNode | null = null;
    const mounted = mountRuntime(
      Column(
        { ref: (n: UiNode | null) => (node = n) },
        Box({ width: 20, height: 20, opacity, transition: { opacity: tween(200, { easing: linear }) } })
      )
    );
    let time = 0;
    while (mounted.clock.isPending) {
      time += 16;
      mounted.clock.tick(time);
    }
    const box = firstBox(node);
    expect(box.properties.get('opacity')).toBe(1);

    opacity.value = 0;
    // The write did not land; it became a target.
    expect(box.properties.get('opacity')).toBe(1);

    const seen: number[] = [];
    while (mounted.clock.isPending && seen.length < 100) {
      time += 16;
      mounted.clock.tick(time);
      seen.push(box.properties.get('opacity') as number);
    }
    expect(seen.at(-1)).toBe(0);
    expect(seen.some(value => value > 0 && value < 1)).toBe(true);
  });

  it('holds the old value for its delay, then moves, as transition-delay does', () => {
    vi.useFakeTimers();
    try {
      const opacity = internalState(1);
      let node: UiNode | null = null;
      const mounted = mountRuntime(
        Column(
          { ref: (n: UiNode | null) => (node = n) },
          Box({ width: 20, height: 20, opacity, transition: { opacity: tween(100, { easing: linear, delay: 200 }) } })
        )
      );
      let time = 0;
      while (mounted.clock.isPending) {
        time += 16;
        mounted.clock.tick(time);
      }
      const box = firstBox(node);
      opacity.value = 0;
      const start = time;
      const seen: [number, number][] = [];
      // Every 16 ms for 400. Through the delay the runtime sleeps on a timer, asking for no frame until it ends.
      while (time - start < 400) {
        time += 16;
        vi.advanceTimersByTime(16);
        if (mounted.clock.isPending) {
          mounted.clock.tick(time);
        }
        seen.push([time - start, box.properties.get('opacity') as number]);
      }
      // Still 1 through the delay; between after it; 0 by its end, 300 ms on.
      expect(seen.filter(([at]) => at < 190).every(([, value]) => value === 1)).toBe(true);
      expect(seen.some(([at, value]) => at > 200 && value > 0 && value < 1)).toBe(true);
      expect(seen.find(([, value]) => value === 0)![0]).toBeLessThan(340);
    } finally {
      vi.useRealTimers();
    }
  });

  it('fades a colour in from none and out to none, as CSS has an absent background-color transparent', () => {
    const on = internalState(false);
    let node: UiNode | null = null;
    const red = rgb8(255, 0, 0);
    const mounted = mountRuntime(
      Column(
        { ref: (n: UiNode | null) => (node = n) },
        Box({
          width: 20,
          height: 20,
          backgroundColor: on.pipe(map(value => (value ? red : undefined))),
          transition: { backgroundColor: tween(100, { easing: linear }) }
        })
      )
    );
    let time = 0;
    while (mounted.clock.isPending) {
      time += 16;
      mounted.clock.tick(time);
    }
    const box = firstBox(node);
    // Its first value, none, is not a change: nothing moves until it does.
    expect(box.properties.has('backgroundColor')).toBe(false);
    const fill = () => box.properties.get('backgroundColor') as UiColor | undefined;
    const play = () => {
      const seen: (UiColor | undefined)[] = [];
      while (mounted.clock.isPending) {
        time += 16;
        mounted.clock.tick(time);
        seen.push(fill());
      }
      return seen;
    };
    on.value = true;
    const into = play();
    // Red all along, its alpha rising: no grey or black on the way.
    const between = into.filter(each => each !== undefined && each.a > 0 && each.a < 1) as UiColor[];
    expect(between.length).toBeGreaterThan(2);
    expect(between.every(each => each.r === red.r && each.g === red.g && each.b === red.b)).toBe(true);
    expect(fill()).toEqual(red);
    on.value = false;
    const out = play();
    expect(out.some(each => each !== undefined && each.a > 0 && each.a < 1)).toBe(true);
    // Gone at the end, as it was before: not a transparent colour left behind.
    expect(box.properties.has('backgroundColor')).toBe(false);
  });

  it('chooses a transition by where the value goes, as CSS takes the one of the state it goes into', () => {
    vi.useFakeTimers();
    try {
      const on = internalState(false);
      let node: UiNode | null = null;
      const red = rgb8(255, 0, 0);
      const mounted = mountRuntime(
        Column(
          { ref: (n: UiNode | null) => (node = n) },
          Box({
            width: 20,
            height: 20,
            backgroundColor: on.pipe(map(value => (value ? red : undefined))),
            // In after a delay when voted; out at once when undone.
            transition: {
              backgroundColor: toward(to => (to === undefined ? null : tween(100, { easing: linear, delay: 100 })))
            }
          })
        )
      );
      let time = 0;
      const frames = (ms: number) => {
        const seen: [number, UiColor | undefined][] = [];
        const start = time;
        while (time - start < ms) {
          time += 16;
          vi.advanceTimersByTime(16);
          if (mounted.clock.isPending) {
            mounted.clock.tick(time);
          }
          seen.push([time - start, firstBox(node).properties.get('backgroundColor') as UiColor | undefined]);
        }
        return seen;
      };
      frames(100);
      on.value = true;
      const into = frames(300);
      expect(into.filter(([at]) => at < 90).every(([, fill]) => fill === undefined || fill.a === 0)).toBe(true);
      expect(into.some(([at, fill]) => at > 100 && fill !== undefined && fill.a > 0 && fill.a < 1)).toBe(true);
      expect(firstBox(node).properties.get('backgroundColor')).toEqual(red);
      on.value = false;
      // Gone on the write, with no frame.
      expect(firstBox(node).properties.get('backgroundColor')).toBeUndefined();
    } finally {
      vi.useRealTimers();
    }
  });

  /** Frames until nothing more is asked for, or `until` ms; the values `read` saw on each. */
  function run(
    mounted: ReturnType<typeof mountRuntime>,
    from: number,
    read: () => unknown,
    until = 5000
  ): { time: number; seen: unknown[] } {
    let time = from;
    const seen: unknown[] = [];
    while (mounted.clock.isPending && time < from + until) {
      time += 16;
      mounted.clock.tick(time);
      seen.push(read());
    }
    return { time, seen };
  }

  it('moves what a modifier draws over the element too, as a press eases in and back out', () => {
    // A press as `interactive` writes one: an override over the element's own value.
    let press!: (down: boolean) => void;
    const pressing = defineModifier<void>({
      name: 'specPress',
      attach(host) {
        press = down => (down ? host.set('opacity', 0.5) : host.clear('opacity'));
      }
    });
    let node: UiNode | null = null;
    const mounted = mountRuntime(
      Column(
        { ref: (n: UiNode | null) => (node = n) },
        Box({
          width: 20,
          height: 20,
          opacity: 1,
          modifiers: [pressing()],
          transition: { opacity: tween(200, { easing: linear }) }
        })
      )
    );
    const { time } = run(mounted, 0, () => null);
    const box = firstBox(node);

    press(true);
    expect(box.properties.get('opacity')).toBe(1);
    const down = run(mounted, time, () => box.properties.get('opacity'));
    expect(down.seen.at(-1)).toBe(0.5);
    expect(down.seen.some(value => (value as number) > 0.5 && (value as number) < 1)).toBe(true);

    press(false);
    const up = run(mounted, down.time, () => box.properties.get('opacity'));
    expect(up.seen.at(-1)).toBe(1);
    expect(up.seen.some(value => (value as number) > 0.5 && (value as number) < 1)).toBe(true);
  });

  it('draws a preview at once both ways, past the transition, to keep up with a drag', () => {
    let node: UiNode | null = null;
    const mounted = mountRuntime(
      Column({ ref: (n: UiNode | null) => (node = n) }, Box({ width: 100, height: 20, transition: { width: 500 } }))
    );
    run(mounted, 0, () => null);
    const box = firstBox(node);
    const inspection = mounted.runtime.services.get(InspectionService);

    inspection.preview(box, 'width', 160);
    expect(box.properties.get('width')).toBe(160);
    inspection.endPreview(box, 'width');
    expect(box.properties.get('width')).toBe(100);
  });

  it('does not chase a motion state on the same node: the entrance is the movement', () => {
    let node: UiNode | null = null;
    const mounted = mountRuntime(
      Column(
        { ref: (n: UiNode | null) => (node = n) },
        Box({
          width: 20,
          height: 20,
          opacity: 1,
          modifiers: [motion({ initial: fade, duration: 100 })],
          transition: { opacity: 2000 }
        })
      )
    );
    run(mounted, 0, () => null, 600);

    // At rest by the entrance's 100 ms, not still easing towards each of its frames for two seconds.
    expect(firstBox(node).properties.get('opacity')).toBe(1);
    expect(mounted.clock.isPending).toBe(false);
  });

  it('takes a duration by name, as the motion where it is drawn has it, or the app’s', () => {
    // `fast` made a full second long, on a straight line, so halfway is easy to see.
    const slowFast = defineMotion({ durations: { fast: 1000 }, easings: { standard: linear } });
    const opacityOf = (provide: boolean) => {
      const opacity = internalState(1);
      let node: UiNode | null = null;
      const mounted = mountRuntime(
        Column(
          {
            ref: (n: UiNode | null) => (node = n),
            provide: provide ? [provided(UiEnvironmentKeys.motion, slowFast)] : undefined
          },
          Box({ width: 20, height: 20, opacity, transition: { opacity: 'fast' } })
        )
      );
      if (!provide) {
        mounted.runtime.services.get(AnimationService).setMotion(slowFast);
      }
      const { time } = run(mounted, 0, () => null);
      opacity.value = 0;
      mounted.clock.tick(time + 16);
      mounted.clock.tick(time + 516);
      return firstBox(node).properties.get('opacity') as number;
    };

    expect(opacityOf(true)).toBeCloseTo(0.5, 1);
    expect(opacityOf(false)).toBeCloseTo(0.5, 1);
  });

  it('resolves a motion state’s duration by name where it is drawn too', () => {
    let node: UiNode | null = null;
    const mounted = mountRuntime(
      Column(
        {
          ref: (n: UiNode | null) => (node = n),
          provide: [
            provided(
              UiEnvironmentKeys.motion,
              defineMotion({ durations: { slow: 1000 }, easings: { standard: linear } })
            )
          ]
        },
        Box({ width: 20, height: 20, modifiers: [motion({ initial: fade, duration: 'slow' })] })
      )
    );
    mounted.clock.tick(16);
    mounted.clock.tick(516);

    expect(firstBox(node).properties.get('opacity')).toBeCloseTo(0.5, 1);
  });

  it('a bare number is a duration in milliseconds', () => {
    let node: UiNode | null = null;
    const width = internalState(100);
    const mounted = mountRuntime(
      Column({ ref: (n: UiNode | null) => (node = n) }, Box({ width, height: 20, transition: { width: 100 } }))
    );
    let time = 0;
    while (mounted.clock.isPending) {
      time += 16;
      mounted.clock.tick(time);
    }
    width.value = 200;
    expect(firstBox(node).properties.get('width')).toBe(100);
    while (mounted.clock.isPending && time < 5000) {
      time += 16;
      mounted.clock.tick(time);
    }
    expect(firstBox(node).properties.get('width')).toBe(200);
  });

  it("a node's first value is not a change, so nothing animates into view", () => {
    let node: UiNode | null = null;
    mountRuntime(
      Column(
        { ref: (n: UiNode | null) => (node = n) },
        Box({ width: 20, height: 20, opacity: 0.5, transition: { opacity: 200 } })
      )
    );
    expect(firstBox(node).properties.get('opacity')).toBe(0.5);
  });

  it('sent back to where it started before a frame moved it, stops there rather than going on', () => {
    // A fade told on and, before it moved, off again: a list that measured
    // more below for one frame. Off is where it already is, so nothing
    // moves, and the movement on must not go on without it.
    const opacity = internalState(0);
    let node: UiNode | null = null;
    const mounted = mountRuntime(
      Column(
        { ref: (n: UiNode | null) => (node = n) },
        Box({ width: 20, height: 20, opacity, transition: { opacity: tween(200, { easing: linear }) } })
      )
    );
    let time = 0;
    while (mounted.clock.isPending) {
      time += 16;
      mounted.clock.tick(time);
    }
    const box = firstBox(node);
    opacity.value = 1;
    opacity.value = 0;
    const seen: number[] = [box.properties.get('opacity') as number];
    while (mounted.clock.isPending && seen.length < 30) {
      time += 16;
      mounted.clock.tick(time);
      seen.push(box.properties.get('opacity') as number);
    }
    expect(seen).toEqual(seen.map(() => 0));
  });

  it('re-emitting the same target does not restart it', () => {
    const opacity = internalState(1);
    let node: UiNode | null = null;
    const mounted = mountRuntime(
      Column(
        { ref: (n: UiNode | null) => (node = n) },
        Box({ width: 20, height: 20, opacity, transition: { opacity: spring('gentle') } })
      )
    );
    let time = 0;
    while (mounted.clock.isPending) {
      time += 16;
      mounted.clock.tick(time);
    }
    opacity.value = 0;
    for (let i = 0; i < 4; i++) {
      time += 16;
      mounted.clock.tick(time);
    }
    const midway = firstBox(node).properties.get('opacity') as number;
    // A spring told again where it is already going keeps its velocity
    // rather than starting over from where it has got to.
    opacity.value = 0;
    time += 16;
    mounted.clock.tick(time);
    expect(firstBox(node).properties.get('opacity') as number).toBeLessThan(midway);
  });

  it('writes a value it cannot blend directly, and says so once', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    try {
      const width = internalState<UiLength>(20);
      let node: UiNode | null = null;
      mountRuntime(
        Column({ ref: (n: UiNode | null) => (node = n) }, Box({ width, height: 20, transition: { width: 200 } }))
      );
      width.value = percent(50);
      expect(firstBox(node).properties.get('width')).toEqual(percent(50));
      expect(warn).toHaveBeenCalledOnce();
    } finally {
      warn.mockRestore();
    }
  });

  it('rejects a transition naming something that is not a property', () => {
    // The type system rejects it too — `transition` is keyed by the
    // registry — so the cast is what an untyped caller would hit.
    expect(() => mountRuntime(Column({}, Box({ width: 10, transition: { opacty: 200 } as never })))).toThrow(
      /not a UI property/
    );
  });

  it('cancels what is in flight when the node leaves the tree', () => {
    const opacity = internalState(1);
    const shown = internalState(true);
    const mounted = mountRuntime(
      Column(
        {},
        shown.pipe(
          map(visible =>
            visible
              ? [Box({ width: 20, height: 20, opacity, transition: { opacity: tween(400, { easing: linear }) } })]
              : []
          )
        )
      )
    );
    let time = 0;
    while (mounted.clock.isPending) {
      time += 16;
      mounted.clock.tick(time);
    }
    opacity.value = 0;
    time += 16;
    mounted.clock.tick(time);

    shown.value = false;
    // The animation is gone with its node: nothing keeps asking for
    // frames, which is the leak a held animation causes.
    let frames = 0;
    while (mounted.clock.isPending && frames < 10) {
      time += 16;
      frames++;
      mounted.clock.tick(time);
    }
    expect(mounted.clock.isPending).toBe(false);
  });
});

/**
 * A colour written as a name is resolved where it is painted, against
 * the node's theme, so the transition resolves it there too: each end
 * is looked up on every frame, the frames between are `UiColor`s, and
 * the last frame is the name again, so the colour at rest still follows
 * the theme.
 */
describe('a declared transition on a colour written as a name', () => {
  const pillGreen = rgb8(145, 255, 204);
  /** A theme with a name of its own, as an app's brand palette adds one. */
  const brand = { ...darkTheme, colors: { ...darkTheme.colors, pillGreen } } as UiTheme;

  function mountColor(
    property: 'backgroundColor' | 'color' | 'borderColor',
    start: UiColorValue,
    theme: UiTheme | ReturnType<typeof internalState<UiTheme>> = lightTheme
  ) {
    const value = internalState<UiColorValue>(start);
    let root: UiNode | null = null;
    const mounted = mountRuntime(
      Column(
        { theme, ref: (n: UiNode | null) => (root = n) },
        Box({ width: 20, height: 20, [property]: value, transition: { [property]: tween(200, { easing: linear }) } })
      )
    );
    let time = 0;
    while (mounted.clock.isPending) {
      time += 16;
      mounted.clock.tick(time);
    }
    const box = root!.firstChild!;
    return {
      value,
      box,
      mounted,
      /** Advances the clock to `ms` after now and returns what is drawn. */
      at(ms: number): unknown {
        time += ms;
        mounted.clock.tick(time);
        return box.properties.get(property);
      },
      settle(): unknown {
        let frames = 0;
        while (mounted.clock.isPending && frames < 100) {
          time += 16;
          frames++;
          mounted.clock.tick(time);
        }
        return box.properties.get(property);
      }
    };
  }

  function expectColor(actual: unknown, expected: UiColor): void {
    const color = actual as UiColor;
    expect(color.r).toBeCloseTo(expected.r, 5);
    expect(color.g).toBeCloseTo(expected.g, 5);
    expect(color.b).toBeCloseTo(expected.b, 5);
    expect(color.a).toBeCloseTo(expected.a, 5);
  }

  /** How far a linear 200 ms tween has got after its first frame and `ms` more. */
  function progressOf(first: UiColor, last: UiColor, drawn: UiColor): number {
    return (drawn.g - first.g) / (last.g - first.g);
  }

  it('blends one palette name into another, and comes to rest on the name', () => {
    const { value, at, settle } = mountColor('backgroundColor', 'surface');
    value.value = 'controlAccent';
    at(16);
    const midway = at(84) as UiColor;
    expect(typeof midway).toBe('object');
    const t = progressOf(lightTheme.colors.surface, lightTheme.colors.controlAccent, midway);
    expect(t).toBeGreaterThan(0.2);
    expect(t).toBeLessThan(0.8);
    expectColor(midway, interpolateColor(lightTheme.colors.surface, lightTheme.colors.controlAccent, t));
    expect(settle()).toBe('controlAccent');
  });

  it("resolves a name against the node's own theme, one of its own included", () => {
    const { value, at, settle } = mountColor('color', 'white', brand);
    value.value = 'pillGreen';
    at(16);
    const midway = at(84) as UiColor;
    const white = { r: 1, g: 1, b: 1, a: 1 };
    // `g` is 1 at both ends, so the progress is read from red.
    const t = (midway.r - white.r) / (pillGreen.r - white.r);
    expect(t).toBeGreaterThan(0.2);
    expect(t).toBeLessThan(0.8);
    expectColor(midway, interpolateColor(white, pillGreen, t));
    expect(settle()).toBe('pillGreen');
  });

  it('blends a name into a UiColor, and a UiColor into a name', () => {
    const red = { r: 1, g: 0, b: 0, a: 1 };
    const there = mountColor('borderColor', 'controlAccent');
    there.value.value = red;
    there.at(16);
    const out = there.at(84) as UiColor;
    expect(out.r).toBeGreaterThan(lightTheme.colors.controlAccent.r);
    expect(out.r).toBeLessThan(1);
    expect(there.settle()).toEqual(red);

    const back = mountColor('borderColor', red);
    back.value.value = 'controlAccent';
    back.at(16);
    const home = back.at(84) as UiColor;
    expect(home.r).toBeLessThan(1);
    expect(home.r).toBeGreaterThan(lightTheme.colors.controlAccent.r);
    expect(back.settle()).toBe('controlAccent');
  });

  it('blends CSS colour text, and turns back from where it got to', () => {
    const { value, at, settle } = mountColor('backgroundColor', '#ffffff');
    value.value = '#000000';
    at(16);
    const midway = at(84) as UiColor;
    expect(midway.r).toBeGreaterThan(0);
    expect(midway.r).toBeLessThan(1);
    // Sent back before it arrived: from the colour drawn, not from black.
    value.value = '#ffffff';
    const turned = at(16) as UiColor;
    expect(turned.r).toBeGreaterThanOrEqual(midway.r);
    expect(turned.r).toBeLessThan(1);
    expect(settle()).toBe('#ffffff');
  });

  it('follows a theme that changes while it runs, and rests in the new one', () => {
    const theme = internalState<UiTheme>(lightTheme);
    const { value, at, settle } = mountColor('backgroundColor', 'surface', theme);
    value.value = 'controlAccent';
    at(16);
    at(50);
    theme.value = darkTheme;
    // The frame the theme arrives on samples before it rebuilds the
    // environment, so it is the next frame that draws the new theme.
    at(16);
    const after = at(18) as UiColor;
    // Both ends are the dark theme's now: the frame is on the line
    // between them, not between the light ones.
    const t = progressOf(darkTheme.colors.surface, darkTheme.colors.controlAccent, after);
    expect(t).toBeGreaterThan(0.2);
    expect(t).toBeLessThan(0.8);
    expectColor(after, interpolateColor(darkTheme.colors.surface, darkTheme.colors.controlAccent, t));
    expect(settle()).toBe('controlAccent');
  });

  it('arrives at once under reduced motion, as the name', () => {
    const { value, box, mounted } = mountColor('backgroundColor', 'surface');
    mounted.runtime.setReducedMotion(true);
    value.value = 'controlAccent';
    expect(box.properties.get('backgroundColor')).toBe('controlAccent');
  });

  it('writes a name that names nothing directly', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    try {
      const { value, box } = mountColor('backgroundColor', 'surface');
      value.value = 'notAColour';
      expect(box.properties.get('backgroundColor')).toBe('notAColour');
    } finally {
      warn.mockRestore();
    }
  });
});

/** The translation a FLIP wrote, or zeroes when it wrote nothing. */
function translationOf(node: UiNode): { x: number; y: number } {
  const transform = node.properties.get('transform') as { translateX?: number; translateY?: number } | undefined;
  return { x: transform?.translateX ?? 0, y: transform?.translateY ?? 0 };
}

describe('animateLayout', () => {
  /** Stable per-id ref callbacks, so each one fires once. */
  function refs(into: Map<number, UiNode>): (id: number) => (node: UiNode | null) => void {
    const made = new Map<number, (node: UiNode | null) => void>();
    return id => {
      let fn = made.get(id);
      if (fn === undefined) {
        fn = (node: UiNode | null) => {
          if (node !== null) {
            into.set(id, node);
          }
        };
        made.set(id, fn);
      }
      return fn;
    };
  }

  it('offsets a reordered node back to where it was and springs it home', () => {
    const seen = new Map<number, UiNode>();
    const ref = refs(seen);
    const order = internalState([0, 1, 2]);
    const mounted = mountRuntime(
      Column(
        { width: 200, height: 300 },
        order.pipe(
          map(ids =>
            ids.map(id => Box({ key: id, ref: ref(id), width: 20, height: 40, modifiers: [animateLayout(undefined)] }))
          )
        )
      )
    );
    let time = 0;
    while (mounted.clock.isPending) {
      time += 16;
      mounted.clock.tick(time);
    }
    expect(seen.get(2)!.properties.has('transform')).toBe(false);

    order.value = [2, 0, 1];
    time += 16;
    mounted.clock.tick(time);

    // Both are drawn where they were, not where layout has put them —
    // through the transform's translation, which is paint-only, so the
    // node is offset without the layout engine running for it.
    expect(translationOf(seen.get(2)!).y).toBeCloseTo(80, 3);
    expect(translationOf(seen.get(0)!).y).toBeCloseTo(-40, 3);
    // And not by moving it in the flow, which is what it used to do.
    expect(seen.get(2)!.properties.has('top')).toBe(false);
    expect(seen.get(2)!.properties.has('position')).toBe(false);

    let frames = 0;
    while (mounted.clock.isPending && frames < 300) {
      time += 16;
      frames++;
      mounted.clock.tick(time);
    }
    // Home, and the override handed back rather than left at identity.
    expect(seen.get(2)!.properties.has('transform')).toBe(false);
    expect(frames).toBeGreaterThan(4);
  });

  it("takes a tween by the design's names, as motion() does, resolved where it is drawn", () => {
    const seen = new Map<number, UiNode>();
    const ref = refs(seen);
    const order = internalState([0, 1]);
    const slow = defineMotion({ durations: { slow: 1000 }, easings: { standard: linear } });
    const mounted = mountRuntime(
      Column(
        { width: 200, height: 300, provide: [provided(UiEnvironmentKeys.motion, slow)] },
        order.pipe(
          map(ids =>
            ids.map(id =>
              Box({
                key: id,
                ref: ref(id),
                width: 20,
                height: 40,
                modifiers: [animateLayout({ duration: 'slow', easing: 'standard' })]
              })
            )
          )
        )
      )
    );
    let time = 0;
    while (mounted.clock.isPending) {
      time += 16;
      mounted.clock.tick(time);
    }
    order.value = [1, 0];
    time += 16;
    mounted.clock.tick(time);
    expect(translationOf(seen.get(1)!).y).toBeCloseTo(40, 3);
    // Halfway through `slow`, made a second on a straight line: halfway home.
    mounted.clock.tick(time + 16);
    mounted.clock.tick(time + 516);
    expect(translationOf(seen.get(1)!).y).toBeCloseTo(20, 0);
  });

  it('follows a neighbour that grows instead of being held still', () => {
    // The bug the browser found on the example's first click: the card
    // above expands, and the card below — pinned by its own FLIP while
    // the layout moved under it every frame — was grown straight over.
    // Nothing changed places here, so nothing should be animated.
    const height = internalState(40);
    let below: UiNode | null = null;
    const mounted = mountRuntime(
      Column(
        { width: 200, height: 300 },
        Box({ width: 20, height }),
        Box({ ref: (n: UiNode | null) => (below = n), width: 20, height: 40, modifiers: [animateLayout(undefined)] })
      )
    );
    let time = 0;
    while (mounted.clock.isPending) {
      time += 16;
      mounted.clock.tick(time);
    }

    for (const next of [50, 60, 70, 80]) {
      height.value = next;
      time += 16;
      mounted.clock.tick(time);
      expect(below!.properties.has('transform')).toBe(false);
    }
    // And no frames are being asked for on its behalf.
    expect(mounted.clock.isPending).toBe(false);
  });
});

describe('animateLayout with height', () => {
  it('opens a clip from none to what its content takes, and shuts it, as grid-template-rows 0fr to 1fr does', () => {
    const open = internalState(false);
    let clip: UiNode | null = null;
    const mounted = mountRuntime(
      Column(
        { width: 200, height: 300 },
        Column(
          {
            ref: (n: UiNode | null) => (clip = n),
            width: 200,
            overflow: 'hidden',
            modifiers: [animateLayout({ height: true, duration: 160, easing: linear })]
          },
          open.pipe(map(on => (on ? [Box({ key: 'form', width: 200, height: 120 })] : [])))
        )
      )
    );
    const height = () => mounted.runtime.debugLayoutBox(clip!).height;
    const play = () => {
      const seen: number[] = [];
      for (let at = 0; at < 30 && (mounted.clock.isPending || seen.length === 0); at++) {
        mounted.frame();
        seen.push(height());
      }
      return seen;
    };
    play();
    expect(height()).toBe(0);
    open.value = true;
    const opening = play();
    // On its way, not there on the first frame.
    expect(opening[0]).toBeLessThan(60);
    expect(opening.some(each => each > 20 && each < 100)).toBe(true);
    expect(height()).toBe(120);
    // Let go at rest: as tall as its content again.
    expect(clip!.properties.has('maxHeight')).toBe(false);
    open.value = false;
    const shutting = play();
    expect(shutting[0]).toBeGreaterThan(60);
    expect(height()).toBe(0);
    expect(clip!.properties.has('minHeight')).toBe(false);
  });
});

describe('animateLayout and scrolling', () => {
  it('does not mistake a scroll for a move', () => {
    // The browser found this one. `onLayout` reports the *visible*
    // box, which every node under a scroller shares the movement of,
    // so a FLIP reading that box made every row of every list lag
    // behind the page scroll and catch up. It reads `flowBox`.
    const offset = internalState(0);
    let row: UiNode | null = null;
    const mounted = mountRuntime(
      ScrollView(
        { width: 200, height: 100, scrollY: offset },
        Box({ width: 20, height: 400 }),
        Box({ ref: (n: UiNode | null) => (row = n), width: 20, height: 20, modifiers: [animateLayout(undefined)] })
      )
    );
    let time = 0;
    while (mounted.clock.isPending) {
      time += 16;
      mounted.clock.tick(time);
    }
    offset.value = 120;
    time += 16;
    mounted.clock.tick(time);

    expect(row!.properties.has('transform')).toBe(false);
  });
});

describe('reduced motion', () => {
  it('makes an animation arrive at once, and schedules no frames for it', () => {
    const opacity = internalState(0);
    const mounted = mountRuntime(Column({}, Box({ width: 20, height: 20, opacity })));
    let time = 0;
    while (mounted.clock.isPending) {
      time += 16;
      mounted.clock.tick(time);
    }
    mounted.runtime.setReducedMotion(true);
    expect(mounted.runtime.reducedMotion).toBe(true);

    mounted.runtime.services.get(AnimationService).animate(opacity, 1, { duration: 400 });
    expect(opacity.value).toBe(1);
    // The value changed, so a frame is due for the paint — but no
    // further frame is armed once it has run.
    while (mounted.clock.isPending && time < 2000) {
      time += 16;
      mounted.clock.tick(time);
    }
    expect(mounted.frames.every(metrics => metrics.phases.ticks === 0)).toBe(true);
  });

  it('is readable by a component through the store', () => {
    const mounted = mountRuntime(Column({}, Box({ width: 20, height: 20 })));
    const animations = mounted.runtime.services.get(AnimationService);
    const seen: boolean[] = [];
    animations.reducedMotion.subscribe(value => seen.push(value));
    mounted.runtime.setReducedMotion(true);
    mounted.runtime.setReducedMotion(true);
    expect(seen).toEqual([false, true]);
  });
});

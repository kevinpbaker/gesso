import { describe, expect, it } from 'vitest';

import { AnimationDriver } from '../animation/AnimationDriver';
import { UiClock } from '../animation/UiClock';
import { provided } from '../environment/UiEnvironmentKey';
import { UiEnvironmentKeys } from '../environment/UiEnvironmentKeys';
import { delayIn, fade, keyframes, keyframesEnd, slideUp, stagger } from '../animation/UiMotionState';
import { linear, steps } from '../animation/UiEasing';
import { defineMotion } from '../environment/UiMotion';
import type { UiNode } from '../graph/UiNode';
import { Box } from '../composition/UiComponents';
import { UiGraphBuilder } from '../composition/UiGraphBuilder';
import { UiGraph } from '../graph/UiGraph';
import { describeMotion, motion, type MotionArgs } from './motion';
import { trackValueAt, type AnimationTrack } from '../animation/AnimationTrack';

function mount(animations: AnimationDriver) {
  const graph = new UiGraph();
  const builder = new UiGraphBuilder(graph, { animations });
  builder.reconcileChildren(graph.root, [
    Box({ width: 100, height: 20, modifiers: [motion({ initial: [fade, slideUp(10)] })] })
  ]);
  const node = graph.root.firstChild!;
  return { node };
}

describe('an entrance', () => {
  it('starts invisible and is driven to rest', () => {
    const animations = new AnimationDriver();
    const { node } = mount(animations);

    expect(node.properties.get('opacity')).toBe(0);

    animations.advance(0);
    animations.advance(1000);

    // Back at rest, the modifier drops its overrides rather than
    // writing them as identity, so the element is left with exactly
    // what it declared.
    expect(node.properties.get('opacity')).toBeUndefined();
    expect(node.properties.get('transform')).toBeUndefined();
  });

  it('is already at rest when nobody can see it arrive', () => {
    // The runtime advances no animation while the document is hidden,
    // and it goes on painting: a change that genuinely happened still
    // marks a node dirty and still gets a frame, so the canvas holds a
    // correct picture rather than whatever was on it when the tab went
    // away. An entrance frozen at its first value is not a correct
    // picture, it is a hole in the page, and it stays a hole for as
    // long as the tab is in the background. So the entrance lands
    // instead of running, which is what reduced motion already does to
    // it and for the same reason: there is nothing for the movement to
    // say to nobody.
    const animations = new AnimationDriver();
    animations.setHidden(true);
    const { node } = mount(animations);

    expect(node.properties.get('opacity')).toBeUndefined();
    expect(node.properties.get('transform')).toBeUndefined();
    expect(animations.isRunning).toBe(false);
  });
});

describe('an entrance under a clock of its own', () => {
  function mountUnder(animations: AnimationDriver, clock: UiClock) {
    const graph = new UiGraph();
    const builder = new UiGraphBuilder(graph, { animations });
    builder.reconcileChildren(graph.root, [
      Box(
        { provide: [provided(UiEnvironmentKeys.clock, clock)] },
        Box({ width: 100, height: 20, modifiers: [motion({ initial: [fade, slideUp(10)] })] })
      )
    ]);
    return graph.root.firstChild!.firstChild!;
  }

  it('is at rest from the start on a settled clock, as a frame on a design tool’s board is', () => {
    const animations = new AnimationDriver();
    const node = mountUnder(animations, new UiClock({ settled: true }));

    expect(animations.isRunning).toBe(false);
    expect(node.properties.get('opacity')).toBeUndefined();
  });

  it('is still arriving on a slowed clock when real time says it is done', () => {
    const animations = new AnimationDriver();
    const node = mountUnder(animations, new UiClock({ speed: 0.1 }));

    animations.advance(0);
    animations.advance(1000);

    expect(animations.isRunning).toBe(true);
    expect(node.properties.get('opacity')).toBeGreaterThan(0);
    expect(node.properties.get('opacity')).toBeLessThan(1);
  });
});

describe('a list that enters one after another (stagger)', () => {
  function mountList(animations: AnimationDriver, clock: UiClock, count: number) {
    const graph = new UiGraph();
    const builder = new UiGraphBuilder(graph, { animations });
    builder.reconcileChildren(graph.root, [
      Box(
        {
          provide: [
            provided(UiEnvironmentKeys.clock, clock),
            provided(UiEnvironmentKeys.motion, defineMotion({ durations: { fast: 100 } }))
          ]
        },
        ...Array.from({ length: count }, (_, i) =>
          Box({
            key: `row-${i}`,
            width: 100,
            height: 20,
            modifiers: [
              motion({ initial: fade, duration: 'fast', easing: linear, delay: stagger(i, { each: 'fast', limit: 2 }) })
            ]
          })
        )
      )
    ]);
    const rows: UiNode[] = [];
    for (let at = graph.root.firstChild!.firstChild; at !== null; at = at.nextSibling) rows.push(at);
    return rows;
  }

  it('resolves each item’s turn in the design’s names, where it is drawn', () => {
    const slow = defineMotion({ durations: { fast: 150, normal: 300 } });
    expect(delayIn(slow, stagger(0, { each: 'fast' }))).toBe(0);
    expect(delayIn(slow, stagger(3, { each: 'fast' }))).toBe(450);
    expect(delayIn(slow, stagger(3, { each: 'fast', start: 'normal' }))).toBe(750);
    expect(delayIn(slow, stagger(9, { each: 'fast', limit: 4 }))).toBe(600);
    expect(delayIn(slow, 'normal')).toBe(300);
    expect(delayIn(slow, 40)).toBe(40);
  });

  it('scrubs: each row arrives its own `each` after the one before, back and forth on a holding clock', () => {
    const animations = new AnimationDriver();
    const clock = new UiClock();
    const rows = mountList(animations, clock, 4);
    animations.advance(1000);
    clock.speed = 0;
    clock.holding = true;
    const opacities = (at: number): number[] => {
      clock.seek(1000 + at);
      animations.advance(5000);
      return rows.map(row => (row.properties.get('opacity') as number | undefined) ?? 1);
    };
    expect(opacities(50)).toEqual([0.5, 0, 0, 0]);
    expect(opacities(150)).toEqual([1, 0.5, 0, 0]);
    // The fourth is past `limit`: it starts with the third.
    expect(opacities(250)).toEqual([1, 1, 0.5, 0.5]);
    // Back again, which is what Scrub in a design tool does.
    expect(opacities(120)).toEqual([1, expect.closeTo(0.2, 5), 0, 0]);
    expect(animations.endsOn(clock)).toBe(1300);
  });
});

describe('a motion through several stops (keyframes)', () => {
  function mountFrames(animations: AnimationDriver, clock: UiClock, args: MotionArgs) {
    const graph = new UiGraph();
    const builder = new UiGraphBuilder(graph, { animations });
    builder.reconcileChildren(graph.root, [
      Box(
        { provide: [provided(UiEnvironmentKeys.clock, clock)] },
        Box({ width: 100, height: 20, modifiers: [motion(args)] })
      )
    ]);
    return graph.root.firstChild!.firstChild!;
  }
  const scaleOf = (node: UiNode): number =>
    (node.properties.get('transform') as { scaleX?: number } | undefined)?.scaleX ?? 1;
  const opacityOf = (node: UiNode): number => (node.properties.get('opacity') as number | undefined) ?? 1;
  const bump = keyframes([
    { at: 0, scale: 1 },
    { at: 0.5, scale: 1.2 },
    { at: 1, scale: 1 }
  ]);

  it('scrubs stop by stop, back and forth, on a holding clock', () => {
    const animations = new AnimationDriver();
    const clock = new UiClock();
    const node = mountFrames(animations, clock, { state: bump, duration: 200, easing: linear });
    animations.advance(1000);
    clock.speed = 0;
    clock.holding = true;
    const at = (ms: number): number => {
      clock.seek(1000 + ms);
      animations.advance(5000);
      return scaleOf(node);
    };
    expect(at(50)).toBeCloseTo(1.1, 5);
    expect(at(100)).toBeCloseTo(1.2, 5);
    expect(at(150)).toBeCloseTo(1.1, 5);
    expect(at(25)).toBeCloseTo(1.05, 5);
    expect(animations.endsOn(clock)).toBe(1200);
  });

  it('takes each segment on its own stop’s curve, in the design’s names', () => {
    const animations = new AnimationDriver();
    const clock = new UiClock();
    const node = mountFrames(animations, clock, {
      state: keyframes([
        { at: 0, opacity: 0, easing: 'accelerate' },
        { at: 0.5, opacity: 1, easing: steps(1) },
        { at: 1, opacity: 0.5 }
      ]),
      duration: 200,
      easing: linear
    });
    animations.advance(1000);
    clock.speed = 0;
    clock.holding = true;
    clock.seek(1050);
    animations.advance(5000);
    // Halfway through an accelerating segment is less than halfway there.
    expect(opacityOf(node)).toBeLessThan(0.5);
    clock.seek(1150);
    animations.advance(5000);
    // A stepped segment holds its stop until the next.
    expect(opacityOf(node)).toBe(1);
  });

  it('turns in depth by keyframes, with the perspective it is seen from', () => {
    const animations = new AnimationDriver();
    const clock = new UiClock();
    // HighGuide's spinner: perspective(224px), rotateY 0 to -65deg at 10% to 2880deg at 90%.
    const node = mountFrames(animations, clock, {
      state: keyframes(
        [
          { at: 0, rotateY: 0, perspective: 224 },
          { at: 0.1, rotateY: (-65 * Math.PI) / 180 },
          { at: 0.9, rotateY: 16 * Math.PI },
          // A channel a stop leaves out goes to rest: the eye is named at both ends, so it stays.
          { at: 1, rotateY: 16 * Math.PI, perspective: 224 }
        ],
        { repeat: true }
      ),
      duration: 3000,
      easing: linear
    });
    animations.advance(1000);
    clock.speed = 0;
    clock.holding = true;
    clock.seek(1300);
    animations.advance(5000);
    const turned = node.properties.get('transform') as { rotateY?: number; perspective?: number };
    expect(turned.rotateY).toBeCloseTo((-65 * Math.PI) / 180, 5);
    expect(turned.perspective).toBe(224);
  });

  it('carries a channel a stop leaves out from where it is to rest', () => {
    const animations = new AnimationDriver();
    const clock = new UiClock();
    const node = mountFrames(animations, clock, {
      initial: fade,
      state: keyframes([{ at: 0.5, scale: 1.2 }]),
      duration: 200,
      easing: linear
    });
    animations.advance(1000);
    clock.speed = 0;
    clock.holding = true;
    clock.seek(1100);
    animations.advance(5000);
    expect(opacityOf(node)).toBeCloseTo(0.5, 5);
    expect(scaleOf(node)).toBeCloseTo(1.2, 5);
  });

  it('loops while it is the state when it repeats, and its end is never reached', () => {
    const animations = new AnimationDriver();
    const clock = new UiClock();
    let settled = 0;
    const node = mountFrames(animations, clock, {
      state: keyframes(bump.keyframes, { repeat: true }),
      duration: 200,
      easing: linear,
      reducedMotion: 'keep',
      onSettled: () => settled++
    });
    animations.advance(1000);
    animations.advance(1250);
    expect(scaleOf(node)).toBeCloseTo(1.1, 5);
    expect(animations.endsOn(clock)).toBeNull();
    expect(settled).toBe(0);
  });

  it('is where it ends on a settled clock, as a frame on a board is, and says it has arrived', () => {
    const animations = new AnimationDriver();
    let settled = 0;
    const node = mountFrames(animations, new UiClock({ settled: true }), {
      state: keyframes([
        { at: 0, x: 0 },
        { at: 0.5, x: 40 },
        { at: 1, x: 10 }
      ]),
      onSettled: () => settled++
    });
    expect(animations.isRunning).toBe(false);
    expect((node.properties.get('transform') as { translateX: number }).translateX).toBe(10);
    expect(settled).toBe(1);
    expect(
      keyframesEnd(
        keyframes([
          { at: 0, x: 0 },
          { at: 0.5, x: 40 },
          { at: 1, x: 10 }
        ])
      ).x
    ).toBe(10);
  });
});

describe('a motion described for the page', () => {
  function mountWith(animations: AnimationDriver, args: MotionArgs) {
    const graph = new UiGraph();
    const builder = new UiGraphBuilder(graph, { animations });
    builder.reconcileChildren(graph.root, [Box({ width: 100, height: 20, modifiers: [motion(args)] })]);
    return graph.root.firstChild!;
  }

  it('gives each moving channel as a track on the wall clock, the rest where they stand', () => {
    const animations = new AnimationDriver();
    const node = mountWith(animations, { initial: [fade, slideUp(10)], duration: 200, easing: linear });
    expect(describeMotion(node, animations, time => time + 5000)).toBeNull();
    animations.advance(100);
    const lift = describeMotion(node, animations, time => time + 5000)!;
    expect(lift.pivotX).toBe(0);
    expect(lift.layers).toHaveLength(1);
    const [layer] = lift.layers;
    expect(layer!.opacity).toMatchObject({ kind: 'tween', from: 0, to: 1, duration: 200, startedAt: 5100 });
    expect(layer!.y).toMatchObject({ kind: 'tween', from: 10, to: 0 });
    expect(layer!.x).toBe(0);
    expect(layer!.scaleX).toBe(1);
    expect(trackValueAt(layer!.opacity as AnimationTrack, 5200).value).toBeCloseTo(0.5, 6);
  });

  it('has none when a curve is only a function, or once it is at rest', () => {
    const animations = new AnimationDriver();
    const stepped = mountWith(animations, { initial: fade, duration: 200, easing: steps(4) });
    animations.advance(0);
    expect(describeMotion(stepped, animations, time => time)).toBeNull();
    const plain = mountWith(animations, { initial: fade, duration: 200, easing: linear });
    animations.advance(10);
    expect(describeMotion(plain, animations, time => time)).not.toBeNull();
    animations.advance(1000);
    expect(describeMotion(plain, animations, time => time)).toBeNull();
  });
});

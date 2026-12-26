import { BehaviorSubject } from 'rxjs';
import { describe, expect, it } from 'vitest';
import {
  Box,
  CharacterCountTextMeasurer,
  Constraints,
  linear,
  motion,
  slideFrom,
  fade,
  type BoxProps,
  type MotionStateInput,
  type UiModifier,
  type UiChild,
  type UiNode
} from 'gesso-core';
import {
  AnimationDriver,
  LayoutEngine,
  motionLiftOf,
  motionLiftWithin,
  UiGraph,
  UiGraphBuilder
} from 'gesso-core/internal';

import { MotionLifts } from './MotionLifts';

/**
 * Which moving nodes the page plays: one that nothing on the worker's
 * canvas paints over wherever its motion takes it, and one painted over
 * by nothing but other lifts.
 */
describe('MotionLifts', () => {
  function scene(children: (enter: (from: MotionStateInput) => UiModifier[]) => UiChild[]) {
    const animations = new AnimationDriver();
    const graph = new UiGraph();
    const builder = new UiGraphBuilder(graph, { animations });
    const enter = (from: MotionStateInput): UiModifier[] => [motion({ initial: from, duration: 200, easing: linear })];
    builder.reconcileChildren(graph.root, children(enter));
    const engine = new LayoutEngine(new CharacterCountTextMeasurer());
    engine.layout(graph.root, Constraints.tight(800, 600));
    const changed: UiNode[] = [];
    const lifts = new MotionLifts(node => changed.push(node));
    const sync = (now: number) => lifts.sync(graph.root, animations, engine, time => time, now);
    const node = (at: number) => {
      let child = graph.root.firstChild;
      for (let i = 0; i < at; i++) {
        child = child!.nextSibling;
      }
      return child!;
    };
    return { animations, sync, node, changed, markEnded: () => lifts.markEnded(animations) };
  }

  const at = (left: number, top: number, more: Partial<BoxProps> = {}): BoxProps => ({
    position: 'absolute',
    left,
    top,
    width: 100,
    height: 100,
    backgroundColor: '#336699',
    ...more
  });

  it('lifts a moving box nothing is painted over, and puts it back once it has arrived', () => {
    const { animations, sync, node, changed } = scene(enter => [Box({ ...at(0, 0), modifiers: enter(fade) })]);
    animations.advance(50);
    sync(50);
    expect(motionLiftOf(node(0))).toBeDefined();
    expect(changed).toEqual([node(0)]);
    animations.advance(1000);
    sync(1000);
    expect(motionLiftOf(node(0))).toBeUndefined();
  });

  it('leaves to the worker a box that says pageMotion false, or is in one that does', () => {
    const { animations, sync, node } = scene(enter => [
      Box({ ...at(0, 0), pageMotion: false, modifiers: enter(fade) }),
      Box({ ...at(200, 0), pageMotion: false }, Box({ ...at(0, 0), modifiers: enter(fade) })),
      Box({ ...at(400, 0), modifiers: enter(fade) })
    ]);
    animations.advance(50);
    sync(50);
    expect(motionLiftOf(node(0))).toBeUndefined();
    expect(motionLiftOf(node(1).firstChild!)).toBeUndefined();
    // The rest are played on the page, as by default.
    expect(motionLiftOf(node(2))).toBeDefined();
  });

  it('lifts a box on the frame it is mounted, its motion begun there, not on the next tick', () => {
    // Mounted by a reconcile after the frame's tick: not begun, its motion has no track the page can play.
    const { animations, sync, node } = scene(enter => [Box({ ...at(0, 0), modifiers: enter(fade) })]);
    sync(50);
    expect(motionLiftOf(node(0))).toBeUndefined();
    animations.beginStarted(50);
    sync(50);
    const lift = motionLiftOf(node(0));
    expect(lift?.layers[0]?.opacity).toMatchObject({ kind: 'tween', startedAt: 50, from: 0, to: 1 });
    // The next tick carries on from there: 16 ms in, not at its start.
    animations.advance(66);
    sync(66);
    expect(motionLiftOf(node(0))?.layers[0]?.opacity).toMatchObject({ startedAt: 50 });
  });

  it('marks a lifted box whose motion has ended, so the frame that puts it back is drawn', () => {
    const { animations, sync, node, changed, markEnded } = scene(enter => [
      Box({ ...at(0, 0), modifiers: enter(fade) })
    ]);
    animations.advance(50);
    sync(50);
    changed.length = 0;
    // Still moving: nothing to mark.
    animations.advance(100);
    markEnded();
    expect(changed).toEqual([]);
    // Ended by the tick, before any frame has synced: marked, so a frame comes even if the tick wrote nothing.
    animations.advance(1000);
    markEnded();
    expect(changed).toEqual([node(0)]);
  });

  it('leaves it to the worker where a box painted after it lies anywhere its motion takes it', () => {
    const { animations, sync, node } = scene(enter => [
      Box({ ...at(0, 0), modifiers: enter(slideFrom('right', 300)) }),
      // Clear of where it rests, but on its way in.
      Box(at(250, 0))
    ]);
    animations.advance(10);
    sync(10);
    expect(motionLiftOf(node(0))).toBeUndefined();
  });

  it('lifts it where what is painted after it lies out of its way, or is drawn under it', () => {
    const { animations, sync, node } = scene(enter => [
      Box(at(0, 0)),
      Box({ ...at(20, 20), modifiers: enter(fade) }),
      Box(at(500, 400))
    ]);
    animations.advance(10);
    sync(10);
    expect(motionLiftOf(node(1))).toBeDefined();
  });

  it('weighs a box that draws nothing of its own by what is drawn in it: a drawer the size of the screen', () => {
    // A drawer as wide as the screen that draws only its panel at the right edge, and a bar at the foot to the left.
    const drawer = (bar: BoxProps) =>
      scene(enter => [
        Box(
          { position: 'absolute', left: 0, top: 0, width: 800, height: 600, modifiers: enter(slideFrom('right', 300)) },
          Box(at(600, 0, { width: 200, height: 600 }))
        ),
        Box(bar)
      ]);
    const clear = drawer(at(100, 550, { height: 40 }));
    clear.animations.advance(10);
    clear.sync(10);
    expect(motionLiftOf(clear.node(0))).toBeDefined();
    // Where the panel passes, the bar is in its way.
    const across = drawer(at(650, 550, { height: 40 }));
    across.animations.advance(10);
    across.sync(10);
    expect(motionLiftOf(across.node(0))).toBeUndefined();
  });

  it('weighs only what can be seen of its path: inside its clip, under what draws there', () => {
    const { animations, sync, node } = scene(enter => [
      Box(
        at(0, 0, { width: 200, height: 200, overflow: 'hidden' }),
        Box({
          position: 'absolute',
          left: 0,
          top: 0,
          width: 200,
          height: 200,
          modifiers: enter(slideFrom('right', 300))
        })
      ),
      // Where it slides from, but outside the clip that cuts it.
      Box(at(250, 0)),
      // Over its path, but drawing nothing there: transparent, and an outline around it all.
      Box({ ...at(0, 0), opacity: 0 }),
      Box({
        ...at(-10, -10, { width: 820, height: 620, backgroundColor: undefined, borderWidth: 3, borderColor: '#000000' })
      })
    ]);
    animations.advance(10);
    sync(10);
    expect(motionLiftOf(node(0).firstChild!)).toBeDefined();
  });

  it('lifts two that cross, since the page draws them in paint order', () => {
    const { animations, sync, node } = scene(enter => [
      Box({ ...at(0, 0), modifiers: enter(fade) }),
      Box({ ...at(50, 50), modifiers: enter(fade) })
    ]);
    animations.advance(10);
    sync(10);
    expect(motionLiftOf(node(0))).toBeDefined();
    expect(motionLiftOf(node(1))).toBeDefined();
  });

  it('lifts a box whose opacity transition is fading it', () => {
    const opacity = new BehaviorSubject(1);
    const { animations, sync, node } = scene(() => [Box({ ...at(0, 0), opacity, transition: { opacity: 200 } })]);
    opacity.next(0);
    animations.advance(10);
    sync(10);
    const layer = motionLiftOf(node(0))!.layers[0]!;
    expect(layer.opacity).toMatchObject({ kind: 'tween', from: 1, to: 0 });
  });

  it('lifts one moving inside another that only moves, with it: the page moves it with that one', () => {
    const { animations, sync, node } = scene(enter => [
      Box(
        { ...at(0, 0), modifiers: enter(slideFrom('right', 300)) },
        Box({ width: 20, height: 20, modifiers: enter(fade) })
      )
    ]);
    animations.advance(10);
    sync(10);
    const outer = node(0);
    expect(motionLiftOf(outer)).toBeDefined();
    expect(motionLiftOf(outer.firstChild!)).toBeDefined();
    expect(motionLiftWithin(outer.firstChild!)).toBe(outer);
    expect(motionLiftWithin(outer)).toBeUndefined();
  });

  it('lifts one inside another that comes in from past the edge, though where that one is now it is out of sight', () => {
    // A device that clips, as Play's does, and a screen pushed into it with a card fading in.
    const { animations, sync, node } = scene(enter => [
      Box(
        { ...at(0, 0), width: 400, height: 300, overflow: 'hidden' },
        Box(
          { position: 'absolute', left: 0, top: 0, width: 400, height: 300, modifiers: enter(slideFrom('right', 400)) },
          Box({ width: 20, height: 20, modifiers: enter(fade) })
        )
      )
    ]);
    animations.advance(1);
    sync(1);
    const screen = node(0).firstChild!;
    expect(motionLiftOf(screen)).toBeDefined();
    expect(motionLiftWithin(screen.firstChild!)).toBe(screen);
  });

  it('lifts one moving inside another that fades in from nothing, with it: the page fades the two as one', () => {
    const { animations, sync, node } = scene(enter => [
      Box({ ...at(0, 0), modifiers: enter(fade) }, Box({ width: 20, height: 20, modifiers: enter(fade) }))
    ]);
    animations.advance(10);
    sync(10);
    expect(motionLiftOf(node(0))).toBeDefined();
    expect(motionLiftWithin(node(0).firstChild!)).toBe(node(0));
  });

  it('lifts one moving inside another that turns, with it: the page turns it with that one', () => {
    const { animations, sync, node } = scene(enter => [
      Box(
        { ...at(0, 0), modifiers: enter({ rotate: 0.4, opacity: 0 }) },
        Box({ width: 20, height: 20, modifiers: enter(slideFrom('left', 30)) })
      )
    ]);
    animations.advance(10);
    sync(10);
    expect(motionLiftOf(node(0))).toBeDefined();
    expect(motionLiftOf(node(0))!.layers[0]!.rotate).not.toBe(0);
    expect(motionLiftWithin(node(0).firstChild!)).toBe(node(0));
  });
});

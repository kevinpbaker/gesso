import { describe, expect, it, vi } from 'vitest';

import {
  Box,
  Column,
  UiClock,
  UiEnvironmentKeys,
  UiEventType,
  UiGestureEvent,
  UiPointerEvent,
  provided,
  dragHandle,
  swipeToDismiss,
  type SwipeToDismissOptions,
  type UiNode
} from 'gesso-core';
import { internalState } from '../InternalState';
import { mountRuntime } from './RuntimeTestUtils';

function mountSwipe(options: Omit<SwipeToDismissOptions, 'onDismiss'> & { onDismiss?: () => boolean | void }) {
  const clock = new UiClock();
  const onDismiss = vi.fn(options.onDismiss ?? (() => undefined));
  const swiped: number[] = [];
  // A paused clock asks for no frames; a scrubber gets one from its slider, and this stands in for it.
  const nudge = internalState(0);
  const mounted = mountRuntime(
    Column(
      { width: 400, height: 200, provide: [provided(UiEnvironmentKeys.clock, clock)] },
      Box({ width: nudge, height: 0 }),
      Box({
        width: 200,
        height: 50,
        modifiers: [swipeToDismiss({ ...options, onDismiss, onSwipe: distance => swiped.push(distance) })]
      })
    )
  );
  mounted.frame(1000);
  const find = (at: UiNode): UiNode | undefined => {
    if (at.properties.get('width') === 200) return at;
    for (let child = at.firstChild; child !== null; child = child.nextSibling) {
      const found = find(child);
      if (found !== undefined) return found;
    }
    return undefined;
  };
  const node = find((mounted.runtime as unknown as { graph: { root: UiNode } }).graph.root)!;
  const dispatch = (event: UiPointerEvent): void => {
    mounted.runtime.input.dispatcher.dispatch(event, node);
  };
  const swipe = (to: number, velocity = 0): void => {
    dispatch(new UiPointerEvent(UiEventType.PanStart, 0, 0));
    dispatch(new UiPointerEvent(UiEventType.PanMove, to, 0));
    dispatch(new UiGestureEvent(UiEventType.PanEnd, to, 0, 0, undefined, undefined, velocity, 0));
  };
  const x = (): number => (node.properties.get('transform') as { translateX?: number } | undefined)?.translateX ?? 0;
  const run = (from: number, to: number): void => {
    for (let at = from; at <= to; at += 16) mounted.frame(at);
  };
  return { clock, onDismiss, swiped, mounted, node, dispatch, swipe, x, run, nudge };
}

describe('swipeToDismiss', () => {
  it('follows the finger, and springs back from a swipe short of half its size', () => {
    const { dispatch, x, run, onDismiss, swiped } = mountSwipe({ direction: 'right' });
    dispatch(new UiPointerEvent(UiEventType.PanStart, 0, 0));
    dispatch(new UiPointerEvent(UiEventType.PanMove, 60, 0));
    expect(x()).toBe(60);
    dispatch(new UiGestureEvent(UiEventType.PanEnd, 60, 0, 0, undefined, undefined, 0, 0));
    run(1016, 2500);
    expect(x()).toBe(0);
    expect(onDismiss).not.toHaveBeenCalled();
    expect(swiped[swiped.length - 1]).toBe(0);
  });

  it('gives a little and no more to a drag the wrong way', () => {
    const { dispatch, x } = mountSwipe({ direction: 'right' });
    dispatch(new UiPointerEvent(UiEventType.PanStart, 0, 0));
    dispatch(new UiPointerEvent(UiEventType.PanMove, -50, 0));
    expect(x()).toBeCloseTo(-10, 5);
  });

  it('leaves by its edge past the distance, on the clock where it is drawn, scrubbing back and forth', () => {
    const { clock, swipe, x, run, onDismiss, mounted, nudge } = mountSwipe({
      direction: 'right',
      duration: 200,
      easing: 'linear'
    });
    swipe(120);
    mounted.frame(1016);
    clock.speed = 0;
    clock.holding = true;
    const start = clock.now;
    const at = (ms: number): number => {
      clock.seek(start + ms);
      nudge.value++;
      mounted.frame(5000 + ms);
      return x();
    };
    expect(at(100)).toBeCloseTo(160, 0);
    expect(at(300)).toBe(200);
    // Held at its end, it has not been told it is gone: a scrub can bring it back.
    expect(onDismiss).not.toHaveBeenCalled();
    expect(at(50)).toBeCloseTo(140, 0);
    clock.holding = false;
    clock.speed = 1;
    nudge.value++;
    run(6000, 6500);
    expect(x()).toBe(200);
    expect(onDismiss).toHaveBeenCalledTimes(1);
  });

  it('leaves on a flick, however short', () => {
    const { swipe, run, onDismiss } = mountSwipe({ direction: 'right' });
    swipe(20, 900);
    run(1016, 1600);
    expect(onDismiss).toHaveBeenCalledTimes(1);
  });

  it('comes back when it is kept after all, as a drawer its owner did not close', () => {
    const { swipe, run, onDismiss, x } = mountSwipe({ direction: 'left', fade: true, onDismiss: () => false });
    swipe(-150);
    run(1016, 1600);
    expect(onDismiss).toHaveBeenCalledTimes(1);
    run(1616, 3000);
    expect(x()).toBe(0);
  });

  it('fades as it goes when asked, to nothing at its own size away', () => {
    const { dispatch, node } = mountSwipe({ direction: 'right', fade: true });
    dispatch(new UiPointerEvent(UiEventType.PanStart, 0, 0));
    dispatch(new UiPointerEvent(UiEventType.PanMove, 50, 0));
    expect(node.properties.get('opacity')).toBeCloseTo(0.75, 5);
  });
});

describe('swipeToDismiss with a handle', () => {
  it('begins only on the part marked as its handle, and moves the whole of it from there', () => {
    const onDismiss = vi.fn();
    const mounted = mountRuntime(
      Column(
        { width: 400, height: 300 },
        Column(
          {
            label: 'sheet',
            width: 400,
            height: 200,
            modifiers: [swipeToDismiss({ direction: 'down', handle: 'band', onDismiss })]
          },
          Box({ label: 'band', width: 400, height: 12, modifiers: [dragHandle('band')] }),
          Box({ label: 'body', width: 400, height: 188 })
        )
      )
    );
    mounted.frame(1000);
    const byLabel = (at: UiNode, label: string): UiNode | undefined => {
      if (at.properties.get('label') === label) return at;
      for (let child = at.firstChild; child !== null; child = child.nextSibling) {
        const found = byLabel(child, label);
        if (found !== undefined) return found;
      }
      return undefined;
    };
    const root = (mounted.runtime as unknown as { graph: { root: UiNode } }).graph.root;
    const [sheet, band, body] = ['sheet', 'band', 'body'].map(label => byLabel(root, label)!);
    const y = (): number =>
      (sheet!.properties.get('transform') as { translateY?: number } | undefined)?.translateY ?? 0;
    const pan = (on: UiNode, to: number): UiPointerEvent => {
      const start = new UiPointerEvent(UiEventType.PanStart, 0, 0);
      mounted.runtime.input.dispatcher.dispatch(start, on);
      mounted.runtime.input.dispatcher.dispatch(new UiPointerEvent(UiEventType.PanMove, 0, to), on);
      return start;
    };
    // On the content: not a swipe, and left to go on up, to a scroller there.
    const started = pan(body!, 40);
    expect(y()).toBe(0);
    expect(started.propagationStopped).toBe(false);
    mounted.runtime.input.dispatcher.dispatch(
      new UiGestureEvent(UiEventType.PanEnd, 0, 40, 0, undefined, undefined, 0, 0),
      body!
    );
    // On the band: the whole sheet follows.
    pan(band!, 40);
    expect(y()).toBe(40);
  });
});

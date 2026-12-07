import { describe, expect, it } from 'vitest';
import { map } from 'rxjs';

import {
  Box,
  Column,
  Text,
  UiClock,
  UiEnvironmentKeys,
  fade,
  linear,
  provided,
  stagger,
  type UiNode
} from 'gesso-core';
import { AnimatedList } from '../AnimatedList';
import { createComponent } from '../createComponent';
import { internalState } from '../InternalState';
import { mountRuntime, type MountedRuntime } from './RuntimeTestUtils';

/** The graph root, which the runtime keeps to itself outside a spec. */
function rootOf(mounted: MountedRuntime): UiNode {
  return (mounted.runtime as unknown as { graph: { root: UiNode } }).graph.root;
}

/** Each text node, by its text. */
function textNodes(node: UiNode, found = new Map<string, UiNode>()): Map<string, UiNode> {
  const text = node.properties.get('text');
  if (typeof text === 'string') found.set(text, node);
  for (let child = node.firstChild; child !== null; child = child.nextSibling) textNodes(child, found);
  return found;
}

/** A row's two boxes: the outer one moves with the layout, the inner one enters and leaves. */
function rowOf(text: UiNode): { outer: UiNode; inner: UiNode } {
  // The text, in the row's own box, in the inner box, in the outer one.
  const inner = text.parent!.parent!;
  return { inner, outer: inner.parent! };
}

function mountList(clock: UiClock) {
  const items = internalState(['a', 'b', 'c']);
  // A paused clock asks for no frames; a design tool's scrubber gets one
  // from the slider it is dragging, and this stands in for it.
  const nudge = internalState(0);
  const mounted = mountRuntime(
    Column(
      { width: 200, height: 300, provide: [provided(UiEnvironmentKeys.clock, clock)] },
      Box({ width: nudge, height: 0 }),
      createComponent(AnimatedList, {
        exit: fade,
        timing: { duration: 200, easing: linear },
        layout: { duration: 200, easing: linear },
        children: items.pipe(map(list => list.map(item => Box({ key: item, height: 40 }, Text({ text: item })))))
      })
    )
  );
  mounted.frame();
  return { items, mounted, nudge };
}

describe('AnimatedList', () => {
  it('keeps a leaving row in its slot while it goes, then closes the gap as a movement', () => {
    const clock = new UiClock();
    const { items, mounted } = mountList(clock);
    const before = textNodes(rootOf(mounted));
    const cAt = mounted.runtime.inspectNode(rowOf(before.get('c')!).outer).box.y;

    items.value = ['a', 'c'];
    mounted.frame(1100);
    const during = textNodes(rootOf(mounted));
    // Still there, where it was, fading; and nothing below it has moved.
    expect([...during.keys()].sort()).toEqual(['a', 'b', 'c']);
    expect(mounted.runtime.inspectNode(rowOf(during.get('c')!).outer).box.y).toBe(cAt);
    mounted.frame(1200);
    const fading = rowOf(during.get('b')!).inner.properties.get('opacity') as number;
    expect(fading).toBeGreaterThan(0);
    expect(fading).toBeLessThan(1);
    // It takes no press on its way out.
    expect(rowOf(during.get('b')!).inner.properties.get('pointerEvents')).toBe('none');

    // Its exit over, its slot closes on the clock, and the row after it
    // follows it up: no jump, and no transform to catch up with.
    const c = rowOf(during.get('c')!).outer;
    const b = rowOf(during.get('b')!).outer;
    const y = (): number => mounted.runtime.inspectNode(c).box.y;
    mounted.frame(1300);
    mounted.frame(1400);
    expect(y()).toBeLessThan(cAt);
    expect(y()).toBeGreaterThan(cAt - 40);
    expect(c.properties.get('transform')).toBeUndefined();
    for (let at = 1416; at < 2000; at += 16) mounted.frame(at);
    const after = textNodes(rootOf(mounted));
    expect([...after.keys()].sort()).toEqual(['a', 'c']);
    // Up by the whole slot: its 40, with no gap left behind.
    expect(y()).toBe(cAt - 40);
    expect(b.parent).toBeNull();
  });

  it('takes back the gap after a row it closes, so the rows below land where they will stay', () => {
    const clock = new UiClock();
    const items = internalState(['a', 'b', 'c']);
    const mounted = mountRuntime(
      Column(
        { width: 200, height: 300, provide: [provided(UiEnvironmentKeys.clock, clock)] },
        createComponent(AnimatedList, {
          exit: fade,
          gap: 8,
          timing: { duration: 100, easing: linear },
          layout: { duration: 100, easing: linear },
          children: items.pipe(map(list => list.map(item => Box({ key: item, height: 40 }, Text({ text: item })))))
        })
      )
    );
    mounted.frame(1000);
    const c = rowOf(textNodes(rootOf(mounted)).get('c')!).outer;
    const cAt = mounted.runtime.inspectNode(c).box.y;
    items.value = ['a', 'c'];
    for (let at = 1016; at < 1250; at += 16) mounted.frame(at);
    // Closed, not yet dropped this frame or dropped: either way c sits one row and one gap up.
    expect(mounted.runtime.inspectNode(c).box.y).toBe(cAt - 48);
    for (let at = 1250; at < 1600; at += 16) mounted.frame(at);
    expect([...textNodes(rootOf(mounted)).keys()].sort()).toEqual(['a', 'c']);
    expect(mounted.runtime.inspectNode(c).box.y).toBe(cAt - 48);
    expect(c.properties.get('transform')).toBeUndefined();
  });

  it('scrubs a row leaving back and forth on a holding clock, and keeps it while it is held', () => {
    const clock = new UiClock();
    const { items, mounted, nudge } = mountList(clock);
    items.value = ['a', 'c'];
    mounted.frame(1000);
    clock.speed = 0;
    clock.holding = true;
    const start = clock.now;
    const b = rowOf(textNodes(rootOf(mounted)).get('b')!).inner;
    const at = (ms: number): number => {
      clock.seek(start + ms);
      nudge.value++;
      mounted.frame(5000 + ms);
      return (b.properties.get('opacity') as number | undefined) ?? 1;
    };
    expect(at(100)).toBeCloseTo(0.5, 1);
    expect(at(300)).toBe(0);
    // Held at its end, the row is not dropped: a scrub can bring it back.
    expect(textNodes(rootOf(mounted)).has('b')).toBe(true);
    expect(at(50)).toBeCloseTo(0.75, 1);
    // Past its exit, its slot closes as the clock goes on, and opens again as it goes back.
    const c = rowOf(textNodes(rootOf(mounted)).get('c')!).outer;
    const cy = (ms: number): number => {
      at(ms);
      return mounted.runtime.inspectNode(c).box.y;
    };
    const open = cy(150);
    expect(cy(300)).toBeLessThan(open);
    expect(cy(450)).toBe(open - 40);
    expect(textNodes(rootOf(mounted)).has('b')).toBe(true);
    expect(cy(150)).toBe(open);
    expect(at(150)).toBeCloseTo(0.25, 1);
    // Let go, it finishes leaving.
    clock.holding = false;
    clock.speed = 1;
    nudge.value++;
    for (let frame = 6000; frame < 7000; frame += 16) mounted.frame(frame);
    expect(textNodes(rootOf(mounted)).has('b')).toBe(false);
  });

  it('puts an arriving row where it is asked for, its turn given by stagger', () => {
    const clock = new UiClock();
    const items = internalState(['a', 'c']);
    const mounted = mountRuntime(
      Column(
        { width: 200, height: 300, provide: [provided(UiEnvironmentKeys.clock, clock)] },
        createComponent(AnimatedList, {
          enter: fade,
          timing: { duration: 100, easing: linear, delay: stagger(1, { each: 100 }) },
          children: items.pipe(map(list => list.map(item => Box({ key: item, height: 40 }, Text({ text: item })))))
        })
      )
    );
    mounted.frame(1000);
    for (let at = 1016; at < 1400; at += 16) mounted.frame(at);
    items.value = ['a', 'b', 'c'];
    mounted.frame(1400);
    const texts = textNodes(rootOf(mounted));
    const y = (text: string) => mounted.runtime.inspectNode(rowOf(texts.get(text)!).outer).box.y;
    expect(y('a')).toBeLessThan(y('b'));
    expect(y('b')).toBeLessThan(y('c'));
    // Still waiting its turn.
    mounted.frame(1450);
    expect(rowOf(texts.get('b')!).inner.properties.get('opacity')).toBe(0);
  });

  it('gives the rows that arrive together their turns in list order, and a later batch turns of its own', () => {
    const clock = new UiClock();
    const items = internalState(['a', 'b', 'c']);
    const mounted = mountRuntime(
      Column(
        { width: 200, height: 400, provide: [provided(UiEnvironmentKeys.clock, clock)] },
        createComponent(AnimatedList, {
          enter: fade,
          timing: { duration: 100, easing: linear },
          stagger: { each: 100 },
          children: items.pipe(map(list => list.map(item => Box({ key: item, height: 40 }, Text({ text: item })))))
        })
      )
    );
    mounted.frame(1000);
    const opacity = (text: string): number =>
      (rowOf(textNodes(rootOf(mounted)).get(text)!).inner.properties.get('opacity') as number | undefined) ?? 1;
    mounted.frame(1050);
    expect(opacity('a')).toBeCloseTo(0.5, 1);
    expect(opacity('b')).toBe(0);
    expect(opacity('c')).toBe(0);
    mounted.frame(1150);
    expect(opacity('a')).toBe(1);
    expect(opacity('b')).toBeCloseTo(0.5, 1);
    expect(opacity('c')).toBe(0);
    for (let at = 1166; at < 1500; at += 16) mounted.frame(at);
    expect(opacity('c')).toBe(1);

    // Two more land at once, after the first three: they take turns 0 and 1, not 3 and 4.
    items.value = ['a', 'b', 'c', 'd', 'e'];
    mounted.frame(2000);
    mounted.frame(2050);
    expect(opacity('d')).toBeCloseTo(0.5, 1);
    expect(opacity('e')).toBe(0);
    expect(opacity('a')).toBe(1);
  });
});

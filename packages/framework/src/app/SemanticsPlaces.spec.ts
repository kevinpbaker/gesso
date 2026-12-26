import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { BehaviorSubject } from 'rxjs';

import {
  Box,
  Button,
  Column,
  noKeyModifiers,
  Row,
  ScrollView,
  UiEventType,
  type LayoutBox,
  type UiKeyboardEvent,
  type UiNode,
  type UiSemanticsScroll,
  type UiSemanticsUpdate
} from 'gesso-core';
import { mountRuntime } from './RuntimeTestUtils';

/** Where the page has everything, from what it was sent: elements inside elements, some of them scrolled. */
function page() {
  const parents = new Map<string, string | null>();
  const places = new Map<string, LayoutBox>();
  const scrolls = new Map<string, UiSemanticsScroll>();
  return {
    parents,
    places,
    scrolls,
    apply(update: UiSemanticsUpdate): void {
      for (const patch of update.patches) {
        if (patch.op === 'remove') {
          for (const map of [parents, places, scrolls]) map.delete(patch.id);
        } else {
          parents.set(patch.node.id, patch.node.parent);
        }
      }
      for (const { id, box, scrolled } of update.boxes) {
        places.set(id, { ...box, x: box.x + (scrolled?.x ?? 0), y: box.y + (scrolled?.y ?? 0) });
      }
      for (const scroll of update.scrolls ?? []) scrolls.set(scroll.id, scroll);
    },
    /** Where an element is on the page: its place, less what everything it is in is scrolled by. */
    boxOf(id: string): LayoutBox | undefined {
      const place = places.get(id);
      if (place === undefined) return undefined;
      let { x, y } = place;
      for (let above = parents.get(id) ?? null; above !== null; above = parents.get(above) ?? null) {
        x -= scrolls.get(above)?.x ?? 0;
        y -= scrolls.get(above)?.y ?? 0;
      }
      return { x, y, width: place.width, height: place.height };
    }
  };
}

const row = (index: number, extra: object = {}) =>
  Button({ key: `r${index}`, label: `Row ${index}`, height: 40, flexShrink: 0, ...extra });

function mount(root: Parameters<typeof mountRuntime>[0]) {
  const updates: UiSemanticsUpdate[] = [];
  const told = page();
  let mounted: ReturnType<typeof mountRuntime> | undefined;
  mounted = mountRuntime(root, {
    width: 400,
    height: 300,
    // On the faked clock, as the timers are.
    backgroundHost: {
      now: () => performance.now(),
      framePending: () => mounted?.clock.isPending === true,
      yieldTo: run => void setTimeout(run, 0),
      setTimer: (run, ms) => setTimeout(run, ms),
      clearTimer: timer => clearTimeout(timer as ReturnType<typeof setTimeout>)
    },
    onCreate: runtime =>
      runtime.onSemantics(update => {
        updates.push(update);
        told.apply(update);
      })
  });
  mounted.frame(0);
  /** Long enough for a sweep that waits for the moving to stop, and for what is out of sight. */
  const rest = (): void => {
    for (let i = 0; i < 40; i++) {
      vi.advanceTimersByTime(50);
      if (mounted.clock.isPending) mounted.frame();
    }
  };
  const find = (label: string): UiNode => {
    const at = [...mounted.runtime.semanticsTree().values()].find(record => record.label === label)!.id;
    return (mounted.runtime as unknown as { graph: { getNode(id: string): UiNode } }).graph.getNode(at);
  };
  const seen = (node: UiNode): LayoutBox =>
    (mounted.runtime as unknown as { engine: { screenBox(node: UiNode): LayoutBox } }).engine.screenBox(node);
  return { ...mounted, updates, told, rest, find, seen };
}

describe('where the mirror is told things are', () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'performance', 'setImmediate'] });
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it('sends how far a list is scrolled and none of its rows again', () => {
    const { runtime, frame, updates, rest, find, told } = mount(
      ScrollView({ width: 200, height: 100 }, ...Array.from({ length: 30 }, (_, i) => row(i)))
    );
    rest();
    // Every row, seen or not, before anything asked for one.
    expect(told.boxOf(find('Row 29').id)).toEqual({ x: 0, y: 1160, width: 200, height: 40 });
    const from = updates.length;
    runtime.input.wheel.wheel(10, 10, 0, 500, noKeyModifiers());
    rest();
    frame();
    const after = updates.slice(from);
    expect(after.flatMap(update => update.boxes)).toEqual([]);
    expect(after.flatMap(update => update.scrolls ?? []).at(-1)).toMatchObject({ y: 500, height: 1200 });
    expect(told.boxOf(find('Row 13').id)).toMatchObject({ y: 20 });
  });

  it('scrolls to where a screen reader put the element, as far as there is to go', () => {
    const { runtime, frame, updates, find, told, seen } = mount(
      Column(ScrollView({ label: 'Orders', width: 200, height: 100 }, ...Array.from({ length: 10 }, (_, i) => row(i))))
    );
    const list = find('Orders');
    runtime.applySemanticsAction({ id: list.id, action: 'scroll', x: 0, y: 160 });
    frame();
    expect(seen(find('Row 4')).y).toBe(0);
    expect(told.scrolls.get(list.id)).toMatchObject({ y: 160 });

    runtime.applySemanticsAction({ id: list.id, action: 'scroll', x: 0, y: 5000 });
    frame();
    expect(told.scrolls.get(list.id)).toMatchObject({ y: 300 });

    // Already there: said all the same, since the element is somewhere else.
    const from = updates.length;
    runtime.applySemanticsAction({ id: list.id, action: 'scroll', x: 0, y: 5000 });
    frame();
    expect(updates.slice(from).flatMap(update => update.scrolls ?? [])).toMatchObject([{ id: list.id, y: 300 }]);

    // What does not scroll is not scrolled.
    expect(() => runtime.applySemanticsAction({ id: find('Row 9').id, action: 'scroll', x: 0, y: 9 })).not.toThrow();
  });

  it('counts a container that scrolls from its right edge from the left', () => {
    const { runtime, frame, find, told, rest, seen } = mount(
      Box(
        { textDirection: 'rtl', width: 400 },
        ScrollView(
          { label: 'Days', direction: 'row', width: 200, height: 60 },
          ...Array.from({ length: 10 }, (_, i) => row(i, { width: 100 }))
        )
      )
    );
    rest();
    const days = find('Days').id;
    expect(told.scrolls.get(days)).toMatchObject({ x: 800, width: 1000 });
    runtime.applySemanticsAction({ id: days, action: 'scroll', x: 300, y: 0 });
    frame();
    rest();
    expect(find('Days').getProperty('scrollX')).toBe(-500);
    for (let i = 0; i < 10; i++) {
      const node = find(`Row ${i}`);
      expect(told.boxOf(node.id)).toEqual(seen(node));
    }
  });

  it('leaves the element of a container under a transform alone, and places what is in it by its box', () => {
    const { runtime, frame, find, told, rest, seen } = mount(
      Box(
        { width: 400, height: 300, transform: { scaleX: 2, scaleY: 2 } as never },
        ScrollView({ label: 'Zoomed', width: 100, height: 80 }, ...Array.from({ length: 9 }, (_, i) => row(i)))
      )
    );
    rest();
    const list = find('Zoomed');
    expect(told.scrolls.has(list.id)).toBe(false);
    runtime.applySemanticsAction({ id: list.id, action: 'scroll', x: 0, y: 40 });
    frame();
    rest();
    expect(told.scrolls.has(list.id)).toBe(false);
    expect(told.boxOf(find('Row 1').id)).toEqual(seen(find('Row 1')));
  });

  /**
   * Containers inside containers, one with a header stuck to its top, one
   * with nothing to say; scrolled, grown and shrunk at random. Once it has
   * rested the page has every element where the app draws the node.
   */
  it('has everything where it is drawn, whatever scrolled or changed size', () => {
    for (let seed = 1; seed <= 12; seed++) {
      let state = seed * 7919;
      const random = (n: number): number => {
        state = (Math.imul(state, 1103515245) + 12345) & 0x7fffffff;
        return (state >> 8) % n;
      };
      const heights = Array.from({ length: 6 }, () => new BehaviorSubject(40));
      const width = new BehaviorSubject(200);
      const { runtime, frame, told, rest, find, seen } = mount(
        Column(
          { overflow: 'auto', width: 400, height: 300 },
          Button({ label: 'Above', height: heights[0]!, flexShrink: 0 }),
          ScrollView(
            { label: 'Outer', width: 300, height: 200, flexShrink: 0 },
            Button({ label: 'Header', height: 20, position: 'sticky', top: 0, flexShrink: 0 }),
            ...Array.from({ length: 12 }, (_, i) => row(i, { height: heights[i % 6]! })),
            Row(
              { overflow: 'auto', width: 250, height: 50, flexShrink: 0, label: 'Across' },
              ...Array.from({ length: 6 }, (_, i) => row(100 + i, { width, height: 40 }))
            )
          ),
          ...Array.from({ length: 5 }, (_, i) => row(200 + i))
        )
      );
      const ids = [...runtime.semanticsTree().keys()];
      const page = ids.find(id => runtime.semanticsTree().get(id)!.role === undefined && !id.includes('#'))!;
      for (let step = 0; step < 8; step++) {
        for (let edits = 1 + random(3); edits > 0; edits--) {
          const what = random(5);
          if (what === 0) heights[random(6)]!.next(10 + random(120));
          else if (what === 1) width.next(20 + random(300));
          else {
            const at = [page, find('Outer').id, find('Across').id][random(3)]!;
            runtime.applySemanticsAction({ id: at, action: 'scroll', x: random(900), y: random(900) });
          }
          if (random(2) === 0) frame();
        }
        frame();
        rest();
        for (const record of runtime.semanticsTree().values()) {
          if (record.label === undefined) continue;
          const node = find(record.label);
          const [is, drawn] = [told.boxOf(node.id)!, seen(node)];
          for (const side of ['x', 'y', 'width', 'height'] as const) {
            expect(is?.[side], `seed ${seed}, step ${step}, ${record.label} ${side}`).toBeCloseTo(drawn[side], 1);
          }
        }
      }
      runtime.dispose();
    }
  });
});

describe('a value stepped by a screen reader', () => {
  function control(props: object, takes: readonly string[]) {
    const keys: string[] = [];
    const mounted = mount(
      Column(
        Button({ label: 'Elsewhere', height: 20 }),
        Box({
          label: 'Volume',
          valueNow: 3,
          height: 20,
          focusable: true,
          onKeyDown: (event: UiKeyboardEvent) => {
            expect(event.type).toBe(UiEventType.KeyDown);
            if (takes.includes(event.key)) {
              keys.push(event.key);
              event.preventDefault();
            }
          },
          ...props
        } as never)
      )
    );
    const elsewhere = mounted.find('Elsewhere');
    mounted.runtime.input.focus.focus(elsewhere);
    for (const action of ['increment', 'decrement'] as const) {
      mounted.runtime.applySemanticsAction({ id: mounted.find('Volume').id, action });
    }
    expect(mounted.runtime.input.focus.focusedNode).toBe(elsewhere);
    return keys;
  }
  const ALL = ['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'];

  it('takes the key for it, wherever focus is', () => {
    expect(control({ role: 'slider' }, ALL)).toEqual(['ArrowRight', 'ArrowLeft']);
    expect(control({ role: 'slider', textDirection: 'rtl' }, ALL)).toEqual(['ArrowLeft', 'ArrowRight']);
    expect(control({ role: 'slider' }, ['ArrowUp', 'ArrowDown'])).toEqual(['ArrowUp', 'ArrowDown']);
    expect(control({ role: 'slider', orientation: 'vertical' }, ALL)).toEqual(['ArrowUp', 'ArrowDown']);
    expect(control({ role: 'spinbutton' }, ALL)).toEqual(['ArrowUp', 'ArrowDown']);
    // A splitter moves along one way and ignores the other.
    expect(control({ role: 'separator' }, ['ArrowUp', 'ArrowDown'])).toEqual(['ArrowDown', 'ArrowUp']);
  });

  it('is left as it is when the control is disabled', () => {
    expect(control({ role: 'slider', disabled: true }, ALL)).toEqual([]);
  });
});

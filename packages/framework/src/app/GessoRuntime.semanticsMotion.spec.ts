import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { BehaviorSubject, map } from 'rxjs';

import { autoFocus, Box, Button, Column, type UiNode, type UiSemanticsUpdate } from 'gesso-core';
import { mountRuntime, type MountedRuntime } from './RuntimeTestUtils';

/**
 * The mirror's boxes while a camera moves: a pan moves every box under
 * it on every frame, and sweeping them all each frame was most of a
 * panned board's frame and a busy main thread. So the first frame of a
 * pan sweeps them, the frames after it send only the focused node's,
 * and the rest follow once the pan stops.
 */
const CAMERA = { x: 0, y: 0, translateX: 100, translateY: 50, scaleX: 2, scaleY: 2, rotation: 0 };

function byLabel(runtime: MountedRuntime['runtime'], label: string): UiNode {
  const walk = (node: UiNode): UiNode | undefined => {
    if (node.properties.get('label') === label) {
      return node;
    }
    for (let child = node.firstChild; child !== null; child = child.nextSibling) {
      const found = walk(child);
      if (found !== undefined) {
        return found;
      }
    }
    return undefined;
  };
  const found = walk(runtime.debugRoot());
  if (found === undefined) {
    throw new Error(`No node labelled '${label}'.`);
  }
  return found;
}

function card(label: string, left: number, focused = false) {
  return Button({
    label,
    text: label,
    focusable: true,
    position: 'absolute',
    left,
    top: 10,
    width: 30,
    height: 20,
    ...(focused ? { modifiers: [autoFocus()] } : {})
  });
}

describe('the mirrored boxes under a moving camera', () => {
  beforeEach(() => {
    // `performance` too: the runtime times the moving by it.
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'performance'] });
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  function board() {
    const updates: UiSemanticsUpdate[] = [];
    const camera$ = new BehaviorSubject<Record<string, number>>(CAMERA);
    const mounted = mountRuntime(
      Box(
        { position: 'relative', overflow: 'hidden', width: 800, height: 600 },
        Box(
          { position: 'absolute', top: 0, left: 0, width: 400, height: 300, transform: camera$ },
          card('Picked', 20, true),
          card('Other', 80)
        )
      ),
      { onCreate: run => run.onSemantics(update => updates.push(update)) }
    );
    mounted.frame(0);
    const picked = byLabel(mounted.runtime, 'Picked');
    const other = byLabel(mounted.runtime, 'Other');
    expect(mounted.runtime.input.focus.focusedNode).toBe(picked);
    /** The boxes sent for a node since `from`. */
    const sent = (node: UiNode, from = 0) =>
      updates
        .slice(from)
        .flatMap(update => update.boxes)
        .filter(entry => entry.id === node.id)
        .map(entry => entry.box);
    /** Pans to `translateX`, one frame, 16 ms on. */
    const pan = (translateX: number) => {
      vi.advanceTimersByTime(16);
      camera$.next({ ...CAMERA, translateX });
      mounted.frame();
    };
    return { updates, picked, other, sent, pan };
  }

  it('sweeps every box on the first frame of a pan', () => {
    const { updates, other, sent, pan } = board();
    vi.advanceTimersByTime(1000);
    const from = updates.length;
    pan(0);
    // Drawn at 2 * 80 across, with the camera now at 0.
    expect(sent(other, from)).toEqual([{ x: 160, y: 70, width: 60, height: 40 }]);
  });

  it('sends only the focused box while the pan goes on, and the rest once it stops', () => {
    const { updates, picked, other, sent, pan } = board();
    vi.advanceTimersByTime(1000);
    pan(90);
    const from = updates.length;
    pan(80);
    pan(70);
    // The focus ring is drawn from the focused element, so it keeps up.
    expect(sent(picked, from)).toEqual([
      { x: 120, y: 70, width: 60, height: 40 },
      { x: 110, y: 70, width: 60, height: 40 }
    ]);
    expect(sent(other, from)).toEqual([]);

    vi.advanceTimersByTime(200);
    expect(sent(other, from)).toEqual([{ x: 230, y: 70, width: 60, height: 40 }]);
  });

  it('sweeps them all now and then while the moving never stops', () => {
    const { updates, other, sent, pan } = board();
    vi.advanceTimersByTime(1000);
    const from = updates.length;
    for (let step = 0; step < 80; step++) {
      pan(99 - step);
    }
    // 80 frames of 16 ms: the first sweeps, and one more after a second.
    expect(sent(other, from)).toHaveLength(2);
  });
});

/**
 * A lazy list scrolled mounts and drops rows on most frames, so most of
 * them change the tree as well as move it. Each swept every box, which
 * is what a moving frame had stopped doing; now it sends those of the
 * records it changed.
 */
describe('the mirrored boxes while frame after frame changes the tree', () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'performance'] });
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  /** Twenty buttons under a spacer that pushes them down, with rows mounted after them. */
  function list() {
    const updates: UiSemanticsUpdate[] = [];
    const top$ = new BehaviorSubject(0);
    const rows$ = new BehaviorSubject<readonly number[]>([]);
    const button = (label: string, focused = false) =>
      Button({
        key: label,
        label,
        text: label,
        focusable: true,
        width: 80,
        height: 10,
        ...(focused ? { modifiers: [autoFocus()] } : {})
      });
    const mounted = mountRuntime(
      Column(
        Box({ height: top$ }),
        ...Array.from({ length: 20 }, (_, i) => button(`Fixed ${i}`, i === 0)),
        Column({}, rows$.pipe(map(rows => rows.map(row => button(`Row ${row}`)))))
      ),
      { onCreate: run => run.onSemantics(update => updates.push(update)) }
    );
    mounted.frame(0);
    vi.advanceTimersByTime(1000);
    /** One frame, 16 ms on, with the list at `top` and these rows in it. */
    const step = (top: number, rows: readonly number[]): UiSemanticsUpdate => {
      vi.advanceTimersByTime(16);
      top$.next(top);
      rows$.next(rows);
      mounted.frame();
      return updates.at(-1)!;
    };
    /**
     * Where the mirror has an element, having applied every update: a
     * removal takes its box with it, so one made again has none until sent.
     */
    const told = (label: string): number | undefined => {
      const id = byLabel(mounted.runtime, label).id;
      let y: number | undefined;
      for (const update of updates) {
        if (update.patches.some(patch => patch.op === 'remove' && patch.id === id)) {
          y = undefined;
        }
        y = update.boxes.find(entry => entry.id === id)?.box.y ?? y;
      }
      return y;
    };
    return { updates, step, told };
  }

  it('sends the boxes of what it patched and of the focus, and the rest once it stops', () => {
    const { updates, step, told } = list();
    // The first after a rest says where everything is.
    expect(step(5, [1]).boxes).toHaveLength(21);

    // Every one of them moves on each frame after it.
    expect(step(10, [1, 2]).boxes).toHaveLength(2);
    expect(step(15, [1, 2, 3]).boxes).toHaveLength(2);
    expect(told('Row 3')).toBe(235);
    expect(told('Fixed 0')).toBe(15);
    expect(told('Fixed 1')).toBe(15);

    vi.advanceTimersByTime(200);
    expect(updates.at(-1)!.patches).toHaveLength(0);
    expect(told('Fixed 1')).toBe(25);
    expect(told('Row 1')).toBe(215);
  });

  it('sweeps them all now and then while it never stops', () => {
    const { step } = list();
    const sweeps = Array.from({ length: 80 }, (_, i) => step(i + 1, [i])).filter(update => update.boxes.length > 2);
    // 80 frames of 16 ms: the first sweeps, and one more after a second.
    expect(sweeps).toHaveLength(2);
  });

  it('gives a row taken away and put back where it was a box for its new element', () => {
    const visible$ = new BehaviorSubject(true);
    const updates: UiSemanticsUpdate[] = [];
    const { frame } = mountRuntime(
      Column(Button({ text: 'Save', width: 80, height: 30, visible: visible$ }), Button({ text: 'Next' })),
      { onCreate: run => run.onSemantics(update => updates.push(update)) }
    );
    frame(0);
    for (const visible of [false, true]) {
      vi.advanceTimersByTime(16);
      visible$.next(visible);
      frame();
    }
    const last = updates.at(-1)!;
    expect(last.patches.map(patch => patch.op)).toEqual(['add']);
    // The same id at the same place as before, which is not a reason to
    // say nothing: the element that had that box is gone.
    const added = last.patches[0]!;
    expect(added.op === 'add' && last.boxes.some(entry => entry.id === added.node.id)).toBe(true);
  });
});

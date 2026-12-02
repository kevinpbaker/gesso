import { describe, expect, it } from 'vitest';
import { map } from 'rxjs';

import type { LayoutBox, UiModifierHost } from 'gesso-core';
import { bounds } from './bounds';
import { computed } from './computed';

const BOX = (x: number, y: number): LayoutBox => ({ x, y, width: 40, height: 20 });

/** A host with a box that moves when the spec says, and the listeners on it. */
function fakeHost(start: LayoutBox) {
  let box = start;
  const listeners = new Set<(box: LayoutBox) => void>();
  const host = {
    layoutBox: () => box,
    onLayout(listener: (box: LayoutBox) => void) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    }
  } as unknown as UiModifierHost;
  /** What a scroll frame does: the box moves, and every listener is told. */
  const move = (next: LayoutBox): void => {
    box = next;
    for (const listener of listeners) {
      listener(box);
    }
  };
  return { host, listeners, move };
}

describe('bounds', () => {
  it('listens to no layout while it is only read, and a read has the box of now', () => {
    const cell = bounds();
    const { host, listeners, move } = fakeHost(BOX(0, 100));
    cell.modifier.kind.attach(host, cell);

    // A cell read in a pointer handler: the many such cells on a long
    // page each cost a box read on every frame of a scroll when they
    // listened.
    expect(listeners.size).toBe(0);
    expect(cell.value).toEqual(BOX(0, 100));

    for (let frame = 1; frame <= 30; frame++) {
      move(BOX(0, 100 - frame * 10));
    }
    expect(listeners.size).toBe(0);
    expect(cell.value).toEqual(BOX(0, -200));
  });

  it('listens while subscribed, from the box of now, and lets go with the last subscriber', () => {
    const cell = bounds();
    const { host, listeners, move } = fakeHost(BOX(0, 100));
    cell.modifier.kind.attach(host, cell);
    move(BOX(0, 50));

    const seen: LayoutBox[] = [];
    const first = cell.subscribe(box => seen.push(box));
    const second = cell.pipe(map(box => box.y)).subscribe();
    expect(listeners.size).toBe(1);
    // The first value is where the node is, not where it was attached.
    expect(seen).toEqual([BOX(0, 50)]);

    move(BOX(0, 50));
    move(BOX(0, 20));
    expect(seen).toEqual([BOX(0, 50), BOX(0, 20)]);

    first.unsubscribe();
    expect(listeners.size).toBe(1);
    second.unsubscribe();
    expect(listeners.size).toBe(0);

    move(BOX(0, 0));
    expect(cell.value).toEqual(BOX(0, 0));
  });

  it('keeps a computed of it up to date', () => {
    const cell = bounds();
    const { host, listeners, move } = fakeHost(BOX(0, 100));
    cell.modifier.kind.attach(host, cell);
    const top = computed(() => cell.value.y);
    const seen: number[] = [];
    const subscription = top.subscribe(y => seen.push(y));
    expect(listeners.size).toBe(1);

    move(BOX(0, 60));
    expect(seen).toEqual([100, 60]);
    subscription.unsubscribe();
  });

  it('stops listening on detach and keeps the last box', () => {
    const cell = bounds();
    const { host, listeners, move } = fakeHost(BOX(0, 100));
    cell.modifier.kind.attach(host, cell);
    const subscription = cell.subscribe();
    expect(listeners.size).toBe(1);

    cell.modifier.kind.detach!(host);
    expect(listeners.size).toBe(0);
    move(BOX(0, 10));
    expect(cell.value).toEqual(BOX(0, 100));
    subscription.unsubscribe();
  });
});

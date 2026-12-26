import { describe, expect, it } from 'vitest';
import { BehaviorSubject } from 'rxjs';

import { Column, Text, type UiNode } from 'gesso-core';
import { fittedFontOf } from 'gesso-core/internal';
import { mountRuntime, type MountedRuntime } from './RuntimeTestUtils';

/**
 * Texts that shrink together (`fitText.group`), painted at the group's
 * size on the frame it changes. Layout measures one text at a time, so
 * a text measured before another of its group shrank is laid out again
 * before the frame paints, as a layout listener's writes are.
 */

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

describe('fitText groups in the runtime', () => {
  it('paints every text of a group at its smallest size on the frame it changes', () => {
    // A line is 1.2 of the size: at 20 it is 24 tall, and within 10 only from 8 down.
    const size = new BehaviorSubject(20);
    const mounted = mountRuntime(
      Column(
        { x: 'start' },
        Text({ label: 'first', text: 'first', fontSize: 10, fitText: { maxHeight: 100, group: 'name' } }),
        Text({ label: 'second', text: 'second', fontSize: size, fitText: { maxHeight: 10, group: 'name' } })
      )
    );
    mounted.frame();
    const first = byLabel(mounted.runtime, 'first');
    const second = byLabel(mounted.runtime, 'second');
    expect(fittedFontOf(second)?.fontSize).toBe(8);
    expect(fittedFontOf(first)?.fontSize).toBe(8);
    expect(mounted.runtime.debugLayoutBox(first).height).toBeCloseTo(9.6);

    // The text that shrank the group now fits at its own size: the others grow back on the same frame.
    size.next(8);
    mounted.frame();
    expect(fittedFontOf(second)).toBeUndefined();
    expect(fittedFontOf(first)).toBeUndefined();
    expect(mounted.runtime.debugLayoutBox(first).height).toBeCloseTo(12);
  });
});

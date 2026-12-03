import { describe, expect, it } from 'vitest';

import { UiNode } from '../graph/UiNode';
import { UiNodeType } from '../graph/UiNodeType';
import { LayoutNotifier, type NotifiedLayout } from './LayoutNotifier';
import type { LayoutBox } from './LayoutTypes';

/** Layouts the spec moves by hand, and the nodes a flow walk read. */
function layouts() {
  const of = new Map<UiNode, NotifiedLayout>();
  const reads: UiNode[] = [];
  const readFlow = (node: UiNode): NotifiedLayout => {
    reads.push(node);
    return of.get(node) ?? { box: { x: 0, y: 0, width: 0, height: 0 }, scrollX: 0, scrollY: 0 };
  };
  const put = (node: UiNode, y: number, scrollY = 0): void => {
    of.set(node, { box: { x: 0, y, width: 100, height: 20 }, scrollX: 0, scrollY });
  };
  return { readFlow, reads, put };
}

/** A notifier with a flow listener on each node, and what each heard. */
function watched(nodes: readonly UiNode[]) {
  const notifier = new LayoutNotifier();
  const heard: string[] = [];
  for (const node of nodes) {
    notifier.addFlow(node, (box: LayoutBox) => heard.push(`${node.id} ${box.y}`));
  }
  return { notifier, heard };
}

const NOTHING = (): NotifiedLayout => ({ box: { x: 0, y: 0, width: 0, height: 0 }, scrollX: 0, scrollY: 0 });

describe('LayoutNotifier flow listeners', () => {
  const list = new UiNode('list', UiNodeType.ScrollView);
  const rows = ['a', 'b', 'c'].map(id => new UiNode(id, UiNodeType.Box));

  it('reads only the containers that scrolled while the layout is the one of the last walk', () => {
    const { readFlow, reads, put } = layouts();
    rows.forEach((row, index) => put(row, index * 20));
    put(list, 0);
    const { notifier, heard } = watched([list, ...rows]);
    notifier.notify(NOTHING, readFlow, { version: 1, scrolled: [] });
    expect(heard).toHaveLength(4);

    // A wheel step: the list's own offset, and nothing laid out.
    heard.length = 0;
    reads.length = 0;
    put(list, 0, 40);
    notifier.notify(NOTHING, readFlow, { version: 1, scrolled: [list] });
    expect(reads).toEqual([list]);
    expect(heard).toEqual([`${list.id} 0`]);

    // Nothing at all.
    reads.length = 0;
    notifier.notify(NOTHING, readFlow, { version: 1, scrolled: [] });
    expect(reads).toEqual([]);
  });

  it('reads every node once the layout has changed', () => {
    const { readFlow, reads, put } = layouts();
    rows.forEach((row, index) => put(row, index * 20));
    const { notifier, heard } = watched(rows);
    notifier.notify(NOTHING, readFlow, { version: 1, scrolled: [] });

    heard.length = 0;
    reads.length = 0;
    put(rows[1]!, 25);
    notifier.notify(NOTHING, readFlow, { version: 2, scrolled: [] });
    expect(reads).toEqual(rows);
    expect(heard).toEqual([`${rows[1]!.id} 25`]);
  });

  it('tells a node given its first listener since the last walk, and reads it alone', () => {
    const { readFlow, reads, put } = layouts();
    rows.forEach((row, index) => put(row, index * 20));
    const { notifier, heard } = watched(rows.slice(0, 2));
    notifier.notify(NOTHING, readFlow, { version: 1, scrolled: [] });

    heard.length = 0;
    reads.length = 0;
    notifier.addFlow(rows[2]!, box => heard.push(`late ${box.y}`));
    notifier.notify(NOTHING, readFlow, { version: 1, scrolled: [] });
    expect(reads).toEqual([rows[2]]);
    expect(heard).toEqual(['late 40']);

    reads.length = 0;
    notifier.notify(NOTHING, readFlow, { version: 1, scrolled: [] });
    expect(reads).toEqual([]);
  });

  it('tells a node again that lost its last listener and was given another', () => {
    const { readFlow, put } = layouts();
    put(rows[0]!, 0);
    const notifier = new LayoutNotifier();
    const heard: number[] = [];
    const remove = notifier.addFlow(rows[0]!, box => heard.push(box.y));
    notifier.notify(NOTHING, readFlow, { version: 1, scrolled: [] });
    remove();
    notifier.addFlow(rows[0]!, box => heard.push(box.y));
    notifier.notify(NOTHING, readFlow, { version: 1, scrolled: [] });
    expect(heard).toEqual([0, 0]);
  });

  it('reads every node on every walk when given no changes', () => {
    const { readFlow, reads, put } = layouts();
    rows.forEach((row, index) => put(row, index * 20));
    const { notifier } = watched(rows);
    notifier.notify(NOTHING, readFlow);
    reads.length = 0;
    notifier.notify(NOTHING, readFlow);
    expect(reads).toEqual(rows);
  });
});

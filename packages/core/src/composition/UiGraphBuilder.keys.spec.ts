import { describe, expect, it } from 'vitest';

import { UiGraph } from '../graph/UiGraph';
import { UiNodeType } from '../graph/UiNodeType';
import type { UiNode } from '../graph/UiNode';
import { Box, Column, Paint, Row, Text } from './UiComponents';
import { UiGraphBuilder } from './UiGraphBuilder';

/**
 * A child with no key is named by its position, and a child with a key
 * by the key. The two used to be written the same way into the node id
 * (`parent:1` for the child at index 1 and for the child keyed 1), so a
 * mapped list keyed by number took the place of whatever unkeyed child
 * sat at that index: the unkeyed child was removed as a stale holder of
 * the id, and nothing said so.
 */
describe('UiGraphBuilder keys beside unkeyed children', () => {
  function createBuilder() {
    const graph = new UiGraph();
    const builder = new UiGraphBuilder(graph);
    return { graph, builder };
  }

  const types = (node: UiNode) => getChildren(node).map(child => child.type);

  it('keeps an unkeyed child whose index is a sibling’s number key', () => {
    const { builder } = createBuilder();
    const root = builder.build(Box({}, Paint(), Row(), ...[1, 2, 3].map(n => Box({ key: n }))));
    expect(types(root)).toEqual([UiNodeType.Paint, UiNodeType.Row, UiNodeType.Box, UiNodeType.Box, UiNodeType.Box]);
  });

  it('keeps it when the key is the same number written as a string', () => {
    const { builder } = createBuilder();
    const root = builder.build(Box({}, Paint(), Row(), ...['1', '2', '3'].map(n => Box({ key: n }))));
    expect(types(root)).toEqual([UiNodeType.Paint, UiNodeType.Row, UiNodeType.Box, UiNodeType.Box, UiNodeType.Box]);
  });

  it('keeps it when the keyed sibling comes first', () => {
    const { builder } = createBuilder();
    const root = builder.build(Box({}, Box({ key: 1 }), Row()));
    expect(types(root)).toEqual([UiNodeType.Box, UiNodeType.Row]);
  });

  it('keeps an unkeyed child of the same type, and does not call it a duplicate key', () => {
    const { builder } = createBuilder();
    const root = builder.build(Box({}, Box(), Box(), ...[1, 2, 3].map(n => Box({ key: n }))));
    expect(getChildren(root)).toHaveLength(5);
  });

  it('gives every such child an id of its own', () => {
    const { builder } = createBuilder();
    const root = builder.build(Box({}, Paint(), Row(), ...[0, 1, 2].map(n => Box({ key: n }))));
    const ids = getChildren(root).map(child => child.id);
    expect(new Set(ids).size).toBe(5);
  });

  it('keeps the same nodes when the same children are built again', () => {
    const { builder } = createBuilder();
    const children = () => [Paint(), Row(), ...[1, 2, 3].map(n => Box({ key: n }))];
    const first = getChildren(builder.build(Box({}, ...children())));
    const second = getChildren(builder.build(Box({}, ...children())));
    expect(second).toHaveLength(5);
    second.forEach((node, index) => expect(node).toBe(first[index]));
  });

  it('still matches number keys across a reorder', () => {
    const { builder } = createBuilder();
    const build = (order: number[]) =>
      getChildren(builder.build(Box({}, Paint(), Row(), ...order.map(n => Box({ key: n, width: n })))));
    const first = build([1, 2, 3]);
    const second = build([3, 1, 2]);
    expect(second.slice(0, 2)).toEqual(first.slice(0, 2));
    expect(second.slice(2)).toEqual([first[4], first[2], first[3]]);
    expect(second.slice(2).map(node => node.getProperty('width'))).toEqual([3, 1, 2]);
  });

  it('treats a number key and the same number as a string as one key', () => {
    const { builder } = createBuilder();
    const [first] = getChildren(builder.build(Column(Text({ text: 'a', key: 7 }))));
    const [second] = getChildren(builder.build(Column(Text({ text: 'b', key: '7' }))));
    expect(second).toBe(first);
  });

  it('does not hand a keyed node to an unkeyed child that arrives before it', () => {
    // `{banner && <box />}` in front of a mapped list of boxes: the
    // unkeyed box took the first keyed node for its own, and the list
    // then failed with "Duplicate key '1'" though no key was written twice.
    const { builder } = createBuilder();
    const list = () => [1, 2, 3].map(n => Box({ key: n, width: n }));
    const first = getChildren(builder.build(Column(...list())));
    const second = getChildren(builder.build(Column(Box({ width: 99 }), ...list())));
    expect(second).toHaveLength(4);
    expect(second.slice(1)).toEqual(first);
    expect(second.map(node => node.getProperty('width'))).toEqual([99, 1, 2, 3]);
  });

  it('keeps a child whose position is the id of a sibling that moved up', () => {
    // The row made at index 1 answers for the row now at index 0, and the
    // text that arrives at index 1 wants the id the row still holds.
    const { builder } = createBuilder();
    builder.build(Column(Box(), Row()));
    const root = builder.build(Column(Row(), Text({ text: 'new' })));
    expect(types(root)).toEqual([UiNodeType.Row, UiNodeType.Text]);
  });

  describe('two children with one key', () => {
    it('refuses them when they are of different types, naming the key and the parent', () => {
      const { builder } = createBuilder();
      expect(() => builder.build(Column(Box({ key: 'x' }), Row({ key: 'x' })))).toThrow(
        "Duplicate key 'x' in parent 'root:0': two of its children claim it."
      );
    });

    it('refuses them on a later build as well', () => {
      const { builder } = createBuilder();
      builder.build(Column(Box({ key: 'x' }), Row({ key: 'y' })));
      expect(() => builder.build(Column(Box({ key: 'x' }), Row({ key: 'x' })))).toThrow(
        "Duplicate key 'x' in parent 'root:0': two of its children claim it."
      );
    });

    it('still lets one key change its type from one build to the next', () => {
      const { builder } = createBuilder();
      builder.build(Column(Box({ key: 'x' }), Text({ text: 'a', key: 'y' })));
      const root = builder.build(Column(Row({ key: 'x' }), Text({ text: 'a', key: 'y' })));
      expect(types(root)).toEqual([UiNodeType.Row, UiNodeType.Text]);
    });
  });
});

function getChildren(node: UiNode): UiNode[] {
  const children: UiNode[] = [];
  for (let child = node.firstChild; child !== null; child = child.nextSibling) {
    children.push(child);
  }
  return children;
}

import { BehaviorSubject, Subject } from 'rxjs';

import { describe, expect, it } from 'vitest';

import { UiGraph } from '../graph/UiGraph';
import { UiNodeType } from '../graph/UiNodeType';
import type { UiNode } from '../graph/UiNode';
import { Button, Column, Row, Text } from './UiComponents';
import { UiGraphBuilder } from './UiGraphBuilder';

describe('UiGraphBuilder reconciliation', () => {
  function createBuilder() {
    const graph = new UiGraph();
    const builder = new UiGraphBuilder(graph);
    return {
      graph,
      builder
    };
  }

  describe('updating properties', () => {
    it('reuses the root node across renders', () => {
      const { graph, builder } = createBuilder();
      const first = builder.build(Column(Text({ text: 'Hello' })));
      const second = builder.build(Column(Text({ text: 'Goodbye' })));
      expect(second).toBe(first);
      expect(graph.getNode(first.id)).toBe(first);
    });

    it('updates a changed plain property on the same node', () => {
      const { builder } = createBuilder();
      const first = builder.build(Text({ text: 'Hello' }));
      const node = builder.build(Text({ text: 'Goodbye' }));
      expect(node).toBe(first);
      expect(node.getProperty('text')).toBe('Goodbye');
    });

    it('takes off a plain property the element stopped declaring', () => {
      // A conditional that swapped a padded scroll view for a plain one
      // reused the node and kept the padding: an editor came back from
      // its source view twenty pixels narrower.
      const { builder } = createBuilder();
      const first = builder.build(Column({ padding: 20, gap: 4 }, Text({ text: 'a', fontSize: 20 })));
      const node = builder.build(Column({ gap: 4 }, Text({ text: 'a' })));
      expect(node).toBe(first);
      expect(node.properties.has('padding')).toBe(false);
      expect(node.getProperty('gap')).toBe(4);
      expect(node.firstChild!.properties.has('fontSize')).toBe(false);
    });

    it('takes off a bound property the element stopped declaring, rather than keep its last value', () => {
      const { builder } = createBuilder();
      const size = new BehaviorSubject(18);
      const first = builder.build(Text({ text: 'a', fontSize: size }));
      const node = builder.build(Text({ text: 'a' }));
      expect(node).toBe(first);
      expect(node.properties.has('fontSize')).toBe(false);
    });

    it('reuses descendant nodes with the same shape', () => {
      const { builder } = createBuilder();
      const first = builder.build(Column(Text({ text: 'Hello' }), Text({ text: 'World' })));
      const second = builder.build(Column(Text({ text: 'A' }), Text({ text: 'B' })));
      const firstChildren = getChildren(first);
      const secondChildren = getChildren(second);
      expect(secondChildren[0]).toBe(firstChildren[0]);
      expect(secondChildren[1]).toBe(firstChildren[1]);
      expect(secondChildren[0].getProperty('text')).toBe('A');
      expect(secondChildren[1].getProperty('text')).toBe('B');
    });
  });

  describe('creating nodes', () => {
    it('creates nodes that are newly added', () => {
      const { builder } = createBuilder();
      const first = builder.build(Column(Text({ text: 'A' })));
      const second = builder.build(Column(Text({ text: 'A' }), Text({ text: 'B' })));
      const children = getChildren(second);
      expect(children).toHaveLength(2);
      expect(children[0]).toBe(getChildren(first)[0]);
      expect(children[1].getProperty('text')).toBe('B');
    });

    it('replaces a node when the type changes', () => {
      const { graph, builder } = createBuilder();
      const first = builder.build(Text({ text: 'Hello' }));
      const second = builder.build(Button({ text: 'Save' }));
      expect(second.type).toBe(UiNodeType.Button);
      expect(second).not.toBe(first);
      expect(second.id).toBe(first.id);
      expect(graph.getNode(first.id)).toBe(second);
      expect(second.getProperty('text')).toBe('Save');
    });

    it('replaces a keyed node when the type changes', () => {
      const { graph, builder } = createBuilder();
      const first = builder.build(Text({ text: 'Hello', key: 'greeting' }));
      const second = builder.build(Button({ text: 'Save', key: 'greeting' }));
      expect(second).not.toBe(first);
      expect(second.id).toBe(first.id);
      expect(second.type).toBe(UiNodeType.Button);
      expect(graph.getNode(first.id)).toBe(second);
    });

    it('creates a nested subtree for a new branch', () => {
      const { builder } = createBuilder();
      builder.build(Column(Text({ text: 'A' })));
      const second = builder.build(Column(Text({ text: 'A' }), Row(Text({ text: 'B' }), Text({ text: 'C' }))));
      const children = getChildren(second);
      expect(children[1].type).toBe(UiNodeType.Row);
      const rowChildren = getChildren(children[1]);
      expect(rowChildren[0].getProperty('text')).toBe('B');
      expect(rowChildren[1].getProperty('text')).toBe('C');
    });
  });

  describe('destroying nodes', () => {
    it('removes nodes that are no longer present', () => {
      const { graph, builder } = createBuilder();
      const root = builder.build(Column(Text({ text: 'A' }), Text({ text: 'B' })));
      const firstChildren = getChildren(root);
      builder.build(Column(Text({ text: 'A' })));
      expect(graph.hasNode(firstChildren[1].id)).toBe(false);
    });

    it('destroys bindings of removed nodes', () => {
      const { graph, builder } = createBuilder();
      const text$ = new BehaviorSubject('B');
      const root = builder.build(Column(Text({ text: 'A' }), Text({ text: text$ })));
      const removed = getChildren(root)[1];
      const binding = graph.getBindingsForNode(removed);
      expect(binding).toHaveLength(1);
      builder.build(Column(Text({ text: 'A' })));
      expect(graph.hasNode(removed.id)).toBe(false);
      expect(graph.getBindingsForNode(removed)).toHaveLength(0);
      expect(binding[0].connected()).toBe(false);
    });
  });

  describe('reordering with keys', () => {
    it('reorders keyed children', () => {
      const { builder } = createBuilder();
      const root = builder.build(Column(Text({ text: 'A', key: 'a' }), Text({ text: 'B', key: 'b' })));
      const original = getChildren(root);
      const updated = builder.build(Column(Text({ text: 'B', key: 'b' }), Text({ text: 'A', key: 'a' })));
      const children = getChildren(updated);
      expect(children[0]).toBe(original[1]);
      expect(children[1]).toBe(original[0]);
      expect(children[0].getProperty('text')).toBe('B');
      expect(children[1].getProperty('text')).toBe('A');
    });

    it('throws when sibling definitions share a key', () => {
      const { builder } = createBuilder();
      expect(() => builder.build(Column(Text({ text: 'A', key: 'x' }), Text({ text: 'B', key: 'x' })))).toThrow(
        "Duplicate key 'x' in parent 'root:0': two of its children claim it."
      );
    });

    it('says two lists side by side share their keys, as React does not', () => {
      const { builder } = createBuilder();
      const list = (prefix: string) => ['a', 'b'].map((text, i) => Text({ text: prefix + text, key: String(i) }));
      expect(() => builder.build(Column(...list('x'), ...list('y')))).toThrow(
        /share one set of keys, lists side by side included \(React keeps each list's apart\)/
      );
    });

    it('moves a keyed node to the front', () => {
      const { builder } = createBuilder();
      const root = builder.build(
        Column(Text({ text: 'A', key: 'a' }), Text({ text: 'B', key: 'b' }), Text({ text: 'C', key: 'c' }))
      );
      const original = getChildren(root);
      const updated = builder.build(
        Column(Text({ text: 'C', key: 'c' }), Text({ text: 'A', key: 'a' }), Text({ text: 'B', key: 'b' }))
      );
      const children = getChildren(updated);
      expect(children[0]).toBe(original[2]);
      expect(children[1]).toBe(original[0]);
      expect(children[2]).toBe(original[1]);
    });

    it('moves a keyed node to the back by moving that node alone', () => {
      // A lazy sheet keeping its rows in slots does this on every row of a
      // scroll down. Placed by moving each child in front of a cursor, every
      // node the moved one used to precede was moved instead, one by one.
      const { graph, builder } = createBuilder();
      const keys = ['a', 'b', 'c', 'd', 'e', 'f'];
      const root = builder.build(Column(...keys.map(key => Text({ text: key, key }))));
      const original = getChildren(root);
      const moved: string[] = [];
      const moveWithin = graph.moveWithin.bind(graph);
      graph.moveWithin = (child, reference) => {
        moved.push(child.getProperty<string>('text') ?? '');
        moveWithin(child, reference);
      };
      const rotated = [...keys.slice(1), keys[0]!];
      const updated = builder.build(Column(...rotated.map(key => Text({ text: key, key }))));
      expect(getChildren(updated)).toEqual([...original.slice(1), original[0]]);
      expect(moved).toEqual(['a']);
    });

    it('keeps the order right when keyed nodes move both ways and new ones arrive', () => {
      const { builder } = createBuilder();
      const root = builder.build(Column(...['a', 'b', 'c', 'd', 'e'].map(key => Text({ text: key, key }))));
      const before = new Map(getChildren(root).map(node => [node.getProperty<string>('text'), node]));
      const next = ['e', 'b', 'x', 'd', 'a', 'y'];
      const updated = builder.build(Column(...next.map(key => Text({ text: key, key }))));
      const children = getChildren(updated);
      expect(children.map(node => node.getProperty('text'))).toEqual(next);
      for (const key of ['e', 'b', 'd', 'a']) {
        expect(children[next.indexOf(key)]).toBe(before.get(key));
      }
    });

    it('inserts a keyed node between keyed siblings', () => {
      const { builder } = createBuilder();
      const root = builder.build(Column(Text({ text: 'A', key: 'a' }), Text({ text: 'C', key: 'c' })));
      const original = getChildren(root);
      const updated = builder.build(
        Column(Text({ text: 'A', key: 'a' }), Text({ text: 'B', key: 'b' }), Text({ text: 'C', key: 'c' }))
      );
      const children = getChildren(updated);
      expect(children[0]).toBe(original[0]);
      expect(children[2]).toBe(original[1]);
      expect(children[1].getProperty('text')).toBe('B');
    });
  });

  // Unkeyed children are matched by walking the parent's existing
  // children for the first unclaimed one of the right type, which the
  // matcher does from an advancing cursor rather than from the start.
  // These pin the orderings that cursor has to keep answering the same
  // way: a list whose contents move, one that grows in the middle, one
  // whose types change part-way along, and one where a keyed sibling
  // claims a node out of order and leaves a hole behind it.
  describe('matching unkeyed children', () => {
    it('keeps unkeyed children in place when the list is reversed', () => {
      const { builder } = createBuilder();
      const root = builder.build(Column(Text({ text: 'A' }), Text({ text: 'B' }), Text({ text: 'C' })));
      const original = getChildren(root);
      const updated = builder.build(Column(Text({ text: 'C' }), Text({ text: 'B' }), Text({ text: 'A' })));
      const children = getChildren(updated);
      // Nothing identifies an unkeyed child but its position, so a
      // reversal is three property writes rather than three moves.
      expect(children[0]).toBe(original[0]);
      expect(children[1]).toBe(original[1]);
      expect(children[2]).toBe(original[2]);
      expect(children.map(child => child.getProperty('text'))).toEqual(['C', 'B', 'A']);
    });

    it('reuses the leading unkeyed children when one is inserted in the middle', () => {
      const { builder } = createBuilder();
      const root = builder.build(Column(Text({ text: 'A' }), Text({ text: 'C' })));
      const original = getChildren(root);
      const updated = builder.build(Column(Text({ text: 'A' }), Text({ text: 'B' }), Text({ text: 'C' })));
      const children = getChildren(updated);
      expect(children).toHaveLength(3);
      expect(children[0]).toBe(original[0]);
      expect(children[1]).toBe(original[1]);
      expect(children[2]).not.toBe(original[0]);
      expect(children[2]).not.toBe(original[1]);
      expect(children.map(child => child.getProperty('text'))).toEqual(['A', 'B', 'C']);
    });

    it('replaces only the child whose type changed mid-list', () => {
      const { graph, builder } = createBuilder();
      const root = builder.build(Column(Text({ text: 'A' }), Text({ text: 'B' }), Text({ text: 'C' })));
      const original = getChildren(root);
      const updated = builder.build(Column(Text({ text: 'A' }), Button({ text: 'B' }), Text({ text: 'C' })));
      const children = getChildren(updated);
      expect(children).toHaveLength(3);
      expect(children[0]).toBe(original[0]);
      expect(children[1].type).toBe(UiNodeType.Button);
      expect(children[1]).not.toBe(original[1]);
      expect(graph.hasNode(original[1].id)).toBe(true);
      // The Text that followed the replaced child is still a candidate
      // for the trailing definition, so it survives rather than being
      // rebuilt behind the type change.
      expect(children[2]).toBe(original[2]);
      expect(children.map(child => child.getProperty('text'))).toEqual(['A', 'B', 'C']);
    });

    it('matches unkeyed children around a keyed sibling that moved to the front', () => {
      const { builder } = createBuilder();
      const root = builder.build(Column(Text({ text: 'P' }), Text({ text: 'K', key: 'k' }), Text({ text: 'Q' })));
      const original = getChildren(root);
      const updated = builder.build(Column(Text({ text: 'K', key: 'k' }), Text({ text: 'P' }), Text({ text: 'Q' })));
      const children = getChildren(updated);
      // The key claims the middle node first, leaving a hole the
      // unkeyed definitions have to step over to reach the third.
      expect(children[0]).toBe(original[1]);
      expect(children[1]).toBe(original[0]);
      expect(children[2]).toBe(original[2]);
      expect(children.map(child => child.getProperty('text'))).toEqual(['K', 'P', 'Q']);
    });

    it('picks every child of the wanted type out of an alternating list', () => {
      const { graph, builder } = createBuilder();
      const root = builder.build(
        Column(
          Button({ text: 'b0' }),
          Text({ text: 't0' }),
          Button({ text: 'b1' }),
          Text({ text: 't1' }),
          Button({ text: 'b2' }),
          Text({ text: 't2' })
        )
      );
      const original = getChildren(root);
      const updated = builder.build(Column(Text({ text: 'A' }), Text({ text: 'B' }), Text({ text: 'C' })));
      const children = getChildren(updated);
      // Each definition takes the next Text along, stepping over the
      // Buttons between them; the Buttons match nothing and go. The
      // leading Button is the interesting one: it is never claimed, so
      // it can never be skipped on the grounds of being claimed.
      expect(children).toHaveLength(3);
      expect(children[0]).toBe(original[1]);
      expect(children[1]).toBe(original[3]);
      expect(children[2]).toBe(original[5]);
      expect(children.map(child => child.getProperty('text'))).toEqual(['A', 'B', 'C']);
      expect(graph.hasNode(original[0].id)).toBe(false);
      expect(graph.hasNode(original[2].id)).toBe(false);
      expect(graph.hasNode(original[4].id)).toBe(false);
    });

    it('matches a keyed sibling and an unkeyed one that swapped places', () => {
      const { builder } = createBuilder();
      const root = builder.build(
        Column(Text({ text: 'A', key: 'a' }), Text({ text: 'X' }), Text({ text: 'B', key: 'b' }))
      );
      const original = getChildren(root);
      const updated = builder.build(
        Column(Text({ text: 'A', key: 'a' }), Text({ text: 'B', key: 'b' }), Text({ text: 'X' }))
      );
      const children = getChildren(updated);
      expect(children[0]).toBe(original[0]);
      expect(children[1]).toBe(original[2]);
      expect(children[2]).toBe(original[1]);
      expect(children.map(child => child.getProperty('text'))).toEqual(['A', 'B', 'X']);
    });
  });

  describe('binding reconciliation', () => {
    it('keeps a binding when the Observable instance is unchanged', () => {
      const { graph, builder } = createBuilder();
      const text$ = new BehaviorSubject('Hello');
      const first = builder.build(Text({ text: text$ }));
      const before = graph.getBindingsForNode(first);
      const node = builder.build(Text({ text: text$ }));
      const after = graph.getBindingsForNode(node);
      expect(node).toBe(first);
      expect(after).toHaveLength(1);
      expect(after[0]).toBe(before[0]);
      expect(after[0].connected()).toBe(true);
    });

    it('rebinds when a different Observable instance is supplied', () => {
      const { graph, builder } = createBuilder();
      const first$ = new BehaviorSubject('First');
      const second$ = new BehaviorSubject('Second');
      const first = builder.build(Text({ text: first$ }));
      const before = graph.getBindingsForNode(first);
      const node = builder.build(Text({ text: second$ }));
      const after = graph.getBindingsForNode(node);
      expect(node).toBe(first);
      expect(after).toHaveLength(1);
      expect(after[0]).not.toBe(before[0]);
      expect(node.getProperty('text')).toBe('Second');
      expect(before[0].connected()).toBe(false);
    });

    it('creates a binding when a plain property becomes an Observable', () => {
      const { graph, builder } = createBuilder();
      const text$ = new BehaviorSubject('Hello');
      const node = builder.build(Text({ text: 'Goodbye' }));
      expect(graph.getBindingsForNode(node)).toHaveLength(0);
      const updated = builder.build(Text({ text: text$ }));
      expect(updated).toBe(node);
      expect(graph.getBindingsForNode(updated)).toHaveLength(1);
      expect(updated.getProperty('text')).toBe('Hello');
    });

    it('replaces a binding when an Observable becomes a plain value', () => {
      const { graph, builder } = createBuilder();
      const text$ = new BehaviorSubject('Hello');
      const first = builder.build(Text({ text: text$ }));
      const before = graph.getBindingsForNode(first);
      const node = builder.build(Text({ text: 'Goodbye' }));
      expect(node).toBe(first);
      expect(before[0].connected()).toBe(false);
      expect(graph.getBindingsForNode(node)).toHaveLength(0);
      expect(node.getProperty('text')).toBe('Goodbye');
    });

    it('unbinds a property that disappears from the definition', () => {
      const { graph, builder } = createBuilder();
      const text$ = new BehaviorSubject('Hello');
      const node = builder.build(Text({ text: text$, color: 'red' }));
      const binding = graph.getBindingsForNode(node)[0];
      builder.build(Text({ color: 'red' }));
      expect(binding.connected()).toBe(false);
      expect(graph.getBindingsForNode(node)).toHaveLength(0);
    });

    it('keeps pushing values to a preserved binding', () => {
      const { builder } = createBuilder();
      const text$ = new Subject<string>();
      const node = builder.build(Text({ text: text$ }));
      builder.build(Text({ text: text$ }));
      text$.next('First');
      expect(node.getProperty('text')).toBe('First');
      text$.next('Second');
      expect(node.getProperty('text')).toBe('Second');
    });
  });

  describe('moved bindings', () => {
    it('keeps bindings attached to a reordered node', () => {
      const { graph, builder } = createBuilder();
      const a$ = new BehaviorSubject('A');
      const root = builder.build(Column(Text({ text: a$, key: 'a' }), Text({ text: 'B', key: 'b' })));
      const aNode = getChildren(root)[0];
      const binding = graph.getBindingsForNode(aNode)[0];
      const updated = builder.build(Column(Text({ text: 'B', key: 'b' }), Text({ text: a$, key: 'a' })));
      const children = getChildren(updated);
      expect(children[1]).toBe(aNode);
      expect(graph.getBindingsForNode(aNode)[0]).toBe(binding);
      expect(aNode.getProperty('text')).toBe('A');
    });
  });
});

function getChildren(node: UiNode): UiNode[] {
  const children: UiNode[] = [];
  let child = node.firstChild;
  while (child !== null) {
    children.push(child);
    child = child.nextSibling;
  }
  return children;
}

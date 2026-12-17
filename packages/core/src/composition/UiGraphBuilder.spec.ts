import { BehaviorSubject, Subject } from 'rxjs';

import { describe, expect, it, vi } from 'vitest';

import { darkTheme } from '../environment/UiTheme';
import { UiEnvironmentKeys } from '../environment/UiEnvironmentKeys';
import { UiGraph } from '../graph/UiGraph';
import { UiNodeType } from '../graph/UiNodeType';
import { type UiNode } from '../graph/UiNode';
import { Box, Button, Column, Row, Text } from './UiComponents';
import { createElement } from './UiFactory';
import { UiGraphBuilder } from './UiGraphBuilder';

describe('UiGraphBuilder', () => {
  function createBuilder() {
    const graph = new UiGraph();
    const builder = new UiGraphBuilder(graph);
    return {
      graph,
      builder
    };
  }

  describe('build', () => {
    it('builds a single element', () => {
      const { graph, builder } = createBuilder();
      const definition = Text({
        text: 'Hello'
      });
      const node = builder.build(definition);
      expect(node.type).toBe(UiNodeType.Text);
      expect(graph.getNode(node.id)).toBe(node);
    });

    it('refuses a length that is not one where it is written, naming the element, so layout never meets it', () => {
      // A fresh builder for each: one that threw mid-build is not reused.
      expect(() => createBuilder().builder.build(Column({}, Box({ key: 'card', width: '100%' as never })))).toThrow(
        /Invalid 'width' on node '.*card'.*'100%'.*percent\(n\)/
      );
      expect(() => createBuilder().builder.build(Box({ width: Number.NaN }))).toThrow(
        /'width' must be a finite number/
      );
      // A builder that refused one builds the element again once it is right,
      // rather than finding the half-built one's id taken.
      const { builder } = createBuilder();
      expect(() => builder.build(Box({ key: 'card', width: '100%' as never }))).toThrow(/Invalid 'width'/);
      expect(() => builder.build(Box({ key: 'card', width: 100 }))).not.toThrow();
      // A good one, a percentage and auto all pass.
      expect(() =>
        createBuilder().builder.build(
          Box({ width: 40, height: 'auto' as never, minWidth: { unit: 'percent', value: 50 } as never })
        )
      ).not.toThrow();
    });

    it('keeps a key with a colon in it to one segment of the id, so it cannot spell another node’s', () => {
      const { graph, builder } = createBuilder();
      // Keyed by node ids, as a layers panel keys its rows: `a:0` would
      // otherwise be the id of the first child of the row keyed `a`.
      const root = builder.build(Column({}, Box({ key: 'a:0' }), Box({ key: 'a' }, Box({}))));
      const [first, second] = [root.firstChild!, root.firstChild!.nextSibling!];

      expect(first.id).toBe(`${root.id}:a%3A0`);
      expect(second.id).toBe(`${root.id}:a`);
      expect(second.firstChild!.id).toBe(`${root.id}:a:0`);
      expect(graph.getNode(`${root.id}:a:0`)).toBe(second.firstChild);
    });

    it('builds a nested tree', () => {
      const { graph, builder } = createBuilder();
      const definition = Column(
        Text({
          text: 'Hello'
        }),
        Row(
          Text({
            text: 'World'
          }),
          Button({
            text: 'Save'
          })
        )
      );
      const root = builder.build(definition);
      expect(root.type).toBe(UiNodeType.Column);
      const children = getChildren(root);
      expect(children).toHaveLength(2);
      expect(children[0].type).toBe(UiNodeType.Text);
      expect(children[1].type).toBe(UiNodeType.Row);
      const rowChildren = getChildren(children[1]);
      expect(rowChildren).toHaveLength(2);
      expect(rowChildren[0].type).toBe(UiNodeType.Text);
      expect(rowChildren[1].type).toBe(UiNodeType.Button);
      expect(graph.getNode(children[0].id)).toBe(children[0]);
    });

    it('preserves child ordering', () => {
      const { builder } = createBuilder();
      const definition = Column(
        Text({
          text: 'A'
        }),
        Text({
          text: 'B'
        }),
        Text({
          text: 'C'
        })
      );
      const root = builder.build(definition);
      const children = getChildren(root);
      expect(children.map(child => child.id)).toHaveLength(3);
      expect(children.map(child => child.getProperty('text'))).toEqual(['A', 'B', 'C']);
    });

    it('builds deeply nested trees', () => {
      const { builder } = createBuilder();
      const definition = Column(
        Row(
          Column(
            Row(
              Text({
                text: 'Deep'
              })
            )
          )
        )
      );
      const root = builder.build(definition);
      const row1 = getChildren(root)[0];
      const column = getChildren(row1)[0];
      const row2 = getChildren(column)[0];
      const text = getChildren(row2)[0];
      expect(text.type).toBe(UiNodeType.Text);
      expect(text.getProperty('text')).toBe('Deep');
    });
  });

  describe('ref prop', () => {
    it('hands the node to ref once, and null when the node is removed', () => {
      const graph = new UiGraph();
      const builder = new UiGraphBuilder(graph);
      const seen: (UiNode | null)[] = [];
      const ref = (node: UiNode | null) => seen.push(node);
      const root = builder.build(Column({}, Box({ ref, width: 10 })));
      expect(seen).toHaveLength(1);
      expect(seen[0]?.type).toBe(UiNodeType.Box);
      expect(root.firstChild?.properties.has('ref')).toBe(false);

      // Same callback identity: not called again.
      builder.build(Column({}, Box({ ref, width: 20 })));
      expect(seen).toHaveLength(1);

      builder.build(Column({}));
      expect(seen).toEqual([seen[0], null]);
    });

    it('hands over a node built this pass with its props and the environment it will be under', () => {
      // Found through gesso-components' Toast, whose placeholder's ref
      // opens the overlay with the placeholder's theme: mounted into a
      // dark tree that was already there, it read the default.
      const graph = new UiGraph();
      const builder = new UiGraphBuilder(graph);
      const shown = new BehaviorSubject<ReturnType<typeof Box>[]>([]);
      builder.build(Column({ theme: darkTheme }, Column({}, shown)));
      let theme: unknown;
      let width: unknown;
      shown.next([
        Box({
          ref: (node: UiNode | null) => {
            theme = node?.environment?.get(UiEnvironmentKeys.theme);
            width = node?.getProperty('width');
          },
          width: 10
        })
      ]);
      expect(theme).toBe(darkTheme);
      // Written though it comes after `ref` among the props.
      expect(width).toBe(10);
    });
  });

  describe('plain properties', () => {
    it('writes plain properties to the node', () => {
      const { builder } = createBuilder();
      const definition = Text({
        text: 'Hello'
      });
      const node = builder.build(definition);
      expect(node.getProperty('text')).toBe('Hello');
    });

    it('writes multiple properties', () => {
      const { builder } = createBuilder();
      const definition = Text({
        text: 'Hello',
        fontSize: 20
      });

      const node = builder.build(definition);
      expect(node.getProperty('text')).toBe('Hello');
      expect(node.getProperty('fontSize')).toBe(20);
    });
  });

  describe('container props', () => {
    it('writes flex props declared on a Column', () => {
      const { builder } = createBuilder();
      const root = builder.build(Column({ gap: 8, padding: 4 }, Text({ text: 'A' }), Text({ text: 'B' })));
      expect(root.type).toBe(UiNodeType.Column);
      expect(root.getProperty('gap')).toBe(8);
      expect(root.getProperty('padding')).toBe(4);
      const children = getChildren(root);
      expect(children).toHaveLength(2);
      expect(children.map(child => child.getProperty('text'))).toEqual(['A', 'B']);
    });

    it('writes alignment props declared on a Row', () => {
      const { builder } = createBuilder();
      const root = builder.build(Row({ x: 'center', y: 'center' }, Text({ text: 'A' })));
      expect(root.type).toBe(UiNodeType.Row);
      expect(root.getProperty('x')).toBe('center');
      expect(root.getProperty('y')).toBe('center');
    });

    it('draws an element without a prop no property definition declares, says so once, and names the closest one', () => {
      // It threw, and under a component's Observable children the throw went to RxJS as an unhandled error: the
      // element was not drawn with all it held, and nothing on the screen said why (a column given borders={…}).
      const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
      try {
        const { builder } = createBuilder();
        const root = builder.build(createElement(UiNodeType.Row, { widht: 100, padding: 4 }, [Text({ text: 'A' })]));
        expect(root.getProperty('padding')).toBeDefined();
        expect(root.getProperty('widht' as never)).toBeUndefined();
        expect(builder.unknownPropsOf(root)).toEqual([{ name: 'widht', suggestion: 'width' }]);
        expect(warn.mock.calls.map(call => String(call[0]))).toEqual([
          expect.stringMatching(
            /^Gesso: 'widht' is not a prop of row, so it is drawn without it\. Did you mean 'width'\?/
          )
        ]);
        // Once a name and kind of element.
        builder.build(createElement(UiNodeType.Row, { widht: 200 }));
        expect(warn).toHaveBeenCalledTimes(1);
        // CSS names that Gesso spells differently are the common case; a misspelt handler is named as one.
        expect(builder.unknownPropsOf(builder.build(createElement(UiNodeType.Row, { alignItems: 'center' })))).toEqual([
          expect.objectContaining({ name: 'alignItems' })
        ]);
        expect(builder.unknownPropsOf(builder.build(createElement(UiNodeType.Row, { onClik: 'x' })))).toEqual([
          { name: 'onClik', suggestion: 'onClick' }
        ]);
        // Bound to an Observable as well: nothing is bound.
        const bound = builder.build(createElement(UiNodeType.Row, { colour: new BehaviorSubject('#fff') }));
        expect(builder.unknownPropsOf(bound)).toEqual([{ name: 'colour', suggestion: 'color' }]);
        expect(bound.getProperty('colour' as never)).toBeUndefined();
      } finally {
        warn.mockRestore();
      }
    });

    it('still rejects an event prop that is not a function', () => {
      expect(() => createBuilder().builder.build(createElement(UiNodeType.Row, { onClick: 'x' }))).toThrow(
        /Event prop 'onClick' on node 'root:0' must be a function/
      );
    });

    it('accepts every registered property, key and ref', () => {
      const { builder } = createBuilder();
      const seen: unknown[] = [];
      const root = builder.build(
        createElement(
          UiNodeType.Column,
          { key: 'k', ref: (node: unknown) => seen.push(node), hitTestable: false, virtualIndex: 3 },
          [Text({ text: 'A' })]
        )
      );
      expect(root.getProperty('hitTestable')).toBe(false);
      expect(root.getProperty('virtualIndex')).toBe(3);
      expect(seen).toEqual([root]);
    });
  });

  describe('reactive properties', () => {
    it('creates a binding for an Observable property', () => {
      const { graph, builder } = createBuilder();
      const text$ = new BehaviorSubject('Hello');
      const definition = Text({
        text: text$
      });
      const node = builder.build(definition);
      expect(node.getProperty('text')).toBe('Hello');
      const bindings = graph.getBindingsForNode(node);
      expect(bindings).toHaveLength(1);
    });

    it('receives subsequent Observable values', () => {
      const { builder } = createBuilder();
      const text$ = new BehaviorSubject('Hello');
      const definition = Text({
        text: text$
      });
      const node = builder.build(definition);
      expect(node.getProperty('text')).toBe('Hello');
      text$.next('World');
      expect(node.getProperty('text')).toBe('World');
    });

    it('does not create a binding for plain values', () => {
      const { graph, builder } = createBuilder();
      const definition = Text({
        text: 'Hello'
      });
      const node = builder.build(definition);
      const bindings = graph.getBindingsForNode(node);
      expect(bindings).toHaveLength(0);
    });

    it('handles multiple reactive properties', () => {
      const { graph, builder } = createBuilder();
      const text$ = new BehaviorSubject('Hello');
      const size$ = new BehaviorSubject(20);
      const definition = Text({
        text: text$,
        fontSize: size$
      });
      const node = builder.build(definition);
      expect(node.getProperty('text')).toBe('Hello');
      expect(node.getProperty('fontSize')).toBe(20);
      const bindings = graph.getBindingsForNode(node);
      expect(bindings).toHaveLength(2);
    });

    it('updates the runtime property when the Observable changes', () => {
      const { builder } = createBuilder();
      const subject = new Subject<string>();
      const definition = Text({
        text: subject
      });
      const node = builder.build(definition);
      subject.next('First');
      expect(node.getProperty('text')).toBe('First');
      subject.next('Second');
      expect(node.getProperty('text')).toBe('Second');
    });
  });
});

/**
 * Converts the linked-list child structure into an array.
 *
 * This helper intentionally uses the public tree relationships
 * rather than reaching into UiGraph's internal storage.
 */
function getChildren(node: UiNode): UiNode[] {
  const children: UiNode[] = [];
  let child = node.firstChild;
  while (child !== null) {
    children.push(child);
    child = child.nextSibling;
  }
  return children;
}

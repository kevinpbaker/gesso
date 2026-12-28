import { BehaviorSubject } from 'rxjs';

import { describe, expect, it } from 'vitest';

import { type UiChild, type UiNode, UiNodeType } from 'gesso-core';
import { UiGraph, UiGraphBuilder } from 'gesso-core/internal';
import { ComponentHostResolver } from '../ComponentHostResolver';
import type { Inputs } from '../FunctionComponent';
import { ServiceRegistry } from '../service/ServiceRegistry';

/**
 * A mapped list keyed by number beside children with no key, as it is
 * written in JSX. The unkeyed child at index 1 and the child keyed 1
 * were given one id, and the unkeyed child was gone from the screen
 * with nothing said: a `<row>` in a story map's mock, a header component
 * above a list of rows keyed by a record's id.
 */
function Label(inputs: Inputs<{ text: string }>) {
  return <text>{inputs.text}</text>;
}

function Title(inputs: Inputs<{ text: string }>) {
  return <text fontSize={20}>{inputs.text}</text>;
}

function createHarness() {
  const graph = new UiGraph();
  const resolver = new ComponentHostResolver(new ServiceRegistry());
  const builder = new UiGraphBuilder(graph, { components: resolver });
  return { graph, builder, resolver };
}

function children(node: UiNode): UiNode[] {
  const result: UiNode[] = [];
  for (let child = node.firstChild; child !== null; child = child.nextSibling) {
    result.push(child);
  }
  return result;
}

function texts(node: UiNode): unknown[] {
  const text = node.getProperty('text');
  return [...(text === undefined ? [] : [text]), ...children(node).flatMap(texts)];
}

describe('number keys beside unkeyed children, in JSX', () => {
  it('builds the unkeyed row at index 1 beside a list keyed from 1', () => {
    const { builder } = createHarness();
    const root = builder.build(
      <box>
        <paint />
        <row />
        {[1, 2, 3].map(n => (
          <box key={n} />
        ))}
      </box>
    );
    expect(children(root).map(child => child.type)).toEqual([
      UiNodeType.Paint,
      UiNodeType.Row,
      UiNodeType.Box,
      UiNodeType.Box,
      UiNodeType.Box
    ]);
  });

  it('builds it when the keys are the numbers as strings', () => {
    const { builder } = createHarness();
    const root = builder.build(
      <box>
        <paint />
        <row />
        {['1', '2', '3'].map(n => (
          <box key={n} />
        ))}
      </box>
    );
    expect(children(root)).toHaveLength(5);
  });

  it('mounts an unkeyed component beside components keyed by number', () => {
    const { builder } = createHarness();
    const root = builder.build(
      <column>
        <Title text="Mugs" />
        <Title text="in stock" />
        {[0, 1, 2].map(n => (
          <Label key={n} text={`mug ${n}`} />
        ))}
      </column>
    );
    expect(children(root)).toHaveLength(5);
    expect(texts(root)).toEqual(['Mugs', 'in stock', 'mug 0', 'mug 1', 'mug 2']);
  });

  it('keeps each of those components on its own anchor when they are built again', () => {
    const { builder } = createHarness();
    const view = (count: number) => (
      <column>
        <Title text="Mugs" />
        {Array.from({ length: count }, (_, n) => (
          <Label key={n} text={`mug ${n}`} />
        ))}
      </column>
    );
    const first = children(builder.build(view(2)));
    const second = children(builder.build(view(3)));
    expect(second.slice(0, 3)).toEqual(first);
    expect(texts(second[0]!)).toEqual(['Mugs']);
    expect(second.slice(1).flatMap(texts)).toEqual(['mug 0', 'mug 1', 'mug 2']);
  });

  it('refuses two components with one key, naming the key and the parent', () => {
    const { builder } = createHarness();
    expect(() =>
      builder.build(
        <column>
          <Title key="a" text="one" />
          <Label key="a" text="two" />
        </column>
      )
    ).toThrow("Duplicate key 'a' in parent 'root:0': two of its children claim it.");
  });

  it('refuses them on a later build as well', () => {
    const { builder } = createHarness();
    const view = (second: string) => (
      <column>
        <Label key="a" text="one" />
        <Label key={second} text="two" />
      </column>
    );
    builder.build(view('b'));
    expect(() => builder.build(view('a'))).toThrow("Duplicate key 'a' in parent 'root:0'");
  });
});

describe('a key that reads as a part of an anchor’s id', () => {
  it('keeps the children of an element keyed `fragment` beside a stream of children', () => {
    // The stream at index 1 is anchored at `parent:fragment:1`, which was
    // also the second child of the element keyed `fragment`.
    const { builder } = createHarness();
    const stream = new BehaviorSubject<UiChild>(<text>streamed</text>);
    const root = builder.build(
      <column>
        <row key="fragment">
          <text>a</text>
          <text>b</text>
        </row>
        {stream}
      </column>
    );
    expect(texts(root)).toEqual(['a', 'b', 'streamed']);
  });

  it('keeps the children of an element keyed `component` beside a keyed component', () => {
    const { builder } = createHarness();
    const root = builder.build(
      <column>
        <row key="component">
          <text key="x">a</text>
        </row>
        <Label key="x" text="b" />
      </column>
    );
    expect(texts(root)).toEqual(['a', 'b']);
  });
});

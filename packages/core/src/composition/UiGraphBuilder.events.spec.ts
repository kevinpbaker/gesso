import { describe, expect, it, vi } from 'vitest';

import { UiGraph } from '../graph/UiGraph';
import type { UiNode } from '../graph/UiNode';
import { UiInputDispatcher } from '../input/UiInputDispatcher';
import { UiEventType, UiPointerEvent } from '../input/UiInputEvent';
import { UiNodeType } from '../graph/UiNodeType';
import { Box, Column } from './UiComponents';
import { createElement } from './UiFactory';
import { UiGraphBuilder } from './UiGraphBuilder';

function createHarness() {
  const graph = new UiGraph();
  const dispatcher = new UiInputDispatcher();
  const builder = new UiGraphBuilder(graph, { dispatcher });
  return { graph, dispatcher, builder };
}

function click(dispatcher: UiInputDispatcher, node: UiNode): void {
  dispatcher.dispatch(new UiPointerEvent(UiEventType.Click, 0, 0, 0), node);
}

function firstChild(node: UiNode): UiNode {
  const child = node.firstChild;
  if (child === null) {
    throw new Error('expected a child');
  }
  return child;
}

describe('UiGraphBuilder event props', () => {
  it('registers an on* handler and invokes it on dispatch', () => {
    const { dispatcher, builder } = createHarness();
    const onClick = vi.fn();

    const column = builder.build(Column(Box({ onClick })));
    click(dispatcher, firstChild(column));

    expect(onClick).toHaveBeenCalledTimes(1);
  });

  it('does not write the handler as a node property', () => {
    const { builder } = createHarness();

    const column = builder.build(Column(Box({ onClick: () => {} })));

    expect(firstChild(column).getProperty('onClick')).toBeUndefined();
  });

  it('keeps the existing binding when the handler identity is unchanged', () => {
    const { graph, builder } = createHarness();
    const onClick = vi.fn();

    const column = builder.build(Column(Box({ onClick })));
    const node = firstChild(column);
    const before = graph.getEventBindingsForNode(node)[0];

    builder.build(Column(Box({ onClick })));

    expect(graph.getEventBindingsForNode(node)[0]).toBe(before);
  });

  it('replaces the binding when the handler changes', () => {
    const { dispatcher, builder } = createHarness();
    const first = vi.fn();
    const second = vi.fn();

    const column = builder.build(Column(Box({ onClick: first })));
    builder.build(Column(Box({ onClick: second })));
    click(dispatcher, firstChild(column));

    expect(first).not.toHaveBeenCalled();
    expect(second).toHaveBeenCalledTimes(1);
  });

  it('removes the binding when the prop disappears', () => {
    const { graph, dispatcher, builder } = createHarness();
    const onClick = vi.fn();

    const column = builder.build(Column(Box({ onClick })));
    const node = firstChild(column);

    builder.build(Column(Box({})));
    click(dispatcher, node);

    expect(onClick).not.toHaveBeenCalled();
    expect(graph.getEventBindingsForNode(node)).toHaveLength(0);
    expect(dispatcher.hasListeners(UiEventType.Click)).toBe(false);
  });

  it('tears down handlers when the node is removed', () => {
    const { dispatcher, builder } = createHarness();
    const onClick = vi.fn();

    const column = builder.build(Column(Box({ onClick })));
    const node = firstChild(column);

    builder.build(Column());

    click(dispatcher, node);
    expect(onClick).not.toHaveBeenCalled();
    expect(dispatcher.hasListeners(UiEventType.Click)).toBe(false);
  });

  it('binds several event types on one node independently', () => {
    const { dispatcher, builder } = createHarness();
    const onClick = vi.fn();
    const onPointerDown = vi.fn();

    const column = builder.build(Column(Box({ onClick, onPointerDown })));
    const node = firstChild(column);

    click(dispatcher, node);
    dispatcher.dispatch(new UiPointerEvent(UiEventType.PointerDown, 0, 0, 1), node);

    expect(onClick).toHaveBeenCalledTimes(1);
    expect(onPointerDown).toHaveBeenCalledTimes(1);
  });

  it('throws on an unrecognized on* handler name', () => {
    const { builder } = createHarness();

    // A compile error through the typed factories; createElement is the untyped path.
    expect(() => builder.build(Column(createElement(UiNodeType.Box, { onClicked: () => {} })))).toThrow(
      /Unknown event prop 'onClicked'/
    );
  });

  it('rejects a non-function value on a known on* prop', () => {
    const { builder } = createHarness();

    expect(() => builder.build(Column(createElement(UiNodeType.Box, { onClick: 'label' })))).toThrow(
      /Event prop 'onClick' on node '.*' must be a function, got a string/
    );
  });

  it('takes an absent handler as none, and takes one off when it goes', () => {
    // Mockz's D19: a row given onClick={onPress} with onPress undefined lost the whole modal body.
    const { graph, dispatcher, builder } = createHarness();
    const onClick = vi.fn();
    const column = builder.build(Column(Box({ onClick })));
    const node = firstChild(column);
    expect(graph.getEventBindingsForNode(node)).toHaveLength(1);

    builder.build(Column(createElement(UiNodeType.Box, { onClick: undefined })));
    expect(firstChild(column)).toBe(node);
    expect(graph.getEventBindingsForNode(node)).toHaveLength(0);
    click(dispatcher, node);
    expect(onClick).not.toHaveBeenCalled();

    expect(() => builder.build(Column(createElement(UiNodeType.Box, { onClick: null })))).not.toThrow();
  });

  it('says where the element is written when its transition is wrong', () => {
    const { builder } = createHarness();
    const element = {
      ...createElement(UiNodeType.Box, { transition: { duration: 200 } } as never),
      source: { fileName: 'src/Card.tsx', lineNumber: 8, columnNumber: 7 }
    };

    expect(() => builder.build(Column(element))).toThrow(
      /names 'duration', which is not a UI property\. .*The element is written at src\/Card\.tsx:8:7\./
    );
  });

  it('says where the element is written when its prop is wrong', () => {
    const { builder } = createHarness();
    const element = {
      ...createElement(UiNodeType.Box, { onClick: { emit: () => {} } }),
      source: { fileName: 'src/editor/FrameSizes.tsx', lineNumber: 57, columnNumber: 5 }
    };

    expect(() => builder.build(Column(element))).toThrow(
      /must be a function, got .*\. The element is written at src\/editor\/FrameSizes\.tsx:57:5\./
    );
  });

  it('warns once and ignores handlers when built without a dispatcher', () => {
    const graph = new UiGraph();
    const builder = new UiGraphBuilder(graph);
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});

    try {
      builder.build(Column(Box({ onClick: () => {} }), Box({ onPointerDown: () => {} })));

      expect(warn).toHaveBeenCalledTimes(1);
      expect(String(warn.mock.calls[0][0])).toMatch(/without a dispatcher/);
    } finally {
      warn.mockRestore();
    }
  });
});

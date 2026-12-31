import { describe, expect, it } from 'vitest';

import { UiNodeType } from '../graph/UiNodeType';
import { LayoutHarness } from './LayoutTestUtils';
import { Constraints } from './LayoutTypes';

/**
 * A container whose padding uses up its height or width. Browsers lay its
 * children out at their own size and let them run over.
 */
describe('LayoutEngine with no room left', () => {
  function placed(
    outer: { type: UiNodeType; props: Record<string, unknown> },
    middle: { type: UiNodeType; props: Record<string, unknown> } = { type: UiNodeType.Row, props: {} }
  ) {
    const h = new LayoutHarness();
    const make = (id: string, type: UiNodeType, props: Record<string, unknown>) => {
      const node = h.createNode(id, type);
      Object.entries(props).forEach(([name, value]) => node.setProperty(name, value));
      return node;
    };
    const root = make('page', UiNodeType.Column, { x: 'start' });
    const box = make('box', outer.type, outer.props);
    const child = make('child', middle.type, middle.props);
    const leaf = make('leaf', UiNodeType.Box, { width: 60, height: 30, flexShrink: 0 });
    h.append(root, box);
    h.append(box, child);
    h.append(child, leaf);
    h.layout(root, Constraints.loose(400, 400));
    return { box: h.record(box), child: h.record(child), leaf: h.record(leaf) };
  }

  for (const room of [0, 1]) {
    it(`centres a row's child over ${room} pixels of height`, () => {
      const { box, child, leaf } = placed({
        type: UiNodeType.Row,
        props: { width: 200, height: 48 + room, paddingTop: 24, paddingBottom: 24, y: 'center' }
      });
      expect(box.height).toBe(48 + room);
      expect(child.height).toBe(30);
      expect(leaf.height).toBe(30);
      expect(child.y).toBe(24 + room / 2 - 15);
    });
  }

  it('keeps the size of a child at the start or the end of a row', () => {
    for (const [y, top] of [
      ['start', 24],
      ['end', -6]
    ] as const) {
      const { child } = placed({ type: UiNodeType.Row, props: { width: 200, height: 48, padding: 24, y } });
      expect(child).toMatchObject({ y: top, height: 30 });
    }
  });

  it("keeps the width of a column's child", () => {
    const { child } = placed({ type: UiNodeType.Column, props: { width: 40, height: 200, padding: 20, x: 'center' } });
    expect(child).toMatchObject({ x: -10, width: 60, height: 30 });
  });

  it("keeps the size of a stack's child", () => {
    const { child } = placed({
      type: UiNodeType.Box,
      props: { width: 48, height: 48, padding: 24, x: 'center', y: 'center' }
    });
    expect(child).toMatchObject({ x: -6, y: 9, width: 60, height: 30 });
  });

  it('keeps it through a chain of boxes that have no room either', () => {
    const { leaf } = placed(
      { type: UiNodeType.Row, props: { width: 200, height: 48, padding: 24, y: 'center' } },
      { type: UiNodeType.Row, props: { padding: 4, y: 'center' } }
    );
    expect(leaf).toMatchObject({ width: 60, height: 30 });
  });

  it('still makes a stretched child as high as the room, which is nothing', () => {
    const { child } = placed({ type: UiNodeType.Row, props: { width: 200, height: 48, padding: 24 } });
    expect(child.height).toBe(0);
  });

  it('still holds a child to a maximum of 0 of its own', () => {
    const { child } = placed(
      { type: UiNodeType.Row, props: { width: 200, height: 48, padding: 24, y: 'center' } },
      { type: UiNodeType.Row, props: { maxHeight: 0 } }
    );
    expect(child.height).toBe(0);
  });
});

import { describe, expect, it } from 'vitest';

import { UiNodeType } from '../graph/UiNodeType';
import { LayoutHarness } from './LayoutTestUtils';
import { Constraints } from './LayoutTypes';
import { percent } from './UiLength';

describe('LayoutEngine flex (Row/Column)', () => {
  function columnHarness(children: Array<{ id: string; width: number; height: number }>) {
    const harness = new LayoutHarness();
    const root = harness.createNode('app', UiNodeType.Column);
    for (const c of children) {
      const node = harness.createNode(c.id, UiNodeType.Box);
      node.setProperty('width', c.width);
      node.setProperty('height', c.height);
      harness.append(root, node);
    }
    harness.layout(root, Constraints.loose(300, 200));
    return { harness, root };
  }

  it('leaves a line that fits to within float noise unflexed', () => {
    // 0.1 + 0.2 + 0.3 is 0.6000000000000001, so a row exactly 0.6 wide
    // is "short" by 1e-16. Shrinking by that moved a fixed width off
    // its own value; the items should come out exactly as written.
    const harness = new LayoutHarness();
    const root = harness.createNode('app', UiNodeType.Row);
    root.setProperty('width', 0.6);
    const widths = [0.1, 0.2, 0.3];
    const items = widths.map((width, i) => {
      const node = harness.createNode(`item${i}`, UiNodeType.Box);
      node.setProperty('width', width);
      node.setProperty('height', 10);
      return node;
    });
    harness.append(root, ...items);
    harness.layout(root, Constraints.loose(300, 200));
    expect(items.map(node => harness.record(node).width)).toEqual(widths);
  });

  describe('measurement', () => {
    it('measures the column as the max cross size and summed main size', () => {
      const { harness, root } = columnHarness([
        { id: 'a', width: 40, height: 20 },
        { id: 'b', width: 60, height: 30 }
      ]);
      // Shrink-wrapped: the root fills bounded constraints, so measure
      // it without any.
      harness.layout(root, Constraints.unbounded());
      const rec = harness.record(root);
      expect(rec.measuredWidth).toBe(60);
      expect(rec.measuredHeight).toBe(50);
    });

    it('accounts for gap in the main axis', () => {
      const harness = new LayoutHarness();
      const root = harness.createNode('app', UiNodeType.Column);
      root.setProperty('gap', 10);
      const a = harness.createNode('a', UiNodeType.Box);
      const b = harness.createNode('b', UiNodeType.Box);
      a.setProperty('height', 20);
      b.setProperty('height', 30);
      harness.append(root, a, b);
      harness.layout(root, Constraints.unbounded());
      expect(harness.record(root).measuredHeight).toBe(60);
    });

    it('measures a row cross axis from the tallest child', () => {
      const harness = new LayoutHarness();
      const root = harness.createNode('app', UiNodeType.Row);
      const a = harness.createNode('a', UiNodeType.Box);
      const b = harness.createNode('b', UiNodeType.Box);
      a.setProperty('width', 40);
      a.setProperty('height', 20);
      b.setProperty('width', 60);
      b.setProperty('height', 30);
      harness.append(root, a, b);
      harness.layout(root, Constraints.unbounded());
      const rec = harness.record(root);
      expect(rec.measuredWidth).toBe(100);
      expect(rec.measuredHeight).toBe(30);
    });
  });

  describe('main axis placement', () => {
    it('stacks column children from the top', () => {
      const { harness } = columnHarness([
        { id: 'a', width: 40, height: 20 },
        { id: 'b', width: 60, height: 30 }
      ]);
      expect(harness.box(harness.graph.requireNode('a'))).toEqual({ x: 0, y: 0, width: 40, height: 20 });
      expect(harness.box(harness.graph.requireNode('b'))).toEqual({ x: 0, y: 20, width: 60, height: 30 });
    });

    it('lays out row children from the left', () => {
      const harness = new LayoutHarness();
      const root = harness.createNode('app', UiNodeType.Row);
      const a = harness.createNode('a', UiNodeType.Box);
      const b = harness.createNode('b', UiNodeType.Box);
      a.setProperty('width', 40);
      a.setProperty('height', 20);
      b.setProperty('width', 60);
      b.setProperty('height', 30);
      harness.append(root, a, b);
      harness.layout(root, Constraints.loose(300, 200));
      expect(harness.box(a)).toEqual({ x: 0, y: 0, width: 40, height: 20 });
      expect(harness.box(b)).toEqual({ x: 40, y: 0, width: 60, height: 30 });
    });

    it('applies gap between children', () => {
      const harness = new LayoutHarness();
      const root = harness.createNode('app', UiNodeType.Column);
      root.setProperty('gap', 10);
      const a = harness.createNode('a', UiNodeType.Box);
      const b = harness.createNode('b', UiNodeType.Box);
      a.setProperty('height', 20);
      b.setProperty('height', 30);
      harness.append(root, a, b);
      harness.layout(root, Constraints.loose(300, 200));
      expect(harness.box(a).y).toBe(0);
      expect(harness.box(b).y).toBe(30);
    });

    it('offsets content by padding', () => {
      const harness = new LayoutHarness();
      const root = harness.createNode('app', UiNodeType.Column);
      root.setProperty('padding', 10);
      const a = harness.createNode('a', UiNodeType.Box);
      const b = harness.createNode('b', UiNodeType.Box);
      a.setProperty('height', 20);
      b.setProperty('height', 30);
      harness.append(root, a, b);
      harness.layout(root, Constraints.loose(300, 200));
      // Children without a width stretch across the padded content box.
      expect(harness.box(a)).toEqual({ x: 10, y: 10, width: 280, height: 20 });
      expect(harness.box(b)).toEqual({ x: 10, y: 30, width: 280, height: 30 });
    });
  });

  describe('flex grow and shrink', () => {
    it('distributes free space to a growing child', () => {
      const harness = new LayoutHarness();
      const root = harness.createNode('app', UiNodeType.Row);
      const a = harness.createNode('a', UiNodeType.Box);
      const b = harness.createNode('b', UiNodeType.Box);
      a.setProperty('width', 40);
      a.setProperty('height', 20);
      b.setProperty('width', 60);
      b.setProperty('height', 30);
      b.setProperty('flexGrow', 1);
      harness.append(root, a, b);
      harness.layout(root, Constraints.loose(300, 200));
      expect(harness.box(a)).toEqual({ x: 0, y: 0, width: 40, height: 20 });
      expect(harness.box(b)).toEqual({ x: 40, y: 0, width: 260, height: 30 });
    });

    it('distributes free space proportionally to grow weights', () => {
      const harness = new LayoutHarness();
      const root = harness.createNode('app', UiNodeType.Row);
      const a = harness.createNode('a', UiNodeType.Box);
      const b = harness.createNode('b', UiNodeType.Box);
      a.setProperty('flexGrow', 1);
      b.setProperty('flexGrow', 2);
      harness.append(root, a, b);
      harness.layout(root, Constraints.loose(300, 200));
      expect(harness.box(a).width).toBe(100);
      expect(harness.box(b).width).toBe(200);
    });

    it('shrinks children to fit overflow', () => {
      const harness = new LayoutHarness();
      const root = harness.createNode('app', UiNodeType.Row);
      const a = harness.createNode('a', UiNodeType.Box);
      const b = harness.createNode('b', UiNodeType.Box);
      a.setProperty('width', 60);
      a.setProperty('height', 20);
      b.setProperty('width', 60);
      b.setProperty('height', 20);
      harness.append(root, a, b);
      harness.layout(root, Constraints.loose(100, 50));
      expect(harness.box(a)).toEqual({ x: 0, y: 0, width: 50, height: 20 });
      expect(harness.box(b)).toEqual({ x: 50, y: 0, width: 50, height: 20 });
    });

    it('respects flexShrink zero', () => {
      const harness = new LayoutHarness();
      const root = harness.createNode('app', UiNodeType.Row);
      const a = harness.createNode('a', UiNodeType.Box);
      const b = harness.createNode('b', UiNodeType.Box);
      a.setProperty('width', 60);
      a.setProperty('height', 20);
      b.setProperty('width', 60);
      b.setProperty('height', 20);
      b.setProperty('flexShrink', 0);
      harness.append(root, a, b);
      harness.layout(root, Constraints.loose(100, 50));
      expect(harness.box(a).width).toBe(40);
      expect(harness.box(b).width).toBe(60);
    });

    it('applies flexBasis on the main axis', () => {
      const harness = new LayoutHarness();
      const root = harness.createNode('app', UiNodeType.Row);
      const a = harness.createNode('a', UiNodeType.Box);
      a.setProperty('width', 200);
      a.setProperty('height', 20);
      a.setProperty('flexBasis', 100);
      harness.append(root, a);
      harness.layout(root, Constraints.loose(300, 200));
      expect(harness.box(a).width).toBe(100);
    });
  });

  describe('justify content', () => {
    it('centers on the main axis', () => {
      const harness = new LayoutHarness();
      const root = harness.createNode('app', UiNodeType.Column);
      root.setProperty('y', 'center');
      const a = harness.createNode('a', UiNodeType.Box);
      a.setProperty('width', 40);
      a.setProperty('height', 20);
      harness.append(root, a);
      harness.layout(root, Constraints.loose(300, 200));
      expect(harness.box(a)).toEqual({ x: 0, y: 90, width: 40, height: 20 });
    });

    it('pins to the end', () => {
      const harness = new LayoutHarness();
      const root = harness.createNode('app', UiNodeType.Column);
      root.setProperty('y', 'end');
      const a = harness.createNode('a', UiNodeType.Box);
      a.setProperty('height', 20);
      harness.append(root, a);
      harness.layout(root, Constraints.loose(300, 200));
      expect(harness.box(a).y).toBe(180);
    });

    it('spaces children evenly', () => {
      const harness = new LayoutHarness();
      const root = harness.createNode('app', UiNodeType.Column);
      root.setProperty('y', 'space-evenly');
      const a = harness.createNode('a', UiNodeType.Box);
      const b = harness.createNode('b', UiNodeType.Box);
      a.setProperty('height', 20);
      b.setProperty('height', 30);
      harness.append(root, a, b);
      harness.layout(root, Constraints.loose(300, 200));
      expect(harness.box(a).y).toBeCloseTo(50);
      expect(harness.box(b).y).toBeCloseTo(120);
    });

    it('splits space between children', () => {
      const harness = new LayoutHarness();
      const root = harness.createNode('app', UiNodeType.Column);
      root.setProperty('y', 'space-between');
      const a = harness.createNode('a', UiNodeType.Box);
      const b = harness.createNode('b', UiNodeType.Box);
      a.setProperty('height', 20);
      b.setProperty('height', 30);
      harness.append(root, a, b);
      harness.layout(root, Constraints.loose(300, 200));
      expect(harness.box(a).y).toBe(0);
      expect(harness.box(b).y).toBe(170);
    });

    it('leaves space around children', () => {
      const harness = new LayoutHarness();
      const root = harness.createNode('app', UiNodeType.Column);
      root.setProperty('y', 'space-around');
      const a = harness.createNode('a', UiNodeType.Box);
      a.setProperty('height', 20);
      harness.append(root, a);
      harness.layout(root, Constraints.loose(300, 200));
      expect(harness.box(a).y).toBeCloseTo(90);
    });

    describe('items longer than their line', () => {
      /** A 40-wide row holding one 100-wide item that cannot shrink, aligned by `x`. */
      function overflowing(x: string, props: Record<string, unknown> = {}) {
        const harness = new LayoutHarness();
        const root = harness.createNode('app', UiNodeType.Column);
        const row = harness.createNode('row', UiNodeType.Row);
        row.setProperty('width', 40);
        row.setProperty('x', x);
        for (const [name, value] of Object.entries(props)) {
          row.setProperty(name, value);
        }
        const a = harness.createNode('a', UiNodeType.Box);
        a.setProperty('width', 100);
        a.setProperty('height', 10);
        a.setProperty('flexShrink', 0);
        harness.append(row, a);
        harness.append(root, row);
        harness.layout(root, Constraints.loose(300, 200));
        return harness.box(a);
      }

      it('overflows a centered line by half on each side, as CSS does', () => {
        // CSS: `justify-content: center` with negative free space overflows equally both ways.
        expect(overflowing('center').x).toBe(-30);
      });

      it('overflows an end-aligned line at its start', () => {
        expect(overflowing('end').x).toBe(-60);
      });

      it('keeps a start-aligned or spread line at its start', () => {
        expect(overflowing('start').x).toBe(0);
        expect(overflowing('space-between').x).toBe(0);
      });

      it('keeps a centered line at the start of a scroll container, where all of it can be scrolled to', () => {
        expect(overflowing('center', { overflow: 'scroll' }).x).toBe(0);
      });

      it('overflows a centered line that hides its overflow, so the middle shows', () => {
        expect(overflowing('center', { overflow: 'hidden' }).x).toBe(-30);
      });

      it('mirrors an end-aligned overflow in a reversed row', () => {
        // `row-reverse` with `justify-content: flex-end`: the overflow is at the main start, which is the right.
        expect(overflowing('end', { direction: 'row-reverse' }).x).toBe(0);
      });
    });
  });

  describe('cross axis alignment', () => {
    it('defaults to start', () => {
      const { harness } = columnHarness([{ id: 'a', width: 40, height: 20 }]);
      expect(harness.box(harness.graph.requireNode('a')).x).toBe(0);
    });

    it('centers with y cross-axis alignment', () => {
      const harness = new LayoutHarness();
      const root = harness.createNode('app', UiNodeType.Column);
      root.setProperty('x', 'center');
      const a = harness.createNode('a', UiNodeType.Box);
      a.setProperty('width', 40);
      a.setProperty('height', 20);
      harness.append(root, a);
      harness.layout(root, Constraints.loose(300, 200));
      expect(harness.box(a).x).toBe(130);
    });

    it('pins to the end with cross-axis alignment', () => {
      const harness = new LayoutHarness();
      const root = harness.createNode('app', UiNodeType.Column);
      root.setProperty('x', 'end');
      const a = harness.createNode('a', UiNodeType.Box);
      a.setProperty('width', 40);
      a.setProperty('height', 20);
      harness.append(root, a);
      harness.layout(root, Constraints.loose(300, 200));
      expect(harness.box(a).x).toBe(260);
    });

    it('stretches to the cross size', () => {
      const harness = new LayoutHarness();
      const root = harness.createNode('app', UiNodeType.Column);
      root.setProperty('x', 'stretch');
      const a = harness.createNode('a', UiNodeType.Box);
      a.setProperty('height', 20);
      harness.append(root, a);
      harness.layout(root, Constraints.loose(300, 200));
      expect(harness.box(a)).toEqual({ x: 0, y: 0, width: 300, height: 20 });
    });

    it('aligns a row child vertically to center', () => {
      const harness = new LayoutHarness();
      const root = harness.createNode('app', UiNodeType.Row);
      root.setProperty('y', 'center');
      const a = harness.createNode('a', UiNodeType.Box);
      a.setProperty('width', 40);
      a.setProperty('height', 20);
      harness.append(root, a);
      harness.layout(root, Constraints.loose(300, 200));
      expect(harness.box(a).y).toBe(90);
    });

    it('overrides cross-axis alignment with selfX', () => {
      const harness = new LayoutHarness();
      const root = harness.createNode('app', UiNodeType.Column);
      root.setProperty('x', 'start');
      const a = harness.createNode('a', UiNodeType.Box);
      a.setProperty('width', 40);
      a.setProperty('height', 20);
      a.setProperty('selfX', 'end');
      harness.append(root, a);
      harness.layout(root, Constraints.loose(300, 200));
      expect(harness.box(a).x).toBe(260);
    });
  });

  describe('nested flex', () => {
    it('lays out a column inside a row', () => {
      const harness = new LayoutHarness();
      const row = harness.createNode('row', UiNodeType.Row);
      const column = harness.createNode('column', UiNodeType.Column);
      const a = harness.createNode('a', UiNodeType.Box);
      const b = harness.createNode('b', UiNodeType.Box);
      a.setProperty('width', 20);
      a.setProperty('height', 20);
      b.setProperty('width', 20);
      b.setProperty('height', 20);
      harness.append(column, a, b);
      harness.append(row, column);
      harness.layout(row, Constraints.loose(300, 200));
      expect(harness.box(a)).toEqual({ x: 0, y: 0, width: 20, height: 20 });
      expect(harness.box(b)).toEqual({ x: 0, y: 20, width: 20, height: 20 });
    });

    it('computes nested world boxes through multiple levels', () => {
      const harness = new LayoutHarness();
      const row = harness.createNode('row', UiNodeType.Row);
      const column = harness.createNode('column', UiNodeType.Column);
      column.setProperty('marginLeft', 25);
      const a = harness.createNode('a', UiNodeType.Box);
      a.setProperty('width', 20);
      a.setProperty('height', 20);
      harness.append(column, a);
      harness.append(row, column);
      harness.layout(row, Constraints.loose(300, 200));
      expect(harness.boxOf(a)).toEqual({ x: 25, y: 0, width: 20, height: 20 });
    });
  });
  describe('percentages of a grown item', () => {
    it("resolves a grown item's percent width against its own container, not the grandparent", () => {
      // Row 900 > Column 449 > Column { width: 100%, flexGrow: 1 }. The
      // item grows along the column's main axis, so it is measured a
      // second time with its final height; that second measure used to
      // see the percent base left over from measuring the column
      // itself, which was the row's box, and came out 900 wide.
      const harness = new LayoutHarness();
      const root = harness.createNode('app', UiNodeType.Row);
      root.setProperty('width', 900);
      root.setProperty('height', 100);
      const pane = harness.createNode('pane', UiNodeType.Column);
      pane.setProperty('width', 449);
      const grown = harness.createNode('grown', UiNodeType.Column);
      grown.setProperty('width', percent(100));
      grown.setProperty('flexGrow', 1);
      const stretched = harness.createNode('stretched', UiNodeType.Column);
      stretched.setProperty('width', percent(100));
      stretched.setProperty('height', 10);
      harness.append(pane, grown, stretched);
      harness.append(root, pane);
      harness.layout(root, Constraints.tight(900, 100));

      expect(harness.record(pane).width).toBe(449);
      expect(harness.record(grown).width).toBe(449);
      expect(harness.record(grown).height).toBe(90);
      expect(harness.record(stretched).width).toBe(449);
    });
  });
});

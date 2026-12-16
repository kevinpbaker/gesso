import { describe, expect, it } from 'vitest';

import { Box, Column, Row } from '../composition/UiComponents';
import { percent } from '../layout/UiLength';
import { Constraints } from '../layout/LayoutTypes';
import { RenderHarness } from '../rendering/RenderTestUtils';
import { UiGraph } from '../graph/UiGraph';
import { UiGraphBuilder } from '../composition/UiGraphBuilder';
import { decorationRect, type DecorationShape } from '../rendering/Decorations';
import type { LayoutRecord } from '../layout/LayoutRecord';
import type { UiChild } from '../composition/UiElement';
import { borders } from './decoration';

/**
 * A border per edge, without an engine change.
 *
 * `borderWidth` is one number and `borderColor` one colour, so a node
 * cannot have a heavy bottom edge and a hairline top. The record used
 * to say the only way round that was four child boxes per node, four
 * times the node count on exactly the surfaces that count nodes. It is
 * not: a border in Gesso is paint-only, and a decoration is already a
 * coloured rectangle in the node's own paint pass with nothing to lay
 * out and nothing to hit test. Four edges are four draw instances and
 * no extra nodes.
 *
 * What it needed was somewhere to put them, which is what the far
 * insets on `DecorationBox` are for.
 */
const BOX = { x: 0, y: 0, width: 100, height: 50 } as unknown as LayoutRecord;

function shapesOf(modifier: ReturnType<typeof borders>): readonly DecorationShape[] {
  const graph = new UiGraph();
  new UiGraphBuilder(graph).reconcileChildren(graph.root, [Box({ modifiers: [modifier] }) as UiChild]);
  return graph.root.firstChild!.decorations ?? [];
}

/** Each edge as the rectangle it actually paints. */
function rectsOf(modifier: ReturnType<typeof borders>) {
  return shapesOf(modifier).map(shape => {
    const { x, y, width, height } = decorationRect(shape, BOX, 0);
    return { x, y, width, height };
  });
}

describe('borders', () => {
  it('draws only the edges it is given', () => {
    expect(shapesOf(borders({ bottom: 2 }))).toHaveLength(1);
    expect(shapesOf(borders({ top: 1, bottom: 1 }))).toHaveLength(2);
    expect(shapesOf(borders({ top: 1, right: 1, bottom: 1, left: 1 }))).toHaveLength(4);
  });

  it('skips an edge of zero width rather than drawing nothing somewhere', () => {
    expect(shapesOf(borders({ top: 0, bottom: 2 }))).toHaveLength(1);
  });

  it('puts each edge inside the box, where borderWidth puts one', () => {
    const [top, bottom, left, right] = rectsOf(borders({ top: 1, right: 4, bottom: 2, left: 3 }));

    expect(top).toEqual({ x: 0, y: 0, width: 100, height: 1 });
    expect(bottom).toEqual({ x: 0, y: 48, width: 100, height: 2 });
    // The sides run between the horizontal edges, so the corners are
    // painted once rather than twice.
    expect(left).toEqual({ x: 0, y: 1, width: 3, height: 47 });
    expect(right).toEqual({ x: 96, y: 1, width: 4, height: 47 });
  });

  it('runs a side the full height when there is no edge for it to meet', () => {
    const [left] = rectsOf(borders({ left: 2 }));

    expect(left).toEqual({ x: 0, y: 0, width: 2, height: 50 });
  });

  it('shares one colour and lets an edge name its own', () => {
    const shapes = shapesOf(borders({ top: 1, bottom: { width: 2, color: 'accent' }, color: 'border' }));

    expect(shapes.map(shape => shape.color)).toEqual(['border', 'accent']);
  });

  it('defaults to the border token, so a grid line needs no colour at all', () => {
    expect(shapesOf(borders({ bottom: 1 }))[0]?.color).toBe('border');
  });

  it('squares its corners, because four rectangles meeting at a radius is not a border', () => {
    // A rounded box wants the single `borderWidth`, which both
    // renderers draw as one band and get right.
    for (const shape of shapesOf(borders({ top: 1, right: 1, bottom: 1, left: 1 }))) {
      expect(shape.radius).toBe(0);
    }
  });

  it('costs four draw instances and no nodes', () => {
    const graph = new UiGraph();
    new UiGraphBuilder(graph).reconcileChildren(graph.root, [
      Box({ modifiers: [borders({ top: 1, right: 1, bottom: 1, left: 1 })] }) as UiChild
    ]);
    const node = graph.root.firstChild!;

    expect(node.firstChild).toBeNull();
    expect(node.decorations).toHaveLength(4);
  });

  it('dashes or dots an edge that asks, and the rest take the shared style', () => {
    const [top, bottom] = shapesOf(borders({ top: 1, bottom: { width: 2, style: 'dotted' }, style: 'dashed' }));
    expect(top).toMatchObject({ kind: 'fill', dashes: { style: 'dashed', along: 'x' } });
    expect(bottom).toMatchObject({ kind: 'fill', dashes: { style: 'dotted', along: 'x' } });
    const [left] = shapesOf(borders({ left: { width: 1, style: 'dashed' } }));
    expect(left).toMatchObject({ dashes: { style: 'dashed', along: 'y' } });
    const [solid] = shapesOf(borders({ bottom: 1 }));
    expect(solid).not.toHaveProperty('dashes');
  });

  it('takes room with reserveBorder, as a CSS border-bottom does: the content sits above it', () => {
    const harness = new RenderHarness();
    new UiGraphBuilder(harness.graph).reconcileChildren(harness.graph.root, [
      Row(
        { key: 'row', width: 200, height: 39, reserveBorder: true, modifiers: [borders({ bottom: 2, left: 1 })] },
        Box({ key: 'cell', width: 50, height: percent(100) })
      ) as UiChild
    ]);
    harness.layout(harness.graph.root, Constraints.loose(800, 600));
    const cell = harness.graph.root.firstChild!.firstChild!;
    expect(harness.box(cell)).toMatchObject({ x: 1, y: 0, height: 37 });
  });

  it('is not covered by a child that fills the box: the edge shows on a render', () => {
    // A table's title row: CSS `border-bottom: 2px` under header cells with their own background.
    const harness = new RenderHarness();
    new UiGraphBuilder(harness.graph).reconcileChildren(harness.graph.root, [
      Column(
        { key: 'table', width: 200 },
        Row(
          {
            key: 'titles',
            width: percent(100),
            height: 39,
            reserveBorder: true,
            backgroundColor: '#ffffff',
            modifiers: [borders({ bottom: 2, color: '#ff0000' })]
          },
          Box({ key: 'name', width: 100, height: percent(100), backgroundColor: '#0000ff' }),
          Box({ key: 'brand', width: 100, height: percent(100), backgroundColor: '#0000ff' })
        )
      ) as UiChild
    ]);
    harness.layout(harness.graph.root, Constraints.tight(800, 600));
    harness.render(harness.graph.root);
    // Each fill with the colour it was drawn in, in paint order.
    const fills: { color: unknown; rect: number[] }[] = [];
    let color: unknown;
    for (const call of harness.context.calls) {
      if (call.name === 'set:fillStyle') {
        color = call.args[0];
      } else if (call.name === 'fillRect') {
        fills.push({ color, rect: call.args as number[] });
      }
    }
    const edge = fills.findIndex(fill => fill.color === '#f00');
    expect(fills[edge]?.rect).toEqual([0, 37, 200, 2]);
    // Nothing painted after the edge covers any of it.
    const covers = fills
      .slice(edge + 1)
      .filter(({ rect: [x, y, width, height] }) => x! < 200 && x! + width! > 0 && y! < 39 && y! + height! > 37);
    expect(covers).toEqual([]);
  });
});

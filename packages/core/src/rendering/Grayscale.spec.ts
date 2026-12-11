import { describe, expect, it } from 'vitest';

import { UiNodeType } from '../graph/UiNodeType';
import type { UiNode } from '../graph/UiNode';
import { Constraints } from '../layout/LayoutTypes';
import { RenderHarness } from './RenderTestUtils';
import { buildRenderList, CommandKind, type EndLayerCommand } from './webgpu/WebGPURenderData';

/**
 * `grayscale`: the node and everything in it turned grey, as CSS's `filter: grayscale()` draws HighGuide's disabled
 * quality filter and its empty-asset logo pattern. Both backends draw the subtree into a layer and the layer back
 * through the filter, as `blur` does.
 */
function scene(h: RenderHarness, props: Record<string, unknown>): UiNode {
  const root = h.createNode('page', UiNodeType.Box);
  const chip = h.createNode('chip', UiNodeType.Box);
  for (const [key, value] of Object.entries({ width: 100, height: 40, backgroundColor: '#ff0000', ...props })) {
    chip.setProperty(key, value);
  }
  const icon = h.createNode('icon', UiNodeType.Box);
  for (const [key, value] of Object.entries({ width: 20, height: 20, backgroundColor: '#00ff00' })) {
    icon.setProperty(key, value);
  }
  h.append(root, chip);
  h.append(chip, icon);
  h.layout(root, Constraints.tight(300, 200));
  return root;
}

/** Every value the context's `filter` was set to while `root` was drawn. */
function filtersOf(h: RenderHarness, root: UiNode): string[] {
  let filter = 'none';
  const filters: string[] = [];
  Object.defineProperty(h.context, 'filter', {
    configurable: true,
    get: () => filter,
    set: (value: string) => {
      filter = value;
      filters.push(value);
    }
  });
  h.renderer.render(root, { layout: h.engine, text: h.measurer, now: 0 });
  return filters;
}

describe('a grey subtree in Canvas2D', () => {
  it('draws the node and what is in it into a layer, and the layer back through grayscale()', () => {
    const h = new RenderHarness(300, 200, 1, { groups: true });
    const filters = filtersOf(h, scene(h, { grayscale: 1, opacity: 0.35 }));
    expect(h.groupLayers.size).toBe(1);
    expect(filters).toContain('grayscale(1)');
  });

  it('goes through blur and grayscale together', () => {
    const h = new RenderHarness(300, 200, 2, { groups: true });
    expect(filtersOf(h, scene(h, { grayscale: 0.5, blur: 2 }))).toContain('blur(4px) grayscale(0.5)');
  });

  it('opens no layer at none', () => {
    const h = new RenderHarness(300, 200, 1, { groups: true });
    expect(filtersOf(h, scene(h, { grayscale: 0 }))).not.toContain('grayscale(0)');
    expect(h.groupLayers.size).toBe(0);
  });
});

describe('a grey subtree in WebGPU', () => {
  it('draws it into a layer, turned grey as it is blended, and clamps the amount to 1', () => {
    const h = new RenderHarness(300, 200, 1);
    const list = buildRenderList(scene(h, { grayscale: 3 }), h.engine, h.measurer, 300, 200, 1, 0);
    expect(list.commands.some(command => command.kind === CommandKind.BeginLayer)).toBe(true);
    const end = list.commands.find(command => command.kind === CommandKind.EndLayer) as EndLayerCommand;
    expect(end.grayscale).toBe(1);
    expect(end.blur).toBe(0);
    // Grey spreads nowhere, so it reads nothing another node drew.
    expect(list.blurs).toBe(0);
  });
});

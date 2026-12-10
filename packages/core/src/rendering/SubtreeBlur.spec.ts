import { describe, expect, it } from 'vitest';

import { UiNodeType } from '../graph/UiNodeType';
import type { UiNode } from '../graph/UiNode';
import { Constraints } from '../layout/LayoutTypes';
import { RenderHarness } from './RenderTestUtils';
import type { RecordedCall } from './RenderTestUtils';

/**
 * `blur` on anything but a `paint` element: the node and everything in it, blurred, as CSS's `filter: blur()` draws
 * HighGuide's not-signed-up hero. Canvas2D draws the subtree into a layer and draws the layer back through the blur.
 */
function box(h: RenderHarness, id: string, props: Record<string, unknown>): UiNode {
  const node = h.createNode(id, UiNodeType.Box);
  for (const [key, value] of Object.entries(props)) {
    node.setProperty(key, value);
  }
  return node;
}

function scene(h: RenderHarness, heroProps: Record<string, unknown>) {
  const root = h.createNode('page', UiNodeType.Box);
  const hero = box(h, 'hero', { position: 'absolute', left: 50, top: 50, width: 100, height: 60, backgroundColor: '#ffffff', ...heroProps });
  const title = box(h, 'title', { width: 80, height: 20, backgroundColor: '#222222' });
  h.append(root, hero);
  h.append(hero, title);
  h.layout(root, Constraints.tight(300, 200));
  return { root, hero };
}

describe('a blurred subtree in Canvas2D', () => {
  it('draws the node and what is in it into a layer, and the layer back through the blur', () => {
    const h = new RenderHarness(300, 200, 2, { groups: true });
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
    const { root } = scene(h, { blur: 10 });
    h.context.calls.length = 0;
    h.renderer.render(root, { layout: h.engine, text: h.measurer, now: 0 });
    const calls: readonly RecordedCall[] = h.context.calls;
    const layer = h.groupLayers.get('group0')!;
    // The hero and its title in the layer, and the layer drawn back onto the frame through a blur in device pixels.
    expect(calls.filter(call => call.name === 'fillRect' && call.target === 'group0').length).toBeGreaterThanOrEqual(2);
    expect(calls.some(call => call.name === 'drawImage' && call.args[0] === layer && call.target === undefined)).toBe(true);
    expect(filters).toContain('blur(20px)');
  });

  it('reaches three deviations past its box, so what it spreads to is drawn and drawn again', () => {
    const h = new RenderHarness(300, 200, 1, { groups: true });
    const { hero } = scene(h, { blur: 10 });
    const rec = h.engine.recordFor(hero)!;
    expect([rec.paintReachLeft, rec.paintReachTop, rec.paintReachRight, rec.paintReachBottom]).toEqual([31, 31, 31, 31]);
  });

  it('draws straight onto the frame without it', () => {
    const h = new RenderHarness(300, 200, 1, { groups: true });
    const { root } = scene(h, {});
    h.context.calls.length = 0;
    h.renderer.render(root, { layout: h.engine, text: h.measurer, now: 0 });
    expect(h.groupLayers.size).toBe(0);
  });
});

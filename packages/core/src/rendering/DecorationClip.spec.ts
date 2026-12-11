import { describe, expect, it } from 'vitest';

import { UiNodeType } from '../graph/UiNodeType';
import type { UiNode } from '../graph/UiNode';
import { Constraints } from '../layout/LayoutTypes';
import type { DecorationShape } from './Decorations';
import { RenderHarness } from './RenderTestUtils';
import { buildRenderList, CommandKind, type PrimitiveCommand } from './webgpu/WebGPURenderData';

/**
 * A decoration with `clip: 'node'`, cut to its node's own box and corners: a ripple that grows from a click past the
 * rounded button it is on. Without it a decoration lies under its ancestors' clips only, as a focus ring must.
 */
const RIPPLE: DecorationShape = {
  kind: 'fill',
  color: '#888888',
  x: -100,
  y: -100,
  width: 320,
  height: 240,
  radius: 120,
  clip: 'node'
};

function scene(h: RenderHarness, shape: DecorationShape): UiNode {
  const root = h.createNode('page', UiNodeType.Box);
  const button = h.createNode('button', UiNodeType.Box);
  for (const [key, value] of Object.entries({
    position: 'absolute',
    left: 40,
    top: 30,
    width: 120,
    height: 40,
    borderRadius: 20
  })) {
    button.setProperty(key, value);
  }
  button.decorations = [shape];
  h.append(root, button);
  h.layout(root, Constraints.tight(300, 200));
  return root;
}

describe('a decoration cut to its node', () => {
  it('is drawn in Canvas2D under a clip to the node’s rounded box', () => {
    const h = new RenderHarness(300, 200, 1);
    const root = scene(h, RIPPLE);
    h.context.calls.length = 0;
    h.renderer.render(root, { layout: h.engine, text: h.measurer, now: 0 });
    const names = h.context.calls.map(call => call.name);
    const clip = names.indexOf('clip');
    expect(clip).toBeGreaterThan(-1);
    // The clip is drawn before the fill and taken away after it.
    expect(names.indexOf('fill', clip)).toBeGreaterThan(clip);
    expect(names.indexOf('restore', clip)).toBeGreaterThan(names.indexOf('fill', clip));
  });

  it('is not clipped without it', () => {
    const h = new RenderHarness(300, 200, 1);
    const root = scene(h, { ...RIPPLE, clip: undefined });
    h.context.calls.length = 0;
    h.renderer.render(root, { layout: h.engine, text: h.measurer, now: 0 });
    expect(h.context.calls.some(call => call.name === 'clip')).toBe(false);
  });

  it('is cut in WebGPU by the node’s box as a scissor and its corners as a rounded clip', () => {
    const h = new RenderHarness(300, 200, 1);
    const list = buildRenderList(scene(h, RIPPLE), h.engine, h.measurer, 300, 200, 1, 0);
    const primitives = list.commands.filter(command => command.kind === CommandKind.Primitives) as PrimitiveCommand[];
    expect(
      primitives.some(command => command.scissor !== null && command.scissor.x === 40 && command.scissor.width === 120)
    ).toBe(true);
    expect(list.clipCount).toBe(1);

    const bare = new RenderHarness(300, 200, 1);
    const open = buildRenderList(
      scene(bare, { ...RIPPLE, clip: undefined }),
      bare.engine,
      bare.measurer,
      300,
      200,
      1,
      0
    );
    expect(open.clipCount).toBe(0);
  });
});

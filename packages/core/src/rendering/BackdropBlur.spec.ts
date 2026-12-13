import { describe, expect, it } from 'vitest';

import { UiNodeType } from '../graph/UiNodeType';
import type { UiNode } from '../graph/UiNode';
import { Constraints } from '../layout/LayoutTypes';
import { RenderHarness } from './RenderTestUtils';
import type { RecordedCall, RecordingCanvasContext } from './RenderTestUtils';
import { buildRenderList, CommandKind, type BackdropCommand } from './webgpu/WebGPURenderData';

/**
 * `backdropBlur`: what is behind a node, blurred inside its box, as
 * CSS's `backdrop-filter: blur()` draws it. Canvas2D copies the pixels
 * behind the box out and draws them back through a filter; WebGPU
 * copies them out of the texture it is drawing into, blurs them across
 * and down, and draws them back inside the box.
 */

function box(h: RenderHarness, id: string, props: Record<string, unknown>): UiNode {
  const node = h.createNode(id, UiNodeType.Box);
  for (const [key, value] of Object.entries(props)) {
    node.setProperty(key, value);
  }
  return node;
}

/** A page with a photo on it and a frosted panel over the photo's lower half. */
function scene(h: RenderHarness, panelProps: Record<string, unknown> = {}) {
  const root = h.createNode('page', UiNodeType.Box);
  root.setProperty('backgroundColor', '#ffffff');
  const photo = box(h, 'photo', { width: 200, height: 100, backgroundColor: '#ff0000' });
  const panel = box(h, 'panel', {
    position: 'absolute',
    left: 20,
    top: 50,
    width: 100,
    height: 40,
    borderRadius: 8,
    backgroundColor: 'rgba(255, 255, 255, 0.5)',
    backdropBlur: 4,
    ...panelProps
  });
  h.append(root, photo);
  h.append(root, panel);
  h.layout(root, Constraints.tight(200, 100));
  return { root, panel };
}

/** Gives a recording context the `filter` a real one has, recording each write. */
function withFilter(context: RecordingCanvasContext): void {
  let filter = 'none';
  Object.defineProperty(context, 'filter', {
    configurable: true,
    get: () => filter,
    set: (value: string) => {
      filter = value;
      context.calls.push({ name: 'set:filter', args: [value] } as RecordedCall);
    }
  });
}

function render(h: RenderHarness, root: UiNode): readonly RecordedCall[] {
  h.context.calls.length = 0;
  h.renderer.render(root, { layout: h.engine, text: h.measurer, now: 0 });
  return h.context.calls;
}

describe('backdropBlur in Canvas2D', () => {
  it('copies what is behind the box and draws it back blurred, clipped to the box, under its background', () => {
    const h = new RenderHarness(200, 100, 1, { groups: true });
    withFilter(h.context);
    const { root } = scene(h);
    const calls = render(h, root);

    // The copy: the surface itself, drawn into a canvas of its own at
    // minus the corner of the region the blur reads (the box, 12
    // pixels wider each way for a 4 pixel radius).
    const copy = calls.find(call => call.name === 'drawImage' && call.args[0] === h.host);
    expect(copy?.target).toBe('group0');
    expect(copy?.args.slice(1)).toEqual([-8, -38, 200, 100]);
    const scratch = h.groupLayers.get('group0')!;
    expect([scratch.width, scratch.height]).toEqual([124, 62]);

    // Drawn back onto the surface through the blur, inside the panel's clip.
    const back = calls.findIndex(call => call.name === 'drawImage' && call.args[0] === scratch);
    expect(back).toBeGreaterThan(-1);
    expect(calls[back]!.target).toBeUndefined();
    expect(calls[back]!.args.slice(1)).toEqual([8, 38, 124, 62]);
    const filter = calls.slice(0, back).findLast(call => call.name === 'set:filter');
    expect(filter?.args).toEqual(['blur(4px)']);
    expect(calls.slice(0, back).some(call => call.name === 'clip')).toBe(true);

    // The panel's own translucent background is drawn over it, after
    // the filter has been put back.
    const panelFill = calls.findIndex(
      (call, index) => index > back && call.name === 'set:fillStyle' && call.args[0] === 'rgba(255, 255, 255, 0.5)'
    );
    expect(panelFill).toBeGreaterThan(back);
    expect(calls.slice(back, panelFill).some(call => call.name === 'restore')).toBe(true);
  });

  it('blurs what of an opacity group is drawn under it, read from the group’s own canvas', () => {
    const h = new RenderHarness(200, 100, 1, { groups: true });
    // Every context a filter, the group's own included, which is made as the frame draws.
    const proto = Object.getPrototypeOf(h.context) as object;
    const filters = new WeakMap<object, string>();
    Object.defineProperty(proto, 'filter', {
      configurable: true,
      get(this: object) {
        return filters.get(this) ?? 'none';
      },
      set(this: RecordingCanvasContext, value: string) {
        filters.set(this, value);
        this.calls.push({ name: 'set:filter', args: [value] } as RecordedCall);
      }
    });
    // The photo and the frosted panel in a card at half opacity, drawn as one layer.
    const root = h.createNode('page', UiNodeType.Box);
    const card = box(h, 'card', { width: 200, height: 100, opacity: 0.5 });
    const photo = box(h, 'photo', { width: 200, height: 100, backgroundColor: '#ff0000' });
    const panel = box(h, 'panel', { position: 'absolute', left: 20, top: 50, width: 100, height: 40, backdropBlur: 4 });
    h.append(root, card);
    h.append(card, photo);
    h.append(card, panel);
    h.layout(root, Constraints.tight(200, 100));
    let calls: readonly RecordedCall[];
    try {
      calls = render(h, root);
    } finally {
      delete (proto as { filter?: unknown }).filter;
    }
    const group = h.groupLayers.get('group0')!;
    // Copied from the group's canvas, which holds the photo, into the scratch canvas: not from the surface, which does
    // not hold it yet.
    const copy = calls.find(call => call.name === 'drawImage' && call.args[0] === group && call.target === 'group1');
    expect(copy).toBeDefined();
    expect(calls.some(call => call.name === 'drawImage' && call.args[0] === h.host && call.target === 'group1')).toBe(
      false
    );
    expect(calls.some(call => call.name === 'set:filter' && call.args[0] === 'blur(4px)')).toBe(true);
  });

  it('scales the blur with the device pixel ratio, as a canvas filter is in device pixels', () => {
    const h = new RenderHarness(200, 100, 2, { groups: true });
    withFilter(h.context);
    const { root } = scene(h);
    const calls = render(h, root);
    expect(calls.filter(call => call.name === 'set:filter').map(call => call.args[0])).toContain('blur(8px)');
  });

  it('draws the node unblurred where the context has no filter', () => {
    const h = new RenderHarness(200, 100, 1, { groups: true });
    const { root } = scene(h);
    const calls = render(h, root);
    expect(calls.some(call => call.name === 'drawImage')).toBe(false);
    expect(calls.some(call => call.name === 'set:fillStyle' && call.args[0] === 'rgba(255, 255, 255, 0.5)')).toBe(true);
  });

  it('draws nothing extra without the property', () => {
    const h = new RenderHarness(200, 100, 1, { groups: true });
    withFilter(h.context);
    const { root } = scene(h, { backdropBlur: undefined });
    const calls = render(h, root);
    expect(calls.some(call => call.name === 'drawImage' || call.name === 'set:filter')).toBe(false);
  });
});

describe('backdropBlur in WebGPU', () => {
  it('copies the box and as far past it as the blur reads, and draws it back blurred, before the background', () => {
    const h = new RenderHarness(200, 100, 1);
    const { root } = scene(h);
    const list = buildRenderList(root, h.engine, h.measurer, 200, 100, 1, 0);
    const at = list.commands.findIndex(command => command.kind === CommandKind.Backdrop);
    const backdrop = list.commands[at] as BackdropCommand;
    // The panel at 20,50, 100×40, twelve pixels wider each way for a 4 pixel radius, cut to the surface.
    expect(backdrop.region).toEqual({ x: 8, y: 38, width: 124, height: 62 });
    expect(backdrop.blur).toBe(4);
    expect(list.blurs).toBe(1);
    // Drawn after the photo and before the panel's own background.
    expect(list.commands.slice(0, at).some(command => command.kind === CommandKind.Primitives)).toBe(true);
    expect(list.commands.slice(at + 1).some(command => command.kind === CommandKind.Primitives)).toBe(true);
  });

  it('adds nothing without the property', () => {
    const h = new RenderHarness(200, 100, 1);
    const { root } = scene(h, { backdropBlur: undefined });
    const list = buildRenderList(root, h.engine, h.measurer, 200, 100, 1, 0);
    expect(list.commands.some(command => command.kind === CommandKind.Backdrop)).toBe(false);
    expect(list.blurs).toBe(0);
  });
});

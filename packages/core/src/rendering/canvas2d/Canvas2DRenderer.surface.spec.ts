import { beforeEach, describe, expect, it } from 'vitest';

import { DirtyFlags } from '../../graph/DirtyFlags';
import { UiGraph } from '../../graph/UiGraph';
import { UiNodeType } from '../../graph/UiNodeType';
import type { UiNode } from '../../graph/UiNode';
import { LayoutEngine } from '../../layout/LayoutEngine';
import { Constraints } from '../../layout/LayoutTypes';
import { CharacterCountTextMeasurer } from '../../layout/TextMeasurer';
import { UiFrame } from '../../scheduler/UiFrame';
import { FakeCanvasHost, RecordingCanvasContext } from '../RenderTestUtils';
import { Canvas2DRenderer } from './Canvas2DRenderer';
import { CanvasSurface } from './CanvasSurface';

/**
 * A surface's content is the page's to show: the canvas walks it for its
 * layers under a clip that lets nothing through. A `surfaceLive` subtree
 * of it is the exception, drawn on the canvas after that walk, unless the
 * page is moving the camera.
 */
describe('surfaceLive', () => {
  let graph: UiGraph;
  let engine: LayoutEngine;
  let context: RecordingCanvasContext;
  let renderer: Canvas2DRenderer;
  let root: UiNode;
  let frameId: number;
  const constraints = Constraints.tight(400, 300);

  function box(id: string, color: string | null): UiNode {
    const node = graph.createNode(id, UiNodeType.Box);
    node.setProperty('position', 'absolute');
    node.setProperty('left', 10);
    node.setProperty('top', 10);
    node.setProperty('width', 100);
    node.setProperty('height', 40);
    if (color !== null) {
      node.setProperty('backgroundColor', color);
    }
    return node;
  }

  beforeEach(() => {
    graph = new UiGraph();
    engine = new LayoutEngine(new CharacterCountTextMeasurer());
    context = new RecordingCanvasContext({ transform: true });
    const surface = new CanvasSurface(new FakeCanvasHost(context));
    surface.setLogicalSize(400, 300, 1);
    renderer = new Canvas2DRenderer({ surface, textCache: false, scrollLayers: false });
    frameId = 1;
    root = graph.createNode('app', UiNodeType.Column);
    const board = graph.createNode('board', UiNodeType.Box);
    board.setProperty('width', 400);
    board.setProperty('height', 300);
    board.setProperty('surface', 'board');
    const content = graph.createNode('content', UiNodeType.Box);
    content.setProperty('position', 'absolute');
    content.setProperty('left', 0);
    content.setProperty('top', 0);
    content.setProperty('surfaceContent', true);
    content.setProperty('transform', { x: 20, y: 30, scaleX: 2, scaleY: 2 });
    const live = box('live', null);
    live.setProperty('surfaceLive', true);
    graph.appendChild(live, box('outline', '#0000ff'));
    graph.appendChild(content, box('frame', '#ff0000'));
    graph.appendChild(content, live);
    graph.appendChild(board, content);
    graph.appendChild(root, board);
    engine.layout(root, constraints);
  });

  function frame(): void {
    const dirty = new Map<UiNode, DirtyFlags>();
    for (const node of graph.getDirtyNodes().take()) {
      dirty.set(node, node.dirtyFlags);
      node.dirtyFlags = DirtyFlags.None;
    }
    const collected = new UiFrame(frameId++, 0, dirty);
    engine.layoutForFrame(collected, constraints, root);
    context.calls.length = 0;
    renderer.render(root, { layout: engine, text: new CharacterCountTextMeasurer(), now: Number.MAX_SAFE_INTEGER });
  }

  /** Where each fill of a colour was set, in call order. */
  function fills(color: string): number[] {
    return context.calls.flatMap((call, index) =>
      call.name === 'set:fillStyle' && String(call.args[0]).toLowerCase() === color ? [index] : []
    );
  }

  it('draws a live subtree after the hidden content, outside its empty clip', () => {
    frame();
    const red = fills('#f00');
    const blue = fills('#00f');
    expect(red.length).toBeGreaterThan(0);
    expect(blue.length).toBeGreaterThan(0);
    const restored = context.calls.findIndex((call, index) => index > red.at(-1)! && call.name === 'restore');
    expect(restored).toBeGreaterThan(red.at(-1)!);
    expect(blue[0]).toBeGreaterThan(restored);
  });

  it('draws it under the content camera', () => {
    frame();
    const blue = fills('#00f')[0]!;
    const fill = context.calls.findIndex((call, index) => index > blue && call.name.startsWith('fill'));
    expect(fill).toBeGreaterThan(blue);
    // The transform the content's walk found it under: the content's, scaled 2 about its middle and moved 20,30.
    const transform = context.calls
      .slice(0, fill)
      .reverse()
      .find(call => call.name === 'setTransform');
    expect(transform?.args).toEqual([2, 0, 0, 2, -20, -30]);
    expect(context.calls[fill]).toEqual({ name: 'fillRect', args: [20, 20, 100, 40] });
  });

  it('leaves it off the canvas while the page moves the camera', () => {
    renderer.surfaceMoving('board', true);
    frame();
    expect(fills('#f00').length).toBeGreaterThan(0);
    expect(fills('#00f')).toEqual([]);
    renderer.surfaceMoving('board', false);
    graph.markDirty(root, DirtyFlags.Paint);
    frame();
    expect(fills('#00f').length).toBeGreaterThan(0);
  });
});

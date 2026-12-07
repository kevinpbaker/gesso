import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { DirtyFlags } from '../../graph/DirtyFlags';
import { UiGraph } from '../../graph/UiGraph';
import { UiNodeType } from '../../graph/UiNodeType';
import type { UiNode } from '../../graph/UiNode';
import { LayoutEngine } from '../../layout/LayoutEngine';
import { Constraints } from '../../layout/LayoutTypes';
import { CharacterCountTextMeasurer } from '../../layout/TextMeasurer';
import { propertyEffects } from '../../properties/UiPropertyRegistry';
import { UiFrame } from '../../scheduler/UiFrame';
import type { SurfaceFrameUpdate } from '../SurfaceLayers';
import { FakeCanvasHost, RecordingCanvasContext } from '../RenderTestUtils';
import { Canvas2DRenderer } from './Canvas2DRenderer';
import { CanvasSurface } from './CanvasSurface';

/**
 * A surface's `rasterize` subtrees are layers the page shows, placed by
 * the frame that draws them. One the layout moves out of view is culled
 * and drawn by no frame, and the page must still not show it where it
 * was: a board's frames all moved down by one that grew showed there,
 * over the frames that took their place.
 */
describe('surface layers moved out of view', () => {
  let graph: UiGraph;
  let engine: LayoutEngine;
  let renderer: Canvas2DRenderer;
  let root: UiNode;
  let frameId: number;
  let frame: UiNode;
  const constraints = Constraints.tight(400, 300);

  function frameAt(id: string, top: number): UiNode {
    const node = graph.createNode(id, UiNodeType.Box);
    node.setProperty('position', 'absolute');
    node.setProperty('left', 10);
    node.setProperty('top', top);
    node.setProperty('width', 100);
    node.setProperty('height', 80);
    node.setProperty('backgroundColor', '#ff0000');
    node.setProperty('rasterize', true);
    return node;
  }

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  beforeEach(() => {
    vi.stubGlobal(
      'OffscreenCanvas',
      class {
        private readonly context = new RecordingCanvasContext({ transform: true });
        constructor(
          public width: number,
          public height: number
        ) {}
        getContext(): RecordingCanvasContext {
          return this.context;
        }
        transferToImageBitmap(): object {
          return { close() {} };
        }
      }
    );
    vi.stubGlobal('createImageBitmap', undefined);
    graph = new UiGraph();
    engine = new LayoutEngine(new CharacterCountTextMeasurer());
    graph.setNodeRemovedListener((node, parent) => engine.detachNode(node, parent));
    const surface = new CanvasSurface(new FakeCanvasHost(new RecordingCanvasContext({ transform: true })));
    surface.setLogicalSize(400, 300, 1);
    renderer = new Canvas2DRenderer({
      surface,
      textCache: false,
      scrollLayers: false,
      createLayerCanvas: (width, height) => {
        const canvasContext = new RecordingCanvasContext({ transform: true });
        return { width, height, getContext: () => canvasContext as unknown as OffscreenCanvasRenderingContext2D };
      }
    });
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
    content.setProperty('transform', { x: 0, y: 0, scaleX: 1, scaleY: 1 });
    frame = frameAt('frame', 20);
    graph.appendChild(content, frame);
    graph.appendChild(board, content);
    graph.appendChild(root, board);
    engine.layout(root, constraints);
  });

  /** A property write as a binding makes one: the value, and the dirt it implies. */
  function set(node: UiNode, property: string, value: unknown): void {
    node.setProperty(property, value);
    graph.markDirty(node, propertyEffects(property));
  }

  function draw(): SurfaceFrameUpdate | null {
    graph.processEnvironmentDirty();
    const dirty = new Map<UiNode, DirtyFlags>();
    for (const node of graph.getDirtyNodes().take()) {
      dirty.set(node, node.dirtyFlags);
      node.dirtyFlags = DirtyFlags.None;
    }
    const collected = new UiFrame(frameId++, 0, dirty);
    engine.layoutForFrame(collected, constraints, root);
    renderer.render(root, {
      layout: engine,
      text: new CharacterCountTextMeasurer(),
      now: Number.MAX_SAFE_INTEGER,
      changes: { frame: collected, geometryVersion: engine.geometryVersion, moved: engine.takeMoves() }
    });
    return renderer.takeSurfaceUpdate(engine);
  }

  /** Draws until the layer of the board's first frame has been sent with its pixels, and gives its id and place. */
  function placed(): { id: number; x: number; y: number } {
    for (let tries = 0; tries < 10; tries++) {
      const sent = draw()?.layers.find(
        layer => layer.overlay !== true && layer.floor !== true && layer.y !== undefined
      );
      if (sent !== undefined) {
        return { id: sent.id, x: sent.x!, y: sent.y! };
      }
    }
    throw new Error('The layer was never sent.');
  }

  it('moves the layer on the page by as much as the layout moved its node', () => {
    const first = placed();
    set(frame, 'top', 2000);
    const update = draw();
    const moved = update?.layers.find(layer => layer.id === first.id);
    expect(moved?.bitmap).toBeUndefined();
    expect(moved?.x).toBeCloseTo(first.x);
    expect(moved?.y).toBeCloseTo(first.y + 1980);
    // Placed where it is, it is not sent again until the layout moves it again.
    expect(draw()?.layers.some(layer => layer.id === first.id) ?? false).toBe(false);
  });

  it('drops the layer from the page when its node is resized out of view', () => {
    const first = placed();
    set(frame, 'top', 2000);
    set(frame, 'height', 400);
    expect(draw()?.drops).toContain(first.id);
  });

  /*
    The tiles are drawn over the layers, so a tile clears where each
    layer lies (\`cutOutLayer\`). A layer held back by the frame's budget,
    or not drawn by any frame yet, has nothing to clear: the tile shows
    what is under it there, a section's status colour. Once its layer
    comes, the tile is painted again there, or the colour stays over the
    frame's picture: the top of a board's frames tinted down to a tile's
    edge.
  */
  it('paints the tiles over a layer again once a layer held back by the budget comes', () => {
    const backdrop = graph.createNode('backdrop', UiNodeType.Box);
    backdrop.setProperty('position', 'absolute');
    backdrop.setProperty('left', 0);
    backdrop.setProperty('top', 0);
    backdrop.setProperty('width', 400);
    backdrop.setProperty('height', 300);
    backdrop.setProperty('zIndex', -1);
    backdrop.setProperty('backgroundColor', '#8000ff40');
    const content = frame.parent!;
    graph.insertBefore(content, backdrop, frame);
    const second = frameAt('second', 20);
    second.setProperty('left', 200);
    graph.appendChild(content, second);
    engine.layout(root, constraints);
    // Each draw into the cache takes 20 ms: past the first, a frame's budget holds the rest back.
    let now = 0;
    vi.spyOn(performance, 'now').mockImplementation(() => (now += 20));
    const isFrame = (layer: { overlay?: boolean; floor?: boolean; y?: number }) =>
      layer.overlay !== true && layer.floor !== true && layer.y !== undefined;
    let tilesBefore = false;
    for (let tries = 0; tries < 10; tries++) {
      // As the runtime does when the renderer asks for a frame (\`nextRepaint\`).
      graph.markDirty(root, DirtyFlags.Paint);
      const update = draw();
      const frames = update?.layers.filter(isFrame) ?? [];
      const tiles = update?.layers.filter(layer => layer.overlay === true) ?? [];
      if (frames.length === 2) {
        throw new Error('The budget held neither frame back.');
      }
      if (frames.length === 1 && tilesBefore) {
        // The second frame's layer: the tiles over it are painted again on this frame.
        const layer = frames[0]!;
        const over = tiles.filter(
          tile => tile.region !== undefined || (tile.x! < layer.x! + layer.width! && tile.x! + tile.width! > layer.x!)
        );
        expect(over.length).toBeGreaterThan(0);
        return;
      }
      tilesBefore ||= frames.length === 1 && tiles.length > 0;
    }
    throw new Error('The held-back layer never came.');
  });
});

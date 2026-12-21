import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { DirtyFlags } from '../../graph/DirtyFlags';
import { UiGraph } from '../../graph/UiGraph';
import { UiNodeType } from '../../graph/UiNodeType';
import type { UiNode } from '../../graph/UiNode';
import { LayoutEngine } from '../../layout/LayoutEngine';
import { Constraints } from '../../layout/LayoutTypes';
import { CharacterCountTextMeasurer } from '../../layout/TextMeasurer';
import { UiFrame } from '../../scheduler/UiFrame';
import { FakeCanvasHost, RecordingCanvasContext } from '../RenderTestUtils';
import type { SurfaceLayerUpdate } from '../SurfaceLayers';
import { Canvas2DRenderer } from './Canvas2DRenderer';
import { CanvasSurface } from './CanvasSurface';

/**
 * A sticky header in a scroll container the page scrolls: the page holds
 * it where it sticks, as a layer of its own over the content's tiles, and
 * shifts it as it scrolls. The worker sends it once, at its place, with
 * the terms of its shift, and leaves it off the tiles: on them it would
 * scroll away with the rows until the worker drew them again.
 */
describe('a sticky box in a surface the page scrolls', () => {
  let graph: UiGraph;
  let engine: LayoutEngine;
  let renderer: Canvas2DRenderer;
  let root: UiNode;
  let list: UiNode;
  let header: UiNode;
  let frameId: number;
  let canvases: { width: number; height: number; context: RecordingCanvasContext }[];
  const constraints = Constraints.tight(400, 300);

  beforeEach(() => {
    canvases = [];
    vi.stubGlobal(
      'OffscreenCanvas',
      class {
        private readonly context = new RecordingCanvasContext({ transform: true });
        constructor(
          public width: number,
          public height: number
        ) {
          Object.assign(this.context, { canvas: this, filter: 'none' });
          canvases.push({ width, height, context: this.context });
        }
        getContext(): RecordingCanvasContext {
          return this.context;
        }
        transferToImageBitmap(): object {
          return {};
        }
      }
    );
    graph = new UiGraph();
    engine = new LayoutEngine(new CharacterCountTextMeasurer());
    graph.setNodeRemovedListener((node, parent) => engine.detachNode(node, parent));
    const surface = new CanvasSurface(new FakeCanvasHost(new RecordingCanvasContext({ transform: true })));
    surface.setLogicalSize(400, 300, 1);
    renderer = new Canvas2DRenderer({ surface, textCache: false, liveDisplayLists: false });
    frameId = 1;
    root = graph.createNode('app', UiNodeType.Column);
    list = graph.createNode('list', UiNodeType.ScrollView);
    list.setProperty('width', 400);
    list.setProperty('height', 300);
    list.setProperty('surface', 'list');
    const content = graph.createNode('content', UiNodeType.Column);
    content.setProperty('width', 400);
    content.setProperty('surfaceContent', true);
    header = graph.createNode('header', UiNodeType.Box);
    header.setProperty('width', 400);
    header.setProperty('height', 40);
    header.setProperty('position', 'sticky');
    header.setProperty('top', 0);
    header.setProperty('backgroundColor', '#0000ff');
    graph.appendChild(content, header);
    for (let at = 0; at < 40; at++) {
      const row = graph.createNode(`row-${at}`, UiNodeType.Box);
      row.setProperty('width', 400);
      row.setProperty('height', 50);
      row.setProperty('backgroundColor', at % 2 === 0 ? '#ff0000' : '#00ff00');
      graph.appendChild(content, row);
    }
    graph.appendChild(list, content);
    graph.appendChild(root, list);
    engine.layout(root, constraints);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  function frame(): SurfaceLayerUpdate[] {
    const rasters = (renderer as unknown as { rasters: { keptFor(node: UiNode): unknown } | null }).rasters;
    if (rasters?.keptFor(header) === undefined) {
      // Kept once it has held still a frame or two: asked again until it is.
      graph.markDirty(header, DirtyFlags.Paint);
    }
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
    return renderer.takeSurfaceUpdate!(engine)?.layers ?? [];
  }

  /** The canvases, tiles and kept pictures alike, that painted the header's colour. */
  function paintedBlue(): { width: number; height: number }[] {
    return canvases
      .filter(({ context }) => context.calls.some(call => call.name === 'set:fillStyle' && call.args[0] === '#00f'))
      .map(({ width, height }) => ({ width, height }));
  }

  it('sends it at its place with the terms of its shift, and paints it on no tile', () => {
    const layers: SurfaceLayerUpdate[] = [];
    for (let at = 0; at < 4; at++) {
      layers.push(...frame());
    }
    const placed = layers.filter(layer => layer.stick !== undefined && layer.stick !== null);
    expect(placed).toHaveLength(1);
    // At its place, the kept picture's spill around it included, not where the layout shifted it.
    expect(placed[0]!.y).toBeLessThanOrEqual(0);
    expect(placed[0]!.y! + placed[0]!.height!).toBeGreaterThanOrEqual(40);
    expect(placed[0]!.stick).toEqual({ x: null, y: { at: 0, min: 0, max: 2000 } });
    // Its kept picture alone, its spill around it included; no tile.
    expect(paintedBlue()).toEqual([{ width: 405, height: 45 }]);
  });

  it('is not sent again as the page scrolls it, though the layout shifts it', () => {
    const before: SurfaceLayerUpdate[] = [];
    for (let at = 0; at < 4; at++) {
      before.push(...frame());
    }
    const id = before.find(layer => layer.stick != null)!.id;
    list.setProperty('scrollY', 500);
    graph.markDirty(list, DirtyFlags.Transform);
    const layers = [...frame(), ...frame()];
    expect(engine.recordFor(header)!.stickyOffsetY).toBe(500);
    expect(layers.filter(layer => layer.id === id)).toEqual([]);
    expect(paintedBlue()).toEqual([{ width: 405, height: 45 }]);
  });

  it('is not moved when a frame that does not reach it follows the layers the layout moved', () => {
    const before: SurfaceLayerUpdate[] = [];
    for (let at = 0; at < 4; at++) {
      before.push(...frame());
    }
    const id = before.find(layer => layer.stick != null)!.id;
    const inside = renderer as unknown as { followedFlow: number; followUnwalkedLayers(layout: LayoutEngine): void };
    const layers: SurfaceLayerUpdate[] = [];
    // The page scrolls the list while rows below come and go (a lazy grid): each frame writes boxes, the layers
    // they moved are followed, and the header, which nothing damaged, is not drawn.
    for (let step = 1; step <= 5; step++) {
      list.setProperty('scrollY', step * 100);
      graph.markDirty(list, DirtyFlags.Transform);
      const dirty = new Map<UiNode, DirtyFlags>();
      for (const node of graph.getDirtyNodes().take()) {
        dirty.set(node, node.dirtyFlags);
        node.dirtyFlags = DirtyFlags.None;
      }
      engine.layoutForFrame(new UiFrame(frameId++, 0, dirty), constraints, root);
      inside.followedFlow = -1;
      inside.followUnwalkedLayers(engine);
      layers.push(...(renderer.takeSurfaceUpdate!(engine)?.layers ?? []));
    }
    expect(engine.recordFor(header)!.stickyOffsetY).toBe(500);
    // The page shifts it; moved here as well, it sank as far as the list scrolled (2026-12-20, Mockz Play).
    expect(layers.filter(layer => layer.id === id && layer.y !== undefined)).toEqual([]);
  });
});

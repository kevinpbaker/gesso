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
import { Canvas2DRenderer } from './Canvas2DRenderer';
import { CanvasSurface } from './CanvasSurface';

/**
 * A scroll container that is a surface: the page shows its content, and
 * this thread only walks it, at the camera its offset makes. It is never
 * drawn through a scroll layer of this thread's, which would walk the
 * content in the layer's own pixels and take that for the camera.
 */
describe('a scroll container that is a surface', () => {
  let graph: UiGraph;
  let engine: LayoutEngine;
  let renderer: Canvas2DRenderer;
  let root: UiNode;
  let list: UiNode;
  let frameId: number;
  const constraints = Constraints.tight(400, 300);

  beforeEach(() => {
    vi.stubGlobal(
      'OffscreenCanvas',
      class {
        private readonly context = new RecordingCanvasContext({ transform: true });
        constructor(
          public width: number,
          public height: number
        ) {
          Object.assign(this.context, { canvas: this, filter: 'none' });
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
    renderer = new Canvas2DRenderer({ surface, textCache: false, scrollLayers: true, liveDisplayLists: false });
    frameId = 1;
    root = graph.createNode('app', UiNodeType.Column);
    list = graph.createNode('list', UiNodeType.ScrollView);
    list.setProperty('width', 400);
    list.setProperty('height', 300);
    list.setProperty('surface', 'list');
    const content = graph.createNode('content', UiNodeType.Column);
    content.setProperty('width', 400);
    content.setProperty('surfaceContent', true);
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

  function frame(): void {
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
  }

  function camera(): { e: number; f: number } {
    return (
      renderer as unknown as { surfaceContents: Map<string, { camera: { e: number; f: number } }> }
    ).surfaceContents.get('list')!.camera;
  }

  it('takes its offset for the camera on every frame of a scroll', () => {
    frame();
    for (let y = 10; y <= 400; y += 10) {
      list.setProperty('scrollY', y);
      graph.markDirty(list, DirtyFlags.Transform);
      frame();
      expect(camera()).toMatchObject({ e: 0, f: -y });
    }
  });
});

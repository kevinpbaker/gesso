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
import type { SurfaceFrameUpdate } from '../SurfaceLayers';
import { Canvas2DRenderer } from './Canvas2DRenderer';
import { CanvasSurface } from './CanvasSurface';

/**
 * A surface inside a box set not `visible`: nothing of it shows, so a
 * change in it paints no tile until it is shown again, and then it is
 * painted whole. Mockz's flows page, hidden under Play, had its tiles
 * painted and sent on every frame while its placeholder cards breathed.
 */
describe('a surface inside a hidden box', () => {
  let graph: UiGraph;
  let engine: LayoutEngine;
  let renderer: Canvas2DRenderer;
  let root: UiNode;
  let wrapper: UiNode;
  let firstRow: UiNode;
  let frameId: number;
  let contexts: RecordingCanvasContext[];
  const constraints = Constraints.tight(400, 300);

  beforeEach(() => {
    contexts = [];
    vi.stubGlobal(
      'OffscreenCanvas',
      class {
        private readonly context = new RecordingCanvasContext({ transform: true });
        constructor(
          public width: number,
          public height: number
        ) {
          Object.assign(this.context, { canvas: this, filter: 'none' });
          contexts.push(this.context);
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
    wrapper = graph.createNode('wrapper', UiNodeType.Box);
    wrapper.setProperty('width', 400);
    wrapper.setProperty('height', 300);
    const list = graph.createNode('list', UiNodeType.ScrollView);
    list.setProperty('width', 400);
    list.setProperty('height', 300);
    list.setProperty('surface', 'list');
    const content = graph.createNode('content', UiNodeType.Column);
    content.setProperty('width', 400);
    content.setProperty('surfaceContent', true);
    for (let at = 0; at < 10; at++) {
      const row = graph.createNode(`row-${at}`, UiNodeType.Box);
      row.setProperty('width', 400);
      row.setProperty('height', 50);
      row.setProperty('backgroundColor', '#ff0000');
      graph.appendChild(content, row);
      if (at === 0) {
        firstRow = row;
      }
    }
    graph.appendChild(list, content);
    graph.appendChild(wrapper, list);
    graph.appendChild(root, wrapper);
    engine.layout(root, constraints);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  function frame(): SurfaceFrameUpdate | null {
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
    return renderer.takeSurfaceUpdate!(engine);
  }

  /** How many times a tile set the first row's new colour. */
  function paintedBlue(): number {
    return contexts.reduce(
      (sum, context) =>
        sum + context.calls.filter(call => call.name === 'set:fillStyle' && call.args[0] === '#00f').length,
      0
    );
  }

  it('paints no tile for a change while hidden, and paints it once shown again', () => {
    frame();
    frame();
    wrapper.setProperty('visible', false);
    graph.markDirty(wrapper, DirtyFlags.Paint);
    frame();
    firstRow.setProperty('backgroundColor', '#0000ff');
    graph.markDirty(firstRow, DirtyFlags.Paint);
    frame();
    frame();
    expect(paintedBlue()).toBe(0);
    wrapper.setProperty('visible', true);
    graph.markDirty(wrapper, DirtyFlags.Paint);
    frame();
    expect(paintedBlue()).toBeGreaterThan(0);
  });

  it('tells the page it is hidden, and shown again, and says nothing while that holds', () => {
    expect(frame()?.hidden).toBeUndefined();
    wrapper.setProperty('visible', false);
    graph.markDirty(wrapper, DirtyFlags.Paint);
    expect(frame()?.hidden).toEqual(['list']);
    firstRow.setProperty('backgroundColor', '#0000ff');
    graph.markDirty(firstRow, DirtyFlags.Paint);
    expect(frame()?.hidden).toBeUndefined();
    wrapper.setProperty('visible', true);
    graph.markDirty(wrapper, DirtyFlags.Paint);
    expect(frame()?.hidden).toEqual([]);
  });
});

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

describe('surfaceHover', () => {
  let graph: UiGraph;
  let engine: LayoutEngine;
  let renderer: Canvas2DRenderer;
  let root: UiNode;
  let content: UiNode;
  let frameId: number;
  const constraints = Constraints.tight(400, 300);

  function box(id: string, left: number, top: number, width: number, height: number): UiNode {
    const node = graph.createNode(id, UiNodeType.Box);
    node.setProperty('position', 'absolute');
    node.setProperty('left', left);
    node.setProperty('top', top);
    node.setProperty('width', width);
    node.setProperty('height', height);
    node.setProperty('backgroundColor', '#ff0000');
    return node;
  }

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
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
          return {};
        }
      }
    );
    graph = new UiGraph();
    engine = new LayoutEngine(new CharacterCountTextMeasurer());
    graph.setNodeRemovedListener((node, parent) => engine.detachNode(node, parent));
    const surface = new CanvasSurface(new FakeCanvasHost(new RecordingCanvasContext({ transform: true })));
    surface.setLogicalSize(400, 300, 1);
    renderer = new Canvas2DRenderer({ surface, textCache: false, scrollLayers: false });
    frameId = 1;
    root = graph.createNode('app', UiNodeType.Column);
    const board = graph.createNode('board', UiNodeType.Box);
    board.setProperty('width', 400);
    board.setProperty('height', 300);
    board.setProperty('surface', 'board');
    content = graph.createNode('content', UiNodeType.Box);
    content.setProperty('position', 'absolute');
    content.setProperty('left', 0);
    content.setProperty('top', 0);
    content.setProperty('surfaceContent', true);
    content.setProperty('transform', { x: 20, y: 30, scaleX: 2, scaleY: 2 });
    // A mock that clips what it holds, as a frame on a board does.
    const mock = box('mock', 10, 10, 200, 100);
    mock.setProperty('overflow', 'hidden');
    mock.setProperty('surfaceHover', { color: '#0000ff', width: 2 });
    graph.appendChild(mock, box('a', 10, 10, 50, 20));
    graph.appendChild(mock, box('b', 180, 20, 50, 20));
    const ghost = box('ghost', 0, 50, 100, 40);
    ghost.setProperty('pointerEvents', 'none');
    graph.appendChild(ghost, box('passed', 0, 0, 10, 10));
    const inner = box('inner', 5, 5, 10, 10);
    inner.setProperty('pointerEvents', 'auto');
    graph.appendChild(ghost, inner);
    graph.appendChild(mock, ghost);
    const hidden = box('hidden', 0, 0, 200, 100);
    hidden.setProperty('visible', false);
    graph.appendChild(mock, hidden);
    graph.appendChild(content, mock);
    graph.appendChild(board, content);
    graph.appendChild(root, board);
    engine.layout(root, constraints);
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
    return renderer.takeSurfaceUpdate(engine);
  }

  /** Boxes as `[x0, y0, x1, y1, clip...]` rows. */
  function rows(boxes: Float64Array): number[][] {
    const out: number[][] = [];
    for (let i = 0; i < boxes.length; i += 8) {
      out.push([...boxes.subarray(i, i + 8)]);
    }
    return out;
  }

  it('sends the boxes a pointer can land on in the subtree, in paint order, clipped by the mock', () => {
    const update = frame();
    expect(update?.hovers).toHaveLength(1);
    const hover = update!.hovers![0]!;
    expect(hover.surface).toBe('board');
    expect(hover.roots).toHaveLength(1);
    expect(hover.changed).toHaveLength(1);
    const changed = hover.changed[0]!;
    expect(changed.color).toBe('#00f');
    expect(changed.width).toBe(2);
    // The mock itself is left out, and so are what is under 'none' and the hidden box; a box under 'none' that
    // sets 'auto' is not.
    const mock = [10, 10, 210, 110];
    expect(rows(changed.boxes)).toEqual([
      [20, 20, 70, 40, ...mock],
      [190, 30, 240, 50, ...mock],
      [15, 65, 25, 75, ...mock]
    ]);
    expect(update!.transfer).toContain(changed.boxes.buffer);
  });

  it('sends the boxes again only when something in the subtree changes', () => {
    frame();
    frame();
    expect(frame()?.hovers).toBeUndefined();
    graph.updateProperty('a', 'width', 60, DirtyFlags.Layout);
    const update = frame();
    expect(update?.hovers).toHaveLength(1);
    expect(rows(update!.hovers![0]!.changed[0]!.boxes)[0]!.slice(0, 4)).toEqual([20, 20, 80, 40]);
  });

  it('sends no boxes for a repaint, which moves none', () => {
    frame();
    frame();
    frame();
    graph.updateProperty('a', 'backgroundColor', '#00ff00', DirtyFlags.Paint);
    expect(frame()?.hovers).toBeUndefined();
  });

  it('sends no boxes for a transform beside the subtree, which moves none of them', () => {
    // A name over a frame on a board, scaled on every step of the ease after a zoom.
    const name = box('name', 10, 0, 80, 10);
    graph.appendChild(content, name);
    frame();
    frame();
    frame();
    graph.updateProperty('name', 'transform', { scaleX: 1.5, scaleY: 1.5 }, DirtyFlags.Transform);
    expect(frame()?.hovers).toBeUndefined();
  });

  it('sends the boxes again for a transform above the subtree, a box put in above it included', () => {
    const mock = graph.requireNode('mock');
    const wrap = graph.createNode('wrap', UiNodeType.Box);
    wrap.setProperty('position', 'absolute');
    wrap.setProperty('left', 0);
    wrap.setProperty('top', 0);
    frame();
    frame();
    graph.detachNode(mock);
    graph.appendChild(wrap, mock);
    graph.appendChild(content, wrap);
    frame();
    frame();
    graph.updateProperty('wrap', 'transform', { translateX: 5 }, DirtyFlags.Transform);
    const update = frame();
    expect(update?.hovers).toHaveLength(1);
    expect(rows(update!.hovers![0]!.changed[0]!.boxes)[0]!.slice(0, 4)).toEqual([25, 20, 75, 40]);
  });

  it('spends a few milliseconds a frame on boxes and sends the rest on the next', () => {
    const other = box('other', 0, 150, 100, 50);
    other.setProperty('surfaceHover', { color: '#00ff00' });
    graph.appendChild(other, box('c', 0, 10, 20, 20));
    graph.appendChild(content, other);
    engine.layout(root, constraints);
    // Each subtree's boxes take longer than a frame gives them.
    let clock = 0;
    vi.spyOn(performance, 'now').mockImplementation(() => (clock += 10));
    const first = frame()!.hovers![0]!;
    expect(first.roots).toHaveLength(2);
    expect(first.changed).toHaveLength(1);
    const second = frame()!.hovers![0]!;
    expect(second.changed[0]!.root).toBe(first.roots[1]);
  });

  it('sends a subtree put in, and drops one taken out from the roots', () => {
    const first = frame()!.hovers![0]!.roots[0]!;
    frame();
    const other = box('other', 0, 150, 100, 50);
    other.setProperty('surfaceHover', { color: '#00ff00' });
    graph.appendChild(other, box('c', 0, 160, 20, 20));
    graph.appendChild(content, other);
    graph.markDirty(content, DirtyFlags.Children);
    const added = frame()!.hovers![0]!;
    expect(added.roots).toHaveLength(2);
    expect(added.roots[0]).toBe(first);
    const put = added.changed.find(root => root.root === added.roots[1])!;
    expect(put.color).toBe('#0f0');
    expect(put.width).toBe(1);
    graph.removeNode(graph.getNode('mock')!);
    const removed = frame()!.hovers![0]!;
    expect(removed.roots).toEqual([added.roots[1]]);
    expect(removed.changed.map(root => root.root)).not.toContain(first);
  });

  it('sends them all again after the page lost what it held', () => {
    frame();
    frame();
    renderer.surfaceReset();
    expect(frame()?.hovers?.[0]!.changed).toHaveLength(1);
  });

  it("sends a live subtree that follows the hover as the list's hover calls", () => {
    const overlay = box('overlay', 0, 0, 30, 30);
    overlay.setProperty('backgroundColor', '#00ff00');
    overlay.setProperty('surfaceLive', true);
    overlay.setProperty('surfaceHoverOverlay', true);
    const live = box('live', 0, 0, 30, 30);
    live.setProperty('surfaceLive', true);
    graph.appendChild(content, live);
    graph.appendChild(content, overlay);
    engine.layout(root, constraints);
    const list = frame()!.lists![0]!;
    expect(list.ops.length).toBeGreaterThan(0);
    expect(list.hoverOps?.length).toBeGreaterThan(0);
    expect(JSON.stringify(list.ops)).not.toContain('#0f0');
    expect(JSON.stringify(list.hoverOps)).toContain('#0f0');
  });
});

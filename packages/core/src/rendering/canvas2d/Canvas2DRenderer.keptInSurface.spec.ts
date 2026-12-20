import { afterEach, describe, expect, it, vi } from 'vitest';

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
 * A \`rasterize\` node in a surface's content is drawn into its kept pixels
 * while the content is walked under a clip that lets nothing through. Its
 * own canvas is seen whole: a rounded clip in it is cut as anywhere seen
 * (\`openCovered\`), not hard. Drawn as unseen, a device frame's corners in
 * the lift probe's kept stage were up to 157 levels from the lift the page
 * had played, on 41 pixels a push in CI.
 */
describe('a rasterize node in a surface', () => {
  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it("cuts a rounded clip in its kept pixels as one that is seen, though the surface's walk is unseen", () => {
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
    const opened: { inRaster: boolean; unseen: boolean }[] = [];
    const prototype = Canvas2DRenderer.prototype as unknown as {
      openCovered(this: { rasterDepth: number; unseenDepth: number }, ...args: unknown[]): unknown;
    };
    const original = prototype.openCovered;
    vi.spyOn(prototype, 'openCovered').mockImplementation(function (this: never, ...args: unknown[]) {
      const renderer = this as { rasterDepth: number; unseenDepth: number };
      opened.push({ inRaster: renderer.rasterDepth > 0, unseen: renderer.unseenDepth > 0 });
      return original.apply(renderer, args);
    });
    const graph = new UiGraph();
    const engine = new LayoutEngine(new CharacterCountTextMeasurer());
    const main = new RecordingCanvasContext({ transform: true });
    const surface = new CanvasSurface(new FakeCanvasHost(main));
    surface.setLogicalSize(400, 300, 1);
    const renderer = new Canvas2DRenderer({ surface, textCache: false });
    const root = graph.createNode('app', UiNodeType.Column);
    root.setProperty('width', 400);
    root.setProperty('height', 300);
    const view = graph.createNode('view', UiNodeType.ScrollView);
    view.setProperty('width', 400);
    view.setProperty('height', 300);
    view.setProperty('surface', 'stage');
    const content = graph.createNode('content', UiNodeType.Column);
    content.setProperty('width', 400);
    content.setProperty('surfaceContent', true);
    const kept = graph.createNode('kept', UiNodeType.Column);
    kept.setProperty('width', 400);
    kept.setProperty('rasterize', true);
    const card = graph.createNode('card', UiNodeType.Column);
    card.setProperty('width', 200);
    card.setProperty('height', 100);
    card.setProperty('borderRadius', 12);
    card.setProperty('overflow', 'hidden');
    card.setProperty('backgroundColor', '#ffffff');
    const inside = graph.createNode('inside', UiNodeType.Box);
    inside.setProperty('width', 200);
    inside.setProperty('height', 100);
    inside.setProperty('backgroundColor', '#2f6fb3');
    graph.appendChild(card, inside);
    graph.appendChild(kept, card);
    graph.appendChild(content, kept);
    graph.appendChild(view, content);
    graph.appendChild(root, view);
    const constraints = Constraints.tight(400, 300);
    engine.layout(root, constraints);
    const rasters = (renderer as unknown as { rasters: { keptFor(node: UiNode): unknown } }).rasters;
    for (let frame = 1; frame <= 4 && rasters.keptFor(kept) === undefined; frame++) {
      graph.markDirty(kept, DirtyFlags.Paint);
      const dirty = new Map<UiNode, DirtyFlags>();
      for (const node of graph.getDirtyNodes().take()) {
        dirty.set(node, node.dirtyFlags);
        node.dirtyFlags = DirtyFlags.None;
      }
      const collected = new UiFrame(frame, 0, dirty);
      engine.layoutForFrame(collected, constraints, root);
      renderer.render(root, {
        layout: engine,
        text: new CharacterCountTextMeasurer(),
        now: Number.MAX_SAFE_INTEGER,
        changes: { frame: collected, geometryVersion: engine.geometryVersion, moved: engine.takeMoves() }
      });
      renderer.takeSurfaceUpdate!(engine);
    }
    expect(rasters.keptFor(kept)).toBeDefined();
    expect(opened).toContainEqual({ inRaster: true, unseen: false });
  });
});

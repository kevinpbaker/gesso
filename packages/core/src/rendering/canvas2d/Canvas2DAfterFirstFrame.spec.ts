import { describe, expect, it, vi } from 'vitest';

/**
 * Scroll layers and kept pixels load after a renderer's first frame
 * (`loadCanvas2DAfterFirstFrame`). The suite's setup loads them before
 * any spec runs; these import the renderer afresh, as a worker starts.
 */
async function freshRenderer(options: { rasterCache?: boolean } = {}) {
  vi.resetModules();
  const { UiGraph } = await import('../../graph/UiGraph');
  const { UiNodeType } = await import('../../graph/UiNodeType');
  const { LayoutEngine } = await import('../../layout/LayoutEngine');
  const { Constraints } = await import('../../layout/LayoutTypes');
  const { CharacterCountTextMeasurer } = await import('../../layout/TextMeasurer');
  const { FakeCanvasHost, RecordingCanvasContext } = await import('../RenderTestUtils');
  const { Canvas2DRenderer } = await import('./Canvas2DRenderer');
  const { CanvasSurface } = await import('./CanvasSurface');
  const surface = new CanvasSurface(new FakeCanvasHost(new RecordingCanvasContext({ transform: true })));
  surface.setLogicalSize(100, 100, 1);
  const renderer = new Canvas2DRenderer({ surface, textCache: false, scrollLayers: true, ...options });
  const graph = new UiGraph();
  const root = graph.createNode('app', UiNodeType.Box);
  root.setProperty('width', 100);
  root.setProperty('height', 100);
  root.setProperty('backgroundColor', '#ff0000');
  const engine = new LayoutEngine(new CharacterCountTextMeasurer());
  engine.layout(root, Constraints.tight(100, 100));
  const frame = (): void => renderer.render(root, { layout: engine, text: new CharacterCountTextMeasurer() });
  return { renderer, frame };
}

describe('what a renderer loads after its first frame', () => {
  it('draws its first frame without them, asks for them, and keeps pixels once they are here', async () => {
    const { renderer, frame } = await freshRenderer();
    expect(renderer.rasterCacheStats).toBeNull();
    frame();
    expect(renderer.rasterCacheStats).toBeNull();
    // Asked for by that frame, not by the spec.
    await vi.waitFor(() => {
      frame();
      expect(renderer.rasterCacheStats).not.toBeNull();
    });
  });

  it('keeps no pixels once they are here when told not to', async () => {
    const { renderer, frame } = await freshRenderer({ rasterCache: false });
    frame();
    const { loadCanvas2DAfterFirstFrame } = await import('./Canvas2DRenderer');
    await loadCanvas2DAfterFirstFrame();
    frame();
    expect(renderer.rasterCacheStats).toBeNull();
  });
});

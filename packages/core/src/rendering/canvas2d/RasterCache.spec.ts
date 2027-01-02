import { beforeEach, describe, expect, it, vi } from 'vitest';

import { DirtyFlags } from '../../graph/DirtyFlags';
import { UiGraph } from '../../graph/UiGraph';
import { UiNodeType } from '../../graph/UiNodeType';
import type { UiNode } from '../../graph/UiNode';
import { LayoutEngine } from '../../layout/LayoutEngine';
import { Constraints } from '../../layout/LayoutTypes';
import { CharacterCountTextMeasurer } from '../../layout/TextMeasurer';
import { propertyEffects } from '../../properties/UiPropertyRegistry';
import { UiFrame } from '../../scheduler/UiFrame';
import { callArgs, callsOf, FakeCanvasHost, RecordingCanvasContext } from '../RenderTestUtils';
import { Canvas2DRenderer } from './Canvas2DRenderer';
import { CanvasSurface } from './CanvasSurface';
import type { CanvasHost } from './CanvasSurface';
import { LayoutRecord } from '../../layout/LayoutRecord';
import { RasterCache, SETTLE_MS } from './RasterCache';
import { settledStep } from './KeptScale';

/** A recording context that keeps its transform, as a real one does: a kept subtree is placed by reading it. */
class TransformingContext extends RecordingCanvasContext {
  constructor() {
    super({ transform: true });
  }
}

interface FakeCanvas extends CanvasHost {
  readonly context: TransformingContext;
}

/**
 * Kept subtrees under a camera, asserted as what was drawn where: a
 * frame marked `rasterize` drawn into a canvas of its own once, and
 * copied while the board above it pans and zooms, until something in it
 * changes or the zoom settles at a scale it was not kept at.
 */
describe('kept subtrees (rasterize)', () => {
  let graph: UiGraph;
  let engine: LayoutEngine;
  let context: TransformingContext;
  let renderer: Canvas2DRenderer;
  let canvases: FakeCanvas[];
  let frameId: number;
  let root: UiNode;
  let board: UiNode;
  let frames: UiNode[];
  let swatches: UiNode[];
  const constraints = Constraints.tight(400, 300);

  function setup(options: { rasterCache?: boolean } = {}): void {
    graph = new UiGraph();
    engine = new LayoutEngine(new CharacterCountTextMeasurer());
    context = new TransformingContext();
    const surface = new CanvasSurface(new FakeCanvasHost(context));
    surface.setLogicalSize(400, 300, 1);
    canvases = [];
    renderer = new Canvas2DRenderer({
      surface,
      textCache: false,
      scrollLayers: false,
      rasterCache: options.rasterCache,
      createLayerCanvas: (width, height) => {
        const canvasContext = new TransformingContext();
        const canvas: FakeCanvas = {
          width,
          height,
          context: canvasContext,
          getContext: () => canvasContext as unknown as OffscreenCanvasRenderingContext2D,
          // As an OffscreenCanvas's: what it holds, as a bitmap of its own (`pictureOf`).
          transferToImageBitmap: () => ({ width, height, drawnFrom: canvasContext }) as unknown as ImageBitmap
        } as FakeCanvas;
        canvases.push(canvas);
        return canvas;
      }
    });
    frameId = 1;

    root = graph.createNode('app', UiNodeType.Column);
    board = graph.createNode('board', UiNodeType.Row);
    board.setProperty('gap', 100);
    graph.appendChild(root, board);
    frames = [];
    swatches = [];
    for (let i = 0; i < 2; i++) {
      const frame = graph.createNode(`frame${i}`, UiNodeType.Column);
      frame.setProperty('width', 100);
      frame.setProperty('height', 80);
      frame.setProperty('backgroundColor', '#ffffff');
      frame.setProperty('rasterize', true);
      graph.appendChild(board, frame);
      const swatch = graph.createNode(`swatch${i}`, UiNodeType.Box);
      swatch.setProperty('width', 40);
      swatch.setProperty('height', 20);
      swatch.setProperty('backgroundColor', '#ff0000');
      graph.appendChild(frame, swatch);
      frames.push(frame);
      swatches.push(swatch);
    }
    engine.layout(root, constraints);
    drain();
  }

  beforeEach(() => setup());

  /** A property write as a binding makes one: the value, and the dirt it implies. */
  function set(node: UiNode, property: string, value: unknown): void {
    node.setProperty(property, value);
    graph.markDirty(node, propertyEffects(property));
  }

  /** Where the camera is: the board moved and scaled about its corner. */
  function camera(scale: number, x = 0, y = 0): void {
    set(board, 'transform', { x: 0, y: 0, scaleX: scale, scaleY: scale, translateX: x, translateY: y });
  }

  function drain(): UiFrame {
    graph.processEnvironmentDirty();
    const dirty = new Map<UiNode, DirtyFlags>();
    for (const node of graph.getDirtyNodes().take()) {
      dirty.set(node, node.dirtyFlags);
      node.dirtyFlags = DirtyFlags.None;
    }
    return new UiFrame(frameId++, 0, dirty);
  }

  /** One runtime frame: collect, lay out, draw with the changes. */
  function frame(options: { vouch?: boolean; now?: number } = {}): void {
    const collected = drain();
    engine.layoutForFrame(collected, constraints, root);
    context.calls.length = 0;
    for (const canvas of canvases) {
      canvas.context.calls.length = 0;
    }
    renderer.render(root, {
      layout: engine,
      text: new CharacterCountTextMeasurer(),
      now: options.now ?? 0,
      changes: options.vouch === false ? undefined : { frame: collected, geometryVersion: engine.geometryVersion }
    });
  }

  /** Fills drawn into kept canvases on the last frame: a subtree drawn again. */
  const keptFills = () =>
    canvases.reduce(
      (count, canvas) => count + callsOf(canvas.context, 'fillRect').filter(call => !isMarker(call.args)).length,
      0
    );
  const frameFills = () => callsOf(context, 'fillRect').length;
  const copies = () => callsOf(context, 'drawImage').length;

  it('draws each frame once, and copies it while the camera pans', () => {
    camera(1);
    frame();
    // Each frame's background and its swatch, into its own canvas.
    expect(keptFills()).toBe(4);
    expect(frameFills()).toBe(0);
    expect(copies()).toBe(2);
    for (let step = 1; step <= 5; step++) {
      camera(1, step * 7.25, step * 3);
      frame();
      expect(keptFills()).toBe(0);
      expect(frameFills()).toBe(0);
      expect(copies()).toBe(2);
    }
  });

  it('gives a copy of what it keeps of a frame, as it is now, placed in the frame', () => {
    expect(renderer.pictureOf(frames[0]!)).toBeNull();
    camera(2);
    frame();
    const kept = canvases.length;
    const picture = renderer.pictureOf(frames[0]!);
    // A canvas of its own, with the kept one copied into it: the cache's later draws leave it alone.
    expect(canvases).toHaveLength(kept + 1);
    const copy = canvases.at(-1)!;
    expect(callsOf(copy.context, 'drawImage')).toHaveLength(1);
    // The frame's 100 × 80 and what antialiasing reaches around it, two points each side, at twice the size.
    expect(picture).toMatchObject({ x: -2, y: -2, width: 209 / 2, height: 169 / 2 });
    expect(picture!.bitmap).toMatchObject({ width: 209, height: 169, drawnFrom: copy.context });
  });

  it('places a copy where the frame now is, on whole device pixels', () => {
    camera(1);
    frame();
    const [, x] = callArgs(context, 'drawImage')[0]!;
    camera(1, 30, 0);
    frame();
    const [, moved] = callArgs(context, 'drawImage')[0]!;
    expect((moved as number) - (x as number)).toBe(30);
    expect(Number.isInteger(moved)).toBe(true);
  });

  it('stretches what it kept while a zoom moves, and draws it sharp once the zoom settles', () => {
    camera(1);
    frame({ now: 0 });
    camera(1.5);
    frame({ now: 16 });
    // Stretched, not drawn again: half as large again.
    expect(keptFills()).toBe(0);
    const [, , , width] = callArgs(context, 'drawImage')[0]!;
    expect(width).toBeCloseTo(canvases[0]!.width * 1.5, 5);
    // Asked for the frame that sharpens it, when the zoom will have held.
    expect(renderer.nextRepaint()).toBe(16 + SETTLE_MS);
    // That frame, nothing else having changed: each drawn at 1.5.
    graph.markDirty(root, DirtyFlags.Paint);
    frame({ now: 16 + SETTLE_MS });
    expect(keptFills()).toBe(4);
    expect(renderer.nextRepaint()).toBeUndefined();
    expect(canvases[0]!.width).toBe(Math.ceil((100 + 4) * 1.5) + 1);
  });

  it('draws them sharp on a frame it asks for itself, and nothing else of the canvas', () => {
    camera(1);
    frame({ now: 0 });
    camera(1.5);
    frame({ now: 16 });
    expect(renderer.nextRepaint()).toBe(16 + SETTLE_MS);
    // The runtime's frame with nothing changed (\`UiScheduler.repaint\`): marked on the root, it drew the canvas whole.
    expect(renderer.repaintComing()).toBe(true);
    renderer.resetDamageStats();
    frame({ now: 16 + SETTLE_MS });
    expect(keptFills()).toBe(4);
    expect(renderer.nextRepaint()).toBeUndefined();
    expect(renderer.damageStats.whole).toBe(0);
    expect(renderer.damageStats.rects).toBeGreaterThan(0);
  });

  it('draws again at once when stretched past what still reads, if it is small enough to while the zoom moves', () => {
    camera(1);
    frame({ now: 0 });
    camera(0.3);
    frame({ now: 16 });
    expect(keptFills()).toBe(4);
  });

  it('draws directly what would be larger than the screen, where culling draws only what shows', () => {
    camera(1);
    frame();
    // 104 × 84 at 4 is more pixels than the 400 × 300 screen.
    camera(4);
    frame();
    expect(keptFills()).toBe(0);
    expect(frameFills()).toBeGreaterThan(0);
  });

  it('draws only the frame something changed in', () => {
    camera(1);
    frame();
    set(swatches[1]!, 'backgroundColor', '#00ff00');
    frame();
    expect(keptFills()).toBe(2);
    // Only the changed frame is copied: the other lies outside what the
    // frame drew again (\`FrameDamage.ts\`) and is left as it is.
    expect(copies()).toBe(1);
  });

  it('draws nothing again when a cursor changes inside a frame, on it or on the frame itself', () => {
    camera(1);
    frame();
    // A Mockz frame's cover over all of it sets `grabbing` while the board pans, and its cursor again on the release.
    set(swatches[0]!, 'cursor', 'grabbing');
    set(frames[1]!, 'cursor', 'grabbing');
    frame();
    expect(keptFills()).toBe(0);
  });

  it('draws again when an ancestor changes what it passes down', () => {
    camera(1);
    frame();
    graph.markDirty(board, DirtyFlags.Properties);
    frame();
    expect(keptFills()).toBe(4);
  });

  it('lets go of a frame taken out of the tree on the next frame drawn, and keeps the others', () => {
    camera(1);
    frame();
    const [gone, stays] = canvases;
    graph.removeNode(frames[0]!);
    frame();
    expect(gone!.width).toBe(0);
    expect(stays!.width).toBeGreaterThan(0);
    expect(
      (renderer as unknown as { rasters: { entries: Map<UiNode, unknown> } }).rasters.entries.has(frames[0]!)
    ).toBe(false);
  });

  it('draws everything again on a frame no one vouched for', () => {
    camera(1);
    frame();
    frame({ vouch: false });
    expect(keptFills()).toBe(4);
  });

  it('draws again only the part of a frame a change inside it covers, at the scale the rest was drawn at', () => {
    camera(1);
    frame();
    const kept = canvases[0]!;
    set(swatches[0]!, 'backgroundColor', '#00ff00');
    frame();
    // The swatch's 40 × 20 and a spill around it, cleared and drawn again, clipped to that part.
    const [cleared] = callArgs(kept.context, 'clearRect');
    const [x, y, width, height] = cleared as number[];
    expect(width).toBeLessThan(kept.width);
    expect(height).toBeLessThan(kept.height);
    expect(width * height).toBeLessThan((kept.width * kept.height) / 2);
    expect(x).toBeGreaterThanOrEqual(0);
    expect(y).toBeGreaterThanOrEqual(0);
    expect(callsOf(kept.context, 'clip')).toHaveLength(1);
    // The swatch, and what of the frame's background lies under it.
    expect(callsOf(kept.context, 'fillRect').filter(call => !isMarker(call.args))).toHaveLength(2);
    // The other frame's canvas is untouched.
    expect(callsOf(canvases[1]!.context, 'fillRect').filter(call => !isMarker(call.args))).toHaveLength(0);
  });

  it('draws a frame whole when its own paint changes', () => {
    camera(1);
    frame();
    const kept = canvases[0]!;
    set(frames[0]!, 'backgroundColor', '#eeeeee');
    frame();
    expect(callArgs(kept.context, 'clearRect')[0]).toEqual([0, 0, kept.width, kept.height]);
    expect(callsOf(kept.context, 'clip')).toHaveLength(0);
  });

  it('keeps a frame a small part of which changes on every frame, drawing only that part', () => {
    camera(1);
    frame();
    const before = renderer.pictureVersion(frames[0]!)!;
    for (let k = 0; k < 10; k++) {
      set(swatches[0]!, 'backgroundColor', `#0000${(k + 16).toString(16)}`);
      frame();
      expect(frameFills()).toBe(0);
    }
    expect(renderer.pictureVersion(frames[0]!)).toBe(before + 10);
  });

  it('leaves a frame that changes on every frame to be drawn directly', () => {
    camera(1);
    frame();
    let direct = 0;
    for (let k = 0; k < 10; k++) {
      set(frames[0]!, 'backgroundColor', `#0000${(k + 16).toString(16)}`);
      frame();
      direct += frameFills() > 0 ? 1 : 0;
    }
    expect(direct).toBeGreaterThan(0);
  });

  it('keeps a frame that changed on every frame again once the board has been still a second, and asks for that frame', () => {
    vi.useFakeTimers({ toFake: ['performance'] });
    try {
      camera(1);
      frame();
      for (let k = 0; k < 10; k++) {
        set(frames[0]!, 'backgroundColor', `#0000${(k + 16).toString(16)}`);
        frame();
      }
      expect(renderer.pictureVersion(frames[0]!)).toBeUndefined();
      const asked = renderer.nextRepaint();
      expect(asked).toBeGreaterThan(performance.now());
      vi.advanceTimersByTime(1001);
      graph.markDirty(root, DirtyFlags.Paint);
      frame();
      expect(renderer.pictureVersion(frames[0]!)).toBeGreaterThan(0);
    } finally {
      vi.useRealTimers();
    }
  });

  it('tries a frame that cannot be kept again after twice as long each time running, up to 8 s, and a second once kept', () => {
    vi.useFakeTimers({ toFake: ['performance'] });
    try {
      camera(1);
      frame();
      /** Draws a tenth of a second at a time for so long; the seconds at which it tried to keep the frame. */
      const tries = (seconds: number): number[] => {
        const at: number[] = [];
        for (let k = 0; k < seconds * 10; k++) {
          vi.advanceTimersByTime(100);
          graph.markDirty(root, DirtyFlags.Paint);
          frame();
          if (keptFills() > 0) {
            at.push(k / 10);
          }
        }
        return at;
      };
      const gaps = (at: number[]) => at.slice(1).map((time, i) => Math.round(time - at[i]!));
      // A video plays in it: what it draws follows the clock.
      set(swatches[0]!, 'video', { frame: { width: 16, height: 9, close() {} }, version: 1, width: 16, height: 9 });
      expect(gaps(tries(30))).toEqual([1, 2, 4, 8, 8]);
      // It stops, and the frame is kept once it is next tried.
      set(swatches[0]!, 'video', undefined);
      tries(9);
      expect(renderer.pictureVersion(frames[0]!)).toBeGreaterThan(0);
      // It plays again: tried again after a second.
      set(swatches[0]!, 'video', { frame: { width: 16, height: 9, close() {} }, version: 2, width: 16, height: 9 });
      expect(gaps(tries(4))).toEqual([1, 2]);
    } finally {
      vi.useRealTimers();
    }
  });

  it('draws directly a frame too large to keep at the scale it is drawn at', () => {
    camera(100);
    frame();
    expect(keptFills()).toBe(0);
    expect(frameFills()).toBeGreaterThan(0);
  });

  describe('a page shown again', () => {
    /** Gives each kept canvas pixels to read: its marker, until a browser takes the canvas back. */
    function withPixels(): (canvas: FakeCanvas) => void {
      const marks = new Map<FakeCanvas, number>();
      for (const canvas of canvases) {
        const fill = canvas.context.fillRect.bind(canvas.context);
        Object.assign(canvas.context, {
          fillRect: (x: number, y: number, width: number, height: number) => {
            if (isMarker([x, y, width, height])) {
              marks.set(canvas, 1);
            }
            fill(x, y, width, height);
          },
          getImageData: () => ({ data: [0, 0, 0, marks.get(canvas) ?? 0] })
        });
      }
      return canvas => void marks.set(canvas, 0);
    }

    it('keeps what a browser left alone, and draws again what it took back', () => {
      camera(1);
      frame();
      const takeBack = withPixels();
      // Drawn again once the canvases can be read, so each is marked.
      set(swatches[0]!, 'backgroundColor', '#00ff00');
      set(swatches[1]!, 'backgroundColor', '#00ff00');
      frame();
      takeBack(canvases[1]!);
      renderer.surfaceShown();
      graph.markDirty(root, DirtyFlags.Paint);
      frame();
      // Only the frame whose canvas was emptied is drawn again: its background and swatch.
      expect(keptFills()).toBe(2);
      expect(copies()).toBe(2);
    });

    it('draws everything again where kept pixels cannot be read', () => {
      camera(1);
      frame();
      renderer.surfaceShown();
      graph.markDirty(root, DirtyFlags.Paint);
      frame();
      expect(keptFills()).toBe(4);
    });
  });

  describe('keepPicture', () => {
    /** Takes the first frame's swatch away, as unmounting what a frame shows does. */
    function unmountSwatch(): void {
      graph.removeNode(swatches[0]!);
      engine.detachNode(swatches[0]!, frames[0]!);
    }

    it('copies what it kept while what was beneath it is taken away', () => {
      camera(1);
      frame();
      set(frames[0]!, 'keepPicture', true);
      unmountSwatch();
      frame();
      expect(keptFills()).toBe(0);
      expect(frameFills()).toBe(0);
      expect(copies()).toBeGreaterThan(0);
    });

    it('keeps the size its children gave it while they are gone', () => {
      graph.removeNodeProperty(frames[0]!, 'height', propertyEffects('height'));
      // Its own height, not the row's.
      set(frames[0]!, 'selfY', 'start');
      camera(1);
      frame();
      expect(engine.recordFor(frames[0]!)!.height).toBe(20);
      set(frames[0]!, 'keepPicture', true);
      unmountSwatch();
      frame();
      expect(engine.recordFor(frames[0]!)!.height).toBe(20);
      set(frames[0]!, 'keepPicture', false);
      frame();
      expect(engine.recordFor(frames[0]!)!.height).toBe(0);
    });

    it('stretches it at another scale, and does not draw it sharp once the zoom settles', () => {
      camera(1);
      frame({ now: 0 });
      set(frames[0]!, 'keepPicture', true);
      unmountSwatch();
      frame({ now: 8 });
      const kept = canvases[0]!.width;
      camera(1.5);
      frame({ now: 16 });
      graph.markDirty(root, DirtyFlags.Paint);
      frame({ now: 16 + SETTLE_MS });
      // The other frame is drawn sharp; the kept one is copied, stretched.
      expect(keptFills()).toBe(2);
      expect(canvases[0]!.width).toBe(kept);
      const widths = callArgs(context, 'drawImage').map(([, , , width]) => width as number);
      expect(widths).toContainEqual(expect.closeTo(kept * 1.5, 5));
    });

    it('is drawn again as it now is once it is turned off', () => {
      camera(1);
      frame();
      set(frames[0]!, 'keepPicture', true);
      unmountSwatch();
      frame();
      set(frames[0]!, 'keepPicture', false);
      frame();
      // The background alone: its swatch is gone.
      expect(keptFills()).toBe(1);
    });

    it('gives the version of an up-to-date picture, none once something beneath changes, and a newer one once redrawn', () => {
      expect(renderer.pictureVersion(frames[0]!)).toBeUndefined();
      camera(1);
      frame();
      const first = renderer.pictureVersion(frames[0]!);
      expect(first).toBeGreaterThan(0);
      set(swatches[0]!, 'backgroundColor', '#00ff00');
      // Not drawn: off screen, so the change leaves the picture out of date.
      camera(1, -1000, 0);
      frame();
      expect(renderer.pictureVersion(frames[0]!)).toBeUndefined();
      camera(1);
      frame();
      expect(renderer.pictureVersion(frames[0]!)).toBeGreaterThan(first!);
      // Changed and drawn again on one frame: a newer version, never undefined between.
      const second = renderer.pictureVersion(frames[0]!)!;
      set(swatches[0]!, 'backgroundColor', '#0000ff');
      frame();
      expect(renderer.pictureVersion(frames[0]!)).toBeGreaterThan(second);
    });

    it('shows only what lies in its box once the box is made smaller, and all of it again once the box is back', () => {
      camera(1);
      frame();
      set(frames[0]!, 'keepPicture', true);
      unmountSwatch();
      // Made short: what it kept is 80 tall, and is cut at the box's 30.
      set(frames[0]!, 'height', 30);
      frame();
      const cuts = callArgs(context, 'rect').map(([, , width, height]) => [width as number, height as number]);
      expect(cuts.some(([width, height]) => width > 100 && width < 110 && height > 30 && height < 36)).toBe(true);
      expect(copies()).toBeGreaterThan(0);
      context.calls.length = 0;
      set(frames[0]!, 'height', 80);
      frame();
      // As tall as what it kept: copied whole, cut nowhere.
      expect(
        callArgs(context, 'rect').filter(([, , width]) => (width as number) > 100 && (width as number) < 110)
      ).toHaveLength(0);
    });

    it('stays kept on a frame no one vouched for', () => {
      camera(1);
      frame();
      set(frames[0]!, 'keepPicture', true);
      unmountSwatch();
      frame({ vouch: false });
      // Only the other frame is drawn again.
      expect(keptFills()).toBe(2);
    });
  });

  it('with the cache off, draws every frame directly', () => {
    setup({ rasterCache: false });
    camera(1);
    frame();
    camera(1, 5, 0);
    frame();
    expect(canvases).toHaveLength(0);
    expect(frameFills()).toBe(4);
  });
});

describe('culling under a camera', () => {
  it('skips what a transform that only moves and scales takes off screen', () => {
    const graph = new UiGraph();
    const engine = new LayoutEngine(new CharacterCountTextMeasurer());
    const context = new TransformingContext();
    const surface = new CanvasSurface(new FakeCanvasHost(context));
    surface.setLogicalSize(400, 300, 1);
    const renderer = new Canvas2DRenderer({ surface, textCache: false, scrollLayers: false, rasterCache: false });
    const root = graph.createNode('app', UiNodeType.Column);
    const board = graph.createNode('board', UiNodeType.Row);
    board.setProperty('gap', 100);
    graph.appendChild(root, board);
    for (let i = 0; i < 4; i++) {
      const tile = graph.createNode(`tile${i}`, UiNodeType.Box);
      tile.setProperty('width', 100);
      tile.setProperty('height', 100);
      tile.setProperty('flexShrink', 0);
      tile.setProperty('backgroundColor', '#ff0000');
      graph.appendChild(board, tile);
    }
    const constraints = Constraints.tight(400, 300);
    const draw = (transform: Record<string, number>) => {
      board.setProperty('transform', transform);
      engine.layout(root, constraints);
      context.calls.length = 0;
      renderer.render(root, { layout: engine, text: new CharacterCountTextMeasurer() });
      return callsOf(context, 'fillRect').length;
    };
    // Tiles at 0, 200, 400 and 600: zoomed in twice on the first, only it shows.
    expect(draw({ x: 0, y: 0, scaleX: 2, scaleY: 2 })).toBe(1);
    // Panned so the third and fourth are on screen.
    expect(draw({ x: 0, y: 0, scaleX: 1, scaleY: 1, translateX: -400 })).toBe(2);
    // Zoomed out, all four.
    expect(draw({ x: 0, y: 0, scaleX: 0.5, scaleY: 0.5 })).toBe(4);
    // Turned: culling stops below it, so all four are drawn.
    expect(draw({ x: 0, y: 0, scaleX: 2, scaleY: 2, rotation: 0.1 })).toBe(4);
  });
});

/**
 * Drawing kept frames again for sharpness, budgeted by what each one's
 * walk took: zoomed out, a dense frame is a few pixels and tens of
 * milliseconds, and a pixel budget alone lets every one of them be
 * drawn on the same frame.
 */
describe('sharpening by what a walk costs', () => {
  const frameChanges = (id: number) => ({ frame: new UiFrame(id, 0, new Map()), geometryVersion: 0 });

  function board(count: number, walkMs: number) {
    const graph = new UiGraph();
    const root = graph.createNode('board', UiNodeType.Row);
    const records = Array.from({ length: count }, (_, i) => {
      const node = graph.createNode(`frame${i}`, UiNodeType.Column);
      graph.appendChild(root, node);
      const rec = new LayoutRecord(node);
      rec.x = i * 120;
      rec.width = 100;
      rec.height = 80;
      rec.extentMinX = rec.x;
      rec.extentMaxX = rec.x + 100;
      rec.extentMaxY = 80;
      return rec;
    });
    let clock = 0;
    const cache = new RasterCache(
      (width, height) => {
        const context = new TransformingContext();
        return { width, height, getContext: () => context as unknown as OffscreenCanvasRenderingContext2D };
      },
      SETTLE_MS,
      () => clock
    );
    const context = new TransformingContext();
    let id = 1;
    /** One frame at a scale and a time: how many walks it drew. */
    const draw = (scale: number, now: number): number => {
      cache.resetStats();
      cache.beginFrame(id === 1 ? undefined : frameChanges(id));
      id++;
      context.setTransform(scale, 0, 0, scale, 0, 0);
      for (const rec of records) {
        cache.draw(context, rec.node, rec, now, () => {
          clock += walkMs;
          return true;
        });
      }
      cache.endFrame();
      return cache.stats.drawn;
    };
    return { draw, cache };
  }

  it('draws a costly board again sharp one walk a frame once a zoom settles', () => {
    const { draw, cache } = board(3, 30);
    expect(draw(1, 0)).toBe(3);
    expect(draw(0.5, 16)).toBe(0);
    const settled = 16 + SETTLE_MS;
    expect(draw(0.5, settled)).toBe(1);
    // Another frame asked for at once, for the rest.
    expect(cache.nextRepaint).toBe(settled + 1);
    expect(draw(0.5, settled + 16)).toBe(1);
    expect(draw(0.5, settled + 32)).toBe(1);
    expect(draw(0.5, settled + 48)).toBe(0);
    expect(cache.nextRepaint).toBeUndefined();
  });

  it('draws a cheap board again sharp on one frame', () => {
    const { draw } = board(3, 1);
    draw(1, 0);
    draw(0.5, 16);
    expect(draw(0.5, 16 + SETTLE_MS)).toBe(3);
  });

  it('stretches a costly frame past what reads while the zoom moves, and draws it once it settles', () => {
    const { draw } = board(1, 30);
    draw(1, 0);
    expect(draw(0.25, 16)).toBe(0);
    expect(draw(0.25, 16 + SETTLE_MS)).toBe(1);
  });

  it('draws a cheap frame stretched past what reads while the zoom moves', () => {
    const { draw } = board(1, 1);
    draw(1, 0);
    expect(draw(0.25, 16)).toBe(1);
  });
});

/**
 * Kept subtrees off screen drawn between frames, once the frames have
 * stopped for a while, so that the pan or the zoom out that brings them
 * into view copies them rather than walking them.
 */
describe('kept subtrees drawn ahead (rasterize)', () => {
  let graph: UiGraph;
  let engine: LayoutEngine;
  let context: TransformingContext;
  let renderer: Canvas2DRenderer;
  let canvases: FakeCanvas[];
  let root: UiNode;
  let board: UiNode;
  let frames: UiNode[];
  const constraints = Constraints.tight(400, 300);

  beforeEach(() => {
    graph = new UiGraph();
    engine = new LayoutEngine(new CharacterCountTextMeasurer());
    context = new TransformingContext();
    const surface = new CanvasSurface(new FakeCanvasHost(context));
    surface.setLogicalSize(400, 300, 1);
    canvases = [];
    renderer = new Canvas2DRenderer({
      surface,
      textCache: false,
      scrollLayers: false,
      createLayerCanvas: (width, height) => {
        const canvasContext = new TransformingContext();
        const canvas: FakeCanvas = {
          width,
          height,
          context: canvasContext,
          getContext: () => canvasContext as unknown as OffscreenCanvasRenderingContext2D
        };
        canvases.push(canvas);
        return canvas;
      }
    });
    root = graph.createNode('app', UiNodeType.Column);
    board = graph.createNode('board', UiNodeType.Row);
    board.setProperty('gap', 120);
    graph.appendChild(root, board);
    // Frames at 0, 200, 400, 600, 800 and 2800: the first two on screen,
    // the next on its edge, two within four screens, the last past them.
    // Each smaller than a sixteenth of the surface, so drawn ahead at the
    // scale it shows at.
    frames = [];
    for (let i = 0; i < 6; i++) {
      const frame = graph.createNode(`frame${i}`, UiNodeType.Column);
      frame.setProperty('width', 80);
      frame.setProperty('height', 60);
      frame.setProperty('flexShrink', 0);
      frame.setProperty('backgroundColor', '#ffffff');
      frame.setProperty('rasterize', true);
      if (i === 5) {
        frame.setProperty('marginLeft', 1880);
      }
      graph.appendChild(board, frame);
      frames.push(frame);
    }
    engine.layout(root, constraints);
    draw();
  });

  function draw(): void {
    graph.processEnvironmentDirty();
    const dirty = new Map<UiNode, DirtyFlags>();
    for (const node of graph.getDirtyNodes().take()) {
      dirty.set(node, node.dirtyFlags);
      node.dirtyFlags = DirtyFlags.None;
    }
    const collected = new UiFrame(1, 0, dirty);
    engine.layoutForFrame(collected, constraints, root);
    context.calls.length = 0;
    for (const canvas of canvases) {
      canvas.context.calls.length = 0;
    }
    renderer.render(root, {
      layout: engine,
      text: new CharacterCountTextMeasurer(),
      now: 0,
      changes: { frame: collected, geometryVersion: engine.geometryVersion }
    });
  }

  const quiet = () => performance.now() + 1000;
  const keptFills = () =>
    canvases.reduce(
      (count, canvas) => count + callsOf(canvas.context, 'fillRect').filter(call => !isMarker(call.args)).length,
      0
    );

  it('waits for the frames to stop, and says when to ask again', () => {
    const drawn = canvases.length;
    const at = renderer.prepareAhead(engine, Infinity, () => performance.now());
    expect(typeof at).toBe('number');
    expect(at as number).toBeGreaterThan(performance.now());
    expect(canvases.length).toBe(drawn);
  });

  it('draws those within four screens once it is quiet, and nothing when they are all kept', () => {
    // The two on screen, drawn by the frame.
    expect(canvases).toHaveLength(2);
    expect(renderer.prepareAhead(engine, Infinity, quiet)).toBe(false);
    // The two past the edge within reach; not the one on the edge, which
    // is the next frame's, nor the one past four screens.
    expect(canvases).toHaveLength(4);
    expect(renderer.prepareAhead(engine, Infinity, quiet)).toBe(false);
    expect(canvases).toHaveLength(4);
  });

  it('draws one a turn when its deadline is near', () => {
    let time = quiet();
    const clock = () => (time += 10);
    // Quiet at the first reading; one drawn, whatever the time; past it at the next.
    expect(renderer.prepareAhead(engine, time + 15, clock)).toBe(true);
    expect(canvases).toHaveLength(3);
  });

  it('copies what it drew ahead when a pan brings it into view', () => {
    renderer.prepareAhead(engine, Infinity, quiet);
    // Frames 3 and 4 into view.
    board.setProperty('transform', { x: 0, y: 0, scaleX: 1, scaleY: 1, translateX: -500, translateY: 0 });
    graph.markDirty(board, propertyEffects('transform'));
    draw();
    expect(keptFills()).toBe(0);
    // At 100 and 300, less the spare pixels kept past each frame's edge.
    const placed = callArgs(context, 'drawImage').map(([, x]) => x);
    expect(placed).toEqual(expect.arrayContaining([98, 298]));
  });

  it('draws one larger than a sixteenth of the surface ahead at a smaller scale', () => {
    // 300 × 200 is half the surface; a sixteenth of it is 7,500 pixels.
    frames[3]!.setProperty('width', 300);
    frames[3]!.setProperty('height', 200);
    graph.markDirty(frames[3]!, propertyEffects('width'));
    draw();
    renderer.prepareAhead(engine, Infinity, quiet);
    const widest = Math.max(...canvases.map(canvas => canvas.width));
    expect(widest).toBe(Math.ceil((300 + 4) * Math.sqrt(7500 / 60000)) + 1);
  });

  /** Makes frame 3 tall, of `blocks` coloured blocks 100 high, and lays it out. */
  function tallFrame(blocks: number): UiNode[] {
    const frame = frames[3]!;
    frame.setProperty('height', blocks * 100);
    const children: UiNode[] = [];
    for (let k = 0; k < blocks; k++) {
      const block = graph.createNode(`block${k}`, UiNodeType.Box);
      block.setProperty('height', 100);
      block.setProperty('flexShrink', 0);
      block.setProperty('backgroundColor', '#33669' + k);
      graph.appendChild(frame, block);
      children.push(block);
    }
    graph.markDirty(frame, propertyEffects('height'));
    draw();
    return children;
  }

  /** A turn of one band: the clock is past the deadline once a band is drawn. */
  const oneBand = () => {
    let time = quiet();
    return renderer.prepareAhead(engine, time + 1.5, () => (time += 1));
  };

  it('draws a tall subtree a band a turn, culled to the band, and keeps it once every band is drawn', () => {
    tallFrame(8);
    const before = canvases.length;
    expect(oneBand()).toBe(true);
    const pending = canvases[before]!;
    // The first band, a sixteenth of the rows: the frame's own fill and the block it reaches.
    const firstFills = callsOf(pending.context, 'fillRect').length;
    expect(firstFills).toBeLessThanOrEqual(3);
    let turns = 1;
    while (oneBand() === true && turns < 200) {
      turns++;
    }
    expect(turns).toBeGreaterThan(4);
    // Every block was drawn into it, and only in the bands it reaches: a band shorter than a block meets two at most.
    const tops = callArgs(pending.context, 'fillRect')
      .filter(([, , , height]) => height === 100)
      .map(([, y]) => y);
    expect(new Set(tops)).toEqual(new Set([0, 100, 200, 300, 400, 500, 600, 700]));
    expect(tops.length).toBeLessThanOrEqual(2 * turns);
    // A pan that brings it into view copies it.
    board.setProperty('transform', { x: 0, y: 0, scaleX: 1, scaleY: 1, translateX: -500, translateY: 0 });
    graph.markDirty(board, propertyEffects('transform'));
    draw();
    expect(callsOf(pending.context, 'fillRect')).toHaveLength(0);
  });

  it('counts a subtree drawn in bands as drawn, so a surface layer showing it sends its pixels', () => {
    tallFrame(8);
    const rasters = (renderer as unknown as { rasters: RasterCache }).rasters;
    let turns = 0;
    while (oneBand() === true && turns < 200) {
      turns++;
    }
    expect(rasters.keptFor(frames[3]!)?.version).toBe(1);
  });

  it('clips each band to its rows', () => {
    tallFrame(4);
    const before = canvases.length;
    oneBand();
    const pending = canvases[before]!;
    const clips = callsOf(pending.context, 'rect');
    expect(clips.length).toBeGreaterThan(0);
    const [x, y, width] = callArgs(pending.context, 'rect')[0]!;
    expect([x, y]).toEqual([0, 0]);
    expect(width).toBe(pending.width);
  });

  it('starts a part drawn subtree again from the top when a frame changes what it shows', () => {
    const blocks = tallFrame(8);
    const before = canvases.length;
    oneBand();
    oneBand();
    oneBand();
    const pending = canvases[before]!;
    blocks[0]!.setProperty('backgroundColor', '#ff0000');
    graph.markDirty(blocks[0]!, propertyEffects('backgroundColor'));
    draw();
    pending.context.calls.length = 0;
    oneBand();
    // Drawn from row 0 again: the first band clears from the top.
    const cleared = callArgs(pending.context, 'clearRect')[0]!;
    expect(cleared[1]).toBe(0);
  });

  it('lets go of a part drawn subtree taken out of the tree', () => {
    tallFrame(8);
    const before = canvases.length;
    expect(oneBand()).toBe(true);
    graph.removeNode(frames[3]!);
    draw();
    expect(canvases[before]!.width).toBe(0);
  });

  it('lets go of a part drawn subtree a frame draws first', () => {
    tallFrame(8);
    const before = canvases.length;
    oneBand();
    const pending = canvases[before]!;
    board.setProperty('transform', { x: 0, y: 0, scaleX: 1, scaleY: 1, translateX: -500, translateY: 0 });
    graph.markDirty(board, propertyEffects('transform'));
    draw();
    // The frame drew it into a canvas of its own; the next turn lets the part drawn one go.
    while (oneBand() === true) {
      // Other frames ahead, if any.
    }
    expect(pending.width).toBe(0);
  });
});

/** The pixel `markKept` fills in a kept canvas's corner, which says the canvas kept its pixels and draws nothing. */
function isMarker(args: readonly unknown[]): boolean {
  return args[2] === 1 && args[3] === 1;
}

/**
 * A surface's layers, which the page shows under its own camera: kept at
 * steps of the zoom (`settledStep`), so a zoom that settles again in the
 * step they were kept at draws nothing, and zoomed out, shrunk from the
 * pixels they have rather than walked again.
 */
describe('layers kept at steps of the zoom', () => {
  const frameChanges = (id: number, changed: readonly UiNode[] = []) => ({
    frame: new UiFrame(id, 0, new Map(changed.map(node => [node, DirtyFlags.Paint]))),
    geometryVersion: 0
  });

  function layers(count: number, width = 100, height = 80, cost: (index: number) => number = () => 0) {
    const graph = new UiGraph();
    const root = graph.createNode('board', UiNodeType.Row);
    const records = Array.from({ length: count }, (_, i) => {
      const node = graph.createNode(`frame${i}`, UiNodeType.Column);
      graph.appendChild(root, node);
      const rec = new LayoutRecord(node);
      rec.x = i * (width + 20);
      rec.width = width;
      rec.height = height;
      rec.extentMinX = rec.x;
      rec.extentMaxX = rec.x + width;
      rec.extentMaxY = height;
      return rec;
    });
    const canvases: {
      width: number;
      height: number;
      context: TransformingContext;
    }[] = [];
    const cache = new RasterCache(
      (width, height) => {
        const context = new TransformingContext();
        const canvas = {
          width,
          height,
          context,
          getContext: () => context as unknown as OffscreenCanvasRenderingContext2D
        };
        canvases.push(canvas);
        return canvas;
      },
      SETTLE_MS,
      () => spent
    );
    const context = new TransformingContext();
    /** The cache's clock, which only walks move on. */
    let spent = 0;
    let id = 1;
    let walks = 0;
    /** One frame at a scale and a time, as a surface's layers are drawn: what it walked and what it shrank. */
    const draw = (
      scale: number,
      now: number,
      rested = false,
      {
        sent,
        ...options
      }: {
        /** Told of each drawn sharp after the walk, the first the nearest (`sharpenWaiting`); without it, as they are met. */
        sent?: (index: number) => void;
        /** A frame for something else (`beginFrame`). */
        passing?: boolean;
        changed?: readonly UiNode[];
      } = {}
    ): { walked: number; derived: number } => {
      cache.resetStats();
      cache.beginFrame(id === 1 ? undefined : frameChanges(id, options.changed), Infinity, undefined, options.passing);
      id++;
      context.setTransform(scale, 0, 0, scale, 0, 0);
      walks = 0;
      for (const [index, rec] of records.entries()) {
        cache.draw(
          context,
          rec.node,
          rec,
          now,
          () => {
            walks++;
            spent += cost(index);
            return true;
          },
          false,
          'visible',
          rested ? undefined : settledStep(scale, 1) / scale,
          sent && (() => sent(index))
        );
      }
      cache.sharpenWaiting(0, 0);
      cache.endFrame();
      return { walked: walks, derived: cache.stats.derived };
    };
    return { draw, cache, records, canvases };
  }

  it('settles a zoom of 1 at a pixel to a pixel', () => {
    const { draw, cache, records } = layers(1);
    draw(1, 0);
    expect(cache.keptFor(records[0]!.node)?.scaleX).toBe(1);
  });

  it('keeps the step nearest the scale, within an eighth of an octave', () => {
    for (const scale of [0.13, 0.5, 0.77, 1.3, 2.9]) {
      const step = settledStep(scale, 1);
      expect(Math.abs(Math.log2(step / scale))).toBeLessThanOrEqual(1 / 8 + 1e-12);
      expect(Math.log2(step) * 4).toBeCloseTo(Math.round(Math.log2(step) * 4));
    }
    expect(settledStep(2, 2)).toBe(2);
    expect(settledStep(2.5, 2)).toBeCloseTo(2 * Math.pow(2, 1 / 4));
  });

  it('draws nothing when a zoom settles again in the step it was kept at', () => {
    const { draw } = layers(3);
    draw(1.3, 0);
    draw(1.35, 16);
    expect(draw(1.35, 16 + SETTLE_MS)).toEqual({ walked: 0, derived: 0 });
  });

  it('shrinks what it kept rather than walking it again once a zoom out settles', () => {
    const { draw, cache, records } = layers(3);
    expect(draw(1, 0).walked).toBe(3);
    expect(draw(0.7, 16)).toEqual({ walked: 0, derived: 0 });
    expect(draw(0.7, 16 + SETTLE_MS)).toEqual({ walked: 0, derived: 3 });
    const kept = cache.keptFor(records[0]!.node)!;
    expect(kept.scaleX).toBeCloseTo(settledStep(0.7, 1));
    expect(kept.canvasWidth).toBe(Math.ceil(kept.scaleX * 104) + 1);
  });

  it('places the shrunk pixels where the walk would have drawn them', () => {
    const { draw, canvases } = layers(1);
    draw(1, 0);
    draw(0.5, 16);
    draw(0.5, 16 + SETTLE_MS);
    const shrunk = canvases.at(-1)!;
    const copy = shrunk.context.calls.find(call => call.name === 'drawImage')!;
    // Its corner on the same fraction of a pixel, the whole of what it kept at half the size.
    expect(copy.args.slice(1)).toEqual([0, 0, (104 + 1) * 0.5, (84 + 1) * 0.5]);
  });

  it('walks again when zoomed in, and after shrinking twice running by less than an octave', () => {
    const { draw } = layers(1);
    draw(1, 0);
    let now = 0;
    const settle = (scale: number) => {
      draw(scale, (now += 16));
      return draw(scale, (now += SETTLE_MS));
    };
    expect(settle(0.84)).toEqual({ walked: 0, derived: 1 });
    expect(settle(0.71)).toEqual({ walked: 0, derived: 1 });
    expect(settle(0.59)).toEqual({ walked: 1, derived: 0 });
    // An octave down averages what an earlier shrink softened.
    expect(settle(0.25)).toEqual({ walked: 0, derived: 1 });
    expect(settle(0.5)).toEqual({ walked: 1, derived: 0 });
  });

  it('walks it again at the scale itself once the zoom rests, however near the step', () => {
    const { draw, cache, records } = layers(2);
    draw(1, 0);
    draw(0.7, 16);
    expect(draw(0.7, 16 + SETTLE_MS)).toEqual({ walked: 0, derived: 2 });
    expect(draw(0.7, 600, true)).toEqual({ walked: 2, derived: 0 });
    expect(cache.keptFor(records[0]!.node)?.scaleX).toBe(0.7);
  });

  it('keeps what it drew at rest while a zoom moves inside the same step', () => {
    const { draw } = layers(2);
    draw(0.7, 0, true);
    draw(0.72, 16);
    expect(draw(0.72, 16 + SETTLE_MS)).toEqual({ walked: 0, derived: 0 });
  });

  it('draws them sharp a screen of pixels a frame, nearest first, within what it may keep, and asks for no more', () => {
    const { draw, cache, canvases } = layers(40, 1000, 800);
    const kept = (): number => canvases.reduce((sum, { width, height }) => sum + width * height, 0);
    const sent: number[] = [];
    const perFrame: number[] = [];
    for (let now = 0; now === 0 || cache.nextRepaint !== undefined; now += 16) {
      draw(1, now, true);
    }
    draw(1.5, 5000, true);
    let now = 5000 + SETTLE_MS;
    for (let frame = 0; frame < 40 && cache.nextRepaint !== undefined; frame++, now += 16) {
      perFrame.push(draw(1.5, now, true, { sent: index => sent.push(index) }).walked);
      expect(kept()).toBeLessThanOrEqual(50_331_648);
    }
    // Four of 1.8 million pixels fit the 8 million of a frame, and as many are drawn as there is room to keep
    // at that size; the rest keep the size they have and hold up nothing.
    expect(cache.nextRepaint).toBeUndefined();
    expect(perFrame.slice(0, 4)).toEqual([4, 4, 4, 4]);
    expect(sent).toEqual(sent.map((_, i) => i));
    expect(sent.length).toBeGreaterThanOrEqual(16);
    expect(sent.length).toBeLessThan(40);
  });

  it('draws one a frame whatever it costs, the next when the nearest has no room to be kept', () => {
    const { draw, cache } = layers(3, 100, 80, () => 30);
    draw(1, 0, true);
    draw(1, 16, true);
    draw(1, 32, true);
    draw(1.5, 5000, true);
    const sent: number[] = [];
    vi.spyOn(cache as unknown as { make: (pixels: number) => boolean }, 'make').mockReturnValueOnce(false);
    draw(1.5, 5000 + SETTLE_MS, true, { sent: index => sent.push(index) });
    expect(sent).toEqual([1]);
    draw(1.5, 5016 + SETTLE_MS, true, { sent: index => sent.push(index) });
    expect(sent).toEqual([1, 0]);
  });

  it('puts none further out before one the frame has no time for', () => {
    const { draw } = layers(3, 100, 80, index => [8, 8, 1][index]!);
    for (const now of [0, 16, 32]) {
      draw(1, now, true);
    }
    draw(1.5, 5000, true);
    const sent: number[] = [];
    draw(1.5, 5000 + SETTLE_MS, true, { sent: index => sent.push(index) });
    expect(sent).toEqual([0]);
    draw(1.5, 5016 + SETTLE_MS, true, { sent: index => sent.push(index) });
    expect(sent).toEqual([0, 1, 2]);
  });

  it('shrinks one a frame, rather than walks it, when what changed took the time there is', () => {
    const { draw, records } = layers(3, 100, 80, index => (index === 0 ? 30 : 1));
    draw(1, 0);
    draw(1, 16);
    draw(0.7, 32);
    const sent = vi.fn<(index: number) => void>();
    expect(draw(0.7, 32 + SETTLE_MS, false, { sent, changed: [records[0]!.node] })).toEqual({ walked: 1, derived: 1 });
    expect(sent.mock.calls).toEqual([[1]]);
  });

  it('asks for the frame a zoom settles in, not for one before it', () => {
    const { draw, cache } = layers(2);
    draw(1, 0, true);
    draw(1.5, 16, true, { sent: vi.fn<(index: number) => void>() });
    expect(cache.nextRepaint).toBe(16 + SETTLE_MS);
  });

  it('forgets what waited in a frame that never finished', () => {
    const { draw, cache, records } = layers(1);
    const sent = vi.fn<(index: number) => void>();
    draw(1, 0, true);
    draw(1.5, 16, true);
    const sharpen = vi.spyOn(cache, 'sharpenWaiting').mockImplementationOnce(() => {
      throw new Error('a walk that failed');
    });
    expect(() => draw(1.5, 16 + SETTLE_MS, true, { sent })).toThrow('a walk that failed');
    sharpen.mockRestore();
    cache.beginFrame(frameChanges(90));
    cache.sharpenWaiting(0, 0);
    cache.endFrame();
    expect(sent).not.toHaveBeenCalled();
    expect(cache.keptFor(records[0]!.node)?.scaleX).toBe(1);
  });

  it('asks for no more of one drawn sharp on a frame for something else', () => {
    const { draw, cache } = layers(1);
    draw(1, 0, true);
    draw(1.5, 16, true);
    expect(draw(1.5, 16 + SETTLE_MS, true, { passing: true }).walked).toBe(1);
    expect(cache.nextRepaint).toBeUndefined();
  });

  it('waits on through a frame for something else, until it is drawn or its own frame has come', () => {
    const { draw, cache, records } = layers(2);
    draw(1, 0, true);
    draw(1.5, 16, true);
    const at = cache.nextRepaint;
    expect(at).toBe(16 + SETTLE_MS);
    // A caret blinked: the frame reaches none of them.
    cache.beginFrame(frameChanges(90), Infinity, undefined, true);
    cache.endFrame();
    expect(cache.nextRepaint).toBe(at);
    expect([...cache.wanting.nodes]).toEqual(records.map(rec => rec.node));
    // Theirs, which reached none of them either: they are out of view.
    cache.beginFrame(frameChanges(91));
    cache.endFrame();
    expect(cache.nextRepaint).toBeUndefined();
  });

  it('shrinks rather than walks mid-zoom, once stretched past what reads', () => {
    const { draw } = layers(1);
    draw(1, 0);
    expect(draw(0.3, 16)).toEqual({ walked: 0, derived: 1 });
  });
});

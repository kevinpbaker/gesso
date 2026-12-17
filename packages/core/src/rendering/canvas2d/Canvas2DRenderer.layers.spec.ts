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

  it('walks no layer under the content on a frame that only pans its camera, and keeps the camera', () => {
    const content = frame.parent!;
    // A box of its own, so its transform damages the canvas as a board's content does.
    set(content, 'width', 60);
    set(content, 'height', 60);
    placed();
    draw();
    const walked = vi.spyOn(renderer as unknown as { drawLayer: () => boolean }, 'drawLayer');
    set(content, 'transform', { translateX: 30, translateY: -12, scaleX: 1, scaleY: 1 });
    draw();
    expect(walked).not.toHaveBeenCalled();
    const camera = (
      renderer as unknown as { surfaceCameras: Map<string, { e: number; f: number }> }
    ).surfaceCameras.get('board');
    expect(camera?.e).toBeCloseTo(30);
    expect(camera?.f).toBeCloseTo(-12);
    // A change under the content is walked, panned or not.
    set(frame, 'backgroundColor', '#00ff00');
    set(content, 'transform', { translateX: 40, translateY: -12, scaleX: 1, scaleY: 1 });
    draw();
    expect(walked).toHaveBeenCalled();
    // And so is a zoom, which its layers are drawn sharp again after.
    walked.mockClear();
    set(content, 'transform', { translateX: 40, translateY: -12, scaleX: 1.5, scaleY: 1.5 });
    draw();
    expect(walked).toHaveBeenCalled();
  });

  it('draws none of the canvas again for a zoom or a change inside the content, and still walks its layers', () => {
    const content = frame.parent!;
    // As big as the board, as a board's content is: damaged whole, every frame of a pinch drew the whole canvas.
    set(content, 'width', 400);
    set(content, 'height', 300);
    const backdrop = graph.createNode('backdrop', UiNodeType.Box);
    backdrop.setProperty('position', 'absolute');
    backdrop.setProperty('left', 0);
    backdrop.setProperty('top', 0);
    backdrop.setProperty('width', 380);
    backdrop.setProperty('height', 280);
    backdrop.setProperty('backgroundColor', '#0000ff');
    graph.insertBefore(content, backdrop, frame);
    placed();
    draw();
    const walked = vi.spyOn(renderer as unknown as { drawLayer: () => boolean }, 'drawLayer');
    const { whole, pixels } = renderer.damageStats;
    set(content, 'transform', { x: 0, y: 0, scaleX: 1.5, scaleY: 1.5 });
    draw();
    expect(walked).toHaveBeenCalled();
    expect(renderer.damageStats.whole).toBe(whole);
    expect(renderer.damageStats.pixels - pixels).toBe(1);
    // A box under the frames grows, as a board's status backdrops do while its names ease after a zoom.
    set(backdrop, 'width', 390);
    draw();
    expect(renderer.damageStats.whole).toBe(whole);
    expect(renderer.damageStats.pixels - pixels).toBe(2);
  });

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

  /*
    A picture kept on purpose (\`keepPicture\`) is kept whatever its
    box's size. A Mockz frame made short again (Expand off) kept the tall
    picture of it, and the page showed all of it, over the frames laid
    out below, until the frame was drawn again.
  */
  it('cuts a kept layer to its box once the box is made smaller, and shows it whole once the box is back', () => {
    const first = placed();
    set(frame, 'keepPicture', true);
    draw();
    set(frame, 'height', 30);
    const cut = draw()?.layers.find(layer => layer.id === first.id);
    expect(cut?.bitmap).toBeUndefined();
    expect(cut?.height).toBeGreaterThan(80);
    expect(cut?.cut?.height).toBeGreaterThan(30);
    expect(cut?.cut?.height).toBeLessThan(36);
    // As wide as its box: only its foot is cut.
    expect(cut!.width! - cut!.cut!.width).toBeLessThan(2);
    set(frame, 'height', 80);
    const whole = draw()?.layers.find(layer => layer.id === first.id);
    expect(whole?.y).toBeCloseTo(first.y);
    expect(whole?.cut).toBeUndefined();
  });

  /*
    A change inside a layer draws again only its part of the layer's
    canvas (\`RasterCache.repair\`), and the page is sent that part alone,
    to write into the texture it holds: a character typed into a Mockz
    frame sent the whole frame on every key.
  */
  it('sends only the part of a layer a change inside it drew again, where it goes in the layer', () => {
    const swatch = graph.createNode('swatch', UiNodeType.Box);
    swatch.setProperty('position', 'absolute');
    swatch.setProperty('left', 50);
    swatch.setProperty('top', 40);
    swatch.setProperty('width', 20);
    swatch.setProperty('height', 10);
    swatch.setProperty('backgroundColor', '#00ff00');
    graph.appendChild(frame, swatch);
    engine.layout(root, constraints);
    const first = placed();
    set(swatch, 'backgroundColor', '#0000ff');
    const sent = draw()?.layers.filter(layer => layer.id === first.id) ?? [];
    expect(sent).toHaveLength(1);
    const part = sent[0]!;
    expect(part.bitmap).toBeDefined();
    expect(part.band).toBeUndefined();
    // The swatch with a spill of 8 around it, a pixel out for antialiasing: from 50 − 8 + 2 (the kept
    // area starts 2 before the frame) − 1.
    expect(part.region).toEqual({ x: 43, y: 33 });
    // Placed already, where it is.
    expect(part.x).toBeUndefined();
    // Nothing changed since: nothing sent.
    expect(draw()?.layers.some(layer => layer.id === first.id) ?? false).toBe(false);
    // Its own paint changed: sent whole.
    set(frame, 'backgroundColor', '#00ffff');
    const whole = draw()?.layers.filter(layer => layer.id === first.id) ?? [];
    expect(whole).toHaveLength(1);
    expect(whole[0]!.region).toBeUndefined();
    expect(whole[0]!.x).toBeCloseTo(first.x);
  });

  it('drops the layer from the page when its node is resized out of view', () => {
    const first = placed();
    set(frame, 'top', 2000);
    set(frame, 'height', 400);
    expect(draw()?.drops).toContain(first.id);
  });

  /*
    A board's frame rebuilt for a save is a new node in the old one's
    place. The old one's layer went from the page on the frame its node
    left, and the new one's, held back by the frame's budget, came a
    frame or more later: the board showed a hole there in between.
  */
  it('keeps the layer of a node that left on the page until the layer held back in its place comes', () => {
    const first = placed();
    const content = frame.parent!;
    // Built for a save: another frame, drawn first, spends the frame's budget, and the one in its place waits.
    const other = frameAt('other', 20);
    other.setProperty('left', 200);
    const rebuilt = frameAt('rebuilt', 20);
    graph.removeNode(frame);
    graph.appendChild(content, other);
    graph.appendChild(content, rebuilt);
    engine.layout(root, constraints);
    // Each draw into the cache takes 20 ms: past the first, a frame's budget holds the rest back.
    let now = 0;
    vi.spyOn(performance, 'now').mockImplementation(() => (now += 20));
    const isFrame = (layer: { overlay?: boolean; floor?: boolean; y?: number }) =>
      layer.overlay !== true && layer.floor !== true && layer.y !== undefined;
    let heldBack = false;
    for (let tries = 0; tries < 10; tries++) {
      graph.markDirty(root, DirtyFlags.Paint);
      const update = draw();
      const frames = update?.layers.filter(isFrame) ?? [];
      const inPlace = frames.find(
        layer => layer.id !== first.id && Math.abs(layer.x! - first.x) < 1 && Math.abs(layer.y! - first.y) < 1
      );
      if (inPlace === undefined) {
        heldBack = true;
        expect(update?.drops ?? []).not.toContain(first.id);
        continue;
      }
      expect(heldBack).toBe(true);
      // The new layer, and the old one's drop after it, in one update.
      expect(update!.drops).toContain(first.id);
      return;
    }
    throw new Error('The layer held back never came.');
  });

  /*
    While the layer of what left stays, the tiles over it cut it out: the
    section's colour painted over it tinted the frames a save rebuilt, on
    the frame they left, until the tiles were painted again.
  */
  it('cuts the layer of a node that left out of the tiles painted on the frame it leaves', () => {
    const contexts: RecordingCanvasContext[] = [];
    vi.stubGlobal(
      'OffscreenCanvas',
      class {
        private readonly context = new RecordingCanvasContext({ transform: true });
        constructor(
          public width: number,
          public height: number
        ) {
          contexts.push(this.context);
        }
        getContext(): RecordingCanvasContext {
          return this.context;
        }
        transferToImageBitmap(): object {
          return { close() {} };
        }
      }
    );
    const content = frame.parent!;
    const backdrop = graph.createNode('backdrop', UiNodeType.Box);
    backdrop.setProperty('position', 'absolute');
    backdrop.setProperty('left', 0);
    backdrop.setProperty('top', 0);
    backdrop.setProperty('width', 400);
    backdrop.setProperty('height', 300);
    backdrop.setProperty('zIndex', -1);
    backdrop.setProperty('backgroundColor', '#8000ff40');
    graph.insertBefore(content, backdrop, frame);
    engine.layout(root, constraints);
    placed();
    const other = frameAt('other', 20);
    other.setProperty('left', 200);
    const rebuilt = frameAt('rebuilt', 20);
    graph.removeNode(frame);
    graph.appendChild(content, other);
    graph.appendChild(content, rebuilt);
    engine.layout(root, constraints);
    let now = 0;
    vi.spyOn(performance, 'now').mockImplementation(() => (now += 20));
    const before = contexts.map(context => context.calls.length);
    graph.markDirty(root, DirtyFlags.Paint);
    const update = draw();
    expect(update?.layers.some(layer => layer.overlay === true)).toBe(true);
    const cuts = contexts.flatMap((context, i) =>
      context.calls
        .slice(before[i] ?? 0)
        .filter(call => call.name === 'clearRect' && call.args[0] === 10 && call.args[1] === 20)
    );
    // Where the frame stood, and the one built in its place waits.
    expect(cuts.length).toBeGreaterThan(0);
  });

  it('drops the layer of a node that left at once when no layer is due where it lay', () => {
    const first = placed();
    graph.removeNode(frame);
    engine.layout(root, constraints);
    graph.markDirty(root, DirtyFlags.Paint);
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

  /*
    A board's names are each a box that scales a kept picture, on every
    step of the ease after a zoom. The box paints nothing and its picture
    is a layer, so a step moves only the layer: the tiles under it, a
    section's status colour, are painted again once, on the first frame
    the name holds still, not on every step.
  */
  it('paints no tiles for a box that only scales a layer, and paints them once it holds still', () => {
    const content = frame.parent!;
    const backdrop = graph.createNode('backdrop', UiNodeType.Box);
    backdrop.setProperty('position', 'absolute');
    backdrop.setProperty('left', 0);
    backdrop.setProperty('top', 0);
    backdrop.setProperty('width', 400);
    backdrop.setProperty('height', 300);
    backdrop.setProperty('backgroundColor', '#8000ff40');
    graph.insertBefore(content, backdrop, frame);
    const name = graph.createNode('name', UiNodeType.Box);
    name.setProperty('position', 'absolute');
    name.setProperty('left', 150);
    name.setProperty('top', 200);
    const picture = frameAt('picture', 0);
    picture.setProperty('position', 'relative');
    picture.setProperty('left', 0);
    picture.setProperty('width', 60);
    picture.setProperty('height', 12);
    graph.appendChild(name, picture);
    graph.appendChild(content, name);
    engine.layout(root, constraints);
    const isPicture = (layer: { overlay?: boolean; floor?: boolean; width?: number }) =>
      layer.overlay !== true && layer.floor !== true && layer.width !== undefined;
    const tiles = (update: SurfaceFrameUpdate | null) => update?.layers.filter(layer => layer.overlay === true) ?? [];
    let shown = false;
    for (let tries = 0; tries < 10 && !shown; tries++) {
      graph.markDirty(root, DirtyFlags.Paint);
      shown = draw()?.layers.some(layer => isPicture(layer) && layer.width! < 100) ?? false;
    }
    expect(shown).toBe(true);
    draw();
    // The first change to it paints its tiles, as any change does: what it painted before is not known.
    set(name, 'transform', { scaleX: 1.2, scaleY: 1.2 });
    expect(tiles(draw()).length).toBeGreaterThan(0);
    for (const scale of [1.4, 1.6, 1.8]) {
      set(name, 'transform', { scaleX: scale, scaleY: scale });
      const step = draw();
      expect(step?.layers.some(isPicture)).toBe(true);
      expect(tiles(step)).toEqual([]);
      expect(renderer.nextRepaint()).toBeDefined();
    }
    // Held still: the frame it asked for paints its tiles, where it began and where it is.
    graph.markDirty(root, DirtyFlags.Paint);
    expect(tiles(draw()).length).toBeGreaterThan(0);
  });

  it('paints the tiles of a box that scales a layer and paints a background of its own on every step', () => {
    const content = frame.parent!;
    const name = graph.createNode('name', UiNodeType.Box);
    name.setProperty('position', 'absolute');
    name.setProperty('left', 150);
    name.setProperty('top', 200);
    name.setProperty('backgroundColor', '#00ff00');
    const picture = frameAt('picture', 0);
    picture.setProperty('position', 'relative');
    picture.setProperty('left', 0);
    picture.setProperty('width', 60);
    picture.setProperty('height', 12);
    graph.appendChild(name, picture);
    graph.appendChild(content, name);
    engine.layout(root, constraints);
    for (let tries = 0; tries < 10; tries++) {
      graph.markDirty(root, DirtyFlags.Paint);
      draw();
    }
    for (const scale of [1.2, 1.4, 1.6]) {
      set(name, 'transform', { scaleX: scale, scaleY: scale });
      expect(draw()?.layers.some(layer => layer.overlay === true)).toBe(true);
    }
  });

  /*
    A layer's pixels hold what its own subtree paints; a box above it that
    fades it is the page's to apply. Its pixels stay as they are, and each
    step of a fade is a number sent: a board's names, faded as a zoom
    leaves them too small to read, were each drawn again on every step.
  */
  it('sends the opacity of the boxes above a layer, without its pixels, and none when they fade to nothing', () => {
    const content = frame.parent!;
    const name = graph.createNode('name', UiNodeType.Box);
    name.setProperty('position', 'absolute');
    name.setProperty('left', 150);
    name.setProperty('top', 200);
    const picture = frameAt('picture', 0);
    picture.setProperty('position', 'relative');
    picture.setProperty('left', 0);
    picture.setProperty('width', 60);
    picture.setProperty('height', 12);
    graph.appendChild(name, picture);
    graph.appendChild(content, name);
    engine.layout(root, constraints);
    let id: number | undefined;
    for (let tries = 0; tries < 10 && id === undefined; tries++) {
      graph.markDirty(root, DirtyFlags.Paint);
      id = draw()?.layers.find(
        layer => layer.overlay !== true && layer.floor !== true && layer.width !== undefined && layer.width < 100
      )?.id;
    }
    expect(id).toBeDefined();
    const sentFor = (update: SurfaceFrameUpdate | null) => update?.layers.filter(layer => layer.id === id) ?? [];
    for (const opacity of [0.75, 0.5, 0.25]) {
      set(name, 'opacity', opacity);
      const sent = sentFor(draw());
      expect(sent).toHaveLength(1);
      expect(sent[0]!.opacity).toBe(opacity);
      expect(sent[0]!.bitmap).toBeUndefined();
    }
    // Faded to nothing, the walk stops at the box and places no layer under it: the page is told.
    set(name, 'opacity', 0);
    expect(sentFor(draw()).map(layer => layer.opacity)).toEqual([0]);
    expect(sentFor(draw())).toEqual([]);
    set(name, 'opacity', 1);
    expect(sentFor(draw()).map(layer => layer.opacity)).toEqual([1]);
  });
  /*
    A layer's pixels are its whole subtree's; a box above it that clips
    it (overflow hidden) is the page's to apply, as its opacity is. A
    picture wiped across another, its box narrowed over it, showed whole
    on the page, past the box that cut it.
  */
  it('sends the box that clips a layer, in its units, and sends it again alone when the box changes', () => {
    const content = frame.parent!;
    const wipe = graph.createNode('wipe', UiNodeType.Box);
    wipe.setProperty('position', 'absolute');
    wipe.setProperty('left', 10);
    wipe.setProperty('top', 20);
    wipe.setProperty('width', 40);
    wipe.setProperty('height', 80);
    wipe.setProperty('overflow', 'hidden');
    graph.detachNode(frame);
    frame.setProperty('left', 0);
    frame.setProperty('top', 0);
    graph.appendChild(wipe, frame);
    graph.appendChild(content, wipe);
    engine.layout(root, constraints);
    let first: SurfaceFrameUpdate['layers'][number] | undefined;
    for (let tries = 0; tries < 10 && first === undefined; tries++) {
      graph.markDirty(root, DirtyFlags.Paint);
      first = draw()?.layers.find(layer => layer.overlay !== true && layer.floor !== true && layer.x !== undefined);
    }
    expect(first).toBeDefined();
    // Cut to the wipe's box, in the units it is placed in.
    expect(first!.clip).toEqual({ x: 10, y: 20, width: 40, height: 80 });
    const sentFor = (update: SurfaceFrameUpdate | null) => update?.layers.filter(layer => layer.id === first!.id) ?? [];
    set(wipe, 'width', 70);
    const sent = sentFor(draw());
    expect(sent.map(layer => layer.clip)).toEqual([{ x: 10, y: 20, width: 70, height: 80 }]);
    expect(sent[0]!.bitmap).toBeUndefined();
    // Nothing changed: nothing sent. Nothing clips it any more: null, once.
    expect(sentFor(draw())).toEqual([]);
    // A border: cut inside it, as CSS clips to the padding box.
    set(wipe, 'borderWidth', 2);
    set(wipe, 'borderColor', '#00f');
    expect(sentFor(draw()).map(layer => layer.clip)).toEqual([{ x: 12, y: 22, width: 66, height: 76 }]);
    set(wipe, 'overflow', 'visible');
    expect(sentFor(draw()).map(layer => layer.clip)).toEqual([null]);
    expect(sentFor(draw())).toEqual([]);
  });

  /*
    The page draws layers one over another in the order they are painted,
    which is not the order they were made in: a frame put in before
    another, under it, was made after it, and drawn over it.
  */
  it('sends the order layers are painted in, which a layer put in under another changes', () => {
    const content = frame.parent!;
    const orders = new Map<number, number>();
    const idOf = new Map<string, number>();
    /** Draws until a layer other than those named is placed, and names it; notes every rank sent. */
    const drawUntilPlaced = (name: string): void => {
      for (let tries = 0; tries < 10 && !idOf.has(name); tries++) {
        graph.markDirty(root, DirtyFlags.Paint);
        const update = draw();
        for (const layer of update?.layers ?? []) {
          if (layer.order !== undefined) {
            orders.set(layer.id, layer.order);
          }
        }
        const known = new Set(idOf.values());
        const sent = update?.layers.find(
          layer => layer.overlay !== true && layer.floor !== true && layer.x !== undefined && !known.has(layer.id)
        );
        if (sent !== undefined) {
          idOf.set(name, sent.id);
        }
      }
    };
    drawUntilPlaced('frame');
    // Made after the frame, but before it among the content's children: painted first, under it.
    graph.insertBefore(content, frameAt('under', 30), frame);
    engine.layout(root, constraints);
    drawUntilPlaced('under');
    expect(idOf.get('under')).toBeGreaterThan(idOf.get('frame')!);
    expect(orders.get(idOf.get('under')!)).toBeLessThan(orders.get(idOf.get('frame')!)!);
  });

  /*
    A box that fades more than one child, overlapping, is drawn as a group,
    into a canvas of its own: its layers are still the page's, placed where
    they lie on the surface, not where they lie in the group's canvas.
  */
  it('places a layer under a box drawn as an opacity group where it lies, and sends the opacity', () => {
    const content = frame.parent!;
    const fade = graph.createNode('fade', UiNodeType.Box);
    fade.setProperty('position', 'absolute');
    fade.setProperty('left', 150);
    fade.setProperty('top', 120);
    fade.setProperty('width', 100);
    fade.setProperty('height', 80);
    graph.detachNode(frame);
    frame.setProperty('left', 0);
    frame.setProperty('top', 0);
    graph.appendChild(fade, frame);
    const chip = graph.createNode('chip', UiNodeType.Box);
    chip.setProperty('position', 'absolute');
    chip.setProperty('left', 60);
    chip.setProperty('top', 40);
    chip.setProperty('width', 60);
    chip.setProperty('height', 60);
    chip.setProperty('backgroundColor', '#000000');
    graph.appendChild(fade, chip);
    graph.appendChild(content, fade);
    engine.layout(root, constraints);
    let plain: SurfaceFrameUpdate['layers'][number] | undefined;
    for (let tries = 0; tries < 10; tries++) {
      graph.markDirty(root, DirtyFlags.Paint);
      plain =
        draw()?.layers.find(layer => layer.overlay !== true && layer.floor !== true && layer.x !== undefined) ?? plain;
    }
    expect(plain).toBeDefined();
    const grouped = vi.spyOn(renderer as unknown as { groupLayer: () => unknown }, 'groupLayer');
    set(fade, 'opacity', 0.5);
    graph.markDirty(frame, DirtyFlags.Paint);
    const sent = draw()?.layers.filter(layer => layer.id === plain!.id) ?? [];
    expect(grouped).toHaveBeenCalled();
    expect(sent.map(layer => layer.opacity)).toContain(0.5);
    // Its pixels drawn again inside the group: placed where it lies, not moved by the group's canvas.
    set(frame, 'backgroundColor', '#00ff00');
    const again = draw()?.layers.filter(layer => layer.id === plain!.id && layer.x !== undefined) ?? [];
    expect(again).toHaveLength(1);
    expect(again[0]!.x).toBeCloseTo(plain!.x!);
    expect(again[0]!.y).toBeCloseTo(plain!.y!);
  });
});

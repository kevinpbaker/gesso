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
import type { SurfaceFrameUpdate, SurfaceLayerUpdate } from '../SurfaceLayers';
import { FakeCanvasHost, RecordingCanvasContext } from '../RenderTestUtils';
import { Canvas2DRenderer } from './Canvas2DRenderer';
import { CanvasSurface } from './CanvasSurface';

/**
 * A frame on a board is a layer the page shows. One with a video playing
 * in it cannot be kept: it is drawn directly on the tiles, kept again a
 * while later, and drawn directly again. Its layer was taken off the page
 * as soon as it was drawn directly, and cut out of the tiles as soon as it
 * was kept again, each before what replaced it was on the page: in the
 * Linux app, where a frame of the worker took 300 ms, the frame showed the
 * empty board every second or so (Mockz, 2026-12-15).
 */
describe('a layer handed between the page and the tiles', () => {
  let graph: UiGraph;
  let engine: LayoutEngine;
  let renderer: Canvas2DRenderer;
  let root: UiNode;
  let content: UiNode;
  let frame: UiNode;
  let frameId: number;
  let now: number;
  /** Each tile's place, by its id, as it was last sent whole. */
  let tilePlaces: Map<number, { x: number; y: number; width: number; height: number }>;
  const constraints = Constraints.tight(400, 300);
  /** Device pixels a layout pixel: the view is 3200 × 2400 device pixels, 130 tiles or so. */
  const dpr = 8;

  afterEach(() => {
    vi.restoreAllMocks();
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
    now = 1000;
    vi.spyOn(performance, 'now').mockImplementation(() => now);
    graph = new UiGraph();
    engine = new LayoutEngine(new CharacterCountTextMeasurer());
    graph.setNodeRemovedListener((node, parent) => engine.detachNode(node, parent));
    const surface = new CanvasSurface(new FakeCanvasHost(new RecordingCanvasContext({ transform: true })));
    surface.setLogicalSize(400, 300, dpr);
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
    tilePlaces = new Map();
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
    content.setProperty('transform', { x: 0, y: 0, scaleX: 1, scaleY: 1 });
    frame = graph.createNode('frame', UiNodeType.Box);
    frame.setProperty('position', 'absolute');
    frame.setProperty('left', 10);
    frame.setProperty('top', 20);
    frame.setProperty('width', 100);
    frame.setProperty('height', 80);
    frame.setProperty('backgroundColor', '#ff0000');
    frame.setProperty('rasterize', true);
    graph.appendChild(content, frame);
    graph.appendChild(board, content);
    graph.appendChild(root, board);
    engine.layout(root, constraints);
  });

  function draw(): SurfaceFrameUpdate | null {
    // As the runtime does when the renderer asks for a frame (`nextRepaint`).
    graph.markDirty(root, DirtyFlags.Paint);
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
      now,
      changes: { frame: collected, geometryVersion: engine.geometryVersion, moved: engine.takeMoves() }
    });
    now += 16;
    const update = renderer.takeSurfaceUpdate(engine);
    for (const layer of update?.layers ?? []) {
      if (layer.overlay === true && layer.x !== undefined) {
        tilePlaces.set(layer.id, { x: layer.x, y: layer.y!, width: layer.width!, height: layer.height! });
      }
    }
    return update;
  }

  const isTile = (layer: SurfaceLayerUpdate) => layer.overlay === true;
  const isFrame = (layer: SurfaceLayerUpdate) => layer.overlay !== true && layer.floor !== true;
  /** Whether a tile lies over the frame's box (10, 20, 100 × 80). */
  const overFrame = (tile: SurfaceLayerUpdate) => {
    const at = tilePlaces.get(tile.id);
    return at !== undefined && at.x < 110 && at.x + at.width > 10 && at.y < 100 && at.y + at.height > 20;
  };

  /** A video playing in the frame: what it draws follows the clock, so the frame cannot be kept. */
  function playVideo(): UiNode {
    const video = graph.createNode('video', UiNodeType.Box);
    video.setProperty('width', 50);
    video.setProperty('height', 30);
    video.setProperty('video', { frame: { width: 16, height: 9, close() {} }, version: 1, width: 16, height: 9 });
    graph.appendChild(frame, video);
    graph.markDirty(frame, propertyEffects('backgroundColor'));
    // Laid out as the runtime lays out a node put in.
    engine.layout(root, constraints);
    return video;
  }

  /** Draws until the frame's layer is on the page with its pixels; its id. */
  function shown(): number {
    for (let tries = 0; tries < 20; tries++) {
      const sent = draw()?.layers.find(layer => isFrame(layer) && layer.x !== undefined && layer.bitmap !== undefined);
      if (sent !== undefined) {
        return sent.id;
      }
    }
    throw new Error('The layer was never sent.');
  }

  it('takes a layer drawn directly off the page only once every tile over it in view is painted with it', () => {
    // The frame at what will be the view's bottom right corner.
    frame.setProperty('left', 150);
    frame.setProperty('top', 110);
    engine.layout(root, constraints);
    const id = shown();
    // The camera zooms in and rests: the finer level's tiles, 16 units on a side, come in a few a frame, the middle
    // of the view first, while the old level's still show.
    content.setProperty('transform', { x: 0, y: 0, scaleX: 2, scaleY: 2 });
    engine.layout(root, constraints);
    const painted = new Set<string>();
    const note = (update: SurfaceFrameUpdate | null) => {
      for (const tile of update?.layers.filter(isTile) ?? []) {
        const at = tilePlaces.get(tile.id);
        if (at !== undefined && at.width === 16 && (tile.bitmap !== undefined || tile.empty === true)) {
          painted.add(`${at.x},${at.y}`);
        }
      }
    };
    for (let tries = 0; tries < 80 && painted.size === 0; tries++) {
      note(draw());
      now += 50;
    }
    // The finer level's tiles over the frame (150, 110, 100 × 80) in the view, (0, 0) to (200, 150).
    const over = [144, 160, 176, 192].flatMap(x => [96, 112, 128, 144].map(y => `${x},${y}`));
    expect(over.filter(tile => painted.has(tile))).toEqual([]);
    // A video starts in the frame before they are in, and the camera moves again: a few a frame.
    renderer.surfaceMoving('board', true);
    playVideo();
    for (let tries = 0; tries < 40; tries++) {
      const update = draw();
      note(update);
      if (update?.layers.some(layer => layer.id === id && layer.hidden === true) === true) {
        // Each was painted, with the frame, by the update that hides it, or before.
        expect(over.filter(tile => !painted.has(tile))).toEqual([]);
        return;
      }
    }
    throw new Error('The layer was never taken off the page.');
  });

  it('goes on drawing a layer kept again on the tiles until the page has its pixels, then cuts it out of them', () => {
    const id = shown();
    const video = playVideo();
    // Drawn directly, and taken off the page once its tiles are in.
    let hidden = false;
    for (let tries = 0; tries < 20 && !hidden; tries++) {
      hidden = draw()?.layers.some(layer => layer.id === id && layer.hidden === true) === true;
    }
    expect(hidden).toBe(true);
    // The video is taken away: once its while of drawing directly is over, the frame is kept again.
    video.setProperty('video', undefined);
    now += 1100;
    let again: SurfaceFrameUpdate | null = null;
    for (let tries = 0; tries < 80 && again === null; tries++) {
      const update = draw();
      if (update?.layers.some(layer => layer.id === id && layer.bitmap !== undefined) === true) {
        again = update;
      }
    }
    expect(again).not.toBeNull();
    // Not cut out of the tiles on the update that sends its pixels: a tile over it cut is clear (`empty`).
    expect(again!.layers.filter(layer => isTile(layer) && layer.empty === true && overFrame(layer))).toEqual([]);
    // A moment later, the page has them: the tiles over it are painted again, without it.
    now += 300;
    let cut = false;
    for (let tries = 0; tries < 5 && !cut; tries++) {
      cut = draw()?.layers.some(layer => isTile(layer) && layer.empty === true && overFrame(layer)) === true;
    }
    expect(cut).toBe(true);
  });
});

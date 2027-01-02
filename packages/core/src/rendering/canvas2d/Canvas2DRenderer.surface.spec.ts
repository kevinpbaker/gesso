import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { DirtyFlags } from '../../graph/DirtyFlags';
import { UiGraph } from '../../graph/UiGraph';
import { UiNodeType } from '../../graph/UiNodeType';
import type { UiNode } from '../../graph/UiNode';
import { LayoutEngine } from '../../layout/LayoutEngine';
import { Constraints } from '../../layout/LayoutTypes';
import { CharacterCountTextMeasurer } from '../../layout/TextMeasurer';
import { UiFrame } from '../../scheduler/UiFrame';
import { PICTURE_SETTLE_MS, paintPictures } from '../PaintPicture';
import type { PaintSurface } from '../PaintSurface';
import { FakeCanvasHost, FakePaintCanvases, RecordingCanvasContext, type RecordedCall } from '../RenderTestUtils';
import { Canvas2DRenderer } from './Canvas2DRenderer';
import { CanvasSurface } from './CanvasSurface';
import { DisplayListRecorder, replayDisplayList, type DisplayOp } from './DisplayList';
import { REST_MS, settledStep } from './KeptScale';

/**
 * A surface's content is the page's to show: the canvas walks it for its
 * layers under a clip that lets nothing through, and paints the rest in
 * tiles. A `surfaceLive` subtree of it is painted in tiles of its own,
 * from that subtree alone, which the page draws over the content's.
 */
describe('surfaceLive', () => {
  let graph: UiGraph;
  let engine: LayoutEngine;
  let context: RecordingCanvasContext;
  let renderer: Canvas2DRenderer;
  let surface: CanvasSurface;
  let root: UiNode;
  let frameId: number;
  let host: FakeCanvasHost;
  /** Every OffscreenCanvas made, in order: tiles, and what a backdrop blur copies into. */
  let canvases: { width: number; height: number; tile: boolean; getContext(): RecordingCanvasContext }[];
  /** Each copy of one canvas into another that sent the page a tile: what it was copied from, and where to. */
  let copies: { from: { width: number; height: number }; x: number; y: number }[];
  const constraints = Constraints.tight(400, 300);

  function box(id: string, color: string | null): UiNode {
    const node = graph.createNode(id, UiNodeType.Box);
    node.setProperty('position', 'absolute');
    node.setProperty('left', 10);
    node.setProperty('top', 10);
    node.setProperty('width', 100);
    node.setProperty('height', 40);
    if (color !== null) {
      node.setProperty('backgroundColor', color);
    }
    return node;
  }

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  beforeEach(() => {
    // Tiles are painted on OffscreenCanvases, each bitmap remembering what painted it.
    canvases = [];
    copies = [];
    vi.stubGlobal(
      'OffscreenCanvas',
      class {
        private readonly context = new RecordingCanvasContext({ transform: true });
        /** Whether a tile was painted on it: it sent the page a bitmap. */
        tile = false;
        constructor(
          public width: number,
          public height: number
        ) {
          // A context knows its canvas and has filters, as a browser's does.
          Object.assign(this.context, { canvas: this, filter: 'none' });
          canvases.push(this);
        }
        getContext(): RecordingCanvasContext {
          return this.context;
        }
        transferToImageBitmap(): object {
          this.tile = true;
          const bitmap = {};
          painted.set(bitmap, this.copied());
          return bitmap;
        }
        /**
         * What this canvas was painted with. A canvas copied into it, as a tile
         * drawn past its edges is copied out from between them, brings the calls
         * that painted it, as a browser brings its pixels: that canvas had a tile
         * painted on it.
         */
        copied(): RecordedCall[] {
          return this.context.calls.splice(0).flatMap(call => {
            const from = call.args[0];
            if (call.name !== 'drawImage' || !canvases.includes(from as never)) {
              return [call];
            }
            const source = from as {
              width: number;
              height: number;
              tile: boolean;
              getContext(): RecordingCanvasContext;
            };
            source.tile = true;
            copies.push({ from: source, x: call.args[1] as number, y: call.args[2] as number });
            return source.getContext().calls.splice(0);
          });
        }
      }
    );
    graph = new UiGraph();
    engine = new LayoutEngine(new CharacterCountTextMeasurer());
    // As the runtime wires it: a node taken out is a move from where it was.
    graph.setNodeRemovedListener((node, parent) => engine.detachNode(node, parent));
    context = new RecordingCanvasContext({ transform: true });
    host = new FakeCanvasHost(context);
    surface = new CanvasSurface(host);
    surface.setLogicalSize(400, 300, 1);
    // The live tiles' own specs; the display lists that replace them have theirs below.
    renderer = new Canvas2DRenderer({ surface, textCache: false, scrollLayers: false, liveDisplayLists: false });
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
    content.setProperty('transform', { x: 20, y: 30, scaleX: 2, scaleY: 2 });
    const live = box('live', null);
    live.setProperty('surfaceLive', true);
    graph.appendChild(live, box('outline', '#0000ff'));
    graph.appendChild(content, box('frame', '#ff0000'));
    graph.appendChild(content, live);
    graph.appendChild(board, content);
    graph.appendChild(root, board);
    engine.layout(root, constraints);
  });

  function frame(now = Number.MAX_SAFE_INTEGER): void {
    const dirty = new Map<UiNode, DirtyFlags>();
    for (const node of graph.getDirtyNodes().take()) {
      dirty.set(node, node.dirtyFlags);
      node.dirtyFlags = DirtyFlags.None;
    }
    const collected = new UiFrame(frameId++, 0, dirty);
    engine.layoutForFrame(collected, constraints, root);
    context.calls.length = 0;
    // With the frame's changes, as the runtime draws: without them every tile is painted again.
    renderer.render(root, {
      layout: engine,
      text: new CharacterCountTextMeasurer(),
      now,
      changes: { frame: collected, geometryVersion: engine.geometryVersion, moved: engine.takeMoves() }
    });
  }

  /** Where each fill of a colour was set, in call order. */
  function fills(color: string): number[] {
    return context.calls.flatMap((call, index) =>
      call.name === 'set:fillStyle' && String(call.args[0]).toLowerCase() === color ? [index] : []
    );
  }

  /** What each bitmap the tiles sent was painted with. */
  const painted = new WeakMap<object, RecordedCall[]>();

  /** The tiles one frame sent the page, each with the calls that painted it. */
  function sent(): { live: boolean; calls: RecordedCall[]; region: boolean; id: number }[] {
    const update = renderer.takeSurfaceUpdate(engine);
    return (update?.layers ?? [])
      .filter(layer => layer.overlay === true && layer.bitmap !== undefined)
      .map(layer => ({
        live: layer.live === true,
        calls: painted.get(layer.bitmap!) ?? [],
        region: layer.region !== undefined,
        id: layer.id
      }));
  }

  /** Whether a frame sent the content tile at a corner, in the content's units, with something painted on it. */
  function paintedAt(x: number, y: number): boolean {
    const layers = renderer.takeSurfaceUpdate(engine)?.layers ?? [];
    return layers.some(layer => layer.live !== true && layer.x === x && layer.y === y && layer.bitmap !== undefined);
  }

  function filled(calls: RecordedCall[], color: string): boolean {
    return calls.some(call => call.name === 'set:fillStyle' && String(call.args[0]).toLowerCase() === color);
  }

  /** A renderer that sends the live subtrees as display lists, as it does unless told not to. */
  function withLists(): void {
    renderer = new Canvas2DRenderer({ surface, textCache: false, scrollLayers: false });
  }

  /** The lists one frame sent the page, and whether it sent any live tile. */
  function listsSent(): { lists: { surface: string; ops: readonly DisplayOp[] }[]; liveTiles: boolean } {
    const update = renderer.takeSurfaceUpdate(engine);
    return {
      lists: update?.lists ?? [],
      liveTiles: (update?.layers ?? []).some(layer => layer.live === true && layer.bitmap !== undefined)
    };
  }

  /** A list drawn as the page draws it, under a transform of its own, in the calls a context records. */
  function replayed(ops: readonly DisplayOp[]): RecordedCall[] {
    const page = new RecordingCanvasContext();
    const raw = page as unknown as Record<string, unknown>;
    raw.transform = (...args: number[]) => page.calls.push({ name: 'transform', args });
    replayDisplayList(page as unknown as CanvasRenderingContext2D, ops, [1, 0, 0, 1, 0, 0]);
    return page.calls;
  }

  it("sends a tile that an outline's top edge alone reaches, on its last pixels", () => {
    // Two pixels a unit: a tile is 128 units, and the outline's top edge is on the last unit of the tile at 128,0.
    const outline = box('edge', null);
    for (const [name, value] of Object.entries({ left: 140, top: 127, borderWidth: 1 })) {
      outline.setProperty(name, value);
    }
    outline.setProperty('borderColor', '#00ff00');
    const content = graph.getNode('content')!;
    graph.appendChild(content, outline);
    graph.markDirty(content, DirtyFlags.Children);
    frame();
    expect(paintedAt(128, 0)).toBe(true);
  });

  it("sends a tile that a ring's edge crosses in its last pixels", () => {
    const ring = box('ring', null);
    for (const [name, value] of Object.entries({ left: 100, top: -20, width: 180, height: 148, borderWidth: 1 })) {
      ring.setProperty(name, value);
    }
    ring.setProperty('borderColor', '#00ff00');
    const content = graph.getNode('content')!;
    graph.appendChild(content, ring);
    graph.markDirty(content, DirtyFlags.Children);
    frame();
    expect(paintedAt(128, 0)).toBe(true);
  });

  it('clears a live label that hung below the frame that clips its subtree, once it moves', () => {
    const clip = graph.createNode('clip', UiNodeType.Box);
    for (const [name, value] of Object.entries({ position: 'absolute', left: 0, top: 0, width: 100, height: 40 })) {
      clip.setProperty(name, value);
    }
    clip.setProperty('overflow', 'hidden');
    const marks = graph.createNode('marks', UiNodeType.Box);
    marks.setProperty('width', 100);
    marks.setProperty('height', 40);
    marks.setProperty('surfaceLive', true);
    const label = graph.createNode('label', UiNodeType.Box);
    for (const [name, value] of Object.entries({ position: 'absolute', left: 4, top: 70, width: 20, height: 10 })) {
      label.setProperty(name, value);
    }
    label.setProperty('backgroundColor', '#00ff00');
    graph.appendChild(marks, label);
    graph.appendChild(clip, marks);
    const content = graph.getNode('content')!;
    graph.appendChild(content, clip);
    graph.markDirty(content, DirtyFlags.Children);
    frame();
    // Drawn whole: a live subtree is not cut by what clips it.
    expect(sent().some(tile => tile.live && filled(tile.calls, '#0f0'))).toBe(true);
    frame();
    sent();
    graph.updateProperty('label', 'left', 60, DirtyFlags.Layout);
    frame();
    const update = renderer.takeSurfaceUpdate(engine);
    const parts = (update?.layers ?? []).filter(layer => layer.live === true && layer.region !== undefined);
    // Where it was, at two pixels a unit, is in a part painted again without it.
    const cleared = parts.some(({ region, bitmap }) => {
      const clear = painted.get(bitmap!)!.find(call => call.name === 'clearRect')!;
      const [, , width, height] = clear.args as number[];
      return region!.x <= 8 && region!.y <= 140 && region!.x + width! >= 48 && region!.y + height! >= 160;
    });
    expect(cleared).toBe(true);
  });

  it("sends a live subtree as a display list in the content tiles' units, and paints no live tiles", () => {
    withLists();
    frame();
    expect(fills('#00f')).toEqual([]);
    const { lists, liveTiles } = listsSent();
    expect(liveTiles).toBe(false);
    expect(lists.map(list => list.surface)).toEqual(['board']);
    const calls = replayed(lists[0]!.ops);
    expect(filled(calls, '#00f')).toBe(true);
    expect(filled(calls, '#f00')).toBe(false);
    // Laid out at 10,10 inside the live box at 10,10, unscaled: the page's camera scales it.
    expect(calls.find(call => call.name === 'fillRect')).toEqual({ name: 'fillRect', args: [20, 20, 100, 40] });
  });

  it("casts a scaled box's shadow under the box, as the page draws the list at its own scale", () => {
    surface.setLogicalSize(400, 300, 2);
    withLists();
    const outline = graph.getNode('outline')!;
    outline.setProperty('boxShadows', [{ offsetX: 0, offsetY: 4, blurRadius: 8, spreadRadius: 0, color: '#000000' }]);
    outline.setProperty('transform', { x: 0, y: 0, scaleX: 2.5, scaleY: 2.5 });
    frame();
    const ops = listsSent().lists[0]!.ops;
    const set = (name: string) => ops.find(op => op[0] === '=' && op[1] === name)![2] as number;
    // Thrown by the box's 100 and twice what the shadow reaches (21), which the list's transform draws at 2.5.
    expect(set('shadowOffsetX')).toBeCloseTo(-142 * 2.5 * 2);
    expect(set('shadowBlur')).toBeCloseTo(8 * 2.5 * 2);
  });

  it('sends the list again only on a frame that changes a live subtree', () => {
    withLists();
    frame();
    listsSent();
    // The first frame starts keeping the content's moves; the next cannot yet say what changed.
    frame();
    listsSent();
    frame();
    expect(listsSent().lists).toEqual([]);
    graph.updateProperty('frame', 'backgroundColor', '#ffff00', DirtyFlags.Paint);
    frame();
    expect(listsSent().lists).toEqual([]);
    graph.updateProperty('outline', 'backgroundColor', '#00ff00', DirtyFlags.Paint);
    frame();
    const { lists } = listsSent();
    expect(lists).toHaveLength(1);
    expect(filled(replayed(lists[0]!.ops), '#0f0')).toBe(true);
  });

  it('sends the list again as what holds a live subtree moves, with nothing in the subtree laid out again', () => {
    // A page of a board's frames, each with its marks over it: one above grows, and those under it move down whole.
    withLists();
    const content = graph.getNode('content')!;
    const sized = (id: string, height: number): UiNode => {
      const node = graph.createNode(id, UiNodeType.Box);
      node.setProperty('width', 60);
      node.setProperty('height', height);
      return node;
    };
    const page = graph.createNode('page', UiNodeType.Column);
    const above = sized('above', 30);
    const group = sized('group', 60);
    const holder = sized('holder', 60);
    holder.setProperty('position', 'relative');
    const marks = sized('marks', 40);
    marks.setProperty('surfaceLive', true);
    marks.setProperty('backgroundColor', '#00ff00');
    graph.appendChild(holder, marks);
    graph.appendChild(group, holder);
    graph.appendChild(page, above);
    graph.appendChild(page, group);
    graph.appendChild(content, page);
    graph.markDirty(content, DirtyFlags.Children);
    const drawnAt = (ops: readonly DisplayOp[]): number[] =>
      replayed(ops).flatMap(call => (call.name === 'fillRect' && call.args[2] === 60 ? [call.args[1] as number] : []));
    for (let settling = 0; settling < 3; settling++) {
      frame();
      const { lists } = listsSent();
      if (lists.length > 0) {
        expect(drawnAt(lists[0]!.ops)).toEqual([30]);
      }
    }
    graph.updateProperty('above', 'height', 90, DirtyFlags.Layout);
    frame();
    const { lists } = listsSent();
    expect(lists).toHaveLength(1);
    expect(drawnAt(lists[0]!.ops)).toEqual([90]);
  });

  it('sends an empty list once the live subtrees paint nothing, and nothing while they still do not', () => {
    withLists();
    frame();
    listsSent();
    graph.updateProperty('outline', 'backgroundColor', undefined, DirtyFlags.Paint);
    frame();
    expect(listsSent().lists).toEqual([{ surface: 'board', ops: [] }]);
    graph.updateProperty('outline', 'width', 120, DirtyFlags.Layout);
    frame();
    expect(listsSent().lists).toEqual([]);
  });

  it('paints a subtree a list cannot carry in live tiles, and clears the list it sent', () => {
    withLists();
    frame();
    expect(listsSent().lists[0]!.ops.length).toBeGreaterThan(0);
    const fillRect = vi
      .spyOn(DisplayListRecorder.prototype, 'fillRect')
      .mockImplementation(function (this: DisplayListRecorder) {
        this.drawImage();
      });
    graph.updateProperty('outline', 'backgroundColor', '#00ff00', DirtyFlags.Paint);
    frame();
    const fallback = listsSent();
    expect(fallback.lists).toEqual([{ surface: 'board', ops: [] }]);
    expect(fallback.liveTiles).toBe(true);
    // Carried again: the list comes back, and the live tiles go.
    fillRect.mockRestore();
    graph.updateProperty('outline', 'backgroundColor', '#0000ff', DirtyFlags.Paint);
    frame();
    const update = renderer.takeSurfaceUpdate(engine);
    expect(update?.lists?.[0]!.ops.length).toBeGreaterThan(0);
    expect(update?.drops.length).toBeGreaterThan(0);
  });

  it('finds a live subtree put in under the content, and draws it once, in tree order', () => {
    withLists();
    frame();
    frame();
    listsSent();
    const added = box('added', null);
    added.setProperty('surfaceLive', true);
    graph.appendChild(added, box('addedOutline', '#00ff00'));
    const content = graph.getNode('content')!;
    graph.insertBefore(content, added, content.firstChild);
    // As the builder marks a parent it put a child in.
    graph.markDirty(content, DirtyFlags.Children);
    frame();
    const calls = replayed(listsSent().lists[0]!.ops);
    expect(fills('#0f0')).toEqual([]);
    const green = calls.findIndex(call => call.name === 'set:fillStyle' && call.args[0] === '#0f0');
    const blue = calls.findIndex(call => call.name === 'set:fillStyle' && call.args[0] === '#00f');
    expect(green).toBeGreaterThanOrEqual(0);
    expect(green).toBeLessThan(blue);
    // Found both as a move and as a child of a parent marked for it, and drawn once.
    expect(calls.filter(call => call.name === 'set:fillStyle' && call.args[0] === '#0f0')).toHaveLength(1);
  });

  it('lets go of a live subtree taken out of the content', () => {
    withLists();
    frame();
    frame();
    listsSent();
    graph.removeNode(graph.getNode('live')!);
    frame();
    expect(listsSent().lists).toEqual([{ surface: 'board', ops: [] }]);
  });

  it('keeps nothing of a live subtree for a surface it is not in, nor once it is taken out', () => {
    withLists();
    const other = graph.createNode('other', UiNodeType.Box);
    other.setProperty('width', 100);
    other.setProperty('height', 50);
    other.setProperty('surface', 'other');
    const content = box('otherContent', '#ffffff');
    content.setProperty('surfaceContent', true);
    graph.appendChild(other, content);
    graph.appendChild(root, other);
    graph.markDirty(root, DirtyFlags.Children);
    frame();
    frame();
    graph.updateProperty('outline', 'backgroundColor', '#00ff00', DirtyFlags.Paint);
    frame();
    const live = graph.getNode('live')!;
    const lists = (renderer as unknown as { surfaceLiveLists: Map<string, { byRoot: Map<UiNode, unknown> }> })
      .surfaceLiveLists;
    expect([...lists].map(([id, list]) => [id, [...list.byRoot.keys()]])).toEqual([
      ['board', [live]],
      ['other', []]
    ]);
    // Changed on the frame it is taken out on as well: the frame still names it.
    graph.updateProperty('outline', 'backgroundColor', '#0000ff', DirtyFlags.Paint);
    graph.removeNode(live);
    frame();
    expect([...lists.values()].flatMap(list => [...list.byRoot.keys()])).toEqual([]);
  });

  /** The fills of one colour among calls. */
  const filledWith = (calls: readonly RecordedCall[], color: string): number =>
    calls.filter(call => call.name === 'set:fillStyle' && String(call.args[0]).toLowerCase() === color).length;

  it('finds a node made live where it stands: off the tiles, and in the list', () => {
    // The paragraph that takes the keyboard in a manuscript is made live, not put in: no node comes or goes. It
    // was found by neither walk, so the tiles left it out and no list held it: a blank where the caret was.
    withLists();
    frame();
    frame();
    renderer.takeSurfaceUpdate(engine);
    graph.updateProperty('frame', 'surfaceLive', true, DirtyFlags.Paint);
    frame();
    const update = renderer.takeSurfaceUpdate(engine)!;
    expect(update.lists).toHaveLength(1);
    const calls = replayed(update.lists![0]!.ops);
    expect(filledWith(calls, '#f00')).toBe(1);
    // In tree order: the frame is before the live outline.
    expect(calls.findIndex(call => call.args[0] === '#f00')).toBeLessThan(
      calls.findIndex(call => call.args[0] === '#00f')
    );
    // The tile it was painted on is painted again without it.
    const tiles = update.layers.filter(layer => layer.overlay === true && layer.live !== true);
    expect(tiles.length).toBeGreaterThan(0);
    expect(tiles.every(tile => filledWith(painted.get(tile.bitmap ?? {}) ?? [], '#f00') === 0)).toBe(true);
  });

  it('puts a node that is live no longer back on the tiles, and takes it out of the list', () => {
    withLists();
    frame();
    frame();
    renderer.takeSurfaceUpdate(engine);
    graph.updateProperty('live', 'surfaceLive', false, DirtyFlags.Paint);
    frame();
    const update = renderer.takeSurfaceUpdate(engine)!;
    expect(update.lists).toEqual([{ surface: 'board', ops: [] }]);
    const tiles = update.layers.filter(layer => layer.overlay === true && layer.live !== true);
    expect(tiles.some(tile => filledWith(painted.get(tile.bitmap ?? {}) ?? [], '#00f') > 0)).toBe(true);
  });

  it('finds the live subtrees inside one that is live no longer, and lets go of those inside one made live', () => {
    withLists();
    const inner = box('inner', '#00ff00');
    inner.setProperty('surfaceLive', true);
    graph.appendChild(graph.getNode('live')!, inner);
    graph.markDirty(graph.getNode('live')!, DirtyFlags.Children);
    frame();
    frame();
    renderer.takeSurfaceUpdate(engine);
    // The outer one unmarked: the one inside it is outermost now, and all the list holds.
    graph.updateProperty('live', 'surfaceLive', false, DirtyFlags.Paint);
    frame();
    let calls = replayed(renderer.takeSurfaceUpdate(engine)!.lists![0]!.ops);
    expect(filledWith(calls, '#0f0')).toBe(1);
    expect(filledWith(calls, '#00f')).toBe(0);
    // Marked again: the inner one is drawn with it, once.
    graph.updateProperty('live', 'surfaceLive', true, DirtyFlags.Paint);
    frame();
    calls = replayed(renderer.takeSurfaceUpdate(engine)!.lists![0]!.ops);
    expect(filledWith(calls, '#0f0')).toBe(1);
    expect(filledWith(calls, '#00f')).toBe(1);
  });

  it('moves a node made live where it stands from the content’s tiles to the live ones', () => {
    frame();
    frame();
    sent();
    graph.updateProperty('frame', 'surfaceLive', true, DirtyFlags.Paint);
    frame();
    const tiles = sent();
    expect(tiles.some(tile => tile.live && filledWith(tile.calls, '#f00') > 0)).toBe(true);
    expect(tiles.some(tile => !tile.live && filledWith(tile.calls, '#f00') > 0)).toBe(false);
    // And back.
    graph.updateProperty('frame', 'surfaceLive', false, DirtyFlags.Paint);
    frame();
    const back = sent();
    expect(back.some(tile => !tile.live && filledWith(tile.calls, '#f00') > 0)).toBe(true);
    expect(back.some(tile => tile.live && filledWith(tile.calls, '#f00') > 0)).toBe(false);
  });

  it('records the lists again for the page after it lost what it held', () => {
    withLists();
    frame();
    listsSent();
    renderer.surfaceReset();
    frame();
    expect(listsSent().lists).toHaveLength(1);
  });

  it('leaves a live subtree off the canvas and off the content tiles', () => {
    frame();
    expect(fills('#00f')).toEqual([]);
    const tiles = sent();
    const content = tiles.filter(tile => !tile.live);
    expect(content.some(tile => filled(tile.calls, '#f00'))).toBe(true);
    expect(content.some(tile => filled(tile.calls, '#00f'))).toBe(false);
  });

  it('clears a live subtree from where it was as the frame it is in moves', () => {
    // A frame beside a column that goes, as a screen on a board beside its notes: the frame moves left, all in it with it.
    const content = graph.getNode('content')!;
    const row = graph.createNode('row', UiNodeType.Row);
    const column = graph.createNode('column', UiNodeType.Box);
    column.setProperty('width', 60);
    column.setProperty('height', 60);
    const moving = graph.createNode('moving', UiNodeType.Box);
    moving.setProperty('width', 60);
    moving.setProperty('height', 60);
    moving.setProperty('overflow', 'hidden');
    const cover = graph.createNode('cover', UiNodeType.Box);
    cover.setProperty('position', 'absolute');
    cover.setProperty('left', 0);
    cover.setProperty('top', 0);
    cover.setProperty('width', { unit: 'percent', value: 100 });
    cover.setProperty('height', { unit: 'percent', value: 100 });
    cover.setProperty('surfaceLive', true);
    const picked = box('picked', '#00ff00');
    picked.setProperty('width', 40);
    graph.appendChild(cover, picked);
    graph.appendChild(moving, cover);
    graph.appendChild(row, column);
    graph.appendChild(row, moving);
    graph.appendChild(content, row);
    graph.markDirty(content, DirtyFlags.Children);
    frame();
    sent();
    frame();
    sent();
    graph.removeNode(column);
    graph.markDirty(row, DirtyFlags.Children);
    frame();
    // The parts of the live tiles painted again, in content units: two tile pixels each at this camera.
    const parts = (renderer.takeSurfaceUpdate(engine)?.layers ?? [])
      .filter(layer => layer.live === true && layer.bitmap !== undefined)
      .map(layer => {
        const width = painted.get(layer.bitmap!)!.find(call => call.name === 'clearRect')!.args[2] as number;
        const left = (layer.region?.x ?? 0) / 2;
        return { left, right: left + width / 2 };
      });
    // It was at 70 to 110, and is at 10 to 50.
    expect(parts.some(part => part.left <= 70 && part.right >= 110)).toBe(true);
    expect(parts.some(part => part.left <= 10 && part.right >= 50)).toBe(true);
  });

  it('paints it alone in live tiles, under the content units', () => {
    frame();
    const live = sent().filter(tile => tile.live);
    expect(live.length).toBeGreaterThan(0);
    expect(live.some(tile => filled(tile.calls, '#f00'))).toBe(false);
    const tile = live.find(each => filled(each.calls, '#00f'))!;
    const fill = tile.calls.findIndex(call => call.name === 'fillRect');
    // The content's camera scales by 2, so the tiles are painted at 2 device pixels a unit, from its corner,
    // 4 pixels in from the edges of the canvas the tile is copied out from between.
    const transform = tile.calls
      .slice(0, fill)
      .reverse()
      .find(call => call.name === 'setTransform');
    expect(transform?.args).toEqual([2, 0, 0, 2, 4, 4]);
    expect(tile.calls[fill]).toEqual({ name: 'fillRect', args: [20, 20, 100, 40] });
  });

  it('paints a tile 4 pixels past each of its edges, and sends only its middle', () => {
    // A curve cut by a canvas's edge is smoothed otherwise than one away from it: drawn past
    // the tile's edges, a corner the edge cuts is smoothed as the same corner drawn whole.
    frame();
    expect(sent().length).toBeGreaterThan(0);
    expect(copies.length).toBeGreaterThan(0);
    for (const copy of copies) {
      expect([copy.x, copy.y]).toEqual([-4, -4]);
      expect([copy.from.width, copy.from.height]).toEqual([264, 264]);
    }
  });

  it('blurs what the tile holds behind a frosted box, not what the canvas shows', () => {
    // A scrim over the frame, inside the content: what lies behind it is
    // the frame, painted into the same tile before it. The canvas under
    // the board holds the app around it (its panels), which the content
    // never shows through.
    const scrim = box('scrim', 'rgba(0, 0, 0, 0.6)');
    scrim.setProperty('backdropBlur', 2);
    const content = graph.getNode('content')!;
    graph.appendChild(content, scrim);
    // As the builder marks a parent it put a child in.
    graph.markDirty(content, DirtyFlags.Children);
    frame();
    const tiles = sent().filter(tile => !tile.live);
    expect(tiles.some(tile => filled(tile.calls, 'rgba(0, 0, 0, 0.6)'))).toBe(true);
    // The blur drawn into the tile is read back from it, not from the canvas.
    const tile = canvases.find(canvas => canvas.tile)!;
    const scratches = canvases.filter(canvas => !canvas.tile).map(canvas => canvas.getContext());
    const reads = scratches
      .flatMap(each => each.calls.filter(call => call.name === 'drawImage'))
      .map(call => call.args[0]);
    expect(reads.length).toBeGreaterThan(0);
    expect(reads.filter(from => from === host)).toEqual([]);
    expect(reads).toContain(tile);
  });

  it('paints only the live tiles again when the live subtree changes', () => {
    frame();
    sent();
    graph.updateProperty('outline', 'backgroundColor', '#00ff00', DirtyFlags.Paint);
    frame();
    const tiles = sent();
    expect(tiles.length).toBeGreaterThan(0);
    expect(tiles.every(tile => tile.live)).toBe(true);
    expect(tiles.some(tile => filled(tile.calls, '#0f0'))).toBe(true);
  });

  it('paints the whole of a box again as it lets go of its fill and keeps its border', () => {
    // The tint of a status behind a section of a board: past the view on every side, so its edges are on no tile here.
    const wash = box('wash', '#00ff00');
    for (const [name, value] of Object.entries({ left: -100, top: -100, width: 600, height: 600, zIndex: -1 })) {
      wash.setProperty(name, value);
    }
    wash.setProperty('borderWidth', 2);
    wash.setProperty('borderColor', '#445566');
    const content = graph.getNode('content')!;
    graph.appendChild(content, wash);
    graph.markDirty(content, DirtyFlags.Children);
    frame();
    expect(sent().some(tile => !tile.live && filled(tile.calls, '#0f0'))).toBe(true);
    // The first layout after it is painted from nothing.
    graph.updateProperty('wash', 'left', -99, DirtyFlags.Layout);
    frame();
    sent();
    for (const id of ['once', 'twice']) {
      graph.updateProperty('wash', 'backgroundColor', undefined, DirtyFlags.Paint);
      graph.updateProperty('wash', 'left', id === 'once' ? -101 : -102, DirtyFlags.Layout);
      frame();
      expect(paintedAt(0, 0), id).toBe(true);
      // A border alone from here: moved, only its edges are painted again.
      graph.updateProperty('wash', 'left', -103, DirtyFlags.Layout);
      frame();
      expect(paintedAt(0, 0), id).toBe(false);
      graph.updateProperty('wash', 'backgroundColor', '#00ff00', DirtyFlags.Paint);
      frame();
      expect(sent().some(tile => !tile.live && filled(tile.calls, '#0f0'))).toBe(true);
    }
  });

  it('makes no live tiles where the live subtrees paint nothing, and lets them go once they stop', () => {
    graph.updateProperty('outline', 'backgroundColor', undefined, DirtyFlags.Paint);
    frame();
    expect(sent().filter(tile => tile.live)).toEqual([]);
    graph.updateProperty('outline', 'backgroundColor', '#0000ff', DirtyFlags.Paint);
    frame();
    const shown = sent().filter(tile => tile.live);
    expect(shown.length).toBeGreaterThan(0);
    graph.updateProperty('outline', 'backgroundColor', undefined, DirtyFlags.Paint);
    frame();
    const drops = renderer.takeSurfaceUpdate(engine)?.drops ?? [];
    expect(shown.every(tile => drops.includes(tile.id))).toBe(true);
  });

  it('finds what a live subtree paints under a fragment', () => {
    const fragment = graph.createNode('wrap', UiNodeType.Fragment);
    const outline = graph.getNode('outline')!;
    graph.removeNode(outline);
    const moved = box('outline', '#0000ff');
    graph.appendChild(fragment, moved);
    graph.appendChild(graph.getNode('live')!, fragment);
    frame();
    expect(sent().some(tile => tile.live && filled(tile.calls, '#00f'))).toBe(true);
  });

  describe('a child put in a live subtree or taken out of it', () => {
    /** A box in the tile beside the outline's: the outline is at 20 to 120 of the content, a tile is 128 across. */
    function beside(id: string): UiNode {
      const node = box(id, '#00ff00');
      node.setProperty('left', 130);
      node.setProperty('width', 40);
      return node;
    }

    /** The corners of the live tiles a frame painted, in the content's units. */
    function livePainted(): string[] {
      const layers = renderer.takeSurfaceUpdate(engine)?.layers ?? [];
      return layers.filter(layer => layer.live === true && layer.bitmap !== undefined).map(({ x, y }) => `${x},${y}`);
    }

    /** The first layout after the tiles are painted paints them all again: had, before a spec looks. */
    function laidOutOnce(): void {
      frame();
      graph.updateProperty('frame', 'left', 11, DirtyFlags.Layout);
      frame();
      renderer.takeSurfaceUpdate(engine);
    }

    it('paints where the child is, and leaves the others of the subtree as they are', () => {
      laidOutOnce();
      const live = graph.getNode('live')!;
      const added = beside('added');
      graph.appendChild(live, added);
      // As the builder marks a parent it put a child in.
      graph.markDirty(live, DirtyFlags.Children);
      frame();
      // The outline's tile is left: it did not move and is under nothing new. Painted again with every child that
      // came or went, so was every tile of an overlay over a board.
      expect(livePainted()).toEqual(['128,0']);

      graph.removeNode(added);
      frame();
      expect(livePainted()).not.toContain('0,0');
    });

    it('does the same under a fragment, which a list that changes is bound through', () => {
      const live = graph.getNode('live')!;
      const list = graph.createNode('list', UiNodeType.Fragment);
      graph.appendChild(live, list);
      graph.markDirty(live, DirtyFlags.Children);
      laidOutOnce();
      graph.appendChild(list, beside('added'));
      // As a children binding marks them: the fragment it fills, and the node the fragment is in.
      graph.markDirty(list, DirtyFlags.Children);
      graph.markDirty(live, DirtyFlags.Children);
      frame();
      expect(livePainted()).toEqual(['128,0']);
    });

    it('still paints one moved under another that stands where it stood', () => {
      const live = graph.getNode('live')!;
      const over = box('over', '#00ff00');
      graph.appendChild(live, over);
      graph.markDirty(live, DirtyFlags.Children);
      laidOutOnce();
      // The outline goes over it: neither moves, and the tile they are on shows the other one now.
      graph.moveWithin(graph.getNode('outline')!, null);
      graph.markDirty(live, DirtyFlags.Children);
      frame();
      // A part of the one tile they are on.
      expect(livePainted()).toHaveLength(1);
    });
  });

  it('paints a change to a box that paints nothing again only where its subtree paints', () => {
    // As an overlay's root: two tiles wide and empty, a dot in each tile.
    const live = graph.getNode('live')!;
    graph.updateProperty('live', 'left', 0, DirtyFlags.Layout);
    graph.updateProperty('live', 'top', 0, DirtyFlags.Layout);
    graph.updateProperty('live', 'width', 256, DirtyFlags.Layout);
    graph.updateProperty('live', 'height', 128, DirtyFlags.Layout);
    graph.updateProperty('outline', 'width', 10, DirtyFlags.Layout);
    graph.updateProperty('outline', 'height', 10, DirtyFlags.Layout);
    const far = box('far', '#0000ff');
    far.setProperty('left', 160);
    far.setProperty('width', 10);
    far.setProperty('height', 10);
    graph.appendChild(live, far);
    graph.markDirty(live, DirtyFlags.Children | DirtyFlags.Layout);
    frame();
    expect(sent().filter(tile => tile.live)).toHaveLength(2);
    // Once more with nothing changed, so the next frame's moves are the dot's alone.
    frame();
    sent();
    // A child added changes the root, whole tiles of it; what is painted again is the dots.
    const dot = box('dot', '#00ff00');
    dot.setProperty('left', 30);
    dot.setProperty('width', 10);
    dot.setProperty('height', 10);
    graph.appendChild(live, dot);
    graph.markDirty(live, DirtyFlags.Children | DirtyFlags.Layout);
    frame();
    const tiles = sent().filter(tile => tile.live);
    expect(tiles).toHaveLength(2);
    expect(tiles.every(tile => tile.region)).toBe(true);
    expect(tiles.some(tile => filled(tile.calls, '#0f0'))).toBe(true);
  });

  it('paints the tiles of a new zoom level a few a frame, and lets the old ones go once all are in', () => {
    // A frame over four tiles, and more at twice the zoom.
    graph.updateProperty('frame', 'width', 180, DirtyFlags.Layout);
    graph.updateProperty('frame', 'height', 140, DirtyFlags.Layout);
    frame();
    const old = sent()
      .filter(tile => !tile.live)
      .map(tile => tile.id);
    expect(old.length).toBeGreaterThan(0);
    // Every tile takes longer than a frame's share: one is painted a frame.
    let clock = 0;
    vi.spyOn(performance, 'now').mockImplementation(() => (clock += 10));
    graph.updateProperty('content', 'transform', { x: 20, y: 30, scaleX: 4, scaleY: 4 }, DirtyFlags.Transform);
    const sentPerFrame: number[] = [];
    let dropped: number[] = [];
    for (let i = 0; i < 40 && !old.some(id => dropped.includes(id)); i++) {
      frame();
      const update = renderer.takeSurfaceUpdate(engine);
      sentPerFrame.push((update?.layers ?? []).filter(layer => layer.overlay === true && layer.live !== true).length);
      dropped = update?.drops ?? [];
      graph.markDirty(root, DirtyFlags.Paint);
    }
    // The old tiles showed until the frame that painted the last new one, and went all at once.
    expect(sentPerFrame.length).toBeGreaterThan(3);
    expect(Math.max(...sentPerFrame)).toBe(1);
    expect(old.every(id => dropped.includes(id))).toBe(true);
  });

  it('keeps the tiles of each level a pinch passes through until the view is covered again', () => {
    graph.updateProperty('frame', 'width', 180, DirtyFlags.Layout);
    graph.updateProperty('frame', 'height', 140, DirtyFlags.Layout);
    frame();
    const old = sent()
      .filter(tile => !tile.live)
      .map(tile => tile.id);
    let clock = 0;
    vi.spyOn(performance, 'now').mockImplementation(() => (clock += 10));
    // In: two tiles of the closer level come in, one a frame.
    graph.updateProperty('content', 'transform', { x: 20, y: 30, scaleX: 4, scaleY: 4 }, DirtyFlags.Transform);
    const between: number[] = [];
    for (let i = 0; i < 2; i++) {
      frame();
      const update = renderer.takeSurfaceUpdate(engine);
      between.push(
        ...(update?.layers ?? []).filter(layer => layer.overlay === true && layer.live !== true).map(layer => layer.id)
      );
      expect(old.filter(id => update?.drops.includes(id))).toEqual([]);
      graph.markDirty(root, DirtyFlags.Paint);
    }
    expect(between).toHaveLength(2);
    // And back out before the rest come in: both levels show until the new tiles cover the view.
    graph.updateProperty('content', 'transform', { x: 20, y: 30, scaleX: 2, scaleY: 2 }, DirtyFlags.Transform);
    const kept = [...old, ...between];
    const dropsPerFrame: number[][] = [];
    for (let i = 0; i < 40 && !kept.some(id => dropsPerFrame.flat().includes(id)); i++) {
      frame();
      dropsPerFrame.push(renderer.takeSurfaceUpdate(engine)?.drops ?? []);
      graph.markDirty(root, DirtyFlags.Paint);
    }
    expect(dropsPerFrame.length).toBeGreaterThan(1);
    expect(kept.every(id => dropsPerFrame.at(-1)!.includes(id))).toBe(true);
  });

  /** The content tiles one frame sent the page with pixels, whole or a part. */
  function contentTilesSent(): NonNullable<ReturnType<Canvas2DRenderer['takeSurfaceUpdate']>>['layers'] {
    return (renderer.takeSurfaceUpdate(engine)?.layers ?? []).filter(
      layer => layer.overlay === true && layer.live !== true && layer.bitmap !== undefined
    );
  }

  it('paints a change on every tile that shows at once, while tiles of a new level come in a few a frame', () => {
    graph.updateProperty('frame', 'width', 180, DirtyFlags.Layout);
    graph.updateProperty('frame', 'height', 140, DirtyFlags.Layout);
    frame();
    // Four tiles of 128 units the frame paints on, the view from 10, 15 and 200 by 150 of them.
    const old = contentTilesSent();
    expect(old.map(tile => [tile.x, tile.y])).toEqual([
      [0, 0],
      [128, 0],
      [0, 128],
      [128, 128]
    ]);
    let clock = 0;
    vi.spyOn(performance, 'now').mockImplementation(() => (clock += 10));
    // Zoomed in to a view from 15 to 115 across: the new level's tiles are 64 units, and come in one a frame.
    graph.updateProperty('content', 'transform', { x: 20, y: 30, scaleX: 4, scaleY: 4 }, DirtyFlags.Transform);
    frame();
    const first = contentTilesSent();
    expect(first.map(tile => [tile.x, tile.y])).toEqual([[64, 0]]);
    // A label that keeps its size on screen changes like this on every frame of a zoom.
    graph.updateProperty('frame', 'backgroundColor', '#00ff00', DirtyFlags.Paint);
    graph.markDirty(root, DirtyFlags.Paint);
    frame();
    const again = contentTilesSent();
    const green = (id: number): boolean =>
      again.some(tile => tile.id === id && filled(painted.get(tile.bitmap!) ?? [], '#0f0'));
    // The new level's tile, and one more of it.
    expect(green(first[0]!.id)).toBe(true);
    const second = again.filter(tile => tile.id !== first[0]!.id && !old.some(was => was.id === tile.id));
    expect(second.map(tile => [tile.x, tile.y])).toEqual([[0, 0]]);
    // The old tile under them shows only below their 64 units, and from an eighth of the view before it, 2.5
    // units: that strip of it is painted, from row 127 of its 256 and column 4.
    const under = again.filter(tile => tile.id === old[0]!.id);
    expect(under.map(tile => tile.region)).toEqual([{ x: 4, y: 127 }]);
    expect(green(old[0]!.id)).toBe(true);
    // The old tiles out of the view show nothing, and are not painted.
    const unseen = old.slice(1).map(tile => tile.id);
    expect(again.filter(tile => unseen.includes(tile.id))).toEqual([]);
  });

  it('paints what changed on an old tile out of view once it comes to show', () => {
    graph.updateProperty('frame', 'width', 180, DirtyFlags.Layout);
    graph.updateProperty('frame', 'height', 140, DirtyFlags.Layout);
    frame();
    const old = contentTilesSent();
    let clock = 0;
    vi.spyOn(performance, 'now').mockImplementation(() => (clock += 10));
    graph.updateProperty('content', 'transform', { x: 20, y: 30, scaleX: 4, scaleY: 4 }, DirtyFlags.Transform);
    frame();
    contentTilesSent();
    graph.updateProperty('frame', 'backgroundColor', '#00ff00', DirtyFlags.Paint);
    graph.markDirty(root, DirtyFlags.Paint);
    frame();
    // The old tile from 128 units is out of the view, which ends at 115.
    const right = old.find(tile => tile.x === 128 && tile.y === 0)!;
    expect(contentTilesSent().filter(tile => tile.id === right.id)).toEqual([]);
    // Panned 80 units, to a view from 95 to 195: it shows now, green, though nothing changed since.
    graph.updateProperty(
      'content',
      'transform',
      { x: 20, y: 30, scaleX: 4, scaleY: 4, translateX: -320 },
      DirtyFlags.Transform
    );
    frame();
    const shown = contentTilesSent().filter(tile => tile.id === right.id);
    expect(shown.length).toBeGreaterThan(0);
    expect(shown.every(tile => filled(painted.get(tile.bitmap!) ?? [], '#0f0'))).toBe(true);
    // And not again on the next frame, with nothing changed on it.
    graph.markDirty(root, DirtyFlags.Paint);
    frame();
    expect(contentTilesSent().filter(tile => tile.id === right.id)).toEqual([]);
  });

  it('paints nothing on the old tiles in the frame the new level covers the view, and lets them go', () => {
    graph.updateProperty('frame', 'width', 180, DirtyFlags.Layout);
    graph.updateProperty('frame', 'height', 140, DirtyFlags.Layout);
    frame();
    const old = contentTilesSent().map(tile => tile.id);
    let clock = 0;
    vi.spyOn(performance, 'now').mockImplementation(() => (clock += 10));
    graph.updateProperty('content', 'transform', { x: 20, y: 30, scaleX: 4, scaleY: 4 }, DirtyFlags.Transform);
    frame();
    contentTilesSent();
    // The clock stands still: the rest of the new level comes in in one frame, with a change on every tile.
    vi.spyOn(performance, 'now').mockImplementation(() => clock);
    graph.updateProperty('frame', 'backgroundColor', '#00ff00', DirtyFlags.Paint);
    graph.markDirty(root, DirtyFlags.Paint);
    frame();
    const update = renderer.takeSurfaceUpdate(engine)!;
    expect(old.every(id => update.drops.includes(id))).toBe(true);
    expect(update.layers.filter(layer => old.includes(layer.id))).toEqual([]);
  });

  it('paints where no old tile shows before where one does', () => {
    graph.updateProperty('frame', 'width', 180, DirtyFlags.Layout);
    graph.updateProperty('frame', 'height', 140, DirtyFlags.Layout);
    graph.updateProperty('content', 'transform', { x: 20, y: 30, scaleX: 4, scaleY: 4 }, DirtyFlags.Transform);
    frame();
    sent();
    let clock = 0;
    vi.spyOn(performance, 'now').mockImplementation(() => (clock += 10));
    // Zoomed out, the old tiles cover only the top left tile of the new level, the one nearest the middle.
    graph.updateProperty('content', 'transform', { x: 20, y: 30, scaleX: 2, scaleY: 2 }, DirtyFlags.Transform);
    frame();
    const first = renderer
      .takeSurfaceUpdate(engine)
      ?.layers.filter(layer => layer.overlay === true && layer.live !== true);
    expect(first).toHaveLength(1);
    expect([first![0]!.x, first![0]!.y]).not.toEqual([0, 0]);
  });

  it('paints a scaled name in every tile it reaches, past the box it is laid out in', () => {
    // A name kept its size on screen is scaled up from its box as the board zooms out.
    const group = box('group', null);
    const name = box('name', '#ff00ff');
    name.setProperty('left', 0);
    name.setProperty('top', 0);
    graph.appendChild(group, name);
    graph.appendChild(graph.getNode('content')!, group);
    graph.markDirty(graph.getNode('content')!, DirtyFlags.Children | DirtyFlags.Layout);
    frame();
    sent();
    // Three times as large from its corner, with no layout: 300 units wide, to past the second tile.
    graph.updateProperty('name', 'transform', { x: 0, y: 0, scaleX: 3, scaleY: 3 }, DirtyFlags.Transform);
    frame();
    const named = sent().filter(tile => !tile.live && filled(tile.calls, '#f0f'));
    expect(named.length).toBeGreaterThanOrEqual(3);
  });

  it('paints a filled box that grows again only along its edges, once it has been seen filling the same', () => {
    // A status colour behind a section, its margins following the names' scale through the ease after a zoom.
    const wash = box('wash', '#00ffff');
    wash.setProperty('left', 20);
    wash.setProperty('top', 20);
    wash.setProperty('width', 400);
    wash.setProperty('height', 400);
    wash.setProperty('borderRadius', 6);
    graph.appendChild(graph.getNode('content')!, wash);
    graph.markDirty(graph.getNode('content')!, DirtyFlags.Children | DirtyFlags.Layout);
    frame();
    sent();
    frame();
    sent();
    const grow = (by: number): number => {
      graph.updateProperty('wash', 'left', 20 - by, DirtyFlags.Layout | DirtyFlags.Paint);
      graph.updateProperty('wash', 'top', 20 - by, DirtyFlags.Layout | DirtyFlags.Paint);
      graph.updateProperty('wash', 'width', 400 + 2 * by, DirtyFlags.Layout | DirtyFlags.Paint);
      graph.updateProperty('wash', 'borderRadius', 6 + by, DirtyFlags.Paint);
      frame();
      return sent().filter(tile => !tile.live && filled(tile.calls, '#0ff')).length;
    };
    // Four tiles of the view are under it: the first change is all of them, as nothing was seen of it yet.
    expect(grow(1)).toBe(4);
    // Then those its left and top edges cross, and not the one wholly inside it, whichever way it grows.
    expect(grow(2)).toBe(3);
    expect(grow(1)).toBe(3);
    // Another colour is all of it again.
    graph.updateProperty('wash', 'backgroundColor', '#008080', DirtyFlags.Paint);
    graph.updateProperty('wash', 'left', 10, DirtyFlags.Layout | DirtyFlags.Paint);
    frame();
    expect(sent().filter(tile => !tile.live && filled(tile.calls, '#008080')).length).toBe(4);
  });

  it('paints the tiles within an eighth of an octave of the screen while the camera holds still', () => {
    // Between half octaves: rounded up to the next, the page shrank every tile and blurred small text.
    graph.updateProperty('content', 'transform', { x: 20, y: 30, scaleX: 1.3, scaleY: 1.3 }, DirtyFlags.Transform);
    frame();
    const update = renderer.takeSurfaceUpdate(engine);
    const tiles = (update?.layers ?? []).filter(
      layer => layer.overlay === true && layer.live !== true && layer.width !== undefined
    );
    expect(tiles.length).toBeGreaterThan(0);
    for (const tile of tiles) {
      expect(tile.width! * settledStep(1.3, 1)).toBeCloseTo(256);
      expect(Math.abs(Math.log2((tile.width! * 1.3) / 256))).toBeLessThanOrEqual(1 / 8 + 1e-9);
    }
  });

  it('paints no tile again when a zoom settles in the step it was painted at', () => {
    // Before the zoom rests (\`REST_MS\`), however slow the machine.
    vi.spyOn(performance, 'now').mockReturnValue(0);
    graph.updateProperty('content', 'transform', { x: 20, y: 30, scaleX: 1.3, scaleY: 1.3 }, DirtyFlags.Transform);
    frame();
    const before = new Set(sent().map(tile => tile.id));
    // 1.3 and 1.35 both settle at the half octave, √2: the tiles stay, none of another level comes in.
    graph.updateProperty('content', 'transform', { x: 20, y: 30, scaleX: 1.35, scaleY: 1.35 }, DirtyFlags.Transform);
    frame();
    const tiles = (renderer.takeSurfaceUpdate(engine)?.layers ?? []).filter(
      layer => layer.overlay === true && layer.live !== true && layer.floor !== true
    );
    for (const tile of tiles) {
      expect(before.has(tile.id)).toBe(true);
    }
  });

  it('paints the tiles a pixel to a pixel of the screen once the zoom has rested', () => {
    let clock = 0;
    vi.spyOn(performance, 'now').mockImplementation(() => clock);
    graph.updateProperty('content', 'transform', { x: 20, y: 30, scaleX: 1.3, scaleY: 1.3 }, DirtyFlags.Transform);
    frame();
    sent();
    // The frame the rest needs, asked for since nothing else would.
    expect(renderer.nextRepaint()).toBe(REST_MS);
    clock = REST_MS;
    graph.markDirty(root, DirtyFlags.Paint);
    frame();
    const tiles = (renderer.takeSurfaceUpdate(engine)?.layers ?? []).filter(
      layer => layer.overlay === true && layer.live !== true && layer.floor !== true && layer.width !== undefined
    );
    expect(tiles.length).toBeGreaterThan(0);
    for (const tile of tiles) {
      expect(tile.width! * 1.3).toBeCloseTo(256);
    }
  });

  it('paints a zoom of 1 at a pixel to a pixel of the screen', () => {
    graph.updateProperty('content', 'transform', { x: 20, y: 30, scaleX: 1, scaleY: 1 }, DirtyFlags.Transform);
    frame();
    const update = renderer.takeSurfaceUpdate(engine);
    const tiles = (update?.layers ?? []).filter(
      layer => layer.overlay === true && layer.live !== true && layer.width !== undefined
    );
    expect(tiles.length).toBeGreaterThan(0);
    for (const tile of tiles) {
      expect(tile.width).toBe(256);
    }
  });

  it('asks for a frame while tiles of a new zoom level wait', () => {
    frame();
    sent();
    let clock = 0;
    vi.spyOn(performance, 'now').mockImplementation(() => (clock += 10));
    graph.updateProperty('content', 'transform', { x: 20, y: 30, scaleX: 4, scaleY: 4 }, DirtyFlags.Transform);
    frame();
    expect(renderer.nextRepaint()).toBeDefined();
  });

  it('paints a tile again once a picture in it, stretched while a new zoom settles, is made at that zoom', () => {
    const pictures = new FakePaintCanvases();
    paintPictures.setCanvasFactory(pictures.create);
    try {
      const drawing = graph.createNode('drawing', UiNodeType.Paint);
      drawing.setProperty('position', 'absolute');
      drawing.setProperty('left', 10);
      drawing.setProperty('top', 60);
      drawing.setProperty('width', 100);
      drawing.setProperty('height', 40);
      drawing.setProperty('paint', {
        inputs: [],
        draw(paint: PaintSurface) {
          paint.rect(0, 0, 100, 40);
          paint.fillColor('#00ff00');
          paint.fill();
        }
      });
      const content = graph.getNode('content')!;
      graph.appendChild(content, drawing);
      graph.markDirty(content, DirtyFlags.Children);
      let clock = 1000;
      vi.spyOn(performance, 'now').mockImplementation(() => clock);
      frame(clock);
      const made = pictures.bitmaps.length;
      // A new zoom level, the content unchanged: its tiles are painted with the picture made at the zoom before,
      // stretched, until the zoom has held (\`PICTURE_SETTLE_MS\`).
      graph.updateProperty('content', 'transform', { x: 20, y: 30, scaleX: 4, scaleY: 4 }, DirtyFlags.Transform);
      clock += 10;
      frame(clock);
      expect(sent().filter(tile => !tile.live).length).toBeGreaterThan(0);
      expect(pictures.bitmaps.length).toBe(made);
      // Nothing changes from here. The frame the picture is made sharp on paints the tiles it is in again: they
      // are not painted only where content changed. A drawing on a board stayed blurred after a load until
      // something in it changed (Mockz, 2026-12-19).
      const due = renderer.nextRepaint();
      expect(due).toBeDefined();
      expect(due!).toBeLessThanOrEqual(clock + PICTURE_SETTLE_MS);
      clock += PICTURE_SETTLE_MS;
      frame(clock);
      const again = sent().filter(tile => !tile.live);
      expect(again.length).toBeGreaterThan(0);
      expect(pictures.bitmaps.slice(made).some(bitmap => bitmap.width === 400)).toBe(true);
      // Then none waits.
      clock += PICTURE_SETTLE_MS;
      frame(clock);
      expect(sent().filter(tile => !tile.live)).toEqual([]);
    } finally {
      paintPictures.setCanvasFactory(() => null);
    }
  });

  it('paints a tile again with a picture shrunk past half, copied at its size, once the zoom rests', () => {
    const picture = { width: 800, height: 400, close: () => {} } as unknown as ImageBitmap;
    const node = graph.createNode('photo', UiNodeType.Box);
    node.setProperty('position', 'absolute');
    node.setProperty('left', 10);
    node.setProperty('top', 60);
    node.setProperty('width', 40);
    node.setProperty('height', 20);
    node.setProperty('image', picture);
    const content = graph.getNode('content')!;
    graph.appendChild(content, node);
    graph.markDirty(content, DirtyFlags.Children);
    let clock = 1000;
    vi.spyOn(performance, 'now').mockImplementation(() => clock);
    const drawnFrom = () =>
      sent()
        .filter(tile => !tile.live)
        .flatMap(tile => tile.calls.filter(call => call.name === 'drawImage').map(call => call.args[0] === picture));
    frame(clock);
    sent();
    // About a sixth of its 800 by 400: a plain draw leaves out most of its pixels. A zoom between two of the tiles'
    // levels, so the tile is the first to ask for the picture at its size, and it is painted once.
    graph.updateProperty('content', 'transform', { x: 20, y: 30, scaleX: 3.3, scaleY: 3.3 }, DirtyFlags.Transform);
    clock += 10;
    frame(clock);
    expect(drawnFrom()).toContain(true);
    expect(renderer.nextRepaint()).toBeDefined();
    clock += PICTURE_SETTLE_MS;
    frame(clock);
    const again = drawnFrom();
    expect(again.length).toBeGreaterThan(0);
    expect(again).not.toContain(true);
    // Then none waits.
    clock += PICTURE_SETTLE_MS;
    frame(clock);
    expect(sent().filter(tile => !tile.live)).toEqual([]);
  });

  it('paints again only the tiles a picture turned in depth reaches, once it has settled', () => {
    const pictures = new FakePaintCanvases();
    paintPictures.setCanvasFactory(pictures.create);
    try {
      const mark = graph.createNode('mark', UiNodeType.Paint);
      mark.setProperty('position', 'absolute');
      mark.setProperty('left', 140);
      mark.setProperty('top', 80);
      mark.setProperty('width', 40);
      mark.setProperty('height', 30);
      mark.setProperty('transform', { x: 20, y: 15, rotateY: (-65 * Math.PI) / 180, perspective: 224 });
      mark.setProperty('paint', {
        inputs: [],
        draw(paint: PaintSurface) {
          paint.rect(0, 0, 40, 30);
          paint.fillColor('#00ff00');
          paint.fill();
        }
      });
      const content = graph.getNode('content')!;
      graph.appendChild(content, mark);
      graph.markDirty(content, DirtyFlags.Children);
      let clock = 1000;
      vi.spyOn(performance, 'now').mockImplementation(() => clock);
      frame(clock);
      const first = sent().filter(tile => !tile.live);
      const beside = first.filter(tile => filled(tile.calls, '#f00'));
      const marked = first.filter(tile => tile.calls.some(call => call.name === 'drawImage'));
      expect(beside.length).toBeGreaterThan(0);
      expect(marked.length).toBeGreaterThan(0);
      // A strip at a time, each strip at its own depth, its picture is stretched on every tile it is drawn on. Drawn
      // on every tile there is, wherever it stood, a spinning mark had a whole screen painted again each
      // \`PICTURE_SETTLE_MS\` (Mockz's Play, 2026-12-28).
      expect(beside.filter(tile => marked.includes(tile))).toEqual([]);
      clock += PICTURE_SETTLE_MS;
      frame(clock);
      const again = sent().filter(tile => !tile.live);
      expect(again.length).toBeGreaterThan(0);
      expect(again.filter(tile => !marked.some(each => each.id === tile.id))).toEqual([]);
    } finally {
      paintPictures.setCanvasFactory(() => null);
    }
  });

  it('paints a node turned in depth on a tile only its near edge reaches', () => {
    const card = box('card', '#00ff00');
    card.setProperty('left', 8);
    card.setProperty('top', 2);
    card.setProperty('width', 112);
    card.setProperty('height', 112);
    const content = graph.getNode('content')!;
    graph.appendChild(content, card);
    graph.markDirty(content, DirtyFlags.Children);
    frame();
    // Flat, it ends at 114, short of the tile that starts at 128.
    expect(paintedAt(0, 128)).toBe(false);
    // Turned, its near edge is 1.29 times as tall about its middle, and ends past 130.
    const turn = { x: 56, y: 56, rotateY: (-65 * Math.PI) / 180, perspective: 224 };
    graph.updateProperty('card', 'transform', turn, DirtyFlags.Transform);
    frame();
    expect(paintedAt(0, 128)).toBe(true);
  });

  /** A picture that fills its box, stretched while its scale changes until that has held (`PICTURE_SETTLE_MS`). */
  function picture(id: string): UiNode {
    const drawing = graph.createNode(id, UiNodeType.Paint);
    drawing.setProperty('position', 'absolute');
    drawing.setProperty('left', 10);
    drawing.setProperty('top', 60);
    drawing.setProperty('width', 100);
    drawing.setProperty('height', 40);
    drawing.setProperty('paint', {
      inputs: [],
      draw(paint: PaintSurface) {
        paint.rect(0, 0, 100, 40);
        paint.fillColor('#00ff00');
        paint.fill();
      }
    });
    return drawing;
  }

  /** Whether each of a few frames drew on the canvas while a node was zoomed a step a frame. */
  function zoomed(id: string): boolean[] {
    let clock = 1000;
    vi.spyOn(performance, 'now').mockImplementation(() => clock);
    frame(clock);
    frame((clock += PICTURE_SETTLE_MS));
    const drew: boolean[] = [];
    for (const scale of [2.02, 2.04, 2.06, 2.08]) {
      const at = { x: 20, y: 30, scaleX: scale, scaleY: scale };
      graph.updateProperty(id, 'transform', at, DirtyFlags.Transform);
      frame((clock += 16));
      drew.push(renderer.canvasDrawn);
    }
    return drew;
  }

  it('paints a tile with a stretched picture again once the zoom has held, not while it moves', () => {
    const pictures = new FakePaintCanvases();
    paintPictures.setCanvasFactory(pictures.create);
    try {
      const content = graph.getNode('content')!;
      graph.appendChild(content, picture('drawing'));
      graph.markDirty(content, DirtyFlags.Children);
      let clock = 1000;
      vi.spyOn(performance, 'now').mockImplementation(() => clock);
      frame(clock);
      const zoomTo = (scale: number): number => {
        const at = { x: 20, y: 30, scaleX: scale, scaleY: scale };
        graph.updateProperty('content', 'transform', at, DirtyFlags.Transform);
        frame((clock += 16));
        return sent().filter(tile => !tile.live).length;
      };
      // Another level: its tiles are painted with the picture stretched.
      expect(zoomTo(4)).toBeGreaterThan(0);
      const made = pictures.bitmaps.length;
      // On in the same step for three times as long as a picture takes to settle: those tiles show, stretched.
      const again: number[] = [];
      for (let step = 1; step * 16 < 3 * PICTURE_SETTLE_MS; step++) {
        again.push(zoomTo(4 + step * 0.01));
      }
      expect(again.every(count => count === 0)).toBe(true);
      // Held: frames are asked for that paint them again, until the picture is made sharp.
      let repainted = 0;
      for (let wait = 0; wait < 3 && pictures.bitmaps.length === made; wait++) {
        const due = renderer.nextRepaint();
        expect(due).toBeDefined();
        expect(due!).toBeLessThanOrEqual(clock + PICTURE_SETTLE_MS);
        frame((clock += PICTURE_SETTLE_MS));
        repainted = sent().filter(tile => !tile.live).length;
      }
      expect(pictures.bitmaps.length).toBeGreaterThan(made);
      expect(repainted).toBeGreaterThan(0);
    } finally {
      paintPictures.setCanvasFactory(() => null);
    }
  });

  it('draws nothing on the canvas for a picture stretched in the content while the page zooms it', () => {
    const pictures = new FakePaintCanvases();
    paintPictures.setCanvasFactory(pictures.create);
    try {
      graph.appendChild(graph.getNode('content')!, picture('drawing'));
      graph.markDirty(graph.getNode('content')!, DirtyFlags.Children);
      expect(zoomed('content')).toEqual([false, false, false, false]);
    } finally {
      paintPictures.setCanvasFactory(() => null);
    }
  });

  it('draws on the canvas again for a picture stretched outside the content', () => {
    const pictures = new FakePaintCanvases();
    paintPictures.setCanvasFactory(pictures.create);
    try {
      const over = picture('over');
      over.setProperty('transform', { x: 20, y: 30, scaleX: 2, scaleY: 2 });
      graph.appendChild(root, over);
      graph.markDirty(root, DirtyFlags.Children);
      expect(zoomed('over')).toEqual([true, true, true, true]);
      // Still stretched, and nothing changed: drawn again by the clock alone.
      frame(1000 + PICTURE_SETTLE_MS + 5 * 16);
      expect(renderer.canvasDrawn).toBe(true);
    } finally {
      paintPictures.setCanvasFactory(() => null);
    }
  });

  it('keeps the live tiles while the page moves the camera', () => {
    frame();
    sent();
    renderer.surfaceMoving('board', true);
    graph.markDirty(root, DirtyFlags.Paint);
    frame();
    expect(renderer.takeSurfaceUpdate(engine)?.drops ?? []).toEqual([]);
  });
  /** The floor tiles one frame sent, each with the calls that painted it, and the layers it dropped. */
  function floorSent(): { tiles: { id: number; x: number; width: number; calls: RecordedCall[] }[]; drops: number[] } {
    const update = renderer.takeSurfaceUpdate(engine);
    return {
      tiles: (update?.layers ?? [])
        .filter(layer => layer.floor === true && layer.bitmap !== undefined)
        .map(layer => ({ id: layer.id, x: layer.x!, width: layer.width!, calls: painted.get(layer.bitmap!) ?? [] })),
      drops: update?.drops ?? []
    };
  }

  it('paints a coarse floor of the whole content once the view is painted', () => {
    // A clock that stands still: a slow machine is past `FLOOR_PAINT_MS` after a tile, and leaves the rest for later frames.
    vi.spyOn(performance, 'now').mockReturnValue(1000);
    // Zoomed in on the content's corner, the view's tiles miss most of the frame; the floor has it all.
    graph.updateProperty('frame', 'width', 1000, DirtyFlags.Layout);
    graph.updateProperty('content', 'transform', { x: 20, y: 30, scaleX: 8, scaleY: 8 }, DirtyFlags.Transform);
    frame();
    const { tiles } = floorSent();
    expect(tiles.length).toBeGreaterThan(0);
    // At half a device pixel a unit, a tile spans 512 units: three reach the frame's far end.
    expect(tiles.every(tile => tile.width === 512)).toBe(true);
    expect(Math.max(...tiles.map(tile => tile.x + tile.width))).toBeGreaterThanOrEqual(1010);
    expect(tiles.some(tile => filled(tile.calls, '#f00'))).toBe(true);
    expect(tiles.some(tile => filled(tile.calls, '#00f'))).toBe(false);
  });

  it('keeps a floor tile something changed on, and paints it again in place once the content rests', () => {
    let clock = 1000;
    vi.spyOn(performance, 'now').mockImplementation(() => clock);
    frame();
    const shown = floorSent().tiles.map(tile => tile.id);
    expect(shown.length).toBeGreaterThan(0);
    graph.updateProperty('frame', 'backgroundColor', '#00ff00', DirtyFlags.Paint);
    frame();
    const changed = floorSent();
    // A stale blur where the view's tiles are not in yet, rather than a hole: where they are, the page draws them over it.
    expect(shown.filter(id => changed.drops.includes(id))).toEqual([]);
    // Not on every step of a change that goes on (a drag): the view's tiles show it, over the floor.
    expect(changed.tiles).toEqual([]);
    clock += 200;
    graph.updateProperty('frame', 'backgroundColor', '#0000ff', DirtyFlags.Paint);
    frame();
    expect(floorSent().tiles).toEqual([]);
    // A frame is asked for once it has rested, which paints it.
    expect(renderer.nextRepaint()).toBe(1500);
    clock = 1500;
    graph.markDirty(root, DirtyFlags.Paint);
    frame();
    const again = floorSent();
    expect(again.tiles.some(tile => filled(tile.calls, '#00f'))).toBe(true);
    // Into the layers it had: nothing was let go of.
    expect(again.tiles.every(tile => shown.includes(tile.id))).toBe(true);
    expect(again.drops).toEqual([]);
    expect(renderer.nextRepaint()).toBeUndefined();
  });

  it('keeps the floor of the level before until the new level is all painted', () => {
    frame();
    const before = floorSent().tiles;
    expect(before.length).toBeGreaterThan(0);
    expect(before.every(tile => tile.width === 512)).toBe(true);
    // A clock that runs: a frame paints a floor tile or two, past `FLOOR_PAINT_MS`.
    let clock = 0;
    vi.spyOn(performance, 'now').mockImplementation(() => (clock += 3));
    // The content grows past what that level paints in `FLOOR_TILES`: its floor is coarser.
    graph.updateProperty('frame', 'width', 40000, DirtyFlags.Layout | DirtyFlags.Paint);
    const widths: number[][] = [];
    let gone = -1;
    for (let i = 0; i < 60 && gone < 0; i++) {
      frame();
      const { tiles, drops } = floorSent();
      widths.push(tiles.map(tile => tile.width));
      if (before.some(tile => drops.includes(tile.id))) {
        expect(before.every(tile => drops.includes(tile.id))).toBe(true);
        gone = i;
      }
      graph.markDirty(root, DirtyFlags.Paint);
    }
    // The new level came over several frames, the old one under it until the frame that sent its last tile.
    expect(gone).toBeGreaterThan(0);
    expect(widths.slice(0, gone).some(sent => sent.length > 0)).toBe(true);
    expect(widths[gone]!.length).toBeGreaterThan(0);
    expect(widths.flat().every(width => width > 512)).toBe(true);
  });

  it('sends a tile that paints nothing as a clear square, once, and its pixels into it when something comes', () => {
    frame();
    const first = renderer.takeSurfaceUpdate(engine)?.layers ?? [];
    const clear = first.filter(layer => layer.empty === true);
    // At scale 2 the view is three tiles by two, and the frame is on one of them.
    expect(clear.length).toBeGreaterThan(0);
    for (const layer of clear) {
      expect(layer.bitmap).toBeUndefined();
      expect(layer.overlay).toBe(true);
      expect(layer.live).toBeUndefined();
      expect(layer.width).toBe(128);
    }
    // Painted again, still with nothing on them: nothing to send.
    renderer.fontsChanged();
    frame();
    expect((renderer.takeSurfaceUpdate(engine)?.layers ?? []).filter(layer => layer.empty === true)).toEqual([]);
    // The frame moved onto a clear tile: that tile is painted whole, into the same layer.
    const onto = clear.find(layer => layer.x === 128 && layer.y === 0)!;
    expect(onto).toBeDefined();
    graph.updateProperty('frame', 'left', 140, DirtyFlags.Layout | DirtyFlags.Paint);
    frame();
    const update = renderer.takeSurfaceUpdate(engine)?.layers ?? [];
    const filledIn = update.filter(layer => layer.id === onto.id);
    expect(filledIn).toHaveLength(1);
    expect(filledIn[0]!.region).toBeUndefined();
    expect(filled(painted.get(filledIn[0]!.bitmap!) ?? [], '#f00')).toBe(true);
  });

  it('lets go of an old level’s clear tile something comes onto, rather than paint it again', () => {
    frame();
    const clear = (renderer.takeSurfaceUpdate(engine)?.layers ?? []).filter(layer => layer.empty === true);
    const onto = clear.find(layer => layer.x === 128 && layer.y === 0)!;
    expect(onto).toBeDefined();
    // Zoomed in: the old level stays on the page while the new one comes in, a tile a frame.
    let clock = 0;
    vi.spyOn(performance, 'now').mockImplementation(() => (clock += 10));
    graph.updateProperty('content', 'transform', { x: 20, y: 30, scaleX: 4, scaleY: 4 }, DirtyFlags.Transform);
    frame();
    expect(renderer.takeSurfaceUpdate(engine)?.drops ?? []).not.toContain(onto.id);
    expect(renderer.nextRepaint()).toBeDefined();
    // The frame moves onto the old clear tile, out of the new level's view.
    graph.updateProperty('frame', 'left', 140, DirtyFlags.Layout | DirtyFlags.Paint);
    frame();
    const update = renderer.takeSurfaceUpdate(engine);
    expect(update?.drops ?? []).toContain(onto.id);
    expect((update?.layers ?? []).filter(layer => layer.id === onto.id)).toEqual([]);
  });

  it('keeps a floor tile something changed on while the camera moves, and paints it once it holds still', () => {
    let clock = 1000;
    vi.spyOn(performance, 'now').mockImplementation(() => clock);
    frame();
    const shown = floorSent().tiles.map(tile => tile.id);
    renderer.surfaceMoving('board', true);
    graph.updateProperty('frame', 'backgroundColor', '#00ff00', DirtyFlags.Paint);
    frame();
    // A stale blur shows where a hole would.
    const moving = floorSent();
    expect(moving.tiles).toEqual([]);
    expect(shown.filter(id => moving.drops.includes(id))).toEqual([]);
    renderer.surfaceMoving('board', false);
    clock += 300;
    graph.markDirty(root, DirtyFlags.Paint);
    frame();
    const still = floorSent();
    expect(still.drops).toEqual([]);
    expect(still.tiles.some(tile => filled(tile.calls, '#0f0'))).toBe(true);
  });

  it('paints the floor only once the tiles of a new zoom level are all in', () => {
    graph.updateProperty('frame', 'width', 180, DirtyFlags.Layout);
    graph.updateProperty('frame', 'height', 140, DirtyFlags.Layout);
    frame();
    floorSent();
    let clock = 0;
    vi.spyOn(performance, 'now').mockImplementation(() => (clock += 10));
    // A floor tile to paint again, its content long at rest by the zoom.
    renderer.surfaceMoving('board', true);
    graph.updateProperty('frame', 'backgroundColor', '#00ff00', DirtyFlags.Paint);
    frame();
    floorSent();
    renderer.surfaceMoving('board', false);
    clock += 1000;
    graph.updateProperty('content', 'transform', { x: 20, y: 30, scaleX: 4, scaleY: 4 }, DirtyFlags.Transform);
    const floorPerFrame: number[] = [];
    const tilesPerFrame: number[] = [];
    for (let i = 0; i < 40 && !floorPerFrame.some(n => n > 0); i++) {
      frame();
      const update = renderer.takeSurfaceUpdate(engine);
      const layers = update?.layers ?? [];
      floorPerFrame.push(layers.filter(layer => layer.floor === true && layer.bitmap !== undefined).length);
      tilesPerFrame.push(layers.filter(layer => layer.overlay === true && layer.live !== true).length);
      graph.markDirty(root, DirtyFlags.Paint);
    }
    // New tiles came a frame at a time first; the floor waited for the last of them.
    expect(floorPerFrame.at(-1)).toBeGreaterThan(0);
    expect(floorPerFrame.slice(0, -1).every(n => n === 0)).toBe(true);
    expect(tilesPerFrame.slice(0, -1).every(n => n > 0)).toBe(true);
    expect(tilesPerFrame.length).toBeGreaterThan(3);
  });

  it("draws a change inside a scroll view's content as the board's, not on the canvas", () => {
    // A page-scrolled view on a board stays on the worker, its content a \`surfaceContent\` box all the same.
    const inner = graph.createNode('inner', UiNodeType.Box);
    inner.setProperty('surfaceContent', true);
    graph.appendChild(inner, box('leaf', '#00ff00'));
    graph.appendChild(graph.getNode('content')!, inner);
    graph.markDirty(graph.getNode('content')!, DirtyFlags.Children | DirtyFlags.Layout);
    for (let count = 0; count < 20 && (count === 0 || renderer.nextRepaint() !== undefined); count++) {
      graph.markDirty(root, DirtyFlags.Paint);
      frame();
      sent();
    }
    renderer.resetDamageStats();
    graph.updateProperty('leaf', 'backgroundColor', '#ffff00', DirtyFlags.Paint);
    frame();
    // A pixel for the walk to pass through, as for any change in the board's content. Drawn on the canvas instead,
    // it went under the board's tiles, which kept the green: a design's brand row drawn half in Mockz (2026-12-20).
    expect(renderer.damageStats).toEqual({ whole: 0, partial: 1, rects: 1, pixels: 1 });
  });

  describe('while the page moves the camera', () => {
    /** Draws until no tile of the view is still to come, so a frame after it paints only what it changed. */
    function settle(): void {
      for (let count = 0; count < 20 && (count === 0 || renderer.nextRepaint() !== undefined); count++) {
        graph.markDirty(root, DirtyFlags.Paint);
        frame();
        sent();
      }
    }

    it('draws none of the canvas again when the camera pans the content', () => {
      settle();
      renderer.surfaceMoving('board', true);
      renderer.resetDamageStats();
      graph.updateProperty('content', 'transform', { x: 70, y: 30, scaleX: 2, scaleY: 2 }, DirtyFlags.Transform);
      frame();
      // Its box covered the canvas: drawn again where it was and where it is, the whole canvas was drawn again. Now a
      // pixel of it, for the walk to read the camera there.
      expect(renderer.damageStats).toEqual({ whole: 0, partial: 1, rects: 1, pixels: 1 });
    });

    it('draws a content that paints a background of its own again where the camera moves it', () => {
      graph.updateProperty('content', 'backgroundColor', '#00ff00', DirtyFlags.Paint);
      settle();
      renderer.surfaceMoving('board', true);
      renderer.resetDamageStats();
      graph.updateProperty('content', 'transform', { x: 70, y: 30, scaleX: 2, scaleY: 2 }, DirtyFlags.Transform);
      frame();
      expect(renderer.damageStats.whole + renderer.damageStats.pixels).toBeGreaterThan(0);
    });

    it('asks for no frame for the rest, which its stop asks for', () => {
      let clock = 0;
      vi.spyOn(performance, 'now').mockImplementation(() => clock);
      // A layer, walked on a frame that changes something in the content, as a board's frames are as it pans.
      graph.updateProperty('frame', 'rasterize', true, DirtyFlags.Paint);
      for (let count = 0; count < 30; count++) {
        clock += 1000;
        graph.markDirty(root, DirtyFlags.Paint);
        frame();
        sent();
        if (renderer.nextRepaint() === undefined) {
          break;
        }
      }
      expect(renderer.nextRepaint()).toBeUndefined();
      // A pan, long after the zoom rested: the rest, asked for on its every frame, came due at once, and the whole
      // canvas was drawn again for it.
      renderer.surfaceMoving('board', true);
      clock += 1000;
      graph.updateProperty('content', 'transform', { x: 21, y: 30, scaleX: 2, scaleY: 2 }, DirtyFlags.Transform);
      graph.updateProperty('outline', 'backgroundColor', '#00ff00', DirtyFlags.Paint);
      frame();
      sent();
      expect(renderer.nextRepaint()).toBeUndefined();
    });

    it('draws the layers sharp once the zoom has rested, on a frame it asks for itself, and not the whole canvas', () => {
      let clock = 0;
      vi.spyOn(performance, 'now').mockImplementation(() => clock);
      graph.updateProperty('frame', 'rasterize', true, DirtyFlags.Paint);
      graph.updateProperty('content', 'transform', { x: 20, y: 30, scaleX: 1.3, scaleY: 1.3 }, DirtyFlags.Transform);
      frame();
      sent();
      expect(renderer.nextRepaint()).toBe(REST_MS);
      clock = REST_MS;
      // The runtime's frame with nothing changed (\`UiScheduler.repaint\`), where it had marked the root.
      expect(renderer.repaintComing()).toBe(true);
      renderer.resetDamageStats();
      frame();
      const layers = (renderer.takeSurfaceUpdate(engine)?.layers ?? []).filter(
        layer => layer.overlay !== true && layer.bitmap !== undefined
      );
      expect(layers.length).toBeGreaterThan(0);
      expect(renderer.damageStats.whole).toBe(0);
    });

    it('asks for the rest once the page stops moving the camera before the zoom has rested', () => {
      let clock = 0;
      vi.spyOn(performance, 'now').mockImplementation(() => clock);
      renderer.surfaceMoving('board', true);
      graph.updateProperty('content', 'transform', { x: 20, y: 30, scaleX: 1.3, scaleY: 1.3 }, DirtyFlags.Transform);
      frame();
      sent();
      clock = 100;
      renderer.surfaceMoving('board', false);
      graph.markDirty(root, DirtyFlags.Paint);
      frame();
      // Within REST_MS of when the frame first drew the zoom.
      expect(renderer.nextRepaint()).toBeGreaterThanOrEqual(REST_MS);
      expect(renderer.nextRepaint()).toBeLessThanOrEqual(100 + REST_MS);
    });
  });
});

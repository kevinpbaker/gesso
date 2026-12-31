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
import { allowOwnSurface, surfaceIdOf } from '../SurfaceLayers';
import { setMotionLift } from '../MotionLift';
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
  let canvases: RecordingCanvasContext[];
  /** The size of the canvas each bitmap sent was taken from. */
  const taken = new WeakMap<object, { width: number; height: number }>();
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
          canvases.push(this.context);
        }
        getContext(): RecordingCanvasContext {
          return this.context;
        }
        transferToImageBitmap(): object {
          const bitmap = {};
          taken.set(bitmap, { width: this.width, height: this.height });
          return bitmap;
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

  /** A view the page scrolls, in one this thread scrolls, 100 from the left: the box the page is sent for it, each time. */
  function viewInView(): { inner: UiNode; boxes: () => readonly { readonly x: number; readonly y: number }[] } {
    list.setProperty('surface', true);
    list.setProperty('marginLeft', 100);
    const inner = graph.createNode('inner', UiNodeType.ScrollView);
    inner.setProperty('width', 200);
    inner.setProperty('height', 100);
    inner.setProperty('flexShrink', 0);
    inner.setProperty('surface', true);
    const innerContent = graph.createNode('inner-content', UiNodeType.Column);
    innerContent.setProperty('surfaceContent', true);
    const words = graph.createNode('words', UiNodeType.Box);
    words.setProperty('width', 200);
    words.setProperty('height', 400);
    words.setProperty('backgroundColor', '#0000ff');
    graph.appendChild(innerContent, words);
    graph.appendChild(inner, innerContent);
    graph.insertBefore(list.firstChild!, inner, list.firstChild!.firstChild);
    engine.layout(root, constraints);
    allowOwnSurface(list, false);
    allowOwnSurface(inner, true);
    return {
      inner,
      boxes: () =>
        (renderer.takeSurfaceUpdate!(engine)?.surfaces ?? [])
          .filter(box => box.id === surfaceIdOf(inner))
          .map(({ x, y }) => ({ x, y }))
    };
  }

  it('leaves a view in it where it is on the screen when a layer is made ahead of its first scroll', () => {
    const { boxes } = viewInView();
    frame();
    graph.markDirty(list, DirtyFlags.Paint);
    frame();
    expect(boxes()).toEqual([{ x: 100, y: 0 }]);
    // Made between frames, the layer's walk opened the view at its place in the layer: the page moved it there, over
    // what is at the left of the window, and a hole was left in the canvas where it had been (Mockz's list of colors
    // in the inspector, 2026-12-26).
    renderer.prepareAhead(engine, Infinity);
    frame();
    expect(boxes()).toEqual([]);
  });

  it('leaves a view in it where it is on the screen while it scrolls', () => {
    const { boxes } = viewInView();
    frame();
    frame();
    boxes();
    const placed: { readonly x: number; readonly y: number }[] = [];
    for (let at = 1; at <= 8; at++) {
      list.setProperty('scrollY', at * 5);
      graph.markDirty(list, DirtyFlags.Transform);
      frame();
      renderer.prepareAhead(engine, Infinity);
      placed.push(...boxes());
    }
    expect(placed).toEqual([1, 2, 3, 4, 5, 6, 7, 8].map(at => ({ x: 100, y: at * -5 })));
  });

  it('places a view that opens in it while it scrolls where it is on the screen', () => {
    const { inner, boxes } = viewInView();
    allowOwnSurface(inner, false);
    const scrollTo = (at: number): void => {
      list.setProperty('scrollY', at);
      graph.markDirty(list, DirtyFlags.Transform);
      frame();
    };
    for (let at = 1; at <= 8; at++) {
      scrollTo(at);
    }
    boxes();
    allowOwnSurface(inner, true);
    graph.markDirty(inner, DirtyFlags.Paint);
    scrollTo(9);
    scrollTo(10);
    const placed = boxes();
    expect(placed.at(-1)).toEqual({ x: 100, y: -10 });
    expect(placed.every(box => box.x === 100)).toBe(true);
  });

  it('draws nothing on the canvas when a row is taken out of the content the page draws', () => {
    frame();
    frame();
    renderer.takeSurfaceUpdate!(engine);
    // A board lets go of a frame the camera passed: the row leaves the tree, and only its old parent says where it was.
    graph.removeNode(list.firstChild!.firstChild!.nextSibling!);
    frame();
    // Judged from the row alone, with no parent, its old box was drawn over on the canvas, and the canvas copied
    // whole to the page: on most frames of a pan over a board at fit (Mockz, 2026-12-21).
    expect(renderer.canvasDrawn).toBe(false);
  });

  it('places a view where it is on the screen in the frame the view around it stops being a surface', () => {
    // The box around it is one the page may take back: scrolled by the page only while nothing in it scrolls.
    list.setProperty('surface', true);
    list.setProperty('marginLeft', 100);
    const inner = graph.createNode('inner', UiNodeType.ScrollView);
    inner.setProperty('width', 200);
    inner.setProperty('height', 100);
    inner.setProperty('surface', true);
    const innerContent = graph.createNode('inner-content', UiNodeType.Column);
    innerContent.setProperty('surfaceContent', true);
    const words = graph.createNode('words', UiNodeType.Box);
    words.setProperty('width', 200);
    words.setProperty('height', 400);
    words.setProperty('backgroundColor', '#0000ff');
    graph.appendChild(innerContent, words);
    graph.appendChild(inner, innerContent);
    graph.insertBefore(list.firstChild!, inner, list.firstChild!.firstChild);
    engine.layout(root, constraints);
    allowOwnSurface(list, true);
    allowOwnSurface(inner, false);
    frame();
    frame();
    renderer.takeSurfaceUpdate!(engine);
    allowOwnSurface(list, false);
    allowOwnSurface(inner, true);
    graph.markDirty(list, DirtyFlags.Paint);
    graph.markDirty(inner, DirtyFlags.Paint);
    graph.markDirty(words, DirtyFlags.Paint);
    frame();
    const boxes = renderer.takeSurfaceUpdate!(engine)?.surfaces ?? [];
    const placed = boxes.filter(box => box.id === surfaceIdOf(inner));
    // Painted into the outer view's tiles as well in that frame, it was placed where it stands in a tile, over
    // whatever was at the left of the window, until something painted it again (Mockz's Code, 2026-12-23).
    expect(placed.map(box => [box.x, box.y])).toEqual([[100, 0]]);
  });

  it('says tiles are coming while it leaves some for later frames, and not once it has sent them all', () => {
    const inner = renderer as unknown as { tilesWanted: boolean; renderSurfaceTiles: () => void };
    let wanted = true;
    vi.spyOn(inner, 'renderSurfaceTiles').mockImplementation(() => {
      inner.tilesWanted = wanted;
    });
    frame();
    expect(renderer.takeSurfaceUpdate!(engine)?.tilesComing).toBe(true);
    wanted = false;
    graph.markDirty(root, DirtyFlags.Paint);
    frame();
    expect(renderer.takeSurfaceUpdate!(engine)?.tilesComing).toBeUndefined();
  });

  it('lifts a moving row to the page in its content units, and leaves it off its tiles until it lands', () => {
    const rowAt = (index: number) => {
      let at = list.firstChild!.firstChild!;
      for (let i = 0; i < index; i++) {
        at = at.nextSibling!;
      }
      return at;
    };
    const row = rowAt(3);
    row.setProperty('backgroundColor', '#0000ff');
    list.setProperty('scrollY', 100);
    graph.markDirty(list, DirtyFlags.Transform);
    frame();
    frame();
    renderer.takeSurfaceUpdate!(engine);
    const slide = {
      kind: 'tween',
      startedAt: 0,
      delay: 0,
      from: 0,
      to: 40,
      duration: 100,
      easing: 'linear',
      repeat: false
    } as const;
    setMotionLift(row, {
      pivotX: 200,
      pivotY: 25,
      layers: [{ opacity: 1, x: slide, y: 0, scaleX: 1, scaleY: 1, rotate: 0 }]
    });
    row.setProperty('transform', { x: 0, y: 0, translateX: 10, scaleX: 1, scaleY: 1 });
    graph.markDirty(row, DirtyFlags.Paint);
    frame();
    const lift = renderer.takeSurfaceUpdate!(engine)!.lifts![0]!;
    // Where the content puts it, whatever the scroll: the page's camera places that.
    expect(lift).toMatchObject({ surface: 'list', base: { a: 1, d: 1, e: 0, f: 0 } });
    const clear = () => {
      for (const each of canvases) {
        each.calls.length = 0;
      }
    };
    const blue = () =>
      canvases.some(each => each.calls.some(call => call.name === 'set:fillStyle' && call.args[0] === '#00f'));
    clear();
    // A change beside it paints its tiles again: without it.
    rowAt(2).setProperty('backgroundColor', '#ffff00');
    graph.markDirty(rowAt(2), DirtyFlags.Paint);
    frame();
    expect(canvases.some(each => each.calls.some(call => call.args[0] === '#ff0'))).toBe(true);
    expect(blue()).toBe(false);
    // Its motion ends: on the frame the page lets go of it, its tiles have it again.
    clear();
    setMotionLift(row, null);
    row.setProperty('transform', undefined);
    graph.markDirty(row, DirtyFlags.Paint);
    frame();
    expect(renderer.takeSurfaceUpdate!(engine)!.liftsGone).toEqual([lift.id]);
    expect(blue()).toBe(true);
  });

  it('draws where a lift lands a tile at a time, each on a canvas of a tile with its margins, from its pose at rest', () => {
    const row = list.firstChild!.firstChild!.nextSibling!.nextSibling!.nextSibling!;
    row.setProperty('backgroundColor', '#0000ff');
    // More than a fill, which is sent as its color: a picture.
    const dot = graph.createNode('dot', UiNodeType.Box);
    dot.setProperty('width', 20);
    dot.setProperty('height', 20);
    dot.setProperty('backgroundColor', '#ffffff');
    graph.appendChild(row, dot);
    engine.layout(root, constraints);
    frame();
    frame();
    renderer.takeSurfaceUpdate!(engine);
    // Sliding in from 300 pixels to the right, and at rest where it ends: drawn there as it lands.
    const slide = {
      kind: 'tween',
      startedAt: 0,
      delay: 0,
      from: 300,
      to: 0,
      duration: 100,
      easing: 'linear',
      repeat: false
    } as const;
    setMotionLift(row, {
      pivotX: 200,
      pivotY: 25,
      layers: [{ opacity: 1, x: slide, y: 0, scaleX: 1, scaleY: 1, rotate: 0 }]
    });
    // Where its motion starts, as a screen pushed in from the right has it on the frame its landing is drawn.
    row.setProperty('transform', { x: 0, y: 0, translateX: 300, scaleX: 1, scaleY: 1 });
    graph.markDirty(row, DirtyFlags.Paint);
    frame();
    renderer.takeSurfaceUpdate!(engine);
    for (const each of canvases) {
      each.calls.length = 0;
    }
    graph.markDirty(row, DirtyFlags.Paint);
    frame();
    const lift = renderer.takeSurfaceUpdate!(engine)!.lifts![0]!;
    expect(lift.landing).toBeDefined();
    expect(lift.landingTile).toEqual({ x: -8, y: 144, width: 416, height: 64 });
    const sized = (width: number, height: number) =>
      canvases.filter(each => {
        const canvas = (each as unknown as { canvas: { width: number; height: number } }).canvas;
        return canvas.width === width && canvas.height === height;
      });
    const blue = (each: RecordingCanvasContext) =>
      each.calls.some(call => call.name === 'set:fillStyle' && call.args[0] === '#00f');
    // Not on a canvas of its own size, where a canvas's edge cuts its paths elsewhere than a tile's does.
    expect(sized(416, 64).some(blue)).toBe(false);
    // On the grid's three tiles across it, -256 to 0, 0 to 256 and 256 on, one canvas drawn again for each: at rest,
    // though its transform is where it starts, and only what reaches each (the dot not on the last).
    const tiles = sized(264, 264).filter(blue);
    expect(tiles).toHaveLength(1);
    const drawn = tiles[0]!.calls
      .filter(call => call.name === 'fillRect' || (call.name === 'setTransform' && call.args[4] !== 0))
      .map(call => [call.name, call.name === 'fillRect' ? call.args[2] : call.args[4]]);
    expect(drawn).toEqual([
      ['setTransform', 260],
      ['fillRect', 400],
      ['fillRect', 20],
      ['setTransform', 4],
      ['fillRect', 400],
      ['fillRect', 20],
      ['setTransform', -252],
      ['fillRect', 400]
    ]);
    // Copied from between its margins onto the landing, one to one.
    const copies = sized(416, 64)
      .flatMap(each => each.calls)
      .filter(call => call.name === 'drawImage');
    expect(copies.map(call => call.args.slice(1))).toEqual([
      [252, 148, 8, 64],
      [4, 148, 256, 64],
      [4, 148, 152, 64]
    ]);
  });

  it('takes its offset for the camera on every frame of a scroll', () => {
    frame();
    for (let y = 10; y <= 400; y += 10) {
      list.setProperty('scrollY', y);
      graph.markDirty(list, DirtyFlags.Transform);
      frame();
      expect(camera()).toMatchObject({ e: 0, f: -y });
    }
  });

  it('draws none of the canvas again on a frame of a scroll, which the page shows', () => {
    frame();
    frame();
    for (let y = 10; y <= 100; y += 10) {
      list.setProperty('scrollY', y);
      graph.markDirty(list, DirtyFlags.Transform);
      frame();
      expect(renderer.canvasDrawn).toBe(false);
    }
    list.setProperty('backgroundColor', '#0000ff');
    graph.markDirty(list, DirtyFlags.Paint);
    frame();
    expect(renderer.canvasDrawn).toBe(true);
  });

  it('paints again what moved in it on the frame that scrolls it', () => {
    // The page scrolls it: a scroll paints no tile. A row that grows on the frame of a scroll (a paragraph taking
    // a line as the view follows its caret) moves every row under it, and the tiles kept them where they had been.
    const at = new Map<number, { x: number; y: number }>();
    /** The content each tile bitmap of a frame covers, top and bottom, in the content's units. */
    const paintedSpans = (): { top: number; bottom: number }[] =>
      (renderer.takeSurfaceUpdate!(engine)?.layers ?? []).flatMap(layer => {
        if (layer.overlay !== true) {
          return [];
        }
        if (layer.x !== undefined) {
          at.set(layer.id, { x: layer.x, y: layer.y! });
        }
        if (layer.bitmap === undefined) {
          return [];
        }
        const top = at.get(layer.id)!.y + (layer.region?.y ?? 0);
        return [{ top, bottom: top + taken.get(layer.bitmap)!.height }];
      });
    for (let i = 0; i < 6; i++) {
      frame();
      paintedSpans();
    }
    graph.updateProperty('row-1', 'height', 80, DirtyFlags.Layout);
    list.setProperty('scrollY', 20);
    graph.markDirty(list, DirtyFlags.Transform);
    frame();
    const spans = paintedSpans();
    // From the row that grew to the bottom of the view, 300 tall and 20 down: every row there is 30 lower.
    expect(Math.min(...spans.map(span => span.top))).toBeLessThanOrEqual(50);
    expect(Math.max(...spans.map(span => span.bottom))).toBeGreaterThanOrEqual(320);
    expect(engine.recordFor(graph.getNode('row-2')!)!.y).toBe(130);
  });

  function tileRows(): number[] {
    const set = (
      renderer as unknown as {
        surfaceTiles: Map<string, { tiles: Map<string, { iy: number; layerId: number | null }> }>;
      }
    ).surfaceTiles.get('list')!;
    return [...new Set([...set.tiles.values()].filter(tile => tile.layerId !== null).map(tile => tile.iy))].sort(
      (a, b) => a - b
    );
  }

  it('paints a view further down while it holds still, before the page scrolls there', () => {
    frame();
    frame();
    // The view is rows 0 and 1 of tiles 256 tall (0 to 300); a view further is 300 to 600, row 2.
    expect(tileRows()).toEqual([0, 1, 2]);
  });

  it('paints a view up and down from where it was scrolled to, and lets the top go', () => {
    frame();
    list.setProperty('scrollY', 1000);
    graph.markDirty(list, DirtyFlags.Transform);
    frame();
    frame();
    // The view is 1000 to 1300, rows 3 to 5; a view up and down, 700 to 1600, rows 2 to 6. Row 0 is let go only
    // past four rows from that.
    expect(tileRows()).toEqual([0, 1, 2, 3, 4, 5, 6]);
    list.setProperty('scrollY', 1700);
    graph.markDirty(list, DirtyFlags.Transform);
    frame();
    frame();
    // 1400 to 2000 and on, to the content's end at 2000: rows 5 to 7, and none before row 1.
    expect(tileRows()[0]).toBeGreaterThanOrEqual(1);
    expect(tileRows()).toContain(7);
  });

  it('paints ahead while the browser scrolls it, the way it goes, and not while the page moves its camera', () => {
    const scrolledTo = (y: number, leads: boolean): number[] => {
      renderer.surfaceMoving('list', true, leads);
      list.setProperty('scrollY', y);
      graph.markDirty(list, DirtyFlags.Transform);
      frame();
      return tileRows();
    };
    frame();
    frame();
    expect(tileRows()).toEqual([0, 1, 2]);
    // 700 to 1000 is rows 2 and 3; a view further ends at 1300, in row 5.
    expect(scrolledTo(700, false)).not.toContain(5);
    expect(scrolledTo(701, true)).toContain(4);
    expect(scrolledTo(702, true)).toContain(5);
    renderer.surfaceMoving('list', false);
    expect((renderer as unknown as { surfacesLed: Set<string> }).surfacesLed.size).toBe(0);
  });

  it('tells the page the background it sits on, having none of its own', () => {
    root.setProperty('backgroundColor', '#123456');
    frame();
    const update = renderer.takeSurfaceUpdate!(engine);
    expect(update?.surfaces.find(box => box.id === 'list')?.background).toBe('#123456');
  });

  it('tells the page the surface is gone once its box leaves, and drops its tiles', () => {
    frame();
    frame();
    renderer.takeSurfaceUpdate!(engine);
    const tiles = tileRows().length;
    expect(tiles).toBeGreaterThan(0);
    graph.removeNode(list);
    frame();
    const update = renderer.takeSurfaceUpdate!(engine);
    expect(update?.gone).toEqual(['list']);
    expect(update?.drops.length).toBeGreaterThanOrEqual(tiles);
    // Once: the next update says nothing of it.
    frame();
    expect(renderer.takeSurfaceUpdate!(engine)?.gone).toBeUndefined();
  });

  it('is sent the clips that cut it, its own corners and a card it is in', () => {
    // In a card that rounds its corners and is shorter than the list.
    graph.detachNode(list);
    const card = graph.createNode('card', UiNodeType.Column);
    card.setProperty('width', 300);
    card.setProperty('height', 200);
    card.setProperty('overflow', 'hidden');
    card.setProperty('borderRadius', 12);
    graph.appendChild(root, card);
    graph.appendChild(card, list);
    engine.layout(root, constraints);
    frame();
    const box = renderer.takeSurfaceUpdate!(engine)!.surfaces.find(each => each.id === 'list')!;
    expect(box.clips).toEqual([{ x: 0, y: 0, width: 300, height: 200, radius: [12, 12, 12, 12] }]);
  });

  it('is sent no clips where none cuts it', () => {
    frame();
    expect(renderer.takeSurfaceUpdate!(engine)!.surfaces[0]!.clips).toBeUndefined();
  });

  it('sends the order the surfaces are painted in, once, and again when it changes', () => {
    const second = graph.createNode('second', UiNodeType.ScrollView);
    second.setProperty('width', 400);
    second.setProperty('height', 100);
    second.setProperty('surface', 'second');
    list.setProperty('height', 200);
    graph.appendChild(root, second);
    engine.layout(root, constraints);
    frame();
    expect(renderer.takeSurfaceUpdate!(engine)!.order).toEqual(['list', 'second']);
    frame();
    expect(renderer.takeSurfaceUpdate!(engine)?.order).toBeUndefined();
    // Moved before the list in the tree: painted first. (One positioned would be painted over it wherever it is.)
    graph.detachNode(second);
    graph.insertBefore(root, second, list);
    engine.layout(root, constraints);
    frame();
    expect(renderer.takeSurfaceUpdate!(engine)!.order).toEqual(['second', 'list']);
  });

  it('puts a surface raised by zIndex over the one painted after it in the tree', () => {
    const second = graph.createNode('second', UiNodeType.ScrollView);
    second.setProperty('width', 400);
    second.setProperty('height', 100);
    second.setProperty('surface', 'second');
    list.setProperty('height', 200);
    list.setProperty('zIndex', 1);
    graph.appendChild(root, second);
    engine.layout(root, constraints);
    frame();
    expect(renderer.takeSurfaceUpdate!(engine)!.order).toEqual(['second', 'list']);
  });

  it('lets go of a surface of its own once it is not allowed one', () => {
    list.setProperty('surface', true);
    allowOwnSurface(list, true);
    frame();
    const id = renderer.takeSurfaceUpdate!(engine)!.surfaces[0]!.id;
    expect(id).toMatch(/^gesso-surface-/);
    allowOwnSurface(list, false);
    graph.markDirty(list, DirtyFlags.Paint);
    frame();
    expect(renderer.takeSurfaceUpdate!(engine)?.gone).toEqual([id]);
  });
});

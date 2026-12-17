import { afterEach, describe, expect, it, vi } from 'vitest';

import { UiGraph } from '../../graph/UiGraph';
import type { UiNode } from '../../graph/UiNode';
import { UiNodeType } from '../../graph/UiNodeType';
import { DirtyFlags } from '../../graph/DirtyFlags';
import { LayoutEngine } from '../../layout/LayoutEngine';
import { Constraints } from '../../layout/LayoutTypes';
import { CharacterCountTextMeasurer } from '../../layout/TextMeasurer';
import { propertyEffects } from '../../properties/UiPropertyRegistry';
import { UiFrame } from '../../scheduler/UiFrame';
import { callsOf, FakeCanvasHost, RecordingCanvasContext } from '../RenderTestUtils';
import { Canvas2DRenderer } from './Canvas2DRenderer';
import { CanvasSurface, type CanvasHost } from './CanvasSurface';
import type { RasterCache } from './RasterCache';

/**
 * Which kept subtrees `prepareAhead` draws off screen, in what order and
 * where, and what it costs to find that out. `RasterCache.spec.ts` has
 * how one is drawn, band by band, and copied.
 *
 * What it should draw is worked out here the plain way, with a
 * `screenBox` for every node: the renderer shares the way out to the
 * screen between them and looks for nothing until the frames have
 * stopped, and neither may change what is drawn.
 */

const WIDTH = 400;
const HEIGHT = 300;
/** `RASTER_AHEAD_SCREENS` of the longer side. */
const REACH = 4 * WIDTH;
/** `RASTER_AHEAD_QUIET_MS`. */
const QUIET = 250;
const DRAWN_AT = 1000;

interface Picture {
  readonly node: UiNode;
  readonly scale: number;
  readonly x: number;
  readonly y: number;
}

function setUp(build: (graph: UiGraph, root: UiNode) => void) {
  // Held still, so that a machine that stalls between a frame and the search after it is not a quiet spell.
  vi.spyOn(performance, 'now').mockReturnValue(DRAWN_AT);
  const graph = new UiGraph();
  const engine = new LayoutEngine(new CharacterCountTextMeasurer());
  const surface = new CanvasSurface(new FakeCanvasHost(new RecordingCanvasContext({ transform: true })));
  surface.setLogicalSize(WIDTH, HEIGHT, 1);
  const contexts: RecordingCanvasContext[] = [];
  const renderer = new Canvas2DRenderer({
    surface,
    textCache: false,
    scrollLayers: false,
    createLayerCanvas: (width, height) => {
      const context = new RecordingCanvasContext({ transform: true });
      contexts.push(context);
      return { width, height, getContext: () => context } as unknown as CanvasHost;
    }
  });
  const root = graph.createNode('app', UiNodeType.Column);
  build(graph, root);
  const constraints = Constraints.tight(WIDTH, HEIGHT);
  engine.layout(root, constraints);

  let frames = 0;
  const draw = (): void => {
    graph.processEnvironmentDirty();
    const dirty = new Map<UiNode, DirtyFlags>();
    for (const node of graph.getDirtyNodes().take()) {
      dirty.set(node, node.dirtyFlags);
      node.dirtyFlags = DirtyFlags.None;
    }
    const frame = new UiFrame(++frames, 0, dirty);
    engine.layoutForFrame(frame, constraints, root);
    for (const context of contexts) {
      context.calls.length = 0;
    }
    renderer.render(root, {
      layout: engine,
      text: new CharacterCountTextMeasurer(),
      now: 0,
      changes: { frame, geometryVersion: engine.geometryVersion }
    });
  };
  draw();

  const rasters = (renderer as unknown as { rasters: RasterCache }).rasters;
  const pictures: Picture[] = [];
  const prepareInBands = rasters.prepareInBands.bind(rasters);
  vi.spyOn(rasters, 'prepareInBands').mockImplementation((node, rec, scale, x, y, ...rest) => {
    pictures.push({ node, scale, x, y });
    return prepareInBands(node, rec, scale, x, y, ...rest);
  });
  const lookups = [vi.spyOn(engine, 'screenBox'), vi.spyOn(engine, 'screenBoxVia'), vi.spyOn(engine, 'visibleBox')];

  return {
    graph,
    engine,
    rasters,
    root,
    draw,
    set(node: UiNode, property: string, value: unknown): void {
      node.setProperty(property, value);
      graph.markDirty(node, propertyEffects(property));
    },
    /** One turn of the search: while frames are being drawn, or once they have stopped. */
    turn(when: 'moving' | 'quiet'): boolean | number {
      return renderer.prepareAhead(engine, Infinity, () => DRAWN_AT + (when === 'quiet' ? QUIET : QUIET - 1));
    },
    /** What the last turns drew, in order. */
    takePictures: (): Picture[] => pictures.splice(0),
    /** How often the engine was asked where a node is since this was last asked. */
    takeLookups(): number {
      const count = lookups.reduce((sum, spy) => sum + spy.mock.calls.length, 0);
      lookups.forEach(spy => spy.mockClear());
      return count;
    },
    /** Fills drawn into kept canvases by the last frame, but for the pixel that marks one as keeping its pixels. */
    keptFills: () =>
      contexts.reduce(
        (sum, context) =>
          sum + callsOf(context, 'fillRect').filter(({ args }) => !(args[2] === 1 && args[3] === 1)).length,
        0
      ),
    distance(node: UiNode): number {
      const box = engine.screenBox(node);
      return Math.max(0, -(box.x + box.width), box.x - WIDTH, -(box.y + box.height), box.y - HEIGHT);
    }
  };
}
type Scene = ReturnType<typeof setUp>;

function nodeIn(
  graph: UiGraph,
  parent: UiNode,
  id: string,
  type: UiNodeType,
  properties: Record<string, unknown>
): UiNode {
  const node = graph.createNode(id, type);
  for (const [name, value] of Object.entries(properties)) {
    node.setProperty(name, value);
  }
  graph.appendChild(parent, node);
  return node;
}

const picture = (left: number, top: number, more: Record<string, unknown> = {}): Record<string, unknown> => ({
  position: 'absolute',
  left,
  top,
  width: 40,
  height: 30,
  backgroundColor: '#336699',
  rasterize: true,
  ...more
});
const moved = (translateX: number, translateY: number, scale = 1, rotation = 0) => ({
  x: 0,
  y: 0,
  translateX,
  translateY,
  scaleX: scale,
  scaleY: scale,
  rotation
});

/** A board of pictures at these places, under a camera. */
function boardOf(places: readonly Record<string, unknown>[], camera: unknown = moved(0, 0)) {
  let board!: UiNode;
  const nodes: UiNode[] = [];
  const scene = setUp((graph, root) => {
    board = nodeIn(graph, root, 'board', UiNodeType.Box, { width: WIDTH, height: HEIGHT, transform: camera });
    places.forEach((place, i) => nodes.push(nodeIn(graph, board, `picture${i}`, UiNodeType.Box, place)));
  });
  return { ...scene, board, nodes };
}

/** What is to be drawn ahead, found the plain way, with how far off each is. */
function wanted(scene: Scene): { node: UiNode; distance: number; scale: number; x: number; y: number }[] {
  const found = [];
  for (const node of scene.engine.allRasterizedNodes()) {
    const rec = scene.engine.recordFor(node)!;
    if (
      node.properties.get('transform') !== undefined ||
      node.properties.get('keepPicture') === true ||
      scene.rasters.has(node) ||
      !(rec.width > 0 && rec.height > 0)
    ) {
      continue;
    }
    const distance = scene.distance(node);
    if (distance > 0 && distance <= REACH) {
      const box = scene.engine.screenBox(node);
      const most = Math.sqrt((WIDTH * HEIGHT) / 16 / (rec.width * rec.height));
      found.push({ node, distance, scale: Math.min(box.width / rec.width, most), x: box.x, y: box.y });
    }
  }
  return found.sort((a, b) => a.distance - b.distance);
}

function expectDrawsWanted(scene: Scene, label: string): number {
  const expected = wanted(scene);
  scene.takePictures();
  expect(scene.turn('quiet'), label).toBe(false);
  const drawn = scene.takePictures();
  expect(
    drawn.map(({ node }) => node.id),
    label
  ).toEqual(expected.map(({ node }) => node.id));
  drawn.forEach((one, i) => {
    expect(one.scale, label).toBeCloseTo(expected[i]!.scale, 9);
    expect(one.x, label).toBeCloseTo(expected[i]!.x, 7);
    expect(one.y, label).toBeCloseTo(expected[i]!.y, 7);
  });
  return drawn.length;
}

afterEach(() => {
  vi.restoreAllMocks();
});

describe('kept subtrees drawn ahead: while frames are being drawn', () => {
  it('asks to come back once it is quiet, without finding where one of them is', () => {
    const scene = boardOf(Array.from({ length: 50 }, (_, i) => picture(500 + 60 * i, 0)));
    for (let step = 1; step <= 5; step++) {
      scene.set(scene.board, 'transform', moved(-step, 0));
      scene.draw();
      scene.takeLookups();
      const again = scene.turn('moving');
      expect(scene.takeLookups()).toBe(0);
      expect(again).toBe(DRAWN_AT + QUIET);
    }
    expect(scene.takePictures()).toEqual([]);
  });

  it('has nothing to come back for when every one is kept', () => {
    const scene = boardOf([picture(10, 10), picture(500, 0)]);
    scene.turn('quiet');
    scene.set(scene.board, 'transform', moved(-5, 0));
    scene.draw();
    expect(scene.turn('moving')).toBe(false);
  });

  it('has nothing to come back for when none of them may be drawn ahead', () => {
    const scene = boardOf([
      picture(500, 0, { transform: moved(1, 0) }),
      picture(500, 50, { keepPicture: true }),
      picture(500, 100, { height: 0 })
    ]);
    expect(scene.turn('moving')).toBe(false);
    expect(scene.turn('quiet')).toBe(false);
    expect(scene.takePictures()).toEqual([]);
  });

  it('comes back once for those out of reach, then is done', () => {
    const scene = boardOf([picture(WIDTH + REACH + 100, 0)]);
    expect(typeof scene.turn('moving')).toBe('number');
    expect(scene.turn('quiet')).toBe(false);
    expect(scene.takePictures()).toEqual([]);
  });
});

describe('kept subtrees drawn ahead: once it is quiet', () => {
  it('walks out through their ancestors once for all of them', () => {
    const scene = boardOf(
      Array.from({ length: 50 }, (_, i) => picture(500 + 20 * i, 0)),
      moved(0, 0, 0.5)
    );
    const wayOut = vi.spyOn(scene.engine as unknown as { wayOut(...args: unknown[]): unknown }, 'wayOut');
    const asked = vi.mocked(scene.engine.screenBox);
    asked.mockClear();
    scene.turn('quiet');
    expect(scene.takePictures().length).toBeGreaterThan(0);
    expect(asked).not.toHaveBeenCalled();
    // Every one asks for its board's way out, all from the same map.
    expect(new Set(wayOut.mock.calls.map(([, ways]) => ways)).size).toBe(1);
  });

  it('leaves one that touches the edge to the next frame, and takes the last within reach', () => {
    for (const scale of [1, 0.5]) {
      const at = (x: number) => picture(x / scale, 0);
      const scene = boardOf(
        [at(WIDTH), at(WIDTH + 1), at(WIDTH + REACH), at(WIDTH + REACH + 1), at(-40 * scale), at(-40 * scale - 1)],
        moved(0, 0, scale)
      );
      scene.turn('quiet');
      expect(
        scene.takePictures().map(({ node }) => node.id),
        `at ${scale}`
      ).toEqual(['picture1', 'picture5', 'picture2']);
    }
  });

  it('copies one it drew ahead under a zoom, rather than draw it again', () => {
    // Scales no binary fraction holds, so the box's width and the frame's transform round apart.
    for (const scale of [0.37, 0.7, 1.1]) {
      const scene = boardOf([picture(1300, 33)], moved(3.3, 1.7, scale));
      scene.turn('quiet');
      expect(scene.takePictures()).toHaveLength(1);
      scene.set(scene.board, 'transform', moved(3.3 - 1200 * scale, 1.7, scale));
      scene.draw();
      expect(scene.distance(scene.nodes[0]!)).toBe(0);
      expect(scene.keptFills(), `at ${scale}`).toBe(0);
    }
  });

  it('draws what a plain search finds, nearest first, over random boards, cameras and scrolls', () => {
    let drawn = 0;
    for (let seed = 1; seed <= 150; seed++) {
      const { scene, move } = randomScene(seed);
      drawn += expectDrawsWanted(scene, `seed ${seed}`);
      for (let step = 1; step <= 3; step++) {
        move();
        scene.draw();
        scene.takeLookups();
        scene.turn('moving');
        expect(scene.takeLookups(), `seed ${seed}, step ${step}`).toBe(0);
        drawn += expectDrawsWanted(scene, `seed ${seed}, step ${step}`);
      }
    }
    // A search that finds nothing proves nothing.
    expect(drawn).toBeGreaterThan(1000);
  });
});

/** A board in a scroller, part of it in groups under transforms of their own and one held by `sticky`. */
function randomScene(seed: number): { scene: Scene; move: () => void } {
  let state = seed;
  const random = (): number => {
    state = (state + 0x6d2b79f5) | 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  const between = (low: number, high: number): number => low + random() * (high - low);
  const camera = () =>
    moved(between(-1500, 1500), between(-1500, 1500), between(0.1, 2), random() < 0.2 ? between(-1, 1) : 0);
  let board!: UiNode;
  let scroller!: UiNode;
  const scene = setUp((graph, root) => {
    scroller = nodeIn(graph, root, 'scroller', UiNodeType.ScrollView, { width: WIDTH, height: HEIGHT });
    const page = nodeIn(graph, scroller, 'page', UiNodeType.Column, { height: 2000, flexShrink: 0 });
    const held = nodeIn(graph, page, 'held', UiNodeType.Box, { position: 'sticky', top: 0, width: 50, height: 20 });
    nodeIn(graph, held, 'heldPicture', UiNodeType.Box, picture(between(-900, 900), between(-900, 900)));
    board = nodeIn(graph, page, 'board', UiNodeType.Box, {
      width: 300,
      height: 300,
      ...(random() < 0.8 ? { transform: camera() } : {})
    });
    for (let i = 0; i < 25; i++) {
      const parent =
        random() < 0.4
          ? nodeIn(graph, board, `group${i}`, UiNodeType.Box, {
              position: 'absolute',
              left: between(-500, 500),
              top: between(-500, 500),
              width: 100,
              height: 100,
              ...(random() < 0.5 ? { transform: camera() } : {})
            })
          : board;
      nodeIn(
        graph,
        parent,
        `picture${i}`,
        UiNodeType.Box,
        picture(between(-3000, 3000), between(-3000, 3000), {
          width: between(5, 200),
          height: random() < 0.05 ? 0 : between(5, 200),
          ...(random() < 0.1 ? { transform: camera() } : {}),
          ...(random() < 0.1 ? { keepPicture: true } : {})
        })
      );
    }
  });
  return {
    scene,
    move: () => {
      if (random() < 0.3) {
        scene.set(scroller, 'scrollY', between(0, 1500));
      } else {
        scene.set(board, 'transform', camera());
      }
    }
  };
}

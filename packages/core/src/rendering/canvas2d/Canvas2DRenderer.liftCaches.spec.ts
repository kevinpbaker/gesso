import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { DirtyFlags } from '../../graph/DirtyFlags';
import { UiGraph } from '../../graph/UiGraph';
import { UiNodeType } from '../../graph/UiNodeType';
import type { UiNode } from '../../graph/UiNode';
import { LayoutEngine } from '../../layout/LayoutEngine';
import { Constraints } from '../../layout/LayoutTypes';
import { CharacterCountTextMeasurer } from '../../layout/TextMeasurer';
import { UiFrame } from '../../scheduler/UiFrame';
import { setMotionLift, type MotionLift } from '../MotionLift';
import { FakeCanvasHost, RecordingCanvasContext } from '../RenderTestUtils';
import type { SurfaceFrameUpdate } from '../SurfaceLayers';
import { Canvas2DRenderer } from './Canvas2DRenderer';
import { CanvasSurface } from './CanvasSurface';
import { SCROLL_LAYER_SETTLE_FRAMES } from './ScrollLayers';

const LIFT: MotionLift = {
  pivotX: 200,
  pivotY: 25,
  layers: [
    {
      opacity: 1,
      x: {
        kind: 'tween',
        startedAt: 1000,
        delay: 0,
        from: 0,
        to: 40,
        duration: 150,
        easing: 'linear',
        repeat: false
      },
      y: 0,
      scaleX: 1,
      scaleY: 1,
      rotate: 0
    }
  ]
};

/** What the moving node paints, and nothing else does. */
const MOVING = '1234ab';

/** Where the moving node and a neighbour that changes beside it sit: what keeps pixels, and how it is kept. */
interface Cache {
  readonly name: string;
  readonly liveDisplayLists?: boolean;
  /** Painted without the clips and fades of what holds it, as a live subtree is: its lift is sent without them. */
  readonly alone?: true;
  /** Puts \`holder\` under \`root\`, in the cache. */
  readonly build: (graph: UiGraph, root: UiNode, holder: UiNode) => void;
  /** Draws until the cache keeps what it is for. */
  readonly warm: (step: Step) => void;
  /** A frame that has the cache drawn again around the moving node, which is still lifted. */
  readonly poke: (step: Step) => void;
}

interface Step {
  readonly graph: UiGraph;
  readonly renderer: Canvas2DRenderer;
  readonly holder: UiNode;
  readonly neighbour: UiNode;
  frame(): void;
}

function scrollView(graph: UiGraph, root: UiNode, holder: UiNode, surface: string | null): UiNode {
  const view = graph.createNode('view', UiNodeType.ScrollView);
  view.setProperty('width', 400);
  view.setProperty('height', 300);
  if (surface !== null) {
    view.setProperty('surface', surface);
    holder.setProperty('surfaceContent', true);
  }
  graph.appendChild(view, holder);
  graph.appendChild(root, view);
  return view;
}

function scrollBy(step: Step, by: number): void {
  const view = step.holder.parent!;
  view.setProperty('scrollY', ((view.properties.get('scrollY') as number | undefined) ?? 0) + by);
  step.graph.markDirty(view, DirtyFlags.Transform);
  step.frame();
}

/** Paints the neighbour another colour: what holds it draws again, around the moving node. */
function repaintNeighbour(step: Step): void {
  const was = step.neighbour.properties.get('backgroundColor');
  step.neighbour.setProperty('backgroundColor', was === '#ffff00' ? '#00ffff' : '#ffff00');
  step.graph.markDirty(step.neighbour, DirtyFlags.Paint);
  step.frame();
}

/**
 * A box marked \`rasterize\` between \`holder\` and the rows, clipped to
 * \`height\` when given: kept pixels on the frame are at most its size.
 */
function rasterized(graph: UiGraph, holder: UiNode, height?: number): void {
  const kept = graph.createNode('kept', UiNodeType.Column);
  kept.setProperty('width', 400);
  if (height !== undefined) {
    kept.setProperty('height', height);
    kept.setProperty('overflow', 'hidden');
  }
  kept.setProperty('rasterize', true);
  while (holder.firstChild !== null) {
    const child = holder.firstChild;
    graph.detachNode(child);
    graph.appendChild(kept, child);
  }
  graph.appendChild(holder, kept);
}

/** Draws until the \`rasterize\` node holds kept pixels. */
function keptAfterWarming(step: Step): void {
  const kept = step.holder.firstChild!;
  const rasters = (step.renderer as unknown as { rasters: { keptFor(node: UiNode): unknown } }).rasters;
  for (let at = 0; at < 4 && rasters.keptFor(kept) === undefined; at++) {
    step.graph.markDirty(kept, DirtyFlags.Paint);
    step.frame();
  }
  expect(rasters.keptFor(kept)).toBeDefined();
}

const CACHES: readonly Cache[] = [
  {
    name: 'a frame drawn in parts (dirty rectangles)',
    build: (graph, root, holder) => graph.appendChild(root, holder),
    warm: step => step.frame(),
    poke: repaintNeighbour
  },
  {
    name: "a rasterize node's kept pixels on the frame",
    build: (graph, root, holder) => {
      rasterized(graph, holder, 280);
      graph.appendChild(root, holder);
    },
    warm: keptAfterWarming,
    poke: repaintNeighbour
  },
  {
    name: "a scroll layer of this thread's, scrolled while the node moves",
    build: (graph, root, holder) => {
      scrollView(graph, root, holder, null);
    },
    warm: step => {
      for (let at = 0; at <= SCROLL_LAYER_SETTLE_FRAMES; at++) {
        scrollBy(step, 2);
      }
      expect(step.renderer.scrollLayerStats.built).toBeGreaterThan(0);
    },
    poke: step => scrollBy(step, 2)
  },
  {
    name: "a surface's tiles",
    build: (graph, root, holder) => {
      scrollView(graph, root, holder, 'list');
    },
    warm: step => step.frame(),
    poke: repaintNeighbour
  },
  {
    name: "a rasterize node's layer in a surface",
    build: (graph, root, holder) => {
      rasterized(graph, holder);
      scrollView(graph, root, holder, 'list');
    },
    warm: keptAfterWarming,
    poke: repaintNeighbour
  },
  {
    // Painted in its own lists, which the frame's walk passes over but for the way down to what moves in it.
    name: "a surface's live display list",
    liveDisplayLists: true,
    alone: true,
    build: (graph, root, holder) => {
      live(graph, holder);
      scrollView(graph, root, holder, 'list');
    },
    warm: step => step.frame(),
    poke: repaintNeighbour
  },
  {
    name: "a surface's live tiles",
    liveDisplayLists: false,
    alone: true,
    build: (graph, root, holder) => {
      live(graph, holder);
      scrollView(graph, root, holder, 'list');
    },
    warm: step => step.frame(),
    poke: repaintNeighbour
  }
];

/** A \`surfaceLive\` column between \`holder\` and the rows, under a clip and a fade that its lists leave out. */
function live(graph: UiGraph, holder: UiNode): void {
  const column = graph.createNode('live', UiNodeType.Column);
  column.setProperty('width', 400);
  column.setProperty('surfaceLive', true);
  while (holder.firstChild !== null) {
    const child = holder.firstChild;
    graph.detachNode(child);
    graph.appendChild(column, child);
  }
  const faded = graph.createNode('faded', UiNodeType.Column);
  faded.setProperty('width', 400);
  faded.setProperty('overflow', 'hidden');
  faded.setProperty('opacity', 0.5);
  graph.appendChild(faded, column);
  graph.appendChild(holder, faded);
}

/**
 * Every cache of pixels or paint the renderer keeps across frames, each
 * with a node in it lifted to the page (\`setMotionLift\`): lifted on the
 * frame it starts, in nothing the renderer keeps while it moves, whatever
 * is drawn again around it, and drawn again in it once put back, with no
 * lift refused (\`takeLiftRefusals\`). A cache that kept the node instead
 * showed it twice, or froze it whenever the thread was busy.
 */
describe.each(CACHES)('a node lifted to the page from $name', cache => {
  let graph: UiGraph;
  let engine: LayoutEngine;
  let renderer: Canvas2DRenderer;
  let root: UiNode;
  let moving: UiNode;
  let step: Step;
  let canvases: RecordingCanvasContext[];
  let frameId: number;
  let update: SurfaceFrameUpdate | null;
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
          return {};
        }
      }
    );
    graph = new UiGraph();
    engine = new LayoutEngine(new CharacterCountTextMeasurer());
    graph.setNodeRemovedListener((node, parent) => engine.detachNode(node, parent));
    const main = new RecordingCanvasContext({ transform: true });
    canvases.push(main);
    const surface = new CanvasSurface(new FakeCanvasHost(main));
    surface.setLogicalSize(400, 300, 1);
    renderer = new Canvas2DRenderer({
      surface,
      textCache: false,
      scrollLayers: true,
      liveDisplayLists: cache.liveDisplayLists ?? false
    });
    frameId = 1;
    root = graph.createNode('app', UiNodeType.Column);
    root.setProperty('width', 400);
    root.setProperty('height', 300);
    const holder = graph.createNode('holder', UiNodeType.Column);
    holder.setProperty('width', 400);
    let neighbour!: UiNode;
    for (let at = 0; at < 40; at++) {
      const row = graph.createNode(`row-${at}`, UiNodeType.Box);
      row.setProperty('width', 400);
      row.setProperty('height', 50);
      row.setProperty('backgroundColor', at % 2 === 0 ? '#ff0000' : '#00ff00');
      graph.appendChild(holder, row);
      if (at === 1) {
        neighbour = row;
      }
      if (at === 2) {
        moving = row;
        row.setProperty('backgroundColor', `#${MOVING}`);
        // More than one colour, so it goes as a picture rather than a fill.
        const label = graph.createNode('label', UiNodeType.Box);
        label.setProperty('width', 20);
        label.setProperty('height', 10);
        label.setProperty('backgroundColor', '#ffffff');
        graph.appendChild(row, label);
      }
    }
    cache.build(graph, root, holder);
    engine.layout(root, constraints);
    step = {
      graph,
      renderer,
      holder,
      neighbour,
      frame: () => {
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
        update = renderer.takeSurfaceUpdate!(engine);
      }
    };
    cache.warm(step);
    renderer.takeLiftRefusals();
  });

  afterEach(() => {
    setMotionLift(moving, null);
    vi.unstubAllGlobals();
  });

  /** How many canvases, display lists sent and lifts sent as lists painted the moving node since \`clear\`. */
  function paintedMoving(): number {
    const canvasesPainting = canvases.filter(context =>
      context.calls.some(call => call.name === 'set:fillStyle' && String(call.args[0]).toLowerCase().includes(MOVING))
    ).length;
    const listed = (sent: unknown): number => (JSON.stringify(sent ?? []).includes(MOVING) ? 1 : 0);
    return canvasesPainting + listed(update?.lists) + listed(update?.lifts?.map(lift => lift.ops ?? []));
  }

  function clear(): void {
    for (const context of canvases) {
      context.calls.length = 0;
    }
  }

  it('is lifted on the frame it starts, kept in nothing while it moves, and kept again once put back', () => {
    clear();
    // As MotionLifts does: lifted, and marked so the frame takes it off the canvas.
    setMotionLift(moving, LIFT);
    graph.markDirty(moving, DirtyFlags.Paint);
    step.frame();
    expect(update?.lifts).toHaveLength(1);
    const id = update!.lifts![0]!.id;
    if (cache.alone === true) {
      expect(update!.lifts![0]!.opacity).toBe(1);
      expect(update!.lifts![0]!.clips).toBeUndefined();
    }
    // In a live subtree shown as lists, as a list of its own, which the page draws as it draws those.
    expect(update!.lifts![0]!.list).toBe(cache.liveDisplayLists === true ? true : undefined);
    expect(update!.lifts![0]!.ops !== undefined).toBe(cache.liveDisplayLists === true);
    // Once only: the picture the page moves.
    expect(paintedMoving()).toBe(1);
    expect(renderer.takeLiftRefusals()).toEqual({});

    for (let poked = 0; poked < 4; poked++) {
      clear();
      cache.poke(step);
      expect(paintedMoving()).toBe(0);
      expect(update?.liftsGone ?? []).toEqual([]);
      expect(renderer.takeLiftRefusals()).toEqual({});
    }

    clear();
    setMotionLift(moving, null);
    graph.markDirty(moving, DirtyFlags.Paint);
    step.frame();
    expect(update?.liftsGone).toEqual([id]);
    expect(paintedMoving()).toBeGreaterThan(0);
    expect(renderer.takeLiftRefusals()).toEqual({});
  });
});

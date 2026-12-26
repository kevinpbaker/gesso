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
import { setMotionLift } from '../MotionLift';
import { callArgs, callsOf, FakeCanvasHost, RecordingCanvasContext } from '../RenderTestUtils';
import { Canvas2DRenderer } from './Canvas2DRenderer';
import { CanvasSurface } from './CanvasSurface';
import type { CanvasHost } from './CanvasSurface';
import { SCROLL_LAYER_REST_MS, SCROLL_LAYER_SETTLE_FRAMES } from './ScrollLayers';

/**
 * A recording context that also keeps its transform, as a real one
 * does. Scroll layers are placed by reading it, and the shared double
 * has none by default, which is what keeps every other spec on the
 * direct path.
 */
class TransformingContext extends RecordingCanvasContext {
  constructor() {
    super({ transform: true });
  }
}

interface FakeLayer extends CanvasHost {
  readonly context: TransformingContext;
  /** The settings each \`getContext\` was asked with. */
  readonly asked: unknown[];
}

/**
 * Scroll layer behaviour, asserted as counts of layers built, shifted
 * and dropped and of what was drawn where — never as time. The two
 * questions that matter: does a frame that only scrolled paint only
 * the strip it exposed, and does every other frame fall back to a
 * direct draw, which is always right.
 */
describe('scroll layers', () => {
  const ROWS = 12;
  const ROW = 30;
  let graph: UiGraph;
  let engine: LayoutEngine;
  let context: TransformingContext;
  let surface: CanvasSurface;
  let renderer: Canvas2DRenderer;
  let layers: FakeLayer[];
  let frameId: number;
  let root: UiNode;
  let scroll: UiNode;
  let rows: UiNode[];
  let wrapper: UiNode | null;
  const constraints = Constraints.tight(400, 300);

  function setup(
    options: {
      dpr?: number;
      scrollLayers?: boolean;
      left?: number;
      settle?: number;
      wrap?: boolean;
      overscan?: number;
      faded?: boolean;
      onCpu?: boolean;
    } = {}
  ): void {
    graph = new UiGraph();
    const measurer = new CharacterCountTextMeasurer();
    engine = new LayoutEngine(measurer);
    context = new TransformingContext();
    surface = new CanvasSurface(new FakeCanvasHost(context), { onCpu: options.onCpu });
    surface.setLogicalSize(400, 300, options.dpr ?? 1);
    layers = [];
    renderer = new Canvas2DRenderer({
      surface,
      scrollLayers: options.scrollLayers,
      // Text drawn directly, so every canvas made here is a layer's.
      textCache: false,
      // These specs are about what a layer does once it exists; when to
      // build one is the settle spec's, at the default.
      scrollLayerSettleFrames: options.settle ?? 1,
      // No bands, so a layer is its viewport; the bands are their own
      // describe's.
      scrollLayerOverscan: options.overscan ?? 0,
      createLayerCanvas: (width, height) => {
        const layerContext = new TransformingContext();
        const asked: unknown[] = [];
        const layer: FakeLayer = {
          width,
          height,
          context: layerContext,
          asked,
          getContext: (_id, settings) => {
            asked.push(settings);
            return layerContext as unknown as OffscreenCanvasRenderingContext2D;
          }
        };
        layers.push(layer);
        return layer;
      }
    });
    frameId = 1;

    root = graph.createNode('app', UiNodeType.Column);
    root.setProperty('padding', options.left ?? 0);
    scroll = graph.createNode('scroll', UiNodeType.ScrollView);
    scroll.setProperty('width', 200);
    scroll.setProperty('height', 100);
    scroll.setProperty('backgroundColor', '#fff');
    graph.appendChild(root, scroll);
    // As a lazy grid's Grid does: one child holding every row, as tall
    // as all of them whichever are mounted.
    wrapper = null;
    if (options.wrap === true) {
      wrapper = graph.createNode('wrapper', UiNodeType.Column);
      wrapper.setProperty('height', 600);
      wrapper.setProperty('flexShrink', 0);
      graph.appendChild(scroll, wrapper);
    }
    rows = [];
    for (let i = 0; i < ROWS; i++) {
      const row = graph.createNode(`row${i}`, UiNodeType.Box);
      row.setProperty('height', ROW);
      row.setProperty('flexShrink', 0);
      row.setProperty('backgroundColor', `#${(i + 1).toString(16).padStart(6, '0')}`);
      if (options.faded === true) {
        // Two draws, its fill and its child's: an opacity group.
        row.setProperty('opacity', 0.5);
        const mark = graph.createNode(`mark${i}`, UiNodeType.Box);
        mark.setProperty('width', 20);
        mark.setProperty('height', 10);
        mark.setProperty('backgroundColor', '#ff0000');
        graph.appendChild(row, mark);
      }
      graph.appendChild(wrapper ?? scroll, row);
      rows.push(row);
    }
    engine.layout(root, constraints);
    drain();
  }

  /** A property write as a binding makes one: the value, and the dirt it implies. */
  function set(node: UiNode, property: string, value: unknown): void {
    node.setProperty(property, value);
    graph.markDirty(node, propertyEffects(property));
  }

  function drain(): UiFrame {
    // As the runtime does before collecting: an inherited value set on a
    // node is passed down, marking the descendants that read it.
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
    for (const layer of layers) {
      layer.context.calls.length = 0;
    }
    renderer.resetScrollLayerStats();
    renderer.render(root, {
      layout: engine,
      text: new CharacterCountTextMeasurer(),
      now: options.now ?? Number.MAX_SAFE_INTEGER,
      changes: options.vouch === false ? undefined : { frame: collected, geometryVersion: engine.geometryVersion }
    });
  }

  function scrollTo(y: number): void {
    set(scroll, 'scrollY', y);
    frame();
  }

  /** Row fills drawn straight onto the frame, the background excluded. */
  function directRowFills(): unknown[][] {
    return callArgs(context, 'fillRect').filter(args => (args as number[])[2] === 200 && (args as number[])[3] === ROW);
  }

  function composites(): unknown[][] {
    return callArgs(context, 'drawImage').filter(args => layers.some(layer => layer === args[0]));
  }

  beforeEach(() => setup());

  it('draws directly until a container scrolls, then builds one layer and copies it onto the frame', () => {
    frame();
    expect(renderer.scrollLayerStats.built).toBe(0);
    expect(directRowFills().length).toBe(4);

    scrollTo(10);
    expect(renderer.scrollLayerStats.built).toBe(1);
    expect(layers.length).toBe(2);
    expect(directRowFills()).toEqual([]);
    expect(composites()).toEqual([[layers[0], 0, 0, 200, 100]]);
    // Rows 0..3 cover 10..110 of the content; the layer drew all four.
    expect(callsOf(layers[0].context, 'fillRect').length).toBe(4);
  });

  it('builds a layer only once a container has scrolled quietly for a few frames running', () => {
    setup({ settle: SCROLL_LAYER_SETTLE_FRAMES });
    frame();
    for (let step = 1; step < SCROLL_LAYER_SETTLE_FRAMES; step++) {
      scrollTo(step * 2);
      expect(renderer.scrollLayerStats.built).toBe(0);
      expect(directRowFills().length).toBeGreaterThan(0);
    }
    scrollTo(SCROLL_LAYER_SETTLE_FRAMES * 2);
    expect(renderer.scrollLayerStats.built).toBe(1);
  });

  it('starts the count again on a frame that draws the container without a scroll', () => {
    // Mockz's Play stage scrolled once a push and was drawn on every frame
    // between; counted across them, the third push built a layer while its
    // screens moved.
    setup({ settle: SCROLL_LAYER_SETTLE_FRAMES });
    frame();
    for (let push = 1; push <= SCROLL_LAYER_SETTLE_FRAMES + 1; push++) {
      scrollTo(push * 2);
      expect(renderer.scrollLayerStats.built).toBe(0);
      set(rows[1], 'backgroundColor', push % 2 === 0 ? '#abcdef' : '#fedcba');
      frame();
    }
  });

  it('refuses a layer whose walk meets a node the page would play, so the next frame lifts it', () => {
    setMotionLift(rows[1], { pivotX: 100, pivotY: 15, layers: [] });
    scrollTo(10);
    const stats = renderer.scrollLayerStats;
    expect(stats.built).toBe(1);
    expect(stats.dropped).toBe(1);

    scrollTo(20);
    expect(renderer.scrollLayerStats.built).toBe(0);
    expect(composites()).toEqual([]);
    setMotionLift(rows[1], null);
  });

  it('draws its layer on the GPU, as the frame it is copied to is drawn', () => {
    // On the processor (\`OFFSCREEN_RASTER\`), every rounded edge in it was smoothed a little differently from the
    // frame's: up to 84 levels on 370 pixels of a scrolling device frame.
    setup();
    frame();
    scrollTo(10);
    expect(renderer.scrollLayerStats.built).toBe(1);
    expect(layers.length).toBeGreaterThan(0);
    for (const layer of layers) {
      expect(layer.asked).toEqual([undefined]);
    }
  });

  it('draws its layer on the processor where the frame is drawn there', () => {
    setup({ onCpu: true });
    frame();
    scrollTo(10);
    expect(renderer.scrollLayerStats.built).toBe(1);
    expect(layers.map(layer => layer.asked)).toEqual(layers.map(() => [{ willReadFrequently: true }]));
  });

  it('refuses a standing layer before its walk when a node in it is lifted this frame', () => {
    scrollTo(10);
    expect(renderer.scrollLayerStats.built).toBe(1);
    renderer.takeLiftRefusals();
    // As MotionLifts does: the node lifted, and marked so the frame takes it off the canvas.
    setMotionLift(rows[1], { pivotX: 100, pivotY: 15, layers: [] });
    graph.markDirty(rows[1], DirtyFlags.Paint);
    scrollTo(20);
    // Drawn directly and lifted on this frame, not drawn once in the layer and lifted on the next.
    expect(renderer.takeLiftRefusals()).toEqual({});
    expect(composites()).toEqual([]);
    setMotionLift(rows[1], null);
  });

  describe('built ahead of the first scroll', () => {
    it('is built between frames, and the first scroll copies it and paints only its strip', () => {
      setup({ settle: SCROLL_LAYER_SETTLE_FRAMES });
      frame();
      expect(layers.length).toBe(0);

      renderer.prepareAhead(engine, Infinity);
      expect(layers.length).toBe(2);
      // Rows 0..3 cover the viewport; the layer drew all four.
      expect(callsOf(layers[0]!.context, 'fillRect').length).toBe(4);

      scrollTo(10);
      const stats = renderer.scrollLayerStats;
      expect(stats.built).toBe(0);
      expect(stats.shifted).toBe(1);
      expect(stats.composited).toBe(1);
      expect(directRowFills()).toEqual([]);
    });

    it('is built for every container that can scroll, largest first', () => {
      setup({ settle: SCROLL_LAYER_SETTLE_FRAMES });
      const side = graph.createNode('side', UiNodeType.ScrollView);
      side.setProperty('width', 100);
      side.setProperty('height', 60);
      for (let i = 0; i < 4; i++) {
        const row = graph.createNode(`side${i}`, UiNodeType.Box);
        row.setProperty('height', ROW);
        row.setProperty('flexShrink', 0);
        graph.appendChild(side, row);
      }
      graph.appendChild(root, side);
      engine.layout(root, constraints);
      frame();
      renderer.prepareAhead(engine, Infinity);
      expect(layers.map(layer => [layer.width, layer.height])).toEqual([
        [200, 100],
        [200, 100],
        [100, 60],
        [100, 60]
      ]);
    });

    it('is kept by a frame that changed nothing in it, and copied there', () => {
      setup({ settle: SCROLL_LAYER_SETTLE_FRAMES });
      frame();
      renderer.prepareAhead(engine, Infinity);
      frame();
      expect(renderer.scrollLayerStats.dropped).toBe(0);
      scrollTo(10);
      expect(renderer.scrollLayerStats.built).toBe(0);
      expect(directRowFills()).toEqual([]);
    });

    it('is not built for a container with nothing to scroll', () => {
      setup({ settle: SCROLL_LAYER_SETTLE_FRAMES });
      for (const row of rows) {
        set(row, 'height', 5);
      }
      frame();
      renderer.prepareAhead(engine, Infinity);
      expect(layers.length).toBe(0);
    });

    it('is built again after one is dropped unused, but not after three, until a scroll has used a layer there', () => {
      setup({ settle: SCROLL_LAYER_SETTLE_FRAMES });
      frame();
      // Each dropped before any scroll by a frame that cannot vouch for
      // its changes; the next frame draws the container directly again.
      for (let tried = 1; tried <= 3; tried++) {
        renderer.prepareAhead(engine, Infinity);
        expect(layers.length).toBe(2 * tried);
        frame({ vouch: false });
        expect(renderer.scrollLayerStats.dropped).toBe(1);
        frame();
      }
      renderer.prepareAhead(engine, Infinity);
      expect(layers.length).toBe(6);

      // Scrolled for long enough to be given a layer the usual way, and
      // to have it serve a scroll.
      for (let step = 1; step <= SCROLL_LAYER_SETTLE_FRAMES + 1; step++) {
        scrollTo(step * 2);
      }
      expect(layers.length).toBe(8);
      frame({ vouch: false });
      frame();
      renderer.prepareAhead(engine, Infinity);
      expect(layers.length).toBe(10);
    });
  });

  describe('with bands painted ahead above and below the viewport', () => {
    // A band half the viewport's 100 pixels: the layer is 200 tall, its
    // viewport rows 50 to 150.
    beforeEach(() => setup({ overscan: 0.5 }));

    /** Forgets what every layer canvas was asked to draw so far. */
    function forgetLayerCalls(): void {
      for (const layer of layers) {
        layer.context.calls.length = 0;
      }
    }

    it('is taller than the viewport by both bands, paints only the viewport in the frame, and copies only the viewport onto it', () => {
      frame();
      scrollTo(10);
      expect(layers.map(layer => [layer.width, layer.height])).toEqual([
        [200, 200],
        [200, 200]
      ]);
      // Rows 0..3 cover 10..110 of the content: the viewport, no more.
      expect(callsOf(layers[0]!.context, 'fillRect').length).toBe(4);
      // Drawn from 50 pixels above the viewport; the container's clip
      // keeps the bands off the frame.
      expect(composites()).toEqual([[layers[0], 0, -50, 200, 200]]);
    });

    it('paints the bands between frames, so a scroll they cover paints nothing in its frame', () => {
      frame();
      scrollTo(10);
      expect(renderer.prepareAhead(engine, Infinity)).toBe(false);
      forgetLayerCalls();

      scrollTo(25);
      expect(renderer.scrollLayerStats.shifted).toBe(1);
      expect(directRowFills()).toEqual([]);
      // Nothing copied: the rows are numbered 15 lower and the pixels
      // stay, so the viewport is read from 15 further down the canvas.
      expect(renderer.scrollLayerStats.copied).toBe(0);
      expect(layers.flatMap(layer => callArgs(layer.context, 'drawImage'))).toEqual([]);
      expect(layers.flatMap(layer => callArgs(layer.context, 'rect'))).toEqual([]);
      expect(layers.flatMap(layer => callsOf(layer.context, 'fillRect'))).toEqual([]);
      expect(composites()).toEqual([[layers[0], 0, -65, 200, 200]]);
    });

    it('paints in the frame the strip of a scroll no band covered yet', () => {
      frame();
      scrollTo(10);
      forgetLayerCalls();
      scrollTo(25);
      // Rows 135..150, drawn 15 lower on the canvas, where the drift puts them.
      expect(callArgs(layers[0]!.context, 'rect')).toEqual([[0, 135, 200, 15]]);
      expect(callArgs(layers[0]!.context, 'setTransform')[0]).toEqual([1, 0, 0, 1, 0, 15]);
      expect(layers.flatMap(layer => callArgs(layer.context, 'drawImage'))).toEqual([]);
    });

    it('copies the pixels once a scroll would drift the viewport off the canvas, and the rows start again from no drift', () => {
      frame();
      scrollTo(10);
      renderer.prepareAhead(engine, Infinity);
      // 40 down drifts 40 of the band's 50.
      scrollTo(50);
      expect(renderer.scrollLayerStats.copied).toBe(0);
      expect(composites()).toEqual([[layers[0], 0, -90, 200, 200]]);
      forgetLayerCalls();
      // 20 more would be 60: the pixels are copied 60 up instead, and
      // the frame reads the viewport from where its rows are numbered.
      scrollTo(70);
      expect(renderer.scrollLayerStats.copied).toBe(1);
      expect(callArgs(layers[1]!.context, 'drawImage')).toEqual([[layers[0], 0, -60, 200, 200]]);
      expect(composites()).toEqual([[layers[1], 0, -50, 200, 200]]);
      // The band below had 40 rows on the canvas; the last 20 of them
      // came into view, and the rows under them are no longer there.
      expect(callArgs(layers[1]!.context, 'rect')).toEqual([[0, 140, 200, 10]]);
    });

    it('reads a drifted layer back the way it scrolled, and paints nothing a band holds', () => {
      frame();
      scrollTo(10);
      renderer.prepareAhead(engine, Infinity);
      scrollTo(40);
      forgetLayerCalls();
      scrollTo(20);
      expect(renderer.scrollLayerStats.copied).toBe(0);
      expect(layers.flatMap(layer => callArgs(layer.context, 'rect'))).toEqual([]);
      expect(composites()).toEqual([[layers[0], 0, -60, 200, 200]]);
    });

    it('paints the band the last scroll was heading for first, a few rows a walk until the deadline', () => {
      frame();
      scrollTo(100);
      scrollTo(90);
      forgetLayerCalls();
      let now = 0;
      // Room for one walk: an eighth of the viewport, rounded up.
      expect(renderer.prepareAhead(engine, 1, () => now++)).toBe(true);
      expect(layers.flatMap(layer => callArgs(layer.context, 'rect'))).toEqual([[0, 37, 200, 13]]);
      expect(renderer.prepareAhead(engine, Infinity)).toBe(false);
    });

    it('paints damage in band rows already painted, and leaves it in rows not painted yet to the band', () => {
      frame();
      scrollTo(10);
      // Row 1 changes on screen as well, at 30..60 of the content, band
      // rows 70..100 widened by what a row may paint past its box, so
      // that the frame walks the container.
      // Row 5, 150..180 of the content, is band rows 190..220: not
      // painted yet, so nothing is drawn for it now.
      set(rows[1]!, 'backgroundColor', '#abcdef');
      set(rows[5]!, 'backgroundColor', '#abcdef');
      frame();
      expect(callArgs(layers[0]!.context, 'rect')).toEqual([[0, 62, 200, 46]]);

      renderer.prepareAhead(engine, Infinity);
      // Row 4, 120..150 of the content, is band rows 160..190: painted.
      set(rows[1]!, 'backgroundColor', '#fedcba');
      set(rows[4]!, 'backgroundColor', '#fedcba');
      frame();
      expect(renderer.scrollLayerStats.dropped).toBe(0);
      expect(callArgs(layers[0]!.context, 'rect')).toEqual([
        [0, 62, 200, 46],
        [0, 152, 200, 46]
      ]);
    });

    it('keeps the layer through a frame that changed a row only off screen, and paints the row on its next use', () => {
      frame();
      scrollTo(10);
      renderer.prepareAhead(engine, Infinity);
      // Row 4, 120..150 of the content, is band rows 160..190: painted,
      // and below the viewport, so the frame does not walk the container.
      set(rows[4]!, 'backgroundColor', '#fedcba');
      frame();
      expect(renderer.scrollLayerStats.dropped).toBe(0);
      expect(composites()).toEqual([]);
      expect(layers.flatMap(layer => callArgs(layer.context, 'rect'))).toEqual([]);

      // Scrolled 15 down, into the band: the row is repainted where the
      // scroll carried it, though no strip reaches it.
      forgetLayerCalls();
      scrollTo(25);
      expect(renderer.scrollLayerStats.built).toBe(0);
      expect(layers.flatMap(layer => callArgs(layer.context, 'rect'))).toEqual([[0, 137, 200, 46]]);
    });

    it('drops the layer of a container whose own look changed off the walk', () => {
      frame();
      scrollTo(10);
      set(rows[4]!, 'backgroundColor', '#fedcba');
      set(scroll, 'visible', false);
      frame();
      expect(renderer.scrollLayerStats.dropped).toBe(1);
    });

    it('refuses the layer when a band holds something following the clock', () => {
      // A nested scroll container with its scrollbar still fading, below
      // the viewport: rows 0..3 and then it, at 120..140 of the content.
      const inner = graph.createNode('inner', UiNodeType.ScrollView);
      set(inner, 'height', 20);
      set(inner, 'flexShrink', 0);
      const tall = graph.createNode('tall', UiNodeType.Box);
      set(tall, 'height', 80);
      set(tall, 'flexShrink', 0);
      graph.appendChild(inner, tall);
      graph.insertBefore(scroll, inner, rows[4]!);
      frame();
      set(inner, 'scrollY', 5);
      frame({ now: 0 });
      set(scroll, 'scrollY', 2);
      frame({ now: 0 });
      expect(renderer.scrollLayerStats.built).toBe(1);
      expect(renderer.scrollLayerStats.dropped).toBe(0);

      renderer.resetScrollLayerStats();
      renderer.prepareAhead(engine, Infinity);
      expect(renderer.scrollLayerStats.dropped).toBe(1);
      expect(layers[0]!.width).toBe(0);
    });
  });

  /**
   * A faded row that paints more than once is drawn into a group canvas
   * and blended onto the layer, at a region worked out in the layer's
   * device pixels. Those are the layer canvas's, a band above the
   * viewport and drifted by the scroll, not the frame's: cut to the
   * frame's size, a row lower on the layer than the frame is tall lost
   * its pixels, and the faded rows of a long inspector came out empty
   * or cut short once it scrolled.
   */
  describe('with faded rows drawn through groups', () => {
    // Bands twice the viewport's 100 pixels: the layer is 500 tall, past
    // the frame's 300, and its viewport rows are 200 to 300.
    beforeEach(() => setup({ overscan: 2, faded: true }));

    function forgetLayerCalls(): void {
      for (const layer of layers) {
        layer.context.calls.length = 0;
      }
    }

    /** The group canvases, made 1 by 1 and sized to each group's region. */
    function groupCanvases(): FakeLayer[] {
      return layers.filter(layer => layer.height !== 500 && layer.height !== 0);
    }

    /** Where each group was blended onto the scroll layer, as [y, height] on its canvas. */
    function groupCopies(): number[][] {
      const groups = groupCanvases();
      return callArgs(layers.find(layer => layer.height === 500)!.context, 'drawImage')
        .filter(args => groups.some(group => group === args[0]))
        .map(args => [args[2] as number, args[4] as number]);
    }

    it('blends each row whole where the layer holds it, below the height of the frame too', () => {
      frame();
      scrollTo(10);
      // Rows 0..3 at 10..110 of the content: canvas rows 190 down, each
      // 30 tall and its region 2 more each way.
      expect(groupCopies()).toEqual([
        [188, 34],
        [218, 34],
        [248, 34],
        [278, 34]
      ]);
      forgetLayerCalls();
      // The bands, a few rows a walk: the one below, 110..310 of the
      // content, all past the frame's 300, with the last row cut at the
      // canvas's foot; and above, row 0's top.
      renderer.prepareAhead(engine, Infinity);
      const blended = [...new Set(groupCopies().map(copy => copy.join()))].sort();
      expect(blended).toEqual([
        '188,34',
        '278,34',
        '308,34',
        '338,34',
        '368,34',
        '398,34',
        '428,34',
        '458,34',
        '488,12'
      ]);
    });

    it('blends a changed row that a scroll drifted past the height of the frame', () => {
      frame();
      scrollTo(10);
      renderer.prepareAhead(engine, Infinity);
      forgetLayerCalls();
      // 150 down drifts the rows 140 further down the canvas: no repaint.
      set(rows[5]!, 'backgroundColor', '#abcdef');
      scrollTo(150);
      expect(renderer.scrollLayerStats.copied).toBe(0);
      // Row 5, 150..180 of the content, is at the viewport's top: canvas
      // row 200, drifted 140 down to 340. Rows 4 and 6 beside it are
      // walked too, under the clip of its damage, which is widened by
      // what a row may paint past its box.
      expect(groupCopies()).toEqual([
        [308, 34],
        [338, 34],
        [368, 34]
      ]);
    });
  });

  it('keeps one layer through a scroll that mounts rows as it goes', () => {
    // A virtualised list: every frame of its scroll adds a row past the
    // end. A layer that dropped on every such frame was two viewport
    // canvases made, filled and thrown away per frame (gessosheet's
    // scroll, three times slower in software rendering). The rows it
    // adds are off the viewport, so the layer keeps what it holds and
    // paints only the strip each scroll brings into view.
    setup({ settle: SCROLL_LAYER_SETTLE_FRAMES });
    frame();
    let built = 0;
    let dropped = 0;
    for (let step = 1; step <= 20; step++) {
      const row = graph.createNode(`more${step}`, UiNodeType.Box);
      row.setProperty('height', ROW);
      row.setProperty('flexShrink', 0);
      graph.appendChild(scroll, row);
      graph.markDirty(scroll, DirtyFlags.Children | DirtyFlags.Layout);
      scrollTo(step * 2);
      built += renderer.scrollLayerStats.built;
      dropped += renderer.scrollLayerStats.dropped;
    }
    expect(built).toBe(1);
    expect(dropped).toBe(0);
    expect(directRowFills()).toEqual([]);
  });

  it('on a frame that only scrolled, shifts the pixels and paints only the strip that came into view', () => {
    scrollTo(10);
    scrollTo(25);

    const stats = renderer.scrollLayerStats;
    expect(stats.built).toBe(0);
    expect(stats.shifted).toBe(1);
    expect(stats.composited).toBe(1);
    expect(directRowFills()).toEqual([]);
    // The copy went into the other canvas, moved up by the 15 pixels
    // scrolled, and that canvas is now the one on the frame.
    const [shifted] = callArgs(layers[1].context, 'drawImage');
    expect(shifted).toEqual([layers[0], 0, -15, 200, 100]);
    expect(composites()).toEqual([[layers[1], 0, 0, 200, 100]]);
    // Only the bottom 15 pixels are painted, clipped rather than culled.
    expect(callArgs(layers[1].context, 'rect')).toEqual([[0, 85, 200, 15]]);
    expect(callArgs(layers[1].context, 'clip').length).toBe(1);
  });

  it('paints a sticky item out of where the scroll carried it and into where it sticks', () => {
    // A spreadsheet's header row: sticky, so a scroll moves it without
    // moving its box or dirtying it. The copy carried its pixels up with
    // the content and only the strip at the bottom was painted, which
    // left a header drawn over the rows at every step of the scroll.
    set(rows[0], 'position', 'sticky');
    set(rows[0], 'top', 0);
    set(rows[0], 'height', 10);
    frame();
    scrollTo(10);
    scrollTo(25);

    expect(renderer.scrollLayerStats.shifted).toBe(1);
    expect(renderer.scrollLayerStats.dropped).toBe(0);
    // The strip, then the header as it was drawn at a scroll of 10
    // (content 10..20, carried to -15..-5) and as it sticks now (content
    // 25..35, viewport 0..10), each widened by what it may paint past
    // its box.
    expect(callArgs(layers[1].context, 'rect')).toEqual([
      [0, 85, 200, 15],
      [0, 0, 200, 3],
      [0, 0, 200, 18]
    ]);
  });

  it('walks a sticky item and a strip at the far edge apart, not everything between them', () => {
    // A spreadsheet scrolled down: its sticky header is damaged at the
    // top on every frame and the strip comes in at the bottom. Walked as
    // one box they took in every row on screen, each row's text copied
    // and clipped away, and at a high refresh rate that many draws a
    // frame saturated the GPU — on the way down only, since on the way
    // up the strip comes in beside the header.
    set(rows[0], 'position', 'sticky');
    set(rows[0], 'top', 0);
    set(rows[0], 'height', 10);
    frame();
    scrollTo(10);
    scrollTo(25);

    expect(renderer.scrollLayerStats.shifted).toBe(1);
    // Under a header 10 high, row n is 10 + 30(n - 1) of the content.
    // The strip's walk, first because the strip is, reaches row 4
    // (100..130) and the header's reaches rows 1 and 2 (10..70); row 3
    // (70..100) touches neither.
    const painted = callArgs(layers[1].context, 'fillRect')
      .filter(args => (args as number[])[3] === ROW)
      .map(args => (args as number[])[1]);
    expect(painted).toEqual([100, 10, 40]);
    expect(callArgs(layers[1].context, 'clip').length).toBe(2);
  });

  it('reuses the layer untouched on a frame that changed something beside it', () => {
    const other = graph.createNode('other', UiNodeType.Box);
    set(other, 'height', 20);
    set(other, 'backgroundColor', '#f00');
    graph.appendChild(root, other);
    frame();
    scrollTo(10);

    set(other, 'backgroundColor', '#0f0');
    frame();

    expect(renderer.scrollLayerStats.built).toBe(0);
    expect(renderer.scrollLayerStats.dropped).toBe(0);
    expect(composites().length).toBe(1);
    expect(layers.flatMap(layer => layer.context.calls)).toEqual([]);
    expect(directRowFills()).toEqual([]);
  });

  it('repaints only the item that changed inside the container', () => {
    scrollTo(10);
    set(rows[1], 'backgroundColor', '#abcdef');
    frame();

    expect(renderer.scrollLayerStats.dropped).toBe(0);
    expect(composites().length).toBe(1);
    expect(directRowFills()).toEqual([]);
    // Row 1 is 30..60 of the content, 20..50 of the viewport at a scroll
    // of 10, widened by what a row may paint past its box.
    expect(callArgs(layers[0]!.context, 'rect')).toEqual([[0, 12, 200, 46]]);
  });

  it('repaints a changed item once on a frame that walks the container twice', () => {
    // Rows 0 and 3 are -10..20 and 80..110 of the viewport at a scroll
    // of 10: far enough apart that the frame is walked once for each,
    // and each walk copies the layer. Only the first paints into it;
    // painting again in the second cost a repaint, and left pixels at a
    // rounded clip's edge off what a whole frame draws.
    scrollTo(10);
    set(rows[0], 'backgroundColor', '#abcdef');
    set(rows[3], 'backgroundColor', '#fedcba');
    frame();

    expect(composites().length).toBe(2);
    expect(renderer.scrollLayerStats.dropped).toBe(0);
    // Each changed row and the row its walk reaches a spill into.
    expect(callArgs(layers[0]!.context, 'fillRect')).toEqual([
      [0, 0, 200, 30],
      [0, 30, 200, 30],
      [0, 60, 200, 30],
      [0, 90, 200, 30]
    ]);
  });

  describe('through a lone child that holds the rows', () => {
    beforeEach(() => setup({ wrap: true }));

    it('repaints only the row that changed', () => {
      scrollTo(10);
      set(rows[1], 'backgroundColor', '#abcdef');
      frame();

      expect(renderer.scrollLayerStats.dropped).toBe(0);
      expect(composites().length).toBe(1);
      // As without the wrapper: row 1 alone, not the whole layer.
      expect(callArgs(layers[0]!.context, 'rect')).toEqual([[0, 12, 200, 46]]);
    });

    it('repaints where a row was added, not under the rows that stayed', () => {
      scrollTo(10);
      const row = graph.createNode('added', UiNodeType.Box);
      row.setProperty('height', ROW);
      row.setProperty('flexShrink', 0);
      row.setProperty('backgroundColor', '#abcdef');
      // Inserted before row 3: rows 3 and on move down a row.
      graph.insertBefore(wrapper!, row, rows[3]!);
      graph.markDirty(wrapper!, DirtyFlags.Children | DirtyFlags.Layout);
      frame();

      const painted = callArgs(layers[0]!.context, 'rect') as number[][];
      expect(painted.length).toBeGreaterThan(0);
      // Rows 0..2 (-10..80 of the viewport) are left as they were.
      expect(Math.min(...painted.map(([, y]) => y!))).toBeGreaterThanOrEqual(80 - 8);
    });

    it('repaints a change in a sticky header where it sticks', () => {
      // A data table's header: at a scroll of 50 its box is above the
      // viewport (-50..-40), and it is drawn at 0..10. Judged by its box,
      // the change was off the layer and nothing was painted.
      set(rows[0], 'position', 'sticky');
      set(rows[0], 'top', 0);
      set(rows[0], 'height', 10);
      frame();
      scrollTo(10);
      scrollTo(50);
      set(rows[0], 'backgroundColor', '#abcdef');
      frame();

      expect(renderer.scrollLayerStats.dropped).toBe(0);
      expect(callArgs(layers[0]!.context, 'rect').concat(callArgs(layers[1]!.context, 'rect'))).toEqual([
        [0, 0, 200, 18]
      ]);
    });

    it('repaints the whole layer when the wrapper itself changes', () => {
      scrollTo(10);
      set(wrapper!, 'backgroundColor', '#abcdef');
      frame();

      expect(callArgs(layers[0]!.context, 'rect')).toEqual([[0, 0, 200, 100]]);
    });

    it('judges by the wrapper when it moves its rows', () => {
      scrollTo(10);
      set(wrapper!, 'transform', { translateX: 4 });
      set(rows[1], 'backgroundColor', '#abcdef');
      frame();

      expect(callArgs(layers[0]!.context, 'rect')).toEqual([[0, 0, 200, 100]]);
    });
  });

  it('keeps the layer when the runtime asks for a frame at the root', () => {
    // An inspector outline or a kept subtree settling marks the root for
    // paint and nothing else: nothing inside the container changed.
    scrollTo(10);
    graph.markDirty(root, DirtyFlags.Paint);
    frame();

    expect(renderer.scrollLayerStats.dropped).toBe(0);
    expect(composites().length).toBe(1);
    expect(directRowFills()).toEqual([]);
  });

  it('draws again what reads an inherited value changed above it', () => {
    // Set on an ancestor, an inherited colour marks the text that reads
    // it, and the layer draws that text's row again.
    const label = graph.createNode('label', UiNodeType.Text);
    set(label, 'text', 'row one');
    graph.appendChild(rows[1]!, label);
    frame();
    scrollTo(10);
    scrollTo(10.000001);
    // Through the graph, as the runtime sets a property, which is what
    // passes an inherited value down.
    graph.updateNodeProperty(root, 'color', '#123456', propertyEffects('color'));
    frame();

    expect(renderer.scrollLayerStats.dropped).toBe(0);
    expect(callArgs(layers[0]!.context, 'rect').length).toBeGreaterThan(0);
  });

  it('drops the layer when layout moves anything', () => {
    scrollTo(10);
    set(root, 'padding', 5);
    frame();

    expect(renderer.scrollLayerStats.dropped).toBe(1);
    expect(directRowFills().length).toBe(4);
  });

  it('follows a scroll of a fraction of a pixel to the pixel the frame draws it at', () => {
    // A trackpad's paced offset is almost never whole; the frame draws it
    // snapped to a device pixel, and the layer follows the snapped one.
    scrollTo(10);
    scrollTo(12.5);

    expect(renderer.scrollLayerStats.dropped).toBe(0);
    expect(renderer.scrollLayerStats.shifted).toBe(1);
    expect(directRowFills()).toEqual([]);
  });

  it('follows a scroll that floating point made nearly whole, and keeps the pixels true to the whole one', () => {
    scrollTo(10);
    scrollTo(20.0000000001);

    expect(renderer.scrollLayerStats.shifted).toBe(1);
    // The strip is drawn at the offset the copied pixels show, 20, so
    // the two meet on a pixel boundary.
    const translates = callArgs(layers[1].context, 'translate');
    expect(translates[0]).toEqual([0, -20]);
  });

  it('repaints the whole layer when a scroll moves further than the viewport', () => {
    scrollTo(10);
    scrollTo(200);

    expect(renderer.scrollLayerStats.dropped).toBe(0);
    expect(callArgs(layers[0].context, 'clearRect')).toEqual([[0, 0, 200, 100]]);
    expect(callArgs(layers[0].context, 'rect')).toEqual([[0, 0, 200, 100]]);
    expect(composites()).toEqual([[layers[0], 0, 0, 200, 100]]);
  });

  it('builds nothing on a frame the caller does not vouch for', () => {
    set(scroll, 'scrollY', 10);
    frame({ vouch: false });
    expect(renderer.scrollLayerStats.built).toBe(0);
    expect(directRowFills().length).toBe(4);

    scrollTo(20);
    set(scroll, 'scrollY', 30);
    frame({ vouch: false });
    expect(renderer.scrollLayerStats.dropped).toBe(1);
    expect(directRowFills().length).toBe(4);
  });

  it('builds nothing when scroll layers are turned off', () => {
    setup({ scrollLayers: false });
    scrollTo(10);
    scrollTo(20);
    expect(renderer.scrollLayerStats.built).toBe(0);
    expect(layers).toEqual([]);
    expect(directRowFills().length).toBe(4);
  });

  it('drops every layer after a frame that threw part way through one', () => {
    scrollTo(10);
    const back = layers[1].context;
    back.fillRect = () => {
      throw new Error('painter failed');
    };
    expect(() => scrollTo(20)).toThrow('painter failed');
    delete (back as Partial<TransformingContext>).fillRect;

    frame();
    expect(composites()).toEqual([]);
    expect(directRowFills().length).toBe(4);
  });

  it('drops the layer on resize', () => {
    scrollTo(10);
    renderer.resize(400, 280, 1);
    frame();
    expect(composites()).toEqual([]);
    expect(directRowFills().length).toBe(4);
  });

  it('drops a layer whose container stopped being drawn', () => {
    scrollTo(10);
    set(scroll, 'visible', false);
    frame();
    expect(renderer.scrollLayerStats.dropped).toBe(1);
    expect(layers[0].width).toBe(0);
  });

  it('places the layer on whole device pixels and draws into it at the fraction the frame would have', () => {
    setup({ dpr: 2, left: 10.25 });
    scrollTo(10);

    // 10.25 logical is 20.5 device pixels: the layer starts on pixel 20
    // and spans the 400.5 the viewport touches, rounded out to 401.
    expect(composites()).toEqual([[layers[0], 20, 20, 401, 201]]);
    expect(callArgs(layers[0].context, 'setTransform')[0]).toEqual([2, 0, 0, 2, -20, -20]);

    scrollTo(15);
    // Five logical pixels are ten device pixels.
    expect(callArgs(layers[1].context, 'drawImage')[0]).toEqual([layers[0], 0, -10, 401, 201]);
    expect(callArgs(layers[1].context, 'rect')).toEqual([[0, 191, 401, 10]]);
  });

  it('draws directly under a scale, where a copy would be resampled', () => {
    set(root, 'transform', { scaleX: 1.5, scaleY: 1.5 });
    engine.layout(root, constraints);
    drain();
    scrollTo(10);
    expect(renderer.scrollLayerStats.built).toBe(0);
    expect(composites()).toEqual([]);
    // The rows the viewport shows, scrolled 10 into rows of 30 in a
    // viewport of 100: the direct path culls through a transform that
    // only scales.
    expect(directRowFills().length).toBe(4);
  });

  it('does not keep a layer that drew something following the clock, and does not rebuild it until the subtree changes', () => {
    // A nested scroll container whose scrollbar is still fading.
    const inner = graph.createNode('inner', UiNodeType.ScrollView);
    set(inner, 'height', 20);
    set(inner, 'flexShrink', 0);
    const tall = graph.createNode('tall', UiNodeType.Box);
    set(tall, 'height', 80);
    set(tall, 'flexShrink', 0);
    graph.appendChild(inner, tall);
    graph.insertBefore(scroll, inner, rows[0]);
    frame();
    set(inner, 'scrollY', 5);
    frame({ now: 0 });

    set(scroll, 'scrollY', 10);
    frame({ now: 0 });
    expect(renderer.scrollLayerStats.built).toBe(1);
    // The outer layer, refused for the fading scrollbar it holds, and
    // the inner one's own from the frame it scrolled, which is not made
    // inside another layer's walk and so went unused.
    expect(renderer.scrollLayerStats.dropped).toBe(2);

    set(scroll, 'scrollY', 20);
    frame({ now: 0 });
    expect(renderer.scrollLayerStats.built).toBe(0);

    // The scrollbar has faded, and the runtime's fade timer marked the
    // container whose bar it was: the refusal is lifted and the next
    // scroll builds again.
    graph.markDirty(inner, DirtyFlags.Paint);
    frame();
    scrollTo(30);
    expect(renderer.scrollLayerStats.built).toBe(1);
    expect(renderer.scrollLayerStats.dropped).toBe(0);
  });

  describe('once the container holds still', () => {
    // A layer is rasterised on the processor, where a clip is cut hard;
    // the frame's canvas blends it. Held still, the frame shows what a
    // direct draw does (see \`SCROLL_LAYER_REST_MS\`).
    const AT = 1000;

    afterEach(() => vi.restoreAllMocks());

    function scrollAt(y: number, now: number): void {
      set(scroll, 'scrollY', y);
      frame({ now });
    }

    it('copies the layer on a frame soon after a scroll, and draws directly once it has rested', () => {
      scrollAt(10, AT);
      set(rows[1], 'backgroundColor', '#abcdef');
      frame({ now: AT + SCROLL_LAYER_REST_MS - 1 });
      expect(composites().length).toBe(1);
      expect(directRowFills()).toEqual([]);

      set(rows[2], 'backgroundColor', '#fedcba');
      frame({ now: AT + SCROLL_LAYER_REST_MS });
      expect(composites()).toEqual([]);
      expect(directRowFills().length).toBeGreaterThan(0);
      expect(renderer.scrollLayerStats.dropped).toBe(0);
    });

    it('keeps the layer, and the next scroll copies it with what changed while it rested painted in', () => {
      scrollAt(10, AT);
      set(rows[2], 'backgroundColor', '#fedcba');
      frame({ now: AT + SCROLL_LAYER_REST_MS });
      expect(composites()).toEqual([]);

      scrollAt(25, AT + 2 * SCROLL_LAYER_REST_MS);
      const stats = renderer.scrollLayerStats;
      expect(stats.built).toBe(0);
      expect(stats.shifted).toBe(1);
      expect(composites().length).toBe(1);
      expect(directRowFills()).toEqual([]);
      // The strip the scroll exposed, and row 2, changed at rest and
      // carried to this frame: content 60..90 lands at 35..65, painted a
      // spill of 8 past it.
      const front = layers.find(layer => layer === composites()[0]![0])!;
      expect(callArgs(front.context, 'rect')).toEqual([
        [0, 85, 200, 15],
        [0, 27, 200, 46]
      ]);
    });

    it('asks for a frame once a copy on the surface has rested, and draws the container directly on it', () => {
      scrollAt(10, AT);
      expect(composites().length).toBe(1);
      expect(renderer.nextRepaint()).toBe(AT + SCROLL_LAYER_REST_MS);

      vi.spyOn(performance, 'now').mockReturnValue(AT + SCROLL_LAYER_REST_MS);
      expect(renderer.repaintComing()).toBe(true);
      frame({ now: AT + SCROLL_LAYER_REST_MS });
      expect(composites()).toEqual([]);
      expect(directRowFills().length).toBe(4);
      expect(renderer.nextRepaint()).toBeUndefined();
    });

    it('draws a layer built between frames directly on a frame that did not scroll it', () => {
      setup({ settle: SCROLL_LAYER_SETTLE_FRAMES });
      frame({ now: AT });
      renderer.prepareAhead(engine, Infinity);
      set(rows[1], 'backgroundColor', '#abcdef');
      frame({ now: AT });
      expect(composites()).toEqual([]);
      expect(renderer.scrollLayerStats.dropped).toBe(0);
      expect(renderer.nextRepaint()).toBeUndefined();

      scrollAt(10, AT + 1);
      expect(renderer.scrollLayerStats.built).toBe(0);
      expect(composites().length).toBe(1);
    });
  });
});

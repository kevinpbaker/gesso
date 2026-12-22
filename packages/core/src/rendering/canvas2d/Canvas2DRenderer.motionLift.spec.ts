import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { DirtyFlags } from '../../graph/DirtyFlags';
import { UiGraph } from '../../graph/UiGraph';
import { UiNodeType } from '../../graph/UiNodeType';
import type { UiNode } from '../../graph/UiNode';
import { LayoutEngine } from '../../layout/LayoutEngine';
import { Constraints } from '../../layout/LayoutTypes';
import { CharacterCountTextMeasurer } from '../../layout/TextMeasurer';
import { editorFor } from '../../editing/UiEditable';
import { UiFrame } from '../../scheduler/UiFrame';
import { setMotionLift, type MotionLift } from '../MotionLift';
import { FakeCanvasHost, RecordingCanvasContext } from '../RenderTestUtils';
import { Canvas2DRenderer } from './Canvas2DRenderer';
import { CanvasSurface } from './CanvasSurface';

const LIFT: MotionLift = {
  pivotX: 50,
  pivotY: 25,
  layers: [
    {
      opacity: {
        kind: 'tween',
        startedAt: 1000,
        delay: 0,
        from: 0,
        to: 1,
        duration: 150,
        easing: 'linear',
        repeat: false
      },
      x: 0,
      y: 0,
      scaleX: 1,
      scaleY: 1,
      rotate: 0
    }
  ]
};

/**
 * A node whose motion the page plays (\`setMotionLift\`): drawn once at
 * rest into a picture sent with its motion, and left off the canvas until
 * it is put back.
 */
describe('a node lifted to the page', () => {
  let graph: UiGraph;
  let engine: LayoutEngine;
  let renderer: Canvas2DRenderer;
  let main: RecordingCanvasContext;
  let pictures: RecordingCanvasContext[];
  let root: UiNode;
  let panel: UiNode;
  let label: UiNode;
  let frameId: number;
  const constraints = Constraints.tight(400, 300);

  beforeEach(() => {
    pictures = [];
    vi.stubGlobal(
      'OffscreenCanvas',
      class {
        private readonly context = new RecordingCanvasContext({ transform: true });
        constructor(
          public width: number,
          public height: number
        ) {
          Object.assign(this.context, { canvas: this, filter: 'none' });
          pictures.push(this.context);
        }
        getContext(_kind?: string, settings?: CanvasRenderingContext2DSettings): RecordingCanvasContext {
          Object.assign(this.context, { settings });
          return this.context;
        }
        transferToImageBitmap(): object {
          return { width: this.width, height: this.height, close: () => {}, from: this };
        }
      }
    );
    graph = new UiGraph();
    engine = new LayoutEngine(new CharacterCountTextMeasurer());
    graph.setNodeRemovedListener((node, parent) => engine.detachNode(node, parent));
    main = new RecordingCanvasContext({ transform: true });
    const surface = new CanvasSurface(new FakeCanvasHost(main));
    surface.setLogicalSize(400, 300, 2);
    renderer = new Canvas2DRenderer({ surface, textCache: false, scrollLayers: true, liveDisplayLists: false });
    frameId = 1;
    root = graph.createNode('app', UiNodeType.Box);
    panel = graph.createNode('panel', UiNodeType.Box);
    panel.setProperty('position', 'absolute');
    panel.setProperty('left', 50);
    panel.setProperty('top', 40);
    panel.setProperty('width', 100);
    panel.setProperty('height', 50);
    panel.setProperty('backgroundColor', '#123456');
    label = graph.createNode('label', UiNodeType.Box);
    label.setProperty('width', 20);
    label.setProperty('height', 10);
    label.setProperty('backgroundColor', '#abcdef');
    graph.appendChild(panel, label);
    graph.appendChild(root, panel);
    engine.layout(root, constraints);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  /** The frame a lift just started asks for, nothing else changed: it draws the lift's landing picture. */
  function landingFrame() {
    expect(renderer.nextRepaint!()).toBeLessThanOrEqual(performance.now());
    expect(renderer.repaintComing!()).toBe(true);
    frame();
    return renderer.takeSurfaceUpdate!(engine)!.lifts![0]!;
  }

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

  const filled = (context: RecordingCanvasContext, colour: string): boolean =>
    context.calls.some(call => call.name === 'set:fillStyle' && String(call.args[0]).toLowerCase().includes(colour));

  describe('on the canvas', () => {
    it('draws nothing while the page moves it, as its motion ticks', () => {
      setMotionLift(panel, LIFT);
      frame();
      renderer.takeSurfaceUpdate!(engine);
      main.calls.length = 0;
      // What its motion changes, frame after frame.
      graph.markDirty(panel, DirtyFlags.Transform | DirtyFlags.Paint);
      frame();
      // Drawn here, the frame drew the whole canvas again, and the worker copied it whole to the page.
      expect(renderer.canvasDrawn).toBe(false);
      expect(filled(main, '#123456')).toBe(false);
    });

    it('draws nothing of one that enters lifted, which the page draws from its first frame', () => {
      const side = graph.createNode('side', UiNodeType.Box);
      side.setProperty('position', 'absolute');
      side.setProperty('left', 200);
      side.setProperty('width', 200);
      side.setProperty('height', 300);
      graph.appendChild(root, side);
      engine.layout(root, constraints);
      frame();
      main.calls.length = 0;
      const tray = graph.createNode('tray', UiNodeType.Box);
      tray.setProperty('width', 200);
      tray.setProperty('height', 300);
      tray.setProperty('backgroundColor', '#fedcba');
      setMotionLift(tray, LIFT);
      graph.appendChild(side, tray);
      graph.markDirty(side, DirtyFlags.Children);
      frame();
      expect(renderer.takeSurfaceUpdate!(engine)!.lifts).toHaveLength(1);
      expect(renderer.canvasDrawn).toBe(false);
      expect(filled(main, '#fedcba')).toBe(false);
    });

    it('is sent once on a frame that walks damage far apart', () => {
      const corner = (id: string, left: number, top: number): UiNode => {
        const box = graph.createNode(id, UiNodeType.Box);
        box.setProperty('position', 'absolute');
        box.setProperty('left', left);
        box.setProperty('top', top);
        box.setProperty('width', 4);
        box.setProperty('height', 4);
        box.setProperty('backgroundColor', '#010101');
        graph.appendChild(root, box);
        return box;
      };
      // Cut by its holder: it has a landing picture, which a second send drew on this frame.
      holdPanel({ overflow: 'hidden', borderRadius: 16 });
      panel.setProperty('left', 220);
      const near = corner('near', 0, 0);
      const far = corner('far', 396, 296);
      engine.layout(root, constraints);
      frame();
      renderer.takeSurfaceUpdate!(engine);
      setMotionLift(panel, LIFT);
      graph.markDirty(panel, DirtyFlags.Paint);
      graph.markDirty(near, DirtyFlags.Paint);
      graph.markDirty(far, DirtyFlags.Paint);
      frame();
      const lifts = renderer.takeSurfaceUpdate!(engine)!.lifts!;
      expect(lifts).toHaveLength(1);
      expect(lifts[0]!.bitmap).toBeDefined();
      // Its picture alone: the landing waits for the next frame.
      expect(lifts[0]!.landing).toBeUndefined();
    });

    it('draws the frame whole at once when the walk lets go of one its damage left out', () => {
      setMotionLift(panel, LIFT);
      frame();
      renderer.takeSurfaceUpdate!(engine);
      // Grown past any picture as it moves: the walk lets go of it.
      graph.updateNodeProperty(panel, 'width', 5000, DirtyFlags.Layout);
      graph.updateNodeProperty(panel, 'height', 5000, DirtyFlags.Layout);
      main.calls.length = 0;
      frame();
      // Once by the frame's walk, and again by the walk of the whole canvas.
      expect(renderer.takeLiftRefusals()).toEqual({ tooLarge: 2 });
      expect(renderer.takeSurfaceUpdate!(engine)!.liftsGone).toHaveLength(1);
      // Under no rectangle of the damage, it was drawn nowhere.
      expect(renderer.canvasDrawn).toBe(true);
      expect(filled(main, '#123456')).toBe(true);
    });
  });

  it('is drawn on the GPU and sent from a copy on the processor, which the page writes faster', () => {
    setMotionLift(panel, LIFT);
    frame();
    const [lift] = renderer.takeSurfaceUpdate!(engine)!.lifts!;
    const drawn = pictures.find(each => filled(each, '#123456'))!;
    // Drawn as the frame draws: on the GPU, with no settings.
    expect((drawn as unknown as { settings?: unknown }).settings).toBeUndefined();
    const canvasOf = (context: RecordingCanvasContext): unknown => (context as unknown as { canvas: unknown }).canvas;
    const from = (lift!.bitmap as unknown as { from: unknown }).from;
    const sent = pictures.find(each => canvasOf(each) === from)!;
    expect(sent).not.toBe(drawn);
    expect((sent as unknown as { settings?: unknown }).settings).toEqual({ willReadFrequently: true });
    // Copied whole, pixel for pixel.
    expect(sent.calls.find(call => call.name === 'drawImage')?.args.slice(0, 3)).toEqual([canvasOf(drawn), 0, 0]);
  });

  it('is drawn only as large as what paints in it, not as the empty box around it', () => {
    // A wrapper the size of the screen that paints nothing, around a tray at its right edge (\`Presence\`): the
    // picture is the tray's, not the screen's, which made WebKit draw and send four times the pixels.
    const wrapper = graph.createNode('wrapper', UiNodeType.Box);
    wrapper.setProperty('position', 'absolute');
    wrapper.setProperty('left', 0);
    wrapper.setProperty('top', 0);
    wrapper.setProperty('width', 400);
    wrapper.setProperty('height', 300);
    wrapper.setProperty('opacity', 0.5);
    const tray = graph.createNode('tray', UiNodeType.Box);
    tray.setProperty('position', 'absolute');
    tray.setProperty('right', 0);
    tray.setProperty('top', 0);
    tray.setProperty('width', 60);
    tray.setProperty('height', 300);
    tray.setProperty('backgroundColor', '#fedcba');
    graph.appendChild(wrapper, tray);
    graph.appendChild(root, wrapper);
    engine.layout(root, constraints);
    setMotionLift(wrapper, LIFT);
    frame();
    const lift = renderer.takeSurfaceUpdate!(engine)!.lifts!.find(each => each.box.width === 400)!;
    expect(lift.extent.x).toBeGreaterThan(300);
    expect(lift.extent.x).toBeLessThanOrEqual(340);
    expect(lift.extent.x + lift.extent.width).toBeGreaterThanOrEqual(400);
    expect(lift.extent.width).toBeLessThan(80);
  });

  it('is sent as a picture drawn at rest, with its place and motion, and not drawn on the canvas', () => {
    panel.setProperty('opacity', 0.2);
    panel.setProperty('transform', {
      x: 50,
      y: 25,
      translateX: 0,
      translateY: 4,
      scaleX: 0.96,
      scaleY: 0.96,
      rotation: 0
    });
    setMotionLift(panel, LIFT);
    main.calls.length = 0;
    frame();
    const update = renderer.takeSurfaceUpdate!(engine)!;
    expect(update.lifts).toHaveLength(1);
    const [lift] = update.lifts!;
    expect(lift).toMatchObject({
      base: { a: 1, d: 1, e: 0, f: 0 },
      opacity: 1,
      box: { x: 50, y: 40, width: 100, height: 50 },
      motion: LIFT
    });
    expect(lift!.extent.x).toBeLessThanOrEqual(50);
    expect(lift!.extent.width).toBeGreaterThanOrEqual(100);
    expect(update.transfer).toContain(lift!.bitmap);
    expect(update.liftOrder).toEqual([lift!.id]);
    expect(filled(main, '#123456')).toBe(false);
    const picture = pictures.find(each => filled(each, '#123456'))!;
    expect(picture).toBeDefined();
    // At rest: neither its fade nor its move is in the picture.
    expect(picture.calls.some(call => call.name === 'set:globalAlpha' && call.args[0] !== 1)).toBe(false);
  });

  describe('with one lifted inside it', () => {
    const SLIDE: MotionLift = {
      pivotX: 50,
      pivotY: 25,
      layers: [
        {
          opacity: 1,
          x: {
            kind: 'tween',
            startedAt: 1000,
            delay: 0,
            from: 300,
            to: 0,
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

    beforeEach(() => {
      setMotionLift(panel, SLIDE);
      setMotionLift(label, LIFT, panel);
      main.calls.length = 0;
      frame();
    });

    it('sends that one from its picture walk, moved with it on the page, and leaves it out of its picture', () => {
      const update = renderer.takeSurfaceUpdate!(engine)!;
      expect(update.lifts).toHaveLength(2);
      const outer = update.lifts!.find(each => each.within === undefined)!;
      const inner = update.lifts!.find(each => each.within !== undefined)!;
      expect(inner.within).toBe(outer.id);
      // Where it is with the panel at rest.
      expect(inner).toMatchObject({
        base: { a: 1, d: 1, e: 0, f: 0 },
        box: { x: 50, y: 40, width: 20, height: 10 },
        opacity: 1,
        motion: LIFT
      });
      expect(update.liftOrder).toEqual([outer.id, inner.id]);
      expect(filled(main, '#123456')).toBe(false);
      expect(filled(main, '#abcdef')).toBe(false);
      const panelPicture = pictures.find(each => filled(each, '#123456'))!;
      expect(filled(panelPicture, '#abcdef')).toBe(false);
      // A plain box: sent as its fill.
      expect(inner.color).toBe('#abcdef');
    });

    it('keeps sending that one while its picture holds, and draws its picture again with it once it is put back', () => {
      renderer.takeSurfaceUpdate!(engine);
      pictures.length = 0;
      graph.markDirty(root, DirtyFlags.Paint);
      frame();
      const held = renderer.takeSurfaceUpdate!(engine);
      expect(held?.liftsGone ?? []).toEqual([]);
      expect(pictures).toHaveLength(0);
      setMotionLift(label, null);
      graph.markDirty(label, DirtyFlags.Paint);
      frame();
      const back = renderer.takeSurfaceUpdate!(engine)!;
      expect(back.liftsGone).toHaveLength(1);
      expect(filled(main, '#abcdef')).toBe(false);
      const panelPicture = pictures.find(each => filled(each, '#123456'))!;
      expect(filled(panelPicture, '#abcdef')).toBe(true);
    });

    it('sends one lifted inside that one from its picture walk, moved with both, and leaves it out of both pictures', () => {
      const outer = renderer.takeSurfaceUpdate!(engine)!.lifts!.find(each => each.within === undefined)!;
      const dot = graph.createNode('dot', UiNodeType.Box);
      dot.setProperty('width', 8);
      dot.setProperty('height', 6);
      dot.setProperty('backgroundColor', '#fedcba');
      graph.appendChild(label, dot);
      engine.layout(root, constraints);
      setMotionLift(label, SLIDE, panel);
      setMotionLift(dot, LIFT, label);
      pictures.length = 0;
      main.calls.length = 0;
      frame();
      const update = renderer.takeSurfaceUpdate!(engine)!;
      const middle = update.lifts!.find(each => each.within === outer.id)!;
      const inner = update.lifts!.find(each => each.within === middle.id)!;
      // Where it is with the panel and the label at rest.
      expect(inner).toMatchObject({
        base: { a: 1, d: 1, e: 0, f: 0 },
        box: { x: 50, y: 40, width: 8, height: 6 },
        opacity: 1,
        motion: LIFT,
        color: '#fedcba'
      });
      expect(update.liftOrder).toEqual([outer.id, middle.id, inner.id]);
      expect(renderer.takeLiftRefusals()).toEqual({});
      expect(filled(main, '#fedcba')).toBe(false);
      expect(pictures.some(each => filled(each, '#fedcba'))).toBe(false);
      expect(
        filled(
          pictures.find(each => filled(each, '#abcdef'))!,
          '#123456'
        )
      ).toBe(false);
    });

    it('draws that one on the canvas where the panel is drawn there', () => {
      renderer.takeSurfaceUpdate!(engine);
      setMotionLift(panel, null);
      graph.markDirty(panel, DirtyFlags.Paint);
      main.calls.length = 0;
      frame();
      const update = renderer.takeSurfaceUpdate!(engine)!;
      expect(update.lifts ?? []).toEqual([]);
      expect(update.liftsGone).toHaveLength(2);
      expect(filled(main, '#123456')).toBe(true);
      expect(filled(main, '#abcdef')).toBe(true);
    });
  });

  it('keeps a faded child at the far edge of its picture, drawn at more than one device pixel a layout pixel', () => {
    // At 2 device pixels a layout pixel the picture is 200 wide; bounded in layout pixels, an opacity group was
    // only drawn in its first 100, and a faded button at a pushed screen's right edge was lost in Mockz's Play.
    const button = graph.createNode('button', UiNodeType.Box);
    button.setProperty('position', 'absolute');
    button.setProperty('left', 70);
    button.setProperty('top', 10);
    button.setProperty('width', 25);
    button.setProperty('height', 20);
    button.setProperty('opacity', 0.5);
    button.setProperty('backgroundColor', '#fedcba');
    // A child makes its fade a group: drawn apart, then copied at its opacity.
    const caption = graph.createNode('caption', UiNodeType.Box);
    caption.setProperty('width', 10);
    caption.setProperty('height', 10);
    caption.setProperty('backgroundColor', '#0a0b0c');
    graph.appendChild(button, caption);
    graph.appendChild(panel, button);
    engine.layout(root, constraints);
    setMotionLift(panel, LIFT);
    frame();
    const [lift] = renderer.takeSurfaceUpdate!(engine)!.lifts!;
    expect(lift!.bitmap).toBeDefined();
    expect(filled(main, '#fedcba')).toBe(false);
    // Its group's canvas holds all of it, 50 device pixels wide, not one pixel of nothing.
    const group = pictures.find(each => filled(each, '#fedcba')) as unknown as { canvas: { width: number } };
    expect(group.canvas.width).toBeGreaterThanOrEqual(50);
  });

  it('is sent on the frame it is lifted, though it starts past the edge its motion brings it in from', () => {
    // A screen pushed in starts outside the device that clips it. Culled where it stood, it was lifted only on a
    // later frame, once it had moved in, and a worker busy before then left the device empty on the page.
    holdPanel({ overflow: 'hidden' });
    panel.setProperty('left', 320);
    engine.layout(root, constraints);
    setMotionLift(panel, LIFT);
    frame();
    const update = renderer.takeSurfaceUpdate!(engine);
    expect(update?.lifts).toHaveLength(1);
    expect(update!.lifts![0]!.bitmap).toBeDefined();
    expect(filled(main, '#123456')).toBe(false);
  });

  it('is sent with a landing picture cut by the clips around it, when its motion ends at rest', () => {
    // The page shows it once the motion ends, so the frame that takes the lift back shows the same pixels: cut once
    // on the page instead, a device's edges at Fit were up to 65 levels from the frame's.
    holdPanel({ overflow: 'hidden', borderRadius: 16 });
    panel.setProperty('left', 220);
    engine.layout(root, constraints);
    setMotionLift(panel, LIFT);
    frame();
    const [lift] = renderer.takeSurfaceUpdate!(engine)!.lifts!;
    expect(lift!.clips).toBeDefined();
    expect(lift!.bitmap).toBeDefined();
    // Not drawn on the frame its picture is, which it would make later: on the next.
    expect(lift!.landing).toBeUndefined();
    const next = landingFrame();
    expect(next.landing).toBeDefined();
    expect(next.bitmap).toBeUndefined();
    expect(renderer.nextRepaint!()).toBeUndefined();
  });

  it('is sent with no landing picture when its motion ends away from where it rests', () => {
    holdPanel({ overflow: 'hidden', borderRadius: 16 });
    panel.setProperty('left', 220);
    engine.layout(root, constraints);
    setMotionLift(panel, { ...LIFT, layers: [{ ...LIFT.layers[0]!, x: 40 }] });
    frame();
    const [lift] = renderer.takeSurfaceUpdate!(engine)!.lifts!;
    expect(lift!.clips).toBeDefined();
    expect(lift!.landing).toBeUndefined();
  });

  /** Puts the panel in a box of its own with \`props\`. */
  function holdPanel(props: Record<string, unknown>): void {
    const holder = graph.createNode('holder', UiNodeType.Box);
    holder.setProperty('width', 300);
    holder.setProperty('height', 200);
    for (const [name, value] of Object.entries(props)) {
      holder.setProperty(name as never, value as never);
    }
    graph.detachNode(panel);
    graph.appendChild(holder, panel);
    graph.appendChild(root, holder);
    engine.layout(root, constraints);
  }

  it('counts each time it is drawn on the canvas instead, by why', () => {
    setMotionLift(panel, LIFT);
    frame();
    expect(renderer.takeLiftRefusals()).toEqual({});
    // In an opacity group, which blends it with what is around it.
    holdPanel({ opacity: 0.5, backgroundColor: '#000000' });
    frame();
    expect(renderer.takeLiftRefusals()).toEqual({ group: 1 });
    // Taken, the count starts again.
    expect(renderer.takeLiftRefusals()).toEqual({});
  });

  it("is sent under a turned ancestor with the turn in its base, and a landing picture on the screen's grid", () => {
    holdPanel({
      transform: { x: 150, y: 100, translateX: 0, translateY: 0, scaleX: 1, scaleY: 1, rotation: Math.PI / 6 }
    });
    setMotionLift(panel, LIFT);
    frame();
    expect(renderer.takeLiftRefusals()).toEqual({});
    const [lift] = renderer.takeSurfaceUpdate!(engine)!.lifts!;
    const turn = Math.PI / 6;
    expect(lift!.base.a).toBeCloseTo(Math.cos(turn));
    expect(lift!.base.b).toBeCloseTo(Math.sin(turn));
    expect(lift!.base.c).toBeCloseTo(-Math.sin(turn));
    expect(lift!.base.d).toBeCloseTo(Math.cos(turn));
    expect(lift!.bitmap).toBeDefined();
    // Its picture in layout pixels at 2 a pixel, the scale of the map at 2 device pixels a CSS pixel.
    expect(lift!.extent.width * 2).toBeCloseTo((lift!.bitmap as unknown as { width: number }).width);
    expect(filled(main, '#123456')).toBe(false);
    const next = landingFrame();
    expect(next.landing).toBeDefined();
    expect(next.landingAt).toBeDefined();
  });

  it('says its landing picture still holds when it is sent again without a new picture', () => {
    holdPanel({
      transform: { x: 150, y: 100, translateX: 0, translateY: 0, scaleX: 1, scaleY: 1, rotation: Math.PI / 6 }
    });
    setMotionLift(panel, LIFT);
    frame();
    renderer.takeSurfaceUpdate!(engine);
    landingFrame();
    // Its motion described again, a little later: sent again, its picture as it was.
    setMotionLift(panel, {
      ...LIFT,
      layers: [{ ...LIFT.layers[0]!, opacity: { ...(LIFT.layers[0]!.opacity as object), startedAt: 1010 } as never }]
    });
    graph.markDirty(root, DirtyFlags.Paint);
    frame();
    const [lift] = renderer.takeSurfaceUpdate!(engine)!.lifts!;
    expect(lift!.bitmap).toBeUndefined();
    expect(lift!.landing).toBeUndefined();
    expect(lift!.keepsLanding).toBe(true);
    expect(lift!.landingAt).toBeDefined();
  });

  it("is sent under a mirrored ancestor with the mirror in its base, and a landing picture on the screen's grid", () => {
    holdPanel({ transform: { x: 150, y: 100, translateX: 0, translateY: 0, scaleX: -1, scaleY: 1, rotation: 0 } });
    setMotionLift(panel, LIFT);
    frame();
    expect(renderer.takeLiftRefusals()).toEqual({});
    const [lift] = renderer.takeSurfaceUpdate!(engine)!.lifts!;
    expect(lift!.base.a).toBeCloseTo(-1);
    expect(lift!.base.d).toBeCloseTo(1);
    // Mirrored about the holder's middle, 150 across.
    expect(lift!.base.e).toBeCloseTo(300);
    // Its picture unmirrored, at 2 device pixels a layout pixel: the page mirrors it.
    expect(lift!.extent.width * 2).toBeCloseTo((lift!.bitmap as unknown as { width: number }).width);
    expect(filled(main, '#123456')).toBe(false);
    const next = landingFrame();
    expect(next.landing).toBeDefined();
    expect(next.landingAt).toBeDefined();
  });

  it('is sent under a clip a turn put askew, the clip in its own units with its map to the page', () => {
    holdPanel({
      overflow: 'hidden',
      borderRadius: 12,
      transform: { x: 150, y: 100, translateX: 0, translateY: 0, scaleX: 1, scaleY: 1, rotation: Math.PI / 6 }
    });
    // Across the holder's right edge, which cuts it.
    panel.setProperty('left', 250);
    engine.layout(root, constraints);
    setMotionLift(panel, LIFT);
    frame();
    expect(renderer.takeLiftRefusals()).toEqual({});
    const [lift] = renderer.takeSurfaceUpdate!(engine)!.lifts!;
    expect(lift!.clips).toHaveLength(1);
    const [clip] = lift!.clips!;
    expect(clip).toMatchObject({ x: 0, y: 0, width: 300, height: 200, radius: [12, 12, 12, 12] });
    const turn = Math.PI / 6;
    expect(clip!.map![0]).toBeCloseTo(Math.cos(turn));
    expect(clip!.map![1]).toBeCloseTo(Math.sin(turn));
    expect(clip!.map![2]).toBeCloseTo(-Math.sin(turn));
    expect(clip!.map![3]).toBeCloseTo(Math.cos(turn));
    // The holder's middle stays where it is.
    expect(clip!.map![0] * 150 + clip!.map![2] * 100 + clip!.map![4]).toBeCloseTo(150);
    expect(clip!.map![1] * 150 + clip!.map![3] * 100 + clip!.map![5]).toBeCloseTo(100);
    expect(filled(main, '#123456')).toBe(false);
    // Cut by it as the frame cuts it, for where it lands.
    expect(landingFrame().landing).toBeDefined();
  });

  it('leaves out a clip a turn put askew that holds all of where it goes', () => {
    holdPanel({
      overflow: 'hidden',
      transform: { x: 150, y: 100, translateX: 0, translateY: 0, scaleX: 1, scaleY: 1, rotation: Math.PI / 6 }
    });
    // In the holder's middle, where all the box its turned picture covers is inside the holder.
    panel.setProperty('left', 100);
    panel.setProperty('top', 70);
    engine.layout(root, constraints);
    setMotionLift(panel, LIFT);
    frame();
    expect(renderer.takeLiftRefusals()).toEqual({});
    const [lift] = renderer.takeSurfaceUpdate!(engine)!.lifts!;
    expect(lift!.clips).toBeUndefined();
  });

  describe('inside a rasterize node', () => {
    beforeEach(() => {
      holdPanel({ rasterize: true, backgroundColor: '#abcdef' });
      for (let drawn = 0; drawn < 4; drawn++) {
        graph.markDirty(root, DirtyFlags.Paint);
        frame();
      }
      renderer.takeSurfaceUpdate!(engine);
      renderer.takeLiftRefusals();
    });

    /** Lifts the panel as \`MotionLifts\` does: marked, so the frame takes it off the canvas. */
    function lift(): void {
      setMotionLift(panel, LIFT);
      graph.markDirty(panel, DirtyFlags.Paint);
      frame();
    }

    it('goes to the page on the frame it is lifted, not baked into the kept pixels', () => {
      lift();
      expect(renderer.takeSurfaceUpdate!(engine)!.lifts).toHaveLength(1);
      expect(renderer.takeLiftRefusals()).toEqual({});
      expect(filled(main, '#123456')).toBe(false);
    });

    it('is left out of the pixels kept again on the next frame, and drawn in them once put back', () => {
      lift();
      renderer.takeSurfaceUpdate!(engine);
      const clear = (): void => {
        for (const context of [main, ...pictures]) {
          context.calls.length = 0;
        }
      };
      clear();
      graph.markDirty(root, DirtyFlags.Paint);
      frame();
      expect(pictures.some(each => filled(each, '#abcdef'))).toBe(true);
      expect([main, ...pictures].some(each => filled(each, '#123456'))).toBe(false);
      clear();
      setMotionLift(panel, null);
      graph.markDirty(panel, DirtyFlags.Paint);
      frame();
      expect(renderer.takeSurfaceUpdate!(engine)!.liftsGone).toHaveLength(1);
      expect(pictures.some(each => filled(each, '#123456'))).toBe(true);
      expect(renderer.takeLiftRefusals()).toEqual({});
    });
  });

  it('sends nothing more while nothing in it changes, and a new picture once something does', () => {
    setMotionLift(panel, LIFT);
    frame();
    renderer.takeSurfaceUpdate!(engine);
    graph.markDirty(panel, DirtyFlags.Paint);
    frame();
    expect(renderer.takeSurfaceUpdate!(engine)?.lifts).toBeUndefined();
    label.setProperty('backgroundColor', '#fedcba');
    graph.markDirty(label, DirtyFlags.Paint);
    frame();
    expect(renderer.takeSurfaceUpdate!(engine)!.lifts![0]!.bitmap).toBeDefined();
  });

  it('is drawn on the canvas again, and let go of on the page, once it is put back', () => {
    setMotionLift(panel, LIFT);
    frame();
    const id = renderer.takeSurfaceUpdate!(engine)!.lifts![0]!.id;
    setMotionLift(panel, null);
    graph.markDirty(panel, DirtyFlags.Paint);
    main.calls.length = 0;
    frame();
    expect(renderer.takeSurfaceUpdate!(engine)!.liftsGone).toEqual([id]);
    expect(filled(main, '#123456')).toBe(true);
  });

  it('copies its text from the text cache into its picture, as the frame draws it, not drawing it again', () => {
    // Drawn directly into the picture, a tray's text in Mockz moved a device pixel as the frame took it back.
    const surface = new CanvasSurface(new FakeCanvasHost(main));
    surface.setLogicalSize(400, 300, 2);
    renderer = new Canvas2DRenderer({ surface, textCache: true, scrollLayers: true, liveDisplayLists: false });
    const text = graph.createNode('name', UiNodeType.Text);
    text.setProperty('text', 'Cold Pressed Rosin');
    text.setProperty('fontSize', 16);
    graph.appendChild(panel, text);
    engine.layout(root, constraints);
    frame();
    const glyphs = (): number =>
      [main, ...pictures].reduce(
        (count, each) => count + each.calls.filter(call => call.name === 'fillText').length,
        0
      );
    expect(glyphs()).toBeGreaterThan(0);
    for (const each of [main, ...pictures]) {
      each.calls.length = 0;
    }
    setMotionLift(panel, LIFT);
    graph.markDirty(panel, DirtyFlags.Paint);
    frame();
    expect(renderer.takeSurfaceUpdate!(engine)!.lifts![0]!.bitmap).toBeDefined();
    expect(glyphs()).toBe(0);
  });

  it('is sent as a fill when it paints one colour and nothing else', () => {
    graph.detachNode(label);
    engine.layout(root, constraints);
    setMotionLift(panel, LIFT);
    frame();
    const [lift] = renderer.takeSurfaceUpdate!(engine)!.lifts!;
    expect(lift!.bitmap).toBeUndefined();
    expect(lift!.color).toBe('#123456');
  });

  it("holds a focused field's caret as it is, for the length of a move", () => {
    const field = graph.createNode('field', UiNodeType.EditableText);
    field.setProperty('value', 'Jun');
    graph.appendChild(panel, field);
    engine.layout(root, constraints);
    const model = editorFor(field);
    model.select(3);
    model.focused = true;
    setMotionLift(panel, LIFT);
    main.calls.length = 0;
    frame();
    expect(renderer.takeSurfaceUpdate!(engine)!.lifts![0]!.bitmap).toBeDefined();
    expect(filled(main, '#123456')).toBe(false);
  });

  it('takes the clips that cut it to the page, and is not drawn on the canvas', () => {
    const frameBox = graph.createNode('frame', UiNodeType.Box);
    frameBox.setProperty('width', 80);
    frameBox.setProperty('height', 80);
    frameBox.setProperty('overflow', 'hidden');
    graph.detachNode(panel);
    graph.appendChild(frameBox, panel);
    graph.appendChild(root, frameBox);
    engine.layout(root, constraints);
    setMotionLift(panel, LIFT);
    main.calls.length = 0;
    frame();
    const [lift] = renderer.takeSurfaceUpdate!(engine)!.lifts!;
    expect(lift!.clips).toEqual([{ x: 0, y: 0, width: 80, height: 80, radius: [0, 0, 0, 0] }]);
    expect(filled(main, '#123456')).toBe(false);
  });
});

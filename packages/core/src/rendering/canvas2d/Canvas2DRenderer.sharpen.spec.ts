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
import { FakeCanvasHost, RecordingCanvasContext, type RecordedCall } from '../RenderTestUtils';
import { Canvas2DRenderer } from './Canvas2DRenderer';
import { CanvasSurface } from './CanvasSurface';
import { REST_MS } from './RasterCache';

const WIDTH = 400;
const HEIGHT = 300;
/** A line under the board, which has nothing to do with it. */
const STATUS = 20;
const COLUMNS = 4;
const ROWS = 3;

/** The time every canvas and renderer of a spec runs on, and what drawing costs of it. */
let clock = 0;
/** Milliseconds a kept subtree's walk takes, a shrink of its pixels, and sending a picture. */
const cost = { walk: 0, shrink: 0, send: 0 };

/** A canvas that remembers what is drawn on it now, and charges the clock for it. */
class Canvas {
  private readonly context: RecordingCanvasContext;
  constructor(
    private wide: number,
    private high: number,
    private readonly kept: boolean
  ) {
    const context = new RecordingCanvasContext({ transform: true });
    const { fillRect, drawImage, clearRect } = context;
    context.fillRect = (...args) => {
      // A card's own background, filled once a walk.
      clock += kept && args[2] === 80 ? cost.walk : 0;
      fillRect.apply(context, args);
    };
    context.drawImage = (...args: unknown[]) => {
      clock += kept ? cost.shrink : 0;
      const [from, ...rest] = args;
      const source = from instanceof Canvas ? from.holds() : from;
      drawImage.apply(context, [source, ...rest] as unknown as Parameters<typeof drawImage>);
    };
    context.clearRect = (...args) => {
      const [x, y, width, height] = args;
      const m = context.getTransform!();
      if (m.a === 1 && m.e === 0 && m.f === 0 && x === 0 && y === 0 && width >= this.wide && height >= this.high) {
        // Nothing is left on it.
        context.calls.length = 0;
        return;
      }
      clearRect.apply(context, args);
    };
    this.context = context;
  }
  get width(): number {
    return this.wide;
  }
  set width(width: number) {
    this.wide = width;
    this.context.calls.length = 0;
  }
  get height(): number {
    return this.high;
  }
  set height(height: number) {
    this.high = height;
    this.context.calls.length = 0;
  }
  getContext(): OffscreenCanvasRenderingContext2D {
    return this.context as unknown as OffscreenCanvasRenderingContext2D;
  }
  /** What is on it: the calls that draw, with where each was drawn. */
  holds(): string {
    return JSON.stringify(this.context.calls.filter(draws));
  }
  transferToImageBitmap(): object {
    clock += this.kept ? 0 : cost.send / 4;
    const bitmap: Picture = {
      width: this.wide,
      height: this.high,
      calls: this.context.calls.filter(draws),
      holds: this.holds(),
      close() {}
    };
    this.context.calls.length = 0;
    return bitmap;
  }
}

/** What a canvas held when it was sent: an `ImageBitmap`'s stand-in. */
interface Picture {
  readonly width: number;
  readonly height: number;
  readonly calls: readonly RecordedCall[];
  readonly holds: string;
  close(): void;
}

function draws(call: RecordedCall): boolean {
  return ['fillRect', 'clearRect', 'drawImage', 'set:fillStyle', 'setTransform'].includes(call.name);
}

/** How far apart the pixels of a tile that are compared lie. */
const SAMPLE = 16;

/** Gives a tile's sampled pixels what a picture sent for it, or for a part of it, has there. */
function paintSamples(samples: Map<string, string>, picture: Picture, left: number, top: number): void {
  const first = (from: number): number => Math.ceil((from - SAMPLE / 2) / SAMPLE) * SAMPLE + SAMPLE / 2;
  for (let y = first(top); y < top + picture.height; y += SAMPLE) {
    for (let x = first(left); x < left + picture.width; x += SAMPLE) {
      let [scaleX, scaleY, moveX, moveY] = [1, 1, 0, 0];
      let style = '';
      let shown = '';
      for (const { name, args } of picture.calls) {
        if (name === 'setTransform') {
          [scaleX, , , scaleY, moveX, moveY] = args as [number, number, number, number, number, number];
        } else if (name === 'set:fillStyle') {
          style = String(args[0]);
        } else if (name === 'fillRect' || name === 'clearRect') {
          const [boxX, boxY, width, height] = args as [number, number, number, number];
          const inX = (x + 0.5 - left - moveX) / scaleX - boxX;
          const inY = (y + 0.5 - top - moveY) / scaleY - boxY;
          if (inX >= 0 && inY >= 0 && inX < width && inY < height) {
            shown = name === 'fillRect' ? style : '';
          }
        }
      }
      samples.set(`${x} ${y}`, shown);
    }
  }
}

/** The page: each layer as the updates so far leave it. */
class Page {
  readonly layers = new Map<
    number,
    { place: string; holds: string; tile: boolean; x: number; y: number; samples: Map<string, string> }
  >();
  apply(update: SurfaceFrameUpdate | null): void {
    for (const sent of update?.layers ?? []) {
      if (sent.floor === true) {
        continue;
      }
      const layer = this.layers.get(sent.id) ?? {
        place: '',
        holds: '',
        tile: sent.overlay === true,
        x: 0,
        y: 0,
        samples: new Map<string, string>()
      };
      this.layers.set(sent.id, layer);
      if (sent.x !== undefined) {
        layer.place = [sent.x, sent.y, sent.width, sent.height].map(n => n!.toFixed(3)).join(' ');
        layer.x = sent.x + sent.width! / 2;
        layer.y = sent.y! + sent.height! / 2;
      }
      if (sent.empty === true) {
        layer.holds = '';
        layer.samples.clear();
      }
      if (sent.bitmap !== undefined) {
        const picture = sent.bitmap as unknown as Picture;
        if (layer.tile) {
          if (sent.region === undefined) {
            layer.samples.clear();
          }
          paintSamples(layer.samples, picture, sent.region?.x ?? 0, sent.region?.y ?? 0);
          layer.holds = [...layer.samples].map(([at, color]) => `${at} ${color}`).join(',');
        } else {
          expect(sent.region).toBeUndefined();
          layer.holds = picture.holds;
        }
      }
    }
    for (const id of update?.drops ?? []) {
      this.layers.delete(id);
    }
  }
  /** What it shows, whatever the ids: each layer's and each tile's place and pixels. */
  shows(tiles: boolean): string[] {
    return [...this.layers.values()]
      .filter(layer => layer.tile === tiles)
      .map(layer => `${layer.place} ${layer.holds}`)
      .sort();
  }
}

/** What a layer's pixels take after it holds at a scale before they are drawn at it. */
const SETTLE_MS = 150;

/** A board of cards under a camera, drawn by a renderer of its own for a page of its own. */
class Board {
  readonly page = new Page();
  readonly renderer: Canvas2DRenderer;
  readonly cards: UiNode[] = [];
  private readonly graph = new UiGraph();
  private readonly engine = new LayoutEngine(new CharacterCountTextMeasurer());
  private readonly root: UiNode;
  private readonly content: UiNode;
  private readonly status: UiNode;
  private frameId = 1;
  /** When the frame the renderer asked for is due; the runtime holds one such timer. */
  private timer: number | undefined;

  constructor() {
    const surface = new CanvasSurface(new FakeCanvasHost(new RecordingCanvasContext({ transform: true })));
    surface.setLogicalSize(WIDTH, HEIGHT + STATUS, 1);
    this.renderer = new Canvas2DRenderer({
      surface,
      textCache: false,
      scrollLayers: false,
      createLayerCanvas: (width, height) => new Canvas(width, height, true)
    });
    this.graph.setNodeRemovedListener((node, parent) => this.engine.detachNode(node, parent));
    this.root = this.graph.createNode('app', UiNodeType.Column);
    const board = this.box('board', 0, 0, WIDTH, HEIGHT);
    board.setProperty('surface', 'board');
    board.setProperty('overflow', 'hidden');
    this.content = this.box('content', 0, 0, WIDTH, HEIGHT);
    this.content.setProperty('surfaceContent', true);
    for (let i = 0; i < COLUMNS * ROWS; i++) {
      const x = (i % COLUMNS) * 100;
      const y = Math.floor(i / COLUMNS) * 100;
      // What is around a card is on the tiles, and the card a layer over them.
      const around = this.box(`around${i}`, x + 2, y + 2, 96, 96);
      around.setProperty('backgroundColor', '#202020');
      const card = this.box(`card${i}`, x + 10, y + 10, 80, 80);
      card.setProperty('backgroundColor', '#ffffff');
      card.setProperty('rasterize', true);
      this.graph.appendChild(this.content, around);
      this.graph.appendChild(this.content, card);
      this.cards.push(card);
    }
    this.graph.appendChild(board, this.content);
    this.graph.appendChild(this.root, board);
    this.status = this.box('status', 0, HEIGHT, WIDTH, STATUS);
    this.graph.appendChild(this.root, this.status);
    this.camera(1);
    this.engine.layout(this.root, Constraints.tight(WIDTH, HEIGHT + STATUS));
  }

  private box(id: string, left: number, top: number, width: number, height: number): UiNode {
    const node = this.graph.createNode(id, UiNodeType.Box);
    for (const [name, value] of Object.entries({ position: 'absolute', left, top, width, height })) {
      node.setProperty(name, value);
    }
    return node;
  }

  /** The camera, over the point of the board shown at the middle. */
  camera(scale: number, atX = WIDTH / 2, atY = HEIGHT / 2): void {
    this.set(this.content, 'transform', {
      scaleX: scale,
      scaleY: scale,
      translateX: WIDTH / 2 - scale * atX,
      translateY: HEIGHT / 2 - scale * atY
    });
  }

  /** The page starts or stops moving the camera, as the runtime passes it on. */
  moving(moving: boolean): void {
    this.renderer.surfaceMoving('board', moving);
    if (!moving) {
      this.graph.markDirty(this.root, DirtyFlags.Paint);
    }
  }

  paint(card: number, color: string): void {
    this.set(this.cards[card]!, 'backgroundColor', color);
  }

  /** Something outside the board changes. */
  tick(): void {
    this.set(this.status, 'backgroundColor', `#1234${(16 + (this.frameId % 200)).toString(16)}`);
  }

  private set(node: UiNode, property: string, value: unknown): void {
    node.setProperty(property, value);
    this.graph.markDirty(node, propertyEffects(property));
  }

  /** One frame; what it sent, which the page now shows. With the timer `late`, a frame for something else comes first. */
  frame(late = false): SurfaceFrameUpdate | null {
    if (!late && this.timer !== undefined && this.timer <= clock) {
      this.timer = undefined;
      this.renderer.repaintComing();
    }
    this.graph.processEnvironmentDirty();
    const dirty = new Map<UiNode, DirtyFlags>();
    for (const node of this.graph.getDirtyNodes().take()) {
      dirty.set(node, node.dirtyFlags);
      node.dirtyFlags = DirtyFlags.None;
    }
    const collected = new UiFrame(this.frameId++, 0, dirty);
    this.engine.layoutForFrame(collected, Constraints.tight(WIDTH, HEIGHT + STATUS), this.root);
    this.renderer.render(this.root, {
      layout: this.engine,
      text: new CharacterCountTextMeasurer(),
      now: clock,
      changes: { frame: collected, geometryVersion: this.engine.geometryVersion, moved: this.engine.takeMoves() }
    });
    const update = this.renderer.takeSurfaceUpdate(this.engine);
    this.page.apply(update);
    const at = this.timer === undefined ? this.renderer.nextRepaint() : undefined;
    this.timer = at === undefined ? this.timer : Math.max(clock + 16, at);
    return update;
  }

  /** The frame the renderer asked for, when it is due, as the runtime gives it; null when it asked for none. */
  next(): SurfaceFrameUpdate | null | undefined {
    if (this.timer === undefined) {
      return undefined;
    }
    clock = Math.max(clock, this.timer);
    return this.frame();
  }

  /** Every frame it asks for, until it asks for none. */
  rest(): (SurfaceFrameUpdate | null)[] {
    const updates: (SurfaceFrameUpdate | null)[] = [];
    for (let update = this.next(); update !== undefined; update = this.next()) {
      updates.push(update);
      if (updates.length > 400) {
        throw new Error('It never stops asking for frames.');
      }
    }
    return updates;
  }
}

/** The layers of cards an update gives new pixels, in the order it sends them. */
function cardsIn(update: SurfaceFrameUpdate | null | undefined): number[] {
  const sent = (update?.layers ?? []).filter(
    layer => layer.overlay !== true && layer.floor !== true && layer.bitmap !== undefined
  );
  return [...new Set(sent.map(layer => layer.id))];
}

/**
 * When a zoom rests, every card of a board and every tile of what lies
 * around them is drawn again at its scale. It comes over several frames,
 * each with a budget, from the middle of the view outwards, and leaves
 * the page as drawing it all at once does.
 */
describe('a board drawn sharp once its zoom rests', () => {
  beforeEach(() => {
    clock = 1000;
    Object.assign(cost, { walk: 0, shrink: 0, send: 0 });
    vi.spyOn(performance, 'now').mockImplementation(() => clock);
    vi.stubGlobal(
      'OffscreenCanvas',
      class extends Canvas {
        constructor(width: number, height: number) {
          super(width, height, false);
        }
      }
    );
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  /** A board at rest at a zoom of 1, then zoomed, its zoom just rested: the next frame starts to draw it sharp. */
  function rested(scale: number, atX = WIDTH / 2, atY = HEIGHT / 2): Board {
    const board = new Board();
    board.camera(1, atX, atY);
    board.frame();
    board.rest();
    board.camera(scale, atX, atY);
    board.frame();
    clock += REST_MS;
    // The frame its cards first meet the scale in, and its tiles are drawn in.
    expect(cardsIn(board.next())).toEqual([]);
    clock += SETTLE_MS;
    return board;
  }

  /** The same, drawn by a renderer that has drawn nothing before and at no cost: all of it at once. */
  function atOnce(prepare: (board: Board) => void): Board {
    const { walk, shrink, send } = cost;
    Object.assign(cost, { walk: 0, shrink: 0, send: 0 });
    const board = new Board();
    prepare(board);
    board.frame();
    board.rest();
    Object.assign(cost, { walk, shrink, send });
    return board;
  }

  it('draws them all on the first frame when that is cheap', () => {
    const board = rested(1.05);
    expect(cardsIn(board.next())).toHaveLength(12);
  });

  it('draws every card and tile on the one frame of a renderer that draws only that', () => {
    const board = new Board();
    board.camera(1.05);
    const update = board.frame();
    expect(cardsIn(update)).toHaveLength(12);
    expect((update?.layers ?? []).filter(layer => layer.overlay === true)).toHaveLength(4);
  });

  it('spreads them over frames, the nearest the middle of the view first, and keeps what shows until each comes', () => {
    cost.walk = 5;
    const board = rested(1.05);
    const before = new Map([...board.page.layers].map(([id, { holds }]) => [id, holds]));
    const order: number[] = [];
    const perFrame: number[] = [];
    for (let update = board.next(); update !== undefined; update = board.next()) {
      const sent = cardsIn(update);
      if (sent.length > 0) {
        order.push(...sent);
        perFrame.push(sent.length);
      }
      // A card not drawn yet shows what it did, where it did.
      for (const [id, layer] of board.page.layers) {
        if (!layer.tile && !order.includes(id)) {
          expect(layer.holds).toBe(before.get(id));
        }
      }
    }
    // 12 ms a frame of walks of 5: two, and the first whatever it costs.
    expect(perFrame).toEqual([2, 2, 2, 2, 2, 2]);
    expect(new Set(order).size).toBe(12);
    const away = order.map(id => {
      const { x, y } = board.page.layers.get(id)!;
      return Math.round(Math.hypot(x - WIDTH / 2, y - HEIGHT / 2));
    });
    expect(away).toEqual([...away].sort((a, b) => a - b));
    expect(away[0]).toBeLessThan(away.at(-1)!);
    const fresh = atOnce(other => other.camera(1.05));
    expect(board.page.shows(false)).toEqual(fresh.page.shows(false));
    expect(board.page.shows(true)).toEqual(fresh.page.shows(true));
  });

  it('starts from the middle of the view, not of the board', () => {
    cost.walk = 30;
    const board = rested(1.05, 50, 50);
    const [first] = cardsIn(board.next());
    const { x, y } = board.page.layers.get(first!)!;
    expect([Math.round(x), Math.round(y)]).toEqual([50, 50]);
  });

  it('walks the board once a frame, however many cards wait', () => {
    cost.walk = 5;
    const board = rested(1.05);
    const walked = vi.spyOn(board.renderer as unknown as { drawLayer: () => boolean }, 'drawLayer');
    const perFrame: number[] = [];
    for (let frame = 0; frame < 20 && board.next() !== undefined; frame++) {
      perFrame.push(walked.mock.calls.length);
      walked.mockClear();
    }
    expect(perFrame.length).toBeGreaterThan(5);
    expect(Math.max(...perFrame)).toBe(12);
  });

  it('counts what sending a card takes, where an engine draws it only then', () => {
    cost.send = 5;
    const board = rested(1.05);
    const perFrame = board.rest().map(update => cardsIn(update).length);
    expect(perFrame.reduce((a, b) => a + b)).toBe(12);
    expect(Math.max(...perFrame)).toBeLessThan(12);
  });

  it('spreads the shrinks of a zoom out that only paused', () => {
    cost.shrink = 5;
    const board = new Board();
    board.frame();
    board.rest();
    board.camera(0.5);
    board.frame();
    clock += 150;
    const perFrame: number[] = [];
    const until = clock + REST_MS - 200;
    while (clock < until) {
      const update = board.next();
      if (update === undefined) {
        break;
      }
      perFrame.push(cardsIn(update).length);
    }
    expect(Math.max(...perFrame)).toBe(3);
    expect(perFrame.filter(n => n > 0).length).toBe(4);
  });

  it('draws a card that changed on the frame it changes, before any that only sharpens', () => {
    cost.walk = 5;
    const board = rested(1.05);
    board.next();
    board.paint(11, '#00ff12');
    clock += 16;
    const update = board.frame();
    const changed = [...board.page.layers.values()].filter(layer => !layer.tile && layer.holds.includes('#00ff12'));
    expect(changed).toHaveLength(1);
    const { holds } = (update!.layers.find(layer => layer.overlay !== true && layer.bitmap !== undefined)!.bitmap ??
      {}) as unknown as Picture;
    expect(holds).toContain('#00ff12');
  });

  it('goes on drawing one sharp a frame while another card changes on every frame', () => {
    cost.walk = 30;
    const board = rested(1.05);
    // The first frame is the one they wait for; each draws one of the other eleven.
    for (let i = 0; i < 11; i++) {
      board.paint(0, `#0000${(16 + i).toString(16)}`);
      clock += 16;
      board.frame();
    }
    const sharp = atOnce(fresh => fresh.camera(1.05)).page.shows(false);
    expect(board.page.shows(false).filter(shown => sharp.includes(shown))).toHaveLength(11);
  });

  it('leaves none blurred when something else on the page changes on the frames between', () => {
    cost.walk = 5;
    const board = rested(1.05);
    for (let i = 0; i < 30; i++) {
      board.tick();
      board.frame();
      clock += 8;
    }
    board.rest();
    expect(board.page.shows(false)).toEqual(atOnce(fresh => fresh.camera(1.05)).page.shows(false));
  });

  it('leaves none blurred when the next to come changes on a frame between', () => {
    cost.walk = 30;
    const fresh = atOnce(other => other.camera(1.05)).page;
    for (let card = 0; card < 12; card++) {
      const board = rested(1.05);
      board.next();
      // Before the frame asked for is due: a frame for this card alone.
      clock += 4;
      board.paint(card, '#00ff12');
      board.frame();
      board.rest();
      const other = (shown: string): boolean => !shown.includes('#00ff12');
      const sharp = fresh.shows(false);
      expect(board.page.shows(false).filter(shown => other(shown) && !sharp.includes(shown))).toEqual([]);
    }
  });

  it('leaves none blurred when a frame comes before they are due', () => {
    const board = new Board();
    board.frame();
    board.rest();
    board.camera(1.05);
    board.frame();
    clock += REST_MS;
    // The cards first meet the scale, and settle 120 ms on; the frame the board's tiles ask for comes before.
    board.next();
    clock += 16;
    board.renderer.repaintComing();
    board.frame();
    board.rest();
    expect(board.page.shows(false)).toEqual(atOnce(fresh => fresh.camera(1.05)).page.shows(false));
  });

  it('asks for no frame for one gone from view, nor for a rest put off by the zoom moving on', () => {
    cost.walk = 30;
    const board = rested(1.05);
    board.next();
    // Panned, by the app, away from what waits: the frame asked for finds none of it to draw.
    board.camera(1.05, WIDTH * 4, HEIGHT * 4);
    clock += 4;
    board.frame();
    board.rest();

    const moved = new Board();
    moved.frame();
    moved.rest();
    moved.camera(1.02);
    moved.frame();
    clock += 200;
    moved.camera(1.03);
    moved.frame();
    expect(moved.renderer.nextRepaint()).toBe(clock + REST_MS);
  });

  it('leaves none blurred when a frame for something else comes just as the zoom has rested', () => {
    const board = new Board();
    board.frame();
    board.rest();
    board.camera(1.05);
    board.frame();
    clock += REST_MS + 2;
    board.tick();
    board.frame(true);
    board.rest();
    expect(board.page.shows(false)).toEqual(atOnce(fresh => fresh.camera(1.05)).page.shows(false));
  });

  it('draws none sharp while the page pans, and the rest once it stops', () => {
    cost.walk = 30;
    const board = new Board();
    board.frame();
    board.rest();
    board.camera(1.4);
    board.frame();
    board.next();
    // Paused: the first of them is drawn at the zoom's step, the rest wait.
    expect(cardsIn(board.next())).toHaveLength(1);
    board.moving(true);
    const perFrame: number[] = [];
    for (let i = 1; i <= 6; i++) {
      // The first before the frame asked for is due.
      clock += i === 1 ? 4 : 16;
      board.camera(1.4, WIDTH / 2 + i * 2, HEIGHT / 2);
      perFrame.push(cardsIn(board.frame()).length);
    }
    expect(perFrame).toEqual([0, 0, 0, 0, 0, 0]);
    clock += 150;
    board.moving(false);
    board.frame();
    board.rest();
    const at = { scale: 1.4, x: WIDTH / 2 + 12, y: HEIGHT / 2 };
    expect(inView(board.page, at)).toEqual(inView(atOnce(fresh => fresh.camera(1.4, at.x, at.y)).page, at));
  });

  it('starts over at the new scale when the zoom moves on, and draws none at the old', () => {
    cost.walk = 5;
    const board = rested(1.05);
    board.next();
    board.next();
    board.moving(true);
    board.camera(1.12);
    clock += 16;
    expect(cardsIn(board.frame())).toEqual([]);
    board.moving(false);
    clock += 150;
    board.frame();
    board.rest();
    expect(board.page.shows(false)).toEqual(atOnce(fresh => fresh.camera(1.12)).page.shows(false));
  });

  it('ends with the page as drawing it all at once leaves it, whatever came meanwhile', () => {
    let seed = 7;
    const random = (): number => (seed = (Math.imul(seed, 1103515245) + 12345) & 0x7fffffff) / 0x7fffffff;
    for (let run = 0; run < 60; run++) {
      Object.assign(cost, { walk: random() * 20, shrink: random() * 6, send: random() * 4 });
      const board = new Board();
      const at = { scale: 1, x: WIDTH / 2, y: HEIGHT / 2 };
      const colors = new Map<number, string>();
      board.frame();
      const steps = 4 + Math.floor(random() * 12);
      for (let step = 0; step < steps; step++) {
        const what = random();
        if (what < 0.25) {
          at.scale = 0.5 + random() * 2;
        } else if (what < 0.45) {
          at.x = random() * WIDTH;
          at.y = random() * HEIGHT;
        } else if (what < 0.65) {
          const card = Math.floor(random() * 12);
          colors.set(card, `#00${(16 + step).toString(16)}${(100 + run).toString(16)}`);
          board.paint(card, colors.get(card)!);
        } else if (what < 0.85) {
          board.tick();
        }
        const moved = what < 0.45;
        if (moved) {
          board.moving(true);
          board.camera(at.scale, at.x, at.y);
        }
        clock += 16;
        board.frame();
        if (moved) {
          clock += 150;
          board.moving(false);
          board.frame();
        }
        if (random() < 0.5) {
          clock += REST_MS;
        }
        // Some frames of the spread, and then something else comes.
        for (let frames = Math.floor(random() * 6); frames > 0; frames--) {
          board.next();
        }
      }
      board.rest();
      const fresh = atOnce(other => {
        for (const [card, color] of colors) {
          other.paint(card, color);
        }
        other.camera(at.scale, at.x, at.y);
      });
      const view = (shown: Board): string[] => inView(shown.page, at);
      expect(view(board), `run ${run}`).toEqual(view(fresh));
    }
  });

  /**
   * What the page shows in the view: the cards and tiles out of it depend
   * on where the camera has been. So does the part of a pixel a card's
   * pixels start at: of a card, its place to within two pixels, the scale
   * it was drawn at and its colours.
   */
  function inView(page: Page, at: { scale: number; x: number; y: number }): string[] {
    const shown: string[] = [];
    for (const layer of page.layers.values()) {
      const column = Math.floor(layer.x / 100);
      const row = Math.floor(layer.y / 100);
      const place = layer.place.split(' ').map(Number) as [number, number, number, number];
      // A card by its own box: its layer has a margin, in which nothing shows.
      const [x, y, width, height] = layer.tile ? place : [column * 100 + 10, row * 100 + 10, 80, 80];
      const left = (x - at.x) * at.scale + WIDTH / 2;
      const top = (y - at.y) * at.scale + HEIGHT / 2;
      if (left < WIDTH - 1 && top < HEIGHT - 1 && left + width * at.scale > 1 && top + height * at.scale > 1) {
        if (layer.tile) {
          // Under a card nothing of a tile shows, and it may be left out there.
          const around = [...layer.samples].filter(([key]) => {
            const [pixelX, pixelY] = key.split(' ').map(Number) as [number, number];
            const [inX, inY] = [(x + pixelX / at.scale) % 100, (y + pixelY / at.scale) % 100];
            return inX < 9 || inX > 91 || inY < 9 || inY > 91;
          });
          shown.push(`tile ${layer.place} ${around.map(([key, color]) => `${key} ${color}`).join(',')}`);
        } else {
          expect(Math.abs(layer.x - (column * 100 + 50)) * at.scale).toBeLessThan(2);
          expect(Math.abs(layer.y - (row * 100 + 50)) * at.scale).toBeLessThan(2);
          const scale = /setTransform\\*",\\*"args\\*":\[([^,]*),/.exec(layer.holds)![1];
          shown.push(`card ${column} ${row} at ${scale}: ${layer.holds.match(/#[0-9a-f]+/g)!.join(' ')}`);
        }
      }
    }
    return shown.sort();
  }
});

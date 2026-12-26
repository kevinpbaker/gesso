import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import type { SurfaceLayerUpdate } from 'gesso-core/internal';

import { LiftCanvas } from './LiftCanvas';
import { SurfaceHost } from './SurfaceHost';

/**
 * A WebGL context that draws into a grid of cells, one a surface unit, and
 * keeps for each the pictures drawn on it this frame: enough of the stencil
 * test to say which tile a cell shows, not what colour. Constants are their
 * own names; the camera is the identity (box at 0,0, scale 1, one device
 * pixel a CSS pixel), so a layer's rect is its cells.
 */
function fakeGl(size: number): {
  gl: WebGL2RenderingContext;
  drawn: () => string[][];
  /** Where the layers' camera put the content's corner, in device pixels, and its scale: the last frame's. */
  camera: () => number[];
} {
  const cells: string[][] = Array.from({ length: size * size }, () => []);
  const stencil = new Uint8Array(size * size);
  const textureTags = new Map<object, string>();
  let bound: object | null = null;
  let rect = [0, 0, 0, 0];
  let opacity = 1;
  let camera = [0, 0, 1];
  let stencilOn = false;
  let colorOn = true;
  let clearStencil = 0;
  let func: [string, number] = ['ALWAYS', 0];
  let pass = 'KEEP';
  const passes = (value: number): boolean =>
    func[0] === 'ALWAYS' || (func[0] === 'EQUAL' && func[1] === value) || (func[0] === 'GREATER' && func[1] > value);
  const upload = (args: readonly unknown[]): void => {
    const bitmap = args[args.length - 1] as { tag?: string } | null;
    if (bound !== null && bitmap?.tag !== undefined) {
      textureTags.set(bound, bitmap.tag);
    }
  };
  const calls: Record<string, (...args: never[]) => unknown> = {
    isContextLost: () => false,
    createTexture: () => ({}),
    createProgram: () => ({}),
    createShader: () => ({}),
    createBuffer: () => ({}),
    createVertexArray: () => ({}),
    createFramebuffer: () => ({}),
    getProgramParameter: () => true,
    getShaderParameter: () => true,
    getUniformLocation: (_program: object, name: string) => ({ name }),
    bindTexture: (_target: string, texture: object | null) => (bound = texture),
    texImage2D: (...args: never[]) => upload(args),
    texSubImage2D: (...args: never[]) => upload(args),
    uniform4f: (at: { name: string }, x: number, y: number, width: number, height: number) =>
      at.name === 'rect' && (rect = [x, y, width, height]),
    uniform1f: (at: { name: string }, value: number) => at.name === 'opacity' && (opacity = value),
    uniform3f: (at: { name: string }, x: number, y: number, scale: number) =>
      at.name === 'camera' && (camera = [x, y, scale]),
    enable: (cap: string) => cap === 'STENCIL_TEST' && (stencilOn = true),
    disable: (cap: string) => cap === 'STENCIL_TEST' && (stencilOn = false),
    colorMask: (red: boolean) => (colorOn = red),
    clearStencil: (value: number) => (clearStencil = value),
    stencilFunc: (name: string, ref: number) => (func = [name, ref]),
    stencilOp: (_fail: string, _zfail: string, zpass: string) => (pass = zpass),
    clear: (bits: string) => {
      if (bits === 'COLOR_BUFFER_BIT') {
        for (const cell of cells) {
          cell.length = 0;
        }
      } else if (bits === 'STENCIL_BUFFER_BIT') {
        stencil.fill(clearStencil);
      }
    },
    drawArrays: () => {
      // A texture given no tagged pixels is the clear one a tile painted clear is drawn with.
      const tag = bound === null ? undefined : (textureTags.get(bound) ?? 'clear');
      if (tag === undefined) {
        return;
      }
      const [x, y, width, height] = rect;
      for (let row = Math.max(0, y); row < Math.min(size, y + height); row++) {
        for (let col = Math.max(0, x); col < Math.min(size, x + width); col++) {
          const at = row * size + col;
          if (stencilOn && !passes(stencil[at]!)) {
            continue;
          }
          if (stencilOn && pass === 'REPLACE') {
            stencil[at] = func[1];
          } else if (stencilOn && pass === 'INCR') {
            stencil[at]!++;
          }
          if (colorOn && opacity > 0) {
            cells[at]!.push(opacity === 1 ? tag : `${tag}@${opacity}`);
          }
        }
      }
    }
  };
  const gl = new Proxy(calls, {
    get: (target, name: string) => target[name] ?? (/^[A-Z0-9_]+$/.test(name) ? name : () => undefined)
  });
  return {
    gl: gl as unknown as WebGL2RenderingContext,
    drawn: () => cells.map(cell => [...cell]),
    camera: () => [...camera]
  };
}

class FakeElement {
  readonly style: Record<string, string> = { cssText: '' };
  width = 0;
  height = 0;
  clientWidth = 64;
  clientHeight = 64;
  constructor(private readonly context: unknown = null) {}
  addEventListener(): void {}
  removeEventListener(): void {}
  setAttribute(): void {}
  insertBefore(): void {}
  remove(): void {}
  getContext(kind: string): unknown {
    return kind === 'webgl2' ? this.context : null;
  }
  getBoundingClientRect(): { left: number; top: number } {
    return { left: 0, top: 0 };
  }
}

const bitmap = (tag: string): ImageBitmap => ({ tag, close: () => {} }) as unknown as ImageBitmap;

/** A tile of what the content paints besides its layers, at a level whose tiles are `span` units wide. */
function tile(id: number, x: number, y: number, span: number, tag: string): SurfaceLayerUpdate {
  return { id, surface: 's', x, y, width: span, height: span, bitmap: bitmap(tag), overlay: true };
}

describe('SurfaceHost tiles', () => {
  let host: SurfaceHost;
  let drawn: () => string[][];
  let drawnCamera: () => number[];
  let frame: (() => void) | null;

  beforeEach(() => {
    const fake = fakeGl(64);
    drawn = fake.drawn;
    drawnCamera = fake.camera;
    frame = null;
    vi.stubGlobal('document', { createElement: () => new FakeElement(fake.gl) });
    vi.stubGlobal('getComputedStyle', () => ({ position: 'relative' }));
    vi.stubGlobal('window', { devicePixelRatio: 1, addEventListener: () => {}, removeEventListener: () => {} });
    vi.stubGlobal('requestAnimationFrame', (run: () => void) => {
      frame = run;
      return 1;
    });
    vi.stubGlobal('cancelAnimationFrame', () => {});
    host = new SurfaceHost(
      new FakeElement() as unknown as HTMLElement,
      new FakeElement() as unknown as HTMLCanvasElement,
      () => {}
    );
  });

  afterEach(() => {
    host.dispose();
    vi.unstubAllGlobals();
  });

  function draw(): string[][] {
    const run = frame;
    frame = null;
    run?.();
    return drawn();
  }

  it('draws once more after the last change where WebGL is shown a draw late, and no more than once', () => {
    host.dispose();
    vi.stubGlobal('navigator', {
      userAgent: 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.0 Safari/605.1.15'
    });
    host = new SurfaceHost(
      new FakeElement() as unknown as HTMLElement,
      new FakeElement() as unknown as HTMLCanvasElement,
      () => {}
    );
    const change = (tag: string): void => {
      host.apply({
        surfaces: [{ id: 's', x: 0, y: 0, width: 64, height: 64, background: null }],
        layers: [tile(2, 0, 0, 32, tag)],
        drops: []
      });
    };
    change('rest');
    draw();
    // A change while the last draw waits to be pushed out: its own draw does that, and is pushed out in turn.
    change('hovered');
    expect(draw()[0]).toEqual(['hovered']);
    expect(frame).not.toBeNull();
    expect(draw()[0]).toEqual(['hovered']);
    expect(frame).toBeNull();
  });

  it('draws a change once where WebGL is shown at once', () => {
    host.apply({
      surfaces: [{ id: 's', x: 0, y: 0, width: 64, height: 64, background: null }],
      layers: [tile(2, 0, 0, 32, 'hovered')],
      drops: []
    });
    expect(draw()[0]).toEqual(['hovered']);
    expect(frame).toBeNull();
  });

  it('draws the content on whole device pixels while the camera lies between them, as a pan’s does', () => {
    vi.stubGlobal('window', { devicePixelRatio: 1.25, addEventListener: () => {}, removeEventListener: () => {} });
    host.apply({
      surfaces: [{ id: 's', x: 10, y: 0, width: 64, height: 64, background: null }],
      layers: [{ id: 1, surface: 's', x: 0, y: 0, width: 32, height: 32, bitmap: bitmap('frame') }],
      drops: []
    });
    // A pan's camera mid-move: the page's frame shows it before its stop puts it on a whole pixel.
    host.command({ kind: 'set', id: 's', camera: { x: 3.3, y: -2.3, scale: 0.62 }, seq: 1 });
    draw();
    // (10 + 3.3) × 1.25 = 16.625 and -2.3 × 1.25 = -2.875: drawn there, every layer was resampled and its text blurred.
    expect(drawnCamera()).toEqual([17, -3, 0.62 * 1.25]);
  });

  it('shows each place of a zoom’s new level from its new tile alone, and the old level only where no new tile is yet', () => {
    host.apply({
      surfaces: [{ id: 's', x: 0, y: 0, width: 64, height: 64, background: null }],
      layers: [
        // The frame's kept picture, under every tile.
        { id: 1, surface: 's', x: 0, y: 0, width: 64, height: 64, bitmap: bitmap('frame') },
        // The level the zoom left: 32-unit tiles, still on the page.
        tile(2, 0, 0, 32, 'old'),
        tile(3, 32, 0, 32, 'old'),
        // The new level's first tiles, finer, over the first old one.
        tile(7, 0, 0, 16, 'new'),
        tile(8, 16, 0, 16, 'new')
      ],
      drops: []
    });
    const cells = draw();
    const at = (x: number, y: number): string[] => cells[y * 64 + x]!;
    // Where a new tile is, the old one under it is not drawn: a tint on both showed twice as dark.
    expect(at(5, 5)).toEqual(['frame', 'new']);
    expect(at(20, 10)).toEqual(['frame', 'new']);
    // Where none is yet, the old tile still covers the view.
    expect(at(5, 20)).toEqual(['frame', 'old']);
    expect(at(40, 5)).toEqual(['frame', 'old']);
    // Beyond every tile, the frame alone.
    expect(at(40, 40)).toEqual(['frame']);
    expect(cells.every(cell => cell.filter(tag => tag !== 'frame').length <= 1)).toBe(true);
  });

  it('shows nothing older where a tile is painted clear: no old level, no floor', () => {
    host.apply({
      surfaces: [{ id: 's', x: 0, y: 0, width: 64, height: 64, background: null }],
      layers: [
        // The floor, coarse, under everything.
        { id: 1, surface: 's', x: 0, y: 0, width: 64, height: 64, bitmap: bitmap('floor'), floor: true },
        // The level the zoom left, a name on it, still on the page.
        tile(2, 0, 0, 32, 'old'),
        // The new level: one tile with pixels, one painted clear where the name was.
        tile(7, 0, 0, 16, 'new'),
        { id: 8, surface: 's', x: 16, y: 0, width: 16, height: 16, overlay: true, empty: true }
      ],
      drops: []
    });
    const cells = draw();
    const at = (x: number, y: number): string[] => cells[y * 64 + x]!;
    expect(at(5, 5)).toEqual(['new']);
    // Painted clear: nothing, neither the old level's name nor the floor under it.
    expect(at(20, 5)).toEqual([]);
    // No new tile yet: the old level.
    expect(at(5, 20)).toEqual(['old']);
    // No tile at all: the floor, rather than a hole.
    expect(at(40, 40)).toEqual(['floor']);
    // Pixels come for the clear tile: it shows them.
    host.apply({ surfaces: [], layers: [{ id: 8, surface: 's', bitmap: bitmap('filled') }], drops: [] });
    expect(draw()[5 * 64 + 20]).toEqual(['filled']);
    // Painted clear again.
    host.apply({ surfaces: [], layers: [{ id: 8, surface: 's', empty: true }], drops: [] });
    expect(draw()[5 * 64 + 20]).toEqual([]);
  });

  it('shows the newest floor level where it is painted, and the level before only where it is not yet', () => {
    host.apply({
      surfaces: [{ id: 's', x: 0, y: 0, width: 64, height: 64, background: null }],
      layers: [
        { id: 1, surface: 's', x: 0, y: 0, width: 64, height: 64, bitmap: bitmap('before'), floor: true },
        { id: 5, surface: 's', x: 0, y: 0, width: 32, height: 32, bitmap: bitmap('newer'), floor: true },
        tile(9, 48, 48, 16, 'tile')
      ],
      drops: []
    });
    const cells = draw();
    const at = (x: number, y: number): string[] => cells[y * 64 + x]!;
    // One floor a place, never both: a tint on each showed twice as dark.
    expect(at(5, 5)).toEqual(['newer']);
    expect(at(40, 5)).toEqual(['before']);
    expect(at(50, 50)).toEqual(['tile']);
  });

  it('draws only what a layer’s cut leaves of it, and all of it again once a place comes without one', () => {
    host.apply({
      surfaces: [{ id: 's', x: 0, y: 0, width: 64, height: 64, background: null }],
      // A tall picture kept of a frame made short again: 48 units of it kept, 16 of them its box now.
      layers: [
        {
          id: 1,
          surface: 's',
          x: 0,
          y: 0,
          width: 16,
          height: 48,
          cut: { width: 16, height: 16 },
          bitmap: bitmap('frame')
        }
      ],
      drops: []
    });
    let cells = draw();
    expect(cells[5 * 64 + 5]).toEqual(['frame']);
    // Below its box, where the frames under it are laid out now, nothing of it.
    expect(cells[30 * 64 + 5]).toEqual([]);
    host.apply({ surfaces: [], layers: [{ id: 1, surface: 's', x: 0, y: 0, width: 16, height: 48 }], drops: [] });
    cells = draw();
    expect(cells[30 * 64 + 5]).toEqual(['frame']);
  });

  it('draws a layer at the opacity sent with it, and none at none', () => {
    host.apply({
      surfaces: [{ id: 's', x: 0, y: 0, width: 64, height: 64, background: null }],
      layers: [
        { id: 1, surface: 's', x: 0, y: 0, width: 16, height: 16, bitmap: bitmap('name') },
        { id: 2, surface: 's', x: 32, y: 0, width: 16, height: 16, bitmap: bitmap('other') },
        tile(3, 0, 32, 32, 'tile')
      ],
      drops: []
    });
    draw();
    // A fade from the boxes above the name: a number, with no pixels.
    host.apply({ surfaces: [], layers: [{ id: 1, surface: 's', opacity: 0.5 }], drops: [] });
    let cells = draw();
    expect(cells[5 * 64 + 5]).toEqual(['name@0.5']);
    // The tiles and the other layer keep theirs.
    expect(cells[5 * 64 + 40]).toEqual(['other']);
    expect(cells[40 * 64 + 5]).toEqual(['tile']);
    host.apply({ surfaces: [], layers: [{ id: 1, surface: 's', opacity: 0 }], drops: [] });
    cells = draw();
    expect(cells[5 * 64 + 5]).toEqual([]);
  });
  /*
    A layer's pixels are its whole subtree's: a box above it that clips it
    is the page's to apply. A picture wiped across another showed whole,
    past the box narrowed over it.
  */
  it('draws none of a layer outside the clip sent with it, and all of it again once the clip is null', () => {
    const clip = (x: number, width: number) => ({ x, y: 0, width, height: 64 });
    host.apply({
      surfaces: [{ id: 's', x: 0, y: 0, width: 64, height: 64, background: null }],
      layers: [{ id: 1, surface: 's', x: 0, y: 0, width: 32, height: 32, bitmap: bitmap('frame'), clip: clip(4, 8) }],
      drops: []
    });
    let cells = draw();
    expect(cells[5 * 64 + 6]).toEqual(['frame']);
    expect(cells[5 * 64 + 2]).toEqual([]);
    expect(cells[5 * 64 + 20]).toEqual([]);
    // Wiped wider: a clip alone, no pixels.
    host.apply({ surfaces: [], layers: [{ id: 1, surface: 's', clip: clip(4, 20) }], drops: [] });
    cells = draw();
    expect(cells[5 * 64 + 20]).toEqual(['frame']);
    expect(cells[5 * 64 + 28]).toEqual([]);
    // Wiped shut: nothing of it.
    host.apply({ surfaces: [], layers: [{ id: 1, surface: 's', clip: clip(4, 0) }], drops: [] });
    expect(draw().every(cell => cell.length === 0)).toBe(true);
    host.apply({ surfaces: [], layers: [{ id: 1, surface: 's', clip: null }], drops: [] });
    cells = draw();
    expect(cells[5 * 64 + 2]).toEqual(['frame']);
    expect(cells[5 * 64 + 28]).toEqual(['frame']);
  });

  it('draws layers one over another in the order sent, not the order they came in', () => {
    const at = (id: number, tag: string, order: number): SurfaceLayerUpdate => ({
      id,
      surface: 's',
      x: 0,
      y: 0,
      width: 16,
      height: 16,
      bitmap: bitmap(tag),
      order
    });
    host.apply({
      surfaces: [{ id: 's', x: 0, y: 0, width: 64, height: 64, background: null }],
      layers: [at(1, 'first', 0), at(2, 'second', 1)],
      drops: []
    });
    expect(draw()[5 * 64 + 5]).toEqual(['first', 'second']);
    // One put in under the first: made last, painted first.
    host.apply({
      surfaces: [],
      layers: [at(3, 'under', 0), { id: 1, surface: 's', order: 1 }, { id: 2, surface: 's', order: 2 }],
      drops: []
    });
    expect(draw()[5 * 64 + 5]).toEqual(['under', 'first', 'second']);
  });

  it('draws a sticky layer over the tiles, shifted as the camera scrolls, as far as it may go', () => {
    host.apply({
      surfaces: [{ id: 's', x: 0, y: 0, width: 64, height: 64, background: null }],
      layers: [
        tile(2, 0, 0, 64, 'rows'),
        {
          id: 1,
          surface: 's',
          x: 0,
          y: 0,
          width: 64,
          height: 8,
          bitmap: bitmap('header'),
          stick: { x: null, y: { at: 0, min: 0, max: 30 } }
        }
      ],
      drops: []
    });
    const at = (cells: string[][], x: number, y: number): string[] => cells[y * 64 + x]!;
    let cells = draw();
    expect(at(cells, 5, 2)).toEqual(['rows', 'header']);
    // Scrolled 20 down: it sticks at the top of the view, 20 into the content, over the rows; where it was, the rows.
    host.command({ kind: 'set', id: 's', camera: { x: 0, y: -20, scale: 1 }, seq: 2 });
    cells = draw();
    expect(at(cells, 5, 22)).toEqual(['rows', 'header']);
    expect(at(cells, 5, 2)).toEqual(['rows']);
    // Near the end of what it sticks in: it goes no further than 30, and the view's top passes over it.
    host.command({ kind: 'set', id: 's', camera: { x: 0, y: -35, scale: 1 }, seq: 3 });
    cells = draw();
    expect(at(cells, 5, 36)).toEqual(['rows', 'header']);
    expect(at(cells, 5, 39)).toEqual(['rows']);
    // No longer sticky: a layer under the tiles again, at its place.
    host.apply({ surfaces: [], layers: [{ id: 1, surface: 's', stick: null }], drops: [] });
    host.command({ kind: 'set', id: 's', camera: { x: 0, y: 0, scale: 1 }, seq: 4 });
    cells = draw();
    expect(at(cells, 5, 2)).toEqual(['header', 'rows']);
  });
});

describe('SurfaceHost pictures of the worker', () => {
  let host: SurfaceHost;
  let drawn: () => string[][];
  let frame: (() => void) | null;
  let visibility: string;

  beforeEach(() => {
    const fake = fakeGl(64);
    drawn = fake.drawn;
    frame = null;
    visibility = 'visible';
    vi.stubGlobal('document', {
      createElement: () => new FakeElement(fake.gl),
      get visibilityState() {
        return visibility;
      }
    });
    vi.stubGlobal('getComputedStyle', () => ({ position: 'relative' }));
    vi.stubGlobal('window', { devicePixelRatio: 1, addEventListener: () => {}, removeEventListener: () => {} });
    vi.stubGlobal('requestAnimationFrame', (run: () => void) => {
      frame = run;
      return 1;
    });
    vi.stubGlobal('cancelAnimationFrame', () => {});
    host = new SurfaceHost(
      new FakeElement() as unknown as HTMLElement,
      new FakeElement() as unknown as HTMLCanvasElement,
      () => {}
    );
  });

  afterEach(() => {
    host.dispose();
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  function draw(): string[][] {
    const run = frame;
    frame = null;
    run?.();
    return drawn();
  }

  /** The worker's frame that opens surface \`s\`, the stage of a step a page scrolls: its box and its tiles. */
  const opening = {
    surfaces: [{ id: 's', x: 0, y: 0, width: 64, height: 64, background: '#000000' }],
    layers: [tile(1, 0, 0, 32, 'screen'), tile(2, 32, 0, 32, 'screen')],
    drops: []
  };

  it('shows the picture of a frame that opens a surface with the draw that puts its tiles up, not before', () => {
    const shown: string[][][] = [];
    expect(host.apply(opening)).toBe(true);
    // The worker's picture leaves the box clear for the page: shown now, the box showed its background.
    host.present(() => shown.push(drawn()), true);
    expect(shown).toEqual([]);
    draw();
    expect(shown).toHaveLength(1);
    expect(shown[0]![5 * 64 + 5]).toEqual(['screen']);
  });

  it('lets go of the lifts a frame puts back as its picture shows, not before: until then they are drawn nowhere else', () => {
    const letGo = vi.spyOn(LiftCanvas.prototype, 'letGo');
    const shown: string[] = [];
    host.apply({ ...opening, liftsGone: ['tray'] }, true);
    host.present(() => shown.push('opening'), true);
    expect(letGo).not.toHaveBeenCalled();
    draw();
    expect(shown).toEqual(['opening']);
    expect(letGo).toHaveBeenCalledWith(['tray']);
    // Without a picture to follow, at once.
    letGo.mockClear();
    const gone = vi.spyOn(LiftCanvas.prototype, 'apply');
    host.apply({ surfaces: [], layers: [], drops: [], liftsGone: ['card'] });
    expect(gone).toHaveBeenLastCalledWith(undefined, ['card'], undefined);
    expect(letGo).not.toHaveBeenCalled();
  });

  it('shows the picture of a frame that opens a surface only once no more of its tiles are coming', () => {
    // Shown with tiles still to come, the surface filled in by steps, and the lifts let go of with it went blank.
    const shown: string[] = [];
    host.apply({ ...opening, tilesComing: true, liftsGone: ['tray'] }, true);
    host.present(() => shown.push('opening'), true);
    draw();
    expect(shown).toEqual([]);
    host.apply({ surfaces: [], layers: [tile(3, 0, 32, 32, 'more')], drops: [] }, true);
    host.present(() => shown.push('rest'), false);
    expect(shown).toEqual([]);
    draw();
    expect(shown).toEqual(['opening', 'rest']);
  });

  it('shows it anyway once it has waited a while for tiles that do not come', () => {
    let now = 0;
    vi.spyOn(performance, 'now').mockImplementation(() => now);
    const shown: string[] = [];
    host.apply({ ...opening, tilesComing: true }, true);
    host.present(() => shown.push('opening'), true);
    draw();
    expect(shown).toEqual([]);
    now += 300;
    draw();
    expect(shown).toEqual(['opening']);
  });

  it('shows a frame that opens nothing at once, but behind one that waits, in order', () => {
    const shown: string[] = [];
    host.apply(opening);
    host.present(() => shown.push('opening'), true);
    expect(host.apply({ surfaces: [], layers: [tile(3, 0, 32, 32, 'more')], drops: [] })).toBe(false);
    host.present(() => shown.push('after'), false);
    expect(shown).toEqual([]);
    draw();
    expect(shown).toEqual(['opening', 'after']);
    host.present(() => shown.push('later'), false);
    expect(shown).toEqual(['opening', 'after', 'later']);
  });

  it('opens no surface again with a box it shows already, moved', () => {
    host.apply(opening);
    draw();
    expect(host.apply({ ...opening, surfaces: [{ ...opening.surfaces[0]!, x: 4 }], layers: [] })).toBe(false);
  });

  it('waits for the layers of the surface it opened still to upload, and no longer than a while', () => {
    let now = 0;
    // Every upload over the frame's budget: one tile update and one layer a frame.
    vi.spyOn(performance, 'now').mockImplementation(() => (now += 5));
    const shown: number[] = [];
    host.apply({
      ...opening,
      layers: [
        ...opening.layers,
        { id: 3, surface: 's', x: 0, y: 32, width: 64, height: 16, bitmap: bitmap('a') },
        { id: 4, surface: 's', x: 0, y: 48, width: 64, height: 16, bitmap: bitmap('b') }
      ]
    });
    host.present(() => shown.push(now), true);
    draw();
    expect(shown).toEqual([]);
    draw();
    expect(shown).toHaveLength(1);
    // A surface whose layers keep coming: its pictures are shown after a while all the same.
    host.apply({
      surfaces: [{ id: 't', x: 0, y: 0, width: 64, height: 64, background: null }],
      layers: Array.from({ length: 200 }, (_, at) => ({
        id: 10 + at,
        surface: 't',
        x: 0,
        y: 0,
        width: 8,
        height: 8,
        bitmap: bitmap('c')
      })),
      drops: []
    });
    host.present(() => shown.push(now), true);
    let frames = 0;
    for (; frames < 200 && shown.length === 1; frames++) {
      draw();
    }
    expect(shown).toHaveLength(2);
    // Long before the last of its 200 layers, one a frame, is up.
    expect(frames).toBeLessThan(100);
  });

  it('shows a picture at once on a hidden page, which draws nothing', () => {
    const shown: string[] = [];
    visibility = 'hidden';
    host.apply(opening);
    host.present(() => shown.push('opening'), true);
    expect(shown).toEqual(['opening']);
  });

  it('answers each picture still waiting when it goes', () => {
    const shown: string[] = [];
    host.apply(opening);
    host.present(() => shown.push('opening'), true);
    host.dispose();
    expect(shown).toEqual(['opening']);
  });
});

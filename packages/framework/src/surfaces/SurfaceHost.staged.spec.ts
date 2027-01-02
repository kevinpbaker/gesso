import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { SurfaceHost } from './SurfaceHost';

/**
 * A pan of a large board zoomed out sent every tile of the view in one
 * update, and the page put them all up on one frame: 40 to 137 uploads,
 * 10 to 32 ms, which the camera waited behind. Such an update goes up a
 * few tiles a frame into textures nothing shows, and shows on one frame.
 */
class FakeElement {
  readonly style: Record<string, string> = { cssText: '' };
  readonly heard = new Map<string, (event: unknown) => void>();
  width = 0;
  height = 0;
  clientWidth = 64;
  clientHeight = 64;
  constructor(private readonly context: unknown = null) {}
  addEventListener(type: string, listener: (event: unknown) => void): void {
    this.heard.set(type, listener);
  }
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

const TILE = 256;

describe('SurfaceHost staged tiles', () => {
  let host: SurfaceHost;
  let calls: string[];
  let frame: (() => void) | null;
  let now: number;
  let canvases: FakeElement[];
  let closed: number;

  beforeEach(() => {
    calls = [];
    frame = null;
    now = 0;
    canvases = [];
    closed = 0;
    const log =
      (name: string, ms = 0) =>
      (): void => {
        calls.push(name);
        now += ms;
      };
    const fns: Record<string, (...args: never[]) => unknown> = {
      isContextLost: () => false,
      createTexture: () => ({}),
      createFramebuffer: () => ({}),
      createProgram: () => ({}),
      createShader: () => ({}),
      createBuffer: () => ({}),
      createVertexArray: () => ({}),
      getProgramParameter: () => true,
      getShaderParameter: () => true,
      getUniformLocation: (_program: object, name: string) => ({ name }),
      // An upload from the page takes 2 ms here; the budget of 3 lets two through a frame.
      texImage2D: log('texImage2D', 2),
      texSubImage2D: log('texSubImage2D', 2),
      copyTexSubImage2D: log('copyTexSubImage2D'),
      drawArrays: log('drawArrays')
    };
    const gl = new Proxy(fns, {
      get: (target, name: string) => target[name] ?? (/^[A-Z0-9_]+$/.test(name) ? name : () => undefined)
    });
    vi.stubGlobal('document', {
      createElement: () => {
        const canvas = new FakeElement(gl);
        canvases.push(canvas);
        return canvas;
      }
    });
    vi.stubGlobal('getComputedStyle', () => ({ position: 'relative' }));
    vi.stubGlobal('window', { devicePixelRatio: 1, addEventListener: () => {}, removeEventListener: () => {} });
    vi.stubGlobal('performance', { now: () => now, timeOrigin: 0 });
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
    host.apply({
      surfaces: [{ id: 's', x: 0, y: 0, width: 64, height: 64, background: null }],
      layers: [],
      drops: []
    });
    draw();
  });

  afterEach(() => {
    host.dispose();
    vi.unstubAllGlobals();
  });

  /** Pixels as a browser hands them over: closed, they have no size. */
  const bitmap = (width: number, height: number): ImageBitmap => {
    const pixels = {
      width,
      height,
      close: (): void => {
        closed++;
        pixels.width = 0;
        pixels.height = 0;
      }
    };
    return pixels as unknown as ImageBitmap;
  };

  /** What the next frame asked of WebGL: how many uploads, copies on the GPU, and layers drawn. */
  function draw(): { uploads: number; copies: number; drawn: number } {
    calls.length = 0;
    const run = frame;
    frame = null;
    run?.();
    const count = (name: string): number => calls.filter(call => call === name).length;
    return {
      uploads: count('texImage2D') + count('texSubImage2D'),
      copies: count('copyTexSubImage2D'),
      drawn: count('drawArrays')
    };
  }

  /** One update of `count` tiles' whole pixels, all in view. */
  function sendTiles(count: number): void {
    host.apply({
      surfaces: [],
      layers: Array.from({ length: count }, (_, index) => ({
        id: index + 1,
        surface: 's',
        overlay: true as const,
        x: 0,
        y: 0,
        width: TILE,
        height: TILE,
        bitmap: bitmap(TILE, TILE)
      })),
      drops: []
    });
  }

  it('puts a large update’s tiles up two a frame, shows none until the frame that shows them all', () => {
    sendTiles(20);
    for (let each = 0; each < 6; each++) {
      expect(draw()).toEqual({ uploads: 2, copies: 0, drawn: 0 });
    }
    // The eight left are what a frame takes: up with the frame that shows all twenty.
    expect(draw()).toEqual({ uploads: 8, copies: 0, drawn: 20 });
    expect(closed).toBe(20);
    expect(draw()).toEqual({ uploads: 0, copies: 0, drawn: 0 });
  });

  it('knows the size of a texture a tile took over, so pixels of that size go into it', () => {
    sendTiles(20);
    for (let each = 0; each < 7; each++) {
      draw();
    }
    sendTiles(1);
    draw();
    // Not a new texture of the same size: the bitmap it was staged from is closed, and has no size to ask for.
    expect(calls.filter(call => call === 'texSubImage2D' || call === 'texImage2D')).toEqual(['texSubImage2D']);
  });

  it('puts a small update up on the frame that shows it', () => {
    sendTiles(3);
    expect(draw()).toEqual({ uploads: 3, copies: 0, drawn: 3 });
  });

  it('writes staged parts into the tiles’ textures on the GPU, on one frame', () => {
    sendTiles(2);
    draw();
    host.apply({
      surfaces: [],
      layers: Array.from({ length: 20 }, (_, index) => ({
        id: (index % 2) + 1,
        surface: 's',
        bitmap: bitmap(TILE, TILE),
        region: { x: 0, y: 0 }
      })),
      drops: []
    });
    for (let each = 0; each < 6; each++) {
      expect(draw()).toEqual({ uploads: 2, copies: 0, drawn: 2 });
    }
    expect(draw()).toEqual({ uploads: 8, copies: 12, drawn: 2 });
    expect(closed).toBe(22);
  });

  it('shows staged pixels from the pixels that came, when their textures went with a lost context', () => {
    sendTiles(20);
    for (let each = 0; each < 6; each++) {
      draw();
    }
    const glCanvas = canvases[0]!;
    glCanvas.heard.get('webglcontextlost')!({ preventDefault: () => {} });
    glCanvas.heard.get('webglcontextrestored')!({});
    // All twenty go up again from their bitmaps, which were kept for this.
    expect(draw()).toEqual({ uploads: 20, copies: 0, drawn: 20 });
    expect(closed).toBe(20);
  });
});

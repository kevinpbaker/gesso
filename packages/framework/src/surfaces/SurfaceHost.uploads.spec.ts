import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { SurfaceHost } from './SurfaceHost';

/**
 * What the page asks of WebGL for a layer's pixels: storage kept while
 * pixels of its size come, parts written into it, and mipmaps made only
 * when the layer is drawn shrunk. A character typed into a frame had the
 * page allocate the frame's texture again and make all its mipmaps, on
 * every key.
 */
function fakeGl(): { gl: WebGL2RenderingContext; calls: string[] } {
  const calls: string[] = [];
  const log =
    (name: string) =>
    (...args: unknown[]): void => {
      if (name === 'texParameteri' && args[1] !== 'TEXTURE_MIN_FILTER') {
        return;
      }
      if (name === 'texSubImage2D') {
        calls.push(`texSubImage2D ${String(args[2])},${String(args[3])}`);
      } else if (name === 'texParameteri') {
        calls.push(`min ${String(args[2])}`);
      } else {
        calls.push(name);
      }
    };
  const fns: Record<string, (...args: never[]) => unknown> = {
    isContextLost: () => false,
    createTexture: () => ({}),
    createProgram: () => ({}),
    createShader: () => ({}),
    createBuffer: () => ({}),
    createVertexArray: () => ({}),
    getProgramParameter: () => true,
    getShaderParameter: () => true,
    getUniformLocation: (_program: object, name: string) => ({ name }),
    texImage2D: log('texImage2D'),
    texSubImage2D: log('texSubImage2D'),
    generateMipmap: log('generateMipmap'),
    texParameteri: log('texParameteri')
  };
  const gl = new Proxy(fns, {
    get: (target, name: string) => target[name] ?? (/^[A-Z0-9_]+$/.test(name) ? name : () => undefined)
  });
  return { gl: gl as unknown as WebGL2RenderingContext, calls };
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

const bitmap = (width: number, height: number): ImageBitmap =>
  ({ width, height, close: () => {} }) as unknown as ImageBitmap;

describe('SurfaceHost uploads', () => {
  let host: SurfaceHost;
  let calls: string[];
  let frame: (() => void) | null;

  beforeEach(() => {
    const fake = fakeGl();
    calls = fake.calls;
    frame = null;
    vi.stubGlobal('document', {
      createElement: () => new FakeElement(fake.gl)
    });
    vi.stubGlobal('getComputedStyle', () => ({ position: 'relative' }));
    vi.stubGlobal('window', {
      devicePixelRatio: 1,
      addEventListener: () => {},
      removeEventListener: () => {}
    });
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
  });

  afterEach(() => {
    host.dispose();
    vi.unstubAllGlobals();
  });

  /** What the next frame asked of WebGL for pixels. */
  function draw(): string[] {
    calls.length = 0;
    const run = frame;
    frame = null;
    run?.();
    return [...calls];
  }

  /** A layer of `pixels` square drawn `units` square on the camera, which shows a unit as a device pixel. */
  function send(pixels: number, units: number): void {
    host.apply({
      surfaces: [],
      layers: [
        {
          id: 1,
          surface: 's',
          x: 0,
          y: 0,
          width: units,
          height: units,
          bitmap: bitmap(pixels, pixels)
        }
      ],
      drops: []
    });
  }

  it('keeps a layer’s storage for pixels of its size, and makes no mipmaps for a layer drawn at its size', () => {
    send(32, 32);
    expect(draw()).toEqual(['min LINEAR', 'texImage2D']);
    send(32, 32);
    expect(draw()).toEqual(['texSubImage2D 0,0']);
    send(40, 40);
    expect(draw()).toEqual(['texImage2D']);
  });

  it('makes a layer’s mipmaps the first time it is drawn shrunk past a quarter octave, and again after its pixels change', () => {
    // An eighth larger than it shows: drawn from its own pixels.
    send(32, 28);
    expect(draw()).toEqual(['min LINEAR', 'texImage2D']);
    // Twice as large: shrunk past a quarter octave.
    send(32, 16);
    expect(draw()).toEqual(['texSubImage2D 0,0', 'generateMipmap', 'min LINEAR_MIPMAP_LINEAR']);
    expect(draw()).toEqual([]);
    // A part written: the mipmaps are out of date, and unused until made again when it is drawn.
    host.apply({
      surfaces: [],
      layers: [{ id: 1, surface: 's', bitmap: bitmap(8, 4), region: { x: 4, y: 6 } }],
      drops: []
    });
    expect(draw()).toEqual(['texSubImage2D 4,6', 'min LINEAR', 'generateMipmap', 'min LINEAR_MIPMAP_LINEAR']);
  });

  it('writes a part into the texture it has, and makes no mipmaps for it at its size', () => {
    send(32, 32);
    draw();
    host.apply({
      surfaces: [],
      layers: [{ id: 1, surface: 's', bitmap: bitmap(8, 4), region: { x: 4, y: 6 } }],
      drops: []
    });
    expect(draw()).toEqual(['texSubImage2D 4,6']);
  });
});

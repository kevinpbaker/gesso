import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { SurfaceBoxUpdate } from 'gesso-core/internal';

import { SurfaceHost } from './SurfaceHost';

/** The calls that draw or clear on the canvas the lists are on, in order, each with its box. */
let drawn: string[];

const context = new Proxy(
  {},
  {
    get: (_target, name) =>
      name === 'fillRect' || name === 'clearRect'
        ? (...box: number[]) => drawn.push(`${name} ${box.join(' ')}`)
        : () => {},
    set: () => true
  }
);

class FakeCanvas {
  readonly style: Record<string, string> = {};
  clientWidth = 800;
  clientHeight = 600;
  width = 800;
  height = 600;
  nextSibling = null;
  setAttribute(): void {}
  getContext(kind: string): unknown {
    // A lost WebGL context draws nothing, but the lists are drawn; with none at all, the worker draws the surfaces.
    return kind === '2d' ? context : { isContextLost: () => true };
  }
  addEventListener(): void {}
  removeEventListener(): void {}
  getBoundingClientRect(): { left: number; top: number } {
    return { left: 0, top: 0 };
  }
  insertBefore(): void {}
  remove(): void {}
}

const boxAt = (id: string, x: number, width: number, background: string | null): SurfaceBoxUpdate => ({
  id,
  x,
  y: 0,
  width,
  height: 600,
  background
});

describe("a surface's display list under the surfaces painted after it", () => {
  let host: SurfaceHost;
  let frames: ((time: number) => void)[];

  beforeEach(() => {
    drawn = [];
    frames = [];
    vi.stubGlobal('document', { createElement: () => new FakeCanvas() });
    vi.stubGlobal('getComputedStyle', () => ({ position: 'relative' }));
    vi.stubGlobal('window', { devicePixelRatio: 1, addEventListener: () => {}, removeEventListener: () => {} });
    vi.stubGlobal('requestAnimationFrame', (run: (time: number) => void) => frames.push(run));
    vi.stubGlobal('cancelAnimationFrame', () => {});
    const app = new FakeCanvas();
    host = new SurfaceHost(new FakeCanvas() as unknown as HTMLElement, app as unknown as HTMLCanvasElement, () => {});
  });

  afterEach(() => {
    host.dispose();
    vi.unstubAllGlobals();
  });

  /** The board with an outline drawn from its list, and a menu's scroll box, painted in `order`. */
  function draw(order: string[], menuBackground: string | null): string[] {
    host.apply({
      surfaces: [boxAt('board', 0, 800, 'black'), boxAt('menu', 20, 300, menuBackground)],
      layers: [],
      drops: [],
      order,
      lists: [{ surface: 'board', ops: [['fillRect', 100, 100, 400, 50]] }]
    });
    for (let round = 0; round < 3; round++) {
      drawn = [];
      frames.splice(0).forEach(run => run(0));
      if (drawn.length > 0) {
        break;
      }
    }
    return drawn.filter(call => call !== 'clearRect 0 0 800 600');
  }

  it('is cleared where a surface over it fills its box', () => {
    expect(draw(['board', 'menu'], 'white')).toEqual(['fillRect 100 100 400 50', 'clearRect 20 0 300 600']);
  });

  it('is kept over a surface painted before it', () => {
    expect(draw(['menu', 'board'], 'white')).toEqual(['fillRect 100 100 400 50']);
  });

  it('shows through a surface with no background, as the board does', () => {
    expect(draw(['board', 'menu'], null)).toEqual(['fillRect 100 100 400 50']);
  });
});

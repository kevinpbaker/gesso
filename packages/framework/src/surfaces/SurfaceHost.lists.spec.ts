import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { SurfaceBoxUpdate } from 'gesso-core';

import { SurfaceHost } from './SurfaceHost';

type Rect = readonly [number, number, number, number];

/** A 2D context that keeps where it is clipped to, and what it clears, in order. */
class FakeContext {
  readonly cleared: Rect[] = [];
  private path: Rect = [0, 0, 0, 0];
  private clipped: Rect | null = null;
  private readonly saved: (Rect | null)[] = [];

  save(): void {
    this.saved.push(this.clipped);
  }
  restore(): void {
    this.clipped = this.saved.pop() ?? null;
  }
  beginPath(): void {}
  rect(...rect: Rect): void {
    this.path = rect;
  }
  clip(): void {
    this.clipped = this.path;
  }
  setTransform(): void {}
  clearRect(...rect: Rect): void {
    this.cleared.push(this.clipped ?? rect);
  }
}

const context = { made: new FakeContext() };

class FakeElement {
  readonly style: Record<string, string> = {};
  readonly clientWidth = 800;
  readonly clientHeight = 600;
  width = 800;
  height = 600;

  getContext(kind: string): object | null {
    return kind === 'webgl2' ? { isContextLost: () => true } : context.made;
  }
  setAttribute(): void {}
  addEventListener(): void {}
  removeEventListener(): void {}
  getBoundingClientRect(): { left: number; top: number } {
    return { left: 0, top: 0 };
  }
  insertBefore(): void {}
  remove(): void {}
}

const board: SurfaceBoxUpdate = { id: 'board', x: 0, y: 0, width: 800, height: 600, background: '#ffffff' };
const dialog: SurfaceBoxUpdate = { id: 'dialog', x: 200, y: 100, width: 300, height: 200, background: '#000000' };

describe('SurfaceHost display lists', () => {
  let host: SurfaceHost;
  let frames: ((time: number) => void)[];

  beforeEach(() => {
    context.made = new FakeContext();
    frames = [];
    vi.stubGlobal('document', { createElement: () => new FakeElement() });
    vi.stubGlobal('getComputedStyle', () => ({ position: 'relative' }));
    vi.stubGlobal('window', { devicePixelRatio: 1, addEventListener: () => {}, removeEventListener: () => {} });
    vi.stubGlobal('requestAnimationFrame', (callback: (time: number) => void) => frames.push(callback));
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

  /** What a draw clears past the whole canvas, with a list on the board alone. */
  function clearedOver(surfaces: SurfaceBoxUpdate[], order: string[]): Rect[] {
    host.apply({
      surfaces,
      layers: [],
      drops: [],
      order,
      lists: [{ surface: 'board', ops: [['save'], ['restore']] as never }]
    });
    context.made.cleared.length = 0;
    for (const run of frames.splice(0)) {
      run(0);
    }
    return context.made.cleared.slice(1);
  }

  it("clears a board's list where a surface painted over it stands, as a dialog's", () => {
    expect(clearedOver([board, dialog], ['board', 'dialog'])).toEqual([[200, 100, 300, 200]]);
  });

  it('leaves it where the surface is painted under the board, or has no background', () => {
    expect(clearedOver([board, dialog], ['dialog', 'board'])).toEqual([]);
    expect(clearedOver([board, { ...dialog, background: null }], ['board', 'dialog'])).toEqual([]);
  });
});

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { SurfaceHost } from './SurfaceHost';
import type { SurfaceCameraMessage, SurfaceResetMessage } from './SurfaceProtocol';

type Listener = (event: object) => void;

/**
 * Just enough DOM for the host's input: elements and a window that keep
 * their listeners, and canvases with no context. Vitest runs in Node, as
 * `SemanticsMirror.spec` says; these specs pin the drag, not the drawing.
 */
class FakeTarget {
  readonly listeners = new Map<string, Set<Listener>>();
  readonly style: Record<string, string> = {};

  addEventListener(type: string, listener: Listener): void {
    const set = this.listeners.get(type) ?? new Set<Listener>();
    set.add(listener);
    this.listeners.set(type, set);
  }

  removeEventListener(type: string, listener: Listener): void {
    this.listeners.get(type)?.delete(listener);
  }

  fire(type: string, event: object): void {
    for (const listener of this.listeners.get(type) ?? []) {
      listener(event);
    }
  }

  setAttribute(): void {}
  getContext(): null {
    return null;
  }
  getBoundingClientRect(): { left: number; top: number } {
    return { left: 0, top: 0 };
  }
  insertBefore(): void {}
  remove(): void {}
}

const fakeWindow = new FakeTarget();

/** A WebGL context the GPU took back: every call on it does nothing, and it says it is lost. */
const lostContext = { isContextLost: () => true };

function pointer(x: number, y: number, buttons: number): object {
  return { clientX: x, clientY: y, buttons, pointerType: 'mouse' };
}

describe('SurfaceHost drag', () => {
  let canvas: FakeTarget;
  let host: SurfaceHost;
  let posted: (SurfaceCameraMessage | SurfaceResetMessage)[];

  beforeEach(() => {
    vi.stubGlobal('document', { createElement: () => new FakeTarget() });
    vi.stubGlobal('getComputedStyle', () => ({ position: 'relative' }));
    vi.stubGlobal('window', Object.assign(fakeWindow, { devicePixelRatio: 1 }));
    vi.stubGlobal('requestAnimationFrame', () => 1);
    vi.stubGlobal('cancelAnimationFrame', () => {});
    canvas = new FakeTarget();
    posted = [];
    host = new SurfaceHost(
      new FakeTarget() as unknown as HTMLElement,
      canvas as unknown as HTMLCanvasElement,
      message => posted.push(message)
    );
  });

  afterEach(() => {
    host.dispose();
    vi.unstubAllGlobals();
  });

  /** The camera the page reports on the next press, or null when it has not moved. */
  function cameraOnNextPress(): { x: number; y: number } | null {
    posted = [];
    canvas.fire('pointerdown', pointer(0, 0, 1));
    const report = posted.find(message => message.type === 'surfaceCamera');
    return report === undefined ? null : { x: report.camera.x, y: report.camera.y };
  }

  it('pans from the press while the press is held', () => {
    canvas.fire('pointerdown', pointer(10, 10, 1));
    host.command({ kind: 'drag', id: 'board' });
    fakeWindow.fire('pointermove', pointer(30, 25, 1));
    expect(cameraOnNextPress()).toEqual({ x: 20, y: 15 });
  });

  it('starts no drag when the press is up before the worker asks for one', () => {
    canvas.fire('pointerdown', pointer(10, 10, 1));
    fakeWindow.fire('pointerup', pointer(10, 10, 0));
    host.command({ kind: 'drag', id: 'board' });
    fakeWindow.fire('pointermove', pointer(30, 25, 0));
    expect(cameraOnNextPress()).toBeNull();
  });

  it('draws nothing on a lost context, rather than building its programs on it every frame', () => {
    host.dispose();
    const frames: (() => void)[] = [];
    vi.stubGlobal('requestAnimationFrame', (callback: () => void) => frames.push(callback));
    vi.stubGlobal('document', {
      createElement: () =>
        Object.assign(new FakeTarget(), { getContext: (kind: string) => (kind === 'webgl2' ? lostContext : null) })
    });
    host = new SurfaceHost(
      new FakeTarget() as unknown as HTMLElement,
      canvas as unknown as HTMLCanvasElement,
      message => posted.push(message)
    );
    host.command({ kind: 'set', id: 'board', camera: { x: 5, y: 5, scale: 1 } });
    expect(frames.length).toBeGreaterThan(0);
    expect(() => frames.splice(0).forEach(draw => draw())).not.toThrow();
  });

  it('ends a drag on a move with nothing held, when the page never heard the release', () => {
    canvas.fire('pointerdown', pointer(10, 10, 1));
    host.command({ kind: 'drag', id: 'board' });
    fakeWindow.fire('pointermove', pointer(30, 25, 0));
    fakeWindow.fire('pointermove', pointer(50, 50, 1));
    expect(cameraOnNextPress()).toBeNull();
  });
});

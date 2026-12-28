import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { SurfaceClip } from 'gesso-core/internal';

import { SurfaceHost } from './SurfaceHost';
import type { SurfaceCameraMessage, SurfaceResetMessage, SurfacesUnavailableMessage } from './SurfaceProtocol';

type Listener = (event: object) => void;
type Posted = SurfaceCameraMessage | SurfaceResetMessage | SurfacesUnavailableMessage;

/**
 * Just enough DOM for the host's input: elements and a window that keep
 * their listeners, and canvases whose WebGL2 context is lost and draws nothing. Vitest runs in Node, as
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
  /** WebGL2 as a context the GPU took back, which draws nothing; no 2D context. See \`noWebGl\` for a page with none. */
  getContext(kind: string): typeof lostContext | null {
    return kind === 'webgl2' ? lostContext : null;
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

/** Elements as on a page with no WebGL2 (no GPU, and no software WebGL): every canvas has no context. */
function noWebGl(): void {
  vi.stubGlobal('document', {
    createElement: () => Object.assign(new FakeTarget(), { getContext: () => null })
  });
}

function pointer(x: number, y: number, buttons: number): object {
  return { clientX: x, clientY: y, buttons, pointerType: 'mouse' };
}

describe('SurfaceHost drag', () => {
  let canvas: FakeTarget;
  let host: SurfaceHost;
  let posted: Posted[];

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

  it('moves a drag on the frames by even steps, though the moves come at their own rate', () => {
    const frames: ((time: number) => void)[] = [];
    vi.stubGlobal('requestAnimationFrame', (callback: (time: number) => void) => frames.push(callback));
    canvas.fire('pointerdown', pointer(0, 0, 1));
    host.command({ kind: 'drag', id: 'board' });
    // A 125 Hz mouse moving 1 px a ms, its moves reaching the page 3 ms after their time; frames at 165 Hz.
    const frame = 1000 / 165;
    const xs: number[] = [];
    let next = 8;
    for (let time = frame; time < 600; time += frame) {
      while (next + 3 <= time && next < 500) {
        fakeWindow.fire('pointermove', { ...pointer(next, 0, 1), timeStamp: next });
        next += 8;
      }
      posted = [];
      for (const run of frames.splice(0)) {
        run(time);
      }
      const report = posted.find(message => message.type === 'surfaceCamera');
      xs.push(report === undefined ? (xs[xs.length - 1] ?? 0) : report.camera.x);
    }
    const steps = xs.slice(1).map((x, index) => x - xs[index]!);
    // Past the first frames, while the delay finds its level, and before the end. The moves drift against the
    // frames, so the delay creeps up a little now and then: a step 4% short, where as they came one in four was 0.
    for (const step of steps.slice(30, 70)) {
      expect(step / frame).toBeGreaterThan(0.95);
      expect(step / frame).toBeLessThan(1.05);
    }
    // All of it, once the moves stop.
    expect(xs[xs.length - 1]).toBe(next - 8);
  });

  it('lands a pan still coming in on a press', () => {
    canvas.fire('pointerdown', pointer(10, 10, 1));
    host.command({ kind: 'drag', id: 'board' });
    fakeWindow.fire('pointermove', { ...pointer(30, 25, 1), timeStamp: 5 });
    fakeWindow.fire('pointerup', pointer(30, 25, 0));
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
    host.command({ kind: 'set', id: 'board', camera: { x: 5, y: 5, scale: 1 }, seq: 1 });
    expect(frames.length).toBeGreaterThan(0);
    expect(() => frames.splice(0).forEach(draw => draw())).not.toThrow();
  });

  it('tells the worker it cannot show surfaces when it has no WebGL2 context, so the worker draws them', () => {
    host.dispose();
    noWebGl();
    const told: Posted[] = [];
    host = new SurfaceHost(
      new FakeTarget() as unknown as HTMLElement,
      canvas as unknown as HTMLCanvasElement,
      message => told.push(message)
    );
    expect(told).toEqual([{ type: 'surfacesUnavailable' }]);
  });

  it('says nothing of it with a WebGL2 context, though the GPU has taken that one back', () => {
    expect(posted).toEqual([]);
  });

  it('ends a drag on a move with nothing held, when the page never heard the release', () => {
    canvas.fire('pointerdown', pointer(10, 10, 1));
    host.command({ kind: 'drag', id: 'board' });
    fakeWindow.fire('pointermove', pointer(30, 25, 0));
    fakeWindow.fire('pointermove', pointer(50, 50, 1));
    expect(cameraOnNextPress()).toBeNull();
  });
});

describe('SurfaceHost wheel', () => {
  let canvas: FakeTarget;
  let host: SurfaceHost;
  let posted: Posted[];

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
    host.command({ kind: 'configure', id: 'board', gestures: 'camera', minScale: 0.1, maxScale: 8, dots: null });
    // The board fills the canvas, 800 by 600.
    host.apply({
      surfaces: [{ id: 'board', x: 0, y: 0, width: 800, height: 600, background: null }],
      layers: [],
      drops: []
    });
  });

  afterEach(() => {
    host.dispose();
    vi.unstubAllGlobals();
  });

  /** A wheel over the canvas, and whether the page took it (prevented it, so the worker's page does not scroll). */
  function wheel(x: number, y: number, extra: object = {}): { taken: boolean } {
    let taken = false;
    canvas.fire('wheel', {
      clientX: x,
      clientY: y,
      deltaX: 0,
      deltaY: 40,
      deltaMode: 0,
      ctrlKey: false,
      metaKey: false,
      preventDefault: () => (taken = true),
      stopImmediatePropagation: () => {},
      ...extra
    });
    return { taken };
  }

  it('pans the board on a wheel over it', () => {
    expect(wheel(100, 100).taken).toBe(true);
  });

  it('leaves a wheel over a dialog to the worker, so it scrolls the dialog and not the board under it', () => {
    host.apply({ surfaces: [], layers: [], drops: [], covers: [{ x: 90, y: 50, width: 620, height: 500 }] });
    expect(wheel(400, 300).taken).toBe(false);
    expect(wheel(400, 300, { ctrlKey: true }).taken).toBe(false);
    expect(wheel(20, 20).taken).toBe(true);
  });

  it('takes a wheel over a surface drawn in the overlay that covers the board', () => {
    host.command({ kind: 'configure', id: 'list', gestures: 'camera', minScale: 1, maxScale: 1, dots: null });
    host.apply({
      surfaces: [{ id: 'list', x: 100, y: 60, width: 600, height: 480, background: null }],
      layers: [],
      drops: [],
      covers: [{ x: 90, y: 50, width: 620, height: 500, spares: ['list'] }]
    });
    expect(wheel(400, 300).taken).toBe(true);
    // Over the overlay, off the list: the board under it is covered.
    expect(wheel(95, 55).taken).toBe(false);
  });

  it('takes no wheel over a surface the worker sent before it heard the page has no WebGL2: it draws that one itself', () => {
    host.dispose();
    noWebGl();
    host = new SurfaceHost(
      new FakeTarget() as unknown as HTMLElement,
      canvas as unknown as HTMLCanvasElement,
      message => posted.push(message)
    );
    host.command({ kind: 'configure', id: 'board', gestures: 'camera', minScale: 0.1, maxScale: 8, dots: null });
    host.apply({
      surfaces: [{ id: 'board', x: 0, y: 0, width: 800, height: 600, background: null }],
      layers: [],
      drops: []
    });
    expect(wheel(400, 300).taken).toBe(false);
  });

  it('takes no wheel over a surface that is gone, and takes it again when it comes back', () => {
    host.apply({ surfaces: [], layers: [], drops: [], gone: ['board'] });
    expect(wheel(400, 300).taken).toBe(false);
    host.apply({
      surfaces: [{ id: 'board', x: 0, y: 0, width: 800, height: 600, background: null }],
      layers: [],
      drops: []
    });
    expect(wheel(400, 300).taken).toBe(true);
  });

  it('takes no wheel over a surface the worker hides, and takes it again once shown, though no box came', () => {
    host.apply({ surfaces: [], layers: [], drops: [], hidden: ['board'] });
    expect(wheel(400, 300).taken).toBe(false);
    host.apply({ surfaces: [], layers: [], drops: [], hidden: [] });
    expect(wheel(400, 300).taken).toBe(true);
  });

  it('gives a wheel to the surface under a hidden one, as on a card of tabs', () => {
    addList(['board', 'list']);
    host.apply({ surfaces: [], layers: [], drops: [], hidden: ['list'] });
    wheel(150, 150);
    expect(wheeled()).toEqual(['board']);
  });

  it('keeps what it hides when an update says nothing of it', () => {
    host.apply({ surfaces: [], layers: [], drops: [], hidden: ['board'] });
    host.apply({ surfaces: [], layers: [], drops: [] });
    expect(wheel(400, 300).taken).toBe(false);
  });

  /** Which surface the last wheel went to: the one whose \`wheelAt\` it set. */
  function wheeled(): string[] {
    const surfaces = (host as unknown as { surfaces: Map<string, { wheelAt: number }> }).surfaces;
    return [...surfaces].filter(([, surface]) => surface.wheelAt > -Infinity).map(([id]) => id);
  }

  /** A list in a card, 200 by 300 at (100, 100), over the board. */
  function addList(order: readonly string[] | undefined, clips?: SurfaceClip[]): void {
    host.command({
      kind: 'configure',
      id: 'list',
      gestures: 'camera',
      minScale: 1,
      maxScale: 1,
      dots: null,
      axis: 'y',
      bounds: { width: 200, height: 2000 }
    });
    host.apply({
      surfaces: [
        {
          id: 'list',
          x: 100,
          y: 100,
          width: 200,
          height: 300,
          background: null,
          ...(clips === undefined ? {} : { clips })
        }
      ],
      layers: [],
      drops: [],
      ...(order === undefined ? {} : { order })
    });
  }

  it('gives a wheel to the top surface in the order the worker paints them', () => {
    addList(['board', 'list']);
    wheel(150, 150);
    expect(wheeled()).toEqual(['list']);
  });

  it('gives it to the one painted over, whichever came first', () => {
    // The list came after the board, but the worker paints the board over it.
    addList(['list', 'board']);
    wheel(150, 150);
    expect(wheeled()).toEqual(['board']);
  });

  it('takes no wheel for a surface where its clips leave nothing', () => {
    // The card it is in ends at y 200: below it, the board is under the pointer.
    addList(['board', 'list'], [{ x: 100, y: 100, width: 200, height: 100, radius: [8, 8, 8, 8] }]);
    wheel(150, 300);
    expect(wheeled()).toEqual(['board']);
  });

  it('pans again once the dialog is gone', () => {
    host.apply({ surfaces: [], layers: [], drops: [], covers: [{ x: 90, y: 50, width: 620, height: 500 }] });
    host.apply({ surfaces: [], layers: [], drops: [], covers: [] });
    expect(wheel(400, 300).taken).toBe(true);
  });

  it('keeps the covers it has when an update says nothing of them', () => {
    host.apply({ surfaces: [], layers: [], drops: [], covers: [{ x: 90, y: 50, width: 620, height: 500 }] });
    host.apply({
      surfaces: [{ id: 'board', x: 0, y: 0, width: 800, height: 600, background: '#fff' }],
      layers: [],
      drops: []
    });
    expect(wheel(400, 300).taken).toBe(false);
  });

  /** A host made again with the frames it asks for kept, to run by hand. */
  function withFrames(): ((time: number) => void)[] {
    const frames: ((time: number) => void)[] = [];
    vi.stubGlobal('requestAnimationFrame', (callback: (time: number) => void) => frames.push(callback));
    host.dispose();
    host = new SurfaceHost(
      new FakeTarget() as unknown as HTMLElement,
      canvas as unknown as HTMLCanvasElement,
      message => posted.push(message)
    );
    host.command({ kind: 'configure', id: 'board', gestures: 'camera', minScale: 0.1, maxScale: 8, dots: null });
    host.apply({
      surfaces: [{ id: 'board', x: 0, y: 0, width: 800, height: 600, background: null }],
      layers: [],
      drops: []
    });
    return frames;
  }

  it('zooms a pinch on the frames by even steps, though its events come at their own rate', () => {
    const frames = withFrames();
    const gesture = (type: string, scale: number, timeStamp: number): void =>
      canvas.fire(type, {
        clientX: 400,
        clientY: 300,
        scale,
        timeStamp,
        preventDefault: () => {},
        stopImmediatePropagation: () => {}
      });
    // A trackpad's pinch at 125 Hz, doubling the scale every 0.6 s, its events reaching the page 3 ms after their
    // time; frames at 120 Hz, a ProMotion display's.
    const rate = Math.LN2 / 600;
    const frame = 1000 / 120;
    gesture('gesturestart', 1, 0);
    const logs: number[] = [];
    let next = 8;
    for (let time = frame; time < 700; time += frame) {
      while (next + 3 <= time && next < 500) {
        gesture('gesturechange', Math.exp(rate * next), next);
        next += 8;
      }
      posted = [];
      for (const run of frames.splice(0)) {
        run(time);
      }
      const report = posted.find(message => message.type === 'surfaceCamera');
      logs.push(report === undefined ? (logs[logs.length - 1] ?? 0) : Math.log(report.camera.scale));
    }
    const steps = logs.slice(1).map((log, index) => log - logs[index]!);
    // As they came, one frame in sixteen zoomed by none of them or two; now each by the time it covers.
    for (const step of steps.slice(20, 50)) {
      expect(step / (rate * frame)).toBeGreaterThan(0.95);
      expect(step / (rate * frame)).toBeLessThan(1.05);
    }
    // All of it, once the pinch stops, about the point it was about: the board's middle stays put.
    expect(logs[logs.length - 1]).toBeCloseTo(rate * (next - 8), 6);
  });

  it('lands a zoom still coming in on a press', () => {
    canvas.fire('wheel', {
      clientX: 0,
      clientY: 0,
      deltaX: 0,
      deltaY: -10,
      deltaMode: 0,
      ctrlKey: true,
      metaKey: false,
      timeStamp: 5,
      preventDefault: () => {},
      stopImmediatePropagation: () => {}
    });
    posted = [];
    canvas.fire('pointerdown', pointer(0, 0, 1));
    const report = posted.find(message => message.type === 'surfaceCamera');
    expect(report?.camera.scale).toBeCloseTo(Math.exp(0.1), 9);
  });

  it("reports a move after the worker's last set with that set's number, so the worker knows it is newer", () => {
    host.command({ kind: 'set', id: 'board', camera: { x: 10, y: 10, scale: 1 }, seq: 7 });
    canvas.fire('wheel', {
      clientX: 400,
      clientY: 300,
      deltaX: 0,
      deltaY: -10,
      deltaMode: 0,
      ctrlKey: true,
      metaKey: false,
      timeStamp: 5,
      preventDefault: () => {},
      stopImmediatePropagation: () => {}
    });
    posted = [];
    canvas.fire('pointerdown', pointer(0, 0, 1));
    expect(posted.find(message => message.type === 'surfaceCamera')).toMatchObject({ seq: 7 });
  });

  it('leaves a pinch begun over a dialog to the worker', () => {
    host.apply({ surfaces: [], layers: [], drops: [], covers: [{ x: 90, y: 50, width: 620, height: 500 }] });
    let taken = false;
    canvas.fire('gesturestart', {
      clientX: 400,
      clientY: 300,
      scale: 1,
      preventDefault: () => (taken = true),
      stopImmediatePropagation: () => {}
    });
    canvas.fire('gesturechange', {
      clientX: 400,
      clientY: 300,
      scale: 1.5,
      preventDefault: () => (taken = true),
      stopImmediatePropagation: () => {}
    });
    expect(taken).toBe(false);
    expect(posted.filter(message => message.type === 'surfaceCamera')).toEqual([]);
  });
});

describe('SurfaceHost bounded scroll', () => {
  let canvas: FakeTarget;
  let host: SurfaceHost;
  let frames: ((time: number) => void)[];

  beforeEach(() => {
    frames = [];
    vi.stubGlobal('document', { createElement: () => new FakeTarget() });
    vi.stubGlobal('getComputedStyle', () => ({ position: 'relative' }));
    vi.stubGlobal('window', Object.assign(fakeWindow, { devicePixelRatio: 1 }));
    vi.stubGlobal('requestAnimationFrame', (callback: (time: number) => void) => frames.push(callback));
    vi.stubGlobal('cancelAnimationFrame', () => {});
    canvas = new FakeTarget();
    host = new SurfaceHost(
      new FakeTarget() as unknown as HTMLElement,
      canvas as unknown as HTMLCanvasElement,
      () => {}
    );
    // A list 2000 tall in a box 600 tall, which scrolls down only: 1400 at most.
    host.command({
      kind: 'configure',
      id: 'list',
      gestures: 'camera',
      minScale: 1,
      maxScale: 1,
      dots: null,
      axis: 'y',
      bounds: { width: 800, height: 2000 }
    });
    host.apply({
      surfaces: [{ id: 'list', x: 0, y: 0, width: 800, height: 600, background: null }],
      layers: [],
      drops: []
    });
  });

  afterEach(() => {
    host.dispose();
    vi.unstubAllGlobals();
  });

  function camera(): { x: number; y: number; scale: number } {
    return (
      host as unknown as { surfaces: Map<string, { camera: { x: number; y: number; scale: number } }> }
    ).surfaces.get('list')!.camera;
  }

  /** A wheel at `time`, and whether the page took it. */
  function wheel(time: number, deltaY: number, extra: object = {}): boolean {
    let taken = false;
    canvas.fire('wheel', {
      clientX: 400,
      clientY: 300,
      deltaX: 0,
      deltaY,
      deltaMode: 0,
      ctrlKey: false,
      metaKey: false,
      timeStamp: time,
      preventDefault: () => (taken = true),
      stopImmediatePropagation: () => {},
      ...extra
    });
    return taken;
  }

  function runFrames(until: number): void {
    for (let time = 0; time <= until; time += 1000 / 60) {
      for (const run of frames.splice(0)) {
        run(time);
      }
    }
  }

  it('leaves a wheel up at the top to the worker, and takes one down', () => {
    expect(wheel(0, -40)).toBe(false);
    expect(wheel(400, 40)).toBe(true);
  });

  it('stops at the end of the content', () => {
    for (let time = 0; time < 1000; time += 10) {
      wheel(time, 60);
    }
    // Pressed, so all the wheel has sent is applied now.
    canvas.fire('pointerdown', pointer(400, 300, 1));
    expect(camera()).toEqual({ x: 0, y: -1400, scale: 1 });
  });

  it('goes on taking a gesture that reached the end, and leaves the next one to the worker', () => {
    for (let time = 0; time < 1000; time += 10) {
      wheel(time, 60);
    }
    canvas.fire('pointerdown', pointer(400, 300, 1));
    // Its momentum, still coming at the end: the same gesture's, so the page under the list does not scroll.
    expect(wheel(1005, 20)).toBe(true);
    // A new gesture down, after a pause: nothing of it is the list's.
    expect(wheel(1400, 20)).toBe(false);
    // Up is.
    expect(wheel(1410, -20)).toBe(true);
  });

  it('moves only down, though the wheel goes sideways too', () => {
    wheel(0, 30, { deltaX: 50 });
    canvas.fire('pointerdown', pointer(400, 300, 1));
    expect(camera()).toEqual({ x: 0, y: -30, scale: 1 });
  });

  it('leaves a sideways wheel to the worker', () => {
    expect(wheel(0, 0, { deltaX: 50 })).toBe(false);
  });

  it('leaves zooms to the worker: its scale is fixed', () => {
    expect(wheel(0, 40, { ctrlKey: true })).toBe(false);
    let taken = false;
    canvas.fire('gesturestart', {
      clientX: 400,
      clientY: 300,
      scale: 1,
      preventDefault: () => (taken = true),
      stopImmediatePropagation: () => {}
    });
    expect(taken).toBe(false);
  });

  it('puts a camera the worker sets past the end at the end', () => {
    host.command({ kind: 'set', id: 'list', camera: { x: 0, y: -5000, scale: 1 }, seq: 2 });
    expect(camera().y).toBe(-1400);
  });

  it('brings the end back to the box when the box grows', () => {
    host.command({ kind: 'set', id: 'list', camera: { x: 0, y: -1400, scale: 1 }, seq: 3 });
    host.apply({
      surfaces: [{ id: 'list', x: 0, y: 0, width: 800, height: 900, background: null }],
      layers: [],
      drops: []
    });
    expect(camera().y).toBe(-1100);
  });

  it('pans along by the frames as a board does', () => {
    for (let time = 0; time < 200; time += 8) {
      wheel(time, 4);
    }
    runFrames(600);
    expect(camera().y).toBeCloseTo(-100, 6);
  });

  it('does not bounce off an end a trackpad scrolled into and stopped past', () => {
    // From 100 short of each end, 1.25 px/ms into it for 300 ms, stopped dead: what the frames read on
    // past the stop is held by the end, and nothing of it is eased back.
    for (const [start, end, deltaY] of [
      [-1300, -1400, 10],
      [-100, 0, -10]
    ] as const) {
      host.command({ kind: 'set', id: 'list', camera: { x: 0, y: start, scale: 1 }, seq: 4 });
      const base = start === -1300 ? 0 : 5000;
      let nextEvent = base;
      let reached = false;
      for (let time = base; time < base + 1000; time += 1000 / 120) {
        while (nextEvent <= time && nextEvent < base + 300) {
          wheel(nextEvent, deltaY);
          nextEvent += 8;
        }
        for (const run of frames.splice(0)) {
          run(time);
        }
        if (reached) {
          expect(camera().y).toBe(end);
        }
        reached = camera().y === end;
      }
      expect(reached).toBe(true);
    }
  });
});

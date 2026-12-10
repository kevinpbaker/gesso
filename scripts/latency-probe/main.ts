import type { FrameMetrics } from '../../packages/framework/src/index.ts';
import { createApp } from '../../packages/framework/src/index.ts';
import { PROBE_ROWS, PROBE_TOP, PROBE_X, type Scene } from './scene.ts';
import { offsetFromColumn } from './stripes.ts';

/**
 * The page half of the latency probe: the app in a real render worker,
 * and everything the page can see of each input on its way to the
 * screen, on one clock (`performance.timeOrigin + …`, ms).
 *
 *   - **inputs**: each wheel step or pointer sample, at its event's own
 *     time (`timeStamp`, when the engine made it) and when a listener
 *     on this thread first ran for it. A capture listener on `window`
 *     runs before Gesso's own.
 *   - **frames**: what the render worker reports of each frame: when it
 *     finished (`at`) and the refresh it was for (`time`), on the
 *     worker's clock, how long it took, and where it left the scroll.
 *   - **moves**: where the drag scene's worker put the stripes, and when.
 *   - **shown**: at every refresh of this thread, how far the content
 *     had moved in the pixels of the canvas that shows it, read back off
 *     that canvas: the render worker's (scroll, drag) or the page's own
 *     surface canvas (surface).
 *
 * `check-input-latency.ts` drives the input and does the arithmetic.
 */
const params = new URLSearchParams(location.search);
const scene = (params.get('scene') ?? 'scroll') as Scene;
const busy = Number(params.get('busy') ?? '0');

// The DevTools protocol's wheel says -120 in the legacy `wheelDeltaY` whatever its pixels, which is a
// mouse's notch, and Gesso glides a notch. Chrome on a Mac gives a trackpad's step three times its
// pixel delta there (see `UiWheelController`), so with `?trackpad` a synthetic step does too.
if (params.has('trackpad')) {
  Object.defineProperty(WheelEvent.prototype, 'wheelDeltaY', {
    configurable: true,
    get(this: WheelEvent) {
      return Math.round(-3 * this.deltaY);
    }
  });
}

interface InputRecord {
  /** The event's time. */
  readonly t: number;
  /** When this thread's first listener ran for it. */
  readonly handled: number;
  /** Where the input had moved the content to, in total: wheel deltas, or how far the pointer was dragged. */
  readonly total: number;
}

interface FrameRecord {
  readonly durationMs: number;
  readonly inputLatencyMs: number | null;
  readonly frame: number;
  readonly at: number;
  readonly time: number | null;
  /** Where the wheel left the scroll pane after this frame (the scroll scene). */
  readonly scrollY: number | null;
}

interface ShownRecord {
  /** The refresh's time (`requestAnimationFrame`'s argument). */
  readonly t: number;
  /** When the read ran: after every other callback of the refresh. */
  readonly r: number;
  /** How far the content has moved, in CSS pixels, or null where the column read nothing. */
  readonly offset: number | null;
}

const epoch = (t: number): number => performance.timeOrigin + t;

/**
 * Every animation frame callback of the page, then the probe's read, in
 * one real callback a refresh. The surface's WebGL canvas keeps what a
 * frame drew only until the frame is composited (it does not preserve
 * its drawing buffer), so the read has to come after the surface has
 * drawn and before the frame ends: after every other callback.
 */
const nativeFrame = window.requestAnimationFrame.bind(window);
let callbacks = new Map<number, FrameRequestCallback>();
let nextCallback = 1;
let armed = false;
let afterFrame: (time: number) => void = () => {};
const runFrame = (time: number): void => {
  armed = false;
  const due = callbacks;
  callbacks = new Map();
  for (const callback of due.values()) callback(time);
  afterFrame(time);
};
window.requestAnimationFrame = callback => {
  const id = nextCallback++;
  callbacks.set(id, callback);
  if (!armed) {
    armed = true;
    nativeFrame(runFrame);
  }
  return id;
};
window.cancelAnimationFrame = id => {
  callbacks.delete(id);
};
const inputs: InputRecord[] = [];
const frames: FrameRecord[] = [];
const shown: ShownRecord[] = [];
/** Where the drag scene's worker moved the stripes, and when (the frame after draws it). */
const moves: { at: number; offset: number }[] = [];
let recording = false;
let total = 0;
let dragFrom: number | null = null;
/** When the drag's press happened: the first input a frame answers. */
let pressedAt: number | null = null;
/** Where the render worker's clock starts, on the shared one: its frames' times are from there. */
let workerOrigin: number | null = null;

const app = createApp({
  renderWorker: () => {
    const worker = new Worker(new URL('./worker.ts', import.meta.url), { type: 'module', name: scene });
    worker.addEventListener(
      'message',
      (event: MessageEvent<{ type?: string; offset: number; at: number; origin: number }>) => {
        if (event.data?.type === 'latencyProbeOrigin') workerOrigin = event.data.origin;
        if (recording && event.data?.type === 'latencyProbe')
          moves.push({ at: event.data.at, offset: event.data.offset });
      }
    );
    return worker;
  },
  onFrame: (metrics: FrameMetrics) => {
    if (!recording) return;
    frames.push({
      durationMs: metrics.durationMs,
      inputLatencyMs: metrics.inputLatencyMs,
      frame: metrics.frame,
      at: metrics.at,
      time: metrics.time,
      scrollY: metrics.wheelScroll?.y ?? null
    });
  }
});
const host = document.getElementById('app')!;
app.mount(host);

window.addEventListener(
  'wheel',
  event => {
    if (!recording) return;
    const unit = event.deltaMode === 1 ? 16 : 1;
    total += event.deltaY * unit;
    inputs.push({ t: epoch(event.timeStamp), handled: epoch(performance.now()), total });
  },
  { capture: true, passive: true }
);
window.addEventListener(
  'pointerdown',
  event => {
    dragFrom = event.clientY;
    if (recording) pressedAt = epoch(event.timeStamp);
  },
  { capture: true }
);
window.addEventListener(
  'pointermove',
  event => {
    if (!recording || dragFrom === null || event.buttons === 0) return;
    const handled = epoch(performance.now());
    const samples = event.getCoalescedEvents?.() ?? [];
    for (const sample of samples.length > 0 ? samples : [event]) {
      // Dragged down, the content moves down: its offset (world less screen) goes the other way.
      inputs.push({ t: epoch(sample.timeStamp), handled, total: dragFrom - sample.clientY });
    }
  },
  { capture: true }
);
window.addEventListener('pointerup', () => (dragFrom = null), { capture: true });

const reader = document.createElement('canvas');
reader.width = 1;
reader.height = Math.ceil(PROBE_ROWS * 2);
const readContext = reader.getContext('2d', { willReadFrequently: true })!;

/** The canvas the scene's content is drawn into: the page's surface canvas, or the worker's. */
function source(): HTMLCanvasElement | null {
  const canvases = [...host.querySelectorAll('canvas')];
  if (scene === 'surface') {
    // SurfaceHost's WebGL canvas comes first, under its list canvas and the app's.
    return canvases.find(canvas => canvas.getAttribute('aria-hidden') === 'true') ?? null;
  }
  return canvases.find(canvas => canvas.getAttribute('aria-hidden') !== 'true') ?? null;
}

function read(): number | null {
  const canvas = source();
  if (canvas === null || canvas.clientHeight === 0) return null;
  const dpr = canvas.width / canvas.clientWidth;
  const rows = Math.round(PROBE_ROWS * dpr);
  try {
    readContext.clearRect(0, 0, 1, reader.height);
    readContext.drawImage(canvas, Math.round(PROBE_X * dpr), Math.round(PROBE_TOP * dpr), 1, rows, 0, 0, 1, rows);
    const data = readContext.getImageData(0, 0, 1, rows).data;
    return offsetFromColumn(data, Math.round(PROBE_TOP * dpr), dpr);
  } catch {
    return null;
  }
}

function spin(ms: number): void {
  const until = performance.now() + ms;
  while (performance.now() < until) {
    // a page with its own work
  }
}

// Kept armed, so the read below runs at every refresh.
const refresh = (): void => {
  requestAnimationFrame(refresh);
  if (busy > 0) spin(busy);
};
requestAnimationFrame(refresh);
let lastRead: number | null = null;
afterFrame = time => {
  const offset = read();
  // The surface's canvas is drawn only on the frames where it moves, and reads blank on the others,
  // which show what it last drew.
  lastRead = offset ?? (scene === 'surface' ? lastRead : null);
  if (recording) {
    shown.push({ t: epoch(time), r: epoch(performance.now()), offset: lastRead });
  }
};

declare global {
  interface Window {
    latencyProbe: {
      scene: Scene;
      /** Whether the last refresh's read found the stripes: the scene has drawn. */
      ready(): boolean;
      start(): void;
      finish(): string;
      /** Where the probe's column is, in client pixels, for a driver to aim at. */
      aim(): { x: number; y: number; dpr: number };
    };
  }
}

window.latencyProbe = {
  scene,
  ready: () => lastRead !== null,
  start: () => {
    inputs.length = 0;
    frames.length = 0;
    shown.length = 0;
    moves.length = 0;
    pressedAt = null;
    total = 0;
    recording = true;
  },
  finish: () => {
    recording = false;
    return JSON.stringify({
      scene,
      userAgent: navigator.userAgent,
      inputs,
      frames,
      shown,
      moves,
      pressedAt,
      workerOrigin
    });
  },
  aim: () => {
    const box = host.getBoundingClientRect();
    return { x: box.left + PROBE_X, y: box.top + PROBE_TOP + PROBE_ROWS / 2, dpr: devicePixelRatio };
  }
};

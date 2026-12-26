/** The side of the square the probe hands over, in pixels: big enough to show the difference, small enough to cost little. */
const SIDE = 512;
/** A hand-over quicker than this leaves the canvas where the browser puts it. */
const QUICK_MS = 5;
/** How many times quicker the processor has to be. */
const TIMES = 3;

type MakeCanvas = (width: number, height: number) => OffscreenCanvas;

/**
 * Whether this worker should keep the canvas it draws frames on, and
 * every canvas it copies from, on the processor (`willReadFrequently`).
 *
 * Each frame leaves the worker as a bitmap taken from a copy of its
 * canvas (`FramePresenter`). Chromium and Firefox take one in a
 * millisecond or two, wherever the canvas is. WebKit puts a canvas on the
 * GPU, and taking a bitmap from one there waits for everything drawn on
 * it: with no graphics card behind it, 56 ms for a window of 880 by 840,
 * which was most of what a key took to be on screen. The same canvases on
 * the processor take 2.
 *
 * With a graphics card the GPU can be the quicker place, for a frame
 * that draws much of a large window most of all. So nothing is assumed:
 * a small canvas is handed over as a frame is, and only where that is
 * slow is it tried on the processor, and only a clear difference counts.
 * WebKit alone is asked, since the others have nothing to gain and the
 * asking takes a moment before the first frame.
 */
export function drawsOnCpu(
  agent: string = globalThis.navigator?.userAgent ?? '',
  make: MakeCanvas = (width, height) => new OffscreenCanvas(width, height),
  now: () => number = () => performance.now()
): boolean {
  if (!/AppleWebKit\//.test(agent) || /Chrome\/|Chromium\//.test(agent)) {
    return false;
  }
  // The first is slow anywhere: it makes the canvases.
  const gpu = handOver(make, now, undefined, 3, QUICK_MS);
  return gpu > QUICK_MS && handOver(make, now, { willReadFrequently: true }, 2) * TIMES < gpu;
}

/** The quickest of a few hand-overs, in milliseconds, the first left out; it stops at one under `enough`. */
function handOver(
  make: MakeCanvas,
  now: () => number,
  settings: CanvasRenderingContext2DSettings | undefined,
  turns: number,
  enough = 0
): number {
  const canvas = make(SIDE, SIDE);
  const copy = make(SIDE, SIDE);
  const from = canvas.getContext('2d', settings);
  const to = copy.getContext('2d', settings);
  if (from === null || to === null) {
    return 0;
  }
  to.globalCompositeOperation = 'copy';
  let least = Infinity;
  for (let turn = 0; turn < turns && least > enough; turn++) {
    const start = now();
    from.fillStyle = turn % 2 === 0 ? '#fff' : '#000';
    from.fillRect(0, 0, SIDE, SIDE);
    to.drawImage(canvas, 0, 0);
    copy.transferToImageBitmap().close();
    if (turn > 0) {
      least = Math.min(least, now() - start);
    }
  }
  return least;
}

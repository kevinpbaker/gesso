import type { SurfaceShellUpdate } from '../../surfaces/SurfaceProtocol';
import type { RuntimeToShellMessage } from './RenderWorkerProtocol';

/** What the presenter copies a frame from: the worker's own canvas, on no page. */
export interface PresentedCanvas {
  readonly width: number;
  readonly height: number;
}

/** A canvas the presenter copies each frame into, and takes the copy from. */
export interface FrameCopy {
  width: number;
  height: number;
  getContext(kind: '2d', options?: { alpha?: boolean }): OffscreenCanvasRenderingContext2D | null;
  transferToImageBitmap(): ImageBitmap;
}

/** A surface change with what it transfers, as the runtime gives it. */
export interface PresentedSurfaces {
  readonly update: SurfaceShellUpdate;
  readonly transfer: readonly Transferable[];
}

/**
 * Sends the worker's frames to the page, each with the surface changes it
 * goes with (\`init.present\`).
 *
 * The worker draws into a canvas it keeps (its pixels carried from frame to
 * frame, which the dirty rectangles draw over), so a frame leaves as a copy:
 * drawn whole into a second canvas and taken from it with
 * \`transferToImageBitmap\`, which costs no second copy. One frame is with the
 * page at a time. A frame drawn before the page has the last one waits, and
 * a newer one takes its place, its picture closed: the changes of both leave
 * with the newest picture, in order, so a page that falls behind shows fewer
 * frames and never a frame without its changes, or changes without their
 * frame.
 */
export class FramePresenter {
  /** Whether a frame is with the page and not yet answered (\`frameShown\`). */
  private inFlight = false;
  /** The newest frame drawn while one was in flight. */
  private waiting: ImageBitmap | null = null;
  /** The changes held back for the next frame, in order. */
  private held: PresentedSurfaces[] = [];
  private copy: FrameCopy | null = null;
  private context: OffscreenCanvasRenderingContext2D | null = null;

  constructor(
    private readonly canvas: PresentedCanvas,
    private readonly post: (message: RuntimeToShellMessage, transfer: Transferable[]) => void,
    private readonly makeCopy: (width: number, height: number) => FrameCopy,
    private readonly opaque = false
  ) {}

  /** A frame drawn, with what it changed for the surfaces. */
  frame(surfaces: PresentedSurfaces | null): void {
    if (surfaces !== null) {
      this.held.push(surfaces);
    }
    const bitmap = this.take();
    if (bitmap === null) {
      // No picture to send (a canvas of no size): its changes go with the next frame, or alone now.
      if (!this.inFlight && this.waiting === null) {
        this.sendHeld();
      }
      return;
    }
    if (this.inFlight) {
      this.waiting?.close();
      this.waiting = bitmap;
      return;
    }
    this.send(bitmap);
  }

  /** A change made for the surfaces between frames (tiles, layers drawn ahead). */
  between(surfaces: PresentedSurfaces): void {
    this.held.push(surfaces);
    // Behind a frame that waits it waits too, after that frame's own changes; else it goes now, after any in flight.
    if (this.waiting === null) {
      this.sendHeld();
    }
  }

  /** The page has the frame in flight. */
  shown(): void {
    this.inFlight = false;
    const waiting = this.waiting;
    if (waiting !== null) {
      this.waiting = null;
      this.send(waiting);
    }
  }

  dispose(): void {
    this.waiting?.close();
    this.waiting = null;
    this.held = [];
  }

  private send(bitmap: ImageBitmap): void {
    const held = this.held;
    this.held = [];
    this.inFlight = true;
    this.post({ type: 'present', bitmap, surfaces: held.map(each => each.update) }, [
      bitmap,
      ...held.flatMap(each => each.transfer)
    ]);
  }

  private sendHeld(): void {
    const held = this.held;
    this.held = [];
    for (const each of held) {
      this.post({ type: 'surfaces', update: each.update }, [...each.transfer]);
    }
  }

  /** The canvas as it stands, copied whole; null when it has no size. */
  private take(): ImageBitmap | null {
    const { width, height } = this.canvas;
    if (!(width > 0 && height > 0)) {
      return null;
    }
    if (this.copy === null) {
      this.copy = this.makeCopy(width, height);
      this.context = this.copy.getContext('2d', { alpha: !this.opaque });
    } else if (this.copy.width !== width || this.copy.height !== height) {
      this.copy.width = width;
      this.copy.height = height;
    }
    const context = this.context;
    if (context === null) {
      return null;
    }
    // Whole, over whatever the copy held: \`copy\` replaces its pixels, clear ones included.
    context.globalCompositeOperation = 'copy';
    context.drawImage(this.canvas as unknown as CanvasImageSource, 0, 0);
    return this.copy.transferToImageBitmap();
  }
}

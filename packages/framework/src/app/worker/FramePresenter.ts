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
  getContext(kind: '2d', options?: CanvasRenderingContext2DSettings): OffscreenCanvasRenderingContext2D | null;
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
 * \`transferToImageBitmap\`, which costs no second copy.
 *
 * Up to \`IN_FLIGHT\` frames are with the page at once, each answered by
 * \`frameShown\`. A frame leaves as soon as it is drawn: a worker that goes
 * busy just after it cannot hear an answer, and a frame held for one kept
 * Play's screen and its lifts from the page for as long as the worker was
 * busy, the screen frozen half pushed. Past that, a page falling behind is
 * owed a picture: the changes wait, and the next answer takes the canvas as
 * it stands then, which has every frame drawn since, and sends it with all
 * of them. So the page never shows a frame without its changes, or changes
 * without their frame, and holds at most \`IN_FLIGHT\` pictures.
 */
export class FramePresenter {
  /** How many frames are with the page and not yet answered. */
  private inFlight = 0;
  /** Whether a frame was drawn that the page has not been sent: the next answer sends the canvas. */
  private owed = false;
  /** The changes held back for the next frame, in order. */
  private held: PresentedSurfaces[] = [];
  private copy: FrameCopy | null = null;
  private context: OffscreenCanvasRenderingContext2D | null = null;

  constructor(
    private readonly canvas: PresentedCanvas,
    private readonly post: (message: RuntimeToShellMessage, transfer: Transferable[]) => void,
    private readonly makeCopy: (width: number, height: number) => FrameCopy,
    private readonly opaque = false,
    /** The canvas is drawn on the processor, so its copy is too; see `drawsOnCpu`. */
    private readonly onCpu = false
  ) {}

  /**
   * A frame drawn, with what it changed for the surfaces; \`canvasDrawn\`
   * false when it drew nothing on the canvas, whose picture the page has.
   */
  frame(surfaces: PresentedSurfaces | null, canvasDrawn = true): void {
    if (surfaces !== null) {
      this.held.push(surfaces);
    }
    if (!canvasDrawn && !this.owed) {
      // The page's picture is this frame's: no copy, its changes alone. Copied whole on each frame of a pan, which
      // moves only the page's camera and the tiles, Mockz's pans dropped up to 136 frames where they had dropped none.
      this.sendHeld();
      return;
    }
    if (this.inFlight >= IN_FLIGHT) {
      this.owed = true;
      return;
    }
    this.present();
  }

  /** A change made for the surfaces between frames (tiles, layers drawn ahead). */
  between(surfaces: PresentedSurfaces): void {
    this.held.push(surfaces);
    // Behind a picture owed it waits too, after the changes of the frames drawn since; else it goes now.
    if (!this.owed) {
      this.sendHeld();
    }
  }

  /** The page has shown a frame. */
  shown(): void {
    this.inFlight = Math.max(0, this.inFlight - 1);
    if (this.owed) {
      this.owed = false;
      this.present();
    }
  }

  dispose(): void {
    this.owed = false;
    this.held = [];
  }

  /** The canvas as it stands, with the changes held for it; alone when it has no size to copy. */
  private present(): void {
    const bitmap = this.take();
    if (bitmap === null) {
      this.sendHeld();
      return;
    }
    const held = this.held;
    this.held = [];
    this.inFlight++;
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
      this.context = this.copy.getContext('2d', {
        alpha: !this.opaque,
        ...(this.onCpu ? { willReadFrequently: true } : {})
      });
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

/** How many frames may be with the page unanswered before the next waits for an answer. */
const IN_FLIGHT = 3;

import type { SurfaceShellUpdate } from './SurfaceProtocol';

/** A layer's change as the worker sent it. */
export type SurfaceChange = SurfaceShellUpdate['layers'][number];

/**
 * What the worker sent the page and the page has not applied yet, applied
 * a few uploads a frame: a texture upload blocks the page's thread, about
 * a millisecond for every hundred thousand pixels in WebKit, and a zoom's
 * worth at once would hold the camera still.
 *
 * Tiles go first. A tile is at most 256² pixels, and it is what an input
 * changed (an outline, a name, a pill); behind a big layer's bands it
 * would wait several frames. A floor tile goes with them: the worker
 * sends one only when it has nothing else to paint. A layer's changes
 * follow in what is left of the frame, at least one a frame, so a big
 * layer still comes in. Each queue keeps its own order, and a layer's
 * changes and its drop are in one queue, so what a layer shows is never
 * applied out of turn.
 *
 * The tiles of one update go up together, whatever they cost: a label
 * changed across several tiles shows half old and half new when they
 * are spread over frames. One update's tiles are bounded by the worker,
 * a few new ones a frame (see \`Canvas2DRenderer.paintTiles\`).
 */
export class SurfaceUploads {
  private readonly tiles: (SurfaceChange | number)[] = [];
  /** The update each queued tile change came in, by index. */
  private readonly tileUpdates: number[] = [];
  private update = 0;
  private readonly layers: (SurfaceChange | number)[] = [];
  private tilesAt = 0;
  private layersAt = 0;
  /** The tiles queued or shown, whose drop goes with their changes. */
  private readonly tileIds = new Set<number>();

  /** Something waits. */
  get pending(): boolean {
    return this.tilesAt < this.tiles.length || this.layersAt < this.layers.length;
  }

  change(change: SurfaceChange): void {
    if (change.overlay === true || change.floor === true || this.tileIds.has(change.id)) {
      this.tileIds.add(change.id);
      this.tiles.push(change);
      this.tileUpdates.push(this.update);
    } else {
      this.layers.push(change);
    }
  }

  drop(id: number): void {
    if (this.tileIds.delete(id)) {
      this.tiles.push(id);
      this.tileUpdates.push(this.update);
    } else {
      this.layers.push(id);
    }
  }

  /** What came since is a new update: its tiles go up apart from those before. */
  endUpdate(): void {
    this.update++;
  }

  /**
   * Applies what waits until the frame has spent `budgetMs` on uploads:
   * tiles first, then layers, one upload of each at least. Changes with
   * no pixels (a place, a drop) cost nothing and never wait.
   */
  drain(
    apply: (next: SurfaceChange | number) => void,
    budgetMs: number,
    clock: () => number = () => performance.now()
  ): void {
    const start = clock();
    const over = (): boolean => clock() - start > budgetMs;
    const updates = this.tileUpdates;
    this.tilesAt = take(this.tiles, this.tilesAt, apply, over, at => at > 0 && updates[at] === updates[at - 1]);
    this.layersAt = take(this.layers, this.layersAt, apply, over);
    if (this.tilesAt === this.tiles.length) {
      this.tiles.length = 0;
      this.tileUpdates.length = 0;
      this.tilesAt = 0;
    }
    if (this.layersAt === this.layers.length) {
      this.layers.length = 0;
      this.layersAt = 0;
    }
  }
}

/**
 * Applies a queue from \`at\` until an upload past the first finds the
 * budget spent, but never inside what \`together\` holds together; where
 * it stopped.
 */
function take(
  queue: (SurfaceChange | number)[],
  at: number,
  apply: (next: SurfaceChange | number) => void,
  over: () => boolean,
  together: (at: number) => boolean = () => false
): number {
  let uploaded = false;
  while (at < queue.length) {
    const next = queue[at]!;
    if (typeof next !== 'number' && next.bitmap !== undefined) {
      if (uploaded && !together(at) && over()) {
        break;
      }
      uploaded = true;
    }
    at++;
    apply(next);
  }
  return at;
}

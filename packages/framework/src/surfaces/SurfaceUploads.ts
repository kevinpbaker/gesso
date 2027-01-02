import type { SurfaceShellUpdate } from './SurfaceProtocol';

/** A layer's change as the worker sent it. */
export type SurfaceChange = SurfaceShellUpdate['layers'][number];

/**
 * A tile's pixels in a texture of their own, up before the frame that
 * shows them (see \`SurfaceUploads\`). It stands where the change's
 * bitmap was, and closes as one does, so a queue that is compacted lets
 * go of it as it does of pixels not yet up.
 */
export class StagedPixels {
  constructor(
    /** The pixels as they came, kept until the texture is shown: what shows them where the texture cannot. */
    readonly bitmap: ImageBitmap,
    /** The texture that holds them; null once a layer has it, or it is let go of, or its context is lost. */
    public texture: WebGLTexture | null,
    private readonly letGo: (staged: StagedPixels) => void
  ) {}

  get width(): number {
    return this.bitmap.width;
  }

  get height(): number {
    return this.bitmap.height;
  }

  /** Lets go of the texture, if it still has one, and of the pixels: shown, or replaced before they were. */
  close(): void {
    this.letGo(this);
    this.bitmap.close();
  }
}

/** Puts a change's pixels up ahead of the frame that shows them; null where they can only go up with it. */
export type StagePixels = (change: SurfaceChange) => StagedPixels | null;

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
 * The tiles of one update show together: a label changed across several
 * tiles shows half old and half new when they are spread over frames.
 * The worker bounds the new tiles of an update, a few a frame (see
 * \`Canvas2DRenderer.paintTiles\`), but not the tiles something changed
 * on, and a pan of a large board zoomed out sent every tile of the view
 * in one update, three to five times in two seconds: 40 to 137 tiles,
 * 10 to 32 ms of uploads on one frame, which the camera waited behind.
 * So an update of more pixels than a frame takes (\`TOGETHER_PIXELS\`)
 * goes up over several frames, each tile into a texture of its own that
 * nothing shows (\`StagedPixels\`), and is applied on the frame the last
 * of them is up, which then costs no upload. A smaller update goes up
 * on one frame as it is.
 *
 * The queues drain on the page's animation frames, which a hidden page
 * never has, while the worker still draws what changes (an agent's edit,
 * a mock's own timer). So a queue that grows well past what one frame
 * takes is compacted (`compact`): pixels a later change replaces are
 * let go of, and so are changes left with nothing to do. What the
 * layers show once the queue is drained is the same either way.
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
  /** How many changes may wait before the queues are compacted again: twice what was left the last time. */
  private compactAt: number;

  /** \`compactAtLeast\`: fewer changes than this waiting are never compacted (Infinity: never). */
  constructor(private readonly compactAtLeast = COMPACT_AT_LEAST) {
    this.compactAt = compactAtLeast;
  }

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
    if (this.waiting() > this.compactAt) {
      this.compact();
    }
  }

  /** How many changes and drops wait. */
  private waiting(): number {
    return this.tiles.length - this.tilesAt + this.layers.length - this.layersAt;
  }

  /**
   * Lets go of what waits only to be replaced (see `compacted`), in both
   * queues, closing the pixels let go of.
   */
  private compact(): void {
    const tiles = compacted(this.tiles, this.tilesAt);
    keepOnly(this.tileUpdates, this.tilesAt, tiles);
    keepOnly(this.tiles, this.tilesAt, tiles);
    keepOnly(this.layers, this.layersAt, compacted(this.layers, this.layersAt));
    this.compactAt = Math.max(this.compactAtLeast, 2 * this.waiting());
  }

  /**
   * Applies what waits until the frame has spent `budgetMs` on uploads:
   * tiles first, then layers, one upload of each at least. Changes with
   * no pixels (a place, a drop) cost nothing and never wait. With
   * `stage`, an update's tiles too many for one frame go up over several
   * and are applied together (see the class).
   */
  drain(
    apply: (next: SurfaceChange | number) => void,
    budgetMs: number,
    clock: () => number = () => performance.now(),
    stage?: StagePixels
  ): void {
    // Shown again after a while hidden: what waits is compacted first, so only what shows now goes up.
    if (this.waiting() > this.compactAtLeast) {
      this.compact();
    }
    const start = clock();
    const over = (): boolean => clock() - start > budgetMs;
    this.takeTiles(apply, over, stage);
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
    if (!this.pending) {
      this.compactAt = this.compactAtLeast;
    }
  }

  /**
   * Applies the tiles' queue an update at a time, each whole. An update
   * that starts after an upload finds the budget spent waits for the next
   * frame. One of more pixels than `TOGETHER_PIXELS` is staged first, an
   * upload at least a frame and as many as the budget holds, and applied
   * on the frame that finds no more than that left to put up.
   */
  private takeTiles(apply: (next: SurfaceChange | number) => void, over: () => boolean, stage?: StagePixels): void {
    const tiles = this.tiles;
    let uploaded = false;
    while (this.tilesAt < tiles.length) {
      const from = this.tilesAt;
      let end = from + 1;
      while (end < tiles.length && this.tileUpdates[end] === this.tileUpdates[from]) {
        end++;
      }
      let uploads = 0;
      let pixels = 0;
      for (let at = from; at < end; at++) {
        const waiting = pixelsToUpload(tiles[at]!);
        if (waiting !== null) {
          uploads++;
          pixels += waiting.width * waiting.height;
        }
      }
      if (uploads > 0 && uploaded && over()) {
        return;
      }
      if (stage !== undefined && pixels > TOGETHER_PIXELS) {
        for (let at = from; at < end; at++) {
          const entry = tiles[at]!;
          if (typeof entry === 'number' || pixelsToUpload(entry) === null) {
            continue;
          }
          if (uploaded && over()) {
            return;
          }
          const staged = stage(entry);
          if (staged !== null) {
            tiles[at] = { ...entry, bitmap: staged };
            uploaded = true;
          }
        }
      }
      for (let at = from; at < end; at++) {
        uploaded ||= pixelsToUpload(tiles[at]!) !== null;
        apply(tiles[at]!);
      }
      this.tilesAt = end;
    }
  }
}

/** The pixels a queued change still has to put up when it is applied: none, or those staged already, is null. */
function pixelsToUpload(entry: SurfaceChange | number): ImageBitmap | null {
  if (typeof entry === 'number' || entry.bitmap === undefined || entry.bitmap instanceof StagedPixels) {
    return null;
  }
  return entry.bitmap;
}

/**
 * The most pixels of one update's tiles that go up on the frame that
 * shows them: eight whole tiles, the new tiles the worker paints in a
 * frame while the camera moves (\`PAINT_WHILE_MOVING\`), about 2 ms of
 * uploads in WebKit on an M2 Pro.
 */
export const TOGETHER_PIXELS = 8 * 256 * 256;

/** Fewer changes than this waiting are never compacted: what a frame or two takes as it is. */
const COMPACT_AT_LEAST = 256;

/** What a later change in a queue does to a layer, as \`compacted\` walks it from the end. */
interface Later {
  /** A drop of the layer: everything before it is for a layer about to go. */
  dropped: boolean;
  /** Pixels that replace the layer's whole: whole pixels, or a run of bands from the first to the last. */
  whole: boolean;
  /** A band's \`last\` seen, its run's first not yet: a run is whole only once both are. */
  bandsEnd: boolean;
  /** The parts of its pixels that later regions write: an earlier region inside one is replaced. */
  regions: { x: number; y: number; width: number; height: number }[];
  opacity: boolean;
  /** A later change that sets its clip, or its rank (\`SurfaceLayerUpdate.clip\`, \`order\`). */
  clip: boolean;
  order: boolean;
  /** A later change that places the layer: its place before is replaced. */
  placed: boolean;
  /** A later change that hides or places it: whether it was hidden before is replaced. */
  shown: boolean;
  /**
   * What the next later change does to a run of bands still coming in:
   * ends it (any change with no band and no region, a run's first band, a
   * drop), writes into it (a region, a band after the first), or nothing
   * comes. A change that ends a run is let go of only when the next one
   * ends it too.
   */
  run: 'ends' | 'writes' | 'none';
}

/**
 * The indexes, from \`at\` on, of the queue's entries still worth
 * applying, in order: the pixels of a change that a later change replaces
 * are closed and taken out of it (whole pixels, or a run of bands, replace
 * every earlier pixel; a region replaces an earlier region inside it), and
 * a change left with nothing a later one does not set again is dropped.
 * Drops are always kept. A band's place is taken only with its run's last
 * band, so a band taken out keeps nothing but its opacity. A change that
 * would make a layer keeps its tier: one dropped passes its tier on to the
 * next change of the layer.
 */
function compacted(queue: (SurfaceChange | number)[], at: number): number[] {
  const later = new Map<number, Later>();
  const laterOf = (id: number): Later => {
    let found = later.get(id);
    if (found === undefined) {
      found = {
        dropped: false,
        whole: false,
        bandsEnd: false,
        regions: [],
        opacity: false,
        clip: false,
        order: false,
        placed: false,
        shown: false,
        run: 'none'
      };
      later.set(id, found);
    }
    return found;
  };
  /** The tier a dropped change carried, for the next change of its layer: by id. */
  const tiers = new Map<number, SurfaceChange>();
  const kept: number[] = [];
  for (let index = queue.length - 1; index >= at; index--) {
    const entry = queue[index]!;
    if (typeof entry === 'number') {
      later.set(entry, {
        dropped: true,
        whole: true,
        bandsEnd: false,
        regions: [],
        opacity: true,
        clip: true,
        order: true,
        placed: true,
        shown: true,
        run: 'ends'
      });
      kept.push(index);
      continue;
    }
    const state = laterOf(entry.id);
    const pixels = entry.bitmap;
    let change = entry;
    if (entry.empty === true && state.whole) {
      // Painted clear, then given pixels or cleared again: only its place is left of it.
      const { empty: _empty, ...rest } = entry;
      change = rest as SurfaceChange;
    }
    if (
      pixels !== undefined &&
      (state.whole || (entry.region !== undefined && inside(regionOf(entry, pixels), state.regions)))
    ) {
      pixels.close();
      // The first band of a run that ends: its place is taken then, so it is kept, as a place alone.
      change =
        entry.band === undefined
          ? withoutPixels(entry)
          : bandWithoutPixels(entry, entry.band.y === 0 && state.bandsEnd);
    }
    // What this change does, for those before it.
    if (entry.band !== undefined) {
      state.regions = [];
      if (entry.band.last) {
        state.bandsEnd = true;
      }
      if (entry.band.y === 0) {
        state.whole ||= state.bandsEnd;
        state.bandsEnd = false;
      }
    } else if ((entry.bitmap !== undefined && entry.region === undefined) || entry.empty === true) {
      // Whole pixels, or none at all (\`empty\`): every earlier pixel is replaced.
      state.whole = true;
    } else if (entry.bitmap !== undefined && entry.region !== undefined) {
      state.regions.push(regionOf(entry, entry.bitmap));
    }
    const doesNothing =
      change.bitmap === undefined &&
      change.empty !== true &&
      (state.dropped ||
        ((change.opacity === undefined || state.opacity) &&
          (change.clip === undefined || state.clip) &&
          (change.order === undefined || state.order) &&
          (change.x === undefined || state.placed) &&
          (!placesOrHides(change) || state.shown) &&
          (runOf(change) !== 'ends' || state.run === 'ends')));
    if (!doesNothing) {
      state.run = runOf(change);
    }
    if (change.opacity !== undefined) {
      state.opacity = true;
    }
    if (change.clip !== undefined) {
      state.clip = true;
    }
    if (change.order !== undefined) {
      state.order = true;
    }
    if (change.band === undefined && change.x !== undefined) {
      state.placed = true;
    }
    if (change.band === undefined && placesOrHides(change)) {
      state.shown = true;
    }
    if (doesNothing && !state.dropped) {
      // The next change of this layer makes it, if this one did.
      tiers.set(entry.id, entry);
      continue;
    }
    if (doesNothing) {
      continue;
    }
    const passed = tiers.get(entry.id);
    if (passed !== undefined) {
      tiers.delete(entry.id);
    }
    queue[index] = change;
    kept.push(index);
  }
  kept.reverse();
  // A tier passed on: to the first change of the layer kept after the one dropped.
  for (const index of kept) {
    const entry = queue[index]!;
    if (typeof entry !== 'number' && tiers.has(entry.id)) {
      const from = tiers.get(entry.id)!;
      tiers.delete(entry.id);
      queue[index] = {
        ...entry,
        overlay: from.overlay ?? entry.overlay,
        floor: from.floor ?? entry.floor,
        live: from.live ?? entry.live
      };
    }
  }
  return kept;
}

/** Keeps of \`list\` what is before \`at\` and the entries at \`kept\`, ascending and from \`at\` on, in order. */
function keepOnly<T>(list: T[], at: number, kept: readonly number[]): void {
  let to = at;
  for (const index of kept) {
    list[to++] = list[index]!;
  }
  list.length = to;
}

function regionOf(change: SurfaceChange, pixels: ImageBitmap): { x: number; y: number; width: number; height: number } {
  return { x: change.region!.x, y: change.region!.y, width: pixels.width, height: pixels.height };
}

function inside(
  part: { x: number; y: number; width: number; height: number },
  wholes: readonly { x: number; y: number; width: number; height: number }[]
): boolean {
  return wholes.some(
    whole =>
      part.x >= whole.x &&
      part.y >= whole.y &&
      part.x + part.width <= whole.x + whole.width &&
      part.y + part.height <= whole.y + whole.height
  );
}

/** What a change does to a run of bands still coming in (see \`Later.run\`). */
function runOf(change: SurfaceChange): 'ends' | 'writes' {
  if (change.band !== undefined) {
    return change.band.y === 0 ? 'ends' : 'writes';
  }
  return change.region === undefined ? 'ends' : 'writes';
}

function placesOrHides(change: SurfaceChange): boolean {
  return change.hidden === true || change.x !== undefined;
}

/** A change without its pixels: its place, opacity, clip, rank and whether it is hidden still apply. A region stays, so it lets a run of bands be. */
function withoutPixels(change: SurfaceChange): SurfaceChange {
  const { bitmap: _bitmap, ...rest } = change;
  return rest as SurfaceChange;
}

/**
 * A band without its pixels: its opacity, clip and rank are left, and the place of the
 * first band of a run that ends (\`placed\`), which it takes with its last
 * band. Of a run that never ends, the place is never taken.
 */
function bandWithoutPixels(change: SurfaceChange, placed: boolean): SurfaceChange {
  return {
    id: change.id,
    surface: change.surface,
    ...(placed && change.x !== undefined
      ? {
          x: change.x,
          y: change.y,
          width: change.width,
          height: change.height,
          ...(change.cut === undefined ? {} : { cut: change.cut })
        }
      : {}),
    ...(change.opacity === undefined ? {} : { opacity: change.opacity }),
    ...(change.clip === undefined ? {} : { clip: change.clip }),
    ...(change.order === undefined ? {} : { order: change.order }),
    ...(change.overlay === undefined ? {} : { overlay: change.overlay }),
    ...(change.floor === undefined ? {} : { floor: change.floor }),
    ...(change.live === undefined ? {} : { live: change.live })
  } as SurfaceChange;
}

/** Applies a queue from \`at\` until an upload past the first finds the budget spent; where it stopped. */
function take(
  queue: (SurfaceChange | number)[],
  at: number,
  apply: (next: SurfaceChange | number) => void,
  over: () => boolean
): number {
  let uploaded = false;
  while (at < queue.length) {
    const next = queue[at]!;
    if (typeof next !== 'number' && next.bitmap !== undefined) {
      if (uploaded && over()) {
        break;
      }
      uploaded = true;
    }
    at++;
    apply(next);
  }
  return at;
}

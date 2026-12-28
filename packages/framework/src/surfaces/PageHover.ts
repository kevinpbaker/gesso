import { HOVER_BOX_STRIDE, pickHoverBox, type SurfaceHoverRoot, type SurfaceHoverUpdate } from 'gesso-core/internal';

/**
 * Hover answered on the page, from the boxes the worker sends of each
 * surface's `surfaceHover` subtrees (see `SurfaceHover.ts` in core).
 *
 * A hover move waits a frame on the page before it is posted, and the
 * worker hit-tests and draws it on its next frame, so the worker's
 * outline trails the pointer by two or three frames. Here the box under
 * the pointer is found on the move itself, and its outline is drawn on
 * that frame. That outline is provisional: the worker's own drawing of
 * the hover (its `hoverOps`) is hidden while it shows, and takes over
 * once the worker has drawn a move at least as new.
 */

/** How long a provisional outline waits for the worker to draw the hover before it gives way. */
export const PROVISIONAL_MS = 150;

/** A box the page outlines, in the units its surface's tiles are laid on. */
export interface HoverOutline {
  readonly x0: number;
  readonly y0: number;
  readonly x1: number;
  readonly y1: number;
  readonly color: string;
  readonly width: number;
}

interface Pick {
  /** What is under the pointer, as `surface/root/box`; null over none. */
  readonly key: string | null;
  readonly surface: string | null;
  readonly outline: HoverOutline | null;
}

interface Provisional extends Pick {
  /** The first move posted after this one: the worker draws this hover once it has seen that move. */
  readonly seq: number;
  readonly at: number;
}

const NOTHING: Pick = { key: null, surface: null, outline: null };

export class PageHover {
  /** Each surface's subtrees, in paint order. */
  private readonly surfaces = new Map<string, readonly SurfaceHoverRoot[]>();
  /** The last pointer move posted to the worker. */
  private sentSeq = 0;
  private lastPick: Pick = NOTHING;
  /** The move that takes the last pick to the worker: the first posted after it. */
  private lastPickSeq = 0;
  /** What the worker was last seen to draw, as a pick's key. */
  private acked: string | null = null;
  private provisional: Provisional | null = null;
  /**
   * The worker drew no hover where the page found one: it is not
   * showing hover now (a tool or a drag has it off), so the page draws
   * none until the worker draws one again.
   */
  private suppressed = false;

  /** Takes in the subtrees the worker sent. */
  apply(updates: readonly SurfaceHoverUpdate[]): void {
    for (const update of updates) {
      const before = new Map((this.surfaces.get(update.surface) ?? []).map(root => [root.root, root]));
      for (const root of update.changed) {
        before.set(root.root, root);
      }
      const roots = update.roots.flatMap(id => before.get(id) ?? []);
      if (roots.length === 0) {
        this.surfaces.delete(update.surface);
      } else {
        this.surfaces.set(update.surface, roots);
      }
    }
  }

  /** A pointer move went to the worker, numbered `seq`. */
  moveSent(seq: number): void {
    this.sentSeq = seq;
  }

  /**
   * The pointer moved, to a point on `surface` in its tiles' units, or
   * off every surface (`surface` null). True when what is drawn changes.
   */
  move(surface: string | null, x: number, y: number, now: number): boolean {
    const pick = surface === null ? NOTHING : this.pick(surface, x, y);
    this.lastPick = pick;
    this.lastPickSeq = this.sentSeq + 1;
    const before = this.provisional;
    if (pick.key === this.acked || (this.suppressed && pick.key !== null)) {
      this.provisional = null;
    } else if (before?.key !== pick.key) {
      this.provisional = { ...pick, seq: this.sentSeq + 1, at: now };
    }
    return before !== this.provisional;
  }

  /**
   * The worker sent a frame drawn after pointer move `inputSeq`, with
   * new lists for the surfaces in `listed`; `drawsHover` tells whether a
   * surface's list draws a hover now. True when what is drawn changes.
   */
  ack(inputSeq: number | undefined, listed: ReadonlySet<string>, drawsHover: (surface: string) => boolean): boolean {
    for (const surface of listed) {
      if (drawsHover(surface)) {
        this.suppressed = false;
      }
    }
    if (inputSeq === undefined || listed.size === 0) {
      return false;
    }
    const shown = this.provisional;
    if (inputSeq >= this.lastPickSeq) {
      // Caught up with the pointer: what it draws is the hover under it now.
      this.acked = this.lastPick.key;
    } else if (shown !== null && inputSeq >= shown.seq && shown.surface !== null && listed.has(shown.surface)) {
      this.acked = shown.key;
    } else {
      return false;
    }
    if (shown?.surface != null && shown.key !== null && listed.has(shown.surface) && !drawsHover(shown.surface)) {
      this.suppressed = true;
    }
    this.provisional = null;
    return shown !== null;
  }

  /**
   * Lets a provisional outline the worker has not caught up with give
   * way. True when it did. A worker this slow is busy, not showing no
   * hover, so this never suppresses the page's outlines.
   */
  expire(now: number): boolean {
    const shown = this.provisional;
    if (shown === null || now - shown.at < PROVISIONAL_MS) {
      return false;
    }
    this.acked = shown.key;
    this.provisional = null;
    return true;
  }

  /** Whether a provisional outline is waiting on the worker. */
  get waiting(): boolean {
    return this.provisional !== null;
  }

  /** The outline to draw over a surface, if the page has one there. */
  outlineOn(surface: string): HoverOutline | null {
    return this.provisional?.surface === surface ? this.provisional.outline : null;
  }

  /** Whether the worker's drawing of the hover is older than the page's, so is left out. */
  hidesWorkerHover(): boolean {
    return this.provisional !== null;
  }

  /** Forgets everything, for a surface the worker no longer sends (a reset). */
  clear(): void {
    this.surfaces.clear();
    this.provisional = null;
    this.lastPick = NOTHING;
    this.lastPickSeq = 0;
    this.acked = null;
  }

  private pick(surface: string, x: number, y: number): Pick {
    const roots = this.surfaces.get(surface) ?? [];
    for (let i = roots.length - 1; i >= 0; i--) {
      const root = roots[i]!;
      const index = pickHoverBox(root.boxes, x, y);
      if (index >= 0) {
        const at = index * HOVER_BOX_STRIDE;
        const boxes = root.boxes;
        return {
          key: `${surface}/${root.root}/${index}`,
          surface,
          outline: {
            x0: boxes[at]!,
            y0: boxes[at + 1]!,
            x1: boxes[at + 2]!,
            y1: boxes[at + 3]!,
            color: root.color,
            width: root.width
          }
        };
      }
    }
    return NOTHING;
  }
}

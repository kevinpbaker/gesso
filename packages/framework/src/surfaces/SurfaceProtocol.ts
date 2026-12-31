import type {
  SurfaceBoxUpdate,
  SurfaceFrameUpdate,
  SurfaceHoverUpdate,
  SurfaceLayerUpdate,
  SurfaceLiftUpdate,
  SurfaceListUpdate
} from 'gesso-core/internal';

/**
 * What crosses between the render worker and the page for surfaces (see
 * the `surface` property). The page owns each surface's camera: it moves
 * it on the input it takes and tells the worker where it is; the worker
 * sends the layers' pixels and places, and asks the page to move it.
 */

/** Where a surface is looking: its content's offset in the surface's box, in CSS pixels, and its scale. */
export interface SurfaceCamera {
  readonly x: number;
  readonly y: number;
  readonly scale: number;
}

/**
 * Dots or lines under a surface's content, spaced in its units and kept
 * between `minGap` and `maxGap` CSS pixels apart. `pattern` is `dots`
 * (the default), or `lines`: hairlines across and down, a grid. `size` is
 * a dot's width, or a line's.
 */
export interface SurfaceDots {
  readonly spacing: number;
  readonly color: string;
  readonly size: number;
  readonly pattern?: 'dots' | 'lines';
  readonly minGap: number;
  readonly maxGap: number;
}

/**
 * Who takes the wheel and the pinch over a surface: the page, which pans
 * and zooms it (`camera`), or the worker, as over any other box (`content`).
 */
export type SurfaceGestures = 'camera' | 'content';

/** Which ways a pan moves a surface's camera: both, or only across (`x`) or down (`y`), as a scroll box. */
export type SurfaceAxis = 'both' | 'x' | 'y';

/** How big a surface's content is, in its units: see `SurfaceOptions.bounds`. */
export interface SurfaceBounds {
  readonly width: number;
  readonly height: number;
}

export interface SurfaceOptions {
  readonly gestures: SurfaceGestures;
  readonly minScale: number;
  readonly maxScale: number;
  readonly dots: SurfaceDots | null;
  /** Which ways the page's pans move the camera; absent, both. */
  readonly axis?: SurfaceAxis;
  /**
   * The content's size, in its units, for a camera that pans only as far
   * as its edges, as a scroll box's does: its edges never come inside the
   * box's, and a wheel that would take them past is left to the worker, so
   * a scroll box at its end hands the wheel on to what holds it. Absent or
   * null, the camera pans without end, as a board's.
   */
  readonly bounds?: SurfaceBounds | null;
  /**
   * With \`bounds\`: the page draws the content's scrollbars while it pans
   * and a moment after, as the worker draws a scroll container's, so they
   * move on the frame the content does. Absent, none.
   */
  readonly scrollbars?: boolean;
  /**
   * With `bounds`: something the surface is in takes the wheel too (a
   * scroll box with room to scroll, a wheel listener), so one the camera
   * has no more room for goes on to it. The browser's own scroll box
   * cannot hand it on (`NativeScroll`), so the page moves this one.
   */
  readonly chains?: boolean;
}

/** One frame's change to the layers, as `SurfaceFrameUpdate` without its transfer list. */
export interface SurfaceShellUpdate {
  readonly surfaces: readonly SurfaceBoxUpdate[];
  readonly layers: readonly SurfaceLayerUpdate[];
  readonly drops: readonly number[];
  /** Display lists that replace what was last sent for their surfaces (see `SurfaceFrameUpdate.lists`). */
  readonly lists?: readonly SurfaceListUpdate[];
  /** Hover boxes that replace what was last sent for their surfaces (see `SurfaceFrameUpdate.hovers`). */
  readonly hovers?: readonly SurfaceHoverUpdate[];
  /** The surfaces whose box left the layout (see \`SurfaceFrameUpdate.gone\`): drawn no more, nor wheeled. */
  readonly gone?: readonly string[];
  /** Every surface hidden now, when it changed (see \`SurfaceFrameUpdate.hidden\`): drawn no more, nor wheeled, till shown. */
  readonly hidden?: readonly string[];
  /** The surfaces in the order they are painted, bottom first, when it changed (see \`SurfaceFrameUpdate.order\`). */
  readonly order?: readonly string[];
  /** Nodes lifted to the page while they move, new or changed (see \`SurfaceFrameUpdate.lifts\`). */
  readonly lifts?: readonly SurfaceLiftUpdate[];
  /** Lifted nodes the canvas draws again: the page drops them. */
  readonly liftsGone?: readonly string[];
  /** The lifted nodes in the order they are painted, bottom first, when it changed. */
  readonly liftOrder?: readonly string[];
  /** Tiles the surfaces still want, which later frames send (see \`SurfaceFrameUpdate.tilesComing\`). */
  readonly tilesComing?: true;
  /** The last pointer move the worker took before drawing this (its `seq`), for the page's hover to know it is caught up. */
  readonly inputSeq?: number;
  /**
   * What the overlay layers draw over the canvas (a dialog, a popover, a
   * menu, a backdrop), in CSS pixels on the canvas, replacing what was
   * last sent; absent, they are as they were. A wheel or a pinch over one
   * is not the surface's to pan or zoom: the page leaves it to the worker,
   * so it scrolls the dialog's notes rather than moving the board under
   * them, and scrolled past their end, it moves nothing.
   */
  readonly covers?: readonly SurfaceCover[];
}

/** What the runtime hands the worker for the page each frame: the renderer's update, and the covers when they changed. */
export type SurfaceRuntimeUpdate = SurfaceFrameUpdate & { readonly covers?: readonly SurfaceCover[] };

/** A rectangle the overlay layers draw over the canvas; see `SurfaceShellUpdate.covers`. */
export interface SurfaceCover {
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
  /** The surfaces drawn in its layer or one above it, which it is not over: they take the wheel there. */
  readonly spares?: readonly string[];
}

/** What the worker asks of the page. */
export type SurfaceCommand =
  | ({ readonly kind: 'configure'; readonly id: string } & SurfaceOptions)
  | {
      readonly kind: 'set';
      readonly id: string;
      readonly camera: SurfaceCamera;
      /** Counts this surface's sets, from 1; the page says the last it applied in each report (\`SurfaceCameraMessage.seq\`). */
      readonly seq: number;
    }
  /** Pan with the pointer that was last pressed, until it is let go. */
  | { readonly kind: 'drag'; readonly id: string };

/** The page lost the layers it held (its WebGL context was reset) and needs them sent again. */
export interface SurfaceResetMessage {
  readonly type: 'surfaceReset';
}

/**
 * The page cannot show surfaces: it has no WebGL2 context (a browser
 * with no GPU, or one on the blocklist, which Chrome no longer backs with
 * software WebGL). The worker then draws every scroll view and every
 * motion on its own canvas, as it does with no page at all; otherwise it
 * leaves each one a hole that nothing fills, and the page's background
 * shows through it.
 */
export interface SurfacesUnavailableMessage {
  readonly type: 'surfacesUnavailable';
}

/** Where the page has moved a surface's camera; `moving` false once it has held still a moment. */
export interface SurfaceCameraMessage {
  readonly type: 'surfaceCamera';
  readonly id: string;
  readonly camera: SurfaceCamera;
  readonly moving: boolean;
  /**
   * With `moving`: the browser scrolls it (`NativeScroll`), and goes on
   * while the page is stopped, so the worker paints its tiles ahead of it.
   */
  readonly leads?: true;
  /**
   * The last \`set\` the page applied to the camera before this (its \`seq\`), 0 before any. A report older than the
   * worker's last set says where a set it has since replaced put the camera: the worker drops it.
   */
  readonly seq: number;
}

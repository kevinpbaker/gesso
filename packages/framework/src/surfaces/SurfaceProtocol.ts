import type {
  SurfaceBoxUpdate,
  SurfaceFrameUpdate,
  SurfaceHoverUpdate,
  SurfaceLayerUpdate,
  SurfaceListUpdate
} from 'gesso-core';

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

export interface SurfaceOptions {
  readonly gestures: SurfaceGestures;
  readonly minScale: number;
  readonly maxScale: number;
  readonly dots: SurfaceDots | null;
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
}

/** What the worker asks of the page. */
export type SurfaceCommand =
  | ({ readonly kind: 'configure'; readonly id: string } & SurfaceOptions)
  | { readonly kind: 'set'; readonly id: string; readonly camera: SurfaceCamera }
  /** Pan with the pointer that was last pressed, until it is let go. */
  | { readonly kind: 'drag'; readonly id: string };

/** The page lost the layers it held (its WebGL context was reset) and needs them sent again. */
export interface SurfaceResetMessage {
  readonly type: 'surfaceReset';
}

/** Where the page has moved a surface's camera; `moving` false once it has held still a moment. */
export interface SurfaceCameraMessage {
  readonly type: 'surfaceCamera';
  readonly id: string;
  readonly camera: SurfaceCamera;
  readonly moving: boolean;
}

import type { SurfaceCamera, SurfaceOptions } from './SurfaceProtocol';

/** A surface's box on the page, as far as its limits need it: its size, in CSS pixels. */
export interface LimitBox {
  readonly width: number;
  readonly height: number;
}

/**
 * The camera a surface's options allow, nearest to `camera`: with
 * `bounds`, its content's edges kept from coming inside the box's (a
 * content smaller than the box stays at its top left), and the scale kept
 * between `minScale` and `maxScale`. With no bounds, the camera as it is,
 * as a board's: it pans without end.
 */
export function limitCamera(camera: SurfaceCamera, box: LimitBox | null, options: SurfaceOptions): SurfaceCamera {
  const scale = Math.min(options.maxScale, Math.max(options.minScale, camera.scale));
  const bounds = options.bounds;
  if (bounds == null || box === null) {
    return scale === camera.scale ? camera : { ...camera, scale };
  }
  const x = clampTo(camera.x, Math.min(0, box.width - bounds.width * scale), 0);
  const y = clampTo(camera.y, Math.min(0, box.height - bounds.height * scale), 0);
  return x === camera.x && y === camera.y && scale === camera.scale ? camera : { x, y, scale };
}

/** A pan by `dx`, `dy` with what the surface's axis does not allow taken out. */
export function panOnAxis(options: SurfaceOptions, dx: number, dy: number): { dx: number; dy: number } {
  const axis = options.axis ?? 'both';
  return { dx: axis === 'y' ? 0 : dx, dy: axis === 'x' ? 0 : dy };
}

/**
 * Whether a pan by `dx`, `dy` moves the camera at all: false when its
 * axis leaves nothing of it, or the content is at its edge that way. A
 * scroll box scrolled to its end leaves the wheel to what holds it, as the
 * page's own scroll boxes do.
 */
export function canPan(
  camera: SurfaceCamera,
  box: LimitBox | null,
  options: SurfaceOptions,
  dx: number,
  dy: number
): boolean {
  const pan = panOnAxis(options, dx, dy);
  if (pan.dx === 0 && pan.dy === 0) {
    return false;
  }
  const moved = limitCamera({ ...camera, x: camera.x + pan.dx, y: camera.y + pan.dy }, box, options);
  return Math.abs(moved.x - camera.x) >= EDGE_SLACK || Math.abs(moved.y - camera.y) >= EDGE_SLACK;
}

/** Less than this, in CSS pixels, from an edge counts as at it: a camera put on whole device pixels stops short of one. */
const EDGE_SLACK = 0.5;

function clampTo(value: number, low: number, high: number): number {
  return Math.min(high, Math.max(low, value));
}

/** A scrollbar's thumb in a surface's box, in CSS pixels from its top left. */
export interface ThumbBox {
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
}

/** A thumb's width, and how far it is kept from the box's edges: as the worker draws a scroll container's. */
export const THUMB_THICKNESS = 6;
const THUMB_INSET = 2;
const THUMB_LEAST = 24;
/** How little past its box the content reaches before a bar is drawn for it. */
const LEAST_OVERFLOW = 0.5;

/**
 * The thumbs of a bounded surface's scrollbars at its camera, as the
 * worker places a scroll container's (\`scrollbarThumbs\` in gesso-core):
 * down the right edge, across the bottom, as long as the view is of the
 * content and no shorter than \`THUMB_LEAST\`. None along a way the
 * content does not pass the box.
 */
export function scrollThumbs(camera: SurfaceCamera, box: LimitBox, options: SurfaceOptions): ThumbBox[] {
  const bounds = options.bounds;
  if (bounds == null) {
    return [];
  }
  const thumbs: ThumbBox[] = [];
  const along = (viewport: number, content: number, offset: number): { at: number; length: number } | null => {
    if (content - viewport <= LEAST_OVERFLOW || viewport <= 0) {
      return null;
    }
    const track = viewport - THUMB_INSET * 2;
    const length = Math.min(track, Math.max(THUMB_LEAST, (track * viewport) / content));
    const range = content - viewport;
    const at = THUMB_INSET + (Math.max(0, track - length) * clampTo(offset, 0, range)) / range;
    return { at, length };
  };
  const down = along(box.height, bounds.height * camera.scale, -camera.y);
  if (down !== null) {
    thumbs.push({
      x: box.width - THUMB_INSET - THUMB_THICKNESS,
      y: down.at,
      width: THUMB_THICKNESS,
      height: down.length
    });
  }
  const across = along(box.width, bounds.width * camera.scale, -camera.x);
  if (across !== null) {
    thumbs.push({
      x: across.at,
      y: box.height - THUMB_INSET - THUMB_THICKNESS,
      width: across.length,
      height: THUMB_THICKNESS
    });
  }
  return thumbs;
}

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

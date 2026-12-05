/**
 * Geometry of the tiles a surface's content is painted in, besides its
 * layers (see `Canvas2DRenderer.renderSurfaceTiles`): which part of a
 * tile a change reaches, and the strips a box that paints only its
 * border changes, so a hover outline moving over a frame paints thin
 * strips of a few tiles again rather than every pixel of each.
 */

/** Device pixels on a tile's side. */
export const TILE = 256;

/** Past this share of a tile's pixels, a change paints the whole tile again: one walk, and no part to cut. */
export const TILE_PART_LIMIT = 0.6;

/** A rectangle in a surface's content units. */
export interface ContentRect {
  left: number;
  top: number;
  right: number;
  bottom: number;
}

/** A rectangle of a tile's device pixels, from 0 to `TILE`. */
export interface TileRect {
  left: number;
  top: number;
  right: number;
  bottom: number;
}

export interface SurfaceTile {
  readonly ix: number;
  readonly iy: number;
  /** The layer it is sent as; null while it paints nothing. */
  layerId: number | null;
  /** The whole tile is to be painted again. */
  stale: boolean;
  /** The part of it to be painted again, in its device pixels; null when none. */
  dirty: TileRect | null;
}

/** Where a surface's content node lies in layout, which its tiles' units start from. */
export interface TileOrigin {
  readonly originX: number;
  readonly originY: number;
}

/**
 * Adds what a rect in layout units covers of a tile, painted at `level`
 * device pixels a content unit, to the part of it painted again: the
 * whole tile once that part is most of it.
 */
export function markTile(tile: SurfaceTile, rect: ContentRect, level: number, origin: TileOrigin): void {
  if (tile.stale) {
    return;
  }
  const left = Math.max(0, (rect.left - origin.originX) * level - tile.ix * TILE);
  const top = Math.max(0, (rect.top - origin.originY) * level - tile.iy * TILE);
  const right = Math.min(TILE, (rect.right - origin.originX) * level - tile.ix * TILE);
  const bottom = Math.min(TILE, (rect.bottom - origin.originY) * level - tile.iy * TILE);
  if (right <= left || bottom <= top) {
    return;
  }
  const dirty = tile.dirty ?? (tile.dirty = { left, top, right, bottom });
  dirty.left = Math.min(dirty.left, left);
  dirty.top = Math.min(dirty.top, top);
  dirty.right = Math.max(dirty.right, right);
  dirty.bottom = Math.max(dirty.bottom, bottom);
  if ((dirty.right - dirty.left) * (dirty.bottom - dirty.top) > TILE_PART_LIMIT * TILE * TILE) {
    tile.stale = true;
    tile.dirty = null;
  }
}

/**
 * The part of a tile painted again, as whole device pixels with one
 * more on each side for the antialiasing at its edge; null when empty.
 */
export function tilePart(dirty: TileRect): { x: number; y: number; width: number; height: number } | null {
  const x = Math.max(0, Math.floor(dirty.left) - 1);
  const y = Math.max(0, Math.floor(dirty.top) - 1);
  const width = Math.min(TILE, Math.ceil(dirty.right) + 1) - x;
  const height = Math.min(TILE, Math.ceil(dirty.bottom) + 1) - y;
  return width > 0 && height > 0 ? { x, y, width, height } : null;
}

/**
 * What a box that paints only its border changes, as four strips along
 * the edges of `rect` (its extent with `spill` around it, in content
 * units, `scale` content units to one of its own): the border and the
 * spill on each side of it. The rect itself when the strips would cover
 * most of it anyway.
 */
export function ringRects(rect: ContentRect, borderWidth: number, scale: number, spill: number): ContentRect[] {
  const t = (borderWidth + 2 * spill) * scale;
  if (!(t > 0) || rect.right - rect.left <= 4 * t || rect.bottom - rect.top <= 4 * t) {
    return [rect];
  }
  const { left, top, right, bottom } = rect;
  return [
    { left, top, right, bottom: top + t },
    { left, top: bottom - t, right, bottom },
    { left, top: top + t, right: left + t, bottom: bottom - t },
    { left: right - t, top: top + t, right, bottom: bottom - t }
  ];
}

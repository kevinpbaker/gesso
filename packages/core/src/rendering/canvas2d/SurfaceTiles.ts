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

/** Parts a tile keeps apart before they are joined into the box around them all: each part is a walk. */
export const TILE_PARTS = 6;

/** The most tiles a surface's floor takes: about half a 4K screen's pixels. */
export const FLOOR_TILES = 64;
/** The finest a floor is painted at, in device pixels a content unit, however small the content. */
const FLOOR_MOST_LEVEL = 0.5;

/** The finest power of two, up to `FLOOR_MOST_LEVEL`, at which an extent this large takes at most `FLOOR_TILES`. */
export function floorLevel(width: number, height: number): number {
  let level = FLOOR_MOST_LEVEL;
  // One more each way: the extent seldom starts on a tile's edge.
  while (
    level > 1e-6 &&
    (Math.ceil((width * level) / TILE) + 1) * (Math.ceil((height * level) / TILE) + 1) > FLOOR_TILES
  ) {
    level /= 2;
  }
  return level;
}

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
  /**
   * The layer it is sent as; null until it is painted. A content tile
   * that paints nothing is sent too, with no pixels (`empty`), and a
   * floor or live tile that paints nothing is not sent at all.
   */
  layerId: number | null;
  /** Painted, and clear: sent with no pixels, a part of it is painted whole. */
  empty?: boolean;
  /** The whole tile is to be painted again. */
  stale: boolean;
  /**
   * The parts of it to be painted again, in its device pixels, apart
   * where they do not overlap (an outline's four edges); null when none.
   */
  dirty: TileRect[] | null;
  /**
   * When it is to be painted again because a picture in it was drawn
   * stretched, its zoom not settled yet (`PICTURE_SETTLE_MS`): by then
   * the picture is made at the scale it lands at. Unset when it is sharp.
   */
  softUntil?: number;
  /** Whether it is painted again for that, the zoom settled: its pictures are made at their size now, not at a second draw. */
  settled?: boolean;
}

/** Where a surface's content node lies in layout, which its tiles' units start from. */
export interface TileOrigin {
  readonly originX: number;
  readonly originY: number;
}

/**
 * Adds what a rect in layout units covers of a tile, painted at `level`
 * device pixels a content unit, to the parts of it painted again: joined
 * to a part it overlaps, and the whole tile once the parts are most of it.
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
  const parts = tile.dirty ?? (tile.dirty = []);
  let added: TileRect = { left, top, right, bottom };
  // Joined with every part it overlaps, and those with what they then overlap, so no pixel is painted twice.
  // Parts that only touch stay apart: an outline's edges meet at its corners.
  for (let i = parts.length - 1; i >= 0; i--) {
    const part = parts[i]!;
    if (part.left < added.right && added.left < part.right && part.top < added.bottom && added.top < part.bottom) {
      added = join(added, part);
      parts.splice(i, 1);
      i = parts.length;
    }
  }
  parts.push(added);
  if (parts.length > TILE_PARTS) {
    tile.dirty = [parts.reduce(join)];
  }
  let area = 0;
  for (const part of tile.dirty) {
    area += (part.right - part.left) * (part.bottom - part.top);
  }
  if (area > TILE_PART_LIMIT * TILE * TILE) {
    tile.stale = true;
    tile.dirty = null;
  }
}

function join(a: TileRect, b: TileRect): TileRect {
  return {
    left: Math.min(a.left, b.left),
    top: Math.min(a.top, b.top),
    right: Math.max(a.right, b.right),
    bottom: Math.max(a.bottom, b.bottom)
  };
}

/**
 * What of `rect` lies outside `cut`: `rect` itself where they are apart,
 * nothing where `cut` covers it, else up to four rects that do not
 * overlap, a band above and below and one at each side between them.
 */
export function outside(rect: ContentRect, cut: ContentRect): ContentRect[] {
  if (cut.left >= rect.right || cut.right <= rect.left || cut.top >= rect.bottom || cut.bottom <= rect.top) {
    return [rect];
  }
  const left: ContentRect[] = [];
  if (cut.top > rect.top) {
    left.push({ left: rect.left, top: rect.top, right: rect.right, bottom: cut.top });
  }
  if (cut.bottom < rect.bottom) {
    left.push({ left: rect.left, top: cut.bottom, right: rect.right, bottom: rect.bottom });
  }
  const top = Math.max(rect.top, cut.top);
  const bottom = Math.min(rect.bottom, cut.bottom);
  if (cut.left > rect.left) {
    left.push({ left: rect.left, top, right: cut.left, bottom });
  }
  if (cut.right < rect.right) {
    left.push({ left: cut.right, top, right: rect.right, bottom });
  }
  return left;
}

/**
 * The box around what `covers` leave of `area` uncovered, null when they
 * cover it all. What is left narrower than `least` is not counted: two
 * levels' tiles that meet at an edge meet there to a rounding error.
 */
export function uncovered(area: ContentRect, covers: Iterable<ContentRect>, least: number): ContentRect | null {
  let left: ContentRect[] = [area];
  for (const cover of covers) {
    const next: ContentRect[] = [];
    for (const rect of left) {
      for (const piece of outside(rect, cover)) {
        if (piece.right - piece.left > least && piece.bottom - piece.top > least) {
          next.push(piece);
        }
      }
    }
    left = next;
    if (left.length === 0) {
      return null;
    }
  }
  return left.length === 0 ? null : left.reduce(join);
}

/**
 * A tile's parts to be painted again, split by the part of it that shows:
 * `now` what of them lies in it, `rest` what lies outside and waits until
 * it shows. `rest` is at most `TILE_PARTS`, joined into one past that,
 * which makes it more to paint and never less.
 */
export function splitParts(waiting: readonly TileRect[], shown: TileRect): { now: TileRect[]; rest: TileRect[] } {
  const now: TileRect[] = [];
  let rest: TileRect[] = [];
  for (const part of waiting) {
    const left = Math.max(part.left, shown.left);
    const top = Math.max(part.top, shown.top);
    const right = Math.min(part.right, shown.right);
    const bottom = Math.min(part.bottom, shown.bottom);
    if (right <= left || bottom <= top) {
      rest.push(part);
      continue;
    }
    now.push({ left, top, right, bottom });
    rest.push(...outside(part, shown));
  }
  if (rest.length > TILE_PARTS) {
    rest = [rest.reduce(join)];
  }
  return { now, rest };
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

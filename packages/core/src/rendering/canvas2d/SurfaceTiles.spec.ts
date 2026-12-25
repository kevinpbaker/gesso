import { describe, expect, it } from 'vitest';

import {
  FLOOR_TILES,
  floorLevel,
  markTile,
  outside,
  ringRects,
  splitParts,
  TILE,
  TILE_PARTS,
  tilePart,
  uncovered,
  type SurfaceTile
} from './SurfaceTiles';

const origin = { originX: 100, originY: 50 };

function tile(ix = 0, iy = 0): SurfaceTile {
  return { ix, iy, layerId: 1, stale: false, dirty: null };
}

describe('markTile', () => {
  it('keeps the part of the tile a change covers, in its device pixels', () => {
    const t = tile(1, 0);
    // Level 2: the tile spans content x 128–256 past the origin; the rect is 10 units wide at 150.
    markTile(t, { left: 100 + 150, top: 50 + 20, right: 100 + 160, bottom: 50 + 30 }, 2, origin);
    expect(t.stale).toBe(false);
    expect(t.dirty).toEqual([{ left: 44, top: 40, right: 64, bottom: 60 }]);
  });

  it('keeps changes that do not overlap apart, and joins those that do', () => {
    const t = tile();
    markTile(t, { left: 110, top: 60, right: 120, bottom: 70 }, 1, origin);
    markTile(t, { left: 200, top: 100, right: 210, bottom: 120 }, 1, origin);
    expect(t.dirty).toEqual([
      { left: 10, top: 10, right: 20, bottom: 20 },
      { left: 100, top: 50, right: 110, bottom: 70 }
    ]);
    // Overlapping both: all three become one.
    markTile(t, { left: 115, top: 65, right: 205, bottom: 105 }, 1, origin);
    expect(t.dirty).toEqual([{ left: 10, top: 10, right: 110, bottom: 70 }]);
  });

  it('keeps an outline inside one tile as its four edges', () => {
    const t = tile();
    for (const strip of ringRects({ left: 120, top: 70, right: 320, bottom: 270 }, 1, 1, 8)) {
      markTile(t, strip, 1, origin);
    }
    expect(t.stale).toBe(false);
    expect(t.dirty).toHaveLength(4);
  });

  it('joins the parts into one past the limit of parts', () => {
    const t = tile();
    for (let i = 0; i < 7; i++) {
      markTile(t, { left: 100 + i * 20, top: 50, right: 105 + i * 20, bottom: 55 }, 1, origin);
    }
    expect(t.dirty).toEqual([{ left: 0, top: 0, right: 125, bottom: 5 }]);
  });

  it('clips a change to the tile and leaves a tile it misses alone', () => {
    const t = tile();
    markTile(t, { left: 0, top: 0, right: 110, bottom: 60 }, 1, origin);
    expect(t.dirty).toEqual([{ left: 0, top: 0, right: 10, bottom: 10 }]);
    const missed = tile(3, 3);
    markTile(missed, { left: 0, top: 0, right: 110, bottom: 60 }, 1, origin);
    expect(missed.dirty).toBeNull();
    expect(missed.stale).toBe(false);
  });

  it('paints the whole tile again once the part is most of it', () => {
    const t = tile();
    markTile(t, { left: 100, top: 50, right: 100 + TILE * 0.9, bottom: 50 + TILE * 0.9 }, 1, origin);
    expect(t.stale).toBe(true);
    expect(t.dirty).toBeNull();
    markTile(t, { left: 110, top: 60, right: 120, bottom: 70 }, 1, origin);
    expect(t.dirty).toBeNull();
  });
});

describe('tilePart', () => {
  it('rounds out to whole pixels with one more on each side, within the tile', () => {
    expect(tilePart({ left: 10.4, top: 0.2, right: 20.6, bottom: TILE })).toEqual({
      x: 9,
      y: 0,
      width: 13,
      height: TILE
    });
    expect(tilePart({ left: 5, top: 5, right: 5, bottom: 5 })).toEqual({ x: 4, y: 4, width: 2, height: 2 });
  });
});

describe('ringRects', () => {
  it('splits a large outline into the strips along its edges', () => {
    const strips = ringRects({ left: 0, top: 0, right: 1000, bottom: 600 }, 1, 1, 8);
    expect(strips).toEqual([
      { left: 0, top: 0, right: 1000, bottom: 17 },
      { left: 0, top: 583, right: 1000, bottom: 600 },
      { left: 0, top: 17, right: 17, bottom: 583 },
      { left: 983, top: 17, right: 1000, bottom: 583 }
    ]);
  });

  it('scales the strips with the content units', () => {
    const strips = ringRects({ left: 0, top: 0, right: 1000, bottom: 600 }, 2, 0.5, 8);
    expect(strips[0]!.bottom).toBe(9);
  });

  it('keeps a small outline whole', () => {
    const rect = { left: 0, top: 0, right: 60, bottom: 600 };
    expect(ringRects(rect, 1, 1, 8)).toEqual([rect]);
  });
});

describe('floorLevel', () => {
  /** The tiles an extent takes at a level, one more each way for where it starts. */
  function tilesAt(width: number, height: number, level: number): number {
    return (Math.ceil((width * level) / TILE) + 1) * (Math.ceil((height * level) / TILE) + 1);
  }

  it('paints a small content at the finest floor level', () => {
    expect(floorLevel(400, 300)).toBe(0.5);
  });

  it('halves the level until a large content fits the floor', () => {
    // A board 20,000 by 12,000 units: at 1/8 it takes 11 by 7 tiles, at 1/16 it fits in 6 by 4.
    const level = floorLevel(20000, 12000);
    expect(level).toBe(1 / 16);
    expect(tilesAt(20000, 12000, level)).toBeLessThanOrEqual(FLOOR_TILES);
    expect(tilesAt(20000, 12000, level * 2)).toBeGreaterThan(FLOOR_TILES);
  });

  it('fits a long, thin content too', () => {
    const level = floorLevel(100000, 500);
    expect(tilesAt(100000, 500, level)).toBeLessThanOrEqual(FLOOR_TILES);
    expect(tilesAt(100000, 500, level * 2)).toBeGreaterThan(FLOOR_TILES);
  });
});

const rect = (left: number, top: number, right: number, bottom: number) => ({ left, top, right, bottom });
const areaOf = (rects: { left: number; top: number; right: number; bottom: number }[]): number =>
  rects.reduce((sum, r) => sum + (r.right - r.left) * (r.bottom - r.top), 0);

describe('outside', () => {
  it('is the rect itself where the cut is apart from it, or only touches it', () => {
    const r = rect(0, 0, 10, 10);
    expect(outside(r, rect(20, 0, 30, 10))).toEqual([r]);
    expect(outside(r, rect(10, 0, 20, 10))).toEqual([r]);
  });

  it('is nothing where the cut covers it', () => {
    expect(outside(rect(2, 2, 8, 8), rect(0, 0, 10, 10))).toEqual([]);
    expect(outside(rect(0, 0, 10, 10), rect(0, 0, 10, 10))).toEqual([]);
  });

  it('is a band above and below a cut in the middle and one at each side, none overlapping', () => {
    const left = outside(rect(0, 0, 10, 10), rect(4, 3, 6, 7));
    expect(left).toEqual([rect(0, 0, 10, 3), rect(0, 7, 10, 10), rect(0, 3, 4, 7), rect(6, 3, 10, 7)]);
    expect(areaOf(left)).toBe(100 - 8);
  });

  it('is one strip where the cut takes a side', () => {
    expect(outside(rect(0, 0, 10, 10), rect(-5, -5, 20, 6))).toEqual([rect(0, 6, 10, 10)]);
  });
});

describe('uncovered', () => {
  it('is null once the covers leave nothing, though no one of them covers it', () => {
    const covers = [rect(0, 0, 5, 10), rect(5, 0, 10, 5), rect(5, 5, 10, 10)];
    expect(uncovered(rect(0, 0, 10, 10), covers, 0.01)).toBeNull();
  });

  it('is the box around what they leave', () => {
    // The top left and bottom right quarters covered: what is left reaches every edge.
    expect(uncovered(rect(0, 0, 10, 10), [rect(0, 0, 5, 5), rect(5, 5, 10, 10)], 0.01)).toEqual(rect(0, 0, 10, 10));
    // All but a strip along the bottom.
    expect(uncovered(rect(0, 0, 10, 10), [rect(0, 0, 6, 8), rect(6, 0, 10, 8)], 0.01)).toEqual(rect(0, 8, 10, 10));
  });

  it('is the area itself with no covers', () => {
    expect(uncovered(rect(1, 2, 3, 4), [], 0.01)).toEqual(rect(1, 2, 3, 4));
  });

  it('counts nothing for a sliver two grids leave by a rounding error', () => {
    expect(uncovered(rect(0, 0, 10, 10), [rect(0, 0, 10, 9.999999)], 0.01)).toBeNull();
  });
});

describe('splitParts', () => {
  const whole = rect(0, 0, TILE, TILE);

  it('paints a whole tile to be painted again only where it shows, and keeps the rest waiting', () => {
    const shown = rect(0, 200, TILE, TILE);
    const { now, rest } = splitParts([whole], shown);
    expect(now).toEqual([shown]);
    expect(rest).toEqual([rect(0, 0, TILE, 200)]);
  });

  it('keeps a part that does not show waiting as it is', () => {
    const part = rect(10, 10, 20, 20);
    expect(splitParts([part], rect(100, 100, 200, 200))).toEqual({ now: [], rest: [part] });
  });

  it('leaves nothing waiting where every part shows', () => {
    const parts = [rect(10, 10, 20, 20), rect(30, 30, 40, 40)];
    expect(splitParts(parts, whole)).toEqual({ now: parts, rest: [] });
  });

  it('loses no pixel: what is painted now and what waits are the parts, between them', () => {
    const parts = [rect(0, 0, 100, 100), rect(120, 0, 250, 90)];
    const { now, rest } = splitParts(parts, rect(50, 50, 200, 200));
    expect(areaOf(now) + areaOf(rest)).toBe(areaOf(parts));
  });

  it('joins what waits into one box past the parts a tile keeps apart, which is more to paint and never less', () => {
    const parts = Array.from({ length: 4 }, (_, i) => rect(i * 60, 0, i * 60 + 50, TILE));
    const { rest } = splitParts(parts, rect(0, 100, TILE, 150));
    // Each of the four is cut in two, above and below what shows: eight, past the six kept apart.
    expect(8).toBeGreaterThan(TILE_PARTS);
    expect(rest).toEqual([rect(0, 0, 230, TILE)]);
  });
});

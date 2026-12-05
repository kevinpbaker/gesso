import { describe, expect, it } from 'vitest';

import { FLOOR_TILES, floorLevel, markTile, ringRects, TILE, tilePart, type SurfaceTile } from './SurfaceTiles';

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

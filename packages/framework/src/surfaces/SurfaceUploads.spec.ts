import { describe, expect, it } from 'vitest';

import { SurfaceUploads, type SurfaceChange } from './SurfaceUploads';

const pixels = {} as ImageBitmap;

function layer(id: number, extra: Partial<SurfaceChange> = {}): SurfaceChange {
  return { id, surface: 'board', bitmap: pixels, ...extra } as SurfaceChange;
}

function tile(id: number): SurfaceChange {
  return layer(id, { overlay: true });
}

/** Each upload takes 2 ms on this clock; a budget of 3 lets two through. */
function drain(uploads: SurfaceUploads): (number | string)[] {
  let now = 0;
  const applied: (number | string)[] = [];
  uploads.drain(
    next => {
      if (typeof next === 'number') {
        applied.push(`drop ${next}`);
        return;
      }
      applied.push(next.id);
      if (next.bitmap !== undefined) {
        now += 2;
      }
    },
    3,
    () => now
  );
  return applied;
}

describe('SurfaceUploads', () => {
  it('uploads tiles before the layers that came first', () => {
    const uploads = new SurfaceUploads();
    uploads.change(layer(1, { band: { y: 0, width: 10, height: 2, last: false } }));
    uploads.change(layer(1, { band: { y: 2, width: 10, height: 2, last: false } }));
    uploads.change(layer(1, { band: { y: 4, width: 10, height: 2, last: true } }));
    uploads.change(tile(2));
    uploads.change(tile(3));
    // Both tiles, then one band at least.
    expect(drain(uploads)).toEqual([2, 3, 1]);
    expect(drain(uploads)).toEqual([1, 1]);
    expect(uploads.pending).toBe(false);
  });

  it('uploads a floor tile with the tiles, before the layers', () => {
    const uploads = new SurfaceUploads();
    uploads.change(layer(1, { band: { y: 0, width: 10, height: 2, last: false } }));
    uploads.change(layer(2, { floor: true }));
    uploads.drop(2);
    expect(drain(uploads)).toEqual([2, 'drop 2', 1]);
  });

  it('uploads the tiles of one update together, past the budget', () => {
    const uploads = new SurfaceUploads();
    uploads.change(tile(1));
    uploads.change(tile(2));
    uploads.change(tile(3));
    uploads.endUpdate();
    uploads.change(tile(4));
    uploads.change(tile(5));
    uploads.endUpdate();
    // Three tiles cost 6 ms against a budget of 3: all of the first update, and none of the next.
    expect(drain(uploads)).toEqual([1, 2, 3]);
    expect(drain(uploads)).toEqual([4, 5]);
  });

  it('keeps a tile and its drop in one queue', () => {
    const uploads = new SurfaceUploads();
    uploads.change(layer(1));
    uploads.change(layer(4));
    uploads.change(layer(5));
    uploads.change(tile(2));
    uploads.drop(2);
    uploads.drop(1);
    expect(drain(uploads)).toEqual([2, 'drop 2', 1]);
    expect(drain(uploads)).toEqual([4, 5, 'drop 1']);
  });

  it('applies changes with no pixels without spending the budget', () => {
    const uploads = new SurfaceUploads();
    uploads.change(layer(1));
    uploads.change(layer(1, { bitmap: undefined, x: 1, y: 2, width: 3, height: 4 }));
    uploads.change(layer(4));
    uploads.change(layer(5));
    expect(drain(uploads)).toEqual([1, 1, 4]);
    expect(drain(uploads)).toEqual([5]);
  });

  it('sends a tile updated in part with the tile', () => {
    const uploads = new SurfaceUploads();
    uploads.change(tile(2));
    uploads.change(layer(1));
    uploads.change(layer(2, { region: { x: 0, y: 0 } }));
    expect(drain(uploads)).toEqual([2, 2, 1]);
  });
});

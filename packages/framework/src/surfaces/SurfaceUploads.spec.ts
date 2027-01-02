import { describe, expect, it } from 'vitest';

import { StagedPixels, SurfaceUploads, TOGETHER_PIXELS, type SurfaceChange } from './SurfaceUploads';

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

  describe('an update of more tiles than a frame takes', () => {
    /** A whole tile's pixels, and whether they were closed. */
    function whole(): ImageBitmap & { closed: boolean } {
      const bitmap = { width: 256, height: 256, closed: false, close: () => void (bitmap.closed = true) };
      return bitmap as ImageBitmap & { closed: boolean };
    }

    /** Each upload, staged or with the frame that shows it, takes 2 ms; a budget of 3 lets two through. */
    function frames(uploads: SurfaceUploads, letGo: StagedPixels[] = []) {
      let now = 0;
      return (): { staged: number; applied: (number | string)[]; uploaded: number } => {
        const start = now;
        const frame = { staged: 0, applied: [] as (number | string)[], uploaded: 0 };
        uploads.drain(
          next => {
            if (typeof next === 'number') {
              frame.applied.push(`drop ${next}`);
              return;
            }
            frame.applied.push(next.id);
            if (next.bitmap !== undefined && !(next.bitmap instanceof StagedPixels)) {
              frame.uploaded++;
              now += 2;
            }
          },
          3,
          () => now - start,
          change => {
            frame.staged++;
            now += 2;
            return new StagedPixels(change.bitmap!, {} as WebGLTexture, staged => void letGo.push(staged));
          }
        );
        return frame;
      };
    }

    it('goes up over several frames, and is applied whole on the frame that has little left to put up', () => {
      const uploads = new SurfaceUploads();
      const ids = Array.from({ length: 20 }, (_, index) => index + 1);
      for (const id of ids) {
        uploads.change(layer(id, { overlay: true, bitmap: whole() }));
      }
      uploads.endUpdate();
      uploads.change(layer(30, { overlay: true, bitmap: whole() }));
      uploads.endUpdate();
      const frame = frames(uploads);
      // Twelve tiles are staged two a frame; none shows, and the update after waits behind them.
      for (let each = 0; each < 6; each++) {
        expect(frame()).toEqual({ staged: 2, applied: [], uploaded: 0 });
        expect(uploads.pending).toBe(true);
      }
      // Eight are left, what one frame takes: they go up with it, and all twenty are applied in order.
      expect(8 * 256 * 256).toBe(TOGETHER_PIXELS);
      expect(frame()).toEqual({ staged: 0, applied: ids, uploaded: 8 });
      expect(frame()).toEqual({ staged: 0, applied: [30], uploaded: 1 });
      expect(uploads.pending).toBe(false);
    });

    it('puts a small update up with the frame that shows it, staging nothing', () => {
      const uploads = new SurfaceUploads();
      for (const id of [1, 2, 3]) {
        uploads.change(layer(id, { overlay: true, bitmap: whole() }));
      }
      uploads.endUpdate();
      expect(frames(uploads)()).toEqual({ staged: 0, applied: [1, 2, 3], uploaded: 3 });
    });

    it('lets go of staged pixels that a later update replaces before they show', () => {
      const uploads = new SurfaceUploads(4);
      const first = Array.from({ length: 20 }, () => whole());
      first.forEach((bitmap, index) => uploads.change(layer(index + 1, { overlay: true, bitmap })));
      uploads.endUpdate();
      const letGo: StagedPixels[] = [];
      const frame = frames(uploads, letGo);
      expect(frame()).toEqual({ staged: 2, applied: [], uploaded: 0 });
      // The first tile's pixels come again before the update that staged them is up.
      uploads.change(layer(1, { overlay: true, bitmap: whole() }));
      uploads.endUpdate();
      // The next frame compacts the queue before it goes on.
      expect(frame()).toEqual({ staged: 2, applied: [], uploaded: 0 });
      expect(letGo.map(staged => staged.bitmap)).toEqual([first[0]]);
      expect(first[0]!.closed).toBe(true);
      expect(first[1]!.closed).toBe(false);
    });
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

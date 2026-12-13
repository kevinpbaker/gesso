import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { WebGPUGlyphAtlas } from './WebGPUGlyphAtlas';
import { WebGPUGlyphPages } from './WebGPUGlyphPages';
import type { TexturedPipeline } from './WebGPUPipeline';

/**
 * The GPU half of the atlas, against a device and a canvas that only
 * record what they are asked to do.
 *
 * In Chrome a copy costs about 0.35 ms whatever its size, so the pages
 * copy each flush's cells in as few calls as can be done without
 * writing over a cell an earlier flush uploaded. These specs pin the
 * rectangles; the pixels are the browser probe's to check.
 */
describe('WebGPUGlyphPages', () => {
  const FONT = 'normal 10px sans-serif';
  // At 10 px and dpr 1, a cell with a 6 px advance is 10 × 15 physical
  // pixels: 2 px each side, 11 above the baseline and 4 below. A 64 px
  // page holds six on a shelf and four shelves.
  const ADVANCE = 6;
  let calls: { name: string; args: unknown[] }[];
  const originalOffscreen = (globalThis as { OffscreenCanvas?: unknown }).OffscreenCanvas;

  beforeEach(() => {
    calls = [];
    const record =
      (name: string) =>
      (...args: unknown[]): void => {
        calls.push({ name, args });
      };
    (globalThis as { OffscreenCanvas?: unknown }).OffscreenCanvas = class {
      constructor(
        public width: number,
        public height: number
      ) {}
      getContext(): unknown {
        return {
          setTransform: record('setTransform'),
          clearRect: record('clearRect'),
          save: record('save'),
          restore: record('restore'),
          beginPath: record('beginPath'),
          rect: record('rect'),
          clip: record('clip'),
          fillText: record('fillText')
        };
      }
    };
  });

  afterEach(() => {
    (globalThis as { OffscreenCanvas?: unknown }).OffscreenCanvas = originalOffscreen;
  });

  function setup(): { atlas: WebGPUGlyphAtlas; pages: WebGPUGlyphPages; copies: () => unknown[][] } {
    const copy = vi.fn();
    const device = {
      createTexture: vi.fn(() => ({ destroy: vi.fn() })),
      queue: { copyExternalImageToTexture: copy }
    } as unknown as GPUDevice;
    const atlas = new WebGPUGlyphAtlas({ pageSize: 64, maxPages: 2 });
    const pages = new WebGPUGlyphPages(device, {} as TexturedPipeline, atlas);
    return { atlas, pages, copies: () => copy.mock.calls.map(call => [call[1].origin, call[2]]) };
  }

  function allocate(atlas: WebGPUGlyphAtlas, from: number, count: number): void {
    const style = atlas.styleFor(FONT, '#000', 10, 1);
    for (let index = from; index < from + count; index++) {
      atlas.slotFor(style, String.fromCodePoint(0x4e00 + index), ADVANCE, 0);
    }
  }

  it('copies a fresh page’s cells, across shelves, in one call', () => {
    const { atlas, pages, copies } = setup();
    allocate(atlas, 0, 8);
    pages.flush();
    expect(copies()).toEqual([
      [
        [0, 0],
        [60, 30]
      ]
    ]);
    expect(pages.uploads).toBe(8);
    expect(pages.copies).toBe(1);
  });

  it('copies a shelf’s tail apart from the shelves below it, never over an uploaded cell', () => {
    const { atlas, pages, copies } = setup();
    allocate(atlas, 0, 8);
    pages.flush();
    // Two cells already sit on the second shelf; four more finish it and
    // two start the third. One rectangle over both shelves would start
    // at x 0 and wipe the two from the first flush.
    allocate(atlas, 8, 6);
    pages.flush();
    expect(copies().slice(1)).toEqual([
      [
        [20, 15],
        [40, 15]
      ],
      [
        [0, 30],
        [20, 15]
      ]
    ]);
    expect(pages.uploads).toBe(14);
    expect(pages.copies).toBe(3);
  });

  it('copies once per page touched', () => {
    const { atlas, pages, copies } = setup();
    allocate(atlas, 0, 25);
    pages.flush();
    expect(copies()).toEqual([
      [
        [0, 0],
        [60, 60]
      ],
      [
        [0, 0],
        [10, 15]
      ]
    ]);
  });

  it('clips each glyph to its own cell, at its place in the batch', () => {
    const { atlas, pages } = setup();
    allocate(atlas, 0, 8);
    pages.flush();
    allocate(atlas, 8, 2);
    pages.flush();
    // The second flush is one rectangle from (20, 15): its cells are at
    // 0 and 10 in the scratch canvas.
    const rects = calls.filter(call => call.name === 'rect').map(call => call.args);
    expect(rects.slice(8)).toEqual([
      [0, 0, 10, 15],
      [10, 0, 10, 15]
    ]);
    const fills = calls.filter(call => call.name === 'fillText');
    expect(fills).toHaveLength(10);
    // The pen sits 2 px in and on the baseline 11 px down, in the cell.
    const transforms = calls.filter(call => call.name === 'setTransform').map(call => call.args);
    expect(transforms.at(-1)).toEqual([1, 0, 0, 1, 10, 0]);
    expect(fills.at(-1)!.args.slice(1)).toEqual([2, 11]);
  });
});

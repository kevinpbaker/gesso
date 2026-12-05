import { afterEach, describe, expect, it, vi } from 'vitest';
import { uploadsStraightAlpha } from './uploadsStraightAlpha';

/** A context whose texture gives back `stored` for the one pixel read, and that notes what was freed. */
function fakeGl(stored: readonly number[]): { gl: WebGL2RenderingContext; freed: string[] } {
  const freed: string[] = [];
  const gl = {
    TEXTURE_2D: 1,
    RGBA: 2,
    UNSIGNED_BYTE: 3,
    FRAMEBUFFER: 4,
    COLOR_ATTACHMENT0: 5,
    UNPACK_PREMULTIPLY_ALPHA_WEBGL: 6,
    createTexture: () => ({}),
    createFramebuffer: () => ({}),
    bindTexture: () => {},
    pixelStorei: () => {},
    texImage2D: () => {},
    bindFramebuffer: () => {},
    framebufferTexture2D: () => {},
    readPixels: (_x: number, _y: number, _w: number, _h: number, _f: number, _t: number, out: Uint8Array) => {
      out.set(stored);
    },
    deleteFramebuffer: () => freed.push('framebuffer'),
    deleteTexture: () => freed.push('texture')
  };
  return { gl: gl as unknown as WebGL2RenderingContext, freed };
}

function stubCanvas(): { closed: () => boolean } {
  let closed = false;
  class FakeOffscreenCanvas {
    getContext(): { fillStyle: string; fillRect: () => void } {
      return { fillStyle: '', fillRect: () => {} };
    }
    transferToImageBitmap(): { close: () => void } {
      return {
        close: () => {
          closed = true;
        }
      };
    }
  }
  vi.stubGlobal('OffscreenCanvas', FakeOffscreenCanvas);
  return { closed: () => closed };
}

describe('uploadsStraightAlpha', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('takes white at half alpha kept whole to be a straight texture, and frees what it made', () => {
    const canvas = stubCanvas();
    const { gl, freed } = fakeGl([255, 255, 255, 128]);
    expect(uploadsStraightAlpha(gl)).toBe(true);
    expect(freed.sort()).toEqual(['framebuffer', 'texture']);
    expect(canvas.closed()).toBe(true);
  });

  it('takes white at half alpha kept at half strength to be premultiplied', () => {
    stubCanvas();
    expect(uploadsStraightAlpha(fakeGl([128, 128, 128, 128]).gl)).toBe(false);
  });

  it('takes nothing read back to be premultiplied, as the blend assumes', () => {
    stubCanvas();
    expect(uploadsStraightAlpha(fakeGl([0, 0, 0, 0]).gl)).toBe(false);
  });

  it('is premultiplied where there is no canvas to make the probe on', () => {
    vi.stubGlobal('OffscreenCanvas', undefined);
    expect(uploadsStraightAlpha(fakeGl([255, 255, 255, 128]).gl)).toBe(false);
  });
});

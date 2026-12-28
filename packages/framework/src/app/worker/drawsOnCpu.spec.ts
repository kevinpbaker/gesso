import { describe, expect, it } from 'vitest';

import { drawsOnCpu } from './drawsOnCpu';

const GTK = 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.0 Safari/605.1.15';
const MAC = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko)';
const CHROME = 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/143.0.0.0 Safari/537.36';
const FIREFOX = 'Mozilla/5.0 (X11; Linux x86_64; rv:146.0) Gecko/20100101 Firefox/146.0';

/** A browser whose bitmaps take so long from each place, the first `cold` times as long. */
function browser(gpu: number, cpu: number, cold = 1) {
  let time = 0;
  let closed = 0;
  const taken: string[] = [];
  const make = (width: number, height: number): OffscreenCanvas => {
    let place = '';
    let turn = 0;
    return {
      width,
      height,
      getContext: (_: string, settings?: CanvasRenderingContext2DSettings) => {
        place = settings?.willReadFrequently === true ? 'cpu' : 'gpu';
        return { fillRect: () => {}, drawImage: () => {} };
      },
      transferToImageBitmap: () => {
        taken.push(place);
        time += (place === 'cpu' ? cpu : gpu) * (turn++ === 0 ? cold : 1);
        return { close: () => closed++ };
      }
    } as unknown as OffscreenCanvas;
  };
  return { ask: (agent: string) => drawsOnCpu(agent, make, () => time), taken, closed: () => closed };
}

describe('drawsOnCpu', () => {
  it('is so in WebKit where a bitmap from the GPU is slow', () => {
    const { ask, taken, closed } = browser(12, 0.5);
    expect(ask(GTK)).toBe(true);
    expect(taken).toEqual(['gpu', 'gpu', 'gpu', 'cpu', 'cpu']);
    expect(closed()).toBe(taken.length);
  });

  it('is not where the GPU is quick, which one look past the first settles', () => {
    const { ask, taken } = browser(0.6, 0.6, 40);
    expect(ask(MAC)).toBe(false);
    expect(taken).toEqual(['gpu', 'gpu']);
  });

  it('is not where the whole machine is slow', () => {
    expect(browser(12, 9).ask(GTK)).toBe(false);
  });

  it('is not asked of the other engines', () => {
    for (const agent of [CHROME, FIREFOX, '']) {
      const { ask, taken } = browser(100, 1);
      expect(ask(agent)).toBe(false);
      expect(taken).toEqual([]);
    }
  });

  it('is not where a canvas gives no context', () => {
    const none = (): OffscreenCanvas => ({ getContext: () => null }) as unknown as OffscreenCanvas;
    expect(drawsOnCpu(GTK, none, () => 0)).toBe(false);
  });
});

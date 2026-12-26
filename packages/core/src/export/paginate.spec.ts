import { describe, expect, it } from 'vitest';

import { paginate, stretchOf } from './paginate';
import { VectorCanvas, type VectorContext } from './VectorContext';
import type { VectorGroupItem, VectorScene } from './VectorScene';

function tall(height: number, draw: (ctx: VectorContext) => void): VectorScene {
  const canvas = new VectorCanvas(100, height, 1, null);
  draw(canvas.context);
  return { width: 100, height, items: canvas.context.items };
}

/** Lines of text 20 apart, the first with its baseline at 15. */
function lines(ctx: VectorContext, count: number, from = 0): void {
  ctx.font = '16px sans-serif';
  for (let i = 0; i < count; i++) {
    ctx.fillText(`line ${i}`, 0, from + i * 20 + 15);
  }
}

const saysOf = (item: VectorGroupItem): string[] =>
  item.items.flatMap(inner =>
    inner.kind === 'text' ? [inner.text] : inner.kind === 'group' ? saysOf(inner) : [inner.kind]
  );

describe('paginate', () => {
  it('keeps what fits on one page, however little', () => {
    expect(
      paginate(
        tall(80, ctx => lines(ctx, 4)),
        100
      )
    ).toHaveLength(1);
    expect(
      paginate(
        tall(80, () => {}),
        100
      )
    ).toEqual([{ top: 0, bottom: 80 }]);
  });

  it('cuts between lines, and starts the next page at one', () => {
    const scene = tall(400, ctx => lines(ctx, 20));
    const pages = paginate(scene, 110);
    const said = pages.map(page => saysOf(stretchOf(scene, page) as VectorGroupItem));
    // Every line once, and none in two.
    expect(said.flat()).toEqual(Array.from({ length: 20 }, (_, i) => `line ${i}`));
    for (const { top, bottom } of pages) {
      expect(bottom - top).toBeLessThanOrEqual(110);
    }
    // No gap at the head of a page: a line's letters start 0.8 em above its baseline.
    expect(pages[1]!.top).toBeCloseTo(5 * 20 + 15 - 16 * 0.8);
  });

  it('moves a box whole to the next page, and cuts one taller than half a page', () => {
    const boxed = tall(300, ctx => {
      ctx.fillRect(0, 0, 100, 60);
      ctx.fillRect(0, 70, 100, 45);
    });
    expect(paginate(boxed, 100)).toEqual([
      { top: 0, bottom: 70 },
      { top: 70, bottom: 170 }
    ]);
    const panel = tall(300, ctx => {
      ctx.fillRect(0, 0, 100, 240);
      lines(ctx, 12);
    });
    expect(paginate(panel, 100)).toHaveLength(3);
  });

  it('does not leave a page mostly empty for a box, and still keeps its lines whole', () => {
    const scene = tall(200, ctx => {
      ctx.fillRect(0, 0, 100, 10);
      ctx.save();
      ctx.beginPath();
      ctx.rect(0, 12, 100, 95);
      ctx.clip();
      lines(ctx, 5, 12);
      ctx.restore();
    });
    const [first, second] = paginate(scene, 100);
    // The clip is what a painted node or a card has round it: moving it whole would leave 12 of a page.
    expect(first!.bottom).toBeGreaterThan(80);
    expect(saysOf(stretchOf(scene, second!) as VectorGroupItem)).toEqual(['line 4']);
  });

  it('is not held up by how far a border could reach', () => {
    // A border's bounds leave room for a corner ten widths long, which rows 4 apart would all overlap by.
    const scene = tall(400, ctx => {
      ctx.lineWidth = 2;
      for (let i = 0; i < 10; i++) {
        ctx.strokeRect(1, i * 34 + 1, 98, 28);
      }
    });
    const pages = paginate(scene, 100);
    expect(pages.map(page => Math.round(page.top))).toEqual([0, 102, 204, 306]);
  });

  it('cuts what has to be cut, and asks for no page for the ground it lies on', () => {
    const picture = {} as CanvasImageSource;
    const scene = tall(500, ctx => {
      ctx.fillRect(0, 0, 100, 500);
      ctx.drawImage(picture, 0, 0, 100, 250);
    });
    expect(paginate(scene, 100)).toEqual([
      { top: 0, bottom: 100 },
      { top: 100, bottom: 200 },
      { top: 200, bottom: 300 }
    ]);
  });

  it('draws the ground under the whole of the last page it reaches', () => {
    const scene = tall(160, ctx => {
      ctx.fillRect(0, 0, 100, 160);
      lines(ctx, 2);
    });
    // Its lines end at 40, and what they are on does not.
    expect(paginate(scene, 200)).toEqual([{ top: 0, bottom: 160 }]);
  });

  it('shows of an item that goes on past a page only the part on it', () => {
    const scene = tall(300, ctx => ctx.fillRect(0, 0, 100, 240));
    const page = stretchOf(scene, { top: 100, bottom: 200 }) as VectorGroupItem;
    expect(page.matrix).toEqual([1, 0, 0, 1, 0, -100]);
    expect(page.items[0]).toMatchObject({ kind: 'group', clip: { bounds: { top: 100, bottom: 200 } } });
  });
});

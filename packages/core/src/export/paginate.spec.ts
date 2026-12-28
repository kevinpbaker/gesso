import { describe, expect, it } from 'vitest';

import { paginate, stretchOf } from './paginate';
import { VectorCanvas, type VectorContext } from './VectorContext';
import {
  boxUnder,
  grown,
  IDENTITY,
  multiply,
  pathBounds,
  type VectorGroupItem,
  type VectorItem,
  type VectorScene
} from './VectorScene';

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

/** A piece of an item on a page, in the drawing's own heights. */
interface Piece {
  readonly page: number;
  readonly top: number;
  readonly bottom: number;
}

/** Which heights of each line, picture and path are on which page, worked out from the pages themselves. */
function piecesOf(scene: VectorScene, height: number): Map<string, Piece[]> {
  const pieces = new Map<string, Piece[]>();
  paginate(scene, height).forEach((stretch, page) => {
    const walk = (items: readonly VectorItem[], matrix = IDENTITY, from = -Infinity, to = Infinity): void => {
      for (const item of items) {
        const under = ({ left, top, right, bottom }: VectorItem['bounds']) =>
          boxUnder(matrix, left, top, right - left, bottom - top);
        const clip = item.clip === null ? null : under(item.clip.bounds);
        const [high, low] = [Math.max(from, clip?.top ?? -Infinity), Math.min(to, clip?.bottom ?? Infinity)];
        if (item.kind === 'group') {
          walk(item.items, multiply(matrix, item.matrix), high, low);
          continue;
        }
        const box =
          item.kind === 'text'
            ? boxUnder(multiply(matrix, item.matrix), item.x, item.y - item.style.size * 0.8, 1, item.style.size * 1.02)
            : under(item.kind === 'path' ? grown(pathBounds(item.path), (item.stroke?.width ?? 0) / 2) : item.bounds);
        const name =
          item.kind === 'text' ? item.text : item.kind === 'image' ? (item.source as unknown as string) : nameOf(item);
        const [top, bottom] = [Math.max(box.top, high), Math.min(box.bottom, low)];
        if (bottom > top + 0.02) {
          // Nothing on a page is off the paper.
          expect(top).toBeGreaterThanOrEqual(stretch.top - 0.02);
          expect(bottom).toBeLessThanOrEqual(stretch.bottom + 0.02);
          expect(stretch.bottom - stretch.top).toBeLessThanOrEqual(height + 0.01);
          pieces.set(name, [...(pieces.get(name) ?? []), { page, top, bottom }]);
        }
      }
    };
    walk([{ ...stretchOf(scene, stretch), matrix: IDENTITY } as VectorItem]);
  });
  return pieces;
}

/** A path is known by its colour. */
const nameOf = (item: VectorItem): string => {
  const paint = item.kind === 'path' ? (item.fill ?? item.stroke!.paint) : null;
  return paint?.kind === 'color' ? `path ${paint.r}` : 'path';
};

/** A picture that is only its name. */
const picture = (name: string): CanvasImageSource => name as unknown as CanvasImageSource;

/** A line that turns every 10, so that no two heights of it look the same. */
function zigzag(ctx: VectorContext, left: number, top: number, bottom: number): void {
  ctx.beginPath();
  ctx.moveTo(left, top);
  for (let i = 1; i <= Math.round((bottom - top) / 10); i++) {
    ctx.lineTo(left + (i % 2) * 20, top + i * 10);
  }
  ctx.stroke();
}

/** That pieces lie one under the other from the first height to the last, with nothing missing. */
function expectAll(pieces: readonly Piece[] | undefined, top: number, bottom: number): void {
  let reached = top;
  for (const piece of pieces ?? []) {
    expect(piece.top).toBeLessThanOrEqual(reached + 0.03);
    reached = Math.max(reached, piece.bottom);
  }
  // Half a pixel at the very end is not worth a page.
  expect(reached).toBeGreaterThanOrEqual(bottom - 0.5);
}

describe('paginate', () => {
  it('goes on with a picture taller than a page to its end, whatever follows it', () => {
    const scene = tall(1000, ctx => {
      ctx.drawImage(picture('tall'), 0, 20, 100, 900);
      ctx.font = '16px sans-serif';
      ctx.fillText('caption', 0, 950);
    });
    const pieces = piecesOf(scene, 300);
    expect(pieces.get('tall')).toEqual([
      { page: 0, top: 20, bottom: 300 },
      { page: 1, top: 300, bottom: 600 },
      { page: 2, top: 600, bottom: 900 },
      { page: 3, top: 900, bottom: 920 }
    ]);
    expect(pieces.get('caption')).toHaveLength(1);
  });

  it('goes on with a curve, a gradient and a faded picture too', () => {
    const drawn: ((ctx: VectorContext) => void)[] = [
      ctx => zigzag(ctx, 0, 0, 900),
      ctx => {
        const paint = ctx.createLinearGradient(0, 0, 0, 900);
        paint.addColorStop(0, '#ff0000');
        paint.addColorStop(1, '#0000ff');
        ctx.fillStyle = paint;
        ctx.fillRect(0, 0, 100, 900);
      },
      ctx => {
        ctx.globalAlpha = 0.5;
        ctx.drawImage(picture('path'), 0, 0, 100, 900);
        ctx.globalAlpha = 1;
      }
    ];
    for (const draw of drawn) {
      const scene = tall(1000, ctx => {
        draw(ctx);
        ctx.fillStyle = '#000000';
        lines(ctx, 1, 950);
      });
      const pieces = piecesOf(scene, 300);
      expectAll(pieces.get('path') ?? pieces.get('path 0'), 0, 900);
      expect(pieces.get('line 0')).toHaveLength(1);
    }
  });

  it('goes on with a ground that has nothing on it', () => {
    const scene = tall(250, ctx => {
      ctx.fillStyle = 'rgb(9, 0, 0)';
      ctx.fillRect(0, 0, 100, 250);
    });
    expect(paginate(scene, 100)).toHaveLength(3);
    expectAll(piecesOf(scene, 100).get('path 9'), 0, 250);
  });

  it('has no page with nothing on it, however far down the first thing is', () => {
    const scene = tall(900, ctx => {
      ctx.drawImage(picture('a'), 0, 40, 100, 290);
      ctx.drawImage(picture('b'), 0, 700, 100, 150);
    });
    expect(paginate(scene, 300)).toEqual([
      { top: 40, bottom: 340 },
      { top: 700, bottom: 900 }
    ]);
  });

  it('starts a page at a tall picture and not at the caption after it', () => {
    const scene = tall(1000, ctx => {
      lines(ctx, 5);
      ctx.drawImage(picture('tall'), 0, 110, 100, 700);
      lines(ctx, 1, 820);
    });
    // The first cut comes in the gap above the picture.
    expect(paginate(scene, 105)[1]!.top).toBe(110);
    expectAll(piecesOf(scene, 105).get('tall'), 110, 810);
  });

  it('draws the foot of a box that a cut comes just above', () => {
    const scene = tall(400, ctx => {
      ctx.lineWidth = 2;
      ctx.strokeStyle = 'rgb(7, 0, 0)';
      ctx.strokeRect(1, 1, 98, 108);
      lines(ctx, 4, 5);
      lines(ctx, 3, 200);
    });
    expectAll(piecesOf(scene, 100).get('path 7'), 1, 109);
  });

  it('leaves out the gap at a cut through a plain box, as before', () => {
    const scene = tall(300, ctx => {
      ctx.fillStyle = '#eeeeee';
      ctx.fillRect(0, 0, 100, 240);
      ctx.fillStyle = '#000000';
      lines(ctx, 2);
      lines(ctx, 2, 120);
    });
    expect(paginate(scene, 100)[1]!.top).toBeCloseTo(120 + 15 - 16 * 0.8);
  });

  it('asks for the pages of a drawing with one mark as tall as itself', () => {
    const scene = tall(900, ctx => {
      zigzag(ctx, 40, 0, 900);
      lines(ctx, 1);
    });
    expect(paginate(scene, 300)).toHaveLength(3);
  });

  it.each([
    ['are half a line apart', 20, 10],
    ['are of two sizes', 16.7, 0]
  ])('fills the pages of two columns whose lines %s, and cuts none of them', (_, step, offset) => {
    const scene = tall(1010, ctx => {
      ctx.font = '16px sans-serif';
      ctx.fillText('title', 0, 15);
      for (let i = 0; i < 48; i++) {
        ctx.fillText(`left ${i}`, 0, 40 + i * 20);
        ctx.fillText(`right ${i}`, 50, 40 + offset + i * step);
      }
    });
    const pages = paginate(scene, 300);
    expect(pages.length).toBeLessThanOrEqual(5);
    const pieces = piecesOf(scene, 300);
    expect(pieces.size).toBe(1 + 48 + 48);
    for (const [name, on] of pieces) {
      expect(on, name).toHaveLength(1);
      expect(on[0]!.bottom - on[0]!.top, name).toBeCloseTo(16 * 1.02);
    }
    // The first page is as full as the others.
    expect([...pieces.values()].filter(([piece]) => piece!.page === 0).length).toBeGreaterThan(20);
  });

  it('keeps the line under a word with the word, and columns in a faded group whole', () => {
    const scene = tall(700, ctx => {
      const canvas = new VectorCanvas(100, 700, 1, null);
      const inner = canvas.context;
      inner.font = '16px sans-serif';
      for (let i = 0; i < 33; i++) {
        inner.fillText(`left ${i}`, 0, 20 + i * 20);
        inner.fillStyle = `rgb(${i}, 0, 0)`;
        inner.fillRect(0, 21 + i * 20, 10, 1);
        inner.fillText(`right ${i}`, 50, 30 + i * 20);
      }
      ctx.globalAlpha = 0.5;
      ctx.drawImage(canvas as unknown as CanvasImageSource, 0, 0, 100, 700);
    });
    expect(scene.items.map(item => item.kind)).toEqual(['group']);
    const pieces = piecesOf(scene, 230);
    for (let i = 0; i < 33; i++) {
      const [left] = pieces.get(`left ${i}`)!;
      expect(pieces.get(`left ${i}`)).toHaveLength(1);
      expect(pieces.get(`right ${i}`)).toHaveLength(1);
      expect(left!.bottom - left!.top).toBeCloseTo(16 * 1.02);
      expect(pieces.get(`path ${i}`)!.map(piece => piece.page)).toEqual([left!.page]);
    }
  });

  it('puts everything of a random drawing on a page: lines and pictures whole, tall things to their end', () => {
    // A small generator with a fixed seed, so a failure is the same failure again.
    let seed = 11;
    const next = (from: number, to: number): number =>
      from + ((seed = (seed * 48271) % 2147483647) / 2147483647) * (to - from);
    for (let round = 0; round < 200; round++) {
      const height = next(120, 400);
      const wanted: { name: string; top: number; bottom: number; whole: boolean }[] = [];
      let low = 0;
      const scene = tall(40_000, ctx => {
        for (let column = 0, made = 0, columns = next(1, 4); column < columns; column++) {
          for (let y = next(0, 40), left = next(3, 25); left > 0; left--, made++) {
            const kind = next(0, 10);
            const name = `item ${made}`;
            if (kind < 7) {
              const size = next(8, 30);
              ctx.font = `${size}px sans-serif`;
              ctx.fillText(name, column * 25, y + size * 0.8);
              wanted.push({ name, top: y, bottom: y + size * 1.02, whole: true });
              y += size * 1.02;
            } else if (kind < 9) {
              const tallness = kind < 8 ? next(20, height) : next(height, height * 3);
              ctx.drawImage(picture(name), column * 25, y, 20, tallness);
              wanted.push({ name, top: y, bottom: y + tallness, whole: tallness <= height });
              y += tallness;
            } else {
              const tallness = Math.ceil(next(2, 60)) * 10;
              ctx.strokeStyle = `rgb(${made}, 0, 0)`;
              zigzag(ctx, column * 25, y, y + tallness);
              wanted.push({ name: `path ${made}`, top: y, bottom: y + tallness, whole: false });
              y += tallness;
            }
            low = Math.max(low, y);
            y += next(0, 1) < 0.2 ? next(10, 150) : next(0, 6);
          }
        }
      });
      const pieces = piecesOf({ ...scene, height: low + 20 }, height);
      for (const { name, top, bottom, whole } of wanted) {
        const on = pieces.get(name);
        expect(on, `round ${round}, ${name}`).toBeDefined();
        expectAll(on, top, bottom);
        if (whole) {
          expect(on, `round ${round}, ${name}`).toHaveLength(1);
        } else if (!name.startsWith('path')) {
          // No height of a picture twice.
          expect(on!.reduce((sum, piece) => sum + piece.bottom - piece.top, 0)).toBeLessThan(bottom - top + 0.1);
        }
      }
      // Every page has something on it.
      const pages = new Set([...pieces.values()].flatMap(on => on.map(piece => piece.page)));
      expect(pages.size).toBe(Math.max(...pages) + 1);
    }
  });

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

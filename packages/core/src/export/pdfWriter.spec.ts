import { inflateSync } from 'node:zlib';
import { describe, expect, it } from 'vitest';

import type { GlyphOutline, GlyphTracer } from './glyphOutlines';
import { writePdf, type WritePdfOptions } from './pdfWriter';
import { predicted } from './pdfFile';
import { blurPixels, type RasterCanvasFactory } from './rasterItems';
import { VectorCanvas, type TextGauge, type VectorContext } from './VectorContext';
import type { VectorScene } from './VectorScene';

/**
 * What a PDF file says. What it looks like is checked by a program that
 * opens PDFs (`pnpm check:export`); this is that the file is put together
 * as one reads it, and that each drawing has the operators it needs.
 */

/** Every letter as wide as half its size, and an outline that says which letter it is by its height. */
const gauge = {
  font: '10px sans-serif',
  letterSpacing: '0px',
  measureText(this: { font: string; letterSpacing: string }, text: string) {
    const size = Number(/([\d.]+)px/.exec(this.font)![1]);
    return { width: [...text].length * (size / 2 + parseFloat(this.letterSpacing)) };
  }
} as unknown as TextGauge;

const tracer = {
  outline: (text: string): GlyphOutline =>
    text.trim() === ''
      ? { path: [], coloured: false }
      : { path: [0, 0, 0, 1, 5, 0, 1, 5, -text.codePointAt(0)! / 20, 3], coloured: false }
} as unknown as GlyphTracer;

function drawing(draw: (ctx: VectorContext) => void): VectorScene {
  const canvas = new VectorCanvas(100, 100, 1, gauge);
  draw(canvas.context);
  return { width: 100, height: 100, items: canvas.context.items };
}

/** The file as text, its streams made readable, once the table at its end has been checked against it. */
async function pdfOf(pages: VectorScene[], options: WritePdfOptions = {}): Promise<string> {
  const bytes = Buffer.from(await writePdf(pages, { gauge, tracer, ...options }));
  const file = bytes.toString('latin1');
  const table = Number(/startxref\n(\d+)\n%%EOF\n$/.exec(file)![1]);
  const starts = [...file.slice(table).matchAll(/^(\d{10}) 00000 n $/gm)].map(match => Number(match[1]));
  expect(file.slice(table)).toMatch(new RegExp(`^xref\\n0 ${starts.length + 1}\\n`));
  let out = '';
  starts.forEach((start, index) => {
    const object = file.slice(start);
    expect(object.startsWith(`${index + 1} 0 obj\n`)).toBe(true);
    const head = object.slice(0, object.indexOf('\nendobj'));
    const stream = head.indexOf('stream\n');
    if (stream < 0) {
      out += `${head}\n`;
      return;
    }
    const length = Number(/\/Length (\d+) >>/.exec(head)![1]);
    const from = start + stream + 'stream\n'.length;
    expect(file.slice(from + length, from + length + 11)).toBe('\nendstream\n');
    const data = bytes.subarray(from, from + length);
    out += `${head.slice(0, stream)}${(head.includes('/FlateDecode') ? inflateSync(data) : data).toString('latin1')}\n`;
  });
  return out;
}

const utf16 = (text: string): string =>
  [...text].map(letter => letter.charCodeAt(0).toString(16).toUpperCase().padStart(4, '0')).join('');

describe('writePdf', () => {
  it('writes each page at its size, a CSS pixel being three quarters of a point', async () => {
    const pdf = await pdfOf([drawing(() => {}), { width: 816, height: 1056, items: [] }], {
      title: 'Orders – December',
      lang: 'en-GB'
    });
    expect(pdf).toContain('/Count 2');
    expect(pdf).toContain('/MediaBox [0 0 75 75]');
    expect(pdf).toContain('/MediaBox [0 0 612 792]');
    expect(pdf).toContain(`/Title <FEFF${utf16('Orders – December')}>`);
    expect(pdf).toContain('/DisplayDocTitle true');
    // Down the page in the drawing, and up it in the file.
    expect(pdf).toContain('0.75 0 0 -0.75 0 792 cm');
  });

  it('keeps shapes as shapes, filled and stroked as they were drawn', async () => {
    const pdf = await pdfOf([
      drawing(ctx => {
        ctx.fillStyle = '#ff0000';
        ctx.fillRect(10, 20, 30, 40);
        ctx.globalAlpha = 0.5;
        ctx.strokeStyle = 'rgba(0, 0, 255, 0.5)';
        ctx.lineWidth = 3;
        ctx.lineCap = 'round';
        ctx.setLineDash([4, 2]);
        ctx.beginPath();
        ctx.moveTo(0, 0);
        ctx.lineTo(50, 50);
        ctx.stroke();
      })
    ]);
    expect(pdf).toContain('1 0 0 rg\n10 20 30 40 re\nf\n');
    expect(pdf).toContain('0 0 1 RG\n3 w 1 J 0 j 10 M\n[4 2] 0 d\n0 0 m\n50 50 l\nS\n');
    // Its own alpha times the draw's.
    expect(pdf).toContain('/CA 0.25');
  });

  it('writes words as letters that say what they are', async () => {
    const pdf = await pdfOf([
      drawing(ctx => {
        ctx.font = '20px sans-serif';
        ctx.fillText('AB A', 10, 50);
      })
    ]);
    // Three letters, the second A the same one as the first, each half an em wide.
    expect(pdf).toContain('/Widths [500 500 500]');
    expect(pdf).toContain('20 0 0 -20 10 50 Tm\n[<01><02><03><01>] TJ');
    expect(pdf).toContain(`<01> <${utf16('A')}>`);
    expect(pdf).toContain(`<02> <${utf16('B')}>`);
    expect(pdf).toContain(`<03> <${utf16(' ')}>`);
    // The outline of an A, in thousandths of an em and upwards.
    expect(pdf).toContain('0 0 m\n250 0 l\n250 163 l\nh\nf');
  });

  it('puts a letter where it was measured, spacing and all', async () => {
    const pdf = await pdfOf([
      drawing(ctx => {
        ctx.font = '20px sans-serif';
        ctx.letterSpacing = '5px';
        ctx.fillText('ABC', 0, 50);
      })
    ]);
    // Moved on by a quarter of an em more than each letter is wide.
    expect(pdf).toContain('[<01>-250<02>-250<03>] TJ');
  });

  it('tells the letters of a joined word apart, and draws the word with its first', async () => {
    const pdf = await pdfOf([
      drawing(ctx => {
        ctx.font = '20px sans-serif';
        ctx.direction = 'rtl';
        ctx.textAlign = 'right';
        ctx.fillText('مرحبا', 90, 50);
      })
    ]);
    for (const letter of 'مرحبا') {
      expect(pdf).toContain(`> <${utf16(letter)}>`);
    }
    // Five wide from 40 to 90: the first letter is the rightmost, and what it draws starts at the word's left edge.
    expect(pdf).toContain('20 0 0 -20 80 50 Tm');
    expect(pdf).toContain('-2000 0 m');
    expect(pdf.split(' d1\n').filter(glyph => /^-?\d+ -?\d+ m/.test(glyph))).toHaveLength(1);
  });

  it('puts the alpha of a gradient in a mask, since a shading has none', async () => {
    const pdf = await pdfOf([
      drawing(ctx => {
        const fade = ctx.createLinearGradient(0, 0, 100, 0);
        fade.addColorStop(0, 'rgba(255, 0, 0, 1)');
        fade.addColorStop(0.5, 'rgba(0, 255, 0, 1)');
        fade.addColorStop(1, 'rgba(0, 0, 255, 0)');
        ctx.fillStyle = fade as unknown as string;
        ctx.fillRect(0, 0, 100, 100);
      })
    ]);
    expect(pdf).toContain('/ShadingType 2 /ColorSpace /DeviceRGB /Coords [0 0 100 0]');
    expect(pdf).toContain('/Bounds [0.5]');
    expect(pdf).toContain('/ColorSpace /DeviceGray');
    expect(pdf).toContain('/SMask << /S /Luminosity');
  });

  it('fades and blends a layer as one, in a group of its own', async () => {
    const pdf = await pdfOf([
      drawing(ctx => {
        const layer = new VectorCanvas(50, 50, 1, null);
        layer.context.fillRect(0, 0, 10, 10);
        layer.context.globalCompositeOperation = 'color-burn';
        layer.context.fillRect(5, 5, 10, 10);
        ctx.globalAlpha = 0.5;
        ctx.drawImage(layer.host as unknown as ImageBitmap, 20, 20, 50, 50);
      })
    ]);
    expect(pdf).toContain('/ca 0.5 /CA 0.5 /BM /Normal');
    expect(pdf).toContain('/BM /ColorBurn');
    expect(pdf).toMatch(/\/Subtype \/Form [^\n]*\/Group << \/S \/Transparency \/I true/);
    expect(pdf).toMatch(/1 0 0 1 20 20 cm\n\/X\d+ Do/);
  });

  it('holds a picture once however often it is drawn, and a JPEG as it is', async () => {
    const photo = {} as CanvasImageSource;
    const images = new Map([
      [photo, { type: 'image/jpeg' as const, bytes: new Uint8Array([0xff, 0xd8, 0xff, 0xd9]), width: 4, height: 2 }]
    ]);
    const pdf = await pdfOf(
      [
        drawing(ctx => {
          ctx.drawImage(photo, 0, 0, 40, 20);
          ctx.drawImage(photo, 50, 0, 40, 20);
        })
      ],
      { images }
    );
    expect(pdf.split('/Filter /DCTDecode')).toHaveLength(2);
    expect(pdf).toContain('\u00ff\u00d8\u00ff\u00d9');
    // The unit square, turned over: a PDF's pictures have their first row at the top.
    expect(pdf).toContain('40 0 0 -20 0 20 cm');
    expect(pdf).toContain('40 0 0 -20 50 20 cm');
  });

  it('draws a blur as pixels, and only what is blurred', async () => {
    const made: number[][] = [];
    const createCanvas: RasterCanvasFactory = (width, height) => {
      made.push([width, height]);
      const ctx = new Proxy(
        { canvas: null, getImageData: () => ({ data: new Uint8ClampedArray(width * height * 4), width, height }) },
        { get: (target, name) => (name in target ? target[name as 'canvas'] : () => {}), set: () => true }
      );
      return { getContext: () => ctx } as unknown as OffscreenCanvas;
    };
    const pdf = await pdfOf(
      [
        drawing(ctx => {
          ctx.shadowColor = '#000000';
          ctx.shadowBlur = 6;
          ctx.fillStyle = '#ffffff';
          ctx.fillRect(40, 40, 20, 20);
        })
      ],
      { createCanvas }
    );
    // A deviation of 3 reaches 9 to each side of the box: about 40 wide, at a pixel to a pixel.
    expect(made[0]![0]).toBeGreaterThanOrEqual(38);
    expect(made[0]![0]).toBeLessThanOrEqual(42);
    expect(pdf.match(/\/Subtype \/Image/g)).toHaveLength(2);
    expect(pdf).toContain('1 1 1 rg\n40 40 20 20 re\nf\n');
  });

  it('is whole where nothing can deflate', async () => {
    const pdf = await pdfOf([drawing(ctx => ctx.fillRect(0, 0, 1, 1))], { deflate: async () => null });
    expect(pdf).not.toContain('FlateDecode');
    expect(pdf).toContain('0 0 1 1 re');
  });
});

describe('predicted', () => {
  it('keeps each row as what it adds to the row above or the pixel before', () => {
    const flat = predicted(new Uint8Array([9, 9, 9, 9, 9, 9]), { columns: 3, channels: 1 });
    // The first row from its left, the second from the first.
    expect([...flat]).toEqual([1, 9, 0, 0, 2, 0, 0, 0]);
  });
});

describe('blurPixels', () => {
  it('spreads coverage by a Gaussian of the deviation, and keeps the colour', () => {
    const size = 61;
    const data = new Uint8ClampedArray(size * size * 4);
    // An edge down the middle, red to its right.
    for (let y = 0; y < size; y++) {
      for (let x = 30; x < size; x++) {
        data.set([200, 0, 0, 255], (y * size + x) * 4);
      }
    }
    blurPixels({ data, width: size, height: size }, 4);
    const row = (x: number): number[] => [...data.subarray((30 * size + x) * 4, (30 * size + x) * 4 + 4)];
    // What a Gaussian comes to 0, 4 and 8 pixels either side of an edge.
    for (const [x, share] of [
      [25.5, 0.159],
      [29.5, 0.5],
      [33.5, 0.841]
    ] as const) {
      const alpha = (row(Math.floor(x))[3]! + row(Math.ceil(x))[3]!) / 2;
      expect(Math.abs(alpha / 255 - share)).toBeLessThan(0.02);
    }
    expect(Math.abs(row(28)[0]! - 200)).toBeLessThan(3);
  });
});

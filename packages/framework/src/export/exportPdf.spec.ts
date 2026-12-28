import { describe, expect, it } from 'vitest';

import { Box, Column, Text } from 'gesso-core';
import type { VectorItem, VectorScene } from 'gesso-core/export';
import { exportPages } from './exportPages';
import { exportPdf } from './exportPdf';
import { layoutPages, type PageNumber } from './layoutPages';

/**
 * A component laid out on paper, without a canvas: sizes, and what is on
 * which page. How a page looks is checked by `pnpm check:export`.
 */
const rows = (count: number) => Column(...Array.from({ length: count }, (_, i) => Text({ text: `Row ${i + 1}` })));
const words = (svg: string): string[] => [...svg.matchAll(/>([^<>]+)<\/text>/g)].map(match => match[1]!);

/** Each line on a page, and where on the paper it is. */
function linesOn(page: VectorScene): { text: string; top: number; bottom: number }[] {
  const walk = (items: readonly VectorItem[], down: number): { text: string; top: number; bottom: number }[] =>
    items.flatMap(item => {
      if (item.kind === 'group') {
        return walk(item.items, down + item.matrix[5]);
      }
      const base = item.kind === 'text' ? item.y + item.matrix[5] + down : 0;
      return item.kind === 'text'
        ? [{ text: item.text, top: base - item.style.size * 0.8, bottom: base + item.style.size * 0.22 }]
        : [];
    });
  return walk(page.items, 0);
}

describe('exportPages', () => {
  it('puts every row on a page once, with the page counted at its foot', async () => {
    const { pages, width, height } = await exportPages(rows(150), {
      page: 'Letter',
      footer: ({ number, count }) => Text({ text: `Page ${number} of ${count}` })
    });
    expect([width, height]).toEqual([816, 1056]);
    expect(pages.length).toBeGreaterThan(2);
    const said = pages.map(words);
    expect(said.flat().filter(text => text.startsWith('Row'))).toEqual(
      Array.from({ length: 150 }, (_, i) => `Row ${i + 1}`)
    );
    expect(said.map(page => page.at(-1))).toEqual(pages.map((_, i) => `Page ${i + 1} of ${pages.length}`));
  });

  it('starts each part of a list on a page of its own', async () => {
    const { pages } = await exportPages([Text({ text: 'Invoice' }), Text({ text: 'Terms' })], { title: 'Invoice 12' });
    expect(pages.map(words)).toEqual([['Invoice'], ['Terms']]);
  });
});

describe('layoutPages', () => {
  it('lays things out between the margins, on paper turned on its side', async () => {
    const { pages } = await layoutPages(Box({ height: 10, backgroundColor: '#ff0000' }), {
      page: { width: 300, height: 500 },
      landscape: true,
      margin: { top: 10, right: 20, bottom: 30, left: 40 },
      scale: 0.5
    });
    expect([pages[0]!.width, pages[0]!.height]).toEqual([500, 300]);
    const [body] = pages[0]!.items;
    // Twice as much room across at half the size.
    expect(body).toMatchObject({ kind: 'group', matrix: [0.5, 0, 0, 0.5, 40, 10] });
    expect(JSON.stringify(body)).toContain('"right":880');
  });

  it('makes one page the size of what is on it', async () => {
    const { pages } = await layoutPages(Box({ height: 5000, backgroundColor: '#ff0000' }), {
      page: 'content',
      width: 200
    });
    expect(pages.map(page => [page.width, page.height])).toEqual([[200, 5000]]);
  });

  it.each(['header', 'footer'] as const)('leaves room for the tallest %s, whichever page it is on', async part => {
    // Nothing on the first page and more on each after it, as a running total or a "continued" has.
    const growing = ({ number }: PageNumber) =>
      Box({ height: number === 1 ? 0 : 30 + number, backgroundColor: '#0000ff' });
    const { pages } = await layoutPages(rows(200), { page: { width: 400, height: 500 }, margin: 0, [part]: growing });
    expect(pages.length).toBeGreaterThan(5);
    const said: string[] = [];
    pages.forEach((page, i) => {
      const tall = i === 0 ? 0 : 31 + i;
      const [from, to] = part === 'header' ? [tall, 500] : [0, 500 - tall];
      for (const { text, top, bottom } of linesOn(page)) {
        said.push(text);
        expect(top, `${text} on page ${i + 1}`).toBeGreaterThanOrEqual(from - 0.5);
        expect(bottom, `${text} on page ${i + 1}`).toBeLessThanOrEqual(to + 0.5);
      }
    });
    expect(said).toEqual(Array.from({ length: 200 }, (_, i) => `Row ${i + 1}`));
  });

  it('leaves room for a header that grows on the one page of a drawing', async () => {
    const header = ({ count }: PageNumber) => Box({ height: count * 20, backgroundColor: '#0000ff' });
    const { pages } = await layoutPages([rows(1), rows(1)], { page: 'content', width: 200, header });
    expect(pages.map(page => Math.round(linesOn(page)[0]!.top) >= 40)).toEqual([true, true]);
    expect(pages[0]!.height).toBeGreaterThanOrEqual(56);
  });

  it('says so when a document is too tall to lay out whole', async () => {
    const long = Column(
      ...Array.from({ length: 3 }, (_, i) => Column({ height: 400_000 }, Text({ text: `Part ${i + 1}` })))
    );
    const { errors, pages } = await layoutPages(long, { page: { width: 400, height: 40_000 }, margin: 0 });
    expect(errors).toEqual([expect.stringContaining('taller than 1,000,000')]);
    expect(pages.flatMap(linesOn).map(line => line.text)).toEqual(['Part 1', 'Part 2', 'Part 3']);
    expect((await layoutPages(rows(3), {})).errors).toEqual([]);
  });

  it('says so when nothing is left of the page', async () => {
    await expect(layoutPages(rows(1), { page: 'A5', margin: 400 })).rejects.toThrow('no room');
    await expect(layoutPages(rows(1), { page: 'A5', header: () => Box({ height: 900 }) })).rejects.toThrow('no room');
  });
});

describe('exportPdf', () => {
  it('hands back a PDF file and how many pages it has', async () => {
    const { pdf, pages, errors } = await exportPdf(rows(100), { title: 'Rows' });
    const file = Buffer.from(pdf).toString('latin1');
    expect(errors).toEqual([]);
    expect(file.startsWith('%PDF-1.7')).toBe(true);
    expect(pages).toBeGreaterThan(1);
    expect(file.match(/\/Type \/Page /g)).toHaveLength(pages);
    // A4 in points.
    expect(file).toContain('/MediaBox [0 0 595.2756 841.8898]');
  });
});

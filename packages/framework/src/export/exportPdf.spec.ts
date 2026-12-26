import { describe, expect, it } from 'vitest';

import { Box, Column, Text } from 'gesso-core';
import { exportPages } from './exportPages';
import { exportPdf } from './exportPdf';
import { layoutPages } from './layoutPages';

/**
 * A component laid out on paper, without a canvas: sizes, and what is on
 * which page. How a page looks is checked by `pnpm check:export`.
 */
const rows = (count: number) => Column(...Array.from({ length: count }, (_, i) => Text({ text: `Row ${i + 1}` })));
const words = (svg: string): string[] => [...svg.matchAll(/>([^<>]+)<\/text>/g)].map(match => match[1]!);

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

import { GlyphTracer, measuringContext, writePdf } from 'gesso-core/export';

import type { FrameworkChild } from '../ComponentElement';
import { layoutPages, type PagesOptions } from './layoutPages';
import type { ExportReport } from './settleScene';

export interface ExportPdfOptions extends PagesOptions {
  /** The language the words are in, as a tag such as `en-GB`, for a program that reads the file aloud. */
  readonly lang?: string;
}

export interface ExportedPdf extends Omit<ExportReport, 'clipped'> {
  readonly pdf: Uint8Array;
  /** How many pages it came to. */
  readonly pages: number;
}

/**
 * Draws a component to a PDF file: pages of shapes, and words that can be
 * selected, searched and copied.
 *
 *   const { pdf } = await exportPdf(<Invoice order={order} />, { page: 'Letter' });
 *   await native.saveFile({ name: 'invoice.pdf', contents: pdf });
 *
 * It is laid out in the width between the margins and cut into pages
 * between lines and boxes. Given an array, each part starts a page.
 */
export async function exportPdf(
  document: FrameworkChild | readonly FrameworkChild[],
  options: ExportPdfOptions = {}
): Promise<ExportedPdf> {
  const { lang, ...rest } = options;
  const { pages, images, ...report } = await layoutPages(document, rest, { pixels: true });
  const canvas = typeof OffscreenCanvas !== 'undefined';
  const pdf = await writePdf(pages, {
    images,
    gauge: measuringContext(),
    tracer: canvas ? new GlyphTracer(new OffscreenCanvas(1, 1), true) : null,
    ...(canvas ? { createCanvas: (width: number, height: number) => new OffscreenCanvas(width, height) } : {}),
    ...(options.title === undefined ? {} : { title: options.title }),
    ...(lang === undefined ? {} : { lang })
  });
  return { pdf, pages: pages.length, ...report };
}

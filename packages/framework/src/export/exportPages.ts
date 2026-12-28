import { dataUrl, writeSvg } from 'gesso-core/export';

import type { FontFamilyDeclaration } from '../app/FontService';
import type { FrameworkChild } from '../ComponentElement';
import { fontsFor } from './exportFonts';
import { layoutPages, type PagesOptions } from './layoutPages';
import type { ExportReport } from './settleScene';

export interface ExportPagesOptions extends PagesOptions {
  /** Fonts given to `useFonts` as bytes rather than a URL, for the pages to carry. */
  readonly fonts?: readonly FontFamilyDeclaration[];
}

export interface ExportedPages extends Omit<ExportReport, 'clipped'> {
  /** Each page as an SVG file. */
  readonly pages: readonly string[];
  /** The paper, in CSS pixels. */
  readonly width: number;
  readonly height: number;
  readonly title?: string;
}

/**
 * Lays a component out on paper, for `NativeService.print`.
 *
 *   await native.print(await exportPages(<Invoice order={order} />, { page: 'Letter' }));
 *
 * It takes what `exportPdf` takes and cuts pages in the same places. The
 * pages are SVG because a browser prints those as they are: the printer
 * gets shapes and letters, not a picture of them.
 */
export async function exportPages(
  document: FrameworkChild | readonly FrameworkChild[],
  options: ExportPagesOptions = {}
): Promise<ExportedPages> {
  const { fonts, ...rest } = options;
  const { pages, images, ...report } = await layoutPages(document, rest);
  const urls = new Map([...images].map(([source, image]) => [source, dataUrl(image.type, image.bytes)]));
  const files = await Promise.all(
    pages.map(async page => writeSvg(page, { images: urls, fonts: await fontsFor(page, fonts) }))
  );
  const { width, height } = pages[0]!;
  return {
    pages: files,
    width,
    height,
    ...(options.title === undefined ? {} : { title: options.title }),
    ...report
  };
}

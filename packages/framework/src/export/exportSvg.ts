import { dataUrl, GlyphTracer, measuringContext, writeSvg } from 'gesso-core/export';

import type { FontFamilyDeclaration } from '../app/FontService';
import type { FrameworkChild } from '../ComponentElement';
import { fontsFor } from './exportFonts';
import { settleScene, type ExportOptions, type ExportReport } from './settleScene';

export interface ExportSvgOptions extends ExportOptions {
  /** The drawing's width, in logical pixels: what the tree is laid out in. */
  readonly width: number;
  /** Its height. Left out, it is as tall as its content, up to `maxHeight`. */
  readonly height?: number;
  readonly maxHeight?: number;
  /** What the drawing is. A screen reader reads it out, and some viewers show it. */
  readonly title?: string;
  /**
   * `text` (the default) keeps words as words, to select, search and
   * edit. `shapes` draws them as outlines: it looks the same in a program
   * without the fonts, and nothing in it can be read or changed.
   */
  readonly text?: 'text' | 'shapes';
  /**
   * Whether the font files the application loaded go in the file, where
   * its text uses them (default true). A browser reads them; most design
   * programs do not, and need the font installed or `text: 'shapes'`.
   */
  readonly embedFonts?: boolean;
  /** Fonts given to `useFonts` as bytes rather than a URL, for the file to carry. */
  readonly fonts?: readonly FontFamilyDeclaration[];
}

export interface ExportedSvg extends ExportReport {
  readonly svg: string;
  readonly width: number;
  readonly height: number;
}

/**
 * Draws a component to an SVG file: shapes and text, not a picture of
 * them.
 *
 *   const { svg } = await exportSvg(<Plan rooms={rooms.value} />, { width: 800 });
 *   await native.saveFile({ name: 'plan.svg', contents: svg });
 *
 * The component is laid out off screen in a runtime of its own, as
 * `renderFrame` lays one out, and drawn by the renderer that draws the
 * window. Give it what it draws as inputs; it does not share the state of
 * the one on screen.
 */
export async function exportSvg(root: FrameworkChild, options: ExportSvgOptions): Promise<ExportedSvg> {
  const { title, text = 'text', embedFonts = true, fonts, ...layout } = options;
  const { scene, images, ...report } = await settleScene(root, layout);
  const gauge = measuringContext();
  const outlines =
    text === 'shapes' && gauge !== null && typeof OffscreenCanvas !== 'undefined'
      ? { tracer: new GlyphTracer(new OffscreenCanvas(1, 1)), gauge }
      : undefined;
  const svg = writeSvg(scene, {
    ...(title === undefined ? {} : { title }),
    images: new Map([...images].map(([source, image]) => [source, dataUrl(image.type, image.bytes)])),
    fonts: embedFonts && text === 'text' ? await fontsFor(scene, fonts) : [],
    ...(outlines === undefined ? {} : { outlines })
  });
  return { svg, width: scene.width, height: scene.height, ...report };
}

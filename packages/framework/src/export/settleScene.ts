import { CanvasTextMeasurer } from 'gesso-core/internal';
import {
  blankCanvas,
  encodeImages,
  measuringContext,
  recordScene,
  type EncodedImage,
  type EncodeImagesOptions,
  type VectorScene
} from 'gesso-core/export';

import { settleFrame, type PictureCanvas, type RenderFrameOptions } from '../app/renderFrame';
import type { FrameworkChild } from '../ComponentElement';

/** What every export takes: how the tree is laid out, and what it is drawn with. */
export interface ExportOptions extends Pick<
  RenderFrameOptions,
  | 'theme'
  | 'transparent'
  | 'channels'
  | 'services'
  | 'colorScheme'
  | 'media'
  | 'settleMs'
  | 'pictureWaitMs'
  | 'awaitFirstValues'
> {
  /**
   * The most pixels a picture keeps for each logical pixel it is shown
   * across. Default 3, which is 288 to the inch on paper.
   */
  readonly imageDensity?: number;
}

/** What an export could not do, said beside what it did. */
export interface ExportReport {
  /** Whether the content was taller than `maxHeight`, and is cut off there. */
  readonly clipped: boolean;
  /** What was thrown and not caught while the tree was laid out, and what a document on pages is missing. */
  readonly errors: readonly string[];
  /** The pictures still on their way when it was drawn, by source, and left out. */
  readonly unloaded: readonly string[];
  /** Why each picture that did not load failed. */
  readonly failed: readonly string[];
}

export interface SettledScene extends ExportReport {
  readonly scene: VectorScene;
  readonly images: ReadonlyMap<CanvasImageSource, EncodedImage>;
}

/** Taller than any page, and still a number a layout is exact at. */
export const MAX_HEIGHT = 1_000_000;

/** Lays a tree out off screen, and records what it draws once it has settled. */
export function settleScene(
  root: FrameworkChild,
  options: ExportOptions & Pick<RenderFrameOptions, 'width' | 'height' | 'maxHeight'>,
  encode: Pick<EncodeImagesOptions, 'pixels'> = {}
): Promise<SettledScene> {
  const gauge = measuringContext();
  const { imageDensity, ...layout } = options;
  return settleFrame(
    root,
    {
      maxHeight: MAX_HEIGHT,
      pace: 'fast',
      ...layout,
      // Nothing of the frame is looked at, so nothing is drawn: it is laid out, and then recorded.
      createCanvas: (width, height) => blankCanvas(width, height, gauge) as PictureCanvas
    },
    async ({ runtime, width, height, clipped, errors, unloaded, failed }) => {
      const engine = runtime['engine'];
      const text = new CanvasTextMeasurer(
        (blankCanvas(1, 1, gauge) as unknown as { getContext(): never }).getContext()
      );
      const scene = recordScene(runtime.layoutRoot(), engine, text, { box: { x: 0, y: 0, width, height }, gauge });
      const images = await encodeImages(scene, {
        ...encode,
        ...(imageDensity === undefined ? {} : { density: imageDensity })
      });
      return { scene, images, clipped, errors, unloaded, failed };
    }
  );
}

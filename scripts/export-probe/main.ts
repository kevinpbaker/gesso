import { exportSvg } from '../../packages/framework/src/export/index.ts';
import { renderFrame } from '../../packages/framework/src/index.ts';
import type { FrameworkChild } from '../../packages/framework/src/ComponentElement.ts';
import { compare, SQUARE, type Apart } from './compare.ts';
import { scenes, type Scene } from './scenes.ts';

/**
 * Draws every scene twice: with `renderFrame`, which is what the screen
 * shows, and as an SVG file that this browser then opens as a picture.
 * The page publishes how far apart the two are, and a picture of both
 * side by side, for `scripts/check-export.ts` to judge and keep.
 */
export interface ExportCase extends Apart {
  readonly name: string;
  /** What went wrong while it was drawn, if anything did. */
  readonly errors: readonly string[];
  /** The screen's, the file's, and where they differ, as one PNG `data:` URL. */
  readonly picture: string;
}

declare global {
  interface Window {
    gessoExports: ExportCase[] | string;
  }
}

const SCALE = 2;

async function draw(scene: Scene, text: 'text' | 'shapes'): Promise<ExportCase> {
  const layout = { width: scene.width, height: scene.height, settleMs: 300 };
  const root = (): FrameworkChild => scene.root() as FrameworkChild;
  const screen = await renderFrame(root(), { ...layout, scale: SCALE });
  const file = await exportSvg(root(), { ...layout, text });

  const width = scene.width * SCALE;
  const height = scene.height * SCALE;
  const canvas = document.createElement('canvas');
  canvas.width = width * 3;
  canvas.height = height;
  const ctx = canvas.getContext('2d', { willReadFrequently: true })!;
  ctx.drawImage(await createImageBitmap(new Blob([screen.png as BlobPart])), 0, 0, width, height);
  ctx.drawImage(await opened(file.svg), width, 0, width, height);
  const one = ctx.getImageData(0, 0, width, height).data;
  const other = ctx.getImageData(width, 0, width, height).data;
  ctx.fillStyle = '#d00000';
  const apart = compare(one, other, width, height, (x, y) => ctx.fillRect(width * 2 + x, y, SQUARE, SQUARE));
  return {
    name: text === 'shapes' ? `${scene.name}, as shapes` : scene.name,
    ...apart,
    errors: [...file.errors, ...file.failed, ...file.unloaded],
    picture: canvas.toDataURL('image/png')
  };
}

/** The file as a program that is given it sees it: an image, which can fetch nothing and read nothing of the page. */
async function opened(svg: string): Promise<HTMLImageElement> {
  const image = new Image();
  image.src = URL.createObjectURL(new Blob([svg], { type: 'image/svg+xml' }));
  await image.decode();
  return image;
}

try {
  const cases: ExportCase[] = [];
  for (const scene of await scenes()) {
    cases.push(await draw(scene, 'text'));
    if (scene.name === 'words') {
      cases.push(await draw(scene, 'shapes'));
    }
  }
  window.gessoExports = cases;
} catch (error) {
  window.gessoExports = String((error as Error)?.stack ?? error);
}

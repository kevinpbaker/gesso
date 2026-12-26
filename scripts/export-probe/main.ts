import { Column } from '../../packages/core/src/index.ts';
import { printPages } from '../../packages/framework/src/app/printPages.ts';
import { exportPages, exportPdf, exportSvg } from '../../packages/framework/src/export/index.ts';
import { renderFrame } from '../../packages/framework/src/index.ts';
import type { FrameworkChild } from '../../packages/framework/src/ComponentElement.ts';
import { compare, SQUARE, type Apart } from './compare.ts';
import { footer, report } from './report.ts';
import { scenes, type Scene } from './scenes.ts';

/** How far a file's drawing is from the screen's, and both of them and their difference as one PNG `data:` URL. */
export interface Compared extends Apart {
  readonly picture: string;
}

/**
 * Draws every scene with `renderFrame`, which is what the screen shows,
 * and as an SVG file that this browser then opens as a picture. The page
 * publishes how far apart the two are, and a picture of both side by
 * side, for `scripts/check-export.ts` to judge and keep.
 */
export interface ExportCase extends Compared {
  readonly name: string;
  /** What went wrong while it was drawn, if anything did. */
  readonly errors: readonly string[];
  /** The same drawing as a PDF file, in base64: a browser opens none as a picture, so the script does. */
  readonly pdf: string;
}

declare global {
  interface Window {
    gessoExports: ExportCase[] | string;
    /** Compares a scene with the pixels of its PDF: three bytes to each, in base64. */
    gessoComparePdf: (name: string, pixels: string) => Compared;
    /** A document some pages long as a PDF file, in base64. */
    gessoReport: () => Promise<string>;
    /** Turns this page into the one that document would be printed from; resolves with how many sheets it has. */
    gessoShowPrint: () => Promise<number>;
  }
}

const SCALE = 2;

/** Each scene as the screen has it, by name, to compare its other files with. */
const screens = new Map<string, HTMLCanvasElement>();

async function draw(scene: Scene, text: 'text' | 'shapes'): Promise<ExportCase> {
  const layout = { width: scene.width, height: scene.height, settleMs: 300 };
  const root = (): FrameworkChild => scene.root() as FrameworkChild;
  const screen = await renderFrame(root(), { ...layout, scale: SCALE });
  const file = await exportSvg(root(), { ...layout, text });
  // A page is as tall as what is on it asks to be, so the scene is given its height here rather than by the page.
  const { pdf } = await exportPdf(Column({ height: scene.height }, scene.root()) as FrameworkChild, {
    page: { width: scene.width, height: scene.height },
    margin: 0,
    settleMs: 300,
    title: scene.name
  });

  const shown = canvasOf(scene.width * SCALE, scene.height * SCALE);
  shown
    .getContext('2d')!
    .drawImage(await createImageBitmap(new Blob([screen.png as BlobPart])), 0, 0, shown.width, shown.height);
  screens.set(scene.name, shown);
  return {
    name: text === 'shapes' ? `${scene.name}, as shapes` : scene.name,
    ...beside(shown, await opened(file.svg)),
    errors: [...file.errors, ...file.failed, ...file.unloaded],
    pdf: base64(pdf)
  };
}

/** Two pictures of a drawing side by side, and what is different between them. */
function beside(screen: HTMLCanvasElement, file: CanvasImageSource): Compared {
  const { width, height } = screen;
  const canvas = canvasOf(width * 3, height);
  const ctx = canvas.getContext('2d', { willReadFrequently: true })!;
  ctx.drawImage(screen, 0, 0);
  ctx.drawImage(file, width, 0, width, height);
  const one = ctx.getImageData(0, 0, width, height).data;
  const other = ctx.getImageData(width, 0, width, height).data;
  ctx.fillStyle = '#d00000';
  const apart = compare(one, other, width, height, (x, y) => ctx.fillRect(width * 2 + x, y, SQUARE, SQUARE));
  return { ...apart, picture: canvas.toDataURL('image/png') };
}

function canvasOf(width: number, height: number): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  return canvas;
}

/** The file as a program that is given it sees it: an image, which can fetch nothing and read nothing of the page. */
async function opened(svg: string): Promise<HTMLImageElement> {
  const image = new Image();
  image.src = URL.createObjectURL(new Blob([svg], { type: 'image/svg+xml' }));
  await image.decode();
  return image;
}

function base64(bytes: Uint8Array): string {
  let binary = '';
  for (let i = 0; i < bytes.length; i += 0x8000) {
    binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  }
  return btoa(binary);
}

window.gessoComparePdf = (name, pixels) => {
  const screen = screens.get(name)!;
  const image = new ImageData(screen.width, screen.height);
  const from = atob(pixels);
  for (let i = 0; i < screen.width * screen.height; i++) {
    for (let channel = 0; channel < 3; channel++) {
      image.data[i * 4 + channel] = from.charCodeAt(i * 3 + channel);
    }
    image.data[i * 4 + 3] = 255;
  }
  const drawn = canvasOf(screen.width, screen.height);
  drawn.getContext('2d')!.putImageData(image, 0, 0);
  return beside(screen, drawn);
};

const paged = {
  page: 'A4',
  title: 'Orders in December',
  footer: (page: { readonly number: number; readonly count: number }) => footer(page) as FrameworkChild
} as const;

window.gessoReport = async () => base64((await exportPdf(report() as FrameworkChild, paged)).pdf);

window.gessoShowPrint = async () => {
  // The pages stay readable after the print has let go of them, for this page to show.
  URL.revokeObjectURL = () => {};
  const pages = await exportPages(report() as FrameworkChild, paged);
  const answer = await printPages(window, { op: 'print', ...pages });
  const inside = document.querySelector('iframe')?.contentDocument;
  if (answer.outcome !== 'ok' || inside == null) {
    throw new Error(`The print came to nothing: ${answer.error}`);
  }
  document.documentElement.innerHTML = inside.documentElement.innerHTML;
  await Promise.all([...document.images].map(image => image.decode()));
  return pages.pages.length;
};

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

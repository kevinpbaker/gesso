import type { VectorItem, VectorMatrix, VectorScene } from './VectorScene';

/** A canvas a picture is copied to and read back from as a file. */
export interface EncodeCanvas {
  getContext(kind: '2d'): unknown;
  convertToBlob(options?: { type?: string; quality?: number }): Promise<Blob>;
}

export interface EncodeImagesOptions {
  /**
   * The most pixels a picture keeps for each logical pixel it is shown
   * across. Default 3, which is 288 to the inch on paper. A photo shown
   * as a thumbnail is then stored as one.
   */
  readonly density?: number;
  readonly createCanvas?: (width: number, height: number) => EncodeCanvas | null;
  /** Hands back the pixels of what is not a JPEG, for a file that keeps them its own way (`writePdf`). */
  readonly pixels?: boolean;
}

/** A picture as a file holds one. */
export interface EncodedImage {
  readonly type: 'image/png' | 'image/jpeg';
  readonly bytes: Uint8Array;
  readonly width: number;
  readonly height: number;
  /** Red, green, blue and alpha, where they were asked for. */
  readonly pixels?: Uint8ClampedArray;
}

/** How much smaller a JPEG has to be to be worth what it loses. */
const JPEG_WORTH = 0.5;
const JPEG_QUALITY = 0.92;

/**
 * Every picture of a drawing, as the bytes a file holds it in.
 *
 * The pixels are copied before this first returns, so the tree may be
 * taken down while the encoding goes on. One with nothing see-through in
 * it is a JPEG where that is less than half the size, which it is for a
 * photo and is not for a screenshot; the rest are PNGs, exactly.
 */
export function encodeImages(
  scene: VectorScene,
  options: EncodeImagesOptions = {}
): Promise<Map<CanvasImageSource, EncodedImage>> {
  const density = options.density ?? 3;
  const createCanvas = options.createCanvas ?? offscreenCanvas;
  const work: Promise<readonly [CanvasImageSource, EncodedImage | null]>[] = [];
  for (const [source, shown] of shownSizes(scene.items)) {
    const size = sizeOf(source);
    if (size === null) {
      continue;
    }
    // Never larger than the picture is; smaller, evenly, where it is shown smaller than that.
    const share = Math.min(1, Math.max((shown.width * density) / size.width, (shown.height * density) / size.height));
    const width = Math.max(1, Math.round(size.width * share));
    const height = Math.max(1, Math.round(size.height * share));
    const canvas = createCanvas(width, height);
    const ctx = (canvas?.getContext('2d') ?? null) as CanvasRenderingContext2D | null;
    if (canvas === null || ctx === null) {
      continue;
    }
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(source, 0, 0, width, height);
    const { data } = ctx.getImageData(0, 0, width, height);
    work.push(
      encode(canvas, width, height, isOpaque(data)).then(image => {
        const kept = options.pixels === true && image?.type === 'image/png' ? { ...image, pixels: data } : image;
        return [source, kept] as const;
      })
    );
  }
  return Promise.all(work).then(
    done => new Map(done.filter((entry): entry is readonly [CanvasImageSource, EncodedImage] => entry[1] !== null))
  );
}

async function encode(
  canvas: EncodeCanvas,
  width: number,
  height: number,
  opaque: boolean
): Promise<EncodedImage | null> {
  const png = await canvas.convertToBlob({ type: 'image/png' });
  let best = png;
  let type: EncodedImage['type'] = 'image/png';
  if (opaque) {
    const jpeg = await canvas.convertToBlob({ type: 'image/jpeg', quality: JPEG_QUALITY });
    if (jpeg.type === 'image/jpeg' && jpeg.size < png.size * JPEG_WORTH) {
      best = jpeg;
      type = 'image/jpeg';
    }
  }
  return best.size === 0 ? null : { type, bytes: new Uint8Array(await best.arrayBuffer()), width, height };
}

/** The largest each picture is shown, in the drawing's units. */
function shownSizes(
  items: readonly VectorItem[],
  scale = 1,
  found = new Map<CanvasImageSource, { width: number; height: number }>()
): Map<CanvasImageSource, { width: number; height: number }> {
  for (const item of items) {
    if (item.kind === 'group') {
      const inside = scale * largest(item.matrix);
      shownSizes(item.items, inside, found);
      if (item.mask !== null) {
        shownSizes(item.mask.items, inside, found);
      }
    } else if (item.kind === 'image') {
      const k = scale * largest(item.matrix);
      const known = found.get(item.source);
      found.set(item.source, {
        width: Math.max(known?.width ?? 0, item.width * k),
        height: Math.max(known?.height ?? 0, item.height * k)
      });
    }
  }
  return found;
}

function largest(m: VectorMatrix): number {
  return Math.max(Math.hypot(m[0], m[1]), Math.hypot(m[2], m[3]));
}

/** A picture's own size: a `VideoFrame` names it otherwise than the rest do. */
function sizeOf(source: CanvasImageSource): { width: number; height: number } | null {
  const { displayWidth, displayHeight, width, height } = source as Partial<VideoFrame> & Partial<ImageBitmap>;
  const w = displayWidth ?? width ?? 0;
  const h = displayHeight ?? height ?? 0;
  return w > 0 && h > 0 ? { width: w, height: h } : null;
}

function isOpaque(data: Uint8ClampedArray): boolean {
  for (let i = 3; i < data.length; i += 4) {
    if (data[i] !== 255) {
      return false;
    }
  }
  return true;
}

function offscreenCanvas(width: number, height: number): EncodeCanvas | null {
  return typeof OffscreenCanvas === 'undefined' ? null : new OffscreenCanvas(width, height);
}

/** Bytes as a `data:` URL. */
export function dataUrl(type: string, bytes: Uint8Array): string {
  let binary = '';
  // In parts: a call takes only so many arguments.
  for (let i = 0; i < bytes.length; i += 0x8000) {
    binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  }
  return `data:${type};base64,${btoa(binary)}`;
}

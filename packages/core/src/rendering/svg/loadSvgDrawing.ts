/** Reading an SVG file and painting it: the module `loadSvgDrawing` loads. */
export type SvgDrawing = typeof import('./SvgDrawing');

let drawing: SvgDrawing | null = null;
let loading: Promise<SvgDrawing> | null = null;

/** The reader and the painter when they are here already, so a node built in this frame can draw a read file at once. */
export function loadedSvgDrawing(): SvgDrawing | null {
  return drawing;
}

/**
 * Loads what reads an SVG file and paints it, the first time an `Image`
 * is given one.
 *
 * **Why.** A render worker loads and evaluates all of its code before
 * its first frame (`check-bundle-size.ts`), and this is about 12 kB
 * gzipped that an app with no SVG file never runs. An `Image` waits for
 * its file anyway, and the two are fetched side by side.
 *
 * A failure is not kept, so the next `Image` asks again.
 */
export function loadSvgDrawing(): Promise<SvgDrawing> {
  return (loading ??= import('./SvgDrawing').then(
    loaded => (drawing = loaded),
    (error: unknown) => {
      loading = null;
      throw error;
    }
  ));
}

/**
 * Resolves when no load of the reader and painter is on its way, failed
 * ones included. For a test's `settle`, which counts turns with nothing
 * to do as finished, and loading a module can take more of them.
 */
export async function svgDrawingSettled(): Promise<void> {
  await loading?.catch(() => {});
}

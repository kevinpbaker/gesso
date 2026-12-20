import type { CanvasHost } from './CanvasSurface';

/*
 * What the renderer needs of scroll layers from its first frame. The
 * layers themselves (\`ScrollLayers.ts\`) load after it
 * (\`Canvas2DAfterFirstFrame.ts\`).
 */

/** Makes a layer canvas, or null where none can be had. Injectable for specs. */
export type LayerCanvasFactory = (width: number, height: number) => CanvasHost | null;

/**
 * An `OffscreenCanvas` where there is one. Where there is not, no
 * layer is made and every frame is drawn directly, which is the
 * behaviour a host without one had anyway.
 */
export function offscreenLayerCanvas(width: number, height: number): CanvasHost | null {
  if (typeof OffscreenCanvas !== 'function') {
    return null;
  }
  return new OffscreenCanvas(width, height) as unknown as CanvasHost;
}

/**
 * How tall each band painted ahead above and below a layer's viewport
 * is, as a share of the viewport's height. See "What it paints ahead"
 * in `ScrollLayers.ts`.
 *
 * **Why.** A strip a scroll uncovers was painted inside the frame that
 * uncovered it: on a long Calcwright sheet 56 to 64 ms a pass, spread
 * over the frames, most of it text drawn and pictures copied the first
 * time each came into view. No cache removes a first time; painting
 * the rows before they are shown moves it out of the frame, into the
 * gap after it.
 *
 * **How much.** Each band costs a quarter of the viewport's pixels
 * twice over (the front canvas and the back one a shift copies into),
 * and a shift copies the bands too. A quarter of a screen is many
 * frames of an ordinary scroll, and the gap after each frame paints
 * more rows than that frame used.
 */
export const SCROLL_LAYER_OVERSCAN = 0.25;

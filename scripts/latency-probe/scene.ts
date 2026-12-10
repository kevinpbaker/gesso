/** Which interaction the probe measures; the page's `?scene=` and the worker's name. */
export type Scene = 'scroll' | 'drag' | 'surface';

export const SCENES: readonly Scene[] = ['scroll', 'drag', 'surface'];

/** The probe's canvas, in CSS pixels. */
export const WIDTH = 640;
export const HEIGHT = 480;

/** Where the page reads its column of pixels: the middle of the canvas, 64 CSS pixels tall. */
export const PROBE_X = 320;
export const PROBE_TOP = 200;
export const PROBE_ROWS = 64;

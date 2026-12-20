/*
 * The scales a surface's kept pixels are drawn at while a zoom moves and
 * once it rests: what the renderer needs of them from its first frame.
 * The kept pixels themselves (\`RasterCache.ts\`) load after it
 * (\`Canvas2DAfterFirstFrame.ts\`).
 */

/**
 * The scale a surface's layers and tiles are kept at once a zoom settles
 * at \`scale\`: the nearest of \`STEPS_PER_OCTAVE\` steps an octave, counted
 * from \`unit\`, the scale of a zoom of 1, which is always a step itself.
 *
 * A board's zoom settles wherever a pinch or a wheel leaves it, and
 * kept at that exact scale, every frame on screen and every tile was drawn
 * again at each settle: a zoom in small steps drew the board again on
 * each, which saturated the worker. In steps, a settle in the step the
 * pixels were kept at draws nothing. The page shows them at most an
 * eighth of an octave larger or smaller than they were drawn, sampled
 * from their own pixels, not a softer mipmap (\`SurfaceHost\`), which
 * leaves text sharp.
 */
export function settledStep(scale: number, unit: number): number {
  // While it moves; once it rests, a surface's pixels are drawn at the scale itself (\`REST_MS\`).
  if (!(scale > 0) || !(unit > 0)) {
    return scale;
  }
  const steps = Math.round(Math.log2(scale / unit) * STEPS_PER_OCTAVE);
  return unit * Math.pow(2, steps / STEPS_PER_OCTAVE);
}

/** The steps an octave of zoom a surface's kept pixels are drawn at; see \`settledStep\`. */
export const STEPS_PER_OCTAVE = 4;

/**
 * How long a surface's zoom holds still, the page no longer moving it,
 * before its layers and tiles are drawn again at the scale it rests at
 * (see \`settledStep\`): past the pauses of a zoom made in steps, so it
 * is done once, when the zoom is done.
 */
export const REST_MS = 500;

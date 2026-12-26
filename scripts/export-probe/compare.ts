/** How far apart two pictures of one drawing are. */
export interface Apart {
  /** The furthest any square of the picture is from the same square of the other, in levels of one channel. */
  readonly worst: number;
  /** The share of squares further apart than `NOTICED`, 0 to 1. */
  readonly share: number;
}

/** Pixels to a square's side: two logical pixels at 2x, so an edge drawn by another rasteriser is averaged out. */
export const SQUARE = 4;
/** Levels past which two squares look different. */
export const NOTICED = 12;

/**
 * Compares two pictures of one size by the mean colour of small squares.
 *
 * Pixel by pixel, every curve and glyph differs: a browser draws an SVG
 * with another rasteriser than its canvas. A shape that is missing,
 * moved by a pixel, or in another colour moves the mean of a square as
 * well, and that is what is looked for. `marks` is given each square
 * that is too far apart, by its corner.
 */
export function compare(
  a: Uint8ClampedArray,
  b: Uint8ClampedArray,
  width: number,
  height: number,
  marks?: (x: number, y: number) => void
): Apart {
  let worst = 0;
  let noticed = 0;
  let squares = 0;
  for (let top = 0; top + SQUARE <= height; top += SQUARE) {
    for (let left = 0; left + SQUARE <= width; left += SQUARE) {
      let furthest = 0;
      for (let channel = 0; channel < 3; channel++) {
        let sum = 0;
        for (let y = top; y < top + SQUARE; y++) {
          for (let x = left; x < left + SQUARE; x++) {
            const at = (y * width + x) * 4 + channel;
            sum += a[at]! - b[at]!;
          }
        }
        furthest = Math.max(furthest, Math.abs(sum) / (SQUARE * SQUARE));
      }
      squares++;
      worst = Math.max(worst, furthest);
      if (furthest > NOTICED) {
        noticed++;
        marks?.(left, top);
      }
    }
  }
  return { worst: Math.round(worst), share: noticed / squares };
}

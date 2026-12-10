/**
 * Content that says where it is: horizontal stripes, each a solid colour
 * no other stripe has, so one column of pixels read off a frame tells how
 * far the content had moved in it, to the pixel, whoever drew it.
 *
 * Neighbouring stripes are far apart in colour, so a pixel blended across
 * a boundary (a fractional offset, a texture sampled between texels)
 * decodes to no stripe rather than to the next one.
 */
export const STRIPE = 32;
export const STRIPES = 600;

export function stripeColor(index: number): [number, number, number] {
  return [(index * 67 + 13) & 255, (index * 29 + 101) & 255, 160 + (index % 7) * 8];
}

export function stripeCss(index: number): string {
  const [r, g, b] = stripeColor(index);
  return `rgb(${r}, ${g}, ${b})`;
}

const byColor = new Map<number, number>();
for (let index = 0; index < STRIPES; index++) {
  const [r, g, b] = stripeColor(index);
  byColor.set((r << 16) | (g << 8) | b, index);
}

/** The stripe a pixel shows, or null for a blended (or foreign) pixel. */
export function stripeAt(r: number, g: number, b: number): number | null {
  return byColor.get((r << 16) | (g << 8) | b) ?? null;
}

/**
 * How far content of stripes has moved up, in CSS pixels, from a column
 * of RGBA pixels read at device rows `top`, `top + 1`, …: the world y of
 * a stripe boundary less the screen y it is drawn at. Null when the
 * column crosses no boundary it can read.
 */
export function offsetFromColumn(data: Uint8ClampedArray, top: number, dpr: number): number | null {
  const rows = data.length / 4;
  let previous: { index: number; row: number } | null = null;
  for (let row = 0; row < rows; row++) {
    const index = stripeAt(data[row * 4]!, data[row * 4 + 1]!, data[row * 4 + 2]!);
    if (index === null) {
      continue;
    }
    if (previous !== null && index !== previous.index) {
      if (Math.abs(index - previous.index) !== 1 || row - previous.row > 3) {
        previous = { index, row };
        continue;
      }
      // The boundary lies between the last row of one stripe and the first of the next; a blended row
      // between them is the boundary itself.
      const boundary = row - previous.row === 1 ? row : (previous.row + row + 1) / 2;
      const worldY = Math.max(index, previous.index) * STRIPE;
      return worldY - (top + boundary) / dpr;
    }
    previous = { index, row };
  }
  return null;
}

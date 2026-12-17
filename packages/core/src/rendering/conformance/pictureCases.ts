/**
 * Pictures at fractional places, for the picture conformance check:
 * Chrome draws each one, an opaque red square, and the screenshot says
 * which device pixels it covers whole and how many it blends
 * (`scripts/gen-picture-fixtures.ts`, into `pictureExpected.json`).
 * Gesso must draw a picture on the same device pixels, as Chrome snaps
 * a replaced element's box: an `img`, an inline `svg`.
 */
export interface PictureCase {
  readonly name: string;
  /** An `img` of an SVG, an inline `svg`, or an `img` of a PNG (a bitmap). */
  readonly kind: 'img-svg' | 'inline-svg' | 'img-png';
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
}

export const pictureCases: readonly PictureCase[] = [
  // DigitalMenus' calendar icon at Desktop: an img of an SVG, 20 square, its row at y 575.5.
  { name: 'svg-half', kind: 'img-svg', x: 20, y: 40.5, width: 20, height: 20 },
  { name: 'svg-fifth', kind: 'img-svg', x: 60.2, y: 40.2, width: 20, height: 20 },
  { name: 'svg-seven-tenths', kind: 'img-svg', x: 100.7, y: 40.7, width: 16, height: 16 },
  { name: 'svg-size-fraction', kind: 'img-svg', x: 140.25, y: 40.75, width: 20.4, height: 20.4 },
  { name: 'inline-half', kind: 'inline-svg', x: 20, y: 80.5, width: 20, height: 20 },
  { name: 'inline-fifth', kind: 'inline-svg', x: 60.2, y: 80.2, width: 20, height: 20 },
  { name: 'png-half', kind: 'img-png', x: 20, y: 120.5, width: 20, height: 20 },
  { name: 'png-seven-tenths', kind: 'img-png', x: 60.7, y: 120.7, width: 16, height: 16 }
];

/** Where a picture lands on one axis, in device pixels: the whole pixels it covers, `[start, end)`, and the blended ones. */
export interface PictureSpan {
  readonly start: number;
  readonly end: number;
  readonly blended: number;
}

export interface PictureFixtures {
  readonly chrome: string;
  /** By device pixel ratio, then case: across and down. */
  readonly ratios: Readonly<
    Record<string, Readonly<Record<string, { readonly x: PictureSpan; readonly y: PictureSpan }>>>
  >;
}

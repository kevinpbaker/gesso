import { describe, expect, it } from 'vitest';

import { pictureCases, type PictureFixtures } from './conformance/pictureCases';
import expected from './conformance/pictureExpected.json';
import { snapBox } from './PixelSnap';

/**
 * Where Chrome draws a picture placed at a fraction of a pixel
 * (`pictureExpected.json`, from `scripts/gen-picture-fixtures.ts`): an
 * `img` of an SVG, an inline `svg`, an `img` of a PNG, at device pixel
 * ratios 1 and 2. Each lands on whole device pixels, blending none, on
 * the pixels `snapBox` gives its box: the edges Gesso draws a picture
 * on, as it draws a background.
 */
const fixtures = expected as PictureFixtures;

describe('a picture at a fraction of a pixel, against Chrome', () => {
  for (const [ratio, cases] of Object.entries(fixtures.ratios)) {
    for (const pictureCase of pictureCases) {
      it(`${pictureCase.name} at ${ratio}x: whole device pixels, where snapBox puts its box`, () => {
        const scale = Number(ratio);
        const snapped = snapBox(pictureCase, scale, 0, 0, { x: 0, y: 0, width: 0, height: 0 });
        const chrome = cases[pictureCase.name]!;
        expect(chrome.x.blended + chrome.y.blended).toBe(0);
        expect({ start: chrome.x.start, end: chrome.x.end }).toEqual({
          start: Math.round(snapped.x * scale),
          end: Math.round((snapped.x + snapped.width) * scale)
        });
        expect({ start: chrome.y.start, end: chrome.y.end }).toEqual({
          start: Math.round(snapped.y * scale),
          end: Math.round((snapped.y + snapped.height) * scale)
        });
      });
    }
  }
});

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { BehaviorSubject } from 'rxjs';

import { createComponent } from 'gesso-framework';
import {
  Column,
  darkTheme,
  lightTheme,
  IconRasterizer,
  type IconCanvas,
  type IconContext,
  type UiImage,
  type UiTheme
} from 'gesso-core';
import { renderTest } from 'gesso-testing';
import 'gesso-testing/matchers';

import { OrderProgress } from './IconExample';

/**
 * A rasteriser that records the colours it was asked for instead of
 * drawing them. There is no canvas here, and the point of the test is
 * which colour was baked in, not what the glyph looked like.
 */
function recordingRasterizer(): { rasterizer: IconRasterizer; fills: string[]; strokes: string[] } {
  const fills: string[] = [];
  const strokes: string[] = [];
  const createCanvas = (): IconCanvas => {
    const context: IconContext = {
      scale: () => {},
      fillStyle: '',
      strokeStyle: '',
      lineWidth: 0,
      lineCap: 'butt',
      lineJoin: 'miter',
      fill: () => fills.push(context.fillStyle),
      stroke: () => strokes.push(context.strokeStyle)
    };
    return {
      getContext2D: () => context,
      toBitmap: () => Promise.resolve({ width: 24, height: 24, close: () => {} } as unknown as UiImage)
    };
  };
  return { rasterizer: new IconRasterizer({ createCanvas }), fills, strokes };
}

/**
 * The Icon page claims: an icon with a `label` is an `image` and one
 * without is not announced; the raster reaches the node at `size`; and
 * the colour is baked into the pixels, so a theme change is a second
 * raster for every icon on screen.
 */
describe('the docs icon example', () => {
  beforeEach(() => {
    // `new Path2D(d)` is a platform type the recording canvas never
    // looks at; the modifier still constructs one.
    (globalThis as { Path2D?: unknown }).Path2D = class {
      constructor(readonly d: string) {}
    };
  });
  afterEach(() => {
    delete (globalThis as { Path2D?: unknown }).Path2D;
    vi.restoreAllMocks();
  });

  it('announces the warnings, which carry a label, and not the icons beside a word', () => {
    const { rasterizer } = recordingRasterizer();
    const ui = renderTest(createComponent(OrderProgress, {}), { width: 340, height: 220, media: { rasterizer } });

    expect(ui.getAllByRole('image')).toHaveLength(2);
    expect(ui.getAllByRole('image', { name: 'Low stock' })[0]).toHaveSemantics({ role: 'image', name: 'Low stock' });
  });

  it('draws the raster onto the node once it is ready, at its size', async () => {
    const { rasterizer } = recordingRasterizer();
    const ui = renderTest(createComponent(OrderProgress, {}), { width: 340, height: 220, media: { rasterizer } });
    const warning = ui.getAllByRole('image', { name: 'Low stock' })[0];

    expect(warning.properties.get('image')).toBeUndefined();
    await ui.settle();

    expect(warning.properties.get('image')).toBeDefined();
    expect(warning.properties.get('width')).toBe(16);
  });

  it('rasterises once per icon, and again in the other palette when the theme changes', async () => {
    const { rasterizer, fills, strokes } = recordingRasterizer();
    const theme = new BehaviorSubject<UiTheme>(lightTheme);
    const ui = renderTest(Column({ theme }, createComponent(OrderProgress, {})), {
      width: 340,
      height: 220,
      media: { rasterizer }
    });
    await ui.settle();

    // Four stroked steps; the clock and two warnings filled, and the two
    // warnings are one raster, because they are the same icon.
    expect(strokes).toHaveLength(4);
    expect(fills).toHaveLength(2);

    theme.next(darkTheme);
    ui.frame();
    await ui.settle();

    // Every icon on screen is drawn again, because a raster's colour
    // is its pixels. This is the one thing in the library that cannot
    // resolve a palette name at paint.
    expect(strokes).toHaveLength(8);
    expect(fills).toHaveLength(4);
    expect(strokes[4]).not.toBe(strokes[0]);
  });
});

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import {
  darkTheme,
  IconRasterizer,
  lightTheme,
  percent,
  type IconCanvas,
  type IconContext,
  type UiChild,
  type UiImage,
  type UiTheme
} from 'gesso-core';
import { createComponent, internalState } from 'gesso-framework';
import { jsx } from 'gesso-framework/jsx-runtime';
import { renderTest } from 'gesso-testing';
import 'gesso-testing/matchers';

import { OrderTracking } from './MediaIconsExample';

/**
 * What the icons page claims, measured.
 *
 * The rasteriser is injected through the `media` runtime option, and
 * the canvas under it records what it was asked to draw instead of
 * drawing it, so the counts below are rasters rather than pixels.
 */

/** A canvas that records the colour of every fill and stroke. */
function recordingRasterizer(): { rasterizer: IconRasterizer; fills: string[]; strokes: string[] } {
  const fills: string[] = [];
  const strokes: string[] = [];
  const createCanvas = (): IconCanvas => {
    const ctx: IconContext = {
      scale: () => {},
      fillStyle: '',
      strokeStyle: '',
      lineWidth: 0,
      lineCap: 'butt',
      lineJoin: 'miter',
      fill: () => fills.push(ctx.fillStyle),
      stroke: () => strokes.push(ctx.strokeStyle)
    };
    return {
      getContext2D: () => ctx,
      toBitmap: () => Promise.resolve({ width: 8, height: 8, close: vi.fn() } as unknown as UiImage)
    };
  };
  return { rasterizer: new IconRasterizer({ createCanvas }), fills, strokes };
}

/**
 * The card under a theme the spec can change, as an app's appearance
 * setting would change it.
 */
const theme = internalState<UiTheme>(lightTheme);
function UnderTheme(): UiChild {
  return jsx('box', { theme, width: percent(100), height: percent(100), children: jsx(OrderTracking, {}) });
}

async function mountExample() {
  theme.value = lightTheme;
  const { rasterizer, fills, strokes } = recordingRasterizer();
  const ui = renderTest(createComponent(UnderTheme, {}), { width: 360, height: 300, media: { rasterizer } });
  await ui.settle();
  return { ui, rasterizer, fills, strokes };
}

describe('the docs icons example', () => {
  beforeEach(() => {
    // `new Path2D(d)` is a platform type the recording canvas never
    // looks at, but the rasteriser still constructs one.
    (globalThis as { Path2D?: unknown }).Path2D = class {
      constructor(readonly d: string) {}
    };
  });
  afterEach(() => {
    delete (globalThis as { Path2D?: unknown }).Path2D;
  });

  it('rasterises once per distinct icon, not once per node', async () => {
    const { rasterizer, strokes } = await mountExample();

    // Four icons; the two accent checks agree on path, size and colour.
    expect(strokes).toHaveLength(3);
    expect(rasterizer.size).toBe(3);
  });

  it('draws the same path in another colour as a raster of its own', async () => {
    const { strokes } = await mountExample();

    // The accent checks and truck share a colour; the muted check on Delivered has its own.
    expect(new Set(strokes).size).toBe(2);
  });

  it('draws every icon again when the theme above it changes', async () => {
    const { ui, strokes } = await mountExample();
    const before = [...strokes];

    theme.value = darkTheme;
    ui.frame();
    await ui.settle();

    expect(strokes).toHaveLength(6);
    expect(strokes.slice(3)).not.toEqual(before);
  });

  it('keeps decorative icons out of the semantics tree', async () => {
    const { ui } = await mountExample();

    expect(ui.queryByRole('image')).toBeNull();
    expect(ui.getByText('On its way')).toBeDefined();
  });
});

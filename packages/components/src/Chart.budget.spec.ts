import { afterEach, describe, expect, it } from 'vitest';

import { type PaintSurface, type UiPaint } from 'gesso-core';
import { createComponent, createI18n, provideI18n } from 'gesso-framework';
import { renderTest, type Rendered } from 'gesso-testing';
import { Column } from 'gesso-core';

import { Chart, type ChartRow } from './Chart';

/**
 * Budgets for a chart of a hundred thousand points.
 *
 * Three claims, two of them hard:
 *
 * - **The picture is thinned to the pixels.** A line keeps at most four
 *   points for each pixel column of its plot (first, lowest, highest,
 *   last), so the strokes a 100,000-point line records are bounded by
 *   the plot's width, not by the data. Counted.
 * - **The pointer does not draw the data again.** A hover changes the
 *   active point, whose marks are small elements over the plot; the
 *   series picture is the same object before and after. Checked by identity.
 *   Its cost is printed and held to a ratio of building the chart, as
 *   `DataGrid.budget.spec.ts` holds a jump to a build. When this was
 *   written, a build of two 100,000-point series was about 29 ms and a
 *   hover frame about 1 ms, a thirtieth; the first hover, which builds
 *   the tooltip's nodes, was about 7 ms. The budget is a tenth of a
 *   build for the average hover after the first, which a loaded
 *   machine passes and a hover that re-reads or re-thins the data,
 *   about as costly as a build, does not.
 * - **An idle chart does nothing.** Once it has settled, no frame is
 *   pending, and every frame it ran reports `ticks` as 0: nothing
 *   animates. Counted.
 */

let ui: Rendered | null = null;
afterEach(() => {
  ui?.unmount();
  ui = null;
});

const POINTS = 100_000;
const WIDTH = 900;
const HEIGHT = 400;

/** Two noisy series with a spike each, so thinning has extremes to keep. */
const ROWS: readonly ChartRow[] = Array.from({ length: POINTS }, (_, at) => ({
  t: at,
  load: Math.sin(at / 500) * 40 + ((at * 7919) % 13) + (at === 61_803 ? 400 : 0),
  latency: Math.cos(at / 900) * 25 + ((at * 104_729) % 7) - (at === 31_415 ? 300 : 0)
}));

function timed<T>(label: string, run: () => T): { value: T; ms: number } {
  const start = performance.now();
  const value = run();
  const ms = performance.now() - start;
  // eslint-disable-next-line no-console
  console.info(`[chart budget] ${label}: ${ms.toFixed(2)} ms`);
  return { value, ms };
}

function mount(): Rendered {
  const i18n = createI18n({ source: {}, locale: 'en', onMissing: () => {} });
  const rendered = renderTest(
    Column(
      { width: WIDTH, height: HEIGHT, provide: [provideI18n(i18n)] },
      createComponent(Chart, {
        label: 'Load and latency',
        rows: ROWS,
        x: { key: 't', label: 'Sample' },
        series: [
          { key: 'load', name: 'Load' },
          { key: 'latency', name: 'Latency' }
        ],
        width: WIDTH,
        height: HEIGHT
      })
    ),
    { width: WIDTH, height: HEIGHT }
  );
  ui = rendered;
  rendered.frame();
  return rendered;
}

function painters(rendered: Rendered): UiPaint[] {
  return rendered
    .allNodes()
    .map(node => node.properties.get('paint') as UiPaint | undefined)
    .filter((paint): paint is UiPaint => paint !== undefined);
}

/** The calls a painter makes, counted by name, on a surface that only counts. */
function count(paint: UiPaint): Map<string, number> {
  const calls = new Map<string, number>();
  const surface = new Proxy({} as PaintSurface, {
    get: (_target, name) =>
      name === 'measureText'
        ? (text: string) => text.length * 6
        : () => {
            calls.set(String(name), (calls.get(String(name)) ?? 0) + 1);
          }
  });
  paint.draw(surface, {
    width: WIDTH,
    height: HEIGHT,
    paddingTop: 0,
    paddingRight: 0,
    paddingBottom: 0,
    paddingLeft: 0,
    scale: 1
  });
  return calls;
}

describe('Chart budgets', () => {
  it('draws a 100,000-point line through at most four points a pixel column', () => {
    const rendered = timed('build, 100k points x 2 series', () => mount()).value;
    const [series] = painters(rendered);
    const calls = timed('record the series picture', () => count(series)).value;
    const segments = (calls.get('moveTo') ?? 0) + (calls.get('lineTo') ?? 0);
    // Two series, each bounded by four points for every pixel of a plot
    // narrower than the chart, plus the gridlines and the baseline.
    expect(segments).toBeLessThan(2 * 4 * WIDTH + 64);
    expect(segments).toBeGreaterThan(1000);
  });

  it('moves the active point without drawing the data again, for a small part of a build', () => {
    const build = timed('build for the hover ratio', () => mount());
    const rendered = build.value;
    const [before] = painters(rendered);
    const plot = rendered.getVisibleBox(rendered.getByRole('slider'));
    const at = (share: number): void => {
      rendered.fireEvent.pointerMove(plot.x + plot.width * share, plot.y + plot.height / 2);
      rendered.frame();
    };
    // The first hover builds the tooltip's nodes; the ones after it
    // move them. The budget is for the ones after it.
    timed('first hover frame', () => at(0.2));
    const shares = [0.25, 0.3, 0.35, 0.4, 0.5, 0.6, 0.7, 0.75, 0.8, 0.9];
    const hovers = timed(`${shares.length} hover frames`, () => shares.forEach(at));
    const after = painters(rendered);
    expect(after).toHaveLength(1);
    expect(after[0]).toBe(before);
    expect(rendered.getSemantics(rendered.getByRole('slider')).valueNow).toBeGreaterThan(0);
    expect(hovers.ms / shares.length).toBeLessThan(build.ms * 0.1);
  });

  it('is idle once it has settled: no frame pending, and no tick work in any frame', async () => {
    const rendered = mount();
    await rendered.settle();
    const ran = rendered.frames.length;
    rendered.frame();
    rendered.frame();
    expect(rendered.frames.length).toBe(ran);
    expect(rendered.frames.every(frame => frame.phases.ticks === 0)).toBe(true);
  });
});

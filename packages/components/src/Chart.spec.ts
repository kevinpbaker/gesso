import { describe, expect, it } from 'vitest';
import { BehaviorSubject } from 'rxjs';

import { Column, darkTheme, type PaintSurface, type UiNode, type UiPaint } from 'gesso-core';
import { createComponent, createI18n, provideI18n, type ComponentProps } from 'gesso-framework';
import { renderTest, type Rendered } from 'gesso-testing';
import 'gesso-testing/matchers';

import { Chart, type ChartPoint, type ChartRow } from './Chart';
import { chartTokens } from './tokens';

const MONTHS: readonly ChartRow[] = [
  { month: '2026-01-01', revenue: 120, cost: 80 },
  { month: '2026-02-01', revenue: 90, cost: 85 },
  { month: '2026-03-01', revenue: 150, cost: 70 }
];

const BASE: ComponentProps<typeof Chart> = {
  label: 'Revenue by month',
  rows: MONTHS,
  x: { key: 'month', label: 'Month' },
  y: { format: { style: 'currency', currency: 'CAD' } },
  series: [
    { key: 'revenue', name: 'Revenue' },
    { key: 'cost', name: 'Cost' }
  ],
  width: 600,
  height: 320
};

function mount(props: Partial<ComponentProps<typeof Chart>> = {}, theme?: typeof darkTheme, locale = 'en'): Rendered {
  const i18n = createI18n({ source: {}, locale, onMissing: () => {} });
  const ui = renderTest(
    Column(
      { width: 640, height: 360, padding: 8, provide: [provideI18n(i18n)], ...(theme === undefined ? {} : { theme }) },
      createComponent(Chart, { ...BASE, ...props })
    ),
    { width: 640, height: 360 }
  );
  ui.frame();
  return ui;
}

/** The plot, the slider that holds the points. */
const plot = (ui: Rendered): UiNode => ui.getByRole('slider');

/** Where on the canvas a position of the active layout is: the middle of the plot's height, at a share of its width. */
function pointer(ui: Rendered, share: number): { x: number; y: number } {
  const box = ui.getVisibleBox(plot(ui));
  return { x: box.x + box.width * share, y: box.y + box.height / 2 };
}

/** Every call a painter makes, by name, on a surface that records instead of drawing. */
function record(paint: UiPaint, width = 600, height = 280): { name: string; args: unknown[] }[] {
  const calls: { name: string; args: unknown[] }[] = [];
  const surface = new Proxy({} as PaintSurface, {
    get: (_target, name) =>
      name === 'measureText'
        ? (text: string) => text.length * 6
        : (...args: unknown[]) => {
            calls.push({ name: String(name), args });
          }
  });
  paint.draw(surface, { width, height, paddingTop: 0, paddingRight: 0, paddingBottom: 0, paddingLeft: 0, scale: 1 });
  return calls;
}

/** The painted nodes: one, the series picture. The active point's marks are elements. */
function painters(ui: Rendered): UiPaint[] {
  return ui
    .allNodes()
    .map(node => node.properties.get('paint') as UiPaint | undefined)
    .filter((paint): paint is UiPaint => paint !== undefined);
}

describe('Chart', () => {
  describe('semantics', () => {
    it('is a group named by its label, described by what it shows', () => {
      const ui = mount();
      expect(ui.getSemantics(ui.getByRole('group', { name: 'Revenue by month' }))).toMatchObject({
        role: 'group',
        label: 'Revenue by month',
        description:
          'Line chart, 2 series, 3 points. Month from Jan 1, 2026 to Mar 1, 2026. ' +
          'Revenue: lowest CA$90.00 at Feb 1, 2026, highest CA$150.00 at Mar 1, 2026. ' +
          'Cost: lowest CA$70.00 at Mar 1, 2026, highest CA$85.00 at Feb 1, 2026.'
      });
    });

    it('holds its points in a slider that says how to move through them', () => {
      const ui = mount();
      expect(ui.getSemantics(plot(ui))).toMatchObject({
        role: 'slider',
        label: 'Revenue by month: data points',
        valueMin: 0,
        valueMax: 3,
        valueNow: 0,
        valueText: 'Use the arrow keys to move between points'
      });
    });

    it('draws its title as a heading, and nothing it paints is a record', () => {
      const ui = mount();
      expect(ui.getByRole('heading', { name: 'Revenue by month' })).toBeTruthy();
      const roles = [...ui.semanticsTree().values()].map(record => record.role);
      expect(roles.filter(role => role === 'slider')).toHaveLength(1);
    });
  });

  describe('the keyboard', () => {
    it('walks the points along x and between series, reading each one out', () => {
      const ui = mount();
      ui.fireEvent.focus(plot(ui));
      ui.fireEvent.keyDown('ArrowRight');
      ui.frame();
      expect(ui.getSemantics(plot(ui)).valueText).toBe('Jan 1, 2026, Revenue: CA$120.00, 1 of 3');

      ui.fireEvent.keyDown('ArrowRight');
      ui.frame();
      expect(ui.getSemantics(plot(ui))).toMatchObject({
        valueNow: 2,
        valueText: 'Feb 1, 2026, Revenue: CA$90.00, 2 of 3'
      });

      ui.fireEvent.keyDown('ArrowDown');
      ui.frame();
      expect(ui.getSemantics(plot(ui)).valueText).toBe('Feb 1, 2026, Cost: CA$85.00, 2 of 3');

      ui.fireEvent.keyDown('End');
      ui.frame();
      expect(ui.getSemantics(plot(ui)).valueText).toBe('Mar 1, 2026, Cost: CA$70.00, 3 of 3');

      ui.fireEvent.keyDown('Home');
      ui.frame();
      expect(ui.getSemantics(plot(ui)).valueNow).toBe(1);

      ui.fireEvent.keyDown('Escape');
      ui.frame();
      expect(ui.getSemantics(plot(ui)).valueText).toBe('Use the arrow keys to move between points');
    });

    it('stops at the ends rather than wrapping', () => {
      const ui = mount();
      ui.fireEvent.focus(plot(ui));
      ui.fireEvent.keyDown('ArrowRight');
      ui.fireEvent.keyDown('ArrowLeft');
      ui.fireEvent.keyDown('ArrowLeft');
      ui.frame();
      expect(ui.getSemantics(plot(ui)).valueNow).toBe(1);
    });

    it('steps over a missing value', () => {
      const ui = mount({
        rows: [
          { month: '2026-01-01', revenue: 1 },
          { month: '2026-02-01', revenue: null },
          { month: '2026-03-01', revenue: 3 }
        ],
        series: [{ key: 'revenue', name: 'Revenue' }]
      });
      ui.fireEvent.focus(plot(ui));
      ui.fireEvent.keyDown('ArrowRight');
      ui.fireEvent.keyDown('ArrowRight');
      ui.frame();
      expect(ui.getSemantics(plot(ui)).valueNow).toBe(3);
    });
  });

  describe('the pointer', () => {
    it('snaps to the nearest x and tells the app which row it is on', () => {
      const heard: (ChartPoint | null)[] = [];
      const active = new BehaviorSubject<ChartPoint | null>(null);
      const ui = mount({
        activePoint: active as unknown as ChartPoint | null,
        onActivePointChange: point => {
          heard.push(point);
          active.next(point);
        }
      });
      const near = pointer(ui, 0.55);
      ui.fireEvent.pointerMove(near.x, near.y);
      ui.frame();
      expect(heard.at(-1)?.row).toBe(1);
      expect(ui.getSemantics(plot(ui)).valueNow).toBe(2);
    });

    it('shows one tooltip with every series at that x, value first', () => {
      const ui = mount();
      const near = pointer(ui, 0.8);
      ui.fireEvent.pointerMove(near.x, near.y);
      ui.frame();
      const texts = ui
        .allNodes()
        .map(node => node.properties.get('text'))
        .filter((text): text is string => typeof text === 'string');
      expect(texts).toEqual(expect.arrayContaining(['Mar 1, 2026', 'CA$150.00', 'Revenue', 'CA$70.00', 'Cost']));
      expect(texts.indexOf('CA$150.00')).toBeLessThan(texts.indexOf('Revenue'));
    });

    it('clears the point when the pointer leaves the plot', () => {
      const ui = mount();
      const near = pointer(ui, 0.5);
      ui.fireEvent.pointerMove(near.x, near.y);
      ui.frame();
      ui.fireEvent.pointerMove(2, 2);
      ui.frame();
      expect(ui.getSemantics(plot(ui)).valueNow).toBe(0);
    });

    it('moves the active point without making the series picture again', () => {
      const ui = mount();
      const [before] = painters(ui);
      const near = pointer(ui, 0.5);
      ui.fireEvent.pointerMove(near.x, near.y);
      ui.frame();
      const after = painters(ui);
      expect(after).toEqual([before]);
      expect(after[0]).toBe(before);
      // The marks are elements: a dot in each series' colour, over Feb.
      const fills = ui.allNodes().map(node => node.properties.get('backgroundColor'));
      expect(fills).toEqual(expect.arrayContaining(chartTokens.defaults.series.slice(0, 2)));
    });
  });

  describe('the table', () => {
    it('swaps the plot for a read-only grid of the same rows, written as the tooltip writes them', () => {
      const ui = mount();
      ui.fireEvent.click(ui.getByRole('button', { name: 'Show as table' }));
      ui.frame();
      const grid = ui.getByRole('grid', { name: 'Revenue by month' });
      expect(ui.getSemantics(grid)).toMatchObject({ rowCount: 4, columnCount: 3 });
      expect(ui.getByRole('columnheader', { name: 'Month' })).toBeTruthy();
      expect(ui.getByText('CA$150.00')).toBeTruthy();
      expect(ui.queryByRole('slider')).toBeNull();
      expect(ui.getByRole('button', { name: 'Show as chart' })).toBeTruthy();
    });
  });

  describe('paint', () => {
    it('draws its series in the light colours under a light theme and the dark ones under a dark theme', () => {
      const light = record(painters(mount())[0]);
      const dark = record(painters(mount({}, darkTheme))[0]);
      const strokes = (calls: ReturnType<typeof record>) =>
        calls.filter(call => call.name === 'strokeColor').map(call => call.args[0]);
      expect(strokes(light)).toEqual(expect.arrayContaining(chartTokens.defaults.series.slice(0, 2)));
      expect(strokes(dark)).toEqual(expect.arrayContaining(chartTokens.defaults.seriesDark.slice(0, 2)));
      expect(strokes(dark)).not.toContain(chartTokens.defaults.series[0]);
    });

    it('writes every label in a text colour, never a series colour', () => {
      const calls = record(painters(mount())[0]);
      let fill: unknown = null;
      for (const call of calls) {
        if (call.name === 'fillColor') {
          fill = call.args[0];
        } else if (call.name === 'text') {
          expect(chartTokens.defaults.series).not.toContain(fill);
        }
      }
    });

    it('rounds the data end of a bar and leaves its base square', () => {
      const calls = record(painters(mount({ kind: 'bar', series: [{ key: 'revenue', name: 'Revenue' }] }))[0]);
      // Two corners each: an arc for each rounded corner and none at the base.
      expect(calls.filter(call => call.name === 'arc')).toHaveLength(MONTHS.length * 2);
    });

    it('says how many points a thinned line stands for', () => {
      const rows = Array.from({ length: 20_000 }, (_, at) => ({ x: at, y: Math.sin(at / 50) }));
      const calls = record(painters(mount({ rows, x: { key: 'x' }, y: {}, series: [{ key: 'y', name: 'Y' }] }))[0]);
      expect(calls.filter(call => call.name === 'text').map(call => call.args[0])).toContain('20,000 points');
    });

    it('draws "No data" for no rows, and has no point to move to', () => {
      const ui = mount({ rows: [] });
      expect(
        record(painters(ui)[0])
          .filter(call => call.name === 'text')
          .map(call => call.args[0])
      ).toContain('No data');
      ui.fireEvent.focus(plot(ui));
      ui.fireEvent.keyDown('ArrowRight');
      ui.frame();
      expect(ui.getSemantics(plot(ui)).valueNow).toBe(0);
    });
  });

  describe('language', () => {
    it('writes its axes, readout and summary in the locale it is placed under', () => {
      const ui = mount({}, undefined, 'fr');
      expect(ui.getSemantics(ui.getByRole('group')).description).toContain('1 janv. 2026');
      ui.fireEvent.focus(plot(ui));
      ui.fireEvent.keyDown('ArrowRight');
      ui.frame();
      expect(ui.getSemantics(plot(ui)).valueText).toContain('120,00');
    });
  });
});

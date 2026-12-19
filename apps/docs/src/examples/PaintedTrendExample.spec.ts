import { describe, expect, it } from 'vitest';

import type { UiPaint } from 'gesso-core';
import { createComponent } from 'gesso-framework';
import { renderTest } from 'gesso-testing';
import 'gesso-testing/matchers';

import { describeTrend, SalesTrend } from './PaintedTrendExample';

function mount() {
  return renderTest(createComponent(SalesTrend, {}), { width: 400, height: 260 });
}

describe('the docs painted trend example', () => {
  // #region record
  it('is one image to a screen reader, named by the sentence it shows', () => {
    const ui = mount();

    const picture = ui.getByRole('image');
    expect(ui.getSemantics(picture).label).toBe(describeTrend('sales'));
    expect(describeTrend('sales')).toMatch(/^Sales by month, \w+ to \w+: highest \$[\d.]+K in \w+, lowest/);
  });
  // #endregion record

  it('swaps the painter, and the sentence, when the measure changes', () => {
    const ui = mount();
    const before = ui.getByRole('image').properties.get('paint') as UiPaint;

    ui.fireEvent.click(ui.getByRole('radio', { name: 'Orders' }));
    ui.frame();

    const picture = ui.getByRole('image');
    const after = picture.properties.get('paint') as UiPaint;
    expect(after).not.toBe(before);
    expect(after.inputs).toEqual(['orders']);
    expect(ui.getSemantics(picture).label).toBe(describeTrend('orders'));
  });

  it('draws a line, a dot and a readout into the box it is given', () => {
    const ui = mount();
    const paint = ui.getByRole('image').properties.get('paint') as UiPaint;
    const calls: string[] = [];
    const surface = new Proxy(
      {},
      {
        get: (_target, name: string) =>
          name === 'measureText'
            ? () => 40
            : (...args: unknown[]) => {
                calls.push(name === 'text' ? `text ${String(args[0])}` : name);
              }
      }
    );

    paint.draw(surface as never, {
      width: 360,
      height: 180,
      paddingTop: 0,
      paddingRight: 0,
      paddingBottom: 0,
      paddingLeft: 0,
      scale: 1
    });

    expect(calls.filter(call => call === 'lineTo')).toHaveLength(11);
    expect(calls).toContain('arc');
    expect(calls.find(call => call.startsWith('text '))).toMatch(/^text \w+: \$[\d.]+K$/);
  });
});

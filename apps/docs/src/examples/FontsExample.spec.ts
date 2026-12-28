import { describe, expect, it } from 'vitest';

import { type UiNode } from 'gesso-core';
import { createPaintState, resolvePaintState } from 'gesso-core/internal';
import { createComponent, FontService } from 'gesso-framework';
import { renderTest, type Rendered } from 'gesso-testing';
import 'gesso-testing/matchers';

import { ORDER, OrderSummary, SHOP_FONTS } from './FontsExample';
import { formatMoney } from './sample';

const paint = (node: UiNode) => resolvePaintState(node, createPaintState());

function mount(): Rendered {
  return renderTest(createComponent(OrderSummary, {}), { width: 360, height: 320, fonts: SHOP_FONTS });
}

/**
 * The Fonts page claims: text names the declared family alone, roles
 * included; prices set in tabular figures inherit that from their
 * column; and a thread with no font set still draws, in the fallback.
 */
describe('the docs fonts example', () => {
  it('sets every line in the declared family, a role included', () => {
    const ui = mount();

    expect(paint(ui.getByText(`Order ${ORDER.id}`)).fontFamily).toBe('Inter');
    expect(paint(ui.getByText('Total')).fontFamily).toBe('Inter');
  });

  it('sets the prices, and only the prices, in tabular figures', () => {
    const ui = mount();

    const total = ui.getByText(formatMoney(ORDER.totalCents));
    expect(paint(total).fontVariantNumeric).toBe('tabular-nums');
    expect(paint(ui.getByText(`Order ${ORDER.id}`)).fontVariantNumeric ?? 'normal').toBe('normal');
  });

  it('draws in the fallback on a thread with no font set', () => {
    const ui = mount();

    expect(ui.runtime.services.get(FontService).statusOf('Inter')).toBe('unavailable');
    expect(ui.getByText('Total')).toBeDefined();
  });
});

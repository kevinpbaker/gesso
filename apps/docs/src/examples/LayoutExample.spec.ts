import { describe, expect, it } from 'vitest';

import { UiNodeType, type UiNode } from 'gesso-core';
import { createComponent } from 'gesso-framework';
import { renderTest, type Rendered } from 'gesso-testing';
import 'gesso-testing/matchers';

import { Layout } from './LayoutExample';

/** The three product cards on the shelf, in document order. */
function cards(ui: Rendered): UiNode[] {
  return ['Fog mug', 'Noodle bowl', 'Side plate'].map(name => {
    const card = ui.getByText(name).parent;
    if (card === null || card.type !== UiNodeType.Column) {
      throw new Error(`${name} is not inside a card`);
    }
    return card;
  });
}

/**
 * The page's claim is about geometry, so the spec asserts geometry: what
 * `x` does along the row and what `y` does across it, in numbers a
 * reader can check against the picture.
 */
describe('the docs layout example', () => {
  it('packs the cards at the start, one gap apart', () => {
    const ui = renderTest(createComponent(Layout, {}), { width: 340, height: 260 });
    const [first, second, third] = cards(ui);

    expect(ui.getLayout(second!).x - ui.getLayout(first!).x).toBe(96); // 88 wide + 8 gap
    expect(ui.getLayout(third!).x - ui.getLayout(second!).x).toBe(96);
  });

  it('stretches them to the row’s content height, because none of them chose one', () => {
    const ui = renderTest(createComponent(Layout, {}), { width: 340, height: 260 });

    // The row is 120 tall with 10 of padding on each side.
    expect(cards(ui).map(node => ui.getLayout(node).height)).toEqual([100, 100, 100]);
  });

  it('centres them along the row when x is center', () => {
    const ui = renderTest(createComponent(Layout, {}), { width: 480, height: 260 });

    ui.fireEvent.click(ui.getAllByLabel('center')[0]!);
    ui.frame();

    const [first, , third] = cards(ui);
    const leading = ui.getLayout(first!).x;
    const trailing = 480 - (ui.getLayout(third!).x + ui.getLayout(third!).width);
    expect(Math.abs(leading - trailing)).toBeLessThan(1);
  });

  it('lets each card fall back to its content height once y stops stretching', () => {
    const ui = renderTest(createComponent(Layout, {}), { width: 340, height: 260 });

    ui.fireEvent.click(ui.getAllByLabel('start')[1]!);
    ui.frame();

    for (const height of cards(ui).map(node => ui.getLayout(node).height)) {
      expect(height).toBeLessThan(100);
    }
  });
});

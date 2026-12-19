import { describe, expect, it } from 'vitest';

import { createComponent } from 'gesso-framework';
import { renderTest, type Rendered } from 'gesso-testing';
import 'gesso-testing/matchers';

import { LOW, MUGS, MugShelf } from './PositioningExample';

function mount(): Rendered {
  return renderTest(createComponent(MugShelf, {}), { width: 520, height: 240 });
}

/**
 * The positioning page claims an absolute badge is placed against the
 * corner of its containing block, the card, by `top` and `right`, and
 * takes no room in the card: a card with a badge is the same height as
 * a card without one.
 */
describe('the docs positioning example', () => {
  const low = MUGS.find(product => product.stock <= LOW)!;
  const plenty = MUGS.find(product => product.stock > LOW)!;

  it('pins the badge 14 px inside the card’s top right corner', () => {
    const ui = mount();
    const card = ui.getLayout(ui.getByRole('group', { name: low.name }));
    const badge = ui.getLayout(ui.getByText(`${low.stock} left`));

    expect(badge.y).toBe(card.y + 14);
    expect(badge.x + badge.width).toBe(card.x + card.width - 14);
  });

  it('takes no room in the card', () => {
    const ui = mount();
    const withBadge = ui.getLayout(ui.getByRole('group', { name: low.name }));
    const without = ui.getLayout(ui.getByRole('group', { name: plenty.name }));

    expect(ui.queryByText(`${plenty.stock} left`)).toBeNull();
    expect(withBadge.height).toBe(without.height);
  });
});

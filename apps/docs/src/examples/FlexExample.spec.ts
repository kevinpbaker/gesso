import { describe, expect, it } from 'vitest';

import { createComponent } from 'gesso-framework';
import { renderTest, type Rendered } from 'gesso-testing';
import 'gesso-testing/matchers';

import { juniper, formatMoney } from './sample';
import { FlexCartLine } from './FlexExample';

const MUG = juniper.products.find(product => product.name === 'Speckled mug')!;
/** Ten pixels of padding on each side, and three ten pixel gaps. */
const PADDING = 20;
const GAPS = 30;

function mount(): Rendered {
  return renderTest(createComponent(FlexCartLine, {}), { width: 620, height: 260 });
}

function choose(ui: Rendered, width: string): void {
  ui.fireEvent.click(ui.getByRole('radio', { name: `${width} px` }));
  ui.frame();
}

const items = (ui: Rendered) => ({
  photo: ui.getLayout(ui.getByLabel('Photo')),
  name: ui.getLayout(ui.getByText(MUG.name)),
  glaze: ui.getLayout(ui.getByText(MUG.glaze)),
  price: ui.getLayout(ui.getByText(`${formatMoney(MUG.priceCents)} each`))
});

/**
 * The Flex page claims: the two `flex` items share the leftover exactly
 * two to one; the photo that opted out of shrinking keeps 44 px while
 * the price gives up its basis; past the items' longest words the line
 * overflows instead of crushing them; and wrapping moves the last item
 * to a line of its own, back at its full basis.
 */
describe('the docs flex example', () => {
  it('splits the leftover two to one, and fills the line exactly', () => {
    const { photo, name, glaze, price } = items(mount());

    expect(name.width).toBeCloseTo(glaze.width * 2, 5);
    expect(photo.width).toBe(44);
    expect(price.width).toBe(160);
    expect(photo.width + name.width + glaze.width + price.width + GAPS).toBeCloseTo(520 - PADDING, 5);
  });

  it('shrinks the price below its basis and keeps the photo at 44', () => {
    const ui = mount();
    choose(ui, '360');
    const { photo, price } = items(ui);

    expect(photo.width).toBe(44);
    expect(price.width).toBeLessThan(160);
  });

  it('overflows rather than crushing the words, until wrapping is on', () => {
    const ui = mount();
    choose(ui, '260');
    const flat = items(ui);
    expect(flat.photo.width).toBe(44);
    expect(flat.price.x + flat.price.width).toBeGreaterThan(flat.photo.x + (260 - PADDING));

    ui.fireEvent.click(ui.getByRole('switch', { name: 'Wrap' }));
    ui.frame();

    const wrapped = items(ui);
    expect(wrapped.price.y).toBeGreaterThan(wrapped.photo.y + wrapped.photo.height);
    expect(wrapped.price.width).toBe(160);
  });
});

import { describe, expect, it } from 'vitest';

import { createComponent } from 'gesso-framework';
import { renderTest, type Rendered } from 'gesso-testing';
import 'gesso-testing/matchers';

import { KilnStatus } from './TextSizeExample';

function mount(): Rendered {
  return renderTest(createComponent(KilnStatus, {}), { width: 480, height: 320 });
}

/**
 * The page's claims: a larger text size draws every string larger, and
 * `textScale={1}` holds the text inside the dial at its written size.
 */
describe('the docs text size example', () => {
  it('draws the card’s text larger at a larger text size', () => {
    const ui = mount();
    const title = ui.getByText('Glaze firing');
    const before = ui.getLayout(title).height;

    ui.fireEvent.click(ui.getByRole('radio', { name: '24 px' }));
    ui.frame();

    expect(ui.getLayout(title).height).toBeCloseTo(before * 1.5, 0);
  });

  it('holds the dial’s label at its written size', () => {
    const ui = mount();
    const label = ui.getByText('1,240°');
    const before = ui.getLayout(label);

    ui.fireEvent.click(ui.getByRole('radio', { name: '24 px' }));
    ui.frame();

    const after = ui.getLayout(label);
    expect(after.height).toBe(before.height);
    expect(after.width).toBe(before.width);
  });
});

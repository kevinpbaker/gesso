import { describe, expect, it } from 'vitest';

import { createComponent } from 'gesso-framework';
import { renderTest, type Rendered } from 'gesso-testing';
import 'gesso-testing/matchers';

import { MirroredOrder, WORDS } from './RightToLeftExample';

function mount(): Rendered {
  return renderTest(createComponent(MirroredOrder, {}), { width: 400, height: 320 });
}

function boxes(ui: Rendered) {
  return {
    card: ui.getLayout(ui.getByRole('group', { name: 'Order' })),
    swatch: ui.getLayout(ui.getByLabel('Swatch')),
    status: ui.getLayout(ui.getByLabel('Status'))
  };
}

/**
 * The right-to-left page claims one card, written once with logical
 * padding and start and end placement, mirrors whole under
 * `textDirection="rtl"`: the swatch moves to the right edge, 16 px in
 * from it because `paddingStart` is now the right, and the status to
 * the left, 12 px in.
 */
describe('the docs right-to-left example', () => {
  it('starts on the left in English', () => {
    const { card, swatch, status } = boxes(mount());

    expect(swatch.x).toBe(card.x + 16);
    expect(status.x + status.width).toBe(card.x + card.width - 12);
  });

  it('mirrors whole in Arabic', () => {
    const ui = mount();
    ui.fireEvent.click(ui.getByRole('radio', { name: 'العربية' }));
    ui.frame();
    const { card, swatch, status } = boxes(ui);

    expect(ui.getByText(WORDS.ar.status)).toBeDefined();
    expect(swatch.x + swatch.width).toBe(card.x + card.width - 16);
    expect(status.x).toBe(card.x + 12);
  });
});

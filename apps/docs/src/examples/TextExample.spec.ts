import { describe, expect, it } from 'vitest';

import { createComponent } from 'gesso-framework';
import { renderTest, type Rendered } from 'gesso-testing';
import 'gesso-testing/matchers';

import { DESCRIPTION, TextLayout, TITLE } from './TextExample';

function mount(): Rendered {
  return renderTest(createComponent(TextLayout, {}), { width: 520, height: 460 });
}

/**
 * Wrapping is the claim, so the spec measures it: a narrower card makes
 * the description taller, the clamped title stops at two lines, and the
 * price and its note share a baseline.
 */
describe('the docs text example', () => {
  it('makes the description taller on a narrower card, and holds the title at two lines', () => {
    const ui = mount();
    const description = ui.getByText(DESCRIPTION);
    const title = ui.getByText(TITLE);
    const wide = { description: ui.getLayout(description).height, title: ui.getLayout(title).height };

    ui.fireEvent.click(ui.getByRole('radio', { name: 'Narrow' }));
    ui.frame();

    const narrow = { description: ui.getLayout(description).height, title: ui.getLayout(title).height };
    expect(narrow.description).toBeGreaterThan(wide.description);
    // Two lines of the title style at most, whatever the width.
    expect(narrow.title).toBeLessThanOrEqual(2 * 28);
    expect(narrow.title).toBeGreaterThan(wide.title - 1);
  });

  it('puts the price and its stock note on one baseline', () => {
    const ui = mount();
    const price = ui.getLayout(ui.getByText('$64.00'));
    const note = ui.getLayout(ui.getByText(/in stock$/));

    expect(price.height).toBeGreaterThan(note.height);
    expect(note.y).toBeGreaterThan(price.y);
    expect(note.y + note.height).toBeLessThanOrEqual(price.y + price.height);
  });
});

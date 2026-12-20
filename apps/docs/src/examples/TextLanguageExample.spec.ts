import { describe, expect, it } from 'vitest';

import { createComponent } from 'gesso-framework';
import { renderTest, type Rendered } from 'gesso-testing';
import 'gesso-testing/matchers';

import { NAME, STOCKISTS, StockistTags } from './TextLanguageExample';

function mount(): Rendered {
  const ui = renderTest(createComponent(StockistTags, {}), { width: 420, height: 320 });
  ui.frame();
  return ui;
}

/**
 * The page's claims: `lang` on a text reaches the semantics mirror, so
 * a screen reader reads the tag in that language, and text that names
 * no language is left in the page's own.
 */
describe('the docs text language example', () => {
  it('gives the shared name the language of the stockist’s tag', () => {
    const ui = mount();

    expect(ui.getSemantics(ui.getByText(NAME)).lang).toBe('ja');
    expect(ui.getSemantics(ui.getByText(STOCKISTS.kyoto.description)).lang).toBe('ja');

    ui.fireEvent.click(ui.getByRole('radio', { name: 'Taipei' }));
    ui.frame();

    expect(ui.getSemantics(ui.getByText(NAME)).lang).toBe('zh-Hant');
    expect(ui.getSemantics(ui.getByText(STOCKISTS.taipei.description)).lang).toBe('zh-Hant');
  });

  it('leaves the language unset on text that names none', () => {
    const ui = mount();

    expect(ui.getSemantics(ui.getByText('$18.00')).lang).toBeUndefined();
  });
});

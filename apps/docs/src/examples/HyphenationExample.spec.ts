import { beforeAll, describe, expect, it, vi } from 'vitest';

import { registerHyphenation } from 'gesso-core';
import { createComponent } from 'gesso-framework';
import { renderTest, type Rendered } from 'gesso-testing';
import 'gesso-testing/matchers';

import { CareLeaflet, LEAFLETS } from './HyphenationExample';

const loaded = { en: vi.fn(), de: vi.fn() };

beforeAll(() => {
  registerHyphenation('en', async () => {
    const patterns = await import('gesso-core/hyphenation/en-us');
    loaded.en();
    return patterns;
  });
  registerHyphenation('de', async () => {
    const patterns = await import('gesso-core/hyphenation/de');
    loaded.de();
    return patterns;
  });
});

/**
 * The page's claims: `hyphens="auto"` breaks a word that does not fit,
 * by the rules of the text's own language, once that language has
 * loaded; and what a screen reader is given has no hyphens in it.
 */
describe('the docs hyphenation example', () => {
  it('takes fewer lines with hyphens than without, in each language', async () => {
    const ui: Rendered = renderTest(createComponent(CareLeaflet, {}), { width: 420, height: 420 });
    ui.frame();
    await vi.waitFor(() => {
      expect(loaded.en).toHaveBeenCalledTimes(1);
      expect(loaded.de).toHaveBeenCalledTimes(1);
    });
    ui.frame();
    const heights = () => (['en', 'de'] as const).map(lang => ui.getLayout(ui.getByText(LEAFLETS[lang].text)).height);
    const hyphenated = heights();

    ui.fireEvent.click(ui.getByRole('switch', { name: 'Hyphenate' }));
    ui.frame();
    const whole = heights();
    expect(hyphenated[0]).toBeLessThan(whole[0]!);
    expect(hyphenated[1]).toBeLessThan(whole[1]!);
  });
});

import { describe, expect, it } from 'vitest';

import { darkTheme, lightTheme } from 'gesso-core';
import { createComponent } from 'gesso-framework';
import { renderTest, type Rendered } from 'gesso-testing';
import 'gesso-testing/matchers';

import { DesktopAppearanceExample } from './DesktopAppearanceExample';

/** The theme a window's page is drawn in, by the window's title. */
function windowTheme(ui: Rendered, title: RegExp) {
  return ui.getByRole('region', { name: title }).properties.get('theme');
}

/**
 * The page claims the main process's appearance is what `auto` follows,
 * in every window, and that a page that asked for `light` keeps it.
 */
describe('the docs desktop appearance example', () => {
  it('draws the window that asked for nothing in the pushed appearance', () => {
    const ui = renderTest(createComponent(DesktopAppearanceExample, {}), { width: 560, height: 300 });
    expect(windowTheme(ui, /^Juniper Stock$/)).toBe(darkTheme);
    expect(windowTheme(ui, /^Packing slip/)).toBe(lightTheme);
  });

  it('follows a new appearance in that window only', () => {
    const ui = renderTest(createComponent(DesktopAppearanceExample, {}), { width: 560, height: 300 });
    ui.fireEvent.click(ui.getByRole('radio', { name: 'Light' }));
    ui.frame();
    expect(windowTheme(ui, /^Juniper Stock$/)).toBe(lightTheme);
    ui.fireEvent.click(ui.getByRole('radio', { name: 'Dark' }));
    ui.frame();
    expect(windowTheme(ui, /^Juniper Stock$/)).toBe(darkTheme);
    expect(windowTheme(ui, /^Packing slip/)).toBe(lightTheme);
  });
});

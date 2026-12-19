import { describe, expect, it } from 'vitest';

import { createComponent } from 'gesso-framework';
import { renderTest } from 'gesso-testing';
import 'gesso-testing/matchers';

import { Appearance, ORDER } from './AppearanceExample';
import { brandDarkTheme, brandLightTheme } from './brandTheme';

/**
 * The page's claim: the shell reports the appearance, a `computed`
 * turns it into a theme, and the nodes already on screen take the new
 * theme without being built again.
 */
describe('the docs appearance example', () => {
  it('follows the appearance the shell reports, on the nodes it already has', () => {
    const ui = renderTest(createComponent(Appearance, {}), { width: 420, height: 320 });
    const themed = () => ui.allNodes().filter(node => node.getProperty('theme') !== undefined);
    const title = ui.getByText(`Order ${ORDER.id}`);

    expect(themed().map(node => node.getProperty('theme'))).toEqual([brandLightTheme]);

    // What the shell does when the page's toggle is used.
    ui.runtime.setColorScheme('dark');
    ui.frame();

    expect(themed().map(node => node.getProperty('theme'))).toEqual([brandDarkTheme]);
    // The same node, repainted rather than rebuilt.
    expect(ui.getByText(`Order ${ORDER.id}`)).toBe(title);
  });
});

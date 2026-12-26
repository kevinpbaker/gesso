import { describe, expect, it } from 'vitest';

import { darkTheme, lightTheme, UiEnvironmentKeys, type UiNode } from 'gesso-core';
import { createPaintState, resolvePaintState } from 'gesso-core/internal';
import { createComponent } from 'gesso-framework';
import { jsx } from 'gesso-framework/jsx-runtime';
import { renderTest, type Rendered } from 'gesso-testing';
import 'gesso-testing/matchers';

import { SHOP_THEMES, ShopThemes, STUDIO_THEME } from './ThemesExample';

/** The theme a node resolves against: the nearest one provided above it. */
const themeOf = (node: UiNode) => node.environment!.get(UiEnvironmentKeys.theme);

/** What the renderer would paint for a node, tokens already resolved. */
const paint = (node: UiNode) => resolvePaintState(node, createPaintState());

function mount(): Rendered {
  return renderTest(createComponent(ShopThemes, {}), { width: 480, height: 300 });
}

/**
 * The Themes page claims three things of this example: a token resolves
 * against the theme provided above it, including a name the application
 * declared; choosing another palette repaints the same nodes; and a
 * nearer provider keeps its own palette.
 */
describe('the docs themes example', () => {
  it('paints tokens, a declared one included, from the theme provided above', () => {
    const ui = mount();
    const name = ui.getByText('Speckled mug');
    const pill = ui.getByText(/in stock$/).parent!;

    expect(themeOf(name)).toBe(SHOP_THEMES.clay);
    expect(paint(name.parent!).backgroundColor).toEqual(SHOP_THEMES.clay.colors.surface);
    expect(paint(pill).backgroundColor).toEqual(SHOP_THEMES.clay.colors.highlight);
    expect(paint(name).textColor).toEqual(SHOP_THEMES.clay.typography.title.color);
  });

  it('repaints the same nodes when another palette is chosen', () => {
    const ui = mount();
    const name = ui.getByText('Speckled mug');

    ui.fireEvent.click(ui.getByRole('radio', { name: 'Kiln' }));
    ui.frame();

    expect(ui.getByText('Speckled mug')).toBe(name);
    expect(themeOf(name)).toBe(SHOP_THEMES.kiln);
    expect(paint(name.parent!).backgroundColor).toEqual(SHOP_THEMES.kiln.colors.surface);
    expect(paint(name).textColor).toEqual(SHOP_THEMES.kiln.typography.title.color);
  });

  it('lets the nearer provider win, whichever palette the shop uses', () => {
    const ui = mount();
    const title = ui.getByText('Glazing basics');

    expect(themeOf(title)).toBe(STUDIO_THEME);

    ui.fireEvent.click(ui.getByRole('radio', { name: 'Kiln' }));
    ui.frame();

    expect(themeOf(title)).toBe(STUDIO_THEME);
    expect(paint(title.parent!).backgroundColor).toEqual(STUDIO_THEME.colors.surface);
  });
});

/**
 * What the page says about providing only `theme`: the nearest
 * `textStyle` gives unnamed text its colour, and the theme's `text`
 * does where there is none.
 */
describe('text that names no colour', () => {
  const inkUnder = (outer: object, inner: object) => {
    const Panel = () =>
      jsx('box', { ...outer, children: jsx('box', { ...inner, children: jsx('text', { text: 'Kiln 2' }) }) });
    const ui = renderTest(createComponent(Panel, {}), { width: 200, height: 80 });
    return paint(ui.getByText('Kiln 2')).textColor;
  };

  it("takes the theme's own where no style is provided", () => {
    expect(inkUnder({}, { theme: darkTheme })).toEqual(darkTheme.colors.text);
    expect(inkUnder({ theme: lightTheme }, { theme: darkTheme })).toEqual(darkTheme.colors.text);
  });

  it('keeps the colour of a style further up, until the same node provides one', () => {
    const app = { theme: lightTheme, textStyle: 'body' };

    expect(inkUnder(app, { theme: darkTheme })).toEqual(lightTheme.colors.text);
    expect(inkUnder(app, { theme: darkTheme, textStyle: 'body' })).toEqual(darkTheme.colors.text);
  });
});

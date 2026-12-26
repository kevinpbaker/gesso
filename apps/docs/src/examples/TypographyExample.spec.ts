import { describe, expect, it } from 'vitest';

import { type UiNode } from 'gesso-core';
import { createPaintState, resolvePaintState } from 'gesso-core/internal';
import { createComponent } from 'gesso-framework';
import { renderTest, type Rendered } from 'gesso-testing';
import 'gesso-testing/matchers';

import { brandLightTheme } from './brandTheme';
import { MUG, ReadingFont, serifScale } from './TypographyExample';

/** What the renderer would paint for a node: the style already resolved. */
const paint = (node: UiNode) => resolvePaintState(node, createPaintState());

const shipped = brandLightTheme.typography;
const serif = serifScale(shipped);

function mount(): Rendered {
  return renderTest(createComponent(ReadingFont, {}), { width: 480, height: 400 });
}

const description = (ui: Rendered) => ui.getByText(/^Wheel-thrown stoneware/);

/**
 * The type scale page claims: a role name is looked up in the scale
 * above, text that names nothing takes the provided style, swapping the
 * scale moves and re-measures the same nodes, and a property set beside
 * a role wins over that field alone.
 */
describe('the docs typography example', () => {
  it('sets each role from the scale, and unstyled text from the provided style', () => {
    const ui = mount();

    expect(paint(ui.getByText(MUG.name)).fontSize).toBe(shipped.headline.fontSize);
    expect(paint(ui.getByText('MUGS')).fontWeight).toBe(shipped.label.fontWeight);
    expect(paint(description(ui)).fontSize).toBe(shipped.body.fontSize);
    expect(paint(description(ui)).lineHeight).toBe(shipped.body.lineHeight);
  });

  it('moves and re-measures the same nodes when the scale is swapped', () => {
    const ui = mount();
    const name = ui.getByText(MUG.name);
    const before = ui.getLayout(name).height;

    ui.fireEvent.click(ui.getByRole('radio', { name: 'Serif' }));
    ui.frame();

    expect(ui.getByText(MUG.name)).toBe(name);
    expect(paint(name).fontFamily).toBe('Georgia, serif');
    expect(paint(name).fontSize).toBe(serif.headline.fontSize);
    expect(paint(description(ui)).fontSize).toBe(serif.body.fontSize);
    expect(ui.getLayout(name).height).toBeGreaterThan(before);
  });

  it('keeps a property set beside a role, and takes the rest from the scale', () => {
    const ui = mount();
    const category = ui.getByText('MUGS');

    expect(paint(category).textColor).toEqual(brandLightTheme.colors.primary);

    ui.fireEvent.click(ui.getByRole('radio', { name: 'Serif' }));
    ui.frame();

    expect(paint(category).textColor).toEqual(brandLightTheme.colors.primary);
    expect(paint(category).fontFamily).toBe(serif.label.fontFamily);
  });
});

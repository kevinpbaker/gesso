import { describe, expect, it } from 'vitest';

import { createComponent } from 'gesso-framework';
import { renderTest } from 'gesso-testing';
import 'gesso-testing/matchers';

import { DrawingTools } from './ToolbarOverflowExample';

const mount = () => renderTest(createComponent(DrawingTools, {}), { width: 340, height: 200 });

/**
 * The page claims that a toolbar given `items` folds what does not fit
 * into ⋯, that a tool chosen there is pressed like one on the bar, and
 * that the arrows walk the buttons from one tab stop.
 */
describe('the docs toolbar overflow example', () => {
  it('folds the last tools into ⋯, with the chosen tool pressed', () => {
    const ui = mount();

    expect(ui.getByRole('toolbar')).toHaveSemantics({ role: 'toolbar', name: 'Drawing tools' });
    expect(ui.getSemantics(ui.getByLabel('Choose and move')).states).toContain('pressed');
    expect(ui.getByRole('button', { name: 'More' })).toBeDefined();
    expect(ui.queryByRole('button', { name: 'Text' })).toBeNull();
  });

  it('presses a tool chosen from the ⋯ menu', () => {
    const ui = mount();

    ui.fireEvent.click(ui.getByRole('button', { name: 'More' }));
    ui.frame();
    ui.fireEvent.click(ui.getAllByRole('menuitemcheckbox').at(-1)!);
    ui.frame();

    expect(ui.getSemantics(ui.getByLabel('Choose and move')).states ?? []).not.toContain('pressed');
  });

  it('walks the tools with the arrows', () => {
    const ui = mount();

    ui.fireEvent.focus(ui.getByLabel('Choose and move'));
    ui.fireEvent.keyDown('ArrowRight');
    ui.frame();

    expect(ui.runtime.input.focus.focusedNode).toBe(ui.getByLabel('Line'));
  });
});

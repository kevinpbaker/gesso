import { afterEach, describe, expect, it } from 'vitest';
import type { UiNode } from 'gesso-core';
import { createComponent } from 'gesso-framework';
import { renderTest, type Rendered } from 'gesso-testing';

import { ShopCode } from './CodeEditorExample';

/** What the CodeEditor page claims about its example. */
describe('the docs code editor example', () => {
  let ui: Rendered;
  afterEach(() => ui.unmount());

  function open(): UiNode {
    ui = renderTest(createComponent(ShopCode, {}), { width: 640, height: 420 });
    ui.frame();
    return ui.getByRole('textbox', { name: 'discount.ts' });
  }

  it('types, comments, undoes and says where the caret is', () => {
    const editor = open();
    ui.fireEvent.focus(editor);
    ui.fireEvent.press('ArrowDown');
    ui.fireEvent.type('// ');
    ui.frame();
    expect(ui.getByText('Line 2, column 4')).toBeDefined();
    const text = (): string => ui.runtime.input.editing.state()!.text;
    expect(text()).toContain('\n// \n');
    ui.fireEvent.click(ui.getByRole('button', { name: 'Undo' }));
    ui.fireEvent.focus(editor);
    expect(text()).not.toContain('\n// \n');
    ui.fireEvent.press('/', { ctrl: true });
    ui.fireEvent.press('ArrowDown');
    ui.fireEvent.press('/', { ctrl: true });
    expect(text()).toContain('\n// /** Ten per cent');
  });

  it('folds and opens everything', () => {
    const editor = open();
    ui.fireEvent.click(ui.getByRole('button', { name: 'Fold all' }));
    ui.fireEvent.focus(editor);
    ui.fireEvent.press('End', { ctrl: true });
    for (let i = 0; i < 5; i++) ui.fireEvent.press('ArrowUp');
    ui.frame();
    // Up from the end, over the function's lines, to the line that is left of it.
    expect(ui.getByText(/^Line 4, /)).toBeDefined();
    ui.fireEvent.click(ui.getByRole('button', { name: 'Unfold all' }));
    ui.fireEvent.focus(editor);
    ui.fireEvent.press('ArrowDown');
    ui.frame();
    expect(ui.getByText(/^Line 5, /)).toBeDefined();
  });

  it('completes a member after a dot, and a word of the file elsewhere', () => {
    const editor = open();
    ui.fireEvent.focus(editor);
    for (const key of 'order.co') ui.fireEvent.type(key);
    ui.frame();
    expect(ui.getAllByRole('option').map(option => option.properties.get('label'))).toEqual(['count', 'customer']);
    ui.fireEvent.press('Enter');
    for (const key of ';form') ui.fireEvent.type(key);
    ui.frame();
    expect(ui.getAllByRole('option')[0].properties.get('label')).toBe('formatMoney');
    expect(ui.runtime.input.editing.state()!.text).toMatch(/^order\.count;form/);
  });

  it('opens the long file, and goes to its end', () => {
    const editor = open();
    ui.fireEvent.click(ui.getByRole('radio', { name: '100,000 lines' }));
    ui.frame();
    ui.fireEvent.focus(editor);
    ui.fireEvent.press('End', { ctrl: true });
    ui.frame();
    expect(ui.getByText('Line 100000, column 3')).toBeDefined();
  });

  it('finds in the editor, and replaces', async () => {
    open();
    ui.fireEvent.click(ui.getByRole('button', { name: 'Find' }));
    await ui.settle();
    ui.fireEvent.type('order');
    await ui.settle();
    expect(ui.getByText('1 of 7')).toBeDefined();
    ui.fireEvent.click(ui.getByRole('button', { name: 'Replace' }));
    await ui.settle();
    ui.fireEvent.focus(ui.getByRole('textbox', { name: 'Replace with' }));
    ui.fireEvent.type('sale');
    ui.fireEvent.click(ui.getByRole('button', { name: 'Replace all' }));
    await ui.settle();
    ui.fireEvent.focus(ui.getByRole('textbox', { name: 'discount.ts' }));
    expect(ui.runtime.input.editing.state()!.text).toContain('type sale } from');
  });
});

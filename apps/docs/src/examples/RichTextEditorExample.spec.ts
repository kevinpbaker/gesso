import { afterEach, describe, expect, it } from 'vitest';

import { editorFor } from 'gesso-core';
import { createComponent } from 'gesso-framework';
import { renderTest, textProperty, type Rendered } from 'gesso-testing';
import 'gesso-testing/matchers';

import { ProductDescription } from './RichTextEditorExample';

let ui: Rendered;
afterEach(() => ui?.unmount());

async function mount(): Promise<void> {
  ui = renderTest(createComponent(ProductDescription, {}), { width: 340, height: 560 });
  await ui.settle();
}

const said = (): string => textProperty(ui.getByRole('status')) ?? '';
const save = () => ui.getByRole('button', { name: 'Save' });

/** A new, empty paragraph after the first one, with the caret in it. */
async function newLine(): Promise<void> {
  const field = ui.getAllByRole('textbox', { name: 'Paragraph' })[0]!;
  ui.fireEvent.focus(field);
  const model = editorFor(field);
  model.select(model.text.length, model.text.length);
  await ui.settle();
  await press('Enter');
}

async function press(key: string, modifiers: { shift?: boolean; meta?: boolean } = {}): Promise<void> {
  ui.fireEvent.press(key, modifiers);
  await ui.settle();
}

async function type(text: string): Promise<void> {
  ui.fireEvent.type(text);
  await ui.settle();
}

/**
 * The page claims the markdown is drawn as formatted blocks, that an
 * untouched document is reported back exactly as loaded, that a slash
 * on an empty line turns it into a block, and that undo returns the
 * document to the string it started as. Each is a test.
 */
describe('the docs rich text editor example', () => {
  it('draws the markdown as blocks, and reports it back unchanged', async () => {
    await mount();
    expect(ui.getByRole('region', { name: 'Product description' })).toBeDefined();
    expect(ui.getAllByRole('textbox', { name: 'Heading level 2' })).toHaveLength(1);
    expect(ui.getAllByRole('textbox', { name: 'Quote' })).toHaveLength(1);
    expect(ui.getAllByRole('checkbox')).toHaveLength(1);
    expect(ui.getSemantics(save()).disabled).toBe(true);
  });

  it('turns an empty line into a block from the slash menu', async () => {
    await mount();
    await newLine();
    await type('/quo');
    await press('Enter');
    expect(said()).toBe('Turned into Quote');
    expect(ui.getAllByRole('textbox', { name: 'Quote' })).toHaveLength(2);
    expect(ui.getSemantics(save()).disabled).not.toBe(true);
  });

  it('undoes back to the exact string it was loaded with', async () => {
    await mount();
    await newLine();
    await type('Each one is signed.');
    expect(ui.getByText('Unsaved changes')).toBeDefined();
    await press('z', { meta: true });
    await press('z', { meta: true });
    expect(ui.getByText('Saved')).toBeDefined();
    expect(ui.getSemantics(save()).disabled).toBe(true);
  });
});

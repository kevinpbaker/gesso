import { afterEach, describe, expect, it } from 'vitest';

import { editorFor } from 'gesso-core';
import { createComponent } from 'gesso-framework';
import { renderTest, textProperty, type Rendered } from 'gesso-testing';
import 'gesso-testing/matchers';

import { SupportNote } from './RichTextMentionsExample';

let ui: Rendered;
afterEach(() => ui?.unmount());

async function mount(): Promise<void> {
  ui = renderTest(createComponent(SupportNote, {}), { width: 340, height: 360 });
  await ui.settle();
  const field = ui.getAllByRole('textbox', { name: 'Paragraph' })[0]!;
  ui.fireEvent.focus(field);
  const model = editorFor(field);
  model.select(model.text.length, model.text.length);
  await ui.settle();
}

const said = (): string => textProperty(ui.getByRole('status')) ?? '';
const options = (): string[] => ui.getAllByRole('option').map(option => ui.getSemantics(option).label ?? '');
const text = (): string => editorFor(ui.getAllByRole('textbox', { name: 'Paragraph' })[0]!).text;

async function type(value: string): Promise<void> {
  ui.fireEvent.type(value);
  await ui.settle();
}

async function press(key: string): Promise<void> {
  ui.fireEvent.press(key);
  await ui.settle();
}

/**
 * The page claims `@` lists the team and writes a handle, that the tag
 * source written on the page opens on `#`, filters by keyword, and
 * writes and announces its own text, and that Escape leaves the text
 * as typed. Each is a test.
 */
describe('the docs rich text completions example', () => {
  it('mentions a teammate after @ and writes their handle', async () => {
    await mount();
    await type(' @');
    expect(options()).toHaveLength(6);
    await type('kenj');
    expect(options()).toEqual(['Kenji Arai']);
    await press('Enter');
    expect(said()).toBe('Mentioned Kenji Arai');
    expect(text()).toContain('@kenji ');
  });

  it('tags the note after # with the source written on the page', async () => {
    await mount();
    await type(' #');
    expect(options()).toEqual(['orders', 'classes', 'wholesale']);
    await type('trade');
    expect(options()).toEqual(['wholesale']);
    await press('Enter');
    expect(said()).toBe('Tagged wholesale');
    expect(text()).toContain('#wholesale ');
  });

  it('closes on Escape and leaves the text as typed', async () => {
    await mount();
    await type(' @ru');
    await press('Escape');
    expect(ui.queryByRole('listbox')).toBeNull();
    expect(text()).toContain('@ru');
  });
});

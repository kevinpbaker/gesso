import { describe, expect, it } from 'vitest';

import { editorFor } from 'gesso-core';
import { createComponent } from 'gesso-framework';
import { renderTest, type Rendered } from 'gesso-testing';
import 'gesso-testing/matchers';

import { FOG_BOWL, ProductNotes } from './ProductNotesExample';

async function notes(): Promise<Rendered> {
  const ui = renderTest(createComponent(ProductNotes, {}), { width: 420, height: 260 });
  await ui.settle();
  return ui;
}

function fields(ui: Rendered) {
  return ui.getAllByRole('textbox');
}

function texts(ui: Rendered): string[] {
  return fields(ui).map(field => String(ui.getSemantics(field).valueText));
}

/** Puts the caret in the first paragraph at `offset`, then extends it one line down. */
async function selectAcross(ui: Rendered, offset: number): Promise<void> {
  const first = fields(ui)[0];
  ui.fireEvent.focus(first);
  editorFor(first).select(offset, offset);
  await ui.settle();
  ui.fireEvent.press('ArrowDown', { shift: true });
  await ui.settle();
}

/**
 * The page claims the fields select as one, and that an edit over a
 * selection that crosses fields goes to `onEdit`, which here joins the
 * paragraphs it touched.
 */
describe('the docs product description editor', () => {
  it('is three fields in one Tab stop', async () => {
    const ui = await notes();
    expect(texts(ui)).toEqual(FOG_BOWL.map(paragraph => paragraph.text));

    ui.fireEvent.tab();
    ui.fireEvent.tab();
    await ui.settle();
    expect(fields(ui)[1]).not.toHaveFocus();
  });

  it('joins two paragraphs when the text across them is replaced', async () => {
    const ui = await notes();
    await selectAcross(ui, 'Thrown on the wheel'.length);

    ui.fireEvent.type('!');
    await ui.settle();

    const after = texts(ui);
    expect(after).toHaveLength(2);
    expect(after[0].startsWith('Thrown on the wheel!')).toBe(true);
    expect(after[1]).toBe(FOG_BOWL[2].text);
  });
});

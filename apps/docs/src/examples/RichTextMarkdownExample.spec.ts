import { afterEach, describe, expect, it } from 'vitest';

import { editorFor } from 'gesso-core';
import { createComponent } from 'gesso-framework';
import { renderTest, type Rendered } from 'gesso-testing';
import 'gesso-testing/matchers';

import { GLAZE_NOTES, GlazeNotes } from './RichTextMarkdownExample';

let ui: Rendered;
afterEach(() => ui?.unmount());

async function mount(): Promise<void> {
  ui = renderTest(createComponent(GlazeNotes, {}), { width: 340, height: 520 });
  await ui.settle();
}

/** The text of every field in the editor, in order. */
const fields = (): string[] => ui.getAllByRole('textbox').map(field => editorFor(field).text);

/**
 * The page claims each piece of markdown is a block or a styled run,
 * that what fits no block (a table) is held as its exact source, and
 * that the Markdown button shows the document as one string, the same
 * string it was loaded from.
 */
describe('the docs markdown example', () => {
  it('holds the heading, paragraph and tasks as blocks, and the table as its source', async () => {
    await mount();
    expect(ui.getAllByRole('textbox', { name: 'Heading level 2' })).toHaveLength(1);
    expect(ui.getAllByRole('checkbox')).toHaveLength(2);
    expect(fields()).toContain(
      '| Cone | Result |\n| --- | --- |\n| 5 | Glossy, pools in the throwing lines |\n| 6 | Breaks to brown on the rims |'
    );
    // The asterisks are in the text, as runs the caret steps over.
    expect(fields()).toContain('Our studio green, best on **speckled stoneware**.');
  });

  it('shows the stored markdown in one field, unchanged', async () => {
    await mount();
    ui.fireEvent.click(ui.getByRole('button', { name: 'View the markdown of Glaze notes' }));
    await ui.settle();
    expect(fields()).toEqual([GLAZE_NOTES]);
  });
});

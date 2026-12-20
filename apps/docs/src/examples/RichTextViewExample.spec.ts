import { describe, expect, it } from 'vitest';

import { createComponent } from 'gesso-framework';
import { renderTest } from 'gesso-testing';
import 'gesso-testing/matchers';

import { ConversationNotes } from './RichTextViewExample';

/**
 * The page claims `RichTextView` draws markdown without its markers,
 * that a task's box is a glyph nothing can press, and that nothing in
 * it is a field.
 */
describe('the docs rich text view example', () => {
  it('draws the notes without their markers, and with nothing to press or type in', async () => {
    const ui = renderTest(createComponent(ConversationNotes, {}), { width: 340, height: 520 });
    await ui.settle();
    expect(ui.queryByText(/\*\*/)).toBeNull();
    expect(ui.queryByText(/\[x\]/)).toBeNull();
    expect(ui.queryByRole('checkbox')).toBeNull();
    expect(ui.queryByRole('textbox')).toBeNull();
    expect(ui.getByText('Photos saved to the order')).toBeDefined();
  });
});

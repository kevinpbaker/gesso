import { describe, expect, it } from 'vitest';

import { flattenTextSpans, atomicRangesOf } from '../properties/UiTextStyle';
import { EditableTextModel } from './EditableTextModel';

/**
 * `Click [b]Save[/b] now`, where `[b]` and `[/b]` are atomic chips:
 * the tags of a segment in a translation tool.
 */
function chips(): EditableTextModel {
  const { text, spans } = flattenTextSpans([
    { text: 'Click ' },
    { text: '[b]', atomic: true },
    { text: 'Save' },
    { text: '[/b]', atomic: true },
    { text: ' now' }
  ]);
  const model = new EditableTextModel(text);
  model.setAtomic(text, atomicRangesOf(spans));
  return model;
}

describe('atomic runs', () => {
  it('keeps two touching runs apart, with a caret position between them', () => {
    const { spans } = flattenTextSpans([{ text: 'a' }, { text: '[1]', atomic: true }, { text: '[2]', atomic: true }]);
    expect(atomicRangesOf(spans)).toEqual([
      { start: 1, end: 4 },
      { start: 4, end: 7 }
    ]);
  });

  it('crosses a chip whole with the arrows, both ways', () => {
    const model = chips();
    model.select(6); // before [b]
    model.move('grapheme', 1, false);
    expect(model.focus).toBe(9);
    model.move('grapheme', -1, false);
    expect(model.focus).toBe(6);
  });

  it('never stops inside a chip moving by word', () => {
    const model = chips();
    model.select(13); // after Save, before [/b]
    model.move('word', 1, false);
    expect([13, 17, 21]).toContain(model.focus);
    expect(model.focus === 14 || model.focus === 15 || model.focus === 16).toBe(false);
  });

  it('removes a chip whole with Backspace and with Delete', () => {
    const model = chips();
    model.select(17); // after [/b]
    model.deleteBackward();
    expect(model.text).toBe('Click [b]Save now');
    const other = chips();
    other.select(6); // before [b]
    other.deleteForward();
    expect(other.text).toBe('Click Save[/b] now');
  });

  it('removes the whole chip when a word delete would end inside it', () => {
    const model = chips();
    model.select(17);
    model.deleteBackward('word');
    expect(model.text.includes('[/')).toBe(false);
    expect(model.text.includes('/b]')).toBe(false);
  });

  it('lands a press inside a chip at its nearer end', () => {
    const model = chips();
    expect(model.caretOffsetNear(7)).toBe(6);
    expect(model.caretOffsetNear(8)).toBe(9);
  });

  it('types next to a chip, never into it', () => {
    const model = chips();
    model.select(9); // after [b]
    model.insertText('X');
    expect(model.text).toBe('Click [b]XSave[/b] now');
  });

  it('stops counting once the text changes under it', () => {
    const model = chips();
    model.replaceText('plain text');
    expect(model.atomic).toEqual([]);
  });
});

import type { UiNode } from '../graph/UiNode';
import { UiNodeType } from '../graph/UiNodeType';
import { EditableTextModel } from './EditableTextModel';
import { atomicRangesOf, editableSpansOf, hiddenRangesOf } from '../properties/UiTextStyle';

/** The node property holding an editable's model; see UiProperties.editor. */
export const EDITOR_PROP = 'editor';

/** The caret shows for this long, then hides for as long, from the last activity. */
export const CARET_BLINK_MS = 530;

/**
 * How wide the caret is drawn. Both renderers paint it, and layout
 * keeps this much room past the end of a field's text so that a caret
 * at the end of a scrolled line is still inside the box.
 */
export const CARET_WIDTH = 1;

/**
 * The model behind an EditableText node.
 *
 * The node is the identity — it survives reconciliation exactly as
 * the layout record does — so the model lives on it, created on first
 * use by whichever of layout, paint or input gets there first. All
 * three read the text from here rather than from a property, because
 * the user's keystrokes must not wait for an app to echo `value` back.
 *
 * `value` is still honoured: whenever the property differs from the
 * last value synchronised in, the model takes it. An app that writes
 * every reported value back therefore controls the field, and one
 * that never writes it leaves the user's text alone. A value that only
 * repeats a text the user has just typed past is an answer come late, and
 * is not taken while typing goes on (`syncEditorValue`).
 */
export function editorFor(node: UiNode): EditableTextModel {
  let model = editorOf(node);
  if (model === undefined) {
    model = new EditableTextModel();
    node.setProperty(EDITOR_PROP, model);
  }
  syncEditorValue(node, model);
  syncEditorHidden(node, model);
  return model;
}

/** The model, if the node has one already; never creates it. */
export function editorOf(node: UiNode): EditableTextModel | undefined {
  const model = node.properties.get(EDITOR_PROP);
  return model instanceof EditableTextModel ? model : undefined;
}

/**
 * Applies a changed `value` property to the model; see editorFor.
 *
 * A host that keeps its state in another worker hands back what was
 * typed a few keys later. Such a value is the field's own text from
 * before those keys: taken, it would drop them and leave the caret
 * short of the ones handed back next. So a text the field reported and
 * has since typed past is left until the host catches up, or until
 * typing rests or the field is left (`UiEditingController`), since it
 * may also be the host putting an older text back.
 */
export function syncEditorValue(node: UiNode, model: EditableTextModel): void {
  const value = node.properties.get('value');
  const text = value === undefined || value === null ? undefined : String(value);
  if (text === model.syncedValue) {
    return;
  }
  const at = model.reported.indexOf(text!);
  if (at >= 0 && text !== model.text) {
    return;
  }
  model.reported = at < 0 ? [] : model.reported.slice(at + 1);
  model.syncedValue = text;
  model.replaceText(text ?? '');
}

/**
 * Tells the model which of its text the node's runs hide or make
 * atomic, so the caret steps over it. The same runs paint and layout
 * accept: none at all when they describe some other text.
 */
function syncEditorHidden(node: UiNode, model: EditableTextModel): void {
  const spans = editableSpansOf(node, model.text, model.composition);
  model.setHidden(model.text, hiddenRangesOf(spans));
  model.setAtomic(model.text, atomicRangesOf(spans));
}

export function isEditableNode(node: UiNode): boolean {
  return node.type === UiNodeType.EditableText;
}

/** Whether Enter inserts a newline. Never in a secret field, which is one line, as a password input is. */
export function isMultiline(node: UiNode): boolean {
  return node.properties.get('multiline') === true && !isSecret(node);
}

/**
 * How an editable's text breaks into lines when it does not say:
 * `'none'` for a one-line field, as an HTML `<input>` keeps its value and
 * its placeholder on one line and scrolls sideways, and the paragraph
 * default for a multiline one, which wraps as a `<textarea>` does.
 * `undefined` for anything else, and an explicit `textWrap` on the node
 * wins over this in both layout and paint.
 *
 * One rule for the two passes, so the box layout measures is the one
 * the glyphs and the caret are drawn in.
 */
export function defaultEditableTextWrap(node: UiNode): 'none' | undefined {
  return isEditableNode(node) && !isMultiline(node) ? 'none' : undefined;
}

export function isReadOnly(node: UiNode): boolean {
  return node.properties.get('readOnly') === true;
}

export function isSecret(node: UiNode): boolean {
  return node.properties.get('secret') === true;
}

/** What a secret field draws for each character. */
export const SECRET_BULLET = '\u2022';

/**
 * A secret field's text as it is drawn: one bullet per UTF-16 code
 * unit, not per character. Every offset the editor works in (caret,
 * selection, hit-testing, the shell's mirror) is a code unit offset
 * into the model's text, and a mask of the same length keeps each of
 * them meaning the same position in both strings. A character outside
 * the BMP draws as two bullets, which says a little about it; counting
 * graphemes instead would need a map between the two strings' offsets
 * in every one of those places.
 */
export function maskText(text: string): string {
  return SECRET_BULLET.repeat(text.length);
}

/** The text an editable draws and measures: its model's, masked when it is secret. */
export function shownTextOf(node: UiNode, model: EditableTextModel): string {
  return isSecret(node) ? maskText(model.text) : model.text;
}

/**
 * Whether the caret is in the visible half of its blink at `now`. It
 * is always visible while a composition is open — the IME caret must
 * not wink — and for the first half-period after any activity.
 */
export function caretVisibleAt(model: EditableTextModel, now: number): boolean {
  if (model.composing) {
    return true;
  }
  const elapsed = Math.max(0, now - model.blinkOrigin);
  return Math.floor(elapsed / CARET_BLINK_MS) % 2 === 0;
}

/** When the caret next toggles, given it is blinking. */
export function nextCaretToggle(model: EditableTextModel, now: number): number {
  const elapsed = Math.max(0, now - model.blinkOrigin);
  return model.blinkOrigin + (Math.floor(elapsed / CARET_BLINK_MS) + 1) * CARET_BLINK_MS;
}

import {
  lineEndAt,
  lineStartAt,
  nextGraphemeEnd,
  nextWordEnd,
  previousGraphemeStart,
  previousWordStart
} from './TextBoundaries';
import type { UiTextRange } from '../properties/UiTextStyle';
import { outOfAtom } from './AtomicText';
import { VisibleText, caretOffsetNear } from './HiddenText';

/** How far a caret move or a delete reaches. */
export type EditUnit = 'grapheme' | 'word' | 'line' | 'document';

/** A composition in progress: the IME owns `[start, end)` until it commits. */
export interface CompositionRange {
  readonly start: number;
  readonly end: number;
}

interface Snapshot {
  text: string;
  anchor: number;
  focus: number;
}

type EditKind = 'insert' | 'delete' | 'other';

/** How long after the last change a `value` the same as an earlier text is an answer to it, not one of the app's own. */
const ECHO_MS = 1000;
/** How many unanswered texts are kept, for an app that answers none. */
const MAX_TOLD = 50;

const MAX_UNDO = 500;
const NOTHING_HIDDEN: readonly UiTextRange[] = [];

/**
 * The text behind an editable node: the buffer, the selection, the
 * composition the IME is building, and an undo stack.
 *
 * Deliberately free of layout: everything that needs a line or an x
 * position (up/down, click to place, drag to select) is computed by
 * `TextGeometry` from the paragraph layout and fed in as an offset.
 * That keeps this class a plain value that specs can drive without a
 * measurer.
 *
 * Selection is `anchor` → `focus` (the caret). `start`/`end` are the
 * same two in order. Offsets are UTF-16 code units; every move and
 * delete steps by grapheme so a caret never splits an emoji.
 *
 * Undo coalesces a run of typing into one entry and a run of
 * backspaces into another, as editors do, and breaks the group on
 * anything else. A composition is one entry however many updates it
 * took. `replaceText` — the host resetting the value from outside —
 * drops the history: the text it replaces never existed as far as the
 * next undo is concerned.
 *
 * **Hidden text.** Runs the field draws as nothing (`hidden` on a
 * span) are still in the text, and the caret treats each stretch of
 * them as one unit it cannot stop inside:
 *
 * - A move by grapheme or word crosses one visible grapheme or word,
 *   and with it the hidden text in the way, and stops on the side of
 *   any hidden text there nearest where it started. From the end of
 *   `**bold**`, Left stops between `l` and `d`; from the start, Right
 *   stops after `b`. Where nothing visible is left that way the caret
 *   goes past the hidden text to the edge, so it is never stuck.
 * - Backspace and Delete remove the visible grapheme or word next to
 *   the caret and keep hidden text at either end of it: Backspace at
 *   the end of `**bold**` leaves `**bol**`. Hidden text strictly inside
 *   what they remove goes with it, as it does from a selection, which
 *   is deleted exactly as selected. With nothing visible that way they
 *   delete nothing.
 * - An offset the application sets is kept as given, even inside
 *   hidden text: it may be about to show that text. The next move
 *   steps out of it.
 *
 * **Atomic text.** Runs marked `atomic` are drawn, and the caret treats
 * each as one character (`AtomicText.ts`): a move or a delete that would
 * end inside one goes on to its far end, so it is crossed or removed
 * whole, and a press or a vertical move lands at its nearer end. Atoms
 * that touch stay separate. An offset the application sets inside one
 * is kept, as for hidden text; the next move steps out of it.
 */
export class EditableTextModel {
  private textValue = '';
  private anchorValue = 0;
  private focusValue = 0;
  private compositionValue: CompositionRange | null = null;
  private compositionBase: Snapshot | null = null;
  private undoStack: Snapshot[] = [];
  private redoStack: Snapshot[] = [];
  private lastEdit: EditKind = 'other';
  private lastEditEnd = -1;
  private hiddenRanges: readonly UiTextRange[] = NOTHING_HIDDEN;
  private hiddenText = '';
  private visibleCache: VisibleText | null = null;
  private atomicRanges: readonly UiTextRange[] = NOTHING_HIDDEN;
  private atomicText = '';

  /** Whether the node holds focus; the caret only shows (and blinks) then. */
  focused = false;
  /**
   * Bumped by every change to the text or the selection, so anything
   * derived from them can tell cheaply whether it is stale.
   */
  version = 0;
  /**
   * The time the caret last moved or the text changed. The caret is
   * visible from here and blinks from here, so typing keeps it lit.
   */
  blinkOrigin = 0;
  /**
   * How many of the node's dirty marks (`UiNode.dirtyMarks`) were for
   * the caret's blink alone (`UiEditingController.blinkCaret`). A
   * renderer that keeps the field's pixels takes the two apart to tell
   * a frame in which only the caret went on or off: then the caret's
   * own box is all that has to be painted again.
   */
  caretMarks = 0;
  /** The last `value` the host synchronised in; see `UiEditable`. */
  syncedValue: string | undefined = undefined;
  /** Texts the app was told of and has not answered with, oldest first, and when the last was; see `lateEcho`. */
  private told: string[] = [];
  private toldAt = 0;

  /**
   * The selection the last `selectionchange` reported.
   *
   * Kept on the model rather than worked out at each call site,
   * because the caret is moved from a dozen places — arrows, clicks,
   * select-all, an edit that replaces a range — and every one of them
   * would otherwise have to remember to compare. Storing what was
   * last said makes the comparison the notifier's job and the answer
   * the same wherever the move came from.
   *
   * `NaN` to begin with, so the first report always fires: a fresh
   * model at offset zero has genuinely not told anyone yet.
   */
  notifiedAnchor = Number.NaN;
  notifiedFocus = Number.NaN;

  constructor(text = '') {
    this.textValue = text;
  }

  get text(): string {
    return this.textValue;
  }

  get anchor(): number {
    return this.anchorValue;
  }

  /** The caret: the moving end of the selection. */
  get focus(): number {
    return this.focusValue;
  }

  get start(): number {
    return Math.min(this.anchorValue, this.focusValue);
  }

  get end(): number {
    return Math.max(this.anchorValue, this.focusValue);
  }

  get collapsed(): boolean {
    return this.anchorValue === this.focusValue;
  }

  get selectedText(): string {
    return this.textValue.slice(this.start, this.end);
  }

  get composition(): CompositionRange | null {
    return this.compositionValue;
  }

  get composing(): boolean {
    return this.compositionValue !== null;
  }

  get canUndo(): boolean {
    return this.undoStack.length > 0;
  }

  get canRedo(): boolean {
    return this.redoStack.length > 0;
  }

  /**
   * The stretches of the text that are not drawn, in order; empty when
   * none are, or when the ranges were given for a text the field no
   * longer holds (a keystroke the application has not restyled yet).
   */
  get hidden(): readonly UiTextRange[] {
    return this.hiddenText === this.textValue ? this.hiddenRanges : NOTHING_HIDDEN;
  }

  /**
   * Says which stretches of `text` are not drawn. `editorFor` calls
   * this from the node's runs; the ranges only count while the field
   * holds that text.
   */
  setHidden(text: string, ranges: readonly UiTextRange[]): void {
    if (ranges !== this.hiddenRanges || text !== this.hiddenText) {
      this.hiddenRanges = ranges;
      this.hiddenText = text;
      this.visibleCache = null;
    }
  }

  /**
   * The atomic runs of the text, in order; empty when there are none, or
   * when they were given for a text the field no longer holds.
   */
  get atomic(): readonly UiTextRange[] {
    return this.atomicText === this.textValue ? this.atomicRanges : NOTHING_HIDDEN;
  }

  /** Says which stretches of `text` are atomic; they only count while the field holds that text. */
  setAtomic(text: string, ranges: readonly UiTextRange[]): void {
    this.atomicRanges = ranges;
    this.atomicText = text;
  }

  /** An offset moved out of hidden text and atomic runs, to the nearer end of each; any other offset as it is. */
  caretOffsetNear(offset: number): number {
    return outOfAtom(this.atomic, caretOffsetNear(this.hidden, offset), 0);
  }

  /** Whether no visible grapheme lies from the caret in `direction`, so a move that way can only reach the edge. */
  atVisibleEdge(direction: -1 | 1): boolean {
    const visible = this.visible();
    if (visible === null) {
      return direction < 0 ? this.focusValue === 0 : this.focusValue === this.textValue.length;
    }
    const at = visible.toVisible(this.focusValue);
    return direction < 0 ? at === 0 : at === visible.text.length;
  }

  // ---------------------------------------------------------------------------
  // Selection
  // ---------------------------------------------------------------------------

  /** Sets the selection; `focus` defaults to `anchor` (a caret). */
  select(anchor: number, focus: number = anchor): void {
    const nextAnchor = this.clampOffset(anchor);
    const nextFocus = this.clampOffset(focus);
    if (nextAnchor === this.anchorValue && nextFocus === this.focusValue) {
      return;
    }
    this.anchorValue = nextAnchor;
    this.focusValue = nextFocus;
    this.lastEdit = 'other';
    this.touch();
  }

  /** Moves the caret to `offset`, extending the selection from the anchor when asked. */
  moveTo(offset: number, extend: boolean): void {
    this.select(extend ? this.anchorValue : offset, offset);
  }

  selectAll(): void {
    this.select(0, this.textValue.length);
  }

  /**
   * Moves the caret by one unit. A collapsed selection moves from the
   * caret; a range collapses to the side it moves toward first, as
   * every editor does. 'line' is the hard line (up to a newline);
   * vertical movement is the caller's, since it needs geometry.
   */
  move(unit: EditUnit, direction: -1 | 1, extend: boolean): void {
    if (!extend && !this.collapsed && unit === 'grapheme') {
      this.select(direction < 0 ? this.start : this.end);
      return;
    }
    this.moveTo(this.offsetBy(this.focusValue, unit, direction), extend);
  }

  /** The offset one `unit` away from `from` in `direction`; see "Hidden text" and "Atomic text" above. */
  offsetBy(from: number, unit: EditUnit, direction: -1 | 1): number {
    return outOfAtom(this.atomic, this.offsetPast(from, unit, direction), direction);
  }

  /** `offsetBy`, before atomic runs are stepped over. */
  private offsetPast(from: number, unit: EditUnit, direction: -1 | 1): number {
    const visible = this.visible();
    if (visible === null || unit === 'document') {
      return offsetIn(this.textValue, from, unit, direction);
    }
    if (unit === 'line') {
      return this.caretOffsetNear(offsetIn(this.textValue, from, unit, direction));
    }
    const at = visible.toVisible(from);
    const to = offsetIn(visible.text, at, unit, direction);
    // Nothing visible that way: past the hidden text to the edge.
    // Otherwise the side of whatever is hidden there nearest the start.
    return to === at ? visible.toSource(at, direction) : visible.toSource(to, direction < 0 ? 1 : -1);
  }

  /** The text as drawn, or null when nothing in it is hidden. */
  private visible(): VisibleText | null {
    const hidden = this.hidden;
    if (hidden.length === 0) {
      return null;
    }
    if (this.visibleCache === null || this.visibleCache.source !== this.textValue) {
      this.visibleCache = new VisibleText(this.textValue, hidden);
    }
    return this.visibleCache;
  }

  /**
   * The source range a delete of one `unit` from the caret removes, in
   * a text with hidden runs: the visible stretch it crosses, without
   * the hidden text at either end of it. Null when nothing visible is
   * there to delete.
   */
  private visibleDeletion(
    visible: VisibleText,
    caret: number,
    unit: EditUnit,
    direction: -1 | 1
  ): [number, number] | null {
    const at = visible.toVisible(caret);
    let to =
      unit === 'line' || unit === 'document'
        ? visible.toVisible(offsetIn(this.textValue, caret, unit, direction))
        : offsetIn(visible.text, at, unit, direction);
    if (to === at) {
      // Already at the line's edge: one grapheme, as Cmd+Backspace on an empty line joins it.
      to = offsetIn(visible.text, at, 'grapheme', direction);
    }
    if (to === at) {
      return null;
    }
    const atoms = this.atomic;
    return direction < 0
      ? [outOfAtom(atoms, visible.toSource(to, 1), -1), visible.toSource(at, -1)]
      : [visible.toSource(at, 1), outOfAtom(atoms, visible.toSource(to, -1), 1)];
  }

  // ---------------------------------------------------------------------------
  // Editing
  // ---------------------------------------------------------------------------

  /**
   * Replaces the selection with `text` and puts the caret after it.
   * Single-grapheme insertions at the caret coalesce into one undo
   * entry with the previous one.
   */
  insertText(text: string): void {
    const start = this.start;
    const end = this.end;
    const typing = this.collapsed && text.length > 0 && text === text.slice(0, nextGraphemeEnd(text, 0));
    const coalesce = typing && this.lastEdit === 'insert' && this.lastEditEnd === start;
    this.edit(start, end, text, coalesce, 'insert');
  }

  /**
   * Deletes the selection, or one unit before the caret when nothing
   * is selected. Repeated single-grapheme deletes coalesce.
   */
  deleteBackward(unit: EditUnit = 'grapheme'): void {
    if (!this.collapsed) {
      this.edit(this.start, this.end, '', false, 'other');
      return;
    }
    const caret = this.focusValue;
    if (caret === 0) {
      return;
    }
    const visible = this.visible();
    if (visible !== null) {
      const range = this.visibleDeletion(visible, caret, unit, -1);
      if (range !== null) {
        const coalesce = unit === 'grapheme' && this.lastEdit === 'delete' && this.lastEditEnd === caret;
        this.edit(range[0], range[1], '', coalesce, 'delete');
      }
      return;
    }
    let start = this.offsetBy(caret, unit, -1);
    if (start === caret) {
      // Already at the line start: Cmd+Backspace on an empty line joins it.
      start = outOfAtom(this.atomic, previousGraphemeStart(this.textValue, caret), -1);
    }
    const coalesce = unit === 'grapheme' && this.lastEdit === 'delete' && this.lastEditEnd === caret;
    this.edit(start, caret, '', coalesce, 'delete');
  }

  /** Deletes the selection, or one unit after the caret. */
  deleteForward(unit: EditUnit = 'grapheme'): void {
    if (!this.collapsed) {
      this.edit(this.start, this.end, '', false, 'other');
      return;
    }
    const caret = this.focusValue;
    if (caret >= this.textValue.length) {
      return;
    }
    const visible = this.visible();
    if (visible !== null) {
      const range = this.visibleDeletion(visible, caret, unit, 1);
      if (range !== null) {
        this.edit(range[0], range[1], '', false, 'other');
      }
      return;
    }
    let end = this.offsetBy(caret, unit, 1);
    if (end === caret) {
      end = outOfAtom(this.atomic, nextGraphemeEnd(this.textValue, caret), 1);
    }
    this.edit(caret, end, '', false, 'other');
  }

  /** Replaces `[start, end)` with `text`; one undo entry. */
  replaceRange(start: number, end: number, text: string): void {
    const from = this.clampOffset(Math.min(start, end));
    const to = this.clampOffset(Math.max(start, end));
    this.edit(from, to, text, false, 'other');
  }

  /** Notes that the app is being told of the text as it is now. */
  tell(): void {
    this.told = [...this.told.slice(-MAX_TOLD), this.textValue];
    this.toldAt = performance.now();
  }

  /**
   * Whether a `value` is the app answering with a text the person has
   * since typed past. An app on another thread answers a moment later,
   * and taking that answer would undo what was typed meanwhile and leave
   * the caret in the wrong place for what comes next.
   */
  lateEcho(text: string): boolean {
    const late = text !== this.textValue && performance.now() - this.toldAt < ECHO_MS;
    const at = late ? this.told.lastIndexOf(text) : -1;
    this.told = at < 0 ? [] : this.told.slice(at + 1);
    return at >= 0;
  }

  /**
   * Resets the text from outside (the host's `value`). The selection
   * is kept where it still fits; the history is dropped. Equal text is
   * a no-op, which is what makes a controlled value echo harmless.
   */
  replaceText(text: string): void {
    if (text === this.textValue) {
      return;
    }
    this.textValue = text;
    this.anchorValue = this.clampOffset(this.anchorValue);
    this.focusValue = this.clampOffset(this.focusValue);
    this.compositionValue = null;
    this.compositionBase = null;
    this.undoStack = [];
    this.redoStack = [];
    this.lastEdit = 'other';
    this.touch();
  }

  // ---------------------------------------------------------------------------
  // Composition
  // ---------------------------------------------------------------------------

  /**
   * An IME started composing: the selection is what it replaces. Until
   * the commit, `updateComposition` rewrites the composing range in
   * place and the undo stack sees nothing.
   */
  beginComposition(): void {
    if (this.compositionValue !== null) {
      return;
    }
    this.compositionBase = this.snapshot();
    const start = this.start;
    const end = this.end;
    if (start !== end) {
      this.textValue = this.textValue.slice(0, start) + this.textValue.slice(end);
    }
    this.anchorValue = start;
    this.focusValue = start;
    this.compositionValue = { start, end: start };
    this.touch();
  }

  /**
   * The composition text changed; `caret` is the caret within it.
   * Without a preceding `beginComposition` one is started here.
   */
  updateComposition(text: string, caret: number = text.length): void {
    if (this.compositionValue === null) {
      this.beginComposition();
    }
    const range = this.compositionValue!;
    this.textValue = this.textValue.slice(0, range.start) + text + this.textValue.slice(range.end);
    const end = range.start + text.length;
    this.compositionValue = { start: range.start, end };
    const position = range.start + Math.max(0, Math.min(caret, text.length));
    this.anchorValue = position;
    this.focusValue = position;
    this.touch();
  }

  /**
   * The IME finished: `text` (the committed string) replaces the
   * composing range, the caret follows it and the whole composition
   * becomes one undo entry. With no composition open this is a plain
   * insertion, which is how an engine that reports the end before the
   * updates still lands the text once.
   */
  commitComposition(text: string): void {
    if (this.compositionValue === null) {
      this.insertText(text);
      this.lastEdit = 'other';
      return;
    }
    const range = this.compositionValue;
    const base = this.compositionBase;
    this.textValue = this.textValue.slice(0, range.start) + text + this.textValue.slice(range.end);
    const caret = range.start + text.length;
    this.anchorValue = caret;
    this.focusValue = caret;
    this.compositionValue = null;
    this.compositionBase = null;
    if (base !== null && base.text !== this.textValue) {
      this.pushUndo(base);
    }
    this.lastEdit = 'other';
    this.touch();
  }

  /** The IME abandoned the composition: the text is as it was before it. */
  cancelComposition(): void {
    if (this.compositionValue === null) {
      return;
    }
    const base = this.compositionBase!;
    this.textValue = base.text;
    this.anchorValue = base.anchor;
    this.focusValue = base.focus;
    this.compositionValue = null;
    this.compositionBase = null;
    this.touch();
  }

  // ---------------------------------------------------------------------------
  // History
  // ---------------------------------------------------------------------------

  undo(): boolean {
    const entry = this.undoStack.pop();
    if (entry === undefined) {
      return false;
    }
    this.redoStack.push(this.snapshot());
    this.restore(entry);
    return true;
  }

  redo(): boolean {
    const entry = this.redoStack.pop();
    if (entry === undefined) {
      return false;
    }
    this.undoStack.push(this.snapshot());
    this.restore(entry);
    return true;
  }

  /** Ends the current typing run: the next insertion starts a new undo entry. */
  breakUndoGroup(): void {
    this.lastEdit = 'other';
  }

  // ---------------------------------------------------------------------------
  // Internals
  // ---------------------------------------------------------------------------

  private edit(start: number, end: number, text: string, coalesce: boolean, kind: EditKind): void {
    if (this.compositionValue !== null) {
      // An edit under an open composition ends it as committed.
      this.commitComposition(this.textValue.slice(this.compositionValue.start, this.compositionValue.end));
    }
    if (start === end && text.length === 0) {
      return;
    }
    if (!coalesce) {
      this.pushUndo(this.snapshot());
    }
    this.redoStack = [];
    this.textValue = this.textValue.slice(0, start) + text + this.textValue.slice(end);
    const caret = start + text.length;
    this.anchorValue = caret;
    this.focusValue = caret;
    this.lastEdit = kind;
    this.lastEditEnd = caret;
    this.touch();
  }

  private pushUndo(entry: Snapshot): void {
    this.undoStack.push(entry);
    if (this.undoStack.length > MAX_UNDO) {
      this.undoStack.shift();
    }
  }

  private restore(entry: Snapshot): void {
    this.textValue = entry.text;
    this.anchorValue = this.clampOffset(entry.anchor);
    this.focusValue = this.clampOffset(entry.focus);
    this.compositionValue = null;
    this.compositionBase = null;
    this.lastEdit = 'other';
    this.touch();
  }

  private snapshot(): Snapshot {
    return { text: this.textValue, anchor: this.anchorValue, focus: this.focusValue };
  }

  private clampOffset(offset: number): number {
    return Math.max(0, Math.min(this.textValue.length, Math.floor(offset)));
  }

  private touch(): void {
    this.version++;
  }
}

/** The offset one `unit` away from `from` in `direction`, in a text with nothing hidden. */
function offsetIn(text: string, from: number, unit: EditUnit, direction: -1 | 1): number {
  switch (unit) {
    case 'grapheme':
      return direction < 0 ? previousGraphemeStart(text, from) : nextGraphemeEnd(text, from);
    case 'word':
      return direction < 0 ? previousWordStart(text, from) : nextWordEnd(text, from);
    case 'line':
      return direction < 0 ? lineStartAt(text, from) : lineEndAt(text, from);
    case 'document':
      return direction < 0 ? 0 : text.length;
  }
}

import { DirtyFlags } from '../graph/DirtyFlags';
import type { UiNode } from '../graph/UiNode';
import { UiProperties, type UiInputMode } from '../properties/UiProperty';
import { resolveProperty } from '../properties/UiPropertyResolver';
import type { LayoutBox } from '../layout/LayoutTypes';
import type { LayoutRecord } from '../layout/LayoutRecord';
import type { TextMeasurer } from '../layout/TextMeasurer';
import { createPaintState, resolvePaintState, type PaintTextSpan } from '../rendering/PaintState';
import { buildFontString } from '../rendering/TextRenderer';
import { EditableLayout } from '../editing/EditableLayout';
import type { EditableTextModel, EditUnit } from '../editing/EditableTextModel';
import { commandForKey, detectEditingPlatform, type EditCommand, type EditingPlatform } from '../editing/EditingKeymap';
import { lineStartAt, lineEndAt } from '../editing/TextBoundaries';
import { visibleWordRange } from '../editing/HiddenText';
import { widenToAtoms } from '../editing/AtomicText';
import {
  editorFor,
  isEditableNode,
  isMultiline,
  isReadOnly,
  isSecret,
  maskText,
  nextCaretToggle
} from '../editing/UiEditable';
import { textInputOf } from '../editing/UiTextInput';
import {
  adjacentField,
  comparePositions,
  edgeField,
  editingGroupOf,
  type UiEditingGroup,
  type UiTextPosition
} from '../editing/UiEditingGroup';
import { clearSelectionRange, selectionRangeOf, setSelectionRange } from '../selection/UiSelectable';
import type { CaretRect } from '../editing/TextGeometry';
import type { UiInputDispatcher } from './UiInputDispatcher';
import type { UiFocusManager } from './UiFocusManager';
import { isNodeFocusable } from './UiInteraction';
import {
  UiBeforeInputEvent,
  UiCompositionEvent,
  UiEventType,
  UiPasteEvent,
  UiSelectionChangeEvent,
  UiTextChangeEvent,
  type UiKeyModifiers,
  type UiReplacedRange
} from './UiInputEvent';

/**
 * What the controller needs from the runtime around it: geometry,
 * measurement, and the two things it cannot do itself — mark a node
 * dirty and scroll a rectangle into view.
 */
export interface EditingHost {
  recordFor(node: UiNode): LayoutRecord | undefined;
  /**
   * Where the node is seen, scroll offsets applied, in layout units: to
   * carry a caret's column from one field into the next.
   */
  visibleBox(node: UiNode): LayoutBox;
  /**
   * Where the node, or `part` of it in its own coordinates, is drawn on
   * the canvas: `LayoutEngine.screenBox`. What a pointer position is
   * compared with, and where the shell's caret rectangle goes. A host
   * without it is taken to have no transforms, and `visibleBox` stands
   * in.
   */
  screenBox?(node: UiNode, part?: LayoutBox): LayoutBox;
  /** A layout-root point in the node's own coordinates. */
  toLocal(node: UiNode, x: number, y: number): { x: number; y: number };
  readonly measurer: TextMeasurer;
  markDirty(node: UiNode, flags: DirtyFlags): void;
  /** Scrolls ancestors so a node-local box is visible. */
  reveal(node: UiNode, box: LayoutBox): void;
  now(): number;
}

/** One face of a declared font, for the page to load as well; see `EditingLook.faces`. */
export interface EditingLookFace {
  readonly family: string;
  /** An absolute URL, or the font's bytes. */
  readonly source: string | ArrayBuffer;
  /** CSS `@font-face` descriptors, as `FontFace` takes them. */
  readonly descriptors: Readonly<Record<string, string>>;
}

/**
 * How the focused field's text lies on the canvas, for a shell to lay
 * the same text over it, line for line: how the browser's own spelling
 * marks come to be under the words (`EditingProxy`).
 */
export interface EditingLook {
  /** The field, which another one's text is not a change of. */
  readonly field: string;
  /** The top-left corner of the first line, in canvas pixels, and the field's pixels to the canvas's. */
  readonly x: number;
  readonly y: number;
  readonly scale: number;
  /** The width the lines wrap at and the height of them all, in the field's own pixels. */
  readonly width: number;
  readonly height: number;
  readonly lineHeight: number;
  /** A CSS font shorthand, in the field's own pixels like the lengths below. */
  readonly font: string;
  readonly fontStretch: string;
  readonly fontKerning: string;
  readonly letterSpacing: number;
  readonly wordSpacing: number;
  /** In spaces, as CSS `tab-size`. */
  readonly tabSize: number;
  readonly textAlign: 'start' | 'end' | 'left' | 'center' | 'right' | 'justify';
  readonly textWrap: 'word' | 'none' | 'char' | 'break-word' | 'anywhere';
  /** The part of the canvas the field shows in, and the boxes drawn over it, in canvas pixels. */
  readonly clip: LayoutBox;
  readonly cuts: readonly LayoutBox[];
  readonly opacity: number;
  /** Faces `font` names that the page has not been told of yet, when the canvas is drawn in another thread. */
  readonly faces?: readonly EditingLookFace[];
}

/** The part of an `EditingLook` the field's own layout says; the host adds what covers it. */
export type EditingTextLook = Omit<EditingLook, 'clip' | 'cuts' | 'opacity' | 'faces'> & {
  /** The font's family as the field names it. */
  readonly family: string;
  readonly tabular: boolean;
};

/**
 * What a shell mirrors while an editable has focus: its text and
 * selection (so native copy, cut and IME context are right) and where
 * the caret is on the canvas (so the IME candidate window opens there).
 */
export interface EditingState {
  readonly text: string;
  readonly selectionStart: number;
  readonly selectionEnd: number;
  /** Which end the caret is at; forward when left out. See `UiTextInputState.selectionDirection`. */
  readonly selectionDirection?: 'forward' | 'backward';
  /** Caret box in canvas (layout root) pixels. */
  readonly caret: LayoutBox;
  readonly multiline: boolean;
  readonly composing: boolean;
  /**
   * What a copy or a cut takes, when it is not the selected part of
   * `text`; from a `textInput` surface (`UiTextInputState.clipboard`).
   */
  readonly clipboard?: string;
  /**
   * The selection as HTML, which a copy puts on the clipboard beside
   * the text, when the field's editing group gives some (see
   * `UiEditingGroup.copyHtml`). Absent otherwise.
   */
  readonly html?: string;
  /**
   * A secret field (`UiProperties.secret`). `text` is then its mask,
   * not its value, so the value never leaves the runtime; `clipboard`
   * is empty, so a copy or a cut takes nothing. A shell edits it
   * through a password input, which is what tells the platform not to
   * learn, correct or read out what is typed.
   */
  readonly secret?: true;
  /** The keyboard a phone should show (`UiProperties.inputMode`); the full one when absent. */
  readonly inputMode?: UiInputMode;
  /** The field asked for spellchecking (`UiProperties.spellCheck`). Never set on a secret field. */
  readonly spellCheck?: true;
  /**
   * How the text lies on the canvas, for a field that asked for
   * spellchecking, where the browser could lay it out the same way
   * (see `UiEditingController.look`).
   */
  readonly look?: EditingLook;
  /**
   * The field's language (`UiProperties.lang`, inherited), as a BCP 47
   * tag; absent for the page's. The spellchecker checks against it and
   * an input method may switch to it.
   */
  readonly lang?: string;
  /** The field's direction (`UiProperties.textDirection`, inherited); left to right when absent. */
  readonly dir?: 'ltr' | 'rtl';
}

export interface EditingControllerOptions {
  /** Keyboard conventions; detected from the user agent by default. */
  platform?: EditingPlatform;
}

/** How long two presses may be apart and still count as a double click. */
const MULTI_CLICK_MS = 500;
const MULTI_CLICK_SLOP = 4;
/** Room kept around the caret when scrolling it into view. */
const CARET_REVEAL_PADDING = 4;

/**
 * Editing behaviour for EditableText nodes.
 *
 * The keyboard and pointer controllers call in here as their default
 * behaviour for an editable target — after the app's listeners have
 * run and only when none of them called preventDefault() — and the
 * host feeds it the shell's text input: `beforeinput` edits,
 * composition, paste. The model on the node is the single source of
 * truth; this class turns intents into model changes, marks the node
 * dirty so layout and paint follow, reports the change through an
 * `input` event, and keeps the caret in view.
 *
 * Text arrives one of two ways. A shell with an editing proxy sends
 * `beforeinput`, where the browser has already resolved the IME, dead
 * keys and the keyboard layout; then printable key presses are not
 * text and `textFromKeys` is off. Without a proxy — tests, a bare
 * runtime — printable keys become insertions.
 */
export class UiEditingController {
  /** Insert printable key presses as text; off when a shell delivers text through beforeinput. */
  textFromKeys = true;

  private readonly platform: EditingPlatform;
  private readonly paint = createPaintState();
  private focusedEditable: UiNode | null = null;
  /**
   * The focused `textInput` surface, which keeps its own text: input is
   * dispatched to it as events rather than applied here. See `UiTextInput`.
   */
  private surface: UiNode | null = null;
  /** The surface's open composition's text, or null while none is open. */
  private surfaceComposition: string | null = null;
  /** The last key was cancelled, so the text that follows it is dropped. See `noteKey`. */
  private textCancelled = false;
  private visible = true;
  /** x the current run of vertical moves keeps returning to. */
  private verticalGoalX: number | undefined = undefined;
  private dragging: UiNode | null = null;
  private lastPress: { node: UiNode; x: number; y: number; at: number; count: number } | null = null;
  private compositionOpen = false;
  /**
   * The text as it was when the composition began. A commit is reported
   * against this, not against the text with the composition in it,
   * which already holds what is committed whenever the person picks
   * the candidate on screen: compared with that, a commit changed
   * nothing and the application never heard about the text.
   */
  private compositionBase: string | null = null;
  /**
   * A selection across the fields of an editing group, while it spans
   * more than one; null while the selection is one field's own. `lit`
   * is every field drawing part of it. See `UiEditingGroup`.
   */
  private span: {
    readonly root: UiNode;
    readonly group: UiEditingGroup;
    readonly anchor: UiTextPosition;
    readonly focus: UiTextPosition;
    readonly lit: readonly UiNode[];
  } | null = null;
  /**
   * What the group last made of a selection for the clipboard, kept
   * while the selection and the texts it covers stay the same: the
   * state is asked for every frame, and serializing a long selection
   * every frame would cost more than the frame.
   */
  private copied: {
    readonly key: readonly unknown[];
    readonly text: string;
    readonly html: string | undefined;
  } | null = null;
  /** Set while the span moves focus to the field its focus end is in, so that move does not end it. */
  private spanFocusing = false;
  /**
   * The field focus left for the one just pressed. A press focuses its
   * field before this controller hears of it, so a Shift and press in a
   * new field needs to know where the selection was anchored.
   */
  private pressedFrom: UiNode | null = null;

  constructor(
    private readonly host: EditingHost,
    private readonly dispatcher: UiInputDispatcher,
    private readonly focus: UiFocusManager,
    options: EditingControllerOptions = {}
  ) {
    this.platform = options.platform ?? detectEditingPlatform();
    this.focus.onFocusChange(node => this.handleFocusChange(node));
  }

  /** The editable that holds focus, or null. */
  get focused(): UiNode | null {
    return this.focusedEditable;
  }

  /** The `textInput` surface that holds focus, or null. */
  get focusedSurface(): UiNode | null {
    return this.surface;
  }

  /**
   * Each key down says whether a listener cancelled it, and each key up
   * that it is over. A cancelled key's text, which the shell's proxy
   * sends after it whatever happened (it cannot wait for the worker's
   * answer), is dropped when it arrives, as a browser drops the text of
   * a keydown whose default was prevented.
   */
  noteKey(cancelled: boolean): void {
    this.textCancelled = cancelled;
  }

  /** Whether the pointer controller should hand presses on the node to this controller. */
  isEditable(node: UiNode): boolean {
    return isEditableNode(node);
  }

  // ---------------------------------------------------------------------------
  // Keyboard
  // ---------------------------------------------------------------------------

  /**
   * Default keyboard behaviour for the focused editable. Returns true
   * when the key was an editing command, so the caller can mark the
   * event handled.
   */
  /** `textFromKeys` overrides the controller's own setting for this one key; see `UiKeyboardController.keyDown`. */
  handleKey(node: UiNode, key: string, modifiers: UiKeyModifiers, textFromKeys = this.textFromKeys): boolean {
    if (!isEditableNode(node)) {
      return false;
    }
    const command = commandForKey(key, modifiers, this.platform, textFromKeys);
    if (command === null) {
      return false;
    }
    return this.execute(node, command);
  }

  private execute(node: UiNode, keyed: EditCommand): boolean {
    const model = editorFor(node);
    const readOnly = isReadOnly(node);
    const command =
      (keyed.kind === 'move' || keyed.kind === 'delete') && keyed.unit === 'word'
        ? { ...keyed, unit: secretWordUnit(node) }
        : keyed;
    switch (command.kind) {
      case 'move':
        if (this.span !== null && !command.extend) {
          // A plain arrow over a selection lands on the side it points to.
          this.collapseSpan(command.direction);
          return true;
        }
        this.move(node, model, command.unit, command.direction, command.extend);
        return true;
      case 'delete':
        if (readOnly) {
          return true;
        }
        return this.applyEdit(node, model, deleteInputType(command.unit, command.direction), null, () => {
          if (command.direction < 0) {
            model.deleteBackward(command.unit);
          } else {
            model.deleteForward(command.unit);
          }
        });
      case 'newline':
        if (!isMultiline(node)) {
          // Enter in a single-line field is the app's (submit), not ours.
          return false;
        }
        if (readOnly) {
          return true;
        }
        return this.applyEdit(node, model, 'insertLineBreak', '\n', () => model.insertText('\n'));
      case 'insert':
        if (readOnly) {
          return true;
        }
        return this.applyEdit(node, model, 'insertText', command.text, () => model.insertText(command.text));
      case 'selectAll': {
        // Inside a group, everything in it, as select all in a document.
        const owner = editingGroupOf(node);
        const first = owner === null ? null : edgeField(owner.root, 1);
        const last = owner === null ? null : edgeField(owner.root, -1);
        if (owner !== null && first !== null && last !== null && first !== last) {
          this.setSpan(owner, { node: first, offset: 0 }, { node: last, offset: editorFor(last).text.length });
          return true;
        }
        model.selectAll();
        this.afterSelectionChange(node, model);
        return true;
      }
      case 'undo':
        this.clearSpan();
        if (readOnly) {
          return true;
        }
        this.history(node, model, 'historyUndo', () => model.undo());
        return true;
      case 'redo':
        this.clearSpan();
        if (readOnly) {
          return true;
        }
        this.history(node, model, 'historyRedo', () => model.redo());
        return true;
    }
  }

  private move(
    node: UiNode,
    model: EditableTextModel,
    unit: EditUnit | 'vertical',
    direction: -1 | 1,
    extend: boolean
  ): void {
    const owner = editingGroupOf(node);
    if (owner !== null && this.leavesField(node, model, unit, direction, extend)) {
      const next = adjacentField(owner.root, node, direction);
      if (next !== null) {
        // Off the edge of one field and into the next, as in a document:
        // up and down keep the column, left and right take the near end.
        const goal = this.verticalGoalX ?? this.layoutOf(node).caretRect(model.focus).x;
        const from = this.host.visibleBox(node).x;
        const to = this.host.visibleBox(next).x;
        const target = { node: next, offset: this.entryOffset(next, direction, unit, goal + from - to) };
        const keepGoal = unit === 'vertical' ? goal + from - to : undefined;
        if (extend) {
          this.setSpan(owner, this.span?.anchor ?? { node, offset: model.anchor }, target, keepGoal);
        } else {
          this.clearSpan();
          const entered = editorFor(next);
          entered.select(target.offset);
          this.focusField(next);
          this.verticalGoalX = keepGoal;
          this.afterSelectionChange(next, entered, keepGoal !== undefined);
        }
        return;
      }
    }
    this.moveInField(node, model, unit, direction, extend);
    if (extend && owner !== null && this.span !== null) {
      this.setSpan(owner, this.span.anchor, { node, offset: model.focus });
    }
  }

  /** Whether a move would go past the edge of a field, rather than somewhere in it. */
  private leavesField(
    node: UiNode,
    model: EditableTextModel,
    unit: EditUnit | 'vertical',
    direction: -1 | 1,
    extend: boolean
  ): boolean {
    if (!extend && !model.collapsed) {
      // A plain arrow over a selection collapses it first.
      return false;
    }
    if (unit === 'vertical') {
      return this.layoutOf(node).verticalMove(model.focus, direction, this.verticalGoalX) === null;
    }
    if (unit === 'grapheme' || unit === 'word') {
      // Hidden text at the field's edge is not somewhere to stop on the
      // way to the next one: past the last visible character is the edge.
      return model.atVisibleEdge(direction);
    }
    return false;
  }

  /** Where a selection extended into a field from the one before or after it lands. */
  private entryOffset(node: UiNode, direction: -1 | 1, unit: EditUnit | 'vertical', x: number): number {
    const text = editorFor(node).text;
    if (unit !== 'vertical') {
      return direction > 0 ? 0 : text.length;
    }
    // Up or down keeps the column, on the first or last line.
    const layout = this.layoutOf(node);
    const line = layout.lines[direction > 0 ? 0 : layout.lines.length - 1];
    return line === undefined ? (direction > 0 ? 0 : text.length) : layout.offsetAt(x, line.y + line.height / 2);
  }

  private moveInField(
    node: UiNode,
    model: EditableTextModel,
    unit: EditUnit | 'vertical',
    direction: -1 | 1,
    extend: boolean
  ): void {
    if (unit === 'vertical') {
      const layout = this.layoutOf(node);
      const target = layout.verticalMove(model.focus, direction, this.verticalGoalX);
      if (target === null) {
        // Off the first or last line: the caret goes to the text's edge.
        model.moveTo(direction < 0 ? 0 : model.text.length, extend);
        this.verticalGoalX = undefined;
      } else {
        model.moveTo(target.offset, extend);
        this.verticalGoalX = target.x;
      }
      this.afterSelectionChange(node, model, true);
      return;
    }
    if (unit === 'line') {
      // Home/End are the visual line, which needs the layout; the
      // model's 'line' is the hard line.
      const layout = this.layoutOf(node);
      const caret = layout.caretRect(model.focus);
      const line = layout.lines[caret.line];
      const hard = direction < 0 ? lineStartAt(model.text, model.focus) : lineEndAt(model.text, model.focus);
      const visual = direction < 0 ? line.start : line.end;
      // A line may wrap inside hidden text; the caret stops at its end.
      model.moveTo(model.caretOffsetNear(direction < 0 ? Math.max(hard, visual) : Math.min(hard, visual)), extend);
      this.afterSelectionChange(node, model);
      return;
    }
    model.move(unit, direction, extend);
    this.afterSelectionChange(node, model);
  }

  // ---------------------------------------------------------------------------
  // Text input from the shell
  // ---------------------------------------------------------------------------

  /**
   * A `beforeinput` from the shell's editing proxy, in the DOM's
   * vocabulary. Returns true when it was applied to the focused
   * editable. Composition types are not handled here: the composition
   * methods carry them, and an engine that fires both must not insert
   * twice.
   *
   * `replaces` is the range the browser chose for the edit, when it is
   * not the selection.
   */
  beforeInput(inputType: string, data: string | null, replaces: UiReplacedRange | null = null): boolean {
    if (this.textCancelled && inputType.startsWith('insert')) {
      this.textCancelled = false;
      return true;
    }
    if (replaces !== null) {
      return this.replaceInPlace(inputType, data ?? '', replaces);
    }
    if (this.surface !== null) {
      this.toSurface(new UiBeforeInputEvent(inputType, data));
      return true;
    }
    const node = this.focusedEditable;
    if (node === null) {
      return false;
    }
    const model = editorFor(node);
    const readOnly = isReadOnly(node);
    switch (inputType) {
      case 'insertText':
      case 'insertReplacementText':
      case 'insertFromDrop':
      case 'insertFromYank':
        if (data === null || data.length === 0) {
          return false;
        }
        return readOnly || this.insert(node, model, inputType, data);
      case 'insertFromPaste':
        return readOnly || (data !== null && this.insert(node, model, inputType, data));
      case 'insertLineBreak':
      case 'insertParagraph':
        if (!isMultiline(node)) {
          return false;
        }
        return readOnly || this.applyEdit(node, model, inputType, '\n', () => model.insertText('\n'));
      case 'deleteContentBackward':
      case 'deleteWordBackward':
      case 'deleteSoftLineBackward':
      case 'deleteHardLineBackward':
      case 'deleteContentForward':
      case 'deleteWordForward':
      case 'deleteSoftLineForward':
      case 'deleteHardLineForward':
      case 'deleteContent':
      case 'deleteByCut':
      case 'deleteByDrag': {
        if (readOnly) {
          return true;
        }
        if (inputType === 'deleteByCut' && isSecret(node)) {
          // A cut that copied nothing (see `state`) must not delete
          // either: the text would be gone and on no clipboard.
          return true;
        }
        const unit: EditUnit = /Word/.test(inputType)
          ? secretWordUnit(node)
          : /Line/.test(inputType)
            ? 'line'
            : 'grapheme';
        const forward = /Forward/.test(inputType);
        return this.applyEdit(node, model, inputType, null, () => {
          if (inputType === 'deleteContent' || inputType === 'deleteByCut' || inputType === 'deleteByDrag') {
            model.replaceRange(model.start, model.end, '');
          } else if (forward) {
            model.deleteForward(unit);
          } else {
            model.deleteBackward(unit);
          }
        });
      }
      case 'historyUndo':
        this.clearSpan();
        return readOnly || this.history(node, model, inputType, () => model.undo());
      case 'historyRedo':
        this.clearSpan();
        return readOnly || this.history(node, model, inputType, () => model.redo());
      default:
        return false;
    }
  }

  /**
   * An autocorrection or a spelling suggestion, or a phone's delete of
   * more than one character (with no `text`): one word replaced where
   * it stands, with the caret left where the person has it. Dropped when
   * the text there is no longer what was corrected, or is part of an
   * atomic run, since a correction lost costs less than one put in the
   * wrong place.
   */
  private replaceInPlace(inputType: string, text: string, replaces: UiReplacedRange): boolean {
    let { start, end } = replaces;
    const deletes = inputType.startsWith('delete');
    const surface = this.surface;
    if (surface !== null) {
      if (textInputOf(surface)?.().text.slice(start, end) === replaces.text) {
        this.toSurface(new UiBeforeInputEvent(inputType, deletes ? null : text, null, replaces));
      }
      return true;
    }
    const node = this.focusedEditable;
    if (node === null) {
      return false;
    }
    const model = editorFor(node);
    const shown = isSecret(node) ? maskText(model.text) : model.text;
    if (isReadOnly(node) || this.span !== null || shown.slice(start, end) !== replaces.text) {
      return true;
    }
    if (deletes) {
      // A phone's held Backspace takes words: an atomic run goes whole, as with any other delete.
      [start, end] = widenToAtoms(model.atomic, start, end);
    } else if (model.atomic.some(atom => atom.start < end && atom.end > start)) {
      return true;
    }
    const data = isMultiline(node) ? text : text.replace(/\r\n|\r|\n/g, ' ');
    const moved = (offset: number): number =>
      offset <= start ? offset : offset < end ? start + data.length : offset + data.length - (end - start);
    const anchor = moved(model.anchor);
    const focus = moved(model.focus);
    return this.applyEdit(
      node,
      model,
      inputType,
      deletes ? null : data,
      () => {
        model.replaceRange(start, end, data);
        model.select(anchor, focus);
      },
      null,
      replaces
    );
  }

  /**
   * The platform moved the caret or the selection in the shell's element
   * by itself, with no key: a phone's space bar slid along, its text
   * tools. Offsets are into the text the shell mirrors. Nothing moves
   * during a composition, whose caret is the IME's, or while a selection
   * spans fields, whose mirrored text is none of theirs.
   */
  moveSelection(start: number, end: number): void {
    const { surface } = this;
    if (surface !== null) {
      if (this.surfaceComposition === null) {
        textInputOf(surface)?.().select?.(start, end);
      }
      return;
    }
    const node = this.focusedEditable;
    if (node === null || this.span !== null) {
      return;
    }
    const model = editorFor(node);
    if (model.composing) {
      return;
    }
    model.select(model.caretOffsetNear(start), model.caretOffsetNear(end));
    this.afterSelectionChange(node, model);
  }

  /** Inserts text at the selection of the focused editable, as typing would. */
  insertText(text: string): boolean {
    if (this.surface !== null) {
      this.toSurface(new UiBeforeInputEvent('insertText', text));
      return true;
    }
    const node = this.focusedEditable;
    if (node === null || isReadOnly(node)) {
      return false;
    }
    return this.insert(node, editorFor(node), 'insertText', text);
  }

  /**
   * Replaces the focused editable's whole text, as an assistive
   * technology's "set value" does.
   *
   * `insertReplacementText` is the DOM's own input type for this, so an
   * `onBeforeInput` that vets edits sees the same vocabulary it sees
   * for typing, and an app that rejects the edit rejects this one too.
   * Selecting everything first is what makes it one undo step and one
   * `onInput` rather than a delete and an insert.
   */
  replaceText(text: string): boolean {
    const node = this.focusedEditable;
    if (node === null || isReadOnly(node)) {
      return false;
    }
    const model = editorFor(node);
    model.selectAll();
    return this.insert(node, model, 'insertReplacementText', text);
  }

  /**
   * Pastes text: newlines are kept in a multiline field and become
   * spaces in a single-line one.
   *
   * With nothing editable focused the text is offered to whatever is,
   * as a `Paste` event, instead of being dropped. That is the case a
   * grid needs: it owns a rectangle of cells, a block of tab-separated
   * text means something to it that it means to nothing else, and
   * before this there was no way for it to hear about one at all.
   */
  paste(text: string, html: string | null = null): boolean {
    const node = this.focusedEditable;
    if (node === null || isReadOnly(node)) {
      return this.offerPaste(text, html);
    }
    return this.insert(node, editorFor(node), 'insertFromPaste', text, html);
  }

  private offerPaste(text: string, html: string | null): boolean {
    const target = this.focus.focusedNode;
    if (target === null) {
      return false;
    }
    const event = new UiPasteEvent(text, html);
    this.dispatcher.dispatch(event, target);
    return event.defaultPrevented;
  }

  private insert(
    node: UiNode,
    model: EditableTextModel,
    inputType: string,
    text: string,
    html: string | null = null
  ): boolean {
    const data = isMultiline(node) ? text : text.replace(/\r\n|\r|\n/g, ' ');
    return this.applyEdit(node, model, inputType, data, () => model.insertText(data), html);
  }

  // ---------------------------------------------------------------------------
  // Composition
  // ---------------------------------------------------------------------------

  compositionStart(): void {
    if (this.surface !== null) {
      this.surfaceComposition = '';
      this.toSurface(new UiCompositionEvent(UiEventType.CompositionStart));
      return;
    }
    if (this.span !== null) {
      // Composing over a selection replaces it, as typing does.
      this.spanEdit('deleteContent', null);
    }
    const node = this.focusedEditable;
    if (node === null || isReadOnly(node)) {
      return;
    }
    const model = editorFor(node);
    this.compositionBase = model.text;
    model.beginComposition();
    this.compositionOpen = true;
    this.afterTextChange(node, model, false);
  }

  /** The composition text so far and the caret within it. */
  compositionUpdate(text: string, caret: number = text.length): void {
    if (this.surface !== null) {
      if (this.surfaceComposition === null) {
        // An update with no start: some engines skip it after a commit
        // that continues straight into the next composition.
        this.toSurface(new UiCompositionEvent(UiEventType.CompositionStart));
      }
      this.surfaceComposition = text;
      this.toSurface(new UiCompositionEvent(UiEventType.CompositionUpdate, text, caret));
      return;
    }
    const node = this.focusedEditable;
    if (node === null || isReadOnly(node)) {
      return;
    }
    const model = editorFor(node);
    model.updateComposition(text, caret);
    this.compositionOpen = true;
    this.afterTextChange(node, model, false);
  }

  /** The IME committed `text` (possibly empty: the composition was cancelled). */
  compositionEnd(text: string): void {
    if (this.surface !== null) {
      this.surfaceComposition = null;
      this.toSurface(new UiCompositionEvent(UiEventType.CompositionEnd, text));
      return;
    }
    const node = this.focusedEditable;
    this.compositionOpen = false;
    if (node === null || isReadOnly(node)) {
      return;
    }
    const model = editorFor(node);
    const data = isMultiline(node) ? text : text.replace(/\r\n|\r|\n/g, ' ');
    const before = this.compositionBase ?? model.text;
    this.compositionBase = null;
    model.commitComposition(data);
    this.afterTextChange(node, model, before !== model.text);
  }

  // ---------------------------------------------------------------------------
  // Pointer
  // ---------------------------------------------------------------------------

  /**
   * A press on an editable places the caret (Shift extends the
   * selection to it); a second press within the double-click window
   * selects the word, a third the line. Dragging afterwards extends the
   * selection from the anchor.
   */
  /**
   * The field a press belongs to that landed inside an editing group
   * but on none of its fields: in the padding round the fields, the gap
   * between two of them, or the plain structure a field sits in (a list
   * item's bullet). The nearest field, by height, as a document puts the
   * caret on the nearest line. Null for a press outside any group, and
   * for one on something that answers presses itself, such as a task's
   * checkbox: `handlesPress` says which nodes do.
   */
  fieldNear(target: UiNode, y: number, handlesPress: (node: UiNode) => boolean): UiNode | null {
    let root: UiNode | null = null;
    for (let node: UiNode | null = target; node !== null; node = node.parent) {
      if (isEditableNode(node) || isNodeFocusable(node) || handlesPress(node)) {
        return null;
      }
      const group = node.properties.get('editingGroup') as UiEditingGroup | null | undefined;
      if (group !== undefined && group !== null) {
        root = node;
        break;
      }
    }
    if (root === null) {
      return null;
    }
    // Walked from a field near the press, so a press costs the fields
    // between, not the whole group: the focused field when it's in this
    // group, else the next one after the press in document order.
    const focused = this.focusedEditable;
    let current =
      focused !== null && editingGroupOf(focused)?.root === root
        ? focused
        : (adjacentField(root, target, 1) ?? edgeField(root, -1));
    if (current === null) {
      return null;
    }
    // The pointer is in canvas space, so the fields are measured where
    // they are drawn; under a zoomed parent their records are elsewhere.
    const distance = (node: UiNode): number => {
      const box = this.drawnBox(node);
      return y < box.y ? box.y - y : y > box.y + box.height ? y - box.y - box.height : 0;
    };
    for (;;) {
      const here = distance(current);
      if (here === 0) {
        return current;
      }
      const box = this.drawnBox(current);
      const next = adjacentField(root, current, y < box.y ? -1 : 1);
      // A tie stays put, so two fields the same distance away can't
      // hand the press back and forth.
      if (next === null || distance(next) >= here) {
        return current;
      }
      current = next;
    }
  }

  /**
   * The offset under a point in a field, by its layout as it stands. The
   * pointer controller asks this before a press moves focus, and hands
   * the answer to `pointerDown`; see there.
   */
  offsetAt(node: UiNode, x: number, y: number): number {
    const local = this.host.toLocal(node, x, y);
    return this.layoutOf(node).offsetAt(local.x, local.y);
  }

  /**
   * Whether `offset` in a field is inside what is selected there now. A
   * finger pressed on a selection may be about to hold, for the menu
   * that copies it, so the pointer controller leaves the selection until
   * the finger is seen to do something else.
   */
  isSelected(node: UiNode, offset: number): boolean {
    const range =
      this.span !== null ? selectionRangeOf(node) : node === this.focusedEditable ? editorFor(node) : undefined;
    return range !== undefined && range.start < range.end && offset >= range.start && offset <= range.end;
  }

  /**
   * `pressedAt` is the offset the press landed on, found before focus
   * moved. A field may change how it is drawn when it takes focus (its
   * runs show text they hid), and from then on its geometry is not the
   * one the person pressed on. Without it, the offset is found here.
   */
  pointerDown(node: UiNode, x: number, y: number, modifiers: UiKeyModifiers, pressedAt?: number): void {
    if (!isEditableNode(node)) {
      return;
    }
    const model = editorFor(node);
    const offset = Math.min(pressedAt ?? this.offsetAt(node, x, y), model.text.length);
    const pressedFrom = this.pressedFrom;
    this.pressedFrom = null;
    if (modifiers.shift) {
      // Shift and a press in another field of the same group extends
      // the selection there from wherever it was anchored.
      const owner = editingGroupOf(node);
      const from =
        this.span?.anchor ?? this.anchorIn(owner, this.focusedEditable === node ? pressedFrom : this.focusedEditable);
      if (owner !== null && from !== null && (this.span !== null || from.node !== node)) {
        this.dragging = node;
        this.setSpan(owner, from, { node, offset });
        return;
      }
    }
    this.clearSpan();
    const now = this.host.now();
    const last = this.lastPress;
    // Shift+press extends the selection whatever came before it, and
    // does not count toward a double click.
    const count =
      !modifiers.shift &&
      last !== null &&
      last.node === node &&
      now - last.at <= MULTI_CLICK_MS &&
      Math.abs(last.x - x) <= MULTI_CLICK_SLOP &&
      Math.abs(last.y - y) <= MULTI_CLICK_SLOP
        ? last.count + 1
        : 1;
    this.lastPress = { node, x, y, at: now, count };
    this.dragging = node;

    if (modifiers.shift) {
      model.moveTo(offset, true);
    } else if (count === 2 && isSecret(node)) {
      // Where the words are is part of what is hidden: a double click
      // selects everything, as a password input's does.
      model.selectAll();
    } else if (count === 2) {
      const word = visibleWordRange(model.text, model.hidden, offset);
      // A word that runs into an atomic run takes all of it, never part.
      const [start, end] = widenToAtoms(model.atomic, word.start, word.end);
      model.select(start, end);
    } else if (count >= 3) {
      model.select(lineStartAt(model.text, offset), lineEndAt(model.text, offset));
    } else {
      model.select(offset);
    }
    model.breakUndoGroup();
    this.afterSelectionChange(node, model);
  }

  pointerMove(node: UiNode, x: number, y: number): void {
    if (this.dragging !== node) {
      return;
    }
    const owner = editingGroupOf(node);
    if (owner !== null) {
      // A drag can leave the field it started in for another in the group.
      const from = this.span?.focus.node ?? node;
      const target = this.fieldAt(owner.root, from, y);
      if (target !== node || this.span !== null) {
        const local = this.host.toLocal(target, x, y);
        const offset = this.layoutOf(target).offsetAt(local.x, local.y);
        const anchor = this.span?.anchor ?? { node, offset: editorFor(node).anchor };
        this.setSpan(owner, anchor, { node: target, offset });
        return;
      }
    }
    const model = editorFor(node);
    const layout = this.layoutOf(node);
    const local = this.host.toLocal(node, x, y);
    const offset = layout.offsetAt(local.x, local.y);
    if (offset !== model.focus) {
      model.moveTo(offset, true);
      this.afterSelectionChange(node, model);
    }
  }

  pointerUp(): void {
    this.dragging = null;
  }

  // ---------------------------------------------------------------------------
  // State for the shell, caret blink
  // ---------------------------------------------------------------------------

  /** The focused editable's state for the shell to mirror, or null. */
  state(): EditingState | null {
    if (this.surface !== null) {
      return this.surfaceState(this.surface);
    }
    const node = this.focusedEditable;
    if (node === null || this.host.recordFor(node) === undefined) {
      return null;
    }
    const model = editorFor(node);
    const local = this.layoutOf(node).caretRect();
    // Projected rather than added to the field's corner: under a zoomed
    // parent the caret is drawn scaled and that much further into the
    // field, and the shell's composition box and the IME candidate
    // window opened where it would be at zoom 1.
    const caret = this.drawnBox(node, { x: local.x, y: local.y, width: 1, height: local.height });
    if (this.span !== null) {
      // The shell is handed the whole selection, selected, so that its
      // native copy and cut take all of it; what is typed over it comes
      // back as an edit for the group.
      const { text, html } = this.spanCopy();
      return {
        text,
        selectionStart: 0,
        selectionEnd: text.length,
        caret,
        multiline: true,
        composing: false,
        ...(html === undefined ? {} : { html })
      };
    }
    if (isSecret(node)) {
      return {
        text: maskText(model.text),
        selectionStart: model.start,
        selectionEnd: model.end,
        caret,
        multiline: false,
        composing: model.composing,
        clipboard: '',
        secret: true,
        ...inputHints(node, false)
      };
    }
    const html = model.collapsed || model.composing ? undefined : this.fieldHtml(node, model.start, model.end);
    return {
      text: model.text,
      selectionStart: model.start,
      selectionEnd: model.end,
      caret,
      multiline: isMultiline(node),
      composing: model.composing,
      ...inputHints(node, true),
      ...(html === undefined ? {} : { html })
    };
  }

  /**
   * How the focused field's text is laid out, or null where a page's
   * text could not lie over it word for word: runs in fonts of their
   * own, a field turned or skewed, one scrolled sideways from another
   * edge than the left, or a text so long that laying it out twice
   * would be felt.
   */
  look(): EditingTextLook | null {
    const node = this.focusedEditable;
    if (node === null || this.span !== null || isSecret(node) || this.host.recordFor(node) === undefined) {
      return null;
    }
    const unit = this.drawnBox(node, { x: 0, y: 0, width: 1, height: 0 });
    if (!(unit.width > 0) || Math.abs(unit.height) > 1e-6) {
      return null;
    }
    const layout = this.layoutOf(node);
    // What `layoutOf` resolved: the field's own font, colours apart.
    const { paint } = this;
    if (layout.text.length > LOOK_LONGEST || paint.spans?.some(span => changesWidth(span))) {
      return null;
    }
    const first = layout.lines[0]!;
    const widest = layout.lines.reduce((most, line) => Math.max(most, line.width), 0);
    const { box } = layout;
    let { width } = box;
    if (paint.textWrap === 'none' && widest > width) {
      if (paint.rtl || !(paint.textAlign === 'start' || paint.textAlign === 'left' || paint.textAlign === 'justify')) {
        return null;
      }
      // Room for the whole line and the caret after it, so nothing scrolls there.
      width = Math.ceil(widest) + 4;
    }
    const at = this.drawnBox(node, { x: box.x, y: first.y, width: 0, height: 0 });
    return {
      field: node.id,
      x: at.x,
      y: at.y,
      scale: unit.width,
      width,
      height: first.height * layout.lines.length,
      lineHeight: first.height,
      font: buildFontString(paint),
      family: paint.fontFamily,
      tabular: paint.fontVariantNumeric === 'tabular-nums',
      fontStretch: paint.fontStretch,
      fontKerning: paint.fontKerning,
      letterSpacing: paint.letterSpacing,
      wordSpacing: paint.wordSpacing,
      tabSize: paint.tabSize,
      textAlign: paint.textAlign,
      textWrap: paint.textWrap
    };
  }

  /**
   * The caret's blink came due: has the focused field painted again, and
   * counts the mark as the caret's own, so a renderer can tell that
   * nothing else of the field changed (`EditableTextModel.caretMarks`).
   */
  blinkCaret(): void {
    const node = this.focusedEditable;
    if (node === null) {
      return;
    }
    editorFor(node).caretMarks++;
    this.host.markDirty(node, DirtyFlags.Paint);
  }

  /**
   * When the focused caret next toggles, or undefined when nothing
   * blinks: no focused editable, a composition in progress (the caret
   * holds), or a hidden page.
   */
  nextCaretChange(now: number): number | undefined {
    const node = this.focusedEditable;
    if (node === null || !this.visible) {
      return undefined;
    }
    const model = editorFor(node);
    if (model.composing || !model.collapsed) {
      return undefined;
    }
    return nextCaretToggle(model, now);
  }

  /**
   * The page was hidden or shown. A hidden page stops the blink so a
   * background tab schedules no frames; showing it restarts the caret.
   */
  setVisible(visible: boolean): void {
    if (this.visible === visible) {
      return;
    }
    this.visible = visible;
    const node = this.focusedEditable;
    if (node !== null) {
      editorFor(node).blinkOrigin = this.host.now();
      this.host.markDirty(node, DirtyFlags.Paint);
    }
  }

  /** Whether the caret may be drawn at all (the page is visible). */
  get caretEnabled(): boolean {
    return this.visible;
  }

  // ---------------------------------------------------------------------------
  // Internals
  // ---------------------------------------------------------------------------

  private handleFocusChange(node: UiNode | null): void {
    if (this.span !== null && !this.spanFocusing && node !== this.span.focus.node) {
      this.clearSpan();
    }
    const surface = node !== null && !isEditableNode(node) && textInputOf(node) !== undefined ? node : null;
    if (surface !== this.surface) {
      const left = this.surface;
      const open = this.surfaceComposition;
      this.surface = surface;
      this.surfaceComposition = null;
      if (left !== null && open !== null) {
        // Leaving with a composition open commits it, as a browser does.
        this.dispatcher.dispatch(new UiCompositionEvent(UiEventType.CompositionEnd, open), left);
      }
    }
    const previous = this.focusedEditable;
    const next = node !== null && isEditableNode(node) ? node : null;
    if (previous === next) {
      return;
    }
    this.pressedFrom = previous;
    if (previous !== null) {
      const model = editorFor(previous);
      if (model.composing) {
        model.commitComposition(model.text.slice(model.composition!.start, model.composition!.end));
      }
      model.focused = false;
      this.host.markDirty(previous, DirtyFlags.Paint);
    }
    this.focusedEditable = next;
    this.compositionOpen = false;
    this.compositionBase = null;
    this.verticalGoalX = undefined;
    if (next !== null) {
      const model = editorFor(next);
      model.focused = true;
      model.blinkOrigin = this.host.now();
      this.host.markDirty(next, DirtyFlags.Paint);
    }
  }

  /** Hands an input event to the focused surface. */
  private toSurface(event: UiBeforeInputEvent | UiCompositionEvent): void {
    if (this.surface !== null) {
      this.dispatcher.dispatch(event, this.surface);
    }
  }

  /** What the shell mirrors for a focused surface: what it says, with its caret placed on the canvas. */
  private surfaceState(node: UiNode): EditingState | null {
    const source = textInputOf(node);
    if (source === undefined || this.host.recordFor(node) === undefined) {
      return null;
    }
    const surface = source();
    return {
      text: surface.text,
      selectionStart: surface.selectionStart,
      selectionEnd: surface.selectionEnd,
      ...(surface.selectionDirection === undefined ? {} : { selectionDirection: surface.selectionDirection }),
      caret: this.drawnBox(node, surface.caret),
      multiline: surface.multiline ?? true,
      composing: this.surfaceComposition !== null,
      ...(surface.clipboard === undefined ? {} : { clipboard: surface.clipboard })
    };
  }

  /**
   * Runs an edit unless a `beforeinput` listener cancels it, then
   * reports it. Returns true when the input was consumed either way.
   */
  private applyEdit(
    node: UiNode,
    model: EditableTextModel,
    inputType: string,
    data: string | null,
    run: () => void,
    html: string | null = null,
    replaces: UiReplacedRange | null = null
  ): boolean {
    if (this.span !== null && this.span.focus.node === node) {
      return this.spanEdit(inputType, data, html);
    }
    const before = new UiBeforeInputEvent(inputType, data, html, replaces);
    this.dispatcher.dispatch(before, node);
    if (before.defaultPrevented) {
      return true;
    }
    const text = model.text;
    run();
    this.afterTextChange(node, model, text !== model.text);
    return true;
  }

  private history(node: UiNode, model: EditableTextModel, inputType: string, run: () => boolean): boolean {
    const before = new UiBeforeInputEvent(inputType, null);
    this.dispatcher.dispatch(before, node);
    if (before.defaultPrevented) {
      return true;
    }
    const text = model.text;
    run();
    this.afterTextChange(node, model, text !== model.text);
    return true;
  }

  private afterTextChange(node: UiNode, model: EditableTextModel, changed: boolean): void {
    this.verticalGoalX = undefined;
    model.blinkOrigin = this.host.now();
    // The text is what layout measures, so a change is content and
    // layout; an unchanged text with a moved caret is paint only.
    this.host.markDirty(
      node,
      changed || this.compositionOpen ? DirtyFlags.Content | DirtyFlags.Layout : DirtyFlags.Paint
    );
    if (changed) {
      model.tell();
      this.dispatcher.dispatch(new UiTextChangeEvent(model.text, model.start, model.end), node);
    }
    // After the text change, so a listener reading the value sees the
    // new one rather than the value it is about to be told about.
    this.notifySelection(node, model);
    this.revealCaret(node);
  }

  /**
   * Reports the selection, if it has actually moved since last time.
   *
   * The guard is what keeps this quiet: holding a right arrow against
   * the end of the text moves nothing and must say nothing, and a
   * listener that recomputed decoration on every key would otherwise
   * do it forever for no reason.
   *
   * `hasListeners` already makes an unheard dispatch free, so the
   * cost when nobody is listening is the two comparisons here.
   */
  private notifySelection(node: UiNode, model: EditableTextModel): void {
    if (model.anchor === model.notifiedAnchor && model.focus === model.notifiedFocus) {
      return;
    }
    model.notifiedAnchor = model.anchor;
    model.notifiedFocus = model.focus;
    this.dispatcher.dispatch(
      new UiSelectionChangeEvent(model.text, model.start, model.end, model.anchor, model.focus),
      node
    );
  }

  private afterSelectionChange(node: UiNode, model: EditableTextModel, keepGoal = false): void {
    if (!keepGoal) {
      this.verticalGoalX = undefined;
    }
    model.blinkOrigin = this.host.now();
    this.host.markDirty(node, DirtyFlags.Paint);
    this.notifySelection(node, model);
    this.revealCaret(node);
  }

  // ---------------------------------------------------------------------------
  // Selections across fields
  // ---------------------------------------------------------------------------

  /**
   * Selects from `anchor` to `focus`, in one field or across the fields
   * of an editing group, and focuses the field the focus end is in: what
   * an application does after a command over a selection, to leave it
   * selected. False when the two ends are not editables of one group.
   */
  select(anchor: UiTextPosition, focus: UiTextPosition): boolean {
    if (!isEditableNode(anchor.node) || !isEditableNode(focus.node)) {
      return false;
    }
    if (anchor.node === focus.node) {
      this.clearSpan();
      const model = editorFor(focus.node);
      model.select(anchor.offset, focus.offset);
      this.focusField(focus.node);
      this.afterSelectionChange(focus.node, model);
      return true;
    }
    const owner = editingGroupOf(anchor.node);
    if (owner === null || editingGroupOf(focus.node)?.root !== owner.root) {
      return false;
    }
    const clamp = (position: UiTextPosition): UiTextPosition => ({
      node: position.node,
      offset: Math.max(0, Math.min(position.offset, editorFor(position.node).text.length))
    });
    this.setSpan(owner, clamp(anchor), clamp(focus));
    return true;
  }

  /** Whether a selection is spanning the fields of a group. */
  get spanning(): boolean {
    return this.span !== null;
  }

  /**
   * Selects from `anchor` to `focus` across a group's fields: lights
   * every field between them with its part, gives the focus field its
   * own part in its model (anchored on the side the selection comes
   * from, so its keys and its IME stay sensible), and moves focus there.
   * Two ends in one field are that field's selection, as ever.
   */
  private setSpan(
    owner: { readonly root: UiNode; readonly group: UiEditingGroup },
    anchor: UiTextPosition,
    focus: UiTextPosition,
    goalX?: number
  ): void {
    if (anchor.node === focus.node) {
      this.clearSpan();
      const model = editorFor(focus.node);
      model.select(anchor.offset, focus.offset);
      this.focusField(focus.node);
      this.afterSelectionChange(focus.node, model);
      return;
    }
    const forward = comparePositions(anchor, focus) <= 0;
    const start = forward ? anchor : focus;
    const end = forward ? focus : anchor;
    const lit: UiNode[] = [];
    for (let node: UiNode | null = start.node; node !== null; node = adjacentField(owner.root, node, 1)) {
      const length = editorFor(node).text.length;
      const from = node === start.node ? start.offset : 0;
      const to = node === end.node ? end.offset : length;
      if (setSelectionRange(node, from, to)) {
        this.host.markDirty(node, DirtyFlags.Paint);
      }
      lit.push(node);
      if (node === end.node) {
        break;
      }
    }
    const keep = new Set(lit);
    for (const node of this.span?.lit ?? []) {
      if (!keep.has(node) && clearSelectionRange(node)) {
        this.host.markDirty(node, DirtyFlags.Paint);
      }
    }
    const model = editorFor(focus.node);
    model.select(forward ? 0 : model.text.length, focus.offset);
    this.span = { root: owner.root, group: owner.group, anchor, focus, lit };
    owner.group.onSelectionChange?.({ start, end });
    this.focusField(focus.node);
    // A run of Shift and up or down keeps returning to one column.
    this.verticalGoalX = goalX;
    this.afterSelectionChange(focus.node, model, goalX !== undefined);
  }

  /** Ends a selection across fields, if there is one, unlighting them. */
  private clearSpan(): void {
    const span = this.span;
    if (span === null) {
      return;
    }
    this.span = null;
    for (const node of span.lit) {
      if (clearSelectionRange(node)) {
        this.host.markDirty(node, DirtyFlags.Paint);
      }
    }
    span.group.onSelectionChange?.(null);
  }

  /** Collapses a selection across fields to its start (-1) or its end (1). */
  private collapseSpan(direction: -1 | 1): void {
    const span = this.span!;
    const forward = comparePositions(span.anchor, span.focus) <= 0;
    const target = direction < 0 === forward ? span.anchor : span.focus;
    this.clearSpan();
    const model = editorFor(target.node);
    model.select(target.offset);
    this.focusField(target.node);
    this.afterSelectionChange(target.node, model);
  }

  /**
   * Hands an edit over a selection across fields to the group, and ends
   * the selection. No field is changed: the application changes its
   * document, which changes the fields, and places the caret.
   */
  private spanEdit(inputType: string, data: string | null, html: string | null = null): boolean {
    const span = this.span!;
    const forward = comparePositions(span.anchor, span.focus) <= 0;
    const start = forward ? span.anchor : span.focus;
    const end = forward ? span.focus : span.anchor;
    this.clearSpan();
    editorFor(span.focus.node).select(span.focus.offset);
    span.group.onEdit({ inputType, data, html, start, end });
    return true;
  }

  /** The text and HTML a selection across fields copies as. */
  private spanCopy(): { readonly text: string; readonly html: string | undefined } {
    const span = this.span!;
    const forward = comparePositions(span.anchor, span.focus) <= 0;
    const start = forward ? span.anchor : span.focus;
    const end = forward ? span.focus : span.anchor;
    const key: unknown[] = [span];
    for (const node of span.lit) {
      key.push(editorFor(node).text);
    }
    // A selection across fields that crosses a secret one copies its
    // mask, as it draws, and never its value.
    const textOf = (node: UiNode): string => (isSecret(node) ? maskText(editorFor(node).text) : editorFor(node).text);
    return this.cachedCopy(key, () => {
      const text =
        span.group.copyText !== undefined
          ? span.group.copyText(start, end)
          : span.lit
              .map(node => {
                const text = textOf(node);
                return text.slice(node === start.node ? start.offset : 0, node === end.node ? end.offset : text.length);
              })
              .join('\n');
      return { text, html: span.group.copyHtml?.(start, end) ?? undefined };
    });
  }

  /** The HTML a selection inside one field of a group copies as, if the group gives any. */
  private fieldHtml(node: UiNode, start: number, end: number): string | undefined {
    const group = editingGroupOf(node)?.group;
    if (group?.copyHtml === undefined) {
      return undefined;
    }
    const text = editorFor(node).text;
    return this.cachedCopy([node, text, start, end], () => ({
      text: text.slice(start, end),
      html: group.copyHtml!({ node, offset: start }, { node, offset: end }) ?? undefined
    })).html;
  }

  private cachedCopy(
    key: readonly unknown[],
    make: () => { readonly text: string; readonly html: string | undefined }
  ): { readonly text: string; readonly html: string | undefined } {
    const last = this.copied;
    if (last !== null && last.key.length === key.length && last.key.every((part, i) => part === key[i])) {
      return last;
    }
    this.copied = { key, ...make() };
    return this.copied;
  }

  /** Where a Shift and press extends from: the focused field's anchor, if it is in the same group. */
  private anchorIn(owner: { readonly root: UiNode } | null, node: UiNode | null): UiTextPosition | null {
    if (owner === null || node === null || editingGroupOf(node)?.root !== owner.root) {
      return null;
    }
    return { node, offset: editorFor(node).anchor };
  }

  /**
   * The field of a group a drag at height `y` is over: stepping up or
   * down from `from` until one reaches it, so a drag costs the fields it
   * crosses. A point in the gap between two fields belongs to the next
   * one in the direction of travel.
   */
  private fieldAt(root: UiNode, from: UiNode, y: number): UiNode {
    let current = from;
    for (;;) {
      const box = this.drawnBox(current);
      const step = y < box.y ? -1 : y > box.y + box.height ? 1 : 0;
      if (step === 0) {
        return current;
      }
      const next = adjacentField(root, current, step);
      if (next === null) {
        return current;
      }
      const nextBox = this.drawnBox(next);
      if (step > 0 ? y < nextBox.y : y > nextBox.y + nextBox.height) {
        // In the gap: the next field, the way the drag is going.
        return next;
      }
      current = next;
    }
  }

  /** Focuses a field for the span without ending it. */
  private focusField(node: UiNode): void {
    if (this.focusedEditable === node) {
      return;
    }
    this.spanFocusing = true;
    try {
      this.focus.focus(node);
    } finally {
      this.spanFocusing = false;
    }
  }

  /**
   * Asks the host to scroll the caret into view, when the node has been
   * laid out: the field's own text first, then any scroll container
   * around it.
   *
   * `layoutOf` places the text where it is seen, so the caret comes
   * back with the field's own scroll already taken off; the reveal is
   * asked for in the node's unscrolled coordinates, which is where the
   * offset it wants is measured from.
   */
  private revealCaret(node: UiNode): void {
    const rec = this.host.recordFor(node);
    if (rec === undefined) {
      return;
    }
    const caret = this.layoutOf(node).caretRect();
    this.host.reveal(node, {
      x: caret.x + rec.scrollX - CARET_REVEAL_PADDING,
      y: caret.y + rec.scrollY - CARET_REVEAL_PADDING,
      width: 1 + 2 * CARET_REVEAL_PADDING,
      height: caret.height + 2 * CARET_REVEAL_PADDING
    });
  }

  /**
   * The node's text laid out in node-local coordinates: the content box
   * starts at the padding and is shifted by the field's own scroll, as
   * it is for the renderers in the parent's space. Points from the
   * pointer and the caret box the shell is given are both in that same
   * seen space, so neither has to know the offset. Before the first
   * layout the record is empty and the lines fall at the origin, which
   * is still a valid place for a caret.
   */
  /**
   * Where the caret is inside a field, in the field's own coordinates.
   *
   * Relative to the node's border-box origin, with the field's own
   * scroll already applied — so a popup placed under the caret adds
   * the node's position on screen and nothing else.
   *
   * Public because an application cannot work this out. The geometry
   * needs the paragraph as it was *laid out*, which means the
   * measurer, the resolved paint and the layout record, and an
   * application that re-measured the text to find the caret would be
   * a second measurer that must never disagree with this one. Asking
   * is the only version that stays right.
   *
   * `offset` asks where a caret at another character would be: where
   * the word being typed began, for a list that stays under its start.
   * It is clamped to the text.
   *
   * Null when the node is not an editable, or has not been laid out.
   */
  caretRectOf(node: UiNode, offset?: number): CaretRect | null {
    if (!isEditableNode(node) || this.host.recordFor(node) === undefined) {
      return null;
    }
    const layout = this.layoutOf(node);
    return offset === undefined
      ? layout.caretRect()
      : layout.caretRect(Math.max(0, Math.min(offset, layout.model.text.length)));
  }

  /**
   * The caret position nearest a point, given as a pointer event gives
   * it: where a press there would put the caret. For an application
   * that opens a field over text the person pointed at, to start the
   * caret where they pointed (`EditingService.select` puts it there).
   *
   * Null when the node is not an editable, or has not been laid out.
   */
  offsetNear(node: UiNode, x: number, y: number): number | null {
    if (!isEditableNode(node) || this.host.recordFor(node) === undefined) {
      return null;
    }
    return Math.min(this.offsetAt(node, x, y), editorFor(node).text.length);
  }

  /** Where a field, or a part of it in its own coordinates, is drawn; see `EditingHost.screenBox`. */
  private drawnBox(node: UiNode, part?: LayoutBox): LayoutBox {
    if (this.host.screenBox !== undefined) {
      return this.host.screenBox(node, part);
    }
    const box = this.host.visibleBox(node);
    return part === undefined ? box : { x: box.x + part.x, y: box.y + part.y, width: part.width, height: part.height };
  }

  private layoutOf(node: UiNode): EditableLayout {
    const rec = this.host.recordFor(node);
    const state = resolvePaintState(node, this.paint);
    const box: LayoutBox =
      rec === undefined
        ? { x: 0, y: 0, width: 0, height: 0 }
        : {
            x: rec.paddingLeft - rec.scrollX,
            y: rec.paddingTop - rec.scrollY,
            width: Math.max(0, rec.width - rec.paddingLeft - rec.paddingRight),
            height: Math.max(0, rec.height - rec.paddingTop - rec.paddingBottom)
          };
    return new EditableLayout(state.editor!, box, state, this.host.measurer);
  }
}

/** The longest text `look` answers for. */
const LOOK_LONGEST = 20_000;

/** Whether a run can give its text another width than the field's own. */
function changesWidth(style: PaintTextSpan): boolean {
  return (
    style.fontSize !== undefined ||
    style.fontFamily !== undefined ||
    style.fontWeight !== undefined ||
    style.fontStyle !== undefined ||
    style.fontStretch !== undefined ||
    style.fontVariant !== undefined ||
    style.fontVariantNumeric !== undefined ||
    style.fontKerning !== undefined ||
    style.letterSpacing !== undefined ||
    style.hidden === true
  );
}

/**
 * The unit a word move or delete takes in a field: the whole text in a
 * secret one, whose word boundaries the caret stopping at would show.
 */
function secretWordUnit(node: UiNode): EditUnit {
  return isSecret(node) ? 'document' : 'word';
}

function deleteInputType(unit: EditUnit, direction: -1 | 1): string {
  const side = direction < 0 ? 'Backward' : 'Forward';
  switch (unit) {
    case 'word':
      return `deleteWord${side}`;
    case 'line':
    case 'document':
      return `deleteSoftLine${side}`;
    default:
      return `deleteContent${side}`;
  }
}

/** What a field asks of the platform's keyboard, spellchecker and input methods, for `EditingState`. */
function inputHints(
  node: UiNode,
  spellingAllowed: boolean
): { inputMode?: UiInputMode; spellCheck?: true; lang?: string; dir: 'ltr' | 'rtl' } {
  const mode = node.properties.get('inputMode') as UiInputMode | undefined;
  const spell = spellingAllowed && node.properties.get('spellCheck') === true;
  const lang = resolveProperty(node, UiProperties.lang);
  return {
    ...(mode === undefined ? {} : { inputMode: mode }),
    ...(spell ? { spellCheck: true as const } : {}),
    ...(lang === undefined || lang === '' ? {} : { lang }),
    dir: resolveProperty(node, UiProperties.textDirection) === 'rtl' ? 'rtl' : 'ltr'
  };
}

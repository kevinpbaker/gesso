import { BehaviorSubject } from 'rxjs';
import {
  Box,
  claimKeys,
  commandForKey,
  defineModifier,
  detectEditingPlatform,
  inputsEqual,
  isPrintable,
  Paint,
  parseColor,
  raiseContrast,
  relativeLuminance,
  ScrollView,
  Text,
  themeExtension,
  UiEnvironmentKeys,
  type LayoutBox,
  type PaintSurface,
  type UiBeforeInputEvent,
  type UiChild,
  type UiColor,
  type UiCompositionEvent,
  type UiKeyboardEvent,
  type UiModifierHost,
  type UiPaint,
  type UiPasteEvent,
  type UiPointerEvent,
  type UiTextInputState
} from 'gesso-core';
import {
  BackgroundPriority,
  BackgroundWorkService,
  each,
  input,
  ShellService,
  TextService,
  type ComponentContext,
  type FindSource,
  type Inputs
} from 'gesso-framework';

import { combined, mapped } from '../derived';
import { trackFocus } from '../focus';
import { CONTROL_EDGE, CONTROL_FOCUS_RING, layoutOf, modifiersOf, type ControlLayoutProps } from '../internals';
import { orWord, wordsFor } from '../messages';
import { useCompleting } from './completing';
import type { CodeCompletionSource } from './completion';
import type { CodeChange } from './document';
import { columnAt, xOf, type CodeFont } from './geometry';
import { CodeHighlighter, LINES_IN_A_FRAME } from './highlight';
import { CODE_TOKEN_KINDS, type CodeLanguage, type CodeTokenKind } from './language';
import { CodeModel, type ModelChange } from './model';
import {
  FOLD_WIDTH,
  foldMark,
  paintCode,
  paintNumbers,
  STRIP_ROWS,
  stripInputs,
  stripOf,
  type CodeInk,
  type CodeScene,
  type FoldState
} from './paint';
import { endOf, isCaret, startOf, type CodeSelection } from './selection';
import { codeTokens, type CodeTokens } from './theme';

/** A place in the text as people say it: both count from 1. */
export interface CodePosition {
  readonly line: number;
  /** In UTF-16 code units, as a string's index is, plus one. */
  readonly column: number;
}

/** What `onSelectionChange` is told. */
export interface CodeSelectionChange {
  /** Every selection, in the order they stand in the text. */
  readonly selections: readonly CodeSelection[];
  /** The main one: the last made, which scrolling follows. */
  readonly main: CodeSelection;
  /** Where the main caret is, for a status bar. */
  readonly position: CodePosition;
}

/** What the editor's keys do, for a menu or a toolbar to do as well; see `CodeEditorHandle.run`. */
export type CodeCommand =
  | 'undo'
  | 'redo'
  | 'indent'
  | 'outdent'
  | 'toggleComment'
  | 'moveLinesUp'
  | 'moveLinesDown'
  | 'copyLinesUp'
  | 'copyLinesDown'
  | 'deleteLines'
  | 'addCaretAbove'
  | 'addCaretBelow'
  | 'selectNextMatch'
  | 'selectAll'
  | 'fold'
  | 'unfold'
  | 'foldAll'
  | 'unfoldAll'
  | 'complete';

/**
 * The editor as an application drives it, from `editorRef`.
 *
 * Offsets count UTF-16 code units from the start, with one for each line
 * break even in a file that breaks its lines with two characters.
 */
export interface CodeEditorHandle {
  /** The text now, with the line breaks the file came with. */
  readonly text: string;
  readonly lineCount: number;
  readonly selections: readonly CodeSelection[];
  readonly main: CodeSelection;
  readonly canUndo: boolean;
  readonly canRedo: boolean;
  positionOf(offset: number): CodePosition;
  offsetOf(position: CodePosition): number;
  /** Selects, the last given being the main one, and scrolls to it. */
  select(selections: CodeSelection | readonly CodeSelection[]): void;
  /** Types text over every selection. */
  insert(text: string): void;
  /**
   * Makes changes as one step of undo: a formatter's, a fix's. Their
   * offsets are all into the text as it is; they must be in order and
   * not overlap. The carets keep their places in the text around them.
   */
  edit(changes: readonly CodeChange[]): void;
  /** Does what a key does. False when there was nothing to do. */
  run(command: CodeCommand): boolean;
  /** The lines, counted from 1, that others are folded behind: to keep, and fold again when the file is next opened. */
  readonly foldedLines: readonly number[];
  /** Folds what a line, counted from 1, holds. False when it holds nothing, or is folded already. */
  fold(line: number): boolean;
  /** Opens what is folded behind a line. False when nothing is. */
  unfold(line: number): boolean;
  /** Scrolls a line, counted from 1, to the middle, and leaves the caret. Opens the folds it is in. */
  revealLine(line: number): void;
  focus(): void;
  /**
   * The text as `FindService` searches it, so that Gesso's find bar finds
   * and replaces in the whole file: `find.setSource(editor.find)`.
   */
  readonly find: FindSource;
}

export interface CodeEditorProps extends ControlLayoutProps {
  /**
   * The text. The editor keeps its own, and reports each change through
   * `onChange` without waiting for it to come back. What `onChange` gave,
   * coming back however late, changes nothing; any other value is another
   * file, and replaces the text and its undo history.
   */
  value?: string;
  /** The text to start from, when nothing outside follows it. */
  defaultValue?: string;
  /**
   * Told the whole text after each change. Leave it out for a file of
   * megabytes, and read `CodeEditorHandle.text` when it is saved.
   */
  onChange?: (value: string) => void;
  onSelectionChange?: (change: CodeSelectionChange) => void;
  /** The editor lost focus: the moment to save. */
  onBlur?: () => void;
  /** Colours the text and knows its comments: `typescriptLanguage`, `jsonLanguage` or your own. Plain without one. */
  language?: CodeLanguage;
  /** Its name, which a screen reader says: the file's. Default "Code". */
  label?: string;
  /** Takes a caret, a selection and a copy, and no change. */
  readOnly?: boolean;
  /** Default true. */
  lineNumbers?: boolean;
  /**
   * Lets a block be folded behind its first line, from an arrow beside the
   * line's number and from the keyboard. A block is the lines that start
   * further in than the one before them. Default true.
   */
  folding?: boolean;
  /**
   * What can be written at the caret, asked as a word is started and at
   * Ctrl+Space: `wordCompletions`, or your own. No list without it.
   */
  completions?: CodeCompletionSource;
  /** The characters that ask for completions with no word after them yet. Default `.`. */
  completionTriggers?: string;
  /** Breaks lines that do not fit instead of scrolling sideways. Default false. */
  wrap?: boolean;
  /** How many columns a tab is drawn, and how many spaces Tab puts in. Default 2. */
  tabSize?: number;
  /** Tab puts in a tab rather than spaces. Default false. */
  insertTabs?: boolean;
  /** The font's size in pixels. Default the theme's `codeTokens`. */
  fontSize?: number;
  /** A monospace font. Default the theme's `codeTokens`. */
  fontFamily?: string;
  /** Drawn as part of the surface it sits in: no border and no ground of its own. Read once. */
  flush?: boolean;
  /** Handed the editor once it is built, and null when it goes. */
  editorRef?: (editor: CodeEditorHandle | null) => void;
}

/** Room round the text, in pixels. */
const PAD = 8;
/** The step the part drawn moves in across, in pixels, so that most scrolls draw nothing. */
const STRIP = 256;

/** How far the text goes across at a time, for a caret at the edge: a step per key would draw the whole view at each. */
const ACROSS = 128;
/** How many strips are ready above the view, and how many below. */
const STRIPS_AHEAD = 2;
const CARET_WIDTH = 2;
const BLINK_MS = 530;
const MULTI_CLICK_MS = 500;
const MULTI_CLICK_SLOP = 4;
/** Lines of text kept in the platform's own field, for a screen reader and an input method to read. */
const MIRRORED_LINES = 10;
const MIRRORED_CHARACTERS = 4000;
/** How much text is remembered to know an echo of `onChange` by, in characters. */
const ECHOES = 4_000_000;

const COMMAND_KEYS: Readonly<Record<string, true>> = {
  ArrowUp: true,
  ArrowDown: true,
  ArrowLeft: true,
  ArrowRight: true,
  Home: true,
  End: true,
  PageUp: true,
  PageDown: true
};

interface Look {
  readonly tokens: CodeTokens;
  readonly ink: CodeInk;
}

interface CaretBox {
  readonly x: number;
  readonly y: number;
}

/**
 * A strip of rows in view or about to be: a painted node for its text and
 * one for its numbers. Each strip has nodes of its own, built as it comes
 * near and gone when it has passed. A node given another strip's rows
 * would be a picture that changes, which is drawn out in full for a few
 * frames before it is kept; a new one is kept from the start, and made
 * between frames before it is seen. Only a jump to another part of the
 * file, where every strip is another, gives its rows to the nodes there are.
 */
interface Slot {
  readonly id: number;
  /** Which strip of the text, from its top. */
  index: number;
  readonly top: BehaviorSubject<number>;
  readonly height: BehaviorSubject<number>;
  readonly paint: BehaviorSubject<UiPaint | undefined>;
  readonly numbers: BehaviorSubject<UiPaint | undefined>;
}

/**
 * A code editor: one text of any length, drawn a screen at a time.
 *
 * The text, the carets and every edit are `CodeModel`'s; this draws them
 * and hears the person. It is one scroll container. Its text is painted in
 * strips of a few rows, as many as the view holds, which move down the
 * file as it is scrolled: so a file of a hundred thousand lines is as
 * many nodes as a file of ten. Typing goes through core's
 * `textInput`, which gives a surface that keeps its own text the keyboard
 * layout, an input method and the clipboard.
 */
export function CodeEditor(inputs: Inputs<CodeEditorProps>, ctx: ComponentContext): UiChild {
  const text = ctx.inject(TextService);
  const background = ctx.inject(BackgroundWorkService);
  const shell = ctx.inject(ShellService);
  const say = wordsFor(ctx);
  const focus = trackFocus(ctx);
  const mac = detectEditingPlatform() === 'mac';

  const readOnly = input(inputs.readOnly, false);
  const lineNumbers = input(inputs.lineNumbers, true);
  const folding = input(inputs.folding, true);
  const wrap = input(inputs.wrap, false);
  const tabSize = input(inputs.tabSize, 2);
  const insertTabs = input(inputs.insertTabs, false);
  const flush = inputs.flush.value === true;

  let host: UiModifierHost | null = null;
  let viewport = { width: 0, height: 0 };
  let scroll = { x: 0, y: 0 };
  let look: Look | null = null;
  let font: CodeFont = fontOf(codeTokens.defaults.fontFamily, codeTokens.defaults.fontSize, 2, text);
  let rowHeight = Math.round(codeTokens.defaults.fontSize * codeTokens.defaults.lineHeight);
  let gutter = 0;
  let focused = false;
  /** Asked for before there was a size to do it in. */
  let revealing = false;
  /** Counts what changes the picture, so what is worked out from it is worked out once. */
  let version = 0;
  let query: { readonly text: string; readonly matchCase: boolean } | null = null;

  const contentWidth = new BehaviorSubject(0);
  const contentHeight = new BehaviorSubject(0);
  const layerLeft = new BehaviorSubject(0);
  const layerWidth = new BehaviorSubject(0);
  const slots = new BehaviorSubject<readonly Slot[]>([]);
  const gutterWidth = new BehaviorSubject(0);
  const scrollX = new BehaviorSubject(0);
  const scrollY = new BehaviorSubject(0);
  const carets = new BehaviorSubject<readonly CaretBox[]>([]);
  const caretHeight = new BehaviorSubject(0);
  const shown = new BehaviorSubject(1);
  const mirroredText = new BehaviorSubject('');
  /** What a screen reader is told of what the text does not show it: a fold. */
  const told = new BehaviorSubject('');

  /** Writes a cell only when it moved: each write is a layout or a repaint asked for. */
  const set = (cell: BehaviorSubject<number>, value: number): void => {
    if (cell.value !== value) {
      cell.next(value);
    }
  };

  const model = new CodeModel(
    inputs.value.value ?? inputs.defaultValue.value ?? '',
    {
      indent: indentWith(insertTabs.value, tabSize.value),
      language: inputs.language.value ?? null,
      readOnly: readOnly.value,
      page: 20,
      xOf: (line, column, part) => {
        const held = model.document.line(line);
        const breaks = model.document.breaksOf(held);
        return xOf(held, column, font) - xOf(held, part === 0 ? 0 : breaks[part - 1], font);
      },
      columnAt: (line, part, x) => {
        const held = model.document.line(line);
        const breaks = model.document.breaksOf(held);
        const from = part === 0 ? 0 : breaks[part - 1];
        // The place at a break is the next row's, so this row ends one character before it.
        return columnAt(held, x, font, from, part < breaks.length ? Math.max(from, breaks[part] - 1) : undefined);
      }
    },
    change => onModel(change)
  );
  let highlighter = new CodeHighlighter(model.document, model.options.language, reportLanguage);

  /** What kind of run an offset is in, once it is coloured; null for plain text. */
  const kindAt = (offset: number): CodeTokenKind | null => {
    const { line, column } = model.document.position(offset);
    const runs = highlighter.runsOf(model.document.line(line));
    for (let i = 0; i < runs.length; i += 3) {
      if (column >= runs[i] && column < runs[i + 1]) {
        return CODE_TOKEN_KINDS[runs[i + 2]];
      }
    }
    return null;
  };
  const triggers = input(inputs.completionTriggers, '.');
  const completing = useCompleting(
    ctx,
    {
      model,
      source: () => inputs.completions.value,
      triggers: () => triggers.value,
      node: () => focus.node(),
      rectOf: offset => {
        const { x, y } = caretAt(offset);
        const top = y - scroll.y;
        return top + rowHeight <= 0 || top >= viewport.height || x - scroll.x < gutter || x - scroll.x > viewport.width
          ? null
          : { x: x - scroll.x, y: top, width: 0, height: rowHeight };
      },
      kindAt,
      ink: () => look?.ink ?? null,
      font: () => font
    },
    say
  );

  // ------------------------------------------------------------------ what the application hears

  /** What `onChange` was given and has not come back yet, oldest first. */
  let reported: string[] = [];
  let lastText: string | null = null;
  let lastSelection: readonly CodeSelection[] = model.selections.all;

  const report = (change: ModelChange): void => {
    if (change.composing) {
      return;
    }
    if (change.text && inputs.onChange.value !== undefined) {
      const value = model.document.text;
      if (value !== lastText) {
        lastText = value;
        reported.push(value);
        let kept = reported.reduce((sum, one) => sum + one.length, 0);
        while (reported.length > 1 && kept > ECHOES) {
          kept -= reported.shift()!.length;
        }
        inputs.onChange.value(value);
      }
    }
    if (model.selections.all !== lastSelection) {
      lastSelection = model.selections.all;
      inputs.onSelectionChange.value?.({
        selections: lastSelection,
        main: model.main,
        position: positionOf(model.main.head)
      });
    }
  };

  /** The value last given, so that the same one again is not taken for another file. */
  let given = inputs.value.value;
  ctx.effect(inputs.value, next => {
    if (next === undefined || next === given) {
      return;
    }
    given = next;
    const echo = reported.indexOf(next);
    if (echo >= 0) {
      // The ones before it are not coming any more: an application that
      // goes back to one of them from here means it.
      reported.splice(0, echo);
      return;
    }
    if (next !== model.document.text) {
      reported = [];
      lastText = next;
      model.load(next);
    }
  });

  const onModel = (change: ModelChange): void => {
    if (highlighter.document !== model.document) {
      highlighter = new CodeHighlighter(model.document, model.options.language, reportLanguage);
    }
    version++;
    restartBlink();
    refresh(change.reveal);
    completing.changed(change);
    report(change);
    if (!focused && change.text) {
      mirroredText.next(mirrored().text);
    }
  };

  ctx.effect(
    combined([inputs.language, readOnly, insertTabs, tabSize], all => [...all] as const),
    changed => {
      const [language, locked, tabs, size] = changed;
      model.options.readOnly = locked;
      model.options.indent = indentWith(tabs, size);
      if ((language ?? null) !== model.options.language) {
        model.options.language = language ?? null;
        highlighter = new CodeHighlighter(model.document, model.options.language, reportLanguage);
      }
      version++;
      refresh(false);
    }
  );
  ctx.effect(
    combined([wrap, lineNumbers, inputs.fontSize, inputs.fontFamily], () => null),
    () => refresh(false)
  );
  ctx.effect(folding, on => {
    if (!on) {
      model.unfoldAll();
    }
    refresh(false);
  });

  // ------------------------------------------------------------------ the view

  const widthOf = (): number => Math.max(0, viewport.width - gutter);
  /** The arrows are beside the numbers, and go with them. */
  function foldWidth(): number {
    return lineNumbers.value && folding.value ? FOLD_WIDTH : 0;
  }

  /**
   * Fits everything to the text, the font and where the view is: the
   * scrolled size, the rows drawn, the carets. Called for a change and
   * again from the frame's layout when the view has moved, which the
   * runtime lays out before it draws, so nothing is ever drawn a frame
   * behind the scroll.
   */
  function refresh(reveal: boolean): void {
    const { document } = model;
    const tokens = look?.tokens ?? codeTokens.defaults;
    const size = inputs.fontSize.value ?? tokens.fontSize;
    const family = inputs.fontFamily.value ?? tokens.fontFamily;
    const next = fontOf(family, size, tabSize.value, text);
    if (!sameFont(font, next)) {
      font = next;
      version++;
    }
    rowHeight = Math.max(1, Math.round(size * tokens.lineHeight));
    // At least three digits, so that a short file's text does not move as it grows.
    const digits = Math.max(3, String(document.lineCount).length);
    gutter = lineNumbers.value ? Math.ceil(digits * (font.advance || font.space)) + 2 * PAD + foldWidth() : 0;

    const step = font.advance || font.space || 1;
    const top = document.lineAtRow(Math.floor(Math.max(0, scroll.y - PAD) / rowHeight));
    const columns =
      wrap.value && viewport.width > 0 ? Math.max(8, Math.floor((widthOf() - 2 * PAD - CARET_WIDTH) / step)) : 0;
    if (document.setLayout(columns, tabSize.value) && scroll.y > 0) {
      // The line at the top stays there when what is above it wraps another way.
      scrollTo(scroll.x, PAD + document.rowOfLine(top.line) * rowHeight);
    }
    model.options.page = Math.max(1, Math.floor((viewport.height - 2 * PAD) / rowHeight) - 1);

    const beyond = wrap.value ? 0 : gutter + document.columns * step + 2 * PAD + CARET_WIDTH - viewport.width;
    set(contentWidth, viewport.width + Math.max(0, Math.ceil(beyond / ACROSS)) * ACROSS);
    set(contentHeight, Math.max(viewport.height, document.rowCount * rowHeight + 2 * PAD));
    set(gutterWidth, gutter);
    set(caretHeight, rowHeight);
    if (reveal || revealing) {
      revealCaret();
    }
    draw();
  }

  /** Scrolls, held to the content: a place past the end would be asked for again on every frame. */
  function scrollTo(x: number, y: number): void {
    const to = {
      x: Math.max(0, Math.min(x, contentWidth.value - viewport.width)),
      y: Math.max(0, Math.min(y, contentHeight.value - viewport.height))
    };
    if (to.x !== scroll.x) {
      scrollX.next(to.x);
    }
    if (to.y !== scroll.y) {
      scrollY.next(to.y);
    }
    scroll = to;
  }

  /** Where an offset's caret is, in the scrolled content. */
  const caretAt = (offset: number): CaretBox & { readonly row: number } => {
    const { document } = model;
    const at = document.position(offset);
    // Everything selected can end in a fold: at the end of the line that shows for it.
    const line = document.shownLine(at.line);
    const column = line === at.line ? at.column : document.line(line).text.length;
    const part = model.partOf(line, column);
    const row = document.rowOfLine(line) + part;
    return { x: gutter + PAD + model.options.xOf(line, column, part), y: PAD + row * rowHeight, row };
  };

  function revealCaret(): void {
    if (viewport.height <= 0) {
      revealing = true;
      return;
    }
    revealing = false;
    const { x, y } = caretAt(model.main.head);
    let toX = scroll.x;
    let toY = scroll.y;
    if (y - PAD < toY) {
      toY = y - PAD;
    } else if (y + rowHeight + PAD > toY + viewport.height) {
      toY = y + rowHeight + PAD - viewport.height;
    }
    // Across, with some of what is beyond it, so that typing at the edge does not scroll at every key.
    if (x - gutter - PAD < toX) {
      toX =
        x - gutter - PAD > viewport.width - gutter - 2 * PAD ? x - gutter - 4 * PAD : Math.max(0, x - gutter - 4 * PAD);
    } else if (x + PAD > toX + viewport.width) {
      toX = x + Math.min(ACROSS, viewport.width / 3) - viewport.width;
    }
    scrollTo(wrap.value ? 0 : toX, toY);
  }

  /** Changes a slot's picture when what it is drawn from has changed. */
  const show = (
    cell: BehaviorSubject<UiPaint | undefined>,
    inputs: readonly unknown[],
    draw: (surface: PaintSurface) => void
  ): void => {
    if (!inputsEqual(cell.value?.inputs, inputs)) {
      cell.next({ draw, inputs });
    }
  };

  /** The pictures of the rows in view. */
  let drawnAt = -1;
  let drawnFor = '';
  let slotId = 0;
  function draw(): void {
    const { document } = model;
    if (look === null || viewport.height <= 0) {
      return;
    }
    const { ink } = look;
    const topRow = Math.max(0, Math.floor((scroll.y - PAD) / rowHeight));
    const bottomRow = Math.min(document.rowCount, Math.ceil((scroll.y + viewport.height - PAD) / rowHeight));
    const firstStrip = Math.max(0, Math.floor(Math.min(topRow, bottomRow - 1) / STRIP_ROWS) - STRIPS_AHEAD);
    const lastStrip = Math.min(
      Math.ceil(document.rowCount / STRIP_ROWS),
      Math.ceil(bottomRow / STRIP_ROWS) + STRIPS_AHEAD
    );
    const fits = contentWidth.value <= viewport.width;
    const left = fits ? 0 : Math.max(0, Math.floor(scroll.x / STRIP) * STRIP - STRIP);
    const width = fits ? viewport.width : Math.min(contentWidth.value - left, viewport.width + 3 * STRIP);
    const key = `${firstStrip} ${lastStrip} ${left} ${width} ${gutter} ${rowHeight} ${focused} ${query !== null} ${scroll.x}`;
    if (drawnAt === version && drawnFor === key) {
      return;
    }
    drawnAt = version;
    drawnFor = key;

    const firstRow = firstStrip * STRIP_ROWS;
    const lastRow = Math.min(document.rowCount, lastStrip * STRIP_ROWS);
    const from = document.lineAtRow(firstRow).line;
    const to = document.lineAtRow(lastRow - 1).line + 1;
    highlighter.advance(to, undefined, LINES_IN_A_FRAME);
    if (!highlighter.done) {
      background.post(colouring);
    }

    const { all } = model.selections;
    const alone = all.length === 1 && isCaret(model.main);
    const scene: CodeScene = {
      document,
      highlighter,
      font,
      rowHeight,
      left: left - gutter - PAD,
      width,
      originX: gutter + PAD - left,
      selections: all,
      matches: query === null ? [] : matchesIn(from, to),
      composing: model.composing,
      brackets: focused ? (model.bracketPair() ?? []) : [],
      currentLine: focused && alone ? caretAt(model.main.head).row : -1,
      ink,
      lit: focused || query !== null
    };
    set(layerLeft, left);
    set(layerWidth, width);

    const count = lastStrip - firstStrip;
    const kept = slots.value;
    if (kept.length !== count || kept[0]?.index !== firstStrip) {
      const near = kept.filter(slot => slot.index >= firstStrip && slot.index < lastStrip);
      const spare = near.length === 0 ? [...kept] : [];
      const next = Array.from({ length: count }, (_, i): Slot => {
        const index = firstStrip + i;
        const slot = near.find(one => one.index === index) ?? spare.shift();
        if (slot !== undefined) {
          slot.index = index;
          return slot;
        }
        return {
          id: slotId++,
          index,
          top: new BehaviorSubject(0),
          height: new BehaviorSubject(0),
          paint: new BehaviorSubject<UiPaint | undefined>(undefined),
          numbers: new BehaviorSubject<UiPaint | undefined>(undefined)
        };
      });
      slots.next(next);
    }
    const lines = new Set(focused ? all.map(range => document.position(range.head).line + 1) : []);
    for (const slot of slots.value) {
      const top = slot.index * STRIP_ROWS;
      const bottom = Math.min(document.rowCount, top + STRIP_ROWS);
      set(slot.top, PAD + top * rowHeight);
      set(slot.height, (bottom - top) * rowHeight);
      const strip = stripOf(scene, top, bottom);
      show(slot.paint, stripInputs(strip), surface => paintCode(surface, strip));
      if (gutter > 0) {
        const numbers = strip.rows.map(row => row.number);
        const folds = numbers.map((number): FoldState => {
          if (number === null || !folding.value) {
            return null;
          }
          return document.line(number - 1).folded > 0 ? 'folded' : document.foldable(number - 1) ? 'open' : null;
        });
        const lit = new Set(numbers.filter(number => number !== null && lines.has(number)) as number[]);
        const { font: face, rowHeight: tall } = strip;
        const right = gutter - PAD - foldWidth();
        show(slot.numbers, [face, tall, right, numbers.join(), [...lit].join(), folds.join()], surface =>
          paintNumbers(surface, numbers, lit, folds, face, tall, right)
        );
      } else {
        show(slot.numbers, [], () => {});
      }
    }
    const boxes: CaretBox[] = [];
    if (focused) {
      for (const range of all) {
        const { x, y, row } = caretAt(range.head);
        // One the text has taken under the numbers is not to be seen over them.
        if (row >= firstRow && row < lastRow && x >= scroll.x + gutter) {
          boxes.push({ x: x - CARET_WIDTH / 2, y });
        }
      }
    }
    if (boxes.length > 0 || carets.value.length > 0) {
      carets.next(boxes);
    }
  }

  /** Colours what is below the screen, between frames; draws again if it reached what is on it. */
  const colouring = {
    run: (deadline: number): boolean => {
      const { document } = model;
      const from = document.coloured;
      highlighter.advance(document.lineCount, () => performance.now() >= deadline);
      const view = document.lineAtRow(Math.floor((scroll.y + viewport.height) / rowHeight)).line;
      if (from <= view && document.coloured > document.lineAtRow(Math.floor(scroll.y / rowHeight)).line) {
        version++;
        draw();
      }
      return !highlighter.done;
    },
    priority: () => BackgroundPriority.Ahead
  };
  ctx.onUnmount(() => {
    // Nothing left for the queue to do, whatever is still in it.
    highlighter = new CodeHighlighter(new CodeModel('', model.options).document, null);
  });

  const onLayout = (at: UiModifierHost): void => {
    const box = at.flowBox();
    const offset = at.scrollOffset();
    if (box === null || offset === null) {
      return;
    }
    const resized = box.width !== viewport.width || box.height !== viewport.height;
    const moved = offset.x !== scroll.x || offset.y !== scroll.y;
    viewport = { width: box.width, height: box.height };
    scroll = { x: offset.x, y: offset.y };
    if (resized) {
      refresh(false);
    } else if (moved) {
      draw();
    }
    completing.moved();
  };

  const onEnvironment = (at: UiModifierHost): void => {
    const theme = at.environment(UiEnvironmentKeys.theme);
    const tokens = themeExtension(theme, codeTokens);
    const ground = theme.colors.controlBackground;
    const ratio = theme.contrast === 'high' ? 7 : 4.5;
    const kinds = relativeLuminance(ground) < 0.18 ? tokens.dark : tokens.light;
    const ink = (color: UiColor, alpha: number): UiColor => ({ ...color, a: alpha });
    look = {
      tokens,
      ink: {
        kinds: CODE_TOKEN_KINDS.map(kind => {
          const color = parseColor(kinds[kind]);
          return color === undefined ? kinds[kind] : raiseContrast(color, ground, ratio);
        }),
        text: 'controlForeground',
        // As a text field draws them.
        selection: ink(theme.colors.primary, 0.35),
        match: ink(theme.colors.secondary, 0.3),
        currentLine: ink(theme.colors.controlForeground, 0.05),
        bracket: 'controlBorder'
      }
    };
    version++;
    refresh(false);
  };

  const view = codeView({
    attach: at => {
      host = at;
      onEnvironment(at);
      at.onEnvironment(() => onEnvironment(at));
      at.onFlowLayout(() => onLayout(at));
      at.onFocusChange(now => {
        focused = now;
        released = false;
        if (now) {
          restartBlink();
        } else {
          stopBlink();
          drag = null;
          completing.close();
          mirroredText.next(mirrored().text);
          inputs.onBlur.value?.();
        }
        draw();
      });
      at.own(() => {
        host = null;
        stopBlink();
      });
    }
  });

  // ------------------------------------------------------------------ the caret's blink

  let stopWaiting: (() => void) | null = null;
  let active = true;
  function stopBlink(): void {
    stopWaiting?.();
    stopWaiting = null;
  }
  function restartBlink(): void {
    stopBlink();
    set(shown, 1);
    if (host === null || !focused || !active || model.composing.length > 0) {
      return;
    }
    const turn = (): void => {
      set(shown, shown.value === 1 ? 0 : 1);
      stopWaiting = host?.after(BLINK_MS, turn) ?? null;
    };
    stopWaiting = host.after(BLINK_MS, turn);
  }
  // A window behind another keeps its caret still: a blink would wake it twice a second.
  ctx.effect(shell.windowActive, now => {
    active = now;
    restartBlink();
  });

  // ------------------------------------------------------------------ what the platform's field holds

  let mirroredAt = -1;
  let mirroredState: { text: string; from: number; start: number; end: number; clipboard: string } | null = null;
  /**
   * The lines round the caret. A screen reader says the line a caret
   * moves to by reading the field, so the page stays put as the caret
   * moves about in it; a whole file in the field would be sent to the
   * main thread at every key.
   */
  function mirrored(): NonNullable<typeof mirroredState> {
    if (mirroredState !== null && mirroredAt === version) {
      return mirroredState;
    }
    const { document, main } = model;
    const { line, column } = document.position(main.head);
    const first = Math.floor(line / MIRRORED_LINES) * MIRRORED_LINES;
    let from = document.offsetOfLine(first);
    let to = document.offset(Math.min(first + MIRRORED_LINES, document.lineCount) - 1, Infinity);
    if (to - from > MIRRORED_CHARACTERS) {
      // Lines of a thousand characters: part of the caret's own is enough to go by.
      const half = MIRRORED_CHARACTERS / 2;
      const page = Math.floor(column / half) * half;
      from = main.head - column + Math.max(0, page - half);
      to = Math.min(main.head - column + document.line(line).text.length, from + MIRRORED_CHARACTERS);
    }
    const inside = (offset: number): number => Math.max(from, Math.min(offset, to)) - from;
    mirroredAt = version;
    mirroredState = {
      text: document.slice(from, to),
      from,
      start: inside(startOf(main)),
      end: inside(endOf(main)),
      clipboard: model.copyText()
    };
    return mirroredState;
  }

  const textInput = (): UiTextInputState => {
    const held = mirrored();
    const { x, y } = caretAt(model.main.head);
    return {
      text: held.text,
      selectionStart: held.start,
      selectionEnd: held.end,
      selectionDirection: model.main.head < model.main.anchor ? 'backward' : 'forward',
      caret: { x: x - scroll.x, y: y - scroll.y, width: 1, height: rowHeight },
      multiline: true,
      clipboard: held.clipboard,
      // A phone's space bar slid along moves the caret in the field, and presses no key.
      select: (start, end) => model.select([{ anchor: held.from + start, head: held.from + end }], 0)
    };
  };

  const onBeforeInput = (event: UiBeforeInputEvent): void => {
    const { inputType, data, replaces } = event;
    if (replaces !== null) {
      const { from } = mirrored();
      const change = { from: from + replaces.start, to: from + replaces.end, insert: data ?? '' };
      model.edit([change]);
      return;
    }
    switch (inputType) {
      case 'insertLineBreak':
      case 'insertParagraph':
        model.newline();
        return;
      case 'insertFromPaste':
        model.paste(data ?? '');
        return;
      case 'deleteByCut':
        model.cut();
        return;
      case 'historyUndo':
        model.undo();
        return;
      case 'historyRedo':
        model.redo();
        return;
    }
    if (inputType.startsWith('delete')) {
      const unit = inputType.includes('Word') ? 'word' : inputType.includes('Line') ? 'line' : 'character';
      model.delete(unit, inputType.endsWith('Forward') ? 1 : -1);
    } else if (data !== null) {
      type(data);
    }
  };
  const type = (text: string): void => {
    model.insert(text);
    completing.typed(text);
  };

  // ------------------------------------------------------------------ keys

  /** Escape frees the next Tab to leave, since Tab is the editor's own. */
  let released = false;

  const run = (command: CodeCommand): boolean => {
    switch (command) {
      case 'undo':
        return model.undo();
      case 'redo':
        return model.redo();
      case 'indent':
        return model.indent();
      case 'outdent':
        return model.outdent();
      case 'toggleComment':
        return model.toggleComment();
      case 'moveLinesUp':
        return model.moveLines(-1);
      case 'moveLinesDown':
        return model.moveLines(1);
      case 'copyLinesUp':
        return model.copyLines(-1);
      case 'copyLinesDown':
        return model.copyLines(1);
      case 'deleteLines':
        return model.deleteLines();
      case 'addCaretAbove':
        model.addCaret(-1);
        return true;
      case 'addCaretBelow':
        model.addCaret(1);
        return true;
      case 'selectNextMatch':
        model.selectNext();
        return true;
      case 'selectAll':
        model.selectAll();
        return true;
      case 'fold':
      case 'unfold':
      case 'foldAll':
      case 'unfoldAll':
        return folded(model[command]);
      case 'complete':
        return completing.ask();
    }
  };

  /** Folds or opens, and says what became of the caret's line, which a sighted reader sees. */
  function folded(change: (this: CodeModel) => boolean): boolean {
    if (!folding.value || !change.call(model)) {
      return false;
    }
    const { document } = model;
    const at = document.line(document.position(model.main.head).line).folded;
    told.next((at > 0 ? say('gesso.codeEditor.folded', { count: at }) : say('gesso.codeEditor.unfolded')).value);
    return true;
  }

  /** The command a key asks for beyond moving and deleting, which `commandForKey` reads. */
  const commandOf = (event: UiKeyboardEvent): CodeCommand | null => {
    const { key, modifiers } = event;
    const mod = mac ? modifiers.meta : modifiers.ctrl;
    if (key === 'ArrowUp' || key === 'ArrowDown') {
      const up = key === 'ArrowUp';
      if (modifiers.alt && mod) return up ? 'addCaretAbove' : 'addCaretBelow';
      if (modifiers.alt && modifiers.shift) return up ? 'copyLinesUp' : 'copyLinesDown';
      if (modifiers.alt) return up ? 'moveLinesUp' : 'moveLinesDown';
      return null;
    }
    // By the key's place where that is known: Shift and Option make other characters of a bracket.
    const bracket =
      event.code === 'BracketLeft' || (event.code === '' && /^[[{]$/.test(key))
        ? 'fold'
        : event.code === 'BracketRight' || (event.code === '' && /^[\]}]$/.test(key))
          ? 'unfold'
          : null;
    if (bracket !== null && modifiers.ctrl && modifiers.alt && !modifiers.meta) {
      return `${bracket}All`;
    }
    if (bracket !== null && mod && (mac ? modifiers.alt : modifiers.shift && !modifiers.alt)) {
      return bracket;
    }
    if (!mod || modifiers.alt) {
      return null;
    }
    switch (key.toLowerCase()) {
      case '/':
        return 'toggleComment';
      case ']':
        return 'indent';
      case '[':
        return 'outdent';
      case 'd':
        return modifiers.shift ? null : 'selectNextMatch';
      case 'k':
        return modifiers.shift ? 'deleteLines' : null;
      default:
        return null;
    }
  };

  const takeKey = (event: UiKeyboardEvent): boolean => {
    const { key, modifiers } = event;
    const mod = mac ? modifiers.meta : modifiers.ctrl;
    const wasReleased = released;
    if (key !== 'Shift') {
      released = false;
    }
    if (completing.takeKey(event)) {
      return true;
    }
    // A Mac may have Ctrl+Space for its input sources, so Option+Escape does it there too, as in its text fields.
    if (
      (key === ' ' && modifiers.ctrl && !modifiers.alt && !modifiers.meta) ||
      (mac && key === 'Escape' && modifiers.alt)
    ) {
      completing.ask();
      return true;
    }
    if (key === 'Escape') {
      if (model.simplify()) {
        return true;
      }
      // Left to what holds the editor, a dialog say, which may close on it.
      released = true;
      return false;
    }
    if (key === 'Tab') {
      if (readOnly.value || wasReleased || modifiers.ctrl || modifiers.alt || modifiers.meta) {
        return false;
      }
      run(modifiers.shift ? 'outdent' : 'indent');
      return true;
    }
    if (key === 'PageUp' || key === 'PageDown') {
      if (modifiers.ctrl || modifiers.alt || modifiers.meta) {
        return false;
      }
      model.move('page', key === 'PageUp' ? -1 : 1, modifiers.shift);
      return true;
    }
    const command = commandOf(event);
    if (command !== null) {
      run(command);
      return true;
    }
    if (mod && !modifiers.alt && !modifiers.shift && /^[cx]$/i.test(key)) {
      // The platform's own copy follows, with what `textInput` says.
      model.noteCopy();
      return false;
    }
    const edit = commandForKey(key, modifiers, mac ? 'mac' : 'other', false);
    switch (edit?.kind) {
      case 'move':
        model.move(
          edit.unit === 'vertical' ? 'row' : edit.unit === 'grapheme' ? 'character' : edit.unit,
          edit.direction,
          edit.extend
        );
        return true;
      case 'delete':
        model.delete(edit.unit === 'grapheme' || edit.unit === 'document' ? 'character' : edit.unit, edit.direction);
        return true;
      case 'newline':
        model.newline();
        return true;
      case 'selectAll':
        model.selectAll();
        return true;
      case 'undo':
        model.undo();
        return true;
      case 'redo':
        model.redo();
        return true;
    }
    if (!event.textFollows && isPrintable(key) && !modifiers.ctrl && !modifiers.meta) {
      type(key);
      return true;
    }
    return false;
  };

  const onKeyDown = claimKeys((event: UiKeyboardEvent): void => {
    if (takeKey(event)) {
      event.preventDefault();
      event.stopPropagation();
    }
  }, Object.keys(COMMAND_KEYS));

  // ------------------------------------------------------------------ the pointer

  let press: { at: number; x: number; y: number; count: number } | null = null;
  /** A drag: what it began on, and the selections beside it. */
  let drag: {
    readonly unit: 'character' | 'word' | 'line';
    readonly from: CodeSelection;
    readonly others: readonly CodeSelection[];
    x: number;
    y: number;
  } | null = null;
  let stopScrolling: (() => void) | null = null;

  /** A point on the canvas in the editor's own box, under whatever zoom it is drawn at. */
  const local = (event: { readonly x: number; readonly y: number }): { x: number; y: number } => {
    const seen: LayoutBox | null = host?.layoutBox() ?? null;
    if (seen === null) {
      return { x: event.x, y: event.y };
    }
    const scale = seen.width > 0 ? viewport.width / seen.width : 1;
    return { x: (event.x - seen.x) * scale, y: (event.y - seen.y) * scale };
  };

  const offsetAt = (x: number, y: number): number => {
    const { document } = model;
    const row = Math.floor((y + scroll.y - PAD) / rowHeight);
    if (row < 0) {
      return 0;
    }
    if (row >= document.rowCount) {
      return document.length;
    }
    const { line, part } = document.lineAtRow(row);
    return document.offsetOfLine(line) + model.options.columnAt(line, part, x + scroll.x - gutter - PAD);
  };

  const unitAt = (offset: number, unit: 'character' | 'word' | 'line'): CodeSelection =>
    unit === 'word' ? model.wordAt(offset) : unit === 'line' ? model.lineAt(offset) : { anchor: offset, head: offset };

  /** The line whose fold a press is on: its arrow, or the mark at its end. */
  const foldAt = (x: number, y: number): number | null => {
    const { document } = model;
    const row = Math.floor((y + scroll.y - PAD) / rowHeight);
    if (!folding.value || row < 0 || row >= document.rowCount) {
      return null;
    }
    const { line, part } = document.lineAtRow(row);
    const held = document.line(line);
    if (x < gutter) {
      return part === 0 && x >= gutter - PAD - FOLD_WIDTH && (held.folded > 0 || document.foldable(line)) ? line : null;
    }
    const mark = foldMark(font);
    const end = gutter + PAD - scroll.x + model.options.xOf(line, held.text.length, part) + mark.x;
    return held.folded > 0 && part === document.breaksOf(held).length && x >= end && x <= end + mark.width
      ? line
      : null;
  };

  /** A press on an arrow or a mark folds or opens, and is nothing else. */
  const pressFold = (at: { readonly x: number; readonly y: number }): boolean => {
    const line = foldAt(at.x, at.y);
    if (line === null) {
      return false;
    }
    model.setFolded(line, model.document.line(line).folded === 0);
    return true;
  };

  const onPointerDown = (event: UiPointerEvent): void => {
    if ((event.buttons & 1) === 0 || event.pointer.kind === 'touch') {
      return;
    }
    focus.focus();
    const at = local(event);
    if (pressFold(at)) {
      press = null;
      return;
    }
    const now = Date.now();
    const again =
      press !== null &&
      now - press.at <= MULTI_CLICK_MS &&
      Math.abs(press.x - at.x) <= MULTI_CLICK_SLOP &&
      Math.abs(press.y - at.y) <= MULTI_CLICK_SLOP;
    press = { at: now, x: at.x, y: at.y, count: again ? press!.count + 1 : 1 };
    const { modifiers } = event;
    const offset = offsetAt(at.x, at.y);
    const adding = !modifiers.shift && (modifiers.alt || (mac ? modifiers.meta : modifiers.ctrl));
    const turn = ((press.count - 1) % 3) + 1;
    const unit = gutter > 0 && at.x < gutter ? 'line' : turn === 1 ? 'character' : turn === 2 ? 'word' : 'line';
    const { all, main } = model.selections;
    const from = modifiers.shift ? { anchor: model.main.anchor, head: model.main.anchor } : unitAt(offset, unit);
    const others = adding ? all.filter((_, i) => turn === 1 || i !== main) : [];
    drag = { unit, from, others, x: at.x, y: at.y };
    extend();
  };

  /** Stretches the drag's selection to the pointer, by whole words or lines when it began on one. */
  function extend(): void {
    if (drag === null) {
      return;
    }
    const { from, unit, others } = drag;
    const to = unitAt(offsetAt(drag.x, drag.y), unit);
    const back = startOf(to) < startOf(from);
    model.select(
      [
        ...others,
        back
          ? { anchor: endOf(from), head: startOf(to) }
          : { anchor: startOf(from), head: Math.max(endOf(to), endOf(from)) }
      ],
      others.length,
      false
    );
  }

  const onPointerMove = (event: UiPointerEvent): void => {
    if (drag === null) {
      return;
    }
    if ((event.buttons & 1) === 0) {
      drag = null;
      return;
    }
    const at = local(event);
    if (at.x === drag.x && at.y === drag.y) {
      return;
    }
    drag.x = at.x;
    drag.y = at.y;
    extend();
    scrollWithDrag();
  };

  /** While a drag is held past an edge the text goes on under it, faster the further out. */
  function scrollWithDrag(): void {
    if (drag === null || stopScrolling !== null || host === null) {
      return;
    }
    const past = (value: number, low: number, high: number): number =>
      value < low ? value - low : value > high ? value - high : 0;
    const go = (): void => {
      stopScrolling = null;
      if (drag === null || host === null) {
        return;
      }
      const dx = past(drag.x, gutter, viewport.width);
      const dy = past(drag.y, 0, viewport.height);
      if (dx === 0 && dy === 0) {
        return;
      }
      const before = scroll;
      const speed = (by: number): number => Math.sign(by) * Math.min(60, 2 + Math.abs(by) * 0.4);
      scrollTo(scroll.x + (dx === 0 ? 0 : speed(dx)), scroll.y + (dy === 0 ? 0 : speed(dy)));
      if (scroll.x !== before.x || scroll.y !== before.y) {
        extend();
      }
      stopScrolling = host.after(16, go);
    };
    go();
  }

  const onPointerUp = (): void => {
    drag = null;
    stopScrolling?.();
    stopScrolling = null;
  };

  const onClick = (event: UiPointerEvent): void => {
    // A finger scrolls the text, so its caret waits for a tap to be one.
    if (event.pointer.kind === 'touch') {
      const at = local(event);
      focus.focus();
      if (!pressFold(at)) {
        const offset = offsetAt(at.x, at.y);
        model.select([{ anchor: offset, head: offset }], 0, false);
      }
    }
  };

  // ------------------------------------------------------------------ find

  /** The matches among some lines: all of them, or in the lines that are not folded away. */
  const matchesIn = (from: number, to: number, all = false): CodeSelection[] => {
    const found: CodeSelection[] = [];
    if (query === null || query.text === '') {
      return found;
    }
    const { matchCase } = query;
    const needle = matchCase ? query.text : query.text.toLowerCase();
    const start = model.document.offsetOfLine(from);
    const look = ({ text: line }: { readonly text: string }, offset: number): void => {
      const lower = matchCase ? line : line.toLowerCase();
      // Some letters change length with case, which would put the match beside its text.
      const hay = lower.length === line.length ? lower : line;
      for (let at = hay.indexOf(needle); at >= 0; at = hay.indexOf(needle, at + needle.length)) {
        found.push({ anchor: offset + at, head: offset + at + needle.length });
      }
    };
    if (all) {
      let offset = start;
      model.document.each(from, to, line => {
        look(line, offset);
        offset += line.text.length + 1;
      });
    } else {
      model.document.eachShown(from, (line, index, offset) => {
        if (index < to) {
          look(line, start + offset);
        }
        return index + 1 < to;
      });
    }
    return found;
  };
  /** Every match in the text as it now is; looked for again only once the text or the query changed. */
  let found: { readonly text: string; readonly query: object | null; readonly all: CodeSelection[] } | null = null;
  const everyMatch = (): CodeSelection[] => {
    const value = model.document.text;
    if (found !== null && found.query === query && found.text === value) {
      return found.all;
    }
    const all = matchesIn(0, model.document.lineCount, true);
    found = { text: value, query, all };
    return all;
  };

  const find: FindSource = {
    search: (wanted, { matchCase }) => {
      query = { text: wanted, matchCase };
      draw();
      return everyMatch().length;
    },
    activate: index => {
      const match = everyMatch()[index];
      if (match !== undefined) {
        model.select([match], 0, false);
        centre(caretAt(match.anchor).row);
      }
    },
    clear: () => {
      query = null;
      found = null;
      draw();
    },
    replace: (index, replacement) => {
      const match = everyMatch()[index];
      if (match !== undefined) {
        model.edit([{ from: match.anchor, to: match.head, insert: replacement }]);
      }
      return everyMatch().length;
    },
    replaceAll: replacement => {
      const all = everyMatch();
      return model.edit(all.map(match => ({ from: match.anchor, to: match.head, insert: replacement })))
        ? all.length
        : 0;
    }
  };

  /** Brings a row to the middle, unless it is comfortably in view. */
  function centre(row: number, always = false): void {
    const y = PAD + row * rowHeight;
    if (always || y < scroll.y + rowHeight || y + 2 * rowHeight > scroll.y + viewport.height) {
      scrollTo(scroll.x, y - (viewport.height - rowHeight) / 2);
    }
    revealCaretAcross();
    draw();
  }

  function revealCaretAcross(): void {
    const { x } = caretAt(model.main.head);
    if (!wrap.value && (x - gutter < scroll.x || x + 4 * PAD > scroll.x + viewport.width)) {
      scrollTo(x - viewport.width / 2, scroll.y);
    }
  }

  // ------------------------------------------------------------------ the handle

  function positionOf(offset: number): CodePosition {
    const { line, column } = model.document.position(offset);
    return { line: line + 1, column: column + 1 };
  }

  const has = (line: number): boolean => Number.isInteger(line) && line >= 1 && line <= model.document.lineCount;

  const handle: CodeEditorHandle = {
    get text() {
      return model.document.text;
    },
    get lineCount() {
      return model.document.lineCount;
    },
    get selections() {
      return model.selections.all;
    },
    get main() {
      return model.main;
    },
    get canUndo() {
      return model.canUndo;
    },
    get canRedo() {
      return model.canRedo;
    },
    positionOf,
    offsetOf: ({ line, column }) => model.document.offset(line - 1, column - 1),
    select: next => {
      model.select(Array.isArray(next) ? (next as readonly CodeSelection[]) : [next as CodeSelection]);
    },
    insert: value => void model.insert(value),
    edit: changes => {
      checkChanges(changes, model.document.length);
      model.edit(changes);
    },
    run,
    get foldedLines() {
      return model.document.folds().map(({ line }) => line + 1);
    },
    fold: line => folding.value && has(line) && model.setFolded(line - 1, true),
    unfold: line => has(line) && model.setFolded(line - 1, false),
    revealLine: line => {
      const at = Math.max(0, Math.min(Math.trunc(line) - 1, model.document.lineCount - 1));
      model.reveal(at);
      const y = PAD + model.document.rowOfLine(at) * rowHeight;
      scrollTo(scroll.x, y - (viewport.height - rowHeight) / 2);
      draw();
    },
    focus: () => focus.focus(),
    find
  };
  ctx.onMount(() => inputs.editorRef.value?.(handle));
  ctx.onUnmount(() => inputs.editorRef.value?.(null));

  // ------------------------------------------------------------------ the tree

  const caretKeys = mapped(carets, all => all.map((_, i) => i));

  mirroredText.next(mirrored().text);
  return ScrollView(
    {
      ...layoutOf(inputs),
      ref: focus.ref,
      modifiers: modifiersOf(inputs, view, ...(flush ? [CONTROL_FOCUS_RING] : [CONTROL_FOCUS_RING, CONTROL_EDGE])),
      scrollX,
      scrollY,
      // Code reads left to right whatever the interface around it does.
      textDirection: 'ltr',
      focusable: true,
      cursor: 'text',
      ...(flush ? {} : { backgroundColor: 'controlBackground', borderRadius: 6 }),
      // While the list is up the editor is its combobox: it controls the list, and the row the keys are on is what is read.
      role: mapped(completing.popup, open => (open === null ? ('textbox' as const) : ('combobox' as const))),
      controls: mapped(completing.popup, open => open?.list ?? null),
      activeDescendant: mapped(completing.popup, open => open?.active ?? null),
      autocomplete: mapped(completing.popup, open => (open === null ? undefined : ('list' as const))),
      label: orWord(inputs.label, say('gesso.codeEditor.label')),
      description: combined([readOnly, say('gesso.codeEditor.keys')], ([locked, keys]) => (locked ? '' : keys)),
      states: combined([readOnly, completing.popup], ([locked, open]) => [
        ...(locked ? ['readonly' as const] : []),
        ...(open === null ? [] : ['expanded' as const])
      ]),
      valueText: mirroredText,
      textInput,
      onKeyDown,
      onBeforeInput,
      onPaste: (event: UiPasteEvent) => {
        model.paste(event.text);
        event.preventDefault();
      },
      onCompositionStart: () => model.compose(''),
      onCompositionUpdate: (event: UiCompositionEvent) => model.compose(event.text, event.caret),
      onCompositionEnd: (event: UiCompositionEvent) => {
        model.commit(event.text);
        completing.typed(event.text);
        restartBlink();
      },
      onPointerDown,
      onPointerMove,
      onPointerUp,
      onPointerCancel: onPointerUp,
      onClick
    },
    Box(
      { position: 'relative', width: contentWidth, height: contentHeight, flexShrink: 0 },
      // Each strip with its own numbers beside it: a column of them down the side would be one thing to the scroller,
      // and a strip coming into it would have all the text beside it drawn again.
      each(
        slots,
        slot => slot.id,
        slot =>
          Box(
            { position: 'absolute', left: 0, top: slot.top, width: contentWidth, height: slot.height },
            Paint({
              hitTestable: false,
              position: 'absolute',
              left: layerLeft,
              top: 0,
              width: layerWidth,
              height: slot.height,
              paint: slot.paint
            }),
            // Over the text, which goes under it when it is scrolled across.
            Box(
              {
                position: 'sticky',
                left: 0,
                width: gutterWidth,
                height: slot.height,
                zIndex: 1,
                cursor: 'default',
                backgroundColor: flush ? 'background' : 'controlBackground'
              },
              Paint({ hitTestable: false, width: gutterWidth, height: slot.height, paint: slot.numbers })
            )
          )
      ),
      each(
        caretKeys,
        i => i,
        i =>
          Box({
            position: 'absolute',
            left: mapped(carets, all => all[i]?.x ?? 0),
            top: mapped(carets, all => all[i]?.y ?? 0),
            width: CARET_WIDTH,
            height: caretHeight,
            backgroundColor: 'controlForeground',
            opacity: shown
          })
      ),
      Text({ text: told, role: 'status', live: 'polite', position: 'absolute', width: 1, height: 1, opacity: 0 })
    )
  );
}

/** Hands the editor its host: the size, the scroll, the theme, the focus and the clock all come from there. */
const codeView = defineModifier<{ attach(host: UiModifierHost): void }>({
  name: 'codeEditor',
  attach: (host, args) => args.attach(host)
});

function indentWith(tabs: boolean, size: number): string {
  return tabs ? '\t' : ' '.repeat(Math.max(1, Math.round(size)));
}

function fontOf(family: string, size: number, tabSize: number, text: TextService): CodeFont {
  const style = { fontFamily: family, fontSize: size };
  const width = (value: string): number => (value === '' ? 0 : text.widthOf(value, style));
  const wide = width('W');
  const even = Math.abs(wide - width('i')) < 0.01 && Math.abs(wide - width('.')) < 0.01;
  return { family, size, tabSize, width, advance: even ? wide : 0, space: width(' ') };
}

function sameFont(a: CodeFont, b: CodeFont): boolean {
  return (
    a.family === b.family &&
    a.size === b.size &&
    a.tabSize === b.tabSize &&
    a.advance === b.advance &&
    a.space === b.space
  );
}

function checkChanges(changes: readonly CodeChange[], length: number): void {
  let end = 0;
  for (const { from, to } of changes) {
    if (!(from >= end && to >= from && to <= length)) {
      throw new Error(
        `CodeEditor.edit: a change from ${from} to ${to} overlaps the one before it, is out of order, ` +
          `or reaches past the text's ${length} characters.`
      );
    }
    end = to;
  }
}

function reportLanguage(error: unknown): void {
  console.error('CodeEditor: the language threw, so the text is drawn without its colours.', error);
}

import { BehaviorSubject, type Observable } from 'rxjs';
import { Box, Column, Row, Text, type UiChild, type UiKeyboardEvent, type UiNode, type UiWheelEvent } from 'gesso-core';
import { each, type ComponentContext, type OverlayRect } from 'gesso-framework';

import { combined, mapped } from '../derived';
import type { Say } from '../messages';
import { useOverlay } from '../overlay';
import { matching, wordBefore, wordsOf, type CodeCompletion, type CodeCompletionSource } from './completion';
import { CODE_TOKEN_KINDS, type CodeTokenKind } from './language';
import type { CodeModel, ModelChange } from './model';
import type { CodeInk } from './paint';
import { isCaret, startOf, endOf } from './selection';

/** Rows the list shows at once. */
const SHOWN = 8;
const ROW = 26;
const WIDTH = 340;
/** How many lines each way of the caret `words` reads. */
const NEAR = 1000;

/** What the list needs of the editor it is over. */
export interface CompletingHost {
  readonly model: CodeModel;
  source(): CodeCompletionSource | undefined;
  /** The characters that open the list by themselves. */
  triggers(): string;
  node(): UiNode | null;
  /** Where an offset's caret is in the editor's box; null when it is out of view. */
  rectOf(offset: number): OverlayRect | null;
  kindAt(offset: number): CodeTokenKind | null;
  ink(): CodeInk | null;
  /** The font, as the text is drawn. */
  font(): { readonly family: string; readonly size: number };
}

/** The list over an editor: what is asked, what is shown and what its keys do. */
export interface Completing {
  /** What the editor says it controls while the list is up: the list, and the row its keys are on. */
  readonly popup: Observable<{ readonly list: UiNode | null; readonly active: UiNode | null } | null>;
  /** Text was typed at the carets. */
  typed(text: string): void;
  /** The text or the carets changed, however that came about. */
  changed(change: ModelChange): void;
  /** The view moved under the list. */
  moved(): void;
  /** Opens the list at the caret, asked for. */
  ask(): boolean;
  /** A key while the list is up. True when it was the list's. */
  takeKey(event: UiKeyboardEvent): boolean;
  close(): void;
}

/** A word being completed: where it starts, and what can be written there. */
interface Session {
  /** Moves with what other carets put in before it. */
  from: number;
  word: string;
  /** Opened with nothing typed, so it stays up with nothing typed. */
  readonly bare: boolean;
  readonly asked: boolean;
  /** Null until the source has answered. */
  all: readonly CodeCompletion[] | null;
  readonly stop: AbortController;
}

interface Shown {
  readonly items: readonly CodeCompletion[];
  /** The row the keys are on, and the first in view. */
  readonly index: number;
  readonly top: number;
}

export function useCompleting(ctx: ComponentContext, host: CompletingHost, say: Say): Completing {
  const { model } = host;
  const overlay = useOverlay(ctx, 'code-completion');
  const shown = new BehaviorSubject<Shown | null>(null);
  const rect = new BehaviorSubject<OverlayRect | undefined>(undefined);
  const listNode = new BehaviorSubject<UiNode | null>(null);
  const rows = new Map<CodeCompletion, UiNode>();
  const rowsChanged = new BehaviorSubject(0);
  let session: Session | null = null;
  let failed = false;

  /** The main caret's word, where it starts, and the line before it; null with something selected. */
  const place = (): { word: string; from: number; before: string } | null => {
    const { main, document } = model;
    if (!isCaret(main)) {
      return null;
    }
    const { line, column } = document.position(main.head);
    const before = document.line(line).text.slice(0, column);
    const word = wordBefore(before);
    return { word, from: main.head - word.length, before };
  };

  const close = (): void => {
    session?.stop.abort();
    session = null;
    if (shown.value !== null) {
      shown.next(null);
      overlay.hide();
    }
  };

  /** Shows what the word leaves of the answer, from the top. */
  const show = (): void => {
    if (session === null || session.all === null) {
      return;
    }
    const items = matching(session.all, session.word);
    // Nothing is only worth saying to somebody who asked.
    if (items.length === 0 && !session.asked) {
      if (shown.value !== null) {
        shown.next(null);
        overlay.hide();
      }
      return;
    }
    const opening = shown.value === null;
    shown.next({ items, index: 0, top: 0 });
    if (opening) {
      moved();
      if (session === null) {
        return;
      }
      const node = host.node();
      overlay.show(list(), {
        anchor: node,
        anchorRect: rect,
        placement: 'bottom-start',
        fallbackPlacements: ['top-start'],
        offset: 4,
        // The names under the word they would replace: past the list's padding, its border and a row's own.
        alignOffset: -13,
        environment: node
      });
    }
  };

  const open = (asked: boolean): boolean => {
    const source = host.source();
    const at = place();
    close();
    if (source === undefined || at === null || model.options.readOnly) {
      return false;
    }
    const { line, column } = model.document.position(model.main.head);
    const stop = new AbortController();
    const mine: Session = { from: at.from, word: at.word, bare: at.word === '', asked, all: null, stop };
    session = mine;
    const answer = (all: readonly CodeCompletion[] | null | undefined): void => {
      if (session === mine) {
        mine.all = all ?? [];
        show();
      }
    };
    const fail = (error: unknown): void => {
      if (!stop.signal.aborted && !failed) {
        failed = true;
        console.error('CodeEditor: `completions` failed, so there is no list.', error);
      }
      answer(null);
    };
    try {
      const got = source({
        word: at.word,
        before: at.before,
        offset: model.main.head,
        line: line + 1,
        column: column + 1,
        asked,
        language: model.options.language,
        text: () => model.document.text,
        words: () => wordsAbout(line, at.word, at.before),
        signal: stop.signal
      });
      if (got !== null && got !== undefined && 'then' in got) {
        got.then(answer, fail);
      } else {
        answer(got);
      }
    } catch (error) {
      fail(error);
    }
    return true;
  };

  const wordsAbout = (line: number, word: string, before: string): readonly string[] => {
    const { document } = model;
    const found = new Set<string>();
    const typed = document.line(line).text;
    // The word being typed is one only where it stands elsewhere too.
    wordsOf(before.slice(0, before.length - word.length) + ' ' + typed.slice(before.length), found);
    for (let away = 1; away <= NEAR; away++) {
      if (line - away >= 0) {
        wordsOf(document.line(line - away).text, found);
      }
      if (line + away < document.lineCount) {
        wordsOf(document.line(line + away).text, found);
      }
    }
    return [...found];
  };

  const typed = (text: string): void => {
    if (session !== null || host.source() === undefined || text === '') {
      return;
    }
    const last = text[text.length - 1];
    const trigger = host.triggers().includes(last);
    if (!trigger && (place()?.word ?? '') === '') {
      return;
    }
    // Words in a comment and a string are prose: a list over them is in the way.
    const kind = host.kindAt(model.main.head - 1);
    if (kind !== 'comment' && kind !== 'string') {
      open(false);
    }
  };

  const changed = (change: ModelChange): void => {
    if (session === null) {
      return;
    }
    const at = place();
    // Another caret typing above moves the word, and nothing else about it.
    const moves = change.text && model.selections.all.length > 1 && at !== null && at.word.startsWith(session.word);
    if (moves && at !== null) {
      session.from = at.from;
    }
    if (change.composing || at === null || at.from !== session.from || (at.word === '' && !session.bare)) {
      close();
      return;
    }
    if (at.word !== session.word) {
      session.word = at.word;
      show();
    }
  };

  const moved = (): void => {
    if (session === null) {
      return;
    }
    const at = host.rectOf(session.from);
    if (at === null) {
      close();
    } else if (at.x !== rect.value?.x || at.y !== rect.value?.y) {
      rect.next(at);
    }
  };

  const pick = (one: CodeCompletion): void => {
    const word = session?.word ?? '';
    const { document, selections } = model;
    close();
    let end = 0;
    model.edit(
      selections.all.map(range => {
        // Where another caret has the same word before it, it is completed there too.
        const start = startOf(range) - word.length;
        const from = start >= end && document.slice(start, startOf(range)) === word ? start : startOf(range);
        end = endOf(range);
        return { from, to: end, insert: one.insert ?? one.label };
      })
    );
  };

  /** Puts the keys on a row, round the ends, and brings it into view. */
  const go = (index: number): void => {
    const { value } = shown;
    if (value !== null && value.items.length > 0) {
      const top = Math.max(index - SHOWN + 1, Math.min(value.top, index));
      shown.next({ ...value, index, top });
    }
  };

  const takeKey = (event: UiKeyboardEvent): boolean => {
    const { value } = shown;
    const { modifiers } = event;
    if (value === null || modifiers.ctrl || modifiers.meta || modifiers.alt || modifiers.shift) {
      return false;
    }
    const last = value.items.length - 1;
    switch (event.key) {
      case 'Escape':
        close();
        return true;
      case 'ArrowDown':
        go(value.index >= last ? 0 : value.index + 1);
        break;
      case 'ArrowUp':
        go(value.index <= 0 ? last : value.index - 1);
        break;
      case 'PageDown':
        go(Math.min(last, value.index + SHOWN));
        break;
      case 'PageUp':
        go(Math.max(0, value.index - SHOWN));
        break;
      case 'Enter':
      case 'Tab':
        if (last >= 0) {
          pick(value.items[value.index]);
        }
        break;
      default:
        return false;
    }
    if (last < 0) {
      // "No suggestions" is not in the way of the key.
      close();
      return false;
    }
    return true;
  };

  const onWheel = (event: UiWheelEvent): void => {
    const { value } = shown;
    if (value !== null) {
      const most = Math.max(0, value.items.length - SHOWN);
      const top = Math.max(0, Math.min(most, value.top + Math.sign(event.deltaY) * 2));
      shown.next({ ...value, top });
      event.preventDefault();
      event.stopPropagation();
    }
  };

  // ------------------------------------------------------------------ the list

  const NONE: readonly CodeCompletion[] = [];
  /** Each item's own key, since two can have the same label. */
  const keys = new WeakMap<CodeCompletion, number>();
  let nextKey = 0;
  const keyOf = (one: CodeCompletion): number => {
    let key = keys.get(one);
    if (key === undefined) {
      key = nextKey++;
      keys.set(one, key);
    }
    return key;
  };

  const row = (one: CodeCompletion): UiChild => {
    const { family, size } = host.font();
    const kind = one.kind === undefined ? undefined : host.ink()?.kinds[CODE_TOKEN_KINDS.indexOf(one.kind)];
    const at = mapped(shown, now => now?.items.indexOf(one) ?? -1);
    const lit = mapped(shown, now => now !== null && now.items[now.index] === one);
    return Row(
      {
        ref: node => {
          if (node === null) {
            rows.delete(one);
          } else {
            rows.set(one, node);
          }
          rowsChanged.next(rowsChanged.value + 1);
        },
        role: 'option',
        label: one.label,
        description: one.detail,
        states: mapped(lit, on => (on ? ['selected' as const] : [])),
        posInSet: mapped(at, index => index + 1),
        setSize: mapped(shown, now => now?.items.length ?? 0),
        height: ROW,
        paddingLeft: 8,
        paddingRight: 8,
        gap: 12,
        y: 'center',
        borderRadius: 4,
        cursor: 'pointer',
        backgroundColor: mapped(lit, on => (on ? 'controlBackgroundHovered' : 'transparent')),
        onClick: () => pick(one)
      },
      Text({
        text: one.label,
        fontFamily: family,
        fontSize: size,
        color: kind ?? 'controlForeground',
        flexGrow: 1,
        flexShrink: 1,
        minWidth: 0,
        maxLines: 1,
        textWrap: 'none',
        textOverflow: 'ellipsis'
      }),
      ...(one.detail === undefined
        ? []
        : [
            Text({
              text: one.detail,
              textStyle: 'bodySmall',
              color: 'textMuted',
              maxWidth: WIDTH / 2,
              maxLines: 1,
              textWrap: 'none',
              textOverflow: 'ellipsis'
            })
          ])
    );
  };

  const list = (): UiChild =>
    Column(
      {
        ref: node => listNode.next(node),
        role: 'listbox',
        label: say('gesso.codeEditor.completions'),
        // A press is a pick, not the start of selecting text, which would take the keyboard from the editor.
        selectable: false,
        position: 'relative',
        width: WIDTH,
        padding: 4,
        backgroundColor: 'controlBackground',
        borderWidth: 1,
        borderColor: 'border',
        borderRadius: 8,
        textDirection: 'ltr',
        onWheel
      },
      each(
        mapped(shown, now => now?.items.slice(now.top, now.top + SHOWN) ?? NONE),
        keyOf,
        one => row(one)
      ),
      mapped(shown, now =>
        now?.items.length === 0
          ? [Text({ key: 'none', text: say('gesso.codeEditor.noCompletions'), color: 'textMuted', padding: 6 })]
          : []
      ),
      // How far down the list the rows in view are.
      Box({
        position: 'absolute',
        right: 2,
        top: mapped(shown, now => 4 + (now === null ? 0 : (now.top / Math.max(1, now.items.length)) * SHOWN * ROW)),
        width: 3,
        height: mapped(shown, now =>
          now === null || now.items.length <= SHOWN ? 0 : Math.max(12, (SHOWN / now.items.length) * SHOWN * ROW)
        ),
        borderRadius: 2,
        backgroundColor: 'controlBorder'
      })
    );

  return {
    popup: combined([shown, listNode, rowsChanged], ([now, node]) =>
      now === null ? null : { list: node, active: rows.get(now.items[now.index]) ?? null }
    ),
    typed,
    changed,
    moved,
    ask: () => open(true),
    takeKey,
    close
  };
}

import type { Observable } from 'rxjs';

import { computed, input, type ComponentContext, type Inputs, FindService, internalState } from 'gesso-framework';
import {
  Button,
  Column,
  EditableText,
  Row,
  Text,
  type UiChild,
  type UiNode,
  type UiKeyboardEvent,
  type UiSemanticState,
  type UiTextChangeEvent
} from 'gesso-core';
import { map } from 'rxjs';
import { CONTROL_FOCUS_RING, keymap } from './internals';
import { trackFocus } from './focus';
import { orWord, wordsFor } from './messages';

/**
 * The bar Ctrl/Cmd+F opens.
 *
 * F2 built the search and left the bar to this tier, and every app that
 * wanted find had to write the same forty lines. The framework knows a
 * session is open (`FindService`); this is what it looks like.
 *
 * It positions itself over the app rather than in the flow, so opening
 * one does not reflow the page underneath it.
 *
 * With a `FindSource` that replaces (`FindService.setSource`), the bar
 * grows a second row: a field for the replacement, Replace and Replace
 * all. A toggle at its start shows and hides that row, and
 * `FindService.openReplace` opens the bar with it showing.
 */
export interface FindBarProps {
  /** Distance from the top and right edges. */
  inset?: number;
  placeholder?: string;
}

export function FindBar(inputs: Inputs<FindBarProps>, ctx: ComponentContext): UiChild {
  const inset = input(inputs.inset, 12);
  const say = wordsFor(ctx);
  const placeholder = orWord(inputs.placeholder, say('gesso.findBar.label'));
  const find = ctx.inject(FindService);
  const query = internalState('');
  const focus = trackFocus(ctx);

  const search = (value: string): void => {
    query.value = value;
    find.search(value);
  };
  // The field echoes what is typed at once, and follows the service as
  // well: closing a session clears the query, and a field that kept its
  // own copy reopened showing the old words over "No results".
  ctx.effect(find.query, value => {
    query.value = value;
  });

  // The node this bar handed the service, so unmounting takes back its
  // own registration and never another bar's.
  let field: UiNode | null = null;
  const register = (node: UiNode | null): void => {
    if (node !== null) {
      field = node;
      registered.set(find, node);
      find.setField(node);
      return;
    }
    if (field !== null && registered.get(find) === field) {
      registered.delete(find);
      find.setField(null);
    }
    field = null;
  };

  const noResults = say('gesso.findBar.noResults');
  const stepOf = say('gesso.stepOf', { step: find.activeMatch, count: find.matchCount });
  const counter = computed(read => (read(find.matchCount) === 0 ? noResults.value : stepOf.value));

  const replacement = internalState('');
  const replaced = say('gesso.findBar.replaced', { count: find.replaced.pipe(map(n => n ?? 0)) });
  const replacedText = computed(read => (read(find.replaced) === null ? '' : replaced.value));
  const replaceOne = (): void => find.replace(replacement.value);
  const replaceAll = (): void => {
    find.replaceAll(replacement.value);
  };
  const keys = (event: UiKeyboardEvent, enter: () => void, modEnter?: () => void) =>
    keymap({
      Enter: () => (modEnter !== undefined && (event.modifiers.meta || event.modifiers.ctrl) ? modEnter() : enter()),
      Escape: () => find.close()
    })(event);

  const findRow = Row(
    { gap: 8, y: 'center' },
    toggle('⌄', say('gesso.findBar.toggleReplace'), find.replacing, () => find.setReplacing(!find.replacing.value), {
      visible: find.canReplace,
      expanded: true
    }),
    EditableText({
      // The store keeps the node until the runtime installs the
      // controller, which is why opening a session can put the caret
      // here on the frame it opens.
      ref: (node: UiNode | null) => {
        focus.ref(node);
        register(node);
      },
      modifiers: [CONTROL_FOCUS_RING],
      value: query,
      placeholder,
      textWrap: 'none',
      minWidth: 160,
      padding: 6,
      borderRadius: 6,
      borderWidth: 1,
      borderColor: 'controlBorder',
      backgroundColor: 'controlBackground',
      color: 'controlForeground',
      role: 'searchbox',
      label: say('gesso.findBar.field'),
      onInput: (event: UiTextChangeEvent) => search(event.value),
      // Enter is the app's in a single-line field, so it steps.
      onKeyDown: (event: UiKeyboardEvent) => keys(event, () => (event.modifiers.shift ? find.previous() : find.next()))
    }),
    Text({ text: counter, color: 'textMuted', textStyle: 'bodySmall', selectable: false }),
    toggle('Aa', say('gesso.findBar.matchCase'), find.matchCase, () => find.setMatchCase(!find.matchCase.value)),
    step('‹', say('gesso.findBar.previous'), () => find.previous()),
    step('›', say('gesso.findBar.next'), () => find.next()),
    step('✕', say('gesso.findBar.close'), () => find.close())
  );

  // Indented past the toggle, so the two fields line up.
  const replaceRow = Row(
    { gap: 8, y: 'center', paddingLeft: 34, visible: computed(read => read(find.replacing) && read(find.canReplace)) },
    EditableText({
      modifiers: [CONTROL_FOCUS_RING],
      value: replacement,
      placeholder: say('gesso.findBar.replaceField'),
      textWrap: 'none',
      minWidth: 160,
      padding: 6,
      borderRadius: 6,
      borderWidth: 1,
      borderColor: 'controlBorder',
      backgroundColor: 'controlBackground',
      color: 'controlForeground',
      role: 'textbox',
      label: say('gesso.findBar.replaceField'),
      onInput: (event: UiTextChangeEvent) => (replacement.value = event.value),
      // Enter replaces the active match; Mod+Enter replaces them all.
      onKeyDown: (event: UiKeyboardEvent) => keys(event, replaceOne, replaceAll)
    }),
    action(say('gesso.findBar.replace'), replaceOne),
    action(say('gesso.findBar.replaceAll'), replaceAll),
    Text({ text: replacedText, color: 'textMuted', textStyle: 'bodySmall', selectable: false })
  );

  return Column(
    {
      visible: find.open,
      position: 'absolute',
      top: inset.value,
      right: inset.value,
      gap: 8,
      padding: 8,
      backgroundColor: 'surface',
      borderColor: 'border',
      borderWidth: 1,
      borderRadius: 8,
      role: 'search',
      label: say('gesso.findBar.label')
    },
    findRow,
    replaceRow
  );
}

/**
 * Which field each session's service was last handed by a bar.
 *
 * `FindService` keeps one field and offers no way to ask whose it is,
 * so the bars keep the answer between them. Without it a bar that
 * unmounted cleared the field whoever had registered it, and the bar
 * still on screen no longer took the caret when a session opened.
 */
const registered = new WeakMap<FindService, UiNode>();

function step(glyph: string, label: Observable<string>, press: () => void) {
  return Button({
    text: glyph,
    width: 26,
    height: 26,
    x: 'center',
    y: 'center',
    borderRadius: 6,
    backgroundColor: 'controlBackground',
    color: 'controlForeground',
    borderWidth: 1,
    borderColor: 'controlBorder',
    role: 'button',
    label,
    onClick: press
  });
}

/**
 * A button that is on or off: match case, and the replace row. Its
 * `pressed` state (or `expanded`, for the one that shows a row) is what
 * a screen reader announces, and it is filled while on.
 */
function toggle(
  glyph: string,
  label: Observable<string>,
  on: Observable<boolean>,
  press: () => void,
  options: { readonly visible?: Observable<boolean>; readonly expanded?: boolean } = {}
) {
  const state: UiSemanticState = options.expanded === true ? 'expanded' : 'pressed';
  return Button({
    text: glyph,
    width: 26,
    height: 26,
    x: 'center',
    y: 'center',
    borderRadius: 6,
    backgroundColor: on.pipe(map(o => (o ? 'controlBackgroundPressed' : 'controlBackground'))),
    color: 'controlForeground',
    borderWidth: 1,
    borderColor: 'controlBorder',
    role: 'button',
    label,
    states: on.pipe(map(o => (o ? [state] : []))),
    ...(options.visible === undefined ? {} : { visible: options.visible }),
    onClick: press
  });
}

/** A button with words on it: Replace, Replace all. */
function action(label: Observable<string>, press: () => void) {
  return Button({
    text: label,
    height: 26,
    paddingLeft: 10,
    paddingRight: 10,
    y: 'center',
    borderRadius: 6,
    backgroundColor: 'controlBackground',
    color: 'controlForeground',
    borderWidth: 1,
    borderColor: 'controlBorder',
    role: 'button',
    label,
    onClick: press
  });
}

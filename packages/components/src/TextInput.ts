import { BehaviorSubject, type Observable } from 'rxjs';
import {
  type UiNodeRef,
  Column,
  EditableText,
  Text,
  type UiChild,
  type UiKeyboardEvent,
  type UiTextChangeEvent,
  type UiInputMode,
  type UiSemanticState
} from 'gesso-core';

import { input, themeTokenCell, type ComponentContext, type Inputs } from 'gesso-framework';
import { combined, mapped } from './derived';
import { controlled } from './controlled';
import { controlTokens } from './tokens';
import { trackFocus } from './focus';
import { controlDescription, controlMessage } from './message';
import {
  CONTROL_FOCUS_RING,
  borderToken,
  foregroundToken,
  keymap,
  layoutOf,
  type ControlLayoutProps,
  modifiersOf
} from './internals';

/**
 * A field the user types into: a label, the field, and the message
 * under it.
 *
 * The typing itself is F2's — `EditableText` owns the caret, the
 * selection, IME composition and the clipboard, in the render worker.
 * What this adds is what a form needs: a name, validation state, a
 * description, and the semantics that let a screen reader read all
 * three.
 *
 * `TextArea` is this component with `multiline` on. There is no second
 * implementation, because there is no second behaviour.
 */
export interface TextInputProps extends ControlLayoutProps {
  /** Receives the node that *is* the control, for focus and anchoring. */
  ref?: UiNodeRef;
  value?: string;
  defaultValue?: string;
  onChange?: (value: string) => void;
  /** The field's name, shown above it and read by assistive technology. */
  label?: string;
  placeholder?: string;
  /** Shown under the field; read after the name. Replaced by `error`. */
  description?: string;
  /** Marks the field invalid and replaces the description. */
  error?: string;
  disabled?: boolean;
  readOnly?: boolean;
  required?: boolean;
  /** Enter inserts a newline instead of submitting. */
  multiline?: boolean;
  /**
   * A password field: what is typed is drawn as bullets, copy and cut
   * take nothing, and the browser edits it as a password input, so the
   * platform does not autocorrect, remember or read out the text.
   * `onChange` still receives the real value. A secret field is one
   * line, whatever `multiline` says.
   */
  secret?: boolean;
  /**
   * Which keyboard a phone shows: `'email'`, `'tel'`, `'url'`,
   * `'numeric'`, `'decimal'`, `'search'`; the full one when left out.
   */
  inputMode?: UiInputMode;
  /**
   * Whether the platform checks spelling and offers corrections. On by
   * default in a `TextArea`, which is for prose, and off in a
   * `TextInput`, which is more often a name or a code. Never on for a
   * secret field.
   */
  spellCheck?: boolean;
  /**
   * Enter in a single-line field. In a multiline one Enter is a new
   * line, so it is Command-Enter or Control-Enter there, either on every
   * platform as `Mod` is in `UiShortcuts`: the convention a comment box
   * or a chat composer has taught.
   */
  onSubmit?: () => void;
  /**
   * The field loses focus: Tab, a click elsewhere, the window left. A
   * field whose value is taken as it is left, as a design tool's number
   * fields are, writes it here as well as on `onSubmit`, so what was
   * typed is not lost when the person moves on without Enter.
   */
  onBlur?: () => void;
  /**
   * Escape in the field: what was typed since it got focus is put back
   * (`onChange` hears the value it had), then this is called. A field
   * taken as it is left uses it to write nothing, as a design tool's
   * number fields drop what was typed on Escape. Without it Escape is
   * left to what holds the field.
   */
  onCancel?: () => void;
  /**
   * The label is the field's name and is not drawn above it: for a
   * search field whose placeholder and place already say what it is.
   * It is still what a screen reader announces, as `Select`'s is.
   */
  labelHidden?: boolean;
}

export function TextInput(inputs: Inputs<TextInputProps>, ctx: ComponentContext): UiChild {
  return textField(inputs, ctx, false);
}

export type TextAreaProps = Omit<TextInputProps, 'multiline' | 'secret'>;

/** A text field several lines tall: `TextInput` with `multiline` always on, and never `secret`. */
export function TextArea(inputs: Inputs<TextAreaProps>, ctx: ComponentContext): UiChild {
  return textField(inputs as Inputs<TextInputProps>, ctx, true);
}

function textField(inputs: Inputs<TextInputProps>, ctx: ComponentContext, forceMultiline: boolean): UiChild {
  const label = input(inputs.label, '');
  const labelHidden = inputs.labelHidden?.value === true;
  const description = input(inputs.description, '');
  const error = input(inputs.error, '');
  const disabled = input(inputs.disabled, false);
  const readOnly = input(inputs.readOnly, false);
  const required = input(inputs.required, false);
  const secret = forceMultiline ? new BehaviorSubject(false) : input(inputs.secret, false);
  const lines = forceMultiline ? new BehaviorSubject(true) : input(inputs.multiline, false);
  const multiline = combined([lines, secret], ([many, hidden]) => many && !hidden);
  const invalid = mapped(error, text => text.length > 0);
  const focus = trackFocus(ctx, inputs.ref);
  const value = controlled<string>({
    component: forceMultiline ? 'TextArea' : 'TextInput',
    name: 'value',
    source: inputs.value,
    initial: inputs.defaultValue,
    fallback: '',
    onChange: inputs.onChange
  });

  const submit = keymap({ Enter: () => inputs.onSubmit.value?.() });
  // What the field held as it got focus, for Escape to put back.
  let atFocus = value.current();
  const cancel = keymap({
    Escape: () => {
      if (value.current() !== atFocus) value.change(atFocus);
      inputs.onCancel.value?.();
    }
  });
  // One `field` radius serves this, the number field and a select's
  // trigger, so a theme that squares off its inputs squares all three.
  const tokens = themeTokenCell(controlTokens);

  return Column(
    { ...layoutOf(inputs), gap: 4 },
    mapped(label, text =>
      text.length === 0 || labelHidden
        ? []
        : [
            Text({
              text,
              color: foregroundToken(disabled),
              textStyle: 'bodySmall',
              selectable: false
            })
          ]
    ),
    EditableText({
      ref: focus.ref,
      modifiers: modifiersOf(inputs, tokens.modifier, CONTROL_FOCUS_RING),
      value: value.value,
      placeholder: inputs.placeholder,
      disabled,
      readOnly,
      multiline,
      secret,
      inputMode: inputs.inputMode,
      spellCheck: input(inputs.spellCheck, forceMultiline),
      // A single-line field scrolls its text rather than wrapping it.
      textWrap: mapped(multiline, on => (on ? 'word' : 'none')),
      backgroundColor: 'controlBackground',
      color: 'controlForeground',
      borderWidth: 1,
      borderColor: borderToken(invalid),
      borderRadius: tokens.select(t => t.radius.field),
      padding: 8,
      minHeight: combined([multiline, tokens.select(t => t.field.minHeight)], ([on, least]) =>
        on ? Math.max(72, least) : least
      ),
      role: 'textbox',
      label,
      // The error when there is one, so somebody arriving at a field
      // already marked wrong hears why rather than only that it is.
      description: controlDescription(error, description),
      states: states(invalid, required, readOnly),
      onInput: (event: UiTextChangeEvent) => value.change(event.value),
      onFocus: () => {
        atFocus = value.current();
      },
      onBlur: () => inputs.onBlur.value?.(),
      // Enter belongs to the app in a single-line field; in a
      // multiline one it belongs to the text, and the app has it only
      // with Command or Control held. Without that a TextArea, whose
      // props carry `onSubmit` like any field's, never called it.
      // A multiline field with no `onSubmit` leaves Command- and
      // Control-Enter to what holds it, which may submit it itself.
      onKeyDown: (event: UiKeyboardEvent) => {
        if (event.key === 'Escape' && inputs.onCancel.value !== undefined) cancel(event);
        else if (!lines.value || secret.value) submit(event);
        else if ((event.modifiers.meta || event.modifiers.ctrl) && inputs.onSubmit.value !== undefined) submit(event);
      }
    }),
    controlMessage(error, description)
  );
}

function states(
  invalid: Observable<boolean>,
  required: Observable<boolean>,
  readOnly: Observable<boolean>
): Observable<UiSemanticState[]> {
  return combined([invalid, required, readOnly], ([bad, must, locked]) => {
    const result: UiSemanticState[] = [];
    if (bad) {
      result.push('invalid');
    }
    if (must) {
      result.push('required');
    }
    if (locked) {
      result.push('readonly');
    }
    return result;
  });
}

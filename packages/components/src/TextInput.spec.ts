import { describe, expect, it, vi } from 'vitest';

import { createComponent } from 'gesso-framework';
import { Column, type UiKeyboardEvent, type UiNode } from 'gesso-core';
import { renderTest } from 'gesso-testing';
import 'gesso-testing/matchers';

import { TextArea, TextInput } from './TextInput';

describe('TextArea, submitting', () => {
  it('submits on Command- or Control-Enter, and Enter alone is a new line', () => {
    const submits = vi.fn();
    const changes: string[] = [];
    const ui = renderTest(
      createComponent(TextArea, {
        label: 'Notes',
        defaultValue: '',
        onSubmit: submits,
        onChange: v => changes.push(v)
      }),
      { width: 400, height: 300 }
    );
    ui.fireEvent.focus(ui.getByRole('textbox'));
    ui.fireEvent.type('Hi');

    // `onSubmit` is on TextArea's props and was never called from one:
    // Enter is the text's in a multiline field, and nothing else asked.
    ui.fireEvent.keyDown('Enter', { meta: true });
    ui.fireEvent.keyDown('Enter', { ctrl: true });
    ui.frame();
    expect(submits).toHaveBeenCalledTimes(2);
    expect(changes.at(-1)).toBe('Hi');

    ui.fireEvent.keyDown('Enter');
    ui.frame();
    expect(submits).toHaveBeenCalledTimes(2);
    expect(changes.at(-1)).toBe('Hi\n');
  });

  it('does the same for a TextInput that is multiline', () => {
    const submits = vi.fn();
    const ui = renderTest(
      createComponent(TextInput, {
        label: 'Notes',
        multiline: true,
        onSubmit: submits
      }),
      {
        width: 400,
        height: 300
      }
    );
    ui.fireEvent.focus(ui.getByRole('textbox'));

    ui.fireEvent.keyDown('Enter');
    ui.fireEvent.keyDown('Enter', { ctrl: true });
    expect(submits).toHaveBeenCalledTimes(1);
  });

  it('leaves Command- and Control-Enter to what holds it when it has no onSubmit', () => {
    // A form that submits from its own key handler, as a commit message's box does.
    const heard: string[] = [];
    const changes: string[] = [];
    const ui = renderTest(
      Column(
        {
          onKeyDown: (event: UiKeyboardEvent) => {
            if (event.key !== 'Enter' || !(event.modifiers.meta || event.modifiers.ctrl)) return;
            heard.push(event.modifiers.meta ? 'Meta+Enter' : 'Ctrl+Enter');
            event.preventDefault();
          }
        },
        createComponent(TextArea, {
          label: 'Message',
          defaultValue: '',
          onChange: v => changes.push(v)
        })
      ),
      { width: 400, height: 300 }
    );
    ui.fireEvent.focus(ui.getByRole('textbox'));
    ui.fireEvent.type('Hi');

    ui.fireEvent.keyDown('Enter', { meta: true });
    ui.fireEvent.keyDown('Enter', { ctrl: true });
    ui.frame();
    expect(heard).toContain('Meta+Enter');
    expect(heard).toContain('Ctrl+Enter');
    expect(changes.at(-1)).toBe('Hi');
  });

  it('submits a single-line field on Enter with or without the modifier', () => {
    const submits = vi.fn();
    const ui = renderTest(createComponent(TextInput, { label: 'Email', onSubmit: submits }), {
      width: 400,
      height: 200
    });
    ui.fireEvent.focus(ui.getByRole('textbox'));

    ui.fireEvent.keyDown('Enter');
    ui.fireEvent.keyDown('Enter', { meta: true });
    expect(submits).toHaveBeenCalledTimes(2);
  });
});

describe('TextInput keyboard hints', () => {
  it('spellchecks a TextArea and not a TextInput unless asked, and passes the keyboard through', () => {
    const nodes: Record<string, UiNode | null> = {};
    const ref = (name: string) => (node: UiNode | null) => (nodes[name] = node);
    renderTest(
      Column(
        {},
        createComponent(TextArea, { label: 'Notes', ref: ref('area') }),
        createComponent(TextInput, {
          label: 'Email',
          inputMode: 'email',
          ref: ref('field')
        }),
        createComponent(TextInput, {
          label: 'Title',
          spellCheck: true,
          ref: ref('prose')
        })
      )
    );

    expect(nodes.area!.properties.get('spellCheck')).toBe(true);
    expect(nodes.field!.properties.get('spellCheck')).toBe(false);
    expect(nodes.field!.properties.get('inputMode')).toBe('email');
    expect(nodes.prose!.properties.get('spellCheck')).toBe(true);
  });
});

describe('TextInput, left', () => {
  it('tells onBlur when focus leaves it, with what was typed kept', () => {
    const left = vi.fn();
    const changes: string[] = [];
    const ui = renderTest(
      createComponent(TextInput, {
        label: 'Width',
        defaultValue: '',
        onBlur: left,
        onChange: v => changes.push(v)
      }),
      {
        width: 400,
        height: 200
      }
    );
    ui.fireEvent.focus(ui.getByRole('textbox'));
    ui.fireEvent.type('240');
    ui.frame();
    expect(left).not.toHaveBeenCalled();
    ui.fireEvent.blur();
    ui.frame();
    expect(left).toHaveBeenCalledTimes(1);
    expect(changes.at(-1)).toBe('240');
  });
});

describe('TextInput, cancelled', () => {
  it('puts back what it held as it got focus on Escape, then tells onCancel', () => {
    const cancelled = vi.fn();
    const changes: string[] = [];
    const ui = renderTest(
      createComponent(TextInput, {
        label: 'Width',
        defaultValue: '120',
        onCancel: cancelled,
        onChange: v => changes.push(v)
      }),
      {
        width: 400,
        height: 200
      }
    );
    ui.fireEvent.focus(ui.getByRole('textbox'));
    ui.fireEvent.type('4');
    ui.frame();
    expect(changes.at(-1)).not.toBe('120');
    ui.fireEvent.keyDown('Escape');
    ui.frame();
    expect(changes.at(-1)).toBe('120');
    expect(cancelled).toHaveBeenCalledTimes(1);
  });

  it('leaves Escape to what holds it without onCancel', () => {
    const changes: string[] = [];
    const ui = renderTest(
      createComponent(TextInput, {
        label: 'Width',
        defaultValue: '120',
        onChange: v => changes.push(v)
      }),
      { width: 400, height: 200 }
    );
    ui.fireEvent.focus(ui.getByRole('textbox'));
    ui.fireEvent.type('4');
    ui.fireEvent.keyDown('Escape');
    ui.frame();
    expect(changes.at(-1)).not.toBe('120');
  });
});

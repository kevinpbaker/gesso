import { BehaviorSubject, map } from 'rxjs';
import { describe, expect, it } from 'vitest';

import { Box, Button, Column, EditableText, Text, type UiTextChangeEvent } from 'gesso-core';
import { mountRuntime } from '../app/RuntimeTestUtils';
import { resultText } from './AgentSurface';
import { uiSurface, type UiHost } from './ui';

/**
 * A small form on a real runtime: a field, a checkbox that toggles, a
 * button that counts, and a disabled one. The host is what the render
 * worker builds, with the test's manual clock for `flush`.
 */
function form() {
  const presses = new BehaviorSubject(0);
  const wrap = new BehaviorSubject(false);
  const name = new BehaviorSubject('Ada');
  const mounted = mountRuntime(
    Column(
      Text({ text: 'Settings' }),
      // Controlled, as every real field is: the edit comes back as a
      // value the application writes.
      EditableText({ value: name, label: 'Name', onInput: (event: UiTextChangeEvent) => name.next(event.value) }),
      Box({
        role: 'checkbox',
        label: 'Wrap lines',
        states: wrap.pipe(map(on => (on ? ['checked' as const] : []))),
        width: 20,
        height: 20,
        onClick: () => wrap.next(!wrap.value)
      }),
      Button({ text: presses.pipe(map(count => `Pressed ${count}`)), onClick: () => presses.next(presses.value + 1) }),
      Button({ text: 'Delete', disabled: true, onClick: () => presses.next(-1) }),
      Button({ text: 'Delete all', onClick: () => {} })
    ),
    {}
  );
  mounted.frame(0);
  const host: UiHost = {
    semanticsTree: () => mounted.runtime.semanticsTree(),
    focusedNodeId: () => mounted.runtime.focusedNodeId(),
    applySemanticsAction: action => mounted.runtime.applySemanticsAction(action),
    key: (key, modifiers) => {
      mounted.runtime.input.keyboard.keyDown(key, modifiers);
      mounted.runtime.input.keyboard.keyUp(key, modifiers);
    },
    flush: () => mounted.frame()
  };
  const surface = uiSurface(() => host, { quietMs: 1, settleMs: 100 });
  const text = async (name: string, args: Record<string, unknown> = {}) => {
    const result = await surface.call(name, args);
    return { error: result.isError, text: resultText(result) };
  };
  return { surface, text, presses, wrap, name };
}

describe('the screen as tools', () => {
  it('reads the screen as an outline a model can act on', async () => {
    const { text } = form();
    const { text: outline } = await text('ui_snapshot');

    expect(outline).toMatch(/^- text "Settings" \[[^\]]+\]$/m);
    expect(outline).toMatch(/^- textbox "Name" value="Ada" \[[^\]]+\]$/m);
    expect(outline).toMatch(/^- checkbox "Wrap lines" \[[^\]]+\]$/m);
    expect(outline).toMatch(/^- button "Pressed 0" \[[^\]]+\]$/m);
    expect(outline).toMatch(/^- button "Delete" \(disabled\) \[[^\]]+\]$/m);
  });

  it('presses a control by role and name, as a click would, and shows what changed', async () => {
    const { text, presses, wrap } = form();

    const after = await text('ui_press', { role: 'checkbox', name: 'wrap lines' });
    expect(after.error).toBe(false);
    expect(wrap.value).toBe(true);
    expect(after.text).toMatch(/- checkbox "Wrap lines" \[checked\]/);

    expect((await text('ui_press', { name: 'Pressed 0' })).text).toContain('button "Pressed 1"');
    expect(presses.value).toBe(1);
  });

  it('presses by ref, a short one that names the same control from one snapshot to the next', async () => {
    const { text, presses } = form();
    const ref = /button "Pressed 0" \[([^\]]+)\]/.exec((await text('ui_snapshot')).text)![1];
    expect(ref).toMatch(/^e\d+$/);

    const after = (await text('ui_press', { ref })).text;
    expect(presses.value).toBe(1);
    expect(after).toContain(`button "Pressed 1" [${ref}]`);
  });

  it('fills a field, and shows it focused with its new text', async () => {
    const { text, name } = form();
    const after = await text('ui_type', { role: 'textbox', name: 'Name', text: 'Grace Hopper' });
    expect(after.error).toBe(false);
    expect(after.text).toMatch(/textbox "Name" value="Grace Hopper" \[[^\]]+\] \(focused\)/);
    expect(name.value).toBe('Grace Hopper');
  });

  it('will not press a disabled control', async () => {
    const { text, presses } = form();
    const result = await text('ui_press', { role: 'button', name: 'Delete' });
    expect(result).toEqual({ error: true, text: 'button "Delete" is disabled.' });
    expect(presses.value).toBe(0);
  });

  it('prefers the exact name, and lists the candidates when a name is ambiguous', async () => {
    const { text } = form();
    // "Delete" names the disabled button exactly, not "Delete all".
    expect((await text('ui_press', { name: 'delete' })).text).toBe('button "Delete" is disabled.');
    const ambiguous = await text('ui_press', { name: 'del' });
    expect(ambiguous.error).toBe(true);
    expect(ambiguous.text).toMatch(
      /^2 controls are "del": button "Delete" \[.+\]; button "Delete all" \[.+\]\. Use a ref\.$/
    );
  });

  it('says what is there when nothing matches, and when a ref has gone', async () => {
    const { text } = form();
    const missing = await text('ui_press', { role: 'button', name: 'Publish' });
    expect(missing.text).toMatch(/^Nothing on the screen is button "Publish"\. Some that are: button "Pressed 0"/);
    expect((await text('ui_press', { ref: 'gone' })).text).toMatch(/^Nothing on the screen has the ref gone now/);
    expect((await text('ui_press', {})).text).toBe('Say which control: a ref from ui_snapshot, or a role and a name.');
  });

  it('presses a key where focus is', async () => {
    const { text } = form();
    await text('ui_focus', { role: 'textbox' });
    const after = await text('ui_key', { key: 'Tab' });
    expect(after.error).toBe(false);
    // Tab moved focus off the field, onto the next control.
    expect(after.text).not.toMatch(/textbox "Name".*\(focused\)/);
    expect(after.text).toMatch(/\(focused\)/);
  });

  it('says so when the application has not started', async () => {
    const result = await uiSurface(() => undefined).call('ui_snapshot', {});
    expect(result).toEqual({
      isError: true,
      content: [{ type: 'text', text: 'The application has not started yet.' }]
    });
  });

  it('says what the code threw when the application could not start', async () => {
    const result = await uiSurface(() => undefined, {
      problem: () => 'ReferenceError: Each is not defined\nat App (src/App.tsx:88:12)'
    }).call('ui_press', { role: 'button', name: 'Add' });
    expect(result.isError).toBe(true);
    expect(resultText(result)).toBe(
      'The application threw as it started, so there is no screen: ReferenceError: Each is not defined\n' +
        'at App (src/App.tsx:88:12)\nFix the code, save, and try again.'
    );
  });
});

describe('answers shorter than the window', () => {
  it('reads one part of the screen by role, by words in a name, or by ref', async () => {
    const { text } = form();
    expect((await text('ui_snapshot', { role: 'button' })).text.split('\n')).toEqual([
      expect.stringMatching(/^- button "Pressed 0" \[e\d+\]$/),
      expect.stringMatching(/^- button "Delete" \(disabled\) \[e\d+\]$/),
      expect.stringMatching(/^- button "Delete all" \[e\d+\]$/)
    ]);
    expect((await text('ui_snapshot', { within: 'WRAP' })).text).toMatch(/^- checkbox "Wrap lines" \[e\d+\]$/);
    const ref = /textbox "Name" value="Ada" \[(e\d+)\]/.exec((await text('ui_snapshot')).text)![1];
    expect((await text('ui_snapshot', { ref })).text).toBe(`- textbox "Name" value="Ada" [${ref}]`);
  });

  it('answers an action with what changed since the session last read the screen, or all of it when asked', async () => {
    const { surface } = form();
    const call = async (name: string, args: Record<string, unknown>, session: string) =>
      resultText(await surface.call(name, args, { session }));
    await call('ui_snapshot', {}, 'a');

    const changed = await call('ui_press', { role: 'checkbox' }, 'a');
    expect(changed.split('\n')).toEqual([
      'What changed (1 line, with the lines around them; full: true for the whole outline):',
      expect.stringMatching(/^- checkbox "Wrap lines" \[checked\] \[e\d+\]$/)
    ]);
    // The whole outline, when asked for it.
    const full = await call('ui_press', { role: 'checkbox', full: true }, 'a');
    expect(full).toMatch(/^- text "Settings"/);
    expect(full).toMatch(/- checkbox "Wrap lines" \[e\d+\]$/m);
    // Another session has read nothing, so it is given the whole screen, with no layer open over it.
    const other = await call('ui_press', { name: 'Pressed 0' }, 'b');
    expect(other).toMatch(/^- text "Settings"/);
    expect(other).toContain('button "Pressed 1"');
    // And then only what changed since.
    expect((await call('ui_press', { name: 'Pressed 1' }, 'b')).split('\n').slice(1)).toEqual([
      expect.stringMatching(/^- button "Pressed 2" \[e\d+\]( \(focused\))?$/)
    ]);
  });
});

describe('a modal layer on the screen', () => {
  it('leaves out what is behind it, and will not act on it, as a person cannot', async () => {
    const open = new BehaviorSubject(false);
    const behind = new BehaviorSubject(0);
    const mounted = mountRuntime(
      Column(
        Button({ text: 'Behind', onClick: () => behind.next(behind.value + 1) }),
        Box(
          { role: 'alertdialog', label: 'Sure?', states: open.pipe(map(on => (on ? ['modal' as const] : []))) },
          Button({ text: 'OK', onClick: () => open.next(false) })
        )
      ),
      {}
    );
    mounted.frame(0);
    const host: UiHost = {
      semanticsTree: () => mounted.runtime.semanticsTree(),
      focusedNodeId: () => mounted.runtime.focusedNodeId(),
      applySemanticsAction: action => mounted.runtime.applySemanticsAction(action),
      key: () => {},
      flush: () => mounted.frame()
    };
    const surface = uiSurface(() => host, { quietMs: 1, settleMs: 100 });
    const text = async (name: string, args: Record<string, unknown> = {}) => resultText(await surface.call(name, args));
    const ref = /button "Behind" \[(e\d+)\]/.exec(await text('ui_snapshot'))![1];

    open.next(true);
    const snapshot = await text('ui_snapshot');
    expect(snapshot.split('\n')).toEqual([
      '(The alertdialog "Sure?" is modal: what is behind it takes no input until it closes, and is left out.)',
      expect.stringMatching(/^- alertdialog "Sure\?" \[modal\] \[e\d+\]$/),
      expect.stringMatching(/^ {2}- button "OK" \[e\d+\]$/)
    ]);
    expect(await text('ui_press', { ref })).toBe(
      'button "Behind" is behind the alertdialog "Sure?", which is modal: it takes no input until that closes.'
    );
    expect(await text('ui_press', { name: 'Behind' })).toMatch(/^Nothing on the screen is "Behind"\./);
    expect(behind.value).toBe(0);

    // Closing it brings the page back, which had not gone.
    const closed = await text('ui_press', { name: 'OK' });
    expect(closed).toContain(`button "Behind" [${ref}]`);
    expect(closed).not.toContain('Gone:');
  });
});

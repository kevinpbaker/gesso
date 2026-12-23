import { BehaviorSubject, map } from 'rxjs';
import { describe, expect, it } from 'vitest';

import {
  Box,
  Button,
  Column,
  EditableText,
  Row,
  Text,
  lightTheme,
  type UiNode,
  type UiTextChangeEvent
} from 'gesso-core';
import { mountRuntime } from '../app/RuntimeTestUtils';
import { createComponent } from '../createComponent';
import { OverlayScope } from '../overlay/OverlayScope';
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
  return { surface, text, presses, wrap, name, host };
}

describe('the screen as tools', () => {
  it('waits for a press whose effect comes a moment later, and answers with it', async () => {
    const saved = new BehaviorSubject('Not saved');
    const mounted = mountRuntime(
      Column(
        Text({ text: saved }),
        Button({ text: 'Save', onClick: () => void setTimeout(() => saved.next('Saved'), 30) })
      ),
      {}
    );
    mounted.frame(0);
    const surface = uiSurface(
      () => ({
        semanticsTree: () => mounted.runtime.semanticsTree(),
        focusedNodeId: () => mounted.runtime.focusedNodeId(),
        applySemanticsAction: action => mounted.runtime.applySemanticsAction(action),
        key: () => {},
        flush: () => mounted.frame()
      }),
      { quietMs: 1, settleMs: 2000 }
    );
    await surface.call('ui_snapshot', {});
    expect(resultText(await surface.call('ui_press', { name: 'Save' }))).toContain('text "Saved"');
  });

  it('says a press has changed nothing yet, rather than answering as if the screen had settled', async () => {
    const { text } = form();
    await text('ui_snapshot');
    const said = await text('ui_press', { name: 'Delete all' });
    expect(said.error).toBe(false);
    expect(said.text).toMatch(/^The press was made, and nothing on the screen has changed yet\./);
  });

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

  it('takes label for name, and presses the one control a name alone matches over text that says the same', async () => {
    const signedIn = new BehaviorSubject(0);
    const mounted = mountRuntime(
      Column(
        Text({ text: 'Sign In', role: 'heading' }),
        EditableText({ value: 'ada@example.com', label: 'Email' }),
        Button({ text: 'Sign In', onClick: () => signedIn.next(signedIn.value + 1) })
      ),
      {}
    );
    mounted.frame(0);
    const host: UiHost = {
      semanticsTree: () => mounted.runtime.semanticsTree(),
      focusedNodeId: () => mounted.runtime.focusedNodeId(),
      applySemanticsAction: action => mounted.runtime.applySemanticsAction(action),
      key: () => {},
      flush: () => mounted.frame(),
      theme: () => lightTheme
    };
    const surface = uiSurface(() => host, { quietMs: 1, settleMs: 100 });
    const call = async (name: string, args: Record<string, unknown>) => {
      const result = await surface.call(name, args);
      return { error: result.isError, text: resultText(result) };
    };

    expect((await call('ui_press', { label: 'Sign In' })).error).toBe(false);
    expect(signedIn.value).toBe(1);
    // Focus fits the button too; reading the theme at a name takes no action, so both are listed.
    expect((await call('ui_focus', { label: 'sign in' })).error).toBe(false);
    const both = await call('tokens_view', { name: 'Sign In' });
    expect(both.text).toMatch(
      /^2 controls are "Sign In": heading "Sign In" \[e\d+\]; button "Sign In" \[e\d+\]\. Use a ref, or add a role\.$/
    );
  });

  it('says what is there when nothing matches, and when a ref has gone', async () => {
    const { text } = form();
    const missing = await text('ui_press', { role: 'button', name: 'Publish' });
    expect(missing.text).toMatch(/^Nothing on the screen is button "Publish"\. Some that are: button "Pressed 0"/);
    expect((await text('ui_press', { ref: 'gone' })).text).toMatch(/^Nothing on the screen has the ref gone now/);
    expect((await text('ui_press', {})).text).toBe(
      'Say which control: a ref from ui_snapshot, or its name (or label), with a role when more than one has it.'
    );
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

describe('refs and pictures of the window', () => {
  it('keeps refs across sessions over one host, and says when a ref was never given', async () => {
    const { surface, host } = form();
    const first = resultText(await surface.call('ui_snapshot', {}, { session: 'a' }));
    const ref = /button "Delete all" \[(e\d+)\]/.exec(first)![1];
    const again = uiSurface(() => host, { quietMs: 1, settleMs: 100 });
    // A new surface (a new connection) over a new host closure gives refs of its own.
    expect(resultText(await again.call('ui_press', { ref: 'e999' }))).toBe(
      'e999 is not a ref this app gave out: refs come from ui_snapshot and the answers of ui_* actions, and start ' +
        'again when the app reloads. Read ui_snapshot for current refs, or name the control by role and name.'
    );
    // Another session over the same surface reads the same ref for the same control.
    const other = resultText(await surface.call('ui_snapshot', {}, { session: 'b' }));
    expect(other).toContain(`button "Delete all" [${ref}]`);
  });

  it('pictures the window, a control by ref, or a region, and says when it cannot', async () => {
    const { surface, host } = form();
    const asked: unknown[] = [];
    const seen = uiSurface(
      () => ({
        ...host,
        capture: async (area: unknown, scale?: number) => {
          asked.push({ area, scale });
          return { png: new Uint8Array([1, 2, 3]), x: 0, y: 0, width: 10, height: 20, scale: scale ?? 1 };
        }
      }),
      { quietMs: 1, settleMs: 100 }
    );
    const whole = await seen.call('ui_screenshot', {});
    expect(whole.content[0]).toEqual({ type: 'text', text: 'The window, 10×20 at 0,0 in the window, drawn at 1x.' });
    expect(whole.content[1]).toEqual({ type: 'image', data: 'AQID', mimeType: 'image/png' });
    await seen.call('ui_screenshot', { role: 'checkbox' });
    await seen.call('ui_screenshot', { region: { x: 1, y: 2, width: 3, height: 4 }, scale: 2 });
    expect(asked).toEqual([
      { area: undefined, scale: 1 },
      { area: { id: expect.any(String) }, scale: 1 },
      { area: { x: 1, y: 2, width: 3, height: 4 }, scale: 2 }
    ]);
    expect(resultText(await surface.call('ui_screenshot', {}))).toBe(
      'This application does not let agents look at its window.'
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
    // Another session has read nothing, so it is given the part around the control: here all of it, no layer open.
    const other = await call('ui_press', { name: 'Pressed 0' }, 'b');
    expect(other).toMatch(/^Around the control acted on \(full: true for the whole window\):\n- text "Settings"/);
    expect(other).toContain('button "Pressed 1"');
    // And then only what changed since.
    expect((await call('ui_press', { name: 'Pressed 1' }, 'b')).split('\n').slice(1)).toEqual([
      expect.stringMatching(/^- button "Pressed 2" \[e\d+\]( \(focused\))?$/)
    ]);
  });
});

describe('a modal layer on the screen', () => {
  it('holds only the OverlayScope it is open in, as its focus trap does', async () => {
    const tool = new BehaviorSubject(0);
    const mounted = mountRuntime(
      Column(
        Button({ text: 'Share', onClick: () => tool.next(tool.value + 1) }),
        Box(
          { height: 200 },
          createComponent(OverlayScope, {
            children: Column(
              Button({ text: 'Sign In', onClick: () => {} }),
              Box({ role: 'dialog', label: 'Add to Home Screen', states: ['modal'] }, Button({ text: 'Close' }))
            )
          })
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
      flush: () => mounted.frame(),
      modalBound: id => mounted.runtime.modalBound(id)
    };
    const surface = uiSurface(() => host, { quietMs: 1, settleMs: 100 });
    const text = async (name: string, args: Record<string, unknown> = {}) => resultText(await surface.call(name, args));

    const snapshot = await text('ui_snapshot');
    expect(snapshot).toContain('button "Share"');
    expect(snapshot).not.toContain('button "Sign In"');
    expect(snapshot).toContain('dialog "Add to Home Screen" [modal]');
    await text('ui_press', { name: 'Share' });
    expect(tool.value).toBe(1);
  });

  it('leaves in reach the controls inside a plain row it controls, as a tour card leaves the filters it lights', async () => {
    const lit = new BehaviorSubject<UiNode | null>(null);
    const mounted = mountRuntime(
      Column(
        Row(
          { ref: node => lit.next(node) },
          Button({ text: 'Fire In Fire Out' }),
          Button({ text: 'Handled With Care' })
        ),
        Button({ text: 'Search' }),
        Box({ role: 'dialog', label: 'Try one', states: ['modal'], controls: lit }, Button({ text: 'Next' }))
      ),
      {}
    );
    mounted.frame(0);
    const host: UiHost = {
      semanticsTree: () => mounted.runtime.semanticsTree(),
      focusedNodeId: () => mounted.runtime.focusedNodeId(),
      applySemanticsAction: action => mounted.runtime.applySemanticsAction(action),
      key: () => {},
      flush: () => mounted.frame(),
      within: (id, ancestor) => mounted.runtime.within(id, ancestor)
    };
    const snapshot = resultText(await uiSurface(() => host, { quietMs: 1, settleMs: 100 }).call('ui_snapshot', {}));
    expect(snapshot).toContain('button "Fire In Fire Out"');
    expect(snapshot).toContain('button "Handled With Care"');
    expect(snapshot).not.toContain('button "Search"');
    expect(snapshot).toContain('button "Next"');
  });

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

/**
 * A design editor's screen can say the frame it is drawn at (Mockz's
 * `export const frame = 'Laptop'`): render_frame given no width draws it
 * there and says so, and still needs a width for a module that says none.
 */
describe('render_frame at a screen’s own frame', () => {
  const asked: Record<string, unknown>[] = [];
  const host: UiHost = {
    semanticsTree: () => new Map(),
    focusedNodeId: () => null,
    applySemanticsAction: () => false,
    key: () => {},
    flush: () => {},
    render: async request => {
      asked.push({ ...request });
      return { content: [{ type: 'text', text: 'drawn' }], isError: false };
    },
    frameOf: module =>
      module === 'mocks/Settings.compact'
        ? { name: 'Laptop', width: 1280, height: 800, device: { os: 'macos', formFactor: 'desktop' } }
        : undefined
  };
  const surface = uiSurface(() => host, { quietMs: 1, settleMs: 100 });

  it('draws at it, with its height and device, and names it first', async () => {
    const result = await surface.call('render_frame', { module: 'mocks/Settings.compact' });
    expect(resultText(result)).toMatch(/^At its own frame, Laptop \(1280 × 800\)\./);
    expect(asked.at(-1)).toMatchObject({ width: 1280, height: 800, device: { os: 'macos', formFactor: 'desktop' } });
  });

  it('keeps a width, height or device asked for over it', async () => {
    await surface.call('render_frame', { module: 'mocks/Settings.compact', height: 600 });
    expect(asked.at(-1)).toMatchObject({ width: 1280, height: 600 });
    const result = await surface.call('render_frame', { module: 'mocks/Settings.compact', width: 390 });
    expect(asked.at(-1)).toMatchObject({ width: 390 });
    expect(resultText(result)).toBe('drawn');
  });

  it('needs a width for a module that says no frame', async () => {
    const result = await surface.call('render_frame', { module: 'mocks/Settings' });
    expect(result.isError).toBe(true);
    expect(resultText(result)).toContain('render_frame needs width');
  });

  it('says a module that cannot be drawn first, before the width it was not given', async () => {
    const missing = uiSurface(
      () => ({
        ...host,
        render: async () => ({ content: [{ type: 'text', text: 'There is no module mocks/Setings.' }], isError: true })
      }),
      { quietMs: 1, settleMs: 100 }
    );
    const result = await missing.call('render_frame', { module: 'mocks/Setings' });
    expect(result.isError).toBe(true);
    expect(resultText(result)).toBe('There is no module mocks/Setings.');
  });
});

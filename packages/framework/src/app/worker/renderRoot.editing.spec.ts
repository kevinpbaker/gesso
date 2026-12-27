import { describe, expect, it, vi } from 'vitest';

import { Component } from '../../Component';
import { Define, Inject } from '../../decorators';
import { Button, Column, EditableText, type CanvasHost } from 'gesso-core';
import { ShellService } from '../ShellService';
import { RenderWorkerApp } from './renderRoot';
import type { RuntimeToShellMessage, ShellToRuntimeMessage } from './RenderWorkerProtocol';

function createMockCanvas(width = 800, height = 600): CanvasHost {
  const ctx: Record<string, unknown> = {};
  for (const method of [
    'save',
    'restore',
    'translate',
    'scale',
    'rotate',
    'setTransform',
    'clearRect',
    'fillRect',
    'strokeRect',
    'beginPath',
    'moveTo',
    'lineTo',
    'arcTo',
    'closePath',
    'rect',
    'clip',
    'fill',
    'stroke',
    'fillText',
    'drawImage'
  ]) {
    ctx[method] = vi.fn();
  }
  ctx.measureText = vi.fn((text: string) => ({ width: String(text).length * 7 }));
  Object.assign(ctx, {
    fillStyle: '#000',
    strokeStyle: '#000',
    lineWidth: 1,
    lineJoin: 'miter',
    globalAlpha: 1,
    font: '14px sans-serif',
    textAlign: 'start',
    textBaseline: 'alphabetic'
  });
  return { width, height, getContext: () => ctx as unknown as CanvasRenderingContext2D };
}

function createFakeWorkerGlobal() {
  const sent: RuntimeToShellMessage[] = [];
  const listeners = new Map<string, (event: unknown) => void>();
  const host = {
    onmessage: null as ((event: MessageEvent<ShellToRuntimeMessage>) => void) | null,
    postMessage: (message: RuntimeToShellMessage) => sent.push(message),
    // What the worker installs to catch what no message handler can
    // see; a test fires one by calling the recorded listener.
    addEventListener: (type: string, listener: (event: never) => void) => {
      listeners.set(type, listener as (event: unknown) => void);
    }
  };
  const send = (message: ShellToRuntimeMessage): void => {
    host.onmessage?.({ data: message } as MessageEvent<ShellToRuntimeMessage>);
  };
  return { host, sent, send };
}

const values: string[] = [];
/** What each `copyText` the button made was answered with. */
const copies: boolean[] = [];
const pastedHtml: (string | null)[] = [];

@Define('editing-worker-root')
class EditingRoot extends Component {
  @Inject(ShellService) shell!: ShellService;

  override render() {
    return Column(
      { gap: 10 },
      EditableText({
        value: 'ab',
        onInput: event => values.push(event.value),
        onBeforeInput: event => {
          if (event.inputType === 'insertFromPaste') {
            pastedHtml.push(event.html);
          }
        }
      }),
      Button({
        width: 40,
        height: 20,
        onClick: () => {
          void this.shell.copyText('copied!').then(copied => copies.push(copied));
          this.shell.openUrl('https://example.test/');
          this.shell.openRoute('/epic/BUD-12?story=BUD-13');
          this.shell.redirect('/api/auth/login');
          this.shell.warnOnLeave(true);
          this.shell.warnOnLeave(true);
          this.shell.preferColorScheme('dark');
          this.shell.preferColorScheme('dark');
          this.shell.setTitle('Draft');
          this.shell.setTitle('Draft');
        }
      })
    );
  }
}

const NO_MODS = { shift: false, ctrl: false, alt: false, meta: false };

function start(textInput: 'proxy' | 'keys' = 'proxy') {
  const { host, sent, send } = createFakeWorkerGlobal();
  new RenderWorkerApp(EditingRoot, host);
  send({
    type: 'init',
    canvas: createMockCanvas() as unknown as OffscreenCanvas,
    width: 800,
    height: 600,
    dpr: 1,
    textInput
  });
  values.length = 0;
  const editing = () => sent.filter(message => message.type === 'editing');
  const press = (x: number, y: number): void => {
    send({ type: 'pointerDown', x, y, buttons: 1, modifiers: NO_MODS });
    send({ type: 'pointerUp', x, y, buttons: 0, modifiers: NO_MODS });
  };
  return { sent, send, editing, press };
}

async function settle(): Promise<void> {
  await new Promise(resolve => setTimeout(resolve, 40));
}

describe('RenderWorkerApp editing', () => {
  it('reports the focused editable to the shell and edits from beforeInput', async () => {
    const { send, editing, press } = start();
    press(100, 5);
    await settle();
    const first = editing().at(-1)!;
    expect(first.type === 'editing' && first.state).toMatchObject({ text: 'ab', selectionStart: 2, selectionEnd: 2 });

    // With a proxy, a printable key is not text…
    send({ type: 'keyDown', key: 'x', modifiers: NO_MODS });
    send({ type: 'beforeInput', inputType: 'insertText', data: 'c' });
    await settle();
    expect(values).toEqual(['abc']);
    const after = editing().at(-1)!;
    expect(after.type === 'editing' && after.state?.text).toBe('abc');
    // …but the caret box moved with it, one character to the right.
    const caretBefore = first.type === 'editing' ? first.state!.caret.x : 0;
    const caretAfter = after.type === 'editing' ? after.state!.caret.x : 0;
    expect(caretAfter - caretBefore).toBe(7);
  });

  it('replaces the word a correction names, not the caret', async () => {
    const { send, press } = start();
    press(100, 5);
    const replaces = { start: 0, end: 1, text: 'a' };
    send({ type: 'beforeInput', inputType: 'insertReplacementText', data: 'xy', replaces });
    await settle();
    expect(values).toEqual(['xyb']);
  });

  it('moves the caret where a phone’s keyboard put it, and deletes the words it took', async () => {
    const { send, press, editing } = start();
    press(100, 5);
    send({ type: 'moveSelection', start: 1, end: 1 });
    await settle();
    const moved = editing().at(-1)!;
    expect(moved.type === 'editing' && moved.state).toMatchObject({ text: 'ab', selectionStart: 1, selectionEnd: 1 });
    send({ type: 'beforeInput', inputType: 'insertText', data: ' one two ' });
    const replaces = { start: 6, end: 10, text: 'two ' };
    send({ type: 'beforeInput', inputType: 'deleteContentBackward', data: null, replaces });
    await settle();
    expect(values).toEqual(['a one two b', 'a one b']);
  });

  it('runs a composition and a paste through the protocol', async () => {
    const { send, press, editing } = start();
    press(100, 5);
    send({ type: 'compositionStart' });
    send({ type: 'compositionUpdate', text: 'ni', caret: 2 });
    await settle();
    const composing = editing().at(-1)!;
    expect(composing.type === 'editing' && composing.state).toMatchObject({ text: 'abni', composing: true });
    send({ type: 'compositionEnd', text: '你' });
    send({ type: 'paste', text: ' pasted' });
    await settle();
    expect(values).toEqual(['ab你', 'ab你 pasted']);
  });

  it("hands a paste's HTML to the field's onBeforeInput", async () => {
    pastedHtml.length = 0;
    const { send, press } = start();
    press(100, 5);
    send({ type: 'paste', text: 'one', html: '<b>one</b>' });
    send({ type: 'paste', text: 'two' });
    await settle();
    expect(pastedHtml).toEqual(['<b>one</b>', null]);
  });

  it('clears the editable on a shell blur and reports null', async () => {
    const { send, press, editing } = start();
    press(100, 5);
    await settle();
    send({ type: 'blur' });
    await settle();
    const last = editing().at(-1)!;
    expect(last.type === 'editing' && last.state).toBeNull();
  });

  it('types from keys when the shell declares no proxy', async () => {
    const { send, press } = start('keys');
    press(100, 5);
    send({ type: 'keyDown', key: 'x', modifiers: NO_MODS });
    await settle();
    expect(values).toEqual(['abx']);
  });

  it('forwards ShellService requests as clipboard, openUrl, openRoute, redirect, leaveWarning, title and preferColorScheme messages', async () => {
    const { sent, press } = start();
    await settle();
    // The button sits 10px below the 16.8px field.
    press(10, 40);
    await settle();
    expect(sent.filter(m => m.type === 'clipboard')).toEqual([{ type: 'clipboard', id: 1, text: 'copied!' }]);
    expect(sent.filter(m => m.type === 'openUrl')).toEqual([{ type: 'openUrl', url: 'https://example.test/' }]);
    // The router's url, not an address: only the shell knows which
    // address shows the app at it.
    expect(sent.filter(m => m.type === 'openRoute')).toEqual([{ type: 'openRoute', url: '/epic/BUD-12?story=BUD-13' }]);
    // Forwarded as given: resolving it, and refusing a bad scheme, is
    // the shell's job, because only the shell knows the page's address.
    expect(sent.filter(m => m.type === 'redirect')).toEqual([{ type: 'redirect', url: '/api/auth/login' }]);
    // A state, so said once however many times it is set.
    expect(sent.filter(m => m.type === 'leaveWarning')).toEqual([{ type: 'leaveWarning', on: true }]);
    expect(sent.filter(m => m.type === 'title')).toEqual([{ type: 'title', title: 'Draft' }]);
    // A state too: the shell hears the app's appearance once.
    expect(sent.filter(m => m.type === 'preferColorScheme')).toEqual([
      { type: 'preferColorScheme', preference: 'dark' }
    ]);
  });

  it("settles a copy with the shell's answer to it", async () => {
    const { send, press } = start();
    await settle();
    copies.length = 0;
    press(10, 40);
    press(10, 40);
    await settle();
    send({ type: 'clipboardResult', id: 2, copied: false });
    send({ type: 'clipboardResult', id: 1, copied: true });
    await settle();
    expect(copies).toEqual([false, true]);
  });

  it('accepts a visibility change', () => {
    const { send } = start();
    expect(() => send({ type: 'visibility', visible: false })).not.toThrow();
    expect(() => send({ type: 'visibility', visible: true })).not.toThrow();
  });
});

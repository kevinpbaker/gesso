/**
 * Whether a window with unsaved work stays open, against a stand-in that
 * closes and quits as Electrobun 2.0.8 does: a person's close is a
 * `will-close` event, then the window closing unless a handler answered
 * `{ allow: false }` before it returned; `close()` asks nobody; and a quit
 * is a `before-quit` event with the same answer. That the real one does so
 * on each system is `pnpm check:desktop`'s to say.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { createDesktopApp, windowsChannel, type DesktopApp, type DesktopAppOptions } from './desktop';
import { rememberSession } from './session';

interface Refusable {
  response?: { allow: boolean };
}

/** Electrobun's own emitter, as far as this uses one. */
function emitter() {
  const handlers = new Map<string, ((event: Refusable) => void)[]>();
  return {
    on(name: string, handler: (event: Refusable) => void): void {
      handlers.set(name, [...(handlers.get(name) ?? []), handler]);
    },
    /** Whether whatever was asked may go on. */
    emit(name: string): boolean {
      const event: Refusable = {};
      for (const handler of handlers.get(name) ?? []) handler(event);
      return event.response?.allow !== false;
    }
  };
}

function stand(options: Partial<DesktopAppOptions> = {}) {
  const events = emitter();
  const windows: { open: boolean; clickClose(): void }[] = [];
  let quits = 0;
  let last = 0;
  /** Electrobun's `Utils.quit`, which it also puts in place of `process.exit`. */
  const quit = (): void => {
    if (events.emit('before-quit')) quits++;
  };
  const app: DesktopApp = createDesktopApp({
    channels: [],
    events,
    quit,
    open: () => {
      const heard = emitter();
      const window = {
        open: true,
        clickClose: () => {
          if (heard.emit('will-close')) close();
        }
      };
      const close = (): void => {
        window.open = false;
        heard.emit('close');
      };
      windows.push(window);
      return {
        send: () => {},
        close,
        onClosing: closing => heard.on('will-close', closing),
        onClosed: closed => heard.on('close', closed)
      };
    },
    onLastWindowClosed: () => last++,
    ...options
  });
  return { app, events, windows, quit, quits: () => quits, lastClosed: () => last };
}

/** An answer the person has yet to give. */
function question() {
  let answer!: (yes: boolean) => void;
  const promise = new Promise<boolean>(resolve => (answer = resolve));
  return { promise, answer };
}

const settle = (): Promise<void> => new Promise(resolve => setTimeout(resolve, 0));

describe('beforeClose', () => {
  it('keeps a window open that the person closes from its title bar while it has unsaved work', () => {
    let unsaved = true;
    const { app, windows, lastClosed } = stand({ beforeClose: () => !unsaved });
    app.openWindow();

    windows[0]!.clickClose();
    expect(windows[0]!.open).toBe(true);
    expect(app.windows).toHaveLength(1);
    expect(lastClosed()).toBe(0);

    unsaved = false;
    windows[0]!.clickClose();
    expect(windows[0]!.open).toBe(false);
    expect(app.windows).toHaveLength(0);
    expect(lastClosed()).toBe(1);
  });

  it('keeps the window open while the person decides, asks once, and does what they said', async () => {
    const questions = [question(), question()];
    let asked = 0;
    const beforeClose = vi.fn(() => questions[asked++]!.promise);
    const { app, windows } = stand({ beforeClose });
    const handle = app.openWindow();

    windows[0]!.clickClose();
    windows[0]!.clickClose();
    await settle();
    expect(windows[0]!.open).toBe(true);
    expect(beforeClose.mock.calls).toEqual([[handle, 'close']]);

    questions[0]!.answer(false);
    await settle();
    expect(windows[0]!.open).toBe(true);

    windows[0]!.clickClose();
    questions[1]!.answer(true);
    await settle();
    expect(beforeClose).toHaveBeenCalledTimes(2);
    expect(windows[0]!.open).toBe(false);
    expect(app.windows).toHaveLength(0);
  });

  it('asks before the close button of a title bar the page draws, and not before the application closes a window', () => {
    const { app, windows } = stand({ beforeClose: () => false });
    const handle = app.openWindow();
    const { closeThis } = windowsChannel(app, handle).source.commands as { closeThis: () => void };

    closeThis();
    expect(windows[0]!.open).toBe(true);
    handle.requestClose();
    expect(windows[0]!.open).toBe(true);
    handle.close();
    expect(windows[0]!.open).toBe(false);
  });

  it('closes at once when there is nothing to ask', () => {
    const { app, windows } = stand();
    app.openWindow().requestClose();
    app.openWindow();
    windows[1]!.clickClose();
    expect(windows.map(window => window.open)).toEqual([false, false]);
  });

  describe('when the application quits', () => {
    it('refuses while a window has unsaved work, and quits once none has', () => {
      const unsaved = new Set([2]);
      const { app, windows, quit, quits } = stand({ beforeClose: window => !unsaved.has(window.id) });
      app.openWindow();
      app.openWindow();

      quit();
      expect(quits()).toBe(0);
      expect(windows.map(window => window.open)).toEqual([true, true]);

      unsaved.clear();
      quit();
      expect(quits()).toBe(1);
    });

    it('asks one window at a time, closes none until all agree, then quits by itself', async () => {
      const questions = new Map([
        [1, question()],
        [2, question()]
      ]);
      const beforeClose = vi.fn((window: { id: number }) => questions.get(window.id)!.promise);
      const { app, windows, quit, quits } = stand({ beforeClose });
      const first = app.openWindow();
      const second = app.openWindow();

      quit();
      quit();
      await settle();
      expect(beforeClose.mock.calls).toEqual([[first, 'quit']] as unknown[]);

      questions.get(1)!.answer(true);
      await settle();
      expect(beforeClose.mock.calls).toEqual([
        [first, 'quit'],
        [second, 'quit']
      ] as unknown[]);
      expect(quits()).toBe(0);
      expect(windows.map(window => window.open)).toEqual([true, true]);

      questions.get(2)!.answer(true);
      await settle();
      expect(quits()).toBe(1);
      expect(beforeClose).toHaveBeenCalledTimes(2);
    });

    it('stays when one window says no, and asks them all again next time', async () => {
      let second = false;
      const beforeClose = vi.fn(async (window: { id: number }) => window.id === 1 || second);
      const { app, windows, quit, quits } = stand({ beforeClose });
      app.openWindow();
      app.openWindow();

      quit();
      await settle();
      expect(quits()).toBe(0);
      expect(windows.map(window => window.open)).toEqual([true, true]);

      second = true;
      quit();
      await settle();
      expect(quits()).toBe(1);
      expect(beforeClose).toHaveBeenCalledTimes(4);
    });

    it('waits for the answer a window is already being asked for', async () => {
      const asked = question();
      const beforeClose = vi.fn(() => asked.promise);
      const { app, windows, quit, quits } = stand({ beforeClose });
      app.openWindow();

      windows[0]!.clickClose();
      quit();
      asked.answer(true);
      await settle();
      expect(beforeClose).toHaveBeenCalledTimes(1);
      expect(quits()).toBe(1);
    });
  });

  it('leaves the session with something to restore after a quit it refused', async () => {
    const files = new Map<string, string>();
    const events = emitter();
    const session = rememberSession({
      file: '/data/session.json',
      fs: {
        mkdirSync: () => undefined,
        readFileSync: path => files.get(path) ?? '',
        writeFileSync: (path, text) => void files.set(path, text),
        renameSync: (from, to) => void files.set(to, files.get(from)!)
      },
      events
    });
    const { app } = stand({ session, events, beforeClose: () => false });
    app.openWindow({ route: '/draft' });

    expect(events.emit('before-quit')).toBe(false);
    await settle();
    expect(JSON.parse(files.get('/data/session.json')!)).toMatchObject({ windows: ['/draft'] });
  });

  describe('with something wrong', () => {
    let said: unknown[][];
    const { error, warn } = console;
    beforeEach(() => {
      said = [];
      console.error = console.warn = (...what: unknown[]) => void said.push(what);
    });
    afterEach(() => Object.assign(console, { error, warn }));

    it('keeps the window open when asking fails, and says so', async () => {
      const failures = [
        () => {
          throw new Error('at once');
        },
        () => Promise.reject(new Error('later'))
      ];
      for (const beforeClose of failures) {
        const { app, windows } = stand({ beforeClose });
        app.openWindow();
        windows[0]!.clickClose();
        await settle();
        expect(windows[0]!.open).toBe(true);
      }
      expect(said.map(what => String(what[1]))).toEqual(['Error: at once', 'Error: later']);
    });

    it('says what it is not told of, once', () => {
      const app = createDesktopApp({
        channels: [],
        open: () => ({ send: () => {}, close: () => {} }),
        beforeClose: () => false
      });
      app.openWindow();
      app.openWindow();
      expect(said).toHaveLength(2);
      expect(String(said[0]![0])).toContain('`events`');
      expect(String(said[1]![0])).toContain('`onClosing`');
    });
  });
});

/** What a run leaves for the next one, and when the next one takes it. */
import { BehaviorSubject } from 'rxjs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { rememberSession } from './session';

type BeforeQuit = (event?: { response?: { allow?: boolean } }) => void;

describe('rememberSession', () => {
  let files: Map<string, string>;
  let running: number[];
  const file = '/data/app/session.json';

  beforeEach(() => {
    vi.useFakeTimers();
    files = new Map();
    running = [];
  });
  afterEach(() => vi.useRealTimers());

  /** One run of the application. Another call is the next one, whatever became of this. */
  function run() {
    let quit: BeforeQuit = () => {};
    const session = rememberSession({
      file,
      fs: {
        readFileSync: path => {
          const text = files.get(path);
          if (text === undefined) throw new Error('ENOENT');
          return text;
        },
        writeFileSync: (path, text) => void files.set(path, text),
        renameSync: (from, to) => {
          files.set(to, files.get(from)!);
          files.delete(from);
        },
        mkdirSync: () => undefined
      },
      events: { on: (name, handler) => name === 'before-quit' && (quit = handler) },
      isRunning: pid => running.includes(pid)
    });
    return { session, quit: (event?: { response?: { allow?: boolean } }) => quit(event) };
  }

  /** The process is gone, and every timer it had with it. */
  const crash = () => vi.clearAllTimers();

  it('has nothing to restore on a first run', () => {
    const { session } = run();
    expect(session).toMatchObject({ crashed: false, restoring: false, windows: [] });
    expect(session.kept('draft')).toBeUndefined();
  });

  it('hands a run after a crash the windows and the values of the one before', () => {
    const first = run().session;
    const draft = new BehaviorSubject('one');
    first.keep('draft', draft);
    first.setWindows([null, '/orders/7']);
    draft.next('two');
    vi.advanceTimersByTime(500);
    crash();

    const second = run().session;
    expect(second).toMatchObject({ crashed: true, restoring: true, windows: [null, '/orders/7'] });
    expect(second.kept('draft')).toBe('two');
  });

  it('counts a run that ended before anything was kept', () => {
    run();
    crash();
    expect(run().session.crashed).toBe(true);
  });

  it('hands nothing on after a quit', () => {
    const { session, quit } = run();
    session.keep('draft', new BehaviorSubject('one'));
    session.setWindows([null]);
    quit();
    crash();
    const second = run().session;
    expect(second).toMatchObject({ crashed: false, restoring: false, windows: [] });
    expect(second.kept('draft')).toBeUndefined();
  });

  it('goes on keeping when another listener refuses the quit', () => {
    const { session, quit } = run();
    session.keep('draft', new BehaviorSubject('one'));
    quit({ response: { allow: false } });
    vi.advanceTimersByTime(1);
    crash();
    expect(run().session.kept('draft')).toBe('one');
  });

  it('goes on keeping when the quit never came', () => {
    const { session, quit } = run();
    session.keep('draft', new BehaviorSubject('one'));
    quit();
    vi.advanceTimersByTime(29_000);
    expect(files.get(file)).toBe('{}');
    vi.advanceTimersByTime(2_000);
    crash();
    expect(run().session.kept('draft')).toBe('one');
  });

  it('restores nothing when restoring is what crashed, and tries again after that', () => {
    const first = run().session;
    first.setWindows(['/the/one/that/crashes']);
    vi.advanceTimersByTime(500);
    crash();
    expect(run().session.restoring).toBe(true);
    vi.advanceTimersByTime(3_000);
    crash();

    const third = run().session;
    expect(third).toMatchObject({ crashed: true, restoring: false, windows: [] });
    third.setWindows(['/']);
    vi.advanceTimersByTime(500);
    crash();
    expect(run().session.windows).toEqual(['/']);
  });

  it('restores again when the run that was restored lasted', () => {
    run().session.setWindows(['/a']);
    vi.advanceTimersByTime(500);
    crash();
    run();
    vi.advanceTimersByTime(11_000);
    crash();
    expect(run().session).toMatchObject({ restoring: true, windows: ['/a'] });
  });

  it('keeps what the run before left until this one has something newer', () => {
    run().session.keep('draft', new BehaviorSubject('one'));
    vi.advanceTimersByTime(500);
    crash();
    run();
    vi.advanceTimersByTime(11_000);
    crash();
    expect(run().session.kept('draft')).toBe('one');
  });

  it('takes a copy that is still running for what it is, and leaves its file alone', () => {
    files.set(file, JSON.stringify({ version: 1, pid: 4242, startedAt: Date.now(), windows: ['/a'], kept: {} }));
    running = [4242];
    const before = files.get(file);
    const { session, quit } = run();
    expect(session).toMatchObject({ crashed: false, restoring: false, windows: [] });
    session.setWindows(['/b']);
    session.keep('draft', new BehaviorSubject('one'));
    vi.advanceTimersByTime(1_000);
    quit();
    expect(files.get(file)).toBe(before);
  });

  it('takes a run from before the computer restarted for a crash, whoever has its id now', () => {
    files.set(file, JSON.stringify({ version: 1, pid: 4242, startedAt: 1, windows: ['/a'], kept: {} }));
    running = [4242];
    expect(run().session).toMatchObject({ crashed: true, windows: ['/a'] });
  });

  it('forgets a value it is told to stop keeping', () => {
    const { session } = run();
    session.keep('draft', new BehaviorSubject('one'))();
    vi.advanceTimersByTime(500);
    crash();
    expect(run().session.kept('draft')).toBeUndefined();
  });

  it('warns once, and goes on, when a value cannot be written', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const { session } = run();
    const value = new BehaviorSubject<unknown>(1n);
    session.keep('big', value);
    vi.advanceTimersByTime(500);
    value.next(2n);
    vi.advanceTimersByTime(500);
    expect(warn).toHaveBeenCalledTimes(1);
    expect(warn.mock.calls[0]![0]).toContain('Nothing will be restored after a crash');
    warn.mockRestore();
  });

  it('counts a file that is not one of its own as no crash', () => {
    for (const text of ['', 'null', '[]', '{"pid":"7"}']) {
      files.set(file, text);
      expect(run().session.crashed).toBe(false);
      crash();
    }
  });
});

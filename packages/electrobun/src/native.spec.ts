/**
 * `electrobunNative` against a stand-in for Electrobun's API, and the
 * events it reports routed through `createDesktopApp` to windows.
 *
 * The stand-in records calls in the shapes `native.ts` declares. What
 * it cannot say is whether Electrobun itself takes those shapes; that
 * is for a run on each platform, and the module marks its guesses.
 */
import { describe, expect, it, vi } from 'vitest';

import { NO_NATIVE_CAPABILITIES, nativeResult, type NativeEvent } from 'gesso-framework';

import { createDesktopApp } from './desktop';
import type { GessoFrame } from './frames';
import { electrobunNative, type ElectrobunMenuItem, type ElectrobunUtils } from './native';
import { createElectrobunBridge } from './view';

function fakeElectrobun(chosen: string[] = []) {
  const calls: { name: string; args: unknown }[] = [];
  const handlers = new Map<string, (event: { data?: unknown }) => void>();
  let clipboard: string | null = null;
  const Utils: ElectrobunUtils = {
    openFileDialog: async options => {
      calls.push({ name: 'openFileDialog', args: options });
      return chosen;
    },
    clipboardWriteText: text => {
      clipboard = text;
    },
    clipboardReadText: () => clipboard,
    showNotification: options => calls.push({ name: 'showNotification', args: options })
  };
  return {
    calls,
    fire: (name: string, data: unknown) => handlers.get(name)?.({ data }),
    options: {
      Utils,
      ApplicationMenu: {
        setApplicationMenu: (menu: ElectrobunMenuItem[]) => calls.push({ name: 'setApplicationMenu', args: menu })
      },
      ContextMenu: {
        showContextMenu: (menu: ElectrobunMenuItem[]) => calls.push({ name: 'showContextMenu', args: menu })
      },
      events: { on: (name: string, handler: (event: { data?: unknown }) => void) => handlers.set(name, handler) },
      readFile: async (path: string) => new TextEncoder().encode(`contents of ${path}`)
    }
  };
}

describe('electrobunNative', () => {
  it("shows Electrobun's file dialog and reads what was picked", async () => {
    const fake = fakeElectrobun(['/home/k/notes/a.md']);
    const native = electrobunNative({ ...fake.options, platform: 'linux' });
    const result = await native.perform({
      op: 'pick',
      directory: false,
      multiple: true,
      accept: [{ extensions: ['.md', '.txt'] }],
      read: true,
      startIn: '/home/k'
    });
    expect(fake.calls[0]).toEqual({
      name: 'openFileDialog',
      args: {
        startingFolder: '/home/k',
        allowedFileTypes: 'md,txt',
        canChooseFiles: true,
        canChooseDirectory: false,
        allowsMultipleSelection: true
      }
    });
    expect(result.outcome).toBe('ok');
    expect(result.files[0]).toMatchObject({
      name: 'a.md',
      path: '/home/k/notes/a.md',
      kind: 'file',
      mediaType: 'text/markdown'
    });
    expect(new TextDecoder().decode(result.files[0]!.bytes)).toBe('contents of /home/k/notes/a.md');
  });

  it('reports a dialog closed with nothing chosen as cancelled', async () => {
    const native = electrobunNative({ ...fakeElectrobun([]).options, platform: 'linux' });
    expect(
      (await native.perform({ op: 'pick', directory: true, multiple: false, accept: [], read: false })).outcome
    ).toBe('cancelled');
  });

  it('saves a file where the person chose, in front of the window that asked', async () => {
    const written = new Map<string, string>();
    const asked: unknown[] = [];
    const native = electrobunNative({
      ...fakeElectrobun().options,
      platform: 'darwin',
      writeFile: (path, bytes) => void written.set(path, new TextDecoder().decode(bytes)),
      saveDialog: async options => {
        asked.push(options);
        return '/home/k/orders.csv';
      }
    });
    const result = await native.perform(
      { op: 'save', name: 'a.csv', accept: [], bytes: new TextEncoder().encode('a,b'), startIn: '/home/k' },
      42
    );
    expect(asked).toEqual([{ name: 'a.csv', accept: [], startIn: '/home/k', nativeWindow: 42 }]);
    expect(result).toMatchObject({
      outcome: 'ok',
      files: [{ name: 'orders.csv', path: '/home/k/orders.csv', mediaType: 'text/csv' }]
    });
    expect(written.get('/home/k/orders.csv')).toBe('a,b');
  });

  it('tells a save that failed from one the person cancelled, and writes nothing for either', async () => {
    const save = (options: Partial<Parameters<typeof electrobunNative>[0]>, bytes?: Uint8Array) =>
      electrobunNative({ ...fakeElectrobun().options, platform: 'win32', ...options }).perform({
        op: 'save',
        name: 'a.csv',
        accept: [],
        ...(bytes === undefined ? {} : { bytes })
      });
    const bytes = new Uint8Array([1]);
    const full = () => Promise.reject(new Error('ENOSPC'));
    expect((await save({ saveDialog: async () => null, writeFile: full }, bytes)).outcome).toBe('cancelled');
    expect(await save({ saveDialog: async () => 'C:\\a.csv', writeFile: full }, bytes)).toMatchObject({
      outcome: 'failed',
      error: 'ENOSPC'
    });
    // Before anyone is asked where: nothing to write with, and no dialog.
    expect((await save({ saveDialog: () => expect.fail('asked') }, bytes)).outcome).toBe('unsupported');
    expect((await save({ writeFile: full }, bytes)).outcome).toBe('unsupported');
    // Only asked, for the application to write.
    expect((await save({ saveDialog: async () => 'C:\\a.csv' })).files[0]?.path).toBe('C:\\a.csv');
  });

  it('shows a file in its folder, and says why it was not shown', async () => {
    const show = (options: Partial<Parameters<typeof electrobunNative>[0]>) =>
      electrobunNative({ ...fakeElectrobun().options, ...options }).perform({ op: 'showInFolder', path: '/a.md' });
    const asked: unknown[] = [];
    expect(
      await show({
        platform: 'linux',
        showInFolder: async (path, { platform }) => (asked.push([path, platform]), null)
      })
    ).toMatchObject({ outcome: 'ok' });
    expect(asked).toEqual([['/a.md', 'linux']]);
    expect(await show({ platform: 'linux', showInFolder: async () => 'It has gone.' })).toMatchObject({
      outcome: 'failed',
      error: 'It has gone.'
    });
    // An Electrobun without it.
    expect((await show({ platform: 'darwin' })).outcome).toBe('unsupported');
  });

  it('puts a count on the application, where it was given what it needs to', async () => {
    const labels: string[] = [];
    const options = { ...fakeElectrobun().options, platform: 'darwin' };
    const native = electrobunNative({ ...options, Dock: { setBadge: label => labels.push(label) > 0 } });
    expect((await native.perform({ op: 'badge', count: 3 }, 7)).outcome).toBe('ok');
    expect(labels).toEqual(['3']);
    const without = electrobunNative(options);
    expect((await without.perform({ op: 'capabilities' })).capabilities?.badge).toBe(false);
    expect((await without.perform({ op: 'badge', count: 3 })).outcome).toBe('unsupported');
  });

  it('puts files on disk to be dragged, and has the system drag them', async () => {
    const dragged: unknown[] = [];
    const native = (platform: string, ffi?: object) =>
      electrobunNative({
        ...fakeElectrobun().options,
        platform,
        ...(ffi && { ffi: ffi as never }),
        stageFiles: files => files.map(({ name, path }) => path ?? `/tmp/${name}`),
        dragFiles: async ({ paths }, window, _ffi, system) => {
          dragged.push([paths, window, system]);
          return system === 'win32' ? 'copy' : null;
        }
      });
    const files = [
      { name: 'a.csv', bytes: new Uint8Array([1]) },
      { name: 'b.pdf', path: '/data/b.pdf' }
    ];
    // The page does the dragging on Linux, and only needs the files.
    const linux = native('linux');
    expect((await linux.perform({ op: 'capabilities' })).capabilities?.dragFiles).toBe(true);
    const staged = await linux.perform({ op: 'stageFiles', files });
    expect(staged.files.map(({ name, path, mediaType }) => [name, path, mediaType])).toEqual([
      ['a.csv', '/tmp/a.csv', 'text/csv'],
      ['b.pdf', '/data/b.pdf', 'application/pdf']
    ]);
    expect((await linux.perform({ op: 'dragFiles', paths: ['/a'] })).outcome).toBe('unsupported');

    expect(await native('win32', {}).perform({ op: 'dragFiles', paths: ['/a'] }, 7)).toMatchObject({
      outcome: 'ok',
      action: 'copy'
    });
    expect(await native('darwin', {}).perform({ op: 'dragFiles', paths: ['/a'] }, 7)).toMatchObject({
      outcome: 'ok',
      action: null
    });
    expect(dragged).toEqual([
      [['/a'], 7, 'win32'],
      [['/a'], 7, 'darwin']
    ]);
    // macOS and Windows are asked through `bun:ffi`.
    const without = native('darwin');
    expect((await without.perform({ op: 'capabilities' })).capabilities?.dragFiles).toBe(false);
    expect((await without.perform({ op: 'stageFiles', files })).outcome).toBe('unsupported');
  });

  it('writes and reads the clipboard, and shows a notification', async () => {
    const fake = fakeElectrobun();
    const native = electrobunNative({ ...fake.options, platform: 'linux' });
    await native.perform({ op: 'clipboardWrite', text: 'hello' });
    expect((await native.perform({ op: 'clipboardRead', kind: 'text' })).text).toBe('hello');
    expect((await native.perform({ op: 'clipboardRead', kind: 'image' })).outcome).toBe('unsupported');
    await native.perform({ op: 'notify', notification: { title: 'Saved', body: 'a.md' } });
    expect(fake.calls.at(-1)).toEqual({ name: 'showNotification', args: { title: 'Saved', body: 'a.md' } });
  });

  it("sets the menu bar on macOS inside the menus macOS expects, and reports what's chosen", async () => {
    const fake = fakeElectrobun();
    const native = electrobunNative({ ...fake.options, platform: 'darwin' });
    const heard: NativeEvent[] = [];
    native.listen(event => heard.push(event));
    const result = await native.perform({
      op: 'setMenu',
      menu: [{ label: 'File', submenu: [{ label: 'Open…', action: 'open', accelerator: 'CommandOrControl+O' }] }]
    });
    expect(result.outcome).toBe('ok');
    const menu = fake.calls[0]!.args as { label?: string }[];
    expect(menu.map(item => item.label)).toEqual(['', 'Edit', 'File', 'Window']);
    fake.fire('application-menu-clicked', { action: 'open' });
    expect(heard).toEqual([{ type: 'menu', action: 'open' }]);
  });

  it('says there is no menu bar on Linux, so the app draws its own', async () => {
    const native = electrobunNative({ ...fakeElectrobun().options, platform: 'linux' });
    expect((await native.perform({ op: 'capabilities' })).capabilities).toMatchObject({
      menuBar: false,
      platform: 'linux'
    });
    expect((await native.perform({ op: 'setMenu', menu: [] })).outcome).toBe('unsupported');
  });

  it('answers a context menu with the item chosen, and a menu replaced by another as cancelled', async () => {
    const fake = fakeElectrobun();
    const native = electrobunNative({ ...fake.options, platform: 'win32' });
    const first = native.perform({ op: 'contextMenu', items: [{ label: 'Cut', action: 'cut' }] });
    const second = native.perform({ op: 'contextMenu', items: [{ label: 'Copy', action: 'copy' }] });
    expect((await first).outcome).toBe('cancelled');
    const shown = fake.calls.at(-1)!.args as { action?: string }[];
    fake.fire('context-menu-clicked', { action: shown[0]!.action });
    expect(await second).toMatchObject({ outcome: 'ok', action: 'copy' });
  });

  it('reports the url the operating system opened the application at', () => {
    const fake = fakeElectrobun();
    const native = electrobunNative({ ...fake.options, platform: 'darwin' });
    const heard: NativeEvent[] = [];
    native.listen(event => heard.push(event));
    fake.fire('open-url', { url: 'notes://open/12' });
    expect(heard).toEqual([{ type: 'deepLink', url: 'notes://open/12' }]);
  });
});

describe('createDesktopApp with native', () => {
  /** An app whose windows are bridges in this process, each recording the events it hears. */
  function desktop(onDeepLink?: (url: string) => boolean) {
    const fake = fakeElectrobun(['/a.txt']);
    const native = electrobunNative({ ...fake.options, platform: 'darwin' });
    const heard = new Map<number, NativeEvent[]>();
    const bridges = new Map<number, ReturnType<typeof createElectrobunBridge>>();
    const focusing = new Map<number, () => void>();
    const app = createDesktopApp({
      channels: [],
      native,
      ...(onDeepLink === undefined ? {} : { onDeepLink }),
      open: (receive, handle) => {
        const bridge = createElectrobunBridge({ send: (frame: GessoFrame) => receive(frame) });
        bridges.set(handle.id, bridge);
        return {
          send: frame => bridge.receive(frame),
          close: () => bridge.dispose(),
          onFocused: focused => focusing.set(handle.id, focused)
        };
      }
    });
    const listen = (id: number): void => {
      const events: NativeEvent[] = [];
      heard.set(id, events);
      bridges.get(id)!.native.listen(event => events.push(event));
    };
    return { app, fake, heard, bridges, listen, focus: (id: number) => focusing.get(id)!() };
  }

  it("answers a window's requests with Electrobun", async () => {
    const { app, bridges } = desktop();
    const window = app.openWindow();
    const result = await bridges
      .get(window.id)!
      .native.perform({ op: 'pick', directory: false, multiple: false, accept: [], read: true });
    expect(result.files[0]?.path).toBe('/a.txt');
  });

  it('says which window asked, so a dialog can stay in front of it', async () => {
    const asked: unknown[] = [];
    let bridge!: ReturnType<typeof createElectrobunBridge>;
    const app = createDesktopApp({
      channels: [],
      native: {
        perform: async (request, nativeWindow) => {
          asked.push([request.op, nativeWindow]);
          return nativeResult('cancelled');
        },
        listen: () => () => {}
      },
      open: receive => {
        bridge = createElectrobunBridge({ send: receive });
        return { send: frame => bridge.receive(frame), close: () => bridge.dispose(), nativeWindow: 42 };
      }
    });
    app.openWindow();
    await bridge.native.perform({ op: 'save', name: 'a.csv', accept: [] });
    expect(asked).toEqual([['save', 42]]);
  });

  it('prints from the window itself, and only asks the other process what it is', async () => {
    vi.stubGlobal('window', { document: {} });
    const asked: string[] = [];
    let bridge!: ReturnType<typeof createElectrobunBridge>;
    const app = createDesktopApp({
      channels: [],
      native: {
        perform: async request => {
          asked.push(request.op);
          return nativeResult('ok', {
            capabilities: { ...NO_NATIVE_CAPABILITIES, host: 'desktop', platform: 'macos' }
          });
        },
        listen: () => () => {}
      },
      open: receive => {
        bridge = createElectrobunBridge({ send: receive });
        return { send: frame => bridge.receive(frame), close: () => bridge.dispose() };
      }
    });
    app.openWindow();
    const result = await bridge.native.perform({ op: 'print', pages: ['<svg/>'], width: 816, height: 1056 });
    vi.unstubAllGlobals();
    // Electrobun's macOS webview does nothing with `print()`, and says so rather than seeming to have printed.
    expect(result.outcome).toBe('unsupported');
    expect(asked).toEqual(['capabilities']);
  });

  it('keeps a deep link that arrives before any window can hear it, and gives it to the first that can', () => {
    const { app, fake, heard, listen } = desktop();
    fake.fire('open-url', { url: 'notes://12' });
    const window = app.openWindow();
    listen(window.id);
    expect(heard.get(window.id)).toEqual([{ type: 'deepLink', url: 'notes://12' }]);
  });

  it('lets the application take a deep link itself', () => {
    const taken: string[] = [];
    const { app, fake, heard, listen } = desktop(url => {
      taken.push(url);
      return true;
    });
    const window = app.openWindow();
    listen(window.id);
    fake.fire('open-url', { url: 'notes://12' });
    expect(taken).toEqual(['notes://12']);
    expect(heard.get(window.id)).toEqual([]);
  });

  it('sends a menu click to the front window only', () => {
    const { app, fake, heard, listen } = desktop();
    const one = app.openWindow();
    const two = app.openWindow();
    listen(one.id);
    listen(two.id);
    fake.fire('application-menu-clicked', { action: 'save' });
    app.setFrontWindow(one);
    fake.fire('application-menu-clicked', { action: 'close' });
    expect(heard.get(two.id)).toEqual([{ type: 'menu', action: 'save' }]);
    expect(heard.get(one.id)).toEqual([{ type: 'menu', action: 'close' }]);
  });

  it('follows the window the person brings forward, when its transport says so', () => {
    const { app, fake, heard, listen, focus } = desktop();
    const one = app.openWindow();
    const two = app.openWindow();
    listen(one.id);
    listen(two.id);
    focus(one.id);
    fake.fire('application-menu-clicked', { action: 'save' });
    one.close();
    // A window's last focus event can come after it has gone.
    focus(one.id);
    fake.fire('application-menu-clicked', { action: 'open' });
    expect(heard.get(one.id)).toEqual([{ type: 'menu', action: 'save' }]);
    expect(heard.get(two.id)).toEqual([{ type: 'menu', action: 'open' }]);
  });
});

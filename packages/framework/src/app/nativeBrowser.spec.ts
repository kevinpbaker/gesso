import { describe, expect, it, vi } from 'vitest';

import type { NativeEvent } from './native';
import { browserNativeHost } from './nativeBrowser';

/** Just the parts of a window the host reads. */
function fakeWindow(options: { href?: string; permission?: NotificationPermission } = {}) {
  let clipboard = '';
  const shown: { title: string; body?: string }[] = [];
  class FakeNotification {
    static permission: NotificationPermission = options.permission ?? 'granted';
    static requestPermission = async (): Promise<NotificationPermission> => FakeNotification.permission;
    constructor(title: string, init: { body?: string }) {
      shown.push({ title, body: init.body });
    }
  }
  const window = {
    location: { href: options.href ?? 'https://app.example/' },
    navigator: {
      clipboard: {
        writeText: async (text: string) => {
          clipboard = text;
        },
        readText: async () => clipboard
      }
    },
    Notification: FakeNotification
  } as unknown as Window & typeof globalThis;
  return { window, shown };
}

describe('browserNativeHost', () => {
  it('says what a browser cannot do natively', async () => {
    const host = browserNativeHost(fakeWindow().window);
    const { capabilities } = await host.perform({ op: 'capabilities' });
    expect(capabilities).toMatchObject({
      host: 'web',
      menuBar: false,
      contextMenu: false,
      notifications: true,
      filePaths: false
    });
    expect((await host.perform({ op: 'setMenu', menu: [] })).outcome).toBe('unsupported');
    expect((await host.perform({ op: 'contextMenu', items: [] })).outcome).toBe('unsupported');
  });

  it('puts a count on an installed application, where the browser can, and shows no folder', async () => {
    const { window } = fakeWindow();
    const without = browserNativeHost(window);
    expect((await without.perform({ op: 'badge', count: 3 })).outcome).toBe('unsupported');
    expect((await without.perform({ op: 'capabilities' })).capabilities).toMatchObject({
      badge: false,
      showInFolder: false
    });
    expect((await without.perform({ op: 'showInFolder', path: '/a' })).outcome).toBe('unsupported');
    expect((await without.perform({ op: 'stageFiles', files: [] })).outcome).toBe('unsupported');
    expect((await without.perform({ op: 'dragFiles', paths: ['/a'] })).outcome).toBe('unsupported');

    const counts: (number | undefined)[] = [];
    Object.assign(window.navigator, { setAppBadge: async (count?: number) => void counts.push(count) });
    const host = browserNativeHost(window);
    expect((await host.perform({ op: 'capabilities' })).capabilities?.badge).toBe(true);
    await host.perform({ op: 'badge', count: 3 });
    await host.perform({ op: 'badge', count: null });
    expect(counts).toEqual([3, 0]);
  });

  it("uses the browser's clipboard", async () => {
    const host = browserNativeHost(fakeWindow().window);
    expect((await host.perform({ op: 'clipboardWrite', text: 'hi' })).outcome).toBe('ok');
    expect((await host.perform({ op: 'clipboardRead', kind: 'text' })).text).toBe('hi');
  });

  it('shows a notification with its subtitle leading the body, and reports a refusal as denied', async () => {
    const granted = fakeWindow();
    await browserNativeHost(granted.window).perform({
      op: 'notify',
      notification: { title: 'Saved', subtitle: 'Notes', body: 'a.md' }
    });
    expect(granted.shown).toEqual([{ title: 'Saved', body: 'Notes\na.md' }]);
    const refused = fakeWindow({ permission: 'denied' });
    expect(
      (await browserNativeHost(refused.window).perform({ op: 'notify', notification: { title: 'x' } })).outcome
    ).toBe('denied');
  });

  it('hands the link the page was opened with to its first listener, once', async () => {
    const host = browserNativeHost(
      fakeWindow({ href: 'https://app.example/?gesso-link=web%2Bnotes%3A%2F%2F12' }).window
    );
    const first: NativeEvent[] = [];
    const second: NativeEvent[] = [];
    host.listen(event => first.push(event));
    host.listen(event => second.push(event));
    await Promise.resolve();
    expect(first).toEqual([{ type: 'deepLink', url: 'web+notes://12' }]);
    expect(second).toEqual([]);
  });

  it('saves through the save picker, shown before anything is awaited', async () => {
    const { window } = fakeWindow();
    const written: unknown[] = [];
    const showSaveFilePicker = vi.fn(async (_options: object) => ({
      name: 'orders.csv',
      createWritable: async () => ({ write: async (data: unknown) => void written.push(data), close: async () => {} })
    }));
    const host = browserNativeHost(Object.assign(window, { showSaveFilePicker }));
    expect((await host.perform({ op: 'capabilities' })).capabilities?.saveDialog).toBe(true);
    const bytes = new Uint8Array([1, 2]);
    const saving = host.perform({ op: 'save', name: 'a.csv', accept: [{ extensions: ['.csv'] }], bytes });
    // A browser refuses a picker whose click has gone stale.
    expect(showSaveFilePicker).toHaveBeenCalledTimes(1);
    expect(showSaveFilePicker.mock.calls[0]![0]).toMatchObject({ suggestedName: 'a.csv' });
    expect(await saving).toMatchObject({ outcome: 'ok', files: [{ name: 'orders.csv', path: null }] });
    expect(written).toEqual([bytes]);
  });

  it('answers a picker closed with nothing chosen as cancelled', async () => {
    const showSaveFilePicker = () => Promise.reject(Object.assign(new Error('closed'), { name: 'AbortError' }));
    const host = browserNativeHost(Object.assign(fakeWindow().window, { showSaveFilePicker }));
    const result = await host.perform({ op: 'save', name: 'a.csv', accept: [], bytes: new Uint8Array([1]) });
    expect(result.outcome).toBe('cancelled');
  });

  it('downloads where there is no save picker, and will not pretend to have asked for a path', async () => {
    const anchor = { href: '', download: '', click: vi.fn() };
    const window = Object.assign(fakeWindow().window, {
      document: { createElement: () => anchor },
      URL: { createObjectURL: () => 'blob:1', revokeObjectURL: () => {} },
      setTimeout: () => 0
    });
    const host = browserNativeHost(window as unknown as Window & typeof globalThis);
    expect((await host.perform({ op: 'capabilities' })).capabilities?.saveDialog).toBe(false);
    const result = await host.perform({ op: 'save', name: 'a.csv', accept: [], bytes: new Uint8Array([1]) });
    expect(result).toMatchObject({ outcome: 'ok', files: [{ name: 'a.csv', path: null }] });
    expect(anchor).toMatchObject({ href: 'blob:1', download: 'a.csv' });
    expect(anchor.click).toHaveBeenCalledTimes(1);
    expect((await host.perform({ op: 'save', name: 'a.csv', accept: [] })).outcome).toBe('unsupported');
  });
});

import { describe, expect, it } from 'vitest';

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
});

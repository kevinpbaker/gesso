import { describe, expect, it } from 'vitest';

import { NativeService } from './NativeService';
import { nativeResult, type NativeCapabilities, type NativeRequest } from './native';

const desktop: NativeCapabilities = {
  host: 'desktop',
  platform: 'macos',
  menuBar: true,
  contextMenu: true,
  notifications: true,
  filePaths: true,
  startIn: true,
  saveDialog: true,
  clipboardImages: true,
  showInFolder: true,
  badge: true,
  dragFiles: true
};

/** A service whose host answers from `answer`, with every request kept. */
function attached(answer: (request: NativeRequest) => ReturnType<typeof nativeResult> = () => nativeResult('ok')) {
  const service = new NativeService();
  const asked: NativeRequest[] = [];
  service.setHandler(({ id, request }) => {
    asked.push(request);
    // Asynchronously, as a shell across a thread answers.
    queueMicrotask(() => service.settle(id, answer(request)));
  });
  return { service, asked };
}

describe('NativeService', () => {
  it('reports what the host can do once the shell says, and nothing native until then', () => {
    const service = new NativeService();
    expect(service.capabilities.value.menuBar).toBe(false);
    service.applyEvent({ type: 'capabilities', capabilities: desktop });
    expect(service.capabilities.value).toEqual(desktop);
  });

  it('asks for files with defaults filled in, and resolves with what was picked', async () => {
    const bytes = new Uint8Array([1, 2, 3]);
    const { service, asked } = attached(request =>
      request.op === 'pick'
        ? nativeResult('ok', { files: [{ name: 'a.md', kind: 'file', path: '/a.md', mediaType: '', bytes }] })
        : nativeResult('ok')
    );
    const files = await service.pickFiles({ accept: [{ extensions: ['.md'] }] });
    expect(asked[0]).toEqual({
      op: 'pick',
      directory: false,
      multiple: false,
      accept: [{ extensions: ['.md'] }],
      read: true
    });
    expect(files.map(file => file.path)).toEqual(['/a.md']);
  });

  it('asks for a file to be shown in its folder, and for a badge', async () => {
    const { service, asked } = attached();
    await service.showInFolder('/home/k/a.md');
    await service.setBadge(4);
    await service.setBadge(null);
    expect(asked).toEqual([
      { op: 'showInFolder', path: '/home/k/a.md' },
      { op: 'badge', count: 4 },
      { op: 'badge', count: null }
    ]);
  });

  it('asks for a folder without reading it, and resolves null when the person cancels', async () => {
    const { service, asked } = attached(request =>
      request.op === 'pick' ? nativeResult('cancelled') : nativeResult('ok')
    );
    expect(await service.pickFolder()).toBeNull();
    expect(asked[0]).toMatchObject({ op: 'pick', directory: true, read: false });
  });

  it('saves text as its bytes, and hands back why a save failed', async () => {
    const { service, asked } = attached(() => nativeResult('failed', { error: 'ENOSPC' }));
    const result = await service.saveFile({ name: 'a.csv', contents: 'é', accept: [{ extensions: ['.csv'] }] });
    expect(asked[0]).toEqual({
      op: 'save',
      name: 'a.csv',
      accept: [{ extensions: ['.csv'] }],
      bytes: new Uint8Array([0xc3, 0xa9])
    });
    expect(result).toMatchObject({ outcome: 'failed', error: 'ENOSPC' });
    await service.saveFile({ name: 'a.csv', startIn: '/home/k' });
    expect(asked[1]).toEqual({ op: 'save', name: 'a.csv', accept: [], startIn: '/home/k' });
  });

  it('prints the pages of an export, and only them', async () => {
    const { service, asked } = attached();
    const exported = { pages: ['<svg/>'], width: 816, height: 1056, errors: [], failed: [], unloaded: [] };
    expect((await service.print({ ...exported, title: 'Invoice 12' })).outcome).toBe('ok');
    expect(asked).toEqual([{ op: 'print', pages: ['<svg/>'], width: 816, height: 1056, title: 'Invoice 12' }]);
  });

  it('reads and writes the clipboard', async () => {
    const { service, asked } = attached(request =>
      request.op === 'clipboardRead' ? nativeResult('ok', { text: 'pasted' }) : nativeResult('ok')
    );
    expect(await service.copyText('hello')).toBe(true);
    expect(await service.readText()).toBe('pasted');
    expect(asked).toEqual([
      { op: 'clipboardWrite', text: 'hello' },
      { op: 'clipboardRead', kind: 'text' }
    ]);
  });

  it('keeps the menu it was given, and emits a chosen action whether the platform or the app chose it', async () => {
    const { service } = attached();
    const chosen: string[] = [];
    service.actions.subscribe(action => chosen.push(action));
    const menu = [{ label: 'File', submenu: [{ label: 'Open', action: 'open' }] }];
    await service.setMenu(menu);
    expect(service.menu.value).toBe(menu);
    service.applyEvent({ type: 'menu', action: 'open' });
    service.activate('save');
    expect(chosen).toEqual(['open', 'save']);
  });

  it('keeps a deep link that arrives before anything listens, and hands it to the first listener', () => {
    const service = new NativeService();
    service.applyEvent({ type: 'deepLink', url: 'notes://12' });
    const first: string[] = [];
    const second: string[] = [];
    service.deepLinks.subscribe(url => first.push(url));
    service.deepLinks.subscribe(url => second.push(url));
    service.applyEvent({ type: 'deepLink', url: 'notes://13' });
    expect(first).toEqual(['notes://12', 'notes://13']);
    expect(second).toEqual(['notes://13']);
  });

  it('answers unsupported with no shell at all, rather than waiting forever', async () => {
    expect((await new NativeService().notify({ title: 'Hi' })).outcome).toBe('unsupported');
  });
});

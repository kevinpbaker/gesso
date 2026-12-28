/**
 * `NativeService`'s answers in a browser tab, from the web's own APIs.
 *
 * The page's default host: a shell given no `native` uses this one.
 * What the web cannot do it says it cannot (`unsupported`) rather than
 * imitate, and `capabilities` says the same ahead of time, so an
 * application draws its own menu bar from the start rather than after
 * a request has failed.
 */
import {
  nativeResult,
  nativeUnsupported,
  type NativeCapabilities,
  type NativeEvent,
  type NativeFile,
  type NativeFileFilter,
  type NativeHost,
  type NativeRequest,
  type NativeResult
} from './native';
import { openPicker, windowPickers } from './shellPicker';
import type { ShellFileRequest } from './ShellService';

/** The query parameter a web deep link arrives in; see `browserNativeHost`. */
export const WEB_DEEP_LINK_PARAM = 'gesso-link';

export interface BrowserNativeHostOptions {
  /**
   * The query parameter the page reads a deep link from when it starts.
   * Default `gesso-link`.
   *
   * The web's deep link is a protocol handler: a page registers
   * `web+myapp` with `navigator.registerProtocolHandler('web+myapp',
   * '/?gesso-link=%s')`, and the browser opens that page with the link
   * in the query when one is followed. A plain link to the page with the
   * parameter set does the same.
   */
  readonly deepLinkParam?: string;
}

type Win = Window & typeof globalThis;

/** Answers `NativeService` with what `window` offers. */
export function browserNativeHost(window: Win, options: BrowserNativeHostOptions = {}): NativeHost {
  const param = options.deepLinkParam ?? WEB_DEEP_LINK_PARAM;
  /** The link the page was opened with, handed to the first listener and then spent. */
  let launchLink: string | null = readLaunchLink(window, param);
  return {
    perform: request => performInBrowser(window, request).catch(failed),
    listen(listener: (event: NativeEvent) => void): () => void {
      if (launchLink !== null) {
        const url = launchLink;
        launchLink = null;
        // After the caller has finished wiring, as a desktop's would arrive.
        queueMicrotask(() => listener({ type: 'deepLink', url }));
      }
      return () => {};
    }
  };
}

/** What a browser offers, read from what `window` has. */
export function browserCapabilities(window: Win): NativeCapabilities {
  return {
    host: 'web',
    platform: 'web',
    menuBar: false,
    contextMenu: false,
    notifications: typeof window.Notification === 'function',
    filePaths: false,
    startIn: false,
    saveDialog: 'showSaveFilePicker' in window,
    clipboardImages:
      typeof window.ClipboardItem === 'function' && typeof window.navigator.clipboard?.write === 'function',
    showInFolder: false,
    badge: typeof window.navigator.setAppBadge === 'function',
    dragFiles: false
  };
}

function failed(error: unknown): NativeResult {
  return nativeResult('failed', { error: error instanceof Error ? error.message : String(error) });
}

function readLaunchLink(window: Win, param: string): string | null {
  try {
    return new URL(window.location.href).searchParams.get(param);
  } catch {
    return null;
  }
}

async function performInBrowser(window: Win, request: NativeRequest): Promise<NativeResult> {
  switch (request.op) {
    case 'capabilities':
      return nativeResult('ok', { capabilities: browserCapabilities(window) });
    case 'pick':
      return request.directory
        ? pickDirectory(window)
        : pickFiles(window, request.accept, request.multiple, request.read);
    case 'save':
      return saveFile(window, request);
    case 'clipboardWrite':
      return writeClipboard(window, request.text, request.png);
    case 'clipboardRead':
      return readClipboard(window, request.kind);
    case 'notify':
      return notify(window, request.notification);
    case 'print':
      return (await import('./printPages')).printPages(window, request);
    case 'showInFolder':
      return nativeUnsupported('A browser has no folder to show.');
    case 'badge':
      return badge(window, request.count);
    case 'stageFiles':
    case 'dragFiles':
      return nativeUnsupported('A browser drags one file out by itself, where it can.');
    case 'setMenu':
      return nativeUnsupported('A browser has no application menu bar. Draw NativeService.menu in the app.');
    case 'contextMenu':
      return nativeUnsupported('A browser has no native context menu to show. Draw one in the app.');
  }
}

/** The `accept` attribute an input takes: extensions, comma-separated. */
function acceptAttribute(filters: readonly NativeFileFilter[]): string {
  return filters.flatMap(filter => filter.extensions).join(',');
}

async function fileOf(file: File, read: boolean): Promise<NativeFile> {
  return {
    name: file.name,
    kind: 'file',
    path: null,
    mediaType: file.type,
    bytes: read ? new Uint8Array(await file.arrayBuffer()) : new Uint8Array()
  };
}

interface PickerWindow {
  showOpenFilePicker?: (options: unknown) => Promise<readonly { getFile(): Promise<File> }[]>;
  showDirectoryPicker?: (options?: unknown) => Promise<{ name: string }>;
}

function isAbort(error: unknown): boolean {
  return (error as { name?: unknown } | null)?.name === 'AbortError';
}

async function pickFiles(
  window: Win,
  accept: readonly NativeFileFilter[],
  multiple: boolean,
  read: boolean
): Promise<NativeResult> {
  const pickers = window as unknown as PickerWindow;
  if (typeof pickers.showOpenFilePicker === 'function') {
    try {
      const handles = await pickers.showOpenFilePicker({
        multiple,
        ...(accept.length === 0
          ? {}
          : {
              types: accept.map(filter => ({
                description: filter.description ?? '',
                // The API wants a media type for a key; any will do with extensions beside it.
                accept: { 'application/octet-stream': [...filter.extensions] }
              }))
            })
      });
      const files = await Promise.all(handles.map(async handle => fileOf(await handle.getFile(), read)));
      return nativeResult('ok', { files });
    } catch (error) {
      if (isAbort(error)) {
        return nativeResult('cancelled');
      }
      // A security error (no click to show it from) falls through to the input, which some browsers allow.
    }
  }
  const input = window.document.createElement('input');
  input.type = 'file';
  input.multiple = multiple;
  input.accept = acceptAttribute(accept);
  const chosen = await new Promise<readonly File[] | null>(resolve => {
    input.addEventListener('change', () => resolve([...(input.files ?? [])]), { once: true });
    // `cancel` is fired by current browsers; one that never fires it leaves this pending, as the input would.
    input.addEventListener('cancel', () => resolve(null), { once: true });
    input.click();
  });
  if (chosen === null || chosen.length === 0) {
    return nativeResult('cancelled');
  }
  return nativeResult('ok', { files: await Promise.all(chosen.map(file => fileOf(file, read))) });
}

async function pickDirectory(window: Win): Promise<NativeResult> {
  const pickers = window as unknown as PickerWindow;
  if (typeof pickers.showDirectoryPicker !== 'function') {
    return nativeUnsupported('This browser has no folder picker.');
  }
  try {
    const handle = await pickers.showDirectoryPicker();
    return nativeResult('ok', {
      files: [{ name: handle.name, kind: 'directory', path: null, mediaType: '', bytes: new Uint8Array() }]
    });
  } catch (error) {
    return isAbort(error) ? nativeResult('cancelled') : failed(error);
  }
}

/**
 * `ShellService.saveFile`'s own way: a save picker, or a download where
 * there is none. The picker is shown before the module that writes to
 * it is loaded, while the click that asked is still fresh.
 */
async function saveFile(window: Win, { name, bytes, accept }: NativeRequest & { op: 'save' }): Promise<NativeResult> {
  if (bytes === undefined) {
    return nativeUnsupported('A browser gives no path to write to. Pass the contents to save.');
  }
  const mediaType = 'application/octet-stream';
  const request: ShellFileRequest = {
    op: 'save',
    name,
    text: '',
    bytes: bytes as Uint8Array<ArrayBuffer>,
    mediaType,
    accept: accept.map(({ description = '', extensions }) => ({ description, mediaType, extensions })),
    // Its handle would mean nothing to `NativeService`.
    remember: false
  };
  const opened = openPicker(windowPickers(window), request);
  const { ShellFiles, browserFilesHost } = await import('./shellFiles');
  const { outcome, saved, error } = await new ShellFiles(browserFilesHost(window)).perform(request, opened);
  return nativeResult(outcome, {
    error,
    files: saved === null ? [] : [{ name: saved.name, kind: 'file', path: null, mediaType, bytes: new Uint8Array() }]
  });
}

async function writeClipboard(
  window: Win,
  text: string | undefined,
  png: Uint8Array | undefined
): Promise<NativeResult> {
  const clipboard = window.navigator.clipboard;
  if (clipboard === undefined) {
    return nativeUnsupported('This page has no clipboard: it is not a secure context.');
  }
  if (png === undefined) {
    await clipboard.writeText(text ?? '');
    return nativeResult('ok');
  }
  if (typeof window.ClipboardItem !== 'function') {
    return nativeUnsupported('This browser cannot put an image on the clipboard.');
  }
  const items: Record<string, Blob> = { 'image/png': new Blob([png.slice()], { type: 'image/png' }) };
  if (text !== undefined) {
    items['text/plain'] = new Blob([text], { type: 'text/plain' });
  }
  await clipboard.write([new window.ClipboardItem(items)]);
  return nativeResult('ok');
}

async function readClipboard(window: Win, kind: 'text' | 'image'): Promise<NativeResult> {
  const clipboard = window.navigator.clipboard;
  if (clipboard === undefined) {
    return nativeUnsupported('This page has no clipboard: it is not a secure context.');
  }
  try {
    if (kind === 'text') {
      return nativeResult('ok', { text: await clipboard.readText() });
    }
    for (const item of await clipboard.read()) {
      if (item.types.includes('image/png')) {
        return nativeResult('ok', { png: new Uint8Array(await (await item.getType('image/png')).arrayBuffer()) });
      }
    }
    return nativeResult('ok');
  } catch (error) {
    return (error as { name?: unknown }).name === 'NotAllowedError' ? nativeResult('denied') : failed(error);
  }
}

async function badge(window: Win, count: number | null): Promise<NativeResult> {
  if (typeof window.navigator.setAppBadge !== 'function') {
    return nativeUnsupported('This browser puts no badge on an application.');
  }
  // 0 clears it, by the web's own rule.
  await window.navigator.setAppBadge(count ?? 0);
  return nativeResult('ok');
}

async function notify(
  window: Win,
  notification: { title: string; body?: string; subtitle?: string; silent?: boolean }
): Promise<NativeResult> {
  const Notice = window.Notification;
  if (typeof Notice !== 'function') {
    return nativeUnsupported('This browser has no notifications.');
  }
  const permission = Notice.permission === 'default' ? await Notice.requestPermission() : Notice.permission;
  if (permission !== 'granted') {
    return nativeResult('denied');
  }
  // The web has no subtitle; it leads the body, which is where a platform without one shows it.
  const body = [notification.subtitle, notification.body].filter(line => line !== undefined && line !== '').join('\n');
  new Notice(notification.title, { body, silent: notification.silent ?? false });
  return nativeResult('ok');
}

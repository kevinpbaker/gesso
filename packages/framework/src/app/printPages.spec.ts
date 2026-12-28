import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { NO_NATIVE_CAPABILITIES, nativeResult, type NativeHost } from './native';
import { printPages } from './printPages';

/** Just enough of a document to be printed from: elements that keep what they are given. */
class FakeElement {
  readonly children: FakeElement[] = [];
  readonly attributes: Record<string, string> = {};
  readonly style = { cssText: '' };
  textContent = '';
  src = '';
  title = '';
  tabIndex = 0;
  parent: FakeElement | null = null;
  contentWindow: ReturnType<typeof frameWindow> | null = null;
  constructor(readonly tag: string) {}
  setAttribute(name: string, value: string): void {
    this.attributes[name] = value;
  }
  append(...children: FakeElement[]): void {
    for (const child of children) {
      child.parent = this;
      this.children.push(child);
      if (child.tag === 'iframe') {
        child.contentWindow = frameWindow();
      }
    }
  }
  remove(): void {
    this.parent?.children.splice(this.parent.children.indexOf(this), 1);
  }
  decode(): Promise<void> {
    return this.src === 'blob:bad' ? Promise.reject(new Error('not a picture')) : Promise.resolve();
  }
}

function fakeDocument() {
  return {
    title: 'The app',
    head: new FakeElement('head'),
    body: new FakeElement('body'),
    createElement: (tag: string) => new FakeElement(tag)
  };
}

let afterPrint: (() => void) | undefined;
let printed: string[];

function frameWindow() {
  const document = fakeDocument();
  return {
    document,
    addEventListener: (_: string, listener: () => void) => (afterPrint = listener),
    focus: () => {},
    print: () => printed.push(document.title)
  };
}

const request = { op: 'print', pages: ['<svg>1</svg>', '<svg>2</svg>'], width: 816, height: 1056 } as const;

describe('printPages', () => {
  let window: Window & typeof globalThis;
  let body: FakeElement;
  let revoked: string[];

  beforeEach(() => {
    const document = fakeDocument();
    body = document.body;
    window = { document } as unknown as Window & typeof globalThis;
    printed = [];
    revoked = [];
    let next = 1;
    vi.spyOn(URL, 'createObjectURL').mockImplementation(() => `blob:${next++}`);
    vi.spyOn(URL, 'revokeObjectURL').mockImplementation(url => void revoked.push(url));
    vi.useFakeTimers();
  });
  afterEach(() => {
    vi.restoreAllMocks();
    vi.useRealTimers();
  });

  it('prints a sheet to a page from a frame of its own, and takes the frame away after', async () => {
    const result = await printPages(window, { ...request, title: 'Invoice 12' });
    expect(result.outcome).toBe('ok');
    expect(printed).toEqual(['Invoice 12']);
    const [frame] = body.children;
    const inside = frame!.contentWindow!.document;
    expect(inside.body.children.map(sheet => sheet.children[0]!.src)).toEqual(['blob:1', 'blob:2']);
    expect(inside.head.children[0]!.textContent).toContain('@page{size:816px 1056px;margin:0}');
    // A reader of the page is not told of it.
    expect(frame!.attributes['aria-hidden']).toBe('true');

    afterPrint!();
    vi.runAllTimers();
    expect(body.children).toEqual([]);
    expect(revoked).toEqual(['blob:1', 'blob:2']);
  });

  it('lets go of a print that never said it was over when the next begins', async () => {
    await printPages(window, request);
    await printPages(window, request);
    expect(body.children).toHaveLength(1);
    expect(revoked).toEqual(['blob:1', 'blob:2']);
    expect(printed).toEqual(['The app', 'The app']);
  });

  it('says that a macOS webview cannot, and prints in the others', async () => {
    const desktop = (platform: 'macos' | 'windows'): NativeHost => ({
      perform: async () =>
        nativeResult('ok', { capabilities: { ...NO_NATIVE_CAPABILITIES, host: 'desktop', platform } }),
      listen: () => () => {}
    });
    const refused = await printPages(window, request, desktop('macos'));
    expect(refused.outcome).toBe('unsupported');
    expect(refused.error).toContain('exportPdf');
    expect(printed).toEqual([]);
    expect((await printPages(window, request, desktop('windows'))).outcome).toBe('ok');
  });

  it('has nothing to print without pages', async () => {
    expect((await printPages(window, { ...request, pages: [] })).outcome).toBe('failed');
  });
});

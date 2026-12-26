import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Box, Column, dragOut, dropTarget, type UiDragOffer, type UiDragOutMessage } from 'gesso-core';

import { attachDragOut, type DragOutRuntimeMessage } from './dragOut';
import { mountRuntime } from './RuntimeTestUtils';
import { nativeResult, NO_NATIVE_CAPABILITIES, type NativeHost, type NativeRequest } from './native';

/**
 * The DOM is doubled, a node environment having none: elements that hear
 * events and keep what is set on them, and events with the fields the
 * shell reads. What a browser makes of it is `dragOut.pw.ts`'s to say, and
 * the desktop check's.
 */
class FakeEvent extends Event {
  stopped = false;
  constructor(type: string, init: object = {}) {
    super(type, { bubbles: true, cancelable: true });
    for (const [name, value] of Object.entries(init)) {
      if (!['bubbles', 'cancelable', 'composed', 'isTrusted', 'stopped'].includes(name))
        Object.assign(this, { [name]: value });
    }
  }
  override stopPropagation() {
    this.stopped = true;
  }
}

class FakeElement extends EventTarget {
  readonly style: Record<string, string> = {};
  readonly attributes: Record<string, string> = {};
  readonly children: FakeElement[] = [];
  parent: FakeElement | null = null;
  draggable = false;
  tabIndex = 0;
  textContent = '';
  src = '';
  alt = '';
  onload: (() => void) | null = null;
  focused = 0;

  constructor(readonly tagName: string) {
    super();
  }
  setAttribute(name: string, value: string) {
    this.attributes[name] = value;
  }
  appendChild(child: FakeElement) {
    child.parent = this;
    this.children.push(child);
  }
  remove() {
    this.parent?.children.splice(this.parent.children.indexOf(this), 1);
    this.parent = null;
  }
  captured = 0;
  setPointerCapture() {
    this.captured++;
  }
  focus() {
    this.focused++;
  }
  getBoundingClientRect() {
    return { left: 100, top: 50 };
  }
}

class FakeData {
  readonly kept: Record<string, string> = {};
  effectAllowed = 'uninitialized';
  dropEffect = 'none';
  carried: { element: FakeElement; x: number; y: number } | null = null;
  setData(type: string, value: string) {
    this.kept[type] = value;
  }
  clearData(type: string) {
    delete this.kept[type];
  }
  setDragImage(element: FakeElement, x: number, y: number) {
    this.carried = { element, x, y };
  }
}

const settle = async () => {
  for (let i = 0; i < 20; i++) await Promise.resolve();
  await new Promise(resolve => setTimeout(resolve, 5));
};

const CHROME = 'Mozilla/5.0 (Windows NT 10.0) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/159.0.0.0 Safari/537.36';
const SAFARI = 'Mozilla/5.0 (Macintosh) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/27.0 Safari/605.1.15';

function shell(options: { agent?: string; platform?: 'macos' | 'windows' | 'linux' } = {}) {
  const body = new FakeElement('BODY');
  const document = Object.assign(new EventTarget(), {
    body,
    defaultView: { navigator: { userAgent: options.agent ?? CHROME } },
    createElement: (tag: string) => new FakeElement(tag.toUpperCase())
  });
  const canvas = Object.assign(new FakeElement('CANVAS'), { ownerDocument: document });
  const posts: UiDragOutMessage[] = [];
  const asked: NativeRequest[] = [];
  let answer: (action: string | null) => void = () => {};
  const host: NativeHost = {
    listen: () => () => {},
    perform: async request => {
      asked.push(request);
      if (request.op === 'capabilities') {
        const { platform } = options;
        return nativeResult('ok', {
          capabilities: { ...NO_NATIVE_CAPABILITIES, ...(platform && { host: 'desktop', platform, dragFiles: true }) }
        });
      }
      if (request.op === 'stageFiles') {
        const files = request.files.map(({ name, path }) => ({
          name,
          kind: 'file' as const,
          path: path ?? `/tmp/a b/${name}`,
          mediaType: '',
          bytes: new Uint8Array()
        }));
        return nativeResult('ok', { files });
      }
      const action = await new Promise<string | null>(resolve => (answer = resolve));
      return nativeResult('ok', { action });
    }
  };
  const drags = attachDragOut(
    canvas as unknown as HTMLCanvasElement,
    message => posts.push(message),
    () => Promise.resolve(host)
  );
  /** An event as the document hears it first, on its way to the canvas. */
  const over = (type: string, clientX = 0, clientY = 0) => {
    const event = new FakeEvent(type, { clientX, clientY, dataTransfer: new FakeData() });
    Object.defineProperty(event, 'target', { value: canvas });
    document.dispatchEvent(event);
    return event;
  };
  const start = (from: FakeElement = canvas) => {
    const data = new FakeData();
    const event = new FakeEvent('dragstart', { clientX: 130, clientY: 75, dataTransfer: data });
    from.dispatchEvent(event);
    return { data, event };
  };
  return {
    body,
    canvas,
    document,
    drags,
    posts,
    asked,
    over,
    start,
    answer: (action: string | null) => answer(action)
  };
}

const offer = (more: Partial<UiDragOffer>): UiDragOffer => ({
  id: 1,
  files: [],
  box: { x: 20, y: 10, width: 200, height: 80 },
  ...more
});
const file = (name: string, mediaType: string, bytes = 'x') => ({
  name,
  mediaType,
  bytes: new Blob([bytes], { type: mediaType })
});

describe('attachDragOut', () => {
  beforeEach(() => {
    for (const name of ['PointerEvent', 'MouseEvent', 'WheelEvent']) vi.stubGlobal(name, FakeEvent);
    vi.stubGlobal(
      'FileReader',
      class {
        result = '';
        onload: (() => void) | null = null;
        readAsDataURL(blob: Blob) {
          void blob.arrayBuffer().then(bytes => {
            this.result = `data:${blob.type};base64,${btoa(String.fromCharCode(...new Uint8Array(bytes)))}`;
            this.onload?.();
          });
        }
      }
    );
  });
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('makes the canvas draggable only while there is something to drag', () => {
    const { canvas, drags } = shell();
    expect(canvas.draggable).toBe(false);
    drags.hear({ type: 'dragOffer', offer: offer({ text: 'a' }) });
    expect(canvas.draggable).toBe(true);
    drags.hear({ type: 'dragOffer', offer: null });
    expect(canvas.draggable).toBe(false);
  });

  it('puts text and a link in the drag, with HTML that says the same', () => {
    const { drags, start, posts, canvas } = shell();
    const cancelled = vi.fn();
    canvas.addEventListener('pointercancel', cancelled);
    drags.hear({ type: 'dragOffer', offer: offer({ url: 'https://a.test/?a=1&b=2', text: 'Tom & <Ann>' }) });
    const { data, event } = start();
    expect(event.defaultPrevented).toBe(false);
    expect(data.kept).toEqual({
      'text/uri-list': 'https://a.test/?a=1&b=2',
      'text/x-moz-url': 'https://a.test/?a=1&b=2\nTom & <Ann>',
      'text/plain': 'Tom & <Ann>',
      'text/html': '<a href="https://a.test/?a=1&amp;b=2">Tom &amp; &lt;Ann></a>'
    });
    expect(data.effectAllowed).toBe('copyLink');
    // The press is over for the application, whatever the engine says.
    expect(cancelled).toHaveBeenCalledTimes(1);
    expect(posts).toEqual([{ type: 'dragOut', id: 1, phase: 'start', x: 30, y: 25 }]);
  });

  it('carries its name until it has a picture, and the picture by where it was taken hold of', async () => {
    const { body, drags, start, canvas } = shell();
    const plain = offer({ text: 'Total: 12' });
    drags.hear({ type: 'dragOffer', offer: plain });
    const named = start().data.carried!;
    expect(named.element.textContent).toBe('Total: 12');
    canvas.dispatchEvent(new FakeEvent('dragend', { dataTransfer: new FakeData() }));
    drags.hear({ type: 'dragOffer', offer: { ...plain, picture: new Blob(['png']) } });
    // Until it has loaded there is nothing of it to draw.
    expect(body.children).toEqual([named.element]);
    drags.dispose();
    expect(body.children).toEqual([]);
  });

  it('gives a browser one file to fetch, by a name it takes whole', async () => {
    const { drags, start, canvas } = shell();
    drags.hear({ type: 'dragOffer', offer: offer({ text: 'a,b', files: [file('Q3: a/b é.csv', 'text/csv')] }) });
    await settle();
    expect(canvas.draggable).toBe(true);
    const { data } = start();
    expect(data.kept.DownloadURL).toMatch(/^text\/csv:Q3- a-b é\.csv:blob:/);
    expect(data.kept['text/plain']).toBe('a,b');
  });

  it('drags a picture from an image over its place, which the canvas still hears through', async () => {
    const { body, drags, start, canvas } = shell();
    const heard: string[] = [];
    for (const type of ['pointerdown', 'pointermove', 'wheel']) canvas.addEventListener(type, () => heard.push(type));
    drags.hear({ type: 'dragOffer', offer: offer({ files: [file('Sales.png', 'image/png', 'png')] }) });
    await settle();
    const image = body.children.find(child => child.tagName === 'IMG')!;
    expect(image.style).toMatchObject({ left: '120px', top: '60px', width: '200px', height: '80px', opacity: '0' });
    image.dispatchEvent(new FakeEvent('pointermove'));
    image.dispatchEvent(new FakeEvent('pointerdown'));
    image.dispatchEvent(new FakeEvent('wheel'));
    image.dispatchEvent(new FakeEvent('focus'));
    expect(heard).toEqual(['pointermove', 'pointerdown', 'wheel']);
    expect(canvas.focused).toBe(0);
    await settle();
    expect(canvas.focused).toBe(1);
    expect(image.captured).toBe(1);
    const { data } = start(image);
    expect(data.kept.DownloadURL).toMatch(/^image\/png:Sales\.png:blob:/);
    expect(data.kept['text/html']).toBe('<img src="data:image/png;base64,cG5n" alt="Sales.png">');
    drags.hear({ type: 'dragOffer', offer: null });
    // Taken away under it, the drag would never be heard to end.
    expect(body.children).toContain(image);
    image.dispatchEvent(new FakeEvent('dragend', { dataTransfer: new FakeData() }));
    expect(body.children).toEqual([]);
  });

  it('leaves a picture to WebKit, which gives it up for anything the page puts in', async () => {
    const { body, drags, start } = shell({ agent: SAFARI });
    drags.hear({ type: 'dragOffer', offer: offer({ files: [file('Sales.png', 'image/png')] }) });
    await settle();
    expect(start(body.children.find(child => child.tagName === 'IMG')).data.kept).toEqual({});
  });

  it('says what crosses the canvas, takes the drag only where a zone would, and keeps it from the canvas', () => {
    const { drags, start, posts, over, canvas } = shell();
    // Somebody else's drag is not looked at.
    expect(over('dragover').defaultPrevented).toBe(false);
    drags.hear({ type: 'dragOffer', offer: offer({ text: 'a' }) });
    start();
    const first = over('dragover', 110, 60);
    expect(first.defaultPrevented).toBe(false);
    expect(first.stopped).toBe(true);
    drags.hear({ type: 'dragAccepted', accepted: true });
    expect(over('dragover', 111, 60).defaultPrevented).toBe(true);
    over('dragleave');
    expect(over('dragenter', 112, 60).defaultPrevented).toBe(false);
    expect(over('drop', 113, 60).defaultPrevented).toBe(true);
    canvas.dispatchEvent(new FakeEvent('dragend', { dataTransfer: { dropEffect: 'copy' } }));
    expect(posts.slice(1)).toEqual([
      { type: 'dragOut', id: 1, phase: 'over', x: 10, y: 10 },
      { type: 'dragOut', id: 1, phase: 'over', x: 11, y: 10 },
      { type: 'dragOut', id: 1, phase: 'leave' },
      { type: 'dragOut', id: 1, phase: 'over', x: 12, y: 10 },
      { type: 'dragOut', id: 1, phase: 'drop', x: 13, y: 10 },
      { type: 'dragOut', id: 1, phase: 'end', effect: 'copy' }
    ]);
  });

  it('gives the canvas the press WebKit loses after a drag, once', () => {
    const { drags, start, canvas, document } = shell();
    const down = vi.fn();
    canvas.addEventListener('pointerdown', down);
    const press = () => {
      const event = new FakeEvent('mousedown', { button: 0, buttons: 1, clientX: 5, clientY: 6 });
      Object.defineProperty(event, 'target', { value: canvas });
      document.dispatchEvent(event);
    };
    drags.hear({ type: 'dragOffer', offer: offer({ text: 'a' }) });
    press();
    expect(down).not.toHaveBeenCalled();
    start();
    canvas.dispatchEvent(new FakeEvent('dragend', { dataTransfer: new FakeData() }));
    press();
    press();
    expect(down).toHaveBeenCalledTimes(1);
    expect(down.mock.calls[0]![0]).toMatchObject({ clientX: 5, clientY: 6, buttons: 1 });
  });

  describe('in a desktop window', () => {
    it('has the files on disk first, and has the system drag them all', async () => {
      const { drags, start, asked, canvas, posts, answer } = shell({ platform: 'macos', agent: SAFARI });
      const files = [file('a.csv', 'text/csv', 'a'), { name: 'b.pdf', mediaType: '', path: '/data/b.pdf' }];
      drags.hear({ type: 'dragOffer', offer: offer({ files, picture: new Blob(['png']) }) });
      expect(canvas.draggable).toBe(false);
      await settle();
      expect(canvas.draggable).toBe(true);
      expect(asked[1]).toEqual({
        op: 'stageFiles',
        files: [
          { name: 'a.csv', bytes: new Uint8Array([97]) },
          { name: 'b.pdf', path: '/data/b.pdf' }
        ]
      });
      const { event, data } = start();
      expect(event.defaultPrevented).toBe(true);
      expect(data.kept).toEqual({});
      await settle();
      expect(asked[2]).toEqual({
        op: 'dragFiles',
        paths: ['/tmp/a b/a.csv', '/data/b.pdf'],
        picture: { png: new TextEncoder().encode('png'), width: 200, height: 80, x: 10, y: 15 }
      });
      expect(posts.map(post => post.phase)).toEqual(['start']);
      answer(null);
      await settle();
      expect(posts.at(-1)).toEqual({ type: 'dragOut', id: 1, phase: 'end', effect: null });
    });

    it('gives WebKitGTK the address of the file', async () => {
      const { drags, start, asked } = shell({ platform: 'linux', agent: SAFARI });
      drags.hear({ type: 'dragOffer', offer: offer({ files: [file('é #1.csv', 'text/csv')] }) });
      await settle();
      const { event, data } = start();
      expect(event.defaultPrevented).toBe(false);
      expect(data.kept).toEqual({ 'text/uri-list': 'file:///tmp/a%20b/%C3%A9%20%231.csv' });
      expect(asked.map(request => request.op)).toEqual(['capabilities', 'stageFiles']);
    });

    it('starts no drag for files that came too late', async () => {
      const { drags, canvas } = shell({ platform: 'windows' });
      drags.hear({ type: 'dragOffer', offer: offer({ files: [file('a.csv', 'text/csv')] }) });
      drags.hear({ type: 'dragOffer', offer: null });
      await settle();
      expect(canvas.draggable).toBe(false);
    });
  });
});

describe('a drag out reaching the tree, and what it offers reaching the page', () => {
  it('offers what the pointer rests on, and says which zone of its own would take it', async () => {
    const ends: unknown[] = [];
    const dropped: unknown[] = [];
    const card = dragOut({
      data: () => ({ text: 'Total: 12' }),
      payload: { type: 'card', data: 7 },
      onEnd: end => ends.push(end)
    });
    const zone = dropTarget({ accepts: 'card', onDrop: payload => void dropped.push(payload.data) });
    const { runtime, frame } = mountRuntime(
      Column(
        { width: 800, height: 600 },
        Box({ width: 200, height: 100, modifiers: [card] }),
        Box({ width: 200, height: 100, modifiers: [zone] })
      )
    );
    const sent: DragOutRuntimeMessage[] = [];
    runtime.onDragOut(message => sent.push(message));
    frame();
    runtime.input.pointer.pointerMove(20, 20);
    await new Promise(resolve => setTimeout(resolve, 60));
    expect(sent[0]).toMatchObject({
      type: 'dragOffer',
      offer: { text: 'Total: 12', files: [], box: { x: 0, y: 0, width: 200, height: 100 } }
    });
    const { id } = (sent[0] as { offer: UiDragOffer }).offer;
    sent.length = 0;
    runtime.applyDragOut({ type: 'dragOut', id, phase: 'start', x: 20, y: 20 });
    runtime.applyDragOut({ type: 'dragOut', id, phase: 'over', x: 20, y: 40 });
    runtime.applyDragOut({ type: 'dragOut', id, phase: 'over', x: 20, y: 150 });
    expect(sent).toEqual([
      { type: 'dragAccepted', accepted: false },
      { type: 'dragAccepted', accepted: true }
    ]);
    runtime.applyDragOut({ type: 'dragOut', id, phase: 'drop', x: 20, y: 150 });
    runtime.applyDragOut({ type: 'dragOut', id, phase: 'end', effect: 'copy' });
    expect(dropped).toEqual([7]);
    expect(ends).toHaveLength(1);
  });
});

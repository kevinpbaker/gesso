import { nativeResult, nativeUnsupported, type NativeHost, type NativeRequest, type NativeResult } from './native';

type Win = Window & typeof globalThis;
type PrintRequest = Extract<NativeRequest, { op: 'print' }>;

/** The pages of the last print, kept while the browser may still be reading them. */
let last: { readonly frame: HTMLIFrameElement; readonly urls: readonly string[] } | null = null;

/**
 * Prints pages from this window: `NativeService.print`, in a browser and
 * in a desktop window's webview alike, since it is the webview that has a
 * print dialog and not the process beside it.
 *
 * The pages go in a frame of their own, off the screen, so the canvas and
 * the page round it are not printed and nothing in the window moves. Each
 * is a picture in it: an SVG file opened as one can run and fetch nothing.
 */
export async function printPages(window: Win, request: PrintRequest, desktop?: NativeHost): Promise<NativeResult> {
  const { document } = window;
  if (request.pages.length === 0) {
    return nativeResult('failed', { error: 'There are no pages to print.' });
  }
  if (desktop !== undefined) {
    const { capabilities } = await desktop.perform({ op: 'capabilities' });
    if (capabilities?.platform === 'macos') {
      // WKWebView leaves `print()` to the application round it, and Electrobun does nothing with it.
      return nativeUnsupported('A macOS webview cannot print. Save a PDF with `exportPdf` and open it to print.');
    }
  }
  clear();
  const frame = document.createElement('iframe');
  frame.setAttribute('aria-hidden', 'true');
  frame.tabIndex = -1;
  // Off the screen rather than hidden: a frame that is not laid out prints nothing.
  frame.style.cssText = `position:fixed;left:-99999px;top:0;width:${request.width}px;height:${request.height}px;border:0`;
  document.body.append(frame);
  const view = frame.contentWindow as Win | null;
  if (view === null) {
    frame.remove();
    return nativeResult('failed', { error: 'The browser gave the pages no frame to print from.' });
  }
  const urls = request.pages.map(page => URL.createObjectURL(new Blob([page], { type: 'image/svg+xml' })));
  last = { frame, urls };
  const inside = view.document;
  inside.title = request.title ?? document.title;
  const style = inside.createElement('style');
  // A page a hair taller than the paper, once each is rounded, would run on to a blank one.
  style.textContent =
    `@page{size:${request.width}px ${request.height}px;margin:0}` +
    `html,body{margin:0;background:#fff}` +
    `div{width:${request.width}px;height:${request.height - 1}px;overflow:hidden;break-after:page;break-inside:avoid}` +
    `div:last-child{break-after:auto}` +
    `img{display:block;width:${request.width}px;height:${request.height}px}`;
  inside.head.append(style);
  const images = urls.map(url => {
    const sheet = inside.createElement('div');
    const image = inside.createElement('img');
    image.src = url;
    sheet.append(image);
    inside.body.append(sheet);
    return image;
  });
  await Promise.all(images.map(image => image.decode()));
  view.addEventListener('afterprint', () => setTimeout(clear), { once: true });
  view.focus();
  view.print();
  return nativeResult('ok');
}

function clear(): void {
  last?.frame.remove();
  for (const url of last?.urls ?? []) {
    URL.revokeObjectURL(url);
  }
  last = null;
}

/**
 * Whether the page's scroll surfaces are scrolled by the browser itself
 * here (`NativeScroll`), rather than by this library on the page's
 * animation frames.
 *
 * WebKit on a Mac: it moves a scroll box in a process of its own, so the
 * box goes on moving while the page is stopped. Measured on 2026-12-30 in
 * a `WKWebView` at 120 Hz: with the page stopped for 300 ms in the middle
 * of a scroll, the box was moved on every frame, where a surface drawn by
 * the page stood still for as long. The page does stop: WebKit has it wait
 * for the GPU's process before each frame that draws on WebGL, and that
 * process waits while another worker draws a screen full of pictures.
 *
 * Not elsewhere. A Chromium scrolls a box on a thread of its own as well,
 * but takes a pinch as a wheel, which the page has to hear to keep from
 * zooming the whole window, and nothing was measured to be gained there.
 * Not with touch, whose drags the worker scrolls by.
 */
export function nativeScrolls(
  agent: string = globalThis.navigator?.userAgent ?? '',
  touches: number = globalThis.navigator?.maxTouchPoints ?? 0
): boolean {
  return (
    /Macintosh/.test(agent) && /AppleWebKit\//.test(agent) && !/Chrome\/|Chromium\/|Edg\//.test(agent) && touches === 0
  );
}

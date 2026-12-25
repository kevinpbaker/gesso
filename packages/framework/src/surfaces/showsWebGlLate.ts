/**
 * Whether this browser shows a WebGL canvas one draw late: what a draw
 * leaves is on screen only once the next has been made.
 *
 * WebKitGTK does, in a web view that composites without the GPU, as
 * Electrobun's are on Linux. Measured there with WebKitGTK 2.54.3 on an
 * NVIDIA card, on a page with one WebGL canvas and nothing else: the
 * canvas kept the picture before the last until it was drawn again,
 * `gl.finish()` and `preserveDrawingBuffer` making no difference. In
 * Mockz a row's hover, drawn within 10 ms, showed after 350.
 *
 * Read from the user agent, since a page cannot see what is on screen:
 * WebKit on Linux that is not a Chromium. A WebKitGTK that does composite
 * with the GPU is included, and draws once more than it needs to.
 */
export function showsWebGlLate(agent: string = globalThis.navigator?.userAgent ?? ''): boolean {
  return /Linux/.test(agent) && /AppleWebKit\//.test(agent) && !/Android|Chrome\/|Chromium\//.test(agent);
}

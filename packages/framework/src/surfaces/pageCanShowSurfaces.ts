/**
 * Whether this page can show surfaces: `SurfaceHost` draws them with
 * WebGL 2, and with none (turned off, a blocklisted GPU, headless
 * Firefox) it draws nothing at all. A shell asks before it starts its
 * render worker, which then keeps every view on its own canvas
 * (`init.surfaces`), so a page-scrolled view is not a blank hole.
 *
 * Asked once a page: the answer does not change, and each probe makes a
 * context, which it gives back at once.
 */
let answer: boolean | undefined;

export function pageCanShowSurfaces(): boolean {
  if (answer !== undefined) {
    return answer;
  }
  if (typeof document === 'undefined') {
    return (answer = false);
  }
  try {
    const gl = document.createElement('canvas').getContext('webgl2');
    answer = gl !== null;
    gl?.getExtension('WEBGL_lose_context')?.loseContext();
  } catch {
    answer = false;
  }
  return answer;
}

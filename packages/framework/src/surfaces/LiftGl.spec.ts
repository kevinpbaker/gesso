import { afterEach, describe, expect, it, vi } from 'vitest';

import { LiftGl, type LiftGlDraw } from './LiftGl';

/** A WebGL2 context that takes every call: its constants are numbers, and every method answers an object. */
function fakeGl(): WebGL2RenderingContext {
  const given: Record<string, unknown> = { isContextLost: () => false };
  return new Proxy(given, {
    get: (target, name) => {
      if (typeof name !== 'string') return undefined;
      if (name in target) return target[name];
      return /^[A-Z0-9_]+$/.test(name) ? 1 : () => ({});
    }
  }) as unknown as WebGL2RenderingContext;
}

/** The canvas the GPU's lifts are drawn on, as the page has it: only its style is looked at here. */
function fakeCanvas(): HTMLCanvasElement {
  const gl = fakeGl();
  return {
    style: { cssText: '', visibility: '' },
    width: 0,
    height: 0,
    setAttribute: () => undefined,
    getContext: () => gl,
    addEventListener: () => undefined,
    removeEventListener: () => undefined,
    remove: () => undefined
  } as unknown as HTMLCanvasElement;
}

/** A lift's picture over the whole canvas, as \`LiftCanvas\` hands one to the GPU. */
const lift: LiftGlDraw = {
  picture: { width: 100, height: 100 } as unknown as ImageBitmap,
  fill: null,
  extent: { x: 0, y: 0, width: 100, height: 100 },
  device: [1, 0, 0, 1, 0, 0],
  alpha: 1,
  pieces: [{ span: null, mask: null }],
  askew: []
};

function liftGl(): LiftGl {
  vi.stubGlobal('document', { createElement: () => fakeCanvas() });
  const gl = new LiftGl(
    { insertBefore: () => undefined } as unknown as HTMLElement,
    { nextSibling: null } as unknown as Element
  );
  expect(gl.usable()).toBe(true);
  return gl;
}

describe('LiftGl', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('hides its canvas after a frame that draws nothing on it, so no engine shows the last lift drawn there', () => {
    const gl = liftGl();
    gl.begin(100, 100);
    gl.draw(0, lift);
    expect(gl.end()).toBe(true);
    expect(gl.canvas.style.visibility).toBe('');
    // The lift let go of: the next frame only clears the canvas.
    gl.begin(100, 100);
    expect(gl.end()).toBe(false);
    expect(gl.canvas.style.visibility).toBe('hidden');
  });

  it('shows its canvas again on the frame that next draws a lift', () => {
    const gl = liftGl();
    gl.begin(100, 100);
    gl.end();
    expect(gl.canvas.style.visibility).toBe('hidden');
    gl.begin(100, 100);
    gl.draw(0, lift);
    gl.end();
    expect(gl.canvas.style.visibility).toBe('');
  });

  it('hides its canvas when the 2D canvas takes the lifts over from it', () => {
    const gl = liftGl();
    gl.begin(100, 100);
    gl.draw(0, lift);
    gl.end();
    gl.clear();
    expect(gl.canvas.style.visibility).toBe('hidden');
  });
});

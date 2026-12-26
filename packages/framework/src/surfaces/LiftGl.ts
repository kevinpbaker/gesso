import type { SurfaceClip } from 'gesso-core/internal';

import { parseColor } from './parseColor';
import { uploadsStraightAlpha } from './uploadsStraightAlpha';

/** A canvas matrix, \`[a, b, c, d, e, f]\`. */
type Map6 = readonly [number, number, number, number, number, number];

/** A box on the device's pixels, by its edges. */
interface Edges {
  readonly left: number;
  readonly top: number;
  readonly right: number;
  readonly bottom: number;
}

/**
 * One lift as the GPU draws it: its picture, or its fill, over \`extent\`
 * through \`device\` (the extent's units to device pixels), at \`alpha\`.
 * Drawn once for each piece: the device pixels a square clip leaves (the
 * scissor's; null for the whole canvas), cut in a rounded corner's square
 * by that corner's mask. And everywhere by the clips put askew.
 */
export interface LiftGlDraw {
  readonly picture: ImageBitmap | null;
  readonly fill: string | null;
  readonly extent: { readonly x: number; readonly y: number; readonly width: number; readonly height: number };
  readonly device: Map6;
  readonly alpha: number;
  readonly pieces: readonly { readonly span: Edges | null; readonly mask: HTMLCanvasElement | null }[];
  readonly askew: readonly { readonly clip: SurfaceClip; readonly map: Map6 }[];
}

/** The most clips put askew a lift is cut by on the GPU (\`LIFT_FRAGMENT\`): the innermost. */
const ASKEW_CLIPS = 4;

const LIFT_VERTEX = `#version 300 es
in vec2 corner;
uniform vec2 view;
uniform vec4 extent;
uniform vec3 mapX;
uniform vec3 mapY;
out vec2 uv;
void main() {
  uv = corner;
  vec3 p = vec3(extent.xy + corner * extent.zw, 1.0);
  vec2 device = vec2(dot(mapX, p), dot(mapY, p));
  gl_Position = vec4(device / view * vec2(2.0, -2.0) + vec2(-1.0, 1.0), 0.0, 1.0);
}`;

/**
 * A lift's picture (\`mode\` 0), its fill (1), or a group of lifts drawn
 * together (2, sampled where it lands), at \`alpha\`: in a corner's square
 * through the corner's mask, a canvas the processor filled as the
 * worker's corners are (\`CornerMasks\`), and through each clip put askew,
 * smoothed over a device pixel as a canvas smooths a clip.
 */
const LIFT_FRAGMENT = `#version 300 es
precision highp float;
in vec2 uv;
uniform vec2 view;
uniform sampler2D pixels;
uniform sampler2D mask;
uniform float straight;
uniform float alpha;
uniform vec4 fill;
uniform int mode;
uniform vec4 maskRect;
uniform int askewCount;
uniform vec3 askewX[${ASKEW_CLIPS}];
uniform vec3 askewY[${ASKEW_CLIPS}];
uniform vec4 askewRects[${ASKEW_CLIPS}];
uniform vec4 askewRadii[${ASKEW_CLIPS}];
uniform float askewScales[${ASKEW_CLIPS}];
out vec4 color;
void main() {
  vec3 p = vec3(gl_FragCoord.x, view.y - gl_FragCoord.y, 1.0);
  vec4 c;
  if (mode == 0) {
    c = texture(pixels, uv);
    c.rgb *= mix(1.0, c.a, straight);
  } else if (mode == 1) {
    c = fill;
  } else {
    c = texture(pixels, gl_FragCoord.xy / view);
  }
  float cover = alpha;
  if (maskRect.z > 0.0) {
    cover *= texture(mask, (p.xy - maskRect.xy) / maskRect.zw).a;
  }
  for (int i = 0; i < ${ASKEW_CLIPS}; i++) {
    if (i >= askewCount) {
      break;
    }
    vec2 local = vec2(dot(askewX[i], p), dot(askewY[i], p));
    vec2 half_ = askewRects[i].zw * 0.5;
    vec2 q = local - askewRects[i].xy - half_;
    vec4 r = askewRadii[i];
    float radius = q.x < 0.0 ? (q.y < 0.0 ? r.x : r.w) : (q.y < 0.0 ? r.y : r.z);
    vec2 d = abs(q) - half_ + radius;
    float distance = length(max(d, 0.0)) + min(max(d.x, d.y), 0.0) - radius;
    cover *= clamp(0.5 - distance * askewScales[i], 0.0, 1.0);
  }
  color = c * cover;
}`;

interface LiftProgram {
  readonly program: WebGLProgram;
  readonly quad: WebGLVertexArrayObject;
  readonly straight: boolean;
  readonly uniforms: Record<string, WebGLUniformLocation | null>;
}

/** A group's own framebuffer, the canvas's size: see \`group\`. */
interface GroupTarget {
  readonly framebuffer: WebGLFramebuffer;
  readonly texture: WebGLTexture;
  width: number;
  height: number;
}

/**
 * Draws the lifts on the GPU, on a WebGL canvas of their own over the
 * worker's (\`LiftCanvas\`).
 *
 * **Why not a 2D canvas.** WebKit draws a 2D canvas on the processor, in
 * its GPU process, and the page's WebGL work waits behind it there. A
 * tray sliding over Play drew two pictures of 700 by 1600 device pixels
 * on a canvas of 2856 by 1608 on every frame: the surfaces' first upload
 * on each frame waited 12 to 35 ms for it, and the slide dropped a frame
 * in four. Here each picture is a texture, uploaded once, and a frame
 * draws a few quads.
 *
 * Targets: 0 is the canvas; \`group\` hands out the others, one for each
 * depth of faded groups inside each other.
 */
export class LiftGl {
  readonly canvas: HTMLCanvasElement;
  private readonly gl: WebGL2RenderingContext | null;
  private program: LiftProgram | null = null;
  private readonly textures = new Map<ImageBitmap | HTMLCanvasElement, WebGLTexture>();
  private readonly used = new Set<ImageBitmap | HTMLCanvasElement>();
  private readonly groups: GroupTarget[] = [];
  private lost = false;
  private shown = false;
  /** Whether the canvas is hidden, for a frame that drew nothing on it (\`end\`). */
  private hidden = false;
  /** How many textures this frame has written. */
  private written = 0;
  private width = 1;
  private height = 1;
  private readonly detach: () => void;

  constructor(host: HTMLElement, above: Element) {
    this.canvas = document.createElement('canvas');
    this.canvas.style.cssText = 'position:absolute;left:0;top:0;width:100%;height:100%;pointer-events:none;z-index:2';
    this.canvas.setAttribute('aria-hidden', 'true');
    host.insertBefore(this.canvas, above.nextSibling);
    this.gl = this.canvas.getContext('webgl2', { alpha: true, antialias: false, premultipliedAlpha: true });
    // Lost, its textures are gone: the lifts are drawn on the 2D canvas until it comes back, then uploaded again.
    const onLost = (event: Event): void => {
      event.preventDefault();
      this.lost = true;
      this.forget();
    };
    const onRestored = (): void => {
      this.lost = false;
      this.forget();
    };
    this.canvas.addEventListener('webglcontextlost', onLost);
    this.canvas.addEventListener('webglcontextrestored', onRestored);
    this.detach = () => {
      this.canvas.removeEventListener('webglcontextlost', onLost);
      this.canvas.removeEventListener('webglcontextrestored', onRestored);
    };
  }

  /** Whether it can draw now: a context that compiled its program, and is not lost. */
  usable(): boolean {
    const gl = this.gl;
    if (gl === null || this.lost || gl.isContextLost()) {
      return false;
    }
    try {
      this.program ??= makeProgram(gl);
    } catch {
      return false;
    }
    return true;
  }

  /** Starts a frame on a canvas \`width\` by \`height\` device pixels, cleared. */
  begin(width: number, height: number): void {
    const gl = this.gl!;
    if (this.canvas.width !== width || this.canvas.height !== height) {
      this.canvas.width = width;
      this.canvas.height = height;
    }
    this.width = width;
    this.height = height;
    const program = this.program!;
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.viewport(0, 0, width, height);
    gl.disable(gl.SCISSOR_TEST);
    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    gl.useProgram(program.program);
    gl.bindVertexArray(program.quad);
    gl.uniform2f(program.uniforms.view!, width, height);
    gl.uniform1f(program.uniforms.straight!, program.straight ? 1 : 0);
    gl.uniform1i(program.uniforms.pixels!, 0);
    gl.uniform1i(program.uniforms.mask!, 1);
    this.shown = false;
    this.written = 0;
  }

  /** Draws one lift on \`target\`; whether any of it was drawn. */
  draw(target: number, lift: LiftGlDraw): boolean {
    const gl = this.gl!;
    const { uniforms } = this.program!;
    const color = lift.fill === null ? null : parseColor(lift.fill);
    if (lift.picture === null && color === null) {
      return false;
    }
    this.bindTarget(target);
    if (lift.picture !== null) {
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, this.texture(lift.picture));
      gl.uniform1i(uniforms.mode!, 0);
    } else {
      gl.uniform1i(uniforms.mode!, 1);
      gl.uniform4f(uniforms.fill!, color![0] * color![3], color![1] * color![3], color![2] * color![3], color![3]);
    }
    const { a, b, c, d, e, f } = named(lift.device);
    gl.uniform3f(uniforms.mapX!, a, c, e);
    gl.uniform3f(uniforms.mapY!, b, d, f);
    gl.uniform4f(uniforms.extent!, lift.extent.x, lift.extent.y, lift.extent.width, lift.extent.height);
    gl.uniform1f(uniforms.alpha!, lift.alpha);
    this.setAskew(lift.askew);
    let drawn = false;
    for (const piece of lift.pieces) {
      if (!this.scissor(piece.span)) {
        continue;
      }
      if (piece.mask !== null && piece.span !== null) {
        gl.activeTexture(gl.TEXTURE1);
        gl.bindTexture(gl.TEXTURE_2D, this.texture(piece.mask));
        gl.activeTexture(gl.TEXTURE0);
        const { left, top, right, bottom } = piece.span;
        gl.uniform4f(uniforms.maskRect!, left, top, right - left, bottom - top);
      } else {
        gl.uniform4f(uniforms.maskRect!, 0, 0, 0, 0);
      }
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
      drawn = true;
    }
    gl.disable(gl.SCISSOR_TEST);
    this.shown ||= drawn && target === 0;
    return drawn;
  }

  /**
   * Keeps a picture's texture through this frame, written now when it has
   * none and this frame has written none: one is enough for a frame.
   */
  prepare(source: ImageBitmap): void {
    if (this.textures.has(source)) {
      this.used.add(source);
    } else if (this.written === 0) {
      this.texture(source);
    }
  }

  /** A target for a group of lifts at \`depth\`, cleared, the canvas's size: drawn on, then \`composite\`d. */
  group(depth: number): number | null {
    const gl = this.gl!;
    let held = this.groups[depth];
    if (held === undefined) {
      const framebuffer = gl.createFramebuffer();
      const texture = gl.createTexture();
      if (framebuffer === null || texture === null) {
        return null;
      }
      held = { framebuffer, texture, width: 0, height: 0 };
      this.groups[depth] = held;
    }
    if (held.width !== this.width || held.height !== this.height) {
      gl.bindTexture(gl.TEXTURE_2D, held.texture);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, this.width, this.height, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
      clampAndFilter(gl, gl.NEAREST);
      gl.bindFramebuffer(gl.FRAMEBUFFER, held.framebuffer);
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, held.texture, 0);
      held.width = this.width;
      held.height = this.height;
    }
    const target = depth + 1;
    this.bindTarget(target);
    gl.disable(gl.SCISSOR_TEST);
    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT);
    return target;
  }

  /** Draws the lifts drawn on \`group\` on \`target\`, faded by \`alpha\` as one. */
  composite(target: number, group: number, alpha: number): void {
    const gl = this.gl!;
    const { uniforms } = this.program!;
    this.bindTarget(target);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, this.groups[group - 1]!.texture);
    gl.uniform1i(uniforms.mode!, 2);
    gl.uniform3f(uniforms.mapX!, 1, 0, 0);
    gl.uniform3f(uniforms.mapY!, 0, 1, 0);
    gl.uniform4f(uniforms.extent!, 0, 0, this.width, this.height);
    gl.uniform1f(uniforms.alpha!, alpha);
    gl.uniform4f(uniforms.maskRect!, 0, 0, 0, 0);
    gl.uniform1i(uniforms.askewCount!, 0);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    this.shown ||= target === 0;
  }

  /**
   * Ends a frame: the textures it did not draw with are let go of, and the
   * canvas is hidden when the frame drew nothing on it. Whether it drew
   * anything.
   *
   * **Why hidden.** A frame that only clears the canvas is not always
   * shown: WebKitGTK, drawing without compositing as the Linux app does,
   * kept the last lift drawn here on the page after the frame that let go
   * of it cleared the canvas. A tour's card stayed where its glide had
   * left it, over the card the worker drew where it came to rest, and a
   * press went to the one under it. A hidden canvas is not painted at all.
   */
  end(): boolean {
    const gl = this.gl!;
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    for (const [source, texture] of this.textures) {
      if (!this.used.has(source)) {
        gl.deleteTexture(texture);
        this.textures.delete(source);
      }
    }
    this.used.clear();
    if (this.hidden === this.shown) {
      this.hidden = !this.shown;
      this.canvas.style.visibility = this.hidden ? 'hidden' : '';
    }
    return this.shown;
  }

  /** Clears the canvas, when it shows anything, for the 2D canvas to draw every lift. */
  clear(): void {
    if (!this.shown || !this.usable()) {
      return;
    }
    const gl = this.gl!;
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.disable(gl.SCISSOR_TEST);
    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT);
    this.shown = false;
    this.end();
  }

  dispose(): void {
    if (this.gl !== null && !this.gl.isContextLost()) {
      for (const texture of this.textures.values()) {
        this.gl.deleteTexture(texture);
      }
      for (const group of this.groups) {
        this.gl.deleteFramebuffer(group.framebuffer);
        this.gl.deleteTexture(group.texture);
      }
    }
    this.forget();
    this.detach();
    this.canvas.remove();
  }

  private forget(): void {
    this.textures.clear();
    this.used.clear();
    this.groups.length = 0;
    this.program = null;
    this.shown = false;
  }

  private bindTarget(target: number): void {
    const gl = this.gl!;
    gl.bindFramebuffer(gl.FRAMEBUFFER, target === 0 ? null : this.groups[target - 1]!.framebuffer);
  }

  /** Sets the scissor to \`span\`, or none for the whole canvas; false when it leaves nothing. */
  private scissor(span: Edges | null): boolean {
    const gl = this.gl!;
    if (span === null) {
      gl.disable(gl.SCISSOR_TEST);
      return true;
    }
    const left = Math.max(0, Math.floor(span.left));
    const top = Math.max(0, Math.floor(span.top));
    const right = Math.min(this.width, Math.ceil(span.right));
    const bottom = Math.min(this.height, Math.ceil(span.bottom));
    if (right <= left || bottom <= top) {
      return false;
    }
    gl.enable(gl.SCISSOR_TEST);
    gl.scissor(left, this.height - bottom, right - left, bottom - top);
    return true;
  }

  /** The clips put askew, as the shader takes them: device pixels to each clip's units, and back by its scale. */
  private setAskew(askew: LiftGlDraw['askew']): void {
    const gl = this.gl!;
    const { uniforms } = this.program!;
    const innermost = askew.slice(-ASKEW_CLIPS);
    gl.uniform1i(uniforms.askewCount!, innermost.length);
    if (innermost.length === 0) {
      return;
    }
    const xs = new Float32Array(3 * ASKEW_CLIPS);
    const ys = new Float32Array(3 * ASKEW_CLIPS);
    const rects = new Float32Array(4 * ASKEW_CLIPS);
    const radii = new Float32Array(4 * ASKEW_CLIPS);
    const scales = new Float32Array(ASKEW_CLIPS);
    innermost.forEach(({ clip, map }, at) => {
      const { a, b, c, d, e, f } = named(map);
      const det = a * d - b * c;
      xs.set([d / det, -c / det, (c * f - d * e) / det], at * 3);
      ys.set([-b / det, a / det, (b * e - a * f) / det], at * 3);
      rects.set([clip.x, clip.y, clip.width, clip.height], at * 4);
      radii.set(clip.radius, at * 4);
      scales[at] = Math.sqrt(Math.abs(det));
    });
    gl.uniform3fv(uniforms.askewX!, xs);
    gl.uniform3fv(uniforms.askewY!, ys);
    gl.uniform4fv(uniforms.askewRects!, rects);
    gl.uniform4fv(uniforms.askewRadii!, radii);
    gl.uniform1fv(uniforms.askewScales!, scales);
  }

  /** A picture's or a mask's texture, written the first time it is drawn. */
  private texture(source: ImageBitmap | HTMLCanvasElement): WebGLTexture | null {
    this.used.add(source);
    const held = this.textures.get(source);
    if (held !== undefined) {
      return held;
    }
    const gl = this.gl!;
    const texture = gl.createTexture();
    if (texture === null) {
      return null;
    }
    gl.bindTexture(gl.TEXTURE_2D, texture);
    clampAndFilter(gl, gl.LINEAR);
    // A picture's colors are taken multiplied by its alpha, as the surfaces' are (\`uploadsStraightAlpha\`); a mask's
    // alpha alone is read.
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, source);
    this.textures.set(source, texture);
    this.written++;
    return texture;
  }
}

function makeProgram(gl: WebGL2RenderingContext): LiftProgram {
  const compile = (type: number, source: string): WebGLShader => {
    const shader = gl.createShader(type)!;
    gl.shaderSource(shader, source);
    gl.compileShader(shader);
    if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
      throw new Error(`Lift shader: ${gl.getShaderInfoLog(shader) ?? 'did not compile'}`);
    }
    return shader;
  };
  const program = gl.createProgram();
  gl.attachShader(program, compile(gl.VERTEX_SHADER, LIFT_VERTEX));
  gl.attachShader(program, compile(gl.FRAGMENT_SHADER, LIFT_FRAGMENT));
  gl.bindAttribLocation(program, 0, 'corner');
  gl.linkProgram(program);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
    throw new Error(`Lift program: ${gl.getProgramInfoLog(program) ?? 'did not link'}`);
  }
  const quad = gl.createVertexArray();
  gl.bindVertexArray(quad);
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([0, 0, 1, 0, 0, 1, 1, 1]), gl.STATIC_DRAW);
  gl.enableVertexAttribArray(0);
  gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
  const names = [
    'view',
    'extent',
    'mapX',
    'mapY',
    'pixels',
    'mask',
    'straight',
    'alpha',
    'fill',
    'mode',
    'maskRect',
    'askewCount',
    'askewX',
    'askewY',
    'askewRects',
    'askewRadii',
    'askewScales'
  ];
  const uniforms: Record<string, WebGLUniformLocation | null> = {};
  for (const name of names) {
    uniforms[name] = gl.getUniformLocation(program, name);
  }
  return { program, quad, straight: uploadsStraightAlpha(gl), uniforms };
}

function clampAndFilter(gl: WebGL2RenderingContext, filter: number): void {
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, filter);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, filter);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
}

function named([a, b, c, d, e, f]: Map6): { a: number; b: number; c: number; d: number; e: number; f: number } {
  return { a, b, c, d, e, f };
}

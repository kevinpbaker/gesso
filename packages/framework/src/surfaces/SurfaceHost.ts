import type { SurfaceBoxUpdate } from 'gesso-core';

import type {
  SurfaceCameraMessage,
  SurfaceResetMessage,
  SurfaceCommand,
  SurfaceOptions,
  SurfaceShellUpdate
} from './SurfaceProtocol';
import { cameraMoved, pageTimers, reportCameras, type ReportedSurface } from './SurfaceCameraReports';
import { SurfaceUploads } from './SurfaceUploads';
import { uploadsStraightAlpha } from './uploadsStraightAlpha';

/**
 * The page's side of the surfaces: one WebGL canvas under the app's
 * canvas, which draws each surface's background, its dots and its layers'
 * pixels under a camera this thread moves, on every animation frame,
 * whatever the render worker is doing.
 *
 * **Why WebGL and not a DOM canvas per layer.** Both were measured on
 * 2026-12-04 with 152 frame-sized bitmaps: in Safari, DOM `bitmaprenderer`
 * canvases under one CSS transform dropped 5–14 frames of each zoomed-out
 * pan (the compositor's cost grows with the layers on screen), and one
 * WebGL canvas drawing them as quads dropped none.
 *
 * **Input.** Over a surface whose gestures are the camera's, a wheel pans
 * it, a ctrl-wheel or a pinch zooms it about the pointer, and the worker
 * never sees them. A drag on the ground is the worker's to start (it knows
 * what is ground); it asks with `drag`, and the page pans from the press.
 */
export class SurfaceHost {
  private readonly gl: WebGL2RenderingContext | null;
  private readonly glCanvas: HTMLCanvasElement;
  private readonly surfaces = new Map<string, HostSurface>();
  private readonly layers = new Map<number, HostLayer>();
  /** What the worker sent that is not applied yet: a layer's change, or the id of one to drop. */
  private readonly uploads = new SurfaceUploads();
  private program: Programs | null = null;
  private frame = 0;
  private lastDown: { x: number; y: number } | null = null;
  private dragging: { surface: HostSurface; x: number; y: number } | null = null;
  private pinch: { surface: HostSurface; scale: number } | null = null;
  private readonly detach: () => void;

  constructor(
    host: HTMLElement,
    private readonly canvas: HTMLCanvasElement,
    private readonly post: (message: SurfaceCameraMessage | SurfaceResetMessage) => void
  ) {
    (globalThis as unknown as { __surfaceHost: unknown }).__surfaceHost = this; // PERF-TEMP
    this.glCanvas = document.createElement('canvas');
    this.glCanvas.style.cssText = 'position:absolute;left:0;top:0;width:100%;height:100%;pointer-events:none;z-index:0';
    this.glCanvas.setAttribute('aria-hidden', 'true');
    if (getComputedStyle(host).position === 'static') {
      host.style.position = 'relative';
    }
    canvas.style.position = 'relative';
    canvas.style.zIndex = '1';
    host.insertBefore(this.glCanvas, canvas);
    this.gl = this.glCanvas.getContext('webgl2', {
      alpha: true,
      antialias: false,
      premultipliedAlpha: true,
      // Marks where tiles show, so a surface's floor fills only what they leave.
      stencil: true
    });
    // WebKit drops a context under GPU memory pressure or when the GPU
    // resets. Kept from the default, which is never to give it back, the
    // board goes blank for good; restored, every texture is gone, so the
    // worker sends its layers again.
    const onLost = (event: Event): void => {
      event.preventDefault();
      this.forgetTextures();
    };
    const onRestored = (): void => {
      this.forgetTextures();
      this.post({ type: 'surfaceReset' });
      this.requestDraw();
    };
    this.glCanvas.addEventListener('webglcontextlost', onLost);
    this.glCanvas.addEventListener('webglcontextrestored', onRestored);
    const onWheel = (event: WheelEvent): void => this.onWheel(event);
    const onGestureStart = (event: Event): void => this.onGesture(event as GestureLike, 'start');
    const onGestureChange = (event: Event): void => this.onGesture(event as GestureLike, 'change');
    const onGestureEnd = (event: Event): void => this.onGesture(event as GestureLike, 'end');
    const onDown = (event: PointerEvent): void => {
      this.lastDown = { x: event.clientX, y: event.clientY };
      // Before the press reaches the worker, on the same channel: it is hit against the camera shown, not the last one reported.
      this.report();
    };
    const onMove = (event: PointerEvent): void => this.onDragMove(event);
    const onUp = (): void => {
      this.dragging = null;
    };
    canvas.addEventListener('wheel', onWheel, {
      passive: false,
      capture: true
    });
    canvas.addEventListener('gesturestart', onGestureStart, { capture: true });
    canvas.addEventListener('gesturechange', onGestureChange, {
      capture: true
    });
    canvas.addEventListener('gestureend', onGestureEnd, { capture: true });
    canvas.addEventListener('pointerdown', onDown, { capture: true });
    window.addEventListener('pointermove', onMove, { capture: true });
    window.addEventListener('pointerup', onUp, { capture: true });
    window.addEventListener('pointercancel', onUp, { capture: true });
    this.detach = () => {
      this.glCanvas.removeEventListener('webglcontextlost', onLost);
      this.glCanvas.removeEventListener('webglcontextrestored', onRestored);
      canvas.removeEventListener('wheel', onWheel, { capture: true });
      canvas.removeEventListener('gesturestart', onGestureStart, {
        capture: true
      });
      canvas.removeEventListener('gesturechange', onGestureChange, {
        capture: true
      });
      canvas.removeEventListener('gestureend', onGestureEnd, { capture: true });
      canvas.removeEventListener('pointerdown', onDown, { capture: true });
      window.removeEventListener('pointermove', onMove, { capture: true });
      window.removeEventListener('pointerup', onUp, { capture: true });
      window.removeEventListener('pointercancel', onUp, { capture: true });
    };
  }

  apply(update: SurfaceShellUpdate): void {
    for (const box of update.surfaces) {
      this.surfaceFor(box.id).box = box;
    }
    // A few uploads a frame, tiles first (see `SurfaceUploads`): what a layer showed stays until what replaces it is up.
    for (const change of update.layers) {
      this.uploads.change(change);
    }
    for (const id of update.drops) {
      this.uploads.drop(id);
    }
    this.uploads.endUpdate();
    perfMark(perfStats.applies); // PERF-TEMP
    this.requestDraw();
  }

  /** Applies what the worker sent until this frame has spent its upload budget (see `SurfaceUploads`). */
  private drain(): void {
    const had = this.uploads.pending; // PERF-TEMP
    this.uploads.drain(next => (typeof next === 'number' ? this.drop(next) : this.change(next)), UPLOAD_BUDGET_MS);
    if (had && !this.uploads.pending) {
      perfMark(perfStats.settles); // PERF-TEMP
    }
  }

  private change(change: SurfaceShellUpdate['layers'][number]): void {
    let layer = this.layers.get(change.id);
    if (layer === undefined) {
      layer = {
        surface: change.surface,
        x: 0,
        y: 0,
        width: 0,
        height: 0,
        hidden: false,
        texture: null,
        placed: false,
        tier: change.live === true ? LIVE : change.floor === true ? FLOOR : change.overlay === true ? TILE : LAYER,
        pending: null
      };
      this.layers.set(change.id, layer);
    }
    if (change.band !== undefined) {
      this.band(layer, change);
      return;
    }
    if (layer.pending !== null) {
      // Whole pixels, or none, replace a picture still coming in bands.
      this.gl?.deleteTexture(layer.pending.texture);
      layer.pending = null;
    }
    if (change.hidden === true) {
      layer.hidden = true;
    } else if (change.x !== undefined) {
      layer.x = change.x;
      layer.y = change.y!;
      layer.width = change.width!;
      layer.height = change.height!;
      layer.hidden = false;
      layer.placed = true;
    }
    if (change.bitmap !== undefined) {
      if (change.region === undefined) {
        this.upload(layer, change.bitmap);
      } else {
        this.uploadPart(layer, change.bitmap, change.region.x, change.region.y);
      }
    }
  }

  /**
   * One band of a layer's new pixels, written into a texture of its own
   * that replaces the one shown once the last band is in: until then the
   * layer shows what it did, where it did.
   */
  private band(layer: HostLayer, change: SurfaceShellUpdate['layers'][number]): void {
    const gl = this.gl;
    const band = change.band!;
    const bitmap = change.bitmap!;
    if (gl === null) {
      bitmap.close();
      return;
    }
    if (band.y === 0) {
      if (layer.pending !== null) {
        gl.deleteTexture(layer.pending.texture);
      }
      const texture = gl.createTexture();
      gl.bindTexture(gl.TEXTURE_2D, texture);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, band.width, band.height, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
      layer.pending = {
        texture,
        place:
          change.x === undefined ? null : { x: change.x, y: change.y!, width: change.width!, height: change.height! }
      };
    }
    const pending = layer.pending;
    if (pending === null) {
      // Its first band went to a texture since lost or replaced.
      bitmap.close();
      return;
    }
    const perfStart = performance.now(); // PERF-TEMP
    const perfPixels = bitmap.width * bitmap.height; // PERF-TEMP
    gl.bindTexture(gl.TEXTURE_2D, pending.texture);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
    gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, band.y, gl.RGBA, gl.UNSIGNED_BYTE, bitmap);
    perfStats.uploads++; // PERF-TEMP
    perfStats.uploadPixels += perfPixels; // PERF-TEMP
    bitmap.close();
    if (band.last) {
      const perfMip = performance.now(); // PERF-TEMP
      gl.generateMipmap(gl.TEXTURE_2D);
      perfStats.mipMs += performance.now() - perfMip; // PERF-TEMP
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      if (layer.texture !== null) {
        gl.deleteTexture(layer.texture);
      }
      layer.texture = pending.texture;
      layer.pending = null;
      if (pending.place !== null) {
        Object.assign(layer, pending.place);
        layer.hidden = false;
        layer.placed = true;
      }
    }
    const perfMs = performance.now() - perfStart; // PERF-TEMP
    perfStats.uploadMs += perfMs; // PERF-TEMP
    if (perfMs > perfStats.maxUploadMs) {
      perfStats.maxUploadMs = perfMs; // PERF-TEMP
      perfStats.maxUploadPixels = perfPixels; // PERF-TEMP
    }
  }

  /** What lived in the lost context: the programs and every layer's texture. */
  private forgetTextures(): void {
    this.program = null;
    for (const layer of this.layers.values()) {
      layer.texture = null;
      layer.pending = null;
    }
  }

  private drop(id: number): void {
    const layer = this.layers.get(id);
    if (layer?.texture != null) {
      this.gl?.deleteTexture(layer.texture);
    }
    if (layer?.pending != null) {
      this.gl?.deleteTexture(layer.pending.texture);
    }
    this.layers.delete(id);
  }

  command(command: SurfaceCommand): void {
    const surface = this.surfaceFor(command.id);
    if (command.kind === 'configure') {
      surface.options = command;
      this.requestDraw();
    } else if (command.kind === 'set') {
      surface.camera = command.camera;
      this.moved(surface);
    } else if (command.kind === 'drag' && this.lastDown !== null) {
      this.dragging = { surface, x: this.lastDown.x, y: this.lastDown.y };
    }
  }

  dispose(): void {
    this.detach();
    cancelAnimationFrame(this.frame);
    for (const surface of this.surfaces.values()) {
      pageTimers.clear(surface.stillTimer);
    }
    this.glCanvas.remove();
  }

  // -------------------------------------------------------------------------
  // Input
  // -------------------------------------------------------------------------

  /** The camera surface under a point in client pixels, and the point in its box. */
  private surfaceAt(clientX: number, clientY: number): { surface: HostSurface; x: number; y: number } | null {
    const origin = this.canvas.getBoundingClientRect();
    const x = clientX - origin.left;
    const y = clientY - origin.top;
    for (const surface of this.surfaces.values()) {
      const box = surface.box;
      if (
        box !== null &&
        surface.options.gestures === 'camera' &&
        x >= box.x &&
        y >= box.y &&
        x < box.x + box.width &&
        y < box.y + box.height
      ) {
        return { surface, x: x - box.x, y: y - box.y };
      }
    }
    return null;
  }

  private onWheel(event: WheelEvent): void {
    const at = this.surfaceAt(event.clientX, event.clientY);
    if (at === null) {
      return;
    }
    event.preventDefault();
    event.stopImmediatePropagation();
    const unit = event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? at.surface.box!.height : 1;
    if (event.ctrlKey || event.metaKey) {
      const step = Math.min(WHEEL_ZOOM_STEP, Math.max(-WHEEL_ZOOM_STEP, -event.deltaY * unit * WHEEL_ZOOM_RATE));
      this.zoomAt(at.surface, at.x, at.y, Math.exp(step));
    } else {
      const camera = at.surface.camera;
      at.surface.camera = {
        ...camera,
        x: camera.x - event.deltaX * unit,
        y: camera.y - event.deltaY * unit
      };
      this.moved(at.surface);
    }
  }

  private onGesture(event: GestureLike, phase: 'start' | 'change' | 'end'): void {
    if (phase === 'start') {
      const at = this.surfaceAt(event.clientX, event.clientY);
      this.pinch = at === null ? null : { surface: at.surface, scale: 1 };
    }
    if (this.pinch === null) {
      return;
    }
    event.preventDefault();
    event.stopImmediatePropagation();
    if (phase === 'change' && event.scale > 0) {
      const origin = this.canvas.getBoundingClientRect();
      const box = this.pinch.surface.box!;
      this.zoomAt(
        this.pinch.surface,
        event.clientX - origin.left - box.x,
        event.clientY - origin.top - box.y,
        event.scale / this.pinch.scale
      );
      this.pinch.scale = event.scale;
    }
    if (phase === 'end') {
      this.pinch = null;
    }
  }

  private onDragMove(event: PointerEvent): void {
    const drag = this.dragging;
    if (drag === null) {
      return;
    }
    const camera = drag.surface.camera;
    drag.surface.camera = {
      ...camera,
      x: camera.x + event.clientX - drag.x,
      y: camera.y + event.clientY - drag.y
    };
    drag.x = event.clientX;
    drag.y = event.clientY;
    this.moved(drag.surface);
  }

  private zoomAt(surface: HostSurface, x: number, y: number, factor: number): void {
    const camera = surface.camera;
    const scale = Math.min(surface.options.maxScale, Math.max(surface.options.minScale, camera.scale * factor));
    const ratio = scale / camera.scale;
    surface.camera = {
      x: x - (x - camera.x) * ratio,
      y: y - (y - camera.y) * ratio,
      scale
    };
    this.moved(surface);
  }

  /**
   * The camera moved here: drawn on the next frame, and the worker told
   * then. Where it stops, its corner is put on a whole device pixel: the
   * worker paints the tiles a pixel to a pixel there, and a tile placed
   * between pixels is resampled, which blurs small text.
   */
  private moved(surface: HostSurface): void {
    cameraMoved(surface, this.post, pageTimers, camera => {
      const box = surface.box;
      const dpr = window.devicePixelRatio || 1;
      if (box === null) {
        return camera;
      }
      this.requestDraw();
      return {
        ...camera,
        x: Math.round((box.x + camera.x) * dpr) / dpr - box.x,
        y: Math.round((box.y + camera.y) * dpr) / dpr - box.y
      };
    });
    this.requestDraw();
  }

  // -------------------------------------------------------------------------
  // Drawing
  // -------------------------------------------------------------------------

  private surfaceFor(id: string): HostSurface {
    let surface = this.surfaces.get(id);
    if (surface === undefined) {
      surface = {
        id,
        box: null,
        camera: { x: 0, y: 0, scale: 1 },
        options: {
          gestures: 'camera',
          minScale: 0.01,
          maxScale: 4,
          dots: null
        },
        unreported: false,
        stillTimer: undefined
      };
      this.surfaces.set(id, surface);
    }
    return surface;
  }

  private requestDraw(): void {
    if (this.frame === 0) {
      this.frame = requestAnimationFrame(() => {
        this.frame = 0;
        this.draw();
      });
    }
  }

  private upload(layer: HostLayer, bitmap: ImageBitmap): void {
    const gl = this.gl;
    if (gl === null) {
      bitmap.close();
      return;
    }
    const perfStart = performance.now(); // PERF-TEMP
    const perfPixels = bitmap.width * bitmap.height; // PERF-TEMP
    layer.texture ??= gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, layer.texture);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, bitmap);
    const perfMip = performance.now(); // PERF-TEMP
    gl.generateMipmap(gl.TEXTURE_2D);
    perfStats.mipMs += performance.now() - perfMip; // PERF-TEMP
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    bitmap.close();
    perfStats.uploads++; // PERF-TEMP
    perfStats.uploadMs += performance.now() - perfStart; // PERF-TEMP
    perfStats.uploadPixels += perfPixels; // PERF-TEMP
    if (performance.now() - perfStart > perfStats.maxUploadMs) {
      perfStats.maxUploadMs = performance.now() - perfStart; // PERF-TEMP
      perfStats.maxUploadPixels = perfPixels; // PERF-TEMP
    }
  }

  /**
   * Writes a part of a layer's pixels into the texture it has. With no
   * texture (none yet, or the context was lost) there is nothing to write
   * into, and the worker sends the whole layer again when it needs to.
   */
  private uploadPart(layer: HostLayer, bitmap: ImageBitmap, x: number, y: number): void {
    const gl = this.gl;
    if (gl === null || layer.texture === null) {
      bitmap.close();
      return;
    }
    const perfStart = performance.now(); // PERF-TEMP
    gl.bindTexture(gl.TEXTURE_2D, layer.texture);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
    gl.texSubImage2D(gl.TEXTURE_2D, 0, x, y, gl.RGBA, gl.UNSIGNED_BYTE, bitmap);
    gl.generateMipmap(gl.TEXTURE_2D);
    perfStats.uploads++; // PERF-TEMP
    perfStats.uploadMs += performance.now() - perfStart; // PERF-TEMP
    perfStats.uploadPixels += bitmap.width * bitmap.height; // PERF-TEMP
    bitmap.close();
  }

  private draw(): void {
    const perfStart = performance.now(); // PERF-TEMP
    try {
      this.drawFrame();
    } finally {
      const ms = performance.now() - perfStart; // PERF-TEMP
      perfStats.draws++; // PERF-TEMP
      perfStats.drawMs += ms; // PERF-TEMP
      perfStats.maxDrawMs = Math.max(perfStats.maxDrawMs, ms); // PERF-TEMP
    }
  }

  /** Tells the worker every camera that moved since it was last told. */
  private report(): void {
    reportCameras(this.surfaces.values(), this.post);
  }

  private drawFrame(): void {
    this.report();
    this.drain();
    if (this.uploads.pending) {
      this.requestDraw();
    }
    const gl = this.gl;
    if (gl === null) {
      return;
    }
    const dpr = window.devicePixelRatio || 1;
    const width = Math.round(this.canvas.clientWidth * dpr);
    const height = Math.round(this.canvas.clientHeight * dpr);
    if (this.glCanvas.width !== width || this.glCanvas.height !== height) {
      this.glCanvas.width = width;
      this.glCanvas.height = height;
    }
    const programs = (this.program ??= makePrograms(gl));
    gl.viewport(0, 0, width, height);
    gl.disable(gl.SCISSOR_TEST);
    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT);
    gl.enable(gl.SCISSOR_TEST);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    gl.bindVertexArray(programs.quad);
    for (const surface of this.surfaces.values()) {
      const box = surface.box;
      if (box === null) {
        continue;
      }
      const left = Math.round(box.x * dpr);
      const top = Math.round(box.y * dpr);
      const right = Math.round((box.x + box.width) * dpr);
      const bottom = Math.round((box.y + box.height) * dpr);
      gl.scissor(left, height - bottom, right - left, bottom - top);
      const background = box.background === null ? null : parseColor(box.background);
      if (background !== null) {
        gl.clearColor(
          background[0] * background[3],
          background[1] * background[3],
          background[2] * background[3],
          background[3]
        );
        gl.clear(gl.COLOR_BUFFER_BIT);
      }
      const camera = surface.camera;
      const dots = surface.options.dots;
      if (dots !== null) {
        let step = dots.spacing * camera.scale;
        while (step < dots.minGap) {
          step *= 2;
        }
        while (step > dots.maxGap) {
          step /= 2;
        }
        const color = parseColor(dots.color);
        if (color !== null) {
          gl.useProgram(programs.dots.program);
          gl.uniform2f(programs.dots.view, width, height);
          gl.uniform4f(programs.dots.rect, box.x * dpr, box.y * dpr, box.width * dpr, box.height * dpr);
          gl.uniform3f(programs.dots.grid, (box.x + camera.x) * dpr, (box.y + camera.y) * dpr, step * dpr);
          gl.uniform1f(programs.dots.size, dots.size * dpr);
          gl.uniform4f(programs.dots.color, color[0] * color[3], color[1] * color[3], color[2] * color[3], color[3]);
          gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
        }
      }
      gl.useProgram(programs.layers.program);
      gl.uniform2f(programs.layers.view, width, height);
      gl.uniform3f(programs.layers.camera, (box.x + camera.x) * dpr, (box.y + camera.y) * dpr, camera.scale * dpr);
      gl.uniform1f(programs.layers.straight, programs.straight ? 1 : 0);
      const minX = -camera.x / camera.scale;
      const minY = -camera.y / camera.scale;
      const maxX = minX + box.width / camera.scale;
      const maxY = minY + box.height / camera.scale;
      const shows = (layer: HostLayer, tier: number): boolean =>
        layer.tier === tier &&
        layer.surface === surface.id &&
        !layer.hidden &&
        layer.placed &&
        layer.texture !== null &&
        layer.x <= maxX &&
        layer.y <= maxY &&
        layer.x + layer.width >= minX &&
        layer.y + layer.height >= minY;
      const drawTier = (tier: number): void => {
        for (const layer of this.layers.values()) {
          if (shows(layer, tier)) {
            gl.bindTexture(gl.TEXTURE_2D, layer.texture);
            gl.uniform4f(programs.layers.rect, layer.x, layer.y, layer.width, layer.height);
            gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
          }
        }
      };
      // The floor where no tile shows, under all: a layer is never a hole, and the floor's copy of a kept
      // subtree it drew directly is far coarser. Then the frames, then what the content paints besides them
      // (names, outlines) over them, then what follows the pointer over all.
      if ([...this.layers.values()].some(layer => shows(layer, FLOOR))) {
        // The tiles' squares, whole, into the stencil alone: a tile clear in a place still covers the floor
        // there, which is older and coarser than it.
        gl.enable(gl.STENCIL_TEST);
        gl.clearStencil(0);
        gl.clear(gl.STENCIL_BUFFER_BIT);
        gl.colorMask(false, false, false, false);
        gl.stencilFunc(gl.ALWAYS, 1, 0xff);
        gl.stencilOp(gl.KEEP, gl.KEEP, gl.REPLACE);
        drawTier(TILE);
        gl.colorMask(true, true, true, true);
        gl.stencilFunc(gl.EQUAL, 0, 0xff);
        gl.stencilOp(gl.KEEP, gl.KEEP, gl.KEEP);
        drawTier(FLOOR);
        gl.disable(gl.STENCIL_TEST);
      }
      drawTier(LAYER);
      drawTier(TILE);
      drawTier(LIVE);
    }
    gl.disable(gl.SCISSOR_TEST);
  }
}

interface HostSurface extends ReportedSurface {
  box: SurfaceBoxUpdate | null;
  options: SurfaceOptions;
}

interface HostLayer {
  readonly surface: string;
  x: number;
  y: number;
  width: number;
  height: number;
  hidden: boolean;
  placed: boolean;
  texture: WebGLTexture | null;
  /**
   * Drawn in this order: a tile of the content's floor where no tile
   * shows, a layer, a tile of the content besides its layers, a tile of
   * its live subtrees.
   */
  readonly tier: Tier;
  /** New pixels coming in bands, and the place they take, shown once the last band is in. */
  pending: { texture: WebGLTexture; place: { x: number; y: number; width: number; height: number } | null } | null;
}

interface GestureLike extends Event {
  readonly clientX: number;
  readonly clientY: number;
  readonly scale: number;
}

interface Programs {
  readonly quad: WebGLVertexArrayObject | null;
  readonly layers: {
    readonly program: WebGLProgram;
    readonly view: WebGLUniformLocation | null;
    readonly camera: WebGLUniformLocation | null;
    readonly rect: WebGLUniformLocation | null;
    readonly straight: WebGLUniformLocation | null;
  };
  /** Whether a bitmap's pixels reach a texture unpremultiplied here; see `uploadsStraightAlpha`. */
  readonly straight: boolean;
  readonly dots: {
    readonly program: WebGLProgram;
    readonly view: WebGLUniformLocation | null;
    readonly rect: WebGLUniformLocation | null;
    readonly grid: WebGLUniformLocation | null;
    readonly size: WebGLUniformLocation | null;
    readonly color: WebGLUniformLocation | null;
  };
}

/** How far a ctrl-wheel pixel zooms, in natural-log units: a pinch arrives as deltas of 100·ln(scale). */
const WHEEL_ZOOM_RATE = 0.01;
/** The most one wheel event zooms, a √2 step, so a mouse wheel's notch is not a lurch. */
const WHEEL_ZOOM_STEP = Math.LN2 / 2;
// PERF-TEMP: read by the Mockz bench hook.
const perfStats = {
  uploads: 0,
  uploadMs: 0,
  drawMs: 0,
  draws: 0,
  maxDrawMs: 0,
  maxUploadMs: 0,
  maxUploadPixels: 0,
  uploadPixels: 0,
  mipMs: 0,
  applies: [] as number[],
  settles: [] as number[]
};
/** PERF-TEMP: when updates arrived and when the queue they joined was drawn out. */
function perfMark(times: number[]): void {
  times.push(performance.now());
  if (times.length > 4000) {
    times.splice(0, 2000);
  }
}
(globalThis as unknown as { __surfaceStats: typeof perfStats }).__surfaceStats = perfStats;

/** Milliseconds of texture uploads a frame takes on, past the first. */
const UPLOAD_BUDGET_MS = 3;

/** The order layers are drawn in; see `HostLayer.tier`. */
const FLOOR = 0;
const LAYER = 1;
const TILE = 2;
const LIVE = 3;
type Tier = typeof LAYER | typeof FLOOR | typeof TILE | typeof LIVE;

const LAYER_VERTEX = `#version 300 es
in vec2 corner;
uniform vec2 view;
uniform vec3 camera;
uniform vec4 rect;
out vec2 uv;
void main() {
  uv = corner;
  vec2 device = (rect.xy + corner * rect.zw) * camera.z + camera.xy;
  gl_Position = vec4(device / view * vec2(2.0, -2.0) + vec2(-1.0, 1.0), 0.0, 1.0);
}`;

const LAYER_FRAGMENT = `#version 300 es
precision mediump float;
in vec2 uv;
uniform sampler2D pixels;
uniform float straight;
out vec4 color;
void main() {
  color = texture(pixels, uv);
  color.rgb *= mix(1.0, color.a, straight);
}`;

const DOTS_VERTEX = `#version 300 es
in vec2 corner;
uniform vec2 view;
uniform vec4 rect;
out vec2 device;
void main() {
  device = rect.xy + corner * rect.zw;
  gl_Position = vec4(device / view * vec2(2.0, -2.0) + vec2(-1.0, 1.0), 0.0, 1.0);
}`;

const DOTS_FRAGMENT = `#version 300 es
precision highp float;
in vec2 device;
uniform vec3 grid;
uniform float size;
uniform vec4 color;
out vec4 result;
void main() {
  vec2 cell = mod(device - grid.xy + 0.5 * grid.z, grid.z) - 0.5 * grid.z;
  vec2 cover = clamp(0.5 * size + 0.5 - abs(cell), 0.0, 1.0);
  result = color * cover.x * cover.y;
}`;

function makePrograms(gl: WebGL2RenderingContext): Programs {
  const compile = (type: number, source: string): WebGLShader => {
    const shader = gl.createShader(type)!;
    gl.shaderSource(shader, source);
    gl.compileShader(shader);
    if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
      throw new Error(`Surface shader: ${gl.getShaderInfoLog(shader) ?? 'did not compile'}`);
    }
    return shader;
  };
  const link = (vertex: string, fragment: string): WebGLProgram => {
    const program = gl.createProgram();
    gl.attachShader(program, compile(gl.VERTEX_SHADER, vertex));
    gl.attachShader(program, compile(gl.FRAGMENT_SHADER, fragment));
    gl.bindAttribLocation(program, 0, 'corner');
    gl.linkProgram(program);
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
      throw new Error(`Surface program: ${gl.getProgramInfoLog(program) ?? 'did not link'}`);
    }
    return program;
  };
  const quad = gl.createVertexArray();
  gl.bindVertexArray(quad);
  const buffer = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([0, 0, 1, 0, 0, 1, 1, 1]), gl.STATIC_DRAW);
  gl.enableVertexAttribArray(0);
  gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
  const layers = link(LAYER_VERTEX, LAYER_FRAGMENT);
  const dots = link(DOTS_VERTEX, DOTS_FRAGMENT);
  return {
    quad,
    layers: {
      program: layers,
      view: gl.getUniformLocation(layers, 'view'),
      camera: gl.getUniformLocation(layers, 'camera'),
      rect: gl.getUniformLocation(layers, 'rect'),
      straight: gl.getUniformLocation(layers, 'straight')
    },
    straight: uploadsStraightAlpha(gl),
    dots: {
      program: dots,
      view: gl.getUniformLocation(dots, 'view'),
      rect: gl.getUniformLocation(dots, 'rect'),
      grid: gl.getUniformLocation(dots, 'grid'),
      size: gl.getUniformLocation(dots, 'size'),
      color: gl.getUniformLocation(dots, 'color')
    }
  };
}

const colors = new Map<string, [number, number, number, number] | null>();

/** A CSS colour as straight RGBA from 0 to 1, read once through a 2D canvas. */
function parseColor(css: string): [number, number, number, number] | null {
  let color = colors.get(css);
  if (color === undefined) {
    const context = document.createElement('canvas').getContext('2d', { willReadFrequently: true });
    color = null;
    if (context !== null) {
      context.canvas.width = 1;
      context.canvas.height = 1;
      context.fillStyle = css;
      context.fillRect(0, 0, 1, 1);
      const [r, g, b, a] = context.getImageData(0, 0, 1, 1).data;
      color = a === 0 ? [0, 0, 0, 0] : [r! / 255, g! / 255, b! / 255, a! / 255];
    }
    colors.set(css, color);
  }
  return color;
}

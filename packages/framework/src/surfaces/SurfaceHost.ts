import { LiftCanvas, type TileLanding } from './LiftCanvas';
import { clippedBox } from './clippedBox';
import {
  layerCanvas,
  NATIVE_FLOOR,
  NATIVE_GROUND,
  NATIVE_LAYER,
  NATIVE_LIVE,
  NATIVE_STICKY,
  NATIVE_TILE,
  NativeScroll,
  placeLayer,
  writePart,
  writePixels
} from './NativeScroll';
import { nativeScrolls } from './nativeScrolls';
import { parseColor } from './parseColor';
import {
  replayDisplayList,
  stickyShift,
  type DisplayOp,
  type SurfaceBoxUpdate,
  type SurfaceClip,
  type SurfaceStick
} from 'gesso-core/internal';

import type {
  SurfaceCameraMessage,
  SurfaceResetMessage,
  SurfacesUnavailableMessage,
  SurfaceCommand,
  SurfaceCover,
  SurfaceOptions,
  SurfaceShellUpdate
} from './SurfaceProtocol';
import { cameraMoved, pageTimers, reportCameras, type ReportedSurface } from './SurfaceCameraReports';
import { PageHover, PROVISIONAL_MS, type HoverOutline } from './PageHover';
import { PanResampler } from './PanResampler';
import { canPan, limitCamera, panOnAxis, scrollThumbs, THUMB_THICKNESS } from './SurfaceLimits';
import { StagedPixels, SurfaceUploads, type SurfaceChange } from './SurfaceUploads';
import { showsWebGlLate } from './showsWebGlLate';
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
  /**
   * Over the WebGL canvas and under the app's: each surface's display
   * list (what follows the pointer), drawn as calls under its camera on
   * every frame, so it is as sharp as the screen and moves with the
   * content without waiting on a tile.
   */
  private readonly listCanvas: HTMLCanvasElement;
  /** What is lifted off the worker's canvas while it moves, drawn over it; see \`LiftCanvas\`. */
  private readonly liftCanvas: LiftCanvas;
  private readonly lists: CanvasRenderingContext2D | null;
  /** Each surface's display list, as last sent. */
  private readonly listOps = new Map<string, readonly DisplayOp[]>();
  /** What each surface's `surfaceHoverOverlay` subtrees draw, as last sent. */
  private readonly listHoverOps = new Map<string, readonly DisplayOp[]>();
  /** Whether the list canvas holds anything a frame must clear. */
  private listsShown = false;
  /** Hover found and outlined here, on the move, ahead of the worker (see `PageHover`). */
  private readonly hover = new PageHover();
  private hoverTimer: unknown = undefined;
  private readonly surfaces = new Map<string, HostSurface>();
  /** What the overlay layers draw over the canvas, where no surface takes the wheel (see `SurfaceShellUpdate.covers`). */
  private covers: readonly SurfaceCover[] = [];
  private readonly layers = new Map<number, HostLayer>();
  /** The \`LAYER\` tier's layers in the order they are painted; null until asked again (\`layersInOrder\`). */
  private layerOrder: HostLayer[] | null = null;
  /** The lifts' landing pictures shown among their surfaces' tiles, by lift; see \`LiftCanvas.landings\`. */
  private readonly landingLayers = new Map<string, { bitmap: ImageBitmap; layer: HostLayer }>();
  /** What the worker sent that is not applied yet: a layer's change, or the id of one to drop. */
  private readonly uploads = new SurfaceUploads();
  /** The tiles' pixels up in textures nothing shows yet (\`stage\`): lost with the context, as the layers' are. */
  private readonly staged = new Set<StagedPixels>();
  /** What a staged part is read from into its layer's texture (\`copyPart\`); made with the first. */
  private partSource: WebGLFramebuffer | null = null;
  private program: Programs | null = null;
  private frame = 0;
  /** Whether the frame asked for has something new to draw, rather than only pushing out the last (`pushOut`). */
  private changed = false;
  private readonly late = showsWebGlLate();
  /** Pictures of the worker's frames waiting for the draw that shows their changes (\`present\`), oldest first. */
  private readonly pictures: (() => void)[] = [];
  /** The last frame's update said the worker has more tiles to send (\`SurfaceShellUpdate.tilesComing\`). */
  private tilesComing = false;
  /** The lifts the frame \`apply\` took lets go of, let go of when its picture shows (\`present\`). */
  private readonly liftsLanding: string[] = [];
  /** When the oldest of \`pictures\` began to wait. */
  private picturesSince = 0;
  /** Whether what \`pictures\` waits on opened a surface: they wait until its changes are all up. */
  private opening = false;
  private lastDown: { x: number; y: number } | null = null;
  /**
   * Whether the press of `lastDown` is still held. The worker's `drag`
   * comes back after the press, and late when the worker is busy: a tap
   * (a trackpad's tap to click) is often up before it, and a drag begun
   * then would pan on every move with nothing held.
   */
  private pressed = false;
  private dragging: { surface: HostSurface; x: number; y: number } | null = null;
  private pinch: { surface: HostSurface; scale: number } | null = null;
  private readonly detach: () => void;
  /** Whether the browser scrolls the surfaces it can here; see `NativeScroll`. */
  private readonly native = nativeScrolls();
  /** Holds the scroll boxes, between the WebGL canvas and the lists; made with the first. */
  private nativeHost: HTMLElement | null = null;
  /** Where the pointer last was, in client pixels: a scroll box comes under it, or a cover over that, with no move. */
  private pointerAt: { x: number; y: number } | null = null;
  /** Hears the canvas made draggable (`attachDragOut`) or given another cursor. */
  private canvasWatch: MutationObserver | null = null;
  /** Moves handed on to the canvas from a scroll box, heard already as what they are a copy of. */
  private forwarding = false;
  /**
   * Whether what the WebGL canvas shows changed since it was last drawn. A
   * scroll box of the browser's scrolls with nothing to draw there, a
   * board under it staying as it was, and WebKit has the page wait on the
   * GPU for every frame that does draw.
   */
  private glStale = true;
  /** While a picture is taken (`capture`): every surface is drawn on the WebGL canvas, which is read. */
  private capturing = false;

  constructor(
    host: HTMLElement,
    private readonly canvas: HTMLCanvasElement,
    private readonly post: (message: SurfaceCameraMessage | SurfaceResetMessage | SurfacesUnavailableMessage) => void
  ) {
    this.glCanvas = document.createElement('canvas');
    this.glCanvas.style.cssText = 'position:absolute;left:0;top:0;width:100%;height:100%;pointer-events:none;z-index:0';
    this.glCanvas.setAttribute('aria-hidden', 'true');
    if (getComputedStyle(host).position === 'static') {
      host.style.position = 'relative';
    }
    canvas.style.position = 'relative';
    canvas.style.zIndex = '1';
    // After the app's canvas, not before it: z-index stacks them, and the
    // app's canvas stays the host's first, the one that takes focus. Code
    // that finds it as the first canvas in the host (an embed's `focus`,
    // a test that focuses the app) found this one, which takes none.
    host.insertBefore(this.glCanvas, canvas.nextSibling);
    this.listCanvas = document.createElement('canvas');
    this.listCanvas.style.cssText = this.glCanvas.style.cssText;
    this.listCanvas.setAttribute('aria-hidden', 'true');
    host.insertBefore(this.listCanvas, this.glCanvas.nextSibling);
    this.lists = this.listCanvas.getContext('2d');
    this.liftCanvas = new LiftCanvas(host, canvas, {
      view: id => {
        const surface = this.surfaces.get(id);
        return surface?.box == null ? undefined : { box: surface.box, ...surface.camera };
      },
      settling: () => this.uploads.pending,
      requestDraw: () => this.requestDraw()
    });
    this.gl = this.glCanvas.getContext('webgl2', {
      alpha: true,
      antialias: false,
      premultipliedAlpha: true,
      // Marks where tiles show, so a surface's floor fills only what they leave.
      stencil: true
    });
    if (this.gl === null) {
      // Nothing here can draw a surface's layers: the worker draws them on its canvas instead
      // (\`SurfacesUnavailableMessage\`). Its frames until then leave a hole the page's background shows through.
      this.post({ type: 'surfacesUnavailable' });
    }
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
      this.pressed = true;
      // A press stops a pan or a zoom still coming in (see `PanResampler`): it lands where it was going.
      for (const surface of this.surfaces.values()) {
        this.flushPan(surface);
        this.flushZoom(surface);
      }
      // Before the press reaches the worker, on the same channel: it is hit against the camera shown, not the last one reported.
      this.report();
    };
    const onMove = (event: PointerEvent): void => {
      // A scroll box's copy for the canvas, of a move heard here already.
      if (this.native && !event.isTrusted && this.forwarding) {
        return;
      }
      this.pointerAt = { x: event.clientX, y: event.clientY };
      this.aim();
      this.onDragMove(event);
      this.onHoverMove(event);
    };
    const onUp = (event: PointerEvent): void => {
      this.pressed = false;
      this.dragging = null;
      this.pointerAt = { x: event.clientX, y: event.clientY };
      this.aim();
    };
    // Files dragged in from another program are the canvas's to take, and send no move.
    const onDragEnter = (): void => {
      this.pointerAt = null;
      this.aim();
    };
    if (this.native) {
      window.addEventListener('dragenter', onDragEnter, { capture: true });
      this.canvasWatch = new MutationObserver(() => this.aim());
      this.canvasWatch.observe(canvas, { attributes: true, attributeFilter: ['draggable', 'style'] });
    }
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
      this.canvasWatch?.disconnect();
      window.removeEventListener('dragenter', onDragEnter, { capture: true });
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

  /**
   * Takes what the worker sent with a frame, drawn on the next animation
   * frame; whether it opened a surface, a box this did not show (see
   * \`present\`). \`pictured\` when the frame's picture follows (\`present\`):
   * the lifts it lets go of are let go of with it.
   */
  apply(update: SurfaceShellUpdate, pictured = false): boolean {
    let opened = false;
    this.tilesComing = update.tilesComing === true;
    if (update.covers !== undefined) {
      this.covers = update.covers;
    }
    for (const id of update.gone ?? []) {
      this.leave(id);
    }
    if (update.hidden !== undefined) {
      opened ||= this.hide(new Set(update.hidden));
    }
    if (update.order !== undefined) {
      this.order = update.order;
      this.ordered = null;
    }
    // With no WebGL2 nothing here can show a surface, and the worker, told so (\`SurfacesUnavailableMessage\`), draws
    // them itself: a box kept from what it sent before it heard would take the wheel from the list it now scrolls.
    for (const box of this.gl === null ? [] : update.surfaces) {
      const surface = this.surfaceFor(box.id);
      const opens = surface.box === null;
      opened ||= opens;
      surface.box = box;
      if (opens) {
        this.openNative(surface);
      }
      // A box made smaller (a window made shorter) can leave a bounded content's end inside it.
      this.relimit(surface);
    }
    // A few uploads a frame, tiles first (see `SurfaceUploads`): what a layer showed stays until what replaces it is up.
    for (const change of update.layers) {
      this.uploads.change(change);
    }
    for (const id of update.drops) {
      this.uploads.drop(id);
    }
    // Not queued: a list is a short message, and drawing it costs no upload.
    const listed = new Set<string>();
    for (const list of update.lists ?? []) {
      listed.add(list.surface);
      setOrDelete(this.listOps, list.surface, list.ops);
      setOrDelete(this.listHoverOps, list.surface, list.hoverOps ?? []);
    }
    this.hover.apply(update.hovers ?? []);
    this.hover.ack(update.inputSeq, listed, this.drawsHover);
    if (pictured && update.liftsGone !== undefined) {
      this.liftsLanding.push(...update.liftsGone);
      this.liftCanvas.apply(update.lifts, undefined, update.liftOrder);
    } else {
      this.liftCanvas.apply(update.lifts, update.liftsGone, update.liftOrder);
    }
    this.uploads.endUpdate();
    this.requestDraw(
      update.surfaces.length > 0 ||
        update.gone !== undefined ||
        update.hidden !== undefined ||
        update.order !== undefined ||
        update.lifts !== undefined ||
        update.liftsGone !== undefined
    );
    this.aim();
    return opened;
  }

  /**
   * Shows the picture of the worker's frame whose changes \`apply\` took:
   * at once, as they draw on the next refresh too, but after a frame whose
   * changes opened a surface (\`opened\`) only from the draw that has that
   * surface's changes up, and every later one behind it, in order. The
   * worker leaves the box of a surface clear on its own picture from the
   * frame it opens it, and the tiles that fill it in go up on this
   * thread's animation frame: shown before them, the picture showed the
   * page under the box, as Play's stage when a step came back to a screen
   * the page scrolls. At most \`PICTURE_HOLD_MS\`; at once on a hidden
   * page, which has no animation frames, and with no WebGL to draw them.
   */
  present(picture: () => void, opened: boolean): void {
    // The lifts its frame let go of, which its picture draws: let go of as it shows, in the same task, so the two
    // change on the same refresh. Let go of first, the tray Play slides in was drawn nowhere for a refresh or two,
    // while its picture waited for the tiles of the scroll view it opened.
    const landing = this.liftsLanding.splice(0);
    const show =
      landing.length === 0
        ? picture
        : (): void => {
            picture();
            this.liftCanvas.letGo(landing);
          };
    if (!opened && this.pictures.length === 0) {
      show();
      return;
    }
    const gl = this.gl;
    if (document.visibilityState === 'hidden' || gl === null || gl.isContextLost()) {
      this.showPictures(true);
      show();
      return;
    }
    if (this.pictures.length === 0) {
      this.picturesSince = performance.now();
    }
    this.pictures.push(show);
    this.opening ||= opened;
    this.requestDraw();
  }

  /**
   * Shows the pictures waiting (\`present\`), after a draw: once the surface
   * they opened has nothing left to upload, and the worker has no more
   * tiles to send for it (\`tilesComing\`), or they have waited
   * \`PICTURE_HOLD_MS\`, or at once (\`now\`). In the same task as the draw,
   * so both are on the next refresh. Shown before the tiles that come
   * later, the surface filled in by steps; and the lifts their frames let
   * go of with them, which drew it whole, went with the first.
   */
  private showPictures(now = false): void {
    if (this.pictures.length === 0) {
      return;
    }
    const waiting = this.uploads.pending || this.tilesComing;
    if (!now && this.opening && waiting && performance.now() - this.picturesSince < PICTURE_HOLD_MS) {
      if (!this.uploads.pending) {
        // Nothing to upload asks for a frame: one to look again, by the hold's end at the latest.
        this.requestDraw();
      }
      return;
    }
    this.opening = false;
    for (const show of this.pictures.splice(0)) {
      show();
    }
  }

  /** A pointer move went to the worker, numbered `seq`: the worker reports drawing after it. */
  moveSent(seq: number): void {
    this.hover.moveSent(seq);
  }

  private readonly drawsHover = (surface: string): boolean => this.listHoverOps.has(surface);

  /** Applies what the worker sent until this frame has spent its upload budget (see `SurfaceUploads`). */
  private drain(): void {
    this.uploads.drain(
      next => (typeof next === 'number' ? this.drop(next) : this.change(next)),
      UPLOAD_BUDGET_MS,
      undefined,
      change => this.stage(change)
    );
  }

  /**
   * Puts a tile's pixels up in a texture of their own, ahead of the frame
   * that shows them (see \`SurfaceUploads\`): null where they go up with
   * that frame, as a layer's in a scroll box of the browser's do, which
   * keeps them in a canvas.
   */
  private stage(change: SurfaceChange): StagedPixels | null {
    const gl = this.gl;
    const bitmap = change.bitmap;
    if (gl === null || gl.isContextLost() || bitmap === undefined || change.band !== undefined) {
      return null;
    }
    const layer = this.layers.get(change.id);
    if (layer === undefined ? this.surfaces.get(change.surface)?.native != null : layer.element !== null) {
      return null;
    }
    const texture = gl.createTexture();
    if (texture === null) {
      return null;
    }
    gl.bindTexture(gl.TEXTURE_2D, texture);
    sampleOwnPixels(gl);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, bitmap);
    const staged = new StagedPixels(bitmap, texture, this.unstage);
    this.staged.add(staged);
    return staged;
  }

  /** Lets go of staged pixels' texture, where a layer has not taken it. */
  private readonly unstage = (staged: StagedPixels): void => {
    if (staged.texture !== null) {
      this.gl?.deleteTexture(staged.texture);
      staged.texture = null;
    }
    this.staged.delete(staged);
  };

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
        opacity: 1,
        cut: null,
        clip: null,
        order: 0,
        texture: null,
        textureWidth: 0,
        textureHeight: 0,
        mipmapped: false,
        element: null,
        around: null,
        ground: null,
        empty: false,
        placed: false,
        tier: change.live === true ? LIVE : change.floor === true ? FLOOR : change.overlay === true ? TILE : LAYER,
        stick: null,
        pending: null
      };
      this.layers.set(change.id, layer);
      this.layerOrder = null;
      const native = this.surfaces.get(change.surface)?.native ?? null;
      if (native !== null) {
        layer.element = layerCanvas();
        native.content.appendChild(layer.element);
        if (layer.tier === LAYER && !native.layered) {
          native.layered = true;
          this.placeAll(change.surface);
        }
      }
    }
    this.glStale ||= this.surfaces.get(layer.surface)?.scrolls !== true;
    this.place(layer, change);
    this.placeNative(layer);
  }

  /** What a change says of a layer, in what this keeps of it. */
  private place(layer: HostLayer, change: SurfaceShellUpdate['layers'][number]): void {
    if (change.opacity !== undefined) {
      layer.opacity = change.opacity;
    }
    if (change.clip !== undefined) {
      layer.clip = change.clip;
    }
    if (change.stick !== undefined && (layer.tier === LAYER || layer.tier === STICKY)) {
      layer.stick = change.stick;
      layer.tier = change.stick === null ? LAYER : STICKY;
      this.layerOrder = null;
    }
    if (change.order !== undefined && change.order !== layer.order) {
      layer.order = change.order;
      this.layerOrder = null;
    }
    if (change.band !== undefined) {
      this.band(layer, change);
      return;
    }
    if (layer.pending !== null && change.region === undefined) {
      // Whole pixels, or none, replace a picture still coming in bands.
      this.dropPending(layer);
    }
    if (change.hidden === true) {
      layer.hidden = true;
    } else if (change.x !== undefined) {
      layer.x = change.x;
      layer.y = change.y!;
      layer.width = change.width!;
      layer.height = change.height!;
      layer.cut = change.cut ?? null;
      layer.hidden = false;
      layer.placed = true;
    }
    if (change.empty === true) {
      // Painted clear: no pixels to hold, but its square is drawn (see \`SurfaceLayerUpdate.empty\`).
      if (layer.texture !== null) {
        this.gl?.deleteTexture(layer.texture);
      }
      layer.texture = null;
      layer.textureWidth = 0;
      layer.textureHeight = 0;
      layer.mipmapped = false;
      layer.empty = true;
      if (layer.element !== null) {
        layer.element.width = 1;
        layer.element.height = 1;
      }
    }
    if (change.bitmap !== undefined) {
      if (change.region === undefined) {
        layer.empty = false;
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
      this.dropPending(layer);
      let texture: WebGLTexture | null = null;
      let element: HTMLCanvasElement | null = null;
      if (layer.element === null) {
        texture = gl.createTexture();
        gl.bindTexture(gl.TEXTURE_2D, texture);
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, band.width, band.height, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
        sampleOwnPixels(gl);
      } else {
        element = layerCanvas();
        element.width = band.width;
        element.height = band.height;
      }
      layer.pending = {
        texture,
        element,
        width: band.width,
        height: band.height,
        place:
          change.x === undefined
            ? null
            : { x: change.x, y: change.y!, width: change.width!, height: change.height!, cut: change.cut ?? null }
      };
    }
    const pending = layer.pending;
    if (pending === null) {
      // Its first band went to a texture since lost or replaced.
      bitmap.close();
      return;
    }
    if (pending.element === null) {
      gl.bindTexture(gl.TEXTURE_2D, pending.texture);
      gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
      gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, band.y, gl.RGBA, gl.UNSIGNED_BYTE, bitmap);
    } else {
      writePart(pending.element, bitmap, 0, band.y);
    }
    bitmap.close();
    if (band.last) {
      if (layer.texture !== null) {
        gl.deleteTexture(layer.texture);
      }
      layer.texture = pending.texture;
      layer.textureWidth = pending.width;
      layer.textureHeight = pending.height;
      if (pending.element !== null) {
        layer.element!.replaceWith(pending.element);
        layer.element = pending.element;
      }
      layer.mipmapped = false;
      layer.pending = null;
      if (pending.place !== null) {
        Object.assign(layer, pending.place);
        layer.hidden = false;
        layer.placed = true;
      }
    }
  }

  /** What lived in the lost context: the programs and every layer's texture. */
  private forgetTextures(): void {
    this.program = null;
    this.partSource = null;
    for (const staged of this.staged) {
      staged.texture = null;
    }
    for (const layer of this.layers.values()) {
      layer.texture = null;
      layer.mipmapped = false;
      if (layer.element === null) {
        layer.textureWidth = 0;
        layer.textureHeight = 0;
        layer.pending = null;
      }
    }
  }

  /** Lets go of pixels coming in bands, which something newer replaces. */
  private dropPending(layer: HostLayer): void {
    if (layer.pending?.texture != null) {
      this.gl?.deleteTexture(layer.pending.texture);
    }
    layer.pending = null;
  }

  private drop(id: number): void {
    const layer = this.layers.get(id);
    if (layer?.texture != null) {
      this.gl?.deleteTexture(layer.texture);
    }
    if (layer !== undefined) {
      this.glStale ||= this.surfaces.get(layer.surface)?.scrolls !== true;
      this.dropPending(layer);
      (layer.around ?? layer.element)?.remove();
      layer.ground?.remove();
    }
    this.layers.delete(id);
    this.layerOrder = null;
  }

  command(command: SurfaceCommand): void {
    const surface = this.surfaceFor(command.id);
    if (command.kind === 'configure') {
      surface.options = command;
      this.relimit(surface);
      this.requestDraw();
    } else if (command.kind === 'set') {
      surface.pan.reset();
      surface.zoom.reset();
      surface.camera = limitCamera(command.camera, surface.box, surface.options);
      surface.seq = command.seq;
      this.moved(surface);
    } else if (command.kind === 'drag' && this.lastDown !== null && this.pressed) {
      this.dragging = { surface, x: this.lastDown.x, y: this.lastDown.y };
    }
  }

  /**
   * What this host draws under the app's canvas in a region of it, in
   * logical pixels, at `scale`, for an agent's picture of the window
   * (`ui_screenshot`): the worker reads back only its own canvas, and a
   * board's frames are here. Everything the worker sent is applied first,
   * whatever the upload budget, and a frame is drawn now and read in the
   * same task, before the WebGL buffer is given to the compositor.
   *
   * Null when no surface is shown; a note when one is and its layer
   * cannot be drawn: a browser with no WebGL (headless Chromium with no
   * GPU and no SwiftShader) drew every board blank, and the picture said
   * nothing of it.
   */
  async capture(
    area: { x: number; y: number; width: number; height: number },
    scale: number
  ): Promise<{ bitmap: ImageBitmap | null; note?: string }> {
    const shown = [...this.surfaces.values()].some(surface => surface.box !== null);
    if (!shown || area.width <= 0 || area.height <= 0) {
      return { bitmap: null };
    }
    this.uploads.drain(
      next => (typeof next === 'number' ? this.drop(next) : this.change(next)),
      Number.POSITIVE_INFINITY
    );
    if (this.frame !== 0) {
      cancelAnimationFrame(this.frame);
      this.frame = 0;
    }
    this.changed = false;
    this.capturing = this.native;
    this.draw();
    this.pushOut();
    const gl = this.gl;
    const glDrawn = gl !== null && !gl.isContextLost();
    const dpr = window.devicePixelRatio || 1;
    const sx = Math.round(area.x * dpr);
    const sy = Math.round(area.y * dpr);
    const sw = Math.max(1, Math.round(area.width * dpr));
    const sh = Math.max(1, Math.round(area.height * dpr));
    // Both read in this task: the WebGL buffer is cleared once the frame is composited.
    const sources = [glDrawn ? this.glCanvas : null, this.listsShown ? this.listCanvas : null].filter(
      (canvas): canvas is HTMLCanvasElement => canvas !== null && canvas.width > 0 && canvas.height > 0
    );
    const reading = sources.map(canvas => createImageBitmap(canvas, sx, sy, sw, sh));
    if (this.capturing) {
      this.capturing = false;
      this.requestDraw();
    }
    const bitmaps = await Promise.all(reading);
    const out = new OffscreenCanvas(
      Math.max(1, Math.round(area.width * scale)),
      Math.max(1, Math.round(area.height * scale))
    );
    const context = out.getContext('2d');
    for (const bitmap of bitmaps) {
      context?.drawImage(bitmap, 0, 0, out.width, out.height);
      bitmap.close();
    }
    const note = glDrawn
      ? undefined
      : 'This browser gives the page no WebGL, so what a board shows (its frames) is missing from the picture and from the window.';
    return note === undefined ? { bitmap: out.transferToImageBitmap() } : { bitmap: out.transferToImageBitmap(), note };
  }

  dispose(): void {
    this.detach();
    cancelAnimationFrame(this.frame);
    // Each closes its picture, the app being gone, and answers the worker.
    this.showPictures(true);
    pageTimers.clear(this.hoverTimer);
    for (const surface of this.surfaces.values()) {
      pageTimers.clear(surface.stillTimer);
    }
    for (const surface of this.surfaces.values()) {
      surface.native?.dispose();
    }
    this.nativeHost?.remove();
    this.glCanvas.remove();
    this.listCanvas.remove();
    this.liftCanvas.dispose();
  }

  // -------------------------------------------------------------------------
  // The browser's scroll boxes
  // -------------------------------------------------------------------------

  /**
   * Gives a surface that opens a scroll box of the browser's
   * (`NativeScroll`), where the browser moves one better than this does
   * and the surface is a scroll box to begin with. Its layers' pixels are
   * then kept in the box, whether or not it is shown there
   * (`scrollsNatively`), so it can go between the two as it stands.
   */
  private openNative(surface: HostSurface): void {
    if (
      !this.native ||
      surface.options.bounds == null ||
      [...this.layers.values()].some(l => l.surface === surface.id)
    ) {
      return;
    }
    if (this.nativeHost === null) {
      this.nativeHost = document.createElement('div');
      this.nativeHost.style.cssText = this.glCanvas.style.cssText;
      this.listCanvas.parentNode!.insertBefore(this.nativeHost, this.listCanvas);
    }
    const forward = (hand: () => void): void => {
      this.forwarding = true;
      hand();
      this.forwarding = false;
    };
    surface.native = new NativeScroll(this.nativeHost, this.canvas, forward, () => this.onNativeScroll(surface));
  }

  /** Lets go of a surface's scroll box; what the worker has not dropped of its layers yet goes with it. */
  private closeNative(surface: HostSurface): void {
    if (surface.native === null) {
      return;
    }
    surface.native.dispose();
    surface.native = null;
    surface.scrolls = false;
    for (const [id, layer] of this.layers) {
      if (layer.surface === surface.id) {
        this.drop(id);
      }
    }
  }

  private onNativeScroll(surface: HostSurface): void {
    if (surface.native === null || surface.box === null || !surface.scrolls) {
      return;
    }
    const camera = surface.native.read(surface.camera, surface.box, surface.options);
    if (camera !== surface.camera) {
      // The browser's scroll is the newer: what is left of one this was moving would fight it.
      surface.pan.reset();
      surface.camera = camera;
      this.moved(surface);
    }
  }

  /** Whether this draws a surface on the WebGL canvas, now. */
  private draws(surface: HostSurface): boolean {
    return !surface.scrolls || this.capturing;
  }

  /**
   * Whether a surface with a scroll box is shown in it: not one the wheel
   * goes on from at its end (`SurfaceOptions.chains`), which a box of the
   * browser's cannot hand on; nor one with something it cannot show as this
   * does (a ground that shows what is under it, clips put askew, lists of
   * its own, a sticky layer cut by a box in the content); nor one
   * under a surface this draws, whose canvas is under every scroll box.
   */
  private scrollsNatively(surface: HostSurface, drawnOver: readonly HostSurface[]): boolean {
    const { box, options, id } = surface;
    if (
      surface.native === null ||
      box === null ||
      options.bounds == null ||
      options.gestures !== 'camera' ||
      options.chains === true ||
      options.dots !== null ||
      zooms(options) ||
      box.background === null ||
      (parseColor(box.background)?.[3] ?? 0) < 1 ||
      (box.clips ?? []).some(clip => clip.map !== undefined) ||
      this.listOps.has(id) ||
      this.listHoverOps.has(id)
    ) {
      return false;
    }
    for (const layer of this.layers.values()) {
      if (layer.surface === id && layer.tier === STICKY && cutsSticky(layer)) {
        return false;
      }
    }
    const shown = clippedBox(box, box.clips);
    return (
      shown === null ||
      !drawnOver.some(other => {
        const over = clippedBox(other.box!, other.box!.clips);
        return (
          over !== null &&
          over.x < shown.x + shown.width &&
          shown.x < over.x + over.width &&
          over.y < shown.y + shown.height &&
          shown.y < over.y + over.height
        );
      })
    );
  }

  /** Brings the scroll boxes up to date with their surfaces: which are shown, where, and scrolled to where. */
  private showNative(dpr: number, wall: number): void {
    if (this.nativeHost === null) {
      return;
    }
    for (const id of this.hidden) {
      this.surfaces.get(id)?.native?.show(false);
    }
    const order = this.surfacesInOrder();
    const drawnOver: HostSurface[] = [];
    let turned = false;
    for (let rank = order.length - 1; rank >= 0; rank--) {
      const surface = order[rank]!;
      const scrolls = this.scrollsNatively(surface, drawnOver);
      if (scrolls !== surface.scrolls) {
        turned = true;
        this.glStale = true;
      }
      const entered = scrolls && !surface.scrolls;
      surface.scrolls = scrolls;
      if (!scrolls) {
        surface.native?.show(false);
        if (surface.box !== null) {
          drawnOver.push(surface);
        }
        continue;
      }
      const native = surface.native!;
      const { scale } = surface.camera;
      native.place(surface.box!, surface.options, scale, dpr, rank);
      native.follow(surface.camera);
      const placedAt = `${scale}|${dpr}`;
      if (entered || placedAt !== surface.placedAt) {
        surface.placedAt = placedAt;
        this.placeAll(surface.id);
      }
      native.land(this.liftCanvas.landings(surface.id, wall), scale, dpr);
    }
    if (turned) {
      this.aim();
    }
  }

  /** Puts every layer's canvas of a surface in its place again. */
  private placeAll(surface: string): void {
    for (const layer of this.layers.values()) {
      if (layer.surface === surface) {
        this.placeNative(layer);
      }
    }
  }

  /** Puts a layer's canvas where the layer is in its surface's scroll box. */
  private placeNative(layer: HostLayer): void {
    const surface = this.surfaces.get(layer.surface);
    if (layer.element === null || surface === undefined || surface.native === null) {
      return;
    }
    if (layer.tier === STICKY && layer.around === null) {
      const held = document.createElement('div');
      layer.around = document.createElement('div');
      layer.around.appendChild(held);
      layer.element.replaceWith(layer.around);
      held.appendChild(layer.element);
    } else if (layer.tier !== STICKY && layer.around !== null) {
      layer.around.replaceWith(layer.element);
      layer.around = null;
    }
    const rank =
      layer.tier === FLOOR
        ? NATIVE_FLOOR
        : layer.tier === STICKY
          ? NATIVE_STICKY + layer.order
          : layer.tier === LIVE
            ? NATIVE_LIVE
            : layer.tier === LAYER
              ? NATIVE_LAYER + layer.order
              : NATIVE_TILE;
    const hidden = layer.hidden || !layer.placed || (layer.textureWidth === 0 && !layer.empty);
    const dpr = window.devicePixelRatio || 1;
    const { scale } = surface.camera;
    const { layered, content } = surface.native;
    const grounded = layer.tier === FLOOR || (layer.tier === TILE && !layered);
    placeLayer(layer.element, { ...layer, hidden }, rank, scale, dpr, layer.around, grounded);
    if (layer.tier === TILE && layered) {
      if (layer.ground === null) {
        layer.ground = document.createElement('div');
        content.appendChild(layer.ground);
      }
      placeLayer(layer.ground, { ...layer, hidden }, NATIVE_GROUND, scale, dpr, null, true);
    }
  }

  /**
   * Has the app's canvas let the pointer through where the top thing under
   * it is a scroll box, so the browser gives that the wheel; and take it
   * everywhere else, under a press, and while something is to be dragged
   * out of it. Before the wheel, not on it: which box a wheel moves is
   * settled without asking the page.
   */
  private aim(): void {
    if (this.nativeHost === null) {
      return;
    }
    const at =
      this.pointerAt === null || this.pressed || this.canvas.draggable
        ? null
        : this.surfaceAt(this.pointerAt.x, this.pointerAt.y);
    const through = at?.surface.scrolls === true ? 'none' : '';
    if (this.canvas.style.pointerEvents !== through) {
      this.canvas.style.pointerEvents = through;
    }
    if (at?.surface.scrolls === true) {
      at.surface.native!.pointAs(this.canvas.style.cursor);
    }
  }

  // -------------------------------------------------------------------------
  // Input
  // -------------------------------------------------------------------------

  /**
   * The camera surface under a point in client pixels, and the point in
   * its box; none where an overlay (a dialog, a popover, a menu) is drawn
   * over it, which is the worker's to answer, as what is under the pointer.
   */
  private surfaceAt(clientX: number, clientY: number): { surface: HostSurface; x: number; y: number } | null {
    const origin = this.canvas.getBoundingClientRect();
    const x = clientX - origin.left;
    const y = clientY - origin.top;
    // The top one under the point, inside its clips, that no cover is over: one drawn in an overlay is above its board.
    let found: { surface: HostSurface; x: number; y: number } | null = null;
    for (const surface of this.surfacesInOrder()) {
      const box = surface.box;
      const shown = box === null ? null : clippedBox(box, box.clips);
      if (
        box !== null &&
        shown !== null &&
        surface.options.gestures === 'camera' &&
        x >= shown.x &&
        y >= shown.y &&
        x < shown.x + shown.width &&
        y < shown.y + shown.height &&
        !this.covers.some(
          cover =>
            x >= cover.x &&
            y >= cover.y &&
            x < cover.x + cover.width &&
            y < cover.y + cover.height &&
            !(cover.spares?.includes(surface.id) ?? false)
        )
      ) {
        found = { surface, x: x - box.x, y: y - box.y };
      }
    }
    return found;
  }

  private onWheel(event: WheelEvent): void {
    const at = this.surfaceAt(event.clientX, event.clientY);
    if (at === null) {
      return;
    }
    const surface = at.surface;
    const unit = event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? surface.box!.height : 1;
    const zooming = event.ctrlKey || event.metaKey;
    if (!this.takesWheel(surface, event.timeStamp, zooming, -event.deltaX * unit, -event.deltaY * unit)) {
      return;
    }
    event.preventDefault();
    event.stopImmediatePropagation();
    if (zooming) {
      const step = Math.min(WHEEL_ZOOM_STEP, Math.max(-WHEEL_ZOOM_STEP, -event.deltaY * unit * WHEEL_ZOOM_RATE));
      this.pushZoom(surface, event.timeStamp, at.x, at.y, step);
    } else {
      // Moved on the frames, at the input's speed: applied as it comes, a frame moves by none, one or two events.
      surface.pan.push(event.timeStamp, -event.deltaX * unit, -event.deltaY * unit);
      this.requestDraw();
    }
  }

  private onGesture(event: GestureLike, phase: 'start' | 'change' | 'end'): void {
    if (phase === 'start') {
      const at = this.surfaceAt(event.clientX, event.clientY);
      // A surface that does not zoom (a scroll box) leaves the pinch to the worker.
      this.pinch = at === null || !zooms(at.surface.options) ? null : { surface: at.surface, scale: 1 };
    }
    if (this.pinch === null) {
      return;
    }
    event.preventDefault();
    event.stopImmediatePropagation();
    if (phase === 'change' && event.scale > 0) {
      const origin = this.canvas.getBoundingClientRect();
      const box = this.pinch.surface.box!;
      this.pushZoom(
        this.pinch.surface,
        event.timeStamp,
        event.clientX - origin.left - box.x,
        event.clientY - origin.top - box.y,
        Math.log(event.scale / this.pinch.scale)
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
    // Nothing held: the release went somewhere the page did not hear (out of the window, a menu over it).
    if (event.buttons === 0) {
      this.dragging = null;
      return;
    }
    // Moved on the frames at the pointer's speed, as a wheel pan is: a mouse's moves come at its own rate, not
    // the display's. Each sample the engine merged into this move counts, at its own time.
    const samples = event.getCoalescedEvents?.() ?? [];
    for (const sample of samples.length > 0 ? samples : [event]) {
      const time = Number.isFinite(sample.timeStamp) ? sample.timeStamp : performance.now();
      drag.surface.pan.push(time, sample.clientX - drag.x, sample.clientY - drag.y);
      drag.x = sample.clientX;
      drag.y = sample.clientY;
    }
    this.requestDraw();
  }

  /** Finds what a hover move is over and outlines it on this frame (see `PageHover`). */
  private onHoverMove(event: PointerEvent): void {
    if (event.buttons !== 0 || event.pointerType === 'touch' || this.dragging !== null || this.pinch !== null) {
      return;
    }
    const at = this.surfaceAt(event.clientX, event.clientY);
    const camera = at?.surface.camera;
    const changed =
      at === null || camera === undefined
        ? this.hover.move(null, 0, 0, performance.now())
        : this.hover.move(
            at.surface.id,
            (at.x - camera.x) / camera.scale,
            (at.y - camera.y) / camera.scale,
            performance.now()
          );
    if (!changed) {
      return;
    }
    this.requestDraw();
    if (this.hover.waiting) {
      pageTimers.clear(this.hoverTimer);
      this.hoverTimer = pageTimers.set(() => {
        this.hoverTimer = undefined;
        if (this.hover.expire(performance.now())) {
          this.requestDraw();
        }
      }, PROVISIONAL_MS);
    }
  }

  private panBy(surface: HostSurface, dx: number, dy: number): void {
    const camera = surface.camera;
    const pan = panOnAxis(surface.options, dx, dy);
    const next = limitCamera({ ...camera, x: camera.x + pan.dx, y: camera.y + pan.dy }, surface.box, surface.options);
    // What the axis and bounds held: a prediction run past them is not eased back off the edge.
    surface.pan.held(dx - (next.x - camera.x), dy - (next.y - camera.y));
    if (next.x === camera.x && next.y === camera.y) {
      return;
    }
    surface.camera = next;
    this.moved(surface);
  }

  /**
   * Whether the page pans or zooms a surface on a wheel over it, or leaves
   * it to the worker: not a zoom of a surface that does not zoom, nor a pan
   * its axis and bounds leave nothing of, so a scroll box at its end hands
   * the wheel to what holds it. A gesture this took goes on being taken to
   * its end, its momentum included, though it reaches an edge: a scroll that
   * hits the end of a list does not go on to scroll the page under it.
   */
  private takesWheel(surface: HostSurface, time: number, zooming: boolean, dx: number, dy: number): boolean {
    const now = Number.isFinite(time) ? time : performance.now();
    const latched = now - surface.wheelAt < WHEEL_LATCH_MS;
    const takes = zooming
      ? zooms(surface.options)
      : latched || canPan(surface.camera, surface.box, surface.options, dx, dy);
    surface.wheelAt = takes ? now : -Infinity;
    return takes;
  }

  /**
   * A surface whose box left the worker's layout: not drawn, and no wheel
   * or pinch over where it was is its. Its options stay, for a box of the
   * same id that comes back; its tiles go with the update's drops.
   */
  private leave(id: string): void {
    const surface = this.surfaces.get(id);
    if (surface === undefined) {
      return;
    }
    surface.box = null;
    this.closeNative(surface);
    surface.pan.reset();
    surface.zoom.reset();
    surface.scrollbarsUntil = 0;
    surface.wheelAt = -Infinity;
    if (this.dragging?.surface === surface) {
      this.dragging = null;
    }
    if (this.pinch?.surface === surface) {
      this.pinch = null;
    }
    this.listOps.delete(id);
    this.listHoverOps.delete(id);
    this.requestDraw();
  }

  /**
   * The surfaces the worker hides (\`SurfaceFrameUpdate.hidden\`): not drawn,
   * and no wheel, pinch or hover over where they are is theirs. Their box,
   * camera and tiles stay, for when they show again. Whether one shown
   * again has a box: its picture then waits for its tiles, as an opened
   * one's does, which the worker paints whole on showing it.
   */
  private hide(hidden: ReadonlySet<string>): boolean {
    let shown = false;
    for (const id of this.hidden) {
      shown ||= !hidden.has(id) && this.surfaces.get(id)?.box != null;
    }
    this.hidden = hidden;
    this.ordered = null;
    if (this.dragging !== null && hidden.has(this.dragging.surface.id)) {
      this.dragging = null;
    }
    if (this.pinch !== null && hidden.has(this.pinch.surface.id)) {
      this.pinch = null;
    }
    this.requestDraw();
    return shown;
  }

  /** The surfaces the worker hides, as it last sent them. */
  private hidden: ReadonlySet<string> = new Set();
  /** The order the worker paints the surfaces in, bottom first (\`SurfaceFrameUpdate.order\`). */
  private order: readonly string[] = [];
  /** The shown surfaces in that order, those it does not name last as they came; null until asked again. */
  private ordered: HostSurface[] | null = null;

  /** The shown surfaces bottom first, as they are drawn and as a wheel finds the top one. */
  private surfacesInOrder(): HostSurface[] {
    if (this.ordered === null) {
      const at = new Map(this.order.map((id, index) => [id, index]));
      // Sorted stably: those it does not name keep the order they came in, over the named ones.
      this.ordered = [...this.surfaces.values()]
        .filter(surface => !this.hidden.has(surface.id))
        .sort((a, b) => (at.get(a.id) ?? Number.MAX_SAFE_INTEGER) - (at.get(b.id) ?? Number.MAX_SAFE_INTEGER));
    }
    return this.ordered;
  }

  /** The camera put back inside what the surface's options allow, when its box or options changed. */
  private relimit(surface: HostSurface): void {
    const limited = limitCamera(surface.camera, surface.box, surface.options);
    if (limited !== surface.camera) {
      surface.camera = limited;
      this.moved(surface);
    }
  }

  /** What a pan has not shown yet, now: on a press. */
  private flushPan(surface: HostSurface): void {
    const { dx, dy } = surface.pan.flush();
    if (dx !== 0 || dy !== 0) {
      this.panBy(surface, dx, dy);
    }
  }

  /**
   * A zoom by \`step\` (natural-log units) about a point in the surface's
   * box, from an input at \`time\`: moved on the frames at the input's
   * speed, as a pan is, rather than by whatever steps reached each frame.
   * A pinch's events come at the trackpad's rate, not the display's; at 120
   * Hz both, a frame zoomed by none, one or two of them, and the zoom
   * shook, though no frame was dropped.
   */
  private pushZoom(surface: HostSurface, time: number, x: number, y: number, step: number): void {
    surface.zoomAbout = { x, y };
    surface.zoom.push(Number.isFinite(time) ? time : performance.now(), step, 0);
    this.requestDraw();
  }

  /** What a zoom has not shown yet, now: on a press. */
  private flushZoom(surface: HostSurface): void {
    const { dx } = surface.zoom.flush();
    if (dx !== 0) {
      this.zoomAt(surface, surface.zoomAbout.x, surface.zoomAbout.y, Math.exp(dx));
    }
  }

  /** Each surface's pan and zoom, moved along their input's path to this frame's point (see \`PanResampler\`). */
  private stepCameras(frameTime: number): void {
    for (const surface of this.surfaces.values()) {
      const { dx, dy } = surface.pan.take(frameTime);
      if (dx !== 0 || dy !== 0) {
        this.panBy(surface, dx, dy);
      }
      const zoom = surface.zoom.take(frameTime).dx;
      if (zoom !== 0) {
        this.zoomAt(surface, surface.zoomAbout.x, surface.zoomAbout.y, Math.exp(zoom));
      }
      if (surface.pan.pending || surface.zoom.pending) {
        this.requestDraw();
      }
    }
  }

  private zoomAt(surface: HostSurface, x: number, y: number, factor: number): void {
    const camera = surface.camera;
    const scale = Math.min(surface.options.maxScale, Math.max(surface.options.minScale, camera.scale * factor));
    const ratio = scale / camera.scale;
    surface.camera = limitCamera(
      { x: x - (x - camera.x) * ratio, y: y - (y - camera.y) * ratio, scale },
      surface.box,
      surface.options
    );
    this.moved(surface);
  }

  /**
   * The camera moved here: drawn on the next frame, and the worker told
   * then. Where it stops, its corner is put on a whole device pixel: the
   * worker paints the tiles a pixel to a pixel there, and a tile placed
   * between pixels is resampled, which blurs small text.
   */
  private moved(surface: HostSurface): void {
    if (surface.options.scrollbars === true) {
      surface.scrollbarsUntil = performance.now() + SCROLLBARS_LINGER_MS;
    }
    cameraMoved(surface, this.post, pageTimers, camera => {
      const box = surface.box;
      const dpr = window.devicePixelRatio || 1;
      // The browser scrolls by whole pixels of its own.
      if (box === null || surface.scrolls) {
        return camera;
      }
      this.requestDraw();
      // Kept inside the bounds after: a bounded content's end put on a whole pixel could land past it.
      return limitCamera(
        {
          ...camera,
          x: Math.round((box.x + camera.x) * dpr) / dpr - box.x,
          y: Math.round((box.y + camera.y) * dpr) / dpr - box.y
        },
        box,
        surface.options
      );
    });
    this.requestDraw(!surface.scrolls);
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
        stillTimer: undefined,
        seq: 0,
        pan: new PanResampler(),
        zoom: new PanResampler(),
        zoomAbout: { x: 0, y: 0 },
        wheelAt: -Infinity,
        scrollbarsUntil: 0,
        native: null,
        scrolls: false
      };
      this.surfaces.set(id, surface);
      this.ordered = null;
    }
    return surface;
  }

  /** Asks for a frame; `stale` false where all that changed is in the browser's scroll boxes or on the lists. */
  private requestDraw(stale = true): void {
    this.changed = true;
    this.glStale ||= stale;
    this.requestFrame();
  }

  private requestFrame(): void {
    if (this.frame === 0) {
      this.frame = requestAnimationFrame(time => {
        this.frame = 0;
        const changed = this.changed;
        this.changed = false;
        this.stepCameras(time);
        this.draw(performance.timeOrigin + time);
        if (changed) {
          this.pushOut();
        }
      });
    }
  }

  /**
   * Draws the same once more on the next frame, where the browser shows a
   * WebGL canvas one draw late (`showsWebGlLate`): the last draw before a
   * rest is not on screen until another follows it. While draws keep
   * coming each pushes out the one before, so this adds one draw at the
   * end of them, not one to each.
   */
  private pushOut(): void {
    if (this.late) {
      this.requestFrame();
    }
  }

  /**
   * A layer's pixels, whole: written into the texture it has when they are
   * its size, so the storage is kept, else into new storage. Its mipmaps
   * are made when it is drawn shrunk (\`mipmapFor\`), not here: a
   * character typed into a frame made them for the whole frame again, on
   * every key, though the frame showed at about its own size.
   *
   * The bitmap's alpha is premultiplied already, and so is what is asked
   * for (\`UNPACK_PREMULTIPLY_ALPHA_WEBGL\`): no engine converts it. Measured
   * on 1280×800 from a worker, WebKitGTK 2.54 took 3.5 ms with it or
   * without; Chromium took 0.05 ms with it and 0.16 to 0.34 without.
   */
  private upload(layer: HostLayer, bitmap: ImageBitmap): void {
    const gl = this.gl;
    if (bitmap instanceof StagedPixels) {
      const texture = bitmap.texture;
      if (gl === null || texture === null || layer.element !== null) {
        // Its texture went with a lost context, or the layer's pixels are a canvas's: the pixels as they came.
        this.unstage(bitmap);
        this.upload(layer, bitmap.bitmap);
        return;
      }
      // The layer takes the texture: nothing is written on this frame.
      if (layer.texture !== null) {
        gl.deleteTexture(layer.texture);
      }
      layer.texture = texture;
      layer.textureWidth = bitmap.width;
      layer.textureHeight = bitmap.height;
      layer.mipmapped = false;
      // Closed last: its pixels have no size once they are.
      bitmap.texture = null;
      bitmap.close();
      return;
    }
    if (layer.element !== null) {
      writePixels(layer.element, bitmap);
      this.repaint(layer);
      layer.textureWidth = bitmap.width;
      layer.textureHeight = bitmap.height;
      bitmap.close();
      return;
    }
    if (gl === null) {
      bitmap.close();
      return;
    }
    const kept = layer.texture !== null && layer.textureWidth === bitmap.width && layer.textureHeight === bitmap.height;
    if (layer.texture === null) {
      layer.texture = gl.createTexture();
      gl.bindTexture(gl.TEXTURE_2D, layer.texture);
      sampleOwnPixels(gl);
    } else {
      gl.bindTexture(gl.TEXTURE_2D, layer.texture);
    }
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
    if (kept) {
      gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, gl.RGBA, gl.UNSIGNED_BYTE, bitmap);
    } else {
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, bitmap);
      layer.textureWidth = bitmap.width;
      layer.textureHeight = bitmap.height;
    }
    this.unmipmap(gl, layer);
    bitmap.close();
  }

  /**
   * A lift's landing picture as a layer of its surface, its pixels written
   * into a texture of its own when they are new. The picture is the
   * lift's (\`LiftCanvas\`), and is not closed here.
   */
  private landingLayer(gl: WebGL2RenderingContext, surface: string, landing: TileLanding): HostLayer | null {
    let held = this.landingLayers.get(landing.id);
    if (held === undefined) {
      const texture = gl.createTexture();
      if (texture === null) {
        return null;
      }
      gl.bindTexture(gl.TEXTURE_2D, texture);
      sampleOwnPixels(gl);
      held = { bitmap: landing.bitmap, layer: landingHostLayer(surface, texture) };
      this.landingLayers.set(landing.id, held);
      this.writeLanding(gl, held.layer, landing.bitmap);
    } else if (held.bitmap !== landing.bitmap) {
      held.bitmap = landing.bitmap;
      this.writeLanding(gl, held.layer, landing.bitmap);
    }
    const layer = held.layer;
    layer.x = landing.rect.x;
    layer.y = landing.rect.y;
    layer.width = landing.rect.width;
    layer.height = landing.rect.height;
    layer.opacity = landing.opacity;
    return layer;
  }

  private writeLanding(gl: WebGL2RenderingContext, layer: HostLayer, bitmap: ImageBitmap): void {
    gl.bindTexture(gl.TEXTURE_2D, layer.texture);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, bitmap);
    layer.textureWidth = bitmap.width;
    layer.textureHeight = bitmap.height;
    this.unmipmap(gl, layer);
  }

  /** Lets go of the textures of landings whose lifts are gone or hold another picture. */
  private dropLandings(gl: WebGL2RenderingContext): void {
    if (this.landingLayers.size === 0) {
      return;
    }
    const held = this.liftCanvas.landingPictures();
    for (const [id, landing] of this.landingLayers) {
      if (held.get(id) !== landing.bitmap) {
        gl.deleteTexture(landing.layer.texture);
        this.landingLayers.delete(id);
      }
    }
  }

  /**
   * Writes a part of a layer's pixels into the texture it has: a tile's
   * strip, or a frame's parts drawn again (\`RasterCache.repair\` in
   * gesso-core), into the picture still coming in bands when there is one.
   * With no texture (none yet, or the context was lost) there is nothing to
   * write into, and the worker sends the whole layer again when it needs to.
   */
  private uploadPart(layer: HostLayer, bitmap: ImageBitmap, x: number, y: number): void {
    const gl = this.gl;
    const element = layer.pending?.element ?? layer.element;
    if (bitmap instanceof StagedPixels) {
      const from = bitmap.texture;
      const to = layer.pending?.texture ?? layer.texture;
      if (gl === null || from === null || element !== null) {
        this.unstage(bitmap);
        this.uploadPart(layer, bitmap.bitmap, x, y);
        return;
      }
      if (to !== null) {
        this.copyPart(gl, from, to, x, y, bitmap.width, bitmap.height);
        if (to === layer.texture) {
          this.unmipmap(gl, layer);
        }
      }
      bitmap.close();
      return;
    }
    if (element !== null) {
      writePart(element, bitmap, x, y);
      this.repaint(layer);
      bitmap.close();
      return;
    }
    const texture = layer.pending?.texture ?? layer.texture;
    if (gl === null || texture === null) {
      bitmap.close();
      return;
    }
    gl.bindTexture(gl.TEXTURE_2D, texture);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
    gl.texSubImage2D(gl.TEXTURE_2D, 0, x, y, gl.RGBA, gl.UNSIGNED_BYTE, bitmap);
    if (texture === layer.texture) {
      this.unmipmap(gl, layer);
    }
    bitmap.close();
  }

  /**
   * Writes a staged part into a layer's texture from the texture that
   * holds it, on the GPU: nothing crosses from the page on this frame.
   */
  private copyPart(
    gl: WebGL2RenderingContext,
    from: WebGLTexture,
    to: WebGLTexture,
    x: number,
    y: number,
    width: number,
    height: number
  ): void {
    this.partSource ??= gl.createFramebuffer();
    gl.bindFramebuffer(gl.READ_FRAMEBUFFER, this.partSource);
    gl.framebufferTexture2D(gl.READ_FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, from, 0);
    gl.bindTexture(gl.TEXTURE_2D, to);
    gl.copyTexSubImage2D(gl.TEXTURE_2D, 0, x, y, 0, 0, width, height);
    gl.framebufferTexture2D(gl.READ_FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, null, 0);
    gl.bindFramebuffer(gl.READ_FRAMEBUFFER, null);
  }

  /** A layer's texture is out of date with the pixels its canvas holds: made again when it is next drawn with WebGL. */
  private repaint(layer: HostLayer): void {
    if (layer.texture !== null) {
      this.gl?.deleteTexture(layer.texture);
      layer.texture = null;
      layer.mipmapped = false;
    }
  }

  /** Its mipmaps are out of date: until they are made again it is sampled from its own pixels, the texture bound. */
  private unmipmap(gl: WebGL2RenderingContext, layer: HostLayer): void {
    if (layer.mipmapped) {
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
      layer.mipmapped = false;
    }
  }

  /**
   * Makes a layer's mipmaps when it is drawn shrunk past \`MIPMAP_FROM\`
   * (\`scale\` is device pixels to its surface's unit), the first time it
   * is after its pixels changed. Nearer its own size it is sampled from
   * its own pixels alone, which is sharper, and costs no mipmaps at all.
   */
  private mipmapFor(gl: WebGL2RenderingContext, layer: HostLayer, scale: number): void {
    if (layer.mipmapped || !(layer.width > 0) || layer.textureWidth <= MIPMAP_FROM * layer.width * scale) {
      return;
    }
    gl.generateMipmap(gl.TEXTURE_2D);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    layer.mipmapped = true;
  }

  /** Tells the worker every camera that moved since it was last told. */
  private report(): void {
    reportCameras(this.surfaces.values(), this.post);
  }

  /** Draws the surfaces as they stand at \`wall\` (the wall clock), the lifts in them where their motion has them then. */
  /** Draws the surfaces, then shows the worker's pictures that waited for them (\`present\`). */
  private draw(wall: number = performance.timeOrigin + performance.now()): void {
    this.drawSurfaces(wall);
    this.showPictures();
  }

  private drawSurfaces(wall: number): void {
    this.report();
    this.drain();
    const dpr = window.devicePixelRatio || 1;
    this.showNative(dpr, wall);
    this.liftCanvas.surfacesMoved(wall);
    if (this.uploads.pending) {
      this.requestDraw(false);
    }
    const width = Math.round(this.canvas.clientWidth * dpr);
    const height = Math.round(this.canvas.clientHeight * dpr);
    this.drawLists(dpr, width, height);
    const gl = this.gl;
    // Lost, the context compiles nothing: building the programs on it threw on every frame until it came back.
    if (gl === null || gl.isContextLost()) {
      return;
    }
    if (
      this.native &&
      !this.glStale &&
      !this.capturing &&
      this.glCanvas.width === width &&
      this.glCanvas.height === height
    ) {
      return;
    }
    this.glStale = this.capturing;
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
    // In the order they are painted, inside what clips them, as the canvas draws them.
    for (const surface of this.surfacesInOrder()) {
      const box = surface.box;
      const shown = box === null ? null : clippedBox(box, box.clips);
      if (box === null || shown === null || !this.draws(surface)) {
        continue;
      }
      // Every pixel a clip leaves any of, whole (\`CLIP_GLSL\`): the worker cleared the box through its clips smoothed,
      // so a pixel on a clip's edge is cleared only in part, and what it left of it lies over the surface drawn here.
      const left = Math.floor(shown.x * dpr + EDGE_EPSILON);
      const top = Math.floor(shown.y * dpr + EDGE_EPSILON);
      const right = Math.ceil((shown.x + shown.width) * dpr - EDGE_EPSILON);
      const bottom = Math.ceil((shown.y + shown.height) * dpr - EDGE_EPSILON);
      gl.scissor(left, height - bottom, right - left, bottom - top);
      const round = roundClips(box.clips, dpr);
      const background = box.background === null ? null : parseColor(box.background);
      if (background !== null && round.count === 0) {
        gl.clearColor(
          background[0] * background[3],
          background[1] * background[3],
          background[2] * background[3],
          background[3]
        );
        gl.clear(gl.COLOR_BUFFER_BIT);
      } else if (background !== null) {
        gl.useProgram(programs.fill.program);
        gl.uniform2f(programs.fill.view, width, height);
        gl.uniform4f(programs.fill.rect, box.x * dpr, box.y * dpr, box.width * dpr, box.height * dpr);
        gl.uniform4f(
          programs.fill.fill,
          background[0] * background[3],
          background[1] * background[3],
          background[2] * background[3],
          background[3]
        );
        setClips(gl, programs.fill.clips, round);
        gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
      }
      const camera = surface.camera;
      const origin = drawnOrigin(box, camera, dpr);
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
          gl.uniform3f(programs.dots.grid, origin.x, origin.y, step * dpr);
          gl.uniform1f(programs.dots.size, dots.size * dpr);
          gl.uniform1f(programs.dots.lines, dots.pattern === 'lines' ? 1 : 0);
          gl.uniform4f(programs.dots.color, color[0] * color[3], color[1] * color[3], color[2] * color[3], color[3]);
          setClips(gl, programs.dots.clips, round);
          gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
        }
      }
      gl.useProgram(programs.layers.program);
      gl.uniform2f(programs.layers.view, width, height);
      gl.uniform3f(programs.layers.camera, origin.x, origin.y, camera.scale * dpr);
      gl.uniform1f(programs.layers.straight, programs.straight ? 1 : 0);
      setClips(gl, programs.layers.clips, round);
      const minX = -camera.x / camera.scale;
      const minY = -camera.y / camera.scale;
      const maxX = minX + box.width / camera.scale;
      const maxY = minY + box.height / camera.scale;
      // Where the camera has scrolled to, in the content's units: what a sticky layer's shift follows.
      const offsetX = -camera.x / camera.scale;
      const offsetY = -camera.y / camera.scale;
      const shiftX = (layer: HostLayer): number => (layer.stick?.x == null ? 0 : stickyShift(layer.stick.x, offsetX));
      const shiftY = (layer: HostLayer): number => (layer.stick?.y == null ? 0 : stickyShift(layer.stick.y, offsetY));
      const shows = (layer: HostLayer, tier: number): boolean =>
        layer.tier === tier &&
        layer.surface === surface.id &&
        !layer.hidden &&
        layer.opacity > 0 &&
        layer.placed &&
        (layer.texture !== null || layer.empty || (layer.element !== null && layer.textureWidth > 0)) &&
        layer.x + shiftX(layer) <= maxX &&
        layer.y + shiftY(layer) <= maxY &&
        layer.x + shiftX(layer) + layer.width >= minX &&
        layer.y + shiftY(layer) + layer.height >= minY;
      const scale = camera.scale * dpr;
      const drawTier = (tier: number): void => {
        for (const layer of tier === LAYER || tier === STICKY ? this.layersInOrder() : this.layers.values()) {
          if (shows(layer, tier) && this.placeQuad(gl, programs, layer, shiftX(layer), shiftY(layer))) {
            this.drawLayer(gl, programs, layer, scale);
          }
        }
      };
      // The floor where no tile shows, under all: a layer is never a hole, and the floor's copy of a kept
      // subtree it drew directly is far coarser. Then the frames, then what the content paints besides them
      // (names, outlines) over them, then what follows the pointer over all.
      if ([...this.layers.values()].some(layer => shows(layer, FLOOR))) {
        // The tiles' squares, whole, into the stencil alone: a tile clear in a place, or painted clear
        // (\`empty\`), still covers the floor there, which is older and coarser than it.
        gl.enable(gl.STENCIL_TEST);
        gl.clearStencil(0);
        gl.clear(gl.STENCIL_BUFFER_BIT);
        gl.colorMask(false, false, false, false);
        gl.stencilFunc(gl.ALWAYS, 1, 0xff);
        gl.stencilOp(gl.KEEP, gl.KEEP, gl.REPLACE);
        drawTier(TILE);
        gl.colorMask(true, true, true, true);
        // Where no tile is, the newest floor level: the one before stays under it while it comes in.
        gl.stencilFunc(gl.EQUAL, 0, 0xff);
        gl.stencilOp(gl.KEEP, gl.KEEP, gl.INCR);
        this.drawNewestFirst(gl, programs, layer => shows(layer, FLOOR), scale);
        gl.disable(gl.STENCIL_TEST);
      }
      drawTier(LAYER);
      this.drawTilesNewestFirst(gl, programs, shows, scale);
      drawTier(STICKY);
      drawTier(LIVE);
      // Its lifts landed: their pictures over the tiles that leave them out, sampled as those are.
      for (const landing of this.liftCanvas.landings(surface.id, wall)) {
        const layer = this.landingLayer(gl, surface.id, landing);
        if (layer !== null && this.placeQuad(gl, programs, layer)) {
          this.drawLayer(gl, programs, layer, scale);
        }
      }
    }
    this.dropLandings(gl);
    gl.disable(gl.SCISSOR_TEST);
  }

  /**
   * The content's tiles, each pixel from one tile only: the newest drawn
   * first, and an older one only where no newer one is. While a zoom's new
   * level comes in, the old level's tiles stay on the page under it (see
   * `Canvas2DRenderer.relevel`), and drawn one over the other the
   * half-transparent fills on both (a folder's tint, a band) showed twice
   * as dark, and the old level's names showed through the new one's clear
   * parts, for the frames until the old tiles went: a flash at the end of
   * every zoom. A tile's ids are handed out in order, so the newest level's
   * tiles have the highest.
   */
  private drawTilesNewestFirst(
    gl: WebGL2RenderingContext,
    programs: Programs,
    shows: (layer: HostLayer, tier: number) => boolean,
    scale: number
  ): void {
    if (![...this.layers.values()].some(layer => shows(layer, TILE))) {
      return;
    }
    gl.enable(gl.STENCIL_TEST);
    gl.clearStencil(0);
    gl.clear(gl.STENCIL_BUFFER_BIT);
    // Passes where nothing is drawn yet (1 > 0), and marks it drawn.
    gl.stencilFunc(gl.GREATER, 1, 0xff);
    gl.stencilOp(gl.KEEP, gl.KEEP, gl.REPLACE);
    this.drawNewestFirst(gl, programs, layer => shows(layer, TILE), scale);
    gl.disable(gl.STENCIL_TEST);
  }

  /**
   * The layers \`which\` picks, the newest first, under the stencil test the
   * caller set: tiles' ids are handed out in order, so a newer level's
   * tiles have the higher ids.
   */
  private drawNewestFirst(
    gl: WebGL2RenderingContext,
    programs: Programs,
    which: (layer: HostLayer) => boolean,
    scale: number
  ): void {
    const tiles: [number, HostLayer][] = [];
    for (const [id, layer] of this.layers) {
      if (which(layer)) {
        tiles.push([id, layer]);
      }
    }
    tiles.sort((a, b) => b[0] - a[0]);
    for (const [, layer] of tiles) {
      if (this.placeQuad(gl, programs, layer)) {
        this.drawLayer(gl, programs, layer, scale);
      }
    }
  }

  /** Draws a layer at the quad placed for it; one painted clear (\`empty\`) marks the stencil alone. */
  private drawLayer(gl: WebGL2RenderingContext, programs: Programs, layer: HostLayer, scale: number): void {
    if (layer.texture === null && layer.element !== null && !layer.empty) {
      layer.texture = gl.createTexture();
      gl.bindTexture(gl.TEXTURE_2D, layer.texture);
      sampleOwnPixels(gl);
      gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, layer.element);
    }
    if (layer.texture !== null) {
      gl.bindTexture(gl.TEXTURE_2D, layer.texture);
      this.mipmapFor(gl, layer, scale);
    } else if (programs.clear === null) {
      programs.clear = gl.createTexture();
      gl.bindTexture(gl.TEXTURE_2D, programs.clear);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array(4));
      sampleOwnPixels(gl);
    } else {
      gl.bindTexture(gl.TEXTURE_2D, programs.clear);
    }
    gl.uniform1f(programs.layers.opacity, layer.empty ? 0 : layer.opacity);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
  }

  /**
   * The layers of the \`LAYER\` and \`STICKY\` tiers in the order they
   * are painted (\`SurfaceLayerUpdate.order\`), those of a rank in the
   * order they came; kept until a layer comes, goes or is ranked again.
   */
  private layersInOrder(): readonly HostLayer[] {
    if (this.layerOrder === null) {
      const layers = [...this.layers.values()].filter(layer => layer.tier === LAYER || layer.tier === STICKY);
      // Sorted stably: the map holds them in the order they came.
      layers.sort((a, b) => a.order - b.order);
      this.layerOrder = layers;
    }
    return this.layerOrder;
  }

  /**
   * Where a layer's quad goes, and what of its texture it shows: all of
   * it, or what its cut (\`SurfaceLayerUpdate.cut\`) and its clip
   * (\`SurfaceLayerUpdate.clip\`) leave. False when they leave nothing.
   * A sticky layer is placed shifted by \`shiftX\` and \`shiftY\`; what
   * clips it, its ancestors' boxes, is not.
   */
  private placeQuad(
    gl: WebGL2RenderingContext,
    programs: Programs,
    layer: HostLayer,
    shiftX: number = 0,
    shiftY: number = 0
  ): boolean {
    const cut = layer.cut;
    const partX = cut === null || !(layer.width > 0) ? 1 : Math.min(1, Math.max(0, cut.width / layer.width));
    const partY = cut === null || !(layer.height > 0) ? 1 : Math.min(1, Math.max(0, cut.height / layer.height));
    const x = layer.x + shiftX;
    const y = layer.y + shiftY;
    let left = x;
    let top = y;
    let right = x + layer.width * partX;
    let bottom = y + layer.height * partY;
    const clip = layer.clip;
    if (clip !== null) {
      left = Math.max(left, clip.x);
      top = Math.max(top, clip.y);
      right = Math.min(right, clip.x + clip.width);
      bottom = Math.min(bottom, clip.y + clip.height);
      if (!(right > left) || !(bottom > top)) {
        return false;
      }
    }
    // The texture spans the layer's whole width and height, whatever of it shows.
    const u = layer.width > 0 ? 1 / layer.width : 0;
    const v = layer.height > 0 ? 1 / layer.height : 0;
    gl.uniform4f(programs.layers.rect, left, top, right - left, bottom - top);
    gl.uniform4f(programs.layers.part, (left - x) * u, (top - y) * v, (right - left) * u, (bottom - top) * v);
    return true;
  }

  /**
   * Draws each surface's display list over its tiles, under its camera and
   * inside its box, and under the surfaces painted after it: the lists are
   * on a canvas over the one the surfaces are drawn on, so where a later
   * surface fills its box, what the earlier lists drew there is cleared.
   * A menu's scroll box over a board was drawn on with the board's outline.
   */
  private drawLists(dpr: number, width: number, height: number): void {
    const ctx = this.lists;
    const now = performance.now();
    const thumbs = this.surfacesInOrder().filter(surface => surface.scrollbarsUntil > now);
    if (
      ctx === null ||
      (this.listOps.size === 0 && this.listHoverOps.size === 0 && thumbs.length === 0 && !this.listsShown)
    ) {
      return;
    }
    if (this.listCanvas.width !== width || this.listCanvas.height !== height) {
      this.listCanvas.width = width;
      this.listCanvas.height = height;
    } else {
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.clearRect(0, 0, width, height);
    }
    this.listsShown = false;
    const hideHover = this.hover.hidesWorkerHover();
    const listed = new Set([...this.listOps.keys(), ...this.listHoverOps.keys()]);
    for (const surface of this.surfacesInOrder()) {
      const { id, box } = surface;
      if (box === null) {
        continue;
      }
      if (this.listsShown && box.background !== null) {
        ctx.save();
        clipTo(ctx, box, dpr);
        ctx.clearRect(box.x * dpr, box.y * dpr, box.width * dpr, box.height * dpr);
        ctx.restore();
      }
      if (!listed.has(id)) {
        continue;
      }
      const ops = this.listOps.get(id) ?? [];
      const hoverOps = hideHover ? [] : (this.listHoverOps.get(id) ?? []);
      const outline = this.hover.outlineOn(id);
      const camera = surface.camera;
      const scale = camera.scale * dpr;
      ctx.save();
      clipTo(ctx, box, dpr);
      // Recorded for a device pixel ratio's scale (shadows are in device pixels); the camera zooms from it.
      const origin = drawnOrigin(box, camera, dpr);
      const base = [scale, 0, 0, scale, origin.x, origin.y] as const;
      replayDisplayList(ctx, ops, base, camera.scale);
      if (hoverOps.length > 0) {
        replayDisplayList(ctx, hoverOps, base, camera.scale);
      }
      if (outline !== null) {
        strokeOutline(ctx, outline, base, dpr);
      }
      ctx.restore();
      this.listsShown = true;
    }
    for (const surface of thumbs) {
      this.drawScrollbars(ctx, surface, now, dpr);
    }
  }

  /**
   * A surface's scrollbars, over its content, at its camera: shown while it
   * pans and \`SCROLLBARS_LINGER_MS\` after, the last \`SCROLLBARS_FADE_MS\`
   * of it fading, as the worker shows a scroll container's.
   */
  private drawScrollbars(ctx: CanvasRenderingContext2D, surface: HostSurface, now: number, dpr: number): void {
    const box = surface.box;
    if (box === null) {
      return;
    }
    const alpha = Math.min(1, (surface.scrollbarsUntil - now) / SCROLLBARS_FADE_MS) * 0.55;
    ctx.save();
    clipTo(ctx, box, dpr);
    ctx.setTransform(dpr, 0, 0, dpr, box.x * dpr, box.y * dpr);
    ctx.fillStyle = `rgba(128,128,128,${alpha.toFixed(3)})`;
    for (const thumb of scrollThumbs(surface.camera, box, surface.options)) {
      ctx.beginPath();
      ctx.roundRect(thumb.x, thumb.y, thumb.width, thumb.height, THUMB_THICKNESS / 2);
      ctx.fill();
    }
    ctx.restore();
    this.listsShown = true;
    // Drawn again on the frames it fades on, and once more to clear it.
    this.requestDraw(false);
  }
}

/**
 * Where a surface's content corner is drawn, in device pixels: on a
 * whole one, on every frame, moving or not.
 *
 * A pan's camera lies between pixels on most frames (\`PanResampler\`
 * moves it at the input's speed, and a pointer reports fractions of a
 * pixel), and a layer drawn there is resampled, which blurs its text.
 * Its stop then put the camera on a whole pixel (\`moved\`), and the
 * text came sharp again a moment after the hand let go: Kevin saw the
 * text draw one way while dragging and another after (2026-12-18). Drawn
 * here on a whole pixel, every frame shows the layers a pixel to a pixel,
 * and the stop's own snap lands where the last frame was drawn. The
 * camera itself keeps its fraction, so a slow drag still adds up.
 */
/** A landing picture's layer (\`SurfaceHost.landingLayer\`): placed by its lift, shown whole. */
function landingHostLayer(surface: string, texture: WebGLTexture): HostLayer {
  return {
    surface,
    x: 0,
    y: 0,
    width: 0,
    height: 0,
    hidden: false,
    opacity: 1,
    cut: null,
    clip: null,
    order: 0,
    placed: true,
    texture,
    textureWidth: 0,
    textureHeight: 0,
    mipmapped: false,
    element: null,
    around: null,
    ground: null,
    empty: false,
    tier: LIVE,
    stick: null,
    pending: null
  };
}

function drawnOrigin(
  box: { x: number; y: number },
  camera: { x: number; y: number },
  dpr: number
): { x: number; y: number } {
  return { x: Math.round((box.x + camera.x) * dpr), y: Math.round((box.y + camera.y) * dpr) };
}

/** Clips a 2D context, in device pixels, to a surface's box and what clips it (\`SurfaceBoxUpdate.clips\`). */
function clipTo(ctx: CanvasRenderingContext2D, box: SurfaceBoxUpdate, dpr: number): void {
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.beginPath();
  ctx.rect(box.x * dpr, box.y * dpr, box.width * dpr, box.height * dpr);
  ctx.clip();
  for (const clip of box.clips ?? []) {
    ctx.beginPath();
    ctx.roundRect(
      clip.x * dpr,
      clip.y * dpr,
      clip.width * dpr,
      clip.height * dpr,
      clip.radius.map(radius => radius * dpr)
    );
    ctx.clip();
  }
}

function setOrDelete(map: Map<string, readonly DisplayOp[]>, key: string, ops: readonly DisplayOp[]): void {
  if (ops.length === 0) {
    map.delete(key);
  } else {
    map.set(key, ops);
  }
}

/** Strokes a hover outline inside its box, its width in CSS pixels whatever the zoom. */
function strokeOutline(
  ctx: CanvasRenderingContext2D,
  outline: HoverOutline,
  base: readonly [number, number, number, number, number, number],
  dpr: number
): void {
  const line = outline.width * dpr;
  const left = base[4] + outline.x0 * base[0];
  const top = base[5] + outline.y0 * base[3];
  const right = base[4] + outline.x1 * base[0];
  const bottom = base[5] + outline.y1 * base[3];
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.strokeStyle = outline.color;
  ctx.lineWidth = line;
  ctx.strokeRect(left + line / 2, top + line / 2, Math.max(0, right - left - line), Math.max(0, bottom - top - line));
}

interface HostSurface extends ReportedSurface {
  box: SurfaceBoxUpdate | null;
  options: SurfaceOptions;
  /** Its wheel and drag pans, moved on the frames at the input's speed (see `PanResampler`). */
  readonly pan: PanResampler;
  /** The browser's scroll box it is shown in, or can be; null for one this always draws. */
  native: NativeScroll | null;
  /** Whether it is shown in `native` now (`scrollsNatively`), rather than drawn on the WebGL canvas. */
  scrolls: boolean;
  /** Its pinches and ctrl-wheels, in natural-log units of its scale, moved on the frames the same way. */
  readonly zoom: PanResampler;
  /** The point in its box the zoom is about: the newest zoom input's. */
  zoomAbout: { x: number; y: number };
  /** When it last took a wheel (see `takesWheel`); -Infinity once it left one to the worker. */
  wheelAt: number;
  /** The scale and the display's its layers were last placed at in `native`. */
  placedAt?: string;
  /** Until when its scrollbars show, on \`performance.now\`'s clock (\`SurfaceOptions.scrollbars\`). */
  scrollbarsUntil: number;
}

interface HostLayer {
  readonly surface: string;
  x: number;
  y: number;
  width: number;
  height: number;
  hidden: boolean;
  /** How opaque it is drawn, from the boxes above its node; see \`SurfaceLayerUpdate.opacity\`. */
  opacity: number;
  /** What of it shows, from its top left corner; null for all of it (\`SurfaceLayerUpdate.cut\`). */
  cut: { readonly width: number; readonly height: number } | null;
  /** The boxes above its node that clip it, in its surface's units; null for none (\`SurfaceLayerUpdate.clip\`). */
  clip: { readonly x: number; readonly y: number; readonly width: number; readonly height: number } | null;
  /** Where it is painted among its surface's layers (\`SurfaceLayerUpdate.order\`). */
  order: number;
  placed: boolean;
  texture: WebGLTexture | null;
  /** The size of \`texture\`'s storage, kept while pixels of that size come. */
  textureWidth: number;
  textureHeight: number;
  /** Whether \`texture\`'s mipmaps hold its pixels as they are; see \`mipmapFor\`. */
  mipmapped: boolean;
  /**
   * The canvas that holds its pixels in its surface's scroll box
   * (`NativeScroll`); null in a surface this draws. Its texture is then
   * made from this when it is drawn all the same, and `textureWidth` is
   * this one's.
   */
  element: HTMLCanvasElement | null;
  /** The box a sticky one is held in; see `placeLayer`. */
  around: HTMLElement | null;
  /** Of a tile over layers: what hides the floor under it, which it cannot, being over the layers too. */
  ground: HTMLElement | null;
  /** Painted clear: it has no texture, and draws only into the stencil (\`SurfaceLayerUpdate.empty\`). */
  empty: boolean;
  /**
   * Drawn in this order: a tile of the content's floor where no tile
   * shows, a layer, a tile of the content besides its layers, a sticky
   * box's layer, a tile of its live subtrees. A layer is a sticky one
   * while it has a \`stick\`.
   */
  tier: Tier;
  /** How it is shifted as the camera scrolls (\`SurfaceLayerUpdate.stick\`); null for none. */
  stick: SurfaceStick | null;
  /** New pixels coming in bands, and the place they take, shown once the last band is in. */
  pending: {
    texture: WebGLTexture | null;
    element: HTMLCanvasElement | null;
    width: number;
    height: number;
    place: {
      x: number;
      y: number;
      width: number;
      height: number;
      cut: { readonly width: number; readonly height: number } | null;
    } | null;
  } | null;
}

interface GestureLike extends Event {
  readonly clientX: number;
  readonly clientY: number;
  readonly scale: number;
}

interface Programs {
  readonly quad: WebGLVertexArrayObject | null;
  /**
   * One clear pixel, bound for a layer painted clear (\`HostLayer.empty\`),
   * made the first time one is drawn: a draw with no texture bound warns.
   */
  clear: WebGLTexture | null;
  readonly layers: {
    readonly program: WebGLProgram;
    readonly view: WebGLUniformLocation | null;
    readonly camera: WebGLUniformLocation | null;
    readonly rect: WebGLUniformLocation | null;
    /** Where in the texture the quad starts, and the share of it shown across and down: all of it but for a layer cut or clipped. */
    readonly part: WebGLUniformLocation | null;
    readonly straight: WebGLUniformLocation | null;
    readonly opacity: WebGLUniformLocation | null;
    readonly clips: ClipUniforms;
  };
  /** A surface's background, under round clips; with none, a clear of the scissor draws it. */
  readonly fill: {
    readonly program: WebGLProgram;
    readonly view: WebGLUniformLocation | null;
    readonly rect: WebGLUniformLocation | null;
    readonly fill: WebGLUniformLocation | null;
    readonly clips: ClipUniforms;
  };
  /** Whether a bitmap's pixels reach a texture unpremultiplied here; see `uploadsStraightAlpha`. */
  readonly straight: boolean;
  readonly dots: {
    readonly program: WebGLProgram;
    readonly view: WebGLUniformLocation | null;
    readonly rect: WebGLUniformLocation | null;
    readonly grid: WebGLUniformLocation | null;
    readonly size: WebGLUniformLocation | null;
    /** 1 for a grid of lines, 0 for dots. */
    readonly lines: WebGLUniformLocation | null;
    readonly color: WebGLUniformLocation | null;
    readonly clips: ClipUniforms;
  };
}

/** How far a ctrl-wheel pixel zooms, in natural-log units: a pinch arrives as deltas of 100·ln(scale). */
const WHEEL_ZOOM_RATE = 0.01;

/**
 * A wheel this soon after the last one a surface took is the same
 * gesture's (a trackpad sends one every frame or so, momentum included),
 * and goes on to it though it hit an edge.
 */
const WHEEL_LATCH_MS = 150;

/** How long a surface's scrollbars show after its camera last moved, and the last part of it they fade over. */
const SCROLLBARS_LINGER_MS = 1200;
const SCROLLBARS_FADE_MS = 350;

/** Whether a surface zooms at all: one whose scale is fixed (a scroll box) leaves pinches and ctrl-wheels to the worker. */
function zooms(options: SurfaceOptions): boolean {
  return options.minScale < options.maxScale;
}
/** The most one wheel event zooms, a √2 step, so a mouse wheel's notch is not a lurch. */
const WHEEL_ZOOM_STEP = Math.LN2 / 2;

/** Milliseconds of texture uploads a frame takes on, past the first. */
const UPLOAD_BUDGET_MS = 3;

/**
 * The longest a picture of the worker's frame waits for a surface it
 * opened to have its changes up (\`SurfaceHost.present\`): a layer that
 * comes in bands can take several frames, and the frames behind wait too.
 */
const PICTURE_HOLD_MS = 250;

/**
 * How far a layer is shrunk, its texture's pixels over the device pixels
 * it covers, before it is drawn from mipmaps: a quarter of an octave.
 * Under it, sampled from its own pixels, it is sharp and does not
 * shimmer; the worker keeps layers at a step of the zoom at most an
 * eighth of an octave larger than they show.
 */
const MIPMAP_FROM = 2 ** 0.25;

/** A new texture's sampling, the texture bound: from its own pixels until it has mipmaps, clamped at its edges. */
function sampleOwnPixels(gl: WebGL2RenderingContext): void {
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
}

/** The order layers are drawn in; see `HostLayer.tier`. */
const FLOOR = 0;
const LAYER = 1;
const TILE = 2;
const LIVE = 3;
/** A sticky box's layer, drawn over the tiles, which leave it out, and shifted as the camera scrolls (\`stick\`). */
const STICKY = 4;
type Tier = typeof LAYER | typeof FLOOR | typeof TILE | typeof LIVE | typeof STICKY;

const LAYER_VERTEX = `#version 300 es
in vec2 corner;
uniform vec2 view;
uniform vec3 camera;
uniform vec4 rect;
uniform vec4 part;
out vec2 uv;
void main() {
  uv = part.xy + corner * part.zw;
  vec2 device = (rect.xy + corner * rect.zw) * camera.z + camera.xy;
  gl_Position = vec4(device / view * vec2(2.0, -2.0) + vec2(-1.0, 1.0), 0.0, 1.0);
}`;

/**
 * What a layer's sampling is moved toward its own pixels, in octaves: the
 * worker keeps layers and tiles at steps of the zoom (\`settledStep\` in
 * gesso-core), up to an eighth of an octave larger than they show, and
 * a shrink that small sampled from its own pixels is sharp, where
 * trilinear filtering mixed in the next mipmap's, half as sharp, and
 * small text blurred. Past it, mipmaps take over as before.
 */
const LOD_BIAS = -0.125;

/** How far past a whole device pixel an edge may lie and still be on it: the rounding of the scales a box went through. */
const EDGE_EPSILON = 1e-3;

/** The most clips with round corners a surface is drawn inside (\`SurfaceBoxUpdate.clips\`): the innermost. */
const ROUND_CLIPS = 4;

/**
 * Whether the surface's round clips leave any of a pixel: 1 if so, else 0.
 * Square clips are the scissor's, which takes every pixel they leave any
 * of the same way.
 *
 * Not smoothed: the worker cleared the surface's box on its canvas through
 * the same clips, smoothed, so a pixel on a clip's edge is cleared only in
 * part, and what it left there (the clip's owner, and what is around it)
 * lies over what is drawn here. Drawn here in part as well, what was under
 * the surface showed through what neither covered: the names of the list
 * under a played frame, in a dashed line down its rounded edge
 * (2026-12-20). Drawn whole, the edge is the worker's smoothing over the
 * surface, as the canvas would draw it.
 */
const CLIP_GLSL = `
uniform highp vec2 view;
uniform highp vec4 clipRects[${ROUND_CLIPS}];
uniform highp vec4 clipRadii[${ROUND_CLIPS}];
uniform int clipCount;
float clipCover() {
  highp vec2 p = vec2(gl_FragCoord.x, view.y - gl_FragCoord.y);
  float cover = 1.0;
  for (int i = 0; i < ${ROUND_CLIPS}; i++) {
    if (i >= clipCount) {
      break;
    }
    highp vec2 half_ = clipRects[i].zw * 0.5;
    highp vec2 q = p - clipRects[i].xy - half_;
    highp vec4 r = clipRadii[i];
    highp float radius = q.x < 0.0 ? (q.y < 0.0 ? r.x : r.w) : (q.y < 0.0 ? r.y : r.z);
    highp vec2 d = abs(q) - half_ + radius;
    highp float distance = length(max(d, 0.0)) + min(max(d.x, d.y), 0.0) - radius;
    cover *= distance < 0.5 ? 1.0 : 0.0;
  }
  return cover;
}`;

const LAYER_FRAGMENT = `#version 300 es
precision mediump float;
in vec2 uv;
uniform sampler2D pixels;
uniform float straight;
uniform float opacity;
out vec4 color;
${CLIP_GLSL}
void main() {
  color = texture(pixels, uv, ${LOD_BIAS.toFixed(3)});
  color.rgb *= mix(1.0, color.a, straight);
  color *= opacity * clipCover();
}`;

/** A surface's background, where its round clips leave it. */
const FILL_FRAGMENT = `#version 300 es
precision mediump float;
uniform vec4 fill;
out vec4 result;
${CLIP_GLSL}
void main() {
  result = fill * clipCover();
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
uniform float lines;
uniform vec4 color;
out vec4 result;
${CLIP_GLSL}
void main() {
  vec2 cell = mod(device - grid.xy + 0.5 * grid.z, grid.z) - 0.5 * grid.z;
  // How much of the pixel the column and the row of the grid nearest it cover, across and down.
  vec2 cover = clamp(0.5 * size + 0.5 - abs(cell), 0.0, 1.0);
  // A dot is where both cover it. A line is where either does: the larger, so a crossing is no darker than a line.
  result = color * mix(cover.x * cover.y, max(cover.x, cover.y), lines) * clipCover();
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
  const fill = link(DOTS_VERTEX, FILL_FRAGMENT);
  const clipsOf = (program: WebGLProgram): ClipUniforms => ({
    rects: gl.getUniformLocation(program, 'clipRects'),
    radii: gl.getUniformLocation(program, 'clipRadii'),
    count: gl.getUniformLocation(program, 'clipCount')
  });
  return {
    quad,
    clear: null,
    layers: {
      program: layers,
      view: gl.getUniformLocation(layers, 'view'),
      camera: gl.getUniformLocation(layers, 'camera'),
      rect: gl.getUniformLocation(layers, 'rect'),
      part: gl.getUniformLocation(layers, 'part'),
      straight: gl.getUniformLocation(layers, 'straight'),
      opacity: gl.getUniformLocation(layers, 'opacity'),
      clips: clipsOf(layers)
    },
    fill: {
      program: fill,
      view: gl.getUniformLocation(fill, 'view'),
      rect: gl.getUniformLocation(fill, 'rect'),
      fill: gl.getUniformLocation(fill, 'fill'),
      clips: clipsOf(fill)
    },
    straight: uploadsStraightAlpha(gl),
    dots: {
      program: dots,
      view: gl.getUniformLocation(dots, 'view'),
      rect: gl.getUniformLocation(dots, 'rect'),
      grid: gl.getUniformLocation(dots, 'grid'),
      size: gl.getUniformLocation(dots, 'size'),
      lines: gl.getUniformLocation(dots, 'lines'),
      color: gl.getUniformLocation(dots, 'color'),
      clips: clipsOf(dots)
    }
  };
}

/** Where a program takes a surface's round clips (\`CLIP_GLSL\`). */
interface ClipUniforms {
  readonly rects: WebGLUniformLocation | null;
  readonly radii: WebGLUniformLocation | null;
  readonly count: WebGLUniformLocation | null;
}

/** A surface's round clips, as \`CLIP_GLSL\` takes them, in device pixels: the innermost \`ROUND_CLIPS\`. */
interface RoundClips {
  readonly count: number;
  readonly rects: Float32Array;
  readonly radii: Float32Array;
}

const NO_ROUND_CLIPS: RoundClips = {
  count: 0,
  rects: new Float32Array(4 * ROUND_CLIPS),
  radii: new Float32Array(4 * ROUND_CLIPS)
};

function roundClips(clips: readonly SurfaceClip[] | undefined, dpr: number): RoundClips {
  const round = (clips ?? []).filter(clip => clip.radius.some(radius => radius > 0)).slice(-ROUND_CLIPS);
  if (round.length === 0) {
    return NO_ROUND_CLIPS;
  }
  const rects = new Float32Array(4 * ROUND_CLIPS);
  const radii = new Float32Array(4 * ROUND_CLIPS);
  round.forEach((clip, at) => {
    rects.set([clip.x * dpr, clip.y * dpr, clip.width * dpr, clip.height * dpr], at * 4);
    radii.set(
      clip.radius.map(radius => radius * dpr),
      at * 4
    );
  });
  return { count: round.length, rects, radii };
}

function setClips(gl: WebGL2RenderingContext, uniforms: ClipUniforms, clips: RoundClips): void {
  gl.uniform1i(uniforms.count, clips.count);
  if (clips.count > 0) {
    gl.uniform4fv(uniforms.rects, clips.rects);
    gl.uniform4fv(uniforms.radii, clips.radii);
  }
}

/** Whether the boxes above a sticky layer cut into it anywhere it may be shifted to. */
function cutsSticky(layer: HostLayer): boolean {
  const { clip, stick } = layer;
  if (clip === null) {
    return false;
  }
  const x = stick?.x ?? { min: 0, max: 0 };
  const y = stick?.y ?? { min: 0, max: 0 };
  return (
    layer.x + x.min < clip.x - CLIP_SLACK ||
    layer.y + y.min < clip.y - CLIP_SLACK ||
    layer.x + layer.width + x.max > clip.x + clip.width + CLIP_SLACK ||
    layer.y + layer.height + y.max > clip.y + clip.height + CLIP_SLACK
  );
}

/** How far past its clip a layer may reach and not be cut: a rounding. */
const CLIP_SLACK = 0.01;

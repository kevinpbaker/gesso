import type { SurfaceBoxUpdate, SurfaceClip, SurfaceStick } from 'gesso-core/internal';

import { clippedBox } from './clippedBox';
import type { SurfaceCamera, SurfaceOptions } from './SurfaceProtocol';

/** A layer as a scroll box places it, in its surface's units. */
export interface PlacedLayer {
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
  readonly hidden: boolean;
  readonly opacity: number;
  readonly cut: { readonly width: number; readonly height: number } | null;
  readonly stick: SurfaceStick | null;
  readonly clip: { readonly x: number; readonly y: number; readonly width: number; readonly height: number } | null;
}

/** Where a layer is drawn among its surface's others: each over those before it. */
export const NATIVE_FLOOR = 1;
/** What a tile covers of the floor, where it cannot itself: under the layers, which are under the tiles. */
export const NATIVE_GROUND = 2;
export const NATIVE_LAYER = 10;
export const NATIVE_TILE = 1_000_000;
export const NATIVE_STICKY = 1_000_010;
export const NATIVE_LIVE = 2_000_000;
export const NATIVE_LANDING = 2_000_001;

/** The events a scroll box is under the pointer for, which are the app's canvas's to hear. */
const POINTER_EVENTS = ['pointerdown', 'pointermove', 'pointerup', 'pointercancel'] as const;

/**
 * One surface as a scroll box of the browser's own, which moves it
 * without waiting for the page (see `nativeScrolls`): a `div` that
 * scrolls, as big as the surface's box, with the surface's tiles in it as
 * canvases.
 *
 * It lies under the app's canvas, as the WebGL canvas does, and shows
 * through the hole the worker leaves there, so what the worker draws over
 * the surface is still over it. The wheel has to reach it, though, and the
 * canvas over it would take it: `SurfaceHost` has the canvas let the
 * pointer through while it is over a scroll box (`aim`), and the box hands
 * on to the canvas all it hears but the wheel.
 *
 * **Nothing may listen for the wheel** on the box, on what holds it or on
 * the window, passive or not: WebKit then asks the page before it moves
 * the box, and the page is what it must not wait for.
 */
export class NativeScroll {
  /** Cut to what the surface's clips leave of its box; the round ones are boxes in it, each in the one before. */
  readonly root: HTMLElement;
  private readonly scroller: HTMLElement;
  readonly content: HTMLElement;
  /** Whether it has had a layer of the content's under its tiles, so the tiles cannot hide the floor themselves. */
  layered = false;
  private rounds: HTMLElement[] = [];
  /** What the styles were last made from, so they are written only when it changed. */
  private styled = '';
  private sized = '';
  /** The offset the box was last known at, by its own scroll or by a write here. */
  private at = { left: 0, top: 0 };
  private shown = true;
  /** The offsets written here in the last `ECHO_MS`, oldest first; see `echoes`. */
  private written: { readonly left: number; readonly top: number; readonly when: number }[] = [];
  private checking: ReturnType<typeof setTimeout> | undefined = undefined;
  private readonly landingsShown = new Map<string, { bitmap: ImageBitmap; element: HTMLCanvasElement }>();

  constructor(
    host: HTMLElement,
    canvas: HTMLCanvasElement,
    /** Runs what hands an event on to the canvas. */
    forward: (hand: () => void) => void,
    /** The browser moved the box. */
    private readonly scrolled: () => void
  ) {
    this.root = document.createElement('div');
    this.scroller = document.createElement('div');
    this.content = document.createElement('div');
    this.root.setAttribute('aria-hidden', 'true');
    this.root.style.cssText = 'position:absolute;overflow:hidden;pointer-events:auto';
    this.scroller.style.cssText =
      'position:absolute;overscroll-behavior:none;scrollbar-width:none;overflow-anchor:none;user-select:none;-webkit-user-select:none';
    this.content.style.cssText = 'position:relative;overflow:hidden;overflow:clip';
    this.scroller.appendChild(this.content);
    this.root.appendChild(this.scroller);
    host.appendChild(this.root);
    this.scroller.addEventListener('scroll', () => this.scrolled(), { passive: true });
    for (const type of POINTER_EVENTS) {
      this.root.addEventListener(type, event => {
        forward(() => canvas.dispatchEvent(new PointerEvent(type, event)));
      });
    }
    this.root.addEventListener('mousedown', event => {
      canvas.dispatchEvent(new MouseEvent('mousedown', event));
      // The canvas took focus on the press before it: left to the browser, the press would take it away again.
      event.preventDefault();
    });
    this.root.addEventListener('contextmenu', event => {
      if (!canvas.dispatchEvent(new MouseEvent('contextmenu', event))) {
        event.preventDefault();
      }
    });
    // A pinch would zoom the whole page.
    for (const type of ['gesturestart', 'gesturechange', 'gestureend']) {
      this.root.addEventListener(type, event => event.preventDefault());
    }
  }

  /** Puts the box where its surface is, over those of a lower `rank`, its content as big as the surface's. */
  place(box: SurfaceBoxUpdate, options: SurfaceOptions, scale: number, dpr: number, rank: number): void {
    this.show(true);
    this.root.style.zIndex = String(rank);
    const styled = JSON.stringify([box, options.axis, dpr]);
    if (styled !== this.styled) {
      this.styled = styled;
      this.style(box, options, dpr);
    }
    const width = (options.bounds?.width ?? 0) * scale;
    const height = (options.bounds?.height ?? 0) * scale;
    const sized = `${width}|${height}`;
    if (sized !== this.sized) {
      this.sized = sized;
      this.content.style.width = `${width}px`;
      this.content.style.height = `${height}px`;
    }
  }

  /** The pointer the canvas would show. */
  pointAs(cursor: string): void {
    if (this.root.style.cursor !== cursor) {
      this.root.style.cursor = cursor;
    }
  }

  private style(box: SurfaceBoxUpdate, options: SurfaceOptions, dpr: number): void {
    const shown = clippedBox(box, box.clips) ?? { x: box.x, y: box.y, width: 0, height: 0 };
    // Out to whole pixels: the worker cleared its box through its clips smoothed, and what it left of an edge's
    // pixel lies over what shows here.
    const left = Math.floor(shown.x * dpr + 1e-3) / dpr;
    const top = Math.floor(shown.y * dpr + 1e-3) / dpr;
    const right = Math.ceil((shown.x + shown.width) * dpr - 1e-3) / dpr;
    const bottom = Math.ceil((shown.y + shown.height) * dpr - 1e-3) / dpr;
    setBox(this.root, left, top, right - left, bottom - top);
    const rounds = (box.clips ?? []).filter(clip => clip.radius.some(radius => radius > 0));
    let from = { x: left, y: top };
    if (rounds.length !== this.rounds.length) {
      this.nest(rounds.length);
    }
    rounds.forEach((clip, index) => {
      const round = this.rounds[index]!;
      setBox(round, clip.x - from.x, clip.y - from.y, clip.width, clip.height);
      round.style.borderRadius = radii(clip);
      from = { x: clip.x, y: clip.y };
    });
    const x = Math.round(box.x * dpr) / dpr;
    const y = Math.round(box.y * dpr) / dpr;
    setBox(this.scroller, x - from.x, y - from.y, box.width, box.height);
    this.scroller.style.background = box.background ?? '';
    this.scroller.style.overflowX = options.axis === 'y' ? 'hidden' : 'scroll';
    this.scroller.style.overflowY = options.axis === 'x' ? 'hidden' : 'scroll';
    // Tiles are painted with nothing under them, over the coarse ones that stand in for them (`placeLayer`).
    this.content.style.setProperty('--ground', box.background ?? 'transparent');
  }

  /** As many boxes around the scroll box as there are round clips. */
  private nest(count: number): void {
    const { left, top } = this.at;
    for (const round of this.rounds) {
      round.remove();
    }
    this.rounds = [];
    let into = this.root;
    for (let k = 0; k < count; k++) {
      const round = document.createElement('div');
      round.style.cssText = 'position:absolute;overflow:hidden';
      into.appendChild(round);
      this.rounds.push(round);
      into = round;
    }
    into.appendChild(this.scroller);
    // Moved in the document, a scroll box starts at its top again.
    this.at = { left: Number.NaN, top: Number.NaN };
    this.scrollTo(left, top);
  }

  /** Puts the box at a camera, where it is not there already. */
  follow(camera: SurfaceCamera): void {
    this.scrollTo(-camera.x, -camera.y);
  }

  private scrollTo(left: number, top: number): void {
    if (left === this.at.left && top === this.at.top) {
      return;
    }
    const now = performance.now();
    this.written = this.written.filter(each => now - each.when < ECHO_MS);
    this.written.push({ left, top, when: now });
    if (left !== this.at.left) {
      this.scroller.scrollLeft = left;
    }
    if (top !== this.at.top) {
      this.scroller.scrollTop = top;
    }
    this.at = { left, top };
  }

  /**
   * The camera the browser scrolled the box to; the one given where it
   * did not. The browser keeps offsets to a fraction of a pixel of its
   * own, and an end to a whole one: a write read back a hair away is no
   * scroll, and the end is the content's end.
   */
  read(camera: SurfaceCamera, box: SurfaceBoxUpdate, options: SurfaceOptions): SurfaceCamera {
    const left = settled(
      this.scroller.scrollLeft,
      this.at.left,
      this.scroller.scrollWidth - this.scroller.clientWidth,
      (options.bounds?.width ?? 0) * camera.scale - box.width
    );
    const top = settled(
      this.scroller.scrollTop,
      this.at.top,
      this.scroller.scrollHeight - this.scroller.clientHeight,
      (options.bounds?.height ?? 0) * camera.scale - box.height
    );
    if (left === this.at.left && top === this.at.top) {
      return camera;
    }
    if (this.echoes(left, top)) {
      return camera;
    }
    this.at = { left, top };
    return { x: left === 0 ? 0 : -left, y: top === 0 ? 0 : -top, scale: camera.scale };
  }

  /**
   * Whether an offset is one written here a moment ago, told only now: the
   * box is moved in another process, which says where it was as it takes
   * the writes one after another (a key's smooth scroll is one a frame).
   * Taken for the browser's own scroll, it stopped the smooth scroll
   * partway. Once the writes rest, the last is made again if the box did
   * not come to it.
   */
  private echoes(left: number, top: number): boolean {
    const now = performance.now();
    const echo = this.written.some(each => now - each.when < ECHO_MS && near(each.left, left) && near(each.top, top));
    if (echo) {
      const { at } = this;
      clearTimeout(this.checking);
      this.checking = setTimeout(() => {
        if (this.at === at && !(near(this.scroller.scrollLeft, at.left) && near(this.scroller.scrollTop, at.top))) {
          this.scroller.scrollTo(at.left, at.top);
        }
      }, ECHO_MS);
    }
    return echo;
  }

  show(shown: boolean): void {
    if (shown !== this.shown) {
      this.shown = shown;
      // Not taken out of the layout, which loses the offset.
      this.root.style.visibility = shown ? '' : 'hidden';
    }
  }

  /** Lift landings, over the tiles that leave them out (`LiftCanvas.landings`). */
  land(
    landings: readonly {
      readonly id: string;
      readonly bitmap: ImageBitmap;
      readonly rect: { readonly x: number; readonly y: number; readonly width: number; readonly height: number };
      readonly opacity: number;
    }[],
    scale: number,
    dpr: number
  ): void {
    const gone = new Set(this.landingsShown.keys());
    for (const landing of landings) {
      gone.delete(landing.id);
      let held = this.landingsShown.get(landing.id);
      if (held === undefined) {
        held = { bitmap: landing.bitmap, element: layerCanvas() };
        this.landingsShown.set(landing.id, held);
        this.content.appendChild(held.element);
        writePixels(held.element, landing.bitmap);
      } else if (held.bitmap !== landing.bitmap) {
        held.bitmap = landing.bitmap;
        writePixels(held.element, landing.bitmap);
      }
      const layer = { ...landing.rect, hidden: false, opacity: landing.opacity, cut: null, clip: null, stick: null };
      placeLayer(held.element, layer, NATIVE_LANDING, scale, dpr);
    }
    for (const id of gone) {
      this.landingsShown.get(id)!.element.remove();
      this.landingsShown.delete(id);
    }
  }

  dispose(): void {
    clearTimeout(this.checking);
    this.root.remove();
  }
}

/** A canvas a layer's pixels are kept in. */
export function layerCanvas(): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  canvas.width = 1;
  canvas.height = 1;
  return canvas;
}

/** Writes a picture over a layer's pixels, whole. */
export function writePixels(canvas: HTMLCanvasElement, bitmap: ImageBitmap): void {
  if (canvas.width !== bitmap.width || canvas.height !== bitmap.height) {
    canvas.width = bitmap.width;
    canvas.height = bitmap.height;
  }
  writePart(canvas, bitmap, 0, 0);
}

/** Writes a picture over a part of a layer's pixels, clear ones too. */
export function writePart(canvas: HTMLCanvasElement, bitmap: ImageBitmap, x: number, y: number): void {
  const context = canvas.getContext('2d');
  context?.clearRect(x, y, bitmap.width, bitmap.height);
  context?.drawImage(bitmap, x, y);
}

/**
 * Places a layer in its scroll box's content. A tile (and the floor) has
 * the surface's background under it, so nothing older or coarser shows
 * through what it leaves clear (`grounded`).
 *
 * A sticky one is held by the browser, in the frame it scrolls on, so it
 * is in a box of its own (`around`) as long as the way it may be shifted:
 * `clamp(offset + at, min, max)` is where `position: sticky` puts it there.
 */
export function placeLayer(
  canvas: HTMLElement,
  layer: PlacedLayer,
  rank: number,
  scale: number,
  dpr: number,
  around: HTMLElement | null = null,
  grounded = false
): void {
  // Edges on whole pixels, each rounded alone: tiles side by side share one.
  const snap = (value: number): number => Math.round(value * scale * dpr) / dpr;
  const left = snap(layer.x);
  const top = snap(layer.y);
  const width = snap(layer.x + layer.width) - left;
  const height = snap(layer.y + layer.height) - top;
  const outer = around ?? canvas;
  canvas.style.position = 'absolute';
  if (around === null) {
    fill(canvas, layer, scale, left, top, width, height);
  } else {
    const held = canvas.parentElement!;
    const across = layer.stick?.x ?? null;
    const down = layer.stick?.y ?? null;
    const x0 = across === null ? 0 : across.min * scale;
    const y0 = down === null ? 0 : down.min * scale;
    around.style.position = 'absolute';
    setBox(
      around,
      left + x0,
      top + y0,
      width + (across === null ? 0 : across.max * scale - x0),
      height + (down === null ? 0 : down.max * scale - y0)
    );
    held.style.position = 'sticky';
    held.style.width = `${width}px`;
    held.style.height = `${height}px`;
    held.style.left = across === null ? 'auto' : `${left + across.at * scale}px`;
    held.style.top = down === null ? 'auto' : `${top + down.at * scale}px`;
    fill(canvas, layer, scale, 0, 0, width, height);
  }
  outer.style.zIndex = String(rank);
  outer.style.visibility = layer.hidden ? 'hidden' : 'inherit';
  outer.style.opacity = String(layer.opacity);
  canvas.style.backgroundColor = grounded ? 'var(--ground)' : '';
}

/**
 * Puts a layer's canvas on a box, cut as the layer is. WebKit draws a
 * canvas on whole CSS pixels whatever its box: 142.5 high, a card's
 * picture came out 143, soft, half a pixel off. So one on a part of a
 * pixel is laid out as big as its own pixels, and a transform, which is
 * not rounded, puts it on its box.
 */
function fill(
  canvas: HTMLElement,
  layer: PlacedLayer,
  scale: number,
  left: number,
  top: number,
  width: number,
  height: number
): void {
  const pixels = canvas as Partial<HTMLCanvasElement>;
  const whole = [left, top, width, height].every(value => Math.abs(value - Math.round(value)) < 1e-6);
  if (whole || !(width > 0) || !(height > 0) || !pixels.width || !pixels.height) {
    setBox(canvas, left, top, width, height);
    canvas.style.transform = '';
    canvas.style.clipPath = cutOf(layer, scale, scale);
    return;
  }
  const across = width / pixels.width;
  const down = height / pixels.height;
  setBox(canvas, 0, 0, pixels.width, pixels.height);
  canvas.style.transformOrigin = '0 0';
  canvas.style.transform = `translate(${left}px, ${top}px) scale(${across}, ${down})`;
  canvas.style.clipPath = cutOf(layer, scale / across, scale / down);
}

/** What of a layer shows (its `cut` and, where it does not stick, its `clip`), as a `clip-path`; empty for all of it. */
function cutOf(layer: PlacedLayer, scaleX: number, scaleY: number): string {
  let right = layer.cut === null ? 0 : Math.max(0, layer.width - layer.cut.width);
  let bottom = layer.cut === null ? 0 : Math.max(0, layer.height - layer.cut.height);
  let left = 0;
  let top = 0;
  const clip = layer.stick === null ? layer.clip : null;
  if (clip !== null) {
    left = Math.max(0, clip.x - layer.x);
    top = Math.max(0, clip.y - layer.y);
    right = Math.max(right, layer.x + layer.width - clip.x - clip.width);
    bottom = Math.max(bottom, layer.y + layer.height - clip.y - clip.height);
  }
  return left === 0 && top === 0 && right <= 0 && bottom <= 0
    ? ''
    : `inset(${top * scaleY}px ${right * scaleX}px ${bottom * scaleY}px ${left * scaleX}px)`;
}

/** The offset a scroll box reads, as the camera's: what was last written where it is a hair away, and the true end at its end. */
function settled(read: number, written: number, last: number, end: number): number {
  if (near(read, written)) {
    return written;
  }
  return read >= last - 0.5 ? Math.max(0, end) : Math.max(0, read);
}

/** Whether two offsets are one: the browser says some to a whole pixel, and keeps others to a part of one. */
function near(a: number, b: number): boolean {
  return Math.abs(a - b) < 1;
}

/** How long after a write the browser may still tell of the box where that write put it. */
const ECHO_MS = 250;

function setBox(element: HTMLElement, left: number, top: number, width: number, height: number): void {
  element.style.left = `${left}px`;
  element.style.top = `${top}px`;
  element.style.width = `${width}px`;
  element.style.height = `${height}px`;
}

/** A clip's corners, a pixel sharper: the worker's canvas smooths its own edge over what shows here, whole. */
function radii(clip: SurfaceClip): string {
  return clip.radius.map(radius => `${Math.max(0, radius - 1)}px`).join(' ');
}

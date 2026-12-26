import type { EditingState, UiSemanticsUpdate } from 'gesso-core';
import type { SurfaceClip } from 'gesso-core/internal';

import type { SurfaceCameraMessage, SurfaceCommand, SurfaceShellUpdate } from '../../surfaces/SurfaceProtocol';
import type { RuntimeToShellMessage, ShellToRuntimeMessage } from './RenderWorkerProtocol';

/**
 * The interface's scale, as an IDE's View › Zoom sets it: every length
 * the app lays out, its text, its panels and its popovers, drawn this
 * many times larger, with the window's size shared out again at that
 * size (`ShellService.setUiScale`).
 *
 * Browser zoom is that, for a page, but it cannot be asked for by an
 * app, and it zooms a surface the app pans and zooms itself (a board, a
 * map) as well. Done here instead, it is done the way the browser does
 * it: the app lays out at the page's size over the scale, and draws at
 * the screen's pixel ratio times it, so text and edges are rasterized at
 * the screen's own resolution whatever the scale, as on a display of a
 * fractional ratio. Everything the app reads and answers is in its own
 * pixels (hit-testing, overlays, its agent tools' boxes and clicks), and
 * what crosses to the page is turned into the page's pixels here, at the
 * one place they cross: so the page, and the surfaces it moves itself,
 * never hear of the scale. A surface's camera is the page's, in CSS
 * pixels, so a board stays exactly where it was on the screen when the
 * scale changes; its camera in the app reads its scale over the UI scale.
 */

/** The smallest UI scale an app may ask for. */
export const MIN_UI_SCALE = 0.25;
/** The largest UI scale an app may ask for. */
export const MAX_UI_SCALE = 4;

/** A UI scale within what may be asked for; 1 for anything that is not a positive number. */
export function clampUiScale(scale: number): number {
  if (!(scale > 0) || !Number.isFinite(scale)) {
    return 1;
  }
  return Math.min(MAX_UI_SCALE, Math.max(MIN_UI_SCALE, scale));
}

/** The page's size, as the shell last sent it. */
interface PageSize {
  readonly width: number;
  readonly height: number;
  readonly dpr: number;
}

/**
 * Turns the page's pixels into the app's and back, for one render
 * worker: the messages in, the messages out, and the size to lay out at.
 * At scale 1 every message passes through as it is.
 */
export class UiScaleBoundary {
  private current = 1;
  private page: PageSize | null = null;
  /** Each surface's camera as the page last reported it, in its pixels, to report again in the app's when the scale changes. */
  private readonly cameras = new Map<string, SurfaceCameraMessage>();
  /** The scale the page's islands last heard. */
  private islandScale = 1;

  /** The UI scale: app pixels to CSS pixels. */
  get scale(): number {
    return this.current;
  }

  /**
   * Sets the scale. True when it changed, and the app has to lay out
   * again at `layoutSize()` and hear its surfaces' cameras again
   * (`cameraReports()`).
   */
  setScale(scale: number): boolean {
    const next = clampUiScale(scale);
    if (next === this.current) {
      return false;
    }
    this.current = next;
    return true;
  }

  /** The size the app lays out at, and the pixel ratio it draws at, for the page's last size; null before it has one. */
  layoutSize(): PageSize | null {
    return this.page === null ? null : this.toApp(this.page);
  }

  /** The page's size as the app lays out at it, remembered as the page's last. */
  pageResized(size: PageSize): PageSize {
    this.page = { width: size.width, height: size.height, dpr: size.dpr };
    return this.toApp(this.page);
  }

  /** The surfaces' cameras where the page last put them, in the app's pixels at the scale now. */
  cameraReports(): SurfaceCameraMessage[] {
    return [...this.cameras.values()].map(message => this.cameraIn(message));
  }

  /**
   * A message from the page, in the app's pixels. `resize` and `init`
   * are not here: their size goes through `pageResized`, and the page
   * hears back the size it sent.
   */
  inbound(message: ShellToRuntimeMessage): ShellToRuntimeMessage {
    if (message.type === 'surfaceCamera') {
      this.cameras.set(message.id, message);
      return this.current === 1 ? message : this.cameraIn(message);
    }
    const s = this.current;
    if (s === 1) {
      return message;
    }
    switch (message.type) {
      case 'pointerDown':
      case 'pointerMove':
      case 'pointerUp':
        return { ...message, x: message.x / s, y: message.y / s };
      case 'wheel':
        // Lines and pages are counts, not distances: only pixels scale.
        return (message.deltaMode ?? 0) === 0
          ? { ...message, x: message.x / s, y: message.y / s, deltaX: message.deltaX / s, deltaY: message.deltaY / s }
          : { ...message, x: message.x / s, y: message.y / s };
      case 'semanticsAction': {
        const { x, y } = message.action;
        return x === undefined && y === undefined
          ? message
          : {
              ...message,
              action: {
                ...message.action,
                ...(x === undefined ? {} : { x: x / s }),
                ...(y === undefined ? {} : { y: y / s })
              }
            };
      }
      case 'fileDrop':
        return { ...message, x: message.x / s, y: message.y / s };
      case 'dragOut':
        return 'x' in message ? { ...message, x: message.x / s, y: message.y / s } : message;
      case 'viewportInsets': {
        const { top, right, bottom, left } = message.insets;
        return { ...message, insets: { top: top / s, right: right / s, bottom: bottom / s, left: left / s } };
      }
      default:
        return message;
    }
  }

  /** A message for the page, in its pixels. */
  outbound(message: RuntimeToShellMessage): RuntimeToShellMessage {
    const s = this.current;
    if (message.type === 'islands') {
      // Islands are placed in the app's pixels and scaled as a whole by
      // the page (`IslandHost`), so their own text is drawn at the scale
      // too: told the scale when it changes, not given other numbers.
      if (this.islandScale === s) {
        return message;
      }
      this.islandScale = s;
      return { ...message, update: { ...message.update, scale: s } };
    }
    if (s === 1) {
      this.noteSet(message);
      return message;
    }
    switch (message.type) {
      case 'editing':
        return message.state === null ? message : { ...message, state: editingOut(message.state, s) };
      case 'semantics':
        return { ...message, update: semanticsOut(message.update, s) };
      case 'dragOffer':
        return message.offer === null
          ? message
          : { ...message, offer: { ...message.offer, box: boxOut(message.offer.box, s) } };
      case 'surfaces':
        return { ...message, update: surfacesOut(message.update, s) };
      case 'present':
        return { ...message, surfaces: message.surfaces.map(update => surfacesOut(update, s)) };
      case 'underlayCapture':
        // The same pixels out: a region s times as wide in the page's pixels, drawn at 1/s of the scale asked.
        return { ...boxOut(message, s), scale: message.scale / s };
      case 'surfaceCommand': {
        const scaled: RuntimeToShellMessage = { ...message, command: commandOut(message.command, s) };
        this.noteSet(scaled);
        return scaled;
      }
      default:
        return message;
    }
  }

  /** A camera the app puts a surface at is where the page has it, until the page says otherwise. */
  private noteSet(message: RuntimeToShellMessage): void {
    if (message.type === 'surfaceCommand' && message.command.kind === 'set') {
      this.cameras.set(message.command.id, {
        type: 'surfaceCamera',
        id: message.command.id,
        camera: message.command.camera,
        moving: false,
        seq: message.command.seq
      });
    }
  }

  private toApp(size: PageSize): PageSize {
    const s = this.current;
    return { width: size.width / s, height: size.height / s, dpr: size.dpr * s };
  }

  private cameraIn(message: SurfaceCameraMessage): SurfaceCameraMessage {
    const s = this.current;
    const { x, y, scale } = message.camera;
    return { ...message, camera: { x: x / s, y: y / s, scale: scale / s } };
  }
}

function boxOut<T extends { x: number; y: number; width: number; height: number }>(box: T, s: number): T {
  return { ...box, x: box.x * s, y: box.y * s, width: box.width * s, height: box.height * s };
}

function editingOut(state: EditingState, s: number): EditingState {
  const { look } = state;
  return {
    ...state,
    caret: boxOut(state.caret, s),
    ...(look === undefined
      ? {}
      : {
          // The field's own lengths stay as they are: its scale takes them to the page's pixels.
          look: {
            ...look,
            x: look.x * s,
            y: look.y * s,
            scale: look.scale * s,
            clip: boxOut(look.clip, s),
            cuts: look.cuts.map(cut => boxOut(cut, s))
          }
        })
  };
}

function semanticsOut(update: UiSemanticsUpdate, s: number): UiSemanticsUpdate {
  return {
    ...update,
    boxes: update.boxes.map(entry => ({
      ...entry,
      box: boxOut(entry.box, s),
      ...(entry.scrolled === undefined ? {} : { scrolled: { x: entry.scrolled.x * s, y: entry.scrolled.y * s } })
    })),
    ...(update.scrolls === undefined ? {} : { scrolls: update.scrolls.map(scroll => boxOut(scroll, s)) })
  };
}

/**
 * A surface's box and what covers it are on the canvas, in its pixels;
 * its layers, lists and hover boxes are in the surface's own units,
 * which the page's camera places, so only the hover outline's width,
 * in screen pixels, scales with them.
 */
function surfacesOut(update: SurfaceShellUpdate, s: number): SurfaceShellUpdate {
  return {
    ...update,
    surfaces: update.surfaces.map(surface =>
      surface.clips === undefined
        ? boxOut(surface, s)
        : {
            ...boxOut(surface, s),
            clips: surface.clips.map(clip => ({
              ...boxOut(clip, s),
              radius: clip.radius.map(radius => radius * s) as [number, number, number, number]
            }))
          }
    ),
    ...(update.covers === undefined ? {} : { covers: update.covers.map(cover => boxOut(cover, s)) }),
    // A lift's base is the map to the page's pixels: scaled with them, its layout pixels and its motion left as they are.
    ...(update.lifts === undefined
      ? {}
      : {
          // One in a surface is in its content units, which the page's camera places: as they are.
          lifts: update.lifts.map(lift =>
            lift.surface !== undefined
              ? lift
              : {
                  ...lift,
                  base: {
                    a: lift.base.a * s,
                    ...(lift.base.b === undefined ? {} : { b: lift.base.b * s }),
                    ...(lift.base.c === undefined ? {} : { c: lift.base.c * s }),
                    d: lift.base.d * s,
                    e: lift.base.e * s,
                    f: lift.base.f * s
                  },
                  ...(lift.clips === undefined ? {} : { clips: lift.clips.map(clip => clipOut(clip, s)) }),
                  ...(lift.clipsWithin === undefined
                    ? {}
                    : { clipsWithin: lift.clipsWithin.map(clip => clipOut(clip, s)) }),
                  // Drawn on the worker's device pixels, which are not the page's when scaled: drawn through its map.
                  ...((lift.landingAt === undefined && lift.landingTile === undefined) || s === 1
                    ? {}
                    : { landing: undefined, landingAt: undefined, landingTile: undefined, keepsLanding: undefined })
                }
          )
        }),
    ...(update.hovers === undefined
      ? {}
      : {
          hovers: update.hovers.map(hover => ({
            ...hover,
            changed: hover.changed.map(root => ({ ...root, width: root.width * s }))
          }))
        })
  };
}

/** A lift's clip in the page's pixels: an askew one keeps its own box and corners, and its map scales. */
function clipOut(clip: SurfaceClip, s: number): SurfaceClip {
  if (clip.map !== undefined) {
    const [a, b, c, d, e, f] = clip.map;
    return { ...clip, map: [a * s, b * s, c * s, d * s, e * s, f * s] };
  }
  return { ...boxOut(clip, s), radius: clip.radius.map(radius => radius * s) as [number, number, number, number] };
}

function commandOut(command: SurfaceCommand, s: number): SurfaceCommand {
  if (command.kind === 'set') {
    const { x, y, scale } = command.camera;
    return { ...command, camera: { x: x * s, y: y * s, scale: scale * s } };
  }
  if (command.kind === 'configure') {
    return {
      ...command,
      minScale: command.minScale * s,
      maxScale: command.maxScale * s,
      dots:
        command.dots === null
          ? null
          : {
              ...command.dots,
              size: command.dots.size * s,
              minGap: command.dots.minGap * s,
              maxGap: command.dots.maxGap * s
            }
    };
  }
  return command;
}

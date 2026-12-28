import {
  Column,
  UiEnvironmentKeys,
  UiManualFrameClock,
  lightTheme,
  stagedBuildsPending,
  provided,
  type CanvasHost,
  type UiChild,
  type UiDevice,
  type UiNode,
  type UiPointer,
  type UiTheme
} from 'gesso-core';
import {
  hyphenationsLoading,
  mediaLoadingNodes,
  mediaLoadingSource,
  mediaLoadsInFlight,
  mediaLoadsSettled,
  nextMediaLoad
} from 'gesso-core/internal';

import type { ChannelRegistry } from '../channel/ChannelRegistry';
import type { FrameworkChild } from '../ComponentElement';
import { ServiceRegistry } from '../service/ServiceRegistry';
import { claimErrors } from './claimedErrors';
import type { ColorScheme } from './colorScheme';
import { GessoRuntime } from './GessoRuntime';
import type { MediaOptions } from './MediaService';
import { ShellService } from './ShellService';

/**
 * A tree drawn once, off screen, to a PNG.
 *
 * What an agent designing a screen needs most is to see it. The screen
 * in front of the person is one size and one state; a mock is wanted at
 * a phone's width and a desktop's, and before anything has mounted it.
 * So the tree gets a runtime of its own, on a canvas nobody sees, with
 * a clock this drives by hand: it runs frames until the tree stops
 * asking for them and no picture is still on its way (a picture being
 * fetched asks for no frames until it arrives), sizes the canvas to the
 * content, draws, and is thrown away.
 *
 * The runtime is the same one the application uses, with Canvas2D, so
 * the picture is the application's pixels and not an approximation of
 * them: the same layout engine, text shaping and paint.
 */

/**
 * How far into a frame's own time its clock may jump to an animation
 * waiting for later: past any entrance's delay and duration, short of
 * running a spinner's steps until the deadline.
 */
const FAST_FORWARD_MS = 1500;

/** The longest a frame waits for its pictures with none landing, by default: see `RenderFrameOptions.pictureWaitMs`. */
const PICTURE_WAIT_MS = 15_000;

/** The longest a frame waits for its pictures in all, as a multiple of the wait with none landing. */
const PICTURE_WAIT_MOST = 8;

/** The node at the top of a node's tree. */
function topOf(node: UiNode): UiNode {
  let top = node;
  while (top.parent !== null) {
    top = top.parent;
  }
  return top;
}

/** The most times `lengthen` is asked for a frame: a frame its answers never settle is drawn at the last. */
const LENGTHEN_ROUNDS = 16;

/** A frame laid out and settled, as `RenderFrameOptions.lengthen` is shown it. */
export interface SettledFrame {
  /** The node of the tree given to `renderFrame`. */
  readonly root: UiNode;
  /** The height it is laid out at. */
  readonly height: number;
  /** Where a node in it is seen, in the frame's logical pixels: scroll offsets and sticky shifts applied. */
  box(node: UiNode): { readonly x: number; readonly y: number; readonly width: number; readonly height: number };
}

/** A canvas this can read a PNG back from: an `OffscreenCanvas`, in a worker or a page. */
export interface PictureCanvas extends CanvasHost {
  convertToBlob(options?: { type?: string }): Promise<Blob>;
  /** Hands the pixels over as a bitmap, for `output: 'bitmap'`. */
  transferToImageBitmap?(): ImageBitmap;
}

export interface RenderFrameOptions {
  /** Its width, in logical pixels. */
  readonly width: number;
  /**
   * Its height, which content that fills its parent fills: give one
   * for a whole screen. Left out, the frame is as tall as its content,
   * up to `maxHeight`, which is right for a component or a section; a
   * screen that fills the window would collapse to what is in it.
   */
  readonly height?: number;
  /** Device pixels per logical pixel (default 1). */
  readonly scale?: number;
  /**
   * The most device pixels the picture may have. A scale above 1 that
   * would go over it is lowered until it fits, in quarter steps and never
   * below 1, and `RenderedFrame.scale` says what it drew at. Left out,
   * the scale asked for is kept. A picture's bytes grow with its pixels,
   * and an agent's client has a limit on an answer.
   */
  readonly maxPixels?: number;
  /**
   * What the person points with in the frame (`UiEnvironmentKeys.pointer`):
   * `coarse` turns the theme for a finger, as a phone does. Left out, the
   * runtime's own.
   */
  readonly pointer?: UiPointer;
  /**
   * The device the frame stands for (`UiEnvironmentKeys.device`). Left
   * out, the platform the frame is drawn on, which is the developer's
   * machine and not a phone.
   */
  readonly device?: UiDevice;
  /** The theme it is drawn in (default the light theme). */
  readonly theme?: UiTheme;
  /** Leaves the theme's background out, so what the tree does not cover is see-through. Off by default. */
  readonly transparent?: boolean;
  /** The tallest a frame grows to fit its content (default 4000). */
  readonly maxHeight?: number;
  /** Channels for the components in it to replicate: the running application's, to show its data. */
  readonly channels?: ChannelRegistry;
  /**
   * Services for the components in it to inject: the running
   * application's. The frame's runtime registers its own over them
   * rather than borrowing them, since those belong to the window.
   */
  readonly services?: ServiceRegistry;
  /**
   * The colour scheme its `ShellService` reports (default light): what a
   * root that picks its theme from the shell's scheme, as an
   * application's does, sees while the frame is drawn.
   */
  readonly colorScheme?: ColorScheme;
  /** The longest to wait for the tree to stop asking for frames, in milliseconds (default 2000). */
  readonly settleMs?: number;
  /**
   * How long to wait for the frame's pictures and SVG files with none
   * landing, in milliseconds (default 15000, and never less than
   * `settleMs`): from when it starts to settle, and again from each
   * picture of the thread that lands or fails, up to 8 times this in
   * all. Apart from `settleMs`, which ends a tree that never stops
   * animating: a picture on its way lands or fails, and a busy thread or
   * server only makes it later. Eight mocks drawn at once on a cold
   * server each fetched hundreds of pictures, still landing, and every
   * one of them was cut off at 15 s (budsense-mockz, 2026-12-17). One
   * still on its way when this runs out is drawn without, and named in
   * `unloaded`.
   */
  readonly pictureWaitMs?: number;
  /**
   * Whether it also waits, up to `settleMs`, until every Observable in
   * the tree has sent its first view (`GessoRuntime.childrenAwaitingFirstValue`):
   * a component whose Observable waits on a fetch before it draws
   * anything is drawn once the fetch lands, not empty. A tree waiting
   * on a fetch asks for no frames meanwhile, so without this it is
   * judged finished by its quiet. One that never sends is waited for
   * until `settleMs`. Off by default.
   */
  readonly awaitFirstValues?: boolean;
  /**
   * Whether an error thrown while the frame is drawn is the frame's own,
   * to keep it from the application's error handling: a draft an agent
   * got wrong should not put an error over the person's screen (see
   * `claimedErrors.ts`). One it does not claim is still listed in
   * `errors`, and still reported.
   */
  readonly claims?: (error: unknown) => boolean;
  /**
   * Where the frame's pictures, icons, SVG files and video come from:
   * the runtime's `media` option. Left out, each frame builds its own,
   * and so fetches and decodes every picture and SVG file it shows
   * again. A caller that draws many frames passes the same ones to
   * each, so each file is read once. They stay the caller's: the frame
   * does not dispose them.
   */
  readonly media?: MediaOptions;
  /**
   * How it waits while the tree settles. `frame` (the default) waits a
   * frame's 16 ms between frames, as a screen would. `fast` is for a
   * worker that draws many frames, one after another: it goes on as
   * soon as the thread's other tasks have run, and while only pictures
   * are on their way it sleeps until one lands, then up to 16 ms more
   * for the others, so one frame paints several. The picture is the
   * same; most of a small frame's time under `frame` is spent asleep.
   */
  readonly pace?: 'frame' | 'fast';
  /**
   * What it hands back. `png` (the default) encodes the canvas as a PNG.
   * `bitmap` hands over the pixels as an `ImageBitmap` in `bitmap`, to
   * send to another thread or draw, and skips the encode and the blank
   * check: `png` is empty and `blank` false. The canvas must have
   * `transferToImageBitmap`, as an `OffscreenCanvas` does.
   */
  readonly output?: 'png' | 'bitmap';
  /** Makes the canvas (default `new OffscreenCanvas`). */
  readonly createCanvas?: (width: number, height: number) => PictureCanvas;
  /**
   * The height to draw the frame at, asked once it has settled at
   * `height`: a screen drawn at its full length, say, as tall as its
   * page scrolls. Another height lays the frame out at it, settles it
   * again and asks again, until it answers the height the frame has, or
   * it has been asked 16 times. The answer is rounded; one under 1 is
   * the height it has. Only with `height`, and up to `maxHeight`.
   *
   * The tree is measured where it is drawn, settled, its pictures
   * landed. A frame grown from outside, by drawing it at heights guessed
   * from another runtime's layout, was as tall as that layout said, and
   * the two told apart whenever a picture landed in one first.
   */
  readonly lengthen?: (frame: SettledFrame) => number;
}

export interface RenderedFrame {
  /** The picture, as a PNG; empty with `output: 'bitmap'`. */
  readonly png: Uint8Array;
  /** The picture, with `output: 'bitmap'`: the caller's, to close or transfer. */
  readonly bitmap?: ImageBitmap;
  /** Device pixels per logical pixel it was drawn at: the one asked for, or lower to keep under `maxPixels`. */
  readonly scale: number;
  /** Logical pixels; the PNG is these times `scale`. */
  readonly width: number;
  readonly height: number;
  /** Whether the content was taller than `maxHeight`, and is cut off there. */
  readonly clipped: boolean;
  /** Whether the content had no height of its own: a closed popup, say, or one waiting on inputs. */
  readonly empty: boolean;
  /**
   * Whether every pixel came out one colour, the background's: a frame
   * that has a height, so is not `empty`, but drew nothing in it. A
   * dialog that is closed until an input opens it, given a height, is
   * one. False where the canvas cannot be read back, and with
   * `output: 'bitmap'`, which does not check.
   */
  readonly blank: boolean;
  /**
   * What was thrown and not caught in this thread while the frame was
   * drawn. A component reading an input it was not given throws from a
   * subscription, which no frame catches, and the picture alone would
   * only show that nothing was drawn. The thread is shared, so an error
   * here is likely the frame's and not certainly.
   */
  readonly errors: readonly string[];
  /**
   * The pictures and SVG files of this frame still on their way when it
   * was drawn, by source: drawn without them (`pictureWaitMs`). Empty
   * when every one landed or failed.
   */
  readonly unloaded: readonly string[];
  /**
   * Why each picture or SVG file of this frame that did not load failed,
   * as its node's `srcFailed` says it: every source it was given, and
   * why each did not load. Each is drawn as its placeholder, a box that
   * looks like a picture still on its way. Empty when none failed.
   */
  readonly failed: readonly string[];
}

/** A frame that has settled, before it is taken down: what `settleFrame` hands to `read`. */
export interface FrameToRead extends Omit<RenderedFrame, 'png' | 'bitmap' | 'blank'> {
  readonly runtime: GessoRuntime;
  readonly canvas: PictureCanvas;
}

export async function renderFrame(root: FrameworkChild, options: RenderFrameOptions): Promise<RenderedFrame> {
  return settleFrame(root, options, async ({ runtime: _runtime, canvas, ...frame }) => {
    if (options.output === 'bitmap') {
      return { ...frame, png: new Uint8Array(0), bitmap: canvas.transferToImageBitmap!(), blank: false };
    }
    const blob = await canvas.convertToBlob({ type: 'image/png' });
    return {
      ...frame,
      png: new Uint8Array(await blob.arrayBuffer()),
      blank: oneColour(canvas, frame.width * frame.scale, frame.height * frame.scale)
    };
  });
}

/**
 * Lays a tree out off screen, runs it until it settles, and hands it to
 * `read` while it still stands: what `renderFrame` takes a picture of and
 * an export (`gesso-framework/export`) writes to a file.
 */
export async function settleFrame<T>(
  root: FrameworkChild,
  options: RenderFrameOptions,
  read: (frame: FrameToRead) => Promise<T>
): Promise<T> {
  const width = Math.round(options.width);
  if (!(width > 0)) {
    throw new Error(`A frame needs a width above zero, not ${options.width}.`);
  }
  const asked = options.scale ?? 1;
  const maxHeight = options.maxHeight ?? 4000;
  const probe = options.height ?? maxHeight;
  // A frame as tall as its content is measured at the scale asked for, and lowered once its height is known.
  let scale = options.height === undefined ? asked : fitScale(asked, width, probe, options.maxPixels);
  const createCanvas =
    options.createCanvas ?? ((w: number, h: number) => new OffscreenCanvas(w, h) as unknown as PictureCanvas);
  const canvas = createCanvas(width * scale, probe * scale);

  // The layout root stretches the app root over the canvas. The frame
  // inside it fills that when a height was asked for, so a screen fills
  // it too, and otherwise keeps its content's height, which is then
  // read off it. Filling, it is that height and no taller: with its
  // content as its minimum, a screen taller than the frame was laid out
  // at its content's height, so nothing in it shrank or clipped to the
  // frame as it does in the application.
  const frame = Column(options.height === undefined ? {} : { flex: 1, minHeight: 0 }, root as UiChild);
  let clock!: UiManualFrameClock;
  // The frame's own shell, registered before the runtime would make one, so the tree, which mounts as the
  // runtime is made, reads the scheme asked for from its first frame.
  const services = new ServiceRegistry(options.services);
  if (options.colorScheme !== undefined) {
    services.register(ShellService).applyColorScheme(options.colorScheme);
  }
  const runtime = new GessoRuntime({
    // Painted in the theme's background, as a window is: a canvas left
    // transparent shows dark-theme content on whatever the viewer's
    // ground is, which is usually white.
    root: Column(
      {
        theme: options.theme ?? lightTheme,
        ...(options.transparent === true ? {} : { backgroundColor: 'background' }),
        ...(options.pointer === undefined ? {} : { pointer: options.pointer }),
        // The frame's size is the runtime's own viewportSize, given at its root: the canvas is the frame.
        ...(options.device === undefined ? {} : { provide: [provided(UiEnvironmentKeys.device, options.device)] })
      },
      frame
    ),
    canvas,
    renderer: 'canvas2d',
    // The first frame runs straight after start(), so the tree is laid out there, once.
    layoutOnFirstFrame: true,
    // A still to look at: a picture drawn smaller than its file is smoothed at once, as a browser draws it.
    stillFrames: true,
    width,
    height: probe,
    dpr: scale,
    ...(options.channels === undefined ? {} : { channels: options.channels }),
    ...(options.media === undefined ? {} : { media: options.media }),
    services,
    clock: callback => (clock = new UiManualFrameClock(callback))
  });
  let failure: string | null = null;
  runtime.onFrameError((message, stack) => {
    failure ??= stack ?? message;
  });
  const errors: string[] = [];
  const uncaught = (event: Event) => {
    const reason =
      (event as ErrorEvent).error ?? (event as PromiseRejectionEvent).reason ?? (event as ErrorEvent).message;
    errors.push(reason instanceof Error ? reason.message : String(reason));
    if (options.claims?.(reason) === true) {
      // Handled: a worker's failure goes no further than the worker.
      event.preventDefault();
    }
  };
  const scope = globalThis as {
    addEventListener?: EventTarget['addEventListener'];
    removeEventListener?: EventTarget['removeEventListener'];
  };
  scope.addEventListener?.('error', uncaught);
  scope.addEventListener?.('unhandledrejection', uncaught);
  const release = options.claims === undefined ? () => {} : claimErrors(options.claims);
  const fast = options.pace === 'fast';
  if (options.output === 'bitmap' && canvas.transferToImageBitmap === undefined) {
    throw new Error("A frame drawn with output 'bitmap' needs a canvas with transferToImageBitmap.");
  }
  try {
    runtime.start();
    // A staged part of the tree still being built (UiStaging), and a language's hyphenation, which breaks its
    // text at other places, are waited for as data on its way is.
    const awaitingValues = () =>
      stagedBuildsPending() > 0 ||
      hyphenationsLoading() > 0 ||
      (options.awaitFirstValues === true && runtime.childrenAwaitingFirstValue() > 0);
    let now = 0;
    // The thread's loads are counted together, so a frame drawn beside
    // another waits for both; it names only its own.
    let graphRoot: UiNode | null = null;
    const own = (node: UiNode) => topOf(node) === graphRoot;
    const ownLoading = (): string[] => {
      graphRoot ??= topOf(runtime.layoutRoot());
      return [...mediaLoadingNodes()].filter(own).map(node => mediaLoadingSource(node) ?? node.id);
    };
    let unloaded: string[] = [];
    /** Each of this frame's nodes whose every picture source failed: what its `srcFailed` says. */
    const ownFailed = (): string[] => {
      graphRoot ??= topOf(runtime.layoutRoot());
      const found: string[] = [];
      const walk = (node: UiNode): void => {
        const failed = node.getProperty<string>('srcFailed');
        if (typeof failed === 'string' && failed !== '') {
          found.push(failed);
        }
        for (let child = node.firstChild; child !== null; child = child.nextSibling) {
          walk(child);
        }
      };
      walk(graphRoot);
      return found;
    };
    let failed: string[] = [];
    const settle = async () => {
      const started = Date.now();
      const settleMs = options.settleMs ?? 2000;
      const quietDeadline = started + settleMs;
      const pictureWait = Math.max(settleMs, options.pictureWaitMs ?? PICTURE_WAIT_MS);
      const pictureMost = started + pictureWait * PICTURE_WAIT_MOST;
      // The wait for pictures starts again each time one of the thread's lands: still landing, they are on their way.
      let landed = mediaLoadsSettled();
      let lastLanding = started;
      const pictureDeadline = () => {
        const now = mediaLoadsSettled();
        if (now !== landed) {
          landed = now;
          lastLanding = Date.now();
        }
        return Math.min(pictureMost, lastLanding + pictureWait);
      };
      // A picture on its way holds the frame past the quiet limit, to its own. Once the pictures that held it have
      // landed, what they set going (the frame each asks for, a placeholder giving way) gets a quiet limit of its
      // own from the last landing. Before, the limit was then long past: the loop stopped the moment they landed,
      // their frame not run, and drew them as placeholders, none named (Mockz build_compare under load, 2026-12-22).
      let held = false;
      const deadlineNow = () => {
        const pictures = pictureDeadline();
        if (Date.now() >= quietDeadline && ownLoading().length > 0) {
          held = true;
          return pictures;
        }
        return held ? Math.max(quietDeadline, lastLanding + settleMs) : quietDeadline;
      };
      let quiet = 0;
      while (quiet < 3 && Date.now() < deadlineNow()) {
        const waiting = clock.isPending || now >= FAST_FORWARD_MS ? undefined : runtime.wakeForNextAnimation(now);
        if (clock.isPending && waiting === undefined) {
          clock.tick((now += 16));
          quiet = 0;
        } else if (waiting !== undefined) {
          // An animation waits for a later time (an entrance's delay, a
          // spinner's next step) on a real timer this clock never sees:
          // the clock goes there now rather than calling it quiet.
          clock.tick((now = Math.max(now + 16, waiting)));
          quiet = 0;
        } else if (mediaLoadsInFlight() > 0 || awaitingValues()) {
          // Quiet only because a picture is still being fetched or
          // decoded, or a part of the tree is waiting for its data:
          // each asks for a frame when it lands.
          quiet = 0;
        } else {
          quiet++;
        }
        if (!fast) {
          await sleep(16);
        } else if (!clock.isPending && mediaLoadsInFlight() > 0) {
          // Nothing to do but wait for pictures: sleep until they land, not spin.
          await picturesLanded(Math.max(quietDeadline, deadlineNow()));
        } else if (!clock.isPending && awaitingValues()) {
          // Nothing to do but wait for data on its way: a short sleep, not a spin.
          await sleep(4);
        } else {
          await yieldTask();
        }
      }
      if (failure !== null) {
        throw new Error(`The frame threw while it was drawn:\n${failure}`);
      }
      unloaded = ownLoading();
      failed = ownFailed();
    };
    await settle();

    let height = probe;
    let clipped = false;
    let empty = false;
    const given =
      options.height === undefined ? null : (runtime.layoutRoot().firstChild?.firstChild?.firstChild ?? null);
    if (options.lengthen !== undefined && given !== null) {
      const box = (node: UiNode) => runtime.debugVisibleBox(node);
      for (let round = 0; round < LENGTHEN_ROUNDS; round++) {
        const answer = Math.round(options.lengthen({ root: given, height, box }));
        const next = Math.min(answer >= 1 ? answer : height, maxHeight);
        if (next === height) {
          break;
        }
        height = next;
        scale = fitScale(asked, width, height, options.maxPixels);
        runtime.resize(width, height, scale);
        await settle();
      }
    }
    if (options.height === undefined) {
      const node = runtime.layoutRoot().firstChild?.firstChild ?? null;
      const content = node === null ? probe : Math.ceil(runtime.debugLayoutBox(node).height);
      clipped = content > probe;
      empty = content === 0;
      height = Math.max(1, Math.min(content, probe));
      scale = fitScale(asked, width, height, options.maxPixels);
      runtime.resize(width, height, scale);
      await settle();
    }

    return await read({ runtime, canvas, scale, width, height, clipped, empty, errors, unloaded, failed });
  } finally {
    runtime.dispose();
    // RxJS rethrows what a subscriber did not catch from a timer, so an
    // error from the last frame, or from taking the tree down, arrives
    // after this would otherwise have stopped listening. RxJS reports it
    // on a timer of 0, so a fast frame's timer of 0 still comes after it.
    await sleep(fast ? 0 : 20);
    release();
    scope.removeEventListener?.('error', uncaught);
    scope.removeEventListener?.('unhandledrejection', uncaught);
  }
}

/**
 * The scale a `width` by `height` frame is drawn at: the one asked for,
 * or the largest quarter step under it whose picture has at most
 * `maxPixels` device pixels, never below 1.
 */
export function fitScale(asked: number, width: number, height: number, maxPixels: number | undefined): number {
  if (maxPixels === undefined || asked <= 1 || width * height * asked * asked <= maxPixels) {
    return asked;
  }
  return Math.max(1, Math.floor(Math.sqrt(maxPixels / (width * height)) * 4) / 4);
}

/**
 * Whether every pixel of the canvas's top `width` by `height` is the same
 * colour. Read through the 2D context the renderer already holds, which a
 * canvas hands back again; false for one that has none to read.
 */
function oneColour(canvas: PictureCanvas, width: number, height: number): boolean {
  const context = (
    canvas as {
      getContext?: (kind: '2d') => { getImageData(x: number, y: number, w: number, h: number): ImageData } | null;
    }
  ).getContext?.('2d');
  if (context === null || context === undefined || width < 1 || height < 1) {
    return false;
  }
  let pixels: Uint32Array;
  try {
    const data = context.getImageData(0, 0, width, height).data;
    pixels = new Uint32Array(data.buffer, data.byteOffset, data.byteLength / 4);
  } catch {
    return false;
  }
  const first = pixels[0];
  for (let at = 1; at < pixels.length; at++) {
    if (pixels[at] !== first) return false;
  }
  return true;
}

function sleep(ms: number): Promise<void> {
  return new Promise(resolve => setTimeout(resolve, Math.max(0, ms)));
}

/** Lets the thread's other tasks run, then goes on: no timer, so no 4 ms clamp on a long run of them. */
function yieldTask(): Promise<void> {
  return new Promise(resolve => {
    const channel = new MessageChannel();
    channel.port1.onmessage = () => {
      channel.port1.close();
      resolve();
    };
    channel.port2.postMessage(null);
  });
}

/**
 * Waits for the next picture to land, then up to 16 ms more while others
 * are still on their way, so one frame paints several. Never past `deadline`.
 */
async function picturesLanded(deadline: number): Promise<void> {
  await Promise.race([nextMediaLoad(), sleep(deadline - Date.now())]);
  const until = Math.min(deadline, Date.now() + 16);
  while (mediaLoadsInFlight() > 0 && Date.now() < until) {
    await Promise.race([nextMediaLoad(), sleep(until - Date.now())]);
  }
}

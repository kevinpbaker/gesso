import { combineLatest, distinctUntilChanged, isObservable, of, type Observable } from 'rxjs';

import { UiEnvironmentKeys } from '../environment/UiEnvironmentKeys';
import type { Reactive } from '../composition/UiElementProps';
import type { UiColorValue } from '../properties/UiPropertyValues';
import { resolveColorValue } from '../properties/UiThemeColor';
import type { UiImage } from '../properties/UiImage';
import type { ImageResolver } from '../rendering/ImageResolver';
import { FetchTimeoutError } from '../rendering/FetchQueue';
import { loadedSvgDrawing, loadSvgDrawing, type SvgDrawing } from '../rendering/svg/loadSvgDrawing';
import type { SvgFit } from '../rendering/svg/SvgDraw';
import type { UiObjectPosition } from '../properties/UiPropertyValues';
import type { SvgDocument } from '../rendering/svg/SvgDocument';
import { isSvgSource, type SvgResolver } from '../rendering/svg/SvgResolver';
import type { IconRasterizer, IconSpec } from '../rendering/IconRasterizer';
import type { UiNode } from '../graph/UiNode';
import { defineModifier } from './UiModifier';
import type { UiModifierHost } from './UiModifierHost';

/**
 * A value or an Observable of one, as one Observable. The media
 * modifiers take their arguments this way so an `Image` whose `src` is
 * bound to a cell follows it, rather than reading it once at attach.
 */
function follow<T>(value: Reactive<T>): Observable<T> {
  return isObservable(value) ? (value as Observable<T>) : of(value);
}

/** Pictures this thread's media modifiers are fetching or decoding now. */
let inFlight = 0;

/**
 * How many pictures the media modifiers in this thread are still
 * fetching or decoding: an `Image`'s bitmap or its SVG.
 *
 * A tree waiting on a picture asks for no frames while it waits, so a
 * caller that judges a tree finished by its quiet (`renderFrame`, which
 * draws a mock once, off screen) would draw it without the picture.
 * This is the other half of finished: nothing still on its way.
 */
export function mediaLoadsInFlight(): number {
  return inFlight;
}

/** The nodes whose picture this thread's media modifiers are fetching or decoding now. */
const loadingNodes = new Set<UiNode>();

/**
 * The nodes whose picture the media modifiers in this thread are still
 * fetching or decoding: an \`Image\`'s bitmap or its SVG. A kept picture
 * of a subtree holding one is not the subtree as it will be once it
 * lands (see \`UiPictureState\`).
 */
export function mediaLoadingNodes(): ReadonlySet<UiNode> {
  return loadingNodes;
}

/** The source each loading node is fetching or decoding now. */
const loadingSources = new Map<UiNode, string>();

/**
 * The picture or SVG file a node's media modifier is fetching or
 * decoding now, or undefined when it has none on its way: what a caller
 * that drew without it (`renderFrame`) names.
 */
export function mediaLoadingSource(node: UiNode): string | undefined {
  return loadingSources.get(node);
}

/** Pictures this thread's media modifiers have finished loading, either way, since it started. */
let settled = 0;

/**
 * How many pictures the media modifiers in this thread have finished
 * fetching or decoding, landed or failed, since it started: only ever
 * grows. A caller waiting on pictures (`renderFrame`) reads it for
 * progress: a thread whose loads still land is busy, not stuck, however
 * long its own picture takes.
 */
export function mediaLoadsSettled(): number {
  return settled;
}

/** Who waits for the next load in this thread to settle. */
let landWaiters: (() => void)[] = [];

/**
 * Settles when the next picture in this thread lands or fails, so a
 * caller waiting on pictures (`renderFrame` in a worker) wakes for it
 * rather than spin or sleep a fixed time.
 */
export function nextMediaLoad(): Promise<void> {
  return new Promise(resolve => landWaiters.push(resolve));
}

/** One load settled, either way: counted out, and who waits for one woken. */
function settle(): void {
  inFlight--;
  settled++;
  const waiters = landWaiters;
  landWaiters = [];
  waiters.forEach(wake => wake());
}

/** Counts a load from its start until it settles, either way. */
function counted<T>(loading: Promise<T>): Promise<T> {
  inFlight++;
  loading.then(settle, settle);
  return loading;
}

/**
 * Counts a load that is not a picture's, a video's first frame
 * (video.ts), as on its way for `node`, from `source`, until the
 * function it returns is called: as a picture is, what a caller that
 * judges a tree finished by its quiet (\`renderFrame\`) waits for, and
 * names if it gives up. Called twice, it counts out once.
 */
export function trackMediaLoad(node: UiNode, source: string): () => void {
  inFlight++;
  loadingNodes.add(node);
  loadingSources.set(node, source);
  let open = true;
  return () => {
    if (!open) {
      return;
    }
    open = false;
    if (loadingSources.get(node) === source) {
      loadingNodes.delete(node);
      loadingSources.delete(node);
    }
    settle();
  };
}

/** One url, or several to try in order until one resolves. */
export type ImageSources = string | readonly string[];

export interface ImageSourceArgs {
  readonly resolver: ImageResolver;
  /**
   * The url to resolve, or a list of them tried in order: the same
   * picture on several mirrors, say. An Observable is followed, and each
   * new value replaces the last.
   */
  readonly source: Reactive<ImageSources>;
  /**
   * Where an SVG source is read, since the platform decoder refuses
   * one. Given, an `.svg` or `data:image/svg+xml` source is drawn as
   * vectors through the node's `paint`, fitted by its `objectFit`;
   * without it, an SVG source is decoded like any other and fails.
   */
  readonly vectors?: SvgResolver;
  readonly onState?: (state: 'loading' | 'loaded' | 'failed', error?: unknown) => void;
  /**
   * Whether a picture that failed for want of an answer (it timed out,
   * or the server could not be reached) is tried again later: after
   * 5 s, then twice as long each time up to a minute, for as long as
   * the node is attached. Until then the node keeps `srcFailed` and
   * `onState` has said `failed`; each try says `loading` again. A
   * picture the server answered with an error, or one that would not
   * decode, is not tried again. True by default.
   */
  readonly retry?: boolean;
}

/** The first wait before a picture that got no answer is tried again. */
const RETRY_FIRST_MS = 5_000;
/** The longest wait between tries. */
const RETRY_LONGEST_MS = 60_000;

/**
 * Resolves a source to a bitmap and writes it onto the node's `image`.
 *
 * The source may be an Observable. Each distinct url it emits releases
 * the one before and starts a new load, so an `Image` bound to a cell
 * shows whatever the cell says rather than what it said when the node
 * was built. A load that has been superseded is dropped when it
 * arrives, never written.
 */
export const imageSource = defineModifier<ImageSourceArgs>({
  name: 'imageSource',
  attach(host, args) {
    let release: (() => void) | null = null;
    const subscription = follow(args.source)
      .pipe(distinctUntilChanged(sameSources))
      .subscribe(source => {
        release?.();
        release = load(host, args, sourceList(source));
      });
    host.own(() => {
      subscription.unsubscribe();
      release?.();
      release = null;
    });
  }
  // No `update`: a changed args object is a detach and an attach, which
  // is right, because the resolver or the whole source stream changed.
  // A changed *url* inside the stream is handled above.
});

/**
 * Starts loading the first candidate, falling through to the next when
 * one fails, and returns what undoes it: the in-flight result is
 * dropped and whichever source is held is released. A failed candidate
 * holds nothing, because the resolver does not cache failures.
 */
function load(host: UiModifierHost, args: ImageSourceArgs, sources: readonly string[]): () => void {
  let live = true;
  let held: string | null = null;
  /** Stops following the held source's box, and takes back its on-screen vote. */
  let unwatch: (() => void) | null = null;
  let retryTimer: ReturnType<typeof setTimeout> | null = null;
  let retryWait = RETRY_FIRST_MS;
  const node = host.node;
  // Before the property writes that land it, so a picture is never told current on the frame it lands in.
  const landed = () => {
    loadingNodes.delete(node);
    loadingSources.delete(node);
  };
  const shown = (source: string, set: () => void) => {
    landed();
    set();
    host.set('src', source);
    host.clear('srcFailed');
    args.onState?.('loaded');
  };
  loadingNodes.add(node);
  args.onState?.('loading');
  host.clear('image');
  host.clear('paint');
  host.clear('src');
  host.clear('srcFailed');
  let failures: string[] = [];
  let worthRetrying = false;
  const attempt = (index: number, lastError: unknown): void => {
    if (!live) {
      return;
    }
    if (index > 0 && sources[index - 1] !== undefined) {
      failures.push(failureOf(sources[index - 1]!, lastError));
      worthRetrying ||= noAnswer(lastError);
    }
    const source = sources[index];
    if (source !== undefined) {
      loadingSources.set(node, source);
    }
    if (source === undefined) {
      landed();
      const retrying = worthRetrying && args.retry !== false && sources.length > 0;
      if (failures.length > 0) {
        const next = retrying ? `; trying again in ${Math.round(retryWait / 1000)} s` : '';
        host.set('srcFailed', failures.join('; ') + next);
      }
      args.onState?.('failed', lastError ?? new Error('No image source was given.'));
      if (retrying) {
        retryTimer = setTimeout(() => {
          retryTimer = null;
          if (!live) {
            return;
          }
          retryWait = Math.min(retryWait * 2, RETRY_LONGEST_MS);
          failures = [];
          worthRetrying = false;
          loadingNodes.add(node);
          args.onState?.('loading');
          // `srcFailed` stays until a try lands: the picture is still not there.
          attempt(0, undefined);
        }, retryWait);
      }
      return;
    }
    if (args.vectors !== undefined && isSvgSource(source)) {
      drawVector(
        host,
        args,
        args.vectors,
        source,
        () => live,
        error => attempt(index + 1, error),
        landed
      );
      return;
    }
    held = source;
    // Already decoded: on the node in this frame, so a picture the
    // cache holds never paints as its placeholder first. Matters most
    // under a shared-element morph, where that placeholder would be a
    // blank tile where the same picture stood a frame ago.
    const ready = args.resolver.peek?.(source) ?? null;
    if (ready !== null) {
      shown(source, () => host.set('image', ready));
      return;
    }
    const loading = counted(args.resolver.resolve(source));
    unwatch = watchOnScreen(host, args.resolver, source);
    loading
      .then((bitmap: UiImage) => {
        if (!live) {
          return;
        }
        unwatch?.();
        unwatch = null;
        shown(source, () => host.set('image', bitmap));
      })
      .catch((error: unknown) => {
        if (!live) {
          return;
        }
        unwatch?.();
        unwatch = null;
        if (held === source) {
          held = null;
        }
        attempt(index + 1, error);
      });
  };
  attempt(0, undefined);
  return () => {
    live = false;
    landed();
    if (retryTimer !== null) {
      clearTimeout(retryTimer);
      retryTimer = null;
    }
    unwatch?.();
    unwatch = null;
    if (held !== null) {
      args.resolver.release(held);
      held = null;
    }
  };
}

/**
 * Tells the resolver whether the node is on screen while its picture is
 * on its way, so what a reader can see is fetched first. Only while it
 * is on its way: every layout listener is a box read on every frame of
 * a scroll, and a screen of pictures that have landed needs none.
 *
 * No measurement yet (before the first layout, or a headless graph) and
 * a box laid out to nothing say neither: the picture keeps the place it
 * was queued in. Returns what stops it and takes the vote back.
 */
function watchOnScreen(host: UiModifierHost, resolver: ImageResolver, source: string): (() => void) | null {
  if (resolver.prioritize === undefined) {
    return null;
  }
  let visible = false;
  const check = (): void => {
    const box = host.layoutBox();
    const viewport = host.viewportBox();
    if (box === null || viewport === null || box.width <= 0 || box.height <= 0) {
      return;
    }
    const now =
      box.x < viewport.x + viewport.width &&
      box.x + box.width > viewport.x &&
      box.y < viewport.y + viewport.height &&
      box.y + box.height > viewport.y;
    if (now !== visible) {
      visible = now;
      resolver.prioritize?.(source, now);
    }
  };
  const stop = host.onLayout(check);
  check();
  return () => {
    stop();
    if (visible) {
      visible = false;
      resolver.prioritize?.(source, false);
    }
  };
}

/**
 * Whether a load failed for want of an answer, which a later try may
 * get: it timed out, or the request never reached a server (`fetch`
 * rejects with a `TypeError` for that). Not a 404, nor a file that
 * would not decode: trying those again gets the same answer.
 */
function noAnswer(error: unknown): boolean {
  return error instanceof FetchTimeoutError || error instanceof TypeError;
}

/** SVG sources already warned about, so a file shown in every row says what it lacks once. */
const warnedSvg = new Set<string>();

/**
 * An SVG source, read and set as the node's `paint`: vectors, drawn at
 * whatever size the node is laid out at, with `currentColor` the
 * node's inherited text colour. Nothing is held, because a read file
 * holds no pixels to release. What reads and paints it loads with the
 * first one (`loadSvgDrawing`).
 */
function drawVector(
  host: UiModifierHost,
  args: ImageSourceArgs,
  vectors: SvgResolver,
  source: string,
  live: () => boolean,
  fail: (error: unknown) => void,
  landed: () => void
): void {
  const show = (document: SvgDocument, { svgPaint }: SvgDrawing): void => {
    landed();
    const fit = (host.node.getProperty('objectFit') as SvgFit | undefined) ?? 'contain';
    const position = host.node.getProperty('objectPosition') as UiObjectPosition | undefined;
    host.set('paint', svgPaint(document, position === undefined ? { fit } : { fit, position }));
    host.set('src', source);
    host.clear('srcFailed');
    if (document.unsupported.length > 0 && !warnedSvg.has(source)) {
      warnedSvg.add(source);
      console.warn(
        `[gesso] ${source.slice(0, 80)} uses ${document.unsupported.join(', ')}, which Gesso does not draw yet; ` +
          'the rest of it is drawn.'
      );
    }
    args.onState?.('loaded');
  };
  const drawing = loadedSvgDrawing();
  const ready = drawing === null ? null : (vectors.peek?.(source) ?? null);
  if (drawing !== null && ready !== null) {
    show(ready, drawing);
    return;
  }
  counted(Promise.all([vectors.resolve(source), loadSvgDrawing()])).then(
    ([document, loaded]) => {
      if (live()) {
        show(document, loaded);
      }
    },
    (error: unknown) => {
      if (live()) {
        fail(error);
      }
    }
  );
}

function sameSources(a: ImageSources | null | undefined, b: ImageSources | null | undefined): boolean {
  if (typeof a === 'string' || typeof b === 'string' || a == null || b == null) {
    return a === b;
  }
  return a.length === b.length && a.every((url, index) => url === b[index]);
}

/**
 * The urls worth trying, in order.
 *
 * A source can arrive empty even though its type says it cannot: an
 * `Image` whose `src` input was never given, or a binding that has not
 * emitted a real url yet, hands the modifier `undefined`, and indexing
 * into that threw from inside the subscription. Nothing to try is an
 * empty list, which draws nothing and reports the load failed, as a
 * list whose every url failed does.
 */
function sourceList(source: ImageSources | null | undefined): readonly string[] {
  if (typeof source === 'string') {
    return source.length > 0 ? [source] : [];
  }
  if (source == null) {
    return [];
  }
  return source.filter(url => typeof url === 'string' && url.length > 0);
}

export interface IconSourceArgs {
  readonly rasterizer: IconRasterizer;
  readonly path: Reactive<string>;
  readonly viewBox: Reactive<number>;
  readonly size: Reactive<number>;
  /** A palette name or a literal; resolved against the theme the node inherits. */
  readonly color: Reactive<UiColorValue>;
  readonly style: Reactive<'fill' | 'stroke'>;
  readonly strokeWidth: Reactive<number>;
  /** How a filled path decides what is inside it; see `IconSpec.fillRule`. */
  readonly fillRule?: Reactive<'nonzero' | 'evenodd' | undefined>;
}

/**
 * Rasterises an icon path and writes it onto the node's `image`.
 *
 * The colour is the interesting part. Everything else in the library
 * names a palette entry and lets it resolve at paint, but a raster has
 * its colour baked in, so the icon has to be re-rasterised when the
 * theme under it changes. That is what `host.environment` and
 * `host.onEnvironment` — the half that had no consumer until now —
 * are for: the modifier reads the theme
 * the node inherits, and re-reads it when a provider above swaps it,
 * so an icon inside a card that turns dark turns with it.
 */
export const iconSource = defineModifier<IconSourceArgs>({
  name: 'iconSource',
  attach(host, args) {
    let current: IconSpec | null = null;
    let generation = 0;
    /** The arguments as last seen; each is followed, so a bound path or colour redraws the glyph. */
    let seen: {
      path: string;
      viewBox: number;
      size: number;
      color: UiColorValue;
      style: 'fill' | 'stroke';
      strokeWidth: number;
      fillRule: 'nonzero' | 'evenodd' | undefined;
    } | null = null;

    const render = (): void => {
      if (seen === null) {
        return;
      }
      const theme = host.environment(UiEnvironmentKeys.theme);
      const color = resolveColorValue(host.node, seen.color) ?? theme.colors.text;
      const spec: IconSpec = {
        path: seen.path,
        viewBox: seen.viewBox,
        size: seen.size,
        color,
        style: seen.style,
        strokeWidth: seen.strokeWidth,
        fillRule: seen.fillRule,
        scale: args.rasterizer.pixelScale
      };
      if (current !== null && sameSpec(current, spec)) {
        return;
      }
      const previous = current;
      current = spec;
      const mine = ++generation;
      args.rasterizer
        .raster(spec)
        .then(bitmap => {
          if (generation === mine) {
            host.set('image', bitmap);
          }
        })
        .catch(() => {
          if (generation === mine) {
            host.clear('image');
          }
        });
      if (previous !== null) {
        args.rasterizer.release(previous);
      }
    };

    const subscription = combineLatest([
      follow(args.path),
      follow(args.viewBox),
      follow(args.size),
      follow(args.color),
      follow(args.style),
      follow(args.strokeWidth),
      follow(args.fillRule ?? undefined)
    ]).subscribe(([path, viewBox, size, color, style, strokeWidth, fillRule]) => {
      seen = { path, viewBox, size, color, style, strokeWidth, fillRule };
      render();
    });
    host.onEnvironment(render);
    // A raster is baked at a pixel ratio, as it is in a colour, so a
    // window moved to a screen with another ratio asks again.
    const stopScale = args.rasterizer.onScaleChange(render);
    host.own(() => {
      subscription.unsubscribe();
      stopScale();
      generation++;
      if (current !== null) {
        args.rasterizer.release(current);
        current = null;
      }
    });
  }
});

function sameSpec(a: IconSpec, b: IconSpec): boolean {
  return (
    a.path === b.path &&
    a.viewBox === b.viewBox &&
    a.size === b.size &&
    a.style === b.style &&
    a.strokeWidth === b.strokeWidth &&
    a.scale === b.scale &&
    (a.fillRule ?? 'nonzero') === (b.fillRule ?? 'nonzero') &&
    a.color.r === b.color.r &&
    a.color.g === b.color.g &&
    a.color.b === b.color.b &&
    a.color.a === b.color.a
  );
}

/** A source that did not load, and why, as `srcFailed` says it. */
function failureOf(source: string, error: unknown): string {
  const why = error instanceof Error ? error.message : String(error);
  const said = source.startsWith('data:') ? `inline ${source.slice(5, Math.max(5, source.search(/[;,]/)))}` : source;
  return why.includes(source) ? why : `${said}: ${why}`;
}

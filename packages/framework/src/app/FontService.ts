import { type EditingLookFace } from 'gesso-core';
import {
  bumpFontStack,
  registerFontStack,
  slowTaskWatching,
  tabularFamilyName,
  type DeclaredFace
} from 'gesso-core/internal';

/**
 * One face of a family: where its bytes come from and what it covers.
 * The descriptors are CSS `@font-face` descriptors, in their CSS forms
 * (`weight: '100 900'` for a variable face).
 */
export interface FontFaceDeclaration {
  /** A URL the worker can fetch, or the bytes themselves. */
  source: string | ArrayBuffer;
  weight?: string | number;
  style?: 'normal' | 'italic' | 'oblique';
  stretch?: string;
  unicodeRange?: string;
  display?: 'auto' | 'block' | 'swap' | 'fallback' | 'optional';
  /**
   * How far the face reaches above the baseline, as CSS
   * `ascent-override` gives it (`'140.4%'` of the font size): the line
   * is laid out and the text placed in it as if the font said so. For a
   * build of a font whose vertical metrics differ from the file the
   * application has: an Adobe Fonts kit's Anton reaches 140.4% above,
   * Google's 117.65%. Default: the font's own.
   */
  ascentOverride?: string;
  /** How far the face reaches below the baseline, as CSS `descent-override` gives it (`'32.6%'`). Default: the font's own. */
  descentOverride?: string;
  /**
   * The space the face puts between lines, as CSS `line-gap-override`
   * gives it (`'10%'`): only text with `lineHeight: 'normal'` adds it.
   * A canvas cannot read a font's own gap, so a face with one declares
   * it (Google's Poppins has 10%). Default: 0.
   */
  lineGapOverride?: string;
}

/**
 * A family an application declares: its faces, and the families tried
 * for glyphs it lacks and drawn with until its files arrive.
 */
export interface FontFamilyDeclaration {
  /** The name text sets it by: `fontFamily: 'Inter'`. */
  family: string;
  /**
   * The name its faces are added to the thread's font set under, where
   * it is not `family`. CSS matches family names whatever their case, so
   * a family `poppins` (an Adobe Fonts kit's) declared beside a
   * `Poppins` of other files would draw in either's faces; under a name
   * of their own (`'poppins kit'`), `poppins` draws in its faces and
   * `Poppins` in its. Text still names `family`. Default: `family`.
   */
  faceFamily?: string;
  faces: readonly FontFaceDeclaration[];
  /** Default `['sans-serif']`. */
  fallback?: readonly string[];
}

/** Where a family stands: `loading` until every face settled, then `loaded`, or `error` if any face failed. */
export type FontFamilyStatus = 'undeclared' | 'unavailable' | 'loading' | 'loaded' | 'error';

/** The part of a `FontFace` this service uses; a test passes a double. */
export interface FontFaceLike {
  readonly family: string;
  load(): Promise<unknown>;
}

/** The part of the platform this service needs: a font set to add faces to, and a way to make one. */
export interface FontHost {
  /** `self.fonts` in a worker, `document.fonts` in a window; undefined where there is neither. */
  readonly fonts: { add(face: FontFaceLike): unknown } | undefined;
  createFace(family: string, source: string | ArrayBuffer, descriptors: FontFaceDescriptors): FontFaceLike;
}

/**
 * Loads an application's declared fonts into the thread that draws.
 *
 * A web font used by the DOM is loaded by the document, and a worker
 * shares none of it: the render worker has its own `FontFaceSet`, and a
 * canvas in it draws with a fallback until a face is added there. This
 * service is where that happens. It creates a `FontFace` per declared
 * face, adds it to the thread's set, and tells the runtime as each one
 * arrives so that every measurement made with the fallback is thrown
 * away and the tree is laid out again in the face that was meant.
 *
 * The fallback stack is registered with `gesso-core` at declaration,
 * before any face loads, so text names the family alone and draws in
 * the fallback meanwhile, as `font-display: swap` would. When a face
 * arrives the stack is bumped, which changes every font string built
 * from it: Chrome keeps a worker's resolution of a font string for
 * good, so only a string it has never seen picks the new face up.
 *
 * Faces are shared across runtimes on a thread, as the font set they
 * live in is: a face created once for a URL is reused by the next
 * runtime that declares it, and disposing a runtime never removes a
 * face, because another runtime in the same worker may be drawing with
 * it. Injected like any other runtime service, so a component can ask
 * `statusOf(family)` and hold its text until the face is in.
 */
export class FontService {
  private readonly statuses = new Map<string, FontFamilyStatus>();
  private readonly pending = new Map<string, number>();
  private readonly failed = new Set<string>();
  private readonly batches: Promise<void>[] = [];
  private listener: ((family: string) => void) | null = null;
  /** A family with faces still out, waiting at most `FACE_WAIT_MS` for them before it is told anyway. */
  private readonly waiting = new Map<string, ReturnType<typeof setTimeout>>();
  private disposed = false;

  /**
   * Declares families and starts loading their faces. Called by the
   * runtime with what `useFonts` was given; may be called again later
   * for more.
   */
  declare(families: readonly FontFamilyDeclaration[], host: FontHost = platformFontHost()): void {
    // A task of its own for the slow-task report, or part of the one it is called in: a startup that declares
    // hundreds of faces parses each on this thread, and the report names the families that took it.
    const watch = slowTaskWatching.watch;
    watch?.beginTask('fonts');
    try {
      this.declareFamilies(families, host);
    } finally {
      watch?.endTask();
    }
  }

  /** Every family declared here, in order: what a picture worker declares too (`PictureChannel`). */
  readonly declared: FontFamilyDeclaration[] = [];

  private declareFamilies(families: readonly FontFamilyDeclaration[], host: FontHost): void {
    this.declared.push(...families);
    const loads: Promise<void>[] = [];
    for (const declaration of families) {
      const { family, faces } = declaration;
      const faceFamily = declaration.faceFamily ?? family;
      registerFontStack(family, declaration.fallback ?? ['sans-serif'], {
        requestTabular: host.fonts === undefined ? undefined : () => this.loadTabular(family, faceFamily, faces, host),
        faces: faces.map(declaredFace),
        faceFamily
      });
      if (host.fonts === undefined) {
        this.statuses.set(declaration.family, 'unavailable');
        continue;
      }
      this.statuses.set(declaration.family, 'loading');
      this.pending.set(declaration.family, (this.pending.get(declaration.family) ?? 0) + declaration.faces.length);
      if (declaration.faces.length === 0) {
        this.settle(declaration.family);
      }
      for (const face of declaration.faces) {
        loads.push(this.loadFace(declaration.family, faceFamily, face, host));
      }
    }
    this.batches.push(Promise.all(loads).then(() => undefined));
  }

  /** Resolves once every declared face has loaded or failed. */
  get ready(): Promise<void> {
    return Promise.all(this.batches).then(() => undefined);
  }

  statusOf(family: string): FontFamilyStatus {
    return this.statuses.get(family) ?? 'undeclared';
  }

  get families(): readonly string[] {
    return [...this.statuses.keys()];
  }

  /**
   * The declared faces of a family, for the page to draw the same text
   * in: under the names this thread has them by, each behind `prefix`,
   * so that they take no name from the page's own fonts.
   */
  facesOf(family: string, tabular: boolean, prefix: string): EditingLookFace[] {
    return this.declared
      .filter(declaration => declaration.family === family)
      .flatMap(({ faceFamily = family, faces }) =>
        faces.flatMap(face => {
          const source =
            typeof face.source === 'string' ? new URL(face.source, globalThis.location?.href).href : face.source;
          const descriptors = descriptorsOf(face) as Record<string, string>;
          const own = { family: `${prefix}${faceFamily}`, source, descriptors };
          return tabular
            ? [
                own,
                {
                  family: `${prefix}${tabularFamilyName(faceFamily)}`,
                  source,
                  descriptors: { ...descriptors, featureSettings: TABULAR_FEATURES }
                }
              ]
            : [own];
        })
      );
  }

  /**
   * Called with a family once its faces have all finished loading or
   * failing, or `FACE_WAIT_MS` after the first of them did, whichever
   * is sooner. See `FACE_WAIT_MS` for why not once per face.
   */
  setListener(listener: ((family: string) => void) | null): void {
    this.listener = listener;
  }

  /** Stops notifying. The faces stay in the thread's font set for whoever else draws with them. */
  dispose(): void {
    this.disposed = true;
    this.listener = null;
    for (const timer of this.waiting.values()) {
      clearTimeout(timer);
    }
    this.waiting.clear();
  }

  private async loadFace(
    family: string,
    faceFamily: string,
    declaration: FontFaceDeclaration,
    host: FontHost
  ): Promise<void> {
    try {
      const watch = slowTaskWatching.watch;
      watch?.beginSpan('font', family);
      let face: FontFaceLike;
      try {
        face = faceFor(faceFamily, declaration, host);
        host.fonts!.add(face);
      } finally {
        watch?.endSpan();
      }
      await face.load();
      // The family's font strings must change now, or a worker that
      // measured in the fallback keeps doing so; see `bumpFontStack`.
      bumpFontStack(family);
    } catch {
      this.failed.add(family);
    }
    this.settle(family);
  }

  /**
   * Makes a family's tabular twin: each declared face again, under
   * `tabularFamilyName` of its face family, with `featureSettings: '"tnum"'`. Asked
   * for by `gesso-core` the first time text sets the family with
   * `fontVariantNumeric: 'tabular-nums'`, so an application that never
   * does loads nothing more. A URL is fetched once by the browser for
   * both faces; bytes are parsed twice.
   *
   * The family's status is not touched: its own faces are what it is
   * waiting for, and a twin that fails leaves tabular text in them, as
   * a font without `tnum` would in CSS. Once every twin face settled,
   * the stack is bumped and the runtime told, as for a face of its own.
   */
  private loadTabular(family: string, faceFamily: string, faces: readonly FontFaceDeclaration[], host: FontHost): void {
    const twin = tabularFamilyName(faceFamily);
    const loads = faces.map(async declaration => {
      try {
        const face = faceFor(twin, declaration, host, TABULAR_FEATURES);
        host.fonts!.add(face);
        await face.load();
        return true;
      } catch {
        return false;
      }
    });
    this.batches.push(
      Promise.all(loads).then(loaded => {
        if (!loaded.includes(true)) {
          return;
        }
        bumpFontStack(family);
        if (!this.disposed) {
          this.listener?.(family);
        }
      })
    );
  }

  private settle(family: string): void {
    const left = (this.pending.get(family) ?? 1) - 1;
    this.pending.set(family, left);
    if (left <= 0) {
      this.statuses.set(family, this.failed.has(family) ? 'error' : 'loaded');
    }
    if (this.disposed) {
      return;
    }
    if (left <= 0) {
      const timer = this.waiting.get(family);
      if (timer !== undefined) {
        clearTimeout(timer);
        this.waiting.delete(family);
      }
      this.listener?.(family);
      return;
    }
    if (!this.waiting.has(family)) {
      this.waiting.set(
        family,
        setTimeout(() => {
          this.waiting.delete(family);
          if (!this.disposed) {
            this.listener?.(family);
          }
        }, FACE_WAIT_MS)
      );
    }
  }
}

/**
 * How long a family's first settled face waits for the rest before
 * the runtime is told.
 *
 * Each notice drops every measured width and lays the whole tree out
 * again, about 17ms for a 5,000-node page. A family is usually four
 * or so weights fetched together that land a frame or two apart, and
 * telling the runtime per face paid that cold layout per face. Waiting
 * for the family costs nothing when its faces arrive together. The
 * ceiling is for the one that does not, an italic on a slow link, so
 * it cannot hold the regular weight's text in the fallback for long.
 */
const FACE_WAIT_MS = 100;

/**
 * Faces already created on this thread, by family and URL, so two
 * runtimes declaring the same font share one `FontFace` and the set
 * is not asked to hold it twice. Faces from bytes are not shared: two
 * buffers are two fonts.
 */
const createdFaces = new Map<string, FontFaceLike>();

/** A face added to this thread's fonts from a URL. */
export interface ThreadFontFace {
  /** The name it is in the font set under. */
  readonly family: string;
  readonly source: string;
  readonly descriptors: FontFaceDescriptors;
}

/** Every face this thread draws with that came from a URL: what a file drawn in them can carry (`exportSvg`). */
export function threadFontFaces(): ThreadFontFace[] {
  return [...createdFaces.keys()].map(key => {
    const [family, source, descriptors] = key.split('\0') as [string, string, string];
    return { family, source, descriptors: JSON.parse(descriptors) as FontFaceDescriptors };
  });
}

/** The feature a tabular twin turns on: CSS `font-variant-numeric: tabular-nums`. */
const TABULAR_FEATURES = '"tnum"';

function faceFor(
  family: string,
  declaration: FontFaceDeclaration,
  host: FontHost,
  featureSettings?: string
): FontFaceLike {
  const descriptors = descriptorsOf(declaration);
  if (featureSettings !== undefined) {
    descriptors.featureSettings = featureSettings;
  }
  if (typeof declaration.source !== 'string') {
    return host.createFace(family, declaration.source, descriptors);
  }
  const key = `${family}\0${declaration.source}\0${JSON.stringify(descriptors)}`;
  let face = createdFaces.get(key);
  if (face === undefined) {
    face = host.createFace(family, `url(${JSON.stringify(declaration.source)})`, descriptors);
    createdFaces.set(key, face);
  }
  return face;
}

function descriptorsOf(declaration: FontFaceDeclaration): FontFaceDescriptors {
  const descriptors: FontFaceDescriptors = {};
  if (declaration.weight !== undefined) {
    descriptors.weight = String(declaration.weight);
  }
  if (declaration.style !== undefined) {
    descriptors.style = declaration.style;
  }
  if (declaration.stretch !== undefined) {
    descriptors.stretch = declaration.stretch;
  }
  if (declaration.unicodeRange !== undefined) {
    descriptors.unicodeRange = declaration.unicodeRange;
  }
  if (declaration.display !== undefined) {
    descriptors.display = declaration.display;
  }
  // Chrome lays out in these too, so its canvas measures what the runtime lays out in; WebKit's does not, and the
  // runtime reads them itself (`declaredFontMetrics` in gesso-core).
  if (declaration.ascentOverride !== undefined) {
    descriptors.ascentOverride = declaration.ascentOverride;
  }
  if (declaration.descentOverride !== undefined) {
    descriptors.descentOverride = declaration.descentOverride;
  }
  if (declaration.lineGapOverride !== undefined) {
    descriptors.lineGapOverride = declaration.lineGapOverride;
  }
  return descriptors;
}

/** A CSS percentage as a fraction, `'140.4%'` as 1.404; undefined for `normal` or anything else. */
function percentOf(value: string | undefined): number | undefined {
  const match = value === undefined ? null : /^\s*(\d+(?:\.\d+)?)%\s*$/.exec(value);
  return match === null ? undefined : Number(match[1]) / 100;
}

/** A CSS font weight descriptor as a range: `400` as [400, 400], `'100 900'` as [100, 900], `bold` as [700, 700]. */
function weightRange(weight: string | number | undefined): [number, number] {
  if (typeof weight === 'number') {
    return [weight, weight];
  }
  const parts = (weight ?? 'normal')
    .trim()
    .split(/\s+/)
    .map(part => (part === 'bold' ? 700 : part === 'normal' ? 400 : Number(part)));
  const [low = 400, high = low] = parts.every(Number.isFinite) ? parts : [400];
  return [Math.min(low, high), Math.max(low, high)];
}

/** A declared face as gesso-core looks its line metrics up. */
function declaredFace(declaration: FontFaceDeclaration): DeclaredFace {
  const ascent = percentOf(declaration.ascentOverride);
  const descent = percentOf(declaration.descentOverride);
  const lineGap = percentOf(declaration.lineGapOverride);
  return {
    weight: weightRange(declaration.weight),
    style: declaration.style ?? 'normal',
    ...(ascent === undefined ? {} : { ascent }),
    ...(descent === undefined ? {} : { descent }),
    ...(lineGap === undefined ? {} : { lineGap })
  };
}

/** The thread's own font set and `FontFace`, where it has them. */
export function platformFontHost(): FontHost {
  const scope = globalThis as {
    fonts?: FontFaceSet;
    document?: { fonts?: FontFaceSet };
    FontFace?: typeof FontFace;
  };
  const fonts = scope.fonts ?? scope.document?.fonts;
  return {
    fonts: fonts !== undefined && typeof scope.FontFace === 'function' ? fonts : undefined,
    createFace: (family, source, descriptors) => new scope.FontFace!(family, source, descriptors)
  };
}

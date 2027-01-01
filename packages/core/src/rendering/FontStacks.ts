/**
 * The fallback stack behind a declared font family.
 *
 * An application declares a family once, with the families to try for
 * glyphs it lacks and to draw with until its file arrives
 * (`renderRoot(App).useFonts(...)` in the framework). Text then names
 * the family alone, `fontFamily: 'Inter'`, and every font string the
 * runtime builds, for measuring and for drawing, on either renderer,
 * carries the whole stack: `Inter, system-ui, sans-serif`. That is the
 * one place a family name becomes a CSS font-family list, so a
 * measurement and the glyphs drawn from it can never disagree about
 * which fonts they meant.
 *
 * A module-level registry, like the platform's own `FontFaceSet`: fonts
 * are a fact about the thread, not about one runtime, and two runtimes
 * in one worker (the playground has several) see the same faces.
 * A family nobody declared, or not yet, falls back to sans-serif, as a
 * declared one does unless it says otherwise: named alone, a canvas
 * draws it in its own default, a serif. A string that is already a
 * list, `'Georgia, serif'`, and a generic family pass through unchanged.
 */
interface FontStack {
  readonly families: readonly string[];
  /** How many times a face of this family has arrived; see `bumpFontStack`. */
  generation: number;
  /** The list as last built, so a measure does not rebuild it. */
  list: string;
  /** The list with the tabular twin in front; undefined where no twin can be made. */
  tabularList: string | undefined;
  /** Makes the twin's faces; cleared once called, so it runs once per declaration. */
  requestTabular: (() => void) | undefined;
  /** The family's faces, for the line metrics a face declares (`declaredFontMetrics`). */
  readonly faces: readonly DeclaredFace[];
  /** The tabular twin's name in a font list; undefined where no twin can be made. */
  readonly twin: string | undefined;
}

/**
 * A declared face as line metrics are looked up: the weights and style
 * it covers, and the ascent and descent it declares, each a fraction of
 * the font size, as CSS `ascent-override` and `descent-override` give
 * them (`1.404` for `140.4%`). A metric it does not declare is the
 * font's own, as the platform measures it.
 */
export interface DeclaredFace {
  /** `[400, 400]` for a static face, `[100, 900]` for a variable one. */
  readonly weight: readonly [number, number];
  readonly style: 'normal' | 'italic' | 'oblique';
  readonly ascent?: number;
  readonly descent?: number;
  /** As CSS `line-gap-override`, a fraction of the size: what a `normal` line adds between lines. */
  readonly lineGap?: number;
}

/** What a declaration can do beyond naming its fallback. */
export interface FontStackOptions {
  /**
   * Makes the family's tabular twin: its faces again, under
   * `tabularFamilyName(family)`, with the `tnum` feature on. Called
   * once, the first time text asks for the family with
   * `fontVariantNumeric: 'tabular-nums'`; a family declared without it
   * has no twin, and its tabular text is drawn in its own faces.
   */
  readonly requestTabular?: () => void;
  /**
   * The family's faces, each with the line metrics it declares, if any
   * (`declaredFontMetrics`). Default: none, and every line is laid out
   * in the metrics the platform measures.
   */
  readonly faces?: readonly DeclaredFace[];
  /**
   * The name the family's faces are in the font set under, where it is
   * not the family's own: first in its list, in place of the family, and
   * its tabular twin's named from it. For a family whose name another
   * family has in another case (`poppins` beside `Poppins`), which CSS
   * would match to either's faces. Default: the family.
   */
  readonly faceFamily?: string;
}

const stacks = new Map<string, FontStack>();

/** A font list, or a generic family that already ends one: nothing goes behind it. */
const AS_GIVEN = /,|^((sans-)?serif|(ui-)?monospace|system-ui|)$/;

/** Writes a stack's lists, each new once a face has arrived (`bumpFontStack`). */
function writeLists(stack: FontStack): void {
  const reload = stack.generation > 0 ? `, gesso-reload-${stack.generation}` : '';
  stack.list = stack.families.join(', ') + reload;
  if (stack.twin !== undefined) {
    stack.tabularList = `${stack.twin}, ${stack.list}`;
  }
}

/** Declares the families tried after `family`, in order. */
export function registerFontStack(family: string, fallback: readonly string[], options: FontStackOptions = {}): void {
  const faceFamily = options.faceFamily ?? family;
  const stack: FontStack = {
    families: [faceFamily, ...fallback].map(cssFamilyName),
    generation: 0,
    list: '',
    tabularList: undefined,
    requestTabular: options.requestTabular,
    faces: options.faces ?? [],
    twin: options.requestTabular && cssFamilyName(tabularFamilyName(faceFamily))
  };
  writeLists(stack);
  stacks.set(family, stack);
}

/** A CSS font weight as a number: `bold` is 700, anything unread 400. */
function weightNumber(weight: string | number | undefined): number {
  const read = /^bold/.test(String(weight)) ? 700 : weight === 'lighter' ? 100 : parseFloat(String(weight));
  return Number.isFinite(read) ? read : 400;
}

/**
 * The face of these that CSS picks for a weight (CSS Fonts 4, font
 * matching): one that covers it; else, for 400 to 500, the nearest
 * heavier up to 500, then the nearest lighter, then the nearest heavier;
 * below 400 the nearest lighter, then heavier; above 500 the nearest
 * heavier, then lighter.
 */
function faceForWeight(faces: readonly DeclaredFace[], weight: number): DeclaredFace | undefined {
  const lighter = faces.filter(face => face.weight[1] < weight).sort((a, b) => b.weight[1] - a.weight[1]);
  const heavier = faces.filter(face => face.weight[0] > weight).sort((a, b) => a.weight[0] - b.weight[0]);
  return (
    faces.find(face => face.weight[0] <= weight && weight <= face.weight[1]) ??
    (weight < 400
      ? [...lighter, ...heavier]
      : [...heavier.filter(face => weight > 500 || face.weight[0] <= 500), ...lighter, ...heavier])[0]
  );
}

/** The styles CSS tries for a style, in order. */
const STYLE_ORDER: Readonly<Record<DeclaredFace['style'], readonly DeclaredFace['style'][]>> = {
  normal: ['normal', 'oblique', 'italic'],
  italic: ['italic', 'oblique', 'normal'],
  oblique: ['oblique', 'italic', 'normal']
};

/**
 * The line metrics a declared family's face gives for text of this
 * weight, style and size, in px, rounded as Chrome rounds a font's
 * ascent and descent: the face CSS would pick for it, and what it
 * declares (`DeclaredFace`). Undefined for a family not declared, or a
 * face that declares neither; a metric it leaves out is undefined, for
 * the platform's.
 *
 * Why a face declares them: two builds of one font can carry different
 * vertical metrics (an Adobe Fonts kit's Anton reaches 1.404 em above
 * the baseline, Google's 1.1765), so the same text in the same box sits
 * lower in one than the other. CSS says which with `ascent-override` and
 * `descent-override`; WebKit's canvas honors neither, so the runtime
 * reads them here, in every engine alike.
 */
export function declaredFontMetrics(
  family: string | undefined,
  weight: string | number | undefined,
  style: string | undefined,
  fontSize: number
): { ascent?: number | undefined; descent?: number | undefined; lineGap?: number | undefined } | undefined {
  const faces = family === undefined ? undefined : stacks.get(family)?.faces;
  if (!faces?.length) {
    return undefined;
  }
  const wanted = style === 'italic' || style === 'oblique' ? style : 'normal';
  const near = STYLE_ORDER[wanted].map(each => faces.filter(face => face.style === each)).find(each => each.length > 0);
  const face = near && faceForWeight(near, weightNumber(weight));
  if ((face?.ascent ?? face?.descent ?? face?.lineGap) === undefined) {
    return undefined;
  }
  const px = (share: number | undefined) => (share === undefined ? undefined : Math.round(share * fontSize));
  return { ascent: px(face?.ascent), descent: px(face?.descent), lineGap: px(face?.lineGap) };
}

/**
 * The family name a declared family's tabular twin is registered
 * under. Private by its suffix: nothing installed is called that, so a
 * list that names it before the twin has loaded falls through to the
 * family itself.
 */
export function tabularFamilyName(family: string): string {
  return `${family} gesso-tnum`;
}

/**
 * The CSS font-family list for a family: its declared stack; or for one
 * not declared, the name as given with sans-serif behind it.
 *
 * With `tabular`, a declared family that can have a twin gets it in
 * front, `"Inter gesso-tnum", Inter, system-ui, sans-serif`, and the
 * first such ask makes the twin. Until its faces arrive the list falls
 * through to the family's own faces, and drawing is proportional; when
 * they do, the stack is bumped (see `bumpFontStack`) and the runtime
 * measures again. A canvas cannot turn a font feature on any other way:
 * the context has no `fontFeatureSettings`, and the font shorthand
 * carries no `font-variant-numeric`. A family that was not declared
 * has no file to make a twin from, and its list is the same either way.
 */
export function fontStackFor(family: string, tabular = false): string {
  const stack = stacks.get(family);
  if (stack === undefined) {
    return AS_GIVEN.test(family) ? family : `${cssFamilyName(family)}, sans-serif`;
  }
  if (!tabular || stack.tabularList === undefined) {
    return stack.list;
  }
  const request = stack.requestTabular;
  if (request !== undefined) {
    stack.requestTabular = undefined;
    request();
  }
  return stack.tabularList;
}

/**
 * Records that a face of `family` has arrived, and changes the family's
 * list so that every font string built from now on differs from every
 * one built before.
 *
 * That difference is the whole point. Chrome resolves a canvas font
 * string once per worker and keeps the answer: a string first used
 * while the face was still loading stays resolved to the fallback for
 * the worker's lifetime, however many faces load afterwards, and a
 * fresh context or a wait for `fonts.ready` does not help. A string it
 * has not seen resolves against the faces present now. (Measured in
 * Chrome 152, in a worker: `10px Ahem, monospace` kept measuring the
 * monospace fallback after Ahem loaded; `10px Ahem, serif`, never used
 * before, measured Ahem.) So the list gains a trailing family name
 * that exists nowhere, `gesso-reload-N`, which no glyph ever reaches
 * because the generic before it matches everything, and which makes
 * the string new.
 */
export function bumpFontStack(family: string): void {
  const stack = stacks.get(family);
  if (stack === undefined) {
    return;
  }
  stack.generation++;
  writeLists(stack);
}

/** Forgets every declared stack; for tests. */
export function clearFontStacks(): void {
  stacks.clear();
}

/**
 * Quotes a family name that needs it. Generic families (`sans-serif`,
 * `system-ui`) must stay bare, because a quoted one is a family called
 * that; a name with a space must be quoted or the shorthand parser reads
 * it as several.
 */
function cssFamilyName(name: string): string {
  const trimmed = name.trim();
  if (/^["']/.test(trimmed) || /^[a-zA-Z_-][\w-]*$/.test(trimmed)) {
    return trimmed;
  }
  return `"${trimmed.replace(/"/g, '\\"')}"`;
}

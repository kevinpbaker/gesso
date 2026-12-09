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
 * A family nobody declared passes through unchanged, so a string that
 * is already a list, `'Georgia, serif'`, keeps working as it always
 * has.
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
}

const stacks = new Map<string, FontStack>();

/** Declares the families tried after `family`, in order. */
export function registerFontStack(family: string, fallback: readonly string[], options: FontStackOptions = {}): void {
  const families = [family, ...fallback].map(cssFamilyName);
  const twin = options.requestTabular === undefined ? undefined : cssFamilyName(tabularFamilyName(family));
  stacks.set(family, {
    families,
    generation: 0,
    list: families.join(', '),
    tabularList: twin === undefined ? undefined : [twin, ...families].join(', '),
    requestTabular: options.requestTabular
  });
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
 * The CSS font-family list for a family: its declared stack, or the
 * name as given.
 *
 * With `tabular`, a declared family that can have a twin gets it in
 * front, `"Inter gesso-tnum", Inter, system-ui, sans-serif`, and the
 * first such ask makes the twin. Until its faces arrive the list falls
 * through to the family's own faces, and drawing is proportional; when
 * they do, the stack is bumped (see `bumpFontStack`) and the runtime
 * measures again. A canvas cannot turn a font feature on any other way:
 * the context has no `fontFeatureSettings`, and the font shorthand
 * carries no `font-variant-numeric`. A family that was not declared
 * has no file to make a twin from, and is returned as given.
 */
export function fontStackFor(family: string, tabular = false): string {
  const stack = stacks.get(family);
  if (stack === undefined) {
    return family;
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
  const reload = `gesso-reload-${stack.generation}`;
  stack.list = [...stack.families, reload].join(', ');
  if (stack.tabularList !== undefined) {
    stack.tabularList = [cssFamilyName(tabularFamilyName(family)), ...stack.families, reload].join(', ');
  }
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

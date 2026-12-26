import type { EditingLook, EditingLookFace, EditingState } from 'gesso-core';

import { clipPathFor } from '../islands/clipPath';
import { intersect, subtractRects } from '../islands/islandGeometry';

/** How long a field that moved holds still before its marks show again. */
const STILL_MS = 120;

/** Selected text is see-through too: the canvas draws the selection. */
const STYLE = '[data-gesso-editing]::selection { color: transparent; background: transparent; }';
/** The documents that have it: a page can hold more than one app, and mount one again. */
const styled = new WeakSet<Document>();

/**
 * The browser's own spelling marks, under words a canvas drew.
 *
 * No browser says which words it finds misspelled, and none draws its
 * marks on a canvas. All of them draw them under the text of a field
 * that has focus, whatever colour the text is. So while a field that
 * asked for spellchecking is edited, the hidden textarea is laid over it
 * with the same text in the same font, broken into the same lines, and
 * all of it see-through: what shows of it is the marks.
 *
 * Each engine has its own idea of when to check, which `write` keeps to:
 *
 *   - Firefox checks whatever text a field is given.
 *   - Chromium checks only text that a person's own typing changed, so
 *     that no page can read a person's dictionary off a script's words.
 *     The change therefore has to reach the element as an edit of it
 *     (`execCommand`), in the task's time of the key press, and a
 *     selection written after it by script cancels the check. A field
 *     that was filled before shows its marks from the first key.
 *   - WebKit checks as Chromium does, and all of the text when
 *     `spellcheck` is turned on.
 *
 * Loaded when the first field asks for it (`EditingProxy`): the page's
 * own code is held to a size, and most applications have no such field.
 */
export class SpellingMarks {
  /** Set while an edit is this class's own, which the proxy has no business forwarding. */
  writing = false;

  private readonly doc: Document;
  /** The element's own style, from before the first look was put on it. */
  private bare: string | null = null;
  private look: EditingLook | null = null;
  /** The look and the text whose lines were counted last, and whether they came out as the canvas's. */
  private counted = '';
  private fits = false;
  /** Where the look was last put, and the text there. */
  private at = '';
  private text = '';
  /** The field whose text the element holds. */
  private holds: string | null = null;
  /** Whether the text was set as a whole since the last check. */
  private unchecked = false;
  private still: ReturnType<typeof setTimeout> | null = null;
  private readonly faces = new Map<string, FontFace>();
  /** Families with a face on its way, or that never came: their text would lie elsewhere. */
  private readonly missing = new Map<string, number>();
  private readonly checksOnTurn: boolean;

  constructor(
    private readonly textarea: HTMLTextAreaElement,
    private readonly canvas: HTMLElement,
    faces: readonly EditingLookFace[] = []
  ) {
    this.doc = textarea.ownerDocument;
    const view = this.doc.defaultView;
    this.checksOnTurn = view?.navigator.vendor === 'Apple Computer, Inc.';
    if (view !== null && !styled.has(this.doc) && typeof view.CSSStyleSheet?.prototype.replaceSync === 'function') {
      styled.add(this.doc);
      const sheet = new view.CSSStyleSheet();
      sheet.replaceSync(STYLE);
      this.doc.adoptedStyleSheets = [...this.doc.adoptedStyleSheets, sheet];
    }
    this.load(faces);
  }

  /**
   * Lays the element over the field, or takes it off when the state has
   * no look or an IME is composing, which opens where the element is.
   * True when it lies there, so the proxy leaves its place alone.
   */
  lay(state: EditingState, composing: boolean): boolean {
    const { look } = state;
    if (look === undefined || composing) {
      this.clear();
      return false;
    }
    this.load(look.faces ?? []);
    const { style } = this.textarea;
    this.bare ??= style.cssText;
    const canvas = this.canvas.getBoundingClientRect();
    const at = `${look.field} ${canvas.left + look.x} ${canvas.top + look.y} ${look.scale}`;
    if (this.at !== '' && this.at !== at && this.text === state.text && this.holds === look.field) {
      // Scrolled, or carried by something that moves: the page draws a frame apart from the canvas.
      this.hideUntilStill();
    }
    this.at = at;
    this.text = state.text;
    if (this.look === null || !sameType(this.look, look)) {
      Object.assign(style, typeOf(look));
    }
    this.look = look;
    style.left = `${canvas.left + look.x}px`;
    style.top = `${canvas.top + look.y}px`;
    style.transform = look.scale === 1 ? '' : `scale(${look.scale})`;
    style.clipPath = clipOf(look);
    return true;
  }

  /** Gives the element the field's text as an edit of its own. False when it could not: the proxy sets the value. */
  write(text: string): boolean {
    const { textarea, look } = this;
    if (look === null || this.holds !== look.field || this.doc.activeElement !== textarea) {
      return false;
    }
    const was = textarea.value;
    let start = 0;
    while (start < was.length && start < text.length && was[start] === text[start]) {
      start++;
    }
    let end = 0;
    while (end < was.length - start && end < text.length - start && was.at(-1 - end) === text.at(-1 - end)) {
      end++;
    }
    const inserted = text.slice(start, text.length - end);
    this.writing = true;
    try {
      if (textarea.selectionStart !== start || textarea.selectionEnd !== was.length - end) {
        textarea.setSelectionRange(start, was.length - end);
      }
      this.doc.execCommand(inserted === '' ? 'delete' : 'insertText', false, inserted);
    } finally {
      this.writing = false;
    }
    return textarea.value === text;
  }

  /** The proxy has mirrored the state: `whole` when it had to set the value. Shows the marks if the lines are the canvas's. */
  settle(whole: boolean): void {
    const { look, textarea } = this;
    if (look === null) {
      return;
    }
    // Also a text that was there before this was: the first field's, whose marks had to load.
    this.unchecked ||= whole || this.holds !== look.field;
    this.holds = look.field;
    const lines = `${look.width} ${look.height} ${look.font} ${textarea.value}`;
    if (this.counted !== lines) {
      this.counted = lines;
      // As tall as its text only from nothing: an element taller than its text says its own height.
      textarea.style.height = '0px';
      this.fits = Math.abs(textarea.scrollHeight - look.height) < look.lineHeight / 2;
      textarea.style.height = `${look.height}px`;
    }
    textarea.scrollTop = 0;
    textarea.scrollLeft = 0;
    this.show();
  }

  /** The element has focus and its attributes: WebKit checks a text it was given whole. */
  check(): void {
    const { textarea } = this;
    if (this.look === null || !this.unchecked || this.doc.activeElement !== textarea) {
      return;
    }
    this.unchecked = false;
    if (this.checksOnTurn) {
      textarea.setAttribute('spellcheck', 'false');
      textarea.setAttribute('spellcheck', 'true');
    }
  }

  /** Takes the element off the field, back to how the proxy made it. */
  clear(): void {
    if (this.still !== null) {
      clearTimeout(this.still);
      this.still = null;
    }
    if (this.bare !== null) {
      this.textarea.style.cssText = this.bare;
    }
    this.bare = null;
    this.look = null;
    this.holds = null;
    this.counted = '';
    this.at = '';
  }

  private show(): void {
    const { look } = this;
    if (look !== null) {
      const drawn = this.fits && this.still === null && !this.missingFor(look);
      this.textarea.style.opacity = drawn ? String(look.opacity) : '0';
    }
  }

  private hideUntilStill(): void {
    if (this.still !== null) {
      clearTimeout(this.still);
    }
    this.still = setTimeout(() => {
      this.still = null;
      this.show();
    }, STILL_MS);
    this.show();
  }

  /** Loads the faces a worker draws in, under the names `font` has them by. */
  private load(faces: readonly EditingLookFace[]): void {
    for (const { family, source, descriptors } of faces) {
      const key = `${family}\0${typeof source === 'string' ? source : this.faces.size}\0${JSON.stringify(descriptors)}`;
      if (this.faces.has(key)) {
        continue;
      }
      const face = new FontFace(
        family,
        typeof source === 'string' ? `url(${JSON.stringify(source)})` : source,
        descriptors
      );
      this.faces.set(key, face);
      this.doc.fonts.add(face);
      this.missing.set(family, (this.missing.get(family) ?? 0) + 1);
      // One that fails stays missing: the canvas may have drawn it, and the page would draw another font.
      void face.load().then(
        () => {
          this.missing.set(family, this.missing.get(family)! - 1);
          this.counted = '';
          this.settle(false);
        },
        () => {}
      );
    }
  }

  private missingFor(look: EditingLook): boolean {
    return [...this.missing].some(([family, faces]) => faces > 0 && look.font.includes(JSON.stringify(family)));
  }
}

function sameType(a: EditingLook, b: EditingLook): boolean {
  return JSON.stringify(typeOf(a)) === JSON.stringify(typeOf(b));
}

/** The style that sets the element's text as the canvas has it, all of it see-through. */
function typeOf(look: EditingLook): Partial<CSSStyleDeclaration> {
  const { textWrap } = look;
  return {
    width: `${look.width}px`,
    height: `${look.height}px`,
    font: look.font,
    // After the shorthand, which resets them.
    lineHeight: `${look.lineHeight}px`,
    fontStretch: look.fontStretch,
    fontKerning: look.fontKerning,
    letterSpacing: `${look.letterSpacing}px`,
    wordSpacing: `${look.wordSpacing}px`,
    tabSize: String(look.tabSize),
    textAlign: look.textAlign,
    textIndent: '0',
    textTransform: 'none',
    hyphens: 'manual',
    whiteSpace: textWrap === 'none' ? 'pre' : 'pre-wrap',
    wordBreak: textWrap === 'char' ? 'break-all' : 'normal',
    overflowWrap: textWrap === 'break-word' || textWrap === 'anywhere' ? textWrap : 'normal',
    boxSizing: 'content-box',
    minWidth: '0',
    minHeight: '0',
    maxWidth: 'none',
    maxHeight: 'none',
    borderRadius: '0',
    transformOrigin: '0 0',
    background: 'none',
    boxShadow: 'none',
    textShadow: 'none',
    color: 'transparent',
    webkitTextFillColor: 'transparent',
    caretColor: 'transparent',
    forcedColorAdjust: 'none'
  } as Partial<CSSStyleDeclaration>;
}

/** What shows of the field, as a `clip-path` in the element's own pixels. */
function clipOf(look: EditingLook): string {
  const { x, y, scale, clip } = look;
  const own = (box: EditingLook['clip']): EditingLook['clip'] => ({
    x: (box.x - x) / scale,
    y: (box.y - y) / scale,
    width: box.width / scale,
    height: box.height / scale
  });
  const shown = own(clip);
  const cuts = look.cuts.map(own).filter(cut => intersect(shown, cut) !== null);
  return clipPathFor(subtractRects(shown, cuts), { x: 0, y: 0, width: 0, height: 0 });
}

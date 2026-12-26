import type { UiSemanticsAction, UiSemanticsRecord, UiSemanticsScroll } from 'gesso-core';

import { SCROLLER_ATTRIBUTE } from './mirrorScroll';

/**
 * What the accessibility mirror does for an assistive technology that
 * scrolls the app or steps a value. Loaded when there is something to
 * scroll, so a page starts without it: `SemanticsMirror.withReader`.
 */

/**
 * How long after an assistive technology scrolled an element the app's
 * own place for it is held back. A reader's scroll can be a run of steps
 * (TalkBack animates one), and an answer to the first written in the
 * middle of it would stop it there.
 */
const READER_REST_MS = 150;

/**
 * The longest the app's place is held back for its answer to the last of
 * those scrolls. What it says until then is where an earlier one put it,
 * or where it was before them: an app whose frames took longer than the
 * rest took the reader back there, and then on again.
 */
const READER_ANSWER_MS = 1000;

/**
 * The most of a container's content its element spans, in pixels, and how
 * far along it goes before the element's content is moved under it.
 *
 * A browser keeps an element's place in a fixed number of bits: past some
 * 17 million pixels in Firefox and 33 million in Chrome and Safari it
 * stops counting, and a grid of a million rows is longer than either. So
 * the element holds a stretch of the content, and where it starts
 * (`shift`) moves on in large steps.
 */
const MOST_SPAN = 12_000_000;
const SHIFT_STEP = 4_000_000;

const STYLE_ID = 'gesso-semantics-style';

/**
 * What an inline style can't say: that there are no scrollbars, in a
 * browser without `scrollbar-width`.
 */
const MIRROR_STYLE = `[${SCROLLER_ATTRIBUTE}]::-webkit-scrollbar{display:none}`;

/** Adds the mirror's style sheet to a document, once. */
function ensureMirrorStyle(document: Document): void {
  if (document.getElementById(STYLE_ID) !== null) {
    return;
  }
  const style = document.createElement('style');
  style.id = STYLE_ID;
  style.textContent = MIRROR_STYLE;
  document.head.appendChild(style);
}

/**
 * One scroll container's element, kept at the place the app has it.
 *
 * It really scrolls. A person never scrolls it (the mirror takes no
 * pointer), but an assistive technology can, by a page or by asking for
 * something inside it to be shown, and the browser answers that by
 * scrolling whatever holds the element. The place it was put at goes to
 * the app, and the app's answer comes back as its place.
 */
export class MirrorScroller {
  /** Where the content this element holds starts, along each axis. */
  shiftX = 0;
  shiftY = 0;
  /** The app's place for it. */
  private state: UiSemanticsScroll | null = null;
  /** Where the element is, as last written here or heard from it. */
  private left = 0;
  private top = 0;
  private spanX = -1;
  private spanY = -1;
  /**
   * As far as the content goes, which is further than what is mounted of
   * it: an empty box, always the element's last child so that the records'
   * indices count past it. A pseudo-element would be no child at all, but
   * its size has to come from a custom property, and WebKit gave one
   * container's to another.
   */
  readonly end: HTMLElement;
  private rest: ReturnType<typeof setTimeout> | null = null;
  /** Where a reader last scrolled it, until the app says it is there too. */
  private asked: { readonly x: number; readonly y: number } | null = null;
  /** Whether the reader has stopped, and only the app's answer is waited for. */
  private late = false;
  private readonly onScroll: () => void;
  /** Whether the app has moved it while a reader was scrolling. */
  private owed = false;

  constructor(
    private readonly element: HTMLElement,
    scrolledTo: (x: number, y: number) => void
  ) {
    ensureMirrorStyle(element.ownerDocument);
    element.setAttribute(SCROLLER_ATTRIBUTE, '');
    Object.assign(element.style, {
      overflow: 'auto',
      scrollbarWidth: 'none',
      // Placed by the app; a browser holding something still as the rows
      // around it change would scroll the app to do it.
      overflowAnchor: 'none',
      // Whatever the page says of scrolling: an answer is where it is.
      scrollBehavior: 'auto'
    } as Partial<CSSStyleDeclaration>);
    this.end = element.ownerDocument.createElement('div');
    this.end.setAttribute('aria-hidden', 'true');
    Object.assign(this.end.style, {
      position: 'absolute',
      left: '0px',
      top: '0px',
      visibility: 'hidden',
      pointerEvents: 'none'
    } as Partial<CSSStyleDeclaration>);
    element.appendChild(this.end);
    element.addEventListener('scroll', (this.onScroll = () => this.scrolled(scrolledTo)), { passive: true });
  }

  /**
   * Takes the app's place for the container. True when where the content
   * starts moved, and everything in the element has to be placed again.
   * `write` puts the element there: after every style, since it makes the
   * browser lay out.
   */
  told(state: UiSemanticsScroll): boolean {
    this.state = state;
    if (this.asked !== null && Math.abs(state.x - this.asked.x) <= 1 && Math.abs(state.y - this.asked.y) <= 1) {
      this.asked = null;
      if (this.late) {
        this.settle();
      }
    }
    const spanX = Math.min(Math.round(state.width), MOST_SPAN);
    const spanY = Math.min(Math.round(state.height), MOST_SPAN);
    if (spanX !== this.spanX) {
      this.spanX = spanX;
      this.end.style.width = `${spanX}px`;
    }
    if (spanY !== this.spanY) {
      this.spanY = spanY;
      this.end.style.height = `${spanY}px`;
    }
    const shiftX = shiftFor(state.x, state.width);
    const shiftY = shiftFor(state.y, state.height);
    if (shiftX === this.shiftX && shiftY === this.shiftY) {
      return false;
    }
    this.shiftX = shiftX;
    this.shiftY = shiftY;
    return true;
  }

  write(): void {
    if (this.state === null) {
      return;
    }
    if (this.rest !== null) {
      this.owed = true;
      return;
    }
    const left = Math.round(this.state.x - this.shiftX);
    const top = Math.round(this.state.y - this.shiftY);
    if (left !== this.left) {
      this.left = left;
      this.element.scrollLeft = left;
    }
    if (top !== this.top) {
      this.top = top;
      this.element.scrollTop = top;
    }
  }

  /**
   * The element scrolled: says where to, when it was not this that did it.
   * Within a pixel is this, since a browser keeps a place to the pixels
   * of its screen.
   */
  private scrolled(scrolledTo: (x: number, y: number) => void): void {
    const { scrollLeft, scrollTop } = this.element;
    if (Math.abs(scrollLeft - this.left) <= 1 && Math.abs(scrollTop - this.top) <= 1) {
      return;
    }
    this.left = scrollLeft;
    this.top = scrollTop;
    this.settle();
    this.asked = { x: scrollLeft + this.shiftX, y: scrollTop + this.shiftY };
    this.rest = setTimeout(() => {
      if (this.asked === null) {
        this.release();
        return;
      }
      this.late = true;
      this.rest = setTimeout(() => this.release(), READER_ANSWER_MS - READER_REST_MS);
    }, READER_REST_MS);
    scrolledTo(this.asked.x, this.asked.y);
  }

  /** Holds the app's place back no longer. */
  private settle(): void {
    if (this.rest !== null) {
      clearTimeout(this.rest);
      this.rest = null;
    }
    this.late = false;
  }

  /** Puts the element where the app has it, if that was held back. */
  private release(): void {
    this.settle();
    this.asked = null;
    if (this.owed) {
      this.owed = false;
      this.write();
    }
  }

  /** Has nowhere to scroll any more: a box that clips, as the others are. */
  dispose(): void {
    this.settle();
    this.element.removeEventListener('scroll', this.onScroll);
    this.end.remove();
    this.element.removeAttribute(SCROLLER_ATTRIBUTE);
    // Back to its start first: a clipped box can't be scrolled, and some
    // browsers leave one where it was.
    if (this.left !== 0) this.element.scrollLeft = 0;
    if (this.top !== 0) this.element.scrollTop = 0;
    this.element.style.overflow = 'clip';
  }
}

/** Where the stretch of content that holds `offset` starts. */
function shiftFor(offset: number, size: number): number {
  if (size <= MOST_SPAN) {
    return 0;
  }
  const last = size - MOST_SPAN;
  // A step behind, so there is content to scroll back to as well as on.
  return Math.min(last, Math.max(0, Math.floor(offset / SHIFT_STEP - 1) * SHIFT_STEP));
}

/** As much of a mirrored element's entry as this has to do with. */
interface Entry {
  readonly element: HTMLElement;
  readonly record: UiSemanticsRecord;
  readonly box?: { readonly width: number; readonly height: number };
  scroller?: MirrorScroller;
}

/**
 * Takes where the scroll containers are. What is in one whose content
 * starts somewhere else in its element now (`MirrorScroller.shiftY`) is
 * added to `moved`, to be placed again. The elements themselves are
 * scrolled by `write`, once everything has been.
 */
export function takeScrolls<E extends Entry>(
  scrolls: readonly UiSemanticsScroll[],
  entries: ReadonlyMap<string, E>,
  moved: Set<E>,
  act: (action: UiSemanticsAction) => void
): void {
  const shifted = new Set<string | null>();
  for (const scroll of scrolls) {
    const entry = entries.get(scroll.id);
    if (entry !== undefined && takeScroll(entry, scroll, act)) {
      shifted.add(scroll.id);
    }
  }
  // Rare: every few million pixels.
  if (shifted.size > 0) {
    for (const entry of entries.values()) {
      if (shifted.has(entry.record.parent)) {
        moved.add(entry);
      }
    }
  }
}

/** One container's; true when what is in it has to be placed again. */
function takeScroll(entry: Entry, scroll: UiSemanticsScroll, act: (action: UiSemanticsAction) => void): boolean {
  const { box, scroller: before } = entry;
  if (box !== undefined && scroll.width <= box.width && scroll.height <= box.height) {
    before?.dispose();
    entry.scroller = undefined;
    return before !== undefined && (before.shiftX !== 0 || before.shiftY !== 0);
  }
  entry.scroller ??= new MirrorScroller(entry.element, (x, y) => act({ id: scroll.id, action: 'scroll', x, y }));
  return entry.scroller.told(scroll);
}

/** The arrows that raise a value and those that lower it, for a reader and an element that read left to right. */
const RAISES: Readonly<Record<string, boolean>> = {
  ArrowUp: true,
  ArrowRight: true,
  ArrowDown: false,
  ArrowLeft: false
};

/** Languages written right to left, by the start of their tag. */
const RIGHT_TO_LEFT = /^(ar|ckb|dv|fa|he|iw|ps|sd|ug|ur|yi)\b/i;

/**
 * What a key a browser made for an assistive technology asks for. An
 * arrow on something with a value is a step up or down, and which one it
 * is depends on the way the browser takes the element to read, so it is
 * settled here and the app is told the step.
 */
export function keyAction({ element, record }: Entry, key: string): UiSemanticsAction {
  const { id } = record;
  const raises = record.valueNow === undefined ? undefined : RAISES[key];
  if (raises === undefined) {
    return { id, action: 'key', value: key };
  }
  const across = key === 'ArrowLeft' || key === 'ArrowRight';
  return { id, action: raises !== (across && readsRightToLeft(element)) ? 'increment' : 'decrement' };
}

/**
 * Whether the browser turned the arrows round. Safari does for a system
 * in a language written right to left, whatever the page is in; the
 * others do where the element reads that way, and the mirror's elements
 * all read as the page's body does.
 */
function readsRightToLeft(element: HTMLElement): boolean {
  const view = element.ownerDocument.defaultView;
  if (view?.navigator?.vendor === 'Apple Computer, Inc.') {
    return RIGHT_TO_LEFT.test(view.navigator.language);
  }
  return view?.getComputedStyle?.(element)?.direction === 'rtl';
}

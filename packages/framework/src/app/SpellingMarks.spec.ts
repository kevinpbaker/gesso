import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { EditingLook, EditingState } from 'gesso-core';

import { SpellingMarks } from './SpellingMarks';

/**
 * A textarea as far as `SpellingMarks` goes: a value `execCommand`
 * edits, a style, and a height of 12px for each of its lines. Whether a
 * browser marks a word on it is `check:spelling`'s to say.
 */
function setup(vendor = '') {
  const edits: string[] = [];
  const spellcheck: string[] = [];
  const style = {
    opacity: '0',
    height: '17px',
    get cssText() {
      return JSON.stringify((this as unknown as { own(): object }).own());
    },
    set cssText(text: string) {
      for (const key of Object.keys((this as unknown as { own(): object }).own())) {
        delete (this as Record<string, unknown>)[key];
      }
      Object.assign(this, JSON.parse(text));
    },
    own() {
      return Object.fromEntries(
        Object.entries(Object.getOwnPropertyDescriptors(this)).flatMap(([key, { value }]) =>
          typeof value === 'string' ? [[key, value]] : []
        )
      );
    }
  } as unknown as Record<string, string>;
  const textarea = {
    value: '',
    selectionStart: 0,
    selectionEnd: 0,
    scrollTop: 0,
    scrollLeft: 0,
    lines: 1,
    style,
    get scrollHeight() {
      return Math.max(this.lines * 12, Number.parseFloat(style.height!));
    },
    setSelectionRange(start: number, end: number) {
      this.selectionStart = start;
      this.selectionEnd = end;
    },
    setAttribute: (name: string, value: string) => name === 'spellcheck' && spellcheck.push(value),
    ownerDocument: undefined as unknown
  };
  let writing = (): boolean => false;
  const doc = {
    defaultView: { navigator: { vendor } },
    activeElement: textarea as unknown,
    fonts: { add: vi.fn() },
    execCommand(command: string, _ui: boolean, text: string) {
      expect(writing()).toBe(true);
      edits.push(`${command} ${text}`.trim());
      const { value, selectionStart, selectionEnd } = textarea;
      textarea.value = value.slice(0, selectionStart) + text + value.slice(selectionEnd);
      textarea.setSelectionRange(selectionStart + text.length, selectionStart + text.length);
    }
  };
  textarea.ownerDocument = doc;
  const canvas = { getBoundingClientRect: () => ({ left: 100, top: 50 }) };
  const marks = new SpellingMarks(textarea as never, canvas as never);
  writing = () => marks.writing;
  /** What `EditingProxy.update` does with a state. */
  const show = (state: EditingState, composing = false) => {
    const laid = marks.lay(state, composing);
    const whole = textarea.value !== state.text && !marks.write(state.text);
    if (whole) {
      textarea.value = state.text;
    }
    marks.settle(whole);
    marks.check();
    return laid;
  };
  return { marks, textarea, style, doc, edits, spellcheck, show };
}

const look = (more: Partial<EditingLook> = {}): EditingLook => ({
  field: 'note',
  x: 20,
  y: 30,
  scale: 1,
  width: 200,
  height: 12,
  lineHeight: 12,
  font: '400 10px sans',
  fontStretch: 'normal',
  fontKerning: 'auto',
  letterSpacing: 0,
  wordSpacing: 0,
  tabSize: 8,
  textAlign: 'start',
  textWrap: 'word',
  clip: { x: 10, y: 20, width: 220, height: 32 },
  cuts: [],
  opacity: 1,
  ...more
});

const state = (text: string, more: Partial<EditingLook> = {}): EditingState => ({
  text,
  selectionStart: text.length,
  selectionEnd: text.length,
  caret: { x: 40, y: 20, width: 1, height: 12 },
  multiline: true,
  composing: false,
  spellCheck: true,
  look: look(more)
});

describe('SpellingMarks', () => {
  beforeEach(() => void vi.useFakeTimers());
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it('lays the element over the field with its text see-through, and takes it off again', () => {
    const { marks, style, show } = setup();
    const bare = style.cssText;
    expect(show(state('helo'))).toBe(true);
    expect(style).toMatchObject({
      left: '120px',
      top: '80px',
      width: '200px',
      height: '12px',
      font: '400 10px sans',
      whiteSpace: 'pre-wrap',
      color: 'transparent',
      caretColor: 'transparent',
      opacity: '1',
      clipPath: "path('M-10 -10H210V22H-10Z')"
    });
    expect(marks.lay({ ...state('helo'), look: undefined }, false)).toBe(false);
    expect(style.cssText).toBe(bare);
  });

  it('writes a change as an edit of what changed, which is what a browser checks', () => {
    const { textarea, edits, show, doc } = setup();
    show(state('helo'));
    // The first text of a field is set, not typed.
    expect(edits).toEqual([]);
    show(state('helo w'));
    show(state('hello w'));
    show(state('hello '));
    show(state('hi there'));
    expect(edits).toEqual(['insertText  w', 'insertText l', 'delete', 'insertText i there']);
    expect(textarea.value).toBe('hi there');
    // Another field's text is not a change of this one's; nor is anything while the page has focus elsewhere.
    show(state('hi', { field: 'other' }));
    doc.activeElement = null;
    show(state('hi you', { field: 'other' }));
    expect(edits).toHaveLength(4);
    expect(textarea.value).toBe('hi you');
  });

  it('has WebKit check a text it was given whole', () => {
    const { spellcheck, show } = setup('Apple Computer, Inc.');
    show(state('helo wrold'));
    expect(spellcheck).toEqual(['false', 'true']);
    show(state('helo wrold a'));
    expect(spellcheck).toHaveLength(2);
    const other = setup('Google Inc.');
    other.show(state('helo wrold'));
    expect(other.spellcheck).toEqual([]);
  });

  it('shows nothing where the browser breaks the text into other lines', () => {
    const { textarea, style, show } = setup();
    textarea.lines = 2;
    show(state('helo wrold'));
    expect(style.opacity).toBe('0');
    show(state('helo wrold a', { height: 24 }));
    expect(style.opacity).toBe('1');
  });

  it('hides while the field moves, and not because its text grew', () => {
    const { style, show } = setup();
    show(state('helo'));
    show(state('helo', { y: 25 }));
    expect(style.opacity).toBe('0');
    vi.advanceTimersByTime(100);
    show(state('helo', { y: 20 }));
    vi.advanceTimersByTime(100);
    expect(style.opacity).toBe('0');
    vi.advanceTimersByTime(20);
    expect(style.opacity).toBe('1');
    show(state('helo w', { y: 15 }));
    expect(style.opacity).toBe('1');
  });

  it('is cut away under what the canvas draws over the field, and drawn at its scale', () => {
    const { style, show } = setup();
    show(state('helo', { scale: 2, cuts: [{ x: 60, y: 0, width: 400, height: 400 }] }));
    expect(style.transform).toBe('scale(2)');
    expect(style.clipPath).toBe("path('M-5 -5H20V11H-5Z')");
  });

  it('leaves the element to an IME', () => {
    const { style, show } = setup();
    const bare = style.cssText;
    show(state('helo'));
    expect(show(state(''), true)).toBe(false);
    expect(style.cssText).toBe(bare);
  });

  it('waits for the fonts a worker draws in', async () => {
    let arrive!: () => void;
    const made: unknown[][] = [];
    vi.stubGlobal(
      'FontFace',
      class {
        constructor(...args: unknown[]) {
          made.push(args);
        }
        load = () => new Promise<void>(resolve => (arrive = resolve));
      }
    );
    const { style, show } = setup();
    const faces = [{ family: 'gesso Inter', source: 'https://app.test/inter.woff2', descriptors: { weight: '400' } }];
    show(state('helo', { font: '400 10px "gesso Inter", Inter', faces }));
    show(state('helo w', { font: '400 10px "gesso Inter", Inter', faces }));
    expect(made).toEqual([['gesso Inter', 'url("https://app.test/inter.woff2")', { weight: '400' }]]);
    expect(style.opacity).toBe('0');
    arrive();
    await vi.advanceTimersByTimeAsync(0);
    expect(style.opacity).toBe('1');
  });
});

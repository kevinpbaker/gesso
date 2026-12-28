import type { EditingLookFace, EditingState, UiReplacedRange, UiSemanticsRecord } from 'gesso-core';

import type { SpellingMarks } from './SpellingMarks';

/**
 * Where the proxy sends what it hears. `WorkerApp` posts each call to
 * the render worker; `GessoApp` calls the runtime's editing controller
 * directly.
 */
export interface EditingProxySink {
  /** `replaces` is what the browser chose to replace, when that is not the selection. */
  beforeInput(inputType: string, data: string | null, replaces?: UiReplacedRange): void;
  /** The platform moved the element's caret or selection with no key: a phone's space bar slid along. */
  select?(start: number, end: number): void;
  compositionStart(): void;
  compositionUpdate(text: string, caret: number): void;
  compositionEnd(text: string): void;
  /** Pasted text, and the clipboard's HTML when it held some. */
  paste(text: string, html: string | null): void;
  /** The proxy lost focus to something outside the app. */
  blur(): void;
  /**
   * Key events reach the proxy's element, not the canvas, while it has
   * focus. A shell that listens on the canvas forwards them from here;
   * one that listens on `window` sees them anyway and leaves these out.
   */
  keyDown?(event: KeyboardEvent): void;
  keyUp?(event: KeyboardEvent): void;
}

/** The code did not load: the field is edited without marks. */
const noMarks = (): void => {};

/** Composition-owned input types: the composition events carry these. */
const COMPOSITION_INPUT_TYPES = new Set(['insertCompositionText', 'insertFromComposition', 'deleteCompositionText']);
/**
 * Input types the keys already carry. Backspace, Delete and Enter reach
 * the runtime as key presses and are applied there; the textarea fires
 * these too, but only when its mirror happens to have something to
 * delete at the caret, so they cannot be the path — and forwarding them
 * as well would apply each edit twice. Undo and redo likewise: the
 * browser has no history of ours to replay.
 *
 * A phone's keyboard is the exception for the deletes. Chrome for Android
 * says only that some key went down (`keyCode` 229), which no shell
 * forwards, and then deletes; there the input is the one report of it.
 * See `deletedByKeyboard`.
 */
const KEY_INPUT_TYPES = new Set([
  'deleteContentBackward',
  'deleteContentForward',
  'deleteWordBackward',
  'deleteWordForward',
  'deleteSoftLineBackward',
  'deleteSoftLineForward',
  'deleteHardLineBackward',
  'deleteHardLineForward',
  'insertLineBreak',
  'insertParagraph',
  'historyUndo',
  'historyRedo'
]);

/** How long the runtime has to answer an edit or a move before its last word stands. */
const ANSWER_MS = 250;

/** Keys whose default action moves the element's own caret, which the runtime answers itself. */
const CARET_KEYS = /^(Arrow|Home|End|Page)/;

/**
 * The main thread's half of text editing: a hidden `<textarea>`.
 *
 * A canvas cannot receive text. Keyboard events carry keys, not
 * characters: dead keys, the OS keyboard layout and above all an IME
 * resolve to text only inside an editable DOM element, through
 * `beforeinput` and the `composition*` events. So while the runtime
 * reports a focused editable, this element takes DOM focus and:
 *
 *   - forwards every `beforeinput` as an edit intent and cancels it, so
 *     the element's own content never diverges from the runtime's (a
 *     correction whose word only the browser knows is read off the
 *     element and then undone there; see `replacementBetween`);
 *   - empties itself when a composition starts, so the composition
 *     text is the whole value and the IME candidate window opens at the
 *     element's top-left — which is positioned at the runtime's caret;
 *   - reports the composition through `input` events while it is open
 *     and its result at `compositionend`;
 *   - handles copy, cut and paste with the runtime's text, since the
 *     clipboard is only reachable from a user gesture on this thread;
 *   - mirrors the runtime's text and selection between edits, so native
 *     copy, IME context and, later, assistive technology see the real
 *     text.
 *
 * Nothing here reads the textarea's content as truth except the
 * composition string, which is the one thing only the browser knows.
 *
 * A field that asks for spellchecking has the element laid over it with
 * its own text, see-through, so that the browser's spelling marks show
 * under the words: `SpellingMarks`, loaded with the first such field.
 *
 * A secret field (`EditingState.secret`) is edited through an
 * `<input type="password">` in the textarea's place, made the first
 * time one takes focus. Only a password input makes the browser and the
 * OS treat what is typed as a password: macOS turns on secure input, so
 * no other application can read the keys; nothing autocorrects, learns
 * or spell-checks it; a screen reader calls it a secure text field and
 * does not echo the characters. Every listener the textarea has, the
 * input has too. Its value is the state's text, which for a secret
 * field is already the mask, so the value reaches no element.
 */
export class EditingProxy {
  private readonly textarea: HTMLTextAreaElement;
  /** The password input, once a secret field has had focus. */
  private password: HTMLInputElement | null = null;
  /** Whichever of the two the focused editable is edited through. */
  private field: HTMLTextAreaElement | HTMLInputElement;
  /** What `describe` was last given, so a swap of element carries it across. */
  private described: Parameters<EditingProxy['describe']> = [null];
  private readonly doc: Document;
  private readonly view: Window | null;
  private state: EditingState | null = null;
  /** The last key down was a phone keyboard's, which the runtime was not told of; see `deletedByKeyboard`. */
  private unnamedKey = false;
  /**
   * When a key that moves the element's caret last went down, whose move is then not the platform's; see
   * `followSelection`. Not for longer than an answer takes: End at the end of a field has none.
   */
  private caretKeyAt = 0;
  /** Text left for the runtime that its state does not show yet, so the element's offsets are not its. */
  private unsettled = false;
  private settling: ReturnType<typeof setTimeout> | undefined;
  /** Selections reported by `followSelection` that the runtime has not answered with, oldest first, and when the last was. */
  private reported: string[] = [];
  private reportedAt = 0;
  private composing = false;
  /** The element's selection as last mirrored or last moved by a key; see `chosenRange`. */
  private known: readonly [number, number] = [0, 0];
  /** The element's text before a replacement the browser is applying itself, and its data. */
  private replacing: { readonly value: string; readonly data: string | null } | null = null;
  /** What lays the element over a spellchecked field, once one has been edited; null until it is here. */
  private marks: SpellingMarks | null = null;
  private marksAsked = false;
  /** The faces the runtime gave while `marks` was on its way. */
  private faces: readonly EditingLookFace[] = [];
  private disposed = false;
  /** Set while `raiseKeyboard` drops focus on purpose; see there. */
  private refocusing = false;
  private detach: () => void;

  constructor(
    private readonly canvas: HTMLCanvasElement,
    private readonly sink: EditingProxySink
  ) {
    this.doc = canvas.ownerDocument;
    this.view = this.doc.defaultView;
    this.doc.addEventListener('selectionchange', this.followSelection);
    const textarea = this.doc.createElement('textarea');
    this.textarea = textarea;
    this.field = textarea;
    textarea.setAttribute('wrap', 'off');
    const detachTextarea = this.prepare(textarea);
    const detachWindow = this.listenWindow();
    this.detach = () => {
      detachTextarea();
      detachWindow();
      this.doc.removeEventListener('selectionchange', this.followSelection);
    };
  }

  /** Hides an element, puts it over the canvas and listens to it. */
  private prepare(field: HTMLTextAreaElement | HTMLInputElement): () => void {
    // How `gesso-testing/playwright` knows this from a field of the page's.
    field.setAttribute('data-gesso-editing', '');
    field.setAttribute('aria-hidden', 'true');
    field.setAttribute('autocomplete', 'off');
    field.setAttribute('autocorrect', 'off');
    field.setAttribute('autocapitalize', 'off');
    field.setAttribute('spellcheck', 'false');
    field.tabIndex = -1;
    Object.assign(field.style, {
      position: 'fixed',
      left: '0px',
      top: '0px',
      width: '1px',
      height: '1em',
      margin: '0',
      padding: '0',
      border: '0',
      outline: 'none',
      opacity: '0',
      overflow: 'hidden',
      resize: 'none',
      whiteSpace: 'pre',
      pointerEvents: 'none',
      zIndex: '2147483647'
    } as Partial<CSSStyleDeclaration>);
    this.doc.body.appendChild(field);
    return this.listen(field);
  }

  /** The password input, made the first time a secret field needs it. */
  private passwordField(): HTMLInputElement {
    if (this.password === null) {
      const input = this.doc.createElement('input');
      input.setAttribute('type', 'password');
      const detach = this.prepare(input);
      // `off`, not `current-password`: a password manager filling it
      // would set a value the runtime never hears (no `beforeinput`),
      // and offering to save one would offer to save the mask. The data
      // attributes ask the managers that ignore `autocomplete` on a
      // password input not to put their icon on a one-pixel element.
      input.setAttribute('data-1p-ignore', '');
      input.setAttribute('data-lpignore', 'true');
      this.password = input;
      const previous = this.detach;
      this.detach = () => {
        previous();
        detach();
      };
    }
    return this.password;
  }

  /** Whether an element is one this proxy edits through. */
  private owns(element: unknown): boolean {
    return element !== null && (element === this.textarea || element === this.password);
  }

  /**
   * Moves editing to the other element: the focused editable became, or
   * stopped being, a secret one. Focus follows if the old element had
   * it; the blur that causes is ours, not the person leaving the field.
   */
  private swapTo(next: HTMLTextAreaElement | HTMLInputElement): void {
    const previous = this.field;
    const hadFocus = this.doc.activeElement === previous;
    this.field = next;
    // A composition open in the old element ends with it.
    this.composing = false;
    this.write(previous, null);
    this.write(next, ...this.described);
    if (previous === this.password) {
      previous.value = '';
    }
    if (hadFocus) {
      this.refocusing = true;
      try {
        next.focus({ preventScroll: true });
      } finally {
        this.refocusing = false;
      }
    }
  }

  /** True while an editable in the runtime has focus. */
  get active(): boolean {
    return this.state !== null;
  }

  /**
   * The hidden element editing goes through: the textarea, or the
   * password input while a secret field has focus. For tests.
   */
  get element(): HTMLTextAreaElement | HTMLInputElement {
    return this.field;
  }

  /**
   * The runtime's editing state changed. Null means no editable has
   * focus: the element gives focus back to the canvas so keys keep
   * reaching the app.
   */
  update(state: EditingState | null): void {
    if (this.disposed) {
      return;
    }
    const wasActive = this.state !== null;
    this.state = state;
    this.settle();
    this.caretKeyAt = 0;
    if (state === null) {
      this.marks?.clear();
      if (wasActive) {
        if (this.doc.activeElement === this.field) {
          this.field.blur();
          this.canvas.focus({ preventScroll: true });
        }
        if (this.password !== null) {
          this.password.value = '';
        }
      }
      return;
    }
    const wanted = state.secret === true ? this.passwordField() : this.textarea;
    if (wanted !== this.field) {
      this.swapTo(wanted);
    }
    if (state.look !== undefined) {
      this.askForMarks(state.look.faces);
    }
    // What the phone's Return key should say. A single-line field has
    // nothing to insert a newline into, and a keyboard offering one is
    // offering a key that does nothing.
    setOrClear(this.field, 'enterkeyhint', state.multiline ? 'enter' : 'done');
    // The keyboard a phone shows, and whether the platform marks and
    // corrects spelling. Both default off in `prepare`, because a field
    // in an application is more often a name or a code than prose, and
    // both are the field's to turn on.
    setOrClear(this.field, 'inputmode', state.inputMode);
    const spell = state.spellCheck === true;
    setOrClear(this.field, 'spellcheck', spell ? 'true' : 'false');
    setOrClear(this.field, 'autocorrect', spell ? 'on' : 'off');
    // The language the spellchecker checks against and an input method
    // may switch to, and the direction the platform's own editing reads
    // the text in. Without them a German field is checked as the page's
    // English, and every word of it is marked.
    setOrClear(this.field, 'lang', state.lang);
    setOrClear(this.field, 'dir', state.dir ?? 'ltr');
    this.position(state);
    if (!this.overtaken(state)) {
      this.mirror(state);
    }
    if (!wasActive || this.doc.activeElement !== this.field) {
      const active = this.doc.activeElement;
      // Take focus only from the canvas or from nothing: an editable
      // gaining focus in the app must not steal it from page chrome.
      if (active === null || active === this.doc.body || active === this.canvas || this.owns(active)) {
        this.field.focus({ preventScroll: true });
      }
    }
    this.marks?.check();
  }

  /**
   * Takes DOM focus for the focused editable, unconditionally.
   *
   * `update()` is careful about where it takes focus from — page
   * chrome outside the app must keep it — but the accessibility
   * mirror calls this only when the runtime has just said an editable
   * holds focus, and the element it is taking focus from is the
   * mirror's own. Without it, moving focus from a button to a field
   * would leave DOM focus on the button's mirrored element and the
   * IME with nothing to compose into.
   */
  focus(): void {
    if (this.disposed || this.state === null || this.doc.activeElement === this.field) {
      return;
    }
    this.field.focus({ preventScroll: true });
  }

  /**
   * Re-takes DOM focus from inside a user gesture, so a phone opens its
   * keyboard.
   *
   * A phone raises the keyboard for a focus that a person's gesture
   * caused, and for no other. In the worker configuration the runtime's
   * answer to a press — *this* node is editable, it has focus now —
   * arrives as a message a frame later, and `update()` focuses the
   * element from inside that message handler. The task the gesture
   * belonged to is over by then, so iOS moves focus and leaves the
   * keyboard down: a field the person is demonstrably typing into, with
   * nothing to type on.
   *
   * The shell calls this from the `pointerup` of the press that opened
   * the editable, which is a gesture task, and only for a press that
   * turned editing on — re-asserting focus while the keyboard is
   * already up is what makes it flicker.
   *
   * Focus has to be dropped and retaken rather than simply retaken:
   * focusing an element that is already focused does nothing at all,
   * and it already is focused — that is the whole problem. The blur is
   * ours, so the listener that would report it to the runtime as the
   * person leaving the field is suppressed for its duration.
   *
   * Nothing calls it in the single-threaded configuration and nothing
   * should: there, `update()` runs inside the pointerdown's own call
   * stack and the browser sees the focus as the gesture's.
   */
  raiseKeyboard(): void {
    if (this.disposed || this.state === null) {
      return;
    }
    const field = this.field;
    if (this.doc.activeElement !== field) {
      field.focus({ preventScroll: true });
      return;
    }
    this.refocusing = true;
    try {
      field.blur();
      field.focus({ preventScroll: true });
    } finally {
      this.refocusing = false;
    }
  }

  /**
   * Describes the focused editable on this element, for the
   * accessibility mirror (`SemanticsMirror`).
   *
   * The textarea is `aria-hidden` by default because an unlabelled
   * text box floating over an application is noise; when the mirror
   * hands it a record it stops being unlabelled, and becomes the one
   * element that is both what the assistive technology reads and what
   * the person is really typing into. That the two cannot disagree is
   * the reason the field's semantics live here rather than on a second
   * element beside it.
   *
   * Nothing of the record's value is written: the element's own value
   * is the field's text (a secret field's mask), and that is what a
   * screen reader reads.
   */
  describe(record: UiSemanticsRecord | null, activeDescendant?: string, controls?: string): void {
    if (this.disposed) {
      return;
    }
    this.described = [record, activeDescendant, controls];
    this.write(this.field, record, activeDescendant, controls);
  }

  private write(
    textarea: HTMLTextAreaElement | HTMLInputElement,
    record: UiSemanticsRecord | null,
    activeDescendant?: string,
    controls?: string
  ): void {
    if (record === null) {
      textarea.setAttribute('aria-hidden', 'true');
      for (const attribute of [
        'role',
        'aria-label',
        'aria-description',
        'aria-required',
        'aria-invalid',
        'aria-readonly',
        'aria-disabled',
        'aria-expanded',
        'aria-activedescendant',
        'aria-controls',
        'aria-autocomplete'
      ]) {
        textarea.removeAttribute(attribute);
      }
      return;
    }
    textarea.removeAttribute('aria-hidden');
    setOrClear(textarea, 'role', record.role);
    setOrClear(textarea, 'aria-label', record.label);
    setOrClear(textarea, 'aria-description', record.description);
    const states = new Set(record.states ?? []);
    setOrClear(textarea, 'aria-required', states.has('required') ? 'true' : undefined);
    setOrClear(textarea, 'aria-invalid', states.has('invalid') ? 'true' : undefined);
    setOrClear(textarea, 'aria-readonly', states.has('readonly') ? 'true' : undefined);
    setOrClear(textarea, 'aria-disabled', record.disabled === true ? 'true' : undefined);
    // A field that opens a list (a combobox) keeps focus while a
    // highlight moves through the list; these say the list is open,
    // which list it is, that it suggests, and which option the
    // highlight is on.
    setOrClear(
      textarea,
      'aria-expanded',
      states.has('expanded') ? 'true' : states.has('collapsed') ? 'false' : undefined
    );
    setOrClear(textarea, 'aria-activedescendant', activeDescendant);
    setOrClear(textarea, 'aria-controls', controls);
    setOrClear(textarea, 'aria-autocomplete', record.autocomplete);
  }

  dispose(): void {
    if (this.disposed) {
      return;
    }
    this.disposed = true;
    this.settle();
    this.detach();
    this.state = null;
    this.marks?.clear();
    this.textarea.remove();
    this.password?.remove();
  }

  /**
   * Loads `SpellingMarks` for the first spellchecked field. Not where a
   * finger points: a phone's keyboard marks and corrects what is typed
   * itself, and composes every word, which has the element at the caret.
   */
  private askForMarks(faces: readonly EditingLookFace[] = []): void {
    if (this.marks === null) {
      this.faces = [...this.faces, ...faces];
    }
    if (this.marksAsked || this.view?.matchMedia?.('(pointer: coarse)').matches !== false) {
      return;
    }
    this.marksAsked = true;
    void import('./SpellingMarks').then(({ SpellingMarks }) => {
      if (this.disposed) {
        return;
      }
      this.marks = new SpellingMarks(this.textarea, this.canvas, this.faces);
      if (this.state !== null) {
        this.position(this.state);
        this.mirror(this.state);
        this.marks.check();
      }
    }, noMarks);
  }

  /**
   * Puts the element where the caret is, so the IME window opens there,
   * or over the whole of a spellchecked field while no IME is open.
   */
  private position(state: EditingState): void {
    if (this.marks?.lay(state, this.composing) === true) {
      return;
    }
    const rect = this.canvas.getBoundingClientRect();
    const height = Math.max(1, state.caret.height);
    const left = rect.left + Math.min(Math.max(0, state.caret.x), Math.max(0, rect.width - 1));
    const top = rect.top + Math.min(Math.max(0, state.caret.y), Math.max(0, rect.height - height));
    const style = this.field.style;
    style.left = `${left}px`;
    style.top = `${top}px`;
    style.height = `${height}px`;
    style.fontSize = `${Math.max(1, Math.round(height * 0.75))}px`;
    style.lineHeight = `${height}px`;
  }

  /** Mirrors the runtime's text and selection, except while the IME owns the element. */
  private mirror(state: EditingState): void {
    if (this.composing) {
      return;
    }
    const textarea = this.field;
    const whole = textarea.value !== state.text && this.marks?.write(state.text) !== true;
    if (whole) {
      textarea.value = state.text;
    }
    const direction = state.selectionDirection ?? 'forward';
    if (
      textarea.selectionStart !== state.selectionStart ||
      textarea.selectionEnd !== state.selectionEnd ||
      (state.selectionEnd > state.selectionStart && textarea.selectionDirection !== direction)
    ) {
      try {
        textarea.setSelectionRange(state.selectionStart, state.selectionEnd, direction);
      } catch {
        // Some engines throw for an offset past the value; the next
        // state will be consistent.
      }
    }
    this.marks?.settle(whole);
    this.noteSelection();
  }

  /**
   * The range the browser selected in the element for the edit it is
   * about to make, or null when the selection is still the runtime's.
   *
   * A spelling suggestion, an iOS autocorrection and an accent picked
   * from the Mac's press-and-hold menu all select what they replace and
   * then insert over it, some of them as plain `insertText`. The
   * runtime's caret has not moved, so an insertion there leaves the old
   * word beside the new one. A key's own move of the selection is not
   * one of these: the runtime hears that key too, and may move
   * elsewhere, as in a wrapped field.
   */
  private chosenRange(): UiReplacedRange | null {
    const { value, selectionStart, selectionEnd } = this.field;
    const start = selectionStart ?? 0;
    const end = selectionEnd ?? start;
    if (start === end || (start === this.known[0] && end === this.known[1])) {
      return null;
    }
    return { start, end, text: value.slice(start, end) };
  }

  /**
   * Tells the runtime where the platform put the element's caret or
   * selection without a key: a phone's space bar slid along, the text
   * tools of its keyboard. There is no input event for it, only the
   * element's selection being somewhere else, told of a moment later; so
   * every edit asks first, or what is typed next lands at the old caret.
   *
   * Only where a finger points. At a desk the keys and the mouse move
   * the caret, the runtime hears both, and it may put the caret
   * elsewhere than the element does, as in a wrapped field. A keyboard
   * joined to a tablet is the same, so a move by a key is left alone.
   */
  private readonly followSelection = (): void => {
    const { state, field } = this;
    const [start, end] = this.known;
    if (
      state === null ||
      (field.selectionStart === start && field.selectionEnd === end) ||
      this.composing ||
      this.unsettled ||
      this.marks?.writing === true ||
      this.doc.activeElement !== field ||
      field.value !== state.text ||
      this.view?.matchMedia?.('(pointer: coarse)').matches !== true
    ) {
      return;
    }
    this.noteSelection();
    if (Date.now() - this.caretKeyAt > ANSWER_MS) {
      this.reported.push(this.known.join());
      this.reportedAt = Date.now();
      this.sink.select?.(...this.known);
    }
  };

  /**
   * Whether a state is the answer to a place the platform's caret has
   * since left. Put back there, the caret would jump about under a
   * finger that is still sliding.
   */
  private overtaken(state: EditingState): boolean {
    const at = this.reported.lastIndexOf(`${state.selectionStart},${state.selectionEnd}`);
    const later =
      at >= 0 &&
      at < this.reported.length - 1 &&
      state.text === this.field.value &&
      Date.now() - this.reportedAt < ANSWER_MS;
    this.reported = later ? this.reported.slice(at + 1) : [];
    return later;
  }

  /** The element's text went ahead of the runtime's, which is put back if no state follows: an edit the app refused. */
  private goAhead(): void {
    this.settle();
    this.unsettled = true;
    this.settling = setTimeout(() => {
      this.unsettled = false;
      this.restore();
    }, ANSWER_MS);
  }

  private settle(): void {
    clearTimeout(this.settling);
    this.unsettled = false;
  }

  /**
   * A delete by a phone's keyboard, as Chrome for Android makes one: a
   * key with no name, then the text before the caret (or after it)
   * selected in the element and deleted there, which no `preventDefault`
   * stops. One character is asked for as Backspace would ask, so a state
   * still on its way cannot put it in the wrong place; more than one (a
   * held key taking words, a swipe over it) goes with what was taken.
   */
  private deletedByKeyboard(type: string): void {
    const { value, selectionStart, selectionEnd } = this.field;
    const start = selectionStart ?? 0;
    const end = selectionEnd ?? start;
    const [from, to] = this.known;
    const text = value.slice(start, end);
    if (start === end || (start === from && end === to) || (end === from && from === to && [...text].length === 1)) {
      this.sink.beforeInput(type, null);
    } else {
      this.sink.beforeInput(type, null, { start, end, text });
    }
    // Where the element's caret is once it has deleted.
    this.known = [start, start];
    this.goAhead();
  }

  /** Notes the element's selection as one the runtime set or will hear about. */
  private noteSelection(): void {
    this.known = [this.field.selectionStart ?? 0, this.field.selectionEnd ?? 0];
  }

  /** Puts the runtime's text and selection back after the browser touched them. */
  private restore(): void {
    if (this.state !== null) {
      this.mirror(this.state);
    }
  }

  /** Listens to one of the two elements; each has the same listeners. */
  private listen(textarea: HTMLTextAreaElement | HTMLInputElement): () => void {
    const onBeforeInput = (event: Event): void => {
      if (this.marks?.writing === true) {
        // The runtime's own text, on its way in.
        return;
      }
      const input = event as InputEvent;
      const type = input.inputType;
      this.replacing = null;
      if (COMPOSITION_INPUT_TYPES.has(type) || this.composing) {
        // Not cancelable, and carried by the composition events.
        return;
      }
      // Over a selection some keyboards type nothing rather than delete.
      const nothing = type === 'insertText' && !input.data && textarea.selectionStart !== textarea.selectionEnd;
      if (this.unnamedKey && (nothing || (type.startsWith('delete') && KEY_INPUT_TYPES.has(type)))) {
        event.preventDefault();
        this.deletedByKeyboard(nothing ? 'deleteContentBackward' : type);
        return;
      }
      if (textarea.selectionStart === textarea.selectionEnd) {
        this.followSelection();
      }
      const chosen = type === 'insertText' || type === 'insertReplacementText' ? this.chosenRange() : null;
      if (type === 'insertReplacementText' && chosen === null) {
        // The browser has not said which word yet (WebKit moves the
        // selection to it only as it applies the edit), so it is let
        // apply it here, and `onInput` reads what changed.
        this.replacing = { value: textarea.value, data: input.data ?? null };
        return;
      }
      event.preventDefault();
      if (chosen !== null) {
        this.sink.beforeInput(type, input.data ?? null, chosen);
        this.restore();
        return;
      }
      if (KEY_INPUT_TYPES.has(type) || type === 'insertFromPaste') {
        // Deletes, newlines and undo come from the keys; paste from the
        // paste event.
        return;
      }
      this.sink.beforeInput(type, input.data ?? null);
    };

    const onCompositionStart = (): void => {
      this.followSelection();
      this.composing = true;
      // Empty, so the composition text is the whole value and the
      // element's caret — where the IME opens — is at its top-left.
      textarea.value = '';
      if (this.state !== null) {
        this.position(this.state);
      }
      this.sink.compositionStart();
    };

    const onInput = (): void => {
      if (this.marks?.writing === true) {
        return;
      }
      if (!this.composing) {
        const replacing = this.replacing;
        this.replacing = null;
        if (replacing !== null) {
          const edit = replacementBetween(replacing.value, textarea.value, replacing.data);
          if (edit !== null) {
            this.sink.beforeInput('insertReplacementText', edit.data, edit.replaces);
          }
          this.restore();
        }
        return;
      }
      const text = textarea.value;
      const caret = textarea.selectionStart ?? text.length;
      this.sink.compositionUpdate(text, Math.max(0, Math.min(caret, text.length)));
    };

    const onCompositionEnd = (event: Event): void => {
      if (!this.composing) {
        return;
      }
      this.composing = false;
      // The browser moves its caret past what it committed, in a text the runtime's will replace.
      this.goAhead();
      const text = (event as CompositionEvent).data ?? textarea.value;
      this.sink.compositionEnd(text);
      if (this.state !== null) {
        this.mirror(this.state);
      }
    };

    const onCopy = (event: Event): void => {
      const clipboard = (event as ClipboardEvent).clipboardData;
      const state = this.state;
      if (clipboard === null || state === null) {
        return;
      }
      event.preventDefault();
      if (state.secret === true) {
        // A secret field gives the clipboard nothing, and leaves what
        // was on it there, as a password input does.
        return;
      }
      // A surface may say what a copy takes (its whole line, with
      // nothing selected; several selections joined); else the
      // selected text.
      clipboard.setData('text/plain', state.clipboard ?? state.text.slice(state.selectionStart, state.selectionEnd));
      // HTML too when the field's editing group gave some, so a copy
      // into a document or an email keeps its formatting. It describes
      // the selection the state carries, which is the one being copied.
      if (state.html !== undefined) {
        clipboard.setData('text/html', state.html);
      }
    };

    const onCut = (event: Event): void => {
      const state = this.state;
      onCopy(event);
      if (
        state !== null &&
        state.secret !== true &&
        (state.clipboard !== undefined ? state.clipboard.length > 0 : state.selectionEnd > state.selectionStart)
      ) {
        this.sink.beforeInput('deleteByCut', null);
      }
    };

    const onKeyDown = (event: Event): void => {
      const key = event as KeyboardEvent;
      this.followSelection();
      this.noteSelection();
      this.unnamedKey = key.keyCode === 229 && !key.isComposing;
      const moves = CARET_KEYS.test(key.key) || key.ctrlKey || key.metaKey || key.altKey;
      this.caretKeyAt = moves && !this.unnamedKey ? Date.now() : 0;
      this.sink.keyDown?.(key);
    };
    const onKeyUp = (event: Event): void => {
      this.sink.keyUp?.(event as KeyboardEvent);
    };

    const onBlur = (event: Event): void => {
      if (this.refocusing) {
        // Our own blur, half of retaking focus inside a gesture. The
        // person has not left anything.
        return;
      }
      // Focus moved within the page (not the window losing focus, which
      // also blurs) to something other than the canvas: the app's
      // editable should stop showing a caret.
      const related = (event as FocusEvent).relatedTarget;
      if (this.state !== null && this.doc.hasFocus() && related !== this.canvas && !this.owns(related)) {
        this.sink.blur();
      }
    };

    textarea.addEventListener('beforeinput', onBeforeInput);
    textarea.addEventListener('compositionstart', onCompositionStart);
    textarea.addEventListener('input', onInput);
    textarea.addEventListener('compositionend', onCompositionEnd);
    textarea.addEventListener('paste', this.onPaste);
    textarea.addEventListener('copy', onCopy);
    textarea.addEventListener('cut', onCut);
    textarea.addEventListener('keydown', onKeyDown);
    textarea.addEventListener('keyup', onKeyUp);
    textarea.addEventListener('blur', onBlur);
    // The field holds the page's focus while the app's field is edited,
    // so the Menu key or Shift+F10 asks the browser for the menu of a
    // hidden textarea. The app opens its own for the same key.
    textarea.addEventListener('contextmenu', suppressMenu);

    return () => {
      textarea.removeEventListener('beforeinput', onBeforeInput);
      textarea.removeEventListener('compositionstart', onCompositionStart);
      textarea.removeEventListener('input', onInput);
      textarea.removeEventListener('compositionend', onCompositionEnd);
      textarea.removeEventListener('paste', this.onPaste);
      textarea.removeEventListener('copy', onCopy);
      textarea.removeEventListener('cut', onCut);
      textarea.removeEventListener('keydown', onKeyDown);
      textarea.removeEventListener('keyup', onKeyUp);
      textarea.removeEventListener('blur', onBlur);
      textarea.removeEventListener('contextmenu', suppressMenu);
    };
  }

  /** The static text a drag selected, as the runtime last said; see `setSelectedText`. */
  private selectedText = '';

  /**
   * Keeps the text selected on the canvas outside any field.
   *
   * A `copy` event, from the Edit menu or the page's own Cmd+C, has to
   * be answered in the task that fires it. The selection is the
   * runtime's, possibly a thread away, so the runtime says what it is
   * as it changes, and `copy` reads it from here.
   */
  setSelectedText(text: string): void {
    this.selectedText = text;
  }

  /** What a `copy` aimed at the canvas takes; empty when nothing is selected. */
  get selection(): string {
    return this.selectedText;
  }

  private readonly onPaste = (event: Event): void => {
    const clipboard = (event as ClipboardEvent).clipboardData;
    event.preventDefault();
    const text = clipboard?.getData('text/plain') ?? '';
    // The HTML as well, when the clipboard has it: a copy from a web
    // page or a document carries headings, lists and links there, and
    // an editor that keeps structure wants them.
    const html = clipboard?.getData('text/html') ?? '';
    if (text.length > 0 || html.length > 0) {
      this.sink.paste(text, html.length > 0 ? html : null);
    }
  };

  private listenWindow(): () => void {
    /**
     * A paste aimed at the canvas rather than at the field.
     *
     * When no editable has focus this proxy blurs and hands focus back
     * to the canvas, so the browser fires `paste` there — and the
     * listener on the field's element never hears it. The
     * text was dropped before it reached the application at all, which
     * is half of why a grid could not be pasted into; the other half
     * was `UiEditingController.paste` having nowhere to send it.
     *
     * The two listeners cannot both fire for one paste: the event goes
     * to whichever element has focus, and only one of them ever does.
     */
    const onCanvasPaste = (event: Event): void => {
      if (this.owns(this.doc.activeElement)) {
        return;
      }
      this.onPaste(event);
    };

    /**
     * A copy while the canvas holds focus: the Edit menu, or Cmd+C. The
     * browser aims it at the selection's node, not the focused one, and
     * a canvas has no selection, so it arrives at the body; the listener
     * is the document's and keys on the focus. The browser's own copy
     * had nothing to take from a canvas, so it did nothing here. Answered
     * from the text the runtime selected; nothing selected leaves the
     * event alone.
     */
    const onCopy = (event: Event): void => {
      if (this.doc.activeElement === this.canvas) {
        answerCopy(event, this.selectedText);
      }
    };

    const onReposition = (): void => {
      if (this.state !== null) {
        this.position(this.state);
      }
    };
    this.view?.addEventListener('scroll', onReposition, { capture: true, passive: true });
    this.view?.addEventListener('resize', onReposition);
    this.canvas.addEventListener('paste', onCanvasPaste);
    this.doc.addEventListener('copy', onCopy);
    return () => {
      this.canvas.removeEventListener('paste', onCanvasPaste);
      this.doc.removeEventListener('copy', onCopy);
      this.view?.removeEventListener('scroll', onReposition, { capture: true });
      this.view?.removeEventListener('resize', onReposition);
    };
  }
}

/**
 * What one replacement turned `before` into `after`, or null when they
 * are the same. `data` is the text the browser said it was putting in:
 * the change is reported as that whole word where it can be, so that
 * "teh" corrected is "the" in place of "teh" and not "he" in place of
 * "eh", which is all that differs.
 */
export function replacementBetween(
  before: string,
  after: string,
  data: string | null
): { readonly data: string; readonly replaces: UiReplacedRange } | null {
  if (before === after) {
    return null;
  }
  const shorter = Math.min(before.length, after.length);
  let prefix = 0;
  while (prefix < shorter && before[prefix] === after[prefix]) {
    prefix++;
  }
  let suffix = 0;
  while (suffix < shorter - prefix && before[before.length - 1 - suffix] === after[after.length - 1 - suffix]) {
    suffix++;
  }
  let start = prefix;
  let end = after.length - suffix;
  if (data !== null) {
    for (let at = Math.max(0, end - data.length); at <= prefix; at++) {
      if (after.startsWith(data, at)) {
        start = at;
        end = Math.max(end, at + data.length);
        break;
      }
    }
  }
  const tail = after.length - end;
  return {
    data: after.slice(start, end),
    replaces: { start, end: before.length - tail, text: before.slice(start, before.length - tail) }
  };
}

/**
 * Puts `text` on a `copy` event's clipboard and takes the event over, so
 * the browser does not copy its own (empty) selection over it. Returns
 * whether it did: with no text, or no clipboard data on the event, the
 * event is left as it came.
 */
export function answerCopy(event: Event, text: string): boolean {
  const clipboard = (event as ClipboardEvent).clipboardData;
  if (text.length === 0 || clipboard === null || clipboard === undefined) {
    return false;
  }
  clipboard.setData('text/plain', text);
  event.preventDefault();
  return true;
}

/**
 * Reads the system clipboard's text from the main thread; null where
 * the browser has no async clipboard or refuses (no secure context, no
 * focus, or the person said no to its prompt). It never rejects.
 */
export function readClipboard(): Promise<string | null> {
  const clipboard = typeof navigator !== 'undefined' ? navigator.clipboard : undefined;
  if (clipboard === undefined || typeof clipboard.readText !== 'function') {
    return Promise.resolve(null);
  }
  return clipboard.readText().then(
    text => text,
    () => null
  );
}

/**
 * Writes a PNG to the system clipboard from the main thread, with text
 * beside it for a place that takes no pictures, and answers whether it
 * got there. Needs `ClipboardItem` and a secure context, and in some
 * browsers a gesture still in hand; false when any is missing. Unlike
 * text there is no fallback. It never rejects.
 */
export function writeClipboardImage(png: Uint8Array, text = ''): Promise<boolean> {
  const clipboard = typeof navigator !== 'undefined' ? navigator.clipboard : undefined;
  const Item = (globalThis as { ClipboardItem?: typeof ClipboardItem }).ClipboardItem;
  if (clipboard === undefined || typeof clipboard.write !== 'function' || Item === undefined) {
    return Promise.resolve(false);
  }
  try {
    const parts: Record<string, Blob> = {
      'image/png': new Blob([png as Uint8Array<ArrayBuffer>], { type: 'image/png' })
    };
    if (text !== '') {
      parts['text/plain'] = new Blob([text], { type: 'text/plain' });
    }
    return clipboard.write([new Item(parts)]).then(
      () => true,
      () => false
    );
  } catch {
    return Promise.resolve(false);
  }
}

/**
 * Writes text to the system clipboard from the main thread, and answers
 * whether it got there. The async API needs a secure context and, in
 * some browsers, a recent user gesture; the `execCommand` fallback
 * covers the rest. False means both refused. It never rejects.
 */
export function writeClipboard(text: string, doc: Document = document): Promise<boolean> {
  const clipboard = typeof navigator !== 'undefined' ? navigator.clipboard : undefined;
  if (clipboard !== undefined && typeof clipboard.writeText === 'function') {
    return clipboard.writeText(text).then(
      () => true,
      () => copyWithExecCommand(text, doc)
    );
  }
  return Promise.resolve(copyWithExecCommand(text, doc));
}

function copyWithExecCommand(text: string, doc: Document): boolean {
  const previous = doc.activeElement as HTMLElement | null;
  const scratch = doc.createElement('textarea');
  scratch.value = text;
  scratch.style.position = 'fixed';
  scratch.style.opacity = '0';
  doc.body.appendChild(scratch);
  scratch.select();
  try {
    // False when the browser refused, which it says rather than throws;
    // a document without the command at all throws.
    return doc.execCommand('copy');
  } catch {
    return false;
  } finally {
    scratch.remove();
    previous?.focus?.({ preventScroll: true });
  }
}

function setOrClear(element: HTMLElement, attribute: string, value: string | undefined): void {
  if (value === undefined) {
    element.removeAttribute(attribute);
  } else if (element.getAttribute(attribute) !== value) {
    // Only a change: Chromium drops a check it was about to make when `spellcheck` is written, whatever to.
    element.setAttribute(attribute, value);
  }
}

/** Keeps the browser's menu for a stand-in element out of the way of the app's own. */
function suppressMenu(event: Event): void {
  event.preventDefault();
}

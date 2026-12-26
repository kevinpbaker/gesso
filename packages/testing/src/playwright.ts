/**
 * Playwright, taught to press what a Gesso canvas draws.
 *
 * A Gesso control is pixels on a canvas, and what a locator finds is its
 * element in the accessibility mirror: the hidden tree the shell keeps
 * over the canvas for screen readers (`SemanticsMirror` in
 * `gesso-framework`). The mirror never takes the pointer, so Playwright
 * finds the button, sees that a press at its centre would land on the
 * canvas instead, and waits for that to change until the test times out.
 *
 * `withGesso` changes the page's locators and nothing about the app. A
 * press on an element of the mirror is done in three parts:
 *
 *   1. **The app brings the control into view**, and says where it is.
 *      The scrolling is the app's, and the mirror's box alone is not to
 *      be trusted: a control outside every scroll container that moved
 *      out of sight keeps the last one it had on screen.
 *   2. **Playwright checks it, on the mirror.** That one element can be
 *      hit for as long as this takes, and the action runs as a trial. So
 *      the waiting for it to be visible, enabled and still is
 *      Playwright's, and so is what it says when it gives up.
 *   3. **The press lands on the canvas.** The app is asked what a press at
 *      that point would reach. Once that is the control, the action runs
 *      by position. The browser sends the canvas real, trusted events, so
 *      the press takes the path a person's does: hit testing, focus,
 *      gestures and all.
 *
 * Making the mirror clickable for good would be shorter and prove less.
 * A click on a mirrored element is what an assistive technology sends,
 * and it reaches the app as a request to press that node, whatever a
 * pointer would have hit.
 *
 * Nothing here imports Playwright, not even its types: the parts it needs
 * are written out below, so the package has no Playwright version of its
 * own to disagree with the application's.
 *
 * The functions passed to `evaluate` run in the page. Playwright sends
 * their source, so none of them can use anything from this module.
 */

/** As much of a Playwright `Page` as `withGesso` uses. */
export interface PlaywrightPage {
  addInitScript(script: () => void): Promise<unknown>;
  frames(): readonly { evaluate(script: () => void): Promise<unknown> }[];
  locator(selector: string): object;
}

/** A Playwright `JSHandle`, as used here. */
interface Handle<T> {
  evaluate<R, A>(run: (value: T, arg: A) => R, arg: A): Promise<Awaited<R>>;
  dispose(): Promise<void>;
}

type Options = { force?: boolean; trial?: boolean; timeout?: number } & Record<string, unknown>;

/** A Playwright `Locator`, as used here. */
interface Locator {
  page(): PlaywrightPage & { keyboard: Keyboard };
  locator(selector: string): Locator;
  evaluate<R, A>(run: (element: Element, arg: A) => R, arg: A, options?: { timeout?: number }): Promise<Awaited<R>>;
  evaluateHandle<R, A>(
    run: (element: Element, arg: A) => R,
    arg: A,
    options?: { timeout?: number }
  ): Promise<Handle<Awaited<R>>>;
  waitFor(options: { state: 'attached'; timeout?: number }): Promise<void>;
}

interface Keyboard {
  press(key: string, options?: { delay?: number }): Promise<void>;
  type(text: string, options?: { delay?: number }): Promise<void>;
  insertText(text: string): Promise<void>;
}

/** One of a locator's own methods, as Playwright wrote it. */
type Original = (this: Locator, ...args: unknown[]) => Promise<unknown>;

/** The pages `withGesso` was given. A locator of any other page behaves as Playwright wrote it. */
const pages = new WeakSet<object>();

/** The `Locator` prototypes already changed: one for each copy of Playwright in the process. */
const taught = new WeakSet<object>();

/**
 * Makes a page's locators work on what Gesso draws.
 *
 * Give it the page before the test uses it. It returns the same page, so
 * it fits in a fixture:
 *
 * ```ts
 * import { test as base } from '@playwright/test';
 * import { withGesso } from 'gesso-testing/playwright';
 *
 * export const test = base.extend({
 *   page: async ({ page }, use) => use(await withGesso(page))
 * });
 * ```
 *
 * After it, `click`, `dblclick`, `hover`, `tap`, `dragTo`, `check`,
 * `uncheck`, `setChecked`, `fill`, `clear`, `press`, `pressSequentially`,
 * `focus`, `blur` and `inputValue` work on a mirrored element. On an
 * ordinary element, and on a page it was not given, they do what they
 * always did.
 */
export async function withGesso<P extends PlaywrightPage>(page: P): Promise<P> {
  if (!pages.has(page)) {
    pages.add(page);
    teach(Object.getPrototypeOf(page.locator('html')) as Record<string, Original>);
    await page.addInitScript(preparePage);
    // The documents already open, which an init script comes too late for.
    await Promise.all(page.frames().map(frame => frame.evaluate(preparePage)));
  }
  return page;
}

/**
 * Runs in each document as it starts, and settles two things.
 *
 * A mirrored element clips what is inside it, and a control drawn past the
 * edge of what holds it would be cut out of Playwright's reach, though the
 * app draws it and takes its presses. So in a test nothing in the mirror
 * clips. It is there to stop a browser scrolling an element, and one that
 * overflows visibly cannot be scrolled either. The elements of the app's
 * scroll containers are left as they are: they do scroll, and are where
 * they are because of it.
 *
 * And the field being edited is on the page twice: as its mirrored element,
 * and as the hidden field the shell gives it for the keyboard, which has
 * the same role and name while it is focused. Every locator for a focused
 * field would match both and fail Playwright's strict mode. Here the
 * hidden one gives up its role and name, and keeps the name in
 * `data-gesso-field`.
 */
function preparePage(): void {
  const prepare = (): void => {
    const doc = document as Document & { [key: symbol]: boolean | undefined };
    const prepared = Symbol.for('gesso-testing.playwright');
    if (doc[prepared] === true) {
      return;
    }
    doc[prepared] = true;

    const sheet = new CSSStyleSheet();
    sheet.replaceSync('[data-gesso-semantics] :not([data-gesso-scroll]) { overflow: visible !important }');
    doc.adoptedStyleSheets = [...doc.adoptedStyleSheets, sheet];

    const settle = (field: Element): void => {
      if (field.getAttribute('aria-hidden') !== 'true') {
        field.setAttribute('data-gesso-field', field.getAttribute('aria-label') ?? '');
        field.removeAttribute('role');
        field.removeAttribute('aria-label');
        field.setAttribute('aria-hidden', 'true');
      } else {
        field.removeAttribute('data-gesso-field');
      }
    };
    const fields = new MutationObserver(records => {
      for (const field of new Set(records.map(record => record.target as Element))) {
        settle(field);
      }
      // What `settle` wrote is not news.
      fields.takeRecords();
    });
    const watched = new WeakSet<Element>();
    const watch = (): void => {
      for (const field of doc.querySelectorAll('[data-gesso-editing]')) {
        if (!watched.has(field)) {
          watched.add(field);
          settle(field);
          fields.observe(field, { attributeFilter: ['aria-hidden', 'aria-label', 'role'] });
        }
      }
    };
    // The shell appends each hidden field to the body itself.
    new MutationObserver(records => {
      if (records.some(record => record.target === doc.body)) {
        watch();
      }
    }).observe(doc, { childList: true, subtree: true });
    watch();
  };
  prepare();
  // Firefox runs this in a new iframe while it still holds the empty
  // document it starts with, and does not run it again for the page that
  // takes its place in the same window.
  window.addEventListener('DOMContentLoaded', prepare, { once: true });
}

/** What `hold` found, kept in the page for the length of one action. */
interface Held {
  /** Whether the element is one of the mirror's. If not, the rest does nothing. */
  readonly mirrored: boolean;
  /**
   * The checks have passed. Takes the element out of the pointer's way
   * and waits until a press would reach it, or says what it would reach
   * instead.
   */
  press(waitMs: number): Promise<string | null>;
  /** The action is over, however it ended. */
  release(): void;
}

/** Has the app bring an element into view, then lets Playwright's checks hit it. */
async function hold(element: Element): Promise<Held> {
  if (element.closest('[data-gesso-semantics]') === null) {
    return { mirrored: false, press: () => Promise.resolve(null), release() {} };
  }
  const { style } = element as HTMLElement;
  const pause = (ms: number): Promise<void> => new Promise(resolve => setTimeout(resolve, ms));

  /** What a press would reach now: an element of the mirror, null for something else, undefined for no answer. */
  const ask = (): Promise<Element | null | undefined> =>
    new Promise(resolve => {
      const answered = (event: Event): void => {
        clearTimeout(late);
        resolve((event as CustomEvent<Element | null>).detail);
      };
      const late = setTimeout(() => {
        element.removeEventListener('gesso-reached', answered);
        resolve(undefined);
      }, 2000);
      element.addEventListener('gesso-reached', answered, { once: true });
      element.dispatchEvent(new CustomEvent('gesso-reveal', { bubbles: true }));
    });

  /**
   * An element of the page's own over the middle of the control: a banner,
   * say. The mirror stands over those too, so Playwright's checks on it
   * cannot see one, and the app cannot either. With the mirror out of the
   * way, what is there should be a canvas.
   */
  const overlay = (): Element | null => {
    const box = element.getBoundingClientRect();
    const at = [box.x + box.width / 2, box.y + box.height / 2] as const;
    let top = document.elementFromPoint(...at);
    while (top?.shadowRoot) {
      top = top.shadowRoot.elementFromPoint(...at);
    }
    return top instanceof HTMLCanvasElement ? null : top;
  };

  // An answer comes from the last layout, so one that scrolled something
  // is out of date. Two that agree are not.
  const started = performance.now();
  let place = '';
  while (performance.now() - started < 3000) {
    if ((await ask()) === undefined) {
      break;
    }
    const { x, y, width, height } = element.getBoundingClientRect();
    const now = [x, y, width, height].join();
    if (now === place) {
      break;
    }
    place = now;
    await pause(20);
  }
  style.setProperty('pointer-events', 'auto', 'important');

  return {
    mirrored: true,
    async press(waitMs) {
      style.setProperty('pointer-events', 'none');
      const deadline = performance.now() + waitMs;
      for (;;) {
        const reached = await ask();
        const over = overlay();
        // Itself, or something in it. Or what it is in, as a range slider's
        // thumbs are named and the slider takes the press for them.
        // Nothing reaches a disabled control, which may be hovered all the same.
        const clear =
          reached === undefined ||
          element.contains(reached) ||
          reached?.contains(element) === true ||
          element.getAttribute('aria-disabled') === 'true';
        if (clear && over === null) {
          return null;
        }
        if (performance.now() > deadline) {
          if (over !== null) {
            return `the page's own ${(over.cloneNode(false) as Element).outerHTML.slice(0, 120)}, which is over the canvas`;
          }
          const role = reached?.getAttribute('role') ?? 'something with no role';
          const name = reached?.getAttribute('aria-label') ?? reached?.textContent ?? '';
          return `${name === '' ? role : `${role} "${name.slice(0, 80)}"`}, which the app draws over it`;
        }
        await pause(50);
      }
    },
    release() {
      style.setProperty('pointer-events', 'none');
    }
  };
}

/** The options for a later step of an action, with the time the earlier ones took gone from its timeout. */
function budget(options: Options): () => Options {
  const { timeout } = options;
  if (timeout === undefined || timeout === 0) {
    return () => options;
  }
  // Counted from the first step, so that a locator that matches nothing says the timeout the test gave.
  let deadline: number | undefined;
  return () => {
    deadline ??= Date.now() + timeout;
    // Never zero, which is Playwright's word for no timeout at all.
    return { ...options, timeout: Math.max(1, deadline - Date.now()) };
  };
}

/**
 * Runs a step under the name of the action it is part of, so a locator
 * that matches nothing says `locator.click: Timeout` whichever step it
 * was that waited for it.
 */
async function as<T>(action: string, run: () => Promise<T>): Promise<T> {
  try {
    return await run();
  } catch (error) {
    if (error instanceof Error) {
      const message = error.message;
      error.message = message.replace(/^locator\.\w+(?=:)/, `locator.${action}`);
      error.stack = error.stack?.replace(message, error.message);
    }
    throw error;
  }
}

/** The part of an action's options that its reads take. */
const waiting = (options: Options): { timeout?: number } =>
  options.timeout === undefined ? {} : { timeout: options.timeout };

/**
 * How long a press waits for whatever covers its control to go, when the
 * action has no timeout of its own. Playwright's default is not to be read
 * from here, and to wait for ever would leave only the test's timeout to
 * fail, which says nothing about why.
 */
const COVERED_MS = 5000;

/** Holds each locator's element, runs an action on them, and lets go. */
async function holding<T>(
  action: string,
  locators: readonly Locator[],
  left: () => Options,
  run: (mirrored: boolean, press: () => Promise<void>) => Promise<T>
): Promise<T> {
  const held: Handle<Held>[] = [];
  try {
    let mirrored = false;
    for (const locator of locators) {
      const one = await as(action, () => locator.evaluateHandle(hold, null, waiting(left())));
      held.push(one);
      mirrored = (await one.evaluate(value => value.mirrored, null)) || mirrored;
    }
    return await run(mirrored, async () => {
      const { timeout, position, sourcePosition } = left();
      // The app answers for the centre. A test that chose another point may
      // have done so because the centre is covered.
      const chosen = position !== undefined || sourcePosition !== undefined;
      const cover = await held.at(-1)!.evaluate((value, ms) => value.press(ms), chosen ? 0 : timeout || COVERED_MS);
      if (cover !== null && !chosen) {
        throw new Error(`locator.${action}: a press on ${String(locators.at(-1))} would reach ${cover}.`);
      }
      for (const one of held) {
        await one.evaluate(value => value.release(), null);
      }
    });
  } finally {
    for (const one of held) {
      // Not awaited: the press may have opened a dialog of the browser's,
      // which answers nothing until the test closes it, or left the page,
      // which has nothing to let go of.
      void one
        .evaluate(value => value.release(), null)
        .then(() => one.dispose())
        .catch(() => {});
    }
  }
}

/** `click`, `dblclick`, `hover` and `tap`. */
function pointing(action: string, original: Original): Original {
  return async function (this: Locator, given?: unknown) {
    const options = (given ?? {}) as Options;
    if (!pages.has(this.page()) || options.force === true) {
      return original.call(this, given);
    }
    const left = budget(options);
    return holding(action, [this], left, async (mirrored, press) => {
      if (!mirrored) {
        return original.call(this, left());
      }
      await original.call(this, { ...left(), trial: true });
      await press();
      if (options.trial !== true) {
        await original.call(this, { ...left(), force: true });
      }
    });
  };
}

/** `dragTo`, whose two ends may each be on the canvas or on the page. */
function dragging(original: Original, hover: Original): Original {
  return async function (this: Locator, to: unknown, given?: unknown) {
    const options = (given ?? {}) as Options;
    const target = to as Locator;
    if (!pages.has(this.page()) || options.force === true) {
      return original.call(this, target, given);
    }
    const left = budget(options);
    // The target first, so that what is in view at the end is the source.
    return holding('dragTo', [target, this], left, async (mirrored, press) => {
      if (!mirrored) {
        return original.call(this, target, left());
      }
      // Hovering is the same checks. A trial of the drag itself would let
      // go of the button over the target.
      const { sourcePosition, targetPosition } = options;
      await as('dragTo', () => hover.call(target, { ...waiting(left()), position: targetPosition, trial: true }));
      await as('dragTo', () => hover.call(this, { ...waiting(left()), position: sourcePosition, trial: true }));
      await press();
      if (options.trial !== true) {
        await original.call(this, target, { ...left(), force: true });
      }
    });
  };
}

/** Reads what kind of thing an element is, for the actions that are not a press. */
function look(element: Element): { kind: 'page' | 'field' | 'control'; checked: string | null; radio: boolean } {
  const role = element.getAttribute('role');
  const field =
    role === 'textbox' ||
    role === 'searchbox' ||
    role === 'spinbutton' ||
    // One that suggests is typed into. One that does not is a button with a list.
    (role === 'combobox' && element.hasAttribute('aria-autocomplete'));
  return {
    kind: element.closest('[data-gesso-semantics]') === null ? 'page' : field ? 'field' : 'control',
    checked: element.getAttribute('aria-checked'),
    radio: role === 'radio' || role === 'menuitemradio'
  };
}

/**
 * Puts the app's focus in a field, and waits for the hidden element that
 * takes its text to have the page's. Until it has, the browser has
 * nowhere to put a character and it is lost.
 */
async function edit(element: Element): Promise<boolean> {
  const LONGEST_MS = 2000;
  const name = element.getAttribute('aria-label') ?? '';
  const editing = (): boolean => {
    const field = document.activeElement;
    if (field === null || field.getAttribute('data-gesso-field') !== name) {
      return false;
    }
    // Two fields can share a name. The hidden one stands at the caret.
    const namesakes = [...document.querySelectorAll('[data-gesso-semantics] [role]')].filter(
      one => one.getAttribute('aria-label') === name && one.getAttribute('role') === element.getAttribute('role')
    );
    const box = element.getBoundingClientRect();
    const caret = field.getBoundingClientRect();
    const middle = caret.top + caret.height / 2;
    return (
      namesakes.length < 2 ||
      (caret.left >= box.left - 1 && caret.left <= box.right + 1 && middle >= box.top && middle <= box.bottom)
    );
  };
  if (editing()) {
    return true;
  }
  (element as HTMLElement).focus({ preventScroll: true });
  const started = performance.now();
  while (!editing()) {
    if (performance.now() - started > LONGEST_MS) {
      return false;
    }
    await new Promise(resolve => setTimeout(resolve, 10));
  }
  return true;
}

/** `edit`, as part of an action on a field. */
async function editing(action: string, field: Locator, left: () => Options): Promise<Keyboard> {
  if (!(await as(action, () => field.evaluate(edit, null, waiting(left()))))) {
    throw new Error(
      `locator.${action}: the app did not give ${String(field)} focus. It may be disabled, or behind an open dialog.`
    );
  }
  return field.page().keyboard;
}

/** Adds the helper's half to each method of one copy of Playwright's `Locator`. */
function teach(prototype: Record<string, Original>): void {
  if (taught.has(prototype)) {
    return;
  }
  taught.add(prototype);
  const was = originals(prototype);

  for (const action of ['click', 'dblclick', 'hover', 'tap'] as const) {
    prototype[action] = pointing(action, was[action]);
  }
  prototype.dragTo = dragging(was.dragTo, was.hover);
  const click = prototype.click;

  /**
   * Runs one of two versions of a method: Playwright's, or the one for
   * an element of the mirror that `run` takes on.
   */
  const either = (
    action: keyof typeof was,
    at: number,
    run: (this: Locator, seen: ReturnType<typeof look>, left: () => Options, args: unknown[]) => Promise<unknown>
  ): void => {
    const original = was[action];
    prototype[action] = async function (this: Locator, ...args: unknown[]) {
      if (!pages.has(this.page())) {
        return original.apply(this, args);
      }
      const left = budget((args[at] ?? {}) as Options);
      const seen = await as(action, () => this.evaluate(look, null, waiting(left())));
      const given = [...args];
      given[at] = left();
      return seen.kind === 'page' ? original.apply(this, given) : run.call(this, seen, left, given);
    };
  };

  /**
   * Playwright presses a checkbox and reads it straight back. A Gesso
   * app answers a frame or two later, from another thread, so this waits
   * for the answer.
   */
  const check = (action: 'check' | 'uncheck' | 'setChecked', at: number, wanted: (args: unknown[]) => boolean): void =>
    either(action, at, async function (seen, left, args) {
      const want = wanted(args);
      if ((seen.checked === 'true') === want) {
        return;
      }
      if (!want && seen.radio) {
        throw new Error(`locator.${action}: a radio button is unchecked by choosing another one in its group.`);
      }
      await as(action, () => click.call(this, left()));
      if (left().trial === true) {
        return;
      }
      const attribute = '@aria-checked="true"';
      const settled = this.locator(`xpath=self::*[${want ? attribute : `not(${attribute})`}]`);
      try {
        await settled.waitFor({ state: 'attached', timeout: Math.min(left().timeout || 5000, 5000) });
      } catch {
        throw new Error(`locator.${action}: pressing ${String(this)} did not change whether it is checked.`);
      }
    });
  check('check', 0, () => true);
  check('uncheck', 0, () => false);
  check('setChecked', 1, args => args[0] === true);

  const fill = async (action: 'fill' | 'clear', field: Locator, value: string, left: () => Options): Promise<void> => {
    if (left().force !== true) {
      await as(action, () => click.call(field, { ...waiting(left()), trial: true }));
      await as(action, () =>
        field.locator('xpath=self::*[not(@aria-readonly="true")]').waitFor({ state: 'attached', ...waiting(left()) })
      );
    }
    const keyboard = await editing(action, field, left);
    const before = await field.evaluate(valueOf, null);
    // Not `ControlOrMeta`, which is the test machine's key. The app goes by
    // the user agent (`detectEditingPlatform` in `gesso-core`), and a device
    // profile makes that another system's.
    const mac = await field.evaluate(() => /Mac|iPhone|iPad|iPod/.test(navigator.userAgent), null);
    await keyboard.press(mac ? 'Meta+A' : 'Control+A');
    await (value === '' ? keyboard.press('Delete') : keyboard.insertText(value));
    if (before !== value) {
      await field.evaluate(changed, before);
    }
  };
  either('fill', 1, function (seen, left, args) {
    return seen.kind === 'field' ? fill('fill', this, String(args[0]), left) : was.fill.apply(this, args);
  });
  either('clear', 0, function (seen, left, args) {
    return seen.kind === 'field' ? fill('clear', this, '', left) : was.clear.apply(this, args);
  });

  either('press', 1, async function (seen, left, args) {
    if (seen.kind !== 'field') {
      return was.press.apply(this, args);
    }
    const { delay } = left() as { delay?: number };
    await (await editing('press', this, left)).press(String(args[0]), { delay });
  });
  either('pressSequentially', 1, async function (seen, left, args) {
    if (seen.kind !== 'field') {
      return was.pressSequentially.apply(this, args);
    }
    const { delay } = left() as { delay?: number };
    await (await editing('pressSequentially', this, left)).type(String(args[0]), { delay });
  });

  either('focus', 0, async function (seen, left, args) {
    if (seen.kind !== 'field') {
      return was.focus.apply(this, args);
    }
    await editing('focus', this, left);
  });
  either('blur', 0, async function (seen, _left, args) {
    if (seen.kind !== 'field') {
      return was.blur.apply(this, args);
    }
    // DOM focus is on the hidden field, so that is what has to lose it.
    await this.evaluate(() => {
      const field = document.activeElement;
      if (field?.hasAttribute('data-gesso-field') === true) {
        (field as HTMLElement).blur();
      }
    }, null);
  });
  either('inputValue', 0, async function (seen, left, args) {
    return seen.kind === 'field' ? this.evaluate(valueOf, null, waiting(left())) : was.inputValue.apply(this, args);
  });
}

/** What a mirrored field says it holds. */
function valueOf(element: Element): string {
  return element.getAttribute('aria-valuetext') ?? element.getAttribute('aria-valuenow') ?? '';
}

/** Waits a moment for a field to say something new, so a read straight after sees it. */
async function changed(element: Element, before: string): Promise<void> {
  const started = performance.now();
  const value = (): string => element.getAttribute('aria-valuetext') ?? element.getAttribute('aria-valuenow') ?? '';
  while (value() === before && performance.now() - started < 500) {
    await new Promise(resolve => setTimeout(resolve, 10));
  }
}

/** The methods that `teach` changes. */
const TAUGHT = [
  'click',
  'dblclick',
  'hover',
  'tap',
  'dragTo',
  'check',
  'uncheck',
  'setChecked',
  'fill',
  'clear',
  'press',
  'pressSequentially',
  'focus',
  'blur',
  'inputValue'
] as const;

/**
 * Those methods as Playwright wrote them. Playwright names an action in
 * its errors after the method it was called as, which for one kept aside
 * and called later is `call`, so each says its own name again.
 */
function originals(prototype: Record<string, Original>): Record<(typeof TAUGHT)[number], Original> {
  const entries = TAUGHT.map(action => {
    const original = prototype[action];
    const named: Original = function (...args) {
      return as(action, () => original.apply(this, args));
    };
    return [action, named] as const;
  });
  return Object.fromEntries(entries) as Record<(typeof TAUGHT)[number], Original>;
}

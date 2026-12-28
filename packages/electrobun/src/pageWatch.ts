/**
 * Whether a window's page is still running, told from whether it answers.
 *
 * A webview's page runs in a process of its own, and that process can
 * die (killed for its memory, or by a fault in the engine) while the
 * application and its window go on. Electrobun has no event for it, and
 * the window shows nothing useful: tried on Linux, it keeps the last
 * frame it drew, and every press on it goes nowhere.
 *
 * So the page is asked, over the transport it already has, and a page
 * that has not answered for `limitMs` is lost. Four things that are not
 * a dead page look like one, and are not counted:
 *
 *   - **A hidden page.** WebKit stops one after a few minutes. It says so
 *     as it is hidden, and is not expected to answer until it is shown.
 *   - **A page showing a print dialog**, which may hold its thread until
 *     the person is done with it. It says so before and after.
 *   - **This process busy, or the computer asleep.** The answers are
 *     waiting, unread. Only a check that came when it was due counts.
 *   - **A page that has never answered**, which was built before there
 *     was anything to answer.
 *
 * A page whose main thread is stuck does count. The person cannot use
 * that window either, and nothing here can tell it from a dead one.
 */
export interface PageWatch {
  /** The page answered, or said that it was hidden, shown, printing or done with it. */
  alive(page: { hidden: boolean; printing: boolean }): void;
  /** The window came to the front, so a page that was hidden no longer is. */
  shown(): void;
  /**
   * The page was started again and has `withinMs` to answer. This one
   * counts from the start: a page that never comes back is lost again.
   */
  restarted(withinMs: number): void;
  stop(): void;
}

export interface PageWatchOptions {
  /** Asks the page; its answer comes back through `alive`. */
  ask: () => void;
  lost: () => void;
  limitMs: number;
}

/** How many times a page is asked before it is given up on. */
const ASKS = 4;

export function watchPage({ ask, lost, limitMs }: PageWatchOptions): PageWatch {
  const everyMs = limitMs / ASKS;
  /** How many more checks may pass with no answer, or null while none is expected. */
  let left: number | null = null;
  let due = Date.now() + everyMs;
  const timer = setInterval(() => {
    const late = Date.now() - due > everyMs;
    due = Date.now() + everyMs;
    if (left !== null && !late && --left <= 0) {
      left = null;
      lost();
      return;
    }
    ask();
  }, everyMs);
  /** It has answered, and is not printing: a window that comes to the front has a page that can answer. */
  let ready = false;
  return {
    alive({ hidden, printing }) {
      ready = !printing;
      left = hidden || printing ? null : ASKS;
    },
    shown() {
      if (ready && left === null) {
        left = ASKS;
      }
    },
    restarted(withinMs) {
      left = Math.ceil(withinMs / everyMs);
    },
    stop() {
      clearInterval(timer);
    }
  };
}

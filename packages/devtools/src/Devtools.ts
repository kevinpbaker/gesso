import { getPageHook, type ConnectDevtoolsOptions, type DevtoolsApp, type HookHost } from './DevtoolsHook';
import { mountDevtoolsPanel, type DevtoolsPanelTab, type DevtoolsPanelTheme } from './DevtoolsPanel';
import { createNodePicker, type DevtoolsPicker } from './NodePicker';
import { createDirectPorts } from './PanelProtocol';

/**
 * The devtools, in the page of the application they inspect: a small
 * button, a key, and the panel docked to an edge of the window.
 *
 * Every part of it existed before this file. What did not was anything
 * that put them on a page, so an application got the error overlay for
 * free and the rest only by writing thirty lines of wiring, and a
 * desktop window, which no browser extension reaches, not at all.
 *
 * The panel docks, it does not float. An application that fills the
 * window is made smaller to make room, the way a browser's own devtools
 * make room, so the part of the screen being asked about is never the
 * part that is covered. One that is a box in a longer page keeps its
 * size: the page can be scrolled.
 *
 * The page is not opened up by any of it. The panel reaches the
 * application through ports joined in memory (`getPageHook`).
 */
export interface Devtools {
  /** Whether the panel is showing. */
  readonly opened: boolean;
  open(): void;
  close(): void;
  /** Disconnects the application. The panel, the button and the key go with the page's last one. */
  dispose(): void;
}

export type DevtoolsSide = 'bottom' | 'right';
export type DevtoolsCorner = 'top-left' | 'top-right' | 'bottom-left' | 'bottom-right';

export interface DevtoolsOptions extends Pick<ConnectDevtoolsOptions, 'name' | 'actions'> {
  /**
   * The corner the button sits in, or false for none (default
   * `bottom-left`). A browser driven by a test (`navigator.webdriver`)
   * has no button unless a corner is named, so a screenshot is of the
   * application.
   */
  readonly button?: DevtoolsCorner | false;
  /**
   * The key that opens and closes the panel, or false for none (default
   * `Alt+Shift+D`). Modifiers are `Alt`, `Shift`, `Ctrl`, `Meta` and
   * `Mod`, which is Cmd on a Mac and Ctrl elsewhere.
   */
  readonly shortcut?: string | false;
  /** Which palette. Default `auto`. */
  readonly theme?: DevtoolsPanelTheme;
  /** The window to dock in. Default: the page's. */
  readonly window?: Window;
}

const SHORTCUT = 'Alt+Shift+D';
/** Over anything a page is likely to put on top of itself. */
const LAYER = 2147483000;
/** The panel is never dragged smaller than this, nor so large that less than this is left beside it. */
const LEAST = 120;

const docks = new WeakMap<Window, Dock>();

/**
 * Puts the devtools in the page: a button in the corner and
 * `Alt+Shift+D`, each of which opens the panel beside the application.
 *
 *   const app = createApp();
 *   app.mount('#app');
 *   mountDevtools(app);
 *
 * `gesso-vite-plugin` writes this call into the dev server's page, so an
 * application that uses it has nothing to add. One that does not calls
 * it from code its production build leaves out, as `import.meta.env.DEV`
 * does. Several applications in one page share a panel, which lists them;
 * the button, the key and the theme are the first one's.
 */
export function mountDevtools(app: DevtoolsApp, options: DevtoolsOptions = {}): Devtools {
  const win = options.window ?? window;
  let dock = docks.get(win);
  if (dock === undefined) {
    dock = createDock(win, options, () => docks.delete(win));
    docks.set(win, dock);
  }
  return dock.add(app, options);
}

interface Dock {
  add(app: DevtoolsApp, options: DevtoolsOptions): Devtools;
}

function createDock(win: Window, options: DevtoolsOptions, onEmpty: () => void): Dock {
  const doc = win.document;
  const hook = getPageHook(win as unknown as HookHost);
  const apps = new Set<DevtoolsApp>();
  const kept = keep(win);
  let hovered: string | null = null;
  let shut: (() => void) | null = null;

  const open = (): void => {
    if (shut !== null) {
      return;
    }
    kept.write({ open: true });
    launcher.hidden = true;
    shut = openPane();
  };
  const close = (): void => {
    if (shut === null) {
      return;
    }
    kept.write({ open: false });
    shut();
    shut = null;
    launcher.hidden = corner === false;
  };

  // ---- the button and the key
  const key = options.shortcut === false ? null : (options.shortcut ?? SHORTCUT);
  const corner = options.button ?? (win.navigator?.webdriver === true ? false : 'bottom-left');
  const launcher = doc.createElement('div');
  launcher.className = 'gesso-devtools-button';
  launcher.hidden = corner === false;
  if (corner !== false) {
    const root = launcher.attachShadow({ mode: 'open' });
    const style = doc.createElement('style');
    style.textContent = BUTTON_STYLES;
    const button = doc.createElement('button');
    button.type = 'button';
    button.className = corner;
    button.setAttribute('aria-label', 'Open Gesso devtools');
    button.title = `Gesso devtools${key === null ? '' : ` (${key})`}`;
    // Out of the tab order, which is the application's. The key is the keyboard's way in.
    button.tabIndex = -1;
    button.append(mark(doc));
    button.addEventListener('click', open);
    root.append(style, button);
    doc.body.appendChild(launcher);
  }
  const pressed = key === null ? () => false : shortcutMatcher(key, win);
  // Capturing, and stopped there: the press is not the application's as well.
  const onKey = (event: KeyboardEvent): void => {
    if (pressed(event)) {
      event.preventDefault();
      event.stopImmediatePropagation();
      if (event.repeat !== true) {
        (shut === null ? open : close)();
      }
    }
  };
  win.addEventListener('keydown', onKey, true);

  // ---- the pane
  const openPane = (): (() => void) => {
    const container = doc.createElement('div');
    container.className = 'gesso-devtools-dock';
    const root = container.attachShadow({ mode: 'open' });
    const style = doc.createElement('style');
    style.textContent = DOCK_STYLES;
    const edge = doc.createElement('div');
    edge.className = 'edge';
    edge.tabIndex = 0;
    edge.setAttribute('role', 'separator');
    edge.setAttribute('aria-label', 'Resize the devtools');
    const body = doc.createElement('div');
    body.className = 'body';
    root.append(style, edge, body);
    doc.body.appendChild(container);

    // ---- where it is, and the room it takes from the application
    const room = createRoom();
    const place = (): void => {
      const { side, height, width } = kept.read();
      const along = side === 'bottom' ? win.innerHeight : win.innerWidth;
      const size = Math.round(Math.max(LEAST, Math.min(side === 'bottom' ? height : width, along - LEAST)));
      container.dataset['side'] = side;
      container.style.width = side === 'bottom' ? '100%' : `${size}px`;
      container.style.height = side === 'bottom' ? `${size}px` : '100%';
      edge.setAttribute('aria-orientation', side === 'bottom' ? 'horizontal' : 'vertical');
      for (const app of apps) {
        room.take(app.element, side, size, win);
      }
    };
    const resizeTo = (size: number): void => {
      kept.write(kept.read().side === 'bottom' ? { height: size } : { width: size });
      place();
    };
    edge.addEventListener('pointerdown', event => {
      event.preventDefault();
      edge.setPointerCapture(event.pointerId);
      const move = (moved: PointerEvent): void =>
        resizeTo(kept.read().side === 'bottom' ? win.innerHeight - moved.clientY : win.innerWidth - moved.clientX);
      const stop = (): void => {
        edge.removeEventListener('pointermove', move);
        edge.removeEventListener('lostpointercapture', stop);
      };
      edge.addEventListener('pointermove', move);
      edge.addEventListener('lostpointercapture', stop);
    });
    edge.addEventListener('keydown', event => {
      const step = { ArrowUp: 24, ArrowLeft: 24, ArrowDown: -24, ArrowRight: -24 }[event.key];
      if (step !== undefined) {
        event.preventDefault();
        const box = container.getBoundingClientRect();
        resizeTo((kept.read().side === 'bottom' ? box.height : box.width) + step);
      }
    });
    win.addEventListener('resize', place);

    // What is typed in the panel stays there: an application may listen
    // for its keys, and for a copy, at the document.
    for (const type of ['keydown', 'keyup', 'keypress', 'beforeinput', 'copy', 'cut', 'paste']) {
      container.addEventListener(type, event => event.stopPropagation());
    }

    // ---- the panel in it
    const { page, panel: port } = createDirectPorts();
    const stopListening = port.onMessage(message => {
      if (message.type !== 'event') {
        return;
      }
      if (message.event.kind === 'hover') {
        hovered = message.event.report?.id ?? null;
      } else if (message.event.kind === 'tree') {
        // An application the panel opened ahead of has its element now.
        place();
      }
    });
    const detach = hook.attach(page);
    const panel = mountDevtoolsPanel(body, port, {
      theme: options.theme ?? 'auto',
      tab: kept.read().tab,
      onTab: tab => kept.write({ tab }),
      buttons: [
        {
          label: 'Dock',
          title: 'Dock to the other edge: the bottom, or the right',
          run: () => {
            kept.write({ side: kept.read().side === 'bottom' ? 'right' : 'bottom' });
            place();
          }
        },
        { label: 'Close', title: `Close the devtools${key === null ? '' : ` (${key})`}`, run: close }
      ]
    });
    place();

    return () => {
      win.removeEventListener('resize', place);
      panel.dispose();
      stopListening();
      detach();
      page.close();
      hovered = null;
      room.giveBack();
      container.remove();
    };
  };

  if (kept.read().open) {
    open();
  }

  return {
    add(app, { name, actions }) {
      const picker = appPicker(app, () => hovered);
      const disconnect = hook.register(app, {
        picker,
        ...(name === undefined ? {} : { name }),
        ...(actions === undefined ? {} : { actions })
      });
      apps.add(app);
      let connected = true;
      return {
        get opened() {
          return shut !== null;
        },
        open,
        close,
        dispose() {
          if (!connected) {
            return;
          }
          connected = false;
          disconnect();
          picker.dispose();
          apps.delete(app);
          if (apps.size > 0) {
            return;
          }
          shut?.();
          shut = null;
          launcher.remove();
          win.removeEventListener('keydown', onKey, true);
          onEmpty();
        }
      };
    }
  };
}

/** A picker over wherever the application is mounted when it is armed, which may be after it was connected. */
function appPicker(app: DevtoolsApp, hovered: () => string | null): DevtoolsPicker {
  let picker: DevtoolsPicker | null = null;
  let listener: ((id: string) => void) | null = null;
  const disarm = (): void => {
    picker?.dispose();
    picker = null;
  };
  return {
    setEnabled(enabled) {
      disarm();
      if (enabled && app.element !== undefined) {
        picker = createNodePicker({ host: app.element, hovered });
        picker.onPick(id => listener?.(id));
        picker.setEnabled(true);
      }
    },
    get enabled() {
      return picker !== null;
    },
    onPick(next) {
      listener = next;
    },
    dispose: disarm
  };
}

/**
 * The room the pane takes: a limit on the size of each application that
 * fills the window.
 *
 * `max-height` and `max-width` rather than a size, because the size is
 * the page's own rule (`100vh`, `100%`, an inset) and goes on holding
 * through a resize; the limit only stops it short of the pane. An
 * application that does not fill the window is left alone. Whether it
 * does is asked before the first limit, which would change the answer.
 */
function createRoom(): {
  take(element: HTMLElement | undefined, side: DevtoolsSide, size: number, win: Window): void;
  giveBack(): void;
} {
  const before = new Map<HTMLElement, { fills: boolean; maxHeight: string; maxWidth: string }>();
  return {
    take(element, side, size, win) {
      if (element === undefined) {
        return;
      }
      let was = before.get(element);
      if (was === undefined) {
        const { maxHeight, maxWidth } = element.style;
        was = { fills: fillsWindow(element, win), maxHeight, maxWidth };
        before.set(element, was);
      }
      if (was.fills) {
        element.style.maxHeight = side === 'bottom' ? `calc(100vh - ${size}px)` : was.maxHeight;
        element.style.maxWidth = side === 'right' ? `calc(100vw - ${size}px)` : was.maxWidth;
      }
    },
    giveBack() {
      for (const [element, { maxHeight, maxWidth }] of before) {
        element.style.maxHeight = maxHeight;
        element.style.maxWidth = maxWidth;
      }
      before.clear();
    }
  };
}

function fillsWindow(element: HTMLElement, win: Window): boolean {
  const box = element.getBoundingClientRect();
  // A pixel either way, for a zoomed page's rounding.
  const near = (a: number, b: number): boolean => Math.abs(a - b) <= 1;
  return near(box.top, 0) && near(box.left, 0) && near(box.right, win.innerWidth) && near(box.bottom, win.innerHeight);
}

interface Kept {
  readonly open: boolean;
  readonly side: DevtoolsSide;
  readonly height: number;
  readonly width: number;
  readonly tab: DevtoolsPanelTab;
}

const KEY = 'gesso-devtools';

/**
 * Where the panel was left. A save that reloads the page would otherwise
 * close it, in the middle of the work it was opened for.
 *
 * Kept for the session, so a new tab starts as an application does,
 * without it. A page with no storage forgets.
 */
function keep(win: Window): { read(): Kept; write(change: Partial<Kept>): void } {
  let state: Kept = { open: false, side: 'bottom', height: 320, width: 480, tab: 'tree' };
  try {
    state = { ...state, ...(JSON.parse(win.sessionStorage.getItem(KEY) ?? '{}') as Partial<Kept>) };
  } catch {
    // As it starts.
  }
  return {
    read: () => state,
    write(change) {
      state = { ...state, ...change };
      try {
        win.sessionStorage.setItem(KEY, JSON.stringify(state));
      } catch {
        // For this page only.
      }
    }
  };
}

/** Whether a press is the shortcut, as `Alt+Shift+D` spells it. */
function shortcutMatcher(shortcut: string, win: Window): (event: KeyboardEvent) => boolean {
  const names = shortcut.split('+').map(name => name.trim().toLowerCase());
  const key = names.pop()!;
  const mac = /Mac|iPhone|iPad/.test(win.navigator?.userAgent ?? '');
  const has = (name: string): boolean => names.includes(name);
  const ctrl = has('ctrl') || (has('mod') && !mac);
  const meta = has('meta') || (has('mod') && mac);
  return event =>
    event.altKey === has('alt') &&
    event.shiftKey === has('shift') &&
    event.ctrlKey === ctrl &&
    event.metaKey === meta &&
    // The physical key too: with Option held, a Mac's D types an accented letter.
    (event.key.toLowerCase() === key || event.code.toLowerCase() === `key${key}`);
}

/** Gesso's mark, in one colour (`brand/gesso-mark-mono.svg`). Built, because a page may refuse `innerHTML`. */
function mark(doc: Document): Element {
  const namespace = 'http://www.w3.org/2000/svg';
  const svg = doc.createElementNS(namespace, 'svg');
  svg.setAttribute('viewBox', '0 0 64 64');
  svg.setAttribute('aria-hidden', 'true');
  const path = doc.createElementNS(namespace, 'path');
  path.setAttribute(
    'd',
    'M12 0H48V4H32V16H16V28H0V12A12 12 0 0 1 12 0ZM64 24V52A12 12 0 0 1 52 64H12A12 12 0 0 1 1.6 60H16V48H32V36H48V24Z'
  );
  svg.append(path);
  return svg;
}

const BUTTON_STYLES = `
:host { all: initial; }
:host([hidden]) { display: none; }
button {
  position: fixed;
  z-index: ${LAYER};
  display: grid;
  place-items: center;
  width: 28px;
  height: 28px;
  margin: 8px;
  padding: 0;
  border: 1px solid rgba(255, 255, 255, 0.18);
  border-radius: 8px;
  background: #0d1117;
  color: #e6edf3;
  opacity: 0.55;
  cursor: pointer;
}
button:hover { opacity: 1; }
svg { width: 16px; height: 16px; fill: currentColor; }
.top-left { top: 0; left: 0; }
.top-right { top: 0; right: 0; }
.bottom-left { bottom: 0; left: 0; }
.bottom-right { bottom: 0; right: 0; }
`;

const DOCK_STYLES = `
:host { all: initial; position: fixed; right: 0; bottom: 0; z-index: ${LAYER}; display: flex; }
:host([data-side="bottom"]) { flex-direction: column; }
.body { flex: 1; min-width: 0; min-height: 0; }
.edge { flex: none; background: #30363d; touch-action: none; outline: none; }
.edge:hover, .edge:focus-visible { background: #79c0ff; }
:host([data-side="bottom"]) .edge { height: 5px; cursor: ns-resize; }
:host([data-side="right"]) .edge { width: 5px; cursor: ew-resize; }
`;

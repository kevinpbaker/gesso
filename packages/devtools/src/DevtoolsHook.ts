import type { DevtoolsEvent, DevtoolsRequest } from 'gesso-framework';
import { forwardNewEntries, type ActionLog } from './ActionLog';
import type { DevtoolsPicker } from './NodePicker';
import {
  windowPagePort,
  type DevtoolsAppInfo,
  type PagePort,
  type PanelMessage,
  type WindowLike
} from './PanelProtocol';

/**
 * The page's side of the devtools panel.
 *
 * One object per page, kept on the window under a well-known name the
 * way React's devtools hook is, so that several bundles (a docs site's
 * examples, an application and its dependency) connect to the same
 * hook and a panel sees one list. Applications register with it;
 * panels attach ports to it; the hook routes requests to the right
 * application and fans every application's events out to every port.
 *
 * `connectDevtools(app)` is the one line an application adds. It also
 * installs the `window.postMessage` transport the first time, which is
 * how a browser extension's content script finds the page: nothing is
 * running in a page that has not connected, and a page that has
 * connected answers `hello`.
 */

/** What an application must offer: both `WorkerApp` and `GessoApp` do. */
export interface DevtoolsApp {
  devtools(request: DevtoolsRequest): void;
  /**
   * Taken over by the hook while connected. An application that was
   * listening to its own devtools events has to choose: the panel or
   * itself. In practice the events only exist for panels.
   */
  onDevtools(listener: ((event: DevtoolsEvent) => void) | null): void;
  /** Where the application is mounted, once it is: what `mountDevtools` makes room beside and picks a node in. */
  readonly element?: HTMLElement | undefined;
}

export interface ConnectDevtoolsOptions {
  /** What the panel calls this application. Default: the document title, else `app`. */
  readonly name?: string;
  /**
   * A store action log the panel should show alongside. The log stays
   * where it is (it taps ports in the page); the panel is sent each
   * entry as it is recorded.
   */
  readonly actions?: ActionLog;
  /**
   * Lets the panel pick a node by clicking the canvas.
   *
   * The page's half of picking, because a click has to be taken before
   * the application sees it and only the page has it in time. See
   * `createNodePicker`.
   */
  readonly picker?: DevtoolsPicker;
  /**
   * Where the hook lives and where the `postMessage` transport
   * listens. Default: the global window. `null` keeps the hook off any
   * window and installs no transport, for a panel mounted directly.
   */
  readonly window?: (WindowLike & HookHost) | null;
}

export interface DevtoolsHook {
  /** The connected applications, in the order they connected. */
  readonly apps: readonly DevtoolsAppInfo[];
  /**
   * Connects an application. Returns a function that disconnects it.
   *
   * An application connected twice, by its own `connectDevtools` and by
   * the panel `mountDevtools` opens in the page, is one application: it
   * keeps its id, takes each option from the first connection that gave
   * it, and stays until both have let go.
   */
  register(app: DevtoolsApp, options?: Omit<ConnectDevtoolsOptions, 'window'>): () => void;
  /** Attaches a panel's port. Returns a function that detaches it. */
  attach(port: PagePort): () => void;
  /**
   * Answers a panel outside the page as well, over the window's messages.
   * Once, however often it is called.
   */
  listen(win: WindowLike): void;
}

/** The property the hook is kept under. */
export const HOOK_PROPERTY = '__GESSO_DEVTOOLS__';

/** A window, as far as the hook is concerned: somewhere to keep itself. */
export interface HookHost {
  [HOOK_PROPERTY]?: DevtoolsHook;
}

type Connection = Omit<ConnectDevtoolsOptions, 'window'>;

interface Registered {
  readonly id: string;
  readonly app: DevtoolsApp;
  /** Every connection still holding the application, in the order they were made. */
  readonly connections: Connection[];
  name: string;
  picker: DevtoolsPicker | undefined;
  picking: boolean;
  actions: ActionLog | undefined;
  stopActions: () => void;
}

/**
 * The page's hook, created on first use.
 *
 * With a window, the hook is stored on it and the `postMessage`
 * transport is attached once; without one (`null`), a fresh hook with
 * no transport, for specs and for a panel in the same page.
 */
export function getDevtoolsHook(win: (WindowLike & HookHost) | null = defaultWindow()): DevtoolsHook {
  if (win === null) {
    return createHook();
  }
  const hook = getPageHook(win);
  hook.listen(win);
  return hook;
}

/**
 * The page's hook, without the transport: what `mountDevtools` uses.
 *
 * The transport answers any script that can post a message to the
 * window, a frame from another site included. An application that calls
 * `connectDevtools` asked for that; one whose dev server put a panel in
 * its page did not, so the panel reaches the hook through ports joined
 * in memory and the window hears nothing.
 */
export function getPageHook(win: HookHost): DevtoolsHook {
  return (win[HOOK_PROPERTY] ??= createHook());
}

/**
 * Connects an application to the page's devtools hook, so a panel can
 * find it. Returns a function that disconnects it; call it when the
 * application is disposed.
 */
export function connectDevtools(app: DevtoolsApp, options: ConnectDevtoolsOptions = {}): () => void {
  const { window: win, ...rest } = options;
  return getDevtoolsHook(win).register(app, rest);
}

function createHook(): DevtoolsHook {
  const registered = new Map<string, Registered>();
  const ports = new Set<PagePort>();
  let nextId = 1;
  let listening = false;

  const infos = (): DevtoolsAppInfo[] => [...registered.values()].map(({ id, name }) => ({ id, name }));
  const broadcast = (message: Parameters<PagePort['post']>[0]): void => {
    for (const port of Array.from(ports)) {
      port.post(message);
    }
  };

  const handle = (message: PanelMessage, from: PagePort): void => {
    if (message.type === 'hello') {
      from.post({ type: 'apps', apps: infos() });
      return;
    }
    const entry = registered.get(message.app);
    if (message.type === 'pick') {
      // An application registered without a picker simply cannot be
      // picked from; the panel's toggle then does nothing, which is
      // better than the panel refusing to show the toggle to some
      // applications and not others.
      if (entry !== undefined) {
        entry.picking = message.enabled;
        entry.picker?.setEnabled(message.enabled);
      }
      return;
    }
    // A request for an application that has gone is dropped: the panel
    // has been sent the new list and will catch up.
    entry?.app.devtools(message.request);
  };

  const release = (entry: Registered): void => {
    entry.picker?.onPick(null);
    entry.picker?.setEnabled(false);
    entry.picker = undefined;
  };

  /** Wires an application to the ports, from what its connections gave between them. */
  const wire = (entry: Registered): void => {
    const { id, app, connections } = entry;
    entry.name = connections.find(({ name }) => name !== undefined)?.name ?? defaultName();
    app.onDevtools(event => broadcast({ type: 'event', app: id, event }));

    const actions = connections.find(connection => connection.actions !== undefined)?.actions;
    // Only when the log itself changed: a log is sent from its first
    // entry, and an open panel already has them.
    if (actions !== entry.actions) {
      entry.stopActions();
      entry.actions = actions;
      entry.stopActions = forwardActions(actions, action => broadcast({ type: 'action', app: id, entry: action }));
    }

    release(entry);
    entry.picker = connections.find(({ picker }) => picker !== undefined)?.picker;
    entry.picker?.onPick(picked => broadcast({ type: 'picked', app: id, id: picked }));
    if (entry.picking) {
      entry.picker?.setEnabled(true);
    }
  };

  const hook: DevtoolsHook = {
    get apps() {
      return infos();
    },
    register(app, options = {}) {
      const connection = { ...options };
      let entry = [...registered.values()].find(candidate => candidate.app === app);
      if (entry === undefined) {
        entry = {
          id: `app-${nextId++}`,
          app,
          connections: [],
          name: '',
          picker: undefined,
          picking: false,
          actions: undefined,
          stopActions: () => {}
        };
        registered.set(entry.id, entry);
      }
      const { id, connections } = entry;
      connections.push(connection);
      wire(entry);
      broadcast({ type: 'apps', apps: infos() });
      return () => {
        const at = connections.indexOf(connection);
        const held = registered.get(id);
        if (at === -1 || held === undefined) {
          return;
        }
        connections.splice(at, 1);
        if (connections.length > 0) {
          wire(held);
        } else {
          registered.delete(id);
          app.onDevtools(null);
          held.stopActions();
          release(held);
        }
        broadcast({ type: 'apps', apps: infos() });
      };
    },
    attach(port) {
      ports.add(port);
      const stop = port.onMessage(message => handle(message, port));
      return () => {
        stop();
        ports.delete(port);
      };
    },
    listen(win) {
      if (!listening) {
        listening = true;
        hook.attach(windowPagePort(win));
      }
    }
  };
  return hook;
}

/** Sends each new action log entry as it is recorded, when there is a log to read. */
function forwardActions(log: ActionLog | undefined, send: (entry: ActionLog['entries'][number]) => void): () => void {
  return log === undefined ? () => {} : forwardNewEntries(log, send);
}

function defaultWindow(): (WindowLike & HookHost) | null {
  return typeof window === 'undefined' ? null : (window as unknown as WindowLike & HookHost);
}

function defaultName(): string {
  if (typeof document !== 'undefined' && document.title !== '') {
    return document.title;
  }
  return 'app';
}

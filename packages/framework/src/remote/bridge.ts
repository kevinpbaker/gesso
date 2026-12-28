/**
 * The page's half of a remote channel bridge.
 *
 * A Gesso render worker opens a named port per channel and expects the
 * application layer at the other end of it. When the application layer
 * lives in another process (a desktop app's main process, a server on
 * the person's machine) it is reachable only from the page's main
 * thread, so this stands in its place: it accepts the handshakes the
 * render worker sends and pumps each one as a numbered stream of frames
 * over whatever the page has to the other process. Electrobun's RPC is
 * one such thing; a WebSocket is another.
 *
 * It is a transport and nothing else. It serializes a message it never
 * inspects, and it holds no channel, no token and no patch. Anything
 * that needs to understand a payload to route it belongs on the other
 * side of the bridge, and if that ever changes here, the wrong thing
 * is happening on the thread that must stay free for input.
 */
import type { ColorSchemePreference } from '../app/colorScheme';
import type { AppLogicEndpoint } from '../app/worker/WorkerApp';
import { isHubMessage, isPortHandshake, portClosed } from '../worker/WorkerPorts';

import { nativeResult, type NativeEvent, type NativeHost, type NativeRequest, type NativeResult } from '../app/native';

import {
  DEFAULT_CHUNK_BYTES,
  FrameAssembler,
  frameControl,
  frameData,
  NATIVE_STREAM,
  type GessoFrame,
  type NativeStreamMessage
} from './frames';

export interface RemoteBridgeOptions {
  /**
   * Sends one frame to the other process: `view.rpc.send.<name>` in
   * an Electrobun window, `socket.send(JSON.stringify(frame))` over a
   * WebSocket. A function rather than the transport itself, so nothing
   * here depends on one, and it can be specified without any.
   */
  send: (frame: GessoFrame) => void;
  /** Overrides `DEFAULT_CHUNK_BYTES`. Only a test should need to. */
  chunkBytes?: number;
  /**
   * The appearance the platform is in, as the other process reports it.
   *
   * Wire it to `app.setPlatformColorScheme`, which `auto` then
   * follows. Not to `setColorScheme`: that is the application's
   * preference, and each report would overwrite one it asked for
   * (`ShellService.preferColorScheme`). It exists because
   * `prefers-color-scheme` is not to be trusted in every webview: on
   * WebKitGTK it reported light on a desktop that was in dark mode,
   * and a shell that believes it is a browser gets the appearance
   * wrong there. A browser tab can leave it out.
   */
  onColorScheme?: (scheme: 'light' | 'dark') => void;
}

export interface RemoteBridge {
  /**
   * Hand this to the shell as its application layer:
   *
   *   createApp({ renderWorker: …, appLogicWorker: bridge.endpoint })
   *
   * The shell wires it exactly as it wires a worker it was handed, and
   * never closes it.
   */
  readonly endpoint: AppLogicEndpoint;
  /** Call with each frame that arrives from the other process. */
  receive(frame: GessoFrame): void;
  /**
   * Hands a url to the other process to open outside the page.
   *
   * Pass it as `onOpenUrl` to the shell: `window.open` in a webview
   * opens another webview or nothing at all, and a link in a desktop
   * application belongs in the person's browser.
   */
  openUrl(url: string): void;
  /**
   * Asks the other process to open this application at one of its own
   * urls somewhere new: a new window, in a desktop application.
   *
   * Pass it as `onOpenRoute` to the shell. It is what a Cmd-click on an
   * in-app link means in a desktop application: a window has no tabs,
   * and a `window.open` here would open a bare webview the application
   * does not serve. `createDesktopApp` opens the window, at that route,
   * unless the application said otherwise.
   */
  openRoute(url: string): void;
  /**
   * The other process's answers to `NativeService`: its file dialogs,
   * clipboard, notifications, menus and the deep links the operating
   * system hands it.
   *
   * Pass it as `native` to the shell. Requests and answers travel on a
   * stream of their own, opened the first time it is used, so a file's
   * bytes are split into frames as a channel's large value is.
   * `createDesktopApp({ native })` answers it; a host with nothing to
   * answer with answers `unsupported`.
   */
  readonly native: NativeHost;
  /** Closes every stream and stops pumping. */
  dispose(): void;
}

/** How long the transport is given to send what it holds, before a print dialog may stop the page. */
const SENT_MS = 100;

export function createRemoteBridge(options: RemoteBridgeOptions): RemoteBridge {
  const chunkBytes = options.chunkBytes ?? DEFAULT_CHUNK_BYTES;
  const assembler = new FrameAssembler();
  /** The render worker's port for each stream this side opened. */
  const ports = new Map<number, MessagePort>();
  let hub: MessagePort | null = null;
  let nextStream = 1;
  let disposed = false;

  /** The native stream, once opened; see `native`. */
  let nativeStream: number | null = null;
  const nativePending = new Map<number, (result: NativeResult) => void>();
  const nativeListeners = new Set<(event: NativeEvent) => void>();
  let nextNativeId = 1;
  const openNative = (): number => {
    if (nativeStream === null) {
      nativeStream = nextStream++;
      options.send({ kind: 'open', stream: nativeStream, name: NATIVE_STREAM });
    }
    return nativeStream;
  };
  const receiveNative = (message: NativeStreamMessage): void => {
    if ('event' in message) {
      for (const listener of [...nativeListeners]) {
        listener(message.event);
      }
    } else if ('result' in message) {
      const settle = nativePending.get(message.id);
      nativePending.delete(message.id);
      settle?.(message.result);
    }
  };
  const native: NativeHost = {
    perform(request) {
      if (disposed) {
        return Promise.resolve(nativeResult('failed', { error: 'The bridge to the other process is closed.' }));
      }
      if (request.op === 'print') {
        // By this window's webview: the other process has no pages and no dialog.
        return printHere(request).catch((error: unknown) => nativeResult('failed', { error: String(error) }));
      }
      const stream = openNative();
      const id = nextNativeId++;
      return new Promise(resolve => {
        nativePending.set(id, resolve);
        const message: NativeStreamMessage = { id, request };
        for (const frame of frameData(stream, message, chunkBytes)) {
          options.send(frame);
        }
      });
    },
    listen(listener) {
      // Added before the stream opens: the other process may hand over
      // a deep link it kept the moment it hears the stream is open, and
      // over a transport that delivers at once that is before `open`
      // returns.
      nativeListeners.add(listener);
      if (!disposed) {
        openNative();
      }
      return () => {
        nativeListeners.delete(listener);
      };
    }
  };

  const openStream = (name: string, port: MessagePort): void => {
    const stream = nextStream++;
    ports.set(stream, port);
    port.onmessage = event => {
      for (const frame of frameData(stream, event.data, chunkBytes)) {
        options.send(frame);
      }
    };
    port.start?.();
    options.send({ kind: 'open', stream, name });
  };

  const endpoint: AppLogicEndpoint = {
    postMessage(message: unknown, transfer?: Transferable[]): void {
      if (disposed) {
        return;
      }
      if (isHubMessage(message)) {
        const port = transfer?.[0] as MessagePort | undefined;
        if (port === undefined) {
          throw new Error('The shell sent a hub message with no port attached.');
        }
        hub = port;
        hub.onmessage = event => {
          if (!isPortHandshake(event.data)) {
            return;
          }
          const handshake = event.ports?.[0];
          if (handshake === undefined) {
            throw new Error(`Port handshake for '${event.data.key}' arrived with no port attached.`);
          }
          openStream(event.data.key, handshake);
        };
        hub.start?.();
        return;
      }
      // Everything else the shell sends an application worker is about
      // a worker in this page: console forwarding, today. The
      // application process's console is its own, and reaching it is
      // E1.2's business rather than the transport's.
    },
    addEventListener(): void {
      // The shell listens here for console entries from the
      // application worker. There is no worker, and nothing on the
      // other side of the bridge speaks that protocol yet, so a
      // listener would never be called and is not kept.
    },
    removeEventListener(): void {},
    // The appearance the page is asked for, for what the other process
    // draws around it: `createDesktopApp` draws a window's title bar in
    // it. Sent whenever the shell is asked, which is seldom.
    colorSchemePreference(preference: ColorSchemePreference): void {
      if (!disposed) {
        options.send(frameControl('colorSchemePreference', { preference }));
      }
    },
    // Where the page is, so the other process can open it there again
    // after a crash.
    routeChanged(url: string): void {
      if (!disposed) {
        options.send(frameControl('route', { url }));
      }
    }
  };

  /** Prints under way. Their dialog can hold the page's thread, and the page cannot answer until it is closed. */
  let prints = 0;
  /** Tells the other process that the page is running, and what may keep it from saying so again. */
  const sayAlive = (printing = prints > 0): void => {
    if (!disposed) {
      const hidden = (globalThis as { document?: Document }).document?.hidden === true;
      options.send(frameControl('pong', { hidden, printing }));
    }
  };
  const printHere = async (request: Extract<NativeRequest, { op: 'print' }>): Promise<NativeResult> => {
    prints++;
    sayAlive();
    try {
      const { printPages } = await import('../app/printPages');
      // The transport may not have sent that yet, and sends nothing while the dialog holds the thread.
      await new Promise(resolve => setTimeout(resolve, SENT_MS));
      return await printPages(window, request, native);
    } finally {
      prints--;
      sayAlive();
    }
  };

  /** Stops telling the other process that the page is hidden or shown; set once it has asked. */
  let stopSaying: (() => void) | null = null;
  const answerPing = (): void => {
    sayAlive();
    const page = (globalThis as { document?: Document }).document;
    const view = page?.defaultView;
    if (stopSaying !== null || !page || !view) {
      return;
    }
    // Said as it happens too, because the page may be stopped before it
    // is asked again: WebKit stops a hidden one, and a print dialog holds
    // the page's thread for as long as it is up.
    const changed = (): void => sayAlive();
    const printing = (): void => sayAlive(true);
    page.addEventListener('visibilitychange', changed);
    view.addEventListener('beforeprint', printing);
    view.addEventListener('afterprint', changed);
    stopSaying = () => {
      page.removeEventListener('visibilitychange', changed);
      view.removeEventListener('beforeprint', printing);
      view.removeEventListener('afterprint', changed);
    };
  };

  return {
    endpoint,
    native,
    openUrl(url: string): void {
      if (!disposed) {
        options.send(frameControl('openUrl', { url }));
      }
    },
    openRoute(url: string): void {
      if (!disposed) {
        options.send(frameControl('openRoute', { url }));
      }
    },
    receive(frame: GessoFrame): void {
      if (disposed) {
        return;
      }
      if (frame.kind === 'control') {
        if (frame.name === 'colorScheme') {
          const payload = JSON.parse(frame.body) as { scheme?: 'light' | 'dark' };
          if (payload.scheme !== undefined) {
            options.onColorScheme?.(payload.scheme);
          }
        } else if (frame.name === 'ping') {
          answerPing();
        }
        // An unknown control name is ignored rather than thrown on: the
        // other process may be newer than the page, which is ordinary
        // during a hot reload.
        return;
      }
      if (frame.kind === 'close') {
        assembler.forget(frame.stream);
        const closing = ports.get(frame.stream);
        closing?.postMessage(portClosed());
        closing?.close();
        ports.delete(frame.stream);
        return;
      }
      if (frame.kind !== 'data') {
        // `open` is this side's word. One arriving from the main
        // process means the two ends disagree about who starts a
        // stream, which is worth hearing about rather than ignoring.
        throw new Error(`The other process opened stream ${frame.stream}, which only the page may do.`);
      }
      const value = assembler.take(frame);
      if (value === undefined) {
        return;
      }
      if (frame.stream === nativeStream) {
        receiveNative(value as NativeStreamMessage);
        return;
      }
      const port = ports.get(frame.stream);
      if (port === undefined) {
        // A frame for a stream this side has closed. Ordinary during
        // teardown, because the far end may already have sent.
        return;
      }
      port.postMessage(value);
    },
    dispose(): void {
      disposed = true;
      stopSaying?.();
      for (const [stream, port] of ports) {
        options.send({ kind: 'close', stream });
        // A save in the air has to hear that its connection went.
        port.postMessage(portClosed());
        port.close();
      }
      ports.clear();
      if (nativeStream !== null) {
        options.send({ kind: 'close', stream: nativeStream });
      }
      for (const settle of nativePending.values()) {
        settle(nativeResult('failed', { error: 'The bridge to the other process closed before it answered.' }));
      }
      nativePending.clear();
      nativeListeners.clear();
      if (hub !== null) {
        hub.onmessage = null;
        hub.close();
        hub = null;
      }
    }
  };
}

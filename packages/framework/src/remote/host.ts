/**
 * The other process's half of a remote channel bridge.
 *
 * `serveChannels` publishes an application's channels over a handshake
 * that arrives on a worker's global scope with a `MessagePort`
 * attached. No process boundary outside a worker can carry a port, so
 * this synthesises both: an `open` frame becomes the handshake, and
 * the port it hands over writes back as frames on the same stream.
 *
 * Nothing in `serveChannels`, `provide` or a view model changes for
 * this. That is the point of the seam: the application layer does not
 * learn it is talking to a page in another process, whether that page
 * is a desktop window or a browser tab on a WebSocket.
 */
import type { ColorSchemePreference } from '../app/colorScheme';
import { serveChannels, type ServedChannel } from '../channel/serveChannels';
import type { PortHost } from '../worker/WorkerPorts';

import {
  nativeResult,
  nativeUnsupported,
  type NativeEvent,
  type NativeRequest,
  type NativeResult
} from '../app/native';

import {
  DEFAULT_CHUNK_BYTES,
  FrameAssembler,
  frameControl,
  frameData,
  NATIVE_STREAM,
  type GessoFrame,
  type NativeStreamMessage
} from './frames';

export interface RemoteChannelHostOptions {
  /**
   * Sends one frame to the page: `window.webview.rpc.send.<name>` for
   * an Electrobun window, `socket.send(JSON.stringify(frame))` for a
   * WebSocket. One host per page: each keeps its own streams, and
   * `provide` already keeps a separate record of what each client has
   * seen, so two pages agree without anything here arranging it.
   */
  send: (frame: GessoFrame) => void;
  /** Overrides `DEFAULT_CHUNK_BYTES`. Only a test should need to. */
  chunkBytes?: number;
  /**
   * A url the page asked to have opened outside itself.
   *
   * `Utils.openExternal(url)` is what an Electrobun application passes
   * here. It is not called for the application: opening something is
   * an act, and which urls an application is willing to hand to the
   * operating system is the application's decision.
   */
  onOpenUrl?: (url: string) => void;
  /**
   * One of the application's own urls the page asked to have opened
   * somewhere new: a Cmd-click on an in-app link, sent by the page
   * bridge's `openRoute`.
   *
   * Not called for the application either. `createDesktopApp` answers
   * it by opening a window at that route; a host built on this alone
   * decides for itself.
   */
  onOpenRoute?: (url: string) => void;
  /**
   * The appearance the page's shell is asked for, when the page starts
   * and each time it is asked again (`ShellService.preferColorScheme`):
   * `light`, `dark`, or `auto` for the platform's.
   *
   * For what this process draws around the page and the page cannot:
   * `createDesktopApp` draws a window's title bar in it.
   */
  onColorSchemePreference?: (preference: ColorSchemePreference) => void;
  /**
   * Answers the page's `NativeService`, which its bridge's `native`
   * sends here: a file dialog, the clipboard, a notification, a menu.
   * Without it every request is answered `unsupported`, and the page
   * falls back to whatever it draws itself.
   */
  onNative?: (request: NativeRequest) => Promise<NativeResult>;
  /**
   * Called once the page has opened its native stream: from then on
   * `sendNativeEvent` reaches it. For a host keeping a deep link until a
   * window can take it.
   */
  onNativeReady?: () => void;
}

export interface RemoteChannelHost {
  /** Call with each frame that arrives from the page. */
  receive(frame: GessoFrame): void;
  /** Tells the page which appearance the platform is in. */
  setColorScheme(scheme: 'light' | 'dark'): void;
  /**
   * Tells the page something its `NativeService` hears unprompted: a
   * menu item chosen, a deep link. False when the page has not opened
   * its native stream yet, and the event went nowhere.
   */
  sendNativeEvent(event: NativeEvent): boolean;
  /** Stops serving and disposes every channel this host provided. */
  dispose(): void;
}

/**
 * Serves an application's channels to one page in another process.
 *
 *   const host = serveRemoteChannels(
 *     [{ token: Catalogue, source: { view: { … }, commands: { … } } }],
 *     { send: frame => socket.send(JSON.stringify(frame)) }
 *   );
 *   // and, for each message from that page:
 *   host.receive(JSON.parse(message));
 */
export function serveRemoteChannels(
  channels: readonly ServedChannel[],
  options: RemoteChannelHostOptions
): RemoteChannelHost {
  const chunkBytes = options.chunkBytes ?? DEFAULT_CHUNK_BYTES;
  const assembler = new FrameAssembler();
  /** The synthetic port each stream is served through. */
  const ports = new Map<number, StreamPort>();

  // `servePorts` installs its chain on this and answers handshakes
  // delivered through `onmessage`. It is the whole of the shim: a
  // worker's global scope, as far as anything downstream can tell.
  const host: PortHost = { onmessage: null };
  const stop = serveChannels(channels, host);
  /** The page's native stream, once it has opened one. */
  let nativeStream: number | null = null;
  const sendNative = (message: NativeStreamMessage): void => {
    if (nativeStream === null) {
      return;
    }
    for (const frame of frameData(nativeStream, message, chunkBytes)) {
      options.send(frame);
    }
  };
  const answerNative = (id: number, request: NativeRequest): void => {
    const answer =
      options.onNative === undefined
        ? Promise.resolve(nativeUnsupported('This process answers no native requests.'))
        : options
            .onNative(request)
            .catch((error: unknown) =>
              nativeResult('failed', { error: error instanceof Error ? error.message : String(error) })
            );
    void answer.then(result => sendNative({ id, result }));
  };

  return {
    setColorScheme(scheme: 'light' | 'dark'): void {
      options.send(frameControl('colorScheme', { scheme }));
    },
    sendNativeEvent(event: NativeEvent): boolean {
      if (nativeStream === null) {
        return false;
      }
      sendNative({ event });
      return true;
    },
    receive(frame: GessoFrame): void {
      if (frame.kind === 'control') {
        if (frame.name === 'openUrl' || frame.name === 'openRoute') {
          const payload = JSON.parse(frame.body) as { url?: string };
          if (typeof payload.url === 'string') {
            (frame.name === 'openUrl' ? options.onOpenUrl : options.onOpenRoute)?.(payload.url);
          }
        } else if (frame.name === 'colorSchemePreference') {
          const { preference } = JSON.parse(frame.body) as { preference?: unknown };
          if (preference === 'light' || preference === 'dark' || preference === 'auto') {
            options.onColorSchemePreference?.(preference);
          }
        }
        return;
      }
      if (frame.kind === 'open') {
        if (frame.name === NATIVE_STREAM) {
          nativeStream = frame.stream;
          options.onNativeReady?.();
          return;
        }
        const port = new StreamPort(frame.stream, options.send, chunkBytes);
        ports.set(frame.stream, port);
        host.onmessage?.({
          data: { type: 'gesso:port', key: frame.name },
          // A `StreamPort` is a `MessagePort` in the two ways anything
          // downstream uses one, and in no others. The cast is the
          // seam; widening `PortHost` to admit a structural port would
          // widen it for every worker as well.
          ports: [port as unknown as MessagePort]
        });
        return;
      }
      if (frame.kind === 'close') {
        if (frame.stream === nativeStream) {
          nativeStream = null;
        }
        assembler.forget(frame.stream);
        ports.delete(frame.stream);
        return;
      }
      const value = assembler.take(frame);
      if (value === undefined) {
        return;
      }
      if (frame.stream === nativeStream) {
        const message = value as NativeStreamMessage;
        if ('request' in message) {
          answerNative(message.id, message.request);
        }
        return;
      }
      const port = ports.get(frame.stream);
      if (port === undefined) {
        throw new Error(
          `A frame arrived for stream ${frame.stream}, which was never opened. The page and this process disagree about what is running.`
        );
      }
      port.deliver(value);
    },
    dispose(): void {
      for (const stream of ports.keys()) {
        options.send({ kind: 'close', stream });
      }
      ports.clear();
      if (nativeStream !== null) {
        options.send({ kind: 'close', stream: nativeStream });
        nativeStream = null;
      }
      stop();
      host.onmessage = null;
    }
  };
}

/**
 * One channel's port, as the application layer sees it.
 *
 * `provide` sets `onmessage` and calls `postMessage`, and that is the
 * entire surface it uses, which is why a channel can be served over
 * something that is not a `MessagePort` at all.
 */
class StreamPort {
  onmessage: ((event: { data: unknown }) => void) | null = null;

  constructor(
    private readonly stream: number,
    private readonly send: (frame: GessoFrame) => void,
    private readonly chunkBytes: number
  ) {}

  postMessage(value: unknown): void {
    for (const frame of frameData(this.stream, value, this.chunkBytes)) {
      this.send(frame);
    }
  }

  deliver(value: unknown): void {
    this.onmessage?.({ data: value });
  }

  /** `provide` closes a port it is done with; there is nothing to close. */
  close(): void {}
}

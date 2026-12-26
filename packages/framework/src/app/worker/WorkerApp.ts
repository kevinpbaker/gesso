import type { UiNodeReport } from '../NodeReport';
import { attachNativeHost, type NativeHost } from '../native';
import type { DevtoolsEvent, DevtoolsRequest } from '../DevtoolsProtocol';
import { isConsoleEntryMessage, type ConsoleForwardingMessage } from '../../worker/captureConsole';
import type { AgentConfirmation } from '../../agent/AgentSurface';
import type { FrameMetrics, RendererChoice } from '../GessoRuntime';
import {
  epochFromEvent,
  epochNow,
  isInputMessage,
  modifiersFrom,
  type RuntimeErrorSource,
  type RuntimeToShellMessage,
  type ShellToRuntimeMessage
} from './RenderWorkerProtocol';
import { observeViewportInsets, type UiScrollability } from 'gesso-core';
import {
  capturePointer,
  isContextMenuKey,
  isImeKey,
  isScrollingKey,
  pointerDeviceOf,
  pressureOf,
  prepareInputSurface,
  touchActionFor,
  wheelDeltaYOf
} from 'gesso-core/internal';
import type { AudioSink } from '../AudioSink';
import type { DragOutShell } from '../dragOut';
import { attachFileDrop } from '../fileDrop';
import type { ShellFiles } from '../shellFiles';
import { openPicker, type ShellPickers, windowPickers } from '../shellPicker';
import { setLeaveWarning } from '../shellLeaveWarning';
import { tabbableBeside } from '../tabExit';
import { redirectWith } from '../shellRedirect';
import { portHandle, type WorkerHandle } from '../../worker/WorkerPorts';
import { EditingProxy, readClipboard, writeClipboard, writeClipboardImage } from '../EditingProxy';
import { SemanticsMirror } from '../SemanticsMirror';
import type { IslandRegistration } from '../../islands/islandToken';
import type { IslandHost } from '../../islands/IslandHost';
import type { SurfaceHost } from '../../surfaces/SurfaceHost';
import type { SurfaceShellUpdate } from '../../surfaces/SurfaceProtocol';
import type { IslandUpdate } from '../../islands/IslandProtocol';
import { performShellStorage } from '../shellStorage';
import { observeColorScheme, type ColorScheme, type ColorSchemePreference } from '../colorScheme';
import { observeContrast } from '../contrast';
import { observeTextScale } from '../textSize';
import { observePointer } from '../pointer';
import { observeWindowActive } from '../windowActive';
import { observeReducedMotion } from '../reducedMotion';
import {
  openRouteWith,
  releaseShellHistory,
  resolveShellHistory,
  type ShellHistory,
  type ShellHistoryOptions
} from '../shellHistory';
import { afterLayout, isDocumentFullscreen, observeFullscreen, setElementFullscreen, surfaceBox } from '../fullscreen';
import { watchPixelRatio } from '../pixelRatio';
import { fitToDevicePixels, observeDevicePixels, type DevicePixelSize } from '../devicePixels';

/**
 * What the shell needs to spawn and drive a render worker.
 *
 * There is deliberately nothing here about media. A resolver is a
 * function and no function crosses a `postMessage`, so an option on
 * this side could only ever be a promise the shell could not keep;
 * the worker entry builds its own and declares it with
 * `renderRoot(AppRoot).useMedia(...)`.
 */
/**
 * Somewhere to send the application handshake that is not a `Worker`.
 *
 * A `MessagePort` satisfies it, and so does anything else that can
 * carry a message and a transferred port. It exists because the
 * application layer does not always live in a worker in this page: in
 * a desktop window it lives in another process, and what the shell
 * holds is one end of a bridge to it (`gesso-electrobun`).
 *
 * The shell treats an endpoint exactly as it treats a worker it was
 * handed rather than one it spawned: it wires it up, and it never
 * closes it.
 */
export interface AppLogicEndpoint {
  postMessage(message: unknown, transfer?: Transferable[]): void;
  addEventListener(type: 'message', listener: (event: MessageEvent<unknown>) => void): void;
  removeEventListener(type: 'message', listener: (event: MessageEvent<unknown>) => void): void;
  /** A `MessagePort` delivers nothing until this is called; a `Worker` has no such method. */
  start?: () => void;
  /**
   * Told the appearance the shell is asked for (`createApp({ colorScheme })`,
   * `ShellService.preferColorScheme`, `setColorScheme`) when it mounts
   * and each time it is asked again: `light`, `dark`, or `auto` for the
   * platform's.
   *
   * A remote bridge passes it to the process outside the page, which
   * owns what the page cannot draw: a desktop window's title bar. A
   * worker has no such method, and is not told.
   */
  colorSchemePreference?: (preference: ColorSchemePreference) => void;
  /**
   * Told the url the page is at, each time it goes somewhere. A remote bridge passes it to the process outside the page,
   * which can then open the page there again if it dies.
   */
  routeChanged?: (url: string) => void;
}

export interface WorkerAppOptions {
  /**
   * Spawns the render worker: the one that calls renderRoot(), and so
   * owns components, layout and drawing.
   *
   * Prefer the factory form. Bundlers only code-split a worker when
   * they can see `new Worker(new URL('./x.ts', import.meta.url))`
   * written out literally, and that cannot happen inside this file —
   * it has to appear in the calling module:
   *
   *   renderWorker: () => new Worker(new URL('./app.render.worker.ts', import.meta.url), { type: 'module' })
   *
   * A URL is accepted for environments that resolve modules at
   * runtime, but a bundled build will not emit a chunk for it.
   */
  renderWorker: (() => Worker) | URL | string;
  /**
   * The rendering backend the worker draws with. Defaults to `auto`,
   * which is WebGPU where the worker has it and Canvas2D elsewhere;
   * `webgpu` and `auto` both fall back to Canvas2D when the browser
   * has no WebGPU in workers, and the frame metrics say which one is
   * drawing.
   */
  renderer?: RendererChoice;
  /**
   * An opaque canvas, so the browser may draw text with subpixel (LCD)
   * antialiasing, as it draws a page's own text. Off by default.
   *
   * A 2D canvas draws subpixel text only onto opaque pixels, so a
   * see-through canvas gets grayscale text, lighter than the browser's
   * on Windows and Linux. Opaque, what the application does not paint
   * is black, so its root should paint a background. Text is then drawn
   * onto the canvas every time rather than copied from the canvases it
   * is kept in, and scroll containers are drawn rather than kept as
   * layers, since a copy from a see-through canvas is grayscale: more
   * work on a text-heavy screen. Canvas2D only; WebGPU draws grayscale
   * text from its atlas either way. macOS draws no subpixel text at all,
   * so there it changes nothing but the cost.
   */
  opaqueCanvas?: boolean;
  /**
   * Whether the page shows the worker's frames, each on the same
   * refresh as what it changed for the surfaces and the lifts the page
   * plays. On by default with Canvas2D; WebGPU, or \`false\`, gives the
   * worker the page's canvas (\`transferControlToOffscreen\`), whose
   * frames the browser shows when the worker lets it: a busy worker
   * held one back for more than a second on CI's runner, under a lift
   * the page already played from it. The cost is a copy of the canvas a
   * frame, on the GPU.
   */
  presentFrames?: boolean;
  /**
   * Receives frame timings reported by the render worker.
   *
   * `FrameMetrics` itself rather than a structural copy of it: the
   * copy had already fallen a field behind the real thing once.
   */
  onFrame?: (metrics: FrameMetrics) => void;
  /**
   * Spawns the application-logic worker: api, persistence, domain and
   * view models, published as channels.
   *
   * The shell creates it, hands the render worker a port to it, and
   * then has nothing more to do with it — no patch ever crosses this
   * thread. Owning the spawn is bootstrap wiring, not a running
   * responsibility, and it buys two things: the application survives
   * the render worker being replaced, and nothing depends on a worker
   * being able to spawn a worker.
   *
   * A factory rather than a URL, for the same reason `renderWorker` is
   * one.
   *
   * Pass an already-running `Worker` to keep it across a remount. The
   * app is disposed and rebuilt whenever the *rendering* changes — the
   * playground's Canvas2D/WebGPU switch does exactly that — and an
   * application worker spawned here would go with it, discarding
   * application state for a reason that had nothing to do with the
   * application. What this class spawned, it terminates; what it was
   * handed, it leaves alone.
   */
  appLogicWorker?: Worker | AppLogicEndpoint | (() => Worker) | URL | string;
  /**
   * Spawns a picture worker: the one that calls `pictureRoot()`, and
   * draws the application's named pictures (`Picture`) off the render
   * worker, so a board of a hundred pictures does not hold up input.
   * Written as `renderWorker` is:
   *
   *   pictureWorker: () => new Worker(new URL('./app.picture.worker.ts', import.meta.url), { type: 'module' })
   *
   * The page gives it and the render worker each an end of one channel.
   * Without it, the render worker draws pictures itself, a picture at a
   * time between its other tasks, if it was given them
   * (`renderRoot(App).usePictures`).
   */
  pictureWorker?: (() => Worker) | URL | string;
  /**
   * Opens a url the application asked for, in place of a new tab.
   *
   * A page wants `window.open`, which is the default. A desktop window
   * does not: `window.open` in a webview opens another webview or
   * nothing at all, and a link in a desktop application belongs in the
   * person's browser, which only the process outside the window can
   * reach. `gesso-electrobun`'s bridge is what goes here.
   */
  onOpenUrl?: (url: string) => void;
  /**
   * Opens the app at one of its own urls somewhere new
   * (`ShellService.openRoute`, a Cmd-click or a Ctrl-click on an in-app
   * `Link`), in place of a new browser tab.
   *
   * `url` is the router's, `/epic/BUD-12?story=BUD-13`, not an address.
   * Without this the shell opens a new tab at the address its history
   * gives for it (`ShellHistory.href`): the origin and the path in
   * `path` mode, the page with that fragment in `hash` mode. With no
   * address to give, in `memory` mode or with a history that has no
   * `href`, it follows the url in place.
   *
   * A host whose idea of a new tab is not the browser's goes here: an
   * app embedded in another product opens one of that product's tabs
   * (an Atlassian Forge app, Forge's `router.open`), and a desktop
   * window asks for another window (`gesso-electrobun`'s bridge,
   * `openRoute`).
   */
  onOpenRoute?: (url: string) => void;
  /**
   * Replaces the page with a url the application asked for
   * (`ShellService.redirect`), in place of `window.location.assign`.
   *
   * A page wants `location.assign`, which is the default, and it is
   * usually right in a desktop window too: the webview navigates, the
   * way a page would, and comes back when the server redirects it back.
   * A host that has to do something else — reload the bundled app
   * rather than leave it, or send a sign-in to the person's browser and
   * wait for a deep link — handles it here.
   *
   * Called with the url resolved against the page, and only once the
   * shell has admitted it: a `javascript:` url, or any scheme that is
   * not http, https or the page's own, is refused before this is
   * consulted, so a handler need not check again.
   */
  onRedirect?: (url: string) => void;
  /**
   * Answers `NativeService`: pickers, the clipboard, notifications,
   * menus and deep links.
   *
   * A page wants the browser's own, which is the default
   * (`browserNativeHost`). A desktop window wants the operating
   * system's, which only the process outside the window can reach:
   * `gesso-electrobun`'s bridge, `native`, is what goes here.
   */
  native?: NativeHost;
  /**
   * Offer the application's channels to an AI agent in the browser,
   * through WebMCP (default false). Each channel's view and commands
   * become tools registered with `document.modelContext` once the app
   * mounts, removed when it is disposed. A browser without WebMCP
   * registers nothing. Pass `{ confirm }` to ask the person about a
   * `@confirm` command with the application's own dialog instead of
   * the browser's. `gesso-framework/agent` has the rest.
   */
  webmcp?: boolean | { confirm?: (request: AgentConfirmation) => boolean | Promise<boolean> };
  /**
   * The app is the page (default false): a key pressed while nothing
   * on the page has focus goes to the app, and the canvas takes focus.
   *
   * Keys reach the app through the canvas, which has focus only once
   * something put it there. A page that is all app loads with focus on
   * the body, so its shortcuts did nothing until the first click, and a
   * person who pressed `c` or Mod+K straight away got nothing. An app
   * embedded in a page with other things on it leaves this off: a key
   * pressed on that page isn't its.
   */
  pageKeys?: boolean;
  /**
   * Tab past the app's last stop, or Shift+Tab before its first, moves
   * the page's focus to the control beside the host (default false).
   * Tabbing in from the page lands on the app's first or last stop.
   *
   * Off, Tab wraps inside the app, which is right for an app that is
   * the page. An app embedded among other controls turns it on, or a
   * person who tabbed into it could never tab out. A trap (a dialog)
   * wraps either way. `embedSurface` turns it on.
   */
  tabExit?: boolean;
  /**
   * Receives the title the app asks for (`ShellService.setTitle`), in
   * place of `document.title`. An app embedded in a page that is not
   * its own passes this, so the page keeps its title.
   */
  onTitle?: (title: string) => void;
  /**
   * Receives the app's request to warn before the page is left
   * (`ShellService.warnOnLeave`), in place of the window's
   * `beforeunload`. An app embedded in a page that is not its own
   * passes this, so the page decides whether leaving it needs a warning.
   */
  onLeaveWarning?: (on: boolean) => void;
  /**
   * Receives errors thrown inside the render worker: while handling a
   * message, uncaught during a frame, from the renderer, or from a
   * channel — `source` says which, and `RuntimeErrorSource` says what
   * each one costs the running application.
   *
   * Defaults to `console.error`, which is a developer reading the
   * right thread in devtools at the right moment. `gesso-devtools`'s
   * error overlay is the same callback, drawn where the app is.
   */
  onError?: (message: string, stack: string | undefined, source: RuntimeErrorSource) => void;
  /**
   * Receives a report on the hovered node while the inspector is on
   * (see `setInspector`), and null when nothing is hovered.
   *
   * The report is built in the worker, where the tree is, and crosses
   * as plain data; `report.explanation` is the layout explanation this
   * used to carry on its own.
   */
  onInspect?: (report: UiNodeReport | null) => void;
  /**
   * Cancel the browser's Ctrl/Cmd+F on the canvas, so the app's own
   * find bar takes it. Left out, the shell takes it exactly while a
   * `FindBar` is mounted, which the runtime reports: the browser's find
   * bar cannot see a canvas, but taking the shortcut from an app with no
   * find of its own would leave the user with neither. `true` takes it
   * always, for an app with a find of its own making; `false` never.
   *
   * A flag rather than something the runtime decides, because the
   * worker's answer cannot come back in time to cancel a default —
   * unlike `GessoApp`, where the platform adapter cancels whatever the
   * app's own KeyDown listener claimed.
   */
  interceptFind?: boolean;
  /**
   * Cancel the browser's default for any key this answers true for —
   * Ctrl/Cmd+S for an app with a Save of its own, Ctrl/Cmd+O for one
   * with an Open. `interceptFind` for any shortcut, on its terms: the
   * shell has to decide before the worker has heard of the key, so the
   * decision is the application's, made here on the main thread, and a
   * predicate rather than a list so it can say "Ctrl or Cmd" in one
   * line.
   *
   * Called for every keydown and keyup that reaches the shell, so it
   * should be a comparison and nothing more. The keyup matters for a key
   * whose default comes on release: a lone Alt opens a Windows browser's
   * menu when it comes up, so a `MenuBar` that answers to Alt claims
   * both.
   */
  interceptKey?: (event: KeyboardEvent) => boolean;
  /**
   * The appearance the application is told about: `auto` (the default)
   * follows `prefers-color-scheme`, `light` and `dark` override it.
   *
   * An option as well as a setter because a host with its own control
   * — a documentation site whose reader has already chosen dark —
   * otherwise starts on the platform's answer and corrects it a frame
   * later, which is a visible flash of the wrong appearance.
   */
  colorScheme?: ColorSchemePreference;
  /**
   * Set false to drop the off-screen DOM an assistive technology reads
   * (`SemanticsMirror`).
   *
   * On by default: an application that is accessible only when its
   * author remembered a flag is an application that is not accessible.
   * Turning it off also stops the render worker computing the geometry
   * the mirror needs, which is what makes the opt-out worth having for
   * a measurement.
   */
  accessibility?: boolean;
  /**
   * Whether the application's text follows the browser's text-size
   * setting: `'browser'` (the default) draws every size that many times
   * larger, as a page written in `rem` grows; `'fixed'` keeps the sizes
   * as written, for an application whose text has to fit shapes it
   * draws. A subtree can keep its own sizes either way with
   * `textScale={1}`.
   */
  textSize?: 'browser' | 'fixed';
  /**
   * How the app's url is kept, for an app with routes: `path`
   * (pushState, the default), `hash`, or `memory`. See `shellHistory`.
   *
   * The shell's half of routing is this and nothing else. It holds no
   * routes, resolves nothing, and could not — a route names a
   * component class, which never leaves the worker. It reports the url
   * the window is at and performs the pushes the worker asks for.
   *
   * Or a `ShellHistory` made elsewhere, for a page whose address the
   * app does not own. An app embedded in another product — an
   * Atlassian Forge Custom UI app is an iframe inside Jira — reaches
   * the address bar only through the history object its host hands
   * out, so it adapts that object to `ShellHistory` and passes it here,
   * and the router and the host's address stay one url. A history
   * passed this way is used as it is and survives the app: unmount
   * stops listening to it but does not dispose it, by the rule
   * `appLogicWorker` follows, and a remount picks the same one up.
   */
  history?: ShellHistoryOptions | ShellHistory;
  /**
   * The factories for the application's DOM islands: real elements the
   * shell places over boxes in the layout, for what a canvas cannot be
   * (a field a password manager fills, a map, an embedded editor).
   *
   *   islands: [nativeInputIsland, provideIsland(StoreMap, () => import('./map').then(m => m.mapFactory))]
   *
   * The code that places them is fetched when the app mounts, and only
   * when this list is not empty, so a shell with no islands carries none
   * of it. `IslandToken` has the rest.
   */
  islands?: readonly IslandRegistration[];
}

/** Refreshes timed to tell the worker the display's interval. */
const DISPLAY_SAMPLES = 12;

/**
 * Main-thread half of a worker-hosted Gesso application.
 *
 * Owns nothing but the canvas element and the event plumbing. It
 * creates the canvas, hands its drawing surface to the worker as an
 * OffscreenCanvas, and forwards pointer, wheel, keyboard and resize
 * into the worker. No component, node, layout record or render call
 * exists on this thread, so main-thread work cannot delay a frame.
 */
/**
 * Which application layer the shell was given, and whether it is the
 * shell's to close.
 *
 * A factory, a URL or a path names a worker this class creates, and
 * what it creates it terminates. Anything else was handed over
 * already running: a `Worker` kept across a remount, or an endpoint
 * that is not a worker at all, which is how a desktop window reaches
 * an application layer living in another process
 * (`gesso-electrobun`). Neither is closed here, because a handle
 * that could kill something it did not start is the wrong handle.
 *
 * Exported for its spec: the ownership half is the part that goes
 * quietly wrong, by discarding an application the shell had merely
 * borrowed.
 */
/**
 * Opens a url through the host's handler, or in a new tab.
 *
 * Exported for its spec: the default carries `noopener,noreferrer`,
 * which is the difference between opening a link and handing the
 * opener to whatever is on the other end of it.
 */
export function openUrlWith(handler: ((url: string) => void) | undefined, url: string): void {
  if (handler !== undefined) {
    handler(url);
    return;
  }
  window.open(url, '_blank', 'noopener,noreferrer');
}

/**
 * What to say when the browser fails a worker at the worker object,
 * before the worker could say anything itself.
 *
 * Two different failures arrive this way. An exception thrown while the
 * worker's modules were evaluating is an `ErrorEvent` with a message,
 * and the message is the useful part. A script that never loaded at all
 * is a plain `Event` with no message and no filename, and the browser
 * says nothing more about it anywhere a script can read: the reason is
 * only in the network panel. That case used to be reported as "failed
 * to start: undefined", so it now says where to look and what the
 * usual reasons are. The last one is easy to hit: turn on
 * `Cross-Origin-Embedder-Policy` and a worker script the browser cached
 * before is refused, because a dev server's 304 does not repeat the
 * header.
 */
export function workerFailureMessage(worker: 'render' | 'app', event: Event): string {
  const name = worker === 'render' ? 'the render worker' : 'the app worker';
  if (hasMessage(event)) {
    const filename = (event as Partial<ErrorEvent>).filename;
    const where = filename === undefined || filename === '' ? '' : ` (${filename})`;
    return `${name} failed to start: ${(event as ErrorEvent).message}${where}`;
  }
  return (
    `${name} failed to start: its script did not load. The browser's network panel has the reason; ` +
    'usually the file is missing (404), is served with a MIME type that is not JavaScript, or was refused ' +
    "under the page's Cross-Origin-Embedder-Policy (including a copy cached before the policy was turned on; " +
    'a hard reload clears it).'
  );
}

function hasMessage(event: Event): boolean {
  const message = (event as Partial<ErrorEvent>).message;
  return typeof message === 'string' && message !== '';
}

/**
 * Spawns the picture worker and gives it its end of a channel to the
 * render worker; the other end, returned, goes to the render worker in
 * `init`. As for the application worker, the shell keeps neither end.
 */
export function startPictureWorker(spec: NonNullable<WorkerAppOptions['pictureWorker']>): {
  worker: Worker;
  renderPort: MessagePort;
} {
  const worker = typeof spec === 'function' ? spec() : new Worker(spec, { type: 'module' });
  const channel = new MessageChannel();
  worker.postMessage({ type: 'gesso:picturePort', port: channel.port2 }, [channel.port2]);
  return { worker, renderPort: channel.port1 };
}

export function resolveAppLogic(spec: NonNullable<WorkerAppOptions['appLogicWorker']>): {
  endpoint: AppLogicEndpoint;
  owned: boolean;
} {
  if (typeof spec === 'function') {
    return { endpoint: spec(), owned: true };
  }
  if (typeof spec === 'string' || spec instanceof URL) {
    return { endpoint: new Worker(spec, { type: 'module' }), owned: true };
  }
  return { endpoint: spec, owned: false };
}

/**
 * The one message this shell ever holds on to rather than posting the
 * moment it has it. See `flushPendingMove`.
 */
type PointerMoveMessage = Extract<ShellToRuntimeMessage, { type: 'pointerMove' }>;

export class WorkerApp {
  private readonly options: WorkerAppOptions;

  private renderWorker: Worker | undefined;
  private appLogicWorker: AppLogicEndpoint | undefined;
  /** The picture worker this shell spawned (`pictureWorker`), terminated with it. */
  private pictureWorker: Worker | undefined;
  private devtoolsListener: ((event: DevtoolsEvent) => void) | null = null;
  /** Whether a panel has asked for the workers' consoles, remembered across a remount. */
  private consoleForwarding = false;
  /** True only when this class spawned the application-logic worker. */
  private ownsAppLogicWorker = false;
  private canvas: HTMLCanvasElement | undefined;
  private host: HTMLElement | undefined;
  /** Whether the app has a find bar mounted; see `interceptFind`. */
  private findClaimed = false;
  private resizeObserver: ResizeObserver | null = null;
  /** The host's last size, for a pixel ratio that changes on its own; see `watchPixelRatio`. */
  private hostSize: { width: number; height: number } | null = null;
  private stopPixelRatio: (() => void) | null = null;
  /** The canvas's device-pixel content box, when the browser reports one; see `devicePixels.ts`. */
  private devicePixels: DevicePixelSize | null = null;
  private stopDevicePixels: (() => void) | null = null;
  private detachInput: (() => void) | null = null;
  /** Removes `attachTabEntry`'s listeners; null without `tabExit`. */
  private detachTabEntry: (() => void) | null = null;
  /** Pickers and remembered handles, made on the first file request. */
  private files: ShellFiles | null = null;
  /** The host `NativeService` is answered by, made when first needed; see `native`. */
  private nativeHost: Promise<NativeHost> | null = null;
  private stopNativeEvents: (() => void) | null = null;
  /** The window's pickers, opened as a request arrives; see `shellPicker.ts`. */
  private pickers: ShellPickers | null = null;
  private proxy: EditingProxy | null = null;
  private mirror: SemanticsMirror | null = null;
  /** The DOM islands' host, once its module has loaded; see `islands`. */
  private islandHost: IslandHost | null = null;
  private surfaceHost: SurfaceHost | null = null;
  /** What came for the surfaces while their host's module loads, in order; null while none loads. */
  /** What waits for the surface host to load; given null when it could not. */
  private heldSurfaces: ((host: SurfaceHost | null) => void)[] | null = null;
  /** The page's canvas, when it shows the worker's frames (\`presentFrames\`). */
  private frames: ImageBitmapRenderingContext | null = null;
  /** Island updates that arrived before the host's module did, in order. */
  private heldIslands: IslandUpdate[] | null = null;
  /** `attachInput`'s own wheel and hover handlers, for input over an island's element. */
  private islandInput: { wheel(event: WheelEvent): void; hover(event: PointerEvent): void } | null = null;
  /** The one audio element, behind `AudioService`; see `AudioSink`. Made on the first audio request. */
  private audio: AudioSink | null = null;
  /** Starts drags out of the application, once something can be dragged out; see `attachDragOut`. */
  private dragOut: Promise<DragOutShell> | null = null;
  /**
   * Files and sound, loaded once the app is on screen rather than before
   * it. Neither is needed to draw the first frame, and together they were
   * about a sixth of what this thread parses before it can, which is the
   * one cost the shell is budgeted on (`check-bundle-size.ts`). Each is
   * asked for on an idle callback after mount, so by the time a request
   * comes the module is usually in hand and awaiting it costs a
   * microtask. Not always: on a slow connection a click can land first,
   * and a picker shown after the module arrived was refused once the
   * click was five seconds old. So a file request opens its picker
   * before waiting on anything (`shellPicker.ts`, which is loaded with
   * the shell), and only what follows the picker waits for the module.
   */
  private filesModule: Promise<typeof import('../shellFiles')> | null = null;
  private audioModule: Promise<typeof import('../AudioSink')> | null = null;
  private loadFiles(): Promise<typeof import('../shellFiles')> {
    return (this.filesModule ??= import('../shellFiles'));
  }
  private loadAudio(): Promise<typeof import('../AudioSink')> {
    return (this.audioModule ??= import('../AudioSink'));
  }
  /**
   * Which way the runtime could scroll under the pointer, as of the
   * last frame the worker reported.
   *
   * Starts out all false, which is the safe unknown: before the
   * worker has said anything the shell lets wheels through to the
   * page rather than swallowing them, so a canvas that fails to start
   * degrades to an inert picture instead of a hole that eats
   * scrolling.
   */
  private scrollability: UiScrollability = { up: false, down: false, left: false, right: false };
  /**
   * The keys that scroll a page which the application will use at its
   * focus, as the worker last said. Down in an open menu is cancelled
   * here, so it moves the highlight and not the page as well.
   */
  private claimedKeys: ReadonlySet<string> = new Set();
  private history: ShellHistory | null = null;
  /** True only when the history was made here from options; see `resolveShellHistory`. */
  private ownsHistory = false;
  /** True once the render worker has answered `ready` at least once. */
  private ready = false;
  /** Set by `dispose`, for what finishes loading after it. */
  private disposed = false;
  /** The running `requestAnimationFrame` handle, when ticks are wanted. */
  private frameHandle: number | null = null;
  /** Stops watching `prefers-color-scheme`; null while overridden. */
  private detachColorScheme: (() => void) | null = null;
  /** Stops watching `visualViewport` for the safe area and the keyboard. */
  private detachViewportInsets: (() => void) | null = null;
  /** The appearance this shell reports, remembered across a remount. */
  private colorSchemePreference: ColorSchemePreference = 'auto';
  /** What `auto` follows in place of `prefers-color-scheme`, once a host has said. */
  private platformColorScheme: ColorScheme | undefined;
  /**
   * Whether the render worker still owes an answer to a `resize`, and
   * the newest size that has gone unsent because it does.
   *
   * A resize is the one shell message whose handling costs the worker
   * a full layout and a paint, and `ResizeObserver` delivers one per
   * refresh while a window edge is dragged. A worker slower than the
   * display therefore accumulated a queue of sizes, every one of them
   * already wrong by the time it was laid out, and the lag grew for
   * the length of the drag instead of settling. So the shell keeps one
   * resize in flight and remembers only the latest size it has not
   * sent. Nothing anyone can see is dropped: the size held back is the
   * newest one, and it goes out as soon as the worker says it has
   * drained the last.
   *
   * The initial size travels in `init` rather than as a resize, so
   * nothing is in flight until the first notification arrives.
   */
  private resizeInFlight = false;
  private heldResize: { width: number; height: number; dpr: number } | null = null;
  /**
   * Where the canvas sits on the page, or null when that has to be
   * read from the DOM again. `attachInput` says why it is cached and
   * what the cache costs.
   */
  private canvasOrigin: { left: number; top: number } | null = null;
  /** Whether the canvas is filling the screen; see the resize observer. */
  private fullscreen = false;
  /**
   * The hover move being held for this frame, and the frame holding
   * it. See `flushPendingMove`.
   */
  private pendingMove: PointerMoveMessage | null = null;
  /** The last pointer move's number (see `postMove`). */
  private moveSeq = 0;
  private moveFrame: number | null = null;

  constructor(options: WorkerAppOptions) {
    this.options = options;
    this.colorSchemePreference = options.colorScheme ?? 'auto';
  }

  /**
   * Creates the canvas, starts the worker, and wires event forwarding.
   *
   * Returns a dispose function.
   */
  /**
   * A handle on the application-logic worker, for something on this
   * thread that wants its channels too: `createChannelRegistry` takes
   * it as a registration's `worker`. Undefined before `mount`, and
   * when no application-logic worker was given. The shell itself never
   * uses this; its own view of the application is nothing at all.
   */
  get appLogic(): WorkerHandle | undefined {
    return this.appLogicWorker === undefined ? undefined : portHandle(this.appLogicWorker);
  }

  /** The element the app is mounted in, or undefined before `mount` and once disposed. */
  get element(): HTMLElement | undefined {
    return this.host;
  }

  /**
   * Opens a port to whatever the render worker serves under `key`, or
   * returns undefined before `mount` has started it. The development
   * agent bridge asks for `gesso:agent` this way; nothing else in the
   * shell talks to the render worker except through its protocol.
   */
  openRenderPort(key: string): MessagePort | undefined {
    return this.renderWorker === undefined ? undefined : portHandle(this.renderWorker).open(key);
  }

  mount(host: HTMLElement | string): () => void {
    const element = resolveHost(host);
    this.host = element;

    const canvas = document.createElement('canvas');
    canvas.style.display = 'block';
    canvas.style.width = '100%';
    canvas.style.height = '100%';
    prepareInputSurface(canvas);
    canvas.tabIndex = 0;
    element.appendChild(canvas);
    this.canvas = canvas;

    if (typeof canvas.transferControlToOffscreen !== 'function') {
      throw new Error(
        'OffscreenCanvas is unavailable, so the render worker cannot draw. ' +
          'Use createSyncApp(Root).mountSync(host) for the single-thread configuration.'
      );
    }

    // Canvas2D draws into a canvas of the worker's own, and the page shows its frames (\`presentFrames\`).
    const present =
      this.options.presentFrames !== false &&
      (this.options.renderer === undefined || this.options.renderer === 'canvas2d') &&
      typeof OffscreenCanvas === 'function';
    const offscreen = present ? new OffscreenCanvas(canvas.width, canvas.height) : canvas.transferControlToOffscreen();
    this.frames = present ? canvas.getContext('bitmaprenderer', { alpha: this.options.opaqueCanvas !== true }) : null;
    const spec = this.options.renderWorker;
    const worker = typeof spec === 'function' ? spec() : new Worker(spec, { type: 'module' });
    this.renderWorker = worker;
    worker.addEventListener('message', this.handleWorkerMessage);
    // What the platform says unprompted, from the start: the deep link
    // the application was launched with arrives now, and the render
    // worker keeps it until something listens.
    void this.native().then(host => {
      if (!this.disposed) {
        this.stopNativeEvents = attachNativeHost(host, event => this.post({ type: 'nativeEvent', event }));
      }
    });
    worker.addEventListener('error', this.handleWorkerFailure);

    // The canvas's own box, not the host's. `clientWidth`/`clientHeight`
    // include the host's padding, while the canvas is sized to its
    // content box — so a padded host (the playground's preview pane has
    // 16px) started the runtime with a viewport wider and taller than
    // the surface it draws on. Everything came out scaled, and pointer
    // coordinates, which `attachInput` takes from this same rect,
    // landed off by the same ratio. The ResizeObserver below reports
    // `contentRect` and so already agreed with this measurement; the
    // first frame was the only one that did not.
    const { width, height } = measure(canvas, element);
    // Before `init`, which carries the address; see `attachHistory`.
    const url = this.attachHistory();
    const transfer: Transferable[] = [offscreen];
    let appPort: MessagePort | undefined;
    if (this.options.appLogicWorker !== undefined) {
      const resolved = resolveAppLogic(this.options.appLogicWorker);
      const application = resolved.endpoint;
      this.appLogicWorker = application;
      this.ownsAppLogicWorker = resolved.owned;
      application.addEventListener('message', this.handleAppWorkerMessage);
      if (resolved.owned) {
        (application as Worker).addEventListener('error', this.handleAppWorkerFailure);
      }
      // A port delivers nothing until it is started, and a worker has
      // no such method. Calling it here rather than asking the caller
      // to is what makes a port a drop-in for a worker.
      application.start?.();
      if (this.consoleForwarding) {
        // A panel asked before the worker existed (a remount), and the
        // new worker has not been told.
        application.postMessage({ type: 'gesso:console', enabled: true } as ConsoleForwardingMessage);
      }
      // One channel between the two workers. The shell holds neither
      // end afterwards, so it cannot be in the way of a patch even by
      // accident.
      const hub = new MessageChannel();
      application.postMessage({ type: 'gesso:hub' }, [hub.port2]);
      appPort = hub.port1;
      transfer.push(hub.port1);
    }
    let picturePort: MessagePort | undefined;
    const pictureSpec = this.options.pictureWorker;
    if (pictureSpec !== undefined) {
      const started = startPictureWorker(pictureSpec);
      this.pictureWorker = started.worker;
      picturePort = started.renderPort;
      transfer.push(started.renderPort);
    }
    worker.postMessage(
      {
        type: 'init',
        canvas: offscreen,
        width,
        height,
        dpr: window.devicePixelRatio || 1,
        renderer: this.options.renderer,
        ...(this.options.opaqueCanvas === true ? { opaqueCanvas: true } : {}),
        ...(present ? { present: true as const } : {}),
        // Text comes through the editing proxy below, IME and all.
        textInput: 'proxy',
        accessibility: this.options.accessibility !== false,
        frameMetrics: this.options.onFrame !== undefined,
        appPort,
        ...(picturePort === undefined ? {} : { picturePort }),
        url,
        ...(this.options.tabExit === true ? { tabExit: true } : {})
      } as ShellToRuntimeMessage,
      transfer
    );

    this.observeResize(element);
    this.detachInput = this.attachInput(canvas);
    // Files and sound, fetched once the app is up; see `filesModule`.
    // Sound's element has to live here, and only here; the worker tells
    // it what to do and hears what it did.
    const prefetch = (): void => {
      void this.loadFiles();
      void this.loadAudio();
    };
    if (typeof requestIdleCallback === 'function') {
      requestIdleCallback(prefetch, { timeout: 2000 });
    } else {
      setTimeout(prefetch, 0);
    }
    this.setColorScheme(this.colorSchemePreference);
    // The safe area and the soft keyboard, as four numbers. Read here
    // because `visualViewport` is the window's; what to do about them
    // is layout, and layout is in the worker. Reported once immediately
    // as well as on change, so a phone whose notch has been there all
    // along starts with the right numbers.
    this.detachViewportInsets = observeViewportInsets(insets => this.post({ type: 'viewportInsets', insets }));
    // The hidden textarea that turns keystrokes into text for the
    // worker. It has DOM focus while the worker reports a focused
    // editable, so its key events are forwarded like the canvas's.
    this.proxy = new EditingProxy(canvas, {
      beforeInput: (inputType, data, replaces) =>
        this.post({ type: 'beforeInput', inputType, data, ...(replaces === undefined ? {} : { replaces }) }),
      select: (start, end) => this.post({ type: 'moveSelection', start, end }),
      compositionStart: () => this.post({ type: 'compositionStart' }),
      compositionUpdate: (text, caret) => this.post({ type: 'compositionUpdate', text, caret }),
      compositionEnd: text => this.post({ type: 'compositionEnd', text }),
      paste: (text, html) => this.post({ type: 'paste', text, ...(html === null ? {} : { html }) }),
      blur: () => this.post({ type: 'blur' }),
      // From the proxy, a printable key's text follows it as a
      // `beforeinput`; see `forwardKeyDown`.
      keyDown: event => this.forwardKeyDown(event, true),
      keyUp: event => this.forwardKeyUp(event)
    });
    if (this.options.accessibility !== false) {
      // The off-screen DOM an assistive technology reads. Keys and
      // pastes are forwarded from it for the same reason they are
      // forwarded from the proxy: while the app has focus, the element
      // holding it is one of these and not the canvas.
      this.mirror = new SemanticsMirror(
        canvas,
        {
          action: action => this.post({ type: 'semanticsAction', action }),
          keyDown: event => this.forwardKeyDown(event),
          keyUp: event => this.forwardKeyUp(event),
          paste: (text, html) => this.post({ type: 'paste', text, ...(html === null ? {} : { html }) }),
          selectedText: () => this.proxy?.selection ?? ''
        },
        this.proxy
      );
    }

    if (this.options.tabExit === true) {
      this.detachTabEntry = this.attachTabEntry(canvas, element);
    }

    const islands = this.options.islands ?? [];
    if (islands.length > 0) {
      // Fetched now rather than on an idle callback: a sign-in form is
      // often the first screen, and its fields are islands.
      this.heldIslands = [];
      void import('../../islands/IslandHost').then(
        ({ IslandHost }) => {
          if (this.renderWorker !== worker) {
            return;
          }
          const host = new IslandHost(
            canvas,
            islands,
            {
              post: message => this.post(message),
              hover: event => this.islandInput?.hover(event),
              wheel: event => this.islandInput?.wheel(event),
              key: (event, down) => (down ? this.forwardKeyDown(event) : this.forwardKeyUp(event)),
              blur: () => this.post({ type: 'blur' }),
              owns: target => target === this.proxy?.element
            },
            this.mirror
          );
          this.islandHost = host;
          const held = this.heldIslands ?? [];
          this.heldIslands = null;
          for (const update of held) {
            host.apply(update);
          }
        },
        (error: unknown) => console.warn('[gesso] The DOM island host could not load:', error)
      );
    }

    const webmcp = this.options.webmcp;
    if (webmcp !== undefined && webmcp !== false) {
      // Loaded on demand: the shell carries the agent code only for an
      // application that asked for it, and only once it is mounted.
      void import('../../agent/webmcp')
        .then(agent => agent.connectWebMcp(this, webmcp === true ? {} : webmcp))
        .then(
          disconnect => {
            if (this.renderWorker === worker) {
              this.disconnectWebMcp = disconnect;
            } else {
              disconnect();
            }
          },
          (error: unknown) => console.warn('[gesso] WebMCP could not register the channels:', error)
        );
    }

    return () => this.dispose();
  }

  /** Removes the WebMCP tools `webmcp` registered, if it did. */
  private disconnectWebMcp: (() => void) | null = null;

  /**
   * An error the browser raised *at the worker object*, which is not
   * the same thing as the worker reporting one.
   *
   * The worker reports its own exceptions over the protocol, with a
   * stack and a source; this event carries neither. Left uncancelled,
   * the browser reports it a second time at this window — the same
   * failure with less information, which is what the error overlay
   * showed as a duplicate — so it is cancelled here.
   *
   * It is passed on in exactly one case: the worker never got as far
   * as saying `ready`, so its own handlers were never installed and
   * nothing else will ever report this. A module that fails to load,
   * or fails to parse, arrives this way and no other.
   */
  private handleWorkerFailure = (event: Event): void => {
    event.preventDefault();
    if (this.ready) {
      return;
    }
    this.report(workerFailureMessage('render', event), undefined, 'uncaught');
  };

  /**
   * The app worker's counterpart, for the one failure nothing else
   * reports: a script that never loaded. Without this, an app worker
   * blocked by a 404 or by the page's embedder policy left the screen
   * waiting on channels that would never arrive, and said nothing.
   *
   * An exception inside the app worker arrives here too, with a
   * message, and is left alone: the browser reports it from inside the
   * worker with its stack, which is better than anything said here.
   */
  private handleAppWorkerFailure = (event: Event): void => {
    if (hasMessage(event)) {
      return;
    }
    event.preventDefault();
    this.report(workerFailureMessage('app', event), undefined, 'uncaught');
  };

  /** Reports an error, to `onError` or to the console it defaults to. */
  private report(message: string, stack: string | undefined, source: RuntimeErrorSource): void {
    // A panel hears every error the shell does, whatever the shell
    // does with it; the overlay and the panel are two readers, not
    // two sources.
    this.devtoolsListener?.({ kind: 'error', message, ...(stack === undefined ? {} : { stack }), source });
    const report =
      this.options.onError ?? ((text, trace, from) => console.error(`[gesso render worker: ${from}] ${text}`, trace));
    report(message, stack, source);
  }

  /**
   * A key, to the worker, saying whether its text will follow it.
   *
   * Only the proxy turns a key into text. The proxy takes DOM focus when
   * the worker reports a focused editable, which is a round trip — so a
   * key typed in the gap, after an editable has the focus in the worker
   * and before the proxy has it here, reaches the canvas, and the text
   * that key would have produced never exists. The worker is told, and
   * inserts the key itself. Typing quickly into a spreadsheet cell that
   * the first letter opens lives in exactly that gap.
   */
  private forwardKeyDown(event: KeyboardEvent, viaProxy = false): void {
    if (isImeKey(event)) {
      // The IME's, not the app's: see `isImeKey`.
      return;
    }
    // Whatever hover the shell is holding happened before this key
    // and has to be posted before it; see `flushPendingMove`. Keys
    // reach here from the canvas, the editing proxy and the semantics
    // mirror, so the flush belongs here rather than in one listener.
    this.flushPendingMove();
    const takeFind = this.options.interceptFind ?? this.findClaimed;
    if ((takeFind && isFind(event)) || this.options.interceptKey?.(event) === true) {
      event.preventDefault();
    }
    const modifiers = modifiersFrom(event);
    if (isScrollingKey(event.key, modifiers) && this.claimedKeys.has(event.key)) {
      // A key the application said it will use: the page must not
      // scroll under it as well. A scrolling key it has no use for is
      // left alone, and the page scrolls, as it would around any canvas.
      event.preventDefault();
    }
    if (event.key === 'Tab' || isSelectAll(event) || isContextMenuKey(event.key, modifiers)) {
      // The worker's answer cannot come back in time to cancel a
      // default, so the shell cancels the ones that would be wrong
      // whatever it is: Tab moving focus out of the canvas, Ctrl/Cmd+A
      // selecting the page around it while the app selects its own
      // text, and the Menu key or Shift+F10 opening the browser's menu
      // over the one the app opens for the focused node.
      event.preventDefault();
    }
    this.post({
      type: 'keyDown',
      key: event.key,
      code: event.code,
      modifiers: modifiersFrom(event),
      at: epochFromEvent(event),
      textFollows: viaProxy
    });
  }

  /**
   * Whether an element is the app's own: the canvas, or the editing
   * proxy and the semantics mirror, which hold DOM focus for it while
   * a node has focus and live outside the host.
   */
  private ownsElement(target: EventTarget | null): boolean {
    const node = target as Node | null;
    return (
      node !== null &&
      (this.host?.contains(node) === true || node === this.proxy?.element || this.mirror?.owns(node) === true)
    );
  }

  /**
   * Moves the page's focus out of the app after Tab left its tab order
   * (`tabExit`): to the control beside the host, or, with none there,
   * off the app entirely, so the next Tab is the browser's.
   */
  private leaveByTab(direction: 1 | -1): void {
    const host = this.host;
    if (host === undefined) {
      return;
    }
    const next = tabbableBeside(host, direction, document);
    if (next !== null) {
      next.focus();
    } else if (this.ownsElement(document.activeElement)) {
      (document.activeElement as HTMLElement).blur();
    }
  }

  /**
   * Tabbing into the app from the page lands on its first stop, and
   * Shift+Tab on its last, as tabbing into any widget would, rather
   * than on a canvas with nothing focused that takes one more key.
   *
   * The browser's Tab moves focus to the canvas; the shell saw the key
   * go down outside the app and, when the canvas takes focus from
   * something that is not the app's, sends the worker that Tab again.
   */
  private attachTabEntry(canvas: HTMLCanvasElement, host: HTMLElement): () => void {
    const doc = host.ownerDocument;
    let entering: 0 | 1 | -1 = 0;
    const onKeyDown = (event: KeyboardEvent): void => {
      entering = event.key === 'Tab' && !this.ownsElement(event.target) ? (event.shiftKey ? -1 : 1) : 0;
    };
    const onKeyUp = (): void => {
      entering = 0;
    };
    const onFocus = (event: FocusEvent): void => {
      const direction = entering;
      entering = 0;
      if (direction === 0 || this.ownsElement(event.relatedTarget)) {
        return;
      }
      // From nothing focused, so Tab lands on the first stop and
      // Shift+Tab on the last: a node the app kept focused while the
      // page had the keyboard (the row clicked before the search field
      // was) is not where the keyboard comes back in.
      this.post({ type: 'blur' });
      const modifiers = { shift: direction < 0, ctrl: false, alt: false, meta: false };
      this.post({ type: 'keyDown', key: 'Tab', code: 'Tab', modifiers, at: epochNow(), textFollows: false });
      this.post({ type: 'keyUp', key: 'Tab', code: 'Tab', modifiers, at: epochNow() });
    };
    doc.addEventListener('keydown', onKeyDown, true);
    doc.addEventListener('keyup', onKeyUp, true);
    canvas.addEventListener('focus', onFocus);
    return () => {
      doc.removeEventListener('keydown', onKeyDown, true);
      doc.removeEventListener('keyup', onKeyUp, true);
      canvas.removeEventListener('focus', onFocus);
    };
  }

  private forwardKeyUp(event: KeyboardEvent): void {
    if (isImeKey(event)) {
      return;
    }
    this.flushPendingMove();
    if (this.options.interceptKey?.(event) === true) {
      event.preventDefault();
    }
    this.post({
      type: 'keyUp',
      key: event.key,
      code: event.code,
      modifiers: modifiersFrom(event),
      at: epochFromEvent(event)
    });
  }

  /**
   * Turns the layout inspector on or off in the worker: hover boxes and
   * a measure heatmap over the scene, and explanations via `onInspect`.
   */
  setInspector(enabled: boolean): void {
    this.post({ type: 'inspector', enabled });
  }

  /**
   * Receives what a devtools panel asked for through `devtools`, and
   * updates to whatever it is watching. A method rather than an option
   * because a panel attaches to an application that is already
   * running, and detaches from one that keeps running.
   */
  onDevtools(listener: ((event: DevtoolsEvent) => void) | null): void {
    this.devtoolsListener = listener;
  }

  /**
   * Passes a devtools panel's request to the render worker, and a
   * console request to the application worker as well: each worker
   * forwards its own console, and the shell names the thread.
   */
  devtools(request: DevtoolsRequest): void {
    this.post({ type: 'devtools', request });
    if (request.kind === 'console') {
      this.consoleForwarding = request.enabled;
      this.appLogicWorker?.postMessage({ type: 'gesso:console', enabled: request.enabled } as ConsoleForwardingMessage);
    }
  }

  /**
   * Chooses what the application is told about the appearance.
   *
   * `auto` follows the platform: `prefers-color-scheme`, or what the
   * host reports through `setPlatformColorScheme`. `light` and `dark`
   * stop following and report themselves, for a host with its own
   * control — the reader of a documentation site who has picked dark
   * against a light system, or a desktop window with an appearance
   * setting of its own.
   *
   * Safe to call before `mount`: the preference is remembered and sent
   * when the worker starts.
   */
  setColorScheme(preference: ColorSchemePreference): void {
    this.colorSchemePreference = preference;
    // Undefined until `mount`, which calls this again once it is there.
    this.appLogicWorker?.colorSchemePreference?.(preference);
    this.reportColorScheme();
  }

  /**
   * Tells the shell which appearance the platform is in, for a host
   * that knows better than `prefers-color-scheme`.
   *
   * From the first call, `auto` follows these reports and no longer
   * watches the media query. It does not change the preference: an
   * application that asked for `light` or `dark` (`createApp({
   * colorScheme })`, `ShellService.preferColorScheme`) keeps it, and
   * this is what it goes back to when it asks for `auto` again. A
   * desktop window's main thread passes `createRemoteBridge`'s
   * `onColorScheme` here, because the webview's media query is wrong on
   * WebKitGTK.
   *
   * Safe to call before `mount`.
   */
  setPlatformColorScheme(scheme: ColorScheme): void {
    this.platformColorScheme = scheme;
    if (this.colorSchemePreference === 'auto') {
      this.reportColorScheme();
    }
  }

  /** Tells the render worker the appearance the preference resolves to. */
  private reportColorScheme(): void {
    this.detachColorScheme?.();
    this.detachColorScheme = null;
    if (this.renderWorker === undefined) {
      return;
    }
    const preference = this.colorSchemePreference;
    if (preference !== 'auto') {
      this.post({ type: 'colorScheme', scheme: preference });
    } else if (this.platformColorScheme !== undefined) {
      this.post({ type: 'colorScheme', scheme: this.platformColorScheme });
    } else {
      // Reports once immediately as well as on change, for the reason
      // reduced motion does: nobody fires a `change` event at an app
      // that started in the appearance it is already in.
      this.detachColorScheme = observeColorScheme(scheme => this.post({ type: 'colorScheme', scheme }));
    }
  }

  /**
   * Runs the display's refresh loop on the runtime's behalf.
   *
   * The one piece of per-frame work the shell genuinely has to do:
   * `requestAnimationFrame` is tied to the compositor and does not
   * exist in a worker, so without this the render worker can only
   * guess at a cadence with a timer — a fixed sixty on a 165Hz
   * display, aligned to none of its refreshes.
   *
   * The loop is free-running while the worker wants frames rather than
   * armed per frame, because a request-per-frame costs a round trip
   * inside every frame and halves the rate whenever the request misses
   * that vsync's callback. Each tick is a bare timestamp, and the loop
   * stops the moment the worker says it is idle — so an app doing
   * nothing costs nothing here.
   */
  private setFrameLoop(running: boolean): void {
    if (!running) {
      if (this.frameHandle !== null) {
        cancelAnimationFrame(this.frameHandle);
        this.frameHandle = null;
      }
      return;
    }
    if (this.frameHandle !== null) {
      return;
    }
    const step = (time: number): void => {
      // Re-armed before posting, so a worker that keeps wanting frames
      // never waits a refresh for the shell to come back round.
      this.frameHandle = requestAnimationFrame(step);
      this.post({ type: 'tick', time });
    };
    this.frameHandle = requestAnimationFrame(step);
  }

  /**
   * Measures the display's interval on this thread's refreshes and tells
   * the worker, whose own may keep no display's time; see
   * `displayInterval` in the protocol. A dozen refreshes, once, at start.
   */
  private measureDisplay(): void {
    if (typeof requestAnimationFrame !== 'function') {
      return;
    }
    const times: number[] = [];
    const step = (time: number): void => {
      times.push(time);
      if (times.length < DISPLAY_SAMPLES) {
        requestAnimationFrame(step);
        return;
      }
      const gaps = times
        .slice(1)
        .map((value, index) => value - times[index]!)
        .sort((a, b) => a - b);
      this.post({ type: 'displayInterval', ms: gaps[Math.floor(gaps.length / 2)]!, origin: performance.timeOrigin });
    };
    requestAnimationFrame(step);
  }

  dispose(): void {
    this.disposed = true;
    this.stopNativeEvents?.();
    this.stopNativeEvents = null;
    this.disconnectWebMcp?.();
    this.disconnectWebMcp = null;
    // An app that is gone has no work to lose.
    if (typeof window !== 'undefined') {
      setLeaveWarning(window, false);
    }
    this.ready = false;
    this.setFrameLoop(false);
    this.detachColorScheme?.();
    this.detachColorScheme = null;
    this.detachViewportInsets?.();
    this.detachViewportInsets = null;
    this.proxy?.dispose();
    this.proxy = null;
    this.islandHost?.dispose();
    this.islandHost = null;
    this.surfaceHost?.dispose();
    this.surfaceHost = null;
    this.heldSurfaces = null;
    this.frames = null;
    this.heldIslands = null;
    this.mirror?.dispose();
    this.mirror = null;
    if (this.history !== null) {
      releaseShellHistory(this.history, this.ownsHistory);
    }
    this.history = null;
    this.ownsHistory = false;
    this.detachInput?.();
    this.detachInput = null;
    this.detachTabEntry?.();
    this.detachTabEntry = null;
    this.audio?.dispose();
    void this.dragOut?.then(shell => shell.dispose());
    this.audio = null;
    this.resizeObserver?.disconnect();
    this.resizeObserver = null;
    this.stopPixelRatio?.();
    this.stopPixelRatio = null;
    this.stopDevicePixels?.();
    this.stopDevicePixels = null;
    this.devicePixels = null;
    // A remount starts from nothing in flight. The new worker is told
    // its size in `init`, and an acknowledgement from the old one
    // would be about a canvas that no longer exists.
    this.resizeInFlight = false;
    this.heldResize = null;
    this.canvasOrigin = null;
    this.dropPendingMove();
    if (this.renderWorker !== undefined) {
      this.renderWorker.postMessage({ type: 'dispose' } as ShellToRuntimeMessage);
      this.renderWorker.removeEventListener('message', this.handleWorkerMessage);
      this.renderWorker.removeEventListener('error', this.handleWorkerFailure);
      this.renderWorker.terminate();
      this.renderWorker = undefined;
    }
    this.appLogicWorker?.removeEventListener('message', this.handleAppWorkerMessage);
    if (this.ownsAppLogicWorker) {
      (this.appLogicWorker as Worker | undefined)?.removeEventListener('error', this.handleAppWorkerFailure);
      (this.appLogicWorker as Worker | undefined)?.terminate();
    }
    this.appLogicWorker = undefined;
    this.ownsAppLogicWorker = false;
    this.pictureWorker?.terminate();
    this.pictureWorker = undefined;
    if (this.canvas !== undefined && this.canvas.parentElement === this.host) {
      this.host?.removeChild(this.canvas);
    }
    this.canvas = undefined;
    this.host = undefined;
  }

  /**
   * The application worker talks to the render worker over the hub,
   * never to the shell; the one thing it says to the shell is a
   * forwarded console entry, which is the one thing the render worker
   * cannot say for it.
   */
  private readonly handleAppWorkerMessage = (event: MessageEvent<unknown>): void => {
    if (isConsoleEntryMessage(event.data)) {
      this.devtoolsListener?.({ kind: 'console', entry: { ...event.data.entry, thread: 'app' } });
    }
  };

  private readonly handleWorkerMessage = (event: MessageEvent<RuntimeToShellMessage>): void => {
    const message = event.data;
    if (message.type === 'frame') {
      this.options.onFrame?.({
        frame: message.frame,
        durationMs: message.durationMs,
        nodes: message.nodes,
        measured: message.measured,
        relayoutRoots: message.relayoutRoots,
        layoutPasses: message.layoutPasses,
        at: message.at,
        inputLatencyMs: message.inputLatencyMs,
        time: message.time,
        wheelScroll: message.wheelScroll,
        phases: message.phases,
        renderer: message.renderer,
        gpu: message.gpu
      });
      return;
    }
    if (message.type === 'error') {
      this.report(message.message, message.stack, message.source);
      return;
    }
    if (message.type === 'ready') {
      this.ready = true;
      this.measureDisplay();
      return;
    }
    if (message.type === 'frameLoop') {
      this.setFrameLoop(message.running);
      return;
    }
    if (message.type === 'inspect') {
      this.options.onInspect?.(message.report);
      return;
    }
    if (message.type === 'devtools') {
      this.devtoolsListener?.(message.event);
      return;
    }
    if (message.type === 'cursor') {
      // The worker decided what the pointer is over; only the DOM can
      // show it. An empty string restores the stylesheet's cursor.
      if (this.canvas !== undefined) {
        this.canvas.style.cursor = message.cursor ?? '';
      }
      return;
    }
    if (message.type === 'dragOffer' || message.type === 'dragAccepted') {
      const canvas = this.canvas;
      if (canvas !== undefined) {
        this.dragOut ??= import('../dragOut').then(({ attachDragOut }) =>
          attachDragOut(
            canvas,
            message => this.post(message),
            () => this.native()
          )
        );
        // In the order they were sent: each waits on the same load.
        void this.dragOut.then(shell => shell.hear(message));
      }
      return;
    }
    if (message.type === 'claimedKeys') {
      // Cached, as the scrollability is: read when a key arrives.
      this.claimedKeys = new Set(message.keys);
      return;
    }
    if (message.type === 'scrollability') {
      // Cached, not acted on: the wheel handler reads it synchronously
      // when an event arrives, which is the whole reason the worker
      // pushes it ahead of time.
      this.scrollability = message.scrollability;
      if (this.canvas !== undefined) {
        this.canvas.style.touchAction = touchActionFor(message.scrollsAnything);
      }
      return;
    }
    if (message.type === 'resized') {
      this.handleResized(message);
      return;
    }
    if (message.type === 'editing') {
      this.proxy?.update(message.state);
      return;
    }
    if (message.type === 'selectionText') {
      this.proxy?.setSelectedText(message.text);
      return;
    }
    if (message.type === 'clipboard') {
      // Answered on every path: `writeClipboard` never rejects.
      const written =
        message.image === undefined ? writeClipboard(message.text) : writeClipboardImage(message.image, message.text);
      void written.then(copied => this.post({ type: 'clipboardResult', id: message.id, copied }));
      return;
    }
    if (message.type === 'clipboardRead') {
      // Answered on every path: `readClipboard` never rejects.
      void readClipboard().then(text => this.post({ type: 'clipboardReadResult', id: message.id, text }));
      return;
    }
    if (message.type === 'underlayCapture') {
      // Answered on every path, with null when nothing is drawn under the canvas.
      const host = this.surfaceHost;
      const answer = (bitmap: ImageBitmap | null, note?: string): void =>
        this.post(
          note === undefined
            ? { type: 'underlayCaptureResult', id: message.id, bitmap }
            : { type: 'underlayCaptureResult', id: message.id, bitmap, note },
          bitmap === null ? [] : [bitmap]
        );
      if (host === null) {
        answer(null);
        return;
      }
      void host.capture(message, message.scale).then(
        found => answer(found.bitmap, found.note),
        () => answer(null)
      );
      return;
    }
    if (message.type === 'openUrl') {
      openUrlWith(this.options.onOpenUrl, message.url);
      return;
    }
    if (message.type === 'openRoute') {
      openRouteWith(
        this.options.onOpenRoute,
        message.url,
        this.history,
        // `noopener` for the reason `openUrl` has it, and no
        // `noreferrer`: the tab is this application's own page, and
        // its server is owed the referrer as much as any of its pages.
        address => window.open(address, '_blank', 'noopener'),
        // No address to open, so the link is followed here: written to
        // the history as the router would have, and reported back as
        // the url the window is now at, which the router resolves.
        url => {
          this.applyHistory('push', url);
          this.post({ type: 'url', url });
        }
      );
      return;
    }
    if (message.type === 'redirect') {
      redirectWith(this.options.onRedirect, message.url, window.location);
      return;
    }
    if (message.type === 'leaveWarning') {
      if (this.options.onLeaveWarning === undefined) {
        setLeaveWarning(window, message.on);
      } else {
        this.options.onLeaveWarning(message.on);
      }
      return;
    }
    if (message.type === 'title') {
      if (this.options.onTitle === undefined) {
        document.title = message.title;
      } else {
        this.options.onTitle(message.title);
      }
      return;
    }
    if (message.type === 'tabExit') {
      this.leaveByTab(message.direction);
      return;
    }
    if (message.type === 'findShortcut') {
      this.findClaimed = message.on;
      return;
    }
    if (message.type === 'preferColorScheme') {
      this.setColorScheme(message.preference);
      return;
    }
    if (message.type === 'fullscreen') {
      // The canvas rather than the document body: what the application
      // draws on is what should fill the screen.
      if (this.canvas !== undefined) {
        setElementFullscreen(this.canvas, message.enter);
      }
      return;
    }
    if (message.type === 'popup') {
      this.openPopup(message);
      return;
    }
    if (message.type === 'storage') {
      // The one call in this file that reaches a browser API the
      // render worker cannot: `localStorage` is on the window. What
      // comes back is plain data, and the shell judges none of it.
      this.post({
        type: 'storageResult',
        id: message.id,
        result: performShellStorage(message, () => globalThis.localStorage)
      });
      return;
    }
    if (message.type === 'native') {
      // At once, in the task the message arrived in, for the picker's
      // sake; answered on every path, because `perform` never rejects.
      void this.native()
        .then(host => host.perform(message.request))
        .then(result => this.post({ type: 'nativeResult', id: message.id, result }));
      return;
    }
    if (message.type === 'file') {
      // Pickers, handles and IndexedDB are all the window's. The picker
      // is shown now, in the task this message arrived in, and not after
      // the module below has loaded: a browser shows one only while the
      // click that asked is fresh. The answer is posted on every path —
      // `perform` never rejects — and a file read goes back with its
      // buffer moved rather than copied.
      const opened = openPicker((this.pickers ??= windowPickers(window)), message.request);
      void this.loadFiles().then(({ ShellFiles, browserFilesHost, fileResultTransfer }) => {
        this.files ??= new ShellFiles(browserFilesHost(window));
        return this.files
          .perform(message.request, opened)
          .then(result => this.post({ type: 'fileResult', id: message.id, result }, fileResultTransfer(result)));
      });
      return;
    }
    if (message.type === 'audio') {
      // In the order they were sent: each waits on the same load, and
      // its callbacks run in the order they were added.
      const request = message.request;
      void this.loadAudio().then(({ AudioSink }) => {
        if (this.disposed) {
          // Gone while the module loaded: no element to make.
          return;
        }
        this.audio ??= new AudioSink({
          sample: sample => this.post({ type: 'audioSample', sample }),
          action: action => this.post({ type: 'audioAction', action })
        });
        this.audio.handle(request);
      });
      return;
    }
    if (message.type === 'semantics') {
      this.mirror?.apply(message.update);
      return;
    }
    if (message.type === 'surfaces') {
      const update = message.update;
      this.withSurfaces(host => host.apply(update));
      return;
    }
    if (message.type === 'present') {
      this.showFrame(message.bitmap, message.surfaces);
      return;
    }
    if (message.type === 'surfaceCommand') {
      const command = message.command;
      this.withSurfaces(host => host.command(command));
      return;
    }
    if (message.type === 'islands') {
      if (this.islandHost !== null) {
        this.islandHost.apply(message.update);
      } else {
        this.heldIslands?.push(message.update);
      }
      return;
    }
    if (message.type === 'history') {
      this.applyHistory(message.action, message.url);
    }
  };

  /**
   * Keeps the worker told of the window's address, and answers the one
   * it starts at.
   *
   * That first one is not posted from here: `mount` puts it on `init`,
   * because an app opened directly at a url must start on the screen
   * that url names. Posted after `init`, as it used to be, it reached a
   * render worker that had already built its tree on the root route
   * and run that screen's effects — an app that opened its last
   * document on `/` did so for a tab opened at `/d/new`.
   */
  private attachHistory(): string {
    const { history, owned } = resolveShellHistory(this.options.history);
    this.history = history;
    this.ownsHistory = owned;
    history.onChange(url => this.post({ type: 'url', url }));
    return history.url;
  }

  /**
   * Opens a popup for the render worker and tells it what happened.
   *
   * `noopener` is deliberately absent, though the sibling `openUrl`
   * above sets it. `window.open` answers `null` whenever `noopener` is
   * given, whether the window appeared or was refused, so a popup
   * opened that way could not be reported on, and reporting is the
   * whole reason this request exists rather than another `openUrl`.
   * The page opened is a different origin, so the opener reference it
   * gains is the ordinary one every OAuth popup has.
   *
   * A reply is posted on every path, including the throwing one, so the
   * promise on the other side always settles.
   */
  private openPopup(request: { id: number; url: string; name: string; width: number; height: number }): void {
    let opened = false;
    try {
      const features = `popup,width=${request.width},height=${request.height}`;
      opened = window.open(request.url, request.name, features) !== null;
    } catch {
      // A sandboxed frame throws rather than returning null.
      opened = false;
    }
    this.post({ type: 'popupResult', id: request.id, opened });
  }

  private applyHistory(action: 'push' | 'replace' | 'back' | 'forward', url?: string): void {
    const history = this.history;
    if (history === null) {
      return;
    }
    if (action === 'back') {
      history.back();
    } else if (action === 'forward') {
      history.forward();
    } else if (url !== undefined) {
      if (action === 'push') {
        history.push(url);
      } else {
        history.replace(url);
      }
    }
    this.appLogicWorker?.routeChanged?.(history.url);
  }

  /**
   * The host `NativeService` is answered by. The browser's is a module
   * of its own, asked for as the app mounts, so the shell does not carry
   * it and a picker asked for later does not wait on a fetch.
   */
  private native(): Promise<NativeHost> {
    return (this.nativeHost ??=
      this.options.native === undefined
        ? import('../nativeBrowser').then(({ browserNativeHost }) => browserNativeHost(window))
        : Promise.resolve(this.options.native));
  }

  private post(message: ShellToRuntimeMessage, transfer: Transferable[] = []): void {
    // A backstop only. An input forwarded from a DOM event carries the
    // event's own timestamp (see `epochFromEvent`); this covers the
    // few that have no event behind them, and costs a listener that
    // forgot to stamp a reading that is late by however long the shell
    // took to get here.
    if (isInputMessage(message) && message.at === undefined) {
      (message as { at?: number }).at = epochNow();
    }
    this.renderWorker?.postMessage(message, transfer);
  }

  private observeResize(element: HTMLElement): void {
    if (typeof ResizeObserver === 'undefined') {
      return;
    }
    this.resizeObserver = new ResizeObserver(entries => {
      const entry = entries[0];
      if (entry === undefined) {
        return;
      }
      // The host has changed shape, so the canvas inside it has very
      // likely moved on the page as well as grown; whatever
      // `attachInput` cached about where it is cannot be trusted.
      this.canvasOrigin = null;
      if (this.fullscreen) {
        // The canvas has been lifted out of the host and is filling
        // the screen, so the host's shape says nothing about how big
        // the surface should be. It reflows *because* the canvas
        // left, and taking that size would shrink the surface behind
        // a screen-sized canvas and have the browser stretch it back
        // up, which is what put every coordinate out.
        return;
      }
      const { width, height } = entry.contentRect;
      if (width > 0 && height > 0) {
        this.hostSize = { width, height };
        this.requestResize({ width, height, dpr: window.devicePixelRatio || 1 });
      }
    });
    this.resizeObserver.observe(element);
    // Moved to a display of another density: the same size, in more or fewer device pixels.
    this.stopPixelRatio = watchPixelRatio(dpr => {
      if (this.hostSize !== null && !this.fullscreen) {
        this.requestResize({ ...this.hostSize, dpr });
      }
    });
    // The canvas's own box in device pixels, which can change while
    // the host's size does not: the host moved to a fractional place.
    if (this.canvas !== undefined) {
      this.stopDevicePixels = observeDevicePixels(this.canvas, pixels => {
        this.devicePixels = pixels;
        if (this.hostSize !== null && !this.fullscreen) {
          this.requestResize({ ...this.hostSize, dpr: window.devicePixelRatio || 1 });
        }
      });
    }
  }

  /**
   * Sends a size to the worker, or holds it back until the worker has
   * caught up with the last one.
   *
   * At most one resize is in flight, for the reason `resizeInFlight`
   * gives: the alternative is a queue of sizes that are all wrong,
   * each bought with a layout and a paint. Overwriting the held size
   * rather than queueing it is the whole trick — a drag of any length
   * costs the worker one layout per acknowledgement rather than one
   * per refresh, and the size that eventually arrives is the size the
   * window ended at.
   */
  private requestResize(requested: { width: number; height: number; dpr: number }): void {
    const size = { ...fitToDevicePixels(requested, requested.dpr, this.devicePixels), dpr: requested.dpr };
    if (this.resizeInFlight) {
      this.heldResize = size;
      return;
    }
    this.resizeInFlight = true;
    this.post({ type: 'resize', ...size });
  }

  /**
   * The worker has applied a resize, so the one being held can go.
   *
   * The dimensions are compared against what is held because the
   * drag usually ends on the size that was already in flight: the
   * worker has it, and posting it again would buy a layout that
   * changes nothing. A held size that differs is the last one the
   * observer reported, and it becomes the resize in flight.
   *
   * There is no timer behind this. The worker acknowledges every
   * `resize` it is sent, including one it decides to drop, so an
   * acknowledgement is owed for as long as the worker lives — and a
   * worker that has stopped answering has stopped painting too, which
   * is not a wrong canvas size but a dead renderer, and is reported
   * as one. A genuinely lost acknowledgement would leave the canvas at
   * the last size the worker applied until the shell is remounted;
   * that is a trade this takes knowingly, in exchange for not having
   * a heuristic timeout re-sending sizes at a worker that is merely
   * slow.
   */
  private handleResized(applied: { width: number; height: number; dpr: number }): void {
    this.resizeInFlight = false;
    const held = this.heldResize;
    this.heldResize = null;
    if (held === null) {
      return;
    }
    if (held.width === applied.width && held.height === applied.height && held.dpr === applied.dpr) {
      return;
    }
    this.resizeInFlight = true;
    this.post({ type: 'resize', ...held });
  }

  /**
   * Forwards DOM input into the worker.
   *
   * UiPlatformAdapter is deliberately not reused here. It decides
   * whether to call preventDefault() from the returned event's
   * flags, and that answer lives in the worker and cannot come back
   * synchronously. The shell instead prevents the defaults that
   * matter — focus stealing on Tab, and the page's own select-all —
   * and lets the worker route everything else.
   *
   * The wheel is the one place where "prevent it and be done" is
   * wrong in both directions, so it reads a cached answer the worker
   * pushed ahead of the event. See `wouldConsumeWheel`.
   */
  /**
   * Whether the runtime will take this wheel, decided from the cached
   * scrollability rather than by asking.
   *
   * `preventDefault()` has to be called synchronously, inside the DOM
   * handler, and the runtime is a `postMessage` away — so the honest
   * answer arrives a frame late or not at all. The shell therefore
   * answers from what the worker last reported about the pointer's
   * scroll chain, which is the same bet a browser makes when it
   * scrolls on the compositor thread.
   *
   * Both mistakes it can make are bounded and recoverable. One frame
   * after a container reaches its edge, one wheel notch may still be
   * swallowed; one frame after it leaves its edge, one may leak to
   * the page. Neither is the failure this replaced, which was every
   * wheel over the canvas dying whether or not there was anything to
   * scroll.
   *
   * See `wheelConsumedBy` for the rule itself.
   */
  private wouldConsumeWheel(event: WheelEvent): boolean {
    return wheelConsumedBy(this.scrollability, event.deltaX, event.deltaY);
  }

  /**
   * Reads where the canvas is and remembers it.
   *
   * Only left and top are kept. The size is the ResizeObserver's
   * business and is already reported as a resize; what an input needs
   * from this rect is the origin to subtract.
   */
  private readCanvasOrigin(canvas: HTMLCanvasElement): { left: number; top: number } {
    const box = canvas.getBoundingClientRect();
    const origin = { left: box.left, top: box.top };
    this.canvasOrigin = origin;
    return origin;
  }

  /**
   * Posts the hover move being held for this frame, if there is one.
   *
   * Every other input this shell sends calls this first, and the
   * ordering is the whole reason it is one function rather than a flag
   * each listener consults. A held move that went out *after* the
   * press, release or wheel that superseded it would leave the worker
   * hovering a position the pointer had already left, and the hover
   * state of a widget is exactly what decides how the next event is
   * drawn.
   *
   * Only hover moves are ever held; see `onPointerMove`.
   */
  private flushPendingMove(): void {
    const move = this.pendingMove;
    this.dropPendingMove();
    if (move !== null) {
      this.postMove(move);
    }
  }

  /**
   * Hands `use` the page's surfaces, made when the worker first sends one,
   * and loaded then: only an app with surfaces carries their host. Made
   * with the canvas, they put two canvases of their own in every app's
   * element, and the shell carried the rasterizer the host replays lists
   * with: Tab reached nothing in the accessibility mirror, the scaffold
   * check found a canvas with no context, and the shell was over its
   * budget. The host's input listeners capture, so they still come
   * before the canvas's own.
   */
  private withSurfaces(use: (host: SurfaceHost) => void): void {
    if (this.surfaceHost !== null) {
      use(this.surfaceHost);
      return;
    }
    const canvas = this.canvas;
    const element = canvas?.parentElement;
    if (this.disposed || canvas === undefined || element == null) {
      return;
    }
    const held = (host: SurfaceHost | null): void => {
      if (host !== null) {
        use(host);
      }
    };
    if (this.heldSurfaces !== null) {
      this.heldSurfaces.push(held);
      return;
    }
    this.heldSurfaces = [held];
    const worker = this.renderWorker;
    void import('../../surfaces/SurfaceHost').then(
      ({ SurfaceHost }) => {
        if (this.disposed || this.renderWorker !== worker) {
          return;
        }
        const host = new SurfaceHost(element, canvas, message => this.post(message));
        host.moveSent(this.moveSeq);
        this.surfaceHost = host;
        const held = this.heldSurfaces ?? [];
        this.heldSurfaces = null;
        for (const each of held) {
          each(host);
        }
      },
      (error: unknown) => {
        const held = this.heldSurfaces ?? [];
        this.heldSurfaces = null;
        console.warn('[gesso] The surface host could not load:', error);
        // Frames waiting behind it are shown without it.
        for (const each of held) {
          each(null);
        }
      }
    );
  }

  /**
   * Shows a frame the worker sent with the changes to the surfaces up to
   * it: those first, then its picture, in this task, so both are on the
   * next refresh; a picture whose changes opened a surface waits for the
   * draw that puts its tiles up (\`SurfaceHost.present\`). Behind a surface
   * host still loading, both wait for it.
   */
  private showFrame(bitmap: ImageBitmap, surfaces: readonly SurfaceShellUpdate[]): void {
    let opened = false;
    for (const update of surfaces) {
      this.withSurfaces(host => {
        opened = host.apply(update, true) || opened;
      });
    }
    const transfer = (): void => {
      if (this.frames === null || this.disposed) {
        bitmap.close();
      } else {
        this.frames.transferFromImageBitmap(bitmap);
      }
      this.post({ type: 'frameShown' });
    };
    // After the changes, behind a host still loading too: \`opened\` is known by then.
    const show = (): void => {
      if (this.surfaceHost === null) {
        transfer();
      } else {
        this.surfaceHost.present(transfer, opened);
      }
    };
    if (this.surfaceHost === null && this.heldSurfaces !== null) {
      this.heldSurfaces.push(show);
    } else {
      show();
    }
  }

  /** Posts a pointer move numbered, and tells the surfaces its number (see `SurfaceShellUpdate.inputSeq`). */
  private postMove(move: PointerMoveMessage): void {
    const seq = ++this.moveSeq;
    this.post({ ...move, seq });
    this.surfaceHost?.moveSent(seq);
  }

  /**
   * Forgets a held hover move and the frame that was to send it,
   * posting nothing. For a detach or a dispose, where the surface the
   * move was measured against is going away.
   */
  private dropPendingMove(): void {
    if (this.moveFrame !== null) {
      cancelAnimationFrame(this.moveFrame);
      this.moveFrame = null;
    }
    this.pendingMove = null;
  }

  private attachInput(canvas: HTMLCanvasElement): () => void {
    /**
     * Where a pointer is, in the canvas's own coordinates.
     *
     * The origin is cached rather than measured per event.
     * `getBoundingClientRect` is a synchronous style and layout flush
     * whenever the document is dirty, and this ran one on every
     * pointermove, pointerdown, pointerup and wheel — on the one
     * thread this whole architecture exists to keep free. The cache is
     * dropped whenever something the shell can hear says the canvas
     * may have moved: the ResizeObserver fires, an ancestor scrolls,
     * or the window resizes.
     *
     * What that trades away is exactness under movement nothing
     * announces — a CSS transition on an ancestor, an element
     * animated by a library that touches no scroll position — where
     * coordinates come out shifted by however far the canvas went.
     * `pointerdown` therefore takes a fresh reading, so every gesture
     * starts from the truth and a single press re-syncs a stale
     * cache. A hover in the meantime can land in the wrong place; a
     * press, and the drag and click that follow it, cannot.
     */
    const toLocal = (clientX: number, clientY: number) => {
      const origin = this.canvasOrigin ?? this.readCanvasOrigin(canvas);
      return { x: clientX - origin.left, y: clientY - origin.top };
    };

    // Whether an editable already had focus when the press began. A
    // press that *starts* editing is the one that has to raise the
    // keyboard; one that lands on a field already being typed into must
    // not, since the keyboard is up and re-taking focus makes it blink.
    let editingAtPress = false;
    const onPointerDown = (event: PointerEvent): void => {
      // A press is the one event worth a layout flush: it starts a
      // gesture, it is rare next to a move, and it is the shell's only
      // chance to notice that something moved the canvas without
      // telling anyone.
      this.canvasOrigin = null;
      this.flushPendingMove();
      const { x, y } = toLocal(event.clientX, event.clientY);
      editingAtPress = this.proxy?.active ?? false;
      // While an editable has focus the proxy's textarea holds DOM
      // focus; the worker decides whether this press keeps it there.
      if (!(this.proxy?.active ?? false)) {
        canvas.focus();
      }
      // The canvas keeps this contact even once it leaves the element,
      // so a drag that runs off the edge is still delivered. A finger
      // is captured implicitly and a mouse is not; capturing both
      // makes the two behave the same.
      capturePointer(canvas, event.pointerId);
      this.post({
        type: 'pointerDown',
        x,
        y,
        buttons: event.buttons,
        modifiers: modifiersFrom(event),
        pointer: pointerDeviceOf(event),
        pressure: pressureOf(event),
        at: epochFromEvent(event)
      });
    };
    const onMouseDown = (event: MouseEvent): void => {
      // A press on something that can be dragged out is left to the
      // browser, which starts no drag from one it was told to ignore.
      if ((this.proxy?.active ?? false) && !canvas.draggable) {
        // The default would move focus to the canvas before the worker
        // has said where the press landed.
        event.preventDefault();
      }
    };
    const onVisibilityChange = (): void => {
      this.post({ type: 'visibility', visible: document.visibilityState !== 'hidden' });
    };
    const detachFullscreen = observeFullscreen(canvas, active => {
      // Entering or leaving fullscreen moves the canvas and changes
      // its size without the host's `ResizeObserver` hearing anything;
      // see `surfaceBox`. Both halves matter: the cached origin makes
      // a hover land in the wrong place, and the stale size makes
      // every coordinate wrong by the ratio between the two.
      this.canvasOrigin = null;
      this.fullscreen = active;
      this.post({ type: 'fullscreenChanged', active });
      afterLayout(() => {
        this.canvasOrigin = null;
        const box = this.host === undefined ? null : surfaceBox(canvas, this.host, active);
        if (box !== null) {
          this.requestResize({ ...box, dpr: window.devicePixelRatio || 1 });
        }
      });
    });
    // Once here as well as on change, for the reason visibility is
    // sent once: a canvas mounted into a document that is already
    // fullscreen never fires the event.
    this.post({ type: 'fullscreenChanged', active: isDocumentFullscreen(canvas) });
    // Sent once here as well as on change, for the reason the reduced
    // motion listener below gives for itself: a tab that is *already*
    // hidden when it starts never fires `visibilitychange`, so without
    // this the runtime assumes it is on screen and lays out and paints
    // a canvas nobody can see. That is not hypothetical — a page opened
    // in a background tab, or behind another window, is exactly this.
    onVisibilityChange();
    // Sent once here as well as on change: someone who already has the
    // preference on must not watch the first screen animate.
    const detachReducedMotion = observeReducedMotion(reduced => {
      this.post({ type: 'reducedMotion', reduced });
    });
    const detachContrast = observeContrast(contrast => this.post({ type: 'contrast', contrast }));
    const detachTextScale =
      this.options.textSize === 'fixed' ? () => {} : observeTextScale(scale => this.post({ type: 'textScale', scale }));
    const detachPointer = observePointer(pointer => this.post({ type: 'pointer', pointer }));
    const detachWindowActive = observeWindowActive(active => this.post({ type: 'windowActive', active }));
    const onPointerMove = (event: PointerEvent): void => {
      const { x, y } = toLocal(event.clientX, event.clientY);
      const move: PointerMoveMessage = {
        type: 'pointerMove',
        x,
        y,
        buttons: event.buttons,
        modifiers: modifiersFrom(event),
        pointer: pointerDeviceOf(event),
        pressure: pressureOf(event),
        at: epochFromEvent(event)
      };
      if (event.buttons !== 0) {
        // Something is pressed, so every point is forwarded. A drag, a
        // text selection, a scrollbar thumb and the touch scroller's
        // fling velocity are all computed from the stream itself, and
        // thinning it would quietly change what they do rather than
        // save work. Coalescing is only ever right for hover, where
        // the newest position is the whole of the information.
        this.flushPendingMove();
        this.postMove(move);
        return;
      }
      this.pendingMove = move;
      // One frame, one hover hit-test. A high-rate mouse reports
      // hundreds of moves a second and the worker answers each with a
      // hit-test whose result the next one discards, so the held move
      // is overwritten and a single frame sends the last of them. The
      // timestamp posted is that newest event's, not the frame's, so
      // the latency reading still measures from the input.
      this.moveFrame ??= requestAnimationFrame(() => {
        this.moveFrame = null;
        this.flushPendingMove();
      });
    };
    const onPointerUp = (event: PointerEvent): void => {
      this.flushPendingMove();
      const { x, y } = toLocal(event.clientX, event.clientY);
      this.post({
        type: 'pointerUp',
        x,
        y,
        buttons: event.buttons,
        modifiers: modifiersFrom(event),
        pointer: pointerDeviceOf(event),
        pressure: pressureOf(event),
        at: epochFromEvent(event)
      });
      // The worker's answer to the press has arrived by now — a round
      // trip is a frame and a tap is not — so the proxy already holds
      // DOM focus, taken from a message rather than from a gesture. A
      // phone ignores that one. This is the last gesture task of the
      // press, and the only chance to ask again.
      if (!editingAtPress && (this.proxy?.active ?? false)) {
        this.proxy?.raiseKeyboard();
      }
    };
    const onPointerCancel = (event: PointerEvent): void => {
      this.flushPendingMove();
      this.post({ type: 'pointerCancel', pointer: pointerDeviceOf(event) });
    };
    const onWheel = (event: WheelEvent): void => {
      this.flushPendingMove();
      if (this.wouldConsumeWheel(event)) {
        event.preventDefault();
      }
      const { x, y } = toLocal(event.clientX, event.clientY);
      this.post({
        type: 'wheel',
        x,
        y,
        deltaX: event.deltaX,
        deltaY: event.deltaY,
        // Forwarded, not converted: what a line is worth is a policy
        // question and policy lives in the runtime.
        deltaMode: event.deltaMode,
        wheelDeltaY: wheelDeltaYOf(event),
        modifiers: modifiersFrom(event),
        at: epochFromEvent(event)
      });
    };
    // A trackpad pinch, as WebKit reports it. Chromium and Firefox send
    // a pinch as a wheel with ctrlKey set, deltaY in hundredths of the
    // scale's natural log, and a canvas that zooms on the wheel takes
    // it with no more than that. WebKit sends gesture events instead,
    // and a web view that magnifies zooms the whole page on them, the
    // application's chrome along with the canvas. So the shell turns
    // each step of the gesture into the wheel a Chromium pinch would
    // have been, and keeps it from the page by the same rule as a
    // wheel: when the chain under the pointer would take that wheel.
    let pinchScale = 1;
    const onGestureStart = (event: Event): void => {
      pinchScale = 1;
      if (this.scrollability.up || this.scrollability.down) {
        event.preventDefault();
      }
    };
    const onGestureChange = (event: Event): void => {
      const pinch = event as PinchGestureEvent;
      const deltaY = pinchWheelDelta(pinchScale, pinch.scale);
      pinchScale = pinch.scale;
      if (deltaY === 0) {
        return;
      }
      this.flushPendingMove();
      if (wheelConsumedBy(this.scrollability, 0, deltaY)) {
        event.preventDefault();
      }
      const { x, y } = toLocal(pinch.clientX, pinch.clientY);
      this.post({
        type: 'wheel',
        x,
        y,
        deltaX: 0,
        deltaY,
        deltaMode: 0,
        modifiers: { ...modifiersFrom(pinch), ctrl: true },
        at: epochFromEvent(pinch)
      });
    };
    const onGestureEnd = (event: Event): void => {
      if (this.scrollability.up || this.scrollability.down) {
        event.preventDefault();
      }
    };
    const onKeyDown = (event: KeyboardEvent): void => this.forwardKeyDown(event);
    const onKeyUp = (event: KeyboardEvent): void => this.forwardKeyUp(event);
    // A wheel or a hover over an island's element is the canvas's, as if
    // the element were not there: a list scrolls with the pointer over a
    // field in it, and the hover leaves whatever it was on.
    this.islandInput = { wheel: onWheel, hover: onPointerMove };
    /**
     * The canvas has moved on the page without necessarily changing
     * size: an ancestor scrolled, or the window resized and the page
     * reflowed around it.
     *
     * The cached origin is dropped rather than re-read, so the cost is
     * paid by the next event that actually needs a position and not by
     * the scroll — and a scroll that nothing is pointing at costs
     * nothing at all.
     */
    const onCanvasMayHaveMoved = (): void => {
      this.canvasOrigin = null;
    };

    // Files dragged in from the desktop. Their bytes are moved to the
    // render worker rather than copied: a dropped file is the largest
    // thing this shell ever posts, and it has no further use for it.
    const detachFileDrop = attachFileDrop(canvas, toLocal, (message, transfer) => this.post(message, transfer));

    canvas.addEventListener('mousedown', onMouseDown);
    document.addEventListener('visibilitychange', onVisibilityChange);
    canvas.addEventListener('pointerdown', onPointerDown);
    canvas.addEventListener('pointermove', onPointerMove);
    canvas.addEventListener('pointerup', onPointerUp);
    canvas.addEventListener('pointercancel', onPointerCancel);
    canvas.addEventListener('wheel', onWheel, { passive: false });
    canvas.addEventListener('gesturestart', onGestureStart);
    canvas.addEventListener('gesturechange', onGestureChange);
    canvas.addEventListener('gestureend', onGestureEnd);
    canvas.addEventListener('keydown', onKeyDown);
    canvas.addEventListener('keyup', onKeyUp);
    // A key aimed at the page itself, when the app is the page: the
    // canvas takes focus, so the keys after it arrive the usual way.
    const aimedAtPage = (target: EventTarget | null): boolean =>
      target === null || target === document || target === document.body || target === document.documentElement;
    const onPageKeyDown = (event: KeyboardEvent): void => {
      if (aimedAtPage(event.target)) {
        canvas.focus({ preventScroll: true });
        this.forwardKeyDown(event);
      }
    };
    const onPageKeyUp = (event: KeyboardEvent): void => {
      if (aimedAtPage(event.target)) {
        this.forwardKeyUp(event);
      }
    };
    const pageKeys = this.options.pageKeys === true;
    if (pageKeys) {
      document.addEventListener('keydown', onPageKeyDown);
      document.addEventListener('keyup', onPageKeyUp);
    }
    // Capturing, because a scroll only reaches the scrolled element
    // and its ancestors otherwise, and it is an *ancestor* of the
    // canvas scrolling that moves the canvas. Passive, because this
    // never prevents one and a non-passive scroll listener on the
    // window is exactly the thing that keeps a browser from scrolling
    // off the main thread.
    window.addEventListener('scroll', onCanvasMayHaveMoved, { capture: true, passive: true });
    window.addEventListener('resize', onCanvasMayHaveMoved);

    return () => {
      detachReducedMotion();
      detachContrast();
      detachTextScale();
      detachPointer();
      detachWindowActive();
      detachFullscreen();
      detachFileDrop();
      canvas.removeEventListener('mousedown', onMouseDown);
      document.removeEventListener('visibilitychange', onVisibilityChange);
      canvas.removeEventListener('pointerdown', onPointerDown);
      canvas.removeEventListener('pointermove', onPointerMove);
      canvas.removeEventListener('pointerup', onPointerUp);
      canvas.removeEventListener('pointercancel', onPointerCancel);
      canvas.removeEventListener('wheel', onWheel);
      canvas.removeEventListener('gesturestart', onGestureStart);
      canvas.removeEventListener('gesturechange', onGestureChange);
      canvas.removeEventListener('gestureend', onGestureEnd);
      canvas.removeEventListener('keydown', onKeyDown);
      canvas.removeEventListener('keyup', onKeyUp);
      if (pageKeys) {
        document.removeEventListener('keydown', onPageKeyDown);
        document.removeEventListener('keyup', onPageKeyUp);
      }
      window.removeEventListener('scroll', onCanvasMayHaveMoved, { capture: true });
      window.removeEventListener('resize', onCanvasMayHaveMoved);
      this.islandInput = null;
      // A frame still holding a hover move would post it against a
      // surface that is no longer listening, so it is dropped rather
      // than flushed.
      this.dropPendingMove();
      this.canvasOrigin = null;
    };
  }
}

function resolveHost(host: HTMLElement | string): HTMLElement {
  if (typeof host !== 'string') {
    return host;
  }
  const element = document.querySelector<HTMLElement>(host);
  if (element === null) {
    throw new Error(`Mount host '${host}' was not found.`);
  }
  return element;
}

/** Ctrl+A, or Cmd+A on a Mac: select every selectable text in the app. */
function isSelectAll(event: KeyboardEvent): boolean {
  return (event.ctrlKey || event.metaKey) && !event.altKey && (event.key === 'a' || event.key === 'A');
}

/** Ctrl+F, or Cmd+F on a Mac: open the app's find bar. */
function isFind(event: KeyboardEvent): boolean {
  return (event.ctrlKey || event.metaKey) && !event.altKey && (event.key === 'f' || event.key === 'F');
}

/**
 * Whether the runtime will take a wheel with these deltas, given what
 * it last said about the pointer's scroll chain.
 *
 * The shell has to answer this synchronously, inside the DOM handler,
 * and the runtime is a `postMessage` away — so it answers from the
 * last frame's report. That is the same bet a browser makes when it
 * scrolls on the compositor thread, and both mistakes it allows are
 * one frame long: a notch swallowed just after a container reached
 * its edge, or one leaked to the page just after it left it. Neither
 * is the failure this replaced, which was every wheel over the canvas
 * dying whether or not there was anything to scroll.
 *
 * The dominant axis decides, matching the runtime's own rule that a
 * container scrolls on one axis at a time. A wheel with no delta in
 * that axis is never consumed.
 */
export function wheelConsumedBy(scrollability: UiScrollability, deltaX: number, deltaY: number): boolean {
  if (Math.abs(deltaY) >= Math.abs(deltaX)) {
    if (deltaY > 0) {
      return scrollability.down;
    }
    return deltaY < 0 ? scrollability.up : false;
  }
  if (deltaX > 0) {
    return scrollability.right;
  }
  return deltaX < 0 ? scrollability.left : false;
}

/**
 * WebKit's `GestureEvent`, as far as a pinch uses it. Not in the DOM
 * typings, since no other engine has it.
 */
interface PinchGestureEvent extends Event {
  readonly scale: number;
  readonly clientX: number;
  readonly clientY: number;
  readonly shiftKey: boolean;
  readonly ctrlKey: boolean;
  readonly altKey: boolean;
  readonly metaKey: boolean;
}

/**
 * The wheel a Chromium pinch from one scale to the next would have
 * been: `deltaY` is -100·ln of the step, so spreading the fingers
 * scrolls up and zooms in, and a handler written for Chromium's pinch
 * takes WebKit's unchanged. Zero for a step that did not move, or a
 * scale that is not a scale.
 */
export function pinchWheelDelta(from: number, to: number): number {
  if (!(from > 0) || !(to > 0) || from === to) {
    return 0;
  }
  return -100 * Math.log(to / from);
}

/**
 * The logical size to start a runtime at, in CSS pixels.
 *
 * The canvas's border box is what the runtime draws into and what
 * pointer coordinates are measured against, so it is the measurement
 * that matters. It is zero before the first layout — a host mounted
 * while detached, or a test double — so the host's content box is the
 * fallback, and a fixed default the last resort.
 */
export function measure(canvas: HTMLCanvasElement, host: HTMLElement): { width: number; height: number } {
  const box = canvas.getBoundingClientRect();
  if (box.width > 0 && box.height > 0) {
    return { width: box.width, height: box.height };
  }
  const style = typeof getComputedStyle === 'function' ? getComputedStyle(host) : undefined;
  const pad = (value: string | undefined): number => parseFloat(value ?? '0') || 0;
  const width = host.clientWidth - pad(style?.paddingLeft) - pad(style?.paddingRight);
  const height = host.clientHeight - pad(style?.paddingTop) - pad(style?.paddingBottom);
  return { width: width > 0 ? width : 600, height: height > 0 ? height : 600 };
}

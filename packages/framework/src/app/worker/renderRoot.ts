import { surfaces } from '../../surfaces/SurfaceRegistry';
import type { FrameworkChild } from '../../ComponentElement';
import { AgentActivityService } from '../AgentActivityService';
import { createComponent } from '../../createComponent';
import type { ComponentType } from '../../FunctionComponent';
import { APPLICATION_WORKER, portHandle, servePorts, type PortHost, type WorkerHandle } from '../../worker/WorkerPorts';
import { AGENT_PORT, refuseAgentPort } from '../../agent/port';
import type { AgentPortStarting } from '../../agent/remote';
import type { AgentToolDefinition } from '../../agent/tools';
import type { AgentConfirmAsk, AgentNote, ApplicationAgentParts, NotedError } from '../../agent/app';
import type { DesignThemes } from '../../agent/designedTheme';
import type { RenderFrameDefault } from '../../agent/ui';
import { isClaimedError } from '../claimedErrors';
import type { ServedChannel } from '../../channel/serveChannels';
import { captureConsole } from '../../worker/captureConsole';
import {
  createChannelRegistry,
  type ChannelRegistration,
  type ChannelRegistryHandle
} from '../../channel/createChannelRegistry';
import type { ChannelSource } from '../../channel/provide';
import type { ChannelToken } from '../../channel/ChannelToken';
import { registerHyphenation, type HyphenationSource } from 'gesso-core';
import { slowTaskWatching, UiHostFrameClock } from 'gesso-core/internal';
import { FrameService } from '../FrameService';
import { ShellService } from '../ShellService';
import { UiScaleBoundary } from './uiScale';
import { GessoRuntime, type RendererChoice } from '../GessoRuntime';
import { ServiceRegistry } from '../../service/ServiceRegistry';
import type { MediaOptions } from '../MediaService';
import type { FontFamilyDeclaration } from '../FontService';
import type { PictureRegistry } from '../../pictures/definePictures';
import type { RouterRoutes } from '../../router/RouterService';
import { drawsOnCpu } from './drawsOnCpu';
import { FramePresenter, type FrameCopy } from './FramePresenter';
import {
  isDiscreteInputMessage,
  isInputMessage,
  type RuntimeToShellMessage,
  type ShellToRuntimeMessage,
  type RuntimeErrorSource
} from './RenderWorkerProtocol';

/**
 * An `error` event as this module needs it: the thrown value when the
 * engine kept it, and the location when it did not.
 */
interface WorkerErrorEvent {
  message?: string;
  error?: unknown;
  filename?: string;
  lineno?: number;
  colno?: number;
}

/** An `unhandledrejection` event, reduced to the value that was rejected. */
interface WorkerRejectionEvent {
  reason?: unknown;
}

/**
 * Minimal view of the worker global, so this module type-checks
 * against the DOM lib without pulling in the WebWorker lib.
 *
 * `addEventListener` is required rather than optional, because a host
 * without it is a host whose uncaught exceptions vanish, and that is
 * the failure this whole file exists to prevent. A test double states
 * how it wants to be told instead of quietly not being told.
 */
interface WorkerGlobal {
  onmessage: ((event: MessageEvent<ShellToRuntimeMessage>) => void) | null;
  postMessage(message: RuntimeToShellMessage, transfer?: Transferable[]): void;
  addEventListener(type: 'error', listener: (event: WorkerErrorEvent) => void): void;
  addEventListener(type: 'unhandledrejection', listener: (event: WorkerRejectionEvent) => void): void;
}

/**
 * Runs a Gesso application inside a render worker.
 *
 * Everything the user sees is built and drawn here: components,
 * the retained graph, layout, input routing, and rasterization to an
 * OffscreenCanvas. The main thread only forwards events and never
 * touches any of it, which is the entire point of the arrangement.
 *
 * Usage, in a module loaded as a worker:
 *
 *   renderRoot(AppRoot).useChannel(Catalog);
 *
 * The message handler is installed synchronously, so chained
 * useChannel() calls always land before the shell's init message is
 * processed.
 */
/** An error the render worker reported, as an application's `onError` hears it. */
export interface RenderWorkerError {
  readonly message: string;
  readonly stack?: string;
  /** Where it came from: a frame, a listener, the renderer, a channel, a message, or nothing that caught it. */
  readonly source: RuntimeErrorSource;
}

export function renderRoot(root: FrameworkChild | ComponentType): RenderWorkerApp {
  return new RenderWorkerApp(root);
}

export class RenderWorkerApp {
  private readonly channelRegistrations: ChannelRegistration[] = [];
  private readonly serviceRegistrations: (new () => object)[] = [];
  private routes: RouterRoutes | undefined;
  private media: MediaOptions | undefined;
  private fonts: readonly FontFamilyDeclaration[] | undefined;
  /** The pictures, to draw here when the page started no picture worker; see `usePictures`. */
  private pictures: (() => Promise<PictureRegistry>) | undefined;
  /** The channel to the picture worker, from `init`. */
  private picturePort: MessagePort | undefined;
  private root: FrameworkChild;
  /** The page's pixels and the application's, at the UI scale (`ShellService.setUiScale`). */
  private readonly uiScale = new UiScaleBoundary();
  /** The worker global, every message to the page put into its pixels on the way (`uiScale`). */
  private readonly host: WorkerGlobal;

  private runtime: GessoRuntime | undefined;
  /** See `renderThemesWith`. */
  private renderThemes: () => DesignThemes = () => ({});
  /** See `renderFramesWith`. */
  private renderFrame:
    | ((
        module: string,
        exportName?: string
      ) => RenderFrameDefault | undefined | Promise<RenderFrameDefault | undefined>)
    | undefined;
  /** See `loadModulesWith`. */
  private loadModule: (path: string) => Promise<Record<string, unknown>> = path => import(/* @vite-ignore */ path);
  /** The application's own agent tools (`useAgentTools`). */
  private readonly agentTools: AgentToolDefinition[] = [];
  /** How the application asks the person itself (`useAgentConfirm`). */
  private agentConfirm: AgentConfirmAsk | undefined;
  /** The questions agents have put to the person that are still open, across every agent port. */
  private readonly agentQuestions = { open: 0 };
  /**
   * The default note: the errors since each session's last call. Made
   * with the first agent port, and one for every port after it, since it
   * remembers what each session has heard.
   */
  private errorsNote: AgentNote | undefined;
  /** Loads what answers an agent; a spec puts a slow or a failing load here. */
  private loadAgentTools: () => Promise<typeof import('./agentTools')> = () => import('./agentTools');
  /** What each answer to an agent ends with (`useAgentNote`): by default, the errors since its last call. */
  private agentNote: AgentNote | undefined;
  /** The errors this worker reported lately, newest last, for `errorNote`. */
  private readonly recentErrors: NotedError[] = [];
  private errorCount = 0;
  /** The `underlayCapture` requests the page has not answered, by id. */
  private readonly underlays = new Map<number, (found: { bitmap: ImageBitmap | null; note?: string }) => void>();
  private underlayId = 0;
  /** The last pointer move's `seq` taken, sent with each surfaces update. */
  private inputSeq: number | undefined = undefined;
  /** What the application asked to hear of the errors this worker reports (`onError`). */
  private readonly errorListeners: ((error: RenderWorkerError) => void)[] = [];
  /** Held so forwarded display refreshes can be handed to it. */
  private clock: UiHostFrameClock | undefined;
  private channels: ChannelRegistryHandle | undefined;
  /** The shell's port to the application-logic worker, if there is one. */
  private appLogicWorker: WorkerHandle | undefined;
  /** Undoes `captureConsole` while a devtools panel has the console forwarded. */
  private restoreConsole: (() => void) | null = null;
  /**
   * What the application's code threw as it loaded, while that is still
   * so: as the tree was built for `init`, or as `reload` took in a
   * change. The screen tools say it to an agent, which otherwise read
   * an application that never started as one that has not started yet.
   */
  private loadProblem: string | undefined;
  /**
   * The `init` whose tree threw, kept so a `reload` with the fixed root
   * starts the application then. The canvas in it is still this
   * worker's: a throw while building leaves it unused, not given back.
   */
  private failedInit: Extract<ShellToRuntimeMessage, { type: 'init' }> | undefined;

  constructor(root: FrameworkChild | ComponentType, host: WorkerGlobal = self as unknown as WorkerGlobal) {
    this.root = typeof root === 'function' ? createComponent(root as ComponentType) : root;
    this.host = scaledHost(host, this.uiScale);
    this.host.onmessage = event => this.receive(event.data);
    // An agent asking, through the page, what this application serves.
    // Wrapped around `receive` rather than in it, because the question
    // arrives as the same port handshake every other worker answers.
    servePorts(
      (key, port) => {
        if (key !== AGENT_PORT) {
          return false;
        }
        this.serveAgent(port);
        return true;
      },
      () => [AGENT_PORT],
      host as unknown as PortHost
    );
    // Everything `receive` cannot see. The usual frame is not in that
    // set: the shell forwards its `requestAnimationFrame` as a `tick`
    // message and the clock delivers it synchronously, so a component
    // that throws while rendering, laying out or painting throws
    // inside `receive`'s own try and is reported as `message`. What
    // lands here is the rest: module scope, a callback no shell
    // message drove, and the frames the clock paces from its own
    // timer, before the first tick arrives or while the shell's thread
    // is blocked. Their only witness is the worker's own console,
    // which a page cannot read and a person only finds by opening the
    // right thread in devtools. These two listeners are what make a
    // render worker's failures reach the shell at all.
    this.host.addEventListener('error', event => {
      // A frame an agent asked for, failing; it tells the agent.
      if (isClaimedError(event.error)) {
        return;
      }
      // The location only when the engine kept no Error: with one, the
      // stack says where it was in more detail and the event's
      // `filename` is whichever bundle chunk the frame landed in,
      // which is not where anybody wrote anything.
      const error = event.error;
      this.reportUncaught(
        error ?? event.message ?? 'Unknown error',
        error === undefined ? locationOf(event) : undefined
      );
    });
    this.host.addEventListener('unhandledrejection', event => {
      if (isClaimedError(event.reason)) {
        return;
      }
      this.reportUncaught(event.reason ?? 'Unhandled rejection');
    });
  }

  /**
   * Reports a value nothing caught.
   *
   * `where` is the fallback location the `error` event carries when
   * the engine did not keep the thrown object — a cross-origin script,
   * or a value thrown that was never an Error. Without it the report
   * would be a bare sentence with nothing to look up.
   */
  private reportUncaught(value: unknown, where?: string): void {
    const error = value instanceof Error ? value : undefined;
    const message = error !== undefined ? error.message : String(value);
    this.reportError(where === undefined ? message : `${message} (${where})`, error?.stack, 'uncaught');
  }

  /**
   * Tells the shell about an error, which shows it (the development
   * overlay), and every listener the application gave `onError`.
   */
  private reportError(message: string, stack: string | undefined, source: RuntimeErrorSource): void {
    this.errorCount += 1;
    this.recentErrors.push({ index: this.errorCount, message, ...(stack === undefined ? {} : { stack }), source });
    if (this.recentErrors.length > 50) this.recentErrors.shift();
    this.host.postMessage({ type: 'error', message, ...(stack === undefined ? {} : { stack }), source });
    for (const listener of this.errorListeners) {
      try {
        listener({ message, ...(stack === undefined ? {} : { stack }), source });
      } catch {
        // A listener that throws is not reported through itself.
      }
    }
  }

  /**
   * Replaces the application's root and rebuilds its tree, for hot
   * module replacement.
   *
   * The framework knows nothing about any bundler. An entry module
   * that wants this asks its own HMR client for the new module and
   * hands the root over:
   *
   *   const app = renderRoot(AppRoot).useService(Counter);
   *   import.meta.hot?.accept('./AppRoot', module => {
   *     app.reload(module.AppRoot, [module.Counter]);
   *   });
   *
   * The services are the ones the replaced module defines. They have
   * to be named because a registry is keyed by the class object and a
   * replaced module produces a new one; the registry adopts them,
   * keeping their instances. Omit a service that lives in a module the
   * replacement did not touch.
   *
   * Everything that is not the tree survives, including the channels:
   * see `GessoRuntime.reload`. Called before the shell's `init`
   * message it simply changes which root will be built.
   */
  reload(root: FrameworkChild | ComponentType, services: readonly (new () => object)[] = []): void {
    this.root = typeof root === 'function' ? createComponent(root as ComponentType) : root;
    for (const ServiceClass of services) {
      // Kept for a later reload too: a second replacement is matched
      // against what the first one left, not against the original.
      const previous = this.serviceRegistrations.findIndex(existing => existing.name === ServiceClass.name);
      if (previous === -1) {
        this.serviceRegistrations.push(ServiceClass);
      } else {
        this.serviceRegistrations[previous] = ServiceClass;
      }
    }
    if (this.runtime === undefined) {
      // An application whose start threw starts now, on the fixed root;
      // one that has not been sent `init` yet simply builds this root then.
      const init = this.failedInit;
      if (init !== undefined) {
        this.failedInit = undefined;
        this.receive(init);
      }
      return;
    }
    try {
      this.runtime.reload(this.root, services);
      this.loadProblem = undefined;
    } catch (error) {
      this.loadProblem = thrownProblem(error);
      throw error;
    }
  }

  /**
   * How `render_frame` loads a module an agent names, given its path from
   * the project root with a leading slash (`/mocks/Settings.tsx`). By
   * default it is imported from where the application is served, which
   * suits an application drawing its own modules. One whose modules are
   * served from somewhere else says where: a design editor serving the
   * project it designs from another folder.
   *
   *   renderRoot(Editor).loadModulesWith(path => import(`/@fs${projectRoot}${path}`))
   */
  loadModulesWith(load: (path: string) => Promise<Record<string, unknown>>): this {
    this.loadModule = load;
    return this;
  }

  /**
   * The themes an application designs in, asked on each call, when they
   * are not the one it is drawn in: a design editor's project's. They
   * are what `render_frame` draws in and `tokens_view` reports unless an
   * agent asks for the application's own; see `designedTheme`.
   */
  /**
   * The frame a module says it is drawn at, asked when `render_frame` is
   * given no width: a design editor's screen that names its own frame
   * (Mockz's `export const frame = 'Laptop'`). Undefined for none.
   */
  renderFramesWith(
    frameOf: (
      module: string,
      exportName?: string
    ) => RenderFrameDefault | undefined | Promise<RenderFrameDefault | undefined>
  ): this {
    this.renderFrame = frameOf;
    return this;
  }

  renderThemesWith(themes: () => DesignThemes): this {
    this.renderThemes = themes;
    return this;
  }

  /**
   * Registers a channel.
   *
   * With `worker`, the channel's data lives there — api, store, domain
   * and view models, all plain code the framework never sees. With
   * `source`, it is fed from this thread; either way the same patches
   * cross the same kind of port, so a channel can be moved into a
   * worker later without a view noticing.
   */
  useChannel<V extends object, C extends object, Q extends object = object>(
    token: ChannelToken<V, C, Q>,
    options: { worker?: WorkerHandle | (() => Worker); source?: ChannelSource<V, C, Q> } = {}
  ): this {
    if (this.runtime !== undefined) {
      throw new Error(`Channel '${token.name}' was registered after the runtime started.`);
    }
    this.channelRegistrations.push({
      token: token as unknown as ChannelToken<never, never>,
      worker: options.worker,
      source: options.source as unknown as ChannelSource<never, never>
    });
    return this;
  }

  /**
   * Registers a runtime service: a plain class this thread constructs
   * once and hands to whoever injects it.
   *
   * For things that belong to the render thread and could not leave it
   * — something holding a `UiNode`, a decoded bitmap, or a generator
   * feeding bound props at frame rate. Application state goes through
   * `useChannel` instead, and the test is the usual one: if it
   * survives a reload or another screen cares about it, it is not a
   * service.
   */
  useService(ServiceClass: new () => object): this {
    this.serviceRegistrations.push(ServiceClass);
    return this;
  }

  /**
   * Offers an agent tools of the application's own, beside its
   * channels' and its screen's: ones that answer with something other
   * than a view, such as a measurement or a composed picture. See
   * `AgentToolDefinition`. Called again, it adds to them.
   *
   *   renderRoot(Editor).useAgentTools(editorTools);
   */
  useAgentTools(tools: readonly AgentToolDefinition[]): this {
    this.agentTools.push(...tools);
    return this;
  }

  /**
   * Sets the line added to the end of every tool's answer to an agent,
   * when there is something to say. By default it is the errors this
   * worker reported since that agent's last call (a frame that threw, an
   * uncaught error), so an agent hears of them whichever tool it called,
   * rather than only from a list it must think to ask for.
   *
   *   renderRoot(Editor).useAgentNote(call => problemsSince(call.context?.session));
   */
  useAgentNote(note: AgentNote): this {
    this.agentNote = note;
    return this;
  }

  /**
   * Asks the person on the application's own screen, in its own theme,
   * before an AI agent's `@confirm` command is sent, rather than with
   * the browser's dialog. `gesso-components`' `agentConfirmDialog()` is
   * one ready to use; see `AgentConfirmAsk` to write another.
   *
   *   renderRoot(App).useAgentConfirm(agentConfirmDialog());
   *
   * A hidden window cannot show it, and the agent is told nobody could
   * be asked; so it is when nobody answers within `AGENT_CONFIRM_MS`.
   */
  useAgentConfirm(ask: AgentConfirmAsk): this {
    this.agentConfirm = ask;
    return this;
  }

  /**
   * Hears every error this worker reports to the shell: a frame that
   * threw, a listener, the renderer, a channel, anything uncaught. For
   * an application that shows errors itself, where they happen: a design
   * editor listing what is wrong with a mock rather than an overlay over
   * the editor, with the plugin's `overlay: false`.
   */
  onError(listener: (error: RenderWorkerError) => void): this {
    this.errorListeners.push(listener);
    return this;
  }

  /**
   * The window as last drawn, as a PNG, what the page draws under the
   * app's canvas (a board's frames) in it: for an application that keeps
   * a picture of itself, such as an editor that shows its last board
   * while the next one loads. Drawn at `scale`, at most the screen's own
   * density, which is the default. Answers why not, as text, before the
   * first frame and where the canvas cannot be read back (WebGPU).
   *
   *   const app = renderRoot(Editor);
   *   const shot = await app.capture();
   */
  async capture(scale = Number.POSITIVE_INFINITY): Promise<{ png: Uint8Array; scale: number; note?: string } | string> {
    const runtime = this.runtime;
    if (runtime === undefined) {
      return 'The application has not started.';
    }
    const shot = await runtime.capture(undefined, scale);
    return typeof shot === 'string'
      ? shot
      : { png: shot.png, scale: shot.scale, ...(shot.note === undefined ? {} : { note: shot.note }) };
  }

  /**
   * Declares the app's routes, which is all it takes to make a
   * `RouterOutlet` in the tree resolve them.
   *
   *   renderRoot(AppRoot).useRoutes({ routes: ROUTES, notFound: NotFound });
   *
   * They are declared here, in the render worker, because a route
   * holds a component class. The shell never sees one; the only thing
   * that crosses is the url.
   */
  useRoutes(routes: RouterRoutes): this {
    if (this.runtime !== undefined) {
      throw new Error('Routes were registered after the runtime started.');
    }
    this.routes = routes;
    return this;
  }

  /**
   * Declares where the app's pictures come from: the image resolver,
   * the icon rasteriser and the video decoder.
   *
   *   renderRoot(AppRoot).useMedia({ resolver: new CachingResolver() });
   *
   * Declared in the worker, like the routes and for a related reason:
   * a resolver is a function, and no function crosses a `postMessage`.
   * The shell could not forward one it was given, so the thread that
   * will do the fetching is where it is built. That is also the right
   * thread for it: this one already has no main thread to block.
   *
   * Declared before `init` rather than set on `MediaService` later,
   * because the tree is built when `init` arrives and an `Image` in it
   * asks for its bitmap at that moment. Whatever is left out, the
   * runtime builds and owns; whatever is passed stays the caller's,
   * and the runtime will not dispose it.
   */
  useMedia(media: MediaOptions): this {
    if (this.runtime !== undefined) {
      throw new Error('A media resolver was registered after the runtime started.');
    }
    this.media = media;
    return this;
  }

  /**
   * Declares the font families the app's text may name, with their
   * faces and fallback stacks.
   *
   *   renderRoot(AppRoot).useFonts([
   *     {
   *       family: 'Inter',
   *       faces: [{ source: new URL('./Inter.woff2', import.meta.url).href, weight: '100 900' }],
   *       fallback: ['system-ui', 'sans-serif']
   *     }
   *   ]);
   *
   * Declared in the worker because that is the thread whose font set
   * the canvas draws from: a font the page loaded is not in it. The
   * faces are fetched here, text draws in the fallback until each
   * arrives, and the tree is laid out again when it does. See
   * `FontService`.
   */
  useFonts(families: readonly FontFamilyDeclaration[]): this {
    if (this.runtime !== undefined) {
      throw new Error('Fonts were declared after the runtime started.');
    }
    this.fonts = families;
    return this;
  }

  /**
   * Gives `hyphens="auto"` a language's hyphenation, by its BCP 47 tag:
   *
   *   renderRoot(AppRoot).useHyphenation({
   *     en: () => import('gesso-core/hyphenation/en-us'),
   *     de: () => import('gesso-core/hyphenation/de')
   *   });
   *
   * Each is loaded the first time a text is hyphenated in it, and the
   * text is laid out again when it arrives. `en` answers for `en-GB`
   * too, and the first one listed for text that names no language.
   */
  useHyphenation(languages: Readonly<Record<string, HyphenationSource>>): this {
    for (const [lang, source] of Object.entries(languages)) {
      registerHyphenation(lang, source);
    }
    return this;
  }

  /**
   * Gives this worker the application's pictures (`definePictures`), to
   * draw them itself when the page started no picture worker:
   *
   *   renderRoot(AppRoot).usePictures(() => import('./pictures').then(module => module.pictures));
   *
   * Loaded the first time a `Picture` is shown with no picture worker,
   * and drawn a picture at a time between this worker's other tasks.
   */
  usePictures(load: () => Promise<PictureRegistry>): this {
    if (this.runtime !== undefined) {
      throw new Error('Pictures were registered after the runtime started.');
    }
    this.pictures = load;
    return this;
  }

  /**
   * Handles one message from the shell.
   *
   * Exceptions are reported to the shell rather than left to vanish:
   * an uncaught throw inside a worker is invisible to the page, which
   * is the worst failure mode this architecture introduces.
   */
  receive(message: ShellToRuntimeMessage): void {
    // One task per message, for the slow-task report: a tick is the frame it draws.
    const watch = slowTaskWatching.watch;
    watch?.beginTask(message.type === 'tick' ? 'frame' : `message ${message.type}`);
    try {
      this.dispatch(message);
    } catch (error) {
      if (message.type === 'init') {
        this.loadProblem = thrownProblem(error);
        this.failedInit = message;
      }
      this.reportError(
        error instanceof Error ? error.message : String(error),
        error instanceof Error ? error.stack : undefined,
        'message'
      );
    } finally {
      watch?.endTask();
    }
  }

  /**
   * Copies this worker's `console.*` to the shell while a devtools
   * panel asks for it. Here rather than in the runtime because the
   * console is the worker global's, and this class is what owns the
   * global.
   */
  /**
   * Answers an agent port with every channel this application can
   * reach: the ones fed from this thread, and whatever each worker
   * behind them serves, asked over a port of its own.
   *
   * Loaded when the first agent connects, so a render worker no agent
   * asks carries only the handshake check. What the agent sends
   * meanwhile waits in the port itself, which delivers nothing until it
   * has a listener and then everything in order. The far end is told of
   * the wait, or it would give a listing up after two seconds
   * (`AgentPortStarting`). A load that fails is reported as any error of
   * this worker is, and every request is answered with it.
   *
   * A worker built as an IIFE cannot be split. Vite 8 then puts the
   * module into it, where `import()` finds it at once; older bundlers
   * refuse such a build, as they already do for the WebGPU renderer.
   */
  /**
   * What the page draws under this worker's canvas in a region, for
   * `ui_screenshot` (`SurfaceHost.capture`): a board's frames are drawn
   * there. Null when the page draws nothing there, or answers in 5 s.
   */
  private underlay(
    box: { x: number; y: number; width: number; height: number },
    scale: number
  ): Promise<{ bitmap: ImageBitmap | null; note?: string }> {
    const id = ++this.underlayId;
    return new Promise(done => {
      const timer = setTimeout(() => {
        if (this.underlays.delete(id)) {
          done({ bitmap: null });
        }
      }, 5000);
      this.underlays.set(id, found => {
        clearTimeout(timer);
        done(found);
      });
      this.host.postMessage({ type: 'underlayCapture', id, ...box, scale });
    });
  }

  private serveAgent(port: MessagePort): void {
    const tell = (starting: boolean) => port.postMessage({ starting } satisfies AgentPortStarting);
    tell(true);
    void this.loadAgentTools().then(
      tools => {
        tell(false);
        tools.serveApplicationAgent(port, this.agentParts(tools));
      },
      (error: unknown) => {
        const message = `The tools for AI agents could not load: ${error instanceof Error ? error.message : String(error)}`;
        this.reportError(message, error instanceof Error ? error.stack : undefined, 'uncaught');
        refuseAgentPort(port, message);
      }
    );
  }

  /** What an agent may reach of this application, each part read when it is asked for. */
  private agentParts({ errorNote, renderModule }: typeof import('./agentTools')): ApplicationAgentParts {
    const errorsNote = (this.errorsNote ??= errorNote(() => this.recentErrors));
    return {
      channels: () =>
        this.channelRegistrations
          .filter(registration => registration.source !== undefined)
          .map(
            registration => ({ token: registration.token, source: registration.source }) as unknown as ServedChannel
          ),
      workers: () => {
        const workers = new Set(this.channels?.workers ?? []);
        if (this.appLogicWorker !== undefined) {
          workers.add(this.appLogicWorker);
        }
        return workers;
      },
      tools: () => this.agentTools,
      confirm: () => this.agentConfirm,
      questions: this.agentQuestions,
      activity: () => this.runtime?.services.get(AgentActivityService),
      problem: () => this.loadProblem,
      note: () => this.agentNote ?? errorsNote,
      ui: () => {
        const runtime = this.runtime;
        if (runtime === undefined) {
          return undefined;
        }
        return {
          semanticsTree: () => runtime.semanticsTree(),
          focusedNodeId: () => runtime.focusedNodeId(),
          applySemanticsAction: action => runtime.applySemanticsAction(action),
          key: (key, modifiers) => {
            runtime.input.keyboard.keyDown(key, modifiers);
            runtime.input.keyboard.keyUp(key, modifiers);
          },
          flush: () => this.clock?.flush(),
          theme: at => runtime.themeAt(at),
          motion: at => runtime.motionAt(at),
          agentConfirmAt: id => runtime.agentConfirmAt(id),
          modalBound: id => runtime.modalBound(id),
          within: (id, ancestor) => runtime.within(id, ancestor),
          capture: (area, scale) => runtime.capture(area, scale),
          agentContext: () => ({
            hidden: !runtime.isVisible(),
            inject: service => runtime.services.get(service),
            environment: runtime.contentNode() ?? null
          }),
          designThemes: () => this.renderThemes(),
          frameOf: (module, exportName) => this.renderFrame?.(module, exportName),
          render: request =>
            renderModule(request, {
              load: this.loadModule,
              themes: this.renderThemes,
              appTheme: () => runtime.themeAt(),
              channels: runtime.channels,
              services: runtime.services
            })
        };
      }
    };
  }

  private setConsoleForwarding(enabled: boolean): void {
    this.restoreConsole?.();
    this.restoreConsole = null;
    if (!enabled) {
      return;
    }
    this.restoreConsole = captureConsole(entry => {
      this.host.postMessage({ type: 'devtools', event: { kind: 'console', entry: { ...entry, thread: 'render' } } });
    });
  }

  /** Whether the shell asked for a `frame` message per frame; see `frameMetrics` on `init`. */
  private postFrames = true;
  /** Sends the frames to the page, which shows them (\`init.present\`); null when the page shows the canvas. */
  private presenter: FramePresenter | null = null;

  private dispatch(received: ShellToRuntimeMessage): void {
    // In the application's pixels from here on (`UiScaleBoundary`).
    const message = received.type === 'init' || received.type === 'resize' ? received : this.uiScale.inbound(received);
    if (message.type === 'init') {
      // The shell's channel to the application-logic worker, when it spawned
      // one. Held before initialize, because the channels registered
      // without a worker of their own are opened over it there.
      this.appLogicWorker = message.appPort === undefined ? undefined : portHandle(message.appPort);
      this.picturePort = message.picturePort;
      this.postFrames = message.frameMetrics !== false;
      const size = this.uiScale.pageResized(message);
      this.initialize(
        message.canvas,
        size.width,
        size.height,
        size.dpr,
        message.renderer,
        message.accessibility !== false,
        message.url,
        message.opaqueCanvas === true,
        message.present === true
      );
      this.loadProblem = undefined;
      this.failedInit = undefined;
      this.runtime!.setTextInputSource(message.textInput ?? 'keys');
      if (message.tabExit === true) {
        this.runtime!.onTabExit(direction => this.host.postMessage({ type: 'tabExit', direction }));
      }
      return;
    }

    if (message.type === 'resize') {
      // Answered ahead of the runtime guard, and answered from a
      // `finally`, because the shell's resize backpressure is held
      // open by this one message: it keeps a single resize in flight
      // and sits on the latest size it has not sent until the worker
      // says the last one has drained. An unacknowledged resize is
      // therefore not a late frame but a canvas that stays the wrong
      // size for good, so every resize is acknowledged — the one that
      // outran `init` and reached no tree, the zero-sized one the
      // runtime ignores by design, and the one whose layout threw,
      // which `receive` reports separately and which is no reason to
      // strand the shell. `RuntimeToShellMessage` says why the
      // dimensions ride along.
      //
      // It promises only that the layout for that size has been done.
      // It is not a paint confirmation: nothing here can vouch for
      // what the compositor has actually shown, and the queue this
      // exists to bound is a queue of layouts.
      try {
        // Laid out at the UI scale; answered in the page's own numbers, which it compares.
        const size = this.uiScale.pageResized(message);
        this.runtime?.resize(size.width, size.height, size.dpr);
      } finally {
        this.host.postMessage({
          type: 'resized',
          width: message.width,
          height: message.height,
          dpr: message.dpr
        });
      }
      return;
    }

    const runtime = this.runtime;
    if (runtime === undefined) {
      // Events can outrun init; dropping them is correct, since there
      // is no tree yet for them to reach.
      return;
    }

    // The wheel's held step goes before any other input (see `GessoRuntime.wheel`).
    if (message.type !== 'wheel' && isInputMessage(message)) {
      runtime.releaseWheel();
    }
    switch (message.type) {
      case 'pointerDown':
        runtime.drawReaderScroll();
        runtime.input.pointer.pointerDown(
          message.x,
          message.y,
          message.buttons,
          message.modifiers,
          message.pointer,
          message.pressure,
          // On this thread's clock, as a wheel's is below.
          message.at === undefined ? undefined : message.at - performance.timeOrigin
        );
        break;
      case 'pointerMove':
        this.inputSeq = message.seq ?? this.inputSeq;
        runtime.input.pointer.pointerMove(
          message.x,
          message.y,
          message.buttons,
          message.modifiers,
          message.pointer,
          message.pressure
        );
        break;
      case 'pointerUp':
        runtime.input.pointer.pointerUp(
          message.x,
          message.y,
          message.buttons,
          message.modifiers,
          message.pointer,
          message.pressure
        );
        break;
      case 'pointerCancel':
        runtime.input.pointer.pointerCancel(message.pointer);
        break;
      case 'wheel':
        runtime.wheel(
          message.x,
          message.y,
          message.deltaX,
          message.deltaY,
          message.modifiers,
          message.deltaMode,
          message.wheelDeltaY,
          // The shell's epoch, as this thread's clock, which frames are on.
          message.at === undefined ? undefined : message.at - performance.timeOrigin
        );
        break;
      case 'keyDown':
        runtime.input.keyboard.keyDown(message.key, message.modifiers, message.textFollows, message.code);
        break;
      case 'keyUp':
        runtime.input.keyboard.keyUp(message.key, message.modifiers, message.code);
        break;
      case 'beforeInput':
        runtime.input.editing.beforeInput(message.inputType, message.data, message.replaces);
        break;
      case 'moveSelection':
        runtime.input.editing.moveSelection(message.start, message.end);
        break;
      case 'compositionStart':
        runtime.input.editing.compositionStart();
        break;
      case 'compositionUpdate':
        runtime.input.editing.compositionUpdate(message.text, message.caret);
        break;
      case 'compositionEnd':
        runtime.input.editing.compositionEnd(message.text);
        break;
      case 'paste':
        runtime.input.editing.paste(message.text, message.html ?? null);
        break;
      case 'blur':
        runtime.input.focus.blur();
        break;
      case 'reducedMotion':
        runtime.setReducedMotion(message.reduced);
        break;
      case 'colorScheme':
        runtime.setColorScheme(message.scheme);
        break;
      case 'pointer':
        runtime.setPointer(message.pointer);
        break;
      case 'contrast':
        runtime.setContrast(message.contrast);
        break;
      case 'textScale':
        runtime.setTextScale(message.scale);
        break;
      case 'windowActive':
        runtime.setWindowActive(message.active);
        break;
      case 'viewportInsets':
        runtime.setViewportInsets(message.insets);
        break;
      case 'url':
        runtime.setUrl(message.url);
        break;
      case 'popupResult':
        runtime.settlePopup(message.id, message.opened);
        break;
      case 'clipboardResult':
        runtime.settleClipboard(message.id, message.copied);
        break;
      case 'clipboardReadResult':
        runtime.settleClipboardRead(message.id, message.text);
        break;
      case 'underlayCaptureResult': {
        const settle = this.underlays.get(message.id);
        this.underlays.delete(message.id);
        if (settle === undefined) {
          message.bitmap?.close();
        } else {
          settle(
            message.note === undefined ? { bitmap: message.bitmap } : { bitmap: message.bitmap, note: message.note }
          );
        }
        break;
      }
      case 'storageResult':
        runtime.settleStorage(message.id, message.result);
        break;
      case 'fileResult':
        runtime.settleFile(message.id, message.result);
        break;
      case 'nativeResult':
        runtime.settleNative(message.id, message.result);
        break;
      case 'nativeEvent':
        runtime.applyNativeEvent(message.event);
        break;
      case 'tick':
        this.clock?.tick(message.time);
        break;
      case 'frameShown':
        this.presenter?.shown();
        break;
      case 'displayInterval':
        this.clock?.displayInterval(message.ms, message.origin);
        break;
      case 'fullscreenChanged':
        runtime.setFullscreen(message.active);
        return;
      case 'visibility':
        this.clock?.setHidden(!message.visible);
        runtime.setVisible(message.visible);
        break;
      case 'inspector':
        runtime.setInspectorEnabled(message.enabled);
        break;
      case 'devtools':
        if (message.request.kind === 'console') {
          this.setConsoleForwarding(message.request.enabled);
        } else {
          runtime.handleDevtools(message.request);
        }
        break;
      case 'audioSample':
        runtime.applyAudioSample(message.sample);
        break;
      case 'audioAction':
        runtime.applyAudioAction(message.action);
        break;
      case 'semanticsAction':
        runtime.applySemanticsAction(message.action);
        break;
      case 'fileDrop':
        runtime.applyFileDrop(message);
        break;
      case 'dragOut':
        runtime.applyDragOut(message);
        break;
      case 'islandEvent':
      case 'islandFocus':
      case 'islandSubmit':
        runtime.applyIslandMessage(message);
        break;
      case 'surfaceCamera':
        // A report from before the worker's last set is where that set put the camera, not a move of the page's.
        if (surfaces.receive(message)) {
          runtime.surfaceMoving(message.id, message.moving, message.leads === true);
        }
        break;
      case 'surfaceReset':
        runtime.surfaceReset();
        break;
      case 'surfacesUnavailable':
        // As with no page: every scroll view and motion is drawn here, on the canvas, from the next frame.
        runtime.onSurfaces(null);
        break;
      case 'dispose':
        this.setConsoleForwarding(false);
        this.presenter?.dispose();
        this.presenter = null;
        runtime.dispose();
        this.channels?.dispose();
        this.channels = undefined;
        this.runtime = undefined;
        break;
    }

    // After routing, not before: whether a frame is now pending is how
    // the runtime tells an input that caused work from one that hit
    // nothing. `dispose` cannot reach here with a live runtime, and no
    // lifecycle message is an input, so the guard is enough.
    if (this.runtime !== undefined && isInputMessage(message)) {
      this.runtime.noteInput(message.at);
      if (isDiscreteInputMessage(message)) {
        this.runtime.answerInput();
      }
    }
  }

  /**
   * Draws the interface at a new UI scale: laid out again at the page's
   * size over it, its surfaces told their cameras in its pixels, and
   * the page's islands scaled with it. The page hears nothing else.
   */
  private applyUiScale(scale: number): void {
    const changed = this.uiScale.setScale(scale);
    const runtime = this.runtime;
    runtime?.services.get(ShellService).applyUiScale(this.uiScale.scale);
    if (!changed) {
      return;
    }
    const size = this.uiScale.layoutSize();
    if (runtime !== undefined && size !== null) {
      runtime.resize(size.width, size.height, size.dpr);
    }
    // Before the cameras are reported: these are where the app has them, not the page.
    runtime?.uiRescaled();
    for (const report of this.uiScale.cameraReports()) {
      surfaces.receive(report);
    }
    this.host.postMessage({ type: 'islands', update: {} });
  }

  /**
   * Swaps the `APPLICATION_WORKER` placeholder for the shell's port.
   *
   * Registrations run before `init`, so a registration naming the
   * application worker can only name a stand-in; this is where it
   * becomes real. Anything else is left exactly as registered.
   */
  private resolveWorker<T extends { worker?: WorkerHandle | (() => Worker) }>(registration: T): T {
    if (registration.worker !== APPLICATION_WORKER) {
      return registration;
    }
    return { ...registration, worker: this.appLogicWorker };
  }

  private initialize(
    canvas: OffscreenCanvas,
    width: number,
    height: number,
    dpr: number,
    renderer: RendererChoice | undefined,
    accessibility: boolean,
    url: string | undefined,
    opaqueCanvas = false,
    present = false
  ): void {
    this.runtime?.dispose();
    this.presenter?.dispose();
    const onCpu = present && (renderer === undefined || renderer === 'canvas2d') && drawsOnCpu();
    this.presenter = present
      ? new FramePresenter(
          canvas,
          (message, transfer) => this.host.postMessage(message, transfer),
          (width, height) => new OffscreenCanvas(width, height) as unknown as FrameCopy,
          opaqueCanvas,
          onCpu
        )
      : null;
    // Cleared before the tree is built: a root that throws leaves no runtime, not a disposed one.
    this.runtime = undefined;
    this.channels?.dispose();
    this.channels = createChannelRegistry(
      // A channel registered with neither a worker nor a source is
      // served by whatever the shell spawned. Naming no worker is the
      // common case: an application has one application-logic worker, and
      // repeating that at every registration says nothing.
      this.channelRegistrations.map(registration =>
        registration.worker === undefined && registration.source === undefined
          ? { ...registration, worker: this.appLogicWorker }
          : this.resolveWorker(registration)
      ),
      (channelName, message, stack) => {
        this.reportError(`channel ${channelName}: ${message}`, stack, 'channel');
      }
    );
    const services = new ServiceRegistry();
    for (const ServiceClass of this.serviceRegistrations) {
      services.register(ServiceClass);
    }
    this.runtime = new GessoRuntime({
      root: this.root,
      services,
      routes: this.routes,
      url,
      media: this.media,
      fonts: this.fonts,
      pictures: { port: this.picturePort, load: this.pictures },
      canvas,
      renderer,
      opaqueCanvas,
      drawOnCpu: onCpu,
      channels: this.channels.registry,
      // A worker has no requestAnimationFrame tied to the compositor,
      // so the shell forwards the display's own refresh and this clock
      // just delivers it. See FRAMEWORK_DESIGN section 13.
      clock: callback => {
        const clock = new UiHostFrameClock(callback, running => {
          this.host.postMessage({ type: 'frameLoop', running });
        });
        this.clock = clock;
        return clock;
      },
      width,
      height,
      dpr
    });
    // A board's frames are drawn by the page, under this worker's canvas: every picture of the window reads them too.
    this.runtime.setUnderlayCapture((box, drawn) => this.underlay(box, drawn));

    this.runtime.services.get(FrameService).setFlush(() => this.clock?.flush());
    this.runtime.deferPatchesFrom(this.channels.registry.all());
    this.runtime.onInspect(report => {
      this.host.postMessage({ type: 'inspect', report });
    });
    this.runtime.onDevtools(event => {
      this.host.postMessage({ type: 'devtools', event });
    });
    this.runtime.onCursor(cursor => {
      this.host.postMessage({ type: 'cursor', cursor });
    });
    this.runtime.onDragOut(message => this.host.postMessage(message));
    this.runtime.onScrollability((scrollability, scrollsAnything) => {
      this.host.postMessage({ type: 'scrollability', scrollability, scrollsAnything });
    });
    this.runtime.onClaimedKeys(keys => {
      this.host.postMessage({ type: 'claimedKeys', keys });
    });
    this.runtime.onEditingState(state => {
      this.host.postMessage({ type: 'editing', state });
    });
    this.runtime.onSelectionText(text => {
      this.host.postMessage({ type: 'selectionText', text });
    });
    if (accessibility) {
      // Subscribing is what turns the geometry sweep on in the
      // runtime, so a shell without a mirror pays nothing for one.
      this.runtime.onSemantics(update => {
        this.host.postMessage({ type: 'semantics', update });
      });
    }
    this.runtime.onIslands(update => {
      this.host.postMessage({ type: 'islands', update });
    });
    const presenter = this.presenter;
    if (presenter === null) {
      this.runtime.onSurfaces(({ transfer, ...update }) => {
        this.host.postMessage({ type: 'surfaces', update: { ...update, inputSeq: this.inputSeq } }, transfer);
      });
    } else {
      // The page shows each frame with its change to the surfaces, on the same refresh.
      this.runtime.onSurfaces(({ transfer, ...update }) => {
        presenter.between({ update: { ...update, inputSeq: this.inputSeq }, transfer });
      });
      this.runtime.onPresent((drawn, canvasDrawn) => {
        if (drawn === null) {
          presenter.frame(null, canvasDrawn);
          return;
        }
        const { transfer, ...update } = drawn;
        presenter.frame({ update: { ...update, inputSeq: this.inputSeq }, transfer }, canvasDrawn);
      });
    }
    surfaces.attach(command => this.host.postMessage({ type: 'surfaceCommand', command }));
    this.runtime.onAudioRequest(request => {
      this.host.postMessage({ type: 'audio', request });
    });
    this.runtime.onShellRequest(request => {
      if (request.type === 'clipboard') {
        this.host.postMessage(
          request.image === undefined
            ? { type: 'clipboard', id: request.id, text: request.text }
            : { type: 'clipboard', id: request.id, text: request.text, image: request.image }
        );
      } else if (request.type === 'clipboardRead') {
        this.host.postMessage({ type: 'clipboardRead', id: request.id });
      } else if (request.type === 'openUrl') {
        this.host.postMessage({ type: 'openUrl', url: request.url });
      } else if (request.type === 'openRoute') {
        this.host.postMessage({ type: 'openRoute', url: request.url });
      } else if (request.type === 'redirect') {
        this.host.postMessage({ type: 'redirect', url: request.url });
      } else if (request.type === 'fullscreen') {
        this.host.postMessage({ type: 'fullscreen', enter: request.enter });
      } else if (request.type === 'leaveWarning') {
        this.host.postMessage({ type: 'leaveWarning', on: request.on });
      } else if (request.type === 'title') {
        this.host.postMessage({ type: 'title', title: request.title });
      } else if (request.type === 'findShortcut') {
        this.host.postMessage({ type: 'findShortcut', on: request.on });
      } else if (request.type === 'colorScheme') {
        this.host.postMessage({ type: 'preferColorScheme', preference: request.preference });
      } else if (request.type === 'popup') {
        this.host.postMessage({
          type: 'popup',
          id: request.id,
          url: request.url,
          name: request.name,
          width: request.width,
          height: request.height
        });
      } else if (request.type === 'file') {
        this.host.postMessage({ type: 'file', id: request.id, request: request.request });
      } else if (request.type === 'native') {
        this.host.postMessage({ type: 'native', id: request.id, request: request.request });
      } else if (request.type === 'uiScale') {
        this.applyUiScale(request.scale);
      } else if (request.type === 'storage') {
        this.host.postMessage({
          type: 'storage',
          id: request.id,
          op: request.op,
          key: request.key,
          ...(request.value === undefined ? {} : { value: request.value })
        });
      } else {
        this.host.postMessage({ type: 'history', action: request.action, url: request.url });
      }
    });
    this.runtime.onRendererError(message => {
      this.reportError(message, undefined, 'renderer');
    });
    this.runtime.onListenerError((message, stack) => {
      this.reportError(message, stack, 'listener');
    });
    this.runtime.onBuildError((message, stack) => {
      this.reportError(message, stack, 'build');
    });
    /**
     * A frame that threw, which the shell has to hear about.
     *
     * It used to arrive as `message`: the throw escaped the frame,
     * unwound into `receive`, and was caught there. That reported it
     * and killed the application, because nothing re-armed the clock
     * afterwards. Now the scheduler keeps drawing and the failure
     * comes back under its own name, which is also the more honest
     * one — the frame broke, not the message that happened to be
     * forwarding the tick.
     */
    this.runtime.onFrameError((message, stack) => {
      this.reportError(message, stack, 'frame');
    });
    this.runtime.onFrame(metrics => {
      if (!this.postFrames) {
        return;
      }
      this.host.postMessage({
        type: 'frame',
        frame: metrics.frame,
        durationMs: metrics.durationMs,
        nodes: metrics.nodes,
        measured: metrics.measured,
        relayoutRoots: metrics.relayoutRoots,
        layoutPasses: metrics.layoutPasses,
        at: metrics.at,
        inputLatencyMs: metrics.inputLatencyMs,
        time: metrics.time,
        wheelScroll: metrics.wheelScroll,
        phases: metrics.phases,
        renderer: metrics.renderer,
        gpu: metrics.gpu
      });
    });
    this.runtime.start();
    this.host.postMessage({ type: 'ready' });
  }
}

/**
 * The worker global with each message to the page put into the page's
 * pixels first: one place, so no message that carries a box can be
 * sent past the UI scale.
 */
function scaledHost(host: WorkerGlobal, boundary: UiScaleBoundary): WorkerGlobal {
  return {
    get onmessage() {
      return host.onmessage;
    },
    set onmessage(listener) {
      host.onmessage = listener;
    },
    postMessage: (message, transfer) =>
      transfer === undefined
        ? host.postMessage(boundary.outbound(message))
        : host.postMessage(boundary.outbound(message), transfer),
    addEventListener: ((type: 'error' | 'unhandledrejection', listener: (event: never) => void) =>
      host.addEventListener(
        type as 'error',
        listener as (event: WorkerErrorEvent) => void
      )) as WorkerGlobal['addEventListener']
  };
}

/** `file:line:column` from an error event that carried no Error. */
function locationOf(event: WorkerErrorEvent): string | undefined {
  if (event.filename === undefined || event.filename === '') {
    return undefined;
  }
  const line = event.lineno ?? 0;
  const column = event.colno ?? 0;
  return `${event.filename}:${line}:${column}`;
}

/**
 * A thrown value as an agent reads it: what it was, and the first places
 * in the stack, without the dev server's address or Vite's cache query
 * (`at App (src/App.tsx:88:12)`).
 */
function thrownProblem(error: unknown): string {
  if (!(error instanceof Error)) {
    return String(error);
  }
  const at = (error.stack ?? '')
    .split('\n')
    .map(line => line.trim())
    .filter(line => line.startsWith('at '))
    .slice(0, 3)
    .map(line => line.replace(/https?:\/\/[^/\s)]+\//g, '').replace(/\?[^:\s)]*(?=:\d)/g, ''));
  return `${error.name}: ${error.message}${at.length === 0 ? '' : `\n${at.join('\n')}`}`;
}

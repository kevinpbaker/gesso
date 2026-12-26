import { registerHyphenation, type HyphenationSource } from 'gesso-core';
import { createComponent } from '../createComponent';
import { AgentActivityService } from './AgentActivityService';
import type { FrameworkChild } from '../ComponentElement';
import type { ComponentType } from '../FunctionComponent';
import type { WorkerHandle } from '../worker/WorkerPorts';
import { ServiceRegistry } from '../service/ServiceRegistry';
import {
  createChannelRegistry,
  type ChannelRegistration,
  type ChannelRegistryHandle
} from '../channel/createChannelRegistry';
import type { ServedChannel } from '../channel/serveChannels';
import { AGENT_PORT } from '../agent/remote';
import type { AgentConfirmation } from '../agent/AgentSurface';
import type { AgentToolDefinition } from '../agent/tools';
import type { AgentConfirmAsk } from '../agent/app';

/** What `useWebMcp` takes besides a boolean: the app's own way to ask the person. */
export interface WebMcpChoice {
  confirm?: (request: AgentConfirmation) => boolean | Promise<boolean>;
}
import type { ChannelSource } from '../channel/provide';
import type { ChannelToken } from '../channel/ChannelToken';
import type { ColorSchemePreference } from './colorScheme';
import { GessoApp, type SyncErrorListener } from './GessoApp';
import type { RouterRoutes } from '../router/RouterService';
import type { ShellHistory, ShellHistoryOptions } from './shellHistory';
import type { FrameMetrics, RendererChoice } from './GessoRuntime';
import type { MediaOptions } from './MediaService';
import type { FontFamilyDeclaration } from './FontService';
import type { UiNodeReport } from './NodeReport';
import type { DevtoolsEvent, DevtoolsRequest } from './DevtoolsProtocol';

/**
 * Fluent builder for the single-thread configuration.
 */
export class GessoAppBuilder {
  private readonly channelRegistrations: ChannelRegistration[] = [];
  private readonly serviceRegistrations: (new () => object)[] = [];
  /** The application's own agent tools (`useAgentTools`). */
  private readonly agentTools: AgentToolDefinition[] = [];
  /** How the application asks the person itself (`useAgentConfirm`). */
  private agentConfirm: AgentConfirmAsk | undefined;
  /** The questions agents have put to the person that are still open, across every agent port. */
  private readonly agentQuestions = { open: 0 };
  private frameListener: ((metrics: FrameMetrics) => void) | undefined;
  private inspectListener: ((report: UiNodeReport | null) => void) | undefined;
  private devtoolsListener: ((event: DevtoolsEvent) => void) | null = null;
  private errorListener: SyncErrorListener | undefined;
  private rendererChoice: RendererChoice | undefined;
  private opaque = false;
  private routes: RouterRoutes | undefined;
  private historyOptions: ShellHistoryOptions | ShellHistory | undefined;
  private mediaOptions: MediaOptions | undefined;
  private fontDeclarations: readonly FontFamilyDeclaration[] | undefined;
  private app: GessoApp | undefined;
  private host: HTMLElement | undefined;
  /** The mounted app's channel registry, for the workers an agent port asks. */
  private channelHandle: ChannelRegistryHandle | undefined;
  private webmcpChoice: boolean | WebMcpChoice = false;
  private disconnectWebMcp: (() => void) | null = null;
  private colorSchemePreference: ColorSchemePreference = 'auto';
  private textSizeMode: 'browser' | 'fixed' = 'browser';

  constructor(private root: FrameworkChild | ComponentType) {}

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
    options: { worker?: WorkerHandle | (() => Worker); source?: ChannelSource<V, C, Q> }
  ): this {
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

  /** Offers an agent tools of the application's own; see `renderRoot(...).useAgentTools`. */
  useAgentTools(tools: readonly AgentToolDefinition[]): this {
    this.agentTools.push(...tools);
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
   * Declares the app's routes, which is all it takes to make a
   * `RouterOutlet` in the tree resolve them. Mirrors
   * `renderRoot().useRoutes`.
   */
  useRoutes(routes: RouterRoutes): this {
    this.routes = routes;
    return this;
  }

  /**
   * Declares where the app's pictures come from: the image resolver,
   * the icon rasteriser and the video decoder. Mirrors
   * `renderRoot().useMedia`.
   *
   *   createSyncApp(AppRoot).useMedia({ resolver: new CachingResolver() });
   *
   * Declared here rather than set on `MediaService` afterwards because
   * the tree is built inside the runtime's constructor and an `Image`
   * in it asks for its bitmap at that moment. Whatever is left out,
   * the runtime builds and owns; whatever is passed stays the
   * caller's, and the runtime will not dispose it.
   */
  useMedia(media: MediaOptions): this {
    this.mediaOptions = media;
    return this;
  }

  /**
   * Declares the font families the app's text may name; the
   * single-thread twin of `renderRoot().useFonts`, loading into
   * `document.fonts` instead of a worker's set.
   */
  useFonts(families: readonly FontFamilyDeclaration[]): this {
    this.fontDeclarations = families;
    return this;
  }

  /**
   * Gives `hyphens="auto"` a language's hyphenation, by its BCP 47 tag:
   *
   *   createSyncApp(AppRoot).useHyphenation({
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
   * How the app's url is kept: `path` (pushState, the default in a
   * browser), `hash`, or `memory`. See `shellHistory`.
   *
   * Or a `ShellHistory` made elsewhere, for an app embedded in a page
   * whose address belongs to its host; see `GessoAppOptions.history`.
   */
  useHistory(history: ShellHistoryOptions | ShellHistory): this {
    this.historyOptions = history;
    return this;
  }

  /**
   * Pins the rendering backend. Without this the app is on `auto`:
   * WebGPU where the browser has it, Canvas2D elsewhere.
   */
  renderer(choice: RendererChoice): this {
    this.rendererChoice = choice;
    return this;
  }

  /**
   * An opaque canvas, so the browser may draw text with subpixel (LCD)
   * antialiasing; the same as `createApp`'s `opaqueCanvas`, whose note
   * says what it costs. The root should paint a background.
   */
  opaqueCanvas(on = true): this {
    this.opaque = on;
    return this;
  }

  /**
   * Receives per-frame timings, mirroring the worker configuration's
   * onFrame option.
   */
  onFrame(listener: (metrics: FrameMetrics) => void): this {
    this.frameListener = listener;
    return this;
  }

  /**
   * Receives the hovered node's layout explanation while the inspector
   * is on, mirroring WorkerAppOptions.onInspect.
   */
  onInspect(listener: (report: UiNodeReport | null) => void): this {
    this.inspectListener = listener;
    return this;
  }

  /**
   * Receives errors the runtime would otherwise only log, mirroring
   * WorkerAppOptions.onError. See `GessoApp.onError`.
   */
  onError(listener: SyncErrorListener): this {
    this.errorListener = listener;
    return this;
  }

  /** The element the app is mounted in, mirroring `WorkerApp.element`. */
  get element(): HTMLElement | undefined {
    return this.host;
  }

  /**
   * Turns the layout inspector on or off on the mounted app, mirroring
   * WorkerApp.setInspector. A no-op before mountSync.
   */
  setInspector(enabled: boolean): void {
    this.app?.setInspector(enabled);
  }

  /**
   * Receives a devtools panel's answers and updates, mirroring
   * `WorkerApp.onDevtools`. Remembered before `mountSync`, so a panel
   * connected to the builder hears the app once there is one.
   */
  onDevtools(listener: ((event: DevtoolsEvent) => void) | null): void {
    this.devtoolsListener = listener;
    this.app?.onDevtools(listener);
  }

  /** Answers a devtools panel, mirroring `WorkerApp.devtools`. A no-op before mountSync. */
  devtools(request: DevtoolsRequest): void {
    this.app?.devtools(request);
  }

  /**
   * Replaces the root and rebuilds the tree, for hot module
   * replacement, mirroring `RenderWorkerApp.reload`.
   *
   * Before `mountSync` it changes which root will be built, so an
   * entry that accepts a replacement during startup is not a race.
   */
  reload(root: FrameworkChild | ComponentType, services: readonly (new () => object)[] = []): this {
    this.root = root;
    this.app?.reload(typeof root === 'function' ? createComponent(root as ComponentType) : root, services);
    return this;
  }

  /**
   * Chooses what the application is told about the appearance,
   * mirroring `WorkerApp.setColorScheme`.
   *
   * Unlike `setInspector`, this is remembered when it is called before
   * `mountSync`: the appearance decides what the first frame looks
   * like, so a host that already knows the reader's choice must be
   * able to say so before there is an app to tell.
   */
  setColorScheme(preference: ColorSchemePreference): this {
    this.colorSchemePreference = preference;
    this.app?.setColorScheme(preference);
    return this;
  }

  /**
   * Whether the text follows the browser's text-size setting, as
   * `createApp`'s `textSize` does: `'browser'` (the default) or
   * `'fixed'`. Read when `mountSync` runs.
   */
  textSize(mode: 'browser' | 'fixed'): this {
    this.textSizeMode = mode;
    return this;
  }

  /**
   * Mounts the app on the calling thread.
   *
   * Named for what it costs: everything — components, layout and
   * rendering — runs here, so main-thread work delays frames. Use the
   * worker configuration for interactive apps.
   *
   * Returns a dispose function that tears the app down.
   */
  mountSync(host: HTMLElement | string): () => void {
    const element = typeof host === 'string' ? requireElement(host) : host;
    const rootElement = typeof this.root === 'function' ? createComponent(this.root as ComponentType) : this.root;
    const channels = createChannelRegistry(this.channelRegistrations);
    const services = new ServiceRegistry();
    for (const ServiceClass of this.serviceRegistrations) {
      services.register(ServiceClass);
    }
    const app = new GessoApp({
      host: element,
      root: rootElement,
      channels: channels.registry,
      services,
      routes: this.routes,
      media: this.mediaOptions,
      fonts: this.fontDeclarations,
      history: this.historyOptions,
      renderer: this.rendererChoice,
      opaqueCanvas: this.opaque,
      colorScheme: this.colorSchemePreference,
      textSize: this.textSizeMode
    });
    app.deferPatchesFrom(channels.registry.all());
    if (this.frameListener !== undefined) {
      app.onFrame(this.frameListener);
    }
    if (this.inspectListener !== undefined) {
      app.onInspect(this.inspectListener);
    }
    if (this.errorListener !== undefined) {
      app.onError(this.errorListener);
    }
    if (this.devtoolsListener !== null) {
      app.onDevtools(this.devtoolsListener);
    }
    this.app = app;
    this.host = element;
    this.channelHandle = channels;
    app.mount();
    this.connectWebMcp(app);
    return () => {
      this.disconnectWebMcp?.();
      this.disconnectWebMcp = null;
      this.app = undefined;
      this.host = undefined;
      this.channelHandle = undefined;
      app.dispose();
      channels.dispose();
    };
  }

  /**
   * Offer the app's channels and screen to an AI agent in the browser,
   * through WebMCP (default false). The single-thread form of
   * `createApp({ webmcp })`: registered once `mountSync` has run,
   * removed when the app is unmounted. Call before `mountSync`.
   */
  useWebMcp(choice: boolean | WebMcpChoice = true): this {
    this.webmcpChoice = choice;
    return this;
  }

  /**
   * Opens a port to what this app serves under `key`, or returns
   * undefined before `mountSync`.
   *
   * The same question `WorkerApp.openRenderPort` answers, asked of the
   * page instead of a render worker, because in this configuration the
   * page is the thread that draws. It serves one thing, `gesso:agent`:
   * the channels fed here, the workers behind them, and the screen.
   * The agent code is loaded the first time one is opened.
   */
  openRenderPort(key: string): MessagePort | undefined {
    const app = this.app;
    if (app === undefined || key !== AGENT_PORT) {
      return undefined;
    }
    const pair = new MessageChannel();
    const registrations = this.channelRegistrations;
    void import('../agent/app').then(agent =>
      agent.serveApplicationAgent(pair.port2, {
        channels: () =>
          registrations
            .filter(registration => registration.source !== undefined)
            .map(
              registration => ({ token: registration.token, source: registration.source }) as unknown as ServedChannel
            ),
        workers: () => this.channelHandle?.workers ?? [],
        ui: () => (this.app === app ? app.uiHost() : undefined),
        tools: () => this.agentTools,
        confirm: () => this.agentConfirm,
        questions: this.agentQuestions,
        activity: () => (this.app === app ? app.services.get(AgentActivityService) : undefined)
      })
    );
    return pair.port1;
  }

  private connectWebMcp(app: GessoApp): void {
    const choice = this.webmcpChoice;
    if (choice === false) {
      return;
    }
    void import('../agent/webmcp')
      .then(agent => agent.connectWebMcp(this, choice === true ? {} : choice))
      .then(
        disconnect => {
          if (this.app === app) {
            this.disconnectWebMcp = disconnect;
          } else {
            disconnect();
          }
        },
        (error: unknown) => console.warn('[gesso] WebMCP could not register the channels:', error)
      );
  }
}

function requireElement(selector: string): HTMLElement {
  const element = document.querySelector<HTMLElement>(selector);
  if (element === null) {
    throw new Error(`Mount host '${selector}' was not found.`);
  }
  return element;
}

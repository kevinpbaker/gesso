import type { FrameworkChild } from '../ComponentElement';
import { attachNativeHost, nativeUnsupported, type NativeHost } from './native';
import { browserNativeHost } from './nativeBrowser';
import {
  observeViewportInsets,
  type UiNode,
  type CanvasHost,
  type UiFrameClock,
  type UiFrameClockFactory
} from 'gesso-core';
import {
  CanvasPlatformSurface,
  prepareInputSurface,
  UiPlatformAdapter,
  UiAnimationFrameClock
} from 'gesso-core/internal';
import { FrameService } from './FrameService';
import { GessoRuntime, type FrameMetrics, type PatchSource, type RendererChoice } from './GessoRuntime';
import type { UiNodeReport } from './NodeReport';
import type { DevtoolsEvent, DevtoolsRequest } from './DevtoolsProtocol';
import { shellFilesUnsupported, type ShellRequest } from './ShellService';
import type { AudioSink } from './AudioSink';
import type { DragOutShell } from './dragOut';
import { attachFileDrop } from './fileDrop';
import type { ShellFiles } from './shellFiles';
import { openPicker, type ShellPickers, windowPickers } from './shellPicker';
import { setLeaveWarning } from './shellLeaveWarning';
import { redirectWith } from './shellRedirect';
import { EditingProxy, readClipboard, writeClipboard, writeClipboardImage } from './EditingProxy';
import { SemanticsMirror } from './SemanticsMirror';
import { performShellStorage, shellStorageDenied } from './shellStorage';
import { observeColorScheme, type ColorScheme, type ColorSchemePreference } from './colorScheme';
import { observeReducedMotion } from './reducedMotion';
import { observeContrast } from './contrast';
import { observeTextScale } from './textSize';
import { observeWindowActive } from './windowActive';
import { afterLayout, isDocumentFullscreen, observeFullscreen, setElementFullscreen, surfaceBox } from './fullscreen';
import {
  openRouteWith,
  releaseShellHistory,
  resolveShellHistory,
  type ShellHistory,
  type ShellHistoryOptions
} from './shellHistory';
import { measure } from './worker/WorkerApp';
import type { ChannelRegistry } from '../channel/ChannelRegistry';
import type { ServiceRegistry } from '../service/ServiceRegistry';
import { RouterService, type RouterRoutes } from '../router/RouterService';
import type { MediaOptions } from './MediaService';
import type { FontFamilyDeclaration } from './FontService';
import { renderModule } from '../agent/render';
import type { UiHost } from '../agent/ui';
import { watchPixelRatio } from './pixelRatio';
import { fitToDevicePixels, observeDevicePixels, type DevicePixelSize } from './devicePixels';

/** What `GessoApp.onError` hears: `RuntimeErrorSource`, less what cannot arise on one thread. */
export type SyncErrorListener = (
  message: string,
  stack: string | undefined,
  source: 'renderer' | 'listener' | 'build' | 'frame'
) => void;

export interface GessoAppOptions {
  host: HTMLElement;
  root: FrameworkChild;
  /** A registry built elsewhere, when some stores live in data workers. */
  services?: ServiceRegistry;
  channels?: ChannelRegistry;
  /** The routes a `RouterOutlet` in the tree resolves against. */
  routes?: RouterRoutes;
  /**
   * How the app's url is kept: `path` (pushState, the default in a
   * browser), `hash`, or `memory`. See `shellHistory`.
   *
   * Or a `ShellHistory` made elsewhere, for a page whose address the
   * app does not own: an iframe inside another product, where the
   * host's own history object is the only way to its address bar. It
   * is used as it is, and left undisposed when the app is disposed,
   * because it belongs to whoever passed it.
   */
  history?: ShellHistoryOptions | ShellHistory;
  /**
   * Opens the app at one of its own urls somewhere new
   * (`ShellService.openRoute`), in place of a new browser tab. The
   * same option, and the same fallbacks, as `WorkerAppOptions.onOpenRoute`.
   */
  onOpenRoute?: (url: string) => void;
  /**
   * Answers `NativeService`. The same option, and the same default
   * (the browser's own), as `WorkerAppOptions.native`.
   */
  native?: NativeHost;
  canvas?: CanvasHost;
  /** The rendering backend; see RendererChoice. Defaults to `auto`. */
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
  clock?: UiFrameClockFactory;
  /**
   * Set false to build the tree without attaching DOM input.
   * Handlers declared with `on*` props are still registered, so they
   * can be driven directly through `app.input`.
   */
  input?: boolean;
  /**
   * Set false to drop the off-screen DOM an assistive technology reads
   * (`SemanticsMirror`).
   *
   * On by default, because an application that is accessible only when
   * its author remembered a flag is an application that is not
   * accessible. The opt-out is for a host that mirrors the tree itself,
   * and for measuring what the mirror costs.
   */
  accessibility?: boolean;
  /**
   * Whether the application's text follows the browser's text-size
   * setting: `'browser'` (the default) or `'fixed'`. See the same option
   * on `createApp`.
   */
  textSize?: 'browser' | 'fixed';
  /**
   * The appearance the application is told about: `auto` (the default)
   * follows `prefers-color-scheme`, `light` and `dark` override it.
   * See `WorkerApp` for why this is an option and not only a setter.
   */
  colorScheme?: ColorSchemePreference;
  /**
   * Where the app's pictures come from: the image resolver, the icon
   * rasteriser and the video decoder.
   *
   * An option rather than a call on `MediaService` because the tree is
   * built inside the runtime's constructor and an `Image` in it asks
   * for its bitmap at that moment, so a resolver installed once there
   * is an app to install it on has already missed the first screen.
   */
  media?: MediaOptions;
  /** The font families the app's text may name; see `FontService`. */
  fonts?: readonly FontFamilyDeclaration[];
}

/**
 * Single-thread Gesso application.
 *
 * A thin DOM shell over GessoRuntime: it creates and sizes a canvas,
 * observes the host element, and forwards browser events into the
 * runtime's input controllers. All UI work — components, graph,
 * layout, rendering — belongs to the runtime and never touches the
 * DOM, which is what lets the same runtime host a render worker.
 *
 * This is the single-thread configuration. It is supported for tests,
 * headless rendering, and environments without OffscreenCanvas, but it
 * puts UI work on the main thread and so is not the default for an
 * interactive app.
 */
export class GessoApp {
  private readonly runtime: GessoRuntime;
  /**
   * The clock the runtime was given, its callback, and whether a frame
   * is waiting on it: what `uiHost().flush` needs to run that frame now,
   * since a background tab gets no animation frames to run it.
   */
  private clock: UiFrameClock | undefined;
  private frameCallback: ((time: number) => void) | undefined;
  private framePending = false;
  private readonly canvas: CanvasHost;
  private readonly host: HTMLElement;
  private readonly inputEnabled: boolean;
  private readonly accessibilityEnabled: boolean;
  private readonly adapter: UiPlatformAdapter;
  private readonly onOpenRoute: ((url: string) => void) | undefined;
  private readonly nativeOption: NativeHost | undefined;
  private nativeHost: NativeHost | null = null;
  private stopNativeEvents: (() => void) | null = null;

  private running = false;
  private resizeObserver: ResizeObserver | null = null;
  /** The host's last size, for a pixel ratio that changes on its own; see `watchPixelRatio`. */
  private hostSize: { width: number; height: number } | null = null;
  private stopPixelRatio: (() => void) | null = null;
  /** The canvas's device-pixel content box, when the browser reports one; see `devicePixels.ts`. */
  private devicePixels: DevicePixelSize | null = null;
  private stopDevicePixels: (() => void) | null = null;
  private proxy: EditingProxy | null = null;
  /** The one audio element, behind `AudioService`; see `AudioSink`. */
  private audio: AudioSink | null = null;
  private mirror: SemanticsMirror | null = null;
  private history: ShellHistory | null = null;
  /** True only when the history was made here from options; see `resolveShellHistory`. */
  private ownsHistory = false;
  private detachVisibility: (() => void) | null = null;
  private detachFileDrop: (() => void) | null = null;
  /** Starts drags out of the application, once something can be dragged out; see `attachDragOut`. */
  private dragOut: Promise<DragOutShell> | null = null;
  /** Pickers and remembered handles, made on the first file request. */
  private files: ShellFiles | null = null;
  /** The window's pickers, opened as a request arrives; see `shellPicker.ts`. */
  private pickers: ShellPickers | null = null;
  /**
   * The modules behind files and sound, loaded after mount rather than
   * with the app, as `WorkerApp` loads them. Here the engine is in the
   * same bundle, so the saving is small; the point is that a page using
   * this and `createApp` both, as a playground or a docs site does, had
   * a static path to them from here, and that kept them in the first
   * chunk for the worker configuration too. A file request opens its
   * picker before waiting on anything, so a slow load never costs the
   * click that asked.
   */
  private filesModule: Promise<typeof import('./shellFiles')> | null = null;
  private audioModule: Promise<typeof import('./AudioSink')> | null = null;
  private disposed = false;
  private loadFiles(): Promise<typeof import('./shellFiles')> {
    return (this.filesModule ??= import('./shellFiles'));
  }
  private loadAudio(): Promise<typeof import('./AudioSink')> {
    return (this.audioModule ??= import('./AudioSink'));
  }
  private detachFullscreen: (() => void) | null = null;
  private fullscreen = false;
  private detachReducedMotion: (() => void) | null = null;
  private detachContrast: (() => void) | null = null;
  private detachTextScale: (() => void) | null = null;
  /** Whether the text follows the browser's text-size setting; see `GessoAppOptions.textSize`. */
  private readonly textSize: 'browser' | 'fixed';
  private detachWindowActive: (() => void) | null = null;
  /** Stops watching `prefers-color-scheme`; null while overridden. */
  private detachColorScheme: (() => void) | null = null;
  /** Stops watching `visualViewport` for the safe area and the keyboard. */
  private detachViewportInsets: (() => void) | null = null;
  /** The appearance this shell reports; watched or overridden. */
  private colorSchemePreference: ColorSchemePreference = 'auto';
  /** What `auto` follows in place of `prefers-color-scheme`, once a host has said. */
  private platformColorScheme: ColorScheme | undefined;

  constructor(options: GessoAppOptions) {
    this.host = options.host;
    this.canvas = options.canvas ?? createCanvasElement();
    this.inputEnabled = options.input ?? true;
    this.accessibilityEnabled = options.accessibility ?? true;
    this.textSize = options.textSize ?? 'browser';
    this.onOpenRoute = options.onOpenRoute;
    this.nativeOption = options.native;
    this.colorSchemePreference = options.colorScheme ?? 'auto';
    // Here rather than at `mount`, because the runtime below builds its
    // tree at once and has to know the address to build the right one;
    // see `GessoRuntimeOptions.url`. Released in `dispose`, mounted or not.
    const { history, owned } = resolveShellHistory(options.history);
    this.history = history;
    this.ownsHistory = owned;

    this.runtime = new GessoRuntime({
      root: options.root,
      canvas: this.canvas,
      renderer: options.renderer,
      opaqueCanvas: options.opaqueCanvas === true,
      services: options.services,
      channels: options.channels,
      routes: options.routes,
      url: history.url,
      media: options.media,
      fonts: options.fonts,
      clock: callback => {
        const factory = options.clock ?? (onFrame => new UiAnimationFrameClock(onFrame));
        const clock = factory(time => {
          this.framePending = false;
          callback(time);
        });
        this.clock = clock;
        this.frameCallback = callback;
        return {
          requestFrame: () => {
            this.framePending = true;
            clock.requestFrame();
          },
          cancelFrame: () => {
            this.framePending = false;
            clock.cancelFrame();
          }
        };
      },
      dpr: devicePixelRatio()
    });

    this.runtime.services.get(FrameService).setFlush(() => this.flushFrame());

    const input = this.runtime.input;
    this.adapter = new UiPlatformAdapter({
      pointerController: input.pointer,
      wheelController: input.wheel,
      keyboardController: input.keyboard
    });
  }

  /** Runs a pending frame now: see `FrameService.flush`. */
  private flushFrame(): void {
    if (this.framePending && this.clock !== undefined && this.frameCallback !== undefined) {
      this.framePending = false;
      this.clock.cancelFrame();
      this.frameCallback(performance.now());
    }
  }

  /**
   * The running app, as the agent's screen tools need it: its semantics
   * tree and focus, the mirror's actions, keys, and a way to run a
   * pending frame now. See `uiSurface` in `gesso-framework/agent`.
   */
  uiHost(): UiHost {
    const runtime = this.runtime;
    return {
      semanticsTree: () => runtime.semanticsTree(),
      focusedNodeId: () => runtime.focusedNodeId(),
      applySemanticsAction: action => runtime.applySemanticsAction(action),
      key: (key, modifiers) => {
        runtime.input.keyboard.keyDown(key, modifiers);
        runtime.input.keyboard.keyUp(key, modifiers);
      },
      flush: () => this.flushFrame(),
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
      render: request =>
        renderModule(request, {
          load: path => import(/* @vite-ignore */ path),
          appTheme: () => runtime.themeAt(),
          channels: runtime.channels,
          services: runtime.services
        })
    };
  }

  /** The runtime services a component in this app can inject. */
  get services(): ServiceRegistry {
    return this.runtime.services;
  }

  /**
   * The platform adapter, for tests and for callers driving input from
   * a non-DOM source.
   */
  get input(): UiPlatformAdapter {
    return this.adapter;
  }

  /**
   * Starts the app: appends the canvas to the host, sizes it,
   * attaches input, and arms the frame scheduler.
   */
  mount(): void {
    if (this.running) {
      return;
    }
    this.running = true;

    if (isCanvasElement(this.canvas) && this.canvas.parentElement !== this.host) {
      this.host.appendChild(this.canvas);
      this.canvas.style.display = 'block';
      this.canvas.style.width = '100%';
      this.canvas.style.height = '100%';
    }

    this.observeResize();
    // The canvas's box rather than the host's: clientWidth/clientHeight
    // include the host's padding, and starting the runtime a padding
    // wider than the surface it draws on leaves the first frame scaled
    // and every pointer coordinate off by the same ratio. See
    // `measure` in worker/WorkerApp for the same reasoning on the
    // worker path.
    const box = isCanvasElement(this.canvas) ? measure(this.canvas, this.host) : undefined;
    this.resize(box?.width ?? this.canvas.width ?? 600, box?.height ?? this.canvas.height ?? 600);
    this.attachInput();
    this.attachHistory();
    this.attachViewportInsets();
    this.runtime.onCursor(cursor => {
      if (isCanvasElement(this.canvas)) {
        this.canvas.style.cursor = cursor ?? '';
      }
    });
    this.runtime.start();
  }

  /** Aligns patch delivery from worker-owned stores to the frame. */
  deferPatchesFrom(sources: readonly PatchSource[]): void {
    this.runtime.deferPatchesFrom(sources);
  }

  /**
   * Receives per-frame timings, mirroring WorkerAppOptions.onFrame so
   * the two configurations can be compared on equal terms.
   */
  onFrame(listener: ((metrics: FrameMetrics) => void) | null): void {
    this.runtime.onFrame(listener);
  }

  /** Resolves with the backend that ended up drawing. */
  get rendererReady(): Promise<'canvas2d' | 'webgpu'> {
    return this.runtime.rendererReady;
  }

  /** Resizes the drawing surface and schedules a repaint. */
  resize(width: number, height: number): void {
    const dpr = devicePixelRatio();
    const fitted = fitToDevicePixels({ width, height }, dpr, this.devicePixels);
    this.runtime.resize(fitted.width, fitted.height, dpr);
  }

  /** Turns the layout inspector on or off; see GessoRuntime.setInspectorEnabled. */
  /**
   * Replaces the root and rebuilds the tree, for hot module
   * replacement. See `GessoRuntime.reload` for what survives.
   */
  reload(root: FrameworkChild, services: readonly (new () => object)[] = []): void {
    this.runtime.reload(root, services);
  }

  setInspector(enabled: boolean): void {
    this.runtime.setInspectorEnabled(enabled);
  }

  /**
   * Chooses what the application is told about the appearance: `auto`
   * follows the platform (`prefers-color-scheme`, or
   * `setPlatformColorScheme`), `light` and `dark` override it.
   *
   * The same method `WorkerApp` has, doing the same thing without the
   * protocol in the middle — which is the point of the two shells
   * having one surface.
   */
  setColorScheme(preference: ColorSchemePreference): void {
    this.colorSchemePreference = preference;
    this.reportColorScheme();
  }

  /**
   * Tells the shell which appearance the platform is in, for a host
   * that knows better than `prefers-color-scheme`. `auto` follows it
   * from then on; a `light` or `dark` preference is kept. See
   * `WorkerApp.setPlatformColorScheme`.
   */
  setPlatformColorScheme(scheme: ColorScheme): void {
    this.platformColorScheme = scheme;
    if (this.colorSchemePreference === 'auto') {
      this.reportColorScheme();
    }
  }

  private reportColorScheme(): void {
    this.detachColorScheme?.();
    this.detachColorScheme = null;
    const preference = this.colorSchemePreference;
    if (preference !== 'auto') {
      this.runtime.setColorScheme(preference);
    } else if (this.platformColorScheme !== undefined) {
      this.runtime.setColorScheme(this.platformColorScheme);
    } else {
      this.detachColorScheme = observeColorScheme(scheme => this.runtime.setColorScheme(scheme));
    }
  }

  /** Receives a report on the hovered node while the inspector is on. */
  onInspect(listener: ((report: UiNodeReport | null) => void) | null): void {
    this.runtime.onInspect(listener);
  }

  /** Receives a devtools panel's answers and updates; see `WorkerApp.onDevtools`. */
  onDevtools(listener: ((event: DevtoolsEvent) => void) | null): void {
    this.runtime.onDevtools(listener);
  }

  /**
   * Answers a devtools panel, with the runtime in this thread. A
   * `console` request does nothing here: the page's console is already
   * the one the developer is reading.
   */
  devtools(request: DevtoolsRequest): void {
    this.runtime.handleDevtools(request);
  }

  /**
   * Receives the errors this configuration would otherwise only log:
   * a renderer that could not draw, an application listener that threw
   * and was caught so the dispatch could continue, a part of the tree
   * that failed to build, and a frame that threw.
   *
   * Mirrors `WorkerAppOptions.onError`, minus the sources that cannot
   * arise here: nothing crosses a message boundary, and an exception
   * nothing catches is an ordinary main-thread error that reaches
   * `window` on its own.
   */
  onError(listener: SyncErrorListener | null): void {
    this.runtime.onBuildError(listener === null ? null : (message, stack) => listener(message, stack, 'build'));
    this.runtime.onFrameError(listener === null ? null : (message, stack) => listener(message, stack, 'frame'));
    this.runtime.onRendererError(listener === null ? null : message => listener(message, undefined, 'renderer'));
    this.runtime.onListenerError(listener === null ? null : (message, stack) => listener(message, stack, 'listener'));
  }

  debugRoot(): UiNode {
    return this.runtime.debugRoot();
  }

  /**
   * Stops the scheduler, detaches input, and removes the canvas.
   */
  dispose(): void {
    this.running = false;
    this.disposed = true;
    this.stopNativeEvents?.();
    this.stopNativeEvents = null;
    // An app that is gone has no work to lose.
    if (isCanvasElement(this.canvas)) {
      setLeaveWarning(this.canvas.ownerDocument.defaultView, false);
    }
    this.audio?.dispose();
    this.audio = null;
    this.runtime.onAudioRequest(null);
    this.proxy?.dispose();
    this.proxy = null;
    this.mirror?.dispose();
    this.mirror = null;
    this.detachVisibility?.();
    this.detachVisibility = null;
    this.detachFileDrop?.();
    this.detachFileDrop = null;
    this.runtime.onDragOut(null);
    void this.dragOut?.then(shell => shell.dispose());
    this.dragOut = null;
    this.detachFullscreen?.();
    this.detachFullscreen = null;
    this.detachReducedMotion?.();
    this.detachReducedMotion = null;
    this.detachContrast?.();
    this.detachContrast = null;
    this.detachTextScale?.();
    this.detachTextScale = null;
    this.detachWindowActive?.();
    this.detachWindowActive = null;
    this.detachColorScheme?.();
    this.detachColorScheme = null;
    this.detachViewportInsets?.();
    this.detachViewportInsets = null;
    if (this.history !== null) {
      releaseShellHistory(this.history, this.ownsHistory);
    }
    this.history = null;
    this.ownsHistory = false;
    this.adapter.detach();
    this.resizeObserver?.disconnect();
    this.resizeObserver = null;
    this.stopPixelRatio?.();
    this.stopPixelRatio = null;
    this.stopDevicePixels?.();
    this.stopDevicePixels = null;
    this.devicePixels = null;
    if (isCanvasElement(this.canvas) && this.canvas.parentElement === this.host) {
      this.host.removeChild(this.canvas);
    }
    this.runtime.dispose();
  }

  private attachInput(): void {
    if (!this.inputEnabled || !isCanvasElement(this.canvas)) {
      // A headless or offscreen canvas has no DOM events to forward.
      return;
    }
    this.canvas.tabIndex = 0;
    prepareInputSurface(this.canvas);
    this.adapter.attach(new CanvasPlatformSurface(this.canvas));

    // Text editing goes through a hidden textarea, exactly as in the
    // worker configuration, so the IME works the same on both. Keys are
    // not forwarded from it: the surface above listens on `window` and
    // already sees them.
    const editing = this.runtime.input.editing;
    const canvas = this.canvas;
    this.proxy = new EditingProxy(canvas, {
      beforeInput: (inputType, data, replaces) => editing.beforeInput(inputType, data, replaces),
      select: (start, end) => editing.moveSelection(start, end),
      compositionStart: () => editing.compositionStart(),
      compositionUpdate: (text, caret) => editing.compositionUpdate(text, caret),
      compositionEnd: text => editing.compositionEnd(text),
      paste: (text, html) => editing.paste(text, html),
      blur: () => this.runtime.input.focus.blur()
    });
    this.runtime.setTextInputSource('proxy');
    this.runtime.onEditingState(state => this.proxy?.update(state));
    this.runtime.onSelectionText(text => this.proxy?.setSelectedText(text));
    // Sound, driven directly instead of over the protocol: the same
    // sink the worker configuration uses, which is the point of it not
    // knowing where its requests come from.
    // Made on the first request, in the order requests came: each waits
    // on the same load, and its callbacks run in the order they were added.
    this.runtime.onAudioRequest(request => {
      void this.loadAudio().then(({ AudioSink }) => {
        if (this.disposed) {
          return;
        }
        this.audio ??= new AudioSink({
          sample: sample => this.runtime.applyAudioSample(sample),
          action: action => this.runtime.applyAudioAction(action)
        });
        this.audio.handle(request);
      });
    });
    const prefetch = (): void => {
      void this.loadFiles();
      void this.loadAudio();
    };
    if (typeof requestIdleCallback === 'function') {
      requestIdleCallback(prefetch, { timeout: 2000 });
    } else {
      setTimeout(prefetch, 0);
    }
    this.attachSemanticsMirror(canvas);
    // Files dragged in from the desktop, handed straight to the
    // runtime: there is no thread to cross, so nothing to transfer.
    this.detachFileDrop = attachFileDrop(
      canvas,
      (clientX, clientY) => {
        const box = canvas.getBoundingClientRect();
        return { x: clientX - box.left, y: clientY - box.top };
      },
      message => this.runtime.applyFileDrop(message)
    );
    this.runtime.onDragOut(message => {
      this.dragOut ??= import('./dragOut').then(({ attachDragOut }) =>
        attachDragOut(
          canvas,
          sent => this.runtime.applyDragOut(sent),
          () => Promise.resolve(this.native()!)
        )
      );
      void this.dragOut.then(shell => shell.hear(message));
    });
    if (typeof document !== 'undefined') {
      const onVisibility = (): void => this.runtime.setVisible(document.visibilityState !== 'hidden');
      document.addEventListener('visibilitychange', onVisibility);
      this.detachVisibility = () => document.removeEventListener('visibilitychange', onVisibility);
      this.detachFullscreen = observeFullscreen(canvas, active => {
        // The host's `ResizeObserver` does not see this; see
        // `surfaceBox` for why, and for why the size comes from the
        // canvas going in and from the host coming out.
        this.fullscreen = active;
        this.runtime.setFullscreen(active);
        afterLayout(() => {
          const box = surfaceBox(canvas, this.host, active);
          if (box !== null) {
            this.resize(box.width, box.height);
          }
        });
      });
      // Once at startup as well as on change: a canvas mounted into a
      // document that is already fullscreen never fires the event.
      this.runtime.setFullscreen(isDocumentFullscreen(canvas));
    }
    this.detachReducedMotion = observeReducedMotion(reduced => this.runtime.setReducedMotion(reduced));
    this.detachContrast = observeContrast(contrast => this.runtime.setContrast(contrast));
    if (this.textSize !== 'fixed') {
      this.detachTextScale = observeTextScale(scale => this.runtime.setTextScale(scale));
    }
    this.detachWindowActive = observeWindowActive(active => this.runtime.setWindowActive(active));
    this.setColorScheme(this.colorSchemePreference);
  }

  /**
   * Mounts the off-screen DOM an assistive technology reads.
   *
   * The same class the worker configuration uses, driven directly
   * instead of over the protocol — which is the point of it being a
   * DOM class that knows nothing about where its updates come from.
   * Keys are not forwarded from it: `CanvasPlatformSurface` listens on
   * `window` and already sees them, exactly as for the editing proxy.
   */
  private attachSemanticsMirror(canvas: HTMLCanvasElement): void {
    if (!this.accessibilityEnabled) {
      return;
    }
    const mirror = new SemanticsMirror(
      canvas,
      {
        action: action => this.runtime.applySemanticsAction(action),
        // A paste onto something that is not a text field lands here,
        // because the element holding focus while the app has it is
        // one of the mirror's and not the canvas.
        paste: (text, html) => this.runtime.input.editing.paste(text, html),
        selectedText: () => this.proxy?.selection ?? ''
      },
      this.proxy
    );
    this.mirror = mirror;
    this.runtime.onSemantics(update => mirror.apply(update));
  }

  /**
   * Connects the router to the window's address bar.
   *
   * Outside `attachInput` deliberately: an app mounted with
   * `input: false` — a test, a headless render — still routes, and a
   * router that silently stopped syncing in that configuration would
   * be a difference between the two hosts that nothing declared.
   */
  private attachHistory(): void {
    const history = this.history;
    if (history === null) {
      return;
    }
    this.runtime.onShellRequest(request => this.handleShellRequest(request, history));
    const native = this.native();
    this.stopNativeEvents ??=
      native === null ? null : attachNativeHost(native, event => this.runtime.applyNativeEvent(event));
    history.onChange(url => this.runtime.setUrl(url));
    // The runtime started at this address. Reported again only if it
    // moved between construction and mount, so a mount does not
    // republish a match nothing changed.
    if (history.url !== this.runtime.services.get(RouterService).url.value) {
      this.runtime.setUrl(history.url);
    }
  }

  /**
   * Reports the platform's safe area and soft keyboard to the runtime.
   *
   * Outside `attachInput` for the reason `attachHistory` is: the insets
   * are a layout fact, and an app mounted with `input: false` still
   * lays out. Nothing is decided here. `observeViewportInsets` reads
   * `visualViewport` and hands over four numbers, and the runtime
   * publishes them into the application's inset registry, which is the
   * same route `WorkerApp` takes with a message in the middle.
   */
  private attachViewportInsets(): void {
    this.detachViewportInsets = observeViewportInsets(insets => this.runtime.setViewportInsets(insets));
  }

  private handleShellRequest(request: ShellRequest, history: ShellHistory): void {
    if (request.type === 'history') {
      if (request.action === 'push') {
        history.push(request.url);
      } else if (request.action === 'replace') {
        history.replace(request.url);
      } else if (request.action === 'back') {
        history.back();
      } else {
        history.forward();
      }
      return;
    }
    if (request.type === 'uiScale') {
      // A worker's alone (`renderRoot`): on this thread the interface stays as written, and `uiScale` at 1.
      return;
    }
    if (request.type === 'native') {
      // Before the canvas check: a host given as an option needs no document.
      const host = this.native();
      if (host === null) {
        this.runtime.settleNative(request.id, nativeUnsupported('There is no window to reach the platform through.'));
      } else {
        void host.perform(request.request).then(result => this.runtime.settleNative(request.id, result));
      }
      return;
    }
    if (request.type === 'colorScheme') {
      // Before the canvas check too: the preference is the host's
      // switch, and an app with no window still reports what it was told.
      this.setColorScheme(request.preference);
      return;
    }
    if (request.type === 'openRoute') {
      // Before the canvas check: a host's handler needs no document,
      // and an app with no window to open a tab from still follows the
      // link in place rather than dropping it.
      const view = isCanvasElement(this.canvas) ? this.canvas.ownerDocument.defaultView : null;
      openRouteWith(
        this.onOpenRoute,
        request.url,
        view === null ? null : history,
        address => view?.open(address, '_blank', 'noopener'),
        url => {
          history.push(url);
          this.runtime.setUrl(url);
        }
      );
      return;
    }
    if (!isCanvasElement(this.canvas)) {
      // No document to write a clipboard through or open a window from.
      // A popup still has to be answered, because a promise nobody
      // settles is worse than a popup nobody opened, and a storage
      // request is answered for the same reason.
      if (request.type === 'popup') {
        this.runtime.settlePopup(request.id, false);
      } else if (request.type === 'storage') {
        this.runtime.settleStorage(request.id, shellStorageDenied());
      } else if (request.type === 'file') {
        this.runtime.settleFile(request.id, shellFilesUnsupported('There is no document to reach files through.'));
      } else if (request.type === 'clipboard') {
        this.runtime.settleClipboard(request.id, false);
      } else if (request.type === 'clipboardRead') {
        this.runtime.settleClipboardRead(request.id, null);
      }
      return;
    }
    if (request.type === 'clipboardRead') {
      void readClipboard().then(text => this.runtime.settleClipboardRead(request.id, text));
      return;
    }
    if (request.type === 'clipboard') {
      const written =
        request.image === undefined
          ? writeClipboard(request.text, this.canvas.ownerDocument)
          : writeClipboardImage(request.image, request.text);
      void written.then(copied => this.runtime.settleClipboard(request.id, copied));
      return;
    }
    if (request.type === 'findShortcut') {
      // Nothing to do on one thread: the platform adapter cancels the
      // browser's default for any key the find controller claimed.
      return;
    }
    if (request.type === 'title') {
      this.canvas.ownerDocument.title = request.title;
      return;
    }
    if (request.type === 'fullscreen') {
      // The canvas rather than the document body: what the application
      // draws on is what should fill the screen, and a host page with
      // chrome of its own around the canvas does not want that chrome
      // blown up with it.
      setElementFullscreen(this.canvas, request.enter);
      return;
    }
    const view = this.canvas.ownerDocument.defaultView;
    if (request.type === 'file') {
      if (view === null) {
        this.runtime.settleFile(request.id, shellFilesUnsupported('There is no window to reach files through.'));
        return;
      }
      // The same shell half the worker configuration runs, with no
      // thread to cross: the answer settles the promise directly. The
      // picker first, while the click that asked is fresh.
      const window = view as Window & typeof globalThis;
      const opened = openPicker((this.pickers ??= windowPickers(window)), request.request);
      void this.loadFiles().then(({ ShellFiles, browserFilesHost }) => {
        this.files ??= new ShellFiles(browserFilesHost(window));
        return this.files.perform(request.request, opened).then(result => this.runtime.settleFile(request.id, result));
      });
      return;
    }
    if (request.type === 'storage') {
      // Performed here rather than posted, because in this
      // configuration the shell and the render side are the same
      // thread; the answer is the same either way.
      this.runtime.settleStorage(
        request.id,
        performShellStorage(request, () => view?.localStorage)
      );
      return;
    }
    if (request.type === 'popup') {
      // Same shape as `WorkerApp.openPopup`, and `noopener` is absent
      // for the same reason: it would make the answer always `null`.
      let opened = false;
      try {
        const features = `popup,width=${request.width},height=${request.height}`;
        opened = (view?.open(request.url, request.name, features) ?? null) !== null;
      } catch {
        opened = false;
      }
      this.runtime.settlePopup(request.id, opened);
      return;
    }
    if (request.type === 'leaveWarning') {
      setLeaveWarning(view, request.on);
      return;
    }
    if (request.type === 'redirect') {
      // The same rule the worker configuration's shell applies, and
      // through the same function: the scheme is checked before the
      // page is replaced.
      if (view !== null) {
        redirectWith(undefined, request.url, view.location);
      }
      return;
    }
    view?.open(request.url, '_blank', 'noopener,noreferrer');
  }

  /** The host `NativeService` is answered by: the option, or the browser's own where there is a window. */
  private native(): NativeHost | null {
    if (this.nativeHost === null) {
      const view = isCanvasElement(this.canvas) ? this.canvas.ownerDocument.defaultView : null;
      this.nativeHost =
        this.nativeOption ?? (view === null ? null : browserNativeHost(view as Window & typeof globalThis));
    }
    return this.nativeHost;
  }

  private observeResize(): void {
    if (typeof ResizeObserver === 'undefined') {
      return;
    }
    this.resizeObserver = new ResizeObserver(entries => {
      const entry = entries[0];
      if (entry === undefined) {
        return;
      }
      // contentRect is the logical CSS size. The surface owns the
      // backing store, so the canvas attributes are never written here:
      // round-tripping the size through them once meant the second
      // resize read device pixels back as logical pixels.
      if (this.fullscreen) {
        // The canvas is filling the screen and is no longer in the
        // host's flow; see the fullscreen listener above.
        return;
      }
      this.hostSize = { width: entry.contentRect.width, height: entry.contentRect.height };
      this.resize(entry.contentRect.width, entry.contentRect.height);
    });
    this.resizeObserver.observe(this.host);
    // Moved to a display of another density: the same size, in more or fewer device pixels.
    this.stopPixelRatio = watchPixelRatio(() => {
      if (this.hostSize !== null && !this.fullscreen) {
        this.resize(this.hostSize.width, this.hostSize.height);
      }
    });
    // The canvas's own box in device pixels; see `devicePixels.ts`.
    if (isCanvasElement(this.canvas)) {
      this.stopDevicePixels = observeDevicePixels(this.canvas, pixels => {
        this.devicePixels = pixels;
        if (this.hostSize !== null && !this.fullscreen) {
          this.resize(this.hostSize.width, this.hostSize.height);
        }
      });
    }
  }
}

function createCanvasElement(): HTMLCanvasElement {
  return document.createElement('canvas');
}

function isCanvasElement(canvas: CanvasHost): canvas is HTMLCanvasElement {
  return typeof HTMLCanvasElement !== 'undefined' && canvas instanceof HTMLCanvasElement;
}

function devicePixelRatio(): number {
  return typeof window !== 'undefined' ? window.devicePixelRatio || 1 : 1;
}

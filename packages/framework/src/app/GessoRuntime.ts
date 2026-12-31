import type { FrameworkChild } from '../ComponentElement';
import { ComponentHostResolver } from '../ComponentHostResolver';
import { getComponentMetadata } from '../metadata';
import {
  describeStream,
  formatNodePath,
  printPropValue,
  type UiEnvironmentReport,
  type UiInteractionReport,
  type UiNodeReport,
  type UiBeneathReport,
  type UiOwnerInput,
  type UiOwnerReport,
  type UiPropReport,
  type UiSemanticsReport
} from './NodeReport';
import { motionReports, withPresenceExit, type UiMotionReport } from './MotionReport';
import { AnimatedList } from '../AnimatedList';
import { Presence } from '../Presence';
import type { ComponentHost } from '../ComponentHost';
import {
  treeText,
  type DevtoolsEvent,
  type DevtoolsRequest,
  type UiTreeNode,
  type UiTreeSnapshot
} from './DevtoolsProtocol';
import {
  provided,
  formatExplanation,
  isUiElement,
  type InteractiveOptions,
  type UiEnvironment,
  type UiElement,
  Stack,
  resolveString,
  UiVirtualWindow,
  type UiVirtualSheet,
  type VirtualItemMeasure,
  DirtyFlags,
  type SlowTask,
  type UiNode,
  type UiHoldState,
  type UiHoldUnseen,
  type UiPictureState,
  UiNodeType,
  UiPointerEvent,
  UiKeyboardEvent,
  UiEventType,
  type UiScrollability,
  UiEnvironmentKeys,
  UiContainerSizeSource,
  UiInsetRegistry,
  noInsets,
  type UiInsets,
  type EditingLook,
  type EditingLookFace,
  type EditingState,
  UiSharedElements,
  type UiSemanticsAction,
  type UiSourceLocation,
  type UiUnknownProp,
  type UiTheme,
  type UiMotion,
  type UiDragOutMessage,
  type UiFileDropMessage,
  dragSessionFor,
  type UiSemanticsBox,
  type UiSemanticsMap,
  type UiSemanticsPatch,
  type UiSemanticsRecord,
  type UiSemanticsScroll,
  type UiSemanticsUpdate,
  type LayoutBox,
  type LayoutExplanation,
  Constraints,
  type TextMeasurer,
  type CanvasHost,
  type RendererBackend,
  type UiFrameClockFactory,
  type UiContrast,
  type UiPointer,
  isImplicitNode,
  shownChildren
} from 'gesso-core';
import {
  UiGraph,
  UiGraphBuilder,
  describeOverrides,
  isComponentLikeElement,
  linkOf,
  textRunOfRecordId,
  isObservable,
  scrollbarThumb,
  scrollBounds,
  scrollRange,
  scrollsFromRight,
  type LayoutRecord,
  VIRTUAL_INDEX_PROP,
  VIRTUAL_LEAD_PROP,
  VIRTUAL_SHEET_PROP,
  VIRTUAL_WINDOW_PROP,
  propertyEffects,
  setPerformanceMarks,
  slowTaskWatching,
  resolveCursor,
  UiInputDispatcher,
  UiGestureRecognizer,
  UiHitTester,
  UiPointerController,
  UiTouchScroller,
  UiWheelController,
  type ScrollContainerState,
  type ScrollSink,
  UiFocusManager,
  FocusNotifier,
  EnvironmentNotifier,
  insetsEqual,
  UiKeyboardController,
  UiEditingController,
  UiSelectionController,
  UiFindController,
  AnimationDriver,
  buildSemanticsTree,
  rewalkSemantics,
  rewalkSemanticsRoot,
  semanticsOwnerOf,
  semanticsInertAbove,
  semanticsMemory,
  recordsEqual,
  TEXT_RUN_ID_SEPARATOR,
  childrenOutOfPlace,
  diffSemantics,
  dropIndexShifts,
  LayoutNotifier,
  type SemanticsRewalk,
  LayoutEngine,
  type LayoutMoves,
  type ScreenWays,
  Canvas2DRenderer,
  CanvasTextMeasurer,
  createCanvasSurface,
  isWebGPUAvailable,
  LayoutInspector,
  type WebGPURenderer,
  type CanvasSurface,
  type RenderChanges,
  type UiRenderer,
  type WebGPUCanvasHost,
  UiScheduler,
  UiKeyboardScroller,
  keysClaimedOnPath,
  SCROLLING_KEYS,
  UiSelectionAutoScroller,
  UiTimerFrameClock,
  UiFrame,
  type DirtyNodeSet,
  type ScrollAnchor,
  writeOverrideProperty,
  clearOverrideProperty,
  mediaLoadingNodes,
  nodeMoving,
  layoutTextLines,
  paintStateOf,
  type UiBuildFailure,
  onHyphenation
} from 'gesso-core/internal';
import type { SurfaceRuntimeUpdate } from '../surfaces/SurfaceProtocol';
import { ScrollSurfaces } from '../surfaces/ScrollSurfaces';
import { surfaces } from '../surfaces/SurfaceRegistry';
import { createComponent } from '../createComponent';
import { OverlayLayer } from '../overlay/OverlayLayer';
import { OverlayService } from '../overlay/OverlayService';
import { AgentActivityService } from './AgentActivityService';
import type { ColorScheme } from './colorScheme';
import { NativeService } from './NativeService';
import type { NativeEvent, NativeResult } from './native';
import { ShellService, type ShellFileResult, type ShellRequest, type ShellStorageResult } from './ShellService';
import { AudioService, type AudioAction, type AudioRequest, type AudioSample } from './AudioService';
import { RouterService, type RouterRoutes } from '../router/RouterService';
import { FindService } from './FindService';
import { EditingService } from './EditingService';
import { ScrollService, type HeldInPlace } from './ScrollService';
import { FocusService, isFocusBound } from './FocusService';
import { MediaService, type MediaOptions } from './MediaService';
import { FontService, type FontFamilyDeclaration } from './FontService';
import { PictureChannel } from '../pictures/PictureChannel';
import type { PictureRegistry } from '../pictures/definePictures';
import { TextService } from './TextService';
import { AnimationService } from './AnimationService';
import type { DragOutRuntimeMessage } from './dragOut';
import { FrameService } from './FrameService';
import { MotionLifts } from '../surfaces/MotionLifts';
import { intersect } from '../islands/islandGeometry';
import { IslandService } from '../islands/IslandService';
import type { IslandShellMessage, IslandUpdate } from '../islands/IslandProtocol';
import { InspectionService } from './InspectionService';
import { InputLatencyTracker } from './InputLatency';
import {
  BackgroundPriority,
  BackgroundWork,
  BackgroundWorkService,
  threadBackgroundHost,
  type BackgroundJob,
  type BackgroundWorkHost
} from './BackgroundWork';
import { ScrollSnapper } from './ScrollSnapper';
import { SemanticsPlaces } from './SemanticsPlaces';
import { SmoothScroller } from './SmoothScroller';
import { ChannelRegistry } from '../channel/ChannelRegistry';
import { ServiceRegistry } from '../service/ServiceRegistry';

/**
 * The ordered work of one frame.
 *
 * Only five of the seven stages the design document imagined are real
 * phases. Component reconciliation and input dispatch are driven by
 * events, not by the clock: an observable emission reconciles its
 * subtree immediately and a pointer event routes immediately, each
 * marking nodes dirty so the *effects* land in the next frame. Giving
 * them frame slots would add latency and describe the system falsely.
 *
 * `ticks`, `patches` and `environment` run before the dirty set is
 * snapshotted, because all three produce dirt that this frame must
 * see. `layout` and `render` run against the snapshot.
 *
 * `ticks` is first because an animation's writes are inputs to
 * everything after them: a tick that changed a width has to be the
 * width this frame's virtualization measures against and this frame's
 * layout places from, and a tick that ran after `patches` would draw
 * one frame late for the whole life of the animation.
 */
export const UI_FRAME_PHASES = [
  'ticks',
  'patches',
  'environment',
  'virtualize',
  'layout',
  'semantics',
  'render'
] as const;

export type UiFramePhase = (typeof UI_FRAME_PHASES)[number];

export type FramePhaseTimings = Record<UiFramePhase, number>;

/**
 * Guard against a root component that only ever renders another
 * component, which would otherwise recurse until the stack gives out.
 */
const MAX_ROOT_COMPONENT_DEPTH = 32;

/**
 * Input controllers over the built tree.
 *
 * Exposed because input arrives differently per thread: from DOM
 * events through a UiPlatformAdapter on the main thread, and from
 * forwarded messages in a render worker. Both end up calling these.
 */
export interface RuntimeInput {
  readonly dispatcher: UiInputDispatcher;
  readonly pointer: UiPointerController;
  readonly wheel: UiWheelController;
  readonly keyboard: UiKeyboardController;
  readonly focus: UiFocusManager;
  /** Text editing: the shell's beforeinput, composition and paste land here. */
  readonly editing: UiEditingController;
  /** Selecting and copying text nobody types into. */
  readonly selection: UiSelectionController;
  /** Finding text in the app's own content; the find bar's engine. */
  readonly find: UiFindController;
  /** Dragging a scroll container's contents with a finger. */
  readonly touchScroll: UiTouchScroller;
}

/**
 * Which backend draws.
 *
 * **`canvas2d` is the default, and that is not the obvious answer.** A
 * GPU backend sounds like the faster one and on a scene of shapes and
 * text it is. On a scene dense with pictures it is currently not, and
 * the reason is one asymmetry rather than anything fundamental:
 * Canvas2D keeps a copy of each still at the size it is drawn (see
 * `ScaledImageCache`), while `WebGPUTextureCache` uploads a still at
 * the source's own size. A 480px cover shown at 164 is therefore about
 * eight times the texture on WebGPU, and a screen holding ninety of
 * them feels it. Measured on Segue's home screen, where the difference
 * was plain enough to notice without instrumenting anything.
 *
 * So the default is the one that is fast everywhere today, and the
 * faster ceiling is opt-in until the gap is closed. When
 * `WebGPUTextureCache` learns the drawn size the way its video path
 * already has, this should flip back.
 *
 * `auto` picks WebGPU where the browser has it and Canvas2D everywhere
 * else. The choice is made synchronously on whether `navigator.gpu`
 * exists, so an engine that never shipped WebGPU (WKWebView, WebKitGTK)
 * is on Canvas2D from the first frame rather than after a rejected
 * adapter request. A browser that has the entry point but cannot
 * produce an adapter or a device still falls back, asynchronously, once
 * that request fails.
 *
 * `canvas2d` pins the portable backend and never asks for an adapter.
 * `webgpu` asks for it and falls back the same way `auto` does, but
 * reports the fallback to the console, because a caller that named the
 * backend wants to know it did not get it.
 */
export type RendererChoice = RendererBackend | 'auto';

export interface GessoRuntimeOptions {
  /**
   * The thread the background queue runs on (`BackgroundWork`): a
   * `MessageChannel` and timers by default. A spec gives one it drives.
   */
  backgroundHost?: BackgroundWorkHost;
  /** Root component or element. */
  root: FrameworkChild;
  /** Canvas to draw into: HTMLCanvasElement, OffscreenCanvas, or a test double. */
  canvas: CanvasHost;
  /** The rendering backend. Defaults to `canvas2d`; see RendererChoice. */
  renderer?: RendererChoice;
  /**
   * Leave the tree unlaid when the constructor is given a size, and lay
   * it out on the first frame instead. For a caller that runs a frame
   * straight after `start()`, as `renderFrame` does. Off by default,
   * the constructor lays the tree out cold and the first frame lays it
   * out again in full, because the build left it marked dirty: two
   * passes where one would do. On the heaviest screen of a mock board
   * that was about 12 ms of an 80 ms frame. A host that resizes before
   * `start()` and shows the canvas before the first frame must leave
   * this off, or the canvas has no laid-out tree until then.
   */
  layoutOnFirstFrame?: boolean;
  /**
   * Each frame is a still, drawn once to be looked at, as `renderFrame`
   * draws, or a video drawn frame by frame: a picture shown smaller than
   * its file is smoothed at its first frame, and one whose scale moves is
   * sharp on each (see `Canvas2DRendererOptions.stillFrames`). Off by default.
   */
  stillFrames?: boolean;
  /**
   * Draw on an opaque Canvas2D context, so text may get subpixel (LCD)
   * antialiasing; see `createApp`'s `opaqueCanvas`. Off by default.
   */
  opaqueCanvas?: boolean;
  /**
   * Draws a Canvas2D frame on the processor, for a host that takes a
   * picture of each one; see `CanvasSurfaceOptions.onCpu`. Off by default.
   */
  drawOnCpu?: boolean;
  /**
   * A canvas for text measurement when the draw canvas is WebGPU's — a
   * canvas holds one context, so the measurer needs its own. Defaults
   * to a 1×1 OffscreenCanvas; tests pass a double.
   */
  measureCanvas?: CanvasHost;
  /**
   * The measurer layout and the renderers share, when the caller wants
   * one that does not come from a canvas.
   *
   * Only a test supplies it. A canvas measurer is the right answer
   * everywhere a canvas is real, but a test double's `measureText`
   * answers the same width for every font size, so text laid out
   * against one is not text: a heading and its caption come out the
   * same height. `gesso-testing` passes `CharacterCountTextMeasurer`
   * instead, which is proportional to the font size and identical on
   * every machine.
   */
  textMeasurer?: TextMeasurer;
  /**
   * The image resolver, icon rasteriser and video decoder the
   * `MediaService` should use.
   *
   * Supplied here rather than through the store afterwards because the
   * tree is built inside this constructor, and an `Image` in it asks
   * for its bitmap at that moment: a resolver installed after the
   * runtime exists would already have missed the first screen. An app
   * that fetches through its own stack, or one that has measured a
   * reason to decode in a worker of its own, passes it here.
   *
   * An application reaches this through `createSyncApp(Root).useMedia()`
   * on the single thread and `renderRoot(Root).useMedia()` in a render
   * worker. It is declared in the worker rather than in the shell
   * because a resolver is a function and no function crosses a
   * `postMessage`.
   */
  media?: MediaOptions;
  /**
   * The font families this runtime's text may name, with their faces
   * and fallback stacks. Each face is loaded into this thread's font
   * set, and the tree is measured again as it arrives; until then text
   * draws in the fallback. See `FontService`.
   */
  fonts?: readonly FontFamilyDeclaration[];
  /**
   * Where its `Picture`s are drawn: `port`, a channel to a picture
   * worker (`createApp({ pictureWorker })`), or else on this thread
   * from the registry `load` gives (`renderRoot(App).usePictures`).
   */
  pictures?: { readonly port?: MessagePort | undefined; readonly load?: (() => Promise<PictureRegistry>) | undefined };
  /**
   * The runtime services this runtime's components may reach.
   *
   * Supplied only by a test wanting to substitute one; a runtime
   * registers the six it owns itself, because they are part of what a
   * runtime *is* rather than something an application configures.
   */
  services?: ServiceRegistry;
  /**
   * The routes a `RouterOutlet` in this tree resolves against.
   *
   * Optional, like every other application-shaped thing here: a
   * runtime with no routes still registers a `RouterService`, and it
   * simply matches nothing. Given here rather than set afterwards for
   * the same reason `media` is — the tree is built inside this
   * constructor, and an outlet in it asks for the current match at
   * that moment.
   */
  routes?: RouterRoutes;
  /**
   * The window's address at start-up, resolved before the tree is
   * built.
   *
   * Without it the router starts at `/`, and the tree built in this
   * constructor is the root route's — its screen constructed, its
   * effects run — before the shell's `setUrl` moves it somewhere else.
   * An app opened at `/d/42` would mount its home screen first, and a
   * home screen that does something on mount (opens the last document,
   * say) does it, for a url nobody asked for. Both hosts pass the
   * address here; `setUrl` is for every one after.
   */
  url?: string;
  /**
   * The channels this runtime's components may reach.
   *
   * Attached elsewhere and handed in, because where a channel's data
   * lives is the application's decision, not the runtime's.
   */
  channels?: ChannelRegistry;
  /** Defaults to a timer clock, which is the only option inside a worker. */
  clock?: UiFrameClockFactory;
  /** Initial logical size. Callers normally follow with resize(). */
  width?: number;
  height?: number;
  dpr?: number;
}

/**
 * The whole UI, with no reference to the DOM.
 *
 * Owns the component runtime, retained graph, layout engine, input
 * controllers, scheduler and renderer. Everything here runs happily
 * in a Worker: the only things it cannot do for itself are obtain a
 * canvas and learn about size and input, which is exactly the split
 * between this class and its two hosts — GessoApp on the main thread
 * and renderRoot() in a render worker.
 */
/** The source of `InspectionService.preview`'s writes, below every modifier's in the cascade. */
const PREVIEW = Symbol('preview');

/** How many shell requests are held for a listener that has not attached, before the rest are dropped. */
const HELD_SHELL_REQUESTS = 256;
/** How many audio requests are held for a listener that has not arrived yet. */
const MAX_PENDING_AUDIO = 32;
/** The longest last frame after which an input's frame is still drawn early: half a 60 Hz refresh. See `GessoRuntime.answerInput`. */
const EARLY_FRAME_MAX_MS = 8;
/** The least time between two early frames: about half a refresh at 60 Hz. See `GessoRuntime.answerInput`. */
const EARLY_FRAME_GAP_MS = 8;
/**
 * What the page draws under the runtime's canvas in a region, in logical
 * pixels, at a scale: null when nothing; a note when something should be
 * there and cannot be read (see `GessoRuntime.setUnderlayCapture`).
 */
export type UnderlayCapture = (
  box: { x: number; y: number; width: number; height: number },
  scale: number
) => Promise<{ bitmap: ImageBitmap | null; note?: string }>;

/** How long after a discrete input a channel's patch counts as its answer, and is drawn early. See `GessoRuntime.answerInput`. */
const ANSWER_WINDOW_MS = 500;

export class GessoRuntime {
  readonly services: ServiceRegistry;
  readonly channels: ChannelRegistry;
  readonly input: RuntimeInput;
  /**
   * The layout inspector: hover boxes, a heatmap of measured nodes and
   * `engine.explain` for the hovered node, painted over each frame
   * while enabled. Off by default; see `setInspectorEnabled`.
   */
  readonly inspector: LayoutInspector;

  private readonly resolver: ComponentHostResolver;
  private readonly graph = new UiGraph();
  /** Whether `InspectionService.pointer` last pressed and has not released. */
  private pointerHeld = false;
  /** The properties `InspectionService.preview` is drawing over, by node; gone with the node. */
  private readonly previewed = new WeakMap<UiNode, Set<string>>();
  private readonly engine: LayoutEngine;
  private readonly builder: UiGraphBuilder;
  private readonly scheduler: UiScheduler;
  private readonly inputLatency = new InputLatencyTracker();
  private readonly canvas: CanvasHost;
  private readonly textMeasurer: TextMeasurer;
  /** The 2D surface when Canvas2D draws; the inspector paints on it. */
  private canvasSurface: CanvasSurface | null = null;
  private renderer: UiRenderer;
  private rendererState: RendererBackend | 'pending';
  /** Resolves with the backend that ended up drawing. */
  readonly rendererReady: Promise<RendererBackend>;
  private readonly dispatcher = new UiInputDispatcher();
  private width: number;
  private height: number;
  /** Whether a Canvas2D context is asked for opaque; see `GessoRuntimeOptions.opaqueCanvas`. */
  private readonly opaqueCanvas: boolean;
  /** See `GessoRuntimeOptions.drawOnCpu`. */
  private readonly drawOnCpu: boolean;
  /** See `GessoRuntimeOptions.layoutOnFirstFrame`. */
  private readonly layoutOnFirstFrame: boolean;

  /** The layout root: a stack holding the app root and the overlay layer. */
  private root: UiNode | undefined;
  /** The node the app's root definition produced. */
  private appRoot: UiNode | undefined;
  /**
   * The surface's logical size, provided at the layout root as
   * `UiEnvironmentKeys.viewportSize`, so a component reads the size of
   * the screen it is on with no `Responsive` above it. Reported on
   * every resize; a source, so nothing under it rebuilds when it moves.
   */
  private readonly viewportSize = new UiContainerSizeSource();
  /** The platform's insets as the shell last reported them; see `setViewportInsets`. */
  private viewportInsetValue: UiInsets = noInsets;
  /** The registry those insets are currently published into, and the handle on them. */
  private viewportInsetRegistry: UiInsetRegistry | null = null;
  private viewportInsetWrite: ((next?: Partial<UiInsets>) => void) | null = null;
  /** Stops watching the app root's environment for a change of registry. */
  private detachViewportInsetEnvironment: (() => void) | null = null;
  /** Scrolls a container a selection is dragged to the edge of; see the ticks phase. */
  private selectionScroller!: UiSelectionAutoScroller;
  /** The router's title followed onto the page; see the constructor. */
  private routerTitle: { unsubscribe(): void } | null = null;
  /** Whether a find bar is mounted, followed onto the shell; see the constructor. */
  private findBar: { unsubscribe(): void } | null = null;
  /** Set by `dispose`, for work that finishes after it: a renderer module arriving late. */
  private disposed = false;
  /** A WebGPU device being asked for after the last one was lost. */
  private webgpuRecovery: Promise<void> | null = null;
  /** Stops listening for the browser handing back a canvas it had thrown away. */
  private detachContextRestored: (() => void) | null = null;
  private constraints: Constraints;
  private pixelRatio: number;
  private lastFrameMs = 0;
  /** The timer that draws an input's frame early; see `answerInput`. */
  private earlyFrame: ReturnType<typeof setTimeout> | null = null;
  /** When the last early frame was drawn, on this thread's clock. */
  private lastEarlyFrame = -Infinity;
  /** When the last discrete input was routed; see `answerInput`. */
  private lastDiscreteInput = -Infinity;
  /** The wheel's steps since the last frame, added together; see `wheel`. */
  private heldWheel: Parameters<UiWheelController['wheel']> | null = null;
  /** Whether an assistive technology has scrolled since the last frame; see `drawReaderScroll`. */
  private readerScrolled = false;
  /** The display time the frame being drawn is for; see `FrameMetrics.time`. */
  private frameTime: number | null = null;
  /** When the frame's first phase began, before its changes were collected; see `FrameMetrics.durationMs`. */
  private frameBegan: number | null = null;
  private frameListener: ((metrics: FrameMetrics) => void) | null = null;
  private rendererErrorListener: ((message: string) => void) | null = null;
  private frameErrorListener: ((message: string, stack?: string) => void) | null = null;
  /** WebGPU stage timings of the frame being rendered; null on Canvas2D. */
  private gpuTimings: GpuStageTimings | null = null;
  private inspectListener: ((report: UiNodeReport | null) => void) | null = null;
  /** The last report's explanation text, which is what tells two reports apart. */
  private lastInspection: string | null = null;
  private devtoolsListener: ((event: DevtoolsEvent) => void) | null = null;
  /** Whether a panel wants a tree snapshot after every frame that changed the tree. */
  private watchingTree = false;
  /**
   * Live subscriptions as of the last snapshot sent.
   *
   * A leak that adds no nodes changes nothing `frameChangedTree` looks
   * at, so a panel watching for one would never be told. This is the
   * second reason to resend, and it costs a count only while a panel
   * is attached.
   */
  private lastSubscriptions = -1;
  /** Whether a panel wants every frame's metrics. */
  private watchingFrames = false;
  /** The node a panel has selected, whose report is kept fresh; null for none. */
  private selectedId: string | null = null;
  /** The selected node's last report, serialised, which is what tells two apart. */
  private lastSelectedReport: string | null = null;
  private cursorListener: ((cursor: string | null) => void) | null = null;
  private dragOutListener: ((message: DragOutRuntimeMessage) => void) | null = null;
  private lastCursor: string | null = null;
  private scrollabilityListener: ((scrollability: UiScrollability, scrollsAnything: boolean) => void) | null = null;
  private lastScrollability: UiScrollability = { up: false, down: false, left: false, right: false };
  /**
   * Undefined until the first report, so that one is always sent.
   *
   * The values it takes are ordinary booleans; the third state exists
   * only to make "nothing has been said yet" different from "nothing
   * scrolls", which matters because those two need opposite
   * `touch-action` on the shell's canvas and an app with no scroll
   * container at all would otherwise never send either.
   */
  private lastScrollsAnything: boolean | undefined = undefined;
  private claimedKeysListener: ((keys: readonly string[]) => void) | null = null;
  /** The claimed keys last sent, joined, so an unchanged set is not sent again. */
  private lastClaimedKeys: string | null = null;
  /** The keyboard's scroller, asked ahead of a key whether it would move a pane. */
  private keyScroller: UiKeyboardScroller | null = null;
  private editingListener: ((state: EditingState | null) => void) | null = null;
  private selectionTextListener: ((text: string) => void) | null = null;
  /** The text last sent to `selectionTextListener`, and the selection revision it was built from. */
  private lastSelectionText = '';
  private lastSelectionRevision = 0;
  /**
   * The selection controller, reachable before `input` is assigned:
   * the graph's node-removed listener is installed in the constructor
   * and fires for nodes taken out from under a live selection.
   */
  private selectionController: UiSelectionController | null = null;
  private findController: UiFindController | null = null;
  /** Reachable before `input` is assigned, for the same reason. */
  private readonly focusManager: UiFocusManager;
  /** The input stack's hit tester, kept for the inspector's questions about what lies where. */
  private hitTester!: UiHitTester;
  private readonly layoutNotifier: LayoutNotifier;
  /** Animates a wheel scroll; see `SmoothScroller`. */
  private readonly smoothScroller: SmoothScroller;
  /** Scroll containers the page scrolls, as surfaces; see `ScrollSurfaces`. */
  private readonly scrollSurfaces = new ScrollSurfaces(surfaces, (node, byHand) => {
    if (byHand) {
      this.services.get(ScrollService).noteByHand(node);
    }
    this.graph.markDirty(node, DirtyFlags.Transform);
  });
  /** Overlays moving on the page's frame rather than this thread's; see \`MotionLifts\`. */
  private readonly motionLifts = new MotionLifts(node => this.graph.markDirty(node, DirtyFlags.Paint));
  /** Brings a container with a `scrollSnapType` to rest on a snap point; see `ScrollSnapper`. */
  private readonly scrollSnapper: ScrollSnapper;
  /** What `ScrollService.keepInPlace` holds where it is on screen (see `settleLayout`). */
  private readonly holds = new Set<HeldInPlace>();
  /**
   * Whether the document showing this runtime is on screen.
   *
   * Assumed true until the shell says otherwise, because a runtime with
   * no shell — a spec, a headless graph — is never told and must draw.
   */
  private visible = true;
  /**
   * The running animations. Built as a field rather than in the body
   * of the constructor because the builder, the services and `buildRoot`
   * all need it, and `buildRoot` is where a component's first
   * `animate()` can happen.
   */
  private readonly animations = new AnimationDriver();
  /**
   * Which node currently answers to each shared-element name.
   *
   * Per runtime for the same reason the driver above is: several
   * runtimes share a worker in the playground, and a shared registry
   * would let one runtime's element morph from another's.
   */
  private readonly sharedElements = new UiSharedElements();
  private readonly focusNotifier = new FocusNotifier();
  private readonly environmentNotifier = new EnvironmentNotifier();
  /**
   * The semantics tree: every record by id, and each record's children
   * in order.
   *
   * A record's own `index` is only kept current for the records that
   * are sent; the order is `semanticsChildren`. Renumbering every
   * record after an insertion cost a pass over the whole tree on every
   * structural change, for indices nothing would read until a record
   * was next sent or the tree was asked for (`semanticsTree`).
   */
  private semantics = new Map<string, UiSemanticsRecord>();
  private semanticsChildren = new Map<string | null, string[]>();
  /** The tree in document order with every index current, built when asked for. */
  private semanticsOrdered: Map<string, UiSemanticsRecord> | null = null;
  /** What scrolls a container, for the controllers and for a screen reader's ask. */
  private scrollSink: ScrollSink | null = null;
  private semanticsListener: ((update: UiSemanticsUpdate) => void) | null = null;
  /**
   * Where each mirrored node was last reported to be, so a frame that
   * moved three rows of a list sends three boxes rather than all of
   * them. Only populated while a listener is attached.
   */
  private readonly semanticsPlaces = new SemanticsPlaces({
    // Read late: the engine is made with the root.
    engine: () => this.engine,
    has: id => this.semantics.has(id),
    count: () => this.semantics.size,
    focused: () => this.focusManager.focusedNode ?? null,
    root: () => this.root,
    onScreen: box => this.onScreen(box)
  });
  /** When a frame last moved something, and when the boxes were last swept; see `updateSemantics`. */
  private semanticsMovedAt = -Infinity;
  private semanticsSweptAt = -Infinity;
  /** When a frame last patched the tree; see `patchedSemanticsBoxes`. */
  private semanticsPatchedAt = -Infinity;
  /**
   * When what is out of sight in the scroll containers may be walked, and
   * when the change that asked for it was made; see `farJob`.
   */
  private semanticsFarAt = 0;
  private semanticsFarAskedAt: number | null = null;
  /** The sweep owed once a run of moving frames stops. */
  private semanticsSweepTimer: ReturnType<typeof setTimeout> | null = null;
  /** What each semantics walk leaves for the next; see `SemanticsMemory`. */
  private readonly semanticsMemory = semanticsMemory();
  private lastFocusedId: string | null = null;
  /**
   * Where the caret was when `reload` replaced the tree, put back on
   * the frame that lays the new one out, and null when nothing had it.
   *
   * Null is restored as well as an id, which is the second half of
   * the hot-replacement gap: a rebuilt subtree runs `autoFocus` again,
   * and a dialog's first field taking the caret away from where the
   * person was is worse than a reload doing nothing at all.
   */
  private focusAfterReload: string | null = null;
  /** Whether `focusAfterReload` is waiting to be applied. */
  private restoringFocus = false;
  /**
   * Reveals asked for while the layout listeners run, kept until the
   * frame's boxes have settled; null outside `settleLayout`, where a
   * reveal is applied at once.
   */
  private deferredReveals: { node: UiNode; padding: number }[] | null = null;
  /** Whether a frame has run out of layout passes and been warned about; see `MAX_LAYOUT_PASSES`. */
  private warnedLayoutPasses = false;
  /** A frame changed semantics while nothing was listening; see `semanticsTree`. */
  private semanticsStale = false;
  private lastEditingState: EditingState | null = null;
  private shellListener: ((request: ShellRequest) => void) | null = null;
  /** The shell's island host, fed once a frame; see `onIslands`. */
  private islandListener: ((update: IslandUpdate) => void) | null = null;
  /** Shell requests made before `onShellRequest` gave them somewhere to go; see there. */
  private heldShellRequests: ShellRequest[] = [];
  private audioListener: ((request: AudioRequest) => void) | null = null;
  /**
   * Audio requests made before anything listened, or null once
   * something has. The first render runs inside the constructor, and a
   * render worker wires its listener after that, so a component that
   * loads a track in its body would otherwise ask an empty room.
   */
  private pendingAudio: AudioRequest[] | null = [];
  private caretTimer: ReturnType<typeof setTimeout> | null = null;
  private scrollbarTimer: ReturnType<typeof setTimeout> | null = null;
  /** Pending frame the renderer asked for though nothing changes; see \`UiRenderer.nextRepaint\`. */
  private rendererTimer: ReturnType<typeof setTimeout> | null = null;
  /** Work between frames, in slices: what the renderer makes ahead, and what the application posts. See `BackgroundWork`. */
  private readonly background: BackgroundWork;
  /** The renderer's turns ahead, as one job on `background`. See `scheduleAhead`. */
  private readonly aheadJob: BackgroundJob;
  private inspectorTimer: ReturnType<typeof setTimeout> | null = null;
  /** Pending wake-up for an animation that does not want every frame. */
  private animationTimer: ReturnType<typeof setTimeout> | null = null;
  private replicas: readonly PatchSource[] = [];
  private phaseTimings: FramePhaseTimings = emptyPhaseTimings();
  /** Stops hearing slow tasks; see `publishSlowTask`. */
  private readonly stopSlowTasks: () => void;
  private stopHyphenation: () => void = () => {};
  private started = false;
  /**
   * Whether the engine holds a laid-out tree, so `resize` knows which
   * path it is on. Set by the first resize and by the first frame that
   * lays out, whichever comes first; see `resize`.
   */
  private laidOutOnce = false;
  /** `UiGraph.layoutMarks` as the tree was laid out before any frame, until the first frame takes it; -1 otherwise. */
  private mountLaidOutAt = -1;
  private buildErrorListener: ((message: string, stack?: string) => void) | null = null;
  /** What failed to build before anybody was listening; see `onBuildError`. */
  private readonly unheardBuildFailures: UiBuildFailure[] = [];
  /** Frames in a row that threw; see `reportFrameError`. */
  private framesFailed = 0;
  /** Nodes that declare `holdUnseen`, as frames have found them, and where each was last told it stands (null: not yet); see `updateHolds`. */
  private readonly holdable = new Map<UiNode, UiHoldState | null>();
  /** The `onChange` that was last told where each of them stands: another one in its place is told too (`updateHolds`). */
  private readonly holdTold = new WeakMap<UiNode, (state: UiHoldState) => void>();
  /**
   * Nodes that declare `holdUnseen` found under an invisible node, by that node: they keep where they stood until it
   * is shown, and are not walked meanwhile. A node keeps its parent for life (`UiGraph.insertBefore` takes only one
   * without), so it stays under it until then. See `updateHolds`.
   */
  private readonly hiddenHolds = new Map<UiNode, UiNode>();
  /** The invisible nodes in `hiddenHolds`: showing one, or taking it away, asks for a pass of its own. */
  private readonly holdHiders = new Set<UiNode>();
  /**
   * How far, on the screen, scrolling can have carried anything since the last pass that judged every node in
   * `holdable`; see `updateHolds`. A pass that judges them all starts it again from 0.
   */
  private holdTravel = 0;
  /** Each judged node's `holdTravel` at which where it stands could first change; one not here is judged on each pass. */
  private readonly holdSlack = new Map<UiNode, number>();
  /** Each scroll container's offset as `holdTravel` last counted it. */
  private holdScrolls = new Map<UiNode, { x: number; y: number }>();
  /** The viewport `holdSlack` was measured in; another one is a pass that judges them all. */
  private holdViewport = { width: -1, height: -1 };
  /** Whether `holdSlack` still holds: only frames that scrolled and moved nothing else keep it. */
  private holdSlackKept = false;
  /** Nodes that declare `pictureListener`, and the picture each was last told of; see `updatePictures`. */
  private readonly pictured = new Map<UiNode, number | undefined | 'gone'>();
  /** What \`pictured\` was last read against: the renderer's \`pictureRevision\`, the graph's \`holdRevision\`, and whether a picture was loading. */
  private picturedRevision: number | undefined = undefined;
  private picturedHolds = -1;
  private picturedLoading = false;

  constructor(options: GessoRuntimeOptions) {
    this.services = options.services ?? new ServiceRegistry();
    this.channels = options.channels ?? new ChannelRegistry();
    this.canvas = options.canvas;
    this.pixelRatio = options.dpr ?? 1;
    this.width = options.width ?? 600;
    this.height = options.height ?? 600;
    this.viewportSize.report(this.width, this.height);
    this.constraints = Constraints.loose(this.width, this.height);

    // `auto` decides here, in the constructor, rather than by letting
    // the WebGPU path fail: a browser with no `navigator.gpu` gets the
    // Canvas2D renderer immediately, with no `pending` frames and no
    // fallback to unwind. Only `webgpu` asked for by name goes to the
    // GPU path on an engine that has no entry point, so that it can
    // report what it could not have.
    this.opaqueCanvas = options.opaqueCanvas === true;
    this.drawOnCpu = options.drawOnCpu === true;
    this.layoutOnFirstFrame = options.layoutOnFirstFrame === true;
    const choice = options.renderer ?? 'canvas2d';
    const drawWithWebGPU = choice === 'webgpu' || (choice === 'auto' && isWebGPUAvailable());
    if (!drawWithWebGPU) {
      this.canvasSurface = createCanvasSurface(options.canvas, { opaque: this.opaqueCanvas, onCpu: this.drawOnCpu });
      this.textMeasurer = options.textMeasurer ?? new CanvasTextMeasurer(this.canvasSurface.getContext2D());
      this.renderer = new Canvas2DRenderer({ surface: this.canvasSurface, stillFrames: options.stillFrames === true });
      this.rendererState = 'canvas2d';
      this.rendererReady = Promise.resolve('canvas2d');
    } else {
      // The draw canvas will hold the WebGPU context, so text is measured
      // on a canvas of its own. One measurer still serves layout and the
      // renderer, which is what keeps line breaks identical.
      const measureSurface = createCanvasSurface(options.measureCanvas ?? createMeasureCanvas());
      this.textMeasurer = options.textMeasurer ?? new CanvasTextMeasurer(measureSurface.getContext2D());
      // The renderer is fetched rather than imported: Canvas2D is the
      // default, and the WebGPU code is the largest thing in a render
      // worker that most of them never run. Until it arrives, and then
      // until it has a device, a renderer that is never ready holds the
      // place, which is what the frames before a device already saw.
      const placeholder = pendingRenderer();
      let current: UiRenderer = placeholder;
      this.renderer = placeholder;
      this.rendererState = 'pending';
      this.rendererReady = import('gesso-core/webgpu')
        .then(({ WebGPURenderer, createWebGPUSurface }) => {
          if (this.disposed || this.renderer !== placeholder) {
            // Disposed, or replaced, while the module was on its way.
            return Promise.reject(new Error('The runtime moved on before WebGPU loaded.'));
          }
          const webgpu = new WebGPURenderer({
            surface: createWebGPUSurface(options.canvas as unknown as WebGPUCanvasHost),
            onError: message => this.reportRendererError(message),
            // A frame is what notices and starts the recovery, and a page
            // nobody is touching would otherwise not have one.
            onLost: () => this.requestRepaint(),
            hooks: {
              onPrepareEnd: ms => (this.gpuTimings = { ...(this.gpuTimings ?? emptyGpuTimings()), prepare: ms }),
              onUploadEnd: ms => (this.gpuTimings = { ...(this.gpuTimings ?? emptyGpuTimings()), upload: ms }),
              onEncodeEnd: ms => (this.gpuTimings = { ...(this.gpuTimings ?? emptyGpuTimings()), encode: ms })
            }
          });
          current = webgpu;
          this.renderer = webgpu;
          return webgpu.initialize().then((): RendererBackend => {
            if (this.renderer !== webgpu) {
              return this.rendererState === 'pending' ? 'canvas2d' : this.rendererState;
            }
            this.rendererState = 'webgpu';
            this.renderer.resize(this.width, this.height, this.pixelRatio);
            this.requestRepaint();
            return 'webgpu';
          });
        })
        .catch((error: unknown): RendererBackend => {
          if (choice === 'webgpu' && this.renderer === current) {
            // eslint-disable-next-line no-console
            console.error('WebGPU was requested but is unavailable; drawing with Canvas2D.', error);
          }
          this.fallBackToCanvas2D(current);
          return this.rendererState === 'pending' ? 'canvas2d' : this.rendererState;
        });
    }
    this.detachContextRestored = watchContextRestored(this.canvas, () => this.surfaceRestored());

    this.engine = new LayoutEngine(this.textMeasurer);
    this.inspector = new LayoutInspector(this.engine, {
      // Read through `this.builder`, which is assigned below: the
      // closure runs when a node is hovered, long after the
      // constructor.
      modifierNames: node => this.builder.modifiersFor(node)?.names ?? []
    });
    this.resolver = new ComponentHostResolver(this.services, this.channels);
    this.layoutNotifier = new LayoutNotifier();
    // Built before the tree, not with the rest of the input stack in
    // `createInput`: modifiers attach while `buildRoot` runs, and a
    // `focusRing()` on the first control asks whether its node has
    // focus at that moment. The traversal root arrives afterwards
    // through `setRoot`, which is the only thing the manager needs the
    // tree for.
    this.focusManager = new UiFocusManager(this.graph.root, this.dispatcher);
    this.focusManager.onFocusChange(node => {
      this.focusNotifier.handleFocusChange(node, this.focusManager.focusVisible);
      if (
        this.semanticsListener !== null ||
        (this.islandListener !== null && this.services.get(IslandService).active)
      ) {
        // A mirror has to move DOM focus with the app's, and the frame
        // where it hears about it is the frame this arms. Most focus
        // changes dirty something anyway — a focus ring is a property
        // write — but a node with no visible focus state would
        // otherwise change nothing and schedule nothing. The islands'
        // host moves DOM focus into an element the same way.
        this.requestRepaint();
      }
    });
    this.graph.buildFailureListener = failure => this.reportBuildFailure(failure);
    this.resolver.inputFailed = ({ id }, component, input, error) =>
      this.graph.buildFailed(
        id,
        `input: ${input}`,
        `Input '${input}' of component '${component}' failed (${id})`,
        error
      );
    this.graph.setEnvironmentChangedListener(node => this.environmentNotifier.handleEnvironmentChange(node));
    this.builder = new UiGraphBuilder(this.graph, {
      components: this.resolver,
      dispatcher: this.dispatcher,
      focus: {
        isFocused: node => this.focusNotifier.isFocused(node),
        isFocusVisible: node => this.focusNotifier.isFocusVisible(node),
        focus: (node, options) => {
          this.focusManager.focus(node, 'program', options);
        },
        onFocusChange: (node, listener) => this.focusNotifier.add(node, listener),
        awaitKey: (node, take) => this.focusManager.awaitKey(node, take)
      },
      environment: {
        read: (node, key) => (node.environment ?? this.graph.buildNodeEnvironment(node)).get(key),
        onChange: (node, listener) => this.environmentNotifier.add(node, listener)
      },
      layout: {
        // The screen box, not the world box: a modifier that turns a
        // pointer position into a fraction of its node needs where the
        // node is *seen*, which is the world box after every scroll and
        // sticky offset above it and every transform. Without the
        // transforms a slider on a card under a zoomed camera box took
        // a press on its middle for one far along its record, because
        // the pointer is in canvas space and the record never moves.
        // Its size is the drawn one too, so a fraction stays a fraction;
        // a modifier that wants its own laid-out size reads `flowBox`.
        box: node => (this.engine.recordFor(node) === undefined ? null : this.engine.screenBox(node)),
        // And the pre-scroll box, for a modifier asking where the node
        // sits in the layout rather than where it is seen — a layout
        // animation, which must not mistake a scroll for a move.
        flowBox: node => (this.engine.recordFor(node) === undefined ? null : this.engine.worldBox(node)),
        // The container's *effective* offset, which is the record's and
        // not the property's: a wheel writes the property unclamped and
        // the engine clamps it to the content on the next layout, so the
        // property can name a place the list never went.
        scroll: node => {
          const record = this.engine.recordFor(node);
          return record === undefined ? null : { x: record.scrollX, y: record.scrollY };
        },
        // The canvas, which is what `box` and `flowBox` are measured
        // against. Not the graph root's record — the root has none —
        // and not the window's, which in an application that does not
        // fill its page is a different rectangle. It is the same
        // answer `onScreen` culls the semantics tree with, without
        // that one's margin: a rectangle a scroll is *about* to bring
        // in wants its accessibility record early, and wants its
        // decoder started when it actually arrives.
        viewport: () => ({ x: 0, y: 0, width: this.width, height: this.height }),
        onLayout: (node, listener) => this.layoutNotifier.add(node, listener),
        onFlowLayout: (node, listener) => this.layoutNotifier.addFlow(node, listener)
      },
      animations: this.animations,
      sharedElements: this.sharedElements
    });

    // Every runtime has an overlay layer; its entries hold elements and
    // nodes, so it could not leave this thread even if asked.
    if (!this.services.has(OverlayService)) {
      this.services.register(OverlayService);
    }
    // And the record of what AI agents have done, which the agent bridge
    // writes and a component shows the person.
    if (!this.services.has(AgentActivityService)) {
      this.services.register(AgentActivityService);
    }
    // And the shell's services: clipboard and URLs, which only the host
    // thread can reach.
    if (!this.services.has(ShellService)) {
      this.services.register(ShellService);
    }
    this.services.get(ShellService).setHandler(request => this.toShell(request));
    // And the platform's: pickers, menus, notifications and deep links,
    // through the same shell, on the web and on a desktop alike.
    if (!this.services.has(NativeService)) {
      this.services.register(NativeService);
    }
    this.services.get(NativeService).setHandler(({ id, request }) => this.toShell({ type: 'native', id, request }));
    // And sound, which is the shell's element and this thread's client.
    if (!this.services.has(AudioService)) {
      this.services.register(AudioService);
    }
    this.services.get(AudioService).setHandler(request => {
      if (this.audioListener !== null) {
        this.audioListener(request);
        return;
      }
      if (this.pendingAudio === null) {
        return;
      }
      this.pendingAudio.push(request);
      // A headless runtime never listens; it holds a few requests, not
      // every one it is ever sent.
      if (this.pendingAudio.length > MAX_PENDING_AUDIO) {
        this.pendingAudio.shift();
      }
    });
    // And the find session, so a component can drive the search the
    // browser's own find bar cannot do over a canvas.
    if (!this.services.has(FindService)) {
      this.services.register(FindService);
    }
    // And focus, which lives in the input stack and is therefore out
    // of a component's reach without a store in front of it.
    if (!this.services.has(FocusService)) {
      this.services.register(FocusService);
    }
    // And the caret's geometry, which is in the input stack for the
    // same reason and just as far out of reach.
    if (!this.services.has(EditingService)) {
      this.services.register(EditingService);
    }
    // And scrolling a node into view, for a highlight that moves
    // without focus.
    if (!this.services.has(ScrollService)) {
      this.services.register(ScrollService);
    }
    // And the DOM islands: which nodes a real element covers, and what
    // the shell must hear about them each frame.
    if (!this.services.has(IslandService)) {
      this.services.register(IslandService);
    }
    this.services.get(IslandService).setHooks({
      // The island's own node, not the root: what has to happen is a
      // frame, and a frame that repaints one leaf costs a leaf.
      repaint: node => {
        if (this.graph.getNode(node.id) === node) {
          this.graph.markDirty(node, DirtyFlags.Paint);
        } else {
          this.requestRepaint();
        }
      },
      focus: node => {
        this.focusManager.focus(node, 'pointer');
      }
    });
    // And the frames themselves, for a screen that shows its own
    // frame gap or input latency.
    if (!this.services.has(FrameService)) {
      this.services.register(FrameService);
    }
    // And the queue for work that waits for the frames (`BackgroundWork`).
    if (!this.services.has(BackgroundWorkService)) {
      this.services.register(BackgroundWorkService);
    }
    // And the inspector's answers, for a tool built in Gesso that
    // points at what is on the screen; attached once input exists.
    if (!this.services.has(InspectionService)) {
      this.services.register(InspectionService);
    }
    // And the image resolver and icon rasteriser, whose caches must be
    // per runtime: two runtimes in one worker must not share a bitmap
    // one of them is about to close.
    if (!this.services.has(MediaService)) {
      this.services.register(MediaService);
    }
    // And the fonts, which load into this thread's font set and re-lay
    // the tree out as they arrive.
    if (!this.services.has(FontService)) {
      this.services.register(FontService);
    }
    this.services.get(FontService).setListener(() => this.fontsChanged());
    // A language's hyphenation that arrived breaks text at other widths, as a font does.
    this.stopHyphenation = onHyphenation(() => this.fontsChanged());
    // And where its pictures are drawn, read by the picture code an application that shows one loads.
    if (!this.services.has(PictureChannel)) {
      this.services.register(PictureChannel);
    }
    const pictures = this.services.get(PictureChannel);
    pictures.port ??= options.pictures?.port;
    pictures.load ??= options.pictures?.load;
    pictures.pixelRatio = () => this.pixelRatio;
    pictures.colorScheme = () => this.services.get(ShellService).colorScheme.value;
    pictures.fonts = () => this.services.get(FontService).declared;
    // And measurement, which is the same measurer layout uses: a
    // width an application asks for has to be the width the engine
    // would lay the text out at, cache and font-loading and all.
    if (!this.services.has(TextService)) {
      this.services.register(TextService);
    }
    this.services.get(TextService).setMeasurer(this.textMeasurer);
    if (options.fonts !== undefined) {
      this.services.get(FontService).declare(options.fonts);
    }
    // And animation, whose running set must be per runtime for the
    // same reason the media caches are: the playground has several
    // runtimes in one worker, and a shared driver would tick a
    // disposed runtime's cells.
    if (!this.services.has(AnimationService)) {
      this.services.register(AnimationService);
    }
    this.services.get(AnimationService).setDriver(this.animations);
    // The app's motion vocabulary, provided at the root, so a name in a
    // transition or a motion state means what it means to AnimationService.
    this.services.get(AnimationService).setMotionListener(motion => {
      if (
        this.graph.updateNodePropertyNow(
          this.graph.root,
          'provide',
          [provided(UiEnvironmentKeys.motion, motion)],
          DirtyFlags.Environment
        )
      ) {
        this.requestRepaint();
      }
    });
    // Sound reads the clock through the same driver, so a playback's
    // position moves between the shell's samples.
    this.services.get(AudioService).setAnimations(this.services.get(AnimationService));
    this.smoothScroller = new SmoothScroller(
      this.graph,
      this.services.get(AnimationService),
      // Read fresh on every notch rather than captured: content grows,
      // and a target clamped against yesterday's limit stops short.
      (node, axis) => {
        const record = this.engine.recordFor(node);
        if (record === undefined) {
          return { min: 0, max: 0 };
        }
        return scrollBounds(record, axis === 'scrollY' ? 'y' : 'x');
      }
    );
    this.scrollSnapper = new ScrollSnapper(this.smoothScroller, this.services.get(AnimationService), {
      box: node => this.engine.recordFor(node),
      scroll: (node, axis) => {
        const record = this.engine.recordFor(node);
        if (record === undefined) {
          return undefined;
        }
        const written = node.getProperty(axis === 'x' ? 'scrollX' : 'scrollY');
        const { min, max } = scrollBounds(record, axis);
        const offset = typeof written === 'number' ? written : axis === 'x' ? record.scrollX : record.scrollY;
        return { offset: Math.min(Math.max(offset, min), max), min, max };
      },
      readsRightToLeft: node => resolveString(node, 'textDirection') === 'rtl',
      held: node => {
        const { pointer, touchScroll } = this.input;
        if (touchScroll.scrollingNode === node || pointer.draggingScrollbarOf === node) {
          return true;
        }
        for (let at = pointer.pressedNode; at !== null; at = at.parent) {
          if (at === node) {
            return true;
          }
        }
        return false;
      }
    });
    // And the router, whose matches hold route definitions, which hold
    // component classes: it could not cross a worker boundary if it
    // wanted to. The one thing it needs from the shell is the address
    // bar, which it reaches the same way the clipboard does.
    if (!this.services.has(RouterService)) {
      this.services.register(RouterService);
    }
    const router = this.services.get(RouterService);
    // Held like any other request when nobody is listening yet: a guard
    // that redirects the address the runtime starts at does so in this
    // constructor, and the shell's address bar still has to hear it.
    // And whether the app has a find bar, which decides whether the
    // shell takes Ctrl/Cmd+F from the browser.
    this.findBar = this.services
      .get(FindService)
      .hasBar.subscribe(on => this.services.get(ShellService).claimFindShortcut(on));
    // And the page's title, which a route may name. Subscribed before
    // the address is applied, so the first screen's title is sent too.
    this.routerTitle = router.title.subscribe(title => {
      if (title !== null) {
        this.services.get(ShellService).setTitle(title);
      }
    });
    router.setHistory({
      push: url => this.toShell({ type: 'history', action: 'push', url }),
      replace: url => this.toShell({ type: 'history', action: 'replace', url }),
      back: () => this.toShell({ type: 'history', action: 'back' }),
      forward: () => this.toShell({ type: 'history', action: 'forward' })
    });
    // The address before the routes, so the routes resolve it rather
    // than `/`: a guard on the root route has no business running, and
    // redirecting the shell, for a window that was never there.
    if (options.url !== undefined) {
      router.applyUrl(options.url);
    }
    if (options.routes !== undefined) {
      router.setRoutes(options.routes);
    }
    if (options.media?.resolver !== undefined) {
      this.services.get(MediaService).setResolver(options.media.resolver);
    }
    if (options.media?.rasterizer !== undefined) {
      this.services.get(MediaService).setRasterizer(options.media.rasterizer);
    }
    if (options.media?.vectors !== undefined) {
      this.services.get(MediaService).setSvgResolver(options.media.vectors);
    }
    if (options.media?.videoResolver !== undefined) {
      this.services.get(MediaService).setVideoResolver(options.media.videoResolver);
    }
    if (options.dpr !== undefined) {
      this.services.get(MediaService).setPixelRatio(options.dpr);
    }

    this.scheduler = new UiScheduler({
      clock: options.clock ?? (callback => new UiTimerFrameClock(callback)),
      dirty: this.graph.getDirtyNodes(),
      beforeCollect: time => this.runPreCollectPhases(time),
      onFrame: frame => this.handleFrame(frame),
      /**
       * A frame that threw is reported and the clock keeps running.
       *
       * Both halves matter. Letting it escape used to report it — the
       * throw unwound into whatever was forwarding the tick — and stop
       * the application dead, because nothing re-armed the clock. An
       * application that merely stops looks exactly like a hang: the
       * last frame stays on screen and every click lands in a surface
       * nobody is listening to.
       */
      onFrameError: error => this.reportFrameError(error)
    });

    this.background = new BackgroundWork(
      options.backgroundHost ?? threadBackgroundHost(() => this.scheduler.framePending)
    );
    this.services.get(BackgroundWorkService).attach(this.background);
    this.aheadJob = {
      priority: () => BackgroundPriority.Ahead,
      run: deadline => {
        if (!this.renderer.isReady) {
          return false;
        }
        const more = this.renderer.prepareAhead!(this.engine, deadline);
        // Pictures drawn ahead are as good as a frame's.
        this.updatePictures(undefined);
        // What it made for a surface (a layer, tiles) goes to the page now, not with the next frame.
        this.sendSurfaces(false);
        return more;
      }
    };

    // An animation started between frames — from a click handler that
    // changes nothing else — has to arm the frame that will run its
    // first tick. Nothing in the graph is dirty at that moment, so
    // nothing else would.
    this.animations.setWakeListener(() => this.scheduler.wake());
    this.graph.setDirtyListener(() => this.scheduler.notifyDirty());
    this.graph.setNodeRemovedListener((node, parent) => {
      this.engine.detachNode(node, parent);
      // Neither a selection nor a set of find matches can outlive its
      // nodes: virtualization and route changes both take them out from
      // under one.
      this.selectionController?.handleNodeRemoved(node);
      this.findController?.handleNodeRemoved(node);
      // Nor can focus: a closed dialog or a recycled row takes the
      // focused node with it.
      this.focusManager.handleNodeRemoved(node);
      this.layoutNotifier.handleNodeRemoved(node);
      this.smoothScroller.handleNodeRemoved(node);
      this.scrollSnapper.handleNodeRemoved(node);
      this.focusNotifier.handleNodeRemoved(node);
      this.environmentNotifier.handleNodeRemoved(node);
    });

    // Heard before the tree is built, which in a worker is the `init` message's task and often its slowest.
    // Added whether or not a watcher is loaded (`watchSlowTasks`): a set's add, which is all a production build pays.
    const heard = (task: SlowTask): void => this.publishSlowTask(task);
    slowTaskWatching.listeners.add(heard);
    this.stopSlowTasks = () => slowTaskWatching.listeners.delete(heard);
    // A picture in a report is named by the component that rendered it; a node of another runtime on the thread
    // has no host here and keeps its id.
    slowTaskWatching.namer = node => this.ownersOf(node)[0]?.name;
    this.buildRoot(options.root);
    this.input = this.createInput();
    this.services.get(InspectionService).attach({
      // A page scroll's content box is the builder's, not the application's: hits go past it, as in the tree.
      nodesAt: (x, y, options) => this.hitTester.hitStack(x, y, options).filter(each => !isImplicitNode(each)),
      inspect: node => this.inspectNode(node),
      explain: node => this.engine.explain(node),
      box: node => {
        const box = this.engine.visibleBox(node);
        return { x: box.x, y: box.y, width: box.width, height: box.height };
      },
      screenBox: node => {
        const box = this.engine.screenBox(node);
        return { x: box.x, y: box.y, width: box.width, height: box.height };
      },
      // As the renderer lays them out (its content box, the same measurer), in the node's own box.
      textLines: node => {
        const record = this.engine.recordFor(node);
        const paint = paintStateOf(node);
        if (record === undefined || paint.text === undefined) {
          return [];
        }
        const content = {
          x: record.paddingLeft - record.scrollX,
          y: record.paddingTop - record.scrollY,
          width: Math.max(0, record.width - record.paddingLeft - record.paddingRight),
          height: Math.max(0, record.height - record.paddingTop - record.paddingBottom)
        };
        return layoutTextLines(content, paint, this.textMeasurer).map(line => ({
          text: line.text,
          x: line.x,
          y: line.y,
          width: line.width,
          height: line.height
        }));
      },
      preview: (node, property, value) => this.previewProperty(node, property, value),
      endPreview: (node, property) => this.endPreviews(node, property),
      suppliedInputs: anchorId => this.resolver.hostFor(anchorId)?.suppliedInputs(),
      previewInputs: (anchorId, inputs) => this.resolver.hostFor(anchorId)?.previewInputs(inputs),
      startInputs: (anchorId, inputs) => this.resolver.hostFor(anchorId)?.startInputs(inputs),
      // A node this frame removed is a stale press, as a stale id is the mirror's.
      act: (node, action, value) =>
        this.graph.getNode(node.id) === node && this.actOn(node, value === undefined ? { action } : { action, value }),
      pointer: (phase, x, y) => {
        const pointer = this.input.pointer;
        if (phase === 'down') {
          this.pointerHeld = true;
          pointer.pointerDown(x, y, 1);
        } else if (phase === 'move') {
          pointer.pointerMove(x, y, this.pointerHeld ? 1 : 0);
        } else {
          this.pointerHeld = false;
          pointer.pointerUp(x, y, 0);
        }
      },
      picture: node => this.renderer.pictureOf?.(node) ?? null,
      takeLiftRefusals: () => this.renderer.takeLiftRefusals?.() ?? {},
      capture: (node, scale) => {
        if (this.graph.getNode(node.id) !== node) {
          return Promise.resolve('That node is no longer on the screen.');
        }
        const box = this.engine.drawnBox(node);
        return this.capture({ x: box.x, y: box.y, width: box.width, height: box.height }, scale);
      }
    });
    this.services.get(FocusService).setManager(this.input.focus);
    this.services.get(EditingService).setController(this.input.editing);
    this.services.get(EditingService).setSelection(this.input.selection, this.services.get(ShellService));
    this.services.get(ScrollService).setScroller((node, padding) => this.scrollIntoView(node, padding));
    this.services.get(ScrollService).setHolder(held => {
      this.holds.add(held);
      return () => {
        this.holds.delete(held);
      };
    });
    // Keyboard navigation must keep the focused control visible — but
    // only keyboard navigation. A click has already shown the person
    // where they are, and revealing what they just pressed scrolls the
    // page out from under a pointer that is still resting on it: a
    // half-visible 562px card jumped 511px up the screen on the press,
    // before the transition it started had drawn a frame. A browser
    // draws the same line, and for the same reason. Focus from code that
    // asked for `preventScroll` is left where it is, as in a browser.
    this.input.focus.onFocusChange((node, source, options) => {
      if (node !== null && source !== 'pointer' && options.preventScroll !== true) {
        this.scrollIntoView(node);
      }
    });

    if (options.width !== undefined && options.height !== undefined) {
      this.resize(options.width, options.height, options.dpr);
    }
  }

  /**
   * Aligns patch delivery from worker-owned channels to the frame.
   *
   * Without this a burst of patches rebuilds the bound subtree once per
   * patch, even though only the final state is ever drawn.
   */
  deferPatchesFrom(sources: readonly PatchSource[]): void {
    this.replicas = sources;
    for (const source of sources) {
      source.deferPatches(() => {
        this.scheduler.notifyDirty();
        if (now() - this.lastDiscreteInput < ANSWER_WINDOW_MS) {
          this.drawEarly();
        }
      });
    }
  }

  /** Starts the frame scheduler. */
  start(): void {
    this.started = true;
    this.scheduler.start();
  }

  /** The backend drawing frames, or `pending` while WebGPU initialises. */
  get rendererBackend(): RendererBackend | 'pending' {
    return this.rendererState;
  }

  /**
   * Receives renderer errors — GPU validation failures, device loss —
   * that would otherwise only reach the console of whichever thread
   * renders. Without a listener they are logged.
   */
  onRendererError(listener: ((message: string) => void) | null): void {
    this.rendererErrorListener = listener;
  }

  /**
   * Receives exceptions thrown by the application's own event
   * listeners — an `onClick` that throws.
   *
   * The dispatcher catches those so that one broken listener cannot
   * stop an event reaching the rest of the tree, which means nothing
   * outside it can see them. Without this hook they are logged to the
   * console of whichever thread dispatched, and in the worker
   * configuration that console is not the page's.
   */
  /**
   * Told when a frame throws, with the clock still running.
   *
   * Separate from `onListenerError` because the two are different
   * failures: a listener that throws has broken one interaction, and
   * a frame that throws has broken the thing that draws. It is
   * reported rather than fatal — see the scheduler — so somebody has
   * to be able to hear it.
   */
  onFrameError(listener: ((message: string, stack?: string) => void) | null): void {
    this.frameErrorListener = listener;
  }

  private reportFrameError(error: unknown): void {
    // What it drew before it threw is on screen, and was all the frame
    // collected: nothing is left dirty to draw it whole again. One frame
    // is asked for, and one only, so a frame that throws every time is
    // not drawn again and again at the display's rate.
    if (this.framesFailed++ === 0) {
      this.requestRepaint();
    }
    const message = error instanceof Error ? error.message : String(error);
    const stack = error instanceof Error ? error.stack : undefined;
    if (this.frameErrorListener !== null) {
      this.frameErrorListener(message, stack);
      return;
    }
    // eslint-disable-next-line no-console
    console.error('A Gesso frame threw. The frame was abandoned and the clock kept running.', error);
  }

  onListenerError(listener: ((message: string, stack?: string) => void) | null): void {
    this.dispatcher.onListenerError(
      listener === null
        ? null
        : (error, node, type) => {
            const message = error instanceof Error ? error.message : String(error);
            listener(
              `${message} (listener: ${type} on ${this.pathOf(node)})`,
              error instanceof Error ? error.stack : undefined
            );
          }
    );
  }

  /**
   * Receives what failed to build: a stream bound to a property or to a
   * node's children that threw, a screen whose component threw as the
   * router showed it, a modifier that threw.
   *
   * Each is caught where it is, so the rest of the screen goes on, and
   * what the part last showed stays. That makes it the quietest of the
   * failures: a route that never opens looks like a button that does
   * nothing. The console is told as well, as it always was.
   *
   * The first tree is built in the constructor, before anybody can call
   * this, so what failed there is kept and told to the first listener.
   */
  onBuildError(listener: ((message: string, stack?: string) => void) | null): void {
    this.buildErrorListener = listener;
    if (listener !== null) {
      for (const failure of this.unheardBuildFailures.splice(0)) {
        this.reportBuildFailure(failure);
      }
    }
  }

  private reportBuildFailure(failure: UiBuildFailure): void {
    if (this.buildErrorListener === null) {
      if (this.unheardBuildFailures.length < UNHEARD_BUILD_FAILURES) {
        this.unheardBuildFailures.push(failure);
      }
      return;
    }
    const { error, node, nodeId, part } = failure;
    this.buildErrorListener(
      `${error instanceof Error ? error.message : String(error)} (${part} on ${node === undefined ? nodeId : this.pathOf(node)})`,
      error instanceof Error ? error.stack : undefined
    );
  }

  private reportRendererError(message: string): void {
    if (this.rendererErrorListener !== null) {
      this.rendererErrorListener(message);
      return;
    }
    // eslint-disable-next-line no-console
    console.error(message);
  }

  /**
   * Replaces a WebGPU renderer that could not start, or lost its
   * device, with Canvas2D on the same canvas. The WebGPU path does not
   * touch the canvas until it has a device, so the 2D context is free.
   */
  private fallBackToCanvas2D(failed: UiRenderer): void {
    if (this.disposed || this.renderer !== failed) {
      return;
    }
    failed.dispose();
    this.canvasSurface = createCanvasSurface(this.canvas, { opaque: this.opaqueCanvas, onCpu: this.drawOnCpu });
    this.renderer = new Canvas2DRenderer({ surface: this.canvasSurface });
    this.rendererState = 'canvas2d';
    this.renderer.resize(this.width, this.height, this.pixelRatio);
    this.requestRepaint();
  }

  /**
   * Asks for a new device for a renderer whose device was lost.
   *
   * Not a fall back to Canvas2D, which is what this once did: the
   * canvas already holds a WebGPU context, `getContext('2d')` on it
   * answers null, and the fallback threw on every frame from then on.
   * One request at a time; a failed one is reported, and the next frame
   * asks again.
   */
  private recoverWebGPU(renderer: WebGPURenderer): void {
    if (this.webgpuRecovery !== null) {
      return;
    }
    this.webgpuRecovery = renderer
      .recover()
      .then(() => {
        if (this.renderer === renderer) {
          renderer.resize(this.width, this.height, this.pixelRatio);
          this.requestRepaint();
        }
      })
      .catch((error: unknown) => {
        this.reportRendererError(`WebGPU could not get a new device: ${String(error)}`);
      })
      .finally(() => {
        this.webgpuRecovery = null;
      });
  }

  /**
   * The browser threw the canvas's pixels away and has handed it back
   * empty. Chrome does this to a canvas in a tab left hidden long
   * enough to be asked for its memory back, and to every canvas when
   * the GPU process restarts — which is what a Mac waking from sleep
   * often does. Nothing in the tree changed, so nothing is dirty and
   * no frame would ever come: the app sat there as a blank rectangle
   * until something happened to repaint it. Any layer the renderer
   * keeps was emptied with it, and reports itself as healthy again.
   */
  private surfaceRestored(): void {
    this.renderer.surfaceRestored?.();
    this.requestRepaint();
  }

  private requestRepaint(): void {
    if (this.root !== undefined) {
      this.graph.markDirty(this.root, DirtyFlags.Paint);
    }
  }

  /**
   * A declared font face finished loading (or failed, which changes
   * nothing but is not worth telling apart here). Every width measured
   * so far was measured in the fallback, so the measurer's cache, the
   * renderer's glyphs and the engine's sizes are all dropped, and the
   * whole tree is laid out and painted again in the face that was
   * meant. Text moves at most once per face, as with `font-display:
   * swap`.
   */
  private fontsChanged(): void {
    this.textMeasurer.invalidate?.();
    this.renderer.fontsChanged?.();
    this.engine.invalidateMeasurements();
    if (this.root !== undefined) {
      this.graph.markDirty(this.root, DirtyFlags.SubtreeLayout | DirtyFlags.Paint);
    }
  }

  /** @internal The interface is drawn at another UI scale: the views the page scrolls are told it (`ScrollSurfaces`). */
  uiRescaled(): void {
    this.scrollSurfaces.uiRescaled();
  }

  /**
   * Resizes the surface and schedules a repaint.
   *
   * Zero-sized reports are ignored. A hidden or detached host delivers
   * 0x0, and a zero logical size makes the renderer's cull rectangle
   * empty, which discards every node.
   */
  resize(width: number, height: number, dpr?: number): void {
    if (!(width > 0) || !(height > 0)) {
      return;
    }
    if (dpr !== undefined) {
      this.pixelRatio = dpr;
      this.services.get(MediaService).setPixelRatio(dpr);
    }
    this.width = width;
    this.height = height;
    this.viewportSize.report(width, height);
    this.renderer.resize(width, height, this.pixelRatio);
    this.constraints = Constraints.loose(width, height);
    if (this.root === undefined) {
      return;
    }
    if (this.laidOutOnce || this.layoutOnFirstFrame) {
      // Marked, not laid out here. `engine.layout()` is the *mount*
      // path: it retires every record and hands each one back through
      // `LayoutRecord.reset()`, which restores `measureDirty` and
      // clears `lastConstraints` — so it discards the measure memo for
      // the whole tree and pays a cold pass. A resize does not change
      // the tree, and the memo is exactly what makes the new size
      // cheap: the frame below reaches `fullLayout` through
      // `markLayoutDirty`, which dirties the root and nothing beneath
      // it, so a subtree whose constraints came out unchanged returns
      // at the memo instead of measuring again.
      //
      // On the benchmark list (5,001 nodes) that is 28.5 ms and 11,001
      // nodes measured, against 1.8 ms and *one* node measured for a
      // height-only drag. A width drag still re-measures what genuinely
      // re-wraps; it does not re-measure everything else as well.
      //
      // A runtime told to lay out on its first frame comes here for its
      // first size too: that frame lays the tree out from the mark.
      this.graph.markDirty(this.root, DirtyFlags.Layout | DirtyFlags.Paint);
    } else {
      // The first size the runtime is given, before any frame has run.
      // The mount path is the right one exactly once: there is no memo
      // to preserve, and a host that resizes before `start()` must
      // still end with a laid-out tree, since nothing else will lay one
      // out until the scheduler runs.
      this.laidOutOnce = true;
      this.engine.layout(this.root, this.constraints);
      this.mountLaidOutAt = this.graph.layoutMarks;
      // Resizing the backing store clears whatever was drawn, and
      // layout marks nothing dirty on its own, so without this the
      // canvas stays blank until some unrelated change happens to
      // schedule a frame.
      this.graph.markDirty(this.root, DirtyFlags.Paint);
    }
    // Drawn here, in the task that cleared the surface, rather than on
    // the next tick: a cleared canvas is committed to the compositor at
    // the end of this task, so a deferred repaint shows one blank frame
    // per resize notification, which reads as flicker while dragging.
    // Before start() there is nothing on screen to protect, and the
    // host has not wired its frame listeners yet.
    if (this.started) {
      this.scheduler.flush(now());
    }
  }

  /**
   * Receives per-frame timings. Used to report metrics across a
   * worker boundary, and by tests asserting frames actually ran.
   */
  onFrame(listener: ((metrics: FrameMetrics) => void) | null): void {
    this.frameListener = listener;
  }

  /**
   * Reports when the shell received the input just routed, so the
   * frame answering it can say how long it waited.
   *
   * Called by the host *after* handing the event to the input
   * controllers, because whether a frame is now pending is the test
   * for whether the input caused any work at all. A host that does not
   * call this leaves `FrameMetrics.inputLatencyMs` null, which is why
   * it is a separate call rather than a parameter on every input
   * method: measurement must not be a condition of routing an event.
   */
  noteInput(at: number | undefined): void {
    this.inputLatency.mark(at, this.scheduler.framePending);
  }

  /**
   * Draws the frame a discrete input armed (a key, a character typed, a
   * paste, a press) as soon as the input has been routed, rather than at
   * the next refresh.
   *
   * Waiting for the refresh is what typing cost. With keys at random
   * points in the frame, a key waited half a refresh on average and
   * nearly a whole one at worst before its frame began, so keystroke to
   * frame was p50 12.5 ms and p95 20.7 ms for about 5 ms of work:
   * a quarter of all keys over a frame at 60 Hz. A frame drawn in its
   * own task is committed when the task ends, and shown at the next
   * refresh the compositor has not yet taken, which is never later than
   * the frame the refresh would have drawn.
   *
   * It runs in a task of its own, a zero timer, not in the input's: a
   * key arrives as `keyDown` and then `beforeInput`, two messages posted
   * together, and one frame for both is the point. Continuous input
   * (pointer moves, the wheel) is left to the refresh, which already
   * coalesces it. Two guards keep it from costing more than it saves:
   * nothing early while the last frame took more than half a refresh,
   * when a second frame in the same refresh would take time the next
   * one needs; and no early frame within `EARLY_FRAME_GAP_MS` of the
   * last, so a burst of keys is still one frame per refresh or so.
   *
   * The answer to an input often comes later, from another thread: quick
   * open's results, a completion list. A channel's patch that arrives
   * within `ANSWER_WINDOW_MS` of a discrete input is drawn early the same
   * way (see `deferPatchesFrom`), so the answer does not wait for a
   * refresh either.
   */
  answerInput(): void {
    this.lastDiscreteInput = now();
    this.drawEarly();
  }

  /**
   * A step of the wheel, or of a trackpad's two fingers or its pinch,
   * held until the frame and added to the others that arrive before it.
   *
   * A trackpad sends a step on every refresh, and a handler that takes
   * longer than a refresh over one (a design tool's board zoomed over
   * hundreds of frames, each of whose names it scales) fell behind for
   * good: each step waited for the one before it, the frame waited for
   * them all, and a pinch drew nothing until the fingers stopped, then
   * jumped. Held, the steps that queue while the handler runs are one
   * step at the next frame, so the handler runs once a frame however
   * many arrive, and what it draws follows the fingers a frame at a
   * time. A step with other modifiers or in another unit is not added
   * to the held one but follows it, and any other input lets the held
   * step go first (`releaseWheel`), so nothing is answered out of order.
   */
  wheel(...step: Parameters<UiWheelController['wheel']>): void {
    const held = this.heldWheel;
    if (held !== null && !sameWheel(held, step)) {
      this.releaseWheel();
    }
    if (this.heldWheel === null) {
      this.heldWheel = step;
      this.scheduler.wake();
      return;
    }
    const [, , deltaX, deltaY, modifiers, deltaMode, wheelDeltaY] = this.heldWheel;
    const [x, y, moreX, moreY, , , moreWheelY, at] = step;
    const legacy = wheelDeltaY === undefined || moreWheelY === undefined ? moreWheelY : wheelDeltaY + moreWheelY;
    this.heldWheel = [x, y, deltaX + moreX, deltaY + moreY, modifiers, deltaMode, legacy, at];
  }

  /** Hands the held wheel step to the input now, before what follows it; see `wheel`. */
  releaseWheel(): void {
    const held = this.heldWheel;
    if (held === null) {
      return;
    }
    this.heldWheel = null;
    this.input.wheel.wheel(...held);
  }

  /**
   * Draws the frame an assistive technology's scroll is waiting for, if
   * one is, before a press.
   *
   * A person presses what they see, which is the last frame. A reader
   * that presses by pointer goes by the page's elements, and those were
   * scrolled at once: pressed before the frame, the app had what used to
   * be there under the pointer.
   */
  drawReaderScroll(): void {
    if (this.readerScrolled && this.scheduler.framePending) {
      this.scheduler.flush(now());
    }
  }

  /** Draws the pending frame in a task of its own, if the guards in `answerInput` allow. */
  private drawEarly(): void {
    if (!this.started || !this.visible || this.earlyFrame !== null || !this.scheduler.framePending) {
      return;
    }
    if (this.lastFrameMs > EARLY_FRAME_MAX_MS || now() - this.lastEarlyFrame < EARLY_FRAME_GAP_MS) {
      return;
    }
    this.earlyFrame = setTimeout(() => {
      this.earlyFrame = null;
      if (!this.started || !this.scheduler.framePending) {
        return;
      }
      this.lastEarlyFrame = now();
      this.scheduler.flush(now());
    }, 0);
  }

  /**
   * Turns the layout inspector on or off. While on, every frame paints
   * the hovered node's boxes and the measure heatmap over the scene, and
   * the inspect listener receives the hovered node's explanation.
   */
  setInspectorEnabled(enabled: boolean): void {
    if (this.inspector.isEnabled === enabled) {
      return;
    }
    this.inspector.setEnabled(enabled);
    if (enabled) {
      this.inspector.setHovered(this.input.pointer.hoveredNode);
    }
    // Always sent, so a listener learns the toggle even when the
    // report happens to match (null before and after).
    const report = this.hoveredReport();
    this.lastInspection = report?.explanation ?? null;
    this.inspectListener?.(report);
    this.devtoolsListener?.({ kind: 'hover', report });
    if (this.root !== undefined) {
      this.graph.markDirty(this.root, DirtyFlags.Paint);
    }
  }

  /**
   * Receives a report on the hovered node whenever it changes while the
   * inspector is on, and null when nothing is hovered or the inspector
   * is turned off.
   *
   * The report carries `explanation`, which is what this used to send
   * on its own. It is plain data so that the worker configuration can
   * post it to a shell that has no access to the tree.
   */
  onInspect(listener: ((report: UiNodeReport | null) => void) | null): void {
    this.inspectListener = listener;
  }

  /**
   * Receives what a devtools panel asked for and what it is watching:
   * tree snapshots, node reports, and nothing else from here (console
   * entries are added by whoever owns the worker global).
   *
   * One listener, like the others on this class: the host forwards
   * events to its shell, and the shell fans them out.
   */
  onDevtools(listener: ((event: DevtoolsEvent) => void) | null): void {
    this.devtoolsListener = listener;
  }

  /**
   * Answers a devtools panel (`DevtoolsProtocol.ts`).
   *
   * `console` is not handled here: the runtime does not own the
   * worker's global, and in the same-thread configuration there is
   * nothing to forward. The host that owns the global handles it
   * before the request gets this far.
   */
  handleDevtools(request: DevtoolsRequest): void {
    switch (request.kind) {
      case 'tree':
        this.sendTree();
        break;
      case 'watchTree':
        this.watchingTree = request.enabled;
        if (request.enabled) {
          this.sendTree();
        }
        break;
      case 'inspect':
        this.devtoolsListener?.({ kind: 'report', id: request.id, report: this.inspectNodeById(request.id) });
        break;
      case 'select':
        this.selectedId = request.id;
        this.lastSelectedReport = null;
        if (request.id !== null) {
          this.sendSelectedReport();
        }
        break;
      case 'highlight':
        this.setHighlightedNode(request.id);
        break;
      case 'watchFrames':
        this.watchingFrames = request.enabled;
        break;
      case 'inspector':
        this.setInspectorEnabled(request.enabled);
        break;
      case 'setProp':
        this.writeInspectedProperty(request.id, request.name, request.value);
        break;
      case 'marks':
        setPerformanceMarks(request.enabled);
        break;
      case 'console':
        break;
    }
  }

  /**
   * Writes a property from a panel, on a node named by id.
   *
   * Through the same call the builder makes, so the write is an
   * ordinary one: a declared transition animates towards it, the
   * override cascade decides whether a modifier is already writing
   * this property, the equality check drops a write that changes
   * nothing, and the registry says what the property invalidates. A
   * panel that reached into the node's own map instead would produce a
   * value the cascade does not know about and a screen that does not
   * redraw.
   *
   * `null` removes the property rather than writing null, which is how
   * an inherited value is put back; that one goes past the cascade,
   * because there is no value to cascade.
   *
   * The selected node's report is re-sent by the frame this dirties,
   * so nothing is echoed from here.
   */
  private writeInspectedProperty(id: string, name: string, value: unknown): void {
    const node = this.graph.getNode(id);
    if (node === undefined) {
      return;
    }
    const effects = propertyEffects(name);
    if (value === null) {
      this.graph.applyResolvedProperty(node, name, false, undefined, effects);
      return;
    }
    this.graph.updateNodeProperty(node, name, value, effects);
  }

  /**
   * The tree as a panel lists it, from the application's root.
   *
   * The runtime's own layout root and the overlay layer beside the app
   * root are left out: neither is something the application wrote,
   * and the layout root is exactly the node `beneathAtPointer` also
   * hides for being nobody's intent. So is a page scroll's content box,
   * which the builder made (`isImplicitNode`).
   */
  snapshotTree(): UiTreeSnapshot {
    const root = this.debugRoot();
    let count = 0;
    const visit = (node: UiNode): UiTreeNode => {
      count++;
      // A page scroll's content box is left out, its children listed under the view, as they were written.
      const children = shownChildren(node).map(visit);
      const host = this.resolver.hostFor(node.id);
      const text = treeText(node.getProperty('text'));
      // Counted per node and added up by the panel towards the nearest
      // component anchor, because the tree is what knows which
      // component a node belongs to and the snapshot is already being
      // walked.
      const subscriptions = this.graph.subscriptionsForNode(node);
      return {
        id: node.id,
        type: node.type,
        ...(host === undefined ? {} : { component: getComponentMetadata(host.component).tag }),
        ...(text === undefined ? {} : { text }),
        ...(subscriptions === 0 ? {} : { subscriptions }),
        children
      };
    };
    return { root: visit(root), nodes: count, subscriptions: this.graph.subscriptionCount };
  }

  /**
   * Sends a snapshot, and remembers the subscription count that went
   * with it.
   *
   * Every route to a snapshot goes through here, so the count a later
   * frame compares against is the one a panel was last told, whichever
   * request produced it.
   */
  private sendTree(): void {
    const tree = this.snapshotTree();
    this.lastSubscriptions = tree.subscriptions;
    this.devtoolsListener?.({ kind: 'tree', tree });
  }

  /**
   * The theme a node sees, by id, or with none named the theme the
   * application's outermost content sees: from the application's root,
   * down through every node with exactly one child, which passes the
   * wrappers an application usually puts its theme on. Undefined before
   * the root is built, or for an id the tree does not hold.
   */
  themeAt(id?: string): UiTheme | undefined {
    const node = id === undefined ? this.contentNode() : this.graph.getNode(id);
    if (node === undefined) {
      return undefined;
    }
    return (node.environment ?? this.graph.buildNodeEnvironment(node)).get(UiEnvironmentKeys.theme);
  }

  /** The motion vocabulary in force at a node, as `themeAt` finds the theme. */
  motionAt(id?: string): UiMotion | undefined {
    const node = id === undefined ? this.contentNode() : this.graph.getNode(id);
    if (node === undefined) {
      return undefined;
    }
    return (node.environment ?? this.graph.buildNodeEnvironment(node)).get(UiEnvironmentKeys.motion);
  }

  /**
   * The application's outermost content: its root, and down through
   * every node with exactly one child, past the wrappers an application
   * usually puts its theme on. What something drawn over the whole app,
   * a question to the person, takes its theme from. Undefined before the
   * root is built.
   */
  contentNode(): UiNode | undefined {
    let node = this.appRoot;
    while (node !== undefined && node.firstChild !== null && node.firstChild === node.lastChild) {
      node = node.firstChild;
    }
    return node;
  }

  /**
   * The approval an AI agent needs before it acts on a control, by
   * semantics record id: the nearest `agentConfirm` on the node or an
   * ancestor, or undefined when none asks. A link's record inside a
   * paragraph is looked up from the paragraph.
   */
  agentConfirmAt(id: string): string | true | undefined {
    let node: UiNode | null | undefined =
      this.graph.getNode(id) ?? this.graph.getNode(id.split(TEXT_RUN_ID_SEPARATOR)[0]);
    for (; node !== null && node !== undefined; node = node.parent) {
      const asks = node.properties.get('agentConfirm') as string | boolean | undefined;
      if (asks === false) return undefined;
      if (asks === true || (typeof asks === 'string' && asks.trim() !== '')) return asks;
    }
    return undefined;
  }

  /**
   * Where the modal record `id` holds the screen for an agent reading it
   * (`UiHost.modalBound`): a test of whether another record is inside the
   * same `OverlayScope`, which its focus trap is bounded by too, or null
   * when it is in none and holds the whole window.
   */
  modalBound(id: string): ((id: string) => boolean) | null {
    let bound: UiNode | null = null;
    for (let node = this.graph.getNode(id)?.parent ?? null; node !== null; node = node.parent) {
      if (isFocusBound(node)) {
        bound = node;
        break;
      }
    }
    if (bound === null) {
      return null;
    }
    const inside = bound;
    return other => {
      for (
        let node: UiNode | null | undefined =
          this.graph.getNode(other) ?? this.graph.getNode(other.split(TEXT_RUN_ID_SEPARATOR)[0]);
        node !== null && node !== undefined;
        node = node.parent
      ) {
        if (node === inside) return true;
      }
      return false;
    };
  }

  /**
   * Whether the node behind record `id` is inside the node `ancestor`
   * (`UiHost.within`), through nodes with no record of their own.
   */
  within(id: string, ancestor: string): boolean {
    const inside = this.graph.getNode(ancestor);
    if (inside === undefined) return false;
    for (
      let node: UiNode | null | undefined =
        this.graph.getNode(id) ?? this.graph.getNode(id.split(TEXT_RUN_ID_SEPARATOR)[0]);
      node !== null && node !== undefined;
      node = node.parent
    ) {
      if (node === inside) return true;
    }
    return false;
  }

  /**
   * The window as last drawn, as a PNG: all of it, a region of it, or the
   * box of the node behind a semantics record, in logical pixels. Drawn
   * at `scale` (default 1; at most the screen's own density). Only a
   * Canvas2D canvas can be read back; on WebGPU, or a canvas with no
   * `convertToBlob`, this answers why not, as text.
   */
  async capture(
    area:
      | { readonly x: number; readonly y: number; readonly width: number; readonly height: number }
      | { readonly id: string }
      | undefined,
    scale = 1,
    under: UnderlayCapture | undefined = this.underlayCapture
  ): Promise<
    { png: Uint8Array; x: number; y: number; width: number; height: number; scale: number; note?: string } | string
  > {
    if (this.rendererState !== 'canvas2d') {
      return 'The window is drawn with WebGPU, whose pixels are not read back.';
    }
    const canvas = this.canvas as CanvasHost & { convertToBlob?: unknown };
    if (
      typeof canvas.convertToBlob !== 'function' ||
      typeof createImageBitmap !== 'function' ||
      typeof OffscreenCanvas === 'undefined'
    ) {
      return 'This canvas cannot be read back.';
    }
    let box = { x: 0, y: 0, width: this.width, height: this.height };
    if (area !== undefined && 'id' in area) {
      const node = this.graph.getNode(area.id) ?? this.graph.getNode(area.id.split(TEXT_RUN_ID_SEPARATOR)[0]!);
      if (node === undefined) {
        return `Nothing on the screen has the id ${area.id}.`;
      }
      box = this.engine.visibleBox(node);
    } else if (area !== undefined) {
      box = { ...area };
    }
    const x = Math.max(0, Math.floor(box.x));
    const y = Math.max(0, Math.floor(box.y));
    const width = Math.min(this.width, Math.ceil(box.x + box.width)) - x;
    const height = Math.min(this.height, Math.ceil(box.y + box.height)) - y;
    if (width <= 0 || height <= 0) {
      return 'That area is outside the window, or empty.';
    }
    const ratio = this.pixelRatio;
    const drawn = Math.min(Math.max(scale, 0.25), ratio);
    const bitmap = await createImageBitmap(
      canvas as unknown as OffscreenCanvas,
      x * ratio,
      y * ratio,
      width * ratio,
      height * ratio
    );
    // What the page draws under this canvas (a board's frames, `SurfaceHost.capture`), read as close in time as can be.
    const below = under === undefined ? null : await under({ x, y, width, height }, drawn).catch(() => null);
    const out = new OffscreenCanvas(Math.round(width * drawn), Math.round(height * drawn));
    const context = out.getContext('2d');
    if (context === null) {
      bitmap.close();
      below?.bitmap?.close();
      return 'This canvas cannot be read back.';
    }
    if (below?.bitmap != null) {
      context.drawImage(below.bitmap, 0, 0, out.width, out.height);
      below.bitmap.close();
    }
    context.drawImage(bitmap, 0, 0, out.width, out.height);
    bitmap.close();
    const blob = await out.convertToBlob({ type: 'image/png' });
    const shot = { png: new Uint8Array(await blob.arrayBuffer()), x, y, width, height, scale: drawn };
    return below?.note === undefined ? shot : { ...shot, note: below.note };
  }

  /**
   * When the running animations next want a frame, in the frame clock's
   * time, or undefined when nothing is running; and that frame is asked
   * for now, ahead of its time.
   *
   * For a caller that drives the frame clock itself and is about to
   * call the screen quiet: `renderFrame`, which ends its wait after a
   * few frames with nothing pending. An entrance delayed by 120 ms asks
   * for its next frame on a real timer, not on that clock, so the
   * picture was taken first, with the entrance not begun and nothing
   * where it was going to be. It jumps its clock to this time instead.
   */
  wakeForNextAnimation(now: number): number | undefined {
    const next = this.animations.nextTickAt(now);
    if (next !== undefined) {
      this.scheduler.wake();
    }
    return next;
  }

  /**
   * Where `capture` reads what the page draws under this canvas: a render
   * worker's page draws a board's frames there (`SurfaceHost.capture`).
   */
  setUnderlayCapture(under: UnderlayCapture | undefined): void {
    this.underlayCapture = under;
  }

  private underlayCapture: UnderlayCapture | undefined = undefined;

  /** Whether the shell last said the window is visible (`setVisible`). A hidden one draws no frames. */
  isVisible(): boolean {
    return this.visible;
  }

  /**
   * `InspectionService.preview`: a write over the node's own value, as
   * a modifier's is, from a source of its own placed after every
   * modifier, so it wins and ending it restores what was under it.
   */
  private previewProperty(node: UiNode, property: string, value: unknown): void {
    const previewed = this.previewed.get(node) ?? new Set<string>();
    previewed.add(property);
    this.previewed.set(node, previewed);
    writeOverrideProperty(
      this.graph,
      node,
      property,
      { source: PREVIEW, name: 'preview', order: Number.MAX_SAFE_INTEGER, value, snap: true },
      propertyEffects(property)
    );
  }

  private endPreviews(node: UiNode, property?: string): void {
    const previewed = this.previewed.get(node);
    if (previewed === undefined) {
      return;
    }
    for (const name of property === undefined ? [...previewed] : [property]) {
      if (previewed.delete(name)) {
        clearOverrideProperty(this.graph, node, name, PREVIEW, propertyEffects(name));
      }
    }
    if (previewed.size === 0) {
      this.previewed.delete(node);
    }
  }

  /** `inspectNode` for a node named by id, or null when the tree has no such node. */
  inspectNodeById(id: string): UiNodeReport | null {
    const node = this.graph.getNode(id);
    return node === undefined ? null : this.inspectNode(node);
  }

  /**
   * Outlines a node on the canvas for a panel that picked it from the
   * tree, or clears the outline with null. An id the tree does not
   * have clears it too, since there is nothing to point at.
   */
  setHighlightedNode(id: string | null): void {
    const node = id === null ? undefined : this.graph.getNode(id);
    if (this.inspector.setHighlighted(node ?? null) && this.root !== undefined) {
      this.graph.markDirty(this.root, DirtyFlags.Paint);
    }
  }

  /**
   * Receives the cursor the hovered node asks for (`cursor: 'pointer'`
   * on it or an ancestor) whenever it changes, and null when nothing
   * under the pointer sets one. The shell applies it to the canvas —
   * the runtime has no DOM, in a worker least of all.
   */
  onCursor(listener: ((cursor: string | null) => void) | null): void {
    this.cursorListener = listener;
  }

  /** The cursor currently reported to the shell; null is the default arrow. */
  get cursor(): string | null {
    return this.lastCursor;
  }

  /**
   * Receives which way the runtime could scroll under the pointer,
   * whenever that changes.
   *
   * This exists because `preventDefault()` is a synchronous decision
   * and this runtime may be a worker message away from the DOM event
   * that needs it. A shell that swallows every wheel makes the canvas
   * a scroll trap in the page around it; one that swallows none lets
   * a scroll happen twice. Neither is a guess it can make locally, so
   * the answer is pushed ahead of the event and read from a cache
   * when one arrives — at worst one frame stale, which is the same
   * trade a browser makes to scroll off the main thread.
   */
  onScrollability(listener: ((scrollability: UiScrollability, scrollsAnything: boolean) => void) | null): void {
    this.scrollabilityListener = listener;
  }

  /** Which way the pointer's scroll chain can currently move. */
  get scrollability(): UiScrollability {
    return this.lastScrollability;
  }

  /**
   * Receives the keys that scroll a page (`SCROLLING_KEYS`) that the
   * application will use at its current focus, whenever that set
   * changes.
   *
   * The same problem `onScrollability` answers for the wheel: a shell a
   * worker message away cannot wait to hear whether Down was used, and
   * the browser scrolls the page around the canvas as its default. A
   * key is claimed when a handler from the focused node up is marked
   * with it (every `keymap` is), when a role on that path owns it (a
   * menu, a list, a grid, a slider), or when the keyboard's own scroller
   * would move a pane with it. The shell cancels those and leaves the
   * rest to the page. At worst one frame stale.
   */
  onClaimedKeys(listener: ((keys: readonly string[]) => void) | null): void {
    this.claimedKeysListener = listener;
    this.lastClaimedKeys = null;
    if (listener !== null) {
      this.sendClaimedKeys();
    }
  }

  /**
   * Lets Tab leave the application at either end of its tab order:
   * past the last stop, or before the first, focus is dropped and the
   * listener hears which way it went. Null, the default, wraps, which is
   * right for an application that is the whole page. See
   * `UiFocusManager.edgeExit`.
   */
  onTabExit(listener: ((direction: 1 | -1) => void) | null): void {
    this.focusManager.edgeExit = listener;
  }

  /** The scrolling keys the application will use at its current focus. */
  claimedKeys(): string[] {
    const focused = this.focusManager.focusedNode;
    const claimed = keysClaimedOnPath(
      focused ?? this.appRoot ?? null,
      node => this.graph.getEventBindingForType(node, UiEventType.KeyDown)?.listener
    );
    const scroller = this.keyScroller;
    if (scroller !== null) {
      for (const key of SCROLLING_KEYS) {
        if (claimed.has(key)) {
          continue;
        }
        // Space pages down, and up with Shift: claimed when either moves.
        const plain = { shift: false, ctrl: false, alt: false, meta: false };
        if (
          scroller.wouldScroll(focused, key, plain) ||
          (key === ' ' && scroller.wouldScroll(focused, key, { ...plain, shift: true }))
        ) {
          claimed.add(key);
        }
      }
    }
    return SCROLLING_KEYS.filter(key => claimed.has(key));
  }

  /** Hands the listener the claimed keys, when they changed. */
  private sendClaimedKeys(): void {
    if (this.claimedKeysListener === null) {
      return;
    }
    const keys = this.claimedKeys();
    const joined = keys.join('\n');
    if (joined === this.lastClaimedKeys) {
      return;
    }
    this.lastClaimedKeys = joined;
    this.claimedKeysListener(keys);
  }

  /**
   * Receives the focused editable's text, selection and caret box after
   * any frame that changed them, and null when no editable has focus.
   * The shell's editing proxy mirrors it; see `EditingProxy`.
   */
  onEditingState(listener: ((state: EditingState | null) => void) | null): void {
    this.editingListener = listener;
  }

  /**
   * Receives the text a drag over static text has selected, after any
   * frame that changed it, and an empty string when nothing is selected.
   *
   * The browser's `copy` event (the Edit menu, the page's own Cmd+C)
   * has to be answered on the main thread in the same task, and the
   * selection lives here. The shell keeps this string for that event.
   */
  onSelectionText(listener: ((text: string) => void) | null): void {
    this.selectionTextListener = listener;
    this.lastSelectionText = '';
    this.lastSelectionRevision = 0;
  }

  /**
   * Receives each frame's change to the DOM islands, for the shell's
   * island host. Without a listener nothing is collected, and an
   * `Island` is a box with nothing over it, which is what a headless
   * runtime should draw.
   */
  onIslands(listener: ((update: IslandUpdate) => void) | null): void {
    this.islandListener = listener;
    if (listener !== null) {
      this.requestRepaint();
    }
  }

  /**
   * Receives what changed for the page's surfaces (see the \`surface\`
   * property) after each frame and each turn between frames, with the
   * bitmaps to transfer.
   */
  onSurfaces(listener: ((update: SurfaceRuntimeUpdate) => void) | null): void {
    const shown = listener !== null;
    if (shown !== (this.surfaceListener !== null)) {
      // Whether there are surfaces at all follows (\`ScrollSurfaces.sync\`): on the next frame.
      this.requestRepaint();
    }
    this.surfaceListener = listener;
  }

  private surfaceListener: ((update: SurfaceRuntimeUpdate) => void) | null = null;

  /**
   * Called at the end of each frame drawn, with what it changed for the
   * surfaces (null for nothing), in place of \`onSurfaces\` for that
   * change: for a page that shows the canvas's frames itself, and shows
   * each one with its change (\`init.present\`). What is made for the
   * surfaces between frames still goes to \`onSurfaces\`.
   */
  onPresent(listener: ((update: SurfaceRuntimeUpdate | null, canvasDrawn: boolean) => void) | null): void {
    this.presentListener = listener;
  }

  private presentListener: ((update: SurfaceRuntimeUpdate | null, canvasDrawn: boolean) => void) | null = null;

  /** The page lost its surfaces' layers (a GPU context reset): sent again on the next frame. */
  surfaceReset(): void {
    this.renderer.surfaceReset?.();
    if (this.root !== undefined) {
      this.graph.markDirty(this.root, DirtyFlags.Paint);
    }
  }

  /** The page started or stopped moving a surface's camera; stopped, the surface is painted sharp at its scale. */
  surfaceMoving(id: string, moving: boolean, leads = false): void {
    this.renderer.surfaceMoving?.(id, moving, leads);
    if (!moving && this.root !== undefined) {
      this.graph.markDirty(this.root, DirtyFlags.Paint);
    }
  }

  /** Sends what changed for the surfaces; \`drawn\`, at the end of a frame, to the presenter when there is one. */
  private sendSurfaces(drawn: boolean): void {
    const present = drawn ? this.presentListener : null;
    // A frame that drew nothing on the canvas (a pan, which moves the page's camera and the tiles) leaves its picture.
    const canvasDrawn = this.renderer.canvasDrawn !== false;
    if (this.surfaceListener === null || this.renderer.takeSurfaceUpdate === undefined) {
      present?.(null, canvasDrawn);
      return;
    }
    let update: SurfaceRuntimeUpdate | null = this.renderer.takeSurfaceUpdate(this.engine);
    if (update !== null && update.surfaces.length > 0) {
      this.surfacesShown = true;
    }
    // What the overlays cover, once there is a surface for it to matter
    // to: sent before it, it would wake the page's surfaces for nothing.
    if (this.surfacesShown) {
      const covers = this.services
        .get(IslandService)
        .covers(this.engine, { x: 0, y: 0, width: this.width, height: this.height }, this.scrollSurfaces.nodes());
      const key = covers
        .map(cover => `${cover.x},${cover.y},${cover.width},${cover.height},${cover.spares?.join(',') ?? ''}`)
        .join('|');
      if (key !== this.coversSent) {
        this.coversSent = key;
        update = { ...(update ?? { surfaces: [], layers: [], drops: [], transfer: [] }), covers };
      }
    }
    if (present !== null) {
      present(update, canvasDrawn);
    } else if (update !== null) {
      this.surfaceListener(update);
    }
  }

  /** Whether a surface has been sent: until one has, the overlays' covers are not. */
  private surfacesShown = false;
  /** The covers last sent, as a key. */
  private coversSent = '';

  /** What an island's element did on the shell; see `IslandService.receive`. */
  applyIslandMessage(message: IslandShellMessage): void {
    this.services.get(IslandService).receive(message);
  }

  /**
   * Sends the islands' change for this frame. After layout has settled,
   * because a placement is a box; before paint, because the element
   * reaches the screen through the main thread's next frame, and every
   * millisecond it leaves sooner is one it can catch up.
   */
  private sendIslands(): void {
    const listener = this.islandListener;
    const islands = this.services.get(IslandService);
    if (listener === null || !islands.active) {
      return;
    }
    const update = islands.collect(
      this.engine,
      { x: 0, y: 0, width: this.width, height: this.height },
      this.focusManager.focusedNode
    );
    if (update !== null) {
      listener(update);
    }
  }

  /** The editing state last reported to the shell. */
  get editingState(): EditingState | null {
    return this.lastEditingState;
  }

  /**
   * Receives what components ask of the shell through `ShellService`:
   * clipboard writes and URLs to open. Without a listener they are
   * dropped.
   */
  /** A request for the shell: sent, or held until `onShellRequest` gives it somewhere to go. */
  private toShell(request: ShellRequest): void {
    if (this.shellListener !== null && this.shellListener !== undefined) {
      this.shellListener(request);
    } else if (this.heldShellRequests.length < HELD_SHELL_REQUESTS) {
      this.heldShellRequests.push(request);
    }
  }

  onShellRequest(listener: ((request: ShellRequest) => void) | null): void {
    this.shellListener = listener;
    // What was asked before anyone was listening, handed over now. The
    // root is built in the constructor, so a component that reads a
    // stored preference as it mounts asks before a shell *can* have
    // attached — and a storage or file request is a promise waiting for
    // its answer, which a dropped request never gets.
    if (listener !== null) {
      const held = this.heldShellRequests;
      this.heldShellRequests = [];
      for (const request of held) {
        listener(request);
      }
    }
  }

  /**
   * Receives what components ask of the shell's audio element through
   * `AudioService`. Without a listener they are dropped, and the app
   * plays nothing, which is what a headless runtime should do. The
   * exception is the requests made before the first listener, which it
   * is given as soon as it is installed.
   */
  onAudioRequest(listener: ((request: AudioRequest) => void) | null): void {
    this.audioListener = listener;
    if (listener === null || this.pendingAudio === null) {
      return;
    }
    const pending = this.pendingAudio;
    this.pendingAudio = null;
    for (const request of pending) {
      listener(request);
    }
  }

  /** The shell reports its audio element; passed straight through to `AudioService`. */
  applyAudioSample(sample: AudioSample): void {
    this.services.get(AudioService).applySample(sample);
  }

  /** The platform's media controls acted; passed straight through to `AudioService`. */
  applyAudioAction(action: AudioAction): void {
    this.services.get(AudioService).applyAction(action);
  }

  /**
   * Where typed text comes from. A shell with an editing proxy delivers
   * it through `input.editing.beforeInput` and the composition methods,
   * so printable key presses must not be inserted a second time; with
   * `keys` (the default) they are all there is.
   */
  setTextInputSource(source: 'proxy' | 'keys'): void {
    this.input.editing.textFromKeys = source === 'keys';
  }

  /**
   * The page was hidden or shown. A hidden page stops the caret blink,
   * so a background tab with a focused field schedules no frames.
   *
   * The driver is told as well, and it is the half that matters to
   * what the page looks like: a hidden page goes on painting but runs
   * no animation frames, so anything the driver is holding would be
   * drawn frozen at whatever value it had reached. See
   * `AnimationDriver.setHidden` for why an entrance frozen at its
   * first value is a hole in the page rather than a paused animation.
   */
  /**
   * The shell says the surface entered or left fullscreen.
   *
   * Reported rather than inferred from the request that asked for it,
   * because the person can leave with Escape and a browser can refuse
   * to enter at all; a control that tracked its own last press would
   * then point the wrong way.
   */
  setFullscreen(active: boolean): void {
    this.services.get(ShellService).applyFullscreen(active);
  }

  setVisible(visible: boolean): void {
    this.input.editing.setVisible(visible);
    if (visible === this.visible) {
      return;
    }
    this.visible = visible;
    this.animations.setHidden(!visible);
    if (!visible) {
      return;
    }
    if (!this.started) {
      return;
    }
    // One frame on the way back, whether or not anything is dirty: an
    // animation the driver kept running while hidden is still in it,
    // and `scheduleAnimationTick` only re-arms from inside a frame.
    // And a whole repaint rather than whatever is dirty, because a
    // hidden canvas is the one a browser takes back, and not every
    // engine says so with `contextrestored`.
    // The renderer checks what it kept rather than letting all of it
    // go, where it can: a board's kept pictures cost as much to draw
    // again as its first draw.
    if (this.renderer.surfaceShown === undefined) {
      this.surfaceRestored();
    } else {
      this.renderer.surfaceShown();
      this.requestRepaint();
    }
    this.scheduler.wake();
  }

  /**
   * The person has asked for less motion, or stopped asking.
   *
   * `ShellRequest` is outbound only and nothing carried a preference
   * inbound before this, so honouring reduced motion is plumbing that
   * had to be built rather than a setting that had to be read: the
   * shell has the media query, the runtime has the animations, and in
   * a render worker there is a thread boundary between them. It
   * arrives the way `visibility` does, and lands on the driver, which
   * is the one place every animation passes through.
   *
   * Not an environment key. A theme is scoped because different parts
   * of a screen legitimately look different; a motion preference
   * belongs to the person, not to a region of the tree, and an
   * animation drives a cell, which has no node to resolve a scoped
   * value against.
   */
  setReducedMotion(reduced: boolean): void {
    this.services.get(AnimationService).applyReducedMotion(reduced);
  }

  /**
   * The window's address, as the shell reports it: once at start-up,
   * and again for every back, forward or typed address.
   *
   * Guards run on it — a url the person typed is the navigation a
   * guard exists for — so a refused url is corrected back through the
   * history sink rather than shown.
   */
  setUrl(url: string): void {
    this.services.get(RouterService).applyUrl(url);
  }

  /**
   * The appearance the shell reports: once at start-up, and again
   * whenever the platform's answer or the host's override changes.
   *
   * Passed straight through to `ShellService`, where an application
   * reads it. Nothing here acts on it — unlike `reducedMotion`, which
   * the animation driver consumes, no part of the framework knows what
   * dark should look like.
   */
  setColorScheme(scheme: ColorScheme): void {
    this.services.get(ShellService).applyColorScheme(scheme);
  }

  /** Whether the window is the one in use, passed straight to `ShellService`; see `ShellService.windowActive`. */
  setWindowActive(active: boolean): void {
    this.services.get(ShellService).applyWindowActive(active);
  }

  /**
   * What the person points with, as the shell reports it: kept on
   * `ShellService.pointer`, and provided at the root, so every theme in
   * the tree is turned for a finger on a touch device (`withPointer`)
   * without the application doing anything. A subtree that says
   * `pointer` itself keeps what it says.
   */
  setPointer(pointer: UiPointer): void {
    this.services.get(ShellService).applyPointer(pointer);
    if (this.graph.updateNodePropertyNow(this.graph.root, 'pointer', pointer, DirtyFlags.Environment)) {
      this.requestRepaint();
    }
  }

  /** The contrast the platform asks for, passed straight to `ShellService`; see `ShellService.contrast`. */
  setContrast(contrast: UiContrast): void {
    this.services.get(ShellService).applyContrast(contrast);
  }

  /**
   * How much larger than written the application's text is drawn: the
   * browser's text-size setting, as the shell reads it (see
   * `textSize.ts`). Written on the root as `textScale`, which every
   * font, line height and letter spacing below it is multiplied by, so
   * the tree is laid out again at the new size. A subtree that sets
   * `textScale={1}` keeps its written sizes.
   */
  setTextScale(scale: number): void {
    if (!(scale > 0) || !Number.isFinite(scale)) {
      return;
    }
    this.services.get(ShellService).applyTextScale(scale);
    if (this.graph.updateNodePropertyNow(this.graph.root, 'textScale', scale, DirtyFlags.Environment)) {
      this.requestRepaint();
    }
  }

  /**
   * The platform's own insets, as the shell reports them: the safe area
   * under a notch or a home indicator and the strip a soft keyboard
   * covers, once at start-up and again whenever they change.
   *
   * Two things happen to them, and both are on this side of the
   * boundary because both are decisions. They reach `ShellService`,
   * where an application can read the raw numbers as `colorScheme` is
   * read. And they are published into the inset registry the app root's
   * environment carries, as one contributor beside the application's
   * own floating bars, so `insetPadding` on a screen keeps clear of the
   * keyboard without the application writing a line. The registry
   * composes by maximum, so a bar drawn across the home indicator and
   * the home indicator under it cost the content one strip, not two;
   * see `UiInsetRegistry` for the reasoning.
   *
   * The registry is the one at the app root rather than one this
   * runtime owns because an application provides its own with the
   * `insets` prop and every screen reads that one. Without a provider
   * the key's default registry is used, which is what every reader
   * under such a root resolves too. A registry provided below the root
   * is not found; the application feeds `ShellService.viewportInsets`
   * into it, which is why that cell exists.
   */
  setViewportInsets(insets: UiInsets): void {
    if (insetsEqual(this.viewportInsetValue, insets)) {
      return;
    }
    this.viewportInsetValue = insets;
    this.services.get(ShellService).applyViewportInsets(insets);
    this.publishViewportInsets();
  }

  /**
   * Writes the platform's insets into whichever registry the app root
   * resolves right now, moving the contribution when that changes.
   *
   * Called when the insets change, when the root is built or reloaded,
   * and when the root's environment is rebuilt, because the registry
   * is an environment value and a reload may provide a different one.
   * The old registry gets its room back before the new one is written,
   * exactly as a retracted bar would.
   */
  private publishViewportInsets(): void {
    const appRoot = this.appRoot;
    const source =
      appRoot === undefined
        ? null
        : (appRoot.environment ?? this.graph.buildNodeEnvironment(appRoot)).get(UiEnvironmentKeys.insets);
    const registry = source instanceof UiInsetRegistry ? source : null;
    if (registry !== this.viewportInsetRegistry) {
      this.viewportInsetWrite?.();
      this.viewportInsetWrite = null;
      this.viewportInsetRegistry = registry;
    }
    if (registry === null) {
      // A source that is not a registry is somebody's read-only view of
      // one, and there is nothing to publish into; `publishInset` makes
      // the same call.
      return;
    }
    if (this.viewportInsetWrite === null) {
      this.viewportInsetWrite = registry.publish(this.viewportInsetValue);
    } else {
      this.viewportInsetWrite(this.viewportInsetValue);
    }
  }

  /**
   * Reports what became of a popup a component asked for, settling the
   * promise `ShellService.openPopup` returned.
   *
   * The one inbound message that answers an outbound one, so unlike the
   * preference setters beside it this carries the id it is replying to.
   */
  settlePopup(id: number, opened: boolean): void {
    this.services.get(ShellService).settlePopup(id, opened);
  }

  /**
   * Reports whether a clipboard write landed, settling the promise
   * `ShellService.copyText` returned.
   */
  settleClipboard(id: number, copied: boolean): void {
    this.services.get(ShellService).settleClipboard(id, copied);
  }

  /** Reports what a clipboard read found, settling the promise `ShellService.readText` returned. */
  settleClipboardRead(id: number, text: string | null): void {
    this.services.get(ShellService).settleClipboardRead(id, text);
  }

  /**
   * Reports what the shell found in `localStorage`, settling the
   * promise `ShellService.requestStorage` returned.
   *
   * The second inbound message that answers an outbound one, and it
   * carries its request's id for the same reason the first does.
   */
  settleStorage(id: number, result: ShellStorageResult): void {
    this.services.get(ShellService).settleStorage(id, result);
  }

  /**
   * Reports what the shell did with a file request, settling the
   * promise `ShellService.requestFile` returned.
   */
  settleFile(id: number, result: ShellFileResult): void {
    this.services.get(ShellService).settleFile(id, result);
  }

  /**
   * Reports what the shell's native host made of a request, settling
   * the promise `NativeService.request` returned.
   */
  settleNative(id: number, result: NativeResult): void {
    this.services.get(NativeService).settle(id, result);
  }

  /** Hands `NativeService` something the native host said unprompted: a menu click, a deep link. */
  applyNativeEvent(event: NativeEvent): void {
    this.services.get(NativeService).applyEvent(event);
  }

  /** Whether the runtime is currently honouring a reduced-motion preference. */
  get reducedMotion(): boolean {
    return this.animations.isReducedMotion;
  }

  /** The appearance the shell last reported; `light` until it says otherwise. */
  get colorScheme(): ColorScheme {
    return this.services.get(ShellService).currentColorScheme;
  }

  /** The platform's insets the shell last reported; zeroes until it says otherwise. */
  get viewportInsets(): UiInsets {
    return this.viewportInsetValue;
  }

  /** Which shared-element names are currently held, for specs and devtools. */
  get sharedElementNames(): readonly string[] {
    return this.sharedElements.names;
  }

  /** `engine.explain` for any node, for tests and devtools. */
  explain(node: UiNode): LayoutExplanation {
    return this.engine.explain(node);
  }

  /**
   * Everything the inspector shows about one node, as plain data
   *.
   *
   * Built here rather than in `gesso-devtools` because every source
   * it reads is private to the render thread and most of it cannot
   * cross a thread boundary at all: the graph's bindings, the
   * builder's modifier sets, the resolver's component hosts. The
   * report is strings, so it can.
   */
  inspectNode(node: UiNode): UiNodeReport {
    const box = this.engine.visibleBox(node);
    // The semantics are read when the reader asks for them: the tree is
    // built for the whole scene the first time it is read after a frame
    // changed it, which on a board of many screens is most of a second,
    // and a reader of boxes and sources (an editor checking a screen, an
    // outline under the pointer) never asks.
    let semantics: { readonly report: UiSemanticsReport | undefined } | undefined;
    const read = () => this.semanticsOf(node);
    // So are the props, the environment and what lies beneath the pointer: the environment prints every
    // value in force (a theme is a whole object) and beneath hit-tests the scene, for every node inspected.
    // An editor describing a screen at every size inspects thousands of nodes and reads none of them:
    // eagerly they were one 4 s task on Mockz's Products board. Read late, they say what is true then,
    // except the pointer, which is where it was when the node was inspected.
    let props: readonly UiPropReport[] | undefined;
    let environment: readonly UiEnvironmentReport[] | undefined;
    let beneath: readonly UiBeneathReport[] | undefined;
    const at = this.input.pointer.position;
    const pointer = at === null ? null : { x: at.x, y: at.y };
    const propsOf = () => this.propsOf(node);
    const environmentOf = () => this.environmentOf(node);
    const beneathAt = () => this.beneathAtPointer(node, pointer);
    return {
      id: node.id,
      type: node.type,
      box: { x: box.x, y: box.y, width: box.width, height: box.height },
      owners: this.ownersOf(node),
      get props() {
        return (props ??= propsOf());
      },
      get environment() {
        return (environment ??= environmentOf());
      },
      modifiers: this.builder.modifiersFor(node)?.names ?? [],
      listens: this.dispatcher.listenerTypes(node),
      get beneath() {
        return (beneath ??= beneathAt());
      },
      get semantics() {
        return (semantics ??= { report: read() }).report;
      },
      ...this.interactionOf(node),
      ...this.motionOf(node),
      explanation: formatExplanation(this.engine.explain(node)),
      ...this.sourceReport(node)
    };
  }

  /**
   * The nodes under the pointer that this one is painted over, topmost
   * first, when the pointer is over this node at all. This is how the
   * inspector explains a dead click: the hovered node took the press,
   * and the button the person meant is listed here beneath it.
   */
  private beneathAtPointer(node: UiNode, at: { readonly x: number; readonly y: number } | null): UiBeneathReport[] {
    if (at === null) {
      return [];
    }
    const stack = this.hitTester.hitStack(at.x, at.y);
    const index = stack.indexOf(node);
    if (index === -1) {
      return [];
    }
    // The layout root is the runtime's own wrapper, under everything
    // and never what a person meant to press.
    return stack
      .slice(index + 1)
      .filter(under => under !== this.root && !isImplicitNode(under))
      .map(under => {
        const owners = this.ownersOf(under);
        return {
          id: under.id,
          type: under.type,
          ...(owners.length === 0 ? {} : { owner: owners[0]!.name }),
          listens: this.dispatcher.listenerTypes(under)
        };
      });
  }

  /**
   * A node as a path a person reads, for an error message: `App >
   * TrackScreen > ActionRow > Button "Like"`.
   *
   * The owner chain and the accessible name are both already computed
   * for the inspector; the only new thing here is that an error is
   * worth spending them on. See `formatNodePath`.
   */
  private pathOf(node: UiNode): string {
    const label = this.semanticsOf(node)?.label;
    return formatNodePath(this.ownersOf(node), {
      type: node.type,
      id: node.id,
      ...(label === undefined ? {} : { label })
    });
  }

  /** The components that rendered a node, nearest first. */
  private sourceReport(node: UiNode): { source?: UiSourceLocation; unknownProps?: readonly UiUnknownProp[] } {
    const source = this.builder.sourceOf(node);
    const unknownProps = this.builder.unknownPropsOf(node);
    return { ...(source === undefined ? {} : { source }), ...(unknownProps.length === 0 ? {} : { unknownProps }) };
  }

  /** How the node's motion modifiers move it; see `UiMotionReport`. */
  private motionOf(node: UiNode): { motion?: readonly UiMotionReport[] } {
    const motion = motionReports(this.builder.modifiersFor(node)?.modifiers ?? []);
    if (motion === undefined) {
      return {};
    }
    // A layer Presence shows, or a row AnimatedList shows (in the box
    // that moves with the layout), leaves by the component's exit, which
    // its motion is given only once it is leaving.
    const layerOf = this.componentAbove(node);
    const rowOf = node.parent === null ? undefined : this.componentAbove(node.parent);
    const shownBy = layerOf?.component === Presence ? layerOf : rowOf?.component === AnimatedList ? rowOf : undefined;
    return {
      motion: shownBy === undefined ? motion : withPresenceExit(motion, shownBy.suppliedInputs().get('exit'))
    };
  }

  /**
   * The component that draws a node as its own layer: through fragments
   * and the one box a layer is drawn in (Presence's), and none when more
   * of an element's own tree is between.
   */
  private componentAbove(node: UiNode): ComponentHost | undefined {
    let elements = 0;
    for (let at = node.parent; at !== null; at = at.parent) {
      const host = this.resolver.hostFor(at.id);
      if (host !== undefined) {
        return host;
      }
      if (at.type !== UiNodeType.Fragment && ++elements > 1) {
        return undefined;
      }
    }
    return undefined;
  }

  /** The props the node's `interactive` modifiers write while hovered and pressed, later ones over earlier. */
  private interactionOf(node: UiNode): { interaction?: UiInteractionReport } {
    let hovered: Record<string, unknown> | undefined;
    let pressed: Record<string, unknown> | undefined;
    for (const modifier of this.builder.modifiersFor(node)?.modifiers ?? []) {
      if (modifier.kind.name !== 'interactive') {
        continue;
      }
      const options = modifier.args as InteractiveOptions;
      if (options.hovered !== undefined) {
        hovered = { ...hovered, ...options.hovered };
      }
      if (options.pressed !== undefined) {
        pressed = { ...pressed, ...options.pressed };
      }
    }
    return hovered === undefined && pressed === undefined
      ? {}
      : {
          interaction: { ...(hovered === undefined ? {} : { hovered }), ...(pressed === undefined ? {} : { pressed }) }
        };
  }

  private ownersOf(node: UiNode): UiOwnerReport[] {
    const owners: UiOwnerReport[] = [];
    for (let current: UiNode | null = node; current !== null; current = current.parent) {
      // Asking the resolver rather than matching the id against
      // `:component:`: it holds a host for exactly the anchors that are
      // components, and a key with a colon in it would defeat the
      // string test.
      const host = this.resolver.hostFor(current.id);
      if (host !== undefined) {
        const usedAt = this.builder.sourceOf(current);
        const inputs: Record<string, UiOwnerInput> = {};
        for (const [name, supplied] of host.suppliedInputs()) {
          const value = ownerInput(supplied);
          if (value !== undefined) {
            inputs[name] = value;
          }
        }
        const live: Record<string, string | number | boolean | null> = {};
        for (const [name, value] of host.liveInputs()) {
          if (value === null || typeof value === 'string' || typeof value === 'number' || typeof value === 'boolean') {
            live[name] = value;
          }
        }
        owners.push({
          name: getComponentMetadata(host.component).tag,
          anchorId: current.id,
          ...(usedAt === undefined ? {} : { usedAt }),
          ...(Object.keys(inputs).length === 0 ? {} : { inputs }),
          ...(Object.keys(live).length === 0 ? {} : { live })
        });
      }
    }
    return owners;
  }

  private propsOf(node: UiNode): UiPropReport[] {
    const sources = describeOverrides(node);
    const out: UiPropReport[] = [];
    for (const [name, value] of node.properties) {
      const source = sources?.[name];
      if (source !== undefined) {
        out.push({ name, value: printPropValue(value), origin: 'modifier', source });
        continue;
      }
      const binding = this.graph.getBindingForProperty(node, name);
      if (binding !== undefined) {
        // Which stream, what it last said, and how long ago. A yes to
        // "is this bound" is not enough to debug with: a stream that stopped and one that has
        // not emitted since the screen was built look the same.
        const stream = describeStream(binding, timeOrigin());
        out.push({
          name,
          value: printPropValue(value),
          origin: 'binding',
          source: `bound to ${stream.source}`,
          stream
        });
        continue;
      }
      out.push({ name, value: printPropValue(value), origin: 'element' });
    }
    out.sort((a, b) => a.name.localeCompare(b.name));
    return out;
  }

  /**
   * Every environment value in force at the node, and whether the node
   * is the one providing it.
   *
   * Walks the chain rather than reading the node's own map, because
   * the question the inspector answers is "what does this node see",
   * and most of what it sees was provided by an ancestor.
   */
  private environmentOf(node: UiNode): UiEnvironmentReport[] {
    const environment = node.environment;
    if (environment === null) {
      return [];
    }
    // A node that provides nothing shares its parent's environment
    // object rather than getting one of its own, so "does my
    // environment provide this" is true of every node under a
    // provider. The question the inspector is asking is narrower:
    // whether this node is the one that provided it.
    const own = environment === (node.parent?.environment ?? null) ? null : environment;
    const seen = new Set<string>();
    const out: UiEnvironmentReport[] = [];
    for (let current: UiEnvironment | null = environment; current !== null; current = current.parent) {
      for (const name of current.providedKeys()) {
        if (seen.has(name)) {
          continue;
        }
        seen.add(name);
        out.push({
          key: name,
          value: printPropValue(current.getOwn(name)),
          provided: current === own && own.providesOwn(name)
        });
      }
    }
    out.sort((a, b) => a.key.localeCompare(b.key));
    return out;
  }

  private semanticsOf(node: UiNode): UiSemanticsReport | undefined {
    const record = this.semanticsTree().get(node.id);
    if (record === undefined) {
      return undefined;
    }
    return {
      role: record.role,
      label: record.label,
      value: record.valueText ?? (record.valueNow === undefined ? undefined : String(record.valueNow)),
      states: record.states
    };
  }

  /**
   * The UiNode the app's root definition produced.
   *
   * For tests and devtools that inspect the retained graph without
   * reaching into private state. It is the first child of the layout
   * root, whose only other child is the overlay layer.
   */
  debugRoot(): UiNode {
    if (this.appRoot === undefined) {
      throw new Error('App root has not been built.');
    }
    return this.appRoot;
  }

  /** The laid-out box of a node, for tests and devtools. */
  debugLayoutBox(node: UiNode): { x: number; y: number; width: number; height: number } {
    return this.engine.worldBox(node);
  }

  /** Where the node is seen: scroll offsets and sticky shifts applied. */
  debugVisibleBox(node: UiNode): { x: number; y: number; width: number; height: number } {
    return this.engine.visibleBox(node);
  }

  /**
   * How many parts of the tree are still waiting for their first view:
   * an Observable child, or a component's Observable, that has sent
   * nothing yet (a fetch on its way, say). `renderFrame` with
   * `awaitFirstValues` waits for none to be left.
   */
  childrenAwaitingFirstValue(): number {
    return this.graph.childrenAwaitingFirstValue();
  }

  /**
   * The node layout, hit testing and painting start from: a stack that
   * stretches the app root over the viewport with the overlay layer on
   * top of it.
   */
  layoutRoot(): UiNode {
    if (this.root === undefined) {
      throw new Error('App root has not been built.');
    }
    return this.root;
  }

  /**
   * Scrolls every scroll container above `node` just enough that the
   * node is inside its viewport, `padding` pixels from the nearest edge.
   * Nothing moves when it is already visible.
   *
   * From inside an `inert` subtree it goes no further than that subtree:
   * a screen drawn small in a list, which nobody can reach, may scroll
   * itself to what its tour points at, and leaves the list where the
   * person has it. The inert node itself is the page's to show.
   *
   * Asked for from a layout listener — `autoFocus` taking focus is the
   * usual one — it waits until the frame's layout has settled, so it
   * reveals where the node ends up rather than where the first pass
   * put it (see `settleLayout`).
   */
  scrollIntoView(node: UiNode, padding = 8): void {
    if (this.deferredReveals !== null) {
      this.deferredReveals.push({ node, padding });
      return;
    }
    const bound = inertAbove(node);
    for (const adjustment of this.engine.revealAdjustments(node, padding)) {
      if (bound !== null && !isUnder(adjustment.container, bound)) {
        continue;
      }
      // A reveal knows exactly where the container has to be, and a
      // spring still running would overwrite that on its next tick.
      this.smoothScroller.stop(adjustment.container);
      adjustment.container.setProperty('scrollX', adjustment.scrollX);
      adjustment.container.setProperty('scrollY', adjustment.scrollY);
      this.graph.markDirty(adjustment.container, DirtyFlags.Transform);
    }
  }

  /**
   * Rebuilds the application's tree from a new root definition,
   * keeping the runtime and everything that is not the tree
   * (the HMR item).
   *
   * **Why a rebuild is the only story.** A Gesso component's `render`
   * runs once; there is no re-render pass to push new code through, so
   * replacing a module cannot be made to update a mounted component in
   * place. What can be done is to throw the tree away and build a new
   * one, and that is only useful if the things worth keeping do not
   * live in the tree. In this framework they do not: application state
   * is in a data worker behind a channel, and a replica's cells are
   * held by the runtime rather than by any component, so a freshly
   * built tree binds to values that are already there.
   *
   * That is why the "snapshot projections as patches, replay
   * after mount" is not here. It describes rebuilding a replica from
   * scratch, and nothing rebuilds one: the replica, the services, the
   * renderer, the canvas, the focus manager and the scheduler all
   * survive, because only the tree is replaced.
   *
   * **What is kept and what is lost.** The layout root node is the
   * same object, so input routing, the focus scope stack and every
   * listener registered on the root stay valid. Below it, the builder
   * reconciles rather than recreating, so a component whose class is
   * the same object as before keeps its host and its `internalState`;
   * one whose module was replaced is a different class, and its host
   * is disposed and mounted again with everything it rendered: its body
   * made new objects for its children, and a child kept from before
   * would go on holding the old ones. Scroll offsets on containers that
   * survive are kept, because the node is kept. Component state in a
   * replaced module is lost, which is the honest cost and the reason
   * this is a development tool.
   *
   * **Services from the replaced module have to be handed over.** A
   * registry is keyed by the class object, so a service defined beside
   * the root in a module that was replaced is a new class that the
   * registry has never seen, even though the old one is still in it.
   * Pass the replacements as `services` and the registry adopts them,
   * keeping their instances and therefore their state. One that is
   * genuinely new is registered instead.
   */
  reload(rootDefinition: FrameworkChild, services: readonly (new () => object)[] = []): void {
    if (this.root === undefined) {
      throw new Error('App root has not been built.');
    }
    // Before the tree is rebuilt, because the components in it inject
    // these on the way up and would otherwise ask for a class the
    // registry has never seen.
    for (const ServiceClass of services) {
      if (!this.services.adopt(ServiceClass)) {
        this.services.register(ServiceClass);
      }
    }
    // The hovered node may be about to be removed, and the inspector
    // would go on explaining it until the pointer next moved. The
    // highlighted one is about to be removed for certain.
    this.inspector.setHovered(null);
    this.inspector.setHighlighted(null);
    // Read before the rebuild and applied after the frame that lays
    // the new tree out, because that is the frame `autoFocus` fires
    // on and this has to be the last word.
    this.focusAfterReload = this.focusManager.focusedNode?.id ?? null;
    this.restoringFocus = true;
    this.buildRoot(rootDefinition);
    this.graph.markDirty(this.root, DirtyFlags.Children | DirtyFlags.SubtreeLayout | DirtyFlags.Paint);
  }

  /**
   * Puts the caret back where it was before a reload.
   *
   * A node id is positional and the builder reconciles, so the field
   * that had focus keeps its id across a replacement of the module
   * that rendered it, and the same id in the new tree is the same
   * place on the screen. When it is not there any more — the edit
   * removed it — the focus is cleared rather than left wherever the
   * rebuild happened to put it.
   */
  private restoreFocusAfterReload(): void {
    const id = this.focusAfterReload;
    this.focusAfterReload = null;
    const node = id === null ? undefined : this.graph.getNode(id);
    if (node === undefined || !this.focusManager.focus(node)) {
      this.focusManager.blur();
    }
  }

  dispose(): void {
    this.disposed = true;
    this.stopSlowTasks();
    this.scrollSurfaces.dispose();
    this.motionLifts.dispose();
    this.routerTitle?.unsubscribe();
    this.routerTitle = null;
    this.findBar?.unsubscribe();
    this.findBar = null;
    if (this.earlyFrame !== null) {
      clearTimeout(this.earlyFrame);
      this.earlyFrame = null;
    }
    if (this.scrollbarTimer !== null) {
      clearTimeout(this.scrollbarTimer);
      this.scrollbarTimer = null;
    }
    this.background.dispose();
    this.services.get(BackgroundWorkService).attach(null);
    if (this.rendererTimer !== null) {
      clearTimeout(this.rendererTimer);
      this.rendererTimer = null;
    }
    if (this.semanticsSweepTimer !== null) {
      clearTimeout(this.semanticsSweepTimer);
      this.semanticsSweepTimer = null;
    }
    // The room the platform's insets took is given back: the default
    // registry is shared, and a disposed runtime must not go on
    // reporting a keyboard into it.
    this.detachViewportInsetEnvironment?.();
    this.detachViewportInsetEnvironment = null;
    this.viewportInsetWrite?.();
    this.viewportInsetWrite = null;
    this.viewportInsetRegistry = null;
    if (this.caretTimer !== null) {
      clearTimeout(this.caretTimer);
      this.caretTimer = null;
    }
    this.editingListener = null;
    this.islandListener = null;
    this.services.get(IslandService).dispose();
    this.shellListener = null;
    this.semanticsListener = null;
    if (this.inspectorTimer !== null) {
      clearTimeout(this.inspectorTimer);
      this.inspectorTimer = null;
    }
    if (this.animationTimer !== null) {
      clearTimeout(this.animationTimer);
      this.animationTimer = null;
    }
    this.inspectListener = null;
    this.devtoolsListener = null;
    this.cursorListener = null;
    this.dragOutListener = null;
    this.scrollabilityListener = null;
    this.claimedKeysListener = null;
    this.focusManager.edgeExit = null;
    this.rendererErrorListener = null;
    this.frameErrorListener = null;
    this.scheduler.stop();
    // The tree is taken down as an unmount takes it down: each modifier
    // detached and each `own` teardown run, each ref told null. Without
    // it, what a modifier put in a registry of its module stayed there:
    // `tourAnchor` kept every node it named, and through the node the
    // graph and this whole runtime. Mockz's picture workers draw frame
    // after frame, and kept ~10 MB of each until they were stopped. One
    // that throws does not stop the rest of the disposal.
    let teardownError: unknown = null;
    if (this.root !== undefined) {
      try {
        this.builder.reconcileChildren(this.root, []);
      } catch (error) {
        teardownError = error;
      }
    }
    // An animation holds its cell, and a cell holds whatever the
    // component that made it captured. A disposed runtime must not.
    this.animations.stopAll();
    this.sharedElements.clear();
    this.animations.setWakeListener(null);
    this.services.get(AnimationService).setDriver(null);
    this.services.get(AudioService).setAnimations(null);
    this.services.get(FindService).setController(null);
    this.services.get(FocusService).setManager(null);
    this.services.get(RouterService).setHistory(null);
    // Decoded bitmaps hold pixels; garbage collection is not prompt
    // about them, so they are closed rather than dropped.
    this.services.get(MediaService).dispose();
    // And pictures, for the same reason, when this runtime showed any.
    (this.services.get(PictureChannel).service as { dispose(): void } | undefined)?.dispose();
    this.services.get(FontService).dispose();
    this.stopHyphenation();
    this.graph.setEnvironmentChangedListener(null);
    this.graph.setDirtyListener(null);
    this.graph.setNodeRemovedListener(null);
    // A prop bound to a stream that outlives this runtime (a theme or a
    // clock shared by many frames) kept that stream subscribed, and
    // through it this whole tree: a worker drawing frame after frame
    // grew by tens of megabytes a frame until it was stopped.
    this.graph.disconnectAll();
    this.frameListener = null;
    // Its listeners are on the root node, which the dispatcher holds by
    // reference; a disposed runtime must not keep either alive.
    this.input.touchScroll.dispose();
    this.resolver.dispose();
    this.detachContextRestored?.();
    this.detachContextRestored = null;
    this.renderer.dispose();
    if (teardownError !== null) {
      throw teardownError;
    }
  }

  /**
   * Resolves the root definition down to a plain element and builds it.
   *
   * The root is the one component slot the builder cannot anchor for
   * us: anchors are transparent Fragments, and a Fragment is never a
   * valid layout root — it contributes no box, so the layout engine
   * would have nothing to size the tree against. The runtime therefore
   * mounts the root host itself and hands the builder real geometry.
   *
   * Root hosts are still mounted through the resolver, so their
   * onMount() fires from the build pass below, once their nodes exist.
   */
  private buildRoot(rootDefinition: FrameworkChild): void {
    const appElement = this.resolveRootElement(rootDefinition, 0);
    // The app root stretches over the viewport exactly as it did when
    // it was the layout root; the overlay layer floats above it.
    this.root = this.builder.build(
      Stack(
        {
          x: 'stretch',
          y: 'stretch',
          position: 'relative',
          provide: [provided(UiEnvironmentKeys.viewportSize, this.viewportSize)]
        },
        appElement,
        createComponent(OverlayLayer)
      )
    );
    const appRoot = this.root.firstChild;
    if (appRoot === null) {
      throw new Error('The app root produced no node.');
    }
    this.appRoot = appRoot;
    this.offerDrags();
    this.graph.propagateEnvironment(this.root);
    // The registry the platform's insets go into is an environment
    // value on this node, so a new root, or a root whose environment is
    // rebuilt, may resolve a different one.
    this.detachViewportInsetEnvironment?.();
    this.detachViewportInsetEnvironment = this.environmentNotifier.add(appRoot, () => this.publishViewportInsets());
    this.publishViewportInsets();
  }

  private resolveRootElement(definition: FrameworkChild, depth: number): UiElement {
    if (isObservable(definition)) {
      throw new Error('Root definition cannot be an Observable. Wrap it in a component or static element.');
    }
    if (isComponentLikeElement(definition)) {
      if (depth > MAX_ROOT_COMPONENT_DEPTH) {
        throw new Error(
          `Root component chain exceeded ${MAX_ROOT_COMPONENT_DEPTH} levels without producing an element.`
        );
      }
      const anchorId = `app:component:${depth}`;
      const before = this.resolver.hostFor(anchorId);
      if (before !== undefined && before.component !== definition.component && this.root !== undefined) {
        // A root component whose module was replaced. Its body runs again
        // and makes new objects for what it renders, so the tree it
        // rendered before cannot be reconciled into: a child of a class
        // that did not change would be kept, still holding the old
        // objects it read when it mounted. The tree goes first, before
        // the new host is made, so nothing mounts onto a tree being
        // cleared. Ids are positional, so the rebuilt tree has the same
        // ones and the focus still finds its way back.
        this.builder.reconcileChildren(this.root, []);
      }
      const output = this.resolver.resolve(definition, anchorId);
      return this.resolveRootElement(output as FrameworkChild, depth + 1);
    }
    return definition;
  }

  /**
   * Builds the input stack over the freshly built tree.
   *
   * Handlers are registered on the dispatcher by the builder as it
   * reconciles `on*` props; this wires the other half — hit-testing,
   * pointer/wheel/keyboard routing, and focus — so those handlers
   * actually receive events.
   */
  private createInput(): RuntimeInput {
    const root = this.layoutRoot();
    const hitTester = new UiHitTester(this.engine, root);
    this.hitTester = hitTester;
    const focus = this.focusManager;
    focus.setRoot(root);
    const scrollSink = (this.scrollSink = this.createScrollSink());
    this.selectionScroller = new UiSelectionAutoScroller(scrollSink, node => this.engine.screenBox(node));
    // Editing is a default behaviour of the pointer and keyboard
    // controllers for EditableText targets; the shell's text input
    // (beforeinput, composition, paste) reaches the controller directly.
    const editing = new UiEditingController(
      {
        recordFor: node => this.engine.recordFor(node),
        visibleBox: node => this.engine.visibleBox(node),
        screenBox: (node, part) => this.engine.screenBox(node, part),
        toLocal: (node, x, y) => hitTester.toLocal(node, x, y),
        measurer: this.textMeasurer,
        markDirty: (node, flags) => this.graph.markDirty(node, flags),
        reveal: (node, box) => this.revealBox(node, box),
        now
      },
      this.dispatcher,
      focus
    );
    // Text that is not an editable has no model of its own, so its
    // selection is the controller's; it reaches the clipboard through
    // the same ShellService request a component would use.
    const selection = new UiSelectionController(
      {
        recordFor: node => this.engine.recordFor(node),
        visibleBox: node => this.engine.visibleBox(node),
        screenBox: node => this.engine.screenBox(node),
        measurer: this.textMeasurer,
        markDirty: (node, flags) => this.graph.markDirty(node, flags),
        root: () => this.layoutRoot(),
        copy: text => this.services.get(ShellService).copyText(text),
        blurEditable: () => {
          if (editing.focused !== null) {
            focus.blur();
          }
        },
        now
      },
      hitTester
    );
    // Focus moving into a field ends a canvas selection, so only one of
    // the two is ever lit.
    focus.onFocusChange(node => {
      if (node !== null) {
        selection.clear();
      }
    });
    this.selectionController = selection;
    // The browser's find bar cannot see a canvas, so the app gets its
    // own; the active match is a selection, which is why this is built
    // on top of the selection controller rather than beside it.
    const find = new UiFindController(
      {
        recordFor: node => this.engine.recordFor(node),
        measurer: this.textMeasurer,
        markDirty: (node, flags) => this.graph.markDirty(node, flags),
        reveal: (node, box) => this.revealBox(node, box),
        root: () => this.layoutRoot(),
        focus: node => {
          focus.focus(node);
        }
      },
      selection
    );
    this.findController = find;
    this.services.get(FindService).setController(find);
    return {
      dispatcher: this.dispatcher,
      focus,
      editing,
      selection,
      find,
      pointer: new UiPointerController(hitTester, this.dispatcher, {
        // Without this the controller has no recognizer to feed, and
        // `onPan*` / `onDrag*` never fire anywhere in a real app: the
        // events exist, components declare handlers for them, and
        // nothing ever synthesizes one. A `SplitPane` could be moved
        // from the keyboard and not with the pointer.
        gestures: new UiGestureRecognizer(this.dispatcher),
        onPress: node => {
          if (node !== null) {
            focus.focusOnPress(node);
          } else {
            // Nothing under the press, but it was a press: the person is
            // on the pointer, and a ring elsewhere should go.
            focus.noteInput('pointer');
          }
        },
        scrollSink,
        onHoverChange: node => this.handleHoverChange(node),
        onHoverMove: () => this.sendCursor(),
        editing,
        selection
      }),
      // The application's root, not the layout root that wraps it, for
      // the reason the keyboard's below gives: `overscrollBehavior` set
      // on the app's own top element has to be the one that is read.
      // Paced: a trackpad's steps are spread evenly over frames, which a
      // runtime can do because it advances the controller each frame.
      wheel: new UiWheelController(hitTester, this.dispatcher, scrollSink, () => this.appRoot ?? root, undefined, {
        pace: true
      }),
      // Unfocused keys land on the application's root, not the layout
      // root that wraps it: the wrapper is the runtime's, and an app
      // listening for Escape on its own top element would otherwise
      // never hear a key pressed with nothing focused. A getter, because
      // `reload` rebuilds the tree under a controller that lives on.
      keyboard: new UiKeyboardController(this.dispatcher, focus, () => this.appRoot ?? this.layoutRoot(), {
        editing,
        selection,
        find,
        // Enter on a focused button clicks its centre, as an assistive
        // technology's press does: the centre it is drawn at, for the
        // reason `applySemanticsAction` gives.
        activation: {
          clickAt: node => {
            const box = this.engine.screenBox(node);
            return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
          }
        },
        // With nothing focused, a menu from the keyboard is about the
        // text selected on the canvas, as a right-click over it is.
        contextMenu: { menuAt: node => this.keyboardMenuAt(node, editing), unfocused: () => selection.endNode },
        scroll: (this.keyScroller = new UiKeyboardScroller(scrollSink))
      }),
      // Listens at the root, so a pan reaches it only when nothing
      // between the pressed node and here claimed the gesture. That is
      // the opt-out a `Slider` or a `SplitPane` already relies on.
      touchScroll: new UiTouchScroller(this.dispatcher, root, scrollSink)
    };
  }

  /**
   * Where a menu asked for from the keyboard opens from, in canvas
   * space: under the caret of a field, so the menu is about what is
   * being edited, and otherwise at the node's lower left, so it drops
   * from the control as a list's does. Held inside the canvas, because
   * a focused node can be taller than the screen (a whole list, a
   * document) and a menu placed past its bottom would open off it.
   */
  private keyboardMenuAt(node: UiNode, editing: UiEditingController): { x: number; y: number } {
    const caret = editing.caretRectOf(node);
    const box =
      caret === null
        ? this.engine.screenBox(node)
        : this.engine.screenBox(node, { x: caret.x, y: caret.y, width: 1, height: caret.height });
    return {
      x: Math.min(Math.max(box.x, 0), this.width),
      y: Math.min(Math.max(box.y + box.height, 0), this.height)
    };
  }

  /**
   * Receives what an accessibility mirror needs after any frame that
   * changed it: the semantics patches, the boxes that moved, and the
   * focused node when focus moved.
   *
   * The consumer is `SemanticsMirror` — an off-screen DOM tree over the
   * canvas that the platform's assistive technology reads . Attaching one is what turns the geometry sweep on; without a
   * listener the runtime keeps the tree and diffs it, and looks at no
   * boxes at all.
   */
  onSemantics(listener: ((update: UiSemanticsUpdate) => void) | null): void {
    this.semanticsListener = listener;
    this.semanticsPlaces.clear();
    this.semanticsFarAskedAt = null;
    if (listener !== null) {
      // Frames that ran while nothing was listening left it stale, and
      // a mirror must not be handed a tree from before them.
      this.semanticsTree();
    }
    if (listener === null || this.semantics.size === 0) {
      // Nothing to catch up on: a listener attached before the first
      // frame hears about the tree when the frame builds it.
      return;
    }
    // A listener attached after the first frame needs the tree that
    // already exists, as one patch per record, with the geometry and
    // the focus that go with it.
    listener({
      patches: [...this.orderedSemantics().values()].map(node => ({ op: 'add', node }) as const),
      boxes: this.sweepSemanticsBoxes(),
      ...scrollsOf(this.semanticsPlaces.collectScrolls()),
      focused: this.focusManager.focusedNode?.id ?? null
    });
    this.owesFarSweep();
  }

  /**
   * The id of the node that holds focus, or null. The same id the
   * semantics tree keys its records by, so a reader of the tree can
   * say which control a key press would reach.
   */
  focusedNodeId(): string | null {
    return this.focusManager.focusedNode?.id ?? null;
  }

  /**
   * The semantics tree as of the last frame that changed it.
   *
   * Rebuilt here when no mirror was listening and a frame marked it
   * stale, so a test or a devtools panel sees the current tree without
   * every frame having paid to keep one nothing was reading.
   */
  semanticsTree(): UiSemanticsMap {
    if (this.semanticsStale) {
      this.storeSemantics(buildSemanticsTree(this.layoutRoot(), this.semanticsMemory));
      this.semanticsStale = false;
    }
    return this.orderedSemantics();
  }

  /** Replaces the tree with one built in full, which is in document order. */
  private storeSemantics(tree: Map<string, UiSemanticsRecord>): void {
    this.semantics = tree;
    this.semanticsOrdered = tree;
    this.semanticsChildren = new Map();
    for (const record of tree.values()) {
      let list = this.semanticsChildren.get(record.parent);
      if (list === undefined) {
        this.semanticsChildren.set(record.parent, (list = []));
      }
      list.push(record.id);
    }
  }

  /**
   * The tree in document order, every index current: a walk down
   * `semanticsChildren`, done when someone asks rather than per frame.
   * Records whose index had gone out of date are brought up to date in
   * the store as well.
   */
  private orderedSemantics(): Map<string, UiSemanticsRecord> {
    if (this.semanticsOrdered !== null) {
      return this.semanticsOrdered;
    }
    const ordered = new Map<string, UiSemanticsRecord>();
    const stack: [string, number][] = [];
    const push = (parent: string | null): void => {
      const list = this.semanticsChildren.get(parent) ?? [];
      const indices = semanticIndices(list);
      for (let i = list.length - 1; i >= 0; i--) {
        stack.push([list[i]!, indices[i]!]);
      }
    };
    push(null);
    while (stack.length > 0) {
      const [id, index] = stack.pop()!;
      let record = this.semantics.get(id)!;
      if (record.index !== index) {
        record = { ...record, index };
        this.semantics.set(id, record);
      }
      ordered.set(id, record);
      push(id);
    }
    this.semanticsOrdered = ordered;
    return ordered;
  }

  /** A record's index among its siblings now, which its own `index` may not say. */
  private semanticsIndexOf(record: UiSemanticsRecord): number {
    const list = this.semanticsChildren.get(record.parent) ?? [];
    const at = list.indexOf(record.id);
    return at < 0 ? record.index : semanticIndices(list)[at]!;
  }

  /**
   * Something an assistive technology did to a mirrored element,
   * turned back into ordinary input.
   *
   * Deliberately routed through the same controllers a pointer and a
   * keyboard use rather than into components directly: an AT press on
   * a `Checkbox` has to reach the `onClick` the mouse reaches, or the
   * two paths drift and only one of them is tested. `focus` goes
   * through the focus manager, which means an AT cannot escape an open
   * focus trap any more than Tab can.
   */
  /**
   * Files from outside the application, dragged over it or dropped.
   *
   * Handed to the tree's drag session, which turns them into a drag
   * like any other, so a zone that accepts `EXTERNAL_FILES` answers
   * the drop exactly as it answers one from inside. A drop that
   * arrives before there is a tree has nowhere to land and is dropped.
   */
  applyFileDrop(message: UiFileDropMessage): void {
    if (this.root === undefined) {
      return;
    }
    dragSessionFor(this.root).applyFileDrop(message);
  }

  /**
   * Receives what the pointer is over that can be dragged out of the
   * application (`dragOut`), and null once it is over nothing that can;
   * and, during such a drag, whether something here would take it.
   *
   * Pushed ahead of the drag, as the scrollability is of the wheel: the
   * platform wants the data in the event that starts the drag.
   */
  onDragOut(listener: ((message: DragOutRuntimeMessage) => void) | null): void {
    this.dragOutListener = listener;
    this.offerDrags();
  }

  private offerDrags(): void {
    if (this.root === undefined || this.dragOutListener === null) {
      return;
    }
    const session = dragSessionFor(this.root);
    session.onOut = source => {
      const offer = source?.offer ?? null;
      this.dragOutListener?.({ type: 'dragOffer', offer });
      if (offer === null) {
        return;
      }
      // What the pointer carries. A canvas that cannot be read back leaves that to the shell.
      void this.capture(offer.box, this.pixelRatio).then(
        shot => {
          if (typeof shot !== 'string' && session.out === source) {
            const { png, x, y, width, height } = shot;
            const picture = new Blob([png as BlobPart], { type: 'image/png' });
            const box = { x, y, width, height };
            this.dragOutListener?.({ type: 'dragOffer', offer: { ...offer, box, picture } });
          }
        },
        () => {}
      );
    };
  }

  /** How a drag out of the application goes, from the shell that started it. */
  applyDragOut(message: UiDragOutMessage): void {
    if (this.root === undefined) {
      return;
    }
    const session = dragSessionFor(this.root);
    session.out?.heard(message);
    if (message.phase === 'over') {
      this.dragOutListener?.({ type: 'dragAccepted', accepted: session.accepted });
    }
  }

  applySemanticsAction(action: UiSemanticsAction): void {
    if (this.applyTextRunAction(action)) {
      return;
    }
    const node = this.graph.getNode(action.id);
    if (node === undefined || !this.semantics.has(action.id)) {
      // A stale id: the mirror acted on a node this frame removed.
      return;
    }
    this.actOn(node, action);
  }

  /**
   * A semantics action on a node: the mirror's, or `InspectionService.act`'s
   * on a node with no record of its own. False when it did not take: focus
   * refused (an open dialog's trap holds it elsewhere), or a field that
   * takes no text.
   */
  private actOn(node: UiNode, action: Omit<UiSemanticsAction, 'id'>): boolean {
    if (action.action === 'focus') {
      return this.focusManager.focus(node);
    }
    if (action.action === 'setValue') {
      // The editing controller edits whatever holds focus, so focus is
      // part of the action rather than a precondition the caller has
      // to arrange. Refused, it is not: the text would go into whatever
      // does hold it, another field than the one named.
      return this.focusManager.focus(node) && this.input.editing.replaceText(action.value ?? '');
    }
    if (action.action === 'showMenu') {
      // The request the Menu key makes, from where the screen reader is:
      // the same event, from the same point, so `ContextMenus` and a
      // node's `contextMenu` answer it without asking which. Focus is
      // left where it is: the reader's cursor may be on text, which takes
      // none, and a menu about selected text is still a menu.
      const at = this.keyboardMenuAt(node, this.input.editing);
      this.dispatcher.dispatch(new UiPointerEvent(UiEventType.ContextMenu, at.x, at.y, 0), node);
      return true;
    }
    if (action.action === 'reveal') {
      // Answered at once, from the last layout, so an ask that scrolls is
      // answered from before it: whoever asks asks again until two answers
      // agree. An answer held for the frame would have to know which of
      // the frames a scroll takes is its last.
      this.scrollIntoView(node);
      const box = this.engine.screenBox(node);
      this.semanticsListener?.({
        patches: EMPTY_PATCHES,
        // Every box, not only this one: a scroll that is still going on, or
        // that this has just made, has left the rest out of date as well.
        boxes: this.sweepSemanticsBoxes(),
        ...scrollsOf(this.semanticsPlaces.collectScrolls()),
        reached: [node.id, this.hitTester.hitTest(box.x + box.width / 2, box.y + box.height / 2)?.node.id]
      });
      return true;
    }
    if (action.action === 'scroll') {
      return this.scrollForReader(node, action.x, action.y);
    }
    if (action.action === 'increment' || action.action === 'decrement') {
      return this.stepValue(node, action.action === 'increment');
    }
    if (action.action === 'key') {
      return action.value !== undefined && this.keyAt(node, action.value);
    }
    this.focusManager.focus(node);
    // The centre the node is drawn at, which is where a pointer press
    // on it would land and so what its handlers expect: a click is in
    // canvas space. Its record's centre is where it would be drawn with
    // no transform above it, so a press on a card under a zoomed map
    // camera arrived somewhere off the card, and a handler that turns
    // the point into a fraction of its `layoutBox` read nonsense.
    const box = this.engine.screenBox(node);
    this.dispatcher.dispatch(
      new UiPointerEvent(UiEventType.Click, box.x + box.width / 2, box.y + box.height / 2, 1),
      node
    );
    return true;
  }

  /**
   * Scrolls a container to where an assistive technology, or the browser
   * bringing an element into view for one, put its element.
   *
   * To a place and not by a distance: focus moved by a screen reader
   * scrolls the browser's element and the app's container both, and a
   * distance on top of the app's own would go past what was wanted.
   */
  private scrollForReader(node: UiNode, x: number | undefined, y: number | undefined): boolean {
    const sink = this.scrollSink;
    const state = sink?.containerState(node);
    if (sink === null || state === undefined || this.engine.recordFor(node)?.scrollable !== true) {
      return false;
    }
    // The element is where it was put, and has to be told where the
    // container is even if that is where it was: it may not go that far.
    this.semanticsPlaces.resendScroll(node.id);
    this.readerScrolled = true;
    sink.scrollBy(node, x === undefined ? 0 : x - state.scrollX, y === undefined ? 0 : y - state.scrollY, 'instant');
    return true;
  }

  /**
   * Steps a value up or down, as the arrow key for it would with focus
   * there. Focus stays where it is: a screen reader adjusts what its
   * cursor is on.
   *
   * Across first for a slider, turned round where the slider reads right
   * to left, and up or down where it takes no key across. A splitter
   * takes the keys along the way it moves and ignores the other two, so
   * it is given both. A field's arrows across move its caret.
   */
  private stepValue(node: UiNode, up: boolean): boolean {
    const record = this.semantics.get(node.id);
    const vertical = up ? 'ArrowUp' : 'ArrowDown';
    if (record?.role === 'separator') {
      const across = this.keyAt(node, up ? 'ArrowRight' : 'ArrowLeft');
      return this.keyAt(node, up ? 'ArrowDown' : 'ArrowUp') || across;
    }
    if (record?.role === 'spinbutton' || record?.orientation === 'vertical') {
      return this.keyAt(node, vertical);
    }
    const right = up === (resolveString(node, 'textDirection') !== 'rtl');
    return this.keyAt(node, right ? 'ArrowRight' : 'ArrowLeft') || this.keyAt(node, vertical);
  }

  /** Gives a node a key press as if it had focus; true when something took it. A disabled node is given none. */
  private keyAt(node: UiNode, key: string): boolean {
    if (this.semantics.get(node.id)?.disabled === true) {
      return false;
    }
    const event = new UiKeyboardEvent(UiEventType.KeyDown, key);
    this.dispatcher.dispatch(event, node);
    return event.defaultPrevented;
  }

  /**
   * An action on an inline link, which is a run and not a node.
   *
   * A run borrows its paragraph's id and adds its position, so the
   * lookup above would miss it and the action would be dropped as
   * stale. Activation calls the run's own `onClick`, which is the same
   * call a press makes in `UiSelectionController`, so a link opened
   * from the keyboard and a link opened with the pointer go through one
   * path rather than two.
   *
   * Nothing else is answered. A run cannot
   * hold focus, because focus is a node in `UiFocusManager`, a run has
   * no value to set, and a menu is asked of a node. Returning true for them anyway is deliberate: the id did
   * name a run, so falling through to the node lookup would only find
   * nothing and read as a stale id.
   */
  private applyTextRunAction(action: UiSemanticsAction): boolean {
    const run = textRunOfRecordId(action.id);
    if (run === null) {
      return false;
    }
    if (action.action !== 'click') {
      return true;
    }
    const node = this.graph.getNode(run.nodeId);
    if (node !== undefined && this.semantics.has(action.id)) {
      linkOf(node, run.index)?.onClick?.();
    }
    return true;
  }

  /**
   * Rebuilds the semantics tree, and gathers what moved.
   *
   * The two halves have different triggers — meaning changes when a
   * semantics property or the shape of the tree does, position changes
   * whenever anything is laid out or scrolled — so each is asked for
   * separately and an update is sent only if one of them has something
   * to say. `UiSemanticsUpdate` explains why they travel together
   * anyway.
   */
  private updateSemantics(frame: UiFrame, rebuild: boolean, moved: boolean): void {
    let patches: readonly UiSemanticsPatch[] = EMPTY_PATCHES;
    const listener = this.semanticsListener;
    if (rebuild) {
      if (listener === null) {
        // Nobody is reading it. Building and diffing the tree would be
        // a walk of every node for no one, on frames that are now far
        // more common than they were: `text` marks semantics dirty, so
        // any bound label does this. The work moves to whoever asks.
        this.semanticsStale = true;
      } else {
        patches = this.rescopeSemantics(frame) ?? this.rebuildSemantics();
      }
    }
    if (listener === null) {
      return;
    }
    const boxes =
      patches.length > 0 ? this.patchedSemanticsBoxes(patches) : moved ? this.movedSemanticsBoxes() : EMPTY_BOXES;
    const scrolls = patches.length > 0 || moved ? this.semanticsPlaces.collectScrolls() : EMPTY_SCROLLS;
    if (patches.length > 0 || frame.anyFlags(LAID_AFRESH)) {
      this.owesFarSweep();
    }
    const focused = this.focusManager.focusedNode?.id ?? null;
    const focusMoved = focused !== this.lastFocusedId;
    this.lastFocusedId = focused;
    if (patches.length === 0 && boxes.length === 0 && scrolls.length === 0 && !focusMoved) {
      return;
    }
    listener({ patches, boxes, ...scrollsOf(scrolls), ...(focusMoved ? { focused } : {}) });
  }

  /** Walks the whole tree and diffs it against the last one. */
  private rebuildSemantics(): readonly UiSemanticsPatch[] {
    const previous = this.orderedSemantics();
    const next = buildSemanticsTree(this.layoutRoot(), this.semanticsMemory);
    const patches = dropIndexShifts(previous, next, diffSemantics(previous, next));
    this.storeSemantics(next);
    this.semanticsStale = false;
    return patches;
  }

  /**
   * The patches for a frame that changed what some nodes mean or which
   * nodes there are, without walking the whole tree; null when there is
   * no tree to start from, and it has to be walked in full.
   *
   * Describing every node again for one bound label was 2 ms of every
   * frame a clock ticked, and for one paragraph 11 ms of every Enter in a
   * 5,000-line editor. So a walk starts at the nearest record above each
   * change, a `Button` rather than the `Text` that names it, and inside
   * it a subtree nothing touched keeps its records, renumbered if its
   * siblings moved (see `rewalkSemantics`). What is described is the path
   * down to each change, whatever is new, and everything under a node
   * that came to say something else about what is in it.
   *
   * Where no record is above a change the walk starts at the root: a page
   * whose outer columns mean nothing has its records at the top level,
   * and a row added there used to describe all of it again, 15 ms of a
   * frame at 24,600 nodes.
   *
   * Nothing is committed until every walk is done. Removals are sent
   * first, then the rest in document order, so a record never arrives
   * before its parent.
   */
  private rescopeSemantics(frame: UiFrame): readonly UiSemanticsPatch[] | null {
    if (this.semantics.size === 0 || this.semanticsStale) {
      return null;
    }
    const root = this.layoutRoot();
    const dirty: UiNode[] = [];
    /** Nodes whose own meaning may have changed. */
    const meaning = new Set<UiNode>();
    /** Every changed node and all that is above it, none of which is taken back as it was. */
    const changed = new Set<UiNode>();
    for (const [node, flags] of frame.entries()) {
      if ((flags & (DirtyFlags.Children | DirtyFlags.Semantics)) === 0) {
        continue;
      }
      let top: UiNode | null = node;
      while (top !== null && top !== root && !changed.has(top)) {
        top = top.parent;
      }
      if (top === null) {
        // Not in the tree any more; what it left carries the change. A
        // node is unmarked as it is removed, so this is one marked since.
        continue;
      }
      for (let current: UiNode | null = node; current !== null && !changed.has(current); current = current.parent) {
        changed.add(current);
      }
      dirty.push(node);
      if ((flags & DirtyFlags.Semantics) !== 0) {
        meaning.add(node);
      }
    }

    let owners = new Set<UiNode>();
    for (const node of dirty) {
      const owner = semanticsOwnerOf(node, this.semantics);
      if (owner === null || owners.size === SCOPED_SEMANTICS_OWNERS) {
        // One walk from the top covers every change.
        owners = new Set([root]);
        break;
      }
      owners.add(owner);
    }
    // One walk covers an owner inside another. Deleting the entry being
    // visited is safe mid-iteration; a Set only skips what is not yet reached.
    for (const owner of owners) {
      for (let above = owner.parent; above !== null; above = above.parent) {
        if (owners.has(above)) {
          owners.delete(owner);
          break;
        }
      }
    }

    const positions = new Map<string | null, Map<string, number>>();
    const reuse = {
      previous: this.semantics,
      childrenOf: (parent: string | null): readonly string[] => this.semanticsChildren.get(parent) ?? [],
      positionOf: (parent: string | null, id: string): number => {
        let index = positions.get(parent);
        if (index === undefined) {
          index = new Map((this.semanticsChildren.get(parent) ?? []).map((child, i) => [child, i]));
          positions.set(parent, index);
        }
        return index.get(id) ?? -1;
      },
      memory: this.semanticsMemory,
      changed,
      meaning
    };
    const walks: SemanticsRewalk[] = [];
    for (const owner of owners) {
      if (owner === root) {
        walks.push(rewalkSemanticsRoot(root, reuse));
        continue;
      }
      const before = this.semantics.get(owner.id)!;
      const walked = rewalkSemantics(
        owner,
        before.parent,
        this.semanticsIndexOf(before),
        semanticsInertAbove(owner),
        reuse
      );
      if (walked === null) {
        // A precaution: an owner is a node a walk gives a record.
        return null;
      }
      walks.push(walked);
    }
    return this.commitSemantics(walks);
  }

  /** Takes the walks of one frame into the tree, and says what changed. */
  private commitSemantics(walks: readonly SemanticsRewalk[]): readonly UiSemanticsPatch[] {
    const present = new Set<string>();
    const formerly = new Map<string | null, readonly string[]>();
    for (const walked of walks) {
      for (const [parent, list] of walked.children) {
        formerly.set(parent, this.semanticsChildren.get(parent) ?? []);
        for (const id of list) {
          present.add(id);
        }
      }
    }
    // What left: the children a walked record had and no longer has,
    // anywhere in the walks, with everything under them. A container that
    // stopped meaning anything leaves what was in it to the record above.
    const removals: UiSemanticsPatch[] = [];
    const remove = (id: string): void => {
      removals.push({ op: 'remove', id });
      const children = this.semanticsChildren.get(id) ?? [];
      this.semanticsChildren.delete(id);
      this.semantics.delete(id);
      for (const child of children) {
        if (!present.has(child)) {
          remove(child);
        }
      }
    };
    for (const list of formerly.values()) {
      for (const id of list) {
        if (!present.has(id)) {
          remove(id);
        }
      }
    }

    /** Records that are where they were in the tree, and not where a mirror has them. */
    const resent = new Set<string>();
    for (const walked of walks) {
      for (const [parent, list] of walked.children) {
        const held = formerly.get(parent)!.filter(id => this.semantics.has(id));
        childrenOutOfPlace(held, list, resent);
      }
    }

    const changes: UiSemanticsPatch[] = [];
    /** Whether the same records are still in the same places. */
    let sameShape = removals.length === 0;
    for (const walked of walks) {
      for (const { id, parent, index } of walked.placed) {
        const before = this.semantics.get(id);
        // Described afresh, or taken back as it was.
        const record = walked.records.get(id) ?? before!;
        if (before === undefined) {
          sameShape = false;
          changes.push({ op: 'add', node: record });
          this.semantics.set(id, record);
        } else if (before.parent !== parent || resent.has(id)) {
          sameShape = false;
          const moved = record === before ? { ...before, parent, index } : record;
          changes.push({ op: 'update', node: moved });
          this.semantics.set(id, moved);
        } else if (record !== before && !recordsEqual({ ...before, index: record.index }, record)) {
          changes.push({ op: 'update', node: record });
          this.semantics.set(id, record);
        }
      }
      for (const [parent, list] of walked.children) {
        this.semanticsChildren.set(parent, list);
      }
    }
    if (sameShape && this.semanticsOrdered !== null) {
      // Same key, so the map keeps the document order it already had.
      for (const patch of changes) {
        if (patch.op === 'update') {
          this.semanticsOrdered.set(patch.node.id, patch.node);
        }
      }
    } else {
      this.semanticsOrdered = null;
    }
    return [...removals, ...changes];
  }

  /**
   * The boxes for a frame that moved something but changed no meaning:
   * all of them when it is the first move after a rest, and otherwise
   * only the focused node's, with the sweep owed for when the moving
   * stops (`SEMANTICS_SETTLE_MS`), or for when the boxes have been stale
   * too long (`SEMANTICS_MOST_STALE_MS`).
   *
   * A pan or a zoom moves every box under the camera on every frame. In
   * Atelier, a board of three dozen screens panned at 15%, the sweep was
   * 3 to 4 ms of a 4 to 6 ms frame, with frames to 13 ms, past a 120 Hz
   * display's 8.3; and the main thread wrote four styles on each of 545
   * elements per frame, which in Chromium was 45% of that thread while
   * it also had the wheel events to deliver. Nobody reads the rectangle
   * of an element that is moving under a pan: a screen reader's cursor
   * is on what it rests on. The focused node is the exception, since its
   * focus ring is drawn from its element, so it moves every frame.
   */
  private movedSemanticsBoxes(): readonly UiSemanticsBox[] {
    const at = now();
    const resting = at - this.semanticsMovedAt > SEMANTICS_SETTLE_MS;
    this.semanticsMovedAt = at;
    if (resting || at - this.semanticsSweptAt > SEMANTICS_MOST_STALE_MS) {
      return this.sweepSemanticsBoxes();
    }
    if (this.semanticsSweepTimer === null) {
      this.scheduleSemanticsSweep(SEMANTICS_SETTLE_MS);
    }
    return this.semanticsPlaces.focusedBox();
  }

  /**
   * The boxes for a frame that changed some records: all of them when it
   * is the first such frame after a rest, and otherwise those of the
   * records it patched and of the focused node, with the sweep owed for
   * later exactly as `movedSemanticsBoxes` owes it.
   *
   * A scrolled lazy list or grid mounts and drops rows on most frames, so
   * each was a frame with patches, and swept: a data grid sent 1,135
   * boxes a frame for the 344 records it patched, which is the cost
   * `movedSemanticsBoxes` exists to keep off the main thread.
   *
   * A patched record's box goes whether or not it is on screen. An
   * element the mirror has only now made has no position at all until it
   * is told one, and a moving run may bring it into view before the sweep.
   */
  private patchedSemanticsBoxes(patches: readonly UiSemanticsPatch[]): readonly UiSemanticsBox[] {
    const at = now();
    const resting = at - this.semanticsPatchedAt > SEMANTICS_SETTLE_MS;
    this.semanticsPatchedAt = at;
    for (const patch of patches) {
      if (patch.op === 'remove') {
        // Its element went with the box it had. A node hidden and shown
        // again keeps its id and its place, and compared with the old box
        // its new element would never be given one.
        this.semanticsPlaces.forget(patch.id);
      }
    }
    if (resting || at - this.semanticsSweptAt > SEMANTICS_MOST_STALE_MS) {
      return this.sweepSemanticsBoxes();
    }
    this.semanticsMovedAt = at;
    if (this.semanticsSweepTimer === null) {
      this.scheduleSemanticsSweep(SEMANTICS_SETTLE_MS);
    }
    const changed = [...this.semanticsPlaces.focusedBox()];
    for (const patch of patches) {
      if (patch.op === 'remove') {
        continue;
      }
      // A run's record has no node of its own, and no box in a sweep either.
      const node = this.graph.getNode(patch.node.id);
      const box = node === undefined ? null : this.semanticsPlaces.boxOf(node);
      if (box !== null) {
        changed.push(box);
      }
    }
    return changed;
  }

  /** Sweeps the boxes once the moving has stopped, and sends what changed. */
  private scheduleSemanticsSweep(wait: number): void {
    this.semanticsSweepTimer = setTimeout(
      () => {
        this.semanticsSweepTimer = null;
        const listener = this.semanticsListener;
        if (listener === null) {
          return;
        }
        const left = this.semanticsMovedAt + SEMANTICS_SETTLE_MS - now();
        if (left > 0) {
          this.scheduleSemanticsSweep(left);
          return;
        }
        const boxes = this.sweepSemanticsBoxes();
        if (boxes.length > 0) {
          listener({ patches: EMPTY_PATCHES, boxes });
        }
      },
      Math.max(1, wait)
    );
  }

  private sweepSemanticsBoxes(): UiSemanticsBox[] {
    this.semanticsSweptAt = now();
    if (this.semanticsSweepTimer !== null) {
      clearTimeout(this.semanticsSweepTimer);
      this.semanticsSweepTimer = null;
    }
    return this.semanticsPlaces.sweep();
  }

  /**
   * Something was laid out: what is out of sight in the scroll containers
   * is walked again (`SemanticsPlaces.sweepFar`) once the layout has
   * rested, or after a while if it does not.
   */
  private owesFarSweep(): void {
    if (!this.semanticsPlaces.scrolls) {
      return;
    }
    const at = now();
    this.semanticsFarAskedAt ??= at;
    this.semanticsFarAt = Math.min(at + SEMANTICS_FAR_REST_MS, this.semanticsFarAskedAt + SEMANTICS_FAR_MOST_MS);
    if (!this.background.has(this.farJob)) {
      this.background.post(this.farJob);
    }
  }

  private readonly farJob: BackgroundJob = {
    run: deadline => {
      const listener = this.semanticsListener;
      if (listener === null || this.root === undefined) {
        return false;
      }
      if (!this.semanticsPlaces.farUnderWay) {
        if (now() < this.semanticsFarAt) {
          return this.semanticsFarAt;
        }
        this.semanticsFarAskedAt = null;
      }
      const more = this.semanticsPlaces.sweepFar(
        boxes => listener({ patches: EMPTY_PATCHES, boxes }),
        () => now() < deadline
      );
      // Laid out again while it was being walked: once more, after that.
      return more || (this.semanticsFarAskedAt === null ? false : this.semanticsFarAt);
    }
  };

  /**
   * Whether a box in viewport coordinates overlaps the canvas at all.
   *
   * Generous by a margin, so that something a scroll is about to bring
   * in has its rectangle before it arrives rather than one frame after.
   */
  private onScreen(box: LayoutBox): boolean {
    return (
      box.x < this.width + SEMANTICS_VIEWPORT_MARGIN &&
      box.y < this.height + SEMANTICS_VIEWPORT_MARGIN &&
      box.x + box.width > -SEMANTICS_VIEWPORT_MARGIN &&
      box.y + box.height > -SEMANTICS_VIEWPORT_MARGIN
    );
  }

  /** Scrolls every scroll container above `node` so a node-local box is visible. */
  private revealBox(node: UiNode, box: { x: number; y: number; width: number; height: number }): void {
    for (const adjustment of this.engine.revealAdjustments(node, 0, box)) {
      // On every keystroke, so it must land at once: a spring here
      // would leave the caret trailing the text being typed.
      this.smoothScroller.stop(adjustment.container);
      adjustment.container.setProperty('scrollX', adjustment.scrollX);
      adjustment.container.setProperty('scrollY', adjustment.scrollY);
      this.graph.markDirty(adjustment.container, DirtyFlags.Transform);
    }
  }

  /**
   * With the inspector on, a hover change repaints (the overlay follows
   * the pointer) and re-explains the hovered node for the listener.
   */
  private handleHoverChange(node: UiNode | null): void {
    this.sendCursor();
    this.sendScrollability();
    if (!this.inspector.isEnabled || !this.inspector.setHovered(node)) {
      return;
    }
    this.sendInspection();
    if (this.root !== undefined) {
      this.graph.markDirty(this.root, DirtyFlags.Paint);
    }
  }

  /**
   * Scrolling backed directly by layout records and node properties.
   *
   * The layout engine clamps scrollX/scrollY against content size on
   * every pass, so writing the raw offset here is enough.
   */
  private createScrollSink(): ScrollSink {
    // Where a container is going, not where the last layout left it: a
    // scroll written since that layout is in the property, and several
    // wheel steps arrive between two frames whenever a device sends
    // faster than the display draws. Each was added to the record's
    // offset, so each overwrote the last and most of a flick was lost.
    // Clamped, so an overshoot past either end isn't banked.
    const going = (node: UiNode, record: LayoutRecord, axis: 'x' | 'y'): number => {
      const written = node.getProperty(axis === 'x' ? 'scrollX' : 'scrollY');
      const offset = typeof written === 'number' ? written : axis === 'x' ? record.scrollX : record.scrollY;
      const { min, max } = scrollBounds(record, axis);
      return Math.min(Math.max(offset, min), max);
    };
    // What the controllers are told is measured from the low end of the
    // bounds, so every container reads to them as [0, range] and their
    // arithmetic (room left, a paced target, a thumb drag) is the same
    // in both directions. They only ever write deltas back, which mean
    // the same in either frame. A right-to-left container's real offset
    // runs from minus its overflow up to 0; see `scrollBounds`.
    const fromLow = (node: UiNode, record: LayoutRecord, axis: 'x' | 'y'): number =>
      going(node, record, axis) - scrollBounds(record, axis).min;
    return {
      containerState: (node): ScrollContainerState | undefined => {
        const record = this.engine.recordFor(node);
        if (record === undefined) {
          return undefined;
        }
        return {
          scrollX: fromLow(node, record, 'x'),
          scrollY: fromLow(node, record, 'y'),
          maxScrollX: scrollRange(record, 'x'),
          maxScrollY: scrollRange(record, 'y'),
          horizontal: node.getProperty('direction') === 'row' || node.type === UiNodeType.Row,
          viewportWidth: record.width,
          viewportHeight: record.height
        };
      },
      scrollBy: (node, dx, dy, behavior): void => {
        const record = this.engine.recordFor(node);
        if (record === undefined) {
          return;
        }
        // Every scroll a person makes comes through here, and none the
        // application makes: a container that snaps waits to settle.
        this.scrollSnapper.scrolled(node);
        this.services.get(ScrollService).noteByHand(node);
        if (behavior === 'smooth') {
          // The smooth path adds to where the container is *going*, so
          // it needs the effective offset only as a starting point.
          if (dx !== 0) {
            this.smoothScroller.scrollBy(node, 'scrollX', dx, going(node, record, 'x'));
          }
          if (dy !== 0) {
            this.smoothScroller.scrollBy(node, 'scrollY', dy, going(node, record, 'y'));
          }
          return;
        }
        // An instant scroll wins over one in flight rather than racing
        // it: a thumb drag reads the offset back on every pointer move
        // and would chase a moving value.
        this.smoothScroller.stop(node);
        if (dx !== 0) {
          node.setProperty('scrollX', going(node, record, 'x') + dx);
        }
        if (dy !== 0) {
          node.setProperty('scrollY', going(node, record, 'y') + dy);
        }
        this.graph.markDirty(node, DirtyFlags.Transform);
      },
      scrollContainers: () => this.engine.scrollContainers(),
      revealScrollbars: (node): void => {
        // A pointer moving along a bar that is already up asks for this
        // on every move; marking the container each time drew all of it
        // again, the whole surface for a grid that fills it.
        if (this.engine.revealScrollbars(node)) {
          this.graph.markDirty(node, DirtyFlags.Paint);
        }
      },
      scrollbar: (node, axis) => {
        const record = this.engine.recordFor(node);
        return record === undefined ? null : scrollbarThumb(record, axis);
      }
    };
  }

  /** Where the container the wheel last scrolled is; see `FrameMetrics.wheelScroll`. */
  private wheelScroll(): { readonly x: number; readonly y: number } | null {
    const node = this.input.wheel.lastScrolled;
    const record = node === null ? undefined : this.engine.recordFor(node);
    return record === undefined ? null : { x: record.scrollX, y: record.scrollY };
  }

  /**
   * Work that must happen before the frame's dirty set is snapshotted.
   *
   * Environment propagation belongs here and nowhere else: rebuilding a
   * node's environment marks its descendants dirty, and those nodes
   * have to be in the frame that is about to be collected. Run after
   * collection it saw an already-drained set and silently did nothing,
   * so a theme change never reached descendants at all.
   */
  /**
   * The phases that run before the frame's dirty set is snapshotted.
   *
   * Both produce dirt of their own — applying a patch updates bound
   * properties, rebuilding an environment marks descendants — and those
   * nodes have to belong to the frame about to be collected. Run after
   * collection, the environment phase saw an already-drained set and
   * silently did nothing, so a theme change never reached descendants.
   */
  private runPreCollectPhases(time: number): void {
    this.frameBegan = now();
    this.background.frameStarted(this.frameBegan);
    this.phaseTimings = emptyPhaseTimings();
    this.frameTime = time;
    // The wheel's steps since the last frame, as one (see `wheel`), before
    // anything reads what they change: a smooth scroll they start ticks below.
    this.releaseWheel();
    this.readerScrolled = false;

    // Animation first: every phase after this one reads values a tick
    // may have just written. `hasWork` is a set's size, so an app with
    // nothing running reports 0 without so much as reading the clock —
    // and, because `scheduleAnimationTick` arms nothing when the
    // driver is empty, an idle app runs no frames for this to be
    // reported on at all.
    this.phaseTimings.ticks = this.timePhase(
      'ticks',
      () => this.visible && this.animations.isRunning,
      () => this.animations.advance(time)
    );
    // Asked after the tick, not before: an animation that finished
    // just now must not arm a frame nothing will use, and one that
    // started during it must.
    this.scheduleAnimationTick(time);
    // A lifted node whose motion the tick just ended is put back on this frame, even if the tick wrote nothing.
    this.motionLifts.markEnded(this.animations);

    this.phaseTimings.patches = this.timePhase(
      'patches',
      () => this.replicas.some(replica => replica.hasPendingPatches),
      () => {
        for (const replica of this.replicas) {
          replica.flush();
        }
      }
    );

    this.phaseTimings.environment = this.timePhase(
      'environment',
      () => this.graph.hasEnvironmentDirty(),
      () => this.graph.processEnvironmentDirty()
    );

    // A trackpad's steps, paced over frames (see `UiWheelController.advance`).
    // Before the lazy lists read the offset, so the rows this frame's step
    // reveals are built on it.
    if (this.input.wheel.advance(time)) {
      this.scheduler.wake();
    }
    // A selection dragged to a container's edge scrolls it, and the
    // selection follows what the scroll brings under the pointer: the
    // last move is replayed against the layout last frame's scroll made,
    // and then this frame's scroll is taken. A pointer held still at the
    // edge sends no moves, so frames are kept coming while it scrolls.
    const drag = this.input.pointer.selectionDrag;
    if (drag !== null) {
      this.input.pointer.repeatSelectionMove();
    }
    if (this.selectionScroller.advance(drag, time)) {
      this.scheduler.wake();
    }

    // Lazy lists decide which rows to mount from the scroll offset the
    // frame is about to lay out with, so rows a scroll reveals are built,
    // measured and painted on that same frame.
    this.phaseTimings.virtualize = this.timePhase(
      'virtualize',
      () => this.hasVirtualWindows(),
      () => this.updateVirtualWindows()
    );
  }

  private hasVirtualWindows(): boolean {
    for (const node of this.engine.scrollContainers()) {
      if (node.properties.get(VIRTUAL_WINDOW_PROP) instanceof UiVirtualWindow) {
        return true;
      }
      if (node.properties.get(VIRTUAL_SHEET_PROP) !== undefined) {
        return true;
      }
    }
    return false;
  }

  /**
   * Advances every lazy list's window: reports the container's scroll
   * offset and viewport, and the measured extent of each mounted item,
   * then applies any scroll adjustment the window asks for to keep its
   * first item anchored while estimates above it are corrected.
   */
  private updateVirtualWindows(): void {
    for (const node of this.engine.scrollContainers()) {
      this.updateVirtualSheet(node);
      const window = node.properties.get(VIRTUAL_WINDOW_PROP);
      if (!(window instanceof UiVirtualWindow)) {
        continue;
      }
      const rec = this.engine.recordFor(node);
      if (rec === undefined) {
        continue;
      }
      const column = window.axis === 'column';
      // A wheel may have written a newer offset than the record holds.
      const scrollProp = node.properties.get(column ? 'scrollY' : 'scrollX');
      const offset = typeof scrollProp === 'number' ? scrollProp : column ? rec.scrollY : rec.scrollX;
      // The window counts from the list's start. A row that reads right
      // to left starts at its right edge and scrolls there with a
      // negative offset, so the distance from its start is the offset
      // negated, and so is any correction the window hands back.
      const sign = !column && scrollsFromRight(rec) ? -1 : 1;
      const scroll = sign * offset;
      const measures: VirtualItemMeasure[] = [];
      const lead = this.collectVirtualMeasures(node, column, measures);
      const result = window.update({ scroll, extent: column ? rec.height : rec.width, lead }, measures);
      if (result.scrollAdjust !== 0) {
        const axis = column ? 'scrollY' : 'scrollX';
        const adjust = sign * result.scrollAdjust;
        node.setProperty(axis, offset + adjust);
        this.graph.markDirty(node, DirtyFlags.Transform);
        // This is a coordinate correction, not a scroll: the content
        // above moved, so the viewport moves with it to keep the same
        // row under the eye. A running scroll therefore has to have
        // *both* ends shifted — the write above would otherwise be
        // overwritten by the animation's next tick and the list would
        // slip by this much every frame, which is the jitter anchoring
        // exists to prevent.
        this.smoothScroller.adjust(node, axis, adjust);
      }
      // A row scrolled to before it was measured is put right once it
      // has been, which takes the frame after this one: wake for it,
      // since nothing else may.
      if (window.holding) {
        this.scheduler.wake();
      }
    }
  }

  /**
   * Advances a two-axis window, which needs both scroll offsets and
   * neither a measurement nor an anchor.
   *
   * A `LazySheet` is told its row height and column width, so the
   * offset of every cell is exact and the window is arithmetic. There
   * is nothing here to correct and so nothing to adjust the scroll by:
   * the rows and columns a scroll reveals are placed correctly on the
   * frame that reveals them.
   */
  private updateVirtualSheet(node: UiNode): void {
    // By being there rather than by `instanceof`, which would put the
    // sheet's whole class in every render worker for a name to test.
    const sheet = node.properties.get(VIRTUAL_SHEET_PROP) as UiVirtualSheet | undefined;
    if (sheet === undefined) {
      return;
    }
    const rec = this.engine.recordFor(node);
    if (rec === undefined) {
      return;
    }
    // A wheel may have written newer offsets than the record holds.
    const x = node.properties.get('scrollX');
    const y = node.properties.get('scrollY');
    // Counted from the sheet's start, as a lazy row's window is: a
    // sheet that reads right to left starts at its right edge and
    // scrolls there with a negative offset.
    const sign = scrollsFromRight(rec) ? -1 : 1;
    sheet.update({
      scrollX: sign * (typeof x === 'number' ? x : rec.scrollX),
      scrollY: typeof y === 'number' ? y : rec.scrollY,
      width: rec.width,
      height: rec.height,
      // So a point it is asked about is read from the right edge too.
      fromRight: sign < 0
    });
  }

  /**
   * Measures the mounted items, and returns the extent of the content
   * above the first of them — a lazy grid's header.
   *
   * A lazy grid puts its rows inside one Grid, so that the header and
   * every row share its tracks; the rows are that grid's children
   * rather than the scroll container's, which is why the walk goes
   * through a Grid as it goes through a Fragment.
   */
  private collectVirtualMeasures(parent: UiNode, column: boolean, out: VirtualItemMeasure[]): number {
    let lead = 0;
    for (let child = parent.firstChild; child !== null; child = child.nextSibling) {
      const index = child.properties.get(VIRTUAL_INDEX_PROP);
      if (typeof index !== 'number') {
        if (child.type === UiNodeType.Fragment || child.type === UiNodeType.Grid) {
          lead += this.collectVirtualMeasures(child, column, out);
          continue;
        }
        if (child.properties.get(VIRTUAL_LEAD_PROP) === true) {
          lead += this.extentOf(child, column);
        }
        continue;
      }
      const rec = this.engine.recordFor(child);
      if (rec === undefined) {
        continue;
      }
      const extent = this.extentOf(child, column);
      // A row whose components wait for a later task (`staged`) is laid
      // out empty, hidden until they have run and changed when they do.
      // Its height then is nobody's: taken for the row's, a list on a slow
      // machine opened some twenty rows down, past rows it had none for,
      // and could not be scrolled back to them.
      if (extent === 0 && (child.properties.get('visible') === false || child.dirtyFlags !== DirtyFlags.None)) {
        continue;
      }
      out.push({ index, extent });
    }
    return lead;
  }

  /** A node's outer extent along the list's axis. */
  private extentOf(node: UiNode, column: boolean): number {
    const rec = this.engine.recordFor(node);
    if (rec === undefined) {
      return 0;
    }
    return column
      ? rec.measuredHeight + rec.marginTop + rec.marginBottom
      : rec.measuredWidth + rec.marginLeft + rec.marginRight;
  }

  /**
   * Tells the layout listeners what moved, and lays out again for as
   * long as what they do in answer needs it, so the frame paints the
   * layout they settle on rather than the one they were told about.
   *
   * The browser's answer to the same problem. A `ResizeObserver`
   * callback runs after layout and before paint, and when it changes
   * layout the browser lays out again before it paints rather than
   * showing the stale boxes for a frame. The listeners here are
   * `breakpoint`, `sizeContainer` (and so `Responsive`),
   * `scrollPosition`, `autoFocus` and anything else on `host.onLayout`.
   * Before this a page whose breakpoint gave it wide padding was
   * painted with its narrow padding on the frame it appeared, and
   * jumped 16 px on the next.
   *
   * A pass after the first lays out only what the listeners dirtied,
   * the same incremental pass any frame runs, and then tells only the
   * listeners whose boxes it changed. A frame whose listeners wrote
   * nothing that lays out, which is almost every frame, runs no second
   * pass: it pays one look at the dirty set.
   *
   * **Bounded.** Listeners that keep moving each other's boxes would
   * otherwise never let the frame paint. ResizeObserver bounds its loop
   * by tree depth; this one is bounded by count, `MAX_LAYOUT_PASSES` in
   * all, which is easier to reason about and more than a real chain
   * needs (a breakpoint inside a `Responsive` inside a `Responsive` is
   * four passes). Past it the frame paints what it has, the rest waits
   * for the next frame as it always used to, and a warning says so
   * once, as the browser's "ResizeObserver loop completed with
   * undelivered notifications" does.
   *
   * **Reveals wait for the end.** `autoFocus` takes focus from a layout
   * listener, on its node's first layout, and focus reveals the node:
   * revealed from the first pass's boxes, it scrolled to where the node
   * was before a breakpoint moved it. A reveal asked for while the
   * listeners run is applied once they are quiet, from final boxes, and
   * its scroll laid out like any other write. So is the focus a hot
   * reload restores, after the listeners rather than before because
   * `autoFocus` is one of them and the restore has to be the last word:
   * every node in a subtree a reload replaced has its first layout on
   * this frame.
   */
  private settleLayout(
    frame: UiFrame,
    root: UiNode,
    laidOut: boolean,
    anchor: ScrollAnchor | null = null,
    held: readonly HeldPoint[] = []
  ): SettledLayout {
    const stats = this.engine.stats;
    const settled: SettledLayout = {
      frame,
      passes: laidOut ? 1 : 0,
      measured: laidOut ? stats.measured : 0,
      relayoutRoots: laidOut && !stats.fullLayout ? stats.relayoutRoots : 0
    };
    let fromRoot = laidOut && stats.fullLayout;
    const read = (node: UiNode) => {
      const record = this.engine.recordFor(node);
      return {
        // The box `layoutBox` answers, so an `onLayout` listener is
        // told when a transform above its node moves it on screen, as
        // a scroll already does.
        box: this.engine.screenBox(node),
        scrollX: record?.scrollX ?? 0,
        scrollY: record?.scrollY ?? 0
      };
    };
    // The node's place in the layout, read off its record: what a pan
    // or a scroll above it leaves alone (see `LayoutNotifier.addFlow`).
    const readFlow = (node: UiNode) => {
      const record = this.engine.recordFor(node);
      return {
        box: record === undefined ? NO_BOX : this.engine.worldBox(node),
        scrollX: record?.scrollX ?? 0,
        scrollY: record?.scrollY ?? 0
      };
    };
    this.deferredReveals = [];
    try {
      for (;;) {
        // Texts whose `fitText.group` took another size after they were measured: laid out again at it, in this
        // frame, as the app's linked texts step to the size the service's map hands them.
        for (const refit of this.engine.takeRefits()) {
          this.graph.markDirty(refit, DirtyFlags.Layout | DirtyFlags.Paint);
        }
        // Nothing listening means nothing walked.
        if (!this.layoutNotifier.isEmpty()) {
          this.services.get(FrameService).tellLayoutListeners(() =>
            this.layoutNotifier.notify(read, readFlow, {
              version: this.engine.flowVersion,
              scrolled: this.engine.takeScrolled()
            })
          );
        }
        // The boxes have settled: the focused node's scroll container
        // scrolls by however far the layout moved it, so what grew or
        // shrank above it does not move it out from under the caret and
        // the pointer. Once a frame, then the listeners hear the scroll.
        if (anchor !== null && !this.layoutPending()) {
          const held = this.engine.anchorAdjustment(anchor);
          anchor = null;
          if (held !== null) {
            this.smoothScroller.stop(held.container);
            held.container.setProperty('scrollY', held.scrollY);
            this.graph.markDirty(held.container, DirtyFlags.Transform);
            const scrolled = this.scheduler.recollect(frame);
            settled.frame = settled.frame.merged(scrolled);
            this.phaseTimings.layout += this.timePhase(
              'layout',
              () => true,
              () => this.engine.layoutForFrame(scrolled, this.constraints, root)
            );
            continue;
          }
        }
        // The same for what `keepInPlace` holds, on both axes and up
        // through every scroll container: a panel that folded beside
        // it or a column that re-centred does not move it from under
        // the pointer. After the focus anchor, so the two do not fight
        // over one container: the held node is the one just clicked.
        if (held.length > 0 && !this.layoutPending()) {
          const adjustments = held.flatMap(point => this.engine.holdAdjustments(point.node, point.before, point.at));
          held = [];
          if (adjustments.length > 0) {
            for (const adjustment of adjustments) {
              this.smoothScroller.stop(adjustment.container);
              adjustment.container.setProperty('scrollX', adjustment.scrollX);
              adjustment.container.setProperty('scrollY', adjustment.scrollY);
              this.graph.markDirty(adjustment.container, DirtyFlags.Transform);
            }
            const scrolled = this.scheduler.recollect(frame);
            settled.frame = settled.frame.merged(scrolled);
            this.phaseTimings.layout += this.timePhase(
              'layout',
              () => true,
              () => this.engine.layoutForFrame(scrolled, this.constraints, root)
            );
            continue;
          }
        }
        if (!this.layoutPending()) {
          this.finishSettling(settled.passes > 0);
          if (!this.layoutPending()) {
            break;
          }
        }
        if (settled.passes >= MAX_LAYOUT_PASSES) {
          this.warnLayoutPasses();
          this.finishSettling(true);
          break;
        }
        // A listener's write can be inherited (a theme, a font size), so
        // what it changes for the subtree is worked out first, as the
        // frame does before its own layout.
        this.phaseTimings.environment += this.timePhase(
          'environment',
          () => this.graph.hasEnvironmentDirty(),
          () => this.graph.processEnvironmentDirty()
        );
        const more = this.scheduler.recollect(frame);
        settled.frame = settled.frame.merged(more);
        this.phaseTimings.layout += this.timePhase(
          'layout',
          () => true,
          () => this.engine.layoutForFrame(more, this.constraints, root)
        );
        settled.passes++;
        settled.measured += stats.measured;
        settled.relayoutRoots += stats.fullLayout ? 0 : stats.relayoutRoots;
        fromRoot ||= stats.fullLayout;
      }
    } finally {
      this.deferredReveals = null;
    }
    // Zero means the frame ran from the root, as one pass reports it.
    if (fromRoot) {
      settled.relayoutRoots = 0;
    }
    return settled;
  }

  /**
   * Whether something written since the frame was collected has to be
   * laid out before the frame paints: the same flags that make a frame
   * lay out, or an inherited value still to be handed down.
   */
  private layoutPending(): boolean {
    return this.graph.hasEnvironmentDirty() || this.graph.getDirtyNodes().anyFlags(LAYOUT_DIRT);
  }

  /** Applies what waits for settled boxes: a reload's focus, then the reveals asked for. */
  private finishSettling(laidOut: boolean): void {
    const reveals = this.deferredReveals ?? [];
    this.deferredReveals = null;
    if (this.restoringFocus && laidOut) {
      this.restoringFocus = false;
      this.restoreFocusAfterReload();
    }
    for (const { node, padding } of reveals) {
      // A node taken out by the listeners that asked has nothing to show.
      if (this.engine.recordFor(node) !== undefined) {
        this.scrollIntoView(node, padding);
      }
    }
    this.deferredReveals = [];
  }

  private warnLayoutPasses(): void {
    if (this.warnedLayoutPasses) {
      return;
    }
    this.warnedLayoutPasses = true;
    console.warn(
      `Gesso: a frame laid out ${MAX_LAYOUT_PASSES} times and its layout listeners were still changing it, so it ` +
        `was painted unsettled and the rest left for the next frame. Something on \`host.onLayout\` (a ` +
        `breakpoint, a sizeContainer, a Responsive, a modifier of your own) is writing a property that changes ` +
        `the box it is listening to, back and forth. Shown once.`
    );
  }

  /** `node` or its nearest ancestor that is invisible, or null for none, remembered in `known` for the pass. */
  private hiddenBy(node: UiNode, known: Map<UiNode, UiNode | null>): UiNode | null {
    const seen = known.get(node);
    if (seen !== undefined) {
      return seen;
    }
    const hider =
      node.properties.get('visible') === false ? node : node.parent === null ? null : this.hiddenBy(node.parent, known);
    known.set(node, hider);
    return hider;
  }

  /**
   * Holds each subtree that declares `holdUnseen` while it cannot be
   * read, and lets it go on the frame it can (see `UiGraph.hold`).
   *
   * Decided after the frame is drawn, from where it was drawn: a subtree
   * is only ever held once it has been laid out and painted, so what is
   * kept of it is what it showed, and one let go catches up on the next
   * frame, which its own marks arm. Only frames that moved or laid
   * something out can change the answer, so the rest pay nothing; a
   * subtree under an invisible node keeps its answer until that is shown.
   *
   * A frame that only scrolled judges only the nodes it may have carried
   * across an edge. Each node judged keeps how far it could go before where
   * it stands changes (`holdSlack`), and such a frame adds up how far any
   * scroll can have carried anything (`holdTravel`). A page of flows is
   * hundreds of held pictures under one list, and walking each to the
   * screen on every frame of a scroll was half of each frame.
   *
   * An `onChange` put in another's place is told where the node stands,
   * though that did not change: a list built again keeps its nodes and
   * gives each a listener of its own, which has heard nothing yet. A
   * design tool's tiles each wait to hear that they are in view before
   * they show their picture, and every one built again by a save stayed
   * blank until it was panned out of view and back.
   */
  private updateHolds(frame: UiFrame, laidOut: boolean, moved: LayoutMoves): void {
    const told: HoldPass['told'] = [];
    const replaced: UiNode[] = [];
    this.judgeHolds(frame, laidOut, moved, told, replaced);
    for (const node of replaced) {
      const state = this.holdable.get(node);
      const tell = holdListener(node);
      // One told in this pass has heard already; one never laid out hears once it is.
      if (state !== undefined && state !== null && tell !== undefined && this.holdTold.get(node) !== tell) {
        this.holdTold.set(node, tell);
        told.push({ tell, state });
      }
    }
    for (const { tell, state } of told) {
      try {
        tell(state);
      } catch (error) {
        console.error('A holdUnseen onChange threw', error);
      }
    }
  }

  /** `updateHolds`, but for the telling: who is to be told is put in `told`, and each node whose `onChange` is another one in `replaced`. */
  private judgeHolds(
    frame: UiFrame,
    laidOut: boolean,
    moved: LayoutMoves,
    told: HoldPass['told'],
    replaced: UiNode[]
  ): void {
    let found = false;
    let changedHow = false;
    // `holdUnseen` is written with `Properties`, so only a node marked so can have just declared it.
    for (const [node, flags] of frame.entries()) {
      if ((flags & DirtyFlags.Properties) === 0 || node.properties.get('holdUnseen') === undefined) {
        continue;
      }
      if (this.holdable.has(node)) {
        changedHow = true;
        if (holdListener(node) !== this.holdTold.get(node)) {
          replaced.push(node);
        }
      } else {
        this.holdable.set(node, null);
        found = true;
      }
    }
    // Asked on every frame, before any is passed over: a frame that moved a box, or anything no entry in `moved`
    // describes, may have moved a held node any distance, and the slack kept is no longer to be read.
    if (
      !moved.complete ||
      moved.nodes.size > 0 ||
      changedHow ||
      this.width !== this.holdViewport.width ||
      this.height !== this.holdViewport.height
    ) {
      this.holdSlackKept = false;
    }
    // A node that hid held ones shown again, or gone: what was under it is judged again, on a frame that may lay
    // nothing out, as showing it does not.
    let shownAgain = false;
    for (const hider of this.holdHiders) {
      if (hider.properties.get('visible') !== false || this.graph.getNode(hider.id) !== hider) {
        shownAgain = true;
        break;
      }
    }
    if (this.holdable.size === 0 || (!laidOut && !found && !shownAgain)) {
      return;
    }
    // Every one under an invisible node (a design tool's board under its player): each keeps its answer until that
    // is shown, so the walk would pass over each, and on each frame of a spinner in the player it passed over all.
    // One taken away meanwhile is let go once that is shown, or gone.
    if (!found && !shownAgain && this.hiddenHolds.size === this.holdable.size) {
      return;
    }
    if (shownAgain) {
      this.hiddenHolds.clear();
      this.holdHiders.clear();
    }
    const travel = this.holdSlackKept && !found && !shownAgain ? this.scrollTravel() : null;
    if (travel === null) {
      this.startHoldSlack();
    } else {
      this.holdTravel += travel;
    }
    const pass: HoldPass = { hiders: new Map(), ways: new Map(), told };
    for (const [node, was] of this.holdable) {
      const until = travel === null ? undefined : this.holdSlack.get(node);
      if (until !== undefined && this.holdTravel < until) {
        continue;
      }
      this.judgeHold(node, was, pass);
    }
  }

  /** Judges every node again from here: its slack measured afresh, and each scroll container's offset taken. */
  private startHoldSlack(): void {
    this.holdTravel = 0;
    this.holdSlack.clear();
    this.holdScrolls = new Map();
    for (const node of this.engine.scrollContainers()) {
      const rec = this.engine.recordFor(node);
      if (rec !== undefined) {
        this.holdScrolls.set(node, { x: rec.scrollable ? rec.scrollX : 0, y: rec.scrollable ? rec.scrollY : 0 });
      }
    }
    this.holdViewport = { width: this.width, height: this.height };
    this.holdSlackKept = true;
  }

  /**
   * How far, at most, the scrolls since the last pass carried anything on the screen, on either axis: each
   * container's own change, added up, since one scrolled inside another carries what it holds by both. Null
   * where that cannot be told so simply, and every node is judged: a container met for the first time, or one
   * under a transform (or with one), which scales or turns what its scroll moves.
   */
  private scrollTravel(): number | null {
    let travel = 0;
    for (const node of this.engine.scrollContainers()) {
      const rec = this.engine.recordFor(node);
      if (rec === undefined) {
        continue;
      }
      const was = this.holdScrolls.get(node);
      if (was === undefined) {
        return null;
      }
      const x = rec.scrollable ? rec.scrollX : 0;
      const y = rec.scrollable ? rec.scrollY : 0;
      if (x === was.x && y === was.y) {
        continue;
      }
      if (transformedFrom(node)) {
        return null;
      }
      travel += Math.max(Math.abs(x - was.x), Math.abs(y - was.y));
      was.x = x;
      was.y = y;
    }
    return travel;
  }

  /** Where one node that declares `holdUnseen` stands now: held or let go, told if that changed, its slack kept. */
  private judgeHold(node: UiNode, was: UiHoldState | null, pass: HoldPass): void {
    const how = node.properties.get('holdUnseen') as UiHoldUnseen | undefined;
    if (how === undefined || this.graph.getNode(node.id) !== node) {
      this.graph.release(node);
      this.holdable.delete(node);
      this.hiddenHolds.delete(node);
      this.holdSlack.delete(node);
      return;
    }
    if (this.hiddenHolds.has(node)) {
      return;
    }
    // Under an invisible node it is not drawn, so nothing about where it stands can be read: it keeps what it was
    // told until that is shown. A design tool's board under its player is thousands of frames, laid out on every
    // frame of the player's, and walked to the screen on each it cost the player most of every frame. Found once,
    // it is passed over until then (`hiddenHolds`). One not told yet is told where it starts, as anywhere.
    const hider = was === null ? null : this.hiddenBy(node, pass.hiders);
    if (hider !== null) {
      this.hiddenHolds.set(node, hider);
      this.holdHiders.add(hider);
      return;
    }
    const rec = this.engine.recordFor(node);
    if (rec === undefined || !(rec.width > 0) || !(rec.height > 0)) {
      this.holdSlack.delete(node);
      return;
    }
    // Every held node's ancestors' way to the screen, worked out once for all of them: a board's frames share
    // the camera and the column above it, which `screenBox` walked again for each (`screenBoxVia`).
    const box = this.engine.screenBoxVia(node, pass.ways);
    const margin = how === true ? 0 : (how.margin ?? 0);
    const below = how === true ? 0 : (how.belowScale ?? 0);
    const inView =
      box.x + box.width > -margin &&
      box.y + box.height > -margin &&
      box.x < this.width + margin &&
      box.y < this.height + margin;
    const state: UiHoldState = !inView ? 'away' : box.width / rec.width >= below ? 'seen' : 'small';
    this.holdSlack.set(node, this.holdTravel + holdSlackOf(box, margin, inView, this.width, this.height));
    if (state === 'seen' || (how !== true && how.hold === false)) {
      this.graph.release(node);
    } else {
      this.graph.hold(node);
    }
    // Told where it first stands too, `seen` included: an app that waits to hear before it builds (a
    // design tool mounting a frame's screen once it can be read) otherwise waited for a word that never
    // came for a frame readable from the start, and a board opened with its frames blank for 1.5 s.
    if (state !== was) {
      this.holdable.set(node, state);
      const tell = holdListener(node);
      if (tell !== undefined) {
        this.holdTold.set(node, tell);
        pass.told.push({ tell, state });
      }
    }
  }

  /**
   * Tells each `pictureListener` node `current` when
   * the renderer has drawn a new up-to-date picture of it since it was
   * last told, and `outdated` when its picture went out of date. After the frame is drawn, and told after the walk, since the
   * app's answer (unmounting) would change the set under it. Without a
   * frame (`prepareAhead`) only the nodes already found are read.
   */
  private updatePictures(frame: UiFrame | undefined): void {
    const read = this.renderer.pictureVersion;
    if (read === undefined) {
      return;
    }
    let found = false;
    // `pictureListener` is written with `Properties`, so only a node marked so can have just declared it.
    for (const [node, flags] of frame?.entries() ?? []) {
      if (
        (flags & DirtyFlags.Properties) !== 0 &&
        node.properties.get('pictureListener') !== undefined &&
        !this.pictured.has(node)
      ) {
        this.pictured.set(node, 'gone');
        found = true;
      }
    }
    // Taken every time, so that it does not grow with nobody listening.
    const lost = this.renderer.takeLostPictures?.();
    if (this.pictured.size === 0) {
      return;
    }
    // Nothing each answer below is read from moved since the last look: no picture made, let go, drawn or put out
    // of date, nothing held or let go, nothing loading then or now. Each would be told what it was told, and a
    // board's hundreds of frames were each asked on every frame of a spinner over it. One taken away meanwhile is
    // forgotten on the next look.
    const revision = this.renderer.pictureRevision?.();
    const holds = this.graph.holdRevision;
    const loadingNow = mediaLoadingNodes().size > 0;
    const unchanged =
      !found &&
      (lost === undefined || lost.size === 0) &&
      revision !== undefined &&
      revision === this.picturedRevision &&
      holds === this.picturedHolds &&
      !loadingNow &&
      !this.picturedLoading;
    this.picturedRevision = revision;
    this.picturedHolds = holds;
    this.picturedLoading = loadingNow;
    if (unchanged) {
      return;
    }
    let told: { tell: (state: UiPictureState) => void; state: UiPictureState }[] | undefined;
    // What holds a picture still on its way: a picture of it is not the subtree as it will be (see \`UiPictureState\`).
    let loading: Set<UiNode> | undefined;
    for (const waits of mediaLoadingNodes()) {
      loading ??= new Set();
      for (let at: UiNode | null = waits; at !== null && !loading.has(at); at = at.parent) {
        loading.add(at);
      }
    }
    for (let [node, was] of this.pictured) {
      const tell = node.properties.get('pictureListener') as ((state: UiPictureState) => void) | undefined;
      if (tell === undefined || this.graph.getNode(node.id) !== node) {
        this.pictured.delete(node);
        continue;
      }
      // Let go and drawn again since the last look: told it went, so it is not read as only out of date.
      if (lost?.has(node) && was !== 'gone') {
        was = 'gone';
        this.pictured.set(node, was);
        (told ??= []).push({ tell, state: 'gone' });
      }
      // Held with changes waiting, what is drawn is not the subtree as it now is, however fresh the pixels.
      const waiting = (node.hold !== null && node.hold.pending.size > 0) || loading?.has(node) === true;
      const kept = this.renderer.pictureKept?.(node) ?? true;
      const version = !kept ? 'gone' : waiting ? undefined : read.call(this.renderer, node);
      if (version !== was) {
        this.pictured.set(node, version);
        (told ??= []).push({
          tell,
          state: version === 'gone' ? 'gone' : version === undefined ? 'outdated' : 'current'
        });
      }
    }
    for (const { tell, state } of told ?? []) {
      try {
        tell(state);
      } catch (error) {
        console.error('A pictureListener threw', error);
      }
    }
  }

  /**
   * Where each node `keepInPlace` holds is on screen before this frame's
   * layout, for `settleLayout` to put it back after. A hold for one
   * frame is spent here; a timed one ends once its time is up.
   */
  private heldPoints(): HeldPoint[] {
    if (this.holds.size === 0) {
      return [];
    }
    const time = now();
    const points: HeldPoint[] = [];
    // Deleting the entry being visited is safe in a Set's own iteration,
    // and nothing is added here.
    for (const hold of this.holds) {
      if (hold.until === null) {
        this.holds.delete(hold);
      } else if (hold.until < time) {
        this.holds.delete(hold);
        continue;
      }
      const before = this.engine.unscrolledPoint(hold.node, hold.at);
      if (before !== null) {
        points.push({ node: hold.node, at: hold.at, before });
      }
    }
    return points;
  }

  private handleFrame(collected: UiFrame): void {
    const root = this.root;
    if (root === undefined) {
      return;
    }
    const started = now();

    // The tree for this frame exists now. A focus trap taken from a
    // `ref` — which fires before the node has children — enters its
    // subtree here, so a dialog opened this frame gets the caret in
    // it before the frame is laid out and revealed.
    this.focusManager.settleScope();
    // Focus held by what has since hidden or been disabled is let go before anything is drawn: its ring with it.
    this.focusManager.releaseHidden();

    const firstPass = frameNeedsLayout(collected);
    // The build left every node marked, so the first frame laid out again
    // in full what the constructor had just laid out. That layout is taken
    // as this frame's unless something has asked for another since: a
    // font that arrived, a size, a write. It is still made early, because
    // input can arrive before the first frame and is hit-tested by it.
    const reuse = firstPass && this.mountLaidOutAt === this.graph.layoutMarks;
    this.mountLaidOutAt = -1;
    // Where the focused node sits in its scroll container before this
    // frame's layout, to hold it there after (see `settleLayout`).
    const focused = firstPass ? this.focusManager.focusedNode : null;
    const anchor = focused === null ? null : this.engine.scrollAnchor(focused);
    const held = firstPass ? this.heldPoints() : [];
    this.phaseTimings.layout = this.timePhase(
      'layout',
      () => firstPass,
      () => {
        if (!reuse) {
          this.engine.layoutForFrame(collected, this.constraints, root);
        }
      }
    );
    if (!firstPass) {
      this.engine.repaintForFrame(collected);
    }
    // A modifier that follows its node's box hears about it here, after
    // the boxes are final and before anything paints from them; and
    // when what it does in answer moves boxes, they are laid out again
    // before anything paints. From here on `frame` is everything the
    // frame changed, the listeners' writes included.
    const settled = this.settleLayout(collected, root, firstPass, anchor, held);
    const frame = settled.frame;
    const laidOut = settled.passes > 0;
    if (laidOut) {
      this.laidOutOnce = true;
      this.inspector.recordLayout(started);
    }

    // Before the semantics phase, not after the frame: the mirror
    // decides whether to move DOM focus from what the editing proxy
    // reports, and a field that gains focus this frame must have been
    // reported by the time it does. Layout has run, so the caret box
    // it carries is this frame's.
    this.sendEditingState();
    this.sendSelectionText();
    this.sendIslands();

    // What the tree *means* changes far less often than where it sits,
    // so the tree is rebuilt only when a semantics property or the
    // shape of the tree moved. With an accessibility mirror attached
    // the phase also sweeps the mirrored boxes on any frame that laid
    // out, because an off-screen element that is not over its node
    // gives a screen reader's cursor the wrong rectangle — so this
    // reads 0.00 on an app with no mirror, and on a mirrored app only
    // on a frame that neither moved nor re-meant anything.
    const rebuildSemantics = frameNeedsSemantics(frame);
    this.phaseTimings.semantics = this.timePhase(
      'semantics',
      () =>
        rebuildSemantics ||
        (this.semanticsListener !== null && (laidOut || this.focusManager.focusedNode?.id !== this.lastFocusedId)),
      () => this.updateSemantics(frame, rebuildSemantics, laidOut)
    );

    // Render is unconditional once the backend is ready: any frame that
    // got this far may change pixels, and the backend decides how much
    // to draw. Both draw only what the changes below touch when they can
    // (\`FrameDamage.ts\`), WebGPU into a texture it keeps. Before
    // WebGPU has a device there is nothing to draw with; a lost device
    // is replaced, and the frame after it repaints.
    if (this.renderer.backend === 'webgpu' && (this.renderer as WebGPURenderer).isLost) {
      this.recoverWebGPU(this.renderer as WebGPURenderer);
    }
    // The inspector's overlay rides along with the frame, so either
    // backend draws it over the finished scene. The hovered node's
    // explanation only changes with layout, so it is re-read then and
    // sent when it differs from what the listener already has.
    const overlay = this.inspector.hasOverlay ? this.inspector.overlay(started) : null;
    this.gpuTimings = null;
    // What changed, for a renderer that keeps pixels across frames
    // (dirty rectangles, and Canvas2D's scroll layers). A node dirtied since the frame was
    // collected (by a layout listener, a focus settling, a scroll
    // listener writing a cell) may already show in what is drawn and is
    // not in \`frame\`, so it is added to what the renderer is told, with
    // its flags as they stand: drawn again now, and again next frame,
    // when it is collected. Leaving the frame unvouched instead dropped
    // every kept layer on every frame of an editor's scroll, whose
    // scroll listener writes on each one.
    // Taken with every frame drawn, so what is here is what moved
    // since the last one: see `LayoutMoves`. Holds read it too.
    // Before the changes are taken: a node lifted or put back is repainted on this frame.
    if (this.surfaceListener !== null && this.renderer.takeSurfaceUpdate !== undefined) {
      // Begun on this frame, which draws its first state: lifted on it, as what it moves in is.
      this.animations.beginStarted(this.frameTime ?? started);
      this.motionLifts.sync(root, this.animations, this.engine, time => time + timeOrigin(), started);
    }
    // Before the frame is drawn, which draws each pageScroll view where this says it lives now: after, a view
    // that stopped being a surface was reported gone with a frame that still left its box to the page, and the page
    // showed the stage under it until the next frame drew the view here (and the other way round on opening).
    this.scrollSurfaces.sync(
      this.engine,
      this.dispatcher.wheelListeners(),
      node => nodeMoving(node, this.animations),
      this.surfaceListener !== null
    );
    const moved = this.engine.takeMoves();
    const changes: RenderChanges = {
      frame: withPending(frame, this.graph.getDirtyNodes()),
      geometryVersion: this.engine.geometryVersion,
      moved
    };
    this.phaseTimings.render = this.timePhase(
      'render',
      () => this.renderer.isReady,
      () =>
        this.renderer.render(root, {
          layout: this.engine,
          text: this.textMeasurer,
          now: started,
          overlay: overlay?.shapes,
          changes
        })
    );
    this.updateHolds(frame, laidOut, moved);
    this.updatePictures(frame);
    this.sendSurfaces(true);
    if (overlay !== null) {
      if (laidOut) {
        this.sendInspection();
      }
      this.scheduleInspectorRepaint(overlay.nextChange);
    }
    this.sendDevtoolsUpdates(frame);

    this.framesFailed = 0;
    const finished = now();
    // From the frame's first phase, before collection: the ticks, the
    // patches, the trackpad's pacing and the lazy lists' mounting are the
    // frame's too. Measured from collection, a frame that mounted rows for
    // four milliseconds reported two.
    const elapsed = finished - (this.frameBegan ?? started);
    this.frameBegan = null;
    this.lastFrameMs = elapsed;
    this.scheduleScrollbarFade(finished);
    this.scheduleRendererRepaint(finished);
    this.scheduleAhead();
    this.background.frameEnded(finished);
    this.scheduleCaretBlink(finished);
    // A frame can change what is under a pointer that has not moved: an
    // overlay opened or closed, a row moved in. Hover follows it now, not
    // at the next move (`UiPointerController.refreshHover`).
    this.input.pointer.refreshHover();
    // A frame can change the cursor without the pointer moving: the
    // hovered node's `cursor` prop, or the node itself, may have changed.
    this.sendCursor();
    // The same is true of the scroll chain — a container that reached
    // its end, or content that grew under a still cursor.
    this.sendScrollability();
    // And of the keys the application will use: focus moved, a menu
    // opened, a pane reached its end.
    this.sendClaimedKeys();
    const metrics: FrameMetrics = {
      frame: frame.id,
      durationMs: elapsed,
      nodes: frame.size,
      // The engine's counters are reset when a layout pass starts, so
      // they are added up pass by pass (see `settleLayout`), and a frame
      // that skipped layout reports zeroes rather than the last pass's
      // numbers as its own: a caret blink claimed thousands of nodes.
      measured: settled.measured,
      relayoutRoots: settled.relayoutRoots,
      layoutPasses: settled.passes,
      at: finished,
      inputLatencyMs: this.inputLatency.take(epochAt(finished)),
      time: this.frameTime,
      wheelScroll: this.wheelScroll(),
      phases: this.phaseTimings,
      renderer: this.rendererState,
      gpu: this.gpuTimings
    };
    this.frameListener?.(metrics);
    if (this.watchingFrames) {
      this.devtoolsListener?.({ kind: 'frame', metrics });
    }
    // And to any component on this thread that asked to hear frames.
    this.services.get(FrameService).publish(metrics);
  }

  /**
   * Keeps frames coming while something is animating.
   *
   * This is the one problem in F4 with no precedent to copy. The
   * scheduler arms a frame only when a node is marked dirty, and an
   * animation's dirt is made *inside* `beforeCollect` — so by the time
   * a frame ends the set is empty again and nothing would arm the
   * next. Every other "frames nothing asks for" in this class (the
   * caret blink, the scrollbar fade, the heatmap) answers that with a
   * timer, and so does this; what is new is only that the driver is
   * asked how long to wait.
   *
   * Three answers, and each one matters:
   *
   * - **undefined** — nothing is running, so nothing is armed. An idle
   *   app schedules no frames at all, which is the strong reading of
   *   §F4's "`ticks 0.00` when idle": not frames that do nothing, but
   *   no frames.
   * - **now or earlier** — something wants every frame, so the next
   *   one is armed directly on the scheduler. Under
   *   `requestAnimationFrame` that is the display's cadence; a timer
   *   clock gets its own interval, which is what a render worker has.
   * - **later** — nobody wants a frame until then, so one timer waits.
   *   This is what keeps the media tier's promise about the
   *   `Spinner`: eight positions means eight wake-ups a second, not
   *   sixty frames drawing seven identical pictures.
   */
  private scheduleAnimationTick(now: number): void {
    if (!this.visible) {
      // A hidden document arms nothing on its own account. This is the
      // whole of "do not draw for nobody", and it is deliberately
      // narrower than stopping the scheduler: a change that genuinely
      // happened — an image finishing its decode, a patch arriving from
      // the application thread — still marks a node dirty and still
      // gets a frame, so the canvas holds a correct picture rather than
      // whatever was on it when the tab went away.
      //
      // Stopping outright was tried first and was wrong in a way worth
      // recording: the first frame is not the first *useful* paint.
      // A route loaded hidden drew once, before its images had decoded,
      // and then stopped — so it held a picture with every photograph
      // missing until something woke it.
      return;
    }
    const next = this.animations.nextTickAt(now);
    if (next === undefined) {
      return;
    }
    if (next <= now) {
      this.scheduler.wake();
      return;
    }
    if (this.animationTimer !== null) {
      return;
    }
    this.animationTimer = setTimeout(
      () => {
        this.animationTimer = null;
        this.scheduler.wake();
      },
      Math.max(1, next - now)
    );
  }

  /**
   * Overlay scrollbars fade after scrolling stops, which needs frames no
   * property change asks for. The engine says when the next change is
   * due; one pending timer marks a repaint for it.
   */
  /**
   * The renderer wants a frame though nothing changes: Canvas2D's kept
   * subtrees are drawn sharp once a zoom settles. One pending timer
   * marks the root for paint then, which leaves every kept thing as it
   * is; a frame before it that is still not settled asks again.
   */
  private scheduleRendererRepaint(now: number): void {
    const next = this.renderer.nextRepaint?.();
    if (next === undefined || this.rendererTimer !== null) {
      return;
    }
    this.rendererTimer = setTimeout(
      () => {
        this.rendererTimer = null;
        if (this.renderer.repaintComing?.() === true) {
          // It says what the frame draws: a frame with nothing changed.
          this.scheduler.repaint();
        } else if (this.root !== undefined) {
          this.graph.markDirty(this.root, DirtyFlags.Paint);
        }
      },
      Math.max(16, next - now)
    );
  }

  /**
   * After a frame, in the gap before the next: the renderer makes what
   * the next frames will need — the layer of a scroll container before
   * its first scroll, the pictures of `paint` nodes about to scroll into
   * view — in slices of the background queue, which runs them after the
   * frames and the inputs and ends each before the next frame is due
   * (`BackgroundWork`); another slice follows while it has more, or at
   * the time it asks for: Canvas2D waits for a quiet spell before it
   * draws kept subtrees off screen. A frame makes it ready at once, if
   * it was waiting for a time. See `Canvas2DRenderer.prepareAhead`.
   */
  private scheduleAhead(): void {
    if (this.renderer.prepareAhead !== undefined) {
      this.background.post(this.aheadJob);
    }
  }

  private scheduleScrollbarFade(now: number): void {
    const next = this.engine.nextScrollbarChange(now);
    if (next === undefined || this.scrollbarTimer !== null) {
      return;
    }
    const showing = this.engine.scrollbarsShowing(now);
    this.scrollbarTimer = setTimeout(
      () => {
        this.scrollbarTimer = null;
        // A frame with nothing marked: a fade changes no property, only
        // the thumbs, and a renderer that keeps its pixels draws again
        // where it drew them by the clock last frame (see
        // \`FrameDamage.ts\`). Marking the root, as this did, made
        // Canvas2D draw the whole surface on every frame of every fade.
        // A container whose bars have now gone is marked, once: that is
        // what lets a scroll layer refused for holding a fading bar be
        // built again.
        const still = new Set(this.engine.scrollbarsShowing(currentTime()));
        for (const node of showing) {
          if (!still.has(node)) {
            this.graph.markDirty(node, DirtyFlags.Paint);
          }
        }
        this.scheduler.repaint();
      },
      Math.max(16, next - now)
    );
  }

  /**
   * The caret blinks, which needs frames no property change asks for.
   * The editing controller says when it next toggles; one pending timer
   * repaints the focused editable then. Nothing is scheduled while no
   * editable has focus, a composition holds the caret steady, or the
   * page is hidden.
   */
  private scheduleCaretBlink(now: number): void {
    const next = this.input.editing.nextCaretChange(now);
    if (next === undefined || this.caretTimer !== null) {
      return;
    }
    this.caretTimer = setTimeout(
      () => {
        this.caretTimer = null;
        const focused = this.input.editing.focused;
        if (focused !== null) {
          this.graph.markDirty(focused, DirtyFlags.Paint);
        }
      },
      Math.max(16, next - now)
    );
  }

  /** Hands the listener the focused editable's state, when it changed. */
  private sendEditingState(): void {
    const read = this.input.editing.state();
    const look = read?.spellCheck === true ? this.editingLook() : undefined;
    const state = read === null || look === undefined ? read : { ...read, look };
    if (editingStatesEqual(state, this.lastEditingState)) {
      return;
    }
    this.lastEditingState = state;
    this.editingListener?.(state);
  }

  /** The declared families whose faces the page has been given to draw fields' text in. */
  private readonly pageFonts = new Set<string>();

  /** How the focused field's text lies on the canvas, and what covers it: `EditingState.look`. */
  private editingLook(): EditingLook | undefined {
    const text = this.input.editing.look();
    const node = this.input.editing.focused;
    if (text === null || node === null) {
      return undefined;
    }
    const seen = this.services
      .get(IslandService)
      .geometryOf(node, this.engine, { x: 0, y: 0, width: this.width, height: this.height });
    const clip = seen.visible ? intersect(seen.clip, seen.box) : null;
    if (clip === null) {
      return undefined;
    }
    const { family, tabular, ...own } = text;
    let { font } = own;
    let faces: readonly EditingLookFace[] | undefined;
    // A worker's fonts are its own: the page is given the faces, once, under names that are not the page's either.
    if (typeof document === 'undefined') {
      const known = this.services.get(FontService).facesOf(family, tabular, PAGE_FONT_PREFIX);
      if (known.length > 0) {
        const names = [...new Set(known.map(face => face.family))].toReversed();
        // After the size, which ends the part of the shorthand before the families.
        font = font.replace(/(\dpx )/, `$1${names.map(name => JSON.stringify(name)).join(', ')}, `);
        const key = `${family}\0${tabular}`;
        if (!this.pageFonts.has(key)) {
          this.pageFonts.add(key);
          faces = known;
        }
      }
    }
    return {
      ...own,
      font,
      clip,
      cuts: seen.cuts,
      opacity: seen.opacity,
      ...(faces === undefined ? {} : { faces })
    };
  }

  /** Hands the listener the selected static text, when the selection changed. */
  private sendSelectionText(): void {
    const selection = this.selectionController;
    if (
      this.selectionTextListener === null ||
      selection === null ||
      selection.revision === this.lastSelectionRevision
    ) {
      return;
    }
    this.lastSelectionRevision = selection.revision;
    const text = selection.selectedText();
    if (text === this.lastSelectionText) {
      return;
    }
    this.lastSelectionText = text;
    this.selectionTextListener(text);
  }

  /**
   * The heatmap cools in steps, which needs frames nothing else asks
   * for; one pending timer marks a repaint for the next step due.
   */
  private scheduleInspectorRepaint(nextChange: number | undefined): void {
    if (nextChange === undefined || this.inspectorTimer !== null) {
      return;
    }
    this.inspectorTimer = setTimeout(
      () => {
        this.inspectorTimer = null;
        if (this.root !== undefined && this.inspector.isEnabled) {
          this.graph.markDirty(this.root, DirtyFlags.Paint);
        }
      },
      Math.max(16, nextChange)
    );
  }

  /** Hands the listener the hovered node's cursor, when it changed: the arrow over a scrollbar, as a native one shows. */
  private sendCursor(): void {
    const cursor = this.input.pointer.overScrollbar ? null : this.cursorUnderPointer();
    if (cursor === this.lastCursor) {
      return;
    }
    this.lastCursor = cursor;
    this.cursorListener?.(cursor);
  }

  /**
   * The cursor under the pointer, a disabled control's included.
   *
   * A press passes over a disabled control, so the hovered node is what
   * holds it, and its own `cursor` was never read: a chip set to
   * `not-allowed` showed the arrow. A disabled control keeps its cursor
   * in CSS, and here: what is drawn under the pointer is asked, in the
   * hovered node only, and its cursor is shown. Except `pointer`, which
   * promises a press that cannot happen; every Gesso control sets it
   * while enabled and disabled alike, and over a disabled one it reads
   * as the hovered node's, which is what it read as before.
   */
  private cursorUnderPointer(): string | null {
    const pointer = this.input.pointer;
    const hovered = pointer.hoveredNode;
    const at = pointer.position;
    if (hovered !== null && at !== null) {
      const drawn = this.hitTester.hitStack(at.x, at.y, { drawn: true, within: hovered })[0];
      if (drawn !== undefined && drawn !== hovered) {
        const own = resolveCursor(drawn);
        if (own !== 'pointer') {
          return own;
        }
      }
    }
    return resolveCursor(hovered);
  }

  /**
   * Hands the listener the pointer's scroll chain, when it changed.
   *
   * Sent from the same two places as the cursor and for the same
   * reason: a hover change moves the chain, and a frame can change it
   * without the pointer moving — a list that reached its end, or
   * content that grew under a still cursor.
   */
  private sendScrollability(): void {
    // Hover first, and the last wheel's own target when nothing is
    // hovered. Scrolling a page slides a canvas under a cursor that
    // never moved, so on that path a wheel is the only evidence the
    // runtime gets that the pointer is over it at all.
    const target = this.input.pointer.hoveredNode ?? this.input.wheel.lastWheelTarget;
    const next = this.input.wheel.scrollabilityOf(target);
    const anything = this.input.wheel.scrollsAnything();
    const last = this.lastScrollability;
    const unchanged =
      next.up === last.up && next.down === last.down && next.left === last.left && next.right === last.right;
    if (unchanged && anything === this.lastScrollsAnything) {
      return;
    }
    this.lastScrollability = next;
    this.lastScrollsAnything = anything;
    this.scrollabilityListener?.(next, anything);
  }

  /** Hands the listener a report on the hovered node, when it changed. */
  private sendInspection(): void {
    // Compared on the explanation rather than on the whole report,
    // because the explanation already changes whenever anything about
    // the node's geometry does and a deep compare of the report would
    // cost more than building it.
    const text = this.inspector.explainHoveredText();
    if (text === this.lastInspection) {
      return;
    }
    this.lastInspection = text;
    const report = this.hoveredReport();
    this.inspectListener?.(report);
    this.devtoolsListener?.({ kind: 'hover', report });
  }

  /** A report on whatever the inspector says is hovered, or null. */
  private hoveredReport(): UiNodeReport | null {
    const node = this.inspector.hoveredNode;
    return node === null ? null : this.inspectNode(node);
  }

  /**
   * What a devtools panel is watching, after a frame: the tree when
   * its shape or text changed, and the selected node's report when
   * anything about it did. Nothing when no panel is attached.
   */
  private sendDevtoolsUpdates(frame: UiFrame): void {
    if (this.devtoolsListener === null) {
      return;
    }
    // A highlighted node that left the tree would keep its last box
    // drawn over whatever took its place.
    const highlighted = this.inspector.highlightedNode;
    if (highlighted !== null && this.graph.getNode(highlighted.id) !== highlighted) {
      this.inspector.setHighlighted(null);
    }
    if (this.watchingTree && (frameChangedTree(frame) || this.graph.subscriptionCount !== this.lastSubscriptions)) {
      this.sendTree();
    }
    if (this.selectedId !== null) {
      this.sendSelectedReport();
    }
  }

  /**
   * The selected node's report, when it differs from the last one
   * sent. A node that has gone is reported as null once, and then the
   * selection is dropped so the panel is not told again.
   */
  private sendSelectedReport(): void {
    const id = this.selectedId;
    if (id === null) {
      return;
    }
    const report = this.inspectNodeById(id);
    if (report === null) {
      this.selectedId = null;
      this.lastSelectedReport = null;
      this.devtoolsListener?.({ kind: 'report', id, report: null });
      return;
    }
    // Serialised rather than deep-compared: the report is plain data
    // by contract, and only one node's worth of it per frame.
    const text = JSON.stringify(report);
    if (text === this.lastSelectedReport) {
      return;
    }
    this.lastSelectedReport = text;
    this.devtoolsListener?.({ kind: 'report', id, report });
  }

  /**
   * Runs a phase when it has work, returning what it cost.
   *
   * A skipped phase reports 0, which is what makes the breakdown
   * useful: a frame doing nothing but scrolling should show zeroes
   * everywhere but render.
   */
  /**
   * A render-worker task that ran long (`watchSlowTasks`), for the
   * inspector: `InspectionService.slowTasks` and the devtools panel. The
   * console has already said it.
   */
  private publishSlowTask(task: SlowTask): void {
    if (this.disposed) {
      return;
    }
    this.services.get(InspectionService).publishSlowTask(task);
    this.devtoolsListener?.({ kind: 'slowTask', task });
  }

  private timePhase(phase: UiFramePhase, hasWork: () => boolean, run: () => void): number {
    if (!hasWork()) {
      return 0;
    }
    const started = now();
    // A span while slow tasks are watched, so a slow frame's report says
    // which phase took it, less what the components inside it built.
    const watch = slowTaskWatching.watch;
    watch?.beginSpan('phase', phase);
    try {
      run();
    } finally {
      watch?.endSpan();
    }
    return now() - started;
  }

  /** Duration of the most recent frame, in milliseconds. */
  get lastFrameDurationMs(): number {
    return this.lastFrameMs;
  }
}

/**
 * Anything that queues incoming state and applies it on a frame.
 *
 * Structural rather than a base class: a store replica and a channel
 * replica have nothing else in common, and the frame's first phase
 * only ever needs these three members.
 */
export interface PatchSource {
  readonly hasPendingPatches: boolean;
  flush(): void;
  deferPatches(scheduleFlush: () => void): void;
}

export interface FrameMetrics {
  frame: number;
  /**
   * How long the frame took, from its first phase (the ticks, the
   * patches, the lazy lists' mounting, which run before its changes are
   * collected) to its end.
   */
  durationMs: number;
  nodes: number;
  /** Nodes the layout phase measured (memo hits excluded). */
  measured: number;
  /** Relayout boundaries the layout phase started from; 0 when it ran from the root or not at all. */
  relayoutRoots: number;
  /**
   * Times the frame laid out: 0 when it laid nothing out, 1 usually,
   * more when a layout listener (a `breakpoint`, a `sizeContainer`, an
   * `autoFocus`'s reveal) changed what the first pass laid out and the
   * frame laid it out again before painting. `measured` and
   * `relayoutRoots` count every pass.
   */
  layoutPasses: number;
  /** Milliseconds per phase. A phase with no work reports 0. */
  phases: FramePhaseTimings;
  /** The backend that drew this frame, or `pending` while WebGPU initialises. */
  renderer: RendererBackend | 'pending';
  /**
   * The WebGPU render phase split into its stages — building the render
   * list, uploading buffers, encoding and submitting — or null when
   * Canvas2D drew. Their sum is the render phase's cost on the GPU path.
   */
  gpu: GpuStageTimings | null;
  /**
   * When the frame finished, on the clock of the thread that rendered
   * it. Gaps between consecutive values are the only honest measure of
   * a stall: across a worker boundary the messages themselves queue up
   * behind a blocked main thread and all arrive at once, so arrival
   * times say nothing about when the work happened.
   */
  at: number;
  /**
   * How long the input this frame answers waited, from the moment the
   * shell received it to the moment this frame finished, or null when
   * the frame was not drawn for an input.
   *
   * The companion to `at`, and the measurement `at` cannot make: a
   * shell too busy to forward events costs the person a late response
   * while the render worker, with nothing new to draw, reports a
   * perfectly even frame gap. Null on a host that does not stamp its
   * input — see `GessoRuntime.noteInput`.
   */
  inputLatencyMs: number | null;
  /**
   * The display time the frame was drawn for: the refresh's timestamp,
   * on the same clock as `at`, or null for a frame with none.
   */
  time: number | null;
  /**
   * Where the container the wheel last scrolled is scrolled to after this
   * frame, or null before the wheel has scrolled anything. Read with
   * `time`, it says how evenly scrolling moves from frame to frame.
   */
  wheelScroll: { readonly x: number; readonly y: number } | null;
}

function now(): number {
  return typeof performance !== 'undefined' ? performance.now() : Date.now();
}

/** \`now\`, where a parameter of that name hides it. */
const currentTime = now;

/**
 * Converts a `now()` reading to the cross-thread epoch clock.
 *
 * `performance.now()` counts from this thread's time origin, which in
 * a worker is the worker's own creation; the shell's stamps are
 * epoch-based so that the two can be subtracted. When there is no
 * `performance`, `now()` already returned `Date.now()` and the reading
 * is an epoch already.
 */
function epochAt(reading: number): number {
  return timeOrigin() + reading;
}

/**
 * What to add to a `now()` reading to get an epoch one: zero when
 * `now()` was already `Date.now()`.
 */
function timeOrigin(): number {
  return typeof performance !== 'undefined' ? performance.timeOrigin : 0;
}

function editingStatesEqual(a: EditingState | null, b: EditingState | null): boolean {
  if (a === null || b === null) {
    return a === b;
  }
  return (
    a.text === b.text &&
    a.selectionStart === b.selectionStart &&
    a.selectionEnd === b.selectionEnd &&
    a.selectionDirection === b.selectionDirection &&
    a.multiline === b.multiline &&
    a.composing === b.composing &&
    a.html === b.html &&
    a.clipboard === b.clipboard &&
    a.caret.x === b.caret.x &&
    a.caret.y === b.caret.y &&
    a.caret.width === b.caret.width &&
    a.caret.height === b.caret.height &&
    a.spellCheck === b.spellCheck &&
    a.lang === b.lang &&
    looksEqual(a.look, b.look)
  );
}

/** Whether two looks are one; the faces, given once, are no difference. */
function looksEqual(a: EditingLook | undefined, b: EditingLook | undefined): boolean {
  if (a === undefined || b === undefined) {
    return a === b;
  }
  return JSON.stringify({ ...a, faces: undefined }) === JSON.stringify({ ...b, faces: undefined });
}

/** What the names of an app's fonts begin with on the page; see `GessoRuntime.editingLook`. */
const PAGE_FONT_PREFIX = 'gesso ';

/** A canvas for the text measurer when the draw canvas is not a 2D one. */
function createMeasureCanvas(): CanvasHost {
  if (typeof OffscreenCanvas !== 'undefined') {
    return new OffscreenCanvas(1, 1) as unknown as CanvasHost;
  }
  if (typeof document !== 'undefined') {
    const canvas = document.createElement('canvas');
    canvas.width = 1;
    canvas.height = 1;
    return canvas;
  }
  throw new Error('GessoRuntime: no canvas is available for text measurement; pass `measureCanvas`.');
}

/** Milliseconds per WebGPU stage of one frame. */
export interface GpuStageTimings {
  prepare: number;
  upload: number;
  encode: number;
}

function emptyGpuTimings(): GpuStageTimings {
  return { prepare: 0, upload: 0, encode: 0 };
}

/** A held node's screen point before a layout, for `settleLayout`. */
interface HeldPoint {
  readonly node: UiNode;
  readonly at: { readonly x: number; readonly y: number } | undefined;
  readonly before: { readonly x: number; readonly y: number };
}

/** What `settleLayout` leaves the rest of the frame. */
interface SettledLayout {
  /** Everything the frame changed, including what its layout listeners wrote. */
  frame: UiFrame;
  /** Layout passes run: 0 for a frame that laid nothing out, 1 for one whose listeners moved nothing. */
  passes: number;
  measured: number;
  relayoutRoots: number;
}

/**
 * The most layout passes one frame runs before it paints; see
 * `settleLayout`. One for the frame and up to seven more for what its
 * layout listeners change.
 */
const MAX_LAYOUT_PASSES = 8;

/** Dirt that makes a frame lay out; `frameNeedsLayout` asks the same of a collected frame. */
const LAYOUT_DIRT = DirtyFlags.Layout | DirtyFlags.Children | DirtyFlags.SubtreeLayout | DirtyFlags.Transform;

/** How many build failures are kept for a listener that may never come. */
const UNHEARD_BUILD_FAILURES = 20;

function emptyPhaseTimings(): FramePhaseTimings {
  return { ticks: 0, patches: 0, environment: 0, virtualize: 0, layout: 0, semantics: 0, render: 0 };
}

/**
 * Whether anything in the frame needs measuring or placing.
 *
 * Mirrors what LayoutEngine.layoutForFrame decides internally, so a
 * scroll-only frame is reported as skipping layout rather than
 * spending an immeasurable amount of time deciding to do nothing.
 */
function frameNeedsLayout(frame: UiFrame): boolean {
  return frame.anyFlags(LAYOUT_DIRT);
}

/**
 * Semantics follow the properties that carry them and the shape of the
 * tree — a removed node marks its parent Children-dirty, which is how
 * a closed dialog leaves the tree.
 */
/** Shared empties, so a frame that changed nothing allocates nothing. */
/**
 * How many separate subtrees a scoped semantics update will walk
 * before it gives up and walks the whole tree once.
 *
 * A frame that re-meant a handful of nodes is the case this exists
 * for — a clock, a counter, a row whose label changed. A frame that
 * re-meant a hundred has almost certainly re-meant a shared ancestor's
 * worth of them, and the subtrees start to overlap, so one walk of
 * everything is both cheaper and simpler than many walks of parts.
 */
const SCOPED_SEMANTICS_OWNERS = 32;

/**
 * The index each id in a parent's list of children has. A paragraph's
 * text runs are numbered among themselves and its other children among
 * themselves, as `buildSemanticsTree` numbers them.
 */
function semanticIndices(list: readonly string[]): number[] {
  const out: number[] = [];
  let runs = 0;
  let others = 0;
  for (const id of list) {
    out.push(id.includes(TEXT_RUN_ID_SEPARATOR) ? runs++ : others++);
  }
  return out;
}

/**
 * How far outside the canvas a mirrored box is still worth reporting.
 *
 * One screenful of slack, so a fling that covers a lot of ground in
 * one frame still hands the mirror the rows it is about to show.
 */
const SEMANTICS_VIEWPORT_MARGIN = 400;

/**
 * How long a run of moving frames has to pause before the mirrored
 * boxes are swept again; see `movedSemanticsBoxes` and
 * `patchedSemanticsBoxes`. Longer than the gap
 * between a trackpad's wheel events, so a pan is one run.
 */
const SEMANTICS_SETTLE_MS = 120;

/** The longest the mirrored boxes go unswept while something keeps moving: an endless animation still gets them. */
const SEMANTICS_MOST_STALE_MS = 1000;

/** How long a layout has to have rested before what is out of sight is walked, and the longest that waits for one that doesn't. */
const SEMANTICS_FAR_REST_MS = 300;
const SEMANTICS_FAR_MOST_MS = 3000;

/** Dirt that puts nodes in other places than a scroll does. */
const LAID_AFRESH = DirtyFlags.Layout | DirtyFlags.Children | DirtyFlags.SubtreeLayout;

const EMPTY_PATCHES: readonly UiSemanticsPatch[] = [];
const EMPTY_BOXES: readonly UiSemanticsBox[] = [];
const EMPTY_SCROLLS: readonly UiSemanticsScroll[] = [];

/** `scrolls` for an update, left out when there are none. */
function scrollsOf(scrolls: readonly UiSemanticsScroll[]): { scrolls?: readonly UiSemanticsScroll[] } {
  return scrolls.length === 0 ? {} : { scrolls };
}

/**
 * Whether the frame changed what a tree snapshot shows: a node added,
 * removed or moved, or a text node's text. The same flags the
 * semantics tree rebuilds on, for the same reason: a box that only
 * moved changed neither.
 */
function frameChangedTree(frame: UiFrame): boolean {
  return frameNeedsSemantics(frame);
}

/** The box a node with no record reports. */
const NO_BOX = { x: 0, y: 0, width: 0, height: 0 };

/** Whether two wheel steps can be added together: the same keys held, in the same unit. */
function sameWheel(a: Parameters<UiWheelController['wheel']>, b: Parameters<UiWheelController['wheel']>): boolean {
  const [, , , , keysA, unitA] = a;
  const [, , , , keysB, unitB] = b;
  return (
    unitA === unitB &&
    (keysA?.ctrl ?? false) === (keysB?.ctrl ?? false) &&
    (keysA?.shift ?? false) === (keysB?.shift ?? false) &&
    (keysA?.alt ?? false) === (keysB?.alt ?? false) &&
    (keysA?.meta ?? false) === (keysB?.meta ?? false)
  );
}

function frameNeedsSemantics(frame: UiFrame): boolean {
  return frame.anyFlags(DirtyFlags.Semantics | DirtyFlags.Children);
}

/**
 * Calls `restored` whenever the browser hands the canvas back after
 * losing it. Both canvas types are event targets; a test double that is
 * not one simply never hears.
 */
function watchContextRestored(canvas: CanvasHost, restored: () => void): () => void {
  const target = canvas as Partial<EventTarget>;
  if (typeof target.addEventListener !== 'function' || typeof target.removeEventListener !== 'function') {
    return () => {};
  }
  target.addEventListener('contextrestored', restored);
  return () => target.removeEventListener?.('contextrestored', restored);
}

/** A frame's changes and those made since it was collected, together. */
function withPending(frame: UiFrame, pending: DirtyNodeSet): UiFrame {
  if (pending.isEmpty()) {
    return frame;
  }
  const merged = new Map<UiNode, DirtyFlags>(frame.entries());
  for (const node of pending.values()) {
    merged.set(node, (merged.get(node) ?? DirtyFlags.None) | node.dirtyFlags);
  }
  return new UiFrame(frame.id, frame.time, merged);
}

/**
 * An input's supplied value as an owner report gives it: plain values
 * as they are, a stream by its current value, an element or a list of
 * them as a filled slot, and anything else (a handler, a data object)
 * not at all.
 */
function ownerInput(value: unknown): UiOwnerInput | undefined {
  if (value === null || typeof value === 'string' || typeof value === 'boolean') {
    return value;
  }
  if (typeof value === 'number') {
    return Number.isFinite(value) ? value : undefined;
  }
  if (isObservable(value)) {
    let current: unknown;
    try {
      current = (value as { value?: unknown }).value;
    } catch {
      // A subject that failed throws its error at whoever reads it. That is often the very error whose
      // report asks: a report that threw here was lost, and `onError` heard nothing.
    }
    return current === undefined || isObservable(current) ? undefined : ownerInput(current);
  }
  const isElement = (item: unknown) => isUiElement(item) || isComponentLikeElement(item);
  if (isElement(value) || (Array.isArray(value) && value.length > 0 && value.every(isElement))) {
    return { element: true };
  }
  return undefined;
}

/**
 * Stands in for the WebGPU renderer while its module loads. Never
 * ready, so the render phase skips it, exactly as it skips a WebGPU
 * renderer that has no device yet; and it never touches the canvas, so
 * a fallback to Canvas2D finds the 2D context free.
 */
function pendingRenderer(): UiRenderer {
  return {
    backend: 'webgpu',
    isReady: false,
    initialize: () => Promise.resolve(),
    render: () => {},
    resize: () => {},
    dispose: () => {}
  };
}

/** The nearest `inert` node above this one, or null. */
function inertAbove(node: UiNode): UiNode | null {
  for (let at = node.parent; at !== null; at = at.parent) {
    if (at.properties.get('inert') === true) {
      return at;
    }
  }
  return null;
}

/** Whether `node` is `top` or below it. */
/** What one pass of `updateHolds` works out once for every node it judges. */
interface HoldPass {
  /** Each node's nearest invisible node, itself or above it, or null. */
  readonly hiders: Map<UiNode, UiNode | null>;
  readonly ways: ScreenWays;
  /** Told after the walk, which the app's answer (unmounting what is held) would otherwise change under it. */
  readonly told: { tell: (state: UiHoldState) => void; state: UiHoldState }[];
}

/** What a node's `holdUnseen` tells where it stands, if anything. */
function holdListener(node: UiNode): ((state: UiHoldState) => void) | undefined {
  const how = node.properties.get('holdUnseen') as UiHoldUnseen | undefined;
  return how === undefined || how === true ? undefined : how.onChange;
}

/**
 * How far a box can be carried, on either axis, before where it stands can change: in view, to the nearest edge
 * past which it is out (margin included); out of view, as far as it is out on the axis it is furthest out on.
 * Measured as the scrolls that carry it are, the larger of the two axes.
 */
function holdSlackOf(box: LayoutBox, margin: number, inView: boolean, width: number, height: number): number {
  if (inView) {
    return Math.min(
      box.x + box.width + margin,
      box.y + box.height + margin,
      width + margin - box.x,
      height + margin - box.y
    );
  }
  return Math.max(
    0,
    -(box.x + box.width + margin),
    box.x - width - margin,
    -(box.y + box.height + margin),
    box.y - height - margin
  );
}

/**
 * Whether a node or any ancestor carries a `transform`, as gesso-core's `hasTransformedChain` asks: what its
 * scroll moves is then scaled or turned on the way to the screen.
 */
function transformedFrom(node: UiNode): boolean {
  for (let at: UiNode | null = node; at !== null; at = at.parent) {
    const transform = at.properties.get('transform');
    if (typeof transform === 'object' && transform !== null) {
      return true;
    }
  }
  return false;
}

function isUnder(node: UiNode, top: UiNode): boolean {
  for (let at: UiNode | null = node; at !== null; at = at.parent) {
    if (at === top) {
      return true;
    }
  }
  return false;
}

import type { DragOutRuntimeMessage } from '../dragOut';
import type { UiNodeReport } from '../NodeReport';
import type { DevtoolsEvent, DevtoolsRequest } from '../DevtoolsProtocol';
import type {
  UiKeyModifiers,
  EditingState,
  RendererBackend,
  UiInsets,
  UiPointerDevice,
  UiSemanticsAction,
  UiScrollability,
  UiSemanticsUpdate,
  UiDragOutMessage,
  UiFileDropMessage,
  UiContrast,
  UiPointer,
  UiReplacedRange
} from 'gesso-core';
import type { AudioAction, AudioRequest, AudioSample } from '../AudioService';
import type { ColorScheme, ColorSchemePreference } from '../colorScheme';
import type { NativeEvent, NativeRequest, NativeResult } from '../native';
import type { ShellFileRequest, ShellFileResult, ShellStorageOp, ShellStorageResult } from '../ShellService';
import type { FramePhaseTimings, GpuStageTimings, RendererChoice } from '../GessoRuntime';
import type { IslandShellMessage, IslandUpdate } from '../../islands/IslandProtocol';
import type {
  SurfaceCameraMessage,
  SurfaceCommand,
  SurfaceResetMessage,
  SurfaceShellUpdate,
  SurfacesUnavailableMessage
} from '../../surfaces/SurfaceProtocol';

/**
 * Messages the main-thread shell sends to the render worker.
 *
 * Deliberately small: input, size, and lifecycle. UiElements,
 * component instances, observables and UiNodes never cross the
 * boundary — they are constructed in the worker and stay there.
 */
export type ShellToRuntimeMessage =
  | {
      type: 'init';
      canvas: OffscreenCanvas;
      width: number;
      height: number;
      dpr: number;
      renderer?: RendererChoice;
      /** Ask for the canvas's 2D context opaque; see `WorkerAppOptions.opaqueCanvas`. */
      opaqueCanvas?: boolean;
      /**
       * The page shows the worker's frames: \`canvas\` is on no page, and
       * each drawn frame comes back as a \`present\` message, its picture
       * and its change to the surfaces together. A canvas the page hands
       * the worker (\`transferControlToOffscreen\`) shows its frames when
       * the browser takes them, which a busy worker can hold back: CI's
       * runner showed a frame more than a second after the page had the
       * lifts it sent with it, and the page played a node over the frame
       * before, where an older copy of it still stood.
       */
      present?: true;
      /**
       * How typed text reaches the runtime: `proxy` when the shell has
       * an editing proxy that sends `beforeInput` and composition (then
       * printable key presses are not text); `keys` (default) when key
       * presses are all there is.
       */
      textInput?: 'proxy' | 'keys';
      /**
       * One end of a channel to the application worker, when the shell
       * spawned one.
       *
       * The shell creates both workers and wires them together once,
       * then stays out of the way — it never sees a patch. Owning the
       * spawn rather than letting the render worker nest a worker
       * inside itself keeps the application alive across a render
       * worker being replaced (a renderer switch), and avoids
       * depending on nested worker support, which is not uniform
       * across the webviews this project targets.
       */
      appPort?: MessagePort;
      /** The render worker's end of a channel to the picture worker, when the shell started one (`pictureWorker`). */
      picturePort?: MessagePort;
      /**
       * Whether the shell has an accessibility mirror to feed. False
       * stops the runtime computing the geometry it would need, which
       * is the only per-frame cost the mirror has in here.
       */
      accessibility?: boolean;
      /**
       * Whether the shell wants a `frame` message after every frame.
       * False when nothing on the shell listens (no `onFrame`), since
       * each one is a structured clone of nested objects sixty times a
       * second for the shell to drop. Left out, true, for a shell that
       * predates it.
       */
      frameMetrics?: boolean;
      /**
       * The window's address at start-up, so the first tree is built on
       * the screen it names. Optional for a shell that predates it,
       * which reports the address in a `url` message after this one
       * and so starts on the root route for a frame, as it always did.
       */
      url?: string;
      /**
       * Tab past the application's last stop leaves it, with a
       * `tabExit` message, instead of wrapping; see
       * `WorkerAppOptions.tabExit`.
       */
      tabExit?: boolean;
    }
  | { type: 'resize'; width: number; height: number; dpr: number }
  /**
   * A devtools panel's request (`DevtoolsProtocol.ts`). The worker
   * answers with `devtools` messages; `console` is handled by the
   * worker host, which owns the global the calls are made on.
   */
  | { type: 'devtools'; request: DevtoolsRequest }
  /**
   * `pointer` is the contact: which device, and which of its
   * simultaneous contacts. Optional, so a shell written before touch
   * existed is read as the mouse it was — every touch behaviour in the
   * runtime is opt-in on this field saying `touch`.
   */
  | {
      type: 'pointerDown';
      x: number;
      y: number;
      buttons: number;
      modifiers: UiKeyModifiers;
      pointer?: UiPointerDevice;
      /** How hard the contact presses, 0 to 1, when the browser says (`UiPointerEvent.pressure`). */
      pressure?: number;
      at?: number;
    }
  | {
      type: 'pointerMove';
      x: number;
      y: number;
      buttons: number;
      modifiers: UiKeyModifiers;
      pointer?: UiPointerDevice;
      /** How hard the contact presses, 0 to 1, when the browser says (`UiPointerEvent.pressure`). */
      pressure?: number;
      at?: number;
      /** Counts the moves posted, so the worker's surfaces can say which they were drawn after. */
      seq?: number;
    }
  | {
      type: 'pointerUp';
      x: number;
      y: number;
      buttons: number;
      modifiers: UiKeyModifiers;
      pointer?: UiPointerDevice;
      /** How hard the contact presses, 0 to 1, when the browser says (`UiPointerEvent.pressure`). */
      pressure?: number;
      at?: number;
    }
  | { type: 'pointerCancel'; pointer?: UiPointerDevice; at?: number }
  /**
   * `deltaMode` is the DOM's own value, forwarded rather than
   * translated: a wheel delta is a distance in pixels only when it is
   * 0, and Firefox reports lines. Optional, so a shell that predates
   * it is read as pixels — which is what it was assumed to be.
   */
  | {
      type: 'wheel';
      x: number;
      y: number;
      deltaX: number;
      deltaY: number;
      modifiers: UiKeyModifiers;
      deltaMode?: number;
      /**
       * The legacy `wheelDeltaY`. Forwarded because a detented wheel
       * reports it in multiples of 120 and a precision device does
       * not, and only a detented wheel is worth animating.
       */
      wheelDeltaY?: number;
      at?: number;
    }
  /**
   * `textFollows`: whether the key reached the editing proxy, which
   * turns it into a `beforeinput` of its own. False means the key went
   * to the canvas and its text, if it has any, is the runtime's to make.
   */
  | { type: 'keyDown'; key: string; code?: string; modifiers: UiKeyModifiers; at?: number; textFollows?: boolean }
  | { type: 'keyUp'; key: string; code?: string; modifiers: UiKeyModifiers; at?: number }
  /**
   * A `beforeinput` from the editing proxy, in the DOM's inputType
   * vocabulary. `replaces` is the word an autocorrection corrects.
   */
  | { type: 'beforeInput'; inputType: string; data: string | null; replaces?: UiReplacedRange; at?: number }
  /** The platform moved the editing proxy's caret or selection with no key; offsets into the text it mirrors. */
  | { type: 'moveSelection'; start: number; end: number; at?: number }
  | { type: 'compositionStart'; at?: number }
  /** The composition text so far and the caret offset within it. */
  | { type: 'compositionUpdate'; text: string; caret: number; at?: number }
  /** The committed text; empty when the composition was cancelled. */
  | { type: 'compositionEnd'; text: string; at?: number }
  /** `html` is the clipboard's HTML, when it held some. */
  | { type: 'paste'; text: string; html?: string; at?: number }
  /** The editing proxy lost focus to something outside the app. */
  | { type: 'blur' }
  /** The page was hidden or shown (document.visibilityState). */
  | { type: 'visibility'; visible: boolean }
  /** The surface entered or left fullscreen, however that happened. */
  | { type: 'fullscreenChanged'; active: boolean }
  /**
   * The person's motion preference (`prefers-reduced-motion`), sent
   * once at start-up and again whenever it changes.
   *
   * The first thing this protocol has ever carried that is a
   * *preference* rather than an event or a size. It is inbound because
   * the query needs a window and the animations are in here; see
   * `GessoRuntime.setReducedMotion` for why it is not an environment
   * key.
   */
  | { type: 'reducedMotion'; reduced: boolean }
  /**
   * The appearance the shell is asking for
   * (`prefers-color-scheme`, or an override the host set), sent once at
   * start-up and again whenever it changes.
   *
   * The second preference-shaped message here, and inbound for the same
   * reason as the first — the query needs a window. It differs in who
   * consumes it: reduced motion reaches the animation driver, while
   * nothing in the framework reads this one. It is carried to `ShellService` and no further,
   * because what dark *looks* like is the application's, and a
   * framework that shipped an answer would be shipping a palette.
   *
   * Always resolved to one of the two appearances. `auto` is a thing a
   * host tells a shell, not a thing that crosses.
   */
  | { type: 'colorScheme'; scheme: ColorScheme }
  | { type: 'contrast'; contrast: UiContrast }
  /** The browser's text-size setting over 16; see `textSize.ts` and `GessoRuntime.setTextScale`. */
  | { type: 'textScale'; scale: number }
  | { type: 'pointer'; pointer: UiPointer }
  /** Whether the window is shown and holds the focus; once at start-up and on every change. See `ShellService.windowActive`. */
  | { type: 'windowActive'; active: boolean }
  /**
   * What the window's own chrome is covering on each edge: the safe
   * area a notch or a home indicator takes, and the strip a soft
   * keyboard covers, read from `visualViewport` and the
   * `env(safe-area-inset-*)` custom properties. Sent once at start-up
   * and again whenever they change, which on a phone is every frame of
   * a keyboard sliding up.
   *
   * Inbound for the reason the two above are: `visualViewport` needs a
   * window. Four plain numbers cross, and nothing else, because what to
   * do about a keyboard is a layout question and layout is in here.
   * `GessoRuntime.setViewportInsets` publishes them into the
   * application's inset registry, where they compose by maximum with
   * whatever the application's own floating bars publish; see
   * `UiInsetRegistry` for why by maximum.
   */
  | { type: 'viewportInsets'; insets: UiInsets }
  /**
   * Where the window's address is now: once at start-up, and again for
   * every back, forward or typed address afterwards.
   *
   * The third preference-shaped message on this protocol, and for the
   * same reason as `reducedMotion`: `location` and `history` are the
   * shell's and the routes are in here. A url is the whole of what
   * routing puts on the wire — patterns, params, guards and screens
   * never leave the render thread, because a route holds a component
   * class and a component class cannot be posted anywhere.
   */
  | { type: 'url'; url: string }
  /**
   * What became of a popup the render worker asked for: `opened` is
   * false when the browser refused it, which is a thing an application
   * must be able to route around rather than a failure to log.
   *
   * The only reply on this protocol to a request from the other side,
   * which is why it carries the request's `id` rather than standing on
   * its own like the preference messages above it.
   */
  | { type: 'popupResult'; id: number; opened: boolean }
  /**
   * Whether a `clipboard` request's text reached the clipboard, under
   * the request's `id`. False when the browser refused both ways of
   * writing it.
   */
  | { type: 'clipboardResult'; id: number; copied: boolean }
  /** What a `clipboardRead` request found, under its `id`: null when the browser would not say. */
  | { type: 'clipboardReadResult'; id: number; text: string | null }
  /**
   * What the page draws under the app's canvas (the surfaces' WebGL layer
   * and display lists) for an `underlayCapture` request, under its `id`:
   * null when nothing is drawn there; `note` says why it is missing when
   * it should be there and cannot be (a browser with no WebGL).
   */
  | { type: 'underlayCaptureResult'; id: number; bitmap: ImageBitmap | null; note?: string }
  /**
   * What the shell found in `localStorage` for a `storage` request
   * (ShellStorage). The second reply on this protocol, and it carries
   * its request's `id` for the same reason `popupResult` does.
   */
  | { type: 'storageResult'; id: number; result: ShellStorageResult }
  /**
   * What the shell did with a file request (ShellService.openFiles and
   * its siblings), under the request's `id`. A file read comes back
   * with its bytes, transferred rather than copied.
   */
  | { type: 'fileResult'; id: number; result: ShellFileResult }
  /** What the page's native host made of a `native` request (NativeService), under its `id`. */
  | { type: 'nativeResult'; id: number; result: NativeResult }
  /** Something the page's native host said unprompted: a menu item chosen, a deep link. */
  | { type: 'nativeEvent'; event: NativeEvent }
  | { type: 'inspector'; enabled: boolean }
  /**
   * What an assistive technology did to the accessibility mirror: a
   * press, a focus move, or a value set.
   *
   * The fourth preference-shaped asymmetry on this protocol, and the
   * only *input* on it that no device produced. It arrives by id
   * rather than by coordinate because that is what the mirror has: an
   * element standing for a node, with no idea where the person's
   * pointer is or whether there is one. `GessoRuntime.applySemanticsAction`
   * turns it back into the events a pointer and a keyboard produce.
   */
  | { type: 'semanticsAction'; action: UiSemanticsAction }
  /**
   * Files dragged over the canvas from outside the application, and
   * let go on it: `UiDragSession.applyFileDrop` turns the four phases
   * into a drag like any other. On `drop` the files' bytes ride along
   * and are transferred rather than copied; see `attachFileDrop`.
   */
  | UiFileDropMessage
  /**
   * How a drag out of the application goes (`dragOut`): started, over
   * this canvas, let go on it, and ended. The platform runs the drag, so
   * the shell is who hears of it.
   */
  | UiDragOutMessage
  /**
   * What the shell's audio element is doing: on every state change and
   * about once a second while it plays. The element lives on the shell
   * because no worker can make a sound; `AudioService` is its client
   * and moves the position on between samples. See `AudioSink`.
   */
  | { type: 'audioSample'; sample: AudioSample }
  /**
   * What the platform's media controls asked for (the keyboard's media
   * keys, the OS overlay). Play and pause were already done to the
   * element and arrive as samples too; next and previous are the
   * application's to answer.
   */
  | { type: 'audioAction'; action: AudioAction }
  /**
   * One display refresh, forwarded from the shell's
   * `requestAnimationFrame`.
   *
   * The render worker's frames were paced by a fixed 16ms timer,
   * because `requestAnimationFrame` is tied to the compositor and does
   * not exist off the main thread. That capped every display at
   * roughly sixty and aligned to none of them. The shell runs the loop
   * and forwards the beat; `time` is the rAF timestamp, so the
   * runtime's frame times stay on the same clock the display is on.
   *
   * Sent only between `frameLoop` starting and stopping, so an idle
   * app exchanges nothing.
   */
  | { type: 'tick'; time: number }
  /** The page has shown a \`present\` the worker sent (\`FramePresenter\`). */
  | { type: 'frameShown' }
  /**
   * The display's interval as the shell's \`requestAnimationFrame\` sees
   * it, sent once the worker is ready, with the shell's \`timeOrigin\` so
   * the worker can read the shell's frame times on its own clock.
   *
   * A worker's own refreshes can be no display's at all: WebKit's come
   * from a timer near 65 Hz, on no display's beat. The frame clock then
   * keeps time by the shell's refreshes instead; see
   * \`UiHostFrameClock.displayInterval\`.
   */
  | { type: 'displayInterval'; ms: number; origin: number }
  /**
   * What a DOM island's element did: emitted an event, took DOM focus,
   * or had its form submitted from the page. See `IslandProtocol.ts`.
   */
  | IslandShellMessage
  | SurfaceCameraMessage
  | SurfaceResetMessage
  | SurfacesUnavailableMessage
  | { type: 'dispose' };

/**
 * Where an error the worker reports came from.
 *
 * The shell cannot see a worker's exceptions, so this is the only
 * thing that tells a developer *what* is broken rather than only what
 * threw — and the four cases have genuinely different consequences:
 *
 *   - `message`   — thrown while handling a message from the shell.
 *     Input or a resize was dropped; the app is otherwise intact.
 *   - `uncaught`  — an exception or a rejected promise nothing caught,
 *     which is almost always a frame. The scheduler had already
 *     drained the dirty set for that frame, so the work it held is
 *     gone and the surface can be stale until something dirties those
 *     nodes again. The most serious of the four.
 *   - `renderer`  — the backend refused to draw (a lost GPU device, a
 *     surface it could not configure). Layout and state are fine.
 *   - `channel`   — a channel's worker or its patch stream threw. The
 *     view is intact; the data behind it stopped.
 *   - `listener`  — one of the application's own event listeners threw.
 *     The dispatcher caught it so the event still reached the rest of
 *     the tree, so this is the one source that costs the running
 *     application nothing but whatever the handler was supposed to do.
 */
export type RuntimeErrorSource =
  | 'message'
  | 'uncaught'
  | 'renderer'
  | 'channel'
  | 'listener'
  /**
   * Part of the tree failed to build: a stream bound to a property or to
   * a node's children threw, a screen's component threw as the router
   * showed it, or a modifier threw. The rest of the screen goes on, and
   * that part keeps what it last showed, so nothing on it says so.
   */
  | 'build'
  /**
   * A frame threw. The frame was abandoned and the clock kept
   * running, so the application is still drawing: this is a report,
   * not an obituary.
   *
   * Its own source because it used to arrive as `message` — the throw
   * escaped into whatever was forwarding the tick — and that both
   * mislabelled it and stopped the application, since nothing re-armed
   * the clock afterwards.
   */
  | 'frame';

/**
 * Messages the render worker sends back.
 *
 * The shell owns no UI state, so this carries only observability:
 * readiness, frame timings, and errors that would otherwise be
 * invisible inside a worker.
 */
export type RuntimeToShellMessage =
  | { type: 'ready' }
  | {
      type: 'frame';
      frame: number;
      durationMs: number;
      nodes: number;
      measured: number;
      relayoutRoots: number;
      layoutPasses: number;
      at: number;
      inputLatencyMs: number | null;
      time: number | null;
      wheelScroll: { readonly x: number; readonly y: number } | null;
      phases: FramePhaseTimings;
      renderer: RendererBackend | 'pending';
      gpu: GpuStageTimings | null;
    }
  | { type: 'error'; message: string; stack?: string; source: RuntimeErrorSource }
  /** A report on the hovered node while the inspector is on; null when nothing is hovered. */
  | { type: 'inspect'; report: UiNodeReport | null }
  /** An answer to a devtools request, or an update to something a panel is watching. */
  | { type: 'devtools'; event: DevtoolsEvent }
  /** The CSS cursor the hovered node asks for; null for the default arrow. */
  | { type: 'cursor'; cursor: string | null }
  /**
   * What the pointer is over that can be dragged out of the application,
   * with its data, and null when it is over nothing that can; and,
   * while such a drag is over the canvas, whether a zone there would take
   * it. Ahead of the drag, because the page has to give the data in the
   * event that starts it. Files cross as Blobs, whose bytes stay put.
   */
  | DragOutRuntimeMessage
  /**
   * Which way the runtime could scroll under the pointer, and whether
   * it has anything scrollable at all.
   *
   * Pushed ahead of the wheel it answers for, because the shell has
   * to decide `preventDefault()` synchronously and the runtime is a
   * message away. Without it the shell must either swallow every
   * wheel — making the canvas a scroll trap in the page around it —
   * or swallow none, and let one wheel scroll twice.
   *
   * `scrollsAnything` is the coarser tree-level answer, and drives
   * the canvas's `touch-action`: that is latched when a finger lands,
   * so there is no hover position it could have been derived from.
   */
  | { type: 'scrollability'; scrollability: UiScrollability; scrollsAnything: boolean }
  /**
   * The keys that scroll a page which the application will use at its
   * focus, for the shell to cancel the page's own scroll on the spot:
   * the wheel's `scrollability`, for the keyboard. See
   * `GessoRuntime.onClaimedKeys`.
   */
  | { type: 'claimedKeys'; keys: readonly string[] }
  /**
   * Tab moved past the last stop (1) or Shift+Tab before the first
   * (-1), and the runtime dropped focus, for the shell to move the
   * page's focus on. Sent only when `init` asked for `tabExit`.
   */
  | { type: 'tabExit'; direction: 1 | -1 }
  /**
   * The focused editable's text, selection and caret box for the
   * editing proxy to mirror; null when no editable has focus.
   */
  | { type: 'editing'; state: EditingState | null }
  /**
   * The text selected by dragging over static text, empty when none is.
   * The shell keeps it to answer the browser's `copy` event, which
   * has to be answered in the task that fires it.
   */
  | { type: 'selectionText'; text: string }
  /**
   * Put text on the clipboard (ShellService.copyText), or a PNG with
   * text beside it (ShellService.copyImage). `id` pairs it with the
   * `clipboardResult` that comes back, once.
   */
  | { type: 'clipboard'; id: number; text: string; image?: Uint8Array }
  /** Read the clipboard's text (ShellService.readText). `id` pairs it with the `clipboardReadResult` that comes back. */
  | { type: 'clipboardRead'; id: number }
  /**
   * The pixels the page draws under the app's canvas, for `ui_screenshot`:
   * a region in logical pixels, drawn at `scale`. `id` pairs it with the
   * `underlayCaptureResult` that comes back, once.
   */
  | { type: 'underlayCapture'; id: number; x: number; y: number; width: number; height: number; scale: number }
  /** Open a URL in a new tab (ShellService.openUrl). */
  | { type: 'openUrl'; url: string }
  /**
   * Open the app at one of its own urls somewhere new
   * (ShellService.openRoute). `url` is the router's, not an address:
   * the shell turns it into one, through its `onOpenRoute` or its
   * history, or follows it in place when it has neither.
   */
  | { type: 'openRoute'; url: string }
  /**
   * Replace the page with a url, leaving the app (ShellService.redirect).
   * `url` is as the component gave it, relative or not; the shell
   * resolves it against the page and refuses a scheme that is not
   * http, https or the page's own.
   */
  | { type: 'redirect'; url: string }
  | { type: 'fullscreen'; enter: boolean }
  /**
   * Whether leaving the page would lose work (ShellService.warnOnLeave):
   * the shell listens for `beforeunload` while it is on, and not at all
   * otherwise.
   */
  | { type: 'leaveWarning'; on: boolean }
  /** The page's title (ShellService.setTitle): the shell writes it to `document.title`. */
  | { type: 'title'; title: string }
  /** Whether the app has a find bar (ShellService.claimFindShortcut), so the shell takes Ctrl/Cmd+F. */
  | { type: 'findShortcut'; on: boolean }
  /**
   * Report this appearance from now on (ShellService.preferColorScheme):
   * `light` or `dark`, or `auto` to follow `prefers-color-scheme` again.
   * The shell does what `WorkerApp.setColorScheme` does, and answers
   * with `colorScheme`.
   */
  | { type: 'preferColorScheme'; preference: ColorSchemePreference }
  /**
   * Open a sized, named window and report back whether the browser
   * allowed it (ShellService.openPopup).
   *
   * The only shell request that is answered. `id` pairs this with the
   * `popupResult` that comes back; the shell must send exactly one per
   * request, because the promise waiting on it settles once.
   *
   * Sent ahead of any slow work on purpose: the browser grants a window
   * only while the click that prompted it is still fresh, so a render
   * worker that resolves a url first will find the window refused.
   */
  | { type: 'popup'; id: number; url: string; name: string; width: number; height: number }
  /**
   * Read, write, remove or list in `localStorage`, which lives on the
   * window and nowhere else (ShellStorage).
   *
   * Answered, like `popup`, and `id` pairs the two. The shell performs
   * exactly the call it is given and decides nothing about the key,
   * which is what keeps it the dumb half of the thread model.
   */
  | { type: 'storage'; id: number; op: ShellStorageOp; key: string; value?: string }
  /**
   * Open, save, reopen, list or forget files (ShellService.openFiles
   * and its siblings). Answered with `fileResult`. Sent at once, like
   * `popup`, because a picker is shown only while the click that asked
   * for it is fresh.
   */
  | { type: 'file'; id: number; request: ShellFileRequest }
  /**
   * A platform service (NativeService): a picker, the clipboard, a
   * notification, a menu. Answered with `nativeResult`. Sent at once,
   * like `file`, because a picker is shown only while the click that
   * asked for it is fresh.
   */
  | { type: 'native'; id: number; request: NativeRequest }
  /** The router navigated; the shell owns the address bar (RouterService). */
  | { type: 'history'; action: 'push' | 'replace' | 'back' | 'forward'; url?: string }
  /** Load, play, pause, seek, set the volume or the OS metadata (AudioService). */
  | { type: 'audio'; request: AudioRequest }
  /**
   * What the accessibility mirror needs to keep up with this frame:
   * the semantics patches, the boxes that moved, and the focused node
   * when focus moved.
   *
   * Sent only while the shell has a mirror attached — a `SemanticsMirror`
   * subscribes by existing, and a runtime nobody is mirroring computes
   * no geometry at all. Records and boxes travel at different cadences
   * and are one message anyway; `UiSemanticsUpdate` says why.
   */
  /**
   * Whether the runtime currently wants display refreshes.
   *
   * The shell answers by running or stopping a `requestAnimationFrame`
   * loop that sends `tick`. It is a state rather than a per-frame
   * request because a request-per-frame costs a round trip inside
   * every frame: a request that reaches the shell after that vsync's
   * callback has run waits for the next one, and the frame rate
   * halves.
   */
  | { type: 'frameLoop'; running: boolean }
  /**
   * One `resize` has been applied, and the shell may send the next.
   *
   * A resize is the one shell message whose handling costs a full
   * layout, and `ResizeObserver` delivers one per refresh while a
   * window edge is dragged. A worker slower than the display therefore
   * accumulates a queue of sizes it must lay out and paint in turn,
   * every one of them already wrong, and the lag grows for as long as
   * the drag lasts rather than settling.
   *
   * So the shell keeps at most one resize in flight and remembers only
   * the latest size it has not sent. This message is what lets it: the
   * worker has drained the previous one, so the current size can go
   * now. Nothing is dropped that anyone can see — the last size always
   * gets sent, because it is the one held back.
   *
   * The dimensions ride along so the shell can tell an acknowledgement
   * of the size it is holding from one it has already superseded.
   */
  | { type: 'resized'; width: number; height: number; dpr: number }
  | { type: 'semantics'; update: UiSemanticsUpdate }
  /**
   * This frame's change to the DOM islands: elements to make or drop,
   * their props, where each one is and what covers it, and which has the
   * focus. Sent after layout and before paint, so it leaves for the main
   * thread as early as it can; see `IslandService`.
   */
  | { type: 'islands'; update: IslandUpdate }
  /** This frame's change to the surfaces' layers, their bitmaps transferred; see \`SurfaceHost\`. */
  | { type: 'surfaces'; update: SurfaceShellUpdate }
  /**
   * A frame for the page to show, when it shows them (\`init.present\`):
   * its picture, and the changes to the surfaces up to it, in order, which
   * the page applies in the same task, so they show on the same refresh.
   * Each leaves as soon as it is drawn, up to three unanswered
   * (\`frameShown\`); past that, the next answer takes the newest picture,
   * with all the changes since.
   */
  | { type: 'present'; bitmap: ImageBitmap; surfaces: readonly SurfaceShellUpdate[] }
  /** A surface's camera moved, configured or dragged by the app; see \`SurfaceView\`. */
  | { type: 'surfaceCommand'; command: SurfaceCommand };

/**
 * The set of shell messages that carry a user input.
 *
 * The shell stamps these with `at` and the runtime measures against
 * them; everything else in the protocol is a size, a preference or a
 * lifecycle signal and has no latency to speak of.
 */
const INPUT_MESSAGE_TYPES: ReadonlySet<string> = new Set([
  'pointerDown',
  'pointerMove',
  'pointerUp',
  'pointerCancel',
  'wheel',
  'keyDown',
  'keyUp',
  'beforeInput',
  'moveSelection',
  'compositionStart',
  'compositionUpdate',
  'compositionEnd',
  'paste'
]);

export function isInputMessage(message: ShellToRuntimeMessage): message is ShellToRuntimeMessage & { at?: number } {
  return INPUT_MESSAGE_TYPES.has(message.type);
}

/**
 * The inputs a person makes one at a time, whose frame is drawn as soon
 * as they are routed (`GessoRuntime.answerInput`). Pointer moves and the
 * wheel come in streams, and wait for the refresh that coalesces them.
 */
const DISCRETE_INPUT_TYPES: ReadonlySet<string> = new Set([
  'pointerDown',
  'pointerUp',
  'keyDown',
  'beforeInput',
  'moveSelection',
  'compositionUpdate',
  'compositionEnd',
  'paste'
]);

export function isDiscreteInputMessage(message: ShellToRuntimeMessage): boolean {
  return DISCRETE_INPUT_TYPES.has(message.type);
}

/**
 * Milliseconds since the Unix epoch, at `performance.now()`'s
 * resolution.
 *
 * Input latency is the one measurement in this protocol that spans two
 * threads, and `performance.now()` cannot span them: a worker's time
 * origin is its own creation, not the document's, so the shell's
 * reading and the worker's reading are counted from different
 * moments. Adding `timeOrigin` puts both on one clock.
 *
 * `FrameMetrics.at` deliberately does *not* use this — it is only ever
 * subtracted from another reading taken on the same thread, and its
 * docblock explains why that is the honest measure of a stall.
 */
export function epochNow(): number {
  if (typeof performance === 'undefined') {
    return Date.now();
  }
  return performance.timeOrigin + performance.now();
}

/**
 * When a DOM event actually happened, on the same epoch clock.
 *
 * `event.timeStamp` is set by the browser when it creates the event,
 * not when a listener runs, and that difference is the whole point of
 * this measurement: a shell busy for two seconds runs its listener two
 * seconds late, and stamping inside the listener would record the
 * delay as zero. Reading the event's own clock is what makes a blocked
 * shell visible.
 */
export function epochFromEvent(event: { timeStamp: number }): number {
  if (typeof performance === 'undefined') {
    return Date.now();
  }
  return performance.timeOrigin + event.timeStamp;
}

export function modifiersFrom(event: {
  shiftKey: boolean;
  ctrlKey: boolean;
  altKey: boolean;
  metaKey: boolean;
}): UiKeyModifiers {
  return { shift: event.shiftKey, ctrl: event.ctrlKey, alt: event.altKey, meta: event.metaKey };
}

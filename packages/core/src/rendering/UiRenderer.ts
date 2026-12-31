import type { MotionLiftRefusal } from './MotionLift';
import type { UiKeptPicture } from './UiKeptPicture';
import type { SurfaceFrameUpdate } from './SurfaceLayers';
import type { UiNode } from '../graph/UiNode';
import type { LayoutReader, RenderContext } from './RenderContext';

export type RendererBackend = 'canvas2d' | 'webgpu';

/**
 * A rendering backend for the retained UI tree.
 *
 * render() is the contract that matters: it turns the retained tree
 * plus its layout records into pixels on whatever surface the backend
 * owns. A backend decides painting, transforms, clipping and state
 * isolation; it never owns composition, bindings, layout or
 * scheduling.
 *
 * The lifecycle around it is what lets a runtime hold "a renderer"
 * without knowing which: `initialize()` resolves when drawing can
 * start (immediately for Canvas2D; after the adapter and device for
 * WebGPU), `isReady` says whether a frame would draw, `resize` follows
 * the surface, `dispose` releases what the backend created.
 */
export interface UiRenderer {
  readonly backend: RendererBackend;
  /** Resolves when render() can draw. Rejects when the backend is unavailable. */
  initialize(): Promise<void>;
  /** False before initialize() resolves and after the backend is lost or disposed. */
  readonly isReady: boolean;
  render(root: UiNode, context: RenderContext): void;
  /** Resizes the drawing surface to a logical size at a device pixel ratio. */
  resize(width: number, height: number, dpr: number): void;
  /**
   * A declared font face finished loading. A renderer that keeps
   * rasterised glyphs drops them, because the ones it has were drawn
   * with the fallback. Canvas2D keeps none and need not implement it.
   */
  fontsChanged?(): void;
  /**
   * The browser emptied the canvas and handed it back. A renderer that
   * keeps pixels of its own in canvases drops them, since those were
   * emptied too and will not say so. The next frame redraws everything.
   */
  surfaceRestored?(): void;

  /**
   * The page is shown again after being hidden. A
   * browser may have taken back a hidden canvas without saying so: the
   * renderer lets go of what it cannot vouch for and keeps the rest.
   * Without it, `surfaceRestored` is called instead.
   */
  surfaceShown?(): void;
  /**
   * When, on the \`performance.now\` clock, the renderer wants a frame
   * though nothing changes: Canvas2D's kept subtrees, drawn stretched
   * while a zoom moves, are drawn sharp once it settles, and nothing
   * else would ask for that frame. Undefined when nothing waits. Read
   * after each frame.
   */
  nextRepaint?(): number | undefined;
  /**
   * The frame \`nextRepaint\` wanted is coming: true when the renderer
   * says itself what it draws on it, so the runtime asks for a frame with
   * nothing changed (\`UiScheduler.repaint\`); false, or none, for the
   * runtime to have the whole tree drawn again.
   */
  repaintComing?(): boolean;
  /**
   * Between frames: makes what the next frames will need and nothing
   * has drawn yet, until \`deadline\` on the \`performance.now\` clock.
   * Canvas2D builds the layer of a scroll container the last frame drew
   * directly, so its first scroll copies the layer, and makes the
   * pictures of \`paint\` nodes about to scroll into view, so the frame
   * one arrives in copies a bitmap rather than running its painter,
   * and draws the kept pixels of \`rasterize\` subtrees off screen once
   * no frame has been drawn for a while. True when it stopped with more
   * to make; a time on the same clock when it wants to be asked again
   * then, though no frame comes; false when it has nothing to make.
   */
  prepareAhead?(layout: LayoutReader, deadline: number): boolean | number;

  /**
   * For the pixels kept of a `rasterize` node that
   * show it as it is now, a number that moves each time they are drawn
   * again; undefined when none kept do (see `pictureListener`). Read after each
   * frame and after `prepareAhead`. A renderer that keeps none need not
   * implement it.
   */
  pictureVersion?(node: UiNode): number | undefined;

  /**
   * A copy of the pixels kept of a `rasterize` node, when they show it as
   * it is now: a bitmap of the caller's, to show after the node is gone
   * (a frame built again for a save keeps showing the last one until it
   * has drawn). Null when none current are kept.
   */
  pictureOf?(node: UiNode): UiKeptPicture | null;

  /**
   * How many times since the last call a node lifted to the page was drawn
   * here instead, by why (\`MotionLiftRefusal\`), and the count started
   * again. A renderer that lifts nothing need not implement it.
   */
  takeLiftRefusals?(): Readonly<Partial<Record<MotionLiftRefusal, number>>>;

  /** Whether any pixels of a `rasterize` node are kept, up to date or not. */
  pictureKept?(node: UiNode): boolean;

  /**
   * A number that moves whenever what `pictureVersion` or `pictureKept`
   * answers for any node may have, so a caller that asks of many nodes
   * after each frame can skip a frame that left it. Undefined when it
   * cannot be said; a renderer need not implement it.
   */
  pictureRevision?(): number | undefined;

  /**
   * The `pictureListener` nodes whose kept pixels were let go since the last
   * call, though they may be kept again now.
   */
  takeLostPictures?(): ReadonlySet<UiNode> | undefined;

  /**
   * What changed for the page's surfaces since the last call (see the
   * \`surface\` property): their boxes, their layers' places and new
   * pixels, and the layers gone. Null when nothing did. Canvas2D only.
   */
  /**
   * Whether the page is moving a surface's camera: while it is, what
   * the surface shows is stretched rather than painted at each scale.
   * `leads`: the browser scrolls it (`SurfaceCameraMessage.leads`), so
   * its tiles are painted ahead of it while it moves too.
   */
  surfaceMoving?(id: string, moving: boolean, leads?: boolean): void;
  /** The page lost the layers it held; they are sent again. */
  surfaceReset?(): void;
  takeSurfaceUpdate?(layout: LayoutReader): SurfaceFrameUpdate | null;
  /**
   * Whether the last \`render\` drew on the canvas: false for a frame whose
   * changes were all elsewhere (a surface's tiles, a lift on the page), so
   * a page showing the canvas's frames keeps the picture it has.
   */
  readonly canvasDrawn?: boolean;
  dispose(): void;
}

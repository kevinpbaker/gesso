import type { UiNode } from '../graph/UiNode';
import type { ScreenWays, StickyTerms } from '../layout/LayoutEngine';
import type { LayoutMoves } from '../layout/LayoutMoves';
import type { LayoutBox } from '../layout/LayoutTypes';
import type { LayoutRecord } from '../layout/LayoutRecord';
import type { TextMeasurer } from '../layout/TextMeasurer';
import type { OverlayShape } from './OverlayShapes';
import type { UiFrame } from '../scheduler/UiFrame';

/**
 * Read access to the layout projection consumed by renderers.
 *
 * Renderers never compute geometry; they read the records the
 * LayoutEngine produced for the current frame. LayoutEngine
 * implements this directly, so the renderer is not coupled to the
 * concrete engine class.
 */
export interface LayoutReader {
  recordFor(node: UiNode): LayoutRecord | undefined;
  /**
   * Every `position: 'sticky'` node. A scroll layer reads it to repaint
   * where a sticky node was and is, since a scroll moves one without
   * moving its box. A reader without it gets no scroll layers.
   */
  allStickyNodes?(): ReadonlySet<UiNode>;
  /**
   * How a sticky node's shift follows its scroll container's offset
   * (see \`LayoutEngine.stickyTerms\`): what lets a renderer hand a
   * sticky box in a surface the page scrolls to the page, which holds
   * it where it sticks on its own frame. A reader without it keeps such
   * a box in the surface's tiles.
   */
  stickyTerms?(node: UiNode): StickyTerms | null;
  /**
   * Every laid-out `paint` node, and where one is drawn on the canvas:
   * what a renderer reads to make pictures ahead of a scroll (see
   * `UiRenderer.prepareAhead`). A reader without them gets none made.
   */
  allPaintNodes?(): ReadonlySet<UiNode>;
  /**
   * Every laid-out node marked `rasterize`: what a renderer reads to
   * keep those off screen as pixels between frames, ahead of a pan or
   * a zoom out (see `UiRenderer.prepareAhead`). A reader without it
   * gets none drawn ahead.
   */
  allRasterizedNodes?(): ReadonlySet<UiNode>;
  /**
   * A number that changes whenever a node's place in the layout may
   * have, transforms apart (see `LayoutEngine.flowVersion`). A renderer
   * that keeps where nodes were reads it to skip asking again on a frame
   * that moved nothing; a reader without it is asked every frame.
   */
  readonly flowVersion?: number;
  /**
   * Keeps the moves under a node apart from now on, in
   * `LayoutMoves.scopes`: what a renderer that keeps that subtree's
   * pixels alone (a surface's tiles) reads. A reader without it has
   * only the moves of the whole tree.
   */
  trackMoves?(node: UiNode): void;
  untrackMoves?(node: UiNode): void;
  screenBox?(node: UiNode): LayoutBox;
  /** `screenBox` for many nodes in one pass; see `LayoutEngine.screenBoxVia`. */
  screenBoxVia?(node: UiNode, ways: ScreenWays): LayoutBox;
}

/**
 * Frame-level inputs handed to every renderer.
 *
 * Deliberately renderer-agnostic: layout and text are shared by
 * Canvas2D, WebGPU, and any future backend. Surface-specific state
 * (the canvas itself) is injected per renderer, so the rest of the
 * runtime never knows which surface is attached.
 */
export interface RenderContext {
  readonly layout: LayoutReader;
  readonly text: TextMeasurer;
  /**
   * The frame's timestamp (ms, same clock as performance.now), used to
   * fade overlay scrollbars. Defaults to the current time.
   */
  readonly now?: number;
  /**
   * Debugging shapes drawn over the finished scene in layout-root
   * pixels — the layout inspector's boxes and heatmap. Both backends
   * draw them, so the inspector looks the same on either.
   */
  readonly overlay?: readonly OverlayShape[];
  /**
   * What changed since the previous frame this renderer was handed,
   * when the caller knows. Absent, a renderer knows nothing about the
   * last frame and draws this one from scratch, which is always right.
   *
   * Only the runtime passes it, and only when it can vouch for it.
   * Canvas2D uses it to keep a scroll container's content as pixels
   * across frames that only scrolled it (see `ScrollLayers.ts`), and a
   * change it was not told about would leave those pixels stale, so
   * the promise matters more than the saving.
   */
  readonly changes?: RenderChanges;
}

/**
 * The change set a frame was drawn for: what the frame dirtied, and
 * whether layout moved anything since the last frame.
 *
 * The two halves answer different questions. The dirty set says which
 * nodes had a property written or were marked for a repaint — the
 * paint changes, and the scroll offsets, which dirty the container
 * and nothing else. It cannot say which boxes a layout pass moved,
 * because a pass moves siblings and descendants that nobody dirtied;
 * the version answers that, bluntly, for the whole tree.
 */
export interface RenderChanges {
  /**
   * The nodes dirtied since the previous frame this renderer drew,
   * with the flags they were dirtied under. Nothing was dirtied after
   * it was collected: a caller that cannot promise that passes no
   * `changes` at all.
   */
  readonly frame: UiFrame;
  /**
   * `LayoutEngine.geometryVersion` as of this frame. Unchanged since
   * the previous frame means no box moved anywhere in the tree.
   */
  readonly geometryVersion: number;
  /**
   * What moved since the previous frame, and where from
   * (`LayoutEngine.takeMoves`). When it is complete, a frame whose
   * geometry changed is drawn where each moved node was and where it
   * is, rather than whole. Absent, any move draws the whole frame.
   */
  readonly moved?: LayoutMoves;
}

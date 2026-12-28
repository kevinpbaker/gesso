import type { LayoutBox } from '../layout/LayoutTypes';
import type { UiSemanticsPatch } from './UiSemanticsDiff';

/**
 * Where a mirrored record is, in canvas pixels.
 *
 * `UiSemanticsRecord` deliberately carries no geometry — see the
 * argument in `UiSemanticsTree.ts` — but the mirror needs one anyway:
 * an off-screen element that is not over the node it stands for gives
 * a screen reader's cursor rectangle, a magnifier and a touch
 * exploration the wrong answer. So position travels separately, at a
 * different cadence: a record changes when a node's *meaning* changes,
 * a box changes whenever the page scrolls.
 */
export interface UiSemanticsBox {
  readonly id: string;
  readonly box: LayoutBox;
  /**
   * How far the mirrored scroll containers above it were scrolled when
   * the box was read, added up; absent for none. `box` plus this is where
   * the node would be with every one of them at its start, which a scroll
   * does not change. That is what a mirror whose containers really scroll
   * places an element by, and what decides whether a box is sent again.
   */
  readonly scrolled?: { readonly x: number; readonly y: number };
}

/**
 * Where a mirrored scroll container is, so its element can be scrolled to
 * the same place.
 *
 * `x` and `y` run from 0 at the low end (the left edge, the top) in both
 * reading directions, as an element's `scrollLeft` does for content laid
 * out from the left. `width` and `height` are the content's. One no
 * larger than the container's box in both means it no longer scrolls.
 */
export interface UiSemanticsScroll {
  readonly id: string;
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
}

/**
 * What a shell needs to keep an accessibility mirror in step with one
 * frame.
 *
 * The parts change at different cadences, which is why they are one
 * message and not several: `patches` on a frame that changed what the
 * tree means, `boxes` on a frame that moved something (only the ones
 * that actually moved, and a scroll moves none of what it scrolls),
 * `scrolls` on a frame that scrolled, `focused` when focus moved. Any of them can be
 * empty, and an update with nothing in it is never sent.
 */
export interface UiSemanticsUpdate {
  /** Records added, updated or removed since the last update. */
  readonly patches: readonly UiSemanticsPatch[];
  /** The mirrored nodes whose box changed, in document order. */
  readonly boxes: readonly UiSemanticsBox[];
  /** The mirrored scroll containers that scrolled, or whose content changed size. */
  readonly scrolls?: readonly UiSemanticsScroll[];
  /**
   * The id of the node holding focus, or null for none — present only
   * when it changed, so a shell that sees no key does not move DOM
   * focus and interrupt whatever the person was reading.
   */
  readonly focused?: string | null;
  /**
   * The answer to a `reveal`: the id of the node asked about, then of the
   * node a press at its centre would reach, or undefined when that is
   * nothing. The second need not have a record. A node's id starts with
   * its parent's, so the mirror finds the record it is under.
   */
  readonly reached?: readonly [asked: string, hit: string | undefined];
}

/**
 * Something an assistive technology did to a mirrored element, on its
 * way back to being input.
 *
 * The names are the actions the platform APIs actually expose on a
 * generic element: a press ("do default action" on macOS, `Invoke` on
 * Windows), moving the keyboard focus, setting a value, and asking for
 * the element's context menu ("show menu" on macOS, VoiceOver's
 * VO+Shift+M, which a browser hands the page as a `contextmenu` event),
 * stepping a value up or down (`increment` and `decrement`: VoiceOver's
 * VO+Up on a slider, a swipe up in TalkBack), and scrolling a container
 * to a place, which is also how a browser brings an element into view for
 * a reader. `key` is any other key a browser made for an AT and aimed at
 * an element, as WebKit does Escape for VoiceOver's scrub to dismiss.
 * Everything else an AT can do — walking, reading, describing — is
 * answered by the mirror itself and never reaches the runtime.
 *
 * `reveal` is a tool's rather than an AT's: something about to press the
 * node with a real pointer asks for it to be scrolled into view, and for
 * where it is and whether anything covers it (`UiSemanticsUpdate.reached`).
 * The box the mirror has cannot say. One that scrolled away keeps the
 * last box it had on screen.
 */
export interface UiSemanticsAction {
  /** The `UiNode.id` of the record the action was taken on. */
  readonly id: string;
  readonly action:
    | 'click'
    | 'focus'
    | 'setValue'
    | 'showMenu'
    | 'reveal'
    | 'increment'
    | 'decrement'
    | 'scroll'
    | 'key';
  /** The new text, for `setValue`; the key's name, as `KeyboardEvent.key` has it, for `key`. */
  readonly value?: string;
  /** Where to scroll to, for `scroll`: as `UiSemanticsScroll` counts it. */
  readonly x?: number;
  readonly y?: number;
}

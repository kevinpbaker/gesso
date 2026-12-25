import { createEnvironmentKey, type Reactive, type UiChild, type UiNode } from 'gesso-core';
import { internalState } from '../InternalState';

/**
 * The side of the anchor an entry opens on and, after a dash, the edge
 * of the anchor it lines up with along that side; the bare side
 * centres.
 *
 * **`start` and `end` are the reading edges.** Along the top or the
 * bottom, `-start` lines the entry up with the anchor's start edge,
 * which is its left in left-to-right text and its right in
 * right-to-left text: a list under a field begins where the field's
 * text does. As a side, `start` and `end` open beside the anchor
 * toward those edges, so a submenu given `end-start` opens past the
 * end of its row whichever way the row reads. Along the left or right
 * side the alignment is up and down, which no reading direction turns.
 *
 * `left` and `right` stay physical, for a side that is genuinely one
 * edge of the screen whatever the language: an arrow drawn on a
 * diagram, a tooltip on a panel that is always on the left.
 *
 * `over` lays the entry over the anchor at its size, grown by the
 * offset on every side: the hole a spotlight leaves around what it
 * shows. No direction turns it.
 *
 * The direction is the entry's: the one its content reads in, which is
 * where its theme comes from too. See `OverlayEntry.environment`.
 */
export type OverlayPlacement =
  | 'over'
  | 'top'
  | 'top-start'
  | 'top-end'
  | 'bottom'
  | 'bottom-start'
  | 'bottom-end'
  | 'left'
  | 'left-start'
  | 'left-end'
  | 'right'
  | 'right-start'
  | 'right-end'
  | 'start'
  | 'start-start'
  | 'start-end'
  | 'end'
  | 'end-start'
  | 'end-end';

/** A placement the layout engine takes: the side named physically, and the alignment along top and bottom too. */
export type OverlayPhysicalPlacement = Exclude<OverlayPlacement, `start${string}` | `end${string}`>;

/**
 * A placement turned into the physical one the layout engine places by,
 * in a reading direction.
 *
 * The engine knows only screen edges: `bottom-start` to it is the
 * anchor's left edge. Resolving here, rather than teaching the engine
 * directions, keeps the engine's `placement` the plain property it is
 * for any absolutely positioned node, and puts the decision where the
 * direction is known: the overlay layer reads it from the tree that
 * declared the entry.
 */
export function physicalPlacement(placement: OverlayPlacement, rtl: boolean): OverlayPhysicalPlacement {
  if (placement === 'over') {
    return placement;
  }
  const [side, align] = placement.split('-') as [string, string | undefined];
  if (side === 'top' || side === 'bottom') {
    if (align === undefined || !rtl) {
      return placement as OverlayPhysicalPlacement;
    }
    return `${side}-${align === 'start' ? 'end' : 'start'}`;
  }
  if (side === 'left' || side === 'right') {
    return placement as OverlayPhysicalPlacement;
  }
  const physical = (side === 'start') !== rtl ? 'left' : 'right';
  return align === undefined ? physical : `${physical}-${align as 'start' | 'end'}`;
}

/** A rectangle inside an anchor, from its border box's top left. */
export interface OverlayRect {
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
}

/**
 * One thing floating above the app: a menu, a tooltip, a dialog.
 *
 * Anchored entries are placed beside `anchor` (a UiNode obtained from a
 * `ref` prop) by the layout engine, which flips them to the other side
 * when they would overflow and shifts them to stay on screen; they
 * follow the anchor when it scrolls. Unanchored entries use the edge
 * offsets, all relative to the viewport, or `center` for the axes that
 * should stay in the middle of it instead.
 */
export interface OverlayEntry {
  /** Stable identity: opening an id that is already open replaces it. */
  readonly id: string;
  readonly content: UiChild;
  readonly anchor?: UiNode | null;
  /**
   * The part of `anchor` to open beside, in the anchor's own
   * coordinates: a character in a field, from
   * `EditingService.caretRectOf(field, offset)`. The entry follows the
   * anchor as it would without it, through scrolling and layout. It can
   * be a stream, so a list under a word being typed moves with the word
   * when it wraps to the next line, without being opened again.
   */
  readonly anchorRect?: Reactive<OverlayRect | undefined>;
  /** Default 'bottom'. `start` and `end` follow the reading direction; see `OverlayPlacement`. */
  readonly placement?: OverlayPlacement;
  /**
   * Where else to open, tried in order, when the entry does not fit whole
   * on `placement`'s side: below, then above, then beside, as a
   * walkthrough's card goes. See the `placementFallbacks` property.
   */
  readonly fallbackPlacements?: readonly OverlayPlacement[];
  /** Gap between content and anchor. */
  readonly offset?: number;
  /**
   * How far along the anchor's edge from where `placement` lines it up:
   * in from a `-start` or `-end` edge, out past it when negative. See the
   * `anchorAlignOffset` property.
   */
  readonly alignOffset?: number;
  /** Lay the entry out as wide as its anchor, as a field's dropdown is; see the `anchorWidth` property. */
  readonly anchorWidth?: boolean;
  readonly top?: number;
  readonly right?: number;
  readonly bottom?: number;
  readonly left?: number;
  /**
   * The offset from the viewport's start edge: its left in
   * left-to-right text and its right in right-to-left text, in the
   * entry's direction. For something pinned to a corner a reader looks
   * for in a particular place, as a toast is. It wins over the physical
   * offset on the same edge.
   */
  readonly start?: number;
  /** The offset from the viewport's end edge, as `start` is from its start. */
  readonly end?: number;
  /**
   * A point to open beside, relative to the viewport: where a context
   * menu was asked for. Placed as an anchor of no size would be, with
   * `placement`, so an entry that would run off an edge flips or shifts
   * to stay on screen — which `top` and `left` do not do.
   */
  readonly point?: { readonly x: number; readonly y: number };
  /**
   * Centre an unanchored entry in the viewport along an axis.
   *
   * The edges of that axis stop being a position and become the region
   * to centre within — unset they are the whole viewport, so a dialog
   * asking for `'x'` sits in the middle however wide the window is, and
   * one asking for `'both'` sits in the middle of the screen. The other
   * axis is untouched: `center: 'x'` with `bottom: 24` is a toast
   * centred along the bottom edge.
   *
   * Ignored on an anchored entry, which is placed beside its anchor.
   */
  readonly center?: 'x' | 'y' | 'both';
  /**
   * Close the entry when the pointer goes down, or the wheel turns,
   * anywhere outside it. A backdrop takes those events, so nothing
   * underneath scrolls while the entry is open. Without it the entry
   * stays open and follows its anchor through scrolling.
   */
  readonly dismissOnOutsidePress?: boolean;
  /**
   * Put the backdrop underneath even when a press outside doesn't close
   * the entry, as a modal does: everything beneath it, positioned
   * panels with a zIndex included, is drawn under the backdrop and takes
   * no press or wheel through it, as the page under a browser's modal
   * `<dialog>` is inert. Without it, an entry that doesn't close on an
   * outside press has no backdrop, and a press beside it reaches the
   * page.
   */
  readonly modal?: boolean;
  /**
   * Dim the page under the backdrop with the theme's `scrim` colour, as
   * a browser draws `<dialog>::backdrop`. It fades in as the entry
   * opens, or appears at once under reduced motion.
   *
   * On by default for a modal entry, and only there: a menu or a list
   * of suggestions closes on a press outside it without saying the page
   * can't be used. False keeps a modal's backdrop clear.
   */
  readonly scrim?: boolean;
  /** Order among open entries; later entries paint on top by default. */
  readonly zIndex?: number;
  /**
   * A node whose environment the content should inherit.
   *
   * The layer is mounted above the app root, so an entry's content is
   * nowhere near the tree that opened it and inherits none of its
   * scoped values: a menu opened inside a dark-themed panel would come
   * out light. Passing a node from that tree — a trigger, or the
   * placeholder the component left where it was declared — carries the
   * theme across.
   */
  readonly environment?: UiNode | null;
  /**
   * On its way out, fading before it is closed: neither it nor its
   * backdrop takes a press or the wheel, so the press that comes right
   * after an Escape reaches the page it uncovers, as it will once the
   * entry is gone, rather than a dialog no longer there to use.
   */
  readonly leaving?: boolean;
  readonly onClose?: () => void;
}

/**
 * The open overlays, as a local store.
 *
 * Every runtime registers one. Components inject it and open or close
 * entries through actions; the OverlayLayer the runtime mounts above
 * the app root renders whatever is open. Being a store keeps the
 * framework's one rule intact — components never mutate shared state
 * directly — and gives devtools a log of what opened when.
 *
 * It must stay on the render thread: entries hold UiElements and
 * UiNodes, which never cross a worker boundary.
 */
export class OverlayService {
  readonly entries = internalState<readonly OverlayEntry[]>([]);
  open(entry: OverlayEntry): void {
    const others = this.entries.value.filter(existing => existing.id !== entry.id);
    this.entries.value = [...others, entry];
  }
  /** Changes an open entry where it is among the others, its order kept: a dialog leaving lets presses through. */
  update(id: string, change: Partial<Omit<OverlayEntry, 'id'>>): void {
    if (this.isOpen(id)) {
      this.entries.value = this.entries.value.map(entry => (entry.id === id ? { ...entry, ...change } : entry));
    }
  }
  close(id: string): void {
    const closing = this.entries.value.find(entry => entry.id === id);
    if (closing === undefined) {
      return;
    }
    this.entries.value = this.entries.value.filter(entry => entry !== closing);
    closing.onClose?.();
  }
  closeAll(): void {
    const closing = this.entries.value;
    if (closing.length === 0) {
      return;
    }
    this.entries.value = [];
    for (const entry of closing) {
      entry.onClose?.();
    }
  }

  isOpen(id: string): boolean {
    return this.entries.value.some(entry => entry.id === id);
  }
}

/**
 * The overlays of the `OverlayScope` a node is in: where an entry
 * opened there goes instead of the runtime's layer. Null outside every
 * scope.
 */
export const OverlayScopeKey = createEnvironmentKey<OverlayService | null>({
  name: 'gesso.overlayScope',
  defaultValue: null
});

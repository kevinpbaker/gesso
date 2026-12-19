import type { UiNode } from '../graph/UiNode';
import type { SurfaceListUpdate } from './canvas2d/DisplayList';
import type { SurfaceHoverUpdate } from './canvas2d/SurfaceHover';

/**
 * What a renderer hands the page for its surfaces (see the `surface`
 * property): each surface's box and background, and the kept pixels of
 * the subtrees in it, placed in surface units, for the page to show under
 * a camera it moves itself. Plain data and transferred bitmaps.
 */

/** A surface's box on the canvas, in CSS pixels, and the colour the page fills it with. */
export interface SurfaceBoxUpdate {
  readonly id: string;
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
  /** A CSS colour, or null for none. */
  readonly background: string | null;
  /**
   * The boxes that clip it, outermost first: its own clip and its
   * ancestors' (\`overflow\`, a scroll box), in the same units as the box,
   * each with the corners it rounds. Only those that cut into the box;
   * absent when none does. The page draws the surface inside all of them,
   * as the canvas clips what it draws.
   */
  readonly clips?: readonly SurfaceClip[];
}

/** A rectangle that clips a surface, with the radius of each corner (see \`SurfaceBoxUpdate.clips\`). */
export interface SurfaceClip {
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
  /** Top left, top right, bottom right, bottom left. */
  readonly radius: readonly [number, number, number, number];
}

/**
 * The clips that cut into a box: a clip whose rectangle, less its largest
 * corner, holds the whole box leaves all of it, and is left out.
 */
export function clipsThatCut(
  box: { readonly x: number; readonly y: number; readonly width: number; readonly height: number },
  clips: readonly SurfaceClip[]
): SurfaceClip[] {
  return clips.filter(clip => {
    // A hair's slack: a clip flush with the box is no cut.
    const inset = Math.max(...clip.radius) - 0.01;
    return !(
      box.x >= clip.x + inset &&
      box.y >= clip.y + inset &&
      box.x + box.width <= clip.x + clip.width - inset &&
      box.y + box.height <= clip.y + clip.height - inset
    );
  });
}

/**
 * The order the surfaces are painted in, from the one before and the
 * surfaces a frame's walk opened, in the order it opened them. A walk
 * that drew only part of the frame opens only some: they take the places
 * they held among themselves, in their new order, and those it did not
 * open keep theirs. A surface new to the order goes just under the next
 * one the walk opened, or on top.
 */
export function mergeSurfaceOrder(previous: readonly string[], walked: readonly string[]): string[] {
  const seen = new Set(walked);
  const slots: number[] = [];
  previous.forEach((id, at) => {
    if (seen.has(id)) {
      slots.push(at);
    }
  });
  const merged = [...previous];
  const known = walked.filter(id => previous.includes(id));
  slots.forEach((slot, at) => {
    merged[slot] = known[at]!;
  });
  // A new one goes just under the next one the walk opened after it, or on top when none follows it.
  for (let at = walked.length - 1; at >= 0; at--) {
    const id = walked[at]!;
    if (previous.includes(id)) {
      continue;
    }
    const next = walked.slice(at + 1).find(other => merged.includes(other));
    merged.splice(next === undefined ? merged.length : merged.indexOf(next), 0, id);
  }
  return merged;
}

/**
 * One layer: where its pixels lie in its surface's units, and the pixels
 * themselves when they changed. `hidden` while the canvas draws it
 * directly instead (zoomed past what can be kept).
 */
export interface SurfaceLayerUpdate {
  readonly id: number;
  readonly surface: string;
  readonly x?: number;
  readonly y?: number;
  readonly width?: number;
  readonly height?: number;
  /**
   * Sent with a place: how much of the layer shows, from its top left
   * corner, in the same units, when its node's box is now smaller than
   * the pixels kept of it (a \`keepPicture\` subtree whose box shrank, or
   * pixels not yet drawn again at the new size). The rest is not drawn:
   * a tall picture kept of a box made short again stayed over what was
   * laid out below it. A place sent without it shows the whole layer.
   */
  readonly cut?: { readonly width: number; readonly height: number };
  readonly bitmap?: ImageBitmap;
  /**
   * Where `bitmap` goes in the pixels the page holds for the layer, when
   * it is only a part of them: the rest stay as they were.
   */
  readonly region?: { readonly x: number; readonly y: number };
  /**
   * A band of new pixels for the layer, `bitmap` being rows from `y` of
   * a picture `width` by `height`: the page writes the bands into a new
   * texture, a few a frame, and shows it once the `last` is in, so no
   * frame waits on uploading a large layer whole. The place sent with the
   * first band applies then too.
   */
  readonly band?: { readonly y: number; readonly width: number; readonly height: number; readonly last: boolean };
  readonly hidden?: boolean;
  /**
   * How opaque the page draws the layer, from 0 to 1, when it changed:
   * the opacity of the boxes above its node, which its pixels leave out.
   * Absent, it stays as it was; a layer starts at 1.
   */
  readonly opacity?: number;
  /**
   * The boxes above its node that clip it (\`overflow: 'hidden'\`, a
   * scroll container), as one rectangle in the same units as its place,
   * when it changed: the page draws none of the layer outside it, since
   * a layer's pixels hold all its own subtree paints. Null for none;
   * absent, it stays as it was. A rounded corner of the box is not kept:
   * the layer is cut at the box's rectangle.
   */
  readonly clip?: { readonly x: number; readonly y: number; readonly width: number; readonly height: number } | null;
  /**
   * Where it is painted among its surface's layers, when that changed:
   * the page draws them one over another from the lowest. A layer is made
   * when it is first drawn, which is not where it is painted: one put in
   * under another was made after it. Absent, it stays as it was; a layer
   * starts at 0.
   */
  readonly order?: number;
  /**
   * A tile of what the surface's content paints besides its layers
   * (names, outlines, chips): drawn over every layer, in the same units.
   */
  readonly overlay?: boolean;
  /**
   * An overlay tile of the content's \`surfaceLive\` subtrees alone (what
   * follows the pointer): drawn over the other overlay tiles.
   */
  readonly live?: boolean;
  /**
   * A tile of the content's floor: what the content paints besides its
   * layers, coarse and whole, drawn under the layers and only where no
   * other tile shows.
   */
  readonly floor?: boolean;
  /**
   * An overlay tile painted and clear: the page drops any pixels it
   * held for it and draws nothing there, but counts its square as drawn,
   * so nothing older (the floor, another level's tile) shows through it.
   * Sent with a place and no \`bitmap\`; pixels sent later fill it again.
   */
  readonly empty?: boolean;
}

/** One frame's change to the surfaces, with the bitmaps to transfer. */
export interface SurfaceFrameUpdate {
  readonly surfaces: SurfaceBoxUpdate[];
  readonly layers: SurfaceLayerUpdate[];
  readonly drops: number[];
  readonly transfer: Transferable[];
  /**
   * What the content's `surfaceLive` subtrees paint, as calls for the
   * page to draw over every tile (see `DisplayList.ts`), for the
   * surfaces whose list changed. Absent when none did.
   */
  lists?: SurfaceListUpdate[];
  /**
   * The boxes of the content's `surfaceHover` subtrees that changed, for
   * the page to answer hover on its own (see `SurfaceHover.ts`). Absent
   * when none did.
   */
  hovers?: SurfaceHoverUpdate[];
  /**
   * The surfaces whose box left the layout since the last update: the
   * page draws them no more and leaves the wheel over where they were to
   * the worker. Their tiles are in \`drops\`. Absent when none left.
   */
  gone?: string[];
  /**
   * Every surface in the order it is painted, bottom first, when that
   * changed (\`mergeSurfaceOrder\`): the page draws them in it, and a wheel
   * goes to the top one under the pointer. Absent when it did not change.
   */
  order?: string[];
}

const ownIds = new WeakMap<UiNode, string>();
let ownIdCount = 0;
const allowed = new WeakSet<UiNode>();

/**
 * Whether a box with \`surface: true\` is a surface now; whether that
 * changed. The page scrolls such a box only where nothing in it needs
 * this thread's own scrolling (see \`ScrollSurfaces\` in gesso-framework),
 * which says so frame by frame. Until it does, the box is drawn here.
 */
export function allowOwnSurface(node: UiNode, allow: boolean): boolean {
  if (allowed.has(node) === allow) {
    return false;
  }
  if (allow) {
    allowed.add(node);
  } else {
    allowed.delete(node);
  }
  return true;
}

/**
 * The id of the surface a box is (the \`surface\` property): the one it
 * names, or for \`true\` an id of its own, the same for as long as the
 * node lives, once \`allowOwnSurface\` allows it. Undefined when it is
 * not a surface.
 */
export function surfaceIdOf(node: UiNode): string | undefined {
  const surface = node.properties.get('surface') as string | true | undefined;
  if (surface !== true) {
    return surface;
  }
  if (!allowed.has(node)) {
    return undefined;
  }
  let id = ownIds.get(node);
  if (id === undefined) {
    id = `gesso-surface-${++ownIdCount}`;
    ownIds.set(node, id);
  }
  return id;
}

/**
 * Boxes that clip their children (`overflow: hidden`), each with a
 * border and corners, for the clip conformance check: Chrome draws each
 * one with a child that spills past it on every side, and records which
 * pixels the child covers (`scripts/gen-clip-fixtures.ts`, into
 * `clipExpected.json`). Gesso's clip (`overflowClip`) must cut the
 * child where Chrome does: inside the border, at the padding box.
 */
export interface ClipCase {
  readonly name: string;
  readonly width: number;
  readonly height: number;
  /** One radius for every corner, or each corner's. */
  readonly radius:
    | number
    | {
        readonly topLeft: number;
        readonly topRight: number;
        readonly bottomRight: number;
        readonly bottomLeft: number;
      };
  /** One width for every side, or each side's (`borders()` in Gesso). */
  readonly border:
    | number
    | { readonly top: number; readonly right: number; readonly bottom: number; readonly left: number };
}

export const clipCases: readonly ClipCase[] = [
  // A segmented control's row: a 1 px border round a 16 px corner, a selected segment's fill under it.
  { name: 'thin-border-round', width: 120, height: 40, radius: 16, border: 1 },
  { name: 'thick-border-round', width: 120, height: 60, radius: 20, border: 6 },
  { name: 'border-without-corners', width: 100, height: 40, radius: 0, border: 3 },
  // The inner corner is square: the radius is smaller than the border.
  { name: 'radius-under-border', width: 100, height: 60, radius: 6, border: 10 },
  {
    name: 'corners-differ',
    width: 120,
    height: 80,
    radius: { topLeft: 30, topRight: 0, bottomRight: 12, bottomLeft: 4 },
    border: 4
  },
  // Each side its own width, as `borders()` draws them: square corners, as it draws.
  { name: 'sides-differ', width: 120, height: 80, radius: 0, border: { top: 2, right: 8, bottom: 4, left: 10 } },
  // Rounded as well: CSS's inner corners are ellipses (here 14 by 22), Gesso's circles that cut more.
  { name: 'sides-differ-round', width: 120, height: 80, radius: 24, border: { top: 2, right: 8, bottom: 4, left: 10 } }
];

/** Each pixel of a case's box, a row a string: `r` the child, `b` the border, `g` the page, `.` a blend (an edge). */
export interface ClipFixtures {
  readonly chrome: string;
  readonly cases: Readonly<Record<string, readonly string[]>>;
}

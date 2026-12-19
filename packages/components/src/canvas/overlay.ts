import { paintTextMetrics, type PaintSurface, type UiColorValue } from 'gesso-core';

import {
  boxHandlePoint,
  boxHandlesAt,
  turnedBounds,
  unionRect,
  type CanvasPoint,
  type CanvasRect,
  type SnapGuide,
  type SnapSpacing
} from './geometry';

/**
 * What a canvas editor draws over the content: the outline under the
 * pointer, the chosen shapes and their handles, the marquee, the
 * guides and the snap mark, and the readout beside the pointer. All of
 * it in the editor's own coordinates, and drawn the same size on screen
 * whatever the zoom: `scale` is screen pixels per canvas pixel.
 */
export interface CanvasOverlayState {
  readonly hovered: CanvasRect | null;
  /** Degrees the hovered box is turned about its middle, clockwise. 0 when left out. */
  readonly hoveredTurn?: number;
  /** Each chosen shape's box. */
  readonly selected: readonly CanvasRect[];
  /** Degrees each chosen box is turned about its middle, by index. Each 0 when left out. */
  readonly selectedTurns?: readonly number[];
  /** The box the eight handles are on, or null for none. */
  readonly box: CanvasRect | null;
  /** Degrees the handles' box is turned about its middle: one turned shape's. 0 when left out. */
  readonly boxTurn?: number;
  /** Handles of a shape's own, as a line's two ends, where it has no box. */
  readonly points: readonly CanvasPoint[];
  readonly marquee: CanvasRect | null;
  readonly guides: readonly SnapGuide[];
  /** Distances shown: the equal gaps a move snapped to, or what holding Alt over a shape measures. */
  readonly spacings?: readonly SnapSpacing[];
  readonly snap: CanvasPoint | null;
  /** `field`: a value being typed, drawn as a field with a caret rather than a plate. */
  readonly readout: { readonly text: string; readonly at: CanvasPoint; readonly field?: boolean } | null;
  /**
   * What the snap is, in small type beside the point it snapped to:
   * `center`, `tangent`, `grid`. Placed clear of the readout.
   */
  readonly snapLabel?: { readonly text: string; readonly at: CanvasPoint } | null;
}

export const EMPTY_OVERLAY: CanvasOverlayState = {
  hovered: null,
  selected: [],
  box: null,
  points: [],
  marquee: null,
  guides: [],
  spacings: [],
  snap: null,
  readout: null,
  snapLabel: null
};

export interface CanvasOverlayColors {
  /** The chosen shapes, their handles' rims, the marquee. Default `primary`. */
  readonly selection?: UiColorValue;
  /** The hover outline. Default the selection's colour. */
  readonly hover?: UiColorValue;
  /** The guides and the snap mark. Default `danger`, which stands out from the selection. */
  readonly guide?: UiColorValue;
  /** The handles' fill. Default `background`. */
  readonly handle?: UiColorValue;
  /** The readout's plate. Default `text`, so it stands out from what it is over. */
  readonly readout?: UiColorValue;
  /** The readout's words. Default `background`. */
  readonly readoutText?: UiColorValue;
  /** The readout's font family, as `PaintTextStyle.fontFamily` names one. Default the theme's. */
  readonly readoutFont?: string;
}

/** The side of a handle, on screen. */
export const HANDLE_SIZE = 7;

/** On screen, the shorter side a box needs for its side handles as well as its corners: room for three handles. */
export const SIDE_HANDLES_ROOM = HANDLE_SIZE * 4;

export function paintCanvasOverlay(
  surface: PaintSurface,
  state: CanvasOverlayState,
  size: { readonly width: number; readonly height: number },
  scale = 1,
  colors: CanvasOverlayColors = {}
): void {
  const px = 1 / (scale > 0 ? scale : 1);
  const selection = colors.selection ?? 'primary';
  const guide = colors.guide ?? 'danger';
  surface.save();
  surface.lineWidth(px);

  if (state.hovered !== null) {
    const hovered = state.hovered;
    surface.strokeColor(colors.hover ?? selection);
    turned(surface, hovered, state.hoveredTurn ?? 0, () => {
      surface.beginPath();
      surface.rect(hovered.x - 2 * px, hovered.y - 2 * px, hovered.width + 4 * px, hovered.height + 4 * px);
      surface.stroke();
    });
  }

  if (state.selected.length > 0) {
    surface.strokeColor(selection);
    surface.alpha(state.selected.length > 1 ? 0.6 : 1);
    state.selected.forEach((r, i) => {
      turned(surface, r, state.selectedTurns?.[i] ?? 0, () => {
        surface.beginPath();
        surface.rect(r.x, r.y, r.width, r.height);
        surface.stroke();
      });
    });
    surface.alpha(1);
  }

  // Several chosen: one dashed box round all of them, as they are turned, with or without handles.
  const all = state.selected.length > 1 ? unionRect(outerBoxes(state)) : null;
  if (all !== null) {
    surface.strokeColor(selection);
    surface.lineDash([4 * px, 3 * px]);
    surface.beginPath();
    surface.rect(all.x, all.y, all.width, all.height);
    surface.stroke();
    surface.lineDash([]);
  }
  if (state.box !== null) {
    const box = state.box;
    turned(surface, box, state.boxTurn ?? 0, () => {
      for (const handle of boxHandlesAt(box, 1 / px, SIDE_HANDLES_ROOM)) {
        handleSquare(surface, boxHandlePoint(box, handle), px, selection, colors.handle);
      }
    });
  }
  for (const point of state.points) {
    handleSquare(surface, point, px, selection, colors.handle);
  }

  if (state.marquee !== null) {
    const m = state.marquee;
    surface.fillColor(selection);
    surface.alpha(0.08);
    surface.beginPath();
    surface.rect(m.x, m.y, m.width, m.height);
    surface.fill();
    surface.alpha(1);
    surface.strokeColor(selection);
    surface.lineDash([4 * px, 3 * px]);
    surface.stroke();
    surface.lineDash([]);
  }

  const across = state.guides.filter(g => g.from === undefined || g.to === undefined);
  if (across.length > 0) {
    surface.strokeColor(guide);
    surface.lineDash([2 * px, 3 * px]);
    surface.beginPath();
    for (const g of across) {
      if (g.axis === 'x') {
        surface.moveTo(g.at, 0);
        surface.lineTo(g.at, size.height);
      } else {
        surface.moveTo(0, g.at);
        surface.lineTo(size.width, g.at);
      }
    }
    surface.stroke();
    surface.lineDash([]);
  }
  // A smart guide: a solid line between what lined up, a small cross at each point on it.
  const between = state.guides.filter(g => g.from !== undefined && g.to !== undefined);
  if (between.length > 0) {
    const cross = 3 * px;
    const at = (g: SnapGuide, along: number): CanvasPoint =>
      g.axis === 'x' ? { x: g.at, y: along } : { x: along, y: g.at };
    surface.strokeColor(guide);
    surface.beginPath();
    for (const g of between) {
      const a = at(g, g.from!);
      const b = at(g, g.to!);
      surface.moveTo(a.x, a.y);
      surface.lineTo(b.x, b.y);
      for (const mark of g.marks ?? []) {
        const m = at(g, mark);
        surface.moveTo(m.x - cross, m.y - cross);
        surface.lineTo(m.x + cross, m.y + cross);
        surface.moveTo(m.x - cross, m.y + cross);
        surface.lineTo(m.x + cross, m.y - cross);
      }
    }
    surface.stroke();
  }
  for (const spacing of state.spacings ?? []) {
    paintSpacing(surface, spacing, px, guide, colors);
  }

  if (state.snap !== null) {
    const s = 5 * px;
    surface.strokeColor(guide);
    surface.lineWidth(1.5 * px);
    surface.beginPath();
    surface.rect(state.snap.x - s, state.snap.y - s, 2 * s, 2 * s);
    surface.stroke();
    surface.lineWidth(px);
  }

  const readout =
    state.readout === null ? null : readoutPlate(state.readout.text, state.readout.at, size, scale, colors.readoutFont);
  if (state.snapLabel !== undefined && state.snapLabel !== null && state.snapLabel.text.length > 0) {
    paintSnapLabel(surface, state.snapLabel.text, state.snapLabel.at, readout, size, scale, colors);
  }
  if (state.readout !== null) {
    paintReadout(surface, state.readout.text, state.readout.at, size, scale, colors, state.readout.field === true);
  }
  surface.restore();
}

/**
 * The part of the canvas the overlay draws in, in the canvas's own
 * units: every box, handle, mark and plate it paints, with room for
 * strokes; the whole canvas while a guide runs across it; null when it
 * paints nothing. The overlay is a painter only this big, so a drag of
 * a few shapes on a large canvas repaints what is round them, not all of
 * it on every frame.
 */
export function overlayExtent(
  state: CanvasOverlayState,
  size: { readonly width: number; readonly height: number },
  scale = 1,
  font?: string
): CanvasRect | null {
  if (state.guides.some(g => g.from === undefined || g.to === undefined)) {
    return { x: 0, y: 0, width: size.width, height: size.height };
  }
  const px = 1 / (scale > 0 ? scale : 1);
  const boxes: CanvasRect[] = [];
  const pad = (r: CanvasRect, by: number): CanvasRect => ({
    x: r.x - by,
    y: r.y - by,
    width: r.width + 2 * by,
    height: r.height + 2 * by
  });
  const around = (p: CanvasPoint, by: number): CanvasRect => ({
    x: p.x - by,
    y: p.y - by,
    width: 2 * by,
    height: 2 * by
  });
  for (const g of state.guides) {
    const line =
      g.axis === 'x'
        ? { x: g.at, y: g.from!, width: 0, height: g.to! - g.from! }
        : { x: g.from!, y: g.at, width: g.to! - g.from!, height: 0 };
    boxes.push(pad(line, 4 * px));
  }
  for (const spacing of state.spacings ?? []) {
    boxes.push(spacingExtent(spacing, px, font));
  }
  if (state.hovered !== null) boxes.push(turnedBounds(pad(state.hovered, 4 * px), state.hoveredTurn ?? 0));
  for (const r of outerBoxes(state)) boxes.push(pad(r, 3 * px));
  if (state.box !== null) {
    boxes.push(turnedBounds(pad(state.box, HANDLE_SIZE * px), state.boxTurn ?? 0));
  }
  for (const p of state.points) boxes.push(around(p, HANDLE_SIZE * px));
  if (state.marquee !== null) boxes.push(pad(state.marquee, 2 * px));
  if (state.snap !== null) boxes.push(around(state.snap, 8 * px));
  if (state.readout !== null) {
    const plate = readoutPlate(state.readout.text, state.readout.at, size, scale, font);
    // A field being typed in is wider than its text by its caret.
    if (plate !== null) boxes.push(pad(plate, 8 * px));
  }
  if (state.snapLabel !== undefined && state.snapLabel !== null) {
    // Its plate goes on one of the point's diagonals, within reach of it.
    boxes.push(around(state.snapLabel.at, 120 * px));
  }
  const all = unionRect(boxes);
  if (all === null) {
    return null;
  }
  // Whole units, a little over, so a stroke on the edge is not cut; within the canvas, where all of it is drawn.
  const x = Math.max(0, Math.floor(all.x - px));
  const y = Math.max(0, Math.floor(all.y - px));
  const right = Math.min(size.width, Math.ceil(all.x + all.width + px));
  const bottom = Math.min(size.height, Math.ceil(all.y + all.height + px));
  return right <= x || bottom <= y ? null : { x, y, width: right - x, height: bottom - y };
}

/** The size of a distance's plate: its number in small type, padded. */
function spacingPlate(
  spacing: SnapSpacing,
  px: number,
  font: string | undefined
): Plate & { ascent: number; padX: number; padY: number } {
  const metrics = paintTextMetrics(spacing.text, { fontSize: 10 * px, fontWeight: 600, fontFamily: font });
  const padX = 4 * px;
  const padY = 2 * px;
  const width = metrics.width + 2 * padX;
  const height = metrics.ascent + metrics.descent + 2 * padY;
  const middle = (spacing.from + spacing.to) / 2;
  // Beside the span on a level one, over it on an upright one: the number reads along neither.
  return spacing.axis === 'x'
    ? { x: middle - width / 2, y: spacing.at + 4 * px, width, height, ascent: metrics.ascent, padX, padY }
    : { x: spacing.at + 4 * px, y: middle - height / 2, width, height, ascent: metrics.ascent, padX, padY };
}

function spacingExtent(spacing: SnapSpacing, px: number, font: string | undefined): CanvasRect {
  const plate = spacingPlate(spacing, px, font);
  const line =
    spacing.axis === 'x'
      ? { x: spacing.from, y: spacing.at - 4 * px, width: spacing.to - spacing.from, height: 8 * px }
      : { x: spacing.at - 4 * px, y: spacing.from, width: 8 * px, height: spacing.to - spacing.from };
  return unionRect([
    line,
    { x: plate.x - px, y: plate.y - px, width: plate.width + 2 * px, height: plate.height + 2 * px }
  ])!;
}

/** A distance: a line from end to end with a tick across each, and its number on a plate in the guide colour. */
function paintSpacing(
  surface: PaintSurface,
  spacing: SnapSpacing,
  px: number,
  guide: UiColorValue,
  colors: CanvasOverlayColors
): void {
  const tick = 3 * px;
  const at = (along: number, off: number): CanvasPoint =>
    spacing.axis === 'x' ? { x: along, y: spacing.at + off } : { x: spacing.at + off, y: along };
  surface.save();
  surface.strokeColor(guide);
  surface.lineWidth(px);
  surface.beginPath();
  const a = at(spacing.from, 0);
  const b = at(spacing.to, 0);
  surface.moveTo(a.x, a.y);
  surface.lineTo(b.x, b.y);
  for (const end of [spacing.from, spacing.to]) {
    const p = at(end, -tick);
    const q = at(end, tick);
    surface.moveTo(p.x, p.y);
    surface.lineTo(q.x, q.y);
  }
  surface.stroke();
  const plate = spacingPlate(spacing, px, colors.readoutFont);
  surface.fillColor(guide);
  surface.beginPath();
  surface.roundRect(plate.x, plate.y, plate.width, plate.height, 2 * px);
  surface.fill();
  surface.fillColor(colors.handle ?? 'background');
  surface.text(spacing.text, plate.x + plate.padX, plate.y + plate.padY + plate.ascent, {
    fontSize: 10 * px,
    fontWeight: 600,
    fontFamily: colors.readoutFont
  });
  surface.restore();
}

interface Plate {
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
}

/**
 * The words beside a snap mark: small type on a plate of the handles'
 * fill, in the guide colour. It goes at the place nearest the point
 * that is inside the canvas and clear of the readout: one of the
 * point's four diagonals, or against the readout's edges where the
 * readout has turned over in a corner. The readout sits below right of
 * the pointer, which is within reach of the point, so above right is
 * nearly always where it goes.
 */
function paintSnapLabel(
  surface: PaintSurface,
  text: string,
  at: CanvasPoint,
  readout: Plate | null,
  size: { readonly width: number; readonly height: number },
  scale: number,
  colors: CanvasOverlayColors
): void {
  const px = 1 / (scale > 0 ? scale : 1);
  const style = { fontSize: 10 * px, fontWeight: 500, fontFamily: colors.readoutFont };
  const metrics = paintTextMetrics(text, style);
  const padX = 3 * px;
  const padY = 1 * px;
  const width = metrics.width + 2 * padX;
  const height = metrics.ascent + metrics.descent + 2 * padY;
  const gap = 8 * px;
  const places: Plate[] = [
    { x: at.x + gap, y: at.y - gap - height, width, height },
    { x: at.x - gap - width, y: at.y - gap - height, width, height },
    { x: at.x - gap - width, y: at.y + gap, width, height },
    { x: at.x + gap, y: at.y + gap, width, height }
  ];
  const margin = 2 * px;
  const inside = (p: Plate) =>
    p.x >= margin && p.y >= margin && p.x + p.width <= size.width - margin && p.y + p.height <= size.height - margin;
  const clear = (p: Plate) =>
    readout === null ||
    !(
      p.x < readout.x + readout.width + margin &&
      readout.x < p.x + p.width + margin &&
      p.y < readout.y + readout.height + margin &&
      readout.y < p.y + p.height + margin
    );
  if (readout !== null) {
    // In a corner, where the readout has turned over onto the point's
    // other sides: against the readout's own edges instead.
    const above = readout.y - margin - height;
    const below = readout.y + readout.height + margin;
    const left = readout.x - margin - width;
    const right = readout.x + readout.width + margin;
    const flushLeft = readout.x;
    const flushRight = readout.x + readout.width - width;
    const flushTop = readout.y;
    const flushBottom = readout.y + readout.height - height;
    for (const [x, y] of [
      [flushLeft, above],
      [flushRight, above],
      [flushLeft, below],
      [flushRight, below],
      [left, flushTop],
      [left, flushBottom],
      [right, flushTop],
      [right, flushBottom]
    ]) {
      places.push({ x, y, width, height });
    }
  }
  const far = (p: Plate) =>
    Math.hypot(Math.max(p.x - at.x, at.x - (p.x + p.width), 0), Math.max(p.y - at.y, at.y - (p.y + p.height), 0));
  const fits = places.filter(p => inside(p) && clear(p));
  const place =
    fits.length > 0 ? fits.reduce((best, p) => (far(p) < far(best) ? p : best)) : (places.find(clear) ?? places[0]);
  surface.save();
  surface.fillColor(colors.handle ?? 'background');
  surface.alpha(0.85);
  surface.beginPath();
  surface.roundRect(place.x, place.y, place.width, place.height, 2 * px);
  surface.fill();
  surface.alpha(1);
  surface.fillColor(colors.guide ?? 'danger');
  surface.text(text, place.x + padX, place.y + padY + metrics.ascent, style);
  surface.restore();
}

/** Where `paintReadout` puts its plate, and the text's measures. */
function readoutPlate(
  text: string,
  at: CanvasPoint,
  size: { readonly width: number; readonly height: number },
  scale: number,
  font: string | undefined
): (Plate & { readonly ascent: number; readonly padX: number; readonly padY: number }) | null {
  if (text.length === 0) {
    return null;
  }
  const px = 1 / (scale > 0 ? scale : 1);
  const metrics = paintTextMetrics(text, { fontSize: 11 * px, fontWeight: 500, fontFamily: font });
  const padX = 6 * px;
  const padY = 3 * px;
  const width = metrics.width + 2 * padX;
  const height = metrics.ascent + metrics.descent + 2 * padY;
  const gap = 14 * px;
  let x = at.x + gap;
  let y = at.y + gap;
  if (x + width > size.width - 2 * px) x = at.x - gap - width;
  if (y + height > size.height - 2 * px) y = at.y - gap - height;
  x = Math.max(2 * px, x);
  y = Math.max(2 * px, y);
  return { x, y, width, height, ascent: metrics.ascent, padX, padY };
}

/** Draws what `draw` draws turned by `degrees` about `rect`'s middle, clockwise, as a turned shape is drawn. */
function turned(surface: PaintSurface, rect: CanvasRect, degrees: number, draw: () => void): void {
  if (degrees === 0) {
    draw();
    return;
  }
  const cx = rect.x + rect.width / 2;
  const cy = rect.y + rect.height / 2;
  surface.save();
  surface.translate(cx, cy);
  surface.rotate((degrees * Math.PI) / 180);
  surface.translate(-cx, -cy);
  draw();
  surface.restore();
}

/** Each chosen box as it is on screen: the upright box round it as turned. */
function outerBoxes(state: CanvasOverlayState): CanvasRect[] {
  return state.selected.map((r, i) => turnedBounds(r, state.selectedTurns?.[i] ?? 0));
}

function handleSquare(
  surface: PaintSurface,
  at: CanvasPoint,
  px: number,
  rim: UiColorValue,
  fill: UiColorValue | undefined
): void {
  const half = (HANDLE_SIZE / 2) * px;
  surface.beginPath();
  surface.rect(at.x - half, at.y - half, 2 * half, 2 * half);
  surface.fillColor(fill ?? 'background');
  surface.fill();
  surface.strokeColor(rim);
  surface.stroke();
}

/**
 * The pill beside the pointer that says how long, how big or how far:
 * text on a dark plate measured to fit it, 14 px right of and below the
 * pointer, and kept inside `size` (the canvas), flipping to the left of
 * and above the pointer where there is no room right or below.
 */
export function paintReadout(
  surface: PaintSurface,
  text: string,
  at: CanvasPoint,
  size: { readonly width: number; readonly height: number },
  scale = 1,
  look: Pick<CanvasOverlayColors, 'readout' | 'readoutText' | 'readoutFont' | 'selection' | 'handle'> = {},
  field = false
): void {
  const plate = readoutPlate(text, at, size, scale, look.readoutFont);
  if (plate === null) {
    return;
  }
  const px = 1 / (scale > 0 ? scale : 1);
  const style = { fontSize: 11 * px, fontWeight: 500, fontFamily: look.readoutFont };
  if (field) {
    // A value being typed: a field, light with a rim and a caret, so it does not read as the readout's answer.
    const caret = plate.x + plate.width - plate.padX + px;
    surface.save();
    surface.lineWidth(px);
    surface.fillColor(look.handle ?? 'background');
    surface.beginPath();
    surface.roundRect(plate.x, plate.y, plate.width + 2 * px, plate.height, 4 * px);
    surface.fill();
    surface.strokeColor(look.selection ?? 'primary');
    surface.stroke();
    surface.fillColor(look.readout ?? 'text');
    surface.text(text, plate.x + plate.padX, plate.y + plate.padY + plate.ascent, style);
    surface.strokeColor(look.readout ?? 'text');
    surface.beginPath();
    surface.moveTo(caret, plate.y + plate.padY);
    surface.lineTo(caret, plate.y + plate.height - plate.padY);
    surface.stroke();
    surface.restore();
    return;
  }
  surface.save();
  surface.fillColor(look.readout ?? 'text');
  surface.alpha(0.88);
  surface.beginPath();
  surface.roundRect(plate.x, plate.y, plate.width, plate.height, 4 * px);
  surface.fill();
  surface.alpha(1);
  surface.fillColor(look.readoutText ?? 'background');
  surface.text(text, plate.x + plate.padX, plate.y + plate.padY + plate.ascent, style);
  surface.restore();
}

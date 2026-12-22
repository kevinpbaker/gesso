import { describe, expect, it } from 'vitest';

import { UiNodeType } from '../graph/UiNodeType';
import type { UiNode } from '../graph/UiNode';
import { DirtyFlags } from '../graph/DirtyFlags';
import { propertyEffects } from '../properties/UiPropertyRegistry';
import { UiFrame } from '../scheduler/UiFrame';
import { LayoutHarness } from './LayoutTestUtils';
import { Constraints } from './LayoutTypes';

/**
 * Positioning: absolute children against their containing
 * block, relative offsets, stack alignment, zIndex paint order, and
 * anchored placement that flips, shifts and follows scrolling.
 */
describe('LayoutEngine positioning', () => {
  function node(harness: LayoutHarness, id: string, type: UiNodeType, props: Record<string, unknown> = {}): UiNode {
    const created = harness.createNode(id, type);
    for (const [name, value] of Object.entries(props)) {
      created.setProperty(name, value);
    }
    return created;
  }

  const box = (h: LayoutHarness, id: string, props: Record<string, unknown> = {}) => node(h, id, UiNodeType.Box, props);
  const column = (h: LayoutHarness, id: string, props: Record<string, unknown> = {}) =>
    node(h, id, UiNodeType.Column, props);

  describe('absolute', () => {
    it('places again only what was placed against a block that took a new box', () => {
      // A design tool's board: a hundred frames, each a positioned box with
      // an absolute mark pinned inside it. One frame's box changing looked
      // up the block of every mark on the board, a walk up from each.
      const h = new LayoutHarness();
      const root = column(h, 'board');
      const frames: UiNode[] = [];
      const marks: UiNode[] = [];
      for (let at = 0; at < 100; at++) {
        const frame = box(h, `frame${at}`, { position: 'relative', width: 100, height: 50 });
        const inner = column(h, `inner${at}`);
        const mark = box(h, `mark${at}`, { position: 'absolute', right: 0, top: 0, width: 10, height: 10 });
        h.append(inner, mark);
        h.append(frame, inner);
        h.append(root, frame);
        frames.push(frame);
        marks.push(mark);
      }
      h.layout(root, Constraints.loose(400, 6000));
      expect(h.box(marks[7]!).x).toBe(90);

      const engine = h.engine as unknown as { containingBlockOf: (node: UiNode) => unknown };
      const looked: UiNode[] = [];
      const original = engine.containingBlockOf.bind(h.engine);
      engine.containingBlockOf = (node: UiNode) => {
        looked.push(node);
        return original(node);
      };
      frames[7]!.setProperty('width', 200);
      h.engine.layoutForFrame(
        new UiFrame(1, 0, new Map([[frames[7]!, DirtyFlags.Layout]])),
        Constraints.loose(400, 6000)
      );
      expect(h.box(marks[7]!).x).toBe(190);
      expect(h.box(marks[8]!).x).toBe(90);
      expect(looked.filter(node => node !== marks[7]).length).toBe(0);
    });

    it('positions against the layout root by top/left and takes no space in the flow', () => {
      const h = new LayoutHarness();
      const root = column(h, 'top');
      const flow = box(h, 'flow', { width: 50, height: 20 });
      const floating = box(h, 'floating', { position: 'absolute', top: 30, left: 40, width: 10, height: 10 });
      const after = box(h, 'after', { width: 50, height: 20 });
      h.append(root, flow, floating, after);
      h.layout(root, Constraints.loose(300, 200));
      expect(h.box(floating)).toEqual({ x: 40, y: 30, width: 10, height: 10 });
      expect(h.box(after)).toEqual({ x: 0, y: 20, width: 50, height: 20 });
      // The root fills its viewport; the flow inside it is 40 tall.
      expect(h.box(root).height).toBe(200);
    });

    it('positions by right/bottom from the far edges', () => {
      const h = new LayoutHarness();
      const root = column(h, 'top');
      const floating = box(h, 'floating', { position: 'absolute', right: 10, bottom: 20, width: 30, height: 30 });
      h.append(root, floating);
      h.layout(root, Constraints.loose(300, 200));
      expect(h.box(floating)).toEqual({ x: 260, y: 150, width: 30, height: 30 });
    });

    it('is tight on an axis with both edges set and no explicit size', () => {
      const h = new LayoutHarness();
      const root = column(h, 'top');
      const floating = box(h, 'floating', { position: 'absolute', inset: 10 });
      h.append(root, floating);
      h.layout(root, Constraints.loose(300, 200));
      expect(h.box(floating)).toEqual({ x: 10, y: 10, width: 280, height: 180 });
    });

    it('keeps an explicit size when it starts past its containing block', () => {
      // A chart hung off a row 24 tall, and drawn 46 below its top: it
      // overflows the block, as CSS lets an absolute box do. With no
      // room left on an axis the loose constraint was (0, 0), which
      // reads as tight, and the box came out with no size at all —
      // where one pixel of room would have left it whole.
      const h = new LayoutHarness();
      const root = column(h, 'top');
      const row = box(h, 'row', { position: 'relative', width: 300, height: 24 });
      const below = box(h, 'below', { position: 'absolute', top: 46, left: 10, width: 120, height: 80 });
      const beyond = box(h, 'beyond', { position: 'absolute', top: 0, left: 400, width: 120, height: 80 });
      h.append(row, below, beyond);
      h.append(root, row);
      h.layout(root, Constraints.loose(600, 400));
      expect(h.box(below)).toEqual({ x: 10, y: 46, width: 120, height: 80 });
      expect(h.box(beyond)).toEqual({ x: 400, y: 0, width: 120, height: 80 });
    });

    it('is as tall as what it holds when only its top is set, overflowing the block as CSS lets it', () => {
      // A worksheet's region, placed by its top on a page near the
      // page's foot: opened, it grew past the page, and capped at the
      // room left it squeezed its column, so a drawing in it lost its
      // lower part. In CSS an absolute box's auto height is its
      // content's; only its width is limited to the room beside it.
      const h = new LayoutHarness();
      const root = column(h, 'top');
      const page = box(h, 'page', { position: 'relative', width: 300, height: 100 });
      const region = column(h, 'region', { position: 'absolute', top: 46, left: 10 });
      const drawing = box(h, 'drawing', { width: 120, height: 60 });
      const settings = box(h, 'settings', { width: 120, height: 60 });
      h.append(region, drawing, settings);
      h.append(page, region);
      h.append(root, page);
      h.layout(root, Constraints.loose(600, 400));
      expect(h.box(region)).toEqual({ x: 10, y: 46, width: 120, height: 120 });
      expect(h.box(drawing).height).toBe(60);
      expect(h.box(settings)).toEqual({ x: 10, y: 106, width: 120, height: 60 });
    });

    it('uses the nearest positioned ancestor as its containing block', () => {
      const h = new LayoutHarness();
      const root = column(h, 'top', { padding: 20 });
      const plain = column(h, 'plain', { padding: 5 });
      const anchorBox = box(h, 'cb', { position: 'relative', width: 100, height: 80, margin: 7 });
      const floating = box(h, 'floating', { position: 'absolute', top: 5, right: 5, width: 20, height: 10 });
      h.append(anchorBox, floating);
      h.append(plain, anchorBox);
      h.append(root, plain);
      h.layout(root, Constraints.loose(300, 200));
      const cb = h.box(anchorBox);
      expect(cb).toEqual({ x: 32, y: 32, width: 100, height: 80 });
      expect(h.box(floating)).toEqual({ x: 32 + 100 - 5 - 20, y: 37, width: 20, height: 10 });
    });

    it('sits at the containing block origin when no edge is set', () => {
      const h = new LayoutHarness();
      const root = column(h, 'top', { padding: 12 });
      const floating = box(h, 'floating', { position: 'absolute', width: 20, height: 10 });
      h.append(root, floating);
      h.layout(root, Constraints.loose(300, 200));
      expect(h.box(floating)).toEqual({ x: 0, y: 0, width: 20, height: 10 });
    });

    it('lets text wrap to the width between its edges', () => {
      const h = new LayoutHarness();
      const root = column(h, 'top');
      const text = node(h, 'text', UiNodeType.Text, {
        position: 'absolute',
        left: 10,
        right: 230,
        top: 0,
        text: 'ab cd ef',
        fontSize: 10
      });
      h.append(root, text);
      h.layout(root, Constraints.loose(300, 200));
      // 60 available: 'ab cd ef' is 48 and fits on one line.
      expect(h.box(text)).toEqual({ x: 10, y: 0, width: 60, height: 12 });
    });
  });

  describe('relative', () => {
    it('keeps its flow slot and is drawn offset', () => {
      const h = new LayoutHarness();
      const root = column(h, 'top');
      const a = box(h, 'a', { width: 50, height: 20, position: 'relative', left: 15, top: 5 });
      const b = box(h, 'b', { width: 50, height: 20 });
      h.append(root, a, b);
      h.layout(root, Constraints.loose(300, 200));
      expect(h.box(a)).toEqual({ x: 15, y: 5, width: 50, height: 20 });
      expect(h.box(b)).toEqual({ x: 0, y: 20, width: 50, height: 20 });
    });

    it('treats right/bottom as negative offsets when left/top are absent', () => {
      const h = new LayoutHarness();
      const root = column(h, 'top');
      const a = box(h, 'a', { width: 50, height: 20, position: 'relative', right: 15, bottom: 5 });
      h.append(root, a);
      h.layout(root, Constraints.loose(300, 200));
      expect(h.box(a)).toEqual({ x: -15, y: -5, width: 50, height: 20 });
    });
  });

  describe('stack alignment', () => {
    function stack(h: LayoutHarness, props: Record<string, unknown>, childProps: Record<string, unknown>) {
      const root = box(h, 'stack', { width: 200, height: 100, ...props });
      const child = box(h, 'child', { width: 40, height: 20, ...childProps });
      h.append(root, child);
      h.layout(root, Constraints.unbounded());
      return h.box(child);
    }

    it('starts children at the content origin by default', () => {
      expect(stack(new LayoutHarness(), { padding: 10 }, {})).toEqual({ x: 10, y: 10, width: 40, height: 20 });
    });

    it('centers and ends on both axes', () => {
      expect(stack(new LayoutHarness(), { x: 'center', y: 'center' }, {})).toEqual({
        x: 80,
        y: 40,
        width: 40,
        height: 20
      });
      expect(stack(new LayoutHarness(), { x: 'end', y: 'end' }, {})).toEqual({ x: 160, y: 80, width: 40, height: 20 });
    });

    it('lets a child override with selfX/selfY', () => {
      expect(stack(new LayoutHarness(), { x: 'center' }, { selfX: 'end', selfY: 'center' })).toEqual({
        x: 160,
        y: 40,
        width: 40,
        height: 20
      });
    });

    it('honours margins', () => {
      expect(stack(new LayoutHarness(), {}, { marginLeft: 10, marginTop: 5 })).toEqual({
        x: 10,
        y: 5,
        width: 40,
        height: 20
      });
      expect(stack(new LayoutHarness(), { x: 'end', y: 'end' }, { marginRight: 10, marginBottom: 5 })).toEqual({
        x: 150,
        y: 75,
        width: 40,
        height: 20
      });
    });

    it('stretches a child without an explicit size on that axis', () => {
      const h = new LayoutHarness();
      const root = box(h, 'stack', { width: 200, height: 100, x: 'stretch', y: 'stretch', padding: 10 });
      const auto = box(h, 'auto', {});
      const fixed = box(h, 'fixed', { width: 40, height: 20 });
      h.append(root, auto, fixed);
      h.layout(root, Constraints.unbounded());
      expect(h.box(auto)).toEqual({ x: 10, y: 10, width: 180, height: 80 });
      expect(h.box(fixed)).toEqual({ x: 10, y: 10, width: 40, height: 20 });
    });

    it('wraps stretched text at the stack width', () => {
      const h = new LayoutHarness();
      const root = box(h, 'stack', { width: 60, x: 'stretch' });
      const text = node(h, 'text', UiNodeType.Text, { text: 'ab cd ef gh ij', fontSize: 10 });
      h.append(root, text);
      h.layout(root, Constraints.unbounded());
      expect(h.box(text)).toEqual({ x: 0, y: 0, width: 60, height: 24 });
    });
  });

  describe('zIndex', () => {
    it('records a paint order only when a child reorders', () => {
      const h = new LayoutHarness();
      const root = box(h, 'top', { width: 100, height: 100 });
      const a = box(h, 'a', { width: 10, height: 10 });
      const b = box(h, 'b', { width: 10, height: 10 });
      h.append(root, a, b);
      h.layout(root, Constraints.unbounded());
      expect(h.record(root).paintOrder).toBeNull();

      a.setProperty('zIndex', 5);
      h.layout(root, Constraints.unbounded());
      expect(h.record(root).paintOrder).toEqual([b, a]);
    });

    it('asks for a layout when it changes, because that is when it is read', () => {
      // The order lives in the layout record and is written by
      // `updatePaintOrder` during layout, so a zIndex that only marked
      // Paint was read back from a record nothing had recomputed:
      // a bound zIndex changed the property and moved nothing until
      // some unrelated change happened to relayout. `position`, its
      // partner in the same sort key, has always been Layout.
      expect(propertyEffects('zIndex') & DirtyFlags.Layout).toBe(DirtyFlags.Layout);
      expect(propertyEffects('position') & DirtyFlags.Layout).toBe(DirtyFlags.Layout);
    });

    it('sorts stably and includes absolute children', () => {
      const h = new LayoutHarness();
      const root = box(h, 'top', { width: 100, height: 100 });
      const low = box(h, 'low', { width: 10, height: 10, zIndex: -1 });
      const a = box(h, 'a', { width: 10, height: 10 });
      const floating = box(h, 'floating', { width: 10, height: 10, position: 'absolute', zIndex: 2 });
      const b = box(h, 'b', { width: 10, height: 10 });
      h.append(root, low, a, floating, b);
      h.layout(root, Constraints.unbounded());
      expect(h.record(root).paintOrder).toEqual([low, a, b, floating]);
    });
  });

  /**
   * A point, as an anchor of no size: where a context menu was asked
   * for. It gets the flip and the clamp an anchored node gets — what
   * `top` and `left` do not — so a menu opened near an edge stays on
   * the screen. Found by a status bar whose menu opened below the
   * bottom of the window.
   */
  describe('placement at a point', () => {
    function atPoint(x: number, y: number, placement = 'bottom-start') {
      const h = new LayoutHarness();
      const root = column(h, 'block', { width: 300, height: 200 });
      const popup = box(h, 'popup', { position: 'absolute', anchorPoint: { x, y }, placement, width: 100, height: 50 });
      h.append(root, popup);
      h.layout(root, Constraints.loose(300, 200));
      return h.box(popup);
    }

    it('opens below and to the right of the point', () => {
      expect(atPoint(40, 30)).toEqual({ x: 40, y: 30, width: 100, height: 50 });
    });

    it('opens above the point when there is no room below it', () => {
      expect(atPoint(40, 190)).toEqual({ x: 40, y: 140, width: 100, height: 50 });
    });

    it('shifts left to stay inside when there is no room to the right', () => {
      expect(atPoint(260, 30)).toEqual({ x: 200, y: 30, width: 100, height: 50 });
    });

    it('does both in a corner', () => {
      expect(atPoint(290, 195)).toEqual({ x: 200, y: 145, width: 100, height: 50 });
    });
  });

  /**
   * An overlay taller than the room on the side it opens on. A Format
   * menu of thirty commands under a title near the top of the window
   * ran off the bottom, and a context menu opened halfway down flipped
   * above the pointer and started off the top: placement chose a side
   * and never told the overlay how much of it there was.
   */
  describe('room on the chosen side', () => {
    /**
     * A menu as the components build one: a framed column whose rows
     * sit in a scrolling column, `count` rows of 20 that keep their
     * height rather than being shrunk to fit.
     */
    function menu(h: LayoutHarness, count: number, props: Record<string, unknown>) {
      const frame = column(h, 'frame', { position: 'absolute', padding: 4, ...props });
      const rows = column(h, 'rows', { overflow: 'auto', minHeight: 0 });
      for (let at = 0; at < count; at++) {
        h.append(rows, box(h, `row-${at}`, { width: 120, height: 20, flexShrink: 0 }));
      }
      h.append(frame, rows);
      return { frame, rows };
    }

    function underAnchor(count: number, anchorTop: number) {
      const h = new LayoutHarness();
      const root = box(h, 'top', { position: 'relative' });
      const app = column(h, 'app');
      const anchor = box(h, 'anchor', { width: 60, height: 20, marginTop: anchorTop });
      h.append(app, anchor);
      const layer = box(h, 'layer', { position: 'absolute', inset: 0 });
      const { frame, rows } = menu(h, count, { anchor, placement: 'bottom-start', anchorOffset: 2 });
      h.append(layer, frame);
      h.append(root, app, layer);
      h.layout(root, Constraints.loose(300, 200));
      return { h, frame, rows };
    }

    it('places a short overlay exactly as before', () => {
      // 3 rows: 60 and 8 of padding, below the anchor at 20.
      const { h, frame } = underAnchor(3, 0);
      expect(h.box(frame)).toEqual({ x: 0, y: 22, width: 128, height: 68 });
    });

    it('caps a long overlay to the room below its anchor, and its rows scroll inside', () => {
      // 20 rows want 410; below the anchor (y 0..20, offset 2) are 178.
      const { h, frame, rows } = underAnchor(20, 0);
      expect(h.box(frame)).toEqual({ x: 0, y: 22, width: 128, height: 178 });
      // The cap is the box the rows lay out in, not a smaller clip: the
      // scroller is what is left inside the frame, and holds them all.
      const scroller = h.record(rows);
      expect(scroller.height).toBe(170);
      expect(scroller.contentHeight).toBe(400);
      expect(scroller.scrollable).toBe(true);
    });

    it('caps to the room above when it flips', () => {
      // Anchor at y 150..170: 28 below, 148 above.
      const { h, frame, rows } = underAnchor(20, 150);
      expect(h.box(frame)).toEqual({ x: 0, y: 0, width: 128, height: 148 });
      expect(h.record(rows).height).toBe(140);
    });

    it('caps a scroll view placed as the overlay itself', () => {
      const h = new LayoutHarness();
      const root = box(h, 'top', { position: 'relative' });
      const anchor = box(h, 'anchor', { width: 60, height: 20 });
      const list = node(h, 'list', UiNodeType.ScrollView, {
        position: 'absolute',
        anchor,
        placement: 'bottom-start',
        width: 100
      });
      for (let at = 0; at < 20; at++) {
        h.append(list, box(h, `row-${at}`, { height: 20 }));
      }
      h.append(root, anchor, list);
      h.layout(root, Constraints.loose(300, 200));
      expect(h.box(list)).toEqual({ x: 0, y: 20, width: 100, height: 180 });
      expect(h.record(list).contentHeight).toBe(400);
    });

    it('starts inside the block when what it holds cannot shrink', () => {
      // A plain column of 12 rows, 240 tall, flipped above an anchor at
      // 110: there are 110 above, and it starts at the top edge rather
      // than at -130.
      const h = new LayoutHarness();
      const root = box(h, 'top', { position: 'relative' });
      const anchor = box(h, 'anchor', { width: 60, height: 20, marginTop: 110 });
      const plain = column(h, 'plain', { position: 'absolute', anchor, placement: 'bottom-start' });
      for (let at = 0; at < 12; at++) {
        h.append(plain, box(h, `row-${at}`, { width: 50, height: 20 }));
      }
      h.append(root, anchor, plain);
      h.layout(root, Constraints.loose(300, 200));
      expect(h.box(plain).y).toBe(0);
    });

    it('caps the width to the room on a horizontal side', () => {
      const h = new LayoutHarness();
      const root = box(h, 'top', { position: 'relative' });
      const anchor = box(h, 'anchor', { width: 60, height: 20, marginLeft: 100 });
      const wide = node(h, 'wide', UiNodeType.ScrollView, {
        position: 'absolute',
        anchor,
        placement: 'right-start',
        direction: 'row',
        height: 20
      });
      h.append(wide, box(h, 'content', { width: 400, height: 20 }));
      h.append(root, anchor, wide);
      h.layout(root, Constraints.loose(300, 200));
      // 140 to the right of the anchor, 100 to the left.
      expect(h.box(wide)).toEqual({ x: 160, y: 0, width: 140, height: 20 });
    });

    /**
     * The case that was found: 424 pixels of context menu opened at
     * y 410 in an 813-pixel window, placed at y -14.
     */
    it('slides a context menu that fits on neither side of the point, whole, into the block', () => {
      const h = new LayoutHarness();
      const root = column(h, 'block', { width: 1440, height: 813 });
      const popup = box(h, 'popup', {
        position: 'absolute',
        anchorPoint: { x: 600, y: 410 },
        placement: 'bottom-start',
        width: 200,
        height: 424
      });
      h.append(root, popup);
      h.layout(root, Constraints.loose(1440, 813));
      // Below the point, as asked, and up until its bottom is the
      // window's: over the pointer, all of it on the screen.
      expect(h.box(popup)).toEqual({ x: 600, y: 389, width: 200, height: 424 });
    });

    it('gives a context menu taller than the block the whole of it, scrolling the rest', () => {
      const h = new LayoutHarness();
      const root = column(h, 'block', { width: 300, height: 200 });
      const { frame, rows } = menu(h, 20, { anchorPoint: { x: 40, y: 120 }, placement: 'bottom-start' });
      h.append(root, frame);
      h.layout(root, Constraints.loose(300, 200));
      // 80 below the point and 120 above, and it wants 408: neither
      // side holds it, the block does once it is capped there, so it
      // slides over the point and fills it.
      expect(h.box(frame)).toEqual({ x: 40, y: 0, width: 128, height: 200 });
      expect(h.record(rows).height).toBe(192);
      expect(h.record(rows).contentHeight).toBe(400);
    });
  });

  describe('anchored placement', () => {
    function scene(anchorProps: Record<string, unknown>, popupProps: Record<string, unknown>) {
      const h = new LayoutHarness();
      const root = box(h, 'top', { position: 'relative' });
      const app = column(h, 'app', { padding: 20 });
      const anchor = box(h, 'anchor', { width: 60, height: 20, ...anchorProps });
      h.append(app, anchor);
      const layer = box(h, 'layer', { position: 'absolute', inset: 0 });
      const popup = box(h, 'popup', { position: 'absolute', anchor, width: 100, height: 50, ...popupProps });
      h.append(layer, popup);
      h.append(root, app, layer);
      h.layout(root, Constraints.loose(300, 200));
      return { h, root, anchor, popup };
    }

    it('places below the anchor, start-aligned, with an offset', () => {
      const { h, popup } = scene({}, { placement: 'bottom-start', anchorOffset: 4 });
      expect(h.box(popup)).toEqual({ x: 20, y: 44, width: 100, height: 50 });
    });

    it('moves along the anchor by anchorAlignOffset, in from the edge it lines up with', () => {
      // Anchor spans x 20..80. Start-aligned, 12 out to the left: x 8.
      const out = scene({}, { placement: 'bottom-start', anchorAlignOffset: -12 });
      expect(out.h.box(out.popup)).toEqual({ x: 8, y: 40, width: 100, height: 50 });
      // End-aligned, a 40-wide popup ends 10 in from the anchor's end: x 30.
      const ended = scene({}, { placement: 'bottom-end', width: 40, anchorAlignOffset: 10 });
      expect(ended.h.box(ended.popup).x).toBe(30);
      // Beside the anchor (right-start), along its height: y 20 + 5.
      const beside = scene({}, { placement: 'right-start', anchorAlignOffset: 5 });
      expect(beside.h.box(beside.popup).y).toBe(25);
      // Centred, it has no edge to move from.
      const centred = scene({}, { placement: 'bottom', width: 40, anchorAlignOffset: 10 });
      expect(centred.h.box(centred.popup).x).toBe(30);
      // Still kept inside the containing block: 30 out from x 20 would be −10.
      const kept = scene({}, { placement: 'bottom-start', anchorAlignOffset: -30 });
      expect(kept.h.box(kept.popup).x).toBe(0);
    });

    it('centres on the bare side and end-aligns on -end', () => {
      // Anchor spans x 20..80; a 40-wide popup centres at 30, ends at 40.
      const centred = scene({}, { placement: 'bottom', width: 40 });
      expect(centred.h.box(centred.popup).x).toBe(30);
      const ended = scene({}, { placement: 'bottom-end', width: 40 });
      expect(ended.h.box(ended.popup).x).toBe(40);
    });

    it('shifts along the anchor to stay inside the containing block', () => {
      // Anchor at x 20..80, popup 100 wide, centred would start at 0; end
      // aligned would start at -20 and is shifted to 0.
      const { h, popup } = scene({}, { placement: 'bottom-end' });
      expect(h.box(popup).x).toBe(0);
    });

    it('lays a node out as wide as its anchor with anchorWidth, as a field’s dropdown is', () => {
      // The anchor is 60 wide; the popup asks for 100, and is given the anchor's 60.
      const { h, popup } = scene({}, { placement: 'bottom-start', anchorWidth: true });
      expect(h.box(popup)).toEqual({ x: 20, y: 40, width: 60, height: 50 });
      // A wider anchor, a wider popup.
      const wider = scene({ width: 140 }, { placement: 'bottom-start', anchorWidth: true });
      expect(wider.h.box(wider.popup).width).toBe(140);
    });

    it('tries placementFallbacks in order when the named side has no room, and keeps the named side when it has', () => {
      // A 160-high anchor at y 20..180 in a 200-high block: 20 of room above and below a 50-high popup, 220 to the
      // right of it, 20 to the left. Below, then above, then left, then right: the first it fits on is the right.
      const { h, popup } = scene(
        { height: 160 },
        { placement: 'bottom', placementFallbacks: ['top', 'left', 'right'] }
      );
      expect(h.box(popup)).toEqual({ x: 80, y: 75, width: 100, height: 50 });
      // Without them, it stays below and is cut to the room there, as before.
      const plain = scene({ height: 160 }, { placement: 'bottom' });
      expect(plain.h.box(plain.popup).y).toBe(180);
      // With room on the named side, the fallbacks are not looked at.
      const roomy = scene({}, { placement: 'bottom', placementFallbacks: ['right'] });
      expect(roomy.h.box(roomy.popup)).toEqual({ x: 0, y: 40, width: 100, height: 50 });
    });

    it('lays a node over its anchor, grown by the offset, whatever size it asks for', () => {
      // A spotlight's hole: the anchor at 20, 20, 60 by 20, and 4 of room around it.
      const { h, popup } = scene({}, { placement: 'over', anchorOffset: 4 });
      expect(h.box(popup)).toEqual({ x: 16, y: 16, width: 68, height: 28 });
    });

    it('flips above when there is no room below', () => {
      const { h, popup } = scene({ marginTop: 150 }, { placement: 'bottom-start' });
      // Anchor at y 170..190 in a 200 block: 10 below, 170 above.
      expect(h.box(popup)).toEqual({ x: 20, y: 120, width: 100, height: 50 });
    });

    it('flips to the right when there is no room on the left', () => {
      const { h, popup } = scene({}, { placement: 'left-start' });
      // Anchor at x 20: 20 to the left, 220 to the right.
      expect(h.box(popup)).toEqual({ x: 80, y: 20, width: 100, height: 50 });
    });

    it('follows an anchor inside a scroll container', () => {
      const h = new LayoutHarness();
      const root = box(h, 'top', { position: 'relative' });
      const scroller = node(h, 'scroller', UiNodeType.ScrollView, { width: 200, height: 100 });
      const spacer = box(h, 'spacer', { width: 50, height: 300 });
      const anchor = box(h, 'anchor', { width: 60, height: 20 });
      h.append(scroller, spacer, anchor);
      const layer = box(h, 'layer', { position: 'absolute', inset: 0 });
      const popup = box(h, 'popup', { position: 'absolute', anchor, width: 40, height: 10, placement: 'right-start' });
      h.append(layer, popup);
      h.append(root, scroller, layer);
      h.layout(root, Constraints.loose(300, 400));
      // Unscrolled, the anchor sits at content y 300.
      expect(h.box(popup)).toEqual({ x: 60, y: 300, width: 40, height: 10 });

      scroller.setProperty('scrollY', 120);
      const frame = new UiFrame(1, 0, new Map([[scroller, DirtyFlags.Transform]]));
      h.engine.layoutForFrame(frame, Constraints.loose(300, 400));
      expect(h.box(popup).y).toBe(180);
      // A scroll moves the popup and measures nothing. It only moved, so
      // it is shifted rather than placed again.
      expect(h.engine.stats.measured).toBe(0);
      expect(h.engine.stats.placed).toBe(0);
      expect(h.engine.stats.shifted).toBe(1);
      expect(h.engine.stats.fullLayout).toBe(false);
    });

    /**
     * A part of the anchor: the character a mention began at, in a
     * paragraph as wide as the page. Placed under the whole field, the
     * list sat at the paragraph's left edge whatever the line the `@`
     * was on; at a point, it stayed behind when the page scrolled.
     */
    it('places beside a part of its anchor, and follows it through scrolling', () => {
      const h = new LayoutHarness();
      const root = box(h, 'top', { position: 'relative' });
      const scroller = node(h, 'scroller', UiNodeType.ScrollView, { width: 300, height: 200 });
      const spacer = box(h, 'spacer', { width: 50, height: 300 });
      const field = box(h, 'field', { width: 280, height: 60 });
      h.append(scroller, spacer, field);
      const layer = box(h, 'layer', { position: 'absolute', inset: 0 });
      const popup = box(h, 'popup', {
        position: 'absolute',
        anchor: field,
        anchorRect: { x: 120, y: 20, width: 0, height: 18 },
        placement: 'bottom-start',
        anchorOffset: 4,
        width: 100,
        height: 40
      });
      h.append(layer, popup);
      h.append(root, scroller, layer);
      h.layout(root, Constraints.loose(300, 400));
      // The field is at y 300; the part is 120 in and 20 down, 18 tall.
      expect(h.box(popup)).toEqual({ x: 120, y: 342, width: 100, height: 40 });

      scroller.setProperty('scrollY', 160);
      h.engine.layoutForFrame(
        new UiFrame(1, 0, new Map([[scroller, DirtyFlags.Transform]])),
        Constraints.loose(300, 400)
      );
      expect(h.box(popup).y).toBe(182);

      // A later character moves it, and the right edge still holds it in.
      popup.setProperty('anchorRect', { x: 250, y: 40, width: 0, height: 18 });
      h.engine.layoutForFrame(new UiFrame(2, 0, new Map([[popup, DirtyFlags.Layout]])), Constraints.loose(300, 400));
      expect(h.box(popup)).toEqual({ x: 200, y: 202, width: 100, height: 40 });
    });

    /**
     * A scene where the anchor can be moved by layout rather than by
     * scrolling: a spacer above it in the flow, and an overlay layer
     * that is a sibling of the whole app column, so nothing the anchor
     * dirties reaches the popup on its own.
     */
    function movableScene(anchorProps: Record<string, unknown> = {}) {
      const h = new LayoutHarness();
      const root = box(h, 'top', { position: 'relative' });
      const app = column(h, 'app', { padding: 20 });
      const spacer = box(h, 'spacer', { width: 60, height: 30 });
      const anchor = box(h, 'anchor', { width: 60, height: 20, ...anchorProps });
      h.append(app, spacer, anchor);
      const layer = box(h, 'layer', { position: 'absolute', inset: 0 });
      const popup = box(h, 'popup', {
        position: 'absolute',
        anchor,
        width: 100,
        height: 50,
        placement: 'bottom-start'
      });
      h.append(layer, popup);
      h.append(root, app, layer);
      h.layout(root, Constraints.loose(300, 200));
      return { h, root, app, spacer, anchor, popup };
    }

    it('follows an anchor pushed down by a sibling that grew', () => {
      const { h, spacer, anchor, popup } = movableScene();
      expect(h.box(anchor).y).toBe(50);
      expect(h.box(popup)).toEqual({ x: 20, y: 70, width: 100, height: 50 });

      spacer.setProperty('height', 60);
      h.engine.layoutForFrame(new UiFrame(1, 0, new Map([[spacer, DirtyFlags.Layout]])), Constraints.loose(300, 200));
      expect(h.box(anchor).y).toBe(80);
      expect(h.box(popup)).toEqual({ x: 20, y: 100, width: 100, height: 50 });
      // The root, the app column and the spacer are placed by this frame;
      // the anchor only moved, and the popup follows it, so both are
      // shifted rather than placed, and nothing else is touched.
      expect(h.engine.stats.placed).toBe(3);
      expect(h.engine.stats.shifted).toBe(2);
    });

    it('follows an anchor moved by its own offsets', () => {
      const { h, anchor, popup } = movableScene({ position: 'absolute', top: 40, left: 30 });
      expect(h.box(anchor)).toEqual({ x: 30, y: 40, width: 60, height: 20 });
      expect(h.box(popup)).toEqual({ x: 30, y: 60, width: 100, height: 50 });

      anchor.setProperty('top', 90);
      anchor.setProperty('left', 55);
      h.engine.layoutForFrame(new UiFrame(1, 0, new Map([[anchor, DirtyFlags.Layout]])), Constraints.loose(300, 200));
      expect(h.box(anchor)).toEqual({ x: 55, y: 90, width: 60, height: 20 });
      expect(h.box(popup)).toEqual({ x: 55, y: 110, width: 100, height: 50 });
    });

    it('re-places nothing when a layout frame moves no box', () => {
      const { h, spacer, popup } = movableScene();
      const before = h.box(popup);

      // The property is written with the value it already has, so the
      // frame is dirty but every box comes out where it was. An engine
      // that re-placed anchored nodes on any layout frame would place
      // the popup here; the cost has to stay proportional to change.
      spacer.setProperty('height', 30);
      h.engine.layoutForFrame(new UiFrame(2, 0, new Map([[spacer, DirtyFlags.Layout]])), Constraints.loose(300, 200));
      expect(h.box(popup)).toEqual(before);
      // The dirty path only: the root, the app column and the spacer.
      // The popup is not among them, and neither is the layer it sits in.
      expect(h.engine.stats.placed).toBe(3);
    });

    /**
     * A sticky anchor. Its layout box never moves, so an overlay placed
     * against the box alone is left behind by exactly the sticky shift
     * the moment the header holds at the scrollport edge. `inside` puts
     * the anchor one level down, inside the header, which is the shape a
     * menu button in a sticky toolbar has.
     */
    function stickyScene(inside: boolean) {
      const h = new LayoutHarness();
      const root = box(h, 'top', { position: 'relative' });
      const scroller = node(h, 'scroller', UiNodeType.ScrollView, { width: 200, height: 100 });
      const lead = box(h, 'lead', { width: 60, height: 40, flexShrink: 0 });
      const header = inside
        ? column(h, 'header', { position: 'sticky', top: 0, width: 60, height: 20, flexShrink: 0 })
        : box(h, 'header', { position: 'sticky', top: 0, width: 60, height: 20, flexShrink: 0 });
      const button = box(h, 'button', { width: 30, height: 20 });
      if (inside) {
        h.append(header, button);
      }
      const filler = box(h, 'filler', { width: 60, height: 300, flexShrink: 0 });
      h.append(scroller, lead, header, filler);
      const layer = box(h, 'layer', { position: 'absolute', inset: 0 });
      const popup = box(h, 'popup', {
        position: 'absolute',
        anchor: inside ? button : header,
        width: 40,
        height: 10,
        placement: 'bottom-start'
      });
      h.append(layer, popup);
      h.append(root, scroller, layer);
      h.layout(root, Constraints.loose(300, 200));
      return { h, scroller, header, button, popup };
    }

    function scrollTo(h: LayoutHarness, scroller: UiNode, y: number, sequence: number): void {
      scroller.setProperty('scrollY', y);
      h.engine.layoutForFrame(
        new UiFrame(sequence, 0, new Map([[scroller, DirtyFlags.Transform]])),
        Constraints.loose(300, 200)
      );
    }

    it('follows a sticky anchor to the scrollport edge and back when it lets go', () => {
      const { h, scroller, header, popup } = stickyScene(false);
      expect(h.visibleBox(header).y).toBe(40);
      expect(h.box(popup)).toEqual({ x: 0, y: 60, width: 40, height: 10 });

      // 70 past a header 40 down the list: it is held at the top edge,
      // 30 below where its box says it is.
      scrollTo(h, scroller, 70, 1);
      expect(h.record(header).stickyOffsetY).toBe(30);
      expect(h.visibleBox(header).y).toBe(0);
      expect(h.box(popup)).toEqual({ x: 0, y: 20, width: 40, height: 10 });
      // The overlay moving, and nothing else: the scroll frame measures
      // nothing and places no node.
      expect(h.engine.stats.measured).toBe(0);
      expect(h.engine.stats.placed).toBe(0);
      expect(h.engine.stats.shifted).toBe(1);
      expect(h.engine.stats.fullLayout).toBe(false);

      scrollTo(h, scroller, 0, 2);
      expect(h.record(header).stickyOffsetY).toBe(0);
      expect(h.box(popup)).toEqual({ x: 0, y: 60, width: 40, height: 10 });
    });

    it('follows an anchor carried by a sticky ancestor', () => {
      const { h, scroller, button, popup } = stickyScene(true);
      expect(h.visibleBox(button).y).toBe(40);
      expect(h.box(popup)).toEqual({ x: 0, y: 60, width: 40, height: 10 });

      // The button's own sticky shift is zero; the header above it
      // carries it, and the overlay has to be carried the same way.
      scrollTo(h, scroller, 70, 1);
      expect(h.record(button).stickyOffsetY).toBe(0);
      expect(h.visibleBox(button).y).toBe(0);
      expect(h.box(popup)).toEqual({ x: 0, y: 20, width: 40, height: 10 });
    });

    it('flips against where a sticky anchor is held, not where its box is', () => {
      const h = new LayoutHarness();
      const root = column(h, 'top');
      const spacer = box(h, 'spacer', { width: 10, height: 150, flexShrink: 0 });
      const scroller = node(h, 'scroller', UiNodeType.ScrollView, { width: 200, height: 50 });
      const header = box(h, 'header', { position: 'sticky', top: 0, width: 60, height: 20, flexShrink: 0 });
      const filler = box(h, 'filler', { width: 60, height: 300, flexShrink: 0 });
      h.append(scroller, header, filler);
      const layer = box(h, 'layer', { position: 'absolute', inset: 0 });
      const popup = box(h, 'popup', {
        position: 'absolute',
        anchor: header,
        width: 40,
        height: 50,
        placement: 'bottom-start'
      });
      h.append(layer, popup);
      h.append(root, spacer, scroller, layer);
      h.layout(root, Constraints.loose(300, 200));

      // The scroll container is the bottom 50 of a 200-tall block, so a
      // 50-tall overlay never fits under the header and goes above it.
      expect(h.box(header).y).toBe(150);
      expect(h.box(popup)).toEqual({ x: 0, y: 100, width: 40, height: 50 });

      // Scrolling holds the header exactly where it was, so the overlay
      // stays above it. Measured against the header's box instead, the
      // list looks 60 further up than it is, room appears underneath
      // that is not there, and the overlay drops below the anchor.
      scrollTo(h, scroller, 60, 1);
      expect(h.record(header).stickyOffsetY).toBe(60);
      expect(h.visibleBox(header).y).toBe(150);
      expect(h.box(popup)).toEqual({ x: 0, y: 100, width: 40, height: 50 });
    });

    it('follows a sticky anchor whose shift changed without any box moving', () => {
      const h = new LayoutHarness();
      const root = box(h, 'top', { position: 'relative' });
      const scroller = node(h, 'scroller', UiNodeType.ScrollView, { width: 200, height: 100, scrollY: 60 });
      const group = column(h, 'group', { width: 60, flexShrink: 0 });
      const header = box(h, 'header', { position: 'sticky', top: 0, width: 60, height: 20 });
      const inner = box(h, 'inner', { width: 60, height: 30 });
      h.append(group, header, inner);
      const rest = box(h, 'rest', { width: 60, height: 200, flexShrink: 0 });
      h.append(scroller, group, rest);
      const layer = box(h, 'layer', { position: 'absolute', inset: 0 });
      const popup = box(h, 'popup', {
        position: 'absolute',
        anchor: header,
        width: 40,
        height: 10,
        placement: 'bottom-start'
      });
      h.append(layer, popup);
      h.append(root, scroller, layer);
      h.layout(root, Constraints.loose(300, 200));

      // The group is 50 tall, so the header can travel only 30 of the 60
      // the list has scrolled: it is already on its way out of view.
      expect(h.record(header).stickyOffsetY).toBe(30);
      expect(h.box(popup).y).toBe(-10);

      // Growing the group gives the header room to hold at the edge
      // again. Its own box does not move, and nothing scrolled, so the
      // shift is the only thing that changed.
      inner.setProperty('height', 100);
      h.engine.layoutForFrame(new UiFrame(1, 0, new Map([[inner, DirtyFlags.Layout]])), Constraints.loose(300, 200));
      expect(h.box(header).y).toBe(0);
      expect(h.record(header).stickyOffsetY).toBe(60);
      expect(h.box(popup).y).toBe(20);
    });

    it('places overlays against the scroll offsets the first layout settles on', () => {
      const h = new LayoutHarness();
      const root = box(h, 'top', { position: 'relative' });
      const scroller = node(h, 'scroller', UiNodeType.ScrollView, { width: 200, height: 100, scrollY: 50 });
      const lead = box(h, 'lead', { width: 60, height: 40, flexShrink: 0 });
      const anchor = box(h, 'anchor', { width: 60, height: 20, flexShrink: 0 });
      const filler = box(h, 'filler', { width: 60, height: 300, flexShrink: 0 });
      h.append(scroller, lead, anchor, filler);
      const layer = box(h, 'layer', { position: 'absolute', inset: 0 });
      const popup = box(h, 'popup', {
        position: 'absolute',
        anchor,
        width: 40,
        height: 10,
        placement: 'bottom-start'
      });
      h.append(layer, popup);
      h.append(root, scroller, layer);
      // The list is already scrolled when it is first laid out, which is
      // what restoring a position does. Scroll offsets are clamped once
      // the pass is over, so every anchored node was placed against a
      // list that had not scrolled yet and the pass has to settle them.
      h.layout(root, Constraints.loose(300, 200));
      expect(h.visibleBox(anchor).y).toBe(-10);
      expect(h.box(popup)).toEqual({ x: 0, y: 10, width: 40, height: 10 });
    });

    /**
     * A zoomable canvas: cards placed inside a "camera" box that is
     * panned and zoomed by its transform. A transform is paint-only, so
     * the card's record never moves; placed against the record, a
     * card's tooltip stood where the card would be at zoom 1 with no
     * pan, which on a map scrolled anywhere else is nowhere near it.
     */
    function cameraScene(camera: Record<string, unknown>, popupProps: Record<string, unknown> = {}) {
      const h = new LayoutHarness();
      const root = box(h, 'top', { position: 'relative' });
      const viewport = box(h, 'viewport', { position: 'relative', overflow: 'hidden', width: 400, height: 300 });
      const lens = box(h, 'camera', { position: 'absolute', top: 0, left: 0, width: 400, height: 300, ...camera });
      const card = box(h, 'card', { position: 'absolute', left: 20, top: 10, width: 30, height: 20 });
      h.append(lens, card);
      h.append(viewport, lens);
      const layer = box(h, 'layer', { position: 'absolute', inset: 0 });
      const popup = box(h, 'popup', {
        position: 'absolute',
        anchor: card,
        width: 40,
        height: 10,
        placement: 'bottom-start',
        ...popupProps
      });
      h.append(layer, popup);
      h.append(root, viewport, layer);
      h.layout(root, Constraints.loose(400, 300));
      return { h, lens, card, popup };
    }

    const panAndZoom = {
      transform: { x: 0, y: 0, translateX: 100, translateY: 50, scaleX: 2, scaleY: 2, rotation: 0 }
    };

    it('places beside where a transformed ancestor draws its anchor', () => {
      const { h, card, popup } = cameraScene(panAndZoom);
      // The record is where layout put the card; the camera draws it at
      // 100 + 2 * 20 across and 50 + 2 * 10 down, twice the size.
      expect(h.box(card)).toEqual({ x: 20, y: 10, width: 30, height: 20 });
      expect(h.engine.screenBox(card)).toEqual({ x: 140, y: 70, width: 60, height: 40 });
      // With no transform of its own, still the box it would have untransformed.
      expect(h.visibleBox(card)).toEqual({ x: 20, y: 10, width: 30, height: 20 });
      expect(h.box(popup)).toEqual({ x: 140, y: 110, width: 40, height: 10 });
    });

    it('places beside a part of a transformed anchor, scaled with it', () => {
      const { h, popup } = cameraScene(panAndZoom, { anchorRect: { x: 10, y: 5, width: 0, height: 10 } });
      // The part's top is 5 down the card, 10 on screen, and it is 20 tall.
      expect(h.box(popup)).toEqual({ x: 160, y: 100, width: 40, height: 10 });
    });

    it('lays a node over a transformed anchor with its offset zoomed too, and over a part shrunk past nothing, nothing', () => {
      // The card is drawn at 140, 70, 60 by 40; 4 of offset round it is 8 on screen.
      const over = cameraScene(panAndZoom, { placement: 'over', anchorOffset: 4 });
      expect(over.h.box(over.popup)).toEqual({ x: 132, y: 62, width: 76, height: 56 });
      // A spotlight's hole closed to a point in the card's middle: the part
      // is the point less the offset all round, which grown by it is nothing.
      const point = cameraScene(panAndZoom, {
        placement: 'over',
        anchorOffset: 4,
        anchorRect: { x: 15 + 4, y: 10 + 4, width: -8, height: -8 }
      });
      expect(point.h.box(point.popup)).toEqual({ x: 170, y: 90, width: 0, height: 0 });
    });

    it('follows the anchor when the transform above it pans and zooms', () => {
      const { h, lens, popup } = cameraScene({});
      expect(h.box(popup)).toEqual({ x: 20, y: 30, width: 40, height: 10 });

      lens.setProperty('transform', panAndZoom.transform);
      h.engine.layoutForFrame(new UiFrame(1, 0, new Map([[lens, DirtyFlags.Transform]])), Constraints.loose(400, 300));
      expect(h.box(popup)).toEqual({ x: 140, y: 110, width: 40, height: 10 });
      // A pan measures nothing, as a scroll measures nothing.
      expect(h.engine.stats.measured).toBe(0);
    });

    it('answers screenBox for many nodes at once, sharing their ancestors', () => {
      // A camera that pans, zooms and turns, over a list that scrolls and
      // holds a sticky header: every step `projectBox` takes past an ancestor.
      const h = new LayoutHarness();
      const root = box(h, 'top', { position: 'relative' });
      const lens = box(h, 'camera', {
        position: 'absolute',
        top: 0,
        left: 0,
        width: 400,
        height: 300,
        transform: { x: 30, y: 20, translateX: 100, translateY: 50, scaleX: 2, scaleY: 1.5, rotation: 0.4 }
      });
      const list = column(h, 'list', {
        position: 'absolute',
        left: 20,
        top: 10,
        width: 120,
        height: 100,
        overflow: 'scroll'
      });
      const header = box(h, 'header', { position: 'sticky', top: 0, width: 60, height: 20, flexShrink: 0 });
      const rows = Array.from({ length: 6 }, (_, i) => box(h, `row${i}`, { width: 80, height: 40, flexShrink: 0 }));
      const inner = box(h, 'inner', {
        position: 'absolute',
        left: 200,
        top: 150,
        width: 50,
        height: 30,
        transform: { x: 0, y: 0, translateX: 5, translateY: 0, scaleX: 0.5, scaleY: 0.5, rotation: 0 }
      });
      const leaf = box(h, 'leaf', { width: 10, height: 10 });
      const plain = box(h, 'plain', { position: 'absolute', left: 300, top: 5, width: 20, height: 20 });
      h.append(inner, leaf);
      h.append(list, header, ...rows);
      h.append(lens, list, inner);
      h.append(root, lens, plain);
      h.layout(root, Constraints.loose(400, 300));
      list.setProperty('scrollY', 70);
      h.engine.layoutForFrame(new UiFrame(1, 0, new Map([[list, DirtyFlags.Transform]])), Constraints.loose(400, 300));

      const ways = new Map();
      for (const each of [list, header, ...rows, inner, leaf, plain, lens, root]) {
        const one = h.engine.screenBox(each);
        const many = h.engine.screenBoxVia(each, ways);
        expect(many.x, each.id).toBeCloseTo(one.x, 9);
        expect(many.y, each.id).toBeCloseTo(one.y, 9);
        expect(many.width, each.id).toBeCloseTo(one.width, 9);
        expect(many.height, each.id).toBeCloseTo(one.height, 9);
      }
      // With no transform above it, the very box `visibleBox` gives.
      expect(h.engine.screenBoxVia(plain, ways)).toEqual(h.visibleBox(plain));
      // The sticky header is held at the list's top as it scrolls.
      expect(h.record(header).stickyOffsetY).toBe(70);
    });

    it('takes the bounding box of an anchor under a rotated parent', () => {
      // A quarter turn about the card's top-left corner (20, 10), which
      // is its parent's too, swings it to span x 0..20 and y 10..40: the
      // box it is seen in.
      const h = new LayoutHarness();
      const root = box(h, 'top', { position: 'relative' });
      const turned = box(h, 'turned', {
        position: 'absolute',
        left: 20,
        top: 10,
        width: 30,
        height: 20,
        transform: { x: 0, y: 0, translateX: 0, translateY: 0, scaleX: 1, scaleY: 1, rotation: Math.PI / 2 }
      });
      const card = box(h, 'card', { width: 30, height: 20 });
      h.append(turned, card);
      const layer = box(h, 'layer', { position: 'absolute', inset: 0 });
      const popup = box(h, 'popup', {
        position: 'absolute',
        anchor: card,
        width: 40,
        height: 10,
        placement: 'right-start'
      });
      h.append(layer, popup);
      h.append(root, turned, layer);
      h.layout(root, Constraints.loose(400, 300));
      const seen = h.engine.screenBox(card);
      expect(seen.x).toBeCloseTo(0);
      expect(seen.y).toBeCloseTo(10);
      expect(seen.width).toBeCloseTo(20);
      expect(seen.height).toBeCloseTo(30);
      expect(h.box(popup).x).toBeCloseTo(20);
      expect(h.box(popup).y).toBeCloseTo(10);
    });

    it("leaves out the anchor's own transform, which is how it is drawn and not where", () => {
      // A spinner turns itself: a tooltip on it placed against the box
      // its corners swept would shake on every step of the turn.
      const { h, popup } = scene(
        { transform: { x: 30, y: 10, translateX: 0, translateY: 0, scaleX: 1, scaleY: 1, rotation: 0.3 } },
        { placement: 'bottom-start', anchorOffset: 4 }
      );
      expect(h.box(popup)).toEqual({ x: 20, y: 44, width: 100, height: 50 });
    });

    it('places into the space of a transformed overlay layer', () => {
      // The layer the popup lives in is drawn at twice its size, so the
      // popup's record has to be half the distance away for it to be
      // drawn beside the anchor: the anchor ends at y 40 on screen.
      const h = new LayoutHarness();
      const root = box(h, 'top', { position: 'relative' });
      const app = column(h, 'app', { padding: 20 });
      const anchor = box(h, 'anchor', { width: 60, height: 20 });
      h.append(app, anchor);
      const layer = box(h, 'layer', {
        position: 'absolute',
        inset: 0,
        transform: { x: 0, y: 0, translateX: 0, translateY: 0, scaleX: 2, scaleY: 2, rotation: 0 }
      });
      const popup = box(h, 'popup', { position: 'absolute', anchor, width: 40, height: 10, placement: 'bottom-start' });
      h.append(layer, popup);
      h.append(root, app, layer);
      h.layout(root, Constraints.loose(300, 200));
      expect(h.box(popup)).toEqual({ x: 10, y: 20, width: 40, height: 10 });
    });

    it('costs no placement when a scroll frame changes no sticky shift', () => {
      const { h, scroller, popup } = stickyScene(false);
      scrollTo(h, scroller, 70, 1);
      const before = h.box(popup);

      // The list is scrolled to the same place it already was, so the
      // header holds where it was holding and the overlay is final.
      scrollTo(h, scroller, 70, 2);
      expect(h.box(popup)).toEqual(before);
      expect(h.engine.stats.placed).toBe(0);
    });
  });
});

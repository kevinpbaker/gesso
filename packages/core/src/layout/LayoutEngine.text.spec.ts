import { describe, expect, it } from 'vitest';

import { UiNodeType } from '../graph/UiNodeType';
import type { UiNode } from '../graph/UiNode';
import { LayoutHarness } from './LayoutTestUtils';
import { Constraints } from './LayoutTypes';
import { fittedFontOf } from '../properties/UiFitText';
import { resolveFont } from '../properties/UiTextFont';
import { paintStateOf } from '../rendering/PaintState';

/**
 * Text as a layout citizen: wrapping decides heights, flex measures
 * twice so it sees them, and baselines line up.
 *
 * The deterministic measurer makes a 10px glyph 6px wide, a line
 * 12px tall and the first baseline 9px below the line top.
 */
describe('LayoutEngine text', () => {
  function text(harness: LayoutHarness, id: string, value: string, props: Record<string, unknown> = {}): UiNode {
    const node = harness.createNode(id, UiNodeType.Text);
    node.setProperty('text', value);
    node.setProperty('fontSize', 10);
    for (const [name, prop] of Object.entries(props)) {
      node.setProperty(name, prop);
    }
    return node;
  }

  function leaf(
    harness: LayoutHarness,
    id: string,
    width: number,
    height: number,
    props: Record<string, unknown> = {}
  ) {
    const node = harness.createNode(id, UiNodeType.Box);
    node.setProperty('width', width);
    node.setProperty('height', height);
    for (const [name, prop] of Object.entries(props)) {
      node.setProperty(name, prop);
    }
    return node;
  }

  describe('fitText', () => {
    // A glyph is 0.6 of the size wide and a line 1.2 of it tall: 'abcdefghij' at 10 is 60 wide and 12 tall.
    it('steps the size down until the text is within maxWidth, and paint draws the size it fit at', () => {
      const harness = new LayoutHarness();
      const column = harness.createNode('column', UiNodeType.Column);
      column.setProperty('x', 'start');
      const fitted = text(harness, 'fitted', 'abcdefghij', { fitText: { maxWidth: 30 } });
      const fits = text(harness, 'fits', 'abcdefghij', { fitText: { maxWidth: 100 } });
      harness.append(column, fitted);
      harness.append(column, fits);
      harness.layout(column, Constraints.unbounded());
      expect(harness.box(fitted)).toEqual({ x: 0, y: 0, width: 30, height: 6 });
      expect(resolveFont(fitted).fontSize).toBe(5);
      expect(paintStateOf(fitted).fontSize).toBe(5);
      expect(fittedFontOf(fits)).toBeUndefined();
      expect(resolveFont(fits).fontSize).toBe(10);
    });

    it('wraps at the box and shrinks until the lines are within maxHeight', () => {
      const harness = new LayoutHarness();
      const column = harness.createNode('column', UiNodeType.Column);
      column.setProperty('x', 'start');
      // At 6, 'ab cd ef' (28.8) is a line and 'gh' another, 14.4 tall; at 5 the same two lines are 12.
      const paragraph = text(harness, 'p', 'ab cd ef gh', { width: 30, fitText: { maxHeight: 12 } });
      harness.append(column, paragraph);
      harness.layout(column, Constraints.unbounded());
      expect(fittedFontOf(paragraph)).toEqual({ fontSize: 5, lineHeight: 6 });
      expect(harness.box(paragraph)).toEqual({ x: 0, y: 0, width: 30, height: 12 });
    });

    it('fits a box whose width is set from outside without a maxWidth, and scales the line height', () => {
      const harness = new LayoutHarness();
      const column = harness.createNode('column', UiNodeType.Column);
      column.setProperty('x', 'start');
      const paragraph = text(harness, 'p', 'abcdefghij', { width: 30, fitText: { lineHeightScale: 1.25, step: 2 } });
      harness.append(column, paragraph);
      harness.layout(column, Constraints.unbounded());
      // 10, then 8 and 6 are too wide; 4 is 24.
      expect(fittedFontOf(paragraph)).toEqual({ fontSize: 4, lineHeight: 5 });
    });

    it('stops at minFontSize, and forgets the fit once the prop is gone', () => {
      const harness = new LayoutHarness();
      const column = harness.createNode('column', UiNodeType.Column);
      column.setProperty('x', 'start');
      const paragraph = text(harness, 'p', 'abcdefghij', { fitText: { maxWidth: 30, minFontSize: 8 } });
      harness.append(column, paragraph);
      harness.layout(column, Constraints.unbounded());
      expect(resolveFont(paragraph).fontSize).toBe(8);
      paragraph.setProperty('fitText', undefined);
      harness.layout(column, Constraints.unbounded());
      expect(resolveFont(paragraph).fontSize).toBe(10);
      expect(paintStateOf(paragraph).fontSize).toBe(10);
    });

    it('lets the box be slack px over maxWidth, as the app lets scrollWidth be 2 px over', () => {
      const harness = new LayoutHarness();
      const column = harness.createNode('column', UiNodeType.Column);
      column.setProperty('x', 'start');
      const strict = text(harness, 'strict', 'abcdefghij', { fitText: { maxWidth: 34 } });
      const slack = text(harness, 'slack', 'abcdefghij', { fitText: { maxWidth: 34, slack: 2 } });
      harness.append(column, strict, slack);
      harness.layout(column, Constraints.unbounded());
      // At 6 the text is 36 wide: 2 over.
      expect(resolveFont(strict).fontSize).toBe(5);
      expect(resolveFont(slack).fontSize).toBe(6);
    });

    describe('group', () => {
      it('gives every text of a group the smallest size any of them shrank to, measured before or after it', () => {
        const harness = new LayoutHarness();
        const column = harness.createNode('column', UiNodeType.Column);
        column.setProperty('x', 'start');
        // 'abc' fits at its own size and is measured first; 'abcdefghij' shrinks to 5 after it.
        const short = text(harness, 'short', 'abc', { fitText: { maxWidth: 30, group: 'name' } });
        const long = text(harness, 'long', 'abcdefghij', { fitText: { maxWidth: 30, group: 'name' } });
        const other = text(harness, 'other', 'abc', { fitText: { maxWidth: 30, group: 'brand' } });
        harness.append(column, short, long, other);
        harness.layout(column, Constraints.unbounded());
        expect(fittedFontOf(short)).toEqual({ fontSize: 5, lineHeight: 6 });
        expect(harness.box(short)).toEqual({ x: 0, y: 0, width: 9, height: 6 });
        expect(paintStateOf(short).fontSize).toBe(5);
        expect(resolveFont(long).fontSize).toBe(5);
        expect(fittedFontOf(other)).toBeUndefined();
      });

      it('shares a group only inside the nearest fitTextScope', () => {
        const harness = new LayoutHarness();
        const column = harness.createNode('column', UiNodeType.Column);
        column.setProperty('x', 'start');
        const cardA = harness.createNode('cardA', UiNodeType.Column);
        cardA.setProperty('fitTextScope', true);
        const cardB = harness.createNode('cardB', UiNodeType.Column);
        cardB.setProperty('fitTextScope', true);
        const fit = { maxWidth: 30, group: 'name' };
        const a1 = text(harness, 'a1', 'abc', { fitText: fit });
        const a2 = text(harness, 'a2', 'abcdefghij', { fitText: fit });
        const b1 = text(harness, 'b1', 'abc', { fitText: fit });
        const b2 = text(harness, 'b2', 'abcdefgh', { fitText: fit });
        harness.append(cardA, a1, a2);
        harness.append(cardB, b1, b2);
        harness.append(column, cardA, cardB);
        harness.layout(column, Constraints.unbounded());
        expect(resolveFont(a1).fontSize).toBe(5);
        // 'abcdefgh' is 28.8 wide at 6.
        expect(resolveFont(b1).fontSize).toBe(6);
        expect(resolveFont(b2).fontSize).toBe(6);
      });

      it('grows back when the text that shrank it leaves the group', () => {
        const harness = new LayoutHarness();
        const column = harness.createNode('column', UiNodeType.Column);
        column.setProperty('x', 'start');
        const short = text(harness, 'short', 'abc', { fitText: { maxWidth: 30, group: 'name' } });
        const long = text(harness, 'long', 'abcdefghij', { fitText: { maxWidth: 30, group: 'name' } });
        harness.append(column, short, long);
        harness.layout(column, Constraints.unbounded());
        expect(resolveFont(short).fontSize).toBe(5);
        long.setProperty('fitText', { maxWidth: 30 });
        harness.layout(column, Constraints.unbounded());
        expect(fittedFontOf(short)).toBeUndefined();
        expect(resolveFont(long).fontSize).toBe(5);
      });
    });

    describe('wrapAtMinimum', () => {
      it('shrinks on one line until it fits', () => {
        const harness = new LayoutHarness();
        const column = harness.createNode('column', UiNodeType.Column);
        column.setProperty('x', 'start');
        // On one line, 'ab cd ef' is 8 glyphs: 28.8 at 6.
        const label = text(harness, 'label', 'ab cd ef', {
          width: 30,
          fitText: { wrapAtMinimum: true, minFontSize: 5 }
        });
        harness.append(column, label);
        harness.layout(column, Constraints.unbounded());
        expect(fittedFontOf(label)).toEqual({ fontSize: 6, lineHeight: 7.199999999999999, textWrap: 'none' });
        expect(harness.box(label).height).toBeCloseTo(7.2);
        expect(paintStateOf(label).textWrap).toBe('none');
      });

      it('wraps at minFontSize when one line is still too wide, as pre-line does', () => {
        const harness = new LayoutHarness();
        const column = harness.createNode('column', UiNodeType.Column);
        column.setProperty('x', 'start');
        // At 7 one line is 46.2 wide; wrapped, 'ab cd' and 'ef gh' are two lines of 8.4.
        const label = text(harness, 'label', 'ab cd ef gh', {
          width: 30,
          fitText: { wrapAtMinimum: true, minFontSize: 7 }
        });
        harness.append(column, label);
        harness.layout(column, Constraints.unbounded());
        expect(fittedFontOf(label)?.fontSize).toBe(7);
        expect(fittedFontOf(label)?.textWrap).toBe('word');
        expect(harness.box(label).height).toBeCloseTo(16.8);
        expect(paintStateOf(label).textWrap).toBe('word');
      });
    });
  });

  describe('wrapping in a column', () => {
    it('wraps at the column width and grows in height', () => {
      const harness = new LayoutHarness();
      const column = harness.createNode('column', UiNodeType.Column);
      column.setProperty('width', 60);
      const paragraph = text(harness, 'p', 'abcd efgh ijkl');
      harness.append(column, paragraph);
      harness.layout(column, Constraints.unbounded());
      // 'abcd efgh' is 54 wide and fits; 'ijkl' goes to line two. Once
      // wrapping happened the paragraph is fit-content: the available 60.
      expect(harness.box(paragraph)).toEqual({ x: 0, y: 0, width: 60, height: 24 });
    });

    it('is fit-content wide, never narrower than its widest word', () => {
      const harness = new LayoutHarness();
      const column = harness.createNode('column', UiNodeType.Column);
      column.setProperty('width', 30);
      column.setProperty('x', 'start');
      const paragraph = text(harness, 'p', 'abcdefgh ij');
      harness.append(column, paragraph);
      harness.layout(column, Constraints.unbounded());
      expect(harness.box(paragraph)).toEqual({ x: 0, y: 0, width: 48, height: 24 });
    });

    it('wraps against a width of its own, a wider word overflowing it, rather than widening every line', () => {
      const harness = new LayoutHarness();
      const column = harness.createNode('column', UiNodeType.Column);
      column.setProperty('width', 24);
      column.setProperty('x', 'start');
      // 'abcdefgh' is 48 wide. Fit-content, the paragraph grows to it and 'ij kl' (30) shares a line;
      // at a width of 24 set on it, 'ij' and 'kl' each take one, and the word overflows the box.
      const fit = text(harness, 'fit', 'abcdefgh ij kl');
      const fixed = text(harness, 'fixed', 'abcdefgh ij kl', { width: 24 });
      harness.append(column, fit);
      harness.append(column, fixed);
      harness.layout(column, Constraints.unbounded());
      expect(harness.box(fit)).toEqual({ x: 0, y: 0, width: 48, height: 24 });
      expect(harness.box(fixed)).toEqual({ x: 0, y: 24, width: 24, height: 36 });
    });

    it('breaks a word too wide for its box between characters, with textWrap break-word or anywhere', () => {
      const harness = new LayoutHarness();
      const column = harness.createNode('column', UiNodeType.Column);
      column.setProperty('width', 24);
      column.setProperty('x', 'start');
      // 'abcdefgh' is 48 wide. In a box 24 wide, break-word breaks it after four characters: 'abcd', 'efgh'
      // (24, full), then 'ij' and 'kl' (30 together) on a line each.
      const fixed = text(harness, 'fixed', 'abcdefgh ij kl', { width: 24, textWrap: 'break-word' });
      // Fit-content, break-word grows the box to its widest word as 'word' does: nothing breaks inside.
      const fit = text(harness, 'fit', 'abcdefgh ij kl', { textWrap: 'break-word' });
      // anywhere's narrowest is one character, so the column's 24 holds it and the word breaks.
      const anywhere = text(harness, 'anywhere', 'abcdefgh ij kl', { textWrap: 'anywhere' });
      harness.append(column, fixed);
      harness.append(column, fit);
      harness.append(column, anywhere);
      harness.layout(column, Constraints.unbounded());
      expect(harness.box(fixed)).toEqual({ x: 0, y: 0, width: 24, height: 48 });
      expect(harness.box(fit)).toEqual({ x: 0, y: 48, width: 48, height: 24 });
      expect(harness.box(anywhere)).toEqual({ x: 0, y: 72, width: 24, height: 48 });
    });

    it('wraps a stretched child at the full column width', () => {
      const harness = new LayoutHarness();
      const column = harness.createNode('column', UiNodeType.Column);
      column.setProperty('width', 60);
      column.setProperty('x', 'stretch');
      const paragraph = text(harness, 'p', 'ab cd ef gh ij');
      harness.append(column, paragraph);
      harness.layout(column, Constraints.unbounded());
      // 'ab cd ef gh' is 66 wide; three words (48) fit in 60.
      expect(harness.box(paragraph)).toEqual({ x: 0, y: 0, width: 60, height: 24 });
      expect(harness.record(column).measuredHeight).toBe(24);
    });

    it('honours textWrap none, maxLines and the resulting height', () => {
      const harness = new LayoutHarness();
      const column = harness.createNode('column', UiNodeType.Column);
      column.setProperty('width', 30);
      column.setProperty('x', 'start');
      const nowrap = text(harness, 'nowrap', 'ab cd ef', { textWrap: 'none' });
      const clamped = text(harness, 'clamped', 'ab cd ef gh', { maxLines: 2, textOverflow: 'ellipsis' });
      harness.append(column, nowrap, clamped);
      harness.layout(column, Constraints.unbounded());
      expect(harness.box(nowrap)).toEqual({ x: 0, y: 0, width: 48, height: 12 });
      expect(harness.box(clamped)).toEqual({ x: 0, y: 12, width: 30, height: 24 });
    });
  });

  describe('two-pass flex in a row', () => {
    it('measures text at max-content for its flex base, then re-wraps at its final width', () => {
      const harness = new LayoutHarness();
      const row = harness.createNode('row', UiNodeType.Row);
      row.setProperty('width', 100);
      const paragraph = text(harness, 'p', 'abcd efgh ijkl');
      const fixed = leaf(harness, 'fixed', 40, 10, { flexShrink: 0 });
      harness.append(row, paragraph, fixed);
      harness.layout(row, Constraints.unbounded());
      // Base 84 + 40 overflows 100; the text shrinks to 60, where
      // 'abcd efgh' (54) fits and 'ijkl' wraps, and the row's height
      // follows the two lines.
      expect(harness.box(paragraph)).toEqual({ x: 0, y: 0, width: 60, height: 24 });
      expect(harness.box(fixed)).toEqual({ x: 60, y: 0, width: 40, height: 10 });
      expect(harness.record(row).measuredHeight).toBe(24);
    });

    it('weights shrink by max-content width, as CSS does', () => {
      const harness = new LayoutHarness();
      const row = harness.createNode('row', UiNodeType.Row);
      row.setProperty('width', 70);
      const a = text(harness, 'a', 'abcd efgh'); // 54
      const b = text(harness, 'b', 'ab cd'); // 30
      harness.append(row, a, b);
      harness.layout(row, Constraints.unbounded());
      // Deficit 14 split 54:30 → a shrinks 9, b shrinks 5.
      expect(harness.box(a).width).toBeCloseTo(45, 5);
      expect(harness.box(b).width).toBeCloseTo(25, 5);
      expect(harness.box(a).height).toBe(24);
      expect(harness.box(b).height).toBe(24);
    });

    it('lets an unshrinkable item overflow rather than clamping it', () => {
      const harness = new LayoutHarness();
      const row = harness.createNode('row', UiNodeType.Row);
      row.setProperty('width', 50);
      const wide = leaf(harness, 'wide', 120, 10, { flexShrink: 0 });
      harness.append(row, wide);
      harness.layout(row, Constraints.unbounded());
      expect(harness.box(wide).width).toBe(120);
    });

    it('re-measures a grown column so its wrapped text uses the new width', () => {
      const harness = new LayoutHarness();
      const row = harness.createNode('row', UiNodeType.Row);
      row.setProperty('width', 120);
      const column = harness.createNode('column', UiNodeType.Column);
      column.setProperty('flexGrow', 1);
      column.setProperty('x', 'stretch');
      const paragraph = text(harness, 'p', 'ab cd ef gh ij kl');
      harness.append(column, paragraph);
      harness.append(row, column);
      harness.layout(row, Constraints.unbounded());
      // 'ab cd ef gh ij kl' is 102 wide and fits the grown 120 column
      // on one line; measured at max-content it would have too.
      expect(harness.box(column)).toEqual({ x: 0, y: 0, width: 120, height: 12 });
      expect(harness.box(paragraph)).toEqual({ x: 0, y: 0, width: 120, height: 12 });
    });

    /**
     * A menu panel: rows of a label that takes the space and a shortcut
     * beside it, in a panel with no width of its own.
     *
     * `flex: 1` on the label is `flex-basis: 0`, and a panel measured
     * from the bases alone is as wide as the shortcuts. The label then
     * wraps inside a panel whose height was taken before it did, and
     * the last rows are drawn past the bottom of their own background —
     * which is what this looked like in an application.
     */
    it('shrink-wraps a panel around a flexible label instead of wrapping it', () => {
      const harness = new LayoutHarness();
      const panel = harness.createNode('panel', UiNodeType.Column);
      const rows = ['abcd efgh ij', 'kl mn'].map((words, index) => {
        const row = harness.createNode(`row${index}`, UiNodeType.Row);
        row.setProperty('gap', 10);
        const label = text(harness, `label${index}`, words, { flex: 1 });
        const shortcut = text(harness, `shortcut${index}`, 'xy');
        harness.append(row, label, shortcut);
        harness.append(panel, row);
        return row;
      });
      // Shrink-wrapped: the layout root fills bounded constraints, so
      // the panel is measured without any, as an overlay's is.
      harness.layout(panel, Constraints.unbounded());
      // The widest label is 72 wide; with the gap and the shortcut the
      // panel is 94, and every label stays on one line.
      expect(harness.record(panel).measuredWidth).toBe(94);
      expect(harness.box(rows[0])).toEqual({ x: 0, y: 0, width: 94, height: 12 });
      expect(harness.box(rows[1])).toEqual({ x: 0, y: 12, width: 94, height: 12 });
      expect(harness.record(panel).measuredHeight).toBe(24);
    });

    /**
     * The other side of the panel above: wrapping around a flexible
     * item's content is fit-content, and fit-content stops at the space
     * there is.
     *
     * A map card: a fixed-size button holding a row of a colour band
     * and a column that takes the rest, with a summary longer than the
     * card. Measured around the summary's whole line the row came out
     * wider than the button, nothing flexed, and the button — which
     * centres its content — pushed half the excess off its left edge,
     * where its clip cut the first words of every long summary.
     */
    it('shrink-wraps a row around a flexible column only as far as the space there is', () => {
      const harness = new LayoutHarness();
      const root = harness.createNode('app', UiNodeType.Box);
      root.setProperty('width', 400);
      root.setProperty('height', 200);
      const card = harness.createNode('card', UiNodeType.Button);
      card.setProperty('position', 'absolute');
      card.setProperty('left', 20);
      card.setProperty('top', 10);
      card.setProperty('width', 100);
      card.setProperty('height', 40);
      card.setProperty('overflow', 'hidden');
      const row = harness.createNode('row', UiNodeType.Row);
      const band = leaf(harness, 'band', 6, 10);
      const column = harness.createNode('column', UiNodeType.Column);
      column.setProperty('flex', 1);
      column.setProperty('minWidth', 0);
      // 114 wide on one line, wider than the 94 the column can have.
      const summary = text(harness, 'summary', 'abcd efgh ijkl mnop', { maxLines: 2, textOverflow: 'ellipsis' });
      harness.append(column, summary);
      harness.append(row, band, column);
      harness.append(card, row);
      harness.append(root, card);
      harness.layout(root, Constraints.loose(400, 200));
      // The row is the card's width and starts at its edge (centred down
      // the card, as a button centres); the column grows into what the
      // band leaves, and the summary wraps there.
      expect(harness.box(row)).toEqual({ x: 20, y: 18, width: 100, height: 24 });
      expect(harness.box(band)).toEqual({ x: 20, y: 18, width: 6, height: 10 });
      expect(harness.box(column)).toEqual({ x: 26, y: 18, width: 94, height: 24 });
      expect(harness.box(summary)).toEqual({ x: 26, y: 18, width: 94, height: 24 });
    });
  });

  describe("textOverflow: 'clip'", () => {
    /** "Wheatland" (54 wide) on one line in a 30-wide row. */
    function inNarrowRow(props: Record<string, unknown>) {
      const harness = new LayoutHarness();
      const root = harness.createNode('app', UiNodeType.Column);
      const row = harness.createNode('row', UiNodeType.Row);
      row.setProperty('width', 30);
      const brand = text(harness, 'brand', 'Wheatland', { textWrap: 'none', ...props });
      harness.append(row, brand);
      harness.append(root, row);
      harness.layout(root, Constraints.loose(300, 200));
      return harness.record(brand);
    }

    it('cuts the text at its box, which shrinks to its line, as a CSS item that hides its overflow', () => {
      expect(inNarrowRow({ textOverflow: 'clip' })).toMatchObject({ width: 30, clips: true });
    });

    it('lets text without it run on past its box at its longest word', () => {
      expect(inNarrowRow({})).toMatchObject({ width: 54, clips: false });
    });
  });

  describe('baseline alignment', () => {
    it('aligns first baselines of different font sizes', () => {
      const harness = new LayoutHarness();
      const row = harness.createNode('row', UiNodeType.Row);
      row.setProperty('y', 'baseline');
      const small = text(harness, 'small', 'ab');
      const large = text(harness, 'large', 'cd');
      large.setProperty('fontSize', 20);
      harness.append(row, small, large);
      harness.layout(row, Constraints.unbounded());
      // Baselines: small 9, large 18 → small sits 9px lower.
      expect(harness.box(small)).toEqual({ x: 0, y: 9, width: 12, height: 12 });
      expect(harness.box(large)).toEqual({ x: 12, y: 0, width: 24, height: 24 });
      expect(harness.record(row).measuredHeight).toBe(24);
    });

    it('includes padding and margin in an item baseline', () => {
      const harness = new LayoutHarness();
      const row = harness.createNode('row', UiNodeType.Row);
      row.setProperty('y', 'baseline');
      const padded = text(harness, 'padded', 'ab', { paddingTop: 10 });
      const margined = text(harness, 'margined', 'cd', { marginTop: 4 });
      harness.append(row, padded, margined);
      harness.layout(row, Constraints.unbounded());
      // padded baseline 19 from its top; margined 13 from its margin top.
      expect(harness.box(padded).y).toBe(0);
      expect(harness.box(margined).y).toBe(10);
      expect(harness.record(row).measuredHeight).toBe(22);
    });

    it('takes the baseline a box without text declares', () => {
      const harness = new LayoutHarness();
      const row = harness.createNode('row', UiNodeType.Row);
      row.setProperty('y', 'baseline');
      // Math as a painter sets it: 50 high, its line of text 30 down, where a fraction's bar is.
      const math = leaf(harness, 'math', 80, 50);
      math.setProperty('baseline', 30);
      const unit = text(harness, 'unit', 'ab');
      harness.append(row, math, unit);
      harness.layout(row, Constraints.unbounded());
      expect(harness.box(math).y).toBe(0);
      // The text's baseline, 9 below its top, on the math's: 30.
      expect(harness.box(unit).y).toBe(21);
    });

    it('synthesises a baseline from the bottom of a box without text', () => {
      const harness = new LayoutHarness();
      const row = harness.createNode('row', UiNodeType.Row);
      row.setProperty('y', 'baseline');
      const box = leaf(harness, 'box', 20, 30);
      const label = text(harness, 'label', 'ab');
      harness.append(row, box, label);
      harness.layout(row, Constraints.unbounded());
      expect(harness.box(box).y).toBe(0);
      expect(harness.box(label).y).toBe(21);
    });

    it('takes a container baseline from its first child', () => {
      const harness = new LayoutHarness();
      const row = harness.createNode('row', UiNodeType.Row);
      row.setProperty('y', 'baseline');
      const column = harness.createNode('column', UiNodeType.Column);
      const big = text(harness, 'big', 'ab');
      big.setProperty('fontSize', 20);
      const small = text(harness, 'small', 'cd');
      harness.append(column, big, small);
      const label = text(harness, 'label', 'ef');
      harness.append(row, column, label);
      harness.layout(row, Constraints.unbounded());
      expect(harness.box(column).y).toBe(0);
      expect(harness.box(label).y).toBe(9);
    });

    it('treats baseline as start in a column', () => {
      const harness = new LayoutHarness();
      const column = harness.createNode('column', UiNodeType.Column);
      column.setProperty('x', 'baseline');
      const label = text(harness, 'label', 'ab');
      harness.append(column, label);
      harness.layout(column, Constraints.loose(100, 100));
      expect(harness.box(label).x).toBe(0);
    });
  });

  describe('leaves include their padding', () => {
    it('sizes a button as its text plus padding', () => {
      const harness = new LayoutHarness();
      const button = harness.createNode('button', UiNodeType.Button);
      button.setProperty('text', 'Save');
      button.setProperty('fontSize', 10);
      button.setProperty('padding', 8);
      harness.layout(button);
      expect(harness.record(button).measuredWidth).toBe(24 + 16);
      expect(harness.record(button).measuredHeight).toBe(12 + 16);
      expect(harness.record(button).baseline).toBe(8 + 9);
    });

    it('sizes an empty box as its padding', () => {
      const harness = new LayoutHarness();
      const box = harness.createNode('box', UiNodeType.Box);
      box.setProperty('padding', 6);
      harness.layout(box);
      expect(harness.record(box).measuredWidth).toBe(12);
      expect(harness.record(box).measuredHeight).toBe(12);
    });

    it('wraps text inside its padding', () => {
      const harness = new LayoutHarness();
      const column = harness.createNode('column', UiNodeType.Column);
      column.setProperty('width', 64);
      const padded = text(harness, 'padded', 'abcd efgh ijkl', { padding: 5 });
      harness.append(column, padded);
      harness.layout(column, Constraints.unbounded());
      // 54 available inside the padding: 'abcd efgh' fits, 'ijkl' wraps.
      expect(harness.box(padded)).toEqual({ x: 0, y: 0, width: 64, height: 34 });
    });
  });

  describe('an editable is a field, not a label', () => {
    function field(harness: LayoutHarness, id: string, value: string): UiNode {
      const node = harness.createNode(id, UiNodeType.EditableText);
      node.setProperty('value', value);
      node.setProperty('fontSize', 10);
      node.setProperty('textWrap', 'none');
      node.setProperty('flex', 1);
      return node;
    }

    /** A row of a fixed sidebar and a flexible pane holding the field. */
    function pane(harness: LayoutHarness, child: UiNode): UiNode {
      const row = harness.createNode('row', UiNodeType.Row);
      const sidebar = harness.createNode('sidebar', UiNodeType.Box);
      sidebar.setProperty('width', 100);
      const editor = harness.createNode('editor', UiNodeType.Column);
      editor.setProperty('flex', 1);
      harness.append(editor, child);
      harness.append(row, sidebar, editor);
      harness.layout(row, Constraints.tight(200, 50));
      return sidebar;
    }

    it("does not pass an unwrapped field's line on to its parent as a minimum", () => {
      const harness = new LayoutHarness();
      const sidebar = pane(harness, field(harness, 'title', 'a title far wider than the pane it sits in'));
      expect(harness.record(harness.graph.requireNode('editor')).minContentWidth).toBe(0);
      expect(harness.box(sidebar).width).toBe(100);
    });

    it('keeps its whole line as scrollable content, clipped to the box', () => {
      const harness = new LayoutHarness();
      // Ten 6px glyphs in a 30px field: 60 of content behind a 30 window.
      const title = field(harness, 'title', 'abcdefghij');
      title.setProperty('width', 30);
      title.setProperty('scrollX', 1000);
      harness.layout(title, Constraints.tight(30, 20));
      const record = harness.record(title);
      expect(record.clips).toBe(true);
      expect(record.contentWidth).toBe(60);
      // Clamped to the line plus the caret's own width, so a caret at
      // the end of the text is the last pixel inside the box.
      expect(record.scrollX).toBe(31);
    });

    it('still passes an unwrapped label on, which is what makes the field different', () => {
      const harness = new LayoutHarness();
      const label = text(harness, 'title', 'a title far wider than the pane it sits in', {
        textWrap: 'none',
        flex: 1
      });
      const sidebar = pane(harness, label);
      expect(harness.box(sidebar).width).toBeLessThan(100);
    });
  });

  it('records intrinsic widths on the text record', () => {
    const harness = new LayoutHarness();
    const paragraph = text(harness, 'p', 'ab cdef g');
    harness.layout(paragraph, Constraints.loose(30, 100));
    expect(harness.record(paragraph).maxContentWidth).toBe(54);
    expect(harness.record(paragraph).minContentWidth).toBe(24);
  });
});

import { describe, expect, it } from 'vitest';

import { UiNodeType } from '../graph/UiNodeType';
import type { UiNode } from '../graph/UiNode';
import { EditableLayout } from '../editing/EditableLayout';
import { editorFor } from '../editing/UiEditable';
import { paragraphGeometry, selectionRectsIn, offsetAtPointIn } from '../selection/TextSelectionGeometry';
import { createPaintState, resolvePaintState } from './PaintState';
import { RenderHarness, callsOf } from './RenderTestUtils';
import { layoutTextLines, textRunBackgrounds, textRunDecorations, type PlacedTextRun } from './TextRenderer';
import { buildRenderList, textRuns } from './webgpu/WebGPURenderData';

/**
 * Bidirectional text, end to end: what both renderers draw, and where
 * the caret, a click and a selection land on it.
 *
 * The harness measures 0.6em a glyph; at 10px every character is 6px
 * wide, so every x here is a count of characters times six.
 */
const G = 6;

/** The Glosswright segment the spike found drawn wrong: a Latin phrase cut by tag chips, inside Hebrew. */
const segment = [
  { text: 'התקינו את האפליקציה Glosswright ' },
  { text: '{1}', atomic: true },
  { text: 'Pro' },
  { text: '{/1}', atomic: true },
  { text: ' ב-macOS 15 ומעלה.' }
];

function scene(h: RenderHarness, type: UiNodeType, props: Record<string, unknown>): { root: UiNode; node: UiNode } {
  const root = h.createNode('page', UiNodeType.Column);
  root.setProperty('x', 'start');
  const node = h.createNode('paragraph', type);
  node.setProperty('fontSize', 10);
  for (const [key, value] of Object.entries(props)) {
    node.setProperty(key, value);
  }
  h.append(root, node);
  h.layout(root);
  return { root, node };
}

function editableLayout(h: RenderHarness, field: UiNode): EditableLayout {
  const record = h.record(field);
  const box = { x: 0, y: 0, width: record.width, height: record.height };
  return new EditableLayout(editorFor(field), box, resolvePaintState(field, createPaintState()), h.measurer);
}

/** The pieces of a node's first line, in the order they are drawn. */
function pieces(h: RenderHarness, node: UiNode): readonly PlacedTextRun[] {
  const record = h.record(node);
  const state = resolvePaintState(node, createPaintState());
  const box = { x: 0, y: 0, width: record.width, height: record.height };
  return layoutTextLines(box, state, h.measurer)[0].runs ?? [];
}

/** Each `fillText` with the direction the canvas had when it ran. */
function drawnWithDirection(h: RenderHarness): { text: string; x: number; direction: string }[] {
  let direction = 'inherit';
  const out: { text: string; x: number; direction: string }[] = [];
  for (const call of h.context.calls) {
    if (call.name === 'set:direction') {
      direction = call.args[0] as string;
    } else if (call.name === 'fillText') {
      out.push({ text: call.args[0] as string, x: call.args[1] as number, direction });
    }
  }
  return out;
}

describe('bidirectional text', () => {
  describe('a Latin phrase cut by runs inside Hebrew', () => {
    it('reads left to right across its runs, with the Hebrew around it right to left', () => {
      const h = new RenderHarness();
      const { node } = scene(h, UiNodeType.Text, { spans: segment, textDirection: 'rtl' });
      const drawn = pieces(h, node);
      const at = (text: string): PlacedTextRun => drawn.find(piece => piece.text === text)!;
      // Gesso drew "Pro" to the left of "Glosswright" before: the runs
      // were placed from the right in logical order.
      // The space after 'Glosswright' is between two Latin stretches, so
      // it is part of the phrase.
      expect(at('Glosswright ').x).toBeLessThan(at('{1}').x);
      expect(at('{1}').x).toBeLessThan(at('Pro').x);
      expect(at('Pro').x).toBeLessThan(at('{/1}').x);
      for (const text of ['Glosswright ', '{1}', 'Pro', '{/1}', 'macOS 15']) {
        expect(at(text).rtl).toBe(false);
      }
      // The whole Latin group sits between the two Hebrew stretches:
      // the sentence's start on the right, its end on the left.
      const start = drawn.find(piece => piece.text.startsWith('התקינו'))!;
      const end = drawn.find(piece => piece.text.includes('ומעלה'))!;
      expect(start.rtl).toBe(true);
      expect(end.rtl).toBe(true);
      expect(start.x).toBeGreaterThan(at('{/1}').x);
      expect(end.x).toBeLessThan(at('Glosswright ').x);
      // Abutting, left to right, with no gaps and no overlaps.
      for (let k = 1; k < drawn.length; k++) {
        expect(drawn[k].x).toBeCloseTo(drawn[k - 1].x + drawn[k - 1].width, 9);
      }
    });

    it('is drawn by Canvas2D piece by piece, each in its own direction', () => {
      const h = new RenderHarness();
      const { root } = scene(h, UiNodeType.Text, { spans: segment, textDirection: 'rtl' });
      h.render(root);
      const drawn = drawnWithDirection(h);
      const glosswright = drawn.find(call => call.text === 'Glosswright ')!;
      const pro = drawn.find(call => call.text === 'Pro')!;
      expect(glosswright.direction).toBe('ltr');
      expect(pro.direction).toBe('ltr');
      expect(glosswright.x).toBeLessThan(pro.x);
      expect(drawn.find(call => call.text.startsWith('התקינו'))!.direction).toBe('rtl');
    });

    it('is drawn by WebGPU in the same pieces at the same x', () => {
      const h = new RenderHarness();
      const { root, node } = scene(h, UiNodeType.Text, { spans: segment, textDirection: 'rtl' });
      const list = buildRenderList(root, h.engine, h.measurer, 800, 600, 1, 0);
      const runs = textRuns(list);
      const expected = pieces(h, node);
      expect(runs.map(run => run.text)).toEqual(expected.map(piece => piece.text));
      runs.forEach((run, k) => expect(run.x).toBeCloseTo(expected[k].x, 9));
    });

    it('paints a run’s background on the pieces it was cut into', () => {
      const h = new RenderHarness();
      const highlighted = [{ text: 'אבג ' }, { text: 'Model X', backgroundColor: '#ff0' }, { text: '572 דהו' }];
      const { node } = scene(h, UiNodeType.Text, { spans: highlighted, textDirection: 'rtl' });
      const record = h.record(node);
      const state = resolvePaintState(node, createPaintState());
      const lines = layoutTextLines({ x: 0, y: 0, width: record.width, height: record.height }, state, h.measurer);
      const backgrounds = textRunBackgrounds(lines, state);
      const model = lines[0].runs!.find(piece => piece.text === 'Model X')!;
      expect(backgrounds).toHaveLength(1);
      expect(backgrounds[0].x).toBeCloseTo(model.x, 9);
      expect(backgrounds[0].width).toBeCloseTo(7 * G, 9);
      // 'Model X' and '572' are one left-to-right stretch: the number
      // follows the highlighted run on its right.
      expect(lines[0].runs!.find(piece => piece.text === '572')!.x).toBeCloseTo(model.x + 7 * G, 9);
    });
  });

  describe('run styling on the pieces a run is cut into', () => {
    /** A chip whose braces resolve right to left and whose digit left to right: three pieces of one run. */
    const chipped = (chip: Record<string, unknown>) => [{ text: 'שלום ' }, { text: '{1}', ...chip }, { text: 'עולם' }];

    function lines(h: RenderHarness, node: UiNode) {
      const record = h.record(node);
      const state = resolvePaintState(node, createPaintState());
      return {
        state,
        placed: layoutTextLines({ x: 0, y: 0, width: record.width, height: record.height }, state, h.measurer)
      };
    }

    it('draws a chip cut into pieces as one rounded shape over all of them', () => {
      const h = new RenderHarness();
      const { node } = scene(h, UiNodeType.Text, {
        spans: chipped({ atomic: true, backgroundColor: '#dde', backgroundRadius: 4, backgroundPadding: { x: 2 } }),
        textDirection: 'rtl'
      });
      const { state, placed } = lines(h, node);
      const chipPieces = placed[0].runs!.filter(piece => piece.span === 1);
      expect(chipPieces.map(piece => [piece.text, piece.rtl])).toEqual([
        ['}', true],
        ['1', false],
        ['{', true]
      ]);
      const backgrounds = textRunBackgrounds(placed, state);
      expect(backgrounds).toHaveLength(1);
      expect(backgrounds[0].x).toBeCloseTo(chipPieces[0].x - 2, 9);
      expect(backgrounds[0].width).toBeCloseTo(3 * G + 4, 9);
      expect(backgrounds[0].radius).toBe(4);
    });

    it('underlines every piece of a wavy run, and only those', () => {
      const h = new RenderHarness();
      const { node } = scene(h, UiNodeType.Text, {
        spans: [
          { text: 'אבג ' },
          { text: 'Model X', textDecoration: 'underline', textDecorationStyle: 'wavy', textDecorationColor: '#f00' },
          { text: '572 דהו' }
        ],
        textDirection: 'rtl'
      });
      const { state, placed } = lines(h, node);
      const model = placed[0].runs!.find(piece => piece.text === 'Model X')!;
      const rects = textRunDecorations(placed, state);
      expect(rects.length).toBeGreaterThan(0);
      for (const rect of rects) {
        // Wavy strokes are short segments, turned; each one sits over
        // the underlined run, wherever its piece landed.
        expect(rect.x).toBeGreaterThanOrEqual(model.x - 1);
        expect(rect.x + rect.width).toBeLessThanOrEqual(model.x + model.width + 1);
      }
    });
  });

  describe('a number and a product code inside Arabic', () => {
    const text = 'رقم الطلب 1024 للمنتج ABC-12';

    it('keeps each left to right, in the order an Arabic reader reads them', () => {
      const h = new RenderHarness();
      const { root, node } = scene(h, UiNodeType.Text, { text, textDirection: 'rtl' });
      const drawn = pieces(h, node);
      expect(drawn.map(piece => [piece.text, piece.rtl])).toEqual([
        ['ABC-12', false],
        [' للمنتج ', true],
        ['1024', false],
        ['رقم الطلب ', true]
      ]);
      h.render(root);
      expect(drawnWithDirection(h).map(call => [call.text, call.direction])).toEqual([
        ['ABC-12', 'ltr'],
        [' للمنتج ', 'rtl'],
        ['1024', 'ltr'],
        ['رقم الطلب ', 'rtl']
      ]);
    });
  });

  describe('plain text without runs', () => {
    // 'abc אבג def' is drawn 'abc גבא def': a b c _ ג ב א _ d e f.
    const text = 'abc אבג def';

    it('is cut where its direction changes', () => {
      const h = new RenderHarness();
      const { node } = scene(h, UiNodeType.Text, { text });
      expect(pieces(h, node).map(piece => [piece.text, piece.x, piece.rtl])).toEqual([
        ['abc ', 0, false],
        ['אבג', 4 * G, true],
        [' def', 7 * G, false]
      ]);
    });

    it('draws a line of one direction whole, as before', () => {
      const h = new RenderHarness();
      const { node, root } = scene(h, UiNodeType.Text, { text: 'שלום עולם', textDirection: 'rtl' });
      expect(pieces(h, node)).toEqual([]);
      h.render(root);
      expect(callsOf(h.context, 'fillText').map(call => call.args[0])).toEqual(['שלום עולם']);
    });

    it('puts the caret on the glyph boundary each offset is drawn at', () => {
      const h = new RenderHarness();
      const { node } = scene(h, UiNodeType.EditableText, { value: text });
      const layout = editableLayout(h, node);
      const xs = Array.from({ length: text.length + 1 }, (_, offset) => layout.caretRect(offset).x / G);
      // After 'abc ' the caret is at the space's trailing edge; after
      // each Hebrew letter at that letter's left; after the Hebrew word,
      // at its left end, which is where 'ג' ends.
      expect(xs).toEqual([0, 1, 2, 3, 4, 6, 5, 4, 8, 9, 10, 11]);
    });

    it('round-trips a click: the caret lands where it was clicked', () => {
      const h = new RenderHarness();
      const { node } = scene(h, UiNodeType.EditableText, { value: text });
      const layout = editableLayout(h, node);
      for (let offset = 0; offset <= text.length; offset++) {
        const x = layout.caretRect(offset).x;
        expect(layout.caretRect(layout.offsetAt(x, 5)).x).toBeCloseTo(x, 9);
      }
      // A click on the right half of 'א', the first Hebrew letter, is
      // before it; on its left half, after it.
      expect(layout.offsetAt(6 * G + 5, 5)).toBe(4);
      expect(layout.offsetAt(6 * G + 1, 5)).toBe(5);
    });

    it('selects across a level boundary in as many boxes as it takes', () => {
      const h = new RenderHarness();
      const { node } = scene(h, UiNodeType.EditableText, { value: text });
      const layout = editableLayout(h, node);
      // 'c', the space and 'א': the first two at 2..4, 'א' at 6..7.
      const boxes = layout.selectionBoxes({ start: 2, end: 5 });
      expect(boxes.map(box => [box.x / G, box.width / G])).toEqual([
        [2, 2],
        [6, 1]
      ]);
      // The whole Hebrew word and the spaces around it are one box.
      expect(layout.selectionBoxes({ start: 3, end: 8 }).map(box => [box.x / G, box.width / G])).toEqual([[3, 5]]);
    });
  });

  describe('a product code inside a Hebrew sentence', () => {
    // Drawn 'שדח Model X572 םגד', right-aligned in its own width.
    const text = 'דגם Model X572 חדש';

    it('puts a click near the end of the code after its last digit', () => {
      const h = new RenderHarness();
      const { node } = scene(h, UiNodeType.EditableText, { value: text, textDirection: 'rtl' });
      const layout = editableLayout(h, node);
      // ' חדש' is 0..4, 'Model X572' 4..14, 'דגם ' 14..18, in glyphs.
      expect(layout.offsetAt(14 * G - 1, 5)).toBe(14);
      expect(layout.caretRect(14).x).toBeCloseTo(14 * G, 9);
      // Between 'X' and '5'.
      expect(layout.offsetAt(11 * G + 1, 5)).toBe(11);
      expect(layout.caretRect(11).x).toBeCloseTo(11 * G, 9);
      // In the Hebrew on the right, read from the right.
      expect(layout.caretRect(1).x).toBeCloseTo(17 * G, 9);
      expect(layout.offsetAt(17 * G + 1, 5)).toBe(1);
    });

    it('round-trips every offset through its x', () => {
      const h = new RenderHarness();
      const { node } = scene(h, UiNodeType.EditableText, { value: text, textDirection: 'rtl' });
      const layout = editableLayout(h, node);
      for (let offset = 0; offset <= text.length; offset++) {
        const x = layout.caretRect(offset).x;
        expect(layout.caretRect(layout.offsetAt(x, 5)).x).toBeCloseTo(x, 9);
      }
    });

    it('selects the code as one box, and a stretch across its end as two', () => {
      const h = new RenderHarness();
      const { node } = scene(h, UiNodeType.EditableText, { value: text, textDirection: 'rtl' });
      const layout = editableLayout(h, node);
      expect(layout.selectionBoxes({ start: 4, end: 14 }).map(box => [box.x / G, box.width / G])).toEqual([[4, 10]]);
      // '572' and ' ח': the digits on the code's right end, the space and
      // 'ח' on the far left, where the sentence goes on.
      expect(layout.selectionBoxes({ start: 11, end: 16 }).map(box => [box.x / G, box.width / G])).toEqual([
        [2, 2],
        [11, 3]
      ]);
    });

    it('answers a static paragraph the same way', () => {
      const h = new RenderHarness();
      const { node } = scene(h, UiNodeType.Text, { text, textDirection: 'rtl' });
      const record = h.record(node);
      const geometry = paragraphGeometry(
        text,
        { x: 0, y: 0, width: record.width, height: record.height },
        resolvePaintState(node, createPaintState()),
        h.measurer
      );
      expect(offsetAtPointIn(geometry, 14 * G - 1, 5)).toBe(14);
      expect(selectionRectsIn(geometry, 11, 16).map(box => [box.x / G, box.width / G])).toEqual([
        [2, 2],
        [11, 3]
      ]);
    });
  });

  describe('atomic and hidden runs in right-to-left text', () => {
    it('keeps the caret at a chip’s two ends, beside the chip as it is drawn', () => {
      const h = new RenderHarness();
      const chips = [{ text: 'שלום ' }, { text: '{1}', atomic: true }, { text: 'עולם' }];
      const { node } = scene(h, UiNodeType.EditableText, { value: 'שלום {1}עולם', spans: chips, textDirection: 'rtl' });
      const layout = editableLayout(h, node);
      // Drawn 'עולם}1{ שלום' (the canvas mirrors the braces), so the
      // chip is glyphs 4..7 from the left: the caret before it is on its
      // right, after it on its left.
      expect(layout.caretRect(5).x).toBeCloseTo(7 * G, 9);
      expect(layout.caretRect(8).x).toBeCloseTo(4 * G, 9);
      // A press anywhere on the chip lands at one of its ends.
      for (let x = 4 * G + 1; x < 7 * G; x += 2) {
        expect([5, 8]).toContain(layout.offsetAt(x, 5));
      }
    });

    it('draws both ends of a hidden run at one x', () => {
      const h = new RenderHarness();
      const marked = [{ text: 'שלום ' }, { text: '**', hidden: true }, { text: 'עולם' }];
      const { node, root } = scene(h, UiNodeType.EditableText, {
        value: 'שלום **עולם',
        spans: marked,
        textDirection: 'rtl'
      });
      const layout = editableLayout(h, node);
      expect(layout.caretRect(5).x).toBeCloseTo(4 * G, 9);
      expect(layout.caretRect(7).x).toBeCloseTo(4 * G, 9);
      h.render(root);
      expect(callsOf(h.context, 'fillText').map(call => call.args[0])).toEqual(['עולם', 'שלום ']);
    });

    it('leaves hidden text out of the resolution, so it does not split what is around it', () => {
      const h = new RenderHarness();
      // A hidden Latin marker inside Hebrew would raise its neighbours'
      // neutrals to its level if it took part; hidden, the Hebrew is one
      // right-to-left stretch.
      const marked = [{ text: 'אב ' }, { text: 'x', hidden: true }, { text: ' גד' }];
      const { node } = scene(h, UiNodeType.Text, { spans: marked });
      expect(pieces(h, node).map(piece => [piece.text, piece.rtl])).toEqual([
        [' גד', true],
        ['אב ', true]
      ]);
    });
  });
});

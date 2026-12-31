import { describe, expect, it } from 'vitest';

import { UiNodeType } from '../graph/UiNodeType';
import type { UiNode } from '../graph/UiNode';
import { editorFor } from '../editing/UiEditable';
import { RenderHarness, callArgs } from './RenderTestUtils';
import { linesInBand, type TextLinePlacement } from './TextRenderer';
import { buildRenderList, textRuns } from './webgpu/WebGPURenderData';

/**
 * A long paragraph draws the lines that show and no others.
 *
 * One text node can hold a whole document, and culling works by node,
 * so before `linesInBand` every line was drawn for each keystroke: in
 * WebKitGTK about 145 ms at a thousand lines, and nine times that in a
 * scroll view, whose tiles each drew all of them.
 */
const LINES = 1000;
const LINE = 20;
const SHOWN = 600 / LINE;
/** How many lines past the edge may be drawn for their glyphs' overhang. */
const SLACK = 4;
const value = Array.from({ length: LINES }, (_, i) => `line ${i}`).join('\n');

function scene(
  h: RenderHarness,
  props: Record<string, unknown>,
  type = UiNodeType.EditableText,
  view?: Record<string, unknown>
) {
  const root = h.createNode('page', UiNodeType.Column);
  root.setProperty('x', 'start');
  const node = h.createNode('text', type);
  const content = type === UiNodeType.EditableText ? { value, multiline: true } : { text: value };
  for (const [key, held] of Object.entries({ ...content, lineHeight: LINE, flexShrink: 0, ...props })) {
    node.setProperty(key, held);
  }
  if (view === undefined) {
    h.append(root, node);
  } else {
    const scroller = h.createNode('view', UiNodeType.ScrollView);
    for (const [key, held] of Object.entries(view)) {
      scroller.setProperty(key, held);
    }
    h.append(root, scroller);
    h.append(scroller, node);
  }
  h.layout(root);
  return { root, node };
}

/** The line numbers each backend drew, in order. */
const backends = {
  Canvas2D(h: RenderHarness, root: UiNode): number[] {
    h.context.calls.length = 0;
    h.renderer.render(root, { layout: h.engine, text: h.measurer, now: 0 });
    return callArgs(h.context, 'fillText').map(args => numberOf(String(args[0])));
  },
  WebGPU(h: RenderHarness, root: UiNode): number[] {
    return textRuns(buildRenderList(root, h.engine, h.measurer, 800, 600, 1, 0)).map(run => numberOf(run.text));
  }
};

function numberOf(text: string): number {
  return Number(text.replace('line ', ''));
}

/** Asserts `drawn` is an unbroken run of lines that covers `first` to `last` and little more. */
function covers(drawn: readonly number[], first: number, last: number): void {
  expect(drawn[0]).toBeLessThanOrEqual(first);
  expect(drawn[0]).toBeGreaterThanOrEqual(Math.max(0, first - SLACK));
  expect(drawn.at(-1)).toBeGreaterThanOrEqual(last);
  expect(drawn.at(-1)).toBeLessThanOrEqual(last + SLACK);
  expect(drawn).toEqual(Array.from({ length: drawn.length }, (_, i) => drawn[0]! + i));
}

describe.each(Object.keys(backends) as (keyof typeof backends)[])('a long text in %s', backend => {
  const draw = backends[backend];

  it.each([UiNodeType.EditableText, UiNodeType.Text])('draws the lines on the surface (%s)', type => {
    const h = new RenderHarness();
    covers(draw(h, scene(h, {}, type).root), 0, SHOWN - 1);
  });

  it('draws the lines its own box shows, where the field has scrolled them', () => {
    const h = new RenderHarness();
    const { root } = scene(h, { height: 5 * LINE, scrollY: 400 * LINE });
    covers(draw(h, root), 400, 404);
  });

  it('draws the lines a scroll view shows', () => {
    const h = new RenderHarness();
    const { root } = scene(h, {}, UiNodeType.EditableText, { height: 10 * LINE, scrollY: 300 * LINE });
    covers(draw(h, root), 300, 309);
  });

  it('draws every line of a text that is turned, whose lines are not level with the surface', () => {
    const h = new RenderHarness();
    const { root } = scene(h, { transform: { rotation: Math.PI / 2 } });
    expect(draw(h, root)).toHaveLength(LINES);
  });

  it('draws highlighted text the same way', () => {
    const h = new RenderHarness();
    const { root, node } = scene(h, {});
    const model = editorFor(node);
    model.focused = true;
    model.selectAll();
    covers(draw(h, root), 0, SHOWN - 1);
    if (backend === 'Canvas2D') {
      expect(callArgs(h.context, 'fillRect').length).toBeLessThanOrEqual(SHOWN + SLACK);
    }
  });
});

it('draws what a scale brings into view, on the canvas that knows', () => {
  const h = new RenderHarness();
  const { root } = scene(h, { transform: { scaleX: 0.5, scaleY: 0.5, originX: 0, originY: 0 } });
  covers(backends.Canvas2D(h, root), 0, 2 * SHOWN - 1);
});

describe('linesInBand', () => {
  const lines = Array.from({ length: 100 }, (_, i) => ({ y: i * 10, height: 10 })) as unknown as TextLinePlacement[];
  const plain = { fontSize: 2, spans: undefined, textShadows: [] };
  const numbers = (found: readonly TextLinePlacement[]) => [found[0]!.y / 10, found.at(-1)!.y / 10];

  it('widens the band by the glyphs’ reach', () => {
    // 2px of font and 8px of spill: one line each way.
    expect(numbers(linesInBand(lines, { top: 200, height: 50 }, plain))).toEqual([19, 25]);
  });

  it('widens it further for a run in a larger font', () => {
    const spans = [{ start: 0, end: 1, text: 'A', fontSize: 32 }] as never;
    expect(numbers(linesInBand(lines, { top: 200, height: 50 }, { ...plain, spans }))).toEqual([16, 28]);
  });

  it('finds nothing in a band past either end', () => {
    expect(linesInBand(lines, { top: -500, height: 50 }, plain)).toEqual([]);
    expect(linesInBand(lines, { top: 5000, height: 50 }, plain)).toEqual([]);
  });

  it('keeps every line where what shows is unknown, and where shadows reach further', () => {
    const shadow = { offsetX: 0, offsetY: 400, blurRadius: 0, color: { r: 0, g: 0, b: 0, a: 1 } };
    expect(linesInBand(lines, null, plain)).toBe(lines);
    expect(linesInBand(lines, { top: 0, height: 10 }, { ...plain, textShadows: [shadow] })).toBe(lines);
  });

  it('leaves out the lines of a short text that do not reach the band', () => {
    // A paragraph of ten lines lies across several tiles of a scrolled view: each drew all ten.
    const few = lines.slice(0, 10);
    expect(numbers(linesInBand(few, { top: 40, height: 10 }, plain))).toEqual([3, 5]);
    expect(linesInBand(few, { top: 500, height: 10 }, plain)).toEqual([]);
    expect(linesInBand(few, { top: 0, height: 100 }, plain)).toBe(few);
  });

  it('asks each line of a short text by its own box, whatever its height', () => {
    const uneven = [
      { y: 0, height: 10 },
      { y: 10, height: 60 },
      { y: 70, height: 10 },
      { y: 80, height: 10 }
    ] as unknown as TextLinePlacement[];
    // The tall second line reaches a band the first line's height would put three lines down.
    expect(linesInBand(uneven, { top: 45, height: 5 }, plain)).toEqual([uneven[1]]);
  });
});

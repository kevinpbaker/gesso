import { describe, expect, it } from 'vitest';

import { defaultTypography } from '../environment/UiTypography';
import { UiGraph } from '../graph/UiGraph';
import type { UiNode } from '../graph/UiNode';
import { UiNodeType } from '../graph/UiNodeType';
import { LayoutEngine } from '../layout/LayoutEngine';
import { Constraints } from '../layout/LayoutTypes';
import { CharacterCountTextMeasurer } from '../layout/TextMeasurer';
import { createPaintState, resolvePaintState } from '../rendering/PaintState';
import { resolveFont, resolveFontInto } from './UiTextFont';
import { resolvedSpansOf } from './UiTextStyle';

/**
 * Layout and paint must agree on the font, or text is measured in one
 * line box and drawn in another. The keypad digits in the sign-in
 * example sat 5px high because paint inherited the default style's
 * 16.8px line height while layout used 22 × 1.2.
 */
describe('resolveFont', () => {
  function tree(parentProps: Record<string, unknown>, textProps: Record<string, unknown>) {
    const graph = new UiGraph();
    const parent = graph.createNode('parent', UiNodeType.Column);
    for (const [name, value] of Object.entries(parentProps)) {
      parent.setProperty(name, value);
    }
    graph.appendChild(graph.root, parent);
    const text = graph.createNode('text', UiNodeType.Text);
    text.setProperty('text', 'Hello');
    for (const [name, value] of Object.entries(textProps)) {
      text.setProperty(name, value);
    }
    graph.appendChild(parent, text);
    parent.environment = graph.buildNodeEnvironment(parent);
    text.environment = graph.buildNodeEnvironment(text);
    return { graph, parent, text };
  }

  it('gives a node with its own font size a normal line height for that size', () => {
    const { text } = tree({}, { fontSize: 22 });
    const font = resolveFont(text);
    expect(font.fontSize).toBe(22);
    expect(font.lineHeight).toBeCloseTo(26.4);
    // Small text is the mirror case: 16.8 would have drawn it low.
    expect(resolveFont(tree({}, { fontSize: 12 }).text).lineHeight).toBeCloseTo(14.4);
  });

  it('takes an inherited text style whole: its size and its line height together', () => {
    const { text } = tree({ textStyle: defaultTypography.headline }, {});
    const font = resolveFont(text);
    expect(font.fontSize).toBe(defaultTypography.headline.fontSize);
    expect(font.lineHeight).toBe(defaultTypography.headline.lineHeight);
    expect(font.fontWeight).toBe(defaultTypography.headline.fontWeight);
  });

  it('lets an explicit lineHeight win over both', () => {
    expect(resolveFont(tree({}, { fontSize: 22, lineHeight: 22 }).text).lineHeight).toBe(22);
    expect(resolveFont(tree({ textStyle: defaultTypography.headline }, { lineHeight: 40 }).text).lineHeight).toBe(40);
  });

  it('takes word spacing from the text itself, not from the text style around it', () => {
    const { text } = tree({}, { wordSpacing: 2 });
    expect(resolveFont(text).wordSpacing).toBe(2);
    const { text: plain } = tree({ wordSpacing: 2 }, {});
    expect(resolveFont(plain).wordSpacing).toBe(0);
  });

  it('uses the default style when nothing is set', () => {
    const font = resolveFont(tree({}, {}).text);
    expect(font.fontSize).toBe(14);
    expect(font.lineHeight).toBe(20);
    expect(font.fontFamily).toBe('system-ui, sans-serif');
  });

  it('measures and paints a text node with the same line box', () => {
    const { parent, text } = tree({ textStyle: defaultTypography.headline }, { fontSize: 22 });
    const engine = new LayoutEngine(new CharacterCountTextMeasurer());
    engine.layout(parent as UiNode, Constraints.loose(400, 400));
    const laidOutHeight = engine.recordFor(text)!.height;
    const painted = resolvePaintState(text, createPaintState());
    expect(laidOutHeight).toBeCloseTo(painted.lineHeight);
    expect(painted.lineHeight).toBeCloseTo(26.4);
    expect(painted.fontFamily).toBe(defaultTypography.headline.fontFamily);
  });

  /**
   * Paint resolves into the scratch it already owns rather than into a
   * record it allocates per node per frame, so the two entry points
   * have to fill the same fields the same way.
   */
  it('writes the same font into a caller-owned target', () => {
    const { text } = tree({ textStyle: defaultTypography.headline }, { fontSize: 22, letterSpacing: 1.5 });
    const target = {
      fontSize: 0,
      fontFamily: '',
      fontWeight: '' as string | number,
      lineHeight: 0,
      letterSpacing: 0,
      fontStyle: '',
      fontStretch: '',
      fontVariant: '',
      fontVariantNumeric: '',
      fontKerning: '',
      lang: '',
      wordSpacing: 0,
      tabSize: 0,
      hyphens: 'manual' as const
    };
    resolveFontInto(text, target);
    expect(target).toEqual({ ...resolveFont(text) });
  });

  it('takes tabular figures from the node, its parent or a text style, for layout and paint alike', () => {
    expect(resolveFont(tree({}, {}).text).fontVariantNumeric).toBe('normal');
    expect(resolveFont(tree({}, { fontVariantNumeric: 'tabular-nums' }).text).fontVariantNumeric).toBe('tabular-nums');
    expect(resolveFont(tree({ fontVariantNumeric: 'tabular-nums' }, {}).text).fontVariantNumeric).toBe('tabular-nums');
    const styled = tree({ textStyle: { ...defaultTypography.body, fontVariantNumeric: 'tabular-nums' } }, {}).text;
    expect(resolveFont(styled).fontVariantNumeric).toBe('tabular-nums');
    expect(resolvePaintState(styled, createPaintState()).fontVariantNumeric).toBe('tabular-nums');
  });
});

describe('text scale', () => {
  function tree(parentProps: Record<string, unknown>, textProps: Record<string, unknown>) {
    const graph = new UiGraph();
    const parent = graph.createNode('parent', UiNodeType.Column);
    for (const [name, value] of Object.entries(parentProps)) {
      parent.setProperty(name, value);
    }
    graph.appendChild(graph.root, parent);
    const text = graph.createNode('text', UiNodeType.Text);
    text.setProperty('text', 'Hello');
    for (const [name, value] of Object.entries(textProps)) {
      text.setProperty(name, value);
    }
    graph.appendChild(parent, text);
    parent.environment = graph.buildNodeEnvironment(parent);
    text.environment = graph.buildNodeEnvironment(text);
    return text;
  }

  it('draws every size, line height and letter spacing that many times larger', () => {
    const font = resolveFont(tree({ textScale: 1.25 }, { fontSize: 16, lineHeight: 20, letterSpacing: 2 }));
    expect(font.fontSize).toBe(20);
    expect(font.lineHeight).toBe(25);
    expect(font.letterSpacing).toBe(2.5);
  });

  it('scales a size inherited from a text style, and the line height that comes with it', () => {
    const plain = resolveFont(tree({ textStyle: defaultTypography.headline }, {}));
    const scaled = resolveFont(tree({ textStyle: defaultTypography.headline, textScale: 1.5 }, {}));
    expect(scaled.fontSize).toBeCloseTo(plain.fontSize * 1.5);
    expect(scaled.lineHeight).toBeCloseTo(plain.lineHeight * 1.5);
  });

  it('keeps written sizes under a subtree that provides 1', () => {
    const graph = new UiGraph();
    const outer = graph.createNode('outer', UiNodeType.Column);
    outer.setProperty('textScale', 2);
    graph.appendChild(graph.root, outer);
    const inner = graph.createNode('inner', UiNodeType.Column);
    inner.setProperty('textScale', 1);
    graph.appendChild(outer, inner);
    const text = graph.createNode('text', UiNodeType.Text);
    text.setProperty('fontSize', 12);
    graph.appendChild(inner, text);
    outer.environment = graph.buildNodeEnvironment(outer);
    inner.environment = graph.buildNodeEnvironment(inner);
    text.environment = graph.buildNodeEnvironment(text);
    expect(resolveFont(text).fontSize).toBe(12);
  });

  it("scales a paragraph's runs with it", () => {
    const text = tree({ textScale: 2 }, {});
    text.setProperty('spans', [{ text: 'big ', fontSize: 20 }, { text: 'plain' }]);
    const runs = resolvedSpansOf(text);
    expect(runs[0]!.fontSize).toBe(40);
    expect(runs[1]!.fontSize).toBeUndefined();
  });
});

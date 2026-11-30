import { describe, expect, it } from 'vitest';

import { UiGraph } from '../graph/UiGraph';
import { UiNodeType } from '../graph/UiNodeType';
import { DirtyFlags } from '../graph/DirtyFlags';
import { resolveFont } from './UiTextFont';
import { resolveProperty } from './UiPropertyResolver';
import { UiProperties } from './UiProperty';
import { CanvasTextMeasurer } from '../rendering/canvas2d/CanvasTextMeasurer';
import { RecordingCanvasContext } from '../rendering/RenderTestUtils';
import { createPaintState } from '../rendering/PaintState';
import { drawText } from '../rendering/TextRenderer';
import { CharacterCountTextMeasurer } from '../layout/TextMeasurer';
import { WebGPUGlyphAtlas } from '../rendering/webgpu/WebGPUGlyphAtlas';
import { buildSemanticsTree } from '../semantics/UiSemanticsTree';
import { InputTestHarness } from '../input/UiInputTestUtils';

/**
 * `lang`: the language text is in, inherited like the other text
 * fields, and handed to everything that reads text by language — the
 * canvas, the glyph atlas, the platform's hidden field and the
 * semantics mirror.
 */
describe('lang', () => {
  function tree() {
    const graph = new UiGraph();
    const section = graph.createNode('section', UiNodeType.Column);
    section.setProperty('lang', 'ja');
    graph.appendChild(graph.root, section);
    const text = graph.createNode('text', UiNodeType.Text);
    text.setProperty('text', '直角');
    graph.appendChild(section, text);
    return { graph, section, text };
  }

  it('is inherited, and absent where nothing sets it', () => {
    const { graph, text } = tree();
    expect(resolveProperty(text, UiProperties.lang)).toBe('ja');
    expect(resolveFont(text).lang).toBe('ja');
    const plain = graph.createNode('plain', UiNodeType.Text);
    graph.appendChild(graph.root, plain);
    expect(resolveProperty(plain, UiProperties.lang)).toBeUndefined();
    expect(resolveFont(plain).lang).toBe('');
  });

  it('lets a nearer node say another language', () => {
    const { graph, section } = tree();
    const quote = graph.createNode('quote', UiNodeType.Text);
    quote.setProperty('lang', 'zh-Hans');
    graph.appendChild(section, quote);
    expect(resolveFont(quote).lang).toBe('zh-Hans');
  });

  it('re-lays out and re-describes the text below when an ancestor changes it', () => {
    const { graph, section, text } = tree();
    graph.clearDirty(text);
    section.setProperty('lang', 'zh-Hans');
    graph.propagateEnvironment(section);
    expect(text.dirtyFlags & DirtyFlags.Layout).toBe(DirtyFlags.Layout);
    expect(text.dirtyFlags & DirtyFlags.Semantics).toBe(DirtyFlags.Semantics);
    expect(resolveFont(text).lang).toBe('zh-Hans');
  });

  it('sets the canvas language for measuring and drawing, and the page’s where there is none', () => {
    const ctx = new RecordingCanvasContext();
    const measurer = new CanvasTextMeasurer(ctx);
    measurer.measure({ text: '直', fontSize: 14, lang: 'ja' });
    expect((ctx as { lang?: string }).lang).toBe('ja');
    measurer.measure({ text: '直', fontSize: 14 });
    expect((ctx as { lang?: string }).lang).toBe('inherit');

    drawText(
      ctx,
      { x: 0, y: 0, width: 100, height: 20 },
      { ...createPaintState(), text: '直', lang: 'zh-Hans' },
      new CharacterCountTextMeasurer()
    );
    expect((ctx as { lang?: string }).lang).toBe('zh-Hans');
  });

  it('measures the same text in two languages apart, since the glyphs may differ', () => {
    const ctx = new RecordingCanvasContext();
    const measurer = new CanvasTextMeasurer(ctx);
    const count = () => ctx.calls.filter(call => call.name === 'measureText').length;
    measurer.measureRunWidth('直', { text: '直', fontSize: 14, lang: 'ja' });
    const once = count();
    measurer.measureRunWidth('直', { text: '直', fontSize: 14, lang: 'ja' });
    expect(count()).toBe(once);
    measurer.measureRunWidth('直', { text: '直', fontSize: 14, lang: 'zh-Hans' });
    expect(count()).toBe(once + 1);
  });

  it('keys the WebGPU glyph atlas by language, and rasterises each cell in its own', () => {
    const atlas = new WebGPUGlyphAtlas({ pageSize: 64, maxPages: 2 });
    const ja = atlas.styleFor('normal 10px sans-serif', '#000', 10, 1, false, 'ja');
    const zh = atlas.styleFor('normal 10px sans-serif', '#000', 10, 1, false, 'zh-Hans');
    expect(ja).not.toBe(zh);
    expect(atlas.styleFor('normal 10px sans-serif', '#000', 10, 1, false, 'ja')).toBe(ja);
    atlas.slotFor(ja, '直', 10, 0);
    atlas.slotFor(zh, '直', 10, 0);
    expect(atlas.takePending().map(upload => upload.lang)).toEqual(['ja', 'zh-Hans']);
  });

  it('puts the language on the semantics records below it', () => {
    const { graph, text } = tree();
    const plain = graph.createNode('plain', UiNodeType.Text);
    plain.setProperty('text', 'Plain');
    graph.appendChild(graph.root, plain);
    const records = buildSemanticsTree(graph.root);
    expect(records.get(text.id)?.lang).toBe('ja');
    expect(records.get(plain.id)?.lang).toBeUndefined();
  });

  it('hands the focused field’s language and direction to the platform', () => {
    const h = new InputTestHarness();
    // Under the graph's root, so the harness's tree has an environment to inherit through.
    h.layout.graph.appendChild(h.layout.graph.root, h.root);
    const column = h.node('column', UiNodeType.Column, { lang: 'de-CH', textDirection: 'ltr' });
    const field = h.node('field', UiNodeType.EditableText, { value: 'Grüezi', focusable: true });
    const arabic = h.node('arabic', UiNodeType.EditableText, {
      value: 'مرحبا',
      focusable: true,
      lang: 'ar',
      textDirection: 'rtl'
    });
    const plain = h.node('plain', UiNodeType.EditableText, { value: 'Hello', focusable: true });
    h.add(column, field, arabic);
    h.add(h.root, column, plain);
    h.layoutTree();
    const focus = h.createFocusManager();
    const editing = h.createEditingController(focus);

    focus.focus(field);
    expect(editing.state()).toMatchObject({ lang: 'de-CH', dir: 'ltr' });
    focus.focus(arabic);
    expect(editing.state()).toMatchObject({ lang: 'ar', dir: 'rtl' });
    focus.focus(plain);
    expect(editing.state()!.lang).toBeUndefined();
    expect(editing.state()!.dir).toBe('ltr');
  });
});

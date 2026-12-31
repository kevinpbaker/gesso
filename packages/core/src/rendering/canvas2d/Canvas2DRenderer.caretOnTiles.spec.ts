import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { editorFor } from '../../editing/UiEditable';
import { DirtyFlags } from '../../graph/DirtyFlags';
import { UiGraph } from '../../graph/UiGraph';
import { UiNodeType } from '../../graph/UiNodeType';
import type { UiNode } from '../../graph/UiNode';
import { LayoutEngine } from '../../layout/LayoutEngine';
import { Constraints } from '../../layout/LayoutTypes';
import { CharacterCountTextMeasurer } from '../../layout/TextMeasurer';
import { UiFrame } from '../../scheduler/UiFrame';
import { FakeCanvasHost, RecordingCanvasContext } from '../RenderTestUtils';
import { Canvas2DRenderer } from './Canvas2DRenderer';
import { CanvasSurface } from './CanvasSurface';

const LINE = 20;
const LINES = 12;
const PARAGRAPHS = 8;
/** How long a view's content rests before its floor is painted again: the renderer's `FLOOR_QUIET_MS`. */
const FLOOR_QUIET_MS = 300;

/**
 * A caret that blinks in a view the page scrolls. The view's content is
 * kept as tiles, and the blink marks its field for painting: the whole
 * paragraph was painted again on every tile under it, twice a second,
 * and a floor tile whole after each (Story Map's Manuscript,
 * 2026-12-30: a blink in a paragraph of a long story drew 164 lines of
 * text and sent twelve bitmaps).
 */
describe('a caret that blinks in a view kept as tiles', () => {
  let graph: UiGraph;
  let engine: LayoutEngine;
  let renderer: Canvas2DRenderer;
  let root: UiNode;
  let paragraphs: UiNode[];
  let frameId: number;
  let clock: number;
  let canvases: RecordingCanvasContext[];
  /** The canvas each bitmap sent was taken from. */
  let taken: Map<object, { width: number; height: number }>;
  const constraints = Constraints.tight(400, 300);

  beforeEach(() => {
    canvases = [];
    taken = new Map();
    vi.stubGlobal(
      'OffscreenCanvas',
      class {
        private readonly context = new RecordingCanvasContext({ transform: true });
        constructor(
          public width: number,
          public height: number
        ) {
          Object.assign(this.context, { canvas: this, filter: 'none' });
          canvases.push(this.context);
        }
        getContext(): RecordingCanvasContext {
          return this.context;
        }
        transferToImageBitmap(): object {
          const bitmap = {};
          taken.set(bitmap, { width: this.width, height: this.height });
          return bitmap;
        }
      }
    );
    clock = 1000;
    vi.spyOn(performance, 'now').mockImplementation(() => clock);
    graph = new UiGraph();
    engine = new LayoutEngine(new CharacterCountTextMeasurer());
    graph.setNodeRemovedListener((node, parent) => engine.detachNode(node, parent));
    const surface = new CanvasSurface(new FakeCanvasHost(new RecordingCanvasContext({ transform: true })));
    surface.setLogicalSize(400, 300, 1);
    renderer = new Canvas2DRenderer({ surface, textCache: false, scrollLayers: true, liveDisplayLists: false });
    frameId = 1;
    root = graph.createNode('app', UiNodeType.Column);
    const list = graph.createNode('list', UiNodeType.ScrollView);
    list.setProperty('width', 400);
    list.setProperty('height', 300);
    list.setProperty('surface', 'list');
    const content = graph.createNode('content', UiNodeType.Column);
    content.setProperty('width', 400);
    content.setProperty('surfaceContent', true);
    paragraphs = [];
    for (let at = 0; at < PARAGRAPHS; at++) {
      const paragraph = graph.createNode(`p${at}`, UiNodeType.EditableText);
      paragraph.setProperty('value', Array.from({ length: LINES }, (_, line) => `p${at} line ${line}`).join('\n'));
      paragraph.setProperty('multiline', true);
      paragraph.setProperty('lineHeight', LINE);
      paragraph.setProperty('flexShrink', 0);
      graph.appendChild(content, paragraph);
      paragraphs.push(paragraph);
    }
    graph.appendChild(list, content);
    graph.appendChild(root, list);
    engine.layout(root, constraints);
    // The second paragraph holds the keyboard, its caret at its start: 240 down, across the tiles' first seam.
    editorFor(paragraphs[1]).focused = true;
  });

  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  function frame(): void {
    const dirty = new Map<UiNode, DirtyFlags>();
    for (const node of graph.getDirtyNodes().take()) {
      dirty.set(node, node.dirtyFlags);
      node.dirtyFlags = DirtyFlags.None;
    }
    const collected = new UiFrame(frameId++, 0, dirty);
    engine.layoutForFrame(collected, constraints, root);
    renderer.render(root, {
      layout: engine,
      text: new CharacterCountTextMeasurer(),
      now: clock,
      changes: { frame: collected, geometryVersion: engine.geometryVersion, moved: engine.takeMoves() }
    });
  }

  /** What one frame drew and sent: the lines of text, and each bitmap's kind and size. */
  function drawn(): { lines: string[]; sent: { floor: boolean; part: boolean; width: number; height: number }[] } {
    const lines = canvases.flatMap(context =>
      context.calls.filter(call => call.name === 'fillText').map(call => String(call.args[0]))
    );
    for (const context of canvases) {
      context.calls.length = 0;
    }
    const sent = (renderer.takeSurfaceUpdate!(engine)?.layers ?? [])
      .filter(layer => layer.bitmap !== undefined)
      .map(layer => ({
        floor: layer.floor === true,
        part: layer.region !== undefined,
        ...taken.get(layer.bitmap!)!
      }));
    return { lines, sent };
  }

  /** Frames until the view's tiles and its floor are all in. */
  function settle(): void {
    for (let i = 0; i < 20; i++) {
      frame();
      clock += 16;
    }
    clock += FLOOR_QUIET_MS;
    frame();
    drawn();
  }

  /** The caret's blink comes due, as `UiEditingController.blinkCaret` marks it. */
  function blink(): void {
    editorFor(paragraphs[1]).caretMarks++;
    graph.markDirty(paragraphs[1], DirtyFlags.Paint);
    clock += 530;
  }

  /** The lines of the focused paragraph among those drawn, by number, each once. */
  const ofFocused = (lines: readonly string[]): number[] =>
    [...new Set(lines.filter(line => line.startsWith('p1 ')).map(line => Number(line.slice('p1 line '.length))))].sort(
      (a, b) => a - b
    );

  it('paints the caret’s own box again, not the paragraph', () => {
    settle();
    // The first blink the tiles see is taken for any change; from the next, the field's other marks are known.
    blink();
    frame();
    drawn();
    blink();
    frame();
    const { lines, sent } = drawn();
    // The lines that reach the caret's box: the caret's own and its neighbours, of twelve.
    expect(ofFocused(lines).every(line => line <= 2)).toBe(true);
    expect(lines.some(line => /^p[2-7] /.test(line))).toBe(false);
    expect(sent.length).toBeGreaterThan(0);
    // Strips of the tiles the page holds, a caret tall and little more, none of them a tile.
    expect(sent.every(tile => tile.part && tile.height <= 2 * LINE + 8)).toBe(true);
  });

  it('paints the whole paragraph when something else of it changed on the frame of a blink', () => {
    settle();
    blink();
    frame();
    drawn();
    blink();
    paragraphs[1].setProperty('color', '#ff0000');
    graph.markDirty(paragraphs[1], DirtyFlags.Paint);
    frame();
    expect(ofFocused(drawn().lines)).toEqual(Array.from({ length: LINES }, (_, line) => line));
    // And the blink after it is the caret's alone again.
    blink();
    frame();
    expect(ofFocused(drawn().lines).every(line => line <= 2)).toBe(true);
  });

  it('paints the whole paragraph for a mark that was not the caret’s, whatever else the frame holds', () => {
    settle();
    blink();
    frame();
    drawn();
    // Marked for painting as a blink marks it, by something else: a colour written, a modifier, a hovered link.
    graph.markDirty(paragraphs[1], DirtyFlags.Paint);
    frame();
    expect(ofFocused(drawn().lines)).toEqual(Array.from({ length: LINES }, (_, line) => line));
  });

  it('draws none of the canvas for a blink, nor on the frame after it', () => {
    settle();
    blink();
    frame();
    expect(renderer.canvasDrawn).toBe(false);
    // The caret follows the clock, in content the page shows: the canvas holds no pixel of it to draw again.
    clock += 16;
    graph.markDirty(root.firstChild!.firstChild!, DirtyFlags.Semantics);
    frame();
    expect(renderer.canvasDrawn).toBe(false);
  });

  /** The frames the renderer asks for until it asks for none, the floor's among them once its content has rested: what they drew. */
  function rested(): ReturnType<typeof drawn> {
    const all: ReturnType<typeof drawn> = { lines: [], sent: [] };
    for (let due = renderer.nextRepaint(); due !== undefined; due = renderer.nextRepaint()) {
      clock = Math.max(clock + 1, due);
      graph.markDirty(root, DirtyFlags.Paint);
      frame();
      const { lines, sent } = drawn();
      all.lines.push(...lines);
      all.sent.push(...sent);
    }
    return all;
  }

  it('paints the floor under the caret again in a part, not a tile of it', () => {
    settle();
    blink();
    frame();
    drawn();
    rested();
    blink();
    frame();
    drawn();
    const { lines, sent } = rested();
    const floor = sent.filter(tile => tile.floor);
    expect(floor.length).toBeGreaterThan(0);
    // The floor is coarser than the tiles: a caret's box on it is a few pixels.
    expect(floor.every(tile => tile.part && tile.height <= LINE + 8)).toBe(true);
    expect(lines.some(line => /^p[2-7] /.test(line))).toBe(false);
    // Its pixels are two units each, so its part reaches a line further than a tile's.
    expect(ofFocused(lines).every(line => line <= 3)).toBe(true);
  });

  it('paints a floor tile again in parts where a paragraph changed, and whole where most of it did', () => {
    settle();
    paragraphs[1].setProperty('color', '#ff0000');
    graph.markDirty(paragraphs[1], DirtyFlags.Paint);
    frame();
    drawn();
    const one = rested();
    expect(one.sent.filter(tile => tile.floor).length).toBeGreaterThan(0);
    expect(one.sent.filter(tile => tile.floor).every(tile => tile.part)).toBe(true);
    // The paragraph and what reaches its box, not the six below it.
    expect(one.lines.some(line => /^p[3-7] /.test(line))).toBe(false);
    for (const paragraph of paragraphs) {
      paragraph.setProperty('color', '#0000ff');
      graph.markDirty(paragraph, DirtyFlags.Paint);
    }
    frame();
    drawn();
    const all = rested();
    expect(all.sent.filter(tile => tile.floor).some(tile => !tile.part)).toBe(true);
    expect(all.lines.some(line => line.startsWith('p7 '))).toBe(true);
  });
});

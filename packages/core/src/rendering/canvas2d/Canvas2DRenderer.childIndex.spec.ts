import { describe, expect, it } from 'vitest';

import type { LayoutEngine } from '../../layout/LayoutEngine';
import type { ChildIndex } from '../ChildIndex';
import { LIST_HEIGHT, LIST_ROW, LIST_STEPS, LIST_WIDTH, ListScene } from '../ChildIndexScene';
import type { RenderChanges } from '../RenderContext';
import { FakeCanvasHost, RecordingCanvasContext } from '../RenderTestUtils';
import { Canvas2DRenderer, type Canvas2DRendererOptions } from './Canvas2DRenderer';
import { CanvasSurface } from './CanvasSurface';

/**
 * The layout as a renderer reads it, without `flowVersion`: nothing says
 * when an index would go stale, so the renderer walks every child.
 */
function unindexed(engine: LayoutEngine): LayoutEngine {
  return new Proxy(engine, {
    get(target, key) {
      if (key === 'flowVersion') {
        return undefined;
      }
      const value: unknown = Reflect.get(target, key, target);
      return typeof value === 'function' ? (value as (...args: unknown[]) => unknown).bind(target) : value;
    }
  });
}

/** The calls a frame made, with the canvases a call names reduced to their labels. */
function serialize(context: RecordingCanvasContext): string {
  return JSON.stringify(context.calls, (_key, value: unknown) =>
    value instanceof FakeCanvasHost ? `canvas ${value.label ?? ''}` : value
  );
}

/**
 * The list scene drawn frame after frame by two Canvas2D renderers told
 * the same changes: one keeps a child index, the other reads a layout
 * without `flowVersion` and so tests every child. Every frame must make
 * the same calls, in the same order, with the same arguments.
 */
class Harness extends ListScene {
  readonly indexed: Canvas2DRenderer;
  readonly walked: Canvas2DRenderer;
  private readonly indexedContext = new RecordingCanvasContext({ transform: true });
  private readonly walkedContext = new RecordingCanvasContext({ transform: true });
  private readonly unindexedLayout: LayoutEngine;

  constructor(rows: number, options: Omit<Canvas2DRendererOptions, 'surface'>) {
    super(rows);
    this.unindexedLayout = unindexed(this.engine);
    const renderer = (context: RecordingCanvasContext): Canvas2DRenderer => {
      const surface = new CanvasSurface(new FakeCanvasHost(context));
      surface.setLogicalSize(LIST_WIDTH, LIST_HEIGHT, 2);
      return new Canvas2DRenderer({ surface, ...options });
    };
    this.indexed = renderer(this.indexedContext);
    this.walked = renderer(this.walkedContext);
  }

  get skipped(): number {
    return (this.indexed as unknown as { childIndex: ChildIndex }).childIndex.skipped;
  }

  /** One frame: laid out, then drawn by both renderers. Returns the first difference. */
  frame(reported = true): string | null {
    const collected = this.layoutFrame();
    const changes: RenderChanges | undefined = reported
      ? { frame: collected, geometryVersion: this.engine.geometryVersion }
      : undefined;
    const now = Number.MAX_SAFE_INTEGER;
    this.indexedContext.calls.length = 0;
    this.walkedContext.calls.length = 0;
    this.indexed.render(this.app, { layout: this.engine, text: this.measurer, now, changes });
    this.walked.render(this.app, { layout: this.unindexedLayout, text: this.measurer, now, changes });
    const a = serialize(this.indexedContext);
    const b = serialize(this.walkedContext);
    if (a === b) {
      return null;
    }
    let at = 0;
    while (at < a.length && a[at] === b[at]) {
      at++;
    }
    return `differs at ${at}: ${a.slice(Math.max(0, at - 80), at + 120)} against ${b.slice(Math.max(0, at - 80), at + 120)}`;
  }
}

describe('ChildIndex in a Canvas2D walk', () => {
  for (const [name, options] of [
    ['plain', { textCache: false, scrollLayers: false }],
    ['default options', {}]
  ] as const) {
    it(`${name}: makes the calls a walk of every child makes, frame after frame`, () => {
      const h = new Harness(60, options);
      expect(h.frame()).toBeNull();
      for (const [step, change] of LIST_STEPS) {
        change(h);
        expect(h.frame(), step).toBeNull();
      }
      expect(h.skipped).toBeGreaterThan(0);
    });
  }

  it('skips the rows off screen when one row is repainted', () => {
    const h = new Harness(60, { textCache: false, scrollLayers: false });
    h.frame();
    const before = h.skipped;
    h.set(h.rows[2]!, 'backgroundColor', '#f3efe8');
    expect(h.frame()).toBeNull();
    // Drawn in part, culled to row 2 and a spill each side: rows 1 to 3 can reach it.
    expect(h.skipped - before).toBe(57);
  });

  it('draws a row moved onto the screen by a transform', () => {
    const h = new Harness(60, { textCache: false, scrollLayers: false });
    h.frame();
    h.set(h.rows[30]!, 'transform', { x: 0, y: 0, translateY: -30 * LIST_ROW });
    expect(h.frame()).toBeNull();
    h.set(h.rows[31]!, 'transform', { x: 0, y: 0, translateY: -30 * LIST_ROW });
    h.set(h.rows[2]!, 'backgroundColor', '#f3efe8');
    expect(h.frame()).toBeNull();
  });

  it('uses no index on a frame that did not report its changes', () => {
    const h = new Harness(60, { textCache: false, scrollLayers: false });
    h.frame();
    const before = h.skipped;
    h.set(h.rows[2]!, 'backgroundColor', '#f3efe8');
    expect(h.frame(false)).toBeNull();
    expect(h.skipped).toBe(before);
  });
});

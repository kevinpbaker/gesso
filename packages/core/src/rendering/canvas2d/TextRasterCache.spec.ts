import { beforeEach, describe, expect, it } from 'vitest';

import type { UiNode } from '../../graph/UiNode';
import { CharacterCountTextMeasurer } from '../../layout/TextMeasurer';
import { createPaintState, type PaintState } from '../PaintState';
import { callArgs, callsOf, RecordingCanvasContext } from '../RenderTestUtils';
import type { CanvasHost } from './CanvasSurface';
import { TextRasterCache } from './TextRasterCache';

/** A recording context that keeps its transform, as a real one does: the cache places text by reading it. */
class TransformingContext extends RecordingCanvasContext {
  constructor() {
    super({ transform: true });
  }
}

interface FakeCanvas extends CanvasHost {
  readonly context: TransformingContext;
}

/**
 * The text cache, asserted as what was drawn where: glyphs drawn into a
 * kept canvas once, and copied onto the frame on every frame after that
 * until something they were drawn from changes.
 */
describe('TextRasterCache', () => {
  let canvases: FakeCanvas[];
  let cache: TextRasterCache;
  let frame: TransformingContext;
  let paint: PaintState;
  const node = {} as UiNode;
  const measurer = new CharacterCountTextMeasurer();
  const box = { x: 10, y: 20, width: 200, height: 20 };

  beforeEach(() => {
    canvases = [];
    cache = new TextRasterCache((width, height) => {
      const context = new TransformingContext();
      const canvas: FakeCanvas = {
        width,
        height,
        context,
        getContext: () => context as unknown as OffscreenCanvasRenderingContext2D
      };
      canvases.push(canvas);
      return canvas;
    });
    frame = new TransformingContext();
    paint = createPaintState();
    paint.text = 'let value = 42;';
    paint.fontSize = 14;
    paint.lineHeight = 20;
  });

  /** One frame: the frame's transform (device scale 2, scrolled to `scrollY`), and the text drawn through the cache. */
  function drawFrame(scrollY = 0, offsetX = 0): boolean {
    cache.beginFrame();
    frame.setTransform(2, 0, 0, 2, offsetX, -scrollY * 2);
    const drawn = cache.draw(frame, node, box, paint, measurer);
    cache.endFrame();
    return drawn;
  }

  const glyphsDrawn = () => canvases.reduce((count, canvas) => count + callsOf(canvas.context, 'fillText').length, 0);

  it('draws the glyphs once, and copies them on the frames after', () => {
    expect(drawFrame()).toBe(true);
    expect(glyphsDrawn()).toBe(1);
    for (let k = 0; k < 5; k++) {
      expect(drawFrame()).toBe(true);
    }
    expect(glyphsDrawn()).toBe(1);
    expect(callsOf(frame, 'drawImage')).toHaveLength(6);
    expect(callsOf(frame, 'fillText')).toHaveLength(0);
  });

  it('follows a scroll by whole device pixels without drawing again', () => {
    drawFrame(0);
    const first = callArgs(frame, 'drawImage')[0]!;
    drawFrame(7);
    const second = callArgs(frame, 'drawImage')[1]!;
    expect(glyphsDrawn()).toBe(1);
    // Seven layout pixels at a device scale of two.
    expect((first[2] as number) - (second[2] as number)).toBe(14);
  });

  it('draws again at a new fraction of a pixel, which a copy cannot reach', () => {
    drawFrame(0, 0);
    drawFrame(0, 0.5);
    expect(glyphsDrawn()).toBe(2);
  });

  it('draws again when the text changes', () => {
    drawFrame();
    paint.text = 'let value = 43;';
    drawFrame();
    expect(glyphsDrawn()).toBe(2);
  });

  it('draws again when the colour changes', () => {
    drawFrame();
    paint.textColor = { r: 1, g: 0, b: 0, a: 1 };
    drawFrame();
    expect(glyphsDrawn()).toBe(2);
  });

  it('copies text whose colour is a new object of the same colour', () => {
    // A colour resolved again each frame, from a theme that builds it.
    paint.textColor = { r: 0.2, g: 0.4, b: 0.6, a: 1 };
    drawFrame();
    paint.textColor = { r: 0.2, g: 0.4, b: 0.6, a: 1 };
    drawFrame();
    expect(glyphsDrawn()).toBe(1);
  });

  it('draws again when anything else the glyphs are drawn with changes', () => {
    // Each field compared on its own: one left out would copy text
    // drawn in a style it no longer has.
    const changes: ((paint: PaintState) => void)[] = [
      p => (p.fontSize = 15),
      p => (p.lineHeight = 22),
      p => (p.fontFamily = 'serif'),
      p => (p.fontWeight = 700),
      p => (p.fontStyle = 'italic'),
      p => (p.fontVariant = 'small-caps'),
      p => (p.fontVariantNumeric = 'tabular-nums'),
      p => (p.fontStretch = 'condensed'),
      p => (p.letterSpacing = 1),
      p => (p.fontKerning = 'none'),
      p => (p.lang = 'tr'),
      p => (p.textDecoration = 'underline'),
      p => (p.textDecorationStyle = 'wavy'),
      p => (p.textDecorationColor = { r: 0, g: 0, b: 1, a: 1 }),
      p => (p.textAlign = 'center'),
      p => (p.verticalAlign = 'middle'),
      p => (p.textWrap = 'none'),
      p => (p.maxLines = 1),
      p => (p.textOverflow = 'ellipsis'),
      p => (p.rtl = true)
    ];
    drawFrame();
    let expected = cache.stats.drawn;
    for (const change of changes) {
      change(paint);
      // Past the churn limit, which would draw it directly instead.
      for (let k = 0; k < 4; k++) {
        cache.beginFrame();
        cache.endFrame();
      }
      drawFrame();
      expected++;
      expect(cache.stats.drawn, change.toString()).toBe(expected);
    }
  });

  it('leaves text that changes on every frame to be drawn directly', () => {
    let drawnDirectly = 0;
    for (let k = 0; k < 10; k++) {
      paint.text = `frame ${k}`;
      if (!drawFrame()) drawnDirectly++;
    }
    expect(drawnDirectly).toBeGreaterThan(0);
    // Each frame drew it once, into the cache or directly, never both.
    expect(glyphsDrawn() + drawnDirectly).toBeLessThanOrEqual(10);
  });

  it('names text whose direct drawing ends, once, on the frame it ends', () => {
    // Changed on every frame until the cache gives up keeping it.
    let k = 0;
    while (drawFrame()) {
      paint.text = `frame ${k++}`;
    }
    // Frames that do not reach it: a frame drawn in part elsewhere.
    const named: number[] = [];
    for (let frame = 1; frame <= 100; frame++) {
      const leaving = cache.beginFrame();
      if (leaving.includes(node)) named.push(frame);
      cache.endFrame();
    }
    // Once, and late enough that it had a run of direct draws.
    expect(named).toHaveLength(1);
    expect(named[0]).toBeGreaterThan(10);
    // Drawn on that frame, it is copied: the cache holds it again.
    paint.text = `frame ${k}`;
    expect(drawFrame()).toBe(true);
  });

  it('names nothing for text it never drew directly', () => {
    drawFrame();
    for (let frame = 0; frame < 300; frame++) {
      expect(cache.beginFrame()).toEqual([]);
      cache.endFrame();
    }
  });

  it('names nothing for text drawn directly that it has let go of', () => {
    let k = 0;
    while (drawFrame()) {
      paint.text = `frame ${k++}`;
    }
    // A restored surface or a loaded font: the next frame is drawn whole.
    cache.dropAll();
    for (let frame = 0; frame < 100; frame++) {
      expect(cache.beginFrame()).toEqual([]);
      cache.endFrame();
    }
  });

  it('declines a context that rotates, which a copy cannot follow', () => {
    cache.beginFrame();
    frame.setTransform(0, 1, -1, 0, 0, 0);
    expect(cache.draw(frame, node, box, paint, measurer)).toBe(false);
  });

  it('lets go of text not drawn for a while', () => {
    drawFrame();
    for (let k = 0; k < 200; k++) {
      cache.beginFrame();
      cache.endFrame();
    }
    expect(canvases[0]!.width).toBe(0);
  });

  it('lets go of text whose node left the tree at the next sweep, long before it would idle out', () => {
    const parent = {} as UiNode;
    const placed = { parent } as unknown as UiNode;
    cache.beginFrame();
    frame.setTransform(2, 0, 0, 2, 0, 0);
    expect(cache.draw(frame, placed, box, paint, measurer)).toBe(true);
    cache.endFrame();
    (placed as { parent: UiNode | null }).parent = null;
    for (let k = 0; k < 30; k++) {
      cache.beginFrame();
      cache.endFrame();
    }
    expect(canvases[0]!.width).toBe(0);
  });

  it('keeps text in the tree that was drawn lately', () => {
    const placed = { parent: {} as UiNode } as unknown as UiNode;
    cache.beginFrame();
    frame.setTransform(2, 0, 0, 2, 0, 0);
    cache.draw(frame, placed, box, paint, measurer);
    cache.endFrame();
    for (let k = 0; k < 30; k++) {
      cache.beginFrame();
      cache.endFrame();
    }
    expect(canvases[0]!.width).toBeGreaterThan(0);
  });

  it('draws text a few device pixels high directly, with no canvas of its own', () => {
    cache.beginFrame();
    // 14 px text on a board zoomed out to 20%, at device scale 2: 5.6 device pixels.
    frame.setTransform(0.4, 0, 0, 0.4, 0, 0);
    expect(cache.draw(frame, node, box, paint, measurer)).toBe(false);
    cache.endFrame();
    expect(canvases).toHaveLength(0);
  });

  it('lets go of text it kept once the text is zoomed out too small to keep', () => {
    expect(drawFrame()).toBe(true);
    cache.beginFrame();
    frame.setTransform(0.4, 0, 0, 0.4, 0, 0);
    expect(cache.draw(frame, node, box, paint, measurer)).toBe(false);
    cache.endFrame();
    expect(canvases[0]!.width).toBe(0);
  });
});

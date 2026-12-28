import { beforeEach, describe, expect, it } from 'vitest';

import { UiNodeType } from '../graph/UiNodeType';
import type { UiNode } from '../graph/UiNode';
import { darkTheme, lightTheme } from '../environment/UiTheme';
import { linearGradient } from '../properties/UiGradient';
import { Constraints } from '../layout/LayoutTypes';
import { percent } from '../layout/UiLength';
import { PaintPictureCache } from './PaintPicture';
import type { PaintSurface, UiPaint, UiPath } from './PaintSurface';
import { FakePaintCanvases, RecordingPaintContext, RenderHarness } from './RenderTestUtils';

/**
 * The picture cache: what a painted node draws, when it draws it, and
 * what it costs to draw it again.
 *
 * The three questions this file exists to answer are the three the
 * design turns on. Does a painter run only when its inputs move? Does
 * a palette name follow the theme? And is the bitmap the two backends
 * are handed the same object, which is the whole of the parity claim.
 */
describe('PaintPictureCache', () => {
  let canvases: FakePaintCanvases;
  let pictures: PaintPictureCache;
  let h: RenderHarness;

  beforeEach(() => {
    canvases = new FakePaintCanvases();
    pictures = new PaintPictureCache(canvases.create);
    h = new RenderHarness();
  });

  let ids = 0;

  function paintNode(props: Record<string, unknown>): UiNode {
    const suffix = ids++;
    const root = h.createNode(`app${suffix}`, UiNodeType.Column);
    const node = h.createNode(`painted${suffix}`, UiNodeType.Paint);
    for (const [name, value] of Object.entries(props)) {
      node.setProperty(name, value);
    }
    h.append(root, node);
    h.layout(root, Constraints.tight(400, 300));
    return node;
  }

  const stroke: UiPaint = {
    draw(surface: PaintSurface, box) {
      surface.beginPath();
      surface.moveTo(0, box.height);
      surface.lineTo(box.width, 0);
      surface.strokeColor('#ff0000');
      surface.lineWidth(1 / box.scale);
      surface.stroke();
    },
    inputs: [1]
  };

  it('draws a painter into a bitmap the size of the box in device pixels', () => {
    const node = paintNode({ width: 120, height: 40, paint: stroke });
    const picture = pictures.pictureFor(node, h.record(node), 2);
    expect(picture).toBeDefined();
    expect(picture!.width).toBe(240);
    expect(picture!.height).toBe(80);
    // One transform puts the picture in physical pixels; the painter's
    // own calls stay in logical ones.
    expect(canvases.last.calls[0]).toEqual({ name: 'scale', args: [2, 2] });
    expect(canvases.last.calls.map(call => call.name)).toContain('stroke');
  });

  it('makes a picture too wide for a bitmap smaller on both sides, so it is drawn where it was painted', () => {
    // 6000 logical pixels at 2x is 12000 across, past the 8192 a side may be: capped on that side alone, it was
    // stretched back over its box, and what it drew moved right by a twentieth of its width.
    const node = paintNode({ width: 6000, height: 40, paint: stroke });
    const picture = pictures.pictureFor(node, h.record(node), 2);
    expect(picture!.width).toBe(8192);
    expect(picture!.height).toBe(Math.round(40 * 2 * (8192 / 12000)));
    expect(canvases.last.calls[0]).toEqual({ name: 'scale', args: [2 * (8192 / 12000), 2 * (8192 / 12000)] });
  });

  it('makes a picture ahead of its first draw, which then only copies it', () => {
    // A plot below the fold, made between frames: the frame it scrolls
    // into view in runs no painter.
    const node = paintNode({ width: 120, height: 40, paint: stroke });
    expect(pictures.hasPicture(node)).toBe(false);
    expect(pictures.prepare(node, h.record(node), 2, 2)).toBe(true);
    expect(pictures.hasPicture(node)).toBe(true);
    expect(pictures.stats.recorded).toBe(1);
    expect(pictures.stats.rasterized).toBe(1);

    // A context that cannot say its transform: drawn at the device scale.
    const frame = new RecordingPaintContext();
    pictures.draw(node, h.record(node), 2, frame);
    expect(pictures.stats.recorded).toBe(1);
    expect(pictures.stats.rasterized).toBe(1);
    expect(frame.calls.map(call => call.name)).toContain('drawImage');
    // Nothing to do a second time.
    expect(pictures.prepare(node, h.record(node), 2, 2)).toBe(false);
  });

  /**
   * A frame's context at `scale` device pixels to the logical one, moved by `e`, `f` device pixels: what it was
   * asked to do, and in which transform.
   */
  function deviceFrame(scale: number, e = 0, f = 0) {
    const calls: { name: string; args: unknown[] }[] = [];
    let transform = { a: scale, b: 0, c: 0, d: scale, e, f };
    const record =
      (name: string) =>
      (...args: unknown[]) => {
        calls.push({ name, args: name === 'drawImage' ? args.slice(1) : args });
      };
    const frame = {
      calls,
      getTransform: () => transform,
      setTransform: (a: number, b: number, c: number, d: number, e2: number, f2: number) => {
        calls.push({ name: 'setTransform', args: [a, b, c, d, e2, f2] });
        transform = { a, b, c, d, e: e2, f: f2 };
      },
      save: record('save'),
      restore: record('restore'),
      drawImage: record('drawImage'),
      translate: record('translate'),
      beginPath: record('beginPath'),
      rect: record('rect'),
      clip: record('clip'),
      moveTo: record('moveTo'),
      lineTo: record('lineTo'),
      stroke: record('stroke'),
      setLineDash: () => {},
      set strokeStyle(_: unknown) {},
      set lineWidth(_: unknown) {},
      set lineCap(_: unknown) {},
      set lineJoin(_: unknown) {},
      set miterLimit(_: unknown) {},
      set globalAlpha(_: unknown) {}
    };
    return frame;
  }

  // Chrome draws a picture at a fraction of a pixel on whole device pixels, each edge on its nearest
  // (PixelSnap.picture.conformance.spec.ts). Drawn where layout put it, DigitalMenus' calendar icon at
  // y 575.5 was blended across two rows.
  it('draws its picture on whole device pixels, each edge on its nearest, as Chrome draws an img', () => {
    const node = paintNode({ width: 20, height: 20, paint: stroke, position: 'absolute', left: 20, top: 40.5 });
    const one = deviceFrame(1);
    pictures.draw(node, h.record(node), 1, one as unknown as Parameters<PaintPictureCache['draw']>[3]);
    expect(one.calls.filter(call => call.name === 'drawImage').map(call => call.args)).toEqual([[20, 41, 20, 20]]);

    const sixteen = paintNode({ width: 16, height: 16, paint: stroke, position: 'absolute', left: 100.7, top: 40.7 });
    const two = deviceFrame(2, 0, 0);
    pictures.draw(sixteen, h.record(sixteen), 2, two as unknown as Parameters<PaintPictureCache['draw']>[3]);
    const drawn = two.calls.filter(call => call.name === 'drawImage').map(call => call.args);
    expect(drawn).toEqual([[201, 81, 32, 32]]);
  });

  it('replays a picture that is changing on whole device pixels too', () => {
    const node = paintNode({ width: 20, height: 20, paint: stroke, position: 'absolute', left: 20.2, top: 40.5 });
    const rec = h.record(node);
    const at = (frame: ReturnType<typeof deviceFrame>) => frame as unknown as Parameters<PaintPictureCache['draw']>[3];
    pictures.draw(node, rec, 1, at(deviceFrame(1)));
    node.setProperty('paint', { ...stroke, inputs: [2] });
    const frame = deviceFrame(1);
    pictures.draw(node, rec, 1, at(frame));
    expect(frame.calls.find(call => call.name === 'translate')?.args).toEqual([20, 41]);
    expect(frame.calls.find(call => call.name === 'rect')?.args).toEqual([0, 0, 20, 20]);
  });

  it('cuts a masked layer to the box where it lies when a changing picture is replayed onto the frame', () => {
    // Cut to the box at the frame's corner instead, a layer in a node further along had no pixels and drew nothing.
    const masked = (input: number): UiPaint => ({
      draw(surface: PaintSurface) {
        surface.beginMaskedLayer(0, 0, 20, 20);
        surface.endMaskedLayer();
      },
      inputs: [input]
    });
    const node = paintNode({ width: 20, height: 20, paint: masked(1), position: 'absolute', left: 60, top: 40 });
    const rec = h.record(node);
    let e = 0;
    let f = 0;
    const context = Object.assign(new RecordingPaintContext(), {
      globalCompositeOperation: 'source-over',
      getTransform: () => ({ a: 1, b: 0, c: 0, d: 1, e, f }),
      setTransform: () => {},
      translate: (x: number, y: number) => {
        e += x;
        f += y;
      }
    });
    const frame = context as unknown as Parameters<PaintPictureCache['draw']>[3];
    const sizes: number[][] = [];
    const cache = new PaintPictureCache((width, height) => {
      sizes.push([width, height]);
      return canvases.create(width, height);
    });
    cache.draw(node, rec, 1, frame);
    node.setProperty('paint', masked(2));
    sizes.length = 0;
    [e, f] = [0, 0];
    cache.draw(node, rec, 1, frame);
    expect(cache.stats.direct).toBe(1);
    expect(sizes).toEqual([[20, 20]]);
  });

  it('makes a picture ahead at one scale, and again in the frame that wants another', () => {
    const node = paintNode({ width: 120, height: 40, paint: stroke });
    pictures.prepare(node, h.record(node), 2, 3);
    // A context that cannot say its transform: drawn at the device scale.
    const frame = new RecordingPaintContext();
    pictures.draw(node, h.record(node), 2, frame);
    expect(pictures.stats.recorded).toBe(2);
    expect(canvases.last.calls[0]).toEqual({ name: 'scale', args: [2, 2] });
  });

  it('reuses the picture while the inputs, the box, the scale and the theme hold still', () => {
    const node = paintNode({ width: 120, height: 40, paint: stroke });
    const first = pictures.pictureFor(node, h.record(node), 2);
    const second = pictures.pictureFor(node, h.record(node), 2);
    expect(second).toBe(first);
    expect(pictures.stats.recorded).toBe(1);
    expect(pictures.stats.rasterized).toBe(1);
    expect(pictures.stats.resolved).toBe(2);
  });

  it('repaints when an input changes, and releases the bitmap it replaced', () => {
    const node = paintNode({ width: 120, height: 40, paint: stroke });
    const first = pictures.pictureFor(node, h.record(node), 2);
    node.setProperty('paint', { draw: stroke.draw, inputs: [2] });
    const second = pictures.pictureFor(node, h.record(node), 2);
    expect(second).not.toBe(first);
    expect(pictures.stats.rasterized).toBe(2);
    expect(canvases.bitmaps[0].closed).toBe(true);
  });

  it('repaints when the device scale changes, so a window moved to a retina display is crisp', () => {
    const node = paintNode({ width: 120, height: 40, paint: stroke });
    pictures.pictureFor(node, h.record(node), 1);
    const retina = pictures.pictureFor(node, h.record(node), 2);
    expect(retina!.width).toBe(240);
    expect(pictures.stats.rasterized).toBe(2);
  });

  it('repaints when the box changes size', () => {
    const node = paintNode({ width: 120, height: 40, paint: stroke });
    pictures.pictureFor(node, h.record(node), 1);
    node.setProperty('width', 200);
    h.layout(node.parent!, Constraints.tight(400, 300));
    pictures.pictureFor(node, h.record(node), 1);
    expect(pictures.stats.rasterized).toBe(2);
  });

  it('resolves a palette name against the node theme, and repaints when the theme changes', () => {
    const named: UiPaint = {
      draw(surface, box) {
        surface.beginPath();
        surface.rect(0, 0, box.width, box.height);
        surface.fillColor('background');
        surface.fill();
      }
    };
    const node = paintNode({ width: 20, height: 20, paint: named });
    const root = node.parent!;
    root.setProperty('theme', lightTheme);
    h.graph.propagateEnvironment(root);
    pictures.pictureFor(node, h.record(node), 1);
    const light = canvases.last.calls.find(call => call.name === 'fill')!.args[1];

    root.setProperty('theme', darkTheme);
    h.graph.propagateEnvironment(root);
    pictures.pictureFor(node, h.record(node), 1);
    const dark = canvases.last.calls.find(call => call.name === 'fill')!.args[1];

    expect(pictures.stats.rasterized).toBe(2);
    expect(dark).not.toEqual(light);
  });

  it('resolves currentColor to the text colour the node inherits, and repaints when that changes', () => {
    const icon: UiPaint = {
      draw(surface, box) {
        surface.beginPath();
        surface.rect(0, 0, box.width, box.height);
        surface.fillColor('currentColor');
        surface.fill();
      }
    };
    const node = paintNode({ width: 20, height: 20, paint: icon });
    const root = node.parent!;
    root.setProperty('color', '#ff0000');
    h.graph.propagateEnvironment(root);
    pictures.pictureFor(node, h.record(node), 1);
    const red = canvases.last.calls.find(call => call.name === 'fill')!.args[1];

    root.setProperty('color', '#0000ff');
    h.graph.propagateEnvironment(root);
    pictures.pictureFor(node, h.record(node), 1);
    const blue = canvases.last.calls.find(call => call.name === 'fill')!.args[1];

    expect(red).toBe('#f00');
    expect(blue).toBe('#00f');
  });

  it('places a gradient in the rectangle it was given, not in the node box', () => {
    const ramp = linearGradient(90, [
      { offset: percent(0), color: '#000000' },
      { offset: percent(100), color: '#ffffff' }
    ]);
    const node = paintNode({
      width: 100,
      height: 50,
      paint: {
        draw(surface) {
          surface.beginPath();
          surface.rect(10, 20, 30, 10);
          surface.fillGradient(ramp, 10, 20, 30, 10);
          surface.fill();
        }
      } satisfies UiPaint
    });
    pictures.pictureFor(node, h.record(node), 1);
    const [x0, y0, x1, y1] = canvases.last.calls.find(call => call.name === 'createLinearGradient')!.args as number[];
    // The ramp is centred on the rectangle it was given, which is at
    // (10, 20) and 30 by 10, not on the node's 100 by 50 box.
    expect((x0 + x1) / 2).toBeCloseTo(25, 6);
    expect((y0 + y1) / 2).toBeCloseTo(25, 6);
  });

  it('draws a path property, fitting its viewBox into the content box', () => {
    const path: UiPath = { d: 'M0 0 H24 V24 Z', viewBox: 24, fill: '#00ff00', fillRule: 'evenodd' };
    const node = paintNode({ width: 48, height: 96, padding: 4, path });
    pictures.pictureFor(node, h.record(node), 1);
    const names = canvases.last.calls.map(call => call.name);
    expect(names).toContain('fill');
    // 48 wide with 4 of padding on each side is 40 of content, so a
    // 24-unit grid scales by 40/24 and is centred in the 88 of height.
    const scaled = canvases.last.calls.filter(call => call.name === 'scale');
    expect(scaled.at(-1)!.args[0]).toBeCloseTo(40 / 24, 6);
    expect(canvases.last.calls.find(call => call.name === 'fill')!.args[0]).toBe('evenodd');
  });

  it('strokes a path with its dash, cap and join', () => {
    const path: UiPath = {
      d: 'M0 0 L10 10',
      stroke: '#000000',
      strokeWidth: 2,
      lineCap: 'round',
      lineJoin: 'bevel',
      dash: [3, 2],
      dashOffset: 1
    };
    const node = paintNode({ width: 40, height: 40, path });
    pictures.pictureFor(node, h.record(node), 1);
    const ctx = canvases.last;
    expect(ctx.calls.map(call => call.name)).toContain('setLineDash');
    expect(ctx.lineCap).toBe('round');
    expect(ctx.lineJoin).toBe('bevel');
    expect(ctx.lineDashOffset).toBe(1);
  });

  it('clips to clipPath and blurs by blur before anything is drawn', () => {
    const node = paintNode({
      width: 40,
      height: 40,
      blur: 6,
      clipPath: 'M0 0 H40 V40 H0 Z',
      path: { d: 'M0 0 L40 40', stroke: '#000000', strokeWidth: 1 } satisfies UiPath
    });
    pictures.pictureFor(node, h.record(node), 1);
    const names = canvases.last.calls.map(call => call.name);
    expect(names.indexOf('clip')).toBeLessThan(names.indexOf('stroke'));
    expect(canvases.last.filter).toBe('blur(6px)');
  });

  it('draws nothing for a node with no paint and no path, and nothing for an empty box', () => {
    const empty = paintNode({ width: 40, height: 40 });
    expect(pictures.pictureFor(empty, h.record(empty), 1)).toBeUndefined();
    const zero = paintNode({ width: 0, height: 0, paint: stroke });
    expect(pictures.pictureFor(zero, h.record(zero), 1)).toBeUndefined();
    expect(pictures.stats.rasterized).toBe(0);
  });

  it('draws nothing, rather than throwing, when the host has no canvas to give', () => {
    const none = new PaintPictureCache(() => null);
    const node = paintNode({ width: 40, height: 40, paint: stroke });
    expect(none.pictureFor(node, h.record(node), 1)).toBeUndefined();
  });

  it('replays onto the frame from the state a bitmap starts in, not the state the frame was left in', () => {
    // A painter that strokes and fills without saying how. Rasterised,
    // it starts from a fresh canvas: black, 1 wide, butt caps, miter
    // joins, no dash. Replayed onto the frame on a frame it changes, it
    // started from whatever the frame's last border or ring left there.
    const bare = (input: number): UiPaint => ({
      draw(surface: PaintSurface, box) {
        surface.beginPath();
        surface.moveTo(0, box.height);
        surface.lineTo(box.width / 2, 0);
        surface.lineTo(box.width, box.height);
        surface.stroke();
        surface.fill();
      },
      inputs: [input]
    });
    const at = (ctx: RecordingPaintContext): unknown => ({
      fillStyle: ctx.fillStyle,
      strokeStyle: ctx.strokeStyle,
      lineWidth: ctx.lineWidth,
      lineCap: ctx.lineCap,
      lineJoin: ctx.lineJoin,
      miterLimit: ctx.miterLimit,
      lineDashOffset: ctx.lineDashOffset,
      dash: ctx.calls.filter(call => call.name === 'setLineDash').at(-1)?.args[0] ?? []
    });
    const snapshot = (ctx: RecordingPaintContext): unknown[] => {
      const seen: unknown[] = [];
      const stroke = ctx.stroke.bind(ctx);
      const fill = ctx.fill.bind(ctx);
      ctx.stroke = () => {
        seen.push(at(ctx));
        stroke();
      };
      ctx.fill = rule => {
        seen.push(at(ctx));
        fill(rule);
      };
      return seen;
    };

    const frame = new RecordingPaintContext();
    const node = paintNode({ width: 40, height: 40, paint: bare(1) });
    // First seen: rasterised, into a fresh canvas that keeps the state
    // its stroke and fill ran under.
    pictures.draw(node, h.record(node), 1, frame);
    expect(pictures.stats.rasterized).toBe(1);
    const rasterised = at(canvases.last);
    expect(rasterised).toEqual({
      fillStyle: '#000',
      strokeStyle: '#000',
      lineWidth: 1,
      lineCap: 'butt',
      lineJoin: 'miter',
      miterLimit: 10,
      lineDashOffset: 0,
      dash: []
    });

    // What a frame leaves behind: a ring's colour, width and join.
    frame.strokeStyle = '#123456';
    frame.fillStyle = '#654321';
    frame.lineWidth = 7;
    frame.lineCap = 'square';
    frame.lineJoin = 'round';
    frame.miterLimit = 3;
    frame.setLineDash([4, 4]);
    frame.lineDashOffset = 2;
    const replayed = snapshot(frame);
    node.setProperty('paint', bare(2));
    pictures.draw(node, h.record(node), 1, frame);

    expect(pictures.stats.direct).toBe(1);
    expect(replayed).toEqual([rasterised, rasterised]);
  });

  it('keeps the recording a picture was made from, for the gate and the inspector', () => {
    const node = paintNode({ width: 40, height: 40, paint: stroke });
    pictures.pictureFor(node, h.record(node), 1);
    expect(pictures.recordingFor(node).ops.map(op => op.op)).toEqual([
      'beginPath',
      'moveTo',
      'lineTo',
      'strokeColor',
      'lineWidth',
      'stroke'
    ]);
  });
});

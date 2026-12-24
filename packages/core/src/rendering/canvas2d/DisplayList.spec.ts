import { describe, expect, it } from 'vitest';

import type { Canvas2DContext } from './Canvas2DContext';
import { DisplayListRecorder, displayListDraws, replayDisplayList, type DisplayOp } from './DisplayList';

/** A page context double: every call and property set, in order, as `[name, ...args]` or `['=', name, value]`. */
function pageContext(): { ctx: CanvasRenderingContext2D; log: unknown[][] } {
  const log: unknown[][] = [];
  const target: Record<string | symbol, unknown> = {};
  const ctx = new Proxy(target, {
    get(_target, name) {
      if (name === 'createLinearGradient' || name === 'createRadialGradient') {
        return (...args: number[]) => {
          const stops: unknown[][] = [];
          log.push([name, ...args]);
          return { kind: name, stops, addColorStop: (offset: number, color: string) => stops.push([offset, color]) };
        };
      }
      return (...args: unknown[]) => log.push([name, ...args]);
    },
    set(_target, name, value) {
      log.push(['=', name, value]);
      return true;
    }
  });
  return { ctx: ctx as unknown as CanvasRenderingContext2D, log };
}

describe('DisplayListRecorder', () => {
  it('keeps calls and property sets in order, as plain data', () => {
    const recorder = new DisplayListRecorder();
    recorder.fillStyle = '#ff0000';
    recorder.beginPath();
    recorder.arc(5, 6, 7, 0, Math.PI);
    recorder.fill('evenodd');
    recorder.setLineDash([2, 3]);
    recorder.fillText('Hi', 1, 2);
    expect(recorder.ops).toEqual([
      ['=', 'fillStyle', '#ff0000'],
      ['beginPath'],
      ['arc', 5, 6, 7, 0, Math.PI, false],
      ['fill', 'evenodd'],
      ['setLineDash', [2, 3]],
      ['fillText', 'Hi', 1, 2]
    ]);
    expect(recorder.unsupported).toBeNull();
    expect(structuredClone(recorder.ops)).toEqual(recorder.ops);
  });

  it('answers what was set, scoped by save and restore, as the renderer reads it back', () => {
    const recorder = new DisplayListRecorder();
    recorder.globalAlpha = 0.5;
    recorder.save();
    recorder.globalAlpha *= 0.5;
    expect(recorder.globalAlpha).toBe(0.25);
    recorder.restore();
    expect(recorder.globalAlpha).toBe(0.5);
  });

  it('answers what its own transforms scale a shadow by, scoped by save and restore', () => {
    const recorder = new DisplayListRecorder();
    recorder.setTransform(1, 0, 0, 1, -40, -20);
    expect(recorder.shadowTransform()).toEqual({ a: 1, b: 0, c: 0, d: 1 });
    recorder.save();
    recorder.translate(10, 10);
    recorder.scale(2, 3);
    recorder.transform(0, 1, -1, 0, 5, 5);
    expect(recorder.shadowTransform()).toEqual({ a: 0, b: 3, c: -2, d: 0 });
    recorder.restore();
    expect(recorder.shadowTransform()).toEqual({ a: 1, b: 0, c: 0, d: 1 });
  });

  it('carries a gradient as its making and its stops, stops added after it was set included', () => {
    const recorder = new DisplayListRecorder();
    const gradient = recorder.createLinearGradient(0, 0, 10, 0);
    recorder.fillStyle = gradient;
    gradient.addColorStop(0, '#000');
    gradient.addColorStop(1, '#fff');
    expect(recorder.ops).toEqual([
      [
        '=',
        'fillStyle',
        {
          gradient: 'linear',
          args: [0, 0, 10, 0],
          stops: [
            [0, '#000'],
            [1, '#fff']
          ]
        }
      ]
    ]);
    expect(recorder.unsupported).toBeNull();
  });

  it('cannot carry a picture or a pattern', () => {
    const picture = new DisplayListRecorder();
    picture.drawImage();
    expect(picture.unsupported).toBe('drawImage');
    const pattern = new DisplayListRecorder();
    pattern.fillStyle = {} as CanvasPattern;
    expect(pattern.unsupported).toBe('pattern');
  });

  it('answers no transform and no filter, so nothing is snapped or kept as pixels for it', () => {
    const recorder: Canvas2DContext = new DisplayListRecorder();
    expect(recorder.getTransform).toBeUndefined();
    expect(recorder.filter).toBeUndefined();
  });

  it('measures text roughly where no canvas can be made', () => {
    const recorder = new DisplayListRecorder();
    recorder.font = '12px sans-serif';
    expect(recorder.measureText('abcd').width).toBe(24);
  });
});

describe('displayListDraws', () => {
  it('is false for a list of state changes alone', () => {
    expect(displayListDraws([['save'], ['=', 'fillStyle', '#000'], ['translate', 1, 2], ['restore']])).toBe(false);
    expect(displayListDraws([['save'], ['fillRect', 0, 0, 1, 1], ['restore']])).toBe(true);
  });
});

describe('replayDisplayList', () => {
  it('draws the calls under the base transform, scoped so nothing leaks to the next list', () => {
    const { ctx, log } = pageContext();
    const ops: DisplayOp[] = [
      ['=', 'fillStyle', '#00f'],
      ['fillRect', 1, 2, 3, 4]
    ];
    replayDisplayList(ctx, ops, [2, 0, 0, 2, 10, 20]);
    expect(log).toEqual([
      ['save'],
      ['setTransform', 2, 0, 0, 2, 10, 20],
      ['=', 'fillStyle', '#00f'],
      ['fillRect', 1, 2, 3, 4],
      ['restore']
    ]);
  });

  it('makes a recorded setTransform relative to the base', () => {
    const { ctx, log } = pageContext();
    replayDisplayList(ctx, [['setTransform', 1, 0, 0, 1, -5, -6]], [3, 0, 0, 3, 7, 8]);
    expect(log.slice(1, -1)).toEqual([
      ['setTransform', 3, 0, 0, 3, 7, 8],
      ['setTransform', 3, 0, 0, 3, 7, 8],
      ['transform', 1, 0, 0, 1, -5, -6]
    ]);
  });

  it('makes a real gradient of a recorded one', () => {
    const { ctx, log } = pageContext();
    const recorder = new DisplayListRecorder();
    const gradient = recorder.createRadialGradient(1, 2, 3, 4, 5, 6);
    gradient.addColorStop(0.5, 'red');
    recorder.strokeStyle = gradient;
    replayDisplayList(ctx, recorder.ops, [1, 0, 0, 1, 0, 0]);
    expect(log[2]).toEqual(['createRadialGradient', 1, 2, 3, 4, 5, 6]);
    const set = log[3] as [string, string, { kind: string; stops: unknown[][] }];
    expect(set[1]).toBe('strokeStyle');
    expect(set[2].kind).toBe('createRadialGradient');
    expect(set[2].stops).toEqual([[0.5, 'red']]);
  });

  it('scales what the context takes in device pixels by the zoom since the list was made', () => {
    const { ctx, log } = pageContext();
    replayDisplayList(
      ctx,
      [
        ['=', 'shadowBlur', 4],
        ['=', 'shadowOffsetY', 2],
        ['=', 'lineWidth', 1]
      ],
      [1, 0, 0, 1, 0, 0],
      3
    );
    expect(log.slice(2, -1)).toEqual([
      ['=', 'shadowBlur', 12],
      ['=', 'shadowOffsetY', 6],
      ['=', 'lineWidth', 1]
    ]);
  });
});

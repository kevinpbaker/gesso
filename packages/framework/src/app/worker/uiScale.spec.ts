import { describe, expect, it } from 'vitest';
import type { EditingState } from 'gesso-core';

import { clampUiScale, UiScaleBoundary } from './uiScale';
import type { RuntimeToShellMessage, ShellToRuntimeMessage } from './RenderWorkerProtocol';

const none = { shift: false, ctrl: false, alt: false, meta: false };

function at(scale: number): UiScaleBoundary {
  const boundary = new UiScaleBoundary();
  boundary.setScale(scale);
  return boundary;
}

describe('UiScaleBoundary', () => {
  it("asks the page for what it draws under the canvas in the page's pixels, at the same output size", () => {
    const asked: RuntimeToShellMessage = {
      type: 'underlayCapture',
      id: 3,
      x: 10,
      y: 20,
      width: 100,
      height: 50,
      scale: 2
    };
    expect(at(2).outbound(asked)).toEqual({
      type: 'underlayCapture',
      id: 3,
      x: 20,
      y: 40,
      width: 200,
      height: 100,
      scale: 1
    });
  });

  it('passes every message through as it is at 1', () => {
    const boundary = new UiScaleBoundary();
    const pointer: ShellToRuntimeMessage = { type: 'pointerMove', x: 10, y: 20, buttons: 0, modifiers: none };
    const editing: RuntimeToShellMessage = { type: 'editing', state: null };
    expect(boundary.inbound(pointer)).toBe(pointer);
    expect(boundary.outbound(editing)).toBe(editing);
  });

  it("lays out at the page's size over the scale and draws at its pixel ratio times it, so the backing store is the page's", () => {
    const boundary = at(1.25);
    expect(boundary.pageResized({ width: 1000, height: 800, dpr: 2 })).toEqual({ width: 800, height: 640, dpr: 2.5 });
    // The same device pixels: 1000 × 2 = 800 × 2.5.
    expect(boundary.setScale(2)).toBe(true);
    expect(boundary.layoutSize()).toEqual({ width: 500, height: 400, dpr: 4 });
  });

  it('keeps the scale it is asked for between a quarter and four, and 1 for nonsense', () => {
    expect([
      clampUiScale(0.1),
      clampUiScale(10),
      clampUiScale(1.1),
      clampUiScale(Number.NaN),
      clampUiScale(-2)
    ]).toEqual([0.25, 4, 1.1, 1, 1]);
    const boundary = at(2);
    expect(boundary.setScale(2)).toBe(false);
  });

  it("turns the page's pointer, wheel, drop and insets into the app's pixels", () => {
    const boundary = at(2);
    expect(boundary.inbound({ type: 'pointerDown', x: 100, y: 50, buttons: 1, modifiers: none })).toMatchObject({
      x: 50,
      y: 25
    });
    expect(boundary.inbound({ type: 'wheel', x: 10, y: 10, deltaX: 4, deltaY: -40, modifiers: none })).toMatchObject({
      x: 5,
      y: 5,
      deltaX: 2,
      deltaY: -20
    });
    // Lines are a count, which the scale does not change.
    expect(
      boundary.inbound({ type: 'wheel', x: 10, y: 10, deltaX: 0, deltaY: 3, deltaMode: 1, modifiers: none })
    ).toMatchObject({
      x: 5,
      deltaY: 3
    });
    expect(boundary.inbound({ type: 'fileDrop', phase: 'over', x: 40, y: 60, files: [] })).toMatchObject({
      x: 20,
      y: 30
    });
    expect(boundary.inbound({ type: 'dragOut', id: 1, phase: 'over', x: 40, y: 60 })).toMatchObject({ x: 20, y: 30 });
    expect(boundary.inbound({ type: 'dragOut', id: 1, phase: 'leave' })).toEqual({
      type: 'dragOut',
      id: 1,
      phase: 'leave'
    });
    expect(boundary.inbound({ type: 'viewportInsets', insets: { top: 20, right: 0, bottom: 300, left: 0 } })).toEqual({
      type: 'viewportInsets',
      insets: { top: 10, right: 0, bottom: 150, left: 0 }
    });
  });

  it('takes where a scrolled element is to the page and what a reader scrolled it to back', () => {
    const boundary = at(2);
    const update = {
      patches: [],
      boxes: [{ id: 'row', box: { x: 0, y: -10, width: 50, height: 20 }, scrolled: { x: 0, y: 40 } }],
      scrolls: [{ id: 'list', x: 0, y: 40, width: 50, height: 500 }]
    };
    expect(boundary.outbound({ type: 'semantics', update })).toEqual({
      type: 'semantics',
      update: {
        patches: [],
        boxes: [{ id: 'row', box: { x: 0, y: -20, width: 100, height: 40 }, scrolled: { x: 0, y: 80 } }],
        scrolls: [{ id: 'list', x: 0, y: 80, width: 100, height: 1000 }]
      }
    });
    expect(
      boundary.inbound({ type: 'semanticsAction', action: { id: 'list', action: 'scroll', x: 0, y: 80 } })
    ).toEqual({ type: 'semanticsAction', action: { id: 'list', action: 'scroll', x: 0, y: 40 } });
  });

  it("puts the caret, the mirror's boxes, a surface's box and what covers it into the page's pixels", () => {
    const boundary = at(2);
    const caret = boundary.outbound({
      type: 'editing',
      state: {
        text: 'a',
        selectionStart: 1,
        selectionEnd: 1,
        caret: { x: 10, y: 5, width: 1, height: 16 },
        multiline: false,
        composing: false
      }
    });
    expect(caret).toMatchObject({ state: { caret: { x: 20, y: 10, width: 2, height: 32 } } });
    // A spellchecked field's look: where it is in the page's pixels, its own lengths as they are, drawn at the scale.
    const look = { x: 4, y: 8, scale: 1.5, width: 90, height: 40, lineHeight: 20, font: '400 14px sans-serif' };
    const box = { x: 1, y: 2, width: 30, height: 40 };
    const looked = boundary.outbound({
      type: 'editing',
      state: { caret: box, look: { ...look, clip: box, cuts: [box] } } as unknown as EditingState
    });
    const twice = { x: 2, y: 4, width: 60, height: 80 };
    expect(looked).toMatchObject({ state: { look: { ...look, x: 8, y: 16, scale: 3, clip: twice, cuts: [twice] } } });
    const offer = { id: 1, text: 'a', files: [], box: { x: 1, y: 2, width: 3, height: 4 } };
    expect(boundary.outbound({ type: 'dragOffer', offer })).toEqual({
      type: 'dragOffer',
      offer: { ...offer, box: { x: 2, y: 4, width: 6, height: 8 } }
    });
    expect(boundary.outbound({ type: 'dragOffer', offer: null })).toEqual({ type: 'dragOffer', offer: null });
    expect(
      boundary.outbound({
        type: 'semantics',
        update: { patches: [], boxes: [{ id: 'n1', box: { x: 1, y: 2, width: 3, height: 4 } }] }
      })
    ).toEqual({
      type: 'semantics',
      update: { patches: [], boxes: [{ id: 'n1', box: { x: 2, y: 4, width: 6, height: 8 } }] }
    });
    const surfaces = boundary.outbound({
      type: 'surfaces',
      update: {
        surfaces: [{ id: 'board', x: 200, y: 40, width: 600, height: 500, background: null }],
        layers: [{ id: 1, surface: 'board', x: 0, y: 0, width: 1280, height: 800 }],
        drops: [],
        covers: [{ x: 10, y: 10, width: 100, height: 50 }],
        hovers: [
          {
            surface: 'board',
            roots: [1],
            changed: [{ root: 1, boxes: new Float64Array(8), color: 'blue', width: 1.5 }]
          }
        ]
      }
    });
    expect(surfaces).toMatchObject({
      update: {
        surfaces: [{ x: 400, y: 80, width: 1200, height: 1000 }],
        // In the surface's own units, which the page's camera places.
        layers: [{ x: 0, y: 0, width: 1280, height: 800 }],
        covers: [{ x: 20, y: 20, width: 200, height: 100 }],
        hovers: [{ changed: [{ width: 3 }] }]
      }
    });
  });

  it("puts a lift's clips into the page's pixels, an askew one by its map alone", () => {
    const radius: [number, number, number, number] = [4, 4, 4, 4];
    const lifts = at(2).outbound({
      type: 'surfaces',
      update: {
        surfaces: [],
        layers: [],
        drops: [],
        lifts: [
          {
            id: 'tag',
            base: { a: 0, b: 1, c: -1, d: 0, e: 10, f: 20 },
            opacity: 1,
            box: { x: 0, y: 0, width: 10, height: 10 },
            extent: { x: 0, y: 0, width: 10, height: 10 },
            motion: { pivotX: 0, pivotY: 0, layers: [] },
            clips: [
              { x: 1, y: 2, width: 30, height: 40, radius },
              { x: 0, y: 0, width: 30, height: 40, radius, map: [0, 1, -1, 0, 5, 6] }
            ]
          }
        ]
      }
    });
    expect(lifts).toMatchObject({
      update: {
        lifts: [
          {
            base: { a: 0, b: 2, c: -2, d: 0, e: 20, f: 40 },
            clips: [
              { x: 2, y: 4, width: 60, height: 80, radius: [8, 8, 8, 8] },
              { x: 0, y: 0, width: 30, height: 40, radius, map: [0, 2, -2, 0, 10, 12] }
            ]
          }
        ]
      }
    });
  });

  it("keeps a surface's camera the page's: the app reads it over the scale and sets it times the scale", () => {
    const boundary = at(2);
    const reported = boundary.inbound({
      type: 'surfaceCamera',
      id: 'board',
      camera: { x: 40, y: 60, scale: 1 },
      moving: false,
      seq: 0
    });
    expect(reported).toMatchObject({ camera: { x: 20, y: 30, scale: 0.5 } });
    expect(
      boundary.outbound({
        type: 'surfaceCommand',
        command: { kind: 'set', id: 'board', camera: { x: 20, y: 30, scale: 0.5 }, seq: 1 }
      })
    ).toEqual({
      type: 'surfaceCommand',
      command: { kind: 'set', id: 'board', camera: { x: 40, y: 60, scale: 1 }, seq: 1 }
    });
    expect(
      boundary.outbound({
        type: 'surfaceCommand',
        command: {
          kind: 'configure',
          id: 'board',
          gestures: 'camera',
          minScale: 0.01,
          maxScale: 4,
          dots: { spacing: 20, color: 'grey', size: 1.5, minGap: 16, maxGap: 48, pattern: 'lines' }
        }
      })
    ).toMatchObject({
      command: { minScale: 0.02, maxScale: 8, dots: { spacing: 20, size: 3, minGap: 32, maxGap: 96, pattern: 'lines' } }
    });

    // The scale changes and the page's camera does not move: the app hears it again, in its new pixels.
    boundary.setScale(1);
    expect(boundary.cameraReports()).toEqual([
      { type: 'surfaceCamera', id: 'board', camera: { x: 40, y: 60, scale: 1 }, moving: false, seq: 1 }
    ]);
  });

  it('remembers a camera the app set as where the page has it, for the next scale', () => {
    const boundary = at(2);
    boundary.outbound({
      type: 'surfaceCommand',
      command: { kind: 'set', id: 'board', camera: { x: 10, y: 10, scale: 0.25 }, seq: 3 }
    });
    boundary.setScale(1);
    expect(boundary.cameraReports()).toEqual([
      { type: 'surfaceCamera', id: 'board', camera: { x: 20, y: 20, scale: 0.5 }, moving: false, seq: 3 }
    ]);
  });

  it("tells the islands the scale each time it changes, and leaves their places in the app's pixels", () => {
    const boundary = at(1.5);
    const place = {
      id: 'a',
      visible: true,
      box: { x: 1, y: 2, width: 3, height: 4 },
      clip: { x: 0, y: 0, width: 9, height: 9 },
      cuts: [],
      opacity: 1,
      moving: false,
      focused: false,
      inert: false
    };
    expect(boundary.outbound({ type: 'islands', update: { places: [place] } })).toEqual({
      type: 'islands',
      update: { places: [place], scale: 1.5 }
    });
    const again: RuntimeToShellMessage = { type: 'islands', update: {} };
    expect(boundary.outbound(again)).toBe(again);
    boundary.setScale(1);
    expect(boundary.outbound({ type: 'islands', update: {} })).toEqual({ type: 'islands', update: { scale: 1 } });
  });
});

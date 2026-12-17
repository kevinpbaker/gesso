import { describe, expect, it, vi } from 'vitest';
import { BehaviorSubject } from 'rxjs';

import {
  Box,
  Button,
  Column,
  Row,
  ScrollView,
  Text,
  type UiCursor,
  type UiNode,
  type UiTheme,
  darkTheme,
  DirtyFlags,
  lightTheme,
  UiEnvironmentKeys,
  UiManualFrameClock
} from 'gesso-core';
import { ChannelReplica } from '../channel/ChannelReplica';
import { channel } from '../channel/ChannelToken';
import type { ChannelPort } from '../channel/ChannelProtocol';
import { GessoRuntime } from './GessoRuntime';
import { mockCanvas, mountRuntime } from './RuntimeTestUtils';

describe('GessoRuntime frame pipeline', () => {
  it('propagates environment to descendants when a provider property changes', () => {
    // The environment phase has to run before the frame's dirty set is
    // collected. Run after, it saw an already-drained set, so a theme
    // change silently never reached descendants.
    const contentColor$ = new BehaviorSubject('#ff0000');
    let clock!: UiManualFrameClock;

    const runtime = new GessoRuntime({
      root: Column({ contentColor: contentColor$ }, Text({ text: 'hello' })),
      canvas: mockCanvas(800, 600),
      width: 800,
      height: 600,
      clock: cb => (clock = new UiManualFrameClock(cb))
    });
    runtime.start();
    if (clock.isPending) clock.tick(0);

    const root = runtime.debugRoot();
    const child = root.firstChild!;
    const before = child.environment?.get(UiEnvironmentKeys.contentColor);

    contentColor$.next('#00ff00');
    expect(clock.isPending).toBe(true);
    clock.tick(16);

    expect(before).toBe('#ff0000');
    expect(child.environment?.get(UiEnvironmentKeys.contentColor)).toBe('#00ff00');
  });

  describe('a theme switched under a mounted page', () => {
    const page = (theme: BehaviorSubject<UiTheme>) =>
      Column(
        { theme, backgroundColor: 'background', padding: 8, gap: 8 },
        Text({ text: 'Plain words that wrap onto a second line', width: 120 }),
        Text({ text: 'A heading', textStyle: 'title' }),
        Box({ boxShadows: 'large', borderRadius: 'medium', width: 60, height: 40 }, Text({ text: 'Card' }))
      );

    /** Every node's box and how far it paints, which is what culling and damage go by. */
    function laidOut(runtime: GessoRuntime): unknown[] {
      const { engine } = runtime as unknown as {
        engine: { recordFor(node: UiNode): Record<string, unknown> | undefined };
      };
      const out: unknown[] = [];
      const visit = (node: UiNode): void => {
        const rec = engine.recordFor(node);
        if (rec !== undefined) {
          const { x, y, width, height, paintReachLeft, paintReachTop, paintReachRight, paintReachBottom } = rec;
          out.push({ x, y, width, height, paintReachLeft, paintReachTop, paintReachRight, paintReachBottom });
        }
        for (let child = node.firstChild; child !== null; child = child.nextSibling) visit(child);
      };
      visit(runtime.debugRoot());
      return out;
    }

    const wide = [{ offsetX: 0, offsetY: 30, blurRadius: 60, spreadRadius: 10, color: '#000000' }];
    const cases: readonly [string, UiTheme, boolean][] = [
      ['dark', darkTheme, true],
      ['one with longer shadows', { ...lightTheme, shadows: { ...lightTheme.shadows, large: wide } } as UiTheme, true],
      [
        'one with larger headings',
        {
          ...lightTheme,
          typography: {
            ...lightTheme.typography,
            title: { ...lightTheme.typography.title, fontSize: 48, lineHeight: 56 }
          }
        },
        false
      ]
    ];

    it.each(cases)('leaves it as it would have mounted: %s', (_name, next, paintOnly) => {
      const theme$ = new BehaviorSubject<UiTheme>(lightTheme);
      const switched = mountRuntime(page(theme$));
      switched.frame(0);
      const before = laidOut(switched.runtime);
      theme$.next(next);
      switched.frame();

      const fresh = mountRuntime(page(new BehaviorSubject(next)));
      fresh.frame(0);
      expect(laidOut(switched.runtime)).toEqual(laidOut(fresh.runtime));
      // Only type can move a line break, so only type measures.
      expect(switched.frames.at(-1)!.measured === 0).toBe(paintOnly);
      if (next !== darkTheme) {
        expect(laidOut(switched.runtime)).not.toEqual(before);
      }
    });
  });

  it('reads how far a shadow reaches again on a frame that only repaints', () => {
    // The engine did, and the runtime never asked it on such a frame: a
    // card whose shadow grew under the pointer was drawn, and culled, by
    // the reach it had at rest.
    const shadow$ = new BehaviorSubject<'none' | 'extraLarge'>('none');
    const { runtime, frame, frames } = mountRuntime(Column(Box({ boxShadows: shadow$, width: 60, height: 40 })));
    frame(0);
    shadow$.next('extraLarge');
    frame();

    expect(frames.at(-1)!.layoutPasses).toBe(0);
    const { engine } = runtime as unknown as {
      engine: { recordFor(node: UiNode): { y: number; height: number; extentMaxY: number } };
    };
    const card = engine.recordFor(runtime.debugRoot().firstChild!);
    expect(card.extentMaxY).toBeGreaterThan(card.y + card.height + 20);
  });

  describe('phase timings', () => {
    it('skips the environment phase when no provider property changed', () => {
      const text$ = new BehaviorSubject('a');
      const { clock, frames } = mountRuntime(Column(Text({ text: text$ })));
      if (clock.isPending) clock.tick(0);
      frames.length = 0;

      text$.next('b');
      clock.tick(16);

      expect(frames).toHaveLength(1);
      expect(frames[0].phases.environment).toBe(0);
    });

    it('runs the environment phase when a provider property changed', () => {
      const color$ = new BehaviorSubject('#ff0000');
      const { clock, frames } = mountRuntime(Column({ contentColor: color$ }, Text({ text: 'hi' })));
      if (clock.isPending) clock.tick(0);
      frames.length = 0;

      color$.next('#00ff00');
      clock.tick(16);

      expect(frames[0].phases.environment).toBeGreaterThan(0);
    });

    it('skips layout on a scroll-only frame', () => {
      const { runtime, clock, frames } = mountRuntime(Column(Box({ width: 50, height: 50 })));
      if (clock.isPending) clock.tick(0);
      frames.length = 0;

      // Paint-only dirt: nothing to measure or place.
      runtime.debugRoot().setProperty('backgroundColor', '#123456');
      (runtime as unknown as { graph: { markDirty(n: unknown, f: number): void } }).graph.markDirty(
        runtime.debugRoot(),
        DirtyFlags.Paint
      );
      clock.tick(32);

      expect(frames).toHaveLength(1);
      expect(frames[0].phases.layout).toBe(0);
      expect(frames[0].phases.render).toBeGreaterThan(0);
    });

    it('reports every phase on each frame', () => {
      const text$ = new BehaviorSubject('a');
      const { clock, frames } = mountRuntime(Column(Text({ text: text$ })));
      if (clock.isPending) clock.tick(0);

      expect(Object.keys(frames[0].phases).sort()).toEqual([
        'environment',
        'layout',
        'patches',
        'render',
        'semantics',
        'ticks',
        'virtualize'
      ]);
    });
  });

  describe('frame-aligned patches', () => {
    const Counter = channel<{ value: { count: number } }>('counter', { value: { count: 0 } });

    function createPort(): { port: ChannelPort; send: (data: unknown) => void } {
      const port: ChannelPort = { postMessage: () => {}, onmessage: null };
      return { port, send: data => port.onmessage?.({ data }) };
    }

    it('applies a burst of patches in one pass', () => {
      const { port, send } = createPort();
      const replica = new ChannelReplica(Counter, port);
      const seen: unknown[] = [];
      replica.view.value.subscribe(v => seen.push(v));
      const baseline = seen.length;

      let scheduled = 0;
      replica.deferPatches(() => scheduled++);

      for (let i = 1; i <= 5; i++) {
        send({ type: 'channel:patch', patches: [{ op: 'set', projection: 'value', path: ['count'], value: i }] });
      }

      // Nothing has reached the bindings yet.
      expect(seen.length).toBe(baseline);
      expect(scheduled).toBe(5);
      expect(replica.hasPendingPatches).toBe(true);

      replica.flush();

      // Five patches, one emission, final value.
      expect(seen.length - baseline).toBe(1);
      expect(seen.at(-1)).toEqual({ count: 5 });
      expect(replica.hasPendingPatches).toBe(false);
    });

    it('applies patches on arrival when not deferred', () => {
      const { port, send } = createPort();
      const replica = new ChannelReplica(Counter, port);
      const seen: unknown[] = [];
      replica.view.value.subscribe(v => seen.push(v));
      const baseline = seen.length;

      send({ type: 'channel:patch', patches: [{ op: 'set', projection: 'value', path: ['count'], value: 1 }] });

      expect(seen.length - baseline).toBe(1);
    });
  });
});

describe('GessoRuntime layout inspector', () => {
  function mountInspectable() {
    let clock!: UiManualFrameClock;
    const canvas = mockCanvas(800, 600);
    const runtime = new GessoRuntime({
      root: Column({ padding: 10 }, Box({ width: 200, height: 100, padding: 4 }, Text({ text: 'inside' }))),
      canvas,
      width: 800,
      height: 600,
      clock: cb => (clock = new UiManualFrameClock(cb))
    });
    const explanations: (string | null)[] = [];
    runtime.onInspect(report => explanations.push(report?.explanation ?? null));
    runtime.start();
    if (clock.isPending) clock.tick(0);
    const ctx = canvas.getContext('2d') as unknown as Record<string, ReturnType<typeof vi.fn>>;
    return { runtime, clock, ctx, explanations };
  }

  it('paints nothing extra and traces nothing while off', () => {
    const { runtime, ctx } = mountInspectable();
    expect(runtime.inspector.isEnabled).toBe(false);
    const strokes = ctx.strokeRect.mock.calls.length;
    runtime.input.pointer.pointerMove(50, 50);
    expect(ctx.strokeRect.mock.calls.length).toBe(strokes);
  });

  it('follows the hovered node, explains it, and paints its boxes over the frame', () => {
    const { runtime, clock, ctx, explanations } = mountInspectable();

    runtime.setInspectorEnabled(true);
    expect(explanations).toEqual([null]);
    expect(clock.isPending).toBe(true);
    clock.tick(16);

    // Hover the 200×100 box: the pointer controller reports the change,
    // the runtime explains it and schedules a repaint with the overlay.
    ctx.strokeRect.mockClear();
    runtime.input.pointer.pointerMove(50, 50);
    const box = runtime.debugRoot().firstChild!;
    expect(runtime.inspector.hoveredNode).toBe(box);
    expect(explanations.at(-1)).toMatch(/^box '.*' · 200 × 100 at \(10, 10\)/);
    expect(explanations.at(-1)).toContain('width: 200 (explicit)');
    expect(clock.isPending).toBe(true);
    clock.tick(32);
    // The border-box outline of the hovered node, in logical pixels.
    expect(ctx.strokeRect.mock.calls).toContainEqual([10.5, 10.5, 199, 99]);
    expect(ctx.fillText.mock.calls.some(call => String(call[0]).startsWith("box '"))).toBe(true);

    // explain() is available directly too, for tests and devtools.
    expect(runtime.explain(box).width.decidedBy).toBe('explicit');

    runtime.setInspectorEnabled(false);
    expect(explanations.at(-1)).toBeNull();
    expect(runtime.inspector.hoveredNode).toBeNull();
  });
});

describe('GessoRuntime cursor', () => {
  function mountWithCursor() {
    let clock!: UiManualFrameClock;
    const cursorProp = new BehaviorSubject<UiCursor | undefined>(undefined);
    const runtime = new GessoRuntime({
      // A button that sets the cursor, with a label that inherits it, and a
      // plain box beside it that sets none.
      root: Row(
        { padding: 10, gap: 10 },
        Button({ width: 100, height: 50, cursor: 'pointer' }, Text({ text: 'Save' })),
        Box({ width: 100, height: 50, cursor: cursorProp })
      ),
      canvas: mockCanvas(800, 600),
      width: 800,
      height: 600,
      clock: cb => (clock = new UiManualFrameClock(cb))
    });
    const cursors: (string | null)[] = [];
    runtime.onCursor(cursor => cursors.push(cursor));
    runtime.start();
    if (clock.isPending) clock.tick(0);
    return { runtime, clock, cursors, cursorProp };
  }

  it('reports the cursor of the hovered node, inherited from an ancestor, and null when leaving', () => {
    const { runtime, cursors } = mountWithCursor();
    // The label inside the button: the button's cursor applies.
    runtime.input.pointer.pointerMove(20, 20);
    expect(cursors).toEqual(['pointer']);
    expect(runtime.cursor).toBe('pointer');

    // Still inside the button: no repeat.
    runtime.input.pointer.pointerMove(100, 50);
    expect(cursors).toEqual(['pointer']);

    // The box sets none.
    runtime.input.pointer.pointerMove(170, 30);
    expect(cursors).toEqual(['pointer', null]);

    // Empty canvas: still none, so nothing new is reported.
    runtime.input.pointer.pointerMove(700, 500);
    expect(cursors).toEqual(['pointer', null]);
  });

  it('shows a disabled control’s own cursor, as CSS does, though a press passes over it', () => {
    let clock!: UiManualFrameClock;
    // HighGuide's dead-end filter chip (not-allowed) and busy heart (wait), in a card that sets none,
    // and a disabled Button, whose `pointer` promises a press that cannot happen.
    const runtime = new GessoRuntime({
      root: Row(
        { padding: 10, gap: 10 },
        Box({ width: 100, height: 50, disabled: true, cursor: 'not-allowed' }, Text({ text: 'Sativa' })),
        Box({ width: 100, height: 50, disabled: true, cursor: 'wait' }),
        Button({ width: 100, height: 50, disabled: true, cursor: 'pointer' }, Text({ text: 'Save' }))
      ),
      canvas: mockCanvas(800, 600),
      width: 800,
      height: 600,
      clock: cb => (clock = new UiManualFrameClock(cb))
    });
    const cursors: (string | null)[] = [];
    runtime.onCursor(cursor => cursors.push(cursor));
    runtime.start();
    if (clock.isPending) clock.tick(0);

    // On the chip's words, which inherit its cursor.
    runtime.input.pointer.pointerMove(20, 20);
    expect(runtime.cursor).toBe('not-allowed');
    runtime.input.pointer.pointerMove(150, 30);
    expect(runtime.cursor).toBe('wait');
    runtime.input.pointer.pointerMove(260, 30);
    expect(runtime.cursor).toBeNull();
    expect(cursors).toEqual(['not-allowed', 'wait', null]);
  });

  it('reports a cursor that changes under a still pointer on the next frame', () => {
    const { runtime, clock, cursors, cursorProp } = mountWithCursor();
    runtime.input.pointer.pointerMove(170, 30);
    expect(cursors).toEqual([]);

    cursorProp.next('grab');
    if (clock.isPending) clock.tick(16);
    expect(cursors).toEqual(['grab']);
  });

  it("shows the arrow over a scrollbar, as a native one does, whatever the content's cursor", () => {
    let clock!: UiManualFrameClock;
    // An editor's shape: a text area that asks for the I-beam, scrolling far more than it shows.
    const runtime = new GessoRuntime({
      root: Box(
        { width: 200, height: 200, cursor: 'text' },
        ScrollView({ width: 200, height: 200 }, Column({ height: 4000 }))
      ),
      canvas: mockCanvas(800, 600),
      width: 800,
      height: 600,
      clock: cb => (clock = new UiManualFrameClock(cb))
    });
    const cursors: (string | null)[] = [];
    runtime.onCursor(cursor => cursors.push(cursor));
    runtime.start();
    if (clock.isPending) clock.tick(0);

    runtime.input.pointer.pointerMove(100, 100);
    expect(runtime.cursor).toBe('text');
    // The thumb, at the top of the bar down the right edge.
    runtime.input.pointer.pointerMove(197, 5);
    expect(runtime.cursor).toBeNull();
    // Dragged off the bar, it is still the thumb's.
    runtime.input.pointer.pointerDown(197, 5, 1);
    runtime.input.pointer.pointerMove(100, 60, 1);
    if (clock.isPending) clock.tick(16);
    expect(runtime.cursor).toBeNull();
    runtime.input.pointer.pointerUp(100, 60, 0);
    runtime.input.pointer.pointerMove(100, 100);
    expect(runtime.cursor).toBe('text');
    expect(cursors).toEqual(['text', null, 'text']);
  });
});

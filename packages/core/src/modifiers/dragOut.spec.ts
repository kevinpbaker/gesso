import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { Box } from '../composition/UiComponents';
import type { UiChild } from '../composition/UiElement';
import { UiGraphBuilder } from '../composition/UiGraphBuilder';
import { UiGraph } from '../graph/UiGraph';
import type { UiNode } from '../graph/UiNode';
import { dragSessionFor, type UiDragOffer } from '../input/UiDragSession';
import { UiInputDispatcher } from '../input/UiInputDispatcher';
import { UiEventType, UiPointerEvent, type UiPointerDevice } from '../input/UiInputEvent';
import type { LayoutBox } from '../layout/LayoutTypes';
import { dragOut, type DragOutEnd } from './dragOut';
import { dropTarget } from './drop';
import type { UiModifierLayout } from './UiModifierSet';

/** Every node is in one place until it is put in another, which is what a frame does. */
const boxes: UiModifierLayout & {
  at: Map<UiNode, LayoutBox>;
  hears: Map<UiNode, (box: LayoutBox) => void>;
  place(node: UiNode, box: LayoutBox): void;
} = {
  at: new Map(),
  hears: new Map(),
  place(node, box) {
    this.at.set(node, box);
    this.hears.get(node)?.(box);
  },
  box: node => boxes.at.get(node) ?? { x: 10, y: 20, width: 100, height: 40 },
  flowBox: node => boxes.box(node),
  scroll: () => null,
  onLayout: (node, listener) => {
    boxes.hears.set(node, listener);
    return () => boxes.hears.delete(node);
  }
};

function build(root: UiChild) {
  const graph = new UiGraph();
  const dispatcher = new UiInputDispatcher();
  const builder = new UiGraphBuilder(graph, { dispatcher, layout: boxes });
  builder.reconcileChildren(graph.root, [root]);
  const node = graph.root.firstChild!;
  const session = dragSessionFor(node);
  const offers: (UiDragOffer | null)[] = [];
  session.onOut = source => offers.push(source?.offer ?? null);
  const send = (type: UiEventType, to = node, pointer?: UiPointerDevice): void => {
    dispatcher.dispatch(new UiPointerEvent(type, 20, 30, 0, undefined, pointer), to);
  };
  return {
    node,
    session,
    offers,
    send,
    rebuild: (next: UiChild) => builder.reconcileChildren(graph.root, [next]),
    /** The pointer comes to rest on a node. */
    rest: (on = node) => {
      send(UiEventType.PointerEnter, on);
      vi.advanceTimersByTime(50);
    }
  };
}

const text = (words: string) => ({ text: words });

describe('dragOut', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });
  afterEach(() => {
    vi.useRealTimers();
    boxes.at.clear();
    boxes.hears.clear();
  });

  it('offers its data once the pointer rests on it, and takes it back as the pointer leaves', () => {
    const { offers, send } = build(Box({ modifiers: [dragOut({ data: { text: 'Total', url: 'https://a.test/' } })] }));
    send(UiEventType.PointerEnter);
    expect(offers).toEqual([]);
    vi.advanceTimersByTime(50);
    expect(offers).toEqual([
      {
        id: expect.any(Number),
        text: 'Total',
        url: 'https://a.test/',
        files: [],
        box: { x: 10, y: 20, width: 100, height: 40 }
      }
    ]);
    send(UiEventType.PointerLeave);
    expect(offers.at(-1)).toBeNull();
  });

  it('asks nothing of an element the pointer only crosses, and at once of one that is pressed', () => {
    const data = vi.fn(() => text('row'));
    const { offers, send } = build(Box({ modifiers: [dragOut({ data })] }));
    send(UiEventType.PointerEnter);
    send(UiEventType.PointerLeave);
    vi.advanceTimersByTime(500);
    expect(data).not.toHaveBeenCalled();
    send(UiEventType.PointerEnter);
    send(UiEventType.PointerDown);
    expect(offers).toHaveLength(1);
    vi.advanceTimersByTime(500);
    expect(data).toHaveBeenCalledTimes(1);
  });

  it('gives each file a Blob and a media type', async () => {
    const { offers, rest } = build(
      Box({
        modifiers: [
          dragOut({
            data: {
              files: [
                { name: 'a.csv', mediaType: 'text/csv', bytes: new Uint8Array([97, 44, 98]) },
                { name: 'b.png', bytes: new Blob(['x'], { type: 'image/png' }) },
                { name: 'c.bin', path: '/data/c.bin' }
              ]
            }
          })
        ]
      })
    );
    rest();
    const files = offers[0]!.files;
    expect(files.map(file => [file.name, file.mediaType, file.path])).toEqual([
      ['a.csv', 'text/csv', undefined],
      ['b.png', 'image/png', undefined],
      ['c.bin', 'application/octet-stream', '/data/c.bin']
    ]);
    expect(await files[0]!.bytes!.text()).toBe('a,b');
    expect(files[2]!.bytes).toBeUndefined();
  });

  it('waits for data that comes later, and drops an answer that comes too late', async () => {
    const answers: ((content: { text: string }) => void)[] = [];
    const { offers, send, rest } = build(
      Box({ modifiers: [dragOut({ data: () => new Promise(resolve => answers.push(resolve)) })] })
    );
    rest();
    expect(offers).toEqual([]);
    send(UiEventType.PointerLeave);
    rest();
    answers[0]!({ text: 'old' });
    await Promise.resolve();
    expect(offers).toEqual([]);
    answers[1]!({ text: 'new' });
    await Promise.resolve();
    expect(offers.map(offer => offer?.text)).toEqual(['new']);
  });

  it('offers nothing for null, for nothing in it, and to a finger', () => {
    for (const data of [() => null, {}, { files: [] }]) {
      const { offers, rest } = build(Box({ modifiers: [dragOut({ data })] }));
      rest();
      expect(offers).toEqual([]);
    }
    const { offers, send } = build(Box({ modifiers: [dragOut({ data: text('a') })] }));
    send(UiEventType.PointerEnter, undefined, { id: 1, kind: 'touch' });
    send(UiEventType.PointerDown, undefined, { id: 1, kind: 'touch' });
    vi.advanceTimersByTime(500);
    expect(offers).toEqual([]);
  });

  it('offers the innermost of two, and the outer one again after it', () => {
    const { node, offers, send, rest } = build(
      Box({ modifiers: [dragOut({ data: text('card') })] }, Box({ modifiers: [dragOut({ data: text('picture') })] }))
    );
    const inner = node.firstChild!;
    rest(inner);
    rest(node);
    expect(offers.map(offer => offer?.text)).toEqual(['picture']);
    send(UiEventType.PointerLeave, inner);
    expect(offers.map(offer => offer?.text)).toEqual(['picture', 'card']);
  });

  it('offers new data given while the pointer is on it', () => {
    const { offers, rest, rebuild } = build(Box({ modifiers: [dragOut({ data: text('1') })] }));
    rest();
    rebuild(Box({ modifiers: [dragOut({ data: text('2') })] }));
    expect(offers.map(offer => offer?.text)).toEqual(['1', undefined, '2']);
    expect(offers[2]!.id).not.toBe(offers[0]!.id);
  });

  it('writes `dragging` while it is carried, and says how it ended', () => {
    const ends: DragOutEnd[] = [];
    const { node, session, offers, send, rest } = build(
      Box({
        modifiers: [dragOut({ data: text('a'), dragging: { opacity: 0.5 }, onEnd: end => ends.push(end) })]
      })
    );
    rest();
    const { id } = offers[0]!;
    session.out!.heard({ type: 'dragOut', id: id + 1, phase: 'start', x: 0, y: 0 });
    expect(node.getProperty('opacity')).not.toBe(0.5);
    session.out!.heard({ type: 'dragOut', id, phase: 'start', x: 20, y: 30 });
    expect(node.getProperty('opacity')).toBe(0.5);
    // The platform has the pointer: a hover that goes is not a drag that goes.
    send(UiEventType.PointerLeave);
    expect(session.out).not.toBeNull();
    session.out!.heard({ type: 'dragOut', id, phase: 'end', effect: 'copy' });
    expect(ends).toEqual([{ effect: 'copy', inside: null }]);
    expect(node.getProperty('opacity')).not.toBe(0.5);
    expect(session.out).toBeNull();
  });

  it('is taken by a drop zone of the application, given a payload', () => {
    const drops: unknown[] = [];
    const ends: DragOutEnd[] = [];
    const zone = (accepts: string) =>
      dropTarget({
        accepts,
        onDrop: payload => {
          drops.push(payload.data);
          return 'link';
        }
      });
    const { node, session, offers, rest } = build(
      Box(
        {},
        Box({
          modifiers: [
            dragOut({ data: text('a'), payload: { type: 'desk/order', data: 7 }, onEnd: end => ends.push(end) })
          ]
        }),
        Box({ modifiers: [zone('desk/order')] })
      )
    );
    const source = node.firstChild!;
    const target = source.nextSibling!;
    boxes.place(target, { x: 200, y: 0, width: 100, height: 100 });
    rest(source);
    const about = { type: 'dragOut', id: offers[0]!.id } as const;
    const { out } = session;
    out!.heard({ ...about, phase: 'start', x: 20, y: 30 });
    out!.heard({ ...about, phase: 'over', x: 150, y: 30 });
    expect(session.accepted).toBe(false);
    out!.heard({ ...about, phase: 'over', x: 250, y: 30 });
    expect(session.accepted).toBe(true);
    // Out of the window, and back.
    out!.heard({ ...about, phase: 'leave' });
    expect(session.state).toBeNull();
    out!.heard({ ...about, phase: 'over', x: 250, y: 30 });
    out!.heard({ ...about, phase: 'drop', x: 250, y: 30 });
    out!.heard({ ...about, phase: 'end', effect: 'copy' });
    expect(drops).toEqual([7]);
    expect(ends).toEqual([{ effect: 'copy', inside: { node: target, effect: 'link' } }]);
  });

  it('is taken by no zone without a payload, and leaves nothing behind when it goes', () => {
    const { session, offers, rest, rebuild } = build(
      Box({ modifiers: [dragOut({ data: text('a') }), dropTarget({ accepts: () => true, onDrop: () => {} })] })
    );
    rest();
    session.out!.heard({ type: 'dragOut', id: offers[0]!.id, phase: 'start', x: 0, y: 0 });
    session.out!.heard({ type: 'dragOut', id: offers[0]!.id, phase: 'over', x: 20, y: 30 });
    expect(session.state).toBeNull();
    rebuild(Box({}));
    expect(session.out).toBeNull();
    expect(offers.at(-1)).toBeNull();
  });
});

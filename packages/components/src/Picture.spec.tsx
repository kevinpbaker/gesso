import { describe, expect, it } from 'vitest';
import { BehaviorSubject, map } from 'rxjs';

import { renderTest } from 'gesso-testing';
import type { UiNode } from 'gesso-core';

import { Picture } from './Picture';

/**
 * `Picture` asks for its picture when it is laid out and in view, at its
 * size in device pixels, and shows it when it lands. The picture worker
 * here answers each draw with a stand-in bitmap of the size asked for.
 */

interface Draw {
  readonly type: 'draw' | 'cancel' | 'fonts';
  readonly id: number;
  readonly name: string;
  readonly inputs: Record<string, unknown>;
  readonly width: number;
  readonly height: number;
  readonly scale: number;
}

/** The render worker's end of a channel whose other end answers every draw it is not told to cancel. */
function pictureWorker(options: { answer?: boolean } = {}) {
  const received: Draw[] = [];
  const listeners = new Set<(event: MessageEvent) => void>();
  const answer = (draw: Draw): void => {
    const bitmap = { width: draw.width * draw.scale, height: draw.height * draw.scale, close() {} };
    for (const listener of listeners) {
      listener({ data: { type: 'drawn', id: draw.id, bitmap } } as MessageEvent);
    }
  };
  const port = {
    postMessage(message: Draw) {
      received.push(message);
      if (message.type === 'draw' && options.answer !== false) {
        queueMicrotask(() => answer(message));
      }
    },
    addEventListener(_type: 'message', listener: (event: MessageEvent) => void) {
      listeners.add(listener);
    },
    removeEventListener(_type: 'message', listener: (event: MessageEvent) => void) {
      listeners.delete(listener);
    },
    start() {}
  };
  return { port: port as unknown as MessagePort, received, answer };
}

const flush = (): Promise<void> => new Promise(resolve => setTimeout(resolve, 0));

describe('Picture', () => {
  it('asks for its picture at its size in device pixels, and shows it when it lands', async () => {
    const worker = pictureWorker();
    let node: UiNode | null = null;
    const ui = renderTest(
      <column>
        <Picture of="FlowStep" inputs={{ title: 'Pay' }} width={120} height={80} ref={each => (node = each)} />
      </column>,
      { dpr: 2, pictures: { port: worker.port } }
    );
    ui.frame();
    await flush();
    ui.frame();

    const draws = worker.received.filter(message => message.type === 'draw');
    expect(draws).toHaveLength(1);
    expect(draws[0]).toMatchObject({ name: 'FlowStep', inputs: { title: 'Pay' }, width: 120, height: 80, scale: 2 });
    expect(node!.properties.get('image')).toMatchObject({ width: 240, height: 160 });
    // The placeholder is gone once the picture covers the box.
    expect(node!.properties.get('backgroundColor')).toBeUndefined();
  });

  it('shows the placeholder until the picture lands, and draws it again when its inputs change', async () => {
    const worker = pictureWorker({ answer: false });
    const title = new BehaviorSubject('Pay');
    let node: UiNode | null = null;
    const ui = renderTest(
      <Picture
        of="FlowStep"
        inputs={title.pipe(map(text => ({ title: text })))}
        width={120}
        height={80}
        ref={each => (node = each)}
      />,
      { pictures: { port: worker.port } }
    );
    ui.frame();
    await flush();

    expect(node!.properties.get('image')).toBeUndefined();
    expect(node!.properties.get('backgroundColor')).toBe('controlBackground');

    title.next('Ship');
    ui.frame();

    const asked = worker.received.filter(message => message.type !== 'fonts').map(message => message.type);
    // The first, never drawn, is cancelled; the new one asked for.
    expect(asked).toEqual(['draw', 'cancel', 'draw']);
    expect(worker.received.at(-1)).toMatchObject({ inputs: { title: 'Ship' } });
  });

  it('asks for nothing while it is out of view', async () => {
    const worker = pictureWorker();
    const ui = renderTest(
      <scrollview height={200}>
        <column>
          <box height={3000} />
          <Picture of="FlowStep" width={120} height={80} />
        </column>
      </scrollview>,
      { pictures: { port: worker.port } }
    );
    ui.frame();
    await flush();
    ui.frame();

    expect(worker.received.filter(message => message.type === 'draw')).toEqual([]);
  });
});

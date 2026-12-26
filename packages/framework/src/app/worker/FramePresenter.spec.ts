import { describe, expect, it } from 'vitest';

import type { SurfaceShellUpdate } from '../../surfaces/SurfaceProtocol';
import { FramePresenter, type FrameCopy } from './FramePresenter';
import type { RuntimeToShellMessage } from './RenderWorkerProtocol';

interface FakeBitmap {
  readonly frame: number;
  closed: boolean;
  close(): void;
}

function setup(onCpu?: boolean) {
  const canvas = { width: 40, height: 30, frame: 1 };
  const sent: { message: RuntimeToShellMessage; transfer: Transferable[] }[] = [];
  const drawn: unknown[] = [];
  const copies: FrameCopy[] = [];
  const settings: unknown[] = [];
  const presenter = new FramePresenter(
    canvas,
    (message, transfer) => sent.push({ message, transfer }),
    (width, height) => {
      const copy: FrameCopy = {
        width,
        height,
        getContext: (_, asked) => {
          settings.push(asked);
          return {
            globalCompositeOperation: 'source-over',
            drawImage: (source: unknown) => drawn.push(source)
          } as unknown as OffscreenCanvasRenderingContext2D;
        },
        transferToImageBitmap: () => {
          const bitmap: FakeBitmap = {
            frame: canvas.frame,
            closed: false,
            close() {
              this.closed = true;
            }
          };
          return bitmap as unknown as ImageBitmap;
        }
      };
      copies.push(copy);
      return copy;
    },
    false,
    onCpu
  );
  const change = (name: string): { update: SurfaceShellUpdate; transfer: Transferable[] } => ({
    update: { surfaces: [], layers: [], drops: [], name } as unknown as SurfaceShellUpdate,
    transfer: [name as unknown as Transferable]
  });
  const names = (message: RuntimeToShellMessage): string[] =>
    message.type === 'present'
      ? message.surfaces.map(update => (update as unknown as { name: string }).name)
      : message.type === 'surfaces'
        ? [(message.update as unknown as { name: string }).name]
        : [];
  return { canvas, sent, drawn, copies, settings, presenter, change, names };
}

describe('FramePresenter', () => {
  it('sends a frame copied whole from the canvas, with its change to the surfaces and their bitmaps', () => {
    const { canvas, sent, drawn, presenter, change, names } = setup();
    presenter.frame(change('a'));
    expect(drawn).toEqual([canvas]);
    expect(sent).toHaveLength(1);
    const [{ message, transfer }] = sent;
    expect(message.type).toBe('present');
    expect(names(message)).toEqual(['a']);
    expect(transfer).toEqual([(message as { bitmap: ImageBitmap }).bitmap, 'a']);
  });

  it('sends each frame as it is drawn, up to three unanswered', () => {
    const { canvas, sent, presenter, change, names } = setup();
    for (const name of ['a', 'b', 'c']) {
      presenter.frame(change(name));
      canvas.frame++;
    }
    expect(sent.map(each => names(each.message))).toEqual([['a'], ['b'], ['c']]);
  });

  it('owes a page that falls behind the newest picture, sent on its next answer with every change since', () => {
    const { canvas, sent, presenter, change, names } = setup();
    for (const name of ['a', 'b', 'c']) {
      presenter.frame(change(name));
    }
    canvas.frame = 4;
    presenter.frame(change('d'));
    canvas.frame = 5;
    presenter.frame(change('e'));
    presenter.between(change('tiles'));
    expect(sent).toHaveLength(3);
    canvas.frame = 6;
    presenter.shown();
    expect(sent).toHaveLength(4);
    const last = sent[3]!.message as unknown as { bitmap: FakeBitmap };
    // The canvas as it stands at the answer: every frame drawn since.
    expect(last.bitmap.frame).toBe(6);
    expect(names(sent[3]!.message)).toEqual(['d', 'e', 'tiles']);
    presenter.shown();
    expect(sent).toHaveLength(4);
  });

  it('sends a change between frames at once while no picture is owed', () => {
    const { sent, presenter, change, names } = setup();
    presenter.between(change('tiles'));
    presenter.frame(change('a'));
    presenter.between(change('more'));
    expect(sent.map(each => each.message.type)).toEqual(['surfaces', 'present', 'surfaces']);
    expect(sent.map(each => names(each.message))).toEqual([['tiles'], ['a'], ['more']]);
  });

  it('sends the changes of a frame that drew nothing on the canvas alone, with no copy', () => {
    const { sent, drawn, presenter, change } = setup();
    presenter.frame(change('tiles'), false);
    expect(drawn).toHaveLength(0);
    expect(sent.map(each => each.message.type)).toEqual(['surfaces']);
  });

  it('holds the changes of a frame that drew nothing behind a picture owed', () => {
    const { canvas, sent, presenter, change, names } = setup();
    for (const name of ['a', 'b', 'c', 'd']) {
      presenter.frame(change(name));
    }
    presenter.frame(change('pan'), false);
    expect(sent).toHaveLength(3);
    canvas.frame = 9;
    presenter.shown();
    expect(names(sent[3]!.message)).toEqual(['d', 'pan']);
  });

  it('sends the changes of a frame with no canvas to copy without a picture', () => {
    const { canvas, sent, presenter, change } = setup();
    canvas.width = 0;
    presenter.frame(change('a'));
    expect(sent.map(each => each.message.type)).toEqual(['surfaces']);
  });

  it('sizes its copy to the canvas', () => {
    const { canvas, copies, presenter } = setup();
    presenter.frame(null);
    canvas.width = 80;
    presenter.frame(null);
    expect(copies).toHaveLength(1);
    expect(copies[0]!.width).toBe(80);
  });

  it('keeps its copy on the processor when the canvas is there', () => {
    for (const [onCpu, asked] of [
      [undefined, { alpha: true }],
      [true, { alpha: true, willReadFrequently: true }]
    ] as const) {
      const { presenter, settings } = setup(onCpu);
      presenter.frame(null);
      expect(settings).toEqual([asked]);
    }
  });
});

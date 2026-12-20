import { describe, expect, it, vi } from 'vitest';

import type { SurfaceShellUpdate } from '../../surfaces/SurfaceProtocol';
import { FramePresenter, type FrameCopy } from './FramePresenter';
import type { RuntimeToShellMessage } from './RenderWorkerProtocol';

interface FakeBitmap {
  readonly frame: number;
  closed: boolean;
  close(): void;
}

function setup() {
  const canvas = { width: 40, height: 30, frame: 1 };
  const sent: { message: RuntimeToShellMessage; transfer: Transferable[] }[] = [];
  const drawn: unknown[] = [];
  const copies: FrameCopy[] = [];
  const presenter = new FramePresenter(
    canvas,
    (message, transfer) => sent.push({ message, transfer }),
    (width, height) => {
      const copy: FrameCopy = {
        width,
        height,
        getContext: () =>
          ({
            globalCompositeOperation: 'source-over',
            drawImage: (source: unknown) => drawn.push(source)
          }) as unknown as OffscreenCanvasRenderingContext2D,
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
    }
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
  return { canvas, sent, drawn, copies, presenter, change, names };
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

  it('sends one frame at a time: one drawn meanwhile waits, and a newer one takes its place with both changes', () => {
    const { canvas, sent, presenter, change, names } = setup();
    presenter.frame(change('a'));
    canvas.frame = 2;
    presenter.frame(change('b'));
    canvas.frame = 3;
    presenter.frame(change('c'));
    expect(sent).toHaveLength(1);
    presenter.shown();
    expect(sent).toHaveLength(2);
    const last = sent[1]!.message as unknown as { bitmap: FakeBitmap };
    expect(last.bitmap.frame).toBe(3);
    expect(names(sent[1]!.message)).toEqual(['b', 'c']);
    presenter.shown();
    expect(sent).toHaveLength(2);
  });

  it('closes a waiting frame a newer one replaces', () => {
    const { canvas, presenter, change } = setup();
    presenter.frame(change('a'));
    const bitmaps: FakeBitmap[] = [];
    const spy = vi.spyOn(FramePresenter.prototype as unknown as { take(): ImageBitmap }, 'take');
    canvas.frame = 2;
    presenter.frame(null);
    bitmaps.push(spy.mock.results[0]!.value as FakeBitmap);
    canvas.frame = 3;
    presenter.frame(null);
    spy.mockRestore();
    expect(bitmaps[0]!.closed).toBe(true);
  });

  it('sends a change between frames at once, and after a frame that waits only behind it', () => {
    const { canvas, sent, presenter, change, names } = setup();
    presenter.between(change('tiles'));
    expect(sent.map(each => each.message.type)).toEqual(['surfaces']);
    presenter.frame(change('a'));
    // In flight, nothing waiting: it follows the frame out now.
    presenter.between(change('more'));
    expect(sent.map(each => names(each.message))).toEqual([['tiles'], ['a'], ['more']]);
    canvas.frame = 2;
    presenter.frame(change('b'));
    presenter.between(change('after'));
    expect(sent).toHaveLength(3);
    presenter.shown();
    expect(names(sent[3]!.message)).toEqual(['b', 'after']);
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
    presenter.shown();
    presenter.frame(null);
    expect(copies).toHaveLength(1);
    expect(copies[0]!.width).toBe(80);
  });
});

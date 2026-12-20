import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { darkTheme, type UiChild } from 'gesso-core';

import type { FontFamilyDeclaration } from '../app/FontService';
import { mockCanvas } from '../app/RuntimeTestUtils';
import type { Inputs } from '../FunctionComponent';
import { definePictures } from './definePictures';
import { PictureChannel } from './PictureChannel';
import type { RenderToPictureMessage } from './PictureProtocol';
import { PICTURE_MEMORY_BUDGET, PictureService } from './PictureService';
import { servePictures } from './pictureRoot';

/**
 * Named pictures, drawn by a picture worker (`servePictures`) over a
 * channel, or on this thread when there is none. The channel here is an
 * in-memory pair of ports, since a spec's bitmaps are stand-ins that
 * cannot be transferred; the canvas is the mock one, so what is checked
 * is what was drawn, when and at what size, not the pixels.
 */

interface FakeBitmap {
  readonly width: number;
  readonly height: number;
  closed: boolean;
  close(): void;
}

/** One end of an in-memory channel: what is posted reaches the other end's listeners a microtask later. */
class FakePort {
  other!: FakePort;
  readonly sent: unknown[] = [];
  private readonly listeners = new Set<(event: MessageEvent) => void>();
  postMessage(data: unknown): void {
    this.sent.push(data);
    queueMicrotask(() => {
      for (const listener of this.other.listeners) {
        listener({ data } as MessageEvent);
      }
    });
  }
  addEventListener(_type: 'message', listener: (event: MessageEvent) => void): void {
    this.listeners.add(listener);
  }
  removeEventListener(_type: 'message', listener: (event: MessageEvent) => void): void {
    this.listeners.delete(listener);
  }
  start(): void {}
}

function channelPair(): [FakePort, FakePort] {
  const a = new FakePort();
  const b = new FakePort();
  a.other = b;
  b.other = a;
  return [a, b];
}

/** The pictures drawn, by name and input, in the order their bodies ran. */
let drawn: string[] = [];

function Swatch(inputs: Inputs<{ label: string }>): UiChild {
  drawn.push(`Swatch ${inputs.label.value}`);
  return <box width={20} height={20} backgroundColor="primary" />;
}

const pictures = definePictures({ Swatch });

/** Settles the microtasks and timers a picture takes, on real timers. */
const settle = (ms = 20): Promise<void> => new Promise(resolve => setTimeout(resolve, ms));

/** Waits until `check` holds, on real timers. */
async function until(check: () => boolean, ms = 3000): Promise<void> {
  const end = Date.now() + ms;
  while (!check()) {
    if (Date.now() > end) {
      throw new Error('timed out');
    }
    await settle(5);
  }
}

describe('pictures', () => {
  const bitmaps: FakeBitmap[] = [];
  beforeEach(() => {
    drawn = [];
    bitmaps.length = 0;
    class FakeOffscreen {
      constructor(width: number, height: number) {
        return Object.assign(mockCanvas(width, height), {
          transferToImageBitmap: () => {
            const bitmap: FakeBitmap = {
              width,
              height,
              closed: false,
              close() {
                this.closed = true;
              }
            };
            bitmaps.push(bitmap);
            return bitmap;
          }
        });
      }
    }
    vi.stubGlobal('OffscreenCanvas', FakeOffscreen);
  });
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  /** A runtime's channel to a picture worker serving `pictures`, at a pixel ratio of 2. */
  function withWorker(fonts: FontFamilyDeclaration[] = []) {
    const [render, worker] = channelPair();
    servePictures(pictures, worker as unknown as MessagePort);
    const channel = new PictureChannel();
    channel.port = render as unknown as MessagePort;
    channel.pixelRatio = () => 2;
    channel.colorScheme = () => 'dark';
    channel.fonts = () => fonts;
    return { channel, service: PictureService.of(channel), sent: render.sent as RenderToPictureMessage[] };
  }

  const ask = (label: string, priority = 0, width = 40, height = 30) => ({
    name: 'Swatch',
    inputs: { label },
    version: undefined,
    width,
    height,
    theme: darkTheme,
    priority
  });

  it('draws a picture on the picture worker at device pixels, in the theme and scheme it is shown in', async () => {
    const { service, sent } = withWorker();
    const got: FakeBitmap[] = [];

    service.request(ask('a'), bitmap => got.push(bitmap as unknown as FakeBitmap));
    await until(() => got.length === 1);

    expect(drawn).toEqual(['Swatch a']);
    expect(got[0]).toMatchObject({ width: 80, height: 60 });
    expect(sent[0]).toMatchObject({ type: 'draw', scale: 2, colorScheme: 'dark', theme: darkTheme });
  });

  it('draws one picture for every place that shows it, and hands a drawn one over at once', async () => {
    const { service } = withWorker();
    const got: string[] = [];
    service.request(ask('a'), () => got.push('first'));
    service.request(ask('a'), () => got.push('second'));
    await until(() => got.length === 2);

    service.request(ask('a'), () => got.push('third'));

    expect(got).toEqual(['first', 'second', 'third']);
    expect(drawn).toEqual(['Swatch a']);
  });

  it('draws what is in view before what is near it, and not what left view before its turn', async () => {
    const { service } = withWorker();
    const got: string[] = [];
    // The worker starts on the first at once; the others wait their turn.
    service.request(ask('busy'), () => got.push('busy'));
    service.request(ask('near', 1), () => got.push('near'));
    const gone = service.request(ask('gone', 0), () => got.push('gone'));
    service.request(ask('seen', 0), () => got.push('seen'));
    gone.cancel();

    await until(() => got.length === 3);
    await settle();

    expect(drawn).toEqual(['Swatch busy', 'Swatch seen', 'Swatch near']);
  });

  it('sends the fonts the application declared before the first picture', async () => {
    const inter: FontFamilyDeclaration = { family: 'Inter', faces: [{ source: 'inter.woff2' }] };
    const { service, sent } = withWorker([inter]);
    service.request(ask('a'), () => {});

    expect(sent.map(message => message.type)).toEqual(['fonts', 'draw']);
    expect(sent[0]).toMatchObject({ fonts: [inter] });
  });

  it('lets go of the least recently shown pictures no one shows, past its memory budget', async () => {
    const { service } = withWorker();
    // Each is 2400 × 2400 device pixels: 23 MB.
    const side = 1200;
    const each = side * 2 * side * 2 * 4;
    const count = Math.floor(PICTURE_MEMORY_BUDGET / each) + 2;
    const tickets = [];
    const shown: FakeBitmap[] = [];
    for (let index = 0; index < count; index++) {
      tickets.push(
        service.request(ask(`p${index}`, 0, side, side), bitmap => shown.push(bitmap as unknown as FakeBitmap))
      );
      await until(() => shown.length === index + 1);
    }
    for (const ticket of tickets) {
      ticket.cancel();
    }

    expect(service.keptBytes).toBeLessThanOrEqual(PICTURE_MEMORY_BUDGET);
    // The first shown went first.
    expect(shown[0]!.closed).toBe(true);
    expect(shown.at(-1)!.closed).toBe(false);
  });

  it('draws on this thread, from the pictures it was given, when there is no picture worker', async () => {
    const channel = new PictureChannel();
    channel.load = async () => pictures;
    const service = PictureService.of(channel);
    const got: FakeBitmap[] = [];

    service.request(ask('here'), bitmap => got.push(bitmap as unknown as FakeBitmap));
    await until(() => got.length === 1);

    expect(drawn).toEqual(['Swatch here']);
    expect(got[0]).toMatchObject({ width: 40, height: 30 });
  });

  it('says once that a picture has nowhere to be drawn', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const service = PictureService.of(new PictureChannel());
    service.request(ask('a'), () => {});
    service.request(ask('b'), () => {});

    expect(warn).toHaveBeenCalledTimes(1);
    expect(String(warn.mock.calls[0]![0])).toContain('nowhere to be drawn');
    warn.mockRestore();
  });

  it('closes every picture kept when the runtime goes', async () => {
    const { service } = withWorker();
    const got: unknown[] = [];
    service.request(ask('a'), bitmap => got.push(bitmap));
    await until(() => got.length === 1);

    service.dispose();

    expect(bitmaps.every(bitmap => bitmap.closed)).toBe(true);
  });

  it('keeps theme in step: a picture in another theme is another picture', async () => {
    const { service } = withWorker();
    const got: unknown[] = [];
    service.request(ask('a'), bitmap => got.push(bitmap));
    service.request({ ...ask('a'), theme: undefined }, bitmap => got.push(bitmap));
    await until(() => got.length === 2);

    expect(drawn).toEqual(['Swatch a', 'Swatch a']);
  });
});

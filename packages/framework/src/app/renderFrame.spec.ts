import { BehaviorSubject, from, map, NEVER } from 'rxjs';
import { describe, expect, it, vi } from 'vitest';

import {
  Box,
  Column,
  createElement,
  UiNodeType,
  Row,
  ScrollView,
  percent,
  DefaultImageResolver,
  DefaultSvgResolver,
  Text,
  darkTheme,
  defineModifier,
  fade,
  imageSource,
  motion,
  slideUp,
  type UiNode,
  type ImageResolver,
  type UiChild,
  type UiImage,
  type UiProvision
} from 'gesso-core';
import { LayoutEngine } from 'gesso-core/internal';
import { Component } from '../Component';
import { createComponent } from '../createComponent';
import { Inject } from '../decorators';
import { internalState } from '../InternalState';
import { show } from '../show';
import { MediaService } from './MediaService';
import { mockCanvas } from './RuntimeTestUtils';
import { renderFrame, type PictureCanvas } from './renderFrame';

/**
 * `renderFrame` over the mock canvas: what it sizes the frame to, and
 * what it hands back. The pixels themselves need a browser, and are
 * checked there.
 */

/** The mock canvas with a PNG to read back, and the sizes it was given. */
function canvases() {
  const made: PictureCanvas[] = [];
  const createCanvas = (width: number, height: number): PictureCanvas => {
    const canvas = Object.assign(mockCanvas(width, height), {
      convertToBlob: async () => new Blob([new Uint8Array([137, 80, 78, 71])], { type: 'image/png' })
    });
    made.push(canvas);
    return canvas;
  };
  return { made, createCanvas };
}

describe('renderFrame', () => {
  it('is as tall as its content, at the width asked for, and hands back the PNG', async () => {
    const { made, createCanvas } = canvases();
    const frame = await renderFrame(Column(Box({ height: 120 }), Text({ text: 'Settings' })), {
      width: 390,
      scale: 2,
      createCanvas,
      settleMs: 200
    });

    expect(frame.width).toBe(390);
    expect(frame.height).toBeGreaterThan(120);
    expect(frame.height).toBeLessThan(200);
    expect(frame.clipped).toBe(false);
    expect([...frame.png]).toEqual([137, 80, 78, 71]);
    // Resized to the content, in device pixels.
    expect(made[0]!.width).toBe(780);
    expect(made[0]!.height).toBe(frame.height * 2);
  });

  it('draws a picture shown smaller than its file from a smooth copy, at its first frame', async () => {
    // A still drawn once never asked for the same size twice, so a picture shrunk to its box was the raw low-quality
    // tap, with stepped edges where Chrome smooths (budsense-mockz D17: an 834 px PNG in a 259 px media card, 1.4%).
    const copies: { width: number; height: number; quality: unknown }[] = [];
    const copy = { width: 50, height: 50, close() {} };
    class FakeOffscreen {
      readonly width: number;
      readonly height: number;
      constructor(width: number, height: number) {
        this.width = width;
        this.height = height;
      }
      getContext() {
        const made = { width: this.width, height: this.height, quality: undefined as unknown };
        copies.push(made);
        return {
          set imageSmoothingQuality(value: unknown) {
            made.quality = value;
          },
          drawImage() {}
        };
      }
      transferToImageBitmap() {
        return copy;
      }
    }
    vi.stubGlobal('OffscreenCanvas', FakeOffscreen);
    try {
      const { createCanvas, made } = canvases();
      const bitmap = { width: 834, height: 834, close() {} } as unknown as UiImage;
      const resolver: ImageResolver = { resolve: async () => bitmap, release: () => {}, dispose: () => {} };
      await renderFrame(Box({ width: 50, height: 50, modifiers: [imageSource({ resolver, source: 'media.png' })] }), {
        width: 100,
        scale: 1,
        createCanvas
      });
      const drawn = (
        (made.at(-1) as unknown as { ctx: { drawImage: unknown } }).ctx.drawImage as ReturnType<typeof vi.fn>
      ).mock.calls.map(call => call[0]);
      expect(copies.some(each => each.width === 50 && each.height === 50 && each.quality === 'high')).toBe(true);
      expect(drawn).toContain(copy);
      expect(drawn).not.toContain(bitmap);
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('waits for a picture still on its way, which asks for no frames while it is', async () => {
    const { createCanvas } = canvases();
    const bitmap = { width: 10, height: 10, close() {} } as unknown as UiImage;
    let arrived = false;
    // Slower than the quiet that otherwise ends the wait, by some way.
    const resolver: ImageResolver = {
      resolve: () =>
        new Promise(resolve =>
          setTimeout(() => {
            arrived = true;
            resolve(bitmap);
          }, 250)
        ),
      release: () => {},
      dispose: () => {}
    };
    let drawnAfterArrival: boolean | undefined;
    const frame = await renderFrame(
      Box({ width: 10, height: 10, modifiers: [imageSource({ resolver, source: 'hero.png' })] }),
      {
        width: 100,
        createCanvas: (width, height) =>
          Object.assign(createCanvas(width, height), {
            convertToBlob: async () => {
              drawnAfterArrival = arrived;
              return new Blob([new Uint8Array([137, 80, 78, 71])], { type: 'image/png' });
            }
          }),
        settleMs: 2000
      }
    );
    expect(frame.width).toBe(100);
    expect(drawnAfterArrival).toBe(true);
  });

  it('waits for a picture past the quiet limit, and names one still on its way when it draws', async () => {
    const bitmap = { width: 10, height: 10, close() {} } as unknown as UiImage;
    // A picture slower than settleMs, as two frames drawn at once make
    // each other's: before, the frame was drawn at settleMs without it,
    // and nothing said so.
    const slow = (ms: number): ImageResolver => ({
      resolve: () => new Promise(resolve => setTimeout(() => resolve(bitmap), ms)),
      release: () => {},
      dispose: () => {}
    });
    const pictured = (resolver: ImageResolver, source: string) =>
      Box({ width: 10, height: 10, modifiers: [imageSource({ resolver, source })] });
    const drawnWith = (resolver: ImageResolver, source: string, pictureWaitMs?: number) => {
      let drawn = false;
      const { createCanvas } = canvases();
      return renderFrame(pictured(resolver, source), {
        width: 100,
        settleMs: 100,
        ...(pictureWaitMs === undefined ? {} : { pictureWaitMs }),
        createCanvas: (width, height) =>
          Object.assign(createCanvas(width, height), {
            convertToBlob: async () => {
              drawn = true;
              return new Blob([new Uint8Array([137, 80, 78, 71])], { type: 'image/png' });
            }
          })
      }).then(frame => ({ frame, drawn }));
    };
    // Two at once, each picture three times the quiet limit.
    const [first, second] = await Promise.all([drawnWith(slow(300), 'logo.svg.png'), drawnWith(slow(300), 'nav.png')]);
    expect(first.frame.unloaded).toEqual([]);
    expect(second.frame.unloaded).toEqual([]);
    // One that outlasts the picture wait too is drawn, and named: its own, not the other frame's.
    const [late, quick] = await Promise.all([
      drawnWith(slow(600), 'hero.png', 200),
      drawnWith(slow(50), 'icon.png', 200)
    ]);
    expect(late.frame.unloaded).toEqual(['hero.png']);
    expect(quick.frame.unloaded).toEqual([]);
    // The thread counts that load until it lands: let it, so the next spec does not wait on it.
    await new Promise(resolve => setTimeout(resolve, 500));
  });

  it('draws a picture that lands after the quiet limit, not the placeholder it held the frame for', async () => {
    const bitmap = { width: 10, height: 10, close() {} } as unknown as UiImage;
    // A loaded server answers past the quiet limit. Before, the frame stopped the moment the picture landed, with the
    // frame it asked for not run: drawn blank, and named as nothing unloaded (Mockz build_compare, 2026-12-22).
    const late: ImageResolver = {
      resolve: () => new Promise<UiImage>(resolve => setTimeout(() => resolve(bitmap), 150)),
      release: () => {},
      dispose: () => {}
    };
    const { made, createCanvas } = canvases();
    const frame = await renderFrame(
      Box({ width: 10, height: 10, modifiers: [imageSource({ resolver: late, source: 'late.png' })] }),
      {
        // A frame of a set height, as a device frame is: settled once, not again after it is fitted to its content.
        width: 10,
        height: 10,
        settleMs: 100,
        pictureWaitMs: 400,
        createCanvas
      }
    );
    expect(frame.unloaded).toEqual([]);
    const drawn = made.flatMap(
      canvas =>
        (canvas.getContext('2d') as unknown as { drawImage: { mock: { calls: unknown[][] } } }).drawImage.mock.calls
    );
    expect(drawn.some(call => call[0] === bitmap)).toBe(true);
  });

  it('keeps waiting while pictures still land, and stops once none has for the picture wait', async () => {
    const bitmap = { width: 10, height: 10, close() {} } as unknown as UiImage;
    // A cold server under eight compares: each picture lands in turn, 60 ms
    // apart, the last long after the picture wait from the start. Before,
    // the frame stopped at the wait and named every picture still queued.
    let queue = Promise.resolve();
    const inTurn: ImageResolver = {
      resolve: () => {
        const landing = queue.then(() => new Promise<UiImage>(resolve => setTimeout(() => resolve(bitmap), 60)));
        queue = landing.then(() => undefined);
        return landing;
      },
      release: () => {},
      dispose: () => {}
    };
    // One stuck far past the wait, beside them.
    const never: ImageResolver = {
      resolve: () => new Promise<UiImage>(resolve => setTimeout(() => resolve(bitmap), 900)),
      release: () => {},
      dispose: () => {}
    };
    const draw = (children: ReturnType<typeof Box>[], pictureWaitMs: number) => {
      const { createCanvas } = canvases();
      return renderFrame(Box({ width: 200, height: 10 }, ...children), {
        width: 200,
        settleMs: 100,
        pictureWaitMs,
        createCanvas: (width, height) =>
          Object.assign(createCanvas(width, height), {
            convertToBlob: async () => new Blob([new Uint8Array([137, 80, 78, 71])], { type: 'image/png' })
          })
      });
    };
    const pictures = (resolver: ImageResolver, count: number, name: string) =>
      Array.from({ length: count }, (_, at) =>
        Box({ width: 10, height: 10, modifiers: [imageSource({ resolver, source: `${name}${at}.png` })] })
      );
    const started = Date.now();
    const all = await draw(pictures(inTurn, 8, 'row'), 150);
    // 8 × 60 ms is 480 ms, three times the wait: every one drawn.
    expect(all.unloaded).toEqual([]);
    expect(Date.now() - started).toBeGreaterThanOrEqual(450);
    // A stuck one is named once the others are in and nothing has landed for the wait.
    const stuck = await draw([...pictures(inTurn, 3, 'icon'), ...pictures(never, 1, 'stuck')], 150);
    expect(stuck.unloaded).toEqual(['stuck0.png']);
    // The thread counts that load until it lands: let it, so the next spec does not wait on it.
    await new Promise(resolve => setTimeout(resolve, 900));
  });

  it('names a picture that failed, with why, beside one that landed', async () => {
    const bitmap = { width: 10, height: 10, close() {} } as unknown as UiImage;
    // A failed picture draws its placeholder, a grey box: before, the frame
    // said nothing, and a compare against it reported the hole as a change.
    const resolver: ImageResolver = {
      resolve: source =>
        source === 'nav.svg.png'
          ? Promise.reject(new Error('Fetching nav.svg.png failed with 503 Service Unavailable.'))
          : Promise.resolve(bitmap),
      release: () => {},
      dispose: () => {}
    };
    const { createCanvas } = canvases();
    const frame = await renderFrame(
      Box(
        { width: 40, height: 10 },
        Box({ width: 10, height: 10, modifiers: [imageSource({ resolver, source: 'nav.svg.png' })] }),
        Box({ width: 10, height: 10, modifiers: [imageSource({ resolver, source: 'logo.png' })] })
      ),
      {
        width: 100,
        settleMs: 100,
        createCanvas: (width, height) =>
          Object.assign(createCanvas(width, height), {
            convertToBlob: async () => new Blob([new Uint8Array([137, 80, 78, 71])], { type: 'image/png' })
          })
      }
    );
    expect(frame.failed).toEqual(['Fetching nav.svg.png failed with 503 Service Unavailable.']);
    expect(frame.unloaded).toEqual([]);
  });

  it('lays the tree out on its first frame, not once more as the runtime is made', async () => {
    const { createCanvas } = canvases();
    // `layout` is the cold mount pass; a frame lays out through `layoutForFrame`.
    const mountPass = vi.spyOn(LayoutEngine.prototype, 'layout');
    try {
      const frame = await renderFrame(Column(Box({ height: 120 }), Text({ text: 'Settings' })), {
        width: 390,
        createCanvas,
        settleMs: 200
      });
      expect(mountPass).not.toHaveBeenCalled();
      expect(frame.height).toBeGreaterThan(120);
      expect(frame.height).toBeLessThan(200);
    } finally {
      mountPass.mockRestore();
    }
  });

  it('reads pictures and SVG files through the resolvers it is given, and leaves them to the caller', async () => {
    const { createCanvas } = canvases();
    const resolver = new DefaultImageResolver({
      fetch: () => Promise.resolve(new Blob()),
      decode: () => Promise.reject(new Error('nothing decodes in a spec'))
    });
    const vectors = new DefaultSvgResolver({
      fetch: () => Promise.resolve('<svg xmlns="http://www.w3.org/2000/svg"/>')
    });
    const disposed = vi.spyOn(resolver, 'dispose');
    const seen: { images?: unknown; vectors?: unknown } = {};
    class MediaProbe extends Component {
      @Inject(MediaService) media!: MediaService;

      override render(): UiChild {
        seen.images = this.media.images;
        seen.vectors = this.media.vectors;
        return Box({ height: 40 });
      }
    }
    await renderFrame(createComponent(MediaProbe, {}), {
      width: 200,
      media: { resolver, vectors },
      createCanvas,
      settleMs: 200
    });
    expect(seen.images).toBe(resolver);
    expect(seen.vectors).toBe(vectors);
    expect(disposed).not.toHaveBeenCalled();
  });

  it('at a fast pace, never sleeps a frame and still waits for a picture on its way', async () => {
    const { createCanvas } = canvases();
    const bitmap = { width: 10, height: 10, close() {} } as unknown as UiImage;
    let arrived = false;
    const resolver: ImageResolver = {
      resolve: () =>
        new Promise(resolve =>
          setTimeout(() => {
            arrived = true;
            resolve(bitmap);
          }, 250)
        ),
      release: () => {},
      dispose: () => {}
    };
    let drawnAfterArrival: boolean | undefined;
    const timers = vi.spyOn(globalThis, 'setTimeout');
    try {
      await renderFrame(Box({ width: 10, height: 10, modifiers: [imageSource({ resolver, source: 'hero.png' })] }), {
        width: 100,
        pace: 'fast',
        createCanvas: (width, height) =>
          Object.assign(createCanvas(width, height), {
            convertToBlob: async () => {
              drawnAfterArrival = arrived;
              return new Blob([new Uint8Array([137, 80, 78, 71])], { type: 'image/png' });
            }
          }),
        settleMs: 2000
      });
      expect(timers.mock.calls.some(([, ms]) => ms === 16 || ms === 20)).toBe(false);
    } finally {
      timers.mockRestore();
    }
    expect(drawnAfterArrival).toBe(true);
  });

  it('with awaitFirstValues, draws a component whose Observable waits on a fetch once it lands', async () => {
    /** A card that fetches its brush before its first view, made as a design tool makes a screen's element. */
    const card = (fetched: Promise<string>) =>
      createComponent((() => from(fetched).pipe(map(brush => Text({ text: `card ${brush}` })))) as never);
    const drawnWords = async (awaitFirstValues: boolean) => {
      const { createCanvas } = canvases();
      let words: string[] = [];
      const fetched = new Promise<string>(resolve => setTimeout(() => resolve('brush'), 150));
      await renderFrame(Column({}, Text({ text: 'title' }), card(fetched) as UiChild), {
        width: 200,
        height: 100,
        pace: 'fast',
        awaitFirstValues,
        settleMs: 2000,
        createCanvas: (width, height) => {
          const canvas = createCanvas(width, height);
          return Object.assign(canvas, {
            convertToBlob: async () => {
              words = (
                canvas as unknown as { ctx: { fillText: { mock: { calls: unknown[][] } } } }
              ).ctx.fillText.mock.calls.map(call => String(call[0]));
              return new Blob([new Uint8Array([137, 80, 78, 71])], { type: 'image/png' });
            }
          });
        }
      });
      return words;
    };
    // Judged finished by its quiet, it was drawn before the fetch landed.
    expect(await drawnWords(false)).not.toContain('card brush');
    expect(await drawnWords(true)).toContain('card brush');
  });

  it('with awaitFirstValues, draws what it has once settleMs pass when a part never sends', async () => {
    const { createCanvas } = canvases();
    const started = Date.now();
    await renderFrame(Column({}, Text({ text: 'title' }), createComponent((() => NEVER) as never) as UiChild), {
      width: 200,
      height: 100,
      pace: 'fast',
      awaitFirstValues: true,
      settleMs: 300,
      createCanvas
    });
    expect(Date.now() - started).toBeGreaterThanOrEqual(280);
    expect(Date.now() - started).toBeLessThan(2000);
  });

  it('hands back the pixels as a bitmap, without encoding a PNG', async () => {
    const { createCanvas } = canvases();
    const pixels = { width: 200, height: 40, close() {} } as unknown as ImageBitmap;
    const encode = vi.fn();
    const frame = await renderFrame(Box({ height: 40 }), {
      width: 200,
      output: 'bitmap',
      createCanvas: (width, height) =>
        Object.assign(createCanvas(width, height), { convertToBlob: encode, transferToImageBitmap: () => pixels }),
      settleMs: 200
    });
    expect(frame.bitmap).toBe(pixels);
    expect(frame.png.length).toBe(0);
    expect(frame.height).toBe(40);
    expect(encode).not.toHaveBeenCalled();
  });

  it('will not draw a bitmap on a canvas that cannot hand one over', async () => {
    const { createCanvas } = canvases();
    await expect(
      renderFrame(Box({ height: 40 }), { width: 200, output: 'bitmap', createCanvas, settleMs: 200 })
    ).rejects.toThrow('transferToImageBitmap');
  });

  it('lets go of a stream it was given once it is drawn, though the stream lives on', async () => {
    // A worker draws frame after frame with the same theme stream; each
    // frame that stayed subscribed was kept, tree and all, by the stream.
    const { createCanvas } = canvases();
    const shared = new BehaviorSubject<readonly UiProvision[]>([]);
    await renderFrame(Box({ width: 40, height: 40, provide: shared }), {
      width: 100,
      height: 100,
      createCanvas,
      settleMs: 200
    });
    expect(shared.observed).toBe(false);
  });

  it('takes its tree down once it is drawn, so a registry a modifier added to lets go', async () => {
    // As `tourAnchor` does: a module-level registry of the nodes that hold
    // a name, given back in `own`. Left mounted, every frame a worker drew
    // stayed in it, tree and all.
    const registry = new Set<UiNode>();
    const named = defineModifier<string>({
      name: 'named',
      attach(host) {
        registry.add(host.node);
        host.own(() => registry.delete(host.node));
      }
    });
    const { createCanvas } = canvases();
    await renderFrame(
      Column({}, Box({ width: 40, height: 40, modifiers: [named('a')] }), Box({ height: 10, modifiers: [named('b')] })),
      {
        width: 100,
        height: 100,
        createCanvas,
        settleMs: 200
      }
    );
    expect(registry.size).toBe(0);
  });

  it('keeps the height it is given', async () => {
    const { createCanvas } = canvases();
    const frame = await renderFrame(Column({ flex: 1 }, Box({ height: 40 })), {
      width: 1280,
      height: 800,
      createCanvas,
      settleMs: 200
    });
    expect(frame.height).toBe(800);
    expect(frame.clipped).toBe(false);
  });

  it('lays a screen taller than the height it is given out at that height, as the application does', async () => {
    const { createCanvas } = canvases();
    const boxes = new Map<string, { y: number; height: number }>();
    const seen = defineModifier<string>({
      name: 'seen',
      attach(host, key) {
        host.own(() => {
          const box = host.layoutBox();
          if (box !== null) {
            boxes.set(key, { y: box.y, height: box.height });
          }
        });
      }
    });
    // A screen filling its frame, whose middle takes what room is left and clips what it holds.
    const screen = Column(
      { height: percent(100), modifiers: [seen('screen')] },
      Box({ height: 100 }),
      Row(
        { flex: 1, overflow: 'hidden', modifiers: [seen('middle')] },
        Column({ flexShrink: 0, width: 100, height: 2000 })
      ),
      Box({ height: 100, modifiers: [seen('foot')] })
    );
    const frame = await renderFrame(screen, { width: 400, height: 800, createCanvas, settleMs: 200 });
    expect(frame.height).toBe(800);
    expect(boxes.get('screen')?.height).toBe(800);
    expect(boxes.get('middle')?.height).toBe(600);
    expect(boxes.get('foot')?.y).toBe(700);
  });

  it('lengthens a frame to the height it is asked for once settled, measured where it is drawn', async () => {
    const { made, createCanvas } = canvases();
    const asked: { root: UiNode; height: number; inner: number; view: number }[] = [];
    // A screen whose scroller fills the frame, over a page of 1,700.
    const screen = Column(
      { height: percent(100) },
      Box({ height: 100 }),
      ScrollView({ flex: 1 }, Column(Box({ height: 1700 })))
    );
    const frame = await renderFrame(screen, {
      width: 400,
      height: 800,
      scale: 2,
      createCanvas,
      settleMs: 200,
      lengthen: settled => {
        const scroller = settled.root.firstChild!.nextSibling!;
        const view = settled.box(scroller).height;
        const inner = settled.box(scroller.firstChild!).height;
        asked.push({ root: settled.root, height: settled.height, inner, view });
        // As far as the page runs past the fold.
        return settled.height + Math.max(0, inner - view);
      }
    });
    // Laid out at 800, the page ran 1,000 past it; at 1,800 it fits, and the frame stays.
    expect(asked.map(each => each.height)).toEqual([800, 1800]);
    expect(asked[0]!.view).toBe(700);
    expect(asked[1]!.view).toBe(1700);
    expect(asked[0]!.root.type).toBe('column');
    expect(frame.height).toBe(1800);
    expect(made[0]!.height).toBe(3600);
  });

  it('stops lengthening a frame whose answers never settle, and never past maxHeight', async () => {
    const { createCanvas } = canvases();
    const heights: number[] = [];
    const frame = await renderFrame(Column({ height: percent(100) }), {
      width: 200,
      height: 300,
      maxHeight: 100000,
      createCanvas,
      settleMs: 50,
      lengthen: settled => {
        heights.push(settled.height);
        return settled.height + 10;
      }
    });
    expect(heights).toHaveLength(16);
    expect(frame.height).toBe(460);

    const capped = await renderFrame(Column({ height: percent(100) }), {
      width: 200,
      height: 300,
      maxHeight: 1000,
      createCanvas,
      settleMs: 50,
      lengthen: () => 5000
    });
    expect(capped.height).toBe(1000);
  });

  it('keeps the height it is given when lengthen answers it, or nothing', async () => {
    const { createCanvas } = canvases();
    const kept = await renderFrame(Column({ height: percent(100) }), {
      width: 200,
      height: 300,
      createCanvas,
      settleMs: 50,
      lengthen: () => 0
    });
    expect(kept.height).toBe(300);
  });

  it('cuts off content taller than the most it grows to, and says so', async () => {
    const { createCanvas } = canvases();
    const frame = await renderFrame(Box({ height: 5000 }), {
      width: 300,
      maxHeight: 1200,
      createCanvas,
      settleMs: 200
    });
    expect(frame.clipped).toBe(true);
    expect(frame.height).toBe(1200);
  });

  it('mounts a component, in the theme it is given', async () => {
    const { createCanvas } = canvases();
    let seen: unknown;
    function Probe(): UiChild {
      // The first call: the frame is unmounted once drawn, and its refs are then told null.
      return Box({ height: 40, ref: node => (seen ??= node?.environment) });
    }
    const frame = await renderFrame(createComponent(Probe), {
      width: 200,
      theme: darkTheme,
      createCanvas,
      settleMs: 200
    });
    expect(frame.height).toBe(40);
    expect(seen).toBeDefined();
  });

  it("draws an element written with a prop no element has, with all it holds, under a component's Observable children", async () => {
    // D15: a column given borders={…} (the modifier's name) inside a show() was not drawn with its whole card, and
    // nothing said why: the builder's throw went to RxJS as an unhandled error.
    const { createCanvas } = canvases();
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    try {
      const card = () =>
        createElement(UiNodeType.Column, { borders: { bottom: { width: 1, color: 'hoverGray' } } } as never, [
          Box({ height: 20 })
        ]);
      const frame = await renderFrame(Column(Box({ height: 10 }), show(internalState(true), card)), {
        width: 200,
        createCanvas,
        settleMs: 200
      });
      expect(frame.height).toBe(30);
      expect(warn.mock.calls.some(call => String(call[0]).includes("'borders' is not a prop of column"))).toBe(true);
    } finally {
      warn.mockRestore();
    }
  });

  it('says so when the tree throws as it is drawn', async () => {
    const { createCanvas } = canvases();
    function Broken(): UiChild {
      throw new Error('no data');
    }
    await expect(renderFrame(createComponent(Broken), { width: 200, createCanvas, settleMs: 200 })).rejects.toThrow(
      'no data'
    );
  });

  it('draws a lone delayed entrance where it lands, not before it has begun', async () => {
    // Its next frame was asked for on a real timer 120 ms off, which this
    // clock never sees: three quiet frames later the picture was taken,
    // with the entrance not begun and nothing where it was going to be.
    // An undelayed sibling hid it, by asking for every frame meanwhile.
    const { createCanvas } = canvases();
    let entering: UiNode | null = null;
    await renderFrame(
      Column(
        Box({ height: 120 }),
        Box({
          ref: (node: UiNode | null) => (entering = node ?? entering),
          height: 20,
          modifiers: [motion({ initial: [fade, slideUp(12)], duration: 'normal', delay: 120 })]
        })
      ),
      { width: 390, height: 300, createCanvas, settleMs: 500, pace: 'fast' }
    );
    expect(entering!.properties.get('opacity') ?? 1).toBe(1);
  });
});

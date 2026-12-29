import { BehaviorSubject, map } from 'rxjs';
import { describe, expect, it, vi } from 'vitest';

import {
  Box,
  imageSource,
  Text,
  type ImageResolver,
  type UiHoldState,
  type UiHoldUnseen,
  type UiImage,
  type UiNode,
  UiNodeType
} from 'gesso-core';

import { mockCanvas, mountRuntime } from './RuntimeTestUtils';

/**
 * `holdUnseen`: a subtree held while nobody can read it. The scene is a
 * design tool's board: a camera box, moved and scaled by its transform,
 * over one frame, a live screen whose text a clock writes. A board holds
 * hundreds of them; most are out of view, or drawn too small to read.
 */
function mounted(
  view: { x: number; scale: number },
  onChange?: (state: UiHoldState) => void,
  hold?: boolean,
  shown?: BehaviorSubject<boolean>
) {
  const camera = new BehaviorSubject(view);
  const ticks = new BehaviorSubject('tick 0');
  const transform = new BehaviorSubject({ translateX: view.x, translateY: 0, scaleX: view.scale, scaleY: view.scale });
  camera.subscribe(next =>
    transform.next({ translateX: next.x, translateY: 0, scaleX: next.scale, scaleY: next.scale })
  );
  const mount = mountRuntime(
    Box(
      { width: 800, height: 600, overflow: 'hidden', position: 'relative' },
      Box(
        { position: 'absolute', left: 0, top: 0, transform, visible: shown ?? true },
        Box(
          { label: 'frame', width: 390, height: 844, holdUnseen: { belowScale: 0.25, onChange, hold } },
          Text({ text: ticks })
        )
      )
    )
  );
  mount.frame();
  mount.frame();
  const frame = frameNode(mount.runtime.debugRoot());
  return { ...mount, camera, ticks, frame, text: frame.firstChild! };
}

/** The text nodes beneath a node. */
function countText(node: UiNode): number {
  let count = node.type === UiNodeType.Text ? 1 : 0;
  for (let child = node.firstChild; child !== null; child = child.nextSibling) {
    count += countText(child);
  }
  return count;
}

/** The node labelled `frame`, depth first. */
function frameNode(root: UiNode): UiNode {
  const walk = (node: UiNode): UiNode | undefined => {
    if (node.properties.get('label') === 'frame') {
      return node;
    }
    for (let child = node.firstChild; child !== null; child = child.nextSibling) {
      const found = walk(child);
      if (found !== undefined) {
        return found;
      }
    }
    return undefined;
  };
  return walk(root)!;
}

describe('holdUnseen', () => {
  it('leaves a subtree that can be read live', () => {
    const { frame, ticks, clock } = mounted({ x: 0, scale: 1 });
    expect(frame.hold).toBeNull();
    ticks.next('tick 1');
    expect(clock.isPending).toBe(true);
  });

  it('holds it once it is drawn smaller than it can be read, and a write in it asks for no frame', () => {
    const { frame, ticks, camera, clock, frames, text } = mounted({ x: 0, scale: 1 });
    camera.next({ x: 0, scale: 0.1 });
    mountedFrame(clock);
    expect(frame.hold).not.toBeNull();
    const drawn = frames.length;
    ticks.next('tick 1');
    ticks.next('tick 2');
    expect(clock.isPending).toBe(false);
    expect(frames.length).toBe(drawn);
    // The value is written; only what it would set off waits.
    expect(text.properties.get('text')).toBe('tick 2');
  });

  it('holds it once it is out of view', () => {
    const { frame, camera, clock } = mounted({ x: 0, scale: 1 });
    camera.next({ x: 5000, scale: 1 });
    mountedFrame(clock);
    expect(frame.hold).not.toBeNull();
  });

  it('lets it go when it can be read again, and lays out what it missed on the next frame', () => {
    const { runtime, frame, ticks, camera, clock, text } = mounted({ x: 0, scale: 1 });
    const before = runtime.debugLayoutBox(text).width;
    camera.next({ x: 0, scale: 0.1 });
    mountedFrame(clock);
    ticks.next('a much longer line of text than it was');
    mountedFrame(clock);
    expect(runtime.debugLayoutBox(text).width).toBe(before);
    camera.next({ x: 0, scale: 1 });
    mountedFrame(clock);
    expect(frame.hold).toBeNull();
    expect(clock.isPending).toBe(true);
    mountedFrame(clock);
    expect(runtime.debugLayoutBox(text).width).toBeGreaterThan(before);
  });
});

describe('holdUnseen onChange', () => {
  it('is told where it starts, then each time where it stands changes', () => {
    const told: UiHoldState[] = [];
    const { camera, clock } = mounted({ x: 0, scale: 1 }, state => told.push(state));
    expect(told).toEqual(['seen']);
    camera.next({ x: 0, scale: 0.1 });
    mountedFrame(clock);
    camera.next({ x: 0, scale: 0.12 });
    mountedFrame(clock);
    expect(told).toEqual(['seen', 'small']);
    camera.next({ x: 5000, scale: 0.12 });
    mountedFrame(clock);
    expect(told).toEqual(['seen', 'small', 'away']);
    camera.next({ x: 0, scale: 1 });
    mountedFrame(clock);
    expect(told).toEqual(['seen', 'small', 'away', 'seen']);
  });

  it('is told where it starts out of view or drawn small, once', () => {
    const away: UiHoldState[] = [];
    mounted({ x: 5000, scale: 1 }, state => away.push(state));
    expect(away).toEqual(['away']);
    const small: UiHoldState[] = [];
    mounted({ x: 0, scale: 0.1 }, state => small.push(state));
    expect(small).toEqual(['small']);
  });

  it('with hold false, is told where it stands and is not held', () => {
    const told: UiHoldState[] = [];
    const { frame, ticks, camera, clock } = mounted({ x: 0, scale: 1 }, state => told.push(state), false);
    camera.next({ x: 0, scale: 0.1 });
    mountedFrame(clock);
    expect(told).toEqual(['seen', 'small']);
    expect(frame.hold).toBeNull();
    ticks.next('tick 1');
    expect(clock.isPending).toBe(true);
  });

  it('may take the subtree away while it is told, and build it again when it is let go', () => {
    const shown = new BehaviorSubject(true);
    const scale = new BehaviorSubject(1);
    const mount = mountRuntime(
      Box(
        { width: 800, height: 600, overflow: 'hidden', position: 'relative' },
        Box(
          {
            position: 'absolute',
            left: 0,
            top: 0,
            transform: scale.pipe(map(s => ({ scaleX: s, scaleY: s })))
          },
          Box(
            {
              label: 'frame',
              width: 390,
              height: 844,
              holdUnseen: { belowScale: 0.25, onChange: (state: UiHoldState) => shown.next(state === 'seen') }
            },
            shown.pipe(map(show => (show ? Text({ text: 'live' }) : [])))
          )
        )
      )
    );
    mount.frame();
    mount.frame();
    const frame = frameNode(mount.runtime.debugRoot());
    const texts = () => countText(frame);
    expect(texts()).toBe(1);
    scale.next(0.1);
    mountedFrame(mount.clock);
    expect(texts()).toBe(0);
    scale.next(1);
    mountedFrame(mount.clock);
    mountedFrame(mount.clock);
    expect(frame.hold).toBeNull();
    expect(texts()).toBe(1);
  });

  it('keeps where it stood while under a hidden node, and is judged again once that is shown', () => {
    // A design tool's board under its player: laid out and moved, as the player's own layout goes on over it, and
    // nothing of it drawn, so nothing about it can be read until the player closes.
    const told: UiHoldState[] = [];
    const shown = new BehaviorSubject(true);
    const { frame, camera, clock } = mounted({ x: 0, scale: 1 }, state => told.push(state), undefined, shown);
    shown.next(false);
    mountedFrame(clock);
    camera.next({ x: 5000, scale: 0.1 });
    mountedFrame(clock);
    expect(told).toEqual(['seen']);
    expect(frame.hold).toBeNull();
    // Shown again on a frame that lays nothing out.
    shown.next(true);
    mountedFrame(clock);
    expect(told).toEqual(['seen', 'away']);
    expect(frame.hold).not.toBeNull();
  });

  it('is told where it starts under a hidden node, once', () => {
    const told: UiHoldState[] = [];
    mounted({ x: 5000, scale: 1 }, state => told.push(state), undefined, new BehaviorSubject(false));
    expect(told).toEqual(['away']);
  });

  /** A frame whose `holdUnseen` is written again, as a list built again writes it. */
  function rebuilt(first: UiHoldUnseen, x = 0, shown?: BehaviorSubject<boolean>) {
    const how = new BehaviorSubject<UiHoldUnseen>(first);
    const transform = new BehaviorSubject({ translateX: x, translateY: 0 });
    const mount = mountRuntime(
      Box(
        { width: 800, height: 600, overflow: 'hidden', position: 'relative' },
        Box(
          { position: 'absolute', left: 0, top: 0, transform, visible: shown ?? true },
          Box({ label: 'frame', width: 390, height: 300, holdUnseen: how })
        )
      )
    );
    mount.frame();
    mount.frame();
    return { ...mount, how, transform };
  }

  it('tells another onChange in its place where it stands, once, on a frame that lays nothing out', () => {
    const first: UiHoldState[] = [];
    const next: UiHoldState[] = [];
    const { how, transform, clock } = rebuilt({ hold: false, onChange: state => first.push(state) });
    how.next({ hold: false, onChange: state => next.push(state) });
    mountedFrame(clock);
    mountedFrame(clock);
    expect(first).toEqual(['seen']);
    expect(next).toEqual(['seen']);
    transform.next({ translateX: 5000, translateY: 0 });
    mountedFrame(clock);
    expect(first).toEqual(['seen']);
    expect(next).toEqual(['seen', 'away']);
  });

  it('tells it once when where it stands changes on the same frame', () => {
    const next: UiHoldState[] = [];
    const { how, transform, clock } = rebuilt({ onChange: () => {} });
    how.next({ onChange: state => next.push(state) });
    transform.next({ translateX: 5000, translateY: 0 });
    mountedFrame(clock);
    expect(next).toEqual(['away']);
  });

  it('does not tell the same onChange again when only how it is held changes', () => {
    const told: UiHoldState[] = [];
    const onChange = (state: UiHoldState) => told.push(state);
    const { how, clock } = rebuilt({ hold: false, onChange });
    how.next({ hold: true, onChange });
    mountedFrame(clock);
    expect(told).toEqual(['seen']);
  });

  it('tells another onChange where it stood under a hidden node', () => {
    const next: UiHoldState[] = [];
    const shown = new BehaviorSubject(true);
    const { how, clock } = rebuilt({ onChange: () => {} }, 5000, shown);
    shown.next(false);
    mountedFrame(clock);
    how.next({ onChange: state => next.push(state) });
    mountedFrame(clock);
    expect(next).toEqual(['away']);
  });

  it('reports a throw and goes on', () => {
    const error = vi.spyOn(console, 'error').mockImplementation(() => {});
    const { frame, camera, clock } = mounted({ x: 0, scale: 1 }, () => {
      throw new Error('the app broke');
    });
    camera.next({ x: 0, scale: 0.1 });
    mountedFrame(clock);
    expect(frame.hold).not.toBeNull();
    expect(error).toHaveBeenCalledWith('A holdUnseen onChange threw', expect.any(Error));
    error.mockRestore();
  });
});

describe('a frame that threw', () => {
  it('is drawn again once, whole, and not again and again if it keeps throwing', () => {
    const mount = mountRuntime(Box({ width: 40, height: 40, backgroundColor: '#f00' }), {
      start: false,
      allowFrameErrors: true
    });
    const fillRect = mount.canvas.ctx.fillRect;
    const failing = vi.fn(() => {
      throw new Error('the canvas broke');
    });
    mount.canvas.ctx.fillRect = failing;
    mount.runtime.start();
    mount.frame();
    // What it drew before it threw is all the frame collected: one more is asked for.
    expect(mount.clock.isPending).toBe(true);
    mount.frame();
    // It threw again: no more.
    expect(mount.clock.isPending).toBe(false);
    expect(failing).toHaveBeenCalledTimes(2);
    mount.canvas.ctx.fillRect = fillRect;
  });
});

function mountedFrame(clock: { isPending: boolean; tick: (time: number) => void }): void {
  mountedFrame.now += 16;
  if (clock.isPending) {
    clock.tick(mountedFrame.now);
  }
}
mountedFrame.now = 10_000;

describe('pictureListener', () => {
  it('is told current once the frame is drawn, and current again each time a change in it is drawn', () => {
    // Kept pixels go in layer canvases, which the renderer makes as OffscreenCanvases.
    vi.stubGlobal(
      'OffscreenCanvas',
      class {
        constructor(width: number, height: number) {
          return mockCanvas(width, height);
        }
      }
    );
    const told: string[] = [];
    const ticks = new BehaviorSubject('tick 0');
    const mount = mountRuntime(
      Box(
        { width: 800, height: 600 },
        Box(
          { width: 390, height: 300, rasterize: true, pictureListener: state => told.push(state) },
          Text({ text: ticks })
        )
      )
    );
    mount.frame();
    mount.frame();
    expect(told).toEqual(['current']);
    ticks.next('tick 1');
    mountedFrame(mount.clock);
    expect(told).toEqual(['current', 'current']);
    vi.unstubAllGlobals();
  });

  it('is not asked of on a frame that changed no kept picture, nor held or let go anything', () => {
    vi.stubGlobal(
      'OffscreenCanvas',
      class {
        constructor(width: number, height: number) {
          return mockCanvas(width, height);
        }
      }
    );
    const told: string[] = [];
    const inside = new BehaviorSubject('tick 0');
    const outside = new BehaviorSubject('spin 0');
    const mount = mountRuntime(
      Box(
        { width: 800, height: 600 },
        Box(
          { width: 390, height: 300, rasterize: true, pictureListener: state => told.push(state) },
          Text({ text: inside })
        ),
        Text({ text: outside })
      )
    );
    mount.frame();
    mount.frame();
    expect(told).toEqual(['current']);
    // A spinner over a board: its frames ask nothing of the board's hundreds of pictures.
    const renderer = (mount.runtime as unknown as { renderer: { pictureVersion(node: UiNode): number | undefined } })
      .renderer;
    const asked = vi.spyOn(renderer, 'pictureVersion');
    outside.next('spin 1');
    mountedFrame(mount.clock);
    outside.next('spin 2');
    mountedFrame(mount.clock);
    expect(asked).not.toHaveBeenCalled();
    inside.next('tick 1');
    mountedFrame(mount.clock);
    expect(asked).toHaveBeenCalled();
    expect(told).toEqual(['current', 'current']);
    vi.unstubAllGlobals();
  });

  it('is told outdated while the frame is held with changes waiting, however fresh its pixels', () => {
    vi.stubGlobal(
      'OffscreenCanvas',
      class {
        constructor(width: number, height: number) {
          return mockCanvas(width, height);
        }
      }
    );
    const told: string[] = [];
    const ticks = new BehaviorSubject('tick 0');
    const scale = new BehaviorSubject(1);
    const mount = mountRuntime(
      Box(
        { width: 800, height: 600, overflow: 'hidden', position: 'relative' },
        Box(
          { position: 'absolute', left: 0, top: 0, transform: scale.pipe(map(s => ({ scaleX: s, scaleY: s }))) },
          Box(
            {
              width: 390,
              height: 300,
              rasterize: true,
              holdUnseen: { belowScale: 0.25 },
              pictureListener: state => told.push(state)
            },
            Text({ text: ticks })
          )
        )
      )
    );
    mount.frame();
    mount.frame();
    expect(told).toEqual(['current']);
    scale.next(0.1);
    mountedFrame(mount.clock);
    mountedFrame(mount.clock);
    ticks.next('tick 1');
    // Nothing is drawn for a write in a held subtree, so a frame has to come from elsewhere.
    scale.next(0.11);
    mountedFrame(mount.clock);
    expect(told.at(-1)).toBe('outdated');
    vi.unstubAllGlobals();
  });

  it('is told gone when the renderer lets its pixels go, as it does when the fonts change', () => {
    vi.stubGlobal(
      'OffscreenCanvas',
      class {
        constructor(width: number, height: number) {
          return mockCanvas(width, height);
        }
      }
    );
    const told: string[] = [];
    const mount = mountRuntime(
      Box(
        { width: 800, height: 600 },
        Box(
          { width: 390, height: 300, rasterize: true, pictureListener: state => told.push(state) },
          Text({ text: 'tick 0' })
        )
      )
    );
    mount.frame();
    mount.frame();
    expect(told).toEqual(['current']);
    // A font arriving drops every kept picture, and lays the tree out and paints it again.
    (mount.runtime as unknown as { fontsChanged(): void }).fontsChanged();
    // Drawn again in the next frame, it is told it went first, so it is not read as only out of date.
    mountedFrame(mount.clock);
    expect(told).toEqual(['current', 'gone', 'current']);
    vi.unstubAllGlobals();
  });

  /*
    A picture of a subtree drawn before its images land is not the
    subtree as it will be: a design tool that shows a picture drawn off
    screen until the live frame has drawn showed the live one without its
    photo, which then popped in.
  */
  it('is told outdated while a picture in the frame is still on its way, and current once it is drawn', async () => {
    vi.stubGlobal(
      'OffscreenCanvas',
      class {
        constructor(width: number, height: number) {
          return mockCanvas(width, height);
        }
      }
    );
    const told: string[] = [];
    let land: (image: UiImage) => void = () => {};
    const resolver: ImageResolver = {
      resolve: () => new Promise(resolve => (land = resolve)),
      release: () => {},
      dispose: () => {}
    };
    const mount = mountRuntime(
      Box(
        { width: 800, height: 600 },
        Box(
          { width: 390, height: 300, rasterize: true, pictureListener: state => told.push(state) },
          Box({ width: 390, height: 200, modifiers: [imageSource({ resolver, source: 'hero.png' })] })
        )
      )
    );
    mount.frame();
    mount.frame();
    expect(told).not.toContain('current');
    land({ width: 390, height: 200, close() {} } as unknown as UiImage);
    await Promise.resolve();
    await Promise.resolve();
    mountedFrame(mount.clock);
    mountedFrame(mount.clock);
    expect(told.at(-1)).toBe('current');
    vi.unstubAllGlobals();
  });
});

import { describe, expect, it } from 'vitest';

import { UiGraph } from '../../graph/UiGraph';
import type { UiNode } from '../../graph/UiNode';
import { UiNodeType } from '../../graph/UiNodeType';
import { CharacterCountTextMeasurer } from '../../layout/TextMeasurer';
import { Constraints } from '../../layout/LayoutTypes';
import { LayoutEngine } from '../../layout/LayoutEngine';
import { FakeCanvasHost, RecordingCanvasContext, type RecordedCall } from '../RenderTestUtils';
import { Canvas2DRenderer } from './Canvas2DRenderer';
import { CanvasSurface } from './CanvasSurface';

/**
 * A rounded overflow clip on a canvas that would cut its curve hard
 * (`CoveredClip.ts`). A browser's pixels are checked by
 * `pnpm check:clip-edges`; this checks the calls that make them: the
 * children clipped by the rectangle, each corner read before they draw,
 * and blended back through the coverage after.
 */

/** A recording context that reads back too: a pixel half-covered when `soft`, as an antialiased clip leaves one. */
class ReadingContext extends RecordingCanvasContext {
  globalCompositeOperation: GlobalCompositeOperation = 'source-over';

  constructor(
    calls: RecordedCall[],
    target: string,
    private readonly soft: boolean
  ) {
    super({ calls, target, transform: true });
  }

  private log(name: string, args: unknown[]): void {
    this.calls.push({ name, args, target: (this as unknown as { target: string }).target });
  }

  arc(x: number, y: number, radius: number, start: number, end: number): void {
    this.log('arc', [x, y, radius, start, end]);
  }

  clearRect(x: number, y: number, width: number, height: number): void {
    this.log('clearRect', [x, y, width, height]);
  }

  getImageData(x: number, y: number, width: number, height: number): ImageData {
    this.log('getImageData', [x, y, width, height]);
    const data = new Uint8ClampedArray(width * height * 4);
    for (let i = 3; i < data.length; i += 4) data[i] = i % 8 === 3 ? 255 : 0;
    if (this.soft) data[3] = 128;
    return { width, height, data, colorSpace: 'srgb' } as ImageData;
  }

  putImageData(data: ImageData, x: number, y: number): void {
    this.log('putImageData', [data.width, data.height, x, y]);
  }

  drawImage(image: ImageBitmap, ...rest: number[]): void {
    this.log('drawImage', [image, ...rest, this.globalCompositeOperation]);
  }
}

let scenes = 0;

function scene(soft: boolean) {
  const suffix = `-${scenes++}`;
  const calls: RecordedCall[] = [];
  const frame = new RecordingCanvasContext({ calls, transform: true });
  const surface = new CanvasSurface(new FakeCanvasHost(frame));
  const made: FakeCanvasHost[] = [];
  const renderer = new Canvas2DRenderer({
    surface,
    textCache: false,
    createLayerCanvas: (width, height) => {
      const label = `canvas${made.length}`;
      const host = new FakeCanvasHost(new ReadingContext(calls, label, soft), label);
      host.width = width;
      host.height = height;
      made.push(host);
      return host;
    }
  });
  surface.setLogicalSize(300, 200, 1);

  // An opacity group, so the clip is drawn into a canvas of the renderer's own: one a CPU draws in Chrome.
  const graph = new UiGraph();
  const node = (id: string, props: Record<string, unknown>, parent?: UiNode): UiNode => {
    const created = graph.createNode(id + suffix, UiNodeType.Box);
    for (const [key, value] of Object.entries(props)) created.setProperty(key, value);
    if (parent !== undefined) graph.appendChild(parent, created);
    return created;
  };
  const root = node('root', { width: 300, height: 200, padding: 10 });
  const faded = node('faded', { width: 120, height: 120, opacity: 0.5 }, root);
  const clip = node(
    'clip',
    { width: 120, height: 120, borderRadius: 'full', overflow: 'hidden', backgroundColor: '#ffffff' },
    faded
  );
  node('child', { width: 120, height: 120, backgroundColor: '#cc0033' }, clip);
  const measurer = new CharacterCountTextMeasurer();
  const engine = new LayoutEngine(measurer);
  engine.layout(root, Constraints.tight(300, 200));
  renderer.render(root, { layout: engine, text: measurer, now: Number.MAX_SAFE_INTEGER });

  // The group's layer is the canvas the child's red was drawn into.
  const childFill = calls.findIndex(
    call => call.name === 'fillRect' && call.target !== undefined && call.args[2] === 120
  );
  const layer = calls[childFill]?.target;
  const on = calls.filter(call => call.target === layer);
  return { calls, layer, on, at: on.indexOf(calls[childFill]!) };
}

describe('a rounded clip on a canvas that cuts curves hard', () => {
  it('clips the children by the rectangle, not the rounded path', () => {
    const { on, at } = scene(false);
    const clip = on.slice(0, at).findLastIndex(call => call.name === 'clip');
    const path = on.slice(
      on.slice(0, clip).findLastIndex(call => call.name === 'beginPath'),
      clip
    );
    expect(path.map(call => call.name)).toEqual(['beginPath', 'rect']);
    expect(path[1]!.args).toEqual([10, 10, 120, 120]);
  });

  // The box is at 10, 10; the group's layer starts 2 px up and left of it, the spill it keeps around its subtree.
  const squares = [
    [2, 2, 60, 60],
    [62, 2, 60, 60],
    [62, 62, 60, 60],
    [2, 62, 60, 60]
  ];

  it('reads each corner before the children draw', () => {
    const { on, at } = scene(false);
    const reads = on.slice(0, at).filter(call => call.name === 'getImageData');
    expect(reads.map(call => call.args)).toEqual(squares);
  });

  it('blends each corner after them: the children kept through the coverage, what was there added under', () => {
    const { on, at } = scene(false);
    const blends = on
      .slice(at)
      .filter(call => call.name === 'drawImage')
      .map(call => [call.args.slice(5, 9), call.args.at(-1)]);
    expect(blends).toEqual(
      squares.flatMap(([x, y, w, h]) => [
        [[x, y, w, h], 'destination-in'],
        [[x, y, w, h], 'lighter']
      ])
    );
  });

  it('keeps the rounded clip where the canvas antialiases it', () => {
    const { on, at } = scene(true);
    const before = on.slice(0, at);
    const clip = before.findLastIndex(call => call.name === 'clip');
    const path = before.slice(
      before.slice(0, clip).findLastIndex(call => call.name === 'beginPath'),
      clip
    );
    expect(path.filter(call => call.name === 'arcTo')).toHaveLength(4);
    expect(before.filter(call => call.name === 'getImageData')).toEqual([]);
    expect(on.slice(at).filter(call => call.name === 'drawImage')).toEqual([]);
  });
});

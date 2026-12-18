import { Canvas2DRenderer } from '../../packages/core/src/rendering/canvas2d/Canvas2DRenderer.ts';
import { CanvasSurface, type CanvasHost } from '../../packages/core/src/rendering/canvas2d/CanvasSurface.ts';
import { CharacterCountTextMeasurer } from '../../packages/core/src/layout/TextMeasurer.ts';
import { Constraints } from '../../packages/core/src/layout/LayoutTypes.ts';
import { LayoutEngine } from '../../packages/core/src/layout/LayoutEngine.ts';
import { UiGraph } from '../../packages/core/src/graph/UiGraph.ts';
import type { UiNode } from '../../packages/core/src/graph/UiNode.ts';
import { UiNodeType } from '../../packages/core/src/graph/UiNodeType.ts';

/**
 * A circle cut from a red child by `borderRadius="full" overflow="hidden"`,
 * beside the same circle filled as a plain rounded box, drawn by the
 * Canvas2D renderer into an `OffscreenCanvas` as a render worker draws.
 * The two edges should be the same pixels. Where the canvas clips hard
 * (Chrome's CPU canvases, and Chrome's frame without a GPU, which is
 * headless Chrome's) the clipped one used to be a staircase: 2 colours
 * on its edge where the filled one has 164.
 *
 * Each case is drawn into the frame and into an opacity group's layer,
 * the canvas the renderer makes for itself, at 1x and 2x. The page
 * publishes, per case, the colours each circle shows and how far apart
 * the two are, for `scripts/check-clip-edges.ts` to judge.
 */

export interface EdgeCase {
  readonly name: string;
  readonly clippedColours: number;
  readonly plainColours: number;
  /** The largest difference in any channel of any pixel, 0 to 255. */
  readonly maxDifference: number;
  /** Pixels with a channel more than 2 levels apart. */
  readonly differing: number;
}

declare global {
  interface Window {
    gessoClipEdges: EdgeCase[] | string;
  }
}

const SIZE = 120;
const GAP = 20;
const PAD = 10;
let ids = 0;

function node(graph: UiGraph, props: Record<string, unknown>, parent?: UiNode, type = UiNodeType.Box): UiNode {
  const created = graph.createNode(`n${ids++}`, type);
  for (const [key, value] of Object.entries(props)) created.setProperty(key, value);
  if (parent !== undefined) graph.appendChild(parent, created);
  return created;
}

function draw(name: string, dpr: number, group: boolean): EdgeCase {
  const width = 2 * SIZE + GAP + 2 * PAD;
  const height = SIZE + 2 * PAD;
  const graph = new UiGraph();
  const root = node(
    graph,
    { width, height, padding: PAD, gap: GAP, backgroundColor: '#ffffff' },
    undefined,
    UiNodeType.Row
  );
  // A faded holder with two draws in it gets a layer of its own; the plain circle is faded the same way.
  const wrap = group ? { opacity: 0.6 } : {};
  const holder = node(graph, { width: SIZE, height: SIZE, ...wrap }, root);
  const clip = node(graph, { width: SIZE, height: SIZE, borderRadius: 'full', overflow: 'hidden' }, holder);
  node(graph, { width: SIZE, height: SIZE, backgroundColor: '#cc0033' }, clip);
  if (group) node(graph, { width: 10, height: 10, backgroundColor: '#cc0033' }, clip);
  node(graph, { width: SIZE, height: SIZE, borderRadius: 'full', backgroundColor: '#cc0033', ...wrap }, root);
  graph.propagateEnvironment(root);

  const measurer = new CharacterCountTextMeasurer();
  const engine = new LayoutEngine(measurer);
  engine.layout(root, Constraints.tight(width, height));
  const canvas = new OffscreenCanvas(width * dpr, height * dpr);
  const surface = new CanvasSurface(canvas as unknown as CanvasHost);
  surface.setLogicalSize(width, height, dpr);
  new Canvas2DRenderer({ surface }).render(root, { layout: engine, text: measurer, now: Number.MAX_SAFE_INTEGER });

  const ctx = canvas.getContext('2d')!;
  const side = SIZE * dpr;
  const clipped = ctx.getImageData(PAD * dpr, PAD * dpr, side, side).data;
  const plain = ctx.getImageData((PAD + SIZE + GAP) * dpr, PAD * dpr, side, side).data;
  let maxDifference = 0;
  let differing = 0;
  for (let i = 0; i < clipped.length; i += 4) {
    let most = 0;
    for (let c = 0; c < 4; c++) most = Math.max(most, Math.abs(clipped[i + c]! - plain[i + c]!));
    maxDifference = Math.max(maxDifference, most);
    if (most > 2) differing++;
  }
  return { name, clippedColours: colours(clipped), plainColours: colours(plain), maxDifference, differing };
}

function colours(data: Uint8ClampedArray): number {
  const seen = new Set<number>();
  for (let i = 0; i < data.length; i += 4) seen.add((data[i]! << 16) | (data[i + 1]! << 8) | data[i + 2]!);
  return seen.size;
}

try {
  window.gessoClipEdges = [
    draw('frame, 1x', 1, false),
    draw('frame, 2x', 2, false),
    draw('opacity layer, 1x', 1, true),
    draw('opacity layer, 2x', 2, true)
  ];
} catch (error) {
  window.gessoClipEdges = String((error as Error).stack ?? error);
}

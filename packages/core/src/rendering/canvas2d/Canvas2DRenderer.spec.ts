import { describe, expect, it } from 'vitest';

import { UiNodeType } from '../../graph/UiNodeType';
import type { UiNode } from '../../graph/UiNode';
import { Constraints } from '../../layout/LayoutTypes';
import {
  callArgs,
  callNames,
  FakeCanvasHost,
  RecordingCanvasContext,
  RenderHarness,
  savedDepth
} from '../RenderTestUtils';
import { Canvas2DRenderer } from './Canvas2DRenderer';
import { CanvasSurface } from './CanvasSurface';
import { boxShadow } from '../../properties/UiBoxShadow';
import { DirtyFlags } from '../../graph/DirtyFlags';
import { UiGraph } from '../../graph/UiGraph';
import { LayoutEngine } from '../../layout/LayoutEngine';
import { CharacterCountTextMeasurer } from '../../layout/TextMeasurer';
import { propertyEffects } from '../../properties/UiPropertyRegistry';
import { UiFrame } from '../../scheduler/UiFrame';

function box(harness: RenderHarness, id: string, props: Record<string, unknown>): UiNode {
  const node = harness.createNode(id, UiNodeType.Box);
  for (const [key, value] of Object.entries(props)) {
    node.setProperty(key, value);
  }
  return node;
}

describe('Canvas2DRenderer basic rendering', () => {
  it('renders nothing but the clear on an empty tree', () => {
    const h = new RenderHarness();
    const root = h.createNode('app', UiNodeType.Column);
    h.layout(root);
    h.render(root);
    expect(callNames(h.context)).toEqual(['setTransform', 'clearRect']);
  });

  it('fills a single rectangle with its background color', () => {
    const h = new RenderHarness();
    const root = h.createNode('app', UiNodeType.Column);
    const node = box(h, 'box', { width: 100, height: 50, backgroundColor: '#f00' });
    h.append(root, node);
    h.layout(root);
    h.render(root);
    expect(callArgs(h.context, 'fillRect')).toEqual([[0, 0, 100, 50]]);
    expect(callArgs(h.context, 'set:fillStyle')).toEqual(['#f00']);
  });

  it('honors padding from layout output', () => {
    const h = new RenderHarness();
    const root = h.createNode('app', UiNodeType.Column);
    root.setProperty('padding', 10);
    const node = box(h, 'box', { width: 100, height: 50, backgroundColor: '#f00' });
    h.append(root, node);
    h.layout(root);
    expect(h.box(node)).toEqual({ x: 10, y: 10, width: 100, height: 50 });
    h.render(root);
    expect(callArgs(h.context, 'fillRect')).toEqual([[10, 10, 100, 50]]);
  });

  it('renders multiple children in tree order', () => {
    const h = new RenderHarness();
    const root = h.createNode('app', UiNodeType.Column);
    const a = box(h, 'a', { width: 50, height: 50, backgroundColor: '#f00' });
    const b = box(h, 'b', { width: 50, height: 50, backgroundColor: '#0f0' });
    const c = box(h, 'c', { width: 50, height: 50, backgroundColor: '#00f' });
    h.append(root, a, b, c);
    h.layout(root);
    h.render(root);
    expect(callArgs(h.context, 'fillRect')).toEqual([
      [0, 0, 50, 50],
      [0, 50, 50, 50],
      [0, 100, 50, 50]
    ]);
    expect(callArgs(h.context, 'set:fillStyle')).toEqual(['#f00', '#0f0', '#00f']);
  });

  it('renders nested children at absolute coordinates after their parent', () => {
    const h = new RenderHarness();
    const root = h.createNode('app', UiNodeType.Column);
    root.setProperty('padding', 10);
    const outer = box(h, 'outer', { width: 100, height: 100, backgroundColor: '#f00' });
    const inner = box(h, 'inner', { width: 50, height: 50, backgroundColor: '#00f' });
    h.append(outer, inner);
    h.append(root, outer);
    h.layout(root);
    h.render(root);
    expect(h.box(inner)).toEqual({ x: 10, y: 10, width: 50, height: 50 });
    expect(callArgs(h.context, 'fillRect')).toEqual([
      [10, 10, 100, 100],
      [10, 10, 50, 50]
    ]);
  });

  it('leaves transparent nodes unpainted', () => {
    const h = new RenderHarness();
    const root = h.createNode('app', UiNodeType.Column);
    const node = box(h, 'box', { width: 100, height: 50 });
    h.append(root, node);
    h.layout(root);
    h.render(root);
    expect(callArgs(h.context, 'fillRect')).toEqual([]);
  });
});

describe('Canvas2DRenderer colors and borders', () => {
  it('strokes a border with the configured color and width', () => {
    const h = new RenderHarness();
    const root = h.createNode('app', UiNodeType.Column);
    const node = box(h, 'box', { width: 60, height: 40, borderWidth: 2, borderColor: '#00f' });
    h.append(root, node);
    h.layout(root);
    h.render(root);
    // Inset by half the width: the stroke's outer edge is the box edge, as in CSS.
    expect(callArgs(h.context, 'strokeRect')).toEqual([[1, 1, 58, 38]]);
    expect(callArgs(h.context, 'set:strokeStyle')).toEqual(['#00f']);
    expect(callArgs(h.context, 'set:lineWidth')).toEqual([2]);
  });

  it('fills a rounded rectangle through a path when radius is set', () => {
    const h = new RenderHarness();
    const root = h.createNode('app', UiNodeType.Column);
    const node = box(h, 'box', { width: 40, height: 20, backgroundColor: '#f00', borderRadius: 8 });
    h.append(root, node);
    h.layout(root);
    h.render(root);
    const names = callNames(h.context);
    expect(names).toEqual([
      'setTransform',
      'clearRect',
      'set:fillStyle',
      'beginPath',
      'moveTo',
      'arcTo',
      'arcTo',
      'arcTo',
      'arcTo',
      'closePath',
      'fill'
    ]);
    expect(callArgs(h.context, 'moveTo')).toEqual([[8, 0]]);
  });

  it('draws each corner at its own radius, so only the corners asked for are rounded', () => {
    const h = new RenderHarness();
    const root = h.createNode('app', UiNodeType.Column);
    const radius = { topLeft: 8, topRight: 8, bottomRight: 0, bottomLeft: 0 };
    const node = box(h, 'box', { width: 40, height: 20, backgroundColor: '#f00', borderRadius: radius });
    h.append(root, node);
    h.layout(root);
    h.render(root);
    expect(callArgs(h.context, 'moveTo')).toEqual([[8, 0]]);
    // Top right, bottom right, bottom left, top left: the radius is each call's last argument.
    expect(callArgs(h.context, 'arcTo').map(args => args.at(-1))).toEqual([8, 0, 0, 8]);
  });

  it('puts a background and a border on device pixels, as Chrome paints them', () => {
    // 1.5x: a box at 10.4 would cover device 15.6 to 46.05, two soft
    // edges; a 1px border would be one and a half device pixels.
    const h = new RenderHarness(800, 600, 1.5, { groups: true });
    const root = h.createNode('app', UiNodeType.Column);
    root.setProperty('padding', 10.4);
    const node = box(h, 'box', {
      width: 20.3,
      height: 20,
      backgroundColor: '#f00',
      borderWidth: 1,
      borderColor: '#00f'
    });
    h.append(root, node);
    h.layout(root);
    h.render(root);
    const [x, y, width, height] = callArgs(h.context, 'fillRect').at(-1)! as number[];
    expect(x * 1.5).toBeCloseTo(16);
    expect((x + width) * 1.5).toBeCloseTo(46);
    expect(y * 1.5).toBeCloseTo(16);
    expect((y + height) * 1.5).toBeCloseTo(46);
    expect(Number(callArgs(h.context, 'set:lineWidth').at(-1)) * 1.5).toBeCloseTo(1);
  });

  it('puts a decoration ring on device pixels, with a band of whole device pixels', () => {
    // A ring 1px wide, 2px out from a box at 10.4: at 1.5x its edges and
    // its band would each straddle two device pixels.
    const h = new RenderHarness(800, 600, 1.5, { groups: true });
    const root = h.createNode('app', UiNodeType.Column);
    root.setProperty('padding', 10.4);
    const node = box(h, 'box', { width: 20.3, height: 20, backgroundColor: '#f00' });
    node.decorations = [{ kind: 'stroke', color: '#00f', lineWidth: 1, outset: 2 }];
    h.append(root, node);
    h.layout(root);
    h.render(root);
    const lineWidth = Number(callArgs(h.context, 'set:lineWidth').at(-1));
    expect(lineWidth * 1.5).toBeCloseTo(1);
    // A ring 2px out has rounded corners, so it is a path. The stroke is
    // centred half a band inside the ring's edge; put the half band back
    // and the ring's edges are whole device pixels.
    const corners = callArgs(h.context, 'arcTo') as number[][];
    const [right, top] = corners[0]!;
    const [left, bottom] = corners[2]!;
    const edges = [left! - lineWidth / 2, top! - lineWidth / 2, right! + lineWidth / 2, bottom! + lineWidth / 2];
    for (const edge of edges) {
      expect(edge * 1.5).toBeCloseTo(Math.round(edge * 1.5));
    }
    expect(edges.map(edge => Math.round(edge * 1.5))).toEqual([13, 13, 49, 49]);
  });

  it('strokes a square decoration with square corners, a rounded one with round', () => {
    const h = new RenderHarness();
    const root = h.createNode('app', UiNodeType.Column);
    const node = box(h, 'box', { width: 20, height: 20, backgroundColor: '#f00' });
    node.decorations = [
      { kind: 'stroke', color: '#00f', lineWidth: 2 },
      { kind: 'stroke', color: '#00f', lineWidth: 2, outset: 2 }
    ];
    h.append(root, node);
    h.layout(root);
    h.render(root);
    expect(callArgs(h.context, 'set:lineJoin')).toEqual(['miter', 'round']);
    expect(callArgs(h.context, 'strokeRect')).toEqual([[1, 1, 18, 18]]);
  });

  it('leaves a box under its own scale where layout put it', () => {
    const h = new RenderHarness(800, 600, 1.5, { groups: true });
    const root = h.createNode('app', UiNodeType.Column);
    root.setProperty('padding', 10.4);
    const node = box(h, 'box', {
      width: 20.3,
      height: 20,
      backgroundColor: '#f00',
      transform: { scaleX: 1.1, scaleY: 1.1 }
    });
    h.append(root, node);
    h.layout(root);
    h.render(root);
    expect(callArgs(h.context, 'fillRect').at(-1)).toEqual([10.4, 10.4, 20.3, 20]);
  });

  it('clamps border radius to half the smaller dimension', () => {
    const h = new RenderHarness();
    const root = h.createNode('app', UiNodeType.Column);
    const node = box(h, 'box', { width: 40, height: 20, backgroundColor: '#f00', borderRadius: 100 });
    h.append(root, node);
    h.layout(root);
    h.render(root);
    expect(callArgs(h.context, 'moveTo')).toEqual([[10, 0]]);
  });

  it('strokes a rounded border through a path', () => {
    const h = new RenderHarness();
    const root = h.createNode('app', UiNodeType.Column);
    const node = box(h, 'box', { width: 40, height: 20, borderWidth: 2, borderColor: '#000', borderRadius: 4 });
    h.append(root, node);
    h.layout(root);
    h.render(root);
    const names = callNames(h.context);
    expect(names).toContain('set:strokeStyle');
    expect(names).toContain('set:lineJoin');
    expect(names).toContain('moveTo');
    expect(names).toContain('stroke');
    expect(callArgs(h.context, 'set:lineJoin')).toEqual(['round']);
    expect(callArgs(h.context, 'set:lineWidth')).toEqual([2]);
  });

  it('strokes a square border with square corners', () => {
    // As CSS and the WebGPU band draw it. A round join cut each outer
    // corner by half the width and left the corner pixel part covered,
    // which Chrome's GPU canvas covers differently the first time.
    const h = new RenderHarness();
    const root = h.createNode('app', UiNodeType.Column);
    const node = box(h, 'box', { width: 40, height: 20, borderWidth: 2, borderColor: '#000' });
    h.append(root, node);
    h.layout(root);
    h.render(root);
    expect(callArgs(h.context, 'set:lineJoin')).toEqual(['miter']);
    expect(callArgs(h.context, 'strokeRect')).toEqual([[1, 1, 38, 18]]);
  });

  it('skips borders without a width', () => {
    const h = new RenderHarness();
    const root = h.createNode('app', UiNodeType.Column);
    const node = box(h, 'box', { width: 60, height: 40, borderColor: '#00f' });
    h.append(root, node);
    h.layout(root);
    h.render(root);
    expect(callArgs(h.context, 'strokeRect')).toEqual([]);
  });
});

describe('Canvas2DRenderer opacity', () => {
  it('applies node opacity through globalAlpha with balanced saves', () => {
    const h = new RenderHarness();
    const root = h.createNode('app', UiNodeType.Column);
    const node = box(h, 'box', { width: 50, height: 50, backgroundColor: '#f00', opacity: 0.5 });
    h.append(root, node);
    h.layout(root);
    h.render(root);
    expect(callArgs(h.context, 'set:globalAlpha')).toEqual([0.5]);
    const calls = h.context.calls;
    const saveIndex = calls.findIndex(call => call.name === 'save');
    const restoreIndex = calls.findIndex(call => call.name === 'restore');
    expect(saveIndex).toBeGreaterThan(-1);
    expect(restoreIndex).toBeGreaterThan(saveIndex);
    expect(savedDepth(h.context)).toBe(0);
  });

  it('multiplies nested opacities', () => {
    const h = new RenderHarness();
    const root = h.createNode('app', UiNodeType.Column);
    const parent = box(h, 'parent', { width: 100, height: 100, opacity: 0.5 });
    const child = box(h, 'child', { width: 50, height: 50, backgroundColor: '#f00', opacity: 0.5 });
    h.append(parent, child);
    h.append(root, parent);
    h.layout(root);
    h.render(root);
    expect(callArgs(h.context, 'set:globalAlpha')).toEqual([0.5, 0.25]);
  });

  it('skips an entirely transparent subtree', () => {
    const h = new RenderHarness();
    const root = h.createNode('app', UiNodeType.Column);
    const parent = box(h, 'parent', { width: 100, height: 100, opacity: 0 });
    const child = box(h, 'child', { width: 50, height: 50, backgroundColor: '#f00' });
    h.append(parent, child);
    h.append(root, parent);
    h.layout(root);
    h.render(root);
    expect(callArgs(h.context, 'fillRect')).toEqual([]);
  });
});

describe('Canvas2DRenderer paint order', () => {
  it('paints background, then border, then children, then text', () => {
    const h = new RenderHarness();
    const root = h.createNode('app', UiNodeType.Column);
    const outer = box(h, 'outer', {
      width: 100,
      height: 80,
      backgroundColor: '#f00',
      borderWidth: 2,
      borderColor: '#0f0',
      text: 'T',
      fontSize: 10
    });
    const child = box(h, 'child', { width: 50, height: 50, backgroundColor: '#00f' });
    h.append(outer, child);
    h.append(root, outer);
    h.layout(root);
    h.render(root);

    const sequence = h.context.calls
      .filter(call => ['fillRect', 'strokeRect', 'fillText'].includes(call.name))
      .map(call => call.name);
    expect(sequence).toEqual(['fillRect', 'strokeRect', 'fillRect', 'fillText']);
    expect(callArgs(h.context, 'fillRect')).toEqual([
      [0, 0, 100, 80],
      [0, 0, 50, 50]
    ]);
    // Glyphs sit on the alphabetic baseline: half-leading plus ascent below the line top.
    // 10px text with no lineHeight has a 12px line (×1.2): the baseline
    // sits at half-leading 1 + ascent 8. Paint used to inherit the default
    // style's 16.8px line here while layout used 12, drawing text high.
    expect(callArgs(h.context, 'fillText')).toEqual([['T', 0, 9]]);
  });
});

describe('Canvas2DRenderer scrolling and clipping', () => {
  function scrollHarness(scrollY: number) {
    const h = new RenderHarness();
    const scroll = h.createNode('scroll', UiNodeType.ScrollView);
    scroll.setProperty('width', 200);
    scroll.setProperty('height', 100);
    scroll.setProperty('scrollY', scrollY);
    const a = box(h, 'a', { width: 40, height: 50, backgroundColor: '#aaa', flexShrink: 0 });
    const b = box(h, 'b', { width: 40, height: 50, backgroundColor: '#bbb', flexShrink: 0 });
    const c = box(h, 'c', { width: 40, height: 50, backgroundColor: '#ccc', flexShrink: 0 });
    h.append(scroll, a, b, c);
    h.layout(scroll, Constraints.loose(800, 600));
    return { h, scroll, a, b, c };
  }

  it('clips to the viewport and renders visible children at scroll zero', () => {
    const { h } = scrollHarness(0);
    h.render(h.graph.requireNode('scroll'));
    expect(callArgs(h.context, 'rect')).toEqual([[0, 0, 200, 100]]);
    expect(callArgs(h.context, 'clip').length).toBe(1);
    expect(callArgs(h.context, 'translate')).toEqual([[0, 0]]);
    expect(callArgs(h.context, 'fillRect')).toEqual([
      [0, 0, 40, 50],
      [0, 50, 40, 50]
    ]);
  });

  it('translates content while keeping child layout unchanged', () => {
    const { h } = scrollHarness(100);
    expect(h.box(h.graph.requireNode('a'))).toEqual({ x: 0, y: 0, width: 40, height: 50 });
    expect(h.box(h.graph.requireNode('b'))).toEqual({ x: 0, y: 50, width: 40, height: 50 });
    expect(h.box(h.graph.requireNode('c'))).toEqual({ x: 0, y: 100, width: 40, height: 50 });
    h.render(h.graph.requireNode('scroll'));
    // content height 150, viewport 100 → clamped to 50.
    expect(callArgs(h.context, 'translate')).toEqual([[0, -50]]);
    expect(callArgs(h.context, 'fillRect')).toEqual([
      [0, 50, 40, 50],
      [0, 100, 40, 50]
    ]);
  });

  it('draws scrolled content on a whole device pixel, wherever the offset is', () => {
    // A trackpad flick ends in steps of a fraction of a pixel. Drawn at
    // the exact offset, text lands between pixels and rasterises
    // differently each frame, which shimmers as it coasts to a stop.
    // The offset itself stays exact, so small steps still add up.
    for (const [dpr, scrollY, drawn] of [
      [1, 10.3, -10],
      [2, 10.3, -10.5],
      [2, 10.2, -10]
    ] as const) {
      const h = new RenderHarness(800, 600, dpr);
      const scroll = h.createNode('scroll', UiNodeType.ScrollView);
      scroll.setProperty('width', 200);
      scroll.setProperty('height', 100);
      scroll.setProperty('scrollY', scrollY);
      h.append(scroll, box(h, 'a', { width: 40, height: 300, backgroundColor: '#aaa', flexShrink: 0 }));
      h.layout(scroll, Constraints.loose(800, 600));
      h.render(scroll);
      expect(h.engine.recordFor(scroll)!.scrollY).toBe(scrollY);
      expect(callArgs(h.context, 'translate')).toEqual([[0, drawn]]);
    }
  });

  it('clamps scroll offsets beyond the content edge', () => {
    const { h } = scrollHarness(500);
    h.render(h.graph.requireNode('scroll'));
    expect(callArgs(h.context, 'translate')).toEqual([[0, -50]]);
  });

  it('keeps partially visible children and culls fully outside ones', () => {
    const { h } = scrollHarness(40);
    h.render(h.graph.requireNode('scroll'));
    expect(callArgs(h.context, 'translate')).toEqual([[0, -40]]);
    expect(callArgs(h.context, 'fillRect')).toEqual([
      [0, 0, 40, 50],
      [0, 50, 40, 50],
      [0, 100, 40, 50]
    ]);
  });

  it('supports nested scroll containers', () => {
    const h = new RenderHarness();
    const outer = h.createNode('outer', UiNodeType.ScrollView);
    outer.setProperty('width', 300);
    outer.setProperty('height', 150);
    outer.setProperty('scrollY', 30);
    const inner = h.createNode('inner', UiNodeType.ScrollView);
    inner.setProperty('width', 100);
    inner.setProperty('height', 60);
    inner.setProperty('scrollY', 10);
    const g1 = box(h, 'g1', { width: 50, height: 100, backgroundColor: '#111' });
    const g2 = box(h, 'g2', { width: 50, height: 50, backgroundColor: '#222' });
    g1.setProperty('flexShrink', 0);
    g2.setProperty('flexShrink', 0);
    h.append(inner, g1, g2);
    // A tall sibling makes the outer content (60 + 160) overflow its 150
    // viewport so the outer scroll offset stays unclamped.
    const s = box(h, 's', { width: 50, height: 160, backgroundColor: '#333' });
    h.append(outer, inner, s);
    inner.setProperty('flexShrink', 0);
    s.setProperty('flexShrink', 0);
    h.layout(outer, Constraints.loose(800, 600));
    h.render(outer);

    expect(callArgs(h.context, 'rect')).toEqual([
      [0, 0, 300, 150],
      [0, 0, 100, 60]
    ]);
    expect(callArgs(h.context, 'translate')).toEqual([
      [0, -30],
      [0, -10]
    ]);
    // g2 sits at content y=100, outside the inner viewport window.
    expect(callArgs(h.context, 'fillRect')).toEqual([
      [0, 0, 50, 100],
      [0, 60, 50, 160]
    ]);
    expect(savedDepth(h.context)).toBe(0);
  });
});

describe('Canvas2DRenderer transforms', () => {
  it('translates around the node origin', () => {
    const h = new RenderHarness();
    const root = h.createNode('app', UiNodeType.Column);
    root.setProperty('padding', 10);
    const node = box(h, 'box', { width: 50, height: 50, backgroundColor: '#f00', transform: { x: 5, y: 3 } });
    h.append(root, node);
    h.layout(root);
    h.render(root);
    expect(callArgs(h.context, 'translate')).toEqual([
      [15, 13],
      [-15, -13]
    ]);
    expect(callArgs(h.context, 'fillRect')).toEqual([[10, 10, 50, 50]]);
    expect(savedDepth(h.context)).toBe(0);
  });

  it('applies scale about the node origin', () => {
    const h = new RenderHarness();
    const root = h.createNode('app', UiNodeType.Column);
    root.setProperty('padding', 10);
    const node = box(h, 'box', { width: 50, height: 50, backgroundColor: '#f00', transform: { scaleX: 2 } });
    h.append(root, node);
    h.layout(root);
    h.render(root);
    expect(callArgs(h.context, 'scale')).toEqual([[2, 1]]);
    expect(callArgs(h.context, 'translate')).toEqual([
      [10, 10],
      [-10, -10]
    ]);
  });

  it('applies rotation about the node origin', () => {
    const h = new RenderHarness();
    const root = h.createNode('app', UiNodeType.Column);
    root.setProperty('padding', 10);
    const node = box(h, 'box', { width: 50, height: 50, backgroundColor: '#f00', transform: { rotation: 0.5 } });
    h.append(root, node);
    h.layout(root);
    h.render(root);
    expect(callArgs(h.context, 'rotate')).toEqual([[0.5]]);
  });

  it('draws a depth turn seen straight on as a squeeze across, and one with a perspective a strip at a time', () => {
    const flat = new RenderHarness();
    const root = flat.createNode('app', UiNodeType.Column);
    flat.append(
      root,
      box(flat, 'box', { width: 50, height: 50, backgroundColor: '#f00', transform: { rotateY: Math.PI / 3 } })
    );
    flat.layout(root);
    flat.render(root);
    expect(callArgs(flat.context, 'scale')).toEqual([[expect.closeTo(0.5, 9), 1]]);
    expect(callArgs(flat.context, 'clip')).toEqual([]);

    const h = new RenderHarness();
    const app = h.createNode('app', UiNodeType.Column);
    h.append(
      app,
      box(h, 'box', {
        width: 112,
        height: 112,
        backgroundColor: '#f00',
        transform: { x: 56, y: 56, rotateY: (-65 * Math.PI) / 180, perspective: 224 }
      })
    );
    h.layout(app);
    h.render(app);
    const strips = callArgs(h.context, 'clip').length;
    expect(strips).toBeGreaterThan(4);
    // The box is painted once per strip, each cut to it and scaled to the depth there: the near side taller.
    expect(callArgs(h.context, 'rect').length).toBeGreaterThanOrEqual(strips);
    const tall = callArgs(h.context, 'scale').map(args => args[1] as number);
    expect(Math.max(...tall)).toBeGreaterThan(1);
    expect(Math.min(...tall)).toBeLessThan(1);
  });

  it('strokes a dashed border in dashes that fit it, and goes back to a solid line after', () => {
    const h = new RenderHarness();
    const root = h.createNode('app', UiNodeType.Column);
    h.append(
      root,
      box(h, 'zone', {
        width: 300,
        height: 120,
        borderWidth: 1,
        borderColor: '#999',
        borderRadius: 10,
        borderStyle: 'dashed'
      })
    );
    h.layout(root);
    h.render(root);
    const dashes = callArgs(h.context, 'setLineDash');
    expect(dashes).toHaveLength(2);
    // Chrome's dash of three and gap of about two (`borderDashes`).
    expect((dashes[0]![0] as number[])[0]).toBe(3);
    expect((dashes[0]![0] as number[])[1]).toBeCloseTo(2, 1);
    expect(dashes[1]).toEqual([[]]);
  });

  it('dashes a square box side by side, as fills, with no line dash', () => {
    const h = new RenderHarness();
    const root = h.createNode('app', UiNodeType.Column);
    h.append(
      root,
      box(h, 'zone', {
        width: 200,
        height: 80,
        borderWidth: 1,
        borderColor: '#999',
        borderStyle: 'dashed'
      })
    );
    h.layout(root);
    h.render(root);
    expect(callArgs(h.context, 'setLineDash')).toHaveLength(0);
    // 40 dashes along the top and as many along the bottom (`squareBorderDashes`), and the sides'.
    const thin = callArgs(h.context, 'fillRect').filter(args => args[3] === 1 && args[2] === 3);
    expect(thin).toHaveLength(80);
  });

  it('composes nested transforms', () => {
    const h = new RenderHarness();
    const root = h.createNode('app', UiNodeType.Column);
    const outer = box(h, 'outer', { width: 100, height: 100, backgroundColor: '#f00', transform: { scaleX: 2 } });
    const inner = box(h, 'inner', { width: 50, height: 50, backgroundColor: '#00f', transform: { scaleY: 3 } });
    h.append(outer, inner);
    h.append(root, outer);
    h.layout(root);
    h.render(root);
    expect(callArgs(h.context, 'scale')).toEqual([
      [2, 1],
      [1, 3]
    ]);
    expect(savedDepth(h.context)).toBe(0);
  });

  it('restores the transform before rendering siblings', () => {
    const h = new RenderHarness();
    const root = h.createNode('app', UiNodeType.Column);
    root.setProperty('padding', 10);
    const scaled = box(h, 'scaled', { width: 50, height: 50, backgroundColor: '#f00', transform: { scaleX: 2 } });
    const plain = box(h, 'plain', { width: 50, height: 50, backgroundColor: '#0f0' });
    h.append(root, scaled, plain);
    h.layout(root);
    h.render(root);
    const calls = h.context.calls;
    const plainStyle = calls.findIndex(call => call.name === 'set:fillStyle' && call.args[0] === '#0f0');
    expect(calls[plainStyle - 1].name).toBe('restore');
    expect(calls[plainStyle + 1].name).toBe('fillRect');
    expect(callArgs(h.context, 'fillRect')).toEqual([
      [10, 10, 50, 50],
      [10, 60, 50, 50]
    ]);
  });
});

describe('Canvas2DRenderer overflow', () => {
  it('clips an overflow-hidden box to its rounded corners', () => {
    const h = new RenderHarness();
    const root = h.createNode('app', UiNodeType.Column);
    root.setProperty('x', 'start');
    const card = box(h, 'card', { width: 100, height: 60, overflow: 'hidden', borderRadius: 8 });
    const spill = box(h, 'spill', { width: 300, height: 300, backgroundColor: '#f00' });
    h.append(card, spill);
    h.append(root, card);
    h.layout(root);
    h.render(root);
    const names = h.context.calls.map(call => call.name);
    // A rounded path is traced and clipped before the child paints.
    expect(names.indexOf('clip')).toBeGreaterThan(-1);
    expect(names.indexOf('arcTo')).toBeLessThan(names.indexOf('clip'));
    expect(names.indexOf('clip')).toBeLessThan(names.indexOf('fillRect'));
    expect(callArgs(h.context, 'fillRect')).toEqual([[0, 0, 300, 300]]);
  });

  /** The path the first clip cuts to: the calls from the `beginPath` before it. */
  function clipPath(h: RenderHarness) {
    const calls = h.context.calls;
    const clip = calls.findIndex(call => call.name === 'clip');
    let start = clip;
    while (start > 0 && calls[start]!.name !== 'beginPath') start--;
    return calls.slice(start + 1, clip).map(call => [call.name, ...call.args]);
  }

  it('clips inside its border, as CSS clips to the padding box, the inner corners its own less the border', () => {
    const h = new RenderHarness();
    const root = h.createNode('app', UiNodeType.Column);
    root.setProperty('x', 'start');
    const card = box(h, 'card', {
      width: 100,
      height: 60,
      overflow: 'hidden',
      borderRadius: 12,
      borderWidth: 4,
      borderColor: '#00f'
    });
    h.append(card, box(h, 'spill', { width: 300, height: 300, backgroundColor: '#f00' }));
    h.append(root, card);
    h.layout(root);
    h.render(root);
    expect(clipPath(h)).toEqual([
      ['moveTo', 12, 4],
      ['arcTo', 96, 4, 96, 56, 8],
      ['arcTo', 96, 56, 4, 56, 8],
      ['arcTo', 4, 56, 4, 4, 8],
      ['arcTo', 4, 4, 96, 4, 8],
      ['closePath']
    ]);
  });

  it('clips inside each edge borders() draws, and square where the radius is under the border', () => {
    const h = new RenderHarness();
    const root = h.createNode('app', UiNodeType.Column);
    root.setProperty('x', 'start');
    const row = box(h, 'row', { width: 100, height: 60, overflow: 'hidden', borderRadius: 2 });
    row.setProperty('borderEdges', { top: 2, right: 8, bottom: 4, left: 10 });
    h.append(row, box(h, 'spill', { width: 300, height: 300, backgroundColor: '#f00' }));
    h.append(root, row);
    h.layout(root);
    h.render(root);
    expect(clipPath(h)).toEqual([['rect', 10, 2, 82, 54]]);
  });

  it('draws an overlay scrollbar while a scroll container is freshly scrolled, and none once faded', () => {
    const h = new RenderHarness();
    const root = h.createNode('app', UiNodeType.Column);
    root.setProperty('x', 'start');
    const list = h.createNode('list', UiNodeType.Column);
    list.setProperty('height', 40);
    list.setProperty('overflow', 'scroll');
    list.setProperty('scrollY', 10);
    const tall = box(h, 'tall', { width: 20, height: 200, flexShrink: 0 });
    h.append(list, tall);
    h.append(root, list);
    h.layout(root);

    const until = h.record(list).scrollbarVisibleUntil;
    h.renderer.render(root, { layout: h.engine, text: h.measurer, now: until - 1000 });
    const fills = h.context.calls.filter(call => call.name === 'fill');
    expect(fills.length).toBe(1);

    h.context.calls.length = 0;
    h.renderer.render(root, { layout: h.engine, text: h.measurer, now: until + 1 });
    expect(h.context.calls.filter(call => call.name === 'fill')).toHaveLength(0);
  });
});

describe('Canvas2DRenderer text', () => {
  it('draws text with the resolved style and measured box', () => {
    const h = new RenderHarness();
    const root = h.createNode('app', UiNodeType.Column);
    root.setProperty('padding', 10);
    const text = h.createNode('text', UiNodeType.Text);
    text.setProperty('text', 'Hello');
    text.setProperty('fontSize', 14);
    h.append(root, text);
    h.layout(root);
    h.render(root);
    expect(callArgs(h.context, 'set:font')).toEqual(['normal 14px system-ui, sans-serif']);
    expect(callArgs(h.context, 'set:fillStyle')).toEqual(['#000']);
    expect(callArgs(h.context, 'set:textBaseline')).toEqual(['alphabetic']);
    // 16.8 line box around a 14px font: 1.4 half-leading floored to 1,
    // plus 11.2 ascent, as Chrome places it.
    expect(callArgs(h.context, 'fillText')).toEqual([['Hello', 10, expect.closeTo(22.2, 6)]]);
  });

  it("draws text inside the node's own padding", () => {
    const h = new RenderHarness();
    const root = h.createNode('app', UiNodeType.Column);
    const text = h.createNode('text', UiNodeType.Text);
    text.setProperty('text', 'Hello');
    text.setProperty('fontSize', 14);
    text.setProperty('padding', 6);
    h.append(root, text);
    h.layout(root);
    h.render(root);
    // Box is 42 + 12 wide; the glyphs start after the left padding and
    // sit on the baseline 6 + 12.2 below the box top.
    expect(callArgs(h.context, 'fillText')).toEqual([['Hello', 6, expect.closeTo(18.2, 6)]]);
  });

  it('centers text within a wider box', () => {
    const h = new RenderHarness();
    const root = h.createNode('app', UiNodeType.Column);
    root.setProperty('padding', 10);
    const text = h.createNode('text', UiNodeType.Text);
    text.setProperty('text', 'Hello');
    text.setProperty('fontSize', 14);
    text.setProperty('width', 100);
    text.setProperty('textAlign', 'center');
    h.append(root, text);
    h.layout(root);
    h.render(root);
    expect(callArgs(h.context, 'fillText')).toEqual([['Hello', 39, expect.closeTo(22.2, 6)]]);
  });

  it("cuts text asked for textOverflow: 'clip' at its box, and lets other text run on", () => {
    const draw = (props: Record<string, unknown>) => {
      const h = new RenderHarness();
      const root = h.createNode('app', UiNodeType.Column);
      const text = h.createNode('text', UiNodeType.Text);
      text.setProperty('text', 'Wheatland Growers');
      text.setProperty('fontSize', 14);
      text.setProperty('textWrap', 'none');
      text.setProperty('width', 40);
      for (const [name, value] of Object.entries(props)) {
        text.setProperty(name, value);
      }
      h.append(root, text);
      h.layout(root);
      h.render(root);
      const names = callNames(h.context);
      return { clip: names.indexOf('clip'), text: names.indexOf('fillText') };
    };
    const clipped = draw({ textOverflow: 'clip' });
    expect(clipped.clip).toBeGreaterThan(-1);
    expect(clipped.clip).toBeLessThan(clipped.text);
    expect(draw({}).clip).toBe(-1);
  });

  it('cuts an ellipsised line at its box only when the first character and the ellipsis do not fit', () => {
    const draw = (width: number, props: Record<string, unknown> = {}) => {
      const h = new RenderHarness();
      const root = h.createNode('app', UiNodeType.Column);
      const text = h.createNode('text', UiNodeType.Text);
      text.setProperty('text', 'Spinach');
      text.setProperty('fontSize', 10);
      text.setProperty('textWrap', 'none');
      text.setProperty('textOverflow', 'ellipsis');
      text.setProperty('width', width);
      for (const [name, value] of Object.entries(props)) {
        text.setProperty(name, value);
      }
      h.append(root, text);
      h.layout(root);
      h.render(root);
      const names = callNames(h.context);
      return {
        texts: callArgs(h.context, 'fillText').map(args => args[0]),
        rects: callArgs(h.context, 'rect').map(args => [args[0], args[2]]),
        cut: names.indexOf('clip') > -1 && names.indexOf('clip') < names.indexOf('fillText')
      };
    };
    expect(draw(9)).toEqual({ texts: ['S…'], rects: [[0, 9]], cut: true });
    expect(draw(9, { textSelection: { start: 0, end: 7 } })).toEqual({ texts: ['S…'], rects: [[0, 9]], cut: true });
    expect(draw(30)).toEqual({ texts: ['Spin…'], rects: [], cut: false });
    expect(draw(0)).toEqual({ texts: [], rects: [], cut: false });
  });

  it('aligns text vertically within the box', () => {
    const h = new RenderHarness();
    const root = h.createNode('app', UiNodeType.Column);
    root.setProperty('padding', 10);
    const text = h.createNode('text', UiNodeType.Text);
    text.setProperty('text', 'Hello');
    text.setProperty('fontSize', 14);
    text.setProperty('width', 100);
    text.setProperty('height', 50);
    text.setProperty('verticalAlign', 'middle');
    h.append(root, text);
    h.layout(root);
    h.render(root);
    expect(callArgs(h.context, 'fillText')).toEqual([['Hello', 10, expect.closeTo(38.8, 6)]]);
  });

  /**
   * `resolvePaintState` resolves the text half only for a node that has
   * text, over a scratch every node in the walk shares, so a box walked
   * after a label is the case where a leaked font or colour would show.
   * The scratch's own fields are checked in `PaintState.spec`; what
   * this asks is the question the canvas can answer, which is that a
   * box between two labels draws nothing of either and leaves neither
   * of them drawn in the other's style.
   */
  it('draws a box between two labels without either label bleeding into it', () => {
    const h = new RenderHarness();
    const root = h.createNode('app', UiNodeType.Column);
    const loud = h.createNode('loud', UiNodeType.Text);
    loud.setProperty('text', 'Loud');
    loud.setProperty('fontSize', 40);
    loud.setProperty('fontFamily', 'Georgia');
    loud.setProperty('fontWeight', 900);
    loud.setProperty('color', '#ff0000');
    const swatch = box(h, 'swatch', { width: 20, height: 20, backgroundColor: '#00ff00' });
    const quiet = h.createNode('quiet', UiNodeType.Text);
    quiet.setProperty('text', 'Quiet');
    h.append(root, loud, swatch, quiet);
    h.layout(root);
    h.render(root);
    // Two runs of glyphs and no third: the swatch draws a rectangle.
    expect(callArgs(h.context, 'fillText').map(args => args[0])).toEqual(['Loud', 'Quiet']);
    expect(callArgs(h.context, 'set:font')).toEqual([
      '900 40px Georgia, sans-serif',
      'normal 14px system-ui, sans-serif'
    ]);
    // The swatch's fill is its own, and the label after it is back to
    // the default colour rather than carrying the first one's red.
    expect(callArgs(h.context, 'set:fillStyle')).toEqual(['#f00', '#0f0', '#000']);
  });
});

describe('Canvas2DRenderer device pixel ratio', () => {
  it('clears physical pixels and scales the drawing transform', () => {
    const h = new RenderHarness(800, 600, 2);
    const root = h.createNode('app', UiNodeType.Column);
    const node = box(h, 'box', { width: 10, height: 10, backgroundColor: '#f00' });
    h.append(root, node);
    h.layout(root);
    h.render(root);
    const first = h.context.calls.slice(0, 3);
    expect(first.map(call => call.name)).toEqual(['setTransform', 'clearRect', 'setTransform']);
    expect(first[0].args).toEqual([1, 0, 0, 1, 0, 0]);
    expect(first[1].args).toEqual([0, 0, 1600, 1200]);
    expect(first[2].args).toEqual([2, 0, 0, 2, 0, 0]);
  });
});

describe('Canvas2DRenderer box shadows', () => {
  /** The values set on a shadow property, in order. */
  function shadowSets(h: RenderHarness, name: string): unknown[] {
    return h.context.calls.filter(call => call.name === `set:${name}`).map(call => call.args[0]);
  }

  it('casts the shadow back from where the shape is thrown, in device pixels', () => {
    // At a device pixel ratio of 2 the canvas's shadow offset and blur
    // are twice their logical size: neither is touched by the transform.
    const h = new RenderHarness(800, 600, 2);
    const root = h.createNode('app', UiNodeType.Column);
    root.setProperty('padding', 50);
    h.append(
      root,
      box(h, 'card', {
        width: 100,
        height: 40,
        backgroundColor: '#fff',
        boxShadows: [boxShadow(3, 4, 6, 2, 'rgba(0, 0, 0, 0.5)')]
      })
    );
    h.layout(root);
    h.render(root);

    expect(shadowSets(h, 'shadowBlur')).toEqual([12]);
    expect(shadowSets(h, 'shadowColor')).toEqual(['rgba(0, 0, 0, 0.5)']);
    const [throwX] = shadowSets(h, 'shadowOffsetX') as number[];
    const [throwY] = shadowSets(h, 'shadowOffsetY') as number[];
    expect(throwY).toBeCloseTo(0);
    // The shape is drawn `away` to the right of where the shadow lands,
    // and the shadow is cast back by the same distance.
    const fill = h.context.calls.findIndex(call => call.name === 'fill');
    const shape = h.context.calls.slice(0, fill).findLast(call => call.name === 'rect')!.args as number[];
    expect(shape[0] + throwX / 2).toBe(50 + 3 - 2);
    expect(shape.slice(1)).toEqual([50 + 4 - 2, 104, 44]);
    // Thrown past the clip, so the shape itself never shows.
    expect(shape[0]).toBeGreaterThan(50 + 100 + 6 * 2 + 2 + 3 + 4);
    // The background follows the shadow, and the shadow state does not
    // outlive it.
    expect(callArgs(h.context, 'set:fillStyle')).toEqual(['#000', '#fff']);
    expect(h.context.shadowColor).toBe('rgba(0, 0, 0, 0)');
  });

  it('turns a node about a pivot given as a share of its size', () => {
    const h = new RenderHarness();
    const root = h.createNode('app', UiNodeType.Column);
    h.append(
      root,
      box(h, 'card', { width: 100, height: 40, transform: { originX: 0.5, originY: 0.5, rotation: Math.PI } })
    );
    h.layout(root);
    h.render(root);
    // Into its middle, turned, and back out: the half turn leaves it where it was laid out.
    const translates = callArgs(h.context, 'translate') as number[][];
    expect(translates).toContainEqual([50, 20]);
    expect(translates).toContainEqual([-50, -20]);
    expect(callArgs(h.context, 'rotate')).toContainEqual([Math.PI]);
  });

  it('carries the throw through the transform', () => {
    // A quarter turn: what is thrown along the node's x lands on the
    // device's y, and the cast back has to follow it there.
    const h = new RenderHarness();
    // A context that tracks its matrix, as a real one does, so the turn is the node's own.
    const tracked = h.context as unknown as { matrix: number[]; getTransform?: () => object };
    tracked.getTransform = () => {
      const [a, b, c, d, e, f] = tracked.matrix;
      return { a, b, c, d, e, f };
    };
    const root = h.createNode('app', UiNodeType.Column);
    h.append(
      root,
      box(h, 'card', {
        width: 100,
        height: 40,
        transform: { rotation: Math.PI / 2 },
        boxShadows: [boxShadow(0, 0, 4, 0, '#000')]
      })
    );
    h.layout(root);
    h.render(root);
    const [throwX] = shadowSets(h, 'shadowOffsetX') as number[];
    const [throwY] = shadowSets(h, 'shadowOffsetY') as number[];
    expect(throwX).toBeCloseTo(0);
    expect(throwY).toBeLessThan(-100);
    expect(shadowSets(h, 'shadowBlur')).toEqual([4]);
  });

  it('skips a transparent shadow and one whose colour names nothing', () => {
    const h = new RenderHarness();
    const root = h.createNode('app', UiNodeType.Column);
    h.append(
      root,
      box(h, 'card', {
        width: 100,
        height: 40,
        boxShadows: [boxShadow(0, 2, 4, 0, 'rgba(0, 0, 0, 0)'), boxShadow(0, 2, 4, 0, 'notAColour')]
      })
    );
    h.layout(root);
    h.render(root);
    expect(shadowSets(h, 'shadowColor')).toEqual([]);
  });
});

describe('Canvas2DRenderer culling', () => {
  it('skips subtrees entirely outside the viewport', () => {
    const h = new RenderHarness();
    const root = h.createNode('app', UiNodeType.Column);
    const offscreen = box(h, 'offscreen', { width: 50, height: 50, backgroundColor: '#f00', marginTop: 700 });
    h.append(root, offscreen);
    h.layout(root);
    h.render(root);
    expect(callArgs(h.context, 'fillRect')).toEqual([]);
  });

  it('paints an absolute child of an empty parent, however small the parent', () => {
    // A floating panel in an otherwise empty wrapper: the wrapper's box
    // is nothing, at the window's edge, and the panel's is on screen.
    // Culling the wrapper by its own box lost the panel with it.
    const h = new RenderHarness(400, 300);
    const root = h.createNode('app', UiNodeType.Row);
    root.setProperty('width', 400);
    root.setProperty('height', 300);
    const wrapper = h.createNode('wrapper', UiNodeType.Column);
    const panel = box(h, 'panel', {
      position: 'absolute',
      right: 16,
      bottom: 16,
      width: 120,
      height: 50,
      backgroundColor: '#0f0'
    });
    h.append(wrapper, panel);
    h.append(root, box(h, 'page', { flexGrow: 1, height: 300 }), wrapper);
    h.layout(root, Constraints.tight(400, 300));
    h.render(root);
    expect(callArgs(h.context, 'fillRect')).toContainEqual([264, 234, 120, 50]);
  });

  it('skips invisible subtrees', () => {
    const h = new RenderHarness();
    const root = h.createNode('app', UiNodeType.Column);
    const hidden = box(h, 'hidden', { width: 100, height: 100, visible: false });
    const child = box(h, 'child', { width: 50, height: 50, backgroundColor: '#f00' });
    h.append(hidden, child);
    h.append(root, hidden);
    h.layout(root);
    h.render(root);
    expect(callArgs(h.context, 'fillRect')).toEqual([]);
  });
});

/**
 * An opaque surface: the browser draws subpixel (LCD) text only onto
 * opaque pixels, and a copy from a transparent canvas the text was kept
 * in is grayscale, so on one the renderer draws text every frame and
 * keeps nothing in transparent canvases.
 */
describe('Canvas2DRenderer on an opaque surface', () => {
  function drawText(opaque: boolean): { fills: number; layers: number } {
    const h = new RenderHarness();
    const root = h.createNode('app', UiNodeType.Column);
    const text = h.createNode('text', UiNodeType.Text);
    text.setProperty('text', 'Hello');
    h.append(root, text);
    h.layout(root);
    // A context that says where it draws, which the text cache needs.
    const context = new RecordingCanvasContext({ transform: true });
    const surface = new CanvasSurface(new FakeCanvasHost(context), { opaque });
    let layers = 0;
    const renderer = new Canvas2DRenderer({
      surface,
      createLayerCanvas: (width, height) => {
        layers++;
        const host = new FakeCanvasHost(new RecordingCanvasContext({ transform: true }));
        host.width = width;
        host.height = height;
        return host;
      }
    });
    surface.setLogicalSize(800, 600, 1);
    for (let frame = 0; frame < 3; frame++) {
      renderer.render(root, { layout: h.engine, text: h.measurer, now: Number.MAX_SAFE_INTEGER });
    }
    return { fills: callArgs(context, 'fillText').length, layers };
  }

  it('draws text onto the surface every frame, and keeps it in no transparent canvas', () => {
    // The control: on a see-through surface the text is kept and copied.
    expect(drawText(false).layers).toBeGreaterThan(0);

    const opaque = drawText(true);
    expect(opaque.layers).toBe(0);
    expect(opaque.fills).toBe(3);
  });
});

describe('Canvas2DRenderer images', () => {
  it('draws an image into the box with object-fit', () => {
    const h = new RenderHarness();
    const root = h.createNode('app', UiNodeType.Column);
    const image = { width: 100, height: 50 } as ImageBitmap;
    const node = box(h, 'node', { width: 100, height: 100, image, objectFit: 'contain' });
    h.append(root, node);
    h.layout(root);
    h.render(root);
    const draws = callArgs(h.context, 'drawImage');
    expect(draws).toHaveLength(1);
    expect(draws[0][0]).toBe(image);
    expect(draws[0].slice(1)).toEqual([0, 25, 100, 50]);
  });

  it('puts a picture and its rounded clip on device pixels, as its box is', () => {
    // 1.5x: a picture at 10.4 would cover device 15.6 to 46.05 and be
    // resampled across both edges.
    const h = new RenderHarness(800, 600, 1.5, { groups: true });
    const root = h.createNode('app', UiNodeType.Column);
    root.setProperty('padding', 10.4);
    const image = { width: 40, height: 40 } as ImageBitmap;
    const node = box(h, 'node', { width: 20.3, height: 20, image, objectFit: 'fill', borderRadius: 4 });
    h.append(root, node);
    h.layout(root);
    h.render(root);
    const [, x, y, width, height] = callArgs(h.context, 'drawImage').at(-1)! as number[];
    expect([x * 1.5, (x + width) * 1.5, y * 1.5, (y + height) * 1.5].map(Math.round)).toEqual([16, 46, 16, 46]);
    expect(x * 1.5).toBeCloseTo(16);
    expect((x + width) * 1.5).toBeCloseTo(46);
    // The rounded clip starts at the snapped edge, where the background does.
    const [clipX] = callArgs(h.context, 'moveTo').at(-1)! as number[];
    expect((clipX! - 4) * 1.5).toBeCloseTo(16);
  });

  it('leaves a picture under its own scale where layout put it', () => {
    const h = new RenderHarness(800, 600, 1.5, { groups: true });
    const root = h.createNode('app', UiNodeType.Column);
    root.setProperty('padding', 10.4);
    const image = { width: 40, height: 40 } as ImageBitmap;
    const node = box(h, 'node', {
      width: 20.3,
      height: 20,
      image,
      objectFit: 'fill',
      transform: { scaleX: 1.1, scaleY: 1.1 }
    });
    h.append(root, node);
    h.layout(root);
    h.render(root);
    expect((callArgs(h.context, 'drawImage').at(-1)! as unknown[]).slice(1)).toEqual([10.4, 10.4, 20.3, 20]);
  });

  it('draws nothing without an image', () => {
    const h = new RenderHarness();
    const root = h.createNode('app', UiNodeType.Column);
    const node = box(h, 'node', { width: 100, height: 100 });
    h.append(root, node);
    h.layout(root);
    h.render(root);
    expect(callArgs(h.context, 'drawImage')).toEqual([]);
  });
});

describe('Canvas2DRenderer lifted nodes', () => {
  /**
   * A scrolled row with three cards, the middle one carrying a picture
   * that is `lift`ed and transformed far outside the row. It is the
   * shape a shared element morphing back into a list makes, and the
   * only shape `lift` exists for.
   */
  function liftedHarness(lift: boolean) {
    const h = new RenderHarness();
    const scroll = h.createNode('scroll', UiNodeType.ScrollView);
    scroll.setProperty('width', 200);
    scroll.setProperty('height', 100);
    scroll.setProperty('direction', 'row');
    const a = box(h, 'a', { width: 60, height: 100, backgroundColor: '#aaa', flexShrink: 0 });
    const picture = box(h, 'picture', {
      width: 60,
      height: 100,
      backgroundColor: '#bbb',
      flexShrink: 0,
      // Straight up, out of the row's band entirely.
      transform: { x: 0, y: 0, translateX: 0, translateY: -300, scaleX: 1, scaleY: 1, rotation: 0 }
    });
    const c = box(h, 'c', { width: 60, height: 100, backgroundColor: '#ccc', flexShrink: 0 });
    if (lift) {
      picture.setProperty('lift', true);
    }
    h.append(scroll, a, picture, c);
    h.layout(scroll, Constraints.loose(800, 600));
    h.render(scroll);
    return h;
  }

  it('paints a lifted node last, so it is over everything in the tree', () => {
    const h = liftedHarness(true);
    expect(callArgs(h.context, 'fillRect')).toEqual([
      [0, 0, 60, 100],
      [120, 0, 60, 100],
      [60, 0, 60, 100]
    ]);
  });

  it("leaves an unlifted node inside its ancestors' clip, where a transform out of it is culled", () => {
    const h = liftedHarness(false);
    // The picture's transform puts it 300 above the scroll view that
    // clips it, so nothing of it would show: culled through its
    // transform, not drawn into the clip.
    expect(callArgs(h.context, 'fillRect')).toEqual([
      [0, 0, 60, 100],
      [120, 0, 60, 100]
    ]);
  });

  it('draws a lifted node outside the clip its ancestors impose', () => {
    const h = liftedHarness(true);
    // Every clip the walk opened is closed before the top layer runs,
    // so the picture is drawn with the row's rectangle no longer in
    // force: the last `clip` call comes before the last `fillRect`.
    const names = callNames(h.context);
    expect(names.lastIndexOf('clip')).toBeLessThan(names.lastIndexOf('fillRect'));
    expect(names.lastIndexOf('restore')).toBeGreaterThan(names.lastIndexOf('fillRect'));
  });

  it('keeps the ancestors scroll offset, which is not a clip', () => {
    const h = new RenderHarness();
    const scroll = h.createNode('scroll', UiNodeType.ScrollView);
    scroll.setProperty('width', 100);
    scroll.setProperty('height', 100);
    scroll.setProperty('scrollY', 40);
    const a = box(h, 'a', { width: 40, height: 100, backgroundColor: '#aaa', flexShrink: 0 });
    const picture = box(h, 'picture', { width: 40, height: 100, backgroundColor: '#bbb', flexShrink: 0, lift: true });
    h.append(scroll, a, picture);
    h.layout(scroll, Constraints.loose(800, 600));
    h.render(scroll);
    // The scroll offset is applied twice: once by the walk, and once
    // again when the top layer replays the ancestors. A lifted node
    // escapes the clip and nothing else, so it lands where it would
    // have landed had nothing lifted it.
    expect(callArgs(h.context, 'translate')).toEqual([
      [0, -40],
      [0, -40]
    ]);
    expect(callArgs(h.context, 'fillRect')).toEqual([
      [0, 0, 40, 100],
      [0, 100, 40, 100]
    ]);
  });

  it('holds a lift to its boundary, so a later layer still paints over it', () => {
    // Two screens overlapping while one replaces the other, as a route
    // transition has them: the one leaving holds a lifted picture. It
    // must escape the row it lives in and still go under the screen
    // arriving after it, or the last navigation's artwork flies across
    // the new page.
    const h = new RenderHarness();
    const stack = h.createNode('stack', UiNodeType.Box);
    const leaving = box(h, 'leaving', { position: 'absolute', left: 0, top: 0, width: 400, height: 300 });
    leaving.setProperty('liftBoundary', true);
    const row = h.createNode('row', UiNodeType.ScrollView);
    row.setProperty('width', 400);
    row.setProperty('height', 60);
    const picture = box(h, 'picture', {
      width: 60,
      height: 60,
      backgroundColor: '#bbb',
      flexShrink: 0,
      lift: true,
      transform: { x: 0, y: 0, translateX: 0, translateY: -200, scaleX: 1, scaleY: 1, rotation: 0 }
    });
    const arriving = box(h, 'arriving', {
      position: 'absolute',
      left: 0,
      top: 0,
      width: 400,
      height: 300,
      backgroundColor: '#ccc'
    });
    arriving.setProperty('liftBoundary', true);
    h.append(row, picture);
    h.append(leaving, row);
    h.append(stack, leaving, arriving);
    h.layout(stack, Constraints.loose(800, 600));
    h.render(stack);
    const fills = callArgs(h.context, 'fillRect');
    // The picture is drawn (so it escaped the row's clip) and the
    // arriving screen is drawn after it.
    expect(fills).toEqual([
      [0, 0, 60, 60],
      [0, 0, 400, 300]
    ]);
  });
});

describe('Canvas2DRenderer after a frame that threw', () => {
  it('draws the next frame through none of the clips the thrown one left open', () => {
    // A frame that throws is abandoned and the next one drawn (see
    // `UiScheduler`), but a canvas keeps its saved states from frame to
    // frame. One that threw inside a clipped box left the clip on, and the
    // frames after it, their clear included, were drawn through it: a
    // design tool showed parts of its window, then nothing, until reload.
    const h = new RenderHarness();
    const root = h.createNode('app', UiNodeType.Column);
    const clipped = box(h, 'clipped', { width: 100, height: 100, overflow: 'hidden' });
    const inside = box(h, 'inside', { width: 50, height: 50, backgroundColor: '#00f' });
    h.append(clipped, inside);
    h.append(root, clipped);
    h.layout(root);
    const fillRect = h.context.fillRect.bind(h.context);
    h.context.fillRect = () => {
      throw new Error('a draw that failed');
    };
    expect(() => h.render(root)).toThrow('a draw that failed');
    expect(savedDepth(h.context)).toBeGreaterThan(0);
    h.context.fillRect = fillRect;

    h.render(root);
    // Every state saved over both frames was restored, and the second
    // frame's clear came after the thrown frame's clip was taken off.
    expect(savedDepth(h.context)).toBe(0);
    const names = callNames(h.context);
    const secondClear = names.lastIndexOf('clearRect');
    const firstClip = names.indexOf('clip');
    expect(firstClip).toBeGreaterThan(-1);
    const between = names.slice(firstClip, secondClear);
    expect(between.filter(name => name === 'restore').length).toBe(between.filter(name => name === 'save').length + 1);
  });
});

describe('Canvas2DRenderer text whose direct drawing ends', () => {
  /**
   * A label changed on every frame for a while, then left alone while
   * frames drawn in part change something else. The cache drew the label
   * directly while it changed; a whole frame would now copy it, a level
   * apart in its glyphs' edges, so the frame its direct drawing ends on
   * draws it again.
   */
  function run(): { copied: number; drawn: number; whole: number; labelFrames: number[] } {
    const graph = new UiGraph();
    const measurer = new CharacterCountTextMeasurer();
    const engine = new LayoutEngine(measurer);
    const constraints = Constraints.tight(400, 300);
    const context = new RecordingCanvasContext({ transform: true });
    const surface = new CanvasSurface(new FakeCanvasHost(context));
    surface.setLogicalSize(400, 300, 1);
    const renderer = new Canvas2DRenderer({
      surface,
      scrollLayers: false,
      createLayerCanvas: (width, height) => {
        const host = new FakeCanvasHost(new RecordingCanvasContext({ transform: true }));
        host.width = width;
        host.height = height;
        return host;
      }
    });
    const root = graph.createNode('app', UiNodeType.Column);
    root.setProperty('alignItems', 'start');
    // Far enough apart that damage to one does not reach the other.
    root.setProperty('gap', 100);
    const label = graph.createNode('label', UiNodeType.Text);
    label.setProperty('text', 'count 0');
    const other = graph.createNode('other', UiNodeType.Box);
    for (const [key, value] of Object.entries({ width: 100, height: 40, flexShrink: 0, backgroundColor: '#ff0000' })) {
      other.setProperty(key, value);
    }
    graph.appendChild(root, label);
    graph.appendChild(root, other);
    engine.layout(root, constraints);
    let id = 1;
    const frame = (): void => {
      graph.processEnvironmentDirty();
      const dirty = new Map<UiNode, DirtyFlags>();
      for (const node of graph.getDirtyNodes().take()) {
        dirty.set(node, node.dirtyFlags);
        node.dirtyFlags = DirtyFlags.None;
      }
      const collected = new UiFrame(id++, 0, dirty);
      engine.layoutForFrame(collected, constraints, root);
      context.calls.length = 0;
      renderer.render(root, {
        layout: engine,
        text: measurer,
        now: Number.MAX_SAFE_INTEGER,
        changes: { frame: collected, geometryVersion: engine.geometryVersion }
      });
    };
    const set = (node: UiNode, property: string, value: unknown): void => {
      node.setProperty(property, value);
      graph.markDirty(node, propertyEffects(property));
    };

    frame();
    // The same length every time, so no box moves and no frame is whole for it.
    for (let k = 1; k <= 6; k++) {
      set(label, 'text', `count ${k}`);
      frame();
    }
    const stats = renderer.textCacheStats!;
    expect(stats.direct).toBeGreaterThan(0);
    const copied = stats.copied;
    const drawn = stats.drawn;
    renderer.resetDamageStats();
    // Frames that change only `other`. The label's text is the only
    // thing on the surface drawn as an image or as glyphs.
    const labelFrames: number[] = [];
    for (let k = 0; k < 120; k++) {
      set(other, 'backgroundColor', k % 2 === 0 ? '#00ff00' : '#ff0000');
      frame();
      if (callArgs(context, 'drawImage').length > 0 || callArgs(context, 'fillText').length > 0) {
        labelFrames.push(k);
      }
    }
    return {
      copied: stats.copied - copied,
      drawn: stats.drawn - drawn,
      whole: renderer.damageStats.whole,
      labelFrames
    };
  }

  it('draws it again once, as a copy, on a frame drawn in part', () => {
    const result = run();
    // Once, and not on the first quiet frame: after its run of direct draws.
    expect(result.labelFrames).toHaveLength(1);
    expect(result.labelFrames[0]).toBeGreaterThan(0);
    // Drawn into the cache (it changed since the cache last held it) and copied out.
    expect(result.copied).toBe(1);
    expect(result.drawn).toBe(1);
    // No frame was drawn whole for it.
    expect(result.whole).toBe(0);
  });
});

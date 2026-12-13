import { describe, expect, it } from 'vitest';

import { DirtyFlags } from '../../graph/DirtyFlags';
import { UiGraph } from '../../graph/UiGraph';
import type { UiNode } from '../../graph/UiNode';
import { UiNodeType } from '../../graph/UiNodeType';
import { lightTheme, darkTheme } from '../../environment/UiTheme';
import { Constraints } from '../../layout/LayoutTypes';
import { LayoutEngine } from '../../layout/LayoutEngine';
import { CharacterCountTextMeasurer } from '../../layout/TextMeasurer';
import { linearGradient } from '../../properties/UiGradient';
import { propertyEffects } from '../../properties/UiPropertyRegistry';
import { UiFrame } from '../../scheduler/UiFrame';
import { WebGPUChildIndex, indexRange } from './WebGPUChildIndex';
import { buildRenderList, createTextCache, type RenderList } from './WebGPURenderData';

const WIDTH = 400;
const HEIGHT = 300;
const ROW = 40;
const DPR = 2;

/**
 * A scrolled list drawn frame after frame twice: once by a build that
 * keeps a child index (`WebGPUChildIndex`) and once without. Every list
 * the first builds must be the list the second builds, float for float.
 */
class Harness {
  readonly graph = new UiGraph();
  readonly measurer = new CharacterCountTextMeasurer();
  readonly engine = new LayoutEngine(this.measurer);
  readonly app: UiNode;
  readonly list: UiNode;
  readonly content: UiNode;
  readonly rows: UiNode[] = [];
  readonly titles: UiNode[] = [];
  readonly index = new WebGPUChildIndex();
  private readonly kept = createTextCache();
  private readonly fresh = createTextCache();
  private frameId = 1;

  constructor(rows: number) {
    this.app = this.graph.createNode('app', UiNodeType.Column);
    this.app.setProperty('width', WIDTH);
    this.app.setProperty('height', HEIGHT);
    this.app.setProperty('theme', lightTheme);
    this.list = this.graph.createNode('list', UiNodeType.ScrollView);
    this.list.setProperty('width', WIDTH);
    this.list.setProperty('height', HEIGHT);
    this.list.setProperty('flexShrink', 0);
    this.graph.appendChild(this.app, this.list);
    this.content = this.graph.createNode('content', UiNodeType.Column);
    this.graph.appendChild(this.list, this.content);
    for (let i = 0; i < rows; i++) {
      this.graph.appendChild(this.content, this.row(i));
    }
    this.graph.propagateEnvironment(this.app);
    this.engine.layout(this.app, Constraints.tight(WIDTH, HEIGHT));
    this.drain();
  }

  row(i: number): UiNode {
    const row = this.graph.createNode(`row-${i}`, UiNodeType.Row);
    row.setProperty('height', ROW);
    row.setProperty('padding', 6);
    row.setProperty('gap', 6);
    row.setProperty('borderRadius', 8);
    row.setProperty('backgroundColor', '#ffffff');
    const art = this.graph.createNode(`art-${i}`, UiNodeType.Box);
    art.setProperty('width', 28);
    art.setProperty('height', 28);
    art.setProperty('borderRadius', 4);
    art.setProperty('backgroundColor', '#e9e2d6');
    this.graph.appendChild(row, art);
    const lines = this.graph.createNode(`lines-${i}`, UiNodeType.Column);
    lines.setProperty('flexGrow', 1);
    this.graph.appendChild(row, lines);
    const title = this.graph.createNode(`title-${i}`, UiNodeType.Text);
    title.setProperty('text', `Track ${i}`);
    title.setProperty('fontSize', 13);
    title.setProperty('color', '#16181d');
    this.graph.appendChild(lines, title);
    const artist = this.graph.createNode(`artist-${i}`, UiNodeType.Text);
    artist.setProperty('text', `Artist ${i}`);
    artist.setProperty('fontSize', 11);
    this.graph.appendChild(lines, artist);
    this.rows.push(row);
    this.titles.push(title);
    return row;
  }

  set(node: UiNode, property: string, value: unknown): void {
    this.graph.applyAnimatedValue(node, property, value, propertyEffects(property));
  }

  private drain(): UiFrame {
    this.graph.processEnvironmentDirty();
    const dirty = new Map<UiNode, DirtyFlags>();
    for (const node of this.graph.getDirtyNodes().take()) {
      dirty.set(node, node.dirtyFlags);
      node.dirtyFlags = DirtyFlags.None;
    }
    return new UiFrame(this.frameId++, 0, dirty);
  }

  /** One frame: laid out, then built both ways, whole or culled to `cull`. Returns the first difference. */
  frame(cull?: { x: number; y: number; width: number; height: number }, reported = true): string | null {
    const collected = this.drain();
    this.engine.layoutForFrame(collected, Constraints.tight(WIDTH, HEIGHT), this.app);
    this.index.observe(
      reported ? { frame: collected, geometryVersion: this.engine.geometryVersion } : undefined,
      this.engine
    );
    const partial = cull === undefined ? null : { cull, lifted: [] };
    const build = (text: ReturnType<typeof createTextCache>, index: WebGPUChildIndex | null): RenderList => {
      text.atlas.beginFrame();
      return buildRenderList(this.app, this.engine, this.measurer, WIDTH, HEIGHT, DPR, 0, [], text, partial, index);
    };
    return difference(build(this.kept, this.index), build(this.fresh, null));
  }
}

function difference(a: RenderList, b: RenderList): string | null {
  const floats = (name: string, x: Float32Array, y: Float32Array): string | null => {
    if (x.length !== y.length) {
      return `${name}: ${x.length} floats against ${y.length}`;
    }
    for (let k = 0; k < x.length; k++) {
      if (!Object.is(x[k], y[k])) {
        return `${name}[${k}]: ${x[k]} against ${y[k]}`;
      }
    }
    return null;
  };
  const found =
    floats('instanceData', a.instanceData, b.instanceData) ??
    floats('texturedData', a.texturedData, b.texturedData) ??
    floats('clipData', a.clipData, b.clipData) ??
    floats('gradientData', a.gradientData, b.gradientData);
  if (found !== null) {
    return found;
  }
  const commands = (list: RenderList): string => JSON.stringify(list.commands);
  if (commands(a) !== commands(b)) {
    return `commands: ${commands(a)} against ${commands(b)}`;
  }
  const runs = (list: RenderList): string => JSON.stringify(list.textRuns);
  return runs(a) === runs(b) ? null : `text runs: ${runs(a)} against ${runs(b)}`;
}

/** Each step changes something and draws a frame; every frame must match. */
const STEPS: [string, (h: Harness) => void][] = [
  ['nothing changed', () => {}],
  ['a row hovered', h => h.set(h.rows[2]!, 'backgroundColor', '#f3efe8')],
  ['scrolled 3 px', h => h.set(h.list, 'scrollY', 3)],
  ['scrolled 3 px more', h => h.set(h.list, 'scrollY', 6)],
  ['scrolled by a part of a device pixel', h => h.set(h.list, 'scrollY', 6.25)],
  ['scrolled back to whole pixels', h => h.set(h.list, 'scrollY', 40)],
  [
    'a shadow added, which grows an extent without a box written',
    h => h.set(h.rows[0]!, 'boxShadows', [{ offsetX: 0, offsetY: 30, blurRadius: 12, spreadRadius: 4, color: '#000' }])
  ],
  ['a title retyped, which lays it out again', h => h.set(h.titles[4]!, 'text', 'A much longer title than before')],
  [
    'a row inserted at the top',
    h => {
      const row = h.row(1000);
      h.graph.insertBefore(h.content, row, h.content.firstChild);
      h.graph.propagateEnvironment(row);
    }
  ],
  ['a row hidden', h => h.set(h.rows[5]!, 'visible', false)],
  ['a row shown again', h => h.set(h.rows[5]!, 'visible', true)],
  ['a row half transparent', h => h.set(h.rows[6]!, 'opacity', 0.5)],
  ['a row moved by a transform', h => h.set(h.rows[7]!, 'transform', { x: 0, y: 0, translateX: 12 })],
  ['a row raised by zIndex', h => h.set(h.rows[8]!, 'zIndex', 1)],
  // Rows 5 to 12 on screen from here.
  ['scrolled further down', h => h.set(h.list, 'scrollY', 200)],
  [
    'gradients on some rows',
    h => {
      for (const row of h.rows.slice(10, 13)) {
        h.set(row, 'backgroundGradient', linearGradient(Math.PI, [{ color: '#ff0000' }, { color: '#0000ff' }]));
      }
    }
  ],
  [
    'a gradient added above them, which moves theirs along',
    h => h.set(h.rows[6]!, 'backgroundGradient', linearGradient(0, [{ color: '#00ff00' }, { color: '#0000ff' }]))
  ],
  ['a gradient row hovered', h => h.set(h.rows[11]!, 'backgroundColor', '#ffeedd')],
  [
    'rows that clip with rounded corners',
    h => {
      for (const row of h.rows.slice(9, 12)) {
        h.set(row, 'overflow', 'hidden');
        // A rounded clip inside a rounded clip: its parent link names the row's.
        const lines = row.firstChild!.nextSibling!;
        h.set(lines, 'overflow', 'hidden');
        h.set(lines, 'borderRadius', 3);
      }
    }
  ],
  ['a clip added above them, which moves theirs along', h => h.set(h.rows[7]!, 'overflow', 'hidden')],
  ['a row above the clips hovered', h => h.set(h.rows[8]!, 'backgroundColor', '#ddeeff')],
  ['a clipping row hovered, its clipping child kept', h => h.set(h.rows[10]!, 'backgroundColor', '#eeddff')],
  ['a clip taken away above them', h => h.set(h.rows[7]!, 'overflow', 'visible')],
  ['the clipping row hovered again', h => h.set(h.rows[10]!, 'backgroundColor', '#ffffff')],
  ['a clip added above them', h => h.set(h.rows[7]!, 'overflow', 'hidden')],
  [
    'another clip added above them, and a clipping row hovered, in one frame',
    h => {
      h.set(h.rows[6]!, 'overflow', 'hidden');
      h.set(h.rows[10]!, 'backgroundColor', '#eeddff');
    }
  ],
  ['scrolled 3 px with the clipping rows on screen', h => h.set(h.list, 'scrollY', 203)],
  ['scrolled 3 px more', h => h.set(h.list, 'scrollY', 206)],
  ['a colour set on a row, inherited by its text', h => h.set(h.rows[12]!, 'color', '#b3261e')],
  ['the theme changed at the root', h => h.set(h.app, 'theme', darkTheme)],
  ['nothing changed after all that', () => {}],
  ['scrolled to the end', h => h.set(h.list, 'scrollY', 100_000)]
];

describe('WebGPUChildIndex', () => {
  it('builds the list a walk of every child builds, frame after frame', () => {
    const h = new Harness(60);
    expect(h.frame()).toBeNull();
    for (const [step, change] of STEPS) {
      change(h);
      expect(h.frame(), step).toBeNull();
    }
    expect(h.index.skipped).toBeGreaterThan(0);
  });

  it('builds a frame culled to its damage the same', () => {
    const h = new Harness(60);
    expect(h.frame()).toBeNull();
    for (let i = 0; i < 6; i++) {
      h.set(h.rows[i % 4]!, 'backgroundColor', i % 2 === 0 ? '#f3efe8' : '#ffffff');
      const top = (i % 4) * ROW - 8;
      expect(h.frame({ x: 0, y: Math.max(0, top), width: WIDTH, height: ROW + 16 }), `frame ${i}`).toBeNull();
      h.set(h.list, 'scrollY', 2 * i);
      expect(h.frame(), `scrolled ${i}`).toBeNull();
    }
  });

  it('skips the rows off screen', () => {
    const h = new Harness(60);
    h.frame();
    const before = h.index.skipped;
    h.set(h.rows[2]!, 'backgroundColor', '#f3efe8');
    expect(h.frame()).toBeNull();
    // 300 px of 40 px rows: rows 0 to 7 reach the screen.
    expect(h.index.skipped - before).toBe(52);
  });

  it('drops an index whose child grew a shadow, though no box was written', () => {
    const h = new Harness(60);
    h.set(h.list, 'scrollY', 200);
    h.frame();
    const shadow = [{ offsetX: 0, offsetY: 120, blurRadius: 0, spreadRadius: 0, color: '#000' }];
    // Row 1 ends above the screen; its shadow reaches down onto it.
    h.set(h.rows[1]!, 'boxShadows', shadow);
    expect(h.frame()).toBeNull();
  });

  it('uses no index on a frame that did not report its changes', () => {
    const h = new Harness(60);
    h.frame();
    const before = h.index.skipped;
    h.set(h.rows[1]!, 'boxShadows', [{ offsetX: 0, offsetY: 400, blurRadius: 0, spreadRadius: 0, color: '#000' }]);
    expect(h.frame(undefined, false)).toBeNull();
    expect(h.index.skipped).toBe(before);
  });

  it('finds the children of a sorted list that reach a band', () => {
    const h = new Harness(60);
    const index = h.index.indexFor(h.content, null, h.engine)!;
    expect(index.children).toHaveLength(60);
    expect(indexRange(index, 0, 1)).toEqual([0, 1]);
    expect(indexRange(index, ROW * 10 + 1, ROW)).toEqual([10, 12]);
    expect(indexRange(index, ROW * 10, ROW)).toEqual([10, 11]);
    expect(indexRange(index, ROW * 100, ROW)).toEqual([60, 60]);
  });

  it('gives no index to a list with a sticky child', () => {
    const h = new Harness(60);
    h.set(h.rows[3]!, 'position', 'sticky');
    h.set(h.rows[3]!, 'top', 0);
    h.frame();
    expect(h.index.indexFor(h.content, null, h.engine)).toBeNull();
    h.set(h.list, 'scrollY', 400);
    expect(h.frame()).toBeNull();
  });
});

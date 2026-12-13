import { DirtyFlags } from '../graph/DirtyFlags';
import { UiGraph } from '../graph/UiGraph';
import type { UiNode } from '../graph/UiNode';
import { UiNodeType } from '../graph/UiNodeType';
import { lightTheme, darkTheme } from '../environment/UiTheme';
import { Constraints } from '../layout/LayoutTypes';
import { LayoutEngine } from '../layout/LayoutEngine';
import { CharacterCountTextMeasurer } from '../layout/TextMeasurer';
import { linearGradient } from '../properties/UiGradient';
import { propertyEffects } from '../properties/UiPropertyRegistry';
import { UiFrame } from '../scheduler/UiFrame';

/** The scene the child index specs draw, for WebGPU and Canvas2D alike. Test only. */
export const LIST_WIDTH = 400;
export const LIST_HEIGHT = 300;
export const LIST_ROW = 40;

/**
 * A scroll view over a column of rows, each a box and two lines of
 * text, laid out frame after frame as the runtime lays it out. A spec
 * draws each frame with and without a child index and compares.
 */
export class ListScene {
  readonly graph = new UiGraph();
  readonly measurer = new CharacterCountTextMeasurer();
  readonly engine = new LayoutEngine(this.measurer);
  readonly app: UiNode;
  readonly list: UiNode;
  readonly content: UiNode;
  readonly rows: UiNode[] = [];
  readonly titles: UiNode[] = [];
  private frameId = 1;

  constructor(rows: number) {
    this.app = this.graph.createNode('app', UiNodeType.Column);
    this.app.setProperty('width', LIST_WIDTH);
    this.app.setProperty('height', LIST_HEIGHT);
    this.app.setProperty('theme', lightTheme);
    this.list = this.graph.createNode('list', UiNodeType.ScrollView);
    this.list.setProperty('width', LIST_WIDTH);
    this.list.setProperty('height', LIST_HEIGHT);
    this.list.setProperty('flexShrink', 0);
    this.graph.appendChild(this.app, this.list);
    this.content = this.graph.createNode('content', UiNodeType.Column);
    this.graph.appendChild(this.list, this.content);
    for (let i = 0; i < rows; i++) {
      this.graph.appendChild(this.content, this.row(i));
    }
    this.graph.propagateEnvironment(this.app);
    this.engine.layout(this.app, Constraints.tight(LIST_WIDTH, LIST_HEIGHT));
    this.drain();
  }

  row(i: number): UiNode {
    const row = this.graph.createNode(`row-${i}`, UiNodeType.Row);
    row.setProperty('height', LIST_ROW);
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

  /** The nodes dirtied since the last frame, laid out: what a renderer is told of. */
  layoutFrame(): UiFrame {
    const collected = this.drain();
    this.engine.layoutForFrame(collected, Constraints.tight(LIST_WIDTH, LIST_HEIGHT), this.app);
    return collected;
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
}

/** Each step changes something and draws a frame; every frame must match. */
export const LIST_STEPS: [string, (h: ListScene) => void][] = [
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
  [
    'a row below the screen moved onto it by a transform',
    h => h.set(h.rows[30]!, 'transform', { x: 0, y: 0, translateY: -1000 })
  ],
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

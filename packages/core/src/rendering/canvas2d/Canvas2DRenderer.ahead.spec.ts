import { beforeEach, describe, expect, it } from 'vitest';

import { DirtyFlags } from '../../graph/DirtyFlags';
import { UiGraph } from '../../graph/UiGraph';
import { UiNodeType } from '../../graph/UiNodeType';
import type { UiNode } from '../../graph/UiNode';
import { LayoutEngine } from '../../layout/LayoutEngine';
import { Constraints } from '../../layout/LayoutTypes';
import { CharacterCountTextMeasurer } from '../../layout/TextMeasurer';
import { propertyEffects } from '../../properties/UiPropertyRegistry';
import { UiFrame } from '../../scheduler/UiFrame';
import { paintPictures } from '../PaintPicture';
import type { PaintSurface, UiPaint } from '../PaintSurface';
import { FakeCanvasHost, RecordingCanvasContext } from '../RenderTestUtils';
import { Canvas2DRenderer } from './Canvas2DRenderer';
import { CanvasSurface } from './CanvasSurface';

/**
 * Pictures made between frames, ahead of a scroll: `prepareAhead`.
 *
 * The surface is 400 by 300 at a device pixel ratio of 2: a scroll view
 * that fills it, over eight painted rows 200 high, at 0, 200 ... 1400.
 * One screen past the surface is 400 pixels, so rows starting at 400 and
 * 600 are near and the ones from 800 down are not.
 */
describe('Canvas2DRenderer.prepareAhead', () => {
  let graph: UiGraph;
  let engine: LayoutEngine;
  let renderer: Canvas2DRenderer;
  let list: UiNode;
  let rows: UiNode[];
  let painted: string[];
  const constraints = Constraints.tight(400, 300);

  beforeEach(() => {
    graph = new UiGraph();
    engine = new LayoutEngine(new CharacterCountTextMeasurer());
    const surface = new CanvasSurface(new FakeCanvasHost(new RecordingCanvasContext({ transform: true })));
    surface.setLogicalSize(400, 300, 2);
    renderer = new Canvas2DRenderer({ surface, textCache: false, scrollLayers: false });
    painted = [];
    const root = graph.createNode('app', UiNodeType.Column);
    list = graph.createNode('list', UiNodeType.ScrollView);
    list.setProperty('width', 400);
    list.setProperty('height', 300);
    const column = graph.createNode('rows', UiNodeType.Column);
    rows = [];
    for (let k = 0; k < 8; k++) {
      const row = graph.createNode(`row${k}`, UiNodeType.Paint);
      row.setProperty('height', 200);
      row.setProperty('flexShrink', 0);
      const paint: UiPaint = {
        draw(surface: PaintSurface, box) {
          painted.push(row.id);
          surface.beginPath();
          surface.rect(0, 0, box.width, box.height);
          surface.fillColor('#336699');
          surface.fill();
        },
        inputs: [k]
      };
      row.setProperty('paint', paint);
      graph.appendChild(column, row);
      rows.push(row);
    }
    graph.appendChild(list, column);
    graph.appendChild(root, list);
    engine.layout(root, constraints);
    frame(root);
    rootNode = root;
  });

  let rootNode: UiNode;
  let frameId = 1;

  function frame(root: UiNode = rootNode): void {
    graph.processEnvironmentDirty();
    const dirty = new Map<UiNode, DirtyFlags>();
    for (const node of graph.getDirtyNodes().take()) {
      dirty.set(node, node.dirtyFlags);
      node.dirtyFlags = DirtyFlags.None;
    }
    engine.layoutForFrame(new UiFrame(frameId++, 0, dirty), constraints, root);
    renderer.render(root, { layout: engine, text: new CharacterCountTextMeasurer(), now: 0 });
  }

  it('makes the pictures of the rows within a screen of the view, nearest first, and no others', () => {
    // The first frame drew what shows.
    expect(painted).toEqual(['row0', 'row1']);
    painted.length = 0;

    expect(renderer.prepareAhead(engine, Infinity)).toBe(false);
    expect(painted).toEqual(['row2', 'row3']);
    expect(rows.map(row => paintPictures.hasPicture(row))).toEqual([
      true,
      true,
      true,
      true,
      false,
      false,
      false,
      false
    ]);
  });

  it('runs no painter for a row made ahead when it scrolls into view', () => {
    renderer.prepareAhead(engine, Infinity);
    painted.length = 0;
    list.setProperty('scrollY', 400);
    graph.markDirty(list, propertyEffects('scrollY'));
    frame();
    expect(painted).toEqual([]);
  });

  it('looks at a node more than three screens away only every fourth turn', () => {
    // Four more rows, at 1600 to 2200: 1300 and more past the surface.
    const column = rows[0]!.parent!;
    for (let k = 8; k < 12; k++) {
      const row = graph.createNode(`row${k}`, UiNodeType.Paint);
      row.setProperty('height', 200);
      row.setProperty('flexShrink', 0);
      row.setProperty('paint', { draw() {}, inputs: [k] } satisfies UiPaint);
      graph.appendChild(column, row);
      rows.push(row);
    }
    engine.layout(rootNode, constraints);
    frame();
    const looked: string[] = [];
    const reader = new Proxy(engine, {
      get(target, name) {
        if (name === 'screenBox') {
          return (node: UiNode) => (looked.push(node.id), target.screenBox(node));
        }
        const value = Reflect.get(target, name) as unknown;
        return typeof value === 'function' ? value.bind(target) : value;
      }
    });
    const turn = () => {
      looked.length = 0;
      renderer.prepareAhead(reader, Infinity);
      return [...looked];
    };
    const near = ['row4', 'row5', 'row6', 'row7'];
    const far = ['row8', 'row9', 'row10', 'row11'];
    expect(turn()).toEqual(['row2', 'row3', ...near, ...far]);
    expect(turn()).toEqual(near);
    expect(turn()).toEqual(near);
    expect(turn()).toEqual(near);
    expect(turn()).toEqual([...near, ...far]);
  });

  /** Turns at a deadline of `slice` on a clock that moves one a reading, until one says it is done. */
  function turnsUntilDone(slice: number, reader = engine): (boolean | number)[] {
    let time = 0;
    const clock = () => time++;
    const turns: (boolean | number)[] = [];
    do {
      turns.push(renderer.prepareAhead(reader, time + slice, clock));
    } while (turns.at(-1) === true && turns.length < 100);
    return turns;
  }

  it('stops at the deadline, in the search or in making, and goes on from there the next turn', () => {
    painted.length = 0;
    const turns = turnsUntilDone(3);
    expect(turns.length).toBeGreaterThan(2);
    expect(turns.at(-1)).toBe(false);
    expect(painted).toEqual(['row2', 'row3']);
  });

  it('does a node at least a turn, so turns that start past their deadline still come to an end', () => {
    painted.length = 0;
    // On a Mockz board the search through three thousand painted nodes
    // took a whole turn: a turn that stopped before doing anything asked
    // for the next without end.
    const turns = turnsUntilDone(-1);
    expect(turns.at(-1)).toBe(false);
    expect(turns.length).toBeLessThan(rows.length + 4);
    expect(painted).toEqual(['row2', 'row3']);
  });

  it('looks again only after frames at a painted node it has no picture to make for', () => {
    rows[2]!.setProperty('paint', undefined);
    engine.layout(rootNode, constraints);
    frame();
    painted.length = 0;
    expect(renderer.prepareAhead(engine, Infinity)).toBe(false);
    expect(paintPictures.hasPicture(rows[2]!)).toBe(false);
    // Not asked for again, search after search.
    expect(turnsUntilDone(0).at(-1)).toBe(false);
    expect(turnsUntilDone(0).at(-1)).toBe(false);
    expect(painted).toEqual(['row3']);
  });
});

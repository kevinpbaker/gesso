import { describe, expect, it } from 'vitest';

import { Box, Column } from '../composition/UiComponents';
import type { UiElement } from '../composition/UiElement';
import { UiGraphBuilder } from '../composition/UiGraphBuilder';
import { DirtyFlags } from '../graph/DirtyFlags';
import { UiGraph } from '../graph/UiGraph';
import type { UiNode } from '../graph/UiNode';
import { UiManualFrameClock } from '../scheduler/UiFrameClock';
import { UiScheduler } from '../scheduler/UiScheduler';
import { LayoutEngine } from './LayoutEngine';
import { Constraints } from './LayoutTypes';
import { percent } from './UiLength';

function harness() {
  const graph = new UiGraph();
  const engine = new LayoutEngine();
  const clock = new UiManualFrameClock(() => {});
  let root: UiNode | undefined;
  const scheduler = new UiScheduler({
    clock: callback => {
      clock.setCallback(callback);
      return clock;
    },
    dirty: graph.getDirtyNodes(),
    onFrame: frame => engine.layoutForFrame(frame, Constraints.tight(1920, 1080), root!)
  });
  graph.setDirtyListener(() => scheduler.notifyDirty());
  graph.setNodeRemovedListener((node, parent) => engine.detachNode(node, parent));
  const builder = new UiGraphBuilder(graph);
  let at = 0;
  return {
    build: (element: UiElement) => (root = builder.build(element)),
    set: (node: UiNode, name: string, value: unknown) =>
      graph.updateProperty(node.id, name, value, name === 'zIndex' ? DirtyFlags.Paint : DirtyFlags.Layout),
    frame: () => clock.tick((at += 16)),
    box: (node: UiNode) => engine.worldBox(node)
  };
}

/**
 * A design tool lifts a layer out of the flow to drag it, and puts it
 * back when it is let go. What it was placed against then takes a new
 * size, and the layer was placed there as if it were still lifted: in
 * the corner, at 0, 0.
 */
describe('a child taken out of the flow and put back', () => {
  const page = () => {
    const h = harness();
    const root = h.build(
      Box(
        { position: 'relative', width: percent(100), height: percent(100) },
        Box(
          { position: 'relative', width: percent(100), height: percent(100) },
          Column(
            { width: percent(100), minHeight: percent(100), gap: 32, x: 'center', y: 'center' },
            Box({ width: 176, height: 54 }),
            Column({ width: 450 }, Box({ height: 355 }))
          )
        )
      )
    );
    const view = root.firstChild!;
    const [logo, card] = [view.firstChild!.firstChild!, view.firstChild!.firstChild!.nextSibling!];
    h.frame();
    return { h, view, logo, card };
  };

  it('stays in its place when what it was placed against takes a new size', () => {
    const { h, view, card } = page();
    const before = h.box(card);
    Object.entries({ position: 'absolute', left: 735, top: 405 }).forEach(([name, value]) => h.set(card, name, value));
    h.frame();
    expect(h.box(card)).toMatchObject({ x: 735, y: 405 });
    ['position', 'left', 'top'].forEach(name => h.set(card, name, undefined));
    h.frame();
    expect(h.box(card)).toEqual(before);
    h.set(view, 'height', 900);
    h.frame();
    expect(h.box(card)).toEqual({ ...before, y: before.y - 90 });
  });

  it('stays in its place when what it was anchored to moves', () => {
    const { h, view, logo, card } = page();
    const before = h.box(card);
    Object.entries({ position: 'absolute', anchor: logo }).forEach(([name, value]) => h.set(card, name, value));
    h.frame();
    expect(h.box(card).x).toBe(before.x);
    expect(h.box(card).y).not.toBe(before.y);
    h.set(card, 'position', undefined);
    h.frame();
    expect(h.box(card)).toEqual(before);
    h.set(view, 'height', 900);
    h.frame();
    expect(h.box(card)).toEqual({ ...before, y: before.y - 90 });
  });
});

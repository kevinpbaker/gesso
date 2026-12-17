import { describe, expect, it } from 'vitest';

import { UiNodeType } from '../graph/UiNodeType';
import type { UiNode } from '../graph/UiNode';
import type { UiLayoutChild } from './CustomLayout';
import type { LayoutEngine } from './LayoutEngine';
import type { LayoutRecord } from './LayoutRecord';
import { LayoutHarness } from './LayoutTestUtils';
import { column, page, randomCase, row, runTree, text, words } from './LayoutTreeTestUtils';
import type { Edit, Tree } from './LayoutTreeTestUtils';
import { Constraints } from './LayoutTypes';

/**
 * What a node is asked is handed over as constraints that exist already
 * wherever there are any: those its record holds, or those the node
 * before it was asked (`LayoutEngine.ask`). One object is then held by
 * many records at once and over many frames, which is right only while
 * nothing writes to one, and while no record holds one for two questions.
 */

interface Inner {
  ask(rec: LayoutRecord, minWidth: number, maxWidth: number, minHeight: number, maxHeight: number): Constraints;
  measure(node: UiNode, constraints: Constraints): void;
  record(node: UiNode): LayoutRecord;
  isFragment(node: UiNode): boolean;
}
const innerOf = (engine: LayoutEngine): Inner => engine as unknown as Inner;

/** An engine that makes every question anew, as it was before any was reused. */
function askAnew(engine: LayoutEngine): void {
  innerOf(engine).ask = (_, ...bounds) => new Constraints(...bounds);
}

const valueOf = (c: Constraints): string => [c.minWidth, c.maxWidth, c.minHeight, c.maxHeight].join(' ');

/** Reports constraints that changed after they were handed over, and a record that holds one object for two questions. */
function watch(engine: LayoutEngine, faults: string[]): { asked: number; objects: Set<Constraints> } {
  const inner = innerOf(engine);
  const measure = inner.measure.bind(engine);
  const values = new Map<Constraints, string>();
  const bases = new WeakMap<LayoutRecord, Map<Constraints, string>>();
  const seen = { asked: 0, objects: new Set<Constraints>() };
  inner.measure = (at, constraints) => {
    const rec = inner.record(at);
    // Marked dirty, it answers everything anew and remembers nothing.
    if (rec.measureDirty) bases.delete(rec);
    values.set(constraints, values.get(constraints) ?? valueOf(constraints));
    seen.asked++;
    seen.objects.add(constraints);
    measure(at, constraints);
    for (const [held, value] of values) {
      if (valueOf(held) !== value) faults.push(`${at.type}: ${value} became ${valueOf(held)}`);
    }
    if (inner.isFragment(at)) return;
    const base = `${rec.percentWidth ? rec.lastBaseWidth : ''} by ${rec.percentHeight ? rec.lastBaseHeight : ''}`;
    const asked = bases.get(rec) ?? new Map<Constraints, string>();
    bases.set(rec, asked);
    const before = asked.get(rec.lastConstraints) ?? base;
    if (before !== base) faults.push(`${at.type}: one object asked against ${before} and against ${base}`);
    asked.set(rec.lastConstraints, base);
  };
  return seen;
}

const SEARCHED = 1500;

describe('what a node is asked', () => {
  it('is answered as it is when every question is made anew, over random trees and edits', () => {
    const wrong: string[] = [];
    for (let seed = 0; seed < SEARCHED; seed++) {
      const { tree, edits } = randomCase(seed);
      const reused = runTree(tree, edits);
      const anew = runTree(tree, edits, askAnew);
      // The counts too: an answer found where there was none, or missed, shows there first.
      if (reused.frames.join() !== anew.frames.join() || reused.measured.join() !== anew.measured.join()) {
        wrong.push(`seed ${seed}: ${JSON.stringify({ tree, edits })}`);
      }
    }
    expect(wrong).toEqual([]);
  }, 30_000);

  it('never changes while something holds it, and is one question to a record, over random trees and edits', () => {
    const wrong: string[] = [];
    let asked = 0;
    let objects = 0;
    for (let seed = 0; seed < SEARCHED / 3; seed++) {
      const { tree, edits } = randomCase(seed);
      const faults: string[] = [];
      let seen: ReturnType<typeof watch> | undefined;
      runTree(tree, edits, engine => void (seen = watch(engine, faults)));
      asked += seen!.asked;
      objects += seen!.objects.size;
      if (faults.length > 0) wrong.push(`seed ${seed}, ${faults[0]}: ${JSON.stringify({ tree, edits })}`);
    }
    expect(wrong).toEqual([]);
    // Nothing is proved about reuse where nothing is reused.
    expect(objects).toBeLessThan(asked * 0.6);
  }, 30_000);

  /** How many constraints objects the nodes of a tree were asked with, over a mount and some edits. */
  const objectsOver = (tree: Tree, edits: Edit[]): number => {
    let seen: ReturnType<typeof watch> | undefined;
    runTree(tree, edits, engine => void (seen = watch(engine, [])));
    return seen!.objects.size;
  };

  it('is one object for siblings that are asked the same', () => {
    const siblings = Array.from({ length: 40 }, () => text(words(3)));
    // Each is asked at least two questions at each width.
    expect(objectsOver(page(column({}, ...siblings)), [{ resize: [260, 400] }])).toBeLessThan(40);
  });

  it('is an object the record holds already, when it is asked again', () => {
    // Rows that differ, so that none can be handed what the one before it was asked.
    const rows = Array.from({ length: 40 }, (_, i) => row({ padding: i }, text(words(3)), column({}, text('ab'))));
    const again: Edit = { resize: [300, 400] };
    // Two more: the window's own, one a resize.
    expect(objectsOver(page(...rows), [again, again])).toBe(objectsOver(page(...rows), []) + 2);
  });

  it('is not what its children are asked, where it is padded on either axis', () => {
    const askedOfContent = (property: string): Set<string> => {
      const h = new LayoutHarness();
      const custom = h.createNode('custom', UiNodeType.Box);
      custom.setProperty(property, 20);
      // Measured and placed: both are told.
      const given = new Set<string>();
      custom.setProperty('layout', {
        name: 'watching',
        layout(_: readonly UiLayoutChild[], constraints: Constraints) {
          given.add(`${constraints.maxWidth} by ${constraints.maxHeight}`);
          return { width: 10, height: 10 };
        }
      });
      h.append(custom, h.createNode('child', UiNodeType.Box));
      h.layout(custom, Constraints.tight(300, 400));
      return given;
    };
    // Padded on one axis alone, so that a check of the other would not notice.
    expect(askedOfContent('paddingX')).toEqual(new Set(['260 by 400']));
    expect(askedOfContent('paddingY')).toEqual(new Set(['300 by 360']));
    const [wrapped] = runTree(page(row({ paddingX: 20 }, text(words(30)))), []).frames;
    expect(wrapped).toContain('text 20 0 260 ');
  });

  it('is not an object of a custom layout, which is application code and may write to its own', () => {
    const h = new LayoutHarness();
    const custom = h.createNode('custom', UiNodeType.Box);
    const children = ['a', 'b'].map(id => h.createNode(id, UiNodeType.Box));
    const given: Constraints[] = [];
    const reused = { minWidth: 0, maxWidth: 0, minHeight: 10, maxHeight: 10 };
    custom.setProperty('layout', {
      name: 'careless',
      layout(items: readonly UiLayoutChild[], constraints: Constraints) {
        given.push(constraints);
        for (const item of items) {
          reused.minWidth = reused.maxWidth = constraints.maxWidth / (item.index + 1);
          item.measure(reused as Constraints);
        }
        return { width: 10, height: 10 };
      }
    });
    h.append(custom, ...children);
    for (const width of [100, 60, 100]) {
      h.layout(custom, Constraints.tight(width, 100));
      expect(children.map(child => h.record(child).lastConstraints.maxWidth)).toEqual([width, width / 2]);
      expect(children.map(child => h.box(child).width)).toEqual([width, width / 2]);
    }
    expect(given.length).toBeGreaterThan(0);
    expect(given).not.toContain(h.record(custom).lastConstraints);
  });
});

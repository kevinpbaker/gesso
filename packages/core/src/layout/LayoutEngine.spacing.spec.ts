import { describe, expect, it } from 'vitest';

import { UiNodeType } from '../graph/UiNodeType';
import { LayoutHarness } from './LayoutTestUtils';
import { percent } from './UiLength';
import { Constraints } from './LayoutTypes';

/**
 * The axis properties, and the order they resolve in: a side beats its
 * axis, and an axis beats the shorthand, which is why
 * `padding` stayed a single number rather than growing a tuple.
 */
describe('paddingX and paddingY', () => {
  it('pad the two axes independently', () => {
    const harness = new LayoutHarness();
    const root = harness.createNode('app', UiNodeType.Box);
    root.setProperty('paddingX', 16);
    root.setProperty('paddingY', 10);
    const child = harness.createNode('child', UiNodeType.Box);
    child.setProperty('width', 40);
    child.setProperty('height', 20);
    harness.append(root, child);
    harness.layout(root, Constraints.loose(200, 100));
    expect(harness.box(child)).toEqual({ x: 16, y: 10, width: 40, height: 20 });
  });

  it('an axis wins over the shorthand', () => {
    const harness = new LayoutHarness();
    const root = harness.createNode('app', UiNodeType.Box);
    root.setProperty('padding', 4);
    root.setProperty('paddingX', 20);
    const child = harness.createNode('child', UiNodeType.Box);
    harness.append(root, child);
    harness.layout(root, Constraints.loose(200, 100));
    expect(harness.box(child)).toMatchObject({ x: 20, y: 4 });
  });

  it('a side wins over its axis', () => {
    const harness = new LayoutHarness();
    const root = harness.createNode('app', UiNodeType.Box);
    root.setProperty('padding', 4);
    root.setProperty('paddingX', 20);
    root.setProperty('paddingLeft', 0);
    const child = harness.createNode('child', UiNodeType.Box);
    harness.append(root, child);
    harness.layout(root, Constraints.loose(200, 100));
    expect(harness.box(child)).toMatchObject({ x: 0, y: 4 });
  });

  it('take space off the content box on both sides', () => {
    const harness = new LayoutHarness();
    const root = harness.createNode('app', UiNodeType.Box);
    root.setProperty('paddingX', 25);
    const child = harness.createNode('child', UiNodeType.Box);
    child.setProperty('width', percent(100));
    child.setProperty('height', 10);
    harness.append(root, child);
    harness.layout(root, Constraints.tight(200, 100));
    expect(harness.box(child)).toMatchObject({ x: 25, width: 150 });
  });
});

describe('marginX and marginY', () => {
  it('space a child on both sides of an axis', () => {
    const harness = new LayoutHarness();
    const root = harness.createNode('app', UiNodeType.Row);
    const child = harness.createNode('child', UiNodeType.Box);
    child.setProperty('width', 40);
    child.setProperty('height', 20);
    child.setProperty('marginX', 5);
    child.setProperty('marginY', 3);
    harness.append(root, child);
    harness.layout(root, Constraints.loose(300, 200));
    expect(harness.box(child)).toEqual({ x: 5, y: 3, width: 40, height: 20 });
  });

  it('a side wins over its axis, which wins over the shorthand', () => {
    const harness = new LayoutHarness();
    const root = harness.createNode('app', UiNodeType.Row);
    const child = harness.createNode('child', UiNodeType.Box);
    child.setProperty('width', 40);
    child.setProperty('height', 20);
    child.setProperty('margin', 2);
    child.setProperty('marginX', 8);
    child.setProperty('marginLeft', 1);
    harness.append(root, child);
    harness.layout(root, Constraints.loose(300, 200));
    expect(harness.box(child)).toMatchObject({ x: 1, y: 2 });
  });
});

/**
 * `reserveBorder`: a border that takes room, as CSS lays one out. Off,
 * a border is paint alone and children cover it.
 */
describe('reserveBorder', () => {
  const card = (reserve: boolean | undefined) => {
    const harness = new LayoutHarness();
    const root = harness.createNode('card', UiNodeType.Box);
    root.setProperty('borderWidth', 2);
    root.setProperty('padding', 4);
    if (reserve !== undefined) {
      root.setProperty('reserveBorder', reserve);
    }
    const child = harness.createNode('child', UiNodeType.Box);
    child.setProperty('width', percent(100));
    child.setProperty('height', percent(100));
    harness.append(root, child);
    harness.layout(root, Constraints.tight(100, 60));
    return harness.box(child);
  };

  it('insets the content by the border on top of the padding', () => {
    expect(card(true)).toEqual({ x: 6, y: 6, width: 88, height: 48 });
  });

  it('reserves a borders() edge on its own side, and borderWidth on the sides it does not draw', () => {
    const harness = new LayoutHarness();
    const root = harness.createNode('card', UiNodeType.Box);
    root.setProperty('borderWidth', 1);
    root.setProperty('borderEdges', { bottom: 3, left: 0 });
    root.setProperty('reserveBorder', true);
    const child = harness.createNode('child', UiNodeType.Box);
    child.setProperty('width', percent(100));
    child.setProperty('height', percent(100));
    harness.append(root, child);
    harness.layout(root, Constraints.tight(100, 60));
    expect(harness.box(child)).toEqual({ x: 0, y: 1, width: 99, height: 56 });
  });

  it('leaves a border paint alone when off', () => {
    expect(card(undefined)).toEqual({ x: 4, y: 4, width: 92, height: 52 });
    expect(card(false)).toEqual({ x: 4, y: 4, width: 92, height: 52 });
  });

  it('adds the border to a hugging box', () => {
    const harness = new LayoutHarness();
    const row = harness.createNode('row', UiNodeType.Row);
    row.setProperty('y', 'start');
    const root = harness.createNode('card', UiNodeType.Box);
    root.setProperty('borderWidth', 1);
    root.setProperty('reserveBorder', true);
    const child = harness.createNode('child', UiNodeType.Box);
    child.setProperty('width', 40);
    child.setProperty('height', 20);
    harness.append(row, root);
    harness.append(root, child);
    harness.layout(row, Constraints.loose(200, 100));
    expect(harness.box(root)).toMatchObject({ width: 42, height: 22 });
    expect(harness.box(child)).toEqual({ x: 1, y: 1, width: 40, height: 20 });
  });
});

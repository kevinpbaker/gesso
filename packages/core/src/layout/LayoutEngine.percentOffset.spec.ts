import { describe, expect, it } from 'vitest';

import { UiNodeType } from '../graph/UiNodeType';
import { describeLength } from './LayoutExplanation';
import { Constraints } from './LayoutTypes';
import { LayoutHarness } from './LayoutTestUtils';
import { lengthProblem, percent, resolveLength } from './UiLength';

/**
 * `percent(value, offset)`: CSS's `calc(100% + 32px)`. A popover that
 * overhangs its anchor row by 16 on each side is `left: -16` and
 * `width: percent(100, 32)`, without measuring the row first.
 */
describe('percent with an offset', () => {
  it('adds the offset once the percentage is resolved', () => {
    expect(resolveLength(percent(100, 32), 200, 'width')).toBe(232);
    expect(resolveLength(percent(50, -8), 200, 'width')).toBe(92);
    expect(resolveLength(percent(50, 0), 200, 'width')).toBe(100);
  });

  it('is still auto against an indefinite base, offset and all', () => {
    expect(resolveLength(percent(100, 32), undefined, 'width')).toBeUndefined();
  });

  it('keeps a plain percentage the shape it always had', () => {
    expect(percent(50)).toEqual({ unit: 'percent', value: 50 });
    expect(percent(50, 0)).toEqual({ unit: 'percent', value: 50 });
    expect(lengthProblem(percent(100, 32), 'width')).toBeUndefined();
  });

  it('refuses an offset that is not a finite number', () => {
    expect(() => percent(100, Number.NaN)).toThrow(/offset/);
  });

  it('sizes and places a child against its parent', () => {
    const harness = new LayoutHarness();
    const root = harness.createNode('app', UiNodeType.Box);
    root.setProperty('paddingX', 24);
    root.setProperty('position', 'relative');
    const popover = harness.createNode('popover', UiNodeType.Box);
    popover.setProperty('position', 'absolute');
    popover.setProperty('left', -16);
    popover.setProperty('top', 0);
    popover.setProperty('width', percent(100, 32));
    popover.setProperty('height', 40);
    harness.append(root, popover);
    harness.layout(root, Constraints.tight(400, 100));
    expect(harness.box(popover)).toMatchObject({ width: 432, height: 40 });
  });

  it('reads as written in a layout explanation', () => {
    expect(describeLength(percent(100, 32))).toBe('100% + 32');
    expect(describeLength(percent(50, -8))).toBe('50% - 8');
    expect(describeLength(percent(50))).toBe('50%');
  });
});

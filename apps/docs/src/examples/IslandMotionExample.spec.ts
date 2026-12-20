import { describe, expect, it } from 'vitest';

import { createComponent, type IslandMount, type IslandUpdate } from 'gesso-framework';
import { renderTest } from 'gesso-testing';
import 'gesso-testing/matchers';

import { IslandMotion } from './IslandMotionExample';
import { TrackingWidget, type TrackingProps } from './trackingWidget';

/** Mounts the example and keeps every island update it sends its shell. */
function mount() {
  const updates: IslandUpdate[] = [];
  const ui = renderTest(createComponent(IslandMotion, {}), {
    width: 480,
    height: 360,
    onCreate: runtime => runtime.onIslands(update => updates.push(update))
  });
  /** The islands mounted now, replaying mounts and unmounts in order. */
  const live = () => {
    const now = new Map<string, IslandMount>();
    for (const update of updates) {
      update.unmounts?.forEach(id => now.delete(id));
      update.mounts?.forEach(each => now.set(each.id, each));
    }
    return [...now.values()];
  };
  return { ...ui, live };
}

/**
 * The island motion page says the example holds two tracking widgets,
 * one that never stands in and one that stands in while it moves, in a
 * list that scrolls. Each is a test.
 */
describe('the docs island motion example', () => {
  it('asks the shell for tracking widgets for the two newest orders', () => {
    const ui = mount();
    const widgets = ui.live();
    expect(widgets.map(each => each.kind)).toEqual([TrackingWidget.kind, TrackingWidget.kind]);
    const [left, right] = widgets.map(each => each.props as TrackingProps);
    expect(Number(left.order.slice(1))).toBe(Number(right.order.slice(1)) + 1);
    expect([left.status, right.status]).toEqual(['out for delivery', 'out for delivery']);
  });

  it('gives the left widget no stand-in and the right one a stand-in while it moves', () => {
    const ui = mount();
    expect(ui.live().map(each => each.standIn)).toEqual(['never', 'moving']);
  });

  it('names each widget for the order it tracks', () => {
    const ui = mount();
    for (const widget of ui.live()) {
      const order = (widget.props as TrackingProps).order;
      expect(ui.getAllByRole('group', { name: `Tracking for ${order}` })).toHaveLength(1);
    }
  });
});

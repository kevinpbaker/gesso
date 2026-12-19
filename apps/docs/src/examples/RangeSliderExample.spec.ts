import { describe, expect, it } from 'vitest';

import type { UiNode } from 'gesso-core';
import { renderTest, type Rendered } from 'gesso-testing';
import { createComponent } from 'gesso-framework';
import 'gesso-testing/matchers';

import { ShopFilters } from './RangeSliderExample';

const SIZE = { width: 340, height: 300 };

function example() {
  return renderTest(createComponent(ShopFilters, {}), SIZE);
}

/**
 * The track strip: the second child of the group that is the range
 * slider. The track carries no role of its own, since the thumbs are
 * what is announced, so this is how a test reaches the node that
 * measures itself.
 */
function stripOf(ui: Pick<Rendered, 'getByRole'>, name: string): UiNode {
  const strip = ui.getByRole('group', { name }).firstChild?.nextSibling;
  if (strip === null || strip === undefined) {
    throw new Error(`the ${name} range has no track`);
  }
  return strip;
}

/**
 * What the page claims: each thumb is a slider of its own, named from
 * the label or named outright, announcing a range that stops at the
 * other thumb; the keys in the table move one thumb and never past the
 * other; a press moves the nearer thumb; and the application owns the
 * controlled pair while the uncontrolled one owns itself.
 */
describe('the docs range slider example', () => {
  it('names each thumb and announces how far it can go', () => {
    const ui = example();
    expect(ui.getByRole('group', { name: 'Price' })).toHaveSemantics({ role: 'group', name: 'Price' });
    expect(ui.getSemantics(ui.getByRole('slider', { name: 'Minimum price' }))).toMatchObject({
      valueNow: 20,
      valueMin: 0,
      valueMax: 50,
      valueText: '$20'
    });
    expect(ui.getSemantics(ui.getByRole('slider', { name: 'Maximum price' }))).toMatchObject({
      valueNow: 60,
      valueMin: 30,
      valueMax: 100,
      valueText: '$60'
    });
    expect(ui.getSemantics(ui.getByRole('slider', { name: 'Starts after' })).valueText).toBe('10 am');
    expect(ui.getSemantics(ui.getByRole('slider', { name: 'Starts before' })).valueText).toBe('5 pm');
    expect(ui.getByText('19 of 24 products')).toBeDefined();
  });

  it('moves one thumb with the keys the table lists, never past the other', () => {
    const ui = example();
    const after = ui.getByRole('slider', { name: 'Starts after' });
    const before = ui.getByRole('slider', { name: 'Starts before' });
    const times = (): [number | undefined, number | undefined] => {
      ui.frame();
      return [ui.getSemantics(after).valueNow, ui.getSemantics(before).valueNow];
    };
    ui.fireEvent.focus(after);
    ui.fireEvent.press('ArrowRight');
    expect(times()).toEqual([11, 17]);
    // End takes the thumb as far as it may go: an hour short of the other thumb.
    ui.fireEvent.press('End');
    expect(times()).toEqual([16, 17]);
    ui.fireEvent.press('ArrowUp');
    expect(times()).toEqual([16, 17]);
    ui.fireEvent.press('Home');
    expect(times()).toEqual([9, 17]);
    ui.fireEvent.focus(before);
    ui.fireEvent.press('Home');
    expect(times()).toEqual([9, 10]);
    ui.fireEvent.press('ArrowLeft');
    expect(times()).toEqual([9, 10]);
    ui.fireEvent.press('End');
    expect(times()).toEqual([9, 21]);
  });

  it('moves the nearer thumb to a press on the track, and the application hears it', () => {
    const ui = example();
    const strip = stripOf(ui, 'Price');
    ui.frame();
    const box = ui.getLayout(strip);
    const y = box.y + box.height / 2;

    // $80 is nearer the high thumb at $60 than the low one at $20.
    ui.fireEvent.pointerDown(box.x + box.width * 0.8, y);
    ui.fireEvent.pointerUp(box.x + box.width * 0.8, y);
    ui.frame();
    expect(ui.getSemantics(ui.getByRole('slider', { name: 'Maximum price' })).valueNow).toBe(80);
    expect(ui.getByRole('slider', { name: 'Maximum price' })).toHaveFocus();
    expect(ui.getByText('20 of 24 products')).toBeDefined();
  });

  it('takes a pair written with no gesture behind it', () => {
    const ui = example();
    ui.fireEvent.click(ui.getByRole('button', { name: 'Any price' }));
    ui.frame();
    expect(ui.getSemantics(ui.getByRole('slider', { name: 'Minimum price' })).valueNow).toBe(0);
    expect(ui.getSemantics(ui.getByRole('slider', { name: 'Maximum price' })).valueNow).toBe(100);
    expect(ui.getByText('24 of 24 products')).toBeDefined();
  });
});

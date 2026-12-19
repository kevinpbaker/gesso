import { BehaviorSubject } from 'rxjs';
import { describe, expect, it } from 'vitest';

import { Slider } from 'gesso-components';
import type { UiNode } from 'gesso-core';
import { createComponent } from 'gesso-framework';
import { renderTest, type Rendered } from 'gesso-testing';
import 'gesso-testing/matchers';

import { ShopThresholds } from './SliderExample';

const SIZE = { width: 340, height: 260 };
const WARN = 'Warn when stock falls to';
const SHIPPING = 'Free shipping over';

function settings() {
  return renderTest(createComponent(ShopThresholds, {}), SIZE);
}

/**
 * The track strip: the second child of the node that *is* the slider.
 * A slider's track carries no role of its own, so a test reaches it
 * from the slider.
 */
function trackOf(ui: Pick<Rendered, 'getByRole'>, name: string): UiNode {
  const strip = ui.getByRole('slider', { name }).firstChild?.nextSibling;
  if (strip === null || strip === undefined) {
    throw new Error(`the ${name} slider has no track`);
  }
  return strip;
}

/**
 * What the page claims: the value, the range and the formatted value
 * are announced; every key in the keyboard table moves the value the
 * way the table says; a press on the track turns into a value; and a
 * controlled slider's value is the app's, which it reads as it moves.
 */
describe('the docs slider example', () => {
  it('announces its value, its range and how to say it', () => {
    const ui = settings();
    expect(ui.getByRole('slider', { name: WARN })).toHaveSemantics({ role: 'slider', name: WARN, value: 5 });
    expect(ui.getSemantics(ui.getByRole('slider', { name: WARN }))).toMatchObject({
      valueMin: 0,
      valueMax: 20,
      valueText: '5 left'
    });
    expect(ui.getSemantics(ui.getByRole('slider', { name: SHIPPING }))).toMatchObject({
      valueNow: 80,
      valueMin: 0,
      valueMax: 200,
      valueText: '$80'
    });
    expect(ui.getByText('6 of 24 products would show as low')).toBeDefined();
  });

  it('steps, pages and jumps with the keys the table lists', () => {
    const ui = settings();
    const shipping = ui.getByRole('slider', { name: SHIPPING });
    const value = (): number | undefined => {
      ui.frame();
      return ui.getSemantics(shipping).valueNow;
    };
    ui.fireEvent.focus(shipping);
    // 0 to 200 in steps of 10: a page is a tenth of the range (20) or one step, whichever is larger.
    ui.fireEvent.press('PageUp');
    expect(value()).toBe(100);
    ui.fireEvent.press('ArrowRight');
    expect(value()).toBe(110);
    ui.fireEvent.press('ArrowUp');
    expect(value()).toBe(120);
    ui.fireEvent.press('End');
    expect(value()).toBe(200);
    ui.fireEvent.press('ArrowRight');
    expect(value()).toBe(200);
    ui.fireEvent.press('PageDown');
    expect(value()).toBe(180);
    ui.fireEvent.press('ArrowLeft');
    expect(value()).toBe(170);
    ui.fireEvent.press('ArrowDown');
    expect(value()).toBe(160);
    ui.fireEvent.press('Home');
    expect(value()).toBe(0);
  });

  it('turns a press on the track into a value', () => {
    const ui = settings();
    const shipping = ui.getByRole('slider', { name: SHIPPING });
    const track = trackOf(ui, SHIPPING);
    ui.frame();
    const box = ui.getLayout(track);
    ui.fireEvent.pan(track, box.x + box.width / 2, box.y + box.height / 2);
    ui.frame();
    expect(ui.getSemantics(shipping).valueNow).toBe(100);
    expect(ui.getSemantics(shipping).valueText).toBe('$100');
  });

  it('hands a controlled value to the app, which counts what it flags', async () => {
    const ui = settings();
    const warn = ui.getByRole('slider', { name: WARN });
    ui.fireEvent.focus(warn);
    ui.fireEvent.press('End');
    await ui.settle();
    expect(ui.getSemantics(warn).valueText).toBe('20 left');
    expect(ui.getByText('9 of 24 products would show as low')).toBeDefined();
  });

  it('starts at a value nothing hears, and moves from there', () => {
    const level = new BehaviorSubject(30);
    const ui = renderTest(createComponent(Slider, { label: SHIPPING, max: 200, step: 10, value: level }), SIZE);
    const slider = ui.getByRole('slider');
    ui.fireEvent.focus(slider);
    ui.fireEvent.press('End');
    ui.frame();
    expect(ui.getSemantics(slider).valueNow).toBe(200);
    level.next(60);
    ui.frame();
    expect(ui.getSemantics(slider).valueNow).toBe(60);
  });
});

import { describe, expect, it, vi } from 'vitest';
import { BehaviorSubject } from 'rxjs';

import { createComponent } from 'gesso-framework';
import { renderTest } from 'gesso-testing';
import { Button, Column, type UiNode, type UiPaint } from 'gesso-core';
import { PaintRecorder } from 'gesso-core/internal';
import { ColorPalette } from './ColorPalette';
import { ColorPicker, hexOfHsv, hsvOfHex } from './ColorPicker';

describe('a colour as hue, saturation and value', () => {
  it('goes there and back', () => {
    for (const hex of ['#ff0000', '#00ff00', '#0000ff', '#c9daf8', '#123456', '#000000', '#ffffff']) {
      expect(hexOfHsv(hsvOfHex(hex))).toBe(hex);
    }
  });

  it('reads the parts people know', () => {
    expect(hsvOfHex('#ff0000')).toEqual({ h: 0, s: 1, v: 1 });
    expect(hsvOfHex('#00ffff').h).toBe(180);
    expect(hsvOfHex('#808080').s).toBe(0);
  });
});

/** Any colour at all, by the square, the bar, the arrows or a hex. */
describe('ColorPicker', () => {
  function mount(value = '#ff0000') {
    const changes: string[] = [];
    const ui = renderTest(
      createComponent(ColorPicker, { value, label: 'Fill', width: 200, onChange: (hex: string) => changes.push(hex) }),
      {
        width: 400,
        height: 400
      }
    );
    const box = (name: string) => ui.getVisibleBox(ui.getByRole('slider', { name }));
    return { ui, changes, box };
  }

  it('takes a colour from where the square is pressed', () => {
    const { ui, changes, box } = mount('#ff0000');
    const square = box('Fill: saturation and brightness');
    // The top left corner is white, whatever the hue.
    ui.fireEvent.pointerDown(square.x + 1, square.y + 1);
    ui.fireEvent.pointerUp(square.x + 1, square.y + 1);
    expect(changes.at(-1)).toMatch(/^#f[a-f0-9]f[a-f0-9]f[a-f0-9]$/);
    // Half way along the bottom is black, or nearly.
    ui.fireEvent.pointerDown(square.x + square.width / 2, square.y + square.height - 0.5);
    ui.fireEvent.pointerUp(square.x + square.width / 2, square.y + square.height - 0.5);
    expect(hsvOfHex(changes.at(-1)!).v).toBeLessThan(0.02);
  });

  it('takes a hue from the bar, and keeps the saturation and brightness', () => {
    const { ui, changes, box } = mount('#ff0000');
    const bar = box('Fill: hue');
    // A third of the way along is green.
    ui.fireEvent.pointerDown(bar.x + bar.width / 3, bar.y + bar.height / 2);
    expect(changes.at(-1)).toBe('#00ff00');
  });

  it('follows a hue dragged after the press was held still', () => {
    vi.useFakeTimers();
    try {
      const { ui, changes, box } = mount('#ff0000');
      const bar = box('Fill: hue');
      const y = bar.y + bar.height / 2;
      ui.fireEvent.pointerDown(bar.x + 1, y);
      // Past the long-press delay the move is a Drag, not a Pan.
      vi.advanceTimersByTime(800);
      ui.fireEvent.pointerMove(bar.x + bar.width / 3, y, { buttons: 1 });
      ui.fireEvent.pointerUp(bar.x + bar.width / 3, y);
      expect(changes.at(-1)).toBe('#00ff00');
    } finally {
      vi.useRealTimers();
    }
  });

  it('walks with the arrows', () => {
    const { ui, changes } = mount('#ff0000');
    ui.fireEvent.focus(ui.getByRole('slider', { name: 'Fill: saturation and brightness' }));
    ui.fireEvent.keyDown('ArrowDown', { shift: true });
    expect(hsvOfHex(changes.at(-1)!).v).toBeCloseTo(0.9, 1);
    ui.fireEvent.focus(ui.getByRole('slider', { name: 'Fill: hue' }));
    ui.fireEvent.keyDown('ArrowRight', { shift: true });
    expect(hsvOfHex(changes.at(-1)!).h).toBeCloseTo(30, 0);
  });

  it('takes a colour typed as hex', () => {
    const { ui, changes } = mount('#ff0000');
    const field = ui.getByRole('textbox', { name: 'Fill as hex' });
    ui.fireEvent.focus(field);
    ui.fireEvent.press('a', { ctrl: true });
    ui.fireEvent.type('#1a2B3c');
    expect(changes.at(-1)).toBe('#1a2b3c');
  });

  /**
   * Found while writing the workbench: a colour typed reached `onChange`
   * and the square, but the swatch beside the field stayed on the old
   * one, and the value echoed back was dropped as the picker's own.
   */
  it('shows a colour typed in its own swatch, and leaves the typing alone', () => {
    const value = new BehaviorSubject('#ff0000');
    const ui = renderTest(
      createComponent(ColorPicker, { value, label: 'Fill', onChange: (hex: string) => value.next(hex) }),
      { width: 400, height: 400 }
    );
    const field = ui.getByRole('textbox', { name: 'Fill as hex' });
    ui.fireEvent.focus(field);
    ui.fireEvent.press('a', { ctrl: true });
    ui.fireEvent.type('#1a2b3c');
    ui.frame();
    const swatch = ui.getByRole('image');
    expect(ui.getSemantics(swatch).label).toBe('Fill: #1a2b3c');
    expect(swatch.properties.get('backgroundColor')).toBe('#1a2b3c');
    // "#1a2" is a colour on the way to "#1a2b3c"; the field kept what was typed.
    expect(field.properties.get('value')).toBe('#1a2b3c');
  });
});

/** Opacity, when it is asked for: a strip, its arrows, and eight-digit hex. */
describe('ColorPicker with alpha', () => {
  function mount(value: string, alpha = true) {
    const changes: string[] = [];
    const ui = renderTest(
      createComponent(ColorPicker, {
        value,
        alpha,
        label: 'Fill',
        width: 200,
        onChange: (hex: string) => changes.push(hex)
      }),
      { width: 400, height: 400 }
    );
    ui.frame();
    return { ui, changes };
  }

  it('has no opacity strip unless it is asked for, and says #rrggbb as before', () => {
    const { ui, changes } = mount('#ff0000', false);
    expect(ui.queryByRole('slider', { name: 'Fill: opacity' })).toBeNull();
    ui.fireEvent.focus(ui.getByRole('slider', { name: 'Fill: hue' }));
    ui.fireEvent.keyDown('ArrowRight', { shift: true });
    expect(changes.at(-1)).toMatch(/^#[0-9a-f]{6}$/);
    // An eight-digit value is not a colour to a picker without alpha.
    const field = ui.getByRole('textbox', { name: 'Fill as hex' });
    ui.fireEvent.focus(field);
    ui.fireEvent.press('a', { ctrl: true });
    ui.fireEvent.type('#11223380');
    expect(changes.at(-1)).not.toBe('#11223380');
  });

  it('reads a value with alpha, and names the opacity as a percentage', () => {
    const { ui } = mount('#ff000080');
    const strip = ui.getByRole('slider', { name: 'Fill: opacity' });
    expect(ui.getSemantics(strip).valueText).toBe('50%');
    expect(ui.getByRole('textbox', { name: 'Fill as hex' }).properties.get('value')).toBe('#ff000080');
    expect(ui.getSemantics(ui.getByRole('image')).label).toBe('Fill: #ff000080');
  });

  it('takes a solid value as fully opaque, and says so in eight digits', () => {
    const { ui, changes } = mount('#3366cc');
    expect(ui.getSemantics(ui.getByRole('slider', { name: 'Fill: opacity' })).valueText).toBe('100%');
    ui.fireEvent.focus(ui.getByRole('slider', { name: 'Fill: hue' }));
    ui.fireEvent.keyDown('ArrowLeft');
    expect(changes.at(-1)).toMatch(/^#[0-9a-f]{6}ff$/);
  });

  it('writes the field as the colour was given: its capitals, and an opacity only when see-through', () => {
    const { ui, changes } = mount('#2C4058');
    const field = ui.getByRole('textbox', { name: 'Fill as hex' });
    expect(field.properties.get('value')).toBe('#2C4058');
    const strip = ui.getByRole('slider', { name: 'Fill: opacity' });
    ui.fireEvent.focus(strip);
    ui.fireEvent.keyDown('ArrowLeft', { shift: true });
    ui.frame();
    expect(field.properties.get('value')).toBe('#2C4058E6');
    // What is reported is written as it always was.
    expect(changes.at(-1)).toBe('#2c4058e6');
    ui.fireEvent.keyDown('ArrowRight', { shift: true });
    ui.frame();
    expect(field.properties.get('value')).toBe('#2C4058');
    expect(changes.at(-1)).toBe('#2c4058ff');
  });

  it('writes the field in small letters for a colour given in them', () => {
    const { ui } = mount('#2c4058');
    expect(ui.getByRole('textbox', { name: 'Fill as hex' }).properties.get('value')).toBe('#2c4058');
  });

  it('takes an opacity from where the strip is pressed, and keeps the colour', () => {
    const { ui, changes } = mount('#00ff00');
    const strip = ui.getVisibleBox(ui.getByRole('slider', { name: 'Fill: opacity' }));
    ui.fireEvent.pointerDown(strip.x + 1e-9, strip.y + strip.height / 2);
    ui.fireEvent.pointerUp(strip.x + 1e-9, strip.y + strip.height / 2);
    expect(changes.at(-1)).toBe('#00ff0000');
    ui.fireEvent.pointerDown(strip.x + strip.width / 2, strip.y + strip.height / 2);
    ui.fireEvent.pointerUp(strip.x + strip.width / 2, strip.y + strip.height / 2);
    expect(changes.at(-1)).toBe('#00ff0080');
  });

  it('walks the opacity with the arrows, and stops at the ends', () => {
    const { ui, changes } = mount('#00ff00');
    const strip = ui.getByRole('slider', { name: 'Fill: opacity' });
    ui.fireEvent.focus(strip);
    ui.fireEvent.keyDown('ArrowRight');
    // Already opaque: nothing further to go.
    expect(changes.at(-1)).toBe('#00ff00ff');
    ui.fireEvent.keyDown('ArrowLeft', { shift: true });
    expect(changes.at(-1)).toBe('#00ff00e6');
    ui.fireEvent.keyDown('ArrowDown');
    ui.frame();
    expect(ui.getSemantics(strip).valueText).toBe('89%');
    for (let i = 0; i < 12; i++) {
      ui.fireEvent.keyDown('ArrowLeft', { shift: true });
    }
    expect(changes.at(-1)).toBe('#00ff0000');
  });

  it('takes eight-digit hex and the four-digit shorthand typed in the field', () => {
    const { ui, changes } = mount('#ff0000');
    const field = ui.getByRole('textbox', { name: 'Fill as hex' });
    ui.fireEvent.focus(field);
    ui.fireEvent.press('a', { ctrl: true });
    ui.fireEvent.type('#1A2B3C80');
    expect(changes.at(-1)).toBe('#1a2b3c80');
    ui.fireEvent.press('a', { ctrl: true });
    ui.fireEvent.type('#f008');
    expect(changes.at(-1)).toBe('#ff000088');
    ui.frame();
    expect(ui.getSemantics(ui.getByRole('slider', { name: 'Fill: opacity' })).valueText).toBe('53%');
    // Six digits typed with alpha on is a solid colour.
    ui.fireEvent.press('a', { ctrl: true });
    ui.fireEvent.type('#123456');
    expect(changes.at(-1)).toBe('#123456ff');
  });

  /** The fills a painted node makes, in order, as the colour each one is in. */
  function fills(node: UiNode): unknown[] {
    const recorder = new PaintRecorder();
    const paint = node.properties.get('paint') as UiPaint;
    paint.draw(recorder, {
      width: 28,
      height: 28,
      paddingTop: 0,
      paddingRight: 0,
      paddingBottom: 0,
      paddingLeft: 0,
      scale: 1
    });
    const out: unknown[] = [];
    let current: unknown;
    for (const op of recorder.finish().ops) {
      if (op.op === 'fillColor') {
        current = op.color;
      } else if (op.op === 'fillGradient') {
        current = op.gradient;
      } else if (op.op === 'fill') {
        out.push(current);
      }
    }
    return out;
  }

  it('draws the swatch and the strip over a checkerboard', () => {
    const { ui } = mount('#3366cc80');
    // The light squares, the dark ones, then the colour over them.
    expect(fills(ui.getByRole('image'))).toEqual(['#ffffff', '#cccccc', '#3366cc80']);
    const strip = fills(ui.getByRole('slider', { name: 'Fill: opacity' }));
    expect(strip.slice(0, 2)).toEqual(['#ffffff', '#cccccc']);
    expect(strip[2]).toMatchObject({ stops: [{ color: '#3366cc00' }, { color: '#3366cc' }] });
  });

  it('keeps the opacity when the colour moves', () => {
    const { ui, changes } = mount('#ff000040');
    ui.fireEvent.focus(ui.getByRole('slider', { name: 'Fill: saturation and brightness' }));
    ui.fireEvent.keyDown('ArrowDown', { shift: true });
    expect(changes.at(-1)).toMatch(/^#[0-9a-f]{6}40$/);
  });
});

describe('a colour typed in the picker and taken with Enter', () => {
  it('gives the text and the colour it is, null when it is none', () => {
    const taken: [string, string | null][] = [];
    const typed: string[] = [];
    const ui = renderTest(
      createComponent(ColorPicker, {
        value: '#ff0000',
        alpha: true,
        label: 'Fill',
        onSubmit: (text: string, color: string | null) => taken.push([text, color]),
        onInput: (text: string) => typed.push(text)
      }),
      { width: 400, height: 400 }
    );
    ui.frame();
    const field = ui.getByRole('textbox', { name: 'Fill as hex' });
    const type = (text: string) => {
      ui.fireEvent.focus(field);
      ui.fireEvent.press('a', { ctrl: true });
      ui.fireEvent.type(text);
      ui.fireEvent.keyDown('Enter');
    };
    type('#36c');
    type('#zz');
    expect(taken).toEqual([
      ['#36c', '#3366ccff'],
      ['#zz', null]
    ]);
    expect(typed.at(-1)).toBe('#zz');
  });
});

describe('a palette with somewhere to go for a custom colour', () => {
  it('offers it at the foot, and hands over when it is chosen', () => {
    const open = new BehaviorSubject(true);
    let custom = 0;
    const ui = renderTest(
      Column(
        Button({ text: 'Fill', label: 'Fill' }),
        createComponent(ColorPalette, {
          open,
          onOpenChange: (next: boolean) => open.next(next),
          onCustom: () => custom++
        })
      ),
      { width: 500, height: 500 }
    );
    ui.frame();
    ui.fireEvent.click(ui.getByRole('option', { name: 'Custom colour…' }));
    ui.frame();
    expect(custom).toBe(1);
    expect(open.value).toBe(false);
  });
});

import { describe, expect, it, vi } from 'vitest';
import { BehaviorSubject } from 'rxjs';

import { createComponent } from 'gesso-framework';
import { renderTest, type Rendered } from 'gesso-testing';
import 'gesso-testing/matchers';
import {
  Box,
  Column,
  editorFor,
  type UiNode,
  type UiRole,
  type UiSemanticsRecord,
  UiEventType,
  UiPointerEvent
} from 'gesso-core';
import { Checkbox } from './Checkbox';
import { NumberInput } from './NumberInput';
import { RadioGroup } from './Radio';
import { Slider } from './Slider';
import { Switch } from './Switch';
import { TextArea, TextInput } from './TextInput';

/** The slider's track strip: the second child of the node that is the slider. */
function trackOf(ui: Pick<Rendered, 'getByRole'>): UiNode {
  const strip = ui.getByRole('slider').firstChild?.nextSibling;
  if (strip === null || strip === undefined) {
    throw new Error('the slider has no track');
  }
  return strip;
}

/**
 * `renderTest` at this tier's size, plus the two moves every control
 * test makes: focus the control, and read back what a screen reader
 * would say about it.
 *
 * Both are one line of the library rather than a reimplementation of
 * it, which is the difference between this and the forty-line preamble
 * each spec in this package used to carry.
 */
function mount(root: Parameters<typeof renderTest>[0]) {
  const ui = renderTest(root, { width: 400, height: 400 });
  return {
    ...ui,
    focusRole: (role: UiRole): UiNode => {
      const node = ui.getByRole(role);
      ui.fireEvent.focus(node);
      return node;
    },
    recordFor: (role: UiRole): UiSemanticsRecord => ui.getSemantics(ui.getByRole(role))
  };
}

describe('Checkbox', () => {
  it('manages its own value from defaultChecked', () => {
    const changes: boolean[] = [];
    const ui = mount(
      createComponent(Checkbox, { label: 'Wrap lines', defaultChecked: false, onChange: v => changes.push(v) })
    );

    ui.fireEvent.click(ui.getByRole('checkbox'));
    ui.frame();

    expect(changes).toEqual([true]);
    expect(ui.getByRole('checkbox')).toHaveSemantics({ states: ['checked'] });
  });

  it('does not move when the app owns the value and does not change it', () => {
    const changes: boolean[] = [];
    const ui = mount(createComponent(Checkbox, { label: 'Wrap', checked: false, onChange: v => changes.push(v) }));

    ui.fireEvent.click(ui.getByRole('checkbox'));
    ui.frame();

    expect(changes).toEqual([true]);
    // The app said no, so the box is still unticked.
    expect(ui.getByRole('checkbox')).toHaveSemantics({ states: [] });
  });

  it('follows the app when the app does change it', () => {
    const checked$ = new BehaviorSubject(false);
    const ui = mount(createComponent(Checkbox, { label: 'Wrap', checked: checked$ }));

    checked$.next(true);
    ui.frame();

    expect(ui.recordFor('checkbox').states).toEqual(['checked']);
  });

  it('toggles from the keyboard', () => {
    const changes: boolean[] = [];
    const ui = mount(
      createComponent(Checkbox, { label: 'Wrap', defaultChecked: false, onChange: v => changes.push(v) })
    );

    ui.focusRole('checkbox');
    ui.fireEvent.keyDown(' ');
    ui.fireEvent.keyDown('Enter');

    expect(changes).toEqual([true, false]);
  });

  it('ignores input while disabled', () => {
    const changes: boolean[] = [];
    const ui = mount(createComponent(Checkbox, { label: 'Wrap', disabled: true, onChange: v => changes.push(v) }));

    ui.fireEvent.click(ui.getByRole('checkbox'));

    expect(changes).toEqual([]);
  });

  it('carries its name, and its validation states', () => {
    const ui = mount(createComponent(Checkbox, { label: 'Accept terms', required: true, invalid: true }));

    const record = ui.recordFor('checkbox');
    expect(record.label).toBe('Accept terms');
    expect(record.states).toEqual(['invalid', 'required']);
  });

  it('refuses to be both controlled and self-managing', () => {
    expect(() => mount(createComponent(Checkbox, { checked: true, defaultChecked: false }))).toThrow(
      /both 'checked' and 'defaultChecked'/
    );
  });
});

describe('Switch', () => {
  it('is a switch, not a checkbox, and toggles', () => {
    const changes: boolean[] = [];
    const ui = mount(createComponent(Switch, { label: 'Notifications', onChange: v => changes.push(v) }));

    ui.fireEvent.click(ui.getByRole('switch'));
    ui.frame();

    expect(changes).toEqual([true]);
    expect(ui.getByRole('switch')).toHaveSemantics({ role: 'switch', name: 'Notifications' });
  });

  it('draws the thumb in a colour other than its track, off as well as on', () => {
    const ui = mount(createComponent(Switch, { label: 'Notifications' }));
    const track = ui.getByRole('switch').firstChild;
    const thumb = track?.firstChild;
    if (track === null || track === undefined || thumb === null || thumb === undefined) {
      throw new Error('the switch has no track or no thumb');
    }

    // Off: the track is the control's empty white, so the thumb cannot be.
    expect(track.properties.get('backgroundColor')).toBe('controlBackground');
    expect(thumb.properties.get('backgroundColor')).toBe('controlBorder');

    ui.fireEvent.click(ui.getByRole('switch'));
    ui.frame();

    // On: the track fills with the accent and the thumb goes white on it.
    expect(track.properties.get('backgroundColor')).toBe('controlAccent');
    expect(thumb.properties.get('backgroundColor')).toBe('controlBackground');
  });
});

/**
 * A value given with no `onChange` beside it: a screen written as a
 * picture of a moment, which a design tool's Play mode runs as it is.
 */
describe('a value nothing hears', () => {
  const isOn = (ui: ReturnType<typeof mount>): boolean => ui.recordFor('switch').states?.includes('checked') === true;

  it('is where the control starts, and the control owns it from there', () => {
    const ui = mount(createComponent(Switch, { label: 'Mentions', checked: true }));
    expect(isOn(ui)).toBe(true);

    ui.fireEvent.click(ui.getByRole('switch'));
    ui.frame();

    expect(isOn(ui)).toBe(false);
  });

  it('keeps what was done when the parent hands the same value again, and starts again from a new one', () => {
    const checked$ = new BehaviorSubject(true);
    const ui = mount(createComponent(Switch, { label: 'Mentions', checked: checked$ }));
    ui.fireEvent.click(ui.getByRole('switch'));
    ui.frame();

    checked$.next(true);
    ui.frame();
    expect(isOn(ui)).toBe(false);

    checked$.next(false);
    checked$.next(true);
    ui.frame();
    expect(isOn(ui)).toBe(true);
    ui.fireEvent.click(ui.getByRole('switch'));
    ui.frame();
    expect(isOn(ui)).toBe(false);
  });

  it('starts from a value the parent gives later, though it gave none at mount', () => {
    const checked$ = new BehaviorSubject<boolean | undefined>(undefined);
    const ui = mount(createComponent(Switch, { label: 'Mentions', checked: checked$ }));
    expect(isOn(ui)).toBe(false);
    checked$.next(true);
    ui.frame();
    expect(isOn(ui)).toBe(true);
    // Nothing again leaves what it holds.
    checked$.next(undefined);
    ui.frame();
    expect(isOn(ui)).toBe(true);
  });

  it('takes typing from the value it was given', () => {
    const ui = mount(createComponent(TextInput, { label: 'Email', value: 'jordan@' }));
    const field = ui.focusRole('textbox');
    ui.fireEvent.keyDown('End');
    ui.fireEvent.type('greenleaf.co');
    ui.frame();

    expect(field.properties.get('value')).toBe('jordan@greenleaf.co');
  });

  it('stays the parent’s once the parent hears it', () => {
    const changes: boolean[] = [];
    const ui = mount(createComponent(Switch, { label: 'Mentions', checked: true, onChange: v => changes.push(v) }));

    ui.fireEvent.click(ui.getByRole('switch'));
    ui.frame();

    expect(changes).toEqual([false]);
    expect(isOn(ui)).toBe(true);
  });
});

describe('RadioGroup', () => {
  const options = [
    { value: 'card', label: 'Card' },
    { value: 'bank', label: 'Bank transfer' },
    { value: 'cash', label: 'Cash', disabled: true }
  ];

  it('is one tab stop whose arrows move the choice, skipping disabled options', () => {
    const changes: string[] = [];
    const ui = mount(
      createComponent(RadioGroup, { label: 'Payment', options, defaultValue: 'card', onChange: v => changes.push(v) })
    );

    ui.focusRole('radiogroup');
    ui.fireEvent.keyDown('ArrowDown');
    ui.fireEvent.keyDown('ArrowDown');

    // Cash is disabled, so the second step wraps back to Card.
    expect(changes).toEqual(['bank', 'card']);
  });

  it('reports each option and which one is chosen', () => {
    const ui = mount(createComponent(RadioGroup, { label: 'Payment', options, defaultValue: 'bank' }));

    const radios = ui.getAllByRole('radio').map(node => ui.getSemantics(node));
    expect(radios.map(record => record.label)).toEqual(['Card', 'Bank transfer', 'Cash']);
    expect(radios.map(record => record.states)).toEqual([undefined, ['checked'], undefined]);
  });

  it('Home and End jump to the ends', () => {
    const changes: string[] = [];
    const ui = mount(
      createComponent(RadioGroup, { label: 'Payment', options, defaultValue: 'bank', onChange: v => changes.push(v) })
    );

    ui.focusRole('radiogroup');
    ui.fireEvent.keyDown('End');
    ui.fireEvent.keyDown('Home');

    // Cash is disabled, so the last selectable option is Bank.
    expect(changes).toEqual(['bank', 'card']);
  });
});

describe('TextInput', () => {
  it('reports what was typed and carries its name and message', () => {
    const changes: string[] = [];
    const ui = mount(
      createComponent(TextInput, {
        label: 'Email',
        description: 'We only use it to sign you in.',
        defaultValue: '',
        onChange: v => changes.push(v)
      })
    );
    const field = ui.getByRole('textbox');

    ui.fireEvent.focus(field);
    ui.fireEvent.type('ada@example.com');
    ui.frame();

    expect(changes).toEqual(['ada@example.com']);
    const record = ui.recordFor('textbox');
    expect(record.label).toBe('Email');
    expect(record.valueText).toBe('ada@example.com');
    expect(record.description).toBe('We only use it to sign you in.');
  });

  it('starts again from a starting value the parent gives later, as a design tool’s next step does', () => {
    // Play gives a field already on the screen the next step's inputs: the PIN a step has typed.
    const typed$ = new BehaviorSubject<string | undefined>(undefined);
    const ui = mount(createComponent(TextInput, { label: 'PIN', defaultValue: typed$ }));
    expect(ui.recordFor('textbox').valueText ?? '').toBe('');
    typed$.next('1234');
    ui.frame();
    expect(ui.recordFor('textbox').valueText).toBe('1234');
    // What a person types after it stays theirs, and nothing given again leaves it.
    ui.fireEvent.focus(ui.getByRole('textbox'));
    ui.fireEvent.keyDown('End');
    ui.fireEvent.type('5');
    typed$.next(undefined);
    ui.frame();
    expect(ui.recordFor('textbox').valueText).toBe('12345');
  });

  it('keeps what a person typed over a starting value the parent works out again', () => {
    const default$ = new BehaviorSubject<string>('ada@');
    const ui = mount(createComponent(TextInput, { label: 'Email', defaultValue: default$ }));
    ui.fireEvent.focus(ui.getByRole('textbox'));
    ui.fireEvent.keyDown('End');
    ui.fireEvent.type('example.com');
    ui.frame();
    expect(ui.recordFor('textbox').valueText).toBe('ada@example.com');
    // The parent renders again and works out a new default: what was typed stays.
    default$.next('grace@');
    ui.frame();
    expect(ui.recordFor('textbox').valueText).toBe('ada@example.com');
  });

  it('keeps a hidden label as its name, and draws none', () => {
    const ui = mount(createComponent(TextInput, { label: 'Search stacks', placeholder: 'Search', labelHidden: true }));

    expect(ui.allNodes().filter(node => node.properties.get('text') === 'Search stacks')).toHaveLength(0);
    expect(ui.getByRole('textbox', { name: 'Search stacks' })).toBeDefined();
  });

  it('is invalid, and says so, when it has an error', () => {
    const ui = mount(createComponent(TextInput, { label: 'Email', error: 'Enter an email address' }));

    expect(ui.recordFor('textbox').states).toEqual(['invalid']);
  });

  it('submits on Enter when it is a single line, and does not when it is not', () => {
    const submits = vi.fn();
    const single = mount(createComponent(TextInput, { label: 'Email', onSubmit: submits }));
    single.focusRole('textbox');
    single.fireEvent.keyDown('Enter');
    expect(submits).toHaveBeenCalledTimes(1);

    const multi = mount(createComponent(TextArea, { label: 'Notes', onSubmit: submits }));
    multi.focusRole('textbox');
    multi.fireEvent.keyDown('Enter');
    expect(submits).toHaveBeenCalledTimes(1);
  });

  /**
   * A password or a passphrase: the app gets what was typed, and
   * nothing else does. Not the screen, not the clipboard, not the
   * semantics that cross to the page.
   */
  it('keeps a secret: reports the text, draws bullets, copies nothing', () => {
    const changes: string[] = [];
    const submits = vi.fn();
    const ui = mount(
      createComponent(TextInput, {
        label: 'Passphrase',
        secret: true,
        multiline: true,
        defaultValue: '',
        onChange: v => changes.push(v),
        onSubmit: submits
      })
    );
    const field = ui.getByRole('textbox');
    expect(field.properties.get('secret')).toBe(true);

    ui.fireEvent.focus(field);
    ui.fireEvent.type('correct horse');
    ui.frame();
    expect(changes).toEqual(['correct horse']);
    expect(ui.recordFor('textbox').valueText).toBe('•'.repeat(13));

    // Everything selected, from the end back to the start.
    ui.fireEvent.keyDown('Home', { shift: true });
    expect([editorFor(field).start, editorFor(field).end]).toEqual([0, 13]);
    expect(ui.fireEvent.copy()).toBe('');
    expect(ui.fireEvent.cut()).toBe('');
    ui.frame();
    expect(changes).toEqual(['correct horse']);

    // One line, whatever `multiline` said: Enter submits.
    ui.fireEvent.keyDown('Enter');
    expect(submits).toHaveBeenCalledTimes(1);
  });
});

describe('Slider', () => {
  it('steps with the arrows and clamps to its range', () => {
    const changes: number[] = [];
    const ui = mount(
      createComponent(Slider, {
        label: 'Volume',
        min: 0,
        max: 10,
        step: 2,
        defaultValue: 8,
        onChange: v => changes.push(v)
      })
    );

    ui.focusRole('slider');
    ui.fireEvent.keyDown('ArrowRight');
    ui.fireEvent.keyDown('ArrowRight');
    ui.fireEvent.keyDown('Home');
    ui.fireEvent.keyDown('ArrowLeft');

    expect(changes).toEqual([10, 10, 0, 0]);
  });

  it('reports its value, its range and how to say it', () => {
    const ui = mount(
      createComponent(Slider, {
        label: 'Volume',
        min: 0,
        max: 10,
        defaultValue: 4,
        format: (value: number) => `${value * 10}%`
      })
    );

    const record = ui.recordFor('slider');
    expect(record.valueNow).toBe(4);
    expect(record.valueMin).toBe(0);
    expect(record.valueMax).toBe(10);
    expect(record.valueText).toBe('40%');
  });

  it('turns a pan into a value on the track it measured', () => {
    const changes: number[] = [];
    const ui = mount(
      createComponent(Slider, {
        label: 'Volume',
        min: 0,
        max: 100,
        step: 1,
        defaultValue: 0,
        onChange: v => changes.push(v)
      })
    );
    // The measure modifier reported the strip's box on the first frame.
    ui.frame();

    // A press-and-move is a Pan; a Drag here is a long press then a
    // move, which is not how a thumb is grabbed. The slider fills the
    // 400px root, so three quarters along is 75.
    const strip = trackOf(ui);
    ui.runtime.input.dispatcher.dispatch(new UiPointerEvent(UiEventType.PanStart, 300, 30), strip);
    ui.runtime.input.dispatcher.dispatch(new UiPointerEvent(UiEventType.PanMove, 200, 30), strip);

    expect(changes).toEqual([75, 50]);
  });

  it('follows a press held still before it moves, which arrives as a Drag', () => {
    // A careful hand presses, waits, and then moves a few pixels at a
    // time. Past the long-press delay that is a Drag rather than a Pan,
    // and the thumb stood still under a pointer plainly dragging it.
    vi.useFakeTimers();
    try {
      const changes: number[] = [];
      const ui = mount(
        createComponent(Slider, {
          label: 'Volume',
          min: 0,
          max: 100,
          step: 1,
          defaultValue: 50,
          onChange: v => changes.push(v)
        })
      );
      ui.frame();
      const box = ui.getVisibleBox(trackOf(ui));
      const y = box.y + box.height / 2;
      ui.fireEvent.pointerDown(box.x + box.width / 2, y, { buttons: 1 });
      vi.advanceTimersByTime(800);
      ui.fireEvent.pointerMove(box.x + box.width * 0.7, y, { buttons: 1 });
      ui.fireEvent.pointerMove(box.x + box.width * 0.8, y, { buttons: 1 });
      ui.fireEvent.pointerUp(box.x + box.width * 0.8, y);
      expect(changes.slice(-2)).toEqual([70, 80]);
    } finally {
      vi.useRealTimers();
    }
  });

  it('turns a press into a value where a panned, zoomed parent draws the track', () => {
    // A slider on a card under a camera box that pans and zooms by its
    // transform. The track's measured box was its record, which no
    // transform moves, while the press is where the track is drawn: a
    // press three quarters along the drawn track read as a fraction of
    // the record, which it is nowhere near, and clamped to the end.
    const changes: number[] = [];
    const ui = mount(
      Box(
        { position: 'relative', width: 400, height: 400 },
        Box(
          {
            position: 'absolute',
            left: 0,
            top: 0,
            width: 100,
            height: 100,
            transform: { x: 0, y: 0, translateX: 100, translateY: 50, scaleX: 2, scaleY: 2, rotation: 0 }
          },
          createComponent(Slider, {
            label: 'Volume',
            min: 0,
            max: 100,
            step: 1,
            defaultValue: 0,
            onChange: v => changes.push(v)
          })
        )
      )
    );
    ui.frame();

    const laid = ui.getVisibleBox(trackOf(ui));
    // Drawn at 100 + 2x across and 50 + 2y down, twice its size.
    const drawn = { x: 100 + 2 * laid.x, y: 50 + 2 * laid.y, width: 2 * laid.width, height: 2 * laid.height };
    ui.fireEvent.pointerDown(drawn.x + drawn.width * 0.75, drawn.y + drawn.height / 2);

    expect(changes).toEqual([75]);
  });
});

describe('NumberInput', () => {
  it('keeps a hidden label as its name, and draws none', () => {
    const ui = mount(createComponent(NumberInput, { label: 'Font size', labelHidden: true, defaultValue: 13 }));

    expect(ui.allNodes().filter(node => node.properties.get('text') === 'Font size')).toHaveLength(0);
    expect(ui.getByRole('spinbutton', { name: 'Font size' })).toBeDefined();
  });

  it('draws its step buttons as tall as the field, each glyph in the middle', () => {
    const ui = mount(createComponent(NumberInput, { label: 'Size', labelHidden: true, defaultValue: 13 }));
    ui.frame();
    const field = ui.getLayout(ui.getByRole('spinbutton'))!;
    for (const name of ['Decrease Size', 'Increase Size']) {
      const button = ui.getByRole('button', { name });
      const box = ui.getLayout(button)!;
      const glyph = ui.getLayout(button.firstChild!)!;
      expect(box.height).toBe(field.height);
      expect(Math.abs(glyph.x + glyph.width / 2 - (box.x + box.width / 2))).toBeLessThanOrEqual(1);
      expect(Math.abs(glyph.y + glyph.height / 2 - (box.y + box.height / 2))).toBeLessThanOrEqual(1);
    }
  });

  it('steps with the arrows, bounded by its range', () => {
    const changes: number[] = [];
    const ui = mount(
      createComponent(NumberInput, { label: 'Guests', min: 1, max: 3, defaultValue: 2, onChange: v => changes.push(v) })
    );

    ui.focusRole('spinbutton');
    ui.fireEvent.keyDown('ArrowUp');
    ui.fireEvent.keyDown('ArrowUp');
    ui.fireEvent.keyDown('ArrowDown');

    expect(changes).toEqual([3, 3, 2]);
  });

  it('reports a number only when the text is one', () => {
    const type = (character: string): number[] => {
      const changes: number[] = [];
      const ui = mount(
        createComponent(NumberInput, { label: 'Guests', defaultValue: 0, onChange: v => changes.push(v) })
      );
      ui.focusRole('spinbutton');
      ui.fireEvent.keyDown('End');
      ui.fireEvent.type(character);
      ui.frame();
      return changes;
    };

    // The field holds "0"; typing a digit makes "05", typing a letter
    // makes "0a", which is not a number and is not reported.
    expect(type('5')).toEqual([5]);
    expect(type('a')).toEqual([]);
  });

  it('shows its bound when left past it, whoever owns the value', () => {
    const typedPast = (props: { defaultValue: number } | { value: number }): unknown[] => {
      const ui = mount(createComponent(NumberInput, { label: 'Guests', max: 3, ...props }));
      const field = ui.focusRole('spinbutton');
      ui.fireEvent.keyDown('End');
      ui.fireEvent.type('9');
      ui.frame();
      const typed = field.properties.get('value');
      ui.fireEvent.blur();
      ui.frame();
      return [typed, field.properties.get('value')];
    };

    // The field holds "3" and typing makes "39", which it keeps while it
    // is being typed into (see NumberInput.spec.ts for why). Left, the
    // value stays 3, so nothing else tells the field to put it back.
    expect(typedPast({ defaultValue: 3 })).toEqual(['39', '3']);
    expect(typedPast({ value: 3 })).toEqual(['39', '3']);
  });
});

describe('a long label', () => {
  // Long enough to wrap onto three lines in 200 pixels: the row has no room for the control's
  // glyph at its own size, and the label is what gives way, not the glyph.
  const LONG =
    'Runs the project’s own linter, with its config, on each open file as it is edited, its problems beside the others.';
  const narrow = (root: Parameters<typeof renderTest>[0]) => renderTest(root, { width: 200, height: 400 });

  it('leaves the switch’s track its own size, and wraps the label beside it', () => {
    const ui = narrow(createComponent(Switch, { label: LONG }));
    const track = ui.getByRole('switch').firstChild!;
    expect(ui.getLayout(track).width).toBe(40);
    expect(ui.getLayout(track).height).toBe(22);
    expect(ui.getLayout(track.firstChild!).width).toBe(16);
  });

  it('leaves the checkbox’s box and the radio’s circle their own size', () => {
    const checkbox = narrow(createComponent(Checkbox, { label: LONG }));
    expect(checkbox.getLayout(checkbox.getByRole('checkbox').firstChild!).width).toBe(18);
    const radio = narrow(createComponent(RadioGroup, { label: 'Linting', options: [{ value: 'on', label: LONG }] }));
    expect(radio.getLayout(radio.getByRole('radio').firstChild!).width).toBe(18);
  });
});

describe('the tier as a whole', () => {
  it('emits a role, a name and states for every control on one form', () => {
    const ui = mount(
      Column(
        createComponent(TextInput, { label: 'Email' }),
        createComponent(Checkbox, { label: 'Remember me' }),
        createComponent(Switch, { label: 'Notifications' }),
        createComponent(Slider, { label: 'Volume', defaultValue: 3 }),
        createComponent(NumberInput, { label: 'Guests', defaultValue: 1 })
      )
    );

    const roles = [...ui.semanticsTree().values()]
      .filter(record => record.role !== undefined && record.role !== 'button')
      .map(record => [record.role, record.label]);
    expect(roles).toEqual([
      ['textbox', 'Email'],
      ['checkbox', 'Remember me'],
      ['switch', 'Notifications'],
      ['slider', 'Volume'],
      ['spinbutton', 'Guests']
    ]);
  });
});

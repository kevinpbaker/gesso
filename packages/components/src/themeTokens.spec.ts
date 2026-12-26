import { afterEach, describe, expect, it, vi } from 'vitest';
import { BehaviorSubject, combineLatest, map } from 'rxjs';

import {
  Box,
  Text,
  defineThemeExtension,
  lightTheme,
  withThemeExtension,
  type UiChild,
  type UiNode,
  type UiTheme
} from 'gesso-core';
import { UiGraph } from 'gesso-core/internal';
import { renderTest, type Rendered } from 'gesso-testing';
import { createComponent, internalState, ThemeTokenCell, themeTokenCell, type Inputs } from 'gesso-framework';

import { Button } from './Button';
import { NumberInput } from './NumberInput';
import { Select } from './Select';
import { TextInput } from './TextInput';
import { controlTokens, type ControlTokens } from './tokens';

interface Metrics {
  readonly pad: number;
  readonly ink: string;
}

const metrics = defineThemeExtension<Metrics>({
  name: 'spec.metrics',
  defaults: { pad: 4, ink: 'controlForeground' }
});

/** A control that reads its padding and its label's colour from the theme. */
function Padded(): UiChild {
  const tokens = themeTokenCell(metrics);
  return Box(
    {
      modifiers: [tokens.modifier],
      paddingX: tokens.select(t => t.pad)
    },
    Text({ text: 'inside', color: tokens.select(t => t.ink) })
  );
}

describe('themeTokenCell', () => {
  it('starts at the extension defaults and keeps them when nothing provides the group', () => {
    const ui = renderTest(createComponent(Padded), { width: 200, height: 200 });
    expect(ui.getByText('inside').parent!.properties.get('paddingX')).toBe(4);
  });

  it('takes the values a theme above it carries', () => {
    const themed = withThemeExtension(lightTheme, metrics, { pad: 21, ink: 'danger' });
    const ui = renderTest(Box({ theme: themed }, createComponent(Padded)), { width: 200, height: 200 });
    expect(ui.getByText('inside').parent!.properties.get('paddingX')).toBe(21);
  });

  it('reaches a child, which is the case `host.set` cannot serve', () => {
    // A label that names a text style takes that style's colour over
    // an inherited one, so its colour has to be bound on the label.
    // The cell is an ordinary Observable, so it can be.
    const themed = withThemeExtension(lightTheme, metrics, { pad: 4, ink: 'danger' });
    const ui = renderTest(Box({ theme: themed }, createComponent(Padded)), { width: 200, height: 200 });
    expect(ui.getByText('inside').properties.get('color')).toBe('danger');
  });

  it('follows a theme that changes after the first frame', () => {
    // Bound, the way an appearance toggle actually provides one: a
    // raw `setProperty` on a node does not tell the graph, so it would
    // test the harness rather than the modifier.
    const first = withThemeExtension(lightTheme, metrics, { pad: 2, ink: 'controlForeground' });
    const second = withThemeExtension(lightTheme, metrics, { pad: 30, ink: 'controlAccent' });
    const theme = new BehaviorSubject(first);
    const ui = renderTest(Box({ theme }, createComponent(Padded)), { width: 200, height: 200 });
    const box = ui.getByText('inside').parent!;
    expect(box.properties.get('paddingX')).toBe(2);

    theme.next(second);
    ui.frame();

    expect(box.properties.get('paddingX')).toBe(30);
    expect(ui.getByText('inside').properties.get('color')).toBe('controlAccent');
  });
});

/** A theme whose `metrics` are these. */
function measured(pad: number, ink = 'controlForeground') {
  return withThemeExtension(lightTheme, metrics, { pad, ink });
}

describe('tokens across a theme switch', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  /** What is written to nodes from here on, in the order it is. */
  function written(): string[] {
    const log: string[] = [];
    const apply = UiGraph.prototype.applyResolvedProperty;
    vi.spyOn(UiGraph.prototype, 'applyResolvedProperty').mockImplementation(function (this: UiGraph, ...args) {
      log.push(`${args[1]} ${String(args[3])}`);
      return apply.apply(this, args);
    });
    return log;
  }

  /** The node drawn around the label. */
  function around(ui: Rendered): UiNode {
    return ui.getByText('inside').parent!;
  }

  it('writes what changed in the order it was bound, and nothing for a token that stayed', () => {
    const theme = new BehaviorSubject(measured(2, 'danger'));
    const ui = renderTest(Box({ theme }, createComponent(Padded), createComponent(Padded)), {
      width: 200,
      height: 200
    });
    const log = written();

    theme.next(measured(30, 'controlAccent'));
    ui.frame();
    expect(log.filter(each => !each.startsWith('theme'))).toEqual([
      'paddingX 30',
      'color controlAccent',
      'paddingX 30',
      'color controlAccent'
    ]);

    log.length = 0;
    theme.next(measured(30, 'danger'));
    ui.frame();
    expect(log.filter(each => !each.startsWith('theme'))).toEqual(['color danger', 'color danger']);

    log.length = 0;
    theme.next(measured(30, 'danger'));
    ui.frame();
    expect(log.filter(each => !each.startsWith('theme'))).toEqual([]);
  });

  it('moves a token in a transition of the property it is bound to', () => {
    vi.useFakeTimers({ now: 0 });
    try {
      const Moving = (): UiChild => {
        const tokens = themeTokenCell(metrics);
        return Box(
          { modifiers: [tokens.modifier], transition: { width: 100 }, width: tokens.select(t => t.pad) },
          Text({ text: 'inside' })
        );
      };
      const theme = new BehaviorSubject(measured(10));
      const ui = renderTest(Box({ theme }, createComponent(Moving)), { width: 200, height: 200 });
      const box = around(ui);
      const widthsOver = (frames: number): unknown[] =>
        Array.from({ length: frames }, () => {
          vi.advanceTimersByTime(16);
          ui.frame();
          return box.properties.get('width');
        });
      expect(widthsOver(12).at(-1)).toBe(10);

      theme.next(measured(110));
      const widths = widthsOver(12);
      expect(widths.some(width => (width as number) > 10 && (width as number) < 110)).toBe(true);
      expect(widths.at(-1)).toBe(110);
    } finally {
      vi.useRealTimers();
    }
  });

  it('keeps a token combined with an input and with a state right, whichever of them changes', () => {
    const open = internalState(false);
    const Combined = (inputs: Inputs<{ times?: number }>): UiChild => {
      const tokens = themeTokenCell(metrics);
      const pad = tokens.select(t => t.pad);
      return Box(
        {
          modifiers: [tokens.modifier],
          width: combineLatest([pad, inputs.times]).pipe(map(([value, times]) => value * (times ?? 1))),
          height: combineLatest([pad, open]).pipe(map(([value, isOpen]) => (isOpen ? value : 1)))
        },
        Text({ text: 'inside' })
      );
    };
    const theme = new BehaviorSubject(measured(10));
    const times = new BehaviorSubject(2);
    const ui = renderTest(Box({ theme }, createComponent(Combined, { times })), {
      width: 200,
      height: 200
    });
    const size = (): unknown[] => {
      ui.frame();
      const { properties } = around(ui);
      return [properties.get('width'), properties.get('height')];
    };
    expect(size()).toEqual([20, 1]);
    open.value = true;
    expect(size()).toEqual([20, 10]);
    theme.next(measured(7));
    expect(size()).toEqual([14, 7]);
    times.next(3);
    expect(size()).toEqual([21, 7]);
  });

  it('reads the nearest theme, and the one above again when that goes', () => {
    const outer = new BehaviorSubject(measured(5));
    const inner = new BehaviorSubject<UiTheme | undefined>(measured(9));
    const ui = renderTest(
      Box(
        { theme: outer },
        createComponent(Padded),
        Box({ theme: inner as BehaviorSubject<UiTheme> }, createComponent(Padded))
      ),
      { width: 200, height: 200 }
    );
    const pads = (): unknown[] => {
      ui.frame();
      return ui.getAllByText('inside').map(node => node.parent!.properties.get('paddingX'));
    };
    expect(pads()).toEqual([5, 9]);
    outer.next(measured(6));
    expect(pads()).toEqual([6, 9]);
    inner.next(undefined);
    expect(pads()).toEqual([6, 6]);
    outer.next(measured(7));
    expect(pads()).toEqual([7, 7]);
  });

  it('gives a control mounted in the frame of a switch the new tokens, and lets one that left go', () => {
    const followed = new Set<ThemeTokenCell<Metrics>>();
    const select = ThemeTokenCell.prototype.select;
    vi.spyOn(ThemeTokenCell.prototype, 'select').mockImplementation(function (
      this: ThemeTokenCell<Metrics>,
      pick: (tokens: Metrics) => unknown
    ) {
      followed.add(this);
      return select.call(this, pick as never);
    } as never);
    const theme = new BehaviorSubject(measured(5));
    const children = new BehaviorSubject<UiChild[]>([createComponent(Padded, {}, 'a')]);
    const ui = renderTest(Box({ theme }, Box({}, children)), { width: 200, height: 200 });
    const pads = (): unknown[] => ui.getAllByText('inside').map(node => node.parent!.properties.get('paddingX'));

    theme.next(measured(8));
    children.next([createComponent(Padded, {}, 'a'), createComponent(Padded, {}, 'b')]);
    ui.frame();
    expect(pads()).toEqual([8, 8]);

    children.next([createComponent(Padded, {}, 'b')]);
    theme.next(measured(9));
    ui.frame();
    expect(pads()).toEqual([9]);

    ui.unmount();
    expect([...followed].map(cell => cell.observed)).toEqual([false, false]);
  });
});

describe('restyling the library through the theme', () => {
  /** The stock defaults, with one group replaced. */
  function restyled(change: (base: ControlTokens) => ControlTokens) {
    return withThemeExtension(lightTheme, controlTokens, change(controlTokens.defaults));
  }

  it('gives a Button the padding, radius and type the theme names', () => {
    const theme = restyled(base => ({
      ...base,
      button: {
        ...base.button,
        sizes: { ...base.button.sizes, medium: { paddingX: 40, paddingY: 30, radius: 0, textStyle: 'headline' } }
      }
    }));
    const ui = renderTest(Box({ theme }, createComponent(Button, { label: 'Save' })), { width: 400, height: 400 });
    const button = ui.getByRole('button');
    expect(button.properties.get('paddingX')).toBe(40);
    expect(button.properties.get('paddingY')).toBe(30);
    expect(button.properties.get('borderRadius')).toBe(0);
    expect(ui.getByText('Save').properties.get('textStyle')).toBe('headline');
  });

  it('lets a variant be remapped onto different palette tokens', () => {
    // The thing a palette alone could not do: an application could
    // change what `controlAccent` is, but not that a filled accent
    // button should use it.
    const theme = restyled(base => ({
      ...base,
      button: {
        ...base.button,
        paint: {
          ...base.button.paint,
          filled: { ...base.button.paint.filled, accent: { background: 'secondary', foreground: 'surface' } }
        }
      }
    }));
    const ui = renderTest(Box({ theme }, createComponent(Button, { label: 'Go', tone: 'accent' })), {
      width: 400,
      height: 400
    });
    expect(ui.getByRole('button').properties.get('backgroundColor')).toBe('secondary');
    expect(ui.getByText('Go').properties.get('color')).toBe('surface');
  });

  it('lets the theme say how far a filled button dims under the pointer', () => {
    const theme = restyled(base => ({ ...base, button: { ...base.button, hoveredOpacity: 0.5 } }));
    const ui = renderTest(Box({ theme }, createComponent(Button, { label: 'Dim' })), { width: 400, height: 400 });
    const button = ui.getByRole('button');
    const box = ui.getLayout(button);
    ui.fireEvent.pointerMove(box.x + box.width / 2, box.y + box.height / 2);
    ui.frame();
    expect(button.properties.get('opacity')).toBe(0.5);
  });

  it('dresses a button under no provider in the stock tokens', () => {
    // What a button is when nobody themed it: 16 either side, 8 above
    // and below a 20-point body line, so 36 high.
    const ui = renderTest(createComponent(Button, { label: 'Stock' }), { width: 400, height: 400 });
    const button = ui.getByRole('button');
    expect(button.properties.get('paddingX')).toBe(16);
    expect(button.properties.get('paddingY')).toBe(8);
    expect(button.properties.get('borderRadius')).toBe(8);
    expect(button.properties.get('backgroundColor')).toBe('controlForeground');
    expect(ui.getByText('Stock').properties.get('textStyle')).toBe('body');
  });
});

describe('one radius group, many widgets', () => {
  const SIZES = [
    { value: 's', label: 'Small' },
    { value: 'l', label: 'Large' }
  ];

  it('squares off every field from a single token', () => {
    // The shape §2.3 asked for: named for the role a box plays, not
    // for the widget it is in, so a theme that squares its inputs does
    // not have to know which components exist.
    const theme = withThemeExtension(lightTheme, controlTokens, {
      ...controlTokens.defaults,
      radius: { ...controlTokens.defaults.radius, field: 0 }
    });
    const ui = renderTest(
      Box(
        { theme },
        createComponent(TextInput, { label: 'Name' }),
        createComponent(NumberInput, { label: 'Count' }),
        createComponent(Select, { label: 'Size', options: SIZES })
      ),
      { width: 400, height: 400 }
    );
    for (const node of [ui.getByRole('textbox'), ui.getByRole('spinbutton'), ui.getByRole('combobox')]) {
      expect(node.properties.get('borderRadius')).toBe(0);
    }
  });

  it('still draws the stock radii when nothing provides the group', () => {
    const ui = renderTest(
      Box(
        {},
        createComponent(TextInput, { label: 'Name' }),
        createComponent(Select, { label: 'Size', options: SIZES })
      ),
      { width: 400, height: 400 }
    );
    expect(ui.getByRole('textbox').properties.get('borderRadius')).toBe(6);
    expect(ui.getByRole('combobox').properties.get('borderRadius')).toBe(6);
  });
});

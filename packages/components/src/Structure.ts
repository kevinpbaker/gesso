import { combineLatest, map, type Observable } from 'rxjs';

import { input, type ComponentContext, type Inputs } from 'gesso-framework';
import { Box, Column, Row, Text, type UiChild, type UiElement, type UiSemanticState } from 'gesso-core';
import { chevron, CHEVRON_DOWN, CHEVRON_RIGHT } from './chevron';
import { controlled } from './controlled';
import { toolbarItems, type ToolbarItem } from './ToolbarItems';
import { trackFocus } from './focus';
import {
  CONTROL_FOCUS_RING,
  choosableInteraction,
  CONTROL_INTERACTION,
  keymap,
  layoutOf,
  type ControlLayoutProps,
  modifiersOf,
  followedChildren
} from './internals';
import { orWord, wordsFor } from './messages';

/**
 * The pieces a screen is assembled from: a surface, a rule, a row of
 * tools, a set of tabs, a set of sections.
 *
 * None of them holds application state beyond which one is open, and
 * all of them are themed and keyboard-operable on the same terms as
 * the Inputs tier.
 */

// ---------------------------------------------------------------------------
// Card and Divider
// ---------------------------------------------------------------------------

export interface CardProps extends ControlLayoutProps {
  /** A heading drawn above the content. */
  title?: string;
  /** Names the region for a screen reader when there is no title. */
  label?: string;
  padding?: number;
  children?: UiChild;
}

/** A surface that groups what is on it. */
export function Card(inputs: Inputs<CardProps>, _ctx: ComponentContext): UiChild {
  const title = input(inputs.title, '');
  const label = input(inputs.label, '');
  const padding = input(inputs.padding, 16);
  return Column(
    {
      ...layoutOf(inputs),
      modifiers: modifiersOf(inputs),
      // Bound rather than read once, as every other prop here is: a
      // card handed a cell for its padding kept the first value.
      padding,
      gap: 12,
      backgroundColor: 'surface',
      borderColor: 'border',
      borderWidth: 1,
      borderRadius: 8,
      role: 'group',
      label: label.pipe(map(text => (text.length > 0 ? text : title.value)))
    },
    title.pipe(
      map(text =>
        text.length === 0
          ? []
          : [
              // `bodyLarge` at the title's weight rather than `title`: a
              // full title is too large for a heading inside a card surface.
              Text({ text, color: 'text', textStyle: 'bodyLarge', fontWeight: 600, selectable: false })
            ]
      )
    ),
    followedChildren(inputs.children, () => Row())
  );
}

export interface DividerProps extends ControlLayoutProps {
  direction?: 'row' | 'column';
}

/** A rule between things. Decorative, and says so. */
export function Divider(inputs: Inputs<DividerProps>, _ctx: ComponentContext): UiChild {
  const direction = input(inputs.direction, 'row');
  const horizontal = direction.value === 'row';
  // A rule has to find its length from whatever it sits in, without
  // knowing whether that is a row or a column. So it asks both ways:
  // it grows along a parent's main axis and stretches across a
  // parent's cross axis, and its thickness is pinned with a maximum as
  // well as a size, so growing along a column cannot swell a
  // horizontal rule into a bar. Before this a horizontal rule in a
  // column that aligned to the start was zero wide and as tall as the
  // column, and an upright one in a centred row had no height at all:
  // both vanished. The caller's own layout props still win.
  return Box({
    width: horizontal ? undefined : 1,
    maxWidth: horizontal ? undefined : 1,
    height: horizontal ? 1 : undefined,
    maxHeight: horizontal ? 1 : undefined,
    flexGrow: 1,
    flexShrink: 0,
    selfX: horizontal ? 'stretch' : undefined,
    selfY: horizontal ? undefined : 'stretch',
    ...layoutOf(inputs),
    modifiers: modifiersOf(inputs),
    backgroundColor: 'border',
    role: 'separator',
    // No name and no focus: a rule is furniture, and announcing it by
    // name would be noise on every screen it appears on.
    hitTestable: false
  });
}

// ---------------------------------------------------------------------------
// Toolbar
// ---------------------------------------------------------------------------

export interface ToolbarProps extends ControlLayoutProps {
  label?: string;
  children?: UiChild;
  /**
   * Tools the toolbar draws itself, instead of (or before) `children`.
   * Given these, it is one tab stop that the arrows walk; each button
   * has a tooltip with its label and shortcut; and the tools that do not
   * fit the width the toolbar is given fold, from the end, into a ⋯
   * menu at its end. Read once for whether there are any: a toolbar
   * built with none stays the plain row it always was.
   */
  items?: readonly ToolbarItem[];
  /**
   * With `items`: the tools wrap onto more rows when they do not fit,
   * instead of folding into a ⋯ menu. Still one tab stop: Left and
   * Right walk every tool across the rows, and Up and Down go to the
   * nearest tool in the row above or below. Read once.
   */
  wrap?: boolean;
  /** A tool pressed, on the bar or in the ⋯ menu, by its `value`. */
  onSelect?: (value: string) => void;
  /** The ⋯ button's name and tooltip. */
  moreLabel?: string;
  /** Draws a one- or two-letter shortcut small in its button's corner, as drawing programs do. */
  shortcutBadges?: boolean;
  /**
   * A press with the pointer leaves keyboard focus where it was, so a
   * canvas that answers to tool keys keeps them after a tool is chosen.
   * The keyboard still reaches every button.
   */
  keepFocus?: boolean;
  /**
   * Focus came into the toolbar, its ⋯ menu included, or left it: for a
   * panel that stays open while its own controls have focus. Told once
   * focus has moved, after the focus and blur events of the controls it
   * moved between, so keep it apart from what those report.
   */
  onFocusChange?: (focused: boolean) => void;
}

/**
 * A row of controls that belong together.
 *
 * It is a `toolbar` so a screen reader announces the group once rather
 * than describing every button as loose furniture; the buttons inside
 * stay ordinary tab stops.
 */
export function Toolbar(inputs: Inputs<ToolbarProps>, ctx: ComponentContext): UiChild {
  const label = input(inputs.label, 'Toolbar');
  if (inputs.items.value !== undefined) {
    return Row(
      {
        ...layoutOf(inputs),
        modifiers: modifiersOf(inputs),
        gap: 6,
        y: 'center',
        padding: 4,
        backgroundColor: 'surface',
        borderColor: 'border',
        borderWidth: 1,
        borderRadius: 8,
        role: 'toolbar',
        label
      },
      ...toolbarItems(ctx, {
        items: input(inputs.items, []),
        onSelect: value => inputs.onSelect.emit(value),
        moreLabel: orWord(inputs.moreLabel, wordsFor(ctx)('gesso.toolbar.more')),
        shortcutBadges: inputs.shortcutBadges.value === true,
        keepFocus: inputs.keepFocus.value === true,
        wrap: inputs.wrap.value === true,
        onFocusChange: focused => inputs.onFocusChange.emit(focused)
      }),
      followedChildren(inputs.children, () => Row())
    );
  }
  return Row(
    {
      ...layoutOf(inputs),
      modifiers: modifiersOf(inputs),
      gap: 6,
      y: 'center',
      padding: 6,
      backgroundColor: 'surface',
      borderColor: 'border',
      borderWidth: 1,
      borderRadius: 8,
      role: 'toolbar',
      label
    },
    followedChildren(inputs.children, () => Row())
  );
}

// ---------------------------------------------------------------------------
// Tabs
// ---------------------------------------------------------------------------

export interface TabDefinition {
  readonly value: string;
  readonly label: string;
  readonly disabled?: boolean;
}

export interface TabsProps extends ControlLayoutProps {
  value?: string;
  defaultValue?: string;
  onChange?: (value: string) => void;
  tabs: readonly TabDefinition[];
  label?: string;
  /** The panel for the selected tab; the caller renders it. */
  children?: UiChild;
}

/**
 * A tab bar and the panel under it.
 *
 * The bar is one tab stop and the arrows move the selection, the same
 * pattern `RadioGroup` uses and for the same reason: walking five tabs
 * with Tab to reach the content behind them is worse than walking them
 * with the arrows.
 *
 * More tabs than the strip is wide wrap onto a second line rather than
 * running past whatever holds them, so every tab, the selected one
 * included, is always on screen.
 *
 * Removing the selected tab from `tabs` leaves `value` where it was:
 * nothing is selected, the panel is unnamed, and an arrow key starts
 * again from the first tab. Moving the selection on the caller's
 * behalf would report a change nobody made, which `Pagination` refuses
 * for the same reason, and the panel is the caller's, drawn from the
 * value it holds, so whoever removes the tab picks the next one.
 */
export function Tabs(inputs: Inputs<TabsProps>, ctx: ComponentContext): UiChild {
  const label = input(inputs.label, 'Tabs');
  const focus = trackFocus(ctx);
  const value = controlled<string>({
    component: 'Tabs',
    name: 'value',
    source: inputs.value,
    initial: inputs.defaultValue,
    fallback: '',
    onChange: inputs.onChange
  });

  const enabled = (): readonly TabDefinition[] => inputs.tabs.value.filter(tab => tab.disabled !== true);
  const step = (delta: number): void => {
    const tabs = enabled();
    if (tabs.length === 0) {
      return;
    }
    const index = tabs.findIndex(tab => tab.value === value.current());
    const next = index === -1 ? 0 : (index + delta + tabs.length) % tabs.length;
    value.change(tabs[next].value);
  };

  return Column(
    { ...layoutOf(inputs), gap: 12 },
    Row(
      {
        ref: focus.ref,
        focusable: true,
        modifiers: modifiersOf(inputs, CONTROL_FOCUS_RING),
        gap: 4,
        flexWrap: 'wrap',
        role: 'tablist',
        label,
        onKeyDown: keymap({
          ArrowRight: () => step(1),
          ArrowLeft: () => step(-1),
          Home: () => {
            const tabs = enabled();
            if (tabs.length > 0) {
              value.change(tabs[0].value);
            }
          },
          End: () => {
            const tabs = enabled();
            if (tabs.length > 0) {
              value.change(tabs[tabs.length - 1].value);
            }
          }
        })
      },
      inputs.tabs.pipe(map(tabs => tabs.map(tab => tabButton(tab, value.value, value.change))))
    ),
    Box(
      {
        role: 'tabpanel',
        // From both, so a panel whose tab was taken away stops naming it.
        label: combineLatest([inputs.tabs, value.value]).pipe(map(([tabs, current]) => labelOf(tabs, current))),
        // A panel is as wide as the tabs above it, and so is what it
        // holds. A Box is a Stack, whose children are aligned rather
        // than stretched, so without this the panel's content shrinks
        // to itself: a panel of tabs sat narrower than its own tab
        // strip, and anything inside sized as a fraction of the panel
        // — a `SplitPane`, a percentage width — had no definite width
        // to be a fraction of, and quietly stopped responding.
        x: 'stretch',
        // And as tall as what the tabs leave, when the tabs were given a
        // height: the strip is a header and the panel is the rest. With
        // only the width stretched, a sidebar of tabs drew its panel at
        // the height of its content, so a tree or a list inside it could
        // neither fill the column nor scroll within it. A Tabs sized by
        // its content is unchanged: the panel then grows into no space.
        flexGrow: 1,
        minHeight: 0,
        y: 'stretch'
      },
      followedChildren(inputs.children, () => Row())
    )
  );
}

function labelOf(tabs: readonly TabDefinition[], value: string): string {
  return tabs.find(tab => tab.value === value)?.label ?? '';
}

function tabButton(tab: TabDefinition, value: Observable<string>, choose: (value: string) => void): UiElement {
  const selected = value.pipe(map(current => current === tab.value));
  return Row(
    {
      key: tab.value,
      // The chosen tab stands on the pressed ground and keeps it under the
      // pointer. It was the hovered ground that marked it, so a hovered tab
      // looked chosen.
      modifiers: [choosableInteraction(selected, 'controlBackgroundPressed')],
      padding: 8,
      borderRadius: 6,
      disabled: tab.disabled === true,
      cursor: 'pointer',
      backgroundColor: selected.pipe(map(on => (on ? 'controlBackgroundPressed' : 'transparent'))),
      role: 'tab',
      label: tab.label,
      states: selected.pipe(map(on => (on ? (['selected'] as UiSemanticState[]) : []))),
      onClick: () => {
        if (tab.disabled !== true) {
          choose(tab.value);
        }
      }
    },
    Text({
      text: tab.label,
      color: tab.disabled === true ? 'controlForegroundDisabled' : 'controlForeground',
      selectable: false
    })
  );
}

// ---------------------------------------------------------------------------
// Accordion
// ---------------------------------------------------------------------------

export interface AccordionSection {
  readonly value: string;
  readonly label: string;
  readonly content: UiChild;
  readonly disabled?: boolean;
}

export interface AccordionProps extends ControlLayoutProps {
  /** The open sections. Omit to let the accordion manage them. */
  open?: readonly string[];
  defaultOpen?: readonly string[];
  onOpenChange?: (open: readonly string[]) => void;
  sections: readonly AccordionSection[];
  /** Only one section open at a time. */
  exclusive?: boolean;
}

/** Sections under headers, each opened and closed by its header; `exclusive` keeps one open at a time. */
export function Accordion(inputs: Inputs<AccordionProps>, _ctx: ComponentContext): UiChild {
  const exclusive = input(inputs.exclusive, false);
  const open = controlled<readonly string[]>({
    component: 'Accordion',
    name: 'open',
    source: inputs.open,
    initial: inputs.defaultOpen,
    fallback: [],
    onChange: inputs.onOpenChange
  });

  const toggle = (value: string): void => {
    const current = open.current();
    if (current.includes(value)) {
      open.change(current.filter(entry => entry !== value));
      return;
    }
    open.change(exclusive.value ? [value] : [...current, value]);
  };

  return Column(
    { ...layoutOf(inputs), modifiers: modifiersOf(inputs), gap: 4 },
    inputs.sections.pipe(map(sections => sections.map(section => panel(section, open.value, toggle))))
  );
}

function panel(
  section: AccordionSection,
  open: Observable<readonly string[]>,
  toggle: (value: string) => void
): UiElement {
  const expanded = open.pipe(map(values => values.includes(section.value)));
  return Column(
    { key: section.value, gap: 4 },
    Row(
      {
        focusable: true,
        modifiers: [CONTROL_INTERACTION, CONTROL_FOCUS_RING],
        cursor: 'pointer',
        y: 'center',
        gap: 8,
        padding: 8,
        borderRadius: 6,
        disabled: section.disabled === true,
        role: 'button',
        label: section.label,
        states: expanded.pipe(map(on => [on ? 'expanded' : 'collapsed'] as UiSemanticState[])),
        onClick: () => {
          if (section.disabled !== true) {
            toggle(section.value);
          }
        },
        onKeyDown: keymap({
          ' ': () => toggle(section.value),
          Enter: () => toggle(section.value)
        })
      },
      chevron(expanded.pipe(map(on => (on ? CHEVRON_DOWN : CHEVRON_RIGHT))), 'controlForeground'),
      Text({ text: section.label, color: 'controlForeground', selectable: false })
    ),
    // A closed section is not in the tree at all, so it costs no layout
    // and says nothing to a screen reader.
    expanded.pipe(map(on => (on ? [Box({ padding: 8 }, section.content)] : [])))
  );
}

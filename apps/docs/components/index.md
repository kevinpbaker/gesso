---
description: What gesso-components is, the contract every control in it honours, and how to read the pages that follow.
---

# Components

`gesso-components` is the library a screen is built out of: <!-- proof:components words -->sixty-one<!-- /proof -->
controls, from a checkbox to a virtualized table, all of them themed,
keyboard operable and announced to an assistive technology from the day
they were written.

They are ordinary components. Each one is a function that runs once and
returns elements, built from `gesso-core` and nothing you do not also
have. What the library adds is that the same <!-- proof:components words -->sixty-one<!-- /proof --> answer the
same four questions the same way, so learning one control is most of
learning the rest.

<LiveExample id="form" height="340" />

<<< @/src/examples/FormExample.tsx#form

Press Apply with the form empty: nothing is sent, the caret lands in
the email field, and each rule that failed says so, in words a screen
reader announces as well as draws. Every control in it is from the
library, and none of them was told how to look.

## The contract

### Controlled by default, self-managing on request

A control takes either the value or an initial value, never both:

```tsx
<Checkbox label="Wrap lines" checked={wrap} onChange={next => (wrap.value = next)} />
<Checkbox label="Wrap lines" defaultChecked />
```

Given `checked`, your app owns the value and the box draws whatever it
is handed. The click still arrives and `onChange` still fires, and if
`onChange` is there and writes nothing back, nothing moves. A `checked`
with no `onChange` beside it has no owner, so it is only where the box
starts.

Given `defaultChecked`, the control keeps its own value, and your app
hears about a change only if it asked for `onChange`.

Given both, the component throws as it is built, naming itself and both
props: a control that quietly owns state your app also thinks it owns
is the bug the rule prevents. Which form applies is decided once, when
the component is built, so a control cannot change owner half way
through its life.

### Themed through the environment, with no colour props

No control in the library takes a colour. They read the control tokens
from whatever theme they inherit:

| Token                                                  | What it paints                                                  |
| ------------------------------------------------------ | --------------------------------------------------------------- |
| `controlBackground`                                    | the resting fill of a box, a track, a field                     |
| `controlBackgroundHovered`, `controlBackgroundPressed` | the same under the pointer, and under a press                   |
| `controlBorder`                                        | the resting border                                              |
| `controlForeground`, `controlForegroundDisabled`       | the control's own text                                          |
| `controlAccent`                                        | the fill of a control that is on: a ticked box, a thrown switch |
| `danger`                                               | the border of a control marked `invalid`                        |
| `focusRing`                                            | the ring drawn outside whatever holds the keyboard              |

One set serves the checkbox, the switch, the radio, the slider, the
number field and the text field, so a theme restyles all of them at
once and no call site forks the palette. A subtree that has to look
different gets a different theme on a box around it, which is the
mechanism [light and dark](/guide/appearance) already describes.

Type works the same way. Every component's text takes its size, weight
and line height from a role of the theme's
[typography](/appearance/typography), so a theme that changes its type
scale restyles the whole library. Field labels, helper and error text
use `bodySmall`; cell values and dialog descriptions use `body`; dialog
titles use `title`. Only real icons, such as a tick or a close cross,
keep a size of their own. [Restyling the controls](/components/restyling)
shows a theme change doing this live.

### A keymap that is data

A control that answers keys declares them as a table of key to handler
and binds the table in one `onKeyDown`. A key in the table is handled
and consumed; a key that is not is left for whatever is listening
above, which keeps Tab, and your app's own shortcuts, working while a
control has focus. The keyboard table on each page is that table, read
off the component.

### Semantics on the element that is the control

Every control sets `role`, `label` and `states` on the node that takes
focus and carries the behaviour, not on a wrapper and not on the text
inside it. Controls with a numeric value set `valueNow`, `valueMin` and
`valueMax` as well; controls that are on or off say so with the
`checked` state instead.

That is the same tree `gesso-testing` queries, so the spec beside each
example finds a checkbox by asking for a checkbox. There is no second
definition of what a control is.

## Layout is yours

Colour is the theme's, but placement cannot be: a control has to sit
where you put it. Most controls' props therefore extend one shared
set, which it spreads onto its own root element. The overlays (Dialog,
Drawer, Popover, Toast, Tooltip, Tour, the menus and MenuBar, the
command palette, the shortcut sheet and the find bar) place themselves,
and ColorPicker, ColorPalette and VideoControls size themselves, so
they take none.

| Prop                                                               | Type                    |
| ------------------------------------------------------------------ | ----------------------- |
| `width`, `height`                                                  | `UiLength`              |
| `minWidth`, `minHeight`, `maxWidth`, `maxHeight`                   | `UiLength`              |
| `margin`, `marginTop`, `marginRight`, `marginBottom`, `marginLeft` | `number`                |
| `flex`, `flexGrow`, `flexShrink`                                   | `number`                |
| `flexBasis`                                                        | `UiLength`              |
| `aspectRatio`                                                      | `number`                |
| `selfX`, `selfY`                                                   | `UiSelfAlignment`       |
| `rootModifiers`                                                    | `readonly UiModifier[]` |

Only the ones you pass are forwarded, so a control you say
nothing about sizes itself.

`rootModifiers` attaches a modifier to the component's own root rather
than to a box wrapped around it. That matters because `measure`,
`motion` and `sharedElement` all describe an element, and a modifier on
a wrapper reports the wrapper. Declare the modifier once at module
scope, as the library's own controls do; a callback or an Observable
among its arguments counts as the same only when it is the same one.

## How to read the pages that follow

Each control gets one page, in the same order: what it is, a live
example of the common use, its variants, the props that matter, its
behaviour (keyboard, focus, what a screen reader hears, and what
happens at a small width), and when to use another control instead.
Any prop takes a plain value or an Observable of one, and an Observable
is bound rather than re-rendered, so the component function still runs
once.

The pages, by what they are for:

| What it is for                              | Pages                                                                                                                                                                                                                                                                                                                                         |
| ------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Acting                                      | [Button](/components/button), [Link](/components/link), [Menu](/components/menu), [MenuBar](/components/menu-bar), [Context menus](/components/context-menus), [CommandPalette](/components/command-palette), [ShortcutSheet](/components/shortcut-sheet)                                                                                     |
| Choosing                                    | [Checkbox](/components/checkbox), [Chip](/components/chip), [Switch](/components/switch), [RadioGroup](/components/radio-group), [SegmentedControl](/components/segmented-control), [Select](/components/select), [Combobox](/components/combobox), [DatePicker](/components/date-picker)                                                     |
| Entering a value                            | [TextInput and TextArea](/components/text-input), [RichTextEditor](/components/rich-text-editor), [CodeEditor](/components/code-editor), [Slider](/components/slider), [RangeSlider](/components/range-slider), [NumberInput](/components/number-input), and the [property inspector](/components/inspector)'s sections, rows and unit fields |
| Showing data                                | [DataTable](/components/data-table), [DataGrid](/components/data-grid), [Tree](/components/tree), [LazyList](/components/lazy-list)                                                                                                                                                                                                           |
| Arranging a screen                          | [Tabs](/components/tabs), [Accordion](/components/accordion), [Card](/components/card), [Divider](/components/divider), [Toolbar](/components/toolbar), [SplitPane](/components/split-pane), [FindBar](/components/find-bar)                                                                                                                  |
| Finding the way around one                  | [Breadcrumb](/components/breadcrumb), [NavigationRail](/components/navigation-rail), [Pagination](/components/pagination)                                                                                                                                                                                                                     |
| Layering over a screen                      | [Dialog](/components/dialog), [Drawer](/components/drawer), [Menu](/components/menu), [Tooltip](/components/tooltip), [Popover](/components/popover), [Toast](/components/toast)                                                                                                                                                              |
| Showing media                               | [Image](/components/image), [Avatar](/components/avatar), [Video](/components/video), [Icon](/components/icon)                                                                                                                                                                                                                                |
| Marking, and saying so                      | [Badge](/components/badge), [Alert](/components/alert)                                                                                                                                                                                                                                                                                        |
| Reporting progress                          | [Spinner](/components/spinner), [ProgressBar](/components/progress-bar), [Skeleton](/components/skeleton)                                                                                                                                                                                                                                     |
| Reporting a measurement                     | [Meter](/components/meter)                                                                                                                                                                                                                                                                                                                    |
| Showing data over time or across categories | [Chart](/components/chart)                                                                                                                                                                                                                                                                                                                    |

For a tour of the library rather than a reference,
[using components](/guide/using-components) builds a form step by step.

## Next

[Restyling the controls](/components/restyling) shows how one theme
change restyles every control at once.

---
description: 'Accordion: show a stack of labelled sections that open and close, owned by the accordion or by your app.'
---

# Accordion

`Accordion` is a stack of labelled sections that open and close. Use it
for content worth having on the page but not worth showing all at once:
class details, a list of questions and answers, a long settings screen.
A closed section is not in the tree, so it costs no layout and a screen
reader does not read it.

<LiveExample id="accordion" height="520" />

<<< @/src/examples/AccordionExample.tsx#accordion

Each section carries its own content, so a section is one value:

<<< @/src/examples/AccordionExample.tsx#sections

## Who owns the open sections

The class details are **controlled**: the app holds the open set in
`open`, and the accordion shows what the app writes. "Expand all" and
"Collapse all" are writes from outside the accordion, with no click on
a header.

```tsx
<Accordion sections={CLASS_DETAILS} open={open} onOpenChange={next => (open.value = next)} />
```

The shipping questions are **uncontrolled**: `defaultOpen` sets where
they start, and the accordion keeps the open set itself. It still calls
`onOpenChange`, so you can watch changes without holding any state.

`onOpenChange` is called with the whole set the accordion would take,
not the one section that moved. That makes a rule easy to write: filter
a section back in to keep it open, or slice the array to allow at most
two. Whether the accordion is controlled is decided once, when it is
built, from whether `open` was given. Giving `open` and `defaultOpen`
together throws an error that names the component.

## One section at a time

`exclusive` closes the others when a section opens, as the shipping
questions do. It applies when a section is toggled, not when the
accordion is built: a `defaultOpen` with three sections opens three,
and the next section the reader opens leaves one.

## The props that matter

| Prop           | Type                                | Default  | What it does                                                               |
| -------------- | ----------------------------------- | -------- | -------------------------------------------------------------------------- |
| `sections`     | `readonly AccordionSection[]`       | required | The sections, in order. Declare the array once.                            |
| `open`         | `readonly string[]`                 | none     | The values of the open sections. Giving it makes the accordion controlled. |
| `defaultOpen`  | `readonly string[]`                 | `[]`     | What is open at the start, when the accordion owns the set.                |
| `onOpenChange` | `(open: readonly string[]) => void` | none     | Called with the whole new set.                                             |
| `exclusive`    | `boolean`                           | `false`  | Opening a section closes the rest.                                         |

Each `AccordionSection` has four fields:

| Field      | Type      | Default  | What it does                                         |
| ---------- | --------- | -------- | ---------------------------------------------------- |
| `value`    | `string`  | required | The section's key, and what appears in the open set. |
| `label`    | `string`  | required | The header text, and the header's accessible name.   |
| `content`  | `UiChild` | required | What the section shows while it is open.             |
| `disabled` | `boolean` | `false`  | The header refuses a click and cannot take focus.    |

The accordion also takes the [shared layout props](/components/#layout-is-yours)
and `rootModifiers`. It has no `label` and no role of its own: each
section names itself. When the group needs a name, put a heading above
it, as the example does.

## Keyboard, focus and screen readers

| Key                | What it does                              |
| ------------------ | ----------------------------------------- |
| `Tab`, `Shift+Tab` | Move between headers. Each is a tab stop. |
| `Space` or `Enter` | Open the focused section, or close it.    |

- A disabled header cannot take focus, so `Tab` goes past it.
- The arrow keys are not bound, so an accordion inside a scroller still
  scrolls.
- Each header is a `button` named by its `label`, with the state
  `expanded` or `collapsed`. A screen reader hears a run of buttons that
  each say whether they are open.
- The state changes when the app opens a section from elsewhere, too.
  The triangle beside the label is for the eye; the state is what is
  announced.

## At a small width

Headers take the full width. Content inside a
section is laid out at the accordion's width, so a long answer wraps
rather than overflowing. The example is 340 px wide.

## When to use something else

- Exactly one view showing at a time, chosen from a strip:
  [Tabs](/components/tabs).
- Two areas side by side that the reader resizes:
  [SplitPane](/components/split-pane), or
  [PanelGroup](/components/panel-group) for more than two.
- A group that is always open: [Card](/components/card).

## Next

[SplitPane](/components/split-pane) divides a space into two areas the
reader can resize.

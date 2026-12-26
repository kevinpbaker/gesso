---
description: How the shell turns the semantics tree into hidden elements over the canvas, so a screen reader can read the app and act on it.
---

# The mirror

The [semantics tree](/access/semantics) says what every node means, but
the platform still sees one canvas. So the shell keeps a tree of hidden
DOM elements over the canvas, one `<div>` per record, with that record's
ARIA attributes and in the place its node is drawn. A screen reader
reads those elements, and what it does to them comes back to the app as
ordinary input.

<LiveExample id="mirror" height="220" />

<<< @/src/examples/MirrorExample.tsx#reply

Nothing in that component mentions accessibility. The field and the
button declare their roles, and the mirror is the shell's job. Flutter
on the web works the same way, for the same reason: it is the approach
that works with the assistive technology people already have, on every
webview Gesso targets.

## It is on by default

`accessibility` is `true` unless you turn it off, in both
configurations, so every canvas on this site is mirrored. An app that
is accessible only when its author remembers a flag is not accessible.

`accessibility: false` is a real opt-out. The shell builds no elements,
and the render worker stops working out where they go. Use it for a
host that mirrors the tree itself, or to measure what the mirror costs.

The shell appends one container, `<div data-gesso-semantics>`, to the
document body and keeps it over the canvas with `position: fixed`. It
is transparent, but not `display: none`, `visibility: hidden` or zero
opacity, because each of those would also remove it from the
accessibility tree. It is placed again on resize and on scroll, not on
every frame.

## What a frame sends

The render worker sends the mirror one update per frame, in parts that
change at different rates:

| Part      | Sent when                                                                  |
| --------- | -------------------------------------------------------------------------- |
| `patches` | A frame changed what the tree means: records added, changed or removed     |
| `boxes`   | A frame moved something. Only the boxes that moved                         |
| `scrolls` | A scroll container scrolled, or what is in it grew: where it is, how large |
| `focused` | Focus moved. A shell that hears no key leaves DOM focus alone              |

A scroll sends `scrolls` and no boxes, because an element that stands
for a [scroll container](#elements-that-scroll) really scrolls, and what
is in it goes along. While a pan or an animation goes on, a frame sends
only the boxes of the records it changed and of the focused element. The
rest follow 120 ms after movement stops, and about once a second while it
goes on. An update with nothing in it is not sent.

The spec stands where the shell attaches its mirror and reads what the
first frame hands it:

<<< @/src/examples/MirrorExample.spec.ts#update

## How a record becomes an element

Each element is nested under its parent's element at the index the
record gives, because a screen reader reads in document order. Before
the shell writes a record, it clears every attribute a record can set,
so an attribute the node no longer says does not stay behind.

| Record                                 | Element                                                                                   |
| -------------------------------------- | ----------------------------------------------------------------------------------------- |
| `role`                                 | `role`                                                                                    |
| `label`, `description`                 | `aria-label`, `aria-description`                                                          |
| `disabled` (from the property)         | `aria-disabled`                                                                           |
| `live`                                 | `aria-live`                                                                               |
| Each state                             | One attribute: `checked` is `aria-checked="true"`, `collapsed` is `aria-expanded="false"` |
| Value and set fields                   | `aria-valuenow`, `aria-valuetext`, `aria-posinset`, `aria-setsize` and the rest           |
| `rowCount`, `rowIndex` and the columns | `aria-rowcount`, `aria-rowindex`, `aria-colcount`, `aria-colindex`                        |
| `activeDescendant`, `controls`         | `aria-activedescendant`, `aria-controls`, naming the other element's DOM id               |
| `autocomplete`                         | `aria-autocomplete`                                                                       |

Three kinds of record put text inside the element as well:

- **Prose.** A heading, a paragraph or a line of text is named by what
  it contains, so its text goes into the element, not onto
  `aria-label`.
- **A live region.** A `status` or an `alert` has its name as its text
  too, because a live region announces its content when that changes.
  What is announced is the name: the `label` when there is one.
- **A text field.** For `textbox` and `searchbox` the value is the
  element's text, because that is where the platform reads a field's
  value.

## Elements never take the pointer or Tab

Every element is a generic `<div>` with a role. A `<div role="button">`
is announced as a button and has no behaviour of its own, so Enter on
it reaches the app once, as a key, and does not also make a click the
way a real `<button>` would.

The container is `pointer-events: none`, so a mouse press goes through
to the canvas. The clicks that do arrive on an element are the ones an
assistive technology makes.

Each element has `tabIndex = -1`. A screen reader or code can focus
it; Tab cannot. The app owns the focus order, and the mirror follows
it.

## Elements that scroll

Everything with `overflow: 'auto'` or `'scroll'` has an element, whether
or not it says anything, and that element scrolls as an ordinary page
does. It is as long as its content, the rows a lazy list has not made
included, and it has no scrollbars.

A screen reader asks the browser to show what its cursor is on, and the
browser scrolls whatever holds that element. The mirror hears the scroll
and the app follows. So a person can read down a list or page through it
with the reader's own commands, with focus where they left it. A lazy
list makes the next rows as the last ones come into view, so reading on
finds them.

What is out of sight has its element in place as well, a moment after the
layout settles. The render worker works those out between frames.

Under a `transform` an element does not scroll. A
map that is panned and zoomed is moved by its camera, and focus still
brings a control in it into view.

## What comes back

When an assistive technology acts on an element, the mirror sends the
render worker the record's id and an action. Each action goes through the
same controller a pointer or a keyboard uses:

| Action                   | What the app gets                                                                                 |
| ------------------------ | ------------------------------------------------------------------------------------------------- |
| `focus`                  | Focus moves through the focus manager, and the next update reports where it went                  |
| `click`                  | The node takes focus, then gets a press at its centre                                             |
| `setValue`               | A field gets a replacement edit through the editing controller                                    |
| `increment`, `decrement` | The node gets the arrow key that raises or lowers it. Focus does not move                         |
| `scroll`                 | The scroll container goes to `x` and `y`, as far as there is to go                                |
| `showMenu`               | The node gets the `ContextMenu` event the Menu key sends (VoiceOver's VO+Shift+M arrives as this) |
| `key`                    | The node gets any other key a browser makes for a reader, such as Safari's Escape for a scrub     |
| `reveal`                 | The node scrolls into view, and the mirror hears where it is and what a press there would reach   |

<<< @/src/examples/MirrorExample.spec.ts#actions

A component that answers the arrow keys can be stepped by a screen reader
with nothing added: give it a role such as `slider` or `spinbutton` and a
`valueNow`. Chrome and Safari turn the reader's "increment" into an arrow
key aimed at that element. The mirror tells such a key from one a person
pressed, because it arrives where focus is not.

`reveal` comes from a tool and not from a screen reader. [A browser
test](/guide/browser-tests) asks for it before it presses a control with
a real pointer, to have the control in view and to hear what covers it.

Because there is one path, a press from a screen reader is the same
press a spec makes, and an open focus trap holds a screen reader as
it holds Tab. See [ContextMenus](/components/context-menus#a-node-with-a-menu-of-its-own)
for what a node does with that request.

## The focused field is the editing proxy

A focused text field is the one node the mirror does not focus. DOM
focus belongs to the hidden `<textarea>` the shell keeps for text
input, because an input method composes only into a real field.

So the mirror gives that `<textarea>` the record instead. It drops its
`aria-hidden` and takes the field's role, label, states and relations,
and the mirror moves focus to it. The element a screen reader reads
and the element the person types into are then the same element. See
[text editing and IME](/interaction/text-editing-and-ime) for what the
proxy does the rest of the time.

## Limits

- **No screen reader has been run against it.** The specs run on every
  commit. By hand, in headless Chrome, Chrome's own computed
  accessibility tree (the tree a screen reader reads, which can drop
  elements the DOM still has) showed the playground's buttons,
  switches, lists and fields with the right roles, names and states. A
  press on a mirrored button moved the app on, and typing into a
  mirrored field reached it. A check on every change asks the engine of
  Linux desktop windows to scroll to things, through AT-SPI, the interface
  Orca uses. VoiceOver and NVDA have not been tried.
- **Two values can't be stepped where a browser does nothing.** Firefox
  gives a page no word of a reader's "increment" on a slider, and Chrome
  none on a `spinbutton`. The keyboard works in both, and
  [NumberInput](/components/number-input) has a button on each side.
- **Find in page and text selection stop at the canvas.** The browser
  cannot find or select across the mirror.
- **The DOM writing is tested against a stand-in.** The specs on this
  page drive the update and the actions. `SemanticsMirror.spec.ts` in
  `gesso-framework` covers the elements, against a DOM double, because
  the test suite runs in Node.

## Next

[Keyboard operability](/access/keyboard): a screen reader can read a
control the mirror describes, and a person can use it only if the
keyboard reaches it.

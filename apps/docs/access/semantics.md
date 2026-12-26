---
description: 'Say what each node is to a screen reader: role, label, value and states, where the accessible name comes from, and which nodes become records.'
---

# Semantics

A canvas is one element to the platform. A screen reader, an operating
system's accessibility API and a test runner see nothing inside it
unless the tree says what each part is. You say it with ordinary
properties (`role`, `label`, `states` and a few more) on the node that
_is_ the control.

<LiveExample id="semantics" height="260" />

<<< @/src/examples/SemanticsExample.tsx#order

Every component in `gesso-components` declares its own semantics, so a
screen built from the library is described already. You write these
properties when you build a control from elements, as the delivery
tracker above is built.

## The properties

They are registered like `width` and `backgroundColor`, every element
takes them, and each accepts a value or a cell. The names are ARIA's,
because ARIA is what [the mirror](/access/the-mirror) writes for the
platform.

| Prop                               | What it says                                                                                         |
| ---------------------------------- | ---------------------------------------------------------------------------------------------------- |
| `role`                             | What the node is: one of 50 ARIA roles, such as `button`, `switch`, `listbox`, `dialog` or `heading` |
| `label`                            | The accessible name. Without one, the node is named by the text it draws                             |
| `description`                      | Read after the name: a hint, or why a field is invalid                                               |
| `states`                           | An array of conditions beyond role and value                                                         |
| `live`                             | `polite` or `assertive`: announce the name when it changes, without moving focus                     |
| `valueNow`, `valueMin`, `valueMax` | A range control's value and bounds                                                                   |
| `valueText`                        | How to speak the value when the number is not enough: `Packed, step 2 of 4`                          |
| `posInSet`, `setSize`              | A row's 1-based place in its set, counting rows that are not mounted                                 |
| `level`                            | How deep a `treeitem` is, 1 for a root                                                               |
| `rowCount`, `columnCount`          | A `grid`'s size in all, or -1 when unknown                                                           |
| `rowIndex`, `columnIndex`          | A `row`'s place among all rows, and a cell's among all columns                                       |
| `activeDescendant`                 | The node that is active while this one keeps focus, such as a combobox's highlighted option          |
| `controls`                         | The node this one shows or changes, such as the list a combobox has open                             |
| `autocomplete`                     | What a field offers while you type: `list`, `inline` or `both`                                       |

The states are `checked`, `mixed`, `expanded`, `collapsed`, `selected`,
`pressed`, `busy`, `invalid`, `required`, `readonly`, `modal`,
`multiselectable` and `current`. Their order does not matter: a record
sorts them.

- **`selected` and `current` differ.** `selected` is a choice in a
  listbox, grid or tabs. `current` marks the current item of a set,
  such as the link to the page that is open. A screen reader ignores
  `selected` on a link or a button.
- **`activeDescendant` and `controls` name another node.** That node
  should be a record of its own. Set either to `null` while there is
  nothing to point at, such as a combobox whose list is closed.
- **The row and column counts are for a grid that mounts only what is
  in view.** Without them a reader counts the mounted cells and calls
  the first cell in view column 1. A grid that mounts everything leaves
  all four unset.

There is no `disabled` state. `disabled` is already a property that a
whole subtree inherits, so the record takes it from there, and the two
cannot disagree.

## Which nodes become records

The semantics tree is flat: a map of records, each with its parent and
its place among its siblings. Four rules decide what is in it.

1. **A node is a record when it says something.** It has a `role` or a
   `label`, its type has a role of its own, or it draws text. Every
   other node is transparent, so the rows that lay the example out add
   nothing, and the button and the tracker hang off the region.
2. **A record's name is its `label`, else the text it draws.** Text
   that names a record is claimed, and does not become a record too.
3. **An invisible subtree is absent.** `visible={false}` removes the
   records with the pixels. That is why the "Emailed Joseph Begay"
   status is not in the tree until the button is pressed.
4. **What scrolls is a record, even with nothing to say.** It has no role
   and no name, and a screen reader passes over it. It is there to be
   scrolled: see [elements that scroll](/access/the-mirror#elements-that-scroll).

Two element types have a role without being asked: `<button>` is a
`button` and `<editabletext>` is a `textbox`.

The spec beside the example asserts the whole set:

<<< @/src/examples/SemanticsExample.spec.ts#records

## The accessible name

A node's name is its `label`, or else the text that it and its
transparent descendants draw, joined with spaces. The heading in the
example has no label, so its text is its name. The region has a label,
so its name is "Order #4995".

Some roles hide their children: `button`, `checkbox`, `image`,
`menuitem` (and its checkbox and radio forms), `option`, `progressbar`,
`radio`, `separator`, `slider`, `switch` and `tab`. The tracker's four
step names are drawn but not read, because a progress bar is one thing
to a screen reader, and its `valueText` says where the order is. A
labelled container that is not one of these hides nothing: its label
names it, and its children are the content.

ARIA lets a `menuitem` keep records for the text inside it. Gesso
claims that text, as it does for `option` and `tab`, so a menu row is
one record and not two.

## Names follow the screen

A record changes on the frame its node changes. The button's label is
a cell, so after a press the record reads "Mark as delivered" on the
same frame the pixels do. A `text` bound to a cell renames its record
in the same way. Hiding a node removes its record, so a screen reader
never finds a message that is not on screen.

A frame that only repaints (a hover tint, a caret blink) changes no
record and sends nothing. A frame that only moves things (an animation, a
scroll) sends where they are now and no records. With no mirror or devtools
panel listening, the semantics phase does no work at all;
[frames and phases](/tooling/frames-and-phases) shows what it costs
when something listens.

## A misspelt role is an error

`role` and `states` are closed sets. A misspelling throws when the tree
is built, and names the nearest value:

```text
Unknown role 'buton'. Did you mean 'button'? Roles are the ARIA names listed in UI_ROLES.
```

<<< @/src/examples/SemanticsExample.spec.ts#typo

A value that arrives through a cell is not checked when the tree is
built.

## Limits

- **Records carry no geometry.** Where a node is changes on every
  scrolled frame, so position travels separately.
  [The mirror](/access/the-mirror) puts the two back together.
- **A description is text.** You cannot point `description` at another
  node; it takes a string.
- **A live region speaks its name.** A node with `live`, or with
  `role="status"` or `role="alert"`, is announced when its name changes,
  and its name is its `label` when it has one. Leave `label` off a live
  region whose text is the message, as the status in the example does.

## Next

[The mirror](/access/the-mirror) turns these records into elements a
screen reader can read and press.

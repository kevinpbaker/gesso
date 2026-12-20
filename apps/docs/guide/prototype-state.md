---
description: Give a prototype's screens values without an application behind them, with sharedValue and StartingInputs.
---

# State for prototypes

A prototype has no application behind it, and its screens still need
values: what one screen hands the next, and what a screen looks like
part way through. `sharedValue` holds the first, and `StartingInputs`
draws the second. A design tool uses both to play a screen and to draw
it on a board.

The board below has two frames. The first plays the shop's
reset-password flow: type an email, press **Send link**, and Check email
shows it. **Restart** puts it back. The second frame draws Check email
alone, at the moment after **Resend link**:

<LiveExample id="prototypestate" height="490" />

<<< @/src/examples/PrototypeStateExample.tsx#board

## Values that a few screens share

One screen hands the next what was typed: the email on Forgot password,
shown again by Check email. `sharedValue(ctx, name, start)` is that
value, scoped to a node rather than to the app. A node provides a
`SharedValues` with `provide={[provided(SharedValuesKey, values)]}`, and
every component under it that asks for the same name gets the same
cell. Bind it as any cell, with `{...bind(email)}`:

<<< @/src/examples/PrototypeStateExample.tsx#screens

- **The first to ask makes the value**, at its start. Both screens ask
  for `email` and `screen`, and the first to ask under the store wins.
- **With no store above**, each component gets a cell of its own, at
  its own start. That is why the second frame says "your email": it
  draws Check email as written.
- **`values.reset()`** puts every value back at its start, and
  `values.values` lists them by name as they are now.

A design tool plays a screen this way after the screens before it, and
draws the same screen on its board alone. These values are not where an
application's state goes: that survives a reload and lives on a
[channel](/guide/state-and-services).

## A screen at a moment

A screen as written is where it starts: the list at the top, the tour at
its first step. A design shows other moments of it too, such as a list
scrolled far enough for its back-to-top button, or a confirmation after
a second send. A copy of the screen for each would drift from it.
`StartingInputs` draws its children with the components in them started
from inputs named by component, over what their parents pass:

```tsx
<StartingInputs of={{ ScrollArea: { scrollY: 600 }, Tour: { step: 1 } }}>
  <Inbox />
</StartingInputs>
```

A component reads them as it reads its parent's props, as each one is
made, so they start it rather than steer it. In the example, Check email
starts with `resent` set, and from there the value is the screen's own
state. A step given without a handler is where a
tour starts, and the person moves it on. Once the parent passes
something new for an input (a dialog's owner closes it), the input is
the parent's again. A preview of a component's inputs from the
inspector goes over them, and ending the preview comes back to them.

- **One record or a list.** A name takes one record for every instance,
  or a list with one entry for each instance in the order they are made,
  with `null` for one left as written: `{ Switch: [null, { checked: true }] }`
  turns the second switch on.
- **Nested, the outer one wins** for an input both give, so a moment
  drawn from a moment is the later one.
- **Names are function names.** `StartingInputs` matches a component by
  its function's `name`, so a production build that renames functions
  (a minifier without `keepNames`) stops the match.

## Saving a moment

A component says what it holds now with `liveInput(name, read)` in its
body, as Check email does for `resent` and `ScrollArea` does for its
`scrollY`. `controlled` calls it for a control's value, so `Switch`,
`Tour` and every other control built on that contract report
themselves. The inspector
reports it as an owner's `live`, and a design tool reads that to save a
moment of a played screen as a `StartingInputs`.

## Next

[The inspector](/components/inspector) shows what a design tool reads
from a running screen.

---
description: Give a prototype's screens values without an application behind them, with sharedValue and StartingInputs.
---

# State for prototypes

A prototype has no application behind it, and its screens still need
values: what one screen hands the next, and what a screen looks like
part way through. `sharedValue` holds the first, and `StartingInputs`
draws the second. A design tool uses both to play a screen and to draw
it on a board.

## Values that a few screens share

One screen hands the next what was typed: the email on Forgot password,
shown again by Check email. `sharedValue` is that value, scoped to a node
rather than to the app. A node provides a `SharedValues`, and every
component under it that asks for the same name gets the same cell. With
none above, each component gets a cell of its own, at its own start.

```tsx
const values = new SharedValues();
<box provide={[provided(SharedValuesKey, values)]}>{steps}</box>;

function ForgotPassword(_inputs: Inputs<{}>, ctx: ComponentContext): UiChild {
  const email = sharedValue(ctx, 'email', '');
  return <TextInput label="Email" {...bind(email)} />;
}
```

The first component to ask makes the value, at its start. `reset()` puts
every value back at its start, and `values` lists them as they are. A
design tool plays a screen this way after the screens before it, and
draws the same screen on its board alone, as written.

## A screen at a moment

A screen as written is where it starts: the list at the top, the tour at
its first step. A design shows other moments of it too, such as a list
scrolled far enough for its back-to-top button, or a tour at its second
step. A copy of the screen for each would drift from it.
`StartingInputs` draws its children with the components in them started
from inputs named by component, over what their parents pass:

```tsx
<StartingInputs of={{ ScrollArea: { scrollY: 600 }, Tour: { step: 1 } }}>
  <Inbox />
</StartingInputs>
```

A component reads them as it reads its parent's props, as each one is
made, so they start it rather than steer it. A step given without a
handler is where the tour starts, and the person moves it on from there.
Once the parent passes something new for an input (a dialog's owner
closes it), the input is the parent's again. A preview of a component's
inputs from the inspector goes over them, and ending the preview comes
back to them.

A name takes one record for every instance, or a list with one entry for
each instance in the order they are made, with `null` for one left as
written: `{ Toggle: [null, { on: true }] }` turns the second switch on.
When two `StartingInputs` nest, the outer one wins for an input both
give, so a moment drawn from a moment is the later one.

## Saving a moment

A component says what it holds now with `liveInput(name, read)` in its
body, and `controlled` says it for its value, as `ScrollArea` does for
its `scrollY`. The inspector reports it as an owner's `live`. A design
tool reads that to save a moment of a played screen as a
`StartingInputs`.

## Next

[The inspector](/components/inspector) shows what a design tool reads
from a running screen.

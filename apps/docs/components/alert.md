---
description: 'Alert: show a message banner that stays in its region until its cause is dealt with, announced as urgent, polite or not at all.'
---

# Alert

`Alert` is a banner that stays where you put it: a declined card above a
booking, a notice at the top of a page, a sync in progress over a list.
Use it when the reader has to act on the message, or will want to read
it again. A message that can be missed at no cost is a
[Toast](/components/toast), which leaves on a timer.

<LiveExample id="alert" height="480" />

<<< @/src/examples/AlertExample.tsx#alert

The kiln notice was on the page when it loaded. The declined card needs
action, so it is `danger`, with an action inside it and a Dismiss
button. Press "Sync seats" to show the `accent` banner.

## Tones

| Tone      | Edge and title                          | Use it for                                           |
| --------- | --------------------------------------- | ---------------------------------------------------- |
| `neutral` | `controlBorder` and `controlForeground` | A notice: what is true, and what to do about it      |
| `accent`  | `controlAccent`                         | News that is not a problem, such as work in progress |
| `danger`  | `danger`                                | Something failed and the reader has to act           |

The tone is the border and the title's colour. The ground is
`controlBackground` under all three, and the message is `textMuted`, so
a banner the width of a page is a note about the content, not a wall of
colour over it. There is no `success` or `warning` tone, because the
palette has no such colours. For a green banner, give `controlAccent`
another colour in a theme around the banner; see
[Themes and the environment](/appearance/themes-and-the-environment).

## What a screen reader hears

| Banner               | Role     | Announced                           |
| -------------------- | -------- | ----------------------------------- |
| Live, `danger`       | `alert`  | At once, interrupting (`assertive`) |
| Live, any other tone | `status` | When the reader is free (`polite`)  |
| `live={false}`       | `region` | Not announced                       |

`live` is `true` by default, because a banner that appears in answer to
something is news, and the reader who needs it most is the one looking
elsewhere. Only `danger` interrupts: a library that made every banner
assertive would teach people to turn announcements off.

Set `live={false}` for a banner that was there when the page loaded,
such as the kiln notice. Nothing about it changed, so there is nothing
to announce. As a `region` named by its title, it is a landmark the
reader can find, skip and come back to.

The banner's name is its `title`, or its `message` when there is no
title. The prose and any controls inside stay readable and reachable
on their own.

## Dismissing

`onDismiss` draws a plain [Button](/components/button) named "Dismiss"
and calls `onDismiss` when it is pressed. The banner does not hide
itself: whether it stays in the tree is your decision, because only
you know whether dismissing means for now, for the session or for good.
The example removes it with `<Show>`.

## The props that matter

| Prop        | Type         | Default     | What it does                                                   |
| ----------- | ------------ | ----------- | -------------------------------------------------------------- |
| `title`     | `string`     | none        | The headline, and the banner's accessible name.                |
| `message`   | `string`     | none        | The sentence under the title. The name when there is no title. |
| `tone`      | `AlertTone`  | `'neutral'` | `neutral`, `accent` or `danger`.                               |
| `live`      | `boolean`    | `true`      | Whether the banner is announced when it appears.               |
| `onDismiss` | `() => void` | none        | Draws a Dismiss button, and is called when it is pressed.      |
| `children`  | `UiChild`    | none        | Content under the message, such as a row of actions.           |

`Alert` also takes the [shared layout props](/components/#layout-is-yours)
and `rootModifiers`. A banner is usually `width={percent(100)}`, so the
region it belongs to decides its width.

`title`, `message` and the colours of `tone` follow a bound value, and
a title or message line is drawn only while its text is not empty.
`live`, whether the tone is `danger`, and whether `onDismiss` and
`children` were given are read once, when the banner is built: a live
region has to exist before its text changes, or the change is not
announced. To change one of those, give the banner a new `key`.

## Keyboard and focus

A banner is not a tab stop and binds no keys. `Tab` reaches the controls
inside it, then Dismiss. An `alert` announces itself without moving
focus, so the reader is not taken away from what they were doing.

## At a small width

The banner is as wide as its region, and the title and message wrap.
The Dismiss button sits at the top of the banner's far end. At
340 px, keep the title to a few words and put the detail in `message`.

## When to use something else

- A message that leaves on its own: [Toast](/components/toast).
- A short marker on something else, such as a count or "Failed":
  [Badge](/components/badge).
- Work in progress the reader waits for:
  [Spinner](/components/spinner) or [ProgressBar](/components/progress-bar).
- A decision that has to be made before going on:
  [Dialog](/components/dialog).

## Next

[Badge](/components/badge) is the smallest status: a word or a count on
something else.
